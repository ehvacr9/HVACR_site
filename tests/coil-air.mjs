import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
import {airPressure,frictionFactor} from "../assets/coil-air.js";
import {colburn} from "../assets/coil-correlations.js";

const cp=await init(),base={...defaults,mode:"dew",fluid:"R134a"};
const close=(x,y,eps=1e-9)=>assert.ok(Math.abs(x-y)<eps,`${x} versus ${y}`);
const seen=new Set();
for(const [styleFin,branch,dp] of [
  ["plain","平板型鰭片",50.73647067],["wave","波浪型鰭片",57.36313843],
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
  if(styleFin==="wave"){
    assert.match(p.sources.loss,/Hwang.*2002/);
    assert.match(r.models[1],/式 \(43\)/);
    assert.equal(p.warning,"");
    close(p.factor.fs,g.p-g.t);
    close(p.factor.tanTheta,1.08/4.58);
    assert.match(r.models[0],/Hwang.*2002.*式 \(35\)/);
    close(g.j,.0111773885083858);
    close(g.ha,64.57640407928);
    close(r.energy,7457.01604992,1e-5);
    const low=solve(cp,{...s,flow:800});
    assert.match(low.models[0],/式 \(31\)/);
    assert.match(low.models[1],/式 \(38\)/);
    close(low.g.j,.0228640841871557);
    close(low.pressureAir.dpAir,8.54010367,1e-6);
    close(low.energy,3365.15980719,1e-5);
    const outside=solve(cp,{...s,pt:20});
    assert.ok(outside.warnings.some(msg=>msg.includes("Pt 21")&&msg.includes("外推")));
    const manual=airPressure(cp,{...s,...power},outside.g,outside.airOut,outside.wo);
    assert.match(manual.warning,/波浪型 j 超出/);
    assert.equal(manual.factor.equation,undefined);
    const both=solve(cp,{...s,pt:20,...power,airHeat:"power",jC:.012,jM:0});
    assert.equal(both.pressureAir.warning,"");
    close(both.g.j,.012);
  }
}
assert.equal(seen.size,4);
// Independent log-space evaluation of Wang et al. (2002), Eqs. 31–47.
// Include the discontinuity at 1000, both Re limits and a second geometry.
const wave={styleFin:"wave"};
const nominal={a:.0254,b:.022,n:4,p:.002,t:.00012,dc:.00976};
function jWave(g,re,dh,trace){
  return colburn("wave",g.n,re,g.dc-2*g.t,g.dc,g.a,g.b,g.p,g.t,dh,trace);
}
for(const [re,eq,expected,expectedJ] of [
  [300,38,.168944157855084,.0315640222432652],[999.999999,38,.0662943674157903,.0188631067488934],
  [1000,43,.0605538802299295,.0165250245641758],[8000,43,.029948230601564,.00642088144321535]
]){
  const trace={};
  close(jWave(nominal,re,.002508549903540581,trace),expectedJ,1e-12);
  assert.equal(trace.equation,eq===38?31:35);
  close(trace.terms.reduce((j,[,b,e])=>j*b**e,trace.constant),expectedJ,1e-12);
  const factor=frictionFactor(wave,nominal,re,.002508549903540581);
  assert.equal(factor.equation,eq);
  close(factor.f,expected,1e-12);
}
const second={a:.03175,b:.025,n:2,p:.0021,t:.0001,dc:.012};
close(jWave(second,725,.0027),.0267696593611073,1e-12);
close(jWave(second,3600,.0027),.00948138818667301,1e-12);
close(frictionFactor(wave,second,725,.0027).f,.0988738759813717,1e-12);
close(frictionFactor(wave,second,3600,.0027).f,.0417145596180063,1e-12);
const job={...base,pt:40,pl:10,airDrop:"power",fC:.04,fM:0};
const r=solve(cp,job);
assert.ok(r.pressureAir.minArea<r.g.open && r.pressureAir.reF>r.g.re);
assert.equal(r.g.f,.04);
const diagonal=solve(cp,{...job,...wave});
assert.ok(diagonal.pressureAir.minArea<diagonal.g.open);
assert.equal(diagonal.g.re,diagonal.pressureAir.reF);
assert.equal(diagonal.g.dh,diagonal.pressureAir.dhF);
assert.equal(diagonal.g.flux,diagonal.pressureAir.fluxF);
const customJ=solve(cp,{...base,...wave,pt:20,airHeat:"power",jC:.01,jM:0});
assert.match(customJ.pressureAir.warning,/波浪型 f 超出/);
assert.equal(customJ.g.colburnTrace.equation,undefined);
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
