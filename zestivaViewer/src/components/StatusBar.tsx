import React from 'react';
import { formatBytes } from '../utils/fileSystem';
import { FileItem } from '../types';

interface StatusBarProps {
  totalCount: number;
  selectedFiles: FileItem[];
  focusedFile?: FileItem;
  version?: string;
  showSidebar?: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  totalCount,
  selectedFiles,
  focusedFile,
  version = 'Ver 2.2.3',
  showSidebar = true,
}) => {
  const selectedSize = selectedFiles.reduce((acc, f) => acc + f.sizeBytes, 0);

  // Left resolution text: e.g. "1920 x 1080 x 24"
  const getResolutionText = () => {
    const target = (selectedFiles.length === 1 ? selectedFiles[0] : null) || focusedFile;
    if (target && target.width && target.height) {
      return `${target.width} x ${target.height} x ${target.colorDepth || 24}`;
    }
    return '';
  };

  const resolutionText = getResolutionText();

  return (
    <footer className="h-6 bg-neutral-900 border-t border-neutral-800 text-[11px] font-mono flex items-center justify-between select-none shrink-0 overflow-hidden">
      <div className="flex items-center h-full">
        {/* Explorer tree column spacer: aligns file specs precisely to start at the image list column */}
        {showSidebar && (
          <div className="w-56 sm:w-64 border-r border-neutral-800 h-full flex items-center px-3 text-neutral-500 text-[10px] shrink-0 font-sans tracking-tight">
            <span>폴더 탐색</span>
          </div>
        )}

        {/* File specs starting right at the left edge of the image grid */}
        <div className="flex items-center gap-3 px-3">
          {resolutionText ? (
            <span className="tabular-nums tracking-wide text-zinc-300 font-medium">
              {resolutionText}
            </span>
          ) : (
            <span className="text-neutral-500">-</span>
          )}
          <span className="text-neutral-700">|</span>
          {selectedFiles.length > 0 ? (
            <span className="text-neutral-300">
              <span className="text-neutral-100 font-medium">{selectedFiles.length}</span>개 선택{' '}
              <span className="text-neutral-400">
                (<span className="tabular-nums text-zinc-200">{formatBytes(selectedSize)}</span>)
              </span>
            </span>
          ) : (
            <span className="text-neutral-500">선택 항목 없음</span>
          )}
          <span className="text-neutral-700">|</span>
          <span className="text-neutral-400">
            총 <span className="tabular-nums text-neutral-200 font-medium">{totalCount}</span>개
          </span>
        </div>
      </div>

      {/* Right: Version indicator (clean, flat text with no button box) */}
      <div className="flex items-center gap-2 px-3">
        <span className="text-neutral-500 text-[10px]">Zestive Viewer</span>
        <span className="text-neutral-400 font-mono text-[11px] tracking-tight">
          {version}
        </span>
      </div>
    </footer>
  );
};

