import React, { useMemo, useState } from 'react';
import {
  X,
  ArrowLeftRight,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Check,
  AlertCircle,
  FolderSync,
} from 'lucide-react';
import { DriveVolume, FileNode, SyncDiffItem, SyncMode } from '../types/finder';
import {
  formatBytes,
  getBreadcrumbNodes,
  getFolderByPath,
  isHiddenNode,
  isWindowsFileSystem,
  isWindowsSystemJunkName,
  sanitizeWindowsFilename,
} from '../data/mockDrives';

interface SyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  macDrive: DriveVolume;
  extDrive: DriveVolume;
  macPathIds: string[];
  extPathIds: string[];
  onExecuteSync: (items: SyncDiffItem[], excludeMacJunk: boolean) => void;
}

function flattenFiles(
  node: FileNode,
  prefix = '',
  excludeSystemJunk = true
): Array<{ relativePath: string; node: FileNode }> {
  const result: Array<{ relativePath: string; node: FileNode }> = [];
  if (!node.children) return result;
  for (const child of node.children) {
    if (excludeSystemJunk && (child.isSystemJunk || isWindowsSystemJunkName(child.name))) {
      continue;
    }
    const rel = prefix ? `${prefix}/${child.name}` : child.name;
    if (child.type === 'file') {
      result.push({ relativePath: rel, node: child });
    } else {
      result.push(...flattenFiles(child, rel, excludeSystemJunk));
    }
  }
  return result;
}

