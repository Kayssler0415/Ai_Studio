import { useCallback, useEffect, useState } from 'react';
import { DualPaneWorkbench } from './components/DualPaneWorkbench';
import { TopBar } from './components/TopBar';
import { INITIAL_MAC_FILES, INITIAL_PHONE_FILES } from './data/initialFiles';
import type { FileEntry } from './types/transfer';

interface WebUSBNavigator extends Navigator {
  usb?: {
    getDevices: () => Promise<
      Array<{
        productName?: string;
        vendorId: number;
      }>
    >;
  };
}

export default function App() {
  const [macFiles, setMacFiles] = useState<FileEntry[]>(INITIAL_MAC_FILES);
  const [phoneFiles, setPhoneFiles] = useState<FileEntry[]>(INITIAL_PHONE_FILES);
  const [phoneDeviceName, setPhoneDeviceName] = useState<string>('Phone');
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('orangemtp.themeMode');
      if (saved === 'dark' || saved === 'light') return saved;
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        return 'dark';
      }
    } catch {
      // Ignore storage access error
    }
    return 'light';
  });

  const handleToggleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      try {
        localStorage.setItem('orangemtp.themeMode', next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  // Silently read already-authorized Android device name if available, otherwise keep 'Phone'
  useEffect(() => {
    const nav = navigator as WebUSBNavigator;
    if (!nav.usb) return;
    nav.usb
      .getDevices()
      .then((devices) => {
        const device = devices.find((d) => d.productName && d.productName.trim().length > 0);
        if (device?.productName) {
          setPhoneDeviceName(device.productName.trim());
        }
      })
      .catch(() => {
        // Keep 'Phone' fallback
      });
  }, []);

  const handleDownloadPackage = useCallback(async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const response = await fetch('/api/download-swift-project');
      if (!response.ok) throw new Error('패키지 생성 실패');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'ZestivaMTP-macOS.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloading(false);
    }
  }, [isDownloading]);

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors ${
        themeMode === 'dark'
          ? 'bg-slate-950 text-slate-100'
          : 'bg-white text-slate-900'
      }`}
    >
      <TopBar
        onDownloadPackage={handleDownloadPackage}
        isDownloading={isDownloading}
        themeMode={themeMode}
        onToggleTheme={handleToggleTheme}
      />

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-6 py-6">
        <DualPaneWorkbench
          macFiles={macFiles}
          phoneFiles={phoneFiles}
          setMacFiles={setMacFiles}
          setPhoneFiles={setPhoneFiles}
          phoneDeviceName={phoneDeviceName}
          themeMode={themeMode}
        />
      </main>
    </div>
  );
}
