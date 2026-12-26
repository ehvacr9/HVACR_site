import {fluidLabel,groups} from "./coil-model.js?v=45";

const $=id=>document.getElementById(id);
const definitions={
  air:["Tdb,in","氣流接觸盤管前的乾球溫度。"],
  rh:["RH","進風水蒸氣分壓占同溫飽和蒸氣壓的百分比。"],
  flow:["V̇ₐ","入口實際體積流量。盤管面速為每秒風量除以迎風面積。"],
  atm:["Patm","進風環境的絕對壓力，影響空氣密度與質量流率。"],
  fluid:["冷媒種類","冷媒種類決定飽和溫度與壓力的對應關係。"],
  sat:["Tₛₐₜ","入口壓力對應的飽和蒸氣露點，混合冷媒泡點可能不同。"],
  sh:["ΔTₛₕ","入口蒸氣溫度高於同壓露點的溫差。"],
  pressure:["Pᵢₙ","冷媒進入盤管的絕對壓力，非壓力錶讀值。"],
  temp:["Tᵢₙ","冷媒入口實際溫度，冷凝時須不低於露點。"],
  xin:["xᵢₙ","入口蒸氣質量占兩相冷媒總質量的比例。"],
  mass:["ṁᵣ","所有迴路的冷媒質量流率總和。"],
  rows:["管排數 · Depth Rows","沿氣流方向計數，每一垂直欄為一排。"],
  across:["Nₜ","同一垂直欄的直管支數。迎風高度 H = Nₜ × Pₜ。"],
  length:["L","兩端板內側面間的直管長度，不含端板及外側回彎。"],
  pt:["段距 Pₜ","同一欄上下相鄰兩管圓心的垂直距離，垂直於氣流。"],
  pl:["列距 Pₗ","相鄰管欄中心線沿氣流方向的投影距離，不取斜向管心距。"],
  od:["Dₒ","管外壁直徑，決定鰭片接觸尺寸。"],
  id:["Dᵢ","管內流通直徑。單管流通面積為 πDᵢ² / 4。"],
  surfaceType:["管內表面","內螺紋管依相態及質量通量修正熱傳與摩擦壓降。"],
  kt:["kₜ","管壁材料導熱係數。壁厚為外徑與內徑之差的一半。"],
  pattern:["管陣","錯列的相鄰排偏移半個段距，順排的管心對齊。"],
  fp:["鰭片節距 · Fin Pitch","相鄰鰭片厚度中心面間距。淨間距 s = Fₚ − δf。"],
  th:["δf","單片鰭片兩側表面間的法向距離。"],
  kf:["kf","鰭片材料導熱係數，影響鰭片效率。"],
  styleFin:["片型","平板型鰭片為連續平面，波浪型鰭片使流道起伏，裂口型鰭片以切口中斷邊界層，百葉窗型鰭片以傾斜葉片導流。"],
  paths:["迴路數","冷媒從入口分流到出口匯合的並聯流路總數。等長配管時，每路串聯管數＝總管數 ÷ 迴路數，每路回彎數＝每路串聯管數 − 1。"],
};
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
const format=n=>+n.toFixed(3);
const copper="#a94e20",steel="#607d8b",green="#185a4a";
const line=(x,y,u,v,color=steel,width=1)=>`<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${color}" stroke-width="${width}"/>`;
const rect=(x,y,w,h,fill)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${steel}"/>`;
const text=(x,y,value)=>`<text x="${x}" y="${y}" text-anchor="middle">${value}</text>`;
const mark=(key,body)=>`<g data-key="${key}">${body}</g>`;
function dimension(key,x,y,w,label,vertical=false){
  const transform=vertical?`translate(${x} ${y}) rotate(-90)`:`translate(${x} ${y})`;
  const a=Math.min(6,w/3);
  return mark(key,`<g transform="${transform}">${line(0,0,w,0,green)}
    <path fill="currentColor" d="M0 0l${a} -2v4Z M${w} 0l-${a} -2v4Z"/>
    ${line(0,-4,0,14)}${line(w,-4,w,14)}${text(w/2,-6,label)}</g>`);
}
function draw(){
  const value=id=>$(id).valueAsNumber;
  const [L,n,m,pt,pl,od,di,fp,th]=["length","rows","across","pt","pl","od","id","fp","th"].map(value);
  const board=$("projections"),data=$("drawing-data");
  if(![L,n,m,pt,pl,od,di,fp,th].every(v=>v>0 && Number.isFinite(v)) ||
     !Number.isInteger(n)||!Number.isInteger(m)||n*m>5000 || di>=od || th>=fp || od>=pt ||
     ["length","rows","across","pt","pl","od","id","fp","th"].some(id=>!$(id).validity.valid)){
    board.textContent="請檢查盤管尺寸、管徑與鰭片間距。";
    data.replaceChildren();
    return;
  }
  const H=m*pt,D=n*pl,stagger=$("staggered").checked && n>1;
  const scale=Math.min(300/L,152/H,152/D);
  const W=L*scale,h=H*scale,d=D*scale,x=200-W/2,y=120-h/2,z=120-d/2;
  const tubeY=(i,j)=>(j+.5+(stagger?(i%2?.25:-.25):0))*pt;
  const fins=Math.min(60,Math.max(1,Math.floor(L/fp)));
  const feature=$("styleFin").value;
  function face(top){
    const a=top?z:y,b=top?d:h;
    return rect(x,a,W,b,"#e5eff3")+
      mark("fp",repeat(fins,i=>{
        const u=x+(i+.5)*W/fins;
        return top && feature==="wave"?
          `<path d="M${u} ${a} q3 ${b/4} 0 ${b/2}t0 ${b/2}" fill="none" stroke="#819ba7"/>`:
          `<g stroke-dasharray="${feature==="slit"?"4 3":feature==="louver"?"2 2":"none"}">${line(u,a,u,a+b,"#97afba",Math.min(2,.5+th/fp*4))}</g>`;
      }))+
      mark(top?"rows":"across",repeat(top?n:m,i=>{
        const v=top?z+d-(i+.5)*pl*scale:y+tubeY(0,i)*scale;
        return line(x-5,v,x+W+5,v,copper,Math.max(.6,od*scale))+
          line(x-5,v,x+W+5,v,"#fdba74",Math.max(.3,di*scale));
      }))+
      rect(x-3,a,3,b,"#a5b9c3")+rect(x+W,a,3,b,"#a5b9c3")+
      dimension("length",x,a-12,W,"L "+L)+
      dimension(top?"pl":"pt",x-15,a+b,b,(top?"D ":"H ")+format(top?D:H),true);
  }
  const sideScale=Math.min(188/D,152/H),u=200-D*sideScale/2,v=120-H*sideScale/2;
  const airColor=$("coil").dataset.duty==="evap"?"#0284c7":"#dc6422";
  const side=repeat(n,i=>repeat(m,j=>{
    const cx=u+(i+.5)*pl*sideScale,cy=v+tubeY(i,j)*sideScale;
    const circle=(diameter,fill)=>`<circle cx="${cx}" cy="${cy}" r="${diameter*sideScale/2}" fill="${fill}" stroke="${copper}" stroke-width=".65"/>`;
    return mark("od",circle(od,"#fdba74"))+mark("id",circle(di,"white"));
  })) + dimension("pl",u,v-12,D*sideScale,"D "+format(D))+
    dimension("pt",u-12,v+H*sideScale,H*sideScale,"H "+format(H),true)+
    mark("flow",repeat(3,i=>{
      const cy=120+(i-1)*Math.min(36,H*sideScale/3);
      const edge=u-40;
      return line(edge-48,cy,edge-2,cy,green,1.7)+line(415-u,cy,461-u,cy,airColor,1.7)+
        `<path fill="${green}" d="M${edge} ${cy}l-9 -4v8Z"/><path fill="${airColor}" d="M${463-u} ${cy}l-9 -4v8Z"/>`;
    }));
  // Orthographic axes: front X down-right, depth up-right, height down.
  const k=Math.min(340/(.866*(L+D)),178/(H+.5*(L+D)));
  const project=(a,b,c)=>[200+.866*k*(a+b-(L+D)/2),112+k*(c-H/2+.5*(a-b-(L-D)/2))];
  const poly=(points,fill)=>`<polygon points="${points.map(p=>project(...p).join(",")).join(" ")}" fill="${fill}" stroke="${steel}"/>`;
  const iso=poly([[0,0,0],[0,D,0],[L,D,0],[L,0,0]],"#edf5f8")+
    poly([[0,0,0],[L,0,0],[L,0,H],[0,0,H]],"#cadae2")+
    poly([[L,0,0],[L,D,0],[L,D,H],[L,0,H]],"#9fb6c3")+
    repeat(fins,i=>{
      const a=(i+.5)*L/fins;
      return line(...project(a,D,0),...project(a,0,0),"#90a9b4",.7)+line(...project(a,0,0),...project(a,0,H),steel,.8);
    })+repeat(n,i=>repeat(m,j=>{
      const [cx,cy]=project(L,(i+.5)*pl,tubeY(i,j));
      return `<ellipse cx="${cx}" cy="${cy}" rx="${od*k*.36}" ry="${od*k*.5}" stroke="${copper}" fill="#fdba74"/>`;
    }));
  function view(title,en,image,note){
    return `<figure><figcaption>${title} <small>${en}</small></figcaption><svg viewBox="0 0 400 236" role="img" aria-label="${title}">${image}${text(200,225,note)}</svg></figure>`;
  }
  const area=L*H/1e6;
  board.innerHTML=view("上視圖","Top",face(true),"↑ 進風　·　"+n+" 排　 Pl "+pl+" mm")+
    view("立體圖","Isometric",iso,n*m+" 支　·　"+$("paths").value+" 迴路")+
    view("前視圖","Front",face(false),"迎風 "+format(area)+" m²　·　"+(Number.isFinite(value("flow"))?format(value("flow")/3600/area)+" m/s":"—"))+
    view("右視圖","Right",side,(stagger?"錯列":"順排")+"　"+n+" × "+m+"　 Pt "+pt+" mm");
  const stats=[
    ["管束尺寸 W × H × D",[L,H,D].map(format).join(" × ")+" mm"],
    ["管徑 Ø 外／內",od+" / "+di+" mm"],
    [$("styleFin").selectedOptions[0].text+"節距",fp+" mm"],
    ["進口空氣",($("air").value||"—")+" °C / "+($("rh").value||"—")+" %"],
    ["冷媒種類",fluidLabel($("fluid").value)]
  ];
  data.replaceChildren(...stats.map(([label,value])=>{
    const item=document.createElement("span"),b=document.createElement("b");
    b.textContent=value;
    item.append(label,b);
    return item;
  }));
}
const symbolsById={
  rows:"Nᵣ",across:"Nₜ",paths:"N꜀",pt:"Pₜ",pl:"Pₗ",od:"Dₒ",id:"Dᵢ",length:"L",
  kt:"kₜ",fp:"Fₚ",th:"δf",kf:"kf",air:"Tdb",mass:"ṁᵣ",sat:"Tsat",sh:"ΔTsh",
  pressure:"Pin",temp:"Tin",xin:"xin",rh:"RH",atm:"Patm",flow:"V̇ₐ"
};
const extra={
  pattern:["管陣安排型式"],surfaceType:["管內表面"],styleFin:["鰭片形狀"],
  airBasis:["風量輸入","選擇固定空氣進口風量或固定盤管面速。"],
  faceSpeed:["盤管面速","入口實際體積流率除以盤管迎風面積，採整面平均值。","Vfr","m/s"],
  flowBasis:["流率類型","選擇質量或進口實際體積作為總流率基準。"],
  refVolume:["冷媒體積流率","進口狀態下所有迴路的實際體積流率，兩相採均相密度。","V̇ᵣ","m³/h"],
  fluid:["冷媒種類"],
  routePreset:["接管配置","同排沿高度、跨排沿深度往返，預設等長並聯直接接至出口集管。總管數無法整除時，各路最多相差一支。"],
  estimate:["僅估算等長迴路，略過實體接管","預設各迴路等長、流量均分，略過集管壓降、逐管分流與進風分布。取消勾選後可設定實體接管。"],
  headerMode:["進出口集管","U 型同端進出，Z 型異端進出。依支路行序沿兩支集管等距分布，逐段計算沿程摩擦。理想集管忽略壓降。"],
  headerPhase:["進口兩相分配","均相流採等焓支取。氣液分離依 Ablanque 等人（2010）式（7），在水平集管向上支取時，以局部質量流率比求支口乾度，剩餘冷媒流向下一支口。Seeger 空氣／水資料外推至冷媒與異徑支口，僅供敏感度分析，不適用垂直集管或水平側接。"],
  headerLoss:["集管壓降模型","90° 銳邊三通以熱傳管內徑作支口徑。Idelchik 分流與 Crane 匯流係數以共用腿動壓為基準，靜壓降另扣動壓回復。兩相採均相估算。僅沿程摩擦可供基準比較。"],
  headerIn:["進口集管內徑","分流集管的流道內徑，沿程流量在各支口後遞減。","Dᵢₙ","mm"],
  headerOut:["出口集管內徑","匯流集管的流道內徑，沿程流量隨各支路匯入而增加。","Dₒᵤₜ","mm"],
  headerSpan:["首末支口距","兩集管共用的首末支口中心距。段長為該距離除以迴路數減一。獨立三通假設以段長大於集管內徑為宜，未計外部接管與高差。","Lₕ","mm"],
  lossBasis:["自訂 f 的試驗基準","以試驗反算摩擦因子時是否已扣除進出口損失，決定能否另外指定局部損失係數。"],
  kc:["進口收縮損失","僅自訂芯體摩擦時，另計進口收縮損失。","Kc"],
  ke:["出口擴張損失","僅自訂芯體摩擦時，另計出口擴張損失。","Ke"],
  control:["求解條件","選擇固定流量或指定出口狀態反求。"],
  target:["出口目標","指定出口相對飽和溫度的溫差。","ΔT","K"],
  routes:["管號序列","每路一行，依冷媒流向輸入數字，每支管恰好使用一次。行數等於迴路數時直連出口集管，多出的一行為共同尾管。"],
  airProfileMode:["進風分布","沒有量測資料時維持均勻進風。量測分布依各高度風速積分並保持總風量，逐管計算氣側熱傳與壓降。風量加權的等效壓降不代表各高度靜壓差相同。"],
  airProfile:["外框尺寸與測點","首行輸入外框高 H 和頂緣至首管中心距 d。後續輸入向下量的測點位置 y 和風速 V。有效範圍扣除上下各 3 mm。","y, V","mm, m/s"],
  finProfile:["鰭片細部尺寸","標準與試驗規格的壓紋尺寸不同。所選尺寸同時用於乾面與濕面，管徑、節距與片厚仍須按實際資料輸入。"],
  wetModel:["蒸發器濕面修正","依片型、幾何與局部雷諾數選用濕面顯熱及摩擦因子。超出範圍保留乾面因子並提示。乾面對照只停用因子修正，仍計入除濕。"],
  airHeat:["空氣側熱傳","依鰭片形狀選用 Wang 等人的 Colburn j 或自訂冪律。","j"],
  airDrop:["空氣側壓降","乾面自動式已包含進出口損失。平板濕面式採分列式，依各管濕段權重另估進出口損失。","f"],
  refHeat:["冷媒側熱傳","選擇兩相區熱傳關聯式。","hᵣ"],
  refDrop:["冷媒側壓降","選擇兩相直管摩擦模型。","ΔPᵣ"],
  ncuts:["每管基礎分段數","單管軸向初始等分數，實算可在邊界細分。","Nseg","段"]
};
for(const key of ["j","f"]){
  extra[key+"C"]=[key+" 冪律係數","自訂冪律時必填。","C"];
  extra[key+"M"]=[key+" 冪律指數","設為零時因子為定值。","m"];
}
const relations=[
  "H = Nₜ × Pₜ　　Ntotal = Nᵣ × Nₜ",
  "δₜ = (Dₒ − Dᵢ) / 2　　Ai = π Dᵢ L Ntotal",
  "s = Fₚ − δf",
  "Afr = L × H　　Vfr = (V̇ₐ / 3600) / Afr",
  "ṁᵣ = ρᵢₙ × V̇ᵣ / 3600 = Σ ṁᵣ,c",
  "j = Cⱼ Reᵐ　　f = Cf Reᵐ　（自訂模式）",
  "ΔL = L / Nseg　　Σ ṁᵣ,c = ṁᵣ　　ΔP₁ ≈ ΔP₂ ≈ …"
];

