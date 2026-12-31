import { DriveVolume, FileNode, FileSystemType, LogEntry, TransferSessionLog } from '../types/finder';

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

export const INITIAL_MAC_DRIVE: DriveVolume = {
  id: 'mac-internal',
  name: 'Macintosh HD',
  mountPath: '/Users/minjun',
  fileSystem: 'APFS',
  originOS: 'macOS',
  totalBytes: 1000 * GB,
  usedBytes: 412 * GB,
  interfaceType: 'Apple NVMe',
  bridgeMode: 'macOS APFS 네이티브',
  maxSpeedMBps: 2800,
  root: {
    id: 'mac-root',
    name: 'minjun',
    type: 'folder',
    sizeBytes: 0,
    modifiedAt: '2026-12-01 21:10',
    children: [
      {
        id: 'mac-ds-store',
        name: '.DS_Store',
        type: 'file',
        sizeBytes: 14 * 1024,
        modifiedAt: '2026-12-01 21:05',
        isHidden: true,
      },
      {
        id: 'mac-env',
        name: '.env.production',
        type: 'file',
        sizeBytes: 2 * 1024,
        modifiedAt: '2026-11-30 14:10',
        isHidden: true,
        checksum: 'SHA256:9f01aa22',
      },
      {
        id: 'mac-projects',
        name: 'Projects',
        type: 'folder',
        sizeBytes: 0,
        modifiedAt: '2026-12-01 20:42',
        children: [
          {
            id: 'mac-p1',
            name: 'OrangeMTP_Core_v2.4.zip',
            type: 'file',
            sizeBytes: 1.42 * GB,
            modifiedAt: '2026-12-01 20:42',
            extension: 'zip',
            checksum: 'SHA256:8f4e2a19',
          },
          {
            id: 'mac-p2',
            name: 'Brand_Film_4K_Master.mov',
            type: 'file',
            sizeBytes: 6.85 * GB,
            modifiedAt: '2026-12-01 18:15',
            extension: 'mov',
            checksum: 'SHA256:3c9b71d0',
          },
          {
            id: 'mac-p3',
            name: 'UI_Design_System_2026.fig',
            type: 'file',
            sizeBytes: 482 * MB,
            modifiedAt: '2026-11-30 16:30',
            extension: 'fig',
            checksum: 'SHA256:9a04e2c1',
          },
          {
            id: 'mac-p4',
            name: 'macOS_Release_Notes.md',
            type: 'file',
            sizeBytes: 4.2 * MB,
            modifiedAt: '2026-12-01 19:05',
            extension: 'md',
            checksum: 'SHA256:1b82ff04',
          },
          {
            id: 'mac-p-sub',
            name: 'Assets',
            type: 'folder',
            sizeBytes: 0,
            modifiedAt: '2026-11-29 14:20',
            children: [
              {
                id: 'mac-a1',
                name: 'Hero_Texture_8K.exr',
                type: 'file',
                sizeBytes: 910 * MB,
                modifiedAt: '2026-11-29 14:20',
                extension: 'exr',
                checksum: 'SHA256:4d19a77e',
              },
              {
                id: 'mac-a2',
                name: 'Audio_Stem_Mix.wav',
                type: 'file',
                sizeBytes: 340 * MB,
                modifiedAt: '2026-11-28 11:05',
                extension: 'wav',
                checksum: 'SHA256:7c22d901',
              },
            ],
          },
        ],
      },
      {
        id: 'mac-documents',
        name: 'Documents',
        type: 'folder',
        sizeBytes: 0,
        modifiedAt: '2026-11-28 09:50',
        children: [
          {
            id: 'mac-d1',
            name: 'Q4_Hardware_Spec_Sheet.pdf',
            type: 'file',
            sizeBytes: 38 * MB,
            modifiedAt: '2026-11-28 09:50',
            extension: 'pdf',
            checksum: 'SHA256:5e11c33a',
          },
          {
            id: 'mac-d2',
            name: 'Client_Backup_Archive.tar.gz',
            type: 'file',
            sizeBytes: 4.6 * GB,
            modifiedAt: '2026-11-27 17:40',
            extension: 'gz',
            checksum: 'SHA256:2f78b44c',
          },
        ],
      },
      {
        id: 'mac-movies',
        name: 'Movies',
        type: 'folder',
        sizeBytes: 0,
        modifiedAt: '2026-12-01 12:12',
        children: [
          {
            id: 'mac-m1',
            name: 'Raw_CinemaDNG_Reel04.mov',
            type: 'file',
            sizeBytes: 12.4 * GB,
            modifiedAt: '2026-12-01 12:12',
            extension: 'mov',
            checksum: 'SHA256:0e88aa19',
          },
          {
            id: 'mac-m2',
            name: 'Keynote_Demo_Cut.mp4',
            type: 'file',
            sizeBytes: 1.15 * GB,
            modifiedAt: '2026-11-25 15:00',
            extension: 'mp4',
            checksum: 'SHA256:6b31f20e',
          },
        ],
      },
      {
        id: 'mac-downloads',
        name: 'Downloads',
        type: 'folder',
        sizeBytes: 0,
        modifiedAt: '2026-12-01 21:00',
        children: [
          {
            id: 'mac-dl1',
            name: 'Win11_24H2_ARM64.iso',
            type: 'file',
            sizeBytes: 5.3 * GB,
            modifiedAt: '2026-12-01 21:00',
            extension: 'iso',
            checksum: 'SHA256:c129e881',
          },
          {
            id: 'mac-dl2',
            name: 'Driver_Package_v3.1.dmg',
            type: 'file',
            sizeBytes: 185 * MB,
            modifiedAt: '2026-11-26 10:15',
            extension: 'dmg',
            checksum: 'SHA256:a910bb44',
          },
        ],
      },
    ],
  },
};

