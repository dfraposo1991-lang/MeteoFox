#!/usr/bin/env python3
"""MeteoFox: extrair os boletins mundiais originais das caches NOAA.

Ficheiros gzip/XML completos recomendados pelo Aviation Weather Center.
Publicação compacta na branch main. Não altera a recolha nacional.
"""
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET
import gzip
import zlib
import argparse
import json
import re
import math

BASE='https://aviationweather.gov/data/cache/'
URLS={'metar':'metars.cache.xml.gz','taf':'tafs.cache.xml.gz'}
OUT=Path(__file__).resolve().parent/'data'/'aviation_world.json.gz'


def stamp():
    return datetime.now(timezone.utc).isoformat().replace('+00:00','Z')


def download(filename):
    request=Request(BASE+filename,headers={'User-Agent':'MeteoFox/4.0 (world aviation viewer; contact via GitHub MeteoFox)','Accept':'application/gzip,*/*'})
    with urlopen(request,timeout=65) as resp:
        binary=resp.read(30_000_000)
    if not binary.startswith(b'\x1f\x8b'):
        raise RuntimeError('NOAA não devolveu um ficheiro gzip válido: '+filename)
    data=gzip.decompress(binary)
    if len(data)>120_000_000:raise RuntimeError('Cache NOAA demasiado grande')
    return data


def val(element, tag):
    found=element.find(tag)
    return ''.join(found.itertext()).strip() if found is not None else ''


def international(code):
    # Portugal has an independent, authoritative Cloudflare feed. The NOAA
    # bulk archive inevitably includes LP reports, but never publish them here.
    return bool(re.fullmatch(r'[A-Z]{4}', code)) and not code.startswith('LP')


def position(el):
    try:
        lat,lon=float(val(el,'latitude')),float(val(el,'longitude'))
        if math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180:
            return [round(lat,4),round(lon,4)]
    except (ValueError,TypeError):
        pass
    return None


def parse_xml(raw, node):
    root=ET.fromstring(raw)
    output=[]
    for el in root.iter(node):
        code=val(el,'station_id').upper()
        report=val(el,'raw_text')
        utc=val(el,'observation_time') or val(el,'issue_time')
        if not international(code) or not report or not utc:continue
        try:
            issued=datetime.fromisoformat(utc.replace('Z','+00:00'))
            if issued.tzinfo is None:continue
            utc=issued.astimezone(timezone.utc).isoformat().replace('+00:00','Z')
        except ValueError:
            continue
        kind='speci' if node=='METAR' and (val(el,'metar_type').upper()=='SPECI' or re.match(r'^\s*SPECI\b',report,re.I)) else node.lower()
        output.append((code,{'raw':report,'utc':utc},position(el),kind))
    return output


def build_snapshot(metar_xml, taf_xml, checked_utc):
    # Exactly one current snapshot; never append records or retain arbitrary
    # old stations. A failed/incomplete download preserves the previous file.
    result={'checked_utc':checked_utc,'source':'NOAA Aviation Weather Center (worldwide cache)',
            'metar':{},'speci':{},'taf':{},'positions':{}}
    all_metars=parse_xml(metar_xml,'METAR')
    pos_time={}
    def set_position(code,item,coords):
        if coords is not None and (code not in pos_time or item['utc']>=pos_time[code]):
            result['positions'][code]=coords
            pos_time[code]=item['utc']
    for code,item,coords,kind in all_metars:
        set_position(code,item,coords)
        old=result[kind].get(code)
        if old is None or item['utc']>=old['utc']:
            result[kind][code]=item
    for code,item,coords,_ in parse_xml(taf_xml,'TAF'):
        set_position(code,item,coords)
        old=result['taf'].get(code)
        if old is None or item['utc']>=old['utc']:
            result['taf'][code]=item
    if not result['metar'] or not result['taf']:
        raise RuntimeError('Dados NOAA incompletos: preservar ficheiro anterior')
    return result


def recently_published(path, now):
    """Coalesce native and external triggers; inspect the latest rolling file.

    UTC collection windows start at :05/:15/etc. Also require at least
    nine minutes between successful snapshots spanning a window boundary.
    A missing, corrupt or future-dated file must never suppress collection.
    """
    try:
        with gzip.open(path, 'rt', encoding='utf-8') as f:
            data=json.load(f)
        checked=datetime.fromisoformat(data['checked_utc'].replace('Z','+00:00'))
        if checked.tzinfo is None or not data.get('metar') or not data.get('taf'):
            return False
        if any(not international(code) for kind in ('metar','speci','taf','positions') for code in data[kind]):
            return False
        if set(data)!={'checked_utc','source','metar','speci','taf','positions'}:
            return False
        delta=(now-checked).total_seconds()
        slot=lambda value: int((value.timestamp()-300)//600)
        return 0 <= delta and (delta < 540 or slot(checked)==slot(now))
    except (OSError, EOFError, zlib.error, ValueError, TypeError, KeyError, AttributeError):
        return False


def main(skip_if_fresh=False):
    if skip_if_fresh and recently_published(OUT, datetime.now(timezone.utc)):
        print('Recolha mundial recente: evitar consultas duplicadas à NOAA.')
        return
    result=build_snapshot(download(URLS['metar']),download(URLS['taf']),stamp())
    OUT.parent.mkdir(exist_ok=True)
    blob=json.dumps(result,ensure_ascii=False,separators=(',',':')).encode('utf-8')
    temp=OUT.with_suffix('.tmp')
    temp.write_bytes(gzip.compress(blob,compresslevel=9,mtime=0))
    temp.replace(OUT)
    # Dados dedicados à LEVC no mapa interativo: pequeno JSON, sem descarregar
    # o arquivo mundial completo em cada visita ao mapa.
    levc={'checked_utc':result['checked_utc'],'source':result['source'],'metar':{},'speci':{},'taf':{}}
    for kind in ('metar','speci','taf'):
        if 'LEVC' in result[kind]:
            levc[kind]['LEVC']=result[kind]['LEVC']
    target=OUT.parent/'aviation_valencia.json'
    target.write_text(json.dumps(levc,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Valência LEVC:',{k:bool(levc[k].get('LEVC')) for k in ('metar','speci','taf')})
    print('Mundo:',{k:len(result[k]) for k in ('metar','speci','taf')},'tamanho gzip:',OUT.stat().st_size)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--skip-if-fresh',action='store_true')
    main(skip_if_fresh=parser.parse_args().skip_if_fresh)
