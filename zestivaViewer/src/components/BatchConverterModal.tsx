import React, { useState } from 'react';
import { X, Layers, Download, Check, Sparkles, FolderArchive } from 'lucide-react';
import { BatchConvertOptions, FileItem } from '../types';
import { batchConvertAndZip, generateBatchFilename, downloadBlob } from '../utils/imageProcess';
import { formatBytes } from '../utils/fileSystem';

interface BatchConverterModalProps {
  files: FileItem[];
  selectedFiles: FileItem[];
  isOpen: boolean;
  onClose: () => void;
}

export const BatchConverterModal: React.FC<BatchConverterModalProps> = ({
  files,
  selectedFiles,
  isOpen,
  onClose,
}) => {
  const [useAllFiles, setUseAllFiles] = useState(selectedFiles.length === 0);
  const targetItems = (useAllFiles ? files : selectedFiles).filter((f) => !f.isDirectory);

  const [options, setOptions] = useState<BatchConvertOptions>({
    targetFormat: 'image/jpeg',
    quality: 0.9,
    resizeScale: 1.0,
    namingPattern: 'Zestive_{YYYYMMDD}_{INDEX}',
    prefix: '',
    suffix: '',
  });

  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  if (!isOpen) return null;

  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const targetExt = extMap[options.targetFormat] || 'jpg';

  const handleStartBatchConvert = async () => {
    if (targetItems.length === 0) return;
    setIsConverting(true);
    setProgress({ current: 0, total: targetItems.length });

    try {
      const zipBlob = await batchConvertAndZip(targetItems, options, (cur, tot) => {
        setProgress({ current: cur, total: tot });
      });

      downloadBlob(zipBlob, `ZestiveViewer_Batch_${Date.now()}.zip`);
      setTimeout(() => {
        setIsConverting(false);
        onClose();
      }, 500);
    } catch (err) {
      console.error('Batch convert failed:', err);
      setIsConverting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-3xl flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-12 border-b border-neutral-800 px-4 flex items-center justify-between text-neutral-200">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-orange-400" />
            <span className="font-semibold text-sm">사진 일괄 변환 및 내보내기 (Batch Studio)</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 text-xs text-neutral-300 overflow-y-auto max-h-[75vh]">
          {/* Target Selection Scope */}
          <div className="bg-neutral-950 p-3 rounded-lg border border-neutral-800 flex items-center justify-between">
            <span className="font-medium text-neutral-200">변환 대상 선택</span>
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  checked={!useAllFiles}
                  disabled={selectedFiles.length === 0}
                  onChange={() => setUseAllFiles(false)}
                  className="accent-orange-500"
                />
                <span>선택한 항목 ({selectedFiles.length}개)</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="scope"
                  checked={useAllFiles}
                  onChange={() => setUseAllFiles(true)}
                  className="accent-orange-500"
                />
                <span>현재 폴더 전체 ({files.filter((f) => !f.isDirectory).length}개)</span>
              </label>
            </div>
          </div>

          {/* Format & Quality Settings */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-neutral-400 font-medium">변환 대상 포맷 (Format)</label>
              <select
                value={options.targetFormat}
                onChange={(e) =>
                  setOptions({
                    ...options,
                    targetFormat: e.target.value as BatchConvertOptions['targetFormat'],
                  })
                }
                className="w-full bg-neutral-950 border border-neutral-800 rounded px-3 py-2 text-white font-medium"
              >
                <option value="image/jpeg">JPG (JPEG 포맷 - 고압축/표준)</option>
                <option value="image/png">PNG (무손실 투명도 지원)</option>
                <option value="image/webp">WEBP (차세대 웹 초고효율 포맷)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-neutral-400 font-medium">
                해상도 리사이즈 배율: <span className="text-orange-400 font-mono">{options.resizeScale * 100}%</span>
              </label>
              <select
                value={options.resizeScale}
                onChange={(e) => setOptions({ ...options, resizeScale: Number(e.target.value) })}
                className="w-full bg-neutral-950 border border-neutral-800 rounded px-3 py-2 text-white font-medium"
              >
                <option value="1">100% (원본 해상도 유지)</option>
                <option value="0.75">75% (3/4 크기)</option>
                <option value="0.5">50% (절반 크기)</option>
                <option value="0.25">25% (1/4 썸네일 크기)</option>
              </select>
            </div>
          </div>

          {/* Quality Slider (JPG/WEBP only) */}
          {options.targetFormat !== 'image/png' && (
            <div className="space-y-1">
              <div className="flex justify-between text-neutral-400">
                <span>압축 품질 (Quality)</span>
                <span className="font-mono text-orange-400">{Math.round(options.quality * 100)}%</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="1.0"
                step="0.05"
                value={options.quality}
                onChange={(e) => setOptions({ ...options, quality: Number(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>
          )}

          {/* Batch Renaming Rule */}
          <div className="space-y-2 pt-2 border-t border-neutral-800">
            <label className="block text-neutral-200 font-medium">일괄 파일명 규칙 (Naming Pattern)</label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <input
                type="text"
                placeholder="접두사 (Prefix)"
                value={options.prefix}
                onChange={(e) => setOptions({ ...options, prefix: e.target.value })}
                className="bg-neutral-950 border border-neutral-800 rounded px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="패턴 (예: Zestive_{YYYYMMDD}_{INDEX})"
                value={options.namingPattern}
                onChange={(e) => setOptions({ ...options, namingPattern: e.target.value })}
                className="bg-neutral-950 border border-neutral-800 rounded px-2.5 py-1.5 md:col-span-2 font-mono text-orange-300"
              />
            </div>
            <p className="text-[11px] text-neutral-500">
              사용 가능한 태그: <code className="text-orange-400">{'{ORIGINAL}'}</code> 원본이름,{' '}
              <code className="text-orange-400">{'{YYYYMMDD}'}</code> 오늘날짜,{' '}
              <code className="text-orange-400">{'{INDEX}'}</code> 번호(001, 002)
            </p>
          </div>

          {/* Live Preview List */}
          <div className="space-y-1.5 pt-2 border-t border-neutral-800">
            <span className="text-neutral-400 font-medium">변환 미리보기 (상위 4개)</span>
            <div className="bg-neutral-950 rounded border border-neutral-800 divide-y divide-neutral-900 overflow-hidden">
              {targetItems.slice(0, 4).map((item, idx) => {
                const previewName = generateBatchFilename(
                  item.name,
                  idx,
                  options.namingPattern,
                  options.prefix,
                  options.suffix,
                  targetExt
                );

                return (
                  <div key={item.id} className="p-2 flex items-center justify-between text-[11px]">
                    <span className="text-neutral-400 truncate max-w-xs">{item.name}</span>
                    <span className="text-neutral-600">→</span>
                    <span className="text-orange-400 font-mono truncate max-w-xs">{previewName}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Progress Indicator */}
          {isConverting && (
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between text-neutral-300 text-xs font-mono">
                <span>변환 및 압축 중...</span>
                <span>
                  {progress.current} / {progress.total} ({Math.round((progress.current / progress.total) * 100)}%)
                </span>
              </div>
              <div className="w-full bg-neutral-950 rounded-full h-2 overflow-hidden border border-neutral-800">
                <div
                  className="bg-orange-500 h-full transition-all duration-150"
                  style={{ width: `${(progress.current / progress.total) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="h-14 border-t border-neutral-800 px-6 flex items-center justify-between bg-neutral-950">
          <span className="text-xs text-neutral-400">
            총 <span className="text-white font-semibold font-mono">{targetItems.length}</span>개 파일 일괄 변환
          </span>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              disabled={isConverting}
              className="px-4 py-2 rounded-lg text-xs font-medium bg-neutral-800 hover:bg-neutral-700 text-neutral-300"
            >
              취소
            </button>
            <button
              onClick={handleStartBatchConvert}
              disabled={isConverting || targetItems.length === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-orange-600 hover:bg-orange-500 text-white transition-colors shadow-sm disabled:opacity-50"
            >
              <FolderArchive className="w-4 h-4" />
              <span>{isConverting ? '변환 및 압축 중...' : 'ZIP 압축파일로 일괄 다운로드'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
