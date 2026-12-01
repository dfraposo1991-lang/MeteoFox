"""Collect regional WMS snapshots; keep only valid images in a rolling UTC window."""
import io,json,hashlib
from datetime import datetime,timezone,timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request,urlopen
from PIL import Image
root=Path("data/satellite_archive")
root.mkdir(parents=True,exist_ok=True)
now=datetime.now(timezone.utc)
cutoff=now-timedelta(hours=3)
source=json.loads(Path("data/satellite_times.json").read_text())
bbox="-32,27,-5,45"
def dt(s): return datetime.fromisoformat(s.replace("Z","+00:00"))
result={"bbox":[-32,27,-5,45],"checked_utc":now.isoformat(),"layers":{}}
for mode,layer,key in [("geo","mtg_fd:rgb_geocolour","times_utc"),("fog","mtg_fd:rgb_fog","fog_times_utc")]:
    folder=root/mode
    folder.mkdir(exist_ok=True)
    for p in folder.glob("*.png"):
        try:
            if dt(p.stem.replace("_",":"))<cutoff:p.unlink()
        except ValueError: continue
    for stamp in sorted(source[key])[-19:]:
        if not cutoff<=dt(stamp)<=now:continue
        p=folder/(stamp.replace(":","_")+".png")
        if p.exists():continue
        try:
            q=urlencode(dict(service="WMS",version="1.1.1",request="GetMap",layers=layer,styles="",format="image/png",transparent="true",srs="EPSG:4326",bbox=bbox,width=1350,height=900,time=stamp,exceptions="application/vnd.ogc.se_xml"))
            with urlopen(Request("https://view.eumetsat.int/geoserver/wms?"+q,headers={"User-Agent":"MeteoFox archive","Cache-Control":"no-cache"}),timeout=15) as r:raw=r.read(8000001)
            with Image.open(io.BytesIO(raw)) as im:
                im.load()
                rgba=im.convert("RGBA")
                if rgba.size!=(1350,900) or not rgba.getchannel("A").getbbox():raise ValueError("invalid image")
                digest=hashlib.sha256(rgba.tobytes()).digest()
                for old in folder.glob("*.png"):
                    with Image.open(old) as prior:
                        if hashlib.sha256(prior.convert("RGBA").tobytes()).digest()==digest:raise ValueError("identical pixels")
                rgba.save(p,format="PNG")
        except Exception as e:print(mode,stamp,e,flush=True)
    result["layers"][mode]=[{"time":p.stem.replace("_",":"),"path":str(p)} for p in sorted(folder.glob("*.png"))]
(root/"manifest.json").write_text(json.dumps(result,indent=2))
