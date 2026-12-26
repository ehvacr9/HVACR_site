import {wetSurface,wetWeight,wetSources,finishFilm} from "./coil-wet.js?v=3";
import {modelNames} from "./coil-sources.js?v=5";
import {airPressure,distributedAirPressure} from "./coil-air.js?v=12";
import {refrigerant,withCoilStates,humidAirFilm,waterLatent} from "./coil-properties.js?v=4";
import {airDistribution} from "./coil-airflow.js?v=3";
import {balanceStep} from "./coil-balance.js";
import {headerGeometry,divideHeader,collectHeader} from "./coil-headers.js?v=4";
import {colburn,cdFin,shah,rifledLoss,bendFactor} from "./coil-correlations.js?v=11";
// UI units are defined once here. All intermediate calculations use SI.
export const groups = [
  ["空氣側", [
    ["air","進口乾球溫度","°C",32,5,50], ["rh","進口相對濕度","%",55,0,100],
    ["flow","空氣進口風量","m³/h",3000,1,500000], ["atm","空氣進口壓力","kPa",101.325,70,110]
  ]],
  ["冷媒側", [
    ["mass","總質量流率","kg/s",0.04,0.0001,100],
    ["sat","冷凝露點","°C",45,-30,110,"dew"], ["sh","入口過熱度","K",20,0,100,"dew"],
    ["xin","入口乾度","–",.2,0,.99,"evap"],
    ["pressure","入口絕壓","kPa",1160,10,10000,"pt"], ["temp","入口溫度","°C",65,1,180,"pt"],
  ]],
  ["管排配置", [
    ["rows","管排數","排",4,1,6], ["across","每排管數","支",16,2,100],
    ["paths","迴路數","路",4,1,600],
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

export function faceArea({length,pt,across}){
  return (length/1000)*(pt/1000)*across;
}

// UI and solver share the same dimensional limits in mm. Real circuits
// are defined by tube IDs and need not divide the tube count evenly.
export function geometryIssue(s,network){
  const count=s.rows*s.across,dc=s.od+2*s.th;
  if(!network&&count%s.paths)
    return ["paths","總管數 "+count+" 支無法被 "+s.paths+" 路整除，請調整迴路數。"];
  if(s.id>=s.od) return ["id","管內徑須小於管外徑。"];
  if(s.th>=s.fp) return ["th","鰭片厚度須小於鰭片節距。"];
  if(dc>=s.pt||dc>=Math.hypot(s.pl,s.pt/2)||dc>=2*s.pl)
    return [dc>=s.pt?"pt":"pl","管套重疊，請加大管距或減小外徑。"];
}

// Hp7.for HYDDIA, FINEF2 and ridhx1.for DT. Uniform rows, AoCor=1.
function bank(s,air) {
  const [d,i,t,p,a,b,l]=[s.od,s.id,s.th,s.fp,s.pt,s.pl,s.length].map(v=>v/1000);
  const n=s.rows, count=n*s.across, dc=d+2*t, diagonal=Math.hypot(b,a/2);
  const face=faceArea(s), open=face*(1-t/p)*(a-dc)/a;
  const fins=2*l/p*count*(a*b-PI*d**2/4);
  const outer=fins+PI*d*count*l*(1-t/p), inner=PI*i*l*count;
  // HYDDIA scans five NTUB slots, including unused slots.
  const height=(s.across+(n===5 ? .25:-.25))*a;
  const ac=l*(1-t/p)*(height-s.across*d);
  // Wang (2002) uses the same Gc, ReDc and Dh for both wave correlations.
  // In the network each tube receives its own film properties and flow.
  const gap=n>1?min(a-dc,2*(diagonal-dc)):a-dc;
  const minArea=face*(1-t/p)*gap/a,dhF=4*minArea*n*b/outer;
  const fluxF=air.rho*s.flow/3600/minArea,reF=fluxF*dc/air.mu;
  const wave=s.styleFin==="wave" && s.airHeat!=="power";
  const dh=wave?dhF:4*ac*n*b/(outer+2*l/p*n*b*(height-s.across*a));
  const velocity=s.flow/3600/face,flux=wave?fluxF:air.rho*s.flow/3600/open;
  const re=wave?reF:flux*dc/air.mu;
  requireValid(re>=300 && re<=8000,"空氣側 Re 超出本工具限制（300–8000），請調整風量或迎風面積。");
  const colburnTrace={};
  const j=s.airHeat==="power"?s.jC*re**s.jM:colburn(s.styleFin,n,re,d,dc,a,b,p,t,dh,colburnTrace,s);
  if(s.airHeat==="power") Object.assign(colburnTrace,{branch:"自訂 j 冪律",constant:s.jC,terms:[["Re",re,s.jM]]});
  const pr=air.cp*air.mu/air.k;
  const ha=j*flux*air.cp/pr**(wave?2/3:.66667);
  const ratio=1.27*min(a,diagonal)/d*sqrt(max(a,diagonal)/min(a,diagonal)-.3);
  requireValid(ratio>1 && j>0 && j<.2,"段距與列距比例或摩擦係數異常，請使用接近範例的標準管排。");
  const z=sqrt(2*ha/(s.kf*t))*d/2*(ratio-1)*(1+.35*log(ratio));
  const eta=Math.tanh(z)/z, effective=outer-fins*(1-eta);
  // Hp7.for FINCON & OVLWET, Cond_1000_July_2018.for lines 233–243.
  // FINCON works in inches, then kW/(m² K). EV uses fixed HTF.
  const fpi=.0254/p,apo=PI*d*l*count*(1-t/p),apm=PI*(i+d)*l*count/2;
  const contact=s.mode==="evap"?1e8:exp(6.902+2.889*(.009*fpi*44.2*.0254/d)**.75*(t/p)**1.25)*5.678263*1.6;
  return {surfaceEfficiency:effective/outer,air,pr,colburnTrace,d,a,b,l,p,t,n,diagonal,height,ac,ratio,effective,apo,apm,contact,fpi,z,fins,dc,dh,flux,j,count,face,open,inner,outer,re,velocity,ha,eta,i,total:l*count,
    gap,minArea,dhF,fluxF,reF,
    ra:1/(effective*ha),wall:(d-i)/(2*s.kt*apm)+1/(contact*apo)};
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

// ncuts is per physical tube. Legacy callers supply a target for the whole circuit.
export function tubeGrid(tubes,ncuts,target=128){
  requireValid(Number.isInteger(tubes)&&tubes>0,"每路管數必須是正整數。");
  const auto=ncuts==null;
  if(auto) requireValid(Number.isInteger(target)&&target>=16&&target<=512,"分段數無效。");
  const perTube=auto?Math.ceil(target/tubes):ncuts;
  requireValid(auto||Number.isInteger(perTube)&&perTube>=1&&perTube<=99,"每管分段數須為 1 至 99 的整數。");
  requireValid(tubes*perTube<=2048,"每路超過 2048 段，請降低每管分段數。");
  return {tubes,perTube,steps:tubes*perTube};
}
// Limits on the coil inlet and total flow do not apply to intermediate tubes.
function validateInput(s,network=false){
  const evap=s.mode==="evap";
  requireValid((evap?["jung","gw"]:["shah","traviss"]).includes(s.refHeat??(evap?"jung":"shah")) &&
    ["msh","homogeneous"].includes(s.refDrop??"msh") && ["auto","power"].includes(s.airHeat??"auto") &&
    ["auto","wang","power"].includes(s.airDrop??"auto"),"關聯式與工況不相容。");
  requireValid(fluids.includes(s.fluid) && ["dew","pt","evap"].includes(s.mode),"請選擇有效的冷媒種類與入口模式。");
  for (const [,fields] of groups) for(const [key,name,, ,lo,hi,mode] of fields) {
    if (mode && mode!==s.mode && !(evap && key==="sat")) continue;
    requireValid(Number.isFinite(s[key]) && s[key]>=lo && s[key]<=hi &&
      (!["rows","across","paths"].includes(key) || Number.isInteger(s[key])),name+" 超出範圍或格式錯誤。");
  }
  const issue=geometryIssue(s,network);
  if(issue) throw new RangeError(issue[1]);
}

function outlet(prop,pout,h,tout){
  const quality=prop("Q","P",pout,"H",h);
  const phase=quality>=0 && quality<=1?"兩相":h<prop("H","P",pout,"Q",0)?"液態":"過熱蒸氣";
  const bubbleOut=prop("T","P",pout,"Q",0)-273.15,dewOut=prop("T","P",pout,"Q",1)-273.15;
  const margin=phase==="兩相"?null:phase==="液態"?bubbleOut-tout:tout-dewOut;
  return {quality,phase,bubbleOut,dewOut,margin};
}

function capacity(energy,shr,errorPct){
  const qKW=abs(energy)/1000;
  return {qKW,sensible:shr===null?0:qKW*shr,latent:shr===null?0:qKW*(1-shr),
    errorPct,pass:errorPct<=.1};
}

// Mixing nearly saturated streams can cross the saturation curve. Use
// the solver's existing negligible liquid sensible enthalpy convention:
// equilibrate at unchanged dry-basis h, account for fog separately, and
// never request CoolProp R at W > Wsat (even a roundoff overshoot).
function equilibrateAir(cp,p,h,w,t,dew){
  if(t>dew+1e-7) return {t,w,fog:0};
  const saturated=T=>checked(cp.HAPropsSI("W","P",p,"T",T+273.15,"R",1),"混風飽和含濕量");
  const excess=w-saturated(t);
  if(excess<=1e-12) return {t,w,fog:0,saturated:excess>=-1e-12};
  const temp=checked(cp.HAPropsSI("T","P",p,"H",h,"R",1),"飽和混風溫度")-273.15;
  const ws=saturated(temp);
  requireValid(ws<=w+1e-12&&temp>=t-1e-7,"過飽和混風未取得物理解。");
  return {t:temp,w:min(w,ws),fog:max(0,w-ws),saturated:true};
}

export function solve(cp,s,steps=128) {
  requireValid(!s.airProfile?.trim(),"量測進風分布須使用實體接管逐管求解，無法只估算代表迴路。");
  return withCoilStates(cp,session=>solveCore(session,s,steps));
}

// Internal one-tube mode shares the same correlations and energy balance
// with the uniform circuit solver. Network pressures in Pa, enthalpy J/kg.
function solveCore(cp,s,steps,section) {
  const evap=s.mode==="evap";
  if(!section) validateInput(s);
  const ha=(out,t=s.air,key="R",v=s.rh/100)=>checked(cp.HAPropsSI(out,"P",s.atm*1000,"T",t+273.15,key,v),out);
  const w=section?.w??ha("W"), hAir=section?.hAir??ha("H"), dew=w?(section?.dew??(ha("D")-273.15)):-Infinity;
  const g=section?.g??bank(s,humidAirFilm(cp,s.air,s.atm*1000,w));
  const vol=g.air.vol,dry=section?.dry??s.flow/3600/vol,ca=g.air.ca,C=dry*ca;
  const prop=section?.prop??refrigerant(cp,s.fluid);
  if(s.mode!=="pt") requireValid(s.sat+273.15<prop("Tcrit","",0,"",0),"露點須低於冷媒臨界溫度，請降低露點及進風溫度。");
  const pin=section?section.p:s.mode!=="pt"?prop("P","T",s.sat+273.15,"Q",1):s.pressure*1000;
  let pressure=pin;
  const at=(out,k,v)=>prop(out,"P",pressure,k,v);
  const ts=at("T","Q",1)-273.15, bubble=at("T","Q",0)-273.15;
  const tin=section?at("T","H",section.h)-273.15:evap?at("T","Q",s.xin)-273.15:s.mode==="dew"?ts+s.sh:s.temp;
  if(evap) requireValid(bubble>=0 && ts<s.air,"蒸發泡點須不低於 0 °C，露點須低於進風溫度。");
  else if(!section) {
    requireValid(bubble>s.air,"冷凝泡點須高於進風溫度，請提高冷凝壓力或降低進風溫度。");
    requireValid(tin>=ts-1e-6 && ts>s.air,"冷媒須為飽和或過熱蒸氣，冷凝溫度須高於進風。");
  }
  let hv=at("H","Q",1), hl=at("H","Q",0), reduced=pin/prop("Pcrit","",0,"",0);
  requireValid(reduced<.9,"接近臨界點，超出冷凝模型範圍。");
  const hin=section?section.h:evap?at("H","Q",s.xin):abs(tin-ts)<1e-6?hv:at("H","T",tin+273.15);
  const saturatedIn={liquid:hl,vapor:hv};
  let limit=at("H","T",s.air+273.15);
  const G=4*s.mass/(PI*g.i**2*s.paths);
  function transport(key,v) {
    const mu=at("V",key,v), k=at("L",key,v), cpMass=at("C",key,v), pr=cpMass*mu/k;
    const re=G*g.i/mu;
    return {mu,k,cpMass,pr,re,rho:at("D",key,v),...tube(re,pr,s.rifled)};
  }
  let liquid=transport("Q",0), vapor=transport("Q",1);
  const K=g.total/g.i/s.paths, turns=g.count/s.paths-1;
  const bypass=exp(-1/(g.ra*C));
  const profile=[tin], warnings=new Set();
  const sigma=evap?at("I","Q",0):0;
  const db=evap ? .0146*35*sqrt(2*sigma/(9.81*(liquid.rho-vapor.rho))):0;
  if(turns>0) warnings.add("回彎中心距假定為段距。");
  if(s.refHeat==="gw") warnings.add("Gungor–Winterton 採高 Fr 形式及本站高乾度插值。");
  if(s.refDrop==="homogeneous") warnings.add("均相直管摩擦假設無滑移，Blasius 採紊流近似。");
  if(evap && ["R410A","R407C","R404A","R507A"].includes(s.fluid)) warnings.add("混合物蒸發以純流體式近似，未使用 HTEVBI 組成修正。");
  const glide=ts-bubble;
  if(Math.abs(glide)>.001) warnings.add("混合冷媒採 CoolProp 擬純流體模型，未計入組成變化的傳質阻力。");
  let h=hin,dp=0,ua=0,cond=0,hi=0,film=0,friction=0,local=0,energy=0;
  const zones=[0,0,0], records=[];
  const zoneStats=["過熱蒸氣","兩相","過冷液"].map(name=>({name,count:0,straight:0,bend:0,momentum:0,ua:0}));
  const fractions=[0,0,0],segments=[];
  let flux=abs(s.air-tin)/(g.ra+g.wall+1/(1500*g.inner))/g.inner;
  // Subdivide each physical tube equally. Refresh the saturation state
  // at tube boundaries. Equal branches share a representative circuit.
  const grid=tubeGrid(turns+1,section?steps:s.ncuts,steps);
  const {tubes,perTube}=grid;
  steps=grid.steps;
  const densityGap=liquid.rho-vapor.rho;
  let localSigma=sigma,localDb=db;
  let acceleration=0, bubbleLocal=bubble, glideLocal=glide;
  const critical=pin/reduced;
  const baseSteps=steps;
  let waterMoment=0,refinements=0,pressureUpdates=0,lastWet,hDew,wetLength=0,wetFactor=0;
  let fit;
  for(let n=0;n<baseSteps;n++) {
    const pending=[1];
    let completed=0;
    while(pending.length){
      const part=pending.pop(),weight=part/baseSteps;
      const pIn=pin-friction-local-acceleration;
      // Refresh saturation at every tube and after a material change in pressure.
      // Fixed refresh points prevent pressure threshold chatter between condenser passes.
      if(pIn!==pressure && ((n && !completed && (section && !evap || n%perTube===0))||abs(pIn-pressure)>.002*pressure)){
        pressure=pIn;
        pressureUpdates++;
        requireValid(pressure>.85*pin,"壓降相對入口壓力過大，請增加迴路。");
        hv=at("H","Q",1); hl=at("H","Q",0); reduced=pressure/critical;
        liquid=transport("Q",0); vapor=transport("Q",1);
        if(evap){
          localSigma=at("I","Q",0);
          localDb=.0146*35*sqrt(2*localSigma/(9.81*(liquid.rho-vapor.rho)));
        }
        bubbleLocal=at("T","Q",0)-273.15;
        glideLocal=at("T","Q",1)-273.15-bubbleLocal;
        limit=at("H","T",s.air+273.15);
      }
      const x=(h-hl)/(hv-hl), two=x>=0 && x<=1;
      const temp=at("T","H",h)-273.15;
      const zone=two?1:x>1?0:2;
      const rec={index:segments.length+1,tube:Math.floor(n/perTube)+1,cut:n%perTube+1,zone,phase:zoneStats[zone].name,
        pIn,part,weight,start:(n+completed)/baseSteps,length:s.length*part/perTube,
        sigma:localSigma,db:localDb,densityGap:liquid.rho-vapor.rho,pressure,h,hl,hv,x,temp,flux,liquid,vapor,reduced,bubbleLocal,glideLocal};
      let htc,rho,f,cpRef=Infinity;
      if(two) {
        const base=.023*liquid.re**.8*liquid.pr**.4*liquid.k/g.i;
        // EV3ph.for and phase2 4-9-05.for: mean quality, estimated
        // from previous heat flux until the local energy balance is known.
        const dx=flux*g.inner/(s.mass*tubes*(hv-hl));
        const avg=(x+min(1,max(0,x+(evap?1:-1)*dx*part/perTube)))/2;
        const vap=vapor.nu*vapor.k/g.i;
        Object.assign(rec,{base,dx,avg,vap});
        if(evap){
          const q=min(avg,.8);
          // Gungor & Winterton (1987), simplified high-Froude form.
          if(s.refHeat==="gw"){
            rec.bo=flux/(G*(hv-hl));
            rec.Fr=G**2/(9.81*g.i*liquid.rho**2);
            if(rec.Fr<.05) warnings.add("Fr < 0.05，未修正低流量分層效應，請改用其他模型核對。");
            rec.E=1+3000*rec.bo**.86+1.12*(q/(1-q))**.75*(liquid.rho/vapor.rho)**.41;
            htc=base*(1-q)**.8*rec.E;
          }else htc=boiling(q,liquid,vapor,base,flux,G*(hv-hl),localDb,at("T","Q",q),dx,rec);
          rec.q=q; rec.smooth=htc;
          rec.factor=s.rifled?1.9*(G/350)**(-.32):1;
          htc*=rec.factor;
          rec.boiling=htc;
          if(avg>.8) htc+=(vap-htc)*(avg-.8)/.2;
        } else {
          // Condsub.for HTCCON1, smooth tube, followed by site CDMFIN correction.
          if(s.refHeat==="traviss"){
            const q=min(.95,max(.1,avg)),rel=liquid.re*(1-q),pr=liquid.pr;
            const X=((1-q)/q)**.9*sqrt(vapor.rho/liquid.rho)*(liquid.mu/vapor.mu)**.1;
            const F1=.15*(1/X+2.85/X**.476),beta=F1>2?1.15:1;
            const F2=rel<50?.707*pr*sqrt(rel):rel<1125?5*pr+5*log(1+pr*(.09636*rel**.585-1)):
              5*pr+5*log(1+5*pr)+2.5*log(.0031*rel**.812);
            const traviss=liquid.k*pr*rel**.9*F1**beta/(g.i*F2),hlFilm=liquid.nu*liquid.k/g.i;
            Object.assign(rec,{q,rel,X,F1,F2,beta,traviss,hlFilm,blend:"Traviss"});
            htc=avg<.1?((.1-avg)*hlFilm+avg*traviss)/.1:avg>.95?((avg-.95)*vap+(1-avg)*traviss)/.05:traviss;
          }else htc=shah(avg,reduced,base,liquid.nu*liquid.k/g.i,vap,rec);
          rec.smooth=htc;
          rec.factor=s.rifled?cdFin(G,avg):1;
          htc*=rec.factor;
        }
        requireValid(htc>0,"兩相熱傳係數無效。");
        rho=at("D","Q",avg);
        if(s.refDrop==="homogeneous"){
          rec.mixMu=1/(avg/vapor.mu+(1-avg)/liquid.mu);
          rec.mixRe=G*g.i/rec.mixMu;
          f=.316*rec.mixRe**(-.25);
        }else f=rho*msh(avg,liquid.f/liquid.rho,vapor.f/vapor.rho);
        if(liquid.re<10000) warnings.add("液相基準 Re 低於 10,000，兩相熱傳係數為外推值。");
      } else {
        const state=transport("H",h);
        rec.state=state;
        cpRef=state.cpMass;
        htc=state.nu*state.k/g.i;
        ({rho,f}=state);
        if(state.re<2000) warnings.add("部分管段為層流，入口發展效應未計。");
        if(state.re<10000 && state.re>=2000) warnings.add("單相 Re 低於 10,000，McAdams 為外推值。");
      }
      const ri=g.wall+1/(htc*g.inner);
      let conductance=1/(ri+g.ra);
      const correction=s.rifled?rifledLoss(s.id,two):1;
      const straight=f*K*G**2*weight/(2*rho)*correction;
      // Dry bypass model. For a wet surface solve the interface heat balance
      // with Lewis number 1 and saturated air at the effective surface.
      let surface=temp+(s.air-temp)*ri/(ri+1/(C*(1-bypass)));
      let heat=C*(1-bypass)*(surface-s.air), moisture=0;
      rec.trial=surface;
      const drySurface=()=>{
        // Hp7.for EFFNES: IC=1 isothermal refrigerant, IC=2 crossflow.
        const cr=s.mass*cpRef/weight, cmin=min(C,cr), ratio=cmin/max(C,cr);
        const ntu=conductance/cmin;
        const eff=two?-Math.expm1(-ntu):C<cr?-Math.expm1(ratio*Math.expm1(-ntu))/ratio:
          -Math.expm1(Math.expm1(-ntu*ratio)/ratio);
        Object.assign(rec,{cmin,ratio,ntu,eff,airMin:C<cr});
        heat=eff*cmin*(temp-s.air);
        surface=temp-heat*ri;
      };
      if(surface>=dew) drySurface();
      else {
        // CoolProp Water replaces HFGWT in FINEF2: adjust fin
        // efficiency only. Latent energy already enters via moist enthalpy.
        const wTrial=ha("W",surface,"R",1);
        Object.assign(rec,waterLatent(cp,surface));
        const wet=1+max(0,rec.waterHfg*(w-wTrial)/(.85*ca*(s.air-surface)));
        fit??=wetSurface(s,g);
        const {blend,wetX}=fit.reason?{blend:0}:wetWeight(dew-surface);
        const haWet=fit.heat?g.ha+blend*(fit.ha-g.ha):g.ha;
        const z=g.z*sqrt(wet*(haWet/g.ha)),area=g.outer-g.fins*(1-Math.tanh(z)/z);
        const wetBypass=exp(-area*haWet/C);
        // The dry-bypass trial and moist enthalpy potential need not agree
        // exactly at the dew point. A negative upper residual implies that
        // the fully wet solution would be above the dew point.
        hDew??=ha("H",dew,"R",1);
        const dewError=dew-temp+dry*(1-wetBypass)*(hDew-hAir)*ri;
        Object.assign(rec,{hDew,dewError,wetBypass});
        if(dewError<0){
          drySurface();
          requireValid(surface>=dew,`乾濕交界無有效解，乾面低於露點 ${(dew-surface).toPrecision(4)} K。`);
        }else{
          Object.assign(rec,{wet,wTrial,z,area,blend,wetX,haWet,iterations:[]});
          if(blend&&fit.heat){
            rec.raWet=1/(area*haWet);
            conductance=1/(ri+rec.raWet);
          }
          let low=temp,high=dew;
          // Bracketed secant. Force a bisection if the secant stalls at a wall.
          let flo,fhi;
          for(let j=0;j<40;j++) {
            const guess=low-flo*(high-low)/(fhi-flo);
            surface=guess>low && guess<high && j%5!==4?guess:(low+high)/2;
            rec.hSat=ha("H",surface,"R",1);
            heat=dry*(1-wetBypass)*(rec.hSat-hAir);
            const error=surface-temp+heat*ri;
            if(!section||section.capture) rec.iterations.push([j+1,low,high,surface,rec.hSat,heat,error]);
            rec.wetError=error;
            if(abs(error)<1e-7) break;
            if(error>0){high=surface;fhi=error}
            else {low=surface;flo=error}
          }
          requireValid(abs(rec.wetError)<1e-7,`第 ${rec.tube} 管第 ${rec.cut} 段濕面未收斂，殘差 ${rec.wetError.toExponential(3)} K。`);
          rec.wSat=ha("W",surface,"R",1);
          moisture=dry*(1-wetBypass)*max(0,w-rec.wSat);
        }
      }
      const delta=heat*weight;
      // Prevent crossing thermal equilibrium in finite strips.
      const next=h-delta/s.mass;
      const crossed=(h-hl)*(next-hl)<0 || (h-hv)*(next-hv)<0;
      const overshoot=(next-limit)*(h-limit)<-1e-5;
      // A rejected overshoot can be outside the property domain. Bisect
      // before flashing that trial so a recoverable step stays recoverable.
      const endTemp=overshoot?temp:at("T","H",next)-273.15;
      const endTrial=endTemp+(s.air-endTemp)*ri/(ri+1/(C*(1-bypass)));
      const wetEdge=evap && ((rec.trial-dew)*(endTrial-dew)<0 ||
        (lastWet!==undefined && lastWet!==!!rec.wet));
      // Reject a trial before committing heat, losses or a return bend.
      if((crossed||wetEdge||overshoot) && part>(section && !evap?1/1024:1/256)){
        requireValid(++refinements<=2048,"局部細分超過上限，請檢查相界與流量。");
        pending.push(part/2,part/2);
        continue;
      }
      requireValid(!overshoot,"局部細分後仍跨越熱平衡點，請增加每管分段數或檢查流量。");
      rec.boundary=crossed?"相界":wetEdge?"乾濕界":"";
      lastWet=!!rec.wet;
      if(rec.wet){
        wetLength+=weight;
        wetFactor+=weight*rec.blend;
      }
      completed+=part;
      hi+=htc*weight;
      ua+=conductance*weight;
      friction+=straight;
      flux=abs(heat)/g.inner;
      zones[two?1:x>1?0:2]+=abs(delta);
      // Linear enthalpy interpolation resolves boundaries inside a strip.
      const above=threshold=>next===h?Number(h>threshold):
        min(1,max(0,(max(h,next)-threshold)/abs(next-h)));
      const hot=above(hv),cold=1-above(hl);
      fractions[0]+=hot*weight;
      fractions[1]+=(1-hot-cold)*weight;
      fractions[2]+=cold*weight;
      // DPHX1 DPAC is called by EV July 27, 2015.for only.
      const xe=(next-hl)/(hv-hl);
      const volume=H=>1/at("D","H",H);
      if(evap){rec.vOut=volume(next);rec.vIn=volume(h);}
      const momentum=evap?G**2*(rec.vOut-rec.vIn):0;
      acceleration+=momentum;
      let bendDrop=0;
      if(!pending.length && (n+1)%perTube===0 && (n+1<baseSteps || section?.cc)){
        const ratio=(section?.cc||s.pt)/s.id;
        rec.bendRatio=ratio;
        if(xe>=1e-5 && xe<=.99999){
          rec.bendF=msh(xe,liquid.f/liquid.rho,vapor.f/vapor.rho);
          rec.multiplier=bendFactor(xe,vapor.re,liquid.rho/vapor.rho,ratio);
          bendDrop=rec.bendF*G**2/2*PI*ratio/2*rec.multiplier;
        }else{
          const end=xe<.5?liquid:vapor;
          rec.end=end;
          rec.endCorrection=s.rifled?rifledLoss(s.id,false):1;
          bendDrop=end.f*ratio*G**2/(2*end.rho)*rec.endCorrection;
        }
        local+=bendDrop;
      }
      const stripAir=section?null:checked(cp.HAPropsSI("T","P",s.atm*1000,"H",hAir+heat/dry,"W",w-moisture/dry),"分段出風")-273.15;
      segments.push({air:stripAir,heat:abs(delta),
        drop:straight+momentum+bendDrop});
      if(!section||section.capture){
        const stat=zoneStats[zone];
        stat.count++;stat.straight+=straight;stat.momentum+=momentum;stat.bend+=bendDrop;
        stat.ua+=conductance*weight;
        records.push(Object.assign(rec,{rho,f,htc,ri,conductance,correction,straight,surface,heat,moisture,
          delta,next,xe,momentum,bendDrop,segment:segments.at(-1)}));
      }
      energy+=delta;
      cond+=moisture*weight;
      if(moisture>0) waterMoment+=surface*moisture*weight;
      film+=surface*weight;
      h=next;
      profile.push(endTemp);
    }
  }
  if(wetLength){
    const factor=min(1,wetFactor);
    g.wetAir={...fit,waterMoment,waterFlow:cond,length:min(1,wetLength),factor,
      meanHa:fit.heat?g.ha+factor*(fit.ha-g.ha):g.ha,
      meanJ:fit.heat?g.j+factor*(fit.j-g.j):g.j};
  }
  steps=segments.length;
  dp=friction+local+acceleration;
  requireValid(dp<pin*.15,"壓降相對入口壓力過大，請降低流量或增加流通面積。");
  if(dp>pin*.03) warnings.add("管內壓降超過入口壓力 3%，建議增加基礎分段並比較結果。");
  const pout=pin-dp, tout=prop("T","P",pout,"H",h)-273.15;
  if(section){
    const detail=section.capture?{g,G,hAir,w,dry,trace:{networkCondenser:!evap,baseSteps,refinements,pressureUpdates,dew,sigma,db,densityGap,records,steps,tubes,perTube,K,bypass,C,ca,critical}}:null;
    return {steps,cond,acceleration,h,p:pout,heat:energy,tout,dp,friction,local,ua,hi,detail,warnings:[...warnings]};
  }
  const {quality,phase,bubbleOut,dewOut,margin}=outlet(prop,pout,h,tout);
  if(evap && phase!=="過熱蒸氣") warnings.add("出口尚含液相，未完全蒸發。");
  if(!evap && phase!=="液態") warnings.add("出口仍含蒸氣，未完全冷凝。");
  const rhoIn=prop("D","P",pin,"H",hin),rhoOut=prop("D","P",pout,"H",h);
  const speedIn=G/rhoIn,speedOut=G/rhoOut;
  requireValid(cond<=dry*w+1e-12,"凝結水量超過入口含水量，請檢查工況。");
  const initialW=max(0,w-cond/dry),ho=hAir+energy/dry;
  const initialT=checked(cp.HAPropsSI("T","P",s.atm*1000,"H",ho,"W",initialW),"出口空氣")-273.15;
  const {w:wo,t:airOut,fog,saturated}=equilibrateAir(cp,s.atm*1000,ho,initialW,initialT,dew);
  const mixedWater=dry*fog;
  cond+=mixedWater;
  if(mixedWater>0) warnings.add("混風達飽和，總除濕量含混風析水，忽略液水顯焓。");
  const rhOut=saturated?100:ha("R",airOut,"W",wo)*100;
  requireValid(rhOut<=100.01 && ua>0 && Number.isFinite(hi),"出口空氣過飽和或計算異常，請調整工況。");
  const hSolved=ha("H",airOut,"W",wo),hDryIn=cond?ha("H",s.air,"W",wo):null;
  const shr=energy===0?null:cond===0?1:dry*(hSolved-hDryIn)/energy;
  const airDuty=dry*(hSolved-hAir),refDuty=s.mass*(hin-h);
  const residual=abs(airDuty-refDuty)/max(abs(airDuty),abs(refDuty),1);
  requireValid(residual<=.001,`熱平衡未收斂，殘差 ${(100*residual).toPrecision(4)}%。`);
  const volOut=ha("V",airOut,"W",wo);
  const tMin=Math.floor(min(s.air,airOut))-2,tMax=Math.ceil(max(s.air,airOut))+2;
  const curves=[.3,.6,1].map(rh=>Array.from({length:33},(_,i)=>{
    const t=tMin+(tMax-tMin)*i/32;
    return [t,ha("W",t,"R",rh)*1000];
  }));
  const summary=capacity(energy,shr,100*residual);
  const trace={saturatedIn,sigma,densityGap,hSolved,hDryIn,records,zoneStats,steps,tubes,perTube,cutLength:s.length/perTube,K,turns,bypass,C,ca,dew,critical,db,
    baseSteps,refinements,pressureUpdates,rhoIn,rhoOut};
  if(g.wetAir) finishFilm(cp,s,[g.wetAir]);
  const pressureAir=airPressure(cp,s,g,airOut,wo);
  if(pressureAir.warning) warnings.add(pressureAir.warning);
  Object.assign(g,{f:pressureAir.f,dpAir:pressureAir.dpAir});
  if(g.wetAir) wetSources(s,pressureAir,g.wetAir,warnings);
  const models=modelNames(s,pressureAir);
  return {models,pressureAir,trace,summary,basis:prop.basis,g,margin,shr,ts,bubble,glide,pin,pout,tin,tout,hin,h,hAir,ho,vol,dry,airOut,rhOut,quality,phase,energy,ua,hi,dp,friction,local,acceleration,
    fractions,segments,bubbleOut,dewOut,speedIn,speedOut,airDuty,refDuty,residual,volOut,curves,
    film,cond,surfaceWater:cond-mixedWater,mixedWater,wo,w,G,zones,profile,warnings:[...warnings]};
}

// Cond_1000_July_2018.for: iterate row temperatures and parallel drops.
// Both UI modes use a common outlet. Only imported EVAP IFROM data point upstream.
export {solveNetwork as solveCondenserNetwork};
export function solveNetwork(cp,s,links,progress){
  return withCoilStates(cp,session=>finishNetwork(session,s,solveNetworkTrial(session,s,links,progress)));
}

// Outlet constraints use only the mixed state. Flash individual air strips
// once for the accepted solution, never for rejected mass/pressure trials.
export function finishNetwork(cp,s,result){
  for(const {detail} of result.tubeStates){
    if(!detail) continue;
    const {hAir,w,dry,trace}=detail;
    for(const m of trace.records)
      m.segment.air=checked(cp.HAPropsSI("T","H",hAir+m.heat/dry,"P",s.atm*1000,"W",w-m.moisture/dry),"分段出風")-273.15;
  }
  return result;
}

export function solveNetworkTrial(cp,s,links,progress){
  validateInput(s,true);
  const evap=s.mode==="evap";
  const count=s.rows*s.across;
  const cuts=tubeGrid(count,s.ncuts??8).perTube;
  requireValid((evap||s.mode==="dew") && links?.length===count && links.every(v=>Number.isInteger(v)&&v>=0&&v<=count),"接管資料無效。");
  const commonInlet=evap&&s.commonInlet===true;
  const geo=headerGeometry(s);
  // Explicit ideal uses the same collector and convergence tests as U/Z.
  // Unspecified headers preserve the original NIST test fixtures.
  const coupled=!!geo||s.headerMode==="ideal"&&!commonInlet;
  const incoming=Array(count+1).fill(0);
  for(const to of links) incoming[to]++;
  let starts=links.map((_,i)=>i+1).filter(i=>!incoming[i]);
  // Node 0 is the outlet header. A physical junction exists only when
  // there is a shared tube (or an upstream IFROM test fixture).
  const joins=incoming.flatMap((v,i)=>v>1?[i]:[]);
  const join=joins[0];
  requireValid(joins.length===1 && starts.length===incoming[join] &&
    (join===0?!commonInlet:incoming[0]===1),"各支路須直接接出口集管，或一次匯入共同尾管。");
  requireValid(starts.length===s.paths,"接管支路數與迴路數不一致。");
  if(s.branchStarts){
    const ids=new Set(s.branchStarts);
    requireValid(s.branchStarts.length===starts.length && starts.every(id=>ids.has(id)),"支路順序與接管不一致。");
    starts=s.branchStarts;
  }
  const seen=new Set();
  function walk(i,end){
    const list=[];
    while(i!==end){
      requireValid(i && !seen.has(i),"接管迴圈或缺管。");
      seen.add(i); list.push(i); i=links[i-1];
    }
    return list;
  }
  const branches=starts.map(i=>walk(i,join)),tail=walk(join,0);
  if(commonInlet){
    tail.reverse();
    for(const ids of branches) ids.reverse();
  }
  requireValid(seen.size===count,"接管不完整。");
  const air=k=>checked(cp.HAPropsSI(k,"T",s.air+273.15,"P",s.atm*1000,"R",s.rh/100),k);
  // ridhx1.for AVFLOW is standard volume, unlike the UI actual volume.
  const w=air("W"),inletFilm=humidAirFilm(cp,s.air,s.atm*1000,w);
  const dry=s.flow/3600/inletFilm.vol/s.across;
  const actualFlow=dry*s.across*3600*inletFilm.vol;
  const bankAll=bank({...s,flow:actualFlow,paths:1},inletFilm);

  // Exact state reuse only, bounded to this network solve.
  const lookup=refrigerant(cp,s.fluid),cache=new Map();
  function prop(out,a,x,b,y){
    const key=[out,a,x,b,y].join("/");
    if(cache.has(key)) return cache.get(key);
    const v=lookup(out,a,x,b,y);
    if(cache.size>=24000) cache.clear();
    cache.set(key,v);
    return v;
  }
  const pin=prop("P","T",s.sat+273.15,"Q",1);
  requireValid(evap||s.sat>s.air && s.sh>=0,"冷凝露點須高於進風溫度。");
  const hin=evap?prop("H","P",pin,"Q",s.xin):s.sh===0?prop("H","P",pin,"Q",1):prop("H","P",pin,"T",s.sat+s.sh+273.15);
  const distribution=airDistribution(s);
  const row=i=>Math.floor((i-1)/s.across);
  const y=i=>(i-1)%s.across+(distribution?distribution.shift/s.pt:.5)*(row(i)%2);
  const out=Array(count+1).fill(s.air);
  // Trace71 AIRPAR / MIXAIR uses upstream mass weights. For equal tube counts
  // approximate GET by projected overlap, clipping both edge cells to the face.
  const outW=Array(count+1).fill(w);
  const mix=!!distribution||evap||s.airMix==="enthalpy",inH=air("H"),outH=Array(count+1).fill(inH);
  const dew=w?air("D")-273.15:-Infinity;
  const airT=(h,humidity=w)=>checked(cp.HAPropsSI("T","H",h,"P",s.atm*1000,"W",humidity),"混風溫度")-273.15;
  function upstream(i){
    const prev=i-s.across;
    if(prev<1) return [[0,1]];
    const slot=(i-1)%s.across,offset=row(i)%2;
    const same=slot===0?1:.5;
    const neighbor=prev+(offset?1:-1);
    return row(prev)===row(neighbor)?[[prev,same],[neighbor,.5]]:[[prev,same]];
  }
  const feeders=Array.from({length:count},(_,i)=>upstream(i+1));
  const tubeStates=Array(count);
  const history=[];
  const minPass=13;
  const warnings=new Set();
  function path(ids,mass,p,h,branch){
    let last;
    for(const [index,i] of ids.entries()){
      const j=commonInlet?(ids[index+1]??0):links[i-1];
      // With a collector the branch terminates at its tap, not at a
      // fictitious return bend to the first shared tube.
      const cc=j&&!(coupled&&branch&&index===ids.length-1)?Math.hypot((row(i)-row(j))*s.pl,(y(i)-y(j))*s.pt):0;
      const prev=i-s.across,neighbor=prev+(row(i)%2?1:-1);
      const cell=distribution?.cells[i-1];
      const feeds=cell?.feeds??feeders[i-1],width=feeds.reduce((a,[,v])=>a+v,0);
      const hMix=feeds.reduce((a,[id,v])=>a+outH[id]*v,0)/width;
      const feedW=evap?feeds.reduce((a,[id,v])=>a+outW[id]*v,0)/width:w;
      const feedT=prev<1?s.air:mix?airT(hMix,feedW):(out[prev]+out[row(prev)===row(neighbor)?neighbor:prev])/2;
      const {w:wMix,t:inlet,fog:inFog}=evap&&prev>0?equilibrateAir(cp,s.atm*1000,hMix,feedW,feedT,dew):
        {t:feedT,w:feedW,fog:0};
      const airMass=cell?cell.amr*dry*s.across:mix?width*dry:dry;
      // Preserve dry mass as the local specific volume changes.
      const film=humidAirFilm(cp,(inlet+out[i])/2,s.atm*1000,wMix);
      let grid;
      try{
        grid=bank({...s,flow:actualFlow*(cell?.ratio??1)*film.vol/inletFilm.vol,paths:1},film);
      }catch(error){
        if(!cell||!(error instanceof RangeError)) throw error;
        throw new RangeError(`第 ${row(i)+1} 排第 ${(i-1)%s.across+1} 支（管號 ${i}）${error.message}`);
      }
      const g={...grid,count:1,total:s.length/1000,inner:grid.inner/count,wall:grid.wall*count,ra:grid.ra*count,
        outer:grid.outer/count,fins:grid.fins/count,apo:grid.apo/count,apm:grid.apm/count,effective:grid.effective/count};
      const localDew=evap&&wMix?checked(cp.HAPropsSI("D","T",inlet+273.15,"P",s.atm*1000,"W",wMix),"露點")-273.15:dew;
      try{
        last=solveCore(cp,{...s,paths:1,mass,air:inlet},cuts,{prop,w:wMix,dry:airMass,g,p,h,cc,
          dew:localDew,hAir:mix?hMix:undefined,capture:mix && history.length+1>=minPass});
      }catch(error){
        if(error instanceof RangeError) throw new RangeError(`實體管 #${i}，第 ${history.length+1} 輪。 ${error.message}`);
        throw error;
      }
      let mixedWater=inFog*airMass;
      if(mix){
        outH[i]=hMix+last.heat/airMass;
        outW[i]=wMix-last.cond/airMass;
        requireValid(outW[i]>=0,"除濕量超出進風含水量。");
        const mixed=equilibrateAir(cp,s.atm*1000,outH[i],outW[i],airT(outH[i],outW[i]),localDew);
        outW[i]=mixed.w;
        last.air=mixed.t;
        mixedWater+=mixed.fog*airMass;
      }
      else {
        // Legacy equal-temperature mixing still needs a dry-basis enthalpy flash.
        const hIn=checked(cp.HAPropsSI("H","P",s.atm*1000,"T",inlet+273.15,"W",wMix),"管前空氣焓");
        last.air=airT(hIn+last.heat/airMass,wMix);
      }
      for(const message of last.warnings) warnings.add(message);
      tubeStates[i-1]={tubeId:i,next:j,branch,row:row(i)+1,slot:(i-1)%s.across+1,steps:last.steps,dp:last.dp,
        ha:g.wetAir?.meanHa??g.ha,heatBlended:!!grid.colburnTrace.blend,
        wIn:wMix,wOut:outW[i],mixedWater,cond:last.cond+mixedWater,acceleration:last.acceleration,ua:last.ua,hi:last.hi,friction:last.friction,bend:last.local,airMass,detail:last.detail,
        airIn:inlet,airOut:last.air,mass,pIn:p,pOut:last.p,hIn:h,hOut:last.h,heat:last.heat,cc};
      out[i]=last.air;
      p=last.p;h=last.h;
    }
    return last;
  }
  let shares=starts.map(()=>1/starts.length),prevError=Infinity,previous=NaN,change=Infinity;
  const balance=s.balance??(evap?"balfl2":"balfl6");
  requireValid((evap?["balfl2","balfl5"]:["balfl6","quadratic"]).includes(balance),"分流模式無效。");
  let secant,storedCount=0;
  const stored=shares.map(()=>0);
  const separating=geo?.phase==="seeger";
  // Uneven air velocities can produce a slowly decaying flow residual
  // even after the thermal field settles. Keep the same acceptance tests.
  const maxPass=separating?140:coupled&&evap&&distribution?120:coupled||s.control==="iter4a"?80:40;
  let relaxation=.6;
  for(let pass=1;pass<=maxPass;pass++){
    warnings.clear();
    const before=out.slice(),beforeW=outW.slice();
    const trunk=commonInlet?path(tail,s.mass,pin,hin,0):null;
    const inlet=geo&&divideHeader(prop,geo,shares,s.mass,pin,hin);
    const ends=branches.map((ids,i)=>path(ids,s.mass*shares[i],trunk?.p??(pin-(inlet?.loss[i]??0)),
      trunk?.h??inlet?.splits?.[i].hb??hin,i+1));
    const collector=geo&&collectHeader(prop,geo,shares,s.mass,ends);
    const exits=ends.map((e,i)=>e.p-(collector?.loss[i]??0));
    const weighted=values=>values.reduce((sum,v,i)=>sum+shares[i]*v,0);
    const mean=k=>ends.reduce((v,item,i)=>v+shares[i]*item[k],0);
    const p=weighted(exits),h=mean("h");
    requireValid(p>0&&exits.every(v=>v>0),"集管後壓力不足，請加大集管內徑。");
    const end=tail.length&&!commonInlet?path(tail,s.mass,p,h,0):
      {p,h,tout:prop("T","P",p,"H",h)-273.15};
    const error=max(...exits.map(v=>abs(v-p)));
    const delta=abs(end.h-previous)/max(abs(hin-end.h),1);
    const loss=exits.map(v=>(trunk?.p??pin)-v);
    if(coupled) requireValid(loss.every(v=>v>0&&Number.isFinite(v)),"全路徑壓降必須為正值，請檢查集管與流量。");
    const tolerance=coupled?min(1,max(.01,(pin-p)*1e-4)):500;
    const entry={pass,error,delta:pass===1?null:delta,shares:[...shares],pOut:end.p,hOut:end.h,
      loss,tailDrop:commonInlet?pin-trunk.p:p-end.p,method:"收斂"};
    if(inlet?.splits){
      entry.inletX=inlet.splits.map(b=>b.inlet.x);
      entry.inletH=inlet.splits.map(b=>b.hb);
      const last=history.at(-1);
      entry.inletDrift=last?max(...entry.inletH.map((h,i)=>abs(h-last.inletH[i]))):null;
    }
    history.push(entry);
    if(coupled) entry.tolerance=tolerance;
    if(geo) Object.assign(entry,{inlet:inlet.loss,collector:collector.loss});
    // Cond_1000_July_2018.for 719–725 plus branch and air stability checks.
    const drift=max(...out.map((temp,id)=>abs(temp-before[id])));
    entry.drift=drift;
    progress?.({pass,error,drift});
    let wo=evap?tubeStates.slice(-s.across).reduce((v,t)=>v+t.airMass*t.wOut,0)/(dry*s.across):w;
    let cond=tubeStates.reduce((v,t)=>v+t.cond,0);
    const waterError=abs(cond-dry*s.across*(w-wo));
    entry.moistDrift=max(...outW.map((v,i)=>abs(v-beforeW[i])));
    entry.waterError=waterError;
    if(entry.moistDrift<1e-8 && waterError<1e-8 && pass>=minPass && error<tolerance && prevError<2*tolerance && delta<.002 && change<.005 && (!mix||drift<.0001)
        && (!separating||entry.inletDrift<.1)){
      const mixH=mix?tubeStates.slice(-s.across).reduce((sum,t)=>sum+t.airMass*outH[t.tubeId],0)/(dry*s.across):null;
      const mixT=mix?airT(mixH,wo):out.slice(-s.across).reduce((v,t)=>v+t,0)/s.across;
      const mixed=evap?equilibrateAir(cp,s.atm*1000,mixH,wo,mixT,dew):{t:mixT,w:wo,fog:0};
      const airOut=mixed.t,outletWater=mixed.fog*dry*s.across;
      wo=mixed.w;
      cond+=outletWater;
      const mixedWater=tubeStates.reduce((v,t)=>v+t.mixedWater,outletWater);
      if(mixedWater>0) warnings.add("混風達飽和，總除濕量含混風析水，忽略液水顯焓。");
      const state=outlet(prop,end.p,end.h,end.tout),{phase}=state;
      const energy=s.mass*(hin-end.h);
      const outletH=checked(cp.HAPropsSI("H","T",airOut+273.15,"W",wo,"P",s.atm*1000),"出風焓");
      const airDuty=dry*s.across*(outletH-inH);
      const imbalance=100*abs(airDuty-energy)/max(1,abs(energy),abs(airDuty));
      if(mix) requireValid(imbalance<=.1,`管網熱平衡未收斂，殘差 ${imbalance.toPrecision(4)}%。`);
      else if(imbalance>.1) warnings.add("兩側熱量差超過 0.1%，請檢查逐排混風近似與迭代殘差。");
      if(evap && phase!=="過熱蒸氣") warnings.add("出口未達過熱蒸氣。");
      if(!evap && phase!=="液態") warnings.add("出口未達過冷液態。");
      const wetTubes=tubeStates.map(t=>t.detail?.g.wetAir).filter(Boolean);
      const filmData=finishFilm(cp,s,wetTubes);
      // For uniform wet coils use the same upstream fractions as the
      // uniform enthalpy solver, including the two staggered edge strips.
      const cells=distribution?.cells??(wetTubes.some(wet=>wet.factor>0)?feeders.map((inputs,i)=>({
        amr:tubeStates[i].airMass/(dry*s.across),ratio:1,
        feeds:inputs.map(([id,width])=>[id,width/s.across])
      })):null);
      const pressureAir=cells?distributedAirPressure(cp,s,bankAll,cells,tubeStates):
        airPressure(cp,s,bankAll,airOut,wo);
      if(wetTubes.length){
        const average=key=>wetTubes.reduce((sum,wet)=>sum+wet[key],0)/count;
        wetSources(s,pressureAir,{length:average("length"),factor:average("factor"),filmData},warnings);
        for(const wet of wetTubes) if(wet.reason) warnings.add(wet.reason);
      }
      // Identical tubes each own 1/count of the external heat-transfer area.
      pressureAir.meanHa=tubeStates.reduce((sum,t)=>sum+t.ha,0)/count;
      // Local Re can enter the band even when the inlet Re is outside it.
      const blended=tubeStates.filter(t=>t.heatBlended).length;
      if(blended) pressureAir.sources.heat+=" · "+blended+" / "+count+" 管採平滑過渡";
      if(pressureAir.warning) warnings.add(pressureAir.warning);
      const models=modelNames(s,pressureAir);
      if(pin-end.p>pin*.03) warnings.add("管內壓降超過入口壓力 3%，建議增加基礎分段並比較結果。");
      // Parallel paths contribute in proportion to their mass fractions.
      // Common tubes carry the total flow and are counted once.
      const component=k=>tubeStates.reduce((sum,t)=>sum+t[k]*t.mass/s.mass,0);
      const drops={straight:component("friction"),bend:component("bend"),acceleration:component("acceleration")};
      let headers;
      if(geo){
        drops.inlet=weighted(inlet.loss);
        drops.outlet=weighted(collector.loss);
        headers={geo,inlet,collector,tolerance,p,h,paths:ends.map((e,i)=>({
          inlet:inlet.loss[i],outlet:collector.loss[i],pIn:pin-inlet.loss[i],pOut:e.p,
          coil:pin-inlet.loss[i]-e.p,loss:loss[i],exit:exits[i],residual:exits[i]-p,mass:s.mass*shares[i]
        }))};
        if(max(...inlet.loss.map(abs),...collector.loss.map(abs))>pin*.03)
          warnings.add("集管靜壓變化超過入口壓力 3%，請檢查管徑與密度變化。");
        if(separating){
          warnings.add("Seeger 分相僅適用水平集管向上支取。空氣／水試驗外推至冷媒及異徑支口，僅供敏感度分析，未計支管高差與組成分離。");
          const limited=inlet.splits.filter(b=>b.limited).length;
          if(limited) warnings.add(limited+" 個支口的預測乾度超過 1，按純蒸氣支取，剩餘兩相流依守恆分配。");
        }
        if(geo.model==="tee"){
          const taps=[...inlet.taps,...collector.taps];
          if(taps.some(t=>t.q!==null)||ends.some(t=>prop("Q","P",t.p,"H",t.h)>=0))
            warnings.add("三通壓降係數外推至兩相冷媒，三腿共用局部均相密度。"+(separating?"":"未模擬氣液分離。"));
          if(taps.some(t=>t.re<4000))
            warnings.add("部分三通共用腿 Re 低於 4000，紊流局部損失係數屬外推。");
          if(geo.length<=max(geo.inlet,geo.outlet))
            warnings.add("支口間距未超過集管內徑，獨立三通假設屬外推，未計連續支口干擾。");
          if(inlet.taps.some(t=>t.ratio/t.areaRatio>5||t.ratio/t.areaRatio<.1))
            warnings.add("分流側支與共用腿的流速比超出圖示範圍 0.1～5，係數為公式外推。");
        }
      }
      const flowCV=100*sqrt(shares.reduce((sum,v)=>sum+(v*shares.length-1)**2,0)/shares.length);
      const actualSteps=tubeStates.reduce((v,t)=>v+t.steps,0);
      const dryMass=dry*s.across;
      const hDryIn=cond?checked(cp.HAPropsSI("H","P",s.atm*1000,"T",s.air+273.15,"W",wo),"等濕進風焓"):null;
      const shr=energy===0?null:cond===0?1:dryMass*(outletH-hDryIn)/energy;
      const ua=tubeStates.reduce((sum,t)=>sum+t.ua,0);
      const summary=capacity(energy,shr,imbalance);
      const rhOut=mixed.saturated?100:100*checked(cp.HAPropsSI("R","P",s.atm*1000,"T",airOut+273.15,"W",wo),"出口相對濕度");
      return {maxPass,headers,flowCV,commonInlet,pressureAir,bankAll,face:bankAll.face,velocity:bankAll.velocity,inletFilm,rhOut,inH,outletH,actualSteps,drops,dryMass,hDryIn,shr,summary,ua,distribution,cond,surfaceWater:cond-mixedWater,mixedWater,outletWater,w,wo,waterError:abs(cond-dryMass*(w-wo)),balance:coupled?"coupled":balance,pass,shares,error,tubeStates,cuts,history,branches,tail,pin,hin,airDuty,imbalance,models,
        warnings:[...warnings],...state,ts:s.sat,tin:evap?prop("T","P",pin,"H",hin)-273.15:s.sat+s.sh,
        h:end.h,mass:s.mass,energy,airOut,dpAir:pressureAir.dpAir,
        pout:end.p,tout:end.tout,dp:pin-end.p};
    }
    if(coupled){
      // Header segments couple branches. Dampen the BALFL resistance
      // update instead of fitting independent diagonal secants.
      // Use the exact inverse of 1.75. The rounded legacy exponent
      // 0.571 can leave a finite pressure offset even at a fixed point.
      const weights=shares.map((x,i)=>x*(loss[0]/loss[i])**(1/1.75));
      const sum=weights.reduce((a,b)=>a+b,0);
      if(error>prevError*1.05) relaxation=max(.1,relaxation*.5);
      else if(error<prevError*.75) relaxation=min(.6,relaxation*1.1);
      entry.relaxation=relaxation;
      if(geo) Object.assign(entry,{weights,weightSum:sum});
      entry.method="全路徑阻力鬆弛";
      shares=shares.map((v,i)=>v+relaxation*(weights[i]/sum-v));
      prevError=error;previous=end.h;change=delta;
      continue;
    }
    const settled=error<1 && prevError<1;
    prevError=error;previous=end.h;change=delta;
    // Trace71.for BALFL2 / BALFL5 use branch losses / absolute outlet pressures.
    if(evap){
      const step=balanceStep(shares,loss,0,balance==="balfl2"?1:pass,secant,ends.map(t=>t.p));
      shares=step.next;
      secant=step.state;
      entry.method=step.method.replace("BALFL1","BALFL2").replace("BALFL6","BALFL5");
      continue;
    }
    // Keep settled branch flows fixed while the air field catches up.
    if(s.control==="iter4a" && balance==="balfl6" && pass>=13 && settled){
      entry.method="固定分流更新風場";
      secant=undefined;
      continue;
    }
    if(balance==="balfl6" && s.control==="iter4a" && pass>20){
      // Recover from an oscillating secant near a phase boundary.
      const {next}=balanceStep(shares,loss,p-end.p,1);
      shares=shares.map((x,i)=>(x+next[i])/2);
      entry.method="BALFL1 半步重估";
      continue;
    }
    if(balance==="balfl6"){
      const {state,next,...diagnostics}=balanceStep(shares,loss,p-end.p,secant?pass:1,secant);
      secant=state;
      Object.assign(entry,diagnostics);
      // CONDHX 735–755: a single physical outlet has zero outlet spread.
      // Use the stricter pre-merge branch spread for the website's running mean.
      if(pass>4 && error<700){
        storedCount++;
        shares.forEach((x,i)=>stored[i]+=(x-stored[i])/storedCount);
      }
      if(pass===20){
        shares=storedCount>2?[...stored]:next.map((x,i)=>(x+shares[i])/2);
        entry.method=storedCount>2?"歷輪均值":"相鄰輪均值";
      }else shares=next;
      continue;
    }
    entry.method="平方根";
    const weights=shares.map((v,i)=>v*sqrt((pin-p)/max(1,pin-ends[i].p)));
    const sum=weights.reduce((a,b)=>a+b,0);
    shares=weights.map(v=>v/sum);
  }
  const last=history.at(-1);
  throw new RangeError(`支路平衡 ${last.pass} 輪未收斂。末壓偏差 ${last.error.toFixed(3)} Pa，焓殘差 ${(100*last.delta).toPrecision(3)}%，風溫變化 ${last.drift.toExponential(3)} K，含濕量變化 ${last.moistDrift.toExponential(3)} kg/kg，水量殘差 ${last.waterError.toExponential(3)} kg/s。`+(separating?"支路入口比焓變化 "+last.inletDrift.toPrecision(4)+" J/kg。":"")+(coupled?"請增加每管基礎段數，並檢查集管尺寸與支路配置。":""));
}

// cdmode_d.for: match outlet enthalpy at the requested bubble-point offset.
// Bounded secant with bracket fallback in place of the external ITER4A.
export function solveSubcooling(cp,s,links,target){
  requireValid(target>0 && target<s.sat-s.air,"過冷目標超出範圍。");
  const prop=refrigerant(cp,s.fluid);
  let mass=s.mass,prev,lo,hi;
  for(let iteration=1;iteration<=16;iteration++){
    const r=solveNetwork(cp,{...s,mass},links);
    const t=r.bubbleOut+273.15-target;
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
