#!/bin/bash
set -euo pipefail

# ==============================================================================
# Zestiva Finder macOS One-Click Build & Install Script (Ver 1.6.0(26.12.30))
# Double-click this file in Finder to compile Swift 6, package
# "Zestiva Finder.app", create ZestivaFinder_Ver1.6.0.dmg on Desktop,
# and install into /Applications.
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

APP_DISPLAY_NAME="Zestiva Finder"
EXEC_NAME="ZestivaFinder"
TARGET_NAME="OrangeFinder"
VERSION="1.6.0"
BUILD_NUMBER="160"
BUNDLE_ID="com.zestiva.finder"

BUILD_ROOT="$SCRIPT_DIR/build"
APP_BUNDLE="$BUILD_ROOT/$APP_DISPLAY_NAME.app"
CONTENTS_DIR="$APP_BUNDLE/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"
ICONSET_DIR="$BUILD_ROOT/AppIcon.iconset"
DMG_STAGING="$BUILD_ROOT/dmg_staging"
DMG_OUTPUT="$HOME/Desktop/${EXEC_NAME}_Ver${VERSION}.dmg"

echo "============================================================"
echo "  $APP_DISPLAY_NAME Ver $VERSION(26.12.30) (macOS 14.0 Sonoma+ / Swift 6)"
echo "============================================================"
echo ""

# 0. Clear macOS quarantine attribute if newly downloaded on a fresh Mac
xattr -cr "$SCRIPT_DIR" >/dev/null 2>&1 || true

# 1. Check Swift / Xcode Command Line Tools on new Mac
if ! command -v swift >/dev/null 2>&1; then
  echo "[안내] 새 Mac에 Xcode Command Line Tools(Swift 컴파일러)가 설치되어 있지 않습니다."
  echo "지금 설치 창을 띄웁니다. 설치가 완료된 후 이 파일을 다시 실행해 주세요."
  xcode-select --install >/dev/null 2>&1 || true
  exit 1
fi

echo "[1/6] Swift 6 릴리즈 빌드 시작..."
swift build -c release

BIN_PATH="$(swift build -c release --show-bin-path)"
BUILT_BINARY="$BIN_PATH/$TARGET_NAME"

if [ ! -f "$BUILT_BINARY" ]; then
  echo "[오류] 빌드된 실행 파일을 찾을 수 없습니다: $BUILT_BINARY"
  exit 1
fi

echo "[2/6] .app 번들 구조 생성 중..."
rm -rf "$APP_BUNDLE" "$ICONSET_DIR" "$DMG_STAGING"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR" "$ICONSET_DIR" "$DMG_STAGING"

cp "$BUILT_BINARY" "$MACOS_DIR/$EXEC_NAME"
chmod +x "$MACOS_DIR/$EXEC_NAME"

# Copy PNG resources directly into Contents/Resources
for RES_FILE in FinderLogo.png BrandIcon.png AppIcon.png; do
  if [ -f "$SCRIPT_DIR/OrangeFinder/Resources/$RES_FILE" ]; then
    cp "$SCRIPT_DIR/OrangeFinder/Resources/$RES_FILE" "$RESOURCES_DIR/$RES_FILE"
  fi
done

# Copy SwiftPM resource bundle if generated
if [ -d "$BIN_PATH/${TARGET_NAME}_${TARGET_NAME}.bundle" ]; then
  cp -R "$BIN_PATH/${TARGET_NAME}_${TARGET_NAME}.bundle" "$RESOURCES_DIR/"
fi

echo "[3/6] AppIcon.png -> macOS .icns 아이콘 변환 중..."
SOURCE_ICON="$SCRIPT_DIR/OrangeFinder/Resources/AppIcon.png"
if [ -f "$SOURCE_ICON" ]; then
  sips -z 16 16     "$SOURCE_ICON" --out "$ICONSET_DIR/icon_16x16.png"      >/dev/null
  sips -z 32 32     "$SOURCE_ICON" --out "$ICONSET_DIR/icon_16x16@2x.png"   >/dev/null
  sips -z 32 32     "$SOURCE_ICON" --out "$ICONSET_DIR/icon_32x32.png"      >/dev/null
  sips -z 64 64     "$SOURCE_ICON" --out "$ICONSET_DIR/icon_32x32@2x.png"   >/dev/null
  sips -z 128 128   "$SOURCE_ICON" --out "$ICONSET_DIR/icon_128x128.png"    >/dev/null
  sips -z 256 256   "$SOURCE_ICON" --out "$ICONSET_DIR/icon_128x128@2x.png" >/dev/null
  sips -z 256 256   "$SOURCE_ICON" --out "$ICONSET_DIR/icon_256x256.png"    >/dev/null
  sips -z 512 512   "$SOURCE_ICON" --out "$ICONSET_DIR/icon_256x256@2x.png" >/dev/null
  sips -z 512 512   "$SOURCE_ICON" --out "$ICONSET_DIR/icon_512x512.png"    >/dev/null
  sips -z 1024 1024 "$SOURCE_ICON" --out "$ICONSET_DIR/icon_512x512@2x.png" >/dev/null
  iconutil -c icns "$ICONSET_DIR" -o "$RESOURCES_DIR/AppIcon.icns"
