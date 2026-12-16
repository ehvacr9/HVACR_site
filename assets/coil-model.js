import {refrigerant} from "./coil-properties.js";
import {airFilm,colburn,cdFin,shah,rifledLoss,bendFactor} from "./coil-correlations.js?v=2";
// UI units are defined once here. All intermediate calculations use SI.
export const groups = [
  ["空氣側", [
    ["air","乾球溫度","°C",32,5,50], ["rh","相對濕度","%",55,0,100],
    ["flow","實際風量","m³/h",3000,1,500000], ["atm","大氣絕壓","kPa",101.325,70,110]
  ]],
  ["冷媒側", [
    ["mass","總質量流率","kg/s",0.04,0.0001,100],
    ["sat","冷凝露點","°C",45,-30,110,"dew"], ["sh","入口過熱度","K",20,0,100,"dew"],
    ["xin","入口乾度","–",.2,0,.99,"evap"],
    ["pressure","入口絕壓","kPa",1160,10,10000,"pt"], ["temp","入口溫度","°C",65,1,180,"pt"],
    ["bend","每彎局部阻力 K","–",1.5,0,20]
  ]],
  ["管排配置", [
    ["rows","管排數","排",4,1,6], ["across","每排管數","支",16,2,100],
    ["paths","並聯迴路","路",4,1,600],
    ["pt","段距","mm",25.4,12,45], ["pl","列距","mm",22,10,45]
  ],"Tube Array Configuration"],
  ["熱傳管資料", [
    ["od","管外徑","mm",9.52,5,16], ["id","管內徑","mm",8.4,3,15],
    ["length","單管有效長","mm",900,100,5000], ["kt","管導熱係數","W/m·K",385,1,500]
  ],"Tube Specifications"],
  ["鰭片資料", [
    ["fp","鰭片節距","mm",2,1,4], ["th","鰭片厚度","mm",0.12,0.05,0.4],
    ["kf","鰭片導熱係數","W/m·K",205,1,500]
  ],"Fin Specifications"]
];
export const fluids = ["R134a","R410A","R32","R407C","R404A","R507A","R22","R125",
  "R152a","R1234yf","R1234ze(E)","R245fa","R290","R600","R600a","R717","R718","R744","R23"];
export function fluidLabel(id) {
  return id.replace(/^R/,"R-");
}
export const defaults = Object.fromEntries(groups.flatMap(([,fields])=>fields.map(([k,,,v])=>[k,v])));
const {PI,log,sqrt,exp,min,max,abs} = Math;
function requireValid(ok,message) {
  if (!ok) throw new RangeError(message);
}
function checked(value,key) {
  requireValid(Number.isFinite(value) && abs(value)<1e30, "無法取得物性 "+key+"，請檢查溫壓與相態。");
  return value;
}

