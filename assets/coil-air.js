import {wetLoss} from "./coil-wet.js?v=3";
import {studies} from "./coil-sources.js?v=5";
import {finDimensions} from "./coil-correlations.js?v=11";
import {surfaceFactor,surfaceFit} from "./coil-transition.js?v=2";

const transition="本站依管排數、管距、管徑與鰭片淨間距分別調整 j、f 過渡帶";

// Dry surface heat transfer and friction are selected independently.
function finOptions(s){
  const {pd,xf,lh,lp,ss,sh}=finDimensions(s);
  return {
    plain:{name:"平板型鰭片",j:"plain",geometry:"單排與多排分別計算，依 Fp、Pt、Pl、Dc、Dh 及排數",f:"plain",terms:"Pt/Pl、Fp/Dc、排數"},
    wave:{name:"波浪型鰭片",j:"wave",profileLabel:"波高 Pd × 半波投影長 Xf",profileSize:`${pd} × ${xf}`,geometry:`錯列人字波紋，波高 Pd ${pd} mm、半波投影長 Xf ${xf} mm。原式 (31)、(35) 以 Re = 1000 分段，${transition}`,f:"wave",terms:`淨間距 Fs、波紋角 θ、管距及排數。原式 (38)、(43) 以 Re = 1000 分段，${transition}`},
    slit:{name:"裂口型鰭片",j:"slitJ",profileLabel:"縫寬 SS × 縫高 SH",profileSize:`${ss} × ${sh}`,geometry:`縫寬 SS ${ss} mm、縫高 SH ${sh} mm。1～2 排採一般式，3～6 排在 Re 700 附近自適應過渡`,f:"slitF",terms:"Fp/Dc、深徑比 Nr Pl/Dc"},
    louver:{name:"百葉窗型鰭片",j:"louver",profileLabel:"窗高 Lh × 窗距 Lp",profileSize:`${lh} × ${lp}`,geometry:`窗高 SLH ${lh} mm、節距 SLP ${lp} mm。Re 1000 附近自適應過渡`,f:"louver",terms:"窗高節距比、面積比、水力直徑及排數，分單排與多排"}
  };
}
export const fins=finOptions(),studyFins=finOptions({finProfile:"study"});
// Match the data reduction of the actual correlation, not just the fin shape.
// Wang, Recent Progress on Airside Performance..., Table 6, note 1 (round
// tubes): plain Eq. 24 and louver Eqs. 78, 83. Kim & Jacobi CR-26, App. A,
// p. 109: the dry slit reduction subtracts only the density-change term.
const frictionBases={
  plain:{label:"合併式",note:"平板型圓管式的 f 已含進出口損失，見 Wang 綜述表 6 註 1。"},
  louver:{label:"合併式",note:"百葉窗型圓管式的 f 已含進出口損失，見 Wang 綜述表 6 註 1。扁管資料須另核對。"},
  slitF:{label:"合併式",note:"Kim 與 Jacobi 報告附錄 A 反算 f 時只扣除密度變化項，進出口損失已包含在 f 內。"},
  wave:{label:"合併式",note:`Wang 等（2002）表 2 註 2 明列 f 已含進出口損失。適用於錯列圓管、人字波紋乾面，波紋角依所選波高及半波投影長計算。式 (38)、(43) 不另加 Kc、Ke，${transition}。`},
  combined:{label:"合併式",note:"自訂 f 已含進出口損失，只另計密度變化的影響。"},
  core:{label:"分列式",separate:true,note:"自訂 f 僅含芯體摩擦。依同一試驗基準另計進口收縮與出口擴張損失。"}
};
export function airSources(s,trace,local=false){
  const fin=(s.finProfile==="study"?studyFins:fins)[s.styleFin??"plain"];
  if(!fin) throw new RangeError("不支援此鰭片形狀。");
  const heat=s.airHeat==="power"?"自訂 j 冪律":fin.name+" · "+studies[fin.j].name+
    (trace?.band?(local?" · 局部":" · 進風基準")+trace.method:"");
  const loss=s.airDrop==="power"?"自訂 f 冪律":fin.name+" · "+studies[fin.f].name;
  const key=s.airDrop==="power"?(s.lossBasis==="core"?"core":"combined"):fin.f;
  const basis=frictionBases[key];
  if(!basis) throw new RangeError("未定義此摩擦因子的進出口損失基準。");
  return {fin,heat,loss,basis};
}

