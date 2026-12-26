"""Instrumented smoke checks run only on a disposable Android 36 emulator."""
import os
import re
import subprocess as sp
import sys
import threading
import time
import xml.etree.ElementTree as ET
from pathlib import Path

root = Path(sys.argv[1])
qa = root / "reports"
qa.mkdir(exist_ok=True)
fresh = "--fresh" in sys.argv
expected_code = int(os.environ.get("METEOFOX_VERSION_CODE", "5"))
expect_location = os.environ.get("METEOFOX_EXPECT_LOCATION") == "1"
P = "pt.meteofox.app"
MAIN = P + "/pt.meteofox.visual.MainActivity"
FALLBACK = P + "/pt.meteofox.visual.OfflineActivity"
mock_stop=threading.Event()
mock_thread=None
mock_providers=[]
def adb(*args, check=True, timeout=30):
    return sp.run(["adb", *args], text=True, capture_output=True, check=check, timeout=timeout).stdout.strip()

def setup_mock_location():
    # The console injects GPS only. WebView requests a low-power fix and can
    # select the Android network/fused provider instead. Seed all applicable
    # providers in the throwaway emulator, continuously through system consent.
    assert adb("shell","getprop","ro.kernel.qemu")=="1"
    adb("shell","cmd","location","set-location-enabled","true","--user","0",check=False)
    adb("shell","appops","set","com.android.shell","android:mock_location","allow")
    for provider, flags in (("network",["--requiresNetwork"]),("gps",["--requiresSatellite"]),("fused",[])):
        result=sp.run(["adb","shell","cmd","location","providers","add-test-provider",provider,*flags,"--accuracy","1"],text=True,capture_output=True,timeout=10)
        print("mock provider",provider,result.returncode,result.stdout.strip(),result.stderr.strip(),flush=True)
        if result.returncode==0:
            enabled=sp.run(["adb","shell","cmd","location","providers","set-test-provider-enabled",provider,"true"],text=True,capture_output=True,timeout=10)
            if enabled.returncode==0: mock_providers.append(provider)
    assert mock_providers, "No test location provider could be installed"
    def feed():
        while not mock_stop.is_set():
            for provider in mock_providers:
                try:
                    adb("shell","cmd","location","providers","set-test-provider-location",provider,"--location","38.722,-9.139","--accuracy","10",check=False,timeout=5)
                except sp.SubprocessError: pass
            try: adb("emu","geo","fix","-9.139","38.722",check=False,timeout=5)
            except sp.SubprocessError: pass
            mock_stop.wait(1)
    global mock_thread
    mock_thread=threading.Thread(target=feed,daemon=True);mock_thread.start()

def stop_mock_location():
    mock_stop.set()
    if mock_thread is not None:mock_thread.join(8)
    for provider in mock_providers:
        adb("shell","cmd","location","providers","remove-test-provider",provider,check=False)
    if mock_providers:adb("shell","appops","set","com.android.shell","android:mock_location","default",check=False)
    mock_providers.clear()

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

def bounds(node):
    return tuple(map(int,re.findall(r"\d+",node.get("bounds",""))))

def visible_map(nodes, labels):
    return map_ready(nodes,labels) and any(n.get("class")=="android.widget.SeekBar" for n in nodes) and any(n.get("resource-id")=="fcToggle" for n in nodes)

def measured_gaps(nodes, name):
    web=next(n for n in nodes if n.get("class")=="android.webkit.WebView")
    top=next(n for n in nodes if n.get("resource-id")=="fcToggle")
    slider=next(n for n in nodes if n.get("class")=="android.widget.SeekBar")
    w,t,b=bounds(web),bounds(top),bounds(slider)
    gaps=(t[1]-w[1],w[3]-b[3])
    print(f"{name}: top/bottom gaps from WebView edges {gaps}px",flush=True)
    (qa/(name+"-gaps.txt")).write_text(str(gaps))
    return gaps

