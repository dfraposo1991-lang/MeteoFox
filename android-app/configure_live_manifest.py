"""Add the non-exported, local-only fallback Activity to generated Capacitor manifest."""
from pathlib import Path
import copy
import sys
import xml.etree.ElementTree as ET

NS = "http://schemas.android.com/apk/res/android"
A = "{" + NS + "}"
ET.register_namespace("android", NS)

def configure(path: Path):
    tree = ET.parse(path)
    app = tree.getroot().find("application")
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
        return
    app.append(offline)
    tree.write(path, encoding="utf-8", xml_declaration=True)

if __name__ == "__main__":
    configure(Path(sys.argv[1]))
