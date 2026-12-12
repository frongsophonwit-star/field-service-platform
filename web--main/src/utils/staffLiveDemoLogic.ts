import { generateNextWorkOrderNo } from './documentNumberEngine';
import {
  AddonSyncApplyStatus,
  AddonSyncPayload,
  AppliedAddonEventRecord,
} from '../types/addonBridge';
import {
  formatAddonResultForWorkOrderLog,
  validateAddonSyncPayload,
} from './addonBridge';

export const STAFF_DEMO_PIN = '1234';
export const STAFF_DEMO_STORAGE_KEY = 'galaxy_staff_live_demo_v1';
export const DEFAULT_STAFF_TENANT_ID = 'tenant-galaxy-demo';

export type StaffWorkOrderStatus = 'รอดำเนินการ' | 'กำลังดำเนินการ' | 'ดำเนินการเสร็จสิ้น';
export type StaffWorkSystem = 'ระบบแอร์' | 'ระบบไฟฟ้า' | 'ซ่อมบำรุงอาคาร';
export type StaffWorkPriority = 'ด่วนมาก' | 'ปกติ' | 'ตามแผน';
export type StaffShiftCode = 'MORNING' | 'AFTERNOON' | 'NIGHT';

export interface WorkOrderLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note: string;
}

export interface WorkOrderClosingReport {
  reportNo: string;
  signedByTechnician: string;
  signedByCustomer: string;
  signatureCode: string;
  closingSummary: string;
  closedAt: string;
  attachedEventIds: string[];
}

export interface StaffWorkOrder {
  id: string;
  title: string;
  location: string;
  system: StaffWorkSystem;
  priority: StaffWorkPriority;
  status: StaffWorkOrderStatus;
  assigneeId: string;
  assigneeName: string;
  reportedBy: string;
  createdAt: string;
  updatedAt: string;
  logs: WorkOrderLogEntry[];
  addonResults?: AddonSyncPayload[];
  recommendedPartsChecklist?: string[];
  closingReport?: WorkOrderClosingReport;
}

export interface StaffPmTask {
  id: string;
  system: StaffWorkSystem;
  area: string;
  task: string;
  checked: boolean;
  checkedBy?: string;
  checkedAt?: string;
}

export interface StaffMember {
  id: string;
  code: string;
  name: string;
  role: string;
  phone: string;
  shiftCode: StaffShiftCode;
  shiftLabel: string;
  shiftStart: string;
  shiftEnd: string;
  standardHours: number;
}

export interface StaffAttendanceLog {
  id: string;
  staffId: string;
  staffName: string;
  role: string;
  dateLabel: string;
  shiftLabel: string;
  checkInTime: string;
  checkOutTime: string | null;
  regularHours: number;
  otHours: number;
  status: 'ON_DUTY' | 'COMPLETED';
  note?: string;
}

export interface StaffSparePart {
  code: string;
  name: string;
  category: StaffWorkSystem;
  stock: number;
  minStock: number;
  unit: string;
  unitPriceThb: number;
  locationShelf: string;
}

export interface SparePartTransaction {
  id: string;
  timestamp: string;
  partCode: string;
  partName: string;
  type: 'ISSUE' | 'RECEIVE';
  quantity: number;
  remainingAfter: number;
  actorName: string;
  workOrderId?: string;
  note: string;
}

