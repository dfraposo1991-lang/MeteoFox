#!/usr/bin/env bash
# Isolated live-interface prototype, never changes the website or forecast pipeline.
set -euo pipefail
cd "$(dirname "$0")"
bash prepare.sh
dir=android/app/src/main/java/pt/meteofox/visual
install -Dm644 native/MainActivity.java "$dir/MainActivity.java"
install -Dm644 native/OfflineActivity.java "$dir/OfflineActivity.java"
install -Dm644 native/LiveNavigation.java "$dir/LiveNavigation.java"
install -Dm644 native/DirectUpdate.java "$dir/DirectUpdate.java"
install -Dm644 native/DirectUpdatePolicy.java "$dir/DirectUpdatePolicy.java"
python3 configure_live_manifest.py android/app/src/main/AndroidManifest.xml
