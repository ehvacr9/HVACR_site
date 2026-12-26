import {surfaceFactor,surfaceFit} from "./coil-transition.js?v=2";
// Literature identifiers in coil-sources.js. SI, Darcy factors (4 × Fanning).
const {max,min,sqrt,log,PI}=Math;

// Nominal herringbone wave height and half-wavelength in mm, shared by j and f.
export const waveGeometry={pd:1.08,xf:4.58};
export const waveSlope=waveGeometry.pd/waveGeometry.xf;

// Dimensions in mm. Keep the selected tooling in dry sections and controls.
// The second set lies inside the wet-study envelopes, not a change in wetness.
export function finDimensions(s={}){
  return s.finProfile==="study"
    ?{pd:1.32,xf:4.58,ss:1.5,sh:.76,lh:1.07,lp:2.1}
    :{...waveGeometry,ss:2.2,sh:.99,lh:1.4,lp:2.4};
}

// Hp7.for AIRHT5 -> Airhtc.for PLAIN1, SLIT2, FLOUV1. Wave uses Wang (2002).
// a=transverse, b=longitudinal, p=fin pitch, d=bare OD, dc=collar OD.
export function colburn(style,n,re,d,dc,a,b,p,t,dh,trace,s) {
  function product(branch,constant,terms){
    if(trace) Object.assign(trace,{branch,constant,terms});
    return terms.reduce((j,[,base,power])=>j*base**power,constant);
  }
  const r=log(re), u=p/dc, v=b/a, gap=(p-t)/dc;
  const diameter=angle=>4*(a-dc)*(1-t/p)*b/
    (PI*d*(1-t/p)+2*(a*b/Math.cos(angle)-PI*dc**2/4)/p);
  if(style==="wave"){
    // Wang, Hwang & Lin (2002), IJR 25, p. 678, Eqs. (31)–(37).
    // Both Re and Dh use the minimum flow area. Fs is clear spacing.
    const {pd,xf}=finDimensions(s),fs=p-t,k=pd/xf;
    const result=surfaceFactor("wave",re,1,{n,a,b,dc,dh,fs,k},R=>{
      const z=log(n*k);
      const q=-.0316-.0171*z;
      const j1=.0045-.491*R**q*v**(-.109*z)*
        (dc/dh)**(.542+.0471*n)*gap**.984*(fs/a)**(-.349);
      return surfaceFit(31,1+j1+log(R)*q*(j1-.0045),.882,
        ["reF",R,j1],["Dc/dhF",dc/dh,-2.72+6.84*k],["fs/Pt",fs/a,2.66*k],
        ["fs/Dc",gap,-1.58],["tanTheta",k,-.2]);
    },R=>{
      const j1=-.0545-.0538*k-.302*n**(-.24)*(fs/b)**(-1.3)*v**.379*(b/dh)**(-1.35)*k**(-.256);
      const j2=-1.29*v**(1.77-9.43*k)*(dc/dh)**(.229-1.43*k)*
        n**(-.166-1.08*k)*(fs/a)**(-.174*log(.5*n));
      return surfaceFit(35,1+j1,.0646,
        ["reF",R,j1],["Dc/dhF",dc/dh,j2],["fs/Pt",fs/a,-1.03],
        ["Pl/Dc",b/dc,.432],["tanTheta",k,-.692],["Nr",n,-.737]);
    });
    if(trace) Object.assign(trace,result,{wave:true,fs,tanTheta:k,pd,xf,method:result.branch,branch:"波浪型鰭片 · "+result.branch});
    return result.value;
  }
  if(style==="slit"||style==="louver"){
    const slit=style==="slit",name=slit?"裂口型鰭片":"百葉窗型鰭片";
    // Wang, Lee & Sheu (2001), ReDc = 700 for 3–6 rows.
    // Wang et al. (1999), round-tube louver, ReDc = 1000 for all rows.
    // Slopes include every Re-dependent exponent of Re × j.
    const {ss,sh,lh,lp}=finDimensions(s),k=slit?ss/sh:lh/lp,h=diameter(0);
    function low(R){
      if(slit){
        const e=-.2555-.0312/gap-.0487*n;
        const slope=1+e-.0455/2*sqrt(R)*log(gap)-.003*R*d/dc*log(a/b);
        return surfaceFit("slitLow",slope,.9047,
          ["Re",R,e],["(Fp−δ)/Dc",gap,.9703-.0455*sqrt(R)-.4986*log(a/b)**2],
          ["Pt/Pl",a/b,.2405-.003*R*d/dc+5.5349*gap],["SS/SH",k,-.0305],["Nr",n,.0782]);
      }
      const e=-.991-.1055*v**3.1*log(k),r=log(R);
      return surfaceFit("louverLow",1+e-2.1059*n**.55*log(u)/(r-3.2)**2,14.3117,
        ["Re",R,e],["Fp/Dc",u,-.7344+2.1059*n**.55/(r-3.2)],
        ["SLH/SLP",k,.08485*v**(-4.4)*n**(-.68)],["Fp/Pl",p/b,-.1741*log(n)],
        ["Pl/Pt",v,-1.724]);
    }
    function high(R){
      const r=log(R);
      if(slit){
        const e=-.535+.017*a/b-.0107*n,c=5.5756*log(n/R)+24.2028;
        const slope=1+e-sqrt(n/R)*(c/2+5.5756)*log(gap)+sqrt(R)*(.0046*(r+2)-.0433)/2*log(n);
        return surfaceFit("slitHigh",slope,1.0691,
          ["Re",R,e],["(Fp−δ)/Dc",gap,.4115+sqrt(n/R)*c],
          ["SS/SH",k,.2646+1.0491*k*log(k)-.216*k**3],
          ["Nr",n,.3749+.0046*sqrt(R)*r-.0433*sqrt(R)]);
      }
      const e=-.6027+.02593*(b/h)**.52*n**(-.5)*log(k);
      return surfaceFit("louverHigh",1+e-.40774*n**.7*log(p/b)/(r-4.4)**2+.0814*log(v),1.1373,
        ["Re",R,e],["Fp/Pl",p/b,-.4776+.40774*n**.7/(r-4.4)],
        ["SLH/SLP",k,-.58655*(p/h)**2.3*v**(-1.6)*n**(-.65)],
        ["Pl/Pt",v,.0814*(r-3)],["Nr",n,.3545]);
    }
    const result=slit&&n<=2?{...high(re),branch:"一般式"}:
      surfaceFactor(style,re,1,{n,a,b,dc,dh:h,fs:p-t,d,p,k},low,high);
    if(trace) Object.assign(trace,result,{method:result.branch,branch:name+" · "+result.branch});
    return result.value;
  }
  // Wang, Chi & Chang (2000), N=1. See ENCIT 2008 paper 11_5312, Eq. (19).
  return n===1
    ? product("平板型鰭片 · 單排",.108,[["Re",re,-.29],["Pt/Pl",a/b,1.9-.23*r],
      ["Fp/Dc",u,-1.084],["Fp/Dh",p/dh,-.786],["Fp/Pt",p/a,-.236+.126*r]])
    : product("平板型鰭片 · 多排",.086,[["Re",re,-.361-.042*n/r+.158*log(n*u**.41)],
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
