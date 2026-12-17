// Raw HX/*.dat coordinates in mm. ridhx1.for 123–150 trims both walls,
// then extends the nearest measured velocity to each effective wall.
export function airDistribution({airProfile,across,rows,pt}){
  if(!airProfile?.trim()) return null;
  const lines=airProfile.trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>l.trim().split(/[\s,，]+/).map(Number));
  if(lines.length<2||lines.length>17||lines.some(p=>p.length!==2||!p.every(Number.isFinite)))
    throw new RangeError("風場首行填高度與首管中心距，後續 1–16 行各填位置與風速。");
  const [[height,start],...samples]=lines,H=height-6,b=start-3;
  const shift=b>pt/2?-pt/2:pt/2;
  if(!(pt>0 && b>0 && b+(across-1)*pt+(rows>1?Math.max(0,shift):0)<H))
    throw new RangeError("風場有效高度無法容納目前管陣，請檢查高度、首管中心距及段距。");
  const points=[];
  for(const [x,v] of samples){
    if(x<0||x>height||v<0) throw new RangeError("測點須在框內，風速不得為負。");
    const u=Math.min(H,Math.max(.1,x-3));
    if(points.length && u<=points.at(-1)[0]) throw new RangeError("扣除邊框後，測點位置須依序遞增。");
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
      if(!(amr>0 && Number.isFinite(amr))) throw new RangeError("每支管都須有正進風量。");
      cells.push({lo,hi,feeds,amr,ratio:amr*H/(hi-lo)});
    }
  }
  return {H,points,cells,shift};
}
