// node tests/coil-phase.mjs. Analytic split checks + four coupled CoolProp cases.
import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {headerGeometry,divideHeader} from "../assets/coil-headers.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {parseRoutes,networkViews} from "../assets/coil-network.js";
import {caseRows} from "../assets/coil-case.js";
import {refrigerant} from "../assets/coil-properties.js";

const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<eps,a+" vs "+b);
const settings={...defaults,mode:"evap",fluid:"R410A",sat:7,xin:.2,air:27,rh:50,
  rows:2,across:8,paths:4,flow:1350,mass:.022,ncuts:8,styleFin:"plain",airMix:"enthalpy",
  headerMode:"U",headerLoss:"tee",headerIn:12,headerOut:12,headerSpan:400};
const geo=headerGeometry({...settings,headerLoss:"friction",headerPhase:"seeger"});
assert.equal(headerGeometry(settings).phase,"homogeneous");
assert.equal(headerGeometry({...settings,headerPhase:"seeger",mode:"dew"}).phase,null);
assert.equal(headerGeometry({...settings,headerPhase:"seeger",headerMode:"ideal"}),null);
assert.throws(()=>headerGeometry({...settings,headerPhase:"unknown"}),/分相/);

// Pressure-independent saturation values let us close each phase across
// the entire manifold. In a real header flashing occurs between taps.
const prop=(key,a,p,b,v)=>({H:1e5+2e5*v,Q:(v-1e5)/2e5,D:100,V:1e-4})[key];
function split(x,shares=[.25,.25,.25,.25],g=geo){
  const inlet=divideHeader(prop,g,shares,.01,1e6,1e5+2e5*x);
  const {splits}=inlet;
  near(inlet.energyError,0);
  near(inlet.vaporError,0);
  if(x>=0&&x<=1) near(splits.reduce((s,t,i)=>s+shares[i]*t.xb,0),x);
  for(const [i,t] of splits.entries()){
    near(t.mass*t.feed.h,t.branchMass*t.hb+t.runMass*(t.hr??0));
    if(x>=0&&x<=1){
      assert.ok(t.xb>=0&&t.xb<=1);
      near(t.mass*t.feed.x,t.branchMass*t.xb+t.runMass*(t.xr??0));
      near(t.mass*(1-t.feed.x),t.branchMass*(1-t.xb)+t.runMass*(1-(t.xr??0)));
    }
    if(i+1<splits.length){
      assert.equal(t.hr,inlet.segments[i].h);
      assert.equal(t.hr,splits[i+1].feed.h);
    }
  }
  assert.equal(splits.at(-1).hr,null);
  assert.equal(splits.at(-1).xr,null);
  return splits;
}
const taps=split(.2);
near(taps[0].xb,.2*4**.8);
near(taps[1].ratio,1/3);
near(taps[1].xb,taps[0].xr*3**.8);
near(split(.2,[1-1e-12,1e-12])[0].xr,.04);
const rich=split(.8,[.02,.13,.5,.35]);
assert.ok(rich[0].limited && rich[0].xb===1);
for(const x of [-.01,0,1,1.01]) for(const t of split(x)){
  assert.equal(t.active,false);
  assert.equal(t.inlet.x,x<0||x>1?null:x);
  near(t.hb,1e5+2e5*x);
}
for(const t of split(.2,undefined,{...geo,phase:"homogeneous"})) near(t.xb,.2);

const cp=await init(),flash=refrigerant(cp,settings.fluid); // ASH enthalpy basis
const {links,paths}=parseRoutes(presetRoutes(settings,"depth"),settings);
for(const [headerMode,headerPhase,kw,dp,cv] of [
  ["U","homogeneous",3.96323,2281.06,5.396],["Z","homogeneous",3.95738,2292.49,7.447],
  ["U","seeger",3.93974,2207.90,4.206],["Z","seeger",3.82526,2165.71,11.166]
]){
  const s={...settings,headerMode,headerPhase,branchStarts:paths.map(t=>t[0])};
  const r=solveNetwork(cp,s,links),{inlet,tolerance}=r.headers,last=r.history.at(-1);
  const {report,process}=networkViews(r,s);
  const csv=new Map(caseRows(r,s).map(([k,,v])=>[k,v]));
  assert.match(report,/支取乾度/);
  assert.match(process,/支口分相與焓流/);
  assert.doesNotMatch(report+process,/undefined|NaN|Infinity/);
  assert.ok(r.error<tolerance&&r.imbalance<.001&&last.inletDrift<.1);
  near(r.summary.qKW,kw,.0002);
  near(r.dp,dp,.1);
  near(r.flowCV,cv,.01);
  near(r.shares.reduce((a,b)=>a+b),1);
  near(inlet.energyError,0);
  near(inlet.vaporError,0);
  near(r.energy,r.tubeStates.reduce((sum,t)=>sum+t.heat,0),1e-6);
  for(const [i,t] of inlet.splits.entries()){
    const first=r.tubeStates[paths[i][0]-1];
    assert.equal(first.hIn,t.inlet.h);
    assert.equal(first.pIn,t.inlet.p);
    assert.equal(t.branchMass,first.mass);
    assert.equal(last.inletX[i],t.inlet.x);
    assert.equal(last.inletH[i],t.hb);
    assert.equal(csv.get("B"+(i+1)+" 入口乾度"),t.inlet.x);
    near(flash("Q","P",first.pIn,"H",first.hIn),t.inlet.x,1e-6);
    if(headerPhase==="homogeneous") assert.equal(t.hb,r.hin);
    else if(i) assert.ok(t.inlet.x<last.inletX[i-1]);
  }
  if(headerPhase==="seeger"){
    assert.ok(r.history[0].inletH[0]!==last.inletH[0]);
    assert.ok(r.warnings.some(w=>w.includes("向上支取")));
  }
  console.log(headerMode,headerPhase,r.pass,"passes",r.summary.qKW,r.dp,r.flowCV,last.inletX,r.shares);
}
