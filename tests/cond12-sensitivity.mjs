// Node 24. Instrument only the test process, never the browser model.
import {registerHooks} from "node:module";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cond12} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import init from "../assets/coolprop/coolprop.js";

const hooks=registerHooks({load(url,context,next){
  if(!url.endsWith("/coil-model.js")) return next(url,context);
  const source=readFileSync(new URL(url),"utf8");
  const patched=source.replace("const ri=g.wall","htc*=s.testHTC; const ri=g.wall")
    .replace("local+=bendDrop;","bendDrop*=s.testBend; local+=bendDrop;");
  assert.ok(patched.includes("htc*=s.testHTC;") && patched.includes("bendDrop*=s.testBend;"));
  return {format:"module",source:patched,shortCircuit:true};
}});
const {solveNetwork,defaults}=await import("../assets/coil-model.js");
hooks.deregister();
const cp=await init();
const s={...defaults,...cond12,airMix:"enthalpy",balance:"balfl6",testHTC:1,testBend:1};
const {links}=parseRoutes(s.routes,s);
const factor=(s.atm/101.325*299.82/(s.air+273.15))**.64;
for(const [name,change] of [
  ["base",{}],["old flow",{flow:s.flow*88.9/89.199997}],["reduce all tubes",{flow:s.flow*factor}],
  ["tube HTC -5%",{testHTC:.95}],["bend -5%",{testBend:.95}],["one cut",{ncuts:1}]
]){
  const r=solveNetwork(cp,{...s,...change},links);
  const drop=k=>r.tubeStates.reduce((sum,t)=>sum+t[k]*t.mass/r.mass,0)/1000;
  assert.ok(r.imbalance<.1 && Math.abs(drop("friction")+drop("bend")-r.dp/1000)<1e-6);
  console.log(name,[r.energy/1000,r.airOut,r.dp/1000,drop("friction"),drop("bend"),r.margin].map(v=>v.toFixed(5)).join(" "));
}
