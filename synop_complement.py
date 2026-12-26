"""Complement SYNOP precipitation with separately attributed IPMA hourly totals.

Match only explicitly audited station pairs; never infer or mix source intervals.
Station catalogue: WMO OSCAR/Surface territoryName=PRT and IPMA stations.json,
checked 2026-12-26. Unique matching IPMA identifier suffix, station name/site,
and locations <=1.5 km; exclude unmatched military stations and Cabo Carvoeiro.
IPMA values are preliminary hourly observations, not FM-12 SYNOP bulletins.
"""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import gzip
import io
import json
import math
from urllib.request import Request, urlopen

IPMA_URL = 'https://api.ipma.pt/open-data/observation/meteorology/stations/observations.json'
IPMA_STATIONS = {
    '08562': {'id': '1200562', 'name': 'Beja', 'lat': 38.024931, 'lon': -7.867275, 'wmo_lat': 38.025728, 'wmo_lon': -7.867319, 'distance_km': 0.089},
    '08506': {'id': '1200506', 'name': 'Horta (Obs. Principe Alberto)', 'lat': 38.540781, 'lon': -28.63225, 'wmo_lat': 38.529772, 'wmo_lon': -28.628635, 'distance_km': 1.264},
    '08512': {'id': '1200512', 'name': 'P. Delgada (Aeródromo)', 'lat': 37.74414, 'lon': -25.695305, 'wmo_lat': 37.74418, 'wmo_lon': -25.707954, 'distance_km': 1.112},
    '08524': {'id': '1200524', 'name': 'Porto Santo', 'lat': 33.074029, 'lon': -16.34868, 'wmo_lat': 33.071458, 'wmo_lon': -16.348483, 'distance_km': 0.286},
    '08535': {'id': '1200535', 'name': 'Lisboa (Geofísico)', 'lat': 38.719078, 'lon': -9.149722, 'wmo_lat': 38.719078, 'wmo_lon': -9.149722, 'distance_km': 0.0},
    '08533': {'id': '1200533', 'name': 'Sagres', 'lat': 37.012835, 'lon': -8.949089, 'wmo_lat': 37.012755, 'wmo_lon': -8.948913, 'distance_km': 0.018},
    '08551': {'id': '1200551', 'name': 'Viana Castelo, Chafé', 'lat': 41.648875, 'lon': -8.804606, 'wmo_lat': 41.64882, 'wmo_lon': -8.804745, 'distance_km': 0.013},
    '08545': {'id': '1200545', 'name': 'Porto, Pedras Rubras (Aeródromo)', 'lat': 41.233502, 'lon': -8.681332, 'wmo_lat': 41.232227, 'wmo_lon': -8.67913, 'distance_km': 0.232},
    '08521': {'id': '1200521', 'name': 'Santa Catarina (Aeródromo)', 'lat': 32.69688, 'lon': -16.77612, 'wmo_lat': 32.693167, 'wmo_lon': -16.776208, 'distance_km': 0.413},
    '08554': {'id': '1200554', 'name': 'Faro (Aeródromo)', 'lat': 37.016579, 'lon': -7.971953, 'wmo_lat': 37.013165, 'wmo_lon': -7.96717, 'distance_km': 0.57},
    '08558': {'id': '1200558', 'name': 'Évora (C.Coordenação)', 'lat': 38.533364, 'lon': -7.883381, 'wmo_lat': 38.536544, 'wmo_lon': -7.887972, 'distance_km': 0.533},
    '08560': {'id': '1200560', 'name': 'Viseu (C.Coordenação)', 'lat': 40.714922, 'lon': -7.895922, 'wmo_lat': 40.714817, 'wmo_lon': -7.895942, 'distance_km': 0.012},
    '08515': {'id': '1200515', 'name': 'Santa Maria (Aeródromo)', 'lat': 36.967175, 'lon': -25.1679, 'wmo_lat': 36.973194, 'wmo_lon': -25.172794, 'distance_km': 0.798},
    '08522': {'id': '1200522', 'name': 'Funchal', 'lat': 32.64786, 'lon': -16.888, 'wmo_lat': 32.647525, 'wmo_lon': -16.892483, 'distance_km': 0.421},
    '08541': {'id': '1200541', 'name': 'Sines', 'lat': 37.954504, 'lon': -8.838271, 'wmo_lat': 37.954523, 'wmo_lon': -8.838046, 'distance_km': 0.02},
    '08546': {'id': '1240546', 'name': 'Porto, Serra do Pilar', 'lat': 41.138519, 'lon': -8.6025, 'wmo_lat': 41.138425, 'wmo_lon': -8.602557, 'distance_km': 0.012},
    '08548': {'id': '1200548', 'name': 'Coimbra (Aeródromo)', 'lat': 40.150069, 'lon': -8.466692, 'wmo_lat': 40.157647, 'wmo_lon': -8.468511, 'distance_km': 0.857},
    '08567': {'id': '1200567', 'name': 'Vila Real', 'lat': 41.274186, 'lon': -7.7171, 'wmo_lat': 41.274198, 'wmo_lon': -7.717088, 'distance_km': 0.002},
    '08568': {'id': '1200568', 'name': 'Penhas Douradas', 'lat': 40.411367, 'lon': -7.558653, 'wmo_lat': 40.411367, 'wmo_lon': -7.558653, 'distance_km': 0.0},
    '08570': {'id': '1200570', 'name': 'Castelo Branco', 'lat': 39.833394, 'lon': -7.466789, 'wmo_lat': 39.839444, 'wmo_lon': -7.478694, 'distance_km': 1.219},
    '08571': {'id': '1200571', 'name': 'Portalegre', 'lat': 39.295469, 'lon': -7.419969, 'wmo_lat': 39.29419, 'wmo_lon': -7.421202, 'distance_km': 0.177},
    '08575': {'id': '1200575', 'name': 'Bragança', 'lat': 41.803889, 'lon': -6.742839, 'wmo_lat': 41.803787, 'wmo_lon': -6.742837, 'distance_km': 0.011},
}

