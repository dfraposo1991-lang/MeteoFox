/* MeteoFox · altitude–time section for the selected forecast cell. */
window.MeteoFoxPointClouds = (() => {
 'use strict';
 const levels = [1000,925,850,700,600,500,400,300,250,200,150,100,50];
 const feetPerMetre = 1 / .3048;
 const maxFeet = 45000;
 const threeHours = 10800000;
 const fields = ['surface_pressure','temperature_2m','dew_point_2m', ...levels.flatMap(level =>
  ['relative_humidity','geopotential_height'].map(name => name+'_'+level+'hPa'))];

 async function retrieve(run, cell, signal) {
  const api = new URL('https://single-runs-api.open-meteo.com/v1/forecast');
  api.search = new URLSearchParams({
   latitude:cell.lat, longitude:cell.lng, models:'ecmwf_ifs025',
   run:new Date(run).toISOString().slice(0,16), forecast_days:5,
   timezone:'GMT', cell_selection:'nearest', elevation:'nan', hourly:fields.join(',')
  });
  const response = await fetch(api, {signal});
  if (!response.ok) throw Error('Perfil indisponível para este run.');
  const payload = await response.json();
  if (![payload.latitude,payload.longitude,payload.elevation].every(Number.isFinite) ||
      Math.abs(payload.latitude-cell.lat)>1e-4 || Math.abs(payload.longitude-cell.lng)>1e-4 ||
      payload.utc_offset_seconds!==0 || !Array.isArray(payload.hourly?.time)) {
   throw Error('O perfil devolvido não corresponde à célula de previsão.');
  }
  return payload;
 }

 function parcelLcl(temperature, dewPoint, pressure) {
  if (![temperature,dewPoint,pressure].every(Number.isFinite)) return null;
  const t=temperature+273.15,td=Math.min(t,dewPoint+273.15);
  const tLcl=56+1/(1/(td-56)+Math.log(t/td)/800);
  return (t-tLcl)*1004/9.80665*feetPerMetre;
 }

 function profiles(payload, samples) {
  const hourly = payload.hourly;
  const byTime = new Map(hourly.time.map((stamp,i) => [Date.parse(stamp+'Z'),i]));
  return samples.map(({stamp,cover}) => {
   const i = byTime.get(stamp);
   const pressure = hourly.surface_pressure?.[i];
   if (!Number.isFinite(pressure) || !cover?.every(Number.isFinite)) return null;
   const nodes = [];
   for (const level of levels) {
    if (level>pressure) continue;
    const floor = hourly['geopotential_height_'+level+'hPa']?.[i];
    const humidity = hourly['relative_humidity_'+level+'hPa']?.[i];
    if (!Number.isFinite(floor) || !Number.isFinite(humidity)) return null;
    const height = (floor-payload.elevation)*feetPerMetre;
    if (height<0) continue;
    nodes.push({height,pressure:level,deficit:100-humidity});
   }
   if (nodes.length<2 || nodes.slice(1).some((n,j)=>n.height<=nodes[j].height)) return null;
   return {nodes,cover,pressure,lcl:parcelLcl(hourly.temperature_2m?.[i],hourly.dew_point_2m?.[i],pressure)};
  });
 }

 const mix = (a,b,f) => a+(b-a)*f;
 function valueAt(profile, height) {
  for (let j=1;j<profile.nodes.length;j++) {
   const a=profile.nodes[j-1],b=profile.nodes[j];
   if (height<a.height || height>b.height) continue;
   const f=(height-a.height)/(b.height-a.height);
   const ratio=Math.exp(mix(Math.log(a.pressure),Math.log(b.pressure),f))/profile.pressure;
   return {deficit:mix(a.deficit,b.deficit,f), cover:profile.cover[ratio>.8?0:ratio>.45?1:2]};
  }
  return null;
 }

 function draw(canvas, samples, columns, english) {
  const ctx=canvas.getContext('2d');
  const left=64,top=14,width=canvas.width-left-18,height=canvas.height-top-38;
  const pixels=ctx.createImageData(width,height);
  const origin=samples[0].stamp, duration=samples.at(-1).stamp-origin;
  const columnX=i=>left+width*(samples[i].stamp-origin)/duration;
  let j=0;
  for (let x=0;x<width;x++) {
   const stamp=origin+x/(width-1)*duration;
   while (j<samples.length-2 && stamp>samples[j+1].stamp) j++;
   const fraction=(stamp-samples[j].stamp)/(samples[j+1].stamp-samples[j].stamp);
   const a=columns[j],b=columns[j+1];
   const sameInterval=samples[j+1].stamp-samples[j].stamp===threeHours;
   for (let y=0;y<height;y++) {
    const z=(1-y/(height-1))*maxFeet;
    const va=a&&valueAt(a,z),vb=b&&valueAt(b,z);
    const v=fraction<=1e-8?va:1-fraction<=1e-8?vb:
     sameInterval&&va&&vb?{deficit:mix(va.deficit,vb.deficit,fraction),cover:mix(va.cover,vb.cover,fraction)}:null;
    const offset=4*(y*width+x);
    if (!v || v.cover<=0 || v.deficit>15) continue;
    const intensity=Math.min(1,(15-v.deficit)/20);
    const alpha=.3+.7*v.cover/100;
    pixels.data[offset]=mix(225,27,intensity);
    pixels.data[offset+1]=mix(244,81,intensity);
    pixels.data[offset+2]=mix(248,119,intensity);
    pixels.data[offset+3]=255*alpha;
   }
  }
  ctx.putImageData(pixels,left,top);
  ctx.strokeStyle='#c9d9e5';
  ctx.fillStyle='#314a60';
  ctx.font='12px system-ui';
  ctx.textAlign='right';
  const ticks=[0,10000,20000,30000,40000,45000];
  for (const feet of ticks) {
   const y=top+height*(1-feet/maxFeet);
   ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(left+width,y);ctx.stroke();
   ctx.fillText(feet.toLocaleString(english?'en-GB':'pt-PT')+' ft',left-5,y+4);
  }
  ctx.strokeStyle='#ae560e';
  ctx.setLineDash([4,3]);
  ctx.beginPath();
  for (let i=0;i<columns.length;i++) {
   const lcl=columns[i]?.lcl;
   if (!Number.isFinite(lcl)) continue;
   const y=top+height*(1-lcl/maxFeet);
   if (i && Number.isFinite(columns[i-1]?.lcl) && samples[i].stamp-samples[i-1].stamp===threeHours) {
    ctx.lineTo(columnX(i),y);
   } else ctx.moveTo(columnX(i),y);
  }
  ctx.stroke();ctx.setLineDash([]);
  const increment=Math.max(1,Math.ceil(samples.length/6));
  const indices=samples.map((_,i)=>i).filter(i=>i%increment===0&&i<samples.length-1);
  if (samples.length>2 && samples.length-1-indices.at(-1)<increment/2) indices.pop();
  indices.push(samples.length-1);
  for (const i of indices) {
   const x=columnX(i);
   const iso=new Date(samples[i].stamp).toISOString();
   ctx.textAlign=i===0?'left':i===samples.length-1?'right':'center';
   ctx.fillText(iso.slice(8,10)+'/'+iso.slice(5,7)+' · '+iso.slice(11,13)+'Z',x,top+height+22);
  }
 }

 function panel(run, cell, samples, english, signal) {
  const details=document.createElement('details');
  const summary=document.createElement('summary');
  summary.textContent=english?'Vertical cloud section':'Corte vertical de nuvens';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  details.append(summary,status);
  let started=false;
  details.addEventListener('toggle', async () => {
   if (!details.open || started) return;
   started=true;
   status.textContent=english?'Loading IFS profiles…':'A carregar perfis IFS…';
   try {
    const data=await retrieve(run,cell,signal);
    const columns=profiles(data,samples);
    if (columns.filter(Boolean).length<2) throw Error('Sem prazos coincidentes suficientes.');
    const canvas=document.createElement('canvas');
    canvas.width=900;canvas.height=315;
    canvas.style.cssText='display:block;width:100%;min-width:560px;height:auto;background:white';
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',summary.textContent+(english?' · altitude in feet and UTC time':' · altitude em pés e horas UTC'));
    const scroll=document.createElement('div');
    scroll.style.overflowX='auto';
    scroll.tabIndex=0;
    scroll.setAttribute('aria-label',summary.textContent);
    scroll.append(canvas);
    const caption=document.createElement('p');
    const unresolved=samples.flatMap(({stamp,cover},i)=>columns[i]&&!columns[i].nodes.some(node=>{
     const v=valueAt(columns[i],node.height);
     return v?.cover>0&&v.deficit<=15;
    })&&cover.some(v=>v>0)?[new Date(stamp).toISOString().slice(5,16).replace('T',' ')+'Z']:[]);
    const estimate=english
     ? 'Feet above model terrain. Blue marks candidate cloud layers where relative humidity is ≥85% and the IFS predicts cloud cover. Darker shades indicate air closer to saturation. Dashed orange: estimated LCL of a surface parcel. Shading between forecast times is interpolated.'
     : 'Pés acima do terreno do modelo. O azul mostra camadas candidatas com humidade relativa ≥85% nas faixas com nuvens previstas pelo IFS. Tons mais escuros indicam ar mais próximo da saturação. A linha laranja tracejada indica o LCL estimado de uma parcela à superfície. O sombreado entre prazos é interpolado.';
    caption.textContent=estimate+' '+(english?'IFS 0.25° · vertical profiles via Open-Meteo Single Runs.':'IFS 0,25° · perfis verticais via Open-Meteo Single Runs.');
    if (unresolved.length) caption.textContent+=' '+(english?'Cloud cover without resolved base and top: ':'Cobertura prevista com base e topo por resolver: ')+unresolved.join(', ')+'.';
    if (columns.some(column=>!column)) caption.textContent+=' '+(english?'Some forecast times have no matching profile.':'Há prazos sem perfil coincidente.');
    draw(canvas,samples,columns,english);
    status.replaceWith(scroll,caption);
   } catch (error) {
    if (signal.aborted) return;
    status.textContent=english?'Cloud section unavailable for this forecast run.':error.message;
    started=false;
   }
  });
  return details;
 }

 return {panel};
})();
