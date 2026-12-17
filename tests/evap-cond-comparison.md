# EVAP-COND 5.0 原始碼核對與重跑方式

本紀錄取代先前僅依 CHM 的比對。來源為下載的 EVAP-COND-main，不含本機安裝目錄的舊 RES。基準為下載包預存輸出，未重新編譯 Fortran。兩個 vfproj 各有 13 個 REFPROP 來源檔缺失，包含 REFPROP.FOR、SAT_SUB.FOR、TRNSP.FOR、FLSH_SUB.FOR。網站使用 CoolProp，無法據此宣稱相同物性或數值等效。

## 檔案結構與呼叫路徑

- README.md、Documentation/ 的完整 README 和安裝說明。Graphical User Interface and Installation/ 是 GUI 與安裝封裝。Help Menu/ 是說明工程。
- FORTRAN COND Simulator/ 和 FORTRAN EVAP Simulator/ 均有 FORTRAN files/ 和 VS 專案。以 FORTRAN_COND_VS_PROJECT/COND5.0/COND5.0.vfproj、FORTRAN_EVAP_VS_Project/EVAP5.0/EVAP5.0.vfproj 所列來源為準，排除舊版副本及 __genmod.f90 介面。
- COND 入口 MAINCD-2026-07-01.for → cdmode_d.for → Cond_1000_July_2018.for 的 CONDHX。相區計算見 supht.for、phase2 4-9-05.for 的 phase4、liqph.for。
- EVAP 入口 Mainev_7-01-2026.for → Evmode_c1.for、Runev*.for → EV July 27, 2015.for、EV3ph.for。
- 共用 ridhx1.for 讀 HX，Trace71.for 的 BALFL6 處理分流，proptb1-150.for、Table71-150-old.for 及 REFPROP 處理物性。HX/*.opc 為工況，*.dat 為尺寸與接管，*.vel 為風場。TABLE/ 為冷媒表。
- JS 主入口 assets/coil-model.js 的 solve 供表單與 worker 使用。solveCondenserNetwork、solveSubcooling 供含接管資料的基準腳本使用，並未讓一般表單自動假設 COND12n 接管。

## 核對清單

網站內部採 m、Pa、J、W、kg/s。尺寸 mm 除 1000，壓力 kPa 乘 1000，質量 kg/h 除 3600，材料 kW/(m K) 乘 1000。標準空氣 m³/min 乘 1.199782/60 換 kg/s，表單仍輸入實際 m³/h。下列舊基準曾採 SI.RES 顯示值 88.9 m³/min。現在 COND12n 依 .dat 讀取 89.199997 m³/min，輸入與報表的標準密度不同。見 [移植分析第 15 節](evap-cond-rea.md)。

### 空氣

- ridhx1.for 64–68 讀取 IFIN、ISUR 及等效圓直徑。每管 Af = 2L/Fp (Pt Pl − πDo²/4)，Apo = πDo L(1−δ/Fp)，Ao = Af + Apo。原網站誤用 Dc 計算表面積。Hp7.for HYDDIA 取五列管數最大與最小，H = (Nmax−0.25)Pt，最大等於最小時再加 0.5Pt，水力直徑為 4Ac Nr Pl/Ao，此處堵塞直徑用 Do。
- Airhtc.for 的 j 使用另一個截面。Dc = Do + 2δ，每管 Ac = (Pt−Dc)L(1−δ/Fp) AoCor，G = m_air/Ac，Re = G Dc/μ，h = j G cp/Pr^0.66667。網站 AoCor 為 1，移除對角通道取小值。Hp7.for AIRPR 的輸運多項式與四種 j 的完整係數見 assets/coil-correlations.js 的 airFilm、colburn。
- PLAIN1 單排 0.018（原 0.108），多排 0.086。WAVY1 的 PD/XF = 1.08/4.58。SLIT2 的 SS/SH = 2.2/0.99，Nr > 2 且 Re ≤ 700 走低速式，其餘 J5 含 24.2028√(Nr/Re)。FLOUV1 的 SLH/SLP = 1.4/2.4，以 Re 1000 分段。
- Hp7.for FINEF2 取 X=Pt/2、Y=√(X²+Pl²)/2、M=min(X,Y)、B=max(X,Y)/M、R=Do/2、r=1.27M√(B−0.3)/R。z=√(2h/(kf δ))R(r−1)(1+0.35 ln r)，ηf=tanh(z)/z，ηo=1−Af(1−ηf)/Ao。原網站假定 X 較小。FINCON 用英寸、FPI 和 5.678263×1.6 換算至 W/(m² K)。OVLWET 加接觸熱阻與平均管壁面積。
- EV July 27, 2015.for 478–481、846–862、1120–1145 以 HFGWT=max(0,hfg(ωin−ωwall)/(0.85 cp(Tin−Twall))) 修正 h，再算鰭效率。顯熱 = m cp ΔT，潛熱 = m hfg Δω。網站只用修正後的鰭效率配合飽和焓差，未完整重現水膜、逐排濕度與外迭代。
- 未在主求解路徑找到空氣總壓降或 SI.RES 對應值。網站另列 ΔPa=f(Ao/Ac)G²/(2ρ) 平片估算，其他片型亦無驗證。

### 冷媒

- Hp7.for SPHTC，Re < 2000 用 Nu=4.364，其餘 0.023 Re^0.8 Pr^0.4，ISUR=2 紊流再乘 1.9。取代原 3.66 與 2300–4000 過渡。
- HTCEV5 依組分數選 HTEVJU 或 HTEVBI。純流體平均乾度 x，Xtt=((1−x)/x)^0.9 √(ρv/ρl)(μl/μv)^0.1。Bo=|Δx|Di/(4L)，q=ṁ hfg |Δx|/(πDiL)。|Δx|<0.001 用 3.22 hLO/Xtt^0.3。其餘用 N hSA + 2.37(0.29+1/Xtt)^0.85 hLO(1−x)^0.8。Xtt<1 時 N=4048 Xtt^1.22 Bo^1.13，否則 2−0.1 Xtt^(−0.28) Bo^(−0.33)。hSA 係數 207、指數 0.745、0.581、0.533，氣泡直徑係數 0.0146×35。內螺紋倍率 1.9(G/350)^(−0.32)。EV3ph.for 252–260 以 0.8 為中心重算，再線性銜接飽和氣體。
- HTEVBI 使用相組成、CME、CUN 與各組分 PHI。網站未實作該支線或選配 Thome。改以純流體近似、前段熱通量預測乾度差，表面張力用 CoolProp，原 SURFTN 用 5.7 kB Tc (NA/Vc)^(2/3)|1−T/Tc|^1.26。
- cdset.txt 選 2。Condsub.for HTCCON2 為 hLO[(1−x)^0.8+3.8 x^0.76(1−x)^0.04/Pr^0.38]，此處 Pr=P/Pcrit。x<0.1 與 x>0.95 分別向液、氣單相插值，內螺紋另乘 CDMFIN 二次式，下限 1.3。完整多項式見 cdFin。Shah 無流型判別，選項 1 Travis 與 3 HTCC_HAJAL.FOR 的分層、波狀等流型未移植。
- DPHX1-June 27 2006.FOR 的 F_COEFF 501 為 Fanning 0.079 Re^(−0.25)，Darcy 為 0.316 Re^(−0.25)。DPF_2X 以平均乾度套 [A+2x(B−A)](1−x)^(1/3)+Bx³，A、B 是總通量下液、氣梯度。內螺紋 Dh=0.629(Di+0.2)−0.162 mm，兩相倍率 (Di/Dh)^1.25，單相倍率 max(1,0.83(Di/Dh)^1.25)。EVAP 呼叫 DPAC，ΔP=G²(vout−vin) Pa，COND 主路徑未見此呼叫。
- RBdrop → DPHX_Bends-2014.FOR DPFbd。x<10⁻⁵ 或 x>0.99999 以管中心距 cc 作直管長，兩相用光管梯度乘 πcc/2 及 0.0065(GxDi/μv)^0.54(1/x′−1)^0.21(ρl/ρv)^0.34(cc/Di)^(−0.67)，x′ 限 0.01–0.995。一般表單假設 cc=Pt，仍可手動選 K。未重現每隔一彎的內螺紋判定。

### 迭代差異

COND 的空氣物性取進出口均溫，phase4 在平均壓力和平均焓查物性。Hp7.for EFFNES 以 IC=1 等溫或 IC=2 交叉流處理。COND 第 13 次起主判準為前次壓差 <1 kPa、此次 <0.5 kPa、當次與前次相對焓差分別 <0.002、0.005。EVAP 第 10 次起前次壓差 ≤2 kPa、此次 ≤max(0.6 kPa,0.005ΔP)，前次焓差 <1 kJ/kg、此次 <max(0.2 kJ/kg,0.003Δh)。原碼另有退場條件。

網站表單等長均流，逐管入口更新壓力，管內再分段，各段同進風。冷凝網路 API 支援多入口一次匯流，以壓降平方根調整分流，逐排鄰管混風，未複製完整 BALFL6。cdmode_d.for 目標過冷焓差小於 0.25cp，網站採有界割線法替代 ITER4A。未涵蓋任意分合流、多區段與 EVAP 網路平衡。

## 可重現測試

在專案根目錄以 Node 24 執行。下載包不隨網站散布。

```powershell
$d = Join-Path $HOME 'Downloads\EVAP-COND-main\EVAP-COND-main'
node tests/cond12n.mjs $d
node tests/cond12n.mjs $d --fixed
node tests/evap6n.mjs $d
```

COND12n 採 R32、切縫片、40 管、三支路匯流。基準取 Results/SI.RES 的盤管熱量，排除 100 W 風機，流量與過冷度取 COND.RES。指定過冷度從 250 kg/h 起算，固定流量直接使用基準解。

|量|NIST|反求 5 K|固定流量|
|---|---:|---:|---:|
|冷媒 kg/h|305.274|306.689|305.274|
|換熱 kW|23.346|23.480|23.429|
|風機前出風 °C|40.4|40.559|40.525|
|空氣壓降 Pa|缺|19.43|19.43|
|冷媒出口 °C|37.9|37.754|37.433|
|冷媒出口 kPa|2658.8|2656.879|2659.071|
|冷媒壓降 kPa|136.1|137.902|135.710|
|過冷 K|5.036|5.123|5.479|

EVAP6n 讀取 TABLE/table.evp 的 R32、波浪片和入口條件，兩等長迴路近似原接管，7.234 kW，出風 11.226 °C、92.53% RH，空氣壓降估算 21.95 Pa，冷媒出口 6.632 °C、1000.23 kPa，乾度 0.7864，壓降 42.35 kPa。EVAP5.0 無對應 RES，只做試算與守恆檢查。
