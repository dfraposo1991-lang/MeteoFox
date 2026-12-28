"""Offline publication UI regression tests; no meteorological or Pages calls."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import pages_ui_guard as guard
from ifs_publish_guard import check, PRODUCTS


class TestPagesUI(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "source"
        self.public = self.root / "public"
        self.source.mkdir()
        self.public.mkdir()
        for name in set(guard.REQUIRED + guard.EXTRA + guard.OPTIONAL + guard.OPTIONAL_EXTRA):
            path = self.source / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("asset: " + name)
        for name in ("index.html", "mapa.html"):
            (self.source / name).write_text('<meta content="__MF_UI_REVISION__">')
        self.weather = ("meteofox_ecmwf_manifest.json", "forecast_A_rain_009.json",
                        "forecast_B_gust_009.json", "data/synop.json",
                        "produtos_area_b/manifest.json", "data/fronts/index.json")
        for name in self.weather:
            path = self.public / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(("weather:" + name).encode())
        self.before = {name: (self.public / name).read_bytes() for name in self.weather}

    def unchanged_weather(self):
        self.assertEqual(self.before, {name: (self.public / name).read_bytes()
                                       for name in self.weather})

    def test_exact_bytes_and_idempotent_stamp(self):
        current = guard.prepare(self.source, self.public)
        present, _ = guard.inventory(self.source)
        names = present + [guard.REVISION]
        self.assertEqual(current, guard.fingerprint(self.public, names))
        self.assertEqual(current, guard.prepare(self.source))
        marker = json.loads((self.public / guard.REVISION).read_text())
        worker = self.public / "meteofox_forecast_worker.js"
        worker.write_text("stale worker with new HTML and current marker")
        self.assertEqual(marker, json.loads((self.public / guard.REVISION).read_text()))
        self.assertNotEqual(current, guard.fingerprint(self.public, names))
        self.assertEqual(current, guard.prepare(self.source, self.public))
        self.assertEqual(current, guard.prepare(self.source, self.public))
        self.assertEqual(marker, json.loads((self.public / guard.REVISION).read_text()))
        self.unchanged_weather()

    def test_retry_after_worker_only_change(self):
        previous = guard.prepare(self.source, self.public)
        (self.source / "meteofox_rain_worker.js").write_text("new worker version")
        self.assertNotEqual(previous, guard.prepare(self.source))
        self.assertEqual(guard.prepare(self.source), guard.prepare(self.source, self.public))
        self.assertEqual("new worker version", (self.public / "meteofox_rain_worker.js").read_text())
        self.unchanged_weather()

    def test_favicon_and_optional_deletion(self):
        previous = guard.prepare(self.source, self.public)
        (self.source / "meteofox-favicon-32.png").write_text("new icon")
        self.assertNotEqual(previous, guard.prepare(self.source))
        (self.source / "favicon.ico").unlink()
        guard.prepare(self.source, self.public)
        self.assertFalse((self.public / "favicon.ico").exists())
        self.unchanged_weather()

    def test_missing_required_or_bad_marker_fails_before_overlay(self):
        current = guard.prepare(self.source, self.public)
        page = self.source / "mapa.html"
        page.write_text("invalid missing marker")
        with self.assertRaises(ValueError):
            guard.prepare(self.source, self.public)
        present, _ = guard.inventory(self.source)
        self.assertEqual(current, guard.fingerprint(self.public, present + [guard.REVISION]))
        page.unlink()
        with self.assertRaises(ValueError):
            guard.prepare(self.source, self.public)
        self.unchanged_weather()

    def test_weather_paths_not_allowed_in_ui_inventory(self):
        for name in ("data/synop.json", "forecast_A_rain_009.json", "../index.html"):
            with patch.object(guard, "OPTIONAL", guard.OPTIONAL + (name,)):
                with self.assertRaises(ValueError):
                    guard.prepare(self.source, self.public)
        self.unchanged_weather()

    def test_existing_ifs_guard_still_rejects_regressions(self):
        old = "2026-12-27T18:00:00Z"
        new = "2026-12-28T00:00:00Z"
        def package(cycle):
            return {"main": cycle, "archive": cycle, "products": {
                p: {"cycle_utc": cycle, "status": "new", "missing_frames": 0,
                    "region_b_cycle_utc": cycle if p == "rain" else None}
                for p in PRODUCTS}}
        check(package(new), package(old))
        with self.assertRaises(ValueError):
            check(package(old), package(new))
        degraded = package(new)
        degraded["products"]["rain"]["missing_frames"] = 1
        with self.assertRaises(ValueError):
            check(degraded, package(new))
        degraded = package(new)
        degraded["products"]["rain"]["region_b_cycle_utc"] = None
        with self.assertRaises(ValueError):
            check(degraded, package(new))


if __name__ == "__main__":
    unittest.main()
