import type { OrgRoleCode } from '../../../packages/contracts/src/org-rbac';
import type { UserAccessRole } from '../types';
import { safeJsonParse, safeStorageGetString } from './safeStorage';

export type StandardDepartmentId = 'MEP' | 'HK' | 'SEC' | 'FIN' | 'MGT';

export interface StandardDepartmentSpec {
  id: StandardDepartmentId;
  name: string;
  shortLabel: string;
  aliases: string[];
}

export const STANDARD_DEPARTMENTS: readonly StandardDepartmentSpec[] = [
  {
    id: 'MEP',
    name: 'แผนกช่างอาคาร (MEP)',
    shortLabel: 'ช่างอาคาร (MEP)',
    aliases: ['MEP', 'ENG', 'ฝ่ายอาคาร', 'ช่างอาคาร', 'แผนกช่าง', 'แผนกช่างอาคาร', 'วิศวกรรมอาคาร', 'ซ่อมบำรุง'],
  },
  {
    id: 'HK',
    name: 'แผนกแม่บ้าน (Housekeeping)',
    shortLabel: 'แม่บ้าน (HK)',
    aliases: ['HK', 'HOUSEKEEPING', 'แม่บ้าน', 'แผนกแม่บ้าน', 'ฝ่ายแม่บ้าน', 'ทำความสะอาด'],
  },
  {
    id: 'SEC',
    name: 'แผนก รปภ. (Security)',
    shortLabel: 'รปภ. (Security)',
    aliases: ['SEC', 'SECURITY', 'รปภ', 'รปภ.', 'รักษาความปลอดภัย', 'หน่วยรักษาความปลอดภัย', 'แผนก รปภ.'],
  },
  {
    id: 'FIN',
    name: 'แผนกบัญชีการเงิน (Finance)',
    shortLabel: 'บัญชีการเงิน (Finance)',
    aliases: ['FIN', 'FINANCE', 'บัญชี', 'ฝ่ายบัญชี', 'ฝ่ายบัญชีการเงิน', 'แผนกบัญชี', 'แผนกบัญชีการเงิน'],
  },
  {
    id: 'MGT',
    name: 'ผู้จัดการอาคาร (Manager)',
    shortLabel: 'ผู้จัดการอาคาร (Manager)',
    aliases: ['MGT', 'EXEC', 'MANAGER', 'บริหาร', 'ผู้จัดการอาคาร', 'ฝ่ายบริหารอาคาร', 'นิติบุคคล'],
  },
] as const;

export const STANDARD_DEPARTMENT_NAMES: readonly string[] = STANDARD_DEPARTMENTS.map(
  (d) => d.name
);

const EXACT_ROLE_MAP: Record<string, OrgRoleCode> = {
  TECH: 'TECH',
  TECHNICIAN: 'TECH',
  'ช่าง': 'TECH',
  'ช่างเทคนิค': 'TECH',
  'ช่างอาคาร': 'TECH',
  'ช่างปฏิบัติการ': 'TECH',
  'ช่างเทคนิค (TECH)': 'TECH',
  'พนักงานปฏิบัติการ': 'TECH',

  CHIEF_ENG: 'CHIEF_ENG',
  CHIEF_ENGINEER: 'CHIEF_ENG',
  'DEPT HEAD': 'CHIEF_ENG',
  DEPT_HEAD: 'CHIEF_ENG',
  'หัวหน้าช่าง': 'CHIEF_ENG',
  'หัวหน้าช่างอาคาร': 'CHIEF_ENG',
  'หัวหน้าแผนกช่าง': 'CHIEF_ENG',
  'หัวหน้าช่างวิศวกรรม': 'CHIEF_ENG',
  'หัวหน้าฝ่ายช่าง': 'CHIEF_ENG',
  'หัวหน้างานช่าง': 'CHIEF_ENG',
  'หัวหน้าช่าง / วิศวกร': 'CHIEF_ENG',

  HOUSEKEEPING: 'HOUSEKEEPING',
  HK: 'HOUSEKEEPING',
  'แม่บ้าน': 'HOUSEKEEPING',
  'หัวหน้าแม่บ้าน': 'HOUSEKEEPING',
  'แผนกแม่บ้าน': 'HOUSEKEEPING',
  'ฝ่ายแม่บ้าน': 'HOUSEKEEPING',

  SECURITY: 'SECURITY',
  SEC: 'SECURITY',
  'รปภ': 'SECURITY',
  'รปภ.': 'SECURITY',
  'หัวหน้า รปภ.': 'SECURITY',
  'หัวหน้าหน่วยรักษาความปลอดภัย': 'SECURITY',
  'หน่วยรักษาความปลอดภัย': 'SECURITY',
  'รักษาความปลอดภัย': 'SECURITY',

  FINANCE: 'FINANCE',
  FIN: 'FINANCE',
  'บัญชี': 'FINANCE',
  'ฝ่ายบัญชี': 'FINANCE',
  'ฝ่ายบัญชีการเงิน': 'FINANCE',
  'หัวหน้าฝ่ายบัญชีการเงิน': 'FINANCE',
  'หัวหน้าบัญชี': 'FINANCE',
  'แผนกบัญชีการเงิน': 'FINANCE',

  MANAGER: 'MANAGER',
  MGT: 'MANAGER',
  'ผู้จัดการ': 'MANAGER',
  'ผู้จัดการอาคาร': 'MANAGER',

  VP: 'VP',
  'รองประธาน': 'VP',

  PRESIDENT: 'PRESIDENT',
  ADMIN: 'PRESIDENT',
  'ประธาน': 'PRESIDENT',
  'ประธานบริษัท': 'PRESIDENT',
  'ผู้ดูแลระบบ': 'PRESIDENT',
  'ผู้ดูแลระบบเริ่มต้น (ADMIN)': 'PRESIDENT',
};

function matchRoleString(raw?: string | null): OrgRoleCode | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  if (EXACT_ROLE_MAP[trimmed]) return EXACT_ROLE_MAP[trimmed];
  if (EXACT_ROLE_MAP[upper]) return EXACT_ROLE_MAP[upper];

  // Keyword fallback for Thai compound titles (order matters: check chief/head before generic tech)
  if (/หัวหน้าช่าง|หัวหน้าแผนกช่าง|หัวหน้าฝ่ายช่าง|CHIEF[\s_-]?ENG/i.test(trimmed)) {
    return 'CHIEF_ENG';
  }
  if (/ผู้จัดการอาคาร|BUILDING[\s_-]?MANAGER/i.test(trimmed)) {
    return 'MANAGER';
  }
  if (/รองประธาน|\bVP\b/i.test(trimmed)) {
    return 'VP';
  }
  if (/ประธาน|ผู้ดูแลระบบ|SUPER[\s_-]?ADMIN/i.test(trimmed)) {
    return 'PRESIDENT';
  }
  if (/แม่บ้าน|HOUSEKEEP/i.test(trimmed)) {
    return 'HOUSEKEEPING';
  }
  if (/รปภ|รักษาความปลอดภัย|SECURITY/i.test(trimmed)) {
    return 'SECURITY';
  }
  if (/บัญชี|การเงิน|FINANCE/i.test(trimmed)) {
    return 'FINANCE';
  }
  if (/ช่าง|TECH/i.test(trimmed)) {
    return 'TECH';
  }

  return null;
}

