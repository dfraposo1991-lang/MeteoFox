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

    def test_bundle_uses_grids_without_legacy_visibility(self):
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
                         {f"forecast_B_{product}_index.json" for product in ("rain", "gust", "cloud_rgb", "temperature")})
        self.assertFalse(list(run.glob("*.png")))
        self.assertFalse((run / "visibility").exists())
        self.assertFalse((self.public / "data/visibility_ecmwf_europe").exists())

    def test_incomplete_grids_do_not_become_a_products_cycle(self):
        with patch.object(assets, "remote", return_value=None), patch.object(assets, "collect", return_value=None):
            assets.preserve_area_b_cards(self.public)
        self.assertFalse((self.bundle / "manifest.json").exists())

    def test_same_cycle_does_not_read_archived_ecmwf_visibility(self):
        import io
        visibility = self.public / 'data/visibility_ecmwf_europe/manifest.json'
        saved = visibility.read_bytes()
        visibility.unlink()
        directory = CYCLE.strftime('%Y%m%d%H')
        previous = dict(cycle_utc=CYCLE.isoformat(), directory=directory, complete_products=True, steps=STEPS)
        def remote(name):
            return previous if name == 'produtos_area_b/manifest.json' else None
        def download(url, timeout):
            raise AssertionError(f"Unexpected meteorological request: {url}")
        def collect(region, product, reader, *, expected_cycle):
            return CYCLE, {f'forecast_B_{product}_index.json': {'run_utc': CYCLE.isoformat()}}, 0, True
        with patch.object(assets, 'remote', side_effect=remote), patch.object(assets, 'urlopen', side_effect=download), patch.object(assets, 'collect', side_effect=collect):
            assets.preserve_area_b_cards(self.public)
        manifest = json.loads((self.bundle / 'manifest.json').read_text())
        self.assertEqual(manifest['cycle_utc'], CYCLE.isoformat())
        self.assertFalse((self.bundle / directory / 'visibility').exists())


class SEOAssetTests(unittest.TestCase):
    def package(self, include_seo):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source"
            public = Path(temporary) / "public"
            source.mkdir()
            public.mkdir()
            # Fresh forecast package: identical asset stage for IFS, site-only and recovery.
            forecast = public / "forecast_grid.json"
            forecast.write_bytes(b'{"run_utc":"2026-12-25T06:00:00Z"}')
            references = " ".join(("MeteoFox_icon_v1_solid.svg", "meteofox-favicon-32.png",
                                   "meteofox-favicon-192.png", "meteofox_satelite.js"))
            for name in assets.REQUIRED:
                (source / name).write_text(references + " " * 120, encoding="utf-8")
            (source / "favicon.ico").write_bytes(b"favicon fixture")
            if include_seo:
                (source / "meteofox_rain_worker.js").write_bytes(b"rain worker fixture")
            seo = {name: (ROOT / name).read_bytes() for name in ("robots.txt", "sitemap.xml", "app/index.html")}
            if include_seo:
                for name, payload in seo.items():
                    (source / name).parent.mkdir(parents=True, exist_ok=True)
                    (source / name).write_bytes(payload)

            # Exercise the real SEO asset packing entry point without any weather
            # requests. The synthetic SEO fixture contains stub annual UI files,
            # not a full climate release; verify the annual handoff separately.
            with patch.object(assets, "ROOT", source), patch("sys.argv", ["validate_pages_assets.py", str(public)]), \
                 patch("subprocess.run"), patch.object(assets, "preserve_area_b_cards"), \
                 patch.object(assets, "preserve_forecasts"), patch.object(assets, "preserve_fronts"), \
                 patch.object(assets, "remote", return_value=None), \
                 patch("annual_assets.copy") as annual_copy:
                assets.main()
                annual_copy.assert_called_once_with(public, source)

            for name, payload in seo.items():
                with self.subTest(name=name):
                    if include_seo:
                        self.assertEqual((public / name).read_bytes(), payload)
                    else:
                        self.assertFalse((public / name).exists())
            self.assertEqual((public / "favicon.ico").read_bytes(), b"favicon fixture")
            if include_seo:
                self.assertEqual((public / "meteofox_rain_worker.js").read_bytes(), b"rain worker fixture")
            else:
                self.assertFalse((public / "meteofox_rain_worker.js").exists())
            self.assertEqual(forecast.read_bytes(), b'{"run_utc":"2026-12-25T06:00:00Z"}')

    def test_annual_guard_still_rejects_incomplete_climate_package(self):
        from annual_assets import copy
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / "source"
            public = Path(temporary) / "public"
            source.mkdir()
            public.mkdir()
            (source / "meteofox_annual.js").write_text("stub")
            with self.assertRaisesRegex(ValueError, "complete climate package"):
                copy(public, source)

    def test_existing_seo_files_are_preserved(self):
        self.package(include_seo=True)

    def test_missing_optional_seo_does_not_block_forecasts(self):
        self.package(include_seo=False)

    def test_all_pages_packagers_use_shared_asset_guard(self):
        for workflow in ("ecmwf", "site", "recover_pages"):
            jobs = yaml.safe_load((ROOT / f".github/workflows/meteofox_{workflow}.yml").read_text())["jobs"]
            self.assertTrue(any("scripts/validate_pages_assets.py public" in step.get("run", "")
                                for step in jobs["preparar"]["steps"]), workflow)
