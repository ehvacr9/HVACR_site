import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {parseRoutes,networkViews} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {evap6} from "./coil-samples.js";

const presets=["row","rowReverse","depth","depthReverse"];
for(const mode of ["dew","evap"]){
  for(let rows=1;rows<=6;rows++){
    for(const paths of [2,3,rows*8-1,rows*8]){
      const s={mode,rows,across:8,paths};
      const choices=new Set();
      for(const kind of rows===1?presets.slice(0,2):presets){
        const text=presetRoutes(s,kind);
        const route=parseRoutes(text,s);
        const sizes=route.paths.map(ids=>ids.length);
        assert.equal(Math.max(...sizes)-Math.min(...sizes),rows*8%paths?1:0);
        assert.deepEqual(route.tail,[]);
        assert.equal(route.links.filter(v=>v===0).length,paths);
        assert.equal(route.paths.length,paths);
        for(const ids of route.paths) assert.equal(route.links[ids.at(-1)-1],0);
        assert.equal(new Set([...route.tail,...route.paths.flat()]).size,rows*8);
        assert.ok(!choices.has(text));
        choices.add(text);
      }
    }
  }
  const s={mode,rows:2,across:4,paths:2};
  assert.throws(()=>presetRoutes({...s,paths:1},"row"),/至少 2 路/);
  assert.throws(()=>presetRoutes({...s,paths:9},"row"),/總管數/);
  assert.throws(()=>parseRoutes("1 2\n3 4",s),/缺少/);
  assert.throws(()=>parseRoutes("1 2\n3 4\n5 6\n7 8",s),/支路/);
  assert.deepEqual(parseRoutes("1\n2",{...s,rows:1,across:2}).links,[0,0]);
  const direct=parseRoutes("8 7 6 5\n1 2 3 4\n",s);
  assert.deepEqual(direct.paths,[[8,7,6,5],[1,2,3,4]]);
  assert.deepEqual(direct.links,[2,3,4,0,0,5,6,7]);
  assert.deepEqual(direct.tail,[]);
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
  for(const kind of [...presets,"tail"]){
    const s={...defaults,styleFin:"plain",airMix:"enthalpy",...props};
    const text=presetRoutes(s,kind==="tail"?"row":kind);
    const {links,paths,tail}=parseRoutes(kind==="tail"?text.replace(/ (\d+ \d+)$/,"\n$1"):text,s);
    const branchStarts=paths.map(p=>p[0]);
    const r=solveNetwork(cp,{...s,branchStarts},links);
    assert.deepEqual(r.branches,paths);
    assert.deepEqual(r.tail,tail);
    assert.equal(r.commonInlet,false);
    const ends=paths.map(ids=>r.tubeStates[ids.at(-1)-1]);
    const mix=key=>ends.reduce((sum,t,i)=>sum+r.shares[i]*t[key],0);
    const {report,process}=networkViews(r,{...s,branchStarts});
    if(kind==="tail"){
      assert.equal(tail.length,2);
      const first=r.tubeStates[tail[0]-1];
      assert.equal(first.branch,0);
      assert.equal(first.mass,s.mass);
      assert.equal(first.hIn,mix("hOut"));
      assert.equal(first.pIn,mix("pOut"));
      assert.match(report,/共同尾管/);
    }else{
      assert.equal(r.tail.length,0);
      assert.ok(ends.every(t=>!t.next && t.cc===0 && t.bend===0));
      assert.equal(r.tubeStates.filter(t=>t.cc>0).length,s.rows*s.across-s.paths);
      assert.ok(r.history.every(step=>step.tailDrop===0));
      assert.equal(r.pout,mix("pOut"));
      assert.equal(r.h,mix("hOut"));
      assert.ok(Math.abs(r.dp-r.history.at(-1).loss.reduce((sum,v,i)=>sum+v*r.shares[i],0))<1e-6);
      assert.match(report,/出口集管/);
      assert.doesNotMatch(report+process,/共同尾管|undefined|NaN/);
    }
    assert.ok(Math.abs(r.dp-Object.values(r.drops).reduce((a,b)=>a+b,0))<1e-5);
    paths.forEach((ids,i)=>assert.equal(r.tubeStates[ids[0]-1].mass,s.mass*r.shares[i]));
    assert.ok(Math.abs(r.shares.reduce((sum,x)=>sum+x,0)-1)<1e-10);
    assert.ok(r.summary.pass && r.error<500 && r.imbalance<=.1);
    assert.throws(()=>solveNetwork(cp,{...s,branchStarts:[1]},links),/支路順序/);
    assert.throws(()=>solveNetwork(cp,{...s,paths:s.paths+1},links),/迴路數/);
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
