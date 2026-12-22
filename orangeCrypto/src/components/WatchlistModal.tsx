import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ExchangeId, MarketCatalogItem } from '../types';
import { DEFAULT_WATCHLIST } from '../types';

interface WatchlistModalProps {
  open: boolean;
  onClose: () => void;
  watchlist: string[];
  catalog: MarketCatalogItem[];
  exchange: ExchangeId;
  onSaveWatchlist: (nextWatchlist: string[]) => Promise<void>;
}

export const WatchlistModal: React.FC<WatchlistModalProps> = ({
  open,
  onClose,
  watchlist,
  catalog,
  exchange,
  onSaveWatchlist,
}) => {
  const [draft, setDraft] = useState<string[]>(watchlist);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDraft(watchlist);
    setSearch('');
    setError(null);
  }, [open, watchlist]);

  const catalogBySymbol = useMemo(
    () => new Map(catalog.map((item) => [item.symbol, item])),
    [catalog]
  );

  const selectedSet = useMemo(() => new Set(draft), [draft]);

  const availableCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((item) => {
        if (exchange === 'upbit' && !item.upbitSupported) return false;
        if (exchange === 'binance' && !item.binanceSupported) return false;
        if (!q) return true;
        return (
          item.symbol.toLowerCase().includes(q) ||
          item.nameKo.toLowerCase().includes(q) ||
          item.nameEn.toLowerCase().includes(q)
        );
      })
      .slice(0, 80);
  }, [catalog, exchange, search]);

  if (!open) return null;

  const toggleSymbol = (symbol: string) => {
    setError(null);
    if (selectedSet.has(symbol)) {
      if (draft.length <= 1) {
        setError('실시간 시세 목록에는 최소 1개 이상의 종목이 남아있어야 합니다.');
        return;
      }
      setDraft((prev) => prev.filter((s) => s !== symbol));
    } else {
      if (draft.length >= 40) {
        setError('관심 종목은 최대 40개까지 등록할 수 있습니다.');
        return;
      }
      setDraft((prev) => [...prev, symbol]);
    }
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const temp = next[index];
      next[index] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleResetDefault = () => {
    setError(null);
    setDraft([...DEFAULT_WATCHLIST]);
  };

  const handleSave = async () => {
    if (draft.length === 0) {
      setError('최소 1개 이상의 종목을 선택해 주세요.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSaveWatchlist(draft);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '관심 종목 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="watchlist-modal-title"
    >
      <div className="w-full sm:max-w-2xl bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl shadow-2xl overflow-hidden max-h-[84dvh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 sm:py-4 border-b border-slate-100 dark:border-[#1E2332] flex items-center justify-between gap-3">
          <div>
            <h2 id="watchlist-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              실시간 관심 코인 선택 및 순서 설정
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {exchange === 'upbit' ? '업비트(KRW)' : '바이낸스(USDT)'} 상장 종목을 자유롭게 추가·제거하고 순서를 조정하세요.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1C2232] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Split */}
        <div className="flex-1 min-h-0 p-4 sm:p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Left: Selected Watchlist Order */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                현재 선택된 종목 ({draft.length}/40)
              </span>
              <button
                type="button"
                onClick={handleResetDefault}
                className="text-xs text-slate-500 hover:text-orange-500 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>기본 12종목</span>
              </button>
            </div>

            <div className="border border-slate-200 dark:border-[#222736] rounded-xl divide-y divide-slate-100 dark:divide-[#1E2332] max-h-[340px] overflow-y-auto bg-slate-50/50 dark:bg-[#0B0D12]">
              {draft.map((sym, idx) => {
                const info = catalogBySymbol.get(sym);
                return (
                  <div
                    key={sym}
                    className="px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-[11px] font-mono-tabular text-slate-400 w-4">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {info?.nameKo ?? sym}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-slate-400">
                          {sym}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`${sym} 위로 이동`}
                        className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-[#1C2232] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === draft.length - 1}
                        aria-label={`${sym} 아래로 이동`}
                        className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-[#1C2232] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleSymbol(sym)}
                        aria-label={`${sym} 제거`}
                        className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Search & Add from Live Exchange Catalog */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                거래소 전체 종목에서 추가
              </span>
              <span className="text-[11px] text-slate-400 font-mono-tabular">
                {catalog.length}개 지원
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="코인 검색 (예: 페페, PEPE, 비트코인캐시, BCH)"
                className="w-full min-h-[40px] pl-9 pr-3 text-xs rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
              />
            </div>

            <div className="border border-slate-200 dark:border-[#222736] rounded-xl divide-y divide-slate-100 dark:divide-[#1E2332] max-h-[292px] overflow-y-auto">
              {availableCatalog.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  검색 결과가 없습니다.
                </div>
              ) : (
                availableCatalog.map((item) => {
                  const isSelected = selectedSet.has(item.symbol);
                  return (
                    <button
                      key={item.symbol}
                      type="button"
                      onClick={() => toggleSymbol(item.symbol)}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#191E2C] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {item.nameKo}{' '}
                          <span className="font-mono-tabular text-slate-400 font-normal">
                            {item.symbol}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {item.nameEn}
                          {item.upbitSupported && item.binanceSupported
                            ? ' · 업비트/바이낸스'
                            : item.upbitSupported
                            ? ' · 업비트'
                            : ' · 바이낸스'}
                        </div>
                      </div>

                      <span
                        className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${
                          isSelected
                            ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                            : 'bg-slate-100 dark:bg-[#0B0D12] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3 h-3" />
                            <span>선택됨</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" />
                            <span>추가</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {error && (
          <div className="shrink-0 mx-4 sm:mx-5 mb-2 px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400">
            {error}
          </div>
        )}

        {/* Footer Actions */}
        <div className="shrink-0 px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-100 dark:border-[#1E2332] bg-white dark:bg-[#131722] flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-[#222736] text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1C2232] cursor-pointer"
          >
            취소
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="flex-[2] min-h-[44px] rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? '저장 중...' : `관심 종목 ${draft.length}개 적용`}
          </button>
        </div>
      </div>
    </div>
  );
};
