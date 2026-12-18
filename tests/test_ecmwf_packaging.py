"""Tests the separation of generation and Pages and the grid-only IFS bundle."""

import json
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import yaml

from scripts import validate_pages_assets as assets

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/meteofox_ecmwf.yml").read_text())
CYCLE = datetime(2026, 11, 19, 6, tzinfo=timezone.utc)
STEPS = list(range(9, 55, 3))
VIS_DIRECTORY = "202611190600-v7"
PNG = b"\x89PNG\r\n\x1a\nvisibility fixture"


class PackagingTests(unittest.TestCase):
    def test_stage_structure(self):
        jobs = WORKFLOW["jobs"]
        self.assertEqual(jobs["gerar"]["needs"], "selecionar")
        self.assertEqual(jobs["preparar"]["needs"], "gerar")
        self.assertEqual(jobs["publicar"]["needs"], "preparar")
        for job in ("gerar", "preparar"):
            self.assertFalse(any("deploy-pages" in step.get("uses", "") for step in jobs[job]["steps"]))

    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.public = Path(workspace.name)
        visibility = self.public / "data/visibility_ecmwf_europe"
        images = visibility / VIS_DIRECTORY
        images.mkdir(parents=True)
        manifest = dict(run_utc=CYCLE.isoformat(), product="medium-visibility", projection="EPSG:3857",
                        bounds=[[22.5, -49], [50.5, 19]], directory=VIS_DIRECTORY, frames=[])
        for step in STEPS:
            filename = f"VIS_{step:03d}.png"
            (images / filename).write_bytes(PNG)
            manifest["frames"].append(dict(step=step, file=filename, sha256=sha256(PNG).hexdigest(),
                                            valid_utc=(CYCLE + timedelta(hours=step)).isoformat()))
        (visibility / "manifest.json").write_text(json.dumps(manifest))
        (self.public / "forecast_B_rain_index.json").write_text(json.dumps({"run_utc": CYCLE.isoformat()}))
        self.bundle = self.public / "produtos_area_b"

    def test_bundle_uses_grids_and_keeps_independent_visibility(self):
        def collect(region, product, reader, *, expected_cycle):
            self.assertEqual(expected_cycle, CYCLE)
            return CYCLE, {f"forecast_{region}_{product}_index.json": {"run_utc": CYCLE.isoformat()}}, 0, True

        with patch.object(assets, "remote", return_value=None), patch.object(assets, "collect", side_effect=collect):
            assets.preserve_area_b_cards(self.public)
        manifest = json.loads((self.bundle / "manifest.json").read_text())
        self.assertEqual(manifest["schema"], 2)
        self.assertEqual(manifest["steps"], STEPS)
        self.assertTrue(manifest["complete_products"])
        run = self.bundle / manifest["directory"]
        self.assertEqual({p.name for p in run.glob("*.json")},
                         {f"forecast_B_{product}_index.json" for product in ("rain", "gust", "ceiling")})
        self.assertFalse(list(run.glob("*.png")))
        self.assertEqual(len(list((run / "visibility").rglob("*.png"))), len(STEPS))

    def test_incomplete_grids_do_not_become_a_products_cycle(self):
        with patch.object(assets, "remote", return_value=None), patch.object(assets, "collect", return_value=None):
            assets.preserve_area_b_cards(self.public)
        self.assertFalse((self.bundle / "manifest.json").exists())
