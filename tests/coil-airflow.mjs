import assert from "node:assert/strict";
import {airDistribution} from "../assets/coil-airflow.js";
import {evap6} from "../assets/coil-network.js";

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} vs ${y}`);
const make=airProfile=>airDistribution({rows:3,across:3,pt:20,airProfile});
assert.equal(make(" "),null);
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
console.log("Airflow integration, wall extension, both stagger directions and mass conservation passed.");
