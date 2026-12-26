import {connectRouteEditor} from "./coil-route-editor.js?v=1";

// IDs increase down each depth row. Branch IDs and flow order are from
// parseRoutes, including the evaporator's outlet-based branch numbering.
const palette=["#33485c","#006f65","#bd4b16","#265aba","#8044ad","#9b315a","#507613","#007a9e","#955c06"];
const color=b=>palette[b]??`hsl(${(b*137.508)%360} 66% 35%)`;
const branchName=i=>i?"B"+i:"共用管";
const arrow=(x,y,angle,ink)=>`<path transform="translate(${x} ${y}) rotate(${angle})" fill="${ink}" d="M0 0 L-8 -4 V4 Z"/>`;
const point=([x,y])=>x+" "+y;
const delta=([x,y],[u,v])=>Math.atan2(v-y,u-x);
const move=([x,y],a,r)=>[x+Math.cos(a)*r,y+Math.sin(a)*r];

function connection(points,from,to,branch,join){
  // Shorten both ends at the tube OD. The arrows at a common manifold
  // belong on the branch side, so that they do not pile up at one tube.
  const start=delta(points[0],points[1]),end=delta(points.at(-2),points.at(-1));
  const incoming=join==="merge";
  const head=incoming?move(points[0],start,24):move(points.at(-1),end,-15);
  points[0]=move(points[0],start,13);
  points[points.length-1]=move(points.at(-1),end,incoming?-13:-15);
  const path="M"+points.map(point).join(" L");
  const ink=color(branch);
  return `<g data-path="${branch}" data-from="${from}" data-to="${to}" class="circuit-link${join?" junction":""}">
    <path d="${path}" fill="none" stroke="white" stroke-width="5"/>
    <path d="${path}" fill="none" stroke="${ink}" stroke-width="${join?1.8:2.6}" ${join?'stroke-dasharray="5 4"':""}/>
    ${arrow(...head,(incoming?start:end)*180/Math.PI,ink)}</g>`;
}

function port([x,y],id,kind,side,branch){
  const inlet=kind==="入",ink=color(branch),tx=x+side*41;
  const dir=side*(inlet?-1:1);
  const cx=inlet?x+side*14:tx-side*12;
  return `<g class="circuit-port" data-path="${branch}" data-port="${inlet?"in":"out"}" data-end="${id}">
    <line x1="${x+side*13}" x2="${tx-side*11}" y1="${y}" y2="${y}" stroke="${ink}" stroke-width="2"/>
    ${arrow(cx,y,dir>0?0:180,ink)}
    <rect x="${tx-11}" y="${y-10}" rx="4" width="22" height="20" fill="${ink}"/>
    <text x="${tx}" y="${y+4}" fill="white" font-size="12">${kind}</text></g>`;
}

