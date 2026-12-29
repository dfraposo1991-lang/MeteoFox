#!/usr/bin/env python3
"""Build a static ICAO -> locality catalogue offline (no scheduled requests).

Inputs: OurAirports airports.csv (public domain) and NOAA AWC stations.cache.json.gz
downloaded once. Run manually when refreshing the catalogue, never from weather workflows.
Usage: python scripts/build_airport_places.py airports.csv stations.cache.json.gz meteofox_airport_places.json --ourairports-revision SHA --date YYYY-MM-DD
Only locality names and NOAA country codes are distributed; live weather remains independent.
"""
import argparse
import collections
import csv
import gzip
import json
import math
import re
from pathlib import Path

ICAO = re.compile(r"[A-Z]{4}\Z")
def international(code):
    return isinstance(code,str) and bool(ICAO.fullmatch(code)) and not code.startswith("LP") and code != "LEVC"

def clean_name(name, station=False):
    if not isinstance(name,str):
        return ""
    name = " ".join(name.split())
    # Municipalities sometimes include a county or airport in parentheses.
    name = re.sub(r"\s+\([^)]*\)\s*$", "", name)
    name = re.split(r"\s*/\s*|,\s*", name, maxsplit=1)[0].strip()
    if station:
        # Keep the actual station name when it has no separate municipality.
        name = re.sub(r"\s+(?:Arpt|Airport|Intl|AFB|AB|Airfield|Rgnl)$", "", name, flags=re.I).strip()
    return name if name and len(name) <= 64 else ""

def distance_km(st, airport):
    try:
        lat1, lon1, lat2, lon2 = map(math.radians, [
            float(st["lat"]), float(st["lon"]), float(airport["latitude_deg"]), float(airport["longitude_deg"])
        ])
        h = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
        return 6371 * 2 * math.asin(math.sqrt(max(0,min(1,h))))
    except (ValueError,TypeError,KeyError):
        return math.inf

def build(airports_path, stations_path):
    rows = collections.defaultdict(list)
    with open(airports_path, encoding="utf-8-sig", newline="") as src:
        for a in csv.DictReader(src):
            if a["type"] == "closed":
                continue
            for code in {a.get("icao_code"),a.get("gps_code"),a.get("ident")}:
                if international(code):
                    rows[code].append(a)
    with gzip.open(stations_path, "rt", encoding="utf-8") as src:
        stations = json.load(src)
    names, sources = {}, {}
    for st in stations:
        code = st.get("icaoId") or st.get("id")
        if not international(code):
            continue
        options=[]
        for a in rows.get(code,()):
            label=clean_name(a.get("municipality"))
            dist=distance_km(st,a)
            if label and label.upper()!=code and dist<=15:
                options.append((a.get("icao_code")!=code,dist,label))
        if options:
            names[code]=min(options)[2]
            sources[code]="municipality"
        elif code not in names and (label:=clean_name(st.get("site"),station=True)) and label.upper()!=code:
            names[code]=label
            sources[code]="station"
    return dict(sorted(names.items())),collections.Counter(sources.values())

def build_countries(stations_path):
    """Use only unambiguous country codes from NOAA's station metadata.

    LEVC is included here because it is an international station even when its
    locality and bulletin are handled by the dedicated Valencia shortcut.
    """
    codes = collections.defaultdict(set)
    with gzip.open(stations_path, "rt", encoding="utf-8") as src:
        stations = json.load(src)
    for st in stations:
        code = st.get("icaoId") or st.get("id")
        country = st.get("country")
        if (international(code) or code == "LEVC") and isinstance(country, str) and re.fullmatch(r"[A-Z]{2}", country):
            codes[code].add(country)
    return dict(sorted((code, next(iter(values))) for code, values in codes.items() if len(values) == 1))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("airports",type=Path)
    parser.add_argument("stations",type=Path)
    parser.add_argument("output",type=Path)
    parser.add_argument("--ourairports-revision",required=True)
    parser.add_argument("--date",required=True)
    args=parser.parse_args()
    names,sources=build(args.airports,args.stations)
    out={"schema":1,"date":args.date,
         "sources":{"municipalities":"OurAirports (Public Domain) https://ourairports.com/data/",
                    "ourairports_revision":args.ourairports_revision,
                    "stations":"NOAA Aviation Weather Center station listing https://aviationweather.gov/data/api/"},
         "places":names,"country_date":args.date,"countries":build_countries(args.stations)}
    args.output.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print(len(names),dict(sources),args.output.stat().st_size,"bytes")

if __name__=="__main__":
    main()
