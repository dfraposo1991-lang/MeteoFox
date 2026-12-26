"""Generate offline V2b/V2c comparison without changing the map component."""
from pathlib import Path
import json,re,sys
ROOT=Path(__file__).resolve().parents[1]
EXP=ROOT/'experiments'
page=(EXP/'MeteoFox-perfil-nuvens-V2a-V2b.html').read_text()
fixture=json.loads((EXP/'cloud-profile-v2c-fixture.json').read_text())
for point in fixture['points']:
 if point['id']=='thunder':
  point['name']='Atlântico — potencial de convecção profunda'
core=(ROOT/'scripts/cloud_profile_v2c_core.mjs').read_text()
core=re.sub(r'^import .*?;\n','',core,flags=re.M).replace('export ','')
outline=(ROOT/'scripts/cloud_profile_v2c_outline.mjs').read_text().replace('export ','')
def change(old,new):
 global page
 if page.count(old)!=1: raise ValueError(f'Expected unique marker {old[:80]}')
 page=page.replace(old,new)
page=re.sub(r'const fixture=.*?;\n','const fixture='+json.dumps(fixture,ensure_ascii=False)+';\n',page,count=1)
change('return {reviseConvectiveColumn};})();','return {reviseConvectiveColumn,reviseColumnV2b};})();\n'+
       'const CloudV2c=(()=>{const {PRESSURE_LEVELS,inferSurfacePressure}=CloudV2;const {reviseColumnV2b}=CloudV2b;\n'+core+'\nreturn {reviseConvectiveContinuity,matchEvidence,applyVisibilityCodes,visibilityCell};})();\n'+
       'const CloudV2cOutline=(()=>{'+outline+'\nreturn {convectiveOutlineBands,convectiveOutlineShapes,withConvectiveOutline};})();')
change('MeteoFox · Comparação do perfil de nuvens V2a / V2b','MeteoFox · Comparação do perfil de nuvens V2b / V2c')
change('MeteoFox · Perfil de nuvens: V2a vs V2b','MeteoFox · Perfil de nuvens: V2b vs V2c')
change('Mesmo ciclo IFS, grelha, localização, prazos e representação gráfica. A V2b utiliza os índices V26 de convecção e trovoada (IFS, GFS e ICON) apenas onde existe suporte no perfil IFS.',
       'Mesmo ciclo, localização, prazos e representação gráfica. A V2c utiliza MUCAPE do IFS e precipitação convectiva GFS/ICON já recolhidas, além dos índices V26. Visibilidade ECMWF em ambos os painéis.')
change('Temperatura de superfície do perfil; visibilidade não extraída (—). Valores de superfície comuns aos dois painéis; podem diferir da área B de maior resolução do mapa. Perfil e bases são estimativas, não observação. A V2b não determina a presença, base ou topo de CB; o índice não é uma probabilidade.',
       'Temperatura de superfície do perfil; visibilidade da carta ECMWF ENS Control do mesmo ciclo (— = sem classe válida; não estimada pela chuva). Valores de superfície comuns aos dois painéis; podem diferir da área B de maior resolução do mapa. O laranja mantém o significado original. O contorno vermelho tracejado fechado assinala potencial de convecção profunda entre amostras IFS; a linha vermelha horizontal mantém o nível de congelação. Não confirma CB/TCU, trovoada nem a sua base/topo. Nenhum índice é uma probabilidade.')
