import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
import {airPressure,frictionFactor} from "../assets/coil-air.js";
import {colburn} from "../assets/coil-correlations.js";

const cp=await init(),base={...defaults,mode:"dew",fluid:"R134a"};
const close=(x,y,eps=1e-9)=>assert.ok(Math.abs(x-y)<eps,`${x} versus ${y}`);
const seen=new Set();
for(const [styleFin,branch,dp] of [
  ["plain","平片",50.74417044],["wave","波浪片",82.11620399],
  ["slit","切縫片",111.38142545],["louver","開窗片",95.65427121]
]){
  const s={...base,styleFin};
  const r=solve(cp,s),g=r.g,p=r.pressureAir;
  assert.ok(g.colburnTrace.branch.startsWith(branch));
  assert.ok(p.sources.heat.includes(branch));
  assert.equal(r.models[0],p.sources.heat);
  assert.ok(p.sources.heat.includes("Wang") && p.sources.loss.includes(styleFin==="slit"?"Kim":"Wang"));
  assert.ok(!r.models.join().includes("EVAP-COND"));
  seen.add(p.f);
  close(g.dpAir,dp,1e-6);
  close(g.dpAir,p.qAir*((1+p.sigmaAir**2)*(p.vo/p.vi-1)+g.f*g.outer/p.minArea*p.vm/p.vi));
  close(g.dpAir,p.entryLoss+p.coreLoss+p.accelLoss+p.exitLoss);
  close(p.f,p.factor.terms.reduce((v,[,b,e])=>v*b**e,p.factor.constant));
  // Constant density, no minor losses: only core resistance remains.
  const iso=airPressure(cp,s,g,s.air,r.w);
  close(iso.dpAir,g.f*g.outer/g.open*g.flux**2/(2*g.air.rho));
  const extra=airPressure(cp,{...s,kc:.3,ke:.5},g,r.airOut,r.wo);
  close(extra.dpAir-p.dpAir,p.qAir*(.3+.5*p.vo/p.vi));
  assert.throws(()=>airPressure(cp,{...s,kc:-1},g,r.airOut,r.wo),RangeError);
}
assert.equal(seen.size,4);
const job={...base,pt:40,pl:10,airDrop:"power",fC:.04,fM:0};
const r=solve(cp,job);
assert.ok(r.pressureAir.minArea<r.g.open && r.pressureAir.reF>r.g.re);
assert.equal(r.g.f,.04);
assert.equal(frictionFactor({styleFin:"louver"},{...r.g,n:1},1500,.003,15).constant,.00317);
function branch(style,rows,re){
  const g=r.g,t={};
  colburn(style,rows,re,g.d,g.dc,g.a,g.b,g.p,g.t,g.dh,t);
  return t.branch;
}
assert.notEqual(branch("slit",3,700),branch("slit",3,700.1));
assert.equal(branch("slit",2,700),branch("slit",3,701));
assert.notEqual(branch("louver",2,999.9),branch("louver",2,1000));
console.log("Four dry surfaces, transition limits, diagonal clearance and Kays–London pressure terms passed.");
