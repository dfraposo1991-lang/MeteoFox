import ast
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re

# Load only pure decoder functions, without starting the HTTP server.
tree = ast.parse(Path("server.py").read_text())
names = {"precip_groups", "accumulate"}
scope = {"re": re, "timedelta": timedelta}
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names], type_ignores=[]), "server.py", "exec"), scope)
decode = scope["precip_groups"]
accumulate = scope["accumulate"]

class SynopTests(unittest.TestCase):
    def test_section_one(self):
        self.assertEqual(decode("AAXX 24121 08540 11470 32905 60051=")[0]["mm"], 5)
    def test_section_three(self):
        self.assertEqual(decode("AAXX 24121 08540 21470 32905 333 60051=")[0]["hours"], 6)
    def test_trace(self):
        self.assertTrue(decode("AAXX 24121 08540 11470 32905 69901=")[0]["trace"])
    def test_contiguous(self):
        end = datetime(2026,11,24,12,tzinfo=timezone.utc)
        p = {"hours":1,"mm":2,"trace":False,"method":"reported"}
        records = [(end-timedelta(hours=i),p) for i in range(6)]
        self.assertEqual(accumulate(records)["6"]["mm"],12)
        self.assertNotIn("6",accumulate(records[:-1]))
    def test_direct_priority(self):
        end = datetime(2026,11,24,12,tzinfo=timezone.utc)
        p = {"hours":6,"mm":0,"trace":False,"method":"reported"}
        self.assertEqual(accumulate([(end,p)])["6"]["mm"],0)

    def test_real_faro_radiation(self):
        raw="AAXX 10141 08554 05/// /2104 10247 20161 30150 40155 57006 60002 333 10280 20201 55/// 63089 553// 63565 60005 70000 91005 90710 91105=="
        self.assertEqual([(p["hours"],p["mm"]) for p in decode(raw)],[(12,0),(1,0),(24,0)])
    def test_24h_trace(self):
        self.assertTrue(decode("AAXX 24121 08540 21470 32905 333 79999=")[0]["trace"])
        self.assertEqual(decode("AAXX 24121 08540 21470 32905 333 79998=")[0]["mm"],999.8)
    def test_inconsistent(self):
        end=datetime(2026,11,24,12,tzinfo=timezone.utc)
        result=accumulate([(end,{"hours":h,"mm":v,"trace":False}) for h,v in [(6,56),(12,0.4)]])
        self.assertTrue(result["6"]["suspect"])
        self.assertTrue(result["12"]["suspect"])

    def test_common_reference(self):
        end=datetime(2026,11,24,12,tzinfo=timezone.utc)
        p={"hours":6,"mm":2,"trace":False}
        self.assertEqual(accumulate([(end,p)],end)["6"]["mm"],2)
        self.assertEqual(accumulate([(end-timedelta(hours=3),p)],end),{})
    def test_reference_no_fallback(self):
        end=datetime(2026,11,24,12,tzinfo=timezone.utc)
        records=[(end,{"hours":6,"mm":0,"trace":False}),(end-timedelta(hours=1),{"hours":12,"mm":3,"trace":False})]
        self.assertNotIn("12",accumulate(records,end))

    def test_rounding_precision(self):
        end=datetime(2026,11,24,15,tzinfo=timezone.utc)
        raw="AAXX 24151 08535 11470 32905 60082 333 70075="
        result=accumulate([(end,p) for p in decode(raw)],end)
        self.assertEqual(result["12"]["mm"],8)
        self.assertEqual(result["24"]["mm"],7.5)
        self.assertEqual(result["12"]["quality"],"ROUNDING")
        self.assertEqual(result["24"]["quality"],"ROUNDING")
        self.assertEqual(result["12"]["provenance"][0]["group"],"60082")

    def test_precision_path(self):
        end=datetime(2026,11,24,15,tzinfo=timezone.utc)
        coarse={"hours":3,"mm":2,"trace":False,"group":"60027"}
        fine={"hours":1,"mm":0.6,"trace":False,"group":"69965"}
        records=[(end-timedelta(hours=i),fine) for i in range(6)]
        records.extend([(end,coarse),(end-timedelta(hours=3),coarse)])
        result=accumulate(records,end)["6"]
        self.assertEqual(result["mm"],3.6)
        self.assertEqual(len(result["provenance"]),6)

