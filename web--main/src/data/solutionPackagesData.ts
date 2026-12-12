import { PreliminaryPackageContext } from '../components/PreliminaryQuotationModal';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';

export type SolutionTierId = 'starter' | 'pro' | 'enterprise';
export type SolutionBillingDisplay = 'MONTHLY' | 'BUYOUT';

export interface StaffCoreModuleItem {
  id: string;
  code: string;
  titleTh: string;
  titleEn: string;
  summaryTh: string;
  summaryEn: string;
}

export interface AddonModuleDefinition {
  id: 'field-diagnostic' | 'obd2-auto';
  code: string;
  targetTierLabelTh: string;
  targetTierLabelEn: string;
  titleTh: string;
  titleEn: string;
  subtitleTh: string;
  subtitleEn: string;
  capabilitiesTh: string[];
  capabilitiesEn: string[];
  demoActionType: 'field_preview' | 'demo_domain';
  demoSlug?: DemoSystemSlug;
  tierIdForQuote: SolutionTierId;
}

export interface SolutionTierPackage {
  id: SolutionTierId;
  tierCode: string;
  name: string;
  taglineTh: string;
  taglineEn: string;
  audienceTh: string;
  audienceEn: string;
  monthlyPriceThb: number | null;
  monthlyPriceLabelTh: string;
  monthlyPriceLabelEn: string;
  buyoutPriceThb: number | null;
  buyoutPriceLabelTh: string;
  buyoutPriceLabelEn: string;
  recommended?: boolean;
  recommendedLabelTh?: string;
  recommendedLabelEn?: string;
  includedCoreStaff: boolean;
  includedFieldDiagnostic: boolean;
  includedObd2: boolean;
  includedScaleCustom: boolean;
  highlightsTh: string[];
  highlightsEn: string[];
  demoSlug: DemoSystemSlug;
  demoLabelTh: string;
  demoLabelEn: string;
}

export interface SolutionComparisonRow {
  id: string;
  categoryTh: string;
  categoryEn: string;
  featureTh: string;
  featureEn: string;
  starter: { included: boolean; textTh: string; textEn: string };
  pro: { included: boolean; textTh: string; textEn: string };
  enterprise: { included: boolean; textTh: string; textEn: string };
}

export interface OnboardingCustomServiceItem {
  id: string;
  code: string;
  titleTh: string;
  titleEn: string;
  scopeTh: string;
  scopeEn: string;
  priceDisplayTh: string;
  priceDisplayEn: string;
  billingNoteTh: string;
  billingNoteEn: string;
  estimatedBasePriceThb: number;
  estimatedMonthlyThb: number;
  deliverablesTh: string[];
}

export interface FieldDiagnosticSampleCase {
  id: string;
  systemTh: string;
  symptomTh: string;
  photoHintTh: string;
  checkpointsTh: string[];
  probableCauseTh: string;
  recommendedActionTh: string;
}

export const ZONE_ONE_GENERAL_SERVICES = [
  {
    id: 'z1-mep',
    index: '01',
    titleTh: 'งานช่างระบบอาคาร 5 ระบบ (MEP & PM)',
    titleEn: '5 Building MEP Systems & PM',
    summaryTh:
      'ตรวจเช็กตู้ MDB/ไฟฟ้า 1–3 เฟส, ระบบแอร์ Split/VRV/Cooling Tower, ปั๊มน้ำ Booster, Fire Alarm และวางแผน PM ประจำเดือน',
    summaryEn:
      'MDB & 3-phase electrical, Split/VRV/Cooling Tower HVAC, Booster pumps, Fire Alarm FCP, and scheduled PM reports.',
  },
  {
    id: 'z1-pcb',
    index: '02',
    titleTh: 'รับซ่อมบอร์ดอิเล็กทรอนิกส์ทางพัสดุ',
    titleEn: 'Mail-in PCB & Electronics Repair',
    summaryTh:
      'ส่งภาพอาการประเมินราคาเบื้องต้นก่อนส่งพัสดุ ทดสอบวงจรจริง พร้อมติดตามสถานะและชำระเงินผ่านพอร์ทัลออนไลน์',
    summaryEn:
      'Photo-based pre-quote before shipping, bench circuit diagnostics, and self-service online repair tracking.',
  },
  {
    id: 'z1-parts',
    index: '03',
    titleTh: 'คลังอะไหล่ เครื่องมือช่าง และรถคัดสภาพ',
    titleEn: 'Parts Store & Inspected Motorcycles',
    summaryTh:
      'อะไหล่และเครื่องมือช่างตรวจเช็กพร้อมส่ง รวมถึงโชว์รูมรถมอเตอร์ไซค์คัดสภาพโดยช่างพร้อมเครื่องคำนวณผ่อน',
    summaryEn:
      'Bench-tested surplus tools and parts plus mechanic-inspected motorcycles with cash/installment calculators.',
  },
] as const;

