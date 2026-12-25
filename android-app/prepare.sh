#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

python3 stage_web.py
if [[ ! -d android ]]; then
  npx cap add android
else
  npx cap sync android
fi

# Same native implementation for the visual test package and the stable APK.
# Only the stable, owner-signed package enables direct-update notices.
dir=android/app/src/main/java/pt/meteofox/visual
for activity in MainActivity OfflineActivity LiveNavigation DirectUpdate DirectUpdatePolicy; do
  install -Dm644 "native/$activity.java" "$dir/$activity.java"
done
python3 configure_live_manifest.py android/app/src/main/AndroidManifest.xml
python3 launcher.py
