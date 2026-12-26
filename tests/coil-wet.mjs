import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {wetSurface,wetWeight} from "../assets/coil-wet.js";
import {networkViews,parseRoutes,tubeMap} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {caseRows,caseCsv} from "../assets/coil-case.js";

const cp=await init();
const near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+" != "+b);
const sum=(list,get)=>list.reduce((acc,x)=>acc+get(x),0);
const base={...defaults,mode:"evap",styleFin:"plain",airMix:"enthalpy",headerMode:"ideal",
  fluid:"R410A",air:27,sat:7,mass:.026,paths:4,ncuts:8,across:8,flow:1500,od:9.97,th:.13,fp:2.03};
const uniform="209.2 9.35\n20 1.85\n180 1.85";
const gradient="209.2 9.35\n20 1.2\n180 2.5";
const {links,paths}=parseRoutes(presetRoutes(base,"depth"),base);
base.branchStarts=paths.map(ids=>ids[0]);

// Regression of the exponents in Wang et al., Eqs. (26) and (27).
for(const n of [2,4,6]){
  const g={n,dc:.01023,p:.00203,reF:2000,apo:1,outer:18,fluxF:4,air:{cp:1010},pr:.7};
  const wet=wetSurface(base,g);
  const j=n===4?.29773/(2000**.364*18**.168):.4*18**.159/(n**1.261*2000**(.468-.04076*n));
  near(wet.j,j);
  near(wet.ha,j*4040/.7**(2/3));
  near(wet.f,28.209*(10.23/2.03)**1.3405/(2000**.5653*n**.1026*18**1.3343));
  for(const changes of [{n:1},{n:3},{n:5},{reF:300},{reF:5500}]){
    assert.ok(wetSurface(base,{...g,...changes}).reason);
  }
  for(const changes of [{pt:20},{pl:25},{fp:1.7},{wetModel:"dry"},{styleFin:"wave"},{styleFin:"slit"},{styleFin:"louver"}])
    assert.ok(wetSurface({...base,...changes},g).reason);
}
for(const [x,y] of [[-1,0],[0,0],[.25,.5],[.5,1],[.9,1]]) near(wetWeight(x).blend,y);

function run(rh,airProfile,wetModel="auto",mass=base.mass){
  const s={...base,rh,airProfile,wetModel,mass};
  const r=solveNetwork(cp,s,links),p=r.pressureAir,states=r.tubeStates;
  assert.ok(r.summary.pass&&r.waterError<1e-8&&r.pass<=r.maxPass);
  const rows=caseRows(r,s),out=new Map(rows.map(([name,,v])=>[name,v]));
  const {report,process}=networkViews(r,s);
  assert.ok(!/NaN|undefined|Infinity/.test(report+process+caseCsv(rows,null,r)+tubeMap(r,s,"wet")));
  near(out.get("空氣側壓降"),r.dpAir);
  near(out.get("氣側面積平均熱傳係數"),p.meanHa);
  near(p.meanHa,sum(states,t=>t.ha)/states.length);
  near(sum(states,t=>t.cond)+r.outletWater,r.cond);
  near(r.mixedWater+r.surfaceWater,r.cond);
  near(sum(states,t=>sum(t.detail.trace.records,m=>m.weight*m.moisture)),r.surfaceWater);
  near(r.cond,r.dryMass*(r.w-r.wo),1e-8);
  if(rh===90){
    assert.equal(r.rhOut,100);
    assert.ok(r.mixedWater>0&&r.mixedWater<r.cond);
    near(cp.HAPropsSI("W","T",r.airOut+273.15,"P",s.atm*1000,"R",1),r.wo);
    assert.match(report,/混風析水/);
  }
  near(sum(states,t=>t.ua),r.ua);
  if(p.local){
    near(sum(states,t=>t.airLoss.weightedDrop),r.dpAir);
    near(sum(states.slice(0,s.across),t=>t.airLoss.pathDrop*t.airLoss.weight),r.dpAir);
  }
  for(const t of states){
    const {g,trace}=t.detail,loss=t.airLoss;
    const blend=sum(trace.records,m=>m.weight*(m.blend??0));
    near(blend,g.wetAir?.factor??0);
    near(sum(trace.records,m=>m.weight*(m.haWet??g.ha)),t.ha);
    near(sum(trace.records,m=>m.weight*m.conductance),t.ua);
    for(const m of trace.records){
      near(m.conductance,1/(m.ri+(m.raWet??g.ra)));
      if(!m.wet) continue;
      near(m.wetBypass,Math.exp(-m.area*m.haWet/trace.C));
      assert.ok(m.surface<=trace.dew+1e-7&&Math.abs(m.wetError)<1e-7);
    }
    if(!loss) continue;
    const dryF=loss.factor.f;
    near(loss.f,dryF*(1-blend)+(g.wetAir?.f??0)*blend);
    near(loss.kc,blend*.42*(1-loss.sigmaAir**2)**2);
    near(loss.ke,blend*(1-loss.sigmaAir)**2);
    if(t.row!==1) near(loss.entryLoss,0);
    if(t.row!==s.rows) near(loss.exitLoss,0);
  }
  if(rh===20){
    assert.equal(r.cond,0);
    assert.ok(!p.wet);
  }else{
    assert.ok(r.cond>0&&p.wet.length>0&&p.wet.length<1);
    if(wetModel==="auto"){
      assert.ok(p.wet.factor>0&&p.wet.factor<=p.wet.length);
      assert.match(r.models[1],/1997/);
      assert.match(process,/逐管乾濕狀態/);
    }else assert.equal(p.wet.factor,0);
  }
  console.log(rh,!airProfile?"default":airProfile===uniform?"flat":"gradient",wetModel,r.pass+" passes",
    [r.summary.qKW,r.airOut,r.cond*3600,p.meanHa,r.dpAir,100*(p.wet?.length??0),r.imbalance].map(v=>v.toFixed(6)).join(" "));
  return r;
}
for(const airProfile of [uniform,gradient]){
  const dry=run(20,airProfile),wet=run(50,airProfile),control=run(50,airProfile,"dry");
  assert.ok(wet.dpAir>dry.dpAir&&wet.dpAir>control.dpAir);
  assert.ok(Math.abs(wet.pressureAir.meanHa-control.pressureAir.meanHa)>.01);
}
run(50,"");
// Saturated discharge from mixing streams on the same coil.
for(const profile of [uniform,gradient]) run(90,profile,"auto",.059);
const sample=solve(cp,{...base,rh:50});
assert.ok(sample.pressureAir.wet.factor>0&&sample.cond>0);
const power=solve(cp,{...base,rh:50,airDrop:"power",fC:.045,fM:0,lossBasis:"core",kc:.2,ke:.4});
near(power.g.f,.045);
near(power.pressureAir.kc,.2);
near(power.pressureAir.ke,.4);
const customJ=solve(cp,{...base,rh:50,airHeat:"power",jC:.011,jM:0});
near(customJ.g.j,.011);
near(customJ.pressureAir.meanHa,customJ.g.ha);
assert.ok(customJ.pressureAir.wet.factor>0);
