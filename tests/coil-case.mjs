import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {cond12,evap6} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {caseRows,compareRows,caseCsv} from "../assets/coil-case.js";

const cp=await init();
function network(s){
  const progress=[];
  const result=solveNetwork(cp,s,parseRoutes(s.routes,s).links,p=>progress.push(p));
  assert.deepEqual(progress,result.history.map(({pass,error,drift})=>({pass,error,drift})));
  return result;
}
const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
let reference;
for(const config of [
  {mode:"dew",fluid:"R134a",styleFin:"plain"},
  {mode:"evap",fluid:"R410A",air:27,sat:7,mass:.06,paths:8,rh:50},
  cond12,evap6,
  // Inlet UI bounds must not reject a valid second row above 50 °C.
  {...cond12,air:47,sat:62,sh:15}
]){
  const s={...defaults,...config,airMix:"enthalpy"};
  const r=s.routes?network(s):solve(cp,s);
  assert.ok(r.summary.pass && r.ua>0 && r.shr>=0 && r.shr<=1);
  near(r.summary.sensible+r.summary.latent,Math.abs(r.energy)/1000);
  if(s.air===47) assert.ok(r.tubeStates.some(t=>t.airIn>50));
  if(r.phase==="兩相") assert.equal(r.margin,null);
  else near(r.margin,r.phase==="液態"?r.bubbleOut-r.tout:r.tout-r.dewOut);
  if(s.routes){
    assert.equal(r.summary.errorPct,r.imbalance);
    near(r.ua,r.tubeStates.reduce((sum,t)=>sum+t.ua,0));
    near(r.dp,r.drops.straight+r.drops.bend+r.drops.acceleration,.001);
  }
  const rows=caseRows(r,s);
  const exported=new Map(rows.map(([name,,v])=>[name,v]));
  assert.equal(exported.get("空氣側壓降模型"),r.models[1]);
  assert.equal(exported.get("進出口損失基準"),r.pressureAir.sources.basis.note);
  assert.equal(exported.get("空氣側壓降"),r.pressureAir.dpAir);
  near(["進口收縮 ΔPi","摩擦項 ΔPf","加速壓降 ΔPa","出口回復 ΔPe"]
    .reduce((sum,key)=>sum+exported.get(key),0),r.pressureAir.dpAir);
  if(s.mode==="evap") assert.ok(r.pressureAir.accelLoss<0);
  if(s.routes && s.styleFin==="wave"){
    assert.match(exported.get("氣側熱傳依據"),/Hwang.*2002.*式/);
    // EVAP6n: nonuniform flow puts only part of the coil in the band.
    const mixed=r.tubeStates.filter(t=>t.detail.g.colburnTrace.blend);
    assert.ok(mixed.length>0 && mixed.length<r.tubeStates.length);
    for(const {detail:{g}} of r.tubeStates){
      const {lower,upper,method}=g.colburnTrace.band;
      if(g.re>lower && g.re<upper){
        const {low,high,weight}=g.colburnTrace.blend;
        assert.equal(method,"rational");
        near(g.j*g.re,(low.value*lower)**(1-weight)*(high.value*upper)**weight,1e-10);
      }else assert.equal(g.colburnTrace.equation,g.re<1000?31:35);
      near(g.ha,g.j*g.fluxF*g.air.cp/g.pr**(2/3));
    }
    assert.ok(r.pressureAir.local);
    for(const {detail:{g},airLoss:p} of r.tubeStates){
      assert.equal(p.reF,g.re);
      assert.equal(p.fluxF,g.flux);
      if(!p.factor.blend) assert.equal(p.factor.equation,p.reF<1000?38:43);
    }
    assert.match(exported.get("空氣側壓降模型"),/Hwang.*2002.*式/);
    assert.equal(r.pressureAir.kc,0);
    assert.equal(r.pressureAir.ke,0);
  }
  assert.equal(new Set(rows.map(row=>row[0])).size,rows.length);
  const same=compareRows(rows,rows);
  assert.ok(same.every(([, ,v,,d])=>typeof v!=="number"||d===0));
  const csv=caseCsv(rows,reference,r);
  assert.ok(csv.startsWith("\ufeff")&&!/NaN|undefined|Infinity/.test(csv));
  const lines=csv.trim().split("\r\n");
  assert.equal(Number(lines[1].split(",")[2]),r.summary.qKW);
  const segments=lines.slice(lines.indexOf("")+2);
  assert.equal(segments.length,r.actualSteps??r.trace.steps);
  near(segments.reduce((sum,line)=>sum+Number(line.split(",").at(-1)),0),r.energy,.001);
  assert.ok(segments.every(line=>line.split(",").every(v=>v!=="")));
  console.log(s.fluid,r.phase,segments.length,"segments",r.summary.qKW,"kW");
  reference=rows;
}
assert.throws(()=>network({...cond12,air:51}),/進口乾球溫度/);
assert.throws(()=>solveNetwork(cp,{...cond12,ncuts:99},parseRoutes(cond12.routes,cond12).links),/2048/);
assert.throws(()=>network({...cond12,mass:0}),/質量流率/);
