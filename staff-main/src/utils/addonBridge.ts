import type {
  AddonDiagnosticPayload,
  AddonSourceApp,
  GranularPermissions,
  IndustryType,
  PackageTier,
  UserAccessRole,
} from '../types';
import { normalizeGranularPermissions } from './enterpriseLogic';
import { safeJsonParse } from './safeStorage';

export type { AddonDiagnosticPayload, AddonSourceApp, PackageTier };

export interface AddonFeatureFlags {
  tier: PackageTier;
  enghelper: boolean;
  obd2: boolean;
  anyEnabled: boolean;
}

export interface EffectiveAddonAccess extends AddonFeatureFlags {
  packageAllowsEngHelper: boolean;
  packageAllowsObd2: boolean;
  roleAllowsEngHelper: boolean;
  roleAllowsObd2: boolean;
  engHelperBlockedReason?: string;
  obd2BlockedReason?: string;
}

export interface AddonDeepLinkParams {
  jobId: string;
  assetId?: string;
  assetName?: string;
  tenantId?: string;
  category?: string;
  returnUrl?: string;
  baseUrl?: string;
  industryType?: IndustryType;
  templateId?: string;
}

export type AddonJsonParseResult =
  | { ok: true; payload: AddonDiagnosticPayload }
  | { ok: false; error: string };

export const PACKAGE_TIER_STORAGE_KEY = 'galaxy_package_tier';

export const ADDON_PACKAGE_FLAGS: Record<PackageTier, { enghelper: boolean; obd2: boolean }> = {
  starter: { enghelper: false, obd2: false },
  pro: { enghelper: true, obd2: false },
  enterprise: { enghelper: true, obd2: true },
};

const DEFAULT_ADDON_BASE_URLS: Record<AddonSourceApp, string> = {
  enghelper: 'https://enghelper.galaxyservice.app/diagnose',
  obd2: 'https://obd2.galaxyservice.app/scan',
};

const ADDON_QUERY_KEYS = [
  'addon_payload',
  'source_app',
  'sourceApp',
  'job_id',
  'jobId',
  'summary',
  'dtc_codes',
  'dtcCodes',
  'recommended_parts',
  'recommendedParts',
  'timestamp',
  'report_url',
  'reportUrl',
  'industry_type',
  'industryType',
  'template_id',
  'templateId',
] as const;

const VALID_TIERS: ReadonlySet<string> = new Set(['starter', 'pro', 'enterprise']);

function normalizeAddonSourceApp(raw: unknown): AddonSourceApp | null {
  const cleaned = String(raw ?? '').trim().toLowerCase();
  if (cleaned === 'enghelper' || cleaned === 'field_diag' || cleaned === 'field-diag' || cleaned === 'fielddiag') {
    return 'enghelper';
  }
  if (cleaned === 'obd2' || cleaned === 'obd2_scanner' || cleaned === 'obd2-scanner' || cleaned === 'scanner') {
    return 'obd2';
  }
  return null;
}

