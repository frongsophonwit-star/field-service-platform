import { PreliminaryPackageContext } from '../components/PreliminaryQuotationModal';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';
import {
  buildSolutionTierQuotationContext,
  SOLUTION_TIER_PACKAGES,
  SolutionBillingDisplay,
  SolutionTierId,
} from './solutionPackagesData';

export type CaseStudyTrackId = 'building_staff' | 'field_diag' | 'obd2_auto';

export type CaseStudyGovernanceStatus = 'SIMULATED_BENCHMARK' | 'ANONYMIZED_PILOT';

export interface BeforeAfterMetricRow {
  id: string;
  labelTh: string;
  labelEn: string;
  beforeTh: string;
  beforeEn: string;
  afterTh: string;
  afterEn: string;
  impactTh: string;
  impactEn: string;
}

export interface BeforeAfterCaseStudy {
  id: string;
  index: string;
  track: CaseStudyTrackId;
  governanceStatus: CaseStudyGovernanceStatus;
  governanceBadgeTh: string;
  governanceBadgeEn: string;
  sectorTh: string;
  sectorEn: string;
  titleTh: string;
  titleEn: string;
  contextTh: string;
  contextEn: string;
  beforePainPointsTh: string[];
  beforePainPointsEn: string[];
  afterOutcomesTh: string[];
  afterOutcomesEn: string[];
  metrics: BeforeAfterMetricRow[];
  recommendedTierId: SolutionTierId;
  recommendedTierLabelTh: string;
  recommendedTierLabelEn: string;
  demoSlug: DemoSystemSlug;
  demoCtaLabelTh: string;
  demoCtaLabelEn: string;
  pdpaNoteTh: string;
  pdpaNoteEn: string;
}

