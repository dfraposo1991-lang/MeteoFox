"""One-time four-point AgERA5 test; official CDS daily time series, no forecast RUN.
The CDS download form generated example uses location (latitude/longitude),
date (list of slash-delimited dates), variable and data_format. The public
process schema omits location/date despite requiring them in the form.
Limit to 1991–2020 at source; validate the returned calendar. No token in output.
"""
import csv,datetime as dt,io,json,math,os,statistics,zipfile,sys,re
from pathlib import Path
DATASET='sis-agrometeorological-indicators-timeseries'
API='https://cds.climate.copernicus.eu/api'
VARIABLES=['2m_temperature_24_hour_maximum','2m_temperature_24_hour_minimum','precipitation_flux','cloud_cover_24_hour_mean','precipitation_duration_fraction','solid_precipitation_duration_fraction','liquid_precipitation_duration_fraction','snow_thickness_24_hour_mean','snow_thickness_lwe_24_hour_mean']
FIELDS=['Temperature_Air_2m_Max_24h','Temperature_Air_2m_Min_24h','Precipitation_Flux','Cloud_Cover_Mean_24h','Precipitation_Duration_Fraction','Solid_Precipitation_Duration_Fraction','Liquid_Precipitation_Duration_Fraction','Snow_Thickness_Mean_24h','Snow_Thickness_LWE_Mean_24h']
# Known land-centre grid points; verify coordinates and valid coverage rather
# than allowing silent nearest-neighbour replacement with a different island.
POINTS={'paris':[48.8,2.3],'valencia':[39.5,-0.4],'ponta_delgada':[37.8,-25.7],'funchal':[32.7,-16.9]}
START=dt.date(1991,1,1);END=dt.date(2020,12,31)
EXPECTED=(END-START).days+1
def request(point):
    lat,lon=point
    return {'variable':VARIABLES,'location':{'longitude':lon,'latitude':lat},'date':[f'{START.isoformat()}/{END.isoformat()}'],'data_format':'csv'}
def csv_content(p):
    data=p.read_bytes()
    if data[:2]==b'PK':
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names=[n for n in z.namelist() if n.lower().endswith('.csv')]
            if len(names)!=1:raise ValueError('Expected exactly one CSV')
            data=z.read(names[0])
    return data.decode('utf-8-sig')
def normalise(path,point):
    rows={}
    lat0,lon0=point
    reader=csv.DictReader(io.StringIO(csv_content(path)))
    required={'time','latitude','longitude',*FIELDS}
    if not required<=set(reader.fieldnames or []):raise ValueError('Unexpected CSV field names')
    for r in reader:
        date=dt.date.fromisoformat(r['time'][:10])
        if not START<=date<=END:continue
        lat,lon=float(r['latitude']),float(r['longitude'])
        if abs(lat-lat0)>1e-4 or abs(lon-lon0)>1e-4:raise ValueError('Returned a different grid point')
        if date in rows:raise ValueError('Duplicate date')
        tx,tn,pr,cloud,wet,solid,liquid,snow,snow_lwe=[float(r[k]) for k in FIELDS]
        if not all(map(math.isfinite,(tx,tn,pr,cloud,wet,solid,liquid,snow,snow_lwe))):raise ValueError('Missing or non-finite climate sample')
        if not 180<tn<=tx<350 or pr<0 or not 0<=cloud<=1 or not 0<=wet<=1 or not 0<=solid<=1 or not 0<=liquid<=1 or snow<0 or snow_lwe<0:raise ValueError('Physical bounds or units failed')
        rows[date]={'date':date.isoformat(),'tmax_c':tx-273.15,'tmin_c':tn-273.15,'precipitation_mm':pr,'cloud_fraction':cloud,'wet_fraction':wet,'solid_fraction':solid,'liquid_fraction':liquid,'snow_depth_cm':snow,'snow_lwe_cm':snow_lwe}
    if len(rows)!=EXPECTED or any(START+dt.timedelta(days=i) not in rows for i in range(EXPECTED)):raise ValueError('Incomplete 1991–2020 baseline')
    stats=[]
    for month in range(1,13):
        subset=[v for d,v in rows.items() if d.month==month]
        precip=sum(v['precipitation_mm'] for v in subset)/30
        stats.append({'month':month,'tmax_c':round(statistics.mean(v['tmax_c'] for v in subset),2),'tmin_c':round(statistics.mean(v['tmin_c'] for v in subset),2),'precipitation_mm':round(precip,2),'wet_day_frequency':round(statistics.mean(v['precipitation_mm']>=1 for v in subset),4),'cloud_fraction':round(statistics.mean(v['cloud_fraction'] for v in subset),4),'solid_duration_fraction':round(statistics.mean(v['solid_fraction'] for v in subset),4),'liquid_duration_fraction':round(statistics.mean(v['liquid_fraction'] for v in subset),4),'snow_depth_cm':round(statistics.mean(v['snow_depth_cm'] for v in subset),3),'snow_lwe_cm':round(statistics.mean(v['snow_lwe_cm'] for v in subset),3),'samples':len(subset)})
    return {'point':point,'source':DATASET,'period':'1991–2020','days':len(rows),'months':stats},[rows[d] for d in sorted(rows)]
