export type CaseCategory = 'all' | 'electrical' | 'hvac' | 'plumbing_other' | 'it_system';

export interface SkillSystem {
  id: string;
  index: string;
  titleTh: string;
  titleEn: string;
  levelLabel: string;
  isPrimary: boolean;
  summary: string;
  tasks: string[];
}

export interface CertificationItem {
  id: string;
  title: string;
  category: 'ใบอนุญาตวิชาชีพ' | 'อบรมความปลอดภัย' | 'วุฒิการศึกษา' | 'ใบรับรองอื่นๆ';
  issuer: string;
  year: string;
  credentialCode?: string;
  imageUrl?: string;
}

export interface CaseStudyItem {
  id: string;
  category: Exclude<CaseCategory, 'all'>;
  categoryLabel: string;
  workType: string;
  title: string;
  problem: string;
  solution: string;
  result: string;
  hasBeforeAfter?: boolean;
  beforeImageUrl?: string;
  afterImageUrl?: string;
  imageUrl?: string;
  imageAlt: string;
}

export interface WorkExperienceItem {
  id: string;
  period: string;
  role: string;
  organization: string;
  buildingTypes: string;
  responsibilities: string[];
}

export interface ProfileData {
  kicker: string;
  fullName: string;
  roles: string[];
  headlinePitch: string;
  yearsExperience: number;
  systemsCount: number;
  licenseHighlight: string;
  heroImageUrl: string;
  phoneDisplay: string;
  phoneHref: string;
  lineId: string;
  email: string;
  customResumeDataUrl?: string;
  customResumeFileName?: string;
}

export const UNIFIED_OWNER_PIN_HASH =
  '01fd4d10e2dc405cf1909b47689607a412808ecb8b11e98d588c270b3bf9d36a';

export const INITIAL_WORK_STATS = {
  completedRepairs: 240,
  pmCompleted: 60,
} as const;

export const FILTER_OPTIONS: { id: CaseCategory; label: string }[] = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'electrical', label: 'ระบบไฟฟ้า' },
  { id: 'hvac', label: 'ระบบแอร์' },
  { id: 'plumbing_other', label: 'ระบบประปา/อื่นๆ' },
  { id: 'it_system', label: 'ระบบ IT / หลังบ้าน' },
];

export const INITIAL_PROFILE: ProfileData = {
  kicker:
    'บริการงานช่างระบบอาคาร • พัฒนาเว็บแอป/ระบบหลังบ้าน • โชว์รูมรถ & คลังอะไหล่แบ่งปัน',
  fullName: 'นาย โสภณวิชญ์ สุขสวัสดิ์',
  roles: [
    'งานช่างระบบอาคาร & ซ่อมอิเล็กทรอนิกส์',
    'พัฒนาเว็บแอป / ระบบหลังบ้าน',
    'โชว์รูมรถมือ 2 & คลังอะไหล่แบ่งปัน',
  ],
  headlinePitch:
    'ให้บริการครบวงจรทั้งงานช่างระบบอาคารและซ่อมอิเล็กทรอนิกส์ รับพัฒนาซอฟต์แวร์/เว็บแอปสำหรับธุรกิจ และโชว์รูมรถมอเตอร์ไซค์/อะไหล่คัดสภาพ พร้อมประเมินหน้างานและส่งมอบงานจริงอย่างมืออาชีพ',
  yearsExperience: 5,
  systemsCount: 5,
  licenseHighlight: 'ใบอนุญาตช่างไฟฟ้าฯ · อบรมความปลอดภัย',
  heroImageUrl: '/src/assets/images/candid_hero_mdb_1796250775351.jpg',
  phoneDisplay: '02-000-TECH (ฝ่ายปฏิบัติการกลาง)',
  phoneHref: 'tel:0803848064',
  lineId: '@techflow.official',
  email: 'frongsophonwit@gmail.com',
};

