import json, hashlib, io, time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from PIL import Image

manifest=json.loads(Path("data/satellite_times.json").read_text())
report={}
for layer,key in [("mtg_fd:rgb_geocolour","times_utc"),("mtg_fd:rgb_fog","fog_times_utc")]:
    rows=[]
    seen={}
    for stamp in manifest[key][-36:]:
        row={"time":stamp}
        try:
            params=dict(service="WMS",version="1.1.1",request="GetMap",layers=layer,styles="",format="image/png",transparent="true",srs="EPSG:4326",bbox="-16,35,-6,44",width=256,height=256,time=stamp,exceptions="application/vnd.ogc.se_xml")
            req=Request("https://view.eumetsat.int/geoserver/wms?"+urlencode(params),headers={"User-Agent":"MeteoFox history diagnostic","Cache-Control":"no-cache"})
            with urlopen(req,timeout=15) as response:
                raw=response.read(2000000)
            with Image.open(io.BytesIO(raw)) as im:
                pixels=im.convert("RGBA")
                if pixels.size!=(256,256): raise ValueError("unexpected dimensions")
                if not pixels.getbbox(): raise ValueError("transparent image")
                digest=hashlib.sha256(pixels.tobytes()).hexdigest()
                row.update(status="duplicate" if digest in seen else "image",sha256=digest,duplicate_of=seen.get(digest))
                seen.setdefault(digest,stamp)
        except Exception as exc:
            row.update(status="unavailable",error=str(exc))
        rows.append(row)
        print(layer,row,flush=True)
        time.sleep(1)
    report[layer]=rows
Path("satellite-history-report.json").write_text(json.dumps(report,indent=2))