export function readStoredSessionRole(): OrgRoleCode | null {
  if (typeof window === 'undefined') return null;
  const raw =
    safeStorageGetString('techflow_staff_session', '') ||
    safeStorageGetString('staff_session', '');
  if (!raw) return null;
  const parsed = safeJsonParse<{ role?: string; name?: string; fullName?: string } | null>(raw, null);
  if (!parsed || typeof parsed !== 'object') return null;
  return matchRoleString(parsed.role) || matchRoleString(parsed.name || parsed.fullName);
}

export function normalizeOperationalRole(params: {
  role?: string | null;
  roles?: string[] | null;
  userName?: string | null;
  accessRole?: UserAccessRole | null;
  remoteRole?: OrgRoleCode | null;
  isAdmin?: boolean;
}): OrgRoleCode {
  if (params.remoteRole) return params.remoteRole;

  const fromRole = matchRoleString(params.role);
  if (fromRole) return fromRole;

  if (Array.isArray(params.roles)) {
    for (const r of params.roles) {
      const matched = matchRoleString(r);
      if (matched) return matched;
    }
  }

  const fromName = matchRoleString(params.userName);
  if (fromName) return fromName;

  const fromSession = readStoredSessionRole();
  if (fromSession) return fromSession;

  if (params.accessRole === 'Dept Head') return 'CHIEF_ENG';
  if (params.accessRole === 'Admin' || params.isAdmin) return 'MANAGER';

  return 'TECH';
}

export function canManageShiftRoster(role: OrgRoleCode, isAdmin = false): boolean {
  return isAdmin || role === 'CHIEF_ENG' || role === 'MANAGER' || role === 'PRESIDENT';
}

export function resolveDepartmentByRole(role: OrgRoleCode): string {
  switch (role) {
    case 'TECH':
    case 'CHIEF_ENG':
      return 'แผนกช่างอาคาร (MEP)';
    case 'HOUSEKEEPING':
      return 'แผนกแม่บ้าน (Housekeeping)';
    case 'SECURITY':
      return 'แผนก รปภ. (Security)';
    case 'FINANCE':
      return 'แผนกบัญชีการเงิน (Finance)';
    case 'MANAGER':
    case 'VP':
    case 'PRESIDENT':
    default:
      return 'ผู้จัดการอาคาร (Manager)';
  }
}

export function resolveDefaultDepartmentForRole(
  role: OrgRoleCode,
  existingDepartment?: string | null
): string {
  const candidate = (existingDepartment || '').trim();
  if (candidate) {
    const upper = candidate.toUpperCase();
    for (const spec of STANDARD_DEPARTMENTS) {
      if (
        spec.name === candidate ||
        spec.id === upper ||
        spec.aliases.some((a) => a.toUpperCase() === upper || candidate.includes(a))
      ) {
        return spec.name;
      }
    }
  }
  return resolveDepartmentByRole(role);
}

// ============================================================================
// Default PM Monthly Seed Templates (5 Departments)
// ============================================================================

export type PmFreqCode = 'Y' | 'M' | 'Q' | 'S' | 'A';

export interface DepartmentPmSeedItem {
  id: string;
  item: string;
  equipment: string;
  location: string;
  code: string;
  floor: string;
  frequency: PmFreqCode;
  days: Record<number, PmFreqCode | ''>;
  department: string;
  checklistItems: string[];
}

