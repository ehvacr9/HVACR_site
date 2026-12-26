import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {wetSurface,finishFilm,wetStudies} from "../assets/coil-wet.js";
import {networkViews,parseRoutes} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {caseRows,caseCsv} from "../assets/coil-case.js";
import {reportHTML} from "../assets/coil-report.js";

const cp=await init();
const close=(v,target,tol=1e-9)=>assert.ok(Math.abs(v-target)<=tol*Math.max(1,Math.abs(target)),v+" != "+target);
const sum=(rows,fn)=>rows.reduce((v,t)=>v+fn(t),0);
const specimens={
 plain:{od:9.97,th:.13,fp:2.03},wave:{od:10.09,th:.12,fp:2.03},
 slit:{od:7.264,id:6.35,fp:1.6,th:.076,pt:21.65,pl:12.7},louver:{od:10.09,th:.12,fp:2.03}
};
function setup(styleFin,rh,gradient,wetModel="auto"){
 const s={...defaults,mode:"evap",styleFin,airMix:"enthalpy",headerMode:"ideal",fluid:"R410A",
  air:27,sat:7,mass:.022,paths:4,ncuts:8,across:8,rows:2,flow:990,rh,wetModel,finProfile:"study",...specimens[styleFin]};
 const h=s.across*s.pt+6;
 s.airProfile=h+" "+(s.pt/4+3)+"\n"+h*.1+" "+(gradient?1.2:1.85)+"\n"+h*.9+" "+(gradient?2.5:1.85);
 const {links,paths}=parseRoutes(presetRoutes(s,"depth"),s);
 s.branchStarts=paths.map(ids=>ids[0]);
 return {s,links};
}

// Independent spot values at ReDc=1400, ReFilm=0.4. kg/s distributed
// over all rows, not a separate film flow repeated for each tube.
const fits={
  wave:[300,3500,.01326040139158416,.088012099789298],
  slit:[550,2000,.013413685142447689,.1775440574291167],
  louver:[400,3000,.02809353889053203,.28818617339646385]
};
for(const [style,[lo,hi,j,f]] of Object.entries(fits)){
  const {s}=setup(style,50,false);
  const g={n:s.rows,reF:1400,dc:(s.od+2*s.th)/1000,fluxF:4,air:{cp:1010},pr:.7};
  const sample=wetSurface(s,g);
  close(sample.j,j,1e-12);
  close(sample.ha,j*4040/.7**(2/3));
  for(const reF of [lo,hi]) assert.ok(!wetSurface(s,{...g,reF}).reason);
  for(const reF of [lo-.1,hi+.1]) assert.ok(wetSurface(s,{...g,reF}).reason);
  for(const overrides of [{finProfile:"nominal"},{wetModel:"dry"},{pt:20},{pattern:"inline"},{fp:3.9}])
    assert.ok(wetSurface({...s,...overrides},g).reason);
  if(sample.film){
    const flow=.4*.001*(s.length/1000)*s.rows/2;
    const stub={PropsSI(...args){
      assert.deepEqual(args,["V","T",284.15,"Q",0,"Water"]);
      return .001;
    }};
    Object.assign(sample,{factor:1,waterFlow:flow/2,waterMoment:5*flow});
    const film=finishFilm(stub,s,[sample,{waterFlow:flow/2,waterMoment:6*flow}]);
    close(film.filmRe,.4);
    assert.throws(()=>finishFilm({PropsSI:()=>Infinity},s,[sample]),/黏度/);
  }
  close(sample.f,f,1e-12);

  // Representative circuit, independence of manual j and f and loss basis.
  s.airProfile="";
  const r=solve(cp,s);
  assert.ok(r.pressureAir.wet.factor>0&&r.pressureAir.wet.f>0);
  assert.ok(reportHTML(r,s).includes(wetStudies[style].name));
  if(sample.film){
    const p=r.pressureAir;
    close(p.endCheck.fBack,p.f);
    close(p.dpAir,p.fluxF**2/2*(p.f*r.g.outer/(p.minArea*p.rhoM)+(1+p.sigmaAir**2)*(1/p.rho2-1/p.rho1)));
    assert.ok(reportHTML(r,s).includes("濕面分列假設增量"));
    const one=solve(cp,{...s,rows:1,kc:100,ke:100,lossBasis:"core"});
    const l=one.pressureAir;
    close(l.kc+l.ke,0);
    close(l.endCheck.fBack,l.f);
    assert.ok(l.endCheck.inletExtra>0&&l.endCheck.outletExtra>0);
  }
  const fixed=solve(cp,{...s,airDrop:"power",fC:.045,fM:0,lossBasis:"core",kc:.2,ke:.4});
  assert.equal(fixed.pressureAir.endCheck,undefined);
  close(fixed.g.f,.045);
  close(fixed.pressureAir.kc,.2);
  assert.ok(!fixed.g.wetAir.filmData);
  const heat=solve(cp,{...s,airHeat:"power",jC:.011,jM:0});
  close(heat.pressureAir.j,.011);
  close(heat.pressureAir.meanHa,heat.g.ha);
  assert.ok(heat.pressureAir.wet.f>0);
  const normal=solve(cp,{...s,finProfile:"nominal"});
  assert.ok(normal.warnings.some(w=>w.includes("標準細部尺寸")));
  close(normal.pressureAir.wet.factor,0);
  assert.equal(normal.pressureAir.endCheck,undefined);
}

