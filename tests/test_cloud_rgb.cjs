const assert=require('node:assert/strict'),fs=require('node:fs');
const box={window:{}};new Function('window',fs.readFileSync('meteofox_grid.js','utf8'))(box.window);
const {cloudCompositeRgb:mix,cloudCompositeColors:colors}=box.window.MeteoFoxGrid;
const palette=Array.from(colors,c=>parseInt(c.slice(1),16)||0);
const channel=(r,shift)=>r>>shift&255;
const reference=(l,m,h)=>{
 const [[a,i],[b,j],[c,k]]=[[l,1],[m,2],[h,4]].sort((a,b)=>b[0]-a[0]);
 if(!a)return 0;
 return [16,8,0].reduce((r,s)=>r|(Math.round(((a-b)*channel(palette[i],s)+(b-c)*channel(palette[i|j],s)+c*channel(palette[7],s))/a)<<s),0);
};
for(const value of [.001,.1,.25,.5,1]) for(let mask=0;mask<8;mask++)assert.equal(mix(mask&1?value:0,mask&2?value:0,mask&4?value:0),palette[mask],`anchor ${value} ${mask}`);
let max=0;for(let l=0;l<=100;l++)for(let m=0;m<=100;m++)for(let h=0;h<=100;h++){
 const r=mix(l/100,m/100,h/100),expected=reference(l/100,m/100,h/100);
 for(const shift of [16,8,0])max=Math.max(max,Math.abs(channel(r,shift)-channel(expected,shift)));
}
assert(max<=1);console.log('1,030,301 combinations match independent mathematical reference within one RGB level, seven exact anchors.');

const html=fs.readFileSync('mapa.html','utf8'),worker=fs.readFileSync('meteofox_forecast_worker.js','utf8');
assert.ok(html.includes('cloudMix(low,mid,high)')&&worker.includes('cloudMix(low,mid,high)'));
assert.ok(html.includes("cloudMask.join(',')"));
for(const code of [html,worker])assert.ok(code.includes('return 1-(1-low)*(1-mid)*(1-high);'));
for(let i=0;i<1000;i++){
 const a=.1+i*.0007,b=.25,c=.4;
 const next=mix(a+1e-6,b,c),prev=mix(a,b,c);
 for(const shift of [16,8,0])assert(Math.abs(channel(next,shift)-channel(prev,shift))<=1);
}
console.log('Masks, alpha and continuity preserved.');
