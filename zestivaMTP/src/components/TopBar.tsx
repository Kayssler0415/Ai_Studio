import React from 'react';
import { Download, Moon, Sun } from 'lucide-react';

interface TopBarProps {
  onDownloadPackage: () => void;
  isDownloading: boolean;
  themeMode: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  onDownloadPackage,
  isDownloading,
  themeMode,
  onToggleTheme,
}) => {
  const isDark = themeMode === 'dark';

  return (
    <header
      className={`sticky top-0 z-30 border-b backdrop-blur-sm transition-colors ${
        isDark
          ? 'border-slate-800 bg-slate-900/95'
          : 'border-slate-200 bg-white/95'
      }`}
    >
      <div className="mx-auto grid h-10 max-w-[1320px] grid-cols-3 items-center gap-4 px-6">
        <div className="flex items-center whitespace-nowrap justify-self-start">
          <img
            src="/assets/aistudio/_title_MTP_5f6aad81.png"
            alt="Zestiva MTP"
            draggable={false}
            className="h-[18px] w-auto object-contain select-none pointer-events-none"
          />
        </div>

        <div
          className={`justify-self-center text-center text-[13px] font-semibold tracking-tight whitespace-nowrap ${
            isDark ? 'text-slate-200' : 'text-slate-800'
          }`}
        >
          Welcome to Zestiva
        </div>

        <div className="justify-self-end flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? '라이트 모드로 전환' : '다크 모드로 전환'}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            )}
            <span>{isDark ? '라이트' : '다크'}</span>
          </button>

          <button
            type="button"
            onClick={onDownloadPackage}
            disabled={isDownloading}
            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-orange-700 active:bg-orange-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 focus-visible:ring-offset-2"
          >
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isDownloading ? '패키지 생성 중...' : 'Mac 설치 패키지 (.zip)'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
