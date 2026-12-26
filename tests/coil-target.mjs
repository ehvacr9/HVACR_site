import assert from "node:assert/strict";
import {solveTarget} from "../assets/coil-target.js";
import {defaults} from "../assets/coil-model.js";
import {evap6,cond12} from "./coil-samples.js";
import {parseRoutes,networkViews} from "../assets/coil-network.js";
import init from "../assets/coolprop/coolprop.js";

const cp=await init();
const dual=process.argv.includes("--outlet");
for(const preset of dual?[{...evap6,ncuts:4,control:"outlet"}]:[{...evap6,ncuts:4},cond12]){
  const s={...defaults,...preset,airMix:"enthalpy",target:5};
  s.links=parseRoutes(s.routes,s).links;
  assert.throws(()=>solveTarget(cp,{...s,target:0}),RangeError);
  const updates=[];
  const r=solveTarget(cp,s,t=>updates.push(t));
  const {actual,trials}=r.control;
  for(const tube of r.tubeStates){
    const {records,dew}=tube.detail.trace;
    for(const m of records){
      if(m.dewError<0){
        assert.ok(m.trial<dew && m.surface>=dew);
        assert.equal(m.moisture,0);
      }
      if(m.wet) assert.ok(m.dewError>=0 && Math.abs(m.wetError)<1e-7);
    }
  }
  assert.equal(updates.length,trials.length);
  assert.equal(trials[0].mass,s.mass);
  assert.equal(trials.at(-1).mass,r.mass);
  assert.equal(r.phase,s.mode==="evap"?"過熱蒸氣":"液態");
  assert.ok(Math.abs(actual-s.target)<(dual?.5:.05) && r.imbalance<.1);
  if(dual){
    assert.ok(Math.abs(r.pout/1000-r.control.pTarget)<.5);
    assert.ok(Math.abs(trials[0].inlet-s.sat-3.5)<1e-6);
    assert.ok(r.ts>s.sat && r.waterError<1e-8);
    assert.ok(trials.some(t=>t.inner>1) && trials.some(t=>t.outer>1));
  }
  assert.ok(trials.every(t=>t.phase!=="兩相"||t.actual===null));
  const views=networkViews(r,s);
  assert.ok(views.process.includes("外層迭代") && views.report.includes(String(+r.mass.toFixed(6))));
  console.log(s.mode,r.mass,actual,r.energy,r.dp,trials.length);
}
