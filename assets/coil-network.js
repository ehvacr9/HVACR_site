const tubeIds=line=>line.trim().split(/[\s,，]+/).map(Number);
function checkTube(id,count,assigned){
  if(!Number.isInteger(id)||id<1||id>count) throw new RangeError("管號須為 1 至 "+count+" 的整數。");
  if(assigned) throw new RangeError("第 "+id+" 管重複接入。");
}

// The editor keeps input line order and blank slots. Only a complete
// configuration may go through parseRoutes and acquire solver links.
export function routeDraft(text,s){
  const count=s.rows*s.across,slots=s.paths+1;
  if(!Number.isInteger(s.rows)||s.rows<1||s.rows>6||!Number.isInteger(s.across)||s.across<2||s.across>100||
     !Number.isInteger(slots)||slots<3||slots>count) return null;
  const raw=text.trimEnd().split(/\r?\n/);
  // Extra blank separators are also accepted by the original text parser.
  const input=raw.length>slots?raw.filter(line=>line.trim()):raw;
  if(input.length>slots) throw new RangeError("支路行數須等於迴路數，另填一行共用管。");
  const lines=Array.from({length:slots},(_,i)=>input[i]?.trim()?tubeIds(input[i]):[]);
  const owner=new Map();
  lines.forEach((ids,index)=>{
    for(const id of ids){
      checkTube(id,count,owner.has(id));
      owner.set(id,index);
    }
  });
  const remaining=count-owner.size,empty=lines.filter(line=>!line.length).length;
  if(remaining<empty) throw new RangeError("剩餘管數不足，每條支路及共用管至少各需 1 支。");
  const common=s.mode==="evap"?0:slots-1;
  return {lines,owner,remaining,empty,common,tail:lines[common],paths:lines.filter((_,i)=>i!==common)};
}

export function parseRoutes(text,s){
  if(!["dew","evap"].includes(s.mode)) throw new RangeError("請選擇冷凝器的露點＋過熱度入口條件。");
  const count=s.rows*s.across;
  if(!Number.isInteger(count)||count<3||count>600) throw new RangeError("請檢查管排數和每排管數。");
  const paths=text.trim().split(/\r?\n/).filter(v=>v.trim()).map(tubeIds);
  if(paths.length<3||paths.length!==s.paths+1) throw new RangeError("至少兩條支路，支路行數須等於迴路數，另填一行共用管。");
  // Keep displayed paths in refrigerant flow order. Only IFROM links
  // point upstream, from each evaporator tube to the previous one.
  const evap=s.mode==="evap",tail=evap?paths.shift():paths.pop(),links=Array(count).fill(null);
  const start=ids=>evap?ids.at(-1):ids[0];
  // Solver branch IDs follow increasing condenser inlet or evaporator outlet tube ID.
  paths.sort((a,b)=>start(a)-start(b));
  for(const ids of [...paths,tail]){
    ids.forEach((id,i)=>{
      checkTube(id,count,links[id-1]!==null);
      links[id-1]=ids[evap?i-1:i+1]??(ids===tail?0:start(tail));
    });
  }
  if(links.includes(null)) throw new RangeError("缺少第 "+(links.indexOf(null)+1)+" 管，請填入所有管號。");
  if(!Number.isInteger(s.ncuts??8)||(s.ncuts??8)<1||(s.ncuts??8)>99||count*(s.ncuts??8)>2048)
    throw new RangeError("每管 1 至 99 段，實體網路合計最多 2,048 段。");
  return {links,paths,tail};
}

const n=(v,d=3)=>v==null?"—":Number(v.toFixed(d));
const table=(title,heads,rows)=>`<div class="network-table"><table><caption>${title}</caption>
  <thead><tr>${heads.map(h=>`<th>${h}</th>`).join("")}</tr></thead>
  <tbody>${rows.map(cells=>`<tr>${cells.map(v=>`<td>${v}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;


// All quantities come from the accepted physical tube states. Positive
// duty means heating in COND and cooling in EVAP, as in the summary.
const mapFields={
  air:["管後風溫","°C",t=>t.airOut],
  duty:["換熱量","W",(t,sign)=>sign*t.heat],
  dp:["冷媒壓降","kPa",t=>t.dp/1000],
  ua:["總熱導","W/K",t=>t.ua]
};
export function tubeMap(r,s,metric="air"){
  const [label,unit,read]=mapFields[metric],evap=s.mode==="evap";
  const values=r.tubeStates.map(t=>read(t,evap?-1:1));
  const lo=Math.min(...values),hi=Math.max(...values);
  const cells=Array.from({length:s.across},(_,slot)=>Array.from({length:s.rows},(_,row)=>{
    const id=row*s.across+slot,t=r.tubeStates[id],v=values[id];
    const ratio=hi===lo ? .5 : (v-lo)/(hi-lo);
    const tag=t.branch?"B"+t.branch:evap?"入":"尾";
    const value=n(v,metric==="dp"?4:2);
    return `<button type="button" data-tube="${t.tubeId}" title="第 ${t.tubeId} 管 · ${label} ${value} ${unit} · 查看分段推導" style="--heat:hsl(${200-174*ratio} 66% 88%)"><b>#${t.tubeId} · ${tag}</b>${value}</button>`;
  }).join("")).join("");
  return `<div class="map-legend"><strong>${label} · ${unit}</strong><span>${n(lo,4)}</span><i></i><span>${n(hi,4)}</span></div>
    <div class="network-map" style="--rows:${s.rows}">${cells}</div>`;
}

