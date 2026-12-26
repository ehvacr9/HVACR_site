// Keep a small snapshot, never a copy of the full CoolProp/segment trace.
// Keys are shared across routing modes. Convert SI for display only, never
// subtract rounded report strings or compare superheat with subcooling.
export function caseRows(r,s){
  const g=r.g??r;
  return [
    ["總換熱量","kW",r.summary.qKW],
    ["顯熱","kW",r.summary.sensible],["潛熱","kW",r.summary.latent],
    ["顯熱比","",r.shr],["總熱導 UA","W/K",r.ua],
    ["出風溫度","°C",r.airOut],["出風相對濕度","%",r.rhOut],
    ["凝結水量","kg/h",r.cond*3600],
    ...(s.mode==="evap"?[["表面凝結水","kg/h",r.surfaceWater*3600],["混風析水","kg/h",r.mixedWater*3600]]:[]),
    ["空氣側壓降","Pa",g.dpAir],["冷媒側壓降","kPa",r.dp/1000],
    ...(r.tubeStates?[
      ["進出口集管","",r.headers?r.headers.geo.mode+" 型":"理想集管"],
      ["集管壓降模型","",r.headers?r.headers.geo.model==="tee"?"摩擦＋三通與動壓回復":"僅沿程摩擦":"忽略壓降"],
      ["分流變異係數 CV","%",r.flowCV],
      ...(r.headers?.inlet.splits?[
        ["進口兩相分配","",r.headers.geo.phase==="seeger"?"氣液分離 · Seeger 向上支取":"均相流 · 等焓支取"],
        ["進口集管焓流殘差","W",r.headers.inlet.energyError],
        ...r.headers.inlet.splits.flatMap(({inlet},i)=>[
          ["B"+(i+1)+" 入口乾度","",inlet.x??inlet.state],["B"+(i+1)+" 入口比焓","kJ/kg",inlet.h/1000]])
      ]:[]),
      ["進口集管加權壓降","Pa",r.drops.inlet??0],["出口集管加權壓降","Pa",r.drops.outlet??0],
      ...(r.headers?[r.headers.inlet,r.headers.collector].flatMap(({weighted:c},i)=>{
        const name=i?"出口集管":"進口集管";
        return [[name+"沿程摩擦","Pa",c.friction],[name+"三通局部項","Pa",c.local],[name+"動壓回復","Pa",c.recovery]];
      }):[]),
      ...(r.headers?[["進口集管內徑","mm",s.headerIn],["出口集管內徑","mm",s.headerOut],["首末支口距","mm",s.headerSpan]]:[]),
      ...r.shares.flatMap((share,i)=>[
        ["B"+(i+1)+" 分流比","%",share*100],["B"+(i+1)+" 進口集管壓降","Pa",r.headers?.paths[i].inlet??0],
        ["B"+(i+1)+" 出口集管壓降","Pa",r.headers?.paths[i].outlet??0]])
    ]:[]),
    ...(r.pressureAir.sources.fin?.profileSize?[["鰭片細部尺寸","mm",r.pressureAir.sources.fin.profileSize]]:[]),
    ["進風分布","",r.distribution?"量測分布":"均勻進風"],
    ["氣側面積平均熱傳係數","W/(m²·K)",r.pressureAir.meanHa??g.ha],
    ...(s.mode==="evap"?[
      ["濕段長度占比","%",100*(r.pressureAir.wet?.length??0)],
      ["濕面修正權重","%",100*(r.pressureAir.wet?.factor??0)],
      ...(r.pressureAir.wet?.filmData?[
        ["水膜雷諾數","",r.pressureAir.wet.filmData.filmRe],
        ["單排單位寬度凝結量","kg/(m·s)",r.pressureAir.wet.filmData.gamma],
        ["液水動力黏度","Pa·s",r.pressureAir.wet.filmData.waterMu]
      ]:[]),
      ["濕面修正設定","",s.wetModel==="dry"?"乾面對照":"自動"]
    ]:[]),
    ...(r.pressureAir.local?[
      ["氣側面積平均 j","",r.pressureAir.j],["氣側面積平均 f","",r.pressureAir.f],
      ["各高度最低路徑壓降","Pa",r.pressureAir.minPath],
      ["各高度最高路徑壓降","Pa",r.pressureAir.maxPath]
    ]:[["氣側熱傳因子 j","",r.pressureAir.j??g.j??r.bankAll.j],["氣側摩擦因子 f","",r.pressureAir.f]]),
    ["最小流通面積 Ac","m²",r.pressureAir.minArea],["截縮比 σ","",r.pressureAir.sigmaAir],
    ...(r.pressureAir.local?[]:[
      ["最窄截面質量通量 Gc","kg/(m²·s)",r.pressureAir.fluxF],
      ["進口密度 ρ₁","kg/m³",r.pressureAir.rho1],["出口密度 ρ₂","kg/m³",r.pressureAir.rho2],
      ["平均密度 ρm","kg/m³",r.pressureAir.rhoM]
    ]),
    ["進出口損失基準","",r.pressureAir.sources.basis.note],
    ...(r.pressureAir.endCheck?[
      ["濕面分列假設進口增量","Pa",r.pressureAir.endCheck.inletExtra],
      ["濕面分列假設出口增量","Pa",r.pressureAir.endCheck.outletExtra],
      ["濕面分列假設增量","Pa",r.pressureAir.endCheck.endExtra],
      ["濕面分列假設壓降（僅供比較）","Pa",r.pressureAir.endCheck.comparisonDrop]
    ]:[]),
    ["進口收縮係數 Kc","",r.pressureAir.kc],["出口擴張係數 Ke","",r.pressureAir.ke],
    ["進口收縮 ΔPi","Pa",r.pressureAir.entryLoss],["摩擦項 ΔPf","Pa",r.pressureAir.coreLoss],
    ["加速壓降 ΔPa","Pa",r.pressureAir.accelLoss],["出口回復 ΔPe","Pa",r.pressureAir.exitLoss],
    ["氣側熱傳依據","",r.pressureAir.sources.heat],
    ["出口相態","",r.phase],
    ["出口過熱度","K",r.phase==="過熱蒸氣"?r.margin:null],
    ["出口過冷度","K",r.phase==="液態"?r.margin:null],
    ["出口乾度","",r.phase==="兩相"?r.quality:null],
    ["冷媒出口壓力","kPa",r.pout/1000],["冷媒出口溫度","°C",r.tout],
    ["冷媒出口比焓","kJ/kg",r.h/1000],
    ["熱平衡誤差","%",r.summary.errorPct],
    ["模式","",s.mode==="evap"?"蒸發器":"冷凝器"],
    ["流路模型","",r.tubeStates?"實體接管":"代表迴路"],
    ["冷媒種類","",s.fluid],["冷媒質量流率","kg/s",r.mass??s.mass],
    ["冷媒進口壓力","kPa",r.pin/1000],["冷媒進口溫度","°C",r.tin],
    ["冷媒進口比焓","kJ/kg",r.hin/1000],["空氣進口風量","m³/h",s.flow],
    ["進口乾球溫度","°C",s.air],["進口相對濕度","%",s.rh],
    ["空氣進口壓力","kPa",s.atm],["迎風面積","m²",g.face],["盤管面速","m/s",g.velocity],
    ["管排數","排",s.rows],["每排管數","支",s.across],["迴路數","路",s.paths],
    ["段距","mm",s.pt],["列距","mm",s.pl],["單管有效長","mm",s.length],
    ["管外徑","mm",s.od],["管內徑","mm",s.id],["管導熱係數","W/(m·K)",s.kt],
    ["管內表面","",s.rifled?"內螺紋":"光滑"],["鰭片形狀","",r.pressureAir.sources.fin.name],
    ["鰭片節距","mm",s.fp],["鰭片厚度","mm",s.th],["鰭片導熱係數","W/(m·K)",s.kf],
    ["每管基礎分段","段",r.cuts??r.trace.perTube],
    ...r.models.map((model,i)=>[["空氣側熱傳模型","空氣側壓降模型","冷媒側熱傳模型","冷媒側壓降模型"][i],"",model])
  ];
}

