# 안드로이드 앱

웹 게임을 안에 담은 설치 파일(APK)을 만든다. 구글 안드로이드 SDK 없이 우분투 꾸러미만 쓴다.

```bash
sudo apt-get install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk-headless
npm ci
KEYSTORE=release.jks KEYSTORE_PASS_FILE=password.txt android/build.sh three-kingdoms.apk
```

- **서명 열쇠**: 저장소는 공개라 열쇠를 넣지 않는다. 같은 열쇠로 서명해야 전에 깐 앱 위에 덮어 깔리고 저장한 판이 남는다. 잃어버리면 앱을 지우고 새로 깔아야 한다.
- **버전 번호**는 만든 시각으로 저절로 오른다.
- `MainActivity.java`: 화면 가득 띄우기, 앱 안의 파일 주기, 뒤로 가기, 저장 파일 내보내기·불러오기.
- `prepare-web.mjs`: 인터넷 글꼴을 앱 안의 글꼴로 바꾼다.
- 아이콘(`res/drawable-nodpi/icon.png`)은 시작 화면 그림에서 잘랐다. 가운데 2/3만 늘 보인다.
