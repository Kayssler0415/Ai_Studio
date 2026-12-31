import React, { useEffect, useRef, useState } from 'react';
import { TransferSpeedPoint } from '../types/finder';

interface SpeedGraphProps {
  points: TransferSpeedPoint[];
  currentSpeed: number;
  maxScaleMBps?: number;
  compact?: boolean;
}

export const SpeedGraph: React.FC<SpeedGraphProps> = ({
  points,
  currentSpeed,
  maxScaleMBps = 500,
  compact = false,
}) => {
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [plotSize, setPlotSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: compact ? 64 : 104,
  });

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.max(120, Math.round(rect.width));
      const nextH = Math.max(48, Math.round(rect.height));
      setPlotSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [compact]);

  const peakSpeed = points.reduce((m, p) => Math.max(m, p.speedMBps), 0);
  const nonZeroPoints = points.filter((p) => p.speedMBps > 0);
  const avgSpeed =
    nonZeroPoints.length > 0
      ? nonZeroPoints.reduce((acc, p) => acc + p.speedMBps, 0) / nonZeroPoints.length
      : 0;

  const effectiveMax = Math.max(
    50,
    Math.ceil((Math.max(peakSpeed, currentSpeed) * 1.15) / 50) * 50,
    maxScaleMBps > 0 ? Math.min(maxScaleMBps, Math.max(100, peakSpeed * 1.15)) : 100
  );

  const svgW = plotSize.width;
  const svgH = plotSize.height;
  const padX = 5;
  const padY = 6;
  const innerW = Math.max(1, svgW - padX * 2);
  const innerH = Math.max(1, svgH - padY * 2);

  const coords = points.map((p, idx) => {
    const x =
      points.length <= 1
        ? padX + innerW
        : padX + (idx / (points.length - 1)) * innerW;
    const clamped = Math.min(effectiveMax, Math.max(0, p.speedMBps));
    const y = padY + innerH - (clamped / effectiveMax) * innerH;
    return { x, y, speed: p.speedMBps, label: p.label };
  });

  const linePath =
    coords.length > 0
      ? coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
      : '';

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
      : '';

  const yTickRatios = compact ? [1, 0] : [1, 0.5, 0];
  const gradientId = compact ? 'orangeSpeedFillCompact' : 'orangeSpeedFillFull';

  return (
    <div
      className={`bg-white border border-slate-200 rounded-xl h-full flex flex-col min-h-0 ${
        compact ? 'px-4 py-2.5' : 'px-4 py-3.5'
      }`}
    >
      {/* Header Row */}
      <div className={`flex flex-wrap items-center justify-between gap-3 shrink-0 ${compact ? 'mb-1.5' : 'mb-2.5'}`}>
        <div className="min-w-0">
          <h3 className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-slate-900 truncate`}>
            {compact ? '실시간 전송 속도' : '실시간 파일 전송 속도 그래프'}
          </h3>
          {!compact && (
            <p className="text-xs text-slate-500 truncate mt-0.5">
              USB-C / Thunderbolt I/O 스트림 처리량 (MB/s)
            </p>
          )}
        </div>

        {compact ? (
          <div className="flex items-center gap-3 text-[11px] shrink-0">
            <span className="text-slate-500">
              현재{' '}
              <strong className="font-mono-tabular text-orange-600 font-semibold">
                {currentSpeed.toFixed(1)} MB/s
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-500">
              평균{' '}
              <strong className="font-mono-tabular text-slate-800 font-semibold">
                {avgSpeed.toFixed(1)}
              </strong>
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-500">
              최고{' '}
              <strong className="font-mono-tabular text-slate-800 font-semibold">
                {peakSpeed.toFixed(1)} MB/s
              </strong>
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-6 text-xs shrink-0">
            <div>
              <span className="text-slate-500 block">현재 속도</span>
              <span className="text-base font-semibold font-mono-tabular text-orange-600">
                {currentSpeed.toFixed(1)} MB/s
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">평균 속도</span>
              <span className="text-base font-semibold font-mono-tabular text-slate-900">
                {avgSpeed.toFixed(1)} MB/s
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">최고 속도</span>
              <span className="text-base font-semibold font-mono-tabular text-slate-900">
                {peakSpeed.toFixed(1)} MB/s
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Chart Area: HTML Axis Labels + 1:1 Measured SVG Plot (Zero text/aspect distortion) */}
      <div className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 flex items-stretch gap-2">
          {!compact && (
            <div className="w-8 shrink-0 flex flex-col justify-between items-end py-[2px] text-[10px] font-mono-tabular text-slate-400 select-none leading-none">
              {yTickRatios.map((ratio) => (
                <span key={ratio}>{Math.round(effectiveMax * ratio)}</span>
              ))}
            </div>
          )}

          <div
            ref={plotRef}
            className={`relative flex-1 min-w-0 ${compact ? 'min-h-[54px]' : 'min-h-[96px]'}`}
          >
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="absolute inset-0 w-full h-full block overflow-visible"
              role="img"
              aria-label="실시간 전송 속도 추이 차트"
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#EA580C" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#EA580C" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {yTickRatios.map((ratio) => {
                const y = padY + innerH - ratio * innerH;
                return (
                  <line
                    key={ratio}
                    x1={padX}
                    y1={y}
                    x2={svgW - padX}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray={ratio === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                );
              })}

              {coords.length > 1 && (
                <>
                  <path d={areaPath} fill={`url(#${gradientId})`} />
                  <path
                    d={linePath}
                    fill="none"
                    stroke="#EA580C"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {coords.length > 0 && (
                <circle
                  cx={coords[coords.length - 1].x}
                  cy={coords[coords.length - 1].y}
                  r="3.5"
                  fill="#EA580C"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              )}
            </svg>
          </div>
        </div>

        {!compact && coords.length > 1 && (
          <div className="pl-10 pr-1 pt-1 flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 shrink-0 select-none">
            <span>{coords[0].label}</span>
            <span>{coords[coords.length - 1].label}</span>
          </div>
        )}
      </div>
    </div>
  );
};
