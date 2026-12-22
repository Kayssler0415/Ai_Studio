# 오렌지 트립토 (Orange Crypto) · Mac 빌드 및 무디버깅 폰 설치 가이드

한국 금융·뱅킹·카드 앱(토스, 카카오뱅크, 시중은행, 삼성페이 등)은 스마트폰에서 **개발자 옵션(USB 디버깅)**이 켜져 있으면 보안 정책으로 실행이 차단됩니다.  
따라서 이 가이드는 **폰에서 USB 디버깅을 절대 켜지 않고**, Mac에서 서명된 Release APK(`OrangeCrypto.apk`)를 빌드한 뒤 파일만 폰으로 옮겨 설치하는 방식으로 구성되어 있습니다.

---

## 1. Mac 사전 준비 (최초 1회)

터미널(Terminal / iTerm2)을 열고 아래 도구를 설치하세요.

```bash
# 1) Homebrew가 없다면 설치
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2) Node.js 22 및 OpenJDK 17 설치
brew install node openjdk@17
sudo ln -sfn /opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk /Library/Java/JavaVirtualMachines/openjdk-17.jdk
```

3. **Android Studio 설치**: [Android Studio 공식 사이트](https://developer.android.com/studio)에서 Mac용 설치 후 최초 실행 시 **Android SDK (API 34 이상)** 를 설치합니다.
4. `~/.zshrc`에 Android SDK 경로를 추가합니다:

```bash
echo 'export ANDROID_HOME=$HOME/Library/Android/sdk' >> ~/.zshrc
echo 'export PATH=$PATH:$ANDROID_HOME/platform-tools' >> ~/.zshrc
source ~/.zshrc
```

---

## 2. Mac에서 설치용 APK 빌드하기 (USB 디버깅 불필요)

터미널에서 아래 명령어를 실행하면 **서명된 Release APK**를 자동으로 빌드해 Mac **바탕화면(`~/Desktop/OrangeCrypto.apk`)** 에 저장하고 Finder 창을 열어줍니다.

```bash
chmod +x scripts/build-android-mac.sh
./scripts/build-android-mac.sh --apk
```

- 최초 실행 시 앱 서명용 키스토어(`orange-crypto-release.jks`) 비밀번호를 한 번 입력하면 이후부터는 자동으로 서명됩니다.
- 빌드 과정에서 프로젝트에 포함된 오렌지 트립토 앱 아이콘이 Android 런처 아이콘(`mipmap-*`)으로 자동 적용됩니다.
- Release 모드로 빌드되므로 디버그 플래그(`debuggable`)가 포함되지 않아 보안 검사에 걸리지 않습니다.

---

## 3. 폰으로 APK 옮겨 설치하기 (개발자 옵션 OFF 유지)

다음 3가지 방법 중 가장 편한 방법을 선택하세요.

### 방법 A. 같은 Wi-Fi 무선 다운로드 (케이블 불필요, 가장 빠름)
```bash
./scripts/build-android-mac.sh --serve
```
- 터미널에 표시되는 `http://192.168.x.x:8088/OrangeCrypto.apk` 주소를 Android 폰의 Chrome 브라우저에 입력하면 즉시 APK가 다운로드됩니다.
- 다운로드가 끝나면 알림창에서 파일을 탭해 설치합니다. (최초 1회 `이 출처 허용` 선택)

### 방법 B. 카카오톡 `나와의 채팅` 또는 Google Drive 이용
1. Mac 바탕화면의 `OrangeCrypto.apk`를 카카오톡 **나와의 채팅** 또는 Google Drive에 업로드합니다.
2. Android 폰에서 파일을 내려받아 탭하면 바로 설치됩니다.

### 방법 C. USB 케이블 `파일 전송(MTP)`만 사용
1. USB 디버깅은 **끈 상태**로 Mac과 폰을 연결하고, 폰 상단 알림에서 USB 용도를 **파일 전송**으로 선택합니다.
2. Mac의 `OpenMTP` 또는 `Android File Transfer`로 `OrangeCrypto.apk`를 폰의 `Download` 폴더에 복사한 뒤, 폰의 **내 파일** 앱에서 실행해 설치합니다.

---

## 4. Google Play Store 배포용 AAB 빌드

```bash
./scripts/build-android-mac.sh --aab
```
- 생성된 `dist-android/OrangeCrypto.aab` 파일을 Google Play Console에 업로드해 심사 및 배포를 진행할 수 있습니다.
