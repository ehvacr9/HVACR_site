// Site extension, not NIST's ICASE=7 distributor tubes. Hydraulic taps
// follow B1 ... Bn in the routing editor, independent of tube coordinates.
// Internally SI. Horizontal, adiabatic, constant bore, perpendicular taps.
export function headerGeometry(s){
  if(s.headerMode==null||s.headerMode==="ideal") return null;
  if(!["U","Z"].includes(s.headerMode)||s.commonInlet||!Number.isInteger(s.paths)||s.paths<2)
    throw new RangeError("集管模型僅支援並聯支路與選填共同尾管。");
  const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!valid(s.headerIn,2,300)||!valid(s.headerOut,2,300)||!valid(s.headerSpan,1,20000))
    throw new RangeError("集管內徑須為 2～300 mm，首末支口距須為 1～20000 mm。");
  const model=s.headerLoss??"tee";
  if(!["tee","friction"].includes(model)) throw new RangeError("集管壓降模型無效。");
  if(model==="tee"&&!(s.id>0&&s.id<=Math.min(s.headerIn,s.headerOut)))
    throw new RangeError("90° 三通模型要求集管內徑不小於熱傳管內徑。");
  return {mode:s.headerMode,model,branch:model==="tee"?s.id/1000:null,inlet:s.headerIn/1000,outlet:s.headerOut/1000,
    length:s.headerSpan/1000/(s.paths-1)};
}

// Churchill (1977), Darcy friction factor, relative roughness = 0.
export function headerFriction(re,trace){
  if(re<100) return 64/re;
  const A=(2.457*Math.log((re/7)**.9))**16,B=(37530/re)**16;
  if(trace) Object.assign(trace,{A,B});
  return 8*((8/re)**12+(A+B)**(-1.5))**(1/12);
}

function state(prop,p,h,mass,diameter){
  if(!(p>0)) throw new RangeError("集管壓力不足，請檢查集管尺寸及冷媒流量。");
  const q=prop("Q","P",p,"H",h);
  const rho=prop("D","P",p,"H",h);
  // McAdams homogeneous viscosity. Do not use a two-phase transport flash.
  const two=q>=0&&q<=1;
  const muL=two?prop("V","P",p,"Q",0):null,muV=two?prop("V","P",p,"Q",1):null;
  const mu=two?1/((1-q)/muL+q/muV):
    prop("V","P",p,"H",h);
  const area=Math.PI*diameter**2/4,G=mass/area,re=G*diameter/mu;
  if(!(rho>0&&mu>0&&re>0&&Number.isFinite(re)))
    throw new RangeError("集管物性或流量超出可解範圍。");
  return {p,h,mass,diameter,q:two?q:null,rho,mu,muL,muV,area,G,re,velocity:G/rho};
}

function section(prop,from,to,p,h,mass,diameter,length){
  const s=state(prop,p,h,mass,diameter);
  const trace={},f=headerFriction(s.re,trace),dp=f*length/diameter*s.G**2/(2*s.rho);
  if(!(dp>0&&dp<p))
    throw new RangeError("集管物性或壓降超出可解範圍，請檢查流量與集管內徑。");
  return {...s,from,to,length,f,dp,...trace};
}

// 90° sharp-edged tee, straight and common legs of equal section.
// K is a signed TOTAL pressure change coefficient referred to q_common.
// Locally freeze the homogeneous density across all three legs. Thus
// Q_branch/Q_common = m_branch/m_common even for the mixed outlet state.
export function teeCoefficients(dividing,ratio,areaRatio){
  if(!(ratio>0&&ratio<=1&&areaRatio>0&&areaRatio<=1))
    throw new RangeError("三通流量比與面積比須大於 0 且不超過 1。");
  const r=ratio,a=areaRatio,v=r/a;
  if(dividing){
    // Idelchik, Hydraulic Resistance, diagrams 7-18, 7-20 and table 7-4.
    const factor=a<=.35?(r<=.4?1.1-.7*r:.85):(r<=.6?1-.6*r:.6);
    const tau=a<=.4 ? .4 : (r<=.5?2:.3)*(2*r-1);
    return {factor,tau,kBranch:factor*(1+v*v),kRun:tau*r*r};
  }
  // Crane TP-410 eqs 2-35, 2-36, tables 2-1 and 2-2 (Aug 2011 errata).
  // D=1, E=2, F=0. Negative K for an individual leg is possible.
  const factor=a<=.35?1:r<=.4 ? .9*(1-r):.55;
  return {factor,kBranch:factor*(1+v*v-2*(1-r)**2),kRun:1.55*r-r*r};
}

