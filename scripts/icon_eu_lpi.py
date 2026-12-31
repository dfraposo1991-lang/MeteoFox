"""Optional DWD ICON-EU LPI, collected with the normal ICON Global cycle.

Only exact maxima in the canonical 3-hour windows; never a separate
workflow, never a substitute run, never a global extrapolation.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta, timezone
from pathlib import Path
import tempfile
import urllib.request
import numpy as np
from eccodes import codes_grib_new_from_file, codes_get, codes_get_values, codes_release

UUID = "832c1507fbc73eb384139890094d2c60"
BASE = "https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p"
LEADS = tuple(range(9,55,3))
FIELD_DIR = "v26-a3"
SHAPE = (193,317)
X,Y = np.meshgrid(np.arange(-49,30.001,.25),np.arange(17,65.001,.25))
STAMP = "%Y%m%d%H"

def atomic(path, **data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,suffix=".npz",delete=False) as f:
        tmp=Path(f.name)
    try:
        np.savez_compressed(tmp,**data)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)

def url(cycle,param,h):
    return f"{BASE}/{param}/r/{cycle:%Y-%m-%dT%H}:00/s/PT{h:03}H00M.grib2"

def interval_start(hour):
    # DWD LPI changes aggregation after +48 h: the terminal +51/+54
    # GRIB is already the maximum for its three-hour interval. Earlier
    # validities are hourly maxima. Reject partial longer-window endpoints.
    if hour <= 48:
        return hour-1
    if hour in (51,54):
        return hour-3
    raise ValueError("Non-terminal extended ICON-EU interval")


def decode(path, param, cycle=None, hour=None):
    with open(path,"rb") as f:
        g=codes_grib_new_from_file(f)
        if g is None: raise ValueError("Empty ICON-EU GRIB")
        try:
            if codes_get(g,"uuidOfHGrid")!=UUID or codes_get(g,"shortName")!={"CLAT":"tlat","CLON":"tlon"}.get(param,param):
                raise ValueError("ICON-EU grid/parameter mismatch")
            if param=="LPI_CON_MAX" and (codes_get(g,"paramId")!=503673 or
                codes_get(g,"dataDate")!=int(cycle.strftime("%Y%m%d")) or
                codes_get(g,"dataTime")!=cycle.hour*100 or codes_get(g,"stepType")!="max" or
                int(codes_get(g,"startStep"))!=interval_start(hour) or int(codes_get(g,"endStep"))!=hour or
                codes_get(g,"units")!="J kg-1"):
                raise ValueError("ICON-EU run or interval mismatch")
            a=codes_get_values(g)
            if not np.isfinite(a).all() or (param=="LPI_CON_MAX" and (a.min() < -1e-6 or a.max()>=9999)):
                raise ValueError("ICON-EU values invalid")
        finally: codes_release(g)
        extra=codes_grib_new_from_file(f)
        if extra is not None:
            codes_release(extra);raise ValueError("Unexpected additional GRIB message")
    return a

def request(cycle,param,h):
    with tempfile.NamedTemporaryFile(suffix=".grib2") as f:
        with urllib.request.urlopen(url(cycle,param,h),timeout=30) as resp:
            blob=resp.read(25_000_001)
        if not (16<len(blob)<=25_000_000 and blob[:4]==b"GRIB" and blob[-4:]==b"7777"):
            raise ValueError("Incomplete ICON-EU download")
        f.write(blob);f.flush()
        return decode(f.name,param,cycle,h)

def ecef(x,y):
    lo=np.deg2rad(x);la=np.deg2rad(y)
    return np.stack([np.cos(la)*np.cos(lo),np.cos(la)*np.sin(lo),np.sin(la)],axis=-1)*6371.2

def make_grid(lon,lat):
    from scipy.spatial import cKDTree
    if lon.shape!=lat.shape or len(lon)!=768608:raise ValueError("ICON-EU grid size")
    tree=cKDTree(ecef(lon,lat));valid=np.ones(SHAPE,bool)
    for ox,oy in [(-.125,-.125),(-.125,.125),(.125,-.125),(.125,.125),(0,0)]:
        d,_=tree.query(ecef(X+ox,Y+oy),workers=2);valid&=d<=7.15
    rr=np.rint((lat-17)*4).astype(int);cc=np.rint((lon+49)*4).astype(int)
    ok=(rr>=0)&(rr<SHAPE[0])&(cc>=0)&(cc<SHAPE[1]);idx=np.flatnonzero(ok);bins=rr[ok]*SHAPE[1]+cc[ok]
    ns=np.bincount(bins,minlength=X.size)
    valid&=ns.reshape(SHAPE)>0
    if valid.sum()!=35471:raise ValueError("Unexpected ICON-EU coverage")
    return idx,bins,ns,valid

def grid(cache,cycle,fetch=request):
    p=cache/"icon-eu-grid.npz"
    try:
        with np.load(p,allow_pickle=False) as a:
            if a["uuid"].item()!=UUID:raise ValueError("UUID")
            idx,bins,ns,valid=[a[k] for k in ("idx","bins","ns","valid")]
        if valid.shape!=SHAPE or valid.dtype!=bool or valid.sum()!=35471 or idx.shape!=bins.shape or ns.shape!=(X.size,) or np.any(idx<0) or np.any(idx>=768608) or np.any(bins<0) or np.any(bins>=X.size) or not np.array_equal(np.bincount(bins,minlength=X.size),ns):
            raise ValueError("Grid cache")
        return idx,bins,ns,valid
    except (OSError,ValueError,KeyError):
        lat=fetch(cycle,"CLAT",0);lon=fetch(cycle,"CLON",0)
        idx,bins,ns,valid=make_grid(lon,lat)
        atomic(p,uuid=UUID,idx=idx,bins=bins,ns=ns,valid=valid)
        return idx,bins,ns,valid

def filepath(shared,cycle,lead):
    return shared/"fields"/cycle.strftime(STAMP)/FIELD_DIR/f"icon-eu-lpi-{lead:03}.npz"

def load(path,cycle,lead):
    with np.load(path,allow_pickle=False) as a:
        if (a["cycle"].item()!=cycle.strftime(STAMP) or a["lead"].item()!=lead or a["start"].item()!=lead-3 or a["uuid"].item()!=UUID or a["parameter"].item()!="LPI_CON_MAX"):
            raise ValueError("ICON-EU interval metadata")
        mean=a["mean"];valid=a["valid"]
    if mean.shape!=SHAPE or valid.shape!=SHAPE or valid.dtype!=bool or valid.sum()!=35471 or not np.isfinite(mean[valid]).all() or (mean[valid]<0).any() or (mean[valid]>=9999).any() or not np.isnan(mean[~valid]).all():
        raise ValueError("ICON-EU raster")
    return mean,valid

def ready(shared,cycle,lead):
    try:load(filepath(shared,cycle,lead),cycle,lead);return True
    except (OSError,ValueError,KeyError):return False

def collect(directory,cycle,fetch=request,leads=LEADS):
    """Reuse partial hourly files; finished groups are read, never re-requested."""
    if cycle.utcoffset()!=timedelta(0) or cycle.hour%6 or cycle.minute or cycle.second:
        raise ValueError("Not a canonical ICON Global cycle")
    directory=Path(directory);shared=directory/"shared";cache=directory/"lpi-cache"
    cache.mkdir(parents=True,exist_ok=True)
    root=cache/cycle.strftime(STAMP);root.mkdir(exist_ok=True)
    todo=[h for h in leads if not ready(shared,cycle,h)]
    if not todo:return True
    idx,bins,ns,valid=grid(cache,cycle,fetch)
    def hour(h):
        path=root/f"{h:03}.npz"
        try:
            with np.load(path,allow_pickle=False) as a:
                if a["cycle"].item()!=cycle.strftime(STAMP) or a["hour"].item()!=h or a["uuid"].item()!=UUID:raise ValueError("Hour identity")
                start=a["start"].item() if "start" in a else h-1
                if start!=interval_start(h):raise ValueError("Cached interval mismatch")
                value=a["value"]
            if value.shape!=idx.shape or not np.isfinite(value).all() or (value<0).any() or (value>=9999).any():raise ValueError("Hour values")
            return value
        except (OSError,ValueError,KeyError):
            a=fetch(cycle,"LPI_CON_MAX",h)
            if a.shape!=(768608,) or not np.isfinite(a).all() or (a<0).any() or (a>=9999).any():raise ValueError("Native LPI")
            value=a[idx].astype("f4")
            atomic(path,cycle=cycle.strftime(STAMP),hour=h,start=interval_start(h),uuid=UUID,value=value)
            return value
    def group(h):
        try:
            native=hour(h) if h>48 else np.maximum.reduce([hour(t) for t in range(h-2,h+1)])
            mean=(np.bincount(bins,weights=native,minlength=X.size)/np.maximum(ns,1)).reshape(SHAPE)
            mean=np.where(valid,mean,np.nan).astype("f4")
            p=filepath(shared,cycle,h)
            atomic(p,cycle=cycle.strftime(STAMP),lead=h,start=h-3,uuid=UUID,parameter="LPI_CON_MAX",mean=mean,valid=valid)
            load(p,cycle,h)
            for t in range(h-2,h+1):(root/f"{t:03}.npz").unlink(missing_ok=True)
            return True
        except Exception as exc:
            print(f"ICON-EU LPI +{h} pending: {exc}",flush=True);return False
    with ThreadPoolExecutor(max_workers=4) as pool:done=list(pool.map(group,todo))
    return all(done)

def collect_optional(directory,cycle):
    """Independent progress receipt; a failed LPI fetch cannot block Global."""
    try:
        import shutil
        cache=Path(directory)/"lpi-cache"
        keep={ (cycle-timedelta(hours=h)).strftime(STAMP) for h in (0,6,12,18)}
        if cache.exists():
            for d in cache.iterdir():
                if d.is_dir() and len(d.name)==10 and d.name.isdigit() and d.name not in keep:shutil.rmtree(d)
        if collect(directory,cycle):
            tmp=Path(directory)/"lpi-cycle.tmp";tmp.write_text(cycle.strftime(STAMP));tmp.replace(Path(directory)/"lpi-cycle")
    except Exception as exc:print(f"ICON-EU LPI pending: {exc}",flush=True)
