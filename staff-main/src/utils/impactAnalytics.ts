import type {
  AnonymizedCaseStudyExport,
  ImpactBaselineConfig,
  ImpactMetricsSnapshot,
  PackageTier,
  RepairTicket,
  StockTransaction,
} from '../types';
import { parseRepairTimestampMs } from './repairLogic';

export const DEFAULT_IMPACT_BASELINE: ImpactBaselineConfig = {
  baselineMttrHours: 24,
  baselineAddonAttachRatePct: 0,
  baselineCloseCompletenessPct: 55,
  baselineErrorRatePct: 18,
  industryLabel: 'งานบริการซ่อมบำรุงและวิศวกรรมอาคาร',
};

const MAX_MTTR_HOURS = 720; // 30 days upper bound for realistic baseline
const MIN_MTTR_HOURS = 0.25; // 15 minutes lower bound

/**
 * PDPA Privacy-by-Design PII scrubbing patterns:
 * Removes/masks phone numbers, emails, GPS coordinates, Thai national/tax IDs,
 * Thai vehicle license plates, and personal name prefixes.
 */
const PII_PATTERNS: Array<{ name: string; regex: RegExp; replacement: string }> = [
  {
    name: 'email',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    replacement: '[MASKED_EMAIL]',
  },
  {
    name: 'gps_coords',
    regex:
      /(?:lat(?:itude)?\s*[:=]\s*)?-?\d{1,2}\.\d{3,8}\s*[,/;\s]+\s*(?:lng|lon(?:gitude)?\s*[:=]\s*)?-?\d{1,3}\.\d{3,8}/gi,
    replacement: '[MASKED_GPS]',
  },
  {
    name: 'thai_national_id',
    regex: /\b\d{1}[-\s]?\d{4}[-\s]?\d{5}[-\s]?\d{2}[-\s]?\d{1}\b/g,
    replacement: '[MASKED_ID]',
  },
  {
    name: 'phone',
    regex: /(?:\+66|0)[\s-]?\d{1,2}[\s-]?\d{3}[\s-]?\d{3,4}\b/g,
    replacement: '[MASKED_PHONE]',
  },
  {
    name: 'thai_license_plate',
    regex: /(?:\d?[ก-ฮ]{2}[\s-]?\d{1,4}|\b[7-9]\d-\d{4}\b)/g,
    replacement: '[MASKED_PLATE]',
  },
  {
    name: 'person_prefix',
    regex: /(?:คุณ|นาย|นางสาว|นาง|ดร\.|ช่าง)\s*[ก-๙A-Za-z]{2,30}(?:\s+[ก-๙A-Za-z]{2,30})?/g,
    replacement: '[MASKED_PERSON]',
  },
];

export function scrubPiiText(raw: string | undefined | null, maxLen = 200): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.trim();
  for (const rule of PII_PATTERNS) {
    text = text.replace(rule.regex, rule.replacement);
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Checks whether a string still contains unmasked PII patterns (used as defense-in-depth gate before export).
 */
export function containsUnmaskedPii(text: string): boolean {
  if (!text) return false;
  for (const rule of PII_PATTERNS) {
    rule.regex.lastIndex = 0;
    if (rule.regex.test(text)) {
      rule.regex.lastIndex = 0;
      return true;
    }
    rule.regex.lastIndex = 0;
  }
  return false;
}

export function round1(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10) / 10;
}

/**
 * Safe percentage calculation (0 when denominator <= 0, clamped 0..100).
 */
export function safePercent(numerator: number, denominator: number): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const pct = (Math.max(0, numerator) / denominator) * 100;
  return round1(Math.min(100, Math.max(0, pct)));
}

/**
 * Safe relative reduction percentage: ((baseline - current) / baseline) * 100.
 * Returns null if baseline <= 0 or current is null/invalid (never divides by zero).
 */
export function safeReductionPercent(
  baseline: number,
  current: number | null
): number | null {
  if (
    current === null ||
    !Number.isFinite(baseline) ||
    !Number.isFinite(current) ||
    baseline <= 0 ||
    current < 0
  ) {
    return null;
  }
  return round1(((baseline - current) / baseline) * 100);
}

export type BaselineValidationResult =
  | { ok: true; baseline: ImpactBaselineConfig }
  | { ok: false; error: string };

