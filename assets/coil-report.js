export const fmt=(v,d=3)=>typeof v==="number"?v.toLocaleString("zh-TW",{maximumFractionDigits:d}):v??"—";
const colors=["#c1592c","#137769","#286aa3"];
const txt=(x,y,t,anchor="middle",color="#455f65")=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}">${t}</text>`;
const stroke=(points,color,width=2.5)=>`<polyline points="${points}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linejoin="round"/>`;
const bar=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="2"/>`;
const ticks=[0,.25,.5,.75,1];
function chart(title,body,description){
  return `<figure><h3>${title}</h3><svg role="img" aria-label="${title}" viewBox="0 0 540 224">${body}</svg><figcaption>${description}</figcaption></figure>`;
}
function grid(xLabel,yLabel,width=450){
  return ticks.map(t=>stroke(`60,${184-146*t} ${60+width},${184-146*t}`,"#dce5e5",1)+
    txt(48,188-146*t,yLabel(t),"end")+txt(60+width*t,214,xLabel(t),t===0?"start":t===1?"end":"middle")).join("");
}
function lengths(r,s){
  const phaseColors=["#c24128","#d18a17","#0284c7"];
  let x=23;
  const order=s.mode==="evap"?[2,1,0]:[0,1,2];
  const body=order.map((k,i)=>{
    const f=r.fractions[k],w=494*f,y=107+i*43;
    const part=bar(x,25,w,43,phaseColors[k]);
    x+=w;
    return part+bar(24,y-13,12,12,phaseColors[k])+txt(46,y,["過熱區","兩相區","過冷區"][k],"start")+
      txt(330,y,fmt(f*100,2)+" %","end")+txt(515,y,fmt(f*r.g.total/s.paths)+" m","end");
  }).join("");
  return chart("冷媒相態與流路長度",body,`冷媒比焓 ${fmt(r.hin/1000)} 至 ${fmt(r.h/1000)} kJ/kg。依分段比焓估算單迴路直管長度，不含回彎。`);
}
function temperatures(r,s){
  // Tube boundaries use the new inlet pressure. The final state uses pout.
  const ref=[r.tin,...r.trace.records.slice(1).map(m=>m.temp),r.tout];
  const air=r.segments.map(z=>z.air);
  const min=Math.floor(Math.min(...air,...ref,s.air,r.airOut))-1;
  const span=Math.ceil(Math.max(...air,...ref,s.air,r.airOut))+1-min;
  const y=v=>184-146*(v-min)/span;
  const curve=(data,mid,color)=>stroke(data.map((v,i)=>
    [60+450*(i===r.trace.steps?1:r.trace.records[i].start+mid*r.trace.records[i].weight),y(v)].join(",")).join(" "),color);
  return chart("流路進度與溫度 · °C",txt(60,20,"━ 冷媒","start",colors[0])+txt(204,20,"━ 各段出風","start",colors[2])+
    txt(384,20,"┄ 共用進風","start",colors[1])+
    grid(t=>100*t+"%",t=>fmt(min+span*t,2))+
    '<g stroke-dasharray="5 4">'+stroke(`60,${y(s.air)} 510,${y(s.air)}`,colors[1],2)+'</g>'+
    curve(ref,0,colors[0])+curve(air,.5,colors[2]),
    `冷媒 ${fmt(r.tin)} 至 ${fmt(r.tout)} °C，出口按實際出口壓力回算。各段共用進風，混合出風為 ${fmt(r.airOut)} °C。`);
}
function section(s){
  const count=Math.min(6,s.across);
  const scale=Math.min(238/((s.rows-1)*s.pl+s.od),168/((count-.5)*s.pt+s.od));
  const radius=s.od*scale/2;
  let body=txt(65,37,"進風")+txt(475,37,"出風");
  for(const y of [72,114,156]){
    for(const x of [18,421]){
      body+=stroke(`${x},${y} ${x+99},${y}`,colors[1],2)+
        stroke(`${x+89},${y-6} ${x+99},${y} ${x+89},${y+6}`,colors[1],2);
    }
  }
  for(let j=0;j<s.rows;j++){
    const x=270+(j-(s.rows-1)/2)*s.pl*scale;
    for(let i=0;i<count;i++){
      const y=108+(i-(count-1)/2+(j%2-.5)/2)*s.pt*scale;
      body+=`<circle cx="${x}" cy="${y}" r="${radius}" fill="#fdba74" stroke="#9a3412"/>
        <circle cx="${x}" cy="${y}" r="${radius*s.id/s.od}" fill="#f1f5f9" stroke="#526d7a"/>`;
    }
  }
  return chart("管排剖面 · 錯列",body+txt(270,215,`迎風面 ${s.length} × ${fmt(s.pt*s.across)} mm`),
    `管排數 ${s.rows} 排，每排 ${s.across} 支，圖示前 ${count} 支。箭頭表示氣流方向。`);
}
function composition(title,total,items,description,limit){
  const max=limit||Math.max(...items.map(([,v])=>Math.abs(v)))||1;
  const signed=items.some(([,v])=>v<0);
  const zero=signed?230:124,scale=(signed?102:206)/max;
  const body=txt(18,25,total,"start","#185a4a")+items.map(([name,v,display,color],i)=>{
    const y=61+58*i,w=Math.abs(v)*scale;
    return txt(18,y+5,name,"start")+bar(124,y-8,206,16,"#edf2f4")+
      bar(v<0?zero-w:zero,y-8,w,16,color)+txt(522,y+5,display,"end",color);
  }).join("")+(signed?stroke(`${zero},44 ${zero},194`,"#526d7a",1)+txt(zero,213,"0"):"");
  return chart(title,body,description);
}
function resistance(r){
  // solveCore uses 1 / (ra + ri) per strip, including wet strips.
  const shares=[0,0,0];
  for(const m of r.trace.records){
    const parts=[m.raWet??r.g.ra,r.g.wall,m.ri-r.g.wall];
    parts.forEach((v,i)=>shares[i]+=v*m.conductance*m.weight);
  }
  return composition("局部熱阻佔比 · 段長加權",`整體熱導 UA   ${fmt(r.ua)} W/K`,
    ["空氣側","管壁與接觸","冷媒側"].map((name,i)=>[name,shares[i],fmt(shares[i]*100,2)+" %",[colors[1],colors[0],colors[2]][i]]),
    "各段分項熱阻除以該段總熱阻後按段長取加權平均。採用各段實算熱阻，除濕量由濕面焓差與含濕量平衡求解。",1);
}
function pressure(r,evap){
  const kpa=v=>fmt(v/1000,6)+" kPa";
  return composition("冷媒壓降組成 · 單迴路","總壓降   "+kpa(r.dp),
    [["直管摩擦",r.friction],["加速",r.acceleration],["回彎",r.local]].map(([name,v],i)=>
      [name,v,kpa(v),[colors[1],colors[2],colors[0]][i]]),
    (evap?"加速項保留正負號，負值表示壓力回復。":"冷凝模式未計加速壓降。")+`空氣側壓降 ${fmt(r.g.dpAir)} Pa，獨立計算。`);
}
function psychrometric(r,s){
  const lo=r.curves[0][0][0],hi=r.curves[0].at(-1)[0],max=Math.ceil(r.curves[2].at(-1)[1]);
  const point=(t,w)=>[60+424*(t-lo)/(hi-lo),184-146*w/max];
  const a=point(s.air,r.w*1000),b=point(r.airOut,r.wo*1000);
  const curves=r.curves.map((curve,i)=>stroke(curve.map(p=>point(...p).join(",")).join(" "),"#8ea9ae",1.5)+
    txt(535,point(...curve.at(-1))[1]+4,[30,60,100][i]+"%","end")).join("");
  const dot=(p,c)=>`<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${c}" stroke="white"/>`;
  return chart("濕空氣狀態變化 · 乾球溫度 °C",txt(60,20,"含濕量 g/kg 乾空氣","start")+
    txt(305,20,"● 進風","start",colors[0])+txt(396,20,"● 出風","start",colors[2])+
    grid(t=>fmt(lo+t*(hi-lo),1),t=>fmt(max*t,1),424)+curves+
    stroke(a.join(",")+" "+b.join(","),colors[1],3)+dot(a,colors[0])+dot(b,colors[2]),
    `灰線為相對濕度等值線。進、出風比焓 ${fmt(r.hAir/1000)} 與 ${fmt(r.ho/1000)} kJ/kg 乾空氣。`);
}

