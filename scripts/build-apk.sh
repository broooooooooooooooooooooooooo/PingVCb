#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(pwd)"
ANDROID_SDK="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$ANDROID_SDK/build-tools/34.0.0"
ANDROID_JAR="$ANDROID_SDK/platforms/android-34/android.jar"

APP_DIR="$ROOT_DIR/android/app/src/main"
WORK_DIR="$ROOT_DIR/android/build"
KEYS_DIR="$ROOT_DIR/.keys"
RELEASE_DIR="$ROOT_DIR/release"

mkdir -p "$WORK_DIR/gen" "$WORK_DIR/obj" "$WORK_DIR/dex" "$WORK_DIR/res_compiled" "$KEYS_DIR" "$RELEASE_DIR"

echo "1/6 Copying web bundle into APK assets/www..."
rm -rf "$APP_DIR/assets/www"
mkdir -p "$APP_DIR/assets/www"
cp -r "$ROOT_DIR/dist/." "$APP_DIR/assets/www/"

echo "2/6 Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$APP_DIR/res" -o "$WORK_DIR/res_compiled/res.zip"

"$BUILD_TOOLS/aapt2" link \
  -I "$ANDROID_JAR" \
  --manifest "$APP_DIR/AndroidManifest.xml" \
  -A "$APP_DIR/assets" \
  -o "$WORK_DIR/unsigned.apk" \
  --java "$WORK_DIR/gen" \
  "$WORK_DIR/res_compiled/res.zip"

echo "3/6 Compiling Java sources..."
find "$APP_DIR/java" "$WORK_DIR/gen" -name "*.java" > "$WORK_DIR/sources.txt"
javac --release 11 -classpath "$ANDROID_JAR" -d "$WORK_DIR/obj" @"$WORK_DIR/sources.txt"

echo "4/6 Converting bytecode to Dalvik DEX with d8..."
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 29 --output "$WORK_DIR/dex" $(find "$WORK_DIR/obj" -name "*.class")

echo "5/6 Packaging classes.dex & aligning APK..."
cp "$WORK_DIR/dex/classes.dex" "$WORK_DIR/classes.dex"
(cd "$WORK_DIR" && zip -q -u unsigned.apk classes.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK_DIR/unsigned.apk" "$WORK_DIR/aligned.apk"

echo "6/6 Signing APK for Meta Quest 3 / 3S / 2 / Pro..."
KEYSTORE="$KEYS_DIR/quest-release.keystore"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -alias pingvcb \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass pingvcb123 -keypass pingvcb123 \
    -dname "CN=PingVCb, OU=VR, O=PingVCb, L=Madrid, S=Madrid, C=ES" >/dev/null 2>&1
fi

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias pingvcb \
  --ks-pass pass:pingvcb123 \
  --key-pass pass:pingvcb123 \
  --out "$RELEASE_DIR/pingvcb-quest.apk" \
  "$WORK_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify "$RELEASE_DIR/pingvcb-quest.apk"

SIZE_KB=$(du -k "$RELEASE_DIR/pingvcb-quest.apk" | cut -f1)
echo "✓ Signed Meta Quest APK created: $RELEASE_DIR/pingvcb-quest.apk (${SIZE_KB} KB)"
