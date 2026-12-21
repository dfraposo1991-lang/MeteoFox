"""Verify the public file shapes and availability of both observation sources."""
from datetime import datetime
import argparse
import gzip
import json
from pathlib import Path


def main(folder, require_both, require_radar):
    assert (folder / "observations.json").is_file()
    data = json.loads((folder / "observations.json").read_text())
    assert data["version"] == 1
    radar, li = data["radar"], data["lightning"]
    (south, west), (north, east) = radar["grid"]["bounds"]
    assert south <= 32 and west <= -30 and north >= 70 and east >= 50, "Grelha OPERA não cobre o domínio pan-europeu."
    assert radar["frames"] or li["frames"], "Sem observações recentes."
    if require_radar:
        assert radar["frames"], "Sem grelhas numéricas OPERA RATE."
    if require_both:
        assert radar["frames"], "Sem grelhas numéricas OPERA RATE."
        assert li["frames"], "Sem períodos dos flashes LI."
    size = 2 * radar["grid"]["width"] * radar["grid"]["height"]
    detected = 0
    for frame in radar["frames"]:
        assert "rate" in frame, "Fotograma sem grelha numérica OPERA."
        stamp = datetime.fromisoformat(frame["time"].replace("Z", "+00:00"))
        if "rate" in frame:
            start = datetime.fromisoformat(frame["rate_start"].replace("Z", "+00:00"))
            end = datetime.fromisoformat(frame["rate_end"].replace("Z", "+00:00"))
            assert start <= end == stamp
            assert (end - start).total_seconds() <= 30 * 60
        if "accumulation" in frame:
            start = datetime.fromisoformat(frame["accumulation_start"].replace("Z", "+00:00"))
            end = datetime.fromisoformat(frame["accumulation_end"].replace("Z", "+00:00"))
            assert start < end == stamp
            assert (end - start).total_seconds() == 3600
        for field in ("rate", "accumulation"):
            if field in frame:
                with gzip.open(folder / frame[field], "rb") as stream:
                    assert len(stream.read()) == size, frame[field]
    for frame in li["frames"]:
        values = json.loads((folder / frame["file"]).read_text())
        assert frame["start"] == values["start"] and frame["end"] == values["end"]
        assert datetime.fromisoformat(frame["start"]) < datetime.fromisoformat(frame["end"])
        assert all(len(row) == 4 for row in values["flashes"])
        detected += len(values["flashes"])
    print(f"Validados {len(radar['frames'])} prazos OPERA e {len(li['frames'])} períodos LI. "
          f"Flashes na área publicada: {detected}.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--require-both", action="store_true")
    parser.add_argument("--require-radar", action="store_true")
    args = parser.parse_args()
    main(args.folder, args.require_both, args.require_radar)
