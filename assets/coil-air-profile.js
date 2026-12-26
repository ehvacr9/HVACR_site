import {airDistribution,profileLines} from "./coil-airflow.js?v=3";

// One draft per duty, stored in the existing HX text field. Both editors
// write the same profile. Uniform mode ignores it without erasing the draft.
export function connectAirProfile($){
  const mode=$("airProfileMode"),raw=$("airProfile"),editor=$("profile-editor");
  const table=$("profile-table"),points=$("profile-points"),add=$("profile-add");
  const height=$("profileHeight"),start=$("profileStart"),preview=$("profile-preview");
  const priorEstimate=new Map();
  let focusTarget=raw;
  const rows=()=>[...points.children];
  const pair=row=>[...row.querySelectorAll("input")];
  const emit=()=>mode.dispatchEvent(new Event("input",{bubbles:true}));
  const round=v=>Number(v.toFixed(3));

  function write(){
    const data=[[height,start],...rows().map(pair)];
    raw.value=data.map(fields=>{
      const values=fields.map(f=>f.value);
      return values.join(values.includes("")?",":" ");
    }).join("\n");
  }
  function drawRows(data){
    points.replaceChildren();
    data.forEach(([y,v],i)=>{
      const row=document.createElement("div");
      row.className="profile-row";
      row.innerHTML='<span>'+(i+1)+'</span><input type="number" step="any" aria-label="測點 '+(i+1)+' 位置 mm">'+
        '<input type="number" step="any" aria-label="測點 '+(i+1)+' 風速 m/s">'+
        '<button type="button" aria-label="移除測點 '+(i+1)+'">×</button>';
      const [position,speed]=pair(row);
      position.value=y;
      speed.value=v;
      const remove=row.querySelector("button");
      remove.disabled=data.length===1;
      remove.onclick=()=>{
        const values=rows().map(r=>pair(r).map(f=>f.value));
        values.splice(i,1);
        drawRows(values);
        write();
        emit();
        pair(points.children[Math.min(i,values.length-1)])[0].focus();
      };
      points.append(row);
    });
    add.disabled=data.length>=16;
    $("profile-count").textContent=data.length+" / 16 點";
  }
  function load(){
    if(mode.value!=="table") return;
    const data=profileLines(raw.value);
    // Never truncate invalid pasted data or turn a non-number into a zero.
    if(data.length>17||data.some(p=>p.length!==2||p.some(v=>v&&!Number.isFinite(Number(v))))){
      mode.value="raw";
      return;
    }
    const numeric=values=>values.map(v=>v===""?"":String(Number(v)));
    [height.value,start.value]=numeric(data.shift()??["",""]);
    drawRows(data.length?data.map(numeric):[["",""],["",""]]);
  }
  add.onclick=()=>{
    drawRows([...rows().map(r=>pair(r).map(f=>f.value)),["",""]]);
    write();
    emit();
    pair(points.lastElementChild)[0].focus();
  };
  table.addEventListener("input",write);
  mode.addEventListener("input",load);
  raw.addEventListener("input",()=>{mode.value="raw"});
  points.addEventListener("paste",e=>{
    if(e.target!==points.querySelector("input")) return;
    const text=e.clipboardData.getData("text/plain").trim();
    if(!text||!/[\s,，]/.test(text)) return;
    e.preventDefault();
    raw.value=[height.value+","+start.value,text].join("\n");
    emit();
  });

  function show(duty){
    const active=mode.value!=="uniform",estimate=$("estimate");
    // A representative circuit cannot take different inlet flows by height.
    // Preserve the manual choice independently for condenser and evaporator.
    if(active){
      if(!priorEstimate.has(duty)) priorEstimate.set(duty,estimate.checked);
      estimate.checked=false;
    }else if(priorEstimate.has(duty)){
      estimate.checked=priorEstimate.get(duty);
      priorEstimate.delete(duty);
    }
    estimate.disabled=active;
    $("measured-note").hidden=!active;
    editor.hidden=!active;
    $("air-profile-help").hidden=active;
    table.hidden=!active||mode.value!=="table";
    $("profile-bulk").hidden=!active||mode.value!=="raw";
    for(const control of table.querySelectorAll("input,.number-arrows button")) control.disabled=table.hidden;
    raw.disabled=!active||mode.value!=="raw";
    preview.replaceChildren();
    preview.removeAttribute("data-error");
    editor.querySelector("[aria-invalid]")?.removeAttribute("aria-invalid");
  }

  function evaluate(s){
    if(mode.value==="uniform") return null;
    const frame=round(s.across*s.pt+6),d=round(s.pt/4+3);
    const example=[round(frame*.2),round(frame*.8)];
    height.placeholder="例 "+frame;
    start.placeholder="例 "+d;
    raw.placeholder=frame+" "+d+"\n"+example[0]+" 1.5\n"+example[1]+" 2.5";
    rows().slice(0,2).forEach((r,i)=>{
      const [y,v]=pair(r);
      y.placeholder="例 "+example[i];
      v.placeholder="例 "+(1.5+i);
    });
    s.airProfile=raw.value;
    let dist;
    try{
      dist=airDistribution(s);
      if(!dist) throw new RangeError("請輸入外框尺寸及量測資料，沒有資料時請選均勻進風。");
    }catch(error){
      preview.textContent=error.message;
      preview.dataset.error="true";
      const target=error.row?points.children[error.row-1]?.querySelectorAll("input")[error.column]:[height,start][error.column??0];
      focusTarget=table.hidden?raw:target??height;
      focusTarget.setAttribute("aria-invalid","true");
      throw error;
    }
    // Group the actual first-row tube flow fractions at the middle tube
    // boundary, not an independent integration of the raw measurements.
    const cut=Math.ceil(s.across/2);
    const upper=dist.cells.slice(0,cut).reduce((sum,c)=>sum+c.amr,0);
    const pct=(100*upper).toFixed(1);
    const line=(label,share)=>'<div><span>'+label+'</span><b>'+(100*share).toFixed(1)+'%</b>'+
      (s.flow>0?'<span>'+round(s.flow*share)+' m³/h</span>':'')+'</div>';
    preview.innerHTML='<strong>首排風量分配'+(s.flow>0?' · 共 '+round(s.flow)+' m³/h':'')+'</strong>'+
      '<div class="profile-bar"><i style="width:'+pct+'%"></i></div>'+
      line("上方 #1–"+cut,upper)+line("下方 #"+(cut+1)+"–"+s.across,1-upper)+
      '<small>有效高度 '+round(dist.H)+' mm'+(dist.samples.length===1?' · 單點採等風速':'')+'</small>';
    return dist;
  }
  return {load,show,evaluate,focus:()=>focusTarget.focus()};
}
