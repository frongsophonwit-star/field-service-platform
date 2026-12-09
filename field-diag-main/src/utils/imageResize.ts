export interface ResizedImageResult {
  previewDataUrl: string;
  base64: string;
  mimeType: string;
  thumbnailDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  resizedWidth: number;
  resizedHeight: number;
  compressedBytes: number;
}

/**
 * Preserves sharp field photo resolution (1600px–2048px, default 2048px @ 0.90 quality)
 * so wire ferrules, terminal markings, and equipment nameplates remain clearly legible
 * while staying lightweight enough for mobile uploads, plus generates a 220px thumbnail
 * for saving in personal `users/{uid}/jobs`.
 */
export async function resizeFieldImage(
  file: File,
  maxDimension = 2048,
  jpegQuality = 0.9
): Promise<ResizedImageResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ภาพได้'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ไม่สามารถประมวลผลภาพได้ กรุณาเลือกไฟล์ JPG, PNG หรือ WEBP'));
    el.src = dataUrl;
  });

  const originalWidth = img.naturalWidth || img.width;
  const originalHeight = img.naturalHeight || img.height;

  const scale = Math.min(1, maxDimension / Math.max(originalWidth, originalHeight, 1));
  const resizedWidth = Math.max(1, Math.round(originalWidth * scale));
  const resizedHeight = Math.max(1, Math.round(originalHeight * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = resizedWidth;
  mainCanvas.height = resizedHeight;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการย่อขนาดภาพ Canvas');
  }
  mainCtx.fillStyle = '#FFFFFF';
  mainCtx.fillRect(0, 0, resizedWidth, resizedHeight);
  mainCtx.drawImage(img, 0, 0, resizedWidth, resizedHeight);

  const outputMime = 'image/jpeg';
  const previewDataUrl = mainCanvas.toDataURL(outputMime, jpegQuality);
  const base64 = previewDataUrl.includes(',') ? previewDataUrl.split(',')[1] : previewDataUrl;
  const compressedBytes = Math.round((base64.length * 3) / 4);

  // Build compact thumbnail (max 220px) for Firestore private job history
  const thumbMax = 220;
  const thumbScale = Math.min(1, thumbMax / Math.max(originalWidth, originalHeight, 1));
  const thumbW = Math.max(1, Math.round(originalWidth * thumbScale));
  const thumbH = Math.max(1, Math.round(originalHeight * thumbScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = '';
  if (thumbCtx) {
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
    if (thumbnailDataUrl.length > 55_000) {
      thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.45);
    }
  }

  return {
    previewDataUrl,
    base64,
    mimeType: outputMime,
    thumbnailDataUrl,
    originalWidth,
    originalHeight,
    resizedWidth,
    resizedHeight,
    compressedBytes,
  };
}

/**
 * Resizes a captured camera data URL (or canvas snapshot) strictly to maxDimension (default 1600px)
 * and creates a compact 220px thumbnail for fast mobile field uploads.
 */
export async function resizeImageDataUrl(
  sourceDataUrl: string,
  maxDimension = 1600,
  jpegQuality = 0.86
): Promise<ResizedImageResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ไม่สามารถประมวลผลภาพที่ถ่ายจากกล้องได้'));
    el.src = sourceDataUrl;
  });

  const originalWidth = img.naturalWidth || img.width;
  const originalHeight = img.naturalHeight || img.height;
  const cap = Math.min(1600, Math.max(640, maxDimension));
  const scale = Math.min(1, cap / Math.max(originalWidth, originalHeight, 1));
  const resizedWidth = Math.max(1, Math.round(originalWidth * scale));
  const resizedHeight = Math.max(1, Math.round(originalHeight * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = resizedWidth;
  mainCanvas.height = resizedHeight;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการย่อขนาดภาพ Canvas');
  }
  mainCtx.fillStyle = '#FFFFFF';
  mainCtx.fillRect(0, 0, resizedWidth, resizedHeight);
  mainCtx.drawImage(img, 0, 0, resizedWidth, resizedHeight);

  const outputMime = 'image/jpeg';
  const previewDataUrl = mainCanvas.toDataURL(outputMime, jpegQuality);
  const base64 = previewDataUrl.includes(',') ? previewDataUrl.split(',')[1] : previewDataUrl;
  const compressedBytes = Math.round((base64.length * 3) / 4);

  const thumbMax = 220;
  const thumbScale = Math.min(1, thumbMax / Math.max(resizedWidth, resizedHeight, 1));
  const thumbW = Math.max(1, Math.round(resizedWidth * thumbScale));
  const thumbH = Math.max(1, Math.round(resizedHeight * thumbScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = '';
  if (thumbCtx) {
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(mainCanvas, 0, 0, thumbW, thumbH);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
    if (thumbnailDataUrl.length > 55_000) {
      thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.45);
    }
  }

  return {
    previewDataUrl,
    base64,
    mimeType: outputMime,
    thumbnailDataUrl,
    originalWidth,
    originalHeight,
    resizedWidth,
    resizedHeight,
    compressedBytes,
  };
}

export interface NormalizedCropRect {
  /** Normalized left offset [0..1] */
  x: number;
  /** Normalized top offset [0..1] */
  y: number;
  /** Normalized width [0.05..1] */
  width: number;
  /** Normalized height [0.05..1] */
  height: number;
}

const MIN_NORMALIZED_CROP = 0.06;

/**
 * Clamps a normalized crop rectangle strictly inside [0..1] with a minimum readable size.
 */
export function clampNormalizedCropRect(rect: NormalizedCropRect): NormalizedCropRect {
  const safeW = Math.min(1, Math.max(MIN_NORMALIZED_CROP, Number.isFinite(rect.width) ? rect.width : 1));
  const safeH = Math.min(1, Math.max(MIN_NORMALIZED_CROP, Number.isFinite(rect.height) ? rect.height : 1));
  const safeX = Math.min(1 - safeW, Math.max(0, Number.isFinite(rect.x) ? rect.x : 0));
  const safeY = Math.min(1 - safeH, Math.max(0, Number.isFinite(rect.y) ? rect.y : 0));
  return {
    x: Number(safeX.toFixed(4)),
    y: Number(safeY.toFixed(4)),
    width: Number(safeW.toFixed(4)),
    height: Number(safeH.toFixed(4)),
  };
}

/**
 * Crops a selected sub-region (e.g. terminal block, breaker ferrule, nameplate, schematic zone)
 * from a field photo data URL while enforcing the 2048px (or configured) maximum dimension cap.
 */
export async function cropFieldImageDataUrl(
  sourceDataUrl: string,
  rect: NormalizedCropRect,
  maxDimension = 2048,
  jpegQuality = 0.9
): Promise<ResizedImageResult> {
  const safeRect = clampNormalizedCropRect(rect);

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ไม่สามารถโหลดภาพต้นฉบับเพื่อครอปได้'));
    el.src = sourceDataUrl;
  });

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const sx = Math.max(0, Math.round(safeRect.x * naturalWidth));
  const sy = Math.max(0, Math.round(safeRect.y * naturalHeight));
  const sw = Math.max(16, Math.min(naturalWidth - sx, Math.round(safeRect.width * naturalWidth)));
  const sh = Math.max(16, Math.min(naturalHeight - sy, Math.round(safeRect.height * naturalHeight)));

  const cap = Math.min(2048, Math.max(640, maxDimension));
  const scale = Math.min(1, cap / Math.max(sw, sh, 1));
  const resizedWidth = Math.max(1, Math.round(sw * scale));
  const resizedHeight = Math.max(1, Math.round(sh * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = resizedWidth;
  mainCanvas.height = resizedHeight;
  const mainCtx = mainCanvas.getContext('2d');
  if (!mainCtx) {
    throw new Error('เบราว์เซอร์ไม่รองรับการครอปภาพ Canvas');
  }
  mainCtx.fillStyle = '#FFFFFF';
  mainCtx.fillRect(0, 0, resizedWidth, resizedHeight);
  mainCtx.drawImage(img, sx, sy, sw, sh, 0, 0, resizedWidth, resizedHeight);

  const outputMime = 'image/jpeg';
  const previewDataUrl = mainCanvas.toDataURL(outputMime, jpegQuality);
  const base64 = previewDataUrl.includes(',') ? previewDataUrl.split(',')[1] : previewDataUrl;
  const compressedBytes = Math.round((base64.length * 3) / 4);

  const thumbMax = 220;
  const thumbScale = Math.min(1, thumbMax / Math.max(resizedWidth, resizedHeight, 1));
  const thumbW = Math.max(1, Math.round(resizedWidth * thumbScale));
  const thumbH = Math.max(1, Math.round(resizedHeight * thumbScale));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = '';
  if (thumbCtx) {
    thumbCtx.fillStyle = '#FFFFFF';
    thumbCtx.fillRect(0, 0, thumbW, thumbH);
    thumbCtx.drawImage(mainCanvas, 0, 0, thumbW, thumbH);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
    if (thumbnailDataUrl.length > 55_000) {
      thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.45);
    }
  }

  return {
    previewDataUrl,
    base64,
    mimeType: outputMime,
    thumbnailDataUrl,
    originalWidth: sw,
    originalHeight: sh,
    resizedWidth,
    resizedHeight,
    compressedBytes,
  };
}

