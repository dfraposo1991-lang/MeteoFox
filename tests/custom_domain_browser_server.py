"""Serve the same checkout at / and /MeteoFox/ for local browser tests.

No production deployment, DNS configuration or meteorological requests.
Run from the repository root; the Playwright fixture blocks external data.
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        if path.startswith('/MeteoFox/'):
            path = path[len('/MeteoFox'):]
        return super().translate_path(path)


if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 8765), Handler).serve_forever()