export const STAFF_CORE_MODULES: StaffCoreModuleItem[] = [
  {
    id: 'core-shift-ot',
    code: '01',
    titleTh: 'กะการทำงาน & คำนวณ OT',
    titleEn: 'Shifts & OT Tracking',
    summaryTh: 'ลงเวลาเข้า-ออกตามกะ แยกชั่วโมงปกติและ OT อัตโนมัติ ลดงานสรุปมือ',
    summaryEn: 'Shift check-in/out logs with automatic regular hours and overtime totals.',
  },
  {
    id: 'core-workorder',
    code: '02',
    titleTh: 'ใบงานซ่อม (CM) ครบวงจร',
    titleEn: 'Work Order Lifecycle',
    summaryTh: 'เปิดใบงาน รันเลขอัตโนมัติ มอบหมายช่าง อัปเดตสถานะ 3 ขั้นพร้อมบันทึกเวลา',
    summaryEn: 'Auto-numbered repair tickets, technician assignment, and 3-stage audit logs.',
  },
  {
    id: 'core-pm',
    code: '03',
    titleTh: 'แผนซ่อมบำรุงเชิงป้องกัน (PM)',
    titleEn: 'Preventive Maintenance (PM)',
    summaryTh: 'วางรอบตรวจเช็กเครื่องจักร/ระบบอาคาร แนบเช็กลิสต์และประวัติย้อนหลัง',
    summaryEn: 'Scheduled asset checklists, inspection intervals, and traceable service history.',
  },
  {
    id: 'core-stock',
    code: '04',
    titleTh: 'คลังสต็อก & เบิก-รับอะไหล่',
    titleEn: 'Spare Parts Inventory',
    summaryTh: 'ตัดสต็อกตามใบงาน รับอะไหล่เข้าคลัง และแจ้งเตือนจุดสั่งซื้อเมื่อของใกล้หมด',
    summaryEn: 'Issue and receive spare parts with automatic low-stock threshold alerts.',
  },
  {
    id: 'core-docs',
    code: '05',
    titleTh: 'เอกสารงานช่าง & รายงาน A4',
    titleEn: 'Documents & A4 Reports',
    summaryTh: 'ออกใบเสนอราคา ใบแจ้งหนี้ ใบส่งมอบงาน และส่งออกสรุปผู้บริหารพร้อมพิมพ์',
    summaryEn: 'Print-ready A4 quotations, invoices, handover reports, and management summaries.',
  },
  {
    id: 'core-rbac',
    code: '06',
    titleTh: 'สิทธิ์ผู้ใช้ & ล็อกหน้าจอช่าง',
    titleEn: 'User Roles & Access Control',
    summaryTh: 'แยกบทบาทผู้ดูแลระบบ หัวหน้าช่าง และพนักงานหน้างานตามสิทธิ์จริง (Zero Trust)',
    summaryEn: 'Clear separation between admin, supervisor, and field technician permissions.',
  },
];

