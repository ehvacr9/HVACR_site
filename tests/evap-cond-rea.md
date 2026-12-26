# NIST EVAP-COND 5.0｜逐管求解與網站移植指南

2026-12-18 · 來源為本機 EVAP-COND-main 快照。網站對照點是 5e2a8e9 加上工作區的迴路數、模型選單與自動回彎修改。行號自 1 起算，換版時先用副程式名重新定位。

**第一個移植目標建議選 COND12n 固定流量。** 這一例有接管、工況及隨附輸出，可先排除外層反求質量流率的影響。最重要的差距在實體接管、每管分段與空氣傳遞。只換熱傳係數，無法校正這三項造成的偏差。

## 1　分析範圍與證據

| 層級 | 方法與結果 |
|---|---|
| 封裝 | [REA 7.2.0](https://github.com/morluto/rea) 的 `inspect-artifact` 靜態檢查來源目錄和 `Graphical User Interface and Installation/EVAP-COND 5.0 Setup.zip`。封裝內辨識到 `setup.exe`、`EVAP-COND 5.0 Setup.msi`。未執行安裝程式。 |
| 目錄指紋 | REA 目錄樹 v1 SHA-256 `740002a815161352abe823cba0011dae871b8f48ffe25f6dcd753f2e72b0cf99` |
| ZIP 指紋 | SHA-256 `40e5d23617acf6728033c465c57f88462b5a1978ac3f6cf6abb58f35d7b0afc2` |
| 程式語義 | 以兩份 Intel Fortran 專案清單定位來源，逐行核對 CALL、函式運算、COMMON 旗標及跳轉條件。REA 的封裝結果不能證明二進位與來源逐行相符。 |
| 執行證據 | Node 24.22.1 執行網站模組，對照下載目錄附帶的 RES。未編譯或重新執行 NIST 原生程式。 |

以解壓後含 README.md 的目錄為根，以下簡稱 C、E。同行可能有多份副本，應按專案相對路徑讀取。

| 代號 | 相對目錄 | 專案引用 / 可讀 |
|---|---|---:|
| C | `FORTRAN COND Simulator/FORTRAN_COND_VS_PROJECT/COND5.0` | 51 / 31 |
| E | `FORTRAN EVAP Simulator/FORTRAN_EVAP_VS_Project/EVAP5.0` | 63 / 43 |

兩份 .vfproj 各有 20 個引用檔在指定的 REFPROP10 子目錄缺失。這是依專案清單重建的障礙。不要用散落的同名舊檔自動補齊。兩個專案同名但位元不同的檔案有 `supht.for`、`HTCE_THOME.FOR`。先保留各自版本。檔案清單只表示專案引用，未排除個別組態停用編譯的可能。

## 2　從輸入到輸出的追蹤路線

```mermaid
flowchart TD
  A[主程式與物性初始化] --> B[讀取尺寸、接管、風量分布與模型設定]
  B --> C{盤管}
  C -->|COND| D[CDMODE / CONDHX]
  C -->|EVAP| E[EVMODE / RUNEV 系列 / EVAPHX]
  D --> F[依接管走訪實體管與管內切段]
  E --> F
  F --> G[單相及兩相熱傳、相界、直管與回彎壓降]
  G --> H[混合出口、更新分流與空氣狀態]
  H -->|未收斂| F
  H -->|內層收斂| I{外層工況達標}
  I -->|調整未知量| C
  I -->|完成| J[OUTCD 或 OUTEV 與結果檔]
```

圖為移植用的邏輯分層，兩支主程式各有自己的分支與迭代順序。

| 追蹤點 | COND | EVAP |
|---|---|---|
| 冷媒表、組成、主入口 | MAINCD-2026-07-01.for 189、227–246，RTABLE、SETUP、XMOLE、CDMODE | Mainev_7-01-2026.for 223、264–281，RTABLE、SETUP、XMOLE、EVMODE |
| 幾何與流路 | cdmode_d.for 82、150–153，RIDHX1、TRACE8、DISTR4、UAFACT | Evmode_c1.for 91、194–196，同一組入口 |
| 模式與外層求解 | cdmode_d.for 269、303–320，CONDHX、ITER4A | Evmode_c1.for 228–301，依模式分流至 RUNEV1/2/3/4/6/7/8 或直接呼叫 EVAPHX |
| 相區與壓降 | Cond_1000_July_2018.for 497–611，SUPHT、PHASE4、LIQPH2、RBDROP | EV July 27, 2015.for 496–672，CALHTR、EV3PH、SUPHT、DPAC、RBDROP |
| 分流與風場 | 同檔 741、766，BALFL6、AIRPAR | 同檔 1040、1045、1179，BALFL5、BALFL2、MIXAIR |
| 輸出 | cdmode_d.for 374、386，OUTCD、COILCD | Evmode_c1.for 312、322，OUTEV、COILRS |

### 旗標與輸入檔

- HX/*.dat 保存尺寸、接管，*.opc 保存工況，風速測點須核對 *.dat 的 X、VX 欄位，*.vel 可能全零。TABLE/ 提供物性表。先保存原始欄位與單位，再轉 SI。樣本解析器見 [COND12n](cond12n.mjs) 和 [EVAP6n](evap6n.mjs)。
- C 的 HX/cdset.txt 前三筆是 **2、1、1**。E 的 HX/evset.txt 是 **1、1、1**。依序為熱傳選項、風量阻塞修正旗標、每管切段數。第一欄文字即使寫 evaporation，仍由讀取端決定語義。
- cdmode_d.for 116–128 與 Evmode_c1.for 151–163 採固定欄寬 A32+I1、A32+I1、A32+I2。不要把整行當一般 CSV。讀取失敗分支分別設定 Shah 或 Jung、阻塞旗標 0、切段數 1。COND 額外將讀到的 0 改成 1。移植時應明確拒絕無效段數。

## 3　管號、切段與相界

原版以實體管為單位，兩個核心均設定 `xpipe = xflow = 1 / ncuts(iio)`，再走訪 icut。COND 514–517 和 EVAP 515–519 利用上一輪每管狀態差預測段出口。切段內可能跨越相界；切段數並不等於相區數。EVAP 618 的剩餘長度小於 0.001 時直接轉入壓降處理。

| 路徑 | 分段 | 管號與空氣邊界 |
|---|---|---|
| 本機原版設定 | 每管 1 段，可由設定檔指定 | 循接管與風場走訪 |
| 網站表單 solve | 留空每管 ceil(128 / 每路管數)，可指定 1–99 段，每路最多 2,048 段 | 等分後的一條代表迴路，各段共用進風 |
| 網站 solveCondenserNetwork | 預設每管 8 段，可指定 ncuts | 限平行支路匯入共同尾段，依前排相鄰出風平均估算下一排入口 |

例：4 排 × 16 支 ÷ 4 路＝每路 16 支。網站表單每路 128 段；依樣本設定同一路為 16 個幾何段。網站下拉選單的第 2 管、全程第 9 段，無法直接推回實體第幾排。詳見 [求解器](../assets/coil-model.js) 的 solveCore、solveCondenserNetwork 與 [計算過程](../assets/coil-process.js)。

建議以 `(slab, tubeId, circuitId, passIndex, cutIndex, phaseIndex)` 保存定位資料。每段另記入口與出口 P、h、x、空氣 T、W、乾空氣流率、局部熱量、各壓降分量及迭代輪次。分流節點守恆質量，匯流焓用質量加權，回彎依連接邊計一次，出口不得多算回彎。

## 4　模型對照與移植邊界

| 模組 | 原始碼依據 | 網站現況與下一個核對點 |
|---|---|---|
| 空氣熱傳 | Hp7.for 的 AIRHT5，Airhtc.for 的 PLAIN1、WAVY1、SLIT2、FLOUV1 | [colburn](../assets/coil-correlations.js) 依片型切換。領口徑 Dc = Do + 2δ，G 取最小通道質量通量，Re = G Dc / μ，h = j G cp / Pr^0.66667。勿直接套用 HYDDIA 的幾何截面。 |
| 鰭片與濕面 | Hp7.for 71、1496 的 EFFNES、OVLWET，另查 FINEF2、FINCON | 核對鰭片有效面積、接觸熱阻、露點判定及濕面焓差。網站的表面溫度二分搜尋固定 16 次，需與原版逐管試算交叉檢查。 |
| 空氣壓降 | COND12n 的 SI.RES 未給對照值 | 網站 Wang 平片估算、自訂 j 或 f 冪律均須獨立標記。缺值保留 null，不能填 0。 |
| 蒸發 1 | EV3ph.for 122–125 → HTCEV5；Hp7.for 1143–1152、1271 的 HTEVJU、HTEVBI | Jung 純流體分支已部分對應。檢查乾度差 0.001 門檻與高乾度過渡，混合冷媒的 HTEVBI 組成修正仍缺。 |
| 蒸發 2 | EV3ph.for 125–143 → HTCE_THOME.FOR 的 KATTAN_MOD | Thome 流型判定待移植。該段 icorev=3 主分支為空，不應視為已實作的第三種算法。網站 Gungor–Winterton 是另加的比較選項。 |
| 冷凝 1、2、3 | phase2 4-9-05.for 120–146 → Condsub.for 的 HTCCON1、HTCCON2，或 HTCC_HAJAL.FOR 的 HAJAL | Traviss 與 Shah 已有網站分支，前者按液相 Re 的 50、1125 分段，乾度 0.1、0.95 附近作單相過渡。待補 HAJAL 與不同內表面修正驗證。 |
| 直管與加速 | DPHX1-June 27 2006.FOR 65–66、107；EV 主體 662 | 兩相旗標 110 對應 Müller-Steinhagen & Heck。網站蒸發加速項為 G²(v出 − v入)，冷凝不套用。網站均相摩擦為額外選項。 |
| 回彎 | DPHX1-June 27 2006.FOR 169 → DPHX_Bends-2014.FOR 38–48、142 | x < 0.00001 走液相，x > 0.99999 走氣相，含兩端界值的中段走 DPB_2PB。表單採段距作中心距；網路模式由兩管座標算實際中心距。 |

**介面合約。** Fortran 舊式 REFPROP 呼叫與網站物性層必須分開對照。M 用 g/mol，密度 mol/L 乘 M 得 kg/m³，比焓及質量熱容的摩爾值乘 1000/M，kPa 乘 1000 得 Pa，μPa·s 乘 10⁻⁶ 得 Pa·s。Fortran 內部變數可能已轉過單位，勿在整個程式全域套倍率。混合物記錄組成基準、泡點與露點、質量或摩爾乾度。先比同一狀態點及焓差，再比絕對焓。網站使用 [CoolProp 介面](../assets/coil-properties.js)。[既有 REFPROP 核對](refprop-interface.md) 記載本機識別為 9.1，尚無 10 版等效證據。

## 5　何時才算收斂

下表是指定分支的跳轉條件。仍須保留原始碼其他提前退出、失敗及重試分支。移植前先核實各殘差的定義和單位，尤其不可將 kPa 門檻直接用於 Pa。

| 原版位置 | 判斷條件或動作 |
|---|---|
| COND 主體 712–728 | IAIR > 12；前輪 DPM < 1、本輪 DPMAX < 0.5，且本輪與上一輪焓變相對殘差分別 < 0.002、< 0.005，跳至 202。 |
| cdmode_d.for 303–320 | 外層以 tolh = 0.25 cp / wmix 比較絕對焓差，ITER4A 使用 toll = 0.005 rms。勿把內層壓力平衡當作過冷目標達成。 |
| EV 主體 1003–1020 | IAIR ≥ 10，TOLDP = max(0.005 dppp, 0.6)。前輪 DPM > 2 或 DPMAX > TOLDP 則續算。其後需滿足 abs(HBACK(IAIR−1,2)) < 1 且 abs(H2PH2) < max(0.003(H2−H1), 0.2)。 |
| Trace71.for 484、599–623、631、758–782 | BALFL5 與 BALFL6 分開追蹤。權重初值 1，IAIR > 10 改為 0.9；另檢查分率和偏離 1 是否超過 0.001。 |

未指定 `headerMode` 的冷凝基準測試另以支路末壓相對質量加權平均值的最大偏差作 error，最多 40 輪。門檻為本輪 500 Pa、前輪 1000 Pa 和兩個相對焓差條件。冷凝基準保留第 9 節所列的單次匯流 BALFL6 移植版。網頁實體接管的全路徑迭代見[集管模型與原始碼對照](../docs/coil-air-and-routing.md#七進出口集管與全路徑平衡)。舊版平方根法保留作對照。

## 6　可重跑基準

以下指令從網站根目錄執行。Node 24 需可直接讀取 ES 模組及本地 WASM。REA CLI 若已在 PATH 可重建檔案證據，僅在本機保存含本機路徑的 JSON。

```powershell
$root = Join-Path $HOME 'Downloads\EVAP-COND-main\EVAP-COND-main'
rea inspect-artifact "$root" --json
rea inspect-artifact (Join-Path $root 'Graphical User Interface and Installation\EVAP-COND 5.0 Setup.zip') --json
node tests/cond12n.mjs "$root" --fixed
node tests/cond12n.mjs "$root"
node tests/evap6n.mjs "$root"
node tests/cond12n.mjs "$root" --sweep
node tests/cond12n.mjs "$root" --fixed --cuts=file --tubes
node tests/evap6n.mjs "$root" --cuts=file
```

### COND12n　固定流量 305.274 kg/h 的切段敏感度

兩個腳本均可用 `--cuts=file` 讀取各自設定檔第三筆的第 33–34 欄，或用 `--cuts=4` 指定段數。COND12n 的 `--sweep` 固定質量流率，五組皆在第 13 輪收斂，逐管熱量加總與全盤管焓差熱量相符。這是網站求解器的網格檢查，並未重現 Fortran 全部相界迭代。

| 每管段數 | 換熱 kW | 出風 °C | 冷媒壓降 kPa |
|---:|---:|---:|---:|
| 1 | 23.3967 | 40.5105 | 139.1392 |
| 2 | 23.3949 | 40.5094 | 136.8654 |
| 4 | 23.4146 | 40.5185 | 136.0350 |
| 8 | 23.4292 | 40.5253 | 135.7101 |
| 16 | 23.4344 | 40.5277 | 135.6572 |

用 `--tubes` 檢視網路最後一輪的實體管號、下游管號、支路（0 表示共同尾管）、排與段位、進出風溫、流率、進出口壓力與焓、換熱量及回彎中心距。單位依序採 °C、kg/s、Pa、J/kg、W、mm。這組資訊只用於接管基準，未映射至表單的代表迴路。

### COND12n　反求 5 K 過冷度

本次執行於第 5 輪外層、第 13 輪網路迭代得到下表。比較基準為隨附 Results/SI.RES 和 COND.RES。網站讀入既有修正風量，尚未重現全部前處理。

| 量 | 隨附值 | 本次網站腳本 | 網站減隨附 |
|---|---:|---:|---:|
| 流率 kg/h | 305.274 | 306.689 | +1.415 |
| 換熱 kW | 23.346 | 23.480 | +0.134 |
| 風機前出風 °C | 40.400 | 40.559 | +0.159 |
| 空氣壓降 Pa | 缺 | 19.431 | — |
| 冷媒出口 °C | 37.900 | 37.754 | −0.146 |
| 冷媒出口 kPa | 2658.800 | 2656.879 | −1.921 |
| 冷媒壓降 kPa | 136.100 | 137.902 | +1.802 |
| 過冷度 K | 5.036 | 5.123 | +0.087 |

換熱量相差約 +0.58%，冷媒壓降約 +1.32%。這只代表單一案例。腳本末尾檢查有限值及壓力平衡，未對所有原版結果設定通過門檻。固定流量歷史值與逐式核對見 [既有差異表](evap-cond-comparison.md)。

### EVAP6n　輸入重播

R32、波浪片，網站採兩條等長流路。換熱 7.234 kW，出風 11.226 °C、92.533% RH，空氣壓降估算 21.947 Pa。冷媒出口 6.632 °C、1000.231 kPa、乾度 0.7864，冷媒壓降 42.353 kPa。沒有配對 RES，不能計算與原版的誤差。

## 7　建議移植順序與驗收

1. **固定輸入與單位**。保存原始案例、檔案雜湊、物性版本、基準焓與選項。測試 kg/h → kg/s、標準風量 → 乾空氣質量流率，以及 P–h 回算閉合。
2. **切段與幾何解耦**。增設每管段數，保留原網站分段作比較。用 1、2、4、8、16 段測試網格敏感度。每管各相長度和等於有效長，回彎數不隨切段增長。
3. **接管及風場**。先重播 COND12n 已知流率，再接入 BALFL6。匯合前記錄各路壓力與流率，每一支實體管都有唯一位置。分別測等分、非均勻分流、共用尾管。
4. **外層控制與蒸發器**。先比較固定流量和反求過冷度兩表，再補蒸發濕面、BALFL5/2 和非均勻風量。取得 EVAP6n 同版本輸出後才建立誤差門檻。
5. **關聯式逐項替換**。在固定物性與幾何下測試 x 接近 0、0.8、1 和模型分界。每次只改一項，保留第一個發生偏差的管段與輸入輸出。Hajal、Thome、混合物修正應分開驗證。


## 8　網站實體接管模式 · 第二階段

COND12n 以[測試工況](coil-samples.js)載入冷凝器。[網路介面](../assets/coil-network.js) 把 3 條各 12 支的支路接入 19、39、20、40 號共同尾管。每支管只出現一次。網頁以輸入行序編號，工況切換保留草稿。這組基準使用單次匯流、單區段乾面冷凝器。

### 風場與守恆

- 網頁傳入實際風量 5567.8664 m³/h，由 88.9 標準 m³/min 及本例進風比容換算。採固定總流量 305.27428 kg/h。直接改動工況後，風量仍視為實際體積流量。
- 參考 Trace71.for 的 AIRPAR（1376 起）與 MIXAIR，網頁取等高錯列半段距投影，使用重疊寬度分配上游乾空氣質量流量，按流量加權混合焓，保持含濕量。每管出口焓增量為本管換熱量除以該管乾空氣流率。這是對 GET、AMR 的近似，尚未載入任意風速分布檔。
- `airMix="enthalpy"` 另要求各管出風溫度最大輪間變化小於 0.0001 K。保留原命令列預設，供重播第 6 節的舊版平均風溫案例。兩種空氣處理方式的結果不可混用。
- 網頁的「計算過程」可按實體管號和段號選取最後一輪的局部推導。COND12n 原始基準的分支末端至共同尾管採管心距回彎估算。網頁實體接管在支路與共同尾管間設出口集管，支路末管無此回彎。網頁預設等長均流估算，啟用實體接管時預設理想集管。選用 U、Z 型集管時預設僅計沿程摩擦，可另計 90° 三通及動壓回復。詳見[集管三通模型](../docs/coil-air-and-routing.md#90-三通的局部壓損與靜壓回復)。後續分流與蒸發器網路進度見第 9、10 節。

| 固定流量對照 | 換熱 kW | 混合出風 °C | 冷媒壓降 kPa |
|---|---:|---:|---:|
| 隨附 NIST 結果 | 23.346 | 40.400 | 136.100 |
| 網頁每管 1 段 | 23.4575 | 40.3848 | 136.9231 |
| 網頁每管 8 段 | 23.5089 | 40.4128 | 133.9974 |

兩個網頁案例均在第 13 輪收斂。內部熱平衡閉合只支持守恆檢查，不能單憑這個結果判定熱傳或風阻模型準確。

## 9　支路分流迭代 · 第三階段

下列基準未指定 `headerMode`，入口為 [solveCondenserNetwork](../assets/coil-model.js)，更新器為 [balanceStep](../assets/coil-balance.js)。各支路可直連出口集管或匯入同一尾管。前者以 0 表示各路下游的集管，傳入更新器的共用段壓降為零。分流狀態在每次網路求解開始時重建，避免跨工況使用上輪割線。

| 來源行號 | 網站對應運算 |
|---|---|
| Trace71.for 45–97、196–212、675–711 | 第 1 至 4 輪用 BALFL1 / FRACT2。以支路壓降除以流率分率的 1.75 次方得到阻力，取首路阻力與各路阻力之比的 0.571 次方後歸一化。比值距 1 小於 10⁻⁷ 時權重設為 1。第 4 輪保留更新前的分率與壓降。 |
| Trace71.for 683–704、715–742 | 第 5 輪起，以本輪和前輪的分率、全路徑壓降（含共用尾管）估算各路割線斜率。要求相鄰兩路線性化後壓降相同，並要求分率和為 1。 |
| Trace71.for 747–785 | 全體修正量等比例縮小，限制單輪最大相對變更為 3%。第 11 輪起再乘 0.9。 |
| Cond_1000_July_2018.for 735–755 | 第 5 輪起儲存壓差小於 700 Pa 的分率均值。第 20 輪仍未收斂時，若累計超過兩筆則採其均值，否則採相鄰更新的均值。 |

令各路分率為 xᵢ、全路徑壓降為 pᵢ、割線斜率為 aᵢ。原版以 LUDCMP 和 LUBKSB 解聯立式。網站將本拓撲的相鄰差分方程消去，直接計算共同壓降及修正量。

$$
\lambda=\frac{1-\sum_i x_i+\sum_i p_i/a_i}{\sum_i 1/a_i},
\qquad \beta_i=\frac{\lambda-p_i}{a_i}
$$

**差異與保護**：割線為零、非有限值或分母接近相消時，退回 BALFL1 重估，並在歷程標示。原版 CONDHX 676–708 以 IEND 實際出口為判據；網站另檢查匯流前的支路末壓，單出口時仍會檢查各支路。原版 NIAIR 為 20，網站容許最多 40 輪，另有風場穩定判據。尚未驗證任意多層分歧與匯合。

### 回歸案例

在網站根目錄執行 `node tests/coil-balance.mjs`。本測試使用網站的焓混合與每管 8 段，另檢查退化割線、線性方程殘差、步長限制、阻尼、質量與能量守恆。

| 測試 | 輪數 | 換熱 kW | 冷媒壓降 kPa | 匯流前末壓最大偏差 Pa |
|---|---:|---:|---:|---:|
| COND12n · BALFL6 | 13 | 23.50892 | 133.99739 | 0.000331 |
| COND12n · 平方根法 | 13 | 23.50892 | 133.99739 | 0.000057 |
| 11 / 13 / 12 支 · BALFL6 | 16 | 23.36432 | 135.05548 | 0.149518 |

第三列將第 6 管移到第二支路入口，是合成壓力平衡測試，沒有原版對照。前兩列的物理結果在表列精度內相同，無法據此宣稱 BALFL6 已改善相對 NIST 的熱量誤差。

## 10　蒸發器單次分流與濕面混風 · 第四階段

EVAP6n 基準測試以 `commonInlet: true` 讀取舊式接管，第一行為共用入口管，之後每行為出口支路。網站啟用實體接管後，蒸發器與冷凝器均預設各路直連出口集管，只有額外的末行才代表共同尾管，不可直接貼入此測試格式。EVAP6n.dat 第 7 至 11 行的 IFROM 反向指向上游，0 代表入口。測試逐號比對 48 筆連接。入口從 24 號管開始，經 8 管至 25 號後分流，兩條支路各 20 管，出口分別是 1 與 16 號。

- EV July 27, 2015.for 第 1037–1045 行依工況選用分流算法。EVAP6n.opc 的模式 6 用 Trace71.for 第 418–437 行 BALFL2。分流後各路阻力為壓降除以質量分率的 1.75 次方，分率按阻力的 −0.571 次方歸一化。
- 選用 BALFL5 時參照 Trace71.for 第 526–623 行，前四輪採 BALFL2，之後用出口絕壓對分率的割線斜率平衡末壓。此選項只切換分流算法，未實作模式 7 全部外層控制。
- 各管依上游錯列投影寬度加權混合乾空氣基準焓與含濕量，再反算進風溫度與露點。管後含濕量等於管前值減去凝結水率除以乾空氣流率。末排按乾空氣質量加權，逐管凝結水總和須與整體除濕量相符。
- 網站沿用第 9 節的迭代檢核，另要求每管含濕量最大變化小於 1e−8 kg/kg，水量殘差小於 1e−8 kg/s。未逐項複製原版停止條件、非均勻風速場或分液頭損失。使用 CoolProp、固定入口條件，出口依流率加權混合。

在專案根目錄執行 `node tests/evap6n.mjs "<EVAP-COND-main 根目錄>" --network --uniform`。每支管 1 段，R32、150 kg/h，以下為網站回歸值。該版未附對應的 EVAP6n 結果檔，無法據此判定對原版的偏差。

| 分流 | 冷量 kW | 出風 °C | 凝結水 kg/h | 冷媒壓降 kPa | 出口乾度 |
|---|---:|---:|---:|---:|---:|
| BALFL2 | 7.829456 | 10.366529 | 4.016258 | 68.203896 | 0.834441 |
| BALFL5 | 7.829456 | 10.366529 | 4.016258 | 68.203904 | 0.834441 |

兩者均在第 13 輪通過網站檢核。出口仍為兩相，應讀取乾度，不應回報正過熱度。

## 11　非均勻進風 · 第五階段

EVAP6n.vel 的 4 × 3 網格全部為零。本例採 HX/EVAP6n.dat 接管表後的四點風速。選擇蒸發器並載入 EVAP6n 即可帶入，清空進風分布可重現第 10 節。冷凝器實體接管也可選填。

| 框邊起算 mm | 扣邊後 mm | 風速 m/s |
|---:|---:|---:|
| 0.7 | 0.1 | 1.87 |
| 205.2 | 202.2 | 0.79 |
| 298.5 | 295.5 | 1.37 |
| 412.4 | 407.709991 | 1.69 |

1. ridhx1.for 第 123–150 行將高度減 6 mm，首管距與測點各減 3 mm。測點下限 0.1 mm，上限為有效高度，兩端採最近測點常值延伸。網站拒絕重複或倒序座標，避免靜默平移。
2. [風場模組](../assets/coil-airflow.js) 依 Trace71.for 的 DISTR4 在相鄰管心中點分界，逐區積分分段線性風速。首排 AMR 為區間積分除以全高積分。共同寬度與總風量倍率在分率計算中消去。總質量流率仍由使用者設定風量決定。
3. 下游依上游 AMR 乘以投影重疊比例混合，參考 EV July 27, 2015.for 第 1164–1176 行。網站對兩端採實際重疊長度除以上游區寬，確保各管分出的質量守恆，與原碼 GET 邊管特例有差異。局部風速倍率為 AMR × 有效高度 ÷ 區寬，供氣側 Re、j、熱傳係數與摩擦因子計算。量測分布採[逐管壓降及風量加權](../docs/coil-air-and-routing.md#量測分布的逐管熱傳與等效壓降)，由網站在管網收斂後估算。
4. 執行 `node tests/coil-airflow.mjs` 驗證解析積分、兩種錯列方向與逐管守恆。執行 `node tests/evap6n.mjs "<EVAP-COND-main 根目錄>" --network` 直接讀取原檔，核對預設測點及每排質量平衡。

| 網站試算 | 冷量 kW | 出風 °C | 凝結水 kg/h | 冷媒壓降 kPa | 出口乾度 |
|---|---:|---:|---:|---:|---:|
| BALFL2 | 7.760063 | 10.497710 | 3.974410 | 64.362991 | 0.828827 |
| BALFL5 | 7.760059 | 10.497716 | 3.974407 | 64.363007 | 0.828826 |

## 12　固定入口露點反求流量 · 第六階段

在實體接管選擇「指定出口狀態反求流量」。冷媒側總質量流率為初值，報告顯示最後一輪的解。每輪重算支路分流、空氣場與出口壓力，計算過程列出各輪相態和焓。預設維持固定流量。

- 冷凝器依 cdmode_d.for 第 293–320 行，在當輪出口壓力用泡點減目標過冷度取得目標液焓。正殘差為目標焓減實際焓，對應流量增加方向。
- 蒸發器用出口露點加目標過熱度取得目標氣焓，殘差為實際焓減目標焓。出口仍在兩相時參考 Runev3.for 的流量修正，以 0.95 倍實際焓升除以目標焓升，將更新倍率限制於 0.8 至 0.95。
- [網站控制器](../assets/coil-target.js) 固定入口露點，未移植 RUNEV3 另調入口壓力以固定出口壓力的迴圈。採限步割線法，括住解後定期二分，未逐行重現 ITER4A。每輪流率變動上限 20%，最多 24 輪。內層未收斂即停止。只接受正目標與正確單相，溫差偏差須小於 0.05 K，絕對焓差須小於目標定壓比熱乘 0.25 K。
- EVAP6n 每管 1 段試算在流率約 0.028614 kg/s 時內層未收斂。蒸發器切入反求時會將每管 1 段改成 4 段，仍可自行調整。網格變動可能影響解，達標公差只描述控制殘差。

使用 `node tests/coil-target.mjs` 重跑。以下是網站結果，兩例均以 5 K 為目標，不代表原版驗證誤差。

| 工況 | 每管段數 | 外層輪次 | 流量 kg/s | 出口溫差 K | 換熱量 kW | 冷媒壓降 kPa |
|---|---:|---:|---:|---:|---:|---:|
| EVAP6n 過熱 | 4 | 5 | 0.0274582 | 4.95682 | 6.72983 | 31.8681 |
| COND12n 過冷 | 8 | 4 | 0.0858587 | 5.02534 | 23.64994 | 139.1370 |

## 13　蒸發器指定出口露點與過熱度 · 第七階段

選取「蒸發器」→「載入 EVAP6n 接管與工況」→「出口露點＋過熱度 · RUNEV3」。露點欄位此時代表出口，入口乾度不變。入口壓力與總質量流率都是未知量。此試算借用 EVAP6n 幾何、入口乾度和風場，控制條件已改成 RUNEV3，不是原始模式 6 的輸出基準。

- Runev3.for 第 47–93 行以指定出口露點求目標壓力，依出口露點加過熱度求目標焓。入口壓力初值對應出口露點加 3.5 K，網站另限制低於進風溫度。
- 第 97–127 行先檢查出口是否仍帶液。網站要求明確進入過熱區，兩相時依焓升比修正流率，每次降幅至多 20%。原版判斷乾度大於 0.9999 即進入壓力檢核。壓力殘差採目標減實際，首步為其絕對值的 1/4，ITER3A 使用 kPa，CoolProp 呼叫使用 Pa。壓差絕對值小於 0.5 kPa 後才檢查過熱度。
- 第 144–160 行若進風與冷媒出口溫差小於 1 K，流率乘 1.25。其餘情況按現有熱負荷除以目標焓升估算流率，ITER4A 修正值限於估值的 95% 至 105%。過熱度殘差採實際減目標，絕對值須小於 0.5 K。流量最多 25 輪，每輪壓力最多 20 輪。
- util.for 第 233、317 行的 ITER3A 與 ITER4A 共用割線算法，各自保存歷史。首步沿殘差符號移動，超出異號區間改用中點，兩次殘差相差小於 10⁻⁶ 時允許一次 30% 外推。流率與壓力夾界容差分別為 0.0001 kg/s、0.5 kPa。
- 雙重控制的濕面溫度二分搜尋增至 24 次，減少含濕量在末位振盪。網站仍使用 CoolProp 與既有逐管模型。原版迭代異常時的診斷流程未完整複製，網站未達雙重目標就不產生成功報告。

單元測試執行 `node tests/coil-iterator.mjs`，整體回歸執行 `node tests/coil-target.mjs --outlet`。報告顯示反求入口露點、實際出口露點及壓差，計算過程保留每次完整盤管試算。

### EVAP6n 幾何的雙重控制試算

R32、BALFL2、四點風場、每管 4 段、入口乾度 0.21，初始流率 150 kg/h。共 5 輪流量修正、19 次完整盤管試算。下表偏差為實際減目標。

| 控制量 | 目標 | 網站試算 | 偏差 |
|---|---:|---:|---:|
| 出口露點 °C | 8 | 7.997932 | −0.002068 |
| 出口絕壓 kPa | 1042.584598 | 1042.519574 | −0.065025 |
| 出口過熱度 K | 5 | 4.510264 | −0.489736 |

反求流率 0.02551221 kg/s，入口絕壓 1069.463796 kPa，入口露點 8.846814 °C，冷量 6.211781 kW。過熱度偏差接近 RUNEV3 的 0.5 K 停止門檻，未達第 12 節另一控制模式的 0.05 K 門檻。此為網站回歸結果，沒有同條件 NIST 原版輸出可驗證絕對誤差。

## 14　冷凝器指定過冷度 · 第八階段

「COND12n · 反求 5 K」讀取對應範例設定，初值來自 HX/COND12n.opc 的 250 kg/h。另一個「COND12n · 固定流量」按鈕用 Results/COND.RES 的 305.27428 kg/h。兩個範例使用 8 段、BALFL6 與質量加權焓混風，標準風量採 SI.RES 的 88.9 m³/min 換算為實際風量。未重建原始 .dat 的 89.2 m³/min 到此風量的全部前處理。

### 外層控制

- [cond12Target](../assets/coil-target.js) 對應 cdmode_d.for 第 225–347 行的 ICASE=12、Itsub=1。入口露點距臨界溫度至少 10 K，入口泡點減目標過冷度不得低於進風溫度。最多 25 輪，每輪重新求解完整管網。
- 依當輪出口壓力求泡點，減目標過冷度後取得液相目標焓及比熱。殘差 Δh = h目標 − h出口。原版以 |Δh| < 0.25 K × cp 判定，網站再檢查出口為液態。此選項與第 12 節固定入口的嚴格溫差檢核分開。
- 流率 m 用 kg/s。util.for 的 ITER4A 使用初始流率的 10% 為首步，每輪更新夾界容差為 0.005 m。殘差從 J/kg 轉為 kJ/kg 傳入，保持割線退化判斷的單位。流率區間過窄而焓差未達標時停止並報錯。
- 設 r = (m建議 − m) / m。若 r > 0.05，取 r 與 1.5 |Δh / (h入口 − h出口)| + ln(1 + r) / 10 中較小者。若 r < −0.05，取 r 與 −0.3 中較大者。下一輪流率為 m (1 + r)。
- 網站額外的內層處理僅用於此控制模式。最多 80 輪，BALFL6 在至少 13 輪且連續兩輪支路壓差偏差低於 1 Pa 後，可固定分流比例繼續更新風場。若偏差升高則重新啟動分流。原有熱平衡、風溫及含濕量門檻不變。

### COND12n 回歸

執行 `node tests/cond12n.mjs "<EVAP-COND-main 根目錄>" --iter4a`。以隨附 SI.RES 的盤管換熱量比較，COND.RES 的 23.44567 kW 含風機熱，對應 SI.RES 的 23.446 kW。網站未計入 0.100 kW 風機熱。

| 項目 | 隨附結果 | 網站 | 網站減隨附 |
|---|---:|---:|---:|
| 流率 kg/h | 305.274 | 308.850 | +3.576 |
| 盤管換熱 kW | 23.346 | 23.642 | +0.296 |
| 風機前出風 °C | 40.400 | 40.485 | +0.085 |
| 冷媒出口 °C | 37.900 | 37.776 | −0.124 |
| 出口絕壓 kPa | 2658.800 | 2656.015 | −2.785 |
| 冷媒壓降 kPa | 136.100 | 138.766 | +2.666 |
| 過冷度 K | 5.036 | 5.087 | +0.051 |
| 空氣壓降 Pa | 未提供 | 20.283 | — |

第 5 輪出口焓殘差 +183.097 J/kg，容差 525.217 J/kg。網站採 CoolProp、既有管段模型及錯列投影混風。此表衡量整體求解差異，不能單獨歸因於流量迭代器。

## 15　COND12n 風量基準與敏感度 · 第九階段

第 8、12、14 節的冷凝器數值保留為歷史紀錄。以下以 .dat 原始風量重新計算，未依附帶結果調整關聯式常數。

### 標準風量的兩個密度基準

1. HX/COND12n.dat 給定 89.199997 m³/min。ridhx1.for 第 154 行按 1.199782 kg/m³ 換算，單區段 AMAS = 1.783675847 kg/s。網站按本例進風乾空氣比容換成 5586.6554 m³/h。
2. Output 2006-08-18-volume.for 第 357 行以 1.204 kg/m³ 換回報表風量，得到 88.8875 m³/min，顯示為 88.9。舊版把報表值再次乘輸入密度，低估管側接觸的空氣流量。
3. Cond_1000_July_2018.for 第 230、283、464 行顯示逐管 AMSS 在修正前已分配。第 318 行的溫壓倍率 [(P/101.325)(299.82/T)]^0.64 約為 0.998595，另用於 AIRPAR 與風機後升溫。網站未將此倍率套到每支管，亦未重現風機熱。下表將全管套倍率列為敏感度試算。

### 固定流量控制變因

執行 `node tests/cond12-sensitivity.mjs`。固定 R32、305.27428 kg/h、BALFL6 及焓混風，基準每管 8 段。每次只改一項，測試程序以 Node 載入鉤子加入擾動，網站不含校正倍率。直管和彎頭依所在管的冷媒流率除以總流率加權，共用尾管計一次。

| 試算 | 換熱 kW | 風機前出風 °C | 冷媒壓降 kPa | 直管 kPa | 彎頭 kPa | 過冷度 K |
|---|---:|---:|---:|---:|---:|---:|
| 原版隨附 | 23.346 | 40.400 | 136.100 | — | — | 5.036 |
| 網站基準 | 23.536 | 40.385 | 133.733 | 127.480 | 6.252 | 6.115 |
| 舊風量 | 23.509 | 40.413 | 133.997 | 127.734 | 6.263 | 5.956 |
| 全管套溫壓倍率 | 23.524 | 40.396 | 133.811 | 127.555 | 6.256 | 6.041 |
| 管內熱傳係數降低 5% | 23.464 | 40.345 | 134.393 | 128.128 | 6.265 | 5.697 |
| 彎頭壓降降低 5% | 23.535 | 40.384 | 133.342 | 127.406 | 5.937 | 6.116 |
| cdset.txt 每管 1 段 | 23.482 | 40.355 | 136.602 | 130.382 | 6.220 | 5.764 |

切段改變引起的壓降差主要在直管。單段與八段差值是離散化敏感度，無法據此認定單段更精確。管內熱傳係數與彎頭壓降的擾動幅度是測試假設，不能解讀為各模型對總誤差的實際貢獻。

### 修正輸入後的 5 K 反求

同第 14 節以 250 kg/h 啟動，採新風量，得到流量 309.457 kg/h、盤管換熱量 23.691 kW、冷媒壓降 139.205 kPa、過冷度 5.095 K。相較原版，流量高 1.37%、換熱量高 1.48%、壓降高 2.28%。此處修正的是風量基準，與原版結果的差距反而增加。未調整熱傳關聯式係數去抵消差異。

在新風量下，部分試算的 BALFL6 支路分率發生振盪。冷凝器 ITER4A 模式超過 20 輪仍需修正分流時，採用 BALFL1 建議分率與當前分率各半的額外穩定措施，保留原有的收斂門檻。此為網站數值處理，未逐行複製原版平衡策略。

### 物性核對

離線執行 `python tests/refprop-local.py "C:\Program Files (x86)\REFPROP" --cond12 | node tests/refprop-check.mjs`。本機 SETUP(-1) 回傳 91000。R32 於 2658.8、2726.85、2794.9 kPa 各比較飽和液、飽和氣、37.9 °C 液體與 65.5 °C 蒸氣，共 12 點。CoolProp 與本機 REFPROP 9.1 最大焓差約 0.0000272 J/kg，動力黏度及導熱係數最大相對差分別為 7.73% 和 17.18%。這是離散物性點對照，未以 DLL 重算整台盤管，亦未證實原版隨附結果採用同一物性版本。

## 16　逐段輸送物性與取樣位置 · 第十階段

使用第 15 節固定流量基準。R32、40 支管、每管 8 段。分開檢查物性來源與取樣位置，避免把兩項變化的結果相加。

### 相同狀態下替換輸送物性

在 Windows 執行 `node tests/cond12-transport.mjs "<64 位元 python.exe>" "C:\Program Files (x86)\REFPROP"`。Node 在離線測試中啟動單一 Python 子程序。每次需要替換物性時，依當輪 CoolProp 的 T（K）與密度（kg/m³）直接呼叫本機 REFPROP 9.1 TRNPRP，密度除以分子量（g/mol）得 mol/L，黏度乘 10⁻⁶ 得 Pa·s，導熱係數用 W/(m·K)。僅快取完全相同的輸入，未用插值表。各次試算都重新收斂，焓、比熱、密度及相平衡仍來自 CoolProp。網站未連接 DLL。

以下為基準末輪的最大絕對相對差，以 REFPROP 為分母。兩相的 252 段各取飽和液與氣一次，重複狀態依段計數。

| 取值 | 段數 | 黏度 | 導熱係數 |
|---|---:|---:|---:|
| 過熱蒸氣 | 42 | 7.65% | 16.88% |
| 飽和液 | 252 | 3.41% | 5.51% |
| 飽和氣 | 252 | 7.73% | 12.74% |
| 過冷液 | 26 | 3.31% | 5.93% |

| 輸送物性來源 | 換熱 kW | 出風 °C | 直管 kPa | 回彎 kPa | 總壓降 kPa | 過冷度 K |
|---|---:|---:|---:|---:|---:|---:|
| NIST 隨附結果 | 23.346 | 40.400 | — | — | 136.100 | 5.036 |
| CoolProp 基準 | 23.5363 | 40.3846 | 127.4803 | 6.2522 | 133.7325 | 6.1145 |
| 只換黏度 | 23.5446 | 40.3891 | 125.7726 | 6.3803 | 132.1530 | 6.1861 |
| 只換導熱係數 | 23.4646 | 40.3457 | 128.1737 | 6.2516 | 134.4253 | 5.6985 |
| 同時替換 | 23.4755 | 40.3516 | 126.4826 | 6.3841 | 132.8667 | 5.7835 |

兩項替換後，換熱偏差由 +0.815% 降到 +0.555%，壓降偏差由 −1.740% 擴大至 −2.376%。未確認 NIST 隨附結果的物性庫版本，不能據此選定物性來源或調整經驗係數。

### 固定末輪管段狀態，比較局部熱傳係數

執行 `node tests/cond12-sampling.mjs`。Cond_1000_July_2018.for 第 539、565、592 行分別呼叫 SUPHT、PHASE4、LIQPH2。網站目前用每支管入口壓力，單相配本段入口焓，兩相取飽和液與氣，乾度由熱通量預測。以下對照使用相同 CoolProp，依直管摩擦逐段推估出口壓力，回彎計於管末。

- supht.for 第 121、137–181 行沿溫度差取至少 4 個區間，入口用入口壓力，其餘點用估計出口壓力。先平均比熱、黏度與導熱係數，再求單相係數。
- liqph.for 第 200–240 行由入口冷媒與進風溫差決定區間數，至少 1 區。VISCTB 用沿程溫壓，VCPTBL 使用出口壓力。測試統一採沿程溫壓，未複製後續迭代鬆弛。
- phase2 4-9-05.for 第 109–123 行以平均壓力及平均焓求乾度，下限為入口乾度的一半。Condsub.for 的 HTCCON2 用該狀態的兩相物性求 Shah 係數。

| 相態 | 可比較段數 | 局部係數平均相對變化 | 最大絕對相對變化 |
|---|---:|---:|---:|
| 過熱蒸氣 | 39 | +0.598% | 0.669% |
| 兩相 | 251 | +0.152% | 4.007% |
| 過冷液 | 26 | −0.063% | 0.139% |

相對變化以網站原熱傳係數為分母，各段等權。另 4 段跨相界或相態判別不同，未套用單相區間公式。此次只回放局部係數，未將變化回饋到全盤管。後續需先處理相界位置及剩餘有效管長，再比較整機熱量與壓降。

## 17　分段與收斂檢核 · 第十一階段

前面各節的等段結果供追溯舊模型。現行 [solveCore](../assets/coil-model.js) 採以下數值策略，與原版相區長度迭代仍有差異。

- 基礎段依每管設定或原有自動網格產生。試算進出口焓跨泡點或露點、預估壁溫跨進風露點、乾濕判別改變或超過平衡焓時，先撤銷試步，再分半計算。每個基礎段最多細分 8 層，每次核心呼叫最多新增 2,048 段。最小段內仍跨相界時以入口相態計熱，依焓差分攤長度並標示邊界。仍跨熱平衡點則停止。
- 實算段的長度權重為該段佔基礎段的比例除以基礎總段數。熱量、凝結水、直管摩擦、熱導及熱阻圖使用此權重。加速項使用段首尾比體積差，回彎只在實體管末計一次。各管入口及累計壓變超過參考壓力 0.2% 時更新飽和狀態，兩次更新間的物性採定壓近似。
- 濕面使用有界割線與二分法，最多 40 次，界面熱平衡溫度殘差須小於 10⁻⁷ K。此為數值公差，物性或實驗精度另計。熱量使用穩定的指數差運算。網路物性快取要求所有自變數完全相同，僅於一次網路求解內有效。未建立跨硬體執行時間基準。
- 網路相對焓變分母下限為 1 J/kg，逐輪保留壓差、焓變、風溫及含濕量變化與水量殘差。網頁焓混風模式和代表迴路兩側熱量差超過 0.1% 時停止。迭代失敗不以末次結果簽發報告。

執行 `node tests/coil-adaptive.mjs`。每組分別採每管 4、8、16、32 個基礎段。以下採 32 段，百分比為相對 16 段結果的絕對變化。

| 工況 | 基礎／實算段 | 換熱量 kW | 冷媒壓降 kPa | 換熱量變化 % | 壓降變化 % |
|---|---:|---:|---:|---:|---:|
| R134a 冷凝 | 512／528 | 7.4180 | 7.7728 | 0.00130 | 0.01919 |
| R245fa 冷凝 | 512／520 | 6.7850 | 37.2124 | 0.02417 | 0.03538 |
| R410A 蒸發，15% RH | 256／264 | 11.0501 | 4.8536 | 0.00411 | 0.00217 |
| R410A 蒸發，50% RH | 256／272 | 11.3205 | 4.8564 | 0.00011 | 0.00139 |
| R32 蒸發，38% RH | 256／272 | 11.6599 | 4.0205 | 0.00376 | 0.00655 |

同一腳本使用無解的飽和空氣焓測試失敗處理。EVAP6n 實體網路第 13 輪收斂，水量殘差 2.95×10⁻¹³ kg/s。COND12n 固定流率 305.27428 kg/h 及每管 8 個基礎段，320 段細分至 344 段，換熱量 23.5179 kW，冷媒壓降 134.1614 kPa。ITER4A 從 250 kg/h 反求 5 K 過冷度，第 5 輪得到 309.069 kg/h、23.6591 kW，焓差 173.65 J/kg，容差 525.18 J/kg。網格變化率不能代替與實測資料的偏差。

## 18　重用冷媒狀態及乾濕界檢核

[withCoilStates](../assets/coil-properties.js) 在單次求解內分別保留飽和液、飽和氣、壓力與焓、壓力與溫度四種 HEOS 狀態。工質、輸入類型與輸入數值皆相同才重用，不做四捨五入。ASH 焓基準仍由原轉換層處理。求解結束或拋出錯誤時釋放 WASM 物件。離線 REFPROP 對照仍可只提供 PropsSI 介面。

執行 `node tests/coil-performance.mjs`。以下為同機 Node 24 預熱後交替跑三次的中位數，排除載入、摘要計算及介面繪製。原路徑和新路徑皆含此次乾濕判斷，以分離加速效果。逐欄比對完整結果物件，另檢查每次序列化的 SHA-256。呼叫次數只計冷媒，不含 HAPropsSI。

| 案例 | 原 PropsSI 次數 | 新 PropsSI 次數 | 新狀態更新次數 | 原耗時 ms | 新耗時 ms | 加速倍數 |
|---|---:|---:|---:|---:|---:|---:|
| R134a 冷凝 | 443 | 4 | 93 | 71.9 | 8.9 | 8.08 |
| R410A 濕面蒸發 | 545 | 4 | 190 | 127.6 | 41.0 | 3.11 |
| EVAP6n | 9134 | 4 | 2491 | 1745.5 | 337.7 | 5.17 |
| COND12n | 16900 | 4 | 4364 | 3033.6 | 202.3 | 14.99 |

### 濕面解的適用區間

初估表面低於露點時，先將濕面熱平衡式代入露點。若殘差為負，濕面方程在可凝結區間內無根。此時獨立以乾面有效度重算，只有壁溫不低於露點才採用乾面解，凝結水為零。若兩種解都不成立則停止並報錯。露點端殘差已記錄在逐段推導，濕面仍要求殘差小於 10⁻⁷ K。

使用 EVAP6n 管陣與風場、每管 4 個基礎段、指定出口露點 8 °C 和過熱度 5 K，RUNEV3 於 20 次整機試算後得到 0.02530669 kg/s、過熱度 4.997105 K、冷量 6.17734 kW、冷媒壓降 26.4826 kPa。此處包含第 17 節的自適應細分，與第 13 節的等段結果有別。計時對照只證明兩條物性查詢路徑等價，未驗證模型與 NIST 輸出完全一致。

## 19　CoolProp 物性與逐管壓力更新

前文的 AIRPR、HFGWT 和線性滑移說明保留作移植歷程。現行網頁使用本機打包的 CoolProp WASM。

| 物性 | 取值與用途 |
| --- | --- |
| 濕空氣 | HAPropsSI 以 Pa、K、kg/kg 乾空氣查值。Cha、1/Vha、M、K 用於濕基質量通量和空氣熱傳。C、V、H 用於乾基流率和能量平衡。逐管膜溫採進出口平均，局部風量依比容換算。 |
| 水 | 初估濕表面溫度下以 Water 的飽和蒸汽焓減飽和液焓修正鰭片效率。總換熱仍用濕空氣焓差。 |
| 冷媒 | HEOS 以 P、H 回查段溫與動量項比容，以 P、Q 查兩相密度及沸騰溫度。ASH 焓基準由轉接層處理。混合冷媒仍採擬純流體，均相壓降的等效黏度屬關聯式。 |

逐管冷凝在每個基礎段入口更新壓力物性，跨界細分下限為基礎段長的 1/1024。所有模式保留累積壓力變化 0.2% 的額外更新。相同輸入的濕空氣查值只在單次求解內快取，不對浮點鍵取整。

固定流量回歸案例採網站預設工況。COND12n 放熱 23.539925 kW，EVAP6n 吸熱 7.778572 kW。這些數值供網站回歸測試使用，與原始 REFPROP 輸出分開比較。

## 附錄　專案來源索引

每一列為可讀的專案引用。雜湊為 SHA-256 前 12 碼。名稱後的 @ 表示宣告行號。僅索引單行可辨識的宣告，未涵蓋所有固定格式續行、ENTRY 或隱式主程式。空欄仍保留檔案以供追蹤。

| 專案 | 相對路徑 | 雜湊前綴 | 宣告與行號 |
|---|---|---|---|
| C | `CONDsubs-50/cdmode_d.for` | 00E51A613B94 | CDMODE@4 |
| C | `CONDsubs-50/Cond_1000_July_2018.for` | C41A877112EA | CONDHX@1 |
| C | `CONDsubs-50/Condsub.for` | 0919214D629E | HTCCON1@18、CDMFIN@183、HTCCON2@207 |
| C | `CONDsubs-50/liqph.for` | E2080723BB43 | liqph@1、liqph2@130 |
| C | `CONDsubs-50/MAINCD-2026-07-01.for` | FD13F08B1110 | MAINCD@2、HPSIM5@94、endnot@258、MENUCD@282、LISTherr@350 |
| C | `CONDsubs-50/phase2 4-9-05.for` | D9BEC9A668B2 | phase4@25 |
| C | `CONDsubs-50/supht.for` | 4C32B8BB852D | supht@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Airhtc.for` | A0146F3ED71D | PLAIN1@29、WAVY1@109、SLIT1@184、SLIT2@241、FLOUV1@324 |
| C | `EVAP-i-COND - from COND5 2020-06-29/airpr4.for` | DE6CC51DA339 | AIRPRx@17、prh2o@114、tdewpt@158、twetb@194、ITERin@235 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Bridge7a-evap.for` | 6CD37062485F | FSET@42、FFEST@83、BUBLT@114、BUBLP@201、HCVCPS@288、HCVCP2@352、ENTROP@414、PVT@459、HPIN@504、SPIN@621、TRNSP@724、DCST@793、FLASHN@852、VIT@921、ESPAR@1008、CRITX@1057 |
| C | `EVAP-i-COND - from COND5 2020-06-29/coilkg-vol.for` | B9492D74C596 | coilkg@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/DPHX1-June 27 2006.FOR` | B9A9A28E99FA | rdrop2@31、rdrop1@71、RBdrop@111、DPF_1X@178、DPF_2X@226、F_COEFF@333、DPAC@378 |
| C | `EVAP-i-COND - from COND5 2020-06-29/DPHX_Bends-2014.FOR` | 2F5917C4BB63 | DPFbd@5、DPB_1PB@55、DPB_2PB@102 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Hp7.for` | 199385282FFB | EFFNES@71、AIRHT5@143、HYDDIA@238、AIRPR@304、FINEF2@397、FEELIQ@448、FINCON@510、SPHDP1@568、DPBEND@661、DPBSPH@742、SPHTC@785、WATPR@909、EVDP@1003、EVDPMF@1087、HTCEV5@1112、HTEVJU@1152、HTEVBI@1271、EVTWST@1408、EVMFIN@1436、SURFTN@1462、OVLWET@1496、OVLWET2@1556 |
| C | `EVAP-i-COND - from COND5 2020-06-29/LUBKSB.FOR` | 1A669593F71E | LUBKSB@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/LUDCMP.FOR` | B635472F6505 | LUDCMP@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/My_csdd.for` | BA6D4A1CA9B3 | STIN@52、STIN1@141、STIN2@207、TPIN2@269、PXQIN@473、PXQWIN@560、TPIN@628、TPXIN@722、VISCON@775、HPentr@820 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Output 2006-08-18-volume.for` | 23C7323D9874 | OUTEV@20、OUTCD@293、OUTEV0@644 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Output 2014-08-24 - printout to evap-res.for` | 461F2C70FB76 | allres@50、resSI@137、resbt@232、result@331、COILRS@427、COILCD@534、COILCDx@612、COILRS0@685 |
| C | `EVAP-i-COND - from COND5 2020-06-29/proptb1-150.for` | AB4DC1511F6D | BBLPTH@60、BBLPTB@174、BBLTTB@273、TPINTB@411、PXQITB@723、PXQWTB@933、HPINTB@999、VITTB@1265、VCPTB@1474、VISCTB@1677、PXQWTT@1861、VCPTBL@1937 |
| C | `EVAP-i-COND - from COND5 2020-06-29/ridhx1.for` | 5A20C40ACFF9 | ridhx1@3 |
| C | `EVAP-i-COND - from COND5 2020-06-29/RLewis.for` | C4D36EABF5B2 | Rlewis@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Table71-150-old.for` | D04118799744 | INPUT5@40、RTABLE@67、RTABL1@204、WTABLE@325、TBLMTS@732、SATPOS@920、ITERATION@944 |
| C | `EVAP-i-COND - from COND5 2020-06-29/tairmw.for` | 0622DEED8965 | tairmv@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Trace71.for` | 3046222097B7 | FRACT2@45、BALFL1@98、BALFL2@314、BALFL5@484、BALFL6@631、TRACE7@790、MIXAIR@1078、DISTR4@1176、airpar@1376 |
| C | `EVAP-i-COND - from COND5 2020-06-29/trace8.for` | 0ECEAC86CB2A | TRACE8@1 |
| C | `EVAP-i-COND - from COND5 2020-06-29/util.for` | 85F1392AD3C0 | MOLWGT@37、MSSFRC@63、masspr@100、ITER2A@149、ITER3A@233、ITER4A@317、ITER5A@401、ITER6A@485、XQMASS@570、XQMOL@605 |
| C | `EVAP-i-COND - from COND5 2020-06-29/Various-Jan-20-05.for` | 73B0ACC2712E | tnbr@45、finht@117、PURE@169、UAFACT@248、PDROP@348、distrd@523、dcross@603、dpcross@657、crossdp@744 |
| C | `Refrig heat transfer/condensation/COMMON2-HAJAL.FOR` | 62DC14535D5E | PQFLSH2@2、VF_ALPHA@42、VF_ALPHA2@90、VF_ROAXEL@137、VF_LMe@169 |
| C | `Refrig heat transfer/condensation/HTCC_HAJAL.FOR` | 032AE35FE2C0 | HAJAL@3、HJ_PATTERN@118、GSTRT_HJ@203、GWAVY_HJ@225、GMIST_HJ@258、GBUBL_HJ@287、XQMIN_GWV_HJ@308、XQMIN_GMI_HJ@382、GEOMETRY_LMe@462、HTCC_HJ_PROF@496 |
| C | `Refrig heat transfer/condensation/HTCE_THOME.FOR` | A6261C888AB5 | KATTAN_MOD@2、JT_PATTERN@105、GSTRT_JT@200、GWAVY_JT@223、GMIST_JT@258、GBUBL_JT@287、FN_ANGST@308、FN_GEOMETRY@329、XQMAX_MIWV_JT@363、XQMIN_GMI_JT@419 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Airhtc.for` | A0146F3ED71D | PLAIN1@29、WAVY1@109、SLIT1@184、SLIT2@241、FLOUV1@324 |
| E | `EVAP-i-COND - from COND5 2020-06-29/airpr4.for` | DE6CC51DA339 | AIRPRx@17、prh2o@114、tdewpt@158、twetb@194、ITERin@235 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Bridge7a-evap.for` | 6CD37062485F | FSET@42、FFEST@83、BUBLT@114、BUBLP@201、HCVCPS@288、HCVCP2@352、ENTROP@414、PVT@459、HPIN@504、SPIN@621、TRNSP@724、DCST@793、FLASHN@852、VIT@921、ESPAR@1008、CRITX@1057 |
| E | `EVAP-i-COND - from COND5 2020-06-29/coilkg-vol.for` | B9492D74C596 | coilkg@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/DPHX1-June 27 2006.FOR` | B9A9A28E99FA | rdrop2@31、rdrop1@71、RBdrop@111、DPF_1X@178、DPF_2X@226、F_COEFF@333、DPAC@378 |
| E | `EVAP-i-COND - from COND5 2020-06-29/DPHX_Bends-2014.FOR` | 2F5917C4BB63 | DPFbd@5、DPB_1PB@55、DPB_2PB@102 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Hp7.for` | 199385282FFB | EFFNES@71、AIRHT5@143、HYDDIA@238、AIRPR@304、FINEF2@397、FEELIQ@448、FINCON@510、SPHDP1@568、DPBEND@661、DPBSPH@742、SPHTC@785、WATPR@909、EVDP@1003、EVDPMF@1087、HTCEV5@1112、HTEVJU@1152、HTEVBI@1271、EVTWST@1408、EVMFIN@1436、SURFTN@1462、OVLWET@1496、OVLWET2@1556 |
| E | `EVAP-i-COND - from COND5 2020-06-29/LUBKSB.FOR` | 1A669593F71E | LUBKSB@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/LUDCMP.FOR` | B635472F6505 | LUDCMP@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/My_csdd.for` | BA6D4A1CA9B3 | STIN@52、STIN1@141、STIN2@207、TPIN2@269、PXQIN@473、PXQWIN@560、TPIN@628、TPXIN@722、VISCON@775、HPentr@820 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Output 2006-08-18-volume.for` | 23C7323D9874 | OUTEV@20、OUTCD@293、OUTEV0@644 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Output 2014-08-24 - printout to evap-res.for` | 461F2C70FB76 | allres@50、resSI@137、resbt@232、result@331、COILRS@427、COILCD@534、COILCDx@612、COILRS0@685 |
| E | `EVAP-i-COND - from COND5 2020-06-29/proptb1-150.for` | AB4DC1511F6D | BBLPTH@60、BBLPTB@174、BBLTTB@273、TPINTB@411、PXQITB@723、PXQWTB@933、HPINTB@999、VITTB@1265、VCPTB@1474、VISCTB@1677、PXQWTT@1861、VCPTBL@1937 |
| E | `EVAP-i-COND - from COND5 2020-06-29/ridhx1.for` | 5A20C40ACFF9 | ridhx1@3 |
| E | `EVAP-i-COND - from COND5 2020-06-29/RLewis.for` | C4D36EABF5B2 | Rlewis@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Table71-150-old.for` | D04118799744 | INPUT5@40、RTABLE@67、RTABL1@204、WTABLE@325、TBLMTS@732、SATPOS@920、ITERATION@944 |
| E | `EVAP-i-COND - from COND5 2020-06-29/tairmw.for` | 0622DEED8965 | tairmv@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Trace71.for` | 3046222097B7 | FRACT2@45、BALFL1@98、BALFL2@314、BALFL5@484、BALFL6@631、TRACE7@790、MIXAIR@1078、DISTR4@1176、airpar@1376 |
| E | `EVAP-i-COND - from COND5 2020-06-29/trace8.for` | 0ECEAC86CB2A | TRACE8@1 |
| E | `EVAP-i-COND - from COND5 2020-06-29/util.for` | 85F1392AD3C0 | MOLWGT@37、MSSFRC@63、masspr@100、ITER2A@149、ITER3A@233、ITER4A@317、ITER5A@401、ITER6A@485、XQMASS@570、XQMOL@605 |
| E | `EVAP-i-COND - from COND5 2020-06-29/Various-Jan-20-05.for` | 73B0ACC2712E | tnbr@45、finht@117、PURE@169、UAFACT@248、PDROP@348、distrd@523、dcross@603、dpcross@657、crossdp@744 |
| E | `EVAPSubs/calhtr.for` | DD27A9D7CC37 | calhtr@1 |
| E | `EVAPSubs/EV July 27, 2015.for` | 617C03D83E40 | EVAPHX@62 |
| E | `EVAPSubs/EV3ph.for` | D4B3C8D500A3 | ev3ph@1 |
| E | `EVAPSubs/Evmode_c1.for` | 29198FA7AA93 | EVMODE@12、OUTEVxx@347 |
| E | `EVAPSubs/LUB1.FOR` | E08EF56DA716 | LUB1@1 |
| E | `EVAPSubs/lud1.FOR` | 9C4A4E69EDEF | LUD1@1 |
| E | `EVAPSubs/Mainev_7-01-2026.for` | D82C87DEFAE6 | MAINEV@2、HPSIM5@120、endnot@293、MENU@321、LISTherr@399 |
| E | `EVAPSubs/RdIsur.for` | BE499F38EC99 | RdIsur@2 |
| E | `EVAPSubs/Runev1.for` | 2EB5BD9C8445 | runev1@1 |
| E | `EVAPSubs/Runev2.for` | 7BA7DBC69938 | runev2@1 |
| E | `EVAPSubs/Runev24.for` | E00A5298FAB8 | runev24@1 |
| E | `EVAPSubs/Runev3.for` | 416024C436E9 | runev3@1 |
| E | `EVAPSubs/Runev31.for` | 175B173FC379 | runev31@1 |
| E | `EVAPSubs/Runev37.for` | C28F87855B2C | runev37@1 |
| E | `EVAPSubs/Runev4.for` | 9D21D8A7DC24 | runev4@1 |
| E | `EVAPSubs/Runev6.for` | 2A2F9254360C | runev6@1 |
| E | `EVAPSubs/Runev7.for` | 9E3A2835B92C | runev7@1 |
| E | `EVAPSubs/Runev8.for` | 09F951AB23B9 | runev8@1 |
| E | `EVAPSubs/supht.for` | 4E6E0FD8F006 | supht@1 |
| E | `EVAPSubs/yashar1.for` | 3CB51DE17837 | yashar1@1 |
| E | `evaporation/COMMON2014.FOR` | 77CD69234237 | PQFLSH2@19、HYPERGEOMETRIC@64、VF_ALPHA@83、VF_ROAXEL@112 |
| E | `evaporation/HTCE_THOME.FOR` | 6C1AED7E81D2 | KATTAN_MOD@2、JT_PATTERN@106、GSTRT_JT@199、GWAVY_JT@220、GMIST_JT@254、GBUBL_JT@282、FN_ANGST@302、FN_GEOMETRY@323、XQMAX_MIWV_JT@357、XQMIN_GMI_JT@412 |
