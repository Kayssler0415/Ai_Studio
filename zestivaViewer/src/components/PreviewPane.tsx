import React from 'react';
import { X, Image as ImageIcon, ZoomIn } from 'lucide-react';
import { FileItem } from '../types';
import { formatBytes } from '../utils/fileSystem';

interface PreviewPaneProps {
  file: FileItem | null;
  width: number;
  onClose: () => void;
  onOpenFullscreen: (file: FileItem) => void;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({
  file,
  width,
  onClose,
  onOpenFullscreen,
}) => {
  if (!file) {
    return (
      <aside
        style={{ width: `${width}px` }}
        className="border-l border-neutral-900 bg-black flex flex-col items-center justify-center text-neutral-600 text-xs shrink-0 select-none p-4"
      >
        <ImageIcon className="w-8 h-8 text-neutral-800 mb-2" />
        <p>선택된 이미지가 없습니다.</p>
        <p className="text-[11px] text-neutral-700 mt-0.5">목록에서 사진을 클릭하세요.</p>
      </aside>
    );
  }

  return (
    <aside
      style={{ width: `${width}px` }}
      className="border-l border-neutral-800 bg-neutral-900/60 flex flex-col shrink-0 select-none overflow-hidden"
    >
      {/* Header */}
      <div className="h-9 px-3 border-b border-neutral-800/80 flex items-center justify-between text-xs">
        <span className="font-semibold text-neutral-300">미리 보기</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onOpenFullscreen(file)}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white transition-colors"
            title="고화질 전체화면으로 보기 (더블클릭/Space)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClose}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white transition-colors"
            title="미리보기 패널 닫기"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Image Preview Container */}
      <div
        className="flex-1 bg-neutral-950/70 p-3 flex items-center justify-center overflow-hidden cursor-pointer group relative"
        onDoubleClick={() => onOpenFullscreen(file)}
        title="더블클릭하여 고화질 전체화면 보기"
      >
        <img
          src={file.url}
          alt={file.name}
          className="max-h-full max-w-full object-contain rounded shadow-md group-hover:scale-[1.02] transition-transform duration-150"
        />
        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity pointer-events-none">
          <span className="bg-neutral-900/80 text-white text-[11px] px-2 py-1 rounded backdrop-blur-sm border border-neutral-700">
            더블클릭하여 확대
          </span>
        </div>
      </div>

      {/* Metadata Info Footer */}
      <div className="p-3 border-t border-neutral-800 bg-neutral-900/80 text-xs space-y-1.5 font-sans">
        <div className="font-semibold text-neutral-200 truncate" title={file.name}>
          {file.name}
        </div>
        <div className="grid grid-cols-3 gap-1 text-[11px]">
          <span className="text-neutral-500">포맷:</span>
          <span className="col-span-2 font-mono text-neutral-300">{file.format}</span>
          <span className="text-neutral-500">해상도:</span>
          <span className="col-span-2 font-mono text-neutral-300 tabular-nums">
            {file.width && file.height ? `${file.width} × ${file.height}` : '측정 중...'}
          </span>
          <span className="text-neutral-500">크기:</span>
          <span className="col-span-2 font-mono text-neutral-300 tabular-nums">
            {formatBytes(file.sizeBytes)}
          </span>
          <span className="text-neutral-500">수정일:</span>
          <span className="col-span-2 font-mono text-neutral-400 text-[10px] truncate">
            {file.modifiedAt}
          </span>
        </div>
      </div>
    </aside>
  );
};
