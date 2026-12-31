import { DriveVolume, FileNode, TransferSessionLog } from '../types/finder';
import { formatBytes } from '../data/mockDrives';

export async function requestPushNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  if (Notification.permission !== 'denied') {
    return await Notification.requestPermission();
  }
  return Notification.permission;
}

export function sendBrowserPushNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        tag: 'zestiva-finder-transfer',
      });
    } catch {
      // Ignore environments where Notification constructor is restricted
    }
  }
}

export function downloadTransferLogFile(sessions: TransferSessionLog[]) {
  const header = [
    '====================================================================',
    'Zestiva Finder Transfer Log (Ver 1.6.0(26.12.30))',
    `Generated: ${new Date().toISOString()}`,
    `Sessions Included: ${sessions.length} (Max 5 recent runs)`,
    '====================================================================',
    '',
  ].join('\n');

  const blocks = sessions.map((session) => {
    const completed = session.entries.filter((e) => e.status === 'completed').length;
    const errors = session.entries.filter((e) => e.status === 'error').length;
    const sessionHeader = `--- [실행: ${session.startedAt}] ${session.title} | 완료 ${completed}건 · 오류 ${errors}건 ---`;
    const lines = session.entries.map((entry) => {
      const dirLabel = entry.direction === 'mac-to-ext' ? 'MAC -> EXT' : 'EXT -> MAC';
      const statusLabel = entry.status.toUpperCase();
      return `[${entry.timestamp}] [${statusLabel}] [${dirLabel} | ${entry.sourceFS} -> ${entry.targetFS}] ${entry.fileName} (${formatBytes(entry.sizeBytes)}) | Speed: ${entry.avgSpeedMBps.toFixed(1)} MB/s | Duration: ${entry.durationSec.toFixed(1)}s | ${entry.message}${entry.checksum ? ` | ${entry.checksum}` : ''}`;
    });
    return [sessionHeader, ...lines, ''].join('\n');
  });

  const content = header + blocks.join('\n');
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  a.href = url;
  a.download = `zestiva_finder_transfer_${dateStr}.log`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadMacInstallerPackageManifest() {
  const scriptContent = `#!/bin/bash
# OrangeFinder macOS Universal Installer Script (Apple Silicon & Intel)
# Version: 2.4.1 | Requires macOS 13.0 Ventura or later
# Cross-Platform Kernel-less FUSE-T NTFS/exFAT/APFS Bridge

echo "========================================="
echo "  OrangeFinder v2.4.1 macOS Installer"
echo "========================================="
echo "Checking system architecture..."
ARCH=$(uname -m)
echo "Detected architecture: $ARCH"
echo "Preparing cross-platform NTFS/exFAT write bridge..."
echo "Ready to install OrangeFinder.app into /Applications"
`;
  const blob = new Blob([scriptContent], { type: 'text/x-shellscript;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Install_OrangeFinder_macOS.command';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Uses the modern Browser File System Access API when supported
 * so users can mount a real local Mac/External directory into OrangeFinder.
 */
export async function mountRealLocalFolder(): Promise<DriveVolume | null> {
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
  };
  if (!win.showDirectoryPicker) {
    return null;
  }

  const dirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });

  async function readDir(handle: FileSystemDirectoryHandle, depth = 0): Promise<FileNode[]> {
    const items: FileNode[] = [];
    for await (const entry of handle.values()) {
      if (entry.kind === 'directory') {
        const children = depth < 2 ? await readDir(entry as FileSystemDirectoryHandle, depth + 1) : [];
        items.push({
          id: `real-dir-${entry.name}-${Math.random().toString(36).slice(2, 7)}`,
          name: entry.name,
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          children,
          isRealHandle: true,
        });
      } else if (entry.kind === 'file') {
        const file = await (entry as FileSystemFileHandle).getFile();
        const ext = file.name.includes('.') ? file.name.split('.').pop()?.toLowerCase() : undefined;
        items.push({
          id: `real-file-${file.name}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          type: 'file',
          sizeBytes: file.size,
          modifiedAt: new Date(file.lastModified).toISOString().slice(0, 16).replace('T', ' '),
          extension: ext,
          isRealHandle: true,
        });
      }
    }
    return items.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  const children = await readDir(dirHandle, 0);
  const usedBytes = children.reduce((acc, c) => acc + c.sizeBytes, 0);

  return {
    id: `local-${Date.now()}`,
    name: dirHandle.name,
    mountPath: `/Volumes/${dirHandle.name}`,
    fileSystem: 'LOCAL_FS',
    originOS: 'Universal',
    totalBytes: Math.max(usedBytes * 4, 256 * 1024 * 1024 * 1024),
    usedBytes,
    interfaceType: 'Local Directory',
    bridgeMode: '로컬 폴더 직접 마운트 (실시간 읽기)',
    maxSpeedMBps: 650,
    root: {
      id: 'local-root',
      name: dirHandle.name,
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      children,
      isRealHandle: true,
    },
  };
}
