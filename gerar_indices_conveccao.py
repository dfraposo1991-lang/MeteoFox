"""Preserve the existing IFS MUCAPE handoff for AUTO and Area A V26."""

from datetime import datetime
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.ifs_fields import Client


def main():
    from avisos_shared import capture
    from avisos_recovery import Task

    root = Path(os.environ["METEOFOX_V16D_SHARED"])
    manifest = json.loads(Path("dados_meteofox_48h/ultimo_run.json").read_text())
    run = datetime.fromisoformat(manifest["run"].replace("Z", "+00:00"))
    client = Client(source="ecmwf", model="ifs", resol="0p25")
    with TemporaryDirectory() as tmp:
        for step in range(9, 55, 3):
            try:
                path = Path(tmp) / f"mucape_{step}.grib2"
                client.retrieve(
                    date=run.strftime("%Y%m%d"),
                    time=run.hour,
                    stream="oper",
                    type="fc",
                    levtype="sfc",
                    step=step,
                    param="mucape",
                    target=str(path),
                )
                capture(root, Task(run, "ifs", "0p25", step, "mucape"), path)
            except Exception as exc:
                print(f"Partilha MUCAPE +{step}: {exc}", flush=True)


if __name__ == "__main__":
    main()
