import { validateSafeExternalUrl } from './marketplaceMatcher';
import { resolveDeepLinkContext } from './unifiedBridge';
import type {
  DisciplineBlockConfig,
  SpecialToolSlotConfig,
  TriageDisciplineCode,
  VisionHubConfig,
} from '../types/engineering';

export const ALL_TRIAGE_DISCIPLINES: TriageDisciplineCode[] = [
  'MEP',
  'MECH_PIPING',
  'CIVIL_NET',
  'PCB',
  'EV_AUTO',
];

export const DEFAULT_DISCIPLINE_BLOCKS: Record<TriageDisciplineCode, DisciplineBlockConfig> = {
  MEP: {
    code: 'MEP',
    titleTh: 'ไฟฟ้าอาคาร & ตู้คอนโทรล (MEP)',
    subtitleTh: 'ตู้ MDB/DB/Control, จุดร้อน, เบรกเกอร์, คอนแทคเตอร์, โอเวอร์โหลด และ Single-Line Diagram',
    safetyWarningTh:
      'ตัดไฟเมน ล็อกกุญแจ LOTO และใช้มัลติมิเตอร์วัดไฟ 220V–380V ยืนยัน 0V (Test-Before-Touch) ก่อนแตะสายไฟ บัสบาร์ หรือขั้วต่อทุกครั้ง',
    diagramGuideTh:
      'ถ่ายภาพหน้าตู้ให้เห็นแนวสายเข้า-ออกครบ หากเป็นตู้คอนโทรลควรแนบภาพซูมเนมเพลตเบรกเกอร์/คอนแทคเตอร์ หรือแผ่น Single-Line & Control Diagram ที่ฝาตู้เพิ่มอีก 1 รูป',
    suggestedQuestions: [
      'ตรวจสอบจุดร้อน รอยไหม้ การขันขั้วสาย และสภาพเบรกเกอร์/คอนแทคเตอร์/โอเวอร์โหลดในภาพ',
      'อธิบายการทำงานของวงจร Single-Line / Control Diagram และไล่สายทีละเส้น',
      'ชี้จุดจิ้มมัลติมิเตอร์/แคลมป์มิเตอร์เพื่อเช็กอาการทริปหรือไฟไม่เข้าโหลด',
      'สรุปพิกัดกระแส/แรงดันจากข้อความที่อ่านได้เพื่อเทียบหาอะไหล่เบรกเกอร์หรือคอนแทคเตอร์',
    ],
    specialTool: {
      enabled: true,
      slotTitle: 'ช่องเครื่องมือพิเศษ MEP — คำนวณโหลด/ขนาดสาย/เบรกเกอร์ & ไล่วงจร',
      slotDescription:
        'รองรับตัวช่วยคำนวณกระแสโหลด 1 เฟส/3 เฟส แรงดันตก ขนาดเบรกเกอร์ หรือเชื่อมต่อเว็บแอปไล่วงจรไฟฟ้าเสริมในอนาคต',
      buttonLabel: 'เปิดเครื่องมือคำนวณไฟฟ้า MEP',
      toolUrl: 'internal:calculator',
      queryParamCode: 'part',
      queryParamSymptom: 'symptom',
      queryParamContext: 'context',
      statusNote: 'เชื่อมกับโมดูลคำนวณวิศวกรรมในแอป (แอดมินเปลี่ยนเป็นลิงก์เว็บแอปเสริมได้)',
    },
  },
  MECH_PIPING: {
    code: 'MECH_PIPING',
    titleTh: 'เครื่องกล & ท่อ (MECH_PIPING)',
    subtitleTh: 'ปั๊มน้ำ, วาล์ว, แนวท่อ, จุดรองรับ, การรั่วซึม, การสั่น และผังท่อ P&ID',
    safetyWarningTh:
      'ปิดวาล์วแยกท่อ ระบายแรงดันคงค้างในท่อ/ปั๊ม/ชิลเลอร์เป็น 0 bar ล็อกสวิตช์มอเตอร์ขับ และระวังน้ำร้อน ไอน้ำ หรือสารทำความเย็นก่อนถอดชิ้นส่วน',
    diagramGuideTh:
      'ถ่ายให้เห็นทิศทางไหลของท่อ ตำแหน่งวาล์ว เช็กวาล์ว เกจวัดแรงดัน และแนบภาพซูมเนมเพลตปั๊มหรือขนาดท่อ/หน้าแปลน (DN/PN/PSI) เพื่อเทียบสเปกได้ตรงรุ่น',
    suggestedQuestions: [
      'ตรวจสอบจุดรั่วซึม การสั่นผิดปกติ จุดรองรับท่อ และตำแหน่งวาล์ว/เช็กวาล์วในภาพ',
      'อ่านผังท่อ P&ID / ลำดับการทำงานของชุดปั๊มน้ำ วาล์ว และระบบปรับอากาศ-น้ำ',
      'ชี้จุดตรวจวัดแรงดัน เกจ อัตราไหล และอาการเสียเบื้องต้นของปั๊มหรือวาล์ว',
      'เทียบสเปกวาล์ว ปั๊ม เกจวัดแรงดัน หรือแมคคานิคอลซีลตามขนาดและมาตรฐานที่อ่านได้',
    ],
    specialTool: {
      enabled: true,
      slotTitle: 'ช่องเครื่องมือพิเศษเครื่องกล/ท่อ — เทียบขนาดท่อ/อัตราไหล/เฮดปั๊ม/หน้าแปลน',
      slotDescription:
        'รองรับตัวช่วยคำนวณอัตราไหล แรงดัน แรงบิดมอเตอร์ Superheat/Subcooling หรือเชื่อมเว็บแอปคำนวณเฮดปั๊มและหน้าแปลนเสริม',
      buttonLabel: 'เปิดเครื่องมือคำนวณท่อ & ปั๊ม',
      toolUrl: 'internal:calculator',
      queryParamCode: 'spec',
      queryParamSymptom: 'symptom',
      queryParamContext: 'context',
      statusNote: 'เชื่อมกับเครื่องคำนวณท่อ/ปั๊ม/HVAC ในแอป (แอดมินตั้งลิงก์เว็บแอปเสริมได้)',
    },
  },
  CIVIL_NET: {
    code: 'CIVIL_NET',
    titleTh: 'โยธา & เครือข่าย (CIVIL_NET)',
    subtitleTh: 'รอยร้าวผนัง/พื้น/คาน/เสา, คราบน้ำ/ความชื้น, บ่อพัก และแนวเดินสาย LAN/Fiber/CCTV',
    safetyWarningTh:
      'ตรวจความแข็งแรงพื้น/โครงสร้างและจุดยึดก่อนทำงานที่สูง ตัดไฟ PoE/UPS ก่อนถอดอุปกรณ์แร็ค และตรวจแนวสายไฟฝังผนังก่อนเจาะหรือสกัดทุกครั้ง',
    diagramGuideTh:
      'สำหรับรอยร้าวให้ถ่ายทั้งภาพมุมกว้างเทียบตำแหน่งเสา/คาน และภาพซูมวางเทียบไม้บรรทัดหรือเหรียญ ส่วนงานเครือข่ายให้ถ่ายป้ายพอร์ต Patch Panel / จุดเข้าหัวสายให้ชัด',
    suggestedQuestions: [
      'ประเมินลักษณะรอยร้าวผนัง/พื้น/คาน/เสา หรือคราบน้ำความชื้นว่าเสี่ยงโครงสร้างหรือไม่',
      'วิเคราะห์แนวเดินสายเครือข่าย จุดเข้าหัวสาย LAN/Fiber/CCTV และผังการเชื่อมต่อ',
      'แนะนำวิธีตรวจเช็กต้นตอความชื้น/การรั่วซึม หรือขั้นตอนเทสต์สายสัญญาณหน้างาน',
      'เทียบสเปกวัสดุซ่อมรอยร้าว กันซึม หรืออุปกรณ์เดินสาย/หัวต่อที่เหมาะสม',
    ],
    specialTool: {
      enabled: true,
      slotTitle: 'ช่องเครื่องมือพิเศษโยธา/เครือข่าย — บันทึกเฝ้าระวังรอยร้าว-ความชื้น & เช็กแนวสาย',
      slotDescription:
        'รองรับการเปิดใบงานบันทึกจุดเฝ้าระวังรอยร้าว-ความชื้นรายรอบ หรือเชื่อมต่อเว็บแอปตรวจสอบเครือข่าย/ผังอาคารในอนาคต',
      buttonLabel: 'เปิดบันทึกเฝ้าระวัง / รายงานตรวจสอบ',
      toolUrl: 'internal:maintenance-reports',
      queryParamCode: 'tag',
      queryParamSymptom: 'symptom',
      queryParamContext: 'context',
      statusNote: 'เชื่อมกับระบบบันทึกใบงานตรวจสอบอาคาร (แอดมินตั้งลิงก์เครื่องมือเสริมได้)',
    },
  },
  PCB: {
    code: 'PCB',
    titleTh: 'อิเล็กทรอนิกส์ & บอร์ด (PCB)',
    subtitleTh: 'บอร์ดคอนโทรลอุปกรณ์อาคาร, จุดไหม้, คาปาซิเตอร์บวม, ขั้วต่อ, จุดวัดสัญญาณ และรหัสชิ้นส่วน',
    safetyWarningTh:
      'ปลดปลั๊กไฟ AC/DC คายประจุตัวเก็บประจุไฟแรงสูง (HV Capacitor) วัดแรงดันตกค้างด้วยมิเตอร์ให้ต่ำกว่า 5V และสวมสายรัดป้องกันไฟฟ้าสถิต (ESD) ก่อนจับบอร์ด',
    diagramGuideTh:
      'ถ่ายหน้าตรงแสงสม่ำเสมอไม่สะท้อนแฟลชลงบนตัว IC/ฟิวส์ และครอปซูมจุดที่มีรอยไหม้ คาปาซิเตอร์บวม หรือเบอร์สกรีนบนแผ่น PCB (เช่น R12, C4, U1)',
    suggestedQuestions: [
      'ตรวจหาจุดไหม้ คาปาซิเตอร์บวม ฟิวส์ขาด คราบออกไซด์ และสภาพขั้วต่อบนบอร์ด',
      'ช่วยไล่วงจรภาคจ่ายไฟ/ภาคควบคุมบนบอร์ด และอธิบายหน้าที่โซนต่างๆ',
      'ชี้จุดวัดแรงดันไฟเลี้ยงและสัญญาณด้วยมัลติมิเตอร์เพื่อแยกจุดเสียบน PCB',
      'ถอดรหัสชิ้นส่วนที่อ่านได้จากภาพ (IC/รีเลย์/ไดโอด/C) เพื่อเทียบสเปกอะไหล่ทดแทน',
    ],
    specialTool: {
      enabled: true,
      slotTitle: 'ช่องเครื่องมือพิเศษ PCB — ถอดรหัสชิ้นส่วน/ค่าอุปกรณ์/จุดวัด & เทียบอะไหล่',
      slotDescription:
        'รองรับการส่งรหัสชิ้นส่วนที่อ่านได้จากภาพไปค้นหาอะไหล่เทียบในร้าน หรือเชื่อมต่อเว็บแอปถอดรหัส SMD/Datasheet เสริมในอนาคต',
      buttonLabel: 'ค้นหาอะไหล่บอร์ดจากรหัส OCR',
      toolUrl: 'internal:shop',
      queryParamCode: 'code',
      queryParamSymptom: 'symptom',
      queryParamContext: 'context',
      statusNote: 'ส่งรหัส OCR ไปค้นหาอะไหล่ใน /shop (แอดมินตั้งลิงก์เว็บแอปถอดรหัส SMD ได้)',
    },
  },
  EV_AUTO: {
    code: 'EV_AUTO',
    titleTh: 'ยานยนต์ & สแกนเนอร์ OBD2 มอเตอร์ไซค์ (EV_AUTO)',
    subtitleTh: 'ระบบไฟยานยนต์/EV Charger และเชื่อมต่อเว็บแอปสแกนเนอร์ OBD2 ของมอเตอร์ไซค์',
    safetyWarningTh:
      'ปิดสวิตช์กุญแจ ถอดขั้วลบแบตเตอรี่ 12V (-) ก่อนถอดปลั๊กเซนเซอร์หรือ ECU และห้ามแตะสายไฟสีส้มแรงดันสูง HV (300V–800V) ในรถ EV/EV Charger โดยไม่มีการปลด Service Plug และอุปกรณ์ฉนวน',
    diagramGuideTh:
      'ถ่ายปลั๊กขั้วต่อ OBD2/DLC สีสายไฟ รหัสโค้ดบนหน้าจอสแกนเนอร์ หรือหน้าปัดไฟเครื่องโชว์ให้คมชัด หากถ่ายในที่มืดให้เปิดแฟลชช่วยเพื่อให้เห็นสีสายชัดเจน',
    suggestedQuestions: [
      'อ่านรหัสผิดปกติ (OBD2 DTC / ไฟกะพริบ) จากภาพและวิเคราะห์สาเหตุเบื้องต้นของมอเตอร์ไซค์/ยานยนต์',
      'อธิบายผังปลั๊ก OBD2 / สายไฟเซนเซอร์ / รีเลย์ และไล่สายไฟจากภาพ',
      'ชี้จุดวัดไฟแบต 12V แรงดันเซนเซอร์ และขั้นตอนเตรียมเชื่อมต่อสแกนเนอร์ OBD2 มอเตอร์ไซค์',
      'สรุปรหัสอะไหล่เซนเซอร์ หัวฉีด คอยล์ หรืออุปกรณ์ EV Charger เพื่อหาอะไหล่เทียบ',
    ],
    specialTool: {
      enabled: true,
      slotTitle: 'เชื่อมต่อเว็บแอปสแกนเนอร์ OBD2 มอเตอร์ไซค์',
      slotDescription:
        'ส่งรหัส DTC / ข้อความที่อ่านได้จากภาพ อาการ และบริบทงานต่อไปยังเว็บแอปสแกนเนอร์ OBD2 มอเตอร์ไซค์ได้ในปุ่มเดียว (แอดมินตั้ง URL และพารามิเตอร์ได้ใน /admin)',
      buttonLabel: 'เปิดเว็บแอปสแกนเนอร์ OBD2 มอเตอร์ไซค์',
      toolUrl: '',
      queryParamCode: 'dtc',
      queryParamSymptom: 'symptom',
      queryParamContext: 'context',
      statusNote:
        'พร้อมเชื่อมต่อ — แอดมินสามารถใส่ URL เว็บแอปสแกนเนอร์ OBD2 มอเตอร์ไซค์และชื่อพารามิเตอร์ได้ที่หน้า /admin > บล็อคข้อความ & เครื่องมือ 5 สาขา',
    },
  },
};

