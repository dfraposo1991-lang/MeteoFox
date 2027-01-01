import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
const next=read('mapa.html'),base=next;
const part=(s,a,b)=>s.slice(s.indexOf(a),s.indexOf(b));
const code=part(next,'// BEGIN MF_POINT_LEGEND','// END MF_POINT_LEGEND');
const css=part(next,'/* BEGIN MF_POINT_LEGEND','/* END MF_POINT_LEGEND */')+'/* END MF_POINT_LEGEND */\n';
const cloud=part(next,'const pointCloudStyles=','const pointCloudAltitudes=');
const open=part(next,'async function openForecastPointMeteogram(','appMap.on(\'click\',event=>{');
const icon=base.match(/<button id="showLegends"[^>]*>([\s\S]*?)<\/button>/)[1];
test('operational HTML parses; legend is outside the graph and has responsive bounds',()=>{
 assert.ok(css.includes('100dvw')&&css.includes('100dvh')&&css.includes('overflow:auto'));
 assert.ok(code.includes("panel.showModal()"));
 assert.ok(open.includes("actions.append(footer,legend.button,size,close)"));
 for(const m of next.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g))if(!/\bsrc\s*=|type\s*=\s*["'](?:application\/ld\+json|module)["']/.test(m[1]))new vm.Script(m[2]);
});
const sizeCode=part(next,'function setupMeteogramSize(','const mfSimpleSize=');
const doc={activeElement:null};
const mk=tag=>({tag,children:[],textContent:'',style:{},listeners:{},attributes:{},isConnected:true,open:false,className:'',
 setAttribute(k,v){this.attributes[k]=v},getAttribute(k){return this.attributes[k]},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items},
 addEventListener(k,f){(this.listeners[k]??=[]).push(f)},fire(k,args={}){for(const f of this.listeners[k]??[])f({target:this,...args})},
 showModal(){this.open=true},close(){this.open=false;this.fire('close')},focus(){doc.activeElement=this},getBoundingClientRect(){return {left:20,top:20,right:300,bottom:400}},
 classList:{values:new Set(),toggle(k,force){if(force===undefined)force=!this.values.has(k);if(force)this.values.add(k);else this.values.delete(k);return force},remove(k){this.values.delete(k)},contains(k){return this.values.has(k)}},querySelector(){return null}});