change('  const candidate=CloudV2b.reviseConvectiveColumn(words,revised,t,rh,cover,rain,risk);\n  if(candidate.some((w,i)=>(w&2047)!==(words[i]&2047)))throw Error(\'Altitude alterada\');\n  return {step:fixture.steps[idx],cover,risk,old:{...surface,...profile(revised,t,rh,base,low)},new:{...surface,...profile(candidate,t,rh,base,low)}};',
       '''  const baseline=CloudV2b.reviseConvectiveColumn(words,revised,t,rh,cover,rain,risk);
  const evidence=CloudV2c.matchEvidence(fixture.v2c,pair,fixture.run,fixture.steps[idx],point.evidence[idx]);
  const candidate=CloudV2c.reviseConvectiveContinuity(words,baseline,t,rh,cover,rain,risk,evidence);
  if(candidate.some((w,i)=>(w&2047)!==(words[i]&2047)))throw Error('Altitude alterada');
  const vis=Date.parse(fixture.v2c.visibility.run)===Date.parse(fixture.run)&&fixture.v2c.visibility.frame_steps.includes(fixture.steps[idx])?point.visibility[idx]:null;
  const added=words.flatMap((w,i)=>!kind(baseline[i])&&kind(candidate[i])?[((w&2047)-1)*32]:[]);
  const baselineData=profile(baseline,t,rh,base,low);
  const convectiveBands=CloudV2cOutline.convectiveOutlineBands(baseline,candidate);
  return {step:fixture.steps[idx],cover,risk,evidence,vis,added,old:{...surface,...baselineData},new:{...surface,...profile(candidate,t,rh,base,low),baselineProfile:baselineData.profile,convectiveBands}};''')
change("[['V2a · IFS','old'],['V2b · IFS + índices multimodelo','new']]","[['V2b · Índices V26','old'],['V2c · Potencial de convecção profunda','new']]")
change('  // Only for the two-panel preview: separate tooltip IDs.',
       '  CloudV2c.applyVisibilityCodes(chart,subset.map(d=>d.vis));\n  // Only for the two-panel preview: separate tooltip IDs.')
change("stats.added+' sinais fracos acrescentados · '+stats.restored+' níveis com intensidade recuperada.'",
       "stats.added+' amostras de continuidade possível acrescentadas · '+subset.filter(r=>CloudV2c.visibilityCell(r.vis)).length+'/'+subset.length+' classes válidas de visibilidade em cada meteograma.'")
start=page.index(' const example={')
end=page.index('\n}',start)
page=page[:start]+''' const example=subset.filter(r=>r.added.length).map(r=>{
  const e=r.evidence,n=new Intl.NumberFormat('pt-PT',{maximumFractionDigits:2});
  const valid=new Date(r.old.stamp).toISOString();
  const vis=CloudV2c.visibilityCell(r.vis)?.interval||'sem classe válida';
  return valid.slice(8,10)+' dez. '+valid.slice(11,13)+'Z: IFS chuva '+n.format(r.old.rain)+' mm/3h; MUCAPE '+n.format(e.cape)+' J/kg; precipitação convectiva GFS '+n.format(e.gfsConv)+' e ICON '+n.format(e.iconConv)+' mm/3h. Novas amostras fracas: '+r.added.map(h=>n.format(h)+' ft').join(', ')+'. Visibilidade: '+vis+'.';
 });
 document.querySelector('#example').textContent=example.join(' ')||'Sem alteração do perfil nestes prazos: nenhuma continuidade convectiva adicional cumpre os critérios da V2c.';
''' +page[end:]
change("window.previewDiagnostics=()=>fixture.points.map(p=>({id:p.id,...count(caseData(p)),rows:caseData(p).filter(r=>r.step===36||r.step===48).map(r=>({step:r.step,cover:r.cover,old:r.old.profile.filter(l=>l.height<=45000&&l.kind).length,new:r.new.profile.filter(l=>l.height<=45000&&l.kind).length}))}));",
       "window.previewDiagnostics=()=>fixture.points.map(p=>({id:p.id,...count(caseData(p)),visibility:caseData(p).map(r=>r.vis),changes:caseData(p).filter(r=>r.added.length).map(r=>({step:r.step,added:r.added,evidence:r.evidence,visibility:r.vis}))}));")
change('const expected=Object.fromEntries(fixture.points.map(p=>[p.id,p.hash]));',
       'const expected=Object.fromEntries(fixture.points.map(p=>[p.id,p.hash]));\ndrawPointCloudCut=CloudV2cOutline.withConvectiveOutline(drawPointCloudCut);')
out=Path(sys.argv[1]) if len(sys.argv)>1 else EXP/'MeteoFox-perfil-nuvens-V2b-V2c.html'
out.write_text(page)
print(out)