# These fixtures need no network. Run with the existing SYNOP workflow.
import synop_complement as complement

class SynopTwoSourcesTests(unittest.TestCase):
    NOW = datetime(2026, 12, 26, 20, 45, tzinfo=timezone.utc)
    END = datetime(2026, 12, 26, 19, tzinfo=timezone.utc)
    STATIONS = {'08512': 'Ponta Delgada', '08509': 'Lajes / BA4'}

    def payload(self, n=24, value=0.1):
        return {complement.fmt(self.END-timedelta(hours=i)): {
            '1200512': {'precAcumulada':value},
            '1200509': {'precAcumulada':999.0},
        } for i in range(n)}

    def snapshot(self, old=None, current=None, payload=None, now=None):
        return complement.merged_snapshot(old or {},current or {},payload,self.STATIONS,{},now or self.NOW)

    def test_ipma_complete_periods_no_fabricated_military(self):
        d=self.snapshot(payload=self.payload())
        self.assertEqual(d['reference_utc'],complement.fmt(self.END))
        a,b=d['stations'][:2]
        self.assertEqual(a['periods']['6']['mm'],0.6)
        self.assertEqual(a['periods']['12']['mm'],1.2)
        self.assertEqual(a['periods']['24']['mm'],2.4)
        self.assertEqual(a['periods']['24']['source'],'IPMA')
        self.assertEqual(a['periods']['24']['ipma_id'],'1200512')
        self.assertEqual(b['periods'],{})
        self.assertEqual(b['latest_utc'],None)

    def test_missing_and_zero_are_distinct(self):
        p=self.payload(value=0.0)
        p[complement.fmt(self.END-timedelta(hours=5))]['1200512']['precAcumulada']=-99
        d=self.snapshot(payload=p)
        # 19Z lacks a complete 6-hour period; first available complete 6h ref is earlier.
        self.assertNotEqual(d['reference_utc'],complement.fmt(self.END))
        cache=complement.ipma_cache({},p,self.NOW)
        self.assertIsNone(complement.ipma_total(cache,'08512',self.END,6))
        self.assertEqual(complement.ipma_total(cache,'08512',self.END-timedelta(hours=6),6)['mm'],0)

    def test_no_partial_or_mixed_source_totals(self):
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':0,'trace':False,'utc':ref,'method':'reported'}}}}]}
        d=self.snapshot(current=og,payload=self.payload())
        self.assertEqual(d['reference_utc'],complement.fmt(self.END))
        p=d['stations'][0]['history'][ref]
        self.assertEqual(p['6']['mm'],0)
        self.assertEqual(p['6']['source'],'OGIMET SYNOP')
        self.assertEqual(p['12']['source'],'IPMA')
        self.assertEqual(p['12']['mm'],1.2)
        self.assertNotIn('24',p) # 24 h ending 18Z not complete in 19Z live window

    def test_suspect_ogimet_replaced_only_with_valid_ipma(self):
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':99,'trace':False,'utc':ref,'suspect':True}}}}]}
        a=self.snapshot(current=og,payload=self.payload())['stations'][0]['history'][ref]['6']
        self.assertEqual(a['source'],'IPMA')
        self.assertEqual(a['mm'],0.6)
        b=self.snapshot(current=og)['stations'][0]['periods']['6']
        self.assertTrue(b['suspect'])

    def test_trace_synthesized_never(self):
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':None,'trace':True,'utc':ref}}}}]}
        d=self.snapshot(current=og,payload=self.payload())
        self.assertTrue(d['stations'][0]['history'][ref]['6']['trace'])
        self.assertEqual(d['stations'][0]['history'][ref]['6']['source'],'OGIMET SYNOP')

    def test_older_synop_reference_remains_selectable(self):
        ref='2026-12-22T18:00:00Z'
        old={'source':'OGIMET getsynop','reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':4,'trace':False,'utc':ref}}}}]}
        d=self.snapshot(old=old,payload=self.payload())
        self.assertIn(ref,d['references_utc'])
        self.assertEqual(d['stations'][0]['history'][ref]['6']['mm'],4)
        self.assertEqual(d['stations'][0]['history'][ref]['6']['source'],'OGIMET SYNOP')
        self.assertEqual(d['synop_reference_utc'],ref)

    def test_recovery_never_moves_reference_backward(self):
        fallback=self.snapshot(payload=self.payload())
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':4,'trace':False,'utc':ref}}}}]}
        recovered=self.snapshot(old=fallback,current=og)
        self.assertEqual(recovered['reference_utc'],fallback['reference_utc'])
        self.assertEqual(recovered['stations'][0]['history'][ref]['6']['source'],'OGIMET SYNOP')
        self.assertEqual(recovered['stations'][0]['history'][ref]['6']['mm'],4)

    def test_valid_cached_hour_removed_on_explicit_missing(self):
        d=self.snapshot(payload=self.payload())
        p={complement.fmt(self.END):{'1200512':None}}
        cached=complement.ipma_cache(d,p,self.NOW)
        self.assertNotIn(complement.fmt(self.END),cached['08512'])
        self.assertIsNone(complement.ipma_total(cached,'08512',self.END,6))

    def test_no_future_or_non_whole_hour(self):
        p=self.payload()
        p['2026-12-26T21:00:00Z']={'1200512':{'precAcumulada':800}}
        p['2026-12-26T19:30:00Z']={'1200512':{'precAcumulada':800}}
        d=self.snapshot(payload=p)
        self.assertEqual(d['reference_utc'],complement.fmt(self.END))
        self.assertEqual(d['stations'][0]['periods']['24']['mm'],2.4)

    def test_old_ipma_cache_bounded(self):
        d=self.snapshot(payload=self.payload())
        future=self.NOW+timedelta(days=4)
        self.assertEqual(complement.ipma_cache(d,None,future)['08512'],{})

    def test_collection_fallback_once_and_other_feeds_untouched(self):
        import recolher_observacoes as collector
        import tempfile
        from unittest.mock import patch
        from pathlib import Path
        import json
        with tempfile.TemporaryDirectory() as t, patch.object(collector,'DATA',Path(t)), \
             patch.object(collector.server,'synop_data',return_value={'stations':[]}) as primary, \
             patch.object(complement,'fetch_ipma',return_value=self.payload()) as fallback, \
             patch.object(collector,'datetime') as fixed_time:
            fixed_time.now.return_value=self.NOW
            self.assertEqual(collector.update_synop(),1)
            primary.assert_called_once_with()
            fallback.assert_called_once_with()
            data=json.loads((Path(t)/'synop.json').read_text())
            self.assertEqual(data['source'],'OGIMET SYNOP + IPMA')
            self.assertFalse((Path(t)/'aviation.json').exists())

    def test_gzip_ipma_wire_and_decoded_bound(self):
        import gzip, json, io
        from unittest.mock import patch
        class Response(io.BytesIO):
            status=200
            headers={'Content-Encoding':'gzip'}
        data=self.payload()
        with patch.object(complement,'urlopen',return_value=Response(gzip.compress(json.dumps(data).encode()))) as opened:
            self.assertEqual(complement.fetch_ipma(),data)
            self.assertEqual(opened.call_args.args[0].get_header('Accept-encoding'),'gzip')
        with patch.object(complement,'MAX_WIRE_BYTES',4),patch.object(complement,'urlopen',return_value=Response(b'sixbytes')):
            with self.assertRaises(ValueError):complement.fetch_ipma()
        with patch.object(complement,'MAX_DECODED_BYTES',16),patch.object(complement,'urlopen',return_value=Response(gzip.compress(b'x'*100))):
            with self.assertRaises(ValueError):complement.fetch_ipma()

    def test_both_feeds_always_consulted_even_when_ogimet_complete(self):
        import recolher_observacoes as collector
        import tempfile
        from unittest.mock import patch
        ref=complement.fmt(self.END.replace(hour=18))
        stations=[{'station':c,'latest_utc':ref,'history':{ref:{str(h):{'hours':h,'mm':0,'trace':False,'utc':ref} for h in complement.HOURS}}}
                  for c in complement.IPMA_STATIONS]
        with tempfile.TemporaryDirectory() as t, patch.object(collector,'DATA',Path(t)), \
             patch.object(collector.server,'synop_data',return_value={'reference_utc':ref,'stations':stations}) as ogimet, \
             patch.object(complement,'fetch_ipma',return_value=self.payload()) as ipma, \
             patch.object(collector,'datetime') as fixed_time:
            fixed_time.now.return_value=self.NOW
            self.assertEqual(collector.update_synop(),1)
            ogimet.assert_called_once_with()
            ipma.assert_called_once_with()

    def test_both_valid_observations_retained_without_source_priority(self):
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':2,'trace':False,'utc':ref,'method':'reported','lower_bound':True}}}}]}
        d=self.snapshot(current=og,payload=self.payload())
        p=d['stations'][0]['history'][ref]['6']
        self.assertEqual(p['source'],'IPMA')
        self.assertEqual(p['alternative']['source'],'OGIMET SYNOP')
        self.assertEqual(p['alternative']['mm'],2)
        older=self.snapshot(old=d,payload=self.payload())
        self.assertEqual(older['stations'][0]['history'][ref]['6']['alternative']['mm'],2)
        og['stations'][0]['history'][ref]['6'].pop('lower_bound')
        d=self.snapshot(current=og,payload=self.payload())
        p=d['stations'][0]['history'][ref]['6']
        self.assertEqual(p['source'],'OGIMET SYNOP')
        self.assertEqual(p['alternative']['source'],'IPMA')

    def test_ipma_unavailable_preserves_ogimet(self):
        ref=complement.fmt(self.END.replace(hour=18))
        og={'reference_utc':ref,'stations':[{'station':'08512','latest_utc':ref,
            'history':{ref:{'6':{'hours':6,'mm':4,'trace':False,'utc':ref,'method':'reported'}}}}]}
        self.assertEqual(self.snapshot(current=og)['stations'][0]['periods']['6']['mm'],4)

    def test_all_ipma_stations_and_distinct_codes(self):
        p=self.payload()
        for block in p.values():
            block['1210881']={'precAcumulada':0.2}
            block['1200501']={'precAcumulada':0.3}
        d=self.snapshot(payload=p)
        stations={s['station']:s for s in d['stations']}
        self.assertEqual(len([s for s in d['stations'] if s.get('ipma_id')]),227)
        self.assertEqual(len({s['ipma_id'] for s in d['stations'] if s.get('ipma_id')}),227)
        self.assertIsNone(stations['IPMA:1210881']['wmo'])
        self.assertEqual(stations['IPMA:1210881']['periods']['24']['mm'],4.8)
        self.assertEqual(stations['08501']['periods']['24']['mm'],7.2)
        self.assertNotIn('IPMA:1200501',stations)
        self.assertEqual(stations['08509']['periods'],{})

    def test_new_portuguese_ogimet_station_preserved(self):
        ref=complement.fmt(self.END)
        current={'reference_utc':ref,'stations':[{'station':'08578','name':'Cascais','latest_utc':ref,'lat':38.7256,'lon':-9.3553,
            'history':{ref:{'6':{'hours':6,'mm':4,'trace':False,'utc':ref,'method':'reported'}}}}]}
        d=self.snapshot(current=current)
        station=next(s for s in d['stations'] if s['station']=='08578')
        self.assertEqual(station['periods']['6']['mm'],4)
        self.assertEqual(station['wmo'],'08578')
        self.assertEqual(station['lat'],38.7256)


