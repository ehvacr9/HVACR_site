import {finDimensions} from "./coil-correlations.js?v=11";

// Wet sensible j and surface friction f. Ranges and transcription:
// Engineering Data Book III, Table 6.1, pp. 6-19, 6-21, 6-24–25.
// Dimensions below in mm, all solver fields in g in SI.
export const wetStudy="Wang、Hsieh、Lin (1997)";
export const wetStudies={
  plain:{ends:"core",name:wetStudy,url:"https://doi.org/10.1115/1.2824075",title:"平板型",range:"2、4、6 排，Pt 25.4、Pl 22、Fp 1.82–3.20 mm，300 < Re < 5500。試件 Dc 10.23、片厚 0.13 mm。",basis:"式 (25) 的濕面 f 分列進出口損失，依濕面權重另估 Kc、Ke。"},
  wave:{ends:"assumedCombined",name:"Wang 等 (1999)",url:"https://doi.org/10.1002/cjce.5450770620",title:"人字波浪型",re:[300,3500],range:"1–6 排，Pt 25.4、Pl 19–22、Dc 8.62–10.38、Fp 1.7–3.1、片厚 0.12、波高 1.18–1.58 mm，Re 300–3500。",film:true},
  slit:{ends:"combined",name:"Kim & Jacobi (2000) 表 4.2–4.3",url:"https://fileserver-az.core.ac.uk/download/pdf/4822512.pdf#page=91",title:"未塗層裂口型",re:[550,2000],range:"2、3 排，Pt 21.65、Pl 12.7、管外徑 7.264、Fp 1.5–1.7、片厚 0.076 mm，Re 550–2000。",basis:"依 CR-26 附錄 A，f 合併進出口損失。僅採未塗層試件。"},
  louver:{ends:"assumedCombined",name:"Wang、Lin、Lee (2000)",url:"https://doi.org/10.1016/S0017-9310(99)00375-0",title:"圓管百葉窗型",re:[400,3000],range:"1、2 排，Pt 25.4、Pl 19–22、Dc 10.33、Fp 1.2–2.5、窗高 1.07、窗距 2–2.35 mm，窗距／Fp 0.8–1.94，Re 400–3000。",film:true}
};
export const filmBasis="濕面 f 依圓管合併式估算，Kc、Ke 不另加。原刊反算式未核實，另列分列假設的壓降增量，僅供敏感度比較。";
const within=(v,a,b=a)=>v>=a-1e-9&&v<=b+1e-9;
const {log,exp}=Math;
function fit(constant,...terms){
  return {constant,terms,value:terms.reduce((v,[,base,e])=>v*base**e,constant)};
}

// Check the as-entered dimensions before solving, and the local Reynolds
// number separately in the solver. Never change a user's dimensions.
export function wetGeometryIssue(s){
  const {styleFin:style,pt,pl,fp,th,od,rows}=s;
  if(!style||style==="plain") return "";
  if(s.finProfile!=="study") return wetStudies[style].title+"標準細部尺寸不符濕面試驗，沿用乾面因子。可在「鰭片資料」選擇試驗規格。";
  const {pd,lh,lp,ss,sh}=finDimensions(s),D=od+2*th;
  const checks=style==="slit"?[
    ["管排數",rows,2,3],["段距",pt,21.65],["列距",pl,12.7],["管外徑",od,7.264],
    ["鰭片節距",fp,1.5,1.7],["片厚",th,.076],["縫寬",ss,1.5],["縫高",sh,.76]
  ]:[
    ["段距",pt,25.4],["列距",pl,19,22],
    ...style==="wave"?[
      ["管排數",rows,1,6],["領口外徑",D,8.62,10.38],["鰭片節距",fp,1.7,3.1],
      ["片厚",th,.12],["波高",pd,1.18,1.58]
    ]:[
      ["管排數",rows,1,2],["領口外徑",D,10.33],["鰭片節距",fp,1.2,2.5],
      ["窗高",lh,1.07],["窗距",lp,2,2.35],["窗距／片距",lp/fp,.8,1.94],
      ["窗角",Math.atan(lh/lp)*180/Math.PI,24.4,28.2]
    ]
  ];
  const missed=checks.filter(([,v,a,b])=>!within(v,a,b)).map(([label])=>label);
  return missed.length?missed.join("、")+"不符"+wetStudies[style].title+"濕面試驗，沿用乾面因子。":"";
}

