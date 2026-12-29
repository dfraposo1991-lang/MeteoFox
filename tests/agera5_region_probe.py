"""Small one-time AgERA5 land/coast coverage and transfer-size test.
No main, operational forecasts, or recurring collections.
"""
import csv,datetime as dt, json,math,os,statistics,sys,time
from pathlib import Path
from agera5_pilot import API,DATASET,VARIABLES,FIELDS,START,END,EXPECTED,csv_content,classify_error
# The service CSV header, verified on four actual retrieved points.
FIELDS=[{'Solid_Precipitation_Duration_Fraction':'Precipitation_Solid_Duration_Fraction','Liquid_Precipitation_Duration_Fraction':'Precipitation_Rain_Duration_Fraction'}.get(k,k) for k in FIELDS]
REGIONS={'madeira_coast':[32.8,-17.1,32.6,-16.8], 'corvo':[39.8,-31.2,39.6,-31.0]}
def request(box):
    return {'variable':VARIABLES,'area':box,'date':[f'{START.isoformat()}/{END.isoformat()}'],'data_format':'csv'}
def analyse(path,box):
    from io import StringIO
    reader=csv.DictReader(StringIO(csv_content(path)))
    assert {'valid_time','latitude','longitude',*FIELDS}<=set(reader.fieldnames or [])
    buckets={}
    for r in reader:
        d=dt.date.fromisoformat(r['valid_time'][:10])
        if not START<=d<=END:continue
        lat,lon=round(float(r['latitude']),1),round(float(r['longitude']),1)
        n,w,s,e=box
        if not s-1e-5<=lat<=n+1e-5 or not w-1e-5<=lon<=e+1e-5:raise ValueError('Returned grid out of bounds')
        b=buckets.setdefault((lat,lon),{'days':set(),'complete':0,'months':{m:[0.0,0.0,0.0,0] for m in range(1,13)}})
        if d in b['days']:raise ValueError('Duplicate point/date')
        b['days'].add(d)
        try:v=[float(r[k]) for k in FIELDS]
        except ValueError:continue
        if not all(map(math.isfinite,v)):continue
        tx,tn,pr,cloud,wet,solid,liquid,snow,snow_lwe=v
        if not(180<tn<=tx<350 and pr>=0 and all(0<=x<=1 for x in [cloud,wet,solid,liquid]) and snow>=0 and snow_lwe>=0):continue
        b['complete']+=1
        m=b['months'][d.month];m[0]+=tx-273.15;m[1]+=tn-273.15;m[2]+=pr;m[3]+=1
    cells=[]
    for (lat,lon),b in sorted(buckets.items()):
        cell={'lat':lat,'lon':lon,'dates':len(b['days']),'valid_dates':b['complete'],'complete':b['complete']==EXPECTED and len(b['days'])==EXPECTED}
        if cell['complete']:
            cell['annual_precip_mm']=round(sum(m[2] for m in b['months'].values())/30,1)
            cell['months']=[{'month':i,'tmax_c':round(m[0]/m[3],2),'tmin_c':round(m[1]/m[3],2),'precipitation_mm':round(m[2]/30,1)} for i,m in b['months'].items()]
        cells.append(cell)
    return {'box':box,'cells_returned':len(cells),'complete_cells':sum(c['complete'] for c in cells),'raw_bytes':path.stat().st_size,'cells':cells}
def main():
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('CDS_API_KEY not configured; no request sent.')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    out=Path(sys.argv[1] if len(sys.argv)>1 else 'agera5-region-output');out.mkdir(exist_ok=True,parents=True)
    report={}
    for name,box in REGIONS.items():
        dest=out/(name+'.csv');start=time.monotonic()
        try:
            if not dest.exists():
                tmp=out/(name+'.part');api.retrieve(DATASET,request(box),str(tmp));tmp.replace(dest)
            stat=analyse(dest,box);stat['seconds']=round(time.monotonic()-start,1);report[name]=stat
            print(name,stat['cells_returned'],'cells',stat['complete_cells'],'fully valid; file bytes',stat['raw_bytes'])
        except Exception as e:
            report[name]={'box':box,'status':'failed',**classify_error(e)}
            print(name,'failed',json.dumps(classify_error(e)))
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name].get('status')=='failed':break
    if len(report)!=len(REGIONS) or any(v.get('status')=='failed' for v in report.values()):raise SystemExit('Regional coverage not yet validated.')
if __name__=='__main__':main()