export const FIELD_ADDON_MODULES: AddonModuleDefinition[] = [
  {
    id: 'field-diagnostic',
    code: 'Add-on 01',
    targetTierLabelTh: 'รวมในแพ็กเกจ Pro และ Enterprise',
    targetTierLabelEn: 'Included in Pro & Enterprise',
    titleTh: 'โมดูลวิเคราะห์ปัญหาหน้างาน',
    titleEn: 'Field Problem Diagnostic Module',
    subtitleTh: 'วิเคราะห์จากรูปภาพหน้างาน อาการผิดปกติ และจุดเช็กมาตรฐาน เพื่อลดเวลาหาสาเหตุและส่งผลกลับใบงานได้ทันที',
    subtitleEn:
      'Analyze site photos, fault symptoms, and structured inspection checkpoints to accelerate root-cause diagnosis.',
    capabilitiesTh: [
      'รับรูปถ่ายหน้างานจริง (ตู้ไฟ แอร์ ปั๊มน้ำ บอร์ดควบคุม) ประกอบการวิเคราะห์',
      'คัดกรองตามอาการผิดปกติและลำดับจุดตรวจเช็กความปลอดภัยทีละขั้น',
      'สรุปสาเหตุที่เป็นไปได้ แนวทางแก้ไข และส่งผลวิเคราะห์แนบกลับเข้าใบงานได้',
    ],
    capabilitiesEn: [
      'Attach field photos (MDB panels, HVAC, pumps, control boards) directly to the diagnosis.',
      'Step-by-step symptom triage and safety inspection checkpoints.',
      'Generate structured cause & action summaries ready to attach back to work orders.',
    ],
    demoActionType: 'field_preview',
    tierIdForQuote: 'pro',
  },
  {
    id: 'obd2-auto',
    code: 'Add-on 02',
    targetTierLabelTh: 'รวมในแพ็กเกจ Field & Auto / Enterprise',
    targetTierLabelEn: 'Included in Field & Auto / Enterprise',
    titleTh: 'โมดูล OBD2 ยานยนต์ & มอเตอร์ไซค์',
    titleEn: 'OBD2 Automotive & Motorcycle Module',
    subtitleTh: 'อ่านและแปลโค้ดไฟ MIL / DTC เช็กค่าเซนเซอร์ บันทึกประวัติซ่อมตามทะเบียนรถ และออกใบเสร็จพร้อม QR',
    subtitleEn:
      'Decode MIL / OBD2 DTC faults, track sensor readings, log vehicle service history by plate, and issue QR receipts.',
    capabilitiesTh: [
      'สแกนและแปลรหัสโค้ดไฟเตือน MIL / OBD2 DTC พร้อมแนวทางซ่อมและประมาณการค่าใช้จ่าย',
      'เก็บประวัติการซ่อมและเปลี่ยนอะไหล่แยกตามทะเบียนรถ/รุ่นรถ ย้อนดูได้ทันที',
      'เชื่อมต่อใบงานซ่อมอู่และศูนย์บริการ พร้อมออกเอกสารและ QR รับชำระเงิน',
    ],
    capabilitiesEn: [
      'Decode MIL / OBD2 DTC fault codes with probable causes and repair cost estimates.',
      'Track full maintenance and replacement history per vehicle registration plate.',
      'Connects garage job cards directly with customer receipts and PromptPay QR.',
    ],
    demoActionType: 'demo_domain',
    demoSlug: 'motodiag-ecu',
    tierIdForQuote: 'enterprise',
  },
];