export const SKILL_SYSTEMS: SkillSystem[] = [
  {
    id: 'electrical',
    index: '01.',
    titleTh: 'ระบบไฟฟ้ากำลัง',
    titleEn: 'Electrical',
    levelLabel: 'เชี่ยวชาญหลัก · มีใบอนุญาต',
    isPrimary: true,
    summary:
      'ตรวจเช็ค ตู้ MDB/DB, ไฟ 1-3 เฟส, Emergency Light, ตรวจวัดค่าทางไฟฟ้าด้วย Clamp Meter / Megger',
    tasks: [
      'ตรวจเช็คและบำรุงรักษาตู้ MDB / DB และระบบไฟ 1–3 เฟส',
      'ตรวจสอบระบบไฟฉุกเฉิน (Emergency Light) และโคมป้ายทางออก',
      'ตรวจวัดค่ากระแส แรงดัน และค่าความเป็นฉนวนด้วย Clamp Meter / Megger',
    ],
  },
  {
    id: 'hvac',
    index: '02.',
    titleTh: 'ระบบปรับอากาศ',
    titleEn: 'HVAC',
    levelLabel: 'เชี่ยวชาญ · ปฏิบัติงานได้จริง',
    isPrimary: true,
    summary:
      'แอร์ Split Type, VRV/VRF, Chiller, Cooling Tower, ล้างแอร์และตรวจเช็กแรงดันน้ำยา',
    tasks: [
      'ซ่อมบำรุงเครื่องปรับอากาศ Split Type, VRV/VRF และระบบ Chiller',
      'ดูแลบำรุงรักษา Cooling Tower ประจำปีและควบคุมคุณภาพน้ำหมุนเวียน',
      'ถอดล้างคอยล์เย็น-คอยล์ร้อน พร้อมตรวจเช็กแรงดันน้ำยาและกระแสคอมเพรสเซอร์',
    ],
  },
  {
    id: 'plumbing',
    index: '03.',
    titleTh: 'ระบบสุขาภิบาลและประปา',
    titleEn: 'Sanitary & Plumbing',
    levelLabel: 'ปฏิบัติงานได้จริง',
    isPrimary: false,
    summary: 'Booster Pump, Transfer Pump, ระบบบำบัดน้ำเสีย, ซ่อมท่อรั่วซึม',
    tasks: [
      'ตรวจเช็คและซ่อมบำรุงชุดปั๊ม Booster Pump และ Transfer Pump',
      'ควบคุมดูแลระบบบำบัดน้ำเสียและบ่อพักประจำอาคาร',
      'แก้ไขท่อรั่วซึม เปลี่ยนวาล์ว และปรับตั้ง Pressure Switch',
    ],
  },
  {
    id: 'fire',
    index: '04.',
    titleTh: 'ระบบป้องกันอัคคีภัย',
    titleEn: 'Fire Protection',
    levelLabel: 'ปฏิบัติงานได้จริง',
    isPrimary: false,
    summary:
      'ตรวจเช็ค ตู้ควบคุม Fire Alarm (FCP), Fire Pump, Sprinkler, ตรวจเช็กถังดับเพลิง',
    tasks: [
      'ตรวจสอบตู้ควบคุมสัญญาณแจ้งเหตุเพลิงไหม้ Fire Alarm (FCP)',
      'ตรวจเช็คความพร้อมระบบ Fire Pump, Jockey Pump และหัวกระจายน้ำ Sprinkler',
      'ตรวจสอบแรงดันและบันทึกประวัติถังดับเพลิงประจำจุดทั่วอาคาร',
    ],
  },
  {
    id: 'civil',
    index: '05.',
    titleTh: 'งานโครงสร้าง งานทั่วไป และระบบ IT หลังบ้าน',
    titleEn: 'Civil, Facility Tools & IT Support',
    levelLabel: 'ปฏิบัติงานได้จริง',
    isPrimary: false,
    summary:
      'งานสี ปูน กระเบื้อง ฝ้าเพดาน, จัดทำแผน/รายงาน PM ด้วย Excel, อ่านแบบ AutoCAD เบื้องต้น และดูแลระบบหลังบ้านองค์กร',
    tasks: [
      'งานซ่อมแซมโครงสร้างทั่วไป งานสี ปูน กระเบื้อง และฝ้าเพดาน',
      'จัดทำแผนและรายงานการซ่อมบำรุงเชิงป้องกัน (PM) ด้วย Excel และอ่านแบบ AutoCAD เบื้องต้น',
      'ดูแลระบบ IT หลังบ้าน เครือข่าย และอุปกรณ์สำนักงานพร้อมใช้งานจริงในองค์กร',
    ],
  },
];

export const INITIAL_CERTIFICATIONS: CertificationItem[] = [
  {
    id: 'cert-electric-lv1',
    title: 'หนังสือรับรองความรู้ความสามารถ ช่างไฟฟ้าภายในอาคาร ระดับ 1',
    category: 'ใบอนุญาตวิชาชีพ',
    issuer: 'กรมพัฒนาฝีมือแรงงาน',
    year: '2567',
    credentialCode: 'พร้อมแสดงเอกสารฉบับจริงในวันสัมภาษณ์',
  },
  {
    id: 'cert-safety-ops',
    title: 'ผ่านการอบรมความปลอดภัยในการทำงานบนที่สูง / ที่อับอากาศ / ดับเพลิงขั้นต้น',
    category: 'อบรมความปลอดภัย',
    issuer: 'หลักสูตรความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน',
    year: '2567',
    credentialCode: 'ผ่านเกณฑ์มาตรฐานความปลอดภัยหน้างาน',
  },
  {
    id: 'cert-edu-pws',
    title: 'วุฒิการศึกษา ปวส. สาขาช่างไฟฟ้ากำลัง',
    category: 'วุฒิการศึกษา',
    issuer: 'ประกาศนียบัตรวิชาชีพชั้นสูง (ปวส.)',
    year: '2563',
    credentialCode: 'สาขาวิชาไฟฟ้ากำลัง',
  },
];

