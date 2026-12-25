#!/usr/bin/env bash
# Test branch only: disposable signing, no production key, no upload/install on user's phone.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
root="${RUNNER_TEMP:?RUNNER_TEMP is required}/meteofox-rehearsal"
mkdir -p "$root"

if [[ "${1:-}" == build ]]; then
  bash prepare.sh
  (cd android && bash gradlew assembleDebug --no-daemon)
  cp android/app/build/outputs/apk/debug/app-debug.apk "$root/debug.apk"

  # Deliberately disposable. Only used on this runner and its emulator.
  export METEOFOX_STORE_PASSWORD='disposable-rehearsal-only-20261225'
  export METEOFOX_KEY_PASSWORD="$METEOFOX_STORE_PASSWORD"
  export METEOFOX_KEY_ALIAS='rehearsal'
  export METEOFOX_KEYSTORE="$root/throwaway.p12"
  keytool -genkeypair -alias "$METEOFOX_KEY_ALIAS" -keystore "$METEOFOX_KEYSTORE" \
      -storetype PKCS12 -storepass:env METEOFOX_STORE_PASSWORD -keypass:env METEOFOX_KEY_PASSWORD \
      -keyalg RSA -keysize 2048 -validity 2 -dname 'CN=MeteoFox Disposable QA'
  export METEOFOX_EXPECTED_CERT_SHA256="$(keytool -exportcert -alias "$METEOFOX_KEY_ALIAS" -keystore "$METEOFOX_KEYSTORE" -storepass:env METEOFOX_STORE_PASSWORD | sha256sum | cut -d' ' -f1)"
  bash build_release.sh apk 2 1.0.1-qa
  bash build_release.sh aab 3 1.0.2-qa
  cp release-output/MeteoFox-release-1.0.1-qa-2.apk "$root/release.apk"
  cp release-output/MeteoFox-release-1.0.2-qa-3.aab "$root/release.aab"
  curl --fail --location --silent --show-error \
    https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar \
    -o "$root/bundletool.jar"
  echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  $root/bundletool.jar" | sha256sum -c -
  java -jar "$root/bundletool.jar" validate --bundle="$root/release.aab"
  java -jar "$root/bundletool.jar" dump manifest --bundle="$root/release.aab" --module=base > "$root/manifest.xml"
  python3 - "$root/manifest.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
ns='{http://schemas.android.com/apk/res/android}'
m=ET.parse(sys.argv[1]).getroot()
assert m.attrib['package']=='pt.meteofox.app'
assert m.attrib[ns+'versionCode']=='3'
assert m.attrib[ns+'versionName']=='1.0.2-qa'
assert m.find('application').get(ns+'debuggable','false')=='false'
print('PASS: compiled AAB manifest ID/version and non-debuggable state')
PY
  printf '%s\n' "$METEOFOX_STORE_PASSWORD" > "$root/storepass"
  printf '%s\n' "$METEOFOX_KEY_PASSWORD" > "$root/keypass"
  java -jar "$root/bundletool.jar" build-apks --bundle="$root/release.aab" \
    --output="$root/release.apks" --ks="$METEOFOX_KEYSTORE" --ks-key-alias="$METEOFOX_KEY_ALIAS" \
    --ks-pass=file:"$root/storepass" --key-pass=file:"$root/keypass"
  rm -f "$root/throwaway.p12" "$root/storepass" "$root/keypass"
  exit 0
fi

[[ "${1:-}" == emulator ]] || exit 2
# Only the disposable emulator is touched. Actual debug and release packages coexist.
adb install -r "$root/debug.apk"
adb install -r "$root/release.apk"
adb shell pm list packages | tr -d '\r' | grep -Fx package:pt.meteofox.visual
adb shell pm list packages | tr -d '\r' | grep -Fx package:pt.meteofox.app

mkdir -p "$root/diagnostics"
ui_failures=0

observe_release() {
  local label="$1"
  local found=0
  local code=0
  # WebView/CDN startup can take longer on the emulator. Keep the original
  # assertion, collect actual visible evidence and continue the independent
  # split-install check even if UI readiness is not established.
  for attempt in 1 2 3 4; do
    sleep 8
    adb shell uiautomator dump /sdcard/meteofox-qa.xml >/dev/null || continue
    adb pull /sdcard/meteofox-qa.xml "$root/window.xml" >/dev/null || continue
    code=0
    python3 - "$root/window.xml" <<'PY' || code=$?
import sys,xml.etree.ElementTree as ET
r=ET.parse(sys.argv[1]).getroot()
labels=' '.join((n.get('text','')+' '+n.get('content-desc','')) for n in r.iter('node'))
print('Observed UI:',labels[:1200])
if 'Bem-vindo ao MeteoFox' in labels or 'Welcome to MeteoFox' in labels:
    print('FAIL: automatic welcome visible')
    sys.exit(2)
if not any(x in labels for x in ('Ajuda','Help','Produtos','Products')):
    sys.exit(1)
print('PASS: map controls visible, welcome absent')
PY
    if [[ "$code" == 0 ]]; then found=1; break; fi
    if [[ "$code" == 2 ]]; then break; fi
  done
  adb exec-out screencap -p > "$root/diagnostics/$label.png"
  if [[ -f "$root/window.xml" ]]; then cp "$root/window.xml" "$root/diagnostics/$label.xml"; fi
  adb logcat -d -s Capacitor Capacitor/Console chromium AndroidRuntime > "$root/diagnostics/$label.log" || true
  if [[ "$found" != 1 ]]; then
    echo "FAIL: UI readiness not established ($label); independent package/update checks continue."
    ui_failures=$((ui_failures+1))
  fi
}
launch() {
  local package="$1"
  adb shell am start -W -n "$package/pt.meteofox.visual.MainActivity"
  sleep 4
  adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | grep -F "$package/"
}
launch pt.meteofox.visual
adb shell am force-stop pt.meteofox.visual
launch pt.meteofox.app
observe_release direct-apk
adb shell dumpsys package pt.meteofox.app | grep 'versionCode=2'
adb shell am force-stop pt.meteofox.app
java -jar "$root/bundletool.jar" install-apks --apks="$root/release.apks"
# Same disposable signing key, higher version, independent debug package stays installed.
adb shell dumpsys package pt.meteofox.app | grep 'versionCode=3'
adb shell pm list packages | tr -d '\r' | grep -Fx package:pt.meteofox.visual
launch pt.meteofox.app
observe_release split-update
echo 'PASS: APK install and split AAB update, debug preserved, correct release foreground'
if [[ "$ui_failures" != 0 ]]; then echo "Unresolved release UI checks: $ui_failures"; exit 1; fi