export const FIELD_DIAGNOSTIC_SAMPLE_CASES: FieldDiagnosticSampleCase[] = [
  {
    id: 'diag-hvac-airflow',
    systemTh: 'ระบบปรับอากาศ (HVAC)',
    symptomTh: 'แอร์ไม่เย็น ลมออกเบา และมีน้ำแข็งเกาะท่อทางดูด',
    photoHintTh: 'ภาพถ่ายฟิลเตอร์คอยล์เย็น + เกจวัดแรงดันฝั่ง Low Pressure',
    checkpointsTh: [
      'ตรวจสภาพฟิลเตอร์และแผงฟินคอยล์เย็นว่าอุดตันหรือไม่',
      'วัดกระแสคอมเพรสเซอร์เทียบกับค่า Nameplate ด้วย Clamp Meter',
      'ตรวจแรงดันน้ำยาฝั่ง Low Pressure และเช็กรอยคราบน้ำมันรั่วตามข้อต่อแฟร์',
    ],
    probableCauseTh: 'คอยล์เย็นสกปรกอุดตันการแลกเปลี่ยนความร้อน หรือสารทำความเย็นพร่องจากจุดรั่วซึม',
    recommendedActionTh: 'ถอดล้างคอยล์เย็น-คอยล์ร้อน ตรวจจุดรั่วด้วยน้ำสบู่ และปรับแรงดันน้ำยาตามสเปกผู้ผลิต',
  },
  {
    id: 'diag-mdb-trip',
    systemTh: 'ระบบไฟฟ้ากำลัง (MDB / DB)',
    symptomTh: 'เบรกเกอร์ย่อยตัดซ้ำช่วงโหลดสูง พร้อมความร้อนสะสมที่ขั้วสาย',
    photoHintTh: 'ภาพถ่ายขั้วต่อเบรกเกอร์ในตู้ DB + ค่ากระแสแต่ละเฟส (L1/L2/L3)',
    checkpointsTh: [
      'วัดกระแสโหลดจริงเปรียบเทียบพิกัดเบรกเกอร์ (ไม่ควรเกิน 80% ต่อเนื่อง)',
      'ตรวจจุดขันแน่นขั้วสายและคราบออกไซด์/รอยไหม้บริเวณหางปลา',
      'วัดค่าความเป็นฉนวนสายไฟ (Insulation Test) ก่อนสับจ่ายไฟกลับ',
    ],
    probableCauseTh: 'จุดต่อขั้วสายหลวมเกิดความต้านทานสูง หรือโหลดในวงจรย่อยเกินพิกัดสมดุลเฟส',
    recommendedActionTh: 'ตัดไฟ Lockout/Tagout ย้ำหางปลาใหม่ ขันทอร์กตามมาตรฐาน และเฉลี่ยโหลดข้ามเฟส',
  },
  {
    id: 'diag-booster-hunt',
    systemTh: 'ระบบประปา (Booster Pump)',
    symptomTh: 'ปั๊มน้ำตัด-ต่อถี่ผิดปกติ (Short Cycling) และแรงดันชั้นบนตก',
    photoHintTh: 'ภาพเกจแรงดันท่อเมน + ถังแรงดัน Diaphragm และ Pressure Switch',
    checkpointsTh: [
      'เช็กแรงดันลมในถัง Pressure Tank (ควรต่ำกว่าค่า Cut-in ประมาณ 2 PSI)',
      'ตรวจการทำงานของ Check Valve ป้องกันน้ำไหลย้อนกลับ',
      'ตรวจสอบหน้าคอนแทคและค่าตั้ง Cut-in / Cut-out ของ Pressure Switch',
    ],
    probableCauseTh: 'ถังแรงดันลมรั่ว/ยางไดอะแฟรมเสื่อม หรือ Pressure Switch เสื่อมสภาพ',
    recommendedActionTh: 'เติมลมหรือเปลี่ยนถังแรงดัน ตรวจเปลี่ยน Check Valve/Pressure Switch และทดสอบสลับปั๊ม Auto',
  },
];