export const INITIAL_CASE_STUDIES: CaseStudyItem[] = [
  {
    id: 'case-cooling-tower',
    category: 'hvac',
    categoryLabel: 'ระบบแอร์',
    workType: 'PM ประจำปี',
    title: 'ตรวจเช็กและบำรุงรักษา Cooling Tower ประจำปี (PM)',
    problem: 'คราบหินปูนเกาะและมีสนิม น้ำหมุนเวียนสกปรก ส่งผลต่อการระบายความร้อนและตัวถัง',
    solution:
      'ฉีดล้างคราบหินปูนทำความสะอาดทั่วระบบ เปลี่ยนถ่ายน้ำใหม่ และทาสีรองพื้นกันสนิมตามด้วยสีทับหน้า',
    result:
      'ได้น้ำหมุนเวียนที่ไหลเวียนดีขึ้น ระบายความร้อนได้เต็มประสิทธิภาพ และป้องกันโครงสร้างผุกร่อนทรุดตัว',
    hasBeforeAfter: true,
    beforeImageUrl: '/src/assets/images/candid_cooling_before_1796250774804.jpg',
    afterImageUrl: '/src/assets/images/candid_cooling_after_1796250774602.jpg',
    imageAlt: 'ภาพหน้างานเปรียบเทียบก่อนและหลังการบำรุงรักษา Cooling Tower ประจำปีพร้อมทีมช่างปฏิบัติงาน',
  },
  {
    id: 'case-hvac-coil',
    category: 'hvac',
    categoryLabel: 'ระบบแอร์',
    workType: 'CM / PM',
    title: 'แก้ไขแอร์ไม่เย็นและล้างระบบคอยล์เย็น (CM/PM)',
    problem: 'แอร์ไม่เย็น ลมออกเบา เกิดจากฝุ่นเกาะหนาแน่นที่แผงคอยล์ร้อนและฟิลเตอร์คอยล์เย็น',
    solution: 'ถอดล้างทำความสะอาดฟิลเตอร์ แผงคอยล์เย็น และฉีดล้างแผงคอยล์ร้อน พร้อมตรวจเช็กการทำงานของระบบ',
    result: 'ลมผ่านสะดวกขึ้น ได้อากาศที่เย็นสม่ำเสมอ ลดภาระการทำงานของคอมเพรสเซอร์',
    imageUrl: '/src/assets/images/candid_hvac_single_1796250797302.jpg',
    imageAlt: 'ช่างเข้าดำเนินการฉีดล้างคอยล์เย็นเครื่องปรับอากาศหน้างานจริง',
  },
  {
    id: 'case-booster-pump',
    category: 'plumbing_other',
    categoryLabel: 'ระบบประปา/อื่นๆ',
    workType: 'CM แก้ไขฉุกเฉิน',
    title: 'ซ่อมบำรุงชุดปั๊มน้ำ Booster Pump และเปลี่ยน Pressure Switch (CM)',
    problem: 'ปั๊มน้ำ Booster Pump ไม่ทำงาน แรงดันน้ำในอาคารตก',
    solution:
      'ตรวจวัดแรงดันไฟฟ้าไล่วงจรพบสายขาดในและ Pressure Switch เสื่อมสภาพ จึงเดินสายแก้ไขและเปลี่ยน Pressure Switch ตัวใหม่',
    result: 'ชุดปั๊มน้ำกลับมาตัด-ต่อแรงดันและจ่ายน้ำภายในอาคารได้ตามปกติอย่างเสถียร',
    imageUrl: '/src/assets/images/candid_booster_pump_1796250775450.jpg',
    imageAlt: 'ช่างตรวจเช็คและปรับตั้ง Pressure Switch ที่ชุดปั๊มน้ำ Booster Pump หน้างาน',
  },
  {
    id: 'case-led-renovation',
    category: 'electrical',
    categoryLabel: 'ระบบไฟฟ้า',
    workType: 'Renovation',
    title: 'ปรับปรุงระบบไฟส่องสว่างอาคารเป็น LED (Renovation)',
    problem: 'โคมฟลูออเรสเซนต์รุ่นเดิมใช้พลังงานสูงและต้องเปลี่ยนหลอด/สตาร์ทเตอร์บ่อย',
    solution: 'ดำเนินการเปลี่ยนสตาร์ทเตอร์และปรับปรุงชุดโคมไฟส่องสว่างพื้นที่ส่วนกลางเป็นระบบหลอด LED',
    result: 'ประหยัดพลังงานไฟฟ้าของอาคารอย่างชัดเจน ให้แสงสว่างสม่ำเสมอ และลดต้นทุนบำรุงรักษาระยะยาว',
    imageUrl: '/src/assets/images/candid_led_corridor_1796250774349.jpg',
    imageAlt: 'ช่างกำลังติดตั้งเปลี่ยนหลอดไฟโถงอาคารเป็นระบบ LED ประหยัดพลังงาน',
  },
  {
    id: 'case-it-staff-app',
    category: 'it_system',
    categoryLabel: 'ระบบ IT / หลังบ้าน',
    workType: 'Web App & Automation',
    title: 'พัฒนาระบบแจ้งซ่อมอาคารและสต็อกอะไหล่ (Web App + LINE OA)',
    problem:
      'งานแจ้งซ่อมทางแชทตกหล่น ติดตามสถานะงานยาก และยอดเบิกใช้อะไหล่หน้างานไม่ตรงกับสต็อกจริง',
    solution:
      'ออกแบบและพัฒนาระบบแจ้งซ่อมออนไลน์ ตัดสต็อกอะไหล่ ออกใบเสนอราคา และส่งแจ้งเตือนงานช่างผ่าน LINE OA อัตโนมัติ',
    result:
      'ลดเวลาประสานงานหน้างาน ตรวจสอบประวัติซ่อมย้อนหลังและยอดอะไหล่คงเหลือได้แบบเรียลไทม์ทั้งฝ่ายช่างและฝ่ายบริหาร',
    imageUrl: '/src/assets/images/candid_it_staff_app_1796292731220.jpg',
    imageAlt: 'ช่างตรวจเช็กแดชบอร์ดแจ้งซ่อมอาคารและสต็อกอะไหล่บนคอมพิวเตอร์และมือถือในห้องวิศวกรรม',
  },
  {
    id: 'case-it-meter-pm',
    category: 'it_system',
    categoryLabel: 'ระบบ IT / หลังบ้าน',
    workType: 'PM & Meter Digitalization',
    title: 'จัดทำระบบจดมิเตอร์น้ำ-ไฟและตารางแผน PM ดิจิทัล',
    problem:
      'การจดมิเตอร์น้ำ-ไฟรายห้องและรายงาน PM บนกระดาษใช้เวลานาน เกิดข้อผิดพลาดในการคีย์ข้อมูลซ้ำซ้อน',
    solution:
      'วางโครงสร้างตารางบันทึกมิเตอร์ผ่านแท็บเล็ตและไฟล์ Excel Automation พร้อมสูตรคำนวณหน่วยใช้และรอบแจ้งเตือน PM ประจำเดือน',
    result:
      'ลดความผิดพลาดในการคิดค่าน้ำ-ไฟประจำรอบ และสรุปรายงานสภาพระบบอาคารส่งผู้บริหารได้ตรงเวลาทุกเดือน',
    imageUrl: '/src/assets/images/candid_it_meter_pm_1796292732625.jpg',
    imageAlt: 'ช่างใช้แท็บเล็ตบันทึกค่ามิเตอร์น้ำ-ไฟและตาราง PM ที่โถงมิเตอร์อาคาร',
  },
];

