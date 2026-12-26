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

// The routing diagram encodes connection order, not gravity direction.
function pickupDetail(){
  return `<svg class="pickup-detail" viewBox="0 0 236 74" role="img" aria-label="水平進口集管，支口垂直向上，直通餘流往下一支口">
    <path d="M5 39H95V7H113V39H231V59H5Z" stroke="#41665e" fill="#fff3df"/>
    <path d="M5 49H231V58H5Z" fill="#afd8ec"/>
    <path d="M12 44H89Q104 44 104 29V10" stroke="#b45309" fill="none" stroke-width="2"/>
    ${arrow(104,9,-90,"#b45309")}
    <path d="M12 54H222" stroke="#03699d" stroke-width="2"/>${arrow(224,54,0,"#03699d")}
    <text x="5" y="31" fill="#185a4a">水平集管</text><text x="122" y="19" fill="#9a3412">向上支取</text>
    <text x="231" y="72" text-anchor="end" fill="#335c73">餘流往下一支口</text>
  </svg>`;
}

// Show the outlet connections separately from the side projection so lines
// from different rows never cross the tube numbers or imply extra U-bends.
function headerDiagram(paths,s){
  const ideal=s.headerMode==="ideal",reverse=s.headerMode==="U";
  const bottom=43+(paths.length-1)*30,height=bottom+39;
  const branches=paths.map((ids,i)=>{
    const y=43+i*30,ink=color(i+1),end=ids.at(-1);
    return `<g data-path="${i+1}" data-header-tube="${end}" fill="${ink}">
      <path d="M22 ${y}H54 M184 ${y}H214" stroke="${ink}" stroke-width="2"/>
      ${arrow(55,y,0,ink)}${arrow(214,y,0,ink)}
      <text x="119" y="${y+4}" text-anchor="middle">B${i+1}　#${ids[0]} → #${end}</text></g>`;
  });
  const pipe=(x,up)=>{
    const y=up?bottom:43,dir=up?-1:1;
    return `<rect x="${x-6}" y="34" width="12" height="${bottom-25}" rx="5" fill="#d3e7e1" stroke="#246555"/>`+
      (ideal?"":paths.slice(1).map((_,i)=>arrow(x,y+dir*(i*30+19),dir*90,"#246555")).join(""));
  };
  const exit=reverse?43:bottom;
  return `<div class="header-caption">${ideal?"理想集管":s.headerMode+" 型 · 首末支口距 "+size(s.headerSpan)+" mm"}${ideal?"":s.headerLoss==="tee"?" · 90° 三通":" · 僅摩擦"}${s.headerPhase==="seeger"?" · 向上支取分相":s.headerPhase==="homogeneous"?" · 均相流":""}</div>
    ${s.headerPhase==="seeger"?pickupDetail()+'<small>下圖按支口順序排列，方向代表流向。</small>':""}
    <div class="outlet-header"><svg viewBox="0 0 236 ${height}" role="img" aria-label="進出口集管與支路管號">
    <g fill="#185a4a"><text x="4" y="18">進口${ideal?"":" Ø"+size(s.headerIn)}</text>
    <text x="232" y="${reverse||ideal?18:height-8}" text-anchor="end">出口${ideal?"":" Ø"+size(s.headerOut)}</text></g>
    ${pipe(16,false)}${pipe(220,reverse)}${branches.join("")}
    ${ideal?"":`<path d="M16 22V34 M220 ${exit}v${reverse?-20:20}" stroke="#246555" stroke-width="2"/>
      ${arrow(16,34,90,"#246555")}${arrow(220,exit+(reverse?-20:20),reverse?-90:90,"#246555")}`}
    </svg></div>`;
}
const size=v=>Number.isFinite(v)?v:"—";

function bankSvg(s,layout,shift){
  const {rows,across}=s;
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
      function addPort(inlet){
        const id=inlet?ids[0]:ids.at(-1),next=inlet?ids[1]:ids.at(-2);
        const row=Math.floor((id-1)/across);
        // A single-tube parallel branch has both ports on this tube.
        let side=inlet?-1:1;
        if(next || tail.length){
          if(rows>1 && row===0) side=-1;
          else if(rows>1 && row===rows-1) side=1;
          else if(next) side=Math.sign(coords(id)[0]-coords(next)[0])||side;
        }
        ports.push(port(coords(id),id,inlet?"入":"出",side,i));
      }
      if(i) addPort(true);
      if(!i||!tail.length) addPort(false);
      else link(ids.at(-1),tail[0],i,"merge");
    });
  }
  const tubes=Array.from({length:count},(_,index)=>{
    const id=index+1,[x,y]=coords(id),i=owner[id],used=i!=null,ink=used?color(i):"#526b69";
    const name=branchName(i);
    const title="第 "+id+" 管"+(used?" · "+name:"");
    return `<g transform="translate(${x} ${y})" data-circuit-tube="${id}" data-path="${i??""}">
      <title>${title}</title>
      <circle r="12" fill="white" stroke="${ink}" stroke-width="${used?2.2:1}"/>
      <circle r="11" fill="${ink}" fill-opacity="${used ? .09 : .025}"/>
      <text y="4" font-size="${id>99?10.5:12}" fill="${ink}">${id}</text></g>`;
  });
  return `<svg viewBox="0 0 ${width} ${height}" style="min-width:${Math.round(width*.82)}px;max-width:${Math.round(width*1.1)}px" role="img" aria-label="管排側視圖，${rows} 排，每排 ${across} 管，氣流由左往右">
    ${columns.join("")}${junctions.join("")}${links.join("")}${ports.join("")}${tubes.join("")}</svg>`;
}

