import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Laptop,
  HardDrive,
  Folder,
  File as FileIcon,
  FileVideo,
  FileArchive,
  FileCode2,
  FileText,
  ChevronRight,
  Search,
  FolderPlus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Power,
  Usb,
  FolderOpen,
  Upload,
  Check,
  ShieldCheck,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  ChevronDown,
} from 'lucide-react';
import { DriveVolume, FileNode } from '../types/finder';
import {
  EXTERNAL_DRIVE_PRESETS,
  formatBytes,
  getBreadcrumbNodes,
  getFolderByPath,
  getTotalFolderSize,
  isHiddenNode,
  isWindowsSystemJunkName,
} from '../data/mockDrives';

interface DrivePaneProps {
  side: 'mac' | 'external';
  drive: DriveVolume | null;
  availableDrives: DriveVolume[];
  targetDriveName?: string;
  onSelectDrive: (driveId: string) => void;
  currentPathIds: string[];
  onNavigate: (pathIds: string[]) => void;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onSelectAll: (ids: string[]) => void;
  onCopySelected: () => void;
  onCreateFolder: (folderName: string) => void;
  onDeleteSelected: () => void;
  onDropLocalFiles: (files: FileList) => void;
  canCopyToOtherSide: boolean;
  copyDisabledReason?: string;
  /** External drive specific handlers */
  onConnectPreset?: (presetId: string) => void;
  onConnectLocalDirectory?: () => void;
  onSafeEject?: (driveId: string) => void;
  onUnlockBitLocker?: (secret: string, mode: 'password' | 'recovery') => boolean;
}

type SortKey = 'name' | 'size' | 'date';

const LARGE_ITEM_THRESHOLD = 1024 * 1024 * 1024; // 1 GB

function getFileIcon(node: FileNode) {
  if (node.type === 'folder') {
    return <Folder className="w-4 h-4 text-orange-500 shrink-0" />;
  }
  const ext = (node.extension || '').toLowerCase();
  if (['mov', 'mp4', 'mkv', 'avi'].includes(ext)) {
    return <FileVideo className="w-4 h-4 text-slate-600 shrink-0" />;
  }
  if (['zip', 'tar', 'gz', 'rar', 'iso', 'dmg', 'sparsebundle', 'fcpbundle', 'pak'].includes(ext)) {
    return <FileArchive className="w-4 h-4 text-slate-600 shrink-0" />;
  }
  if (['ps1', 'ts', 'tsx', 'js', 'json', 'md'].includes(ext)) {
    return <FileCode2 className="w-4 h-4 text-slate-600 shrink-0" />;
  }
  if (['pdf', 'xlsx', 'txt', 'key'].includes(ext)) {
    return <FileText className="w-4 h-4 text-slate-600 shrink-0" />;
  }
  return <FileIcon className="w-4 h-4 text-slate-500 shrink-0" />;
}

