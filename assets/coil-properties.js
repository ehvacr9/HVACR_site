// MAINCD-2026-07-01.for / Mainev_7-01-2026.for: SETUP(...,'ASH'), XMOLE.
// CoolProp PropsSI already returns Pa, K, J/kg, kg/m³, Pa·s and W/(m K).
// Do not apply the Fortran molar conversions to these outputs.
const mixtures={
  R410A:{R32:.5,R125:.5}, R407C:{R32:.23,R125:.25,R134a:.52},
  R404A:{R125:.44,R134a:.04,R143a:.52}, R507A:{R125:.5,R143a:.5}
};
const caches=new WeakMap();
const referenceTemperature=233.15;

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
