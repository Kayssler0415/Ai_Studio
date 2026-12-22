import React, { useEffect, useMemo, useState } from 'react';
import { Activity, BellRing, TrendingDown, TrendingUp, X } from 'lucide-react';
import type {
  AlertMode,
  CoinSymbol,
  ExchangeId,
  MarketCatalogItem,
  PercentDirection,
  PriceAlert,
  Ticker,
  VolatilityWindowMin,
} from '../types';
import { SUPPORTED_COINS, VOLATILITY_WINDOW_OPTIONS } from '../types';
import { formatPrice } from '../utils/format';

export interface AlertSavePayload {
  id?: string;
  symbol: CoinSymbol;
  exchange: ExchangeId;
  mode: AlertMode;
  lowPrice: number | null;
  highPrice: number | null;
  windowMinutes?: VolatilityWindowMin;
  percentThreshold?: number | null;
  percentDirection?: PercentDirection;
  repeatMax: number;
  repeatIntervalSec: number;
  note?: string;
}

interface AlertModalProps {
  open: boolean;
  onClose: () => void;
  editingAlert: PriceAlert | null;
  initialSymbol: CoinSymbol;
  initialExchange: ExchangeId;
  tickersByExchange: Record<ExchangeId, Ticker[]>;
  watchlist: string[];
  catalog: MarketCatalogItem[];
  onSave: (payload: AlertSavePayload) => Promise<void>;
}

function roundForExchange(val: number, exchange: ExchangeId): string {
  if (exchange === 'upbit') {
    if (val >= 1000) return String(Math.round(val));
    if (val >= 10) return val.toFixed(1);
    return val.toFixed(3);
  }
  if (val >= 100) return val.toFixed(2);
  if (val >= 1) return val.toFixed(4);
  return val.toFixed(6);
}

