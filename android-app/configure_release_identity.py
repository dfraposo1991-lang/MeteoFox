"""Configure generated Capacitor metadata for the parallel release application.

Only invoked by build_live_unsigned.sh after backups. Java namespace and existing
debug package are untouched. The release Gradle script uses the same ID.
"""
import json
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

DEBUG_ID = "pt.meteofox.visual"
RELEASE_ID = "pt.meteofox.app"


def configure(config_path: Path, strings_path: Path) -> None:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    if config.get("appId") != DEBUG_ID:
        raise ValueError("Identidade Capacitor de origem inesperada.")
    if config.get("server", {}).get("appStartPath") != "/mapa.html":
        raise ValueError("O percurso inicial do mapa mudou; confirmar antes de compilar.")
    tree = ET.parse(strings_path)
    for name in ("package_name", "custom_url_scheme"):
        element = tree.getroot().find(f"./string[@name='{name}']")
        if element is None or element.text != DEBUG_ID:
            raise ValueError(f"Recurso Android inesperado: {name}")
        element.text = RELEASE_ID
    config["appId"] = RELEASE_ID
    config_path.write_text(json.dumps(config, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tree.write(strings_path, encoding="utf-8", xml_declaration=True)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Uso: configure_release_identity.py CAPACITOR_CONFIG STRINGS_XML")
    configure(Path(sys.argv[1]), Path(sys.argv[2]))