export const DEFAULT_DEPARTMENT_PM_SEEDS: readonly DepartmentPmSeedItem[] = [
  // 1. ช่างอาคาร (MEP)
  {
    id: 'seed-mep-1',
    item: '1',
    equipment: 'MDB-01 ตู้เมนไฟฟ้าหลัก',
    location: 'ห้องไฟฟ้าหลัก',
    code: 'MEP-MDB-01',
    floor: 'ชั้น B1',
    frequency: 'M',
    days: { 1: 'M', 15: 'M' },
    department: 'แผนกช่างอาคาร (MEP)',
    checklistItems: [
      'ตรวจอุณหภูมิขั้วสายไฟและบัสบาร์ด้วย Thermo Scan',
      'ตรวจค่าแรงดันไฟ 3 เฟส และกระแสโหลดไม่เกินพิกัด',
      'ตรวจสถานะเบรกเกอร์หลักและไฟแสดงสถานะครบทุกเฟส',
    ],
  },
  {
    id: 'seed-mep-2',
    item: '2',
    equipment: 'AHU-01 ระบบปรับอากาศส่วนกลาง',
    location: 'ห้องเครื่องปรับอากาศ',
    code: 'MEP-AHU-01',
    floor: 'ชั้น 3',
    frequency: 'M',
    days: { 5: 'M', 20: 'M' },
    department: 'แผนกช่างอาคาร (MEP)',
    checklistItems: [
      'ถอดล้างฟิลเตอร์อากาศและตรวจความตึงสายพานพัดลม',
      'ตรวจวัดอุณหภูมิลมเข้า-ออก และทำความสะอาดถาดน้ำทิ้ง',
      'เช็กเสียงและการสั่นสะเทือนของมอเตอร์และแบริ่ง',
    ],
  },
  {
    id: 'seed-mep-3',
    item: '3',
    equipment: 'Fire Pump & Jockey Pump',
    location: 'ห้องปั๊มดับเพลิง',
    code: 'MEP-FP-01',
    floor: 'ชั้น B1',
    frequency: 'M',
    days: { 7: 'M', 14: 'M', 21: 'M', 28: 'M' },
    department: 'แผนกช่างอาคาร (MEP)',
    checklistItems: [
      'ทดสอบเดินเครื่อง Fire Pump 15 นาที (ตรวจแรงดันน้ำคงที่)',
      'ตรวจระดับน้ำมันดีเซล แบตเตอรี่ และระบบชาร์จไฟอัตโนมัติ',
      'ตรวจวาล์วหลักทุกตัวอยู่ในตำแหน่งเปิดปกติพร้อมใช้งาน',
    ],
  },
  {
    id: 'seed-mep-4',
    item: '4',
    equipment: 'Water Booster Pump ปั๊มน้ำประปา',
    location: 'ห้องปั๊มน้ำชั้นดาดฟ้า',
    code: 'MEP-WP-02',
    floor: 'ชั้นดาดฟ้า',
    frequency: 'Q',
    days: { 10: 'Q', 25: 'Q' },
    department: 'แผนกช่างอาคาร (MEP)',
    checklistItems: [
      'ตรวจแรงดัน Pressure Tank และสลับการทำงานปั๊มชุด 1/2',
      'ตรวจรอยรั่วซีลปั๊มและเช็กลูกลอยถังเก็บน้ำสำรอง',
    ],
  },

  // 2. แม่บ้าน (Housekeeping)
  {
    id: 'seed-hk-1',
    item: '1',
    equipment: 'โถงล็อบบี้ & ลิฟต์โดยสาร',
    location: 'โถงต้อนรับและโถงลิฟต์',
    code: 'HK-LBY-01',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: { 1: 'M', 8: 'M', 15: 'M', 22: 'M' },
    department: 'แผนกแม่บ้าน (Housekeeping)',
    checklistItems: [
      'เช็ดกระจกทางเข้า ปุ่มกดลิฟต์ และราวจับด้วยน้ำยาฆ่าเชื้อ',
      'ปั่นเงาพื้นหินอ่อนและดูดฝุ่นพรมทางเข้าให้ไร้คราบ',
      'ตรวจกลิ่นหอมและถังขยะจุดต้อนรับให้เรียบร้อย',
    ],
  },
  {
    id: 'seed-hk-2',
    item: '2',
    equipment: 'ห้องน้ำส่วนกลางทุกชั้น',
    location: 'โซนห้องน้ำชาย-หญิง',
    code: 'HK-WC-02',
    floor: 'ชั้น 1-5',
    frequency: 'M',
    days: { 3: 'M', 10: 'M', 17: 'M', 24: 'M' },
    department: 'แผนกแม่บ้าน (Housekeeping)',
    checklistItems: [
      'ล้างขัดสุขภัณฑ์ อ่างล้างหน้า และพื้นป้องกันลื่น',
      'เติมสบู่เหลว กระดาษชำระ และตรวจท่อน้ำทิ้งไม่ให้ตัน',
      'หากพบก๊อกรั่วหรือชักโครกชำรุด ให้กดแจ้งซ่อมด่วนทันที',
    ],
  },
  {
    id: 'seed-hk-3',
    item: '3',
    equipment: 'ห้องพักขยะและจุดคัดแยก',
    location: 'ด้านหลังอาคาร',
    code: 'HK-WST-03',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: { 5: 'M', 12: 'M', 19: 'M', 26: 'M' },
    department: 'แผนกแม่บ้าน (Housekeeping)',
    checklistItems: [
      'ฉีดล้างพื้นและถังขยะส่วนกลางพร้อมน้ำยาดับกลิ่น',
      'ตรวจการคัดแยกขยะเปียก/รีไซเคิลและปิดฝาให้สนิท',
    ],
  },

  // 3. รปภ. (Security)
  {
    id: 'seed-sec-1',
    item: '1',
    equipment: 'ระบบกล้องวงจรปิด CCTV & NVR',
    location: 'ห้องควบคุม รปภ. (Control Room)',
    code: 'SEC-CCTV-01',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: { 1: 'M', 10: 'M', 20: 'M', 30: 'M' },
    department: 'แผนก รปภ. (Security)',
    checklistItems: [
      'ตรวจภาพกล้องทุกจุด (ทางเข้า-ออก, ลานจอดรถ, ลิฟต์) ชัดเจนครบ 100%',
      'เช็กสถานะการบันทึกฮาร์ดดิสก์ย้อนหลังไม่น้อยกว่า 30 วัน',
      'ตรวจเวลาบนเครื่องบันทึกตรงกับเวลาปัจจุบัน',
    ],
  },
  {
    id: 'seed-sec-2',
    item: '2',
    equipment: 'ป้อมทางเข้า-ออก & ไม้กั้นอัตโนมัติ',
    location: 'ประตูทางเข้าหลัก',
    code: 'SEC-GATE-02',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: { 5: 'M', 15: 'M', 25: 'M' },
    department: 'แผนก รปภ. (Security)',
    checklistItems: [
      'ทดสอบเซ็นเซอร์กันไม้กั้นตีรถและเครื่องอ่านบัตรคีย์การ์ด',
      'ตรวจสมุด/ระบบแลกบัตรผู้มาติดต่อและไฟส่องสว่างป้อมยาม',
    ],
  },
  {
    id: 'seed-sec-3',
    item: '3',
    equipment: 'จุดสแกนลาดตระเวน (Guard Tour) & ทางหนีไฟ',
    location: 'บันไดหนีไฟและลานจอดรถ',
    code: 'SEC-PTR-03',
    floor: 'ทุกชั้น',
    frequency: 'M',
    days: { 7: 'M', 14: 'M', 21: 'M', 28: 'M' },
    department: 'แผนก รปภ. (Security)',
    checklistItems: [
      'ตรวจประตูหนีไฟไม่ล็อกตายและไม่มีสิ่งกีดขวาง',
      'ตรวจสแกนจุด Guard Tour ครบทุกรอบกะดึก',
      'ตรวจป้ายทางออกฉุกเฉินและไฟฉุกเฉินสว่างครบทุกจุด',
    ],
  },

  // 4. บัญชีการเงิน (Finance)
  {
    id: 'seed-fin-1',
    item: '1',
    equipment: 'ตรวจรับยอดจดมิเตอร์น้ำ-ไฟประจำรอบบิล',
    location: 'ฝ่ายบัญชีการเงิน',
    code: 'FIN-MTR-01',
    floor: 'สำนักงาน',
    frequency: 'M',
    days: { 25: 'M', 28: 'M' },
    department: 'แผนกบัญชีการเงิน (Finance)',
    checklistItems: [
      'ตรวจสอบรายการ PENDING_OCR ให้ได้รับการยืนยันครบทุกห้อง/จุด',
      'ตรวจเทียบยอดใช้น้ำ-ไฟผิดปกติ (HIGH_SPIKE) ก่อนออกใบแจ้งหนี้',
      'สรุปยอดรวมส่งออก CSV เข้าระบบบัญชี',
    ],
  },
  {
    id: 'seed-fin-2',
    item: '2',
    equipment: 'ปิดยอดชั่วโมงทำงาน & OT รอบกะ 15–15',
    location: 'ฝ่ายบัญชีการเงิน / HR',
    code: 'FIN-OT-02',
    floor: 'สำนักงาน',
    frequency: 'M',
    days: { 15: 'M', 16: 'M' },
    department: 'แผนกบัญชีการเงิน (Finance)',
    checklistItems: [
      'ตรวจสอบ Audit Log การแก้ไขเวลาและอนุมัติ Override จากผู้จัดการ',
      'ส่งออกไฟล์ Payroll OT CSV รอบวันที่ 15–15 เพื่อจัดทำเงินเดือน',
    ],
  },
  {
    id: 'seed-fin-3',
    item: '3',
    equipment: 'ตรวจใบแจ้งหนี้ค่าส่วนกลาง & สัญญา MA',
    location: 'ฝ่ายบัญชีการเงิน',
    code: 'FIN-INV-03',
    floor: 'สำนักงาน',
    frequency: 'M',
    days: { 5: 'M', 20: 'M' },
    department: 'แผนกบัญชีการเงิน (Finance)',
    checklistItems: [
      'ตรวจรายการใบแจ้งหนี้ค้างชำระและส่งแจ้งเตือนติดตามยอด',
      'ตรวจวันหมดอายุสัญญาบำรุงรักษาลิฟต์/แอร์/ดับเพลิง',
    ],
  },

  // 5. ผู้จัดการอาคาร (Manager)
  {
    id: 'seed-mgt-1',
    item: '1',
    equipment: 'ตรวจเดินอาคารประจำสัปดาห์ (Walk-through)',
    location: 'พื้นที่ส่วนกลางและห้องเครื่องทุกชั้น',
    code: 'MGT-WLK-01',
    floor: 'ทุกชั้น',
    frequency: 'M',
    days: { 4: 'M', 11: 'M', 18: 'M', 25: 'M' },
    department: 'ผู้จัดการอาคาร (Manager)',
    checklistItems: [
      'สุ่มตรวจคุณภาพงานช่าง แม่บ้าน และ รปภ. ตามมาตรฐาน SLA',
      'ตรวจความเรียบร้อยห้องเครื่อง ความสะอาด และความปลอดภัยรอบอาคาร',
    ],
  },
  {
    id: 'seed-mgt-2',
    item: '2',
    equipment: 'ทบทวนคำขอ Override & อนุมัติใบสั่งซ่อม',
    location: 'สำนักงานบริหารอาคาร',
    code: 'MGT-APR-02',
    floor: 'สำนักงาน',
    frequency: 'M',
    days: { 15: 'M', 30: 'M' },
    department: 'ผู้จัดการอาคาร (Manager)',
    checklistItems: [
      'ตรวจสอบ Override Log ตารางกะ 15–15 ภายใต้หลัก Maker-Checker',
      'อนุมัติใบขอซื้อ/ใบสั่งซ่อมภายใต้วงเงินที่ได้รับมอบหมาย',
    ],
  },
  {
    id: 'seed-mgt-3',
    item: '3',
    equipment: 'สรุปรายงาน Executive KPI ประจำเดือน',
    location: 'ห้องประชุมนิติบุคคล',
    code: 'MGT-KPI-03',
    floor: 'สำนักงาน',
    frequency: 'M',
    days: { 28: 'M' },
    department: 'ผู้จัดการอาคาร (Manager)',
    checklistItems: [
      'รวบรวมสถิติงานซ่อม อัตราปิดงาน PM และค่าใช้จ่ายพลังงานรายเดือน',
      'ส่งออกรายงาน Executive Summary เสนอคณะกรรมการอาคาร',
    ],
  },
];

