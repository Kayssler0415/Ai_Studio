import React, { useState } from 'react';
import { Check, Copy, FileText, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import type { DailyReport, ExchangeId } from '../types';
import { formatDateTime, formatPrice } from '../utils/format';

interface DailyReportViewProps {
  report: DailyReport | null;
  loading: boolean;
  exchange: ExchangeId;
  onRefresh: () => Promise<void>;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  report,
  loading,
  exchange,
  onRefresh,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopyReport = async () => {
    if (!report) return;
    const lines = [
      `[오렌지 트립토 · 일일 알림 리포트] (${report.date})`,
      `거래소: ${exchange === 'upbit' ? '업비트(KRW)' : '바이낸스(USDT)'}`,
      `요약: ${report.summaryText}`,
      `- 등록 알림: ${report.totalAlertsConfigured}건 (감시 중 ${report.activeAlertsCount}건)`,
      `- 오늘 목표가 도달: ${report.triggeredEventsCount}건`,
      `- 푸시 발송: ${report.pushSentCount}회 · 방해금지 보류: ${report.suppressedQuietCount}건 · 확인 완료: ${report.acknowledgedCount}건`,
      '',
      '[코인별 도달 현황]',
      ...(report.coinBreakdown.length > 0
        ? report.coinBreakdown.map(
            (c) =>
              `• ${c.nameKo}(${c.symbol}): 최고 ${c.highHits}회 / 최저 ${c.lowHits}회 / 수면보류 ${c.suppressed}회`
          )
        : ['• 오늘 목표가 도달 기록이 없습니다.']),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  if (loading && !report) {
    return (
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
        일일 리포트를 집계하는 중입니다...
      </div>
    );
  }

  if (!report) return null;

  return (
    <div className="space-y-6">
      {/* Report Header & Summary */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                {report.date} · 생성 {formatDateTime(report.generatedAt)}
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                오늘의 암호화폐 알림 일일 리포트
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#222736] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1C2232] flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>새로고침</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '복사됨' : '리포트 복사'}</span>
            </button>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0D12] border border-slate-200/70 dark:border-[#222736] rounded-xl p-4">
          {report.summaryText}
        </p>

        {/* 4 KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12]">
            <div className="text-xs text-slate-500 dark:text-slate-400">감시 중인 알림</div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-1">
              {report.activeAlertsCount}
              <span className="text-xs font-normal text-slate-400 ml-1">/ {report.totalAlertsConfigured}</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12]">
            <div className="text-xs text-slate-500 dark:text-slate-400">오늘 푸시 발송</div>
            <div className="text-2xl font-bold font-mono-tabular text-orange-600 dark:text-orange-400 mt-1">
              {report.pushSentCount}회
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12]">
            <div className="text-xs text-slate-500 dark:text-slate-400">방해 금지 보류</div>
            <div className="text-2xl font-bold font-mono-tabular text-amber-600 dark:text-amber-400 mt-1">
              {report.suppressedQuietCount}건
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12]">
            <div className="text-xs text-slate-500 dark:text-slate-400">사용자 확인 완료</div>
            <div className="text-2xl font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-1">
              {report.acknowledgedCount}건
            </div>
          </div>
        </div>
      </div>

      {/* Bottom 2-Column Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Coin Breakdown */}
        <div className="lg:col-span-7 bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E2332]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              코인별 오늘의 알림 발생 요약
            </h3>
          </div>

          {report.coinBreakdown.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              오늘 목표가에 도달한 코인 알림이 아직 없습니다.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-[#1E2332]">
                  <tr>
                    <th className="text-left font-medium px-5 py-3">코인</th>
                    <th className="text-right font-medium px-4 py-3">최고 돌파</th>
                    <th className="text-right font-medium px-4 py-3">최저 이탈</th>
                    <th className="text-right font-medium px-4 py-3">수면 보류</th>
                    <th className="text-right font-medium px-5 py-3">현재 시세</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E2332] font-mono-tabular">
                  {report.coinBreakdown.map((row) => (
                    <tr key={row.symbol} className="hover:bg-slate-50 dark:hover:bg-[#191E2C]">
                      <td className="px-5 py-3 font-sans">
                        <span className="font-semibold text-slate-900 dark:text-white">{row.nameKo}</span>
                        <span className="text-xs text-slate-400 ml-1.5 font-mono-tabular">{row.symbol}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 dark:text-emerald-400">
                        {row.highHits}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400">
                        {row.lowHits}
                      </td>
                      <td className="px-4 py-3 text-right text-amber-600 dark:text-amber-400">
                        {row.suppressed}
                      </td>
                      <td className="px-5 py-3 text-right text-slate-900 dark:text-white">
                        {formatPrice(row.currentPrice, exchange)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Today's Top Movers */}
        <div className="lg:col-span-5 bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-[#1E2332]">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              24시간 변동성 상위 종목 ({exchange === 'upbit' ? '업비트' : '바이낸스'})
            </h3>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-[#1E2332]">
            {report.topMovers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                시세 데이터를 집계 중입니다...
              </div>
            ) : (
              report.topMovers.map((coin) => {
                const up = coin.change24h >= 0;
                return (
                  <div key={coin.symbol} className="px-5 py-3.5 flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {coin.nameKo}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-tabular">{coin.symbol}</div>
                    </div>

                    <div className="text-right font-mono-tabular">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {formatPrice(coin.price, exchange)}
                      </div>
                      <div
                        className={`text-xs font-semibold inline-flex items-center gap-0.5 ${
                          up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                        {up ? '+' : ''}
                        {coin.change24h.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