function bankSvg(s,layout,shift,editing){
  const {rows,across}=s,evap=s.mode==="evap";
  const count=rows*across;
  if(!Number.isInteger(rows)||!Number.isInteger(across)||rows<1||rows>6||across<2||across>100)
    return '<p class="circuit-placeholder">請確認管排數與每排管數。</p>';
  // A fixed drawing pitch keeps IDs readable even at the maximum 600 tubes.
  const width=Math.max(248,132+(rows-1)*108);
  const height=93+(across-1+(rows>1?Math.abs(shift):0))*40;
  const coords=id=>{
    const row=Math.floor((id-1)/across),slot=(id-1)%across;
    return [width/2+108*(row-(rows-1)/2),63+40*(slot+(row%2)*shift-(rows>1?Math.min(0,shift):0))];
  };
  const columns=Array.from({length:rows},(_,i)=>{
    const [x]=coords(i*across+1);
    return `<text x="${x}" y="25" fill="#45635e" font-size="13">第 ${i+1} 排</text>
      <line x1="${x}" x2="${x}" y1="38" y2="${height-9}" stroke="#cedbd9" stroke-dasharray="3 5"/>`;
  });
  const owner=[],ports=[],links=[],junctions=[];
  function link(a,b,i,kind){
    const p=coords(a),q=coords(b);
    const dx=q[0]-p[0],dy=q[1]-p[1],via=[];
    // Route long same-column connections around the intervening tube IDs.
    if(!dx&&Math.abs(dy)>40){
      const row=Math.floor((a-1)/across);
      const left=row!==0&&(row===rows-1||kind);
      const lane=(left?-1:1)*(25+(i%4)*4);
      via.push([p[0]+lane,p[1]+Math.sign(dy)*12],[q[0]+lane,q[1]-Math.sign(dy)*12]);
    }else if(Math.abs(dx)>108||Math.abs(dy)>60){
      const dir=Math.sign(dx),lane=dir*(27+(i%4)*4);
      via.push([p[0]+lane,p[1]+Math.sign(dy)*12]);
      // Cross intervening columns in gaps, including half-pitch stagger.
      const firstRow=Math.floor((a-1)/across);
      for(let k=1;k<Math.abs(dx)/108;k++){
        const [x,top]=coords((firstRow+k*dir)*across+1);
        const ideal=p[1]+dy*(x-p[0])/dx;
        const y=top+20+40*Math.round((ideal-top-20)/40)+(i%3-1)*2;
        via.push([x-dir*18,y],[x+dir*18,y]);
      }
      via.push([q[0]-lane,q[1]-Math.sign(dy)*12]);
    }
    (kind?junctions:links).push(connection([p,...via,q],a,b,i,kind));
  }
  if(layout){
    const {paths,tail}=layout;
    [tail,...paths].forEach((ids,i)=>{
      if(!ids.length) return;
      for(const [k,id] of ids.entries()){
        owner[id]=i;
        if(k) link(ids[k-1],id,i);
      }
      const isInlet=evap?i===0:i!==0;
      const id=isInlet?ids[0]:ids.at(-1),next=isInlet?ids[1]:ids.at(-2);
      // Prefer the outside of the bank, clear of the split/merge lines.
      const row=Math.floor((id-1)/across);
      let side=isInlet?-1:1;
      if(rows>1 && row===0) side=-1;
      else if(rows>1 && row===rows-1) side=1;
      else if(next) side=Math.sign(coords(id)[0]-coords(next)[0])||side;
      ports.push(port(coords(id),id,isInlet?"入":"出",side,i));
      if(!i||!tail.length) return;
      if(evap) link(tail.at(-1),ids[0],i,"split");
      else link(ids.at(-1),tail[0],i,"merge");
    });
  }
  const tubes=Array.from({length:count},(_,index)=>{
    const id=index+1,[x,y]=coords(id),i=owner[id],used=i!=null,ink=used?color(i):"#526b69";
    const name=editing&&i?"支路 "+i:branchName(i);
    const title="第 "+id+" 管"+(used?" · "+name:editing?" · 可接管":"");
    return `<g transform="translate(${x} ${y})" data-circuit-tube="${id}" data-path="${i??""}"
      ${editing?`role="button" tabindex="${index?-1:0}" aria-label="${title}"`:""}>
      <title>${title}</title>
      <circle r="12" fill="white" stroke="${ink}" stroke-width="${used?2.2:1}"/>
      <circle r="11" fill="${ink}" fill-opacity="${used ? .09 : .025}"/>
      ${editing?'<circle class="tube-target" r="17" fill="transparent"/>':""}
      <text y="4" font-size="${id>99?10.5:12}" fill="${ink}">${id}</text></g>`;
  });
  return `<svg viewBox="0 0 ${width} ${height}" style="min-width:${Math.round(width*.82)}px;max-width:${Math.round(width*1.1)}px" role="${editing?"group":"img"}" aria-label="管排側視圖，${rows} 排，每排 ${across} 管，氣流由左往右">
    ${columns.join("")}${junctions.join("")}${links.join("")}${ports.join("")}${tubes.join("")}</svg>`;
}

