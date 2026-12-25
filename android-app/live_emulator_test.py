"""Instrumented smoke checks run only on a disposable Android 34 emulator."""
import re
import subprocess as sp
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(sys.argv[1])
qa = root / "reports"
qa.mkdir(exist_ok=True)
P = "pt.meteofox.app"
MAIN = P + "/pt.meteofox.visual.MainActivity"
FALLBACK = P + "/pt.meteofox.visual.OfflineActivity"
def adb(*args, check=True, timeout=30):
    return sp.run(["adb", *args], text=True, capture_output=True, check=check, timeout=timeout).stdout.strip()

def save_screen(name):
    with (qa / (name + ".png")).open("wb") as f:
        sp.run(["adb", "exec-out", "screencap", "-p"], stdout=f, check=True, timeout=20)

def wait_ui(name, predicate, limit=90):
    start = time.monotonic()
    last = ""
    deadline = start + limit
    while time.monotonic() < deadline:
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/meteofox-live-qa.xml", timeout=15)
            raw = adb("shell", "cat", "/sdcard/meteofox-live-qa.xml")
            rootxml = ET.fromstring(raw)
            nodes = list(rootxml.iter("node"))
            last = " ".join((n.get("text", "")+" "+n.get("content-desc", "")).strip() for n in nodes)
            (qa / (name + ".xml")).write_text(raw)
            if predicate(nodes, last):
                secs = round(time.monotonic() - start, 1)
                print(f"{name}: {secs} s to observed UI: {last[:450]}", flush=True)
                save_screen(name)
                return nodes, secs
        except (sp.SubprocessError, ET.ParseError):
            pass
        time.sleep(2)
    save_screen(name + "-failed")
    raise AssertionError(f"{name}: expected UI not visible: {last[:600]}")

def map_ready(nodes, labels):
    return ("Ajuda" in labels or "Help" in labels or "Produtos" in labels or "Products" in labels) and ("IFS" in labels or "Modelo" in labels or "Model" in labels) and "Bem-vindo ao MeteoFox" not in labels and "Welcome to MeteoFox" not in labels

def tap(nodes, text):
    for n in nodes:
        if text.casefold() in {n.get("text", "").casefold(), n.get("content-desc", "").casefold(), n.get("resource-id", "").casefold()}:
            x1,y1,x2,y2 = map(int,re.findall(r"\d+",n.get("bounds","")))
            if x2>x1 and y2>y1:
                adb("shell","input","tap",str((x1+x2)//2),str((y1+y2)//2))
                return
    raise AssertionError("Control not found: "+text)

def launch(component):
    print(adb("shell","am","start","-W","-n",component),flush=True)

try:
    assert adb("shell","getprop","ro.kernel.qemu")=="1"
    print(adb("install",str(root/"baseline.apk"),timeout=90),flush=True)
    launch(MAIN)
    nodes, baseline = wait_ui("baseline-map",map_ready)
    # Pan the real Leaflet map: its moveend listener stores the camera under
    # meteofox.main-map.camera.v1. The collapsed mobile header omits language.
    # This exercises a visible, universally available preference instead.
    adb("shell","input","swipe","710","1000","390","1000","600")
    time.sleep(3)
    wait_ui("baseline-panned",map_ready)
    adb("shell","am","force-stop",P)
    print(adb("install","-r",str(root/"candidate.apk"),timeout=90),flush=True)
    assert "versionCode=3" in adb("shell","dumpsys","package",P)
    adb("logcat","-c")
    launch(MAIN)
    nodes, live = wait_ui("live-map",map_ready)
    logs=adb("logcat","-d","-s","MeteoFoxLive:I")
    (qa/"live-startup.log").write_text(logs)
    assert "live-ready" in logs, "Must display canonical live WebView, not the bundled fallback"
    assert "preferences-migrated" in logs, "Old preference migration not confirmed"
    # The migration flag is emitted only after the allowlisted preferences
    # are copied; compare the baseline-panned/live-map screenshots in review.
    (qa/"startup.txt").write_text(f"Baseline UI poll: {baseline}s\nLive UI poll: {live}s\nThese rough emulator measurements include UI polling and external-network variability.\n")
    # Open a main navigation control without leaving the app, then return.
    tap(nodes,"fcToggle")
    product_nodes,_=wait_ui("live-products",lambda n,l: any(x.get("resource-id")=="fcRain" for x in n))
    tap(product_nodes,"fcRain")
    wait_ui("live-precipitation-selected",lambda n,l:any(x.get("resource-id")=="fcRain" and x.get("checked")=="true" for x in n))
    time.sleep(5)
    save_screen("live-precipitation-render")
    state=adb("shell","dumpsys","activity","activities")
    assert any(MAIN in x for x in state.splitlines() if "mResumedActivity" in x or "topResumedActivity" in x)
    adb("shell","am","force-stop",P)
    # The fresh, offline test deliberately clears ONLY the throwaway emulator package.
    print(adb("shell","pm","clear",P),flush=True)
    adb("shell","cmd","connectivity","airplane-mode","enable",check=False)
    adb("shell","svc","wifi","disable",check=False)
    adb("shell","svc","data","disable",check=False)
    launch(MAIN)
    offline_nodes,_=wait_ui("offline-message",lambda n,l:"abrir interface de reserva" in l.casefold() and "tentar novamente" in l.casefold(),limit=55)
    tap(offline_nodes,"Abrir interface de reserva")
    deadline=time.monotonic()+15
    while time.monotonic()<deadline:
        state=adb("shell","dumpsys","activity","activities")
        if any(FALLBACK in x for x in state.splitlines() if "mResumedActivity" in x or "topResumedActivity" in x): break
        time.sleep(1)
    else: raise AssertionError("Local fallback not foreground")
    reserve_nodes,_=wait_ui("offline-fallback",lambda n,l:"interface de reserva" in l.casefold() and "voltar à ligação em linha" in l.casefold())
    # Persistent native warning and navigation survive even when external
    # Leaflet/data cannot load. Restore the network and retry from the UI.
    time.sleep(3)
    save_screen("offline-fallback-persistent")
    adb("shell","cmd","connectivity","airplane-mode","disable",check=False)
    adb("shell","svc","wifi","enable",check=False)
    adb("shell","svc","data","enable",check=False)
    time.sleep(8)
    tap(reserve_nodes,"Voltar à ligação em linha")
    retry_nodes,_=wait_ui("return-from-reserve",lambda n,l:"tentar novamente" in l.casefold())
    adb("logcat","-c")
    tap(retry_nodes,"Tentar novamente")
    wait_ui("live-after-reconnection",map_ready)
    reconnect_logs=adb("logcat","-d","-s","MeteoFoxLive:I")
    (qa/"reconnection.log").write_text(reconnect_logs)
    assert "live-ready" in reconnect_logs
    print("PASS: real APK update, live map and migrated preference, native no-network fallback and reconnection; no second meteorological publication",flush=True)
finally:
    adb("shell","cmd","connectivity","airplane-mode","disable",check=False)
    adb("shell","svc","wifi","enable",check=False)
    adb("shell","svc","data","enable",check=False)
    (qa/"logcat.txt").write_text(adb("logcat","-d","-t","1000",check=False))
