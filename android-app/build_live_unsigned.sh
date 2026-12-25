#!/usr/bin/env bash
# Produce a release APK for local owner signing. No keys or publication.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
version="${METEOFOX_VERSION_NAME:-1.0.3}"
code="${METEOFOX_VERSION_CODE:-4}"
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || { echo "Versão inválida"; exit 2; }
[[ "$code" =~ ^[1-9][0-9]{0,9}$ ]] && (( code <= 2147483647 )) || { echo "versionCode inválido"; exit 2; }
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
tools="$sdk/build-tools/36.0.0"
[[ -x "$tools/aapt" && -x "$tools/zipalign" && -x "$tools/apksigner" ]]
bash prepare_live.sh
gradle=android/app/build.gradle
config=android/app/src/main/assets/capacitor.config.json
strings=android/app/src/main/res/values/strings.xml
grep -Eq '^[[:space:]]*applicationId[[:space:]]+"pt\.meteofox\.visual"[[:space:]]*$' "$gradle"
backup="$(mktemp -d)"
cp "$gradle" "$backup/build.gradle"
cp "$config" "$backup/capacitor.config.json"
cp "$strings" "$backup/strings.xml"
restore() {
  cp "$backup/build.gradle" "$gradle"
  cp "$backup/capacitor.config.json" "$config"
  cp "$backup/strings.xml" "$strings"
  rm -f "$backup/build.gradle" "$backup/capacitor.config.json" "$backup/strings.xml"
  rmdir "$backup"
}
trap restore EXIT
python3 configure_release_identity.py "$config" "$strings"
# Explicitly unsigned, not a debug signing fallback.
cat >> "$gradle" <<GRADLE

android {
    defaultConfig {
        applicationId 'pt.meteofox.app'
        versionCode $code
        versionName '$version'
    }
    buildTypes {
        release {
            signingConfig null
            debuggable false
        }
    }
}
GRADLE
(cd android && bash gradlew assembleRelease --no-daemon)
source=android/app/build/outputs/apk/release/app-release-unsigned.apk
[[ -s "$source" ]] || { echo "Falta o APK não assinado."; exit 1; }
mkdir -p owner-signing-output
target="owner-signing-output/MeteoFox-$version-SEM-ASSINATURA.apk"
"$tools/zipalign" -P 16 -f 4 "$source" "$target"
"$tools/zipalign" -c -P 16 -v 4 "$target" | tail -n 1
unzip -tq "$target"
badging="$("$tools/aapt" dump badging "$target")"
grep -Fq "package: name='pt.meteofox.app' versionCode='$code' versionName='$version'" <<< "$badging"
if grep -Fq 'application-debuggable' <<< "$badging"; then
  echo "APK inesperadamente depurável."; exit 1
fi
unzip -p "$target" assets/capacitor.config.json | python3 -c 'import json,sys; c=json.load(sys.stdin); assert c["appId"]=="pt.meteofox.app" and c["server"]["appStartPath"]=="/mapa.html"'
unzip -p "$target" assets/public/meteofox_map_help.js | grep -F 'const SHOW_WELCOME_ON_STARTUP=false;'
if "$tools/apksigner" verify "$target"; then
  echo "O pacote não devia ter assinatura."; exit 1
fi
echo "PASS: APK sem assinatura, alinhado, identidade definitiva e versão confirmadas."
(cd owner-signing-output && sha256sum "MeteoFox-$version-SEM-ASSINATURA.apk" > "MeteoFox-$version-SEM-ASSINATURA.apk.sha256")