// The preview runs the same job as the report. An edited job must never
// inherit shares from an older set of boundary conditions or routing.
export function connectCircuits(root,routes,prepareInlet,createWorker){
  const find=selector=>root.querySelector(selector);
  const editor=connectRouteEditor(root,routes,paint,color);
  let job,timer,preview,locked=0,active=0;
  function stop(){
    clearTimeout(timer);
    preview?.terminate();
    preview=null;
  }
  function publish(shares,source){
    stop();
    job.shares=shares;
    job.source=source;
    if(root.hidden||!job.layout||editor.editing) return;
    find(".circuit-status").textContent=source;
    for(const [index,ratio] of shares.entries()){
      const button=find(`[data-branch="${index+1}"]`);
      button.querySelector(".share-value").textContent=Number((100*ratio).toFixed(2))+"%";
      button.style.setProperty("--share",ratio*100+"%");
    }
  }
  function calculate(){
    const fail=message=>{
      stop();
      find(".circuit-status").textContent="分流比未取得";
      const warning=find(".circuit-warning");
      warning.textContent=message;
      warning.hidden=false;
    };
    try{
      const data={...job.s,preview:true};
      prepareInlet(data);
      const worker=createWorker();
      preview=worker;
      timer=setTimeout(()=>fail("載入分流求解器逾時，請重新整理頁面。"),90000);
      worker.onmessage=({data})=>{
        if(preview!==worker) return;
        if(data.ready){clearTimeout(timer);return}
        if(data.error) fail(data.error);
        else if(data.shares) publish(data.shares,"分流已求解");
      };
      worker.onerror=()=>{if(preview===worker) fail("無法載入分流求解器，請重新整理頁面。")};
      worker.postMessage(data);
    }catch(e){fail(e instanceof RangeError?e.message:"請確認冷媒進口條件及物性模組。")}
  }
  function highlight(i){
    if(!job?.layout || editor.editing || active===i) return;
    active=i;
    root.classList.toggle("isolated",!!i);
    for(const el of root.querySelectorAll("[data-path]"))
      el.classList.toggle("lit",!!i&&Number(el.dataset.path)===i);
    for(const el of root.querySelectorAll("[data-branch]"))
      el.classList.toggle("lit",Number(el.dataset.branch)===i);
    const box=find(".circuit-sequence"),evap=job.s.mode==="evap";
    const {paths,tail}=job.layout;
    box.hidden=!i;
    if(!i) return;
    const branch=paths[i-1].join(" → "),common=tail.join(" → ");
    box.textContent="B"+i+"　入口 → "+(evap?common+" → 分流 → "+branch:branch+" → 匯流 → "+common)+" → 出口";
  }
  function pin(i){
    locked=locked===i?0:i;
    for(const button of root.querySelectorAll("[data-branch]"))
      button.setAttribute("aria-pressed",Number(button.dataset.branch)===locked);
    highlight(locked);
  }
  const branchAt=target=>Number(target.closest("[data-branch]")?.dataset.branch||target.closest("[data-path]")?.dataset.path||0);
  root.addEventListener("pointerover",e=>{
    if(!locked && e.pointerType==="mouse") highlight(branchAt(e.target));
  });
  root.addEventListener("pointerleave",()=>highlight(locked));
  root.addEventListener("click",e=>{if(!editor.click(e.target)) pin(branchAt(e.target))});
  root.addEventListener("focusin",e=>{if(!locked) highlight(branchAt(e.target))});
  root.addEventListener("focusout",()=>highlight(locked));
  root.addEventListener("keydown",e=>{
    if(e.key==="Escape") pin(0);
    else editor.keydown(e);
  });

  function paint(){
    stop();
    if(root.hidden||!job) return;
    const {s,layout,shift,issue,shares,source}=job,evap=s.mode==="evap";
    const editing=editor.editing,view=editing?job.draft:layout;
    const scroll=find(".circuit-scroll"),focus=document.activeElement;
    const offset=scroll?[scroll.scrollLeft,scroll.scrollTop]:null;
    locked=active=0;
    root.classList.remove("isolated");
    root.classList.toggle("editing",editing);
    const note=job.estimate?"等長估算不指定實體接管。取消勾選後可編輯管號。":
      issue||"實體接管至少需 2 路，並預留 1 支共用管。請確認管排與迴路數。";
    root.innerHTML=`<div class="circuit-heading"><h3>冷媒接管圖</h3>
      <span>${!view?"管號索引":evap?"蒸發器 · 共用入口後分流":"冷凝器 · 支路匯流後共用出口"}</span>
      <strong class="circuit-status" role="status"></strong></div>
      ${editor.toolbar()}
      <div class="circuit-columns"><div class="circuit-board">
        <div class="circuit-scale"><span>迎風側</span><b>空氣流向　⟶</b><span>背風側</span></div>
        <div class="circuit-scroll">${bankSvg(s,view,shift,editing)}</div>
        <div class="circuit-key">${view?`入　冷媒入口　 ·　 出　冷媒出口<br>實線為管間流向，虛線為${evap?"分流":"匯流"}連接。`:""}管位示意，非加工尺寸。</div>
      </div><div class="circuit-side">
        <div class="circuit-warning" role="status" hidden></div>
        <div class="circuit-paths"></div>
      </div></div>`;
    const warning=find(".circuit-warning");
    if(offset) find(".circuit-scroll").scrollTo(...offset);
    if(issue||!view){
      warning.hidden=false;
      warning.textContent=note;
    }
    if(editing) editor.drawList();
    if(focus && !focus.isConnected){
      const {circuitTube,route,line}=focus.dataset;
      if(circuitTube && editing){
        find('[data-circuit-tube="1"]').tabIndex=-1;
        const el=find(`[data-circuit-tube="${circuitTube}"]`);
        el.tabIndex=0;
        el.focus({preventScroll:true});
      }else if(route||line){
        find(route?`[data-route="${route}"]`:`[data-line="${line}"]`)?.focus({preventScroll:true});
      }
    }
    if(!layout||editing) return;
    const {paths,tail}=layout;
    const common=`<div class="common-path"><b>${evap?"共用入口":"共用尾管"} · 100%</b>
      <div>${evap?"入口":"匯流"} → ${tail.join(" → ")} → ${evap?"分流":"出口"}</div></div>`;
    const branches=paths.map((ids,k)=>`<button type="button" data-branch="${k+1}" aria-pressed="false" style="--route:${color(k+1)}">
      <b>B${k+1}</b><span>${ids.length===1?"#"+ids[0]:"#"+ids[0]+" → #"+ids.at(-1)}</span>
      <strong class="share-value">—</strong><i></i></button>`).join("");
    find(".circuit-paths").innerHTML=`${evap?common:""}<div class="circuit-thead"><b>支路</b><span>${evap?"分流 → 出口":"入口 → 匯流"}</span><span>分流比</span></div>
      <div class="circuit-branches">${branches}</div>${evap?"":common}
      <div class="circuit-sequence" hidden></div><small>點選支路或管號可鎖定流向，再點一次可解除。</small>`;
    if(shares) publish(shares,source);
    else if(!issue){
      find(".circuit-status").textContent="分流求解中…";
      timer=setTimeout(calculate,450);
    }
  }
  return {
    setActive(active){
      if(root.hidden===!active) return;
      root.hidden=!active;
      paint();
    },
    update(state){
      job=state;
      editor.sync(state);
      paint();
    },
    publish
  };
}
