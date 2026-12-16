// Diagnostic only. Run with node tests/evap-cond-sample.mjs [EVAP-COND directory].
import {readFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
const root=process.argv[2]||join(homedir(),"Documents","NIST","EVAP-COND");
const read=file=>readFileSync(join(root,file),"latin1").trim().split(/\r?\n/);
const dat=read("HX/EVAP3n.dat"), opc=read("HX/EVAP3n.opc"), res=read("Results/EVAP.RES");
if(dat.join()!==read("HX/EVAP.dat").join() || opc.join()!==read("HX/EVAP.opc").join())
  throw Error("Active case differs from EVAP3n");
const [id,od,pt,pl,length]=dat[1].split(",").map(Number);
const [fp,th,kf,kt]=dat[2].split(",").map(Number);
const [air,atm,rh,,,xin]=opc.slice(1).map(l=>Number(l.split(",")[1]));
const [target,,,mass]=res[1].trim().split(/\s+/).map(Number);
const tubes=res.slice(4,52).map(l=>l.trim().split(/\s+/).map(Number));
const pin=tubes[23][5], span=pin-tubes[0][5];
if(!(target>0 && span>0 && tubes[23][3]===xin)) throw Error("Check result file");
const cp=await init();
// Replace split circuit with two equal paths, plain fins, smooth tubes.
// Pressure span between tube records is NOT a measured end-to-end drop.
for(const fluid of new Set([read("TABLE/table.evp")[1].trim(),"R32"])){
  const sat=cp.PropsSI("T","P",pin*1000,"Q",1,fluid)-273.15;
  const s={...defaults,mode:"evap",fluid,rows:3,across:16,paths:2,id,od,pt,pl,length,fp,th,
    kt:kt*1000,kf:kf*1000,air,atm,rh:rh*100,xin,mass:mass/3600,sat,bendModel:"hermes",
    flow:Number(dat.find(l=>l.startsWith("Air vol.")).split(":")[1])*60};
  const r=solve(cp,s);
  console.log({fluid,sat,kW:-r.energy/1000,target,deltaPct:100*(-r.energy/1000/target-1),
    airPa:r.g.dpAir,refrigerantKPa:r.dp/1000,tubePressureSpanKPa:span});
}