// ============================================================================
// Department Quick Actions & SOP Cards (Requirement 4)
// ============================================================================

export type QuickActionKind =
  | 'OPEN_SHIFT'
  | 'OPEN_LOTO'
  | 'OPEN_METER_OCR'
  | 'OPEN_PM'
  | 'OPEN_QUICK_REPAIR'
  | 'OPEN_TOOL_REQUISITION'
  | 'OPEN_VISITOR_LOG'
  | 'TRIGGER_SOS'
  | 'EXPORT_OT'
  | 'ISSUE_INVOICE'
  | 'OPEN_DASHBOARD'
  | 'OPEN_SOP';

export interface DepartmentQuickAction {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  tone: 'blue' | 'emerald' | 'amber' | 'rose' | 'violet';
  actionKind: QuickActionKind;
  targetDepartment?: string;
  sopTitle?: string;
  sopSteps?: string[];
}

export function getDepartmentQuickActions(role: OrgRoleCode): {
  departmentTitle: string;
  actions: DepartmentQuickAction[];
} {
  if (role === 'HOUSEKEEPING') {
    return {
      departmentTitle: 'เครื่องมือด่วน & SOP — แผนกแม่บ้าน (Housekeeping)',
      actions: [
        {
          id: 'hk-checklist',
          title: 'เช็กลิสต์ความสะอาด',
          subtitle: 'เปิดแผนตรวจความสะอาดล็อบบี้ ลิฟต์ และห้องน้ำ',
          badge: 'Daily',
          tone: 'emerald',
          actionKind: 'OPEN_PM',
          targetDepartment: 'แผนกแม่บ้าน (Housekeeping)',
        },
        {
          id: 'hk-repair',
          title: 'แจ้งซ่อมด่วน',
          subtitle: 'พบก๊อกรั่ว ไฟดับ หรืออุปกรณ์ชำรุด แจ้งช่างทันที',
          badge: 'Fast',
          tone: 'amber',
          actionKind: 'OPEN_QUICK_REPAIR',
        },
        {
          id: 'hk-supply-sop',
          title: 'เบิกน้ำยา & อุปกรณ์',
          subtitle: 'ขั้นตอนตรวจสต็อกและเบิกอุปกรณ์ทำความสะอาด',
          badge: 'SOP',
          tone: 'blue',
          actionKind: 'OPEN_SOP',
          sopTitle: 'SOP แผนกแม่บ้าน: การทำความสะอาดและเบิกอุปกรณ์',
          sopSteps: [
            '1. ตรวจอุปกรณ์ PPE (ถุงมือยาง, หน้ากาก) และป้ายเตือนพื้นเปียกก่อนปฏิบัติงานทุกครั้ง',
            '2. ทำความสะอาดตามรอบเช็กลิสต์: ล็อบบี้/ลิฟต์ ทุก 2 ชม., ห้องน้ำส่วนกลาง ทุก 1 ชม.',
            '3. หากพบอุปกรณ์อาคารชำรุด (ไฟเสีย/น้ำรั่ว/กลอนพัง) ถ่ายรูปและกดแจ้งซ่อมด่วนทันที',
            '4. ตรวจนับน้ำยาทำความสะอาดและกระดาษชำระก่อนเลิกกะ และจดรายการเบิกเมื่อต่ำกว่าเกณฑ์',
          ],
        },
        {
          id: 'hk-sos',
          title: 'แจ้งเหตุฉุกเฉิน SOS',
          subtitle: 'แจ้งอุบัติเหตุ ลื่นล้ม หรือเหตุผิดปกติในพื้นที่',
          badge: 'SOS',
          tone: 'rose',
          actionKind: 'TRIGGER_SOS',
        },
      ],
    };
  }

  if (role === 'SECURITY') {
    return {
      departmentTitle: 'เครื่องมือด่วน & SOP — แผนก รปภ. (Security)',
      actions: [
        {
          id: 'sec-patrol',
          title: 'จุดตรวจลาดตระเวน',
          subtitle: 'เปิดตารางตรวจ CCTV ป้อมยาม และ Guard Tour',
          badge: 'Patrol',
          tone: 'blue',
          actionKind: 'OPEN_PM',
          targetDepartment: 'แผนก รปภ. (Security)',
        },
        {
          id: 'sec-visitor',
          title: 'บันทึกผู้มาติดต่อ',
          subtitle: 'ลงทะเบียนแลกบัตร รถเข้า-ออก และผู้รับเหมา',
          badge: 'Log',
          tone: 'emerald',
          actionKind: 'OPEN_VISITOR_LOG',
        },
        {
          id: 'sec-sos',
          title: 'แจ้งเหตุฉุกเฉิน SOS',
          subtitle: 'ส่งสัญญาณเตือนด่วนเหตุอัคคีภัย / บุกรุก / อุบัติเหตุ',
          badge: 'CRITICAL',
          tone: 'rose',
          actionKind: 'TRIGGER_SOS',
        },
        {
          id: 'sec-sop',
          title: 'คู่มือ SOP รปภ.',
          subtitle: 'ขั้นตอนรับมือเหตุฉุกเฉินและการแลกบัตรเข้าอาคาร',
          badge: 'SOP',
          tone: 'amber',
          actionKind: 'OPEN_SOP',
          sopTitle: 'SOP แผนก รปภ.: การคัดกรองและระงับเหตุฉุกเฉิน',
          sopSteps: [
            '1. ผู้มาติดต่อ/ผู้รับเหมาทุกรายต้องแลกบัตรและบันทึกลงระบบพร้อมทะเบียนรถและเวลาเข้า-ออก',
            '2. ลาดตระเวนตรวจประตูหนีไฟ ลานจอดรถ และห้องเครื่องตามรอบสแกน Guard Tour ทุก 2 ชั่วโมง',
            '3. เมื่อเกิดเหตุเพลิงไหม้หรือเหตุร้าย: กดปุ่ม SOS ทันที แจ้งหัวหน้า รปภ. และผู้จัดการอาคาร',
            '4. ห้ามเปิดเผยภาพ CCTV แก่บุคคลภายนอกโดยไม่ได้รับอนุมัติจากผู้จัดการอาคารเป็นลายลักษณ์อักษร',
          ],
        },
      ],
    };
  }

  if (role === 'FINANCE') {
    return {
      departmentTitle: 'เครื่องมือด่วน & SOP — แผนกบัญชีการเงิน (Finance)',
      actions: [
        {
          id: 'fin-meter',
          title: 'สรุปมิเตอร์น้ำ-ไฟ',
          subtitle: 'ตรวจสอบยอดจดมิเตอร์และรายการรอตรวจ OCR',
          badge: 'Meter',
          tone: 'blue',
          actionKind: 'OPEN_METER_OCR',
        },
        {
          id: 'fin-ot',
          title: 'ส่งออก OT รอบ 15–15',
          subtitle: 'ดาวน์โหลดไฟล์ CSV ชั่วโมงทำงานและ OT',
          badge: 'CSV',
          tone: 'emerald',
          actionKind: 'EXPORT_OT',
        },
        {
          id: 'fin-invoice',
          title: 'ออกใบแจ้งหนี้ / บิล',
          subtitle: 'สร้างและตรวจสอบใบแจ้งหนี้ค่าบริการ (QT/INV)',
          badge: 'Billing',
          tone: 'violet',
          actionKind: 'ISSUE_INVOICE',
        },
        {
          id: 'fin-sop',
          title: 'คู่มือ SOP บัญชี',
          subtitle: 'ขั้นตอนปิดรอบมิเตอร์ 15–15 และตรวจเอกสารวางบิล',
          badge: 'SOP',
          tone: 'amber',
          actionKind: 'OPEN_SOP',
          sopTitle: 'SOP ฝ่ายบัญชีการเงิน: การปิดรอบบิลและ OT',
          sopSteps: [
            '1. ตรวจสอบรายการมิเตอร์สถานะ PENDING_OCR ให้หัวหน้าช่างยืนยันตัวเลขจากรูปก่อนปิดรอบบิล',
            '2. ตรวจรายการแจ้งเตือน HIGH_SPIKE เพื่อยืนยันความถูกต้องก่อนออกใบแจ้งหนี้ทุกครั้ง',
            '3. ปิดยอดเวลาทำงานและ OT รอบ 15–15 หลังตรวจทาน Audit Log การแก้ไขเวลาจากผู้จัดการอาคาร',
            '4. ส่งออก CSV และเก็บสำเนาเอกสารใบแจ้งหนี้/ใบเสร็จตามรอบบัญชีประจำเดือน',
          ],
        },
      ],
    };
  }

  if (role === 'MANAGER' || role === 'VP' || role === 'PRESIDENT') {
    return {
      departmentTitle: 'เครื่องมือด่วน & คู่มือแนะนำ — ผู้จัดการอาคาร (Manager)',
      actions: [
        {
          id: 'mgt-override',
          title: 'อนุมัติ Override & กะ 15–15',
          subtitle: 'ตรวจทานตารางกะและประวัติการแก้ไข (Audit Log)',
          badge: 'Approve',
          tone: 'rose',
          actionKind: 'OPEN_SHIFT',
        },
        {
          id: 'mgt-kpi',
          title: 'Executive KPI Dashboard',
          subtitle: 'ดูภาพรวมงานซ่อม สถานะระบบ และส่งออกสรุปรายงาน',
          badge: 'KPI',
          tone: 'blue',
          actionKind: 'OPEN_DASHBOARD',
        },
        {
          id: 'mgt-pm',
          title: 'ตรวจแผน PM ทุกแผนก',
          subtitle: 'ติดตามความคืบหน้า PM ทั้ง 5 แผนกในหน้าเดียว',
          badge: '5 Depts',
          tone: 'emerald',
          actionKind: 'OPEN_PM',
          targetDepartment: 'ผู้จัดการอาคาร (Manager)',
        },
        {
          id: 'mgt-guide',
          title: 'คู่มือแนะนำผู้จัดการ',
          subtitle: 'แนวทาง Maker-Checker, SLA และควบคุมงบซ่อมบำรุง',
          badge: 'Guide',
          tone: 'violet',
          actionKind: 'OPEN_SOP',
          sopTitle: 'คู่มือแนะนำผู้จัดการอาคาร (Management SOP)',
          sopSteps: [
            '1. หลัก Maker-Checker: ผู้สร้างคำขอเบิก/ใบสั่งซ่อมไม่สามารถอนุมัติรายการของตนเองได้',
            '2. การแก้เวลาเข้า-ออกย้อนหลัง (Override): ต้องระบุเหตุผลชัดเจนและตรวจสอบ Selfie/Audit Log ทุกครั้ง',
            '3. ตรวจอัตราปิดงาน PM ทุกแผนก (MEP / แม่บ้าน / รปภ. / บัญชี) ประจำสัปดาห์ให้ไม่ต่ำกว่า 95%',
            '4. ตรวจสอบรายการแจ้งเตือนยอดใช้น้ำ-ไฟพุ่งผิดปกติ (HIGH_SPIKE) และแจ้งทีมช่างเข้าตรวจสอบภายใน 24 ชม.',
          ],
        },
      ],
    };
  }

  // Default: ช่างอาคาร (TECH / CHIEF_ENG)
  return {
    departmentTitle:
      role === 'CHIEF_ENG'
        ? 'เครื่องมือด่วน & SOP — หัวหน้าช่างอาคาร (CHIEF_ENG · MEP)'
        : 'เครื่องมือด่วน & SOP — แผนกช่างอาคาร (MEP)',
    actions: [
      {
        id: 'eng-shift',
        title: role === 'CHIEF_ENG' ? 'จัดตารางกะ 15–15' : 'ดูตารางกะ & ลงเวลา',
        subtitle:
          role === 'CHIEF_ENG'
            ? 'สร้างตารางกะ เพิ่มช่าง และสลับรหัสกะ M/A/B/O/HD'
            : 'เช็กกะเข้างานและลงเวลาพร้อม Selfie',
        badge: '15–15',
        tone: 'blue',
        actionKind: 'OPEN_SHIFT',
      },
      {
        id: 'eng-loto',
        title: 'LOTO Safety Gate',
        subtitle: 'เช็กความปลอดภัย Lockout/Tagout และ PPE ก่อนเริ่มงาน',
        badge: 'Safety',
        tone: 'rose',
        actionKind: 'OPEN_LOTO',
      },
      {
        id: 'eng-meter',
        title: 'ถ่ายรูปมิเตอร์ OCR',
        subtitle: 'ถ่ายภาพหน้าปัดน้ำ-ไฟ อ่านตัวเลขอัตโนมัติ',
        badge: 'OCR',
        tone: 'emerald',
        actionKind: 'OPEN_METER_OCR',
      },
      {
        id: 'eng-pm',
        title: 'แผน PM ช่างอาคาร',
        subtitle: 'เปิดตาราง PM รายเดือน MDB / AHU / Fire Pump',
        badge: 'PM',
        tone: 'violet',
        actionKind: 'OPEN_PM',
        targetDepartment: 'แผนกช่างอาคาร (MEP)',
      },
      {
        id: 'eng-tool-req',
        title: 'ใบเบิกเครื่องมือ',
        subtitle: 'เบิก-คืนเครื่องมือช่างพร้อมแนบรูปหลักฐานและกำหนดคืน',
        badge: 'Tools',
        tone: 'emerald',
        actionKind: 'OPEN_TOOL_REQUISITION',
      },
      {
        id: 'eng-sop',
        title: 'คู่มือ SOP ช่างอาคาร',
        subtitle: 'ขั้นตอน LOTO, รับมือไฟดับ, ปั๊มน้ำ และตรวจมิเตอร์',
        badge: 'SOP',
        tone: 'amber',
        actionKind: 'OPEN_SOP',
        sopTitle: 'SOP แผนกช่างอาคาร (MEP): มาตรฐานความปลอดภัยและหน้างาน',
        sopSteps: [
          '1. ก่อนทำงานกับตู้ไฟฟ้า/เครื่องจักร: ตัดแหล่งจ่ายไฟ คล้องกุญแจ LOTO ติดป้ายเตือน และสวม PPE ครบชุด',
          '2. งานจดมิเตอร์น้ำ-ไฟ: ถ่ายรูปหน้าปัดให้ชัดตรงกลาง ระบบจะอ่านเลข OCR อัตโนมัติ หากอ่านไม่ชัดให้บันทึก PENDING_OCR',
          '3. การปรับเปลี่ยนตารางกะ 15–15: หัวหน้าช่างสามารถสลับกะได้โดยระบุเหตุผล (ห้ามแก้เวลาเข้า-ออกดิบโดยไม่มี Override Log)',
          '4. ปิดงาน PM รายเดือน: ติ๊กเช็กลิสต์ครบทุกข้อในตารางและบันทึกสถานะก่อนส่งมอบงาน',
        ],
      },
    ],
  };
}

