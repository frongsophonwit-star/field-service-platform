export interface CompressedImageResult {
  ok: boolean;
  dataUrl?: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  savedPercent: number;
  summaryText: string;
  error?: string;
}

export interface ImageCompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxTargetBytes?: number;
}

const DEFAULT_MAX_WIDTH = 960;
const DEFAULT_MAX_HEIGHT = 960;
const DEFAULT_QUALITY = 0.72;
const DEFAULT_MAX_TARGET_BYTES = 280 * 1024; // ~280 KB target ceiling for 10-image storage safety

const STRICT_MAX_WIDTH = 720;
const STRICT_MAX_HEIGHT = 720;
const STRICT_QUALITY = 0.58;
const STRICT_MAX_TARGET_BYTES = 140 * 1024;

export const MAX_ITEM_IMAGES = 10;

export function formatFileSize(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(0)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return Math.floor((base64.length * 3) / 4);
}

export function computeResizedDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number = DEFAULT_MAX_WIDTH,
  maxHeight: number = DEFAULT_MAX_HEIGHT
): { width: number; height: number } {
  const w = Math.max(1, Math.round(srcWidth || 1));
  const h = Math.max(1, Math.round(srcHeight || 1));
  const ratio = Math.min(1, maxWidth / w, maxHeight / h);
  return {
    width: Math.max(1, Math.round(w * ratio)),
    height: Math.max(1, Math.round(h * ratio)),
  };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
      }
    };
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปภาพไม่สำเร็จ'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไฟล์รูปภาพเสียหายหรือไม่รองรับ'));
    img.src = src;
  });
}

/**
 * บีบอัดรูปภาพฝั่งหน้าเว็บด้วย HTML5 Canvas อัตโนมัติ
 * จำกัดความกว้างสูงสุด 1280px (JPEG quality 0.78, ลดขนาดซ้ำอัตโนมัติหากยังเกิน ~450KB)
 */
export async function compressImageFile(
  file: File,
  options: ImageCompressOptions = {}
): Promise<CompressedImageResult> {
  const originalBytes = file.size || 0;
  if (!file.type || !file.type.startsWith('image/')) {
    return {
      ok: false,
      originalBytes,
      compressedBytes: 0,
      width: 0,
      height: 0,
      savedPercent: 0,
      summaryText: '',
      error: 'กรุณาเลือกไฟล์รูปภาพ (JPG, PNG หรือ WebP เท่านั้น)',
    };
  }

  if (originalBytes > 15 * 1024 * 1024) {
    return {
      ok: false,
      originalBytes,
      compressedBytes: 0,
      width: 0,
      height: 0,
      savedPercent: 0,
      summaryText: '',
      error: 'ไฟล์รูปมีขนาดใหญ่เกิน 15 MB กรุณาเลือกรูปที่เล็กลง',
    };
  }

  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_MAX_HEIGHT;
  const initialQuality = options.quality ?? DEFAULT_QUALITY;
  const maxTargetBytes = options.maxTargetBytes ?? DEFAULT_MAX_TARGET_BYTES;

  try {
    const rawDataUrl = await readFileAsDataUrl(file);
    if (typeof document === 'undefined' || typeof Image === 'undefined') {
      const approx = estimateDataUrlBytes(rawDataUrl);
      return {
        ok: true,
        dataUrl: rawDataUrl,
        originalBytes,
        compressedBytes: approx,
        width: 0,
        height: 0,
        savedPercent: 0,
        summaryText: `พร้อมอัปโหลด (${formatFileSize(approx)})`,
      };
    }

    const img = await loadImageElement(rawDataUrl);
    let { width, height } = computeResizedDimensions(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height,
      maxWidth,
      maxHeight
    );

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const fallbackBytes = estimateDataUrlBytes(rawDataUrl);
      return {
        ok: true,
        dataUrl: rawDataUrl,
        originalBytes,
        compressedBytes: fallbackBytes,
        width,
        height,
        savedPercent: 0,
        summaryText: `พร้อมอัปโหลด (${formatFileSize(fallbackBytes)})`,
      };
    }

    let quality = initialQuality;
    let outputDataUrl = '';
    let outputBytes = 0;
    const preferWebp = (() => {
      try {
        const probe = canvas.toDataURL('image/webp', 0.72);
        return probe.startsWith('data:image/webp');
      } catch {
        return false;
      }
    })();
    const mimeType = preferWebp ? 'image/webp' : 'image/jpeg';

    for (let attempt = 0; attempt < 4; attempt += 1) {
      canvas.width = width;
      canvas.height = height;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      outputDataUrl = canvas.toDataURL(mimeType, quality);
      outputBytes = estimateDataUrlBytes(outputDataUrl);

      if (outputBytes <= maxTargetBytes || quality <= 0.45) {
        break;
      }

      quality = Math.max(0.45, Number((quality - 0.08).toFixed(2)));
      if (outputBytes > maxTargetBytes * 1.35 && width > 640) {
        width = Math.round(width * 0.85);
        height = Math.round(height * 0.85);
      }
    }

    const savedPercent =
      originalBytes > 0
        ? Math.max(0, Math.round(((originalBytes - outputBytes) / originalBytes) * 100))
        : 0;

    const summaryText =
      savedPercent > 0
        ? `บีบอัดรูปอัตโนมัติ: ${formatFileSize(originalBytes)} → ${formatFileSize(
            outputBytes
          )} (ลดลง ${savedPercent}%)`
        : `ปรับขนาดรูปพร้อมส่ง: ${formatFileSize(outputBytes)} (${width}×${height}px)`;

    return {
      ok: true,
      dataUrl: outputDataUrl,
      originalBytes,
      compressedBytes: outputBytes,
      width,
      height,
      savedPercent,
      summaryText,
    };
  } catch (err) {
    return {
      ok: false,
      originalBytes,
      compressedBytes: 0,
      width: 0,
      height: 0,
      savedPercent: 0,
      summaryText: '',
      error: err instanceof Error ? err.message : 'ไม่สามารถบีบอัดรูปภาพได้',
    };
  }
}