// Hp7.for HYDDIA, FINEF2 and ridhx1.for DT. Uniform rows, AoCor=1.
function bank(s,air) {
  const [d,i,t,p,a,b,l]=[s.od,s.id,s.th,s.fp,s.pt,s.pl,s.length].map(v=>v/1000);
  const n=s.rows, count=n*s.across, dc=d+2*t, diagonal=Math.hypot(b,a/2);
  requireValid(count%s.paths===0,"總管數必須能整除並聯迴路數，才能等長配管。");
  requireValid(i<d && dc<a && dc<diagonal && dc<2*b && t<p,"請檢查內外徑、段距、列距與鰭片淨間隙，管套不可重疊。");
  const face=l*a*s.across, open=face*(1-t/p)*(a-dc)/a;
  const fins=2*l/p*count*(a*b-PI*d**2/4);
  const outer=fins+PI*d*count*l*(1-t/p), inner=PI*i*l*count;
  // HYDDIA scans five NTUB slots, including unused slots.
  const height=(s.across+(n===5 ? .25:-.25))*a;
  const ac=l*(1-t/p)*(height-s.across*d);
  const dh=4*ac*n*b/(outer+2*l/p*n*b*(height-s.across*a)), velocity=s.flow/3600/face, flux=air.rho*s.flow/3600/open;
  const re=flux*dc/air.mu, r=log(re);
  requireValid(re>=300 && re<=8000,"空氣側 Re 超出本工具限制（300–8000），請調整風量或迎風面積。");
  const colburnTrace={};
  const j=colburn(s.styleFin,n,re,d,dc,a,b,p,t,dh,colburnTrace);
  // Site-only air pressure estimate. No corresponding output in COND SI.RES.
  const f=.0267*re**(-.764+.739*a/b+.177*p/dc-.00758/n)*(a/b)**(-15.689+64.021/r)*(p/dc)**(1.696-15.695/r);
  const pr=air.cp*air.mu/air.k;
  const ha=j*flux*air.cp/pr**.66667;
  const ratio=1.27*min(a,diagonal)/d*sqrt(max(a,diagonal)/min(a,diagonal)-.3);
  requireValid(ratio>1 && j>0 && j<.2 && f>0 && f<1,"段距與列距比例或摩擦係數異常，請使用接近範例的標準管排。");
  const z=sqrt(2*ha/(s.kf*t))*d/2*(ratio-1)*(1+.35*log(ratio));
  const eta=Math.tanh(z)/z, effective=outer-fins*(1-eta);
  // Hp7.for FINCON & OVLWET, Cond_1000_July_2018.for lines 233–243.
  // FINCON works in inches, then kW/(m² K). EV uses fixed HTF.
  const fpi=.0254/p,apo=PI*d*l*count*(1-t/p),apm=PI*(i+d)*l*count/2;
  const contact=s.mode==="evap"?1e8:exp(6.902+2.889*(.009*fpi*44.2*.0254/d)**.75*(t/p)**1.25)*5.678263*1.6;
  return {surfaceEfficiency:effective/outer,air,pr,colburnTrace,d,a,b,l,p,t,n,diagonal,height,ac,ratio,effective,apo,apm,contact,fpi,z,fins,dc,dh,flux,j,f,count,face,open,inner,outer,re,velocity,ha,eta,i,total:l*count,
    dpAir:f*outer/open*flux**2/(2*air.rho),ra:1/(effective*ha),wall:(d-i)/(2*s.kt*apm)+1/(contact*apo)};
}

// Hp7.for SPHTC and DPHX1 F_COEFF option 501.
export function tube(re,pr,rifled=false) {
  return {f:.316*re**(-.25),nu:re<2000?4.364:.023*re**.8*pr**.4*(rifled?1.9:1)};
}

// Müller-Steinhagen & Heck (1986), both gradients evaluated at total G.
export function msh(x,l,v) {
  return (l+2*x*(v-l))*(1-x)**(1/3)+v*x**3;
}

// Hp7.for HTEVJU, pure-fluid branch. dx is quality rise per tube.
function boiling(x,l,v,base,flux,latentFlow,db,T,dx,trace) {
  if(x<=0) return base;
  const X=((1-x)/x)**.9*sqrt(v.rho/l.rho)*(l.mu/v.mu)**.1;
  trace.X=X;
  if(dx<.001) return 3.22*base/X**.3;
  const bo=max(1e-12,flux/latentFlow);
  const S=X<1?4048*X**1.22*bo**1.13:2-.1*X**(-.28)*bo**(-.33);
  const pool=207*l.k/db*(flux*db/(l.k*T))**.745*(v.rho/l.rho)**.581*l.pr**.533;
  const F=2.37*(.29+1/X)**.85;
  Object.assign(trace,{bo,S,pool,F,T});
  return S*pool+F*base*(1-x)**.8;
}

export function solve(cp,s,steps=128) {
  return solveCore(cp,s,steps);
}

