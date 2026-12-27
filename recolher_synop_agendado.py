#!/usr/bin/env python3
"""Coalesce QStash and GitHub's built-in SYNOP triggers.

An automatic slot begins at 02/08/14/20 UTC. The existing precipitation
snapshot is never modified just to record an attempt. A separate rolling
marker prevents repeated upstream requests even when neither feed has new data.
Manual 'synop' and all aviation collection paths remain unchanged.
"""
from datetime import datetime, timezone, timedelta
import recolher_observacoes as collector

MARKER = 'synop_schedule.json'
PERIOD_SECONDS = 6 * 60 * 60
OFFSET_SECONDS = 2 * 60 * 60
# A native trigger delivered immediately before the next external trigger
# can otherwise cause two nearly simultaneous collections at the slot boundary.
MIN_INTERVAL = timedelta(minutes=45)


def parse_utc(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError:
        return None
    if dt.tzinfo is None:
        return None
    return dt.astimezone(timezone.utc)


def fmt(value):
    return value.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def slot(value):
    seconds = (int(value.timestamp()) - OFFSET_SECONDS) // PERIOD_SECONDS
    return datetime.fromtimestamp(seconds * PERIOD_SECONDS + OFFSET_SECONDS, timezone.utc)


def last_attempt(marker, snapshot, now):
    """Use a valid rolling marker; bootstrap from the existing real snapshot."""
    times = []
    if isinstance(marker, dict) and marker.get('version') == 1:
        checked = parse_utc(marker.get('attempted_utc'))
        marker_slot = parse_utc(marker.get('slot_utc'))
        if checked is not None and checked <= now and marker_slot == slot(checked) and isinstance(marker.get('updated'), bool):
            times.append(checked)
    if isinstance(snapshot, dict) and snapshot.get('source') == 'OGIMET SYNOP + IPMA' and snapshot.get('stations'):
        checked = parse_utc(snapshot.get('checked_utc'))
        reference = parse_utc(snapshot.get('reference_utc'))
        if checked is not None and reference is not None and reference <= checked <= now:
            times.append(checked)
    return max(times, default=None)


def run_scheduled(now=None):
    if now is None:
        now = datetime.now(timezone.utc)
    if now.tzinfo is None:
        raise ValueError('UTC timestamp required')
    now = now.astimezone(timezone.utc)
    marker = collector.load(MARKER)
    snapshot = collector.load('synop.json')
    previous = last_attempt(marker, snapshot, now)
    if previous is not None and (slot(previous) == slot(now) or now - previous < MIN_INTERVAL):
        print('Recolha SYNOP agendada já efetuada:', fmt(previous), '— sem consultas duplicadas.')
        return False

    count = collector.update_synop()
    collector.save(MARKER, {
        'version': 1,
        'slot_utc': fmt(slot(now)),
        'attempted_utc': fmt(now),
        'updated': bool(count),
    })
    if not count:
        print('Sem dados novos; precipitação publicada preservada. Tentativa contabilizada.')
    return True


if __name__ == '__main__':
    run_scheduled()
