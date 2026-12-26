"""Offline, validity-aligned V2c evidence from fields already retained by AUTO.

No network or producer changes. The model-run policy and accumulation intervals
match convection26.py. Use the existing exact ICON area-remapping helper.
"""
import argparse
import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from extract_cloud_profile_v2c_fixture import merc, weights

MODELS = ("ifs", "gfs", "icon")
OWNERS = {"mucape": "ifs", "APCP": "gfs", "ACPCP": "gfs", "TOT_PREC": "icon", "RAIN_CON": "icon"}
THREE = timedelta(hours=3)

def utc(s):
    t = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if t.utcoffset() != timedelta(0):
        raise ValueError("Non-UTC run")
    return t

def aligned(pair, selection):
    if pair["version"] != 26 or pair["models"] != list(MODELS):
        raise ValueError("Unexpected product")
    runs = {m: utc(pair["runs"][m]) for m in MODELS}
    ref = utc(pair["run_utc"])
    if (ref != max(runs.values()) or ref - min(runs.values()) > timedelta(hours=6)
        or any(t.hour % 6 or t.minute or t.second or t.microsecond for t in runs.values())
        or utc(selection["run"]) != runs["ifs"] or utc(selection["reference_run"]) != ref
        or any(utc(selection["runs"][m]) != runs[m] for m in MODELS)):
        raise ValueError("Incompatible V26/IFS cycles")
    offsets = {m: int((ref - t).total_seconds() // 3600) for m,t in runs.items()}
    steps = list(range(9,55-max(offsets.values()),3))
    if [f["step"] for f in pair["frames"]] != steps or selection["steps"] != [h+offsets["ifs"] for h in steps]:
        raise ValueError("Unexpected valid forecast steps")
    alignment = {}
    for h in steps:
        valid = ref + timedelta(hours=h)
        leads = {m: h+o for m,o in offsets.items()}
        s = leads["ifs"]
        if selection["frames"][str(s)]["v26_step"] != h:
            raise ValueError("Mismatched V26 step")
        alignment[str(s)] = dict(v26_step=h, valid_utc=valid.isoformat(),
            accum_start_utc=(valid-THREE).isoformat(), leads=leads,
            previous_leads={m: q-3 for m,q in leads.items()})
    return runs, alignment

def main():
    parser = argparse.ArgumentParser()
    for k in ("ifs-raw","gfs-raw","icon-raw","coordinates","selection","v26","out"):
        parser.add_argument("--"+k, type=Path, required=True)
    parser.add_argument("--source-commit",required=True)
    parser.add_argument("--v26-blob",required=True)
    args = parser.parse_args()
    raw_v26 = args.v26.read_bytes()
    if hashlib.sha1(f"blob {len(raw_v26)}\0".encode()+raw_v26).hexdigest()!=args.v26_blob:
        raise ValueError("V26 snapshot SHA mismatch")
    pair = json.loads(raw_v26)
    sel = json.loads(args.selection.read_text())
    runs, alignment = aligned(pair,sel)
    raw = dict(ifs=args.ifs_raw,gfs=args.gfs_raw,icon=args.icon_raw)
    with np.load(args.coordinates,allow_pickle=False) as coord:
        x,y = coord["x"],coord["y"]
    mask = (x>=-49.5)&(x<=19.5)&(y>=22)&(y<=51)
    xx,yy = x[mask],y[mask]
    digest = hashlib.sha256(np.stack((xx,yy)).astype("<f4").tobytes()).hexdigest()
    mesh = np.column_stack((np.deg2rad(xx),merc(yy)))
    tree = cKDTree(mesh)
    values={}
    def read(name,lead):
        key = name,lead
        if key not in values:
            model = OWNERS[name]
            with np.load(raw[model]/f"{name}-{lead:03}.npz",allow_pickle=False) as f:
                z = f["value"].astype(float)
                native = model=="icon"
                if (f["cycle"].item()!=runs[model].strftime("%Y%m%d%H") or
                    f["lead"].item()!=lead or f["name"].item()!=name or
                    f["grid"].item()!=(digest if native else "") or
                    z.shape!=((len(xx),) if native else (113,273)) or
                    not np.isfinite(z).all() or z.min()<0):
                    raise ValueError(f"Field mismatch: {model}/{name} +{lead}")
            values[key]=z
        return values[key]
    cache,frames={},{}
    for s in sel["steps"]:
        a=alignment[str(s)]
        cape=read("mucape",a["leads"]["ifs"])
        deltas={}
        for name in ("APCP","ACPCP","TOT_PREC","RAIN_CON"):
            model=OWNERS[name]
            d=read(name,a["leads"][model])-read(name,a["previous_leads"][model])
            if d.min()<-.11001:
                raise ValueError(f"Reset {name} +{a['leads'][model]}")
            deltas[name]=d.clip(0)
        frame={}
        for k in sel["frames"][str(s)]["eligible"]:
            if not isinstance(k,int) or not 0<=k<113*273:
                raise ValueError("Invalid grid index")
            j,i=divmod(k,273)
            if k not in cache:
                cache[k]=weights(-49+i/4,22.5+j/4,mesh,tree)
            ix,wt=cache[k]
            vals=[float(cape[j,i]),float(deltas["APCP"][j,i]),float(deltas["ACPCP"][j,i]),
                 float(np.dot(deltas["TOT_PREC"][ix],wt)),float(np.dot(deltas["RAIN_CON"][ix],wt))]
            frame[str(k)]=dict(valid_utc=a["valid_utc"],accum_start_utc=a["accum_start_utc"],values=vals)
        frames[str(s)]=frame
        print(f"IFS +{s:02} / V26 +{a['v26_step']:02}: {len(frame)} cells; {len(cache)} unique",flush=True)
    args.out.write_text(json.dumps(dict(run=sel["run"],reference_run=pair["run_utc"],
        runs=pair["runs"],v26_blob=args.v26_blob,valid_steps=sel["steps"],alignment=alignment,
        grid="Area A 0.25 degrees",source_commit=args.source_commit,icon_mesh_sha256=digest,
        frames=frames),allow_nan=False))

if __name__=="__main__":
    main()
