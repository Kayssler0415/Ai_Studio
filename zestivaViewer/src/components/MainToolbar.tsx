import React from 'react';
import {
  ZoomOut,
  ZoomIn,
  LayoutGrid,
  List,
  Wand2,
  Layers,
  Play,
  Columns2,
  Eye,
  Trash2,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { ViewMode } from '../types';

interface MainToolbarProps {
  showSidebar: boolean;
  onToggleSidebar: () => void;
  thumbnailSize: number;
  onChangeThumbnailSize: (size: number) => void;
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  selectedCount: number;
  onOpenEditor: () => void;
  onOpenBatchConvert: () => void;
  onStartSlideshow: () => void;
  onOpenCompare: () => void;
  showPreview: boolean;
  onTogglePreview: () => void;
  onDeleteSelected: () => void;
}

export const MainToolbar: React.FC<MainToolbarProps> = ({
  showSidebar,
  onToggleSidebar,
  thumbnailSize,
  onChangeThumbnailSize,
  viewMode,
  onChangeViewMode,
  selectedCount,
  onOpenEditor,
  onOpenBatchConvert,
  onStartSlideshow,
  onOpenCompare,
  showPreview,
  onTogglePreview,
  onDeleteSelected,
}) => {
  return (
    <div className="h-10 bg-neutral-900/95 border-b border-neutral-800 px-3 flex items-center justify-between text-xs select-none gap-3 shrink-0">
      {/* Left: Sidebar Toggle, Thumbnail Zoom Slider & View Mode */}
      <div className="flex items-center gap-2.5">
        {/* Sidebar Toggle Button */}
        <button
          onClick={onToggleSidebar}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs transition-colors shrink-0 ${
            showSidebar
              ? 'bg-neutral-800 text-orange-400 border-neutral-700 font-medium'
              : 'bg-neutral-950/60 text-neutral-300 border-neutral-800 hover:text-white hover:border-neutral-700'
          }`}
          title={showSidebar ? '탐색기 숨기기 (단축키: T)' : '탐색기 보이기 (단축키: T)'}
        >
          {showSidebar ? (
            <PanelLeftClose className="w-3.5 h-3.5 text-orange-400" />
          ) : (
            <PanelLeftOpen className="w-3.5 h-3.5 text-neutral-400" />
          )}
          <span>탐색기</span>
        </button>

        {/* Zoom Slider */}
        <div className="flex items-center gap-2 bg-neutral-950/60 px-2.5 py-1 rounded-md border border-neutral-800">
          <button
            onClick={() => onChangeThumbnailSize(Math.max(72, thumbnailSize - 20))}
            className="text-neutral-400 hover:text-white transition-colors"
            title="썸네일 축소 (최소 72px)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            min="72"
            max="720"
            step="8"
            value={thumbnailSize}
            onChange={(e) => onChangeThumbnailSize(Number(e.target.value))}
            className="w-24 sm:w-32 h-1.5 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-orange-500"
            title={`썸네일 크기: ${thumbnailSize}px (72px ~ 720px)`}
          />

          <button
            onClick={() => onChangeThumbnailSize(Math.min(720, thumbnailSize + 20))}
            className="text-neutral-400 hover:text-white transition-colors"
            title="썸네일 확대 (최대 720px)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <span className="font-mono text-orange-400 font-semibold tabular-nums text-xs ml-1 min-w-[42px]">
            {thumbnailSize}px
          </span>
        </div>

        {/* View Mode Toggle: Grid vs List */}
        <div className="flex items-center bg-neutral-950/60 p-0.5 rounded-md border border-neutral-800">
          <button
            onClick={() => onChangeViewMode('grid')}
            className={`p-1.5 rounded transition-colors ${
              viewMode === 'grid'
                ? 'bg-neutral-800 text-orange-400'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
            title="큰 그리드 보기"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => onChangeViewMode('list')}
            className={`p-1.5 rounded transition-colors ${
              viewMode === 'list'
                ? 'bg-neutral-800 text-orange-400'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
            title="세부 목록 보기"
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Action Buttons (Photo Edit, Batch Convert, Slideshow, Compare, Preview, Delete) */}
      <div className="flex items-center gap-1.5">
        {/* Photo Edit */}
        <button
          onClick={onOpenEditor}
          disabled={selectedCount === 0}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
            selectedCount > 0
              ? 'bg-neutral-800 text-neutral-200 border-neutral-700 hover:bg-neutral-700/80 hover:text-white'
              : 'text-neutral-600 border-neutral-800/40 cursor-not-allowed opacity-50'
          }`}
          title="선택한 사진 편집 (회전, 자르기, 리사이즈, 필터) [E]"
        >
          <Wand2 className="w-3.5 h-3.5 text-blue-400" />
          <span className="hidden md:inline">사진 편집</span>
        </button>

        {/* Batch Convert */}
        <button
          onClick={onOpenBatchConvert}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-neutral-800 text-neutral-200 border border-neutral-700 hover:bg-neutral-700/80 hover:text-white transition-colors"
          title="선택 및 일괄 사진 변환 (JPG/PNG/WEBP 포맷 변환, 리네이밍, ZIP 다운로드) [B]"
        >
          <Layers className="w-3.5 h-3.5 text-purple-400" />
          <span className="hidden md:inline">일괄 변환</span>
        </button>

        {/* Slideshow */}
        <button
          onClick={onStartSlideshow}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-neutral-800 text-neutral-200 border border-neutral-700 hover:bg-neutral-700/80 hover:text-white transition-colors"
          title="슬라이드쇼 전체화면 재생 [S]"
        >
          <Play className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden md:inline">슬라이드</span>
        </button>

        {/* Compare: Restricted strictly to 2 selected images as requested */}
        <button
          onClick={onOpenCompare}
          disabled={selectedCount !== 2}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
            selectedCount === 2
              ? 'bg-neutral-800 text-neutral-200 border-neutral-700 hover:bg-neutral-700/80 hover:text-white'
              : 'text-neutral-600 border-neutral-800/40 cursor-not-allowed opacity-50'
          }`}
          title={
            selectedCount === 2
              ? '선택한 2장 이미지 좌우 비교 [C]'
              : '비교할 이미지를 정확히 2장 선택하세요 (현재: ' + selectedCount + '장)'
          }
        >
          <Columns2 className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden md:inline">비교</span>
        </button>

        {/* Preview Pane Toggle: Placed directly behind Compare button as requested */}
        <button
          onClick={onTogglePreview}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
            showPreview
              ? 'bg-orange-500/20 text-orange-400 border-orange-500/50 shadow-sm'
              : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700 hover:text-white'
          }`}
          title="우측 고화질 미리보기 패널 (마우스로 크기 조절 가능)"
        >
          <Eye className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden md:inline">미리 보기</span>
        </button>

        {/* Delete */}
        {selectedCount > 0 && (
          <button
            onClick={onDeleteSelected}
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium bg-red-950/40 border border-red-800/50 text-red-400 hover:bg-red-900/60 transition-colors"
            title={`선택된 ${selectedCount}개 파일 삭제 [Delete]`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">삭제 ({selectedCount})</span>
          </button>
        )}
      </div>
    </div>
  );
};