export const BEFORE_AFTER_CASE_STUDIES: BeforeAfterCaseStudy[] = [
  {
    id: 'case-building-staff-core',
    index: '01',
    track: 'building_staff',
    governanceStatus: 'SIMULATED_BENCHMARK',
    governanceBadgeTh: 'เคสจำลองมาตรฐาน · ข้อมูลไม่ระบุตัวตน (PDPA Safe)',
    governanceBadgeEn: 'Standard Benchmark Case · Anonymized (PDPA Safe)',
    sectorTh: 'งานอาคาร & ฝ่ายช่างซ่อมบำรุงทั่วไป (Core: staff-main)',
    sectorEn: 'Building Engineering & General Maintenance (Core: staff-main)',
    titleTh: 'จัดระบบใบงานซ่อม กะ/OT แผน PM และสต็อกอะไหล่ สำหรับทีมช่างอาคาร 8 คน',
    titleEn: 'Centralizing Work Orders, Shifts/OT, PM & Spare Parts for an 8-Tech Building Team',
    contextTh:
      'จำลองการทำงานของฝ่ายช่างอาคารสำนักงาน/คอนโดมิเนียมขนาดกลาง ที่เดิมรับแจ้งซ่อมผ่านแชต จดกะ OT ในกระดาษ และไม่มีระบบเตือนสต็อกอะไหล่ใกล้หมด',
    contextEn:
      'Modeled on a mid-size commercial/residential engineering team moving from chat-based requests, paper OT logs, and untracked spare parts.',
    beforePainPointsTh: [
      'แจ้งซ่อมกระจายในกลุ่มแชต ทำให้ตามสถานะไม่ได้และประวัติซ่อมรายห้อง/เครื่องจักรสูญหาย',
      'หัวหน้าช่างเสียเวลาท้ายเดือนรวบรวมใบลงเวลาและคำนวณชั่วโมง OT ด้วยมือ เสี่ยงผิดพลาด',
      'งาน PM ประจำเดือนตกหล่น และมักรู้ว่าอะไหล่สำคัญหมดสต็อกเมื่อเกิดเหตุฉุกเฉินแล้ว',
    ],
    beforePainPointsEn: [
      'Repair tickets scattered across chat groups with no traceable room/asset service history.',
      'Supervisors spent hours every month manually reconciling attendance sheets and OT hours.',
      'Monthly PM checks were missed and critical spare parts ran out unexpectedly.',
    ],
    afterOutcomesTh: [
      'ใบงานซ่อมรันเลขอัตโนมัติ แยก 3 สถานะชัดเจน ปิดงานพร้อมลายเซ็นและพิมพ์รายงาน A4 ได้ทันที',
      'ช่างลงเวลากะเข้า-ออกผ่านมือถือ แยกชั่วโมงปกติและ OT อัตโนมัติ ลดงานสรุปสิ้นเดือน',
      'ตัดสต็อกอะไหล่ผูกกับใบงาน แจ้งเตือนของใกล้หมด และเช็กแผน PM ครบในระบบเดียว',
    ],
    afterOutcomesEn: [
      'Auto-numbered work orders across 3 statuses with sign-off closing and A4 reporting.',
      'Mobile shift clock-in/out separating regular and overtime hours automatically.',
      'Work-order linked stock issuance with low-stock alerts and unified PM checklists.',
    ],
    metrics: [
      {
        id: 'm-bldg-ot',
        labelTh: 'เวลาสรุปกะงานและคำนวณ OT รายเดือน',
        labelEn: 'Monthly Shift & OT Reconciliation Time',
        beforeTh: '6–8 ชม. / เดือน',
        beforeEn: '6–8 hrs / month',
        afterTh: '25 นาที / เดือน',
        afterEn: '25 mins / month',
        impactTh: 'ลดเวลา 92%',
        impactEn: '92% faster',
      },
      {
        id: 'm-bldg-close',
        labelTh: 'เวลาจัดทำและปิดรายงานใบงานซ่อม A4',
        labelEn: 'Work Order Closing & A4 Report Prep',
        beforeTh: '45 นาที / ใบงาน',
        beforeEn: '45 mins / job',
        afterTh: '12 นาที / ใบงาน',
        afterEn: '12 mins / job',
        impactTh: 'เร็วขึ้น 3.7 เท่า',
        impactEn: '3.7x faster',
      },
      {
        id: 'm-bldg-pm',
        labelTh: 'งาน PM ตกหล่น & อะไหล่ขาดสต็อกไม่รู้ตัว',
        labelEn: 'Missed PM Checks & Surprise Stockouts',
        beforeTh: '4–6 เคส / เดือน',
        beforeEn: '4–6 cases / month',
        afterTh: '0 เคสตกหล่น',
        afterEn: '0 missed cases',
        impactTh: 'คุมสต็อกตามเกณฑ์ขั้นต่ำ',
        impactEn: 'Proactive threshold alerts',
      },
      {
        id: 'm-bldg-lookup',
        labelTh: 'เวลาค้นประวัติซ่อมย้อนหลังตามจุด/อุปกรณ์',
        labelEn: 'Historical Repair Lookup per Asset',
        beforeTh: '15–20 นาที (ไล่แชต)',
        beforeEn: '15–20 mins (chat search)',
        afterTh: '< 10 วินาที',
        afterEn: '< 10 seconds',
        impactTh: 'ประวัติครบในใบงานเดียว',
        impactEn: 'Single unified history',
      },
    ],
    recommendedTierId: 'starter',
    recommendedTierLabelTh: 'Starter (Core: staff-main)',
    recommendedTierLabelEn: 'Starter (Core: staff-main)',
    demoSlug: 'galaxy-staff',
    demoCtaLabelTh: 'ทดลองเดโม staff-main',
    demoCtaLabelEn: 'Try staff-main Demo',
    pdpaNoteTh:
      'ข้อมูลชุดนี้เป็นการจำลองเกณฑ์มาตรฐานการทำงาน (Benchmark) ปราศจากชื่อบุคคล เบอร์โทร หรือชื่ออาคารจริง',
    pdpaNoteEn:
      'Simulated operational benchmark; contains zero real personal names, phone numbers, or client property names.',
  },
  {
    id: 'case-field-diagnostic-addon',
    index: '02',
    track: 'field_diag',
    governanceStatus: 'ANONYMIZED_PILOT',
    governanceBadgeTh: 'เคสตัวอย่างปรับนิรนาม · ไม่เปิดเผยข้อมูลลูกค้า (PDPA Safe)',
    governanceBadgeEn: 'Anonymized Workflow Sample · Zero PII (PDPA Safe)',
    sectorTh: 'โมดูลวิเคราะห์ปัญหาหน้างาน (Add-on 01 · เชื่อม staff-main)',
    sectorEn: 'Field Problem Diagnostic Module (Add-on 01 · Linked to staff-main)',
    titleTh: 'ลดเวลาหาสาเหตุหน้างานระบบแอร์-ไฟฟ้า และส่งผลวิเคราะห์แนบใบงานโดยไม่พิมพ์ซ้ำ',
    titleEn: 'Cutting Site Troubleshooting Time & Syncing Diagnostics Back Without Retyping',
    contextTh:
      'ตัวอย่างโฟลว์งานซ่อมฉุกเฉินระบบ HVAC ตู้ไฟ MDB และปั๊มน้ำ เมื่อช่างเปิดโมดูลวิเคราะห์จากใบงาน (Linked Mode) หรือบันทึกหน้างานออฟไลน์แล้วผูกภายหลัง (Standalone Mode)',
    contextEn:
      'Workflow model for urgent HVAC, MDB electrical, and pump faults using Deep Link launch from work orders plus offline Standalone late-binding.',
    beforePainPointsTh: [
      'ช่างหน้างานต่างประสบการณ์กัน ใช้เวลาไล่หาสาเหตุนานและอาจข้ามจุดเช็กความปลอดภัยสำคัญ',
      'หลังตรวจหน้างานต้องกลับมาพิมพ์สาเหตุ จุดเช็ก และรายการอะไหล่ลงใบงานซ้ำอีกครั้ง',
      'เคสฉุกเฉินที่ไม่มีสัญญาณเน็ตหรือยังไม่มีเลขใบงาน มักจดแยกไว้จนลืมนำเข้าประวัติระบบ',
    ],
    beforePainPointsEn: [
      'Root-cause diagnosis varied by technician experience and risked skipping safety checkpoints.',
      'Technicians had to manually retype causes, checkpoints, and parts lists when closing jobs.',
      'Urgent offline inspections written on paper were frequently lost before entering the system.',
    ],
    afterOutcomesTh: [
      'เปิดโมดูลจากใบงานพร้อมส่ง job_id อัตโนมัติ ไล่ตรวจตามรูปอาการและจุดเช็กมาตรฐานทีละขั้น',
      'กดส่งผลวิเคราะห์ (สาเหตุ + จุดเช็ก + รายการอะไหล่) กลับเข้าใบงานเดิมได้ใน 1 คลิก พร้อมระบบกันส่งซ้ำ',
      'รองรับ Standalone Mode บันทึกออฟไลน์ลงคิวเครื่อง แล้วผูกเข้า job_id ภายหลังครบถ้วนทุกหลักฐาน',
    ],
    afterOutcomesEn: [
      'Deep Link opens diagnostics pre-loaded with job_id and standardized safety checkpoints.',
      'One-click sync returns causes, checkpoints, and parts into the work order with duplicate protection.',
      'Offline Standalone queue lets technicians log urgent checks and bind to job_id later cleanly.',
    ],
    metrics: [
      {
        id: 'm-diag-triage',
        labelTh: 'เวลาวิเคราะห์สาเหตุเบื้องต้นหน้างาน',
        labelEn: 'On-Site Root-Cause Triage Time',
        beforeTh: '35–50 นาที / เคส',
        beforeEn: '35–50 mins / case',
        afterTh: '8–12 นาที / เคส',
        afterEn: '8–12 mins / case',
        impactTh: 'ลดเวลาหาสาเหตุ 75%',
        impactEn: '75% faster triage',
      },
      {
        id: 'm-diag-retype',
        labelTh: 'เวลาพิมพ์สรุปสาเหตุและรายการอะไหล่ซ้ำตอนปิดงาน',
        labelEn: 'Manual Retyping of Causes & Parts on Close',
        beforeTh: '18 นาที / ใบงาน',
        beforeEn: '18 mins / job',
        afterTh: '0 นาที (ซิงก์อัตโนมัติ)',
        afterEn: '0 mins (auto-synced)',
        impactTh: 'ลดการพิมพ์ซ้ำ 100%',
        impactEn: 'Zero retyping',
      },
      {
        id: 'm-diag-error',
        labelTh: 'อัตราเบิกอะไหล่ผิดสเปก / ข้ามจุดเช็กสำคัญ',
        labelEn: 'Wrong Part Spec / Missed Safety Check Rate',
        beforeTh: '18% ของเคสด่วน',
        beforeEn: '18% of urgent jobs',
        afterTh: '< 3%',
        afterEn: '< 3%',
        impactTh: 'ลดงานแก้ซ้ำกว่า 80%',
        impactEn: '80%+ fewer reworks',
      },
      {
        id: 'm-diag-offline',
        labelTh: 'เคสฉุกเฉินออฟไลน์ที่ตกหล่นไม่เข้าประวัติ',
        labelEn: 'Lost Offline / Off-Ticket Field Findings',
        beforeTh: 'ตกหล่นบ่อย (จดกระดาษ)',
        beforeEn: 'Frequent paper loss',
        afterTh: '0 เคส (ผูก job_id ภายหลัง)',
        afterEn: '0 lost (late binding)',
        impactTh: 'มีรหัสตรวจย้อนหลังครบ',
        impactEn: 'Full audit traceability',
      },
    ],
    recommendedTierId: 'pro',
    recommendedTierLabelTh: 'Pro (Core + โมดูลวิเคราะห์ปัญหาหน้างาน)',
    recommendedTierLabelEn: 'Pro (Core + Field Problem Diagnostic)',
    demoSlug: 'galaxy-staff',
    demoCtaLabelTh: 'ทดลองโฟลว์เชื่อมใบงาน + วิเคราะห์หน้างาน',
    demoCtaLabelEn: 'Try Core + Diagnostics Flow',
    pdpaNoteTh:
      'เคสตัวอย่างปรับนิรนามตามหลัก PDPA ไม่เก็บภาพถ่ายใบหน้าบุคคล เลขบัตร หรือพิกัดส่วนบุคคลในโค้ดฝั่งหน้าบ้าน',
    pdpaNoteEn:
      'Anonymized PDPA-compliant scenario with zero personal portraits, IDs, or private location identifiers.',
  },
  {
    id: 'case-obd2-auto-addon',
    index: '03',
    track: 'obd2_auto',
    governanceStatus: 'SIMULATED_BENCHMARK',
    governanceBadgeTh: 'เคสจำลองศูนย์บริการ · ไม่ใช้ทะเบียน/ชื่อลูกค้าจริง (PDPA Safe)',
    governanceBadgeEn: 'Workshop Benchmark · Synthetic Plate Data (PDPA Safe)',
    sectorTh: 'โมดูล OBD2 ยานยนต์ & มอเตอร์ไซค์ (Add-on 02 · เชื่อม staff-main)',
    sectorEn: 'OBD2 Automotive & Motorcycle Module (Add-on 02 · Linked to staff-main)',
    titleTh: 'สแกนโค้ดไฟ MIL/DTC แนบเข้าใบงานซ่อมรถทันที พร้อมเช็กลิสต์อะไหล่และลายเซ็นส่งมอบ',
    titleEn: 'Attaching MIL/DTC Scans & Sensor Readings Straight to Vehicle Work Orders',
    contextTh:
      'จำลองอู่ซ่อมรถมอเตอร์ไซค์หัวฉีดและศูนย์บริการหลายช่องซ่อม ที่ต้องการเชื่อมผลสแกน OBD2 ค่าเซนเซอร์ และประวัติซ่อมรายคันเข้ากับใบงานกลางโดยไม่ต้องจดมือ',
    contextEn:
      'Modeled for fuel-injected motorcycle workshops and multi-bay service centers syncing OBD2 fault codes, sensor telemetry, and sign-off reports.',
    beforePainPointsTh: [
      'ต้องเปิดตารางรหัสไฟกระพริบ/DTC แยกต่างหาก แล้วจดรหัสและค่าไฟแบตเตอรี่ลงใบสั่งซ่อมด้วยมือ',
      'ลูกค้ากลับมาซ่อมซ้ำแต่ค้นไม่เจอว่ารอบก่อนเคยขึ้นโค้ดอะไรและเปลี่ยนเซนเซอร์ตัวไหนไปแล้ว',
      'ตอนส่งมอบรถต้องสรุปค่าอะไหล่ ค่าแรง และทำเอกสารแยกหลายรอบ ทำให้ลูกค้าต้องรอนาน',
    ],
    beforePainPointsEn: [
      'Mechanics looked up MIL/DTC charts separately and transcribed codes onto paper job cards.',
      'Returning vehicles lacked searchable prior DTC fault and sensor replacement history.',
      'Closing invoices, parts lists, and payment steps took multiple disconnected handoffs.',
    ],
    afterOutcomesTh: [
      'เปิดโมดูล OBD2 จากใบงานพร้อมส่ง job_id อ่านโค้ด DTC + ค่าตรวจเช็กสำคัญ (Battery/TPS/ECT) ทันที',
      'ส่งผลสแกนและรายการอะไหล่แนะนำกลับเข้าใบงานเดียวใน 1 คลิก พร้อมกันส่งซ้ำ (Idempotency)',
      'ปิดงานพร้อมรายงาน RPT และรหัสลายเซ็นผู้ตรวจรับ SIG ย้อนดูประวัติซ่อมครบทุกครั้งที่รถเข้าศูนย์',
    ],
    afterOutcomesEn: [
      'Launch OBD2 directly from work orders with job_id to capture DTC codes and key sensor readings.',
      'One-click return sync attaches codes and recommended parts with duplicate-send protection.',
      'Close jobs with structured RPT reports and SIG sign-off codes stored in one vehicle history.',
    ],
    metrics: [
      {
        id: 'm-obd-diag',
        labelTh: 'เวลาแปลโค้ด DTC และสรุปรายการตรวจเช็กต่อคัน',
        labelEn: 'DTC Decoding & Diagnostic Summary per Vehicle',
        beforeTh: '25–40 นาที / คัน',
        beforeEn: '25–40 mins / bike',
        afterTh: '5–8 นาที / คัน',
        afterEn: '5–8 mins / bike',
        impactTh: 'ลดเวลาวินิจฉัย 80%',
        impactEn: '80% faster diagnosis',
      },
      {
        id: 'm-obd-sync',
        labelTh: 'การคัดลอกรหัสโค้ด ค่าเซนเซอร์ และอะไหล่ลงใบงาน',
        labelEn: 'Transcribing DTCs, Metrics & Parts to Job Card',
        beforeTh: '12–15 นาที (จด/พิมพ์ซ้ำ)',
        beforeEn: '12–15 mins manual entry',
        afterTh: '1 คลิกส่งกลับใบงาน',
        afterEn: '1-click sync to job',
        impactTh: 'กันซ้ำ + ไม่ตกหล่น',
        impactEn: 'Idempotent & exact',
      },
      {
        id: 'm-obd-history',
        labelTh: 'การตรวจสอบประวัติซ่อมและโค้ดเดิมเมื่อรถกลับเข้าศูนย์',
        labelEn: 'Prior Fault & Service History Traceability',
        beforeTh: 'ค้นจากสมุด/บิลกระดาษ',
        beforeEn: 'Manual paper binder search',
        afterTh: 'รวมครบในประวัติใบงานเดียว',
        afterEn: 'Unified single job history',
        impactTh: 'เช็กย้อนหลังได้ทันที',
        impactEn: 'Instant recall',
      },
      {
        id: 'm-obd-handover',
        labelTh: 'เวลาสรุปเอกสารส่งมอบและรับชำระ QR PromptPay',
        labelEn: 'Handover Report & PromptPay QR Checkout Time',
        beforeTh: '10 นาที / คัน',
        beforeEn: '10 mins / vehicle',
        afterTh: '< 1 นาที / คัน',
        afterEn: '< 1 min / vehicle',
        impactTh: 'ส่งมอบไว + มีลายเซ็นยืนยัน',
        impactEn: 'Fast signed handover',
      },
    ],
    recommendedTierId: 'enterprise',
    recommendedTierLabelTh: 'Field & Auto / Enterprise (Core + วิเคราะห์หน้างาน + OBD2)',
    recommendedTierLabelEn: 'Field & Auto / Enterprise (Core + Diagnostics + OBD2)',
    demoSlug: 'motodiag-ecu',
    demoCtaLabelTh: 'ทดลองเดโม OBD2 / MotoDiag',
    demoCtaLabelEn: 'Try OBD2 / MotoDiag Demo',
    pdpaNoteTh:
      'ใช้ข้อมูลรถและรหัสอาการจำลองมาตรฐาน ไม่ใช้ทะเบียนรถจริง ชื่อเจ้าของรถ หรือเบอร์โทรศัพท์ลูกค้าจริง',
    pdpaNoteEn:
      'Uses synthetic workshop scenarios only; contains no real license plates, owner names, or customer phone numbers.',
  },
];

