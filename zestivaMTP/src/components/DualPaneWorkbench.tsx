import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bluetooth,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  File as FileIcon,
  Folder,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Laptop,
  QrCode,
  Radio,
  RefreshCw,
  Smartphone,
  Trash2,
  Upload,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import { formatBytes } from '../data/initialFiles';
import type { FileEntry, StorageSide, TransferTask } from '../types/transfer';

interface DualPaneWorkbenchProps {
  macFiles: FileEntry[];
  phoneFiles: FileEntry[];
  setMacFiles: React.Dispatch<React.SetStateAction<FileEntry[]>>;
  setPhoneFiles: React.Dispatch<React.SetStateAction<FileEntry[]>>;
  phoneDeviceName: string;
  themeMode: 'light' | 'dark';
}

export const DualPaneWorkbench: React.FC<DualPaneWorkbenchProps> = ({
  macFiles,
  phoneFiles,
  setMacFiles,
  setPhoneFiles,
  phoneDeviceName,
  themeMode,
}) => {
  const isDark = themeMode === 'dark';
  const [macPath, setMacPath] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('orangemtp.lastMacPath');
      if (saved && macFiles.some((f) => f.parentPath === saved || f.path === saved)) {
        return saved;
      }
      return '/Mac/Desktop';
    } catch {
      return '/Mac/Desktop';
    }
  });
  const [phonePath, setPhonePath] = useState<string>('/sdcard');

  useEffect(() => {
    try {
      localStorage.setItem('orangemtp.lastMacPath', macPath);
    } catch {
      // Ignore storage denial
    }
  }, [macPath]);
  const [selectedMacIds, setSelectedMacIds] = useState<Set<string>>(new Set());
  const [selectedPhoneIds, setSelectedPhoneIds] = useState<Set<string>>(new Set());
  const [macAnchorId, setMacAnchorId] = useState<string | null>(null);
  const [phoneAnchorId, setPhoneAnchorId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TransferTask[]>([]);
  const [dropTargetSide, setDropTargetSide] = useState<StorageSide | null>(null);
  const [draggingFromSide, setDraggingFromSide] = useState<StorageSide | null>(null);
type ChannelMode = 'usb' | 'bluetooth' | 'wifi';

  const [channelMode, setChannelMode] = useState<ChannelMode>('usb');
  const [selectedBtDevice, setSelectedBtDevice] = useState<string>('Galaxy S25 Ultra');
  const [btSentLogs, setBtSentLogs] = useState<Array<{ id: string; name: string; size: number; time: string }>>([]);
  const [wifiRunning, setWifiRunning] = useState<boolean>(true);
  const [wifiSharedFiles, setWifiSharedFiles] = useState<FileEntry[]>([]);
  const [wifiCopied, setWifiCopied] = useState<boolean>(false);
  const [isGuideExpanded, setIsGuideExpanded] = useState<boolean>(false);
  const [newFolderSide, setNewFolderSide] = useState<StorageSide | null>(null);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [searchMac, setSearchMac] = useState<string>('');
  const [searchPhone, setSearchPhone] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const visibleMacFiles = useMemo(() => {
    return macFiles
      .filter((f) => f.parentPath === macPath)
      .filter(
        (f) =>
          !searchMac.trim() ||
          f.name.toLowerCase().includes(searchMac.trim().toLowerCase())
      )
      .sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [macFiles, macPath, searchMac]);

  const visiblePhoneFiles = useMemo(() => {
    return phoneFiles
      .filter((f) => f.parentPath === phonePath)
      .filter(
        (f) =>
          !searchPhone.trim() ||
          f.name.toLowerCase().includes(searchPhone.trim().toLowerCase())
      )
      .sort((a, b) => {
        if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [phoneFiles, phonePath, searchPhone]);

  useEffect(() => {
    const interval = setInterval(() => {
      setTasks((prev) => {
        if (prev.length === 0) return prev;
        let changed = false;

        const next = prev.map((task) => {
          if (task.status === 'completed') return task;

          if (task.status === 'queued') {
            changed = true;
            return { ...task, status: 'transferring' as const };
          }

          if (task.status === 'transferring') {
            changed = true;
            const speed = 260 + Math.round(Math.random() * 110);
            const chunkBytes = Math.max(2_500_000, Math.round(task.totalBytes * 0.35));
            const nextBytes = Math.min(task.totalBytes, task.transferredBytes + chunkBytes);
            if (nextBytes >= task.totalBytes) {
              return {
                ...task,
                transferredBytes: task.totalBytes,
                speedMBps: speed,
                status: 'completed' as const,
              };
            }
            return {
              ...task,
              transferredBytes: nextBytes,
              speedMBps: speed,
            };
          }

          return task;
        });

        return changed ? next : prev;
      });
    }, 120);

    return () => clearInterval(interval);
  }, []);

  const enqueueCopy = (
    entries: FileEntry[],
    fromSide: StorageSide,
    toSide: StorageSide
  ) => {
    if (entries.length === 0 || fromSide === toSide) return;
    const targetFolder = toSide === 'phone' ? phonePath : macPath;
    const nowLabel = '방금 전';

    const newEntries: FileEntry[] = [];
    const newTasks: TransferTask[] = [];

    for (const entry of entries) {
      const destPath = `${targetFolder}/${entry.name}`;
      const newId = `${toSide}:${destPath}`;

      newEntries.push({
        ...entry,
        id: newId,
        path: destPath,
        parentPath: targetFolder,
        modifiedAt: nowLabel,
        side: toSide,
      });

      newTasks.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: entry.name,
        sourceSide: fromSide,
        targetSide: toSide,
        sourcePath: entry.path,
        destinationPath: destPath,
        totalBytes: entry.isDirectory ? 4_096_000 : Math.max(entry.byteSize, 128_000),
        transferredBytes: 0,
        speedMBps: 0,
        status: 'queued',
      });
    }

    if (toSide === 'phone') {
      setPhoneFiles((prev) => {
        const filtered = prev.filter((f) => !newEntries.some((ne) => ne.path === f.path));
        return [...filtered, ...newEntries];
      });
    } else {
      setMacFiles((prev) => {
        const filtered = prev.filter((f) => !newEntries.some((ne) => ne.path === f.path));
        return [...filtered, ...newEntries];
      });
    }

    setTasks((prev) => [...newTasks, ...prev].slice(0, 10));
    // Clear selection after copy so clicking arrow again cannot repeat an old copy
    setSelectedMacIds(new Set());
    setSelectedPhoneIds(new Set());
    setMacAnchorId(null);
    setPhoneAnchorId(null);
  };

  const handleSelectRow = (
    side: StorageSide,
    id: string,
    event: React.MouseEvent
  ) => {
    const visibleList = side === 'mac' ? visibleMacFiles : visiblePhoneFiles;
    const anchorId = side === 'mac' ? macAnchorId : phoneAnchorId;
    const setAnchor = side === 'mac' ? setMacAnchorId : setPhoneAnchorId;
    const setSelected = side === 'mac' ? setSelectedMacIds : setSelectedPhoneIds;
    const clearOtherSelected = side === 'mac' ? setSelectedPhoneIds : setSelectedMacIds;
    const clearOtherAnchor = side === 'mac' ? setPhoneAnchorId : setMacAnchorId;

    // Ensure only one pane holds active selection so arrow direction is unambiguous
    clearOtherSelected(new Set());
    clearOtherAnchor(null);

    if (event.shiftKey) {
      const clickedIndex = visibleList.findIndex((f) => f.id === id);
      const anchorIndex = anchorId ? visibleList.findIndex((f) => f.id === anchorId) : -1;
      if (clickedIndex !== -1 && anchorIndex !== -1) {
        const start = Math.min(clickedIndex, anchorIndex);
        const end = Math.max(clickedIndex, anchorIndex);
        const rangeIds = visibleList.slice(start, end + 1).map((f) => f.id);
        setSelected(new Set(rangeIds));
      } else {
        setSelected(new Set([id]));
        setAnchor(id);
      }
      return;
    }

    if (event.metaKey || event.ctrlKey) {
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setAnchor(id);
      return;
    }

    // Single click without Shift/Cmd: clear all previous selections and select only the clicked item
    setSelected(new Set([id]));
    setAnchor(id);
  };

  const handleOpenFolder = (entry: FileEntry) => {
    if (!entry.isDirectory) return;
    if (entry.side === 'mac') {
      setMacPath(entry.path);
      setSelectedMacIds(new Set());
      setMacAnchorId(null);
    } else {
      setPhonePath(entry.path);
      setSelectedPhoneIds(new Set());
      setPhoneAnchorId(null);
    }
  };

  const handleNavigateUp = (side: StorageSide) => {
    if (side === 'mac') {
      if (macPath === '/Mac/Desktop' || macPath === '/Mac') return;
      const parts = macPath.split('/').filter(Boolean);
      if (parts.length > 2) {
        setMacPath('/' + parts.slice(0, -1).join('/'));
        setSelectedMacIds(new Set());
        setMacAnchorId(null);
      }
    } else {
      if (phonePath === '/sdcard') return;
      const parts = phonePath.split('/').filter(Boolean);
      if (parts.length > 1) {
        setPhonePath('/' + parts.slice(0, -1).join('/'));
        setSelectedPhoneIds(new Set());
        setPhoneAnchorId(null);
      }
    }
  };

  const handleDragStart = (e: React.DragEvent, entry: FileEntry) => {
    const selectedSet = entry.side === 'mac' ? selectedMacIds : selectedPhoneIds;
    const sourceList = entry.side === 'mac' ? visibleMacFiles : visiblePhoneFiles;
    const payloadEntries = selectedSet.has(entry.id)
      ? sourceList.filter((item) => selectedSet.has(item.id))
      : [entry];

    setDraggingFromSide(entry.side);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData(
      'application/x-orangemtp-items',
      JSON.stringify({
        side: entry.side,
        ids: payloadEntries.map((item) => item.id),
      })
    );
  };

  const handleDropOnPane = (e: React.DragEvent, targetSide: StorageSide) => {
    e.preventDefault();
    setDropTargetSide(null);
    setDraggingFromSide(null);

    const internalPayload = e.dataTransfer.getData('application/x-orangemtp-items');
    if (internalPayload) {
      try {
        const parsed = JSON.parse(internalPayload) as { side: StorageSide; ids: string[] };
        if (parsed.side === targetSide) return;
        const sourcePool = parsed.side === 'mac' ? macFiles : phoneFiles;
        const matched = sourcePool.filter((f) => parsed.ids.includes(f.id));
        if (targetSide === 'phone' && channelMode === 'bluetooth') {
          sendViaBluetooth(matched);
        } else if (targetSide === 'phone' && channelMode === 'wifi') {
          addToWifiShare(matched);
        } else {
          enqueueCopy(matched, parsed.side, targetSide);
        }
        return;
      } catch {
        // Ignore invalid payload
      }
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files);
      const targetFolder = targetSide === 'phone' ? phonePath : macPath;
      const newItems: FileEntry[] = droppedFiles.map((file) => {
        const destPath = `${targetFolder}/${file.name}`;
        return {
          id: `${targetSide}:${destPath}`,
          name: file.name,
          path: destPath,
          parentPath: targetFolder,
          isDirectory: false,
          byteSize: file.size,
          modifiedAt: '방금 추가됨',
          side: targetSide,
          realFile: file,
        };
      });

      if (targetSide === 'phone') {
        setPhoneFiles((prev) => [
          ...prev.filter((f) => !newItems.some((ni) => ni.path === f.path)),
          ...newItems,
        ]);
        const newTasks: TransferTask[] = newItems.map((item) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: item.name,
          sourceSide: 'mac',
          targetSide: 'phone',
          sourcePath: `Finder/${item.name}`,
          destinationPath: item.path,
          totalBytes: Math.max(item.byteSize, 128_000),
          transferredBytes: 0,
          speedMBps: 0,
          status: 'queued',
        }));
        setTasks((prev) => [...newTasks, ...prev].slice(0, 10));
      } else {
        setMacFiles((prev) => [
          ...prev.filter((f) => !newItems.some((ni) => ni.path === f.path)),
          ...newItems,
        ]);
      }
    }
  };

  const handleOpenLocalMacFiles = async () => {
    const win = window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (typeof win.showDirectoryPicker === 'function') {
      try {
        const dirHandle = await win.showDirectoryPicker();
        const loaded: FileEntry[] = [];
        const basePath = `/Mac/${dirHandle.name}`;
        const entriesIter = (
          dirHandle as unknown as {
            values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
          }
        ).values();

        for await (const handle of entriesIter) {
          if (handle.kind === 'file') {
            const file = await (handle as FileSystemFileHandle).getFile();
            loaded.push({
              id: `mac:${basePath}/${file.name}`,
              name: file.name,
              path: `${basePath}/${file.name}`,
              parentPath: basePath,
              isDirectory: false,
              byteSize: file.size,
              modifiedAt: new Date(file.lastModified).toLocaleDateString('ko-KR'),
              side: 'mac',
              realFile: file,
            });
          } else {
            loaded.push({
              id: `mac:${basePath}/${handle.name}`,
              name: handle.name,
              path: `${basePath}/${handle.name}`,
              parentPath: basePath,
              isDirectory: true,
              byteSize: 0,
              modifiedAt: '로컬 폴더',
              side: 'mac',
            });
          }
        }
        setMacFiles((prev) => [
          ...prev.filter((f) => f.parentPath !== basePath),
          ...loaded,
        ]);
        setMacPath(basePath);
        setSelectedMacIds(new Set());
        setMacAnchorId(null);
        return;
      } catch {
        // Fall back to file input
      }
    }
    fileInputRef.current?.click();
  };

  const handleLocalFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const loaded: FileEntry[] = Array.from(files).map((file) => ({
      id: `mac:${macPath}/${file.name}`,
      name: file.name,
      path: `${macPath}/${file.name}`,
      parentPath: macPath,
      isDirectory: false,
      byteSize: file.size,
      modifiedAt: new Date(file.lastModified).toLocaleDateString('ko-KR'),
      side: 'mac',
      realFile: file,
    }));
    setMacFiles((prev) => [
      ...prev.filter((f) => !loaded.some((lf) => lf.path === f.path)),
      ...loaded,
    ]);
    e.target.value = '';
  };

  const handleCreateFolder = (side: StorageSide) => {
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setNewFolderSide(null);
      return;
    }
    const base = side === 'mac' ? macPath : phonePath;
    const entry: FileEntry = {
      id: `${side}:${base}/${trimmed}`,
      name: trimmed,
      path: `${base}/${trimmed}`,
      parentPath: base,
      isDirectory: true,
      byteSize: 0,
      modifiedAt: '방금 전',
      side,
    };
    if (side === 'mac') {
      setMacFiles((prev) => [...prev, entry]);
    } else {
      setPhoneFiles((prev) => [...prev, entry]);
    }
    setNewFolderName('');
    setNewFolderSide(null);
  };

  const handleDeleteSelected = (side: StorageSide) => {
    if (side === 'mac' && selectedMacIds.size > 0) {
      setMacFiles((prev) => prev.filter((f) => !selectedMacIds.has(f.id)));
      setSelectedMacIds(new Set());
      setMacAnchorId(null);
    } else if (side === 'phone' && selectedPhoneIds.size > 0) {
      setPhoneFiles((prev) => prev.filter((f) => !selectedPhoneIds.has(f.id)));
      setSelectedPhoneIds(new Set());
      setPhoneAnchorId(null);
    }
  };

  const sendViaBluetooth = (entries: FileEntry[]) => {
    if (entries.length === 0) return;
    const nowText = new Date().toLocaleTimeString('ko-KR', { hour12: false });
    enqueueCopy(entries, 'mac', 'phone');
    setBtSentLogs((prev) => [
      ...entries.map((e) => ({ id: `${Date.now()}-${e.id}`, name: e.name, size: e.byteSize, time: nowText })),
      ...prev,
    ].slice(0, 8));
    setSelectedMacIds(new Set());
    setMacAnchorId(null);
  };

  const addToWifiShare = (entries: FileEntry[]) => {
    if (entries.length === 0) return;
    setWifiSharedFiles((prev) => {
      const existing = new Set(prev.map((p) => p.id));
      return [...entries.filter((e) => !existing.has(e.id)), ...prev];
    });
    setSelectedMacIds(new Set());
    setMacAnchorId(null);
  };

  const selectedMacEntries = visibleMacFiles.filter((f) => selectedMacIds.has(f.id));
  const selectedPhoneEntries = visiblePhoneFiles.filter((f) => selectedPhoneIds.has(f.id));
  const canCopyToPhone =
    channelMode === 'usb'
      ? selectedMacEntries.length > 0 && selectedPhoneEntries.length === 0
      : selectedMacEntries.length > 0;
  const canCopyToMac =
    channelMode === 'usb' &&
    selectedPhoneEntries.length > 0 &&
    selectedMacEntries.length === 0;

  return (
    <section aria-label="Mac 및 Phone 파일 전송" className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleLocalFileInputChange}
      />

      {/* Header Row: Left Channel Tabs, Middle Hint, Right Connection Status */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 transition-colors ${
          isDark
            ? 'border-slate-800 bg-slate-900/80'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div
          className={`inline-flex rounded-lg border p-0.5 shadow-2xs ${
            isDark ? 'border-slate-700 bg-slate-800' : 'border-slate-200 bg-white'
          }`}
          role="tablist"
          aria-label="연결 방식 선택"
        >
          {(
            [
              { id: 'usb', label: 'USB', icon: Usb },
              { id: 'bluetooth', label: 'Bluetooth', icon: Bluetooth },
              { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = channelMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setChannelMode(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-orange-600 text-white shadow-xs'
                    : isDark
                      ? 'text-slate-300 hover:bg-slate-700 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
          {channelMode === 'usb' &&
            'Shift 클릭으로 여러 파일·폴더를 선택해 화살표로 복사하거나, 좌우 패널로 직접 드래그 앤 드롭하세요.'}
          {channelMode === 'bluetooth' &&
            'Mac에서 페어링된 휴대폰으로 파일을 보냅니다. (Mac → 휴대폰 전용 · 휴대폰 → Mac은 USB/Wi-Fi 이용)'}
          {channelMode === 'wifi' &&
            '같은 Wi-Fi에 연결된 휴대폰 브라우저로 앱 설치 없이 양방향 전송하세요.'}
        </span>

        <div
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ml-auto ${
            isDark
              ? 'border-slate-700 bg-slate-800 text-slate-200'
              : 'border-slate-200 bg-white text-slate-800'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              channelMode === 'wifi' && !wifiRunning ? 'bg-orange-500' : 'bg-emerald-500'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono">
            {channelMode === 'usb' && `USB · ${phoneDeviceName}`}
            {channelMode === 'bluetooth' && `Bluetooth · ${selectedBtDevice}`}
            {channelMode === 'wifi' && (wifiRunning ? 'http://192.168.0.24:8765' : 'Wi-Fi 서버 중지됨')}
          </span>
        </div>
      </div>

      {/* Dual-Pane File Explorer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-11 lg:items-stretch">
        {/* LEFT PANE: MAC */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (draggingFromSide !== 'mac') setDropTargetSide('mac');
          }}
          onDragLeave={() => setDropTargetSide(null)}
          onDrop={(e) => handleDropOnPane(e, 'mac')}
          className={`lg:col-span-5 flex flex-col rounded-xl border transition-colors ${
            isDark ? 'bg-slate-900' : 'bg-white'
          } ${
            dropTargetSide === 'mac'
              ? 'border-orange-500 ring-2 ring-orange-500/20'
              : isDark
                ? 'border-slate-800'
                : 'border-slate-200'
          }`}
        >
          {/* Mac Pane Header */}
          <div
            className={`flex items-center justify-between gap-3 border-b px-4 py-3 ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Laptop
                className={`h-4 w-4 shrink-0 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}
                aria-hidden="true"
              />
              <h2
                className={`text-sm font-semibold whitespace-nowrap ${
                  isDark ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                Mac 로컬
              </h2>
              <span className={isDark ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                ·
              </span>
              <span className={`truncate font-mono text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {macPath}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenLocalMacFiles}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5 text-orange-500" aria-hidden="true" />
                <span>폴더 열기</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewFolderSide('mac');
                  setNewFolderName('');
                }}
                aria-label="Mac 새 폴더 만들기"
                className={`inline-flex items-center justify-center rounded-md border p-1.5 cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {selectedMacIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => handleDeleteSelected('mac')}
                  aria-label="선택한 Mac 항목 삭제"
                  className="inline-flex items-center justify-center rounded-md border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Navigation & Filter Row */}
          <div
            className={`flex items-center justify-between gap-2 border-b px-3 py-2 ${
              isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-100 bg-slate-50/40'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleNavigateUp('mac')}
                disabled={macPath === '/Mac/Desktop' || macPath === '/Mac'}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer ${
                  isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                <span>상위</span>
              </button>
              <span className="text-xs text-slate-400 tabular-nums">
                {visibleMacFiles.length}개 항목
                {selectedMacIds.size > 0 ? ` · ${selectedMacIds.size}개 선택` : ''}
              </span>
            </div>
            <input
              type="search"
              value={searchMac}
              onChange={(e) => setSearchMac(e.target.value)}
              placeholder="검색..."
              aria-label="Mac 파일 검색"
              className={`w-32 rounded-md border px-2.5 py-1 text-xs placeholder:text-slate-400 focus:border-orange-500 focus:outline-none ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100'
                  : 'border-slate-200 bg-white text-slate-800'
              }`}
            />
          </div>

          {newFolderSide === 'mac' && (
            <div className="flex items-center gap-2 border-b border-slate-100 bg-orange-50/40 px-3 py-2">
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateFolder('mac');
                  if (e.key === 'Escape') setNewFolderSide(null);
                }}
                placeholder="새 폴더 이름 입력 후 Enter"
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-orange-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCreateFolder('mac')}
                className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
              >
                생성
              </button>
            </div>
          )}

          {/* Mac File Rows */}
          <div className="flex-1 overflow-y-auto min-h-[380px] max-h-[480px] px-1.5 py-1 space-y-0.5">
            {visibleMacFiles.length === 0 ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center px-6 text-center text-slate-400">
                <Upload className="mb-2 h-6 w-6 text-slate-300" aria-hidden="true" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  이 폴더가 비어 있습니다
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Finder에서 파일을 끌어다 놓거나 ‘폴더 열기’를 누르세요.
                </p>
              </div>
            ) : (
              visibleMacFiles.map((file) => {
                const isSelected = selectedMacIds.has(file.id);
                return (
                  <div
                    key={file.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, file)}
                      onClick={(e) => handleSelectRow('mac', file.id, e)}
                      onDoubleClick={() => handleOpenFolder(file)}
                      className={`flex h-9 items-center justify-between gap-3 rounded-md px-2.5 text-xs select-none transition-colors cursor-grab active:cursor-grabbing ${
                        isSelected
                          ? isDark
                            ? 'bg-orange-500/25 text-orange-100 font-semibold'
                            : 'bg-orange-100/90 text-orange-950 font-semibold'
                          : isDark
                            ? 'hover:bg-slate-800/70 text-slate-200'
                            : 'hover:bg-slate-50 text-slate-800'
                      }`}
                    >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {file.isDirectory ? (
                        <Folder
                          className="h-4 w-4 text-orange-500 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileIcon
                          className={`h-4 w-4 shrink-0 ${
                            isSelected ? 'text-orange-600' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate font-medium">{file.name}</span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 text-slate-500">
                      <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
                        {file.modifiedAt}
                      </span>
                      <span className="w-16 text-right font-mono text-[11px] tabular-nums">
                        {file.isDirectory ? '폴더' : formatBytes(file.byteSize)}
                      </span>
                      {file.isDirectory && (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* CENTER ARROW CONTROLS */}
        <div className="lg:col-span-1 flex lg:flex-col items-center justify-center gap-2.5 py-1">
          <button
            type="button"
            disabled={!canCopyToPhone}
            onClick={() => {
              if (!canCopyToPhone) return;
              if (channelMode === 'bluetooth') {
                sendViaBluetooth(selectedMacEntries);
              } else if (channelMode === 'wifi') {
                addToWifiShare(selectedMacEntries);
              } else {
                enqueueCopy(selectedMacEntries, 'mac', 'phone');
              }
            }}
            title={
              channelMode === 'wifi'
                ? '선택한 항목을 Wi-Fi 공유 목록에 추가'
                : `선택한 항목을 ${channelMode === 'bluetooth' ? selectedBtDevice : phoneDeviceName}(으)로 전송`
            }
            className={`inline-flex h-10 w-full lg:w-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              canCopyToPhone
                ? 'border-orange-600 bg-orange-600 text-white hover:bg-orange-700 cursor-pointer'
                : 'border-slate-200 bg-slate-100 text-slate-300 cursor-not-allowed'
            }`}
          >
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
            <span className="lg:hidden">{phoneDeviceName}(으)로 복사</span>
          </button>

          <button
            type="button"
            disabled={!canCopyToMac}
            onClick={() => {
              if (!canCopyToMac) return;
              enqueueCopy(selectedPhoneEntries, 'phone', 'mac');
            }}
            title={
              channelMode === 'bluetooth'
                ? 'Bluetooth에서는 Mac → 휴대폰 전송만 지원합니다 (휴대폰 → Mac은 USB 또는 Wi-Fi 이용)'
                : channelMode === 'wifi'
                  ? '휴대폰 브라우저의 업로드 버튼으로 Mac 폴더에 직접 저장할 수 있습니다'
                  : '선택한 항목을 Mac으로 복사'
            }
            className={`inline-flex h-10 w-full lg:w-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              canCopyToMac
                ? 'border-orange-600 bg-orange-600 text-white hover:bg-orange-700 cursor-pointer'
                : 'border-slate-200 bg-slate-100 text-slate-300 cursor-not-allowed'
            }`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span className="lg:hidden">Mac으로 복사</span>
          </button>
        </div>

        {/* RIGHT PANE: USB / BLUETOOTH / WI-FI */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (draggingFromSide !== 'phone') setDropTargetSide('phone');
          }}
          onDragLeave={() => setDropTargetSide(null)}
          onDrop={(e) => handleDropOnPane(e, 'phone')}
          className={`lg:col-span-5 flex flex-col rounded-xl border transition-colors ${
            isDark ? 'bg-slate-900' : 'bg-white'
          } ${
            dropTargetSide === 'phone'
              ? 'border-orange-500 ring-2 ring-orange-500/20'
              : isDark
                ? 'border-slate-800'
                : 'border-slate-200'
          }`}
        >
          {channelMode === 'bluetooth' ? (
            <div className="flex h-full flex-col">
              <div
                className={`flex items-center justify-between gap-3 border-b px-4 py-3 ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Radio className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                  <h2
                    className={`text-sm font-semibold whitespace-nowrap ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    Bluetooth 전송
                  </h2>
                  <span className="text-xs text-slate-400 whitespace-nowrap">· Mac → 휴대폰 전용</span>
                </div>
                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                  OPP 준비됨
                </span>
              </div>

              <div className="flex-1 space-y-4 p-4">
                <div className="space-y-2">
                  <div className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    페어링된 기기 선택 (Mac 앱에서 실제 기기 자동 감지)
                  </div>
                  <div
                    className={`divide-y rounded-lg border ${
                      isDark ? 'divide-slate-800 border-slate-800' : 'divide-slate-100 border-slate-200'
                    }`}
                  >
                    {[
                      { name: 'Galaxy S25 Ultra', addr: 'AA:BB:CC:11:22:33', opp: true },
                      { name: 'Android Phone', addr: 'D4:E5:F6:44:55:66', opp: true },
                    ].map((dev) => {
                      const active = selectedBtDevice === dev.name;
                      return (
                        <button
                          key={dev.addr}
                          type="button"
                          onClick={() => setSelectedBtDevice(dev.name)}
                          className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? isDark
                                ? 'bg-orange-500/20 text-orange-100 font-semibold'
                                : 'bg-orange-50/90 text-orange-950 font-semibold'
                              : isDark
                                ? 'hover:bg-slate-800 text-slate-300'
                                : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div>
                            <div>{dev.name}</div>
                            <div className="font-mono text-[11px] text-slate-400">{dev.addr}</div>
                          </div>
                          <span className="text-[11px] font-medium text-emerald-500">
                            {active ? '선택됨 · OPP 지원' : 'OPP 지원'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className={`rounded-lg border border-dashed p-5 text-center ${
                    isDark ? 'border-slate-700 bg-slate-800/50' : 'border-slate-300 bg-slate-50/70'
                  }`}
                >
                  <Upload className="mx-auto mb-2 h-6 w-6 text-orange-500" aria-hidden="true" />
                  <p className={`text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    왼쪽 Mac 파일을 선택하고 [→] 버튼 또는 여기로 드래그하세요
                  </p>
                  <p className={`mt-1 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    휴대폰 상단 알림에서 [수락]을 누르면 Download/Bluetooth 폴더로 전송됩니다.
                  </p>
                </div>

                {btSentLogs.length > 0 && (
                  <div className="space-y-1.5">
                    <div className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      최근 Bluetooth 전송 기록
                    </div>
                    <div
                      className={`divide-y rounded-lg border ${
                        isDark ? 'divide-slate-800 border-slate-800' : 'divide-slate-100 border-slate-200'
                      }`}
                    >
                      {btSentLogs.map((log) => (
                        <div key={log.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <span className={`truncate font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                            {log.name}
                          </span>
                          <span className="font-mono text-[11px] text-emerald-500">완료 · {log.time}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : channelMode === 'wifi' ? (
            <div className="flex h-full flex-col">
              <div
                className={`flex items-center justify-between gap-3 border-b px-4 py-3 ${
                  isDark ? 'border-slate-800' : 'border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Wifi className="h-4 w-4 text-orange-600 shrink-0" aria-hidden="true" />
                  <h2
                    className={`text-sm font-semibold whitespace-nowrap ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    Wi-Fi 무선 전송
                  </h2>
                  <span className="text-xs text-slate-400 whitespace-nowrap">· 앱 무설치</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText('http://192.168.0.24:8765');
                      setWifiCopied(true);
                      setTimeout(() => setWifiCopied(false), 1500);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                      isDark
                        ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>{wifiCopied ? '복사됨' : '주소 복사'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWifiRunning((v) => !v)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold text-white cursor-pointer ${
                      wifiRunning ? 'bg-slate-600 hover:bg-slate-700' : 'bg-orange-600 hover:bg-orange-700'
                    }`}
                  >
                    {wifiRunning ? '서버 중지' : '서버 시작'}
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-3 p-4">
                <div
                  className={`flex items-center gap-4 rounded-lg border p-3.5 ${
                    isDark ? 'border-slate-800 bg-slate-800/60' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white p-2">
                    <QrCode className="h-16 w-16 text-slate-900" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {wifiRunning ? '휴대폰 카메라로 QR 코드를 스캔하세요' : 'Wi-Fi 서버가 중지되어 있습니다'}
                    </div>
                    <div className="font-mono text-sm font-bold text-orange-500">
                      {wifiRunning ? 'http://192.168.0.24:8765' : '서버 시작 후 로컬 주소 표시'}
                    </div>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      Mac 앱 설치 시 실제 내부 Wi-Fi IP로 서버와 QR 코드가 생성되며, 휴대폰 브라우저에서 양방향 업로드/다운로드가 가능합니다.
                    </p>
                  </div>
                </div>

                <div
                  className={`space-y-1 rounded-lg border p-3 text-[11px] leading-relaxed ${
                    isDark
                      ? 'border-orange-500/30 bg-orange-950/30 text-slate-300'
                      : 'border-orange-200 bg-orange-50/70 text-slate-600'
                  }`}
                >
                  <div className="font-semibold text-orange-500">
                    QR 스캔 후 Chrome 설정/연결 문제가 뜰 때 해결 방법
                  </div>
                  <p>1. 휴대폰에서 Chrome 설정 화면으로만 열리면 [삼성 인터넷] 앱이나 Chrome 주소창에 위 http://... 주소를 직접 입력해 보세요.</p>
                  <p>2. Mac에서 &apos;로컬 네트워크 허용&apos; 팝업이 뜨면 [허용]을 누르고, [시스템 설정 → 네트워크 → 방화벽 → 옵션]에서도 Zestiva MTP 허용을 확인하세요.</p>
                  <p>3. 사내/공용 Wi-Fi는 기기 간 연결을 차단할 수 있으니 가정용 공유기 또는 같은 AP인지 확인하세요. (VPN 켜짐 시 일시 해제)</p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Mac → 휴대폰 공유 대기열 ({wifiSharedFiles.length}개)
                    </span>
                    {wifiSharedFiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setWifiSharedFiles([])}
                        className="text-[11px] font-medium text-orange-500 hover:underline cursor-pointer"
                      >
                        공유 비우기
                      </button>
                    )}
                  </div>
                  {wifiSharedFiles.length === 0 ? (
                    <div
                      className={`rounded-lg border border-dashed p-5 text-center text-xs ${
                        isDark
                          ? 'border-slate-700 bg-slate-800/40 text-slate-400'
                          : 'border-slate-300 bg-slate-50/50 text-slate-500'
                      }`}
                    >
                      왼쪽 Mac 파일을 선택하고 [→] 버튼 또는 여기로 드래그하면 휴대폰 브라우저 다운로드 목록에 올라갑니다.
                    </div>
                  ) : (
                    <div
                      className={`divide-y rounded-lg border ${
                        isDark ? 'divide-slate-800 border-slate-800' : 'divide-slate-100 border-slate-200'
                      }`}
                    >
                      {wifiSharedFiles.map((item) => (
                        <div key={item.id} className="flex items-center justify-between px-3 py-2 text-xs">
                          <span className={`truncate font-medium ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                            {item.name}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[11px] text-slate-400">
                              {item.isDirectory ? '폴더' : formatBytes(item.byteSize)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setWifiSharedFiles((prev) => prev.filter((f) => f.id !== item.id))}
                              className="text-slate-400 hover:text-red-500 cursor-pointer"
                              aria-label="공유 목록에서 제거"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
          {/* Phone Pane Header */}
          <div
            className={`flex items-center justify-between gap-3 border-b px-4 py-3 ${
              isDark ? 'border-slate-800' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="h-4 w-4 text-orange-500 shrink-0" aria-hidden="true" />
              <h2
                className={`text-sm font-semibold whitespace-nowrap truncate max-w-[140px] ${
                  isDark ? 'text-slate-100' : 'text-slate-900'
                }`}
              >
                {phoneDeviceName}
              </h2>
              <span className={isDark ? 'text-slate-600' : 'text-slate-300'} aria-hidden="true">
                ·
              </span>
              <span className={`truncate font-mono text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {phonePath}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPhonePath('/sdcard/Download');
                  setSelectedPhoneIds(new Set());
                  setPhoneAnchorId(null);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Download
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhonePath('/sdcard/DCIM');
                  setSelectedPhoneIds(new Set());
                  setPhoneAnchorId(null);
                }}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                DCIM
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewFolderSide('phone');
                  setNewFolderName('');
                }}
                aria-label="Phone 새 폴더 만들기"
                className={`inline-flex items-center justify-center rounded-md border p-1.5 cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {selectedPhoneIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => handleDeleteSelected('phone')}
                  aria-label="선택한 Phone 항목 삭제"
                  className="inline-flex items-center justify-center rounded-md border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhonePath('/sdcard')}
                aria-label="Phone 목록 새로고침"
                title="연결 및 목록 다시 확인"
                className={`inline-flex items-center justify-center rounded-md border p-1.5 cursor-pointer ${
                  isDark
                    ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Navigation & Filter Row */}
          <div
            className={`flex items-center justify-between gap-2 border-b px-3 py-2 ${
              isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-100 bg-slate-50/40'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleNavigateUp('phone')}
                disabled={phonePath === '/sdcard'}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer ${
                  isDark ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                <span>상위</span>
              </button>
              <span className="text-xs text-slate-400 tabular-nums">
                {visiblePhoneFiles.length}개 항목
                {selectedPhoneIds.size > 0 ? ` · ${selectedPhoneIds.size}개 선택` : ''}
              </span>
            </div>
            <input
              type="search"
              value={searchPhone}
              onChange={(e) => setSearchPhone(e.target.value)}
              placeholder="검색..."
              aria-label="Phone 파일 검색"
              className={`w-32 rounded-md border px-2.5 py-1 text-xs placeholder:text-slate-400 focus:border-orange-500 focus:outline-none ${
                isDark
                  ? 'border-slate-700 bg-slate-800 text-slate-100'
                  : 'border-slate-200 bg-white text-slate-800'
              }`}
            />
          </div>

          {newFolderSide === 'phone' && (
            <div className="flex items-center gap-2 border-b border-slate-100 bg-orange-50/40 px-3 py-2">
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateFolder('phone');
                  if (e.key === 'Escape') setNewFolderSide(null);
                }}
                placeholder="새 폴더 이름 입력 후 Enter"
                className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs focus:border-orange-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCreateFolder('phone')}
                className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
              >
                생성
              </button>
            </div>
          )}

          {/* Phone File Rows */}
          <div className="flex-1 overflow-y-auto min-h-[380px] max-h-[480px] px-1.5 py-1 space-y-0.5">
            {visiblePhoneFiles.length === 0 ? (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center px-6 text-center text-slate-400">
                <HardDrive className="mb-2 h-6 w-6 text-slate-300" aria-hidden="true" />
                <p className={`text-sm font-medium ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  파일을 여기로 끌어다 놓으세요
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Mac 패널이나 Finder에서 드래그하면 즉시 복사됩니다.
                </p>
              </div>
            ) : (
              visiblePhoneFiles.map((file) => {
                const isSelected = selectedPhoneIds.has(file.id);
                return (
                  <div
                    key={file.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, file)}
                    onClick={(e) => handleSelectRow('phone', file.id, e)}
                    onDoubleClick={() => handleOpenFolder(file)}
                    className={`flex h-9 items-center justify-between gap-3 rounded-md px-2.5 text-xs select-none transition-colors cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? isDark
                          ? 'bg-orange-500/25 text-orange-100 font-semibold'
                          : 'bg-orange-100/90 text-orange-950 font-semibold'
                        : isDark
                          ? 'hover:bg-slate-800/70 text-slate-200'
                          : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {file.isDirectory ? (
                        <Folder
                          className="h-4 w-4 text-orange-500 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <FileIcon
                          className={`h-4 w-4 shrink-0 ${
                            isSelected ? 'text-orange-600' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate font-medium">{file.name}</span>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 text-slate-500">
                      <span className="hidden sm:inline font-mono text-[11px] tabular-nums">
                        {file.modifiedAt}
                      </span>
                      <span className="w-16 text-right font-mono text-[11px] tabular-nums">
                        {file.isDirectory ? '폴더' : formatBytes(file.byteSize)}
                      </span>
                      {file.isDirectory && (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
          </>
          )}
        </div>
      </div>

      {/* Live Copy Progress Queue */}
      {tasks.length > 0 && (
        <div
          className={`rounded-xl border transition-colors ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
          }`}
        >
          <div
            className={`flex items-center justify-between border-b px-4 py-2.5 ${
              isDark ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <span className={`text-xs font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              복사 내역
            </span>
            <button
              type="button"
              onClick={() => setTasks([])}
              className={`text-xs font-medium cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              기록 지우기
            </button>
          </div>

          <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
            {tasks.slice(0, 5).map((task) => {
              const percent = Math.round((task.transferredBytes / task.totalBytes) * 100);
              return (
                <div
                  key={task.id}
                  className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="truncate text-xs font-medium text-slate-900">
                      {task.fileName}
                    </span>
                    <span className="text-xs text-slate-400 whitespace-nowrap">
                      ·{' '}
                      {task.sourceSide === 'mac'
                        ? `Mac → ${phoneDeviceName}`
                        : `${phoneDeviceName} → Mac`}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full transition-all duration-150 ${
                          task.status === 'completed' ? 'bg-emerald-600' : 'bg-orange-600'
                        }`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>

                    <span className="w-20 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                      {task.status === 'completed' ? '복사 완료' : `${task.speedMBps} MB/s`}
                    </span>

                    {task.status === 'completed' && (
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Collapsible Connection Guide */}
      <div
        className={`rounded-xl border transition-colors ${
          isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
        }`}
      >
        <button
          type="button"
          onClick={() => setIsGuideExpanded((v) => !v)}
          className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold cursor-pointer ${
            isDark ? 'text-slate-200 hover:bg-slate-800/60' : 'text-slate-800 hover:bg-slate-50'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <BookOpen className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" />
            <span>연결 가이드 / 매뉴얼 (USB · Bluetooth · Wi-Fi)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
            <span>{isGuideExpanded ? '접기' : '펼쳐서 설정 방법 보기'}</span>
            {isGuideExpanded ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
        </button>

        {isGuideExpanded && (
          <div
            className={`grid grid-cols-1 gap-4 border-t p-4 text-xs md:grid-cols-3 ${
              isDark
                ? 'border-slate-800 bg-slate-950/50 text-slate-300'
                : 'border-slate-200 bg-slate-50/50 text-slate-600'
            }`}
          >
            <div className="space-y-1.5">
              <div className="font-bold text-orange-500">1. USB (양방향 고속 복사)</div>
              <p>• USB-C 데이터 케이블 연결 후 휴대폰 화면 잠금을 해제하세요.</p>
              <p>• 상단 알림창 [USB 옵션] → [파일 전송(MTP)] 선택 시 즉시 연결됩니다.</p>
              <p>• USB 디버깅 없이 작동하며 macOS 카메라 데몬을 자동 해제합니다.</p>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-orange-500">2. Bluetooth (Mac → 휴대폰 전용)</div>
              <p>• Mac [시스템 설정 → Bluetooth]에서 휴대폰을 먼저 페어링하세요.</p>
              <p>• 파일 선택 후 [→] 또는 드래그 시 휴대폰 상단에 수신 알림이 뜹니다.</p>
              <p>• 휴대폰에서 [수락]을 누르면 Download/Bluetooth 폴더에 저장됩니다.</p>
            </div>
            <div className="space-y-1.5">
              <div className="font-bold text-orange-500">3. Wi-Fi (앱 무설치 · 같은 공유기)</div>
              <p>• Mac과 휴대폰을 동일한 Wi-Fi(공유기/AP)에 연결하세요. (VPN 켜짐 시 일시 해제)</p>
              <p>• QR 스캔 시 Chrome 설정 화면으로 이동되면 [삼성 인터넷]이나 Chrome 주소창에 http://... 주소를 직접 입력해 주세요.</p>
              <p>• Mac에서 &apos;로컬 네트워크 접근&apos; 팝업 허용 및 [시스템 설정 → 네트워크 → 방화벽 → 옵션]에서 Zestiva MTP 허용을 확인하세요.</p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom-Right Version Footer */}
      <div className="flex items-center justify-end px-1">
        <span
          className={`font-mono text-[11px] font-medium tabular-nums ${
            isDark ? 'text-slate-400' : 'text-slate-500'
          }`}
        >
          Ver 1.5.0
        </span>
      </div>
    </section>
  );
};
