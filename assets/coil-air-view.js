import {faceArea} from "./coil-model.js?v=43";

const fmt=(x,d=2)=>String(Number(x.toFixed(d)));
const clamp=t=>Math.max(0,Math.min(1,t));

// Plot ordinates are measured from the active face. Only labels use
// distances from the outer frame. Use the solver's nominal face area.
export function airSeries(s,dist){
  const mean=s.flow/3600/faceArea(s);
  const H=dist?.H??s.across*s.pt,top=dist?3:0;
  const scale=dist?mean/dist.meanSpeed:1;
  const points=dist?.points??[[0,mean],[H,mean]];
  const peak=Math.max(...points.map(([,v])=>v))*Math.max(scale,1);
  function read(y){
    const u=clamp(y/H)*H;
    const i=points.findIndex(([z],i)=>i>0&&z>=u);
    const [a,v]=points[i-1],[b,w]=points[i];
    const measured=v+(w-v)*(u-a)/(b-a);
    return {measured,speed:measured*scale};
  }
  return {H,top,mean,scale,points,peak,read};
}

const line=(x,y,u,v,stroke="#d9e5e3",dash="")=>
  `<path d="M${x} ${y}L${u} ${v}" stroke="${stroke}" stroke-dasharray="${dash}"/>`;
const label=(x,y,t,anchor="middle")=>`<text x="${x}" y="${y}" text-anchor="${anchor}">${t}</text>`;

function chart({s,dist,series,stagger},W){
  const {H,top,scale,mean,points,read,peak}=series;
  const compact=W<490,a=42,b=compact?284:350,height=b-a;
  const left=compact?46:58,right=W*.50,jet=right+W*.065,coil=W*.803,back=W*.935;
  const ticks=compact?2:4,step=10**Math.floor(Math.log10(peak/ticks));
  const maxV=Math.ceil(peak/ticks/step)*step*ticks;
  const X=v=>left+(right-left)*v/maxV,Y=y=>a+y/H*height;
  const curve=k=>points.map(([y,v])=>X(v*k)+","+Y(y)).join(" ");
  const parts=[label(1,21,"y (mm)","start"),label((left+right)/2,21,"風速 (m/s)"),
    label((jet+W)/2,21,compact?"進風 → "+s.rows+" 排管束":"進風 → "+s.rows+" 排管束 → 出風")];
  for(let i=0;i<=4;i++){
    const y=Y(H*i/4);
    parts.push(label(left-7,y+4,fmt(top+H*i/4,1),"end"),line(left,y,back,y));
  }
  for(let i=0;i<=ticks;i++){
    const v=i*maxV/ticks;
    parts.push(line(X(v),a,X(v),b),label(X(v),b+20,Number(v.toPrecision(3))));
  }
  parts.push(`<polygon points="${left},${a} ${curve(scale)} ${left},${b}" fill="#ccece7" opacity=".55"/>`,
    line(X(mean),a,X(mean),b,"#64748b","5 4"),
    `<polyline class="speed-curve" points="${curve(scale)}" fill="none" stroke="#126956" stroke-width="2.6"/>`);
  if(dist){
    parts.push(`<polyline points="${curve(1)}" fill="none" stroke="#c65c16" stroke-width="1.6" stroke-dasharray="3 3"/>`);
    dist.samples.forEach(([y,v],i)=>{
      const u=points[i+1][0];
      parts.push(`<circle class="air-sample" cx="${X(v)}" cy="${Y(u)}" r="4" fill="#d15b0c" stroke="white"><title>測點 ${i+1} · ${y} mm · ${v} m/s</title></circle>`);
    });
  }
  const pitch=(back-coil)/s.rows,dy=s.pt/H*height;
  const r=Math.min(pitch*.4,dy*s.od/s.pt/2,10);
  parts.push(`<rect x="${coil}" y="${a}" width="${back-coil}" height="${height}" rx="3" fill="#e8eef2" stroke="#64748b"/>`);
  for(let j=0;j<s.rows;j++){
    const x=coil+(j+.5)*pitch;
    const start=dist?dist.start-top+(j%2)*dist.shift:s.pt*(stagger&&s.rows>1 ? .25+.5*(j%2):.5);
    parts.push(line(x,a,x,b,"#9fb3bf"));
    for(let i=0;i<s.across;i++){
      const y=Y(start+i*s.pt);
      parts.push(`<circle cx="${x}" cy="${y}" r="${r}" stroke="#9a3412" stroke-width=".7" fill="#fdba74"/>`);
      if(r>2) parts.push(`<circle cx="${x}" cy="${y}" r="${r*.64}" fill="#fffaf3"/>`);
    }
  }
  for(let i=0;i<11;i++){
    const u=H*(i+.5)/11,y=Y(u),speed=read(u).speed;
    const len=(coil-jet-5)*speed/maxV,tip=coil-4,head=Math.min(8,len*.45);
    if(speed<=0) continue;
    parts.push(`<g class="air-jet" data-speed="${speed}" fill="#0878a4"><title>y = ${fmt(u+top)} mm · ${fmt(speed,3)} m/s</title>
      <path d="M${tip-len} ${y}H${tip-head}" stroke="#0878a4" stroke-width="2.3"/>
      <path d="M${tip} ${y}l-${head} -4v8Z"/></g>`);
    if(i%2===1) parts.push(`<path d="M${back+2} ${y}H${W-8}m-3 -3l4 3-4 3" fill="none" stroke="#526d7a" stroke-width="1.6"/>`);
  }
  parts.push(`<g id="air-cursor" pointer-events="none"><path d="M${left} 0H${back}" stroke="#b45309" stroke-dasharray="3 3"/>
    <circle r="4.5" fill="#126956" stroke="white" stroke-width="1.5"/></g>`);
  return {markup:parts.join(""),X,Y,a,height,canvas:b+32};
}

