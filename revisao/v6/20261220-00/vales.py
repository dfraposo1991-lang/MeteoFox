"""Diagnostic of the gap on 19 December. Pass V6 00Z NPZ file."""
from pathlib import Path
import numpy as np,json,sys
from scipy.ndimage import gaussian_filter as smooth
import matplotlib.pyplot as plt
root=Path(__file__).parent
a=np.load(sys.argv[1])
x,y=a['x'],a['y']
xx,yy=np.meshgrid(x,y)
cos=np.cos(np.radians(yy))
p=smooth(a['msl'],1.2)
depth=(np.roll(p,6,0)+np.roll(p,-6,0))/2-p
gy,gx=np.gradient(smooth(a['te'],2),y,x)
grad=np.hypot(gy,gx/cos)/1.112
conv=-(np.gradient(smooth(a['10u'],1),x,axis=1)/cos+np.gradient(smooth(a['10v'],1),y,axis=0))/1.112
fs=json.loads((root.parent/'00/natl_t000.geojson').read_text())['features']
# Conditional path between observed V6 endpoints. This is a diagnostic only.
from scipy.ndimage import gaussian_filter1d
jj=np.where((x>=-44.5)&(x<=-27))[0]
ii=np.where((y>=38)&(y<=45))[0]
reward=np.clip(grad/8,0,1)+np.clip(depth/.55,-1,1)+.65*np.clip(conv/2,-1,1)
cost=np.where(y[ii]==43.75,0.,np.inf)
delta=np.abs(ii[:,None]-ii)
penalty=np.where(delta<=1,.45*delta,np.inf)
steps=[]
for j in jj[1:]:
 c=cost[:,None]+penalty
 steps.append(c.argmin(0))
 cost=c.min(0)-reward[ii,j]
route=[np.argmin(abs(y[ii]-39.881))]
for s in steps[::-1]:
 route.append(s[route[-1]])
lat=gaussian_filter1d(y[ii[route[::-1]]],1.2,mode='nearest')
lat[0],lat[-1]=43.75,39.881
fig,axes=plt.subplots(3,1,figsize=(12,11),layout='constrained')
fig.suptitle('MeteoFox   /   Atlântico · 19 dezembro 2026 · 00 UTC',weight='bold',size=18,color='#142f4b')
for ax,(f,t,lim,cmap) in zip(axes,[(depth,'Défice de pressão norte–sul (hPa)',1.2,'BrBG'),(grad,'Gradiente de θe a 850 hPa (K / 100 km)',14,'YlGnBu'),(conv,'Convergência a 10 m (10⁻⁵ s⁻¹)',3,'PuOr_r')]):
 m=ax.pcolormesh(x,y,f,vmin=0 if f is grad else -lim,vmax=lim,cmap=cmap,shading='auto',alpha=.83)
 fig.colorbar(m,ax=ax,shrink=.83)
 ax.set(xlim=(-49,-21),ylim=(36,48))
 ax.set_title(t,loc='left',weight='bold')
 ax.clabel(ax.contour(x,y,p,levels=np.arange(1008,1040,2),colors='#243750',linewidths=.65),fontsize=8)
 for g in fs:
  if g['properties']['kind']=='front':
   l=np.array(g['geometry']['coordinates'])
   ax.plot(*l.T,color='red' if g['properties']['front_type']=='warm' else 'blue',lw=3)
 import matplotlib.patheffects as pe
 ax.plot(x[jj],lat,color='#222222',ls='--',lw=2,path_effects=[pe.withStroke(linewidth=4,foreground='white')])
 ax.set_xticks(range(-48,-20,3),[f'{-j}°O' for j in range(-48,-20,3)])
 ax.set_yticks(range(37,49,2),[f'{j}°N' for j in range(37,49,2)])
axes[-1].set_xlabel('ECMWF IFS 0,25° · CC BY 4.0     /     Vermelho   frente quente         Azul   frente fria      Tracejado   ligação hipotética')
fig.savefig(root/'vales.png',dpi=145)
for lon in range(-44,-26):
 j=np.argmin(abs(x-lon))
 mask=(y>=38)&(y<=45)
 i=np.where(mask)[0][grad[mask,j].argmax()]
 print(lon,y[i],*(round(float(f[i,j]),1) for f in (grad,depth,conv)))
