import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCw,
  RotateCcw,
  Play,
  Pause,
  Info,
  Trash2,
} from 'lucide-react';
import { DeleteConfirmMode, FileItem } from '../types';
import { formatBytes } from '../utils/fileSystem';

interface ImageViewerModalProps {
  files: FileItem[];
  currentIndex: number;
  isOpen: boolean;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
  isCompareMode?: boolean;
  fixedCompareFile?: FileItem | null; // Right fixed image in compare mode
  deleteMode?: DeleteConfirmMode;
  onDeleteFile?: (file: FileItem) => Promise<void> | void;
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({
  files,
  currentIndex,
  isOpen,
  onClose,
  onSelectIndex,
  isCompareMode = false,
  fixedCompareFile = null,
  deleteMode = 'instant',
  onDeleteFile,
}) => {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [isSlideshow, setIsSlideshow] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<FileItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const modalRef = useRef<HTMLDivElement>(null);

  const currentFile = files[currentIndex];
  // In compare mode, right is fixedCompareFile
  const rightCompareFile = fixedCompareFile || (files.length > 1 ? files[1] : null);

  // Reset zoom & pan when image changes
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setConfirmDeleteFile(null);
  }, [currentIndex, isCompareMode, currentFile?.id]);

  // Reset modal states when closed and focus viewer when opened
  useEffect(() => {
    if (!isOpen) {
      setIsSlideshow(false);
      setConfirmDeleteFile(null);
      setIsDeleting(false);
    } else {
      window.focus();
      requestAnimationFrame(() => {
        modalRef.current?.focus({ preventScroll: true });
      });
    }
  }, [isOpen]);

  const performDelete = async (target: FileItem) => {
    if (!onDeleteFile || isDeleting) return;
    setIsDeleting(true);
    setConfirmDeleteFile(null);
    try {
      await onDeleteFile(target);
    } finally {
      setIsDeleting(false);
    }
  };

  const requestDeleteCurrentFile = () => {
    if (!currentFile || !onDeleteFile || isDeleting) return;
    if (deleteMode === 'instant') {
      performDelete(currentFile);
    } else if (deleteMode === 'inline') {
      setIsSlideshow(false);
      setConfirmDeleteFile(currentFile);
    } else {
      setIsSlideshow(false);
      if (window.confirm(`'${currentFile.name}' 사진을 삭제하시겠습니까?`)) {
        performDelete(currentFile);
      }
    }
  };

  // Slideshow timer
  useEffect(() => {
    if (!isSlideshow || !isOpen || isCompareMode || confirmDeleteFile || files.length <= 1) return;
    const interval = setInterval(() => {
      onSelectIndex((currentIndex + 1) % files.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [isSlideshow, isOpen, isCompareMode, confirmDeleteFile, currentIndex, files.length, onSelectIndex]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (confirmDeleteFile) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          setConfirmDeleteFile(null);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          performDelete(confirmDeleteFile);
        }
        return;
      }

      if (e.key === 'Escape' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Delete') {
        e.preventDefault();
        e.stopPropagation();
        requestDeleteCurrentFile();
      } else if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        onSelectIndex((currentIndex + 1) % files.length);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        onSelectIndex((currentIndex - 1 + files.length) % files.length);
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(5, z + 0.25));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.25, z - 0.25));
      } else if (e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else if (e.key === 'r' || e.key === 'R') {
        setRotation((r) => (r + 90) % 360);
      } else if (e.key === ' ') {
        e.preventDefault();
        if (!isCompareMode) {
          setIsSlideshow((s) => !s);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    isOpen,
    confirmDeleteFile,
    currentIndex,
    files.length,
    isCompareMode,
    currentFile,
    deleteMode,
    isDeleting,
    onClose,
    onSelectIndex,
  ]);

  if (!isOpen || !currentFile) return null;

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1) {
      setIsDragging(true);
      dragStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 1) {
      setPan({
        x: e.clientX - dragStartRef.current.x,
        y: e.clientY - dragStartRef.current.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoom((z) => Math.min(5, z + 0.15));
    } else {
      setZoom((z) => Math.max(0.25, z - 0.15));
    }
  };

  return (
    <div
      ref={modalRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 bg-black/95 flex flex-col select-none text-white outline-none animate-in fade-in duration-150"
    >
      {/* Top Floating Control Bar */}
      <div className="h-12 bg-neutral-900/80 backdrop-blur-md border-b border-neutral-800 px-4 flex items-center justify-between z-20 shrink-0">
        {/* Left: File Info */}
        <div className="flex items-center gap-3">
          <span className="font-semibold text-sm text-neutral-200 truncate max-w-sm">
            {isCompareMode ? `비교 모드: [좌측] ${currentFile.name}` : currentFile.name}
          </span>
          <span className="text-xs px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 font-mono">
            {currentIndex + 1} / {files.length}
          </span>
          {currentFile.width && (
            <span className="text-xs text-neutral-400 font-mono hidden sm:inline tabular-nums">
              {currentFile.width} × {currentFile.height} ({formatBytes(currentFile.sizeBytes)})
            </span>
          )}
        </div>

        {/* Center: Tools (Zoom, Rotate, Slideshow) */}
        <div className="flex items-center gap-1 bg-neutral-950/60 p-1 rounded-lg border border-neutral-800">
          <button
            onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
            title="축소 (-)"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs tabular-nums w-12 text-center text-neutral-200 font-semibold">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom((z) => Math.min(5, z + 0.25))}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
            title="확대 (+)"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
            title="100% 원본 크기 (0)"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <span className="w-px h-4 bg-neutral-800 mx-1" />

          <button
            onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
            title="반시계방향 90도 회전"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            onClick={() => setRotation((r) => (r + 90) % 360)}
            className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
            title="시계방향 90도 회전 (R)"
          >
            <RotateCw className="w-4 h-4" />
          </button>

          {!isCompareMode && (
            <>
              <span className="w-px h-4 bg-neutral-800 mx-1" />
              <button
                onClick={() => setIsSlideshow(!isSlideshow)}
                className={`p-1.5 rounded transition-colors ${
                  isSlideshow ? 'bg-orange-600 text-white' : 'hover:bg-neutral-800 text-neutral-300 hover:text-white'
                }`}
                title="슬라이드쇼 재생/일시정지 (스페이스바)"
              >
                {isSlideshow ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
            </>
          )}

          <button
            onClick={() => setShowInfo(!showInfo)}
            className={`p-1.5 rounded transition-colors ${
              showInfo ? 'bg-neutral-800 text-neutral-200' : 'hover:bg-neutral-800 text-neutral-300'
            }`}
            title="상세 정보"
          >
            <Info className="w-4 h-4" />
          </button>

          {onDeleteFile && (
            <>
              <span className="w-px h-4 bg-neutral-800 mx-1" />
              <button
                onClick={requestDeleteCurrentFile}
                disabled={isDeleting}
                className="p-1.5 rounded text-neutral-300 hover:text-red-400 hover:bg-red-950/50 transition-colors disabled:opacity-40"
                title="현재 이미지 삭제 (Del)"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Right: Clickable ESC return button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-neutral-300 hover:text-white bg-neutral-800/80 hover:bg-neutral-700 px-2.5 py-1 rounded border border-neutral-700/60 font-mono transition-colors cursor-pointer"
            title="폴더 목록으로 돌아가기 (Esc)"
          >
            ESC : 목록으로
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div
        className="flex-1 relative flex items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={handleWheel}
      >
        {isCompareMode && rightCompareFile ? (
          /* Side-by-Side Compare Mode: Left is selectable, Right is fixed */
          <div className="w-full h-full grid grid-cols-2 gap-3 p-4">
            {/* Left: Dynamic Selectable Image */}
            <div className="flex flex-col items-center justify-center bg-neutral-900/50 rounded-lg p-3 border border-neutral-800 relative overflow-hidden">
              <span className="absolute top-3 left-3 bg-neutral-950/90 border border-neutral-700/80 px-2.5 py-1 rounded text-xs text-orange-400 font-medium z-10 shadow">
                [A 선택/변경 가능] {currentFile.name}
              </span>
              <img
                src={currentFile.url}
                alt=""
                className="max-h-full max-w-full object-contain pointer-events-none rounded shadow"
              />
            </div>

            {/* Right: Fixed Image */}
            <div className="flex flex-col items-center justify-center bg-neutral-900/50 rounded-lg p-3 border border-neutral-800 relative overflow-hidden">
              <span className="absolute top-3 left-3 bg-neutral-950/90 border border-neutral-700/80 px-2.5 py-1 rounded text-xs text-sky-400 font-medium z-10 shadow">
                [B 고정 대조군] {rightCompareFile.name}
              </span>
              <img
                src={rightCompareFile.url}
                alt=""
                className="max-h-full max-w-full object-contain pointer-events-none rounded shadow"
              />
            </div>
          </div>
        ) : (
          /* Single Image View */
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
              transition: isDragging ? 'none' : 'transform 100ms cubic-bezier(0, 0, 0.2, 1)',
            }}
            className="flex items-center justify-center max-w-full max-h-full"
          >
            <img
              src={currentFile.url}
              alt={currentFile.name}
              className="max-h-[85vh] max-w-[90vw] object-contain shadow-2xl rounded select-none pointer-events-none"
            />
          </div>
        )}

        {/* Previous / Next Arrow Buttons */}
        <button
          onClick={() => onSelectIndex((currentIndex - 1 + files.length) % files.length)}
          className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-neutral-900/70 hover:bg-neutral-800 text-neutral-300 hover:text-white flex items-center justify-center backdrop-blur-sm border border-neutral-700/50 transition-colors shadow-lg z-10"
          title="이전 사진 (←)"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        <button
          onClick={() => onSelectIndex((currentIndex + 1) % files.length)}
          className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-neutral-900/70 hover:bg-neutral-800 text-neutral-300 hover:text-white flex items-center justify-center backdrop-blur-sm border border-neutral-700/50 transition-colors shadow-lg z-10"
          title="다음 사진 (→)"
        >
          <ChevronRight className="w-6 h-6" />
        </button>

        {/* Info Overlay Panel */}
        {showInfo && (
          <div className="absolute right-6 top-16 w-72 bg-neutral-900/90 backdrop-blur-md border border-neutral-700 rounded-lg p-4 text-xs space-y-2 z-20 shadow-2xl">
            <h4 className="font-semibold text-neutral-200 text-sm border-b border-neutral-800 pb-1.5">
              이미지 상세 정보
            </h4>
            <div className="grid grid-cols-3 gap-1">
              <span className="text-neutral-500">파일명:</span>
              <span className="col-span-2 text-neutral-200 truncate">{currentFile.name}</span>
              <span className="text-neutral-500">포맷:</span>
              <span className="col-span-2 font-mono text-neutral-200">{currentFile.format}</span>
              <span className="text-neutral-500">해상도:</span>
              <span className="col-span-2 font-mono text-neutral-200">
                {currentFile.width} × {currentFile.height}
              </span>
              <span className="text-neutral-500">색상 심도:</span>
              <span className="col-span-2 font-mono text-neutral-200">{currentFile.colorDepth || 24} bit</span>
              <span className="text-neutral-500">파일 크기:</span>
              <span className="col-span-2 font-mono text-neutral-200">{formatBytes(currentFile.sizeBytes)}</span>
              <span className="text-neutral-500">수정일:</span>
              <span className="col-span-2 font-mono text-neutral-200">{currentFile.modifiedAt}</span>
              <span className="text-neutral-500">경로:</span>
              <span className="col-span-2 text-neutral-400 truncate text-[10px]">{currentFile.path}</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Filmstrip Thumbnails */}
      <div className="h-16 bg-neutral-950/90 border-t border-neutral-800/80 px-4 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 z-20">
        {files.map((file, idx) => (
          <button
            key={file.id}
            onClick={() => onSelectIndex(idx)}
            className={`h-12 w-12 rounded overflow-hidden shrink-0 border-2 transition-all p-0.5 ${
              idx === currentIndex
                ? 'border-orange-500 scale-105 shadow-md shadow-orange-500/20'
                : 'border-neutral-800 hover:border-neutral-600 opacity-60 hover:opacity-100'
            }`}
          >
            <img src={file.url} alt="" className="w-full h-full object-cover rounded-sm" />
          </button>
        ))}
      </div>

      {/* Inline Dark Delete Confirmation Overlay */}
      {confirmDeleteFile && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDeleteFile(null)}
        >
          <div
            className="bg-neutral-900 border border-neutral-700 rounded-xl w-full max-w-sm p-5 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-500/15 border border-red-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4 text-red-400" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-neutral-100">이미지를 삭제할까요?</h3>
                <p className="text-xs text-neutral-300 truncate" title={confirmDeleteFile.name}>
                  {confirmDeleteFile.name}
                </p>
                <p className="text-[11px] text-neutral-500">
                  {window.electronAPI
                    ? 'OS 휴지통으로 이동되며 필요 시 복구할 수 있습니다.'
                    : '현재 목록에서 선택한 이미지를 제거합니다.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteFile(null)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition-colors"
              >
                취소 (Esc)
              </button>
              <button
                type="button"
                onClick={() => performDelete(confirmDeleteFile)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-500 text-white transition-colors"
              >
                삭제 (Enter)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
