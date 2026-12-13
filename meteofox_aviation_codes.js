// Minimum visibility (metres) and ceiling (feet AGL), best category first.
const MILITARY_SCALE=[
 ['BLU','#2563eb',8000,2500],
 ['WHT','#ffffff',5000,1500],
 ['GRN','#16803c',3700,700],
 ['YLO','#facc15',1600,300],
 ['AMB','#f59e0b',800,200],
 ['RED','#dc2626',0,0]
];
const flightColors={VFR:'#16803c',MVFR:'#2563eb',IFR:'#dc2626',LIFR:'#9333ea'};
function aviationCodeBadges(category){
 const badge=(name,code,color)=>'<span class="aviation-code" title="'+name+'" aria-label="'+name+': '+code+'" style="border-left-color:'+color+'">'+code+'</span>';
 return '<div class="aviation-codes">'+badge('Military Colour Code',category.code,category.color)+badge('Flight Category',category.flight,flightColors[category.flight]||'#89939e')+'</div>';
}
for(const legend of document.querySelectorAll('[data-aviation-scale]')){
 const military=legend.dataset.aviationScale==='military';
 const rows=military?MILITARY_SCALE.map(([code,color,vis,clg])=>[vis,code,color,clg||'Surf.']):[
  ['> 5','VFR',flightColors.VFR,'> 3000'],
  ['3–5','MVFR',flightColors.MVFR,'1000–3000'],
  ['1–<3','IFR',flightColors.IFR,'500–<1000'],
  ['< 1','LIFR',flightColors.LIFR,'< 500']
 ];
 const body=legend.createTBody();
 for(const [vis,code,color,clg] of rows){
  const row=body.insertRow();
  row.insertCell().textContent=vis;
  const swatch=row.insertCell();
  swatch.textContent=code;
  swatch.style.backgroundColor=color;
  swatch.style.color=['WHT','YLO','AMB'].includes(code)?'#172532':'white';
  row.insertCell().textContent=clg;
 }
}
