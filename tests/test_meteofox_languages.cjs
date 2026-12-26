const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('meteofox_language.js','utf8');
const english=JSON.parse(source.slice(source.indexOf('const english = {')+16,source.indexOf('\n};',source.indexOf('const english = {'))+2));
const rows=JSON.parse(source.slice(source.indexOf('const additionalTranslations = {')+'const additionalTranslations = '.length,source.lastIndexOf('\n};')+2));
const codes=['es','fr','de','it','ru','uk','zh'];
assert.deepEqual(Object.keys(rows).sort(),Object.keys(english).sort());
for(const [key,translations] of Object.entries(rows)){
 assert.equal(translations.length,7,key);
 for(const t of translations){
  assert.ok(typeof t==='string'&&t.trim(),key);
  assert.deepEqual(t.match(/\d+/g)||[],key.match(/\d+/g)||[],key+' -> '+t);
 }
}
function engine(code){
 const d={documentElement:{},addEventListener(){}},window={};
 vm.runInNewContext(source,{document:d,window,localStorage:{getItem:()=>code}});
 return [d.documentElement.lang,window.MeteoFoxLanguage.translate];
}
const langs=[['pt','pt-PT','A minha localização'],['en','en-GB','My location'],...codes.map((code,i)=>[code,['es-ES','fr-FR','de-DE','it-IT','ru-RU','uk-UA','zh-CN'][i],rows['A minha localização'][i]])];
for(const [code,locale,expected] of langs){
 const [lang,t]=engine(code);
 assert.equal(lang,locale);
 assert.equal(t('A minha localização'),expected);
 assert.equal(t('TAF LPPT 261100Z 2612/2718 CAVOK'),'TAF LPPT 261100Z 2612/2718 CAVOK');
 assert.equal(t('METAR LPMT 261100Z 05005KT CAVOK 11/07 Q1034'),'METAR LPMT 261100Z 05005KT CAVOK 11/07 Q1034');
 assert.equal(t('Tabela de cores'),code==='pt'?'Tabela de cores':code==='en'?english['Tabela de cores']:rows['Tabela de cores'][codes.indexOf(code)]);
 if(code!=='pt')for(const [key,entry] of Object.entries(english)){
  if(key!==key.trim().replace(/\s+/g,' '))continue;
  assert.equal(t(key),code==='en'?entry:rows[key][codes.indexOf(code)],code+': '+key);
 }
}
assert.equal(engine('invalid')[0],'pt-PT');
console.log('PASS 9 locales, '+Object.keys(english).length+' entries, all numeric tokens and raw bulletin codes preserved.');
