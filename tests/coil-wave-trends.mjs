import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve} from "../assets/coil-model.js";
import {colburn} from "../assets/coil-correlations.js";
import {frictionFactor} from "../assets/coil-air.js";

const cp=await init();
const base={...defaults,mode:"dew",fluid:"R134a",styleFin:"wave",flow:1270};
const expected=[[640,1500],[680,1412],[740,1298],[800,1200],[800,1200],[800,1200]];

// Fixed inlet properties: check both scaled responses, including derivatives
// from independently sampled values immediately outside the selected band.
function verify(g,power){
  const at=re=>{
    if(power===2) return frictionFactor(base,g,re,g.dhF);
    const trace={};
    colburn("wave",g.n,re,g.d,g.dc,g.a,g.b,g.p,g.t,g.dhF,trace);
    return trace;
  };
  const y=re=>at(re).value*re**power;
  const {band,blend}=at(1000);
  const {lower,upper,method}=band;
  assert.ok(!band.warning && lower>=300 && lower<=800 && upper>=1200 && upper<=3200);
  const h=.001;
  for(const r of [lower,upper]){
    const edge=at(r);
    assert.ok(!edge.blend);
    const v=y(r),before=r*(1-y(r-h)/v)/h,after=r*(y(r+h)/v-1)/h;
    assert.ok(Math.abs(before-edge.slope)<.0001 && Math.abs(after-edge.slope)<.0001,
      `slopes at ${r}: ${before} / ${edge.slope} / ${after}`);
  }
  if(method==="rational"){
    assert.equal(blend.low.terms[0][1],lower);
    assert.equal(blend.high.terms[0][1],upper);
    assert.ok(blend.low.slope>0 && blend.high.slope>0 && band.secant>0);
    // Equivalent Bernstein basis of the rational quadratic (Durkan eq. 4).
    const x=Math.log(1000/lower)/Math.log(upper/lower);
    const A=band.secant*(1-x)**2+blend.high.slope*x*(1-x);
    const B=band.secant*x**2+blend.low.slope*x*(1-x);
    const logY=(A*Math.log(y(lower))+B*Math.log(y(upper)))/(A+B);
    assert.ok(Math.abs(logY-Math.log(y(1000)))<1e-12);
  }
  let last=y(300);
  for(let re=301;re<=8000;re++){
    const next=y(re);
    assert.ok(next>last,`Nr=${g.n} power=${power} Re=${re} ${next} <= ${last}`);
    last=next;
  }
}

for(let rows=1;rows<=6;rows++){
  // Full solver: pressure includes outlet density and acceleration.
  const results=[];
  for(let flow=600;flow<=2400;flow+=50){
    const {g,summary}=solve(cp,{...base,rows,flow});
    const prev=results.at(-1);
    assert.ok(summary.pass && (!prev || g.ha>prev.ha && g.dpAir>prev.dpAir));
    results.push({flow,ha:g.ha,dpAir:g.dpAir});
  }
  console.log(rows,"rows",results.filter(v=>[1100,1300,1500].includes(v.flow)));
  for(const dims of [{},{fp:1.25},{fp:1.4},{fp:3},{pt:31.75,pl:25,od:11.8,id:10,fp:2.1,th:.1},
    {pt:21,pl:12.7,od:7.52,id:6,fp:1.4}]){
    const {g,pressureAir}=solve(cp,{...base,rows,...dims});
    const j=g.colburnTrace.band,f=pressureAir.factor.band;
    if(!dims.fp){
      assert.deepEqual([j.lower,j.upper],expected[rows-1]);
      assert.equal(f.method,"cubic");
    }
    if(rows===1 && dims.fp===1.25){
      assert.equal(j.method,"cubic");
      assert.equal(f.method,"rational");
      assert.ok(f.lower<j.lower && f.upper>j.upper);
    }
    verify(g,1);
    verify(g,2);
  }
}
for(const [dims,warning] of [
  [{pl:12.7},/已達搜尋上限/],
  [{pt:38.1,pl:12.7,od:12.7,id:11},/曲線可能反轉/]
]){
  const r=solve(cp,{...base,rows:1,...dims});
  assert.match(r.pressureAir.warning,warning);
  assert.ok(r.warnings.includes(r.pressureAir.warning));
}
