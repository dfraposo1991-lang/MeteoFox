const assert=require('node:assert/strict'),fs=require('fs');
const s=fs.readFileSync('mapa.html','utf8'),start=s.indexOf('function mfForecastBoxLayout('),end=s.indexOf('function installForecastBoxPosition',start);
const layout=eval('('+s.slice(start,end).trim()+')');let tested=0;
for(const [W,H] of [[1440,840],[393,852],[852,393],[320,640]])for(const [w,h] of [[185,130],[250,180]])for(const [x,y] of [[1,1],[W-1,1],[W-1,H-1],[1,H-1],[W/2,1],[W/2,H-1],[W/2,H/2]]){
 const q=layout({x,y},{x:W,y:H},{x:w,y:h},8,22,{top:60,bottom:55});
 const l=x+q.dx,t=y+q.dy;assert(l>=7.99&&l+w<=W-7.99&&t>=7.99&&t+h<=H-7.99,JSON.stringify({W,H,w,h,x,y,q,l,t}));
 const tx=x+q.len*Math.cos(q.angle*Math.PI/180),ty=y+q.len*Math.sin(q.angle*Math.PI/180);
 assert(tx>=l-.001&&tx<=l+w+.001&&ty>=t-.001&&ty<=t+h+.001);
 assert(Math.min(Math.abs(tx-l),Math.abs(tx-l-w),Math.abs(ty-t),Math.abs(ty-t-h))<.001);
 tested++;
}
console.log('Point box layouts:',tested,'all inside viewport, leader exact');
