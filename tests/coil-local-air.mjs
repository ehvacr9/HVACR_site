import assert from "node:assert/strict";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,solveNetwork} from "../assets/coil-model.js";
import {distributedAirPressure} from "../assets/coil-air.js";
import {networkViews,parseRoutes,tubeMap} from "../assets/coil-network.js";
import {presetRoutes} from "../assets/coil-routing.js";
import {caseRows,compareRows,caseCsv} from "../assets/coil-case.js";

const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),a+" != "+b);
const sum=(items,read)=>items.reduce((v,t)=>v+read(t),0);

// Isothermal, two equal width strips, no mixing, fixed f. Changing the
// number of rows at fixed total area must not multiply the end losses.
// At constant density the equivalent drop varies with the third moment
// of velocity, not with the square of the mean.
for(const rows of [1,2,6]){
  for(const lossBasis of ["combined","core"]){
    const s={rows,across:2,airDrop:"power",fC:.03,fM:0,kc:.3,ke:.5,lossBasis};
    const bank={n:rows,air:{pressure:101325,rho:1.25},d:.01,outer:20,total:40,
      face:2,minArea:1,velocity:2,colburnTrace:{}};
    const cells=[],tubes=[];
    for(let row=1;row<=rows;row++) for(const ratio of [.5,1.5]){
      const id=tubes.length+1;
      cells.push({ratio,amr:ratio/2,feeds:[[row===1?0:id-2,ratio/2]]});
      tubes.push({tubeId:id,row,slot:(id-1)%2+1,airIn:25,airOut:25,wIn:0,wOut:0,
        detail:{g:{...bank,outer:bank.outer/(rows*2),total:bank.total/(rows*2),j:.01,fluxF:5*ratio,reF:2000*ratio}}});
    }
    const r=distributedAirPressure({HAPropsSI:()=>.8},s,bank,cells,tubes);
    const uniform=5**2/2/1.25*(.03*20+(lossBasis==="core"?.8:0));
    near(r.dpAir,uniform*(.5**3+1.5**3)/2);
    near(tubes[0].airLoss.pathDrop,uniform*.5**2);
    near(tubes[1].airLoss.pathDrop,uniform*1.5**2);
    if(rows>1){
      const exit=tubes.at(-1).airLoss;
      near(exit.dpAir,(5*1.5)**2/2/1.25*(.03*20/rows-.75+exit.ke));
      if(rows===6) assert.ok(exit.dpAir<0); // recovery exceeds row friction
    }
    if(lossBasis==="combined") assert.equal(r.kc+r.ke,0);
  }
}

const cp=await init();
const flat="412.4 9.35\n40 1.85\n360 1.85";
const gradient="412.4 9.35\n40 1.2\n360 2.5";
assert.throws(()=>solve(cp,{...defaults,mode:"dew",fluid:"R134a",airProfile:gradient}),/實體接管逐管求解/);
for(const setup of [{mode:"dew",fluid:"R134a"},
  {mode:"evap",fluid:"R410A",sat:7,paths:8,mass:.06,air:27,rh:50}]){
  // Preserve the pre-wet-correlation dry j/f reference at both humidities.
  const base={...defaults,...setup,wetModel:"dry",styleFin:"plain",ncuts:8,airMix:"enthalpy",headerMode:"ideal"};
  const {links,paths}=parseRoutes(presetRoutes(base,"depth"),base);
  const run=airProfile=>{
    const s={...base,branchStarts:paths.map(p=>p[0]),airProfile};
    const r=solveNetwork(cp,s,links),p=r.pressureAir,states=r.tubeStates;
    assert.ok(r.summary.pass&&r.imbalance<.1&&r.pass<=r.maxPass);
    const rows=caseRows(r,s),report=networkViews(r,s).report;
    assert.ok(!/NaN|undefined|Infinity/.test(report+caseCsv(rows,null,r)));
    assert.equal(rows.find(a=>a[0]==="空氣側壓降")[2],r.dpAir);
    near(p.meanHa,sum(states,t=>t.detail.g.ha)/states.length);
    console.log(s.mode,!airProfile?"uniform":airProfile===flat?"flat":"gradient",
      r.pass+" passes",r.summary.qKW+" kW",p.meanHa+" W/(m² K)",r.dpAir+" Pa",r.airOut+" °C");
    if(!airProfile){
      assert.ok(!r.distribution&&!p.local&&!report.includes("本排局部氣側壓降"));
      return r;
    }
    assert.match(report,/風量加權等效壓降/);
    assert.ok(!/NaN|undefined/.test(tubeMap(r,s,"airDrop")+tubeMap(r,s,"ha")));
    near(sum(states.slice(0,s.across),t=>t.airLoss.weight*t.airLoss.pathDrop),r.dpAir);
    near(sum(states,t=>t.airLoss.weightedDrop),r.dpAir);
    near(sum(p.byRow,row=>row.dpAir),r.dpAir);
    near(p.entryLoss+p.coreLoss+p.accelLoss+p.exitLoss,r.dpAir);
    for(const [index,row] of p.byRow.entries()){
      const group=states.filter(t=>t.row===index+1);
      near(sum(group,t=>t.airLoss.weight),1);
      near(sum(group,t=>t.airMass),r.dryMass);
      near(sum(group,t=>t.airLoss.weight*t.airLoss.dpAir),row.dpAir);
    }
    for(const [i,t] of states.entries()){
      const g=t.detail.g,c=r.distribution.cells[i],l=t.airLoss;
      const vol=(temp,w)=>cp.HAPropsSI("Vha","T",temp+273.15,"P",s.atm*1000,"W",w);
      near(l.velocity,c.ratio*r.velocity);
      near(l.fluxF,t.airMass*(1+t.wIn)/(p.minArea*(c.hi-c.lo)/r.distribution.H));
      near(l.reF,l.fluxF*g.dc/g.air.mu);
      near(t.ha,g.j*g.flux*g.air.cp/g.pr**.66667);
      near(l.rho1,1/vol(t.airIn,t.wIn));
      near(l.rho2,1/vol(t.airOut,t.wOut));
      const scale=l.fluxF**2/2;
      near(l.entryLoss,t.row===1?scale*(1-p.sigmaAir**2)/l.rho1:0);
      near(l.exitLoss,t.row===s.rows?-scale*(1-p.sigmaAir**2)/l.rho2:0);
      near(l.coreLoss,scale*l.f*r.bankAll.outer/(p.minArea*s.rows*l.rhoM));
      near(l.accelLoss,2*scale*(1/l.rho2-1/l.rho1));
      near(l.dpAir,l.entryLoss+l.coreLoss+l.accelLoss+l.exitLoss);
    }
    return {r,rows};
  };
  if(setup.mode==="dew") assert.throws(()=>run("412.4 9.35\n40 0.01\n360 2.5"),/第 1 排.*管號.*Re/);
  const uniform=run(""),fixed=run(flat),vary=run(gradient);
  near(uniform.dpAir,fixed.r.dpAir,.01);
  const {r}=vary,top=r.tubeStates[0],bottom=r.tubeStates[base.across-1];
  assert.ok(bottom.ha>top.ha&&bottom.airLoss.pathDrop>top.airLoss.pathDrop);
  assert.ok(r.dpAir>fixed.r.dpAir*1.1&&r.pressureAir.meanHa<fixed.r.pressureAir.meanHa);
  const delta=compareRows(vary.rows,fixed.rows).find(a=>a[0]==="空氣側壓降");
  near(delta[4],r.dpAir-fixed.r.dpAir);
}
