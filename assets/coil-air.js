import {studies} from "./coil-sources.js?v=2";

// Dry surface heat transfer and friction are selected independently.
export const fins={
  plain:{name:"平板型鰭片",j:"plain",geometry:"單排與多排分別計算，依 Fp、Pt、Pl、Dc、Dh 及排數",f:"plain",terms:"Pt/Pl、Fp/Dc、排數"},
  wave:{name:"波浪型鰭片",j:"waveJ",geometry:"波高 PD 1.08 mm、半波投影長 XF 4.58 mm",f:"waveF",terms:"外表面積與裸管面積比、排數"},
  slit:{name:"裂口型鰭片",j:"slitJ",geometry:"縫寬 SS 2.2 mm、縫高 SH 0.99 mm。排數 > 2 且 Re ≤ 700 採低速式",f:"slitF",terms:"Fp/Dc、深徑比 Nr Pl/Dc"},
  louver:{name:"百葉窗型鰭片",j:"louver",geometry:"窗高 SLH 1.4 mm、節距 SLP 2.4 mm。分界 Re = 1000",f:"louver",terms:"窗高節距比、面積比、水力直徑及排數，分單排與多排"}
};
// Match the data reduction of the actual correlation, not just the fin shape.
// Wang, Recent Progress on Airside Performance..., Table 6, note 1 (round
// tubes): plain Eq. 24 and louver Eqs. 78, 83. Kim & Jacobi CR-26, App. A,
// p. 109: the dry slit reduction subtracts only the density-change term.
const frictionBases={
  plain:{label:"合併式",note:"平板型圓管式的 f 已含進出口損失，見 Wang 綜述表 6 註 1。"},
  louver:{label:"合併式",note:"百葉窗型圓管式的 f 已含進出口損失，見 Wang 綜述表 6 註 1。扁管資料須另核對。"},
  slitF:{label:"合併式",note:"Kim 與 Jacobi 報告附錄 A 反算 f 時只扣除密度變化項，進出口損失已包含在 f 內。"},
  waveF:{label:"合併式（暫採）",provisional:true,note:"1997 年波浪型原式的進出口扣除方式尚未核實。表 6 列的是後續關聯式，本站依 Wang 綜述第 2 節的圓管建議暫用合併式。"},
  combined:{label:"合併式",note:"自訂 f 已含進出口損失，只另計密度變化的影響。"},
  core:{label:"分列式",separate:true,note:"自訂 f 僅含芯體摩擦。依同一試驗基準另計進口收縮與出口擴張損失。"}
};
export function airSources(s){
  const fin=fins[s.styleFin??"plain"];
  if(!fin) throw new RangeError("不支援此鰭片形狀。");
  const heat=s.airHeat==="power"?"自訂 j 冪律":fin.name+" · "+studies[fin.j].name;
  const loss=s.airDrop==="power"?"自訂 f 冪律":fin.name+" · "+studies[fin.f].name;
  const key=s.airDrop==="power"?(s.lossBasis==="core"?"core":"combined"):fin.f;
  const basis=frictionBases[key];
  if(!basis) throw new RangeError("未定義此摩擦因子的進出口損失基準。");
  return {fin,heat,loss,basis};
}

