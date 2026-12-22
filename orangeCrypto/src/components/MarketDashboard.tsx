import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BellPlus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  Candle,
  ChartInterval,
  CoinSymbol,
  ExchangeId,
  MarketCatalogItem,
  PriceAlert,
  Ticker,
} from '../types';
import { SUPPORTED_COINS } from '../types';
import { formatPrice, formatVolume } from '../utils/format';
import { PriceChart } from './PriceChart';

interface MarketDashboardProps {
  exchange: ExchangeId;
  tickers: Ticker[];
  catalog: MarketCatalogItem[];
  selectedSymbol: CoinSymbol;
  onSelectSymbol: (symbol: CoinSymbol) => void;
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  candles: Candle[];
  candlesLoading: boolean;
  alerts: PriceAlert[];
  onOpenCreateAlert: (symbol: CoinSymbol) => void;
  onOpenWatchlistSettings: () => void;
}

export const MarketDashboard: React.FC<MarketDashboardProps> = ({
  exchange,
  tickers,
  catalog,
  selectedSymbol,
  onSelectSymbol,
  interval,
  onIntervalChange,
  candles,
  candlesLoading,
  alerts,
  onOpenCreateAlert,
  onOpenWatchlistSettings,
}) => {
  const [search, setSearch] = useState('');

  const selectedTicker = useMemo(
    () => tickers.find((t) => t.symbol === selectedSymbol) ?? null,
    [tickers, selectedSymbol]
  );

  const selectedMeta = useMemo(() => {
    const cat = catalog.find((c) => c.symbol === selectedSymbol);
    const def = SUPPORTED_COINS.find((c) => c.symbol === selectedSymbol);
    return {
      symbol: selectedSymbol,
      nameKo: selectedTicker?.nameKo ?? cat?.nameKo ?? def?.nameKo ?? selectedSymbol,
    };
  }, [selectedSymbol, selectedTicker, catalog]);

  const coinAlerts = useMemo(
    () => alerts.filter((a) => a.symbol === selectedSymbol && a.exchange === exchange),
    [alerts, selectedSymbol, exchange]
  );

  const filteredTickers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tickers;
    return tickers.filter(
      (t) =>
        t.symbol.toLowerCase().includes(q) ||
        t.nameKo.toLowerCase().includes(q) ||
        t.nameEn.toLowerCase().includes(q)
    );
  }, [tickers, search]);

  const isUp = (selectedTicker?.change24h ?? 0) >= 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Primary Column: Selected Coin Summary + Interactive Chart */}
      <div className="lg:col-span-8 space-y-5">
        {/* Coin Price Header Card */}
        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {selectedMeta.nameKo}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  {selectedMeta.symbol}/{exchange === 'upbit' ? 'KRW' : 'USDT'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{exchange === 'upbit' ? 'Upbit 실시간' : 'Binance 실시간'}</span>
              </div>

              <div className="flex flex-wrap items-baseline gap-3">
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight font-mono-tabular text-slate-900 dark:text-white">
                  {selectedTicker ? formatPrice(selectedTicker.price, exchange) : '시세 수신 중...'}
                </h1>
                {selectedTicker && (
                  <span
                    className={`inline-flex items-center gap-0.5 text-sm font-semibold font-mono-tabular ${
                      isUp
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {isUp ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ArrowDownRight className="w-4 h-4" />
                    )}
                    {isUp ? '+' : ''}
                    {selectedTicker.change24h.toFixed(2)}% (24h)
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenCreateAlert(selectedSymbol)}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 active:scale-[0.98] text-white text-sm font-semibold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BellPlus className="w-4 h-4" />
              <span>{selectedSymbol} 목표가 알림</span>
            </button>
          </div>

          {/* 24h High / Low / Volume Strip */}
          {selectedTicker && (
            <div className="grid grid-cols-3 gap-4 mt-5 pt-4 border-t border-slate-100 dark:border-[#1E2332] text-xs">
              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">24시간 최고</div>
                <div className="font-mono-tabular font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatPrice(selectedTicker.high24h, exchange)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">24시간 최저</div>
                <div className="font-mono-tabular font-semibold text-rose-600 dark:text-rose-400">
                  {formatPrice(selectedTicker.low24h, exchange)}
                </div>
              </div>
              <div>
                <div className="text-slate-500 dark:text-slate-400 mb-1">24시간 거래대금</div>
                <div className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {formatVolume(selectedTicker.volume24h, exchange)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Multi-Timeframe Price Chart */}
        <PriceChart
          candles={candles}
          loading={candlesLoading}
          exchange={exchange}
          symbol={selectedSymbol}
          interval={interval}
          onIntervalChange={onIntervalChange}
          currentPrice={selectedTicker?.price ?? null}
          activeAlerts={coinAlerts}
        />

        {/* Active Alerts for Selected Coin Summary Strip */}
        <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {selectedMeta.nameKo} ({selectedSymbol}) 감시 중인 알림 {coinAlerts.filter((a) => a.enabled).length}건
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                목표가 도달 후 지속 시 1분 간격으로 최대 5회 반복 푸시 알림이 전송됩니다.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenCreateAlert(selectedSymbol)}
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#2A3144] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2232] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            목표가 추가하기
          </button>
        </div>
      </div>

      {/* Secondary Column: Real-Time Market Watchlist */}
      <div className="lg:col-span-4 bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-[#1E2332] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                실시간 코인 시세 ({exchange === 'upbit' ? '업비트 KRW' : '바이낸스 USDT'})
              </h2>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                표시 중 {filteredTickers.length}종목
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenWatchlistSettings}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-[#222736] bg-slate-50 dark:bg-[#0B0D12] hover:bg-slate-100 dark:hover:bg-[#1C2232] text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-orange-500" />
              <span>종목 설정</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="코인명 또는 심볼 검색 (BTC, 비트코인)"
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-[#1E2332] lg:max-h-[540px] lg:overflow-y-auto">
          {tickers.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              실시간 거래소 시세를 불러오는 중입니다...
            </div>
          ) : filteredTickers.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              검색어와 일치하는 코인이 없습니다.
            </div>
          ) : (
            filteredTickers.map((t) => {
              const active = t.symbol === selectedSymbol;
              const positive = t.change24h >= 0;
              const activeAlertCount = alerts.filter(
                (a) => a.symbol === t.symbol && a.exchange === exchange && a.enabled
              ).length;

              return (
                <div
                  key={t.symbol}
                  className={`flex items-center justify-between gap-2 px-4 py-3 transition-colors ${
                    active
                      ? 'bg-orange-50/70 dark:bg-orange-500/10'
                      : 'hover:bg-slate-50 dark:hover:bg-[#191E2C]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectSymbol(t.symbol)}
                    className="flex-1 min-w-0 text-left flex items-center justify-between gap-3 min-h-[44px] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                          {t.nameKo}
                        </span>
                        <span className="text-xs font-mono-tabular text-slate-400 dark:text-slate-500">
                          {t.symbol}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeAlertCount > 0 ? `알림 ${activeAlertCount}개 감시 중` : `거래대금 ${formatVolume(t.volume24h, exchange)}`}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white">
                        {formatPrice(t.price, exchange)}
                      </div>
                      <div
                        className={`text-xs font-medium font-mono-tabular inline-flex items-center justify-end gap-0.5 ${
                          positive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {positive ? '▲' : '▼'} {positive ? '+' : ''}
                        {t.change24h.toFixed(2)}%
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenCreateAlert(t.symbol)}
                    aria-label={`${t.nameKo} 알림 설정`}
                    title={`${t.nameKo} 알림 추가`}
                    className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-orange-500 hover:bg-orange-500/10 transition-colors shrink-0 cursor-pointer"
                  >
                    <BellPlus className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
