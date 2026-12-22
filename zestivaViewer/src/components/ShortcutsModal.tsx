import React, { useState } from 'react';
import { X, Keyboard, RotateCcw, Check } from 'lucide-react';
import { ShortcutKey } from '../types';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_SHORTCUTS: ShortcutKey[] = [
  { key: 'Enter / Space', label: '열기/닫기', description: '선택한 사진을 고화질 뷰어로 열기 또는 닫기', category: '보기' },
  { key: '← / →', label: '이전 / 다음', description: '이전 사진 또는 다음 사진으로 이동', category: '탐색' },
  { key: '+ / -', label: '확대 / 축소', description: '썸네일 크기 또는 뷰어 줌 레벨 조절', category: '보기' },
  { key: '0', label: '100% 원본', description: '이미지 1:1 픽셀 원본 크기로 보기', category: '보기' },
  { key: 'R', label: '90° 회전', description: '시계 방향으로 90도 회전', category: '편집/도구' },
  { key: 'F', label: '전체화면', description: '윈도우 전체화면 모드 토글', category: '보기' },
  { key: 'Delete', label: '삭제 (목록/상세보기)', description: '목록에서 선택한 사진 또는 상세보기 중인 사진 삭제 (휴지통 이동)', category: '편집/도구' },
  { key: 'Ctrl + A', label: '전체 선택', description: '현재 폴더의 모든 사진 선택', category: '탐색' },
  { key: 'Ctrl + D', label: '선택 해제', description: '모든 선택 해제', category: '탐색' },
  { key: 'E', label: '사진 편집', description: '선택한 사진 편집 스튜디오 열기', category: '편집/도구' },
  { key: 'B', label: '일괄 변환', description: '선택/전체 사진 일괄 포맷 변환 및 리네이밍 열기', category: '편집/도구' },
  { key: 'S', label: '슬라이드쇼', description: '자동 슬라이드쇼 재생 시작/정지', category: '보기' },
  { key: 'C', label: '비교 모드', description: '선택한 2장 사진 좌우 분할 비교', category: '보기' },
  { key: 'P', label: '미리 보기', description: '우측 고화질 가변 미리보기 창 토글', category: '보기' },
  { key: 'T', label: '탐색창 토글', description: '좌측 폴더 탐색기 숨기기 / 펼치기', category: '탐색' },
  { key: 'F5', label: '새로고침', description: '현재 폴더 파일 목록 새로고침', category: '탐색' },
  { key: 'Esc', label: '취소/닫기', description: '현재 열려있는 모달 뷰어 닫기', category: '탐색' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  const [filterCategory, setFilterCategory] = useState<'ALL' | '탐색' | '보기' | '편집/도구'>('ALL');

  if (!isOpen) return null;

  const categories = ['ALL', '탐색', '보기', '편집/도구'] as const;

  const filteredShortcuts =
    filterCategory === 'ALL'
      ? DEFAULT_SHORTCUTS
      : DEFAULT_SHORTCUTS.filter((s) => s.category === filterCategory);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-2xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-12 border-b border-neutral-800 px-4 flex items-center justify-between text-neutral-200">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-orange-400" />
            <span className="font-semibold text-sm">Zestive Viewer 단축키 가이드 & 키 매핑</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="px-6 pt-4 pb-2 flex items-center gap-2 border-b border-neutral-800/60 bg-neutral-950/60">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setFilterCategory(cat)}
              className={`px-3 py-1 text-xs rounded-md font-medium transition-colors ${
                filterCategory === cat
                  ? 'bg-orange-500 text-white'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
              }`}
            >
              {cat === 'ALL' ? '전체 보기' : cat}
            </button>
          ))}
        </div>

        {/* Shortcuts Table */}
        <div className="p-6 overflow-y-auto max-h-[60vh] space-y-2">
          <div className="divide-y divide-neutral-800/80 rounded-lg border border-neutral-800 overflow-hidden bg-neutral-950/40">
            {filteredShortcuts.map((s, idx) => (
              <div
                key={idx}
                className="px-4 py-2.5 flex items-center justify-between text-xs hover:bg-neutral-800/40 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="px-2 py-1 rounded bg-neutral-800 text-orange-400 font-mono font-bold border border-neutral-700/80 shadow-sm min-w-[70px] text-center">
                    {s.key}
                  </span>
                  <div>
                    <span className="font-medium text-neutral-200">{s.label}</span>
                    <p className="text-[11px] text-neutral-500">{s.description}</p>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded bg-neutral-800/60 text-neutral-400 font-mono">
                  {s.category}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 p-3 rounded-lg bg-orange-950/20 border border-orange-800/30 text-orange-300 text-xs flex items-center gap-2">
            <Check className="w-4 h-4 text-orange-400 shrink-0" />
            <span>
              알씨(AlSee) 및 ACDSee와 동일한 표준 키보드 단축키를 지원하여 빠르고 쾌적하게 사진을 탐색할 수 있습니다.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 border-t border-neutral-800 px-6 flex items-center justify-end bg-neutral-950">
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
