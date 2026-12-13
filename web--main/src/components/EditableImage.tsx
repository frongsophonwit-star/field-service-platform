import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type HTMLAttributeReferrerPolicy,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Check, Link2, Loader2, RotateCcw, Upload, X } from 'lucide-react';
import { useInlineEdit } from '../contexts/InlineEditContext';
import { compressImageFile } from '../utils/imageCompressor';

export interface EditableImageProps {
  id: string;
  defaultSrc: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  fallback?: ReactNode;
  referrerPolicy?: HTMLAttributeReferrerPolicy;
}

const COMPRESSION_TIERS = [
  { maxWidth: 1280, maxHeight: 1280, quality: 0.78, maxTargetBytes: 450 * 1024 },
  { maxWidth: 960, maxHeight: 960, quality: 0.62, maxTargetBytes: 240 * 1024 },
  { maxWidth: 720, maxHeight: 720, quality: 0.5, maxTargetBytes: 140 * 1024 },
  { maxWidth: 540, maxHeight: 540, quality: 0.42, maxTargetBytes: 85 * 1024 },
] as const;

export function EditableImage({
  id,
  defaultSrc,
  alt,
  className = 'w-full h-full object-cover',
  containerClassName = 'relative w-full h-full',
  fallback,
  referrerPolicy = 'no-referrer',
}: EditableImageProps) {
  const { isOwnerMode, getImage, setImage, resetImage, hasImageOverride } =
    useInlineEdit();
  const resolvedSrc = getImage(id, defaultSrc);
  const isOverridden = hasImageOverride(id);

  const [imageError, setImageError] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setImageError(false);
  }, [resolvedSrc]);

  useEffect(() => {
    if (!isOwnerMode && panelOpen) {
      setPanelOpen(false);
    }
  }, [isOwnerMode, panelOpen]);

  const showFallback = !resolvedSrc || imageError;

  // Non-owner mode: 100% standard image with zero edit UI
  if (!isOwnerMode) {
    if (showFallback && fallback) {
      return <>{fallback}</>;
    }
    return (
      <img
        src={resolvedSrc}
        alt={alt}
        referrerPolicy={referrerPolicy}
        onError={() => setImageError(true)}
        className={className}
      />
    );
  }

  const handleOpenPanel = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setUrlInput(
      resolvedSrc && !resolvedSrc.startsWith('data:') ? resolvedSrc : ''
    );
    setErrorMsg(null);
    setStatusMsg(null);
    setPanelOpen(true);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      let lastError = 'ไม่สามารถบันทึกรูปภาพได้';
      for (const tier of COMPRESSION_TIERS) {
        const compressed = await compressImageFile(file, tier);
        if (!compressed.ok || !compressed.dataUrl) {
          setErrorMsg(compressed.error || 'ไม่สามารถบีบอัดรูปภาพได้');
          setBusy(false);
          return;
        }
        const saved = setImage(id, compressed.dataUrl);
        if (saved.ok) {
          setStatusMsg(compressed.summaryText || 'อัปโหลดและบันทึกรูปภาพแล้ว');
          setErrorMsg(null);
          setBusy(false);
          window.setTimeout(() => setPanelOpen(false), 700);
          return;
        }
        if (!saved.quotaExceeded) {
          lastError = saved.error || lastError;
          break;
        }
        lastError =
          'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์เต็ม (QuotaExceededError) แม้ลดขนาดภาพแล้ว กรุณาลองใช้ลิงก์รูปภาพ URL หรือคืนค่ารูปเก่าบางส่วน';
      }
      setErrorMsg(lastError);
    } catch {
      setErrorMsg('เกิดข้อผิดพลาดระหว่างประมวลผลรูปภาพ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveUrl = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setErrorMsg('กรุณาวางลิงก์รูปภาพ (https://...)');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setErrorMsg('รองรับเฉพาะลิงก์ http:// หรือ https:// เท่านั้น');
        return;
      }
    } catch {
      setErrorMsg('รูปแบบลิงก์รูปภาพไม่ถูกต้อง');
      return;
    }

    const saved = setImage(id, trimmed);
    if (!saved.ok) {
      setErrorMsg(
        saved.quotaExceeded
          ? 'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์เต็ม ไม่สามารถบันทึกลิงก์ได้'
          : saved.error || 'บันทึกไม่สำเร็จ'
      );
      return;
    }
    setErrorMsg(null);
    setStatusMsg('บันทึกลิงก์รูปภาพแล้ว');
    setPanelOpen(false);
  };

  const handleReset = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resetImage(id);
    setErrorMsg(null);
    setStatusMsg('คืนค่ารูปเริ่มต้นแล้ว');
    setPanelOpen(false);
  };

  return (
    <div className={containerClassName} data-testid={`editable-image-${id}`}>
      {showFallback && fallback ? (
        fallback
      ) : (
        <img
          src={resolvedSrc}
          alt={alt}
          referrerPolicy={referrerPolicy}
          onError={() => setImageError(true)}
          className={className}
        />
      )}

      {/* Owner Camera Badge */}
      <button
        type="button"
        data-testid={`editable-image-trigger-${id}`}
        onClick={handleOpenPanel}
        className="absolute top-2.5 right-2.5 z-20 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/85 hover:bg-amber-500 text-white hover:text-slate-950 border border-amber-400/70 text-xs font-semibold shadow-md transition-colors cursor-pointer no-print"
      >
        <span aria-hidden="true">📷</span>
        <span>เปลี่ยนรูป</span>
      </button>

      {/* Inline Upload / URL Popover */}
      {panelOpen && (
        <div
          data-testid={`editable-image-panel-${id}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className="fixed inset-0 z-[95] bg-slate-950/60 p-4 flex items-center justify-center no-print"
          role="dialog"
          aria-modal="true"
          aria-label="เปลี่ยนรูปภาพ"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPanelOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="text-sm font-bold flex items-center gap-1.5">
                <span aria-hidden="true">📷</span>
                <span>เปลี่ยนรูปภาพตรงจุด</span>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="ปิดหน้าต่างเปลี่ยนรูป"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {/* Upload from device */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-sm font-bold transition-colors cursor-pointer"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>กำลังบีบอัดและบันทึกรูป...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" aria-hidden="true" />
                      <span>อัปโหลดรูปจากมือถือ / คอมพิวเตอร์</span>
                    </>
                  )}
                </button>
                <p className="text-[11px] text-slate-500 text-center">
                  บีบอัดอัตโนมัติ (กว้างสูงสุด 1280px, JPEG 0.78) เพื่อประหยัดพื้นที่และโหลดไว
                </p>
              </div>

              {/* Or paste image URL */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  หรือวางลิงก์รูปภาพ (URL)
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://example.com/photo.jpg"
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-slate-50 text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveUrl}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ใช้ลิงก์นี้</span>
                  </button>
                </div>
              </div>

              {statusMsg && (
                <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {statusMsg}
                </p>
              )}

              {errorMsg && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {isOverridden ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReset}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>คืนค่ารูปเริ่มต้น</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">กำลังใช้รูปเริ่มต้น</span>
                )}

                <button
                  type="button"
                  onClick={() => setPanelOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
