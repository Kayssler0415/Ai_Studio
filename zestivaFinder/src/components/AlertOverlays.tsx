import React from 'react';
import {
  AlertTriangle,
  Power,
  X,
  RotateCcw,
  CheckCircle2,
  Bell,
  Square,
  HardDrive,
} from 'lucide-react';
import { AppNotification, TransferJob } from '../types/finder';
import { formatBytes } from '../data/mockDrives';

interface AlertOverlaysProps {
  /** Large file error alert */
  errorAlertJob: TransferJob | null;
  onDismissErrorAlert: () => void;
  onRetryErrorJob: (jobId: string) => void;
  onSkipErrorJob: (jobId: string) => void;
  /** Auto shutdown countdown */
  shutdownSecondsLeft: number | null;
  onCancelShutdown: () => void;
  onConfirmShutdownNow: () => void;
  /** Transfer completion summary modal */
  completionModal: { count: number; totalBytes: number; checksumVerified?: boolean } | null;
  onDismissCompletion: () => void;
  onViewCompletionLogs: () => void;
  /** Cancel all confirmation modal */
  cancelAllModalCount: number | null;
  onDismissCancelAll: () => void;
  onConfirmCancelAll: () => void;
  /** Safe eject confirmation while transfer is active/paused */
  ejectCancelDrive: { id: string; name: string } | null;
  onDismissEjectCancel: () => void;
  onConfirmCancelAndEject: (driveId: string) => void;
  /** Toast notifications */
  notifications: AppNotification[];
  onDismissNotification: (id: string) => void;
}