// Baseline df51401, same geometry and humidity. A change to the reporting
// convention must not silently add losses to the operating point.
const before={
  wave:[[21.28076088065216,3.7828706494145625],[23.068614963886834,3.67221430568282]],
  louver:[[58.152986363656936,4.010729628207611],[60.569152436564664,3.968161809302213]]
};
function checkEnds(style,gradient,r,out,report){
  const [dp,q]=before[style][Number(gradient)],test=r.pressureAir.endCheck;
  close(r.dpAir,dp,1e-7);
  close(r.summary.qKW,q,1e-7);
  let inlet=0,exit=0;
  for(const t of r.tubeStates){
    const l=t.airLoss,w=t.detail.g.wetAir;
    if(!w?.factor){
      assert.equal(l.endCheck,undefined);
      continue;
    }
    close(l.endCheck.fBack,l.f);
    const dynamic=l.fluxF**2/2,share=l.weight*w.factor;
    if(t.row===1) inlet+=share*dynamic*.42*(1-l.sigmaAir**2)**2/l.rho1;
    else close(l.endCheck.inletExtra,0);
    if(t.row===r.pressureAir.byRow.length) exit+=share*dynamic*(1-l.sigmaAir)**2/l.rho2;
    else close(l.endCheck.outletExtra,0);
  }
  close(test.inletExtra,inlet);
  close(test.outletExtra,exit);
  close(test.endExtra,inlet+exit);
  close(test.comparisonDrop,r.dpAir+inlet+exit);
  close(out.get("濕面分列假設增量"),test.endExtra);
  close(out.get("濕面分列假設壓降（僅供比較）"),test.comparisonDrop);
  assert.ok(report.includes("濕面分列假設增量")&&test.endExtra>0);
  console.log(style,gradient?"gradient":"uniform","baseline / rated / separate Pa",dp,r.dpAir,test.comparisonDrop);
}