function readViteEnv(key: string): string | undefined {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const val = env?.[key];
    return typeof val === 'string' && val.trim() ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function normalizePackageTier(value?: string | null): PackageTier | null {
  if (!value) return null;
  const cleaned = value.trim().toLowerCase();
  return VALID_TIERS.has(cleaned) ? (cleaned as PackageTier) : null;
}

/**
 * Resolves the active package tier for add-on feature flags.
 * Precedence: explicit prop override -> URL ?plan= -> localStorage('galaxy_package_tier') -> VITE_APP_PACKAGE_TIER -> 'enterprise'.
 */
export function getActivePackageTier(override?: PackageTier | null): PackageTier {
  const fromOverride = normalizePackageTier(override);
  if (fromOverride) return fromOverride;

  if (typeof window !== 'undefined') {
    try {
      const fromQuery = normalizePackageTier(new URLSearchParams(window.location.search).get('plan'));
      if (fromQuery) return fromQuery;
    } catch {
      // ignore URL parse error
    }
    try {
      const fromStorage = normalizePackageTier(window.localStorage.getItem(PACKAGE_TIER_STORAGE_KEY));
      if (fromStorage) return fromStorage;
    } catch {
      // ignore storage access error
    }
  }

  const fromEnv = normalizePackageTier(readViteEnv('VITE_APP_PACKAGE_TIER'));
  if (fromEnv) return fromEnv;

  return 'enterprise';
}

export const PACKAGE_TIER_META: Record<
  PackageTier,
  { label: string; badge: string; summary: string; modulesLabel: string }
> = {
  starter: {
    label: 'Starter',
    badge: 'พื้นฐาน',
    summary: 'ระบบงานซ่อม คลังอะไหล่ กะทำงาน และรายงานหลัก (ยังไม่รวมโมดูลเสริม)',
    modulesLabel: 'เฉพาะระบบหลัก',
  },
  pro: {
    label: 'Pro',
    badge: 'ทีมช่างมืออาชีพ',
    summary: 'เปิดใช้โมดูลวิเคราะห์ปัญหาหน้างาน (EngHelper) เพิ่มเติมจากระบบหลัก',
    modulesLabel: 'ระบบหลัก + วิเคราะห์หน้างาน',
  },
  enterprise: {
    label: 'Enterprise',
    badge: 'ครบทุกโมดูล',
    summary: 'เปิดใช้ครบทั้งโมดูลวิเคราะห์ปัญหาหน้างาน (EngHelper) และสแกน OBD2',
    modulesLabel: 'ระบบหลัก + วิเคราะห์หน้างาน + OBD2',
  },
};

export function getAddonFeatureFlags(tierOverride?: PackageTier | null): AddonFeatureFlags {
  const tier = getActivePackageTier(tierOverride);
  const flags = ADDON_PACKAGE_FLAGS[tier];
  return {
    tier,
    enghelper: flags.enghelper,
    obd2: flags.obd2,
    anyEnabled: flags.enghelper || flags.obd2,
  };
}

/**
 * Zero-Trust & Least-Privilege resolution for add-on modules:
 * Requires BOTH the organization's package tier AND the user's RBAC role/granular permission.
 */
export function resolveEffectiveAddonAccess(params: {
  packageTier?: PackageTier | null;
  role?: UserAccessRole | null;
  granular?: Partial<GranularPermissions> | null;
}): EffectiveAddonAccess {
  const pkgFlags = getAddonFeatureFlags(params.packageTier);
  const effectiveRole: UserAccessRole =
    params.role === 'Admin' || params.role === 'Dept Head' || params.role === 'Staff'
      ? params.role
      : 'Staff';
  const normalized = normalizeGranularPermissions(params.granular, effectiveRole);

  const packageAllowsEngHelper = pkgFlags.enghelper;
  const packageAllowsObd2 = pkgFlags.obd2;
  const roleAllowsEngHelper = Boolean(normalized.canUseEngHelper);
  const roleAllowsObd2 = Boolean(normalized.canUseObd2);

  const enghelper = packageAllowsEngHelper && roleAllowsEngHelper;
  const obd2 = packageAllowsObd2 && roleAllowsObd2;

  const engHelperBlockedReason = !packageAllowsEngHelper
    ? `แพ็กเกจ ${PACKAGE_TIER_META[pkgFlags.tier].label} ยังไม่เปิดใช้โมดูลวิเคราะห์หน้างาน (รองรับตั้งแต่ Pro ขึ้นไป)`
    : !roleAllowsEngHelper
      ? 'บัญชีนี้ยังไม่ได้รับสิทธิ์ใช้งานโมดูลวิเคราะห์หน้างาน (ติดต่อแอดมิน)'
      : undefined;

  const obd2BlockedReason = !packageAllowsObd2
    ? `แพ็กเกจ ${PACKAGE_TIER_META[pkgFlags.tier].label} ยังไม่เปิดใช้โมดูล OBD2 (รองรับแพ็กเกจ Enterprise)`
    : !roleAllowsObd2
      ? 'บัญชีนี้ยังไม่ได้รับสิทธิ์ใช้งานโมดูล OBD2 (แอดมินสามารถเปิดสิทธิ์รายบุคคลได้ที่เมนูทีมงาน)'
      : undefined;

  return {
    tier: pkgFlags.tier,
    packageAllowsEngHelper,
    packageAllowsObd2,
    roleAllowsEngHelper,
    roleAllowsObd2,
    enghelper,
    obd2,
    anyEnabled: enghelper || obd2,
    engHelperBlockedReason,
    obd2BlockedReason,
  };
}

/**
 * Validates that a URL uses an allowed http: or https: scheme (blocks javascript:, data:, etc.).
 */
export function sanitizeHttpUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function getAddonBaseUrl(sourceApp: AddonSourceApp): string {
  const envKey = sourceApp === 'enghelper' ? 'VITE_ADDON_ENGHELPER_URL' : 'VITE_ADDON_OBD2_URL';
  const configured = sanitizeHttpUrl(readViteEnv(envKey));
  return configured || DEFAULT_ADDON_BASE_URLS[sourceApp];
}

export function getDefaultReturnUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const current = new URL(window.location.href);
    for (const key of ADDON_QUERY_KEYS) {
      current.searchParams.delete(key);
    }
    current.hash = '#staff';
    return current.toString();
  } catch {
    return '';
  }
}

/**
 * Builds a validated Deep Link URL to launch either the Field Diagnostic Helper ('enghelper')
 * or OBD2 Scanner ('obd2') add-on app with job context query parameters.
 */
