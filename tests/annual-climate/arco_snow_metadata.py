"""Read only static official coordinate and variable metadata; no weather arrays."""
import os,json
from pathlib import Path
import numpy as np
from arco_continental_scale_probe import open_store,LAND_PRECIP,LAND_SNOW
from arco_continental_probe import ERA
def main():
 key=os.environ['CDS_API_KEY'];out=Path('arco-snow-meta-output');out.mkdir(exist_ok=True)
 report={}
 for label,store,fields in [('native',ERA,('sf','snowfall','tp','total_precipitation')),('land_precip',LAND_PRECIP,('tp','total_precipitation')),('land_snow',LAND_SNOW,('sf','snowfall'))]:
  ds=open_store(store,key)
  axes={n:[float(ds[n].values[0]),float(ds[n].values[-1]),int(ds[n].size),float(np.median(np.diff(ds[n].values)))] for n in ('latitude','longitude')}
  report[label]={'axes':axes,'variables':list(ds.data_vars),'selected':{n:{'dims':list(ds[n].dims),'chunks':ds[n].encoding.get('chunks'),'units':ds[n].attrs.get('units')} for n in fields if n in ds.data_vars}}
 (out/'report.json').write_text(json.dumps(report,indent=2));print('Coordinate metadata only; no weather arrays retrieved.')
if __name__=='__main__':main()
