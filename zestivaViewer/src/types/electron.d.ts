import { FileItem, FolderNode } from './index';

export interface ElectronAPI {
  isDesktop: boolean;
  getDesktopPath: () => Promise<string>;
  getSpecialPaths: () => Promise<{
    desktop: string;
    pictures: string;
    downloads: string;
    documents: string;
    home: string;
  }>;
  getDrives: () => Promise<FolderNode[]>;
  readDirectory: (dirPath: string) => Promise<{
    success: boolean;
    items?: FileItem[];
    path?: string;
    error?: string;
  }>;
  readSubfolders: (dirPath: string) => Promise<FolderNode[]>;
  openFolderDialog: () => Promise<string | null>;
  trashFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
  getInitialFile: () => Promise<string | null>;
  minimizeWindow?: () => Promise<void>;
  toggleMaximizeWindow?: () => Promise<void>;
  closeWindow?: () => Promise<void>;
  onOpenFile: (callback: (filePath: string) => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
