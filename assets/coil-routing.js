import {parseRoutes} from "./coil-network.js?v=17";
import {solveNetworkTrial} from "./coil-model.js?v=28";
import {withCoilStates} from "./coil-properties.js?v=4";
import {solveTarget} from "./coil-target.js?v=12";

// Small deterministic search, not NIST's evolutionary ISHED optimizer.
// Numbering follows the air stream, slots from top to bottom. Cut a continuous
// serpentine walk into near-equal branches plus one common inlet/outlet.
// Both axes, both air-flow orientations and two common lengths are tested.
export function routeCandidates(s,existing=""){
  const {rows,across,paths}=s,total=rows*across;
  if(![rows,across,paths].every(Number.isInteger)||rows<1||rows>6||across<2||across>100||
      paths<2||paths>=total) throw new RangeError("實體接管須至少 2 路，且須保留至少 1 支共用管。請調整迴路數。");
  const candidates=new Map();
  function insert(name,text){
    const {links}=parseRoutes(text,s);
    const key=links.join(",");
    if(!candidates.has(key)) candidates.set(key,{name,text,links});
  }
  if(existing.trim()){
    try{insert("目前接管",existing)}
    catch(e){
      if(!(e instanceof RangeError)) throw e;
      // A geometry edit can invalidate a previously legal layout.
      candidates.set("old",{name:"目前接管",error:e.message});
    }
  }
  for(const depth of [false,true]){
    for(const reverse of [false,true]){
      const ids=[];
      for(let u=0;u<(depth?across:rows);u++){
        const size=depth?rows:across;
        for(let j=0;j<size;j++){
          const v=u%2?size-1-j:j;
          const row=depth?v:u,slot=depth?u:v;
          ids.push((reverse?rows-1-row:row)*across+slot+1);
        }
      }
      for(const shared of new Set([1,total%paths||paths])){
        if(total-shared<paths) continue;
        const order=ids.slice();
        const evap=s.mode==="evap";
        const trunk=evap?order.splice(0,shared):order.splice(-shared);
        const branches=Array.from({length:paths},(_,i)=>order.splice(0,Math.ceil(order.length/(paths-i))));
        const lines=evap?[trunk,...branches]:[...branches,trunk];
        insert((depth?"跨排":"同排")+(reverse?"逆向":"順向")+" · 共用 "+shared+" 支",
          lines.map(ids=>ids.join(" ")).join("\n"));
      }
    }
  }
  return [...candidates.values()];
}

export function optimizeRoutes(cp,s,existing,progress=()=>{}){
  return withCoilStates(cp,engine=>search(engine,s,existing,progress));
}
function search(cp,s,existing,progress){
  if(s.dpLimit!=null&&!(Number.isFinite(s.dpLimit)&&s.dpLimit>0))
    throw new RangeError("請輸入正的壓降上限，或留空不限制。");
  const choices=routeCandidates(s,existing);
  const trials=[];
  // Discard the per-tube records after scoring each candidate.
  let best;
  for(const [i,c] of choices.entries()){
    const notify=state=>progress({candidate:i+1,count:choices.length,name:c.name,...state});
    if(c.error){trials.push(c);continue}
    notify({});
    try{
      const job={...s,links:c.links};
      const r=job.target==null?solveNetworkTrial(cp,job,c.links,notify):solveTarget(cp,job,notify);
      if(!r.summary.pass || !(r.dp>0&&r.summary.qKW>0))
        throw new RangeError("壓降、換熱量或熱平衡未通過檢核。");
      if(s.dpLimit!=null&&r.dp>s.dpLimit*1000)
        throw new RangeError("壓降 "+(r.dp/1000).toFixed(3)+" kPa 超過 "+s.dpLimit+" kPa。");
      const complete=r.phase===(s.mode==="evap"?"過熱蒸氣":"液態");
      const trial={name:c.name,q:r.summary.qKW,dp:r.dp,phase:r.phase,shares:r.shares,complete};
      trials.push(trial);
      // Lexicographic score. Retain the user's layout on an exact tie.
      if(!best || (complete!==best.complete?complete:
        trial.q!==best.q?trial.q>best.q:trial.dp<best.dp))
        best={...trial,text:c.text,links:c.links};
    }catch(e){
      if(!(e instanceof RangeError)) throw e;
      trials.push({name:c.name,error:e.message});
    }
  }
  if(!best) throw new RangeError("全部 "+trials.length+" 組候選均未通過，原接管已保留。首項原因為 "+(trials.find(t=>t.name!=="目前接管")??trials[0]).error);
  return {best,trials};
}
