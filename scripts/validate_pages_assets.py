#!/usr/bin/env python3
"""Shared MeteoFox Pages asset guard. Fails closed before deployment."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from meteofox_domains import AREA_A, AREA_B, LEGACY_AREA_A, PREVIOUS_AREA_A, LEGACY_AREA_C
REQUIRED = (
    "meteofox_aviation_codes.js", "meteofox_product_maps.js", "index.html", "mapa.html", "meteofox_map_help.js", "space-weather.html", "laboratorio.html",
    "meteofox-logo.png", "MeteoFox_icon_v1_solid.svg",
    "meteofox-favicon-32.png", "meteofox-favicon-192.png", "meteofox_satelite.js",
    "meteofox_language.js", "meteofox_language.css",
    "meteofox_fog_mask.js", "meteofox_aviation_snapshot.js", "meteofox_warning_aviation.js", "meteofox_ru_aviation.js",
    "meteofox_meteograma.js", "meteofox_meteograma.css",
    "meteofox_keyboard.js", "fox_verified.js", "fox_verified.css",
    "meteofox_conveccao.js", "meteofox_analysis.js", "fox-verified-skewt.html",
    "meteofox_grid.js", "meteofox_map_models.js", "meteofox_thetae.js", "modelos-lab.html", "modelos-lab.css", "modelos-lab.js", "meteofox_model_sources.js",
    "meteofox_portal.css", "meteofox_portal.js",
    "meteofox_satelite_fundo.mp4", "meteofox_satelite_fundo.jpg",
)
OPTIONAL = ("meteofox_forecast_worker.js", "meteofox_render_tasks.js", "meteofox_rain_worker.js", "favicon.ico", "MeteoFox_logo_v1.svg", "robots.txt", "sitemap.xml", "app/index.html", "meteofox_location.js", "meteofox_location_regions.json", "meteofox_taf_colours.js", "meteofox_ui_freshness.js", "meteofox.webmanifest", "meteofox-pwa-512.png", "meteofox_pwa.js", "app/web/index.html", "meteofox_analytics_boot.js", "meteofox_analytics_policy.js", "meteofox_analytics.js", "meteofox_world_aviation.js", "meteofox_airport_places.json")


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


def collect(region, product, reader, *, allow_legacy=False, expected_cycle=None):
    prefix = f"forecast_{region}_{product}"
    index = reader(prefix + "_index.json")
    if index is None:
        return None
    cycle = dt(index["run_utc"])
    if expected_cycle is not None and cycle != expected_cycle:
        return None
    expected = set(range(9, 55 if region == "B" else 94, 3))
    frames = index["frames"]
    if {m["step"] for m in frames} != expected or len(frames) != len(expected):
        raise ValueError(f"{prefix}: incomplete forecast")
    bounds_target = AREA_B if region == 'B' else AREA_A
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
        supported = (bounds,)
        if region == "A" and allow_legacy:
            supported += (PREVIOUS_AREA_A,) + ((LEGACY_AREA_C,) if product == "thetae" else (LEGACY_AREA_A, legacy))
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
    geometry = geometries.pop()
    return cycle, files, missing, 2 if geometry == bounds_target else 1 if geometry == PREVIOUS_AREA_A else 0


def preserve_forecasts(public):
    """Choose a complete, internally consistent product, never mix cycles."""
    def local(name):
        p = public / name
        return json.loads(p.read_text()) if p.is_file() else None
    for region in ("A","B"):
        for path in public.glob(f"forecast_{region}_visibility*.json"):
            path.unlink()
    # These two keys now share an independently versioned atomic snapshot.
    report = {name: {"status": "external-v26"} for name in ("k_index", "tcucb")}
    for product in ("rain","gust","thetae","ceiling","cloud_rgb","temperature","snow"):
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
                chosen[region] = max(candidates,key=lambda v:(v[3]==0,v[0],v[4],-v[3]))
            elif region == "B" or product in ("cloud_rgb","temperature","snow"):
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
        cycle,origin,_,missing,wide = chosen["A"]
        report[product] = {"cycle_utc":cycle.isoformat(),"status":"partial" if missing else ("retained" if origin=="previous" else "new"),"missing_frames":missing,"region_b_cycle_utc":chosen["B"][0].isoformat() if "B" in chosen else None,"area_geometry":{2:"a3",1:"a2",0:"legacy"}[wide]}
        print(product,report[product])
    (public/"forecast_products_status.json").write_text(json.dumps(report,indent=2))

def preserve_area_b_cards(public):
    """Advance the Products panel only when all four charts share a complete cycle."""
    from hashlib import sha256

    root = public / "produtos_area_b"
    manifest_path = root / "manifest.json"
    steps = set(range(9, 55, 3))
    visibility_root = "data/visibility_ecmwf_europe"
    expected_errors = (OSError, ValueError, KeyError, TypeError, AttributeError, AssertionError)

    def download(name):
        url = base + "produtos_area_b/" + name
        for attempt in range(4):
            try:
                with urlopen(url, timeout=30) as response:
                    return response.read()
            except HTTPError as exc:
                if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                    raise
            except (URLError, TimeoutError):
                if attempt == 3:
                    raise
            time.sleep(2 ** (attempt + 1))

    def read_json(path):
        return json.loads(path.read_bytes()) if path.is_file() else None

    def checked_png(read, name, digest):
        body = read(name)
        if not body.startswith(b"\x89PNG\r\n\x1a\n") or sha256(body).hexdigest() != digest:
            raise ValueError(f"Carta inválida: {name}")
        return body

    def load_bundle(cycle, read_grid, read_visibility):
        files = {}
        for product in ("rain", "gust", "ceiling"):
            grids = collect("B", product, read_grid, expected_cycle=cycle)
            if grids is None:
                raise ValueError(f"Grelha {product} indisponível para o ciclo")
            files.update({name: json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
                          for name, payload in grids[1].items()})

        # Optional regional grids are carried by the same immutable RUN archive;
        # missing optional fields must not prevent the four Products charts.
        for product in ("cloud_rgb", "temperature"):
            try:
                grids = collect("B", product, read_grid, expected_cycle=cycle)
                if grids is not None:
                    files.update({name: json.dumps(payload, separators=(",", ":"), allow_nan=False).encode()
                                  for name, payload in grids[1].items()})
            except expected_errors as error:
                print(f"Área B opcional {product}: {error}")

        visibility = json.loads(read_visibility("manifest.json"))
        vis_dir = visibility["directory"]
        legacy = vis_dir == cycle.strftime("%Y%m%d%H%M") + "-v2"
        current = vis_dir in {cycle.strftime("%Y%m%d%H%M") + version for version in ("-v3", "-v4", "-v5", "-v6", "-v7")}
        expanded = vis_dir == cycle.strftime("%Y%m%d%H%M") + "-v8"
        widest = vis_dir == cycle.strftime("%Y%m%d%H%M") + "-v9"
        bounds = [[17,-49],[65,30]] if widest else [[25,-40],[50,0]] if legacy else [[22.5,-49],[65,25]] if expanded else [[22.5,-49],[50.5,19]]
        if (dt(visibility["run_utc"]) != cycle or not (legacy or current or expanded or widest)
                or visibility["product"] != "medium-visibility"
                or visibility["projection"] != "EPSG:3857"
                or visibility["bounds"] != bounds):
            raise ValueError("Visibilidade incompatível com o ciclo")
        frames = [frame for frame in visibility["frames"] if frame["step"] in steps]
        if len(frames) != len(steps) or {frame["step"] for frame in frames} != steps:
            raise ValueError("Visibilidade incompleta")
        for frame in frames:
            step = frame["step"]
            if (frame["file"] != f"VIS_{step:03d}.png"
                    or dt(frame["valid_utc"]) != cycle + timedelta(hours=step)):
                raise ValueError("Prazo de visibilidade inválido")
        visibility["frames"] = frames
        files["visibility/manifest.json"] = json.dumps(visibility).encode()

        def visibility_png(frame):
            name = vis_dir + "/" + frame["file"]
            return "visibility/" + name, checked_png(read_visibility, name, frame["sha256"])

        with ThreadPoolExecutor(max_workers=6) as pool:
            files.update(pool.map(visibility_png, frames))
        return files

    def install(cycle, files):
        directory = cycle.strftime("%Y%m%d%H")
        target = root / directory
        for name, body in files.items():
            path = target / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
        manifest = dict(schema=2, cycle_utc=cycle.isoformat(), resolution=.1, area="B",
                        bounds=list(AREA_B), directory=directory, complete_products=True,
                        steps=sorted(steps))
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

    previous = remote("produtos_area_b/manifest.json")
    previous_cycle = dt(previous["cycle_utc"]) if previous else None
    candidate = read_json(public / "forecast_B_rain_index.json")
    if candidate:
        cycle = dt(candidate["run_utc"])
        if previous_cycle is None or cycle >= previous_cycle:
            try:
                visibility_path = public / visibility_root
                visibility = read_json(visibility_path / "manifest.json") or {}
                directory = cycle.strftime("%Y%m%d%H")
                def reader(name):
                    local = read_json(public / name)
                    if local is not None:
                        return local
                    if previous_cycle == cycle:
                        saved = remote(f"produtos_area_b/{directory}/{name}")
                        return saved if saved is not None else remote(name)
                    return None
                if dt(visibility.get("run_utc", "1970-01-01T00:00:00Z")) == cycle:
                    files = load_bundle(cycle, reader, lambda name: (visibility_path / name).read_bytes())
                elif previous_cycle == cycle:
                    # The exact visibility images are already in the archived bundle.
                    files = load_bundle(cycle, reader, lambda name: download(f"{directory}/visibility/{name}"))
                else:
                    from tempfile import TemporaryDirectory
                    from scripts.publish_vis_europe import generate
                    with TemporaryDirectory() as temporary:
                        regional = Path(temporary)
                        index = generate(regional, cycle, visibility=True, steps=sorted(steps))
                        (regional / "manifest.json").write_text(json.dumps(index))
                        files = load_bundle(cycle, reader, lambda name: (regional / name).read_bytes())
            except expected_errors as error:
                print(f"Ciclo de Produtos ainda incompleto: {error}")
            else:
                install(cycle, files)
                return

    if previous_cycle is not None:
        directory = previous_cycle.strftime("%Y%m%d%H")

        def published_grid(name):
            grid = remote(f"produtos_area_b/{directory}/{name}")
            return grid if grid is not None else remote(name)

        install(previous_cycle, load_bundle(previous_cycle, published_grid,
                                            lambda name: download(f"{directory}/visibility/{name}")))


def preserve_fronts(public):
    """Keep the newest complete Area A 00Z/12Z set, independent of the IFS map RUN."""
    from scripts.synoptic_bundle import validate, read_folder, install
    target = public / "data/fronts"
    candidates = []
    for reader in (read_folder(target), read_folder(ROOT / "data/fronts"),
                   lambda name: remote("data/fronts/" + name)):
        try:
            index = reader("index.json")
            cycle = dt(index["cycle_utc"])
            if cycle.utcoffset() != timedelta(0):
                raise ValueError("Ciclo sinótico sem UTC")
            candidates.append((cycle, reader))
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            print("Sinótica incompleta ou indisponível:", error)
    # Prefer the newest complete set. At equal dates, local/cache before network.
    for _, reader in sorted(candidates, key=lambda candidate: candidate[0], reverse=True):
        try:
            cycle, files = validate(reader,allow_legacy=True)
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
            print("Sinótica incompleta ou indisponível:", error)
            continue
        install(target, files)
        print("Sinótica preservada:", cycle, "8/8")
        return
    # Never publish a partial set as a valid series.
    (target / "index.json").unlink(missing_ok=True)


def stamp_ui_revision(public, source_root=ROOT):
    """Stamp the two online entry documents and their small, same-package UI revision.
    Forecast JSON, images, tiles, and model archives do not affect this stamp.
    A failure is optional: never interrupt meteorological publication for UI refresh.
    """
    import hashlib
    import json
    pages = [public / name for name in ("index.html", "mapa.html")]
    marker = '__MF_UI_REVISION__'
    destination = public / "meteofox_ui_version.json"
    try:
        # Never leave a stale marker from a reused staging directory.
        destination.unlink(missing_ok=True)
        originals = [page.read_text(encoding="utf-8") for page in pages]
        if not all(text.count(marker) == 1 for text in originals):
            return None
        # Use the static source tree, not the differing optional asset sets of
        # the site-only, recovery and forecast-publication workflows.
        files = [p for p in source_root.iterdir() if p.is_file() and p.suffix in (".html", ".js", ".css")]
        app = source_root / "app" / "index.html"
        if app.is_file():
            files.append(app)
        for static_asset in ("app/web/index.html", "meteofox.webmanifest", "meteofox-pwa-512.png", "meteofox_airport_places.json"):
            path = source_root / static_asset
            if path.is_file():
                files.append(path)
        digest = hashlib.sha256()
        for file in sorted(files, key=lambda p: p.relative_to(source_root).as_posix()):
            name = file.relative_to(source_root).as_posix().encode("utf-8")
            content = file.read_bytes()
            digest.update(len(name).to_bytes(4, "big"))
            digest.update(name)
            digest.update(len(content).to_bytes(8, "big"))
            digest.update(content)
        revision = digest.hexdigest()
        for page, text in zip(pages, originals):
            page.write_text(text.replace(marker, revision), encoding="utf-8")
        destination.write_text(json.dumps({"revision": revision}, separators=(",", ":")), encoding="utf-8")
        return revision
    except (OSError, UnicodeError, ValueError) as error:
        print("Optional UI revision stamp unavailable:", error)
        return None


def copy_optional_assets(public, source_root=ROOT):
    """Preserve web-only ancillary files without gating forecast publication."""
    import shutil
    for name in OPTIONAL:
        source = source_root / name
        if source.is_file():
            destination = public / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)


def main():
    public = Path(sys.argv[1] if len(sys.argv) > 1 else "public")
    public.mkdir(parents=True, exist_ok=True)
    for product in ("chuva", "rajadas"):
        legacy_chart = next(public.rglob(f"{product}_[0-9][0-9][0-9].png"), None)
        if legacy_chart is not None:
            raise RuntimeError(f"PNG IFS antigo no pacote Pages: {legacy_chart}")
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
    copy_optional_assets(public, ROOT)
    for page in ("index.html", "mapa.html"):
        html = (public / page).read_text(encoding="utf-8")
        for asset in ("MeteoFox_icon_v1_solid.svg", "meteofox-favicon-32.png", "meteofox-favicon-192.png"):
            if asset not in html:
                raise RuntimeError(f"{page} does not reference {asset}")
    map_html = (public / "mapa.html").read_text(encoding="utf-8")
    if "meteofox_satelite.js" not in map_html:
        raise RuntimeError("mapa.html does not reference satellite JS")
    for asset in REQUIRED:
        if not (public / asset).is_file():
            raise RuntimeError(f"Missing in Pages package: {asset}")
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
    preserve_area_b_cards(public)
    manifest_path = public / "meteofox_ecmwf_manifest.json"
    previous_main = remote(manifest_path.name)
    if previous_main and manifest_path.is_file():
        candidate = json.loads(manifest_path.read_text())
        if dt(previous_main["cycle_utc"]) > dt(candidate["cycle_utc"]):
            grid = remote("forecast_grid.json")
            if grid is None or dt(grid["run_utc"]) != dt(previous_main["cycle_utc"]):
                raise ValueError("A grelha principal publicada não corresponde ao manifesto")
            (public / "forecast_grid.json").write_text(json.dumps(grid, separators=(",", ":")))
            manifest_path.write_text(json.dumps(previous_main))
    preserve_forecasts(public)
    preserve_fronts(public)
    stamp_ui_revision(public)
    print(f"PASS: {len(REQUIRED)} essential MeteoFox files packaged and checked")

if __name__ == "__main__":
    main()
