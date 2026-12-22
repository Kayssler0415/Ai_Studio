import React from 'react';
import { Keyboard, Minus, Square, X, Settings } from 'lucide-react';

interface TitleBarProps {
  onOpenShortcuts: () => void;
  onOpenSettings: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  onOpenShortcuts,
  onOpenSettings,
}) => {
  return (
    <header className="h-10 bg-neutral-950 border-b border-neutral-800 text-neutral-200 flex items-center justify-between px-3 select-none shrink-0">
      {/* Left: Brand Identity */}
      <div className="flex items-center gap-3">
        <img
          src="./assets/aistudio/title_Viewer_e3aaa278.png"
          alt="ZESTIVA Viewer"
          className="h-[17px] w-auto object-contain select-none pointer-events-none shrink-0"
        />
        <span className="text-neutral-700 hidden sm:inline">|</span>
        <span className="text-xs text-neutral-400 font-normal hidden sm:inline">
          초고속 맥 & 윈도우 이미지 뷰어 스튜디오
        </span>
      </div>

      {/* Right: Settings, Shortcuts & Window Controls */}
      <div className="flex items-center gap-1.5">
        {/* Settings Button */}
        <button
          onClick={onOpenSettings}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-neutral-300 hover:text-white hover:bg-neutral-800/80 rounded transition-colors"
          title="환경 설정 (삭제 방식 등)"
        >
          <Settings className="w-3.5 h-3.5 text-neutral-400" />
          <span>설정</span>
        </button>

        {/* Shortcuts Button */}
        <button
          onClick={onOpenShortcuts}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-neutral-300 hover:text-white hover:bg-neutral-800/80 rounded transition-colors"
          title="단축키 안내 및 설정"
        >
          <Keyboard className="w-3.5 h-3.5 text-neutral-400" />
          <span>단축키</span>
        </button>

        <span className="w-px h-3.5 bg-neutral-800 mx-1" />

        {/* Windows Window Controls */}
        <div className="flex items-center">
          <button
            className="w-8 h-8 flex items-center justify-center text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded transition-colors"
            title="최소화"
            onClick={() => {
              if (window.electronAPI?.minimizeWindow) {
                window.electronAPI.minimizeWindow();
              } else {
                window.blur();
              }
            }}
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            className="w-8 h-8 flex items-center justify-center text-neutral-400 hover:text-white hover:bg-neutral-800/60 rounded transition-colors"
            title="최대화"
            onClick={() => {
              if (window.electronAPI?.toggleMaximizeWindow) {
                window.electronAPI.toggleMaximizeWindow();
              } else if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            className="w-8 h-8 flex items-center justify-center text-neutral-400 hover:text-white hover:bg-red-600 rounded transition-colors"
            title="닫기"
            onClick={() => {
              if (window.electronAPI?.closeWindow) {
                window.electronAPI.closeWindow();
              } else if (window.confirm('Zestive Viewer를 종료하시겠습니까?')) {
                window.close();
              }
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
