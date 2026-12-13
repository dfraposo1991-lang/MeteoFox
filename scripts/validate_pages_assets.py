#!/usr/bin/env python3
"""Shared MeteoFox Pages asset guard. Fails closed before deployment."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from meteofox_domains import AREA_A, AREA_B, AREA_C
REQUIRED = (
    "index.html", "mapa.html", "space-weather.html", "laboratorio.html",
    "meteofox-logo.png", "MeteoFox_icon_v1_solid.svg",
    "meteofox-favicon-32.png", "meteofox_satelite.js",
    "meteofox_language.js", "meteofox_language.css",
    "meteofox_fog_mask.js", "meteofox_aviation_snapshot.js", "meteofox_warning_aviation.js", "meteofox_ru_aviation.js",
    "meteofox_meteograma.js", "meteofox_meteograma.css",
    "meteofox_keyboard.js", "fox_verified.js", "fox_verified.css",
    "meteofox_conveccao.js", "meteofox_analysis.js", "fox-verified-skewt.html",
)
OPTIONAL = ("favicon.ico", "MeteoFox_logo_v1.svg")


def preserve_forecasts(public):
    """Choose a complete, internally consistent product, never mix cycles."""
    import json, math
    from datetime import datetime, timedelta
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError, URLError
    import time
    from concurrent.futures import ThreadPoolExecutor
    base = "https://dfraposo1991-lang.github.io/MeteoFox/"
    def remote(name):
        for attempt in range(4):
            try:
                with urlopen(Request(base + name, headers={"User-Agent":"MeteoFox", "Cache-Control":"no-cache"}), timeout=30) as response:
                    return json.load(response)
            except HTTPError as exc:
                if exc.code == 404:
                    return None
                if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                    raise
            except (URLError, TimeoutError):
                if attempt == 3:
                    raise
            delay = 2 ** (attempt + 1)
            print(f"{name}: retry {attempt+1}/3 in {delay}s", flush=True)
            time.sleep(delay)
    def dt(value):
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    def collect(region, product, reader, *, allow_legacy=False):
        prefix = f"forecast_{region}_{product}"
        index = reader(prefix + "_index.json")
        if index is None:
            return None
        cycle = dt(index["run_utc"])
        expected = set(range(9, 55 if region == "B" else 94, 3))
        frames = index["frames"]
        if {m["step"] for m in frames} != expected or len(frames) != len(expected):
            raise ValueError(f"{prefix}: incomplete forecast")
        bounds_target = AREA_C if product == 'thetae' else AREA_B if region == 'B' else AREA_A
        resolution = .1 if region == "B" else (.5 if product == "thetae" else .25)
        def check(meta):
            step = meta["step"]
            name = f"{prefix}_{step:03d}.json"
            if meta["file"] != name:
                raise ValueError("Unexpected frame filename")
            data = reader(name)
            f = data["frame"]
            if dt(data["run_utc"]) != cycle or f["step"] != step or dt(f["valid_utc"]) != cycle + timedelta(hours=step):
                raise ValueError("Mixed forecast cycles")
            if dt(meta["valid_utc"]) != dt(f["valid_utc"]):
                raise ValueError("Invalid index validity")
            x, y = f["x"], f["y"]
            if f["resolution"] != resolution or any(len(a)<2 or any(abs(v-u-resolution)>1e-5 for u,v in zip(a,a[1:])) for a in (x,y)):
                raise ValueError("Invalid grid resolution")
            bounds = bounds_target
            legacy = (-40,0,25,50)
            actual = (x[0],x[-1],y[0],y[-1])
            supported = (bounds, legacy) if region == "A" and product != "thetae" and allow_legacy else (bounds,)
            if not any(all(abs(a-b)<1e-5 for a,b in zip(actual, candidate)) for candidate in supported):
                raise ValueError("Invalid grid bounds")
            if product == "temperature" and (f.get("parameter") != "2t" or f.get("unit") != "°C"):
                raise ValueError("Invalid 2 m temperature metadata")
            if product == "gust":
                fields = (product, "u", "v")
            elif product == "cloud_rgb":
                fields = (product, "lcc", "mcc", "hcc")
            else:
                fields = (product,)
            for field in fields:
                values = f[field]
                # IFS may omit 10fg beyond +54h; preserve explicit missing data.
                if values is None and product == 'gust' and field == 'gust' and region == 'A' and step > 54:
                    continue
                if not isinstance(values, list) or len(values)!=len(y) or any(len(row)!=len(x) for row in values):
                    raise ValueError("Invalid field shape")
                if any(v is not None and (not isinstance(v,(int,float)) or not math.isfinite(v)) for row in values for v in row):
                    raise ValueError("Invalid field values")
                if product == "cloud_rgb" and any(v is None or not 0 <= v <= 100 for row in values for v in row):
                    raise ValueError(f"{field}: invalid cloud coverage")
                if product == "temperature" and any(v is None or not -123.2 <= v <= 76.9 for row in values for v in row):
                    raise ValueError("Invalid 2 m temperature in Celsius")
                if product != "ceiling" and not any(v is not None for row in values for v in row):
                    raise ValueError("Empty field")
            return name,data
        with ThreadPoolExecutor(max_workers=6) as pool:
            files = dict(pool.map(check, frames))
        geometries = {(data["frame"]["x"][0],data["frame"]["x"][-1],data["frame"]["y"][0],data["frame"]["y"][-1]) for data in files.values()}
        if len(geometries) != 1:
            raise ValueError("Mixed forecast bounds")
        files[prefix+"_index.json"] = index
        missing = sum(data['frame'].get(product) is None for name,data in files.items() if name != prefix+'_index.json')
        return cycle, files, missing, geometries.pop() == bounds_target
    def local(name):
        p = public / name
        return json.loads(p.read_text()) if p.is_file() else None
    for region in ("A","B"):
        for path in public.glob(f"forecast_{region}_visibility*.json"):
            path.unlink()
    report = {}
    for product in ("rain","gust","thetae","ceiling","tcucb","cloud_rgb","temperature","k_index"):
        regions = ("A","B") if product in ("rain","gust","ceiling","cloud_rgb","temperature") else ("A",)
        chosen = {}
        for region in regions:
            prefix = f"forecast_{region}_{product}"
            candidates = []
            for origin, reader in (("new",local),("previous",remote)):
                try:
                    result = collect(region,product,reader,allow_legacy=origin=='previous')
                    if result:
                        candidates.append((result[0],origin,result[1],result[2],result[3]))
                except (ValueError,KeyError,TypeError,AttributeError) as exc:
                    print(f"{prefix} {origin}: {exc}")
            if region == "B":
                regional = chosen.get("A")
                candidates = [candidate for candidate in candidates
                              if regional is not None and candidate[0] == regional[0]]
            if candidates:
                chosen[region] = max(candidates,key=lambda v:(v[4],v[3]==0,v[0],-v[3]))
            elif region == "B" or product in ("cloud_rgb","temperature","k_index"):
                # Omit incomplete optional grids when no complete fallback exists.
                for path in public.glob(prefix + "_*.json"):
                    path.unlink()
            elif any(public.glob(prefix+"_*.json")):
                raise RuntimeError(f"No complete valid replacement or fallback for {prefix}")
        if "A" not in chosen:
            report[product] = {"status":"unavailable"}
            continue
        # A is selected first. B can only supplement that same cycle.
        for region,(cycle,origin,files,missing,_) in chosen.items():
            prefix = f"forecast_{region}_{product}"
            for p in public.glob(prefix+"_*.json"):
                p.unlink()
            for name,data in files.items():
                (public/name).write_text(json.dumps(data,separators=(",",":"),allow_nan=False))
            if region == "A":
                aggregate = public / (prefix+".json")
                if aggregate.exists():
                    aggregate.write_text(json.dumps({"run_utc":files[prefix+"_index.json"]["run_utc"],"frames":[files[m["file"]]["frame"] for m in files[prefix+"_index.json"]["frames"]]},separators=(",",":")))
        cycle,origin,_,missing,_ = chosen["A"]
        report[product] = {"cycle_utc":cycle.isoformat(),"status":"partial" if missing else ("retained" if origin=="previous" else "new"),"missing_frames":missing,"region_b_cycle_utc":chosen["B"][0].isoformat() if "B" in chosen else None}
        print(product,report[product])
    (public/"forecast_products_status.json").write_text(json.dumps(report,indent=2))

def preserve_area_b_cards(public):
    """Keep only a complete 0.1° card set from one cycle."""
    from concurrent.futures import ThreadPoolExecutor
    from datetime import datetime
    from hashlib import sha256
    import json
    from urllib.request import urlopen

    root = public / "produtos_area_b"
    base = "https://dfraposo1991-lang.github.io/MeteoFox/produtos_area_b/"
    names = {f"{kind}_{step:03d}.png" for kind in ("chuva", "rajadas") for step in range(9, 55, 3)}

    def download(name):
        with urlopen(base + name, timeout=15) as result:
            return result.read()

    def verify(manifest, read):
        directory = datetime.fromisoformat(manifest["cycle_utc"].replace("Z", "+00:00")).strftime("%Y%m%d%H")
        if (manifest.get("area"), manifest.get("resolution"), manifest.get("directory")) != ("B", .1, directory):
            raise ValueError("Metadados das cartas Área B inválidos")
        if set(manifest["images"]) != names:
            raise ValueError("Conjunto de cartas Área B incompleto")

        def load(name):
            body = read(f"{directory}/{name}")
            if not body.startswith(b"\x89PNG\r\n\x1a\n") or sha256(body).hexdigest() != manifest["images"][name]:
                raise ValueError(f"Carta Área B inválida: {name}")
            return name, body

        with ThreadPoolExecutor(max_workers=6) as pool:
            return directory, dict(pool.map(load, names))

    local = root / "manifest.json"
    try:
        if local.is_file():
            verify(json.loads(local.read_bytes()), lambda name: (root / name).read_bytes())
            return
    except (OSError, ValueError, KeyError) as error:
        print(f"Cartas locais Área B rejeitadas: {error}")
        local.unlink(missing_ok=True)
    try:
        manifest = json.loads(download("manifest.json"))
        directory, images = verify(manifest, download)
    except (OSError, ValueError, KeyError) as error:
        print(f"Sem cartas Área B publicadas para conservar: {error}")
        return
    target = root / directory
    target.mkdir(parents=True, exist_ok=True)
    for name, body in images.items():
        (target / name).write_bytes(body)
    local.write_text(json.dumps(manifest), encoding="utf-8")


def main():
    public = Path(sys.argv[1] if len(sys.argv) > 1 else "public")
    public.mkdir(parents=True, exist_ok=True)
    import json
    import shutil
    # Preserve the isolated OPERA preview in every Pages deployment.
    opera = ROOT / 'opera-preview'
    page = ROOT / 'opera-teste.html'
    if page.is_file() and (opera / 'manifest.json').is_file():
        manifest = json.loads((opera / 'manifest.json').read_text(encoding='utf-8'))
        assert all((opera / f['image']).is_file() for f in manifest['frames'])
        shutil.copy2(page, public / page.name)
        shutil.copytree(opera, public / 'opera-preview', dirs_exist_ok=True)
    for name in REQUIRED:
        source = ROOT / name
        if not source.is_file() or source.stat().st_size < 100:
            raise RuntimeError(f"Required source missing/empty: {name}")
        # Shared package guarantees identical assets in both deploy workflows.
        shutil.copy2(source, public / name)
    for name in OPTIONAL:
        source = ROOT / name
        if source.is_file():
            shutil.copy2(source, public / name)
    for page in ("index.html", "mapa.html"):
        html = (public / page).read_text(encoding="utf-8")
        for asset in ("MeteoFox_icon_v1_solid.svg", "meteofox-favicon-32.png"):
            if asset not in html:
                raise RuntimeError(f"{page} does not reference {asset}")
    map_html = (public / "mapa.html").read_text(encoding="utf-8")
    if "meteofox_satelite.js" not in map_html:
        raise RuntimeError("mapa.html does not reference satellite JS")
    for asset in REQUIRED:
        if not (public / asset).is_file():
            raise RuntimeError(f"Missing in Pages package: {asset}")
    preserve_forecasts(public)
    preserve_area_b_cards(public)
    (public / "MeteoFox_animacao_48h.html").write_text(
        '<!doctype html><html lang="pt"><meta charset="utf-8"><title>Produtos MeteoFox</title>'
        '<meta http-equiv="refresh" content="0;url=./index.html?tab=precipGust">'
        '<a href="./index.html?tab=precipGust">Abrir cartas da Área B no MeteoFox</a></html>',
        encoding="utf-8",
    )
    import subprocess
    try:
        subprocess.run([sys.executable, "-m", "pip", "install", "pillow", "numpy", "scipy"], check=True, timeout=120)
        subprocess.run([sys.executable, str(ROOT / "scripts/publish_vis_europe.py"), str(public)], check=True, timeout=1260)
    except (subprocess.SubprocessError, OSError) as exc:
        print("Optional VIS packaging failed:", exc)
    print(f"PASS: {len(REQUIRED)} essential MeteoFox files packaged and checked")

if __name__ == "__main__":
    main()