export function validateAndNormalizeBaseline(
  input: Partial<ImpactBaselineConfig> | undefined | null
): BaselineValidationResult {
  const raw = input || {};
  const mttr =
    raw.baselineMttrHours !== undefined
      ? Number(raw.baselineMttrHours)
      : DEFAULT_IMPACT_BASELINE.baselineMttrHours;
  const addonPct =
    raw.baselineAddonAttachRatePct !== undefined
      ? Number(raw.baselineAddonAttachRatePct)
      : DEFAULT_IMPACT_BASELINE.baselineAddonAttachRatePct;
  const closePct =
    raw.baselineCloseCompletenessPct !== undefined
      ? Number(raw.baselineCloseCompletenessPct)
      : DEFAULT_IMPACT_BASELINE.baselineCloseCompletenessPct;
  const errPct =
    raw.baselineErrorRatePct !== undefined
      ? Number(raw.baselineErrorRatePct)
      : DEFAULT_IMPACT_BASELINE.baselineErrorRatePct;

  if (!Number.isFinite(mttr) || mttr < MIN_MTTR_HOURS || mttr > MAX_MTTR_HOURS) {
    return {
      ok: false,
      error: `เวลาปิดงานเฉลี่ยก่อนใช้ระบบ (MTTR) ต้องอยู่ระหว่าง ${MIN_MTTR_HOURS} ถึง ${MAX_MTTR_HOURS} ชั่วโมง`,
    };
  }
  if (!Number.isFinite(addonPct) || addonPct < 0 || addonPct > 100) {
    return {
      ok: false,
      error: 'อัตราแนบผลวิเคราะห์/OBD2 ก่อนใช้ระบบต้องอยู่ระหว่าง 0 ถึง 100%',
    };
  }
  if (!Number.isFinite(closePct) || closePct < 0 || closePct > 100) {
    return {
      ok: false,
      error: 'ความครบถ้วนหลักฐานปิดงานก่อนใช้ระบบต้องอยู่ระหว่าง 0 ถึง 100%',
    };
  }
  if (!Number.isFinite(errPct) || errPct < 0 || errPct > 100) {
    return {
      ok: false,
      error: 'อัตราความผิดพลาดก่อนใช้ระบบต้องอยู่ระหว่าง 0 ถึง 100%',
    };
  }

  const rawIndustry =
    typeof raw.industryLabel === 'string' && raw.industryLabel.trim()
      ? raw.industryLabel.trim()
      : DEFAULT_IMPACT_BASELINE.industryLabel || 'งานบริการซ่อมบำรุง';
  const cleanedIndustry =
    scrubPiiText(rawIndustry, 120) || DEFAULT_IMPACT_BASELINE.industryLabel || 'งานบริการซ่อมบำรุง';

  return {
    ok: true,
    baseline: {
      baselineMttrHours: round1(mttr),
      baselineAddonAttachRatePct: round1(addonPct),
      baselineCloseCompletenessPct: round1(closePct),
      baselineErrorRatePct: round1(errPct),
      industryLabel: cleanedIndustry,
      ...(raw.updatedAt ? { updatedAt: String(raw.updatedAt).slice(0, 64) } : {}),
      ...(raw.updatedBy ? { updatedBy: String(raw.updatedBy).slice(0, 80) } : {}),
    },
  };
}

export function normalizeBaselineOrDefault(
  input?: Partial<ImpactBaselineConfig> | null
): ImpactBaselineConfig {
  const res = validateAndNormalizeBaseline(input);
  return res.ok ? res.baseline : { ...DEFAULT_IMPACT_BASELINE };
}

function resolveTicketStartMs(ticket: RepairTicket): number | null {
  const createdMs = parseRepairTimestampMs(ticket.timestamp);
  if (createdMs && Number.isFinite(createdMs)) return createdMs;
  const claimedMs = parseRepairTimestampMs(ticket.claimedAt);
  if (claimedMs && Number.isFinite(claimedMs)) return claimedMs;
  return null;
}

function resolveTicketCompletedMs(ticket: RepairTicket): number | null {
  const direct = parseRepairTimestampMs(ticket.completedAt);
  if (direct && Number.isFinite(direct)) return direct;
  const checkout = parseRepairTimestampMs(ticket.gpsCheckOut?.at);
  if (checkout && Number.isFinite(checkout)) return checkout;
  if (Array.isArray(ticket.history)) {
    for (let i = ticket.history.length - 1; i >= 0; i--) {
      const h = ticket.history[i];
      if (h?.status === 'ดำเนินการเสร็จสิ้น') {
        const ms = parseRepairTimestampMs(h.timestamp);
        if (ms && Number.isFinite(ms)) return ms;
      }
    }
  }
  return null;
}

