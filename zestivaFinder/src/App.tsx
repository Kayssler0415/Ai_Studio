import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Clock,
  Activity,
  Power,
  ChevronRight,
  BookOpen,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  AppNotification,
  AppView,
  DriveVolume,
  FileNode,
  LogEntry,
  SyncState,
  TransferDirection,
  TransferJob,
  TransferSessionLog,
  TransferSpeedPoint,
} from './types/finder';
import {
  cloneFileNodeWithNewIds,
  EXTERNAL_DRIVE_PRESETS,
  formatBytes,
  formatETA,
  getFolderByPath,
  INITIAL_MAC_DRIVE,
  INITIAL_TRANSFER_SESSIONS,
  isWindowsFileSystem,
  sanitizeWindowsFilename,
} from './data/mockDrives';
import {
  mountRealLocalFolder,
  requestPushNotificationPermission,
  sendBrowserPushNotification,
} from './utils/notifications';
import { TopBar } from './components/TopBar';
import { DrivePane } from './components/DrivePane';
import { TransferMonitor } from './components/TransferMonitor';
import { HistoryLogsView } from './components/HistoryLogsView';
import { ReadmeModal } from './components/ReadmeModal';
import { AlertOverlays } from './components/AlertOverlays';
import { SpeedGraph } from './components/SpeedGraph';
import { ResizableHorizontalSplit } from './components/ResizableSplit';

const APP_VERSION = 'Ver 1.6.0(26.12.30)';
const SESSIONS_STORAGE_KEY = 'zestiva_transfer_sessions_v2';
const MAX_STORED_SESSIONS = 5;
const FAT32_LIMIT_BYTES = 4 * 1024 * 1024 * 1024;
const TICK_MS = 250;
const SPEED_SAMPLE_MS = 500;

function nowTimeLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function nowTimestamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${d.toTimeString().slice(0, 8)}`;
}

function insertNodesIntoFolder(
  root: FileNode,
  pathIds: string[],
  nodesToInsert: FileNode[]
): FileNode {
  if (pathIds.length === 0) {
    const existing = root.children || [];
    const existingNames = new Set(existing.map((c) => c.name));
    const merged = [
      ...existing.filter((c) => !nodesToInsert.some((n) => n.name === c.name)),
      ...nodesToInsert,
    ];
    void existingNames;
    return {
      ...root,
      modifiedAt: nowTimestamp().slice(0, 16),
      children: merged,
    };
  }

  const [head, ...rest] = pathIds;
  return {
    ...root,
    children: (root.children || []).map((child) =>
      child.id === head && child.type === 'folder'
        ? insertNodesIntoFolder(child, rest, nodesToInsert)
        : child
    ),
  };
}

function removeNodesFromFolder(
  root: FileNode,
  pathIds: string[],
  idsToRemove: string[]
): FileNode {
  if (pathIds.length === 0) {
    return {
      ...root,
      children: (root.children || []).filter((c) => !idsToRemove.includes(c.id)),
    };
  }
  const [head, ...rest] = pathIds;
  return {
    ...root,
    children: (root.children || []).map((child) =>
      child.id === head && child.type === 'folder'
        ? removeNodesFromFolder(child, rest, idsToRemove)
        : child
    ),
  };
}

function calculateNodeBytes(node: FileNode): number {
  if (node.type === 'file') return node.sizeBytes;
  return (node.children || []).reduce((acc, c) => acc + calculateNodeBytes(c), 0);
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('explorer');

  // Drives & Navigation (Multi-Drive Support with Per-Drive Folder Memory)
  const [drives, setDrives] = useState<DriveVolume[]>(() => [
    structuredClone(INITIAL_MAC_DRIVE),
    structuredClone(EXTERNAL_DRIVE_PRESETS[0]),
    structuredClone(EXTERNAL_DRIVE_PRESETS[1]),
  ]);
  const [leftDriveId, setLeftDriveId] = useState<string>(INITIAL_MAC_DRIVE.id);
  const [rightDriveId, setRightDriveId] = useState<string | null>(EXTERNAL_DRIVE_PRESETS[0].id);
  const [leftPathIds, setLeftPathIds] = useState<string[]>(['mac-projects']);
  const [rightPathIds, setRightPathIds] = useState<string[]>(['ext-ntfs-projects']);
  const [lastPathByDriveId, setLastPathByDriveId] = useState<Record<string, string[]>>({
    [INITIAL_MAC_DRIVE.id]: ['mac-projects'],
    [EXTERNAL_DRIVE_PRESETS[0].id]: ['ext-ntfs-projects'],
  });
  const [leftSelectedIds, setLeftSelectedIds] = useState<string[]>([]);
  const [rightSelectedIds, setRightSelectedIds] = useState<string[]>([]);

  const leftDrive = useMemo(
    () => drives.find((d) => d.id === leftDriveId) || drives.find((d) => d.id === 'mac-internal') || drives[0],
    [drives, leftDriveId]
  );
  const rightDrive = useMemo(
    () => (rightDriveId ? drives.find((d) => d.id === rightDriveId) || null : null),
    [drives, rightDriveId]
  );
  const externalDrives = useMemo(
    () => drives.filter((d) => d.id !== 'mac-internal'),
    [drives]
  );
  const activeSpeedDrive = useMemo(
    () =>
      (rightDrive && rightDrive.id !== 'mac-internal' ? rightDrive : null) ||
      (leftDrive && leftDrive.id !== 'mac-internal' ? leftDrive : null) ||
      externalDrives[0] ||
      null,
    [rightDrive, leftDrive, externalDrives]
  );
  const sameFolderSelected = useMemo(() => {
    if (!leftDrive || !rightDrive) return false;
    return (
      leftDrive.id === rightDrive.id &&
      leftPathIds.length === rightPathIds.length &&
      leftPathIds.every((id, idx) => id === rightPathIds[idx])
    );
  }, [leftDrive, rightDrive, leftPathIds, rightPathIds]);

  // Resizable Split Ratios
  const [topSplitRatio, setTopSplitRatio] = useState(0.5);
  const [bottomSplitRatio, setBottomSplitRatio] = useState(0.5);

  // Transfer Engine State
  const [jobs, setJobs] = useState<TransferJob[]>([]);
  const [isGlobalPaused, setIsGlobalPaused] = useState(false);
  const [liveBatchSpeedMBps, setLiveBatchSpeedMBps] = useState(0);
  const [speedHistory, setSpeedHistory] = useState<TransferSpeedPoint[]>(() => {
    const now = Date.now();
    return Array.from({ length: 36 }, (_, idx) => ({
      timestamp: now - (35 - idx) * 500,
      label: new Date(now - (35 - idx) * 500).toTimeString().slice(0, 8),
      speedMBps: 0,
    }));
  });

  // Execution-Scoped Logs (Max 5 Recent Runs)
  const [sessions, setSessions] = useState<TransferSessionLog[]>(() => {
    try {
      const saved = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as TransferSessionLog[];
        return parsed.slice(0, MAX_STORED_SESSIONS);
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_TRANSFER_SESSIONS;
  });

  // Modals, Alerts, Notifications, Shutdown
  const [isReadmeOpen, setIsReadmeOpen] = useState(false);
  const [errorAlertJob, setErrorAlertJob] = useState<TransferJob | null>(null);
  const [completionModal, setCompletionModal] = useState<{
    count: number;
    totalBytes: number;
    checksumVerified?: boolean;
  } | null>(null);
  const [cancelAllModalCount, setCancelAllModalCount] = useState<number | null>(null);
  const [ejectCancelDrive, setEjectCancelDrive] = useState<{ id: string; name: string } | null>(null);
  const [autoShutdownOnComplete, setAutoShutdownOnComplete] = useState(false);
  const [verifyChecksum, setVerifyChecksum] = useState(false);
  const verifyChecksumRef = useRef(false);
  const [shutdownSecondsLeft, setShutdownSecondsLeft] = useState<number | null>(null);
  const [isSystemShutDown, setIsSystemShutDown] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Track pending file payloads & 500ms aggregate transferred byte window
  const pendingPayloadMap = useRef<
    Map<string, { node: FileNode; targetDriveId: string; targetPathIds: string[] }>
  >(new Map());
  const windowTransferredBytesRef = useRef<number>(0);
  const lastSampleTimeRef = useRef<number>(Date.now());
  const isTransferringRef = useRef<boolean>(false);

  // Track previous active count to trigger completion push notification once batch ends
  const prevActiveCountRef = useRef<number>(0);

  useEffect(() => {
    verifyChecksumRef.current = verifyChecksum;
  }, [verifyChecksum]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SESSIONS_STORAGE_KEY,
        JSON.stringify(sessions.slice(0, MAX_STORED_SESSIONS))
      );
    } catch {
      // ignore storage quota errors
    }
  }, [sessions]);

  const addToast = useCallback(
    (title: string, body: string, variant: AppNotification['variant'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setNotifications((prev) => [
        { id, title, body, variant, timestamp: nowTimeLabel() },
        ...prev.slice(0, 3),
      ]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 6000);
    },
    []
  );

  const appendLog = useCallback(
    (
      sessionId: string | undefined,
      entry: Omit<LogEntry, 'id' | 'timestamp'>
    ) => {
      const logItem: LogEntry = {
        ...entry,
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowTimestamp(),
      };
      setSessions((prev) => {
        const idx = sessionId ? prev.findIndex((s) => s.id === sessionId) : -1;
        if (idx !== -1) {
          const updated = [...prev];
          updated[idx] = {
            ...updated[idx],
            completedAt: nowTimestamp(),
            entries: [logItem, ...updated[idx].entries],
          };
          return updated;
        }
        const fallback: TransferSessionLog = {
          id: sessionId || `session-${Date.now()}`,
          startedAt: nowTimestamp(),
          completedAt: nowTimestamp(),
          title: entry.fileName,
          direction: entry.direction,
          sourceFS: entry.sourceFS,
          targetFS: entry.targetFS,
          totalFiles: 1,
          totalBytes: entry.sizeBytes,
          entries: [logItem],
        };
        return [fallback, ...prev].slice(0, MAX_STORED_SESSIONS);
      });
    },
    []
  );

  const handleRequestPushPermission = async () => {
    const res = await requestPushNotificationPermission();
    setPushPermission(res);
    if (res === 'granted') {
      addToast('푸시 알림 활성화됨', '파일 전송이 완료되면 데스크톱 푸시 알림을 보냅니다.', 'success');
      sendBrowserPushNotification('Zestiva Finder 알림 활성화', '전송 완료 시 이 장치로 알림을 보냅니다.');
    } else if (res === 'denied') {
      addToast('브라우저 알림 차단됨', '브라우저 설정에서 알림을 허용하면 OS 푸시 알림을 받을 수 있습니다.', 'warning');
    } else {
      addToast('앱 내 알림 활성', '현재 환경에서는 앱 내 배너 알림으로 완료 소식을 알려드립니다.', 'info');
    }
  };

  const handleSelectDrive = useCallback(
    (side: 'left' | 'right', nextDriveId: string) => {
      const targetDrive = drives.find((d) => d.id === nextDriveId);
      if (!targetDrive) return;

      const currentDrive = side === 'left' ? leftDrive : rightDrive;
      const currentPath = side === 'left' ? leftPathIds : rightPathIds;

      setLastPathByDriveId((prev) => ({
        ...prev,
        ...(currentDrive ? { [currentDrive.id]: currentPath } : {}),
      }));

      const savedPath = lastPathByDriveId[nextDriveId] || [];
      if (side === 'left') {
        setLeftDriveId(nextDriveId);
        setLeftPathIds(savedPath);
        setLeftSelectedIds([]);
      } else {
        setRightDriveId(nextDriveId);
        setRightPathIds(savedPath);
        setRightSelectedIds([]);
      }
    },
    [drives, leftDrive, rightDrive, leftPathIds, rightPathIds, lastPathByDriveId]
  );

  // Enqueue copy jobs and register a new execution session (max 5 kept)
  const enqueueTransfers = useCallback(
    (
      items: FileNode[],
      direction: TransferDirection,
      sourceDrive: DriveVolume,
      targetDrive: DriveVolume,
      targetPathIds: string[]
    ) => {
      if (items.length === 0) return;

      const sourceFS = sourceDrive.fileSystem;
      const targetFS = targetDrive.fileSystem;
      const targetIsWin = isWindowsFileSystem(targetFS);
      const sessionId = `session-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const sessionTitle =
        items.length === 1 ? items[0].name : `${items[0].name} 외 ${items.length - 1}건`;

      const newJobs: TransferJob[] = items.map((item) => {
        const totalBytes = Math.max(calculateNodeBytes(item), 1024 * 1024);
        const finalName = targetIsWin ? sanitizeWindowsFilename(item.name).sanitized : item.name;
        const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const clonedNode = cloneFileNodeWithNewIds(
          { ...item, name: finalName },
          targetDrive.id === 'mac-internal' ? 'mac' : 'ext'
        );
        pendingPayloadMap.current.set(jobId, {
          node: clonedNode,
          targetDriveId: targetDrive.id,
          targetPathIds,
        });

        return {
          id: jobId,
          sessionId,
          fileName: finalName,
          sourcePath: sourceDrive.mountPath,
          targetPath: targetDrive.mountPath,
          direction,
          sourceFS,
          targetFS,
          totalBytes,
          transferredBytes: 0,
          status: 'queued',
          speedMBps: 0,
          startedAt: Date.now(),
        };
      });

      const totalBatchBytes = newJobs.reduce((acc, j) => acc + j.totalBytes, 0);
      const newSession: TransferSessionLog = {
        id: sessionId,
        startedAt: nowTimestamp(),
        title: sessionTitle,
        direction,
        sourceFS,
        targetFS,
        totalFiles: newJobs.length,
        totalBytes: totalBatchBytes,
        entries: [],
      };

      setSessions((prev) => [newSession, ...prev].slice(0, MAX_STORED_SESSIONS));

      setJobs((prev) => {
        const hasPending = prev.some(
          (j) => j.status === 'transferring' || j.status === 'queued' || j.status === 'paused'
        );
        return hasPending ? [...prev, ...newJobs] : newJobs;
      });
      addToast(
        '전송 대기열에 추가됨',
        `${newJobs.length}개 항목 (${sourceDrive.name} → ${targetDrive.name}) 전송을 시작합니다.`,
        'info'
      );
    },
    [addToast]
  );

  // Copy from Left -> Right (Mac <-> External or External <-> External)
  const handleCopyLeftToRight = () => {
    if (!leftDrive || !rightDrive || sameFolderSelected || leftSelectedIds.length === 0) return;
    const folder = getFolderByPath(leftDrive.root, leftPathIds);
    const selectedNodes = (folder.children || []).filter((c) => leftSelectedIds.includes(c.id));
    if (selectedNodes.length === 0) return;

    enqueueTransfers(selectedNodes, 'mac-to-ext', leftDrive, rightDrive, rightPathIds);
    setLeftSelectedIds([]);
  };

  // Copy from Right -> Left (External <-> Mac or External <-> External)
  const handleCopyRightToLeft = () => {
    if (!leftDrive || !rightDrive || sameFolderSelected || rightSelectedIds.length === 0) return;
    const folder = getFolderByPath(rightDrive.root, rightPathIds);
    const selectedNodes = (folder.children || []).filter((c) => rightSelectedIds.includes(c.id));
    if (selectedNodes.length === 0) return;

    enqueueTransfers(selectedNodes, 'ext-to-mac', rightDrive, leftDrive, leftPathIds);
    setRightSelectedIds([]);
  };

  // Core Transfer Simulation Loop (250ms tick)
  useEffect(() => {
    const interval = setInterval(() => {
      setJobs((prevJobs) => {
        const activeIdx = prevJobs.findIndex((j) => j.status === 'transferring');
        const nextQueuedIdx = prevJobs.findIndex((j) => j.status === 'queued');

        if (isGlobalPaused) {
          isTransferringRef.current = false;
          return prevJobs.map((j) =>
            j.status === 'transferring' ? { ...j, speedMBps: 0 } : j
          );
        }

        // Promote queued job if none active
        if (activeIdx === -1 && nextQueuedIdx !== -1) {
          const updated = [...prevJobs];
          const targetJob = updated[nextQueuedIdx];

          // Check FAT32 > 4GB limit before starting
          if (targetJob.targetFS === 'FAT32' && targetJob.totalBytes > FAT32_LIMIT_BYTES) {
            const erroredJob: TransferJob = {
              ...targetJob,
              status: 'error',
              speedMBps: 0,
              errorCode: 'FAT32_SIZE_LIMIT',
              errorMessage:
                '대상 드라이브(FAT32)는 4GB 이상의 단일 파일을 저장할 수 없습니다. exFAT 또는 NTFS 드라이브를 사용하세요.',
            };
            updated[nextQueuedIdx] = erroredJob;
            setErrorAlertJob(erroredJob);
            addToast('대용량 파일 전송 오류', `${erroredJob.fileName}: FAT32 4GB 한계 초과`, 'error');
            sendBrowserPushNotification(
              'Zestiva Finder 전송 오류 경고',
              `${erroredJob.fileName} 파일이 FAT32 4GB 제한을 초과해 중단되었습니다.`
            );
            appendLog(erroredJob.sessionId, {
              fileName: erroredJob.fileName,
              direction: erroredJob.direction,
              sourceFS: erroredJob.sourceFS,
              targetFS: erroredJob.targetFS,
              sizeBytes: erroredJob.totalBytes,
              durationSec: 0.2,
              avgSpeedMBps: 0,
              status: 'error',
              message: erroredJob.errorMessage || 'FAT32 4GB 제한 오류',
            });
            return updated;
          }

          isTransferringRef.current = true;
          updated[nextQueuedIdx] = {
            ...targetJob,
            status: 'transferring',
            startedAt: Date.now(),
          };
          return updated;
        }

        if (activeIdx === -1) {
          isTransferringRef.current = false;
          return prevJobs;
        }

        isTransferringRef.current = true;
        const activeJob = prevJobs[activeIdx];
        const baseMax = activeSpeedDrive?.maxSpeedMBps ?? 420;
        const instantSpeedMBps = Math.max(
          45,
          baseMax * (0.76 + Math.random() * 0.21)
        );
        const simulatedMultiplier = activeJob.totalBytes > 2 * 1024 * 1024 * 1024 ? 2.4 : 1.4;
        const rawDeltaBytes =
          instantSpeedMBps * 1024 * 1024 * (TICK_MS / 1000) * simulatedMultiplier;
        const remaining = Math.max(0, activeJob.totalBytes - activeJob.transferredBytes);
        const appliedBytes = Math.min(remaining, rawDeltaBytes);
        const nextTransferred = activeJob.transferredBytes + appliedBytes;

        // Accumulate real bytes transferred in this window for the 500ms aggregate sampler
        windowTransferredBytesRef.current += appliedBytes;

        const updated = [...prevJobs];

        if (nextTransferred >= activeJob.totalBytes) {
          const shouldVerify = verifyChecksumRef.current;
          const completedJob: TransferJob = {
            ...activeJob,
            transferredBytes: activeJob.totalBytes,
            status: 'completed',
            speedMBps: instantSpeedMBps,
            completedAt: Date.now(),
            checksumVerified: shouldVerify,
          };
          updated[activeIdx] = completedJob;

          // Immediately promote next queued job in same tick so batch stays continuous
          const followingIdx = updated.findIndex((j) => j.status === 'queued');
          if (followingIdx !== -1 && !(updated[followingIdx].targetFS === 'FAT32' && updated[followingIdx].totalBytes > FAT32_LIMIT_BYTES)) {
            updated[followingIdx] = {
              ...updated[followingIdx],
              status: 'transferring',
              startedAt: Date.now(),
            };
          } else {
            isTransferringRef.current = false;
          }

          const payload = pendingPayloadMap.current.get(completedJob.id);
          if (payload) {
            setDrives((prevDrives) =>
              prevDrives.map((d) =>
                d.id === payload.targetDriveId
                  ? {
                      ...d,
                      usedBytes: Math.min(d.totalBytes, d.usedBytes + completedJob.totalBytes),
                      root: insertNodesIntoFolder(d.root, payload.targetPathIds, [payload.node]),
                    }
                  : d
              )
            );
            pendingPayloadMap.current.delete(completedJob.id);
          }

          const durationSec = Math.max(
            0.4,
            ((completedJob.completedAt || Date.now()) - completedJob.startedAt) / 1000
          );
          appendLog(completedJob.sessionId, {
            fileName: completedJob.fileName,
            direction: completedJob.direction,
            sourceFS: completedJob.sourceFS,
            targetFS: completedJob.targetFS,
            sizeBytes: completedJob.totalBytes,
            durationSec,
            avgSpeedMBps: instantSpeedMBps,
            status: 'completed',
            message: completedJob.checksumVerified
              ? `${completedJob.sourceFS} → ${completedJob.targetFS} 무결성 검증 완료`
              : `${completedJob.sourceFS} → ${completedJob.targetFS} 고속 복사 완료`,
            checksum: completedJob.checksumVerified
              ? payload?.node.checksum || 'SHA256:verified'
              : undefined,
          });
        } else {
          updated[activeIdx] = {
            ...activeJob,
            transferredBytes: nextTransferred,
            speedMBps: instantSpeedMBps,
          };
        }

        return updated;
      });
    }, TICK_MS);

    return () => clearInterval(interval);
  }, [isGlobalPaused, activeSpeedDrive, addToast, appendLog]);

  // 500ms Aggregate Throughput Sampler (captures small-file bursts & continuous streams accurately)
  useEffect(() => {
    lastSampleTimeRef.current = Date.now();
    const sampler = setInterval(() => {
      const now = Date.now();
      const dtSec = Math.max(0.05, (now - lastSampleTimeRef.current) / 1000);
      lastSampleTimeRef.current = now;

      const bytesDelta = windowTransferredBytesRef.current;
      windowTransferredBytesRef.current = 0;

      let nextSpeed = 0;
      if (!isGlobalPaused && (isTransferringRef.current || bytesDelta > 0)) {
        const rawMBps = bytesDelta / (1024 * 1024) / dtSec;
        setLiveBatchSpeedMBps((prev) => {
          const computed =
            rawMBps > 0 ? (prev > 0 ? prev * 0.3 + rawMBps * 0.7 : rawMBps) : prev * 0.5;
          nextSpeed = computed < 0.05 ? 0 : computed;
          return nextSpeed;
        });
      } else {
        setLiveBatchSpeedMBps(0);
        nextSpeed = 0;
      }

      setSpeedHistory((prevHist) => [
        ...prevHist.slice(-35),
        {
          timestamp: now,
          label: nowTimeLabel(),
          speedMBps: !isGlobalPaused && (isTransferringRef.current || bytesDelta > 0)
            ? Math.max(nextSpeed, bytesDelta > 0 ? bytesDelta / (1024 * 1024) / dtSec : 0)
            : 0,
        },
      ]);
    }, SPEED_SAMPLE_MS);

    return () => clearInterval(sampler);
  }, [isGlobalPaused]);

  // Detect Batch Completion for Push Notification & Auto Shutdown
  useEffect(() => {
    const activeCount = jobs.filter(
      (j) => j.status === 'transferring' || j.status === 'queued' || j.status === 'paused'
    ).length;
    const completedCount = jobs.filter((j) => j.status === 'completed').length;
    const hasError = jobs.some((j) => j.status === 'error');

    if (prevActiveCountRef.current > 0 && activeCount === 0 && completedCount > 0 && !hasError) {
      const completedTotalBytes = jobs
        .filter((j) => j.status === 'completed')
        .reduce((acc, j) => acc + j.totalBytes, 0);

      sendBrowserPushNotification(
        'Zestiva Finder 전송 완료',
        verifyChecksum
          ? `총 ${completedCount}개 항목의 전송 및 SHA-256 무결성 검증이 완료되었습니다.`
          : `총 ${completedCount}개 항목의 고속 복사가 완료되었습니다.`
      );

      if (autoShutdownOnComplete) {
        setShutdownSecondsLeft(30);
      } else {
        setCompletionModal({
          count: completedCount,
          totalBytes: completedTotalBytes,
          checksumVerified: verifyChecksum,
        });
      }
    }
    prevActiveCountRef.current = activeCount;
  }, [jobs, autoShutdownOnComplete, verifyChecksum]);

  // Auto-Shutdown Countdown Tick
  useEffect(() => {
    if (shutdownSecondsLeft === null) return;
    if (shutdownSecondsLeft <= 0) {
      setShutdownSecondsLeft(null);
      setDrives((prev) => prev.filter((d) => d.id === 'mac-internal'));
      setRightDriveId(null);
      setIsSystemShutDown(true);
      return;
    }
    const timer = setTimeout(() => {
      setShutdownSecondsLeft((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [shutdownSecondsLeft]);

  // Job Controls
  const handleToggleJobPause = (jobId: string) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        if (j.status === 'paused') {
          return { ...j, status: 'queued' };
        }
        if (j.status === 'transferring' || j.status === 'queued') {
          return { ...j, status: 'paused', speedMBps: 0 };
        }
        return j;
      })
    );
  };

  const handleCancelJob = (jobId: string) => {
    const target = jobs.find((j) => j.id === jobId);
    setJobs((prev) =>
      prev.map((j) => (j.id === jobId ? { ...j, status: 'cancelled', speedMBps: 0 } : j))
    );
    pendingPayloadMap.current.delete(jobId);
    if (target) {
      appendLog(target.sessionId, {
        fileName: target.fileName,
        direction: target.direction,
        sourceFS: target.sourceFS,
        targetFS: target.targetFS,
        sizeBytes: target.totalBytes,
        durationSec: (Date.now() - target.startedAt) / 1000,
        avgSpeedMBps: target.speedMBps,
        status: 'cancelled',
        message: '사용자에 의해 전송이 취소되었습니다.',
      });
    }
  };

  const handleCancelAllJobs = useCallback(() => {
    const affectedBySession = new Map<
      string,
      { activeCount: number; queuedCount: number; direction: TransferDirection; sourceFS: TransferJob['sourceFS']; targetFS: TransferJob['targetFS'] }
    >();

    jobs.forEach((j) => {
      if (j.status === 'queued' || j.status === 'transferring' || j.status === 'paused') {
        const key = j.sessionId || 'default';
        const cur = affectedBySession.get(key) || {
          activeCount: 0,
          queuedCount: 0,
          direction: j.direction,
          sourceFS: j.sourceFS,
          targetFS: j.targetFS,
        };
        if (j.status === 'transferring' || j.status === 'paused') {
          cur.activeCount += 1;
        } else {
          cur.queuedCount += 1;
        }
        affectedBySession.set(key, cur);
        pendingPayloadMap.current.delete(j.id);
      }
    });

    setCancelAllModalCount(null);
    setShutdownSecondsLeft(null);
    setErrorAlertJob(null);
    setIsGlobalPaused(false);
    isTransferringRef.current = false;
    windowTransferredBytesRef.current = 0;
    setLiveBatchSpeedMBps(0);

    setJobs((prev) =>
      prev.map((j) =>
        j.status === 'queued' || j.status === 'transferring' || j.status === 'paused'
          ? { ...j, status: 'cancelled', speedMBps: 0 }
          : j
      )
    );

    affectedBySession.forEach((stats, sessionId) => {
      const totalCancelled = stats.activeCount + stats.queuedCount;
      appendLog(sessionId, {
        fileName: `전체 전송 취소 (${totalCancelled}건)`,
        direction: stats.direction,
        sourceFS: stats.sourceFS,
        targetFS: stats.targetFS,
        sizeBytes: 0,
        durationSec: 0,
        avgSpeedMBps: 0,
        status: 'cancelled',
        message: `사용자 요청으로 전체 취소됨 (진행/일시정지 중단 ${stats.activeCount}건 · 대기 취소 ${stats.queuedCount}건)`,
      });
    });

    if (affectedBySession.size > 0) {
      addToast(
        '전체 전송 취소 완료',
        '모든 파일 핸들과 임시 데이터를 정리했습니다. 이제 외장 디스크를 바로 분리할 수 있습니다.',
        'info'
      );
    }
  }, [jobs, appendLog, addToast]);

  const handleRetryJob = (jobId: string) => {
    setErrorAlertJob(null);
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        return {
          ...j,
          status: 'queued',
          errorMessage: undefined,
          errorCode: undefined,
        };
      })
    );
  };

  const handleSimulateLargeFileError = () => {
    const activeLarge = jobs.find((j) => j.status === 'transferring');
    if (activeLarge) {
      const errored: TransferJob = {
        ...activeLarge,
        status: 'error',
        speedMBps: 0,
        errorCode: 'IO_BUFFER_TIMEOUT',
        errorMessage:
          '대용량 스트림 쓰기 중 USB-C I/O 버퍼 응답 지연이 감지되어 데이터 보호를 위해 일시 중단되었습니다.',
      };
      setJobs((prev) => prev.map((j) => (j.id === activeLarge.id ? errored : j)));
      setErrorAlertJob(errored);
      addToast('대용량 전송 오류 경보', `${errored.fileName} 전송 중 I/O 오류 발생`, 'error');
      sendBrowserPushNotification(
        'Zestiva Finder 긴급 경고',
        `${errored.fileName} 전송 중 오류가 발생했습니다.`
      );
      appendLog(errored.sessionId, {
        fileName: errored.fileName,
        direction: errored.direction,
        sourceFS: errored.sourceFS,
        targetFS: errored.targetFS,
        sizeBytes: errored.totalBytes,
        durationSec: 1.5,
        avgSpeedMBps: activeLarge.speedMBps,
        status: 'error',
        message: errored.errorMessage || '대용량 I/O 버퍼 오류',
      });
      return;
    }

    const simSessionId = `session-sim-${Date.now()}`;
    const simJob: TransferJob = {
      id: `job-err-${Date.now()}`,
      sessionId: simSessionId,
      fileName: '4K_ProRes_Master_Export.mov',
      sourcePath: leftDrive?.mountPath || '/Users/mac',
      targetPath: rightDrive?.mountPath || '/Volumes/External',
      direction: 'mac-to-ext',
      sourceFS: leftDrive?.fileSystem || 'APFS',
      targetFS: rightDrive?.fileSystem || 'NTFS',
      totalBytes: 8.6 * 1024 * 1024 * 1024,
      transferredBytes: 3.1 * 1024 * 1024 * 1024,
      status: 'error',
      speedMBps: 0,
      startedAt: Date.now() - 8000,
      errorCode: 'IO_BUFFER_TIMEOUT',
      errorMessage:
        '8.60 GB 대용량 파일 전송 중 외장 드라이브 쓰기 버퍼 응답이 5초간 지연되었습니다. 케이블 접촉을 확인한 후 이어서 재시도하세요.',
    };
    setJobs((prev) => [simJob, ...prev]);
    setErrorAlertJob(simJob);
    addToast('대용량 전송 오류 경보', `${simJob.fileName} 전송 중 오류가 발생했습니다.`, 'error');
    sendBrowserPushNotification(
      'Zestiva Finder 긴급 경고',
      `${simJob.fileName} 대용량 파일 전송 중 오류 발생`
    );
    appendLog(simSessionId, {
      fileName: simJob.fileName,
      direction: simJob.direction,
      sourceFS: simJob.sourceFS,
      targetFS: simJob.targetFS,
      sizeBytes: simJob.totalBytes,
      durationSec: 8.0,
      avgSpeedMBps: 387.5,
      status: 'error',
      message: simJob.errorMessage || '대용량 I/O 버퍼 지연',
    });
  };

  // Safe Eject Specific External Drive
  const executeSafeEjectDrive = (targetDriveId: string) => {
    const target = drives.find((d) => d.id === targetDriveId && d.id !== 'mac-internal');
    if (!target) return;

    const remainingExternals = drives.filter(
      (d) => d.id !== 'mac-internal' && d.id !== targetDriveId
    );
    setDrives((prev) => prev.filter((d) => d.id !== targetDriveId));
    setLastPathByDriveId((prev) => {
      const next = { ...prev };
      delete next[targetDriveId];
      return next;
    });

    if (leftDriveId === targetDriveId) {
      setLeftDriveId('mac-internal');
      setLeftPathIds(lastPathByDriveId['mac-internal'] || []);
      setLeftSelectedIds([]);
    }
    if (rightDriveId === targetDriveId) {
      const replacement =
        remainingExternals.find((d) => d.id !== leftDriveId) || remainingExternals[0] || null;
      setRightDriveId(replacement ? replacement.id : null);
      setRightPathIds(replacement ? lastPathByDriveId[replacement.id] || [] : []);
      setRightSelectedIds([]);
    }

    addToast(
      '외장 하드 안전 분리 완료',
      target.isEncrypted
        ? `${target.name} BitLocker 볼륨을 역순(NTFS 언마운트 → dislocker 잠금 닫기 → 추출)으로 안전 분리했습니다.`
        : `${target.name} 드라이브의 쓰기 캐시를 모두 비웠습니다. 이제 케이블을 분리해도 안전합니다.`,
      'success'
    );
  };

  const handleSafeEject = (targetDriveId: string) => {
    const target = drives.find((d) => d.id === targetDriveId && d.id !== 'mac-internal');
    if (!target) return;
    const hasActiveExternalTransfer = jobs.some(
      (j) => j.status === 'transferring' || j.status === 'queued' || j.status === 'paused'
    );
    if (hasActiveExternalTransfer) {
      setEjectCancelDrive({ id: target.id, name: target.name });
      return;
    }
    executeSafeEjectDrive(targetDriveId);
  };

  const handleUnlockBitLocker = (secret: string, mode: 'password' | 'recovery'): boolean => {
    if (!rightDrive || !rightDrive.isEncrypted) return false;
    const cleaned = secret.trim();
    const isRecoveryFormat = /^(\d{6}-){7}\d{6}$/.test(cleaned) || cleaned.replace(/-/g, '').length === 48;
    const isValid = mode === 'password' ? cleaned === 'zestiva' || cleaned.length >= 6 : isRecoveryFormat;
    if (!isValid) return false;

    const targetId = rightDrive.id;
    setDrives((prev) => prev.map((d) => (d.id === targetId ? { ...d, isLocked: false } : d)));
    addToast(
      'BitLocker 잠금 해제 완료',
      `${rightDrive.name} 볼륨이 dislocker + NTFS 쓰기 브릿지로 마운트되었습니다.`,
      'success'
    );
    return true;
  };

  // Connect Preset or Real Local Folder (adds to drives list without ejecting existing drives)
  const handleConnectPreset = (presetId: string) => {
    const found = EXTERNAL_DRIVE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    const existing = drives.find((d) => d.id === presetId);
    const target = existing || structuredClone(found);
    if (!existing) {
      setDrives((prev) => [...prev, target]);
    }
    setRightDriveId(target.id);
    setRightPathIds(lastPathByDriveId[target.id] || []);
    setRightSelectedIds([]);
    addToast(
      `${target.name} 마운트됨`,
      `${target.fileSystem} (${target.bridgeMode}) 연결이 준비되었습니다.`,
      'info'
    );
  };

  const handleConnectLocalDirectory = async () => {
    try {
      const localVol = await mountRealLocalFolder();
      if (!localVol) {
        addToast(
          '브라우저 폴더 선택 미지원',
          '현재 브라우저는 로컬 폴더 직접 마운트를 지원하지 않습니다. 상단 프리셋 드라이브나 파일 드래그 앤 드롭을 이용해 주세요.',
          'warning'
        );
        return;
      }
      setDrives((prev) => [...prev, localVol]);
      setRightDriveId(localVol.id);
      setRightPathIds([]);
      setRightSelectedIds([]);
      addToast('실제 로컬 폴더 연결됨', `${localVol.name} 폴더가 외장 드라이브 패널에 마운트되었습니다.`, 'success');
    } catch {
      // User cancelled picker
    }
  };

  // Folder Create & Delete & Drag-Drop Handlers
  const handleCreateFolder = (side: 'left' | 'right', name: string) => {
    const targetDrive = side === 'left' ? leftDrive : rightDrive;
    const targetPath = side === 'left' ? leftPathIds : rightPathIds;
    if (!targetDrive) return;

    const newFolder: FileNode = {
      id: `${side}-dir-${Date.now()}`,
      name,
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: nowTimestamp().slice(0, 16),
      children: [],
    };
    setDrives((prev) =>
      prev.map((d) =>
        d.id === targetDrive.id
          ? { ...d, root: insertNodesIntoFolder(d.root, targetPath, [newFolder]) }
          : d
      )
    );
  };

  const handleDeleteSelected = (side: 'left' | 'right') => {
    const targetDrive = side === 'left' ? leftDrive : rightDrive;
    const targetPath = side === 'left' ? leftPathIds : rightPathIds;
    const ids = side === 'left' ? leftSelectedIds : rightSelectedIds;
    if (!targetDrive || ids.length === 0) return;

    setDrives((prev) =>
      prev.map((d) =>
        d.id === targetDrive.id
          ? { ...d, root: removeNodesFromFolder(d.root, targetPath, ids) }
          : d
      )
    );
    if (side === 'left') {
      setLeftSelectedIds([]);
    } else {
      setRightSelectedIds([]);
    }
  };

  const handleDropLocalFiles = (side: 'left' | 'right', files: FileList) => {
    const targetDrive = side === 'left' ? leftDrive : rightDrive;
    const targetPath = side === 'left' ? leftPathIds : rightPathIds;
    if (!targetDrive) return;

    const addedNodes: FileNode[] = Array.from(files).map((f, idx) => ({
      id: `drop-${Date.now()}-${idx}`,
      name: f.name,
      type: 'file',
      sizeBytes: f.size,
      modifiedAt: new Date(f.lastModified).toISOString().slice(0, 16).replace('T', ' '),
      extension: f.name.includes('.') ? f.name.split('.').pop()?.toLowerCase() : undefined,
      checksum: 'SHA256:local-import',
    }));

    setDrives((prev) =>
      prev.map((d) =>
        d.id === targetDrive.id
          ? { ...d, root: insertNodesIntoFolder(d.root, targetPath, addedNodes) }
          : d
      )
    );
    addToast(
      `${targetDrive.name}에 파일 추가됨`,
      `${addedNodes.length}개의 실제 파일이 추가되었습니다.`,
      'info'
    );
  };

  // Derived Real-time Batch & Speed Status
  const activeJob = jobs.find((j) => j.status === 'transferring');
  const activeOrQueuedJobs = jobs.filter(
    (j) => j.status === 'transferring' || j.status === 'queued' || j.status === 'paused'
  );
  const batchActiveJobs = jobs.filter((j) => j.status !== 'cancelled');
  const completedJobCount = jobs.filter((j) => j.status === 'completed').length;
  const batchTotalCount = batchActiveJobs.length;
  const overallTotalBytes = batchActiveJobs.reduce((acc, j) => acc + j.totalBytes, 0);
  const overallTransferredBytes = batchActiveJobs.reduce(
    (acc, j) => acc + (j.status === 'completed' ? j.totalBytes : j.transferredBytes),
    0
  );
  const overallPercent =
    overallTotalBytes > 0
      ? Math.min(100, Math.round((overallTransferredBytes / overallTotalBytes) * 100))
      : batchTotalCount > 0 && activeOrQueuedJobs.length === 0 && completedJobCount > 0
      ? 100
      : 0;

  const syncState: SyncState = useMemo(() => {
    if (jobs.some((j) => j.status === 'error')) return 'error';
    if (isGlobalPaused || (activeOrQueuedJobs.length > 0 && !activeJob && jobs.some((j) => j.status === 'paused')))
      return 'paused';
    if (activeJob || jobs.some((j) => j.status === 'queued')) return 'syncing';
    if (jobs.some((j) => j.status === 'completed')) return 'completed';
    return 'idle';
  }, [jobs, isGlobalPaused, activeJob, activeOrQueuedJobs.length]);

  const currentSpeedMBps =
    isGlobalPaused || syncState !== 'syncing'
      ? 0
      : liveBatchSpeedMBps > 0
      ? liveBatchSpeedMBps
      : activeJob?.speedMBps || 0;

  const totalRemainingBytes = activeOrQueuedJobs.reduce(
    (acc, j) => acc + Math.max(0, j.totalBytes - j.transferredBytes),
    0
  );
  const compactEtaSeconds =
    totalRemainingBytes > 0
      ? totalRemainingBytes / (Math.max(currentSpeedMBps, 180) * 1024 * 1024)
      : 0;

  // Simulated Mac System Shutdown Screen
  if (isSystemShutDown) {
    return (
      <main className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-6">
          <Power className="w-8 h-8 text-orange-500" />
        </div>
        <h1 className="text-xl font-bold tracking-tight">
          Mac 시스템이 안전하게 종료되었습니다
        </h1>
        <p className="mt-2 text-sm text-slate-400 max-w-md">
          모든 파일 전송이 완료되고 외장 하드가 안전하게 분리된 후 macOS 자동 종료가 실행되었습니다.
        </p>
        <button
          type="button"
          onClick={() => {
            setIsSystemShutDown(false);
            setAutoShutdownOnComplete(false);
            handleConnectPreset(EXTERNAL_DRIVE_PRESETS[0].id);
          }}
          className="mt-6 px-5 py-2.5 text-xs font-semibold bg-orange-600 hover:bg-orange-700 text-white rounded-lg transition-colors cursor-pointer"
        >
          Mac 전원 다시 켜기
        </button>
      </main>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#F7F8FA] text-[#111827]">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        syncState={syncState}
        activeSpeedMBps={currentSpeedMBps}
        isExternalConnected={externalDrives.length > 0}
        activeJobCount={activeOrQueuedJobs.length}
      />

      {/* Mobile View Switcher (visible below md breakpoint) */}
      <div className="md:hidden px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-1 overflow-x-auto shrink-0">
        {(
          [
            { id: 'explorer', label: '듀얼 탐색기' },
            { id: 'monitor', label: '전송 모니터' },
            { id: 'logs', label: '전송 기록' },
          ] as { id: AppView; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveView(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === tab.id
                ? 'bg-orange-50 text-orange-700 font-semibold'
                : 'text-slate-600'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Full-Viewport Content Container */}
      <main className="flex-1 w-full px-4 sm:px-5 py-3 flex flex-col min-h-0 lg:overflow-hidden">
        {activeView === 'explorer' && (
          <div className="flex-1 min-h-0 flex flex-col gap-3">
            {/* Dual Pane Explorer: Stretches across all height between TopBar and Slim Bottom Dock */}
            <div className="flex-1 min-h-[360px]">
              <ResizableHorizontalSplit
                ratio={topSplitRatio}
                defaultRatio={0.5}
                onChangeRatio={setTopSplitRatio}
                className="h-full"
                left={
                  <DrivePane
                    side="mac"
                    drive={leftDrive}
                    availableDrives={drives}
                    targetDriveName={
                      rightDrive
                        ? rightDrive.id === 'mac-internal'
                          ? '나의 Mac'
                          : rightDrive.name
                        : undefined
                    }
                    onSelectDrive={(id) => handleSelectDrive('left', id)}
                    currentPathIds={leftPathIds}
                    onNavigate={(path) => {
                      setLeftPathIds(path);
                      if (leftDrive) {
                        setLastPathByDriveId((prev) => ({ ...prev, [leftDrive.id]: path }));
                      }
                      setLeftSelectedIds([]);
                    }}
                    selectedIds={leftSelectedIds}
                    onToggleSelect={(id) =>
                      setLeftSelectedIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                      )
                    }
                    onSelectAll={setLeftSelectedIds}
                    onCopySelected={handleCopyLeftToRight}
                    onCreateFolder={(name) => handleCreateFolder('left', name)}
                    onDeleteSelected={() => handleDeleteSelected('left')}
                    onDropLocalFiles={(files) => handleDropLocalFiles('left', files)}
                    canCopyToOtherSide={Boolean(rightDrive) && !sameFolderSelected}
                    copyDisabledReason={
                      sameFolderSelected
                        ? '양쪽 패널이 동일한 폴더를 가리키고 있습니다.'
                        : undefined
                    }
                    onConnectPreset={handleConnectPreset}
                    onSafeEject={handleSafeEject}
                  />
                }
                right={
                  <DrivePane
                    side="external"
                    drive={rightDrive}
                    availableDrives={drives}
                    targetDriveName={
                      leftDrive
                        ? leftDrive.id === 'mac-internal'
                          ? '나의 Mac'
                          : leftDrive.name
                        : undefined
                    }
                    onSelectDrive={(id) => handleSelectDrive('right', id)}
                    currentPathIds={rightPathIds}
                    onNavigate={(path) => {
                      setRightPathIds(path);
                      if (rightDrive) {
                        setLastPathByDriveId((prev) => ({ ...prev, [rightDrive.id]: path }));
                      }
                      setRightSelectedIds([]);
                    }}
                    selectedIds={rightSelectedIds}
                    onToggleSelect={(id) =>
                      setRightSelectedIds((prev) =>
                        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                      )
                    }
                    onSelectAll={setRightSelectedIds}
                    onCopySelected={handleCopyRightToLeft}
                    onCreateFolder={(name) => handleCreateFolder('right', name)}
                    onDeleteSelected={() => handleDeleteSelected('right')}
                    onDropLocalFiles={(files) => handleDropLocalFiles('right', files)}
                    canCopyToOtherSide={Boolean(leftDrive) && !sameFolderSelected}
                    copyDisabledReason={
                      sameFolderSelected
                        ? '양쪽 패널이 동일한 폴더를 가리키고 있습니다.'
                        : undefined
                    }
                    onConnectPreset={handleConnectPreset}
                    onConnectLocalDirectory={handleConnectLocalDirectory}
                    onSafeEject={handleSafeEject}
                    onUnlockBitLocker={handleUnlockBitLocker}
                  />
                }
              />
            </div>

            {/* Slim Bottom Dock Anchored to Window Bottom */}
            <div className="shrink-0 lg:h-[138px]">
              <ResizableHorizontalSplit
                ratio={bottomSplitRatio}
                defaultRatio={0.5}
                minLeftRatio={0.24}
                maxLeftRatio={0.76}
                onChangeRatio={setBottomSplitRatio}
                className="h-full"
                left={
                  <SpeedGraph
                    points={speedHistory}
                    currentSpeed={currentSpeedMBps}
                    maxScaleMBps={activeSpeedDrive?.maxSpeedMBps || 500}
                    compact
                  />
                }
                right={
                  <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 h-full flex flex-col justify-between min-h-0">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-orange-600" />
                          <h3 className="text-xs font-semibold text-slate-900">
                            실시간 전송 제어
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveView('monitor')}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-orange-700 hover:text-orange-800 cursor-pointer"
                        >
                          <span>상세 모니터</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>

                      {batchTotalCount > 0 ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold text-slate-900 truncate">
                              전체 진행률 ({completedJobCount}/{batchTotalCount}개)
                              {activeJob && (
                                <span className="font-normal text-slate-500">
                                  {' '}· {activeJob.fileName}
                                </span>
                              )}
                            </span>
                            <span
                              className={`font-mono-tabular font-semibold shrink-0 ${
                                syncState === 'completed'
                                  ? 'text-emerald-600'
                                  : syncState === 'error'
                                  ? 'text-red-600'
                                  : 'text-orange-600'
                              }`}
                            >
                              {overallPercent}%
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-200 ${
                                isGlobalPaused
                                  ? 'bg-amber-500'
                                  : syncState === 'error'
                                  ? 'bg-red-600'
                                  : syncState === 'completed'
                                  ? 'bg-emerald-600'
                                  : 'bg-orange-600'
                              }`}
                              style={{ width: `${overallPercent}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono-tabular">
                            <span>
                              {formatBytes(overallTransferredBytes)} /{' '}
                              {formatBytes(overallTotalBytes)}
                            </span>
                            {activeOrQueuedJobs.length === 0 ? (
                              <span
                                className={
                                  syncState === 'error'
                                    ? 'text-red-600 font-sans font-medium'
                                    : 'text-emerald-600 font-sans font-medium'
                                }
                              >
                                {syncState === 'error' ? '오류 확인 필요' : '전송 완료'}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-slate-700">
                                <Clock className="w-3 h-3 text-slate-400" />
                                {isGlobalPaused ? '일시정지됨' : formatETA(compactEtaSeconds)}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500 leading-snug py-1 truncate">
                          {externalDrives.length > 0
                            ? '위 탐색기에서 파일·폴더를 선택해 복사하세요. 상세 내용은 전송 모니터에서 확인할 수 있습니다.'
                            : '외장 하드를 연결하면 Mac과 외장 드라이브 간 양방향 고속 전송을 시작할 수 있습니다.'}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={activeOrQueuedJobs.length === 0}
                          onClick={() => setIsGlobalPaused((p) => !p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-800 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isGlobalPaused ? (
                            <>
                              <Play className="w-3 h-3 text-orange-600" />
                              <span>재개</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3 h-3" />
                              <span>일시정지</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={activeOrQueuedJobs.length === 0}
                          onClick={() => setCancelAllModalCount(activeOrQueuedJobs.length)}
                          title="진행 중인 전송을 모두 중단하고 파일 핸들을 해제해 외장 디스크를 분리할 수 있습니다."
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-40 text-red-700 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>전체 취소</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setVerifyChecksum((v) => !v)}
                          title="파일마다 SHA-256 무결성 검증을 수행합니다. 끄면 복사 속도가 크게 빨라집니다."
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                            verifyChecksum
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>SHA-256</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAutoShutdownOnComplete((v) => !v)}
                          title="전송 완료 후 Mac을 자동으로 종료합니다."
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                            autoShutdownOnComplete
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          <span>자동 종료</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsReadmeOpen(true)}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Readme</span>
                        </button>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono-tabular text-slate-500">{APP_VERSION}</span>
                      </div>
                    </div>
                  </div>
                }
              />
            </div>
          </div>
        )}

        {activeView === 'monitor' && (
          <TransferMonitor
            jobs={jobs}
            speedHistory={speedHistory}
            currentSpeedMBps={currentSpeedMBps}
            maxDriveSpeedMBps={activeSpeedDrive?.maxSpeedMBps || 500}
            isGlobalPaused={isGlobalPaused}
            onToggleGlobalPause={() => setIsGlobalPaused((p) => !p)}
            onCancelAllJobs={() => setCancelAllModalCount(activeOrQueuedJobs.length)}
            onToggleJobPause={handleToggleJobPause}
            onCancelJob={handleCancelJob}
            onRetryJob={handleRetryJob}
            onClearFinished={() =>
              setJobs((prev) =>
                prev.filter((j) => j.status !== 'completed' && j.status !== 'cancelled')
              )
            }
            autoShutdownOnComplete={autoShutdownOnComplete}
            onToggleAutoShutdown={() => setAutoShutdownOnComplete((v) => !v)}
            verifyChecksum={verifyChecksum}
            onToggleVerifyChecksum={() => setVerifyChecksum((v) => !v)}
            pushPermission={pushPermission}
            onRequestPushPermission={handleRequestPushPermission}
            onSimulateLargeFileError={handleSimulateLargeFileError}
          />
        )}

        {activeView === 'logs' && (
          <HistoryLogsView sessions={sessions} onClearLogs={() => setSessions([])} />
        )}
      </main>

      {/* Modals & Alerts */}
      <ReadmeModal
        isOpen={isReadmeOpen}
        onClose={() => setIsReadmeOpen(false)}
        version={APP_VERSION}
      />

      <AlertOverlays
        errorAlertJob={errorAlertJob}
        onDismissErrorAlert={() => setErrorAlertJob(null)}
        onRetryErrorJob={handleRetryJob}
        onSkipErrorJob={(jobId) => {
          setErrorAlertJob(null);
          handleCancelJob(jobId);
        }}
        shutdownSecondsLeft={shutdownSecondsLeft}
        onCancelShutdown={() => setShutdownSecondsLeft(null)}
        onConfirmShutdownNow={() => setShutdownSecondsLeft(0)}
        completionModal={completionModal}
        onDismissCompletion={() => setCompletionModal(null)}
        onViewCompletionLogs={() => {
          setCompletionModal(null);
          setActiveView('logs');
        }}
        cancelAllModalCount={cancelAllModalCount}
        onDismissCancelAll={() => setCancelAllModalCount(null)}
        onConfirmCancelAll={handleCancelAllJobs}
        ejectCancelDrive={ejectCancelDrive}
        onDismissEjectCancel={() => setEjectCancelDrive(null)}
        onConfirmCancelAndEject={(driveId) => {
          setEjectCancelDrive(null);
          handleCancelAllJobs();
          executeSafeEjectDrive(driveId);
        }}
        notifications={notifications}
        onDismissNotification={(id) =>
          setNotifications((prev) => prev.filter((n) => n.id !== id))
        }
      />
    </div>
  );
}
