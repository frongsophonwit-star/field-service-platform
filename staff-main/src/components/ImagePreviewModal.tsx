import React, { useEffect } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { compressImageFile } from '../utils/imageCompressor';

interface ImagePreviewModalProps {
  imageUrl: string | null;
  openUrl?: string;
  caption?: string;
  onClose: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  imageUrl,
  openUrl,
  caption,
  onClose,
}) => {
  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption || 'ดูรูปภาพประกอบ'}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-[#09152B]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-t-3xl border border-slate-200/80 bg-white pb-[env(safe-area-inset-bottom,0px)] shadow-2xl sm:rounded-2xl sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <p className="truncate text-xs font-bold text-slate-900">
            {caption || 'ภาพประกอบหน้างาน'}
          </p>
          <div className="flex items-center gap-1.5">
            {openUrl && (
              <a
                href={openUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-blue-600 hover:bg-slate-50"
              >
                <ExternalLink className="h-3 w-3" />
                เปิดเต็ม
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างดูภาพ"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex max-h-[65vh] items-center justify-center bg-slate-100 p-3">
          <img
            src={imageUrl}
            alt={caption || 'ภาพประกอบงานซ่อม'}
            referrerPolicy="no-referrer"
            className="max-h-[58vh] w-auto max-w-full rounded-lg object-contain"
          />
        </div>
      </div>
    </div>
  );
};

export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.84
): Promise<string> {
  const result = await compressImageFile(file, {
    maxWidth: maxDimension,
    maxHeight: maxDimension,
    maxSizeKB: 700,
    initialQuality: quality,
  });
  return result.dataUrl;
}

