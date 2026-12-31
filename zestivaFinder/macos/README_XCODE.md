# Zestiva Finder for macOS (Swift 6 / SwiftUI / macOS 14.0 Sonoma+)

**Version:** `Ver 1.6.0(26.12.30)`  
**Target OS:** macOS 14.0 (Sonoma) 이상  
**Language Mode:** Swift 6 (Strict Concurrency)

---

## 1. 원클릭 빌드 및 설치 (새 Mac 기준)

1. 새 Mac에 Xcode Command Line Tools가 없다면 터미널에서 먼저 설치합니다:
   ```bash
   xcode-select --install
   ```
2. `macos/Install_ZestivaFinder.command` 파일에 최초 1회 실행 권한을 부여하고 실행합니다:
   ```bash
   cd macos
   chmod +x Install_ZestivaFinder.command
   ./Install_ZestivaFinder.command
   ```
   *(이후부터는 Finder에서 `Install_ZestivaFinder.command`를 **더블클릭**만 해도 바로 빌드·설치됩니다.)*

실행 시 아래 작업이 자동으로 진행됩니다:
- Swift 6 릴리즈 빌드 (`swift build -c release`)
- `AppIcon.png` → `.icns` 자동 변환 및 `FinderLogo.png` 포함 `Zestiva Finder.app` 번들 생성
- `/Applications/Zestiva Finder.app` 자동 설치 및 실행
- 바탕화면에 `ZestivaFinder_Ver1.6.0.dmg` 설치 이미지 생성

---

## 2. 터미널 직접 실행 (Swift Package Manager)

```bash
cd macos
swift build -c release
swift run
```

---

## 3. Windows NTFS 쓰기 및 BitLocker 암호화 드라이브 지원

macOS는 기본적으로 NTFS 쓰기와 Windows BitLocker 잠금 해제를 기본 제공하지 않습니다.  
새 Mac에서 NTFS 쓰기(`ntfs-3g-mac`)와 BitLocker 복호화(`dislocker-mac`)를 Homebrew로 설치하려면 선행 패키지인 **macFUSE**를 먼저 설치해야 합니다:

```bash
brew install --cask macfuse
brew install gromgit/fuse/ntfs-3g-mac
brew install gromgit/fuse/dislocker-mac
```

*(macFUSE 설치 후 `시스템 설정 → 개인정보 보호 및 보안`에서 시스템 확장 허용 및 재시동이 필요할 수 있습니다. 일반 NTFS 읽기/exFAT/APFS/앱 빌드만 사용한다면 위 패키지 없이도 Zestiva Finder가 정상 동작합니다.)*
