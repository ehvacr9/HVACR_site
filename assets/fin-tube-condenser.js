import {renderProcess} from "./coil-process.js?v=4";
import {groups,fluids,fluidLabel} from "./coil-model.js?v=9";

import {connectGuide} from "./coil-guide.js?v=12";

import {reportHTML} from "./coil-report.js?v=6";
const $=id=>document.getElementById(id);
const form=$("coil"), status=$("status"), results=$("results");
let worker,evap=false;
const snapshots=new Map();
const views=document.querySelectorAll(".views button");
for(const button of views){
  button.onclick=()=>{
    const page=button.dataset.page;
    $("workspace").dataset.view=page;
    results.hidden=page!=="report";
    $("process").hidden=page!=="process";
    $("view-title").textContent=`${page==="process"?"計算過程":"計算結果"} · ${evap?"蒸發器":"冷凝器"}`;
    for(const item of views) item.setAttribute("aria-pressed",item===button);
  };
}
const integers=["rows","paths","across"];
const terms={
  rows:"Depth Rows",across:"Tubes per Row",paths:"Parallel Circuits",
  pt:"Transverse Tube Pitch (Pt)",pl:"Longitudinal Row Pitch (Pl)",
  od:"Tube Outer Diameter (Do)",id:"Tube Inner Diameter (Di)",
  length:"Effective Tube Length (L)",kt:"Tube Thermal Conductivity",
  fp:"Fin Pitch",th:"Fin Thickness",kf:"Fin Thermal Conductivity",
  pattern:"Tube Arrangement",styleFin:"Fin Type",slabs:"Parallel Slabs"
};
const subtitle=term=>term?`<small class="term" lang="en">${term}</small>`:"";
function parameterCard(index){
  const [name,fields,title]=groups[index];
  return `<div class="parameter-card" data-group="${index}"><div class="fields-column"><h3>${name}${subtitle(title)}</h3><div class="pair">
  ${index===1?`<label>工質<select id="fluid">${fluids.map(f=>`<option value="${f}">${fluidLabel(f)}</option>`).join("")}</select></label>
  <label>回彎模型<select id="bendModel"><option value="hermes">EVAP-COND</option><option value="manual">固定 K</option></select></label>
  <label>入口條件<select id="mode"><option value="dew">露點＋過熱度</option><option hidden value="evap">露點＋乾度</option><option value="pt">壓力＋溫度</option></select></label>`:""}
  ${fields.map(([k,label,u,v,min,max,mode])=>`<label data-mode="${mode||""}"><span>${label}${subtitle(terms[k])}</span><span class="entry">
    <input id="${k}" name="${k}" type="number" required step="${integers.includes(k)?1:"any"}" min="${min}" max="${max}" value="${v}" title="${min} – ${max} ${u}"><small>${u}</small></span></label>`).join("")}
  ${index===3?`<label>管內表面<select id="surfaceType"><option value="smooth">光管</option><option value="rifled">內螺紋管</option></select></label>`:""}
  ${index===2?`<label><span>排列比較${subtitle(terms.pattern)}</span><select id="pattern"><option value="staggered">錯列</option><option value="inline">順排</option></select></label>`:""}
  ${index===4?`<label><span>鰭片型式${subtitle(terms.styleFin)}</span><select id="styleFin"><option value="plain">平片</option><option value="wave">波浪片</option><option value="slit">切縫片</option><option value="louver">開窗片</option></select></label>
  `:""}${index===2?`<label><span>區段示意${subtitle(terms.slabs)}</span><select id="slabs">${[1,2,3,4].map(n=>`<option value="${n}">${n} Slab${n===1?"":"s"}</option>`).join("")}</select></label>`:""}
  </div>${index===2 || index===4?"<small>排列與區段僅供圖解比較。計算採錯列、單區段。</small>":""}${index===1?'<small id="fluid-info"></small>':""}</div></div>`;
}
$("spec-fields").innerHTML=[2,3,4].map(parameterCard).join("");
$("condition-fields").innerHTML=[0,1].map(parameterCard).join("");

