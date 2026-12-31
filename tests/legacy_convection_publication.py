"""Historical rollout regression fixture, never imported by operational code."""
import json
from datetime import datetime, timezone
from itertools import product
import numpy as np
import convection26 as v
from convection26 import (FILE,C8_FILE,THUNDER_FILE,COMBINED_FILE,FIELD_DIR,FIELDS,AREA_A_REVISION,cycles,alignment,has_cloud_profile_mask,has_point_thunder3h,without_point_thunder3h,without_cloud_profile_mask)

def publish_transition(root):
    target = root / FILE
    previous = json.loads(target.read_text()) if target.exists() else {}
    prior = cycles(previous) if previous else {}
    c8_target = root / C8_FILE
    try:
        c8_previous = json.loads(c8_target.read_text())
    except (OSError, ValueError):
        c8_previous = {}
    thunder_target = root / THUNDER_FILE
    try:
        thunder_previous = json.loads(thunder_target.read_text())
    except (OSError, ValueError):
        thunder_previous = {}
    combined_target = root / COMBINED_FILE
    try:
        combined_previous = v.validate_combined(json.loads(combined_target.read_text()))
    except (OSError, ValueError, KeyError, TypeError):
        combined_previous = {}
    folders = {datetime.strptime(p.parent.name, "%Y%m%d%H").replace(tzinfo=timezone.utc):p
               for p in (root/"fields").glob("??????????/"+FIELD_DIR)}
    available = {t:{f.name for f in p.glob("*.npz")} for t,p in folders.items()}
    # Prefer the newest cohort, then the most up-to-date inputs. Never roll back
    # a model when a newer cycle is incomplete, including same-reference upgrades.
    options = sorted(product(folders, repeat=3), key=lambda ts:(max(ts),sorted(ts),ts), reverse=True)
    for times in options:
        runs = dict(zip(FIELDS, times))
        core_current = runs == prior and has_cloud_profile_mask(previous) and has_point_thunder3h(previous)
        if any(runs[m] < t for m,t in prior.items()):
            continue
        try:
            latest, offsets, steps = alignment(runs)
        except ValueError:
            continue
        # Only rebuild an already-complete cohort when its independent C8
        # geometry handoff is complete and the C8 display is still missing.
        ready_c8 = all(f"c8-{h+offsets['gfs']:03}.npz" in available[runs["gfs"]] for h in steps)
        signature = v.thunder_signature(folders,runs,offsets,steps)
        thunder_current = (thunder_previous.get("runs")==previous.get("runs") and
                           thunder_previous.get("source_signature")==signature and
                           len(thunder_previous.get("frames", []))==len(steps))
        combined_current = (combined_previous.get("runs") == previous.get("runs") and
                            combined_previous.get("source_signature") == signature and
                            combined_previous.get("gfs_convective_bounds_version") == 1 and
                            combined_previous.get("profile_thunder65_exclusions_version") == 1 and
                            len(combined_previous.get("frames", [])) == len(steps))
        if core_current and thunder_current and (combined_current or not ready_c8) and (not ready_c8 or (c8_previous.get("runs")==previous.get("runs") and
                len(c8_previous.get("frames", []))==len(previous["frames"]))):
            continue
        missing = [f"{name}-{h+offsets[m]:03}.npz"
                   for m,names in FIELDS.items() for name in names
                   for h in range(6, steps.stop, 3)
                   if (h >= 9 or name not in ("profile","mucape"))
                   and f"{name}-{h+offsets[m]:03}.npz" not in available[runs[m]]]
        stamp = [t.strftime("%Y%m%d%H") for t in times]
        if missing:
            print("V29 pending", stamp, len(missing), missing[:3])
            continue
        folder = folders[latest]
        try:
            rain = []
            c8_frames = [] if ready_c8 else None
            thunder_frames=[]
            combined_frames = [] if ready_c8 else None
            pair = v.build(folder, rain, runs, include_cloud_mask=True, include_point_thunder=True,
                         c8_frames=c8_frames, thunder_frames=thunder_frames, combined_frames=combined_frames)
            if runs == prior:
                # Same-cohort upgrade must preserve every existing field, including the cloud mask.
                legacy = pair
                previous_legacy = previous
                if not has_point_thunder3h(previous):
                    legacy = without_point_thunder3h(legacy)
                    previous_legacy = without_point_thunder3h(previous_legacy)
                if not has_cloud_profile_mask(previous):
                    legacy = without_cloud_profile_mask(legacy)
                    previous_legacy = without_cloud_profile_mask(previous_legacy)
                if "runs" not in previous:
                    legacy.pop("runs", None)
                if legacy != previous_legacy:
                    raise ValueError("V26 existing fields changed during mask upgrade")
            if not core_current or (combined_frames and not combined_current):
                from avisos_recovery import atomic_npz
                atomic_npz(folder.parent / ("storm-rain-"+AREA_A_REVISION+".npz"), rain=np.asarray(rain),
                           runs=json.dumps(pair["runs"], sort_keys=True))
        except Exception as exc:
            print("V29 rejected", stamp, exc)
            continue
        if not core_current:
            tmp = target.with_suffix(".tmp")
            tmp.write_text(json.dumps(pair, separators=(",", ":"), allow_nan=False))
            tmp.replace(target)
            print("V26 published", stamp)
        if c8_frames is not None and len(c8_frames) == len(pair["frames"]):
            try:
                display = {k:pair[k] for k in ("bounds","run_utc","runs","models")}
                display.update(version=1, base_version=26, frames=c8_frames)
                tmp = c8_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(display,separators=(",",":"),allow_nan=False))
                tmp.replace(c8_target)
                print("C8 display published", stamp)
            except Exception as exc:
                print(f"C8 display pending: {exc}")
        if len(thunder_frames)==len(pair["frames"]):
            try:
                display={k:pair[k] for k in ("bounds","run_utc","runs","models")}
                display.update(version=1,base_version=26,source_signature=signature,
                               icon_eu_run=pair["runs"]["icon"],frames=thunder_frames)
                tmp=thunder_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(display,separators=(",",":"),allow_nan=False))
                tmp.replace(thunder_target)
                print("Selective thunder display published", stamp)
            except Exception as exc:
                print(f"Selective thunder display pending: {exc}")
        if combined_frames and len(combined_frames) == len(pair["frames"]):
            try:
                payload = v.combined_package(pair, combined_frames, rain, signature)
                if combined_previous and any(runs[m] < t for m,t in cycles(combined_previous).items()):
                    raise ValueError("Combined RUN rollback")
                tmp = combined_target.with_suffix(".tmp")
                tmp.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False))
                tmp.replace(combined_target)
                print("Combined convection + thunder V30 published", stamp)
            except Exception as exc:
                print(f"Combined V30 pending: {exc}")
        return


