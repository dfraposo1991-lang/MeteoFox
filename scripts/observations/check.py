"""Verify the public file shapes and availability of both observation sources."""
from datetime import datetime
import gzip
import json
from pathlib import Path
import sys


def main(folder):
    assert (folder / "observations.json").is_file()
    data = json.loads((folder / "observations.json").read_text())
    assert data["version"] == 1
    radar, li = data["radar"], data["lightning"]
    assert radar["frames"], "Sem fotogramas numéricos OPERA."
    assert li["frames"], "Sem períodos dos flashes LI."
    size = 2 * radar["grid"]["width"] * radar["grid"]["height"]
    for frame in radar["frames"]:
        assert (folder / frame["image"]).read_bytes().startswith(b"\x89PNG\r\n\x1a\n")
        for field in ("rate", "accumulation"):
            if field in frame:
                with gzip.open(folder / frame[field], "rb") as stream:
                    assert len(stream.read()) == size, frame[field]
    for frame in li["frames"]:
        values = json.loads((folder / frame["file"]).read_text())
        assert frame["start"] == values["start"] and frame["end"] == values["end"]
        assert datetime.fromisoformat(frame["start"]) < datetime.fromisoformat(frame["end"])
        assert all(len(row) == 4 for row in values["flashes"])
    print(f"Validados {len(radar['frames'])} prazos OPERA e {len(li['frames'])} períodos LI. "
          "Os períodos de atividade elétrica nula são dados válidos.")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
