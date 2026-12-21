"""Offline publication regressions: no external data, only deterministic fixtures."""
import gzip
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import collect as c
import check

NOW = datetime(2026, 12, 21, 20, 0, tzinfo=timezone.utc)
GRID = dict(c.GRID, width=3, height=2)


def grid(out, stamp, product, source=None):
    suffix = "rate" if product == "RATE" else "acrr"
    name = f"radar-{stamp:%Y%m%dT%H%MZ}-{suffix}.bin.gz"
    (out / name).write_bytes(gzip.compress(bytes(12), mtime=0))
    field = "rate" if product == "RATE" else "accumulation"
    return {field: name, field + "_start": c.iso(stamp - timedelta(hours=product == "ACRR")), field + "_end": c.iso(stamp)}


def radar(out, previous, now, since):
    stamp = now - timedelta(minutes=15)
    return [{"time": c.iso(stamp), **grid(out, stamp, "RATE"), **grid(out, stamp, "ACRR")}]


def lightning(out, previous, now, since):
    end = now - timedelta(minutes=10)
    start = end - timedelta(minutes=10)
    name = f"flashes-{start:%Y%m%dT%H%M%SZ}.json"
    value = {"start": c.iso(start), "end": c.iso(end)}
    c.atomic_json(out / name, dict(value, flashes=[]))
    return [dict(value, file=name)]


def fail(*args):
    raise RuntimeError("simulated source outage")


class Independent(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.out = Path(self.temp.name) / "observations"
        self.addCleanup(patch.stopall)
        patch.object(c, "GRID", GRID).start()

    def run_collect(self, op=radar, li=lightning, now=NOW):
        with patch.object(c, "radar", op), patch.object(c, "lightning", li):
            result = c.collect(self.out, now)
        check.main(self.out)
        self.assertFalse(list(self.out.glob("*.png")))
        return result

    def snapshot(self, source, manifest):
        frames = manifest[source]["frames"]
        return frames, {name: (self.out / name).read_bytes() for name in c.frame_files(frames)}

    def test_four_availability_scenarios(self):
        for op_ok, li_ok in ((True, True), (False, True), (True, False), (False, False)):
            with self.subTest(op=op_ok, li=li_ok):
                # Reset each scenario to the same previous fully valid publication.
                import shutil
                if self.out.exists():
                    shutil.rmtree(self.out)
                old = self.run_collect()
                snapshots = {s: self.snapshot(s, old) for s in ("radar", "lightning")}
                result = self.run_collect(radar if op_ok else fail, lightning if li_ok else fail, NOW + timedelta(hours=5))
                for source, available in (("radar", op_ok), ("lightning", li_ok)):
                    self.assertEqual(result[source]["status"], "updated" if available else "retained")
                    if available:
                        self.assertNotEqual(result[source]["frames"], snapshots[source][0])
                    else:
                        self.assertEqual(self.snapshot(source, result), snapshots[source])
                print(f"SCENARIO OPERA={op_ok} LI={li_ok}: PASS", flush=True)

    def test_cold_start_one_source(self):
        result = self.run_collect(fail, lightning)
        self.assertEqual(result["radar"]["frames"], [])
        self.assertEqual(result["radar"]["status"], "unavailable")
        result = self.run_collect(radar, fail, NOW + timedelta(minutes=15))
        self.assertEqual(result["lightning"]["status"], "retained")

    def test_cold_start_only_radar(self):
        result = self.run_collect(radar, fail)
        self.assertEqual(result["lightning"]["frames"], [])

    def test_cold_start_both_fail(self):
        with patch.object(c, "radar", fail), patch.object(c, "lightning", fail), self.assertRaises(SystemExit):
            c.collect(self.out, NOW)
        self.assertFalse((self.out / "observations.json").exists())

    def test_corrupt_candidate_does_not_replace_previous(self):
        old = self.run_collect()
        snapshot = self.snapshot("radar", old)
        def corrupt(out, previous, now, since):
            result = radar(out, previous, now, since)
            (out / result[0]["rate"]).write_bytes(b"not gzip")
            return result
        result = self.run_collect(corrupt, lightning, NOW + timedelta(minutes=15))
        self.assertEqual(self.snapshot("radar", result), snapshot)
        self.assertEqual(result["lightning"]["status"], "updated")

    def test_corrupt_optional_acrr_does_not_block_li_or_rate(self):
        def corrupt(out, previous, now, since):
            result = radar(out, previous, now, since)
            (out / result[0]["accumulation"]).write_bytes(b"not gzip")
            return result
        result = self.run_collect(corrupt, lightning)
        self.assertIn("rate", result["radar"]["frames"][0])
        self.assertNotIn("accumulation", result["radar"]["frames"][0])

    def test_opera_cache_reuses_existing_files(self):
        old = self.run_collect()
        stamp = c.utc(old["radar"]["frames"][0]["time"])
        entries = [(stamp, p, None) for p in ("RATE", "ACRR")]
        # Exercise the actual radar collector, not the mock publication collector.
        with patch.object(c, "entries", return_value=entries), patch.object(c, "write_radar", side_effect=AssertionError("unexpected download")) as write:
            frames = c.radar(self.out, old["radar"]["frames"], NOW, NOW - timedelta(hours=4))
        write.assert_not_called()
        self.assertEqual(frames, old["radar"]["frames"])

    def test_li_cache_reuses_existing_files(self):
        import sys
        import os
        from types import SimpleNamespace
        old = self.run_collect()
        frame = old["lightning"]["frames"][0]
        start, end = [c.utc(frame[key]).strftime("%Y%m%d%H%M%S") for key in ("start", "end")]
        products = [f"LI_OPE_{start}_{end}_TEST"]
        collection = SimpleNamespace(search=lambda **kwargs: products)
        eumdac = SimpleNamespace(AccessToken=lambda keys: None,
                                 DataStore=lambda token: SimpleNamespace(get_collection=lambda name: collection))
        with patch.dict(sys.modules, {"eumdac": eumdac}), patch.dict(os.environ, {"EUMETSAT_CONSUMER_KEY": "test", "EUMETSAT_CONSUMER_SECRET": "test"}), patch.object(c, "write_lightning", side_effect=AssertionError("unexpected download")) as write:
            frames = c.lightning(self.out, old["lightning"]["frames"], NOW, NOW - timedelta(hours=4))
        write.assert_not_called()
        self.assertEqual(frames, old["lightning"]["frames"])

    def test_legacy_png_not_retained(self):
        old = self.run_collect()
        frame = old["radar"]["frames"][0]
        frame["image"] = "radar-legacy.png"
        (self.out / frame["image"]).write_bytes(b"legacy")
        c.atomic_json(self.out / "observations.json", old)
        result = self.run_collect(fail, fail)
        self.assertNotIn("image", result["radar"]["frames"][0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