fi

echo "[4/6] Info.plist 및 로컬 서명 적용 중..."
cat > "$CONTENTS_DIR/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleDevelopmentRegion</key>
    <string>ko</string>
    <key>CFBundleDisplayName</key>
    <string>$APP_DISPLAY_NAME</string>
    <key>CFBundleExecutable</key>
    <string>$EXEC_NAME</string>
    <key>CFBundleIconFile</key>
    <string>AppIcon</string>
    <key>CFBundleIdentifier</key>
    <string>$BUNDLE_ID</string>
    <key>CFBundleInfoDictionaryVersion</key>
    <string>6.0</string>
    <key>CFBundleName</key>
    <string>$APP_DISPLAY_NAME</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>$VERSION</string>
    <key>CFBundleVersion</key>
    <string>$BUILD_NUMBER</string>
    <key>LSMinimumSystemVersion</key>
    <string>14.0</string>
    <key>LSUIElement</key>
    <false/>
    <key>NSHighResolutionCapable</key>
    <true/>
    <key>NSPrincipalClass</key>
    <string>NSApplication</string>
    <key>NSRemovableVolumesUsageDescription</key>
    <string>외장 하드 드라이브(NTFS, exFAT, FAT32, BitLocker) 탐색 및 파일 전송을 위해 이동식 볼륨 접근 권한이 필요합니다.</string>
    <key>NSSupportsAutomaticTermination</key>
    <false/>
    <key>NSSupportsSuddenTermination</key>
    <false/>
    <key>NSUserNotificationAlertStyle</key>
    <string>alert</string>
</dict>
</plist>
EOF

codesign --force --deep --sign - "$APP_BUNDLE" >/dev/null 2>&1 || true

echo "[5/6] /Applications/$APP_DISPLAY_NAME.app 설치 및 바탕화면 DMG 생성 중..."
rm -rf "/Applications/$APP_DISPLAY_NAME.app" "/Applications/OrangeFinder.app"
cp -R "$APP_BUNDLE" "/Applications/$APP_DISPLAY_NAME.app"

cp -R "$APP_BUNDLE" "$DMG_STAGING/$APP_DISPLAY_NAME.app"
ln -s /Applications "$DMG_STAGING/Applications"
if [ -f "$RESOURCES_DIR/AppIcon.icns" ]; then
  cp "$RESOURCES_DIR/AppIcon.icns" "$DMG_STAGING/.VolumeIcon.icns"
  SetFile -a C "$DMG_STAGING" >/dev/null 2>&1 || true
fi
rm -f "$DMG_OUTPUT"
hdiutil create -volname "$APP_DISPLAY_NAME" -srcfolder "$DMG_STAGING" -ov -format UDZO "$DMG_OUTPUT" >/dev/null

# Apply new AppIcon directly to the .app, .dmg, and .command files in Finder + refresh macOS icon caches
if [ -f "$SOURCE_ICON" ]; then
  swift -e '
  import AppKit
  let args = CommandLine.arguments
  if args.count > 2, let img = NSImage(contentsOfFile: args[1]) {
      for target in args.dropFirst(2) {
          _ = NSWorkspace.shared.setIcon(nil, forFile: target, options: [])
          let ok = NSWorkspace.shared.setIcon(img, forFile: target, options: [])
          if !ok {
              fputs("[경고] 아이콘 설정 실패: \(target)\n", stderr)
          }
      }
  }
  ' "$SOURCE_ICON" "/Applications/$APP_DISPLAY_NAME.app" "$DMG_OUTPUT" "$SCRIPT_DIR/Install_ZestivaFinder.command" || true
fi

touch "/Applications/$APP_DISPLAY_NAME.app"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister \
  -f -R -trusted "/Applications/$APP_DISPLAY_NAME.app" >/dev/null 2>&1 || true
killall Dock iconservicesagent >/dev/null 2>&1 || true

echo "[6/6] 완료! $APP_DISPLAY_NAME 실행 중..."
echo ""
echo "  - 설치 경로: /Applications/$APP_DISPLAY_NAME.app"
echo "  - 배포 DMG : $DMG_OUTPUT"
echo ""

open "/Applications/$APP_DISPLAY_NAME.app"