export const DrivePane: React.FC<DrivePaneProps> = ({
  side,
  drive,
  availableDrives,
  targetDriveName,
  onSelectDrive,
  currentPathIds,
  onNavigate,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onCopySelected,
  onCreateFolder,
  onDeleteSelected,
  onDropLocalFiles,
  canCopyToOtherSide,
  copyDisabledReason,
  onConnectPreset,
  onConnectLocalDirectory,
  onSafeEject,
  onUnlockBitLocker,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [showHiddenFiles, setShowHiddenFiles] = useState(false);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [isDriveMenuOpen, setIsDriveMenuOpen] = useState(false);
  const driveMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDriveMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (driveMenuRef.current && !driveMenuRef.current.contains(e.target as Node)) {
        setIsDriveMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isDriveMenuOpen]);

  // BitLocker unlock UI state
  const [unlockMode, setUnlockMode] = useState<'password' | 'recovery'>('password');
  const [bitLockerSecret, setBitLockerSecret] = useState('');
  const [bitLockerError, setBitLockerError] = useState('');

  // Async folder size calculation + cache
  const folderSizeCacheRef = useRef<Map<string, number>>(new Map());
  const [calculatingFolderIds, setCalculatingFolderIds] = useState<Set<string>>(new Set());
  const [resolvedFolderSizes, setResolvedFolderSizes] = useState<Record<string, number>>({});

  const currentFolder = useMemo(() => {
    if (!drive) return null;
    return getFolderByPath(drive.root, currentPathIds);
  }, [drive, currentPathIds]);

  const breadcrumbs = useMemo(() => {
    if (!drive) return [];
    return getBreadcrumbNodes(drive.root, currentPathIds);
  }, [drive, currentPathIds]);

  // Progressive async folder size calculation when navigating into a folder
  useEffect(() => {
    if (!currentFolder?.children || (drive?.isEncrypted && drive?.isLocked)) return;

    const folders = currentFolder.children.filter((c) => c.type === 'folder');
    const uncached = folders.filter(
      (f) => !folderSizeCacheRef.current.has(`${f.id}:${f.modifiedAt}`)
    );

    if (uncached.length === 0) {
      const immediate: Record<string, number> = {};
      for (const f of folders) {
        const cached = folderSizeCacheRef.current.get(`${f.id}:${f.modifiedAt}`);
        if (cached !== undefined) immediate[f.id] = cached;
      }
      setResolvedFolderSizes((prev) => ({ ...prev, ...immediate }));
      setCalculatingFolderIds(new Set());
      return;
    }

    setCalculatingFolderIds(new Set(uncached.map((f) => f.id)));

    const timers: ReturnType<typeof setTimeout>[] = [];
    uncached.forEach((folder, idx) => {
      const t = setTimeout(() => {
        const computed = getTotalFolderSize(folder);
        folderSizeCacheRef.current.set(`${folder.id}:${folder.modifiedAt}`, computed);
        setResolvedFolderSizes((prev) => ({ ...prev, [folder.id]: computed }));
        setCalculatingFolderIds((prev) => {
          const next = new Set(prev);
          next.delete(folder.id);
          return next;
        });
      }, 120 + idx * 90);
      timers.push(t);
    });

    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [currentFolder, drive?.isEncrypted, drive?.isLocked]);

  // Keyboard shortcut Cmd/Ctrl + Shift + . for hidden files toggle
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === '.') {
        e.preventDefault();
        setShowHiddenFiles((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const items = useMemo(() => {
    if (!currentFolder?.children) return [];
    const filtered = currentFolder.children.filter((item) => {
      const hidden = isHiddenNode(item);
      const sysJunk = item.isSystemJunk || isWindowsSystemJunkName(item.name);

      // Always suppress Windows system junk unless explicitly showing hidden files
      if (!showHiddenFiles && (hidden || sysJunk)) {
        return false;
      }
      return item.name.toLowerCase().includes(searchQuery.trim().toLowerCase());
    });

    return [...filtered].sort((a, b) => {
      // When sorting by size, compare folders and files together by total computed size!
      if (sortBy === 'size') {
        const sizeA =
          a.type === 'folder'
            ? resolvedFolderSizes[a.id] ?? getTotalFolderSize(a)
            : a.sizeBytes;
        const sizeB =
          b.type === 'folder'
            ? resolvedFolderSizes[b.id] ?? getTotalFolderSize(b)
            : b.sizeBytes;
        const cmp = sizeA - sizeB;
        return sortAsc ? cmp : -cmp;
      }

      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      const cmp =
        sortBy === 'name'
          ? a.name.localeCompare(b.name)
          : a.modifiedAt.localeCompare(b.modifiedAt);
      return sortAsc ? cmp : -cmp;
    });
  }, [currentFolder, searchQuery, sortBy, sortAsc, showHiddenFiles, resolvedFolderSizes]);

  const handleSortClick = (key: SortKey) => {
    if (sortBy === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(key);
      // Default to descending when user clicks 'size' so largest folders/files appear first
      setSortAsc(key !== 'size');
    }
  };

  const handleConfirmCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    onCreateFolder(trimmed);
    setNewFolderName('');
    setIsCreatingFolder(false);
  };

  // Disconnected External Drive Empty State
  if (side === 'external' && !drive) {
    return (
      <section className="flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden h-full min-h-0">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-slate-400" />
            <span className="text-sm font-semibold text-slate-700">외장 하드 드라이브</span>
          </div>
          <span className="text-xs text-slate-500">연결되지 않음</span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center mb-5">
            <Usb className="w-7 h-7 text-slate-500" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 mb-2">
            외장 하드를 연결해 주세요
          </h2>
          <p className="text-sm text-slate-500 max-w-md mb-6 leading-relaxed">
            Windows(NTFS · BitLocker · exFAT · FAT32) 또는 Mac(APFS · HFS+) 외장 하드를
            USB-C 또는 Thunderbolt 포트에 연결하면 자동으로 인식되어 양방향 전송이 가능합니다.
          </p>

          <div className="w-full max-w-lg border-t border-slate-200 pt-5">
            <p className="text-xs font-medium text-slate-500 mb-3">
              테스트 드라이브 마운트 또는 실제 로컬 폴더 연결
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {EXTERNAL_DRIVE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onConnectPreset?.(preset.id)}
                  className="p-3 rounded-lg border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 group-hover:text-orange-700 truncate">
                      {preset.isEncrypted && <Lock className="w-3 h-3 text-amber-600 shrink-0" />}
                      <span className="truncate">{preset.name}</span>
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-500 shrink-0 ml-2">
                      {preset.isEncrypted ? 'BitLocker' : preset.fileSystem}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {preset.originOS} · {formatBytes(preset.totalBytes, 0)}
                  </div>
                </button>
              ))}
            </div>

            {onConnectLocalDirectory && (
              <button
                type="button"
                onClick={onConnectLocalDirectory}
                className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                <FolderOpen className="w-4 h-4 text-slate-600" />
                <span>실제 내 컴퓨터 폴더를 외장 드라이브로 마운트하기</span>
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  // BitLocker Locked State Screen
  if (side === 'external' && drive && drive.isEncrypted && drive.isLocked) {
    const handleUnlockSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!onUnlockBitLocker) return;
      const ok = onUnlockBitLocker(bitLockerSecret.trim(), unlockMode);
      if (ok) {
        setBitLockerSecret('');
        setBitLockerError('');
      } else {
        setBitLockerError(
          unlockMode === 'password'
            ? '비밀번호가 올바르지 않습니다. (테스트용 비밀번호: zestiva)'
            : '48자리 복구 키 형식이 올바르지 않습니다. 숫자 48자리 또는 테스트 키를 입력하세요.'
        );
      }
    };

    return (
      <section className="flex flex-col bg-white border border-slate-200 rounded-xl overflow-hidden h-full min-h-0">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 truncate">{drive.name}</h2>
          </div>
          {onSafeEject && (
            <button
              type="button"
              onClick={() => onSafeEject(drive.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-red-300 hover:text-red-700 rounded-md transition-colors cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>안전하게 분리</span>
            </button>
          )}
        </div>

        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mb-4">
            <KeyRound className="w-7 h-7 text-amber-600" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            BitLocker로 암호화된 Windows 외장 디스크
          </h3>
          <p className="text-xs text-slate-500 max-w-md mt-1.5 mb-5 leading-relaxed">
            macOS는 BitLocker 볼륨을 직접 마운트할 수 없습니다.{' '}
            <code className="font-mono-tabular text-slate-700">dislocker</code> +{' '}
            <code className="font-mono-tabular text-slate-700">FUSE-T</code> 복호화 브릿지를 통해
            비밀번호 또는 48자리 복구 키로 잠금을 해제하세요.
          </p>

          <form onSubmit={handleUnlockSubmit} className="w-full max-w-sm space-y-3 text-left">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => {
                  setUnlockMode('password');
                  setBitLockerError('');
                }}
                className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  unlockMode === 'password'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                비밀번호 입력
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnlockMode('recovery');
                  setBitLockerError('');
                }}
                className={`py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                  unlockMode === 'recovery'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                48자리 복구 키
              </button>
            </div>

            <input
              type={unlockMode === 'password' ? 'password' : 'text'}
              value={bitLockerSecret}
              onChange={(e) => {
                setBitLockerSecret(e.target.value);
                setBitLockerError('');
              }}
              placeholder={
                unlockMode === 'password'
                  ? 'BitLocker 비밀번호 입력 (테스트: zestiva)'
                  : '예: 123456-789012-345678-... (48자리)'
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono-tabular"
            />

            {bitLockerError && (
              <p className="text-[11px] text-red-600 leading-snug">{bitLockerError}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={!bitLockerSecret.trim()}
                className="flex-1 py-2 px-4 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                잠금 해제 및 마운트
              </button>
              <button
                type="button"
                onClick={() => {
                  const demoKey =
                    unlockMode === 'password'
                      ? 'zestiva'
                      : '481920-394812-559102-884120-771234-901245-663412-118904';
                  setBitLockerSecret(demoKey);
                  setBitLockerError('');
                }}
                className="py-2 px-3 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                테스트 키 채우기
              </button>
            </div>
          </form>
        </div>
      </section>
    );
  }

  if (!drive || !currentFolder) return null;

  const usagePercent = Math.min(100, Math.round((drive.usedBytes / drive.totalBytes) * 100));
  const freeBytes = Math.max(0, drive.totalBytes - drive.usedBytes);
  const allVisibleIds = items.map((i) => i.id);
  const isAllSelected =
    allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedIds.includes(id));

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onDropLocalFiles(e.dataTransfer.files);
        }
      }}
      className={`relative flex flex-col bg-white border rounded-xl overflow-hidden h-full min-h-0 transition-colors ${
        isDragOver ? 'border-orange-500 ring-2 ring-orange-500/20' : 'border-slate-200'
      }`}
    >
      {/* Drive Header */}
      <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
        <div className="flex items-center justify-between gap-3">
          <div className="relative min-w-0" ref={driveMenuRef}>
            {availableDrives.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsDriveMenuOpen((open) => !open)}
                  title={`표시할 드라이브 선택 (${availableDrives.length}개 연결됨)`}
                  className="flex items-center gap-2 max-w-full px-2 py-0.5 -ml-2 rounded-md border border-slate-200/90 bg-white/80 hover:bg-white hover:border-slate-300 transition-colors cursor-pointer"
                >
                  {drive.id === 'mac-internal' ? (
                    <Laptop className="w-4 h-4 text-slate-700 shrink-0" />
                  ) : drive.isEncrypted ? (
                    <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <HardDrive className="w-4 h-4 text-orange-600 shrink-0" />
                  )}
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    {drive.id === 'mac-internal' ? `나의 Mac (${drive.name})` : drive.name}
                  </h2>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                </button>

                {isDriveMenuOpen && (
                  <div className="absolute left-0 top-full mt-1.5 w-72 bg-white border border-slate-200 rounded-lg shadow-lg py-1 z-30">
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      연결된 드라이브 ({availableDrives.length})
                    </div>
                    {availableDrives.map((option) => {
                      const isCurrent = option.id === drive.id;
                      const optionFree = Math.max(0, option.totalBytes - option.usedBytes);
                      const isMac = option.id === 'mac-internal';
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setIsDriveMenuOpen(false);
                            onSelectDrive(option.id);
                          }}
                          className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-orange-50 text-orange-900'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {isMac ? (
                              <Laptop className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                            ) : option.isEncrypted ? (
                              <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <HardDrive className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                {isMac ? `나의 Mac (${option.name})` : option.name}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono-tabular">
                                {option.fileSystem} · {formatBytes(optionFree, 1)} 여유
                              </div>
                            </div>
                          </div>
                          {isCurrent && <Check className="w-3.5 h-3.5 text-orange-600 shrink-0" />}
                        </button>
                      );
                    })}
                    {onConnectPreset &&
                      EXTERNAL_DRIVE_PRESETS.some(
                        (p) => !availableDrives.some((d) => d.id === p.id)
                      ) && (
                        <>
                          <div className="my-1 border-t border-slate-100" />
                          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                            외장 드라이브 추가 연결
                          </div>
                          {EXTERNAL_DRIVE_PRESETS.filter(
                            (p) => !availableDrives.some((d) => d.id === p.id)
                          ).map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setIsDriveMenuOpen(false);
                                onConnectPreset(preset.id);
                              }}
                              className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2 truncate">
                                <Usb className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                <span className="truncate">{preset.name}</span>
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono-tabular shrink-0">
                                {preset.fileSystem}
                              </span>
                            </button>
                          ))}
                        </>
                      )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                {drive.id === 'mac-internal' ? (
                  <Laptop className="w-4 h-4 text-slate-700 shrink-0" />
                ) : drive.isEncrypted ? (
                  <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <HardDrive className="w-4 h-4 text-orange-600 shrink-0" />
                )}
                <h2 className="text-sm font-semibold text-slate-900 truncate">
                  {drive.id === 'mac-internal' ? `나의 Mac (${drive.name})` : drive.name}
                </h2>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {drive.id !== 'mac-internal' && onSafeEject && (
              <button
                type="button"
                onClick={() => onSafeEject(drive.id)}
                title={`${drive.name} 드라이브의 캐시를 플러시한 뒤 안전하게 분리합니다`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-red-300 hover:text-red-700 hover:bg-red-50/50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span>안전하게 분리</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Unboxed Metadata Line */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
          <span className="font-medium text-slate-700">{drive.fileSystem}</span>
          <span aria-hidden="true">·</span>
          <span>
            {drive.originOS === 'Windows'
              ? 'Windows 포맷'
              : drive.originOS === 'macOS'
              ? 'Mac 포맷'
              : '크로스 플랫폼'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            {drive.bridgeMode}
          </span>
        </div>

        {/* Capacity Bar */}
        <div className="mt-2.5 flex items-center gap-3">
          <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${
                usagePercent > 85
                  ? 'bg-amber-500'
                  : drive.id === 'mac-internal'
                  ? 'bg-slate-700'
                  : 'bg-orange-600'
              }`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
          <span className="text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap shrink-0">
            {formatBytes(freeBytes, 1)} 여유 / {formatBytes(drive.totalBytes, 0)}
          </span>
        </div>
      </div>

      {/* Breadcrumb & Search Toolbar */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
        <nav
          aria-label="경로 탐색"
          className="flex items-center gap-1 text-xs text-slate-600 min-w-0 overflow-x-auto"
        >
          {breadcrumbs.map((node, idx) => {
            const isLast = idx === breadcrumbs.length - 1;
            const targetPath = currentPathIds.slice(0, idx);
            return (
              <React.Fragment key={node.id}>
                {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                <button
                  type="button"
                  onClick={() => onNavigate(targetPath)}
                  className={`px-1.5 py-0.5 rounded hover:bg-slate-100 transition-colors truncate max-w-[140px] cursor-pointer ${
                    isLast ? 'font-semibold text-slate-900' : 'text-slate-500'
                  }`}
                >
                  {node.name}
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="파일 검색"
              className="pl-7 pr-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md w-28 sm:w-32 focus:outline-none focus:ring-2 focus:ring-orange-500 focus:bg-white"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowHiddenFiles((v) => !v)}
            title={
              showHiddenFiles
                ? '숨김 파일 및 Windows 시스템 항목 숨기기 (Cmd+Shift+.)'
                : '숨김 파일 및 Windows 시스템 항목 표시 (Cmd+Shift+.)'
            }
            className={`p-1.5 rounded-md transition-colors cursor-pointer ${
              showHiddenFiles
                ? 'bg-orange-50 text-orange-700'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {showHiddenFiles ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setIsCreatingFolder(!isCreatingFolder)}
            title="새 폴더 만들기"
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            disabled={selectedIds.length === 0}
            title="선택한 항목 삭제"
            className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-600 rounded-md transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline New Folder Input */}
      {isCreatingFolder && (
        <form
          onSubmit={handleConfirmCreateFolder}
          className="px-4 py-2 bg-orange-50/60 border-b border-orange-200 flex items-center gap-2"
        >
          <Folder className="w-4 h-4 text-orange-600 shrink-0" />
          <input
            type="text"
            autoFocus
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="새 폴더 이름 입력..."
            className="flex-1 text-xs bg-white border border-slate-300 rounded px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
          <button
            type="submit"
            className="px-3 py-1 text-xs font-medium text-white bg-orange-600 hover:bg-orange-700 rounded cursor-pointer"
          >
            생성
          </button>
          <button
            type="button"
            onClick={() => {
              setIsCreatingFolder(false);
              setNewFolderName('');
            }}
            className="px-2.5 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            취소
          </button>
        </form>
      )}

      {/* File Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
            <tr>
              <th className="w-9 px-3 py-1.5">
                <button
                  type="button"
                  aria-label="전체 선택"
                  onClick={() => onSelectAll(isAllSelected ? [] : allVisibleIds)}
                  className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                    isAllSelected
                      ? 'bg-orange-600 border-orange-600 text-white'
                      : 'bg-white border-slate-300 hover:border-slate-400'
                  }`}
                >
                  {isAllSelected && <Check className="w-2.5 h-2.5" />}
                </button>
              </th>
              <th className="px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => handleSortClick('name')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  이름 {sortBy === 'name' ? (sortAsc ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="px-3 py-1.5 text-right w-28">
                <button
                  type="button"
                  onClick={() => handleSortClick('size')}
                  title="폴더 전체 용량 포함 크기순 정렬"
                  className={`hover:text-slate-900 cursor-pointer ${
                    sortBy === 'size' ? 'text-orange-700 font-semibold' : ''
                  }`}
                >
                  크기 {sortBy === 'size' ? (sortAsc ? '↑' : '↓') : ''}
                </button>
              </th>
              <th className="px-4 py-1.5 text-right w-32 hidden sm:table-cell">
                <button
                  type="button"
                  onClick={() => handleSortClick('date')}
                  className="hover:text-slate-900 cursor-pointer"
                >
                  수정일 {sortBy === 'date' ? (sortAsc ? '↑' : '↓') : ''}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="text-xs">
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-400">
                  {searchQuery
                    ? `"${searchQuery}" 검색 결과가 없습니다.`
                    : '이 폴더는 비어 있습니다. 파일을 드래그하거나 복사해 오세요.'}
                </td>
              </tr>
            ) : (
              items.map((item) => {
                const isSelected = selectedIds.includes(item.id);
                const isFolderCalculating =
                  item.type === 'folder' && calculatingFolderIds.has(item.id);
                const displaySize =
                  item.type === 'folder'
                    ? resolvedFolderSizes[item.id] ?? getTotalFolderSize(item)
                    : item.sizeBytes;
                const isHiddenItem = isHiddenNode(item) || item.isSystemJunk || isWindowsSystemJunkName(item.name);
                const isLarge = !isFolderCalculating && displaySize >= LARGE_ITEM_THRESHOLD;

                return (
                  <tr
                    key={item.id}
                    onClick={() => onToggleSelect(item.id)}
                    onDoubleClick={() => {
                      if (item.type === 'folder') {
                        onNavigate([...currentPathIds, item.id]);
                      }
                    }}
                    className={`h-7 transition-colors cursor-pointer select-none ${
                      isSelected ? 'bg-orange-50/80' : 'hover:bg-slate-100/70'
                    } ${isHiddenItem ? 'opacity-65' : ''}`}
                  >
                    <td
                      className="px-3 py-0.5"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSelect(item.id);
                      }}
                    >
                      <div
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-orange-600 border-orange-600 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-2.5 h-2.5" />}
                      </div>
                    </td>
                    <td className="px-2 py-0.5 font-medium text-slate-800 max-w-[260px]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {getFileIcon(item)}
                        <span className="truncate">{item.name}</span>
                        {item.type === 'folder' && (
                          <span className="text-[11px] font-normal text-slate-400 shrink-0">
                            ({item.children?.length || 0})
                          </span>
                        )}
                        {isHiddenItem && (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            · {item.isSystemJunk || isWindowsSystemJunkName(item.name) ? '시스템' : '숨김'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={`px-3 py-0.5 text-right font-mono-tabular whitespace-nowrap ${
                        isLarge ? 'text-orange-700 font-semibold' : 'text-slate-600'
                      }`}
                    >
                      {isFolderCalculating ? (
                        <span className="inline-flex items-center gap-1 text-slate-400 text-[11px] font-sans">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          계산 중...
                        </span>
                      ) : item.type === 'folder' && displaySize === 0 ? (
                        '0 B'
                      ) : (
                        formatBytes(displaySize)
                      )}
                    </td>
                    <td className="px-4 py-0.5 text-right font-mono-tabular text-slate-400 whitespace-nowrap hidden sm:table-cell">
                      {item.modifiedAt}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Drag & Drop Hint Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 bg-orange-50/90 backdrop-blur-[1px] flex flex-col items-center justify-center z-10 pointer-events-none">
          <Upload className="w-8 h-8 text-orange-600 mb-2" />
          <p className="text-sm font-semibold text-orange-900">
            여기에 파일을 놓아 {drive.name}에 추가
          </p>
        </div>
      )}

      {/* Pane Footer Action Bar */}
      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500 tabular-nums">
          {selectedIds.length > 0
            ? `${selectedIds.length}개 항목 선택됨`
            : `총 ${items.length}개 항목 · 크기 헤더 클릭 시 폴더 용량순 정렬`}
        </span>

        <button
          type="button"
          onClick={onCopySelected}
          disabled={selectedIds.length === 0 || !canCopyToOtherSide}
          title={
            copyDisabledReason ||
            (targetDriveName
              ? `선택 항목을 '${targetDriveName}' 현재 폴더로 복사`
              : '상대 드라이브 연결 필요')
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-orange-600 disabled:bg-slate-200 disabled:text-slate-400 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          {side === 'mac' ? (
            <>
              <span>{targetDriveName ? `${targetDriveName}에 복사` : '복사'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{targetDriveName ? `${targetDriveName}에 복사` : '복사'}</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};