export interface PmChecklistItem {
  code: string;
  system: string;
  task: string;
  frequency: string;
  standardValue: string;
  sampleResult: string;
}

export const PM_CHECKLIST_SAMPLE: PmChecklistItem[] = [
  {
    code: 'PM-EL-01',
    system: 'ไฟฟ้ากำลัง (MDB / DB)',
    task: 'ตรวจวัดแรงดันไฟฟ้า 3 เฟส (L1-L2, L2-L3, L3-L1) และกระแสโหลดด้วย Clamp Meter',
    frequency: 'รายสัปดาห์ / รายเดือน',
    standardValue: '380–415V (ยฑ5%), โหลดสมดุลไม่เกิน 80% พิกัดเบรกเกอร์',
    sampleResult: 'ปกติ (398V / โหลด 62%)',
  },
  {
    code: 'PM-EL-02',
    system: 'ไฟฟ้ากำลัง (MDB / DB)',
    task: 'ตรวจจุดต่อขั้วสายไฟ ความร้อนผิดปกติ (Thermal Check) และทดสอบ Emergency Light',
    frequency: 'รายเดือน',
    standardValue: 'ไม่เกิดความร้อนสะสม, ไฟฉุกเฉินสำรองไฟได้ ≥ 2 ชม.',
    sampleResult: 'ปกติ (ขันแน่นจุดต่อและทดสอบผ่าน)',
  },
  {
    code: 'PM-AC-01',
    system: 'ระบบปรับอากาศ (HVAC)',
    task: 'ถอดล้างฟิลเตอร์ ตรวจสภาพคอยล์เย็น-คอยล์ร้อน และวัดกระแสคอมเพรสเซอร์',
    frequency: 'ทุก 3 เดือน',
    standardValue: 'อุณหภูมิลมออก 12–15°C, กระแสอยู่ในพิกัด Nameplate',
    sampleResult: 'ปกติ (ล้างทำความสะอาดเรียบร้อย)',
  },
  {
    code: 'PM-AC-02',
    system: 'ระบบปรับอากาศ (Cooling Tower)',
    task: 'ตรวจคุณภาพน้ำหมุนเวียน ล้างตะกรัน/หินปูน ตรวจลูกลอย และสภาพสีกันสนิมโครงสร้าง',
    frequency: 'รายเดือน / PM ประจำปี',
    standardValue: 'น้ำหมุนเวียนใส ระดับน้ำคงที่ ไม่มีคราบอุดตันหัวสเปรย์',
    sampleResult: 'ปกติ (ฉีดล้างและถ่ายน้ำตามรอบ)',
  },
  {
    code: 'PM-PL-01',
    system: 'สุขาภิบาลและประปา (Booster Pump)',
    task: 'ตรวจแรงดันตัด-ต่อ Pressure Switch, เช็กรั่วซึม Mechanical Seal และสลับการทำงานปั๊ม',
    frequency: 'รายสัปดาห์ / รายเดือน',
    standardValue: 'แรงดันคงที่ 3.5–5.0 Bar, สลับปั๊ม Auto ปกติ',
    sampleResult: 'ปกติ (4.2 Bar / สลับทำงานครบชุด)',
  },
  {
    code: 'PM-FP-01',
    system: 'ป้องกันอัคคีภัย (Fire Alarm & Pump)',
    task: 'ตรวจสถานะตู้ FCP (Normal/No Fault), ทดสอบเดินเครื่อง Fire/Jockey Pump และเกจถังดับเพลิง',
    frequency: 'รายเดือน',
    standardValue: 'ตู้ FCP ปกติ 100%, เข็มเกจถังดับเพลิงอยู่โซนสีเขียว',
    sampleResult: 'ปกติ (พร้อมใช้งาน 100%)',
  },
];

