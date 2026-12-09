import type {
  EngineeringDiscipline,
  ImageQualityStatus,
  ImageTriageResponse,
  TriageDisciplineCode,
} from '../types/engineering';

export const TRIAGE_DISCIPLINE_META: Record<
  TriageDisciplineCode,
  {
    code: TriageDisciplineCode;
    appDiscipline: EngineeringDiscipline;
    thaiLabel: string;
    shortLabel: string;
    buildingContextHint: string;
  }
> = {
  MEP: {
    code: 'MEP',
    appDiscipline: 'MEP',
    thaiLabel: 'ไฟฟ้าอาคาร & ตู้คอนโทรล',
    shortLabel: 'MEP ไฟฟ้าอาคาร',
    buildingContextHint: 'ตู้ไฟ MDB/DB, เบรกเกอร์, มิเตอร์, รีเลย์, คอนแทกเตอร์',
  },
  MECH_PIPING: {
    code: 'MECH_PIPING',
    appDiscipline: 'Mechanical/Piping',
    thaiLabel: 'เครื่องกล & ท่อ / ปั๊ม / วาล์ว / แอร์-น้ำ',
    shortLabel: 'MECH_PIPING เครื่องกล/ท่อ',
    buildingContextHint: 'ปั๊มน้ำ, วาล์ว, ท่อประปา/ดับเพลิง, ชิลเลอร์, AHU/FCU',
  },
  CIVIL_NET: {
    code: 'CIVIL_NET',
    appDiscipline: 'Civil/Network',
    thaiLabel: 'โยธา & เครือข่าย / โครงสร้าง / สัญญาณ',
    shortLabel: 'CIVIL_NET โยธา/เครือข่าย',
    buildingContextHint: 'รอยร้าว, ผนัง/พื้น, ความชื้นรั่วซึม, บ่อพัก, สาย LAN/Fiber/CCTV',
  },
  PCB: {
    code: 'PCB',
    appDiscipline: 'PCB',
    thaiLabel: 'อิเล็กทรอนิกส์ / แผงวงจร / คอนโทรลบอร์ด',
    shortLabel: 'PCB แผงวงจร',
    buildingContextHint: 'บอร์ดควบคุมแอร์, บอร์ดปั๊ม, เพาเวอร์ซัพพลาย, IC/รีเลย์บนบอร์ด',
  },
  EV_AUTO: {
    code: 'EV_AUTO',
    appDiscipline: 'EV/Auto',
    thaiLabel: 'ยานยนต์ / EV Charger / ระบบที่เกี่ยวข้อง',
    shortLabel: 'EV_AUTO ยานยนต์/EV',
    buildingContextHint: 'เครื่องชาร์จ EV ในอาคาร, วงจร 12V/HV, อุปกรณ์ยานยนต์',
  },
};

export const IMAGE_QUALITY_META: Record<
  ImageQualityStatus,
  {
    status: ImageQualityStatus;
    labelTh: string;
    isIssue: boolean;
    defaultAdviceTh: string;
  }
> = {
  ok: {
    status: 'ok',
    labelTh: 'คุณภาพภาพชัดเจน พร้อมวิเคราะห์ต่อ',
    isIssue: false,
    defaultAdviceTh: 'ภาพคมชัดเพียงพอ สามารถเลือกคำถามด้านล่างเพื่อวิเคราะห์เชิงลึกได้ทันที',
  },
  blurry: {
    status: 'blurry',
    labelTh: 'ภาพเบลอ / โฟกัสไม่ชัด',
    isIssue: true,
    defaultAdviceTh: 'กรุณาถ่ายซ้ำให้นิ่งขึ้นหรือแตะโฟกัสที่ป้ายชื่อ/รหัสอุปกรณ์และขั้วสายให้คมชัด',
  },
  dark: {
    status: 'dark',
    labelTh: 'แสงน้อย / ภาพมืดเกินไป',
    isIssue: true,
    defaultAdviceTh: 'กรุณาเปิดแฟลชหรือส่องไฟฉายช่วยเพิ่มแสงบริเวณตู้/อุปกรณ์ แล้วถ่ายใหม่อีกครั้ง',
  },
  too_far: {
    status: 'too_far',
    labelTh: 'ถ่ายไกลเกินไป ไม่เห็นรายละเอียด/รหัส',
    isIssue: true,
    defaultAdviceTh: 'กรุณาขยับกล้องเข้าใกล้หรือใช้ปุ่ม "ครอปเฉพาะจุด" ซูมที่ป้ายเนมเพลตและขั้วต่อให้ชัด',
  },
};

const VALID_DISCIPLINE_CODES = new Set<TriageDisciplineCode>([
  'MEP',
  'MECH_PIPING',
  'CIVIL_NET',
  'PCB',
  'EV_AUTO',
]);

const VALID_QUALITY_STATUSES = new Set<ImageQualityStatus>(['ok', 'blurry', 'dark', 'too_far']);

export function mapTriageCodeToAppDiscipline(code?: string | null): EngineeringDiscipline {
  const normalized = normalizeTriageDisciplineCode(code);
  return TRIAGE_DISCIPLINE_META[normalized].appDiscipline;
}

