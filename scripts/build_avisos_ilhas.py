"""Build the 11 district/ilha equivalents from existing municipal CAOP codes.

No network reads. Mainland district and municipal feature positions never change.
The island feature order is append-only: the warning data IDs depend on it.
"""
import json
from pathlib import Path
import shapely
from shapely.geometry import shape, mapping

ISLANDS = (
    ("48", "Flores", "Açores"), ("49", "Corvo", "Açores"),
    ("47", "Faial", "Açores"), ("46", "Pico", "Açores"),
    ("45", "São Jorge", "Açores"), ("44", "Graciosa", "Açores"),
    ("43", "Terceira", "Açores"), ("42", "São Miguel", "Açores"),
    ("41", "Santa Maria", "Açores"), ("31", "Madeira", "Madeira"),
    ("32", "Porto Santo", "Madeira"),
)

def build(source):
    result = []
    for code, name, region in ISLANDS:
        municipalities = [
            f for f in source["municipalities"]
            if f["properties"]["district"] == region and
            str(f["properties"]["code"]).startswith(code)
        ]
        if not municipalities:
            raise ValueError(f"No municipalities in {name}")
        geom = shapely.union_all([shapely.make_valid(shape(f["geometry"])) for f in municipalities])
        if geom.geom_type not in ("Polygon", "MultiPolygon") or not geom.is_valid:
            raise ValueError(f"Invalid island geometry {name}")
        result.append(dict(type="Feature", properties=dict(name=name, district=region, code=code),
                           geometry=mapping(geom)))
    return result

if __name__ == "__main__":
    source = json.loads(Path("avisos_limites.json").read_text())
    Path("avisos_ilhas.json").write_text(json.dumps(build(source), separators=(",", ":"), ensure_ascii=False))
