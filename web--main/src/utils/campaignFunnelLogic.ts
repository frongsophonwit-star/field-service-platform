import { CaseStudyTrackId } from '../data/beforeAfterCaseStudiesData';
import {
  ONBOARDING_CUSTOM_SERVICES,
  SOLUTION_TIER_PACKAGES,
  SolutionTierId,
} from '../data/solutionPackagesData';
import { DemoSystemSlug, parseDemoSlugFromSearch } from './demoDomainsLogic';

export type CampaignSourceChannel = 'tiktok' | 'youtube' | 'fb' | 'line';
export type CampaignBusinessVertical = 'building' | 'general' | 'auto';
export type CampaignDemoShortcut = 'staff' | 'diag' | 'obd2';
export type LeadTeamSizeBand = '1-5' | '6-15' | '16-30' | '30+';
export type LeadOnboardingNeed = 'NONE' | 'STANDARD_REMOTE' | 'MIGRATION_QR' | 'CUSTOM_DEV';

export const CAMPAIGN_ATTRIBUTION_SESSION_KEY = 'web_main_campaign_attribution_v1';
export const LEAD_SUBMIT_COOLDOWN_MS = 8_000;

const ALLOWED_SOURCES: readonly CampaignSourceChannel[] = ['tiktok', 'youtube', 'fb', 'line'];
const ALLOWED_VERTICALS: readonly CampaignBusinessVertical[] = ['building', 'general', 'auto'];
const ALLOWED_PLANS: readonly SolutionTierId[] = ['starter', 'pro', 'enterprise'];
const ALLOWED_DEMO_SHORTCUTS: readonly CampaignDemoShortcut[] = ['staff', 'diag', 'obd2'];

const SOURCE_ALIASES: Record<string, CampaignSourceChannel> = {
  tiktok: 'tiktok',
  tt: 'tiktok',
  youtube: 'youtube',
  yt: 'youtube',
  fb: 'fb',
  facebook: 'fb',
  line: 'line',
  lineoa: 'line',
};

const SAFE_CAMPAIGN_TAG_REGEX = /^[a-z0-9_-]{2,48}$/i;

export interface CampaignAttribution {
  source: CampaignSourceChannel | null;
  vertical: CampaignBusinessVertical | null;
  plan: SolutionTierId | null;
  demoShortcut: CampaignDemoShortcut | null;
  demoSlug: DemoSystemSlug | null;
  campaignTag: string | null;
  capturedAt: string;
}

export interface CampaignRouteResolution {
  hasCampaignParams: boolean;
  attribution: CampaignAttribution;
  scrollTargetId: 'before-after-cases' | 'solution-pricing' | 'landing-3zones' | null;
  caseStudyTrack: CaseStudyTrackId | 'ALL';
  highlightedTierId: SolutionTierId | null;
  autoOpenDemoSlug: DemoSystemSlug | null;
  headlineTh: string;
}

export interface SessionStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

function stripControlChars(raw: string | null, maxLen = 64): string {
  if (!raw) return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>'"`\\]/g, '')
    .trim()
    .slice(0, maxLen);
}

/**
 * Strictly parses and sanitizes campaign / UTM URL query parameters using
 * explicit finite allowlists. Any untrusted, XSS-like, or unknown value is dropped.
 */
