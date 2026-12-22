import React from 'react';
import { SlidersHorizontal, ChevronDown } from 'lucide-react';
import { FormatFilter, SortField } from '../types';

interface FilterToolbarProps {
  currentFilter: FormatFilter;
  onSelectFilter: (filter: FormatFilter) => void;
  currentSort: SortField;
  onSelectSort: (sort: SortField) => void;
  formatCounts: Record<FormatFilter, number>;
}

const FORMAT_OPTIONS: FormatFilter[] = [
  'ALL',
  'JPG',
  'PNG',
  'WEBP',
  'HEIC',
  'RAW',
  'PSD',
  'GIF',
  'SVG',
];

const SORT_OPTIONS: { label: string; value: SortField }[] = [
  { label: '이름순 (A-Z)', value: 'name-asc' },
  { label: '이름순 (Z-A)', value: 'name-desc' },
  { label: '크기순 (큰 순)', value: 'size-desc' },
  { label: '크기순 (작은 순)', value: 'size-asc' },
  { label: '날짜순 (최신순)', value: 'date-desc' },
  { label: '날짜순 (오래된 순)', value: 'date-asc' },
  { label: '포맷/확장자순', value: 'format' },
];

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  currentFilter,
  onSelectFilter,
  currentSort,
  onSelectSort,
  formatCounts,
}) => {
  const [isSortOpen, setIsSortOpen] = React.useState(false);
  const sortRef = React.useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setIsSortOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentSortLabel = SORT_OPTIONS.find((s) => s.value === currentSort)?.label || '이름순 (A-Z)';

  return (
    <div className="h-9 bg-neutral-900 border-b border-neutral-800 px-3 flex items-center text-xs select-none gap-2 shrink-0">
      {/* Format Filter Buttons + Adjacent Sort Dropdown */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
        {FORMAT_OPTIONS.map((fmt) => {
          const isActive = currentFilter === fmt;
          const count = formatCounts[fmt] || 0;
          const displayLabel = fmt === 'ALL' ? '전체' : fmt;

          return (
            <button
              key={fmt}
              onClick={() => onSelectFilter(fmt)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
                isActive
                  ? 'bg-orange-500 text-white font-semibold shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
              }`}
            >
              <span>{displayLabel}</span>
              {count > 0 && (
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    isActive ? 'text-orange-100 opacity-90' : 'text-neutral-500'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}

        <span className="w-px h-4 bg-neutral-800 mx-1 shrink-0" />

        {/* Sort Dropdown Placed Directly Next to SVG Button */}
        <div className="relative shrink-0" ref={sortRef}>
          <button
            onClick={() => setIsSortOpen(!isSortOpen)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-neutral-800/80 border border-neutral-700/60 text-neutral-200 hover:bg-neutral-700/80 transition-colors shadow-sm"
            title="파일 정렬 기준 선택"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-orange-400" />
            <span className="font-medium">{currentSortLabel}</span>
            <ChevronDown className={`w-3 h-3 text-neutral-400 transition-transform ${isSortOpen ? 'rotate-180' : ''}`} />
          </button>

          {isSortOpen && (
            <div className="absolute left-0 top-full mt-1 w-44 bg-neutral-900 border border-neutral-700 rounded-lg shadow-xl z-30 py-1 animate-in fade-in zoom-in-95 duration-100">
              {SORT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    onSelectSort(opt.value);
                    setIsSortOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between transition-colors ${
                    currentSort === opt.value
                      ? 'bg-orange-500/20 text-orange-400 font-semibold'
                      : 'text-neutral-300 hover:bg-neutral-800'
                  }`}
                >
                  <span>{opt.label}</span>
                  {currentSort === opt.value && <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
