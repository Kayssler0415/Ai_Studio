import React from 'react';
import { Folder, FolderUp, Image as ImageIcon } from 'lucide-react';
import { FileItem, SortField } from '../types';
import { formatBytes } from '../utils/fileSystem';

interface DetailListViewProps {
  files: FileItem[];
  selectedIds: Set<string>;
  onSelectFile: (file: FileItem, e: React.MouseEvent) => void;
  onDoubleClickFile: (file: FileItem) => void;
  currentSort: SortField;
  onSelectSort: (sort: SortField) => void;
  isLoading?: boolean;
}

export const DetailListView: React.FC<DetailListViewProps> = ({
  files,
  selectedIds,
  onSelectFile,
  onDoubleClickFile,
  currentSort,
  onSelectSort,
  isLoading = false,
}) => {
  const handleSortToggle = (field: 'name' | 'size' | 'date' | 'format') => {
    if (field === 'name') {
      onSelectSort(currentSort === 'name-asc' ? 'name-desc' : 'name-asc');
    } else if (field === 'size') {
      onSelectSort(currentSort === 'size-desc' ? 'size-asc' : 'size-desc');
    } else if (field === 'date') {
      onSelectSort(currentSort === 'date-desc' ? 'date-asc' : 'date-desc');
    } else {
      onSelectSort('format');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-black select-none">
      <table className="w-full text-left text-xs border-collapse">
        <thead className="bg-neutral-900/90 dark:bg-neutral-900/90 light:bg-neutral-100 sticky top-0 z-10 border-b border-neutral-800 dark:border-neutral-800 light:border-neutral-300">
          <tr>
            <th
              onClick={() => handleSortToggle('name')}
              className="py-2 px-3 text-neutral-400 font-medium cursor-pointer hover:text-white transition-colors"
            >
              이름 {currentSort.startsWith('name') && (currentSort === 'name-asc' ? '▲' : '▼')}
            </th>
            <th
              onClick={() => handleSortToggle('format')}
              className="py-2 px-3 text-neutral-400 font-medium cursor-pointer hover:text-white transition-colors w-24"
            >
              포맷
            </th>
            <th className="py-2 px-3 text-neutral-400 font-medium w-28">해상도</th>
            <th
              onClick={() => handleSortToggle('size')}
              className="py-2 px-3 text-neutral-400 font-medium cursor-pointer hover:text-white transition-colors w-24 text-right"
            >
              크기 {currentSort.startsWith('size') && (currentSort === 'size-asc' ? '▲' : '▼')}
            </th>
            <th
              onClick={() => handleSortToggle('date')}
              className="py-2 px-3 text-neutral-400 font-medium cursor-pointer hover:text-white transition-colors w-36 text-right"
            >
              수정한 날짜 {currentSort.startsWith('date') && (currentSort === 'date-asc' ? '▲' : '▼')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-900 dark:divide-neutral-900 light:divide-neutral-200">
          {files.map((file) => {
            const isSelected = selectedIds.has(file.id);

            return (
              <tr
                key={file.id}
                onClick={(e) => onSelectFile(file, e)}
                onDoubleClick={() => onDoubleClickFile(file)}
                className={`cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-orange-500/15 text-orange-400 font-medium dark:bg-orange-950/40'
                    : 'text-neutral-300 hover:bg-neutral-900/80 hover:text-white dark:text-neutral-300 dark:hover:bg-neutral-900 light:text-neutral-700 light:hover:bg-neutral-100'
                }`}
              >
                {/* Name Column with Small Icon */}
                <td className="py-1.5 px-3 flex items-center gap-2 truncate max-w-xs sm:max-w-md">
                  {file.isDirectory ? (
                    file.name === '..' ? (
                      <FolderUp className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-amber-400 fill-amber-400/20 shrink-0" />
                    )
                  ) : (
                    <div className="w-5 h-5 rounded overflow-hidden bg-neutral-800 shrink-0 flex items-center justify-center">
                      <img src={file.url} alt="" className="w-full h-full object-cover" />
                    </div>
                  )}
                  <span className="truncate">{file.name}</span>
                </td>

                {/* Format Column */}
                <td className="py-1.5 px-3 font-mono text-[11px] text-neutral-400">
                  {file.format}
                </td>

                {/* Resolution Column */}
                <td className="py-1.5 px-3 font-mono text-[11px] text-neutral-400 tabular-nums">
                  {file.width && file.height ? `${file.width} × ${file.height}` : '-'}
                </td>

                {/* Size Column */}
                <td className="py-1.5 px-3 font-mono text-[11px] text-neutral-400 tabular-nums text-right">
                  {file.isDirectory ? '' : formatBytes(file.sizeBytes)}
                </td>

                {/* Modified Date Column */}
                <td className="py-1.5 px-3 font-mono text-[11px] text-neutral-500 tabular-nums text-right">
                  {file.modifiedAt}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {files.length === 0 && (
        <div className="h-64 flex flex-col items-center justify-center text-neutral-500 gap-2 bg-black">
          {isLoading ? (
            <div className="flex items-center gap-2 text-neutral-400 text-xs py-8">
              <div className="w-4 h-4 border-2 border-neutral-700 border-t-orange-500 rounded-full animate-spin" />
              <span>폴더 내용을 읽는 중...</span>
            </div>
          ) : (
            <p className="text-xs text-neutral-600">표시할 파일이 없습니다.</p>
          )}
        </div>
      )}
    </div>
  );
};
