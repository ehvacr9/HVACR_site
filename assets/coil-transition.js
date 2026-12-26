// Numerical joining of the dry air-side fits. The band and
// interpolant are site choices. Check h ~ Re j and core ΔP ~ Re² f at fixed
// properties, not the factors themselves, which normally decrease with Re.
const {log,exp}=Math;
const bases={wave:{lower:800,upper:1200},slit:{lower:560,upper:840},louver:{lower:800,upper:1200}};
const smooth=z=>z*z*(3-2*z);

// Each fit supplies d ln(Re^power × factor) / d ln(Re), including the
// derivative of any Re-dependent exponent. Check the previous cubic first.
function cubicSlope(base,lowFit,highFit){
  const span=base.upper-base.lower;
  let minSlope=Infinity;
  for(let i=0;i<=80;i++){
    const z=i/80,re=base.lower+span*z,w=smooth(z);
    const l=lowFit(re),h=highFit(re);
    const slope=((1-w)*l.value*l.slope+w*h.value*h.slope+
      6*z*(1-z)*re/span*(h.value-l.value))/((1-w)*l.value+w*h.value);
    minSlope=Math.min(minSlope,slope);
  }
  return minSlope;
}

function selectBand(style,power,lowFit,highFit){
  const base=bases[style];
  // Only the wave model had a continuous cubic before this change.
  const minSlope=style==="wave"?cubicSlope(base,lowFit,highFit):null;
  const original={...base,minSlope,method:"cubic"};
  if(minSlope!==null && minSlope>=.01) return original;

  // Widen both sides equally in log Re, bounded by the Re=300 tool limit.
  // Prefer a secant at least 1/4 of the mean end slope to avoid a plateau.
  for(let lower=base.lower;lower>=300;lower-=10){
    const upper=Math.ceil(base.lower*base.upper/lower);
    const l=lowFit(lower),h=highFit(upper);
    const secant=log((h.value*upper**power)/(l.value*lower**power))/log(upper/lower);
    if(!(l.slope>0 && h.slope>0 && secant>0 && Number.isFinite(secant))) continue;
    const shallow=secant<(l.slope+h.slope)/8;
    if(!shallow||lower===300)
      return {lower,upper,minSlope,method:"rational",secant,
        warning:shallow?"過渡帶已達搜尋上限，曲線可能過於平緩，請核對幾何與試驗資料。":""};
  }
  return {...original,warning:"找不到正斜率的過渡區間，採三次過渡。曲線可能反轉，請核對幾何與試驗資料。"};
}

// One immutable plan per factor. All tubes share geometry, never inlet Re
// or fluid state. A geometry change replaces the entry, including in workers.
const plans=new Map();
export function surfaceFactor(style,re,power,{n,a,b,dc,dh,fs,d,p,k},lowFit,highFit){
  const key=[n,a,b,dc,dh,fs,d,p,k],id=style+power;
  let plan=plans.get(id);
  if(!plan||!key.every((v,i)=>v===plan.key[i])){
    plan={key,band:Object.freeze(selectBand(style,power,lowFit,highFit))};
    plans.set(id,plan);
  }
  const {band}=plan,{lower,upper,secant}=band;
  const adaptive=band.method==="rational";
  const range=(adaptive?"自適應":"三次")+"過渡 Re "+lower+"–"+upper;
  if(re<=lower||re>=upper){
    const result=(re<=lower?lowFit:highFit)(re);
    const name=style==="wave"?"式 ("+result.equation+")":re<=lower?"低 Re 式":"一般式";
    return {...result,band,branch:name+" · "+range};
  }
  const low=lowFit(adaptive?lower:re),high=highFit(adaptive?upper:re);
  const branch=(style==="wave"?`式 (${low.equation})、(${high.equation}) · `:"")+"本站平滑過渡 · "+range;
  if(!adaptive){
    const z=(re-lower)/(upper-lower),weight=smooth(z);
    return {band,branch,blend:{lower,upper,z,weight,low,high},value:(1-weight)*low.value+weight*high.value};
  }
  // Monotone rational quadratic in (ln Re, ln response). Durkan et al.
  // (2019), eq. (4), https://arxiv.org/abs/1906.04032. Positive endpoint
  // slopes and secant give a positive derivative and C¹ joins, without
  // evaluating either correlation on the wrong side of its switch.
  const z=log(re/lower)/log(upper/lower),cross=z*(1-z);
  const weight=(secant*z*z+low.slope*cross)/(secant+(low.slope+high.slope-2*secant)*cross);
  const yLow=low.value*lower**power,yHigh=high.value*upper**power;
  const value=yLow*exp(weight*log(yHigh/yLow))/re**power;
  return {band,branch,blend:{lower,upper,z,weight,low,high,yLow,yHigh,secant,power},value};
}

export function surfaceFit(equation,slope,constant,...terms){
  const value=terms.reduce((x,[,base,power])=>x*base**power,constant);
  return {equation,slope,constant,terms,value};
}
