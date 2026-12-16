export const fmt=(v,d=3)=>typeof v==="number"?v.toLocaleString("zh-TW",{maximumFractionDigits:d}):v??"—";
const colors=["#c1592c","#137769","#286aa3"];
const txt=(x,y,t,anchor="middle",color="#455f65")=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}">${t}</text>`;
const stroke=(points,color,width=2.5)=>`<polyline points="${points}" stroke="${color}" stroke-width="${width}" fill="none" stroke-linejoin="round"/>`;
const bar=(x,y,w,h,c)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}" rx="2"/>`;
const ticks=[0,.25,.5,.75,1];
function chart(title,body,description){
  return `<figure><h3>${title}</h3><svg role="img" aria-label="${title}" viewBox="0 0 540 224">${body}</svg><figcaption>${description}</figcaption></figure>`;
}
function grid(xLabel,yLabel){
  return ticks.map(t=>stroke(`60,${184-146*t} 510,${184-146*t}`,"#dce5e5",1)+
    txt(51,189-146*t,yLabel(t),"end")+txt(60+450*t,208,xLabel(t))).join("");
}
function lengths(r,s){
  let x=23;
  const order=s.mode==="evap"?[2,1,0]:[0,1,2];
  const body=order.map((k,i)=>{
    const f=r.fractions[k],w=494*f,y=107+i*43;
    const part=bar(x,25,w,43,colors[k]);
    x+=w;
    return part+bar(24,y-13,12,12,colors[k])+txt(46,y,["過熱區","兩相區","過冷區"][k],"start")+
      txt(330,y,fmt(f*100,2)+" %","end")+txt(515,y,fmt(f*r.g.total/s.paths)+" m","end");
  }).join("");
  return chart("冷媒相態與流路長度",body,"由入口至出口，依分段比焓估算單迴路直管長度，不含回彎。");
}
function temperatures(r){
  const air=r.segments.map(z=>z.air);
  const min=Math.floor(Math.min(...air,...r.profile)),span=Math.max(1,Math.ceil(Math.max(...air,...r.profile))-min);
  const curve=(data,mid,color)=>stroke(data.map((v,i)=>
    [60+450*(i+mid)/(data.length-1+2*mid),184-146*(v-min)/span].join(",")).join(" "),color);
  return chart("沿程溫度分布 · °C",txt(60,21,"━ 冷媒","start",colors[0])+txt(166,21,"━ 局部出風","start",colors[2])+
    grid(t=>100*t+"%",t=>fmt(min+span*t,2))+curve(r.profile,0,colors[0])+curve(air,.5,colors[2]),
    "橫軸為冷媒流路進度。各段採相同進風，冷媒曲線按逐管入口壓力估算，出口表值另計壓降。");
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
      body+=`<circle cx="${x}" cy="${y}" r="${radius}" fill="#d9e6e3" stroke="#254f49"/>
        <circle cx="${x}" cy="${y}" r="${radius*s.id/s.od}" fill="white" stroke="#254f49"/>`;
    }
  }
  return chart("管排剖面 · 錯列",body+txt(270,215,`迎風面 ${s.length} × ${fmt(s.pt*s.across)} mm`),
    `管排數 ${s.rows} 排，每排 ${s.across} 支，圖示前 ${count} 支。箭頭表示氣流方向。`);
}
function refrigerantProfile(r){
  const low=Math.floor(Math.min(...r.profile,r.bubble))-1;
  const span=Math.ceil(Math.max(...r.profile,r.ts))+1-low;
  const y=t=>184-146*(t-low)/span;
  const points=r.profile.map((t,i)=>[60+450*i/(r.profile.length-1),y(t)].join(",")).join(" ");
  const band=bar(60,y(r.ts),450,Math.max(1,y(r.bubble)-y(r.ts)),"#c2e4dd");
  return chart("冷媒沿程溫度與飽和區 · °C",
    txt(60,21,"━ 管內溫度","start",colors[1])+txt(236,21,"泡點至露點 · 淺綠色","start")+
    grid(t=>100*t+"%",t=>fmt(low+span*t,2))+band+stroke(points,colors[1]),
    `入口壓力下的泡點為 ${fmt(r.bubble)} °C，露點為 ${fmt(r.ts)} °C。橫軸為單迴路進度。`);
}
function distribution(r){
  const bins=Array.from({length:8},()=>[0,0]);
  r.segments.forEach(({heat,drop},i)=>{
    const b=bins[Math.floor(i*8/r.segments.length)];
    b[0]+=heat/1000;
    b[1]+=drop/1000;
  });
  const max=Math.max(...bins.flat())*1.1||1;
  const body=bins.map((b,i)=>b.map((v,k)=>{
    const h=146*v/max,x=72+i*56+17*k;
    return `<g><title>第 ${i+1} 段 · ${fmt(v,4)} ${k?"kPa":"kW"}</title>${bar(x,184-h,15,h,colors[k+1])}</g>`;
  }).join("")).join("");
  return chart("等長流路分段 · 熱傳與壓降",txt(60,21,"■ 換熱量 kW","start",colors[1])+txt(231,21,"■ 冷媒壓降 kPa","start",colors[2])+
    grid(t=>100*t+"%",t=>fmt(max*t,2))+body,
    "每組柱代表 1/8 流路的換熱量與壓降。回彎損失計入各直管末段，未解析實際逐排接管。");
}
function psychrometric(r,s){
  const lo=r.curves[0][0][0],hi=r.curves[0].at(-1)[0],max=Math.ceil(r.curves[2].at(-1)[1]);
  const point=(t,w)=>[60+450*(t-lo)/(hi-lo),184-146*w/max];
  const a=point(s.air,r.w*1000),b=point(r.airOut,r.wo*1000);
  const curves=r.curves.map((curve,i)=>stroke(curve.map(p=>point(...p).join(",")).join(" "),"#8ea9ae",1.5)+
    txt(534,point(...curve.at(-1))[1]+4,[30,60,100][i]+"%","end")).join("");
  const dot=(p,c)=>`<circle cx="${p[0]}" cy="${p[1]}" r="5" fill="${c}" stroke="white"/>`;
  return chart("濕空氣狀態變化 · 乾球溫度 °C",txt(60,20,"含濕量 g/kg 乾空氣","start")+
    txt(305,20,"● 進風","start",colors[0])+txt(396,20,"● 出風","start",colors[2])+
    grid(t=>fmt(lo+t*(hi-lo),1),t=>fmt(max*t,1))+curves+
    stroke(a.join(",")+" "+b.join(","),colors[1],3)+dot(a,colors[0])+dot(b,colors[2]),
    "灰線為入口大氣壓下的相對濕度等值線。連線表示進出口狀態差。");
}

