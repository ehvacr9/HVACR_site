// Node 24. Pass the extracted EVAP-COND repository root as argv[2].
import {readFileSync} from "node:fs";
import {join} from "node:path";
import init from "../assets/coolprop/coolprop.js";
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
  kt:kt*1000,kf:kf*1000,air,atm,rh:rh*100,sat,sh,mass:record[3]/3600,bendModel:"hermes",
  styleFin:["","plain","wave","slit","louver"][Number(dat[3].split(",")[0])],
  standardFlow:true,flow:numbers("Air vol. flow rate")[0]*60};
const cp=await init();
const result=process.argv.includes("--fixed")?solveCondenserNetwork(cp,s,links):
  solveSubcooling(cp,{...s,mass:Number(opc[6].split(",")[1])/3600},links,Number(opc[8].split(",")[1]));
const [pin,pout]=numbers("Inlet and outlet pressures");
const target={kW:numbers("HX heating capacity")[0],airC:numbers("Air temperature distribution")[2],
  airPa:null,outC:numbers("Inlet and outlet temperatures")[1],outKPa:pout,dropKPa:pin-pout,subcoolK:record[5]};
const web={kW:result.energy/1000,airC:result.airOut,airPa:result.dpAir,outC:result.tout,
  outKPa:result.pout/1000,dropKPa:result.dp/1000,subcoolK:result.margin};
console.table(Object.keys(web).map(key=>({key,reference:target[key],web:web[key],difference:target[key]==null?null:web[key]-target[key]})));
console.log(result);
if(!Object.values(web).every(Number.isFinite)||result.error>=500)throw Error("Invalid solution");