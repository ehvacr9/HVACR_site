// Node 24. Pass the extracted EVAP-COND repository root as argv[2].
import {readFileSync} from "node:fs";
import {join} from "node:path";
import init from "../assets/coolprop/coolprop.js";
import {solveTarget} from "../assets/coil-target.js";
import {cond12} from "./coil-samples.js";
import {networkViews,parseRoutes} from "../assets/coil-network.js";
import assert from "node:assert/strict";
import {defaults,solveSubcooling,solveCondenserNetwork} from "../assets/coil-model.js";
const dir=join(process.argv[2],"FORTRAN COND Simulator","FORTRAN_COND_VS_PROJECT","COND5.0");
const read=file=>readFileSync(join(dir,file),"latin1").trim().split(/\r?\n/);
const dat=read("HX/COND12n.dat"), opc=read("HX/COND12n.opc"), si=read("Results/SI.RES");
const record=read("Results/COND.RES")[1].trim().split(/\s+/).map(Number);
const numbers=key=>si.find(l=>l.includes(key)).split(":")[1].trim().split(/\s+/).map(Number);
if(!si.some(l=>l.includes("COND12n.dat")) || !si.some(l=>l.includes("REFRIGERANT: R32")) ||
   Math.abs(record[3]-numbers("mass flow rate")[0])>.1) throw Error("Reference files changed");
const [id,od,pt,pl,length]=dat[1].split(",").map(Number);
const [fp,th,kf,kt]=dat[2].split(",").map(Number);
const [air,atm,rh,sat,sh]=opc.slice(1).map(l=>Number(l.split(",")[1]));
const links=dat.slice(6,10).flatMap(l=>l.split(",").map(Number));
const s={...defaults,mode:"dew",fluid:"R32",rows:2,across:20,id,od,pt,pl,length,fp,th,
  kt:kt*1000,kf:kf*1000,air,atm,rh:rh*100,sat,sh,mass:record[3]/3600,
  styleFin:["","plain","wave","slit","louver"][Number(dat[3].split(",")[0])],
  flow:Number(dat.find(l=>l.startsWith("Air vol.")).split(":")[1])*60};
// Output 2006-08-18-volume.for reports the same flow on a 1.204 basis.
assert.equal(+(s.flow/60*1.199782/1.204).toFixed(1),numbers("Air vol. flow rate")[0]);
const cp=await init();
// Convert EVAP-COND standard volume to actual inlet volume.
s.flow*=1.199782*cp.HAPropsSI("V","T",air+273.15,"P",atm*1000,"R",rh);
const cuts=process.argv.find(a=>a.startsWith("--cuts="))?.slice(7);
if(cuts!==undefined) s.ncuts=cuts==="file"?Number(read("HX/cdset.txt")[2].slice(32,34)):Number(cuts);
if(process.argv.includes("--sweep")){
  console.table([1,2,4,8,16].map(ncuts=>{
    const r=solveCondenserNetwork(cp,{...s,ncuts},links);
    const sum=r.tubeStates.reduce((a,t)=>a+t.heat,0);
    if(Math.abs(sum-r.energy)>1e-5||r.tubeStates.length!==links.length) throw Error("Tube balance");
    return {ncuts,kW:r.energy/1000,airC:r.airOut,dropKPa:r.dp/1000,passes:r.pass};
  }));
}else{
const iter4a=process.argv.includes("--iter4a");
if(iter4a){
  assert.equal(Number(opc[0]),12);
  assert.equal(Number(opc[7].split(",")[1]),1);
  Object.assign(s,{airMix:"enthalpy",balance:"balfl6",control:"iter4a",links,
    paths:3,
    mass:Number(opc[6].split(",")[1])/3600,target:Number(opc[8].split(",")[1])});
  assert.deepEqual(parseRoutes(cond12.routes,s).links,links);
  assert.ok(Math.abs(s.flow-cond12.flow)<1e-6);
}
const result=iter4a?solveTarget(cp,s):process.argv.includes("--fixed")?solveCondenserNetwork(cp,s,links):
  solveSubcooling(cp,{...s,mass:Number(opc[6].split(",")[1])/3600},links,Number(opc[8].split(",")[1]));
const [pin,pout]=numbers("Inlet and outlet pressures");
const target={kgH:record[3],kW:numbers("HX heating capacity")[0],airC:numbers("Air temperature distribution")[2],
  airPa:null,outC:numbers("Inlet and outlet temperatures")[1],outKPa:pout,dropKPa:pin-pout,subcoolK:record[5]};
const web={kgH:result.mass*3600,kW:result.energy/1000,airC:result.airOut,airPa:result.dpAir,outC:result.tout,
  outKPa:result.pout/1000,dropKPa:result.dp/1000,subcoolK:result.margin};
console.table(Object.keys(web).map(key=>({key,reference:target[key],web:web[key],difference:target[key]==null?null:web[key]-target[key]})));
const {tubeStates,...summary}=result;
if(iter4a){
  const trials=result.control.trials,t=trials.at(-1);
  assert.equal(trials[0].mass,s.mass);
  assert.ok(Math.abs(t.diff)<t.tolerance && result.phase==="液態" && result.imbalance<.1);
  const views=networkViews(result,s);
  assert.ok(views.process.includes("ITER4A") && views.report.includes(`<td>${Number(result.mass.toFixed(6))}</td>`));
  console.table(trials.map(t=>({kgH:t.mass*3600,diff:t.diff,tolerance:t.tolerance,pass:t.pass})));
}else console.log(summary);
if(process.argv.includes("--tubes")) console.table(tubeStates);
if(!Object.values(web).every(Number.isFinite)||result.error>=500)throw Error("Invalid solution");
}
