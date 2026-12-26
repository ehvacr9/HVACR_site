import assert from "node:assert/strict";
import {balanceStep} from "../assets/coil-balance.js";
import {solveCondenserNetwork,defaults} from "../assets/coil-model.js";
import {cond12} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import init from "../assets/coolprop/coolprop.js";

const close=(a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const warm=balanceStep([.5,.5],[400,100],30,4);
close(warm.next[1]/warm.next[0],4**.571);
const flat=balanceStep([.5,.5],[400,100],30,5,warm.state);
assert.equal(flat.method,"BALFL1 重估");
const state={x:[.42,.58],dp:[260,180]};
for(const pass of [5,10,11]){
  const step=balanceStep([.4,.6],[200,150],40,pass,state);
  assert.equal(step.method,"BALFL6");
  close(sum(step.next),1);
  close(sum(step.beta),0);
  close(240+1000*step.beta[0],190+500*step.beta[1]);
  close(step.next[0],.4*(1-.03*(pass>10?.9:1)));
}
const cp=await init();
for(const [name,routes,balance] of [
  ["COND12n",cond12.routes,"balfl6"],
  ["COND12n",cond12.routes,"quadratic"],
  ["11/13/12",cond12.routes.replace("5 6\n32","5\n6 32"),"balfl6"]
]){
  const s={...defaults,...cond12,airMix:"enthalpy",balance};
  const r=solveCondenserNetwork(cp,s,parseRoutes(routes,s).links);
  assert.ok(r.error<500 && r.imbalance<.1 && r.history.at(-1).drift<.0001);
  assert.ok(r.history.every(t=>t.shares.every(v=>v>0)&&Math.abs(sum(t.shares)-1)<1e-10));
  assert.equal(r.history[4].method,balance==="balfl6"?"BALFL6":"平方根");
  close(sum(Object.values(r.drops)),r.dp,1e-5);
  close(r.dryMass,89.199997*1.199782/60);
  close(sum(r.tubeStates.map(t=>t.heat)),r.energy,1e-5);
  if(name==="COND12n") close(r.energy,23539.93,.1);
  console.log(name,balance,r.pass,r.energy,r.dp,r.error,r.imbalance);
}
