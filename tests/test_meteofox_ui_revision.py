import json
from pathlib import Path
import tempfile
import unittest
from scripts.validate_pages_assets import stamp_ui_revision

class UIRevisionTest(unittest.TestCase):
    def package(self, root, ui, data):
        root.mkdir()
        for f in ('index.html','mapa.html'):
            (root/f).write_text('<meta name="meteofox-ui-revision" content="__MF_UI_REVISION__">',encoding='utf-8')
        (root/'meteofox_language.js').write_text(ui,encoding='utf-8')
        (root/'forecast_grid.json').write_text(data,encoding='utf-8')
        revision=stamp_ui_revision(root)
        self.assertRegex(revision,r'^[a-f0-9]{64}$')
        self.assertEqual(json.loads((root/'meteofox_ui_version.json').read_text())['revision'],revision)
        self.assertIn(revision,(root/'index.html').read_text())
        self.assertIn(revision,(root/'mapa.html').read_text())
        self.assertEqual((root/'forecast_grid.json').read_text(),data)
        return revision

    def test_ui_not_forecast_data_changes_revision(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            old=self.package(root/'one','language-one','weather1')
            self.assertEqual(old,self.package(root/'two','language-one','weather2'))
            self.assertNotEqual(old,self.package(root/'three','language-two','weather2'))

    def test_optional_no_marker(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            for name in ('index.html','mapa.html'):
                (root/name).write_text('legacy')
            self.assertIsNone(stamp_ui_revision(root))
            self.assertFalse((root/'meteofox_ui_version.json').exists())

if __name__=='__main__':
    unittest.main()