// ============================================================================
// Least Privilege Governance Policy Engine (RBAC + PIN Scope)
// ============================================================================

export type GovernanceTier =
  | 'OWNER_ADMIN'
  | 'BUILDING_MANAGER'
  | 'DEPT_HEAD'
  | 'OPERATIONAL_STAFF';

export type GovernanceControlRole = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'STAFF';

export type PinActionMode =
  | 'SELF_SERVICE'
  | 'ISSUE_TEMP_PIN'
  | 'REQUEST_PIN_RESET'
  | 'NONE';

export interface GovernanceSubject {
  id?: string | null;
  name?: string | null;
  orgRole?: OrgRoleCode | string | null;
  accessRole?: UserAccessRole | null;
  controlRole?: GovernanceControlRole | null;
  department?: string | null;
}

export function resolveStandardDepartmentId(
  department?: string | null,
  fallbackOrgRole?: OrgRoleCode | null
): StandardDepartmentId | null {
  const candidate = (department || '').trim();
  if (candidate) {
    const upper = candidate.toUpperCase();
    for (const spec of STANDARD_DEPARTMENTS) {
      if (
        spec.name === candidate ||
        spec.id === upper ||
        spec.aliases.some((a) => a.toUpperCase() === upper || candidate.includes(a))
      ) {
        return spec.id;
      }
    }
  }
  if (fallbackOrgRole) {
    switch (fallbackOrgRole) {
      case 'TECH':
      case 'CHIEF_ENG':
        return 'MEP';
      case 'HOUSEKEEPING':
        return 'HK';
      case 'SECURITY':
        return 'SEC';
      case 'FINANCE':
        return 'FIN';
      case 'MANAGER':
      case 'VP':
      case 'PRESIDENT':
        return 'MGT';
      default:
        return null;
    }
  }
  return null;
}

