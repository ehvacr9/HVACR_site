import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
import {airPressure,frictionFactor} from "../assets/coil-air.js";
import {colburn} from "../assets/coil-correlations.js";

const cp=await init(),base={...defaults,mode:"dew",fluid:"R134a"};
const close=(x,y,eps=1e-9)=>assert.ok(Math.abs(x-y)<eps,`${x} versus ${y}`);
const seen=new Set();
for(const [styleFin,branch,dp] of [
  ["plain","平板型鰭片",50.73647067],["wave","波浪型鰭片",82.10288654],
  ["slit","裂口型鰭片",111.36382710],["louver","百葉窗型鰭片",95.63828996]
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
  const {fluxF:Gc,minArea:Ac,rho1,rho2,rhoM}=p;
  close(rhoM,(rho1+rho2)/2);
  close(p.sigmaAir,Ac/g.face);
  // Independently evaluate the reduced form, including acceleration.
  close(g.dpAir,Gc**2/(2*rho1)*(g.f*g.outer/Ac*rho1/rhoM+(1+p.sigmaAir**2)*(rho1/rho2-1)));
  close(g.dpAir,p.entryLoss+p.coreLoss+p.accelLoss+p.exitLoss);
  close(p.f,p.factor.terms.reduce((v,[,b,e])=>v*b**e,p.factor.constant));
  // Constant density, no minor losses: only core resistance remains.
  const iso=airPressure(cp,s,g,s.air,r.w);
  close(iso.dpAir,g.f*g.outer/g.open*g.flux**2/(2*g.air.rho));
  const calc=opts=>airPressure(cp,{...s,kc:.3,ke:.5,...opts},g,r.airOut,r.wo);
  const power={airDrop:"power",fC:p.f,fM:0};
  for(const opts of [{lossBasis:"core"},power,{...power,lossBasis:"combined"}]){
    const merged=calc(opts);
    close(merged.dpAir,p.dpAir);
    assert.equal(merged.kc,0);
    assert.equal(merged.ke,0);
  }
  const core={...power,lossBasis:"core"};
  const extra=calc(core);
  close(extra.dpAir-p.dpAir,Gc**2/2*(.3/rho1+.5/rho2));
  close(extra.entryLoss-p.entryLoss,Gc**2/2*.3/rho1);
  close(extra.exitLoss-p.exitLoss,Gc**2/2*.5/rho2);
  assert.throws(()=>calc({...core,kc:-1}),RangeError);
  assert.throws(()=>calc({...core,ke:NaN}),RangeError);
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
