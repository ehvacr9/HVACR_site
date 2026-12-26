import {studies} from "./coil-sources.js?v=2";
import {connectCircuits} from "./coil-circuits.js?v=3";
import {math} from "./coil-math.js?v=10";
import {airSources,fins} from "./coil-air.js?v=3";
import {caseRows,compareRows,caseCsv} from "./coil-case.js?v=3";
import init from "./coolprop/coolprop.js";
import {airDistribution} from "./coil-airflow.js";
import {renderProcess,renderNetworkProcess} from "./coil-process.js?v=20";
import {groups,fluids,fluidLabel,tubeGrid,faceArea,geometryIssue} from "./coil-model.js?v=29";
import {parseRoutes,routeDraft,networkViews,tubeMap} from "./coil-network.js?v=17";

import {connectGuide} from "./coil-guide.js?v=38";

import {reportHTML} from "./coil-report.js?v=14";
const $=id=>document.getElementById(id);
const form=$("coil"), status=$("status"), results=$("results");
let worker,evap;
const loading=$("cp-loading");
loading.oncancel=e=>e.preventDefault();
let loadTimer;
function lockLoading(expire){
  if(!loading.open) loading.showModal();
  if(expire) loadTimer=setTimeout(expire,90000);
}
function unlockLoading(){
  clearTimeout(loadTimer);
  if(loading.open) loading.close();
}
const snapshots=new Map();
const views=document.querySelectorAll(".views button");
for(const button of views){
  button.onclick=()=>{
    const page=button.dataset.page;
    const output=button.closest(".output");
    if(output.getBoundingClientRect().top<0) output.scrollIntoView({block:"start"});
    $("workspace").dataset.view=page;
    $("drawing").hidden=page!=="input";
    results.hidden=page!=="report";
    $("process").hidden=page!=="process";
    $("view-title").textContent=`${page==="process"?"計算過程":"計算結果"} · ${evap?"蒸發器":"冷凝器"}`;
    for(const item of views) item.setAttribute("aria-pressed",item===button);
  };
}
const integers=["rows","paths","across"];
const terms={
  rows:"Depth Rows",across:"Tubes per Row",paths:"Number of Circuits",
  pt:"Transverse Tube Pitch (Pt)",pl:"Longitudinal Row Pitch (Pl)",
  od:"Tube Outer Diameter (Do)",id:"Tube Inner Diameter (Di)",
  length:"Effective Tube Length (L)",kt:"Tube Thermal Conductivity",
  fp:"Fin Pitch",th:"Fin Thickness",kf:"Fin Thermal Conductivity",
  pattern:"Tube Layout",styleFin:"Fin Type"
};
const subtitle=term=>term?`<small class="term" lang="en">${term}</small>`:"";
function parameterCard(index){
  const [name,fields,title]=groups[index];
  return `<div class="parameter-card" data-group="${index}"><div class="fields-column"><h3>${name}${subtitle(title)}</h3><div class="pair">
  ${index===1?`<label>冷媒種類<select id="fluid">${fluids.map(f=>`<option value="${f}">${fluidLabel(f)}</option>`).join("")}</select></label>
  <label>流率類型<select id="flowBasis"><option value="mass">冷媒質量流率</option><option value="volume">冷媒體積流率</option></select></label>
  <label hidden><span>冷媒體積流率</span><span class="entry"><input type="number" step="any" min="0" id="refVolume" name="refVolume" disabled required><small>m³/h</small></span></label>`:""}
  ${fields.filter(([k])=>!["sat","sh","xin"].includes(k)).map(([k,label,u,v,min,max])=>`${k==="flow"?`<label>風量輸入<select id="airBasis"><option value="flow">空氣進口風量</option><option value="speed">盤管面速</option></select></label>
    <label hidden><span>盤管面速</span><span class="entry"><input id="faceSpeed" name="faceSpeed" type="number" step="any" min="0" required disabled><small>m/s</small></span></label>`:""}<label><span>${k==="mass"?"冷媒質量流率":k==="pressure"?"冷媒進口壓力":k==="temp"?"冷媒進口溫度":label}${subtitle(terms[k])}</span><span class="entry">
    <input id="${k}" name="${k}" type="number" required step="${integers.includes(k)?1:"any"}" min="${min}" max="${max}" value="${v}" title="${min} – ${max} ${u}"><small>${u}</small></span></label>`).join("")}
  ${index===3?`<label>管內表面<select id="surfaceType"><option value="smooth">光管</option><option value="rifled">內螺紋管</option></select></label>`:""}
  ${index===2?`<div class="tube-layout" role="radiogroup" aria-labelledby="layout-title">
    <span id="layout-title">管陣安排型式${subtitle(terms.pattern)}</span>
    <label><input type="radio" name="pattern" id="staggered" value="staggered" checked><span>錯列${subtitle("Staggered")}</span></label>
    <label><input type="radio" name="pattern" id="inline" value="inline"><span>順排${subtitle("Inline")}</span></label>
  </div>`:""}
  ${index===4?`<label><span>鰭片形狀${subtitle(terms.styleFin)}</span><select id="styleFin">${Object.entries(fins).map(([id,fin])=>`<option value="${id}">${fin.name}</option>`).join("")}</select></label>
  `:""}
  </div>${index===0?'<small id="air-info" aria-live="polite"></small>':""}${index===2?"<small>順排僅供圖解比較。計算採錯列。</small>":""}${index===1?'<small id="flow-info" aria-live="polite"></small><small id="fluid-info"></small>':""}</div></div>`;
}
$("parameters").innerHTML=[2,3,4,0,1].map(parameterCard).join("");
// Keep step="any" for manually entered precision and imported sample values.
const increments={
  pt:.1,pl:.1,od:.01,id:.01,fp:.1,th:.01,air:.1,atm:.01,
  sat:.1,sh:.1,temp:.1,mass:.001,faceSpeed:.01,refVolume:.01,xin:.01,target:.1,
  kc:.01,ke:.01,jC:.0001,fC:.0001,jM:.01,fM:.01
};
for(const field of form.querySelectorAll('input[type="number"]')){
  const label=field.closest("label"),row=document.createElement("span");
  row.className="number-row";
  label.before(row);
  row.append(label);
  const step=increments[field.id]??1;
  function adjust(sign){
    if(field.disabled || field.validity.badInput) return;
    const min=field.min===""?-Infinity:Number(field.min);
    const max=field.max===""?Infinity:Number(field.max);
    const current=field.value===""?
      (field.id==="ncuts"?Number($("grid-info").dataset.cuts)||0:0):field.valueAsNumber;
    const next=Math.max(min,Math.min(max,Number((current+sign*step).toPrecision(15))));
    if((field.id==="target" && next<=0) || !Number.isFinite(next) || next===field.valueAsNumber) return;
    field.value=String(next);
    field.dispatchEvent(new Event("input",{bubbles:true}));
    field.dispatchEvent(new Event("change",{bubbles:true}));
  }
  const buttons=document.createElement("span");
  buttons.className="number-arrows";
  for(const sign of [1,-1]){
    const button=document.createElement("button");
    button.type="button";
    button.title=(sign>0?"增加 ":"減少 ")+step;
    button.setAttribute("aria-controls",field.id);
    button.setAttribute("aria-label",(field.id==="sat"?"露點溫度":field.id==="target"?"出口溫差":label.textContent.trim())+" "+button.title);
    button.onclick=()=>adjust(sign);
    buttons.append(button);
  }
  row.append(buttons);
  field.addEventListener("keydown",e=>{
    if(e.key!=="ArrowUp" && e.key!=="ArrowDown") return;
    e.preventDefault();
    adjust(e.key==="ArrowUp"?1:-1);
  });
}

