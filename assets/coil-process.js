import {wetBand,wetStudies,filmBasis} from "./coil-wet.js?v=3";
import {math} from "./coil-math.js?v=22";
// Pure presentation: bindings resolve to the worker's unrounded values.
const number=v=>typeof v==="number" ? (Number.isFinite(v)?String(+v.toPrecision(7)):"無有限值") : v??"—";
const escape=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const value=v=>`<span title="${escape(v)}">${escape(number(v))}</span>`;
function line(symbol,label,formula,bindings,result,unit="–"){
  const theory=math(formula,null,true), substitution=math(formula,bindings,true);
  const term=(name,content)=>`<span class="calc-term" aria-label="${name}"><span class="calc-equals">=</span><span class="calc-expression">${content}</span></span>`;
  return `<div class="calc-line"><strong>${label}</strong><div class="calc-equation">
    ${math(symbol)}${term("理論公式",theory)}
    ${theory===substitution?"":term("數值代入",substitution)}
    <b><span class="calc-equals">=</span>${value(result)} <small>${unit}</small></b></div></div>`;
}

// A single indivisible fraction can still exceed a phone's width.
// Measure at natural size and fit only those fragments, without clipping.
function fitMath(container){
  if(!container.clientWidth) return;
  const targets=[...container.querySelectorAll(".calc-equation > math")];
  const widths=targets.map(target=>target.getBoundingClientRect().width+8);
  targets.forEach((target,i)=>target.parentElement.style.setProperty("--indent",widths[i]+"px"));
  const parts=[...container.querySelectorAll(".calc-expression math")];
  for(const part of parts) part.style.zoom="";
  const scales=parts.map(part=>part.parentElement.clientWidth/part.getBoundingClientRect().width);
  parts.forEach((part,i)=>{if(scales[i]<1) part.style.zoom=String(scales[i]*.99);});
}
const layout=new ResizeObserver(entries=>{
  for(const {target,contentRect} of entries){
    if(target.dataset.formulaWidth===String(contentRect.width)) continue;
    target.dataset.formulaWidth=String(contentRect.width);
    fitMath(target);
  }
});
function block(title,source,body){
  return `<section class="calc-block"><h3>${title}</h3>
    <div class="calc-body">${body}</div><footer class="calc-source">依據　${source}</footer></section>`;
}
function table(head,rows,cell=value){
  return `<div class="calc-scroll"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${cell(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const filmUnit="W/(m²·K)";
function flowLine(s){
  const f=s.flowInput;
  if(!f) return "";
  const b={mass:f.mass,refDensity:f.rho,refVolume:f.volume};
  const prefix=f.initial?"反求初值 · ":"";
  return f.basis==="volume"?
    line("mass",prefix+"冷媒質量流率","refDensity × refVolume / 3600",b,f.mass,"kg/s"):
    line("refVolume",prefix+"冷媒體積流率","3600 × mass / refDensity",b,f.volume,"m³/h");
}
function overview(r,s){
  const {g,trace:t}=r;
  const b={...s,...g,...t,...r,zDry:g.z,hinL:t.saturatedIn.liquid,hinV:t.saturatedIn.vapor,mu:g.air.mu,k:g.air.k,cp:g.air.cp,rho:g.air.rho};
  const row=(symbol,name,formula,v,u)=>line(symbol,name,formula,b,v,u);
  return block("01　管排幾何與有效面積","錯列管束 · 依管徑、管距、鰭片投影面積及迎風淨截面計算。",
    `<div class="calc-legend">${[["rows","管排數"],["across","每排管數"],["paths","迴路數"],["d","管外徑"],["i","管內徑"],["a","段距"],["b","列距"],["p","鰭片節距"],["t","鰭片厚度"],["l","單管有效長"]].map(([key,name])=>`<span>${math(key)} ${name}</span>`).join("")}<small>長度單位 m</small></div>`+
    row("count","總管數","rows × across",g.count,"支")+
    row("tubes","每迴路串聯管數","count / paths",t.tubes,"支")+
    row("turns","每迴路回彎數","tubes − 1",t.turns,"個")+
    row("dc","領口外徑","d + 2 × t",g.dc,"m")+
    row("face","迎風面積","l × a × across",g.face,"m²")+
    row("open","迎風淨截面積","face × (1 − t/p) × (a − dc)/a",g.open,"m²")+
    row("fins","鰭片面積","(2 × l)/p × count × (a × b − π × d²/4)",g.fins,"m²")+
    row("apo","裸管外面積","π × d × l × count × (1 − t/p)",g.apo,"m²")+
    row("outer","氣側總面積","fins + apo",g.outer,"m²")+
    row("inner","管內總面積","π × i × l × count",g.inner,"m²")+
    (g.colburnTrace.wave?"":row("height","水力計算高度",g.n===5?"(across + 0.25) × a":"(across − 0.25) × a",g.height,"m")+
    row("ac","水力截面","l × (1 − t/p) × (height − across × d)",g.ac,"m²")+
    row("dh","水力直徑","(4 × ac × n × b) / (outer + 2 × l/p × n × b × (height − across × a))",g.dh,"m")))+
  block("02　進出口狀態與物性基準","CoolProp · HAPropsSI / PropsSI · 濕空氣與冷媒入口基準",
    `<p>${escape(s.fluid)} · ${r.basis}。冷媒焓以 J/kg 表示，空氣焓以 J/kg 乾空氣表示。壓力為絕壓。</p>`+
    table(["位置","溫度 °C","壓力 Pa","比焓 J/kg","密度 kg/m³","速度 m/s"],[
      ["冷媒入口",r.tin,r.pin,r.hin,t.rhoIn,r.speedIn],["冷媒出口",r.tout,r.pout,r.h,t.rhoOut,r.speedOut]])+
    table(["空氣側","乾球 °C","RH %","比焓 J/kg","含濕量 kg/kg","比容 m³/kg"],[
      ["入口",s.air,s.rh,r.hAir,r.w,r.vol],["出口",r.airOut,r.rhOut,r.ho,r.wo,r.volOut]])+
    row("pin","入口壓力",s.mode==="pt"?"pressure × 1000":"P(T = sat + 273.15, Q = 1)",r.pin,"Pa")+
    row("hinL","入口飽和液焓","H(P=pin,Q=0)",t.saturatedIn.liquid,"J/kg")+
    row("hinV","入口飽和氣焓","H(P=pin,Q=1)",t.saturatedIn.vapor,"J/kg")+
    row("hin","入口比焓",s.mode==="evap"?"H(P=pin,Q=xin)":r.hin===t.saturatedIn.vapor?"hinV":"H(P=pin,T=tin + 273.15)",r.hin,"J/kg")+
    row("tout","出口溫度","T(P=pout,H=h) − 273.15",r.tout,"°C")+
    row("dry","乾空氣流率","flow / (3600 × vol)",r.dry,"kg/s")+
    flowLine(s)+row("G","冷媒質量通量","4 × mass / (π × i² × paths)",r.G,"kg/(m²·s)")+
    row("speedIn","入口流速","G / rhoIn",r.speedIn,"m/s")+row("speedOut","出口流速","G / rhoOut",r.speedOut,"m/s")+
    (s.faceSpeed!=null?row("flow","空氣進口風量","3600 × velocity × face",s.flow,"m³/h"):row("velocity","盤管面速","flow / (3600 × face)",g.velocity,"m/s")))+
  airBlock(r,s);
}

function factorLine(key,title,{constant,terms},result){
  return table(["變數","底數","指數"],terms.map(([name,base,power],i)=>
    [name,"B"+i+" = "+number(base),"E"+i+" = "+number(power)]),v=>math(v))+
    line(key,title,constant+" × "+terms.map((_,i)=>"B"+i+"^E"+i).join(" × "),
      Object.fromEntries(terms.flatMap(([,base,e],i)=>[["B"+i,base],["E"+i,e]])),result);
}

function waveInputs(factor,bindings){
  const inputs={...bindings,...factor};
  return "<p>人字波紋 · 波高與半波投影長以 mm 表示，水力直徑採名義外表面積。</p>"+
    line("fs","鰭片淨間距","p − t",inputs,factor.fs,"m")+
    line("tanTheta","波紋角正切","pd / xf",inputs,factor.tanTheta);
}

function waveHeat(j,bindings){
  const formulas=j.equation===31?[
    "0.0045 − 0.491 × reF^(−0.0316 − 0.0171 × ln(n × tanTheta)) × (b/a)^(−0.109 × ln(n × tanTheta)) × (dc/dhF)^(0.542 + 0.0471 × n) × (fs/dc)^0.984 × (fs/a)^(−0.349)",
    "−2.72 + 6.84 × tanTheta","2.66 × tanTheta"
  ]:[
    "−0.0545 − 0.0538 × tanTheta − 0.302 × n^(−0.24) × (fs/b)^(−1.3) × (b/a)^0.379 × (b/dhF)^(−1.35) × (tanTheta)^(−0.256)",
    "−1.29 × (b/a)^(1.77 − 9.43 × tanTheta) × (dc/dhF)^(0.229 − 1.43 × tanTheta) × n^(−0.166 − 1.08 × tanTheta) × (fs/a)^(−0.174 × ln(0.5 × n))"
  ];
  const inputs={...bindings,...j};
  return formulas.map((formula,i)=>line("E"+i,"熱傳式指數",formula,inputs,j.terms[i][2])).join("");
}

function waveReduction(factor,bindings){
  const inputs={...bindings,...factor};
  const low=factor.equation===38;
  // E indices mirror the terms in the solver's product, including the
  // constant exponent 0.2054 at E3 in (38). No re-evaluation here.
  const exponents=low?[
    [0,"−0.574 − 0.137 × (ln(reF) − 5.26)^0.245 × (a/dc)^(−0.765) × (dc/dhF)^(−0.243) × (fs/dhF)^(−0.474) × (tanTheta)^(−0.217) × n^0.035"],
    [1,"−3.05 × tanTheta"],[2,"−0.192 × n"],[4,"−0.646 × tanTheta"]
  ]:[
    [0,"−0.141 × (fs/b)^0.0512 × (tanTheta)^(−0.472) × (b/a)^0.35 × (a/dhF)^(0.449 × tanTheta) × n^(−0.049 + 0.237 × tanTheta)"],
    [1,"−0.562 × (ln(reF))^(−0.0923) × n^0.013"],
    [2,"0.302 × reF^0.03 × (a/dc)^0.026"],[3,"−0.306 + 3.63 × tanTheta"]
  ];
  return exponents.map(([i,formula])=>line("E"+i,"摩擦式指數",formula,inputs,factor.terms[i][2])).join("");
}

const slopeFormulas={
  slitLow:"1 + E0 − 0.0455 / 2 × √(reF) × ln((p − t) / dc) − 0.003 × reF × d / dc × ln(a / b)",
  slitHigh:"1 + E0 − √(n / reF) × ((5.5756 × ln(n / reF) + 24.2028) / 2 + 5.5756) × ln((p − t) / dc) + √(reF) × (0.0046 × (ln(reF) + 2) − 0.0433) / 2 × ln(n)",
  louverLow:"1 + E0 − 2.1059 × n^0.55 × ln(p / dc) / (ln(reF) − 3.2)^2",
  louverHigh:"1 + E0 − 0.40774 × n^0.7 × ln(p / b) / (ln(reF) − 4.4)^2 + 0.0814 × ln(b / a)",
  31:"1 + E0 + ln(reF) × (E0 − 0.0045) × (−0.0316 − 0.0171 × ln(n × tanTheta))",
  35:"1 + E0",
  38:"2 + E0 + 0.245 × ln(reF) × (E0 + 0.574) / (ln(reF) − 5.26)",
  43:"2 + E0 − 0.0923 × E1 × ln(tanTheta) / ln(reF) + 0.03 × E2 × ln(fs/b)"
};

// Adaptive fits use the two endpoint Re values. Only the original cubic
// evaluates both branches at the same inlet or local Re.
function airFactor(key,title,trace,result,bindings){
  if(!trace.band) return factorLine(key,title,trace,result);
  const powers=!trace.wave?()=>"":key==="j"?waveHeat:waveReduction;
  const {method,minSlope}=trace.band;
  const check=trace.wave?`<p>以 ${key==="j"?"Re · j":"Re² · f"} 檢查固定物性下的趨勢。原過渡帶最小對數斜率 ${number(minSlope)}（81 點），低於 0.01 時搜尋單調區間。</p>`:"";
  if(!trace.blend) return check+powers(trace,bindings)+factorLine(key,title,trace,result);
  const {lower,upper,z,weight,low,high,secant,yLow,yHigh,power}=trace.blend;
  const left=key+"Low",right=key+"High";
  const reKey=trace.wave?"reF":"re";
  const inputs={...bindings,fs:trace.fs,tanTheta:trace.tanTheta,
    bandL:lower,bandH:upper,responseL:yLow,responseH:yHigh,slopeL:low.slope,slopeH:high.slope,secant,
    blendZ:z,blendW:weight,[left]:low.value,[right]:high.value};
  const branch=(name,label,fit,side)=>{
    const reF=fit.terms[0][1];
    const at={...inputs,[reKey]:reF,...Object.fromEntries(fit.terms.map((term,i)=>["E"+i,term[2]]))};
    const ref=trace.wave?"Wang 等（2002）式 ("+fit.equation+")":fit.equation.startsWith("slit")?"Wang 等（2001）":"Wang 等（1999）";
    return `<p>${label} · ${ref} · Re = ${number(reF)}</p>`+
      powers(fit,at)+factorLine(name,label,fit,fit.value)+
      (side?line("slope"+side,"端點對數斜率",slopeFormulas[fit.equation].replaceAll("reF",reKey),at,fit.slope):"");
  };
  if(method==="rational"){
    const exponent=power===2?"²":"";
    return check+`<p>本站自適應過渡 · Re ${lower}–${upper}。兩式分別代入下、上界，對數座標採單調有理二次插值（Durkan 等，2019，式 4）。</p>`+
      branch(left,"低 Re 式",low,"L")+branch(right,"高 Re 式",high,"H")+
      line("responseL","下界響應",`bandL${exponent} × ${left}`,inputs,yLow)+
      line("responseH","上界響應",`bandH${exponent} × ${right}`,inputs,yHigh)+
      line("secant","對數割線斜率","ln(responseH / responseL) / ln(bandH / bandL)",inputs,secant)+
      line("blendZ","過渡帶位置",`ln(${reKey} / bandL) / ln(bandH / bandL)`,inputs,z)+
      line("blendW","高 Re 式權重","(secant × blendZ² + slopeL × blendZ × (1 − blendZ)) / (secant + (slopeL + slopeH − 2 × secant) × blendZ × (1 − blendZ))",inputs,weight)+
      line(key,title,`(responseL × exp(blendW × ln(responseH / responseL))) / ${reKey}${exponent}`,inputs,result);
  }
  return check+`<p>本站三次過渡 · 兩式均代入本次 Re，其中一式延伸至原分段外。</p>`+
    branch(left,"低 Re 式",low)+branch(right,"高 Re 式",high)+
    line("blendZ","過渡帶位置",`(${reKey} − ${lower}) / (${upper} − ${lower})`,inputs,z)+
    line("blendW","高 Re 式權重","blendZ² × (3 − 2 × blendZ)",inputs,weight)+
    line(key,title,`(1 − blendW) × ${left} + blendW × ${right}`,inputs,result);
}

function waterBalance(r){
  return r.mixedWater?"<p>混風超出飽和線時，依乾空氣比焓回查飽和狀態。混風析水含管間與出口混合，忽略液水顯焓。</p>"+
    line("cond","總除濕量","surfaceWater + mixedWater",r,r.cond,"kg/s"):"";
}

function wetLines(g,loss){
  const wet=g.wetAir;
  if(!wet?.factor) return wet?.reason?"<p>"+escape(wet.reason)+"</p>":"";
  const study=wetStudies[wet.style],film=wet.filmData;
  const b={...g,...film,cp:g.air.cp,wetRatio:wet.epsilon,wetShare:wet.factor,wetJ:wet.j,wetH:wet.ha,
    wetF:wet.f,dryF:loss.factor.f,sigmaAir:loss.sigmaAir};
  const row=(symbol,label,formula,v,u)=>line(symbol,label,formula,b,v,u);
  return "<p>"+escape(study.name+" · "+study.title)+"濕面。顯熱因子不含潛熱，β 為各實算段修正權重按段長加權之和。</p>"+
    table(["濕段長度占比","修正權重 β"],[[wet.length,wet.factor]])+
    (wet.jFit?"":row("wetRatio","外表面積比","outer / apo",wet.epsilon))+
    (wet.heat?(wet.jFit?factorLine("wetJ","全濕顯熱因子",wet.jFit,wet.j):row("wetJ","全濕顯熱因子",g.n===4?"0.29773 × reF^(−0.364) × wetRatio^(−0.168)":
      "0.4 × reF^(−0.468 + 0.04076 × n) × wetRatio^0.159 × n^(−1.261)",wet.j))+
      row("wetH","全濕氣膜係數","wetJ × fluxF × cp / pr^(2/3)",wet.ha,filmUnit)+
      row("meanJ","平均熱傳因子","j + wetShare × (wetJ − j)",wet.meanJ)+
      row("meanHa","平均氣膜係數","ha + wetShare × (wetH − ha)",wet.meanHa,filmUnit):"")+
    (film?table(["全盤表面凝結 kg/s","管長 m","凝結加權表溫 °C","液水黏度 Pa·s"],[[film.waterFlow,film.width,film.waterTemp,film.waterMu]])+
      row("gamma","單排單位寬度凝結量","waterFlow / (width × n)",film.gamma,"kg/(m·s)")+
      row("filmRe","水膜雷諾數","2 × gamma / waterMu",film.filmRe):"")+
    (wet.drop?(wet.fFit?factorLine("wetF","全濕摩擦因子",wet.fFit,wet.f):row("wetF","全濕摩擦因子","28.209 × reF^(−0.5653) × n^(−0.1026) × (p/dc)^(−1.3405) × wetRatio^(−1.3343)",wet.f))+
      row("f","乾濕加權摩擦因子","dryF + wetShare × (wetF − dryF)",loss.f)+
      (wet.fFit?"<p>"+escape(study.basis??filmBasis)+"</p>":"<p>乾面 f 已含進出口損失，濕面式 (25) 的進出口係數另以高 Re 近似曲線估算。收縮僅計首排，回復僅計末排。</p>"+
      row("kc","加權進口收縮係數","wetShare × 0.42 × (1 − sigmaAir²)²",loss.kc)+
      row("ke","加權出口擴張係數","wetShare × (1 − sigmaAir)²",loss.ke)):"");
}

// The two additional end terms are a sensitivity check, never part of dpAir.
function endComparisonLines(loss,g,tube){
  const test=loss.endCheck;
  if(!test) return "";
  const values={...loss,...test,n:g?.n,outer:g?.outer,wetShare:g?.wetAir?.factor};
  const row=(key,title,expr)=>line(key,title,expr,values,test[key],"Pa");
  const text="<p>濕面進出口損失敏感度 · 主結果採圓管合併式。下列分列假設採高 Re 近似，僅供比較，不計入報告主值。</p>";
  const parts=loss.local?"<p>分別依首、末排各管的進風分率加權。</p>"+
    table(["進口增量 Pa","出口增量 Pa"],[[test.inletExtra,test.outletExtra]]):
    line("fBack",tube?"本排反算摩擦因子":"合併式反算摩擦因子",tube?
      "(dpAir − entryLoss − accelLoss − exitLoss) × 2 × rhoM × minArea × n / (fluxF² × outer)":
      "(2 × dpAir / fluxF² − (1 + sigmaAir²) × (1/rho2 − 1/rho1)) × rhoM × minArea / outer",values,test.fBack)+
    row("inletExtra","假設分列的進口增量",tube&&tube.row!==1?"0":
      "fluxF² / (2 × rho1) × wetShare × 0.42 × (1 − sigmaAir²)²")+
    row("outletExtra","假設分列的出口增量",tube&&tube.row!==g.n?"0":
      "fluxF² / (2 × rho2) × wetShare × (1 − sigmaAir)²");
  return text+parts+row("endExtra","分列假設增量","inletExtra + outletExtra")+
    row("comparisonDrop",tube?"分列假設本排壓降":"分列假設壓降","dpAir + endExtra");
}

function airSummary(loss){
  return block("空氣側 · 逐排等效壓降","Kays & London (1984) 式 (2-26a) · 本站依指定進風分布分排估算",
    "<p>各排按乾空氣流量分率加權，再沿深度累加。入口狀態一致，乾空氣分率等於入口風量分率。各管的熱傳與摩擦因子請見下方逐管推導。</p>"+
    table(["管排","收縮 Pa","摩擦 Pa","加速 Pa","回復 Pa","加權壓降 Pa"],
      loss.byRow.map((row,i)=>[i+1,row.entryLoss,row.coreLoss,row.accelLoss,row.exitLoss,row.dpAir]))+
    line("dpAir","風量加權等效壓降","entryLoss + coreLoss + accelLoss + exitLoss",loss,loss.dpAir,"Pa")+
    endComparisonLines(loss)+
    "<p>各管外表面積相同，面積平均值僅供比較。壓降採用各管的局部摩擦因子，未模擬風箱再分配或動態積水。</p>"+
    table(["平均 h "+filmUnit,"平均 j","平均 f","最低沿程壓降 Pa","最高沿程壓降 Pa"],
      [[loss.meanHa,loss.j,loss.f,loss.minPath,loss.maxPath]]));
}

function airBlock(r,s,tube){
  if(r.pressureAir.local&&!tube) return airSummary(r.pressureAir);
  const g=tube?.detail.g??r.bankAll??r.g,j=g.colburnTrace,loss=tube?.airLoss??r.pressureAir;
  const b={...s,...g,...loss,j:g.j,mu:g.air.mu,k:g.air.k,cp:g.air.cp,rho:g.air.rho,zDry:g.z};
  if(tube){
    const c=r.distribution?.cells[tube.tubeId-1];
    Object.assign(b,{outer:r.bankAll.outer,total:r.bankAll.total,tubeOuter:g.outer,
      airWeight:loss.weight,profileH:r.distribution?.H,stripHeight:c?c.hi-c.lo:null,velocity:r.velocity,
      stripSpeed:loss.velocity,filmSpeed:g.velocity,filmVol:g.air.vol,inVol:r.inletFilm.vol,stripDrop:loss.dpAir});
  }
  const row=(symbol,name,formula,v,u)=>line(symbol,name,formula,b,v,u);
  const passage=row("diagonal","對角管距","√(b² + (a/2)²)",g.diagonal,"m")+
    row("gap","最窄流道寬度",g.n>1?"min(a − dc,2 × (diagonal − dc))":"a − dc",loss.gap,"m")+
    row("minArea","最小流通面積","face × (1 − t/p) × gap/a",loss.minArea,"m²")+
    row("sigmaAir","截縮比","minArea / face",loss.sigmaAir)+
    row("fluxF","最窄截面質量通量",tube?"rho × filmSpeed × face / minArea":"rho1 × flow / (3600 × minArea)",loss.fluxF,"kg/(m²·s)")+
    row("reF",j.wave?"熱傳與壓降雷諾數":"壓降雷諾數","fluxF × dc / mu",loss.reF)+
    row("dhF",j.wave?"共用水力直徑":"壓降水力直徑","4 × minArea × n × b / outer",loss.dhF,"m");
  return block((tube?"第 "+tube.tubeId+" 管 · 局部":r.bankAll?"全盤管進風基準 · ":"03　")+"空氣側熱傳與壓降",
    escape(loss.sources.heat)+"。摩擦因子採 "+escape(loss.sources.loss)+"，代入 Kays & London (1984) 式 (2-26a)。AHRI 410 §6.2.4.6 另需乾濕面試驗資料。",
    "<p>"+escape(loss.sources.heat+"。"+(s.airHeat==="power"?"":loss.sources.fin.geometry+"。")+loss.warning)+
    (tube?"本管採局部膜物性。流道與水力直徑採全盤幾何，壓降摩擦項取一排的面積比。":r.bankAll?"此處為全盤管入口基準，各管熱傳以局部膜物性計算。":"")+"</p>"+
    (tube?row("stripSpeed","入口基準局部面速",r.distribution?"velocity × airWeight × profileH / stripHeight":"velocity",loss.velocity,"m/s")+
      row("filmSpeed","局部膜溫面速","stripSpeed × filmVol / inVol",g.velocity,"m/s"):"")+
    table(["ρ kg/m³","μ Pa·s","k W/(m·K)","cp J/(kg·K)","乾基 cp J/(kg·K)"],[[g.air.rho,g.air.mu,g.air.k,g.air.cp,g.air.ca]])+
    (j.wave?passage+waveInputs(j,b):
      row("flux","迎風淨截面質量通量",tube?"rho × filmSpeed × face / open":"(rho × flow) / (3600 × open)",g.flux,"kg/(m²·s)")+
      row("re","雷諾數","flux × dc / mu",g.re))+
    row("pr","普朗特數","cp × mu / k",g.pr)+
    `<p>${escape(j.branch)}　本站雷諾數限制 300 至 8000。下表列出本次使用的底數與指數。</p>`+
    airFactor("j",tube?"局部熱傳因子":"熱傳因子",j,g.j,b)+
    row("ha",tube?"局部氣膜係數":"氣膜係數",j.wave?"j × fluxF × cp / pr^(2/3)":"j × flux × cp / pr^0.66667",g.ha,filmUnit)+
    (j.wave?"":passage)+
    row("ratio","等效半徑比","1.27 × min(a,diagonal)/d × √(max(a,diagonal)/min(a,diagonal) − 0.3)",g.ratio)+
    row("zDry","鰭片參數","√(2 × ha/(kf × t)) × d/2 × (ratio − 1) × (1 + 0.35 × ln(ratio))",g.z)+
    row("eta","乾鰭效率","tanh(zDry)/zDry",g.eta)+row("effective","有效面積",tube?"tubeOuter − fins × (1 − eta)":"outer − fins × (1 − eta)",g.effective,"m²")+
    row("surfaceEfficiency","總表面效率",tube?"effective / tubeOuter":"effective / outer",g.surfaceEfficiency)+
    (loss.factor.wave?(j.wave?"":waveInputs(loss.factor,b)):
      row("tubeArea","全長裸管基準面積","π × d × total",loss.tubeArea,"m²")+
      row("areaRatio","外表面積比","outer / tubeArea",loss.areaRatio))+
    `<p>${escape(loss.sources.loss)}${loss.factor.branch?" · "+escape(loss.factor.branch):""} · 表面摩擦因子，以下 Re 以最窄截面計。壓降採${tube?"本管進出風密度":"整體進風與混合出風"}。</p>`+
    airFactor("f",g.wetAir?.drop?"乾面摩擦因子":"摩擦因子",loss.factor,loss.factor.f,b)+
    wetLines(g,loss)+
    (g.wetAir?.drop?"":`<p>${escape(loss.sources.basis.label)} · ${escape(loss.sources.basis.note)}</p>`)+
    table(["進口密度 ρ₁ kg/m³","出口密度 ρ₂ kg/m³","進口 Kc","出口 Ke"],[[loss.rho1,loss.rho2,loss.kc,loss.ke]])+
    row("rhoM","平均濕空氣密度","(rho1 + rho2)/2",loss.rhoM,"kg/m³")+
    row("entryLoss","進口收縮",tube&&tube.row!==1?"0":"fluxF²/2 × (1 − sigmaAir² + kc)/rho1",loss.entryLoss,"Pa")+
    row("coreLoss",loss.endCheck?"摩擦項（假設含進出口損失）":loss.sources.basis.separate?"芯體摩擦":"芯體摩擦與進出口損失","fluxF²/2 × f/rhoM × outer/minArea"+(tube?" / n":""),loss.coreLoss,"Pa")+
    row("accelLoss","加速壓降","fluxF² × (1/rho2 − 1/rho1)",loss.accelLoss,"Pa")+
    row("exitLoss","出口回復",tube&&tube.row!==g.n?"0":"−fluxF²/2 × (1 − sigmaAir² − ke)/rho2",loss.exitLoss,"Pa")+
    row(tube?"stripDrop":"dpAir",tube?"本排局部氣側壓降":"空氣側總壓降","entryLoss + coreLoss + accelLoss + exitLoss",loss.dpAir,"Pa")+
    endComparisonLines(loss,b,tube)+
    (tube?row("weightedDrop","本管加權壓降","airWeight × stripDrop",loss.weightedDrop,"Pa"):""));
}

function segment(r,s,m){
  const {trace:t,g}=r, evaporator=s.mode==="evap";
  const b={...g,...s,...t,...m,heatFlux:m.flux,capacityRatio:m.ratio,zWet:m.z,G:r.G,hAir:r.hAir,w:r.w,dry:r.dry,ha:g.ha,
    reV:m.vapor.re,reL:m.liquid.re,kL:m.liquid.k,prL:m.liquid.pr,
    rhoV:m.vapor.rho,rhoL:m.liquid.rho,fL:m.liquid.f,fV:m.vapor.f,muL:m.liquid.mu,muV:m.vapor.mu,
    ...m.state,endRho:m.end?.rho,endF:m.end?.f};
  const row=(symbol,name,formula,v,u)=>line(symbol,name,formula,b,v,u);
  const phase=m.state ? (m.state.re<2000?"層流 · Re < 2000":"紊流 · Re ≥ 2000"):
    evaporator?(m.avg>.8?"乾度 > 0.8 · 插值":"乾度 ≤ 0.8 · 沸騰"):m.blend;
  const fluids=m.state?[[m.phase+" · P, h",m.state]]:[["飽和液 · P, Q = 0",m.liquid],["飽和氣 · P, Q = 1",m.vapor]];
  const sampling=m.state?"單相以物性參考壓力及本段入口焓取值。":
    "兩相以物性參考壓力分別取飽和液與飽和氣物性。平均乾度以"+(m.index===1?"初估":"前段")+"熱通量預測。";
  let htc;
  if(m.state){
    htc=row("re","雷諾數","G × i / mu",m.state.re)+row("pr","普朗特數","cpMass × mu / k",m.state.pr)+
      row("nu","努塞爾數",m.state.re<2000?"4.364":"0.023 × re^0.8 × pr^0.4"+(s.rifled?" × 1.9":""),m.state.nu)+
      row("htc","管內熱傳係數","nu × k / i",m.htc,filmUnit);
  }else{
    htc=row("dx","預測單管乾度差","heatFlux × inner / (mass × tubes × (hv − hl))",m.dx)+
      row("avg","平均乾度","(x + clamp(x "+(evaporator?"+":"−")+" dx × part/perTube,0,1))/2",m.avg)+
      row("base","全液基準熱傳係數","0.023 × reL^0.8 × prL^0.4 × kL/i",m.base,filmUnit);
    if(evaporator){
      htc+=row("db","局部氣泡直徑","0.0146 × 35 × √(2 × sigma/(9.81 × densityGap))",m.db,"m")+row("q","沸騰計算乾度","min(avg,0.8)",m.q);
      if(m.X!==undefined) htc+=row("X","馬丁內利參數","((1 − q)/q)^0.9 × √(rhoV/rhoL) × (muL/muV)^0.1",m.X);
      if(s.refHeat==="gw") htc+=row("bo","沸騰數","heatFlux/(G × (hv − hl))",m.bo)+
        row("Fr","福祿數","G²/(9.81 × i × rhoL²)",m.Fr)+
        row("E","增強因子","1 + 3000 × bo^0.86 + 1.12 × (q/(1 − q))^0.75 × (rhoL/rhoV)^0.41",m.E);
      else if(m.bo!==undefined) htc+=row("bo","沸騰數","max(10⁻¹², heatFlux/(G × (hv − hl)))",m.bo)+
        row("S","抑制因子",m.X<1?"4048 × X^1.22 × bo^1.13":"2 − 0.1 × X^(−0.28) × bo^(−0.33)",m.S)+
        row("pool","核沸騰項","207 × kL/db × (heatFlux × db/(kL × T))^0.745 × (rhoV/rhoL)^0.581 × prL^0.533",m.pool,filmUnit)+
        row("F","對流增強","2.37 × (0.29 + 1/X)^0.85",m.F);
      htc+=row("smooth","光管沸騰",s.refHeat==="gw"?"base × (1 − q)^0.8 × E":m.q<=0?"base":m.dx<.001?"3.22 × base/X^0.3":"S × pool + F × base × (1 − q)^0.8",m.smooth,filmUnit)+
        row("factor","強化倍率",s.rifled?"1.9 × (G/350)^(−0.32)":"1",m.factor)+
        row("boiling","沸騰係數","smooth × factor",m.boiling,filmUnit)+
        row("htc","管內熱傳係數",m.avg>.8?"boiling + (vap − boiling) × (avg − 0.8)/0.2":"boiling",m.htc,filmUnit);
    }else{
      if(s.refHeat==="traviss") htc+=row("q","限制乾度","clamp(avg,0.1,0.95)",m.q)+
        row("rel","液相雷諾數","reL × (1 − q)",m.rel)+
        row("X","馬丁內利參數","((1 − q)/q)^0.9 × √(rhoV/rhoL) × (muL/muV)^0.1",m.X)+
        row("F1","流型因子","0.15 × (1/X + 2.85/X^0.476)",m.F1)+
        row("beta","修正指數",m.F1>2?"1.15":"1",m.beta)+
        row("F2","液膜因子",m.rel<50?"0.707 × prL × √(rel)":m.rel<1125?"5 × prL + 5 × ln(1 + prL × (0.09636 × rel^0.585 − 1))":"5 × prL + 5 × ln(1 + 5 × prL) + 2.5 × ln(0.0031 × rel^0.812)",m.F2)+
        row("traviss","冷凝熱傳係數","kL × prL × rel^0.9 × F1^beta/(i × F2)",m.traviss,filmUnit);
      else htc+=row("reduced","對比壓力","pressure / critical",m.reduced)+
        row("shah","冷凝熱傳係數","base × [(1 − avg)^0.8 + 3.8 × avg^0.76 × (1 − avg)^0.04/reduced^0.38]",m.shah,filmUnit);
      htc+=row("smooth","端點插值",(m.avg<.1?"[(0.1 − avg) × hlFilm + avg × shah]/0.1":m.avg>.95?"[(avg − 0.95) × vap + (1 − avg) × shah]/0.05":"shah").replaceAll("shah",s.refHeat==="traviss"?"traviss":"shah"),m.smooth,filmUnit)+
        row("factor","強化倍率",s.rifled?"CDMFIN(G,avg)":"1",m.factor)+row("htc","管內熱傳係數","smooth × factor",m.htc,filmUnit);
    }
  }
  const mode=m.wet?"濕面 · 表面低於露點":m.dewError<0?"乾面 · 露點端檢核":"乾面 · 表面不低於露點";
  return block("04A　冷媒熱傳 · "+phase,`CoolProp · ${m.state?"單相管流":r.models[2]}。${sampling}${r.trace.networkCondenser?"每個基礎段入口":"每支管入口"}或累計壓力變化超過 0.2% 時更新物性。`,
    table(["實算段","基礎段","段長 mm","長度權重","段入口 Pa","邊界"],[[m.index,m.cut,m.length,m.weight,m.pIn,m.boundary||"—"]])+
    row("weight","實算段長度權重","part / baseSteps",m.weight)+
    table(["管段","物性參考壓力 Pa","段入口 °C","段入口焓 J/kg","飽和液焓 J/kg","飽和氣焓 J/kg","預估熱通量 W/m²"],
      [[m.index,m.pressure,m.temp,m.h,m.hl,m.hv,m.flux]])+
    table(["取值","ρ kg/m³","cp J/(kg·K)","μ Pa·s","k W/(m·K)","Pr","Re","Nu","Darcy f"],fluids.map(([name,a])=>[name,a.rho,a.cpMass,a.mu,a.k,a.pr,a.re,a.nu,a.f]))+
    row("x","相區判斷","(h − hl)/(hv − hl)",m.x)+
    '<p>x 低於 0 為過冷，超過 1 為過熱。僅 0 至 1 代表實際乾度。</p>'+htc)+
  block("04B　熱阻與換熱 · "+mode,"Hp7.for · FINCON / OVLWET / EFFNES"+(m.wet?"，CoolProp · Water / PropsSI。本站濕面採 "+m.iterations.length+" 次割線與二分混合迭代。":""),
    row("contact","接觸熱傳係數",evaporator?"10⁸":"exp(6.902 + 2.889 × (0.009 × fpi × 44.2 × 0.0254/d)^0.75 × (t/p)^1.25) × 5.678263 × 1.6",g.contact,filmUnit)+
    row("apm","管壁平均面積","π × (i + d) × l × count / 2",g.apm,"m²")+
    row("wall","管壁與接觸熱阻","(d − i)/(2 × kt × apm) + 1/(contact × apo)",g.wall,"K/W")+
    row("ri","內側合併熱阻","wall + 1/(htc × inner)",m.ri,"K/W")+
    row("ra","乾面外側熱阻","1/(effective × ha)",g.ra,"K/W")+
    (m.raWet?"":row("conductance","全管面積基準熱導","1/(ri + ra)",m.conductance,"W/K"))+
    table(["CoolProp 濕空氣 °C","含濕量 kg/kg","ρ kg/m³","μ Pa·s","k W/(m·K)","濕基 cp J/(kg·K)","乾基 cp J/(kg·K)"],[[g.air.temp,g.air.w,g.air.rho,g.air.mu,g.air.k,g.air.cp,t.ca]])+
    row("C","空氣熱容量率","dry × ca",t.C,"W/K")+
    row("bypass","旁通因子","exp(−1/(ra × C))",t.bypass)+
    row("trial","初估表面溫度","temp + (air − temp) × ri/(ri + 1/(C × (1 − bypass)))",m.trial,"°C")+
    (m.dewError==null?"":row("dewError","露點端殘差","dew − temp + dry × (1 − wetBypass) × (hDew − hAir) × ri",m.dewError,"K")+
      (m.dewError<0?"<p>濕面解超出露點，改以乾面有效度核算。乾面溫度達露點以上，凝結水量為零。</p>":""))+
    (m.wet?row("waterL","水飽和液焓","H(T=trial + 273.15,Q=0)",m.waterL,"J/kg")+
      row("waterV","水飽和蒸汽焓","H(T=trial + 273.15,Q=1)",m.waterV,"J/kg")+
      row("waterHfg","水汽化潛熱","waterV − waterL",m.waterHfg,"J/kg")+
      row("wet","濕面倍率","1 + max(0,waterHfg × (w − wTrial)/(0.85 × ca × (air − trial)))",m.wet)+
      (m.blend?line("wetX","露點過渡比例","min(1,max(0,(dew − trial) / wetLimit))",
        {dew:t.dew,trial:m.trial,wetLimit:wetBand},m.wetX)+
        line("wetBlend","本段修正權重","wetX² × (3 − 2 × wetX)",m,m.blend):"")+
      (m.raWet?line("haWet","本段氣膜係數","ha + wetBlend × (wetH − ha)",
        {ha:g.ha,wetBlend:m.blend,wetH:g.wetAir.ha},m.haWet,filmUnit):"")+
      line("zWet","濕鰭參數",m.raWet?"zDry × √(wet × haWet / ha)":"zDry × √wet",{zDry:g.z,wet:m.wet,haWet:m.haWet,ha:g.ha},m.z)+
      row("area","濕面有效面積","outer − fins × (1 − tanh(zWet)/zWet)",m.area,"m²")+
      (m.raWet?row("raWet","濕面外側熱阻","1/(area × haWet)",m.raWet,"K/W")+
        row("conductance","全管面積基準熱導","1/(ri + raWet)",m.conductance,"W/K"):"")+
      row("wetBypass","濕面旁通因子",m.raWet?"exp(−area × haWet/C)":"exp(−area × ha/C)",m.wetBypass)+
      row("hSat","飽和表面焓","HAPropsSI(T=surface, RH=1, P=atm × 1000)",m.hSat,"J/kg")+
      row("heat","濕面熱量","dry × (1 − wetBypass) × (hSat − hAir)",m.heat,"W")+
      row("moisture","除濕量","dry × (1 − wetBypass) × max(0,w − wSat)",m.moisture,"kg/s")+
      block("表面溫度求解 · 容差 10⁻⁷ K",math("residual = surface − temp + heat × ri"),table(["次數","下界 °C","上界 °C","表面 °C","飽和焓 J/kg","熱量 W","殘差 K"],m.iterations)):
      row("ntu","傳熱單元數","conductance / cmin",m.ntu)+
      row("eff","有效度",!m.state?"1 − exp(−ntu)":m.airMin?"[1 − exp(−capacityRatio × (1 − exp(−ntu)))]/capacityRatio":"1 − exp((exp(−ntu × capacityRatio) − 1)/capacityRatio)",m.eff)+
      row("heat","乾面熱量","eff × cmin × (temp − air)",m.heat,"W"))+
    row("delta","本段熱量","heat × weight",m.delta,"W")+row("next","本段出口比焓","h − delta/mass",m.next,"J/kg"))+
  block("04C　直管、加速與回彎","兩相直管 · "+r.models[3]+"。兩相回彎採 Domanski & Hermes (2008)，單相回彎以管摩擦因子及中心距估算。",
    (m.state?row("f","達西摩擦因子","0.316 × re^(−0.25)",m.f):
      row("rho","兩相密度","D(P=pressure,Q=avg)",m.rho,"kg/m³")+
      (s.refDrop==="homogeneous"?
        row("mixMu","均相黏度（壓降模型等效值）","1/(avg/muV + (1 − avg)/muL)",m.mixMu,"Pa·s")+
        row("mixRe","均相雷諾數","G × i/mixMu",m.mixRe)+
        row("f","均相摩擦因子","0.316 × mixRe^(−0.25)",m.f):
      row("f","兩相等效摩擦因子","rho × [(fL/rhoL + 2 × avg × (fV/rhoV − fL/rhoL)) × (1 − avg)^(1/3) + fV/rhoV × avg³]",m.f)))+
    row("correction","壓降倍率",!s.rifled?"1":m.state?"max(1,0.83 × (id/(0.629 × (id + 0.2) − 0.162))^1.25)":"(id/(0.629 × (id + 0.2) − 0.162))^1.25",m.correction)+
    row("K","迴路長徑比","total / (i × paths)",t.K)+
    row("straight","直管壓降","f × K × G² × weight/(2 × rho) × correction",m.straight,"Pa")+
    row("momentum","加速壓降",evaporator?"G² × (vOut − vIn)":"冷凝模式未計入",m.momentum,"Pa")+
    (m.multiplier!==undefined?row("multiplier","曲率倍率","0.0065 × (reV × xe)^0.54 × (1/clamp(xe,0.01,0.995) − 1)^0.21 × (rhoL/rhoV)^0.34 × bendRatio^(−0.67)",m.multiplier):"")+
    row("bendDrop","回彎壓降",m.bendRatio===undefined?"無回彎":m.end?"endF × bendRatio × G²/(2 × endRho) × endCorrection":"bendF × G²/2 × π × bendRatio/2 × multiplier",m.bendDrop,"Pa")+
    row("segmentDrop","本段總壓降","straight + momentum + bendDrop",m.segment.drop,"Pa"));
}

function balance(r,s){
  const b={...r,...r.summary,...r.trace,...s};
  const row=(symbol,name,formula,v,u)=>line(symbol,name,formula,b,v,u);
  const a=r.summary;
  return block("05　全盤管積分與熱平衡","coil-model.js · solveCore。兩側能量均以空氣吸熱為正，報告以絕對值列出負荷。",
    table(["分項","直管 Pa","加速 Pa","回彎 Pa","冷媒總壓降 Pa"],[["全迴路",r.friction,r.acceleration,r.local,r.dp]])+
    row("energy","帶號總換熱量","Σ ΔQᵢ",r.energy,"W")+
    row("ua","整體熱導","Σ UAᵢ × weightᵢ",r.ua,"W/K")+
    row("dp","冷媒總壓降","friction + acceleration + local",r.dp,"Pa")+
    row("pout","出口絕壓","pin − dp",r.pout,"Pa")+
    waterBalance(r)+row("wo","出口含濕量","max(0,w − cond/dry)",r.wo,"kg/kg")+
    row("ho","出風比焓","hAir + energy/dry",r.ho,"J/kg")+
    row("refDuty","冷媒側熱量","mass × (hin − h)",r.refDuty,"W")+
    row("hSolved","出口焓回查","HAPropsSI(T=airOut,W=wo,P=atm × 1000)",r.trace.hSolved,"J/kg")+
    row("airDuty","空氣側熱量","dry × (hSolved − hAir)",r.airDuty,"W")+
    row("qKW","總換熱量","|energy| / 1000",a.qKW,"kW")+
    row("shr","顯熱比",r.shr===null?"零負荷":r.cond===0?"無凝結水，取 1":"dry × (hSolved − hDryIn) / energy",r.shr)+
    row("sensible","顯熱量","qKW × shr",a.sensible,"kW")+
    row("latent","潛熱量","qKW × (1 − shr)",a.latent,"kW")+
    row("errorPct","熱平衡 · "+(a.pass?"通過":"需檢查"),"100 × |airDuty − refDuty| / max(|airDuty|,|refDuty|,1)",a.errorPct,"%")+
    '<p>容許相對誤差 ≤ 0.1%。此項只檢查模型內部能量守恆。</p>');
}

function teeEquations(t,diameter){
  const {ratio:r,areaRatio:a,dividing:split}=t;
  const base={teeBranch:t.branchMass,teeMass:t.mass,teeRatio:r,teeArea:a,teeDiameter:diameter,teeTrunk:t.diameter,
    teeFactor:t.factor,teeC:t.factor,teeTau:t.tau,rho:t.rho,teeVelocity:t.velocity,teeHead:t.dynamic};
  const row=(symbol,label,expression,result,unit)=>line(symbol,label,expression,base,result,unit);
  const factor=split?(a<=.35?(r<=.4?"1.1 − 0.7 × teeRatio":"0.85"):(r<=.6?"1 − 0.6 × teeRatio":"0.6")):
    a<=.35?"1":r<=.4?"0.9 × (1 − teeRatio)":"0.55";
  function leg(l,side){
    const k=side?(split?"teeFactor × (1 + (teeRatio / teeArea)²)":"teeC × (1 + (teeRatio / teeArea)² − 2 × (1 − teeRatio)²)"):
      split?"teeTau × teeRatio²":"1.55 × teeRatio − teeRatio²";
    const data={...base,teeK:l.K,teeOther:l.head,teeLocal:l.local,teeRecovery:l.recovery};
    const pa=(symbol,title,expression,result)=>line(symbol,title,expression,data,result,"Pa");
    return line("teeK",side?"側支係數":"直通係數",k,data,l.K)+
      pa("teeOther",side?"側支動壓":"直通動壓",side?"teeHead × (teeRatio / teeArea)²":"teeHead × (1 − teeRatio)²",l.head)+
      pa("teeLocal","局部總壓差","teeK × teeHead",l.local)+
      pa("teeRecovery","動壓回復",split?"teeHead − teeOther":"teeOther − teeHead",l.recovery)+
      pa("teeDP","靜壓降","teeLocal − teeRecovery",l.dp);
  }
  const rule=split?"Idelchik 表 7-4":"Crane 表 2-2";
  const factorLabel=split?"側支修正因子 A′":"側支修正因子 C";
  return '<p>共用腿取'+(split?"分流前":"匯流後")+'流量。三腿共用局部均相密度，回復為正表示減速。'+
    (t.run?"":"末端按全轉向計算，無直通流量。")+'</p>'+
    row("teeArea","側支面積比","(teeDiameter / teeTrunk)²",a)+
    row("teeRatio","側支流量比","teeBranch / teeMass",r)+
    row("teeHead","共用腿動壓","rho × teeVelocity² / 2",t.dynamic,"Pa")+
    (factor.includes("teeRatio")?row(split?"teeFactor":"teeC","側支修正因子",factor,t.factor):
      table(["係數來源",factorLabel],[[rule,t.factor]]))+leg(t.branch,true)+
    (split&&t.run?(a<=.4?table(["係數來源","直通修正因子 τ"],[["Idelchik 圖 7-20",t.tau]]):
      row("teeTau","直通修正因子",(r<=.5?"2":"0.3")+" × (2 × teeRatio − 1)",t.tau)):"")+
    (t.run?leg(t.run,false):"");
}

function phaseEquations(b){
  if(!b) return "";
  const {feed,inlet}=b;
  const data={...feed,feedH:feed.h,feedX:feed.x,teeMass:b.mass,teeBranch:b.branchMass,teeRatio:b.ratio,
    runMass:b.runMass,rawX:b.target,takeX:b.xb,runX:b.xr,takeH:b.hb,hinL:inlet.hl,hinV:inlet.hv};
  const row=(symbol,label,expr,v,u)=>line(symbol,label,expr,data,v,u);
  const note=!b.runMass?"末路承接全部餘流。":b.active?
    "水平集管向上支取 · Seeger，依 Ablanque 等人（2010）式（7）取局部質量流率比。"+(b.limited?"預測超過 1，按純蒸氣支取。":""):
    "此支口等焓支取。";
  return '<p>'+note+'支取與直通乾度以同一支口前壓力計算。支路經局部壓降後按實際入口壓力重新求乾度。</p>'+
    table(["支口前壓力 Pa","流入比焓 J/kg","流入 kg/s","直通 kg/s","入口壓力 Pa"],
      [[feed.p,feed.h,b.mass,b.runMass,inlet.p]])+
    row("teeRatio","支口質量流率比","teeBranch / teeMass",b.ratio)+
    (feed.x===null?"":row("feedX","支口前乾度","(feedH − hl) / (hv − hl)",feed.x))+
    (b.active?
      row("rawX","預測支取乾度","feedX × teeRatio^(−0.8)",b.target)+
      row("takeX","支取乾度","min(1,rawX)",b.xb)+
      row("takeH","支取比焓","hl + takeX × (hv − hl)",b.hb,"J/kg")+
      row("runX","直通乾度","(teeMass × feedX − teeBranch × takeX) / runMass",b.xr)+
      row("runH","直通比焓","hl + runX × (hv − hl)",b.hr,"J/kg"):
      row("takeH","支取比焓","feedH",b.hb,"J/kg"))+
    (inlet.x===null?"<p>支路入口為"+inlet.state+"，無兩相乾度。</p>":
      row("inletX","支路入口乾度","(takeH − hinL) / (hinV − hinL)",inlet.x));
}

function headerCalculation(r){
  if(!r.headers) return "";
  const {inlet,collector,paths}=r.headers;
  const steps=[...inlet.segments,...collector.segments];
  const options=steps.map((t,i)=>`<option value="${i}">${i<inlet.segments.length?"進口":"出口"}集管 · B${t.from+1} → B${t.to+1}</option>`);
  const taps=[...inlet.taps,...collector.taps];
  const tee=taps.length?'<label>三通支口 <select id="header-tap">'+
    taps.map(t=>'<option>'+(t.dividing?"進口分流":"出口匯流")+' · B'+(t.index+1)+'</option>').join("")+
    '</select></label><div id="tee-equations"></div>':"";
  return block("進出口集管 · 分段摩擦與路徑平衡",
    "本站擴充 · Darcy–Weisbach、Churchill（1977）光滑管摩擦因子、McAdams 均相黏度。物性取各段上游壓力與混合比焓。"+
      (tee?"分流採 Idelchik 圖 7-18、7-20 與表 7-4。匯流採 Crane TP-410 式 2-35、2-36 及修訂表 2-2。":""),
    '<label>集管段 <select id="header-section">'+options.join("")+'</select></label><div id="header-equations"></div>'+tee+
      '<label>分流支路 <select id="header-branch">'+paths.map((_,i)=>'<option>B'+(i+1)+'</option>').join("")+'</select></label><div id="branch-equations"></div>'+
    line("dp","總壓降","straight + bendDrop + acceleration + inletDP + outletDP",
      {...r.drops,bendDrop:r.drops.bend,inletDP:r.drops.inlet,outletDP:r.drops.outlet},r.dp,"Pa"));
}
function showHeaderStep(root,r){
  if(!r.headers) return;
  const select=root.querySelector("#header-section"),detail=root.querySelector("#header-equations");
  const steps=[...r.headers.inlet.segments,...r.headers.collector.segments];
  function display(){
    const t=steps[select.selectedIndex],b={...t,headerD:t.diameter,headerL:t.length,headerA:t.area,headerX:t.q};
    const row=(symbol,title,expr,result,unit)=>line(symbol,title,expr,b,result,unit);
    detail.innerHTML=table(["段長 m","內徑 m","冷媒 kg/s","入口 Pa","比焓 J/kg","密度 kg/m³","黏度 Pa·s"],
      [[t.length,t.diameter,t.mass,t.p,t.h,t.rho,t.mu]])+
      (t.q===null?"":row("mu","均相黏度","1 / ((1 − headerX) / muL + headerX / muV)",t.mu,"Pa·s"))+
      row("headerA","流通面積","π × headerD² / 4",t.area,"m²")+
      row("G","質量通量","mass / headerA",t.G,"kg/(m²·s)")+
      row("headerV","平均流速","G / rho",t.velocity,"m/s")+
      row("re","雷諾數","G × headerD / mu",t.re)+
      (t.A==null?row("f","Darcy 摩擦因子","64 / re",t.f):
        row("A","Churchill 參數","(2.457 × ln((re / 7)^0.9))^16",t.A)+
        row("B","Churchill 參數","(37530 / re)^16",t.B)+
        row("f","Darcy 摩擦因子","8 × ((8 / re)^12 + 1 / (A + B)^1.5)^(1 / 12)",t.f))+
      row("headerDP","本段壓降","f × headerL / headerD × G² / (2 × rho)",t.dp,"Pa");
    fitMath(detail);
  }
  select.onchange=display;
  display();
  const tap=root.querySelector("#header-tap");
  if(tap){
    const detail=root.querySelector("#tee-equations"),taps=[...r.headers.inlet.taps,...r.headers.collector.taps];
    tap.onchange=()=>{
      detail.innerHTML=teeEquations(taps[tap.selectedIndex],r.headers.geo.branch);
      fitMath(detail);
    };
    tap.onchange();
  }
  const branch=root.querySelector("#header-branch"),trace=root.querySelector("#branch-equations");
  function showBranch(){
    const i=branch.selectedIndex,b=r.headers.paths[i],prev=r.history.at(-2);
    const data={oldShare:prev.shares[i],firstDP:prev.loss[0],pathDP:prev.loss[i],relaxation:prev.relaxation,
      pathWeight:prev.weights[i],weightSum:prev.weightSum,newShare:r.shares[i],mass:r.mass,
      inletDP:b.inlet,coilDP:b.coil,outletDP:b.outlet,tapP:b.pOut,exitP:b.exit,mixedP:r.headers.p};
    const row=(symbol,title,expr,result,unit)=>line(symbol,title,expr,data,result,unit);
    trace.innerHTML=`<p>第 ${prev.pass} 輪以 B1 路徑壓降為基準，按各路權重總和歸一化。第 ${r.pass} 輪使用更新後的分率檢核出口壓力。</p>`+
      row("pathWeight","分流權重","oldShare × (firstDP / pathDP)^(1 / 1.75)",data.pathWeight)+
      row("newShare","更新質量分率","oldShare + relaxation × (pathWeight / weightSum − oldShare)",data.newShare)+
      row("pathMass","支路質量流率","newShare × mass",b.mass,"kg/s")+
      phaseEquations(r.headers.inlet.splits?.[i])+
      (tap?[r.headers.inlet,r.headers.collector].map(({costs},side)=>{
        const c=costs[i];
        return line(side?"outletDP":"inletDP",side?"出口集管累計":"進口集管累計","teeFriction + teeLocal − teeRecovery",
          {teeFriction:c.friction,teeLocal:c.local,teeRecovery:c.recovery},side?b.outlet:b.inlet,"Pa");
      }).join(""):"")+
      row("pathDP","路徑壓降","inletDP + coilDP + outletDP",b.loss,"Pa")+
      row("exitP","折算至集管出口","tapP − outletDP",b.exit,"Pa")+
      row("pathError","折算末壓偏差","exitP − mixedP",b.residual,"Pa");
    fitMath(trace);
  }
  branch.onchange=showBranch;
  showBranch();
}

export function renderNetworkProcess(root,r,s,overview){
  const bindings={...r,...r.summary,dry:r.dryMass,hSolved:r.outletH,hAir:r.inH,refDuty:r.energy};
  const row=(symbol,name,formula,v,u)=>line(symbol,name,formula,bindings,v,u);
  const balance=block("全盤管熱量與熱平衡","coil-model.js · solveNetworkTrial。"+(r.tail.length?"共用管只計一次":"各路匯入絕熱出口集管")+"，空氣吸熱為正。",
    row("ua","整體熱導","Σ UAᵢ",r.ua,"W/K")+
    row("refDuty","冷媒側熱量","mass × (hin − h)",r.energy,"W")+
    row("airDuty","空氣側熱量","dry × (hSolved − hAir)",r.airDuty,"W")+
    row("qKW","總換熱量","|energy| / 1000",r.summary.qKW,"kW")+
    row("shr","顯熱比",r.shr===null?"零負荷":r.cond===0?"無凝結水，取 1":"dry × (hSolved − hDryIn) / energy",r.shr)+
    row("sensible","顯熱量","qKW × shr",r.summary.sensible,"kW")+
    row("latent","潛熱量","qKW × (1 − shr)",r.summary.latent,"kW")+
    row("errorPct","熱平衡 · "+(r.summary.pass?"通過":"需檢查"),"100 × |airDuty − refDuty| / max(|airDuty|,|refDuty|,1)",r.summary.errorPct,"%"));
  root.innerHTML=balance+waterBalance(r)+airBlock(r,s)+(s.flowInput?block("冷媒流率換算","CoolProp · 進口密度 kg/m³，反求時採初始試算狀態",flowLine(s)):"")+headerCalculation(r)+overview+`<section class="calc-picker"><h3>逐管分段推導</h3>
    <div class="calc-tools"><label>實體管號<select id="physical-tube"></select></label>
    <label>管內段號<select id="physical-cut"></select></label></div></section><div class="calc-sections"></div>`;
  showHeaderStep(root,r);
  const tubes=root.querySelector("#physical-tube"),cuts=root.querySelector("#physical-cut"),detail=root.querySelector(".calc-sections");
  for(const t of r.tubeStates) tubes.add(new Option(`第 ${t.tubeId} 管 · 第 ${t.row} 排 · ${t.branch?"支路 "+t.branch:r.commonInlet?"共用入口":"共同尾管"}`,t.tubeId));
  let selected;
  let localHeat="";
  function show(){
    const t=r.tubeStates[tubes.selectedIndex];
    if(selected!==t){
      const prev=cuts.selectedIndex;
      cuts.replaceChildren(...t.detail.trace.records.map(m=>new Option(`第 ${m.index} 段 · ${number(m.length)} mm · ${m.phase}`,m.index)));
      cuts.selectedIndex=Math.max(0,Math.min(prev,cuts.length-1));
      selected=t;
      const g=t.detail.g,j=g.colburnTrace;
      const inputs={...g,cp:g.air.cp,mu:g.air.mu};
      localHeat=t.airLoss?airBlock(r,s,t):block("第 "+t.tubeId+" 管 · 局部空氣側熱傳",
        escape(j.branch),
        table(["局部質量通量 kg/(m²·s)","膜黏度 Pa·s","膜比熱 J/(kg·K)","Pr"],
          [[g.flux,g.air.mu,g.air.cp,g.pr]])+
        line(j.wave?"reF":"re","局部雷諾數",j.wave?"fluxF × dc / mu":"flux × dc / mu",inputs,g.re)+
        airFactor("j","局部熱傳因子",j,g.j,inputs)+
        line("ha","局部氣膜係數",j.wave?"j × fluxF × cp / pr^(2/3)":"j × flux × cp / pr^0.66667",inputs,g.ha,filmUnit));
    }
    detail.innerHTML=localHeat+segment({...t.detail,models:r.models},{...s,paths:1,mass:t.mass,air:t.airIn},t.detail.trace.records[cuts.selectedIndex]);
    fitMath(detail);
  }
  tubes.onchange=cuts.onchange=show;
  show();
  delete root.dataset.formulaWidth;
  layout.observe(root);
}

export function renderProcess(root,r,s){
  const {records,zoneStats,dew}=r.trace;
  const first=records.find(m=>m.zone===1)||records[0];
  root.innerHTML=`${overview(r,s)}
    <section class="calc-picker"><h3>04　逐段運算</h3>
    <p>依管段入口相態歸類。長度比例另按跨相界的焓差分配。進風露點 ${Number.isFinite(dew)?number(dew)+" °C":"無水氣"}。</p>
    ${table(["相區","段數","長度比例","熱量 W","UA W/K","直管 Pa","加速 Pa","回彎 Pa"],zoneStats.map((z,i)=>[z.name,z.count,r.fractions[i],r.zones[i],z.ua,z.straight,z.momentum,z.bend]))}
    <p>每路 ${r.trace.tubes} 管，每管 ${r.trace.perTube} 基礎段，每段 ${number(r.trace.cutLength)} mm。局部細分 ${r.trace.refinements} 次，共 ${r.trace.steps} 實算段。</p>
    <div class="calc-tools"><label>查看管段 <select id="calc-segment">${records.map(m=>`<option value="${m.index}">第 ${m.tube} 管 · 管內第 ${m.cut} 段 · 全程第 ${m.index} 段 · ${m.phase}</option>`).join("")}</select></label>
    </div>
    <p>直管長徑比以 ${math("K")} 表示。熱阻採全管面積，熱量按實際段長加權。</p></section>
    <div class="calc-sections"></div>${balance(r,s)}`;
  const select=root.querySelector("select"),detail=root.querySelector(".calc-sections");
  const show=index=>{
    select.value=index;
    detail.innerHTML=segment(r,s,records[index-1]);
    fitMath(detail);
  };
  select.onchange=()=>show(select.value);
  show(first.index);
  delete root.dataset.formulaWidth;
  layout.observe(root);
}