export const SOLUTION_TIER_PACKAGES: SolutionTierPackage[] = [
  {
    id: 'starter',
    tierCode: '01 · STARTER',
    name: 'Starter',
    taglineTh: 'Core: staff-main ครบ 6 โมดูลหลัก',
    taglineEn: 'Core: staff-main (6 Operational Modules)',
    audienceTh: 'เหมาะสำหรับทีมช่างอาคาร นิติบุคคล หรือฝ่ายซ่อมบำรุงที่ต้องการวางระบบงานช่างให้เป็นระเบียบทันที',
    audienceEn: 'Ideal for building engineering teams and property offices digitizing daily operations.',
    monthlyPriceThb: 1500,
    monthlyPriceLabelTh: '฿1,500 / เดือน',
    monthlyPriceLabelEn: '฿1,500 / mo',
    buyoutPriceThb: 14900,
    buyoutPriceLabelTh: '฿14,900 (ซื้อขาด)',
    buyoutPriceLabelEn: '฿14,900 (One-Time)',
    includedCoreStaff: true,
    includedFieldDiagnostic: false,
    includedObd2: false,
    includedScaleCustom: false,
    highlightsTh: [
      'ระบบหลัก staff-main ครบ: กะงาน/OT, ใบงานซ่อม, แผน PM',
      'คลังสต็อกอะไหล่เบิก-รับเข้า + แจ้งเตือนของใกล้หมด',
      'เอกสาร A4 และแยกสิทธิ์ผู้ใช้งาน (แอดมิน / หัวหน้าช่าง / พนักงาน)',
      'รองรับการใช้งานผ่านมือถือและคอมพิวเตอร์ 1 ไซต์/สาขา',
    ],
    highlightsEn: [
      'Full staff-main Core: Shifts/OT, Work Orders, and PM Schedules',
      'Spare parts stock issue/receive with low-stock alerts',
      'A4 reports and role-based user access control',
      'Mobile & desktop ready for 1 building or branch',
    ],
    demoSlug: 'galaxy-staff',
    demoLabelTh: 'ทดลองเดโม staff-main',
    demoLabelEn: 'Try staff-main Demo',
  },
  {
    id: 'pro',
    tierCode: '02 · PRO',
    name: 'Pro',
    taglineTh: 'Core + โมดูลวิเคราะห์ปัญหาหน้างาน',
    taglineEn: 'Core + Field Problem Diagnostic Add-on',
    audienceTh: 'เหมาะสำหรับทีมช่างที่ต้องรับมือเคสซับซ้อน ต้องการลดเวลาวิเคราะห์หน้างานและบันทึกมาตรฐานการตรวจเช็ก',
    audienceEn: 'Built for maintenance teams needing faster site troubleshooting and standardized checklists.',
    monthlyPriceThb: 2900,
    monthlyPriceLabelTh: '฿2,900 / เดือน',
    monthlyPriceLabelEn: '฿2,900 / mo',
    buyoutPriceThb: 24900,
    buyoutPriceLabelTh: '฿24,900 (ซื้อขาด)',
    buyoutPriceLabelEn: '฿24,900 (One-Time)',
    recommended: true,
    recommendedLabelTh: 'ยอดนิยมสำหรับทีมช่าง',
    recommendedLabelEn: 'Recommended for Field Teams',
    includedCoreStaff: true,
    includedFieldDiagnostic: true,
    includedObd2: false,
    includedScaleCustom: false,
    highlightsTh: [
      'ครบทุกความสามารถในแพ็กเกจ Starter (staff-main)',
      'เพิ่มโมดูลวิเคราะห์ปัญหาหน้างาน (รูปภาพ / อาการ / จุดเช็กมาตรฐาน)',
      'สร้างผลสรุปวิเคราะห์สาเหตุและแนวทางซ่อมแนบกลับเข้าใบงานได้',
      'รายงานสรุปงานช่างและประวัติอาการเสียสะสมสำหรับผู้บริหาร',
    ],
    highlightsEn: [
      'Everything included in Starter (staff-main Core)',
      'Field Problem Diagnostic Add-on (photos, symptoms, checkpoints)',
      'Structured root-cause & action summaries linked to work orders',
      'Recurring fault insights and executive maintenance reporting',
    ],
    demoSlug: 'galaxy-staff',
    demoLabelTh: 'ทดลอง Core + วิเคราะห์หน้างาน',
    demoLabelEn: 'Try Core + Diagnostics',
  },
  {
    id: 'enterprise',
    tierCode: '03 · FIELD & AUTO / ENTERPRISE',
    name: 'Field & Auto / Enterprise',
    taglineTh: 'Core + วิเคราะห์หน้างาน + โมดูล OBD2 + รองรับสเกล',
    taglineEn: 'Core + Diagnostics + OBD2 + Multi-Branch Scale',
    audienceTh: 'เหมาะสำหรับศูนย์บริการ อู่ซ่อมยานยนต์/มอเตอร์ไซค์ ธุรกิจหลายสาขา หรือองค์กรที่ต้องการปรับแต่งเฉพาะทาง',
    audienceEn: 'Designed for automotive/motorcycle workshops, multi-site operators, and custom enterprise needs.',
    monthlyPriceThb: 4900,
    monthlyPriceLabelTh: 'เริ่มต้น ฿4,900 / เดือน',
    monthlyPriceLabelEn: 'From ฿4,900 / mo',
    buyoutPriceThb: 39000,
    buyoutPriceLabelTh: 'เริ่มต้น ฿39,000 (ซื้อขาด)',
    buyoutPriceLabelEn: 'From ฿39,000 (One-Time)',
    includedCoreStaff: true,
    includedFieldDiagnostic: true,
    includedObd2: true,
    includedScaleCustom: true,
    highlightsTh: [
      'ครบทุกความสามารถใน Starter + Pro (Core + วิเคราะห์หน้างาน)',
      'เพิ่มโมดูล OBD2 ยานยนต์/มอเตอร์ไซค์ (โค้ดไฟ MIL/DTC + ประวัติตามทะเบียน)',
      'รองรับหลายสาขา แยกสิทธิ์รายศูนย์/รายแผนก และขยายข้อมูลระดับองค์กร',
      'พร้อมรองรับการปรับแต่งเวิร์กโฟลว์ รายงาน และเชื่อมต่อระบบภายนอก',
    ],
    highlightsEn: [
      'Everything in Starter + Pro (Core + Field Diagnostics)',
      'OBD2 Automotive & Motorcycle Add-on (MIL/DTC codes & plate history)',
      'Multi-branch scaling with branch-level permissions and reporting',
      'Ready for custom workflows, ERP/LINE integrations, and tailored reports',
    ],
    demoSlug: 'motodiag-ecu',
    demoLabelTh: 'ทดลองเดโม OBD2 / MotoDiag',
    demoLabelEn: 'Try OBD2 / MotoDiag Demo',
  },
];