// The same unrounded bases and exponents feed the MathML calculation sheet.
function enhanced(s,g){
  const {styleFin:style,pt,pl,fp,th}=s;
  const {pd,xf,lh,lp}=finDimensions(s);
  const {n,reF:r}=g,D=g.dc*1000,L=log(r),u=fp/D,v=pl/pt;
  const issue=wetGeometryIssue(s);
  if(issue) return {reason:issue};
  const [low,high]=wetStudies[style].re;
  if(!within(r,low,high)) return {reason:wetStudies[style].title+"局部 Re 超出 "+low+"–"+high+"，該管沿用乾面因子。"};
  if(style==="slit"){
    // Kim & Jacobi, ACRC CR-26 (2000), Tables 4.2, 4.3. Uncoated only.
    // The Re exponent is -0.1457, the depth ratio exponent is -0.3181.
    const z=n*pl/D;
    return {jFit:fit(.3647,["Re",r,-.1457],["Fp/Dc",u,1.21],["Nr Pl/Dc",z,-.3181]),
      fFit:fit(1.265,["Re",r,-.2991],["Fp/Dc",u,-.2918],["Nr Pl/Dc",z,-.1985])};
  }
  if(style==="wave"){
    // Wang et al. (1999), herringbone wavy fins. Fs is clear spacing.
    const x=(fp-th)/D,k=pd/xf,q=pd/(fp-th),a=pt/pl;
    const jFit=fit(.472293,["Re",r,-.5836+.2371*x**.55*n**.34*a**1.2],
      ["Pt/Pl",a,1.1873-3.0219*x**1.5*k**.9*L**1.22],["Pd/Xf",k,.006672*a*n**1.96],
      ["Pd/Fs",q,-.1157*x**.9*log(50/r)],["Nr",n,-.4933]);
    const fFit=fit(.149001,["Re",r,-.067+q*1.35/L-.15*n/L+.0153*x],
      ["Pt/Pl",a,2.981-.082*L+.127*n/(4.605-L)],["Nr",n,.53-.0491*L],
      ["ln(3.1−Pd/Xf)",log(3.1-k),11.91*(n/L)**.7],["Fp/Dc",u,-1.32+.287*L]);
    return {jFit,fFit};
  }
  // Wang, Lin & Lee (2000), louver on round tubes. Lp is projected pitch.
  const m=lp/fp,k=lh/lp;
  const jFit=fit(9.717,["Re",r,-.023634-1.2475*u**.65*v**.2*n**(-.18)],
    ["Fp/Dc",u,.856*exp(k)],["Pl/Pt",v,.25*L],["ln(3−Lp/Fp)",log(3-m),.07162],["Nr",n,-.543]);
  const fFit=fit(2.814,["Re",r,1.223-2.857*u**.71*v**(-.05)],["Fp/Dc",u,.8079*L],
    ["Pl/Dc",pl/D,.8932*L],["Lp/Fp",m,1.958],["Nr",n,.04674]);
  return {jFit,fFit};
}

// Film flow belongs to the bank, not to one strip. Pressure is evaluated
// after convergence at prescribed airflow. Only accepted condensing segments
// contribute, including condensate on tubes outside the local fit range.
export function finishFilm(cp,s,tubes){
  const active=tubes.filter(w=>w.film&&w.drop&&w.factor>0);
  if(!active.length) return;
  const waterFlow=tubes.reduce((sum,w)=>sum+w.waterFlow,0);
  if(!Number.isFinite(waterFlow)||waterFlow<0) throw new RangeError("表面凝結水流率異常。");
  if(!waterFlow){
    for(const w of active) w.drop=false;
    return;
  }
  const waterTemp=tubes.reduce((sum,w)=>sum+w.waterMoment,0)/waterFlow;
  const waterMu=cp.PropsSI("V","T",waterTemp+273.15,"Q",0,"Water");
  if(!(waterMu>0&&waterMu<1)) throw new RangeError("無法取得凝結水動力黏度。");
  const width=s.length/1000,gamma=waterFlow/(width*s.rows),filmRe=2*gamma/waterMu;
  const data={waterFlow,waterTemp,waterMu,width,gamma,filmRe};
  for(const w of active){
    const term=w.style==="wave"?["filmRe",filmRe,.0769]:["Pl/Pt+0.091",s.pl/s.pt+.091,-.999*log(filmRe)];
    w.fFit=fit(w.fFit.constant,...w.fFit.terms,term);
    w.f=w.fFit.value;
    if(!(w.f>0&&w.f<1)) throw new RangeError("濕面摩擦因子超出範圍，請核對排水負荷與片型。");
    w.filmData=data;
  }
  return data;
}