// Read-only diagram. Only a successful solve supplies flow percentages.
export function connectCircuits(root){
  const find=selector=>root.querySelector(selector);
  let job,locked=0,active=0;
  function highlight(i){
    if(!job?.layout || active===i) return;
    active=i;
    root.classList.toggle("isolated",!!i);
    for(const el of root.querySelectorAll("[data-path]"))
      el.classList.toggle("lit",!!i&&Number(el.dataset.path)===i);
    for(const el of root.querySelectorAll("[data-branch]"))
      el.classList.toggle("lit",Number(el.dataset.branch)===i);
    const box=find(".circuit-sequence");
    const {paths,tail}=job.layout;
    box.hidden=!i;
    if(!i) return;
    const branch=paths[i-1].join(" → "),common=tail.join(" → ");
    box.textContent="B"+i+"　入口 → "+branch+" → 出口集管"+(common?" → 匯流 → "+common+" → 出口":"");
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
  root.addEventListener("click",e=>{pin(branchAt(e.target))});
  root.addEventListener("focusin",e=>{if(!locked) highlight(branchAt(e.target))});
  root.addEventListener("focusout",()=>highlight(locked));
  root.addEventListener("keydown",e=>{
    if(e.key==="Escape") pin(0);
  });

  function paint(){
    if(root.hidden||!job) return;
    const {s,layout,shift,issue,shares,headers}=job;
    const scroll=find(".circuit-scroll");
    const offset=scroll?[scroll.scrollLeft,scroll.scrollTop]:null;
    locked=active=0;
    root.classList.remove("isolated");
    const note=job.estimate?"等長估算不指定實體接管。取消勾選後可編輯管號。":
      issue||"請確認管排與迴路數，實體接管至少需 2 路。";
    const shared=layout?.tail.length>0;
    root.innerHTML=`<div class="circuit-heading"><h3>冷媒接管圖</h3>
      <span>${!layout?"管號索引":shared?"匯流後經共同尾管":"各迴路直連出口集管"}</span>
      <strong class="circuit-status" role="status"></strong></div>
      <div class="circuit-columns"><div class="circuit-board">
        <div class="circuit-scale"><span>迎風側</span><b>空氣流向　⟶</b><span>背風側</span></div>
        <div class="circuit-scroll">${bankSvg(s,layout,shift)}</div>
        <div class="circuit-key">${layout?"入　冷媒入口　 ·　 出　"+(shared?"共同出口，虛線表示匯流。":"支路末管，直接接至出口集管。")+"<br>":""}管位示意，非加工尺寸。</div>
      </div><div class="circuit-side">
        <div class="circuit-warning" role="status" hidden></div>
        <div class="circuit-paths"></div>
      </div></div>`;
    const warning=find(".circuit-warning");
    if(offset) find(".circuit-scroll").scrollTo(...offset);
    if(issue||!layout){
      warning.hidden=false;
      warning.textContent=note;
    }
    if(!layout) return;
    const {paths,tail}=layout;
    const common=shared?`<div class="common-path"><b>共同尾管 · 100%</b>
      <div>出口集管 → ${tail.join(" → ")} → 出口</div></div>`:"";
    const branches=paths.map((ids,k)=>`<button type="button" data-branch="${k+1}" aria-pressed="false" style="--route:${color(k+1)}">
      <b>B${k+1}</b><span>${ids.length===1?"#"+ids[0]:"#"+ids[0]+" → #"+ids.at(-1)}</span>
      <strong class="share-value">—</strong><i></i></button>`).join("");
    find(".circuit-paths").innerHTML=`<div class="circuit-thead"><b>支路</b><span>入口 → ${shared?"匯流":"出口"}</span><span>分流比</span></div>
      <div class="circuit-branches">${branches}</div>${headers?.geo.model==="tee"?"<small>含三通與動壓回復，負壓降表示靜壓回升。</small>":""}${headerDiagram(paths,s)}${common}
      <div class="circuit-sequence" hidden></div><small>點選支路或管號可鎖定流向，再點一次可解除。</small>`;
    find(".circuit-status").textContent=shares?"報告分流":"求解後顯示分流比";
    if(shares) for(const [index,ratio] of shares.entries()){
      const button=find(`[data-branch="${index+1}"]`);
      button.querySelector(".share-value").textContent=Number((100*ratio).toFixed(2))+"%";
      if(headers){
        const path=headers.paths[index],note=document.createElement("span");
        note.className="header-loss";
        note.textContent="集管 ΔP　進 "+path.inlet.toFixed(2)+" ／ 出 "+path.outlet.toFixed(2)+" Pa";
        const split=headers.inlet.splits?.[index];
        if(split){
          const quality=document.createElement("span");
          quality.className="header-quality";
          quality.textContent="入口 "+(split.inlet.x===null?split.inlet.state:"x = "+split.inlet.x.toFixed(5))+
            " · "+(split.hb/1000).toFixed(2)+" kJ/kg";
          button.append(quality);
        }
        if(headers.geo.model==="tee"){
          const label=(name,c)=>name+" · 摩擦 "+c.friction.toFixed(2)+"，三通 "+c.local.toFixed(2)+"，回復 "+c.recovery.toFixed(2)+" Pa";
          note.title=label("進口",headers.inlet.costs[index])+"\n"+label("出口",headers.collector.costs[index]);
        }
        button.append(note);
      }
      button.style.setProperty("--share",ratio*100+"%");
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
      paint();
    },
    publish(shares,headers){
      job.headers=headers;
      job.shares=shares;
      paint();
    }
  };
}
