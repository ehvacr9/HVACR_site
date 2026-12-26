import {refrigerant,withCoilStates} from "./coil-properties.js?v=4";
import {solveNetworkTrial,finishNetwork} from "./coil-model.js?v=40";

// Fixed inlet pressure. RUNEV3 also controls outlet pressure in the original.
export function solveTarget(cp,s,progress=()=>{}){
  return withCoilStates(cp,session=>finishNetwork(session,s,iterate(session,s,progress)));
}

function iterate(cp,s,progress){
  const target=s.target,evap=s.mode==="evap";
  if(!Number.isFinite(target)||target<=0) throw new RangeError("出口目標須大於 0 K。");
  const prop=refrigerant(cp,s.fluid),trials=[];
  if(s.control==="iter4a") return iterateSubcooling(cp,s,prop,progress);
  if(s.control==="outlet") return runEv3(cp,s,prop,progress);
  let mass=s.mass,low,high,prev;
  for(let i=1;i<=24;i++){
    if(!(mass>=.0001&&mass<=100)) throw new RangeError("反求超出流率範圍，請調整初值或目標。");
    progress({i,mass});
    const r=solveNetworkTrial(cp,{...s,mass},s.links);
    const sat=evap?r.dewOut:r.bubbleOut;
    const setT=sat+(evap?target:-target)+273.15;
    // cdmode_d.for 293–320: target liquid enthalpy at current outlet pressure.
    const setH=prop("H","P",r.pout,"T",setT);
    const cpTarget=prop("C","P",r.pout,"T",setT);
    const diff=(evap?1:-1)*(r.h-setH);
    const valid=r.phase===(evap?"過熱蒸氣":"液態");
    const actual=valid?r.margin:null;
    const t={mass,actual,phase:r.phase,diff,setH,h:r.h,p:r.pout,pass:r.pass};
    trials.push(t);
    if(valid && Math.abs(actual-target)<.05 && Math.abs(diff)<.25*cpTarget)
      return {...r,control:{target,actual,trials}};
    if(diff>0) low=t;
    else high=t;
    const other=low&&high?(diff>0?high:low):prev;
    let next=other && diff!==other.diff?mass-diff*(mass-other.mass)/(diff-other.diff):NaN;
    if(low&&high){
      if(!(next>low.mass && next<high.mass)||i%4===0) next=(low.mass+high.mass)/2;
    }else if(evap && r.phase==="兩相"){
      // Runev3.for flooding loop. Limit mass reduction to 20% per step.
      next=mass*Math.max(.8,Math.min(.95,.95*(r.h-r.hin)/(setH-r.hin)));
    }else if(!Number.isFinite(next)||(next-mass)*diff<=0){
      next=mass*(diff>0?1.05:.95);
    }
    prev=t;
    mass=Math.max(.8*mass,Math.min(1.2*mass,next));
  }
  throw new RangeError("24 輪仍未達出口目標，請檢查工況、分段數與初始流率。");
}

// util.for ITER3A / ITER4A. Independent SAVE state for pressure and mass.
export function iterator(tol){
  let neg,pos,prev,retry=true;
  return (x,y,step,min,max,tolerance=tol,stopOnPinch=false)=>{
    if(Math.abs(pos-neg)<tolerance){
      if(stopOnPinch) throw new RangeError("流率區間已小於容差，出口焓仍未達標。");
      return (pos+neg)/2;
    }
    if(y<0) neg=x; else pos=x;
    let next;
    if(!prev) next=x+(y<0?-step:step);
    else if(Math.abs(prev.y-y)<1e-6){
      if(!retry) throw new RangeError("割線殘差停滯，請調整初始流率或分段數。");
      retry=false;
      next=x+.3*(x-prev.x);
    }else{
      next=prev.x-prev.y*(prev.x-x)/(prev.y-y);
      if(next<Math.min(pos,neg)||next>Math.max(pos,neg)) next=(pos+neg)/2;
    }
    prev={x,y};
    return Math.max(min+tolerance/2,Math.min(max-tolerance/2,next));
  };
}

