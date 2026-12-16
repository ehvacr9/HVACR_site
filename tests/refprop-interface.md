# EVAP-COND 與 REFPROP 的物性介面

核對路徑為 C:\Program Files (x86)\REFPROP。fortran/MANUAL.TXT 列出編譯組成。SETUP.FOR 與 REFPRP64.DLL 的 SETUP(-1) 均回傳 91000（9.1）。以下是這份安裝的 legacy Fortran 介面，未驗證 10 版。網站無 DLL 依賴，離線工具不參與打包或網頁載入。

## 位置與引數順序

以 Fortran 宣告為準。分隔線左側為輸入，右側為輸出。C ABI 的隱含字串長度不屬於下列 Fortran 引數。

|來源|副程式|依序引數|
|---|---|---|
|SETUP.FOR 58|SETUP|ncomp,hfiles,hfmix,hrf → ierr,herr|
|SETUP.FOR 1582|SETREF|hrf,ixflag,x0,h0,s0,t0,p0 → ierr,herr|
|FLSH_SUB.FOR 517|TPFLSH|t,p,z → D,Dl,Dv,x,y,q,e,h,s,cv,cp,w,ierr,herr|
|FLSH_SUB.FOR 1979|PHFLSH|p,h,z → t,D,Dl,Dv,x,y,q,e,s,cv,cp,w,ierr,herr|
|FLASH2.FOR 1362|PQFLSH|p,q,z,kq → t,D,Dl,Dv,x,y,e,h,s,cv,cp,w,ierr,herr|
|FLASH2.FOR 63|THFLSH|t,h,z,kr → p,D,Dl,Dv,x,y,q,e,s,cv,cp,w,ierr,herr|
|TRNSP.FOR 25|TRNPRP|t,rho,x → eta,tcx,ierr,herr|
|SAT_SUB.FOR 1048|SATP|p,x,kph → t,rhol,rhov,xliq,xvap,ierr,herr|
|SAT_SUB.FOR 43|SATT|t,x,kph → p,rhol,rhov,xliq,xvap,ierr,herr|

- SATP/SATT 的 kph=1 是給液相組成求泡點，2 是給氣相組成求露點，3 為凝固，4 為昇華。網頁前兩者映射到 Q=0、1。擬純物質分別查兩端，不能直接取另相密度。
- PQFLSH 的 kq=1 是摩爾乾度，2 為質量乾度。THFLSH 的 kr=1 選低密度根，2 選高密度根。查得宣告，未在兩個 VS 專案的有效來源中找到直接呼叫 THFLSH 的敘述。
- TPFLSH 的 q 是摩爾乾度，負值為過冷，0 至 1 為飽和及兩相，超過 1 為過熱，998、999 是特殊狀態。兩相不直接使用閃蒸回傳的 cp 或音速。網頁以焓與飽和端點判相，不直接沿用 REFPROP 碼。
- z、x、y 通常為總體、液、氣摩爾分率。主程式 MAINCD-2026-07-01.for 200–230 與 Mainev_7-01-2026.for 237–269 用 SETUP(...,'ASH')，再以 XMOLE 轉換質量配比。util.for XQMASS 使用 x=q Mv/[q Mv+(1−q)Ml]，XQMOL 使用 q=(x/Mv)/[x/Mv+(1−x)/Ml]，距端點不足 10⁻⁵ 時原碼近似直接返回。proptb1-150.for 124 使用 kq=1。網站以質量焓作能量平衡，擬純冷媒不提供真實分相組成。
- ierr=0 成功。離線測試遇非零碼即中止，包含警告。測試實際呼叫 SETUP、XMOLE、SATP、THERM、TPFLSH、TRNPRP，其他介面核對宣告及來源。

## 單位映射

M 取 g/mol。分相輸出使用該相的 M。網站 CoolProp PropsSI 已使用右欄單位，不能再乘一次倍率。

|物性|REFPROP legacy|網頁 SI|
|---|---|---|
|絕對壓力|kPa|Pa，乘 1000|
|溫度|K|K，表單 °C 加 273.15|
|密度|mol/L|kg/m³，乘 M|
|內能、比焓|J/mol|J/kg，乘 1000/M|
|熵、比熱|J/(mol K)|J/(kg K)，乘 1000/M|
|動力黏度|µPa·s|Pa·s，乘 10⁻⁶|
|熱導率|W/(m K)|W/(m K)，不變|

My_csdd.for VISCON 806–815 在 TRNsP 後將黏度乘 10⁻⁶，導熱係數乘 10⁻³ 是為配合 Fortran 的 kW 制。Bridge7a-evap.for 的 TRNPRP 接收摩爾密度。網站熱量全程 W，報表才轉 kW。

## 基準與限制

assets/coil-properties.js 將純冷媒 233.15 K 飽和液的 h、s 分別歸零。查值輸出扣除偏移，逆查輸入加回偏移。偏移依 WASM 實例、工質快取，不修改 CoolProp 全域狀態。水在該溫度低於三相點，保留 CoolProp 原基準。混合物依各成分 ASH 基準，於 300 K、100 Pa 稀氣極限以分壓近似混合熵，映射到擬純流體。這不等同於 REFPROP 混合物狀態方程。空氣焓仍採每公斤乾空氣。

## 離線重跑

在 Windows 安裝 64 位元 Python 和 Node 24 的環境下執行。

```powershell
python tests/refprop-local.py 'C:\Program Files (x86)\REFPROP' | node tests/refprop-check.mjs
```

每種工質在 1000 kPa 測泡點、露點、270 K 過冷及 330 K 過熱，另檢查網頁 PH、PS 逆查。R410A 以 R32/R125 各 50% 質量配製。每欄獨立列最大絕對差或相對差。

|工質|飽和 T K|h J/kg|s J/(kg K)|ρ %|cp %|μ %|k %|
|---|---:|---:|---:|---:|---:|---:|---:|
|R32|<10⁻⁹|0.000020|<10⁻⁷|<10⁻⁸|<10⁻⁶|7.2913|14.3259|
|R134a|<10⁻⁹|0.002386|0.000009|<10⁻⁸|0.000003|0.000841|0.01395|
|R410A|0.001314|76.720|0.20695|0.01417|0.34455|2.15034|4.32639|

測試門檻用於攔截基準與數量級錯誤，不能當成全工況誤差上限。修正前後 COND12n 換熱量均為 23.480 kW，EVAP6n 為 7.234 kW。比焓零點平移不改變同一工質的焓差。
