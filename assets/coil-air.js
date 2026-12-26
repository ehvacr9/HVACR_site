// j metadata follows Hp7.for AIRHT5 and the reference comments in
// Airhtc.for (EVAP-COND). The dry friction correlations are independent.
// See docs/coil-air-and-routing.md for conventions and bibliographic details.
export const fins={
  plain:{name:"平片",j:"PLAIN1",year:2000,geometry:"單排與多排分別計算，依 Fp、Pt、Pl、Dc、Dh 及排數",f:"Wang 等 (2000)",terms:"Pt/Pl、Fp/Dc、排數"},
  wave:{name:"波浪片",j:"WAVY1",year:1999,geometry:"波高 PD 1.08 mm、半波投影長 XF 4.58 mm",f:"Wang 等 (1997)",terms:"外表面積與裸管面積比、排數"},
  slit:{name:"切縫片",j:"SLIT2",year:2001,geometry:"縫寬 SS 2.2 mm、縫高 SH 0.99 mm。排數 > 2 且 Re ≤ 700 採低速式",f:"Kim & Jacobi (2000)",terms:"Fp/Dc、深徑比 Nr Pl/Dc"},
  louver:{name:"開窗片",j:"FLOUV1",year:1999,geometry:"窗高 SLH 1.4 mm、節距 SLP 2.4 mm。分界 Re = 1000",f:"Wang 等 (1999)",terms:"窗高節距比、面積比、水力直徑及排數，分單排與多排"}
};
export function airSources(s){
  const fin=fins[s.styleFin??"plain"];
  if(!fin) throw new RangeError("不支援此鰭片形狀。");
  const heat=s.airHeat==="power"?"自訂 j 冪律":"EVAP-COND AIRHT5 / "+fin.j+" · Wang 等 ("+fin.year+")";
  const loss=s.airDrop==="power"?"自訂 f 冪律":fin.f+" · "+fin.name;
  return {fin,heat,loss};
}

// f is the compact-heat-exchanger surface factor multiplying Ao / Amin.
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
  const vi=1/air.rho,vo=cp.HAPropsSI("Vha","P",air.pressure,"T",airOut+273.15,"W",wo);
  const vm=(vi+vo)/2,qAir=fluxF**2*vi/2,kc=s.kc??0,ke=s.ke??0;
  if(!(vo>0&&vo<1e30&&Number.isFinite(kc)&&kc>=0&&Number.isFinite(ke)&&ke>=0))
    throw new RangeError("請檢查出風比容及進出口局部損失係數。");
  const entryLoss=qAir*(1-sigmaAir**2+kc);
  const accelLoss=2*qAir*(vo/vi-1);
  const coreLoss=qAir*f*outer/minArea*vm/vi;
  const exitLoss=-qAir*(1-sigmaAir**2-ke)*vo/vi;
  const dpAir=entryLoss+accelLoss+coreLoss+exitLoss;
  if(!(dpAir>0&&dpAir<.1*air.pressure))
    throw new RangeError("空氣側壓降超出正值且低於進口絕壓 10% 的適用範圍，請核對流量與阻力係數。");
  const sources=airSources(s);
  return {minArea,gap,sigmaAir,fluxF,reF,dhF,tubeArea,areaRatio,factor,f,vi,vo,vm,qAir,kc,ke,
    entryLoss,accelLoss,coreLoss,exitLoss,dpAir,sources};
}