// Wang, Hsieh & Lin, J. Heat Transfer 119 (1997) 109–117,
// doi:10.1115/1.2824075, Table 1, Eqs. (24)–(28). These are SENSIBLE
// j and core f at fully wet conditions, not a latent heat enhancement or
// a prediction of the mass of water retained. Geometry in g is SI.
export function wetSurface(s,g){
  const heat=s.airHeat!=="power",drop=s.airDrop!=="power";
  if(s.wetModel==="dry") return {reason:"選用乾面對照，仍計除濕與濕鰭效率。"};
  if(!heat&&!drop) return {reason:"自訂 j、f 直接套用，未另加濕面修正。"};
  const style=s.styleFin??"plain",study=wetStudies[style];
  if(!study||s.pattern==="inline") return {reason:"濕面式僅適用已列出的錯列圓管，沿用乾面因子。"};
  if(style!=="plain"){
    const factors=enhanced(s,g);
    if(factors.reason) return factors;
    const j=factors.jFit.value,ha=j*g.fluxF*g.air.cp/g.pr**(2/3);
    const f=study.film?null:factors.fFit.value;
    if(!(j>0&&j<.2&&ha>0&&Number.isFinite(ha)&&(study.film||f>0&&f<1)))
      throw new RangeError("濕面熱傳或摩擦因子超出範圍，請檢查管陣與鰭片尺寸。");
    return {style,heat,drop,film:study.film,...factors,j,ha,f};
  }
  const {n,dc,p,reF:r,outer,apo,fluxF,air,pr}=g;
  // Screen both the measured pitch range and the original Fp/Dc
  // envelope. Flag diameter and thickness departures instead of silently
  // claiming the nearby 9.52 mm OD coil was tested in this paper.
  if(![2,4,6].includes(n)||s.pt!==25.4||s.pl!==22||s.fp<1.82||s.fp>3.20||
    p/dc<1.82/10.23-1e-10||p/dc>3.20/10.23+1e-10)
    return {reason:"管排數、管距或鰭片節距超出平板濕面式的幾何範圍，沿用原 j、f。"};
  if(!(r>300&&r<5500))
    return {reason:"局部 Re 不在濕面式 300～5500 之間，該管沿用原 j、f。"};
  const epsilon=outer/apo;
  const j=n===4?.29773*r**(-.364)*epsilon**(-.168):
    .4*r**(-.468+.04076*n)*epsilon**.159*n**(-1.261);
  const f=28.209*r**(-.5653)*n**(-.1026)*(p/dc)**(-1.3405)*epsilon**(-1.3343);
  const ha=j*fluxF*air.cp/pr**(2/3);
  if(!(j>0&&j<.2&&f>0&&f<1&&ha>0&&Number.isFinite(ha)))
    throw new RangeError("濕面熱傳或摩擦因子超出範圍，請檢查管陣與鰭片尺寸。");
  return {style,heat,drop,epsilon,j,f,ha};
}

// Site transition, NOT a fitted water hold-up law. Use the dry trial to
// avoid a discontinuous h change reversing the dew-point test. Only
// accepted condensing segments contribute this weight to tube averages.
export const wetBand=.5;
export function wetWeight(margin){
  const x=Math.min(1,Math.max(0,margin/wetBand));
  return {wetX:x,blend:x*x*(3-2*x)};
}

// Equivalent end-loss terms for the part using Eq. (25), whose f was
// reduced with Kc and Ke subtracted. Approximate high-Re entrance/exit
// curves (Heat Exchanger Theory, Design, and Analysis, Eqs. 5.33–34).
// The remaining area retains the dry inclusive f without extra K's.
export function wetLoss(g,dryF,sigma){
  const {factor,f,style}=g.wetAir;
  const ends=wetStudies[style].ends;
  const result={f:dryF+factor*(f-dryF),kc:0,ke:0};
  if(!factor||ends==="combined") return result;
  const kc=factor*.42*(1-sigma**2)**2,ke=factor*(1-sigma)**2;
  if(ends==="core") return {...result,kc,ke};
  // Wang's round-tube recommendation (Heat Exchanger Design II, p. 37)
  // is not direct proof of the 1999/2000 wet data reduction. Keep the
  // alternative coefficients separate from the rating, even for one row.
  if(ends==="assumedCombined") return {...result,alternative:{kc,ke}};
  throw new RangeError("濕面摩擦因子缺少進出口損失基準。");
}

export function wetSources(s,pressure,coverage,warnings){
  if(coverage.reason) warnings.add(coverage.reason);
  const style=s.styleFin??"plain",study=wetStudies[style];
  if(style==="plain"&&coverage.factor&&(Math.abs(s.od+2*s.th-10.23)>1e-8||s.th!==.13||
     Math.abs(s.air-27)>.5||s.rh<50||s.rh>90))
    warnings.add("濕面式外推。試件 Dc 10.23 mm、片厚 0.13 mm，進風 27 ± 0.5 °C、RH 50% 或 90%。");
  if(!pressure.local&&coverage.meanHa!=null){
    pressure.meanHa=coverage.meanHa;
    pressure.j=coverage.meanJ;
  }
  pressure.wet=coverage;
  if(!coverage.factor) return;
  const {sources}=pressure;
  if(s.airHeat!=="power") sources.heat+=" ／ 濕面 "+study.name;
  if(s.airDrop!=="power"&&(!study.film||coverage.filmData)){
    sources.loss+=" ／ 濕面 "+study.name;
    const assumed=study.ends==="assumedCombined";
    sources.basis={label:assumed?"合併式（濕面假設）":study.ends==="core"?"乾濕分區":"合併式",note:study.basis??filmBasis};
    if(assumed) warnings.add(filmBasis);
  }
}
