// Pipe JSON from refprop-local.py. This script has no browser runtime dependency.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {refrigerant} from "../assets/coil-properties.js";
const cp=await init();
const {version,states}=JSON.parse(readFileSync(0,"utf8").replace(/^\uFEFF/,""));
console.log("REFPROP SETUP(-1)",version);
assert.equal(states.length,12);
const maxima={};
for(const ref of states){
  const prop=refrigerant(cp,ref.fluid);
  const key=ref.kph?"Q":"T", v=ref.kph?ref.kph-1:ref.T;
  const errors=maxima[ref.fluid]??={};
  for(const out of ["T","H","S","D","C","V","L"]){
    if(out===key) continue;
    const actual=prop(out,"P",ref.P,key,v);
    const err=Math.abs(actual-ref[out]);
    const delta=["T","H","S"].includes(out)?err:100*err/ref[out];
    errors[out]=Math.max(errors[out]||0,delta);
    assert.ok(Number.isFinite(delta) && actual>0);
  }
  if(!ref.kph){
    for(const k of ["H","S"]){
      const y=prop(k,"P",ref.P,"T",ref.T);
      assert.ok(Math.abs(prop("T","P",ref.P,k,y)-ref.T)<1e-4);
    }
  }
}
console.table(maxima);
for(const [id,m] of Object.entries(maxima)){
  // Guard against basis or scale errors, not a claim of model equivalence.
  assert.ok(m.T<1 && m.H<5000 && m.S<30 && m.D<5 && m.C<10 && m.V<50 && m.L<50,id);
}
