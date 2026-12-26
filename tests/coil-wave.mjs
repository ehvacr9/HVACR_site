// Sweep air flow through the local and inlet Re=1000 boundaries.
// Before smoothing (fa70299), evaporation at 299 and 301 m³/h hit 40 passes.
// At 301 m³/h tube 6 alternated between Re 999.788 and 1000.092.
import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {parseRoutes} from "../assets/coil-network.js";

const cp=await init();
const base={...defaults,fluid:"R32",styleFin:"wave",routing:"network",airMix:"enthalpy",
  air:27,rh:50,mass:.012,rows:4,across:4,paths:2,ncuts:1};
for(const [mode,start,routes] of [
  ["evap",296,"1 2\n3 4 8 7 6 5 9\n10 11 12 16 15 14 13"],
  ["dew",310,"9 5 6 7 8 4 3\n13 14 15 16 12 11 10\n2 1"]
]){
  const s={...base,mode,routes,commonInlet:mode==="evap",sat:mode==="evap"?8:45};
  const {links}=parseRoutes(routes,s);
  let previous,peak=0,maxPass=0;
  for(let flow=start;flow<start+15;flow++){
    const r=solveNetwork(cp,{...s,flow},links);
    const last=r.history.at(-1);
    assert.ok(r.pass<40 && last.drift<1e-4 && last.moistDrift<1e-8);
    assert.ok(r.summary.pass && r.imbalance<.1 && r.waterError<1e-8);
    assert.ok(r.pressureAir.factor.blend && r.bankAll.colburnTrace.blend);
    assert.equal(r.pressureAir.factor.blend.weight,r.bankAll.colburnTrace.blend.weight);
    assert.equal(r.pressureAir.kc,0);
    assert.equal(r.pressureAir.ke,0);
    assert.match(r.models[0],/16 \/ 16 管採平滑過渡/);
    assert.match(r.models[1],/本站平滑過渡/);
    for(const t of r.tubeStates){
      const g=t.detail.g;
      assert.ok(t.heatBlended);
      assert.equal(g.colburnTrace.blend.z,(g.re-800)/400);
      assert.notEqual(g.colburnTrace.blend.weight,r.bankAll.colburnTrace.blend.weight);
    }
    if(previous){
      assert.ok(r.dpAir>previous.dpAir && r.dpAir/previous.dpAir<1.01);
      assert.ok(Math.abs(r.energy)>Math.abs(previous.energy));
    }
    previous=r;
    maxPass=Math.max(maxPass,r.pass);
    peak=Math.max(peak,r.imbalance);
  }
  console.log(mode,start,start+14,"m³/h, max passes",maxPass,"peak imbalance %",peak);

  // Same face and inlet Re, but different branches and local film states.
  for(let rows=1;rows<=6;rows++){
    const ids=Array.from({length:4*rows-2},(_,i)=>i+3);
    const paths=[[1,2],ids.slice(0,ids.length/2),ids.slice(ids.length/2)];
    if(mode==="dew") paths.reverse().forEach(path=>path.reverse());
    const job={...s,rows,flow:308,routes:paths.map(path=>path.join(" ")).join("\n")};
    const r=solveNetwork(cp,job,parseRoutes(job.routes,job).links);
    assert.ok(r.summary.pass && r.pass<40 && r.history.at(-1).drift<1e-4);
    assert.equal(r.pressureAir.factor.band.method,"cubic");
    const inlet=r.bankAll.colburnTrace;
    assert.equal(inlet.band.method,rows<=3?"rational":"cubic");
    for(const {detail:{g}} of r.tubeStates){
      assert.deepEqual(g.colburnTrace.band,inlet.band);
      assert.notEqual(g.colburnTrace.blend.weight,inlet.blend.weight);
    }
  }
}