export function isSameStandardDepartment(
  deptA?: string | null,
  deptB?: string | null,
  roleA?: OrgRoleCode | null,
  roleB?: OrgRoleCode | null
): boolean {
  const idA = resolveStandardDepartmentId(deptA, roleA);
  const idB = resolveStandardDepartmentId(deptB, roleB);
  if (idA && idB) return idA === idB;
  const normA = (deptA || '').trim().toLowerCase();
  const normB = (deptB || '').trim().toLowerCase();
  if (!normA || !normB) return false;
  return normA === normB;
}

export function resolveGovernanceTier(subject?: GovernanceSubject | null): GovernanceTier {
  if (!subject) return 'OPERATIONAL_STAFF';

  const idUpper = (subject.id || '').trim().toUpperCase();
  const nameTrim = (subject.name || '').trim();
  const rawRole = typeof subject.orgRole === 'string' ? subject.orgRole.trim() : '';
  const matchedOrg =
    matchRoleString(rawRole) ||
    matchRoleString(nameTrim);

  // 1. Explicit OWNER_ADMIN identities (PRESIDENT / SUPER_ADMIN / USR-ADMIN / PRES-01)
  if (
    idUpper === 'USR-ADMIN' ||
    idUpper === 'EMP-ADMIN' ||
    idUpper === 'PRES-01' ||
    matchedOrg === 'PRESIDENT'
  ) {
    return 'OWNER_ADMIN';
  }

  // 2. Explicit BUILDING_MANAGER (MANAGER / MGR-01) - must take precedence over generic accessRole='Admin'
  if (idUpper === 'MGR-01' || matchedOrg === 'MANAGER') {
    return 'BUILDING_MANAGER';
  }

  // 3. Explicit VP is read-only executive (never escalates to OWNER_ADMIN or user-admin)
  if (idUpper === 'VP-01' || matchedOrg === 'VP') {
    return 'OPERATIONAL_STAFF';
  }

  // 4. Explicit DEPT_HEAD (CHIEF_ENG, Dept Head, or operational department leads)
  if (
    matchedOrg === 'CHIEF_ENG' ||
    subject.accessRole === 'Dept Head' ||
    subject.controlRole === 'TENANT_ADMIN' ||
    /^(CHIEF|HK-LEAD|SEC-LEAD|FIN-LEAD)-/i.test(idUpper) ||
    /^หัวหน้า/.test(nameTrim)
  ) {
    return 'DEPT_HEAD';
  }

  // 5. Fallback for ControlCenter SUPER_ADMIN or legacy Admin without narrower orgRole
  if (subject.controlRole === 'SUPER_ADMIN' || subject.accessRole === 'Admin') {
    return 'OWNER_ADMIN';
  }

  return 'OPERATIONAL_STAFF';
}