def classify_error(e):
    # Only numerical HTTP status and fixed labels may leave the job. Never print
    # a request, header, response body, token, signed URL or full exception.
    response=getattr(e,'response',None)
    status=getattr(response,'status_code',None)
    message=str(e)
    if response is not None:
        try:message+=' '+response.text[:8000]
        except Exception:pass
    if not isinstance(status,int):
        m=re.search(r'\b(400|401|403|404|408|409|422|429|500|502|503|504)\b',message)
        status=int(m.group(1)) if m else None
    lower=message.lower()
    if any(w in lower for w in ('licence','license','terms of use','terms and conditions','required agreements')):kind='licence_or_terms'
    elif status==401 or any(w in lower for w in ('unauthenticated','unauthorized','invalid token','authentication failed','invalid credentials')):kind='authentication'
    elif status in (400,422):kind='invalid_request'
    elif status==403:kind='access_denied'
    elif status==429:kind='quota_or_rate_limit'
    elif status and status>=500:kind='provider_unavailable'
    elif isinstance(e,ValueError):kind='validation'
    else:kind='unknown'
    return {'error_type':type(e).__name__,'http_status':status,'category':kind}
def main():
    out=Path(sys.argv[1] if len(sys.argv)>1 else 'agera5-pilot-output');out.mkdir(parents=True,exist_ok=True)
    key=os.environ.get('CDS_API_KEY')
    if not key:raise SystemExit('CDS_API_KEY not configured; no request sent.')
    if key!=key.strip() or any(c.isspace() for c in key) or key.lower().startswith(('url:','key:')):raise SystemExit('CDS_API_KEY format contains whitespace or label; use the token value only. No request sent.')
    import cdsapi
    api=cdsapi.Client(url=API,key=key,quiet=True,debug=False,timeout=90)
    report={}
    for name,p in POINTS.items():
        dest=out/(name+'.csv')
        try:
            if not dest.exists():
                tmp=out/(name+'.part');api.retrieve(DATASET,request(p),str(tmp));tmp.replace(dest)
            stat,days=normalise(dest,p)
            (out/(name+'-daily.json')).write_text(json.dumps(days,separators=(',',':')))
            report[name]=stat
            print(name,'coverage',stat['days'],'days',p)
        except Exception as e:
            report[name]={'point':p,'status':'failed',**classify_error(e)}
            print(name,'failed',json.dumps(classify_error(e)))
        (out/'report.json').write_text(json.dumps(report,indent=2))
        if report[name].get('status')=='failed' and report[name].get('category')!='validation':break
    if any(v.get('status')=='failed' for v in report.values()):raise SystemExit('Pilot incomplete; do not activate calendar.')
if __name__=='__main__':main()