function fillTable(panel,index,defaults){
  $("relation").textContent=relations[index];
  const body=$("param-rows");
  body.replaceChildren();
  const evaporating=$("coil").dataset.duty==="evap";
  const metadata=new Map(groups.flatMap(([,fields])=>fields.map(row=>[row[0],row])));
  for(const field of panel.querySelectorAll("input,select,textarea")){
    if(field.type==="radio" && !field.defaultChecked) continue;
    const key=field.type==="radio"?field.name:field.id;
    if(field.closest("label[hidden],#loss-params[hidden],#header-dims[hidden],#network-panel[hidden],#profile-table")) continue;
    if(key==="airProfile"&&$("profile-editor").hidden) continue;
    const data=metadata.get(key),custom=extra[key];
    let name=data?.[1]??custom[0];
    let meaning=custom?.[1]??definitions[key][1];
    let symbol=symbolsById[key]??custom?.[2]??"—";
    const unit=(data?.[2]??custom?.[3]??"—").replace("W/m·K","W/(m·K)");
    let initial=(evaporating?defaults[key]:null)??field.defaultValue;
    let range=field.min&&field.max?field.min+" – "+field.max:field.min?"≥ "+field.min:"有限實數";
    if(key==="estimate"){initial=field.defaultChecked?"勾選":"不勾選";range="勾選或取消"}
    if(key==="pattern"){initial="錯列";range="錯列、順排"}
    if(field.options){
      const options=[...field.options].filter(o=>!o.hidden&&!o.disabled);
      initial=[...field.options].find(o=>o.value===initial)?.text??field.options[0].text;
      range=options.map(o=>o.text).join("、");
    }
    if(key==="sat"){name="目標出口露點";meaning="指定出口飽和蒸氣露點，入口壓力由逐管壓降反求。"}
    if(key==="faceSpeed"){initial="依面積換算";range="換算風量 1–500000 m³/h"}
    if(key==="mass") name="冷媒質量流率";
    if(key==="refVolume"){range="換算後 0.0001–100 kg/s";initial="依密度換算"}
    if(key==="pressure") name="冷媒進口壓力";
    if(key==="temp") name="冷媒進口溫度";
    if(key==="target"){name=evaporating?"出口過熱度":"出口過冷度";range="> 0"}
    if(key==="routes") range="最多 "+field.maxLength+" 字元";
    if(key==="airProfile") range="1～16 點，位置由上至下遞增";
    if(key==="ncuts") initial="自動";
    if(key==="airProfile") initial="均勻";
    const tr=body.insertRow();
    tr.dataset.key=key;
    tr.tabIndex=0;
    [symbol,name,unit,initial||"—",range].forEach((value,i)=>{
      const td=tr.insertCell();
      td.textContent=value;
      if(i===1){
        const info=document.createElement("small");
        info.textContent=meaning;
        td.append(info);
      }
    });
  }
}