def portal(nodes, label):
    tap(nodes,"MeteoFox")
    def portal_visible(n,l):
        return ("Localidade" in l or "Outras localidades" in l) and "Aeródromos" in l and "Comparador" in l
    def foreground_permission(n,l):
        return any(x.get("resource-id","").endswith(":id/permission_allow_foreground_only_button") for x in n)
    def location_visible(n,l):
        # Android WebView may expose the strong label as merged text without
        # the DOM id. Require the exact live label sequence AND the placeholder
        # of the unselected manual dropdown, never the default Lisboa fallback.
        return portal_visible(n,l) and bool(re.search(r"A minha localização\s+Lisboa\s+Outras localidades\s+Selecionar(?:\s|$)", l))
    nav,_=wait_ui(label+"-portal-or-permission",lambda n,l:foreground_permission(n,l) or (location_visible(n,l) if expect_location else portal_visible(n,l)))
    if foreground_permission(nav,""):
        control=next(x.get("resource-id") for x in nav if x.get("resource-id","").endswith(":id/permission_allow_foreground_only_button"))
        # Select precise within the emulator's consent screen if exposed.
        for item in nav:
            rid=item.get("resource-id","")
            if rid.endswith(":id/permission_location_accuracy_radio_fine"):
                tap(nav,rid);break
        tap(nav,control)
        nav,_=wait_ui(label+"-portal",portal_visible)
    if expect_location:
        nav,_=wait_ui(label+"-automatic-location",location_visible,limit=60)
        (qa/"location-provider-state.txt").write_text(adb("shell","dumpsys","location",check=False))
        stop_mock_location()
    return nav

def tab_heading(nodes, tab, heading, label, require_clear=True):
    tap(nodes,tab)
    result,_=wait_ui(label,lambda n,l:heading in l and tab in l)
    time.sleep(2) # wait until smooth-scroll animation completes
    result,_=wait_ui(label+"-settled",lambda n,l:heading in l and tab in l)
    h=[n for n in result if heading in n.get("text","") or heading in n.get("content-desc","")]
    # Use the narrowest heading node rather than a container with merged text.
    h=[n for n in h if len(bounds(n))==4]
    target=min(h,key=lambda n:bounds(n)[3]-bounds(n)[1])
    nav=[n for n in result if (n.get("text","")=="MeteoFox" or n.get("content-desc","") in {"Aeródromos","Comparador","SYNOP","Space Weather","Avisos","Produtos"}) and len(bounds(n))==4 and bounds(n)[1]<400]
    nav_bottom=max(bounds(n)[3] for n in nav)
    separation=bounds(target)[1]-nav_bottom
    print(f"{label}: heading top minus nav bottom = {separation}px",flush=True)
    (qa/(label+"-heading.txt")).write_text(str(separation))
    if require_clear and separation < 0:
        raise AssertionError(f"{label}: heading still overlaps navigation by {-separation}px")
    if require_clear and tab in {"Aeródromos","SYNOP"}:
        assert separation <= 90, f"{label}: unnecessary empty space after navigation: {separation}px"
        assert not any(n.get("resource-id")=="place" and bounds(n)[3]>bounds(n)[1] for n in result), f"{label}: irrelevant locality picker still visible"
    return result

