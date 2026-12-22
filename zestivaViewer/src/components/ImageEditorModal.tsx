import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  RotateCw,
  RotateCcw,
  FlipHorizontal,
  FlipVertical,
  Crop,
  Sliders,
  Check,
  Save,
  Download,
  RotateCcw as ResetIcon,
  Maximize,
} from 'lucide-react';
import { EditTransform, FileItem } from '../types';
import { processImageCanvas, downloadBlob } from '../utils/imageProcess';

interface ImageEditorModalProps {
  file: FileItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedFile: FileItem) => void;
}

const INITIAL_TRANSFORM: EditTransform = {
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
};

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  file,
  isOpen,
  onClose,
  onSave,
}) => {
  const [transform, setTransform] = useState<EditTransform>(INITIAL_TRANSFORM);
  const [activeTab, setActiveTab] = useState<'adjust' | 'crop' | 'resize'>('adjust');
  const [resizeWidth, setResizeWidth] = useState<number>(file?.width || 800);
  const [resizeHeight, setResizeHeight] = useState<number>(file?.height || 600);
  const [maintainAspect, setMaintainAspect] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (file) {
      setTransform(INITIAL_TRANSFORM);
      setResizeWidth(file.width || 800);
      setResizeHeight(file.height || 600);
    }
  }, [file]);

  if (!isOpen || !file) return null;

  const handleWidthChange = (w: number) => {
    setResizeWidth(w);
    if (maintainAspect && file.width && file.height) {
      setResizeHeight(Math.round((w / file.width) * file.height));
    }
  };

  const handleHeightChange = (h: number) => {
    setResizeHeight(h);
    if (maintainAspect && file.width && file.height) {
      setResizeWidth(Math.round((h / file.height) * file.width));
    }
  };

  const handleApplyResize = () => {
    setTransform((prev) => ({
      ...prev,
      resize: {
        width: resizeWidth,
        height: resizeHeight,
        maintainAspect,
      },
    }));
  };

  const handleSaveAndExport = async (downloadOnly: boolean = false) => {
    setIsProcessing(true);
    try {
      const { blob, dataUrl, width, height } = await processImageCanvas(
        file.url,
        transform,
        'image/png',
        0.95
      );

      if (downloadOnly) {
        downloadBlob(blob, `edited_${file.name}`);
      } else {
        const updatedFile: FileItem = {
          ...file,
          url: dataUrl,
          width,
          height,
          sizeBytes: blob.size,
          modifiedAt: new Date().toISOString().replace('T', ' ').substring(0, 16),
        };
        onSave(updatedFile);
        onClose();
      }
    } catch (err) {
      console.error('Image processing failed:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  // Live CSS filter for preview
  const previewFilter = `
    brightness(${100 + transform.brightness}%)
    contrast(${100 + transform.contrast}%)
    saturate(${100 + transform.saturation}%)
    ${transform.blur > 0 ? `blur(${transform.blur}px)` : ''}
    ${transform.sepia > 0 ? `sepia(${transform.sepia}%)` : ''}
    ${transform.grayscale > 0 ? `grayscale(${transform.grayscale}%)` : ''}
    ${transform.invert ? 'invert(100%)' : ''}
  `;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 select-none">
      <div className="bg-neutral-900 border border-neutral-800 rounded-xl w-full max-w-5xl h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="h-12 border-b border-neutral-800 px-4 flex items-center justify-between text-neutral-200">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm text-orange-400">사진 편집 스튜디오</span>
            <span className="text-neutral-500">|</span>
            <span className="text-xs text-neutral-400 truncate max-w-xs">{file.name}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleSaveAndExport(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-neutral-800 text-neutral-200 hover:bg-neutral-700 transition-colors"
              title="편집본 파일 다운로드"
            >
              <Download className="w-3.5 h-3.5" />
              <span>다운로드</span>
            </button>
            <button
              onClick={() => handleSaveAndExport(false)}
              disabled={isProcessing}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-orange-600 text-white hover:bg-orange-500 transition-colors shadow-sm"
              title="뷰어에 편집 내용 적용 및 저장"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isProcessing ? '처리 중...' : '적용 및 저장'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body Split View */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Canvas Preview Area */}
          <div className="flex-1 bg-neutral-950 p-6 flex items-center justify-center overflow-hidden relative">
            <div
              style={{
                transform: `rotate(${transform.rotation}deg) scaleX(${transform.flipH ? -1 : 1}) scaleY(${transform.flipV ? -1 : 1})`,
                filter: previewFilter,
                transition: 'all 150ms ease-out',
              }}
              className="flex items-center justify-center max-w-full max-h-full"
            >
              <img
                src={file.url}
                alt=""
                className="max-h-[60vh] max-w-[50vw] object-contain shadow-2xl rounded"
              />
            </div>

            {/* Quick Rotate & Flip Toolbar */}
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-neutral-900/90 border border-neutral-700 backdrop-blur-md rounded-lg p-1.5 flex items-center gap-2 shadow-lg">
              <button
                onClick={() => setTransform((t) => ({ ...t, rotation: (t.rotation - 90 + 360) % 360 }))}
                className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
                title="좌회전 90도"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={() => setTransform((t) => ({ ...t, rotation: (t.rotation + 90) % 360 }))}
                className="p-1.5 hover:bg-neutral-800 rounded text-neutral-300 hover:text-white"
                title="우회전 90도"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-neutral-700" />
              <button
                onClick={() => setTransform((t) => ({ ...t, flipH: !t.flipH }))}
                className={`p-1.5 rounded transition-colors ${
                  transform.flipH ? 'bg-orange-600 text-white' : 'hover:bg-neutral-800 text-neutral-300'
                }`}
                title="좌우 반전"
              >
                <FlipHorizontal className="w-4 h-4" />
              </button>
              <button
                onClick={() => setTransform((t) => ({ ...t, flipV: !t.flipV }))}
                className={`p-1.5 rounded transition-colors ${
                  transform.flipV ? 'bg-orange-600 text-white' : 'hover:bg-neutral-800 text-neutral-300'
                }`}
                title="상하 반전"
              >
                <FlipVertical className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-neutral-700" />
              <button
                onClick={() => setTransform(INITIAL_TRANSFORM)}
                className="p-1.5 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white"
                title="초기화"
              >
                <ResetIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Adjustments Inspector */}
          <div className="w-80 border-l border-neutral-800 bg-neutral-900/70 p-4 flex flex-col gap-4 overflow-y-auto text-xs text-neutral-300">
            {/* Tabs */}
            <div className="flex bg-neutral-950 p-1 rounded-lg border border-neutral-800">
              <button
                onClick={() => setActiveTab('adjust')}
                className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors ${
                  activeTab === 'adjust' ? 'bg-orange-500 text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                색상 / 필터
              </button>
              <button
                onClick={() => setActiveTab('resize')}
                className={`flex-1 py-1.5 rounded text-xs font-medium transition-colors ${
                  activeTab === 'resize' ? 'bg-orange-500 text-white' : 'text-neutral-400 hover:text-white'
                }`}
              >
                크기 조절
              </button>
            </div>

            {activeTab === 'adjust' && (
              <div className="space-y-4">
                {/* Brightness */}
                <div>
                  <div className="flex justify-between text-neutral-400 mb-1">
                    <span>밝기 (Brightness)</span>
                    <span className="font-mono">{transform.brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min="-100"
                    max="100"
                    value={transform.brightness}
                    onChange={(e) => setTransform({ ...transform, brightness: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </div>

                {/* Contrast */}
                <div>
                  <div className="flex justify-between text-neutral-400 mb-1">
                    <span>대비 (Contrast)</span>
                    <span className="font-mono">{transform.contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min="-100"
                    max="100"
                    value={transform.contrast}
                    onChange={(e) => setTransform({ ...transform, contrast: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </div>

                {/* Saturation */}
                <div>
                  <div className="flex justify-between text-neutral-400 mb-1">
                    <span>채도 (Saturation)</span>
                    <span className="font-mono">{transform.saturation}%</span>
                  </div>
                  <input
                    type="range"
                    min="-100"
                    max="100"
                    value={transform.saturation}
                    onChange={(e) => setTransform({ ...transform, saturation: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </div>

                {/* Blur */}
                <div>
                  <div className="flex justify-between text-neutral-400 mb-1">
                    <span>블러 (Blur)</span>
                    <span className="font-mono">{transform.blur}px</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="15"
                    value={transform.blur}
                    onChange={(e) => setTransform({ ...transform, blur: Number(e.target.value) })}
                    className="w-full accent-orange-500"
                  />
                </div>

                {/* Sepia & Grayscale Preset Toggles */}
                <div className="pt-2 border-t border-neutral-800 space-y-2">
                  <span className="text-neutral-400 font-medium">원클릭 필터</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() =>
                        setTransform((t) => ({ ...t, grayscale: t.grayscale > 0 ? 0 : 100 }))
                      }
                      className={`p-2 rounded border transition-colors ${
                        transform.grayscale > 0
                          ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                          : 'border-neutral-800 bg-neutral-950 hover:bg-neutral-800'
                      }`}
                    >
                      흑백 (Grayscale)
                    </button>
                    <button
                      onClick={() => setTransform((t) => ({ ...t, sepia: t.sepia > 0 ? 0 : 80 }))}
                      className={`p-2 rounded border transition-colors ${
                        transform.sepia > 0
                          ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                          : 'border-neutral-800 bg-neutral-950 hover:bg-neutral-800'
                      }`}
                    >
                      세피아 (Sepia)
                    </button>
                    <button
                      onClick={() => setTransform((t) => ({ ...t, invert: !t.invert }))}
                      className={`p-2 rounded border transition-colors col-span-2 ${
                        transform.invert
                          ? 'border-orange-500 bg-orange-500/20 text-orange-400'
                          : 'border-neutral-800 bg-neutral-950 hover:bg-neutral-800'
                      }`}
                    >
                      색상 반전 (Invert)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'resize' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-neutral-400 mb-1">가로 너비 (Width, px)</label>
                  <input
                    type="number"
                    value={resizeWidth}
                    onChange={(e) => handleWidthChange(Number(e.target.value))}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded px-2.5 py-1.5 font-mono text-white"
                  />
                </div>

                <div>
                  <label className="block text-neutral-400 mb-1">세로 높이 (Height, px)</label>
                  <input
                    type="number"
                    value={resizeHeight}
                    onChange={(e) => handleHeightChange(Number(e.target.value))}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded px-2.5 py-1.5 font-mono text-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="aspect"
                    checked={maintainAspect}
                    onChange={(e) => setMaintainAspect(e.target.checked)}
                    className="rounded accent-orange-500"
                  />
                  <label htmlFor="aspect" className="text-neutral-300 cursor-pointer">
                    가로세로 비율 유지
                  </label>
                </div>

                <button
                  onClick={handleApplyResize}
                  className="w-full py-2 bg-neutral-800 hover:bg-neutral-700 text-orange-400 font-semibold rounded border border-neutral-700 transition-colors"
                >
                  크기 변경 적용
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
