// Node 24, offline only. One serial REFPROP session, no redistribution of data.
import {Worker,isMainThread,workerData,parentPort} from "node:worker_threads";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {cond12} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import init from "../assets/coolprop/coolprop.js";

const memory=workerData?.memory??new SharedArrayBuffer(32);
const flag=new Int32Array(memory,0,1),values=new Float64Array(memory,8);
if(!isMainThread){
  const py=spawn(workerData.python,[fileURLToPath(new URL("refprop-local.py",import.meta.url)),workerData.root,"--r32-transport"],
    {windowsHide:true,stdio:["pipe","pipe","inherit"]});
  const fail=()=>{Atomics.store(flag,0,-1);Atomics.notify(flag,0)};
  py.on("error",fail);
  py.stdin.on("error",fail);
  py.on("exit",()=>{fail();parentPort.close()});
  parentPort.on("message",data=>data?py.stdin.write(JSON.stringify(data)+"\n"):py.stdin.end());
  createInterface({input:py.stdout}).on("line",line=>{
    values.set(JSON.parse(line));
    Atomics.store(flag,0,1);
    Atomics.notify(flag,0);
  });
}else{
  const [python,root]=process.argv.slice(2);
  assert.ok(python&&root,"Pass python.exe and REFPROP installation directory");
  const cp=await init(),cache=new Map();
  const worker=new Worker(new URL(import.meta.url),{workerData:{memory,python,root}});
  function trn(T,rho){
    const key=T+"/"+rho;
    if(cache.has(key)) return cache.get(key);
    if(Atomics.exchange(flag,0,0)<0) throw Error("REFPROP stopped");
    worker.postMessage([T,rho]);
    Atomics.wait(flag,0,0,15000);
    if(Atomics.load(flag,0)!==1) throw Error("REFPROP call failed or timed out");
    const [V,L]=values;
    assert.ok(V>0&&L>0&&Number.isFinite(V+L));
    cache.set(key,{V,L});
    return {V,L};
  }
  try{
    const s={...defaults,...cond12,airMix:"enthalpy",balance:"balfl6"};
    const {links}=parseRoutes(s.routes,s);
    for(const mode of ["base","V","L","VL"]){
      const engine={HAPropsSI:(...args)=>cp.HAPropsSI(...args),PropsSI:(out,...args)=>{
        if(!["V","L"].includes(out)||!mode.includes(out)) return cp.PropsSI(out,...args);
        assert.equal(args.at(-1),"R32");
        return trn(cp.PropsSI("T",...args),cp.PropsSI("D",...args))[out];
      }};
      const r=solveNetwork(engine,s,links);
      assert.ok(r.imbalance<.1 && r.error<500);
      console.log(mode,{kW:r.energy/1000,air:r.airOut,dp:r.dp/1000,straight:r.drops.straight/1000,bend:r.drops.bend/1000,subcool:r.margin});
      if(mode!=="base") continue;
      const groups={};
      for(const t of r.tubeStates) for(const m of t.detail.trace.records){
        const states=m.state?[[m.phase,m.state,m.temp]]:[["satL",m.liquid,m.bubbleLocal],["satV",m.vapor,m.bubbleLocal+m.glideLocal]];
        for(const [phase,state,temp] of states){
          const ref=trn(temp+273.15,state.rho);
          const row=groups[phase]??={count:0,V:0,L:0};
          row.count++;
          row.V=Math.max(row.V,100*Math.abs(state.mu/ref.V-1));
          row.L=Math.max(row.L,100*Math.abs(state.k/ref.L-1));
        }
      }
      console.log("REFPROP",values[2],groups);
    }
  }finally{worker.postMessage(null)}
}
