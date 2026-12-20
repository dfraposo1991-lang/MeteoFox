"""Extract the triple-point panels from the V5 plates at original resolution."""
from pathlib import Path
import json
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from datetime import datetime, timedelta

root = Path(__file__).parent
fig, axes = plt.subplots(3, 2, figsize=(12, 14), dpi=120)
fig.subplots_adjust(left=.02, right=.98, bottom=.05, top=.86, wspace=.04, hspace=.16)
fig.text(.025,.955,"MeteoFox   /   Pontos triplos candidatos",size=19,weight='bold',color='#142f4b')
fig.text(.025,.925,'PT   Junção dos três ramos       Q   Ar mais quente no setor entre as frentes fria e quente',size=11,color='#08766e')
for ax,h in zip(axes.flat,(0,36,48,60,72,84)):
    d = json.loads((root/f'natl_t{h:03d}.geojson').read_text())
    pt = next(f for f in d['features'] if f['properties']['kind']=='triple_point')
    lon,lat = pt['geometry']['coordinates']
    img = plt.imread(root/f'carta_{h:03d}.png')
    x = int(img.shape[1]*(.047+(lon+49)*.93/68))
    y = int(img.shape[0]*(.117+(65-lat)*.745/42.5))
    ax.imshow(img[y-160:y+230,x-285:x+285])
    ax.set_axis_off()
    dt = datetime(2026,12,19,0)+timedelta(hours=h)
    ax.set_title(f'+{h} h   /   {dt:%d/%m  %H UTC}     •     {lat:.1f}°N  {abs(lon):.1f}°W',loc='left',size=12,color='#142f4b')
fig.text(.025,.018,'IFS 0,25°  ·  19/12/2026 00 UTC   /   ECMWF Open Data CC BY 4.0   /   Natural Earth   /   MeteoFox V5 experimental',color='#446177',size=10)
fig.savefig(root/'pontos_triplos.png')
