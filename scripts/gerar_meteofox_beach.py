"""Generate the Beach pilot from an exact, shared ECMWF IFS cycle.

Usage: python scripts/gerar_meteofox_beach.py meteofox-beach.html
Dependencies: eccodes and Pillow.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from hashlib import sha256
from html import escape
from io import BytesIO
from math import asinh, isfinite, pi, tan
from pathlib import Path
import json
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from eccodes import codes_grib_find_nearest, codes_get, codes_new_from_message, codes_release
from PIL import Image

SITE = "https://dfraposo1991-lang.github.io/MeteoFox/"
DATA = "https://data.ecmwf.int/forecasts/"
PRAIAS = (
    ("Prainha · Angra do Heroísmo", 38.65357, -27.22006, "Atlantic/Azores"),
    ("Dafundo · Algés", 38.697538, -9.238361, "Europe/Lisbon"),
)
BANDS = {(255, 0, 0): "0–100 m", (255, 128, 0): "100–500 m",
         (255, 255, 0): "500–1000 m", (0, 255, 0): "1–5 km",
         (102, 102, 243): "5–10 km"}
WINDOW = timedelta(hours=3)


def get(url):
    with urlopen(url, timeout=30) as response:
        return response.read()


def timestamp(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def radiation(run, step):
    stamp = run.strftime("%Y%m%d%H")
    root = f"{DATA}{stamp[:8]}/{stamp[8:]}z/ifs/0p25/oper/{stamp}0000-{step}h-oper-fc"
    index = map(json.loads, get(root + ".index").splitlines())
    records = [row for row in index if row["param"] == "ssrd" and row["levtype"] == "sfc"]
    require(len(records) == 1, f"SSRD indisponível: +{step} h")
    start = records[0]["_offset"]
    length = records[0]["_length"]
    last = start + length - 1
    request = Request(root + ".grib2", headers={"Range": f"bytes={start}-{last}"})
    with urlopen(request, timeout=30) as response:
        require(response.status == 206 and
                response.headers.get("Content-Range", "").startswith(f"bytes {start}-{last}/"),
                "Intervalo da mensagem GRIB incorreto")
        body = response.read(length + 1)
    require(len(body) == length, "Mensagem GRIB incompleta")
    return body


def radiation_values(body, run, end_step, points):
    grib = codes_new_from_message(body)
    try:
        require(codes_get(grib, "shortName") == "ssrd" and
                str(codes_get(grib, "dataDate")) == run.strftime("%Y%m%d") and
                int(codes_get(grib, "dataTime")) == run.hour * 100 and
                int(codes_get(grib, "endStep")) == end_step and
                codes_get(grib, "stepType") == "accum",
                "Radiação de outro ciclo ou prazo")
        values = []
        for lat, lon in points:
            point = codes_grib_find_nearest(grib, lat, lon)[0]
            actual_lon = (point["lon"] + 180) % 360 - 180
            require(abs(point["lat"] - lat) < 1e-5 and abs(actual_lon - lon) < 1e-5,
                    "Radiação e nebulosidade em células diferentes")
            values.append(point["value"])
        require(all(isfinite(value) and 0 <= value < 1e9 for value in values),
                "Radiação inválida")
        return int(codes_get(grib, "startStep")), values
    finally:
        codes_release(grib)


def visibility_class(image, lat, lon):
    def merc(latitude):
        return asinh(tan(latitude * pi / 180))

    require(25 < lat < 50 and -40 < lon < 0, "Célula fora da carta de visibilidade")
    x = int((lon + 40) / 40 * image.width)
    y = int((merc(50) - merc(lat)) / (merc(50) - merc(25)) * image.height)
    red, green, blue, alpha = image.getpixel((x, y))
    if not alpha:
        return "Sem restrição assinalada"
    return BANDS.get((red, green, blue), "Classe não indicada")


def sky_description(coverage):
    low, medium, high = coverage
    if low == medium == 100:
        return "Céu encoberto pelas camadas baixas e médias."
    if high == 100:
        return ("Aberturas mais claras sob um véu alto contínuo. "
                "Sem azul vivo enquanto a transparência do véu for desconhecida.")
    if low == medium == high == 0:
        return "Céu limpo previsto."
    return "Representar separadamente a cobertura baixa, média e alta."


def rain_at_cells(run, valid, step, meta, cells):
    name = f"forecast_A_rain_{step:03d}.json"
    require(meta["file"] == name and meta["step"] == step, "Índice de precipitação incompatível")
    data = json.loads(get(SITE + name))
    frame = data["frame"]
    require(timestamp(data["run_utc"]) == run and timestamp(frame["valid_utc"]) == valid and
            frame["step"] == step and frame["resolution"] == .25, "Precipitação de outro ciclo ou prazo")
    amounts = [frame["rain"][frame["y"].index(lat)][frame["x"].index(lon)] for lat, lon in cells]
    require(all(isinstance(value, (int, float)) and isfinite(value) and value >= 0
                for value in amounts), "Acumulação de precipitação inválida")
    return amounts


def load_frame(run, valid, cloud, visibility, rain, directory):
    step = (valid - run) // timedelta(hours=1)
    require(cloud["step"] == visibility["step"] == step, "Prazos inconsistentes")
    require(cloud["file"] == f"forecast_A_cloud_rgb_{step:03d}.json" and
            visibility["file"] == f"VIS_{step:03d}.png", "Ficheiros inesperados")
    grid = json.loads(get(SITE + cloud["file"]))
    frame = grid["frame"]
    require(timestamp(grid["run_utc"]) == run and timestamp(frame["valid_utc"]) == valid and
            frame["step"] == step and frame["resolution"] == .25, "Grelha de nuvens incompatível")
    body = get(f"{SITE}data/visibility_ecmwf_europe/{directory}/{visibility['file']}")
    require(sha256(body).hexdigest() == visibility["sha256"], "Carta de visibilidade alterada")

    cells, coverage = [], []
    for _, lat, lon, _ in PRAIAS:
        i = min(range(len(frame["x"])), key=lambda index: abs(frame["x"][index] - lon))
        j = min(range(len(frame["y"])), key=lambda index: abs(frame["y"][index] - lat))
        cell = frame["y"][j], frame["x"][i]
        require(abs(cell[0] - lat) <= .12501 and abs(cell[1] - lon) <= .12501,
                "Praia fora da grelha de nebulosidade")
        cells.append(cell)
        fractions = [frame[key][j][i] for key in ("lcc", "mcc", "hcc")]
        require(all(isinstance(value, (int, float)) and 0 <= value <= 100 for value in fractions),
                "Cobertura de nuvens inválida")
        coverage.append(fractions)

    start, values = radiation_values(radiation(run, step), run, step, cells)
    if start != step - 3:
        previous_start, previous_values = radiation_values(
            radiation(run, step - 3), run, step - 3, cells)
        require(start == previous_start and start < step - 3, "Acumulações solares incompatíveis")
        values = [value - previous for value, previous in zip(values, previous_values)]
    require(all(value >= 0 for value in values), "Acumulação solar decrescente")
    with Image.open(BytesIO(body)) as png:
        require(png.info.get("Source") ==
                f"ECMWF OpenCharts | ENS Control visibility | CC BY 4.0 | run {run:%Y-%m-%dT%H:%M:%SZ} | valid {valid:%Y-%m-%dT%H:%M:%SZ}",
                "Metadados da imagem de visibilidade incompatíveis")
        image = png.convert("RGBA")
        classes = [visibility_class(image, *cell) for cell in cells]
    rain_amounts = rain_at_cells(run, valid, step, rain, cells)
    return (valid, cells, coverage, [round(value / WINDOW.total_seconds(), 1) for value in values],
            classes, rain_amounts)


def build():
    cloud = json.loads(get(SITE + "forecast_A_cloud_rgb_index.json"))
    visibility = json.loads(get(SITE + "data/visibility_ecmwf_europe/manifest.json"))
    rain = json.loads(get(SITE + "forecast_A_rain_index.json"))
    run = timestamp(cloud["run_utc"])
    require(timestamp(rain["run_utc"]) == run, "Precipitação e nebulosidade sem ciclo comum")
    directory = run.strftime("%Y%m%d%H%M") + "-v2"
    require(timestamp(visibility["run_utc"]) == run and visibility["directory"] == directory and
            visibility["product"] == "medium-visibility" and visibility["projection"] == "EPSG:3857" and
            visibility["bounds"] == [[25, -40], [50, 0]], "Nuvens e visibilidade sem ciclo comum")
    clouds = {timestamp(frame["valid_utc"]): frame for frame in cloud["frames"]}
    visibilities = {timestamp(frame["valid_utc"]): frame for frame in visibility["frames"]}
    rains = {timestamp(frame["valid_utc"]): frame for frame in rain["frames"]}
    common = sorted(clouds.keys() & visibilities.keys() & rains.keys())
    days = sorted({valid.date() for valid in common})
    hours = [next((valid for valid in common if valid.date() == day and valid.hour == hour), None)
             for day in days for hour in (12, 15, 18)]
    full_days = [hours[i:i + 3] for i in range(0, len(hours), 3) if all(hours[i:i + 3])]
    require(full_days, "Sem um dia com três prazos UTC comuns")
    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = list(pool.map(lambda valid: load_frame(run, valid, clouds[valid],
                                                     visibilities[valid], rains[valid], directory), full_days[0]))
    return run, rows


def render(run, rows):
    sections = []
    for index, (name, lat, lon, zone) in enumerate(PRAIAS):
        body = []
        for valid, cells, coverage, irradiance, visibility, rainfall in rows:
            local = valid.astimezone(ZoneInfo(zone))
            start = (valid - WINDOW).astimezone(ZoneInfo(zone))
            cell_lat, cell_lon = cells[index]
            low, medium, high = coverage[index]
            amount = rainfall[index]
            description = sky_description(coverage[index])
            if amount > 0:
                description += (" Representar água ou superfícies molhadas compatíveis com precipitação "
                                "nas três horas anteriores. A acumulação não confirma chuva à hora exata.")
            if visibility[index] in BANDS.values():
                description += (f" Ajustar o horizonte à visibilidade de {visibility[index]}. "
                                "A classe não identifica a causa da redução.")
            body.append(f"<tr><th scope='row'>{local:%d/%m · %H:%M}</th><td>{valid:%H:%M}Z</td>"
                        f"<td>{irradiance[index]:g} W/m²<br><small>{start:%H:%M}–{local:%H:%M} local</small></td>"
                        f"<td>{low:g}% / {medium:g}% / {high:g}%</td><td>{escape(visibility[index])}</td>"
                        f"<td>{amount:g} mm</td><td>{cell_lat:.2f}°, {cell_lon:.2f}°</td></tr>"
                        f"<tr><td class='description' colspan='7'>{escape(description)}</td></tr>")
        sections.append(f"<section><h2>{escape(name)}</h2><p>{lat:.5f}°, {lon:.5f}°</p>"
                        "<div class='table'><table><thead><tr><th>Hora local</th><th>Validade UTC</th>"
                        "<th>Radiação solar global</th><th>Nuvens baixas / médias / altas</th>"
                        "<th>Visibilidade</th><th>Chuva nas 3 h anteriores</th><th>Célula amostrada</th></tr></thead>"
                        f"<tbody>{''.join(body)}</tbody></table></div></section>")
    return f"""<!doctype html>
