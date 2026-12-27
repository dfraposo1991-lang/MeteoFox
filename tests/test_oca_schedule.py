import json,tempfile,unittest
from datetime import datetime,timedelta,timezone
from pathlib import Path
from scripts.oca.atualizar import recently_checked,write_manifest

class OCAScheduleTests(unittest.TestCase):
    def test_skip_recent_even_when_latest_frame_old(self):
        now=datetime(2026,12,27,1,17,tzinfo=timezone.utc)
        payload={'frames':[{'start':'2026-12-27T00:50:00+00:00','file':'20261227T005000Z.webp'}]}
        for minutes,expected in [(1,True),(8,True),(10,False),(-1,False)]:
            payload['checked_utc']=(now-timedelta(minutes=minutes)).isoformat()
            self.assertEqual(recently_checked(payload,now),expected)
        self.assertFalse(recently_checked({'frames':[],'checked_utc':now.isoformat()},now))
        self.assertFalse(recently_checked({'frames':payload['frames']},now))
        self.assertFalse(recently_checked({'frames':payload['frames'],'checked_utc':'invalid'},now))
    def test_manifest_keeps_the_same_frames_and_bounds(self):
        with tempfile.TemporaryDirectory() as td:
            out=Path(td)
            for t in ['20261227T005000Z','20261227T011000Z']:
                (out/(t+'.webp')).write_bytes(b'frame')
            write_manifest(out,25)
            baseline=json.loads((out/'manifest.json').read_text())
            now=datetime(2026,12,27,1,17,tzinfo=timezone.utc)
            write_manifest(out,25,now)
            payload=json.loads((out/'manifest.json').read_text())
            self.assertEqual(payload.pop('checked_utc'),now.isoformat())
            self.assertEqual(payload,baseline)
            self.assertEqual(len(payload['frames']),3)
            self.assertIsNone(payload['frames'][1]['file'])
if __name__=='__main__':unittest.main()
