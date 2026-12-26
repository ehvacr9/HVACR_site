import {optimizeRoutes} from "./coil-routing.js?v=2";
import {solveTarget} from "./coil-target.js?v=11";
import init from "./coolprop/coolprop.js";
import {withCoilStates} from "./coil-properties.js?v=4";
import {solve,solveNetwork,solveNetworkTrial} from "./coil-model.js?v=27";
let cp;
onmessage=async ({data})=>{
  try {
    if(!cp){
      cp=await init();
      postMessage({ready:true});
    }
    const progress=value=>postMessage({progress:value});
    if(data.optimize){
      postMessage({optimization:optimizeRoutes(cp,data,data.existing,progress)});
      return;
    }
    // Live circuit view needs only the converged branch fractions.
    // Omit segment outlet flashes and avoid copying the trace to the UI.
    if(data.preview){
      const result=data.target!=null?solveTarget(cp,data):
        withCoilStates(cp,engine=>solveNetworkTrial(engine,data,data.links));
      postMessage({shares:result.shares});
      return;
    }
    const result=!data.links?solve(cp,data):data.target!=null?
      solveTarget(cp,data,progress):solveNetwork(cp,data,data.links,progress);
    postMessage({result});
  } catch(error) {
    postMessage({error:error instanceof RangeError ? error.message : "物性計算失敗，請確認輸入及 CoolProp 模組載入狀態。"});
  }
};