export const AlertOverlays: React.FC<AlertOverlaysProps> = ({
  errorAlertJob,
  onDismissErrorAlert,
  onRetryErrorJob,
  onSkipErrorJob,
  shutdownSecondsLeft,
  onCancelShutdown,
  onConfirmShutdownNow,
  completionModal,
  onDismissCompletion,
  onViewCompletionLogs,
  cancelAllModalCount,
  onDismissCancelAll,
  onConfirmCancelAll,
  ejectCancelDrive,
  onDismissEjectCancel,
  onConfirmCancelAndEject,
  notifications,
  onDismissNotification,
}) => {
  return (
    <>
      {/* 1. Large File Error Alert Modal */}
      {errorAlertJob && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="error-alert-title"
        >
          <div className="bg-white border border-red-200 rounded-xl max-w-md w-full overflow-hidden shadow-xl">
            <div className="px-6 py-4 bg-red-50 border-b border-red-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                <h2 id="error-alert-title" className="text-sm font-bold text-red-900">
                  대용량 파일 전송 오류 경보
                </h2>
              </div>
              <button
                type="button"
                onClick={onDismissErrorAlert}
                aria-label="경고 닫기"
                className="text-red-500 hover:text-red-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-3">
              <div className="text-xs text-slate-600">
                파일명:{' '}
                <strong className="text-slate-900 font-semibold">
                  {errorAlertJob.fileName}
                </strong>{' '}
                <span className="font-mono-tabular text-slate-500">
                  ({formatBytes(errorAlertJob.totalBytes)})
                </span>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 leading-relaxed">
                {errorAlertJob.errorMessage ||
                  '대용량 파일 전송 중 I/O 버퍼 응답 지연 또는 대상 파일 시스템 제한 오류가 발생했습니다.'}
              </div>

              <p className="text-[11px] text-slate-500">
                진행된 바이트 오프셋({formatBytes(errorAlertJob.transferredBytes)})이 보존되었습니다. 케이블 연결 상태 및 대상 드라이브 파일 시스템을 확인한 뒤 재시도하세요.
              </p>
            </div>

            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => onSkipErrorJob(errorAlertJob.id)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                이 파일 건너뛰기
              </button>
              <button
                type="button"
                onClick={() => onRetryErrorJob(errorAlertJob.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>즉시 재시도</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Auto System Shutdown Countdown Modal */}
      {shutdownSecondsLeft !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="shutdown-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full overflow-hidden shadow-2xl">
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center mx-auto mb-4">
                <Power className="w-6 h-6" />
              </div>
              <h2 id="shutdown-title" className="text-base font-bold text-slate-900">
                모든 파일 전송이 완료되었습니다
              </h2>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                설정된 자동 종료 옵션에 따라{' '}
                <strong className="text-orange-600 font-mono-tabular text-sm">
                  {shutdownSecondsLeft}초
                </strong>{' '}
                후 외장 하드를 안전 분리하고 Mac 시스템을 종료합니다.
              </p>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onCancelShutdown}
                className="flex-1 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                종료 취소
              </button>
              <button
                type="button"
                onClick={onConfirmShutdownNow}
                className="flex-1 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                지금 종료 시뮬레이션
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2B. Centered File Transfer Completion Modal */}
      {completionModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="transfer-complete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full overflow-hidden shadow-2xl">
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto mb-3.5">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h2 id="transfer-complete-title" className="text-base font-bold text-slate-900">
                파일 전송이 완료되었습니다
              </h2>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                총{' '}
                <strong className="font-mono-tabular text-slate-900">
                  {completionModal.count}건
                </strong>{' '}
                (<span className="font-mono-tabular">{formatBytes(completionModal.totalBytes)}</span>)의{' '}
                {completionModal.checksumVerified
                  ? '전송 및 SHA-256 무결성 검증이 안전하게 마무리되었습니다.'
                  : '고속 복사가 안전하게 마무리되었습니다.'}
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onViewCompletionLogs}
                className="flex-1 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                전송 기록 보기
              </button>
              <button
                type="button"
                onClick={onDismissCompletion}
                className="flex-1 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2C. Cancel All Confirmation Modal */}
      {cancelAllModalCount !== null && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="cancel-all-title"
        >
          <div className="bg-white border border-red-200 rounded-xl max-w-sm w-full overflow-hidden shadow-2xl">
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 text-red-600 flex items-center justify-center mx-auto mb-3.5">
                <Square className="w-5 h-5 fill-current" />
              </div>
              <h2 id="cancel-all-title" className="text-base font-bold text-slate-900">
                전체 전송을 취소할까요?
              </h2>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                진행 중인 복사 작업과 대기 중인{' '}
                <strong className="font-mono-tabular text-slate-900">{cancelAllModalCount}개</strong>{' '}
                항목을 모두 중단하고 임시 파일을 정리해 외장 디스크를 바로 분리할 수 있게 합니다.
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onDismissCancelAll}
                className="flex-1 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                계속 진행
              </button>
              <button
                type="button"
                onClick={onConfirmCancelAll}
                className="flex-1 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                전체 취소
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2D. Cancel & Safe Eject Modal */}
      {ejectCancelDrive && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="eject-cancel-title"
        >
          <div className="bg-white border border-amber-200 rounded-xl max-w-sm w-full overflow-hidden shadow-2xl">
            <div className="p-6 text-center">
              <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto mb-3.5">
                <HardDrive className="w-5 h-5" />
              </div>
              <h2 id="eject-cancel-title" className="text-base font-bold text-slate-900">
                외장 하드 안전 분리
              </h2>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                <strong className="text-slate-900">{ejectCancelDrive.name}</strong>에서 파일 전송이 진행 중(또는 일시정지 상태)입니다.
                <br />
                일시정지는 파일 핸들을 유지하므로 분리되지 않습니다. 진행 중인 전송을 전체 취소한 뒤 안전하게 분리할까요?
              </p>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onDismissEjectCancel}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => onConfirmCancelAndEject(ejectCancelDrive.id)}
                className="flex-1 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                전송 취소 후 안전 분리
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. In-app Push Notification Toast Stack */}
      {notifications.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 flex flex-col gap-2.5 w-80 max-w-[calc(100vw-2.5rem)]"
        >
          {notifications.map((n) => (
            <div
              key={n.id}
              className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-lg flex items-start gap-3"
            >
              {n.variant === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              {n.variant === 'error' && (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              )}
              {n.variant === 'warning' && (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              {n.variant === 'info' && (
                <Bell className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {n.title}
                  </span>
                  <span className="text-[10px] font-mono-tabular text-slate-400 shrink-0">
                    {n.timestamp}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">{n.body}</p>
              </div>
              <button
                type="button"
                onClick={() => onDismissNotification(n.id)}
                aria-label="알림 닫기"
                className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
