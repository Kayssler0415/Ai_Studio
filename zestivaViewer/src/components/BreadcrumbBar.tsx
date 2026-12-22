import React from 'react';
import { ArrowUp, Folder, ChevronRight, FolderOpen, RotateCcw } from 'lucide-react';

interface BreadcrumbBarProps {
  currentPath: string;
  onNavigateUp: () => void;
  onNavigatePath: (path: string) => void;
  onOpenLocalFolder: () => void;
  onRefresh: () => void;
}

export const BreadcrumbBar: React.FC<BreadcrumbBarProps> = ({
  currentPath,
  onNavigateUp,
  onNavigatePath,
  onOpenLocalFolder,
  onRefresh,
}) => {
  // Split path by \ or /
  const isPosix = currentPath.startsWith('/');
  const segments = currentPath.split(/[\\/]/).filter(Boolean);

  const handleSegmentClick = (index: number) => {
    const isDrive = segments[0]?.includes(':');
    if (isDrive) {
      const targetSegments = segments.slice(0, index + 1);
      const newPath = targetSegments[0] + '\\' + targetSegments.slice(1).join('\\');
      onNavigatePath(newPath);
    } else if (isPosix) {
      onNavigatePath('/' + segments.slice(0, index + 1).join('/'));
    } else {
      onNavigatePath(segments.slice(0, index + 1).join('\\'));
    }
  };

  return (
    <nav aria-label="경로 탐색" className="h-10 bg-neutral-900/90 border-b border-neutral-800/80 px-3 flex items-center justify-between text-xs select-none gap-2 dark:bg-neutral-900/90 dark:border-neutral-800/80 light:bg-neutral-50 light:border-neutral-300">
      {/* Left: Up button and Breadcrumbs */}
      <div className="flex items-center gap-2 flex-1 min-w-0 overflow-x-auto no-scrollbar">
        {/* Up Folder Button */}
        <button
          onClick={onNavigateUp}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-neutral-800 text-neutral-300 hover:text-white transition-colors dark:hover:bg-neutral-800 light:text-neutral-700 light:hover:bg-neutral-200 shrink-0"
          title="상위 폴더로 이동 (Alt + ↑)"
        >
          <ArrowUp className="w-4 h-4" />
        </button>

        {/* Path container styled like Windows Explorer address bar */}
        <div className="flex items-center gap-1.5 px-3 py-1 bg-neutral-950/80 border border-neutral-800 rounded-md text-neutral-300 font-sans flex-1 max-w-2xl min-w-0 dark:bg-neutral-950/80 dark:border-neutral-800 light:bg-white light:border-neutral-300 light:text-neutral-800 shadow-inner">
          <Folder className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            {segments.map((seg, idx) => (
              <React.Fragment key={idx}>
                <button
                  onClick={() => handleSegmentClick(idx)}
                  className="hover:text-orange-400 hover:underline px-1 py-0.5 rounded transition-colors whitespace-nowrap text-xs font-medium"
                >
                  {seg}
                </button>
                {idx < segments.length - 1 && (
                  <ChevronRight className="w-3 h-3 text-neutral-600 shrink-0 dark:text-neutral-600 light:text-neutral-400" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Quick Folder Open & Refresh */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          onClick={onRefresh}
          className="w-7 h-7 flex items-center justify-center rounded hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 transition-colors dark:hover:bg-neutral-800 light:hover:bg-neutral-200 light:text-neutral-600"
          title="새로고침 (F5)"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={onOpenLocalFolder}
          className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-neutral-800 text-neutral-200 hover:bg-neutral-700/80 rounded border border-neutral-700/60 transition-colors dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 light:bg-neutral-200 light:text-neutral-800 light:border-neutral-300 light:hover:bg-neutral-300 shadow-sm"
          title="실제 PC의 로컬 폴더를 직접 열어 무업로드로 즉시 탐색"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">로컬 폴더 열기</span>
        </button>
      </div>
    </nav>
  );
};
