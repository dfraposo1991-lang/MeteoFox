#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

python3 stage_web.py
if [[ ! -d android ]]; then
  npx cap add android
else
  npx cap sync android
fi

install -Dm644 native/MainActivity.java android/app/src/main/java/pt/meteofox/visual/MainActivity.java
python3 launcher.py
