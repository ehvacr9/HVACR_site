// The textarea is the single editable configuration. Keep only interaction
// state here, so all mutations follow the form's normal invalidation path.
export function connectRouteEditor(root,field,redraw,color){
  let job,key,expected,index=0,editing=false;
  const history=[];
  const find=s=>root.querySelector(s);
  const caretRow=()=>Math.min(field.value.slice(0,field.selectionStart).split("\n").length-1,job.draft.lines.length-1);
  function followCaret(){
    if(!editing||index===caretRow()) return;
    index=caretRow();
    redraw();
  }
  field.addEventListener("click",followCaret);
  field.addEventListener("keyup",followCaret);
  function sync(state){
    job=state;
    const {s,draft,estimate}=job;
    const next=[s.mode,s.rows,s.across,s.paths,estimate].join("/");
    if(next!==key||field.value!==expected){
      key=next;
      expected=field.value;
      history.length=0;
      editing=false;
      // Continue on the line being typed, including a trailing newline.
      index=draft?caretRow():0;
    }
    if(!draft) editing=false;
    else if(draft.remaining) editing=true;
  }
  function replace(text,row){
    index=row;
    editing=false;
    field.value=text;
    expected=field.value;
    field.dispatchEvent(new Event("input",{bubbles:true}));
    const end=text.split("\n").slice(0,row+1).join("\n").length;
    field.setSelectionRange(end,end);
    field.scrollTop=Math.max(0,(row-2)*parseFloat(getComputedStyle(field).lineHeight));
  }
  function write(lines){
    history.push({text:field.value,row:index});
    replace(lines.map(ids=>ids.join(" ")).join("\n").trimEnd(),index);
  }
  const branch=i=>job.draft.common===i?0:job.s.mode==="evap"?i:i+1;
  function label(i){
    const n=branch(i);
    return n?"支路 "+n:job.s.mode==="evap"?"共用入口":"共用尾管";
  }
  function tube(id){
    const {owner,lines,empty,remaining}=job.draft;
    const msg=find(".route-hint");
    if(owner.has(id)){
      msg.textContent="第 "+id+" 管已接入"+label(owner.get(id))+"，請選擇其他管號。";
      return;
    }
    if(lines[index].length && remaining===empty){
      msg.textContent="每路至少需保留 1 支管，請切換至尚未接管的流路。";
      return;
    }
    write(lines.map((ids,i)=>i===index?[...ids,id]:ids));
  }
  function command(action){
    const lines=job.draft.lines;
    switch(action){
      case "undo":{
        const previous=history.pop();
        if(previous) replace(previous.text,previous.row);
        return;
      }
      case "reset":
        history.push({text:field.value,row:index});
        replace("",0);
        return;
      case "pop":
      case "clear":
        write(lines.map((ids,i)=>i!==index?ids:action==="clear"?[]:ids.slice(0,-1)));
        return;
      case "edit":
        editing=!editing;
        index=0;
        break;
      case "next":
        index=(index+1)%lines.length;
        break;
    }
    redraw();
  }
  const button=(action,title,disabled=false)=>`<button type="button" data-route="${action}" ${disabled?"disabled":""}>${title}</button>`;
  function toolbar(){
    if(!job.draft) return "";
    const {lines,owner}=job.draft;
    const undo=button("undo","復原",!history.length);
    const reset=button("reset","重新接管",!owner.size);
    if(!editing) return `<div class="route-tools">${button("edit","編輯接管")}${reset}${history.length?undo:""}</div>`;
    const current=lines[index];
    return `<div class="route-tools">
      <strong style="--route:${color(branch(index))}">${label(index)} · ${current.length} 支</strong>
      ${button("next",index===lines.length-1?"回到首路":"下一路")}
      ${button("pop","退一管",!current.length)}${button("clear","清除此路",!current.length)}
      ${undo}${reset}${job.layout?button("edit","返回檢視"):""}</div>
      <div class="route-hint" role="status">${job.layout?"選擇流路後可退一管或清除此路。":current.length?
        "從第 "+current.at(-1)+" 管接續，點選下一管或切換流路。":"依冷媒流向點選管號，按「下一路」換行。"}</div>`;
  }
  function drawList(){
    const {lines,remaining,owner}=job.draft;
    const last=lines[index].at(-1);
    if(last){
      const node=find(`[data-circuit-tube="${last}"]`);
      node.classList.add("route-end");
      node.setAttribute("aria-label",node.getAttribute("aria-label")+"，目前接管終點");
    }
    find(".circuit-status").textContent=`已接 ${owner.size} / ${owner.size+remaining} 支`;
    find(".circuit-paths").innerHTML=`<div class="route-list">${lines.map((ids,i)=>
      `<button type="button" data-line="${i}" aria-pressed="${index===i}" style="--route:${color(branch(i))}">
        <b>${label(i)}</b><span>${ids.length} 支</span><span>${ids.join(" → ")||"尚未接管"}</span>
      </button>`).join("")}</div>
      <small>點選上方任一流路即可接續。行序與左欄相同，求解時依${job.s.mode==="evap"?"出口":"入口"}管號排列支路並計算分流比。</small>`;
    const list=find(".route-list"),selected=list.children[index];
    list.scrollTop=Math.max(0,selected.offsetTop-list.clientHeight/2);
    selected.lastElementChild.scrollTop=selected.lastElementChild.scrollHeight;
  }
  function click(target){
    const action=target.closest("[data-route]")?.dataset.route;
    if(action) command(action);
    else if(editing){
      const row=target.closest("[data-line]"),node=target.closest("[data-circuit-tube]");
      if(row){index=Number(row.dataset.line);redraw()}
      else if(node) tube(Number(node.dataset.circuitTube));
    }else return false;
    return true;
  }
  function keydown(e){
    if(!editing) return;
    const node=e.target.closest("[data-circuit-tube]");
    if(!node) return;
    const id=Number(node.dataset.circuitTube),step=job.s.across;
    const move={ArrowLeft:-step,ArrowRight:step,ArrowUp:-1,ArrowDown:1};
    if(e.key==="Enter"||e.key===" "){
      e.preventDefault();
      tube(id);
    }else if(Object.hasOwn(move,e.key)){
      e.preventDefault();
      const next=find(`[data-circuit-tube="${id+move[e.key]}"]`);
      if(next){
        node.tabIndex=-1;
        next.tabIndex=0;
        next.focus();
      }
    }
  }
  return {sync,toolbar,drawList,click,keydown,finish(){editing=false},get editing(){return editing}};
}
