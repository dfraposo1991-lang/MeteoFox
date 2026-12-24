"""Exercise published-data readers across a simulated HTTPS Pages cutover.

Only loopback TLS servers and immutable local fixtures are used. No providers,
GitHub Actions, production publication, DNS or GRIB downloads are invoked.
"""
from contextlib import ExitStack
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPSHandler, ProxyHandler
import hashlib
import io
import json
import ssl
import re
import textwrap
import subprocess
import unittest
import urllib.request
from unittest.mock import patch

from PIL import Image
from scripts import check_published_assets as static
from scripts import ecmwf_watchdog as watchdog
from scripts import ifs_publish_guard as guard
from scripts import meteofox_quality as quality
from scripts import publish_vis_europe as vis
from scripts import validate_pages_assets as assets
import verificar_ecmwf_48h as selector

ROOT = Path(__file__).resolve().parents[1]
RUN = '2026-12-24T06:00:00Z'
RUN_DATETIME = datetime.fromisoformat(RUN.replace('Z', '+00:00'))
STEPS = list(range(9, 55, 3))


class PagesCutover(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        folder = Path(cls.tmp.name)
        cert, key = folder/'cert.pem', folder/'key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
                        '-keyout', str(key), '-out', str(cert), '-days', '1',
                        '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.cafile = cert
        cls.server_context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        cls.server_context.load_cert_chain(cert, key)
        cls.client_context = ssl.create_default_context(cafile=str(cert))
        cls.redirect_code = 301
        cls.requested = []
        cls.errors = {}
        report = {name:dict(status='new', cycle_utc=RUN, missing_frames=0,
                            region_b_cycle_utc=RUN if name in ('rain','gust','ceiling','cloud_rgb','temperature') else None)
                  for name in guard.PRODUCTS}
        cls.payloads = {'meteofox_ecmwf_manifest.json':dict(schema=1, cycle_utc=RUN),
                        'forecast_products_status.json':report,
                        'produtos_area_b/manifest.json':dict(schema=2, cycle_utc=RUN, area='B',
                            resolution=.1, directory='2026122406', complete_products=True, steps=STEPS)}
        for product in ('rain','gust','cloud_rgb'):
            name = f'forecast_B_{product}_009.json'
            cls.payloads[f'forecast_B_{product}_index.json'] = dict(run_utc=RUN, frames=[dict(step=9,file=name)])
            cls.payloads[name] = dict(run_utc=RUN,frame=dict(step=9,x=[-9.2,-9.1],y=[38.7,38.8],rain=[[1,2],[3,4]]))
        # A tiny compressed synthetic image with the actual expected VIS dimensions.
        png=io.BytesIO(); Image.new('RGBA',(1200,962),(10,20,30,255)).save(png,format='PNG'); cls.image=png.getvalue()
        cls.payloads['data/satellite_vis_europe/manifest.json'] = dict(projection='EPSG:3857',
            directory='202612240600-v2',run_utc=RUN,frames=[dict(step=9,valid_utc='2026-12-24T15:00:00Z',
            file='VIS_009.png',sha256=hashlib.sha256(cls.image).hexdigest())])

        class Quiet(BaseHTTPRequestHandler):
            def log_message(self, *_): pass
            def send(self,status,data=b'',content_type='application/json'):
                self.send_response(status);self.send_header('Content-Type',content_type)
                self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
        class Origin(Quiet):
            def do_GET(self):
                url=urlsplit(self.path); name=url.path.lstrip('/')
                cls.requested.append(('new',name,url.query))
                if name in cls.errors:
                    return self.send(*cls.errors[name])
                if name in cls.payloads:
                    return self.send(200,json.dumps(cls.payloads[name]).encode())
                if name=='data/satellite_vis_europe/202612240600-v2/VIS_009.png':
                    return self.send(200,cls.image,'image/png')
                if name in static.FILES or name=='produtos_experimentais/previsao_ecmwf.json':
                    return self.send(200,(ROOT/name).read_bytes(),'application/octet-stream')
                return self.send(404)
        class Legacy(Quiet):
            def do_GET(self):
                url=urlsplit(self.path)
                if not url.path.startswith('/MeteoFox/'):
                    return self.send(404)
                name=url.path.removeprefix('/MeteoFox/')
                cls.requested.append(('old',name,url.query))
                location=cls.new+name+('?' + url.query if url.query else '')
                self.send_response(cls.redirect_code);self.send_header('Location',location)
                self.send_header('Content-Length','0');self.end_headers()
        def serve(handler):
            server=ThreadingHTTPServer(('127.0.0.1',0),handler)
            server.socket=cls.server_context.wrap_socket(server.socket,server_side=True)
            thread=Thread(target=server.serve_forever,daemon=True);thread.start()
            cls.addClassCleanup(thread.join);cls.addClassCleanup(server.server_close);cls.addClassCleanup(server.shutdown)
            return f'https://127.0.0.1:{server.server_port}/'
        cls.new=serve(Origin);cls.old=serve(Legacy)+'MeteoFox/'

    def setUp(self):
        self.stack=ExitStack();self.addCleanup(self.stack.close)
        opener=build_opener(ProxyHandler({}),HTTPSHandler(context=self.client_context))
        self.stack.enter_context(patch.object(urllib.request,'_opener',opener))
        for module,attr in [(watchdog,'PAGES'),(guard,'BASE'),(assets,'base'),(static,'BASE')]:
            self.stack.enter_context(patch.object(module,attr,self.old))
        self.errors.clear();self.requested.clear()

    def test_select_guard_readers_and_static_on_all_redirects(self):
        candidate=dict(main=RUN_DATETIME.isoformat(),archive=RUN_DATETIME.isoformat(),products=self.payloads['forecast_products_status.json'])
        for code in (301,302,307,308):
            with self.subTest(code=code):
                self.__class__.redirect_code=code;self.requested.clear()
                self.assertEqual(selector.published_reference(),(RUN_DATETIME,RUN_DATETIME))
                guard.verify(candidate)
                self.assertEqual(assets.remote('meteofox_ecmwf_manifest.json')['cycle_utc'],RUN)
                self.assertEqual(quality.fetch_json(self.old+'produtos_area_b/manifest.json')['steps'],STEPS)
                self.assertIsNone(assets.remote('chuva_009.png'))
                for name in static.FILES:self.assertGreater(static.check(name),100)
                # Preserve all paths and nonempty cache-busting query strings, not just root HTML.
                self.assertEqual([x[1:] for x in self.requested if x[0]=='old'],[x[1:] for x in self.requested if x[0]=='new'])

    def test_requests_consumer_reuses_published_ifs(self):
        # Importing the series module initializes a local output directory only.
        from scripts import test_model_multifield_series as series
        with patch.object(series,'PUBLISHED_BASE',self.old),patch.object(series.session,'verify',str(self.cafile)),patch.object(series.session,'trust_env',False):
            for code in (301,302,307,308):
                self.__class__.redirect_code=code
                cycle,products,errors=series.load_published_ifs()
                self.assertEqual(cycle,RUN_DATETIME);self.assertEqual(errors,{})
                self.assertEqual(series.load_ifs_frame(products,'rain',9,{})['rain'],[[1,2],[3,4]])

    def test_vis_carry_forward_redirect(self):
        real_validate=vis.validate
        with TemporaryDirectory() as output,patch.object(vis,'STEPS',[9]),patch.object(vis,'validate',side_effect=lambda m,p:real_validate(m,p,steps=[9])):
            self.__class__.redirect_code=302
            saved=vis.previous(Path(output),endpoint=self.old+'data/satellite_vis_europe/')
            self.assertEqual(saved['run_utc'],RUN)
            self.assertEqual((Path(output)/saved['directory']/'VIS_009.png').read_bytes(),self.image)

    def test_inline_site_and_labs_workflows_read_via_redirect(self):
        def code_from_workflow(name):
            source=(ROOT/'.github/workflows'/name).read_text()
            match=re.search(r"python3 - <<'PY'\n(.*?)\n          PY",source,re.S)
            self.assertIsNotNone(match,name)
            code=textwrap.dedent(match.group(1))
            return code.replace('https://dfraposo1991-lang.github.io/MeteoFox/',self.old)
        # Execute the existing read-only QA script and only the site packager's
        # old-publication read/copy tail, never the outer workflow/deploy.
        frame=dict(step=9,resolution=.25,valid_utc='2026-12-24T15:00:00Z',
                   x=[-9.25,-9],y=[38.5,38.75],rain=[[1,2],[3,4]],gust=[[10,20],[30,40]],u=[[1,2],[3,4]],v=[[1,2],[3,4]])
        additional={'forecast_grid.json':dict(run_utc=RUN,frames=[frame]),
                    'produtos_area_b/2026122406/forecast_B_rain_009.json':dict(frame=frame,padding='x'*1200),
                    'produtos_area_b/2026122406/forecast_B_gust_054.json':dict(frame={**frame,'step':54,'valid_utc':'2026-12-26T12:00:00Z'},padding='x'*1200)}
        for product in ('snow','cloud_rgb','temperature','ceiling','cloud_profile'):
            name=f'forecast_A_{product}_009.json'
            additional[f'forecast_A_{product}_index.json']=dict(run_utc=RUN,frames=[dict(step=9,file=name)])
            additional[name]=dict(run_utc=RUN,frame=frame)
        with patch.dict(self.payloads,additional), TemporaryDirectory() as output:
            self.__class__.redirect_code=302
            public=Path(output); code=code_from_workflow('meteofox_site.yml')
            start=code.index('base = ')
            exec(compile(code[start:],'site-reuse-tail','exec'),{'public':public,'Request':urllib.request.Request,'urlopen':urllib.request.urlopen})
            self.assertEqual(json.loads((public/'meteofox_ecmwf_manifest.json').read_text())['cycle_utc'],RUN)
            self.assertEqual(json.loads((public/'forecast_A_rain_009.json').read_text())['frame']['rain'],frame['rain'])
            self.assertEqual(json.loads((public/'forecast_B_rain_009.json').read_text())['run_utc'],RUN)
            for product in ('snow','cloud_rgb','temperature','ceiling','cloud_profile'):
                self.assertEqual(len(json.loads((public/f'forecast_A_{product}_index.json').read_text())['frames']),1)
            exec(compile(code_from_workflow('meteofox_labs_live.yml'),'labs-live-readonly','exec'),{})

    def test_missing_bad_and_regressed_manifest_fail_closed(self):
        self.__class__.redirect_code=302
        candidate=dict(main=RUN,archive=RUN,products=self.payloads['forecast_products_status.json'])
        self.errors['meteofox_ecmwf_manifest.json']=(404,b'{}')
        with self.assertRaises(ValueError):selector.published_reference()
        with patch.object(guard.time,'sleep'):
            with self.assertRaises(HTTPError):guard.verify(candidate)
        self.errors['meteofox_ecmwf_manifest.json']=(200,b'<html>not a manifest</html>','text/html')
        with self.assertRaises(ValueError):assets.remote('meteofox_ecmwf_manifest.json')
        self.errors.clear()
        old=dict(candidate,main='2026-12-24T00:00:00Z')
        with self.assertRaises(ValueError):guard.verify(old)

if __name__=='__main__':unittest.main()