export function getGovernanceTierLabel(tier: GovernanceTier): string {
  switch (tier) {
    case 'OWNER_ADMIN':
      return 'เจ้าของระบบ / ผู้ดูแลสูงสุด (PRESIDENT / ADMIN)';
    case 'BUILDING_MANAGER':
      return 'ผู้จัดการอาคาร (MANAGER)';
    case 'DEPT_HEAD':
      return 'หัวหน้าแผนกปฏิบัติการ (DEPT HEAD / CHIEF_ENG)';
    case 'OPERATIONAL_STAFF':
    default:
      return 'ผู้ใช้งานทั่วไป (Self-Service เท่านั้น)';
  }
}

export function isProtectedHighRoleTarget(target?: GovernanceSubject | null): boolean {
  if (!target) return false;
  if (target.controlRole === 'SUPER_ADMIN') return true;
  const tier = resolveGovernanceTier(target);
  return tier === 'OWNER_ADMIN';
}

export function canActorManageUserProfile(
  actor: GovernanceSubject,
  target: GovernanceSubject
): boolean {
  const actorTier = resolveGovernanceTier(actor);
  if (actorTier === 'OWNER_ADMIN') return true;

  if (actorTier === 'BUILDING_MANAGER') {
    return !isProtectedHighRoleTarget(target);
  }

  if (actorTier === 'DEPT_HEAD') {
    if (isProtectedHighRoleTarget(target)) return false;
    const targetTier = resolveGovernanceTier(target);
    if (targetTier === 'BUILDING_MANAGER') return false;
    const actorOrg = matchRoleString(actor.orgRole || actor.name);
    const targetOrg = matchRoleString(target.orgRole || target.name);
    return isSameStandardDepartment(actor.department, target.department, actorOrg, targetOrg);
  }

  return false;
}

export function canActorChangeTargetRole(
  actor: GovernanceSubject,
  target: GovernanceSubject,
  nextRole?: GovernanceControlRole | OrgRoleCode | UserAccessRole | null
): boolean {
  const actorTier = resolveGovernanceTier(actor);

  // DEPT_HEAD & OPERATIONAL_STAFF are strictly forbidden from changing any role (own or others)
  if (actorTier === 'DEPT_HEAD' || actorTier === 'OPERATIONAL_STAFF') {
    return false;
  }

  if (actorTier === 'OWNER_ADMIN') {
    return true;
  }

  // BUILDING_MANAGER: can manage operational staff & dept heads, NEVER PRESIDENT / SUPER_ADMIN, never self-escalate
  if (actorTier === 'BUILDING_MANAGER') {
    if (isProtectedHighRoleTarget(target)) return false;
    if (actor.id && target.id && actor.id === target.id) return false;
    if (nextRole) {
      const upper = String(nextRole).trim().toUpperCase();
      if (upper === 'SUPER_ADMIN' || upper === 'PRESIDENT' || upper === 'ADMIN') {
        return false;
      }
    }
    return true;
  }

  return false;
}

export function getAssignableControlRoles(actorTier: GovernanceTier): GovernanceControlRole[] {
  if (actorTier === 'OWNER_ADMIN') {
    return ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF'];
  }
  if (actorTier === 'BUILDING_MANAGER') {
    return ['TENANT_ADMIN', 'STAFF'];
  }
  return [];
}

export function getActorPinActionMode(
  actor: GovernanceSubject,
  target: GovernanceSubject
): PinActionMode {
  if (actor.id && target.id && actor.id === target.id) {
    return 'SELF_SERVICE';
  }
  const actorTier = resolveGovernanceTier(actor);
  if (actorTier === 'OWNER_ADMIN') {
    return 'ISSUE_TEMP_PIN';
  }
  if (actorTier === 'BUILDING_MANAGER') {
    return isProtectedHighRoleTarget(target) ? 'NONE' : 'ISSUE_TEMP_PIN';
  }
  if (actorTier === 'DEPT_HEAD') {
    return canActorManageUserProfile(actor, target) ? 'REQUEST_PIN_RESET' : 'NONE';
  }
  return 'NONE';
}

export function canApprovePinResetRequests(actorTier: GovernanceTier): boolean {
  return actorTier === 'OWNER_ADMIN';
}

// ============================================================================
// Repair Job Claim RBAC (Strictly 3 Engineering Groups Only)
// ============================================================================

export interface ClaimRepairJobUser {
  id?: string | null;
  name?: string | null;
  role?: string | null;
  orgRole?: OrgRoleCode | string | null;
  roles?: string[] | null;
  accessRole?: UserAccessRole | string | null;
  controlRole?: GovernanceControlRole | string | null;
  department?: string | null;
}

const DEPUTY_CHIEF_ENG_EXACT = new Set([
  'DEPUTY_CHIEF_ENG',
  'ASSISTANT_CHIEF_ENG',
  'SUB_CHIEF_ENG',
  'LEAD_TECH',
  'DEPUTY_ENG',
  'ASST_CHIEF_ENG',
]);

const NON_ENGINEERING_EXACT = new Set([
  'HOUSEKEEPING',
  'HK',
  'SECURITY',
  'SEC',
  'FINANCE',
  'FIN',
  'MANAGER',
  'MGT',
  'VP',
  'PRESIDENT',
  'ADMIN',
  'SUPER_ADMIN',
]);

