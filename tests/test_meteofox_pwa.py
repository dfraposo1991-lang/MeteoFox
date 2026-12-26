import json
from pathlib import Path
import tempfile
import unittest
from urllib.parse import urljoin
from xml.etree import ElementTree
from PIL import Image
from scripts.validate_pages_assets import copy_optional_assets, stamp_ui_revision

ROOT = Path(__file__).resolve().parents[1]
PWA_FILES = ('meteofox.webmanifest','meteofox-pwa-512.png','meteofox_pwa.js','app/web/index.html')

class PWATest(unittest.TestCase):
    def test_manifest(self):
        manifest=json.loads((ROOT/'meteofox.webmanifest').read_text())
        self.assertEqual(manifest['name'],'MeteoFox')
        self.assertEqual(manifest['display'],'standalone')
        self.assertFalse(manifest['prefer_related_applications'])
        self.assertEqual(urljoin('https://meteofox.pt/meteofox.webmanifest',manifest['id']),'https://meteofox.pt/')
        self.assertEqual(urljoin('https://meteofox.pt/meteofox.webmanifest',manifest['scope']),'https://meteofox.pt/')
        self.assertEqual(urljoin('https://meteofox.pt/meteofox.webmanifest',manifest['start_url']),'https://meteofox.pt/mapa.html')
        for icon in manifest['icons']:
            with Image.open(ROOT/icon['src']) as image:
                self.assertEqual(image.size,tuple(int(x) for x in icon['sizes'].split('x')))
                self.assertEqual(image.format,'PNG')
        self.assertEqual({i['sizes'] for i in manifest['icons']},{'192x192','512x512'})
        self.assertIn('192x192',(ROOT/'mapa.html').read_text())
        self.assertIn('href="./meteofox.webmanifest"',(ROOT/'index.html').read_text())
        self.assertIn('href="./meteofox.webmanifest"',(ROOT/'mapa.html').read_text())
        self.assertIn('href="../../meteofox.webmanifest"',(ROOT/'app/web/index.html').read_text())

    def test_pwa_packaged_by_shared_optional_assets(self):
        with tempfile.TemporaryDirectory() as folder:
            target=Path(folder)
            copy_optional_assets(target)
            for path in PWA_FILES:
                self.assertEqual((target/path).read_bytes(),(ROOT/path).read_bytes())
            self.assertEqual((target/'app/index.html').read_bytes(),(ROOT/'app/index.html').read_bytes())
            self.assertIn('https://meteofox.pt/app/web/',(target/'sitemap.xml').read_text())
            self.assertTrue((target/'robots.txt').is_file())
            ElementTree.parse(target/'sitemap.xml')

    def test_manifest_changes_ui_revision_not_forecast_marker(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            source=root/'source';source.mkdir()
            for name in ('index.html','mapa.html'):
                (source/name).write_text('__MF_UI_REVISION__')
            (source/'meteofox.webmanifest').write_text('v1')
            revisions=[]
            for number in range(3):
                if number == 2:
                    (source/'meteofox.webmanifest').write_text('v2')
                out=root/str(number);out.mkdir()
                for name in ('index.html','mapa.html'):
                    (out/name).write_text('__MF_UI_REVISION__')
                (out/'forecast_grid.json').write_text(str(number))
                revisions.append(stamp_ui_revision(out,source))
            self.assertEqual(revisions[0],revisions[1])
            self.assertNotEqual(revisions[1],revisions[2])

if __name__=='__main__': unittest.main()
