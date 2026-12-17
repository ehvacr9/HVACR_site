import {solveTarget} from "./coil-target.js?v=8";
import init from "./coolprop/coolprop.js";
import {solve,solveNetwork} from "./coil-model.js?v=23";
let cp;
onmessage=async ({data})=>{
  try {
    cp ??= await init();
    postMessage({result:data.links&&data.target!=null?solveTarget(cp,data,progress=>postMessage({progress})):data.links?solveNetwork(cp,data,data.links):solve(cp,data)});
  } catch(error) {
    postMessage({error:error instanceof RangeError ? error.message : "物性計算失敗，請確認輸入及 CoolProp 模組載入狀態。"});
  }
};
