function tubeIds(line){
  if(!/^\d+(?:[\s,，]+\d+)*$/.test(line.trim())) throw new RangeError("只可輸入管號數字，以空格或逗號分隔。");
  return line.trim().split(/[\s,，]+/).map(Number);
}
function checkTube(id,count,assigned){
  if(!Number.isInteger(id)||id<1||id>count) throw new RangeError("管號須為 1 至 "+count+" 的整數。");
  if(assigned) throw new RangeError("第 "+id+" 管重複接入。");
}

export function parseRoutes(text,s){
  if(!["dew","evap"].includes(s.mode)) throw new RangeError("請選擇冷凝器的露點＋過熱度入口條件。");
  const count=s.rows*s.across;
  if(!Number.isInteger(count)||count<2||count>600) throw new RangeError("請檢查管排數和每排管數。");
  const paths=text.trim().split(/\r?\n/).filter(v=>v.trim()).map(tubeIds);
  const upstream=s.mode==="evap"&&s.commonInlet===true;
  const extra=paths.length-s.paths;
  if(!Number.isInteger(s.paths)||s.paths<2||s.paths>count) throw new RangeError("實體接管須至少 2 路，迴路數不得超過總管數。");
  if(upstream && extra!==1) throw new RangeError("IFROM 資料須含共用入口與各支路。");
  if(extra!==0&&extra!==1) throw new RangeError("請輸入 "+s.paths+" 行支路。若有共同尾管，另加一行。");
  // Zero is the outlet header itself, not a heat-transfer tube.
  const tail=upstream?paths.shift():extra?paths.pop():[],links=Array(count).fill(null);
  const start=ids=>upstream?ids.at(-1):ids[0];
  // Imported IFROM fixtures retain their original outlet-based numbering.
  if(upstream) paths.sort((a,b)=>start(a)-start(b));
  for(const ids of [...paths,tail]){
    ids.forEach((id,i)=>{
      checkTube(id,count,links[id-1]!==null);
      links[id-1]=ids[upstream?i-1:i+1]??(ids===tail||!tail.length?0:start(tail));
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
  wet:["濕段長度占比","%",t=>100*(t.detail?.g.wetAir?.length??0)],
  ha:["氣側熱傳係數","W/(m²·K)",t=>t.ha],
  airDrop:["本排局部氣側壓降","Pa",t=>t.airLoss.dpAir],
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
    const tag=t.branch?"B"+t.branch:r.commonInlet?"入":"尾";
    const value=n(v,metric==="dp"?4:2);
    return `<button type="button" data-tube="${t.tubeId}" title="第 ${t.tubeId} 管 · ${label} ${value} ${unit} · 查看分段推導" style="--heat:hsl(${200-174*ratio} 66% 88%)"><b>#${t.tubeId} · ${tag}</b>${value}</button>`;
  }).join("")).join("");
  return `<div class="map-legend"><strong>${label} · ${unit}</strong><span>${n(lo,4)}</span><i></i><span>${n(hi,4)}</span></div>
    <div class="network-map" style="--rows:${s.rows}">${cells}</div>`;
}

function headerReport(r){
  const {headers:h}=r;
  if(!h) return "";
  const tee=h.geo.model==="tee";
  const phase=h.geo.phase==="seeger"?"氣液分離 · Seeger 向上支取":"均相流 · 等焓支取";
  const distribution=h.inlet.splits?table("進口兩相分配 · "+phase,
    ["支路","分流比 %","流量 g/s","支口前乾度","支取乾度","入口乾度","入口比焓 kJ/kg"],
    h.inlet.splits.map(({feed,branchMass,xb,inlet,limited},i)=>["B"+(i+1),n(r.shares[i]*100,4),n(branchMass*1000,5),
      n(feed.x,6),limited?"1（限幅）":n(xb,6),inlet.x===null?inlet.state:n(inlet.x,6),n(inlet.h/1000,5)]))+
    '<p class="network-meta">支取乾度以分流前壓力為準，入口乾度以支路實際入口壓力及比焓計算。'+
    (h.geo.phase==="seeger"?"水平主管向上支取，異徑冷媒三通屬外推，僅供敏感度分析。":"")+'</p>':"";
  const components=tee?table("集管靜壓收支 · 流量加權 Pa",["集管","沿程摩擦","三通局部項","動壓回復","淨靜壓降"],
    [["進口",h.inlet,r.drops.inlet],["出口",h.collector,r.drops.outlet]].map(([name,{weighted:c},dp])=>
      [name,n(c.friction),n(c.local),n(c.recovery),n(dp)])):"";
  return `<p class="network-meta">支口按 B1 至 B${r.branches.length} 等距排列。表中壓降沿各路累計，總壓降按流量加權${r.tail.length?"後加共同尾管壓降":""}。${tee?"淨靜壓降＝沿程摩擦＋三通局部項－動壓回復。回復為負表示加速，淨壓降為負表示靜壓回升。90° 三通壓降採局部均相密度，未計高差。":"僅計水平光滑管摩擦，忽略三通與動壓變化。"}</p>`+distribution+components+
    table("各支路壓降平衡 · Pa",["支路","進口集管","盤管支路","出口集管","路徑合計","折算末壓偏差"],
      h.paths.map((b,i)=>["B"+(i+1),n(b.inlet),n(b.coil),n(b.outlet),n(b.loss),n(b.residual,5)]));
}