const evapDefaults={fluid:"R410A",pressure:991.776733,temp:6.914592,paths:8,mass:.06,air:27,rh:50};
const updateGuide=connectGuide(evapDefaults);
const createWorker=()=>new Worker(new URL("./coil-worker.js?v=30",import.meta.url),{type:"module"});
const circuits=connectCircuits($("circuit-view"),$("routes"));
const panels=[...form.querySelectorAll(".parameter-card"),...form.querySelectorAll(".input-group")];
const names=["管排配置","熱傳管","鰭片","空氣側","冷媒側","關聯式模型","求解設定"];
const solverIndex=panels.indexOf($("solver-panel"));
const tree=$("coil-tree");
const stages=[["尺寸規格",0,3],["操作條件",3,5],["計算設定",5,panels.length]];
function showCircuits(visible){
  $("coil-views").hidden=visible;
  circuits.setActive(visible);
}
function selectPanel(index){
  $("air-catalog").hidden=index!==5;
  showCircuits(index===solverIndex&&!$("estimate").checked);
  updateGuide.select(index);
  panels.forEach((panel,i)=>{
    panel.hidden=i!==index;
    $("node-"+i).setAttribute("aria-pressed",i===index);
  });
}
for(const [name,start,end] of stages){
  const group=document.createElement("div");
  group.innerHTML="<strong>"+name+"</strong>";
  for(let i=start;i<end;i++){
    const button=document.createElement("button");
    button.id="node-"+i;
    button.textContent=names[i];
    panels[i].id||="panel-"+i;
    button.setAttribute("aria-controls",panels[i].id);
    button.onclick=()=>{selectPanel(i);document.querySelector('[data-page="input"]').click()};
    group.append(button);
  }
  tree.append(group);
}
selectPanel(0);
// Reveal the first invalid field before native validation attempts focus.
form.addEventListener("invalid",e=>{
  if(e.target!==form.querySelector(":invalid")) return;
  const i=panels.findIndex(panel=>panel.contains(e.target));
  if(i>=0) selectPanel(i);
},true);
function reference(key){
  const {url,name,title}=studies[key];
  return `<a href="${url}" target="_blank" rel="noopener" title="${title}">${name}</a>`;
}
$("fin-rows").innerHTML=Object.entries(fins).map(([id,f])=>
  `<tr data-fin="${id}"><th>${f.name}</th><td><b>${reference(f.j)}</b>${f.geometry}</td><td><b>${reference(f.f)}</b>${f.terms}</td></tr>`).join("");