// f is the compact-heat-exchanger surface factor multiplying Ao / Ac.
// It is NOT the pipe Darcy friction factor. Retain each unrounded exponent.
export function frictionFactor(s,g,reF,dhF,areaRatio){
  const {n,p,t,dc,a,b}=g;
  const {pd,xf,lh,lp}=finDimensions(s);
  const r=Math.log(reF),u=p/dc,v=b/a,h=lh/lp;
  function product(constant,...terms){
    return {constant,terms,f:terms.reduce((x,[,base,power])=>x*base**power,constant)};
  }
  if(s.airDrop==="power") return product(s.fC,["Re",reF,s.fM]);
  switch(s.styleFin??"plain"){
    case "plain":
      return product(.0267,["Re",reF,-.764+.739*a/b+.177*u-.00758/n],
        ["Pt/Pl",a/b,-15.689+64.021/r],["Fp/Dc",u,1.696-15.695/r]);
    case "wave":{
      // Wang, Hwang & Lin (2002), IJR 25, 678–679, Eqs. (38)–(47).
      // Fs is the clear fin spacing. Dh = 4 Ac L / Ao with L = Nr Pl.
      const fs=p-t,k=pd/xf;
      const result=surfaceFactor("wave",reF,2,{n,a,b,dc,dh:dhF,fs,k},R=>{
        const r=Math.log(R);
        const f1=-.574-.137*(r-5.26)**.245*(a/dc)**(-.765)*(dc/dhF)**(-.243)
          *(fs/dhF)**(-.474)*k**(-.217)*n**.035;
        return surfaceFit(38,2+f1+.245*r*(f1+.574)/(r-5.26),4.37,
          ["reF",R,f1],["fs/dhF",fs/dhF,-3.05*k],["Pl/Pt",v,-.192*n],
          ["Dc/dhF",dc/dhF,.2054],["Nr",n,-.646*k]);
      },R=>{
        const r=Math.log(R);
        const f1=-.141*(fs/b)**.0512*k**(-.472)*v**.35*(a/dhF)**(.449*k)*n**(-.049+.237*k);
        const f2=-.562*r**(-.0923)*n**.013;
        // Eq. (46) uses Pt/Dc, not Pl/Pt as in some secondary transcriptions.
        const f3=.302*R**.03*(a/dc)**.026;
        const slope=2+f1-.0923*f2*Math.log(k)/r+.03*f3*Math.log(fs/b);
        return surfaceFit(43,slope,.228,
          ["reF",R,f1],["tanTheta",k,f2],["fs/Pl",fs/b,f3],["Pl/Dc",b/dc,-.306+3.63*k],
          ["Dc/dhF",dc/dhF,.383],["Pl/Pt",v,-.247]);
      });
      return {...result,wave:true,fs,tanTheta:k,pd,xf,f:result.value};
    }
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

// Table 2 ranges for the 61-sample fit. Outside the envelope report the
// extrapolation; never silently fall back to a different loss definition.
function waveRange(g,s){
  const {xf,pd}=finDimensions(s);
  const checks=[
    ["Dc",g.dc*1000,7.66,16.85],["Pt",g.a*1000,21,38.1],["Pl",g.b*1000,12.7,33],
    ["Fp",g.p*1000,1.21,6.43],["Nr",g.n,1,6],["Xf",xf,3.175,8.25],
    ["θ",Math.atan(pd/xf)*180/Math.PI,5.3,18.5]
  ];
  return checks.filter(([,x,min,max])=>x<min-1e-10||x>max+1e-10)
    .map(([key,,min,max])=>key+" "+min+"–"+max+(key==="Nr"?"":key==="θ"?"°":" mm"));
}

// Kays & London, Compact Heat Exchangers, gas-side pressure loss.
// CoolProp Vha uses kg of humid air (consistent with G), not kg dry air.
// Use inlet static pressure at both ends for this low-Mach rating estimate.
function checkDrop(dp,pressure){
  if(!(dp>0&&dp<.1*pressure))
    throw new RangeError("空氣側壓降超出正值且低於進口絕壓 10% 的適用範圍，請核對流量與阻力係數。");
}
// Sensitivity only. No part of this alternative enters the reported ΔP,
// path costs, heat balance, or refrigerant iteration.
function endComparison(dpAir,inletExtra,outletExtra){
  const endExtra=inletExtra+outletExtra;
  return {inletExtra,outletExtra,endExtra,comparisonDrop:dpAir+endExtra};
}

export function airPressure(cp,s,g,airOut,wo,strip=null){
  const {face,d,air,outer,total,gap,minArea,dhF,fluxF,reF}=g;
  const sigmaAir=minArea/face,tubeArea=Math.PI*d*total,areaRatio=outer/tubeArea;
  const factor=frictionFactor(s,g,reF,dhF,areaRatio);
  const correction=g.wetAir?.drop?wetLoss(g,factor.f,sigmaAir):null;
  const f=correction?.f??factor.f;
  if(!(reF>=300&&reF<=8000&&f>0&&f<1)) throw new RangeError("最窄流道的 Re 或摩擦因子超出工具範圍，請檢查風量、管距及鰭片幾何。");
  const sources=airSources(s,g.colburnTrace,!!strip);
  const automatic=[s.airHeat!=="power"?"j":"",s.airDrop!=="power"?"f":""].filter(Boolean).join("、");
  const outside=s.styleFin==="wave"&&automatic?waveRange(g,s):[];
  const rangeWarning=outside.length?"波浪型 "+automatic+" 超出 Wang 等（2002）表 2 範圍（"+outside.join("、")+"），屬外推估算。":"";
  const warning=[rangeWarning,g.colburnTrace.band?.warning&&sources.fin.name+" j "+g.colburnTrace.band.warning,
    factor.band?.warning&&"波浪型 f "+factor.band.warning].filter(Boolean).join(" ");
  // Never apply stale manual coefficients to an inclusive factor, including
  // worker jobs that did not pass through the form's disabled controls.
  const kc=correction?.kc??(sources.basis.separate?s.kc:0);
  const ke=correction?.ke??(sources.basis.separate?s.ke:0);
  const vo=cp.HAPropsSI("Vha","P",air.pressure,"T",airOut+273.15,"W",wo);
  if(!(vo>0&&vo<1e30&&Number.isFinite(kc)&&kc>=0&&Number.isFinite(ke)&&ke>=0))
    throw new RangeError("請檢查出風比容及進出口局部損失係數。");
  // Wang, Thermal Design of Heat Exchangers, pp. 109–111. Setting Kc and
  // Ke to zero leaves the reversible area change and acceleration intact.
  let rho1=air.rho;
  if(strip){
    const vi=cp.HAPropsSI("Vha","P",air.pressure,"T",strip.airIn+273.15,"W",strip.wIn);
    if(!(vi>0&&vi<1e30)) throw new RangeError("請檢查管前濕空氣比容。");
    rho1=1/vi;
  }
  const rho2=1/vo,rhoM=(rho1+rho2)/2;
  const scale=fluxF**2/2;
  // Use the actual bank depth for the correlation, but only one row of
  // wetted surface per strip. The local width cancels from Ao / Ac.
  const first=!strip||strip.row===1,last=!strip||strip.row===g.n;
  const entryLoss=first?scale*(1-sigmaAir**2+kc)/rho1:0;
  const coreLoss=scale*f*outer/(rhoM*minArea)/(strip?g.n:1);
  const accelLoss=2*scale*(1/rho2-1/rho1);
  const exitLoss=last?-scale*(1-sigmaAir**2-ke)/rho2:0;
  const dpAir=entryLoss+coreLoss+accelLoss+exitLoss;
  let endCheck;
  if(correction?.alternative){
    const alt=correction.alternative;
    // Invert the combined pressure equation. For a strip, subtract only
    // its actual boundary terms, using Ao/N and the local Gc and densities.
    const densityTerm=strip?entryLoss+accelLoss+exitLoss:
      scale*(1+sigmaAir**2)*(1/rho2-1/rho1);
    const fBack=(dpAir-densityTerm)*rhoM/scale*minArea/outer*(strip?g.n:1);
    endCheck={...endComparison(dpAir,first?scale*alt.kc/rho1:0,last?scale*alt.ke/rho2:0),fBack};
  }
  // A single outlet row can recover static pressure.
  if(!strip) checkDrop(dpAir,air.pressure);
  return {minArea,gap,sigmaAir,fluxF,reF,dhF,tubeArea,areaRatio,factor,f,rho1,rho2,rhoM,kc,ke,
    entryLoss,accelLoss,coreLoss,exitLoss,dpAir,sources,warning,endCheck};
}

// Prescribed velocity profile, not a plenum pressure/flow balance.
// Each row carries 100% of the dry air. With a common inlet state, its
// dry mass shares are also inlet volume shares. Sum Q_i Δp_i / Q over
// all rows; never apply a mean f to the square of the mean velocity.
export function distributedAirPressure(cp,s,bank,cells,tubes){
  const totals={entryLoss:0,coreLoss:0,accelLoss:0,exitLoss:0};
  const byRow=Array.from({length:s.rows},()=>({...totals,dpAir:0}));
  const warnings=new Set();
  const sources=airSources(s);
  let j=0,f=0,blended=0,kc=0,ke=0;
  let hasComparison=false,inletExtra=0,outletExtra=0;
  for(const [i,t] of tubes.entries()){
    const g=t.detail.g,cell=cells[i];
    // g contains the local film and Gc but its outer and total refer to
    // ONE tube. Both areas in the bank correlation must use the same basis.
    let loss;
    try{
      loss=airPressure(cp,s,{...g,outer:bank.outer,total:bank.total},t.airOut,t.wOut,t);
    }catch(error){
      if(!(error instanceof RangeError)) throw error;
      throw new RangeError("第 "+t.row+" 排第 "+t.slot+" 支（管號 "+t.tubeId+"）"+error.message);
    }
    if(loss.endCheck){
      hasComparison=true;
      inletExtra+=cell.amr*loss.endCheck.inletExtra;
      outletExtra+=cell.amr*loss.endCheck.outletExtra;
    }
    if(loss.warning) warnings.add(loss.warning);
    if(loss.factor.blend) blended++;
    const row=byRow[t.row-1];
    for(const key in totals) row[key]+=cell.amr*loss[key];
    row.dpAir+=cell.amr*loss.dpAir;
    j+=g.wetAir?.meanJ??g.j;
    if(t.row===1) kc+=cell.amr*loss.kc;
    if(t.row===s.rows) ke+=cell.amr*loss.ke;
    f+=loss.f;
    t.airLoss={...loss,velocity:bank.velocity*cell.ratio,weight:cell.amr,
      weightedDrop:loss.dpAir*cell.amr,pathDrop:loss.dpAir};
  }
  // Reverse the same conservative overlap matrix used for enthalpy mixing.
  // This gives the downstream pressure cost of air entering each height.
  for(let i=tubes.length-1;i>=s.across;i--){
    for(const [id,massShare] of cells[i].feeds){
      const upstream=tubes[id-1].airLoss;
      upstream.pathDrop+=tubes[i].airLoss.pathDrop*(massShare/upstream.weight);
    }
  }
  for(const row of byRow) for(const key in totals) totals[key]+=row[key];
  const dpAir=totals.entryLoss+totals.coreLoss+totals.accelLoss+totals.exitLoss;
  checkDrop(dpAir,bank.air.pressure);
  const paths=tubes.slice(0,s.across).map(t=>t.airLoss.pathDrop);
  const minPath=Math.min(...paths),maxPath=Math.max(...paths);
  if(!(minPath>0&&maxPath<.1*bank.air.pressure))
    throw new RangeError("部分高度的沿程壓降超出適用範圍，請檢查量測風速及阻力係數。");
  const {minArea,gap,sigmaAir,dhF}=tubes[0].airLoss;
  sources.heat+=" · 逐管關聯式";
  sources.loss+=" · 逐管關聯式"+(blended?" · "+blended+" / "+tubes.length+" 管採平滑過渡":"");
  const endCheck=hasComparison?endComparison(dpAir,inletExtra,outletExtra):undefined;
  return {...totals,dpAir,endCheck,byRow,minPath,maxPath,local:true,minArea,gap,sigmaAir,dhF,kc,ke,sources,
    j:j/tubes.length,f:f/tubes.length,warning:[...warnings].join(" ")};
}
