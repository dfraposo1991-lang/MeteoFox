"""Generate and index timestamped OCA frames, either from local files or via EUMDAC."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
COLLECTION = "EO:EUM:DAT:0684"
SCAN = re.compile(r"_OPE_(\d{14})_(\d{14})_")
PERIOD = timedelta(minutes=10)
COLLECTION_INTERVAL = timedelta(minutes=30)

def interval(name):
    match=SCAN.search(name)
    if not match:
        raise ValueError(f"Passagem OCA sem intervalo no nome: {name}")
    start,end=(datetime.strptime(stamp,"%Y%m%d%H%M%S").replace(tzinfo=timezone.utc) for stamp in match.groups())
    if end-start!=PERIOD:
        raise ValueError(f"Intervalo OCA não suportado: {name}")
    return start,end

def frame_name(start):
    return start.strftime("%Y%m%dT%H%M%SZ")+".webp"

def convert(source,out,python):
    start,end=interval(source.name)
    target=out/frame_name(start)
    if target.is_file():
        return start,end
    with tempfile.TemporaryDirectory(dir=out) as folder:
        scratch=Path(folder)
        if source.suffix.lower()==".zip":
            with ZipFile(source) as archive:
                names=[entry for entry in archive.namelist() if entry.lower().endswith(".nc") and "FCI-2-OCA" in entry]
                if len(names)!=1 or interval(names[0])!=(start,end):
                    raise ValueError("ZIP sem NetCDF OCA correspondente")
                data=scratch/"oca.nc"
                with archive.open(names[0]) as src, data.open("wb") as dst:
                    shutil.copyfileobj(src,dst)
        else:
            data=source
        frame=scratch/"frame.webp"
        subprocess.run([python,str(ROOT/"converter.py"),str(data),str(frame)],check=True)
        if frame.stat().st_size==0:
            raise ValueError("Fotograma vazio")
        frame.replace(target)
    return start,end

def download(out,python,slots):
    import eumdac
    keys=(os.environ.get("EUMETSAT_CONSUMER_KEY"),os.environ.get("EUMETSAT_CONSUMER_SECRET"))
    if not all(keys):
        raise SystemExit("Configura EUMETSAT_CONSUMER_KEY e EUMETSAT_CONSUMER_SECRET no ambiente.")
    collection=eumdac.DataStore(eumdac.AccessToken(keys)).get_collection(COLLECTION)
    now=datetime.now(timezone.utc)
    products=sorted(
        collection.search(dtstart=now-(slots+6)*PERIOD,dtend=now),
        key=lambda product: interval(str(product))[0],
        reverse=True,
    )
    if not products:
        raise RuntimeError("Não foram encontradas passagens OCA recentes.")
    newest=interval(str(products[0]))[0]
    for product in products:
        if interval(str(product))[0]<newest-(slots-1)*PERIOD:
            break
        start,_=interval(str(product))
        if (out/frame_name(start)).is_file():
            continue
        with tempfile.TemporaryDirectory() as folder:
            target=Path(folder)/f"{product}.zip"
            try:
                with product.open() as src,target.open("wb") as dst:
                    shutil.copyfileobj(src,dst)
                convert(target,out,python)
            except Exception as error:
                print(f"{start.isoformat()} · {type(error).__name__}",flush=True)

def recently_checked(payload, now):
    """Coalesce the two triggers without making EUMETSAT queries.

    Use trigger start (not image acquisition), because EUMETSAT's most
    recent available image may correctly be older than the current clock.
    """
    try:
        checked=datetime.fromisoformat(payload['checked_utc'].replace('Z','+00:00'))
        if checked.tzinfo is None or not any(frame.get('file') for frame in payload['frames']):
            return False
        delta=(now-checked).total_seconds()
        slot=lambda value: int((value.timestamp()-420)//600)
        return 0 <= delta and (delta < 540 or slot(checked)==slot(now))
    except (ValueError,TypeError,KeyError,AttributeError):
        return False


def write_manifest(out,slots,checked_utc=None):
    frames={}
    for path in out.glob("*.webp"):
        try:
            stamp=datetime.strptime(path.stem,"%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        except ValueError:
            continue
        frames[stamp]=path.name
    if not frames:
        raise RuntimeError("Ainda não há fotogramas OCA para publicar.")
    end=max(frames)
    first=max(min(frames),end-(slots-1)*PERIOD)
    times=[first+index*PERIOD for index in range((end-first)//PERIOD+1)]
    payload={"bounds":[[-82,-82],[82,82]],"frames":[
        {"start":stamp.isoformat(),"end":(stamp+PERIOD).isoformat(),"file":frames.get(stamp)} for stamp in times
    ]}
    if checked_utc is not None:
        payload['checked_utc']=checked_utc.isoformat()
    with tempfile.NamedTemporaryFile(mode="w",dir=out,suffix=".json",delete=False) as file:
        json.dump(payload,file,indent=2)
    Path(file.name).replace(out/"manifest.json")
    print(f"{sum(bool(frame['file']) for frame in payload['frames'])} passagens disponíveis até {end.isoformat()}",flush=True)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources",nargs="*",type=Path,help="Ficheiros OCA ZIP/NetCDF para ensaio local")
    parser.add_argument("--out",type=Path,default=ROOT/"frames")
    parser.add_argument("--gdal-python",default="/usr/bin/python3")
    parser.add_argument("--slots",type=int,default=25)
    parser.add_argument("--checked-at",type=datetime.fromisoformat,help="Instante UTC da decisão de recolha no workflow")
    parser.add_argument("--watch",action="store_true",help="Repetir a recolha EUMDAC de 30 em 30 minutos")
    args=parser.parse_args()
    if args.slots<2 or (args.watch and args.sources):
        parser.error("--slots deve ser pelo menos 2 e --watch usa a fonte EUMDAC")
    if args.checked_at is not None and (args.checked_at.tzinfo is None or args.watch or args.sources or args.checked_at>datetime.now(timezone.utc)):
        parser.error("--checked-at exige uma recolha única com instante UTC válido")
    args.out.mkdir(parents=True,exist_ok=True)
    while True:
        started=time.monotonic()
        checked_utc=None
        if args.sources:
            for path in args.sources:
                convert(path,args.out,args.gdal_python)
        else:
            checked_utc=args.checked_at or datetime.now(timezone.utc)
            download(args.out,args.gdal_python,args.slots)
        write_manifest(args.out,args.slots,checked_utc)
        if not args.watch:
            break
        time.sleep(max(1,COLLECTION_INTERVAL.total_seconds()-(time.monotonic()-started)))

if __name__=="__main__":
    main()
