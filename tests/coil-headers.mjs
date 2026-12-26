// Run with node tests/coil-headers.mjs. SI except for the form inputs.
import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {headerGeometry,headerFriction,divideHeader,collectHeader} from "../assets/coil-headers.js";
import {parseRoutes,networkViews} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {caseRows} from "../assets/coil-case.js";
import {cond12} from "./coil-samples.js";

const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,a+" vs "+b);
const sum=values=>values.reduce((a,b)=>a+b,0);
const dims={headerMode:"U",headerIn:12,headerOut:12,headerSpan:400,paths:3};
const geo=headerGeometry(dims);
assert.equal(headerGeometry({headerMode:"ideal"}),null);
for(const bad of [{headerMode:"V"},{headerSpan:0},{headerIn:NaN},{headerOut:-2},{paths:1},{commonInlet:true}])
  assert.throws(()=>headerGeometry({...dims,...bad}),/集管/);
near(geo.inlet,.012);
near(geo.length,.2);
near(headerFriction(50),64/50);
near(headerFriction(1000),.064);
// Three equal taps, incompressible fluid, compare against Hagen–Poiseuille.
const liquid=k=>({Q:-1,D:1000,V:.001})[k];
const shares=[1/3,1/3,1/3],ends=[1,2,3].map(i=>({p:1e5,h:i*1000}));
const flow=[shares,.003],inlet=divideHeader(liquid,geo,...flow,1e5,1e4);
const unit=128*.001*.2*(.001/1000)/(Math.PI*.012**4);
const same=collectHeader(liquid,geo,...flow,ends);
const opposite=collectHeader(liquid,{...geo,mode:"Z"},...flow,ends);
for(const line of [inlet,same]){
  near(line.loss[0],0);
  near(line.loss[1],2*unit);
  near(line.loss[2],3*unit);
}
near(same.segments[1].h,2500);
near(opposite.segments[1].h,1500);
near(opposite.loss[0],3*unit);
near(opposite.loss[1],2*unit);
near(opposite.loss[2],0);
const mix=(key,a,p,b,q)=>key==="V" ? (q===0 ? .001 : .00001) : key==="Q" ? .25 : 100;
const section=divideHeader(mix,geo,...flow,1e5,1e4).segments[0];
near(section.mu,1/(.75/.001+.25/.00001),1e-14);
assert.throws(()=>divideHeader(liquid,geo,...flow,.001,1e4),/集管/);

const cp=await init();
function check(s,routes=presetRoutes(s,"depth")){
  const {links,paths,tail}=parseRoutes(routes,s);
  s={...s,branchStarts:paths.map(ids=>ids[0])};
  const r=solveNetwork(cp,s,links);
  const {report,process}=networkViews(r,s);
  assert.doesNotMatch(report+process,/undefined|NaN|Infinity/);
  assert.equal(r.balance,"coupled");
  assert.ok(r.summary.pass && r.imbalance<=.1 && r.error<r.history.at(-1).tolerance);
  near(sum(r.shares),1,1e-12);
  near(sum(Object.values(r.drops)),r.dp);
  const weighted=values=>sum(values.map((v,i)=>v*r.shares[i]));
  const last=r.history.at(-1);
  near(weighted(last.loss)+last.tailDrop,r.dp);
  assert.ok(report.includes("冷媒直管摩擦 kPa</td><td>"+Number((r.drops.straight/1000).toFixed(6))+"</td>"));
  const csv=new Map(caseRows(r,s).map(([key,,v])=>[key,v]));
  near(csv.get("冷媒側壓降"),r.dp/1000);
  console.log(s.fluid,s.headerMode,s.headerIn,r.pass,"passes",r.dp.toFixed(3),"Pa",r.shares.map(v=>(100*v).toFixed(4)).join(","));
  if(s.headerMode==="ideal"){
    assert.equal(r.headers,undefined);
    near(csv.get("B1 分流比"),100*r.shares[0]);
    assert.match(report,/理想集管/);
    assert.doesNotMatch(process,/Darcy f/);
    return r;
  }
  const h=r.headers;
  assert.match(report,/各支路壓降平衡/);
  assert.match(process,/Darcy f/);
  assert.equal(h.inlet.segments.length,paths.length-1);
  assert.equal(h.collector.segments.length,paths.length-1);
  near(h.inlet.loss[0],0);
  near(h.collector.loss[s.headerMode==="U"?0:paths.length-1],0);
  near(weighted(h.inlet.loss),r.drops.inlet);
  near(weighted(h.collector.loss),r.drops.outlet);
  near(csv.get("進口集管加權壓降"),r.drops.inlet);
  near(csv.get("出口集管加權壓降"),r.drops.outlet);
  near(weighted(paths.map(ids=>r.tubeStates[ids.at(-1)-1].hOut)),h.h);
  assert.ok(r.history.every(t=>t.inlet.length===paths.length && t.collector.length===paths.length));
  for(const [k,t] of r.history.slice(0,-1).entries()){
    near(t.weightSum,sum(t.weights));
    t.weights.forEach((v,i)=>{
      near(v,t.shares[i]*(t.loss[0]/t.loss[i])**(1/1.75));
      near(r.history[k+1].shares[i],t.shares[i]+t.relaxation*(v/t.weightSum-t.shares[i]),1e-12);
    });
  }
  for(const [i,ids] of paths.entries()){
    const b=h.paths[i],first=r.tubeStates[ids[0]-1],end=r.tubeStates[ids.at(-1)-1];
    near(first.mass,s.mass*r.shares[i]);
    near(first.hIn,r.hin);
    near(first.pIn,r.pin-b.inlet);
    near(end.pOut-b.outlet,h.p+b.residual);
    near(first.pIn-end.pOut,b.coil);
    near(b.inlet+b.coil+b.outlet,b.loss);
    near(b.loss,last.loss[i]);
    near(csv.get("B"+(i+1)+" 分流比"),100*r.shares[i]);
    assert.ok(Math.abs(b.residual)<h.tolerance);
    assert.equal(end.bend,0);
  }
  if(tail.length){
    const first=r.tubeStates[tail[0]-1];
    near(first.pIn,h.p);
    near(first.hIn,h.h);
    near(first.mass,r.mass);
    near(h.p-r.pout,last.tailDrop);
  }else{
    assert.doesNotMatch(report+process,/共同尾管/);
    near(h.p,r.pout);
    near(h.h,r.h);
  }
  return r;
}
const s={...defaults,...dims,mode:"evap",fluid:"R410A",sat:7,paths:8,mass:.06,air:27,rh:50,
  ncuts:8,styleFin:"plain",airMix:"enthalpy"};
const ideal=check({...s,headerMode:"ideal"});
const u=check(s),z=check({...s,headerMode:"Z"});
const wide=check({...s,headerIn:22,headerOut:22});
assert.ok(u.shares[0]-z.shares[0]>.005 && u.shares[0]-ideal.shares[0]>.005);
assert.ok(wide.drops.inlet<u.drops.inlet && wide.drops.outlet<u.drops.outlet);
assert.ok(Math.abs(wide.shares[0]-ideal.shares[0])<Math.abs(u.shares[0]-ideal.shares[0]));
check({...defaults,...cond12,headerMode:"U",headerIn:22,headerOut:22,headerSpan:400,airMix:"enthalpy"},cond12.routes);
