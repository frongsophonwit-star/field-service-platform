import {
  CaseCategory,
  CaseStudyItem,
  CertificationItem,
  UNIFIED_OWNER_PIN_HASH,
  INITIAL_CASE_STUDIES,
  INITIAL_CERTIFICATIONS,
  INITIAL_PROFILE,
  ProfileData,
} from '../data/portfolioData';
import {
  INITIAL_SERVICE_CATALOG,
  replaceLegacyDemoDomains,
  ServiceOfferItem,
  sanitizeLegacyServiceCatalog,
} from './hubLogic';
import { validateLiveStatsEndpoint } from './clientToolsLogic';
import { DEFAULT_REPAIR_SHOP_ADDRESS } from './siteContent';

export interface ProfileOverrides {
  fullName?: string;
  headlinePitch?: string;
  yearsExperience?: number;
  phoneDisplay?: string;
  lineId?: string;
  email?: string;
}

export interface SiteConfig {
  showMep: boolean;
  showSoftware: boolean;
  showStore: boolean;
  showShowroom: boolean;
  announcementEnabled: boolean;
  announcementText: string;
  repairShopAddress: string;
  staffAppUrl: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  showMep: true,
  showSoftware: true,
  showStore: true,
  showShowroom: true,
  announcementEnabled: false,
  announcementText: '',
  repairShopAddress: DEFAULT_REPAIR_SHOP_ADDRESS,
  staffAppUrl: 'https://field-service-staging-production.up.railway.app',
};

export function validateSiteConfig(raw?: Partial<SiteConfig> | null): SiteConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SITE_CONFIG };
  }
  return {
    showMep: typeof raw.showMep === 'boolean' ? raw.showMep : true,
    showSoftware: typeof raw.showSoftware === 'boolean' ? raw.showSoftware : true,
    showStore: typeof raw.showStore === 'boolean' ? raw.showStore : true,
    showShowroom: typeof raw.showShowroom === 'boolean' ? raw.showShowroom : true,
    announcementEnabled: Boolean(raw.announcementEnabled),
    announcementText:
      typeof raw.announcementText === 'string'
        ? raw.announcementText.trim().slice(0, 180)
        : '',
    repairShopAddress:
      typeof raw.repairShopAddress === 'string' && raw.repairShopAddress.trim().length > 0
        ? raw.repairShopAddress.trim().slice(0, 400)
        : DEFAULT_SITE_CONFIG.repairShopAddress,
    staffAppUrl:
      typeof raw.staffAppUrl === 'string' ? raw.staffAppUrl.trim().slice(0, 500) : '',
  };
}

export function resolveStaffAppUrl(
  siteConfigUrl?: string,
  environmentUrl?: string
): string {
  for (const rawUrl of [siteConfigUrl, environmentUrl]) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) continue;

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.hostname) {
        return parsed.toString();
      }
    } catch {
      // Ignore invalid values and continue to the next configured source.
    }
  }

  return '';
}

export interface StoredPortfolioState {
  certifications: CertificationItem[];
  caseStudies: CaseStudyItem[];
  serviceCatalog: ServiceOfferItem[];
  ownerPin: string;
  profileOverrides?: ProfileOverrides;
  customResumeDataUrl?: string;
  customResumeFileName?: string;
  liveStatsEndpoint?: string;
  siteConfig?: SiteConfig;
}

export interface CertificationDraft {
  title: string;
  category: CertificationItem['category'];
  issuer: string;
  year: string;
  credentialCode?: string;
  imageUrl?: string;
}

export interface ValidationResult<T> {
  ok: boolean;
  error?: string;
  value?: T;
}

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_PDF_DATA_URL_RE =
  /^data:application\/pdf;base64,[A-Za-z0-9+/=\s]+$/i;

export function isSafeImageDataUrl(value?: string): boolean {
  if (!value || typeof value !== 'string') return false;
  return SAFE_IMAGE_DATA_URL_RE.test(value.trim());
}

export function isSafePdfDataUrl(value?: string): boolean {
  if (!value || typeof value !== 'string') return false;
  return SAFE_PDF_DATA_URL_RE.test(value.trim());
}

export function filterCaseStudies(
  items: CaseStudyItem[],
  category: CaseCategory
): CaseStudyItem[] {
  if (category === 'all') {
    return items;
  }
  return items.filter((item) => item.category === category);
}