function headerTrace(r){
  const h=r.headers;
  if(!h) return "";
  const segments=(title,side)=>table(title+" · 沿流向",["支口","流量 g/s","入口 kPa","比焓 kJ/kg","乾度","密度 kg/m³","黏度 μPa·s","流速 m/s","Re","Darcy f","ΔP Pa"],
    side.segments.map(t=>["B"+(t.from+1)+" → B"+(t.to+1),n(t.mass*1000,5),n(t.p/1000,5),n(t.h/1000,5),
      t.q===null?"單相":n(t.q,5),n(t.rho,5),n(t.mu*1e6,5),n(t.velocity,5),n(t.re,1),n(t.f,7),n(t.dp,6)]));
  const taps=(name,side)=>side.taps.length?table(name+" · 三通靜壓降 Pa",["支口","分支流量比","共用腿 Re","共用動壓","直通 K","直通 ΔP","側支 K","側支 ΔP"],
    side.taps.map(t=>["B"+(t.index+1),n(t.ratio,5),n(t.re,1),n(t.dynamic),n(t.run?.K,5),n(t.run?.dp),n(t.branch.K,5),n(t.branch.dp)])):"";
  const splits=h.inlet.splits;
  const division=splits?table("支口分相與焓流 · 分流前壓力基準",["支口","流入 g/s","支取比","流入乾度","支取乾度","直通乾度","支取比焓 kJ/kg","直通比焓 kJ/kg"],
    splits.map((b,i)=>["B"+(i+1),n(b.mass*1000,5),n(b.ratio,6),n(b.feed.x,6),n(b.xb,6),n(b.xr,6),n(b.hb/1000,5),b.hr===null?"末路":n(b.hr/1000,5)]))+
    '<p>支口氣相質量最大殘差 '+h.inlet.vaporError.toExponential(3)+' kg/s，支路合計與集管入口焓流差 '+h.inlet.energyError.toExponential(3)+' W。分相守恆在各支口當地壓力檢核，支口間允許等焓閃蒸。</p>':"";
  return division+segments("進口集管",h.inlet)+taps("分流",h.inlet)+segments("出口集管",h.collector)+taps("匯流",h.collector)+
    table("各路壓力 · 同一匯流基準",["支路","分率 %","支路入口 kPa","支路末端 kPa","進口集管 Pa","出口集管 Pa","路徑壓降 Pa","修正末壓偏差 Pa"],
      h.paths.map((b,i)=>["B"+(i+1),n(100*r.shares[i],5),n(b.pIn/1000,6),n(b.pOut/1000,6),n(b.inlet,5),n(b.outlet,5),n(b.loss,5),n(b.residual,6)]));
}

