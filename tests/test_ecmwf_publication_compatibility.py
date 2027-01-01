"""Run both IFS assembly entrypoints offline with the retired Fox Verified stub."""
import ast
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import textwrap
import unittest

ROOT = Path(__file__).resolve().parents[1]
CYCLE = "2027-01-01T06:00:00Z"


def assembly(name):
    workflow = (ROOT / ".github/workflows" / name).read_text()
    block = re.search(
        r"(?ms)^      - name: Montar o site com cartas validadas e interface atual\n"
        r".*?^          python3 - <<'PY'\n(.*?)^          PY\s*$",
        workflow,
    )
    if block is None:
        raise AssertionError(f"Missing assembly entrypoint in {name}")
    return textwrap.dedent(block.group(1))


def fixture(directory, code):
    # Read the actual static inventory directly from the publisher, rather
    # than maintain a second list. Synthetic weather bytes never leave CI.
    names = {"index.html", "laboratorio.html"}
    for node in ast.walk(ast.parse(code)):
        if isinstance(node, ast.For) and isinstance(node.iter, ast.Tuple):
            for value in node.iter.elts:
                if isinstance(value, ast.Constant) and isinstance(value.value, str):
                    name = value.value
                    if Path(name).suffix in (".html", ".js", ".css", ".png", ".svg"):
                        names.add(name)
    for name in names:
        (directory / name).write_bytes((ROOT / name).read_bytes())
    for name in ("data", "mapas_ecmwf", "produtos_experimentais"):
        (directory / name).mkdir()
    for name in ("aviation.json", "synop.json"):
        (directory / "data" / name).write_text("{}")
    weather = ("forecast_grid.json", "forecast_A_rain.json", "forecast_A_gust.json",
               "forecast_A_rain_009.json", "forecast_B_rain_009.json")
    for name in weather:
        (directory / "mapas_ecmwf" / name).write_text(json.dumps({"fixture": name}))
    (directory / "mapas_ecmwf/cycle.txt").write_text(CYCLE)
    payload = {"run_utc": CYCLE, "meteogram_lisboa": [
        {"step_h": h} for h in range(3, 91, 3)],
        "soundings": [{"cities": {"Lisboa": {}, "Porto": {}, "Beja": {}},
                       "fixture": "x" * 100} for _ in range(16)]}
    for name in ("previsao_ecmwf.json", "conveccao_termodinamica.json",
                 "fox_verified_skewt_previsoes.json", "radiossondagem_lisboa.json"):
        (directory / "produtos_experimentais" / name).write_text(json.dumps(payload))
    return weather


class PublicationCompatibility(unittest.TestCase):
    def test_assembly(self):
        for workflow in ("meteofox_ecmwf.yml", "meteofox_recover_pages.yml"):
            for variant in ("valid", "missing_stub", "empty_stub", "invalid_map"):
                with self.subTest(workflow=workflow, variant=variant), tempfile.TemporaryDirectory() as tmp:
                    directory = Path(tmp)
                    code = assembly(workflow)
                    weather = fixture(directory, code)
                    stub = directory / "fox_verified.js"
                    self.assertGreater(stub.stat().st_size, 0)
                    self.assertLess(stub.stat().st_size, 1000)
                    if variant == "missing_stub":
                        stub.unlink()
                    elif variant == "empty_stub":
                        stub.write_bytes(b"")
                    elif variant == "invalid_map":
                        (directory / "mapa.html").write_bytes(b"x")
                    result = subprocess.run([sys.executable, "-c", code], cwd=directory,
                                            capture_output=True, text=True)
                    if variant != "valid":
                        self.assertNotEqual(result.returncode, 0)
                        self.assertIn("Falta " + ("mapa.html" if variant == "invalid_map" else "fox_verified.js"), result.stderr)
                        continue
                    self.assertEqual(result.returncode, 0, result.stderr)
                    public = directory / "public"
                    self.assertEqual((public / stub.name).read_bytes(), stub.read_bytes())
                    for name in weather:
                        self.assertEqual((public / name).read_bytes(), (directory / "mapas_ecmwf" / name).read_bytes())
                    for name in ("previsao_ecmwf.json", "fox_verified_skewt_previsoes.json", "radiossondagem_lisboa.json"):
                        path = "produtos_experimentais/" + name
                        self.assertEqual((public / path).read_bytes(), (directory / path).read_bytes())
                    self.assertEqual(json.loads((public / "meteofox_ecmwf_manifest.json").read_text())["cycle_utc"], CYCLE)


if __name__ == "__main__":
    unittest.main()