const updateGuide=connectGuide();
function values(){
  const s={styleFin:$("styleFin").value,bendModel:$("bendModel").value,rifled:$("surfaceType").value==="rifled",mode:$("mode").value,fluid:$("fluid").value};
  for(const input of form.querySelectorAll("input:enabled")) s[input.name]=input.valueAsNumber;
  return s;
}
function invalidate(){
  if($("go").disabled){worker?.terminate();worker=null;$("go").disabled=false}
  for(const label of form.querySelectorAll("[data-mode]")){
    label.hidden=!!label.dataset.mode && label.dataset.mode!==$("mode").value &&
      !(evap && label.querySelector("#sat"));
    label.querySelector("input").disabled=label.hidden;
  }
  updateGuide();
  status.dataset.kind="";
  status.textContent="";
  $("alerts").replaceChildren();
  $("sat").closest("label").firstElementChild.textContent=evap?"蒸發露點":"冷凝露點";
  $("tag").textContent=fluidLabel($("fluid").value);
  $("print").hidden=true;
  $("process").textContent=results.textContent="請至「輸入」分頁按「計算並產生報告」。";
}
function fluidInfo(){
  const id=$("fluid").value;
  $("fluid-info").textContent=evap?"輸入蒸發露點與入口乾度（0–0.99），不含結霜。":
    ["R600","R245fa"].includes(id)?"建議使用 8 迴路以降低壓降。":
    id==="R718"?"蒸氣範例：露點 105 °C、0.009 kg/s、16 迴路。":
    ["R23","R744"].includes(id)?"僅支援次臨界冷凝。範例：進風 6 °C、露點 15 °C。":
    "冷凝露點為飽和蒸氣溫度。混合冷媒另列泡點與溫度滑移。";
}
function switchDuty(next,example=false){
  if(!example && next===evap) return;
  if(!example) snapshots.set(evap,[...form.querySelectorAll("input,select")].map(el=>[el.id,el.value]));
  evap=next;
  $("evaporator").setAttribute("aria-pressed",evap);
  $("condenser").setAttribute("aria-pressed",!evap);
  $("mode").disabled=evap;
  const state=example?null:snapshots.get(evap);
  if(state){
    for(const [k,v] of state) $(k).value=v;
  }else{
    form.reset();
    $("mode").value=evap?"evap":"dew";
    if(evap){
      $("fluid").value="R410A";
      $("sat").value=7;
      $("paths").value=8;
      $("mass").value=.06;
      $("air").value=27;
      $("rh").value=50;
    }
  }
  document.querySelector('[data-page="input"]').click();
  fluidInfo();
  invalidate();
}
$("evaporator").onclick=()=>switchDuty(true);
$("condenser").onclick=()=>switchDuty(false);
$("example").onclick=$("restore").onclick=()=>switchDuty(evap,true);
form.oninput=event=>{
  if(event.target===$("fluid")) fluidInfo();
  invalidate();
};

$("print").onclick=()=>window.print();
function render(r,s){
  $("alerts").innerHTML=r.warnings.map(msg=>`<p class="warn">${msg}</p>`).join("");
  renderProcess($("process"),r,s);
  results.innerHTML=reportHTML(r,s);
  $("print").hidden=false;
}
form.onsubmit=e=>{
  e.preventDefault();
  if($("go").disabled) return;
  const s=values();
  if($("pattern").value!=="staggered" || $("slabs").value!=="1"){
    status.dataset.kind="error";
    status.textContent="目前為比較圖。請切回錯列及 1 Slab 後計算。";
    return;
  }
  $("go").disabled=true;
  status.dataset.kind="loading";
  $("print").hidden=true;
  $("process").textContent=results.textContent=status.textContent="正在求解物性與分段熱平衡…";
  function finish({result,error}){
    $("go").disabled=false;
    if(error) invalidate();
    status.dataset.kind=error?"error":"";
    status.textContent=error||"計算完成";
    if(error) $("alerts").textContent=$("process").textContent=results.textContent=error;
    if(result){
      updateGuide(result);
      render(result,s);
      const reportTab=document.querySelector('[data-page="report"]');
      reportTab.click();
      reportTab.focus({preventScroll:true});
      reportTab.parentElement.scrollIntoView({block:"start"});

    }
  }
  try{
    worker??=new Worker(new URL("./coil-worker.js?v=6",import.meta.url),{type:"module"});
    worker.onmessage=e=>finish(e.data);
    worker.onerror=()=>{worker.terminate();worker=null;finish({error:"無法載入計算模組，請透過 HTTP 或 HTTPS 開啟頁面。"})};
    worker.postMessage(s);
  }catch{finish({error:"請透過 HTTP 或 HTTPS 開啟頁面。"})}
};
switchDuty(false,true);