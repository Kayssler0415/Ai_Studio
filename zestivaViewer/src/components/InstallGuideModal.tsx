import React, { useState } from 'react';
import { X, Download, Monitor, Package, Copy, Check, Terminal, ShieldCheck } from 'lucide-react';

interface InstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInstallPWA?: () => void;
  isPWAInstallable?: boolean;
}

export const InstallGuideModal: React.FC<InstallGuideModalProps> = ({
  isOpen,
  onClose,
  onInstallPWA,
  isPWAInstallable,
}) => {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'pwa' | 'electron'>('electron');

  if (!isOpen) return null;

  const copyToClipboard = (text: string, index: number) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const electronBuildCommands = `# [macOS Apple Silicon 원클릭 빌드]
# Finder에서 build-mac.command 더블클릭 또는 터미널에서:
./build-mac.command

# [수동 빌드 명령어 (macOS / Windows 공용)]
# 1. 의존성 설치 (최초 1회)
npm install --legacy-peer-deps

# 2-A. macOS Apple Silicon (DMG / ZIP) 빌드
npm run build:mac

# 2-B. Windows Setup.exe + Portable.exe 빌드
npm run build:win`;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 select-none animate-in fade-in duration-150">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-2xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="h-12 border-b border-neutral-800 px-4 flex items-center justify-between text-neutral-200">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-orange-400" />
            <span className="font-semibold text-sm">Zestive Viewer 설치 및 빌드 가이드</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="px-6 pt-4 pb-2 flex items-center gap-2 border-b border-neutral-800 bg-neutral-950/60">
          <button
            onClick={() => setActiveTab('electron')}
            className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'electron'
                ? 'bg-orange-500 text-white font-semibold'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>데스크톱 빌드 (macOS / Windows)</span>
          </button>
          <button
            onClick={() => setActiveTab('pwa')}
            className={`px-3 py-1.5 text-xs rounded-md font-medium transition-colors flex items-center gap-1.5 ${
              activeTab === 'pwa'
                ? 'bg-orange-500 text-white font-semibold'
                : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>웹 즉시 설치 (PWA)</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 overflow-y-auto max-h-[60vh] text-xs text-neutral-300 space-y-4">
          {activeTab === 'pwa' ? (
            <div className="space-y-4">
              <div className="p-3.5 bg-neutral-950 rounded-lg border border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-orange-400 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4" />
                  <span>별도 컴파일 없이 즉시 데스크톱 앱으로 사용하기</span>
                </div>
                <p className="text-neutral-400 leading-relaxed">
                  Zestive Viewer는 <strong>PWA (Progressive Web App)</strong> 표준을 지원합니다.
                  브라우저 주소창 없이 독립 앱 창으로 실행할 수 있습니다.
                </p>
              </div>

              <div className="space-y-2">
                <span className="font-semibold text-neutral-200">설치 방법:</span>
                <ol className="list-decimal list-inside space-y-1.5 text-neutral-400">
                  <li>
                    현재 브라우저(Chrome / Edge) 주소창 우측의 <strong>[앱 설치 아이콘]</strong> 또는
                    아래 <strong>[지금 앱으로 설치]</strong> 버튼을 클릭합니다.
                  </li>
                  <li>확인 시 바탕화면 및 응용 프로그램 목록에 <strong>Zestive Viewer</strong> 바로가기가 생성됩니다.</li>
                </ol>
              </div>

              {onInstallPWA && (
                <button
                  onClick={onInstallPWA}
                  className="w-full py-2.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-md transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>지금 데스크톱 앱으로 즉시 설치하기</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-neutral-400 leading-relaxed">
                macOS(Apple Silicon <code className="text-orange-300">arm64</code>)용 <strong>.dmg / .zip</strong> 및
                Windows용 <strong>Setup.exe / Portable.exe</strong> 설치 파일을 직접 빌드하는 방법입니다.
              </p>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-neutral-300 font-semibold">원클릭 및 터미널 실행 명령어:</span>
                  <button
                    onClick={() => copyToClipboard(electronBuildCommands, 1)}
                    className="flex items-center gap-1 text-[11px] text-orange-400 hover:text-orange-300 transition-colors"
                  >
                    {copiedIndex === 1 ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedIndex === 1 ? '복사됨!' : '명령어 전체 복사'}</span>
                  </button>
                </div>

                <pre className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 font-mono text-[11px] text-neutral-300 overflow-x-auto leading-relaxed">
                  {electronBuildCommands}
                </pre>
              </div>

              <div className="p-3 bg-neutral-950 rounded-lg border border-neutral-800 space-y-1.5">
                <span className="text-neutral-200 font-semibold">빌드 결과물 생성 위치 (`dist-electron/`):</span>
                <ul className="list-disc list-inside text-neutral-400 space-y-1">
                  <li>
                    <strong className="text-orange-300">Zestive_Viewer_2.2.3_mac_arm64.dmg</strong> : macOS Apple Silicon 설치 이미지
                  </li>
                  <li>
                    <strong className="text-orange-300">Zestive_Viewer_2.2.3_Setup.exe</strong> : Windows 설치형 마법사 (NSIS)
                  </li>
                  <li>
                    <strong className="text-orange-300">Zestive_Viewer_2.2.3_Portable.exe</strong> : Windows 무설치 단독 포터블
                  </li>
                </ul>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="h-12 border-t border-neutral-800 px-6 flex items-center justify-end bg-neutral-950">
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-neutral-800 hover:bg-neutral-700 text-white transition-colors"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
};
