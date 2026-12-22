import JSZip from 'jszip';
import { BatchConvertOptions, EditTransform, FileItem } from '../types';

export async function processImageCanvas(
  imageUrl: string,
  transform: EditTransform,
  targetFormat: string = 'image/jpeg',
  quality: number = 0.92
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let srcW = img.naturalWidth || img.width;
      let srcH = img.naturalHeight || img.height;

      // Create initial canvas
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context not available'));
        return;
      }

      // Handle cropping if active
      let startX = 0;
      let startY = 0;
      let cropW = srcW;
      let cropH = srcH;
      if (transform.crop && transform.crop.width > 0 && transform.crop.height > 0) {
        startX = Math.max(0, transform.crop.x);
        startY = Math.max(0, transform.crop.y);
        cropW = Math.min(srcW - startX, transform.crop.width);
        cropH = Math.min(srcH - startY, transform.crop.height);
      }

      // Handle resize
      let outW = cropW;
      let outH = cropH;
      if (transform.resize && transform.resize.width > 0 && transform.resize.height > 0) {
        outW = transform.resize.width;
        outH = transform.resize.height;
      }

      // Handle 90/270 deg rotation swapping dimensions
      const rad = (transform.rotation * Math.PI) / 180;
      const isPerpendicular = Math.abs(transform.rotation % 180) === 90;
      canvas.width = isPerpendicular ? outH : outW;
      canvas.height = isPerpendicular ? outW : outH;

      // Apply CSS Filters to context
      const filters = [
        `brightness(${100 + transform.brightness}%)`,
        `contrast(${100 + transform.contrast}%)`,
        `saturate(${100 + transform.saturation}%)`,
        transform.blur > 0 ? `blur(${transform.blur}px)` : '',
        transform.sepia > 0 ? `sepia(${transform.sepia}%)` : '',
        transform.grayscale > 0 ? `grayscale(${transform.grayscale}%)` : '',
        transform.invert ? 'invert(100%)' : '',
      ]
        .filter(Boolean)
        .join(' ');

      ctx.filter = filters || 'none';

      // Transform space for rotation and flip
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rad);
      ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);

      // Draw cropped image onto resized destination
      ctx.drawImage(
        img,
        startX,
        startY,
        cropW,
        cropH,
        -outW / 2,
        -outH / 2,
        outW,
        outH
      );
      ctx.restore();

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to create blob from canvas'));
            return;
          }
          const dataUrl = canvas.toDataURL(targetFormat, quality);
          resolve({ blob, dataUrl, width: canvas.width, height: canvas.height });
        },
        targetFormat,
        quality
      );
    };
    img.onerror = (e) => reject(e);
    img.src = imageUrl;
  });
}

// Format naming pattern
export function generateBatchFilename(
  originalName: string,
  index: number,
  pattern: string,
  prefix: string,
  suffix: string,
  ext: string
): string {
  const baseName = originalName.substring(0, originalName.lastIndexOf('.')) || originalName;
  const now = new Date();
  const yyyymmdd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  const idxStr = String(index + 1).padStart(3, '0');

  let name = pattern
    .replace('{ORIGINAL}', baseName)
    .replace('{YYYYMMDD}', yyyymmdd)
    .replace('{INDEX}', idxStr);

  return `${prefix}${name}${suffix}.${ext}`;
}

// Batch convert items and download as ZIP
export async function batchConvertAndZip(
  items: FileItem[],
  options: BatchConvertOptions,
  onProgress?: (current: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const folder = zip.folder('ZestiveViewer_Converted');

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const targetExt = extMap[options.targetFormat] || 'jpg';

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (onProgress) onProgress(i + 1, items.length);

    try {
      const { blob } = await processImageCanvas(
        item.url,
        {
          rotation: 0,
          flipH: false,
          flipV: false,
          brightness: 0,
          contrast: 0,
          saturation: 0,
          blur: 0,
          sepia: 0,
          grayscale: 0,
          invert: false,
          resize: options.resizeScale !== 1.0 && item.width && item.height
            ? {
                width: Math.round(item.width * options.resizeScale),
                height: Math.round(item.height * options.resizeScale),
                maintainAspect: true,
              }
            : undefined,
        },
        options.targetFormat,
        options.quality
      );

      const newFileName = generateBatchFilename(
        item.name,
        i,
        options.namingPattern,
        options.prefix,
        options.suffix,
        targetExt
      );

      folder?.file(newFileName, blob);
    } catch (e) {
      console.error(`Failed to convert ${item.name}:`, e);
    }
  }

  return await zip.generateAsync({ type: 'blob' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
