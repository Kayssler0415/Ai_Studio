import React from 'react';
import {
  Play,
  Pause,
  X,
  RotateCcw,
  Trash2,
  Bell,
  Power,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Square,
} from 'lucide-react';
import { TransferJob, TransferSpeedPoint } from '../types/finder';
import { formatBytes, formatETA } from '../data/mockDrives';
import { SpeedGraph } from './SpeedGraph';

interface TransferMonitorProps {
  jobs: TransferJob[];
  speedHistory: TransferSpeedPoint[];
  currentSpeedMBps: number;
  maxDriveSpeedMBps: number;
  isGlobalPaused: boolean;
  onToggleGlobalPause: () => void;
  onCancelAllJobs: () => void;
  onToggleJobPause: (jobId: string) => void;
  onCancelJob: (jobId: string) => void;
  onRetryJob: (jobId: string) => void;
  onClearFinished: () => void;
  autoShutdownOnComplete: boolean;
  onToggleAutoShutdown: () => void;
  verifyChecksum: boolean;
  onToggleVerifyChecksum: () => void;
  pushPermission: NotificationPermission | 'unsupported';
  onRequestPushPermission: () => void;
  onSimulateLargeFileError: () => void;
}

export const TransferMonitor: React.FC<TransferMonitorProps> = ({
  jobs,
  speedHistory,
  currentSpeedMBps,
  maxDriveSpeedMBps,
  isGlobalPaused,
  onToggleGlobalPause,
  onCancelAllJobs,
  onToggleJobPause,
  onCancelJob,
  onRetryJob,
  onClearFinished,
  autoShutdownOnComplete,
  onToggleAutoShutdown,
  verifyChecksum,
  onToggleVerifyChecksum,
  pushPermission,
  onRequestPushPermission,
  onSimulateLargeFileError,
}) => {
  const activeOrQueuedJobs = jobs.filter(
    (j) => j.status === 'transferring' || j.status === 'queued' || j.status === 'paused'
  );
  const totalBytesRemaining = activeOrQueuedJobs.reduce(
    (acc, j) => acc + Math.max(0, j.totalBytes - j.transferredBytes),
    0
  );
  const totalBytesAll = activeOrQueuedJobs.reduce((acc, j) => acc + j.totalBytes, 0);
  const totalBytesDone = activeOrQueuedJobs.reduce((acc, j) => acc + j.transferredBytes, 0);
  const overallPercent =
    totalBytesAll > 0 ? Math.min(100, Math.round((totalBytesDone / totalBytesAll) * 100)) : 0;

  const estimatedSpeed = currentSpeedMBps > 1 ? currentSpeedMBps : 180;
  const totalEtaSeconds =
    totalBytesRemaining > 0 ? totalBytesRemaining / (estimatedSpeed * 1024 * 1024) : 0;

  const hasActiveQueue = activeOrQueuedJobs.length > 0;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3.5">
      {/* Top Summary & Controls Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-slate-900">
              실시간 파일 전송 모니터
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span>
                대기/진행 작업 <strong className="text-slate-800 font-mono-tabular">{activeOrQueuedJobs.length}</strong>건
              </span>
              <span aria-hidden="true">·</span>
              <span>
                남은 용량 <strong className="text-slate-800 font-mono-tabular">{formatBytes(totalBytesRemaining)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                예상 완료 시간:{' '}
                <strong className="text-slate-900 font-mono-tabular">
                  {hasActiveQueue
                    ? isGlobalPaused
                      ? '일시정지됨 (디스크 사용 중)'
                      : formatETA(totalEtaSeconds)
                    : '대기 작업 없음'}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasActiveQueue && (
              <>
                <button
                  type="button"
                  onClick={onToggleGlobalPause}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isGlobalPaused
                      ? 'bg-orange-600 text-white hover:bg-orange-700'
                      : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  {isGlobalPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>전체 재개</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>전체 일시정지</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onCancelAllJobs}
                  title="진행 중인 전송과 대기열을 모두 중단하고 파일 핸들을 해제합니다."
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>전체 취소</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleVerifyChecksum}
              title="파일마다 SHA-256 무결성 검증을 수행합니다. 끄면 복사 속도가 크게 빨라집니다."
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                verifyChecksum
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>SHA-256 검증: {verifyChecksum ? '켬' : '끔'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAutoShutdown}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                autoShutdownOnComplete
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>완료 후 Mac 자동 종료: {autoShutdownOnComplete ? '켬' : '끔'}</span>
            </button>

            <button
              type="button"
              onClick={onRequestPushPermission}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                pushPermission === 'granted'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                {pushPermission === 'granted'
                  ? '푸시 알림 활성'
                  : pushPermission === 'denied'
                  ? '브라우저 알림 차단됨'
                  : '완료 푸시 알림 허용'}
              </span>
            </button>

            <button
              type="button"
              onClick={onSimulateLargeFileError}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>대용량 오류 알림 테스트</span>
            </button>
          </div>
        </div>

        {/* Overall Progress Bar when Active */}
        {hasActiveQueue && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700">
                전체 전송 진행률 ({formatBytes(totalBytesDone)} / {formatBytes(totalBytesAll)})
              </span>
              <span className="font-mono-tabular font-semibold text-orange-600">
                {overallPercent}%
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isGlobalPaused ? 'bg-amber-500' : 'bg-orange-600'
                }`}
                style={{ width: `${overallPercent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Real-time Speed Visualization */}
      <div className="h-[204px] shrink-0">
        <SpeedGraph
          points={speedHistory}
          currentSpeed={currentSpeedMBps}
          maxScaleMBps={maxDriveSpeedMBps}
        />
      </div>

      {/* Active & Queued Jobs Table (Stretches to fill remaining height) */}
      <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-sm font-semibold text-slate-900">
            전송 대기열 ({jobs.length})
          </h3>
          {jobs.some((j) => j.status === 'completed' || j.status === 'cancelled') && (
            <button
              type="button"
              onClick={onClearFinished}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>완료된 항목 지우기</span>
            </button>
          )}
        </div>

        {jobs.length === 0 ? (
          <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-6 text-center">
            <p className="text-sm font-medium text-slate-600 mb-1">
              현재 진행 중인 파일 전송이 없습니다
            </p>
            <p className="text-xs text-slate-400">
              듀얼 탐색기에서 파일이나 폴더를 선택해 복사하면 이곳에서 전체 진행률과 실시간 속도를 확인할 수 있습니다.
            </p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
            {jobs.map((job) => {
              const percent =
                job.totalBytes > 0
                  ? Math.min(100, Math.round((job.transferredBytes / job.totalBytes) * 100))
                  : 100;
              const remainingBytes = Math.max(0, job.totalBytes - job.transferredBytes);
              const jobEtaSec =
                job.status === 'transferring' && job.speedMBps > 0.5
                  ? remainingBytes / (job.speedMBps * 1024 * 1024)
                  : job.status === 'queued'
                  ? remainingBytes / (estimatedSpeed * 1024 * 1024)
                  : 0;

              return (
                <div key={job.id} className="px-5 py-3.5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {job.fileName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-slate-500 shrink-0">
                          {job.direction === 'mac-to-ext' ? (
                            <>
                              <span>{job.sourceFS}</span>
                              <ArrowRight className="w-3 h-3 text-orange-600" />
                              <span>{job.targetFS}</span>
                            </>
                          ) : (
                            <>
                              <span>{job.sourceFS}</span>
                              <ArrowLeft className="w-3 h-3 text-slate-700" />
                              <span>{job.targetFS}</span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-500 font-mono-tabular">
                        <span>
                          {formatBytes(job.transferredBytes)} / {formatBytes(job.totalBytes)} ({percent}%)
                        </span>
                        {job.status === 'transferring' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-orange-600 font-medium">
                              {job.speedMBps.toFixed(1)} MB/s
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>남은 시간 {formatETA(jobEtaSec)}</span>
                          </>
                        )}
                        {job.status === 'queued' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>대기 중 (예상 {formatETA(jobEtaSec)})</span>
                          </>
                        )}
                        {job.status === 'paused' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 font-medium">일시정지됨</span>
                          </>
                        )}
                        {job.status === 'completed' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium font-sans">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {job.checksumVerified ? '전송 및 무결성 검증 완료' : '고속 복사 완료'}
                            </span>
                          </>
                        )}
                        {job.status === 'error' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-red-700 font-medium font-sans">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {job.errorMessage || '전송 오류 발생'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Per-Job Actions */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(job.status === 'transferring' || job.status === 'paused' || job.status === 'queued') && (
                        <button
                          type="button"
                          onClick={() => onToggleJobPause(job.id)}
                          title={job.status === 'paused' ? '전송 재개' : '일시정지'}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          {job.status === 'paused' ? (
                            <>
                              <Play className="w-3.5 h-3.5 text-orange-600" />
                              <span>재개</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>일시정지</span>
                            </>
                          )}
                        </button>
                      )}

                      {job.status === 'error' && (
                        <button
                          type="button"
                          onClick={() => onRetryJob(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded-md cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>재시도</span>
                        </button>
                      )}

                      {job.status !== 'completed' && job.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onCancelJob(job.id)}
                          title="전송 취소"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Progress Track */}
                  <div className="mt-2.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        job.status === 'error'
                          ? 'bg-red-600'
                          : job.status === 'completed'
                          ? 'bg-emerald-600'
                          : job.status === 'paused'
                          ? 'bg-amber-500'
                          : 'bg-orange-600'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
