export type FormatFilter = 'ALL' | 'JPG' | 'PNG' | 'WEBP' | 'HEIC' | 'RAW' | 'PSD' | 'GIF' | 'SVG';

export type ViewMode = 'grid' | 'list';

export type SortField = 'name-asc' | 'name-desc' | 'size-desc' | 'size-asc' | 'date-desc' | 'date-asc' | 'format';

export type DeleteConfirmMode = 'instant' | 'inline' | 'native';

export interface FileItem {
  id: string;
  name: string;
  extension: string;
  format: 'JPG' | 'PNG' | 'WEBP' | 'HEIC' | 'RAW' | 'PSD' | 'GIF' | 'SVG' | 'FOLDER';
  isDirectory: boolean;
  sizeBytes: number;
  width?: number;
  height?: number;
  colorDepth?: number;
  modifiedAt: string;
  url: string; // Blob URL, Data URL, or asset URL
  path: string;
  fileObject?: File;
  rawHandle?: FileSystemFileHandle;
}

export interface FolderNode {
  id: string;
  name: string;
  path: string;
  iconType: 'folder' | 'desktop' | 'home' | 'gallery' | 'download' | 'video' | 'doc' | 'picture' | 'music' | 'pc' | 'drive' | 'cloud' | 'trash' | 'favorite' | 'watch';
  children?: FolderNode[];
  isExpanded?: boolean;
}

export interface EditTransform {
  rotation: number; // degrees
  flipH: boolean;
  flipV: boolean;
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  saturation: number; // -100 to 100
  blur: number; // 0 to 20
  sepia: number; // 0 to 100
  grayscale: number; // 0 to 100
  invert: boolean;
  crop?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  resize?: {
    width: number;
    height: number;
    maintainAspect: boolean;
  };
}

export interface BatchConvertOptions {
  targetFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number; // 0.1 to 1.0
  resizeScale: number; // 0.25 to 2.0 (1.0 = 100%)
  namingPattern: string; // e.g. "Orange_{YYYYMMDD}_{INDEX}"
  prefix: string;
  suffix: string;
}

export interface ShortcutKey {
  key: string;
  label: string;
  description: string;
  category: '탐색' | '보기' | '편집/도구';
}
