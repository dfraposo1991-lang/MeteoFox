"""Publicar apenas um ciclo comum completo, mantendo a previsão anterior se falhar."""

from avisos_campos import collect, dt, pathlib, json, read
import concurrent.futures as cf
import subprocess, sys, time

root = pathlib.Path("avisos_cache")
previous = dt.datetime.fromisoformat(
    json.loads(pathlib.Path("avisos_precipitacao.json").read_text())["run"]
)
now = dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)
latest = now.replace(hour=now.hour // 6 * 6, minute=0, second=0, microsecond=0)
cycle = latest
while cycle > previous:
    try:
        read(
            f"https://storage.googleapis.com/ecmwf-open-data/{cycle:%Y%m%d}/{cycle:%H}z/ifs/0p1/oper/{cycle:%Y%m%d%H}0000-54h-oper-fc-sfc.index"
        )
        break
    except Exception as exc:
        print(cycle, exc)
        cycle -= dt.timedelta(hours=6)
else:
    if now - previous > dt.timedelta(hours=12):
        raise RuntimeError("IFS atrasado")
    sys.exit(0)


def job(task):
    model, lead, res = task
    for attempt in range(3):
        try:
            collect(root, model, cycle, lead, res)
            return
        except Exception:
            if attempt == 2:
                raise
            time.sleep(5 * (attempt + 1))


jobs = [
    (m, h, r)
    for m, r, step in [
        ("ifs", "0p1", 3),
        ("ifs", "0p25", 3),
        ("gfs", "0p25", 1),
        ("icon", "native", 1),
        ("aifs-single", "0p25", 6),
    ]
    for h in range(6, 55, step)
]
with cf.ThreadPoolExecutor(4) as pool:
    list(pool.map(job, jobs))
subprocess.run(
    [sys.executable, "scripts/avisos_v16d.py", cycle.strftime("%Y%m%d%H"), str(root)],
    check=True,
)