export const AlertModal: React.FC<AlertModalProps> = ({
  open,
  onClose,
  editingAlert,
  initialSymbol,
  initialExchange,
  tickersByExchange,
  watchlist,
  catalog,
  onSave,
}) => {
  const [symbol, setSymbol] = useState<CoinSymbol>(initialSymbol);
  const [exchange, setExchange] = useState<ExchangeId>(initialExchange);
  const [mode, setMode] = useState<AlertMode>('price');
  const [lowInput, setLowInput] = useState('');
  const [highInput, setHighInput] = useState('');
  const [windowMinutes, setWindowMinutes] = useState<VolatilityWindowMin>(60);
  const [percentInput, setPercentInput] = useState('5');
  const [percentDirection, setPercentDirection] = useState<PercentDirection>('both');
  const [repeatMax, setRepeatMax] = useState(5);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingAlert) {
      setSymbol(editingAlert.symbol);
      setExchange(editingAlert.exchange);
      setMode(editingAlert.mode ?? 'price');
      setLowInput(editingAlert.lowPrice !== null ? String(editingAlert.lowPrice) : '');
      setHighInput(editingAlert.highPrice !== null ? String(editingAlert.highPrice) : '');
      setWindowMinutes(editingAlert.windowMinutes ?? 60);
      setPercentInput(
        editingAlert.percentThreshold !== undefined && editingAlert.percentThreshold !== null
          ? String(editingAlert.percentThreshold)
          : '5'
      );
      setPercentDirection(editingAlert.percentDirection ?? 'both');
      setRepeatMax(editingAlert.repeatMax);
      setNote(editingAlert.note ?? '');
    } else {
      setSymbol(initialSymbol);
      setExchange(initialExchange);
      setMode('price');
      setLowInput('');
      setHighInput('');
      setWindowMinutes(60);
      setPercentInput('5');
      setPercentDirection('both');
      setRepeatMax(5);
      setNote('');
    }
  }, [open, editingAlert, initialSymbol, initialExchange]);

  const currentTicker = useMemo(() => {
    const list = tickersByExchange[exchange] ?? [];
    return list.find((t) => t.symbol === symbol) ?? null;
  }, [tickersByExchange, exchange, symbol]);

  const coinOptions = useMemo(() => {
    const syms = new Set<string>(watchlist);
    if (symbol) syms.add(symbol);
    return Array.from(syms).map((s) => {
      const cat = catalog.find((c) => c.symbol === s);
      const def = SUPPORTED_COINS.find((c) => c.symbol === s);
      return {
        symbol: s,
        nameKo: cat?.nameKo ?? def?.nameKo ?? s,
      };
    });
  }, [watchlist, catalog, symbol]);

  if (!open) return null;

  const applyLowPreset = (pct: number) => {
    if (!currentTicker) return;
    const val = currentTicker.price * (1 + pct / 100);
    setLowInput(roundForExchange(val, exchange));
  };

  const applyHighPreset = (pct: number) => {
    if (!currentTicker) return;
    const val = currentTicker.price * (1 + pct / 100);
    setHighInput(roundForExchange(val, exchange));
  };

  const windowLabel =
    VOLATILITY_WINDOW_OPTIONS.find((o) => o.value === windowMinutes)?.label ?? `${windowMinutes}분`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'percent') {
      const pctVal = Number(percentInput);
      if (!Number.isFinite(pctVal) || pctVal < 0.1 || pctVal > 100) {
        setError('변동률은 0.1% ~ 100% 사이의 숫자로 입력해 주세요.');
        return;
      }
      setSubmitting(true);
      try {
        await onSave({
          id: editingAlert?.id,
          symbol,
          exchange,
          mode: 'percent',
          lowPrice: null,
          highPrice: null,
          windowMinutes,
          percentThreshold: Number(pctVal.toFixed(2)),
          percentDirection,
          repeatMax,
          repeatIntervalSec: 60,
          note: note.trim() || undefined,
        });
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : '알림 저장 중 오류가 발생했습니다.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const lowPrice = lowInput.trim() === '' ? null : Number(lowInput);
    const highPrice = highInput.trim() === '' ? null : Number(highInput);

    if (lowPrice === null && highPrice === null) {
      setError('최저 목표가 또는 최고 목표가 중 최소 한 가지를 입력해 주세요.');
      return;
    }
    if (lowPrice !== null && (!Number.isFinite(lowPrice) || lowPrice <= 0)) {
      setError('최저 목표가는 0보다 큰 숫자여야 합니다.');
      return;
    }
    if (highPrice !== null && (!Number.isFinite(highPrice) || highPrice <= 0)) {
      setError('최고 목표가는 0보다 큰 숫자여야 합니다.');
      return;
    }
    if (lowPrice !== null && highPrice !== null && lowPrice >= highPrice) {
      setError('최저 목표가는 최고 목표가보다 낮아야 합니다.');
      return;
    }

    setSubmitting(true);
    try {
      await onSave({
        id: editingAlert?.id,
        symbol,
        exchange,
        mode: 'price',
        lowPrice,
        highPrice,
        repeatMax,
        repeatIntervalSec: 60,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '알림 저장 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-modal-title"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl shadow-2xl overflow-hidden max-h-[84dvh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-[#1E2332] flex items-center justify-between">
          <div>
            <h2 id="alert-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              {editingAlert ? '알림 설정 수정' : '새 시세 알림 설정'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              목표가 또는 시간 기준 변동률 도달 시 1분 간격 반복 푸시
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C2232] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Shell */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Coin & Exchange Selector */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                거래소
              </label>
              <select
                value={exchange}
                disabled={Boolean(editingAlert)}
                onChange={(e) => setExchange(e.target.value as ExchangeId)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-medium text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              >
                <option value="upbit">업비트 (KRW)</option>
                <option value="binance">바이낸스 (USDT)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                암호화폐
              </label>
              <select
                value={symbol}
                disabled={Boolean(editingAlert)}
                onChange={(e) => setSymbol(e.target.value as CoinSymbol)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-medium text-slate-900 dark:text-white disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              >
                {coinOptions.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.nameKo} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Current Live Reference Price */}
          <div className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200/80 dark:border-[#222736] flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              현재 실시간 시세
            </span>
            <span className="text-base font-bold font-mono-tabular text-slate-900 dark:text-white">
              {currentTicker ? formatPrice(currentTicker.price, exchange) : '조회 중...'}
            </span>
          </div>

          {/* Alert Condition Type Switch */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              알림 방식
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-[#0B0D12] border border-slate-200/70 dark:border-[#222736] rounded-xl">
              <button
                type="button"
                onClick={() => setMode('price')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === 'price'
                    ? 'bg-white dark:bg-[#1E2538] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                목표가 (최저/최고)
              </button>
              <button
                type="button"
                onClick={() => setMode('percent')}
                className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mode === 'percent'
                    ? 'bg-white dark:bg-[#1E2538] text-orange-600 dark:text-orange-400 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span>시간 변동률 (±N%)</span>
              </button>
            </div>
          </div>

          {mode === 'price' ? (
            <>
              {/* Low Target Price */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>최저 목표가 (이하 하락 시 알림)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {[-1, -3, -5].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyLowPreset(pct)}
                        className="px-2 py-1 text-[11px] font-mono-tabular font-medium rounded-lg bg-slate-100 dark:bg-[#1C2232] text-slate-700 dark:text-slate-300 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={lowInput}
                  onChange={(e) => setLowInput(e.target.value)}
                  placeholder={exchange === 'upbit' ? '예: 62000000 (미입력 시 사용 안 함)' : '예: 45000 (미입력 시 사용 안 함)'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-mono-tabular text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>

              {/* High Target Price */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>최고 목표가 (이상 상승 시 알림)</span>
                  </label>
                  <div className="flex items-center gap-1">
                    {[1, 3, 5].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyHighPreset(pct)}
                        className="px-2 py-1 text-[11px] font-mono-tabular font-medium rounded-lg bg-slate-100 dark:bg-[#1C2232] text-slate-700 dark:text-slate-300 hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        +{pct}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={highInput}
                  onChange={(e) => setHighInput(e.target.value)}
                  placeholder={exchange === 'upbit' ? '예: 67000000 (미입력 시 사용 안 함)' : '예: 49500 (미입력 시 사용 안 함)'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-mono-tabular text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
            </>
          ) : (
            <div className="space-y-4">
              {/* Time Window */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  비교 기준 시간
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {VOLATILITY_WINDOW_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setWindowMinutes(opt.value)}
                      className={`min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        windowMinutes === opt.value
                          ? 'bg-orange-500 text-white'
                          : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Direction Preference */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  감지 방향
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { value: 'both' as PercentDirection, label: '급등·급락 (±)' },
                    { value: 'up' as PercentDirection, label: '급등만 (+)' },
                    { value: 'down' as PercentDirection, label: '급락만 (-)' },
                  ].map((dir) => (
                    <button
                      key={dir.value}
                      type="button"
                      onClick={() => setPercentDirection(dir.value)}
                      className={`min-h-[40px] px-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        percentDirection === dir.value
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {dir.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Percentage Threshold */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-orange-600 dark:text-orange-400">
                    변동률 기준 (%)
                  </label>
                  <div className="flex items-center gap-1">
                    {[1, 3, 5, 10].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setPercentInput(String(pct))}
                        className="px-2 py-1 text-[11px] font-mono-tabular font-medium rounded-lg bg-slate-100 dark:bg-[#1C2232] text-slate-700 dark:text-slate-300 hover:bg-orange-500/15 hover:text-orange-600 dark:hover:text-orange-400 transition-colors cursor-pointer"
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="100"
                  inputMode="decimal"
                  value={percentInput}
                  onChange={(e) => setPercentInput(e.target.value)}
                  placeholder="예: 5 (5% 변동 시 알림)"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm font-mono-tabular text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
                />
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0B0D12] border border-slate-200/70 dark:border-[#222736] rounded-xl px-3 py-2">
                  최근 <strong className="text-slate-700 dark:text-slate-200">{windowLabel} 전 시세</strong> 대비{' '}
                  <strong className="text-orange-600 dark:text-orange-400">
                    {percentDirection === 'up' ? '+' : percentDirection === 'down' ? '-' : '±'}
                    {percentInput || '0'}%
                  </strong>{' '}
                  이상 변동하면 즉시 푸시 알림을 보냅니다.
                </p>
              </div>
            </div>
          )}

          {/* Repeat Count Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <BellRing className="w-3.5 h-3.5 text-orange-500" />
                <span>조건 도달 지속 시 1분 단위 반복 횟수</span>
              </label>
              <span className="text-xs font-mono-tabular font-semibold text-orange-600 dark:text-orange-400">
                최대 {repeatMax}회
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRepeatMax(n)}
                  className={`min-h-[40px] rounded-xl text-xs font-semibold font-mono-tabular transition-colors cursor-pointer ${
                    repeatMax === n
                      ? 'bg-orange-500 text-white'
                      : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {n}회
                </button>
              ))}
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              메모 (선택)
            </label>
            <input
              type="text"
              maxLength={80}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="예: 급등락 스캘핑 감지 / 분할 매수 대기"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </div>
            )}
          </div>

          {/* Submit Footer (Always pinned & clear of system buttons) */}
          <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-100 dark:border-[#1E2332] bg-white dark:bg-[#131722] flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[46px] rounded-xl border border-slate-200 dark:border-[#222736] text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2232] transition-colors cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-[2] min-h-[46px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting ? '저장 중...' : editingAlert ? '알림 수정 저장' : '알림 감시 시작'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