export function buildPmChecklistCsv(): string {
  const headers = [
    'รหัสงาน',
    'ระบบอาคาร',
    'รายการตรวจเช็กเชิงป้องกัน (PM)',
    'ความถี่',
    'เกณฑ์มาตรฐานที่กำหนด',
    'ตัวอย่างผลตรวจล่าสุด',
  ];
  const escapeCell = (val: string) => `"${val.replaceAll('"', '""')}"`;
  const rows = PM_CHECKLIST_SAMPLE.map((item) =>
    [
      item.code,
      item.system,
      item.task,
      item.frequency,
      item.standardValue,
      item.sampleResult,
    ]
      .map(escapeCell)
      .join(',')
  );
  return `\uFEFF${headers.map(escapeCell).join(',')}\n${rows.join('\n')}\n`;
}

export const WORK_EXPERIENCE: WorkExperienceItem[] = [
  {
    id: 'exp-solutions-2568',
    period: '2568 – ปัจจุบัน',
    role: 'ผู้ให้บริการโซลูชันซอฟต์แวร์ & ช่างซ่อมบำรุงระบบอาคาร (Solutions & Building MEP)',
    organization: 'Galaxy Place และงานรับพัฒนาโปรเจกต์อิสระ',
    buildingTypes: 'อาคารชุด · สำนักงาน · ระบบเว็บแอปสำหรับร้านค้าและนิติบุคคล · โชว์รูมรถ & อะไหล่',
    responsibilities: [
      'ออกแบบและพัฒนาเว็บแอป/ระบบหลังบ้าน (Custom Web App + Google Sheets/Drive + PromptPay QR) สำหรับงานแจ้งซ่อมอาคาร สต็อกอะไหล่ และบริหารสัญญาผ่อน',
      'ดูแลและวางแผนซ่อมบำรุงเชิงป้องกัน (PM) ระบบประกอบอาคารครบ 5 ระบบ พร้อมจัดทำรายงานสรุปผลดิจิทัล',
      'รับซ่อมตรวจเช็กบอร์ดอิเล็กทรอนิกส์/เครื่องใช้ไฟฟ้าทางพัสดุ และคัดสภาพตรวจเช็กระบบไฟ-เครื่องยนต์รถมอเตอร์ไซค์มือ 2 ก่อนส่งมอบ',
    ],
  },
  {
    id: 'exp-mep-2564',
    period: '2564 – 2567',
    role: 'ช่างเทคนิค / ช่างซ่อมบำรุงระบบอาคาร (Building Maintenance Technician — MEP & Civil)',
    organization: 'งานดูแลระบบอาคารชุด สำนักงาน และงานหน้างานภาคสนาม (ประสบการณ์รวม 5 ปี)',
    buildingTypes: 'ระบบไฟฟ้า (MDB/DB) · ระบบปรับอากาศ (Split/VRV/Cooling Tower) · ประปา/ปั๊มน้ำ · ป้องกันอัคคีภัย',
    responsibilities: [
      'ปฏิบัติงานตรวจเช็กและแก้ไขปัญหาฉุกเฉิน (CM) ระบบไฟฟ้า 1–3 เฟส, เครื่องปรับอากาศ, ปั๊มน้ำ Booster/Transfer และระบบแจ้งเหตุเพลิงไหม้',
      'ดำเนินการบำรุงรักษาเชิงป้องกันตามรอบ (PM) เช่น ล้างและกันสนิม Cooling Tower, ตรวจวัดโหลดตู้ MDB และจดบันทึกมิเตอร์น้ำ-ไฟประจำเดือน',
      'ประสานงาน ควบคุม และตรวจรับงานผู้รับเหมาภายนอก (Vendor) ให้ได้มาตรฐานความปลอดภัยและส่งมอบงานตรงเวลา',
    ],
  },
];

export interface ToolCategoryGroup {
  id: string;
  titleTh: string;
  titleEn: string;
  items: { name: string; detailTh: string; detailEn: string }[];
}

