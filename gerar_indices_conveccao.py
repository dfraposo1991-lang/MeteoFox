"""Experimental environmental convection indices, not cloud or lightning forecasts."""
import json
import os
from pathlib import Path
from meteofox_domains import AREA_A, restored
from datetime import datetime,timedelta
from tempfile import TemporaryDirectory
import numpy as np
from eccodes import codes_grib_new_from_file,codes_get,codes_get_array,codes_release
from scripts.ifs_fields import Client

def read(path,run,step):
    fields={}
    with path.open("rb") as f:
        while (g:=codes_grib_new_from_file(f)) is not None:
            try:
                p=codes_get(g,"shortName")
                if p not in ("mucape","r","t","q","sp"): continue
                level=int(codes_get(g,"level"))
                assert int(codes_get(g,"dataDate"))==int(run.strftime("%Y%m%d"))
                assert int(codes_get(g,"dataTime"))==run.hour*100 and int(codes_get(g,"endStep"))==step
                if p=="r": assert int(codes_get(g,"level"))==700 and codes_get(g,"units")=="%"
                if p=="t": assert level in (500,700,850) and codes_get(g,"units")=="K"
                if p=="q": assert level in (700,850) and codes_get(g,"units") in ("kg kg**-1","kg kg-1","kg/kg")
                if p=="sp": assert codes_get(g,"units")=="Pa"
                if p=="mucape": assert codes_get(g,"units") in ("J kg**-1","J kg-1","J/kg")
                nx,ny=int(codes_get(g,"Ni")),int(codes_get(g,"Nj"))
                lat=codes_get_array(g,"latitudes").reshape(ny,nx)[:,0]
                lon=codes_get_array(g,"longitudes").reshape(ny,nx)[0,:]
                lon=np.where(lon>180,lon-360,lon)
                west,east,south,north=AREA_A
                ix=np.where((lon>=west)&(lon<=east))[0]
                iy=np.where((lat>=south)&(lat<=north))[0]
                ix=ix[np.argsort(lon[ix])];iy=iy[np.argsort(lat[iy])]
                x,y=lon[ix],lat[iy]
                assert np.allclose([x[0],x[-1],y[0],y[-1]],AREA_A) and np.allclose(np.diff(x),.25) and np.allclose(np.diff(y),.25)
                a=codes_get_array(g,"values").reshape(ny,nx)[np.ix_(iy,ix)]
                a=np.where(np.isfinite(a)&(abs(a)<1e8),a,np.nan)
                fields[p,level]=(x,y,a)
            finally: codes_release(g)
    return fields

K_SOURCE = "https://forecast.weather.gov/glossary.php?word=k-index"
DEWPOINT_SOURCE = "https://archive.eol.ucar.edu/projects/ceop/dm/documents/refdata_report/eqns.html"

def dewpoint(q, pressure):
    # Specific humidity to vapour pressure (hPa), then Bolton (1980).
    valid = np.isfinite(q) & (q > 0) & (q < 1)
    vapour = pressure * np.where(valid, q, np.nan) / (0.622 + 0.378 * q)
    log_ratio = np.log(vapour / 6.112)
    return 243.5 * log_ratio / (17.67 - log_ratio)

def k_index(t850, t700, t500, q850, q700, surface_pressure):
    # NOAA/NWS uses temperatures and dew points in Celsius.
    td850, td700 = dewpoint(q850, 850), dewpoint(q700, 700)
    values = (t850 - t500) + td850 - ((t700 - 273.15) - td700)
    return np.where((surface_pressure >= 85000) & np.isfinite(values), values, np.nan)

def write_k_frame(client, run, step, tmp, out):
    fields = {}
    for levtype, param, levels in (("pl", "t", [500, 700, 850]),
                                  ("pl", "q", [700, 850]), ("sfc", "sp", None)):
        path = Path(tmp) / "k.grib2"
        path.unlink(missing_ok=True)
        args = dict(date=run.strftime("%Y%m%d"), time=run.hour, stream="oper",
                    type="fc", levtype=levtype, step=step, param=param, target=str(path))
        if levels is not None:
            args["levelist"] = levels
        client.retrieve(**args)
        fields.update(read(path, run, step))
    x, y, t850 = fields["t", 850]
    assert all(np.array_equal(x, f[0]) and np.array_equal(y, f[1]) for f in fields.values())
    (surface_pressure,) = (f[2] for (param, _), f in fields.items() if param == "sp")
    values = k_index(t850, fields["t", 700][2], fields["t", 500][2],
                     fields["q", 850][2], fields["q", 700][2], surface_pressure)
    assert np.isfinite(values).any()
    valid = (run + timedelta(hours=step)).isoformat()
    name = f"forecast_A_k_index_{step:03d}.json"
    frame = dict(step=step, resolution=.25, valid_utc=valid, x=x.tolist(), y=y.tolist(),
                 k_index=np.where(np.isfinite(values), np.round(values, 1), None).tolist(),
                 source="ECMWF IFS Open Data", method=K_SOURCE, dewpoint_method=DEWPOINT_SOURCE)
    (out / name).write_text(json.dumps(dict(run_utc=run.isoformat(), frame=frame),
                                      separators=(",", ":"), allow_nan=False))
    return dict(step=step, valid_utc=valid, file=name)