class SynopScheduleTests(unittest.TestCase):
    def test_exact_UTC_slots_and_midnight(self):
        import recolher_synop_agendado as scheduled
        for day,h,m,expected_day,expected_h in [
            (27,1,59,26,20),(27,2,0,27,2),(27,7,59,27,2),
            (27,8,0,27,8),(27,14,0,27,14),(27,20,0,27,20),(28,0,0,27,20)]:
            now=datetime(2026,12,day,h,m,tzinfo=timezone.utc)
            self.assertEqual(scheduled.slot(now),datetime(2026,12,expected_day,expected_h,tzinfo=timezone.utc))

    def test_native_external_serialize_and_deduplicate_without_new_data(self):
        import recolher_synop_agendado as scheduled
        from unittest.mock import patch
        import tempfile,json
        now=datetime(2026,12,27,14,0,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as td, patch.object(scheduled.collector,'DATA',Path(td)), \
             patch.object(scheduled.collector,'update_synop',return_value=0) as collect, \
             patch.object(scheduled.collector,'update_aviation') as aviation:
            weather=Path(td)/'synop.json'
            weather.write_text('{"reference_utc":"2026-12-27T12:00:00Z"}')
            old=weather.read_bytes()
            self.assertTrue(scheduled.run_scheduled(now))
            self.assertFalse(scheduled.run_scheduled(now+timedelta(minutes=30)))
            self.assertFalse(scheduled.run_scheduled(now+timedelta(hours=5,minutes=30)))
            collect.assert_called_once_with()
            self.assertEqual(weather.read_bytes(),old)
            marker=json.loads((Path(td)/scheduled.MARKER).read_text())
            self.assertFalse(marker['updated'])
            self.assertEqual(marker['slot_utc'],'2026-12-27T14:00:00Z')
            self.assertTrue(scheduled.run_scheduled(now+timedelta(hours=6)))
            self.assertEqual(collect.call_count,2)
            aviation.assert_not_called()

    def test_delayed_native_boundary_does_not_duplicate(self):
        import recolher_synop_agendado as scheduled
        from unittest.mock import patch
        import tempfile
        with tempfile.TemporaryDirectory() as td, patch.object(scheduled.collector,'DATA',Path(td)), \
             patch.object(scheduled.collector,'update_synop',return_value=1) as collect:
            before=datetime(2026,12,27,19,59,tzinfo=timezone.utc)
            self.assertTrue(scheduled.run_scheduled(before))
            self.assertFalse(scheduled.run_scheduled(before+timedelta(minutes=1)))
            collect.assert_called_once_with()
            self.assertTrue(scheduled.run_scheduled(before+timedelta(minutes=45)))
            self.assertEqual(collect.call_count,2)

    def test_bootstrap_snapshot_and_invalid_markers(self):
        import recolher_synop_agendado as scheduled
        from unittest.mock import patch
        import tempfile
        now=datetime(2026,12,27,20,15,tzinfo=timezone.utc)
        with tempfile.TemporaryDirectory() as td, patch.object(scheduled.collector,'DATA',Path(td)), \
             patch.object(scheduled.collector,'update_synop',return_value=1) as collect:
            previous=now-timedelta(minutes=14)
            scheduled.collector.save('synop.json',{'source':'OGIMET SYNOP + IPMA','stations':[{}],
               'checked_utc':scheduled.fmt(previous),'reference_utc':'2026-12-27T19:00:00Z'})
            self.assertFalse(scheduled.run_scheduled(now))
            collect.assert_not_called()
            self.assertTrue(scheduled.run_scheduled(now+timedelta(hours=6)))
            marker=Path(td)/scheduled.MARKER
            marker.write_text('corrupt')
            self.assertTrue(scheduled.run_scheduled(now+timedelta(hours=12)))
            self.assertEqual(collect.call_count,2)
            self.assertIsNone(scheduled.last_attempt({'version':1,'slot_utc':scheduled.fmt(scheduled.slot(now+timedelta(days=1))),
                  'attempted_utc':scheduled.fmt(now+timedelta(days=1)), 'updated':True},{},now))

    def test_dispatch_selection_isolated(self):
        workflow=Path('.github/workflows/meteofox_synop_world.yml').read_text()
        aviation,synop=workflow.split('  synop:\n')
        self.assertIn("inputs.collection == 'world' || inputs.collection == 'both'",aviation)
        self.assertNotIn("inputs.collection == 'synop_scheduled'",aviation)
        self.assertIn("inputs.collection == 'synop_scheduled'",synop)
        self.assertIn("github.event.schedule == '0 2,8,14,20 * * *'",synop)
        self.assertIn("ref: main",synop)
        self.assertIn("group: meteofox-synop-precipitation",synop)