export function compareRows(rows,base){
  const before=new Map(base?.map(([name,,value])=>[name,value]));
  const differentFluid=before.get("冷媒種類")!==rows.find(row=>row[0]==="冷媒種類")?.[2];
  return rows.map(([name,unit,value])=>{
    const ref=before.get(name);
    const comparable=Number.isFinite(value)&&Number.isFinite(ref)&&
      !(name.endsWith("比焓")&&differentFluid);
    return [name,unit,value,ref,comparable?value-ref:null];
  });
}

export function caseCsv(rows,base,r){
  const lines=[];
  const write=(...fields)=>lines.push(fields.map(v=>{
    if(v==null) return "";
    if(typeof v==="number") return String(v);
    const text=String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""');
    return '"'+text+'"';
  }).join(","));
  write("項目","單位","本次",...(base?["基準","差值（本次減基準）"]:[]));
  for(const row of compareRows(rows,base)) write(...row.slice(0,base?5:3));
  for(const warning of r.warnings) write("模型提示","",warning);
  write();
  // Uniform trace covers one representative circuit, with delta scaled
  // to all parallel paths. In network mode delta is local to the tube.
  write(r.tubeStates?"實體管號":"代表迴路管號","基礎段","實算序號","相態","段長 mm","入口壓力 Pa",
    "入口焓 J/kg","出口焓 J/kg","冷媒溫度 °C","分段出風 °C","管內熱傳係數 W/(m²·K)",
    "直管壓降 Pa","回彎壓降 Pa","加速壓降 Pa",r.tubeStates?"本管空氣吸熱 W":"全迴路空氣吸熱 W");
  function segments(records,tube){
    for(const m of records) write(tube??m.tube,m.cut,m.index,m.phase,m.length,m.pIn,m.h,m.next,m.temp,
      m.segment.air,m.htc,m.straight,m.bendDrop,m.momentum,m.delta);
  }
  if(r.tubeStates){
    for(const t of r.tubeStates) segments(t.detail.trace.records,t.tubeId);
  }else segments(r.trace.records);
  return "\ufeff"+lines.join("\r\n")+"\r\n";
}
