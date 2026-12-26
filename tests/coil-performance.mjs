// Node 24. Compare high-level and state-reuse paths on the same warmed WASM.
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {cond12,evap6} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {createHash} from "node:crypto";
const cp=await init();
const legacy={PropsSI:cp.PropsSI,HAPropsSI:cp.HAPropsSI};
const cases={
  dry:{mode:"dew",fluid:"R134a"},
  wet:{mode:"evap",fluid:"R410A",air:27,sat:7,xin:.2,mass:.06,paths:8,rh:50},
  EVAP6n:evap6,COND12n:cond12
};
const median=values=>values.sort((a,b)=>a-b)[1];
for(const [name,input] of Object.entries(cases)){
  const s={...defaults,...input,airMix:"enthalpy"};
  const links=s.routes?parseRoutes(s.routes,s).links:null;
  const run=engine=>links?solveNetwork(engine,s,links):solve(engine,s);
  let calls=0,updates=0,created=0,disposed=0;
  const counted={...legacy,PropsSI(...args){calls++;return cp.PropsSI(...args)}};
  const expected=run(counted);
  const baselineCalls=calls;
  calls=0;
  counted.input_pairs=cp.input_pairs;
  counted.factory=(...args)=>{
    const st=cp.factory(...args);
    created++;
    const update=st.update.bind(st),release=st.delete.bind(st);
    st.update=(...pair)=>{updates++;return update(...pair)};
    st.delete=()=>{disposed++;release()};
    return st;
  };
  assert.deepStrictEqual(run(counted),expected);
  assert.ok(created>0 && created===disposed && calls+updates<baselineCalls);
  const digest=r=>createHash("sha256").update(JSON.stringify(r)).digest("hex");
  const hash=digest(expected),times=[[],[]];
  for(let i=0;i<3;i++) for(const index of i%2?[1,0]:[0,1]){
    const start=performance.now();
    const r=run(index?cp:legacy);
    times[index].push(performance.now()-start);
    assert.equal(digest(r),hash);
  }
  const [before,after]=times.map(median);
  console.log(name,"ms",before.toFixed(1),after.toFixed(1),"speedup",(before/after).toFixed(2),
    "PropsSI",baselineCalls,calls,"updates",updates,"trace",hash.slice(0,12));
}