try:
    assert adb("shell","getprop","ro.kernel.qemu")=="1"
    print("Android",adb("shell","getprop","ro.build.version.release"),flush=True)
    (qa/"webview.txt").write_text(adb("shell","dumpsys","webviewupdate",check=False))
    adb("shell","wm","size","1080x2400")
    adb("shell","wm","density","420")
    if expect_location:
        # Emulator only, fixed simulated location; never use the real owner device.
        setup_mock_location()
    time.sleep(2)
    if fresh:
        baseline, old_time = "n/a", "n/a"
        # Same 1080×2400/420 dpi emulator as the validated 1.0.3 layout.
        baseline_gaps, previous_gaps = (15, 27), "n/a"
        print(adb("install",str(root/"candidate.apk"),timeout=90),flush=True)
    else:
        print(adb("install",str(root/"baseline.apk"),timeout=90),flush=True)
        launch(MAIN)
        nodes, baseline = wait_ui("baseline-map",visible_map)
        baseline_gaps=measured_gaps(nodes,"baseline")
        adb("shell","input","swipe","710","1000","390","1000","600")
        time.sleep(3)
        wait_ui("baseline-panned",visible_map)
        adb("shell","am","force-stop",P)
        print(adb("install","-r",str(root/"previous.apk"),timeout=90),flush=True)
        assert "versionCode=3" in adb("shell","dumpsys","package",P)
        adb("logcat","-c")
        launch(MAIN)
        old_nodes,old_time=wait_ui("previous-map",visible_map)
        previous_gaps=measured_gaps(old_nodes,"previous")
        prior_logs=adb("logcat","-d","-s","MeteoFoxLive:I")
        (qa/"previous-startup.log").write_text(prior_logs)
        assert "live-ready" in prior_logs and "preferences-migrated" in prior_logs
        # Compare current 1.0.2 portal on the same tall-screen emulator.
        old_nav=portal(old_nodes,"previous")
        tab_heading(old_nav,"Aeródromos","Boletins aeronáuticos originais","previous-aerodromes",require_clear=False)
        adb("shell","am","force-stop",P)
        print(adb("install","-r",str(root/"candidate.apk"),timeout=90),flush=True)
        
    assert re.search(r"\bversionCode=" + str(expected_code) + r"\b", adb("shell","dumpsys","package",P))
    adb("logcat","-c")
    launch(MAIN)
    nodes, live = wait_ui("live-map",visible_map)
    gaps=measured_gaps(nodes,"fixed")
    # 420 dpi ~2.625 px/dp. Account for small layout rounding, never a full
    # second status/navigation-bar margin. Reference is exact original APK.
    assert gaps[0] <= baseline_gaps[0]+30, (baseline_gaps,previous_gaps,gaps)
    assert gaps[1] <= baseline_gaps[1]+35, (baseline_gaps,previous_gaps,gaps)
    logs=adb("logcat","-d","-s","MeteoFoxLive:I")
    (qa/"live-startup.log").write_text(logs)
    assert "live-ready" in logs
    (qa/"startup.txt").write_text(f"Baseline UI poll: {baseline}s\nPrevious UI poll: {old_time}s\nFixed UI poll: {live}s\nBaseline gaps: {baseline_gaps}; previous: {previous_gaps}; fixed: {gaps}\n")
    nav=portal(nodes,"fixed")
    nav=tab_heading(nav,"Aeródromos","Boletins aeronáuticos originais","fixed-aerodromes")
    nav=tab_heading(nav,"Comparador","Comparação de modelos numéricos","fixed-comparator")
    nav=tab_heading(nav,"SYNOP","Precipitação observada · SYNOP","fixed-synop")
    # Return to the live map via the portal's own logo.
    tap(nav,"MeteoFox")
    nodes,_=wait_ui("fixed-map-return",visible_map)
    # Open a main navigation control without leaving the app, then return.
    tap(nodes,"fcToggle")
    product_nodes,_=wait_ui("live-products",lambda n,l: any(x.get("resource-id")=="fcRain" for x in n))
    tap(product_nodes,"fcRain")
    # WebView 133 on Android 16 exposes the checkbox as checked=false even
    # when visibly checked. Require the actual IFS RUN and rain legend instead.
    wait_ui("live-precipitation-selected",lambda n,l:
        any(x.get("resource-id")=="fcStatus" and "Precipitação (" in x.get("text","") and "Z)" in x.get("text","") for x in n)
        and any(x.get("resource-id")=="mfUnifiedRun" and "RUN" in x.get("text","") for x in n)
        and "mm / 3h" in l)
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
    print("PASS: Android 16 viewport and portal headings, live map, native fallback and reconnection" + (" (fresh install)" if fresh else " (upgrade)"),flush=True)
finally:
    if mock_providers:
        (qa/"location-provider-state.txt").write_text(adb("shell","dumpsys","location",check=False))
        stop_mock_location()
    adb("shell","cmd","connectivity","airplane-mode","disable",check=False)
    adb("shell","svc","wifi","enable",check=False)
    adb("shell","svc","data","enable",check=False)
    (qa/"logcat.txt").write_text(adb("logcat","-d","-t","1000",check=False))
    location_log=adb("logcat","-d","-s","MeteoFoxLocation:I",check=False)
    (qa/"location-permission.log").write_text(location_log)
    print(location_log,flush=True)