export const TOOLS_AND_INSTRUMENTS: ToolCategoryGroup[] = [
  {
    id: 'mep-instruments',
    titleTh: 'เครื่องมือวัดไฟฟ้า & ระบบ MEP',
    titleEn: 'Electrical & MEP Instruments',
    items: [
      {
        name: 'Clamp Meter & Multimeter',
        detailTh: 'วัดกระแสโหลด 3 เฟส แรงดัน และไล่วงจรควบคุม',
        detailEn: '3-phase load amp, voltage & control circuit diagnostics',
      },
      {
        name: 'Megger (Insulation Tester)',
        detailTh: 'ตรวจวัดค่าความเป็นฉนวนสายไฟและขดลวดมอเตอร์',
        detailEn: 'Cable & motor winding insulation resistance testing',
      },
      {
        name: 'Manifold Gauge & Thermal Check',
        detailTh: 'วัดแรงดันน้ำยาแอร์ และตรวจจุดความร้อนสะสมตู้ MDB',
        detailEn: 'HVAC refrigerant pressure & MDB thermal spot inspection',
      },
    ],
  },
  {
    id: 'facility-ops',
    titleTh: 'ระบบอาคาร & เอกสาร PM',
    titleEn: 'Facility Ops & PM Tools',
    items: [
      {
        name: 'Excel PM & Meter Automation',
        detailTh: 'จัดทำตารางแผน PM ประจำเดือนและสูตรคำนวณมิเตอร์น้ำ-ไฟ',
        detailEn: 'Monthly PM schedules & automated utility meter sheets',
      },
      {
        name: 'AutoCAD 2D (Blueprint Reading)',
        detailTh: 'อ่านแบบแปลนไฟฟ้า ประปา และผังอุปกรณ์ประกอบอาคาร',
        detailEn: 'Electrical, plumbing & building mechanical schematic reading',
      },
      {
        name: 'Fire Alarm FCP & Pump Control',
        detailTh: 'ทดสอบตู้แจ้งเหตุเพลิงไหม้, Fire/Jockey Pump และ Booster',
        detailEn: 'FCP panel check, Fire/Jockey Pump & Booster calibration',
      },
    ],
  },
  {
    id: 'it-backend',
    titleTh: 'IT & ระบบหลังบ้านองค์กร',
    titleEn: 'Facility IT & Automation',
    items: [
      {
        name: 'Google Apps Script & Sheets',
        detailTh: 'พัฒนาเว็บแอปแจ้งซ่อม ตัดสต็อกอะไหล่ และออกเอกสาร PDF',
        detailEn: 'Custom repair ticketing, stock & PDF automation web apps',
      },
      {
        name: 'LINE OA Messaging API',
        detailTh: 'เชื่อมต่อแจ้งเตือนงานซ่อมและรอบ PM ถึงทีมช่างอัตโนมัติ',
        detailEn: 'Automated work-order & PM alerts to technician LINE groups',
      },
      {
        name: 'LAN / Wi-Fi / CCTV Support',
        detailTh: 'ดูแลเครือข่ายสำนักงาน กล้องวงจรปิด และอุปกรณ์ IT ประจำอาคาร',
        detailEn: 'Office network, CCTV troubleshooting & IT asset maintenance',
      },
    ],
  },
];

/* ============================================================================
   SERVICE & SETUP PRICING PACKAGES (Public Display + Owner Billing Presets)
   ============================================================================ */

export interface ServicePricingPackage {
  id: string;
  tierCode: string;
  nameTh: string;
  nameEn: string;
  subtitleTh: string;
  priceDisplay: string;
  priceUnitTh: string;
  defaultPriceThb: number;
  highlighted?: boolean;
  highlightLabel?: string;
  features: string[];
  inquiryTemplate: string;
}

export interface ServicePricingAddon {
  id: string;
  titleTh: string;
  priceDisplay: string;
  detailTh: string;
  defaultPriceThb: number;
}

export interface OwnerBillingPreset {
  id: string;
  shortLabel: string;
  projectTitle: string;
  scopeSummary: string;
  oneTimePriceThb: number;
  monthlyFeeThb: number;
  monthlySetupFeeThb: number;
  optionFocus: 'ONE_TIME' | 'MONTHLY_SAAS' | 'BOTH';
  quickQrAmountThb: number;
  notes: string;
}

export const SERVICE_COVERAGE_NOTICE = {
  remoteHeadline: 'ติดตั้งและอบรมการใช้งานผ่านระบบออนไลน์ 100% (ทั่วประเทศ)',
  remoteDescription:
    'ดำเนินการติดตั้งระบบบนบัญชีลูกค้า เชื่อมต่อแจ้งเตือน LINE และอบรมการใช้งานแบบออนไลน์ครบทุกขั้นตอนทั่วประเทศ ช่วยประหยัดเวลาและต้นทุนค่าเดินทาง',
  onsiteHeadline:
    'มีบริการเข้าสำรวจหน้างานและติดป้าย QR Code (เฉพาะพื้นที่กรุงเทพฯ และปริมณฑล - มีค่าบริการเพิ่มเติม)',
} as const;

