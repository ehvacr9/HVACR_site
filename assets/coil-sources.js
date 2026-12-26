// Primary papers for the implemented correlations. Geometry assumptions,
// transition rules and extrapolations are documented separately.
const paper=(name,title,link)=>({name,title,url:link.startsWith("10.")?"https://doi.org/"+link:link});
export const studies={
  plain:paper("Wang、Chi、Chang (2000)","Heat transfer and friction characteristics of plain fin-and-tube heat exchangers, part II: Correlation","10.1016/S0017-9310(99)00333-6"),
  waveJ:paper("Wang、Jang、Chiou (1999)","A heat transfer and friction correlation for wavy fin-and-tube heat exchangers","10.1016/S0017-9310(98)00288-9"),
  waveF:paper("Wang、Hwang、Lin (2002)","Empirical correlations for heat transfer and flow friction characteristics of herringbone wavy fin-and-tube heat exchangers","10.1016/S0140-7007(01)00049-4"),
  slitJ:paper("Wang、Lee、Sheu (2001)","A comparative study of compact enhanced fin-and-tube heat exchangers","10.1016/S0017-9310(01)00011-4"),
  slitF:paper("Kim & Jacobi (2000)","Condensate Accumulation Effects on the Air-Side Thermal Performance of Slit-Fin Surfaces · ACRC CR-26","https://fileserver-az.core.ac.uk/download/pdf/4822512.pdf"),
  louver:paper("Wang、Lee、Chang、Lin (1999)","Heat transfer and friction correlation for compact louvered fin-and-tube heat exchangers","10.1016/S0017-9310(98)00302-0"),
  shah:paper("Shah (1979)","A general correlation for heat transfer during film condensation inside pipes","10.1016/0017-9310(79)90058-9"),
  traviss:paper("Traviss 等 (1973)","Forced Convection Condensation Inside Tubes: A Heat Transfer Equation for Condenser Design · ASHRAE Transactions 79(1)","https://ashrae.org/File%20Library/Technical%20Resources/Authoring%20Tools/ASHRAE%20Indexes/Indexes_1959-1976.pdf#page=125"),
  jung:paper("Jung 等 (1989)","A study of flow boiling heat transfer with refrigerant mixtures","10.1016/0017-9310(89)90057-4"),
  gw:paper("Gungor–Winterton (1987)","Simplified general correlation for saturated flow boiling and comparisons of correlations with data","https://pascal-francis.inist.fr/vibad/index.php?action=getRecordDetail&idt=8366451"),
  msh:paper("Müller-Steinhagen & Heck (1986)","A simple friction pressure drop correlation for two-phase flow in pipes","10.1016/0255-2701(86)80008-3"),
  homogeneous:paper("McAdams 等 (1942)","Vaporization Inside Horizontal Tubes—II Benzene-Oil Mixtures","10.1115/1.4019013"),
  bend:paper("Domanski & Hermes (2008)","An improved correlation for two-phase pressure drop of R-22 and R-410A in 180° return bends","10.1016/j.applthermaleng.2007.06.034")
};

export function modelNames(s,pressureAir){
  const key=s.refHeat??(s.mode==="evap"?"jung":"shah");
  const drop=s.refDrop==="homogeneous"?"均相流 · "+studies.homogeneous.name+" / Blasius":studies.msh.name;
  const {heat,loss,basis}=pressureAir.sources;
  const branch=pressureAir.factor.branch;
  return [heat,loss+(branch?" · "+branch:"")+" · Kays–London "+basis.label,studies[key].name,drop];
}