// f is the compact-heat-exchanger surface factor multiplying Ao / Ac.
// It is NOT the pipe Darcy friction factor. Retain each unrounded exponent.
export function frictionFactor(s,g,reF,dhF,areaRatio){
  const {n,p,dc,a,b}=g;
  const r=Math.log(reF),u=p/dc,v=b/a,h=1.4/2.4;
  function product(constant,...terms){
    return {constant,terms,f:terms.reduce((x,[,base,power])=>x*base**power,constant)};
  }
  if(s.airDrop==="power") return product(s.fC,["Re",reF,s.fM]);
  switch(s.styleFin??"plain"){
    case "plain":
      return product(.0267,["Re",reF,-.764+.739*a/b+.177*u-.00758/n],
        ["Pt/Pl",a/b,-15.689+64.021/r],["Fp/Dc",u,1.696-15.695/r]);
    case "wave":
      return product(16.67,["ln(Re)",r,-2.64],["Ao/At",areaRatio,-.096],["Nr",n,.098]);
    case "slit":
      return product(1.024,["Re",reF,-.5123],["Fp/Dc",u,-.7315],["Nr Pl/Dc",n*b/dc,.1666]);
    case "louver":
      if(n===1) return product(.00317,
        ["Re",reF,.1691+4.4118*(p/b)**(-.3)*h**(-2)*Math.log(v)*(p/a)**3],
        ["Fp/Pl",p/b,-2.6642-14.3809/r],["Dh,f/Dc",dhF/dc,-.6816*Math.log(p/b)],
        ["SLH/SLP",h,6.4668*(p/a)**1.7*Math.log(areaRatio)],["ln(Ao/At)",Math.log(areaRatio),-6.0483]);
      return product(.06393,
        ["Re",reF,.1395-.0101*(p/b)**.58*h**(-2)*Math.log(areaRatio)*v**1.9],
        ["Fp/Dc",u,-6.4367/r],["Dh,f/Dc",dhF/dc,.07191*r],
        ["SLH/SLP",h,-2.0585*(p/a)**1.67*r],["Nr",n,.1036*Math.log(v)],["ln(Re)−4",r-4,-1.093]);
    default: throw new RangeError("不支援此鰭片形狀。");
  }
}

// Kays & London, Compact Heat Exchangers, gas-side pressure loss.
// CoolProp Vha uses kg of humid air (consistent with G), not kg dry air.
// Use inlet static pressure at both ends for this low-Mach rating estimate.
export function airPressure(cp,s,g,airOut,wo){
  const {face,d,dc,a,b,n,p,t,diagonal,air,outer,total}=g;
  const gap=n>1?Math.min(a-dc,2*(diagonal-dc)):a-dc;
  const minArea=face*(1-t/p)*gap/a;
  const sigmaAir=minArea/face,fluxF=air.rho*s.flow/3600/minArea,reF=fluxF*dc/air.mu;
  const tubeArea=Math.PI*d*total,areaRatio=outer/tubeArea,dhF=4*minArea*n*b/outer;
  const factor=frictionFactor(s,g,reF,dhF,areaRatio);
  const {f}=factor;
  if(!(reF>=300&&reF<=8000&&f>0&&f<1)) throw new RangeError("最窄流道的 Re 或摩擦因子超出工具範圍，請檢查風量、管距及鰭片幾何。");
  const sources=airSources(s);
  // Never apply stale manual coefficients to an inclusive factor, including
  // worker jobs that did not pass through the form's disabled controls.
  const kc=sources.basis.separate?s.kc:0,ke=sources.basis.separate?s.ke:0;
  const vo=cp.HAPropsSI("Vha","P",air.pressure,"T",airOut+273.15,"W",wo);
  if(!(vo>0&&vo<1e30&&Number.isFinite(kc)&&kc>=0&&Number.isFinite(ke)&&ke>=0))
    throw new RangeError("請檢查出風比容及進出口局部損失係數。");
  // Wang, Thermal Design of Heat Exchangers, pp. 109–111. Setting Kc and
  // Ke to zero leaves the reversible area change and acceleration intact.
  const rho1=air.rho,rho2=1/vo,rhoM=(rho1+rho2)/2;
  const scale=fluxF**2/2;
  const entryLoss=scale*(1-sigmaAir**2+kc)/rho1;
  const coreLoss=scale*f*outer/(rhoM*minArea);
  const accelLoss=2*scale*(1/rho2-1/rho1);
  const exitLoss=-scale*(1-sigmaAir**2-ke)/rho2;
  const dpAir=entryLoss+coreLoss+accelLoss+exitLoss;
  if(!(dpAir>0&&dpAir<.1*air.pressure))
    throw new RangeError("空氣側壓降超出正值且低於進口絕壓 10% 的適用範圍，請核對流量與阻力係數。");
  return {minArea,gap,sigmaAir,fluxF,reF,dhF,tubeArea,areaRatio,factor,f,rho1,rho2,rhoM,kc,ke,
    entryLoss,accelLoss,coreLoss,exitLoss,dpAir,sources};
}
