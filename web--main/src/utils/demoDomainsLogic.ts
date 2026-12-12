export type DemoSystemSlug =
  | 'web-main'
  | 'galaxy-staff'
  | 'motodiag-ecu'
  | 'customer-portal'
  | 'sheets-engine';

export interface DemoDomainConfig {
  id: string;
  slug: DemoSystemSlug;
  code: string;
  name: string;
  shortTitle: string;
  domainLabel: string;
  category: string;
  statusLabel: string;
  summary: string;
  techStack: string;
  sandboxHint: string;
}

export const DEMO_DOMAIN_CATALOG: DemoDomainConfig[] = [
  {
    id: 'sys-web-main',
    slug: 'web-main',
    code: 'SYS-01',
    name: 'All-in-One Technical & Commerce Hub (web--main)',
    shortTitle: 'Commerce Hub',
    domainLabel: 'web-main.sophonwit-hub.app',
    category: 'แพลตฟอร์มธุรกิจครบวงจร',
    statusLabel: 'โดเมนทดลองเล่นจริง',
    summary:
      'เว็บแอปศูนย์รวม 5 หมวดหลัก: คลังอะไหล่ PromptPay QR ล็อกสต็อก, งานช่างอาคาร PM & รับซ่อมพัสดุ, โชว์รูมรถมือ 2, ร้านขาย/เช่าโค้ด และระบบหลังบ้าน',
    techStack: 'React · TypeScript · Tailwind · PWA · Google Apps Script (7 Sheets)',
    sandboxHint: 'ทดลองกดสั่งอะไหล่ สร้าง QR พร้อมเพย์ ล็อกสต็อก และอนุมัติยอดจากฝั่งเจ้าของร้านได้ทันที',
  },
  {
    id: 'sys-galaxy-staff',
    slug: 'galaxy-staff',
    code: 'SYS-02',
    name: 'Galaxy STAFF Service — ระบบงานช่างอาคาร & แผน PM',
    shortTitle: 'Galaxy STAFF PM',
    domainLabel: 'galaxy-staff.sophonwit-hub.app',
    category: 'ระบบอาคาร & Facility PM',
    statusLabel: 'โดเมนทดลองเล่นจริง',
    summary:
      'ระบบปฏิบัติงานช่างอาคารครบวงจร: หน้าล็อก PIN พนักงาน (1234), ใบงานซ่อมครบ 3 สถานะพร้อมประวัติอัปเดต, ลงเวลาเข้า-ออกคำนวณ OT, คลังอะไหล่เบิก-รับเข้า และแดชบอร์ดสรุปผลสด',
    techStack: 'AppLockScreen PIN · Work Orders & PM · Attendance/OT · Spare Parts · Live Dashboard',
    sandboxHint:
      'กดปุ่มทดลองใช้งานเดโม (PIN: 1234) เพื่อทดสอบใบงานซ่อม ลงเวลาคำนวณ OT เบิก-รับอะไหล่ ดูกราฟสรุป และรีเซ็ตข้อมูลเดโมได้ทันที',
  },
  {
    id: 'sys-motodiag-ecu',
    slug: 'motodiag-ecu',
    code: 'SYS-03',
    name: 'MotoDiag ECU & Garage Suite',
    shortTitle: 'MotoDiag ECU',
    domainLabel: 'motodiag-ecu.sophonwit-hub.app',
    category: 'ระบบอู่ซ่อม & วิเคราะห์โค้ด',
    statusLabel: 'โดเมนทดลองเล่นจริง',
    summary:
      'ระบบศูนย์ซ่อมรถจักรยานยนต์ สแกนโค้ดความผิดปกติ ECU/MIL บันทึกประวัติซ่อมตามทะเบียน และออกใบเสร็จพร้อม QR พร้อมเพย์',
    techStack: 'TypeScript · ECU DTC/MIL Scanner · Offline-Ready PWA · PromptPay QR Receipt',
    sandboxHint: 'ทดลองเลือกรุ่นรถ สแกนโค้ด ECU เคลียร์ไฟ MIL เปิดใบงานซ่อมตามทะเบียน และสร้างใบเสร็จ QR',
  },
  {
    id: 'sys-customer-portal',
    slug: 'customer-portal',
    code: 'SYS-04',
    name: 'Customer Self-Service Tracking & Expiry Portal',
    shortTitle: 'Customer Portal',
    domainLabel: 'track.sophonwit-hub.app',
    category: 'พอร์ทัลตรวจสอบสถานะลูกค้า',
    statusLabel: 'โดเมนทดลองเล่นจริง',
    summary:
      'ให้ลูกค้าค้นหาด้วยเบอร์โทรเพื่อดูเลขพัสดุ, ตารางผ่อนรถ, สถานะงานซ่อมพร้อมตกลงราคา/แนบสลิป และเช็กวันหมดอายุเช่าระบบได้เอง 24 ชม.',
    techStack: 'Phone Lookup · Privacy Address Mask · PromptPay QR · Self-Service',
    sandboxHint: 'ทดลองค้นหาด้วยเบอร์จำลองเพื่อดูพัสดุ ตารางผ่อนรถ ตกลงราคาซ่อม และต่ออายุเช่าระบบ',
  },
  {
    id: 'sys-sheets-engine',
    slug: 'sheets-engine',
    code: 'SYS-05',
    name: 'Google Sheets 7-Sheet Auto-Sync Backend (Code.gs)',
    shortTitle: '7-Sheet Code.gs',
    domainLabel: 'script.google.com/macros/s/.../exec',
    category: 'ระบบหลังบ้านไร้ค่าเซิร์ฟเวอร์',
    statusLabel: 'โดเมนทดลองเล่นจริง',
    summary:
      'สคริปต์ Code.gs ไฟล์เดียวสร้างและจัดเรียง 7 ชีตอัตโนมัติ (Products, Orders, Repair_Jobs, Motorcycles, Installment_Contracts, Subscriptions, Consignments) พร้อมรองรับชีตเพิ่มใหม่ต่อท้าย',
    techStack: 'Google Apps Script · 7-Sheet Auto-Sort · Drive Slip Storage · JSON API',
    sandboxHint: 'ทดลองยิงคำสั่ง doGet/doPost จำลองการเพิ่มชีตใหม่ และดูการจัดเรียงลำดับชีตอัตโนมัติ',
  },
];

