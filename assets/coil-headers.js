// Site extension, not NIST's ICASE=7 distributor tubes. Hydraulic taps
// follow B1 ... Bn in the routing editor, independent of tube coordinates.
// Internally SI. Adiabatic, horizontal, smooth bore, no tee/port losses.
export function headerGeometry(s){
  if(s.headerMode==null||s.headerMode==="ideal") return null;
  if(!["U","Z"].includes(s.headerMode)||s.commonInlet||!Number.isInteger(s.paths)||s.paths<2)
    throw new RangeError("集管模型僅支援並聯支路與選填共同尾管。");
  const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  if(!valid(s.headerIn,2,300)||!valid(s.headerOut,2,300)||!valid(s.headerSpan,1,20000))
    throw new RangeError("集管內徑須為 2～300 mm，首末支口距須為 1～20000 mm。");
  return {mode:s.headerMode,inlet:s.headerIn/1000,outlet:s.headerOut/1000,
    length:s.headerSpan/1000/(s.paths-1)};
}

// Churchill (1977), Darcy friction factor, relative roughness = 0.
export function headerFriction(re,trace){
  if(re<100) return 64/re;
  const A=(2.457*Math.log((re/7)**.9))**16,B=(37530/re)**16;
  if(trace) Object.assign(trace,{A,B});
  return 8*((8/re)**12+(A+B)**(-1.5))**(1/12);
}

function section(prop,from,to,p,h,mass,diameter,length){
  const q=prop("Q","P",p,"H",h);
  const rho=prop("D","P",p,"H",h);
  // McAdams homogeneous viscosity. Do not use a two-phase transport flash.
  const two=q>=0&&q<=1;
  const muL=two?prop("V","P",p,"Q",0):null,muV=two?prop("V","P",p,"Q",1):null;
  const mu=two?1/((1-q)/muL+q/muV):
    prop("V","P",p,"H",h);
  const area=Math.PI*diameter**2/4,G=mass/area,re=G*diameter/mu;
  const trace={};
  const f=headerFriction(re,trace),velocity=G/rho,dp=f*length/diameter*G**2/(2*rho);
  if(!(rho>0&&mu>0&&dp>0&&dp<p))
    throw new RangeError("集管物性或壓降超出可解範圍，請檢查流量與集管內徑。");
  return {from,to,p,h,mass,diameter,length,q:two?q:null,rho,mu,muL,muV,area,G,re,f,velocity,dp,...trace};
}

// Inlet starts at B1. The segment after a take-off carries only the
// remaining mass. Each branch enters its own P,H flash in solveCore.
export function divideHeader(prop,geo,shares,total,pin,hin){
  const segments=[],loss=[0];
  let fraction=0;
  const remaining=shares.map(()=>0);
  for(let i=shares.length-1;i>0;i--) remaining[i]=fraction+=shares[i];
  for(let i=1;i<shares.length;i++){
    const seg=section(prop,i-1,i,pin-loss[i-1],hin,total*remaining[i],geo.inlet,geo.length);
    segments.push(seg);
    loss.push(loss[i-1]+seg.dp);
  }
  return {segments,loss};
}

// March from the farthest return tap to the outlet. At each junction
// mix incoming mass, pressure and enthalpy. Back-sum segment losses to
// compare every path at the SAME downstream node in the flow iteration.
export function collectHeader(prop,geo,shares,total,ends){
  const segments=[],loss=shares.map(()=>0),dir=geo.mode==="U"?-1:1;
  let fraction=0,p=0,h=0;
  for(let i=dir===1?0:shares.length-1;i>=0&&i<shares.length;i+=dir){
    const sum=fraction+shares[i];
    p=(fraction*p+shares[i]*ends[i].p)/sum;
    h=(fraction*h+shares[i]*ends[i].h)/sum;
    fraction=sum;
    if(!ends[i+dir]) break;
    const seg=section(prop,i,i+dir,p,h,total*fraction,geo.outlet,geo.length);
    p-=seg.dp;
    segments.push(seg);
  }
  for(let i=segments.length-1;i>=0;i--){
    const {from,to,dp}=segments[i];
    loss[from]=loss[to]+dp;
  }
  return {segments,loss};
}