def main():
    m=json.loads(Path("dados_meteofox_48h/ultimo_run.json").read_text())
    run=datetime.fromisoformat(m["run"].replace("Z","+00:00"))
    out=Path("MeteoFox_48h_"+run.strftime("%Y%m%d_%HUTC"))
    client=Client(source="ecmwf",model="ifs",resol="0p25")
    indexes={p: [] for p in ("tcucb", "k_index") if not restored("A_" + p)}
    with TemporaryDirectory() as tmp:
        for step in range(9,94,3):
            try:
                if "k_index" in indexes:
                    indexes["k_index"].append(write_k_frame(client, run, step, tmp, out))
            except Exception:
                import traceback
                print("K index", step, repr(run), flush=True)
                traceback.print_exc()
            if "tcucb" not in indexes:
                continue
            try:
                fields={}
                for lev,param,level in [("sfc","mucape",None),("pl","r",700),("pl","t",500)]:
                    path=Path(tmp)/"field.grib2";path.unlink(missing_ok=True)
                    args=dict(date=run.strftime("%Y%m%d"),time=run.hour,stream="oper",type="fc",levtype=lev,step=step,param=param,target=str(path))
                    if level: args["levelist"]=level
                    client.retrieve(**args)
                    if param=="mucape" and step<=54 and os.getenv("METEOFOX_V16D_SHARED"):
                        try:
                            import avisos_shared
                            from avisos_recovery import Task
                            avisos_shared.capture(Path(os.environ["METEOFOX_V16D_SHARED"]),
                                                  Task(run,"ifs","0p25",step,"mucape"),path)
                        except Exception as exc:
                            print(f"Partilha MUCAPE +{step}: {exc}",flush=True)
                    fields.update({name:field for (name,_),field in read(path,run,step).items()})
                x,y,cape=fields["mucape"]
                for p in ("r","t"):
                    assert np.array_equal(x,fields[p][0]) and np.array_equal(y,fields[p][1])
                rh=fields["r"][2];temp=fields["t"][2]
                good=np.isfinite(cape)&np.isfinite(rh)&np.isfinite(temp)&(cape>=-1)&(rh>=-1)&(rh<=150)&(temp>150)&(temp<330)
                print("Valid cells",step,int(good.sum()),"/",good.size,flush=True)
                if not good.any(): raise ValueError("No physically valid cells")
                cape=np.maximum(cape,0);rh=np.clip(rh,0,100)
                # Índices experimentais próprios do MeteoFox, sem referência publicada
                # identificada para as fórmulas, os limiares ou a calibração.
                # O ECMWF fornece MUCAPE, HR a 700 hPa e T a 500 hPa:
                # https://www.ecmwf.int/en/forecasts/datasets/open-data

                # A escala 0–100 é adimensional e descreve o potencial convectivo.
                moist=np.clip((rh-35)/40,0,1)
                buoy=np.clip(cape/1500,0,1)
                scores={"tcucb":100*buoy*moist}
                for product,a in scores.items():
                    name=f"forecast_A_{product}_{step:03d}.json"
                    valid=(run+timedelta(hours=step)).isoformat()
                    frame=dict(step=step,resolution=.25,valid_utc=valid,x=x.tolist(),y=y.tolist(),experimental=True)
                    frame[product]=np.where(good,np.round(a,1),None).tolist()
                    (out/name).write_text(json.dumps(dict(run_utc=run.isoformat(),frame=frame),separators=(",",":"),allow_nan=False))
                    indexes[product].append(dict(step=step,valid_utc=valid,file=name))
            except Exception as exc:
                import traceback
                print("Convection",step,repr(exc),flush=True)
                traceback.print_exc()
    for product,frames in indexes.items():
        (out/f"forecast_A_{product}_index.json").write_text(json.dumps(dict(run_utc=run.isoformat(),frames=frames,experimental=product!="k_index")))
if __name__=="__main__": main()
