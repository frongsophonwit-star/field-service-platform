import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  Filter,
  LayoutDashboard,
  PackageSearch,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  TableProperties,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  calculateAssetHealth,
  canStartWorkOrder,
  evaluateDiagnostic,
  validateServiceReportReady,
  type DiagnosticInput,
  type DigitalServiceReportPayload,
  type LotoSafetyGate,
} from '@field-service/contracts/technician-os-phase52';
import type { OutboxSyncItem } from '@field-service/contracts/offline-sync-engine';
import {
  resolveRolePolicy,
  type OrgRoleCode,
} from '../../../packages/contracts/src/org-rbac';
import type { Employee } from '../types';
import { compressImageFile } from '../utils/imageCompressor';
import { parseSpreadsheetFile } from '../utils/spreadsheetImport';
import {
  buildTechnicianDashboard,
  buildTechnicianDashboardCsv,
  type TechnicianDashboardRange,
} from '../utils/technicianOsDashboard';
import { calcInvoiceTotals, exportPayrollCsv } from '../utils/billingPayroll';
import { getActiveGasMode } from '../utils/gasModeClient';
import { dispatchEmergencyAlert } from '../utils/emergencyAlert';
import {
  isUrgentOrLotoWorkOrder,
  sendStaffLineAlertBestEffort,
} from '../utils/lineAlertClient';
import {
  buildAssetQrUrl,
  consumePartStock,
  getLowStockParts,
  type InventoryPart,
} from '../utils/assetInventory';
import { ConfirmActionModal } from './ConfirmActionModal';
import { dispatchProtectedStaffAction } from '../utils/coreDataAdapter';

interface TechnicianOSViewProps {
  syncState: OutboxSyncItem['state'];
  workOrderCode: string;
  assetCode: string;
  employees?: Employee[];
  operationalRole?: string;
  currentDepartment?: string;
  isAdmin?: boolean;
  currentUserId?: string;
  currentUserName?: string;
  currentUserRole?: string;
  authToken?: string;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

function readPmPlanStorage(currentDepartment: string): PmPlanItem[] {
  const stored = readStorage<PmPlanItem[]>(
    PM_STORAGE_KEY,
    DEFAULT_PM_PLAN.map((item) => ({ ...item, department: currentDepartment })),
    isPmPlanArray
  );
  return stored.map((item) =>
    item.department ? item : { ...item, department: currentDepartment }
  );
}

type DiagnosticRecord = DiagnosticInput & {
  assetId: string;
  result: 'NORMAL' | 'WARNING' | 'CRITICAL';
  recordedAt: string;
};

type TechnicianTab = 'dashboard' | 'work' | 'shift' | 'pm';
type OperationalRole = OrgRoleCode;
type ShiftCode = 'M' | 'A' | 'A1' | 'B' | 'B1' | 'O' | 'HD' | 'PL' | 'SL';
type ClockType = 'in' | 'out';
type PmFrequency = 'Y' | 'M' | 'Q' | 'S' | 'A';

interface ShiftEntry {
  date: string;
  code: ShiftCode;
  checkInAt?: string;
  checkOutAt?: string;
  checkInPhoto?: string;
  checkOutPhoto?: string;
  checkInPhotoHash?: string;
  checkOutPhotoHash?: string;
  checkInDeviceId?: string;
  checkOutDeviceId?: string;
  checkInSessionId?: string;
  checkOutSessionId?: string;
  checkInIdempotencyKey?: string;
  checkOutIdempotencyKey?: string;
}

interface ShiftAudit {
  id: string;
  editedAt: string;
  reason: string;
  before: Pick<ShiftEntry, 'date' | 'checkInAt' | 'checkOutAt'> & { code: string };
  after: Pick<ShiftEntry, 'date' | 'checkInAt' | 'checkOutAt'> & { code: string };
}

interface PmPlanItem {
  id: string;
  item: string;
  equipment: string;
  location: string;
  code: string;
  floor: string;
  frequency: PmFrequency;
  days: Record<number, PmFrequency | ''>;
  department?: string;
}

type AttendanceStatus = 'WORKING' | 'COMPLETED' | 'ABSENT' | 'LEAVE';

interface AttendanceCalendarEntry {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  shiftCode: string;
  status: AttendanceStatus;
  department?: string;
  checkInAt?: string;
  checkOutAt?: string;
  idempotencyKey?: string;
}

const SHIFT_STORAGE_KEY = 'technician_os_shift_entries_v1';
const SHIFT_AUDIT_STORAGE_KEY = 'technician_os_shift_audit_v1';
const PM_STORAGE_KEY = 'technician_os_pm_plan_v1';
const ATTENDANCE_STORAGE_KEY = 'technician_os_attendance_calendar_v1';
const DEVICE_ID_KEY = 'technician_os_device_id_v1';
const SESSION_ID_KEY = 'technician_os_session_id_v1';
const MAX_ATTENDANCE_PER_DAY = 50;
const SHIFT_CODES: ShiftCode[] = ['M', 'A', 'A1', 'B', 'B1', 'O', 'HD', 'PL', 'SL'];
const PM_FREQUENCIES: PmFrequency[] = ['Y', 'M', 'Q', 'S', 'A'];
const PM_DAY_STATUSES: Array<PmFrequency | ''> = ['', 'Y', 'M', 'Q', 'S', 'A'];
const ROLE_ALIASES: Record<string, OperationalRole> = {
  TECH: 'TECH',
  'ช่าง': 'TECH',
  'ช่างเทคนิค': 'TECH',
  'ช่างเทคนิค (TECH)': 'TECH',
  CHIEF_ENG: 'CHIEF_ENG',
  'หัวหน้าช่าง': 'CHIEF_ENG',
  HOUSEKEEPING: 'HOUSEKEEPING',
  'แม่บ้าน': 'HOUSEKEEPING',
  SECURITY: 'SECURITY',
  'หน่วยรักษาความปลอดภัย': 'SECURITY',
  FINANCE: 'FINANCE',
  'ฝ่ายบัญชีการเงิน': 'FINANCE',
  MANAGER: 'MANAGER',
  'ผู้จัดการอาคาร': 'MANAGER',
  VP: 'VP',
  'รองประธาน': 'VP',
  PRESIDENT: 'PRESIDENT',
  'ประธาน': 'PRESIDENT',
  'ผู้ดูแลระบบ': 'PRESIDENT',
};

interface OperationalRolePolicy {
  label: string;
  modules: string[];
  tabs: TechnicianTab[];
  canEditShift: boolean;
  canEditPmFrequency: boolean;
  canCheckPm: boolean;
  guardrails: string[];
}

const ORG_TAB_TO_TECHNICIAN_TAB: Partial<Record<string, TechnicianTab>> = {
  dashboard: 'dashboard',
  'work-orders': 'work',
  pm: 'pm',
  shifts: 'shift',
  attendance: 'shift',
};

function buildOperationalRolePolicy(role: OperationalRole): OperationalRolePolicy {
  const spec = resolveRolePolicy(role);
  const tabs = Array.from(
    new Set(
      spec.allowedTabs
        .map((tab) => ORG_TAB_TO_TECHNICIAN_TAB[tab])
        .filter((tab): tab is TechnicianTab => Boolean(tab))
    )
  );
  const guardrails = [
    spec.canApproveWorkOrder ? 'อนุมัติรายการได้ภายใต้ Maker-Checker' : 'ห้ามอนุมัติรายการตัวเอง',
    spec.canEditShifts ? 'แก้กะได้เมื่อกรอกเหตุผลและลง Audit Log' : 'ห้ามแก้กะ',
    spec.canOverrideAttendance ? 'Override เวลาได้เมื่อกรอกเหตุผลและลง Audit Log' : 'ห้ามแก้เวลาเข้า-ออกดิบ',
  ];
  return {
    label: `${spec.labelTh} (${spec.role})`,
    modules: spec.allowedTabs,
    tabs,
    canEditShift: spec.canEditShifts,
    canEditPmFrequency: spec.canEditShifts,
    canCheckPm: spec.allowedTabs.includes('pm'),
    guardrails,
  };
}
const SHIFT_CODE_STYLES: Record<ShiftCode, string> = {
  M: 'bg-blue-100 text-blue-800',
  A: 'bg-violet-100 text-violet-800',
  A1: 'bg-violet-200 text-violet-900',
  B: 'bg-amber-100 text-amber-800',
  B1: 'bg-orange-100 text-orange-800',
  O: 'bg-slate-100 text-slate-700',
  HD: 'bg-rose-100 text-rose-800',
  PL: 'bg-emerald-100 text-emerald-800',
  SL: 'bg-cyan-100 text-cyan-800',
};

const DEFAULT_PM_PLAN: PmPlanItem[] = [
  {
    id: 'pm-1',
    item: '1',
    equipment: 'MDB-01',
    location: 'ห้องไฟฟ้า',
    code: 'ELC-MDB-01',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: {},
  },
  {
    id: 'pm-2',
    item: '2',
    equipment: 'AHU-01',
    location: 'ชั้น 3',
    code: 'HVAC-AHU-01',
    floor: 'ชั้น 3',
    frequency: 'Q',
    days: {},
  },
];

function readStorage<T>(
  key: string,
  fallback: T,
  validate?: (value: unknown) => value is T
): T {
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return fallback;
    const parsed: unknown = JSON.parse(stored);
    if (validate && !validate(parsed)) {
      throw new Error('Stored data has an invalid shape');
    }
    return parsed as T;
  } catch (error) {
    console.error(`Unable to read ${key}`, error);
    return fallback;
  }
}

function isShiftEntryArray(value: unknown): value is ShiftEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as ShiftEntry).date === 'string' &&
        SHIFT_CODES.includes((entry as ShiftEntry).code)
    )
  );
}

function isShiftAuditArray(value: unknown): value is ShiftAudit[] {
  return (
    Array.isArray(value) &&
    value.every(
      (audit) =>
        typeof audit === 'object' &&
        audit !== null &&
        typeof (audit as ShiftAudit).id === 'string' &&
        typeof (audit as ShiftAudit).reason === 'string'
    )
  );
}

function isPmPlanArray(value: unknown): value is PmPlanItem[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as PmPlanItem).id === 'string' &&
        typeof (item as PmPlanItem).equipment === 'string' &&
        PM_FREQUENCIES.includes((item as PmPlanItem).frequency) &&
        typeof (item as PmPlanItem).days === 'object' &&
        (item as PmPlanItem).days !== null
    )
  );
}

function isAttendanceCalendarArray(value: unknown): value is AttendanceCalendarEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as AttendanceCalendarEntry).id === 'string' &&
        typeof (entry as AttendanceCalendarEntry).date === 'string' &&
        typeof (entry as AttendanceCalendarEntry).employeeName === 'string'
    )
  );
}