export function reportHTML(r,s){
  const g=r.g,evap=s.mode==="evap",{qKW:q,pass,sensible,latent,errorPct}=r.summary;
  const row=(name,unit,a,b)=>`<tr><th scope="row">${name}</th><td>${unit}</td>${b===undefined?
    `<td colspan="2">${fmt(a)}</td>`:`<td>${fmt(a)}</td><td>${fmt(b)}</td>`}</tr>`;
  const group=(title,rows)=>`<tbody><tr><th colspan="4" scope="rowgroup">${title}</th></tr>${rows.join("")}</tbody>`;
  const summary=group("01　整體性能摘要",[
    row(evap?"總換熱量 · 冷卻":"總換熱量 · 加熱","kW",q),
    row("顯熱量","kW",sensible),
    row("潛熱量","kW",latent),
    row("顯熱比 SHF","—",fmt(r.shr,4)),
    row(r.phase==="液態"?"出口過冷度":r.phase==="過熱蒸氣"?"出口過熱度":"出口過冷度／過熱度","K",r.margin??"兩相，不適用"),
    row("整體熱導 UA","W/K",r.ua),
    row("冷媒側換熱量","kW",fmt(Math.abs(r.refDuty)/1000,5)),
    row("空氣側換熱量","kW",fmt(Math.abs(r.airDuty)/1000,5)),
    row("熱平衡相對誤差 ≤ 0.1%","%",fmt(errorPct,6)+(pass?" · 通過":" · 需檢查"))
  ]);
  const air=group("02　空氣側進出狀態",[
    row("乾球溫度","°C",s.air,r.airOut),row("相對濕度","%",s.rh,r.rhOut),
    row("濕空氣比焓","kJ/kg 乾空氣",r.hAir/1000,r.ho/1000),
    row("含濕量","g/kg 乾空氣",r.w*1000,r.wo*1000),
    row("比容","m³/kg 乾空氣",r.vol,r.volOut),
    row("乾空氣質量流率","kg/s",r.dry,r.dry),
    row("濕空氣質量流率","kg/s",r.dry*(1+r.w),r.dry*(1+r.wo)),
    row("體積流量","m³/h",s.flow,r.dry*r.volOut*3600),
    row("迎面風速","m/s",g.velocity,r.dry*r.volOut/g.face),
    ...(evap?[row("凝結水量","kg/h",r.cond*3600)]:[]),
    row("空氣側壓降（平片估算）","Pa",g.dpAir),row("雷諾數 Re","—",fmt(g.re,0)),
    row("氣側熱傳係數","W/(m²·K)",g.ha),row("平均表面溫度","°C",r.film)
  ]);
  const refrigerant=group("03　冷媒側進出狀態",[
    row("相態","—",evap?"兩相":s.mode==="dew" && s.sh===0?"飽和蒸氣":"蒸氣",r.phase),
    row("乾度","—",evap?s.xin:"—",r.phase==="兩相"?fmt(r.quality,4):"—"),
    row("冷媒溫度","°C",r.tin,r.tout),row("絕對壓力","kPa",r.pin/1000,r.pout/1000),
    row("飽和露點溫度","°C",r.ts,r.dewOut),row("飽和泡點溫度","°C",r.bubble,r.bubbleOut),
    row("溫度滑移","K",r.glide,r.dewOut-r.bubbleOut),
    row("比焓（"+r.basis+"）","kJ/kg",r.hin/1000,r.h/1000),
    row("總質量流率","kg/s",fmt(s.mass,5),fmt(s.mass,5)),row("管內流速 · 均相","m/s",r.speedIn,r.speedOut),
    row("質量通量","kg/(m²·s)",r.G),row("管內平均熱傳係數","W/(m²·K)",r.hi),
    row("直管摩擦壓降","kPa",r.friction/1000),...(evap?[row("加速壓降","kPa",r.acceleration/1000)]:[]),row("回彎壓降","kPa",r.local/1000),row("冷媒側總壓降","kPa",r.dp/1000)
  ]);
  const geometry=group("04　盤管幾何與面積統計",[
    row("迎風面積 W × H","m²",fmt(g.face,5)),row("最小自由流通面積","m²",fmt(g.open,5)),
    row("總氣側換熱面積 Aₒ","m²",g.outer),row("總管內面積 Aᵢ","m²",g.inner),
    row("鰭片效率","%",100*g.eta),row("管排數","排",s.rows),row("每排管數","支",s.across),
    row("並聯迴路","路",s.paths),row("單迴路串聯管數","支",g.count/s.paths),
    row("單迴路彎頭數","個",g.count/s.paths-1),row("直管總數","支",g.count),row("直管總長","m",g.total),
    row("段距 / 列距","mm",fmt(s.pt)+" / "+fmt(s.pl)),row("管外徑 / 內徑","mm",fmt(s.od)+" / "+fmt(s.id)),
    row("鰭片節距 / 厚度","mm",fmt(s.fp)+" / "+fmt(s.th)),
    row("單管有效長","mm",s.length),
    row("管 / 鰭片導熱係數","W/(m·K)",fmt(s.kt)+" / "+fmt(s.kf))
  ]);
  return `<table class="summary">
    <caption>Output Summary</caption>
    <thead><tr><th>項目</th><th>單位</th><th>入口</th><th>出口</th></tr></thead>
    ${summary+air+refrigerant+geometry}</table>
    <div class="plots" id="plot">${lengths(r,s)+temperatures(r)+section(s)+refrigerantProfile(r)+distribution(r)+psychrometric(r,s)}</div>
    <p class="balance-note">換熱量列絕對值。熱平衡以兩側質量流率與比焓差核對，誤差分母取兩側較大換熱量（下限 1 W）。此為模型內部一致性檢核。</p>`;
}