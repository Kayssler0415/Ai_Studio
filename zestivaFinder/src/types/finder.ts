export type FileSystemType = 'APFS' | 'HFS+' | 'NTFS' | 'exFAT' | 'FAT32' | 'LOCAL_FS';

export type OriginOS = 'macOS' | 'Windows' | 'Universal';

export interface FileNode {
  id: string;
  name: string;
  type: 'folder' | 'file';
  sizeBytes: number;
  modifiedAt: string;
  extension?: string;
  children?: FileNode[];
  /** Optional real File handle when mounted via File System Access API */
  isRealHandle?: boolean;
  checksum?: string;
  isHidden?: boolean;
  isSystemJunk?: boolean;
}

export interface DriveVolume {
  id: string;
  name: string;
  mountPath: string;
  fileSystem: FileSystemType;
  originOS: OriginOS;
  totalBytes: number;
  usedBytes: number;
  interfaceType: 'Apple NVMe' | 'USB-C 3.2 Gen 2' | 'Thunderbolt 4' | 'USB 3.0' | 'Local Directory';
  bridgeMode: string;
  maxSpeedMBps: number;
  isEncrypted?: boolean;
  isLocked?: boolean;
  root: FileNode;
}

export type TransferDirection = 'mac-to-ext' | 'ext-to-mac';

export type TransferStatus =
  | 'queued'
  | 'transferring'
  | 'paused'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface TransferJob {
  id: string;
  sessionId?: string;
  fileName: string;
  sourcePath: string;
  targetPath: string;
  direction: TransferDirection;
  sourceFS: FileSystemType;
  targetFS: FileSystemType;
  totalBytes: number;
  transferredBytes: number;
  status: TransferStatus;
  speedMBps: number;
  startedAt: number;
  completedAt?: number;
  errorMessage?: string;
  errorCode?: 'FAT32_SIZE_LIMIT' | 'IO_BUFFER_TIMEOUT' | 'INVALID_CHAR_SANITIZED' | 'DRIVE_DISCONNECTED';
  checksumVerified?: boolean;
}

export interface TransferSpeedPoint {
  timestamp: number;
  label: string;
  speedMBps: number;
}

export type SyncState = 'idle' | 'syncing' | 'paused' | 'completed' | 'error';

export type SyncMode = 'bidirectional' | 'mac-to-ext' | 'ext-to-mac';

export interface SyncDiffItem {
  id: string;
  relativePath: string;
  fileName: string;
  sizeBytes: number;
  action: 'copy-to-ext' | 'copy-to-mac' | 'conflict-newer-mac' | 'conflict-newer-ext' | 'sanitize-name';
  reason: string;
  node: FileNode;
  selected: boolean;
}

export interface LogEntry {
  id: string;
  timestamp: string;
  fileName: string;
  direction: TransferDirection;
  sourceFS: FileSystemType;
  targetFS: FileSystemType;
  sizeBytes: number;
  durationSec: number;
  avgSpeedMBps: number;
  status: 'completed' | 'error' | 'cancelled';
  message: string;
  checksum?: string;
}

export interface TransferSessionLog {
  id: string;
  startedAt: string;
  completedAt?: string;
  title: string;
  direction: TransferDirection;
  sourceFS: FileSystemType;
  targetFS: FileSystemType;
  totalFiles: number;
  totalBytes: number;
  entries: LogEntry[];
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  variant: 'success' | 'warning' | 'error' | 'info';
  timestamp: string;
}

export type AppView = 'explorer' | 'monitor' | 'logs';