export interface StaffLiveDemoState {
  tenantId: string;
  workOrders: StaffWorkOrder[];
  pmTasks: StaffPmTask[];
  staffMembers: StaffMember[];
  attendanceLogs: StaffAttendanceLog[];
  spareParts: StaffSparePart[];
  partTransactions: SparePartTransaction[];
  lineAlerts: string[];
  appliedAddonEvents: Record<string, AppliedAddonEventRecord>;
  lastResetAt: string;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export function verifyDemoPin(pin: string): boolean {
  return pin.trim() === STAFF_DEMO_PIN;
}

export function formatCurrentTimeHHMM(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatShortTimestamp(date: Date = new Date()): string {
  return `วันนี้ ${formatCurrentTimeHHMM(date)}`;
}

function parseMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * Calculates net working hours (deducting 1h meal break for shifts >= 6h gross)
 * and splits into regular hours vs OT hours. Supports overnight shifts (e.g., 22:00 -> 09:00).
 */
export function calculateWorkHoursAndOt(
  checkInHHMM: string,
  checkOutHHMM: string,
  standardHours = 8
): { grossHours: number; netHours: number; regularHours: number; otHours: number } {
  const startMin = parseMinutes(checkInHHMM);
  const endMin = parseMinutes(checkOutHHMM);
  if (startMin === null || endMin === null) {
    return { grossHours: 0, netHours: 0, regularHours: 0, otHours: 0 };
  }

  let diffMin = endMin - startMin;
  if (diffMin <= 0) {
    diffMin += 24 * 60;
  }

  const grossHours = +(diffMin / 60).toFixed(2);
  const netHours = +(grossHours >= 6 ? grossHours - 1 : grossHours).toFixed(2);
  const regularHours = +Math.min(netHours, standardHours).toFixed(2);
  const otHours = +Math.max(0, netHours - standardHours).toFixed(2);

  return { grossHours, netHours, regularHours, otHours };
}

export function createInitialStaffDemoState(): StaffLiveDemoState {
  const staffMembers: StaffMember[] = [
    {
      id: 'emp-01',
      code: 'STF-001',
      name: 'ช่างสมชาย ใจดี',
      role: 'หัวหน้าช่างอาคาร',
      phone: '081-445-1021',
      shiftCode: 'MORNING',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      shiftStart: '08:00',
      shiftEnd: '17:00',
      standardHours: 8,
    },
    {
      id: 'emp-02',
      code: 'STF-002',
      name: 'ช่างณัฐพล แสงทอง',
      role: 'ช่างระบบปรับอากาศ (HVAC)',
      phone: '089-231-5504',
      shiftCode: 'MORNING',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      shiftStart: '08:00',
      shiftEnd: '17:00',
      standardHours: 8,
    },
    {
      id: 'emp-03',
      code: 'STF-003',
      name: 'ช่างกิตติ พงษ์พัฒน์',
      role: 'ช่างไฟฟ้ากำลัง & ตู้ MDB',
      phone: '086-774-9012',
      shiftCode: 'AFTERNOON',
      shiftLabel: 'กะบ่าย (13:00–22:00)',
      shiftStart: '13:00',
      shiftEnd: '22:00',
      standardHours: 8,
    },
    {
      id: 'emp-04',
      code: 'STF-004',
      name: 'ช่างวิชัย ศรีสุข',
      role: 'ช่างซ่อมบำรุงอาคาร & ประปา',
      phone: '082-510-3389',
      shiftCode: 'NIGHT',
      shiftLabel: 'กะดึก (22:00–07:00)',
      shiftStart: '22:00',
      shiftEnd: '07:00',
      standardHours: 8,
    },
  ];

  const workOrders: StaffWorkOrder[] = [
    {
      id: 'WO-2569-106',
      title: 'โคมไฟฉุกเฉิน Emergency Light แบตเตอรี่เสื่อมไม่สำรองไฟ',
      location: 'อาคาร A · ชั้น 8 โถงทางเดิน',
      system: 'ระบบไฟฟ้า',
      priority: 'ด่วนมาก',
      status: 'รอดำเนินการ',
      assigneeId: 'emp-03',
      assigneeName: 'ช่างกิตติ พงษ์พัฒน์',
      reportedBy: 'ฝ่ายนิติบุคคลอาคาร',
      createdAt: 'วันนี้ 09:20',
      updatedAt: 'วันนี้ 09:20',
      logs: [
        {
          id: 'log-106-1',
          timestamp: 'วันนี้ 09:20',
          actor: 'ฝ่ายนิติบุคคลอาคาร',
          action: 'เปิดใบงานซ่อม',
          note: 'ตรวจรอบเช้าพบไฟสถานะสีแดงกะพริบที่โคมทางหนีไฟฝั่งทิศเหนือ 2 จุด',
        },
      ],
    },
    {
      id: 'WO-2569-105',
      title: 'น้ำหยดจากถาดน้ำทิ้งคอยล์เย็นแอร์ห้องประชุมใหญ่',
      location: 'อาคารสำนักงาน · ชั้น 3 ห้องประชุม B',
      system: 'ระบบแอร์',
      priority: 'ด่วนมาก',
      status: 'รอดำเนินการ',
      assigneeId: 'emp-02',
      assigneeName: 'ช่างณัฐพล แสงทอง',
      reportedBy: 'คุณอรุณี (ฝ่ายบุคคล)',
      createdAt: 'วันนี้ 08:50',
      updatedAt: 'วันนี้ 08:55',
      logs: [
        {
          id: 'log-105-1',
          timestamp: 'วันนี้ 08:50',
          actor: 'คุณอรุณี (ฝ่ายบุคคล)',
          action: 'เปิดใบงานซ่อม',
          note: 'มีน้ำหยดลงฝ้าทีบาร์ช่วงเปิดแอร์ 23°C ตั้งแต่เช้า มีประชุมเวลา 13:30 น.',
        },
        {
          id: 'log-105-2',
          timestamp: 'วันนี้ 08:55',
          actor: 'ช่างสมชาย ใจดี',
          action: 'จ่ายงานให้ช่าง',
          note: 'มอบหมายช่างณัฐพลเตรียมปั๊มล้างท่อน้ำทิ้งและเช็กฉนวนหุ้มท่อทองแดง',
        },
      ],
    },
    {
      id: 'WO-2569-104',
      title: 'แอร์ Split Type 36,000 BTU ไม่เย็น คอมเพรสเซอร์ตัดบ่อย',
      location: 'อาคาร A · ชั้น 5 ห้อง 504',
      system: 'ระบบแอร์',
      priority: 'ด่วนมาก',
      status: 'กำลังดำเนินการ',
      assigneeId: 'emp-02',
      assigneeName: 'ช่างณัฐพล แสงทอง',
      reportedBy: 'ผู้เช่าห้อง 504',
      createdAt: 'วันนี้ 08:10',
      updatedAt: 'วันนี้ 09:05',
      logs: [
        {
          id: 'log-104-1',
          timestamp: 'วันนี้ 08:10',
          actor: 'ผู้เช่าห้อง 504',
          action: 'เปิดใบงานซ่อม',
          note: 'เปิดแอร์แล้วมีแต่ลม อุณหภูมิห้องไม่ลดลงจาก 30°C',
        },
        {
          id: 'log-104-2',
          timestamp: 'วันนี้ 08:30',
          actor: 'ช่างณัฐพล แสงทอง',
          action: 'รับงานเข้าตรวจสอบ',
          note: 'วัดค่า Capacitor คอยล์ร้อนได้ 14uF (ต่ำกว่าสเปก 35uF) และวัดแรงดันน้ำยา R32',
        },
        {
          id: 'log-104-3',
          timestamp: 'วันนี้ 09:05',
          actor: 'ช่างณัฐพล แสงทอง',
          action: 'อัปเดตหน้างาน',
          note: 'เบิก Capacitor 35uF (SP-AC-008) 1 ตัว เปลี่ยนแล้วกำลังรันทดสอบแรงดัน 20 นาที',
        },
      ],
    },
    {
      id: 'WO-2569-103',
      title: 'ประตูหนีไฟชั้นจอดรถ B1 โช้คอัพน้ำมันรั่วปิดไม่สนิท',
      location: 'ลานจอดรถชั้น B1 · โถงลิฟต์ฝั่งตะวันตก',
      system: 'ซ่อมบำรุงอาคาร',
      priority: 'ปกติ',
      status: 'กำลังดำเนินการ',
      assigneeId: 'emp-04',
      assigneeName: 'ช่างวิชัย ศรีสุข',
      reportedBy: 'รปภ. ประจำกะเช้า',
      createdAt: 'เมื่อวาน 16:40',
      updatedAt: 'วันนี้ 08:45',
      logs: [
        {
          id: 'log-103-1',
          timestamp: 'เมื่อวาน 16:40',
          actor: 'รปภ. ประจำกะเช้า',
          action: 'เปิดใบงานซ่อม',
          note: 'ประตูหนีไฟปิดกระแทกแรงและมีคราบน้ำมันหยดด้านบนวงกบ',
        },
        {
          id: 'log-103-2',
          timestamp: 'วันนี้ 08:45',
          actor: 'ช่างวิชัย ศรีสุข',
          action: 'กำลังดำเนินการแก้ไข',
          note: 'ถอดโช้คอัพตัวเก่าออกแล้ว กำลังติดตั้งโช้คอัพประตูชุดใหม่และตั้งสปีดหน่วง',
        },
      ],
    },
    {
      id: 'WO-2569-102',
      title: 'เบรกเกอร์ย่อยโซนปลั๊กเคาน์เตอร์ต้อนรับทริปซ้ำ',
      location: 'ชั้น 1 · โถงล็อบบี้ประชาสัมพันธ์',
      system: 'ระบบไฟฟ้า',
      priority: 'ด่วนมาก',
      status: 'ดำเนินการเสร็จสิ้น',
      assigneeId: 'emp-03',
      assigneeName: 'ช่างกิตติ พงษ์พัฒน์',
      reportedBy: 'พนักงานต้อนรับ',
      createdAt: 'เมื่อวาน 14:15',
      updatedAt: 'เมื่อวาน 15:40',
      logs: [
        {
          id: 'log-102-1',
          timestamp: 'เมื่อวาน 14:15',
          actor: 'พนักงานต้อนรับ',
          action: 'เปิดใบงานซ่อม',
          note: 'ไฟปลั๊กเคาน์เตอร์ดับขณะเสียบเครื่องต้มน้ำร้อนและเครื่องพิมพ์พร้อมกัน',
        },
        {
          id: 'log-102-2',
          timestamp: 'เมื่อวาน 14:35',
          actor: 'ช่างกิตติ พงษ์พัฒน์',
          action: 'ตรวจวัดโหลดและฉนวน',
          note: 'พบปลั๊กพ่วงเดิมฉนวนเสื่อมและเบรกเกอร์ RCBO 32A หน้าสัมผัสหลวม',
        },
        {
          id: 'log-102-3',
          timestamp: 'เมื่อวาน 15:40',
          actor: 'ช่างกิตติ พงษ์พัฒน์',
          action: 'ปิดงานเสร็จสิ้น',
          note: 'เปลี่ยนเบรกเกอร์ RCBO 32A ใหม่ ทดสอบปุ่ม Test ทริปปกติ และแยกวงจรกาต้มน้ำเรียบร้อย',
        },
      ],
    },
    {
      id: 'WO-2569-101',
      title: 'เปลี่ยน Mechanical Seal & Pressure Switch ชุด Booster Pump #2',
      location: 'ห้องเครื่องปั๊มน้ำ · ชั้นใต้ดิน B2',
      system: 'ซ่อมบำรุงอาคาร',
      priority: 'ตามแผน',
      status: 'ดำเนินการเสร็จสิ้น',
      assigneeId: 'emp-01',
      assigneeName: 'ช่างสมชาย ใจดี',
      reportedBy: 'แผน PM ประจำเดือน',
      createdAt: '2 วันที่แล้ว 09:00',
      updatedAt: '2 วันที่แล้ว 13:20',
      logs: [
        {
          id: 'log-101-1',
          timestamp: '2 วันที่แล้ว 09:00',
          actor: 'ช่างสมชาย ใจดี',
          action: 'เปิดใบงานตามแผน PM',
          note: 'พบน้ำซึมเล็กน้อยที่แกนเพลาปั๊มน้ำตัวที่ 2 ระหว่างตรวจเช็กรอบสัปดาห์',
        },
        {
          id: 'log-101-2',
          timestamp: '2 วันที่แล้ว 11:15',
          actor: 'ช่างสมชาย ใจดี',
          action: 'เปลี่ยนอะไหล่',
          note: 'เปลี่ยนซีลปั๊มน้ำ (SP-PL-019) และตั้งค่า Pressure Switch 2.5–4.5 Bar',
        },
        {
          id: 'log-101-3',
          timestamp: '2 วันที่แล้ว 13:20',
          actor: 'ช่างสมชาย ใจดี',
          action: 'ปิดงานเสร็จสิ้น',
          note: 'ทดสอบสลับการทำงานปั๊ม 1/2 แรงดันนิ่ง ไม่พบการรั่วซึม',
        },
      ],
    },
  ];

  const pmTasks: StaffPmTask[] = [
    {
      id: 'pm-01',
      system: 'ระบบไฟฟ้า',
      area: 'ห้องตู้ไฟ MDB ชั้น B1',
      task: 'ตรวจวัดกระแสเฟส R-S-T และสแกนอุณหภูมิบัสบาร์ด้วยกล้องอินฟราเรด',
      checked: true,
      checkedBy: 'ช่างกิตติ พงษ์พัฒน์',
      checkedAt: 'เมื่อวาน 10:30',
    },
    {
      id: 'pm-02',
      system: 'ซ่อมบำรุงอาคาร',
      area: 'ห้องเครื่องปั๊มน้ำ B2',
      task: 'ทดสอบสลับการทำงาน Booster Pump 1/2 และเติมลมถัง Pressure Tank',
      checked: true,
      checkedBy: 'ช่างสมชาย ใจดี',
      checkedAt: '2 วันที่แล้ว 13:25',
    },
    {
      id: 'pm-03',
      system: 'ระบบแอร์',
      area: 'โถงล็อบบี้ & ห้องประชุมชั้น 3',
      task: 'ล้างฟิลเตอร์คอยล์เย็น ตรวจเช็กถาดน้ำทิ้ง และวัดกระแสคอมเพรสเซอร์',
      checked: false,
    },
    {
      id: 'pm-04',
      system: 'ระบบไฟฟ้า',
      area: 'บันไดหนีไฟทุกชั้น (ชั้น 1–12)',
      task: 'กดทดสอบโคมไฟฉุกเฉิน Emergency Light และตรวจอายุแบตเตอรี่สำรอง',
      checked: false,
    },
  ];

  const attendanceLogs: StaffAttendanceLog[] = [
    {
      id: 'att-01',
      staffId: 'emp-01',
      staffName: 'ช่างสมชาย ใจดี',
      role: 'หัวหน้าช่างอาคาร',
      dateLabel: 'วันนี้',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      checkInTime: '07:52',
      checkOutTime: null,
      regularHours: 0,
      otHours: 0,
      status: 'ON_DUTY',
      note: 'ประจำการคุมงานหน้างานและตรวจเช็กห้องเครื่องเช้า',
    },
    {
      id: 'att-02',
      staffId: 'emp-02',
      staffName: 'ช่างณัฐพล แสงทอง',
      role: 'ช่างระบบปรับอากาศ (HVAC)',
      dateLabel: 'วันนี้',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      checkInTime: '08:00',
      checkOutTime: null,
      regularHours: 0,
      otHours: 0,
      status: 'ON_DUTY',
      note: 'เข้าซ่อมแอร์ห้อง 504 และเตรียมล้างท่อน้ำทิ้งห้องประชุม B',
    },
    {
      id: 'att-03',
      staffId: 'emp-03',
      staffName: 'ช่างกิตติ พงษ์พัฒน์',
      role: 'ช่างไฟฟ้ากำลัง & ตู้ MDB',
      dateLabel: 'เมื่อวาน',
      shiftLabel: 'กะบ่าย (13:00–22:00)',
      checkInTime: '12:55',
      checkOutTime: '23:55',
      regularHours: 8,
      otHours: 2,
      status: 'COMPLETED',
      note: 'อยู่ทำ OT ตรวจสอบโหลดตู้ไฟย่อยชั้น 1 และปิดงาน WO-2569-102',
    },
    {
      id: 'att-04',
      staffId: 'emp-04',
      staffName: 'ช่างวิชัย ศรีสุข',
      role: 'ช่างซ่อมบำรุงอาคาร & ประปา',
      dateLabel: 'เมื่อวาน',
      shiftLabel: 'กะดึก (22:00–07:00)',
      checkInTime: '22:00',
      checkOutTime: '08:30',
      regularHours: 8,
      otHours: 1.5,
      status: 'COMPLETED',
      note: 'อยู่ต่อช่วงเช้าส่งมอบงานโช้คอัพประตูหนีไฟชั้น B1',
    },
    {
      id: 'att-05',
      staffId: 'emp-01',
      staffName: 'ช่างสมชาย ใจดี',
      role: 'หัวหน้าช่างอาคาร',
      dateLabel: 'เมื่อวาน',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      checkInTime: '08:00',
      checkOutTime: '18:30',
      regularHours: 8,
      otHours: 1.5,
      status: 'COMPLETED',
      note: 'อยู่คุมตรวจรับงานผู้รับเหมาล้างบ่อพักน้ำหลังเลิกงาน',
    },
    {
      id: 'att-06',
      staffId: 'emp-02',
      staffName: 'ช่างณัฐพล แสงทอง',
      role: 'ช่างระบบปรับอากาศ (HVAC)',
      dateLabel: 'เมื่อวาน',
      shiftLabel: 'กะเช้า (08:00–17:00)',
      checkInTime: '08:00',
      checkOutTime: '17:00',
      regularHours: 8,
      otHours: 0,
      status: 'COMPLETED',
      note: 'ล้างคอยล์แอร์โซนสำนักงานชั้น 4 ครบตามแผน',
    },
  ];

  const spareParts: StaffSparePart[] = [
    {
      code: 'SP-EL-205',
      name: 'แบตเตอรี่แห้ง Emergency Light 12V 7Ah',
      category: 'ระบบไฟฟ้า',
      stock: 2,
      minStock: 5,
      unit: 'ลูก',
      unitPriceThb: 490,
      locationShelf: 'ชั้น A2 · ตู้ไฟฟ้า',
    },
    {
      code: 'SP-AC-008',
      name: 'Capacitor คอยล์ร้อนแอร์ 35uF 450V',
      category: 'ระบบแอร์',
      stock: 3,
      minStock: 4,
      unit: 'ตัว',
      unitPriceThb: 220,
      locationShelf: 'ชั้น B1 · โซนแอร์',
    },
    {
      code: 'SP-PL-019',
      name: 'Mechanical Seal ปั๊มน้ำ Booster 22mm',
      category: 'ซ่อมบำรุงอาคาร',
      stock: 1,
      minStock: 3,
      unit: 'ชุด',
      unitPriceThb: 850,
      locationShelf: 'ชั้น C3 · โซนประปา',
    },
    {
      code: 'SP-EL-101',
      name: 'หลอด LED T8 18W Daylight (แพ็กกล่อง)',
      category: 'ระบบไฟฟ้า',
      stock: 28,
      minStock: 10,
      unit: 'หลอด',
      unitPriceThb: 115,
      locationShelf: 'ชั้น A1 · ตู้ไฟฟ้า',
    },
    {
      code: 'SP-AC-014',
      name: 'สารทำความเย็นน้ำยาแอร์ R32 (ถัง 7 กก.)',
      category: 'ระบบแอร์',
      stock: 5,
      minStock: 2,
      unit: 'ถัง',
      unitPriceThb: 1650,
      locationShelf: 'ชั้น B3 · ห้องเก็บสาร',
    },
    {
      code: 'SP-EL-310',
      name: 'เบรกเกอร์กันดูด Schneider RCBO 32A',
      category: 'ระบบไฟฟ้า',
      stock: 7,
      minStock: 4,
      unit: 'ตัว',
      unitPriceThb: 790,
      locationShelf: 'ชั้น A2 · ตู้ไฟฟ้า',
    },
  ];

  const partTransactions: SparePartTransaction[] = [
    {
      id: 'trx-01',
      timestamp: 'วันนี้ 09:05',
      partCode: 'SP-AC-008',
      partName: 'Capacitor คอยล์ร้อนแอร์ 35uF 450V',
      type: 'ISSUE',
      quantity: 1,
      remainingAfter: 3,
      actorName: 'ช่างณัฐพล แสงทอง',
      workOrderId: 'WO-2569-104',
      note: 'เบิกเปลี่ยนคอยล์ร้อนห้อง 504 (สต็อกต่ำกว่าเกณฑ์ขั้นต่ำ 4 ตัว)',
    },
    {
      id: 'trx-02',
      timestamp: 'เมื่อวาน 15:10',
      partCode: 'SP-EL-310',
      partName: 'เบรกเกอร์กันดูด Schneider RCBO 32A',
      type: 'ISSUE',
      quantity: 1,
      remainingAfter: 7,
      actorName: 'ช่างกิตติ พงษ์พัฒน์',
      workOrderId: 'WO-2569-102',
      note: 'เปลี่ยนเบรกเกอร์ย่อยโซนล็อบบี้ชั้น 1',
    },
    {
      id: 'trx-03',
      timestamp: 'เมื่อวาน 11:00',
      partCode: 'SP-EL-101',
      partName: 'หลอด LED T8 18W Daylight (แพ็กกล่อง)',
      type: 'RECEIVE',
      quantity: 20,
      remainingAfter: 28,
      actorName: 'ช่างสมชาย ใจดี',
      note: 'รับเข้าสต็อกประจำเดือนตามใบสั่งซื้อ PO-2569-031',
    },
    {
      id: 'trx-04',
      timestamp: '2 วันที่แล้ว 11:10',
      partCode: 'SP-PL-019',
      partName: 'Mechanical Seal ปั๊มน้ำ Booster 22mm',
      type: 'ISSUE',
      quantity: 1,
      remainingAfter: 1,
      actorName: 'ช่างสมชาย ใจดี',
      workOrderId: 'WO-2569-101',
      note: 'เบิกซ่อม Booster Pump #2 ห้องเครื่อง B2',
    },
  ];

  const lineAlerts: string[] = [
    '[LINE OA · เตือนสต็อกต่ำ] แบตเตอรี่แห้ง Emergency Light 12V เหลือ 2 ลูก (ขั้นต่ำ 5 ลูก) และซีลปั๊มน้ำเหลือ 1 ชุด',
    '[LINE OA · ใบงานใหม่] WO-2569-106 · โคมไฟฉุกเฉินชั้น 8 แบตเสื่อม (ด่วนมาก) มอบหมายช่างกิตติ',
    '[LINE OA · อัปเดตงาน] WO-2569-104 · ช่างณัฐพลเบิก Capacitor 35uF และกำลังทดสอบเดินเครื่อง',
  ];

  return {
    tenantId: DEFAULT_STAFF_TENANT_ID,
    workOrders,
    pmTasks,
    staffMembers,
    attendanceLogs,
    spareParts,
    partTransactions,
    lineAlerts,
    appliedAddonEvents: {},
    lastResetAt: formatShortTimestamp(),
  };
}

export function loadStaffDemoState(storage?: StorageLike | null): StaffLiveDemoState {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;

  if (!store) return createInitialStaffDemoState();

  try {
    const raw = store.getItem(STAFF_DEMO_STORAGE_KEY);
    if (!raw) {
      const seeded = createInitialStaffDemoState();
      store.setItem(STAFF_DEMO_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw) as Partial<StaffLiveDemoState>;
    if (
      !parsed ||
      !Array.isArray(parsed.workOrders) ||
      parsed.workOrders.length === 0 ||
      !Array.isArray(parsed.staffMembers) ||
      parsed.staffMembers.length === 0 ||
      !Array.isArray(parsed.spareParts) ||
      parsed.spareParts.length === 0
    ) {
      const seeded = createInitialStaffDemoState();
      store.setItem(STAFF_DEMO_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    return {
      tenantId:
        typeof parsed.tenantId === 'string' && parsed.tenantId.trim()
          ? parsed.tenantId.trim()
          : DEFAULT_STAFF_TENANT_ID,
      workOrders: parsed.workOrders,
      pmTasks: Array.isArray(parsed.pmTasks) ? parsed.pmTasks : createInitialStaffDemoState().pmTasks,
      staffMembers: parsed.staffMembers,
      attendanceLogs: Array.isArray(parsed.attendanceLogs) ? parsed.attendanceLogs : [],
      spareParts: parsed.spareParts,
      partTransactions: Array.isArray(parsed.partTransactions) ? parsed.partTransactions : [],
      lineAlerts: Array.isArray(parsed.lineAlerts) ? parsed.lineAlerts : [],
      appliedAddonEvents:
        parsed.appliedAddonEvents && typeof parsed.appliedAddonEvents === 'object'
          ? parsed.appliedAddonEvents
          : {},
      lastResetAt: parsed.lastResetAt || formatShortTimestamp(),
    };
  } catch {
    const seeded = createInitialStaffDemoState();
    try {
      store.setItem(STAFF_DEMO_STORAGE_KEY, JSON.stringify(seeded));
    } catch {
      // Ignore storage quota errors
    }
    return seeded;
  }
}

export function saveStaffDemoState(
  state: StaffLiveDemoState,
  storage?: StorageLike | null
): void {
  const store =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!store) return;
  try {
    store.setItem(STAFF_DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetStaffDemoState(storage?: StorageLike | null): StaffLiveDemoState {
  const seeded = createInitialStaffDemoState();
  saveStaffDemoState(seeded, storage);
  return seeded;
}

export function createWorkOrder(
  state: StaffLiveDemoState,
  input: {
    title: string;
    location: string;
    system: StaffWorkSystem;
    priority: StaffWorkPriority;
    assigneeId: string;
    reportedBy: string;
  }
): StaffLiveDemoState {
  const cleanTitle = input.title.trim();
  if (!cleanTitle) return state;

  const staff =
    state.staffMembers.find((s) => s.id === input.assigneeId) ?? state.staffMembers[0];
  const id = generateNextWorkOrderNo(state.workOrders.map((w) => w.id));
  const nowLabel = formatShortTimestamp();
  const cleanLocation = input.location.trim() || 'อาคาร A · ชั้น 6';
  const reporter = input.reportedBy.trim() || staff.name;

  const created: StaffWorkOrder = {
    id,
    title: cleanTitle,
    location: cleanLocation,
    system: input.system,
    priority: input.priority,
    status: 'รอดำเนินการ',
    assigneeId: staff.id,
    assigneeName: staff.name,
    reportedBy: reporter,
    createdAt: nowLabel,
    updatedAt: nowLabel,
    logs: [
      {
        id: `log-${id}-1`,
        timestamp: nowLabel,
        actor: reporter,
        action: 'เปิดใบงานซ่อมใหม่',
        note: `แจ้งซ่อม${input.system} (${input.priority}) ที่ ${cleanLocation} — มอบหมาย ${staff.name}`,
      },
    ],
  };

  return {
    ...state,
    workOrders: [created, ...state.workOrders],
    lineAlerts: [
      `[LINE OA · เปิดใบงานใหม่] ${id} · ${cleanLocation} (${input.system}) มอบหมาย ${staff.name}`,
      ...state.lineAlerts.slice(0, 14),
    ],
  };
}

export function advanceWorkOrderStatus(
  state: StaffLiveDemoState,
  orderId: string,
  actorName: string,
  note?: string
): StaffLiveDemoState {
  const target = state.workOrders.find((w) => w.id === orderId);
  if (!target || target.status === 'ดำเนินการเสร็จสิ้น') return state;

  const nextStatus: StaffWorkOrderStatus =
    target.status === 'รอดำเนินการ' ? 'กำลังดำเนินการ' : 'ดำเนินการเสร็จสิ้น';
  const actionLabel =
    nextStatus === 'กำลังดำเนินการ' ? 'รับงานเข้าดำเนินการ' : 'ปิดงานซ่อมเสร็จสิ้น';
  const nowLabel = formatShortTimestamp();
  const detailNote =
    note?.trim() ||
    (nextStatus === 'กำลังดำเนินการ'
      ? `${actorName} รับใบงานและกำลังเข้าตรวจสอบหน้างาน`
      : `${actorName} ดำเนินการแก้ไขและทดสอบระบบเรียบร้อยแล้ว`);

  const updatedOrders = state.workOrders.map((w) => {
    if (w.id !== orderId) return w;
    return {
      ...w,
      status: nextStatus,
      updatedAt: nowLabel,
      logs: [
        ...w.logs,
        {
          id: `log-${orderId}-${w.logs.length + 1}`,
          timestamp: nowLabel,
          actor: actorName,
          action: actionLabel,
          note: detailNote,
        },
      ],
    };
  });

  return {
    ...state,
    workOrders: updatedOrders,
    lineAlerts: [
      `[LINE OA · อัปเดตสถานะ] ${target.id} (${target.location}) → ${nextStatus} โดย ${actorName}`,
      ...state.lineAlerts.slice(0, 14),
    ],
  };
}

export function appendWorkOrderLog(
  state: StaffLiveDemoState,
  orderId: string,
  actorName: string,
  note: string
): StaffLiveDemoState {
  const cleanNote = note.trim();
  if (!cleanNote) return state;

  const nowLabel = formatShortTimestamp();
  const updatedOrders = state.workOrders.map((w) => {
    if (w.id !== orderId) return w;
    return {
      ...w,
      updatedAt: nowLabel,
      logs: [
        ...w.logs,
        {
          id: `log-${orderId}-${w.logs.length + 1}`,
          timestamp: nowLabel,
          actor: actorName,
          action: 'บันทึกความคืบหน้า',
          note: cleanNote,
        },
      ],
    };
  });

  return {
    ...state,
    workOrders: updatedOrders,
  };
}

export function togglePmTaskCheck(
  state: StaffLiveDemoState,
  taskId: string,
  actorName: string
): StaffLiveDemoState {
  const nowLabel = formatShortTimestamp();
  return {
    ...state,
    pmTasks: state.pmTasks.map((t) => {
      if (t.id !== taskId) return t;
      const nextChecked = !t.checked;
      return {
        ...t,
        checked: nextChecked,
        checkedBy: nextChecked ? actorName : undefined,
        checkedAt: nextChecked ? nowLabel : undefined,
      };
    }),
  };
}

export function checkInStaff(
  state: StaffLiveDemoState,
  staffId: string,
  checkInTimeHHMM: string,
  note?: string
): { state: StaffLiveDemoState; error?: string } {
  const staff = state.staffMembers.find((s) => s.id === staffId);
  if (!staff) return { state, error: 'ไม่พบข้อมูลพนักงาน' };

  const alreadyOnDuty = state.attendanceLogs.some(
    (log) => log.staffId === staffId && log.status === 'ON_DUTY'
  );
  if (alreadyOnDuty) {
    return { state, error: `${staff.name} ลงเวลาเข้างานอยู่ในกะปัจจุบันแล้ว` };
  }

  const time = parseMinutes(checkInTimeHHMM) !== null ? checkInTimeHHMM.trim() : staff.shiftStart;
  const newLog: StaffAttendanceLog = {
    id: `att-${Date.now()}-${state.attendanceLogs.length + 1}`,
    staffId: staff.id,
    staffName: staff.name,
    role: staff.role,
    dateLabel: 'วันนี้',
    shiftLabel: staff.shiftLabel,
    checkInTime: time,
    checkOutTime: null,
    regularHours: 0,
    otHours: 0,
    status: 'ON_DUTY',
    note: note?.trim() || `ลงเวลาเข้าปฏิบัติงาน ${staff.shiftLabel}`,
  };

  return {
    state: {
      ...state,
      attendanceLogs: [newLog, ...state.attendanceLogs],
      lineAlerts: [
        `[LINE OA · ลงเวลาเข้างาน] ${staff.name} เข้างานเวลา ${time} น. (${staff.shiftLabel})`,
        ...state.lineAlerts.slice(0, 14),
      ],
    },
  };
}

export function checkOutStaff(
  state: StaffLiveDemoState,
  logId: string,
  checkOutTimeHHMM: string,
  note?: string
): { state: StaffLiveDemoState; error?: string } {
  const target = state.attendanceLogs.find((l) => l.id === logId && l.status === 'ON_DUTY');
  if (!target) return { state, error: 'ไม่พบรายการที่กำลังเข้ากะอยู่' };

  const staff = state.staffMembers.find((s) => s.id === target.staffId);
  const standardHours = staff?.standardHours ?? 8;
  const outTime =
    parseMinutes(checkOutTimeHHMM) !== null
      ? checkOutTimeHHMM.trim()
      : staff?.shiftEnd ?? '17:00';

  const { regularHours, otHours } = calculateWorkHoursAndOt(
    target.checkInTime,
    outTime,
    standardHours
  );

  const updatedLogs = state.attendanceLogs.map((l) => {
    if (l.id !== logId) return l;
    return {
      ...l,
      checkOutTime: outTime,
      regularHours,
      otHours,
      status: 'COMPLETED' as const,
      note: note?.trim() || l.note,
    };
  });

  const otText = otHours > 0 ? ` · OT ${otHours} ชม.` : '';

  return {
    state: {
      ...state,
      attendanceLogs: updatedLogs,
      lineAlerts: [
        `[LINE OA · ลงเวลาออกงาน] ${target.staffName} ออกงานเวลา ${outTime} น. (ปกติ ${regularHours} ชม.${otText})`,
        ...state.lineAlerts.slice(0, 14),
      ],
    },
  };
}

export function recordPartTransaction(
  state: StaffLiveDemoState,
  input: {
    partCode: string;
    type: 'ISSUE' | 'RECEIVE';
    quantity: number;
    actorName: string;
    workOrderId?: string;
    note?: string;
  }
): { state: StaffLiveDemoState; error?: string } {
  const part = state.spareParts.find((p) => p.code === input.partCode);
  if (!part) return { state, error: 'ไม่พบรหัสอะไหล่ที่เลือก' };

  const qty = Math.floor(Number(input.quantity));
  if (!Number.isFinite(qty) || qty <= 0) {
    return { state, error: 'กรุณาระบุจำนวนมากกว่า 0' };
  }

  if (input.type === 'ISSUE' && qty > part.stock) {
    return {
      state,
      error: `สต็อกคงเหลือไม่เพียงพอ (เหลือ ${part.stock} ${part.unit})`,
    };
  }

  const remainingAfter = input.type === 'ISSUE' ? part.stock - qty : part.stock + qty;
  const nowLabel = formatShortTimestamp();

  const updatedParts = state.spareParts.map((p) =>
    p.code === part.code ? { ...p, stock: remainingAfter } : p
  );

  const trx: SparePartTransaction = {
    id: `trx-${Date.now()}-${state.partTransactions.length + 1}`,
    timestamp: nowLabel,
    partCode: part.code,
    partName: part.name,
    type: input.type,
    quantity: qty,
    remainingAfter,
    actorName: input.actorName,
    workOrderId: input.workOrderId?.trim() || undefined,
    note:
      input.note?.trim() ||
      (input.type === 'ISSUE'
        ? `เบิกใช้หน้างาน${input.workOrderId ? ` (${input.workOrderId})` : ''}`
        : 'รับเข้าสต็อกเติมคลังอะไหล่'),
  };

  const alerts = [...state.lineAlerts];
  if (input.type === 'ISSUE' && remainingAfter <= part.minStock) {
    alerts.unshift(
      `[LINE OA · เตือนสต็อกต่ำ] ${part.name} (${part.code}) คงเหลือ ${remainingAfter} ${part.unit} (เกณฑ์ขั้นต่ำ ${part.minStock})`
    );
  } else if (input.type === 'RECEIVE') {
    alerts.unshift(
      `[LINE OA · รับเข้าอะไหล่] ${part.name} +${qty} ${part.unit} → คงเหลือ ${remainingAfter} ${part.unit}`
    );
  }

  return {
    state: {
      ...state,
      spareParts: updatedParts,
      partTransactions: [trx, ...state.partTransactions],
      lineAlerts: alerts.slice(0, 15),
    },
  };
}

export interface StaffDemoMetrics {
  totalOrders: number;
  pendingOrders: number;
  inProgressOrders: number;
  completedOrders: number;
  completionRatePct: number;
  ordersBySystem: Array<{
    system: StaffWorkSystem;
    total: number;
    pending: number;
    inProgress: number;
    completed: number;
  }>;
  onDutyCount: number;
  totalStaff: number;
  totalRegularHours: number;
  totalOtHours: number;
  hoursByStaff: Array<{
    staffId: string;
    staffName: string;
    role: string;
    regularHours: number;
    otHours: number;
    isOnDuty: boolean;
  }>;
  totalParts: number;
  lowStockPartsCount: number;
  totalInventoryValueThb: number;
  pmDoneCount: number;
  pmTotalCount: number;
  pmCompletionPct: number;
}

export function computeStaffDemoMetrics(state: StaffLiveDemoState): StaffDemoMetrics {
  const totalOrders = state.workOrders.length;
  const pendingOrders = state.workOrders.filter((w) => w.status === 'รอดำเนินการ').length;
  const inProgressOrders = state.workOrders.filter((w) => w.status === 'กำลังดำเนินการ').length;
  const completedOrders = state.workOrders.filter((w) => w.status === 'ดำเนินการเสร็จสิ้น').length;
  const completionRatePct =
    totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 100) : 0;

  const systems: StaffWorkSystem[] = ['ระบบแอร์', 'ระบบไฟฟ้า', 'ซ่อมบำรุงอาคาร'];
  const ordersBySystem = systems.map((system) => {
    const list = state.workOrders.filter((w) => w.system === system);
    return {
      system,
      total: list.length,
      pending: list.filter((w) => w.status === 'รอดำเนินการ').length,
      inProgress: list.filter((w) => w.status === 'กำลังดำเนินการ').length,
      completed: list.filter((w) => w.status === 'ดำเนินการเสร็จสิ้น').length,
    };
  });

  const onDutyStaffIds = new Set(
    state.attendanceLogs.filter((l) => l.status === 'ON_DUTY').map((l) => l.staffId)
  );
  const totalRegularHours = +state.attendanceLogs
    .reduce((sum, l) => sum + l.regularHours, 0)
    .toFixed(1);
  const totalOtHours = +state.attendanceLogs
    .reduce((sum, l) => sum + l.otHours, 0)
    .toFixed(1);

  const hoursByStaff = state.staffMembers.map((staff) => {
    const staffLogs = state.attendanceLogs.filter((l) => l.staffId === staff.id);
    return {
      staffId: staff.id,
      staffName: staff.name,
      role: staff.role,
      regularHours: +staffLogs.reduce((sum, l) => sum + l.regularHours, 0).toFixed(1),
      otHours: +staffLogs.reduce((sum, l) => sum + l.otHours, 0).toFixed(1),
      isOnDuty: onDutyStaffIds.has(staff.id),
    };
  });

  const totalParts = state.spareParts.length;
  const lowStockPartsCount = state.spareParts.filter((p) => p.stock <= p.minStock).length;
  const totalInventoryValueThb = state.spareParts.reduce(
    (sum, p) => sum + p.stock * p.unitPriceThb,
    0
  );

  const pmDoneCount = state.pmTasks.filter((t) => t.checked).length;
  const pmTotalCount = state.pmTasks.length;
  const pmCompletionPct =
    pmTotalCount > 0 ? Math.round((pmDoneCount / pmTotalCount) * 100) : 0;

  return {
    totalOrders,
    pendingOrders,
    inProgressOrders,
    completedOrders,
    completionRatePct,
    ordersBySystem,
    onDutyCount: onDutyStaffIds.size,
    totalStaff: state.staffMembers.length,
    totalRegularHours,
    totalOtHours,
    hoursByStaff,
    totalParts,
    lowStockPartsCount,
    totalInventoryValueThb,
    pmDoneCount,
    pmTotalCount,
    pmCompletionPct,
  };
}

export interface ApplyAddonSyncOutcome {
  ok: boolean;
  status: AddonSyncApplyStatus;
  state: StaffLiveDemoState;
  jobId?: string;
  summaryText?: string;
  error?: string;
}

/**
 * Receives a Shared JSON payload from either field_diag or obd2 and merges it
 * back into the matching staff-main work order with strict tenant & idempotency checks.
 */
export function applyAddonSyncPayloadToStaffState(
  state: StaffLiveDemoState,
  rawPayload: unknown,
  actorName = 'ระบบซิงก์โมดูลเสริม'
): ApplyAddonSyncOutcome {
  const checked = validateAddonSyncPayload(rawPayload);
  if (!checked.ok || !checked.value) {
    return {
      ok: false,
      status: 'REJECTED',
      state,
      error: checked.error || 'ข้อมูล Payload จากโมดูลเสริมไม่ผ่านการตรวจสอบ',
    };
  }

  const payload = checked.value;
  const activeTenant = state.tenantId || DEFAULT_STAFF_TENANT_ID;
  if (payload.context.tenant_id !== activeTenant) {
    return {
      ok: false,
      status: 'REJECTED',
      state,
      error: `ปฏิเสธการซิงก์ข้ามองค์กร (tenant_id: ${payload.context.tenant_id} ไม่ตรงกับ ${activeTenant})`,
    };
  }

  if (payload.meta.mode === 'standalone' || !payload.context.job_id) {
    return {
      ok: false,
      status: 'PENDING_BIND',
      state,
      error: 'ข้อมูลนี้อยู่ในโหมด Standalone กรุณาเลือกใบงาน (job_id) เพื่อผูกก่อนนำเข้า',
    };
  }

  const appliedMap = state.appliedAddonEvents || {};
  const duplicateByKey = Boolean(appliedMap[payload.meta.idempotency_key]);
  const duplicateByEvent = Object.values(appliedMap).some(
    (entry) => entry.event_id === payload.meta.event_id
  );
  if (duplicateByKey || duplicateByEvent) {
    return {
      ok: true,
      status: 'DUPLICATE_IGNORED',
      state,
      jobId: payload.context.job_id,
      summaryText: 'ข้ามข้อมูลซ้ำ (Idempotency Check ตรวจพบว่าบันทึกเข้าใบงานนี้แล้ว)',
    };
  }

  const targetOrder = state.workOrders.find((w) => w.id === payload.context.job_id);
  if (!targetOrder) {
    return {
      ok: false,
      status: 'REJECTED',
      state,
      error: `ไม่พบใบงานเลขที่ ${payload.context.job_id} ในระบบ staff-main`,
    };
  }

  const nowLabel = formatShortTimestamp();
  const summaryText = formatAddonResultForWorkOrderLog(payload);
  const moduleLabel =
    payload.meta.source_module === 'obd2' ? 'โมดูล OBD2 / ECU' : 'โมดูลวิเคราะห์หน้างาน';

  const recommendedParts =
    'field_diag' in payload
      ? payload.field_diag.recommended_parts
      : payload.obd2.recommended_parts;
  const partLines = recommendedParts.map(
    (p) => `${p.part_code ? `${p.part_code} · ` : ''}${p.part_name} (x${p.quantity})`
  );

  const updatedOrders = state.workOrders.map((order) => {
    if (order.id !== targetOrder.id) return order;
    const existingResults = order.addonResults ?? [];
    const existingChecklist = order.recommendedPartsChecklist ?? [];
    const mergedChecklist = Array.from(new Set([...existingChecklist, ...partLines]));

    return {
      ...order,
      updatedAt: nowLabel,
      addonResults: [payload, ...existingResults],
      recommendedPartsChecklist: mergedChecklist,
      logs: [
        ...order.logs,
        {
          id: `log-addon-${payload.meta.event_id.slice(0, 8)}`,
          timestamp: nowLabel,
          actor: actorName,
          action: `รับผลจาก${moduleLabel}`,
          note: summaryText,
        },
      ],
    };
  });

  const nextAppliedEvents: Record<string, AppliedAddonEventRecord> = {
    ...appliedMap,
    [payload.meta.idempotency_key]: {
      event_id: payload.meta.event_id,
      idempotency_key: payload.meta.idempotency_key,
      job_id: targetOrder.id,
      tenant_id: activeTenant,
      source_module: payload.meta.source_module,
      applied_at: new Date().toISOString(),
    },
  };

  return {
    ok: true,
    status: 'APPLIED',
    jobId: targetOrder.id,
    summaryText,
    state: {
      ...state,
      workOrders: updatedOrders,
      appliedAddonEvents: nextAppliedEvents,
      lineAlerts: [
        `[Sync · ${moduleLabel}] แนบผลตรวจเข้าใบงาน ${targetOrder.id} แล้ว (event: ${payload.meta.event_id.slice(0, 8)})`,
        ...state.lineAlerts,
      ].slice(0, 15),
    },
  };
}

export interface CloseWorkOrderSignOffInput {
  orderId: string;
  signedByTechnician: string;
  signedByCustomer: string;
  closingSummary: string;
  signatureCode?: string;
}

export interface CloseWorkOrderSignOffResult {
  ok: boolean;
  state: StaffLiveDemoState;
  report?: WorkOrderClosingReport;
  error?: string;
}

/**
 * Closes a work order in staff-main with technician & customer sign-off,
 * structured closing report, and linked add-on audit event IDs.
 */
export function closeWorkOrderWithSignOff(
  state: StaffLiveDemoState,
  input: CloseWorkOrderSignOffInput
): CloseWorkOrderSignOffResult {
  const target = state.workOrders.find((w) => w.id === input.orderId);
  if (!target) {
    return { ok: false, state, error: `ไม่พบใบงานเลขที่ ${input.orderId}` };
  }
  if (target.status === 'ดำเนินการเสร็จสิ้น' && target.closingReport) {
    return {
      ok: false,
      state,
      report: target.closingReport,
      error: `ใบงาน ${target.id} ปิดงานพร้อมลายเซ็นเรียบร้อยแล้ว (${target.closingReport.reportNo})`,
    };
  }

  const techName = input.signedByTechnician.trim();
  const custName = input.signedByCustomer.trim();
  const summary = input.closingSummary.trim();
  if (!techName || !custName || !summary) {
    return {
      ok: false,
      state,
      error: 'กรุณาระบุชื่อช่าง ชื่อผู้ตรวจรับ/ลูกค้า และสรุปการปิดงานให้ครบถ้วน',
    };
  }

  const closedAt = formatShortTimestamp();
  const cleanId = target.id.replace(/[^A-Za-z0-9-]/g, '');
  const reportNo = `RPT-${cleanId}`;
  const signatureCode =
    input.signatureCode?.trim() || `SIG-${cleanId.slice(-6).toUpperCase()}-VERIFIED`;
  const attachedEventIds = Array.from(
    new Set((target.addonResults ?? []).map((item) => item.meta.event_id))
  );

  const report: WorkOrderClosingReport = {
    reportNo,
    signedByTechnician: techName,
    signedByCustomer: custName,
    signatureCode,
    closingSummary: summary,
    closedAt,
    attachedEventIds,
  };

  const updatedOrders = state.workOrders.map((order) => {
    if (order.id !== target.id) return order;
    return {
      ...order,
      status: 'ดำเนินการเสร็จสิ้น' as const,
      updatedAt: closedAt,
      closingReport: report,
      logs: [
        ...order.logs,
        {
          id: `log-close-${cleanId}-${order.logs.length + 1}`,
          timestamp: closedAt,
          actor: techName,
          action: 'ปิดงานพร้อมลายเซ็นและรายงาน',
          note: `[${reportNo}] ${summary} · ผู้ตรวจรับ: ${custName} · รหัสลายเซ็น: ${signatureCode}${
            attachedEventIds.length > 0 ? ` · แนบผลโมดูลเสริม ${attachedEventIds.length} รายการ` : ''
          }`,
        },
      ],
    };
  });

  return {
    ok: true,
    report,
    state: {
      ...state,
      workOrders: updatedOrders,
      lineAlerts: [
        `[LINE OA · ปิดงานสำเร็จ] ${target.id} (${reportNo}) · ตรวจรับโดย ${custName}`,
        ...state.lineAlerts,
      ].slice(0, 15),
    },
  };
}