export function buildAddonDeepLink(
  sourceApp: AddonSourceApp,
  params: AddonDeepLinkParams
): string {
  const safeBase = sanitizeHttpUrl(params.baseUrl) || getAddonBaseUrl(sourceApp);
  const url = new URL(safeBase);

  const jobId = (params.jobId || '').trim().slice(0, 80);
  if (jobId) {
    url.searchParams.set('job_id', jobId);
  }

  const assetId = (params.assetId || '').trim().slice(0, 80);
  if (assetId) {
    url.searchParams.set('asset_id', assetId);
  }

  const assetName = (params.assetName || '').trim().slice(0, 160);
  if (assetName) {
    url.searchParams.set('asset_name', assetName);
  }

  const tenantId = (params.tenantId || '').trim().slice(0, 80);
  if (tenantId) {
    url.searchParams.set('tenant_id', tenantId);
  }

  const category = (params.category || '').trim().slice(0, 120);
  if (category) {
    url.searchParams.set('category', category);
  }

  const industryType = (params.industryType || '').trim();
  if (industryType) {
    url.searchParams.set('industry_type', industryType);
  }
  const templateId = (params.templateId || '').trim().slice(0, 80);
  if (templateId) {
    url.searchParams.set('template_id', templateId);
  }

  const safeReturnUrl = sanitizeHttpUrl(params.returnUrl ?? getDefaultReturnUrl());
  if (safeReturnUrl) {
    url.searchParams.set('return_url', safeReturnUrl);
  }

  return url.toString();
}

function normalizeStringList(input: unknown, maxItems = 30, maxItemLen = 120): string[] | undefined {
  let rawItems: string[] = [];
  if (Array.isArray(input)) {
    rawItems = input.filter((v): v is string => typeof v === 'string');
  } else if (typeof input === 'string' && input.trim()) {
    rawItems = input.split(/[,;\n]+/);
  } else {
    return undefined;
  }

  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of rawItems) {
    const cleaned = item.trim().slice(0, maxItemLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(cleaned);
    if (deduped.length >= maxItems) break;
  }

  return deduped.length > 0 ? deduped : undefined;
}

function normalizePayloadRecord(
  record: Record<string, unknown>,
  fallbackJobId?: string
): AddonJsonParseResult {
  const normalizedSource = normalizeAddonSourceApp(record.sourceApp ?? record.source_app);
  if (!normalizedSource) {
    return {
      ok: false,
      error: 'ค่า sourceApp ไม่ถูกต้อง (รองรับเฉพาะ "enghelper" / "FIELD_DIAG" หรือ "obd2" / "OBD2_SCANNER")',
    };
  }

  const rawJobId = String(record.jobId ?? record.job_id ?? fallbackJobId ?? '').trim().slice(0, 80);
  if (!rawJobId) {
    return {
      ok: false,
      error: 'ไม่พบรหัสใบงาน (jobId) ในข้อมูลผลวิเคราะห์',
    };
  }

  const rawSummary = String(record.summary ?? '').trim().slice(0, 1500);
  if (!rawSummary) {
    return {
      ok: false,
      error: 'ไม่พบข้อความสรุปผลวิเคราะห์ (summary)',
    };
  }

  const dtcCodes = normalizeStringList(record.dtcCodes ?? record.dtc_codes, 25, 32);
  const recommendedParts = normalizeStringList(
    record.recommendedParts ?? record.recommended_parts,
    25,
    120
  );

  const rawReportUrl = record.reportUrl ?? record.report_url;
  const reportUrl = typeof rawReportUrl === 'string' ? sanitizeHttpUrl(rawReportUrl) : undefined;

  const rawTimestamp = String(record.timestamp ?? '').trim().slice(0, 64);
  const timestamp = rawTimestamp || new Date().toISOString();
  const industryType = String(record.industryType ?? record.industry_type ?? '').trim();
  const templateId = String(record.templateId ?? record.template_id ?? '').trim().slice(0, 80);

  const payload: AddonDiagnosticPayload = {
    jobId: rawJobId,
    sourceApp: normalizedSource,
    summary: rawSummary,
    timestamp,
    ...(dtcCodes ? { dtcCodes } : {}),
    ...(recommendedParts ? { recommendedParts } : {}),
    ...(reportUrl ? { reportUrl } : {}),
    ...(industryType ? { industryType: industryType as IndustryType } : {}),
    ...(templateId ? { templateId } : {}),
  };

  return { ok: true, payload };
}

/**
 * Parses an AddonDiagnosticPayload from a pasted JSON string (accepts both camelCase and snake_case keys).
 */
