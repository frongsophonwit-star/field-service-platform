import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  loadInlineOverrides,
  mergeInlineOverrides,
  parseInlineOverridesImport,
  saveInlineOverrides,
  type InlineOverridesState,
} from '../utils/inlineEditStore';
import type { SafeStorageSetResult } from '../utils/safeStorage';
import { emitAppToast } from './ToastContext';

interface InlineEditContextValue {
  isOwnerMode: boolean;
  overrides: InlineOverridesState;
  overridesCount: number;
  getText: (id: string, defaultValue: string) => string;
  setText: (id: string, value: string) => SafeStorageSetResult;
  resetText: (id: string) => void;
  hasTextOverride: (id: string) => boolean;
  getImage: (id: string, defaultSrc: string) => string;
  setImage: (id: string, src: string) => SafeStorageSetResult;
  resetImage: (id: string) => void;
  hasImageOverride: (id: string) => boolean;
  exportBackupJson: () => void;
  importBackupJson: (
    file: File
  ) => Promise<{ ok: boolean; message: string }>;
}

const InlineEditContext = createContext<InlineEditContextValue | null>(null);

interface InlineEditProviderProps {
  isOwnerMode: boolean;
  children: ReactNode;
}

export function InlineEditProvider({
  isOwnerMode,
  children,
}: InlineEditProviderProps) {
  const [overrides, setOverrides] = useState<InlineOverridesState>(() =>
    loadInlineOverrides()
  );
  const overridesRef = useRef<InlineOverridesState>(overrides);
  overridesRef.current = overrides;

  const getText = useCallback(
    (id: string, defaultValue: string) => {
      const val = overrides.texts[id];
      return typeof val === 'string' ? val : defaultValue;
    },
    [overrides.texts]
  );

  const setText = useCallback(
    (id: string, value: string): SafeStorageSetResult => {
      const latest = loadInlineOverrides();
      const base = mergeInlineOverrides(latest, overridesRef.current);
      const next: InlineOverridesState = {
        ...base,
        texts: {
          ...base.texts,
          [id]: value,
        },
        updatedAt: new Date().toISOString(),
      };
      const result = saveInlineOverrides(next);
      if (result.ok) {
        overridesRef.current = next;
        setOverrides(next);
        emitAppToast('บันทึกข้อความโหมดเจ้าของเรียบร้อยแล้ว', 'success', 2500);
      } else {
        emitAppToast(
          result.error || 'ไม่สามารถบันทึกข้อความได้ (พื้นที่จัดเก็บอาจเต็ม)',
          'error'
        );
      }
      return result;
    },
    []
  );

  const resetText = useCallback((id: string) => {
    const latest = loadInlineOverrides();
    const base = mergeInlineOverrides(latest, overridesRef.current);
    const nextTexts = { ...base.texts };
    delete nextTexts[id];
    const next: InlineOverridesState = {
      ...base,
      texts: nextTexts,
      updatedAt: new Date().toISOString(),
    };
    const result = saveInlineOverrides(next);
    if (result.ok) {
      overridesRef.current = next;
      setOverrides(next);
    }
  }, []);

  const hasTextOverride = useCallback(
    (id: string) => Object.prototype.hasOwnProperty.call(overrides.texts, id),
    [overrides.texts]
  );

  const getImage = useCallback(
    (id: string, defaultSrc: string) => {
      const val = overrides.images[id];
      return typeof val === 'string' && val.trim() ? val : defaultSrc;
    },
    [overrides.images]
  );

  const setImage = useCallback(
    (id: string, src: string): SafeStorageSetResult => {
      const latest = loadInlineOverrides();
      const base = mergeInlineOverrides(latest, overridesRef.current);
      const next: InlineOverridesState = {
        ...base,
        images: {
          ...base.images,
          [id]: src.trim(),
        },
        updatedAt: new Date().toISOString(),
      };
      const result = saveInlineOverrides(next);
      if (result.ok) {
        overridesRef.current = next;
        setOverrides(next);
        emitAppToast('บันทึกข้อความโหมดเจ้าของเรียบร้อยแล้ว', 'success', 2500);
      } else {
        emitAppToast(
          result.error || 'ไม่สามารถบันทึกข้อความได้ (พื้นที่จัดเก็บอาจเต็ม)',
          'error'
        );
      }
      return result;
    },
    []
  );

  const resetImage = useCallback((id: string) => {
    const latest = loadInlineOverrides();
    const base = mergeInlineOverrides(latest, overridesRef.current);
    const nextImages = { ...base.images };
    delete nextImages[id];
    const next: InlineOverridesState = {
      ...base,
      images: nextImages,
      updatedAt: new Date().toISOString(),
    };
    const result = saveInlineOverrides(next);
    if (result.ok) {
      overridesRef.current = next;
      setOverrides(next);
    }
  }, []);

  const hasImageOverride = useCallback(
    (id: string) => Object.prototype.hasOwnProperty.call(overrides.images, id),
    [overrides.images]
  );

  const exportBackupJson = useCallback(() => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      texts: overridesRef.current.texts,
      images: overridesRef.current.images,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    link.download = `site-inline-content-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  const importBackupJson = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      try {
        const text = await file.text();
        const parsed = parseInlineOverridesImport(text);
        if (!parsed.ok || !parsed.data) {
          return {
            ok: false,
            message: parsed.error || 'ไม่สามารถอ่านไฟล์ JSON ได้',
          };
        }
        const merged = mergeInlineOverrides(overridesRef.current, parsed.data);
        const saved = saveInlineOverrides(merged);
        if (!saved.ok) {
          return {
            ok: false,
            message: saved.quotaExceeded
              ? 'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์เต็ม ไม่สามารถนำเข้าไฟล์ที่มีรูปขนาดใหญ่ได้'
              : saved.error || 'บันทึกข้อมูลไม่สำเร็จ',
          };
        }
        overridesRef.current = merged;
        setOverrides(merged);
        const textCount = Object.keys(parsed.data.texts).length;
        const imgCount = Object.keys(parsed.data.images).length;
        return {
          ok: true,
          message: `กู้คืนข้อมูลสำเร็จ (ข้อความ ${textCount} จุด, รูปภาพ ${imgCount} รูป)`,
        };
      } catch {
        return {
          ok: false,
          message: 'ไม่สามารถอ่านไฟล์สำรองได้ กรุณาตรวจสอบไฟล์ .json',
        };
      }
    },
    []
  );

  const overridesCount =
    Object.keys(overrides.texts).length + Object.keys(overrides.images).length;

  const value = useMemo<InlineEditContextValue>(
    () => ({
      isOwnerMode,
      overrides,
      overridesCount,
      getText,
      setText,
      resetText,
      hasTextOverride,
      getImage,
      setImage,
      resetImage,
      hasImageOverride,
      exportBackupJson,
      importBackupJson,
    }),
    [
      isOwnerMode,
      overrides,
      overridesCount,
      getText,
      setText,
      resetText,
      hasTextOverride,
      getImage,
      setImage,
      resetImage,
      hasImageOverride,
      exportBackupJson,
      importBackupJson,
    ]
  );

  return (
    <InlineEditContext.Provider value={value}>
      {children}
    </InlineEditContext.Provider>
  );
}

const FALLBACK_CONTEXT: InlineEditContextValue = {
  isOwnerMode: false,
  overrides: { texts: {}, images: {}, updatedAt: '' },
  overridesCount: 0,
  getText: (_id, defaultValue) => defaultValue,
  setText: () => ({ ok: false, quotaExceeded: false }),
  resetText: () => {},
  hasTextOverride: () => false,
  getImage: (_id, defaultSrc) => defaultSrc,
  setImage: () => ({ ok: false, quotaExceeded: false }),
  resetImage: () => {},
  hasImageOverride: () => false,
  exportBackupJson: () => {},
  importBackupJson: async () => ({ ok: false, message: 'ไม่พร้อมใช้งาน' }),
};

export function useInlineEdit(): InlineEditContextValue {
  return useContext(InlineEditContext) ?? FALLBACK_CONTEXT;
}
