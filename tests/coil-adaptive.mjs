import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {evap6} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {refrigerant} from "../assets/coil-properties.js";
const cp=await init();
const cooling={mode:"evap",fluid:"R410A",air:27,sat:7,xin:.2,mass:.06,paths:8};
const cases=[
  {mode:"dew",fluid:"R134a"},
  {mode:"dew",fluid:"R245fa"},
  {...cooling,rh:15},
  {...cooling,rh:50},
  {...cooling,fluid:"R32",mass:.045,rh:38}
];
for(const input of cases){
  let prev;
  for(const ncuts of [4,8,16,32]){
    const r=solve(cp,{...defaults,...input,ncuts});
    const {records,baseSteps,refinements}=r.trace;
    if(ncuts===8){
      const film=r.g.air;
      const ha=key=>cp.HAPropsSI(key,"P",film.pressure,"T",film.temp+273.15,"W",r.w);
      for(const [key,output] of Object.entries({cp:"Cha",ca:"C",mu:"M",k:"K",vol:"V"}))
        assert.equal(film[key],ha(output));
      assert.equal(film.rho,1/ha("Vha"));
      assert.equal(r.trace.ca,film.ca);
      const ref=refrigerant(cp,input.fluid);
      for(const m of records){
        assert.equal(m.temp,ref("T","P",m.pressure,"H",m.h)-273.15);
        if(m.wet){
          const h=q=>cp.PropsSI("H","T",m.trial+273.15,"Q",q,"Water");
          assert.equal(m.waterHfg,h(1)-h(0));
        }
      }
    }
    assert.equal(records.length,baseSteps+refinements);
    assert.ok(Math.abs(records.reduce((sum,t)=>sum+t.conductance*t.weight,0)-r.ua)<1e-7);
    assert.ok(Math.abs(records.reduce((sum,t)=>sum+t.moisture*t.weight,0)-r.cond)<1e-10);
    assert.ok(r.summary.pass && r.residual<1e-6);
    assert.ok(records.every(t=>!t.wet||Math.abs(t.wetError)<1e-7));
    if(input.rh===15) assert.equal(r.cond,0);
    if(input.rh===50) assert.ok(r.cond>0 && records.some(t=>t.boundary==="乾濕界"));
    if(ncuts===32){
      const pct=k=>100*Math.abs(r[k]/prev[k]-1);
      assert.ok(pct("energy")<.5 && pct("dp")<1);
      console.log(input.fluid,input.rh,baseSteps,records.length,r.energy,r.dp,pct("energy"),pct("dp"),r.residual);
    }
    prev=r;
  }
}
// Controlled failure: no saturated-air root. The last iterate must not escape.
const invalidFilm={PropsSI:cp.PropsSI,HAPropsSI:(...a)=>a[0]==="K"?Infinity:cp.HAPropsSI(...a)};
assert.throws(()=>solve(invalidFilm,{...defaults,...cooling,rh:50}),/CoolProp.*K/);
const invalidWater={HAPropsSI:cp.HAPropsSI,PropsSI:(...a)=>a.at(-1)==="Water"?NaN:cp.PropsSI(...a)};
assert.throws(()=>solve(invalidWater,{...defaults,...cooling,rh:50}),/汽化潛熱/);
const broken={PropsSI:(...a)=>cp.PropsSI(...a),HAPropsSI:(...a)=>
  a[0]==="H" && a[5]==="R" && a[6]===1 ? 1e6 : cp.HAPropsSI(...a)};
assert.throws(()=>solve(broken,{...defaults,...cooling,rh:50}),/濕面未收斂/);
const s={...defaults,...evap6};
const r=solveNetwork(cp,s,parseRoutes(s.routes,s).links);
assert.equal(r.actualSteps,r.tubeStates.reduce((n,t)=>n+t.detail.trace.records.length,0));
assert.ok(r.imbalance<.1 && r.waterError<1e-8);
console.log("EVAP6n",r.pass,r.energy,r.dp,r.imbalance,r.waterError);