function renderPressureBasis(basis){
  const separate=!!basis.separate;
  $("loss-params").hidden=!separate;
  for(const control of $("loss-params").querySelectorAll("input,button")) control.disabled=!separate;
  $("basis-title").textContent=basis.label;
  $("basis-hint").textContent=separate?"僅填試驗反算 f 時已扣除的局部損失係數。":
    basis.label+" · Kc = Ke = 0。"+(basis.provisional?"原式定義待核實，詳見右側說明。":"避免重複計入進出口損失。");
  $("loss-definition").textContent=basis.note;
  const factor=separate?"fluxF² / 2":"fluxF² / (2 × rho1)";
  const terms=separate?[
    "(1 − sigmaAir² + kc)/rho1", "+ f/rhoM × outer/minArea",
    "+ 2 × (1/rho2 − 1/rho1)", "− (1 − sigmaAir² − ke)/rho2"
  ]:["outer/minArea × rho1/rhoM × f", "+ (1 + sigmaAir²) × (rho1/rho2 − 1)"];
  $("air-equation").innerHTML=math("dpAir = "+factor)+'<div class="pressure-terms">'+
    terms.map(term=>math(term)).join("")+"</div>";
}
function updateModels(){
  const styleFin=$("styleFin").value,airHeat=$("airHeat").value,airDrop=$("airDrop").value;
  const selector=$("lossBasis");
  $("basis-field").hidden=selector.disabled=airDrop!=="power";
  if(selector.disabled) selector.value="combined";
  const {fin,heat,loss,basis}=airSources({styleFin,airHeat,airDrop,lossBasis:selector.value});
  renderPressureBasis(basis);
  for(const tr of $("fin-rows").rows){
    tr.classList.toggle("active",tr.dataset.fin===styleFin&&(airHeat==="auto"||airDrop==="auto"));
    tr.cells[1].classList.toggle("custom",airHeat!=="auto");
    tr.cells[2].classList.toggle("custom",airDrop!=="auto");
  }
  const cited=new Map();
  if(airHeat==="auto") cited.set(fin.j,"j");
  if(airDrop==="auto") cited.set(fin.f,cited.has(fin.f)?"j、f":"f");
  $("active-papers").innerHTML=[...cited].map(([key,factor])=>
    `<li><strong>${factor}</strong><a target="_blank" rel="noopener" href="${studies[key].url}">${studies[key].title}</a></li>`).join("");
  $("model-selection").textContent="目前熱傳 j 採 "+heat+"，摩擦 f 採 "+loss+"。";
  for(const [id,key] of [["airHeat","j"],["airDrop","f"]]){
    const custom=$(id).value==="power",panel=$(key+"Params");
    panel.hidden=!custom;
    for(const input of panel.querySelectorAll("input")) input.disabled=!custom;
    const hint=$(key+"Hint");
    if(custom) hint.textContent=key+" = C × Reᵐ。取領口外徑與"+(key==="j"?"迎風淨截面":"最窄截面")+"質量通量。m = 0 時為定值。";
    else hint.innerHTML=fin.name+" · "+reference(fin[key])+"。"+(key==="j"?fin.geometry+"。":
      "乾面 f 依 Re、"+fin.terms+" 計算，代入 Kays–London 壓降式。");
  }
  const ref=$("refHeat").value,drop=$("refDrop").value;
  $("refHint").innerHTML=reference(ref)+"。"+(evap?
    (ref==="gw"?"採高 Fr 近似。":"採純流體核沸騰與對流疊加式。")+"本站於乾度超過 0.8 時插值至氣相。":
    "兩相冷凝。本站在乾度低於 0.1 或高於 0.95 時向單相插值。");
  $("dropHint").innerHTML=(drop==="msh"?"兩相直管依 "+reference(drop)+" 計算。":"均相流取 "+reference(drop)+" 混合黏度及 Blasius 摩擦因子。")+
    "兩相回彎採 "+reference("bend")+"，原研究流體為 R-22、R-410A。"+(evap?"另計加速壓降。":"冷凝時未計動量回復。");
}
// A two-phase inlet has only one independent P/T coordinate at fixed quality.
let cp;
const fluidId=()=>($("fluid").value==="R718"?"Water":$("fluid").value);
function property(out,key,v,q){
  const result=cp?.PropsSI(out,key,v,"Q",q,fluidId());
  if(!(result>0 && result<1e30)) throw new RangeError("無法取得飽和物性，請檢查冷媒與進口壓溫。");
  return result;
}
function syncEvap(source){
  if(!evap || $("pressure").disabled) return;
  const fromT=source==="temp",dest=$(fromT?"pressure":"temp");
  const x=$("xin").valueAsNumber;
  try{
    if(!Number.isFinite($(source==="temp"?"temp":"pressure").valueAsNumber) || !$("xin").validity.valid) throw new RangeError();
    if(fromT){
      const t=$("temp").valueAsNumber+273.15;
      // Pseudo-pure blends may not support a direct T,Q flash at 0 < Q < 1.
      let lo=property("P","T",t,1),hi=property("P","T",t,0);
      if(lo>hi) [lo,hi]=[hi,lo];
      for(let i=0;i<45 && hi-lo>1e-5;i++){
        const mid=(lo+hi)/2;
        if(property("T","P",mid,x)<t) lo=mid;
        else hi=mid;
      }
      dest.value=+((lo+hi)/2000).toFixed(6);
    }else{
      dest.value=+(property("T","P",$("pressure").valueAsNumber*1000,x)-273.15).toFixed(6);
    }
  }catch{dest.value=""}
}
function prepareInlet(s){
  if($("pressure").disabled) return; // RUNEV3 solves both inlet coordinates.
  if(s.mode==="pt") return;
  s.sat=property("T","P",s.pressure*1000,1)-273.15;
  if(evap){
    const actual=property("T","P",s.pressure*1000,s.xin)-273.15;
    if(Math.abs(actual-s.temp)>.0001) throw new RangeError("進口壓溫與乾度不一致，請重新輸入冷媒進口壓力。");
  }else{
    s.sh=s.temp-s.sat;
    if(s.sh<-.000001) throw new RangeError("冷媒進口溫度不得低於進口壓力對應的露點。");
    s.sh=Math.max(0,s.sh);
  }
}
// Use the same inlet state as the solver. RUNEV3 starts from its trial dew point.
let densityCache;
function inletDensity(){
  const x=$("xin").valueAsNumber;
  const p=$("pressure").disabled?
    property("P","T",Math.min($("sat").valueAsNumber+3.5,$("air").valueAsNumber-.01)+273.15,1):
    $("pressure").valueAsNumber*1000;
  const T=$("temp").valueAsNumber+273.15;
  const key=[fluidId(),evap,p,evap?x:T].join("|");
  if(densityCache?.key===key) return densityCache.rho;
  if(!(p>0)) throw new RangeError();
  let rho;
  if(evap){
    if(!(x>=0 && x<=.99)) throw new RangeError();
    rho=property("D","P",p,x);
  }else{
    const dew=property("T","P",p,1);
    if(!(T>=dew-1e-6)) throw new RangeError();
    rho=Math.abs(T-dew)<1e-6?property("D","P",p,1):cp.PropsSI("D","P",p,"T",T,fluidId());
  }
  if(!(rho>0 && rho<1e30)) throw new RangeError();
  densityCache={key,rho};
  return rho;
}
function syncFlow(){
  const volume=$("flowBasis").value==="volume";
  const input=volume?$("refVolume"):$("mass"),other=volume?$("mass"):$("refVolume");
  for(const field of [input,other]){
    field.disabled=field.closest("label").hidden=field===other;
  }
  const hint=$("flow-info");
  const initial=!$("estimate").checked && $("control").value!=="fixed";
  try{
    const rho=inletDensity();
    const value=input.valueAsNumber;
    const converted=volume?value*rho/3600:value*3600/rho;
    other.value=Number.isFinite(converted)?String(converted):"";
    const mass=$("mass").valueAsNumber;
    const error=volume && !(mass>=.0001 && mass<=100)?"換算後質量流率須介於 0.0001 至 100 kg/s。":"";
    input.setCustomValidity(error);
    other.setCustomValidity("");
    hint.textContent=(initial?"反求初值 · ":"")+"進口密度 "+Number(rho.toPrecision(7))+" kg/m³"+
      (error?" · "+error:Number.isFinite(converted)?" · "+Number(converted.toPrecision(7))+(volume?" kg/s":" m³/h"):"");
    return {rho,volume:$("refVolume").valueAsNumber,mass,initial,basis:$("flowBasis").value};
  }catch{
    other.value="";
    const error="無法換算流率，請檢查冷媒進口狀態。";
    $("refVolume").setCustomValidity(volume?error:"");
    hint.textContent=error;
    return null;
  }
}
function syncAirFlow(){
  const speed=$("airBasis").value==="speed";
  const flow=$("flow"),velocity=$("faceSpeed");
  const source=speed?velocity:flow,dest=speed?flow:velocity;
  source.disabled=source.closest("label").hidden=false;
  dest.disabled=dest.closest("label").hidden=true;
  const dims=["length","pt","across"];
  const valid=dims.every(id=>$(id).validity.valid);
  const area=valid?faceArea(Object.fromEntries(dims.map(id=>[id,$(id).valueAsNumber]))):NaN;
  const converted=speed?source.valueAsNumber*3600*area:source.valueAsNumber/3600/area;
  dest.value=Number.isFinite(converted)?String(converted):"";
  const error=speed && valid && velocity.value!=="" &&
    !(converted>=Number(flow.min) && converted<=Number(flow.max))?
    "換算後空氣進口風量須在 "+flow.min+" 至 "+flow.max+" m³/h 之間。":"";
  velocity.setCustomValidity(error);
  $("air-info").textContent=!valid?"請先確認有效管長、段距與每排管數。":
    error||"迎風面積 "+Number(area.toPrecision(7))+" m²"+
      (Number.isFinite(converted)?" · "+(speed?"空氣進口風量 ":"盤管面速 ")+Number(converted.toPrecision(7))+(speed?" m³/h":" m/s"):"");
}
function values(){
  syncAirFlow();
  const s={styleFin:$("styleFin").value,rifled:$("surfaceType").value==="rifled",mode:evap?"evap":!$("estimate").checked?"dew":"pt",fluid:$("fluid").value};
  for(const id of ["airHeat","airDrop","refHeat","refDrop","lossBasis"]) s[id]=$(id).value;
  for(const input of form.querySelectorAll("input[type=number]:enabled")) s[input.name]=input.valueAsNumber;
  s.mass=$("mass").valueAsNumber;
  s.flow=$("flow").valueAsNumber;
  if(!$("ncuts").value) delete s.ncuts;
  if(!$("dpLimit").value) delete s.dpLimit;
  return s;
}
// Validate the entire job, including fields outside the current tree node.
// Native constraints remain authoritative for each individual input.
function review(s,network,gridError){
  const issues=new Map();
  const add=(id,msg)=>{
    const field=$(id),index=panels.findIndex(panel=>panel.contains(field));
    if(index>=0 && !issues.has(index)) issues.set(index,{field,msg,index});
  };
  for(const field of form.querySelectorAll("input:invalid,select:invalid,textarea:invalid")){
    const label=field.closest("label")?.firstChild?.textContent.trim().split("\n")[0]||"輸入值";
    add(field.id,field.validity.customError?field.validationMessage:
      label+" "+(field.validity.valueMissing?"尚未填寫。":field.validity.stepMismatch?"須為整數。":
        field.min&&field.max?"須介於 "+field.min+" 與 "+field.max+"。":"格式有誤。"));
  }
  const val=id=>$(id).valueAsNumber;
  const count=s.rows*s.across;
  if(!$("staggered").checked) add("staggered","目前為比較圖。請切回錯列後計算。");
  const geometry=geometryIssue(s,network);
  if(geometry) add(...geometry);
  if(!s.flowInput&&cp&&!issues.has(solverIndex)) add($("temp").disabled?"sat":"temp","無法換算流率，請確認冷媒進口壓力與溫度。");
  if(!$("target").disabled&&!(val("target")>0)) add("target","出口目標須大於 0 K。");
  if(gridError&&!issues.size) add(gridError.id,gridError.message);
  const area=faceArea(s);
  const num=(v,unit)=>Number.isFinite(v)?Number(v.toPrecision(6))+" "+unit:"—";
  const checks=[
    [network?"實體接管":"代表迴路",num(count,"支")+" ／ "+num(s.paths,"路")],
    ["迎風面積",num(area,"m²")],["盤管面速",num(val("flow")/3600/area,"m/s")],
    ["進風狀態",num(val("air"),"°C")+" ／ "+num(val("rh"),"%")],
    [$("target").disabled?"冷媒流率":"流率初值",fluidLabel(s.fluid)+" · "+num(s.mass,"kg/s")]
  ];
  $("solve-check").innerHTML=checks.map(([label,value])=>`<dt>${label}</dt><dd>${value}</dd>`).join("");
  panels.forEach((panel,i)=>{
    const node=$("node-"+i);
    node.toggleAttribute("data-issue",issues.has(i));
    node.title=issues.get(i)?.msg||"";
  });
  const first=issues.values().next().value,fix=$("fix-input");
  fix.hidden=!first;
  if(first){
    fix.textContent=names[first.index]+" · "+first.msg;
    fix.onclick=()=>{
      $("node-"+first.index).click();
      if(first.field===$("airProfile")) $("air-profile-details").open=true;
      first.field.focus();
    };
  }
  runState(first?"輸入待修正":network&&!s.links?($("routes").value.trim()?"接管未完成":"求解時自動接管"):"尚未計算",first?"error":"");
  return first;
}
function runState(text,kind){
  $("run-state").textContent=text;
  $("run-state").dataset.kind=kind;
}
function invalidate(optimizing=false){
  let gridError,gridField="ncuts",layout,draft,shift=$("staggered").checked ? .5 : 0;
  const info=$("grid-info");
  delete info.dataset.cuts;
  const network=!$("estimate").checked,hasRoutes=!!$("routes").value.trim();

  $("dpLimit").disabled=!network;
  $("network-panel").hidden=!network;
  $("optimize").hidden=!network||!hasRoutes;
  $("go").textContent=network&&!hasRoutes?"優化接管並產生報告":"計算並產生報告";
  $("control-field").hidden=!network;
  $("iter4a-choice").hidden=$("iter4a-choice").disabled=evap;
  $("outlet-choice").hidden=$("outlet-choice").disabled=!evap;
  const targetMode=network && $("control").value!=="fixed";
  const outlet=targetMode && evap && $("control").value==="outlet";
  $("sat").disabled=$("sat").closest("label").hidden=!outlet;
  $("xin").disabled=$("xin").closest("label").hidden=!evap;
  const restoring=$("pressure").disabled && !outlet;
  for(const key of ["pressure","temp"]){
    const field=$(key);
    if(field.disabled!==outlet){
      if(outlet){field.dataset.fixed=field.value;field.value=""}
      else field.value=field.dataset.fixed;
    }
    field.disabled=outlet;
    field.placeholder=outlet?"反求":"";
    for(const button of field.closest(".number-row").querySelectorAll("button")) button.disabled=outlet;
  }
  if(restoring) syncEvap("pressure");
  $("boundary").textContent=outlet?"指定冷媒側出口露點，反求入口壓力與流量":"固定進口壓力";
  $("target-field").hidden=$("target-note").hidden=$("target").disabled=!targetMode;
  $("target-label").textContent=evap?"出口過熱度 K":"出口過冷度 K";
  $("grid-label").textContent=network?"實體接管":"代表迴路";
  $("ncuts").placeholder=network?"留空 · 每管 8 段":"自動 · 每迴路至少 128 段";
  $("ncuts-note").textContent=network?
    "實體網路合計最多 2,048 個基礎段。實算段數另計。":"留空自動設定基礎段數。邊界可細分至基礎段長的 1/256。";
  info.nextElementSibling.hidden=network;
  $("route-info").dataset.error="false";
  updateModels();
  const flowInput=syncFlow();
  const s=values();
  s.flowInput=flowInput;
  try{
    let grid;
    if(network){
      grid=tubeGrid(s.rows*s.across,s.ncuts??8);
      gridField="routes";
      const routes=$("routes").value;
      if(!optimizing) draft=routeDraft(routes,s);
      if(draft?.remaining){
        $("route-info").textContent=draft.owner.size?
          `已接 ${draft.owner.size} 支，剩餘 ${draft.remaining} 支。可繼續點選圖面管號。`:
          "管號留空時，求解器會比較最多 8 組接管，優先完成相變，再取換熱量較大者。指定管號則照原配置求解。";
      }else if(routes.trim()&&!optimizing){
        layout=parseRoutes(routes,s);
        const {links,paths,tail}=layout;
        s.links=links;
        $("route-info").textContent=evap?`共用 ${tail.length} 支入口管 · 第 ${tail.at(-1)} 管後分為 ${paths.length} 路`:`${paths.length} 條支路 · 匯入第 ${tail[0]} 管 · 共用 ${tail.length} 支尾管`;
      }else $("route-info").textContent=optimizing?"正在評估接管方案。":"實體接管需至少 2 路，並保留共用管。";
      s.airMix="enthalpy";
      s.airProfile=$("airProfile").value;
      if(targetMode){
        s.control=$("control").value;
        s.target=$("target").valueAsNumber;
      }
      gridField="airProfile";
      const dist=airDistribution(s);
      if(dist) shift=dist.shift/s.pt;
      if(dist) $("route-info").textContent+=` · 有效風場 ${+dist.H.toFixed(3)} mm`;
    }else grid=tubeGrid(s.rows*s.across/s.paths,s.ncuts);
    info.dataset.cuts=grid.perTube;
    info.textContent=s.length>0?
      `${grid.tubes} 管 × ${grid.perTube} 段 ＝ ${grid.steps} 段，每段 ${+(s.length/grid.perTube).toFixed(3)} mm。相界與乾濕交界自動細分。`:"請輸入有效管長。";
  }catch(error){
    gridError={message:error.message,id:gridField};
    info.textContent=error.message;
    if(network){
      $("route-info").textContent=error.message;
      $("route-info").dataset.error="true";
    }
  }
  $("stop-run").hidden=true;
  if($("go").disabled&&worker){unlockLoading();worker.terminate();worker=null;$("go").disabled=false}
  const issue=review(s,network,gridError);
  circuits.update({s,layout,draft,shift,estimate:!network,issue:issue?.msg});
  showCircuits(network&&!$("solver-panel").hidden);
  updateGuide();
  status.dataset.kind="";
  status.textContent="";
  $("alerts").replaceChildren();
  $("tag").textContent=fluidLabel($("fluid").value);
  $("print").hidden=true;
  current=null;
  showComparison();
  for(const region of [$("process"),results]){
    if(region.firstElementChild?.className==="empty-view") continue;
    region.innerHTML='<div class="empty-view"><strong>尚無計算結果</strong>確認工況與分段設定後，即可產生報告及逐段推導。<button>前往求解設定</button></div>';
    region.querySelector("button").onclick=()=>{$("node-"+solverIndex).click();$("go").focus()};
  }
  return {s,issue};
}
function fluidInfo(){
  const id=$("fluid").value;
  $("fluid-info").textContent=evap?"進口絕壓與溫度依「求解設定」的乾度連動。出口露點反求時由求解器決定進口壓溫。":
    ["R600","R245fa"].includes(id)?"建議使用 8 迴路以降低壓降。":
    id==="R718"?"蒸氣範例：露點 105 °C、0.009 kg/s、16 迴路。":
    ["R23","R744"].includes(id)?"僅支援次臨界冷凝。範例：進風 6 °C、露點 15 °C。":
    "請輸入絕對壓力。進口溫度須不低於該壓力下的冷媒露點。";
}
function switchDuty(next){
  if(next===evap) return;
  if(evap!==undefined) snapshots.set(evap,[...form.querySelectorAll("input,select,textarea")].map(el=>[el.id,["checkbox","radio"].includes(el.type)?el.checked:el.disabled && el.dataset.fixed!=null?el.dataset.fixed:el.value]));
  clearTrials();
  evap=next;
  $("network-note").textContent=evap?"共用入口管後分流一次，逐管計算乾濕面與除濕。":"冷媒進口須為飽和或過熱蒸氣，各支路一次匯入共同尾管。";
  $("route-label").textContent=evap?"實體管號 · 首行為共用入口管，後續每行一條支路":"實體管號 · 每行一條支路，最後一行為共同尾管";
  $("refHeat").replaceChildren(...(evap?["jung","gw"]:["shah","traviss"]).map(key=>new Option(studies[key].name,key)));
  $("evaporator").setAttribute("aria-pressed",evap);
  $("condenser").setAttribute("aria-pressed",!evap);
  $("coil").dataset.duty=evap?"evap":"cond";
  $("pressure").disabled=$("temp").disabled=false;
  const state=snapshots.get(evap);
  if(state){
    for(const [k,v] of state) $(k)[["checkbox","radio"].includes($(k).type)?"checked":"value"]=v;
  }else{
    form.reset();

    if(evap) for(const [key,v] of Object.entries(evapDefaults)) $(key).value=v;
  }
  document.querySelector('[data-page="input"]').click();
  fluidInfo();
  invalidate();
}
$("evaporator").onclick=()=>switchDuty(true);
let previousRoute;
function clearTrials(){
  previousRoute=undefined;
  $("undo-route").hidden=$("route-trials").hidden=true;
  $("route-trials").replaceChildren();
}
function applyRoutes({best,trials}){
  previousRoute=$("routes").value;
  $("routes").value=best.text;
  invalidate();
  const root=$("route-trials");
  root.hidden=false;
  $("undo-route").hidden=previousRoute===best.text;
  const title=document.createElement("strong"),summary=document.createElement("p");
  title.textContent="已套用 "+best.name;
  summary.textContent=best.phase+" · 分流比 "+best.shares.map(x=>Number((x*100).toFixed(2))+"%").join(" / ");
  const table=document.createElement("table");
  table.innerHTML="<thead><tr><th>配置</th><th>kW</th><th>kPa</th></tr></thead>";
  const body=table.createTBody();
  for(const t of trials){
    const row=body.insertRow();
    row.classList.toggle("selected",t.name===best.name);
    row.insertCell().textContent=t.name;
    if(t.error){
      const cell=row.insertCell();
      cell.colSpan=2;
      const details=document.createElement("details");
      details.innerHTML="<summary>未通過</summary>";
      details.append(t.error);
      cell.append(details);
    }else{
      row.cells[0].append(document.createElement("br"),t.phase);
      row.insertCell().textContent=t.q.toFixed(3);
      row.insertCell().textContent=(t.dp/1000).toFixed(3);
    }
  }
  root.replaceChildren(title,summary,table);
}
$("undo-route").onclick=()=>{
  $("routes").value=previousRoute;
  clearTrials();
  invalidate();
  status.textContent="已還原優化前的接管。";
};
$("optimize").onclick=()=>startRun(true);
$("condenser").onclick=()=>switchDuty(false);
form.oninput=event=>{
  clearTrials();
  if(["fluid","pressure","temp","xin"].includes(event.target.id)) syncEvap(event.target.id);
  if(event.target===$("fluid")) fluidInfo();
  if(event.target===$("control") && evap && $("control").value!=="fixed" && $("ncuts").value==="1")
    $("ncuts").value="4";
  invalidate();
};

