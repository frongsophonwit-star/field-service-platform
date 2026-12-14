import {
  containsCorruptedEncoding,
  safeJsonParse,
  safeStorageGet,
  safeStorageSet,
  type SafeStorageSetResult,
} from './safeStorage';

export const INLINE_OVERRIDES_STORAGE_KEY = 'field_service_inline_overrides_v1';

export interface InlineOverridesState {
  texts: Record<string, string>;
  images: Record<string, string>;
  updatedAt: string;
}

export const EMPTY_INLINE_OVERRIDES: InlineOverridesState = {
  texts: {},
  images: {},
  updatedAt: '',
};

function isSafeImageSrc(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(trimmed)) return true;
  if (trimmed.startsWith('/') || trimmed.startsWith('./')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeInlineOverrides(raw: unknown): InlineOverridesState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { texts: {}, images: {}, updatedAt: '' };
  }
  const obj = raw as Partial<InlineOverridesState>;
  const texts: Record<string, string> = {};
  const images: Record<string, string> = {};

  if (obj.texts && typeof obj.texts === 'object' && !Array.isArray(obj.texts)) {
    for (const [k, v] of Object.entries(obj.texts)) {
      if (
        typeof k === 'string' &&
        k.trim() &&
        typeof v === 'string' &&
        !containsCorruptedEncoding(v)
      ) {
        texts[k] = v;
      }
    }
  }

  if (obj.images && typeof obj.images === 'object' && !Array.isArray(obj.images)) {
    for (const [k, v] of Object.entries(obj.images)) {
      if (typeof k === 'string' && k.trim() && typeof v === 'string' && isSafeImageSrc(v)) {
        images[k] = v.trim();
      }
    }
  }

  return {
    texts,
    images,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : '',
  };
}

export function loadInlineOverrides(): InlineOverridesState {
  const raw = safeStorageGet<unknown>(INLINE_OVERRIDES_STORAGE_KEY, null);
  return sanitizeInlineOverrides(raw);
}

export function saveInlineOverrides(
  next: InlineOverridesState
): SafeStorageSetResult {
  const payload: InlineOverridesState = {
    texts: next.texts,
    images: next.images,
    updatedAt: new Date().toISOString(),
  };
  return safeStorageSet(INLINE_OVERRIDES_STORAGE_KEY, payload);
}

export function mergeInlineOverrides(
  current: InlineOverridesState,
  patch: Partial<Pick<InlineOverridesState, 'texts' | 'images'>>
): InlineOverridesState {
  return {
    texts: {
      ...current.texts,
      ...(patch.texts ?? {}),
    },
    images: {
      ...current.images,
      ...(patch.images ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };
}

export function parseInlineOverridesImport(
  rawJson: string
): { ok: boolean; data?: InlineOverridesState; error?: string } {
  const parsed = safeJsonParse<unknown>(rawJson, null);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'ไฟล์ JSON ไม่ถูกต้อง กรุณาเลือกไฟล์สำรองจากระบบแก้ไขหน้าเว็บ',
    };
  }
  const obj = parsed as Record<string, unknown>;
  const hasKnownShape =
    'texts' in obj || 'images' in obj || 'inlineOverrides' in obj;
  if (!hasKnownShape) {
    return {
      ok: false,
      error: 'ไม่พบข้อมูลข้อความหรือรูปภาพในไฟล์ JSON นี้',
    };
  }
  const source =
    obj.inlineOverrides && typeof obj.inlineOverrides === 'object'
      ? obj.inlineOverrides
      : obj;
  return {
    ok: true,
    data: sanitizeInlineOverrides(source),
  };
}