const TECH_ROLE_EXACT = new Set([
  'TECH',
  'TECHNICIAN',
  'ช่าง',
  'ช่างเทคนิค',
  'ช่างอาคาร',
  'ช่างปฏิบัติการ',
  'ช่างเทคนิค (TECH)',
]);

const CHIEF_ENG_EXACT = new Set([
  'CHIEF_ENG',
  'CHIEF_ENGINEER',
  'หัวหน้าช่าง',
  'หัวหน้าช่างอาคาร',
  'หัวหน้าแผนกช่าง',
  'หัวหน้าฝ่ายช่าง',
  'หัวหน้างานช่าง',
  'หัวหน้าช่างวิศวกรรม',
  'หัวหน้าช่าง / วิศวกร',
]);

const GENERIC_STAFF_EXACT = new Set([
  'STAFF',
  'พนักงาน',
  'พนักงานปฏิบัติการ',
  'สตาฟ',
  'สตาฟช่าง',
]);

function isEngineeringDepartment(department?: string | null): boolean {
  const raw = (department || '').trim();
  if (!raw) return false;
  if (resolveStandardDepartmentId(raw) === 'MEP') return true;
  return /\b(ENG|MEP|MAINTENANCE|ENGINEERING)\b|แผนกช่าง|ฝ่ายช่าง|ช่างอาคาร|ซ่อมบำรุง|วิศวกรรมอาคาร/i.test(raw);
}

function isExplicitNonEngineeringRoleText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (NON_ENGINEERING_EXACT.has(upper)) return true;
  return /แม่บ้าน|HOUSEKEEP|รปภ|รักษาความปลอดภัย|SECURITY|บัญชี|การเงิน|FINANCE|ผู้จัดการ|BUILDING[\s_-]?MANAGER|รองประธาน|\bVP\b|ประธาน|ผู้ดูแลระบบ|SUPER[\s_-]?ADMIN/i.test(
    trimmed
  );
}

function isChiefEngRoleText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (CHIEF_ENG_EXACT.has(trimmed) || CHIEF_ENG_EXACT.has(upper)) return true;
  return /หัวหน้าช่าง|หัวหน้าแผนกช่าง|หัวหน้าฝ่ายช่าง|หัวหน้างานช่าง|CHIEF[\s_-]?ENG/i.test(trimmed);
}

function isDeputyChiefEngRoleText(raw: string, inEngDept: boolean): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (DEPUTY_CHIEF_ENG_EXACT.has(upper)) return true;
  if (
    /รองหัวหน้าช่าง|ผู้ช่วยหัวหน้าช่าง|รองหัวหน้าแผนกช่าง|รองหัวหน้าฝ่ายช่าง|หัวหน้าชุดช่าง|DEPUTY[\s_-]?CHIEF[\s_-]?ENG|ASSISTANT[\s_-]?CHIEF[\s_-]?ENG|SUB[\s_-]?CHIEF[\s_-]?ENG|LEAD[\s_-]?TECH/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (inEngDept && /รองหัวหน้า|ผู้ช่วยหัวหน้า|DEPUTY|ASSISTANT|SUB[\s_-]?CHIEF|LEAD/i.test(trimmed)) {
    return true;
  }
  return false;
}

function isTechRoleText(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const upper = trimmed.toUpperCase();
  if (TECH_ROLE_EXACT.has(trimmed) || TECH_ROLE_EXACT.has(upper)) return true;
  return /ช่าง|TECHNICIAN|\bTECH\b/i.test(trimmed);
}

/**
 * Strictly restricts repair job claiming to ONLY 3 engineering groups:
 * 1) Engineering staff: role TECH or STAFF belonging to ENG / MEP department
 * 2) Chief Engineer: CHIEF_ENG
 * 3) Deputy Chief Engineer: DEPUTY_CHIEF_ENG, ASSISTANT_CHIEF_ENG, SUB_CHIEF_ENG, LEAD_TECH,
 *    or deputy/assistant head titles in ENG / MEP department.
 *
 * All other departments/roles (HOUSEKEEPING, SECURITY, FINANCE, MANAGER, VP, PRESIDENT, etc.)
 * strictly return false.
 */
export function canClaimRepairJob(user?: ClaimRepairJobUser | null): boolean {
  if (!user || typeof user !== 'object') return false;

  const deptId = resolveStandardDepartmentId(user.department);
  const inEngDept = isEngineeringDepartment(user.department);
  const inNonEngDept = deptId !== null && deptId !== 'MEP';

  const explicitRoleStrings = [
    user.orgRole,
    user.role,
    ...(Array.isArray(user.roles) ? user.roles : []),
  ]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean);

  // If any explicit role is a blocked non-engineering role (HK, SEC, FIN, MANAGER, VP, PRESIDENT, ADMIN), deny immediately
  if (explicitRoleStrings.some((r) => isExplicitNonEngineeringRoleText(r))) {
    return false;
  }

  // Group 3: Deputy Chief Engineer (check before generic Chief/Tech)
  if (explicitRoleStrings.some((r) => isDeputyChiefEngRoleText(r, inEngDept))) {
    return !inNonEngDept;
  }

  // Group 2: Chief Engineer (CHIEF_ENG)
  if (explicitRoleStrings.some((r) => isChiefEngRoleText(r))) {
    return !inNonEngDept;
  }

  // Group 1a: Technician (TECH) — must not belong to a non-engineering department
  if (explicitRoleStrings.some((r) => isTechRoleText(r))) {
    return !inNonEngDept;
  }

  // Group 1b: Generic STAFF explicitly belonging to Engineering (ENG / MEP)
  const hasGenericStaffRole =
    explicitRoleStrings.some((r) => GENERIC_STAFF_EXACT.has(r) || GENERIC_STAFF_EXACT.has(r.toUpperCase())) ||
    (explicitRoleStrings.length === 0 &&
      (user.accessRole === 'Staff' ||
        String(user.controlRole || '').toUpperCase() === 'STAFF'));

  if (hasGenericStaffRole) {
    return inEngDept;
  }

  // Dept Head with no explicit orgRole string: allow ONLY when belonging to ENG / MEP
  if (explicitRoleStrings.length === 0 && user.accessRole === 'Dept Head') {
    return inEngDept;
  }

  // Admin / Owner / Manager without engineering role are denied
  if (
    user.accessRole === 'Admin' ||
    String(user.controlRole || '').toUpperCase() === 'SUPER_ADMIN'
  ) {
    return false;
  }

  // Fallback on user.name only when no explicit role strings exist and department is not non-engineering
  const nameTrim = (user.name || '').trim();
  if (explicitRoleStrings.length === 0 && nameTrim && !isExplicitNonEngineeringRoleText(nameTrim)) {
    if (isDeputyChiefEngRoleText(nameTrim, inEngDept) || isChiefEngRoleText(nameTrim)) {
      return !inNonEngDept;
    }
    if (isTechRoleText(nameTrim)) {
      return !inNonEngDept;
    }
  }

  return false;
}