export function parseCampaignFromSearch(search: string): CampaignRouteResolution {
  const query = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(query);

  const rawSource = stripControlChars(params.get('source') || params.get('utm_source'), 32).toLowerCase();
  const source: CampaignSourceChannel | null =
    rawSource && Object.prototype.hasOwnProperty.call(SOURCE_ALIASES, rawSource)
      ? SOURCE_ALIASES[rawSource]
      : null;

  const rawVertical = stripControlChars(params.get('vertical'), 32).toLowerCase();
  const vertical: CampaignBusinessVertical | null = ALLOWED_VERTICALS.includes(
    rawVertical as CampaignBusinessVertical
  )
    ? (rawVertical as CampaignBusinessVertical)
    : null;

  const rawPlan = stripControlChars(params.get('plan'), 32).toLowerCase();
  const plan: SolutionTierId | null = ALLOWED_PLANS.includes(rawPlan as SolutionTierId)
    ? (rawPlan as SolutionTierId)
    : null;

  const rawDemo = stripControlChars(params.get('demo'), 32).toLowerCase();
  let demoShortcut: CampaignDemoShortcut | null = null;
  let demoSlug: DemoSystemSlug | null = null;
  if (ALLOWED_DEMO_SHORTCUTS.includes(rawDemo as CampaignDemoShortcut)) {
    demoShortcut = rawDemo as CampaignDemoShortcut;
    demoSlug = demoShortcut === 'obd2' ? 'motodiag-ecu' : 'galaxy-staff';
  } else {
    demoSlug = parseDemoSlugFromSearch(search);
  }

  const rawCampaign = stripControlChars(
    params.get('campaign') || params.get('utm_campaign'),
    48
  );
  const campaignTag =
    rawCampaign && SAFE_CAMPAIGN_TAG_REGEX.test(rawCampaign) ? rawCampaign : null;

  const hasCampaignParams = Boolean(source || vertical || plan || demoShortcut || campaignTag);

  const caseStudyTrack: CaseStudyTrackId | 'ALL' =
    vertical === 'building'
      ? 'building_staff'
      : vertical === 'general'
        ? 'field_diag'
        : vertical === 'auto'
          ? 'obd2_auto'
          : demoShortcut === 'obd2'
            ? 'obd2_auto'
            : demoShortcut === 'diag'
              ? 'field_diag'
              : 'ALL';

  const highlightedTierId: SolutionTierId | null =
    plan ??
    (vertical === 'auto' || demoShortcut === 'obd2'
      ? 'enterprise'
      : vertical === 'general' || demoShortcut === 'diag'
        ? 'pro'
        : vertical === 'building' || demoShortcut === 'staff'
          ? 'starter'
          : null);

  const scrollTargetId: CampaignRouteResolution['scrollTargetId'] = !hasCampaignParams
    ? null
    : plan && !vertical
      ? 'solution-pricing'
      : vertical || demoShortcut
        ? 'before-after-cases'
        : 'landing-3zones';

  const sourceLabel = source ? getCampaignSourceLabel(source) : 'ลิงก์แคมเปญ';
  const verticalLabel = vertical ? getBusinessVerticalLabel(vertical) : 'ระบบจัดการงานช่างครบวงจร';
  const headlineTh = hasCampaignParams
    ? `ยินดีต้อนรับจาก ${sourceLabel} · คัดโซลูชันและเคสเปรียบเทียบสำหรับ "${verticalLabel}" ไว้ให้แล้ว`
    : '';

  return {
    hasCampaignParams,
    attribution: {
      source,
      vertical,
      plan,
      demoShortcut,
      demoSlug,
      campaignTag,
      capturedAt: new Date().toISOString(),
    },
    scrollTargetId,
    caseStudyTrack,
    highlightedTierId,
    autoOpenDemoSlug: demoSlug,
    headlineTh,
  };
}

export function getCampaignSourceLabel(source: CampaignSourceChannel): string {
  switch (source) {
    case 'tiktok':
      return 'TikTok';
    case 'youtube':
      return 'YouTube';
    case 'fb':
      return 'Facebook';
    case 'line':
      return 'LINE OA';
  }
}

export function getBusinessVerticalLabel(vertical: CampaignBusinessVertical): string {
  switch (vertical) {
    case 'building':
      return 'งานอาคาร / นิติบุคคล / MEP';
    case 'general':
      return 'ทีมช่างบริการ & ซ่อมบำรุงหน้างาน';
    case 'auto':
      return 'อู่ซ่อม / ศูนย์บริการยานยนต์ & ฟลีต';
  }
}

