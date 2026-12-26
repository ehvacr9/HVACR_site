import assert from "node:assert/strict";
import {airDistribution} from "../assets/coil-airflow.js";
import {airSeries} from "../assets/coil-air-view.js";
import {evap6} from "./coil-samples.js";

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} vs ${y}`);
const make=airProfile=>airDistribution({rows:3,across:3,pt:20,airProfile});
assert.equal(make(" "),null);
assert.deepEqual(make("66，10\n13\t1\n53, 3"),make("66 10\n13 1\n53 3"));
assert.throws(()=>make("66,\n5 2"),/首管中心距/);
assert.throws(()=>make("66 10\n5 1\n12,"),e=>e.row===2&&e.column===1&&/風速/.test(e.message));
assert.throws(()=>make("66 10\n5 1\n2 2"),e=>e.row===2&&/下方/.test(e.message));
assert.throws(()=>make("66 10\n67 1"),/0～66 mm/);
assert.throws(()=>make("66 10\n0 0"),/至少一個測點/);
assert.throws(()=>make("66 10\n"+Array(17).fill("5 1").join("\n")),/1～16/);
for(const bad of ["66 10","66 10\n0 0","66 10\n18 1\n10 2","66 10\n67 2","66 10\n0 -1","30 10\n5 1","66 10\n5 text"])
  assert.throws(()=>make(bad),RangeError);
const uniform=make("66 10\n12 2");
for(const cell of uniform.cells) close(cell.ratio,1);
const linear=make("66 10\n13 1\n53 3");
// Wall extension over first 10 mm, then 7 mm of linear rise to 1.35.
close(linear.cells[0].amr,(10+7*1.175)/120);
for(const data of [uniform,linear,make("66 16\n10 2\n30 1"),airDistribution(evap6)]){
  const n=data.cells.length/3;
  for(let row=0;row<3;row++){
    const cells=data.cells.slice(n*row,n*(row+1));
    close(cells.reduce((v,c)=>v+c.amr,0),1);
    if(row) for(let id=(row-1)*n+1;id<=row*n;id++){
      const flowing=cells.flatMap(c=>c.feeds).filter(([i])=>i===id);
      close(flowing.reduce((v,[,m])=>v+m,0),data.cells[id-1].amr);
    }
  }
}
// The graph uses the same nominal face area as bank() even if H differs.
const geometry={rows:3,across:3,pt:20,length:1000,flow:432};
const flat=airSeries(geometry,null);
close(flat.H,60);
close(flat.read(0).speed,2);
close(flat.read(60).speed,2);
const measured=airDistribution({...geometry,airProfile:"70 10\n13 1\n53 3"});
const graph=airSeries(geometry,measured);
close(graph.top,3);
close(graph.H,64);
close(graph.read(30).measured,2);
close(graph.read(0).measured,1);
close(graph.read(64).measured,3);
for(const cell of measured.cells.slice(0,geometry.across)){
  const {lo,hi}=cell;
  const breaks=[lo,...graph.points.map(([u])=>u).filter(u=>u>lo&&u<hi),hi];
  let flux=0;
  for(let i=1;i<breaks.length;i++){
    const l=breaks[i-1],r=breaks[i];
    flux+=(graph.read(l).speed+graph.read(r).speed)*(r-l)/2;
  }
  close(flux/(hi-lo),graph.mean*cell.ratio);
  close(flux/(graph.mean*graph.H),cell.amr);
}
console.log("Airflow integration, wall extension, stagger, mass conservation and chart speeds passed.");