const SLUG_ALIASES: Record<string, DemoSystemSlug> = {
  'web-main': 'web-main',
  'sys-01': 'web-main',
  'sys-web-main': 'web-main',
  'galaxy-staff': 'galaxy-staff',
  'sys-02': 'galaxy-staff',
  'sys-galaxy-staff': 'galaxy-staff',
  'motodiag-ecu': 'motodiag-ecu',
  'sys-03': 'motodiag-ecu',
  'sys-motodiag-ecu': 'motodiag-ecu',
  'customer-portal': 'customer-portal',
  'sys-04': 'customer-portal',
  'sys-customer-portal': 'customer-portal',
  'track': 'customer-portal',
  'sheets-engine': 'sheets-engine',
  'sys-05': 'sheets-engine',
  'sys-sheets-engine': 'sheets-engine',
  'codegs': 'sheets-engine',
};

export function parseDemoSlugFromSearch(search: string): DemoSystemSlug | null {
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('demo')?.trim().toLowerCase();
    if (!raw) return null;
    return SLUG_ALIASES[raw] ?? null;
  } catch {
    return null;
  }
}

export function buildShareableDemoUrl(
  origin: string,
  pathname: string,
  slug: DemoSystemSlug
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanPath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${cleanOrigin}${cleanPath}?demo=${encodeURIComponent(slug)}`;
}

export function getDemoConfigBySlug(slug: DemoSystemSlug): DemoDomainConfig {
  return DEMO_DOMAIN_CATALOG.find((item) => item.slug === slug) ?? DEMO_DOMAIN_CATALOG[0];
}

// ============================================================================
// SYS-03: MotoDiag ECU & Garage Suite Data & Helpers
// ============================================================================

export interface EcuFaultCode {
  dtc: string;
  milBlink: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  titleTh: string;
  causeTh: string;
  fixTh: string;
  estimatedThb: number;
}

export interface EcuBikeProfile {
  id: string;
  model: string;
  plate: string;
  protocol: string;
  batteryVoltage: number;
  coolantTempC: number;
  tpsVoltage: number;
  idleRpm: number;
  o2Voltage: number;
  initialFaults: EcuFaultCode[];
}

export const INITIAL_ECU_BIKES: EcuBikeProfile[] = [
  {
    id: 'bike-pcx160',
    model: 'Honda PCX 160 ABS (2023)',
    plate: '4กฉ 9012 นนทบุรี',
    protocol: 'Honda K-Line / OBD2 6-Pin',
    batteryVoltage: 12.6,
    coolantTempC: 88,
    tpsVoltage: 0.49,
    idleRpm: 1680,
    o2Voltage: 0.42,
    initialFaults: [
      {
        dtc: 'P0122',
        milBlink: 'MIL 8 ครั้ง',
        severity: 'HIGH',
        titleTh: 'เซ็นเซอร์เรือนลิ้นเร่ง (TPS) แรงดันต่ำผิดปกติ',
        causeTh: 'ปลั๊กเซ็นเซอร์ TPS หลวม หรือรางถ่านเซ็นเซอร์สึกจากความชื้น',
        fixTh: 'ล้างคอนแทคปลั๊ก TPS + รีเซ็ตมุมเปิดลิ้นเร่ง (ECM Reset)',
        estimatedThb: 650,
      },
      {
        dtc: 'P0505',
        milBlink: 'MIL 29 ครั้ง',
        severity: 'MEDIUM',
        titleTh: 'วาล์วคุมรอบเดินเบา (IACV) ทำงานคลาดเคลื่อน',
        causeTh: 'เขม่าสะสมในช่องทางเดินอากาศรอบเดินเบา',
        fixTh: 'ถอดล้างเรือนลิ้นเร่งและชุด IACV พร้อมตั้งค่าเดินเบาใหม่',
        estimatedThb: 450,
      },
    ],
  },
  {
    id: 'bike-wave125i',
    model: 'Honda Wave 125i LED (2022)',
    plate: '1กข 4821 กทม',
    protocol: 'Honda DLC 4-Pin (PGM-FI)',
    batteryVoltage: 11.7,
    coolantTempC: 94,
    tpsVoltage: 0.51,
    idleRpm: 1420,
    o2Voltage: 0.14,
    initialFaults: [
      {
        dtc: 'P0132',
        milBlink: 'MIL 21 ครั้ง',
        severity: 'MEDIUM',
        titleTh: 'เซ็นเซอร์ไอเสีย (O2 Sensor) อ่านค่าส่วนผสมบางเกินไป',
        causeTh: 'ปลายเซ็นเซอร์ O2 มีเขม่าจับหนา หรือสายไฟกรอบขาดใน',
        fixTh: 'ตรวจเช็กสายไฟ O2 Sensor และเปลี่ยนหัวเซ็นเซอร์แท้ศูนย์',
        estimatedThb: 980,
      },
      {
        dtc: 'P0562',
        milBlink: 'MIL 1 ครั้ง',
        severity: 'LOW',
        titleTh: 'แรงดันระบบชาร์จ / แบตเตอรี่ต่ำขณะสตาร์ท',
        causeTh: 'แบตเตอรี่เสื่อมเก็บไฟไม่อยู่ (ต่ำกว่า 12.0V)',
        fixTh: 'ทดสอบแผ่นชาร์จ + เปลี่ยนแบตเตอรี่แห้ง 5Ah',
        estimatedThb: 550,
      },
    ],
  },
  {
    id: 'bike-nmax155',
    model: 'Yamaha NMAX 155 Connected (2024)',
    plate: '6กต 3315 ปทุมธานี',
    protocol: 'Yamaha CAN-Bus OBD2 (Euro 5)',
    batteryVoltage: 12.8,
    coolantTempC: 103,
    tpsVoltage: 0.68,
    idleRpm: 1550,
    o2Voltage: 0.56,
    initialFaults: [
      {
        dtc: 'P0115',
        milBlink: 'Code 21',
        severity: 'HIGH',
        titleTh: 'เซ็นเซอร์อุณหภูมิน้ำหล่อเย็น (ECT) ค่าผิดปกติ',
        causeTh: 'น้ำหล่อเย็นพร่องหรือขั้วเซ็นเซอร์ ECT ออกซิไดซ์',
        fixTh: 'ไล่ลมระบบหล่อเย็น เติม Coolant ใหม่ และตรวจเช็กเซ็นเซอร์ ECT',
        estimatedThb: 720,
      },
    ],
  },
];

export interface GarageJobItem {
  id: string;
  plate: string;
  bikeModel: string;
  customerName: string;
  customerPhone: string;
  symptom: string;
  items: { label: string; priceThb: number }[];
  status: 'CHECKING' | 'REPAIRING' | 'READY' | 'PAID';
  createdAt: string;
}

export const INITIAL_GARAGE_JOBS: GarageJobItem[] = [
  {
    id: 'JOB-2569-108',
    plate: '4กฉ 9012 นนทบุรี',
    bikeModel: 'Honda PCX 160 ABS',
    customerName: 'คุณกิตติพงษ์ ใจดี',
    customerPhone: '089-456-7890',
    symptom: 'ไฟเครื่องโชว์ค้าง + เดินเบาสะดุดตอนเครื่องเย็น',
    items: [
      { label: 'สแกนโค้ด ECU & รีเซ็ต ECM', priceThb: 250 },
      { label: 'ล้างเรือนลิ้นเร่ง + IACV', priceThb: 450 },
      { label: 'เปลี่ยนหัวเทียน Iridium แท้', priceThb: 320 },
    ],
    status: 'READY',
    createdAt: 'วันนี้ 10:15',
  },
  {
    id: 'JOB-2569-107',
    plate: '1กข 4821 กทม',
    bikeModel: 'Honda Wave 125i LED',
    customerName: 'คุณสมชาย สายช่าง',
    customerPhone: '081-234-5678',
    symptom: 'สตาร์ทติดยาก กินน้ำมันมากขึ้น',
    items: [
      { label: 'เปลี่ยนแบตเตอรี่แห้ง 5Ah', priceThb: 550 },
      { label: 'เปลี่ยนน้ำมันเครื่องสังเคราะห์ 0.8L', priceThb: 190 },
    ],
    status: 'REPAIRING',
    createdAt: 'วันนี้ 09:05',
  },
];

export function computeGarageJobTotal(items: { priceThb: number }[]): number {
  return items.reduce((sum, item) => sum + Math.max(0, Math.round(item.priceThb || 0)), 0);
}

// ============================================================================
// SYS-05: 7-Sheet Auto-Sort Sandbox Engine
// ============================================================================

export const SANDBOX_CORE_SHEETS = [
  'Products',
  'Orders',
  'Repair_Jobs',
  'Motorcycles',
  'Installment_Contracts',
  'Subscriptions',
  'Consignments',
] as const;

export interface SandboxSheetRecord {
  name: string;
  isCore: boolean;
  headers: string[];
  rows: Record<string, string | number>[];
}

export function sortSandboxSheets(sheets: SandboxSheetRecord[]): SandboxSheetRecord[] {
  const coreOrder = new Map<string, number>(
    SANDBOX_CORE_SHEETS.map((name, idx) => [name.toLowerCase(), idx])
  );
  return [...sheets].sort((a, b) => {
    const idxA = coreOrder.get(a.name.toLowerCase());
    const idxB = coreOrder.get(b.name.toLowerCase());
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
}

export function createInitialSandboxSheets(): SandboxSheetRecord[] {
  return [
    {
      name: 'Products',
      isCore: true,
      headers: ['id', 'sku', 'name', 'priceThb', 'status'],
      rows: [
        { id: 'PRD-01', sku: 'FLUKE-107', name: 'ดิจิทัลมัลติมิเตอร์ Fluke 107 (มือสองสภาพ 95%)', priceThb: 2890, status: 'AVAILABLE' },
        { id: 'PRD-02', sku: 'SCHNEIDER-32A', name: 'เบรกเกอร์ RCBO กันดูด 32A ใหม่แกะกล่อง', priceThb: 790, status: 'AVAILABLE' },
      ],
    },
    {
      name: 'Orders',
      isCore: true,
      headers: ['orderNo', 'customerName', 'totalThb', 'status', 'trackingNo'],
      rows: [
        { orderNo: 'ORD-2569-018', customerName: 'คุณธนพล รัตนชัย', totalThb: 2890, status: 'SHIPPED', trackingNo: 'TH0149827361A' },
      ],
    },
    {
      name: 'Repair_Jobs',
      isCore: true,
      headers: ['jobCode', 'device', 'quoteThb', 'status'],
      rows: [
        { jobCode: 'REP-2569-024', device: 'บอร์ดแอร์ Inverter Daikin E7', quoteThb: 1450, status: 'QUOTED' },
      ],
    },
    {
      name: 'Motorcycles',
      isCore: true,
      headers: ['code', 'model', 'priceThb', 'status'],
      rows: [
        { code: 'MOTO-01', model: 'Honda PCX 160 ABS ปี 2023', priceThb: 64900, status: 'AVAILABLE' },
      ],
    },
    {
      name: 'Installment_Contracts',
      isCore: true,
      headers: ['contractNo', 'buyerName', 'monthlyThb', 'paidTerms'],
      rows: [
        { contractNo: 'CNT-2569-005', buyerName: 'คุณธนพล รัตนชัย', monthlyThb: 2850, paidTerms: '4/24 งวด' },
      ],
    },
    {
      name: 'Subscriptions',
      isCore: true,
      headers: ['subCode', 'appName', 'plan', 'status', 'expiresAt'],
      rows: [
        { subCode: 'SUB-8841', appName: 'Galaxy STAFF Service Pro', plan: 'YEARLY', status: 'ACTIVE', expiresAt: '2027-06-30' },
      ],
    },
    {
      name: 'Consignments',
      isCore: true,
      headers: ['code', 'title', 'askingPriceThb', 'commissionRatePct', 'status'],
      rows: [
        { code: 'CSG-104', title: 'สว่านกระแทกไร้สาย Makita 18V พร้อมแบต 2 ก้อน', askingPriceThb: 3900, commissionRatePct: 10, status: 'PUBLISHED' },
      ],
    },
  ];
}