export const DEFAULT_VISION_HUB_CONFIG: VisionHubConfig = {
  settingId: 'vision_hub',
  hubTitleTh: 'ศูนย์วิเคราะห์ภาพหน้างาน 5 สาขา (Unified Camera & Mode Hub)',
  hubSubtitleTh:
    'ถ่ายภาพสดด้วยกล้องหลังหรือเลือกจากคลังภาพ ย่อภาพอัตโนมัติไม่เกิน 1600px ตรวจคุณภาพภาพ + อ่านรหัส OCR + เลือกคำถามแนะนำก่อนวิเคราะห์เชิงลึก',
  photoGuideTh:
    'คำแนะนำการถ่ายภาพหน้างาน: ควรถ่าย 1 ภาพมุมกว้างให้เห็นบริบทตู้/ท่อ/โครงสร้าง และเพิ่ม 1 ภาพซูมใกล้ที่ป้ายเนมเพลต รหัสอุปกรณ์ หรือขั้วต่อสาย หากตู้มืดให้เปิดแฟลชช่วย',
  diagramGuideGeneralTh:
    'คำแนะนำการอ่านไดอะแกรม: วางกล้องขนานกับกระดาษหรือฝาตู้ หลีกเลี่ยงเงาบังตัวอักษร หากผังมีขนาดใหญ่ให้ใช้ปุ่ม "ครอปเฉพาะจุด" แยกเป็นโซนเพื่อให้ AI ไล่สายได้แม่นยำขึ้น',
  qualityGateNoteTh:
    'ระบบจะตรวจคุณภาพภาพเบื้องต้น (เบลอ / มืด / ถ่ายไกล) และอ่านข้อความ OCR ก่อนเสนอคำถามแนะนำ โดยยังไม่สรุปขั้นตอนซ่อมเชิงลึกจนกว่าคุณจะเลือกหรือยืนยันคำถาม',
  branches: DEFAULT_DISCIPLINE_BLOCKS,
  updatedBy: '',
};

