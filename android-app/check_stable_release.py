"""Fail closed before exporting a new owner-signing artifact, never publish."""
import json
import os
import re
import urllib.request

API = 'https://api.github.com/repos/dfraposo1991-lang/MeteoFox/releases/tags/android-stable'
ASSET = re.compile(r'^MeteoFox-((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))-c([1-9][0-9]*)\.apk$')
PREFIX = 'https://github.com/dfraposo1991-lang/MeteoFox/releases/download/android-stable/'


def validate(release, name, code):
    if release.get('tag_name') != 'android-stable' or release.get('draft') is not False or release.get('prerelease') is not False:
        raise ValueError('Release estável inválida')
    candidate = ASSET.fullmatch(f'MeteoFox-{name}-c{code}.apk')
    if candidate is None or int(code) > 2147483647:
        raise ValueError('Versão/código inválidos')
    published = []
    for asset in release.get('assets', []):
        match = ASSET.fullmatch(asset.get('name', ''))
        if match and asset.get('state') == 'uploaded' and asset.get('browser_download_url') == PREFIX + asset['name']:
            published.append((int(match[2]), tuple(map(int, match[1].split('.')))))
    if not published or len({c for c, _ in published}) != len(published):
        raise ValueError('Release estável sem APK válido ou com códigos ambíguos')
    if int(code) <= max(c for c, _ in published) or tuple(map(int, name.split('.'))) <= max(v for _, v in published):
        raise ValueError('O candidato deve ter versão e código superiores aos APK publicados')


if __name__ == '__main__':
    if os.environ.get('SELECTED_REF') != 'refs/heads/main':
        raise SystemExit('Só se prepara uma entrega manual a partir de main.')
    request = urllib.request.Request(API, headers={'Accept': 'application/vnd.github+json', 'User-Agent': 'MeteoFox-Android-QA'})
    with urllib.request.urlopen(request, timeout=15) as result:
        if result.geturl() != API:
            raise ValueError('Origem inesperada da release estável')
        raw = result.read(65537)
    if len(raw) > 65536:
        raise ValueError('Metadata demasiado extensa')
    validate(json.loads(raw), os.environ['METEOFOX_VERSION_NAME'], os.environ['METEOFOX_VERSION_CODE'])
    print('PASS: nova identidade validada para assinatura local; sem publicação')
