import React, { useMemo, useState } from 'react';
import {
  Download,
  Search,
  Trash2,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { TransferSessionLog } from '../types/finder';
import { formatBytes } from '../data/mockDrives';
import { downloadTransferLogFile } from '../utils/notifications';

interface HistoryLogsViewProps {
  sessions: TransferSessionLog[];
  onClearLogs: () => void;
}

type LogFilter = 'all' | 'completed' | 'error' | 'cancelled';

export const HistoryLogsView: React.FC<HistoryLogsViewProps> = ({
  sessions,
  onClearLogs,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [query, setQuery] = useState('');

  const activeSession = useMemo(() => {
    if (selectedSessionId) {
      const matched = sessions.find((s) => s.id === selectedSessionId);
      if (matched) return matched;
    }
    return sessions[0] ?? null;
  }, [sessions, selectedSessionId]);

  const filteredLogs = useMemo(() => {
    if (!activeSession) return [];
    return activeSession.entries.filter((entry) => {
      if (filter !== 'all' && entry.status !== filter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        return (
          entry.fileName.toLowerCase().includes(q) ||
          entry.message.toLowerCase().includes(q) ||
          entry.sourceFS.toLowerCase().includes(q) ||
          entry.targetFS.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeSession, filter, query]);

  const completedCount = activeSession
    ? activeSession.entries.filter((l) => l.status === 'completed').length
    : 0;
  const errorCount = activeSession
    ? activeSession.entries.filter((l) => l.status === 'error').length
    : 0;

  return (
    <div className="flex-1 h-full flex flex-col gap-3.5 min-h-0">
      {/* Header Summary Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">
            전송 기록 및 실행별 작업 로그 (최근 5건 보관)
          </h1>
          {activeSession ? (
            <p className="text-xs text-slate-500 mt-1">
              선택된 실행: <strong className="text-slate-800">{activeSession.title}</strong> · 완료{' '}
              <strong className="text-slate-800 font-mono-tabular">{completedCount}</strong>건 · 오류{' '}
              <strong className="text-slate-800 font-mono-tabular">{errorCount}</strong>건 ·{' '}
              <span className="font-mono-tabular">{formatBytes(activeSession.totalBytes)}</span>
            </p>
          ) : (
            <p className="text-xs text-slate-500 mt-1">
              실행된 전송 기록이 없습니다. 최근 5회의 실행 이력만 깔끔하게 유지됩니다.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!activeSession}
            onClick={() => activeSession && downloadTransferLogFile([activeSession])}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-orange-600 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>로그 파일 저장 (.log)</span>
          </button>

          {sessions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelectedSessionId(null);
                onClearLogs();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:text-red-700 hover:border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>기록 비우기</span>
            </button>
          )}
        </div>
      </div>

      {/* Full-Height Split: Left = Last 5 Execution Sessions, Right = Full-Height Log Table */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4">
        {/* Left Session List (Max 5 Recent Runs) */}
        <aside className="w-full lg:w-[270px] shrink-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden min-h-[180px] lg:min-h-0">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between shrink-0">
            <h2 className="text-xs font-semibold text-slate-800">
              최근 실행 목록 ({sessions.length}/5)
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {sessions.length === 0 ? (
              <div className="h-full flex items-center justify-center p-6 text-xs text-slate-400">
                실행 기록 없음
              </div>
            ) : (
              sessions.map((session, idx) => {
                const isSelected = session.id === activeSession?.id;
                const sCompleted = session.entries.filter((e) => e.status === 'completed').length;
                const sErrors = session.entries.filter((e) => e.status === 'error').length;

                return (
                  <button
                    key={session.id}
                    type="button"
                    onClick={() => setSelectedSessionId(session.id)}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-orange-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold truncate ${
                          isSelected ? 'text-orange-700' : 'text-slate-900'
                        }`}
                      >
                        {session.title}
                      </span>
                      {idx === 0 && (
                        <span className="text-[11px] font-semibold text-orange-600 shrink-0">
                          최신
                        </span>
                      )}
                    </div>

                    <div className="mt-1 text-[11px] font-mono-tabular text-slate-400">
                      {session.startedAt}
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono-tabular text-slate-500">
                      <span>
                        {session.sourceFS}{' '}
                        {session.direction === 'mac-to-ext' ? '→' : '←'} {session.targetFS}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="text-emerald-700">완료 {sCompleted}</span>
                        {sErrors > 0 && <span className="text-red-600">오류 {sErrors}</span>}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Full-Height Log Entries Table */}
        <section className="flex-1 min-w-0 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
          {/* Filter & Search Bar */}
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(
                [
                  { id: 'all', label: '전체' },
                  { id: 'completed', label: '완료' },
                  { id: 'error', label: '오류' },
                  { id: 'cancelled', label: '취소' },
                ] as { id: LogFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="파일명, 파일시스템, 메시지 검색..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-60 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          {/* Full-Height Scrollable Log Table */}
          <div className="flex-1 min-h-0 overflow-auto flex flex-col">
            {filteredLogs.length === 0 ? (
              <div className="flex-1 min-h-0 flex items-center justify-center text-xs text-slate-400">
                {sessions.length === 0
                  ? '전송 기록이 없습니다.'
                  : '조건에 일치하는 전송 로그가 없습니다.'}
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500 z-10">
                  <tr>
                    <th className="px-5 py-2.5 w-40">시간</th>
                    <th className="px-3 py-2.5">파일명 및 상세 메시지</th>
                    <th className="px-3 py-2.5 w-36">경로 · 포맷</th>
                    <th className="px-3 py-2.5 text-right w-28">크기</th>
                    <th className="px-3 py-2.5 text-right w-28">평균 속도</th>
                    <th className="px-5 py-2.5 text-right w-24">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLogs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-2.5 font-mono-tabular text-slate-500 whitespace-nowrap align-top">
                        {entry.timestamp}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-semibold text-slate-900">{entry.fileName}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{entry.message}</div>
                        {entry.checksum && (
                          <div className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                            {entry.checksum}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular text-slate-600 whitespace-nowrap align-top">
                        <span className="inline-flex items-center gap-1">
                          <span>{entry.sourceFS}</span>
                          {entry.direction === 'mac-to-ext' ? (
                            <ArrowRight className="w-3 h-3 text-orange-600" />
                          ) : (
                            <ArrowLeft className="w-3 h-3 text-slate-700" />
                          )}
                          <span>{entry.targetFS}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap align-top">
                        {formatBytes(entry.sizeBytes)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular text-slate-700 whitespace-nowrap align-top">
                        {entry.avgSpeedMBps > 0 ? `${entry.avgSpeedMBps.toFixed(1)} MB/s` : '—'}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap align-top">
                        {entry.status === 'completed' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            완료
                          </span>
                        )}
                        {entry.status === 'error' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            오류
                          </span>
                        )}
                        {entry.status === 'cancelled' && (
                          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            취소
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
