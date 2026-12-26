"""Offline comparison; reuse the identical V2a drawing and table component."""
from pathlib import Path
import json,re,sys
ROOT=Path(__file__).resolve().parents[1]
EXP=ROOT/'experiments'
page=(EXP/'MeteoFox-perfil-nuvens-AB.html').read_text()
fixture=json.loads((EXP/'cloud-profile-v2b-fixture.json').read_text())
core=(ROOT/'scripts/cloud_profile_v2b_core.mjs').read_text()
core=re.sub(r'^import .*?;\n','',core,flags=re.M).replace('export ','')
def change(old,new):
 global page
 if page.count(old)!=1: raise ValueError(f'Expected unique template marker: {old[:80]}')
 page=page.replace(old,new)
page=re.sub(r'const fixture=.*?;\n','const fixture='+json.dumps(fixture,ensure_ascii=False)+';\n',page,count=1)
page=re.sub(r'const expected=\{[^\n]*\};','const expected=Object.fromEntries(fixture.points.map(p=>[p.id,p.hash]));',page,count=1)
change(';return {reviseColumn};})();',';return {PRESSURE_LEVELS,inferSurfacePressure,reviseColumn,decode64,compareFrames};})();\n'+
       'const CloudV2b=(()=>{const {PRESSURE_LEVELS,inferSurfacePressure,reviseColumn,decode64,compareFrames}=CloudV2;\n'+core+'\nreturn {reviseConvectiveColumn};})();')
change('MeteoFox · Comparação do perfil de nuvens V1 / V2a','MeteoFox · Comparação do perfil de nuvens V2a / V2b')
change('MeteoFox · Perfil de nuvens: V1 vs V2a','MeteoFox · Perfil de nuvens: V2a vs V2b')
change('Mesmo ciclo IFS, grelha, localização, prazos e representação gráfica. Apenas a classificação e a intensidade das nuvens variam.',
       'Mesmo ciclo IFS, grelha, localização, prazos e representação gráfica. A V2b utiliza os índices V26 de convecção e trovoada (IFS, GFS e ICON) apenas onde existe suporte no perfil IFS.')
change('<select id="period"><option value="first">26 dez. · 09–27 dez. 06h</option><option value="last">27 dez. · 09–28 dez. 06h</option><option value="all">Todos os 16 prazos (+9h a +54h)</option></select>',
       '<select id="period"><option value="all">Todos · 27 dez. 15h–28 dez. 12h</option><option value="first">27 dez. 15h–28 dez. 00h</option><option value="last">28 dez. 03h–12h</option></select>')
change('Dados publicados da área A (0,25°), ciclo 26/12/2026 00Z.','Dados publicados da área A (0,25°), ciclo 26/12/2026 06Z dos três modelos.')
change('Perfil e bases são estimativas, não observação.','Perfil e bases são estimativas, não observação. A V2b não determina a presença, base ou topo de CB; o índice não é uma probabilidade.')
change('  const revised=CloudV2.reviseColumn(words,t,rh,cover);\n  if(revised.some((w,i)=>(w&2047)!==(words[i]&2047)))throw Error(\'Altitude alterada\');\n  return {step:fixture.steps[idx],cover,old:{...surface,...profile(words,t,rh,base,low)},new:{...surface,...profile(revised,t,rh,base,low)}};',
       '''  const revised=CloudV2.reviseColumn(words,t,rh,cover);
  const pair=fixture.v26,runs=['ifs','gfs','icon'].map(m=>Date.parse(pair.runs[m]));
  const matched=pair.version===26&&pair.models.join(',')==='ifs,gfs,icon'&&runs[0]===Date.parse(fixture.run)&&runs.every(v=>v===Date.parse(pair.run_utc));
  const risk=matched?{convection:point.risk[idx][0],thunder:point.risk[idx][1]}:null;
  const candidate=CloudV2b.reviseConvectiveColumn(words,revised,t,rh,cover,rain,risk);
  if(candidate.some((w,i)=>(w&2047)!==(words[i]&2047)))throw Error('Altitude alterada');
  return {step:fixture.steps[idx],cover,risk,old:{...surface,...profile(revised,t,rh,base,low)},new:{...surface,...profile(candidate,t,rh,base,low)}};''')
change("pointSelect.value='clear';","pointSelect.value='deep';")
change('let changed=0,removed=0,added=0,reduced=0,classic=0,candidate=0;','let changed=0,removed=0,added=0,reduced=0,restored=0,classic=0,candidate=0;')
change('removed+=!!v.kind&&!n.kind;added+=!v.kind&&!!n.kind;reduced+=!!v.kind&&!!n.kind&&n.strength<v.strength;',
       'removed+=!!v.kind&&!n.kind;added+=!v.kind&&!!n.kind;reduced+=!!v.kind&&!!n.kind&&n.strength<v.strength;restored+=!!v.kind&&!!n.kind&&n.strength>v.strength;')
change('return {changed,removed,added,reduced,classic,candidate};','return {changed,removed,added,reduced,restored,classic,candidate};')
change("period==='first'?all.slice(0,8):all.slice(8)","period==='first'?all.slice(0,4):all.slice(4)")
change("[['V1 · Perfil atual','old'],['V2a · Perfil experimental','new']]","[['V2a · IFS','old'],['V2b · IFS + índices multimodelo','new']]")
change('ECMWF · 26/12/2026 00Z','ECMWF · 26/12/2026 06Z')
change("stats.removed+' retirados · '+stats.added+' acrescentados · '+stats.reduced+' com intensidade reduzida.'",
       "stats.added+' sinais fracos acrescentados · '+stats.restored+' níveis com intensidade recuperada.'")
start=page.index(' const examples={')
end=page.index('\n}',start)
page=page[:start]+''' const example={deep:'28 dez. 06Z: C=91, T=77 e chuva IFS 12,7 mm/3h. A V2b acrescenta um sinal fraco a 35 040 ft entre níveis classificados a 31 040 e 39 744 ft.',thunder:'28 dez. 06Z: C=84, T=75. Apenas se recupera intensidade de uma amostra já classificada.',hot:'27 dez. 15Z: C=93, T=65. Recuperação limitada de intensidade em dois níveis já classificados.'};
 const hour=point.id==='hot'?33:48;
 const riskText=subset.map(r=>String(new Date(r.old.stamp).toISOString().slice(11,13))+'Z: '+r.risk.convection+'/'+r.risk.thunder).join(' · ');
 document.querySelector('#example').textContent=(example[point.id]&&subset.some(r=>r.step===hour)?example[point.id]+' ':'')+'Índices C/T (0–100): '+riskText;
''' + page[end:]
change("periodSelect.value=['low','deep','thunder'].includes(pointSelect.value)?'last':'first';render();","periodSelect.value='all';render();")
change('r.step===12||r.step===54','r.step===36||r.step===48')
out=Path(sys.argv[1]) if len(sys.argv)>1 else EXP/'MeteoFox-perfil-nuvens-V2a-V2b.html'
out.write_text(page)
print(out)