export function networkViews(r,s){
  const iter4a=r.control?.method==="ITER4A";
  const dual=r.control?.pTarget!=null;
  const states=r.tubeStates,evap=s.mode==="evap",sign=evap?-1:1;
  const branch=i=>i?"支路 "+i:r.commonInlet?"共用入口":"共同尾管";
  const order=r.commonInlet?"依出口管號排序":s.branchStarts?"依輸入行序":"依入口管號排序";
  const direct=!r.tail.length,coupled=r.balance==="coupled";
  const pathRows=(direct?r.branches:[...r.branches,r.tail]).map((ids,index)=>{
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
    ...(r.mixedWater?[["表面凝結水 kg/h",n(r.surfaceWater*3600,5),"混風析水 kg/h",n(r.mixedWater*3600,5)]]:[]),
    ...(s.flowInput?[[s.flowInput.initial?"初始進口密度 kg/m³":"進口密度 kg/m³",n(s.flowInput.rho,6),s.flowInput.initial?"初始體積流率 m³/h":"冷媒體積流率 m³/h",n(s.flowInput.volume,6)]]:[]),
    ["進風 RH %",n(s.rh),"出風 RH %",n(r.rhOut)],
    ["進風焓 kJ/kg 乾空氣",n(r.inH/1000),"出風焓 kJ/kg 乾空氣",n(r.outletH/1000)],
    ["進風 °C",n(s.air),"混合出風 °C",n(r.airOut)],
    ["氣側面積平均 h W/(m²·K)",n(r.pressureAir.meanHa),"進風分布",r.distribution?"量測分布":"均勻進風"],
    ...(evap?[["濕段長度占比 %",n(100*(r.pressureAir.wet?.length??0)),"濕面修正權重 %",n(100*(r.pressureAir.wet?.factor??0))]]:[]),
    ...(r.pressureAir.wet?.filmData?[["水膜雷諾數",n(r.pressureAir.wet.filmData.filmRe,5),
      "單排單位寬度凝結量 kg/(m·s)",n(r.pressureAir.wet.filmData.gamma,8)]]:[]),
    r.pressureAir.local?["面積平均 j",n(r.pressureAir.j,6),"面積平均 f",n(r.pressureAir.f,6)]:
      ["入口熱傳因子 j",n(r.bankAll.j,6),"摩擦因子 f",n(r.pressureAir.f,6)],
    ...(r.pressureAir.sources.fin.profileSize?[["鰭片形狀",r.pressureAir.sources.fin.name,r.pressureAir.sources.fin.profileLabel+" mm",r.pressureAir.sources.fin.profileSize]]:[]),
    ["熱傳依據",r.pressureAir.sources.heat,"壓降依據",r.models[1]],
    [r.pressureAir.local?"風量加權等效壓降 Pa":"空氣壓降估算 Pa",n(r.dpAir),"兩側熱量差 %",n(r.imbalance,5)],
    ...(r.pressureAir.endCheck?[["濕面分列假設增量 Pa",n(r.pressureAir.endCheck.endExtra),
      "分列假設壓降 Pa（僅供比較）",n(r.pressureAir.endCheck.comparisonDrop)]]:[]),
    ["冷媒進口 °C",n(r.tin),"冷媒出口 °C",n(r.tout)],
    ["入口絕壓 kPa",n(r.pin/1000),"出口絕壓 kPa",n(r.pout/1000)],
    ["乾空氣流率 kg/s",n(r.dryMass,6),"冷媒加速壓降 kPa",n(r.drops.acceleration/1000,6)],
    ["冷媒直管摩擦 kPa",n(r.drops.straight/1000,6),"冷媒回彎壓降 kPa",n(r.drops.bend/1000,6)],
    ["冷媒總壓降 kPa",n(r.dp/1000),"出口相態",r.phase],
    ...(r.control?[[evap?"目標過熱度 K":"目標過冷度 K",r.control.target,"盤管試算次數",r.control.trials.length]]:[]),
    ...(iter4a?[["初始流率 kg/h",n(r.control.trials[0].mass*3600),"反求流率 kg/h",n(r.mass*3600)]]:[]),
    ...(dual?[
      ["目標出口露點 °C",r.control.dewTarget,"實際出口露點 °C",n(r.dewOut,5)],
      ["反求入口露點 °C",n(r.ts,5),"目標出口絕壓 kPa",n(r.control.pTarget)],
      ["流量迭代次數",r.control.outer,"出口壓力偏差 kPa",n(r.pout/1000-r.control.pTarget,5)]
    ]:[]),
    ["總流率 kg/s",n(r.mass,6),r.phase==="液態"?"過冷度 K":r.phase==="兩相"?"出口乾度":"過熱度 K",n(r.phase==="兩相"?r.quality:r.margin)],
    ["集管配置",r.headers?r.headers.geo.mode+" 型"+(r.headers.geo.mode==="U"?"同端":"異端")+"進出":"理想集管","首末支口距 mm",r.headers?s.headerSpan:"—"],
    ["集管壓降模型",r.headers?r.headers.geo.model==="tee"?"摩擦＋三通與動壓回復":"僅沿程摩擦":"忽略壓降","分流變異係數 CV %",n(r.flowCV,4)],
    ...(r.headers?[
      ["進口集管內徑 mm",s.headerIn,"出口集管內徑 mm",s.headerOut],
      ["進口集管加權壓降 Pa",n(r.drops.inlet),"出口集管加權壓降 Pa",n(r.drops.outlet)]
    ]:[]),
    ["分流算法",coupled?"全路徑阻力鬆弛":evap?r.balance.toUpperCase():r.balance==="balfl6"?"BALFL1 / BALFL6":"平方根法","迭代次數",r.pass],
    ["末壓最大偏差 Pa",n(r.error,5),"最大出風變化 K",n(r.history.at(-1).drift,7)],
    ["接管方式",direct?"並聯直連出口集管":r.commonInlet?"共用入口後分流":"匯流後經共同尾管","迴路數",r.branches.length],
    ["實體管數",states.length,"每管基礎段",r.cuts],
    ["基礎總段數",states.length*r.cuts,"實算總段數",r.actualSteps]
  ])+table("冷媒流向 · 支路"+order,["流路","管號順序","流量 %","流量 g/s","管段壓降 kPa","換熱 kW"],r.commonInlet?[pathRows.at(-1),...pathRows.slice(0,-1)]:pathRows)+
  headerReport(r)+(r.distribution?
    table("進風高度與沿程壓降 · 由上往下",["首排管號","有效高度區間 mm","面速 m/s","風量占比 %","首排 h W/(m²·K)","沿程壓降 Pa"],
      states.slice(0,s.across).map((t,i)=>{
        const c=r.distribution.cells[i],p=t.airLoss;
        return [t.tubeId,n(c.lo)+"–"+n(c.hi),n(p.velocity),n(p.weight*100),n(t.ha),n(p.pathDrop)];
      }))+
    `<p>由上框內緣起算。沿程壓降依各排混風比例追蹤至出口，範圍 ${n(r.pressureAir.minPath)}～${n(r.pressureAir.maxPath)} Pa。等效壓降按入口風量加權，未模擬風箱靜壓再分配。</p>`:"")+
  `<div class="map-head"><h3>逐管分布 · 氣流由左往右</h3>
    <select id="map-field" aria-label="逐管分布項目">${Object.entries(mapFields).filter(([id])=>(id!=="airDrop"||r.pressureAir.local)&&(id!=="wet"||evap)).map(([id,[label]])=>`<option value="${id}">${label}</option>`).join("")}</select></div>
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
    `<h3>實體管網路 · 分流與混風</h3>`+
    (coupled?`<p>各路初始均分。${r.headers?"路徑壓降含進口集管、盤管支路與出口集管":"理想集管忽略進、出口集管壓降"}，支路末管不加回彎。${direct?"":"共同尾管以全流量計算一次。"}出口比焓依質量分率加權，混合後以壓力及比焓求溫度。</p>
    <p>本站參考 Trace71.for 的阻力法，將各路末壓折算至同一出口，再平衡全路徑壓降。以路徑壓降除以分率的 1.75 次方，取阻力的 −1/1.75 次方後歸一化。分率更新採 0.1～0.6 的鬆弛係數。最多 ${r.maxPass} 輪。${r.headers?.geo.phase==="seeger"?"各路入口比焓最大變化須小於 0.1 J/kg，本輪為 "+n(r.history.at(-1).inletDrift,7)+" J/kg。":""}</p>
    <p>直管摩擦 ${n(r.drops.straight)}、回彎 ${n(r.drops.bend)}、加速 ${n(r.drops.acceleration)} Pa。進、出口集管加權壓降分別為 ${n(r.drops.inlet??0)}、${n(r.drops.outlet??0)} Pa。總壓降 ${n(r.dp)} Pa。</p>`+headerTrace(r):
    `    <p>總壓降按各管冷媒流率占總流率的比例加權${direct?"，支路末管不加回彎":"，共用管計一次"}。直管摩擦 ${n(r.drops.straight)}、回彎 ${n(r.drops.bend)}、加速 ${n(r.drops.acceleration)} Pa。總壓降 ${n(r.dp)} Pa。</p>
    <p>${direct?"各路由等分流量起算，迭代平衡末端壓力。出口集管採絕熱混合，不另計集管壓降。以質量分率加權末端壓力與比焓，再由混合狀態求出口溫度。":r.commonInlet?"共用入口後分流，依各支路末端流率加權出口壓力與焓。混風同步守恆水分。":"支路初始等分，以質量流率加權混合末端壓力與焓，再計算共同尾管。"}後排按錯列投影重疊寬度分配乾空氣流量，以質量加權混合比焓。</p>
    <p>${evap?(r.balance==="balfl2"?"Trace71.for · BALFL2 依支路壓降與分率的 1.75 次方估算阻力，以 −0.571 次方更新分率並歸一化。":"前四輪用 BALFL2，之後以 BALFL5 出口壓力割線法修正分流。"):r.balance==="balfl6"?
      "Trace71.for · 前四輪用 BALFL1 估算支路阻力。第 5 輪起以 BALFL6 的相鄰路徑壓降差與流量守恆求修正量。單輪相對修正上限 3%，第 11 輪起另乘 0.9。割線退化時以 BALFL1 重估。":
      "平方根法 · 各路分率除以該路壓降的平方根後歸一化。"}</p>
    ${iter4a&&r.balance==="balfl6"?"<p>ITER4A 內層若連續兩輪末壓偏差低於 1 Pa，第 13 輪起可暫時固定分流更新風場。超過 20 輪仍需調整分流時，改用 BALFL1 新舊分率的平均值。</p>":""}
    `)+
    `<p>至少 13 輪。末壓最大偏差本輪小於 ${coupled?n(r.history.at(-1).tolerance,6):500} Pa，前輪小於本輪容差兩倍，出口焓變相對殘差本輪小於 0.2%、前輪小於 0.5%，各管出風溫度變化小於 0.0001 K。</p>`+
    table("分流收斂歷程 · 支路"+order,["輪次","更新方式","各支路質量分率 %",...(r.headers?.inlet.splits?["支路入口乾度","入口焓變 J/kg"]:[]),coupled?"各路徑壓降 kPa":"各支路壓降 kPa","末壓偏差 Pa","焓殘差 %","風溫變化 K","含濕量變化 kg/kg","水量殘差 kg/s","出口絕壓 kPa"],r.history.map(t=>
      [t.pass,t.relaxation?t.method+" × "+n(t.relaxation,4):t.method,t.shares.map(v=>n(v*100,4)).join(" ／ "),...(t.inletX?[t.inletX.map(v=>v===null?"單相":n(v,6)).join(" ／ "),n(t.inletDrift,6)]:[]),t.loss.map(v=>n(v/1000,4)).join(" ／ "),
        n(t.error,5),t.delta==null?"—":n(100*t.delta,6),n(t.drift,7),t.moistDrift.toExponential(2),t.waterError.toExponential(2),n(t.pOut/1000)]))+
    (evap&&r.pressureAir.wet?table("逐管乾濕狀態 · 長度加權",["管號","濕段 %","修正權重 %","乾面 h","實算 h W/(m²·K)","實算 f","本排氣側 Pa"],
      states.map(t=>[t.tubeId,n(100*(t.detail.g.wetAir?.length??0)),n(100*(t.detail.g.wetAir?.factor??0)),
        n(t.detail.g.ha),n(t.ha),n(t.airLoss?.f,6),n(t.airLoss?.dpAir)])):"")+
    (r.distribution?`<p>有效高度 ${n(r.distribution.H)} mm · 首排依風速曲線積分分配風量，後續各排依重疊區間混風。面速折算至入口狀態，各管熱傳與摩擦使用局部膜物性。</p>`+
      table("DISTR4 · 逐管風量與氣側壓降",["管號","高度 mm","風量 %","面速 m/s","Re 熱傳","h W/(m²·K)","Re 壓降","f","本排 Pa","加權 Pa"],
        r.distribution.cells.map((c,i)=>{
          const t=states[i],p=t.airLoss;
          return [i+1,n(c.lo)+"–"+n(c.hi),n(c.amr*100,4),n(p.velocity),n(t.detail.g.re,1),n(t.ha),n(p.reF,1),n(p.f,6),n(p.dpAir),n(p.weightedDrop,5)];
        })):"")+
    table("逐管熱傳 · 最後一輪",["管號","排／段位","流路","下游管","乾空氣 kg/s","進風 °C","出風 °C","換熱 W","UA W/K","管內 h W/(m²·K)"],states.map(t=>
      [t.tubeId,t.row+"／"+t.slot,branch(t.branch),coupled&&t.branch&&r.tail[0]===t.next?"出口集管":t.next||(direct?"出口集管":"出口"),n(t.airMass,5),n(t.airIn),n(t.airOut),n(sign*t.heat),n(t.ua),n(t.hi)]))+
    (evap?table("逐管除濕",["管號","進風 g/kg乾空氣","出風 g/kg乾空氣","表面凝結 kg/h","混風析水 kg/h"],states.map(t=>[t.tubeId,n(t.wIn*1000),n(t.wOut*1000),n((t.cond-t.mixedWater)*3600,5),n(t.mixedWater*3600,5)])):"")+
    table("冷媒側 · 逐管焓與壓降",["管號","g/s","入口 kJ/kg","出口 kJ/kg","入口 kPa","出口 kPa","直管 Pa","加速 Pa","回彎 Pa","中心距 mm"],states.map(t=>
      [t.tubeId,n(t.mass*1000),n(t.hIn/1000),n(t.hOut/1000),n(t.pIn/1000),n(t.pOut/1000),n(t.friction),n(t.acceleration),n(t.bend),n(t.cc)]));
  return {report,process};
}
