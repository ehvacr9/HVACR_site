import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {parseRoutes} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {colburn} from "../assets/coil-correlations.js";
import {frictionFactor} from "../assets/coil-air.js";

const cp=await init(),base={...defaults,mode:"dew",fluid:"R134a"};
function verify(styleFin,g){
  const {n,d,dc,a,b,p,t,dh,dhF,outer,total}=g;
  const ratio=outer/(Math.PI*d*total);
  const j=(re,trace)=>colburn(styleFin,n,re,d,dc,a,b,p,t,dh,trace);
  const h=re=>re*j(re);
  const marker=styleFin==="slit"?700:1000;
  const trace={};
  j(marker,trace);
  if(styleFin==="plain" || styleFin==="slit" && n<=2){
    assert.equal(trace.band,undefined);
    if(styleFin==="plain" && n===1) assert.equal(trace.constant,.108);
  }else{
    assert.equal(trace.band.method,"rational");
    assert.equal(trace.blend.power,1);
    for(const re of [trace.band.lower,trace.band.upper]){
      const edge={},step=.001;
      const y=re*j(re,edge);
      assert.equal(edge.blend,undefined);
      // Independent one-sided differences of log response against log Re.
      const before=re*(1-h(re-step)/y)/step,after=re*(h(re+step)/y-1)/step;
      assert.ok(Math.abs(before-edge.slope)<.0001 && Math.abs(after-edge.slope)<.0001,
        [styleFin,n,re,before,edge.slope,after].join(" "));
    }
  }
  let heat=0,drop=0;
  for(let re=300;re<=8000;re++){
    const next=h(re),loss=frictionFactor({styleFin},g,re,dhF,ratio).f*re**2;
    assert.ok(next>heat && loss>drop,[styleFin,n,p,re,heat,next,drop,loss].join(" "));
    heat=next;
    drop=loss;
  }
}

for(const styleFin of ["plain","slit","louver"]) for(let rows=1;rows<=6;rows++){
  const s={...base,styleFin,rows};
  // Full dry condenser rating, including acceleration and the outlet density.
  let last;
  for(let flow=600;flow<=2400;flow+=50){
    const {g,summary}=solve(cp,{...s,flow});
    assert.ok(summary.pass && (!last || g.ha>last.ha && g.dpAir>last.dpAir),[styleFin,rows,flow].join(" "));
    last=g;
  }
  verify(styleFin,last);
  for(const dims of [{fp:1.25},{fp:3},{pt:31.75,pl:25,od:11.8,id:10,fp:2.1,th:.1},
    {pt:21,pl:12.7,od:7.52,id:6,fp:1.4}]){
    verify(styleFin,solve(cp,{...s,...dims,flow:1300}).g);
  }
  const band=last.colburnTrace.band;
  if(band && [3,6].includes(rows)){
    const switchFlow=2400*(styleFin==="slit"?700:1000)/last.re;
    let previous;
    for(const factor of [.99,1,1.01]){
      const job={...s,ncuts:2,flow:switchFlow*factor,airMix:"enthalpy"};
      const {links,paths}=parseRoutes(presetRoutes(job,"row"),job);
      const r=solveNetwork(cp,{...job,branchStarts:paths.map(ids=>ids[0])},links);
      assert.ok(r.summary.pass && r.error<500 && r.tubeStates.every(t=>t.heatBlended));
      assert.ok(!previous || r.bankAll.ha>previous.bankAll.ha && r.dpAir>previous.dpAir);
      previous=r;
    }
  }
  console.log(styleFin,rows,"rows OK",band?[band.lower,band.upper]:"single fit");
}
