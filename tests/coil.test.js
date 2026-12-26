import {refrigerant} from "../assets/coil-properties.js";
import {colburn,shah,cdFin,rifledLoss,bendFactor} from "../assets/coil-correlations.js";
import init from "../assets/coolprop/coolprop.js";
import {defaults,solve,tube,msh,fluids} from "../assets/coil-model.js";

export async function run(){
  const cp=await init();
  let count=0;
  function assert(ok,label){
    if(!ok) throw Error(label);
    count++;
  }
  for(const id of ["R32","R134a"]){
    const prop=refrigerant(cp,id);
    for(const k of ["H","S"]){
      assert(prop(k,"T",233.15,"Q",0)===0,id+" ASH");
      const value=prop(k,"P",1e6,"T",330);
      assert(Math.abs(prop("T","P",1e6,k,value)-330)<1e-5,id+" flash");
    }
  }
  const base={...defaults,mode:"dew",fluid:"R134a"};
  const custom=solve(cp,{...base,airHeat:"power",jC:.009,jM:0,airDrop:"power",fC:.04,fM:0,refDrop:"homogeneous",refHeat:"traviss"});
  assert(custom.g.j===.009 && custom.g.f===.04,"自訂空氣因子");
  const mid=custom.trace.records.find(m=>m.avg>.1 && m.avg<.95);
  assert(mid.traviss>0 && mid.htc===mid.traviss,"Traviss 兩相光管");
  assert(mid.mixRe>0 && mid.f===.316*mid.mixRe**(-.25),"均相直管摩擦");
  function check(s,steps){
    const r=solve(cp,s,steps);
    assert(Math.abs(r.energy-s.mass*(r.hin-r.h))<1e-5,"管內能量");
    assert(Math.abs(r.energy-r.dry*(r.ho-r.hAir))<1e-5,"空氣能量");
    assert(Math.abs(r.cond-r.dry*(r.w-r.wo))<1e-9,"水分守恆");
    assert(r.g.eta>0 && r.g.eta<=1 && r.ua<r.g.ha*r.g.outer,"熱阻");
    assert(r.dp>0 && r.pout>0 && r.g.dpAir>0,"壓降");
    assert(r.residual<.001 && r.speedIn>0 && r.speedOut>0,"熱平衡與流速");
    assert(Math.abs(r.fractions.reduce((a,b)=>a+b,0)-1)<1e-8,"流路長度比例");
    assert(Math.abs(r.segments.reduce((a,b)=>a+b.drop,0)-r.dp)<1e-6,"分段壓降");
    assert(Math.abs(r.segments.reduce((a,b)=>a+b.heat,0)-Math.abs(r.energy))<1e-5,"分段熱量");
    const {records,zoneStats}=r.trace;
    assert(Math.abs(records.reduce((sum,m)=>sum+m.weight,0)-1)<1e-10,"實算長度權重守恆");
    assert(records.every(m=>!m.boundary||m.part<=1/256),"邊界細分上限");
    assert(records.every(m=>!m.wet||Math.abs(m.wetError)<1e-7),"濕面殘差");
    assert(records.every((m,i)=>Math.abs(m.pIn-m.segment.drop-(records[i+1]?.pIn??r.pout))<1e-5),"逐段壓力連續");
    assert(records.length===r.trace.steps && records.every((m,i)=>m.segment===r.segments[i] && m.next===(records[i+1]?.h??r.h)),"逐段焓連續");
    assert(Math.abs(records.reduce((sum,m)=>sum+m.delta,0)-r.energy)<1e-8 && r.summary.qKW===Math.abs(r.energy)/1000,"推導與報告熱量同源");
    assert(Math.abs(zoneStats.reduce((sum,m)=>sum+m.ua,0)-r.ua)<1e-8,"相區熱導");
    assert(records.every(m=>m.segment.drop===m.straight+m.bendDrop+m.momentum || Math.abs(m.segment.drop-m.straight-m.bendDrop-m.momentum)<1e-8),"推導壓降");
    return r;
  }
  assert(tube(1999,5).nu===4.364 && tube(2000,5).nu!==4.364,"層流");
  assert(Math.abs(tube(10000,1).f-.0316)<1e-10,"Blasius Darcy");
  assert(msh(0,2,10)===2 && msh(1,2,10)===10 && Math.abs(msh(.5,2,10)-(10*Math.cbrt(.5)+1.25))<1e-10,"MSH");
  assert(Math.abs(shah(0,.5,100,45,60)-45)<1e-9 && Math.abs(shah(1,.5,100,45,60)-60)<1e-9,"Shah 端點");
  assert(cdFin(350,.5)>=1.3 && rifledLoss(8,true)>rifledLoss(8,false),"內螺紋管修正");
  assert(bendFactor(.999,1e5,25,3)>0 && tube(5000,1,true).nu===1.9*tube(5000,1).nu,"回彎與單相強化");
  // Slit, adaptive wave (580–1656), then unmodified Wang (2002) Eq. 35.
  for(const [kind,re,expected] of [["slit",1280,.0224964732181],["wave",1280,.0164529969777922],["wave",2400,.0109546753297507]]){
    assert(Math.abs(colburn(kind,2,re,8.33,8.5586,25.4,15.875,1.1545,.1143,1.55)-expected)<1e-11,kind+" j");
  }
  const ref=check(base);
  for(const ncuts of [1,2,4,8,16]){
    const {trace}=check({...base,ncuts});
    assert(trace.steps===trace.baseSteps+trace.refinements && trace.baseSteps===16*ncuts && trace.cutLength===base.length/ncuts,"每管切段與長度");
    assert(trace.records.every(m=>m.tube===Math.floor(m.start*16+1e-9)+1 && m.cut===Math.floor(m.start*trace.baseSteps+1e-9)%ncuts+1),"管段定位");
    assert(trace.records.filter(m=>m.bendDrop>0).length===15 &&
      trace.records.every(m=>!m.bendDrop||m.cut===ncuts),"切段不增加回彎");
  }
  for(const styleFin of ["slit","wave","louver"]){
    const sample=check({...base,styleFin});
    assert(sample.g.j>0 && sample.g.j!==ref.g.j,styleFin);
  }
  assert(check({...base,rifled:true}).hi>ref.hi,"內螺紋熱傳強化");
  const evaporator={...base,fluid:"R410A",mode:"evap",air:27,rh:50,sat:7,xin:.2,mass:.06,paths:8};
  const dx=check(evaporator);
  assert(dx.acceleration>0 && Math.abs(dx.dp-dx.friction-dx.local-dx.acceleration)<1e-6,"蒸發動量");
  assert(dx.energy<0 && dx.shr>0 && dx.shr<1 && dx.margin>0 && dx.phase==="過熱蒸氣","蒸發器出口");
  assert(Math.abs(dx.energy/check(evaporator,256).energy-1)<.02,"蒸發分段收斂");
  assert(ref.margin>0,"出口次冷度");
  assert(ref.phase==="液態" && ref.energy>7000 && ref.energy<8000,"過冷");
  assert(Math.abs(ref.g.face-.36576)<1e-8 && ref.g.count===64,"迎風幾何");
  assert(dx.cond>0 && dx.airOut<evaporator.air && dx.tout>dx.tin,"濕冷卻");
  for(const [s,r] of [[evaporator,dx],[base,ref]]){
    const finer=check(s,256);
    assert(Math.abs(finer.energy/r.energy-1)<.01 && Math.abs(finer.dp/r.dp-1)<.02,"網格收斂");
  }
  const hot=check({...base,rh:0});
  assert(hot.cond===0 && hot.local>0 && hot.airOut>base.air,"乾加熱");
  const part=check({...base,sh:0,mass:.075});
  assert(part.quality>0 && part.quality<1,"飽和入口與部分冷凝");
  const pt=check({...base,mode:"pt",pressure:ref.pin/1000,temp:ref.tin});
  assert(Math.abs(pt.energy-ref.energy)<.01,"兩種入口狀態一致");
  for(const fluid of fluids){
    if(fluid==="R134a") continue;
    const extra=["R600","R245fa"].includes(fluid)?{paths:8}:fluid==="R718"?{sat:105,mass:.009,paths:16}:
      ["R23","R744"].includes(fluid)?{sat:15,air:6}:{};
    const r=check({...base,fluid,...extra});
    assert(r.energy>0 && Number.isFinite(r.tout),fluid);
    if(fluid==="R410A" || fluid==="R407C"){
      assert(r.bubble<r.ts && r.glide>0 && r.profile.some(t=>t>r.bubble && t<r.ts),"混合冷媒溫度滑移");
      const p=check({...base,fluid,mode:"pt",pressure:r.pin/1000,temp:r.tin});
      assert(Math.abs(p.energy-r.energy)<.1,"混合冷媒入口模式");
    }
  }
  const r245=check({...base,fluid:"R245fa"});
  assert(Math.abs(r245.local-6156.418)<1 && r245.dp<.15*r245.pin,"R245fa 四迴路 EVAP-COND 回彎壓降");
  assert(r245.trace.records.filter(m=>m.bendDrop>0).length===15,"每路 16 支直管含 15 個回彎");
  for(const change of [{ncuts:0},{ncuts:1.5},{ncuts:100},{ncuts:99,paths:1},{fluid:"R245fa",mass:.08},{...evaporator,xin:1},{...evaporator,sat:-5},{paths:3},{rows:1.2},{id:10},{flow:0},{mass:NaN},{rh:101},
      {fp:.1},{sat:31},{mode:"pt",temp:7},{fluid:"Water",mode:"pt"},{fluid:"unknown"},{fluid:"R744"},{fluid:"R407C",air:43},{air:Infinity},{paths:1,mass:1}]){
    let rejected=false;
    try{solve(cp,{...base,...change})}catch(e){rejected=e instanceof RangeError}
    assert(rejected,JSON.stringify(change));
  }
  return count;
}
