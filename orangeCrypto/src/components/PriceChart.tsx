import React, { useMemo, useState } from 'react';
import { CandlestickChart, LineChart, TrendingDown, TrendingUp } from 'lucide-react';
import type { Candle, ChartInterval, ExchangeId, PriceAlert } from '../types';
import { CHART_INTERVALS } from '../types';
import { formatChartTime, formatCompactNumber, formatPrice } from '../utils/format';

interface PriceChartProps {
  candles: Candle[];
  loading: boolean;
  exchange: ExchangeId;
  symbol: string;
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  currentPrice: number | null;
  activeAlerts: PriceAlert[];
}

export const PriceChart: React.FC<PriceChartProps> = ({
  candles,
  loading,
  exchange,
  symbol,
  interval,
  onIntervalChange,
  currentPrice,
  activeAlerts,
}) => {
  const [chartType, setChartType] = useState<'candle' | 'area'>('candle');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const targetLines = useMemo(() => {
    const highs = activeAlerts
      .filter((a) => a.enabled && a.highPrice !== null)
      .map((a) => a.highPrice as number);
    const lows = activeAlerts
      .filter((a) => a.enabled && a.lowPrice !== null)
      .map((a) => a.lowPrice as number);
    return {
      high: highs.length > 0 ? Math.min(...highs) : null,
      low: lows.length > 0 ? Math.max(...lows) : null,
    };
  }, [activeAlerts]);

  const width = 820;
  const height = 340;
  const padTop = 18;
  const padBottom = 34;
  const padLeft = 14;
  const padRight = 78;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const { minPrice, maxPrice } = useMemo(() => {
    if (candles.length === 0) return { minPrice: 0, maxPrice: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const c of candles) {
      if (c.low < min) min = c.low;
      if (c.high > max) max = c.high;
    }
    if (currentPrice !== null) {
      if (currentPrice < min) min = currentPrice;
      if (currentPrice > max) max = currentPrice;
    }
    if (targetLines.high !== null && targetLines.high <= max * 1.15 && targetLines.high >= min * 0.85) {
      max = Math.max(max, targetLines.high);
    }
    if (targetLines.low !== null && targetLines.low <= max * 1.15 && targetLines.low >= min * 0.85) {
      min = Math.min(min, targetLines.low);
    }
    const span = max - min || max * 0.01 || 1;
    return {
      minPrice: min - span * 0.08,
      maxPrice: max + span * 0.08,
    };
  }, [candles, currentPrice, targetLines]);

  const priceToY = (p: number): number => {
    const span = maxPrice - minPrice || 1;
    return padTop + ((maxPrice - p) / span) * plotH;
  };

  const activeCandle =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles.length > 0
      ? candles[candles.length - 1]
      : null;

  const yTicks = useMemo(() => {
    const steps = 4;
    const arr: number[] = [];
    for (let i = 0; i <= steps; i++) {
      arr.push(minPrice + ((maxPrice - minPrice) * i) / steps);
    }
    return arr;
  }, [minPrice, maxPrice]);

  const areaPath = useMemo(() => {
    if (candles.length === 0) return { line: '', fill: '' };
    const step = plotW / Math.max(1, candles.length - 1);
    const pts = candles.map((c, idx) => {
      const x = padLeft + idx * step;
      const y = priceToY(c.close);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = `M ${pts.join(' L ')}`;
    const bottomY = (padTop + plotH).toFixed(1);
    const fill = `${line} L ${(padLeft + (candles.length - 1) * step).toFixed(1)},${bottomY} L ${padLeft},${bottomY} Z`;
    return { line, fill };
  }, [candles, minPrice, maxPrice, plotW, plotH]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (candles.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padLeft, Math.min(padLeft + plotW, relX));
    const ratio = (clamped - padLeft) / plotW;
    const idx = Math.min(candles.length - 1, Math.max(0, Math.round(ratio * (candles.length - 1))));
    setHoverIdx(idx);
  };

  const isUpCandle = activeCandle ? activeCandle.close >= activeCandle.open : true;

  return (
    <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-4 sm:p-5">
      {/* Toolbar: Timeframes & Chart Type */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-[#1E2332]">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B0D12] rounded-xl overflow-x-auto max-w-full">
          {CHART_INTERVALS.map((item) => {
            const active = interval === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onIntervalChange(item.value)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-orange-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B0D12] rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setChartType('candle')}
            aria-label="캔들 차트"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              chartType === 'candle'
                ? 'bg-white dark:bg-[#1C2232] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <CandlestickChart className="w-3.5 h-3.5" />
            <span>캔들</span>
          </button>
          <button
            type="button"
            onClick={() => setChartType('area')}
            aria-label="라인 차트"
            className={`min-h-[36px] px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              chartType === 'area'
                ? 'bg-white dark:bg-[#1C2232] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" />
            <span>라인</span>
          </button>
        </div>
      </div>

      {/* OHLCV Hover Telemetry Strip (Unboxed clean metadata) */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs text-slate-500 dark:text-slate-400">
        {activeCandle ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular">
            <span className="text-slate-700 dark:text-slate-200 font-medium">
              {formatChartTime(activeCandle.time, interval)}
            </span>
            <span>시 {formatCompactNumber(activeCandle.open, exchange)}</span>
            <span className="text-emerald-600 dark:text-emerald-400">
              고 {formatCompactNumber(activeCandle.high, exchange)}
            </span>
            <span className="text-rose-600 dark:text-rose-400">
              저 {formatCompactNumber(activeCandle.low, exchange)}
            </span>
            <span className={isUpCandle ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
              종 {formatCompactNumber(activeCandle.close, exchange)}
            </span>
          </div>
        ) : (
          <span>차트 데이터를 불러오는 중입니다...</span>
        )}

        {(targetLines.high !== null || targetLines.low !== null) && (
          <div className="flex items-center gap-3 text-xs font-mono-tabular">
            {targetLines.high !== null && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <TrendingUp className="w-3.5 h-3.5" />
                목표 최고 {formatPrice(targetLines.high, exchange)}
              </span>
            )}
            {targetLines.low !== null && (
              <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                <TrendingDown className="w-3.5 h-3.5" />
                목표 최저 {formatPrice(targetLines.low, exchange)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Main Chart Viewport */}
      <div className="relative w-full aspect-[16/9] sm:aspect-[21/9] min-h-[240px] select-none touch-none">
        {loading && candles.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center rounded-xl bg-slate-50 dark:bg-[#0B0D12] text-sm text-slate-500 dark:text-slate-400">
            {symbol} 실시간 차트를 불러오는 중입니다...
          </div>
        ) : candles.length === 0 ? (
          <div className="w-full h-full flex items-center justify-center rounded-xl bg-slate-50 dark:bg-[#0B0D12] text-sm text-slate-500 dark:text-slate-400">
            차트 데이터를 가져올 수 없습니다. 잠시 후 다시 시도해 주세요.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-full overflow-visible"
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label={`${symbol} ${interval} 가격 차트`}
          >
            <defs>
              <linearGradient id="orangeChartFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F97316" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#F97316" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines + Price Axis */}
            {yTicks.map((tick, idx) => {
              const y = priceToY(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={y}
                    x2={padLeft + plotW}
                    y2={y}
                    className="stroke-slate-100 dark:stroke-[#1E2332]"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft + plotW + 8}
                    y={y + 4}
                    className="fill-slate-400 dark:fill-slate-500 text-[11px] font-mono-tabular"
                  >
                    {formatCompactNumber(tick, exchange)}
                  </text>
                </g>
              );
            })}

            {/* X-axis Time Labels */}
            {candles.length > 4 &&
              [0, 0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const cIdx = Math.min(candles.length - 1, Math.round(ratio * (candles.length - 1)));
                const x = padLeft + (cIdx / Math.max(1, candles.length - 1)) * plotW;
                return (
                  <text
                    key={idx}
                    x={x}
                    y={height - 10}
                    textAnchor={idx === 0 ? 'start' : idx === 4 ? 'end' : 'middle'}
                    className="fill-slate-400 dark:fill-slate-500 text-[11px] font-mono-tabular"
                  >
                    {formatChartTime(candles[cIdx].time, interval)}
                  </text>
                );
              })}

            {/* Chart Body */}
            {chartType === 'area' ? (
              <>
                <path d={areaPath.fill} fill="url(#orangeChartFill)" />
                <path
                  d={areaPath.line}
                  fill="none"
                  stroke="#F97316"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            ) : (
              candles.map((c, idx) => {
                const step = plotW / Math.max(1, candles.length);
                const cx = padLeft + idx * step + step * 0.5;
                const bodyW = Math.max(2.2, Math.min(8, step * 0.62));
                const isUp = c.close >= c.open;
                const color = isUp ? '#10B981' : '#EF4444';
                const yHigh = priceToY(c.high);
                const yLow = priceToY(c.low);
                const yOpen = priceToY(c.open);
                const yClose = priceToY(c.close);
                const rectY = Math.min(yOpen, yClose);
                const rectH = Math.max(1.5, Math.abs(yClose - yOpen));

                return (
                  <g key={c.time} opacity={hoverIdx === null || hoverIdx === idx ? 1 : 0.72}>
                    <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.2" />
                    <rect
                      x={cx - bodyW / 2}
                      y={rectY}
                      width={bodyW}
                      height={rectH}
                      rx="1"
                      fill={color}
                    />
                  </g>
                );
              })
            )}

            {/* Target High Line */}
            {targetLines.high !== null &&
              targetLines.high >= minPrice &&
              targetLines.high <= maxPrice && (
                <g>
                  <line
                    x1={padLeft}
                    y1={priceToY(targetLines.high)}
                    x2={padLeft + plotW}
                    y2={priceToY(targetLines.high)}
                    stroke="#10B981"
                    strokeWidth="1.4"
                    strokeDasharray="5 4"
                  />
                  <rect
                    x={padLeft + 6}
                    y={priceToY(targetLines.high) - 18}
                    width="54"
                    height="16"
                    rx="4"
                    fill="#10B981"
                  />
                  <text
                    x={padLeft + 33}
                    y={priceToY(targetLines.high) - 7}
                    textAnchor="middle"
                    className="fill-white text-[10px] font-medium"
                  >
                    최고 목표
                  </text>
                </g>
              )}

            {/* Target Low Line */}
            {targetLines.low !== null &&
              targetLines.low >= minPrice &&
              targetLines.low <= maxPrice && (
                <g>
                  <line
                    x1={padLeft}
                    y1={priceToY(targetLines.low)}
                    x2={padLeft + plotW}
                    y2={priceToY(targetLines.low)}
                    stroke="#EF4444"
                    strokeWidth="1.4"
                    strokeDasharray="5 4"
                  />
                  <rect
                    x={padLeft + 6}
                    y={priceToY(targetLines.low) + 3}
                    width="54"
                    height="16"
                    rx="4"
                    fill="#EF4444"
                  />
                  <text
                    x={padLeft + 33}
                    y={priceToY(targetLines.low) + 14}
                    textAnchor="middle"
                    className="fill-white text-[10px] font-medium"
                  >
                    최저 목표
                  </text>
                </g>
              )}

            {/* Live Current Price Line */}
            {currentPrice !== null && currentPrice >= minPrice && currentPrice <= maxPrice && (
              <g>
                <line
                  x1={padLeft}
                  y1={priceToY(currentPrice)}
                  x2={padLeft + plotW}
                  y2={priceToY(currentPrice)}
                  stroke="#F97316"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <rect
                  x={padLeft + plotW + 4}
                  y={priceToY(currentPrice) - 10}
                  width="70"
                  height="20"
                  rx="5"
                  fill="#F97316"
                />
                <text
                  x={padLeft + plotW + 39}
                  y={priceToY(currentPrice) + 4}
                  textAnchor="middle"
                  className="fill-white text-[10.5px] font-mono-tabular font-semibold"
                >
                  {formatCompactNumber(currentPrice, exchange)}
                </text>
              </g>
            )}

            {/* Hover Crosshair */}
            {hoverIdx !== null && candles[hoverIdx] && (
              <g>
                {(() => {
                  const step = plotW / Math.max(1, candles.length);
                  const hx =
                    chartType === 'area'
                      ? padLeft + (hoverIdx / Math.max(1, candles.length - 1)) * plotW
                      : padLeft + hoverIdx * step + step * 0.5;
                  const hy = priceToY(candles[hoverIdx].close);
                  return (
                    <>
                      <line
                        x1={hx}
                        y1={padTop}
                        x2={hx}
                        y2={padTop + plotH}
                        className="stroke-slate-400 dark:stroke-slate-500"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                      <circle cx={hx} cy={hy} r="4" fill="#F97316" stroke="#FFFFFF" strokeWidth="1.5" />
                    </>
                  );
                })()}
              </g>
            )}
          </svg>
        )}
      </div>
    </div>
  );
};
