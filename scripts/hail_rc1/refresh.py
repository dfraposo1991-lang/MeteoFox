"""Read only derived MeteoFox products. Never contact model providers."""
from produce import *
from urllib.request import urlopen
import os, time
def read(url):
    for attempt in range(3):
        try:
            with urlopen(url,timeout=45) as r:
                return json.load(r)
        except (OSError,ValueError):
            if attempt==2:raise
            time.sleep(4)

v=load('v30')
steps=plan(v)
require(steps)
target=Path("previous/hail.json")
if target.exists():
    last=load(target)
    require(all(datetime.fromisoformat(v['runs'][m])>=datetime.fromisoformat(t) for m,t in last['runs'].items()))
    if (v['runs'],v['source_signature'])==(last['runs'],last['source_signature']) and [f['step'] for f in last['frames']]==[f['step'] for f in v['frames'] if f['source'].endswith('+ ICON-EU')]:
        print("RC1 atualizada")
        sys.exit()
folder=Path('inputs')
folder.mkdir(exist_ok=True)
for h in steps:
    for kind in ('cloud_profile','rain'):
        name=f'forecast_A_{kind}_{h:03}.json'
        path=folder/name
        if not path.exists():
            obj=read('https://meteofox.pt/'+name)
            require(obj['run_utc']==v['runs']['ifs'] and obj['frame']['step']==h)
            path.write_text(json.dumps(obj,separators=(',',':')))
        require(load(path)['run_utc']==v['runs']['ifs'])
import runpy
runpy.run_path('produce.py',run_name='__main__')
