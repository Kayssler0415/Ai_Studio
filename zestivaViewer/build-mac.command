#!/bin/bash
set -e

# Finder에서 더블클릭 실행 시 Homebrew / Node 공식 패키지 경로 인식 보강
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

# 스크립트가 위치한 프로젝트 루트 폴더로 이동
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo "  Zestive Viewer - macOS (Apple Silicon) 원클릭 빌드"
echo "=================================================="
echo ""

# 1. Xcode Command Line Tools 확인
if ! xcode-select -p >/dev/null 2>&1; then
  echo "[안내] Xcode Command Line Tools가 설치되어 있지 않습니다."
  echo "설치 팝업이 열리면 [설치]를 누르고 완료 후 다시 실행해 주세요."
  xcode-select --install || true
  echo ""
  read -p "엔터 키를 누르면 창이 닫힙니다..."
  exit 1
fi

# 2. Node.js / npm 설치 확인
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[오류] Node.js가 설치되어 있지 않습니다."
  echo "https://nodejs.org 에서 macOS용 LTS(.pkg) 설치 후 다시 실행해 주세요."
  echo "(Homebrew 사용 시: brew install node)"
  echo ""
  read -p "엔터 키를 누르면 창이 닫힙니다..."
  exit 1
fi

echo "[1/4] 환경 확인 완료: Node $(node -v) / npm $(npm -v)"

# 3. 의존성 패키지 자동 설치 (미설치 또는 electron-builder 누락 시)
if [ ! -d "node_modules" ] || [ ! -f "node_modules/.bin/electron-builder" ] || [ ! -f "node_modules/.bin/vite" ]; then
  echo "[2/4] 필수 패키지 설치 중... (최초 1회 1~2분 소요될 수 있습니다)"
  npm install --legacy-peer-deps
else
  echo "[2/4] 패키지 설치 확인 완료 (건너뜀)"
fi

# 4. 웹 번들 및 macOS(arm64) 앱 패키징
echo "[3/4] Zestive Viewer (Apple Silicon arm64) 빌드 시작..."
npm run build:mac

# 5. 로컬 실행 시 Gatekeeper 격리 속성 제거 (선택적 편의 처리)
APP_PATH="dist-electron/mac-arm64/Zestive Viewer.app"
if [ -d "$APP_PATH" ]; then
  echo "[4/4] 로컬 실행 편의용 Gatekeeper 속성 정리 중..."
  xattr -cr "$APP_PATH" >/dev/null 2>&1 || true
fi

echo ""
echo "=================================================="
echo "  빌드 완료! dist-electron 폴더를 엽니다."
echo "=================================================="
open "dist-electron"

echo ""
read -p "엔터 키를 누르면 창이 닫힙니다..."
