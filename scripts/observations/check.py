"""Verify the public file shapes and availability of both observation sources."""
from datetime import datetime
import argparse
import gzip
import json
from pathlib import Path
import re


def radar_frame(folder, grid, frame):
    assert "image" not in frame, "OPERA publica apenas grelhas numéricas."
    assert "rate" in frame, "Fotograma sem grelha numérica OPERA."
    stamp = datetime.fromisoformat(frame["time"])
    size = 2 * grid["width"] * grid["height"]
    for field, suffix in (("rate", "rate"), ("accumulation", "acrr")):
        if field not in frame:
            continue
        name = frame[field]
        assert name == f"radar-{stamp:%Y%m%dT%H%MZ}-{suffix}.bin.gz"
        prefix = "rate" if field == "rate" else "accumulation"
        start = datetime.fromisoformat(frame[prefix + "_start"])
        end = datetime.fromisoformat(frame[prefix + "_end"])
        assert start <= end == stamp
        duration = (end - start).total_seconds()
        assert (duration <= 1800 if field == "rate" else duration == 3600)
        with gzip.open(folder / name, "rb") as stream:
            assert len(stream.read()) == size, name


def li_frame(folder, frame):
    start = datetime.fromisoformat(frame["start"])
    end = datetime.fromisoformat(frame["end"])
    assert start < end
    assert frame["file"] == f"flashes-{start:%Y%m%dT%H%M%SZ}.json"
    values = json.loads((folder / frame["file"]).read_text())
    assert frame["start"] == values["start"] and frame["end"] == values["end"]
    assert isinstance(values["flashes"], list)
    assert all(isinstance(row, list) and len(row) == 4 for row in values["flashes"])
    return len(values["flashes"])


def main(folder, require_both=False, require_radar=False):
    data = json.loads((folder / "observations.json").read_text())
    assert data["version"] == 1
    radar, li = data["radar"], data["lightning"]
    (south, west), (north, east) = radar["grid"]["bounds"]
    assert south <= 32 and west <= -30 and north >= 70 and east >= 50, "Grelha OPERA não cobre o domínio pan-europeu."
    assert radar["frames"] or li["frames"], "Sem observações válidas."
    if require_radar or require_both:
        assert radar["frames"], "Sem grelhas numéricas OPERA RATE."
    if require_both:
        assert li["frames"], "Sem períodos dos flashes LI."
    for frame in radar["frames"]:
        radar_frame(folder, radar["grid"], frame)
    detected = sum(li_frame(folder, frame) for frame in li["frames"])
    assert not any(folder.glob("radar-*.png")), "PNG OPERA inesperado"
    print(f"Validados {len(radar['frames'])} prazos OPERA e {len(li['frames'])} períodos LI. "
          f"Flashes na área publicada: {detected}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--require-both", action="store_true")
    parser.add_argument("--require-radar", action="store_true")
    args = parser.parse_args()
    main(args.folder, args.require_both, args.require_radar)
