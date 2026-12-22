import React, { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, History, Moon, Send, Trash2 } from 'lucide-react';
import type { AlertLogEntry, AlertLogStatus } from '../types';
import { formatDateTime, formatPrice } from '../utils/format';

interface AlertLogsViewProps {
  logs: AlertLogEntry[];
  onClearLogs: () => Promise<void>;
}

const FILTER_OPTIONS: Array<{ value: 'all' | AlertLogStatus; label: string }> = [
  { value: 'all', label: '전체 기록' },
  { value: 'sent', label: '푸시 발송' },
  { value: 'suppressed_quiet_hours', label: '방해 금지 보류' },
  { value: 'acknowledged', label: '확인 완료' },
  { value: 'test', label: '테스트' },
];

export const AlertLogsView: React.FC<AlertLogsViewProps> = ({ logs, onClearLogs }) => {
  const [filter, setFilter] = useState<'all' | AlertLogStatus>('all');
  const [symbolQuery, setSymbolQuery] = useState('');

  const filteredLogs = useMemo(() => {
    const q = symbolQuery.trim().toLowerCase();
    return logs.filter((log) => {
      if (filter !== 'all' && log.status !== filter) return false;
      if (q && !log.symbol.toLowerCase().includes(q) && !log.message.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, filter, symbolQuery]);

  const renderStatus = (log: AlertLogEntry) => {
    if (log.status === 'sent') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-600 dark:text-orange-400">
          <BellRing className="w-3.5 h-3.5" />
          <span>발송 {log.repeatIndex}/{log.repeatMax}</span>
        </span>
      );
    }
    if (log.status === 'suppressed_quiet_hours') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <Moon className="w-3.5 h-3.5" />
          <span>수면 보류</span>
        </span>
      );
    }
    if (log.status === 'acknowledged') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>확인 완료</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
        <Send className="w-3.5 h-3.5" />
        <span>테스트</span>
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Header & Filter Card (consistent framing with AlertManager & DailyReportView) */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-500 flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">알림 기록 로그</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                목표가 도달 푸시 발송, 1분 단위 반복 회차, 방해 금지 시간 보류 내역이 시간순으로 기록됩니다.
              </p>
            </div>
          </div>

          {logs.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearLogs()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#222736] text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>기록 전체 삭제</span>
            </button>
          )}
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-[#1E2332]">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B0D12] border border-slate-200/70 dark:border-[#222736] rounded-xl overflow-x-auto max-w-full">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFilter(opt.value)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  filter === opt.value
                    ? 'bg-white dark:bg-[#1E2538] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={symbolQuery}
            onChange={(e) => setSymbolQuery(e.target.value)}
            placeholder="코인 심볼 또는 내용 필터"
            className="w-full sm:w-64 min-h-[40px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-[#222736] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
          />
        </div>
      </div>

      {/* Log Table / List */}
      <div className="bg-white dark:bg-[#131722] border border-slate-200 dark:border-[#222736] rounded-2xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              표시할 알림 로그가 없습니다
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              목표가가 도달하거나 테스트 발송을 실행하면 상세 내역이 이곳에 저장됩니다.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1E2332]">
            {filteredLogs.map((log) => (
              <div
                key={log.id}
                className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-[#181D2B] transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    {renderStatus(log)}
                    <span className="text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                      {log.symbol} ({log.exchange === 'upbit' ? '업비트' : '바이낸스'})
                    </span>
                    <span className="text-xs text-slate-400" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        log.direction === 'high'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {log.direction === 'high' ? '▲ 최고 목표' : '▼ 최저 목표'}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200 break-words">
                    {log.message}
                  </p>
                </div>

                <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1">
                  <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300">
                    체결 {formatPrice(log.actualPrice, log.exchange)}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-slate-400 dark:text-slate-500">
                    {formatDateTime(log.timestamp)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