HOURS = (6, 12, 24)
CACHE_HOURS = 75  # 48 h of selectable reference + 24 h accumulation and margin.
MAX_DECODED_BYTES = 2_000_000
MAX_WIRE_BYTES = 500_000


def fmt(t):
    return t.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def hour(t, now):
    """Only explicit UTC whole hours; IPMA's documented no-offset keys are UTC."""
    if not isinstance(t, str):
        return None
    try:
        x = datetime.fromisoformat(t.replace('Z', '+00:00'))
        x = x.replace(tzinfo=timezone.utc) if x.tzinfo is None else x.astimezone(timezone.utc)
        if x.minute or x.second or x.microsecond or x > now:
            return None
        return x
    except (ValueError, OverflowError):
        return None


def valid_mm(v):
    return type(v) in (float, int) and math.isfinite(v) and 0 <= v < 1000


def fetch_ipma():
    request = Request(IPMA_URL, headers={
        'User-Agent': 'MeteoFox/4.0 weather viewer (+IPMA attribution)',
        'Accept': 'application/json', 'Accept-Encoding': 'gzip',
    })
    with urlopen(request, timeout=22) as response:
        if response.status != 200:
            raise RuntimeError(f'IPMA HTTP {response.status}')
        wire = response.read(MAX_WIRE_BYTES + 1)
        if len(wire) > MAX_WIRE_BYTES:
            raise ValueError('IPMA response too large')
        encoding = response.headers.get('Content-Encoding', '').lower()
        if encoding == 'gzip':
            with gzip.GzipFile(fileobj=io.BytesIO(wire)) as gz:
                data = gz.read(MAX_DECODED_BYTES + 1)
        elif encoding in ('', 'identity'):
            data = wire
        else:
            raise ValueError('Unsupported IPMA encoding')
        if len(data) > MAX_DECODED_BYTES:
            raise ValueError('IPMA data too large')
    payload = json.loads(data)
    if not isinstance(payload, dict) or not payload:
        raise ValueError('Invalid IPMA observations')
    return payload


def ipma_cache(existing, payload, now):
    cutoff = now - timedelta(hours=CACHE_HOURS)
    old = existing.get('ipma_hourly') or {}
    cache = {code: {fmt(t): v for k, v in (old.get(code) or {}).items()
                    if (t := hour(k, now)) is not None and t >= cutoff and valid_mm(v)}
             for code in IPMA_STATIONS}
    if payload is None:
        return cache
    if not isinstance(payload, dict):
        raise ValueError('Invalid IPMA observations')
    for key, block in payload.items():
        t = hour(key, now)
        if t is None or t < cutoff or not isinstance(block, dict):
            continue
        stamp = fmt(t)
        for code, meta in IPMA_STATIONS.items():
            item = block.get(meta['id'])
            # Explicit null/-99 is missing. Do not retain a previous estimate
            # when the API corrects a given hour to NODATA.
            if meta['id'] not in block:
                continue
            v = item.get('precAcumulada') if isinstance(item, dict) else None
            if valid_mm(v):
                cache[code][stamp] = v
            else:
                cache[code].pop(stamp, None)
    return cache


def ipma_total(cache, code, end, hours):
    values = cache.get(code, {})
    vals = [values.get(fmt(end-timedelta(hours=i))) for i in range(hours)]
    if not all(valid_mm(v) for v in vals):
        return None
    meta = IPMA_STATIONS[code]
    return {
        'mm': float(sum(Decimal(str(v)) for v in vals)),
        'hours': hours, 'utc': fmt(end), 'trace': False, 'method': 'calculated',
        'components': hours, 'quality': 'COMPLETE', 'source': 'IPMA',
        'ipma_id': meta['id'], 'ipma_station': meta['name'],
        'lat': meta['lat'], 'lon': meta['lon'],
    }