export const SERVICE_PRICING_PACKAGES: ServicePricingPackage[] = [
  {
    id: 'pkg-standard-remote',
    tierCode: '01 · STANDARD REMOTE',
    nameTh: 'แพ็กเกจติดตั้งออนไลน์',
    nameEn: 'Standard Remote',
    subtitleTh: 'พร้อมใช้งานจริงผ่านระบบออนไลน์ 100% ทั่วประเทศ',
    priceDisplay: '฿3,500 – 5,500',
    priceUnitTh: 'จ่ายครั้งเดียว (One-Time Setup)',
    defaultPriceThb: 4500,
    features: [
      'ติดตั้งฐานข้อมูล Google Sheets พร้อมโครงสร้างชีตมาตรฐาน',
      'ติดตั้งและตั้งค่าสคริปต์ระบบหลังบ้าน (Code.gs) บนบัญชีลูกค้า',
      'เชื่อมต่อระบบแจ้งเตือนงานซ่อมและสถานะเข้า LINE',
      'สอนการใช้งานระบบออนไลน์ครบทุกฟังก์ชัน 1 ชั่วโมง',
    ],
    inquiryTemplate:
      'สวัสดีครับ สนใจขอใบเสนอราคา "แพ็กเกจติดตั้งออนไลน์ (Standard Remote · ฿3,500–5,500)" สำหรับติดตั้งระบบครับ',
  },
  {
    id: 'pkg-pro-setup',
    tierCode: '02 · PRO SETUP',
    nameTh: 'แพ็กเกจพร้อมใช้งานเต็มรูปแบบ',
    nameEn: 'Pro Setup',
    subtitleTh: 'ตั้งค่าครบจบพร้อมฐานข้อมูลเครื่องจักรและป้าย QR Code',
    priceDisplay: '฿7,500 – 12,000',
    priceUnitTh: 'จ่ายครั้งเดียว (Full Turnkey Setup)',
    defaultPriceThb: 9500,
    highlighted: true,
    highlightLabel: 'แนะนำสำหรับนิติบุคคลและองค์กร',
    features: [
      'รวมทุกอย่างในแพ็กเกจติดตั้งออนไลน์ (Standard Remote)',
      'นำเข้าข้อมูลรายการอะไหล่และทะเบียนเครื่องจักร/อุปกรณ์เข้าระบบ',
      'สร้างไฟล์ป้าย QR Code แจ้งซ่อมและจุดตรวจเช็กพร้อมสั่งพิมพ์',
      'เทรนนิ่งแยกฝั่งแอดมินผู้ดูแลระบบและทีมช่างหน้างานอย่างละเอียด',
    ],
    inquiryTemplate:
      'สวัสดีครับ สนใจขอใบเสนอราคา "แพ็กเกจพร้อมใช้งานเต็มรูปแบบ (Pro Setup · ฿7,500–12,000)" พร้อมนำเข้าข้อมูลและไฟล์ QR Code ครับ',
  },
  {
    id: 'pkg-ma-contract',
    tierCode: '03 · MA CONTRACT',
    nameTh: 'สัญญาดูแลระบบรายเดือน / รายปี',
    nameEn: 'MA Contract',
    subtitleTh: 'ดูแลความเสถียรต่อเนื่อง ไม่ต้องกังวลปัญหาระบบล่ม',
    priceDisplay: 'เริ่มต้น ฿1,500/เดือน',
    priceUnitTh: 'รายเดือน หรือเหมาดูแลรายปี',
    defaultPriceThb: 1500,
    features: [
      'ซัพพอร์ตด่วนเมื่อพบปัญหาการใช้งานผ่านแชตหรือรีโมต',
      'แก้ไขบั๊กและปรับจูนการทำงานเมื่อมีการอัปเดตแพลตฟอร์ม',
      'อัปเดตเวอร์ชันและปรับปรุงประสิทธิภาพระบบต่อเนื่อง',
      'สำรองข้อมูลฐานข้อมูล (Monthly Backup) ป้องกันข้อมูลสูญหาย',
    ],
    inquiryTemplate:
      'สวัสดีครับ สนใจสอบถาม "สัญญาดูแลระบบรายเดือน/รายปี (MA Contract · เริ่มต้น ฿1,500/เดือน)" ครับ',
  },
];

export const SERVICE_PRICING_ADDONS: ServicePricingAddon[] = [
  {
    id: 'addon-bugfix',
    titleTh: 'บริการซ่อมระบบ / แก้บั๊กรายครั้ง',
    priceDisplay: 'เริ่มต้น ฿500',
    detailTh: 'ตรวจสอบและแก้ไขสคริปต์ สูตร Google Sheets หรือระบบแจ้งเตือน LINE เป็นรายครั้ง',
    defaultPriceThb: 500,
  },
  {
    id: 'addon-onsite-bkk',
    titleTh: 'บริการเข้าสำรวจหน้างานและติดป้าย QR Code (พื้นที่ กทม. / ปริมณฑล)',
    priceDisplay: '+฿2,500/วัน',
    detailTh: 'เข้าสำรวจพื้นที่หน้างาน จุดติดตั้ง QR Code อุปกรณ์ และช่วยเทรนนิ่งทีมช่างที่อาคาร',
    defaultPriceThb: 2500,
  },
];