export const SyncModal: React.FC<SyncModalProps> = ({
  isOpen,
  onClose,
  macDrive,
  extDrive,
  macPathIds,
  extPathIds,
  onExecuteSync,
}) => {
  const [syncMode, setSyncMode] = useState<SyncMode>('bidirectional');
  const [excludeMacJunk, setExcludeMacJunk] = useState(true);
  const [excludeHiddenFiles, setExcludeHiddenFiles] = useState(true);
  const [deselectedIds, setDeselectedIds] = useState<string[]>([]);

  const macTargetFolder = useMemo(
    () => getFolderByPath(macDrive.root, macPathIds),
    [macDrive.root, macPathIds]
  );
  const extTargetFolder = useMemo(
    () => getFolderByPath(extDrive.root, extPathIds),
    [extDrive.root, extPathIds]
  );

  const macBreadcrumbs = useMemo(
    () => getBreadcrumbNodes(macDrive.root, macPathIds),
    [macDrive.root, macPathIds]
  );
  const extBreadcrumbs = useMemo(
    () => getBreadcrumbNodes(extDrive.root, extPathIds),
    [extDrive.root, extPathIds]
  );

  const macLeafName =
    macBreadcrumbs.length <= 1
      ? macDrive.name
      : macBreadcrumbs[macBreadcrumbs.length - 1].name;
  const macParentPath =
    macBreadcrumbs.length <= 1
      ? `${macDrive.mountPath} (루트 전체)`
      : `${macDrive.mountPath}/${macBreadcrumbs
          .slice(1, -1)
          .map((n) => n.name)
          .join('/')}`.replace(/\/$/, '');

  const extLeafName =
    extBreadcrumbs.length <= 1
      ? extDrive.name
      : extBreadcrumbs[extBreadcrumbs.length - 1].name;
  const extParentPath =
    extBreadcrumbs.length <= 1
      ? `${extDrive.fileSystem} · 드라이브 루트 전체`
      : `${extDrive.name} (${extDrive.fileSystem}) / ${extBreadcrumbs
          .slice(1, -1)
          .map((n) => n.name)
          .join('/')}`.replace(/\/ $/, '');

  const computedDiffs = useMemo<SyncDiffItem[]>(() => {
    const macFiles = flattenFiles(macTargetFolder, '', excludeMacJunk);
    const extFiles = flattenFiles(extTargetFolder, '', excludeMacJunk);

    const macMap = new Map(macFiles.map((f) => [f.relativePath, f.node]));
    const extMap = new Map(extFiles.map((f) => [f.relativePath, f.node]));

    const diffs: SyncDiffItem[] = [];
    const targetIsWin = isWindowsFileSystem(extDrive.fileSystem);

    // Check files in current Mac folder
    for (const { relativePath, node } of macFiles) {
      if (excludeMacJunk && (node.name === '.DS_Store' || node.name.startsWith('._'))) {
        continue;
      }
      if (excludeHiddenFiles && isHiddenNode(node)) {
        continue;
      }
      const extMatch = extMap.get(relativePath);
      if (!extMatch && (syncMode === 'bidirectional' || syncMode === 'mac-to-ext')) {
        const sanitized = targetIsWin ? sanitizeWindowsFilename(node.name).changed : false;
        diffs.push({
          id: `diff-m2e-${node.id}`,
          relativePath,
          fileName: node.name,
          sizeBytes: node.sizeBytes,
          action: sanitized ? 'sanitize-name' : 'copy-to-ext',
          reason: sanitized
            ? `${extDrive.fileSystem} 호환을 위해 파일명 특수문자 자동 치환 후 복사`
            : `대상 폴더에 없는 신규 파일 (${extDrive.fileSystem} 쓰기 브릿지)`,
          node,
          selected: !deselectedIds.includes(`diff-m2e-${node.id}`),
        });
      } else if (
        extMatch &&
        extMatch.checksum !== node.checksum &&
        (syncMode === 'bidirectional' || syncMode === 'mac-to-ext')
      ) {
        if (node.modifiedAt >= extMatch.modifiedAt) {
          diffs.push({
            id: `diff-upd-m2e-${node.id}`,
            relativePath,
            fileName: node.name,
            sizeBytes: node.sizeBytes,
            action: 'conflict-newer-mac',
            reason: `Mac 폴더 버전이 더 최신 (${node.modifiedAt} > ${extMatch.modifiedAt})`,
            node,
            selected: !deselectedIds.includes(`diff-upd-m2e-${node.id}`),
          });
        }
      }
    }

    // Check files in current External folder
    for (const { relativePath, node } of extFiles) {
      if (excludeMacJunk && (node.name === '.DS_Store' || node.name.startsWith('._'))) {
        continue;
      }
      if (excludeHiddenFiles && isHiddenNode(node)) {
        continue;
      }
      const macMatch = macMap.get(relativePath);
      if (!macMatch && (syncMode === 'bidirectional' || syncMode === 'ext-to-mac')) {
        diffs.push({
          id: `diff-e2m-${node.id}`,
          relativePath,
          fileName: node.name,
          sizeBytes: node.sizeBytes,
          action: 'copy-to-mac',
          reason: `Mac 폴더에 없는 신규 파일 (${extDrive.fileSystem} → APFS 가져오기)`,
          node,
          selected: !deselectedIds.includes(`diff-e2m-${node.id}`),
        });
      } else if (
        macMatch &&
        macMatch.checksum !== node.checksum &&
        (syncMode === 'bidirectional' || syncMode === 'ext-to-mac')
      ) {
        if (node.modifiedAt > macMatch.modifiedAt) {
          diffs.push({
            id: `diff-upd-e2m-${node.id}`,
            relativePath,
            fileName: node.name,
            sizeBytes: node.sizeBytes,
            action: 'conflict-newer-ext',
            reason: `외장 하드 폴더 버전이 더 최신 (${node.modifiedAt} > ${macMatch.modifiedAt})`,
            node,
            selected: !deselectedIds.includes(`diff-upd-e2m-${node.id}`),
          });
        }
      }
    }

    return diffs;
  }, [
    macTargetFolder,
    extTargetFolder,
    extDrive.fileSystem,
    syncMode,
    excludeMacJunk,
    excludeHiddenFiles,
    deselectedIds,
  ]);

  if (!isOpen) return null;

  const selectedItems = computedDiffs.filter((d) => d.selected);
  const totalSyncBytes = selectedItems.reduce((acc, d) => acc + d.sizeBytes, 0);

  const toggleItem = (id: string) => {
    setDeselectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <FolderSync className="w-4 h-4 text-orange-600 shrink-0" />
            <h2 id="sync-modal-title" className="text-base font-semibold text-slate-900">
              폴더 스마트 동기화
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Full-Width Folder Comparison Strip (Left Edge to Right Edge, Centered Arrow) */}
        <div className="px-6 py-3.5 bg-white border-b border-slate-200 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <div className="min-w-0 text-left">
            <div
              className="text-[11px] text-slate-400 font-mono-tabular truncate"
              title={macParentPath}
            >
              {macParentPath}
            </div>
            <div
              className="text-sm font-bold text-slate-900 truncate mt-0.5"
              title={macLeafName}
            >
              {macLeafName}
            </div>
          </div>

          <div className="w-8 h-8 rounded-full bg-orange-50 border border-orange-200 flex items-center justify-center shrink-0">
            <ArrowLeftRight className="w-4 h-4 text-orange-600" />
          </div>

          <div className="min-w-0 text-right">
            <div
              className="text-[11px] text-slate-400 font-mono-tabular truncate"
              title={extParentPath}
            >
              {extParentPath}
            </div>
            <div
              className="text-sm font-bold text-orange-700 truncate mt-0.5"
              title={extLeafName}
            >
              {extLeafName}
            </div>
          </div>
        </div>

        {/* Sync Mode Selector */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setSyncMode('bidirectional')}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                syncMode === 'bidirectional'
                  ? 'bg-white border-orange-500 ring-1 ring-orange-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ArrowLeftRight className="w-4 h-4 text-orange-600" />
                <span>양방향 최신 병합</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                선택된 두 폴더의 신규·최신 파일을 서로 반영
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSyncMode('mac-to-ext')}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                syncMode === 'mac-to-ext'
                  ? 'bg-white border-orange-500 ring-1 ring-orange-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ArrowRight className="w-4 h-4 text-orange-600" />
                <span>Mac 폴더 → 외장 폴더</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                현재 Mac 폴더의 변경 사항만 외장 폴더로 복사
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSyncMode('ext-to-mac')}
              className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                syncMode === 'ext-to-mac'
                  ? 'bg-white border-orange-500 ring-1 ring-orange-500'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ArrowLeft className="w-4 h-4 text-slate-700" />
                <span>외장 폴더 → Mac 폴더</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                현재 외장 폴더의 파일을 Mac 폴더로 가져오기
              </p>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeMacJunk}
                  onChange={(e) => setExcludeMacJunk(e.target.checked)}
                  className="accent-orange-600 rounded"
                />
                <span>시스템/메타파일 (.DS_Store, $RECYCLE.BIN, Thumbs.db) 제외</span>
              </label>
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeHiddenFiles}
                  onChange={(e) => setExcludeHiddenFiles(e.target.checked)}
                  className="accent-orange-600 rounded"
                />
                <span>일반 숨김 파일 제외</span>
              </label>
            </div>

            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              SHA-256 체크섬 무결성 검증 활성
            </span>
          </div>
        </div>

        {/* Diff List */}
        <div className="flex-1 overflow-auto divide-y divide-slate-100">
          {computedDiffs.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <p className="text-sm font-medium text-slate-800">
                선택한 두 폴더의 데이터가 이미 완전히 동기화되어 있습니다
              </p>
              <p className="text-xs text-slate-500 mt-1">
                드라이브 루트나 다른 하위 폴더로 이동해 다시 스마트 동기화를 실행해 보세요.
              </p>
            </div>
          ) : (
            computedDiffs.map((item) => {
              const isToExt =
                item.action === 'copy-to-ext' ||
                item.action === 'conflict-newer-mac' ||
                item.action === 'sanitize-name';
              return (
                <div
                  key={item.id}
                  onClick={() => toggleItem(item.id)}
                  className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        item.selected
                          ? 'bg-orange-600 border-orange-600 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {item.selected && <Check className="w-3 h-3" />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {item.relativePath}
                        </span>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            isToExt ? 'text-orange-700' : 'text-slate-700'
                          }`}
                        >
                          {isToExt ? '→ 외장 폴더' : '← Mac 폴더'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {item.reason}
                      </p>
                    </div>
                  </div>

                  <span className="text-xs font-mono-tabular text-slate-700 shrink-0">
                    {formatBytes(item.sizeBytes)}
                  </span>
                </div>
              );
            })
          )}
        </div>

        {/* FAT32 Warning if applicable */}
        {extDrive.fileSystem === 'FAT32' &&
          selectedItems.some((i) => i.sizeBytes > 4 * 1024 * 1024 * 1024) && (
            <div className="px-6 py-2.5 bg-amber-50 border-t border-amber-200 flex items-center gap-2 text-xs text-amber-800">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                선택된 항목 중 4GB를 초과하는 대용량 파일이 포함되어 있어 FAT32 드라이브 전송 시 오류가 발생할 수 있습니다.
              </span>
            </div>
          )}

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-600 font-mono-tabular">
            선택됨: <strong className="text-slate-900">{selectedItems.length}</strong>개 파일 · 총{' '}
            <strong className="text-slate-900">{formatBytes(totalSyncBytes)}</strong>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              취소
            </button>
            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => {
                onExecuteSync(selectedItems, excludeMacJunk);
                onClose();
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 disabled:text-slate-400 rounded-lg cursor-pointer disabled:cursor-not-allowed"
            >
              동기화 시작 ({selectedItems.length}개)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