export function connectAirView($){
  const panel=$("air-view"),svg=$("air-graph"),slider=$("air-height"),plot=$("air-plot");
  let current,probe,position=.5;
  function draw(){
    if(!current||panel.hidden) return;
    const {s,dist,series,error}=current;
    $("air-view-mode").textContent=$("airProfileMode").value==="uniform"?"均勻進風":"量測分布";
    plot.hidden=!!error;
    $("air-view-empty").hidden=!error;
    $("air-view-empty").textContent=error||"";
    if(error){
      svg.replaceChildren();
      $("air-reading").replaceChildren();
      probe=null;
      return;
    }
    const {H,top,mean,read}=series;
    const width=Math.max(300,Math.min(840,svg.clientWidth));
    const {markup,X,Y,a,height,canvas}=chart(current,width);
    svg.setAttribute("viewBox",`0 0 ${width} ${canvas}`);
    svg.innerHTML=markup;
    $("air-view-data").textContent="總風量 "+fmt(s.flow,3)+" m³/h　平均面速 "+fmt(mean,3)+" m/s　有效高度 "+fmt(H,3)+" mm";
    $("air-sample-key").hidden=!dist;
    $("air-legend").textContent="由頂緣向下量測。藍色箭頭由左向右，越長表示當地進風越快。"+
      (dist?"量測風速按名義面速等比例調整，圖中顯示扣除上下邊框各 3 mm 後的有效範圍。":"均勻進風時，各高度風速相同。");
    const cursor=svg.querySelector("#air-cursor");
    probe=t=>{
      position=clamp(t);
      const y=H*position,{measured,speed}=read(y);
      cursor.setAttribute("transform","translate(0 "+Y(y)+")");
      cursor.querySelector("circle").setAttribute("cx",X(speed));
      slider.value=position*1000;
      const at=fmt(top+y,2)+" mm";
      $("air-y").textContent=at;
      slider.setAttribute("aria-valuetext",at+"，風速 "+fmt(speed,3)+" m/s");
      $("air-reading").textContent="計算 "+fmt(speed,3)+" m/s"+(dist?"　量測內插 "+fmt(measured,3)+" m/s":"");
    };
    slider.oninput=()=>probe(slider.valueAsNumber/1000);
    svg.onpointerdown=svg.onpointermove=e=>{
      const box=svg.getBoundingClientRect();
      probe(((e.clientY-box.top)/box.height*canvas-a)/height);
    };
    probe(position);
  }
  function follow(field){
    const row=field?.closest("#profile-points .profile-row");
    if(!row||!current?.dist||!probe) return;
    const i=[...row.parentNode.children].indexOf(row);
    const point=current.dist.points[i+1];
    if(point) probe(point[0]/current.dist.H);
  }
  $("profile-points").addEventListener("focusin",e=>follow(e.target));
  $("profile-points").addEventListener("pointerover",e=>follow(e.target));
  new ResizeObserver(draw).observe(panel);
  return {
    setActive(active){
      if(active===!panel.hidden) return;
      panel.hidden=!active;
      if(active) draw();
    },
    update(s,dist,error){
      if(!$("flow").validity.valid||!$("faceSpeed").validity.valid||!(s.flow>0)) error="請確認空氣進口風量或盤管面速。";
      current={s,dist,error,stagger:$("staggered").checked,series:error?null:airSeries(s,dist)};
      draw();
      follow(document.activeElement);
    }
  };
}
