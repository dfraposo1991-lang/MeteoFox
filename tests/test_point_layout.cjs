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
let moved=0;
for(const [W,H] of [[1440,840],[393,852],[852,393],[320,640]])for(const [startX,startY] of [[.12,.5],[.85,.5],[.5,.1],[.5,.9]])for(const [endX,endY] of [[0,.5],[1,.5],[.5,0],[.5,1]]){
 let p={x:startX*W,y:startY*H},q=layout(p,{x:W,y:H},{x:185,y:130},8,22,{top:60,bottom:55});
 const side=q.side;let old={x:p.x+q.dx,y:p.y+q.dy};
 for(let i=1;i<=100;i++){
   const next={x:(startX+(endX-startX)*i/100)*W,y:(startY+(endY-startY)*i/100)*H};
   q=layout(next,{x:W,y:H},{x:185,y:130},8,22,{top:60,bottom:55},side);
   const a={x:next.x+q.dx,y:next.y+q.dy};
   assert.equal(q.side,side);assert(a.x>=7.99&&a.x+185<=W-7.99&&a.y>=7.99&&a.y+130<=H-7.99);
   assert(Math.hypot(a.x-old.x,a.y-old.y)<=Math.hypot(next.x-p.x,next.y-p.y)+.001);
   old=a;p=next;moved++;
 }
}
console.log('Continuous locked-side drag samples:',moved,'no jumps or clipped boxes');
