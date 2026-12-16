import init from "./coolprop/coolprop.js";
import {solve} from "./coil-model.js?v=9";
let cp;
onmessage=async ({data})=>{
  try {
    cp ??= await init();
    postMessage({result:solve(cp,data)});
  } catch(error) {
    postMessage({error:error instanceof RangeError ? error.message : "物性計算失敗，請確認輸入及 CoolProp 模組載入狀態。"});
  }
};