/**
 * Smart compression with localStorage Quota Guard:
 * 1) Compresses at 960px quality 0.72 (WebP/JPEG).
 * 2) Tests storage headroom; if near full or QuotaExceededError occurs,
 *    automatically re-compresses at 720px quality 0.58.
 */
export async function compressImageWithStorageGuard(
  file: File,
  forceStrict = false
): Promise<CompressedImageResult & { usedStrictFallback?: boolean }> {
  const shouldUseStrict = (() => {
    if (forceStrict) return true;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        let chars = 0;
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i);
          if (k !== null) {
            chars += k.length + (window.localStorage.getItem(k) || '').length;
          }
        }
        const usedMb = (chars * 2) / (1024 * 1024);
        return usedMb >= 3.8;
      }
    } catch {
      return false;
    }
    return false;
  })();

  const first = await compressImageFile(
    file,
    shouldUseStrict
      ? {
          maxWidth: STRICT_MAX_WIDTH,
          maxHeight: STRICT_MAX_HEIGHT,
          quality: STRICT_QUALITY,
          maxTargetBytes: STRICT_MAX_TARGET_BYTES,
        }
      : {
          maxWidth: DEFAULT_MAX_WIDTH,
          maxHeight: DEFAULT_MAX_HEIGHT,
          quality: DEFAULT_QUALITY,
          maxTargetBytes: DEFAULT_MAX_TARGET_BYTES,
        }
  );

  if (!first.ok || !first.dataUrl) {
    return first;
  }

  // Probe write capability to detect QuotaExceededError early
  if (!shouldUseStrict && typeof window !== 'undefined') {
    const probeKey = '__webmain_storage_probe__';
    try {
      window.localStorage.setItem(probeKey, first.dataUrl);
      window.localStorage.removeItem(probeKey);
    } catch {
      const strict = await compressImageFile(file, {
        maxWidth: STRICT_MAX_WIDTH,
        maxHeight: STRICT_MAX_HEIGHT,
        quality: STRICT_QUALITY,
        maxTargetBytes: STRICT_MAX_TARGET_BYTES,
      });
      return {
        ...strict,
        usedStrictFallback: true,
        summaryText: strict.ok
          ? `${strict.summaryText} (ลดขนาดอัตโนมัติเพื่อประหยัดพื้นที่ Storage)`
          : strict.summaryText,
      };
    }
  }

  return { ...first, usedStrictFallback: shouldUseStrict };
}
