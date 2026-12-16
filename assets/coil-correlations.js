// NIST EVAP-COND 5.0 Fortran source. SI, Darcy factors (4 × Fanning).
const {max,min,sqrt,log,PI}=Math;

// Hp7.for AIRHT5 -> Airhtc.for PLAIN1, WAVY1, SLIT2, FLOUV1.
// a=transverse, b=longitudinal, p=fin pitch, d=bare OD, dc=collar OD.
export function colburn(style,n,re,d,dc,a,b,p,t,dh,trace) {
  function product(branch,constant,terms){
    if(trace) Object.assign(trace,{branch,constant,terms});
    return terms.reduce((j,[,base,power])=>j*base**power,constant);
  }
  const r=log(re), u=p/dc, v=b/a, gap=(p-t)/dc;
  const diameter=angle=>4*(a-dc)*(1-t/p)*b/
    (PI*d*(1-t/p)+2*(a*b/Math.cos(angle)-PI*dc**2/4)/p);
  if(style==="wave"){
    const k=1.08/4.58, h=diameter(Math.atan(k));
    return product("WAVY1",.324,[
      ["Re",re,(-.229+.115*u**.6*(b/h)**.54*n**(-.284)*log(.5*k))],
      ["Fp/Pl",(p/b),(-.251+.232*n**1.37/(r-2.303))],
      ["PD/XF",k,(-.439*(p/h)**.09*v**(-1.75)*n**(-.93))],
      ["Pl/Pt",v,(.502*(r-2.54))],
      ["Nr",n,.428]]);
  }
  if(style==="slit"){
    const k=2.2/.99;
    if(n>2 && re<=700) return product("SLIT2 · Nr > 2 且 Re ≤ 700",.9047,[
      ["Re",re,(-.2555-.0312/gap-.0487*n)],
      ["(Fp−δ)/Dc",gap,(.9703-.0455*sqrt(re)-.4986*log(a/b)**2)],
      ["Pt/Pl",(a/b),(.2405-.003*re*d/dc+5.5349*gap)],
      ["SS/SH",k,(-.0305)],
      ["Nr",n,.0782]]);
    return product("SLIT2 · 一般式",1.0691,[
      ["Re",re,(-.535+.017*a/b-.0107*n)],
      ["(Fp−δ)/Dc",gap,(.4115+sqrt(n/re)*(5.5756*log(n/re)+24.2028))],
      ["SS/SH",k,(.2646+1.0491*k*log(k)-.216*k**3)],
      ["Nr",n,(.3749+.0046*sqrt(re)*r-.0433*sqrt(re))]]);
  }
  if(style==="louver"){
    const k=1.4/2.4,h=diameter(0);
    if(re<1000) return product("FLOUV1 · Re < 1000",14.3117,[
      ["Re",re,(-.991-.1055*v**3.1*log(k))],
      ["Fp/Dc",u,(-.7344+2.1059*n**.55/(r-3.2))],
      ["SLH/SLP",k,(.08485*v**(-4.4)*n**(-.68))],
      ["Fp/Pl",(p/b),(-.1741*log(n))],
      ["Pl/Pt",v,(-1.724)]]);
    return product("FLOUV1 · Re ≥ 1000",1.1373,[
      ["Re",re,(-.6027+.02593*(b/h)**.52*n**(-.5)*log(k))],
      ["Fp/Pl",(p/b),(-.4776+.40774*n**.7/(r-4.4))],
      ["SLH/SLP",k,(-.58655*(p/h)**2.3*v**(-1.6)*n**(-.65))],
      ["Pl/Pt",v,(.0814*(r-3))],
      ["Nr",n,.3545]]);
  }
  return n===1
    ? product("PLAIN1 · 單排",.018,[["Re",re,-.29],["Pt/Pl",a/b,1.9-.23*r],
      ["Fp/Dc",u,-1.084],["Fp/Dh",p/dh,-.786],["Fp/Pt",p/a,-.236+.126*r]])
    : product("PLAIN1 · 多排",.086,[["Re",re,-.361-.042*n/r+.158*log(n*u**.41)],
      ["Nr",n,-1.224-.076*(b/dh)**1.42/r],["Fp/Dc",u,-.083+.058*n/r],
      ["Fp/Dh",p/dh,-5.735+1.21*log(re/n)],["Fp/Pt",p/a,-.93]]);
}

// Condsub.for CDMFIN, HTCCON2 (icorcd=2).
export function cdFin(G,x){
  const a=1.48+1.08*x-.64*x*x,b=1.56+1.62*x-.88*x*x,c=.56+7.66*x-4.4*x*x;
  return max(1.3,(a/53611.5-b/29741.25+c/66797.5)*(G*G-601.5*G+8448.3)+(b-a)*(G-223.5)/154.5+a);
}
export function shah(x,reduced,base,hl,hv,trace){
  const h=base*((1-x)**.8+3.8*x**.76*(1-x)**.04/reduced**.38);
  if(trace) Object.assign(trace,{shah:h,hlFilm:hl,blend:x<.1?"液相插值":x>.95?"氣相插值":"Shah"});
  if(x<.1) return ((.1-x)*hl+x*h)/.1;
  if(x>.95) return ((x-.95)*hv+(1-x)*h)/.05;
  return h;
}

// DPHX1-June 27 2006.FOR DPF_1X and DPF_2X. Input bore in mm.
export function rifledLoss(mm,two){
  const factor=(mm/(.629*(mm+.2)-.162))**1.25;
  return two?factor:max(1,.83*factor);
}

// DPHX_Bends-2014.FOR DPFbd -> DPB_2PB. Clamp only the second group.
export function bendFactor(x,reV,rhoRatio,ratio){
  const q=min(.995,max(.01,x));
  return .0065*(reV*x)**.54*(1/q-1)**.21*rhoRatio**.34*ratio**(-.67);
}

// Hp7.for AIRPR lines 376–389. SI conversion kJ -> J and kW -> W.
export function airFilm(celsius,w){
  const tr=celsius*1.8+492;
  const cp=(.2478786-.4204563e-4*tr+.5767857e-7*tr**2-.1493056e-10*tr**3+.444*w)/(1+w);
  const mu=.0055029+8.7157e-5*tr-2.9464e-8*tr**2+6.25e-12*tr**3;
  const k=-.0002853+3.268e-5*tr-8.253e-9*tr**2+1.239e-12*tr**3;
  return {cp:cp*4186.8,mu:mu*4.133789e-4,k:k*1.730735};
}