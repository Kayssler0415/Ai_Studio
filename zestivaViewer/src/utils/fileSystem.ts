import { FileItem, SortField } from '../types';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

export function getFileFormat(filename: string): FileItem['format'] {
  const ext = filename.split('.').pop()?.toUpperCase() || '';
  if (['JPG', 'JPEG'].includes(ext)) return 'JPG';
  if (ext === 'PNG') return 'PNG';
  if (ext === 'WEBP') return 'WEBP';
  if (['HEIC', 'HEIF'].includes(ext)) return 'HEIC';
  if (['RAW', 'CRW', 'CR2', 'CR3', 'NEF', 'ARW', 'DNG', 'RAF', 'ORF', 'RW2', 'PEF', 'SRW'].includes(ext)) return 'RAW';
  if (ext === 'PSD') return 'PSD';
  if (ext === 'GIF') return 'GIF';
  if (ext === 'SVG') return 'SVG';
  return 'JPG';
}

export function sortFileItems(files: FileItem[], sortField: SortField): FileItem[] {
  const result = [...files];
  result.sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;

    switch (sortField) {
      case 'name-asc':
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      case 'name-desc':
        return b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' });
      case 'size-desc':
        return b.sizeBytes - a.sizeBytes;
      case 'size-asc':
        return a.sizeBytes - b.sizeBytes;
      case 'date-desc':
        return b.modifiedAt.localeCompare(a.modifiedAt);
      case 'date-asc':
        return a.modifiedAt.localeCompare(b.modifiedAt);
      case 'format':
        return a.format.localeCompare(b.format);
      default:
        return 0;
    }
  });
  return result;
}

export async function getImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    };
    img.onerror = () => {
      resolve({ width: 800, height: 600 });
    };
    img.src = url;
  });
}

// Convert native browser File to FileItem
export async function convertFileToFileItem(file: File, folderPath: string): Promise<FileItem> {
  const format = getFileFormat(file.name);
  const blobUrl = URL.createObjectURL(file);
  const { width, height } = await getImageDimensions(blobUrl);

  const modifiedDate = new Date(file.lastModified);
  const formattedDate = `${modifiedDate.getFullYear()}-${String(modifiedDate.getMonth() + 1).padStart(2, '0')}-${String(modifiedDate.getDate()).padStart(2, '0')} ${String(modifiedDate.getHours()).padStart(2, '0')}:${String(modifiedDate.getMinutes()).padStart(2, '0')}`;

  return {
    id: `local_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    name: file.name,
    extension: file.name.split('.').pop()?.toLowerCase() || '',
    format,
    isDirectory: false,
    sizeBytes: file.size,
    width,
    height,
    colorDepth: 24,
    modifiedAt: formattedDate,
    url: blobUrl,
    path: `${folderPath}\\${file.name}`,
    fileObject: file,
  };
}

// Native File System Access API: Pick local directory without upload
export async function openLocalDirectory(): Promise<{ folderName: string; folderPath: string; files: FileItem[] } | null> {
  try {
    if ('showDirectoryPicker' in window) {
      // @ts-ignore
      const dirHandle: FileSystemDirectoryHandle = await window.showDirectoryPicker();
      const folderName = dirHandle.name;
      const folderPath = `C:\\Users\\User\\${folderName}`;
      const files: FileItem[] = [
        {
          id: 'up_dir',
          name: '..',
          extension: '',
          format: 'FOLDER',
          isDirectory: true,
          sizeBytes: 0,
          modifiedAt: '',
          url: '',
          path: 'C:\\Users\\User',
        },
      ];

      // @ts-ignore
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file') {
          // @ts-ignore
          const file = await entry.getFile();
          if (
            file.type.startsWith('image/') ||
            /\.(jpg|jpeg|png|webp|gif|svg|bmp|ico|psd|raw|crw|cr2|cr3|nef|arw|dng|raf|orf|rw2|pef|srw|heic|heif|avif)$/i.test(file.name)
          ) {
            const item = await convertFileToFileItem(file, folderPath);
            files.push(item);
          }
        } else if (entry.kind === 'directory') {
          files.push({
            id: `dir_${entry.name}`,
            name: entry.name,
            extension: '',
            format: 'FOLDER',
            isDirectory: true,
            sizeBytes: 0,
            modifiedAt: '',
            url: '',
            path: `${folderPath}\\${entry.name}`,
          });
        }
      }

      return { folderName, folderPath, files };
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') {
      console.error('Directory picker error:', err);
    }
  }
  return null;
}
