// Inlet conditions only. EVAP5.0 has no matching .RES in this distribution.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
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
const s={...defaults,mode:"evap",fluid,air,atm,rh:rh*100,sat,xin,mass:mass/3600,
  rows:3,across:16,paths:2,id,od,pt,pl,length,fp,th,kf:kf*1000,kt:kt*1000,
  styleFin:"wave",bendModel:"hermes",flow};
const r=solve(cp,s);
console.log({fluid,kW:-r.energy/1000,airC:r.airOut,rh:r.rhOut,airPa:r.g.dpAir,
  refrigerantC:r.tout,outKPa:r.pout/1000,dropKPa:r.dp/1000,quality:r.quality});
if(!(r.energy<0 && r.dp>0 && r.residual<.001))throw Error("EVAP6n balance");