export function countCaseStudiesByCategory(
  items: CaseStudyItem[]
): Record<CaseCategory, number> {
  return {
    all: items.length,
    electrical: items.filter((i) => i.category === 'electrical').length,
    hvac: items.filter((i) => i.category === 'hvac').length,
    plumbing_other: items.filter((i) => i.category === 'plumbing_other').length,
    it_system: items.filter((i) => i.category === 'it_system').length,
  };
}

export function validateCertificationDraft(
  draft: CertificationDraft
): ValidationResult<CertificationDraft> {
  const title = draft.title.trim();
  const issuer = draft.issuer.trim();
  const year = draft.year.trim();
  const credentialCode = draft.credentialCode?.trim() || undefined;

  if (title.length < 3) {
    return {
      ok: false,
      error: 'กรุณาระบุชื่อใบอนุญาต หลักสูตรอบรม หรือวุฒิการศึกษา (อย่างน้อย 3 ตัวอักษร)',
    };
  }

  if (issuer.length < 2) {
    return {
      ok: false,
      error: 'กรุณาระบุหน่วยงาน สถาบัน หรือผู้ออกเอกสาร',
    };
  }

  if (year && !/^\d{4}$/.test(year)) {
    return {
      ok: false,
      error: 'กรุณาระบุปี พ.ศ. เป็นตัวเลข 4 หลัก (เช่น 2568)',
    };
  }

  const safeImageUrl =
    draft.imageUrl && isSafeImageDataUrl(draft.imageUrl)
      ? draft.imageUrl.trim()
      : undefined;

  return {
    ok: true,
    value: {
      title,
      category: draft.category,
      issuer,
      year: year || '2568',
      credentialCode,
      imageUrl: safeImageUrl,
    },
  };
}

