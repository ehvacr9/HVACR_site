// Test fixtures only. No sample overwrites a user's geometry or routing.
// COND12n.dat / .opc, Results/COND.RES fixed mass. 89.2 standard m³/min
// ridhx1.for: use input density 1.199782, not the printed 1.204 basis.
// converted to actual m³/h at this inlet with CoolProp dry-air specific volume.
export const cond12={
  mode:"dew",fluid:"R32",rows:2,across:20,paths:3,id:7.72,od:8.33001,pt:25.4,pl:15.875,
  length:2045,fp:1.1545,th:.1143,kf:221.569,kt:386.013,styleFin:"slit",
  air:27.611099,atm:101.419998,rh:60,sat:45,sh:20.5,mass:305.27428/3600,flow:5586.65540977625,
  routing:"network",ncuts:8,routes:`26 25 24 23 22 21 1 2 3 4 5 6
32 31 30 29 28 27 7 8 9 10 11 12
33 34 35 36 37 38 18 17 16 15 14 13
19 39 20 40`
};

// EVAP6n.dat / .opc. Enter paths in flow order, store IFROM upstream links.
export const evap6={
  mode:"evap",commonInlet:true,fluid:"R32",rows:3,across:16,paths:2,id:9.22,od:10.01,pt:25.4,pl:22.23,
  length:454,fp:2.004,th:.2032,kf:221.6,kt:386.001,styleFin:"wave",
  air:26.6667,atm:101.324997,rh:50,sat:8,xin:.21,mass:150/3600,flow:932.9762606447857,
  airProfile:"413.709991 10.005\n0.7 1.87\n205.2 0.79\n298.5 1.37\n412.4 1.69",
  routing:"network",balance:"balfl2",ncuts:1,routes:`24 40 39 23 7 8 9 25
42 41 38 37 21 22 6 5 4 20 36 35 34 33 17 18 19 3 2 1
10 11 26 43 44 45 28 27 12 13 29 46 47 48 32 31 30 14 15 16`
};
