import type { FileEntry } from '../types/transfer';

export const INITIAL_MAC_FILES: FileEntry[] = [
  {
    id: 'mac:/Mac/Desktop/QA_Builds',
    name: 'QA_Builds',
    path: '/Mac/Desktop/QA_Builds',
    parentPath: '/Mac/Desktop',
    isDirectory: true,
    byteSize: 0,
    modifiedAt: '2026-11-26 20:15',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/Test_Media',
    name: 'Test_Media',
    path: '/Mac/Desktop/Test_Media',
    parentPath: '/Mac/Desktop',
    isDirectory: true,
    byteSize: 0,
    modifiedAt: '2026-11-26 19:40',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/TestApp_v2.4.1.apk',
    name: 'TestApp_v2.4.1.apk',
    path: '/Mac/Desktop/TestApp_v2.4.1.apk',
    parentPath: '/Mac/Desktop',
    isDirectory: false,
    byteSize: 84_210_400,
    modifiedAt: '2026-11-26 21:12',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/Test_Spec.pdf',
    name: 'Test_Spec.pdf',
    path: '/Mac/Desktop/Test_Spec.pdf',
    parentPath: '/Mac/Desktop',
    isDirectory: false,
    byteSize: 4_820_190,
    modifiedAt: '2026-11-26 18:05',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/QA_Checklist.csv',
    name: 'QA_Checklist.csv',
    path: '/Mac/Desktop/QA_Checklist.csv',
    parentPath: '/Mac/Desktop',
    isDirectory: false,
    byteSize: 312_400,
    modifiedAt: '2026-11-26 17:30',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/QA_Builds/release-arm64-signed.apk',
    name: 'release-arm64-signed.apk',
    path: '/Mac/Desktop/QA_Builds/release-arm64-signed.apk',
    parentPath: '/Mac/Desktop/QA_Builds',
    isDirectory: false,
    byteSize: 128_450_560,
    modifiedAt: '2026-11-26 20:14',
    side: 'mac',
  },
  {
    id: 'mac:/Mac/Desktop/Test_Media/HDR_4K_Reference.mp4',
    name: 'HDR_4K_Reference.mp4',
    path: '/Mac/Desktop/Test_Media/HDR_4K_Reference.mp4',
    parentPath: '/Mac/Desktop/Test_Media',
    isDirectory: false,
    byteSize: 642_000_000,
    modifiedAt: '2026-11-25 14:22',
    side: 'mac',
  },
];

export const INITIAL_PHONE_FILES: FileEntry[] = [
  {
    id: 'phone:/sdcard/Download',
    name: 'Download',
    path: '/sdcard/Download',
    parentPath: '/sdcard',
    isDirectory: true,
    byteSize: 0,
    modifiedAt: '2026-11-26 21:00',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/DCIM',
    name: 'DCIM',
    path: '/sdcard/DCIM',
    parentPath: '/sdcard',
    isDirectory: true,
    byteSize: 0,
    modifiedAt: '2026-11-26 20:45',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/Logs',
    name: 'Logs',
    path: '/sdcard/Logs',
    parentPath: '/sdcard',
    isDirectory: true,
    byteSize: 0,
    modifiedAt: '2026-11-26 19:10',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/Download/Benchmark_Report.json',
    name: 'Benchmark_Report.json',
    path: '/sdcard/Download/Benchmark_Report.json',
    parentPath: '/sdcard/Download',
    isDirectory: false,
    byteSize: 1_840_200,
    modifiedAt: '2026-11-26 20:58',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/Download/Dumpstate_20261126.zip',
    name: 'Dumpstate_20261126.zip',
    path: '/sdcard/Download/Dumpstate_20261126.zip',
    parentPath: '/sdcard/Download',
    isDirectory: false,
    byteSize: 156_920_000,
    modifiedAt: '2026-11-26 20:32',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/DCIM/Camera_Test_001.mp4',
    name: 'Camera_Test_001.mp4',
    path: '/sdcard/DCIM/Camera_Test_001.mp4',
    parentPath: '/sdcard/DCIM',
    isDirectory: false,
    byteSize: 482_344_960,
    modifiedAt: '2026-11-26 19:50',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/DCIM/Screenshot_20261126.png',
    name: 'Screenshot_20261126.png',
    path: '/sdcard/DCIM/Screenshot_20261126.png',
    parentPath: '/sdcard/DCIM',
    isDirectory: false,
    byteSize: 3_412_000,
    modifiedAt: '2026-11-26 18:41',
    side: 'phone',
  },
  {
    id: 'phone:/sdcard/Logs/logcat_usb_session.log',
    name: 'logcat_usb_session.log',
    path: '/sdcard/Logs/logcat_usb_session.log',
    parentPath: '/sdcard/Logs',
    isDirectory: false,
    byteSize: 18_750_000,
    modifiedAt: '2026-11-26 19:08',
    side: 'phone',
  },
];

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return `${value >= 10 || unitIdx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIdx]}`;
}