export function addCertification(
  list: CertificationItem[],
  draft: CertificationDraft,
  idGenerator: () => string = () => `cert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): ValidationResult<CertificationItem[]> {
  const validated = validateCertificationDraft(draft);
  if (!validated.ok || !validated.value) {
    return { ok: false, error: validated.error };
  }

  const nextItem: CertificationItem = {
    id: idGenerator(),
    ...validated.value,
  };

  return {
    ok: true,
    value: [...list, nextItem],
  };
}

export function updateCertification(
  list: CertificationItem[],
  id: string,
  draft: CertificationDraft
): ValidationResult<CertificationItem[]> {
  const validated = validateCertificationDraft(draft);
  if (!validated.ok || !validated.value) {
    return { ok: false, error: validated.error };
  }

  const exists = list.some((item) => item.id === id);
  if (!exists) {
    return { ok: false, error: 'ไม่พบรายการใบรับรองที่ต้องการแก้ไข' };
  }

  return {
    ok: true,
    value: list.map((item) => (item.id === id ? { ...item, ...validated.value } : item)),
  };
}

export function removeCertification(
  list: CertificationItem[],
  id: string
): CertificationItem[] {
  return list.filter((item) => item.id !== id);
}

export const OWNER_PIN_REGEX = /^\d{6}$/;
export const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

export function isValidOwnerPin(pin: string): boolean {
  return OWNER_PIN_REGEX.test(pin.trim());
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyOwnerPin(
  inputPin: string,
  savedPinHash: string,
  remoteVerifyUrl?: string
): Promise<boolean> {
  const normalizedInput = inputPin.trim();
  if (!OWNER_PIN_REGEX.test(normalizedInput)) return false;

  const inputHash = await sha256Hex(normalizedInput);
  const normalizedSaved = (savedPinHash || '').trim().toLowerCase();
  const targetHash = SHA256_HEX_REGEX.test(normalizedSaved)
    ? normalizedSaved
    : UNIFIED_OWNER_PIN_HASH;

  if (inputHash === targetHash) return true;

  // Optional remote verification against PROD Apps Script / Worker when configured
  const remoteUrl = (remoteVerifyUrl || '').trim();
  if (remoteUrl && /^https:\/\/.+/i.test(remoteUrl) && typeof fetch === 'function') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const res = await fetch(remoteUrl, {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          signal: controller.signal,
          body: JSON.stringify({
            action: 'verify_pin',
            pin: normalizedInput,
            pinHash: inputHash,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            ok?: boolean;
            authenticated?: boolean;
            valid?: boolean;
            user?: { role?: string };
          };
          if (
            data.valid === true ||
            (data.ok === true &&
              data.authenticated === true &&
              (!data.user?.role ||
                data.user.role === 'ADMIN' ||
                data.user.role === 'OWNER'))
          ) {
            return true;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall through to false when remote verification is unreachable
    }
  }

  return false;
}

export function validateNewPin(pin: string): ValidationResult<string> {
  const cleaned = pin.trim();
  if (!OWNER_PIN_REGEX.test(cleaned)) {
    return {
      ok: false,
      error: 'รหัส PIN ต้องเป็นตัวเลข 6 หลักเท่านั้น',
    };
  }
  return { ok: true, value: cleaned };
}

export async function changeOwnerPassword(
  currentInput: string,
  savedPinHash: string,
  newPassword: string,
  confirmPassword: string
): Promise<ValidationResult<string>> {
  const currentValid = await verifyOwnerPin(currentInput, savedPinHash);
  if (!currentValid) {
    return {
      ok: false,
      error: 'รหัส PIN เดิมไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
    };
  }
  const validated = validateNewPin(newPassword);
  if (!validated.ok || !validated.value) {
    return validated;
  }
  if (validated.value !== confirmPassword.trim()) {
    return {
      ok: false,
      error: 'รหัส PIN ใหม่และการยืนยันรหัสไม่ตรงกัน',
    };
  }
  const nextHash = await sha256Hex(validated.value);
  return { ok: true, value: nextHash };
}

export function validateProfileOverrides(
  draft: ProfileOverrides
): ValidationResult<ProfileOverrides> {
  const fullName = draft.fullName?.trim() || '';
  const headlinePitch = draft.headlinePitch?.trim() || '';
  const phoneDisplay = draft.phoneDisplay?.trim() || '';
  const lineId = draft.lineId?.trim() || '';
  const email = draft.email?.trim() || '';
  const yearsExperience = Number(draft.yearsExperience);

  if (fullName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุล (อย่างน้อย 2 ตัวอักษร)' };
  }
  if (headlinePitch.length < 10) {
    return { ok: false, error: 'กรุณาระบุคำแนะนำตัวสั้นๆ อย่างน้อย 10 ตัวอักษร' };
  }
  if (!Number.isFinite(yearsExperience) || yearsExperience < 0 || yearsExperience > 60) {
    return { ok: false, error: 'กรุณาระบุประสบการณ์ทำงานเป็นตัวเลข 0–60 ปี' };
  }
  if (phoneDisplay.replace(/[^\d]/g, '').length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ให้ครบถ้วน' };
  }
  if (lineId.length < 2) {
    return { ok: false, error: 'กรุณาระบุ Line ID' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'รูปแบบอีเมลไม่ถูกต้อง' };
  }

  return {
    ok: true,
    value: {
      fullName,
      headlinePitch,
      yearsExperience: Math.round(yearsExperience),
      phoneDisplay,
      lineId,
      email,
    },
  };
}

export function updateCaseStudyImage(
  list: CaseStudyItem[],
  caseId: string,
  slot: 'main' | 'before' | 'after',
  dataUrl: string
): CaseStudyItem[] {
  return list.map((item) => {
    if (item.id !== caseId) return item;
    if (slot === 'before') {
      return { ...item, beforeImageUrl: dataUrl };
    }
    if (slot === 'after') {
      return { ...item, afterImageUrl: dataUrl };
    }
    return { ...item, imageUrl: dataUrl };
  });
}

export const STORAGE_KEY = 'sophonwit_mep_portfolio_v1';

function sanitizeLegacyStoredStrings(value: unknown): unknown {
  if (typeof value === 'string') return replaceLegacyDemoDomains(value);
  if (Array.isArray(value)) return value.map(sanitizeLegacyStoredStrings);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        sanitizeLegacyStoredStrings(item),
      ])
    );
  }
  return value;
}

export function getDefaultStoredState(): StoredPortfolioState {
  return {
    certifications: INITIAL_CERTIFICATIONS,
    caseStudies: INITIAL_CASE_STUDIES,
    serviceCatalog: INITIAL_SERVICE_CATALOG,
    ownerPin: UNIFIED_OWNER_PIN_HASH,
    customResumeDataUrl: INITIAL_PROFILE.customResumeDataUrl,
    customResumeFileName: INITIAL_PROFILE.customResumeFileName,
    siteConfig: { ...DEFAULT_SITE_CONFIG },
  };
}

export function parseStoredState(raw: string | null): StoredPortfolioState {
  const fallback = getDefaultStoredState();
  if (!raw) return fallback;
  try {
    const parsed = sanitizeLegacyStoredStrings(
      JSON.parse(raw)
    ) as Partial<StoredPortfolioState>;
    let mergedCases = fallback.caseStudies;
    if (Array.isArray(parsed.caseStudies) && parsed.caseStudies.length > 0) {
      const updatedExisting = parsed.caseStudies.map((savedItem) => {
        const latestDefault = fallback.caseStudies.find((d) => d.id === savedItem.id);
        if (!latestDefault) return savedItem;
        return {
          ...latestDefault,
          ...savedItem,
          beforeImageUrl: isSafeImageDataUrl(savedItem.beforeImageUrl)
            ? savedItem.beforeImageUrl
            : latestDefault.beforeImageUrl,
          afterImageUrl: isSafeImageDataUrl(savedItem.afterImageUrl)
            ? savedItem.afterImageUrl
            : latestDefault.afterImageUrl,
          imageUrl: isSafeImageDataUrl(savedItem.imageUrl)
            ? savedItem.imageUrl
            : latestDefault.imageUrl,
        };
      });
      const existingIds = new Set(updatedExisting.map((c) => c.id));
      const newDefaults = fallback.caseStudies.filter((d) => !existingIds.has(d.id));
      mergedCases = [...updatedExisting, ...newDefaults];
    }

    const sanitizedCerts =
      Array.isArray(parsed.certifications) && parsed.certifications.length > 0
        ? parsed.certifications.map((cert) => ({
            ...cert,
            imageUrl: isSafeImageDataUrl(cert.imageUrl)
              ? cert.imageUrl
              : undefined,
          }))
        : fallback.certifications;

    const rawOverrides =
      parsed.profileOverrides && typeof parsed.profileOverrides === 'object'
        ? (parsed.profileOverrides as ProfileOverrides)
        : undefined;
    const validOverrides = rawOverrides
      ? validateProfileOverrides(rawOverrides)
      : null;

    const validServices =
      Array.isArray(parsed.serviceCatalog) && parsed.serviceCatalog.length > 0
        ? parsed.serviceCatalog.filter(
            (s) => s && typeof s.id === 'string' && typeof s.title === 'string'
          )
        : fallback.serviceCatalog;
    const sanitizedServices = sanitizeLegacyServiceCatalog(validServices);

    return {
      certifications: sanitizedCerts,
      caseStudies: mergedCases,
      serviceCatalog:
        sanitizedServices.length > 0
          ? sanitizedServices
          : fallback.serviceCatalog,
      ownerPin:
        typeof parsed.ownerPin === 'string' &&
        SHA256_HEX_REGEX.test(parsed.ownerPin.trim())
          ? parsed.ownerPin.trim().toLowerCase()
          : fallback.ownerPin,
      profileOverrides:
        validOverrides && validOverrides.ok ? validOverrides.value : undefined,
      customResumeDataUrl: isSafePdfDataUrl(parsed.customResumeDataUrl)
        ? parsed.customResumeDataUrl
        : undefined,
      customResumeFileName:
        isSafePdfDataUrl(parsed.customResumeDataUrl) &&
        typeof parsed.customResumeFileName === 'string'
          ? parsed.customResumeFileName
          : undefined,
      liveStatsEndpoint:
        typeof parsed.liveStatsEndpoint === 'string' &&
        validateLiveStatsEndpoint(parsed.liveStatsEndpoint).ok
          ? validateLiveStatsEndpoint(parsed.liveStatsEndpoint).value || undefined
          : undefined,
      siteConfig: validateSiteConfig(parsed.siteConfig),
    };
  } catch {
    return fallback;
  }
}

export function buildProfileWithResume(
  base: ProfileData,
  state: StoredPortfolioState
): ProfileData {
  const ov = state.profileOverrides;
  const resolvedPhone = ov?.phoneDisplay || base.phoneDisplay;
  const phoneDigits = resolvedPhone.replace(/[^\d+]/g, '');
  return {
    ...base,
    fullName: ov?.fullName || base.fullName,
    headlinePitch: ov?.headlinePitch || base.headlinePitch,
    yearsExperience:
      typeof ov?.yearsExperience === 'number'
        ? ov.yearsExperience
        : base.yearsExperience,
    phoneDisplay: resolvedPhone,
    phoneHref: phoneDigits ? `tel:${phoneDigits}` : base.phoneHref,
    lineId: ov?.lineId || base.lineId,
    email: ov?.email || base.email,
    customResumeDataUrl: state.customResumeDataUrl,
    customResumeFileName: state.customResumeFileName,
  };
}
