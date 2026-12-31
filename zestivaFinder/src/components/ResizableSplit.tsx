import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ResizableHorizontalSplitProps {
  ratio: number;
  defaultRatio: number;
  minLeftRatio?: number;
  maxLeftRatio?: number;
  onChangeRatio: (nextRatio: number) => void;
  left: React.ReactNode;
  right: React.ReactNode;
  className?: string;
}

export const ResizableHorizontalSplit: React.FC<ResizableHorizontalSplitProps> = ({
  ratio,
  defaultRatio,
  minLeftRatio = 0.24,
  maxLeftRatio = 0.76,
  onChangeRatio,
  left,
  right,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(true);
    },
    []
  );

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 12) return;
      const raw = (e.clientX - rect.left - 6) / (rect.width - 12);
      const clamped = Math.min(maxLeftRatio, Math.max(minLeftRatio, raw));
      onChangeRatio(clamped);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging, minLeftRatio, maxLeftRatio, onChangeRatio]);

  return (
    <div
      ref={containerRef}
      className={`flex flex-col lg:flex-row items-stretch min-h-0 ${className}`}
    >
      <div
        className="w-full max-lg:!basis-auto lg:h-full min-w-0 min-h-0 flex flex-col lg:grow-0 lg:shrink-0"
        style={{ flexBasis: `calc((100% - 12px) * ${ratio})` }}
      >
        {left}
      </div>

      {/* Interactive Horizontal Divider (Desktop) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="좌우 패널 크기 조절 (더블클릭 시 초기화)"
        title="좌우 드래그로 크기 조절 · 더블클릭 시 기본 비율로 복원"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => onChangeRatio(defaultRatio)}
        className="hidden lg:flex w-3 shrink-0 items-center justify-center cursor-col-resize group select-none"
      >
        <span
          className={`w-0.5 h-10 rounded-full transition-colors ${
            isDragging ? 'bg-orange-500 w-1' : 'bg-slate-300 group-hover:bg-orange-500 group-hover:w-1'
          }`}
        />
      </div>

      <div className="h-3 lg:hidden shrink-0" />

      <div className="flex-1 min-w-0 min-h-0 lg:h-full flex flex-col">{right}</div>
    </div>
  );
};

interface ResizableVerticalSplitProps {
  ratio: number;
  defaultRatio: number;
  minTopRatio?: number;
  maxTopRatio?: number;
  onChangeRatio: (nextRatio: number) => void;
  top: React.ReactNode;
  bottom: React.ReactNode;
  className?: string;
}

export const ResizableVerticalSplit: React.FC<ResizableVerticalSplitProps> = ({
  ratio,
  defaultRatio,
  minTopRatio = 0.36,
  maxTopRatio = 0.78,
  onChangeRatio,
  top,
  bottom,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  useEffect(() => {
    if (!isDragging) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height <= 0) return;
      const raw = (e.clientY - rect.top) / rect.height;
      const clamped = Math.min(maxTopRatio, Math.max(minTopRatio, raw));
      onChangeRatio(clamped);
    };

    const handlePointerUp = () => {
      setIsDragging(false);
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);

    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isDragging, minTopRatio, maxTopRatio, onChangeRatio]);

  return (
    <div ref={containerRef} className={`flex flex-col min-h-0 ${className}`}>
      <div
        className="w-full min-h-0 flex flex-col"
        style={{ flexBasis: `${ratio * 100}%`, flexGrow: 0, flexShrink: 0 }}
      >
        {top}
      </div>

      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="상하 영역 크기 조절 (더블클릭 시 초기화)"
        title="상하 드래그로 크기 조절 · 더블클릭 시 기본 비율로 복원"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => onChangeRatio(defaultRatio)}
        className="hidden lg:flex h-3 shrink-0 items-center justify-center cursor-row-resize group select-none"
      >
        <span
          className={`h-0.5 w-12 rounded-full transition-colors ${
            isDragging ? 'bg-orange-500 h-1' : 'bg-slate-300 group-hover:bg-orange-500 group-hover:h-1'
          }`}
        />
      </div>

      <div className="h-3 lg:hidden shrink-0" />

      <div className="flex-1 min-h-0 flex flex-col">{bottom}</div>
    </div>
  );
};
