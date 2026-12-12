#!/usr/bin/env python3
"""Publica o último par completo ECMWF/IPMA de cada estação."""
import io
import json
import re
import subprocess
from datetime import datetime, time, timezone
from pathlib import Path
from urllib.request import urlopen

from PIL import Image

ROOT = Path(__file__).resolve().parent / "produtos_experimentais"
OUTPUT = ROOT / "fox_verified_ipma"
STATIONS = {
    "08536": ("Lisboa", "LISBOA"),
    "08508": ("Lajes", "LAJES"),
    "08522": ("Funchal", "FUNCHAL"),
}
BASE = "https://www.ipma.pt/resources.www/transf/sondagem/"
MONTHS = "Jan Fev Mar Abr Mai Jun Jul Ago Set Out Nov Dez".split()


def observed_png(station, product, day):
    with urlopen(f"{BASE}tef_{product}_{station}_0_12_00.png", timeout=30) as response:
        payload = response.read(2_000_001)
    if len(payload) > 2_000_000:
        raise ValueError("Imagem demasiado grande")
    with Image.open(io.BytesIO(payload)) as image:
        if image.format != "PNG" or image.size != (925, 654):
            raise ValueError("Formato IPMA inesperado")
        header = io.BytesIO()
        image.crop((0, 0, 925, 47)).save(header, format="PNG")
        label = subprocess.run(
            ["tesseract", "stdin", "stdout", "--psm", "7"], input=header.getvalue(),
            capture_output=True, check=True, timeout=15,
        ).stdout.decode()
        stamp = f"{day.day:02d}-{MONTHS[day.month - 1]}-{day.year}"
        if not re.search(rf"\b{station}\b.*{stamp}\s+(?:11|12)\s*UTC\b", label, re.I):
            raise ValueError(f"Estação ou data da observação por confirmar: {label.strip()}")
        chart = io.BytesIO()
        image.crop((85, 72, 785, 622)).save(chart, format="PNG")
        return chart.getvalue()


def main():
    today = datetime.now(timezone.utc).date()
    valid = datetime.combine(today, time(12), timezone.utc)
    run = datetime.combine(today, time(0), timezone.utc)
    archive_path = ROOT / "fox_verified_skewt_previsoes.json"
    archive = json.loads(archive_path.read_text(encoding="utf-8"))
    forecasts = archive["forecasts"]
    forecast = next((entry for entry in forecasts if
                     datetime.fromisoformat(entry["run_utc"]) == run and
                     datetime.fromisoformat(entry["valid_utc"]) == valid and
                     entry["step_h"] == 12), None)
    if forecast is None:
        print("Previsão 00Z +12 h de hoje ainda indisponível.")
        return
    OUTPUT.mkdir(exist_ok=True)
    index = OUTPUT / "manifest.json"
    pairs = json.loads(index.read_text(encoding="utf-8")) if index.exists() else {}
    for station, (city, product) in STATIONS.items():
        levels = forecast.get("cities", {}).get(city)
        if city == "Lisboa" and not levels:
            levels = forecast.get("levels")
        if not levels or len(levels) < 8:
            print(f"{city}: previsão indisponível.")
            continue
        try:
            chart = observed_png(station, product, today)
        except (OSError, ValueError, subprocess.SubprocessError) as error:
            print(f"{city}: {error}")
            continue
        name = f"{station}-{today:%Y%m%d}.png"
        previous = pairs.get(station, {}).get("image")
        (OUTPUT / name).write_bytes(chart)
        pairs[station] = {
            "valid_utc": forecast["valid_utc"], "run_utc": forecast["run_utc"],
            "levels": levels, "image": name,
        }
        if previous and previous != name and re.fullmatch(rf"{station}-\d{{8}}\.png", previous):
            (OUTPUT / previous).unlink(missing_ok=True)
        print(f"{city}: par de {today} 12Z validado.")
    if pairs:
        index.write_text(json.dumps(pairs, ensure_ascii=False) + "\n", encoding="utf-8")
    if len(forecasts) > 1:
        archive_path.write_text(json.dumps({"forecasts": [forecast]}, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
