"""Render the selected IFS cycle. Pass data folder, land shapefile and cycle hour."""
import matplotlib as mpl
mpl.use('Agg')
import matplotlib.pyplot as plt,matplotlib.patheffects as pe, numpy as np,json,shapefile,sys
from pathlib import Path
from scipy.ndimage import gaussian_filter
from datetime import datetime,timedelta
from matplotlib.patches import Polygon

out=Path(sys.argv[1])
z=sys.argv[3]
land=[]
for shape in shapefile.Reader(sys.argv[2]).shapes():
 l,b,r,t=shape.bbox
 if r<-49 or l>19 or b>66 or t<22:continue
 for ring in shape.__geo_interface__['coordinates']:
  a=np.asarray(ring)
  land.append(a)
navy='#142f4b';colors={'cold':'#0058c6','warm':'#d52938','stationary':'#096e66','occluded':'#9824ae'}
halo=[pe.withStroke(linewidth=2.7,foreground='#ffffffed')]
for h in range(0,85,12):
 data=np.load(out/f'natl_t{h:03d}.npz');x,y=data['x'],data['y']
 features=json.loads((out/f'natl_t{h:03d}.geojson').read_text())['features']
 cycle=datetime.fromisoformat(json.loads((out/f'natl_t{h:03d}.geojson').read_text())['properties']['cycle_utc'].replace('Z','+00:00'))
 assert cycle.hour==int(z)
 for view in ('carta','chuva','iberia'):
  thermal=view=='chuva'
  zoom=view=='iberia'
  fig=plt.figure(figsize=(16,12),dpi=128,facecolor='white')
  ax=fig.add_axes([.047,.138,.93,.745],facecolor='#f4f9fd')
  ax.set(xlim=(-49,19),ylim=(22.5,65))
  for a in land:ax.fill(*a.T,facecolor='none' if thermal or zoom else '#dfebe4',edgecolor='#687f86',linewidth=.65,zorder=2)
  if thermal:
   m=ax.pcolormesh(x,y,np.maximum(0,data['rain']),cmap='YlGnBu',vmin=0,vmax=30,shading='auto',alpha=.76)
   bar=fig.colorbar(m,cax=fig.add_axes([.68,.065,.285,.014]),orientation='horizontal')
   bar.ax.tick_params(labelsize=8);bar.outline.set_visible(False)
   fig.text(.66,.068,'mm / 6 h',ha='right',color=navy)
  ax.set_xticks(np.arange(-45,20,5),[str(abs(i))+('°W' if i<0 else '°E' if i>0 else '°') for i in range(-45,20,5)])
  ax.set_yticks(range(25,66,5),[str(i)+'°N' for i in range(25,66,5)])
  if zoom:
   ax.set(xlim=(-15,10),ylim=(32,47))
   ax.set_xticks(range(-14,10,2),[str(abs(i))+("°W" if i<0 else "°E" if i>0 else "°") for i in range(-14,10,2)])
   ax.set_yticks(range(33,47,2),[str(i)+"°N" for i in range(33,47,2)])
   field=gaussian_filter(data['msl'],1.2)
   deficit=(np.roll(field,6,0)+np.roll(field,-6,0))/2-field
   m=ax.pcolormesh(x,y,np.maximum(0,deficit),cmap="YlOrBr",vmin=0,vmax=2.5,alpha=.72,shading="auto")
   bar=fig.colorbar(m,cax=fig.add_axes([.72,.068,.25,.012]),orientation="horizontal",extend="max")
   fig.text(.70,.07,"Défice de pressão (hPa)",ha="right",color=navy)
   v=5
   ax.quiver(x[::v],y[::v],data["10u"][::v,::v],data["10v"][::v,::v],scale=470,width=.0016,color="#112d43",zorder=4)
  ax.tick_params(colors='#536e80',labelsize=9,length=0,pad=6)
  ax.grid(color='#728da1',lw=.5,alpha=.32,ls='--')
  for s in ax.spines.values():s.set_color('#a1b6c3')
  cs=ax.contour(x,y,gaussian_filter(data['msl'],1.2),levels=np.arange(912,1080,1 if zoom else 4),linewidths=.85,colors='#405870',alpha=.72,zorder=3)
  for txt in ax.clabel(cs,fmt='%d',fontsize=8,inline_spacing=3): txt.set_path_effects(halo)
  for f in features:
   p=f['properties'];a=np.asarray(f['geometry']['coordinates'])
   if p['kind']=='instability_line':
    ax.plot(*a.T,color='#000000',ls=(0,(4,2,1,2)),lw=2.6,zorder=8,path_effects=halo)
    continue
   if p['kind']=='triple_point':
    if not zoom or (-15<a[0]<10 and 32<a[1]<47):
     ax.scatter(*a,s=85,facecolor='#ffcb48',edgecolor=navy,linewidth=1.6,zorder=10)
     ax.annotate('PT',a,xytext=(8,8),textcoords='offset points',weight='bold',color=navy,
                 fontsize=11,path_effects=halo,zorder=11)
     w=np.asarray(p['warm_sector'])
     ax.text(*w,'Q',ha='center',va='center',fontsize=12,color='#ac4907',weight='bold',path_effects=halo,zorder=9)
   if p['kind']=='pressure_center':
    if zoom:continue
    code=p['code'];col='#09529e' if code=='A' else '#ab2134'
    ax.text(*a,code+'\n'+str(int(p['pressure_hpa'])),ha='center',va='center',weight='bold',size=11,color=col,path_effects=halo,zorder=7,linespacing=1)
   if p['kind']!='front':continue
   typ=p['front_type'];c=colors[typ]
   line,=ax.plot(*a.T,lw=2.05,color=c,zorder=5,solid_capstyle='round',ls='--' if typ=='stationary' else '-')
   line.set_path_effects([pe.withStroke(linewidth=3.6,foreground='#ffffffca')])
   if typ=='stationary':continue
   b=ax.transData.transform(a)
   dist=np.r_[0,np.cumsum(np.linalg.norm(np.diff(b,axis=0),axis=1))]
   if dist[-1]<23:continue
   def at(d):return np.array([np.interp(d,dist,v) for v in b.T])
   count=max(1,int(dist[-1]/56))
   if typ=='occluded':count=max(2,int(dist[-1]/29))
   for j,d in enumerate((np.arange(count)+.5)*dist[-1]/count):
    t=at(d+8)-at(d-8);t/=max(.001,np.linalg.norm(t))
    # Keep both occlusion symbols on one side. Resolve strong local reversals
    # on ordinary fronts using the smoothed normal flow in physical space.
    left=p['side']=='left'
    wind=np.interp(d,dist,p['normal_wind_ms'])
    if typ!='occluded' and abs(wind)>=2:left=wind>0
    n=np.array([-t[1],t[0]])*(1 if left else -1)
    angle=np.linspace(0,np.pi,19 if typ=='warm' or (typ=='occluded' and j%2) else 3)
    vertices=at(d)+8*np.cos(angle[:,None])*t+10*np.sin(angle[:,None])*n
    ax.add_patch(Polygon(ax.transData.inverted().transform(vertices),color=c,zorder=6))
  valid=cycle+timedelta(hours=h)
  fig.text(.047,.954,'METEOFOX    /    ÁREA A + NORTE      •      DETEÇÃO FRONTAL   /   V6',fontsize=11,color='#08766e',weight='bold')
  fig.text(.047,.905,'Península Ibérica  ·  Vale de pressão' if zoom else ('Chuva prevista · +0 a +6 h' if not h else 'Chuva nas 6 h anteriores') if thermal else 'Carta de superfície',fontsize=25,weight='bold',color=navy)
  fig.text(.975,.948,f'T +{h:03d} h',ha='right',size=16,color='#08766e',weight='bold')
  fig.text(.975,.905,valid.strftime('%d/%m/%Y   %H UTC'),ha='right',fontsize=20,color=navy)
  for pos,typ,title in zip([.047,.125,.22,.385],colors,['▲  Fria','●  Quente','– –  Quase estacion.','▲●  Oclusa']):
   fig.text(pos,.066,title,color=colors[typ],weight='bold',size=11)
  fig.text(.49,.066,'– · –  Instab.',color='#000000',size=10,weight='bold')
  if not thermal and not zoom:fig.text(.975,.066,'PT   Ponto triplo candidato      Q   Setor quente',ha='right',color=navy,size=11)
  if zoom:fig.text(.047,.095,'Vento a 10 m   /   Isóbaras de 1 hPa   /   Sombreado relativo à média a 1,5° a norte e a sul',color=navy)
  fig.text(.047,.023,f'ECMWF IFS 0,25°  ·  {cycle:%d/%m/%Y} {z} UTC  ·  CC BY 4.0     /     Natural Earth     /     Diagnóstico 925, 850 e 700 hPa  ·  Produto experimental sem validação operacional',size=9,color='#446177')
  fig.savefig(out/(view+f'_{h:03d}.png'))
  plt.close(fig)
