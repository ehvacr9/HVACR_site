// Render the solver's expression notation without evaluating it.
const symbols={
  teeRatio:"r",teeArea:"a",teeBranch:"ṁ_b",teeMass:"ṁ_c",teeDiameter:"D_b",teeTrunk:"D_c",
  teeFactor:"A′",teeC:"C",teeTau:"τ",teeK:"K",teeHead:"q_c",teeLocal:"ΔP_K",
  teeVelocity:"u_c",teeOther:"q_j",teeRecovery:"R",teeDP:"ΔP_j",teeFriction:"ΔP_f",
  headerD:"D_h",headerL:"L_s",headerA:"A_h",headerV:"u_h",headerX:"x",headerDP:"ΔP_s",
  feedH:"h_c",feedX:"x_c",rawX:"x_b,*",takeX:"x_b",runX:"x_r",runMass:"ṁ_run",
  takeH:"h_b",runH:"h_run",inletX:"x_in,i",
  inletDP:"ΔP_in",outletDP:"ΔP_out",coilDP:"ΔP_coil",pathDP:"ΔP_path",
  tapP:"P_end,i",exitP:"P_*,i",mixedP:"P_m",pathError:"ε_P,i",firstDP:"ΔP_1",
  oldShare:"w_i",newShare:"w_i′",relaxation:"α",pathWeight:"a_i",weightSum:"a_sum",pathMass:"ṁ_i",
  surfaceWater:"ṁ_s",mixedWater:"ṁ_mix",
  Lp:"L_p",Pd:"P_d",Xf:"X_f",Fs:"F_s",
  waterFlow:"ṁ_w",waterMu:"μ_w",gamma:"Γ",filmRe:"Re_film",width:"W",
  wetRatio:"ε",wetShare:"β",wetBlend:"β_s",wetLimit:"ΔT_b",wetX:"ξ",wetJ:"j_w",wetF:"f_w",
  dryF:"f_d",wetH:"h_a,w",haWet:"h_a,s",meanHa:"h_a,m",meanJ:"j_m",raWet:"R_a,w",
  airWeight:"w_i",stripDrop:"ΔP_r,i",weightedDrop:"wΔP_r,i",stripHeight:"Δy_i",profileH:"H",
  stripSpeed:"V_fr,i",filmSpeed:"V_m,i",filmVol:"v_m,i",inVol:"v_in",tubeOuter:"A_o,i",
  minArea:"A_c",sigmaAir:"σ",fluxF:"G_c",reF:"Re_Dc",dhF:"D_h,c",
  blendZ:"ξ",blendW:"w",jLow:"j_L",jHigh:"j_H",fLow:"f_38",fHigh:"f_43",
  bandL:"Re_L",bandH:"Re_H",responseL:"Y_L",responseH:"Y_H",slopeL:"d_L",slopeH:"d_H",secant:"s_Y",
  fs:"F_s",pd:"P_d",xf:"X_f",
  tubeArea:"A_t",areaRatio:"A_r",rho1:"ρ_1",rho2:"ρ_2",rhoM:"ρ_m",kc:"K_c",ke:"K_e",
  fBack:"f_inv",inletExtra:"δP_c",outletExtra:"δP_e",endExtra:"δP_K",comparisonDrop:"ΔP_alt",
  entryLoss:"ΔP_i",accelLoss:"ΔP_a",coreLoss:"ΔP_f",exitLoss:"ΔP_e",
  waterL:"h_f,w",waterV:"h_g,w",waterHfg:"h_fg,w",
  turns:"N_b",height:"H_h",ac:"A_c,h",tout:"T_out",hinL:"h_f,in",hinV:"h_g,in",
  speedIn:"u_in",speedOut:"u_out",velocity:"V_fr",flow:"V̇_a",vol:"v_a",mass:"ṁ_r",refVolume:"V̇_r",refDensity:"ρ_r,in",dry:"ṁ_da",
  flux:"G_j",heatFlux:"q″",ratio:"r_eq",capacityRatio:"C_r",zDry:"z_f",zWet:"z_w",surfaceEfficiency:"η_o",
  dpAir:"ΔP",dx:"Δx",base:"h_LO",q:"x_b",X:"X_tt",pool:"h_SA",smooth:"h_s",factor:"E",
  boiling:"h_b",vap:"h_g",shah:"h_Shah",hlFilm:"h_f",contact:"h_c",conductance:"UA_ref",
  bypass:"BF",trial:"T_s,0",wet:"F_w",area:"A_eff,w",wetBypass:"BF_w",hSat:"h_sat",
  heat:"Q̇_ref",moisture:"ṁ_cond,ref",next:"h_out,seg",correction:"φ_f",K:"L/D",
  straight:"ΔP_f",momentum:"ΔP_acc",multiplier:"Λ",bendDrop:"ΔP_b",segmentDrop:"ΔP_seg",
  ua:"UA",wo:"ω_out",ho:"h_a,out",sensible:"Q̇_s",latent:"Q̇_l",errorPct:"ε_bal",
  atm:"P_atm",cpMass:"c_p",densityGap:"Δρ",fpi:"FPI",w:"ω",wTrial:"ω_s,0",wSat:"ω_sat",
  cond:"ṁ_cond",hDryIn:"h_a,in*",total:"L_tot",id:"D_i,mm",friction:"ΔP_f",acceleration:"ΔP_acc",
  local:"ΔP_b",bendRatio:"2R/D",bendF:"ψ_b",endF:"f_end",endRho:"ρ_end",
  endCorrection:"φ_end",residual:"ε_T",gap:"s",n:"N_r",
  rows:"N_r",across:"N_t",paths:"N_c",count:"N_total",tubes:"N_series",
  d:"D_o",i:"D_i",a:"P_t",b:"P_l",p:"F_p",t:"δ_f",l:"L",dc:"D_c",dh:"D_h",
  face:"A_fr",open:"A_j",fins:"A_f",outer:"A_o",inner:"A_i",apo:"A_po",apm:"A_pm",
  effective:"A_eff",diagonal:"P_diag",rho:"ρ",rhoIn:"ρ_in",rhoOut:"ρ_out",mu:"μ",
  cp:"c_p",ca:"c_a",kf:"k_f",kt:"k_t",eta:"η_f",re:"Re",pr:"Pr",ha:"h_a",htc:"h_i",
  reL:"Re_l",reV:"Re_v",prL:"Pr_l",rhoL:"ρ_l",rhoV:"ρ_v",kL:"k_l",muL:"μ_l",muV:"μ_v",
  fL:"f_l",fV:"f_v",pin:"P_in",pout:"P_out",tin:"T_in",hin:"h_in",hl:"h_l",hv:"h_v",
  xin:"x_in",xe:"x_e",avg:"x_avg",pressure:"P",critical:"P_crit",reduced:"P_r",
  part:"β",weight:"ω",baseSteps:"N_base",steps:"N_seg",perTube:"N_sub",nu:"Nu",bo:"Bo",ntu:"NTU",eff:"ε",shr:"SHF",
  dewError:"ε_dp",dew:"T_dp",hDew:"h_dp",hAir:"h_a,in",hSolved:"h_a,out",air:"T_a,in",airOut:"T_a,out",cmin:"C_min",
  surface:"T_s",temp:"T_r",ra:"R_a",ri:"R_i",wall:"R_wall",dp:"ΔP",delta:"ΔQ",
  airDuty:"Q_a",refDuty:"Q_r",energy:"Q",qKW:"Q_kW",sigma:"σ",db:"D_b",
  vIn:"v_in",vOut:"v_out",Fp:"F_p",Pt:"P_t",Pl:"P_l",Dc:"D_c",Dh:"D_h",Nr:"N_r"
};
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const op=s=>`<mo>${esc(s)}</mo>`;
const group=s=>`<mrow>${s}</mrow>`;
const fence=(a,s,b)=>group(op(a)+s+op(b));
function variable(name){
  const [base,sub]=(symbols[name]||name.replace(/^([BE])(\d+)$/,"$1_$2")).split("_");
  if(name==="K") return group(variable("L")+op("/")+variable("i"));
  if(name==="tanTheta") return group("<mi>tan</mi><mi>θ</mi>");
  if(name==="bendRatio") return fence("(","<mn>2</mn><mi>R</mi>"+op("/")+variable("i"),")");
  const mi=`<mi>${esc(base)}</mi>`;
  return sub?`<msub>${mi}<mtext>${esc(sub)}</mtext></msub>`:mi;
}
function numeric(v,precision=7){
  if(!Number.isFinite(v)) return "<mtext>—</mtext>";
  const [mantissa,power]=String(+Math.abs(v).toPrecision(precision)).split("e");
  const result=`<mn>${mantissa}</mn>`+(power?`<mo>×</mo><msup><mn>10</mn><mn>${Number(power)}</mn></msup>`:"");
  return v<0?fence("(",op("−")+result,")"):group(result);
}
export function math(expression,bindings,wrap=false){
  const parts=[];
  const tokens=expression.replaceAll("-","−").replaceAll("⁻¹²","^(−12)").replaceAll("²","^2").replaceAll("³","^3").replaceAll("⁸","^8")
    .match(/\d+(?:\.\d+)?|[a-zA-ZΔ]+[0-9]*ᵢ?|\S/gu)||[];
  let pos=0;
  function atom(unfenced=false){
    const token=tokens[pos++];
    if(token==="("||token==="["||token==="|"){
      const end=token==="("?")":token==="["?"]":"|";
      const body=sequence(end);
      return unfenced && token!=="|"?group(body):fence(token,body,end);
    }
    if(token==="√") return `<msqrt>${atom(true)}</msqrt>`;
    if(token==="Σ") return group(op("∑")+atom());
    if(token==="−") return group(op(token)+atom());
    if(/^\d/.test(token)) return `<mn>${token}</mn>`;
    if(token.endsWith("ᵢ")) return `<msub>${variable(token.slice(0,-1))}<mi>i</mi></msub>`;
    if(tokens[pos]==="(") return group(variable(token)+atom());
    if(bindings && tokens[pos]!=="=" && Object.hasOwn(bindings,token)){
      // Sub-Pa balancing residuals can disappear when absolute pressures
      // on the order of MPa are printed at normal report precision.
      return numeric(bindings[token],["tapP","exitP","mixedP"].includes(token)?15:7);
    }
    return variable(token);
  }
  function power(denominator=false){
    // Fraction bars and radicals already group their contents. Keep a
    // powered base fenced, e.g. (1 − x)⁰·⁸.
    let skip=false;
    if(tokens[pos]==="(" || tokens[pos]==="["){
      let depth=0;
      for(let j=pos;j<tokens.length;j++){
        if(["(","["].includes(tokens[j])) depth++;
        if([")","]"].includes(tokens[j]) && --depth===0){
          skip=tokens[j+1]==="/" || (denominator && tokens[j+1]!=="^");
          break;
        }
      }
    }
    const base=atom(skip);
    if(tokens[pos]!=="^") return base;
    pos++;
    return `<msup>${base}${atom(true)}</msup>`;
  }
  function sequence(end){
    let body="";
    while(pos<tokens.length && tokens[pos]!==end){
      // Only split between complete terms, never inside a fraction or radical.
      if(wrap && !end && body && ["+","−","×"].includes(tokens[pos])){
        parts.push(body);
        body="";
      }
      if(["+","−","×",",","="].includes(tokens[pos])){body+=op(tokens[pos++]);continue;}
      let term=power();
      while(tokens[pos]==="/"){
        pos++;
        term=`<mfrac>${term}${power(true)}</mfrac>`;
      }
      body+=term;
    }
    if(end) pos++;
    return body;
  }
  const body=/[\u3400-\u9fff]/.test(expression)?`<mtext>${esc(expression)}</mtext>`:sequence();
  return [...parts,body].map(part=>`<math xmlns="http://www.w3.org/1998/Math/MathML" display="block">${group(part)}</math>`).join("");
}