export const SOLUTION_COMPARISON_ROWS: SolutionComparisonRow[] = [
  {
    id: 'row-core-staff',
    categoryTh: 'ระบบหลัก (Core)',
    categoryEn: 'Core System',
    featureTh: 'staff-main: กะ/OT, ใบงานซ่อม, แผน PM, สต็อกอะไหล่, เอกสาร A4 และสิทธิ์ผู้ใช้',
    featureEn: 'staff-main: Shifts/OT, Work Orders, PM, Stock, A4 Docs & User Roles',
    starter: { included: true, textTh: 'รวมครบ 6 โมดูล', textEn: 'All 6 modules' },
    pro: { included: true, textTh: 'รวมครบ 6 โมดูล', textEn: 'All 6 modules' },
    enterprise: { included: true, textTh: 'รวมครบ + หลายสาขา', textEn: 'All 6 + Multi-site' },
  },
  {
    id: 'row-field-diag',
    categoryTh: 'Add-on 01',
    categoryEn: 'Add-on 01',
    featureTh: 'โมดูลวิเคราะห์ปัญหาหน้างาน (รูปภาพ / อาการ / จุดเช็กมาตรฐาน)',
    featureEn: 'Field Problem Diagnostic Module (Photos / Symptoms / Checkpoints)',
    starter: { included: false, textTh: 'ไม่รวม', textEn: 'Not included' },
    pro: { included: true, textTh: 'รวมในแพ็กเกจ', textEn: 'Included' },
    enterprise: { included: true, textTh: 'รวมในแพ็กเกจ', textEn: 'Included' },
  },
  {
    id: 'row-obd2',
    categoryTh: 'Add-on 02',
    categoryEn: 'Add-on 02',
    featureTh: 'โมดูล OBD2 ยานยนต์ & มอเตอร์ไซค์ (โค้ดไฟ MIL/DTC + ประวัติตามทะเบียน)',
    featureEn: 'OBD2 Automotive & Motorcycle Module (MIL/DTC + Plate History)',
    starter: { included: false, textTh: 'ไม่รวม', textEn: 'Not included' },
    pro: { included: false, textTh: 'ไม่รวม', textEn: 'Not included' },
    enterprise: { included: true, textTh: 'รวมในแพ็กเกจ', textEn: 'Included' },
  },
  {
    id: 'row-scale',
    categoryTh: 'การขยายระบบ',
    categoryEn: 'Scale & Custom',
    featureTh: 'รองรับหลายสาขา, แยกสิทธิ์รายศูนย์ และปรับแต่งเวิร์กโฟลว์/เชื่อมต่อระบบ',
    featureEn: 'Multi-branch scale, site-level permissions & custom integrations',
    starter: { included: false, textTh: '1 สาขา/อาคาร', textEn: '1 site' },
    pro: { included: false, textTh: 'สูงสุด 2 สาขา', textEn: 'Up to 2 sites' },
    enterprise: { included: true, textTh: 'ไม่จำกัด / ปรับแต่งได้', textEn: 'Scalable / Custom' },
  },
  {
    id: 'row-onboarding-sep',
    categoryTh: 'ความโปร่งใสราคา',
    categoryEn: 'Pricing Clarity',
    featureTh: 'ค่าติดตั้ง / ย้ายข้อมูล / ปรับแต่งเฉพาะองค์กร (Onboarding / Custom)',
    featureEn: 'Setup / Data Migration / Custom Work (Onboarding / Custom)',
    starter: { included: false, textTh: 'แยกคิดตามจริงด้านล่าง', textEn: 'Priced separately below' },
    pro: { included: false, textTh: 'แยกคิดตามจริงด้านล่าง', textEn: 'Priced separately below' },
    enterprise: { included: false, textTh: 'แยกคิดตามขอบเขตงาน', textEn: 'Scoped separately below' },
  },
];