def good(p, reference, hours):
    return isinstance(p, dict) and not p.get('suspect') and p.get('hours') == hours and p.get('utc') == reference and (
        p.get('trace') is True or (type(p.get('mm')) in (int,float) and math.isfinite(p['mm']) and p['mm']>=0))


def needs_ipma(incoming, now):
    by_code = {s['station']: s for s in incoming.get('stations', [])}
    ref = hour(incoming.get('reference_utc'), now)
    if ref is None or now-ref > timedelta(hours=4):
        return True
    stamp = fmt(ref)
    return any(not good(by_code.get(code, {}).get('history', {}).get(stamp, {}).get(str(h)), stamp, h)
               for code in IPMA_STATIONS for h in HOURS)


def merged_snapshot(existing, incoming, payload, stations, coords, now):
    """Select complete period from one source, at exactly the selected end time."""
    hourly = ipma_cache(existing, payload, now)
    old = {s['station']: s for s in existing.get('stations', [])}
    fresh = {s['station']: s for s in incoming.get('stations', [])}
    synref = hour(incoming.get('reference_utc'), now)
    oldref = hour(existing.get('reference_utc'), now)
    ipref = max((hour(k, now) for code, values in hourly.items() for k in values if ipma_total(hourly,code,hour(k,now),6)), default=None)
    # Keep traditional common 3-hour reference whenever SYNOP is current.
    # During a network outage allow the latest complete-hour IPMA reference,
    # including the previous 24 hours (rather than a truncated 24 h total).
    recent_syn = synref is not None and now-synref <= timedelta(hours=4)
    if ipref and recent_syn:
        ipref = ipref.replace(hour=ipref.hour//3*3)
    latest = max((x for x in (oldref, synref, ipref) if x is not None), default=None)
    if latest is None:
        return existing
    last = fmt(latest)
    standard = latest.replace(hour=latest.hour//3*3)
    refs = {last, *(fmt(standard-timedelta(hours=3*i)) for i in range(17))}
    # Preserve genuine older reports during an outage instead of replacing them
    # with a 48 h grid of empty times. Cap to 17 additional observed references.
    historical = sorted({t for s in old.values() for t, periods in s.get('history', {}).items()
                         if periods and hour(t, now) is not None and t not in refs}, reverse=True)
    refs.update(historical[:17])
    refs = sorted(refs, reverse=True)
    result_stations = []
    for code, name in stations.items():
        previous, current = old.get(code, {}), fresh.get(code, {})
        out = {k: v for k, v in current.items() if k not in ('history','periods','latest_utc')}
        out.update(station=code, name=name)
        if code in coords:
            out.update(lat=coords[code][0], lon=coords[code][1])
        synlast = max((t for t in (previous.get('synop_latest_utc') if 'synop_latest_utc' in previous else previous.get('latest_utc'),
                                   current.get('latest_utc')) if hour(t, now) is not None), default=None)
        iplatest = max(hourly.get(code, {}), default=None)
        out['synop_latest_utc'], out['ipma_latest_utc'] = synlast, iplatest
        out['latest_utc'] = max((t for t in (synlast, iplatest) if t), default=None)
        out['latest_source'] = 'IPMA' if iplatest and (not synlast or iplatest > synlast) else 'OGIMET SYNOP'
        out['reports'] = current.get('reports', previous.get('reports', 0))
        out['dry_reports'] = current.get('dry_reports', previous.get('dry_reports', 0))
        out['history'] = {}
        for ref in refs:
            end = hour(ref, now)
            prior = previous.get('history', {}).get(ref, {})
            new = current.get('history', {}).get(ref, {})
            selected = {}
            for h in HOURS:
                k = str(h)
                candidate = new.get(k)
                older = prior.get(k)
                # Updated report wins, even if suspect; preserve superseded data
                # only when no report for this time is present in the new feed.
                syn = candidate if candidate is not None else (older if older and older.get('source') != 'IPMA' else None)
                if good(syn, ref, h):
                    selected[k] = {**syn, 'source': 'OGIMET SYNOP'}
                else:
                    fallback = ipma_total(hourly, code, end, h) if code in IPMA_STATIONS else None
                    if fallback:
                        selected[k] = fallback
                    elif older and older.get('source') == 'IPMA' and end < now-timedelta(hours=CACHE_HOURS) and good(older, ref, h):
                        selected[k] = older
                    elif syn is not None and syn.get('suspect'):
                        selected[k] = {**syn, 'source': 'OGIMET SYNOP'}
            out['history'][ref] = selected
        out['periods'] = out['history'].get(last, {})
        result_stations.append(out)
    return {
        'source': 'OGIMET SYNOP + IPMA', 'decoder_version': 6,
        'checked_utc': fmt(now), 'reference_utc': last, 'references_utc': refs,
        'synop_reference_utc': incoming.get('reference_utc') or existing.get('synop_reference_utc') or (
            existing.get('reference_utc') if existing.get('source') == 'OGIMET getsynop' else None),
        'ipma_reference_utc': max((t for v in hourly.values() for t in v), default=None),
        'ipma_hourly': hourly, 'stations': result_stations,
    }
