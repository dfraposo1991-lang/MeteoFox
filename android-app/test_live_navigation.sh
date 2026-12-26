#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
cat > "$temp/NavigationTest.java" <<'JAVA'
package pt.meteofox.visual;
public class NavigationTest {
    public static void main(String[] args) {
        String[] okay = {"https://meteofox.pt", "https://meteofox.pt/mapa.html", "https://METEOFOX.PT:443/mapa.html?x=1", "https://meteofox.pt/avisos.html"};
        String[] no = {null, "http://meteofox.pt/mapa.html", "https://meteofox.pt.evil.test/", "https://evil.test/?meteofox.pt", "https://meteofox.pt@evil.test/", "https://evil@meteofox.pt/", "https://www.meteofox.pt/", "https://meteofox.pt:444/", "javascript:alert(1)", "file:///data/local", "intent://meteofox.pt", "https://meteofox.pt./", "https://meteofox.pt%2f.evil.test"};
        for (String u : okay) if (!LiveNavigation.owned(u)) throw new AssertionError(u);
        for (String u : no) if (LiveNavigation.owned(u)) throw new AssertionError(u);
        for (String u : new String[]{"https://meteofox.pt", "https://meteofox.pt/", "https://METEOFOX.PT:443/"})
            if (!LiveNavigation.locationOrigin(u)) throw new AssertionError("Expected location origin: " + u);
        for (String u : new String[]{null, "https://meteofox.pt/avisos.html", "https://meteofox.pt/?q=1", "https://meteofox.pt/#x", "https://meteofox.pt:444/", "https://meteofox.pt.evil.test/", "http://meteofox.pt/", "https://evil@meteofox.pt/"})
            if (LiveNavigation.locationOrigin(u)) throw new AssertionError("Invalid location origin: " + u);
        if (!LiveNavigation.externalHttps("https://example.com/") || LiveNavigation.externalHttps("https://meteofox.pt/") || LiveNavigation.externalHttps("http://example.com/") || LiveNavigation.externalHttps("intent://x")) throw new AssertionError();
        System.out.println("PASS: exact HTTPS origin, malicious scheme/host/port/userinfo rejected");
    }
}
JAVA
java -m jdk.compiler/com.sun.tools.javac.Main -d "$temp" native/LiveNavigation.java "$temp/NavigationTest.java"
java -cp "$temp" pt.meteofox.visual.NavigationTest
python3 - <<'PY'
from pathlib import Path
import tempfile, xml.etree.ElementTree as ET
from configure_live_manifest import configure, A
with tempfile.TemporaryDirectory() as d:
 p=Path(d)/"AndroidManifest.xml"
 p.write_text('<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application><activity android:name=".MainActivity" android:exported="true" android:launchMode="singleTask"><intent-filter><action android:name="android.intent.action.MAIN"/></intent-filter></activity></application></manifest>')
 configure(p)
 main, fallback = ET.parse(p).getroot().find("application").findall("activity")
 assert main.get(A+"name")==".MainActivity" and main.get(A+"exported")=="true" and main.find("intent-filter") is not None
 assert fallback.get(A+"name")=="pt.meteofox.visual.OfflineActivity" and fallback.get(A+"exported")=="false" and fallback.find("intent-filter") is None
 permissions=[a.get(A+"name") for a in ET.parse(p).getroot().findall("uses-permission")]
 assert permissions==["android.permission.ACCESS_COARSE_LOCATION","android.permission.ACCESS_FINE_LOCATION"]
 first=p.read_bytes()
 configure(p)
 assert p.read_bytes()==first
 tree=ET.parse(p)
 app=tree.getroot().find("application")
 app.append(ET.fromstring(ET.tostring(fallback)))
 tree.write(p)
 try: configure(p)
 except ValueError: pass
 else: raise AssertionError("must fail closed on duplicate activity")
 tree=ET.fromstring(first)
 tree.find("application").findall("activity")[1].set(A+"exported","true")
 ET.ElementTree(tree).write(p)
 try: configure(p)
 except ValueError: pass
 else: raise AssertionError("must reject an exported fallback")
 tree=ET.fromstring(first)
 tree.insert(0,ET.Element("uses-permission",{A+"name":"android.permission.ACCESS_BACKGROUND_LOCATION"}))
 ET.ElementTree(tree).write(p)
 try: configure(p)
 except ValueError: pass
 else: raise AssertionError("must reject background location")
 print("PASS: same launcher, non-exported fallback, foreground-only location, idempotent preparation, duplicates and unsafe fallback rejected")
PY