export const ONBOARDING_CUSTOM_SERVICES: OnboardingCustomServiceItem[] = [
  {
    id: 'onb-standard-remote',
    code: 'ONB-01',
    titleTh: 'ติดตั้งระบบออนไลน์ & เชื่อมต่อบัญชีลูกค้า (Standard Onboarding)',
    titleEn: 'Remote System Setup & Account Provisioning',
    scopeTh:
      'ติดตั้งระบบบนบัญชีลูกค้า ตั้งค่าโครงสร้างฐานข้อมูล/สิทธิ์ผู้ใช้งาน เชื่อมต่อแจ้งเตือน LINE และอบรมออนไลน์ 1 ชม. (ให้บริการทั่วประเทศ)',
    scopeEn:
      'Deploy on client account, configure database & user roles, connect LINE alerts, and deliver 1-hour online training nationwide.',
    priceDisplayTh: '฿3,500 – 5,500',
    priceDisplayEn: '฿3,500 – 5,500',
    billingNoteTh: 'จ่ายครั้งเดียว (แยกจากค่าแพ็กเกจ)',
    billingNoteEn: 'One-time fee (separate from plan)',
    estimatedBasePriceThb: 4500,
    estimatedMonthlyThb: 0,
    deliverablesTh: [
      'ติดตั้งและตั้งค่าฐานข้อมูลพร้อมใช้งานจริงบนบัญชีลูกค้า',
      'กำหนดสิทธิ์ผู้ใช้งานตามบทบาท (Admin / หัวหน้าช่าง / พนักงาน)',
      'เชื่อมต่อระบบแจ้งเตือนงานซ่อมผ่าน LINE',
      'อบรมการใช้งานออนไลน์ครบทุกขั้นตอน 1 ชั่วโมง',
    ],
  },
  {
    id: 'onb-migration-qr',
    code: 'ONB-02',
    titleTh: 'ย้ายข้อมูลเดิม & จัดทำป้าย QR Code (Data Migration & QR)',
    titleEn: 'Data Migration, Asset Import & QR Tagging',
    scopeTh:
      'นำเข้าทะเบียนเครื่องจักร รายการสต็อกอะไหล่ และรายชื่อพนักงานจาก Excel/ชีตเดิม พร้อมสร้างไฟล์ป้าย QR Code แจ้งซ่อม (เข้าหน้างาน กทม./ปริมณฑล +฿2,500/วัน)',
    scopeEn:
      'Import existing asset registries, spare parts stock, and staff lists from Excel plus print-ready QR tags (BKK onsite +฿2,500/day).',
    priceDisplayTh: '฿4,000 – 6,500',
    priceDisplayEn: '฿4,000 – 6,500',
    billingNoteTh: 'จ่ายครั้งเดียว ตามปริมาณข้อมูล',
    billingNoteEn: 'One-time, based on data volume',
    estimatedBasePriceThb: 5000,
    estimatedMonthlyThb: 0,
    deliverablesTh: [
      'จัดระเบียบและนำเข้าข้อมูลทะเบียนเครื่องจักร/สต็อกอะไหล่จากไฟล์เดิม',
      'สร้างไฟล์ป้าย QR Code ประจำจุดแจ้งซ่อมและเครื่องจักรพร้อมพิมพ์',
      'ทดสอบความถูกต้องของข้อมูลและยอดสต็อกยกมาก่อนเปิดใช้งานจริง',
    ],
  },
  {
    id: 'onb-custom-dev',
    code: 'ONB-03',
    titleTh: 'ปรับแต่งฟีเจอร์เฉพาะองค์กร & เชื่อมต่อระบบ (Custom Development)',
    titleEn: 'Custom Workflows, Reports & Integrations',
    scopeTh:
      'ออกแบบแบบฟอร์มเอกสารเฉพาะบริษัท เพิ่มขั้นตอนอนุมัติหลายระดับ ปรับแต่งรายงาน KPI หรือเชื่อมต่อ API/ฐานข้อมูลเดิมขององค์กร',
    scopeEn:
      'Custom document templates, multi-step approval flows, tailored KPI exports, or external system/API integration.',
    priceDisplayTh: 'ประเมินตามขอบเขตงาน',
    priceDisplayEn: 'Scoped by Requirements',
    billingNoteTh: 'เสนอราคาแยกก่อนเริ่มงานทุกครั้ง',
    billingNoteEn: 'Fixed quote approved before build',
    estimatedBasePriceThb: 8500,
    estimatedMonthlyThb: 0,
    deliverablesTh: [
      'วิเคราะห์เวิร์กโฟลว์จริงขององค์กรและสรุปสเปกงานก่อนพัฒนา',
      'ปรับแต่งหน้าจอ เอกสาร A4 หรือเชื่อมต่อระบบภายนอกตามข้อตกลง',
      'ส่งมอบพร้อมคู่มือการใช้งานและรับประกันแก้บั๊ก 30 วัน',
    ],
  },
  {
    id: 'onb-ma-support',
    code: 'ONB-04',
    titleTh: 'สัญญาดูแลระบบ & สำรองข้อมูลต่อเนื่อง (MA / Support)',
    titleEn: 'Ongoing Maintenance & Backup (MA)',
    scopeTh:
      'ซัพพอร์ตด่วนผ่านแชต/รีโมตเมื่อทีมช่างติดปัญหา ตรวจเช็กความเสถียร อัปเดตแพลตฟอร์ม และสำรองข้อมูลประจำเดือน',
    scopeEn:
      'Priority remote support, stability checks, platform updates, and scheduled monthly database backups.',
    priceDisplayTh: 'เริ่มต้น ฿1,500 / เดือน',
    priceDisplayEn: 'From ฿1,500 / mo',
    billingNoteTh: 'รายเดือน หรือเหมาดูแลรายปี',
    billingNoteEn: 'Monthly or annual retainer',
    estimatedBasePriceThb: 0,
    estimatedMonthlyThb: 1500,
    deliverablesTh: [
      'ซัพพอร์ตด่วนผ่านแชตหรือรีโมตเมื่อพบปัญหาหน้างาน',
      'แก้ไขบั๊กและอัปเดตความเข้ากันได้ของระบบต่อเนื่อง',
      'สำรองฐานข้อมูลประจำเดือน (Monthly Backup)',
    ],
  },
];

