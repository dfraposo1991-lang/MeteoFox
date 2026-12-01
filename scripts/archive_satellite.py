"""Collect full-disk WMS snapshots; keep only valid images in a rolling UTC window."""
import io,json,hashlib,time,signal
started=time.monotonic()
def deadline(signum,frame): raise TimeoutError('total request deadline exceeded')
signal.signal(signal.SIGALRM,deadline)
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request,urlopen
from PIL import Image
root=Path("data/satellite_archive_disk")
root.mkdir(parents=True,exist_ok=True)
now=datetime.now(timezone.utc)
source=json.loads(Path("data/satellite_times.json").read_text())
bbox="-82,-82,82,82"
def dt(s): return datetime.fromisoformat(s.replace("Z","+00:00"))
result={"bbox":[-82,-82,82,82],"checked_utc":now.isoformat(),"layers":{}}
for mode,layer,key in [("geo","mtg_fd:rgb_geocolour","times_utc"),("fog","mtg_fd:rgb_fog","fog_times_utc")]:
    available=[dt(stamp) for stamp in source[key] if dt(stamp)<=now]
    folder=root/mode
    existing=[dt(p.stem.replace("_",":")) for p in folder.glob("*.jpg")]
    latest=max(available+existing,default=None)
    cutoff=latest-timedelta(hours=4) if latest else now-timedelta(hours=4)
    folder.mkdir(exist_ok=True)
    for p in folder.glob("*.jpg"):
        try:
            if dt(p.stem.replace("_",":"))<cutoff:p.unlink()
        except ValueError: continue
    known=set()
    for old in folder.glob("*.jpg"):
        with Image.open(old) as prior:
            known.add(hashlib.sha256(prior.convert("RGBA").tobytes()).digest())
    for stamp in sorted(source[key],reverse=True)[:25]:
        if not cutoff<=dt(stamp)<=now:continue
        p=folder/(stamp.replace(":","_")+".jpg")
        if p.exists():continue
        if time.monotonic()-started> (220 if mode=="geo" else 440): break
        try:
            signal.alarm(40)
            q=urlencode(dict(service="WMS",version="1.1.1",request="GetMap",layers=layer,styles="",format="image/jpeg",transparent="false",srs="EPSG:4326",bbox=bbox,width=2048,height=2048,time=stamp,exceptions="application/vnd.ogc.se_xml"))
            with urlopen(Request("https://view.eumetsat.int/geoserver/wms?"+q,headers={"User-Agent":"MeteoFox archive","Cache-Control":"no-cache"}),timeout=15) as r:
                raw=r.read(64*1024*1024+1)
                print(mode,stamp,"HTTP",r.status,"bytes",len(raw),"Content-Length",r.headers.get("Content-Length"),flush=True)
                if len(raw)>64*1024*1024:raise ValueError("response exceeds 64 MiB safety limit")
                expected=r.headers.get("Content-Length")
                if expected and len(raw)!=int(expected):raise ValueError("incomplete HTTP response")
            with Image.open(io.BytesIO(raw)) as im:
                im.load()
                rgba=im.convert("RGBA")
                if rgba.size!=(2048,2048) or all(lo==hi for lo,hi in im.convert("RGB").getextrema()):raise ValueError("invalid image")
                digest=hashlib.sha256(rgba.tobytes()).digest()
                if digest in known:raise ValueError("identical decoded pixels")
                if im.format!="JPEG":raise ValueError("server did not return JPEG")
                tmp=p.with_suffix(".tmp")
                tmp.write_bytes(raw)
                tmp.replace(p)
                known.add(digest)
                print(mode,stamp,"saved",flush=True)
        except Exception as e:print(mode,stamp,e,flush=True)
        finally:signal.alarm(0)
    result["layers"][mode]=[{"time":p.stem.replace("_",":"),"path":str(p)} for p in sorted(folder.glob("*.jpg"))]
(root/"manifest.json").write_text(json.dumps(result,indent=2))
for mode,frames in result["layers"].items():
    print(mode,"archived frames:",len(frames),flush=True)
if not any(result["layers"].values()):
    raise SystemExit("No archived frames available")
