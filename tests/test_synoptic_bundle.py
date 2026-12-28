import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import unittest
from unittest.mock import patch
import yaml

from scripts import synoptic_bundle as syn
from scripts import validate_pages_assets as assets
from meteofox_domains import AREA_A

ROOT = Path(__file__).resolve().parents[1]
RUN = '2026-12-21T12:00:00Z'


def bundle(cycle):
    start = syn.time(cycle)
    files = {'index.json': dict(schema=1, area='A', bounds=list(AREA_A), resolution='0p25',
                                pattern=syn.PATTERN, cycle_utc=cycle, steps=syn.STEPS)}
    for step in syn.STEPS:
        files[syn.PATTERN.format(step=step)] = dict(type='FeatureCollection', features=[{'type': 'Feature'}],
            properties=dict(version=8, area='A', bounds=list(AREA_A), cycle_utc=cycle, step_hours=step,
                            valid_utc=(start+timedelta(hours=step)).isoformat()))
    return files


class SynopticTests(unittest.TestCase):
    def test_existing_real_charts(self):
        cycle, files = syn.validate(syn.read_folder(ROOT / 'data/fronts'),allow_legacy=True)
        self.assertIn(cycle.hour, (0, 12))
        self.assertEqual(len(files), 9)

    def test_only_00_and_12_and_exact_validities(self):
        for hour in (0, 6, 12, 18):
            files = bundle(f'2026-12-21T{hour:02d}:00:00Z')
            if hour in (0, 12):
                self.assertEqual(len(syn.validate(files.get)[1]), 9)
            else:
                with self.assertRaises(ValueError):
                    syn.validate(files.get)
        files = bundle(RUN)
        files['natl_t024.geojson']['properties']['valid_utc'] = RUN
        with self.assertRaises(ValueError):
            syn.validate(files.get)

    def test_restore_same_cycle_no_external_reads_if_cached(self):
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            self.assertTrue(syn.restore(folder, RUN, bundle(RUN).get))
            self.assertTrue(syn.restore(folder, RUN, lambda _: self.fail('unexpected network fetch')))
            self.assertFalse(syn.restore(folder, '2026-12-22T00:00:00Z', bundle(RUN).get))

    def test_preserve_complete_previous_for_06_18_and_incomplete_new(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            old = bundle('2026-12-21T00:00:00Z')
            fresh = bundle(RUN)
            del fresh['natl_t084.geojson']
            syn.install(root/'data/fronts', fresh)
            with patch.object(assets, 'remote', side_effect=lambda name: old.get(name.rsplit('/',1)[1])):
                assets.preserve_fronts(root)
            self.assertEqual(syn.validate(syn.read_folder(root/'data/fronts'))[0], syn.time(old['index.json']['cycle_utc']))

    def test_real_workflow_packaging_same_directory_all_four_cycles(self):
        workflow = yaml.safe_load((ROOT/'.github/workflows/meteofox_ecmwf.yml').read_text())
        step = next(s for s in workflow['jobs']['gerar']['steps'] if s.get('name') == 'Guardar grelhas e cartas Área B como artefacto')
        code = step['run'].split("<<'PY'\n",1)[1].split('\nPY\n',1)[0]
        for hour in (0, 6, 12, 18):
            run = f'2026-12-21T{hour:02d}:00:00Z'
            with TemporaryDirectory() as tmp:
                original = Path.cwd()
                try:
                    os.chdir(tmp)
                    Path('dados_meteofox_48h').mkdir()
                    Path('dados_meteofox_48h/ultimo_run.json').write_text(json.dumps({'run': run}))
                    folder = Path(f'MeteoFox_48h_20261221_{hour:02d}UTC'); folder.mkdir()
                    for name in ('forecast_grid.json','ecmwf_quality.json','optional_quality.json', 'forecast_A_rain.json', 'forecast_A_gust.json', 'forecast_B_rain_009.json'):
                        (folder/name).write_text('{}')
                    target = Path('mapas_ecmwf/fronts')
                    if hour in (0, 12):
                        syn.install(target, bundle(run))
                    exec(compile(code, '<workflow packaging>', 'exec'), {})
                    self.assertTrue(Path('mapas_ecmwf/forecast_B_rain_009.json').exists())
                    self.assertEqual(Path('mapas_ecmwf/cycle.txt').read_text().strip(), run)
                    self.assertEqual(target.exists(), hour in (0,12))
                    if target.exists():
                        syn.validate(syn.read_folder(target), run)
                finally:
                    os.chdir(original)

    def test_incomplete_synoptic_does_not_stop_packaging(self):
        workflow = yaml.safe_load((ROOT/'.github/workflows/meteofox_ecmwf.yml').read_text())
        step = next(s for s in workflow['jobs']['gerar']['steps'] if s.get('name') == 'Guardar grelhas e cartas Área B como artefacto')
        code = step['run'].split("<<'PY'\n",1)[1].split('\nPY\n',1)[0]
        with TemporaryDirectory() as tmp:
            original = Path.cwd()
            try:
                os.chdir(tmp)
                Path('dados_meteofox_48h').mkdir()
                Path('dados_meteofox_48h/ultimo_run.json').write_text(json.dumps({'run': RUN}))
                folder=Path('MeteoFox_48h_20261221_12UTC');folder.mkdir()
                for name in ('forecast_grid.json','ecmwf_quality.json','optional_quality.json','forecast_A_rain.json','forecast_A_gust.json','forecast_B_gust_009.json'):
                    (folder/name).write_text('{}')
                syn.install(Path('mapas_ecmwf/fronts'), bundle(RUN))
                Path('mapas_ecmwf/fronts/natl_t084.geojson').unlink()
                exec(compile(code, '<workflow packaging>', 'exec'), {})
                self.assertTrue(Path('mapas_ecmwf/forecast_B_gust_009.json').exists())
                self.assertFalse(Path('mapas_ecmwf/fronts').exists())
            finally:
                os.chdir(original)