function detectAddonAttachments(ticket: RepairTicket): { engHelper: boolean; obd2: boolean } {
  const structured = Array.isArray(ticket.addonDiagnostics) ? ticket.addonDiagnostics : [];
  const hasStructuredEng = structured.some((d) => d?.sourceApp === 'enghelper');
  const hasStructuredObd2 = structured.some((d) => d?.sourceApp === 'obd2');
  const note = String(ticket.note || '');
  const historyBlob = Array.isArray(ticket.history)
    ? ticket.history.map((h) => String(h.note || '')).join(' ')
    : '';
  const combined = `${note}\n${historyBlob}`;
  return {
    engHelper: hasStructuredEng || /\[ผลวิเคราะห์หน้างาน\]/i.test(combined),
    obd2: hasStructuredObd2 || /\[ผลสแกน\s*OBD2\]/i.test(combined),
  };
}

/**
 * Computes Before vs After operational impact metrics safely.
 * By default (`includeDemo: false`), strictly excludes any ticket marked `is_demo: true`.
 */
export function computeBeforeAfterImpact(
  repairs: RepairTicket[],
  transactions: StockTransaction[] = [],
  baselineInput?: Partial<ImpactBaselineConfig> | null,
  options?: { includeDemo?: boolean }
): ImpactMetricsSnapshot {
  const includeDemo = Boolean(options?.includeDemo);
  const baseline = normalizeBaselineOrDefault(baselineInput);
  const allRepairs = Array.isArray(repairs) ? repairs : [];
  const excludedDemoJobsCount = includeDemo
    ? 0
    : allRepairs.filter((r) => Boolean(r?.is_demo)).length;

  const scopedRepairs = includeDemo
    ? allRepairs.filter((r) => Boolean(r?.is_demo))
    : allRepairs.filter((r) => !r?.is_demo);

  const totalJobs = scopedRepairs.length;
  const closedTickets = scopedRepairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น');
  const closedJobs = closedTickets.length;

  // Build fast lookup of job IDs that have linked OUT stock transactions (excluding voided)
  const partsUsedJobIds = new Set<string>();
  for (const tx of Array.isArray(transactions) ? transactions : []) {
    if (!tx || tx.voidedAt || tx.status === 'VOID' || tx.type !== 'OUT') continue;
    const ref = String(tx.ref || '').trim().toLowerCase();
    if (ref) partsUsedJobIds.add(ref);
  }

  // 1. MTTR / Cycle Time across closed tickets with valid start & completion timestamps
  let mttrHoursSum = 0;
  let mttrSampleSize = 0;
  for (const ticket of closedTickets) {
    const startMs = resolveTicketStartMs(ticket);
    const endMs = resolveTicketCompletedMs(ticket);
    if (startMs === null || endMs === null) continue;
    const diffMs = endMs - startMs;
    if (!Number.isFinite(diffMs) || diffMs <= 0) continue;
    const hours = diffMs / 3_600_000;
    if (hours > MAX_MTTR_HOURS * 2) continue; // Guard corrupted historical dates
    mttrHoursSum += hours;
    mttrSampleSize += 1;
  }
  const currentMttrHours = mttrSampleSize > 0 ? round1(mttrHoursSum / mttrSampleSize) : null;
  const mttrReductionPct = safeReductionPercent(baseline.baselineMttrHours, currentMttrHours);

  // 2. Zero-Retype Add-on Attachment Rate (EngHelper / OBD2)
  let addonAttachedJobs = 0;
  let engHelperAttachedJobs = 0;
  let obd2AttachedJobs = 0;
  for (const ticket of scopedRepairs) {
    const det = detectAddonAttachments(ticket);
    if (det.engHelper) engHelperAttachedJobs += 1;
    if (det.obd2) obd2AttachedJobs += 1;
    if (det.engHelper || det.obd2) addonAttachedJobs += 1;
  }
  const currentAddonAttachRatePct = safePercent(addonAttachedJobs, totalJobs);
  const addonAttachGainPct = round1(
    currentAddonAttachRatePct - baseline.baselineAddonAttachRatePct
  );

  // 3. Closure Completeness (Photo + Signature + Parts/Repair Note) & Error Rate Reduction
  let photoCount = 0;
  let signatureCount = 0;
  let partsOrNoteCount = 0;
  let completenessScoreSum = 0;

  for (const ticket of closedTickets) {
    const hasPhoto = Boolean(
      (Array.isArray(ticket.beforePhotoUrls) && ticket.beforePhotoUrls.some((u) => Boolean(u?.trim()))) ||
        (Array.isArray(ticket.afterPhotoUrls) && ticket.afterPhotoUrls.some((u) => Boolean(u?.trim()))) ||
        (Array.isArray(ticket.imageUrls) && ticket.imageUrls.some((u) => Boolean(u?.trim())))
    );
    const hasSignature = Boolean(
      (ticket.customerSignatureUrl && ticket.customerSignatureUrl.trim()) ||
        (ticket.signedByName && ticket.signedByName.trim())
    );
    const hasPartsOrNote = Boolean(
      partsUsedJobIds.has(ticket.id.trim().toLowerCase()) ||
        (ticket.note && ticket.note.trim().length >= 8)
    );

    if (hasPhoto) photoCount += 1;
    if (hasSignature) signatureCount += 1;
    if (hasPartsOrNote) partsOrNoteCount += 1;

    const jobScore = ((hasPhoto ? 1 : 0) + (hasSignature ? 1 : 0) + (hasPartsOrNote ? 1 : 0)) / 3;
    completenessScoreSum += jobScore * 100;
  }

  const photoEvidenceRatePct = safePercent(photoCount, closedJobs);
  const signatureEvidenceRatePct = safePercent(signatureCount, closedJobs);
  const partsOrNoteEvidenceRatePct = safePercent(partsOrNoteCount, closedJobs);
  const currentCloseCompletenessPct =
    closedJobs > 0 ? round1(completenessScoreSum / closedJobs) : 0;
  const completenessGainPct = round1(
    currentCloseCompletenessPct - baseline.baselineCloseCompletenessPct
  );

  // Error/omission rate derived from missing closure evidence on closed tickets
  const currentErrorRatePct =
    closedJobs > 0 ? round1(Math.max(0, 100 - currentCloseCompletenessPct)) : null;
  const errorRateReductionPct = safeReductionPercent(
    baseline.baselineErrorRatePct,
    currentErrorRatePct
  );

  return {
    datasetMode: includeDemo ? 'SANDBOX_DEMO' : 'PRODUCTION',
    totalJobs,
    closedJobs,
    excludedDemoJobsCount,
    mttrSampleSize,
    currentMttrHours,
    baselineMttrHours: baseline.baselineMttrHours,
    mttrReductionPct,
    addonAttachedJobs,
    engHelperAttachedJobs,
    obd2AttachedJobs,
    currentAddonAttachRatePct,
    baselineAddonAttachRatePct: baseline.baselineAddonAttachRatePct,
    addonAttachGainPct,
    photoEvidenceRatePct,
    signatureEvidenceRatePct,
    partsOrNoteEvidenceRatePct,
    currentCloseCompletenessPct,
    baselineCloseCompletenessPct: baseline.baselineCloseCompletenessPct,
    completenessGainPct,
    currentErrorRatePct,
    baselineErrorRatePct: baseline.baselineErrorRatePct,
    errorRateReductionPct,
    computedAt: new Date().toISOString(),
  };
}

