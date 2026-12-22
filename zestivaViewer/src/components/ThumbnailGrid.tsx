import React, { useRef, useState, useEffect } from 'react';
import { Folder, FolderUp, Image as ImageIcon } from 'lucide-react';
import { FileItem } from '../types';

interface ThumbnailGridProps {
  files: FileItem[];
  thumbnailSize: number;
  selectedIds: Set<string>;
  onSelectFile: (file: FileItem, e: React.MouseEvent) => void;
  onDoubleClickFile: (file: FileItem) => void;
  onDropFiles: (files: FileList) => void;
  onClearSelection: () => void;
  onSelectMultipleIds: (ids: string[]) => void;
  isLoading?: boolean;
  showFormatBadge?: boolean;
}

export const ThumbnailGrid: React.FC<ThumbnailGridProps> = ({
  files,
  thumbnailSize,
  selectedIds,
  onSelectFile,
  onDoubleClickFile,
  onDropFiles,
  onClearSelection,
  onSelectMultipleIds,
  isLoading = false,
  showFormatBadge = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  // Marquee selection state
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionBox, setSelectionBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const selectionStartRef = useRef<{ x: number; y: number } | null>(null);

  // Drag over handler for external files
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onDropFiles(e.dataTransfer.files);
    }
  };

  // Marquee drag selection
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.target !== containerRef.current && (e.target as HTMLElement).id !== 'grid-canvas') {
      return;
    }
    if (!e.ctrlKey && !e.shiftKey) {
      onClearSelection();
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    setIsSelecting(true);
    const startX = e.clientX - rect.left + containerRef.current!.scrollLeft;
    const startY = e.clientY - rect.top + containerRef.current!.scrollTop;
    selectionStartRef.current = { x: startX, y: startY };
    setSelectionBox({ x1: startX, y1: startY, x2: startX, y2: startY });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isSelecting || !containerRef.current || !selectionStartRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const currentX = e.clientX - rect.left + containerRef.current.scrollLeft;
      const currentY = e.clientY - rect.top + containerRef.current.scrollTop;
      const startX = selectionStartRef.current.x;
      const startY = selectionStartRef.current.y;

      setSelectionBox({ x1: startX, y1: startY, x2: currentX, y2: currentY });

      const boxLeft = Math.min(startX, currentX);
      const boxTop = Math.min(startY, currentY);
      const boxRight = Math.max(startX, currentX);
      const boxBottom = Math.max(startY, currentY);

      const itemElements = containerRef.current.querySelectorAll('[data-file-id]');
      const intersectedIds: string[] = [];

      itemElements.forEach((el) => {
        const id = el.getAttribute('data-file-id');
        if (!id) return;
        const htmlEl = el as HTMLElement;
        const itemLeft = htmlEl.offsetLeft;
        const itemTop = htmlEl.offsetTop;
        const itemRight = itemLeft + htmlEl.offsetWidth;
        const itemBottom = itemTop + htmlEl.offsetHeight;

        if (
          boxRight >= itemLeft &&
          boxLeft <= itemRight &&
          boxBottom >= itemTop &&
          boxTop <= itemBottom
        ) {
          intersectedIds.push(id);
        }
      });

      onSelectMultipleIds(intersectedIds);
    };

    const handleMouseUp = () => {
      setIsSelecting(false);
      setSelectionBox(null);
      selectionStartRef.current = null;
    };

    if (isSelecting) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isSelecting, onSelectMultipleIds]);

  const getFormatBadgeStyle = (format: string) => {
    switch (format) {
      case 'JPG':
        return 'bg-amber-500/20 text-amber-500 border-amber-500/30';
      case 'PNG':
        return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';
      case 'PSD':
        return 'bg-blue-600/20 text-blue-400 border-blue-500/30';
      case 'WEBP':
        return 'bg-purple-500/20 text-purple-400 border-purple-500/30';
      case 'SVG':
        return 'bg-pink-500/20 text-pink-400 border-pink-500/30';
      case 'RAW':
        return 'bg-rose-500/20 text-rose-400 border-rose-500/30';
      case 'HEIC':
        return 'bg-indigo-500/20 text-indigo-400 border-indigo-500/30';
      default:
        return 'bg-neutral-700/40 text-neutral-400 border-neutral-600';
    }
  };

  return (
    <div
      ref={containerRef}
      id="grid-canvas"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onMouseDown={handleMouseDown}
      className={`flex-1 overflow-y-auto p-4 select-none relative bg-black ${
        isDragOver ? 'ring-2 ring-inset ring-orange-500 bg-orange-950/20' : ''
      }`}
    >
      {/* Marquee Drag Selection Box */}
      {isSelecting && selectionBox && (
        <div
          className="absolute border border-orange-500 bg-orange-500/20 pointer-events-none z-20"
          style={{
            left: `${Math.min(selectionBox.x1, selectionBox.x2)}px`,
            top: `${Math.min(selectionBox.y1, selectionBox.y2)}px`,
            width: `${Math.abs(selectionBox.x2 - selectionBox.x1)}px`,
            height: `${Math.abs(selectionBox.y2 - selectionBox.y1)}px`,
          }}
        />
      )}

      {/* Grid Container */}
      {files.length > 0 && (
        <div
          className="grid gap-3 transition-all"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(${thumbnailSize}px, 1fr))`,
          }}
        >
          {files.map((file) => {
            const isSelected = selectedIds.has(file.id);

            return (
              <div
                key={file.id}
                data-file-id={file.id}
                onClick={(e) => onSelectFile(file, e)}
                onDoubleClick={() => onDoubleClickFile(file)}
                className={`group flex flex-col rounded-lg p-1.5 cursor-pointer transition-all border ${
                  isSelected
                    ? 'border-orange-500 bg-orange-500/10 shadow-sm ring-1 ring-orange-500/50'
                    : 'border-neutral-800/80 hover:border-neutral-700 hover:bg-neutral-900/60'
                }`}
              >
                {/* Thumbnail Container */}
                <div
                  className="w-full relative rounded-md bg-neutral-900/80 flex items-center justify-center overflow-hidden border border-neutral-800/40"
                  style={{ height: `${thumbnailSize}px` }}
                >
                  {file.isDirectory ? (
                    <div className="flex flex-col items-center justify-center text-amber-400 gap-1">
                      {file.name === '..' ? (
                        <FolderUp className="w-12 h-12 stroke-[1.5]" />
                      ) : (
                        <Folder className="w-12 h-12 stroke-[1.5] fill-amber-400/20" />
                      )}
                    </div>
                  ) : (
                    <>
                      <img
                        src={file.url}
                        alt={file.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain pointer-events-none p-1 transition-transform duration-200 group-hover:scale-105"
                        loading="lazy"
                      />

                      {/* Format Badge in Top-Right Corner (Toggleable in Settings) */}
                      {showFormatBadge && (
                        <span
                          className={`absolute top-1.5 right-1.5 text-[10px] font-mono font-bold px-1 py-0.5 rounded border leading-none tracking-tight shadow-sm ${getFormatBadgeStyle(
                            file.format
                          )}`}
                        >
                          {file.format}
                        </span>
                      )}
                    </>
                  )}
                </div>

                {/* File Name Label */}
                <div className="mt-1.5 px-1 flex flex-col">
                  <span
                    className={`text-xs font-sans truncate text-center transition-colors ${
                      isSelected
                        ? 'text-orange-400 font-semibold'
                        : 'text-neutral-300 group-hover:text-white'
                    }`}
                    title={file.name}
                  >
                    {file.name}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Empty / Loading State with clean pure black background */}
      {files.length === 0 && (
        <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-neutral-500 gap-2 bg-black">
          {isLoading ? (
            <div className="flex items-center gap-2.5 text-neutral-400 text-xs py-8">
              <div className="w-4 h-4 border-2 border-neutral-700 border-t-orange-500 rounded-full animate-spin" />
              <span>폴더 내용을 읽는 중...</span>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8">
              <ImageIcon className="w-10 h-10 stroke-1 text-neutral-700 mb-2 opacity-50" />
              <p className="text-xs text-neutral-500">폴더에 표시할 이미지가 없습니다.</p>
              <p className="text-[11px] text-neutral-600 mt-1">
                상단 [로컬 폴더 열기]를 눌러 원하는 사진 폴더를 선택하세요.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
