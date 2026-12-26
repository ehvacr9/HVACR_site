import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {parseRoutes} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {evap6} from "./coil-samples.js";

const presets=["row","rowReverse","depth","depthReverse"];
for(const mode of ["dew","evap"]){
  for(let rows=1;rows<=6;rows++){
    for(const paths of [2,3,rows*8-1]){
      const s={mode,rows,across:8,paths};
      const choices=new Set();
      for(const kind of rows===1?presets.slice(0,2):presets){
        const text=presetRoutes(s,kind);
        const route=parseRoutes(text,s);
        const sizes=route.paths.map(ids=>ids.length);
        assert.ok(Math.max(...sizes)-Math.min(...sizes)<=1);
        assert.equal(route.tail.length,1);
        assert.equal(route.links[route.tail[0]-1],0);
        assert.equal(route.paths.length,paths);
        for(const ids of route.paths) assert.equal(route.links[ids.at(-1)-1],route.tail[0]);
        assert.equal(new Set([...route.tail,...route.paths.flat()]).size,rows*8);
        assert.ok(!choices.has(text));
        choices.add(text);
      }
    }
  }
  const s={mode,rows:2,across:4,paths:2};
  assert.throws(()=>presetRoutes({...s,paths:1},"row"),/至少 2 路/);
  assert.throws(()=>presetRoutes({...s,paths:8},"row"),/共同尾管/);
  assert.throws(()=>parseRoutes("1 2\n3 4",s),/支路/);
  assert.throws(()=>parseRoutes("1 2\n3 4\n5 6 7",s),/缺少/);
  assert.throws(()=>parseRoutes("1 2\n3 4\n1 6 7 8",s),/重複/);
  assert.throws(()=>parseRoutes("1 2\n3 4\n5 6 7 9",s),/整數/);
  for(const id of ["1e0","-1","1.0","A"]) assert.throws(()=>parseRoutes(id+" 2\n3 4\n5 6 7 8",s),/數字/);
  const manual=parseRoutes("7，8 4\r\n5,6 2\r\n3 1",s);
  assert.deepEqual(manual.paths,[[7,8,4],[5,6,2]]);
  assert.deepEqual(manual.tail,[3,1]);
  assert.deepEqual(manual.links,[0,3,1,3,6,2,8,4]);
}

const cp=await init();
for(const props of [{mode:"dew",fluid:"R134a"},{mode:"evap",fluid:"R410A",sat:7,paths:8,mass:.06,air:27,rh:50}]){
  for(const kind of presets){
    const s={...defaults,styleFin:"plain",airMix:"enthalpy",...props};
    const {links,paths,tail}=parseRoutes(presetRoutes(s,kind),s);
    const branchStarts=paths.map(p=>p[0]);
    const r=solveNetwork(cp,{...s,branchStarts},links);
    assert.deepEqual(r.branches,paths);
    assert.deepEqual(r.tail,tail);
    assert.equal(r.commonInlet,false);
    assert.equal(r.tubeStates[tail[0]-1].branch,0);
    assert.equal(r.tubeStates[tail[0]-1].mass,s.mass);
    paths.forEach((ids,i)=>assert.equal(r.tubeStates[ids[0]-1].mass,s.mass*r.shares[i]));
    assert.ok(Math.abs(r.shares.reduce((sum,x)=>sum+x,0)-1)<1e-10);
    assert.ok(r.summary.pass && r.error<500 && r.imbalance<=.1);
    assert.throws(()=>solveNetwork(cp,{...s,branchStarts:[1]},links),/支路順序/);
    console.log(s.mode,kind,r.pass,"passes",r.summary.qKW,"kW");
  }
}
// Only the legacy EVAP6n fixture runs in upstream IFROM order.
const sample={...defaults,...evap6,airMix:"enthalpy"};
const legacy=parseRoutes(sample.routes,sample);
const check=solveNetwork(cp,sample,legacy.links);
assert.ok(check.commonInlet);
assert.deepEqual(legacy.paths,check.branches);
assert.deepEqual(legacy.tail,check.tail);
