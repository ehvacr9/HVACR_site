import {optimizeRoutes} from "./coil-routing.js?v=8";
import {solveTarget} from "./coil-target.js?v=17";
import init from "./coolprop/coolprop.js";
import {solve,solveNetwork} from "./coil-model.js?v=33";
let cp;
onmessage=async ({data})=>{
  try {
    if(!cp){
      cp=await init();
      postMessage({ready:true});
    }
    const progress=value=>postMessage({progress:value});
    // Keep the input configuration untouched until the winning layout
    // has a complete report, including all outlet flashes and traces.
    let optimization;
    if(data.optimize){
      optimization=optimizeRoutes(cp,data,data.existing,progress);
      data.links=optimization.best.links;
      progress({final:true,name:optimization.best.name});
    }
    const result=!data.links?solve(cp,data):data.target!=null?
      solveTarget(cp,data,progress):solveNetwork(cp,data,data.links,progress);
    postMessage({result,optimization});
  } catch(error) {
    postMessage({error:error instanceof RangeError ? error.message : "物性計算失敗，請確認輸入及 CoolProp 模組載入狀態。"});
  }
};