export function networkViews(r,s){
  const iter4a=r.control?.method==="ITER4A";
  const dual=r.control?.pTarget!=null;
  const states=r.tubeStates,evap=s.mode==="evap",sign=evap?-1:1;
  const branch=i=>i?"支路 "+i:evap?"共用入口":"共同尾管";
  const order=evap?"出口":"入口";
  const pathRows=[...r.branches,r.tail].map((ids,index)=>{
    const first=states[ids[0]-1],last=states[ids.at(-1)-1];
    return [branch(first.branch),ids.join(" → "),n(100*(r.shares[index]??1),2),n(first.mass*1000),
      n((first.pIn-last.pOut)/1000),n(ids.reduce((sum,id)=>sum+sign*states[id-1].heat,0)/1000)];
  });
  const report=`<p class="network-meta">空氣進口風量 ${n(s.flow)} m³/h · 盤管面速 ${n(r.velocity)} m/s · ${s.rows} 排 × ${s.across} 支 · 每管 ${s.length} mm · ${r.models.join(" ／ ")}</p>`+table("Output Summary · 實體接管"+(evap?"蒸發器":"冷凝器"),["項目","數值","項目","數值"],[
    [evap?"冷媒吸熱 kW":"冷媒放熱 kW",r.summary.qKW.toFixed(3),evap?"空氣放熱 kW":"空氣吸熱 kW",(sign*r.airDuty/1000).toFixed(3)],
    ["顯熱 kW",n(r.summary.sensible),"潛熱 kW",n(r.summary.latent)],
    ["顯熱比 SHF",n(r.shr,4),"總熱導 UA W/K",n(r.ua)],
    ...(evap?[
      ["進風含濕量 g/kg乾空氣",n(r.w*1000),"出風含濕量 g/kg乾空氣",n(r.wo*1000)],
      ["凝結水 kg/h",n(r.cond*3600),"水量殘差 kg/s",r.waterError.toExponential(2)]
    ]:[]),
    ...(s.flowInput?[[s.flowInput.initial?"初始進口密度 kg/m³":"進口密度 kg/m³",n(s.flowInput.rho,6),s.flowInput.initial?"初始體積流率 m³/h":"冷媒體積流率 m³/h",n(s.flowInput.volume,6)]]:[]),
    ["進風 RH %",n(s.rh),"出風 RH %",n(r.rhOut)],
    ["進風焓 kJ/kg 乾空氣",n(r.inH/1000),"出風焓 kJ/kg 乾空氣",n(r.outletH/1000)],
    ["進風 °C",n(s.air),"混合出風 °C",n(r.airOut)],
    ["入口熱傳因子 j",n(r.bankAll.j,6),"摩擦因子 f",n(r.pressureAir.f,6)],
    ["熱傳依據",r.pressureAir.sources.heat,"壓降依據",r.models[1]],
    [r.distribution?"平均風速估算壓降 Pa":"空氣壓降估算 Pa",n(r.dpAir),"兩側熱量差 %",n(r.imbalance,5)],
    ["冷媒進口 °C",n(r.tin),"冷媒出口 °C",n(r.tout)],
    ["入口絕壓 kPa",n(r.pin/1000),"出口絕壓 kPa",n(r.pout/1000)],
    ["乾空氣流率 kg/s",n(r.dryMass,6),"冷媒加速壓降 kPa",n(r.drops.acceleration)],
    ["冷媒直管摩擦 kPa",n(r.drops.straight),"冷媒回彎壓降 kPa",n(r.drops.bend)],
    ["冷媒總壓降 kPa",n(r.dp/1000),"出口相態",r.phase],
    ...(r.control?[[evap?"目標過熱度 K":"目標過冷度 K",r.control.target,"盤管試算次數",r.control.trials.length]]:[]),
    ...(iter4a?[["初始流率 kg/h",n(r.control.trials[0].mass*3600),"反求流率 kg/h",n(r.mass*3600)]]:[]),
    ...(dual?[
      ["目標出口露點 °C",r.control.dewTarget,"實際出口露點 °C",n(r.dewOut,5)],
      ["反求入口露點 °C",n(r.ts,5),"目標出口絕壓 kPa",n(r.control.pTarget)],
      ["流量迭代次數",r.control.outer,"出口壓力偏差 kPa",n(r.pout/1000-r.control.pTarget,5)]
    ]:[]),
    ["總流率 kg/s",n(r.mass,6),r.phase==="液態"?"過冷度 K":r.phase==="兩相"?"出口乾度":"過熱度 K",n(r.phase==="兩相"?r.quality:r.margin)],
    ["分流算法",evap?r.balance.toUpperCase():r.balance==="balfl6"?"BALFL1 / BALFL6":"平方根法","迭代次數",r.pass],
    ["末壓最大偏差 Pa",n(r.error,5),"最大出風變化 K",n(r.history.at(-1).drift,7)],
    ["實體管數",states.length,"每管基礎段",r.cuts],
    ["基礎總段數",states.length*r.cuts,"實算總段數",r.actualSteps]
  ])+table("冷媒流向 · 支路依"+order+"管號排序",["流路","管號順序","流量 %","流量 g/s","壓降 kPa","換熱 kW"],evap?[pathRows.at(-1),...pathRows.slice(0,-1)]:pathRows)+
  `<div class="map-head"><h3>逐管分布 · 氣流由左往右</h3>
    <select id="map-field" aria-label="逐管分布項目">${Object.entries(mapFields).map(([id,[label]])=>`<option value="${id}">${label}</option>`).join("")}</select></div>
    <p class="map-guide">每欄一排，B 表示支路。點選管號可查看該管的分段推導。</p>
    <div id="map-plot">${tubeMap(r,s)}</div>`+
  table("逐排熱量與風溫",["管排","平均進風 °C","平均出風 °C","換熱 kW"],Array.from({length:s.rows},(_,j)=>{
    const row=states.filter(t=>t.row===j+1),sum=k=>row.reduce((v,t)=>v+t[k],0);
    const avg=k=>row.reduce((v,t)=>v+t.airMass*t[k],0)/sum("airMass");
    return [j+1,n(avg("airIn")),n(avg("airOut")),n(sign*sum("heat")/1000)];
  }));
  const process=(iter4a?`<h3>ITER4A · 反求冷凝器流量</h3>
    <p>以出口絕壓查泡點，減去目標過冷度 ${r.control.target} K 後求液態目標焓。出口須為液態，目標焓減出口焓的絕對值須小於目標液相比熱乘 0.25 K。初始步長為流率的 10%。</p>`+
    table("外層迭代 · cdmode_d.for",["輪次","流率 kg/h","出口 kPa","過冷度 K","目標焓 kJ/kg","出口焓 kJ/kg","焓差 J/kg","容差 J/kg","下輪 kg/h"],
      r.control.trials.map((t,i)=>[i+1,n(t.mass*3600),n(t.p/1000),n(t.actual,5),n(t.setH/1000),n(t.h/1000),n(t.diff),n(t.tolerance),t.next?n(t.next*3600):"達標"])):dual?`<h3>RUNEV3 · 反求入口壓力與冷媒流率</h3>
    <p>目標出口露點 ${r.control.dewTarget} °C，對應 ${n(r.control.pTarget)} kPa。出口壓力偏差須小於 0.5 kPa，過熱度與目標 ${r.control.target} K 的偏差須小於 0.5 K。兩相出口先調降流量，再以 ITER3A 調整壓力、ITER4A 修正流量。</p>`+
    table("外層迭代 · 出口壓差為實際減目標",["流量輪","壓力輪","流率 kg/s","入口 kPa","出口 kPa","偏差 kPa","出口相態","過熱度 K","內層輪次"],
      r.control.trials.map(t=>[t.outer,t.inner,n(t.mass,7),n(t.pin/1000),n(t.p/1000),n(-t.dp,5),t.phase,n(t.actual,5),t.pass])):r.control?`<h3>固定入口露點 · 反求冷媒流量</h3>
    <p>以出口壓力求${evap?"露點加過熱度":"泡點減過冷度"}對應的目標焓。目標 ${r.control.target} K，實際偏差 ${n(r.control.actual-r.control.target,5)} K。須達指定單相，溫差偏差小於 0.05 K，焓差絕對值小於目標比熱乘 0.25 K。</p>`+
    table("外層迭代",["輪次","流率 kg/s","出口 kPa","相態",evap?"過熱度 K":"過冷度 K","目標焓 kJ/kg","出口焓 kJ/kg","內層輪次"],
      r.control.trials.map((t,i)=>[i+1,n(t.mass,7),n(t.p/1000),t.phase,n(t.actual,5),n(t.setH/1000),n(t.h/1000),t.pass])):"")+
    `<h3>實體管網路 · 分流與混風</h3>
    <p>總壓降按各管冷媒流率占總流率的比例加權，共用管計一次。直管摩擦 ${n(r.drops.straight)}、回彎 ${n(r.drops.bend)}、加速 ${n(r.drops.acceleration)} kPa。總壓降 ${n(r.dp)} kPa。</p>
    <p>${evap?"共用入口後分流，依各支路末端流率加權出口壓力與焓。混風同步守恆水分。":"支路初始等分，以質量流率加權混合末端壓力與焓，再計算共同尾管。"}後排按錯列投影重疊寬度分配乾空氣流量，以質量加權混合比焓。</p>
    <p>${evap?(r.balance==="balfl2"?"Trace71.for · BALFL2 依支路壓降與分率的 1.75 次方估算阻力，以 −0.571 次方更新分率並歸一化。":"前四輪用 BALFL2，之後以 BALFL5 出口壓力割線法修正分流。"):r.balance==="balfl6"?
      "Trace71.for · 前四輪用 BALFL1 估算支路阻力。第 5 輪起以 BALFL6 的相鄰路徑壓降差與流量守恆求修正量，路徑含共同尾管。單輪相對修正上限 3%，第 11 輪起另乘 0.9。割線退化時以 BALFL1 重估。":
      "平方根法 · 各路分率除以該路壓降的平方根後歸一化。"}</p>
    ${iter4a&&r.balance==="balfl6"?"<p>ITER4A 內層若連續兩輪末壓偏差低於 1 Pa，第 13 輪起可暫時固定分流更新風場。超過 20 輪仍需調整分流時，改用 BALFL1 新舊分率的平均值。</p>":""}
    <p>至少 13 輪。末壓最大偏差本輪小於 500 Pa、前輪小於 1,000 Pa，出口焓變相對殘差本輪小於 0.2%、前輪小於 0.5%，各管出風溫度變化小於 0.0001 K。</p>`+
    table("分流收斂歷程 · 支路依"+order+"管號排序",["輪次","更新方式","各支路質量分率 %","各支路壓降 kPa","末壓偏差 Pa","焓殘差 %","風溫變化 K","含濕量變化 kg/kg","水量殘差 kg/s","出口絕壓 kPa"],r.history.map(t=>
      [t.pass,t.method,t.shares.map(v=>n(v*100,4)).join(" ／ "),t.loss.map(v=>n(v/1000,4)).join(" ／ "),
        n(t.error,5),t.delta==null?"—":n(100*t.delta,6),n(t.drift,7),t.moistDrift.toExponential(2),t.waterError.toExponential(2),n(t.pOut/1000)]))+
    (r.distribution?`<p>有效高度 ${n(r.distribution.H)} mm · 風速沿高度線性內插。依空氣進口風量正規化，空氣壓降另以全迎風面平均風速估算。</p>`+
      table("DISTR4 · 逐管風量分配",["管號","下界 mm","上界 mm","乾空氣分率 %","局部／平均風速","Re","氣側 h W/(m²·K)"],
        r.distribution.cells.map((c,i)=>[i+1,n(c.lo),n(c.hi),n(c.amr*100,4),n(c.ratio),n(states[i].detail.g.re,1),n(states[i].detail.g.ha)])):"")+
    table("逐管熱傳 · 最後一輪",["管號","排／段位","流路","下游管","乾空氣 kg/s","進風 °C","出風 °C","換熱 W","UA W/K","管內 h W/(m²·K)"],states.map(t=>
      [t.tubeId,t.row+"／"+t.slot,branch(t.branch),t.next||"出口",n(t.airMass,5),n(t.airIn),n(t.airOut),n(sign*t.heat),n(t.ua),n(t.hi)]))+
    (evap?table("逐管除濕",["管號","進風 g/kg乾空氣","出風 g/kg乾空氣","凝結水 kg/h"],states.map(t=>[t.tubeId,n(t.wIn*1000),n(t.wOut*1000),n(t.cond*3600,5)])):"")+
    table("冷媒側 · 逐管焓與壓降",["管號","g/s","入口 kJ/kg","出口 kJ/kg","入口 kPa","出口 kPa","直管 Pa","加速 Pa","回彎 Pa","中心距 mm"],states.map(t=>
      [t.tubeId,n(t.mass*1000),n(t.hIn/1000),n(t.hOut/1000),n(t.pIn/1000),n(t.pOut/1000),n(t.friction),n(t.acceleration),n(t.bend),n(t.cc)]));
  return {report,process};
}
