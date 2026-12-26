#!/usr/bin/env bash
# 안드로이드 설치 파일(APK)을 만든다. 준비할 것과 서명 열쇠 설명은 android/README.md
# 쓰기: KEYSTORE=열쇠.jks KEYSTORE_PASS_FILE=비밀번호.txt android/build.sh [만들 파일.apk]
set -euo pipefail
cd "$(dirname "$0")/.."

OUT=$(realpath -m "${1:-android/build/three-kingdoms.apk}")
: "${KEYSTORE:?서명 열쇠 경로가 필요해요}" "${KEYSTORE_PASS_FILE:?열쇠 비밀번호 파일 경로가 필요해요}"
PLATFORM=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
MIN_SDK=26    # 안드로이드 8
TARGET_SDK=34 # 35부터는 화면 끝까지 그리기가 강제라 상태 표시줄 자리를 따로 손봐야 한다
# 나중에 만든 것일수록 커야 덮어 깔린다 (1970년부터 센 분)
VERSION_CODE=$(($(date +%s) / 60))
VERSION_NAME=$(TZ=Asia/Seoul date +%Y.%m.%d)

B=android/build
rm -rf $B
mkdir -p $B/{assets,classes,gen} "$(dirname "$OUT")"

env -u GITHUB_PAGES npm run build
node android/prepare-web.mjs $B/assets/www

aapt package -f -m -J $B/gen -M android/AndroidManifest.xml -S android/res -A $B/assets -I "$PLATFORM" \
  --min-sdk-version $MIN_SDK --target-sdk-version $TARGET_SDK \
  --version-code $VERSION_CODE --version-name "$VERSION_NAME" -F $B/raw.apk
javac -nowarn -Xlint:-options -encoding UTF-8 -source 8 -target 8 -bootclasspath "$PLATFORM" \
  -d $B/classes $(find android/java $B/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=$MIN_SDK --output=$B/classes.dex $B/classes
(cd $B && aapt add raw.apk classes.dex >/dev/null)
zipalign -f 4 $B/raw.apk $B/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass "file:$KEYSTORE_PASS_FILE" --min-sdk-version $MIN_SDK --out "$OUT" $B/aligned.apk
apksigner verify --min-sdk-version $MIN_SDK "$OUT"
rm -f "$OUT.idsig"
echo "만들었어요: $OUT ($VERSION_NAME, $VERSION_CODE)"