doc.createElement=mk;doc.getElementById=id=>{assert.equal(id,'showLegends');return {innerHTML:icon}};doc.documentElement=mk('html');doc.documentElement.lang='pt';doc.body=mk('body');
const ctx=vm.createContext({document:doc,window:{}});
vm.runInContext(cloud+'\n'+code+'\n'+sizeCode+'\n'+open,ctx);
const make=vm.runInContext('createPointMeteogramLegend',ctx);
const flatten=n=>[n,...n.children.flatMap(flatten)];
test('matches existing icon, exact symbols, colors, and units; native modal opens/closes without changing the table',()=>{
 const {button,panel}=make(),nodes=flatten(panel),text=nodes.map(n=>n.textContent).join('\n');
 assert.equal(button.innerHTML,icon);assert.equal(button.attributes['aria-haspopup'],'dialog');assert.equal(button.attributes['aria-controls'],panel.id);assert.equal(panel.open,false);
 for(const s of ['Perfil de nuvens','Nuvens e visibilidade','Meteorologia à superfície','Isotérmica de 0 °C','Potencial de convecção profunda','T','BN','NB / NM / NA','NCD','—','G25–44','G45+','Prec. 3h','❄','1–5 km','0–1 km','T tem prioridade sobre BN.'])assert.ok(text.includes(s),s);
 assert.deepEqual(nodes.filter(n=>n.className==='mf-point-legend-chip').map(n=>n.style.background),[
  'linear-gradient(90deg,rgba(67,156,147,0.53),rgba(15,83,79,0.98))',
  'linear-gradient(90deg,rgba(78,158,218,0.49),rgba(18,78,149,0.95))',
  'linear-gradient(90deg,rgba(228,150,78,0.1),rgba(228,150,78,0.25))'
 ]);
 assert.ok(nodes.some(n=>n.innerHTML?.includes('stroke="#b71c1c" stroke-width="2.2" stroke-dasharray="6 4"')));
 assert.ok(nodes.some(n=>n.innerHTML?.includes('stroke-dasharray="4 4"')));
 button.fire('click');assert.equal(panel.open,true);assert.equal(button.attributes['aria-expanded'],'true');
 const close=nodes.find(n=>n.className==='mf-point-legend-dismiss');
 close.fire('click');assert.equal(panel.open,false);assert.equal(button.attributes['aria-expanded'],'false');assert.equal(doc.activeElement,button);
 button.fire('click');panel.fire('click',{clientX:25,clientY:45});assert.equal(panel.open,true);
 panel.fire('click',{clientX:5,clientY:10});assert.equal(panel.open,false);
});
test('header appends new button between RUN and X, panel outside the chart, new request closes old overlay',()=>{
 vm.runInContext("let pointDialogRequest=0,pointDialog; const convectionPair=()=>Promise.resolve(null),pointMeteogramProducts=['rain'],loadPointMeteogramProduct=()=>new Promise(()=>{});",ctx);
 vm.runInContext("openForecastPointMeteogram({lat:47.13,lng:3.911})",ctx);
 const parent=doc.body.children[0],actions=parent.children[0].children[1],panel=parent.children[2];
 assert.deepEqual(actions.children.map(n=>n.className),['mf-point-run','mf-point-legend-button','mf-meteo-size','mf-point-close']);
 assert.equal(panel.className,'mf-point-legend-dialog');assert.equal(parent.open,true);assert.equal(panel.open,false);
 actions.children[1].fire('click');assert.equal(panel.open,true);
 // Native dialog close (including Escape) must reset the toggle and retain parent.
 panel.close();assert.equal(parent.open,true);assert.equal(actions.children[1].attributes['aria-expanded'],'false');
 assert.equal(actions.children[2].attributes['aria-expanded'],'false');
 actions.children[2].fire('click');assert.equal(actions.children[2].attributes['aria-expanded'],'true');assert.equal(parent.classList.contains('mf-meteo-expanded'),true);
 actions.children[2].fire('click');assert.equal(actions.children[2].attributes['aria-expanded'],'false');assert.equal(parent.classList.contains('mf-meteo-expanded'),false);
 actions.children[3].onclick();assert.equal(parent.open,false);
});
test('all 28 new strings are resolved by the existing nine-language system; codes unchanged',()=>{
 const source=read('meteofox_language.js');
 const phrases=["Legendas do meteograma", "Perfil de nuvens", "Condições próximas da saturação em água", "Condições compatíveis com saturação em gelo", "Indício fraco de nuvens, fase indeterminada", "Isotérmica de 0 °C", "Potencial de convecção profunda", "Altitudes em pés acima do terreno (ft AGL). A intensidade das cores representa a força do sinal, não uma probabilidade calibrada.", "Nuvens e visibilidade", "Teto estimado de nuvens, em ft AGL", "Base provável de nuvens, em ft AGL", "Cobertura de nuvens baixas, médias e altas (%)", "Sem nuvens detetadas", "Sem indicação disponível", "Visibilidade reduzida (GFS)", "Visibilidade muito reduzida (GFS)", "Teto entre 500 e 1499 ft", "Teto inferior a 500 ft", "T tem prioridade sobre BN. Toca na célula de nuvens ou visibilidade para consultar os detalhes disponíveis.", "Meteorologia à superfície", "Temperatura a 2 m (°C)", "Sentido do vento; direção de origem em graus no detalhe", "Vento em nós", "Rajadas de 25 a 44 kt", "Rajadas a partir de 45 kt", "Precipitação acumulada (mm/3 h)", "Neve em mm de equivalente em água", "Horas de validade em UTC. Toca no perfil para ler a temperatura, a humidade e o potencial experimental de gelo, quando disponível."];
 for(const locale of ['pt','en','es','fr','de','it','ru','uk','zh']){
  const c=vm.createContext({localStorage:{getItem:()=>locale},document:{documentElement:{},addEventListener(){}},window:{}});
  vm.runInContext(source,c);
  const translate=c.window.MeteoFoxLanguage.translate;
  for(const pt of phrases)assert.ok(translate(pt));
  if(locale==='pt')assert.equal(translate('Legendas do meteograma'),'Legendas do meteograma');
  else assert.notEqual(translate('Legendas do meteograma'),'Legendas do meteograma');
  for(const x of ['T','BN','NB / NM / NA','NCD','—','G25–44','G45+','1–5 km','0–1 km','❄'])assert.equal(translate(x),x);
 }
});