export const EXTERNAL_DRIVE_PRESETS: DriveVolume[] = [
  {
    id: 'ext-win-ntfs',
    name: 'WinBackup_NTFS',
    mountPath: '/Volumes/WinBackup_NTFS',
    fileSystem: 'NTFS',
    originOS: 'Windows',
    totalBytes: 2000 * GB,
    usedBytes: 1158 * GB,
    interfaceType: 'USB-C 3.2 Gen 2',
    bridgeMode: 'NTFS 읽기/쓰기 커널 브릿지 활성',
    maxSpeedMBps: 460,
    root: {
      id: 'ext-ntfs-root',
      name: 'WinBackup_NTFS',
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: '2026-12-01 19:30',
      children: [
        {
          id: 'ext-ntfs-recycle',
          name: '$RECYCLE.BIN',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-12-01 10:00',
          isHidden: true,
          isSystemJunk: true,
          children: [
            {
              id: 'ext-ntfs-rec-file',
              name: '$I49A810.tmp',
              type: 'file',
              sizeBytes: 180 * MB,
              modifiedAt: '2026-11-28 09:00',
              isHidden: true,
              isSystemJunk: true,
            },
          ],
        },
        {
          id: 'ext-ntfs-svi',
          name: 'System Volume Information',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-12-01 08:00',
          isHidden: true,
          isSystemJunk: true,
          children: [],
        },
        {
          id: 'ext-ntfs-thumbs',
          name: 'Thumbs.db',
          type: 'file',
          sizeBytes: 2 * MB,
          modifiedAt: '2026-12-01 19:20',
          isHidden: true,
          isSystemJunk: true,
        },
        {
          id: 'ext-ntfs-secret-file',
          name: 'Win_Hidden_Contract_2026.pdf',
          type: 'file',
          sizeBytes: 64 * MB,
          modifiedAt: '2026-12-01 17:45',
          extension: 'pdf',
          isHidden: true,
          checksum: 'SHA256:aa19ff30',
        },
        {
          id: 'ext-ntfs-projects',
          name: 'Projects',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-12-01 19:30',
          children: [
            {
              id: 'ext-p1',
              name: 'OrangeMTP_Core_v2.3.zip',
              type: 'file',
              sizeBytes: 1.28 * GB,
              modifiedAt: '2026-11-24 14:20',
              extension: 'zip',
              checksum: 'SHA256:7d11e02a',
            },
            {
              id: 'ext-p2',
              name: 'UI_Design_System_2026.fig',
              type: 'file',
              sizeBytes: 482 * MB,
              modifiedAt: '2026-11-30 16:30',
              extension: 'fig',
              checksum: 'SHA256:9a04e2c1',
            },
            {
              id: 'ext-p3',
              name: 'Windows_Build_Pipeline.ps1',
              type: 'file',
              sizeBytes: 12 * MB,
              modifiedAt: '2026-12-01 19:30',
              extension: 'ps1',
              checksum: 'SHA256:4f29bc18',
            },
          ],
        },
        {
          id: 'ext-ntfs-win',
          name: 'Windows_Workstation',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-11-29 22:10',
          children: [
            {
              id: 'ext-w1',
              name: 'Unreal_Project_Pack.pak',
              type: 'file',
              sizeBytes: 8.4 * GB,
              modifiedAt: '2026-11-29 22:10',
              extension: 'pak',
              checksum: 'SHA256:1a99cc73',
            },
            {
              id: 'ext-w2',
              name: 'Premiere_Export_Final.mp4',
              type: 'file',
              sizeBytes: 2.35 * GB,
              modifiedAt: '2026-11-28 18:05',
              extension: 'mp4',
              checksum: 'SHA256:5d00a81f',
            },
            {
              id: 'ext-w3',
              name: 'Contract_Scan_2026.pdf',
              type: 'file',
              sizeBytes: 45 * MB,
              modifiedAt: '2026-11-20 11:30',
              extension: 'pdf',
              checksum: 'SHA256:8c33d120',
            },
          ],
        },
        {
          id: 'ext-ntfs-media',
          name: 'Camera_Archive',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-11-18 16:40',
          children: [
            {
              id: 'ext-c1',
              name: 'Studio_Shoot_A7S3.mp4',
              type: 'file',
              sizeBytes: 3.7 * GB,
              modifiedAt: '2026-11-18 16:40',
              extension: 'mp4',
              checksum: 'SHA256:2b44e911',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'ext-mac-apfs',
    name: 'Studio_SSD_APFS',
    mountPath: '/Volumes/Studio_SSD_APFS',
    fileSystem: 'APFS',
    originOS: 'macOS',
    totalBytes: 1000 * GB,
    usedBytes: 540 * GB,
    interfaceType: 'Thunderbolt 4',
    bridgeMode: 'APFS 고속 네이티브 전송',
    maxSpeedMBps: 980,
    root: {
      id: 'ext-apfs-root',
      name: 'Studio_SSD_APFS',
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: '2026-12-01 15:10',
      children: [
        {
          id: 'ext-apfs-projects',
          name: 'Projects',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-12-01 15:10',
          children: [
            {
              id: 'ext-ap1',
              name: 'FinalCut_Library.fcpbundle',
              type: 'file',
              sizeBytes: 14.2 * GB,
              modifiedAt: '2026-12-01 15:10',
              extension: 'fcpbundle',
              checksum: 'SHA256:9e22bc01',
            },
            {
              id: 'ext-ap2',
              name: 'Xcode_Build_Artifacts.tar',
              type: 'file',
              sizeBytes: 2.8 * GB,
              modifiedAt: '2026-11-30 19:20',
              extension: 'tar',
              checksum: 'SHA256:3a44dd82',
            },
          ],
        },
        {
          id: 'ext-apfs-tm',
          name: 'TimeMachine_Snapshots',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-11-29 04:00',
          children: [
            {
              id: 'ext-ap3',
              name: '2026-11-29_System_Image.sparsebundle',
              type: 'file',
              sizeBytes: 38.5 * GB,
              modifiedAt: '2026-11-29 04:00',
              extension: 'sparsebundle',
              checksum: 'SHA256:7f10ee94',
            },
          ],
        },
      ],
    },
  },
  {
    id: 'ext-field-exfat',
    name: 'Field_Drive_exFAT',
    mountPath: '/Volumes/Field_Drive_exFAT',
    fileSystem: 'exFAT',
    originOS: 'Universal',
    totalBytes: 512 * GB,
    usedBytes: 214 * GB,
    interfaceType: 'USB-C 3.2 Gen 2',
    bridgeMode: 'Mac/Windows 공용 exFAT · 메타데이터 자동 정리',
    maxSpeedMBps: 420,
    root: {
      id: 'ext-exfat-root',
      name: 'Field_Drive_exFAT',
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: '2026-11-30 11:22',
      children: [
        {
          id: 'ext-ex1',
          name: 'Drone_4K_Jeju_01.mov',
          type: 'file',
          sizeBytes: 4.1 * GB,
          modifiedAt: '2026-11-30 11:22',
          extension: 'mov',
          checksum: 'SHA256:6c12aa77',
        },
        {
          id: 'ext-ex2',
          name: 'Field_Notes_Sync.xlsx',
          type: 'file',
          sizeBytes: 18 * MB,
          modifiedAt: '2026-11-29 17:45',
          extension: 'xlsx',
          checksum: 'SHA256:0d98fe12',
        },
      ],
    },
  },
  {
    id: 'ext-win-bitlocker',
    name: 'SecureWork_BitLocker',
    mountPath: '/Volumes/SecureWork_BitLocker',
    fileSystem: 'NTFS',
    originOS: 'Windows',
    totalBytes: 1000 * GB,
    usedBytes: 428 * GB,
    interfaceType: 'USB-C 3.2 Gen 2',
    bridgeMode: 'BitLocker To Go · dislocker + NTFS 쓰기 브릿지',
    maxSpeedMBps: 380,
    isEncrypted: true,
    isLocked: true,
    root: {
      id: 'ext-bl-root',
      name: 'SecureWork_BitLocker',
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: '2026-12-10 14:20',
      children: [
        {
          id: 'ext-bl-vault',
          name: 'Confidential_Assets',
          type: 'folder',
          sizeBytes: 0,
          modifiedAt: '2026-12-10 14:20',
          children: [
            {
              id: 'ext-bl-f1',
              name: 'Q1_Product_Roadmap_2027.key',
              type: 'file',
              sizeBytes: 1.85 * GB,
              modifiedAt: '2026-12-10 14:20',
              extension: 'key',
              checksum: 'SHA256:bl99e102',
            },
            {
              id: 'ext-bl-f2',
              name: 'Client_Source_Encrypted.tar.gz',
              type: 'file',
              sizeBytes: 3.4 * GB,
              modifiedAt: '2026-12-08 11:15',
              extension: 'gz',
              checksum: 'SHA256:bl44a820',
            },
          ],
        },
        {
          id: 'ext-bl-f3',
          name: 'Recovery_Notice.txt',
          type: 'file',
          sizeBytes: 128 * 1024,
          modifiedAt: '2026-12-01 09:30',
          extension: 'txt',
          checksum: 'SHA256:bl001122',
        },
      ],
    },
  },
  {
    id: 'ext-legacy-fat32',
    name: 'LEGACY_USB_FAT32',
    mountPath: '/Volumes/LEGACY_USB_FAT32',
    fileSystem: 'FAT32',
    originOS: 'Windows',
    totalBytes: 64 * GB,
    usedBytes: 21 * GB,
    interfaceType: 'USB 3.0',
    bridgeMode: 'FAT32 호환 모드 (단일 파일 최대 4GB 제한)',
    maxSpeedMBps: 110,
    root: {
      id: 'ext-fat32-root',
      name: 'LEGACY_USB_FAT32',
      type: 'folder',
      sizeBytes: 0,
      modifiedAt: '2026-11-15 09:10',
      children: [
        {
          id: 'ext-f1',
          name: 'Firmware_Update_2026.bin',
          type: 'file',
          sizeBytes: 240 * MB,
          modifiedAt: '2026-11-15 09:10',
          extension: 'bin',
          checksum: 'SHA256:1f33be08',
        },
      ],
    },
  },
];

export const INITIAL_LOG_ENTRIES: LogEntry[] = [
  {
    id: 'log-101',
    timestamp: '2026-12-01 19:32:14',
    fileName: 'UI_Design_System_2026.fig',
    direction: 'mac-to-ext',
    sourceFS: 'APFS',
    targetFS: 'NTFS',
    sizeBytes: 482 * MB,
    durationSec: 1.4,
    avgSpeedMBps: 344.2,
    status: 'completed',
    message: 'NTFS 쓰기 브릿지를 통해 무결성 검증(SHA256) 후 복사 완료',
    checksum: 'SHA256:9a04e2c1',
  },
  {
    id: 'log-102',
    timestamp: '2026-12-01 18:10:05',
    fileName: 'Unreal_Project_Pack.pak',
    direction: 'ext-to-mac',
    sourceFS: 'NTFS',
    targetFS: 'APFS',
    sizeBytes: 8.4 * GB,
    durationSec: 21.8,
    avgSpeedMBps: 394.5,
    status: 'completed',
    message: 'Windows NTFS 볼륨에서 Macintosh HD로 고속 읽기 완료',
    checksum: 'SHA256:1a99cc73',
  },
  {
    id: 'log-103',
    timestamp: '2026-11-30 22:45:19',
    fileName: 'Raw_CinemaDNG_Reel04.mov',
    direction: 'mac-to-ext',
    sourceFS: 'APFS',
    targetFS: 'FAT32',
    sizeBytes: 12.4 * GB,
    durationSec: 0.2,
    avgSpeedMBps: 0,
    status: 'error',
    message: '대상 파일 시스템(FAT32)의 단일 파일 4GB 상한을 초과하여 전송이 중단되었습니다.',
  },
];

export const INITIAL_TRANSFER_SESSIONS: TransferSessionLog[] = [
  {
    id: 'session-latest',
    startedAt: '2026-12-01 19:30:00',
    completedAt: '2026-12-01 19:32:14',
    title: 'UI_Design_System_2026.fig 외 1건',
    direction: 'mac-to-ext',
    sourceFS: 'APFS',
    targetFS: 'NTFS',
    totalFiles: 2,
    totalBytes: 482 * MB + 1.42 * GB,
    entries: [
      INITIAL_LOG_ENTRIES[0],
      {
        id: 'log-100',
        timestamp: '2026-12-01 19:30:40',
        fileName: 'OrangeMTP_Core_v2.4.zip',
        direction: 'mac-to-ext',
        sourceFS: 'APFS',
        targetFS: 'NTFS',
        sizeBytes: 1.42 * GB,
        durationSec: 3.9,
        avgSpeedMBps: 372.8,
        status: 'completed',
        message: 'NTFS 쓰기 브릿지를 통해 무결성 검증(SHA256) 후 복사 완료',
        checksum: 'SHA256:8f4e2a19',
      },
    ],
  },
  {
    id: 'session-prev-1',
    startedAt: '2026-12-01 18:09:40',
    completedAt: '2026-12-01 18:10:05',
    title: 'Unreal_Project_Pack.pak',
    direction: 'ext-to-mac',
    sourceFS: 'NTFS',
    targetFS: 'APFS',
    totalFiles: 1,
    totalBytes: 8.4 * GB,
    entries: [INITIAL_LOG_ENTRIES[1]],
  },
];

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = bytes / Math.pow(k, i);
  return `${val.toFixed(i >= 3 ? dm : i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export function formatETA(seconds: number): string {
  if (!isFinite(seconds) || seconds <= 0) return '계산 중...';
  if (seconds < 60) return `약 ${Math.ceil(seconds)}초`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  if (mins < 60) return `약 ${mins}분 ${secs}초`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `약 ${hours}시간 ${remMins}분`;
}

export function sanitizeWindowsFilename(name: string): { sanitized: string; changed: boolean } {
  const cleaned = name.replace(/[<>:"/\\|?*]/g, '_');
  return { sanitized: cleaned, changed: cleaned !== name };
}

export function isWindowsFileSystem(fs: FileSystemType): boolean {
  return fs === 'NTFS' || fs === 'exFAT' || fs === 'FAT32';
}

const WINDOWS_SYSTEM_JUNK = new Set([
  '$recycle.bin',
  'system volume information',
  'thumbs.db',
  'desktop.ini',
  '$windows.~bt',
  'recycler',
  'recovery',
]);

export function isWindowsSystemJunkName(name: string): boolean {
  return WINDOWS_SYSTEM_JUNK.has(name.toLowerCase());
}

export function isHiddenNode(node: FileNode): boolean {
  return Boolean(node.isHidden || node.name.startsWith('.'));
}

export function getFolderByPath(root: FileNode, pathIds: string[]): FileNode {
  let current = root;
  for (const id of pathIds) {
    const found = current.children?.find((c) => c.id === id && c.type === 'folder');
    if (found) {
      current = found;
    } else {
      break;
    }
  }
  return current;
}

export function getBreadcrumbNodes(root: FileNode, pathIds: string[]): FileNode[] {
  const nodes: FileNode[] = [root];
  let current = root;
  for (const id of pathIds) {
    const found = current.children?.find((c) => c.id === id && c.type === 'folder');
    if (found) {
      nodes.push(found);
      current = found;
    } else {
      break;
    }
  }
  return nodes;
}

export function getTotalFolderSize(node: FileNode): number {
  if (node.type === 'file') return node.sizeBytes;
  if (!node.children) return 0;
  return node.children.reduce((acc, child) => acc + getTotalFolderSize(child), 0);
}

export function cloneFileNodeWithNewIds(node: FileNode, prefix: string): FileNode {
  const newId = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    ...node,
    id: newId,
    modifiedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    children: node.children
      ? node.children.map((child) => cloneFileNodeWithNewIds(child, prefix))
      : undefined,
  };
}
