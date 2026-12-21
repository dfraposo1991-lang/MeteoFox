from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest
from unittest.mock import Mock
from scripts.synoptic_fields import retrieve_surface

CYCLE = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)

class FakeCodec:
    def codes_grib_new_from_file(self, stream):
        line = stream.readline(); return json.loads(line) if line else None
    def codes_get(self, gid, key): return gid[key]
    def codes_write(self, gid, stream): stream.write(json.dumps(gid).encode()+b'\n')
    def codes_release(self, gid): pass


def message(name, step=12, hour=12):
    return dict(shortName=name, dataDate=20261221, dataTime=hour*100, endStep=step, startStep=0,
                units='m', iDirectionIncrementInDegrees=.25,jDirectionIncrementInDegrees=.25,
                typeOfLevel='heightAboveGround' if name in ('10u','10v','2t','2d') else 'meanSea' if name=='msl' else 'surface',
                level=10 if name.startswith('10') else 2)


def write(path, messages):
    path.write_bytes(b''.join(json.dumps(m).encode()+b'\n' for m in messages))


class NativeFieldsTests(unittest.TestCase):
    def test_tp_and_wind_reuse_only_request_missing(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp); cache=root/'run_20261221_12';cache.mkdir()
            write(cache/'step_012_025.grib2',[message(n) for n in ('tp','10u','10v')])
            client=Mock()
            client.retrieve.side_effect=lambda **kwargs: write(Path(kwargs['target']),[message(n) for n in kwargs['param']])
            retrieve_surface(client,CYCLE,12,['tp'],root/'tp.grib2',cache_root=root,codec=FakeCodec())
            client.retrieve.assert_not_called()
            retrieve_surface(client,CYCLE,12,['10u','10v','msl','sp','2t','2d'],root/'sfc.grib2',cache_root=root,codec=FakeCodec())
            self.assertEqual(set(client.retrieve.call_args.kwargs['param']),{'msl','sp','2t','2d'})
            self.assertEqual(len((root/'sfc.grib2').read_text().splitlines()),6)

    def test_wrong_cycle_not_reused_or_accepted_from_source(self):
        with TemporaryDirectory() as tmp:
            root=Path(tmp); cache=root/'run_20261221_12';cache.mkdir()
            write(cache/'step_012_025.grib2',[message('tp',hour=0)])
            client=Mock();client.retrieve.side_effect=lambda **kwargs: write(Path(kwargs['target']),[message('tp',hour=0)])
            with self.assertRaises(ValueError):
                retrieve_surface(client,CYCLE,12,['tp'],root/'tp.grib2',cache_root=root,codec=FakeCodec())
            self.assertFalse((root/'tp.grib2').exists())

    def test_real_eccodes_grib_messages(self):
        import eccodes as ec
        def write_gribs(path, names):
            with path.open('wb') as stream:
                for name in names:
                    gid = ec.codes_grib_new_from_samples('regular_ll_sfc_grib2')
                    try:
                        ec.codes_set(gid, 'shortName', name)
                        for k, v in [('dataDate', 20261221), ('dataTime', 1200), ('endStep', 12),
                                     ('iDirectionIncrementInDegrees', .25), ('jDirectionIncrementInDegrees', .25)]:
                            ec.codes_set(gid, k, v)
                        ec.codes_write(gid, stream)
                    finally:
                        ec.codes_release(gid)
        with TemporaryDirectory() as tmp:
            root = Path(tmp); cache = root/'run_20261221_12'; cache.mkdir()
            write_gribs(cache/'step_012_025.grib2', ['tp', '10u', '10v'])
            client = Mock()
            client.retrieve.side_effect = lambda **kwargs: write_gribs(Path(kwargs['target']), kwargs['param'])
            retrieve_surface(client, CYCLE, 12, ['tp'], root/'tp.grib2', cache_root=root)
            client.retrieve.assert_not_called()
            retrieve_surface(client, CYCLE, 12, ['10u','10v','msl','sp','2t','2d'], root/'sfc.grib2', cache_root=root)
            self.assertEqual(set(client.retrieve.call_args.kwargs['param']), {'msl','sp','2t','2d'})
            found = set()
            with (root/'sfc.grib2').open('rb') as stream:
                while (gid := ec.codes_grib_new_from_file(stream)) is not None:
                    try:
                        found.add(ec.codes_get(gid,'shortName'))
                    finally:
                        ec.codes_release(gid)
            self.assertEqual(found, {'10u','10v','msl','sp','2t','2d'})
