"""V30. Project existing IFS fields early using the chart producer's FieldStore."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

import numpy as np
from gerar_perfis_meteograma import LEVELS, cloud_levels, read_fields, request
from scripts.ifs_fields import Client
from scripts.convection26 import profile, FIELD_DIR
from avisos_recovery import Task, complete, stamp
from avisos_shared import capture


def project(client, cycle, step, root, kind):
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "fields.grib2"
        name = "mucape" if kind == "profiles54" else "tp"
        task = Task(cycle, "ifs", client.resolution, step, name)
        request(client, cycle, step, (name,), path)
        capture(root, task, path)
        if not complete(root, task):
            raise ValueError(f"Incomplete AUTO {task.key}")
        if kind == "tpb54":
            return
        folder = root / "fields" / stamp(cycle) / FIELD_DIR
        if not (folder / f"{name}-{step:03}.npz").is_file():
            raise ValueError(f"Missing Area A {task.key}")
        if kind == "tp54":
            return
        # These are precisely the inputs of the existing meteogram, including
        # its pressure levels. No visibility, cloud cover or extra GRIB fields.
        surface = ("sp", "2t", "2d")
        request(client, cycle, step, surface, path)
        _, low = read_fields(path, cycle, step, surface)
        request(client, cycle, step, ("t", "q"), path, levtype="pl", levels=LEVELS)
        _, pressure = read_fields(path, cycle, step, ("t", "q"), LEVELS)
        coverage = dict.fromkeys(("lcc", "mcc", "hcc"), np.nan)
        packed, thermo, _ = cloud_levels(low, pressure, coverage, LEVELS)
        profile(root, cycle, step, low["sp", None], LEVELS, packed, thermo)


def main(kind):
    if kind not in ("tp54", "profiles54", "tpb54") or not os.environ.get("IFS_FIELD_CACHE"):
        raise ValueError("IFS priority requires the shared chart cache")
    cycle = datetime.fromisoformat(os.environ["ECMWF_EXPECTED_RUN_UTC"].replace("Z","+00:00"))
    root = Path(os.environ["RUNNER_TEMP"]) / kind

    def process(step):
        client = Client(source="ecmwf", model="ifs", resol="0p1" if kind == "tpb54" else "0p25")
        project(client, cycle, step, root, kind)

    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(process, range(9 if kind == "profiles54" else 6, 55, 3)))
    print("V30 validated", stamp(cycle), kind)


if __name__ == "__main__":
    main(sys.argv[1])
