"""Bundle the same web pages and interface assets that the HTML site serves."""
from pathlib import Path
import shutil

app = Path(__file__).resolve().parent
repo = app.parent
output = app / "www"
if output.exists():
    shutil.rmtree(output)
output.mkdir()

for asset in repo.iterdir():
    if asset.is_file() and asset.suffix in {
        ".html", ".js", ".css", ".svg", ".png", ".jpg", ".webp", ".ico", ".mp4", ".webmanifest"
    }:
        shutil.copy2(asset, output / asset.name)

for name in ("produtos_experimentais", "opera-preview"):
    if (repo / name).is_dir():
        shutil.copytree(repo / name, output / name)

for name in ("aviation.json", "aviation_valencia.json", "aviation_world.json.gz", "avisos.json", "synop.json"):
    source = repo / "data" / name
    if source.is_file():
        (output / "data").mkdir(exist_ok=True)
        shutil.copy2(source, output / "data" / name)
