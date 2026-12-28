"""Generate compact offline region-name lookup, using existing PT warning boundaries
and Natural Earth public domain admin-1 data for Area A. No weather data/requests.
"""
import json, sys, pathlib, gzip
import shapefile
from shapely.geometry import shape, box, Polygon, MultiPolygon, GeometryCollection
from shapely import make_valid
from shapely.geometry.polygon import orient

area=box(-49.1,22.4,25.1,65.1)
scale=1000

def polygons(g):
 if isinstance(g,Polygon):yield g
 elif hasattr(g,'geoms'):
  for p in g.geoms:yield from polygons(p)

def encode(g,tol):
 if not g.is_valid: g=make_valid(g)
 g=g.intersection(area).simplify(tol,preserve_topology=True)
 if g.is_empty:return None
 polys=[]
 for poly in polygons(g):
  rings=[]
  for r in [poly.exterior,*poly.interiors]:
   flat=[]
   for x,y in r.coords:
    pt=[round(x*scale),round(y*scale)]
    if flat[-2:]!=pt:flat.extend(pt)
   if len(flat)>=8:rings.append(flat)
  if rings:polys.append(rings)
 if not polys:return None
 # Box padded by 1 unit to include rounding at boundary.
 bounds=[round(x*scale) for x in g.bounds]
 return [bounds,polys]

def main(pt_path,shp_path,output):
 pt=json.loads(pathlib.Path(pt_path).read_text())
 rows=[]
 for f in pt['municipalities']:
  p=f['properties'];label=p['name']
  if label=='Ponta delgada':label='Ponta Delgada'
  if p['district'] in ('Açores','Madeira'):label+=' · '+p['district']
  enc=encode(shape(f['geometry']),.006)
  if enc: rows.append([label,*enc])
 count=len(rows)
 r=shapefile.Reader(shp_path,encoding='utf-8')
 for rec in r.iterShapeRecords():
  props=rec.record.as_dict()
  if props['adm0_a3']=='PRT':continue
  left,bottom,right,top=rec.shape.bbox
  if right<-49.1 or left>25.1 or top<22.4 or bottom>65.1:continue
  g=shape(rec.shape.__geo_interface__)
  enc=encode(g,.006 if g.area<.1 else .035)
  if not enc:continue
  label=props.get('name_pt') or props.get('name_en') or props['name'];country=props.get('admin') or props.get('geonunit')
  if not label:continue
  rows.append([label,*enc])
 result={'version':1,'scale':scale,'portugueseCount':count,'regions':rows}
 raw=json.dumps(result,ensure_ascii=False,separators=(',',':')).encode(); pathlib.Path(output).write_bytes(raw)
 print(len(rows),'regions, PT',count,'bytes',len(raw),'gzip',len(gzip.compress(raw,mtime=0)))
if __name__=='__main__':main(*sys.argv[1:])