export function buildSolutionTierQuotationContext(
  tier: SolutionTierPackage,
  billing: SolutionBillingDisplay
): PreliminaryPackageContext {
  const isBuyout = billing === 'BUYOUT';
  const priceDisplay = isBuyout ? tier.buyoutPriceLabelTh : tier.monthlyPriceLabelTh;
  return {
    id: `tier-${tier.id}-${billing.toLowerCase()}`,
    name: `แพ็กเกจ ${tier.name} — ${tier.taglineTh}`,
    subtitle: `${tier.audienceTh} (ราคามาตรฐานยังไม่รวมค่าติดตั้ง/ย้ายข้อมูล/ปรับแต่ง)`,
    priceRangeDisplay: priceDisplay,
    priceUnit: isBuyout
      ? 'ซื้อขาดซอร์สโค้ด / สิทธิ์ใช้งาน (ไม่รวม Onboarding)'
      : 'เช่าใช้งานรายเดือน SaaS (ไม่รวม Onboarding)',
    estimatedBasePriceThb: isBuyout ? tier.buyoutPriceThb || 0 : 0,
    estimatedMonthlyThb: isBuyout ? 0 : tier.monthlyPriceThb || 0,
    features: [
      ...tier.highlightsTh,
      'หมายเหตุ: ค่าบริการติดตั้ง ย้ายข้อมูล และปรับแต่งเฉพาะองค์กรแยกคิดตามรายการ Onboarding ที่เลือก',
    ],
    initialNote: `สนใจแพ็กเกจ ${tier.name} (${isBuyout ? 'รูปแบบซื้อขาด' : 'รูปแบบรายเดือน SaaS'})`,
  };
}

export function buildOnboardingQuotationContext(
  item: OnboardingCustomServiceItem
): PreliminaryPackageContext {
  return {
    id: item.id,
    name: `${item.code} · ${item.titleTh}`,
    subtitle: 'ค่าบริการติดตั้ง ปรับแต่ง และย้ายข้อมูล (Onboarding / Custom แยกจากแพ็กเกจมาตรฐาน)',
    priceRangeDisplay: item.priceDisplayTh,
    priceUnit: item.billingNoteTh,
    estimatedBasePriceThb: item.estimatedBasePriceThb,
    estimatedMonthlyThb: item.estimatedMonthlyThb,
    features: item.deliverablesTh,
    initialNote: `ขอประเมินค่าบริการแยก: ${item.titleTh}`,
  };
}

export function isSafePublicHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
