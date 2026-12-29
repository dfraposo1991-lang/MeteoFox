"""One-time native ERA5 0.25 continental climate collection by exact source chunk.
No production forecast, no raw archive publication. Only requested land cells
are summarized; unavoidable neighbouring values in source chunks are discarded.
"""
import argparse,os,json,gzip,hashlib,time,traceback
from pathlib import Path
import numpy as np,dask
from arco_continental_probe import open_store,ALIAS,ERA
from climate_baseline import DATES,DAYS,DTYPE
from climate_baseline_batch import build_many
START='1991-01-01T00:00';END='2021-01-01T00:00'
EXPECTED=np.arange(np.datetime64(START,'h'),np.datetime64(END,'h')+np.timedelta64(1,'h'))
def slug(p):return f'{round(p[0]*100)}_{round(p[1]*100)}'
def extract(ds,names,group):
    p=np.asarray(group['points'],dtype=np.float64);assert p.ndim==2 and p.shape[1]==2 and 0<len(p)<=16
    assert len({tuple(x) for x in p})==len(p)
    y=np.rint((90-p[:,0])*4).astype('int32');x=np.rint((p[:,1]+180)*4).astype('int32')
    assert np.all(y//4==group['chunk'][0]) and np.all(x//4==group['chunk'][1])
    assert np.allclose(ds.latitude.values[y],p[:,0],atol=1e-5,rtol=0) and np.allclose(ds.longitude.values[x],p[:,1],atol=1e-5,rtol=0)
    ti='time' if 'time' in ds.coords else 'valid_time';y_min=int(y.min());x_min=int(x.min());
    with dask.config.set(scheduler='threads',num_workers=3):
        data=ds[list(names.values())].isel(latitude=slice(y_min,int(y.max())+1),longitude=slice(x_min,int(x.max())+1)).sel({ti:slice(START,END)}).load()
    assert np.array_equal(data[ti].values.astype('datetime64[h]'),EXPECTED)
    vals={k:np.asarray(data[n].transpose(ti,'latitude','longitude').values,dtype=np.float32)[:,y-y_min,x-x_min] for k,n in names.items()}
    assert all(v.shape==(DAYS*24+1,len(p)) and np.isfinite(v).all() for v in vals.values())
    assert data[names['temp']].attrs.get('units')=='K' and data[names['pr']].attrs.get('units')=='m'
    assert ((vals['temp']>180)&(vals['temp']<350)).all() and ((vals['cloud']>=-1e-7)&(vals['cloud']<=1.000001)).all()
    if np.min(vals['pr'])<-1e-8:raise ValueError('negative precipitation beyond numeric tolerance')
    t=vals['temp'][:-1].reshape(DAYS,24,len(p))-273.15
    pr=np.maximum(0,vals['pr'][1:]).reshape(DAYS,24,len(p))*1000
    cloud=np.clip(vals['cloud'][:-1],0,1).reshape(DAYS,24,len(p))
    daily=(t.max(1),t.min(1),pr.sum(1),cloud.mean(1))
    b=build_many(*daily);assert b.shape==(len(p),365) and b.dtype==DTYPE
    return p,b,{'cells':len(p),'days':DAYS,'selected_hourly_bytes':sum(a.nbytes for a in vals.values()),'maximum_precipitation_mm':float(daily[2].max())}
def main():
    a=argparse.ArgumentParser();a.add_argument('plan');a.add_argument('--batch',type=int,default=0);args=a.parse_args();plan=json.loads(Path(args.plan).read_text());groups=plan['batches'][args.batch];assert 0<len(groups)<=64 and len({tuple(g['chunk']) for g in groups})==len(groups)
    pts=[tuple(p) for g in groups for p in g['points']];assert len(pts)==len(set(pts))
    key=os.environ.get('CDS_API_KEY');assert key;out=Path('arco-continental-output')/f'{args.batch:02}';out.mkdir(parents=True,exist_ok=True)
    ds=open_store(ERA,key);names={k:next(n for n in ALIAS[k] if n in ds.data_vars) for k in ('temp','pr','cloud')}
    # actual source geometry and chunk dimensions validated before requests
    assert np.allclose(ds.latitude.values[[0,-1]],[90,-90],atol=1e-5)
    assert np.allclose(ds.longitude.values[[0,-1]],[-180,179.75],atol=1e-5)
    assert all(list(ds[n].encoding.get('chunks'))[1:]==[4,4] for n in names.values())
    report={'source':'Official ECMWF ERA5 ARCO native 0.25','dates':'1991–2020','batch':args.batch,'source_chunks':len(groups),'requested_cells':len(pts),'fields':names,'groups':{}};started=time.monotonic()
    for group in groups:
        ident='_'.join(map(str,group['chunk']));clock=time.monotonic()
        try:
            p,b,checks=extract(ds,names,group);hashes={}
            for point,r in zip(p,b):
                f=out/(slug(point)+'.baseline.gz');raw=gzip.compress(r.tobytes(),mtime=0);f.write_bytes(raw);hashes[slug(point)]=hashlib.sha256(raw).hexdigest()
            report['groups'][ident]={'status':'ok','checks':checks,'sha256':hashes,'seconds':round(time.monotonic()-clock,3)}
        except Exception as e:
            status=getattr(e,'status',None) or getattr(e,'status_code',None);report['groups'][ident]={'status':'failed','points':group['points'],'exception_type':type(e).__name__,'http_status':status if isinstance(status,int) else None,'frames':[{'file':Path(f.filename).name,'function':f.name,'line':f.lineno} for f in traceback.extract_tb(e.__traceback__)[-5:]]}
        (out/'report.json').write_text(json.dumps(report,indent=2));print('chunk',ident,report['groups'][ident]['status'],report['groups'][ident].get('seconds'),flush=True)
        if report['groups'][ident].get('http_status') in (401,403,429):break
    report['complete_cells']=sum(len(g.get('sha256',{})) for g in report['groups'].values());report['missing_points']=[p for g in groups if report['groups'].get('_'.join(map(str,g['chunk'])),{}).get('status')!='ok' for p in g['points']];report['elapsed_seconds']=round(time.monotonic()-started,2);report['summary_bytes']=sum(p.stat().st_size for p in out.glob('*.baseline.gz'));(out/'report.json').write_text(json.dumps(report,indent=2));print({k:v for k,v in report.items() if k not in ('groups','missing_points')},flush=True)
if __name__=='__main__':main()
