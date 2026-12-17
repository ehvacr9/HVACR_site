import {airDistribution} from "./coil-airflow.js";
import {renderProcess,renderNetworkProcess} from "./coil-process.js?v=14";
import {groups,fluids,fluidLabel,tubeGrid} from "./coil-model.js?v=23";
import {parseRoutes,evap6,cond12,networkViews} from "./coil-network.js?v=10";

import {connectGuide} from "./coil-guide.js?v=23";

import {reportHTML} from "./coil-report.js?v=11";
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
  rows:"Depth Rows",across:"Tubes per Row",paths:"Number of Circuits",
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
function updateModels(){
  for(const [id,key] of [["airHeat","j"],["airDrop","f"]]){
    const custom=$(id).value==="power",panel=$(key+"Params");
    panel.hidden=!custom;
    for(const input of panel.querySelectorAll("input")) input.disabled=!custom;
    $(key+"Hint").textContent=custom?key+" = C × Reᵐ。採領口外徑與最大質量通量，請填入實驗係數。m = 0 時為定值。":
      key==="j"?"依鰭片資料選用 Airhtc.for 的熱傳因子。":"所有片型均以平片估算，非 EVAP-COND 壓降輸出。";
  }
  $("refHint").textContent=evap?"兩相沸騰，乾度超過 0.8 向氣相插值。Gungor–Winterton 採高 Fr 近似。":"兩相冷凝，低於 0.1 及高於 0.95 乾度時向單相插值。";
}
function values(){
  const s={styleFin:$("styleFin").value,rifled:$("surfaceType").value==="rifled",mode:$("mode").value,fluid:$("fluid").value};
  for(const id of ["airHeat","airDrop","refHeat","refDrop"]) s[id]=$(id).value;
  for(const input of form.querySelectorAll("input:enabled")) s[input.name]=input.valueAsNumber;
  if(!$("ncuts").value) delete s.ncuts;
  return s;
}
function invalidate(){
  const info=$("grid-info");
  const network= $("routing").value==="network";

  $("routing-editor").hidden=!network;
  $("balance-field").hidden=$("control-field").hidden=!network;
  $("iter4a-choice").hidden=$("iter4a-choice").disabled=$("cond12-target").hidden=evap;
  $("outlet-choice").hidden=$("outlet-choice").disabled=!evap;
  const targetMode=network && $("control").value!=="fixed";
  const outlet=targetMode && evap && $("control").value==="outlet";
  $("boundary").textContent=outlet?"指定冷媒側出口露點，反求入口壓力與流量":"固定入口露點";
  $("target-field").hidden=$("target-note").hidden=$("target").disabled=!targetMode;
  $("target-label").textContent=evap?"出口過熱度 K":"出口過冷度 K";
  $("grid-label").textContent=network?"實體接管":"代表迴路";
  $("ncuts").placeholder=network?"留空 · 每管 8 段":"自動 · 每迴路至少 128 段";
  $("ncuts").closest("div").querySelector("small").textContent=network?
    "實體網路合計最多 2,048 個基礎段。實算段數另計。":"留空自動設定基礎段數。邊界可細分至基礎段長的 1/256。";
  info.nextElementSibling.hidden=network;
  $("route-info").dataset.error="false";
  try{
    const s=values();
    let grid;
    if(network){
      const {links,paths,tail}=parseRoutes($("routes").value,s);
      $("route-info").textContent=evap?`共用 ${tail.length} 支入口管 · 第 ${tail[0]} 管後分為 ${paths.length} 路`:`${paths.length} 條支路 · 匯入第 ${tail[0]} 管 · 共用 ${tail.length} 支尾管`;
      const dist=airDistribution({...s,airProfile:$("airProfile").value});
      if(dist) $("route-info").textContent+=` · 有效風場 ${+dist.H.toFixed(3)} mm`;
      grid=tubeGrid(links.length,s.ncuts??8);
    }else grid=tubeGrid(s.rows*s.across/s.paths,s.ncuts);
    info.textContent=s.length>0?
      `${grid.tubes} 管 × ${grid.perTube} 段 ＝ ${grid.steps} 段，每段 ${+(s.length/grid.perTube).toFixed(3)} mm。相界與乾濕交界自動細分。`:"請輸入有效管長。";
  }catch(error){
    info.textContent=error.message;
    if(network){
      $("route-info").textContent=error.message;
      $("route-info").dataset.error="true";
    }
  }
  updateModels();
  $("stop-run").hidden=true;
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
  $("sat").closest("label").firstElementChild.textContent=outlet?"目標出口露點":evap?"蒸發露點":"冷凝露點";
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
  if(!example) snapshots.set(evap,[...form.querySelectorAll("input,select,textarea")].map(el=>[el.id,el.value]));
  evap=next;
  $("network-note").textContent=evap?"共用入口管後分流一次，逐管計算乾濕面與除濕。":"露點＋過熱度入口，各支路一次匯入共同尾管。";
  $("route-label").textContent=evap?"實體管號 · 首行為共用入口管，後續每行一條支路":"實體管號 · 每行一條支路，最後一行為共同尾管";
  $("cond12").textContent=evap?"載入 EVAP6n 接管與工況":"COND12n · 固定流量";
  $("balance").replaceChildren(...(evap?
    [["balfl2","BALFL2 · 模式 6"],["balfl5","BALFL5 · 分流對照"]]:
    [["balfl6","EVAP-COND · BALFL1 / BALFL6"],["quadratic","平方根法 · 舊版對照"]]
  ).map(([k,v])=>new Option(v,k)));
  $("refHeat").replaceChildren(...(evap?
    [["jung","Jung–Didion (1989)"],["gw","Gungor–Winterton (1987)"]]:
    [["shah","Shah (1979)"],["traviss","Traviss et al."]]
  ).map(([value,title])=>new Option(title,value)));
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
function loadNetworkExample(preset){
  form.reset();
  for(const [id,value] of Object.entries(preset)) $(id).value=value;
  fluidInfo();
  invalidate();
}
$("cond12").onclick=()=>loadNetworkExample(evap?evap6:cond12);
$("cond12-target").onclick=()=>loadNetworkExample({...cond12,mass:250/3600,control:"iter4a",target:5});
$("condenser").onclick=()=>switchDuty(false);
$("example").onclick=$("restore").onclick=()=>switchDuty(evap,true);
form.oninput=event=>{
  if(event.target===$("fluid")) fluidInfo();
  if(event.target===$("control") && evap && $("control").value!=="fixed" && $("ncuts").value==="1")
    $("ncuts").value="4";
  invalidate();
};

$("print").onclick=()=>window.print();
function render(r,s){
  $("alerts").innerHTML=r.warnings.map(msg=>`<p class="warn">${msg}</p>`).join("");
  if(s.links){
    const views=networkViews(r,s);
    renderNetworkProcess($("process"),r,s,views.process);
    results.innerHTML=views.report;
  }else{
    renderProcess($("process"),r,s);
    results.innerHTML=reportHTML(r,s);
  }
  $("print").hidden=false;
}
$("stop-run").onclick=()=>{
  invalidate();
  status.textContent="已停止反求，輸入條件已保留。";
  $("go").focus();
};
form.onsubmit=e=>{
  e.preventDefault();
  if($("go").disabled) return;
  const s=values();
  if($("routing").value==="network"){
    try{
      s.links=parseRoutes($("routes").value,s).links;
      s.airProfile=$("airProfile").value;
      airDistribution(s);
      s.airMix="enthalpy";
      s.balance=$("balance").value;
      if($("control").value!=="fixed"){
        s.control=$("control").value;
        s.target=$("target").valueAsNumber;
        if(!(s.target>0)){
          status.dataset.kind="error";
          status.textContent="出口目標須大於 0 K。";
          $("target").focus();
          return;
        }
      }
    }
    catch(error){
      status.dataset.kind="error";
      status.textContent=error.message;
      $(s.links?"airProfile":"routes").focus();
      return;
    }
  }
  if($("pattern").value!=="staggered" || $("slabs").value!=="1"){
    status.dataset.kind="error";
    status.textContent="目前為比較圖。請切回錯列及 1 Slab 後計算。";
    return;
  }
  $("go").disabled=true;
  $("stop-run").hidden=s.target==null;
  status.dataset.kind="loading";
  $("print").hidden=true;
  $("process").textContent=results.textContent=status.textContent="正在求解物性與分段熱平衡…";
  function finish({result,error,progress}){
    if(progress){
      status.textContent=progress.outer?`流量第 ${progress.outer} 輪 · 壓力第 ${progress.inner} 輪 · 試算 ${progress.i} 次 · ${progress.mass.toFixed(6)} kg/s`:`反求第 ${progress.i} 輪 · 冷媒流率 ${progress.mass.toFixed(6)} kg/s`;
      return;
    }
    $("stop-run").hidden=true;
    $("go").disabled=false;
    if(error) invalidate();
    status.dataset.kind=error?"error":"";
    status.textContent=error||"計算完成";
    if(error) $("alerts").textContent=$("process").textContent=results.textContent=error;
    if(result){
      updateGuide(s.links?{...result,g:{dpAir:result.dpAir},
        margin:result.phase==="兩相"?null:result.phase==="液態"?result.margin:result.tout-result.dewOut}:result);
      render(result,result.control?{...s,mass:result.mass}:s);
      const reportTab=document.querySelector('[data-page="report"]');
      reportTab.click();
      reportTab.focus({preventScroll:true});
      reportTab.parentElement.scrollIntoView({block:"start"});

    }
  }
  try{
    worker??=new Worker(new URL("./coil-worker.js?v=23",import.meta.url),{type:"module"});
    worker.onmessage=e=>finish(e.data);
    worker.onerror=()=>{worker.terminate();worker=null;finish({error:"無法載入計算模組，請透過 HTTP 或 HTTPS 開啟頁面。"})};
    worker.postMessage(s);
  }catch{finish({error:"請透過 HTTP 或 HTTPS 開啟頁面。"})}
};
switchDuty(false,true);
