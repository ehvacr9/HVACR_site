// Inlet conditions only. EVAP5.0 has no matching .RES in this distribution.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import init from "../assets/coolprop/coolprop.js";
import assert from "node:assert/strict";
import {evap6} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {defaults,solveNetwork,solve} from "../assets/coil-model.js";
const dir=join(process.argv[2],"FORTRAN EVAP Simulator","FORTRAN_EVAP_VS_Project","EVAP5.0");
const read=file=>readFileSync(join(dir,file),"latin1").trim().split(/\r?\n/);
const dat=read("HX/EVAP6n.dat"),opc=read("HX/Evap6n.opc");
const fluid=read("TABLE/table.evp")[1].trim();
const [id,od,pt,pl,length]=dat[1].split(",").map(Number);
const [fp,th,kf,kt]=dat[2].split(",").map(Number);
const [air,atm,rh,sat,xin,mass]=opc.slice(1).map(l=>Number(l.split(",")[1]));
const cp=await init();
const vol=cp.HAPropsSI("V","T",air+273.15,"P",atm*1000,"R",rh);
const flow=Number(dat.find(l=>l.startsWith("Air vol.")).split(":")[1])*60*1.199782*vol;
const s={...defaults,mode:"evap",commonInlet:true,fluid,air,atm,rh:rh*100,sat,xin,mass:mass/3600,
  rows:3,across:16,paths:2,id,od,pt,pl,length,fp,th,kf:kf*1000,kt:kt*1000,
  styleFin:"wave",flow};
const cuts=process.argv.find(a=>a.startsWith("--cuts="))?.slice(7);
if(cuts!==undefined) s.ncuts=cuts==="file"?Number(read("HX/evset.txt")[2].slice(32,34)):Number(cuts);
if(process.argv.includes("--network")){
  s.ncuts??=1;
  if(!process.argv.includes("--uniform")){
    const count=Number(dat.at(-10)),xs=dat.at(-9).split(",").map(Number),vs=dat.at(-7).split(",").map(Number);
    s.airProfile=[dat[1].split(",").slice(5).map(Number).join(" "),...xs.slice(0,count).map((x,i)=>x+" "+vs[i])].join("\n");
    assert.equal(s.airProfile,evap6.airProfile);
  }
  const links=dat.slice(6,11).join(",").split(",").map(Number).slice(0,48);
  assert.deepEqual(parseRoutes(evap6.routes,s).links,links);
  assert.equal(Number(opc[0].split(",")[0]),6);
  for(const balance of ["balfl2","balfl5"]){
    const r=solveNetwork(cp,{...s,balance},links);
    assert.equal(r.tail.length,8);
    for(let row=1;row<=s.rows;row++){
      const dry=r.tubeStates.filter(t=>t.row===row).reduce((v,t)=>v+t.airMass,0);
      assert.ok(Math.abs(dry-flow/3600/vol)<1e-10);
    }
    assert.deepEqual(r.branches.map(b=>b.length),[20,20]);
    assert.ok(r.error<500 && r.imbalance<.001 && r.waterError<1e-8 && r.cond>0);
    assert.ok(Math.abs(r.energy-r.tubeStates.reduce((a,t)=>a+t.heat,0))<1e-5);
    assert.ok(r.tubeStates.every(t=>t.wIn>=t.wOut && t.wOut>=0));
    console.log({balance,kW:-r.energy/1000,airC:r.airOut,kgH:r.cond*3600,dropKPa:r.dp/1000,quality:r.quality,waterError:r.waterError});
  }
}else{
const r=solve(cp,s);
console.log({fluid,kW:-r.energy/1000,airC:r.airOut,rh:r.rhOut,airPa:r.g.dpAir,
  refrigerantC:r.tout,outKPa:r.pout/1000,dropKPa:r.dp/1000,quality:r.quality});
if(!(r.energy<0 && r.dp>0 && r.residual<.001))throw Error("EVAP6n balance");
}
