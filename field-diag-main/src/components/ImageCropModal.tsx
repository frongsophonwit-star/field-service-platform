import React, { useEffect, useRef, useState } from 'react';
import { Crop, X, RotateCcw, Plus, Check } from 'lucide-react';
import {
  clampNormalizedCropRect,
  cropFieldImageDataUrl,
  type NormalizedCropRect,
  type ResizedImageResult,
} from '../utils/imageResize';

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

interface ImageCropModalProps {
  open: boolean;
  sourceDataUrl: string;
  photoLabel: string;
  maxDimension: number;
  canAddAsExtraPhoto: boolean;
  onApplyReplace: (cropped: ResizedImageResult) => void;
  onApplyAddExtra?: (cropped: ResizedImageResult) => void;
  onClose: () => void;
}

const DEFAULT_CROP: NormalizedCropRect = {
  x: 0.12,
  y: 0.12,
  width: 0.76,
  height: 0.76,
};

export function ImageCropModal({
  open,
  sourceDataUrl,
  photoLabel,
  maxDimension,
  canAddAsExtraPhoto,
  onApplyReplace,
  onApplyAddExtra,
  onClose,
}: ImageCropModalProps) {
  // All React Hooks strictly at top before any conditional return
  const [crop, setCrop] = useState<NormalizedCropRect>(DEFAULT_CROP);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    mode: DragMode;
    startClientX: number;
    startClientY: number;
    startCrop: NormalizedCropRect;
    stageWidth: number;
    stageHeight: number;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setCrop(DEFAULT_CROP);
      setError(null);
      setProcessing(false);
    }
  }, [open, sourceDataUrl]);

  if (!open || !sourceDataUrl) {
    return null;
  }

  const startDrag = (mode: DragMode, e: React.PointerEvent) => {
    e.stopPropagation();
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startCrop: { ...crop },
      stageWidth: rect.width,
      stageHeight: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragStateRef.current;
    if (!d || !d.mode) return;
    const dx = (e.clientX - d.startClientX) / d.stageWidth;
    const dy = (e.clientY - d.startClientY) / d.stageHeight;
    const s = d.startCrop;
    const minSize = 0.08;

    let next: NormalizedCropRect = s;
    if (d.mode === 'move') {
      next = {
        x: Math.min(1 - s.width, Math.max(0, s.x + dx)),
        y: Math.min(1 - s.height, Math.max(0, s.y + dy)),
        width: s.width,
        height: s.height,
      };
    } else if (d.mode === 'se') {
      next = {
        x: s.x,
        y: s.y,
        width: Math.min(1 - s.x, Math.max(minSize, s.width + dx)),
        height: Math.min(1 - s.y, Math.max(minSize, s.height + dy)),
      };
    } else if (d.mode === 'nw') {
      const right = s.x + s.width;
      const bottom = s.y + s.height;
      const newX = Math.max(0, Math.min(right - minSize, s.x + dx));
      const newY = Math.max(0, Math.min(bottom - minSize, s.y + dy));
      next = { x: newX, y: newY, width: right - newX, height: bottom - newY };
    } else if (d.mode === 'ne') {
      const bottom = s.y + s.height;
      const newY = Math.max(0, Math.min(bottom - minSize, s.y + dy));
      next = {
        x: s.x,
        y: newY,
        width: Math.min(1 - s.x, Math.max(minSize, s.width + dx)),
        height: bottom - newY,
      };
    } else if (d.mode === 'sw') {
      const right = s.x + s.width;
      const newX = Math.max(0, Math.min(right - minSize, s.x + dx));
      next = {
        x: newX,
        y: s.y,
        width: right - newX,
        height: Math.min(1 - s.y, Math.max(minSize, s.height + dy)),
      };
    }

    setCrop(clampNormalizedCropRect(next));
  };

  const endDrag = (e: React.PointerEvent) => {
    if (dragStateRef.current) {
      dragStateRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const applyPreset = (preset: 'full' | 'center' | 'top' | 'bottom') => {
    if (preset === 'full') setCrop({ x: 0, y: 0, width: 1, height: 1 });
    if (preset === 'center') setCrop({ x: 0.2, y: 0.2, width: 0.6, height: 0.6 });
    if (preset === 'top') setCrop({ x: 0.05, y: 0.04, width: 0.9, height: 0.48 });
    if (preset === 'bottom') setCrop({ x: 0.05, y: 0.48, width: 0.9, height: 0.48 });
  };

  const estCropW = naturalSize.w > 0 ? Math.min(maxDimension, Math.round(naturalSize.w * crop.width)) : 0;
  const estCropH = naturalSize.h > 0 ? Math.min(maxDimension, Math.round(naturalSize.h * crop.height)) : 0;

  const handleConfirm = async (mode: 'replace' | 'add_extra') => {
    setProcessing(true);
    setError(null);
    try {
      const quality = maxDimension >= 2048 ? 0.9 : 0.85;
      const cropped = await cropFieldImageDataUrl(sourceDataUrl, crop, maxDimension, quality);
      if (mode === 'add_extra' && onApplyAddExtra) {
        onApplyAddExtra(cropped);
      } else {
        onApplyReplace(cropped);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถครอปภาพได้');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="ครอปภาพเฉพาะจุดก่อนส่งวิเคราะห์"
    >
      <div className="w-full max-w-3xl max-h-[94vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
              <Crop className="w-4 h-4 text-sky-700 shrink-0" />
              ครอปเฉพาะจุด — {photoLabel}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              ลากกรอบหรือมุมทั้ง 4 ด้านเพื่อตัดเฉพาะโซนปลั๊ก ตู้ไฟ หรือเนมเพลตให้ AI อ่านคมชัดขึ้น (ไม่เกิน {maxDimension}px)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="ปิดหน้าต่างครอปภาพ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* One-handed Quick Crop Presets */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('center')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 min-h-[36px]"
            >
              ซูมตรงกลาง
            </button>
            <button
              type="button"
              onClick={() => applyPreset('top')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 min-h-[36px]"
            >
              ครึ่งบน
            </button>
            <button
              type="button"
              onClick={() => applyPreset('bottom')}
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 min-h-[36px]"
            >
              ครึ่งล่าง
            </button>
            <button
              type="button"
              onClick={() => applyPreset('full')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-100 min-h-[36px]"
            >
              <RotateCcw className="w-3 h-3" />
              ทั้งภาพ
            </button>
          </div>
          {estCropW > 0 && (
            <span className="text-[11px] font-mono tabular-nums text-slate-600">
              ขนาดครอป ~{estCropW}×{estCropH}px (จำกัด ≤ {maxDimension}px)
            </span>
          )}
        </div>

        {/* Interactive Crop Stage */}
        <div className="flex-1 overflow-auto bg-slate-900 p-4 flex items-center justify-center min-h-[260px]">
          <div
            ref={stageRef}
            className="relative inline-block max-w-full max-h-[55vh] select-none touch-none"
          >
            <img
              src={sourceDataUrl}
              alt={photoLabel}
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNaturalSize({ w: el.naturalWidth || el.width, h: el.naturalHeight || el.height });
              }}
              className="block max-w-full max-h-[55vh] w-auto h-auto object-contain pointer-events-none"
            />

            {/* Dimmed outside mask via box-shadow on the selection frame */}
            <div
              onPointerDown={(e) => startDrag('move', e)}
              onPointerMove={handlePointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              style={{
                left: `${crop.x * 100}%`,
                top: `${crop.y * 100}%`,
                width: `${crop.width * 100}%`,
                height: `${crop.height * 100}%`,
                boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.58)',
              }}
              className="absolute border-2 border-sky-400 cursor-move"
            >
              {/* Rule-of-thirds subtle grid lines for accurate terminal/nameplate framing */}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              {/* 4 Large Touch-Friendly Corner Handles */}
              {(
                [
                  { id: 'nw', pos: '-top-3 -left-3 cursor-nwse-resize' },
                  { id: 'ne', pos: '-top-3 -right-3 cursor-nesw-resize' },
                  { id: 'sw', pos: '-bottom-3 -left-3 cursor-nesw-resize' },
                  { id: 'se', pos: '-bottom-3 -right-3 cursor-nwse-resize' },
                ] as const
              ).map((handle) => (
                <div
                  key={handle.id}
                  onPointerDown={(e) => startDrag(handle.id, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  className={`absolute ${handle.pos} w-6 h-6 rounded-full bg-sky-500 border-2 border-white shadow-md flex items-center justify-center`}
                />
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        {/* Footer Actions */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            disabled={processing}
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg min-h-[44px]"
          >
            ยกเลิก
          </button>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {canAddAsExtraPhoto && onApplyAddExtra && (
              <button
                type="button"
                disabled={processing}
                onClick={() => void handleConfirm('add_extra')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium border border-sky-700 text-sky-800 bg-sky-50 hover:bg-sky-100 rounded-lg disabled:opacity-50 min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                {processing ? 'กำลังครอป...' : 'เพิ่มเป็นรูปเจาะเพิ่ม (+1 รูป)'}
              </button>
            )}
            <button
              type="button"
              disabled={processing}
              onClick={() => void handleConfirm('replace')}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 min-h-[44px]"
            >
              <Check className="w-4 h-4" />
              {processing ? 'กำลังครอป...' : 'ใช้ภาพที่ครอปแทนรูปนี้'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
