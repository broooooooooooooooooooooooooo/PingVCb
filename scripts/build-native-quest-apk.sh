#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(pwd)"
ANDROID_SDK="${ANDROID_HOME:-/opt/android-sdk}"
NDK_DIR="$ANDROID_SDK/ndk/26.3.11579264"
BUILD_TOOLS="$ANDROID_SDK/build-tools/35.0.0"
ANDROID_JAR="$ANDROID_SDK/platforms/android-34/android.jar"

NATIVE_DIR="$ROOT_DIR/native-quest"
WORK_DIR="$NATIVE_DIR/build"
KEYS_DIR="$ROOT_DIR/.keys"
RELEASE_DIR="$ROOT_DIR/release"

mkdir -p "$WORK_DIR/cmake" "$WORK_DIR/res_compiled" "$WORK_DIR/gen" "$WORK_DIR/obj" "$WORK_DIR/dex" "$WORK_DIR/apk_stage/lib/arm64-v8a" "$RELEASE_DIR"

echo "1/6 Compiling native C++ OpenXR + GLES 3.1 engine (arm64-v8a)..."
cmake -S "$NATIVE_DIR/cpp" -B "$WORK_DIR/cmake" -G Ninja \
  -DCMAKE_TOOLCHAIN_FILE="$NDK_DIR/build/cmake/android.toolchain.cmake" \
  -DANDROID_ABI=arm64-v8a \
  -DANDROID_PLATFORM=android-32 \
  -DANDROID_STL=c++_shared \
  -DCMAKE_BUILD_TYPE=Release
cmake --build "$WORK_DIR/cmake" --parallel

echo "2/6 Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$ROOT_DIR/android/app/src/main/res" -o "$WORK_DIR/res_compiled/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -I "$ANDROID_JAR" \
  --manifest "$NATIVE_DIR/AndroidManifest.xml" \
  -o "$WORK_DIR/unsigned.apk" \
  --java "$WORK_DIR/gen" \
  "$WORK_DIR/res_compiled/res.zip"

echo "3/6 Compiling native Java JNI bridge (MainActivity, CrossPlayClient, SoundSynth)..."
find "$NATIVE_DIR/java" "$WORK_DIR/gen" -name "*.java" > "$WORK_DIR/sources.txt"
javac --release 11 -classpath "$ANDROID_JAR" -d "$WORK_DIR/obj" @"$WORK_DIR/sources.txt"

echo "4/6 Converting Java bytecode to DEX with d8..."
"$BUILD_TOOLS/d8" --lib "$ANDROID_JAR" --min-api 32 --output "$WORK_DIR/dex" $(find "$WORK_DIR/obj" -name "*.class")

echo "5/6 Packaging classes.dex & arm64-v8a native libraries (OpenXR + Horizon SDK)..."
cp "$WORK_DIR/dex/classes.dex" "$WORK_DIR/apk_stage/classes.dex"
cp "$WORK_DIR/cmake/libpingvcb_vr.so" "$WORK_DIR/apk_stage/lib/arm64-v8a/libpingvcb_vr.so"
cp "$NATIVE_DIR/third_party/openxr/extracted/prefab/modules/openxr_loader/libs/android.arm64-v8a/libopenxr_loader.so" \
   "$WORK_DIR/apk_stage/lib/arm64-v8a/libopenxr_loader.so"
cp "$NDK_DIR/toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/aarch64-linux-android/libc++_shared.so" \
   "$WORK_DIR/apk_stage/lib/arm64-v8a/libc++_shared.so"

# Include Meta Horizon Platform SDK loader if cached
OVR_LOADER="$ROOT_DIR/quest-twa/app/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib/arm64-v8a/libovrplatformloader.so"
if [ -f "$OVR_LOADER" ]; then
  cp "$OVR_LOADER" "$WORK_DIR/apk_stage/lib/arm64-v8a/libovrplatformloader.so"
fi

# Add classes.dex and uncompressed page-aligned .so files
(cd "$WORK_DIR/apk_stage" && zip -q -u "$WORK_DIR/unsigned.apk" classes.dex && zip -q -0 -u "$WORK_DIR/unsigned.apk" lib/arm64-v8a/*.so)

echo "6/6 Zipaligning & signing Native Meta Quest VR APK..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$WORK_DIR/unsigned.apk" "$WORK_DIR/aligned.apk"

KEYSTORE="$KEYS_DIR/quest-release.keystore"
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias pingvcb \
  --ks-pass pass:pingvcb123 \
  --key-pass pass:pingvcb123 \
  --out "$RELEASE_DIR/pingvcb-quest.apk" \
  "$WORK_DIR/aligned.apk"

"$BUILD_TOOLS/apksigner" verify "$RELEASE_DIR/pingvcb-quest.apk"

SIZE_KB=$(du -k "$RELEASE_DIR/pingvcb-quest.apk" | cut -f1)
echo "✓ Native OpenXR Meta Quest VR APK built & signed: $RELEASE_DIR/pingvcb-quest.apk (${SIZE_KB} KB)"
