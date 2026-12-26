import gzip, json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import recolher_aviacao_mundial as w

REF='2026-12-26T22:30:00Z'
def item(code, kind='METAR', issued=REF, lat='49.01', lon='2.55', raw=None, metar_type='METAR'):
    tt='observation_time' if kind=='METAR' else 'issue_time'
    return f'<{kind}><station_id>{code}</station_id><raw_text>{raw or kind+" "+code+" 262230Z 25008KT CAVOK"}</raw_text><{tt}>{issued}</{tt}><latitude>{lat}</latitude><longitude>{lon}</longitude><metar_type>{metar_type}</metar_type></{kind}>'

def xml(*items):return ('<response><data>'+''.join(items)+'</data></response>').encode()

class WorldTests(unittest.TestCase):
    def test_isolation_and_only_latest(self):
        m=xml(item('LPPT'),item('LPZZ'),item('LFPG',issued='2026-12-26T22:00:00Z'),item('LFPG'),item('EGLL',metar_type='SPECI'),item('LEVC'))
        t=xml(item('LPPT','TAF'),item('LPZZ','TAF'),item('LFPG','TAF'),item('EGLL','TAF'),item('LEVC','TAF'))
        result=w.build_snapshot(m,t,REF)
        self.assertEqual(set(result),{'checked_utc','source','metar','speci','taf','positions'})
        self.assertEqual(result['metar']['LFPG']['utc'],REF)
        self.assertIn('EGLL',result['speci'])
        self.assertEqual(result['positions']['LFPG'],[49.01,2.55])
        self.assertNotIn('LPPT',json.dumps(result))
        self.assertNotIn('LPZZ',json.dumps(result))
        self.assertEqual(len(result['metar']),2)

    def test_invalid_coordinates_and_date(self):
        m=xml(item('LFPG',lat='nan'),item('KJFK',issued='garbage'),item('EGLL',lat='200'),item('LEVC'))
        t=xml(item('LFPG','TAF',lat='NaN'),item('LEVC','TAF'))
        result=w.build_snapshot(m,t,REF)
        self.assertNotIn('LFPG',result['positions'])
        self.assertNotIn('EGLL',result['positions'])
        self.assertNotIn('KJFK',result['metar'])
        self.assertIn('LFPG',result['metar'])

    def test_rolling_file_only_and_two_requests(self):
        with tempfile.TemporaryDirectory() as td:
            out=Path(td)/'aviation_world.json.gz'
            out.write_bytes(gzip.compress(json.dumps({'metar':{'LPPT':{},'KJFK':{}},'history':{'KJFK':[]}}).encode()))
            with patch.object(w,'OUT',out),patch.object(w,'download',side_effect=[xml(item('LFPG'),item('LPPT'),item('LEVC')),xml(item('LFPG','TAF'),item('LEVC','TAF'))]) as get:
                w.main()
            self.assertEqual([x.args[0] for x in get.call_args_list],[w.URLS['metar'],w.URLS['taf']])
            data=json.loads(gzip.decompress(out.read_bytes()))
            self.assertNotIn('history',data)
            self.assertNotIn('KJFK',data['metar'])
            self.assertNotIn('LPPT',data['metar'])
            self.assertEqual({p.name for p in Path(td).iterdir()},{'aviation_world.json.gz','aviation_valencia.json'})

    def test_failure_retains_last_snapshot_without_writing(self):
        with tempfile.TemporaryDirectory() as td:
            out=Path(td)/'aviation_world.json.gz';previous=b'unchanged';out.write_bytes(previous)
            with patch.object(w,'OUT',out),patch.object(w,'download',side_effect=[xml(item('LPPT')),xml(item('LFPG','TAF'))]):
                with self.assertRaises(RuntimeError):w.main()
            self.assertEqual(out.read_bytes(),previous)

if __name__=='__main__':unittest.main()
