"""Restore complete products for the requested UTC cycle before fetching GRIB."""
from datetime import datetime
import json
import os
from pathlib import Path

from scripts.validate_pages_assets import collect, remote

PRODUCTS = {
    "A": ("rain", "gust", "cloud_rgb", "ceiling", "temperature", "snow", "thetae"),
    "B": ("rain", "gust", "cloud_rgb", "ceiling", "temperature"),
}


def restore(out, run, reader=remote):
    restored = []
    # The independent Area B archive can remain valid when the 0.25° phase
    # has advanced and root B indices were deliberately withdrawn.
    directory = run.strftime("%Y%m%d%H")
    try:
        regional = reader("produtos_area_b/manifest.json")
        archived = (regional and regional.get("complete_products") is True
                    and regional.get("directory") == directory
                    and regional.get("area") == "B" and regional.get("resolution") == .1
                    and regional.get("steps") == list(range(9, 55, 3))
                    and datetime.fromisoformat(regional["cycle_utc"].replace("Z", "+00:00")) == run)
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as error:
        print("Arquivo Área B indisponível:", error)
        archived = False
    for region, products in PRODUCTS.items():
        for product in products:
            sources = [reader]
            if region == "B" and archived:
                sources.append(lambda name: reader(f"produtos_area_b/{directory}/{name}"))
            result = None
            for source in sources:
                try:
                    result = collect(region, product, source, allow_legacy=region == "A", expected_cycle=run)
                except (OSError, KeyError, TypeError, ValueError, AttributeError) as error:
                    print(f"{region}/{product}: {error}", flush=True)
                    continue
                if result is not None:
                    break
            if result is None:
                continue
            for name, payload in result[1].items():
                (out / name).write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False))
            restored.append(f"{region}_{product}")
    return restored


def main():
    run = datetime.fromisoformat(os.environ["ECMWF_EXPECTED_RUN_UTC"].replace("Z", "+00:00"))
    out = Path(run.strftime("MeteoFox_48h_%Y%m%d_%HUTC"))
    out.mkdir(exist_ok=True)
    ready = restore(out, run)
    print("Reutilizar neste ciclo:", ready, flush=True)
    with Path(os.environ["GITHUB_ENV"]).open("a") as env:
        print("ECMWF_RESTORED=" + ",".join(ready), file=env)


if __name__ == "__main__":
    main()