<html lang="pt-PT"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>MeteoFox Beach · Prainha e Dafundo</title>
<style>
body{{margin:0;background:#f0f5f7;color:#173443;font:1rem/1.5 system-ui,sans-serif}}
main{{max-width:1080px;margin:auto;padding:2rem 1rem}}
section{{margin:1rem 0;background:white;border:1px solid #d5e1e8;border-radius:12px;padding:1rem}}
h1,h2,p{{margin-top:0}} .table{{overflow:auto}} table{{border-collapse:collapse;width:100%;text-align:left}}
td,th{{white-space:nowrap;padding:.65rem;border-bottom:1px solid #e4ecf1;vertical-align:top}}
.description{{white-space:normal}} thead{{background:#e8f2f6}} small{{color:#3f5865}} footer{{font-size:.875rem}}
</style>
<main><h1>MeteoFox Beach</h1><p>Previsão piloto · ECMWF IFS · Run <strong>{run:%d/%m/%Y · %H:%M} UTC</strong></p>
{''.join(sections)}
<footer><p>Radiação média nas três horas até à validade indicada. Nebulosidade e visibilidade na hora válida.
A precipitação também é acumulada nas três horas até à validade e não identifica o instante da chuva.
A visibilidade é uma classe da carta ECMWF, lida na mesma coordenada usada para a radiação e as nuvens.
Uma área transparente fica assinalada como «Sem restrição assinalada».
A distância de visibilidade não é confirmada nesses pontos.</p>
<p>Fontes: ECMWF IFS Open Data, ECMWF OpenCharts e
<a href="{SITE}mapa.html">MeteoFox</a>.</p></footer></main></html>"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    run, rows = build()
    args.output.write_text(render(run, rows), encoding="utf-8")
    print(f"Ciclo validado: {run.isoformat()}")
    for row in rows:
        print(row)
