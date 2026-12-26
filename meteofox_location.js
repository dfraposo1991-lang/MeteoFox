/* Localização da Síntese: apenas no dispositivo, sem geocodificação remota. */
(function(root, factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MeteoFoxLocation=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const A=[-49,19,22.5,50.5],B=[-10,-6,36.9,42.2];
  function valid(lat,lon){return Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=180;}
  function within(lat,lon,b){return valid(lat,lon)&&lon>=b[0]&&lon<=b[1]&&lat>=b[2]&&lat<=b[3];}
  function area(lat,lon){return within(lat,lon,B)?'B':within(lat,lon,A)?'A':null;}
  function ringContains(r,x,y){
    let inside=false;
    for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
      const xi=r[i],yi=r[i+1],xj=r[j],yj=r[j+1];
      if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
    }
    return inside;
  }
  function name(data,lat,lon){
    if(!valid(lat,lon)||data?.version!==1||data.scale!==1000||!Array.isArray(data.regions))return null;
    const x=lon*data.scale,y=lat*data.scale;
    for(const [label,b,polys] of data.regions){
      if(x<b[0]-1||y<b[1]-1||x>b[2]+1||y>b[3]+1)continue;
      if(polys.some(p=>ringContains(p[0],x,y)&&!p.slice(1).some(r=>ringContains(r,x,y))))return label;
    }
    return null;
  }
  function distance(a,b){
    const rad=Math.PI/180,dy=(b.lat-a.lat)*rad,dx=(b.lon-a.lon)*rad;
    const v=Math.sin(dy/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dx/2)**2;
    return 6371*2*Math.atan2(Math.sqrt(Math.max(0,v)),Math.sqrt(Math.max(0,1-v)));
  }
  // The forecast provider only needs approximate coordinates (1 km), rather
  // than the device's exact GPS readings, for these model resolutions.
  function forecastPoint(lat,lon){if(!valid(lat,lon))return null;return {lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100};}
  return {area,valid,name,distance,forecastPoint};
});
