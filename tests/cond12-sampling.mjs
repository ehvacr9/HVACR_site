// Frozen tube states. Local HTC sensitivity only, not a second coil solution.
import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork,tube} from "../assets/coil-model.js";
import {cond12} from "./coil-samples.js";
import {parseRoutes} from "../assets/coil-network.js";
import {refrigerant} from "../assets/coil-properties.js";
import {shah} from "../assets/coil-correlations.js";
const cp=await init(),s={...defaults,...cond12,airMix:"enthalpy",balance:"balfl6"};
const r=solveNetwork(cp,s,parseRoutes(s.routes,s).links);
const prop=refrigerant(cp,s.fluid),pc=prop("Pcrit","",0,"",0);
const stats={};
let skipped=0;
for(const t of r.tubeStates){
  const {G,g,trace}=t.detail;
  const film=(mu,k,c)=>tube(G*g.i/mu,c*mu/k).nu*k/g.i;
  const sat=(p,q)=>film(...["V","L","C"].map(key=>prop(key,"P",p,"Q",q)));
  let p=t.pIn;
  for(const m of trace.records){
    const next=p-m.straight,avg=(p+next)/2;
    const x=(pressure,h)=>{
      const l=prop("H","P",pressure,"Q",0);
      return (h-l)/(prop("H","P",pressure,"Q",1)-l);
    };
    const a=x(p,m.h),b=x(next,m.next);
    let htc;
    if(m.state && (m.zone===0?a>1&&b>1:a<0&&b<0)){
      // supht.for 137–181, liqph.for 206–240. Pure R32, no phase crossing.
      const start=prop("T","P",p,"H",m.h),end=prop("T","P",next,"H",m.next);
      const n=m.zone===0?Math.max(4,2*Math.abs(Math.trunc(start-end))):Math.max(1,Math.trunc(start-273.15-t.airIn));
      const means=["V","L","C"].map(key=>{
        let total=0;
        for(let j=0;j<=n;j++){
          const pressure=j===0?p:m.zone===0?next:p+(next-p)*j/n;
          total+=prop(key,"P",pressure,"T",start+(end-start)*j/n);
        }
        return total/(n+1);
      });
      htc=film(...means);
    }else if(!m.state && a>=0 && a<=1 && b>=0 && b<=1){
      // phase4 / HTCCON2. Estimate local pressure from straight friction only.
      const q=Math.max(.5*a,x(avg,(m.h+m.next)/2));
      const liquid=sat(avg,0);
      htc=shah(q,avg/pc,liquid,liquid,sat(avg,1));
    }else{skipped++;p=next;continue}
    p=next;
    const delta=100*(htc/m.htc-1);
    assert.ok(Number.isFinite(delta));
    const st=stats[m.phase]??={count:0,sum:0,maxAbs:0};
    st.count++;st.sum+=delta;
    st.maxAbs=Math.max(st.maxAbs,Math.abs(delta));
  }
  assert.ok(Math.abs(p-t.bend-t.pOut)<1e-5);
}
assert.equal(Object.values(stats).reduce((n,v)=>n+v.count,skipped),r.actualSteps);
console.log("Skipped boundary segments",skipped);
for(const [phase,v] of Object.entries(stats)) console.log(phase,v.count,v.sum/v.count,v.maxAbs);
