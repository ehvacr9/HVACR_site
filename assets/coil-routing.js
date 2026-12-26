// Fixed layouts. Tube IDs increase downward, then in the air-flow direction.
// The outlet header has no tube ID. Use every tube in the parallel paths.
export function presetRoutes(s,kind){
  const {rows,across,paths}=s,total=rows*across;
  if(![rows,across,paths].every(Number.isInteger)||rows<1||rows>6||across<2||across>100||
      paths<2||paths>total)
    throw new RangeError("實體接管須至少 2 路，迴路數不得超過總管數。");
  if(!["row","depth","rowReverse","depthReverse"].includes(kind))
    throw new RangeError("請選擇接管配置。");
  const depth=kind.startsWith("depth"),reverse=kind.endsWith("Reverse");
  const ids=[];
  for(let u=0;u<(depth?across:rows);u++){
    const size=depth?rows:across;
    for(let j=0;j<size;j++){
      const v=u%2?size-1-j:j;
      const row=depth?v:u,slot=depth?u:v;
      ids.push((reverse?rows-1-row:row)*across+slot+1);
    }
  }
  if(rows===1&&reverse) ids.reverse();
  // Assign any remainder to the first paths, never to a hidden common tube.
  return Array.from({length:paths},(_,i)=>ids.splice(0,Math.ceil(ids.length/(paths-i))).join(" ")).join("\n");
}
