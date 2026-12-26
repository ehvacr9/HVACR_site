// Wang, Hsieh & Lin, J. Heat Transfer 119 (1997) 109–117,
// doi:10.1115/1.2824075, Table 1, Eqs. (24)–(28). These are SENSIBLE
// j and core f at fully wet conditions, not a latent heat enhancement or
// a prediction of the mass of water retained. Geometry in g is SI.
export const wetStudy="Wang、Hsieh、Lin (1997)";
export function wetSurface(s,g){
  const heat=s.airHeat!=="power",drop=s.airDrop!=="power";
  if(s.wetModel==="dry") return {reason:"選用乾面對照，仍計除濕與濕鰭效率。"};
  if(!heat&&!drop) return {reason:"自訂 j、f 直接套用，未另加濕面修正。"};
  if((s.styleFin??"plain")!=="plain")
    return {reason:"濕面式僅適用平板型鰭片，此片型沿用原 j、f。"};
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
  return {heat,drop,epsilon,j,f,ha};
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
  const {factor,f}=g.wetAir;
  return {f:dryF+factor*(f-dryF),kc:factor*.42*(1-sigma**2)**2,ke:factor*(1-sigma)**2};
}

export function wetSources(s,pressure,coverage,warnings){
  if(coverage.reason) warnings.add(coverage.reason);
  if(coverage.factor&&(Math.abs(s.od+2*s.th-10.23)>1e-8||s.th!==.13||
     Math.abs(s.air-27)>.5||s.rh<50||s.rh>90))
    warnings.add("濕面式外推。試件 Dc 10.23 mm、片厚 0.13 mm，進風 27 ± 0.5 °C、RH 50% 或 90%。");
  if(!pressure.local&&coverage.meanHa!=null){
    pressure.meanHa=coverage.meanHa;
    pressure.j=coverage.meanJ;
  }
  pressure.wet=coverage;
  if(!coverage.factor) return;
  const {sources}=pressure;
  if(s.airHeat!=="power") sources.heat+=" ／ 濕面 "+wetStudy;
  if(s.airDrop!=="power"){
    sources.loss+=" ／ 濕面 "+wetStudy;
    sources.basis={label:"乾濕分區",note:"乾面 f 已含進出口損失。濕面 f 依式 (25) 分列，僅濕面權重部分另估 Kc、Ke。"};
  }
}