$("print").onclick=()=>window.print();
// One reference per duty, scoped to this page. Only the current report
// retains its trace, and edits immediately revoke the download action.
const references=new Map();
let current;
function showComparison(){
  const base=references.get(evap);
  $("report-tools").hidden=!current;
  $("comparison").hidden=!base;
  $("pin-case").textContent=base?"更新基準":"設為基準";
  $("pin-case").disabled=current?.rows===base;
  $("csv").onclick=null;
  if(current){
    const {r,s,rows}=current;
    $("csv").onclick=()=>{
      const blob=new Blob([caseCsv(rows,base,r)],{type:"text/csv;charset=utf-8"});
      const link=document.createElement("a");
      link.href=URL.createObjectURL(blob);
      link.download="coil-"+(evap?"evaporator":"condenser")+"-"+s.fluid+".csv";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
  }
  const table=$("case-table");
  table.replaceChildren();
  if(!base) return;
  const saved=new Map(base.map(([name,,v])=>[name,v]));
  $("base-info").textContent="基準 · "+saved.get("冷媒種類")+" ／ "+saved.get("總換熱量").toFixed(3)+" kW";
  if(!current||current.rows===base){
    table.textContent="已保留這組數據。修改參數並重新計算，即可比較差值。重新整理頁面會清除基準。";
    return;
  }
  const fmt=v=>v==null?"—":typeof v==="number"?String(+v.toPrecision(6)):v;
  const rows=compareRows(current.rows,base).filter(([name,,v,ref])=>v!==ref||
    ["總換熱量","空氣側壓降","冷媒側壓降","出風溫度","出口相態"].includes(name));
  const t=document.createElement("table");
  t.innerHTML="<thead><tr><th>項目</th><th>基準</th><th>本次</th><th>差值</th></tr></thead>";
  const body=t.createTBody();
  for(const [name,unit,value,ref,diff] of rows){
    const tr=body.insertRow();
    for(const text of [name+(unit?" "+unit:""),fmt(ref),fmt(value),(diff>0?"+":"")+fmt(diff)])
      tr.insertCell().textContent=text;
  }
  table.append(t);
}
$("pin-case").onclick=()=>{
  references.set(evap,current.rows);
  showComparison();
};
$("clear-case").onclick=()=>{references.delete(evap);showComparison()};
function render(r,s){
  const notice=[],risks=[];
  for(const msg of r.warnings) (/外推|未達|未完全|超過|低流量|層流/.test(msg)?risks:notice).push(msg);
  $("alerts").replaceChildren();
  for(const [title,items,kind] of [["適用限制",risks,"warn"],["模型假設",notice,"model-note"]]){
    if(!items.length) continue;
    const line=document.createElement("p"),label=document.createElement("b");
    line.className=kind;
    label.textContent=title;
    line.append(label,items.join(" "));
    $("alerts").append(line);
  }
  if(s.links){
    circuits.publish(r.shares);
    const views=networkViews(r,s);
    renderNetworkProcess($("process"),r,s,views.process);
    results.innerHTML=views.report;
    $("map-field").onchange=e=>{$("map-plot").innerHTML=tubeMap(r,s,e.target.value)};
    $("map-plot").onclick=e=>{
      const cell=e.target.closest("[data-tube]");
      if(!cell) return;
      document.querySelector('[data-page="process"]').click();
      const tube=$("physical-tube");
      tube.value=cell.dataset.tube;
      tube.dispatchEvent(new Event("change"));
      tube.focus({preventScroll:true});
      tube.closest(".calc-picker").scrollIntoView({block:"start"});
    };
  }else{
    renderProcess($("process"),r,s);
    results.innerHTML=reportHTML(r,s);
  }
  current={r,s,rows:caseRows(r,s)};
  showComparison();
  const incomplete=evap?r.phase!=="過熱蒸氣":r.phase!=="液態";
  runState(!r.summary.pass?"熱平衡待檢查":incomplete?"已收斂 · "+r.phase:"已收斂",!r.summary.pass||incomplete?"warn":"ok");
  $("print").hidden=false;
}
$("stop-run").onclick=()=>{
  invalidate();
  status.textContent="已停止計算，輸入條件已保留。";
  $("go").focus();
};
form.onsubmit=e=>{
  e.preventDefault();
  if($("go").disabled || $("go").closest("[hidden]")) return;
  startRun(!$("estimate").checked&&!$("routes").value.trim());
};
function startRun(optimize){
  if($("go").disabled) return;
  const {s,issue}=invalidate(optimize);
  if(issue){
    status.dataset.kind="error";
    status.textContent=issue.msg;
    $("fix-input").click();
    return;
  }
  if(!$("estimate").checked&&!s.links&&!optimize){
    status.textContent="接管尚未完成。請補齊管號或選擇重新優化接管。";
    $("routes").focus();
    return;
  }
  if(optimize){
    if($("estimate").checked) return;
    s.optimize=true;
    s.existing=$("routes").value;
  }
  try{prepareInlet(s)}catch(error){selectPanel(4);status.dataset.kind="error";status.textContent=error.message;return}
  $("go").disabled=true;
  runState("計算中…","loading");
  $("stop-run").textContent=optimize?"停止優化":s.target==null?"停止計算":"停止反求";
  $("stop-run").hidden=false;
  $("busy-message").textContent=optimize?"優化接管中…":"計算中...";
  $("busy-progress").textContent="";
  lockLoading();
  status.dataset.kind="loading";
  $("print").hidden=true;
  $("process").textContent=results.textContent=status.textContent="正在求解物性與分段熱平衡…";
  function finish({result,error,progress,ready,optimization}){
    if(ready){clearTimeout(loadTimer);return}
    if(progress){
      if(progress.final){
        $("busy-message").textContent="計算最佳候選並產生報告…";
        $("busy-progress").textContent=progress.name;
        return;
      }
      status.textContent=progress.candidate&&!progress.pass&&!progress.i?"":progress.pass?
        `逐管迭代第 ${progress.pass} 輪 · 支路末壓偏差 ${progress.error.toFixed(2)} Pa · 風溫變化 ${progress.drift.toPrecision(3)} K`:
        progress.outer?`流量第 ${progress.outer} 輪 · 壓力第 ${progress.inner} 輪 · 試算 ${progress.i} 次 · ${progress.mass.toFixed(6)} kg/s`:`反求第 ${progress.i} 輪 · 冷媒流率 ${progress.mass.toFixed(6)} kg/s`;
      if(progress.candidate){
        const detail=progress.pass||progress.i?" · "+status.textContent:"";
        status.textContent=`候選 ${progress.candidate} / ${progress.count} · ${progress.name}`+detail;
      }
      $("busy-progress").textContent=status.textContent;
      return;
    }
    unlockLoading();
    $("stop-run").hidden=true;
    $("go").disabled=false;
    if(optimization){
      applyRoutes(optimization);
      s.links=optimization.best.links;
    }
    if(error){invalidate();runState("未完成","error")}
    status.dataset.kind=error?"error":"";
    status.textContent=error||"計算完成";
    if(error) $("alerts").textContent=$("process").textContent=results.textContent=error;
    if(result){
      updateGuide(s.links?{...result,g:{dpAir:result.dpAir}}:result);
      render(result,result.control?{...s,mass:result.mass}:s);
      const reportTab=document.querySelector('[data-page="report"]');
      reportTab.click();
      reportTab.focus({preventScroll:true});
      reportTab.parentElement.scrollIntoView({block:"nearest"});

    }
  }
  try{
    if(!worker){
      worker=createWorker();
      lockLoading(()=>{
        worker.terminate();
        worker=null;
        finish({error:"CoolProp 載入逾時，請重新計算。"});
      });
    }
    worker.onmessage=e=>finish(e.data);
    worker.onerror=()=>{worker.terminate();worker=null;finish({error:"無法載入計算模組，請透過 HTTP 或 HTTPS 開啟頁面。"})};
    worker.postMessage(s);
  }catch{finish({error:"請透過 HTTP 或 HTTPS 開啟頁面。"})}
}
switchDuty(false);
// Do not expose a half-initialized form while the local WASM is loading.
form.inert=true;
form.setAttribute("aria-busy","true");
status.textContent="載入 CoolProp 物性模組…";
try{
  const timeout=new Promise((_,reject)=>lockLoading(()=>reject(new Error("CoolProp timeout"))));
  cp=await Promise.race([init(),timeout]);
  invalidate();
}catch{
  runState("物性模組未就緒","error");
  $("go").disabled=true;
  status.textContent="CoolProp 載入失敗，請重新整理頁面。";
  status.dataset.kind="error";
}finally{
  unlockLoading();
  form.inert=false;
  form.removeAttribute("aria-busy");
}
