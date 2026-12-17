// Trace71.for BALFL1 (196–212), FRACT2 (45–97). Single merge, SI pressure drops.
// For COND the original RN are negative; their ratios are unchanged here.
function initial(x,loss){
  const resistance=loss.map((p,i)=>p/x[i]**1.75);
  const weights=resistance.map(r=>{
    const ratio=resistance[0]/r;
    return Math.abs(ratio-1)<1e-7?1:ratio**.571;
  });
  const sum=weights.reduce((a,b)=>a+b,0);
  return weights.map(v=>v/sum);
}

// Trace71.for BALFL6 (715–737): eliminate the bidiagonal pressure equations
// analytically. Each linearized path loss equals the same unknown lambda.
// sum(x + beta) = 1, beta[i] = (lambda - dp[i]) / slope[i].
export function balanceStep(x,loss,tail,pass,previous,exitPressures){
  if(!loss.every(p=>p>0&&Number.isFinite(p)) || !x.every(v=>v>0&&Number.isFinite(v)))
    throw new RangeError("支路壓降與質量分率須為正值。");
  const dp=exitPressures??loss.map(p=>p+tail);
  const state={x,dp};
  if(pass<=4) return {state,next:initial(x,loss),method:"BALFL1"};
  const slopes=x.map((v,i)=>(dp[i]-previous.dp[i])/(v-previous.x[i]));
  // Equal/symmetric paths can give 0/0. Reinitialize rather than divide by zero.
  const fallback=()=>({state,next:initial(x,loss),method:"BALFL1 重估"});
  if(slopes.some(v=>!Number.isFinite(v)||v===0)) return fallback();
  const inv=slopes.map(v=>1/v);
  const denom=inv.reduce((a,b)=>a+b,0);
  if(Math.abs(denom)<=1e-12*inv.reduce((a,b)=>a+Math.abs(b),0)) return fallback();
  const defect=1-x.reduce((a,b)=>a+b,0);
  const lambda=(defect+inv.reduce((sum,v,i)=>sum+v*dp[i],0))/denom;
  const beta=slopes.map((v,i)=>(lambda-dp[i])/v);
  const peak=Math.max(...beta.map((v,i)=>Math.abs(v/x[i])));
  const scale=peak>.03?.03/peak:1;
  const weight=pass>10?.9:1;
  const next=x.map((v,i)=>v+beta[i]*scale*weight);
  if(!next.every(v=>v>0&&Number.isFinite(v))||
    Math.abs(next.reduce((a,b)=>a+b,0)-1)>.001) return fallback();
  return {state,next,method:"BALFL6",slopes,lambda,beta,scale,weight};
}
