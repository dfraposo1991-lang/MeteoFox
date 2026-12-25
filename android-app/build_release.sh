#!/usr/bin/env bash
# Manual-only build: no release, upload, weather collection or debug fallback.
set -euo pipefail
umask 077
cd "$(dirname "$0")"

die() { printf '%s\n' "$*" >&2; exit 1; }
usage() {
  die "Uso: bash build_release.sh --check-key | bash build_release.sh apk|aab VERSION_CODE VERSION_NAME"
}
[[ $# -ge 1 ]] || usage
mode="$1"
if [[ "$mode" == --check-key ]]; then
  [[ $# == 1 ]] || usage
else
  [[ $# == 3 && ( "$mode" == apk || "$mode" == aab ) ]] || usage
fi

# Fail closed: never let Gradle fall back to a newly generated debug key.
for name in METEOFOX_KEYSTORE METEOFOX_STORE_PASSWORD METEOFOX_KEY_ALIAS METEOFOX_KEY_PASSWORD METEOFOX_EXPECTED_CERT_SHA256; do
  [[ -n "${!name:-}" ]] || die "Falta a variável de ambiente $name."
done
command -v keytool >/dev/null || die "JDK/keytool indisponível."
METEOFOX_KEYSTORE="$(realpath -e -- "$METEOFOX_KEYSTORE")" || die "Keystore inexistente."
[[ -f "$METEOFOX_KEYSTORE" && -r "$METEOFOX_KEYSTORE" ]] || die "Keystore ilegível."
repo="$(realpath ..)"
case "$METEOFOX_KEYSTORE" in "$repo"/*) die "A chave privada deve ficar fora do repositório.";; esac
export METEOFOX_KEYSTORE

normalize_digest() { tr -d ':[:space:]' | tr '[:upper:]' '[:lower:]'; }
expected="$(printf '%s' "$METEOFOX_EXPECTED_CERT_SHA256" | normalize_digest)"
[[ "$expected" =~ ^[0-9a-f]{64}$ ]] || die "Impressão digital SHA-256 esperada inválida."
entry="$(keytool -J-Duser.language=en -J-Duser.country=US -list -v -keystore "$METEOFOX_KEYSTORE" -alias "$METEOFOX_KEY_ALIAS" -storepass:env METEOFOX_STORE_PASSWORD)"
grep -q 'Entry type: PrivateKeyEntry' <<< "$entry" || die "O alias não contém uma chave privada."
actual="$(keytool -exportcert -keystore "$METEOFOX_KEYSTORE" -alias "$METEOFOX_KEY_ALIAS" -storepass:env METEOFOX_STORE_PASSWORD | sha256sum | cut -d' ' -f1)"
[[ "$actual" == "$expected" ]] || die "Certificado incorreto: recusada a assinatura com uma chave diferente."
printf 'Certificado da chave confirmado: %s\n' "$actual"
[[ "$mode" != --check-key ]] || exit 0

METEOFOX_VERSION_CODE="$2"
METEOFOX_VERSION_NAME="$3"
[[ "$METEOFOX_VERSION_CODE" =~ ^[1-9][0-9]{0,9}$ ]] || die "versionCode deve ser um inteiro positivo."
(( 10#$METEOFOX_VERSION_CODE > 1 && 10#$METEOFOX_VERSION_CODE <= 2100000000 )) || die "versionCode deve ser superior a 1 e não exceder 2100000000."
[[ "$METEOFOX_VERSION_NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,39}$ ]] || die "versionName inválido."
export METEOFOX_VERSION_CODE METEOFOX_VERSION_NAME

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[[ -n "$sdk" ]] || die "Falta o Android SDK (ANDROID_HOME ou ANDROID_SDK_ROOT)."
tools="$sdk/build-tools/36.0.0"
if [[ "$mode" == apk ]]; then
  [[ -x "$tools/apksigner" && -x "$tools/aapt" ]] || die "Faltam as ferramentas Android 36.0.0."
else
  command -v jarsigner >/dev/null || die "JDK/jarsigner indisponível."
  [[ -n "${METEOFOX_BUNDLETOOL_JAR:-}" && -r "$METEOFOX_BUNDLETOOL_JAR" ]] || die "Falta bundletool 1.18.3 (METEOFOX_BUNDLETOOL_JAR)."
  METEOFOX_BUNDLETOOL_JAR="$(realpath -e -- "$METEOFOX_BUNDLETOOL_JAR")"
  [[ "$(sha256sum "$METEOFOX_BUNDLETOOL_JAR" | cut -d' ' -f1)" == "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29" ]] || die "Checksum bundletool 1.18.3 incorreto."
fi
filename="MeteoFox-release-${METEOFOX_VERSION_NAME}-${METEOFOX_VERSION_CODE}.${mode}"
mkdir -p release-output
[[ ! -e "release-output/$filename" ]] || die "Já existe um pacote com esta versão. Não será substituído."

# Capacitor regenera android/; a configuração de assinatura nunca fica no código.
bash prepare.sh
gradle="android/app/build.gradle"
grep -Eq '^[[:space:]]*applicationId[[:space:]]+"pt\.meteofox\.visual"[[:space:]]*$' "$gradle" || die "Identificador Android inesperado; não foi alterado."
if grep -Fq 'apply from: "../../release.gradle"' "$gradle"; then
  die "Configuração temporária já presente; verifica se existe outra compilação em curso."
fi
config="android/app/src/main/assets/capacitor.config.json"
strings="android/app/src/main/res/values/strings.xml"
[[ -s "$config" && -s "$strings" ]] || die "Recursos Capacitor gerados em falta."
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
trap 'exit 130' INT
trap 'exit 143' TERM
python3 configure_release_identity.py "$config" "$strings"
printf '\napply from: "../../release.gradle"\n' >> "$gradle"

if [[ "$mode" == apk ]]; then
  (cd android && bash gradlew assembleRelease --no-daemon)
  package="android/app/build/outputs/apk/release/app-release.apk"
  [[ -s "$package" ]] || die "APK de release não encontrado."
  verification="$("$tools/apksigner" verify --print-certs "$package")"
  signer="$(sed -n 's/^Signer #[0-9][0-9]* certificate SHA-256 digest: //p' <<< "$verification" | normalize_digest)"
  [[ "$signer" == "$expected" ]] || die "APK final não possui o certificado esperado."
  unzip -p "$package" assets/capacitor.config.json | python3 -c 'import json,sys; c=json.load(sys.stdin); assert c["appId"]=="pt.meteofox.app" and c["server"]["appStartPath"]=="/mapa.html"'
  badging="$("$tools/aapt" dump badging "$package")"
  grep -Fq "package: name='pt.meteofox.app' versionCode='$METEOFOX_VERSION_CODE' versionName='$METEOFOX_VERSION_NAME'" <<< "$badging" || die "Identificador ou versão do APK final não coincide."
else
  (cd android && bash gradlew bundleRelease --no-daemon)
  package="android/app/build/outputs/bundle/release/app-release.aab"
  [[ -s "$package" ]] || die "AAB de release não encontrado."
  unzip -p "$package" base/assets/capacitor.config.json | python3 -c 'import json,sys; c=json.load(sys.stdin); assert c["appId"]=="pt.meteofox.app" and c["server"]["appStartPath"]=="/mapa.html"'
  jarsigner -verify "$package" >/dev/null
  cert="$(keytool -J-Duser.language=en -J-Duser.country=US -printcert -jarfile "$package")"
  signer="$(sed -n 's/^[[:space:]]*SHA256:[[:space:]]*//p' <<< "$cert" | head -n 1 | normalize_digest)"
  [[ "$signer" == "$expected" ]] || die "AAB final não possui o certificado esperado."
  java -jar "$METEOFOX_BUNDLETOOL_JAR" validate --bundle="$package"
  java -jar "$METEOFOX_BUNDLETOOL_JAR" dump manifest --bundle="$package" --module=base | python3 -c 'import os,sys,xml.etree.ElementTree as ET; ns="{http://schemas.android.com/apk/res/android}"; m=ET.parse(sys.stdin).getroot(); assert m.get("package")=="pt.meteofox.app" and m.get(ns+"versionCode")==os.environ["METEOFOX_VERSION_CODE"] and m.get(ns+"versionName")==os.environ["METEOFOX_VERSION_NAME"] and m.find("application").get(ns+"debuggable","false")=="false", "Manifesto Android do AAB não corresponde à edição esperada"'
  echo "Manifesto Android do AAB validado (ID, versão, não-depuração)."
fi

# Retain a verified deliverable and an integrity checksum, never the key.
cp "$package" "release-output/$filename"
(cd release-output && sha256sum "$filename" > "$filename.sha256")
printf 'Pacote de release validado: release-output/%s\n' "$filename"
