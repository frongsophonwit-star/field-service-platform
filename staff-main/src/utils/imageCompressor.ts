export type ImageCompressionStage = 'reading' | 'resizing' | 'compressing' | 'done';

export interface ImageCompressionProgress {
  stage: ImageCompressionStage;
  percent: number;
  label: string;
  currentIndex?: number;
  totalFiles?: number;
}

export interface CompressImageOptions {
  /** Maximum image width in pixels (default 1280px) */
  maxWidth?: number;
  /** Maximum image height in pixels (default 1280px) */
  maxHeight?: number;
  /** Maximum target binary size in KB before Base64 upload (default 700KB, <= 800KB) */
  maxSizeKB?: number;
  /** Initial JPEG quality between 0 and 1 (default 0.84) */
  initialQuality?: number;
  /** Optional progress callback */
  onProgress?: (progress: ImageCompressionProgress) => void;
}

export interface CompressedImageResult {
  dataUrl: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  width: number;
  height: number;
  savedPercent: number;
}

/** Estimate raw binary byte size of a base64 Data URL */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/** Format bytes into clean Thai-friendly KB/MB string */
export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้องหรือเสียหาย'));
    img.src = src;
  });
}

function renderToJpegDataUrl(
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการบีบอัดรูปภาพด้วย Canvas');
  }
  // Fill white backdrop so transparent PNGs compress cleanly to JPEG without black artifacts
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Central client-side HTML5 Canvas image compressor.
 * Resizes images to <= 1280px width/height and adaptively compresses JPEG
 * so the resulting payload stays within 500KB–800KB (default target <= 700KB)
 * before uploading to Express / Google Drive.
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressedImageResult> {
  const maxWidth = options.maxWidth ?? 1280;
  const maxHeight = options.maxHeight ?? 1280;
  const maxSizeKB = Math.min(800, Math.max(120, options.maxSizeKB ?? 700));
  const maxBytes = maxSizeKB * 1024;
  const initialQuality = options.initialQuality ?? 0.84;
  const report = options.onProgress;

  report?.({
    stage: 'reading',
    percent: 12,
    label: `กำลังอ่านไฟล์ภาพ (${formatFileSizeLabel(file.size)})...`,
  });

  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl) {
    throw new Error('ไม่สามารถอ่านไฟล์รูปภาพได้');
  }

  // Fallback for non-DOM environments
  if (typeof document === 'undefined') {
    const rawBytes = estimateDataUrlBytes(rawDataUrl);
    return {
      dataUrl: rawDataUrl,
      originalSizeBytes: file.size || rawBytes,
      compressedSizeBytes: rawBytes,
      width: 0,
      height: 0,
      savedPercent: 0,
    };
  }

  report?.({
    stage: 'resizing',
    percent: 32,
    label: 'กำลังปรับความละเอียดภาพ (ไม่เกิน 1280px)...',
  });

  const img = await loadImageElement(rawDataUrl);
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  // Enforce max width & height proportionally
  if (width > maxWidth || height > maxHeight) {
    const ratio = Math.min(maxWidth / width, maxHeight / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const qualitySteps = [initialQuality, 0.74, 0.65, 0.56, 0.48, 0.4];
  let bestDataUrl = '';
  let bestBytes = Number.POSITIVE_INFINITY;

  for (let i = 0; i < qualitySteps.length; i++) {
    const q = qualitySteps[i];
    const stepPct = 42 + Math.round(((i + 1) / qualitySteps.length) * 42);
    report?.({
      stage: 'compressing',
      percent: Math.min(88, stepPct),
      label: `กำลังบีบอัดขนาดไฟล์ (คุณภาพ ${Math.round(q * 100)}%)...`,
    });

    const candidate = renderToJpegDataUrl(img, width, height, q);
    const bytes = estimateDataUrlBytes(candidate);
    if (bytes < bestBytes) {
      bestDataUrl = candidate;
      bestBytes = bytes;
    }
    if (bytes <= maxBytes) {
      break;
    }
  }

  // If image is still above maxBytes (very dense texture), gently scale down dimensions
  let scalePass = 0;
  while (bestBytes > maxBytes && scalePass < 3 && Math.max(width, height) > 640) {
    scalePass += 1;
    width = Math.max(1, Math.round(width * 0.85));
    height = Math.max(1, Math.round(height * 0.85));
    report?.({
      stage: 'compressing',
      percent: 90 + scalePass * 2,
      label: `กำลังลดขนาดภาพเพิ่มเติมให้เหมาะกับการอัปโหลด (${width}×${height})...`,
    });
    const candidate = renderToJpegDataUrl(img, width, height, 0.58);
    const bytes = estimateDataUrlBytes(candidate);
    if (bytes < bestBytes) {
      bestDataUrl = candidate;
      bestBytes = bytes;
    }
  }

  const originalBytes = Math.max(file.size || 0, estimateDataUrlBytes(rawDataUrl));
  const savedPercent =
    originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - bestBytes) / originalBytes) * 100)) : 0;

  report?.({
    stage: 'done',
    percent: 100,
    label: `บีบอัดเสร็จสิ้น (${formatFileSizeLabel(originalBytes)} → ${formatFileSizeLabel(bestBytes)})`,
  });

  return {
    dataUrl: bestDataUrl || rawDataUrl,
    originalSizeBytes: originalBytes,
    compressedSizeBytes: bestBytes,
    width,
    height,
    savedPercent,
  };
}

/**
 * Compress a batch of selected image files sequentially so weak mobile devices
 * do not freeze or run out of canvas memory, reporting unified 0..100% progress.
 */
export async function compressImageFilesBatch(
  files: File[],
  options: CompressImageOptions = {}
): Promise<CompressedImageResult[]> {
  const results: CompressedImageResult[] = [];
  const total = files.length;
  if (total === 0) return results;

  for (let i = 0; i < total; i++) {
    const file = files[i];
    const res = await compressImageFile(file, {
      ...options,
      onProgress: (p) => {
        const overallPercent = Math.min(
          100,
          Math.round(((i + p.percent / 100) / total) * 100)
        );
        options.onProgress?.({
          ...p,
          percent: overallPercent,
          currentIndex: i + 1,
          totalFiles: total,
          label:
            total > 1
              ? `รูปที่ ${i + 1}/${total}: ${p.label}`
              : p.label,
        });
      },
    });
    results.push(res);
  }
  return results;
}