function tee(prop,geo,dividing,index,p,h,mass,branchMass){
  const s=state(prop,p,h,mass,dividing?geo.inlet:geo.outlet);
  const ratio=branchMass/mass,areaRatio=(geo.branch/s.diameter)**2;
  const k=teeCoefficients(dividing,ratio,areaRatio);
  const dynamic=s.G**2/(2*s.rho);
  function leg(K,speedRatio){
    const head=dynamic*speedRatio**2;
    const local=K*dynamic,recovery=dividing?dynamic-head:head-dynamic;
    return {K,head,local,recovery,dp:local-recovery};
  }
  // At the blind end, use the fully turning limit. No fictitious through leg.
  return {...s,index,dividing,branchMass,ratio,areaRatio,dynamic,...k,
    branch:leg(k.kBranch,ratio/areaRatio),run:ratio<1?leg(k.kRun,1-ratio):null};
}

const zero=()=>({friction:0,local:0,recovery:0});
function add(cost,leg,friction=0){
  return {friction:cost.friction+friction,local:cost.local+(leg?.local??0),
    recovery:cost.recovery+(leg?.recovery??0)};
}
const net=c=>c.friction+c.local-c.recovery;
function finish(segments,taps,costs,shares){
  const weighted=zero();
  for(const key of Object.keys(weighted))
    weighted[key]=costs.reduce((sum,c,i)=>sum+c[key]*shares[i],0);
  return {segments,taps,costs,weighted,loss:costs.map(net)};
}

// Every branch takes its own side leg plus only the preceding run legs.
// The remaining flow passes the straight leg before entering the next span.
export function divideHeader(prop,geo,shares,total,pin,hin){
  const segments=[],taps=[],costs=[],remaining=[];
  let fraction=0,upstream=zero();
  for(let i=shares.length-1;i>=0;i--) remaining[i]=fraction+=shares[i];
  for(let i=0;i<shares.length;i++){
    const tap=geo.model==="tee"?tee(prop,geo,true,i,pin-net(upstream),hin,total*remaining[i],total*shares[i]):null;
    if(tap) taps.push(tap);
    costs.push(add(upstream,tap?.branch));
    if(!(pin>net(costs[i]))) throw new RangeError("分流三通後壓力不足，請檢查管徑及流量。");
    if(i===shares.length-1) break;
    const run=add(upstream,tap?.run);
    const seg=section(prop,i,i+1,pin-net(run),hin,total*remaining[i+1],geo.inlet,geo.length);
    segments.push(seg);
    upstream=add(run,null,seg.dp);
  }
  return finish(segments,taps,costs,shares);
}

// March from the blind end. Evaluate the common-leg density at the
// adiabatically mixed h and the mass-weighted incoming static pressure.
// Both incoming pressures are reduced to the SAME downstream plane
// before averaging. Back-sum only the through legs downstream of each tap.
export function collectHeader(prop,geo,shares,total,ends){
  const segments=[],taps=[],costs=[],dir=geo.mode==="U"?-1:1;
  let fraction=0,p=0,h=0;
  for(let i=dir===1?0:shares.length-1;i>=0&&i<shares.length;i+=dir){
    const sum=fraction+shares[i];
    const upstream=(fraction*p+shares[i]*ends[i].p)/sum;
    h=(fraction*h+shares[i]*ends[i].h)/sum;
    const tap=geo.model==="tee"?tee(prop,geo,false,i,upstream,h,total*sum,total*shares[i]):null;
    if(tap) taps[i]=tap;
    p=upstream-(fraction*(tap?.run?.dp??0)+shares[i]*(tap?.branch.dp??0))/sum;
    fraction=sum;
    if(!ends[i+dir]) break;
    const seg=section(prop,i,i+dir,p,h,total*fraction,geo.outlet,geo.length);
    p-=seg.dp;
    segments.push(seg);
  }
  let downstream=zero();
  const outlet=segments.at(-1).to;
  costs[outlet]=add(downstream,taps[outlet]?.branch);
  for(let i=segments.length-1;i>=0;i--){
    const {from,to,dp}=segments[i];
    downstream=add(downstream,taps[to]?.run,dp);
    costs[from]=add(downstream,taps[from]?.branch);
  }
  return {...finish(segments,taps,costs,shares),p,h};
}
