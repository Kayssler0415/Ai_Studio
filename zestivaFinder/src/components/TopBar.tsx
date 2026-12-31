import React from 'react';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  PauseCircle,
} from 'lucide-react';
import { AppView, SyncState } from '../types/finder';

interface TopBarProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  syncState: SyncState;
  activeSpeedMBps: number;
  isExternalConnected: boolean;
  activeJobCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  syncState,
  activeSpeedMBps,
  isExternalConnected,
  activeJobCount,
}) => {
  const renderSyncIcon = () => {
    switch (syncState) {
      case 'syncing':
        return (
          <button
            type="button"
            onClick={() => onSelectView('monitor')}
            title="실시간 전송 진행 중 (클릭하여 전송 모니터 열기)"
            className="flex items-center gap-1.5 text-xs font-medium text-orange-400 hover:text-orange-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-orange-400" />
            <span className="font-mono-tabular">
              {activeSpeedMBps.toFixed(1)} MB/s
            </span>
          </button>
        );
      case 'paused':
        return (
          <button
            type="button"
            onClick={() => onSelectView('monitor')}
            title="전송이 일시정지됨 (클릭하여 전송 모니터 열기)"
            className="flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PauseCircle className="w-3.5 h-3.5 text-amber-400" />
            <span>일시정지 ({activeJobCount})</span>
          </button>
        );
      case 'error':
        return (
          <button
            type="button"
            onClick={() => onSelectView('monitor')}
            title="대용량 파일 전송 오류 발생 — 클릭하여 확인"
            className="flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
            <span>오류 감지</span>
          </button>
        );
      case 'completed':
        return (
          <button
            type="button"
            onClick={() => onSelectView('monitor')}
            title="모든 파일 전송 완료"
            className="flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>전송 완료</span>
          </button>
        );
      default:
        return (
          <button
            type="button"
            onClick={() => onSelectView('monitor')}
            title={
              isExternalConnected
                ? '드라이브 연결됨 · 실시간 전송 대기'
                : '외장 하드 연결 대기 중'
            }
            className="flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
            <span>{isExternalConnected ? '대기' : '미연결'}</span>
          </button>
        );
    }
  };

  const navItems: { id: AppView; label: string }[] = [
    { id: 'explorer', label: '듀얼 탐색기' },
    { id: 'monitor', label: '전송 모니터' },
    { id: 'logs', label: '전송 기록' },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#181B22] border-b border-slate-800 px-5 h-[40px] flex items-center justify-between gap-8">
      {/* Zone 1: Brand Logo + Title */}
      <button
        type="button"
        onClick={() => onSelectView('explorer')}
        aria-label="Zestiva Finder 홈"
        className="flex items-center shrink-0 cursor-pointer outline-none focus:outline-none focus-visible:outline-none"
      >
        <img
          src="/assets/aistudio/Title_Finder_217a2608.png"
          alt="Zestiva Finder"
          className="h-[20px] w-auto object-contain block select-none"
        />
      </button>

      {/* Zone 2: Navigation Links */}
      <nav
        aria-label="주 메뉴"
        className="hidden md:flex items-center gap-7 h-full text-xs font-medium"
      >
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`relative h-full flex items-center text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none ${
                isActive
                  ? 'text-white font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-orange-500" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Real-time Transfer Status Action */}
      <div className="flex items-center gap-4 shrink-0">{renderSyncIcon()}</div>
    </header>
  );
};
