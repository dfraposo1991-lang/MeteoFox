"""Validate complete, independent 00Z/12Z synoptic bundles. No model retrieval."""
from datetime import datetime, timedelta
import json
from pathlib import Path
import sys

from meteofox_domains import AREA_A, LEGACY_AREA_A, PREVIOUS_AREA_A

STEPS = list(range(0, 85, 12))
PATTERN = 'natl_t{step:03d}.geojson'


def time(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00'))


def validate(reader, expected_cycle=None, *, allow_legacy=False):
    index = reader('index.json')
    cycle = time(index['cycle_utc'])
    if (cycle.utcoffset() != timedelta(0) or cycle.hour not in (0, 12)
            or cycle.minute or cycle.second or cycle.microsecond
            or (expected_cycle is not None and cycle != time(expected_cycle))
            or index.get('schema') != 1 or index.get('area') != 'A'
            or index.get('bounds') not in ([list(AREA_A),list(PREVIOUS_AREA_A),list(LEGACY_AREA_A)] if allow_legacy else [list(AREA_A)]) or index.get('resolution') != '0p25'
            or index.get('steps') != STEPS or index.get('pattern') != PATTERN):
        raise ValueError('Manifesto sinótico inválido')
    files = {'index.json': index}
    for step in STEPS:
        name = PATTERN.format(step=step)
        chart = reader(name)
        meta = chart['properties']
        if (chart.get('type') != 'FeatureCollection' or not chart.get('features')
                or meta.get('version') != 8 or meta.get('area') != 'A'
                or meta.get('bounds') != index['bounds'] or time(meta['cycle_utc']) != cycle
                or meta.get('step_hours') != step or time(meta['valid_utc']) != cycle + timedelta(hours=step)):
            raise ValueError(f'Carta sinótica inválida: {name}')
        # Reject malformed non-finite JSON before anything is installed.
        json.dumps(chart, allow_nan=False)
        files[name] = chart
    json.dumps(index, allow_nan=False)
    return cycle, files


def read_folder(folder):
    return lambda name: json.loads((folder / name).read_text(encoding='utf-8'))


def install(folder, files):
    folder.mkdir(parents=True, exist_ok=True)
    # Manifesto só depois de todas as oito cartas terem sido escritas.
    for name in [n for n in files if n != 'index.json'] + ['index.json']:
        tmp = folder / (name + '.tmp')
        tmp.write_text(json.dumps(files[name], separators=(',', ':'), allow_nan=False), encoding='utf-8')
        tmp.replace(folder / name)


def restore(folder, expected_cycle, remote_reader):
    try:
        validate(read_folder(folder), expected_cycle)
        return True
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        pass
    try:
        _, files = validate(remote_reader, expected_cycle)
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False
    install(folder, files)
    return True


if __name__ == '__main__':
    from scripts.validate_pages_assets import remote
    mode, folder, cycle = sys.argv[1:]
    folder = Path(folder)
    if mode == 'restore':
        sys.exit(0 if restore(folder, cycle, lambda name: remote('data/fronts/' + name)) else 1)
    if mode != 'validate':
        raise ValueError(mode)
    validate(read_folder(folder), cycle)
