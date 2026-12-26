// Keep missing cells empty while editing. Number("") would turn them into zeros.
export function profileLines(text){
  return text.split(/\r?\n/).filter(l=>l.trim()).map(line=>
    line.trim().split(/[,，]/.test(line)?/[,，]/:/\s+/).map(s=>s.trim()));
}

function invalid(message,row=0,column=0){
  throw Object.assign(new RangeError(message),{row,column});
}

// Raw HX/*.dat coordinates in mm. ridhx1.for 123–150 trims both walls,
// then extends the nearest measured velocity to each effective wall.
export function airDistribution({airProfile,across,rows,pt}){
  if(!airProfile?.trim()) return null;
  const data=profileLines(airProfile);
  if(data.length<2||data.length>17) invalid("請在外框尺寸下方填入 1～16 個測點。",1);
  const lines=data.map((pair,i)=>{
    if(pair.length!==2) invalid(i?"測點 "+i+" 請填位置與風速。":"首行請填外框高與首管中心距。",i);
    return pair.map((cell,j)=>{
      if(!cell||!Number.isFinite(Number(cell)))
        invalid("請填寫"+(i?"測點 "+i+" 的"+(j?"風速":"位置"):j?"首管中心距 d":"外框高 H")+"。",i,j);
      return Number(cell);
    });
  });
  const [[height,start],...samples]=lines,H=height-6,b=start-3;
  const shift=b>pt/2?-pt/2:pt/2;
  if(b<=0) invalid("首管中心距 d 須大於上框厚度 3 mm。",0,1);
  const minHeight=start+(across-1)*pt+(rows>1?Math.max(0,shift):0)+3;
  if(!(pt>0 && height>minHeight))
    invalid("依目前管陣與首管位置，外框高 H 須大於 "+Number(minHeight.toFixed(6))+" mm。");
  const points=[];
  for(const [x,v] of samples){
    const i=points.length+1;
    if(x<0||x>height) invalid("測點 "+i+" 的位置須在 0～"+height+" mm 之間。",i);
    if(v<0) invalid("測點 "+i+" 的風速不得為負。",i,1);
    const u=Math.min(H,Math.max(.1,x-3));
    if(points.length && u<=points.at(-1)[0])
      invalid("測點 "+i+" 須在前一點下方，扣除上、下邊框後位置不可重複。",i);
    points.push([u,v]);
  }
  points.unshift([0,points[0][1]]);
  if(points.at(-1)[0]<H) points.push([H,points.at(-1)[1]]);
  // Trace71.for DISTR4. Common width and flow normalization cancel in AMR.
  function integral(a,b){
    let sum=0;
    for(let k=1;k<points.length;k++){
      const [x,v]=points[k-1],[y,w]=points[k];
      const lo=Math.max(a,x),hi=Math.min(b,y);
      if(hi>lo) sum+=(hi-lo)*(v+(w-v)*((hi+lo)/2-x)/(y-x));
    }
    return sum;
  }
  const total=integral(0,H);
  if(!(total>0)) invalid("至少一個測點的風速須大於 0 m/s。",1,1);
  const cells=[];
  for(let row=0;row<rows;row++){
    const offset=b+row%2*shift;
    for(let j=0;j<across;j++){
      const lo=j?offset+(j-.5)*pt:0,hi=j===across-1?H:offset+(j+.5)*pt;
      const feeds=[];
      if(!row) feeds.push([0,integral(lo,hi)/total]);
      else{
        // Conservative GET: clip both boundary cells to the actual face.
        for(let k=Math.max(0,j-1);k<=Math.min(across-1,j+1);k++){
          const index=(row-1)*across+k,prev=cells[index];
          const overlap=Math.min(prev.hi,hi)-Math.max(prev.lo,lo);
          if(overlap>1e-9) feeds.push([index+1,prev.amr*overlap/(prev.hi-prev.lo)]);
        }
      }
      const amr=feeds.reduce((v,[,m])=>v+m,0);
      if(!(amr>0 && Number.isFinite(amr))) invalid("第 "+(row*across+j+1)+" 管分不到風量，請檢查該區風速。",1,1);
      cells.push({lo,hi,feeds,amr,ratio:amr*H/(hi-lo)});
    }
  }
  return {H,points,cells,shift,height,start,samples,meanSpeed:total/H};
}
