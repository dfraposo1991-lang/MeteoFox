"""Append-only AUTO geography: legacy district/municipality IDs stay stable."""
import json
from pathlib import Path

ISLAND_CODES = ("48", "49", "47", "46", "45", "44", "43", "42", "41", "31", "32")
LEGACY_DISTRICTS = 20
LEGACY_MUNICIPALITIES = 308
FIRST_ISLAND = LEGACY_DISTRICTS + LEGACY_MUNICIPALITIES

def read_geo():
    geo = json.loads(Path("avisos_limites.json").read_text())
    islands = json.loads(Path("avisos_ilhas.json").read_text())
    if (len(geo["districts"]) != LEGACY_DISTRICTS or
            len(geo["municipalities"]) != LEGACY_MUNICIPALITIES or
            tuple(str(f["properties"]["code"]) for f in islands) != ISLAND_CODES):
        raise ValueError("Unexpected AUTO geography/index layout")
    return geo, islands

def features():
    geo, islands = read_geo()
    return geo["districts"] + geo["municipalities"] + islands

def district_features():
    geo, islands = read_geo()
    return list(enumerate(geo["districts"])) + list(enumerate(islands, FIRST_ISLAND))

def is_district(key, offset=LEGACY_DISTRICTS):
    i = int(key)
    return i < offset or i >= FIRST_ISLAND

def island_id(municipality_code):
    prefix = str(municipality_code)[:2]
    return str(FIRST_ISLAND + ISLAND_CODES.index(prefix)) if prefix in ISLAND_CODES else None

def required_ids(region, data=None):
    if data is None:
        data = features()
    return {str(i) for i, f in enumerate(data) if
            (f["properties"]["district"] if f["properties"]["district"] in ("Açores", "Madeira") else "PT") == region}