/**
 * Deeply merges persisted Firestore Admin VisionHubConfig with hardcoded defaults
 * so missing fields or older documents always degrade safely with valid Thai copy.
 */
export function mergeVisionHubConfig(
  incoming?: Partial<VisionHubConfig> | null
): VisionHubConfig {
  const safeBranches = {} as Record<TriageDisciplineCode, DisciplineBlockConfig>;

  for (const code of ALL_TRIAGE_DISCIPLINES) {
    const def = DEFAULT_DISCIPLINE_BLOCKS[code];
    const inc = incoming?.branches?.[code];
    const incTool = inc?.specialTool;

    const cleanQuestions = Array.isArray(inc?.suggestedQuestions)
      ? inc.suggestedQuestions
          .filter((q): q is string => typeof q === 'string' && q.trim().length > 0)
          .map((q) => q.trim().slice(0, 300))
          .slice(0, 15)
      : def.suggestedQuestions;

    safeBranches[code] = {
      code,
      titleTh: (inc?.titleTh || '').trim() || def.titleTh,
      subtitleTh: (inc?.subtitleTh || '').trim() || def.subtitleTh,
      safetyWarningTh: (inc?.safetyWarningTh || '').trim() || def.safetyWarningTh,
      diagramGuideTh: (inc?.diagramGuideTh || '').trim() || def.diagramGuideTh,
      suggestedQuestions: cleanQuestions.length > 0 ? cleanQuestions : def.suggestedQuestions,
      specialTool: {
        enabled: typeof incTool?.enabled === 'boolean' ? incTool.enabled : def.specialTool.enabled,
        slotTitle: (incTool?.slotTitle || '').trim() || def.specialTool.slotTitle,
        slotDescription: (incTool?.slotDescription || '').trim() || def.specialTool.slotDescription,
        buttonLabel: (incTool?.buttonLabel || '').trim() || def.specialTool.buttonLabel,
        toolUrl: typeof incTool?.toolUrl === 'string' ? incTool.toolUrl.trim() : def.specialTool.toolUrl,
        queryParamCode:
          (incTool?.queryParamCode || '').trim() || def.specialTool.queryParamCode || 'code',
        queryParamSymptom:
          (incTool?.queryParamSymptom || '').trim() || def.specialTool.queryParamSymptom || 'symptom',
        queryParamContext:
          (incTool?.queryParamContext || '').trim() || def.specialTool.queryParamContext || 'context',
        statusNote:
          typeof incTool?.statusNote === 'string' && incTool.statusNote.trim()
            ? incTool.statusNote.trim()
            : def.specialTool.statusNote,
      },
    };
  }

  return {
    settingId: 'vision_hub',
    hubTitleTh: (incoming?.hubTitleTh || '').trim() || DEFAULT_VISION_HUB_CONFIG.hubTitleTh,
    hubSubtitleTh: (incoming?.hubSubtitleTh || '').trim() || DEFAULT_VISION_HUB_CONFIG.hubSubtitleTh,
    photoGuideTh: (incoming?.photoGuideTh || '').trim() || DEFAULT_VISION_HUB_CONFIG.photoGuideTh,
    diagramGuideGeneralTh:
      (incoming?.diagramGuideGeneralTh || '').trim() ||
      DEFAULT_VISION_HUB_CONFIG.diagramGuideGeneralTh,
    qualityGateNoteTh:
      (incoming?.qualityGateNoteTh || '').trim() || DEFAULT_VISION_HUB_CONFIG.qualityGateNoteTh,
    branches: safeBranches,
    updatedBy: incoming?.updatedBy || '',
    updatedAt: incoming?.updatedAt,
  };
}