function detailGuide(defaults){
const num=id=>$(id).valueAsNumber;
const fmt=n=>Number.isFinite(n)?String(+n.toFixed(3)):"—";
const value=id=>fmt(num(id));
const safe=(id,fallback)=>$(id).validity.valid?num(id):fallback;
const sub=(letter,suffix)=>`${letter}<tspan dy="4" font-size="72%">${suffix}</tspan><tspan dy="-4"> </tspan>`;
const label=(x,y,t,anchor="middle",cls="")=>`<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;
const line=(d,cls="")=>`<path class="${cls}" d="${d}"/>`;
const arrow=d=>`<path class="arrow" d="${d}" marker-end="url(#tip)"/>`;
const dim=d=>`<path class="dimension" d="${d}" marker-start="url(#tip)" marker-end="url(#tip)"/>`;
const ext=d=>line(d,"extension");
const rect=(x,y,w,h,fill,stroke="none")=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}"/>`;
const circle=(x,y,r,fill,stroke="none")=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}"/>`;
const heading=(x,t)=>label(x,26,t,"start","view-name");
const note=(x,y,t)=>label(x,y,t,"middle","note");
function gradient(id,colors,diagonal=false){
  const stops=colors.map((color,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${color}"/>`);
  return `<linearGradient id="${id}" x2="${diagonal?1:0}" y2="1">${stops.join("")}</linearGradient>`;
}
function resources(){
  return `<defs>
    ${gradient("copper",["#9a3412","#e68c51","#ffdfb2","#fdba74","#cc6936","#9a3412"])}
    ${gradient("rim",["#b45309","#ffddae","#fdba74","#b45309"],true)}
    ${gradient("bore",["#334155","#526d7a","#b8d3da"],true)}
    ${gradient("alloy",["#64748b","#e2e8f0","#f1f5f9","#91a9b7","#526d7a"])}
    <pattern id="hatch" patternUnits="userSpaceOnUse" width="6" height="6">
      <path d="M0 6L6 0" style="stroke:#9a3412;stroke-width:.7"/>
    </pattern>
    <marker id="tip" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto-start-reverse"><polygon points="0,0 10,3.5 0,7" fill="context-stroke"/></marker>
    <marker id="hot" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto-start-reverse"><polygon points="0,0 10,3.5 0,7" fill="#ea580c"/></marker>
  </defs>`;
}
function metal(d,width,colors){
  return colors.map((stroke,i)=>`<path d="${d}" style="stroke:${stroke};stroke-width:${[width+3,width,width*.55,width*.2][i]}"/>`).join("");
}
function pipe(d,width=15){
  return metal(d,width,["#9a3412","#cd6f38","#fdba74","#ffdeb1"]);
}
function cap(x,y,r,bore){
  return circle(x,y,r,"url(#rim)","#9a3412")+circle(x,y,r*bore,"url(#bore)","#b45309");
}
const symbols={air:sub("T","db,in"),atm:sub("P","atm"),flow:sub("V̇","a"),mass:sub("ṁ","r"),
  sh:sub("ΔT","sh"),sat:sub("T","sat"),pressure:sub("P","in"),temp:sub("T","in"),xin:sub("x","in"),
  pt:"段距 "+sub("P","t"),pl:"列距 "+sub("P","l"),od:sub("D","o"),id:sub("D","i"),
  kt:sub("k","t"),kf:sub("k","f"),th:sub("δ","f")};

  const titles=["迎風面與氣流方向","冷媒狀態與流向","管陣、段距與列距","單管截面與有效管長","鰭片節距與厚度","接管與支路流向","關聯式模型","單管分段"];
  let report;
  const svg=$("detail"),caption=$("definition");
  let selected=0,focus,hover;
  function refresh(){
    const key=hover||focus;
    const routing=selected===6&&(key?.startsWith("header")||["estimate","routes","routePreset"].includes(key));
    const index=key?.startsWith("airProfile")?0:routing?5:[2,3,4,0,1,6,7][selected];
    const title=titles[index];
    $("detail-title").textContent=title;
    svg.setAttribute("aria-label",title);
    const invalid=["rows","across","paths","length","pt","pl","od","id","fp","th"].some(id=>!$(id).validity.valid);
    if(invalid){
      svg.innerHTML=label(470,180,"請完成尺寸與數量設定");
      caption.textContent="請檢查數值範圍。";
      return;
    }
    svg.innerHTML=resources()+draw(index,key);
    const info=key==="faceSpeed"?["盤管面速",extra.faceSpeed[1]]:key==="sat" && !$("estimate").checked && $("control").value==="outlet"?
      ["出口露點","指定出口飽和蒸氣露點，入口壓力由逐管壓降反求。"]:
      key==="paths" && !$("estimate").checked?["迴路數","實體管網中並聯的支路數，共用管段不另計迴路。"]:
      key==="finProfile"||key==="wetModel"||key?.startsWith("header")||key?.startsWith("airProfile")?extra[key].slice(0,2):definitions[key];
    caption.textContent=info?info.join("　"):index===5?$("route-info").textContent && !$("estimate").checked?$("route-info").textContent:"各路等長均分，圖中僅示意分流與匯流。":
      index===6?"上列為空氣側，下列為冷媒側。實際代入值見計算過程。":
      index===7?$("grid-info").textContent:"聚焦參數以查看尺寸與工況定義。";
  }
  const dialog=$("param-help"),body=$("param-rows");
  $("show-definitions").onclick=()=>{
    const panel=document.getElementById($("node-"+selected).getAttribute("aria-controls"));
    fillTable(panel,selected,defaults);
    focus=hover=null;
    refresh();
    dialog.showModal();
    dialog.querySelector(".help-body").scrollTop=0;
    dialog.querySelector(".sheet").scrollLeft=0;
  };
  $("close-help").onclick=()=>dialog.close();
  dialog.onclick=e=>{
    if(e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  };
  body.addEventListener("focusin",e=>{focus=e.target.dataset.key;hover=null;refresh()});
  body.addEventListener("focusout",()=>{focus=null;refresh()});
  body.onpointerover=e=>{
    const key=e.target.closest("tr")?.dataset.key;
    if(key!==hover){hover=key;refresh()}
  };
  body.onpointerleave=()=>{hover=null;refresh()};
  function draw(index,key){
    const mark=(k,content)=>`<g data-key="${k}" class="${k===key?"accent":""}">${k===key?content.replaceAll("url(#tip)","url(#hot)"):content}</g>`;
    const W=num("length"),H=num("across")*num("pt"),area=W*H/1e6;
    const n=safe("rows",4), m=safe("across",16), pt=safe("pt",25.4), pl=safe("pl",22);
    const od=safe("od",9.52),di=safe("id",8.4),inline=$("inline").checked;
    const bore=Math.min(1,di/od);
    const S=symbols;
    const nc=num("paths"),total=num("rows")*num("across");
    const network=!$("estimate").checked;
    const series=nc>0 && total>0 && Number.isInteger(total/nc)?total/nc:null;
    const splitFlow=nc>0 && num("mass")>0?String(+(num("mass")/nc).toPrecision(5)):"—";
    const result=(get,unit)=>report?fmt(get(report))+unit:"待計算";
    const stagger=inline?0:.5;
    const center=(j,i)=>[j*pl,(i+(j%2)*stagger)*pt];
    // All dimension witnesses start on the projected feature itself.
    function spanX(a,b,y){
      return ext(`M${a[0]} ${a[1]}V${y}M${b[0]} ${b[1]}V${y}`)+
        (b[0]-a[0]>=22?dim(`M${a[0]} ${y}H${b[0]}`):
          arrow(`M${a[0]-20} ${y}H${a[0]}`)+arrow(`M${b[0]+20} ${y}H${b[0]}`));
    }
    function spanY(a,b,x){
      return ext(`M${a[0]} ${a[1]}H${x}M${b[0]} ${b[1]}H${x}`)+
        (b[1]-a[1]>=22?dim(`M${x} ${a[1]}V${b[1]}`):
          arrow(`M${x} ${a[1]-20}V${a[1]}`)+arrow(`M${x} ${b[1]+20}V${b[1]}`));
    }
    // Full orthogonal bank and a pitch detail share a single physical lattice.
    function bank(cols,depth,cx,cy,maxW,maxH,detail=false){
      const w=(cols-1)*pl,h=(depth-1+(cols>1?stagger:0))*pt;
      const scale=Math.min(maxW/(w+od),maxH/(h+od));
      const r=od*scale/2;
      function point(j,i){
        const [a,b]=center(j,i);
        return [cx+(a-w/2)*scale,cy+(b-h/2)*scale];
      }
      const tubes=repeat(cols,j=>repeat(depth,i=>{
        const [x,y]=point(j,i);
        const cross=detail?line(`M${x-r-4} ${y}h${2*r+8}M${x} ${y-r-4}v${2*r+8}`,"center"):"";
        return cap(x,y,r,bore)+cross;
      }));
      return {point,tubes:`<g class="${detail?"pitch-detail":"bank-view"}" style="--outline:${Math.min(1.1,r*.16)}px">${tubes}</g>`};
    }
    function array(){
      const full=bank(n,m,113,176,164,210);
      const local=bank(Math.min(n,2),2,391,170,214,187,true);
      const p=local.point,first=p(0,0),below=p(0,1);
      const shown=Math.min(4,safe("paths",4));
      const lines=repeat(shown,i=>{
        const y=127+(i-(shown-1)/2)*(shown===4?39:49);
        const tag=label(889,y+5,`第 ${i+1} 路`);
        if(series===1) return tag+pipe(`M610 ${y}H795`,10)+arrow(`M805 ${y}h34`);
        return tag+pipe(`M610 ${y-9}H815a9 9 0 0 1 0 18H610`,9)+
          cap(610,y-9,5,bore)+cap(610,y+9,5,bore)+
          arrow(`M556 ${y-9}H596`)+arrow(`M596 ${y+9}H556`);
      });
      return heading(13,"A   正交剖面  /  Tube Bank")+heading(555,"B   迴路數  /  Number of Circuits")+
        ext("M536 10V348")+
        mark("rows",label(104,56,"管排數 "+sub("N","r")+" = "+value("rows"))+arrow("M27 66H194"))+
        full.tubes+mark("across",label(111,302,"每排管數 "+sub("N","t")+" = "+value("across"))+
          spanY(full.point(0,0),full.point(0,m-1),Math.max(16,full.point(0,0)[0]-32)))+
        mark("pattern",label(113,339,inline?"順排 Inline":"錯列 Staggered"))+
        note(393,55,"相鄰管心放大 · 風向 →")+local.tubes+
        mark("pt",spanY(first,below,257)+
          `<g transform="translate(239 170) rotate(-90)">${label(0,0,S.pt+" = "+value("pt")+" mm")}</g>`)+
        mark("pl",n>1?spanX(below,p(1,1),282)+label(390,310,S.pl+" = "+value("pl")+" mm"):
          label(390,310,"單排無列距 "+sub("P","l")))+
        note(390,340,inline?"相鄰欄同高":n>1?"相鄰欄偏移 0.5 "+sub("P","t"):"單欄無偏移")+
        rect(588,48,253,158,"#edf4f5","#91a9b7")+
        (network?mark("paths",lines+label(735,235, "並聯支路 "+value("paths")+" 路 · 示意前 "+shown+" 路")+label(735,273,"實體管數 "+fmt(total)+" 支")+note(735,313,"預設直連出口集管，接管順序見報告")):
        mark("paths",(series?lines:label(735,126,"總管數須可被迴路數整除"))+
          note(735,226,"迴路數＝冷媒並聯流路總數")+
          label(735,252,sub("N","c")+" = "+value("paths")+" 路"+(series?` · ${nc>shown?"僅示前 4 路":"全部示出"} · ${series===1?"直通管":"每路示一回彎"}`:"")))+
        label(735,280,sub("N","total")+" = "+sub("N","r")+" × "+sub("N","t")+" = "+fmt(total)+" 支")+
        mark("paths",
          label(735,305,sub("N","series")+" = "+sub("N","total")+" / "+sub("N","c")+" = "+(series??"—")+" 支")+
          label(735,337,"每路 180° 回彎 = "+sub("N","series")+" − 1 = "+(series?series-1:"—")+" 個")));
    }
    function tube(){
      const R=100,r=R*bore,wall=(num("od")-num("id"))/2;
      const polar=(radius,angle)=>[204+radius*Math.cos(angle),172+radius*Math.sin(angle)];
      function diameter(radius,angle,endX,endY){
        const a=polar(radius,angle),b=polar(radius,angle+Math.PI);
        return dim(`M${a}L${b}`)+ext(`M${a}L${endX} ${endY}`);
      }
      const length=224+114*Math.min(1,Math.sqrt(safe("length",900)/5000)),left=674-length/2,right=674+length/2;
      const plate=14;
      return heading(16,"A   單管橫截面  /  Section")+heading(430,"B   軸向側視圖  /  Tube Sheets")+
        ext("M405 10V347")+
        circle(204,172,R,"url(#rim)","#9a3412")+circle(204,172,R,"url(#hatch)")+
        circle(204,172,r,"#f1f5f9","#b45309")+line("M88 172H320M204 58V286","center")+
        mark("od",diameter(R,-Math.PI*.75,109,77)+label(103,57,S.od+" = "+value("od")+" mm"))+
        mark("id",diameter(r,-Math.PI*.25,303,73)+label(307,57,S.id+" = "+value("id")+" mm"))+
        arrow(`M207 301H276L${polar((R+r)/2,1.18)}`)+
        label(204,334,wall>0?sub("δ","t")+" = ("+S.od+" − "+S.id+") / 2 = "+fmt(wall)+" mm":"內徑須小於外徑")+
        repeat(15,i=>rect(left+length*(i+1)/16-2,118,4,132,"url(#alloy)","#64748b"))+
        (series===1?"":pipe(`M${right} 151h22a33 33 0 0 1 0 66H${right}`,23))+
        (series===1?[184]:[151,217]).map(y=>
          rect(left-40,y-13,length+54,26,"url(#copper)","#9a3412")+
          `<ellipse cx="${left-40}" cy="${y}" rx="6" ry="13" fill="url(#rim)" stroke="#9a3412"/>
           <ellipse cx="${left-40}" cy="${y}" rx="${6*bore}" ry="${13*bore}" fill="url(#bore)" stroke="#9a3412"/>`+
          line(`M${left-55} ${y}H${right+17}`,"center")).join("")+
        rect(left-plate,106,plate,156,"url(#alloy)","#475569")+
        rect(right,106,plate,156,"url(#alloy)","#475569")+
        mark("length",spanX([left,106],[right,106],77)+label(674,58,"有效管長 L = "+value("length")+" mm"))+
        mark("kt",arrow(`M576 280H638L653 ${series===1?194:227}`)+label(637,308,S.kt+" = "+value("kt")+" W/m·K"))+
        mark("surfaceType",label(676,342,$("surfaceType").value==="rifled"?"內螺紋管 · 分相熱傳與壓降修正":"光管 · 有效長不含端板及外側回彎"));
    }
    function fins(){
      // Fit at least two fin centres, using one scale for both pitch and gauge.
      const fp=safe("fp",2),gauge=safe("th",.12);
      const scale=Math.min(48,396/(fp+gauge));
      const pitch=fp*scale,t=gauge*scale;
      const style=$("styleFin").value;
      const a=247-pitch/2,b=a+pitch,half=Math.max(0,Math.floor((213-t/2)/pitch-.5));
      const x=719,thickness=Math.min(96,240*gauge),u=x-thickness/2,v=x+thickness/2;
      // The datum at the cut edge is straight even for the comparison profiles.
      function fin(cx){
        const wave=style==="wave"?Math.min(7,(pitch-t)/5):0;
        const blade=`M${cx-t/2} 96v12q${wave*2} 14 0 28t0 28h${t}q${-wave*2} -14 0 -28t0 -28V96Z`;
        const piece=`<path d="${blade}" style="fill:url(#alloy);stroke:#526d7a;stroke-width:1"/>`+
          rect(cx-t/2,164,Math.min(pitch,490-cx+t/2),6,"#b9cdd6","#526d7a")+
          (style==="slit"?repeat(3,i=>line(`M${cx} ${111+i*15}h5v9h-5`,"fine")):style==="louver"?repeat(3,i=>line(`M${cx-t/2-3} ${115+i*15}l${t+6} -5`,"fine")):"");
        return piece+`<g transform="translate(0 386) scale(1 -1)">${piece}</g>`;
      }
      return heading(14,"A   鰭片節距  /  Fin Pitch")+heading(520,"B   領口裝配  /  Fin Collar")+
        ext("M500 10V350")+
        rect(20,170,462,46,"url(#copper)","#9a3412")+
        repeat(half*2+2,i=>fin(a+(i-half)*pitch))+
        mark("fp",spanX([a,96],[b,96],75)+
          line(`M${a} 87V156M${b} 87V156`,"center")+
          label(247,55,"鰭片節距 "+sub("F","p")+" = "+value("fp")+" mm"))+
        mark(key==="finProfile"?key:"styleFin",label(245,314,$("styleFin").selectedOptions[0].text+" · "+(key==="finProfile"?$("finProfile").selectedOptions[0].text+" mm":"中心至中心")))+
        note(247,343,"淨間距 s = "+sub("F","p")+" − "+S.th+" = "+fmt(num("fp")-num("th"))+" mm")+
        rect(535,198,365,40,"url(#copper)","#9a3412")+
        `<path d="M${u} 102V177Q${u} 198 ${u+21} 198H872V184H${v+14}Q${v} 184 ${v} 170V102Z" style="fill:url(#alloy);stroke:#526d7a"/>`+
        rect(u,238,872-u,14,"url(#alloy)","#526d7a")+rect(u,252,thickness,44,"url(#alloy)","#526d7a")+
        line("M719 92V164","center")+
        mark("th",spanX([u,102],[v,102],78)+label(719,57,"鰭片厚度 "+S.th+" = "+value("th")+" mm"))+
        arrow("M845 145V183")+label(844,132,"鰭片領口")+
        arrow("M585 267V237")+note(585,290,"銅管")+
        mark("kf",arrow(`M877 285H806L${v} 270`)+label(728,335,S.kf+" = "+value("kf")+" W/m·K"));
    }
    function air(){
      const scale=Math.min(298/safe("length",900),166/(m*pt));
      const w=safe("length",900)*scale,h=m*pt*scale,x=188-w/2,y=169-h/2;
      const finCount=Math.max(1,Math.min(32,Math.floor(w/6)));
      const side=bank(n,Math.min(m,5),691,171,114,158,true);
      const cool=$("coil").dataset.duty==="evap";
      return heading(16,"A   迎風面  /  Front View")+heading(436,"B   氣流方向  /  Side View")+
        ext("M410 10V347")+
        `<path d="M${x-8} ${y-8}l10 -7h${w+16}l-10 7Z" style="fill:#d8e4ea;stroke:#526d7a"/>
          <path d="M${x+w+8} ${y-8}l10 -7v${h+16}l-10 7Z" style="fill:#8fa6b4;stroke:#526d7a"/>`+
        rect(x-8,y-8,w+16,h+16,"url(#alloy)","#475569")+
        `<g class="face-opening">${rect(x,y,w,h,"#f1f5f9","#526d7a")}</g>`+
        [x-4,x+w+4].map(cx=>[y-4,y+h+4].map(cy=>circle(cx,cy,2,"#526d7a")).join("")).join("")+
        repeat(m,i=>line(`M${x} ${y+(i+.5)*h/m}h${w}`,"tube-row"))+
        repeat(finCount-1,i=>line(`M${x+(i+1)*w/finCount} ${y}v${h}`,"fine"))+
        spanX([x,y],[x+w,y],67)+label(188,52,"W = L = "+value("length")+" mm")+
        `<g class="face-height">${spanY([x+w,y],[x+w,y+h],361)}`+
        `<g transform="translate(384 169) rotate(-90)">${label(0,0,"H = "+fmt(H)+" mm")}</g></g>`+
        label(202,298,"迎風面積 "+sub("A","fr")+" = W × H = "+fmt(area)+" m²")+
        mark(key==="faceSpeed"?"faceSpeed":"flow",label(202,334,"盤管面速 "+sub("V","fr")+" = "+fmt(num("flow")/3600/area)+" m/s")+
          label(536,107,S.flow+" = "+value("flow")+" m³/h")+
          `<g class="air-in">${repeat(3,i=>arrow(`M453 ${135+i*36}q82 ${(1-i)*12} 166 0`))}</g>`+
          `<g class="${cool?"air-cool":"air-warm"}">${repeat(3,i=>arrow(`M761 ${135+i*36}q76 ${(i-1)*12} 153 0`))}</g>`)+
        rect(625,78,132,8,"url(#alloy)","#475569")+rect(625,256,132,8,"url(#alloy)","#475569")+
        rect(630,86,122,170,"#edf4f6","#91a9b7")+
        repeat(n,j=>{const cx=side.point(j,0)[0];return line(`M${cx} 87V255`,"fine")})+
        side.tubes+note(691,64,sub("N","r")+" = "+value("rows"))+
        mark("air",label(530,72,S.air+" = "+value("air")+" °C")+arrow("M444 82V131"))+
        mark("rh",label(526,249,sub("RH","in")+" = "+value("rh")+" %")+arrow("M461 231V210"))+
        mark("atm",label(527,286,S.atm+" = "+value("atm")+" kPa")+arrow("M617 271V211"))+
        label(842,74,sub("T","db,out")+"  "+result(r=>r.airOut," °C"))+
        label(839,246,sub("P","out")+"  "+result(r=>num("atm")-r.g.dpAir/1000," kPa"))+
        note(523,331,"進風 IN")+note(823,331,cool?(report?(report.cond>0?"出風 OUT · 降溫除濕":"出風 OUT · 乾冷卻"):"出風 OUT · 降溫／可能除濕"):"出風 OUT · 升溫");
    }
    function refrigerant(){
      const evap=$("coil").dataset.duty==="evap",outlet=network && $("control").value==="outlet";
      const dew=sub("T","dew"),bubble=sub("T","bubble"),sh=sub("ΔT","sh"),sc=sub("ΔT","sc");
      const inlet=S.pressure+" = "+(outlet?result(r=>r.pin/1000," kPa"):value("pressure")+" kPa");
      const second=S.temp+" = "+(outlet?result(r=>r.tin," °C"):value("temp")+" °C");
      const steps=evap?
        [["mixed","閥後兩相混合物",S.xin+" = "+value("xin")],["mixed","兩相蒸發區",S.sat],["vapor","過熱蒸汽出口",dew+" + "+sh]]:
        [["vapor","過熱蒸汽進口",dew+" + "+sh],["mixed","兩相冷凝區",S.sat],["liquid","過冷液體出口",bubble+" − "+sc]];
      if(!evap && report && Math.abs(report.tin-report.ts)<1e-6)
        steps[0]=["vapor","飽和蒸汽進口",dew];
      if(evap && num("xin")===0) steps[0]=["liquid","膨脹閥後 · 飽和液體",bubble];
      if(report?.phase==="兩相") steps[2]=["mixed","兩相出口",sub("x","out")+" = "+fmt(report.quality)];
      if(report?.phase==="過熱蒸氣" && !evap){
        if(network||!report.fractions[1]) steps[1]=["vapor","去過熱區",sub("T","r")+" > "+dew];
        steps[2]=["vapor","過熱蒸汽出口",dew+" + "+sh];
      }
      const zones=steps.map(([phase,title,formula],i)=>{
        const x=462+i*155;
        return `<g class="phase ${phase}">${rect(x,77,154,161,"currentColor")+
          label(x+77,102,title)+label(x+77,132,formula)}</g>`;
      }).join("");
      const turn=series!==1;
      // Keep the trend aligned with the schematic bands. Scaled curves are in the report.
      const start=evap?210:steps[0][2]===dew?190:155;
      const mid=evap?201:steps[1][0]==="vapor"?181:195;
      const end=steps[2][0]==="mixed"?mid:evap?155:224;
      const curve=`M462 ${start}L617 ${evap?207:mid-3}L772 ${mid}L926 ${end}`;
      const branches=Math.min(safe("paths",4),2);
      const routing=repeat(branches,i=>{
        const y=branches===1?183:156+i*60;
        return turn?pipe(`M69 ${y-16}H321a16 16 0 0 1 0 32H132`,12)+
          arrow(`M174 ${y-16}H256`)+arrow(`M256 ${y+16}H174`):
          pipe(`M69 ${y}H340`,12)+arrow(`M159 ${y-12}H238`);
      });
      const manifold=turn?132:340;
      const bendY=branches===1?183:216;
      const runHeight=branches===1?48:110;
      return heading(16,"A   冷媒流路  /  Circuit Flow")+heading(470,"B   狀態變化  /  Phase Zones")+
        ext("M447 10V348")+
        mark("fluid",label(78,58,fluidLabel($("fluid").value)))+
        label(278,58,(evap?"蒸發器":"冷凝器")+" · 進口壓力與溫度")+
        mark("mass",label(216,88,S.mass+" = "+(report?.control?Number(report.mass.toPrecision(6)):value("mass"))+" kg/s")+
          label(216,114,network?"各支路依末端壓力平衡分流":sub("ṁ","r,c")+" = "+S.mass+" / "+sub("N","c")+" = "+splitFlow+" kg/s")+
          arrow("M14 162H56"))+
        pipe("M12 183H69",12)+routing+
        `<path d="M${manifold} ${185-runHeight/2}v${runHeight}" style="stroke:white;stroke-width:26"/>`+
        pipe(`M69 ${185-runHeight/2}v${runHeight}M${manifold} ${185-runHeight/2}v${runHeight}`,19)+
        (turn?pipe(`M132 ${185+runHeight/2}V266H62`,11)+arrow("M116 278H68"):arrow("M357 183H410"))+
        (turn?label(263,269,"180° 回彎壓降")+arrow(`M374 262H395V${bendY}H345`):
          label(215,266,"單支直管，無回彎"))+
        mark("pressure",label(117,304,inlet))+
        mark("temp",label(325,304,second))+
        note(218,340,"入口露點 "+result(r=>r.ts," °C"))+
        zones+line(curve,"temp-line")+line("M462 169Q710 178 926 206","pressure-line")+
        line("M480 55h32","temp-line")+label(588,60,"溫度趨勢示意")+
        line("M706 55h32","pressure-line")+label(813,60,"壓力趨勢示意")+
        note(691,271,network && $("control").value==="outlet"?"目標出口露點 "+value("sat")+" °C · 過熱度 "+value("target")+" K":network?"分區為示意，實際出口依網路求解":"分區寬度示意 · 實際相態長度比例見報告")+
        label(691,305,"計算出口  "+result(r=>r.tout," °C")+"  /  "+result(r=>r.pout/1000," kPa"))+
        label(691,339,report?(report.margin===null?"兩相 · 出口乾度 "+fmt(report.quality):
          (report.phase==="液態"?"液態 · 過冷度 ":"蒸氣 · 過熱度 ")+fmt(report.margin)+" K"):"實際出口相態待計算");
    }
    if(index===5){
      const count=Math.min(nc,8);
      const mode=network?$("headerMode").value:"ideal",physical=mode!=="ideal"&&nc>=2;
      const start=physical?55:170,exit=physical?(mode==="U"?55:285):170;
      const dy=230/Math.max(1,count-1);
      const route=repeat(count,i=>{
        const y=count===1?170:55+i*dy;
        const id=nc>8&&i>=4?nc-count+i+1:i+1;
        return line("M190 "+y+"H750","fine")+pipe("M245 "+y+"H670",8)+arrow("M678 "+y+"H735")+label(470,y-9,"B"+id);
      });
      return mark("headerMode",label(470,20,(physical?mode+" 型集管":network?"理想集管":"代表迴路")+" · "+nc+" 迴路"+(nc>8?"（僅示首末各 4 路）":""))+
        arrow("M50 "+start+"H180")+arrow("M760 "+exit+"H890"))+
        mark("headerIn",pipe("M190 55V285",12)+label(105,start-16,"進口"+(physical?" Ø"+value("headerIn"):"")))+
        mark("headerOut",pipe("M750 55V285",12)+label(830,exit-16,"出口"+(physical?" Ø"+value("headerOut"):"")))+route+
        (physical?mark("headerSpan",spanY([190,55],[190,285],222)+label(332,311,"首末支口距 "+value("headerSpan")+" mm")):"")+
        note(470,338,network?"支路拓撲示意 · 各路實際流量由壓降平衡決定":"單路流量 "+splitFlow+" kg/s");
    }
    if(index===6){
      return ["airHeat","airDrop","refHeat","refDrop"].map((id,i)=>{
        const x=20+i%2*470,y=26+Math.floor(i/2)*165;
        return mark(id,rect(x,y,430,134,"#f4f9f8","#c7dbd5")+
          label(x+215,y+40,["空氣側熱傳","空氣側壓降","冷媒側熱傳","冷媒側壓降"][i])+
          label(x+215,y+84,$(id).selectedOptions[0].text)+
          note(x+215,y+114,["j → hₐ","f → ΔP · "+$("basis-title").textContent,"Nu → hᵣ","摩擦與局部損失 → ΔPᵣ"][i]));
      }).join("");
    }
    if(index===7){
      const cuts=Number($("grid-info").dataset.cuts);
      if(!Number.isInteger(cuts)||cuts<1||cuts>128) return label(470,180,"請檢查迴路數或基礎分段數");
      return label(470,50,"單管基礎分段 · "+cuts+" 段")+
        mark("ncuts",repeat(cuts,i=>rect(60+i*820/cuts,116,820/cuts,78,i%2?"#fbd2a6":"#ffe9d2","#9a3412"))+
        dim("M60 229H880")+ext("M60 196V239 M880 196V239")+
        label(470,260,"L = "+value("length")+" mm　·　每段 "+fmt(W/cuts)+" mm"))+
        note(470,320,"相界及乾濕交界可在基礎段內進一步細分");
    }
    return [air,refrigerant,array,tube,fins][index]();
  }
  return {
    select(i){selected=i},
    update(r){report=r;if(dialog.open) refresh()}
  };
}
export function connectGuide(defaults){
  const detail=detailGuide(defaults);
  let previous,focus,hover;
  const form=$("coil");
  const fields=["length","rows","across","pt","pl","od","id","fp","th","paths","styleFin","fluid","flow","air","rh"];
  function highlight(){
    const board=$("projections");
    const field=hover||focus;
    const key=field==="faceSpeed"?"flow":field==="styleFin"||field==="th"?"fp":field;
    for(const g of board.querySelectorAll(".accent")) g.classList.remove("accent");
    if(key&&fields.includes(key))
      for(const g of board.querySelectorAll('[data-key="'+key+'"]')) g.classList.add("accent");
  }
  form.addEventListener("focusin",e=>{focus=e.target.id;hover=null;highlight()});
  form.addEventListener("focusout",()=>{focus=null;highlight()});
  form.addEventListener("pointerover",e=>{
    const key=e.target.closest("label")?.querySelector("input,select")?.id;
    if(key!==hover){hover=key;highlight()}
  });
  form.addEventListener("pointerleave",()=>{hover=null;highlight()});
  const update=result=>{
    const key=fields.map(id=>$(id).value).concat($("staggered").checked,$("coil").dataset.duty).join("|");
    if(key!==previous){draw();highlight();previous=key}
    detail.update(result);
  };
  update.select=detail.select;
  return update;
}