function writeStorage(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.error(`Unable to write ${key}`, error);
    return false;
  }
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isBackdatedSaveBlocked(date: string, reason: string): boolean {
  return Boolean(date && date < dateKey(new Date()) && !reason.trim());
}

function createStableId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

function getOrCreateStorageId(storageKey: string, sessionOnly = false): string {
  const storage = sessionOnly ? sessionStorage : localStorage;
  try {
    const existing = storage.getItem(storageKey);
    if (existing) return existing;
    const created = createStableId(sessionOnly ? 'session' : 'device');
    storage.setItem(storageKey, created);
    return created;
  } catch (error) {
    console.error(`Unable to initialize ${storageKey}`, error);
    return createStableId(sessionOnly ? 'session' : 'device');
  }
}

async function hashPhotoDataUrl(dataUrl: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('อุปกรณ์นี้ไม่รองรับการสร้าง Photo Hash');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(dataUrl));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function escapeCsvCell(value: string): string {
  if (!/[",\n]/.test(value)) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9ก-๙]/g, '');
}

function normalizeAttendanceStatus(value: string): AttendanceStatus {
  const normalized = value.trim().toUpperCase();
  if (normalized === 'WORKING' || normalized === 'เข้างาน') return 'WORKING';
  if (normalized === 'COMPLETED' || normalized === 'เสร็จสิ้น') return 'COMPLETED';
  if (normalized === 'LEAVE' || normalized === 'ลา') return 'LEAVE';
  return 'ABSENT';
}

function normalizeAttendanceDate(value: string, fallback: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{4,6})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) {
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? fallback : dateKey(parsed);
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildXlsxBlob(rows: string[][]): Blob {
  const encoder = new TextEncoder();
  const sheetRows = rows
    .map(
      (row, rowIndex) =>
        `<row r="${rowIndex + 1}">${row
          .map(
            (cell, colIndex) =>
              `<c r="${String.fromCharCode(65 + colIndex)}${rowIndex + 1}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`
          )
          .join('')}</row>`
    )
    .join('');
  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Attendance" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>';
  const entries = [
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rootRels],
    ['xl/workbook.xml', workbookXml],
    ['xl/_rels/workbook.xml.rels', workbookRels],
    ['xl/worksheets/sheet1.xml', sheetXml],
  ];
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of entries) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(text);
    const checksum = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0, true);
    localView.setUint16(8, 0, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);
    offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, offset, true);
  return new Blob([...localParts, ...centralParts, end] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function buildShiftDates(): string[] {
  return Array.from({ length: 15 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return dateKey(date);
  });
}

function toDateTimeLocal(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

const UNIT_OPTIONS: DiagnosticInput['unit'][] = ['V', 'A', 'Ohm', 'MOhm', 'Bar', 'C', 'RPM', '%'];

const SYNC_STATUS: Record<
  OutboxSyncItem['state'],
  { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  CLOUD_ACKED: {
    label: 'ซิงก์ออฟไลน์: ข้อมูลขึ้นคลาวด์แล้ว',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    Icon: Cloud,
  },
  LOCAL_SAVED: {
    label: 'ซิงก์ออฟไลน์: บันทึกในเครื่อง รอซิงก์',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
    Icon: WifiOff,
  },
  SYNCING: {
    label: 'ซิงก์ออฟไลน์: กำลังซิงก์...',
    className: 'border-blue-200 bg-blue-50 text-blue-800',
    Icon: RefreshCw,
  },
  DLQ_CONFLICT: {
    label: 'ซิงก์ออฟไลน์: พบข้อขัดแย้ง ต้องตรวจสอบ',
    className: 'border-rose-200 bg-rose-50 text-rose-800',
    Icon: AlertTriangle,
  },
};

const INITIAL_DIAGNOSTIC: DiagnosticInput = {
  parameter_name: '',
  measured_value: 0,
  unit: 'V',
  instrument_used: '',
  test_point: '',
  normal_min: 0,
  normal_max: 0,
};

const DIAGNOSTIC_PRESETS: Array<{
  label: string;
  value: DiagnosticInput;
}> = [
  {
    label: 'แรงดันไฟฟ้า 220V',
    value: {
      parameter_name: 'แรงดันไฟฟ้า',
      measured_value: 220,
      unit: 'V',
      instrument_used: 'มัลติมิเตอร์',
      test_point: 'จุดจ่ายไฟหลัก',
      normal_min: 210,
      normal_max: 230,
    },
  },
  {
    label: 'แรงดันลม 7 Bar',
    value: {
      parameter_name: 'แรงดันลม',
      measured_value: 7,
      unit: 'Bar',
      instrument_used: 'เกจแรงดัน',
      test_point: 'ท่อจ่ายหลัก',
      normal_min: 6,
      normal_max: 8,
    },
  },
  {
    label: 'อุณหภูมิ 25C',
    value: {
      parameter_name: 'อุณหภูมิ',
      measured_value: 25,
      unit: 'C',
      instrument_used: 'เทอร์โมมิเตอร์',
      test_point: 'จุดตรวจวัด',
      normal_min: 20,
      normal_max: 30,
    },
  },
];

const ROOT_CAUSE_TEMPLATES = [
  'สาเหตุจากชิ้นส่วนสึกหรอและต้องเปลี่ยนชิ้นส่วน',
  'สาเหตุจากการติดตั้งไม่ถูกต้อง จึงปรับตั้งใหม่',
  'สาเหตุจากสิ่งสกปรกสะสม จึงทำความสะอาดและทดสอบ',
];

const DEFAULT_INVENTORY_PARTS: InventoryPart[] = [
  {
    partCode: 'FILTER-001',
    name: 'ไส้กรองอากาศ',
    stockQty: 2,
    reorderPoint: 5,
    unit: 'ชิ้น',
  },
  {
    partCode: 'BELT-001',
    name: 'สายพานมอเตอร์',
    stockQty: 8,
    reorderPoint: 3,
    unit: 'ชิ้น',
  },
  {
    partCode: 'OIL-001',
    name: 'น้ำมันหล่อลื่น',
    stockQty: 1,
    reorderPoint: 4,
    unit: 'ลิตร',
  },
];

export function TechnicianOSView({
  syncState,
  workOrderCode,
  assetCode,
  employees = [],
  operationalRole,
  currentDepartment = '',
  isAdmin = false,
  currentUserId = 'USR-STAFF',
  currentUserName = 'เจ้าหน้าที่ช่าง',
  currentUserRole = 'Staff',
  authToken = 'offline-verified',
  onNotify,
}: TechnicianOSViewProps) {
  const [gate, setGate] = useState<LotoSafetyGate>({
    requires_loto: true,
    loto_verified: false,
    ppe_checked: false,
    risk_assessed: false,
    permit_number: '',
  });
  const [padlockChecked, setPadlockChecked] = useState(false);
  const [lotoUnlockModalOpen, setLotoUnlockModalOpen] = useState(false);
  const [lotoUnlockBusy, setLotoUnlockBusy] = useState(false);
  const [workStarted, setWorkStarted] = useState(false);
  const [diagnostic, setDiagnostic] = useState<DiagnosticInput>(INITIAL_DIAGNOSTIC);
  const [diagnostics, setDiagnostics] = useState<DiagnosticRecord[]>([]);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);
  const [operatingHours, setOperatingHours] = useState(0);
  const [expectedLifespanHours, setExpectedLifespanHours] = useState(10000);
  const [openCriticalFaults, setOpenCriticalFaults] = useState(0);
  const [reportWorkOrderCode, setReportWorkOrderCode] = useState(workOrderCode);
  const [reportAssetCode, setReportAssetCode] = useState(assetCode);
  const [rootCause, setRootCause] = useState('');
  const [customerSignature, setCustomerSignature] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSummary, setReportSummary] = useState<DigitalServiceReportPayload | null>(null);
  const [urlAssetId] = useState(
    () => new URLSearchParams(window.location.search).get('asset_id')?.trim() || ''
  );
  const [assetFilter, setAssetFilter] = useState(() => urlAssetId || assetCode);
  const [assetQrUrl, setAssetQrUrl] = useState('');
  const [inventoryParts, setInventoryParts] = useState<InventoryPart[]>(DEFAULT_INVENTORY_PARTS);
  const [selectedPartCode, setSelectedPartCode] = useState(
    DEFAULT_INVENTORY_PARTS[0]?.partCode || ''
  );
  const [partUsedQty, setPartUsedQty] = useState(1);
  const [partStockError, setPartStockError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TechnicianTab>('work');
  const [dashboardRange, setDashboardRange] = useState<TechnicianDashboardRange>('today');
  const [shiftDates] = useState(buildShiftDates);
  const [shiftEntries, setShiftEntries] = useState<ShiftEntry[]>(() =>
    readStorage<ShiftEntry[]>(SHIFT_STORAGE_KEY, [], isShiftEntryArray)
  );
  const [shiftAudits, setShiftAudits] = useState<ShiftAudit[]>(() =>
    readStorage<ShiftAudit[]>(SHIFT_AUDIT_STORAGE_KEY, [], isShiftAuditArray)
  );
  const [adminMode, setAdminMode] = useState(false);
  const [adminReason, setAdminReason] = useState('');
  const [emergencyWebhookUrl, setEmergencyWebhookUrl] = useState(
    () => localStorage.getItem('tf_alert_webhook_url') || ''
  );
  const [pendingClock, setPendingClock] = useState<{
    date: string;
    type: ClockType;
  } | null>(null);
  const clockPhotoInputRef = useRef<HTMLInputElement>(null);
  const clockRequestInFlightRef = useRef(false);
  const emergencyDispatchInFlightRef = useRef(false);
  const [pmPlan, setPmPlan] = useState<PmPlanItem[]>(() =>
    readPmPlanStorage(currentDepartment)
  );
  const [attendanceRows, setAttendanceRows] = useState<AttendanceCalendarEntry[]>(() =>
    readStorage<AttendanceCalendarEntry[]>(
      ATTENDANCE_STORAGE_KEY,
      [],
      isAttendanceCalendarArray
    )
  );
  const [attendanceDate, setAttendanceDate] = useState(() => dateKey(new Date()));
  const [attendanceNameFilter, setAttendanceNameFilter] = useState('');
  const [attendanceShiftFilter, setAttendanceShiftFilter] = useState('');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState(currentDepartment);
  const [attendanceImportBusy, setAttendanceImportBusy] = useState(false);
  const [attendanceImportError, setAttendanceImportError] = useState<string | null>(null);
  const attendanceFileInputRef = useRef<HTMLInputElement>(null);
  const [deviceId] = useState(() => getOrCreateStorageId(DEVICE_ID_KEY));
  const [sessionId] = useState(() => getOrCreateStorageId(SESSION_ID_KEY, true));
  const gasMode = useMemo(() => getActiveGasMode(), []);
  const role = useMemo<OperationalRole>(() => {
    const normalized = operationalRole?.trim();
    if (normalized) {
      const alias = ROLE_ALIASES[normalized] || ROLE_ALIASES[normalized.toUpperCase()];
      if (alias) return alias;
    }
    if (isAdmin) return 'MANAGER';
    return 'TECH';
  }, [operationalRole, isAdmin]);
  const rolePolicy = buildOperationalRolePolicy(role);
  const allowedTabs = rolePolicy.tabs;
  const departmentLocked = role === 'TECH' || role === 'CHIEF_ENG';
  const canUseBillingPayroll = ['FINANCE', 'MANAGER', 'VP', 'PRESIDENT'].includes(role);
  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          currentDepartment,
          ...employees.map((employee) => employee.department),
        ])
      ).filter(Boolean),
    [currentDepartment, employees]
  );

  useEffect(() => {
    setReportWorkOrderCode(workOrderCode);
    const nextAssetId = urlAssetId || assetCode;
    setReportAssetCode(nextAssetId);
    setAssetFilter(nextAssetId);
  }, [workOrderCode, assetCode, urlAssetId]);

  useEffect(() => {
    if (!allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0] || 'work');
    }
  }, [allowedTabs, activeTab]);

  useEffect(() => {
    if (!rolePolicy.canEditShift) {
      setAdminMode(false);
    }
  }, [rolePolicy.canEditShift]);

  useEffect(() => {
    if (departmentLocked) {
      setDepartmentFilter(currentDepartment);
    } else if (!departmentFilter && departmentOptions.length > 0) {
      setDepartmentFilter(departmentOptions[0]);
    }
  }, [currentDepartment, departmentFilter, departmentLocked, departmentOptions]);

  useEffect(() => {
    if (!writeStorage(SHIFT_STORAGE_KEY, shiftEntries)) {
      onNotify?.('บันทึกข้อมูลกะลงเครื่องไม่สำเร็จ', 'error');
    }
  }, [shiftEntries]);

  useEffect(() => {
    if (!writeStorage(SHIFT_AUDIT_STORAGE_KEY, shiftAudits)) {
      onNotify?.('บันทึกประวัติแก้ไขลงเครื่องไม่สำเร็จ', 'error');
    }
  }, [shiftAudits]);

  useEffect(() => {
    if (!writeStorage(PM_STORAGE_KEY, pmPlan)) {
      onNotify?.('บันทึกแผน PM ลงเครื่องไม่สำเร็จ', 'error');
    }
  }, [pmPlan]);

  useEffect(() => {
    if (!writeStorage(ATTENDANCE_STORAGE_KEY, attendanceRows)) {
      onNotify?.('บันทึกปฏิทินเข้า-ออกลงเครื่องไม่สำเร็จ', 'error');
    }
  }, [attendanceRows]);

  const gateResult = useMemo(() => canStartWorkOrder(gate), [gate]);
  const assetHealth = calculateAssetHealth(
    operatingHours,
    expectedLifespanHours,
    openCriticalFaults
  );
  const syncStatus = SYNC_STATUS[syncState];
  const SyncIcon = syncStatus.Icon;
  const dashboardEvents = useMemo(
    () =>
      [
        ...diagnostics.map((item) => ({
          occurredAt: item.recordedAt,
          kind: 'diagnostic' as const,
          status: item.result,
        })),
        ...(reportSummary
          ? [
              {
                occurredAt: reportSummary.closed_at,
                kind: 'report' as const,
                status: 'CLOSED' as const,
              },
            ]
          : []),
        ...shiftEntries.flatMap((entry) =>
          [entry.checkInAt, entry.checkOutAt]
            .filter((value): value is string => Boolean(value))
            .map((occurredAt) => ({
              occurredAt,
              kind: 'shift' as const,
              status: 'CLOCKED' as const,
            }))
        ),
      ],
    [diagnostics, reportSummary, shiftEntries]
  );
  const dashboardMetrics = useMemo(
    () => buildTechnicianDashboard(dashboardEvents, dashboardRange),
    [dashboardEvents, dashboardRange]
  );
  const departmentPmPlan = useMemo(
    () =>
      departmentFilter
        ? pmPlan.filter((item) => item.department === departmentFilter)
        : [],
    [departmentFilter, pmPlan]
  );
  const pmCompletedCount = useMemo(
    () =>
      departmentPmPlan.reduce(
        (total, item) =>
          total + Object.values(item.days).filter((status) => Boolean(status)).length,
        0
      ),
    [departmentPmPlan]
  );
  const pmItemsByDate = useMemo(() => {
    const map = new Map<string, PmPlanItem[]>();
    for (const date of shiftDates) {
      const day = Number(date.slice(-2));
      map.set(
        date,
        departmentPmPlan.filter((item) => Boolean(item.days[day]))
      );
    }
    return map;
  }, [departmentPmPlan, shiftDates]);
  const pmScheduledCount = useMemo(
    () =>
      departmentPmPlan.reduce(
        (total, item) =>
          total + Object.values(item.days).filter((status) => Boolean(status)).length,
        0
      ),
    [departmentPmPlan]
  );
  const attendanceRowsForDate = useMemo(() => {
    const existing = attendanceRows.filter(
      (row) => row.date === attendanceDate && row.department === departmentFilter
    );
    const byEmployee = new Map(existing.map((row) => [row.employeeId, row]));
    const employeeRows = employees
      .filter((employee) => employee.department === departmentFilter)
      .slice(0, MAX_ATTENDANCE_PER_DAY)
      .map((employee) => {
      const found = byEmployee.get(employee.id);
      return (
        found || {
          id: createStableId('attendance'),
          date: attendanceDate,
          employeeId: employee.id,
          employeeName: employee.name,
          department: departmentFilter,
          shiftCode: '',
          status: 'ABSENT' as AttendanceStatus,
        }
      );
    });
    const employeeIds = new Set(employeeRows.map((row) => row.employeeId));
    const importedRows = existing.filter((row) => !employeeIds.has(row.employeeId));
    return [...employeeRows, ...importedRows].slice(0, MAX_ATTENDANCE_PER_DAY);
  }, [attendanceDate, attendanceRows, departmentFilter, employees]);
  const attendanceStatusReport = useMemo(
    () =>
      attendanceRowsForDate.reduce(
        (report, row) => {
          report[row.status] += 1;
          return report;
        },
        { WORKING: 0, COMPLETED: 0, ABSENT: 0, LEAVE: 0 }
      ),
    [attendanceRowsForDate]
  );
  const filteredAttendanceRows = useMemo(
    () =>
      attendanceRowsForDate.filter(
        (row) =>
          (!attendanceNameFilter ||
            row.employeeName.toLowerCase().includes(attendanceNameFilter.trim().toLowerCase())) &&
          (!attendanceShiftFilter ||
            row.shiftCode.toLowerCase().includes(attendanceShiftFilter.trim().toLowerCase())) &&
          (!attendanceStatusFilter || row.status === attendanceStatusFilter)
      ),
    [
      attendanceNameFilter,
      attendanceRowsForDate,
      attendanceShiftFilter,
      attendanceStatusFilter,
    ]
  );
  const dashboardStatusGradient = useMemo(() => {
    const total = Object.values(dashboardMetrics.statusCounts).reduce(
      (sum, count) => sum + count,
      0
    );
    if (total === 0) return '#e2e8f0 0 100%';
    const normalEnd = (dashboardMetrics.statusCounts.NORMAL / total) * 100;
    const warningEnd =
      normalEnd + (dashboardMetrics.statusCounts.WARNING / total) * 100;
    const criticalEnd =
      warningEnd + (dashboardMetrics.statusCounts.CRITICAL / total) * 100;
    return `#10b981 0 ${normalEnd}%, #f59e0b ${normalEnd}% ${warningEnd}%, #e11d48 ${warningEnd}% ${criticalEnd}%, #2563eb ${criticalEnd}% 100%`;
  }, [dashboardMetrics.statusCounts]);

  const lowStockParts = useMemo(
    () => getLowStockParts(inventoryParts),
    [inventoryParts]
  );
  const assetHistoryDiagnostics = useMemo(
    () =>
      diagnostics.filter(
        (item) => item.assetId === assetFilter.trim()
      ),
    [assetFilter, diagnostics]
  );
  const assetReportSummary =
    reportSummary?.asset_code === assetFilter.trim() ? reportSummary : null;

  const updateGate = (field: keyof LotoSafetyGate, value: boolean | string) => {
    setGate((current) => ({ ...current, [field]: value }));
    setWorkStarted(false);
  };

  const handleStartWork = () => {
    if (!gateResult.allowed || (gate.requires_loto && !padlockChecked)) {
      onNotify?.(
        gate.requires_loto && !padlockChecked
          ? 'กรุณายืนยันการคล้องแม่กุญแจ Padlock & Tagout ก่อนเริ่มงาน'
          : gateResult.reason || 'ไม่ผ่านด่านความปลอดภัย',
        'error'
      );
      return;
    }
    setWorkStarted(true);
    const activeWoCode = (reportWorkOrderCode || workOrderCode || 'WO-H-LOTO').trim();
    if (gate.requires_loto || isUrgentOrLotoWorkOrder({ id: activeWoCode })) {
      void sendStaffLineAlertBestEffort({
        eventId: `loto-start-${activeWoCode}-${(gate.permit_number || 'verified').trim()}-${Date.now()}`,
        eventType: 'SOS_ALERT',
        code: activeWoCode,
        title: 'เริ่มงานเร่งด่วน / ด่านความปลอดภัย LOTO',
        detail: `เลขใบอนุญาต LOTO: ${(gate.permit_number || '-').trim()} · เครื่องจักร: ${(reportAssetCode || assetCode || '-').trim()} · แผนก: ${currentDepartment || 'UNKNOWN'}`,
        phone: sessionId,
        deepLinkUrl: typeof window !== 'undefined' ? window.location.href : undefined,
      });
    }
    onNotify?.('ผ่านด่าน LOTO + PPE + Padlock และเริ่มงานอย่างปลอดภัยแล้ว', 'success');
  };

  const handleConfirmLotoUnlock = async (reason?: string) => {
    setLotoUnlockBusy(true);
    try {
      const activeWoCode = (reportWorkOrderCode || workOrderCode || 'WO-H-LOTO').trim();
      const res = await dispatchProtectedStaffAction({
        action: 'LOTO_UNLOCK',
        entityType: 'LOTO',
        entityId: activeWoCode,
        summary: `ปลดล็อก LOTO ใบอนุญาต ${(gate.permit_number || '-').trim()} (${activeWoCode})`,
        actor: {
          actorId: currentUserId || 'USR-STAFF',
          actorName: currentUserName || 'เจ้าหน้าที่ช่าง',
          actorRole: currentUserRole || (isAdmin ? 'Admin' : 'Staff'),
          sessionToken: authToken || 'offline-verified',
        },
        payload: {
          permitNumber: gate.permit_number || '',
          assetCode: reportAssetCode || assetCode || '',
          reason: reason || '',
        },
      });
      if (!res.ok) {
        onNotify?.(res.error || 'ปลดล็อก LOTO ไม่สำเร็จ', 'error');
        return;
      }
      setWorkStarted(false);
      setPadlockChecked(false);
      setGate((current) => ({ ...current, loto_verified: false }));
      setLotoUnlockModalOpen(false);
      onNotify?.('ปลดล็อก LOTO และบันทึก 08_audit_log เรียบร้อยแล้ว', 'success');
    } finally {
      setLotoUnlockBusy(false);
    }
  };

  const handleAddDiagnostic = (event: React.FormEvent) => {
    event.preventDefault();
    setDiagnosticError(null);
    try {
      const result = evaluateDiagnostic(diagnostic);
      setDiagnostics((current) => [
        ...current,
        {
          ...diagnostic,
          assetId: reportAssetCode.trim() || assetFilter.trim() || assetCode,
          result,
          recordedAt: new Date().toISOString(),
        },
      ]);
      setDiagnostic(INITIAL_DIAGNOSTIC);
      onNotify?.(`บันทึกค่าตรวจวัดแล้ว: ${result}`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'บันทึกค่าตรวจวัดไม่สำเร็จ';
      setDiagnosticError(message);
      onNotify?.(message, 'error');
    }
  };

  const handleCloseReport = () => {
    setReportError(null);
    const payload: DigitalServiceReportPayload = {
      work_order_code: reportWorkOrderCode.trim(),
      asset_code: reportAssetCode.trim(),
      root_cause_summary: rootCause.trim(),
      parts_replaced: [],
      customer_signature_data: customerSignature.trim(),
      closed_at: new Date().toISOString(),
    };
    if (!validateServiceReportReady(payload)) {
      const message = 'รายงานยังไม่พร้อมปิดงาน: ต้องมีเลขงาน สรุปสาเหตุอย่างน้อย 5 ตัวอักษร และลายเซ็นลูกค้า';
      setReportError(message);
      onNotify?.(message, 'error');
      return;
    }
    setReportSummary(payload);
    onNotify?.('สรุปรายงานปิดงานพร้อมส่ง', 'success');
  };

  const handleCreateAssetQrLink = () => {
    const assetId = assetFilter.trim();
    if (!assetId) {
      onNotify?.('กรุณากรอก asset_id ของเครื่องจักร', 'error');
      return;
    }
    const qrUrl = buildAssetQrUrl(window.location.href, assetId);
    setAssetQrUrl(qrUrl);
    onNotify?.('สร้างลิงก์ QR เครื่องจักรแล้ว', 'success');
  };

  const handleCopyAssetQrLink = async () => {
    const assetId = assetFilter.trim();
    if (!assetId) {
      onNotify?.('กรุณากรอก asset_id ของเครื่องจักร', 'error');
      return;
    }
    const qrUrl = assetQrUrl || buildAssetQrUrl(window.location.href, assetId);
    setAssetQrUrl(qrUrl);
    try {
      await navigator.clipboard.writeText(qrUrl);
      onNotify?.('คัดลอกลิงก์ QR แล้ว', 'success');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'คัดลอกลิงก์ QR ไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleConsumePart = () => {
    setPartStockError(null);
    const part = inventoryParts.find((item) => item.partCode === selectedPartCode);
    if (!part) {
      const message = 'กรุณาเลือกอะไหล่ที่เบิก';
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }
    if (!Number.isFinite(partUsedQty) || partUsedQty <= 0) {
      const message = 'จำนวนที่เบิกต้องมากกว่า 0';
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }
    if (partUsedQty > part.stockQty) {
      const message = `สต็อก ${part.name} ไม่พอ (คงเหลือ ${part.stockQty} ${part.unit})`;
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }
    setInventoryParts((current) =>
      consumePartStock(current, selectedPartCode, partUsedQty)
    );
    onNotify?.(`ตัดยอด ${part.name} ${partUsedQty} ${part.unit} แล้ว`, 'success');
  };

  const getShiftEntry = (date: string): ShiftEntry =>
    shiftEntries.find((entry) => entry.date === date) || { date, code: 'M' };

  const handleClockStart = (date: string, type: ClockType) => {
    if (clockRequestInFlightRef.current) {
      onNotify?.('กำลังรอบันทึกเวลา กรุณารอสักครู่', 'error');
      return;
    }
    const entry = getShiftEntry(date);
    if (type === 'in' && entry.checkInAt) {
      onNotify?.('บันทึกเวลาเข้าแล้ว ห้ามบันทึกซ้ำ', 'error');
      return;
    }
    if (type === 'out' && entry.checkOutAt) {
      onNotify?.('บันทึกเวลาออกแล้ว ห้ามบันทึกซ้ำ', 'error');
      return;
    }
    if (type === 'out' && !entry.checkInAt) {
      onNotify?.('ต้องบันทึกเวลาเข้าก่อนจึงจะบันทึกเวลาออกได้', 'error');
      return;
    }
    clockRequestInFlightRef.current = true;
    setPendingClock({ date, type });
    clockPhotoInputRef.current?.click();
  };

  const handleClockPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !pendingClock) {
      clockRequestInFlightRef.current = false;
      return;
    }
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 500,
      });
      const photoHash = await hashPhotoDataUrl(compressed.dataUrl);
      const now = new Date().toISOString();
      const idempotencyKey = `${deviceId}:${sessionId}:${pendingClock.date}:${pendingClock.type}`;
      setShiftEntries((current) => {
        const existing = current.find((entry) => entry.date === pendingClock.date);
        const base = existing || { date: pendingClock.date, code: 'M' as ShiftCode };
        const updated =
          pendingClock.type === 'in'
            ? {
                ...base,
                checkInAt: now,
                checkInPhoto: compressed.dataUrl,
                checkInPhotoHash: photoHash,
                checkInDeviceId: deviceId,
                checkInSessionId: sessionId,
                checkInIdempotencyKey: idempotencyKey,
              }
            : {
                ...base,
                checkOutAt: now,
                checkOutPhoto: compressed.dataUrl,
                checkOutPhotoHash: photoHash,
                checkOutDeviceId: deviceId,
                checkOutSessionId: sessionId,
                checkOutIdempotencyKey: idempotencyKey,
              };
        return [...current.filter((entry) => entry.date !== pendingClock.date), updated];
      });
      onNotify?.(
        pendingClock.type === 'in'
          ? 'บันทึกเวลาเข้าพร้อม Selfie Hash/Session แล้ว'
          : 'บันทึกเวลาออกพร้อม Selfie Hash/Session แล้ว',
        'success'
      );
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : 'ไม่สามารถประมวลผลรูปถ่าย', 'error');
    } finally {
      setPendingClock(null);
      clockRequestInFlightRef.current = false;
    }
  };

  const handleAdminShiftEdit = (
    date: string,
    field: 'code' | 'checkInAt' | 'checkOutAt',
    value: string
  ) => {
    if (!rolePolicy.canEditShift) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์แก้กะหรือเวลา', 'error');
      return;
    }
    if (isBackdatedSaveBlocked(date, adminReason)) {
      onNotify?.('บันทึกย้อนหลังใน 05_attendance_log / 08_audit_log ต้องระบุเหตุผล', 'error');
      return;
    }
    if (!adminReason.trim()) {
      onNotify?.('โหมด Admin ต้องกรอกเหตุผลก่อนแก้ไข', 'error');
      return;
    }
    const existing = getShiftEntry(date);
    const before = {
      date: existing.date,
      code: existing.code,
      checkInAt: existing.checkInAt,
      checkOutAt: existing.checkOutAt,
    };
    let normalizedValue: ShiftCode | string | undefined;
    try {
      normalizedValue =
        field === 'code'
          ? (value as ShiftCode)
          : value
            ? new Date(value).toISOString()
            : undefined;
    } catch {
      onNotify?.('รูปแบบวันที่หรือเวลาไม่ถูกต้อง', 'error');
      return;
    }
    const updated: ShiftEntry = { ...existing, [field]: normalizedValue };
    const after = {
      date: updated.date,
      code: updated.code,
      checkInAt: updated.checkInAt,
      checkOutAt: updated.checkOutAt,
    };
    setShiftEntries((current) => [
      ...current.filter((entry) => entry.date !== date),
      updated,
    ]);
    setShiftAudits((current) => [
      {
        id: `${Date.now()}-${date}`,
        editedAt: new Date().toISOString(),
        reason: adminReason.trim(),
        before,
        after,
      },
      ...current,
    ]);
    setAdminReason('');
    onNotify?.('แก้ไขกะ/เวลาและบันทึกประวัติแล้ว', 'success');
  };

  const handlePmDayCycle = (id: string, day: number) => {
    if (!rolePolicy.canCheckPm) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์ติ๊ก PM รายวัน', 'error');
      return;
    }
    setPmPlan((current) =>
      current.map((item) => {
        if (item.id !== id || item.department !== departmentFilter) return item;
        const currentStatus = item.days[day] || '';
        const nextIndex = (PM_DAY_STATUSES.indexOf(currentStatus) + 1) % PM_DAY_STATUSES.length;
        return { ...item, days: { ...item.days, [day]: PM_DAY_STATUSES[nextIndex] } };
      })
    );
  };

  const handlePmFrequency = (id: string, frequency: PmFrequency) => {
    if (!rolePolicy.canEditPmFrequency) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์แก้ความถี่ PM', 'error');
      return;
    }
    setPmPlan((current) =>
      current.map((item) =>
        item.id === id && item.department === departmentFilter
          ? { ...item, frequency }
          : item
      )
    );
  };

  const handleAttendanceUpdate = (
    row: AttendanceCalendarEntry,
    patch: Partial<AttendanceCalendarEntry>
  ) => {
    if (!rolePolicy.canEditShift) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์แก้เวลาเข้า-ออกหรือกะ', 'error');
      return;
    }
    if (isBackdatedSaveBlocked(row.date, adminReason)) {
      onNotify?.('บันทึกย้อนหลังใน 05_attendance_log / 08_audit_log ต้องระบุเหตุผล', 'error');
      return;
    }
    if (!adminReason.trim()) {
      onNotify?.('โหมด Admin ต้องกรอกเหตุผลก่อนแก้ไขเวลา/กะ', 'error');
      return;
    }
    const before = {
      date: row.date,
      code: row.shiftCode,
      checkInAt: row.checkInAt,
      checkOutAt: row.checkOutAt,
    };
    setAttendanceRows((current) => {
      const nextRow = { ...row, ...patch };
      const existing = current.some(
        (item) => item.date === row.date && item.employeeId === row.employeeId
      );
      return existing
        ? current.map((item) =>
            item.date === row.date && item.employeeId === row.employeeId ? nextRow : item
          )
        : [...current, nextRow];
    });
    const afterRow = { ...row, ...patch };
    setShiftAudits((current) => [
      {
        id: createStableId('audit'),
        editedAt: new Date().toISOString(),
        reason: adminReason.trim(),
        before,
        after: {
          date: afterRow.date,
          code: afterRow.shiftCode,
          checkInAt: afterRow.checkInAt,
          checkOutAt: afterRow.checkOutAt,
        },
      },
      ...current,
    ]);
    setAdminReason('');
  };

  const handleAttendanceImport = async (file: File | null) => {
    if (!file) return;
    setAttendanceImportBusy(true);
    setAttendanceImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const headers = parsed.headers.map(normalizeHeader);
      const findIndex = (aliases: string[]) =>
        headers.findIndex((header) => aliases.includes(header));
      const nameIndex = findIndex([
        'name',
        'employee',
        'employeename',
        'ชื่อ',
        'ชื่อนาม',
        'ชื่อพนักงาน',
      ]);
      const dateIndex = findIndex(['date', 'workdate', 'วันที่', 'วัน']);
      const shiftIndex = findIndex(['shift', 'shiftcode', 'กะ', 'รหัสกะ']);
      const statusIndex = findIndex(['status', 'สถานะ']);
      const checkInIndex = findIndex(['checkin', 'checkinat', 'เวลาเข้า', 'เข้างาน']);
      const checkOutIndex = findIndex(['checkout', 'checkoutat', 'เวลาออก', 'ออกงาน']);
      if (nameIndex < 0) throw new Error('ไม่พบคอลัมน์ชื่อพนักงาน');

      const imported: AttendanceCalendarEntry[] = [];
      for (const row of parsed.rows) {
        const employeeName = (row[nameIndex] || '').trim();
        if (!employeeName) continue;
        const date = normalizeAttendanceDate(
          dateIndex >= 0 ? row[dateIndex] || '' : '',
          attendanceDate
        );
        imported.push({
          id: createStableId('attendance'),
          date,
          employeeId: createStableId('employee'),
          employeeName,
          department: departmentFilter,
          shiftCode: shiftIndex >= 0 ? (row[shiftIndex] || '').trim().toUpperCase() : '',
          status:
            statusIndex >= 0
              ? normalizeAttendanceStatus(row[statusIndex] || '')
              : 'ABSENT',
          checkInAt: checkInIndex >= 0 ? row[checkInIndex]?.trim() || undefined : undefined,
          checkOutAt: checkOutIndex >= 0 ? row[checkOutIndex]?.trim() || undefined : undefined,
          idempotencyKey: createStableId('idem'),
        });
      }
      if (imported.length === 0) throw new Error('ไม่พบข้อมูลเข้า-ออกที่นำเข้าได้');
      const byDate = new Map<string, AttendanceCalendarEntry[]>();
      for (const row of imported) {
        const list = byDate.get(row.date) || [];
        if (list.length < MAX_ATTENDANCE_PER_DAY) list.push(row);
        byDate.set(row.date, list);
      }
      setAttendanceRows((current) => {
        const importedDates = new Set(byDate.keys());
        return [
          ...current.filter(
            (row) =>
              !(row.department === departmentFilter && importedDates.has(row.date))
          ),
          ...Array.from(byDate.values()).flat(),
        ];
      });
      onNotify?.(`นำเข้าปฏิทินเข้า-ออกสำเร็จ ${imported.length} รายการ`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'นำเข้าไฟล์ไม่สำเร็จ';
      setAttendanceImportError(message);
      onNotify?.(message, 'error');
    } finally {
      setAttendanceImportBusy(false);
      if (attendanceFileInputRef.current) attendanceFileInputRef.current.value = '';
    }
  };

  const handleAttendanceExport = (format: 'csv' | 'xlsx') => {
    try {
      const rows = [
        ['date', 'department', 'employeeName', 'shiftCode', 'status', 'checkInAt', 'checkOutAt', 'idempotencyKey'],
        ...filteredAttendanceRows.map((row) => [
          row.date,
          row.department || departmentFilter,
          row.employeeName,
          row.shiftCode,
          row.status,
          row.checkInAt || '',
          row.checkOutAt || '',
          row.idempotencyKey || '',
        ]),
      ];
      const blob =
        format === 'csv'
          ? new Blob(['\uFEFF', rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n')], {
              type: 'text/csv;charset=utf-8',
            })
          : buildXlsxBlob(rows);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `attendance-${attendanceDate}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      onNotify?.(`ส่งออกปฏิทินเข้า-ออก .${format} แล้ว`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ส่งออกปฏิทินเข้า-ออกไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleApplyDiagnosticPreset = (presetLabel: string) => {
    const preset = DIAGNOSTIC_PRESETS.find((item) => item.label === presetLabel);
    if (preset) setDiagnostic({ ...preset.value });
  };

  const handleExportDashboard = () => {
    try {
      const csv = buildTechnicianDashboardCsv(dashboardMetrics);
      const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `technician-dashboard-${dashboardRange}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      onNotify?.('ส่งออกสรุปรายงานแล้ว', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ส่งออกสรุปรายงานไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleIssueInvoice = () => {
    try {
      const totals = calcInvoiceTotals([]);
      onNotify?.(
        `ออกใบแจ้งหนี้ QT/INV แล้ว ยอดรวม ${(Number(totals.grandTotal) || 0).toLocaleString('th-TH')} บาท`,
        'success'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ออกใบแจ้งหนี้ไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleExportOtCsv = () => {
    try {
      const csv = exportPayrollCsv(
        employees.map((employee) => ({
          staffId: employee.id,
          name: employee.name,
          normalHours: 0,
          otHours: 0,
        }))
      );
      const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'payroll-ot.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      onNotify?.('ดาวน์โหลด CSV OT แล้ว', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ดาวน์โหลด CSV OT ไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleEmergencyAlert = async () => {
    if (emergencyDispatchInFlightRef.current) return;
    emergencyDispatchInFlightRef.current = true;
    try {
      const sosEventId = `sos-${Date.now()}-${sessionId}`;
      const activeWoCode = (reportWorkOrderCode || workOrderCode || 'SOS').trim();
      const [result, lineResult] = await Promise.all([
        dispatchEmergencyAlert(
          {
            eventId: sosEventId,
            tenantId: currentDepartment || 'UNKNOWN',
            siteCode: currentDepartment || 'UNKNOWN',
            severity: 'CRITICAL',
            category: 'SAFETY',
            title: 'แจ้งเหตุฉุกเฉินด่วน (SOS / Escalate)',
            reportedBy: sessionId,
            role,
          },
          emergencyWebhookUrl.trim() || undefined
        ),
        sendStaffLineAlertBestEffort({
          eventId: sosEventId,
          eventType: 'SOS_ALERT',
          code: activeWoCode,
          title: 'แจ้งเหตุฉุกเฉินด่วน (SOS / Escalate)',
          detail: `แผนก: ${currentDepartment || 'UNKNOWN'} · บทบาท: ${role} · เครื่องจักร: ${(reportAssetCode || assetCode || '-').trim()}`,
          phone: sessionId,
          deepLinkUrl: typeof window !== 'undefined' ? window.location.href : undefined,
        }),
      ]);
      const message = lineResult.ok
        ? 'ส่งแจ้งเหตุฉุกเฉิน SOS เข้า LINE หัวหน้าช่างแล้ว'
        : 'mode' in result && result.mode === 'DRY_RUN_LOGGED'
          ? 'บันทึก SOS ลงเครื่องแล้ว (ยังไม่มี Webhook URL)'
          : 'ส่งแจ้งเหตุฉุกเฉิน SOS แล้ว';
      onNotify?.(message, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ส่งแจ้งเหตุฉุกเฉินไม่สำเร็จ';
      onNotify?.(message, 'error');
    } finally {
      emergencyDispatchInFlightRef.current = false;
    }
  };

  const handleEmergencyWebhookUrlSave = () => {
    try {
      localStorage.setItem('tf_alert_webhook_url', emergencyWebhookUrl.trim());
      onNotify?.('บันทึก Webhook URL สำหรับแจ้งเหตุฉุกเฉินแล้ว', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'บันทึก Webhook URL ไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  return (
    <section className="min-w-0 overflow-x-clip space-y-4" aria-label="Technician OS">
      {/* TechFlow Navy Gradient Technician OS Header */}
      <div className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-4 text-white shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-blue-500/25 px-2.5 py-0.5 text-[11px] font-bold text-blue-100 ring-1 ring-blue-300/30">
                Technician OS
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  gasMode === 'PROD'
                    ? 'bg-rose-500/25 text-rose-100 ring-1 ring-rose-300/40'
                    : 'bg-amber-500/25 text-amber-100 ring-1 ring-amber-300/40'
                }`}
              >
                GAS: {gasMode === 'PROD' ? 'PROD' : 'DEV SANDBOX'}
              </span>
            </div>
            <p className="mt-2 font-display text-base font-extrabold text-white sm:text-lg">
              {rolePolicy.label}
            </p>
            <p className="mt-0.5 text-xs text-blue-200/90">
              {rolePolicy.guardrails.join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEmergencyAlert}
              className="min-h-[42px] rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white shadow-sm transition hover:bg-rose-500 cursor-pointer"
            >
              แจ้งเหตุฉุกเฉินด่วน (SOS / Escalate)
            </button>
            {canUseBillingPayroll && (
              <>
                <button
                  type="button"
                  onClick={handleIssueInvoice}
                  className="min-h-[42px] rounded-xl bg-blue-600 px-4 text-xs font-bold text-white shadow-sm transition hover:bg-blue-500 cursor-pointer"
                >
                  ออกใบแจ้งหนี้ (QT/INV) &amp; Export OT
                </button>
                <button
                  type="button"
                  onClick={handleExportOtCsv}
                  className="min-h-[42px] rounded-xl border border-white/20 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white/20 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Download className="h-4 w-4" />
                    ดาวน์โหลด CSV
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {allowedTabs.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          บทบาทนี้ไม่มีโมดูลที่รองรับใน Technician OS กรุณาใช้เมนูของหน่วยงานที่กำหนด
        </div>
      ) : (
      <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1.5">
        {([
          ['dashboard', 'Dashboard'],
          ['work', 'งานปัจจุบัน'],
          ['shift', 'ตารางกะ 15-15'],
          ['pm', 'แผน PM รายเดือน'],
        ] as Array<[TechnicianTab, string]>).filter(([tab]) => allowedTabs.includes(tab)).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`min-h-[40px] shrink-0 rounded-xl px-4 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              activeTab === tab
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white/80 hover:text-[#0F244A]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {allowedTabs.length > 0 && activeTab === 'dashboard' && (
        <div className="space-y-4">
          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <LayoutDashboard className="h-5 w-5 text-[#0F244A]" />
                <h2 className="text-base font-bold text-slate-900">Executive Summary</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {([
                  ['today', 'วันนี้'],
                  ['7d', '7 วัน'],
                  ['month', 'เดือนนี้'],
                ] as Array<[TechnicianDashboardRange, string]>).map(([range, label]) => (
                  <button
                    key={range}
                    type="button"
                    onClick={() => setDashboardRange(range)}
                    className={`min-h-[44px] rounded-xl px-4 text-sm font-bold ${
                      dashboardRange === range
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-300 text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleExportDashboard}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-4 w-4" />
                    Export
                  </span>
                </button>
              </div>
            </div>
          </article>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['เหตุการณ์ทั้งหมด', dashboardMetrics.totalEvents, 'bg-blue-50 text-blue-900'],
              ['ค่าตรวจวัด', dashboardMetrics.diagnostics, 'bg-violet-50 text-violet-900'],
              ['รายงานปิดงาน', dashboardMetrics.reportsClosed, 'bg-emerald-50 text-emerald-900'],
              ['Critical', dashboardMetrics.criticalAlerts, 'bg-rose-50 text-rose-900'],
            ].map(([label, value, style]) => (
              <article key={String(label)} className={`rounded-2xl p-4 ${style}`}>
                <p className="text-xs font-semibold">{label}</p>
                <p className="mt-2 text-3xl font-black">{value}</p>
              </article>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-[#0F244A]" />
                <h3 className="text-sm font-bold text-slate-900">แนวโน้มเหตุการณ์รายวัน</h3>
              </div>
              <div className="mt-4 flex h-48 items-end gap-2" aria-label="กราฟแนวโน้มเหตุการณ์">
                {dashboardMetrics.trend.map((item) => {
                  const max = Math.max(1, ...dashboardMetrics.trend.map((entry) => entry.count));
                  return (
                    <div key={item.date} className="flex h-full flex-1 flex-col justify-end">
                      <div
                        className="min-h-[4px] rounded-t bg-blue-600"
                        style={{ height: `${Math.max(4, (item.count / max) * 100)}%` }}
                        title={`${item.date}: ${item.count}`}
                      />
                      <span className="mt-1 text-center text-[10px] text-slate-500">
                        {item.date.slice(-2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </article>

            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-900">สัดส่วนสถานะงาน</h3>
              <div className="mt-4 flex flex-wrap items-center gap-6">
                <div
                  className="h-36 w-36 rounded-full"
                  style={{
                    background: `conic-gradient(${dashboardStatusGradient})`,
                  }}
                  aria-label="กราฟวงกลมสถานะงาน"
                />
                <div className="space-y-2 text-sm text-slate-700">
                  <p>Normal: <b>{dashboardMetrics.statusCounts.NORMAL}</b></p>
                  <p>Warning: <b>{dashboardMetrics.statusCounts.WARNING}</b></p>
                  <p>Critical: <b>{dashboardMetrics.statusCounts.CRITICAL}</b></p>
                  <p>ปิดงาน: <b>{dashboardMetrics.statusCounts.CLOSED}</b></p>
                  <p>บันทึกกะ: <b>{dashboardMetrics.statusCounts.CLOCKED}</b></p>
                </div>
              </div>
            </article>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">สถานะงานปัจจุบัน</p>
              <p className="mt-2 font-black text-slate-900">
                {reportSummary ? 'ปิดงานแล้ว' : workStarted ? 'กำลังดำเนินการ' : 'รอเริ่มงาน'}
              </p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">บันทึกกะ</p>
              <p className="mt-2 text-2xl font-black text-slate-900">{dashboardMetrics.shiftRecords}</p>
            </article>
            <article className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">ช่อง PM ที่บันทึก</p>
              <p className="mt-2 text-2xl font-black text-slate-900">{pmCompletedCount}</p>
            </article>
          </div>
        </div>
      )}

      {allowedTabs.length > 0 && activeTab === 'work' && (
        <>
      <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${syncStatus.className}`}>
        <SyncIcon className={`h-4 w-4 ${syncState === 'SYNCING' ? 'animate-spin' : ''}`} />
        <span>{syncStatus.label}</span>
      </div>

      {/* Secondary Field Tools folded into clean Accordion to keep mobile screen uncluttered */}
      <details className="group rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-bold text-[#0F244A] hover:bg-slate-50/70 rounded-2xl">
          <span className="inline-flex items-center gap-2">
            <QrCode className="h-4 w-4 text-blue-600" />
            เครื่องมือเสริมหน้างาน: QR เครื่องจักร &amp; เบิกอะไหล่ Reorder
            {lowStockParts.length > 0 && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                Reorder {lowStockParts.length}
              </span>
            )}
          </span>
          <span className="text-xs font-semibold text-blue-600 group-open:hidden">กดคลี่ดู</span>
          <span className="hidden text-xs font-semibold text-slate-400 group-open:inline">พับเก็บ</span>
        </summary>
      <div className="grid gap-4 border-t border-slate-100 p-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
          <div className="mb-4 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold text-[#0F244A]">QR เครื่องจักร &amp; ประวัติ</h2>
          </div>
          <label className="text-xs font-semibold text-slate-600">
            asset_id
            <input
              value={assetFilter}
              onChange={(event) => setAssetFilter(event.target.value)}
              placeholder="รหัสเครื่องจักร"
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </label>
          <p className="mt-2 text-xs text-slate-500">
            รองรับ URL <code>?asset_id=...</code> เพื่อกรองประวัติเครื่อง
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCreateAssetQrLink}
              className="min-h-[44px] rounded-xl bg-blue-600 px-4 text-sm font-bold text-white"
            >
              สร้างลิงก์ QR
            </button>
            <button
              type="button"
              onClick={() => void handleCopyAssetQrLink()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700"
            >
              <Copy className="h-4 w-4" /> คัดลอก
            </button>
          </div>
          {assetQrUrl && (
            <p className="mt-3 break-all rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {assetQrUrl}
            </p>
          )}

          <div className="mt-4 border-t border-slate-100 pt-4">
            <p className="text-xs font-bold text-slate-700">
              ประวัติเครื่อง: {assetFilter.trim() || '-'}
            </p>
            {assetReportSummary && (
              <div className="mt-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
                <p className="font-bold">รายงานปิดงาน {assetReportSummary.work_order_code}</p>
                <p>{assetReportSummary.root_cause_summary}</p>
              </div>
            )}
            {assetHistoryDiagnostics.length > 0 ? (
              <div className="mt-2 space-y-2">
                {assetHistoryDiagnostics.slice(-5).reverse().map((item, index) => (
                  <div
                    key={`${item.recordedAt}-${index}`}
                    className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700"
                  >
                    <p className="font-bold">
                      {item.parameter_name}: {item.measured_value} {item.unit} · {item.result}
                    </p>
                    <p>{new Date(item.recordedAt).toLocaleString('th-TH')}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">ยังไม่มีประวัติตรวจวัดของเครื่องนี้</p>
            )}
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <PackageSearch className="h-5 w-5 text-[#0F244A]" />
            <h2 className="text-base font-bold text-slate-900">คลังอะไหล่ & แจ้งเตือน Reorder</h2>
          </div>
          {lowStockParts.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">ต้อง Reorder {lowStockParts.length} รายการ</p>
              <ul className="mt-2 list-disc pl-5 text-xs">
                {lowStockParts.map((part) => (
                  <li key={part.partCode}>
                    {part.name} ({part.partCode}) คงเหลือ {part.stockQty} / จุดสั่ง {part.reorderPoint} {part.unit}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              สต็อกอะไหล่ทั้งหมดอยู่เหนือจุดสั่งซื้อ
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              อะไหล่ที่เบิก
              <select
                value={selectedPartCode}
                onChange={(event) => setSelectedPartCode(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {inventoryParts.map((part) => (
                  <option key={part.partCode} value={part.partCode}>
                    {part.name} ({part.stockQty} {part.unit})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              จำนวนที่เบิก
              <input
                type="number"
                min="1"
                step="1"
                value={partUsedQty}
                onChange={(event) => setPartUsedQty(Number(event.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
          </div>
          {partStockError && (
            <p className="mt-3 text-sm text-rose-700">{partStockError}</p>
          )}
          <button
            type="button"
            onClick={handleConsumePart}
            className="mt-3 min-h-[44px] rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 cursor-pointer"
          >
            ตัดยอดอะไหล่เมื่อเบิกซ่อม
          </button>
        </article>
      </div>
      </details>

      <div className="grid gap-4 lg:grid-cols-2">
        {(() => {
          const isLotoSafe = gateResult.allowed && (!gate.requires_loto || padlockChecked);
          return (
            <article
              className={`rounded-2xl border p-4 shadow-sm transition-all ${
                isLotoSafe
                  ? 'border-emerald-300 bg-gradient-to-br from-emerald-50/90 via-white to-emerald-50/40 ring-1 ring-emerald-200/80'
                  : 'border-slate-200/80 bg-white'
              }`}
            >
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                      isLotoSafe
                        ? 'bg-emerald-600 text-white shadow-sm'
                        : 'bg-rose-50 text-rose-600 ring-1 ring-rose-200'
                    }`}
                  >
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <h2 className="font-display text-base font-bold text-[#0F244A]">
                    ด่านบังคับ LOTO ก่อนเริ่มงาน
                  </h2>
                </div>
                {gate.requires_loto && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                      isLotoSafe
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    {isLotoSafe ? 'LOTO ปลอดภัย' : 'LOTO + PPE'}
                  </span>
                )}
              </div>
              <div className="space-y-3">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={gate.requires_loto}
                    onChange={(event) => updateGate('requires_loto', event.target.checked)}
                  />
                  งานนี้ต้องตัดแยกพลังงาน (LOTO)
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={gate.ppe_checked}
                    onChange={(event) => updateGate('ppe_checked', event.target.checked)}
                  />
                  ตรวจอุปกรณ์ PPE ครบถ้วน
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={gate.risk_assessed}
                    onChange={(event) => updateGate('risk_assessed', event.target.checked)}
                  />
                  ประเมินความเสี่ยงแล้ว
                </label>
                {gate.requires_loto && (
                  <>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={gate.loto_verified}
                        onChange={(event) => updateGate('loto_verified', event.target.checked)}
                      />
                      ยืนยัน LOTO / ตัดแยกพลังงานแล้ว
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={padlockChecked}
                        onChange={(event) => {
                          setPadlockChecked(event.target.checked);
                          setWorkStarted(false);
                        }}
                      />
                      คล้องแม่กุญแจ Padlock &amp; ติดป้าย Tagout ครบถ้วน
                    </label>
                    <input
                      type="text"
                      value={gate.permit_number || ''}
                      onChange={(event) => updateGate('permit_number', event.target.value)}
                      placeholder="เลขใบอนุญาต Work Permit / LOTO"
                      className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
                    />
                  </>
                )}
              </div>
              <div
                className={`mt-4 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                  isLotoSafe
                    ? 'border border-emerald-300 bg-emerald-600 text-white shadow-sm'
                    : 'border border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <ShieldCheck className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {isLotoSafe
                    ? 'ผ่านด่านความปลอดภัย LOTO + PPE + Padlock (พร้อมปฏิบัติงาน)'
                    : gate.requires_loto && !padlockChecked
                      ? 'กรุณายืนยันการคล้องแม่กุญแจ Padlock & Tagout'
                      : gateResult.reason}
                </span>
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={!isLotoSafe}
                  onClick={handleStartWork}
                  className="h-11 flex-1 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 cursor-pointer"
                >
                  {workStarted ? 'กำลังปฏิบัติงาน (LOTO ปลอดภัย)' : 'ยืนยันเริ่มงานปลอดภัย'}
                </button>
                {workStarted && gate.requires_loto && (
                  <button
                    type="button"
                    onClick={() => setLotoUnlockModalOpen(true)}
                    className="h-11 rounded-xl border border-amber-300 bg-amber-50 px-4 text-sm font-bold text-amber-900 transition hover:bg-amber-100 cursor-pointer"
                  >
                    ปลดล็อก LOTO
                  </button>
                )}
              </div>
              <ConfirmActionModal
                open={lotoUnlockModalOpen}
                variant="loto"
                title="ยืนยันการปลดล็อก LOTO และคืนพลังงานระบบ"
                description="กรุณาตรวจสอบว่าพื้นที่ปลอดภัย บุคลากรออกจากจุดเสี่ยงครบถ้วน และพร้อมคืนพลังงานก่อนปลดล็อกแม่กุญแจ LOTO"
                details={[
                  `ใบงาน: ${(reportWorkOrderCode || workOrderCode || 'WO-H-LOTO').trim()}`,
                  `เลขใบอนุญาต Work Permit: ${(gate.permit_number || '-').trim()}`,
                  'ระบบจะตรวจสอบสิทธิ์ฝั่งเซิร์ฟเวอร์และบันทึกลง 08_audit_log แบบ Append-Only',
                ]}
                confirmLabel="ยืนยันปลดล็อก LOTO"
                requireReason
                reasonLabel="เหตุผล / ผลตรวจความปลอดภัยก่อนปลดล็อก LOTO"
                reasonPlaceholder="เช่น ตรวจเช็กพื้นที่เรียบร้อย เครื่องจักรพร้อมเดินระบบ..."
                busy={lotoUnlockBusy}
                onConfirm={handleConfirmLotoUnlock}
                onCancel={() => setLotoUnlockModalOpen(false)}
              />
            </article>
          );
        })()}

        <article className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-[#0F244A]">สุขภาพทรัพย์สิน</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">
              ชั่วโมงใช้งาน
              <input type="number" min="0" value={operatingHours} onChange={(event) => setOperatingHours(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              อายุคาดหวัง (ชั่วโมง)
              <input type="number" min="1" value={expectedLifespanHours} onChange={(event) => setExpectedLifespanHours(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Fault Critical เปิดอยู่
              <input type="number" min="0" value={openCriticalFaults} onChange={(event) => setOpenCriticalFaults(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="mt-4 rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">คะแนนสุขภาพทรัพย์สิน</p>
            <p className="text-3xl font-black text-[#0F244A]">{assetHealth}/100</p>
          </div>
        </article>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-[#0F244A]" />
          <h2 className="text-base font-bold text-slate-900">บันทึกค่าตรวจวัด</h2>
        </div>
        <form onSubmit={handleAddDiagnostic} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2 lg:col-span-4">
            เลือก Template ด่วน
            <select
              defaultValue=""
              onChange={(event) => handleApplyDiagnosticPreset(event.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="" disabled>เลือกค่ามาตรฐานเพื่อกรอกอัตโนมัติ</option>
              {DIAGNOSTIC_PRESETS.map((preset) => (
                <option key={preset.label} value={preset.label}>{preset.label}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ชื่อพารามิเตอร์
            <input required value={diagnostic.parameter_name} onChange={(event) => setDiagnostic((current) => ({ ...current, parameter_name: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าที่วัด
            <input required type="number" step="any" value={diagnostic.measured_value} onChange={(event) => setDiagnostic((current) => ({ ...current, measured_value: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            หน่วย
            <select value={diagnostic.unit} onChange={(event) => setDiagnostic((current) => ({ ...current, unit: event.target.value as DiagnosticInput['unit'] }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {UNIT_OPTIONS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            เครื่องมือวัด
            <input required value={diagnostic.instrument_used} onChange={(event) => setDiagnostic((current) => ({ ...current, instrument_used: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            จุดวัด
            <input required value={diagnostic.test_point} onChange={(event) => setDiagnostic((current) => ({ ...current, test_point: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าปกติขั้นต่ำ
            <input required type="number" step="any" value={diagnostic.normal_min} onChange={(event) => setDiagnostic((current) => ({ ...current, normal_min: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าปกติสูงสุด
            <input required type="number" step="any" value={diagnostic.normal_max} onChange={(event) => setDiagnostic((current) => ({ ...current, normal_max: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <button type="submit" className="min-h-[44px] self-end rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white">
            บันทึกค่าตรวจวัด
          </button>
        </form>
        {diagnosticError && <p className="mt-3 text-sm text-rose-700">{diagnosticError}</p>}
        {diagnostics.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b text-slate-500"><th className="py-2">พารามิเตอร์</th><th>ค่า</th><th>เครื่องมือ / จุดวัด</th><th>ผล</th></tr></thead>
              <tbody>{diagnostics.map((item, index) => (
                <tr key={`${item.parameter_name}-${index}`} className="border-b border-slate-100">
                  <td className="py-2">{item.parameter_name}</td>
                  <td>{item.measured_value} {item.unit}</td>
                  <td>{item.instrument_used} / {item.test_point}</td>
                  <td className="font-bold">{item.result}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-[#0F244A]" />
          <h2 className="text-base font-bold text-slate-900">สรุปรายงานปิดงาน</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600">
            เลขงาน
            <input value={reportWorkOrderCode} onChange={(event) => setReportWorkOrderCode(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            รหัสทรัพย์สิน
            <input value={reportAssetCode} onChange={(event) => setReportAssetCode(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            สรุปสาเหตุ
            <textarea required value={rootCause} onChange={(event) => setRootCause(event.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            {ROOT_CAUSE_TEMPLATES.map((template) => (
              <button
                key={template}
                type="button"
                onClick={() => setRootCause(template)}
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-700"
              >
                {template}
              </button>
            ))}
          </div>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            ข้อมูลลายเซ็นลูกค้า
            <input required value={customerSignature} onChange={(event) => setCustomerSignature(event.target.value)} placeholder="ข้อมูลลายเซ็นหรือรหัสยืนยัน" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
        </div>
        {reportError && <p className="mt-3 text-sm text-rose-700">{reportError}</p>}
        <button type="button" onClick={handleCloseReport} className="mt-4 min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white">
          สรุปรายงานปิดงาน
        </button>
        {reportSummary && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-bold">รายงานพร้อมปิดงาน</p>
            <p>งาน {reportSummary.work_order_code} · ทรัพย์สิน {reportSummary.asset_code}</p>
            <p>สาเหตุ: {reportSummary.root_cause_summary}</p>
          </div>
        )}
      </article>
        </>
      )}

      {allowedTabs.length > 0 && activeTab === 'shift' && (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#0F244A]" />
              <h2 className="text-base font-bold text-slate-900">ตารางกะ 15-15</h2>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3">
              <span className="text-xs font-bold text-slate-600">แผนก:</span>
              {departmentLocked ? (
                <span className="rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white">
                  {departmentFilter || 'ยังไม่ได้กำหนดแผนก'}
                </span>
              ) : (
                <select
                  value={departmentFilter}
                  onChange={(event) => setDepartmentFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                >
                  {departmentOptions.map((department) => (
                    <option key={department}>{department}</option>
                  ))}
                </select>
              )}
              <span className="text-[11px] text-slate-500">แสดงเฉพาะคนในแผนกนี้</span>
            </div>
            <button
              type="button"
              onClick={() => setAdminMode((current) => !current)}
              disabled={!rolePolicy.canEditShift}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-bold ${
                adminMode ? 'bg-rose-600 text-white' : 'border border-slate-300 text-slate-700'
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {adminMode ? 'ออกโหมด Admin' : 'โหมด Admin'}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {SHIFT_CODES.map((code) => (
              <span key={code} className={`rounded-full px-3 py-1 text-xs font-bold ${SHIFT_CODE_STYLES[code]}`}>
                {code}
              </span>
            ))}
          </div>

          {adminMode && (
            <div className="mt-4 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                เหตุผลการแก้ไข (บังคับ)
                <input
                  value={adminReason}
                  onChange={(event) => setAdminReason(event.target.value)}
                  placeholder="ระบุเหตุผลก่อนแก้กะหรือเวลา"
                  className="mt-1 w-full rounded-xl border border-rose-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Webhook URL สำหรับแจ้งเหตุฉุกเฉิน
                <div className="mt-1 flex flex-wrap gap-2">
                  <input
                    value={emergencyWebhookUrl}
                    onChange={(event) => setEmergencyWebhookUrl(event.target.value)}
                    placeholder="https://..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleEmergencyWebhookUrlSave}
                    className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700"
                  >
                    บันทึก Webhook
                  </button>
                </div>
              </label>
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="sticky left-0 bg-white py-2">วันที่</th>
                  <th>กะ</th>
                  <th>เวลาเข้า</th>
                  <th>เวลาออก</th>
                  <th>หลักฐานกันโกง</th>
                  <th>บันทึกเวลา</th>
                </tr>
              </thead>
              <tbody>
                {shiftDates.map((date) => {
                  const entry = getShiftEntry(date);
                  return (
                    <tr key={date} className="border-b border-slate-100">
                      <td className="sticky left-0 bg-white py-2 font-semibold text-slate-800">{date}</td>
                      <td>
                        {adminMode ? (
                          <select
                            value={entry.code}
                            onChange={(event) => handleAdminShiftEdit(date, 'code', event.target.value)}
                            disabled={isBackdatedSaveBlocked(date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          >
                            {SHIFT_CODES.map((code) => <option key={code}>{code}</option>)}
                          </select>
                        ) : (
                          <span className={`rounded-full px-2 py-1 font-bold ${SHIFT_CODE_STYLES[entry.code]}`}>
                            {entry.code}
                          </span>
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(entry.checkInAt)}
                            onChange={(event) => handleAdminShiftEdit(date, 'checkInAt', event.target.value)}
                            disabled={isBackdatedSaveBlocked(date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          entry.checkInAt ? new Date(entry.checkInAt).toLocaleString('th-TH') : '-'
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(entry.checkOutAt)}
                            onChange={(event) => handleAdminShiftEdit(date, 'checkOutAt', event.target.value)}
                            disabled={isBackdatedSaveBlocked(date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          entry.checkOutAt ? new Date(entry.checkOutAt).toLocaleString('th-TH') : '-'
                        )}
                      </td>
                      <td>
                        {(entry.checkInPhotoHash || entry.checkOutPhotoHash) ? (
                          <span className="text-[10px] text-emerald-700">
                            {entry.checkInPhotoHash ? 'Selfie เข้า' : ''}
                            {entry.checkOutPhotoHash ? ' · Selfie ออก' : ''}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={Boolean(entry.checkInAt)}
                            onClick={() => handleClockStart(date, 'in')}
                            className="rounded-lg bg-blue-600 px-3 py-2 font-bold text-white disabled:bg-slate-300"
                          >
                            เข้า
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(entry.checkOutAt)}
                            onClick={() => handleClockStart(date, 'out')}
                            className="rounded-lg border border-blue-600 px-3 py-2 font-bold text-[#0F244A] disabled:border-slate-300 disabled:text-slate-300"
                          >
                            ออก
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-3">
            <h3 className="text-sm font-bold text-[#0F244A]">รายการ PM ประจำวัน (ดึงจากปฏิทินรายเดือน)</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {shiftDates.map((date) => {
                const items = pmItemsByDate.get(date) || [];
                return (
                  <div key={date} className="rounded-lg bg-white px-3 py-2 text-xs">
                    <b>{date}</b>
                    <p className="mt-1 text-slate-600">
                      {items.length > 0
                        ? items.map((item) => item.equipment).join(', ')
                        : 'ไม่มี PM ในวันนี้'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <input
            ref={clockPhotoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => void handleClockPhoto(event)}
          />

          <div className="mt-6 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">ปฏิทินเข้า-ออกกะ (สูงสุด 50 คน/วัน)</h3>
                <p className="text-[11px] text-slate-500">กรองชื่อ/กะ/สถานะ และนำเข้า-ส่งออก CSV/XLSX</p>
              </div>

              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                {[
                  ['กำลังทำงาน', attendanceStatusReport.WORKING, 'bg-blue-50 text-blue-800'],
                  ['เสร็จสิ้น', attendanceStatusReport.COMPLETED, 'bg-emerald-50 text-emerald-800'],
                  ['ขาดงาน', attendanceStatusReport.ABSENT, 'bg-rose-50 text-rose-800'],
                  ['ลา', attendanceStatusReport.LEAVE, 'bg-amber-50 text-amber-800'],
                ].map(([label, count, className]) => (
                  <div key={String(label)} className={`rounded-xl px-3 py-2 ${className}`}>
                    <p className="text-[11px] font-bold">{label}</p>
                    <p className="text-xl font-black">{count}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => attendanceFileInputRef.current?.click()}
                  disabled={attendanceImportBusy}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" /> Import
                </button>
                <button
                  type="button"
                  onClick={() => handleAttendanceExport('csv')}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  <Download className="h-4 w-4" /> CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleAttendanceExport('xlsx')}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700"
                >
                  <FileSpreadsheet className="h-4 w-4" /> XLSX
                </button>
              </div>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-[11px] font-bold text-slate-600">
                วันที่
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(event) => setAttendanceDate(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                ชื่อ
                <input
                  value={attendanceNameFilter}
                  onChange={(event) => setAttendanceNameFilter(event.target.value)}
                  placeholder="กรองชื่อ"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                กะ
                <input
                  value={attendanceShiftFilter}
                  onChange={(event) => setAttendanceShiftFilter(event.target.value)}
                  placeholder="M / A1 / B1"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </label>
              <label className="text-[11px] font-bold text-slate-600">
                สถานะ
                <select
                  value={attendanceStatusFilter}
                  onChange={(event) => setAttendanceStatusFilter(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-2 text-sm"
                >
                  <option value="">ทั้งหมด</option>
                  <option value="WORKING">กำลังทำงาน</option>
                  <option value="COMPLETED">เสร็จสิ้น</option>
                  <option value="ABSENT">ขาดงาน</option>
                  <option value="LEAVE">ลา</option>
                </select>
              </label>
            </div>

            {attendanceImportError && (
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <X className="h-4 w-4" /> {attendanceImportError}
              </div>
            )}
            <input
              ref={attendanceFileInputRef}
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              onChange={(event) => void handleAttendanceImport(event.target.files?.[0] || null)}
            />

            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2">ชื่อ</th>
                    <th>กะ</th>
                    <th>สถานะ</th>
                    <th>เข้า</th>
                    <th>ออก</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendanceRows.map((row) => (
                    <tr key={`${row.date}-${row.employeeId}`} className="border-b border-slate-100">
                      <td className="py-2 font-semibold">{row.employeeName}</td>
                      <td>
                        {adminMode ? (
                          <input
                            value={row.shiftCode}
                            onChange={(event) =>
                              handleAttendanceUpdate(row, { shiftCode: event.target.value.toUpperCase() })
                            }
                            disabled={isBackdatedSaveBlocked(row.date, adminReason)}
                            className="w-20 rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          row.shiftCode || '-'
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <select
                            value={row.status}
                            onChange={(event) =>
                              handleAttendanceUpdate(row, {
                                status: event.target.value as AttendanceStatus,
                              })
                            }
                            disabled={isBackdatedSaveBlocked(row.date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          >
                            <option value="WORKING">กำลังทำงาน</option>
                            <option value="COMPLETED">เสร็จสิ้น</option>
                            <option value="ABSENT">ขาดงาน</option>
                            <option value="LEAVE">ลา</option>
                          </select>
                        ) : (
                          row.status
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(row.checkInAt)}
                            onChange={(event) =>
                              handleAttendanceUpdate(row, {
                                checkInAt: event.target.value
                                  ? new Date(event.target.value).toISOString()
                                  : undefined,
                              })
                            }
                            disabled={isBackdatedSaveBlocked(row.date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          row.checkInAt || '-'
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(row.checkOutAt)}
                            onChange={(event) =>
                              handleAttendanceUpdate(row, {
                                checkOutAt: event.target.value
                                  ? new Date(event.target.value).toISOString()
                                  : undefined,
                              })
                            }
                            disabled={isBackdatedSaveBlocked(row.date, adminReason)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          row.checkOutAt || '-'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filteredAttendanceRows.length === 0 && (
              <p className="py-5 text-center text-xs text-slate-500">
                <Filter className="mr-1 inline h-4 w-4" /> ไม่พบข้อมูลตามตัวกรอง
              </p>
            )}
          </div>

          {shiftAudits.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-slate-900">ประวัติแก้ไข Admin (before/after)</h3>
              <div className="mt-2 space-y-2">
                {shiftAudits.slice(0, 10).map((audit) => (
                  <div key={audit.id} className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <p className="font-bold">{audit.reason}</p>
                    <p>{audit.before.date}: กะ {audit.before.code} / เข้า {audit.before.checkInAt || '-'} / ออก {audit.before.checkOutAt || '-'}</p>
                    <p>→ กะ {audit.after.code} / เข้า {audit.after.checkInAt || '-'} / ออก {audit.after.checkOutAt || '-'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {allowedTabs.length > 0 && activeTab === 'pm' && (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <TableProperties className="h-5 w-5 text-[#0F244A]" />
            <h2 className="text-base font-bold text-slate-900">แผน PM รายเดือน</h2>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3">
            <span className="text-xs font-bold text-slate-600">แผนก:</span>
            {departmentLocked ? (
              <span className="rounded-full bg-blue-600 px-3 py-1 text-xs font-bold text-white">
                {departmentFilter || 'ยังไม่ได้กำหนดแผนก'}
              </span>
            ) : (
              <select
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              >
                {departmentOptions.map((department) => (
                  <option key={department}>{department}</option>
                ))}
              </select>
            )}
            <span className="text-[11px] text-slate-500">แผน PM แยกตามแผนก</span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl bg-blue-50 px-3 py-2 text-blue-900">
              <p className="text-[11px] font-bold">รายการ PM</p>
              <p className="text-xl font-black">{departmentPmPlan.length}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-900">
              <p className="text-[11px] font-bold">ช่องที่บันทึกแล้ว</p>
              <p className="text-xl font-black">{pmScheduledCount}</p>
            </div>
            <div className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
              <p className="text-[11px] font-bold">รอทำในเดือนนี้</p>
              <p className="text-xl font-black">{Math.max(0, departmentPmPlan.length * 31 - pmScheduledCount)}</p>
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  {['Item', 'Equipment', 'Location', 'Code', 'Floor', 'Y/M/Q/S/A'].map((header, index) => (
                    <th
                      key={header}
                      className={`${index === 0 ? 'sticky left-0 z-10 bg-slate-50' : ''} border border-slate-200 px-3 py-2 text-left`}
                    >
                      {header}
                    </th>
                  ))}
                  {Array.from({ length: 31 }, (_, index) => (
                    <th key={index} className="min-w-[44px] border border-slate-200 px-2 py-2 text-center">{index + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {departmentPmPlan.map((item) => (
                  <tr key={item.id}>
                    <td className="sticky left-0 border border-slate-200 bg-white px-3 py-2">{item.item}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.equipment}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.location}</td>
                    <td className="border border-slate-200 px-3 py-2 font-mono">{item.code}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.floor}</td>
                    <td className="border border-slate-200 px-2 py-2">
                      <select
                        value={item.frequency}
                        onChange={(event) => handlePmFrequency(item.id, event.target.value as PmFrequency)}
                        disabled={!rolePolicy.canEditPmFrequency}
                        className="rounded-lg border border-slate-300 px-2 py-1"
                      >
                        {PM_FREQUENCIES.map((frequency) => <option key={frequency}>{frequency}</option>)}
                      </select>
                    </td>
                    {Array.from({ length: 31 }, (_, index) => {
                      const day = index + 1;
                      const status = item.days[day] || '';
                      return (
                        <td key={day} className="border border-slate-200 p-1 text-center">
                          <button
                            type="button"
                            onClick={() => handlePmDayCycle(item.id, day)}
                            disabled={!rolePolicy.canCheckPm}
                            className={`min-h-[36px] min-w-[36px] rounded-lg font-bold ${
                              status ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {status || '-'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">กดช่องรายวันเพื่อสลับสถานะ: ว่าง → Y → M → Q → S → A</p>
        </article>
      )}
    </section>
  );
}