export function buildCaseStudyQuotationContext(
  study: BeforeAfterCaseStudy,
  billing: SolutionBillingDisplay = 'MONTHLY'
): PreliminaryPackageContext {
  const tier =
    SOLUTION_TIER_PACKAGES.find((t) => t.id === study.recommendedTierId) ??
    SOLUTION_TIER_PACKAGES[0];
  const base = buildSolutionTierQuotationContext(tier, billing);
  return {
    ...base,
    initialNote: `สนใจแพ็กเกจ ${tier.name} จากเคสตัวอย่าง "${study.titleTh}" (${
      billing === 'BUYOUT' ? 'รูปแบบซื้อขาด' : 'รูปแบบรายเดือน SaaS'
    })`,
  };
}

/**
 * PDPA & Zero Trust static data hygiene guard for public client-side case studies.
 * Ensures zero real PII (Thai 13-digit national IDs, personal mobile numbers, personal emails)
 * and zero embedded secrets/API keys exist in client-bundled case study records.
 */
export function verifyPdpaSafeCaseStudies(
  cases: BeforeAfterCaseStudy[] = BEFORE_AFTER_CASE_STUDIES
): { ok: boolean; violations: string[] } {
  const violations: string[] = [];
  const thaiIdRegex = /\b\d{1}-?\d{4}-?\d{5}-?\d{2}-?\d{1}\b/;
  const thaiMobileRegex = /\b0[689]\d[- ]?\d{3}[- ]?\d{4}\b/;
  const emailRegex = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  const secretRegex = /(AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|BEGIN PRIVATE KEY)/;

  for (const item of cases) {
    if (!item.governanceStatus || !item.governanceBadgeTh.trim() || !item.pdpaNoteTh.trim()) {
      violations.push(`${item.id}: missing explicit PDPA governance status or notice`);
    }
    const blob = JSON.stringify(item);
    if (thaiIdRegex.test(blob)) {
      violations.push(`${item.id}: detected possible 13-digit national ID pattern`);
    }
    if (thaiMobileRegex.test(blob)) {
      violations.push(`${item.id}: detected possible personal mobile phone number`);
    }
    if (emailRegex.test(blob)) {
      violations.push(`${item.id}: detected email address in public case study`);
    }
    if (secretRegex.test(blob)) {
      violations.push(`${item.id}: detected possible API key or secret token`);
    }
  }

  return { ok: violations.length === 0, violations };
}
