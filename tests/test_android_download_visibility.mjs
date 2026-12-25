import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

function visible(page,{ua,platform,apkClass=false,standalone=false}){
 const source=read(page);
 const code=source.match(/<script id="mf-android-browser-download">([\s\S]*?)<\/script>/)[1];
 const link={style:{display:'none'}};
 vm.runInNewContext(code,{navigator:{userAgent:ua,...(platform?{userAgentData:{platform}}:{})},
   document:{getElementById:id=>{assert.equal(id,'mfAndroidAppDownload');return link;},
             documentElement:{classList:{contains:()=>apkClass}}},
   window:{matchMedia:q=>({matches:standalone})}});
 return link.style.display!=='none';
}
const android='Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/133.0.0.0 Mobile Safari/537.36';
const webview='Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP3A; wv) AppleWebKit/537.36 Version/4.0 Chrome/133.0.0.0 Mobile Safari/537.36';
for(const page of ['mapa.html','index.html']){
 test(page+': Android browser only, desktop, iOS and installed WebView hidden',()=>{
  assert.equal(visible(page,{ua:android}),true);
  assert.equal(visible(page,{ua:'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',platform:'Windows'}),false);
  assert.equal(visible(page,{ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'}),false);
  assert.equal(visible(page,{ua:webview,platform:'Android'}),false);
  assert.equal(visible(page,{ua:android,apkClass:true}),false);
  assert.equal(visible(page,{ua:android,standalone:true}),false);
  assert.match(read(page),/id="mfAndroidAppDownload"[^>]+style="[^"]*display:none/);
 });
}
test('map link is inside the existing expandable panel, not meteorological legends or toolbar',()=>{
 const map=read('mapa.html');
 assert.match(map,/id="mapControlsPanel" hidden><a id="mfAndroidAppDownload" href="https:\/\/meteofox\.pt\/app\//);
 assert.equal((map.match(/href="https:\/\/meteofox\.pt\/app\/"/g)||[]).length,1);
 assert.doesNotMatch(map.slice(map.indexOf('id="mapLegends"'),map.indexOf('</aside>',map.indexOf('id="mapLegends"'))),/meteofox\.pt\/app/);
 assert.match(map,/function observationBlock\(/);
});
test('public app page remains in sitemap; no request is added to weather page',()=>{
 assert.match(read('sitemap.xml'),/<loc>https:\/\/meteofox\.pt\/app\/<\/loc>/);
 for(const page of ['mapa.html','index.html']){
  const code=read(page).match(/<script id="mf-android-browser-download">([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(code,/fetch\(|XMLHttpRequest/);
 }
});