export function parseAddonPayloadFromJson(
  rawJson: string,
  fallbackJobId?: string
): AddonJsonParseResult {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณาวางข้อมูล JSON ผลลัพธ์จากแอปเสริม' };
  }
  if (trimmed.length > 20_000) {
    return { ok: false, error: 'ข้อมูล JSON มีขนาดใหญ่เกินกำหนด (สูงสุด 20 KB)' };
  }

  const parsed = safeJsonParse<unknown>(trimmed, null);
  if (parsed === null) {
    return { ok: false, error: 'รูปแบบ JSON ไม่ถูกต้อง กรุณาตรวจสอบเครื่องหมายปีกกาหรือฟันหนู' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'ข้อมูลผลวิเคราะห์ต้องเป็น JSON Object' };
  }

  return normalizePayloadRecord(parsed as Record<string, unknown>, fallbackJobId);
}

function tryDecodeBase64Json(encoded: string): string | null {
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    if (typeof atob === 'function') {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(padded, 'base64').toString('utf8');
    }
  } catch {
    // Not valid base64
  }
  return null;
}

/**
 * Parses an AddonDiagnosticPayload returned via URL query string (either `?addon_payload=<json|base64>`
 * or flat query parameters `source_app`, `job_id`, `summary`, `dtc_codes`, `recommended_parts`, `report_url`, `timestamp`).
 */
export function parseAddonPayloadFromQuery(searchOrUrl: string): AddonDiagnosticPayload | null {
  if (!searchOrUrl || typeof searchOrUrl !== 'string') return null;

  let params: URLSearchParams;
  try {
    if (/^https?:\/\//i.test(searchOrUrl)) {
      params = new URL(searchOrUrl).searchParams;
    } else {
      const queryPart = searchOrUrl.includes('?') ? searchOrUrl.slice(searchOrUrl.indexOf('?') + 1) : searchOrUrl;
      const beforeHash = queryPart.split('#')[0];
      params = new URLSearchParams(beforeHash);
    }
  } catch {
    return null;
  }

  const encodedPayload = params.get('addon_payload');
  if (encodedPayload) {
    const direct = parseAddonPayloadFromJson(encodedPayload);
    if (direct.ok) return direct.payload;

    const decoded = tryDecodeBase64Json(encodedPayload);
    if (decoded) {
      const fromB64 = parseAddonPayloadFromJson(decoded);
      if (fromB64.ok) return fromB64.payload;
    }
    return null;
  }

  const sourceApp = params.get('source_app') || params.get('sourceApp');
  const jobId = params.get('job_id') || params.get('jobId');
  const summary = params.get('summary');
  if (!sourceApp && !summary) return null;

  const result = normalizePayloadRecord({
    sourceApp,
    jobId,
    summary,
    dtcCodes: params.get('dtc_codes') || params.get('dtcCodes') || undefined,
    recommendedParts: params.get('recommended_parts') || params.get('recommendedParts') || undefined,
    timestamp: params.get('timestamp') || undefined,
    reportUrl: params.get('report_url') || params.get('reportUrl') || undefined,
    industryType: params.get('industry_type') || params.get('industryType') || undefined,
    templateId: params.get('template_id') || params.get('templateId') || undefined,
  });

  return result.ok ? result.payload : null;
}

/**
 * Strips add-on bridge query parameters from the current browser URL without reloading the page.
 */
export function stripAddonQueryParamsFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ADDON_QUERY_KEYS) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(window.history.state, '', next);
    }
  } catch {
    // ignore history errors
  }
}

export function getAddonAppLabel(sourceApp: AddonSourceApp): string {
  return sourceApp === 'obd2' ? 'เช็ก OBD2' : 'วิเคราะห์หน้างาน';
}

/**
 * Formats an AddonDiagnosticPayload into a structured note block for appending to a repair job note.
 */
export function formatAddonDiagnosticNote(payload: AddonDiagnosticPayload): string {
  const header =
    payload.sourceApp === 'obd2'
      ? '[ผลสแกน OBD2]'
      : '[ผลวิเคราะห์หน้างาน]';

  const lines: string[] = [`${header} ${payload.summary}`];
  if (payload.dtcCodes && payload.dtcCodes.length > 0) {
    lines.push(`รหัส DTC: ${payload.dtcCodes.join(', ')}`);
  }
  if (payload.recommendedParts && payload.recommendedParts.length > 0) {
    lines.push(`อะไหล่แนะนำ: ${payload.recommendedParts.join(', ')}`);
  }
  if (payload.reportUrl) {
    lines.push(`รายงานฉบับเต็ม: ${payload.reportUrl}`);
  }
  lines.push(`เวลาบันทึกผล: ${payload.timestamp}`);
  return lines.join(' | ');
}

export function mergeDiagnosticIntoJobNote(
  existingNote: string | undefined,
  payload: AddonDiagnosticPayload
): string {
  const formatted = formatAddonDiagnosticNote(payload);
  const prev = (existingNote || '').trim();
  if (!prev) return formatted;
  if (prev.includes(formatted)) return prev;
  return `${prev}\n${formatted}`;
}
