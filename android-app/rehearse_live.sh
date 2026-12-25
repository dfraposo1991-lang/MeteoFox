#!/usr/bin/env bash
# Disposable emulator key only. Never sign or publish an official release here.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
root="${RUNNER_TEMP:?RUNNER_TEMP required}/meteofox-live-qa"
mkdir -p "$root"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="$sdk/build-tools/36.0.0"
version="${METEOFOX_VERSION_NAME:-1.0.3}"
code="${METEOFOX_VERSION_CODE:-4}"
if [[ "${1:-}" == build ]]; then
    bash test_live_navigation.sh
    bash test_direct_update.sh
    python3 test_stable_release.py
    # Retain the parallel debug identity; exercise repeated prepare via release build.
    bash prepare.sh
    (cd android && bash gradlew assembleDebug --no-daemon)
    debug=android/app/build/outputs/apk/debug/app-debug.apk
    "$tools/apksigner" verify "$debug"
    "$tools/aapt" dump badging "$debug" > "$root/debug-badging.txt"
    grep -F "package: name='pt.meteofox.visual'" "$root/debug-badging.txt"
    bash build_live_unsigned.sh
    # Build restored the visual/debug Gradle and Capacitor config. Check it.
    grep -Eq '^[[:space:]]*applicationId[[:space:]]+"pt\.meteofox\.visual"[[:space:]]*$' android/app/build.gradle
    python3 -c 'import json; assert json.load(open("android/app/src/main/assets/capacitor.config.json"))["appId"]=="pt.meteofox.visual"'
    candidate="owner-signing-output/MeteoFox-$version-SEM-ASSINATURA.apk"
    export QA_PASSWORD='disposable-live-qa-only'
    trap 'rm -f "$root/dummy.p12"' EXIT
    keytool -genkeypair -alias qa -keystore "$root/dummy.p12" -storetype PKCS12 \
       -storepass:env QA_PASSWORD -keypass:env QA_PASSWORD -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=MeteoFox Live QA'
    "$tools/apksigner" sign --ks "$root/dummy.p12" --ks-pass env:QA_PASSWORD --ks-key-alias qa --out "$root/candidate.apk" "$candidate"
    "$tools/apksigner" verify --verbose --print-certs "$root/candidate.apk" > "$root/candidate-cert.txt"
    "$tools/aapt2" dump xmltree "$root/candidate.apk" --file AndroidManifest.xml > "$root/candidate-manifest.txt"
    grep -F 'pt.meteofox.visual.OfflineActivity' "$root/candidate-manifest.txt"
    if grep -Fq 'android.permission.REQUEST_INSTALL_PACKAGES' "$root/candidate-manifest.txt"; then
      echo "Unexpected install permission"; exit 1
    fi
    exit 0
fi
[[ "${1:-}" == emulator ]] || exit 2
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]] || { echo "Refusing to modify any non-emulated device"; exit 1; }
adb shell cmd connectivity airplane-mode disable || true
adb shell svc wifi enable || true
adb shell svc data enable || true
METEOFOX_VERSION_CODE="$code" python3 live_emulator_test.py "$root" --fresh
# Success must correspond to the explicit last scenario, not merely process exit.
test -s "$root/reports/offline-fallback-persistent.png"
test -s "$root/reports/live-after-reconnection.png"
grep -Fq 'live-ready' "$root/reports/reconnection.log"
echo "PASS: reconnect marker and persistent fallback screenshot confirmed"