export function mapAppDisciplineToTriageCode(discipline?: string | null): TriageDisciplineCode {
  return normalizeTriageDisciplineCode(discipline);
}

export function normalizeTriageDisciplineCode(raw?: string | null): TriageDisciplineCode {
  const val = (raw || '').trim().toUpperCase();
  if (VALID_DISCIPLINE_CODES.has(val as TriageDisciplineCode)) {
    return val as TriageDisciplineCode;
  }
  const lower = val.toLowerCase();
  if (lower.includes('mech') || lower.includes('pip') || lower.includes('ปั๊ม') || lower.includes('ท่อ') || lower.includes('เครื่องกล')) {
    return 'MECH_PIPING';
  }
  if (lower.includes('civil') || lower.includes('net') || lower.includes('โยธา') || lower.includes('เครือข่าย') || lower.includes('รอยร้าว')) {
    return 'CIVIL_NET';
  }
  if (lower.includes('pcb') || lower.includes('บอร์ด') || lower.includes('อิเล็กทรอนิกส์') || lower.includes('electronic')) {
    return 'PCB';
  }
  if (lower.includes('ev') || lower.includes('auto') || lower.includes('ยานยนต์') || lower.includes('charger')) {
    return 'EV_AUTO';
  }
  return 'MEP';
}

function dedupeStrings(items: unknown, maxItems: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Normalizes and sanitizes the Stage-1 Triage JSON returned from Gemini
 * so UI components always receive valid enums and bounded clean arrays.
 */
export function normalizeImageTriageResponse(raw: unknown): ImageTriageResponse {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawQuality = (
    obj.image_quality && typeof obj.image_quality === 'object' ? obj.image_quality : {}
  ) as Record<string, unknown>;

  const rawStatus = typeof rawQuality.status === 'string' ? rawQuality.status.trim().toLowerCase() : 'ok';
  const qualityStatus: ImageQualityStatus = VALID_QUALITY_STATUSES.has(rawStatus as ImageQualityStatus)
    ? (rawStatus as ImageQualityStatus)
    : 'ok';

  const adviceTh =
    typeof rawQuality.advice_th === 'string' && rawQuality.advice_th.trim()
      ? rawQuality.advice_th.trim()
      : IMAGE_QUALITY_META[qualityStatus].defaultAdviceTh;

  const primary = normalizeTriageDisciplineCode(
    typeof obj.primary_discipline === 'string' ? obj.primary_discipline : 'MEP'
  );

  const secondaryRaw = Array.isArray(obj.secondary_disciplines) ? obj.secondary_disciplines : [];
  const secondarySet = new Set<TriageDisciplineCode>();
  for (const item of secondaryRaw) {
    if (typeof item !== 'string') continue;
    const code = normalizeTriageDisciplineCode(item);
    if (code !== primary) secondarySet.add(code);
  }

  const ocrText = dedupeStrings(obj.ocr_text, 40);
  const detectedItems = dedupeStrings(obj.detected_items, 20);
  const suggestedQuestions = dedupeStrings(obj.suggested_questions_th, 6);

  const fallbackQuestions: string[] = [
    'อธิบายหลักการทำงานและส่วนประกอบหลักที่เห็นในภาพนี้ทีละจุด',
    'ช่วยตรวจเช็กสาเหตุที่เป็นไปได้และจุดวัดตรวจสอบเบื้องต้นสำหรับช่างอาคาร',
    'ช่วยไล่สาย/เส้นทางระบบและแปลงเป็นแผนผัง Mermaid เพื่อใช้อ้างอิงหน้างาน',
    'ช่วยสรุปสเปกจากข้อความ/รหัสที่อ่านได้เพื่อหาอะไหล่เทียบในร้านค้า',
  ];

  const finalQuestions =
    suggestedQuestions.length >= 4
      ? suggestedQuestions.slice(0, 6)
      : [...suggestedQuestions, ...fallbackQuestions.filter((q) => !suggestedQuestions.includes(q))].slice(
          0,
          4
        );

  return {
    image_quality: {
      status: qualityStatus,
      advice_th: adviceTh,
    },
    primary_discipline: primary,
    secondary_disciplines: Array.from(secondarySet),
    brief_summary_th:
      typeof obj.brief_summary_th === 'string' && obj.brief_summary_th.trim()
        ? obj.brief_summary_th.trim()
        : `ตรวจพบภาพหน้างานในหมวด ${TRIAGE_DISCIPLINE_META[primary].thaiLabel}`,
    detected_items: detectedItems,
    ocr_text: ocrText,
    safety_precheck_th:
      typeof obj.safety_precheck_th === 'string' && obj.safety_precheck_th.trim()
        ? obj.safety_precheck_th.trim()
        : 'ก่อนลงมือตรวจวัดหรือสัมผัสอุปกรณ์ ให้ตัดแหล่งจ่ายไฟ/ปิดวาล์วแรงดันและตรวจสอบความปลอดภัยตามมาตรฐานช่างอาคารก่อนเสมอ',
    suggested_questions_th: finalQuestions,
  };
}