/**
 * Extracts OBD2 Diagnostic Trouble Codes (e.g. P0105, C0035, B1201, U0100) from OCR/symptom text.
 */
export function extractObd2CodesFromText(texts: string[]): string[] {
  const regex = /\b([PCBU][0-3][0-9A-F]{3})\b/gi;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of texts) {
    if (!raw) continue;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(raw)) !== null) {
      const code = match[1].toUpperCase();
      if (!seen.has(code)) {
        seen.add(code);
        out.push(code);
      }
    }
  }
  return out;
}

export interface SpecialToolLaunchResult {
  kind: 'internal' | 'external' | 'unconfigured' | 'invalid';
  internalTarget?: 'calculator' | 'shop' | 'maintenance-reports' | 'diagram-generator';
  url?: string;
  reason?: string;
}

/**
 * Safely builds a Special Tool launch URL (internal EngHelper module or external web app such as
 * the OBD2 Motorcycle Scanner) with encoded code/symptom/context query parameters.
 */
export function buildSpecialToolLaunchUrl(
  tool: SpecialToolSlotConfig,
  payload: {
    code?: string;
    symptom?: string;
    context?: string;
    discipline?: TriageDisciplineCode;
  }
): SpecialToolLaunchResult {
  const rawUrl = (tool.toolUrl || '').trim();
  if (!rawUrl) {
    return {
      kind: 'unconfigured',
      reason: 'ยังไม่ได้ตั้งค่าลิงก์เว็บแอปเสริม (แอดมินสามารถตั้ง URL ได้ที่หน้า /admin)',
    };
  }

  if (rawUrl.startsWith('internal:')) {
    const target = rawUrl.slice('internal:'.length).trim();
    if (
      target === 'calculator' ||
      target === 'shop' ||
      target === 'maintenance-reports' ||
      target === 'diagram-generator'
    ) {
      return { kind: 'internal', internalTarget: target };
    }
    return { kind: 'invalid', reason: `ไม่พบโมดูลภายในชื่อ "${target}"` };
  }

  const check = validateSafeExternalUrl(rawUrl);
  if (!check.valid) {
    return { kind: 'invalid', reason: check.reason || 'URL เว็บแอปเสริมไม่ปลอดภัยหรือไม่ถูกต้อง' };
  }

  try {
    const url = new URL(rawUrl);
    const codeKey = (tool.queryParamCode || 'code').trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'code';
    const symptomKey =
      (tool.queryParamSymptom || 'symptom').trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'symptom';
    const contextKey =
      (tool.queryParamContext || 'context').trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'context';

    if (payload.code && payload.code.trim()) {
      url.searchParams.set(codeKey, payload.code.trim().slice(0, 120));
    }
    if (payload.symptom && payload.symptom.trim()) {
      url.searchParams.set(symptomKey, payload.symptom.trim().slice(0, 280));
    }
    if (payload.context && payload.context.trim()) {
      url.searchParams.set(contextKey, payload.context.trim().slice(0, 320));
    }
    if (payload.discipline) {
      url.searchParams.set('discipline', payload.discipline);
    }
    const ctx = resolveDeepLinkContext();
    if (ctx.jobId && !url.searchParams.has('job_id')) {
      url.searchParams.set('job_id', ctx.jobId);
    }
    if (ctx.assetId && !url.searchParams.has('asset_id')) {
      url.searchParams.set('asset_id', ctx.assetId);
    }
    if (ctx.assetName && !url.searchParams.has('asset_name')) {
      url.searchParams.set('asset_name', ctx.assetName);
    }
    if (ctx.tenantId && !url.searchParams.has('tenant_id')) {
      url.searchParams.set('tenant_id', ctx.tenantId);
    }
    if (ctx.returnUrl && !url.searchParams.has('return_url')) {
      url.searchParams.set('return_url', ctx.returnUrl);
    }
    url.searchParams.set('source', 'enghelper');

    return { kind: 'external', url: url.toString() };
  } catch {
    return { kind: 'invalid', reason: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
}

/**
 * Combines multiple technician-selected suggested questions and an optional custom question
 * into a structured prompt string for Stage-2 Deep Analysis.
 */
export function combineSelectedQuestions(selectedQuestions: string[], customQuestion: string): string {
  const cleanList = Array.from(
    new Set(selectedQuestions.map((q) => q.trim()).filter(Boolean))
  );
  const cleanCustom = customQuestion.trim();

  if (cleanList.length === 0) return cleanCustom;
  if (cleanList.length === 1 && !cleanCustom) return cleanList[0];

  const lines = cleanList.map((q, idx) => `${idx + 1}. ${q}`);
  if (cleanCustom) {
    lines.push(`เพิ่มเติมจากหน้างาน: ${cleanCustom}`);
  }
  return `กรุณาวิเคราะห์เชิงลึกครอบคลุมหัวข้อต่อไปนี้:\n${lines.join('\n')}`;
}
