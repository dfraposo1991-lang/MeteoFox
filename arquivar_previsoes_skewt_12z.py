#!/usr/bin/env python3
"""Guarda o perfil do run 00Z a +12 h para a próxima verificação."""
import json
from datetime import datetime, timedelta
from pathlib import Path

directory = Path(__file__).resolve().parent / "produtos_experimentais"
source = directory / "previsao_ecmwf.json"
target = directory / "fox_verified_skewt_previsoes.json"
data = json.loads(source.read_text(encoding="utf-8"))
run = datetime.fromisoformat(data["run_utc"])
if (run.hour, run.minute, run.second) == (0, 0, 0):
    valid = run + timedelta(hours=12)
    record = next(
        r for r in data["soundings"]
        if r["step_h"] == 12 and datetime.fromisoformat(r["valid_utc"]) == valid
    )
    entry = {
        "valid_utc": record["valid_utc"], "run_utc": data["run_utc"],
        "step_h": 12, "model": data["model"], "cities": record["cities"],
        "levels": record["cities"]["Lisboa"],
    }
    target.write_text(json.dumps({"forecasts": [entry]}, ensure_ascii=False) + "\n", encoding="utf-8")
