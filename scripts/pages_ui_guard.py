"""Refresh and fingerprint only the static UI of a validated Pages package.

Never call the weather packager here. Forecasts, observations, generated charts,
and their manifests remain untouched. Compare actual staged bytes, not just
the source revision label (which is needed by existing browsers).
"""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import tempfile

from validate_pages_assets import REQUIRED, OPTIONAL, stamp_ui_revision
from annual_assets import names as annual_names, is_annual_path

# Static assets copied by the three publishers outside the common validator.
EXTRA = ("verificacao-v5.html", "avisos.html", "meteofox_fir.js", "meteofox_popup_layout.js",
         "meteofox_warning_preview.js")
OPTIONAL_EXTRA = ("opera-teste.html",)
REVISION = "meteofox_ui_version.json"


def inventory(source):
    required = set(REQUIRED) | set(EXTRA) | set(annual_names(source))
    optional = set(OPTIONAL) | set(OPTIONAL_EXTRA)
    names = required | optional
    # Guard the scope of any future additions to the shared inventory. Never
    # overwrite weather JSON or generated charts through the UI-only overlay.
    for name in names:
        if is_annual_path(name):continue
        p = Path(name)
        if p.is_absolute() or ".." in p.parts or (
            len(p.parts) != 1 and name not in ("app/index.html", "app/web/index.html")
        ) or (p.suffix not in (".html", ".js", ".css", ".png", ".jpg",
                              ".mp4", ".svg", ".ico", ".txt", ".xml", ".webmanifest")
              and name not in ("meteofox_location_regions.json", "meteofox_airport_places.json")):
            raise ValueError(f"Unexpected UI asset: {name}")
    missing = [n for n in required if not (source / n).is_file()
               or (source / n).stat().st_size == 0]
    if missing:
        raise ValueError("Missing essential UI: " + ", ".join(sorted(missing)))
    return sorted(n for n in names if (source / n).is_file()), sorted(names)


def fingerprint(directory, names):
    digest = hashlib.sha256()
    for name in sorted(names):
        path = directory / name
        if not path.is_file():
            raise ValueError(f"UI absent in staged package: {name}")
        label = name.encode("utf-8")
        data = path.read_bytes()
        digest.update(len(label).to_bytes(4, "big"))
        digest.update(label)
        digest.update(len(data).to_bytes(8, "big"))
        digest.update(data)
    return digest.hexdigest()


def make_bundle(source, bundle):
    present, all_names = inventory(source)
    for name in present:
        destination = bundle / name
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / name, destination)
    # Copy clean HTML first, then stamp once. Never restamp already stamped
    # pages: the legacy stamper would remove the JSON marker.
    if not stamp_ui_revision(bundle, source):
        raise ValueError("Unable to stamp the current UI bundle")
    return present + [REVISION], all_names + [REVISION]


def prepare(source, public=None):
    with tempfile.TemporaryDirectory(prefix="meteofox-ui-") as tmp:
        bundle = Path(tmp)
        names, all_names = make_bundle(source, bundle)
        expected = fingerprint(bundle, names)
        if public is not None:
            for name in all_names:
                destination = public / name
                if name in names:
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(bundle / name, destination)
                else:
                    # Only known, now absent static assets, not any data.
                    destination.unlink(missing_ok=True)
            actual = fingerprint(public, names)
            if actual != expected:
                raise ValueError("UI package differs from the checked source")
        return expected


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("expected", "refresh"))
    parser.add_argument("--source", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--public", type=Path)
    args = parser.parse_args()
    if args.mode == "refresh" and args.public is None:
        parser.error("refresh requires --public")
    result = prepare(args.source, args.public if args.mode == "refresh" else None)
    print("Validated static UI SHA-256:", result)
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as out:
            print("digest=" + result, file=out)


if __name__ == "__main__":
    main()
