"""Configure the internal reserve and foreground-only location permissions."""
from pathlib import Path
import copy
import sys
import xml.etree.ElementTree as ET

NS = "http://schemas.android.com/apk/res/android"
A = "{" + NS + "}"
ET.register_namespace("android", NS)

def configure(path: Path):
    tree = ET.parse(path)
    manifest = tree.getroot()
    app = manifest.find("application")
    if app is None:
        raise ValueError("Missing application")
    activities = app.findall("activity")
    main = [a for a in activities if a.get(A+"name") in (".MainActivity", "pt.meteofox.visual.MainActivity")]
    if len(main) != 1:
        raise ValueError("Unexpected activity configuration")
    if main[0].get(A+"exported") != "true" or main[0].find("intent-filter") is None:
        raise ValueError("Launcher must remain unchanged")
    offline = copy.deepcopy(main[0])
    offline.set(A+"name", "pt.meteofox.visual.OfflineActivity")
    offline.set(A+"exported", "false")
    offline.set(A+"launchMode", "standard")
    for child in list(offline):
        offline.remove(child)
    existing = [a for a in activities if a.get(A+"name", "").endswith(".OfflineActivity")]
    if existing:
        # cap sync can keep the previously generated AndroidManifest.xml.
        # Repeated preparation is safe only when the exact expected reserve
        # activity is already present; reject duplicates/unsafe configurations.
        if len(existing) != 1 or existing[0].attrib != offline.attrib or len(existing[0]):
            raise ValueError("Unexpected existing OfflineActivity configuration")
    else:
        app.append(offline)
    wanted = {"android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_FINE_LOCATION"}
    permissions = manifest.findall("uses-permission") + manifest.findall("uses-permission-sdk-23")
    names = [p.get(A+"name") for p in permissions]
    if "android.permission.ACCESS_BACKGROUND_LOCATION" in names:
        raise ValueError("Background location is not allowed")
    for name in sorted(wanted):
        if names.count(name) > 1:
            raise ValueError("Duplicate location permission")
        if name not in names:
            manifest.insert(list(manifest).index(app), ET.Element("uses-permission", {A+"name": name}))
    tree.write(path, encoding="utf-8", xml_declaration=True)

if __name__ == "__main__":
    configure(Path(sys.argv[1]))