// cdmode_d.for 225–347, ICASE=12, Itsub=1. Properties in SI.
// ITER4A receives kJ/kg so its near-zero slope threshold keeps the source units.
function iterateSubcooling(cp,s,prop,progress){
  if(s.mode!=="dew") throw new RangeError("冷凝器 ITER4A 須選用露點＋過熱度入口。");
  const temp=s.sat+273.15;
  if(prop("Tcrit","",0,"",0)-temp<10) throw new RangeError("冷凝露點須低於臨界溫度至少 10 K。");
  const pin=prop("P","T",temp,"Q",1);
  if(prop("T","P",pin,"Q",0)-273.15-s.target<s.air)
    throw new RangeError("入口泡點減目標過冷度不得低於進風溫度。");
  const trials=[],step=iterator(),firstStep=.1*s.mass;
  let mass=s.mass;
  for(let i=1;i<=25;i++){
    progress({i,mass});
    const r=solveNetworkTrial(cp,{...s,mass},s.links);
    const setT=r.bubbleOut+273.15-s.target;
    const setH=prop("H","P",r.pout,"T",setT);
    const tolerance=.25*prop("C","P",r.pout,"T",setT);
    const diff=setH-r.h,actual=r.phase==="液態"?r.margin:null;
    const t={mass,actual,phase:r.phase,diff,tolerance,setH,h:r.h,p:r.pout,pass:r.pass};
    trials.push(t);
    if(actual!==null && Math.abs(diff)<tolerance)
      return {...r,control:{method:"ITER4A",target:s.target,actual,trials}};
    const raw=step(mass,diff/1000,firstStep,0,10000,.005*mass,true);
    let change=(raw-mass)/mass;
    if(Math.abs(change)>.05){
      change=change>0?Math.min(change,1.5*Math.abs(diff/(r.hin-r.h))+Math.log1p(change)/10):Math.max(change,-.3);
    }
    t.raw=raw;
    mass*=1+change;
    t.next=mass;
  }
  throw new RangeError("25 輪後冷凝器出口焓仍未達標。");
}

// Runev3.for 47–160. Pressure iteration uses kPa, property calls use Pa.
function runEv3(cp,s,prop,progress){
  const {target,sat}=s;
  if(s.mode!=="evap"||!(sat>=0 && sat+target<s.air))
    throw new RangeError("出口露點須不低於 0 °C，露點加過熱度須低於進風溫度。");
  const dewP=t=>prop("P","T",t+273.15,"Q",1)/1000;
  const p2=dewP(sat),pmax=dewP(Math.min(s.air,prop("Tcrit","",0,"",0)-273.16));
  const setH=prop("H","T",sat+target+273.15,"P",p2*1000);
  const trials=[],flowStep=iterator(.0001);
  let mass=s.mass,p1=dewP(Math.min(sat+3.5,s.air-.01)),lo=0,hi=100000;
  for(let outer=1;outer<=25;outer++){
    let pressureStep=iterator(.5),flood=0;
    for(let inner=1;inner<=20;){
      const inlet=prop("T","P",p1*1000,"Q",1)-273.15;
      progress({i:trials.length+1,outer,inner,mass,inlet});
      const r=solveNetworkTrial(cp,{...s,mass,sat:inlet},s.links);
      const dp=p2-r.pout/1000;
      const actual=r.phase==="過熱蒸氣"?r.margin:null;
      const t={outer,inner,inlet,mass,actual,phase:r.phase,setH,h:r.h,p:r.pout,pin:r.pin,dp,pass:r.pass};
      trials.push(t);
      const estimate=mass*(r.h-r.hin)/(setH-r.hin);
      if(actual===null){
        if(++flood>=20) throw new RangeError("降低流量後出口仍未過熱。");
        mass=Math.max(.8*mass,.95*estimate);
        if(mass>=t.mass) mass=.95*t.mass;
        pressureStep=iterator(.5);
        continue;
      }
      flood=0;
      if(Math.abs(dp)>=.5){
        p1=pressureStep(p1,dp,.25*Math.abs(dp),100,pmax);
        if(++inner>20) throw new RangeError("入口壓力迭代未達出口壓力目標。");
        continue;
      }
      const diff=actual-target;
      if(Math.abs(diff)<.5)
        return {...r,control:{target,actual,trials,dewTarget:sat,pTarget:p2,outer}};
      if(diff>0) lo=Math.max(lo,mass); else hi=Math.min(hi,mass);
      if(s.air-r.tout<1){
        lo=mass;
        mass*=1.25;
      }else{
        const next=flowStep(mass,diff,Math.abs(estimate-mass),lo,hi);
        mass=Math.max(.95*estimate,Math.min(1.05*estimate,next));
      }
      break;
    }
  }
  throw new RangeError("25 輪仍未同時達到出口壓力及過熱度目標。");
}
