from rc1 import generate,load,require,Path,datetime,timedelta,json
import sys
def plan(v):
    require(v['version']==30 and v['conv_version']=='C8' and v['icon_eu_run']==v['runs']['icon'])
    runs={m:datetime.fromisoformat(v['runs'][m]) for m in ('ifs','icon','gfs')}
    run=max(runs.values())
    require(all(t.utcoffset()==timedelta(0) and not (t.hour%6 or t.minute or t.second or t.microsecond) for t in runs.values()))
    require(run==datetime.fromisoformat(v['run_utc']) and run-min(runs.values())<=timedelta(hours=6))
    require([f['step'] for f in v['frames']]==list(range(9,55 if run==min(runs.values()) else 49,3)))
    offset=(run-runs['ifs'])//timedelta(hours=1)
    return [f['step']+offset for f in v['frames'] if f['source']=='A+B selective + ICON-EU']
if __name__=='__main__':
    v=load('v30')
    steps=plan(v)
    v['base_version']=30
    def pairs():
        for h in steps:
            yield tuple(load(f'inputs/forecast_A_{k}_{h:03}.json') for k in ('cloud_profile','rain'))
    product=generate(v,v,pairs())
    product['source_signature']=v['source_signature']
    require(len(product['frames'])==len(steps))
    Path('hail.json').write_text(json.dumps(product,separators=(',',':')))
    print(product['runs'],steps)