export const OWNER_BILLING_PRESETS: OwnerBillingPreset[] = [
  {
    id: 'preset-standard-remote',
    shortLabel: 'ติดตั้งออนไลน์ (฿4,500)',
    projectTitle: 'แพ็กเกจติดตั้งออนไลน์ (Standard Remote)',
    scopeSummary:
      'ติดตั้งฐานข้อมูล Google Sheets + ระบบหลังบ้าน Code.gs + เชื่อมต่อแจ้งเตือน LINE + สอนใช้งานออนไลน์ 1 ชม. (100% Online ทั่วประเทศ)',
    oneTimePriceThb: 4500,
    monthlyFeeThb: 1500,
    monthlySetupFeeThb: 3500,
    optionFocus: 'ONE_TIME',
    quickQrAmountThb: 4500,
    notes: 'ติดตั้งและอบรมผ่านระบบออนไลน์ 100% (ช่วงราคามาตรฐาน ฿3,500–5,500)',
  },
  {
    id: 'preset-pro-setup',
    shortLabel: 'Pro Setup ครบชุด (฿9,500)',
    projectTitle: 'แพ็กเกจพร้อมใช้งานเต็มรูปแบบ (Pro Setup)',
    scopeSummary:
      'ติดตั้ง Google Sheets + Code.gs + เชื่อม LINE + นำเข้าข้อมูลอะไหล่/เครื่องจักร + สร้างไฟล์ QR Code พร้อมพิมพ์ + เทรนนิ่งแยกแอดมินและทีมช่าง',
    oneTimePriceThb: 9500,
    monthlyFeeThb: 1500,
    monthlySetupFeeThb: 7500,
    optionFocus: 'ONE_TIME',
    quickQrAmountThb: 9500,
    notes: 'แพ็กเกจพร้อมใช้งานเต็มรูปแบบ (ช่วงราคามาตรฐาน ฿7,500–12,000)',
  },
  {
    id: 'preset-ma-contract',
    shortLabel: 'ดูแลระบบ MA (฿1,500/ด.)',
    projectTitle: 'สัญญาดูแลระบบรายเดือน / รายปี (MA Contract)',
    scopeSummary:
      'ซัพพอร์ตด่วน แก้บั๊ก อัปเดตเวอร์ชัน และสำรองข้อมูลฐานข้อมูล (Backup) ประจำเดือน',
    oneTimePriceThb: 15000,
    monthlyFeeThb: 1500,
    monthlySetupFeeThb: 0,
    optionFocus: 'MONTHLY_SAAS',
    quickQrAmountThb: 1500,
    notes: 'สัญญาดูแลระบบ MA เริ่มต้น ฿1,500/เดือน (หรือเหมาดูแลรายปี)',
  },
  {
    id: 'preset-repair-once',
    shortLabel: 'ซ่อมระบบ/แก้บั๊ก (฿500)',
    projectTitle: 'บริการซ่อมระบบ / แก้บั๊กรายครั้ง',
    scopeSummary:
      'ตรวจสอบและแก้ไขข้อผิดพลาดของระบบ Google Sheets / Code.gs หรือการเชื่อมต่อแจ้งเตือน LINE รายครั้ง',
    oneTimePriceThb: 500,
    monthlyFeeThb: 1500,
    monthlySetupFeeThb: 0,
    optionFocus: 'ONE_TIME',
    quickQrAmountThb: 500,
    notes: 'ค่าบริการซ่อมระบบ/แก้บั๊กรายครั้ง (เริ่มต้น ฿500 ตามความซับซ้อนของงาน)',
  },
  {
    id: 'preset-onsite-bkk',
    shortLabel: 'สำรวจหน้างาน กทม. (฿2,500)',
    projectTitle: 'บริการเข้าสำรวจหน้างานและติดป้าย QR Code (กทม. / ปริมณฑล)',
    scopeSummary:
      'เข้าสำรวจหน้างานในพื้นที่กรุงเทพฯ และปริมณฑล พร้อมช่วยติดป้าย QR Code จุดแจ้งซ่อม/อุปกรณ์และแนะนำทีมช่าง',
    oneTimePriceThb: 2500,
    monthlyFeeThb: 1500,
    monthlySetupFeeThb: 0,
    optionFocus: 'ONE_TIME',
    quickQrAmountThb: 2500,
    notes: 'บริการเสริมเฉพาะพื้นที่กรุงเทพฯ และปริมณฑล (+฿2,500/วัน)',
  },
  {
    id: 'preset-electronics-repair',
    shortLabel: 'ค่าซ่อมอิเล็กทรอนิกส์ (฿850)',
    projectTitle: 'ค่าบริการตรวจซ่อมเครื่องใช้ไฟฟ้า / บอร์ดอิเล็กทรอนิกส์ (ส่งพัสดุ)',
    scopeSummary:
      'ตรวจเช็กวงจร ซ่อมแซมเปลี่ยนอะไหล่ ทดสอบโหลดจริงพร้อมคลิปยืนยัน และรับประกันงานซ่อม',
    oneTimePriceThb: 850,
    monthlyFeeThb: 0,
    monthlySetupFeeThb: 0,
    optionFocus: 'ONE_TIME',
    quickQrAmountThb: 850,
    notes: 'ซ่อมเสร็จพร้อมส่งคลิปทดสอบก่อนโอนชำระและจัดส่งพัสดุกลับ',
  },
];