export function reportHTML(r,s){
  const g=r.g,evap=s.mode==="evap",{qKW:q,pass,sensible,latent,errorPct}=r.summary;
  const row=(name,unit,a,b)=>`<tr><th scope="row">${name}</th><td>${unit}</td>${b===undefined?
    `<td colspan="2">${fmt(a)}</td>`:`<td>${fmt(a)}</td><td>${fmt(b)}</td>`}</tr>`;
  const group=(title,rows)=>`<tbody><tr><th colspan="4" scope="rowgroup">${title}</th></tr>${rows.join("")}</tbody>`;
  const summary=group("01　整體性能摘要",[
    row(evap?"總換熱量 · 冷卻":"總換熱量 · 加熱","kW",q),
    row("冷媒出口相態","—",r.phase),
    row("整體熱導 UA","W/K",r.ua),
    row("熱平衡相對誤差 ≤ 0.1%","%",fmt(errorPct,6)+(pass?" · 通過":" · 需檢查")),
    row("顯熱量","kW",sensible),
    row("潛熱量","kW",latent),
    row("顯熱比 SHF","—",fmt(r.shr,4)),
    row(r.phase==="液態"?"出口過冷度":r.phase==="過熱蒸氣"?"出口過熱度":"出口過冷度／過熱度","K",r.margin??"兩相，不適用"),
    row("冷媒側換熱量","kW",fmt(Math.abs(r.refDuty)/1000,5)),
    row("空氣側換熱量","kW",fmt(Math.abs(r.airDuty)/1000,5))
  ]);
  const air=group("02　空氣側進出狀態",[
    row("乾球溫度","°C",s.air,r.airOut),row("相對濕度","%",s.rh,r.rhOut),
    row("濕空氣比焓","kJ/kg 乾空氣",r.hAir/1000,r.ho/1000),
    row("含濕量","g/kg 乾空氣",r.w*1000,r.wo*1000),
    row("比容","m³/kg 乾空氣",r.vol,r.volOut),
    row("乾空氣質量流率","kg/s",r.dry,r.dry),
    row("濕空氣質量流率","kg/s",r.dry*(1+r.w),r.dry*(1+r.wo)),
    row("體積流量","m³/h",s.flow,r.dry*r.volOut*3600),
    row("盤管面速","m/s",g.velocity,r.dry*r.volOut/g.face),
    ...(evap?[row("凝結水量","kg/h",r.cond*3600)]:[]),
    ...(r.mixedWater?[row("表面凝結水","kg/h",r.surfaceWater*3600),row("混風析水","kg/h",r.mixedWater*3600)]:[]),
    row("氣側熱傳依據","—",r.pressureAir.sources.heat),
    ...(evap?[row("濕段長度占比","%",100*(r.pressureAir.wet?.length??0)),row("濕面修正權重","%",100*(r.pressureAir.wet?.factor??0))]:[]),
    ...(r.pressureAir.wet?.filmData?[row("水膜雷諾數","—",fmt(r.pressureAir.wet.filmData.filmRe,5)),
      row("單排單位寬度凝結量","kg/(m·s)",fmt(r.pressureAir.wet.filmData.gamma,8))]:[]),
    row("熱傳因子 j","—",fmt(r.pressureAir.j??g.j,6)),row("雷諾數 Re","—",fmt(g.re,0)),
    row("摩擦因子 f（"+r.pressureAir.sources.loss+"）","—",fmt(g.f,6)),
    row("最小流通面積","m²",fmt(r.pressureAir.minArea,6)),
    row("空氣側壓降 · Kays–London","Pa",g.dpAir),
    ...(r.pressureAir.endCheck?[
      row("濕面分列假設增量","Pa",r.pressureAir.endCheck.endExtra),
      row("濕面分列假設壓降（僅供比較）","Pa",r.pressureAir.endCheck.comparisonDrop)
    ]:[]),
    row("氣側熱傳係數","W/(m²·K)",r.pressureAir.meanHa??g.ha),row("平均表面溫度","°C",r.film)
  ]);
  const refrigerant=group("03　冷媒側進出狀態",[
    row("相態","—",evap?(s.xin===0?"飽和液體":"兩相"):Math.abs(r.tin-r.ts)<1e-6?"飽和蒸氣":"過熱蒸氣",r.phase),
    row("乾度","—",evap?s.xin:"—",r.phase==="兩相"?fmt(r.quality,4):"—"),
    row("冷媒溫度","°C",r.tin,r.tout),row("絕對壓力","kPa",r.pin/1000,r.pout/1000),
    row("飽和露點溫度","°C",r.ts,r.dewOut),row("飽和泡點溫度","°C",r.bubble,r.bubbleOut),
    row("溫度滑移","K",r.glide,r.dewOut-r.bubbleOut),
    row("比焓（"+r.basis+"）","kJ/kg",r.hin/1000,r.h/1000),
    ...(s.flowInput?[row("冷媒體積流率","m³/h",fmt(s.flowInput.volume,6)),row("進口密度","kg/m³",fmt(s.flowInput.rho,6))]:[]),
    row("總質量流率","kg/s",fmt(s.mass,5),fmt(s.mass,5)),row("管內流速 · 均相","m/s",r.speedIn,r.speedOut),
    row("質量通量","kg/(m²·s)",r.G),row("管內平均熱傳係數","W/(m²·K)",r.hi),
    row("直管摩擦壓降","kPa",fmt(r.friction/1000,6)),...(evap?[row("加速壓降","kPa",fmt(r.acceleration/1000,6))]:[]),row("回彎壓降","kPa",fmt(r.local/1000,6)),row("冷媒側總壓降","kPa",fmt(r.dp/1000,6))
  ]);
  const geometry=group("04　盤管幾何與面積統計",[
    row("迎風面積 W × H","m²",fmt(g.face,5)),row("迎風淨截面積","m²",fmt(g.open,5)),
    row("總氣側換熱面積 Aₒ","m²",g.outer),row("總管內面積 Aᵢ","m²",g.inner),
    row("鰭片效率","%",100*g.eta),row("管排數","排",s.rows),row("每排管數","支",s.across),
    row("迴路數","路",s.paths),row("單迴路串聯管數","支",g.count/s.paths),
    row("單迴路彎頭數","個",g.count/s.paths-1),row("直管總數","支",g.count),row("直管總長","m",g.total),
    row("段距 / 列距","mm",fmt(s.pt)+" / "+fmt(s.pl)),row("管外徑 / 內徑","mm",fmt(s.od)+" / "+fmt(s.id)),
    ...(r.pressureAir.sources.fin.profileSize?[row(r.pressureAir.sources.fin.profileLabel,"mm",r.pressureAir.sources.fin.profileSize)]:[]),
    row("鰭片節距 / 厚度","mm",fmt(s.fp)+" / "+fmt(s.th)),
    row("單管有效長","mm",s.length),
    row("每管基礎段 ／ 每路實算段","段",r.trace.perTube+" ／ "+r.trace.steps),
    row("基礎段長","mm",r.trace.cutLength),
    row("管 / 鰭片導熱係數","W/(m·K)",fmt(s.kt)+" / "+fmt(s.kf))
  ]);
  return `<table class="summary">
    <caption>Output Summary　·　${evap?"蒸發器":"冷凝器"}</caption>
    <thead><tr><th>項目</th><th>單位</th><th>入口</th><th>出口</th></tr></thead>
    ${summary+air+refrigerant+geometry}</table>
    <div class="plots" id="plot">${temperatures(r,s)+psychrometric(r,s)+resistance(r)+pressure(r,evap)+lengths(r,s)+section(s)}</div>
    <p class="balance-note">空氣側熱傳／壓降　${r.models[0]} ／ ${r.models[1]}　·　冷媒兩相熱傳／直管摩擦　${r.models[2]} ／ ${r.models[3]}<br>換熱量列絕對值。熱平衡以兩側質量流率與比焓差核對，誤差分母取兩側較大換熱量（下限 1 W）。此為模型內部一致性檢核。</p>`;
}
