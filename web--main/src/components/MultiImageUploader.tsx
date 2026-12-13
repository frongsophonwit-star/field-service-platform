import { ChangeEvent, useState } from 'react';
import { ImagePlus, Loader2, Star, X } from 'lucide-react';
import {
  compressImageWithStorageGuard,
  MAX_ITEM_IMAGES,
} from '../utils/imageCompressor';
import { emitAppToast } from '../contexts/ToastContext';

interface MultiImageUploaderProps {
  images: string[];
  onChange: (nextImages: string[]) => void;
  maxImages?: number;
  label?: string;
  helperText?: string;
  compact?: boolean;
  inputTestId?: string;
}

export function MultiImageUploader({
  images,
  onChange,
  maxImages = MAX_ITEM_IMAGES,
  label = 'รูปภาพรายการ (สูงสุด 10 รูป)',
  helperText = 'เลือกได้หลายรูปพร้อมกันหรือเพิ่มทีละรูป · บีบอัดอัตโนมัติ (960px WebP/JPEG)',
  compact = false,
  inputTestId,
}: MultiImageUploaderProps) {
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const safeImages = Array.isArray(images)
    ? images.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  const remaining = Math.max(0, maxImages - safeImages.length);

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    if (remaining <= 0) {
      const msg = `อัปโหลดครบสูงสุด ${maxImages} รูปแล้ว กรุณาลบรูปเดิมก่อนเพิ่มใหม่`;
      setStatusNote(msg);
      emitAppToast(msg, 'warning');
      return;
    }

    const toProcess = files.slice(0, remaining);
    const wasClamped = files.length > remaining;
    setBusy(true);
    setStatusNote(null);

    const added: string[] = [];
    let strictUsed = false;
    let firstError: string | null = null;

    try {
      for (const file of toProcess) {
        const res = await compressImageWithStorageGuard(file);
        if (res.ok && res.dataUrl) {
          added.push(res.dataUrl);
          if (res.usedStrictFallback) strictUsed = true;
        } else if (!firstError && res.error) {
          firstError = res.error;
        }
      }
    } catch (err) {
      firstError =
        err instanceof Error ? err.message : 'ไม่สามารถบีบอัดรูปภาพได้';
    } finally {
      setBusy(false);
    }

    if (added.length > 0) {
      const next = [...safeImages, ...added].slice(0, maxImages);
      onChange(next);
      if (strictUsed) {
        const msg = `เพิ่ม ${added.length} รูปแล้ว (ลดขนาดอัตโนมัติ 720px เพื่อป้องกันพื้นที่ Storage เต็ม)`;
        setStatusNote(msg);
        emitAppToast(msg, 'warning');
      } else if (wasClamped) {
        const msg = `เพิ่มได้ ${added.length} รูป (จำกัดสูงสุดรวม ${maxImages} รูปต่อรายการ)`;
        setStatusNote(msg);
        emitAppToast(msg, 'info');
      } else {
        const msg = `เพิ่มและบีบอัดรูปภาพ ${added.length} รูปเรียบร้อยแล้ว`;
        setStatusNote(msg);
        emitAppToast(msg, 'success');
      }
    }

    if (firstError) {
      setStatusNote(firstError);
      emitAppToast(firstError, 'error');
    }
  };

  const handleRemove = (index: number) => {
    const next = safeImages.filter((_, i) => i !== index);
    onChange(next);
    setStatusNote(null);
  };

  const handleSetCover = (index: number) => {
    if (index <= 0 || index >= safeImages.length) return;
    const selected = safeImages[index];
    const next = [selected, ...safeImages.filter((_, i) => i !== index)];
    onChange(next);
    emitAppToast('ตั้งเป็นรูปปกหลักเรียบร้อยแล้ว', 'success');
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 tabular-nums">
          {safeImages.length} / {maxImages} รูป
        </span>
      </div>

      <label
        className={`flex items-center justify-center gap-2 w-full rounded-xl border-2 border-dashed transition-colors cursor-pointer ${
          remaining === 0 || busy
            ? 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
            : 'border-blue-300 bg-blue-50/50 hover:bg-blue-50 text-blue-900'
        } ${compact ? 'px-3 py-2.5 text-xs' : 'px-4 py-3.5 text-xs sm:text-sm'}`}
      >
        {busy ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="font-semibold">
          {busy
            ? 'กำลังบีบอัดรูปภาพ...'
            : remaining === 0
              ? `ครบสูงสุด ${maxImages} รูปแล้ว`
              : `เลือกรูปภาพ (เพิ่มได้อีก ${remaining} รูป)`}
        </span>
        <input
          type="file"
          multiple
          accept="image/*"
          disabled={remaining === 0 || busy}
          data-testid={inputTestId}
          onChange={handleFilesSelected}
          className="hidden"
        />
      </label>

      {helperText && (
        <p className="text-[11px] text-slate-500 leading-relaxed">{helperText}</p>
      )}

      {statusNote && (
        <p className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">
          {statusNote}
        </p>
      )}

      {safeImages.length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {safeImages.map((src, idx) => {
            const isCover = idx === 0;
            return (
              <div
                key={`${idx}-${src.slice(0, 32)}`}
                className={`relative group rounded-lg overflow-hidden border bg-slate-100 aspect-square ${
                  isCover
                    ? 'border-amber-500 ring-2 ring-amber-200'
                    : 'border-slate-200'
                }`}
              >
                <img
                  src={src}
                  alt={`รูปที่ ${idx + 1}`}
                  className="w-full h-full object-cover"
                />

                {isCover && (
                  <span className="absolute top-1 left-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold shadow-xs">
                    <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                    ปก
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => handleRemove(idx)}
                  aria-label={`ลบรูปที่ ${idx + 1}`}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-950/80 hover:bg-red-600 text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>

                {!isCover && (
                  <button
                    type="button"
                    onClick={() => handleSetCover(idx)}
                    className="absolute inset-x-1 bottom-1 py-0.5 px-1 rounded bg-slate-950/80 hover:bg-amber-500 hover:text-slate-950 text-white text-[10px] font-semibold transition-colors cursor-pointer truncate"
                  >
                    ตั้งเป็นรูปปก
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