// Internal one-tube mode shares the same correlations and energy balance
// with the uniform circuit solver. Network pressures in Pa, enthalpy J/kg.
function solveCore(cp,s,steps,section) {
  const evap=s.mode==="evap";
  requireValid(fluids.includes(s.fluid) && ["dew","pt","evap"].includes(s.mode),"請選擇有效工質與入口模式。");
  requireValid(section || Number.isInteger(steps) && steps>=16 && steps<=512,"分段數無效。");
  for (const [,fields] of groups) for(const [key,name,, ,lo,hi,mode] of fields) {
    if (mode && mode!==s.mode && !(evap && key==="sat")) continue;
    requireValid(Number.isFinite(s[key]) && s[key]>=lo && s[key]<=hi &&
      (!["rows","across","paths"].includes(key) || Number.isInteger(s[key])),name+" 超出範圍或格式錯誤。");
  }
  const ha=(out,t=s.air,key="R",v=s.rh/100)=>checked(cp.HAPropsSI(out,"P",s.atm*1000,"T",t+273.15,key,v),out);
  const w=section?.w??ha("W"), vol=ha("V"), hAir=ha("H"), dew=w?ha("D")-273.15:-Infinity;
  const dry=section?.dry??s.flow/3600/vol, ca=section?.ca??ha("C"), C=dry*ca;
  const g=section?.g??bank(s,{rho:(1+w)/vol,...airFilm(s.air,w)});
  const prop=refrigerant(cp,s.fluid);
  if(s.mode!=="pt") requireValid(s.sat+273.15<prop("Tcrit","",0,"",0),"露點須低於工質臨界溫度，請降低露點及進風溫度。");
  const pin=section?section.p:s.mode!=="pt"?prop("P","T",s.sat+273.15,"Q",1):s.pressure*1000;
  let pressure=pin;
  const at=(out,k,v)=>prop(out,"P",pressure,k,v);
  const ts=at("T","Q",1)-273.15, bubble=at("T","Q",0)-273.15;
  const tin=section?at("T","H",section.h)-273.15:evap?bubble+s.xin*(ts-bubble):s.mode==="dew"?ts+s.sh:s.temp;
  if(evap) requireValid(bubble>=0 && ts<s.air,"蒸發泡點須不低於 0 °C，露點須低於進風溫度。");
  else if(!section) {
    requireValid(bubble>s.air,"冷凝泡點須高於進風溫度，請提高冷凝壓力或降低進風溫度。");
    requireValid(tin>=ts-1e-6 && ts>s.air,"冷媒須為飽和或過熱蒸氣，冷凝溫度須高於進風。");
  }
  let hv=at("H","Q",1), hl=at("H","Q",0), reduced=pin/prop("Pcrit","",0,"",0);
  requireValid(reduced<.9,"接近臨界點，超出冷凝模型範圍。");
  const hin=section?section.h:evap?hl+s.xin*(hv-hl):abs(tin-ts)<1e-6?hv:at("H","T",tin+273.15);
  const saturatedIn={liquid:hl,vapor:hv};
  const limit=at("H","T",s.air+273.15);
  const G=4*s.mass/(PI*g.i**2*s.paths);
  function transport(key,v) {
    const mu=at("V",key,v), k=at("L",key,v), cpMass=at("C",key,v), pr=cpMass*mu/k;
    const re=G*g.i/mu;
    return {mu,k,cpMass,pr,re,rho:at("D",key,v),...tube(re,pr,s.rifled)};
  }
  let liquid=transport("Q",0), vapor=transport("Q",1);
  const K=g.total/g.i/s.paths, turns=g.count/s.paths-1;
  const curved=s.bendModel==="hermes";
  const bypass=exp(-1/(g.ra*C));
  const profile=[tin], warnings=new Set();
  const sigma=evap?at("I","Q",0):0;
  const db=evap ? .0146*35*sqrt(2*sigma/(9.81*(liquid.rho-vapor.rho))):0;
  if(curved) warnings.add("回彎中心距假定為段距。空氣壓降另採平片估算。");
  if(evap && ["R410A","R407C","R404A","R507A"].includes(s.fluid)) warnings.add("混合物蒸發以純流體式近似，未使用 HTEVBI 組成修正。");
  const glide=ts-bubble;
  if(Math.abs(glide)>.001) warnings.add("混合冷媒採露點與泡點間線性滑移近似，未計入組成變化的傳質阻力。");
  let h=hin,dp=0,ua=0,cond=0,hi=0,film=0,friction=0,local=0,energy=0;
  const zones=[0,0,0], records=[];
  const zoneStats=["過熱蒸氣","兩相","過冷液"].map(name=>({name,count:0,straight:0,bend:0,momentum:0,ua:0}));
  const fractions=[0,0,0],segments=[];
  let flux=abs(s.air-tin)/(g.ra+g.wall+1/(1500*g.inner))/g.inner;
  // Subdivide each physical tube equally. Refresh the saturation state
  // at tube boundaries. Equal branches share a representative circuit.
  const tubes=turns+1, perTube=Math.ceil(steps/tubes);
  steps=perTube*tubes;
  const densityGap=liquid.rho-vapor.rho;
  let acceleration=0, bubbleLocal=bubble, glideLocal=glide;
  const critical=pin/reduced;
  for(let n=0;n<steps;n++) {
    if(n && n%perTube===0){
      pressure=pin-friction-local-acceleration;
      requireValid(pressure>.85*pin,"壓降相對入口壓力過大，請增加迴路。");
      hv=at("H","Q",1); hl=at("H","Q",0); reduced=pressure/critical;
      liquid=transport("Q",0); vapor=transport("Q",1);
      bubbleLocal=at("T","Q",0)-273.15;
      glideLocal=at("T","Q",1)-273.15-bubbleLocal;
    }
    const x=(h-hl)/(hv-hl), two=x>=0 && x<=1;
    const temp=two?bubbleLocal+x*glideLocal:at("T","H",h)-273.15;
    const zone=two?1:x>1?0:2;
    const rec={index:n+1,tube:Math.floor(n/perTube)+1,zone,phase:zoneStats[zone].name,
      pressure,h,hl,hv,x,temp,flux,liquid,vapor,reduced,bubbleLocal,glideLocal};
    let htc,rho,f,cpRef=Infinity;
    if(two) {
      const base=.023*liquid.re**.8*liquid.pr**.4*liquid.k/g.i;
      // EV3ph.for and phase2 4-9-05.for: mean quality, estimated
      // from previous heat flux until the local energy balance is known.
      const dx=flux*g.inner/(s.mass*tubes*(hv-hl));
      const avg=(x+min(1,max(0,x+(evap?1:-1)*dx/perTube)))/2;
      const vap=vapor.nu*vapor.k/g.i;
      Object.assign(rec,{base,dx,avg,vap});
      if(evap){
        const q=min(avg,.8);
        htc=boiling(q,liquid,vapor,base,flux,G*(hv-hl),db,bubbleLocal+273.15+q*glideLocal,dx,rec);
        rec.q=q; rec.smooth=htc;
        rec.factor=s.rifled?1.9*(G/350)**(-.32):1;
        htc*=rec.factor;
        rec.boiling=htc;
        if(avg>.8) htc+=(vap-htc)*(avg-.8)/.2;
      } else {
        htc=shah(avg,reduced,base,liquid.nu*liquid.k/g.i,vap,rec);
        rec.smooth=htc;
        rec.factor=s.rifled?cdFin(G,avg):1;
        htc*=rec.factor;
      }
      requireValid(htc>0,"兩相熱傳係數無效。");
      rho=1/(avg/vapor.rho+(1-avg)/liquid.rho);
      f=rho*msh(avg,liquid.f/liquid.rho,vapor.f/vapor.rho);
      if(liquid.re<10000) warnings.add("液相基準 Re 低於 10,000，兩相熱傳係數為外推值。");
    } else {
      const state=transport("H",h);
      rec.state=state;
      cpRef=state.pr*state.k/state.mu;
      htc=state.nu*state.k/g.i;
      ({rho,f}=state);
      if(state.re<2000) warnings.add("部分管段為層流，入口發展效應未計。");
      if(state.re<10000 && state.re>=2000) warnings.add("單相 Re 低於 10,000，McAdams 為外推值。");
    }
    const ri=g.wall+1/(htc*g.inner);
    const conductance=1/(ri+g.ra);
    hi+=htc/steps;
    ua+=conductance/steps;
    const correction=s.rifled?rifledLoss(s.id,two):1;
    const straight=f*K*G**2/(2*rho*steps)*correction;
    friction+=straight;
    // Dry bypass model. For a wet surface solve the interface heat balance
    // with Lewis number 1 and saturated air at the effective surface.
    let surface=temp+(s.air-temp)*ri/(ri+1/(C*(1-bypass)));
    let heat=C*(1-bypass)*(surface-s.air), moisture=0;
    rec.trial=surface;
    if(surface>=dew) {
      // Hp7.for EFFNES: IC=1 isothermal refrigerant, IC=2 crossflow.
      const cr=s.mass*cpRef*steps, cmin=min(C,cr), ratio=cmin/max(C,cr);
      const ntu=conductance/cmin;
      const eff=two?1-exp(-ntu):C<cr?-Math.expm1(-ratio*(1-exp(-ntu)))/ratio:
        -Math.expm1(Math.expm1(-ntu*ratio)/ratio);
      Object.assign(rec,{cmin,ratio,ntu,eff,airMin:C<cr});
      heat=eff*cmin*(temp-s.air);
      surface=temp-heat*ri;
    } else {
      // EV July 27, 2015.for HFGWT and Hp7 FINEF2: adjust fin
      // efficiency only. Latent energy already enters via moist enthalpy.
      const wTrial=ha("W",surface,"R",1);
      const wet=1+max(0,(2501000-2360*surface)*(w-wTrial)/(.85*ca*(s.air-surface)));
      const z=g.z*sqrt(wet), area=g.outer-g.fins*(1-Math.tanh(z)/z);
      const wetBypass=exp(-area*g.ha/C);
      Object.assign(rec,{wet,wTrial,z,area,wetBypass,iterations:[]});
      let low=temp,high=dew;
      for(let j=0;j<16;j++) {
        surface=(low+high)/2;
        rec.hSat=ha("H",surface,"R",1);
        heat=dry*(1-wetBypass)*(rec.hSat-hAir);
        const error=surface-temp+heat*ri;
        if(!section) rec.iterations.push([j+1,low,high,surface,rec.hSat,heat,error]);
        if(error>0) high=surface;
        else low=surface;
      }
      rec.wSat=ha("W",surface,"R",1);
      moisture=dry*(1-wetBypass)*max(0,w-rec.wSat);
    }
    flux=abs(heat)/g.inner;
    const delta=heat/steps;
    // Prevent crossing thermal equilibrium in finite strips.
    const next=h-delta/s.mass;
    requireValid((next-limit)*(hin-limit)>=-1e-5,"單段溫差跨越平衡點，請增加管內流量或縮小盤管。");
    zones[two?1:x>1?0:2]+=abs(delta);
    // Linear enthalpy interpolation resolves boundaries inside a strip.
    const above=threshold=>next===h?Number(h>threshold):
      min(1,max(0,(max(h,next)-threshold)/abs(next-h)));
    const hot=above(hv),cold=1-above(hl);
    fractions[0]+=hot/steps;
    fractions[1]+=(1-hot-cold)/steps;
    fractions[2]+=cold/steps;
    // DPHX1 DPAC is called by EV July 27, 2015.for only.
    const xe=(next-hl)/(hv-hl);
    const volume=(q,H)=>q>=0 && q<=1?q/vapor.rho+(1-q)/liquid.rho:1/at("D","H",H);
    if(evap){rec.vOut=volume(xe,next);rec.vIn=volume(x,h);}
    const momentum=evap?G**2*(rec.vOut-rec.vIn):0;
    acceleration+=momentum;
    let bendDrop=0;
    if((n+1)%perTube===0 && (n+1<steps || section?.cc)){
      const ratio=(section?.cc||s.pt)/s.id;
      rec.bendRatio=ratio;
      if(curved && xe>=1e-5 && xe<=.99999){
        rec.bendF=msh(xe,liquid.f/liquid.rho,vapor.f/vapor.rho);
        rec.multiplier=bendFactor(xe,vapor.re,liquid.rho/vapor.rho,ratio);
        bendDrop=rec.bendF*G**2/2*PI*ratio/2*rec.multiplier;
      }else{
        const end=xe<.5?liquid:vapor;
        if(curved){
          rec.end=end;
          rec.endCorrection=s.rifled?rifledLoss(s.id,false):1;
          bendDrop=end.f*ratio*G**2/(2*end.rho)*rec.endCorrection;
        }else{
          rec.endVolume=volume(xe,next);
          bendDrop=s.bend*G**2/2*rec.endVolume;
        }
      }
      local+=bendDrop;
    }
    segments.push({air:moisture?s.air*bypass+surface*(1-bypass):s.air+heat/C,heat:abs(delta),
      drop:straight+momentum+bendDrop});
    if(!section){
      const stat=zoneStats[zone];
      stat.count++;stat.straight+=straight;stat.momentum+=momentum;stat.bend+=bendDrop;
      stat.ua+=conductance/steps;
      records.push(Object.assign(rec,{rho,f,htc,ri,conductance,correction,straight,surface,heat,moisture,
        delta,next,xe,momentum,bendDrop,segment:segments[n]}));
    }
    energy+=delta;
    cond+=moisture/steps;
    film+=surface/steps;
    h=next;
    profile.push(h>=hl && h<=hv?bubbleLocal+glideLocal*(h-hl)/(hv-hl):at("T","H",h)-273.15);
  }
  dp=friction+local+acceleration;
  requireValid(dp<pin*.15 && g.dpAir<s.atm*100,"壓降相對入口壓力過大，請降低流量或增加流通面積。");
  if(dp>pin*.03) warnings.add("管內壓降超過入口壓力 3%，管段內定壓近似誤差可能偏大。");
  const pout=pin-dp, tout=prop("T","P",pout,"H",h)-273.15;
  if(section) return {h,p:pout,heat:energy,air:s.air+energy/C,tout,dp,friction,local};
  const quality=prop("Q","P",pout,"H",h);
  const phase=quality>=0 && quality<=1?"兩相":h<prop("H","P",pout,"Q",0)?"液態":"過熱蒸氣";
  if(evap && phase!=="過熱蒸氣") warnings.add("出口尚含液相，未完全蒸發。");
  if(!evap && phase!=="液態") warnings.add("出口仍含蒸氣，未完全冷凝。");
  const bubbleOut=prop("T","P",pout,"Q",0)-273.15,dewOut=prop("T","P",pout,"Q",1)-273.15;
  const margin=phase==="兩相"?null:phase==="液態"?bubbleOut-tout:tout-dewOut;
  const rhoIn=prop("D","P",pin,"H",hin),rhoOut=prop("D","P",pout,"H",h);
  const speedIn=G/rhoIn,speedOut=G/rhoOut;
  const wo=max(0,w-cond/dry), ho=hAir+energy/dry;
  const airOut=checked(cp.HAPropsSI("T","P",s.atm*1000,"H",ho,"W",wo),"出口空氣")-273.15;
  const rhOut=ha("R",airOut,"W",wo)*100;
  requireValid(rhOut<=100.01 && g.dpAir>0 && ua>0 && Number.isFinite(hi),"出口空氣過飽和或計算異常，請調整工況。");
  const hSolved=ha("H",airOut,"W",wo),hDryIn=cond?ha("H",s.air,"W",wo):null;
  const shr=energy===0?null:cond===0?1:dry*(hSolved-hDryIn)/energy;
  const airDuty=dry*(hSolved-hAir),refDuty=s.mass*(hin-h);
  const residual=abs(airDuty-refDuty)/max(abs(airDuty),abs(refDuty),1);
  const volOut=ha("V",airOut,"W",wo);
  const tMin=Math.floor(min(s.air,airOut))-2,tMax=Math.ceil(max(s.air,airOut))+2;
  const curves=[.3,.6,1].map(rh=>Array.from({length:33},(_,i)=>{
    const t=tMin+(tMax-tMin)*i/32;
    return [t,ha("W",t,"R",rh)*1000];
  }));
  const qKW=abs(energy)/1000;
  const summary={qKW,sensible:shr===null?0:qKW*shr,latent:shr===null?0:qKW*(1-shr),
    errorPct:100*residual,pass:residual<=.001};
  const trace={saturatedIn,sigma,densityGap,hSolved,hDryIn,records,zoneStats,steps,tubes,perTube,K,turns,bypass,C,ca,dew,critical,db,
    rhoIn,rhoOut};
  return {trace,summary,basis:prop.basis,g,margin,shr,ts,bubble,glide,pin,pout,tin,tout,hin,h,hAir,ho,vol,dry,airOut,rhOut,quality,phase,energy,ua,hi,dp,friction,local,acceleration,
    fractions,segments,bubbleOut,dewOut,speedIn,speedOut,airDuty,refDuty,residual,volOut,curves,
    film,cond,wo,w,G,zones,profile,warnings:[...warnings]};
}

