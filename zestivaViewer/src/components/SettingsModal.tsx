import React, { useEffect } from 'react';
import { X, Settings, Trash2, CheckCircle2, Info, Tag } from 'lucide-react';
import { DeleteConfirmMode } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  deleteMode: DeleteConfirmMode;
  onChangeDeleteMode: (mode: DeleteConfirmMode) => void;
  showFormatBadge: boolean;
  onChangeShowFormatBadge: (show: boolean) => void;
}

const DELETE_OPTIONS: {
  value: DeleteConfirmMode;
  title: string;
  badge?: string;
  description: string;
}[] = [
  {
    value: 'instant',
    title: '확인 없이 즉시 삭제',
    badge: '기본값',
    description:
      'Del 키를 누르는 즉시 확인 창 없이 OS 휴지통으로 이동합니다. 실수해도 휴지통에서 복구할 수 있어 빠른 정리에 적합합니다.',
  },
  {
    value: 'inline',
    title: '인라인 다크 확인창 사용',
    description:
      '앱 내부 다크 팝업으로 한 번 더 확인합니다. Enter 키로 삭제, Esc 키로 취소가 가능해 키보드만으로 안전하게 작업할 수 있습니다.',
  },
  {
    value: 'native',
    title: '시스템 기본 확인창 사용',
    description:
      'OS 및 브라우저 기본 확인 대화상자(확인 / 취소)를 띄워 삭제 여부를 묻습니다.',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  deleteMode,
  onChangeDeleteMode,
  showFormatBadge,
  onChangeShowFormatBadge,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-12 border-b border-neutral-800 px-4 flex items-center justify-between text-neutral-200">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-orange-400" />
            <span className="font-semibold text-sm">Zestive Viewer 환경 설정</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors"
            title="닫기 (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 overflow-y-auto max-h-[70vh] text-xs">
          {/* Thumbnail Display Options */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-neutral-200 font-semibold text-sm">
              <Tag className="w-4 h-4 text-orange-400" />
              <span>썸네일 표시 옵션</span>
            </div>

            <button
              type="button"
              onClick={() => onChangeShowFormatBadge(!showFormatBadge)}
              className={`w-full text-left p-3.5 rounded-lg border transition-all flex items-center justify-between gap-4 ${
                showFormatBadge
                  ? 'bg-orange-500/10 border-orange-500/50'
                  : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 hover:bg-neutral-800/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-semibold text-xs ${
                      showFormatBadge ? 'text-orange-400' : 'text-neutral-200'
                    }`}
                  >
                    썸네일 우측 상단 포맷 배지 표시 (JPG / PNG / PSD 등)
                  </span>
                  <span className="px-1.5 py-0.5 text-[10px] rounded bg-neutral-800 text-neutral-300 border border-neutral-700 font-medium">
                    기본값: 켜짐
                  </span>
                </div>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  끄면 사진 우측 상단에 확장자 배지를 띄우지 않아, 실제 사진 감상 시 모서리가 가리지 않고 깔끔하게 보입니다.
                </p>
              </div>

              {/* Toggle Switch */}
              <div
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  showFormatBadge ? 'bg-orange-500 justify-end' : 'bg-neutral-700 justify-start'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-white shadow-sm" />
              </div>
            </button>
          </div>

          <div className="border-t border-neutral-800/80" />

          {/* Delete Behavior Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-neutral-200 font-semibold text-sm">
              <Trash2 className="w-4 h-4 text-orange-400" />
              <span>파일 삭제 확인 방식 (Del 키)</span>
            </div>
            <p className="text-neutral-400 text-[11px] leading-relaxed">
              상세보기(전체화면) 및 파일 목록에서 <span className="font-mono text-neutral-200">Del</span> 키로 이미지를 삭제할 때의 동작을 선택합니다.
            </p>

            <div className="space-y-2 pt-1">
              {DELETE_OPTIONS.map((opt) => {
                const isSelected = deleteMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeDeleteMode(opt.value)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-all flex items-start gap-3 ${
                      isSelected
                        ? 'bg-orange-500/10 border-orange-500/60 shadow-sm'
                        : 'bg-neutral-950/60 border-neutral-800 hover:border-neutral-700 hover:bg-neutral-800/40'
                    }`}
                  >
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'border-orange-500 bg-orange-500 text-white'
                          : 'border-neutral-600 bg-neutral-900'
                      }`}
                    >
                      {isSelected && <CheckCircle2 className="w-3 h-3" />}
                    </div>

                    <div className="flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-semibold text-xs ${
                            isSelected ? 'text-orange-400' : 'text-neutral-200'
                          }`}
                        >
                          {opt.title}
                        </span>
                        {opt.badge && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-orange-500/20 text-orange-300 border border-orange-500/30 font-medium">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-400 leading-relaxed">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Info Note */}
          <div className="p-3 rounded-lg bg-neutral-950/80 border border-neutral-800 text-neutral-400 text-[11px] flex items-start gap-2 leading-relaxed">
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p>
                <span className="text-neutral-200 font-medium">상세보기 연속 삭제 안내:</span>{' '}
                삭제 시 다음 이미지로 자동 전환되며, 마지막 이미지를 삭제하면 첫 번째(1번) 이미지로 순환합니다.
              </p>
              <p>
                <span className="text-neutral-200 font-medium">기본 이미지 뷰어 연결 (OS 정책상 1회 지정 필요):</span>{' '}
                <span className="text-neutral-300">macOS</span>는 이미지 선택 → <span className="font-mono text-neutral-200">Cmd+I</span>(정보 가져오기) → 다음으로 열기에서 <span className="text-orange-400">Zestive Viewer</span> 선택 후 <span className="text-neutral-200">[모두 변경...]</span> 클릭 /{' '}
                <span className="text-neutral-300">Windows</span>는 이미지 우클릭 → 연결 프로그램 → <span className="text-orange-400">Zestive Viewer</span> 선택 후 <span className="text-neutral-200">[항상]</span> 클릭
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 border-t border-neutral-800 px-6 flex items-center justify-between bg-neutral-950">
          <span className="text-[11px] text-neutral-500">설정은 즉시 자동 저장됩니다.</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
};
