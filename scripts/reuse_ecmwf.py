"""Restore complete products for the requested UTC cycle before fetching GRIB."""
from datetime import datetime
import json
import os
from pathlib import Path

from meteofox_domains import AREA_B
from scripts.validate_pages_assets import collect, remote, preserve_area_b_cards

PRODUCTS = {
    "A": ("rain", "gust", "cloud_rgb", "ceiling", "temperature", "tcucb", "k_index", "snow", "thetae"),
    "B": ("rain", "gust", "cloud_rgb", "ceiling", "temperature"),
}


def restore(out, run, reader=remote):
    restored = []
    for region, products in PRODUCTS.items():
        for product in products:
            try:
                result = collect(region, product, reader, expected_cycle=run)
            except (OSError, KeyError, TypeError, ValueError, AttributeError) as error:
                print(f"{region}/{product}: {error}", flush=True)
                continue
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
    preserve_area_b_cards(out)
    manifest = out / "produtos_area_b/manifest.json"
    if manifest.exists():
        cards = json.loads(manifest.read_text())
        if cards.get("bounds") == list(AREA_B) and datetime.fromisoformat(cards["cycle_utc"].replace("Z", "+00:00")) == run:
            ready.append("cards")
    print("Reutilizar neste ciclo:", ready, flush=True)
    with Path(os.environ["GITHUB_ENV"]).open("a") as env:
        print("ECMWF_RESTORED=" + ",".join(ready), file=env)


if __name__ == "__main__":
    main()