export function saveCampaignAttributionToSession(
  attribution: CampaignAttribution,
  storage?: SessionStorageLike | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;
  if (!store) return;
  try {
    store.setItem(CAMPAIGN_ATTRIBUTION_SESSION_KEY, JSON.stringify(attribution));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

export function loadCampaignAttributionFromSession(
  storage?: SessionStorageLike | null
): CampaignAttribution | null {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;
  if (!store) return null;
  try {
    const raw = store.getItem(CAMPAIGN_ATTRIBUTION_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CampaignAttribution>;
    if (!parsed || typeof parsed !== 'object') return null;

    const source = ALLOWED_SOURCES.includes(parsed.source as CampaignSourceChannel)
      ? (parsed.source as CampaignSourceChannel)
      : null;
    const vertical = ALLOWED_VERTICALS.includes(parsed.vertical as CampaignBusinessVertical)
      ? (parsed.vertical as CampaignBusinessVertical)
      : null;
    const plan = ALLOWED_PLANS.includes(parsed.plan as SolutionTierId)
      ? (parsed.plan as SolutionTierId)
      : null;
    const demoShortcut = ALLOWED_DEMO_SHORTCUTS.includes(
      parsed.demoShortcut as CampaignDemoShortcut
    )
      ? (parsed.demoShortcut as CampaignDemoShortcut)
      : null;
    const campaignTag =
      typeof parsed.campaignTag === 'string' && SAFE_CAMPAIGN_TAG_REGEX.test(parsed.campaignTag)
        ? parsed.campaignTag
        : null;

    if (!source && !vertical && !plan && !demoShortcut && !campaignTag) return null;

    return {
      source,
      vertical,
      plan,
      demoShortcut,
      demoSlug:
        demoShortcut === 'obd2'
          ? 'motodiag-ecu'
          : demoShortcut
            ? 'galaxy-staff'
            : null,
      campaignTag,
      capturedAt:
        typeof parsed.capturedAt === 'string' ? parsed.capturedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function formatAttributionTag(attribution?: CampaignAttribution | null): string {
  if (!attribution) return '';
  const parts: string[] = [];
  if (attribution.source) parts.push(`source=${attribution.source}`);
  if (attribution.vertical) parts.push(`vertical=${attribution.vertical}`);
  if (attribution.plan) parts.push(`plan=${attribution.plan}`);
  if (attribution.demoShortcut) parts.push(`demo=${attribution.demoShortcut}`);
  if (attribution.campaignTag) parts.push(`campaign=${attribution.campaignTag}`);
  return parts.join(' · ');
}

// ============================================================================
// INTELLIGENT PACKAGE RECOMMENDER (SEPARATING PLAN VS ONBOARDING/CUSTOM)
// ============================================================================

export interface LeadQualificationProfile {
  businessVertical: CampaignBusinessVertical;
  teamSizeBand: LeadTeamSizeBand;
  wantFieldDiag: boolean;
  wantObd2: boolean;
  onboardingNeed: LeadOnboardingNeed;
}

export interface PackageRecommendationResult {
  tierId: SolutionTierId;
  tierName: string;
  taglineTh: string;
  monthlyPriceThb: number;
  yearlyPriceThb: number; // 10 months pricing (save 2 months)
  buyoutPriceThb: number;
  onboardingLabelTh: string;
  onboardingPriceDisplayTh: string;
  onboardingEstimatedThb: number;
  reasonTh: string;
}

export function recommendPackageFromLeadProfile(
  profile: LeadQualificationProfile
): PackageRecommendationResult {
  let tierId: SolutionTierId = 'starter';
  let reasonTh = 'ทีมขนาดเริ่มต้น เน้นวางระบบใบงานซ่อม กะ/OT แผน PM และสต็อกอะไหล่ด้วย Core staff-main';

  if (profile.wantObd2 || profile.businessVertical === 'auto' || profile.teamSizeBand === '30+') {
    tierId = 'enterprise';
    reasonTh = profile.wantObd2 || profile.businessVertical === 'auto'
      ? 'รวม Core staff-main + โมดูลวิเคราะห์หน้างาน + โมดูล OBD2 ยานยนต์และรองรับหลายสาขา'
      : 'เหมาะกับองค์กรขนาด 30+ ผู้ใช้งาน รองรับการขยายหลายสาขาและปรับแต่งสิทธิ์ระดับองค์กร';
  } else if (profile.wantFieldDiag || profile.teamSizeBand === '16-30') {
    tierId = 'pro';
    reasonTh = profile.wantFieldDiag
      ? 'รวม Core staff-main พร้อมโมดูลวิเคราะห์ปัญหาหน้างาน (เชื่อมผลตรวจกลับใบงานไม่ต้องพิมพ์ซ้ำ)'
      : 'เหมาะกับทีมช่าง 16–30 คน ที่ต้องการเครื่องมือช่วยวิเคราะห์หน้างานและรายงานสรุปเชิงลึก';
  }

  const tier =
    SOLUTION_TIER_PACKAGES.find((t) => t.id === tierId) ?? SOLUTION_TIER_PACKAGES[0];
  const monthlyPriceThb = tier.monthlyPriceThb ?? 1500;
  const yearlyPriceThb = monthlyPriceThb * 10; // Annual plan = 2 months free
  const buyoutPriceThb = tier.buyoutPriceThb ?? 14900;

  let onboardingLabelTh = 'ยังไม่เลือกบริการติดตั้ง/ปรับแต่งเพิ่มเติม';
  let onboardingPriceDisplayTh = '฿0 (แยกคิดเมื่อต้องการ)';
  let onboardingEstimatedThb = 0;

  if (profile.onboardingNeed === 'STANDARD_REMOTE') {
    const svc = ONBOARDING_CUSTOM_SERVICES.find((s) => s.id === 'onb-standard-remote');
    onboardingLabelTh = 'ติดตั้งระบบออนไลน์ & เชื่อมต่อบัญชีลูกค้า (ONB-01)';
    onboardingPriceDisplayTh = svc?.priceDisplayTh ?? '฿3,500 – 5,500';
    onboardingEstimatedThb = svc?.estimatedBasePriceThb ?? 4500;
  } else if (profile.onboardingNeed === 'MIGRATION_QR') {
    const svc = ONBOARDING_CUSTOM_SERVICES.find((s) => s.id === 'onb-migration-qr');
    onboardingLabelTh = 'ย้ายข้อมูลเดิม & จัดทำป้าย QR Code (ONB-02)';
    onboardingPriceDisplayTh = svc?.priceDisplayTh ?? '฿4,000 – 6,500';
    onboardingEstimatedThb = svc?.estimatedBasePriceThb ?? 5000;
  } else if (profile.onboardingNeed === 'CUSTOM_DEV') {
    const svc = ONBOARDING_CUSTOM_SERVICES.find((s) => s.id === 'onb-custom-dev');
    onboardingLabelTh = 'ปรับแต่งฟีเจอร์เฉพาะองค์กร & เชื่อมต่อระบบ (ONB-03)';
    onboardingPriceDisplayTh = svc?.priceDisplayTh ?? 'ประเมินตามขอบเขตงาน';
    onboardingEstimatedThb = svc?.estimatedBasePriceThb ?? 8500;
  }

  return {
    tierId,
    tierName: tier.name,
    taglineTh: tier.taglineTh,
    monthlyPriceThb,
    yearlyPriceThb,
    buyoutPriceThb,
    onboardingLabelTh,
    onboardingPriceDisplayTh,
    onboardingEstimatedThb,
    reasonTh,
  };
}

// ============================================================================
// LEAD VALIDATION, PDPA CONSENT, RATE-LIMIT COOLDOWN & IDEMPOTENCY KEY
// ============================================================================

export function sanitizeLeadText(raw: string, maxLen = 200): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function validateLeadFormSubmission(input: {
  clientName: string;
  clientContact: string;
  pdpaConsent: boolean;
  lastSubmittedAtMs?: number | null;
  nowMs?: number;
  cooldownMs?: number;
}): { ok: boolean; error?: string; remainingCooldownSec?: number } {
  const cleanName = sanitizeLeadText(input.clientName, 120);
  const cleanContact = sanitizeLeadText(input.clientContact, 120);

  if (cleanName.length < 2) {
    return { ok: false, error: 'กรุณากรอกชื่อผู้ติดต่อ หรือชื่อบริษัท / นิติบุคคลอย่างน้อย 2 ตัวอักษร' };
  }
  if (cleanContact.length < 3) {
    return { ok: false, error: 'กรุณากรอกเบอร์โทรศัพท์ หรือ LINE ID ที่ถูกต้องเพื่อรับการติดต่อกลับ' };
  }
  if (!input.pdpaConsent) {
    return {
      ok: false,
      error: 'กรุณากดยินยอมนโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA) ก่อนส่งคำขอใบเสนอราคา',
    };
  }

  const now = input.nowMs ?? Date.now();
  const cooldown = input.cooldownMs ?? LEAD_SUBMIT_COOLDOWN_MS;
  if (input.lastSubmittedAtMs && now - input.lastSubmittedAtMs < cooldown) {
    const remaining = Math.max(1, Math.ceil((cooldown - (now - input.lastSubmittedAtMs)) / 1000));
    return {
      ok: false,
      remainingCooldownSec: remaining,
      error: `ป้องกันการส่งข้อมูลซ้ำ กรุณารอ ${remaining} วินาทีก่อนส่งคำขออีกครั้ง`,
    };
  }

  return { ok: true };
}

export function buildLeadIdempotencyKey(params: {
  clientContact: string;
  packageName: string;
  vertical: CampaignBusinessVertical;
  sessionBucket?: string;
}): string {
  const cleanContact = sanitizeLeadText(params.clientContact, 48)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 20) || 'contact';
  const cleanPkg = sanitizeLeadText(params.packageName, 36)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 16) || 'pkg';
  const bucket = params.sessionBucket || new Date().toISOString().slice(0, 13); // hourly bucket
  return `lead:${params.vertical}:${cleanPkg}:${cleanContact}:${bucket}`;
}

// ============================================================================
// OWNER / ADMIN CAMPAIGN LINK BUILDER & CTA GENERATOR
// ============================================================================

export interface CampaignLinkBuilderDraft {
  baseUrl: string;
  source: CampaignSourceChannel;
  vertical: CampaignBusinessVertical;
  plan: SolutionTierId;
  demo?: CampaignDemoShortcut | '';
  campaignTag?: string;
}

export interface GeneratedCampaignAsset {
  ok: boolean;
  url?: string;
  ctaCopyTh?: string;
  error?: string;
}

export function buildCampaignLinkAndCta(draft: CampaignLinkBuilderDraft): GeneratedCampaignAsset {
  const trimmedBase = draft.baseUrl.trim();
  if (!trimmedBase || trimmedBase.startsWith('//')) {
    return { ok: false, error: 'URL ปลายทางไม่ถูกต้อง (ห้ามขึ้นต้นด้วย //)' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedBase);
  } catch {
    return { ok: false, error: 'รูปแบบ URL เว็บไซต์ไม่ถูกต้อง กรุณาระบุ https://...' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'อนุญาตเฉพาะ URL แบบ https:// หรือ http:// เท่านั้น' };
  }

  if (!ALLOWED_SOURCES.includes(draft.source)) {
    return { ok: false, error: 'ช่องทางโซเชียล (source) ไม่ถูกต้อง' };
  }
  if (!ALLOWED_VERTICALS.includes(draft.vertical)) {
    return { ok: false, error: 'กลุ่มธุรกิจ (vertical) ไม่ถูกต้อง' };
  }
  if (!ALLOWED_PLANS.includes(draft.plan)) {
    return { ok: false, error: 'แพ็กเกจเป้าหมาย (plan) ไม่ถูกต้อง' };
  }

  parsed.searchParams.set('source', draft.source);
  parsed.searchParams.set('vertical', draft.vertical);
  parsed.searchParams.set('plan', draft.plan);

  if (draft.demo && ALLOWED_DEMO_SHORTCUTS.includes(draft.demo)) {
    parsed.searchParams.set('demo', draft.demo);
  } else {
    parsed.searchParams.delete('demo');
  }

  const cleanTag = stripControlChars(draft.campaignTag || '', 48)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  if (cleanTag.length >= 2) {
    parsed.searchParams.set('campaign', cleanTag);
  } else {
    parsed.searchParams.delete('campaign');
  }

  const finalUrl = parsed.toString();

  const verticalHook =
    draft.vertical === 'building'
      ? 'จัดการใบงานซ่อม กะ/OT แผน PM และคลังอะไหล่ครบในระบบเดียว ลดงานสรุปมือกว่า 90%'
      : draft.vertical === 'general'
        ? 'วิเคราะห์อาการหน้างานจากรูปภาพและจุดเช็กมาตรฐาน แล้วส่งผลเข้าใบงานทันทีไม่ต้องพิมพ์ซ้ำ'
        : 'สแกนโค้ดไฟ MIL/DTC รถมอเตอร์ไซค์และยานยนต์ แนบผลเข้าใบงานพร้อมประวัติรายคันทันที';

  const demoHint =
    draft.demo === 'obd2'
      ? 'กดลิงก์เพื่อเปิดทดลองสแกน OBD2 ได้ทันที'
      : draft.demo === 'staff' || draft.demo === 'diag'
        ? 'กดลิงก์เพื่อทดลองเล่นระบบ staff-main จริง (PIN เดโม: 1234)'
        : 'กดลิงก์เพื่อดูเคสเปรียบเทียบก่อนใช้-หลังใช้ และขอใบเสนอราคา A4 อัตโนมัติ';

  const channelCallout =
    draft.source === 'tiktok'
      ? 'ดูรายละเอียดเพิ่มเติมและทดลองเล่นจริงได้ที่ลิงก์หน้าโปรไฟล์ / ลิงก์นี้:'
      : draft.source === 'youtube'
        ? 'ทดลองใช้งานระบบจริง + คำนวณแพ็กเกจและออกใบเสนอราคา A4 ได้ทันที:'
        : draft.source === 'fb'
          ? 'สนใจวางระบบให้ทีมช่างหรืออู่ของคุณ ทดลองใช้งานและขอใบเสนอราคาเบื้องต้นได้ที่:'
          : 'กดลิงก์ด้านล่างเพื่อเปิดดูเคสตรงสายงานและรับใบเสนอราคาเบื้องต้นได้เลยครับ:';

  const ctaCopyTh = [
    verticalHook,
    demoHint,
    channelCallout,
    finalUrl,
  ].join('\n');

  return { ok: true, url: finalUrl, ctaCopyTh };
}
