// MAINCD-2026-07-01.for / Mainev_7-01-2026.for: SETUP(...,'ASH'), XMOLE.
// CoolProp PropsSI already returns Pa, K, J/kg, kg/m³, Pa·s and W/(m K).
// Do not apply the Fortran molar conversions to these outputs.
const mixtures={
  R410A:{R32:.5,R125:.5}, R407C:{R32:.23,R125:.25,R134a:.52},
  R404A:{R125:.44,R134a:.04,R143a:.52}, R507A:{R125:.5,R143a:.5}
};
const caches=new WeakMap();
const referenceTemperature=233.15;

// Reuse HEOS states for saturation, single-phase and thermal limit queries.
// The public adapter below still owns the ASH reference shift. These keys
// therefore use the unshifted CoolProp enthalpy, and never round inputs.
const outputs={T:"T",D:"rhomass",H:"hmass",V:"viscosity",L:"conductivity",C:"cpmass",I:"surface_tension"};
const sessions=new WeakSet();
export function withCoilStates(cp,run){
  if(sessions.has(cp)||!cp.factory||!cp.input_pairs) return run(cp);
  const slots=new Map();
  const session=Object.create(cp);
  // Exact keys, bounded lifetime and capacity.
  const airCache=new Map();
  session.HAPropsSI=(...args)=>{
    const key=args.join("|");
    if(airCache.has(key)) return airCache.get(key);
    const value=cp.HAPropsSI(...args);
    if(airCache.size>=8192) airCache.clear();
    airCache.set(key,value);
    return value;
  };
  if(!caches.has(cp)) caches.set(cp,new Map());
  caches.set(session,caches.get(cp));
  session.PropsSI=(out,a,p,b,v,id)=>{
    const method=outputs[out];
    const water=out==="H" && a==="T" && b==="Q" && id==="Water";
    if(!water && (!method || a!=="P" || !(b==="H" || b==="T" || b==="Q")))
      return cp.PropsSI(out,a,p,b,v,id);
    const key=id+":"+a+b+(b==="Q"?(v===0||v===1?v:"mid"):"");
    let slot=slots.get(key);
    if(!slot){
      slot={state:cp.factory("HEOS",id)};
      slots.set(key,slot);
    }
    try{
      if(slot.p!==p || slot.v!==v){
        if(water) slot.state.update(cp.input_pairs.QT_INPUTS,v,p);
        else if(b==="H") slot.state.update(cp.input_pairs.HmassP_INPUTS,v,p);
        else slot.state.update(b==="T"?cp.input_pairs.PT_INPUTS:cp.input_pairs.PQ_INPUTS,p,v);
        slot.p=p;
        slot.v=v;
      }
      return slot.state[method]();
    }catch(error){
      // The native object may be partially updated. Never reuse it on failure.
      slot.state.delete();
      slots.delete(key);
      if(typeof error==="number") cp.decrementExceptionRefcount?.(error);
      return cp.PropsSI(out,a,p,b,v,id);
    }
  };
  sessions.add(session);
  try{return run(session)}
  finally{sessions.delete(session);for(const {state} of slots.values()) state.delete()}
}

function valid(v){
  if(!Number.isFinite(v) || Math.abs(v)>=1e30) throw new RangeError("無法取得冷媒基準物性。");
  return v;
}

function reference(cp,id){
  if(!caches.has(cp)) caches.set(cp,new Map());
  const cache=caches.get(cp);
  if(cache.has(id)) return cache.get(id);
  const offsets={H:0,S:0};
  const parts=mixtures[id];
  if(id==="Water"){
    // Liquid water at −40 °C is outside the normal saturation range.
    offsets.name="CoolProp 水基準";
  }else if(parts){
    // SETREF ixflag=1 applies ASH to each constituent. The browser uses
    // pseudo-pure blend EOSs. Align their dilute gas limit to the component
    // sum at partial pressures, retaining ideal mixing entropy.
    const components=Object.entries(parts).map(([fluid,mass])=>({
      fluid,mass,moles:mass/valid(cp.PropsSI("M","",0,"",0,fluid))
    }));
    const total=components.reduce((sum,c)=>sum+c.moles,0);
    const gas=(key,fluid,p)=>valid(cp.PropsSI(key,"T",300,"P",p,fluid));
    for(const key of ["H","S"]){
      const target=components.reduce((sum,c)=>sum+c.mass*(
        gas(key,c.fluid,100*c.moles/total)-reference(cp,c.fluid)[key]),0);
      offsets[key]=gas(key,id,100)-target;
    }
    offsets.name="ASH 混合物近似";
  }else{
    for(const key of ["H","S"])
      offsets[key]=valid(cp.PropsSI(key,"T",referenceTemperature,"Q",0,id));
    offsets.name="ASH";
  }
  cache.set(id,offsets);
  return offsets;
}

export function refrigerant(cp,fluid){
  const id=fluid==="R718"?"Water":fluid;
  const offset=reference(cp,id);
  const shift=k=>k==="H"||k==="S"?offset[k]:0;
  // Translate both flash inputs and outputs without mutating global state.
  function prop(out,a,x,b,y){
    return valid(cp.PropsSI(out,a,x+shift(a),b,y+shift(b),id))-shift(out);
  }
  prop.basis=offset.name;
  return prop;
}

export function humidAirFilm(cp,temp,pressure,w){
  const read=key=>{
    const value=cp.HAPropsSI(key,"P",pressure,"T",temp+273.15,"W",w);
    if(!(value>0 && value<1e30)) throw new RangeError("CoolProp 濕空氣物性超出範圍 · "+key+"，乾球 "+temp+" °C");
    return value;
  };
  // Colburn uses moist mass flux. Energy and moisture balances use dry mass.
  return {temp,pressure,w,cp:read("Cha"),ca:read("C"),rho:1/read("Vha"),
    vol:read("V"),mu:read("M"),k:read("K")};
}

export function waterLatent(cp,temp){
  const enthalpy=q=>cp.PropsSI("H","T",temp+273.15,"Q",q,"Water");
  const waterL=enthalpy(0),waterV=enthalpy(1),waterHfg=waterV-waterL;
  if(!(waterHfg>0 && waterHfg<1e30)) throw new RangeError("CoolProp 無法取得水的汽化潛熱，表面溫度 "+temp+" °C");
  return {waterL,waterV,waterHfg};
}
