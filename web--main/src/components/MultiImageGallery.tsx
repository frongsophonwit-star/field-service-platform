import { useState, type TouchEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface MultiImageGalleryProps {
  images: string[];
  alt: string;
  aspectClass?: string;
  showThumbnails?: boolean;
  onImageClick?: (src: string, index: number) => void;
  fallback?: ReactNode;
  overlayTopLeft?: ReactNode;
  overlayTopRight?: ReactNode;
}

export function MultiImageGallery({
  images,
  alt,
  aspectClass = 'aspect-[4/3]',
  showThumbnails = true,
  onImageClick,
  fallback,
  overlayTopLeft,
  overlayTopRight,
}: MultiImageGalleryProps) {
  const safeImages = Array.isArray(images)
    ? images.filter((u) => typeof u === 'string' && u.trim().length > 0)
    : [];
  const [activeIdx, setActiveIdx] = useState(0);
  const [brokenSet, setBrokenSet] = useState<Record<number, boolean>>({});
  const [touchStartX, setTouchStartX] = useState<number | null>(null);

  const count = safeImages.length;
  const clampedIdx = count > 0 ? Math.min(activeIdx, count - 1) : 0;
  const currentSrc = safeImages[clampedIdx] || '';

  const goPrev = () => {
    if (count <= 1) return;
    setActiveIdx((prev) => (prev - 1 + count) % count);
  };

  const goNext = () => {
    if (count <= 1) return;
    setActiveIdx((prev) => (prev + 1) % count);
  };

  const handleTouchStart = (e: TouchEvent) => {
    if (count <= 1) return;
    setTouchStartX(e.touches[0]?.clientX ?? null);
  };

  const handleTouchEnd = (e: TouchEvent) => {
    if (count <= 1 || touchStartX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX;
    const delta = endX - touchStartX;
    setTouchStartX(null);
    if (Math.abs(delta) < 35) return;
    if (delta > 0) goPrev();
    else goNext();
  };

  return (
    <div className="space-y-2">
      <div
        className={`relative w-full ${aspectClass} bg-slate-100 overflow-hidden select-none`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {currentSrc && !brokenSet[clampedIdx] ? (
          <img
            src={currentSrc}
            alt={count > 1 ? `${alt} (${clampedIdx + 1}/${count})` : alt}
            loading="lazy"
            onClick={() => onImageClick?.(currentSrc, clampedIdx)}
            onError={() =>
              setBrokenSet((prev) => ({ ...prev, [clampedIdx]: true }))
            }
            className={`w-full h-full object-cover transition-opacity duration-200 ${
              onImageClick ? 'cursor-zoom-in' : ''
            }`}
          />
        ) : (
          fallback || (
            <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
              ไม่มีรูปภาพ
            </div>
          )
        )}

        {overlayTopLeft && (
          <div className="absolute top-2 left-2 z-10">{overlayTopLeft}</div>
        )}
        {overlayTopRight && (
          <div className="absolute top-2 right-2 z-10">{overlayTopRight}</div>
        )}

        {count > 1 && (
          <>
            <span
              data-testid="gallery-counter"
              className="absolute bottom-2 right-2 z-10 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[11px] font-mono font-semibold tabular-nums backdrop-blur-xs"
            >
              {clampedIdx + 1}/{count}
            </span>

            <button
              type="button"
              aria-label="รูปก่อนหน้า"
              onClick={(e) => {
                e.stopPropagation();
                goPrev();
              }}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-slate-950/65 hover:bg-slate-950/90 text-white inline-flex items-center justify-center shadow-md active:scale-95 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="รูปถัดไป"
              onClick={(e) => {
                e.stopPropagation();
                goNext();
              }}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-slate-950/65 hover:bg-slate-950/90 text-white inline-flex items-center justify-center shadow-md active:scale-95 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {showThumbnails && count > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 px-1">
          {safeImages.map((src, idx) => (
            <button
              key={`${idx}-${src.slice(0, 24)}`}
              type="button"
              aria-label={`ดูรูปที่ ${idx + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                setActiveIdx(idx);
              }}
              className={`w-11 h-11 rounded-md overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                idx === clampedIdx
                  ? 'border-navy-900 ring-1 ring-navy-900/40 opacity-100'
                  : 'border-slate-200 opacity-70 hover:opacity-100'
              }`}
            >
              <img
                src={src}
                alt={`ภาพย่อ ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