function classifyVolumeTier(
  totalJobs: number
): 'SMALL_1_25' | 'MEDIUM_26_100' | 'LARGE_100_PLUS' | 'NO_DATA' {
  if (totalJobs <= 0) return 'NO_DATA';
  if (totalJobs <= 25) return 'SMALL_1_25';
  if (totalJobs <= 100) return 'MEDIUM_26_100';
  return 'LARGE_100_PLUS';
}

/**
 * PDPA Privacy-by-Design Anonymized Export Builder:
 * Produces a zero-PII Case Study JSON + Summary Card ready for `web--main`.
 * Strictly omits company name, addresses, customer names, phones, GPS coordinates,
 * license plates, technician names, and raw ticket identifiers.
 */
export function buildAnonymizedCaseStudyExport(params: {
  metrics: ImpactMetricsSnapshot;
  baseline: ImpactBaselineConfig;
  packageTier?: PackageTier;
  periodLabel?: string;
}): AnonymizedCaseStudyExport {
  const { metrics, baseline } = params;
  const safeIndustry =
    scrubPiiText(baseline.industryLabel, 120) || DEFAULT_IMPACT_BASELINE.industryLabel!;
  const safePeriod = scrubPiiText(params.periodLabel || 'สรุปผลการใช้งานจริง (Anonymized)', 80);
  const safeTier: PackageTier =
    params.packageTier === 'starter' ||
    params.packageTier === 'pro' ||
    params.packageTier === 'enterprise'
      ? params.packageTier
      : 'enterprise';

  const highlights: string[] = [];
  if (metrics.currentMttrHours !== null && metrics.mttrReductionPct !== null) {
    highlights.push(
      metrics.mttrReductionPct >= 0
        ? `ลดเวลาเฉลี่ยปิดงาน (MTTR) ลง ${metrics.mttrReductionPct}% (จาก ${metrics.baselineMttrHours} ชม. เหลือ ${metrics.currentMttrHours} ชม.)`
        : `เวลาเฉลี่ยปิดงานปัจจุบัน ${metrics.currentMttrHours} ชม. เทียบเกณฑ์ก่อนใช้ระบบ ${metrics.baselineMttrHours} ชม.`
    );
  }
  highlights.push(
    `แนบผลวิเคราะห์หน้างาน/OBD2 เข้าใบงานโดยไม่พิมพ์ซ้ำ ${metrics.currentAddonAttachRatePct}% (${metrics.addonAttachedJobs}/${metrics.totalJobs} ใบงาน)`
  );
  highlights.push(
    `ความครบถ้วนหลักฐานปิดงาน (รูป/ลายเซ็น/อะไหล่) ${metrics.currentCloseCompletenessPct}% (เทียบก่อนใช้ ${metrics.baselineCloseCompletenessPct}%)`
  );
  if (metrics.currentErrorRatePct !== null && metrics.errorRateReductionPct !== null) {
    highlights.push(
      metrics.errorRateReductionPct >= 0
        ? `ลดอัตราข้อมูลตกหล่น/ผิดพลาดลง ${metrics.errorRateReductionPct}% (จาก ${metrics.baselineErrorRatePct}% เหลือ ${metrics.currentErrorRatePct}%)`
        : `อัตราข้อมูลตกหล่นปัจจุบัน ${metrics.currentErrorRatePct}% (เกณฑ์ก่อนใช้ ${metrics.baselineErrorRatePct}%)`
    );
  }

  const scrubbedHighlights = highlights.map((h) => scrubPiiText(h, 240));
  const summaryCardText = [
    `[Case Study — ${safeIndustry}${metrics.datasetMode === 'SANDBOX_DEMO' ? ' · ข้อมูลสาธิต Sandbox' : ''}]`,
    ...scrubbedHighlights.map((h) => `• ${h}`),
    `• ข้อมูลผ่านการลบข้อมูลส่วนบุคคลตามหลัก PDPA 100% (ไม่มีชื่อลูกค้า เบอร์โทร พิกัด หรือทะเบียนรถ)`,
  ].join('\n');

  const exportObj: AnonymizedCaseStudyExport = {
    schemaVersion: 'galaxy-impact-v1',
    privacyCompliance: 'PDPA_ANONYMIZED_NO_PII',
    piiStrippedGuarantee: true,
    isDemoDataset: metrics.datasetMode === 'SANDBOX_DEMO',
    exportedAt: new Date().toISOString(),
    periodLabel: safePeriod,
    organizationProfile: {
      industry: safeIndustry,
      packageTier: safeTier,
      volumeTier: classifyVolumeTier(metrics.totalJobs),
    },
    metrics: {
      sampleClosedJobs: metrics.closedJobs,
      mttrBeforeHours: metrics.baselineMttrHours,
      mttrAfterHours: metrics.currentMttrHours,
      mttrReductionPct: metrics.mttrReductionPct,
      addonAttachBeforePct: metrics.baselineAddonAttachRatePct,
      addonAttachAfterPct: metrics.currentAddonAttachRatePct,
      addonAttachGainPct: metrics.addonAttachGainPct,
      closeCompletenessBeforePct: metrics.baselineCloseCompletenessPct,
      closeCompletenessAfterPct: metrics.currentCloseCompletenessPct,
      completenessGainPct: metrics.completenessGainPct,
      errorRateBeforePct: metrics.baselineErrorRatePct,
      errorRateAfterPct: metrics.currentErrorRatePct,
      errorRateReductionPct: metrics.errorRateReductionPct,
    },
    highlights: scrubbedHighlights,
    summaryCardText: scrubPiiText(summaryCardText, 1200),
  };

  return exportObj;
}
