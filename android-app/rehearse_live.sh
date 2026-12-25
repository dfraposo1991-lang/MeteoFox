#!/usr/bin/env bash
# The baseline and candidate are signed with ONE disposable emulator-only key.
# Only the separately unsigned candidate can become an owner-signed deliverable.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
root="${RUNNER_TEMP:?RUNNER_TEMP required}/meteofox-live-qa"
mkdir -p "$root"
tools="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}/build-tools/36.0.0"
if [[ "${1:-}" == build ]]; then
    bash test_live_navigation.sh
    bash test_direct_update.sh
    bash build_live_unsigned.sh
    source="$root/baseline/MeteoFox-1.0.1-SEM-ASSINATURA.apk"
    printf '4bc470e75497e75a426338dd70158f0339b3cc35c25154cb3485f1766392d177  %s\n' "$source" | sha256sum -c -
    export QA_PASSWORD='disposable-live-qa-only'
    keytool -genkeypair -alias qa -keystore "$root/dummy.p12" -storetype PKCS12 \
       -storepass:env QA_PASSWORD -keypass:env QA_PASSWORD -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=MeteoFox Live QA'
    previous="$root/previous/MeteoFox-1.0.2-SEM-ASSINATURA.apk"
    printf '2e1365f74b9a7af2a1d6da01694e8fd3796b43ef571b0af2812444467f24d2e2  %s\n' "$previous" | sha256sum -c -
    for pair in baseline previous candidate; do
      if [[ "$pair" == baseline ]]; then input="$source"; elif [[ "$pair" == previous ]]; then input="$previous"; else input="owner-signing-output/MeteoFox-1.0.3-SEM-ASSINATURA.apk"; fi
      "$tools/apksigner" sign --ks "$root/dummy.p12" --ks-pass env:QA_PASSWORD --ks-key-alias qa --out "$root/$pair.apk" "$input"
      "$tools/apksigner" verify --verbose --print-certs "$root/$pair.apk" > "$root/$pair-cert.txt"
    done
    rm -f "$root/dummy.p12"
    diff <(grep 'certificate SHA-256 digest:' "$root/baseline-cert.txt") <(grep 'certificate SHA-256 digest:' "$root/candidate-cert.txt")
    diff <(grep 'certificate SHA-256 digest:' "$root/previous-cert.txt") <(grep 'certificate SHA-256 digest:' "$root/candidate-cert.txt")
    "$tools/aapt2" dump xmltree "$root/candidate.apk" --file AndroidManifest.xml > "$root/candidate-manifest.txt"
    grep -F 'pt.meteofox.visual.OfflineActivity' "$root/candidate-manifest.txt"
    exit 0
fi
[[ "${1:-}" == emulator ]] || exit 2
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]] || { echo "Refusing to modify any non-emulated device"; exit 1; }
adb shell cmd connectivity airplane-mode disable || true
adb shell svc wifi enable || true
adb shell svc data enable || true
python3 live_emulator_test.py "$root"
# A success status must correspond to the explicit last scenario, not merely
# process exit. This report is emitted only after actual UI reconnection.
test -s "$root/reports/offline-fallback-persistent.png"
test -s "$root/reports/live-after-reconnection.png"
grep -Fq 'live-ready' "$root/reports/reconnection.log"
echo "PASS: reconnect marker and persistent fallback screenshot confirmed"