function run(style,rh,gradient,wetModel="auto"){
  const {s,links}=setup(style,rh,gradient,wetModel);
  const r=solveNetwork(cp,s,links),p=r.pressureAir,states=r.tubeStates;
  const rows=caseRows(r,s),out=new Map(rows.map(([k,,v])=>[k,v]));
  const {report,process}=networkViews(r,s);
  assert.ok(!/NaN|undefined|Infinity/.test(report+process+caseCsv(rows,null,r)));
  assert.ok(r.summary.pass&&r.imbalance<=.1&&r.waterError<1e-8&&r.pass<=r.maxPass);
  close(out.get("空氣側壓降"),r.dpAir);
  close(out.get("氣側面積平均熱傳係數"),p.meanHa);
  close(sum(states,t=>t.airLoss.weightedDrop),r.dpAir);
  close(sum(states,t=>t.ha)/states.length,p.meanHa);
  close(sum(states,t=>sum(t.detail.trace.records,m=>m.moisture*m.weight)),r.surfaceWater);
  close(r.cond,r.dryMass*(r.w-r.wo),1e-8);
  if(before[style]&&rh===50&&wetModel==="auto") checkEnds(style,gradient,r,out,report);
  else assert.equal(p.endCheck,undefined);
  if(rh===20){
    assert.ok(!p.wet&&r.cond===0);
  }else if(wetModel==="dry"){
    assert.ok(r.cond>0&&p.wet.factor===0&&!p.wet.filmData);
  }else{
    const study=wetStudies[style];
    assert.ok(p.wet.factor>0&&p.wet.factor<=p.wet.length&&p.wet.length<=1&&r.cond>0);
    assert.ok(p.sources.heat.includes(study.name)&&p.sources.loss.includes(study.name)&&report.includes(study.name));
    if(study.film){
      const film=p.wet.filmData;
      const temp=sum(states,t=>sum(t.detail.trace.records,m=>m.surface*m.moisture*m.weight))/r.surfaceWater;
      close(film.waterTemp,temp);
      close(film.waterMu,cp.PropsSI("V","T",temp+273.15,"Q",0,"Water"));
      close(film.gamma,r.surfaceWater/(s.rows*s.length/1000));
      close(out.get("水膜雷諾數"),2*film.gamma/film.waterMu);
      assert.ok(report.includes("水膜雷諾數"));
    }
    for(const t of states){
      const {g,trace}=t.detail,loss=t.airLoss,w=g.wetAir;
      const beta=sum(trace.records,m=>m.weight*(m.blend??0));
      assert.ok(!w?.reason,w?.reason);
      close(beta,w?.factor??0);
      close(t.ha,g.ha+beta*((w?.ha??g.ha)-g.ha));
      close(loss.f,loss.factor.f+beta*((w?.f??loss.factor.f)-loss.factor.f));
      if(style!=="plain") assert.ok(loss.kc===0&&loss.ke===0);
      if(beta&&study.film) close(w.filmData.filmRe,p.wet.filmData.filmRe);
      if(beta&&style!=="plain") close(w.jFit.terms[0][1],g.reF);
      for(const m of trace.records) if(m.wet) close(m.haWet,g.ha+m.blend*(w.ha-g.ha));
    }
  }
  console.log(style,gradient?"gradient":"uniform",rh,wetModel,r.pass,"passes",
    [r.summary.qKW,r.airOut,r.cond*3600,p.meanHa,r.dpAir,100*(p.wet?.factor??0),r.imbalance].map(x=>x.toFixed(6)).join(" "));
  return r;
}

for(const style of Object.keys(specimens)){
  for(const grad of [false,true]){
    const dry=run(style,20,grad),wet=run(style,50,grad),control=run(style,50,grad,"dry");
    assert.ok(wet.dpAir>control.dpAir&&wet.dpAir>dry.dpAir);
    assert.ok(Math.abs(wet.pressureAir.meanHa-control.pressureAir.meanHa)>.01);
  }
}

// A single bank straddling the upper Re limit under nonuniform airflow.
{
  const {s,links}=setup("slit",50,true);
  s.flow=1440;
  const r=solveNetwork(cp,s,links);
  let corrected=0,fallback=0;
  for(const t of r.tubeStates){
    const g=t.detail.g,w=g.wetAir;
    if(!w) continue;
    if(g.reF>2000){
      assert.match(w.reason,/局部 Re/);
      close(t.ha,g.ha);
      close(t.airLoss.f,t.airLoss.factor.f);
      fallback++;
    }else if(w.factor>0) corrected++;
  }
  assert.ok(r.summary.pass&&fallback>0&&corrected>0);
  assert.ok(r.warnings.some(message=>message.includes("局部 Re")));
  console.log("Mixed applicability:",corrected,"corrected,",fallback,"out of range");
}
