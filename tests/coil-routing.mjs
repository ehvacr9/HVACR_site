import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solveNetwork} from "../assets/coil-model.js";
import {parseRoutes,routeDraft} from "../assets/coil-network.js";
import {cond12,evap6} from "./coil-samples.js";
import {routeCandidates,optimizeRoutes} from "../assets/coil-routing.js";

// An empty line is an editable path, never a zero-length solver branch.
for(const mode of ["dew","evap"]){
  const s={mode,rows:2,across:4,paths:2};
  const draft=routeDraft("\n8 7\n4 1",s);
  assert.deepEqual(draft.lines,[[],[8,7],[4,1]]);
  assert.deepEqual(draft.tail,mode==="evap"?[]:[4,1]);
  assert.equal(draft.owner.get(7),1);
  assert.equal(draft.remaining,4);
  assert.equal(draft.empty,1);
  assert.throws(()=>parseRoutes("\n8 7\n4 1",s),/支路/);
  assert.throws(()=>routeDraft("5\n1 5",s),/重複/);
  assert.throws(()=>routeDraft("9",s),/整數/);
  assert.throws(()=>routeDraft("1 2 3 4 5 6 7",s),/剩餘管數/);
  assert.equal(routeDraft("1，2\n3 4\n5,6 7 8",s).remaining,0);
}

const cp=await init();
for(const sample of [cond12,evap6]){
  const s={...defaults,...sample,airMix:"enthalpy",ncuts:1};
  const before=JSON.stringify(s),seen=new Set(),steps=[];
  for(const c of routeCandidates(s,s.routes)){
    const route=parseRoutes(c.text,s);
    assert.equal(route.paths.length,s.paths);
    assert.equal(new Set([...route.tail,...route.paths.flat()]).size,s.rows*s.across);
    assert.ok(!seen.has(c.links.join()));
    seen.add(c.links.join());
  }
  const {best,trials}=optimizeRoutes(cp,s,s.routes,p=>steps.push(p));
  assert.equal(trials.length,seen.size);
  assert.equal(steps.at(-1).count,trials.length);
  assert.equal(JSON.stringify(s),before);
  assert.ok(trials.filter(t=>!t.error&&t.complete===best.complete).every(t=>t.q<=best.q));
  const parsed=parseRoutes(best.text,s);
  assert.deepEqual(best.links,parsed.links);
  const verify=solveNetwork(cp,s,parsed.links);
  assert.deepEqual(parsed.paths,verify.branches);
  assert.deepEqual(parsed.tail,verify.tail);
  const lines=s.routes.split("\n"),evap=s.mode==="evap";
  const trunk=evap?lines.shift():lines.pop();
  const shuffled=evap?[trunk,...lines.reverse()]:[...lines.reverse(),trunk];
  const manual=parseRoutes(shuffled.join("\n"),s);
  assert.deepEqual(manual,parseRoutes(s.routes,s));
  const actual=solveNetwork(cp,s,manual.links);
  assert.deepEqual(manual.paths,actual.branches);
  assert.deepEqual(manual.tail,actual.tail);
  assert.equal(verify.summary.qKW,best.q);
  assert.equal(verify.dp,best.dp);
  assert.deepEqual(verify.shares,best.shares);
  assert.ok(verify.summary.pass && verify.error<500);
  console.log(s.mode,best.name,best.q,best.dp);
}
const small={...defaults,mode:"dew",fluid:"R134a",rows:2,across:4,paths:2,flow:750,mass:.01,airMix:"enthalpy",ncuts:2};
assert.throws(()=>routeCandidates({...small,paths:1}),/至少 2 路/);
assert.throws(()=>optimizeRoutes(cp,{...small,dpLimit:.001},""),/超過/);
const {best,trials}=optimizeRoutes(cp,small,"1 2 2");
assert.ok(trials[0].error);
assert.equal(parseRoutes(best.text,small).links.length,8);
