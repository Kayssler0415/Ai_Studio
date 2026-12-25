export type StorageSide = 'mac' | 'phone';

export interface FileEntry {
  id: string;
  name: string;
  path: string;
  parentPath: string;
  isDirectory: boolean;
  byteSize: number;
  modifiedAt: string;
  side: StorageSide;
  realFile?: File;
}

export type TransferStatus =
  | 'queued'
  | 'transferring'
  | 'completed';

export interface TransferTask {
  id: string;
  fileName: string;
  sourceSide: StorageSide;
  targetSide: StorageSide;
  sourcePath: string;
  destinationPath: string;
  totalBytes: number;
  transferredBytes: number;
  speedMBps: number;
  status: TransferStatus;
}
