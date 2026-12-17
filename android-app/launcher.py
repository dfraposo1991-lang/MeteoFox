"""Generate Android launcher resources from the site's MeteoFox symbol."""
import io
from pathlib import Path
import xml.etree.ElementTree as ET

import cairosvg
from PIL import Image

root = Path(__file__).resolve().parent
source = root.parent / "MeteoFox_icon_v1_solid.svg"
logo = Image.open(io.BytesIO(cairosvg.svg2png(url=str(source), output_width=512, output_height=512))).convert("RGBA")
app = root / "android/app/src/main"
res = app / "res"

for density, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
    folder = res / f"mipmap-{density}"
    folder.mkdir(exist_ok=True)
    for name, scale, background in (
        ("meteofox_launcher", .84, "white"),
        ("meteofox_launcher_round", .72, "white"),
        ("meteofox_launcher_foreground", .60, (0, 0, 0, 0)),
    ):
        dimension = round(size * 2.25) if name.endswith("_foreground") else size
        icon = logo.copy()
        icon.thumbnail((round(dimension * scale),) * 2, Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (dimension, dimension), background)
        canvas.alpha_composite(icon, ((dimension - icon.width) // 2, (dimension - icon.height) // 2))
        canvas.save(folder / f"{name}.png")

android_ns = "http://schemas.android.com/apk/res/android"
folder = res / "mipmap-anydpi-v26"
folder.mkdir(exist_ok=True)
for name in ("meteofox_launcher", "meteofox_launcher_round"):
    (folder / f"{name}.xml").write_text(
        f'<adaptive-icon xmlns:android="{android_ns}"><background android:drawable="@android:color/white"/>'
        '<foreground android:drawable="@mipmap/meteofox_launcher_foreground"/></adaptive-icon>\n',
        encoding="utf-8",
    )
manifest = app / "AndroidManifest.xml"
ET.register_namespace("android", android_ns)
tree = ET.parse(manifest)
application = tree.getroot().find("application")
application.set(f"{{{android_ns}}}icon", "@mipmap/meteofox_launcher")
application.set(f"{{{android_ns}}}roundIcon", "@mipmap/meteofox_launcher_round")
tree.write(manifest, encoding="utf-8", xml_declaration=True)
