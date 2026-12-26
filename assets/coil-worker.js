import {solveTarget} from "./coil-target.js?v=18";
import init from "./coolprop/coolprop.js";
import {solve,solveNetwork} from "./coil-model.js?v=34";
let cp;
onmessage=async ({data})=>{
  try {
    if(!cp){
      cp=await init();
      postMessage({ready:true});
    }
    const progress=value=>postMessage({progress:value});
    const result=!data.links?solve(cp,data):data.target!=null?
      solveTarget(cp,data,progress):solveNetwork(cp,data,data.links,progress);
    postMessage({result});
  } catch(error) {
    postMessage({error:error instanceof RangeError ? error.message : "物性計算失敗，請確認輸入及 CoolProp 模組載入狀態。"});
  }
};