// Cond_1000_July_2018.for: iterate row temperatures and parallel drops.
// Restricted to parallel inlet branches joining one common outlet path.
// links[i-1] gives downstream tube (one-based, 0 = outlet).
export function solveCondenserNetwork(cp,s,links){
  const count=s.rows*s.across;
  requireValid(s.mode==="dew" && links.length===count && links.every(v=>Number.isInteger(v)&&v>=0&&v<=count),"接管資料無效。");
  const incoming=Array(count+1).fill(0);
  for(const to of links) incoming[to]++;
  const starts=links.map((_,i)=>i+1).filter(i=>!incoming[i]);
  const joins=incoming.map((v,i)=>v>1?i:0).filter(Boolean);
  requireValid(incoming[0]===1 && joins.length===1 && starts.length===incoming[joins[0]],"僅支援一次匯流。");
  const seen=new Set();
  function walk(i,end){
    const list=[];
    while(i!==end){
      requireValid(i && !seen.has(i),"接管迴圈或缺管。");
      seen.add(i); list.push(i); i=links[i-1];
    }
    return list;
  }
  const branches=starts.map(i=>walk(i,joins[0])),tail=walk(joins[0],0);
  requireValid(seen.size===count,"接管不完整。");
  const air=k=>cp.HAPropsSI(k,"T",s.air+273.15,"P",s.atm*1000,"R",s.rh/100);
  // ridhx1.for AVFLOW is standard volume, unlike the UI actual volume.
  const density=s.standardFlow?1.199782:1/air("V");
  const w=air("W"),dry=s.flow/3600*density/s.across;
  const bankAll=bank({...s,paths:1},{rho:density,...airFilm(s.air,w)});

  const prop=refrigerant(cp,s.fluid);
  const pin=prop("P","T",s.sat+273.15,"Q",1);
  const hin=prop("H","P",pin,"T",s.sat+s.sh+273.15);
  const row=i=>Math.floor((i-1)/s.across);
  const y=i=>(i-1)%s.across+.5*(row(i)%2);
  const out=Array(count+1).fill(s.air);
  function path(ids,mass,p,h){
    let last;
    for(const i of ids){
      const j=links[i-1];
      const cc=j?Math.hypot((row(i)-row(j))*s.pl,(y(i)-y(j))*s.pt):0;
      const prev=i-s.across,neighbor=prev+(row(i)%2?1:-1);
      const inlet=prev<1?s.air:(out[prev]+out[row(prev)===row(neighbor)?neighbor:prev])/2;
      // COND: AIRPR evaluated at mean air temperature, before refrigerant iteration.
      const film=airFilm((inlet+out[i])/2,w);
      const grid=bank({...s,paths:1},{rho:density,...film});
      const g={...grid,count:1,total:s.length/1000,inner:grid.inner/count,wall:grid.wall*count,ra:grid.ra*count};
      last=solveCore(cp,{...s,paths:1,mass,air:inlet},8,{w,dry,g,p,h,cc,ca:film.cp});
      out[i]=last.air;
      p=last.p;h=last.h;
    }
    return last;
  }
  let shares=starts.map(()=>1/starts.length),prevError=Infinity,previous=NaN,change=Infinity;
  for(let pass=1;pass<=40;pass++){
    const ends=branches.map((ids,i)=>path(ids,s.mass*shares[i],pin,hin));
    const mean=k=>ends.reduce((v,item,i)=>v+shares[i]*item[k],0);
    const p=mean("p"),end=path(tail,s.mass,p,mean("h"));
    const error=max(...ends.map(item=>abs(item.p-p)));
    const delta=abs((end.h-previous)/(hin-end.h));
    // COND lines 719–725. Flow redistribution uses a local quadratic approximation.
    if(pass>12 && error<500 && prevError<1000 && delta<.002 && change<.005){
      const airOut=out.slice(-s.across).reduce((v,t)=>v+t,0)/s.across;
      return {pass,shares,error,h:end.h,mass:s.mass,energy:s.mass*(hin-end.h),airOut,dpAir:bankAll.dpAir,
        pout:end.p,tout:end.tout,dp:pin-end.p,margin:prop("T","P",end.p,"Q",0)-273.15-end.tout};
    }
    prevError=error;previous=end.h;change=delta;
    const weights=shares.map((v,i)=>v*sqrt((pin-p)/max(1,pin-ends[i].p)));
    const sum=weights.reduce((a,b)=>a+b,0);
    shares=weights.map(v=>v/sum);
  }
  throw new RangeError("匯流壓降與焓未收斂。");
}

// cdmode_d.for: match outlet enthalpy at the requested bubble-point offset.
// Bounded secant with bracket fallback in place of the external ITER4A.
export function solveSubcooling(cp,s,links,target){
  requireValid(target>0 && target<s.sat-s.air,"過冷目標超出範圍。");
  const prop=refrigerant(cp,s.fluid);
  let mass=s.mass,prev,lo,hi;
  for(let iteration=1;iteration<=16;iteration++){
    const r=solveCondenserNetwork(cp,{...s,mass},links);
    const t=r.tout+r.margin+273.15-target;
    const at=k=>prop(k,"P",r.pout,"T",t);
    const diff=at("H")-r.h;
    if(abs(diff)<.25*at("C")) return {...r,iteration};
    if(diff>0) lo=mass; else hi=mass;
    const slope=prev?(diff-prev.diff)/(mass-prev.mass):0;
    const next=slope<0?mass-diff/slope:mass*(diff>0?1.1:.9);
    prev={mass,diff};
    mass=lo && hi && !(lo<next && next<hi)?(hi+lo)/2:min(mass*1.15,max(mass*.7,next));
  }
  throw new RangeError("過冷度迭代未收斂。");
}