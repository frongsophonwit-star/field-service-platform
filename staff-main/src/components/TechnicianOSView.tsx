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
  matchMandatoryLotoEquipment,
  validateServiceReportReady,
  type DiagnosticInput,
  type DigitalServiceReportPayload,
  type EngineeringMeasurementEntry,
  type LotoSafetyGate,
  type MandatoryLotoPolicy,
  type SmartLotoDeisolationCheck,
  type SmartLotoRecord,
  type SmartLotoStartCheck,
} from '@field-service/contracts/technician-os-phase52';
import {
  createCoreDataAdapter,
  type AuditActor,
} from '../services/coreDataAdapter';
import {
  buildDefaultMandatoryLotoPolicy,
  canConfigureMandatoryLotoPolicy,
} from '../utils/workOrderWorkflow';
import {
  computeAssetHealthFromRecords,
  getHealthStatusMeta,
} from '../utils/engineeringMeasurement';
import { SmartLotoGateModal, type SmartLotoModalMode } from './SmartLotoGateModal';
import { SmartMeasurementPanel } from './SmartMeasurementPanel';
import { ToolRequisitionModal } from './ToolRequisitionModal';
import type { OutboxSyncItem } from '@field-service/contracts/offline-sync-engine';
import {
  resolveRolePolicy,
  type OrgRoleCode,
} from '../../../packages/contracts/src/org-rbac';
import type {
  AssetRecord,
  Employee,
  InventoryMovementRecord,
  PMSchedule,
  RepairTicket,
  StockProduct,
  StockTransaction,
} from '../types';
import type { WorkOrderWorkflowOverlay } from '../services/coreDataAdapter';
import { RoleKpiPanel } from './RoleKpiPanel';
import { exportClosedWorkOrderPdf } from '../utils/workOrderPdfReport';
import { compressImageFile } from '../utils/imageCompressor';
import { parseSpreadsheetFile } from '../utils/spreadsheetImporter';
import { safeJsonParse, safeStorageGetString, safeStorageSet } from '../utils/safeStorage';
import {
  buildTechnicianDashboard,
  buildTechnicianDashboardCsv,
  type TechnicianDashboardRange,
} from '../utils/technicianOsDashboard';
import { calcInvoiceTotals, exportPayrollCsv } from '../utils/billingPayroll';
import { getActiveGasMode } from '../utils/gasModeClient';
import { dispatchEmergencyAlert } from '../utils/emergencyAlert';
import {
  buildAssetQrUrl,
  consumePartStock,
  getLowStockParts,
  type InventoryPart,
} from '../utils/assetInventory';
import {
  DEFAULT_DEPARTMENT_PM_SEEDS,
  STANDARD_DEPARTMENT_NAMES,
  canManageShiftRoster,
  normalizeOperationalRole,
  resolveDefaultDepartmentForRole,
  type DepartmentQuickAction,
  type QuickActionKind,
} from '../utils/orgRoleHelper';
import { DepartmentQuickActionsBar } from './technician-os/DepartmentQuickActionsBar';
import {
  ShiftRoster1515Board,
  type RosterAuditEntryInput,
} from './technician-os/ShiftRoster1515Board';
import {
  MonthlyPmBoard,
  type MonthlyPmItem,
} from './technician-os/MonthlyPmBoard';

interface TechnicianOSViewProps {
  syncState: OutboxSyncItem['state'];
  workOrderCode: string;
  assetCode: string;
  authToken?: string;
  companyName?: string;
  repairs?: RepairTicket[];
  pmSchedules?: PMSchedule[];
  products?: StockProduct[];
  transactions?: StockTransaction[];
  assets?: AssetRecord[];
  employees?: Employee[];
  operationalRole?: string;
  currentDepartment?: string;
  currentUserName?: string;
  isAdmin?: boolean;
  onWithdrawPartForJob?: (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onReturnPartForJob?: (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onOpenQuickRepair?: () => void;
  onOpenQuotations?: () => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
  focusWorkSignal?: number;
}

function formatThaiTimestamp(iso?: string): string {
  if (!iso) return '-';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  try {
    return new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(parsed));
  } catch {
    return iso;
  }
}

function seedMissingDepartmentPmItems(existing: PmPlanItem[], fallbackDepartment: string): PmPlanItem[] {
  const normalizedExisting = existing.map((item) => ({
    ...item,
    department: item.department?.trim() || fallbackDepartment,
  }));
  const presentDepts = new Set(normalizedExisting.map((item) => item.department));
  const additions: PmPlanItem[] = [];
  for (const seed of DEFAULT_DEPARTMENT_PM_SEEDS) {
    if (!presentDepts.has(seed.department)) {
      additions.push({
        id: seed.id,
        item: seed.item,
        equipment: seed.equipment,
        location: seed.location,
        code: seed.code,
        floor: seed.floor,
        frequency: seed.frequency,
        days: { ...seed.days },
        department: seed.department,
        checklistItems: [...seed.checklistItems],
        checkedByDay: {},
        notesByDay: {},
      });
    }
  }
  return [...normalizedExisting, ...additions];
}

function readPmPlanStorage(defaultDepartment: string): PmPlanItem[] {
  const defaultSeeds: PmPlanItem[] = DEFAULT_DEPARTMENT_PM_SEEDS.map((seed) => ({
    id: seed.id,
    item: seed.item,
    equipment: seed.equipment,
    location: seed.location,
    code: seed.code,
    floor: seed.floor,
    frequency: seed.frequency,
    days: { ...seed.days },
    department: seed.department,
    checklistItems: [...seed.checklistItems],
    checkedByDay: {},
    notesByDay: {},
  }));
  const stored = readStorage<PmPlanItem[]>(PM_STORAGE_KEY, defaultSeeds, isPmPlanArray);
  return seedMissingDepartmentPmItems(stored, defaultDepartment);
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
  startTime?: string;
  endTime?: string;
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
  actor?: string;
  targetName?: string;
  before: Pick<ShiftEntry, 'date' | 'checkInAt' | 'checkOutAt'> & { code: string };
  after: Pick<ShiftEntry, 'date' | 'checkInAt' | 'checkOutAt'> & { code: string };
}

type PmPlanItem = MonthlyPmItem;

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

function buildOperationalRolePolicy(
  role: OperationalRole,
  isAdmin = false
): OperationalRolePolicy {
  const spec = resolveRolePolicy(role);
  const mappedTabs = spec.allowedTabs
    .map((tab) => ORG_TAB_TO_TECHNICIAN_TAB[tab])
    .filter((tab): tab is TechnicianTab => Boolean(tab));
  const tabsSet = new Set<TechnicianTab>(mappedTabs);
  // Ensure every operational department can access its own Monthly PM and Shift views
  tabsSet.add('pm');
  tabsSet.add('shift');
  if (role === 'MANAGER' || role === 'VP' || role === 'PRESIDENT' || isAdmin) {
    tabsSet.add('dashboard');
    tabsSet.add('work');
  }
  if (role === 'CHIEF_ENG' || role === 'TECH' || role === 'HOUSEKEEPING') {
    tabsSet.add('work');
  }
  const orderedTabs: TechnicianTab[] = (['dashboard', 'work', 'shift', 'pm'] as TechnicianTab[]).filter(
    (tab) => tabsSet.has(tab)
  );

  const canManageShifts = canManageShiftRoster(role, isAdmin);
  const canOverrideRawTime = spec.canOverrideAttendance || isAdmin;
  const guardrails = [
    spec.canApproveWorkOrder ? 'อนุมัติรายการได้ภายใต้ Maker-Checker' : 'ห้ามอนุมัติรายการตัวเอง',
    canManageShifts
      ? 'สร้าง/จัดตารางกะ 15–15 และสลับรหัสกะได้พร้อม Audit Log'
      : 'ดูตารางกะเท่านั้น (เฉพาะหัวหน้าช่าง/ผู้จัดการจัดกะได้)',
    canOverrideRawTime
      ? 'Override เวลาเข้า-ออกดิบได้เมื่อกรอกเหตุผลและลง Override Audit Log'
      : 'ห้ามแก้เวลาเข้า-ออกดิบโดยไม่มี Override Log',
  ];
  return {
    label: `${spec.labelTh} (${spec.role})`,
    modules: spec.allowedTabs,
    tabs: orderedTabs,
    canEditShift: canManageShifts,
    canEditPmFrequency: canManageShifts,
    canCheckPm: true,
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
    const stored = safeStorageGetString(key, '');
    if (!stored) return fallback;
    const parsed: unknown = safeJsonParse<unknown>(stored, null);
    if (parsed === null || (validate && !validate(parsed))) {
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
  const res = safeStorageSet(key, value);
  if (!res.ok) {
    console.error(`Unable to write ${key}`, res.error);
  }
  return res.ok;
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
  authToken = '',
  companyName = 'Tech Flow',
  repairs = [],
  pmSchedules = [],
  products = [],
  transactions = [],
  assets = [],
  employees = [],
  operationalRole,
  currentDepartment = '',
  currentUserName = '',
  isAdmin = false,
  onWithdrawPartForJob,
  onReturnPartForJob,
  onOpenQuickRepair,
  onOpenQuotations,
  onNotify,
  focusWorkSignal = 0,
}: TechnicianOSViewProps) {
  const [gate, setGate] = useState<LotoSafetyGate>({
    requires_loto: true,
    loto_verified: false,
    ppe_checked: false,
    risk_assessed: false,
    permit_number: '',
  });
  const [workStarted, setWorkStarted] = useState(false);
  const [toolRequisitionOpen, setToolRequisitionOpen] = useState(false);
  const coreAdapter = useMemo(() => createCoreDataAdapter({ authToken }), [authToken]);
  const [mandatoryLotoPolicy, setMandatoryLotoPolicy] = useState<MandatoryLotoPolicy>(() =>
    buildDefaultMandatoryLotoPolicy()
  );
  const [smartLotoRecord, setSmartLotoRecord] = useState<SmartLotoRecord | null>(null);
  const [lotoModalMode, setLotoModalMode] = useState<SmartLotoModalMode | null>(null);
  const [phase2Measurements, setPhase2Measurements] = useState<EngineeringMeasurementEntry[]>([]);
  const [workflowOverlays, setWorkflowOverlays] = useState<
    Record<string, WorkOrderWorkflowOverlay>
  >({});
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovementRecord[]>([]);
  const [inventoryActionBusy, setInventoryActionBusy] = useState(false);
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
  useEffect(() => {
    if (focusWorkSignal > 0) {
      setActiveTab('work');
    }
  }, [focusWorkSignal]);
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
    () => safeStorageGetString('tf_alert_webhook_url', '')
  );
  const [pendingClock, setPendingClock] = useState<{
    date: string;
    type: ClockType;
  } | null>(null);
  const clockPhotoInputRef = useRef<HTMLInputElement>(null);
  const clockRequestInFlightRef = useRef(false);
  const emergencyDispatchInFlightRef = useRef(false);
  const role = useMemo<OperationalRole>(
    () =>
      normalizeOperationalRole({
        role: operationalRole,
        userName: currentUserName,
        isAdmin,
      }),
    [operationalRole, currentUserName, isAdmin]
  );
  const resolvedDefaultDepartment = useMemo(
    () => resolveDefaultDepartmentForRole(role, currentDepartment),
    [role, currentDepartment]
  );
  const [pmPlan, setPmPlan] = useState<PmPlanItem[]>(() =>
    readPmPlanStorage(resolvedDefaultDepartment)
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
  const [departmentFilter, setDepartmentFilter] = useState(() => resolvedDefaultDepartment);
  const [attendanceImportBusy, setAttendanceImportBusy] = useState(false);
  const [attendanceImportError, setAttendanceImportError] = useState<string | null>(null);
  const attendanceFileInputRef = useRef<HTMLInputElement>(null);
  const [deviceId] = useState(() => getOrCreateStorageId(DEVICE_ID_KEY));
  const [sessionId] = useState(() => getOrCreateStorageId(SESSION_ID_KEY, true));
  const gasMode = useMemo(() => getActiveGasMode(), []);
  const rolePolicy = useMemo(
    () => buildOperationalRolePolicy(role, isAdmin),
    [role, isAdmin]
  );
  const allowedTabs = rolePolicy.tabs;
  const canUseBillingPayroll = ['FINANCE', 'MANAGER', 'VP', 'PRESIDENT'].includes(role);
  const departmentOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...STANDARD_DEPARTMENT_NAMES,
          resolvedDefaultDepartment,
          currentDepartment,
          ...employees.map((employee) => employee.department),
        ])
      ).filter(Boolean),
    [resolvedDefaultDepartment, currentDepartment, employees]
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
    if (!departmentFilter || !departmentOptions.includes(departmentFilter)) {
      setDepartmentFilter(resolvedDefaultDepartment);
    }
  }, [departmentFilter, departmentOptions, resolvedDefaultDepartment]);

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

  const canManageLotoPolicy = useMemo(
    () => canConfigureMandatoryLotoPolicy(operationalRole, isAdmin),
    [operationalRole, isAdmin]
  );

  const lotoActor: AuditActor = useMemo(
    () => ({
      id: currentUserName || 'TECH-OS',
      name: currentUserName || 'เจ้าหน้าที่ช่าง',
      role: isAdmin ? 'MANAGER' : operationalRole || 'TECH',
    }),
    [currentUserName, operationalRole, isAdmin]
  );

  const mandatoryMatchedEquipment = useMemo(
    () =>
      matchMandatoryLotoEquipment(
        [assetCode, reportAssetCode, assetFilter].filter(Boolean).join(' '),
        mandatoryLotoPolicy.equipmentTypes
      ),
    [assetCode, reportAssetCode, assetFilter, mandatoryLotoPolicy.equipmentTypes]
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      coreAdapter.getMandatoryLotoPolicy(),
      coreAdapter.listEngineeringMeasurements({ limit: 200 }),
      coreAdapter.listWorkOrderWorkflows(),
      coreAdapter.listInventoryMovements({ limit: 200 }),
    ])
      .then(([policy, measRes, wfMap, invRes]) => {
        if (!active) return;
        setMandatoryLotoPolicy(policy);
        setPhase2Measurements(measRes.entries);
        setWorkflowOverlays(wfMap);
        setInventoryMovements(invRes.movements);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coreAdapter]);

  // Phase 3: Unified Inventory — always read canonical stock from `products` (no separate stock balance)
  const canonicalInventoryParts: InventoryPart[] = useMemo(() => {
    if (products.length > 0) {
      return products.map((p) => ({
        partCode: p.sku,
        name: p.name,
        stockQty: Number(p.qty) || 0,
        reorderPoint: Number(p.min) || 0,
        unit: p.unit || 'ชิ้น',
      }));
    }
    return inventoryParts;
  }, [products, inventoryParts]);

  const canonicalLowStockParts = useMemo(
    () => getLowStockParts(canonicalInventoryParts),
    [canonicalInventoryParts]
  );

  useEffect(() => {
    if (
      canonicalInventoryParts.length > 0 &&
      !canonicalInventoryParts.some((p) => p.partCode === selectedPartCode)
    ) {
      setSelectedPartCode(canonicalInventoryParts[0].partCode);
    }
  }, [canonicalInventoryParts, selectedPartCode]);

  const activeHealthAssetId = reportAssetCode.trim() || assetFilter.trim() || assetCode || '';
  const honestAssetHealth = useMemo(
    () =>
      computeAssetHealthFromRecords({
        assetId: activeHealthAssetId || 'UNSELECTED_ASSET',
        measurements: phase2Measurements,
      }),
    [activeHealthAssetId, phase2Measurements]
  );
  const honestHealthMeta = getHealthStatusMeta(honestAssetHealth.status);

  const handleConfirmSmartLotoStart = async (startCheck: SmartLotoStartCheck) => {
    const targetJobId = workOrderCode || reportWorkOrderCode || 'TECH-OS-JOB';
    const targetAssetId = reportAssetCode || assetCode || assetFilter || '';
    const nowIso = new Date().toISOString();
    const record: SmartLotoRecord = {
      jobId: targetJobId,
      assetId: targetAssetId,
      assetName: targetAssetId,
      startCheck,
      status: startCheck.decision === 'REQUIRED' ? 'LOCKED_IN_PROGRESS' : 'EXEMPT_APPROVED',
      updatedAt: nowIso,
      updatedBy: startCheck.assessorName || lotoActor.name,
    };
    await coreAdapter.appendSafetyMeasurementLog(
      {
        jobId: targetJobId,
        assetId: targetAssetId,
        recordType: startCheck.decision === 'REQUIRED' ? 'LOTO_START' : 'LOTO_EXEMPT',
        payload: { ...startCheck },
        status: record.status,
        idempotencyKey: `techos-loto-start:${targetJobId}:${startCheck.assessedAt}`,
      },
      lotoActor
    );
    setSmartLotoRecord(record);
    setGate({
      requires_loto: startCheck.decision === 'REQUIRED',
      loto_verified: startCheck.decision === 'REQUIRED' ? startCheck.liveDeadLiveVerified : false,
      ppe_checked: startCheck.decision === 'REQUIRED' ? startCheck.ppeChecked : true,
      risk_assessed: true,
      permit_number: startCheck.permitNumber || '',
    });
    setWorkStarted(true);
    onNotify?.(
      startCheck.decision === 'REQUIRED'
        ? 'ผ่านด่าน Smart LOTO (Live-Dead-Live) และปลดล็อกเริ่มงานแล้ว'
        : 'บันทึกผลประเมิน "ไม่ต้องทำ LOTO" ลง Audit Log และปลดล็อกเริ่มงานแล้ว',
      'success'
    );
  };

  const handleConfirmSmartLotoDeisolation = async (
    deisolationCheck: SmartLotoDeisolationCheck
  ) => {
    if (!smartLotoRecord) return;
    const nowIso = new Date().toISOString();
    const updated: SmartLotoRecord = {
      ...smartLotoRecord,
      deisolationCheck,
      status: 'DEISOLATED_CLOSED',
      updatedAt: nowIso,
      updatedBy: deisolationCheck.confirmedBy || lotoActor.name,
    };
    await coreAdapter.appendSafetyMeasurementLog(
      {
        jobId: smartLotoRecord.jobId,
        assetId: smartLotoRecord.assetId || '',
        recordType: 'LOTO_DEISOLATION',
        payload: { ...deisolationCheck },
        status: 'DEISOLATED_CLOSED',
        idempotencyKey: `techos-loto-deiso:${smartLotoRecord.jobId}:${deisolationCheck.confirmedAt}`,
      },
      lotoActor
    );
    setSmartLotoRecord(updated);
    onNotify?.('ยืนยันถอด LOTO และจ่ายไฟกลับเรียบร้อย พร้อมปิดใบงาน', 'success');
  };

  const handleSaveMandatoryPolicy = async (equipmentTypes: string[]) => {
    const saved = await coreAdapter.saveMandatoryLotoPolicy(equipmentTypes, lotoActor);
    setMandatoryLotoPolicy(saved);
    onNotify?.(
      `อัปเดตนโยบายบังคับ LOTO (${(Number(saved.equipmentTypes.length) || 0).toLocaleString('th-TH')} กลุ่มเครื่องจักร) แล้ว`,
      'success'
    );
  };

  const handleStartWork = () => {
    if (smartLotoRecord) {
      setWorkStarted(true);
      onNotify?.('ผ่านด่าน Smart LOTO และเริ่มงานได้', 'success');
      return;
    }
    if (!gateResult.allowed) {
      setLotoModalMode('start');
      onNotify?.(gateResult.reason || 'กรุณาผ่านด่าน Smart LOTO ก่อนเริ่มงาน', 'error');
      return;
    }
    setWorkStarted(true);
    onNotify?.('ผ่านด่าน LOTO และเริ่มงานได้', 'success');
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

  const handleInventoryMovement = async (action: 'ISSUE' | 'RETURN') => {
    setPartStockError(null);
    const part = canonicalInventoryParts.find((item) => item.partCode === selectedPartCode);
    if (!part) {
      const message = 'กรุณาเลือกอะไหล่จากคลังหลัก';
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }
    if (!Number.isFinite(partUsedQty) || partUsedQty <= 0) {
      const message = 'จำนวนต้องมากกว่า 0';
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }
    if (action === 'ISSUE' && partUsedQty > part.stockQty) {
      const message = `สต็อก ${part.name} ไม่พอ (คงเหลือ ${(Number(part.stockQty) || 0).toLocaleString('th-TH')} ${part.unit})`;
      setPartStockError(message);
      onNotify?.(message, 'error');
      return;
    }

    const jobId = workOrderCode || reportWorkOrderCode || 'TECH-OS-JOB';
    const canonicalProduct = products.find((p) => p.sku === part.partCode);
    const windowBucket = Math.floor(Date.now() / 5000);
    const idempotencyKey = `inv:${action}:${jobId}:${part.partCode}:${partUsedQty}:${windowBucket}`;

    setInventoryActionBusy(true);
    try {
      const result = await coreAdapter.recordInventoryMovement(
        {
          jobId,
          assetId: reportAssetCode || assetCode || '',
          sku: part.partCode,
          partName: part.name,
          action,
          qty: partUsedQty,
          unit: part.unit,
          unitCostThb: Number(canonicalProduct?.cost ?? canonicalProduct?.price ?? 0) || 0,
          currentStockQty: part.stockQty,
          reorderPoint: part.reorderPoint,
          idempotencyKey,
          note:
            action === 'ISSUE'
              ? `เบิกใช้จาก Technician OS (ใบงาน ${jobId})`
              : `คืนอะไหล่จาก Technician OS (ใบงาน ${jobId})`,
        },
        lotoActor
      );

      if (result.deduplicated) {
        onNotify?.('ป้องกันการตัดสต็อกซ้ำแล้ว (idempotency_key ซ้ำภายในรอบเดียวกัน)', 'success');
        return;
      }

      setInventoryMovements((prev) => [result.movement, ...prev]);

      if (action === 'ISSUE' && onWithdrawPartForJob && canonicalProduct) {
        await onWithdrawPartForJob({
          jobId,
          sku: part.partCode,
          qty: partUsedQty,
          idempotencyKey,
        });
      } else if (action === 'RETURN' && onReturnPartForJob && canonicalProduct) {
        await onReturnPartForJob({
          jobId,
          sku: part.partCode,
          qty: partUsedQty,
          idempotencyKey,
        });
      } else {
        // Standalone fallback when TechnicianOSView is rendered without main products prop
        setInventoryParts((current) =>
          action === 'ISSUE'
            ? consumePartStock(current, selectedPartCode, partUsedQty)
            : current.map((p) =>
                p.partCode === selectedPartCode
                  ? { ...p, stockQty: p.stockQty + partUsedQty }
                  : p
              )
        );
      }

      const reorderTag = result.movement.reorder_alert ? ' ⚠ ต่ำกว่าจุดสั่งซื้อ (Reorder Alert)' : '';
      onNotify?.(
        `${action === 'ISSUE' ? 'เบิก' : 'คืน'} ${part.name} ${(Number(partUsedQty) || 0).toLocaleString('th-TH')} ${part.unit} ลง 10_billing_inventory แล้ว${reorderTag}`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ทำรายการสต็อกไม่สำเร็จ';
      setPartStockError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setInventoryActionBusy(false);
    }
  };

  const handleConsumePart = () => {
    void handleInventoryMovement('ISSUE');
  };

  const [exportingSummaryPdf, setExportingSummaryPdf] = useState(false);

  const handleExportSummaryPdf = () => {
    setExportingSummaryPdf(true);
    setReportError('');
    try {
      const targetJobId = reportWorkOrderCode.trim() || workOrderCode || 'WO-REPORT';
      const matchedRepair = repairs.find((r) => r.id === targetJobId);
      const fallbackJob: RepairTicket = matchedRepair || {
        id: targetJobId,
        timestamp: new Date().toISOString(),
        description: rootCause.trim() || 'รายงานปิดงานซ่อมบำรุง',
        imageUrls: [],
        assetId: reportAssetCode.trim() || assetCode || '',
        assetName: reportAssetCode.trim() || assetCode || '',
        signedByName: customerSignature.trim() || '',
        signedAt: reportSummary?.closed_at || new Date().toISOString(),
        name: customerSignature.trim() || 'ผู้ตรวจรับงาน',
        department: currentDepartment || 'แผนกช่างอาคาร (MEP)',
        issueGroup: 'บำรุงรักษา',
        status: 'ดำเนินการเสร็จสิ้น',
        technician: currentUserName || 'เจ้าหน้าที่ช่าง',
        note: rootCause.trim(),
        completedAt: reportSummary?.closed_at || new Date().toISOString(),
        history: [],
        updatedAt: new Date().toISOString(),
        rootCause: rootCause.trim(),
        resolutionSummary: rootCause.trim(),
      };
      const res = exportClosedWorkOrderPdf({
        companyName,
        job: fallbackJob,
        workflow: workflowOverlays[fallbackJob.id],
        lotoRecord: smartLotoRecord || workflowOverlays[fallbackJob.id]?.lotoRecord,
        measurements: phase2Measurements.filter(
          (m) =>
            m.jobId === fallbackJob.id ||
            (fallbackJob.assetId && m.assetId === fallbackJob.assetId)
        ),
        stockTransactions: transactions,
        inventoryMovements,
        exportedBy: currentUserName || 'เจ้าหน้าที่ช่าง',
      });
      onNotify?.(
        res.mode === 'print'
          ? `เปิดหน้าต่างพิมพ์ PDF รายงานปิดงาน ${fallbackJob.id} แล้ว`
          : res.mode === 'iframe_print'
            ? `เปิดคำสั่งพิมพ์รายงานปิดงาน ${fallbackJob.id} ผ่านโหมดสำรองอัตโนมัติแล้ว`
            : `ดาวน์โหลดรายงานปิดงาน ${fallbackJob.id} (.html พร้อมพิมพ์เป็น PDF) แล้ว`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่งออกรายงาน PDF ไม่สำเร็จ กรุณาลองใหม่';
      setReportError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setExportingSummaryPdf(false);
    }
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
    clockRequestInFlightRef.current = true;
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

  const handleAppendRosterAudit = (entry: RosterAuditEntryInput) => {
    setShiftAudits((current) => [
      {
        id: createStableId('roster-audit'),
        editedAt: new Date().toISOString(),
        reason: entry.reason,
        actor: currentUserName || rolePolicy.label,
        targetName: entry.targetName,
        before: {
          date: entry.date,
          code: entry.beforeCode,
        },
        after: {
          date: entry.date,
          code: entry.afterCode,
        },
      },
      ...current,
    ]);
  };

  const handleAddPmItem = (input: {
    equipment: string;
    location: string;
    code: string;
    floor: string;
    frequency: PmFrequency;
    checklistItems: string[];
    department: string;
  }) => {
    setPmPlan((current) => {
      const deptCount = current.filter((i) => i.department === input.department).length;
      const newItem: PmPlanItem = {
        id: createStableId('pm'),
        item: String(deptCount + 1),
        equipment: input.equipment,
        location: input.location,
        code: input.code,
        floor: input.floor,
        frequency: input.frequency,
        days: {},
        department: input.department,
        checklistItems: input.checklistItems,
        checkedByDay: {},
        notesByDay: {},
      };
      return [...current, newItem];
    });
    onNotify?.(`เพิ่มรายการ PM "${input.equipment}" ใน ${input.department} แล้ว`, 'success');
  };

  const handleSavePmDayChecklist = (params: {
    id: string;
    day: number;
    status: PmFrequency | '';
    checkedItems: string[];
    note: string;
  }) => {
    if (!rolePolicy.canCheckPm) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์บันทึก Checklist PM', 'error');
      return;
    }
    setPmPlan((current) =>
      current.map((item) => {
        if (item.id !== params.id) return item;
        const nextCheckedByDay = { ...(item.checkedByDay || {}) };
        if (params.checkedItems.length > 0) {
          nextCheckedByDay[params.day] = params.checkedItems;
        } else {
          delete nextCheckedByDay[params.day];
        }
        const nextNotesByDay = { ...(item.notesByDay || {}) };
        if (params.note) {
          nextNotesByDay[params.day] = params.note;
        } else {
          delete nextNotesByDay[params.day];
        }
        return {
          ...item,
          days: { ...item.days, [params.day]: params.status },
          checkedByDay: nextCheckedByDay,
          notesByDay: nextNotesByDay,
        };
      })
    );
    onNotify?.(`บันทึกผล PM วันที่ ${params.day} เรียบร้อยแล้ว`, 'success');
  };

  const handleRestoreDepartmentSeeds = (targetDepartment: string) => {
    const seedsForDept = DEFAULT_DEPARTMENT_PM_SEEDS.filter(
      (seed) => seed.department === targetDepartment
    );
    if (seedsForDept.length === 0) {
      onNotify?.(`ยังไม่มีแม่แบบตั้งต้นสำหรับ ${targetDepartment}`, 'error');
      return;
    }
    setPmPlan((current) => {
      const existingCodes = new Set(
        current
          .filter((i) => i.department === targetDepartment)
          .map((i) => i.code.toUpperCase())
      );
      const toAdd: PmPlanItem[] = seedsForDept
        .filter((s) => !existingCodes.has(s.code.toUpperCase()))
        .map((seed) => ({
          id: `${seed.id}-${Date.now()}`,
          item: seed.item,
          equipment: seed.equipment,
          location: seed.location,
          code: seed.code,
          floor: seed.floor,
          frequency: seed.frequency,
          days: { ...seed.days },
          department: seed.department,
          checklistItems: [...seed.checklistItems],
          checkedByDay: {},
          notesByDay: {},
        }));
      return [...current, ...toAdd];
    });
    onNotify?.(`โหลดแผน PM ตั้งต้นสำหรับ ${targetDepartment} เรียบร้อยแล้ว`, 'success');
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
    if (onOpenQuotations) {
      onOpenQuotations();
      onNotify?.('เปิดหน้าใบเสนอราคา / ใบแจ้งหนี้ (QT/INV) เรียบร้อยแล้ว', 'success');
      return;
    }
    try {
      const totals = calcInvoiceTotals([]);
      onNotify?.(
        `ยอดตั้งต้น QT/INV ${(Number(totals.grandTotal) || 0).toLocaleString('th-TH')} บาท — กรุณาไปที่เมนูใบเสนอราคา/วางบิลเพื่อเลือกรายการ`,
        'success'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'ออกใบแจ้งหนี้ไม่สำเร็จ';
      onNotify?.(message, 'error');
    }
  };

  const handleExportOtCsv = () => {
    try {
      const hoursByEmpId = new Map<string, { normal: number; ot: number }>();
      for (const row of attendanceRows) {
        const key = row.employeeId;
        const acc = hoursByEmpId.get(key) || { normal: 0, ot: 0 };
        if (row.checkInAt && row.checkOutAt) {
          const inMs = Date.parse(row.checkInAt);
          const outMs = Date.parse(row.checkOutAt);
          if (Number.isFinite(inMs) && Number.isFinite(outMs) && outMs > inMs) {
            const totalHrs = (outMs - inMs) / 3_600_000;
            acc.normal += Math.min(8, totalHrs);
            acc.ot += Math.max(0, totalHrs - 8);
          }
        } else if (row.status === 'COMPLETED') {
          acc.normal += 8;
        }
        hoursByEmpId.set(key, acc);
      }
      const csv = exportPayrollCsv(
        employees.map((employee) => {
          const h = hoursByEmpId.get(employee.id) || { normal: 0, ot: 0 };
          return {
            staffId: employee.id,
            name: employee.name,
            normalHours: Number(h.normal.toFixed(2)),
            otHours: Number(h.ot.toFixed(2)),
          };
        })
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
      const result = await dispatchEmergencyAlert(
        {
          eventId: `sos-${Date.now()}-${sessionId}`,
          tenantId: currentDepartment || 'UNKNOWN',
          siteCode: currentDepartment || 'UNKNOWN',
          severity: 'CRITICAL',
          category: 'SAFETY',
          title: 'แจ้งเหตุฉุกเฉินด่วน (SOS / Escalate)',
          reportedBy: sessionId,
          role,
        },
        emergencyWebhookUrl.trim() || undefined
      );
      const message =
        'mode' in result && result.mode === 'DRY_RUN_LOGGED'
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
    const res = safeStorageSet('tf_alert_webhook_url', emergencyWebhookUrl.trim());
    if (res.ok) {
      onNotify?.('บันทึก Webhook URL สำหรับแจ้งเหตุฉุกเฉินแล้ว', 'success');
    } else {
      onNotify?.(res.error || 'บันทึก Webhook URL ไม่สำเร็จ', 'error');
    }
  };

  const handleQuickAction = (kind: QuickActionKind, action: DepartmentQuickAction) => {
    switch (kind) {
      case 'OPEN_SHIFT':
        setActiveTab('shift');
        break;
      case 'OPEN_LOTO':
        setActiveTab('work');
        onNotify?.('เปิดขั้นตอน LOTO Safety Gate แล้ว กรุณาตรวจ PPE และล็อกกุญแจก่อนเริ่มงาน', 'success');
        break;
      case 'OPEN_METER_OCR': {
        const el = document.getElementById('staff-meter-ocr-section');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          onNotify?.('เลื่อนไปยังส่วนถ่ายรูปมิเตอร์ OCR อัตโนมัติแล้ว', 'success');
        } else {
          onNotify?.('กรุณาเปิดแท็บมิเตอร์น้ำ-ไฟด้านล่างเพื่อถ่ายรูปอ่านเลข OCR', 'success');
        }
        break;
      }
      case 'OPEN_PM':
        if (action.targetDepartment) {
          setDepartmentFilter(action.targetDepartment);
        }
        setActiveTab('pm');
        break;
      case 'OPEN_QUICK_REPAIR':
        if (onOpenQuickRepair) {
          onOpenQuickRepair();
        } else {
          setActiveTab('work');
        }
        break;
      case 'OPEN_TOOL_REQUISITION':
        setToolRequisitionOpen(true);
        break;
      case 'TRIGGER_SOS':
        void handleEmergencyAlert();
        break;
      case 'EXPORT_OT':
        handleExportOtCsv();
        break;
      case 'ISSUE_INVOICE':
        handleIssueInvoice();
        break;
      case 'OPEN_DASHBOARD':
        setActiveTab('dashboard');
        break;
      default:
        break;
    }
  };

  return (
    <section className="min-w-0 overflow-x-clip space-y-4" aria-label="Technician OS">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">บทบาทปัจจุบัน</p>
            <p className="mt-1 text-sm font-bold text-slate-900">{rolePolicy.label}</p>
            <p className="mt-1 text-xs text-slate-600">
              แผนกเริ่มต้น: <strong className="text-slate-800">{departmentFilter}</strong> · โมดูล: {rolePolicy.modules.join(', ')}
            </p>
          </div>
          <div className="flex flex-wrap items-start justify-end gap-3">
            <button
              type="button"
              onClick={() => setToolRequisitionOpen(true)}
              data-testid="tech-os-tool-req-btn"
              className="min-h-[44px] rounded-xl border border-[#0B3D91]/30 bg-blue-50 px-4 text-sm font-bold text-[#0B3D91] shadow-xs hover:bg-blue-100"
            >
              ใบเบิกเครื่องมือ
            </button>
            <button
              type="button"
              onClick={handleEmergencyAlert}
              className="min-h-[44px] rounded-xl bg-rose-600 px-4 text-sm font-black text-white shadow-sm hover:bg-rose-700"
            >
              แจ้งเหตุฉุกเฉินด่วน (SOS / Escalate)
            </button>
            {canUseBillingPayroll && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleIssueInvoice}
                  className="min-h-[44px] rounded-xl bg-[#0B3D91] px-4 text-sm font-bold text-white"
                >
                  ออกใบแจ้งหนี้ (QT/INV) & Export OT
                </button>
                <button
                  type="button"
                  onClick={handleExportOtCsv}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700"
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-4 w-4" />
                    ดาวน์โหลด CSV
                  </span>
                </button>
              </div>
            )}
            <span
              className={`rounded-full px-3 py-1 text-xs font-black ${
                gasMode === 'PROD'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-900'
              }`}
            >
              GAS MODE: {gasMode === 'PROD' ? 'PROD' : 'DEV SANDBOX'}
            </span>
            <div className="max-w-xl text-xs text-slate-600">
              <p className="font-bold text-slate-700">Guardrail</p>
              <p>{rolePolicy.guardrails.join(' · ')}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Department-Specific Quick Actions & SOP Cards */}
      <DepartmentQuickActionsBar
        role={role}
        onAction={handleQuickAction}
        onNotify={onNotify}
      />

      {allowedTabs.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          บทบาทนี้ไม่มีโมดูลที่รองรับใน Technician OS กรุณาใช้เมนูของหน่วยงานที่กำหนด
        </div>
      ) : (
      <div className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2">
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
            className={`min-h-[44px] shrink-0 rounded-xl px-4 text-sm font-bold ${
              activeTab === tab
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      )}

      {allowedTabs.length > 0 && activeTab === 'dashboard' && (
        <div className="space-y-4">
          {/* Phase 3: Role-Based KPI Dashboard with Explicit Formulas */}
          <RoleKpiPanel
            operationalRole={operationalRole}
            isAdmin={isAdmin}
            currentUserName={currentUserName}
            repairs={repairs}
            pmSchedules={pmSchedules}
            products={products}
            transactions={transactions}
            assets={assets}
            measurements={phase2Measurements}
            workflows={workflowOverlays}
            inventoryMovements={inventoryMovements}
          />

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <LayoutDashboard className="h-5 w-5 text-[#0B3D91]" />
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
                        ? 'bg-[#0B3D91] text-white'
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
                <BarChart3 className="h-5 w-5 text-[#0B3D91]" />
                <h3 className="text-sm font-bold text-slate-900">แนวโน้มเหตุการณ์รายวัน</h3>
              </div>
              <div className="mt-4 flex h-48 items-end gap-2" aria-label="กราฟแนวโน้มเหตุการณ์">
                {dashboardMetrics.trend.map((item) => {
                  const max = Math.max(1, ...dashboardMetrics.trend.map((entry) => entry.count));
                  return (
                    <div key={item.date} className="flex h-full flex-1 flex-col justify-end">
                      <div
                        className="min-h-[4px] rounded-t bg-[#0B3D91]"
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

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#0B3D91]" />
            <h2 className="text-base font-bold text-slate-900">QR เครื่องจักร & ประวัติ</h2>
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
              className="min-h-[44px] rounded-xl bg-[#0B3D91] px-4 text-sm font-bold text-white"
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
                    <p>{formatThaiTimestamp(item.recordedAt)}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">ยังไม่มีประวัติตรวจวัดของเครื่องนี้</p>
            )}
          </div>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <PackageSearch className="h-5 w-5 text-[#0B3D91]" />
              <h2 className="text-base font-bold text-slate-900">
                เบิก/คืนอะไหล่ (คลังหลัก · 10_billing_inventory)
              </h2>
            </div>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#0B3D91]">
              Idempotency Protected
            </span>
          </div>
          {canonicalLowStockParts.length > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <p className="font-bold">
                ต้อง Reorder {(Number(canonicalLowStockParts.length) || 0).toLocaleString('th-TH')} รายการ
              </p>
              <ul className="mt-2 list-disc pl-5 text-xs">
                {canonicalLowStockParts.slice(0, 6).map((part) => (
                  <li key={part.partCode}>
                    {part.name} ({part.partCode}) คงเหลือ {(Number(part.stockQty) || 0).toLocaleString('th-TH')} / จุดสั่ง{' '}
                    {(Number(part.reorderPoint) || 0).toLocaleString('th-TH')} {part.unit}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              สต็อกอะไหล่คลังหลักทั้งหมดอยู่เหนือจุดสั่งซื้อ
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-600">
              อะไหล่จากคลังหลัก (ยอดคงเหลือเดียวกับระบบสต็อก)
              <select
                value={selectedPartCode}
                onChange={(event) => setSelectedPartCode(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                {canonicalInventoryParts.map((part) => (
                  <option key={part.partCode} value={part.partCode}>
                    {part.partCode} · {part.name} (เหลือ {(Number(part.stockQty) || 0).toLocaleString('th-TH')} {part.unit})
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              จำนวนที่เบิก / คืน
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
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={inventoryActionBusy}
              onClick={handleConsumePart}
              className="min-h-[44px] flex-1 rounded-xl bg-[#0B3D91] px-4 text-sm font-bold text-white hover:bg-[#1565C0] disabled:opacity-50"
            >
              {inventoryActionBusy ? 'กำลังบันทึก...' : 'เบิกอะไหล่ (ตัดยอดคลังหลัก)'}
            </button>
            <button
              type="button"
              disabled={inventoryActionBusy}
              onClick={() => void handleInventoryMovement('RETURN')}
              className="min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50 px-4 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              คืนอะไหล่เข้าคลัง
            </button>
          </div>
        </article>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#0B3D91]" />
              <h2 className="text-base font-bold text-slate-900">
                Smart LOTO Gate (2 ทางเลือก + นโยบายหัวหน้าช่าง)
              </h2>
            </div>
            {canManageLotoPolicy && (
              <button
                type="button"
                onClick={() => setLotoModalMode('policy')}
                className="min-h-[36px] rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-[#0B3D91] hover:bg-blue-100"
              >
                ตั้งค่านโยบายบังคับ LOTO
              </button>
            )}
          </div>

          {mandatoryMatchedEquipment && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              ⚠ เครื่องจักรกลุ่ม &ldquo;{mandatoryMatchedEquipment}&rdquo; บังคับทำ LOTO อัตโนมัติ (ปิดตัวเลือก &ldquo;ไม่ต้องทำ LOTO&rdquo;)
            </div>
          )}

          <div className="mb-3 flex flex-wrap gap-1.5">
            {mandatoryLotoPolicy.equipmentTypes.map((eq) => (
              <span
                key={eq}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700"
              >
                บังคับ LOTO: {eq}
              </span>
            ))}
          </div>

          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
              smartLotoRecord?.status === 'DEISOLATED_CLOSED'
                ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                : smartLotoRecord?.status === 'LOCKED_IN_PROGRESS'
                  ? 'border border-amber-200 bg-amber-50 text-amber-900'
                  : smartLotoRecord?.status === 'EXEMPT_APPROVED'
                    ? 'border border-blue-200 bg-blue-50 text-[#0B3D91]'
                    : 'border border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {smartLotoRecord?.status === 'DEISOLATED_CLOSED'
              ? `✓ ถอด LOTO และจ่ายไฟกลับแล้ว โดย ${smartLotoRecord.deisolationCheck?.confirmedBy || smartLotoRecord.updatedBy}`
              : smartLotoRecord?.status === 'LOCKED_IN_PROGRESS'
                ? `🔒 ล็อก LOTO อยู่ (ผ่าน Live-Dead-Live แล้ว · ใบอนุญาต: ${smartLotoRecord.startCheck.permitNumber || 'แนบรูปแล้ว'}) — ต้องยืนยันถอด LOTO ก่อนปิดงาน`
                : smartLotoRecord?.status === 'EXEMPT_APPROVED'
                  ? `✓ ประเมินแล้ว: ไม่ต้องทำ LOTO (ผู้ประเมิน: ${smartLotoRecord.startCheck.assessorName}) — บันทึก Audit Log แล้ว`
                  : 'ยังไม่ได้ผ่านด่าน Smart LOTO — ปุ่มเริ่มงานถูกล็อกจนกว่าจะประเมินเสร็จ'}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLotoModalMode('start')}
              className="min-h-[46px] flex-1 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#1565C0]"
            >
              {smartLotoRecord ? 'เปิดดู / ประเมิน Smart LOTO ใหม่' : 'เปิดด่าน Smart LOTO เพื่อเริ่มงาน'}
            </button>

            {smartLotoRecord?.status === 'LOCKED_IN_PROGRESS' && (
              <button
                type="button"
                onClick={() => setLotoModalMode('deisolate')}
                className="min-h-[46px] flex-1 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
              >
                ยืนยันถอด LOTO และจ่ายไฟกลับ
              </button>
            )}
          </div>

          {/* Keep legacy quick status indicator synchronized */}
          {workStarted && (
            <p className="mt-2 text-[11px] font-semibold text-emerald-700">
              ✓ ปลดล็อกเริ่มงานแล้ว ({workOrderCode || reportWorkOrderCode || 'ใบงานปัจจุบัน'}) · บันทึกลงแท็บ 12_safety_measurements_log ผ่าน CoreDataAdapter
            </p>
          )}
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-[#0B3D91]" />
              <h2 className="text-base font-bold text-slate-900">
                Honest Asset Health ({activeHealthAssetId || 'ยังไม่ระบุ Asset ID'})
              </h2>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${honestHealthMeta.badgeClass}`}
            >
              {honestAssetHealth.status}
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-500">คะแนนสุขภาพเครื่องจักรจริง (ห้ามสมมติ 100/100)</p>
            {honestAssetHealth.score === null ? (
              <div className="mt-1">
                <p className="text-xl font-black text-slate-600" data-testid="honest-health-insufficient">
                  INSUFFICIENT_DATA
                </p>
                <p className="mt-1 text-xs text-slate-500">{honestAssetHealth.reason}</p>
              </div>
            ) : (
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <p className={`text-3xl font-black ${honestHealthMeta.scoreClass}`}>
                  {(Number(honestAssetHealth.score) || 0).toLocaleString('th-TH')}/100
                </p>
                <span className="text-xs font-semibold text-slate-500">
                  ข้อมูลครบ {(Number(honestAssetHealth.dataCompletenessPct) || 0).toLocaleString('th-TH')}% ({honestAssetHealth.availableSignals}/3 มิติ)
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500">ค่าตรวจวัด</p>
              <p className="text-sm font-extrabold text-[#0B3D91]">
                {honestAssetHealth.measurementScore === null
                  ? 'N/A'
                  : (Number(honestAssetHealth.measurementScore) || 0).toLocaleString('th-TH')}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500">ประวัติเสีย</p>
              <p className="text-sm font-extrabold text-slate-800">
                {honestAssetHealth.failureHistoryScore === null
                  ? 'N/A'
                  : (Number(honestAssetHealth.failureHistoryScore) || 0).toLocaleString('th-TH')}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-bold text-slate-500">PM Compliance</p>
              <p className="text-sm font-extrabold text-emerald-700">
                {honestAssetHealth.pmComplianceScore === null
                  ? 'N/A'
                  : `${(Number(honestAssetHealth.pmComplianceScore) || 0).toLocaleString('th-TH')}%`}
              </p>
            </div>
          </div>
        </article>
      </div>

      {/* Phase 2: Smart Engineering Measurement (4 Groups + Before/After + SVG Trend Chart) */}
      <SmartMeasurementPanel
        jobId={workOrderCode || reportWorkOrderCode || 'TECH-OS-JOB'}
        assetId={activeHealthAssetId}
        actor={lotoActor}
        onAssetIdChange={(nextId) => {
          setReportAssetCode(nextId);
          setAssetFilter(nextId);
        }}
        onMeasurementSaved={(entry) => {
          setPhase2Measurements((prev) => [entry, ...prev]);
        }}
        onNotify={onNotify}
      />

      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-[#0B3D91]" />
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
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={handleCloseReport} className="min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white">
            สรุปรายงานปิดงาน
          </button>
          <button
            type="button"
            disabled={exportingSummaryPdf}
            onClick={handleExportSummaryPdf}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2 text-sm font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>{exportingSummaryPdf ? 'กำลังสร้างรายงาน PDF...' : 'Export PDF รายงานปิดงาน'}</span>
          </button>
        </div>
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
        <div className="space-y-4">
          {/* Interactive 15-15 Multi-Technician Shift Roster Builder (Unlocked for CHIEF_ENG / MANAGER / ADMIN) */}
          <ShiftRoster1515Board
            department={departmentFilter}
            employees={employees}
            canManageRoster={rolePolicy.canEditShift}
            actorName={currentUserName || rolePolicy.label}
            onAppendShiftAudit={handleAppendRosterAudit}
            onNotify={onNotify}
          />

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-[#0B3D91]" />
                <h2 className="text-base font-bold text-slate-900">ลงเวลาเข้า-ออกกะ & Override Log</h2>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-3">
                <span className="text-xs font-bold text-slate-600">แผนก:</span>
                <select
                  value={departmentFilter}
                  onChange={(event) => setDepartmentFilter(event.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                >
                  {departmentOptions.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-500">
                  Guardrail: ห้ามแก้เวลาเข้า-ออกดิบโดยไม่มี Override Log
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAdminMode((current) => !current)}
                disabled={!rolePolicy.canEditShift}
                className={`min-h-[44px] rounded-xl px-4 text-sm font-bold ${
                  adminMode ? 'bg-rose-600 text-white' : 'border border-slate-300 text-slate-700'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                {adminMode ? 'ปิดโหมด Override เวลา' : 'โหมด Override (ต้องใส่เหตุผล)'}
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
                          entry.checkInAt ? formatThaiTimestamp(entry.checkInAt) : '-'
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
                          entry.checkOutAt ? formatThaiTimestamp(entry.checkOutAt) : '-'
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
                            className="rounded-lg bg-[#0B3D91] px-3 py-2 font-bold text-white disabled:bg-slate-300"
                          >
                            เข้า
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(entry.checkOutAt)}
                            onClick={() => handleClockStart(date, 'out')}
                            className="rounded-lg border border-[#0B3D91] px-3 py-2 font-bold text-[#0B3D91] disabled:border-slate-300 disabled:text-slate-300"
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
            <h3 className="text-sm font-bold text-[#0B3D91]">รายการ PM ประจำวัน (ดึงจากปฏิทินรายเดือน)</h3>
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
              accept=".csv,.xlsx,.xls"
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
                            onChange={(event) => {
                              const raw = event.target.value;
                              if (!raw) {
                                handleAttendanceUpdate(row, { checkInAt: undefined });
                                return;
                              }
                              const parsed = new Date(raw);
                              if (!Number.isNaN(parsed.getTime())) {
                                handleAttendanceUpdate(row, { checkInAt: parsed.toISOString() });
                              }
                            }}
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
                            onChange={(event) => {
                              const raw = event.target.value;
                              if (!raw) {
                                handleAttendanceUpdate(row, { checkOutAt: undefined });
                                return;
                              }
                              const parsed = new Date(raw);
                              if (!Number.isNaN(parsed.getTime())) {
                                handleAttendanceUpdate(row, { checkOutAt: parsed.toISOString() });
                              }
                            }}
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
              <h3 className="text-sm font-bold text-slate-900">
                ประวัติแก้ไขกะ & Override Audit Log (before → after)
              </h3>
              <div className="mt-2 space-y-2">
                {shiftAudits.slice(0, 15).map((audit) => (
                  <div key={audit.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-900">
                        {audit.reason}
                        {audit.targetName ? ` (${audit.targetName})` : ''}
                      </p>
                      <span className="font-mono text-[10px] text-slate-400">
                        {formatThaiTimestamp(audit.editedAt)}
                        {audit.actor ? ` · โดย ${audit.actor}` : ''}
                      </span>
                    </div>
                    <p className="mt-1">{audit.before.date}: เดิม กะ {audit.before.code} / เข้า {audit.before.checkInAt ? formatThaiTimestamp(audit.before.checkInAt) : '-'} / ออก {audit.before.checkOutAt ? formatThaiTimestamp(audit.before.checkOutAt) : '-'}</p>
                    <p className="font-semibold text-[#0B3D91]">→ ใหม่ กะ {audit.after.code} / เข้า {audit.after.checkInAt ? formatThaiTimestamp(audit.after.checkInAt) : '-'} / ออก {audit.after.checkOutAt ? formatThaiTimestamp(audit.after.checkOutAt) : '-'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
        </div>
      )}

      {allowedTabs.length > 0 && activeTab === 'pm' && (
        <MonthlyPmBoard
          departmentFilter={departmentFilter}
          departmentOptions={departmentOptions}
          items={departmentPmPlan}
          canEditPmFrequency={rolePolicy.canEditPmFrequency}
          canCheckPm={rolePolicy.canCheckPm}
          onSelectDepartment={setDepartmentFilter}
          onAddPmItem={handleAddPmItem}
          onUpdatePmFrequency={handlePmFrequency}
          onSavePmDayChecklist={handleSavePmDayChecklist}
          onRestoreDepartmentSeeds={handleRestoreDepartmentSeeds}
        />
      )}

      {lotoModalMode && (
        <SmartLotoGateModal
          mode={lotoModalMode}
          jobId={workOrderCode || reportWorkOrderCode || 'TECH-OS-JOB'}
          assetId={reportAssetCode || assetCode || assetFilter || ''}
          assetName={reportAssetCode || assetCode || assetFilter || ''}
          existingRecord={smartLotoRecord}
          mandatoryPolicy={mandatoryLotoPolicy}
          mandatoryPolicyMatched={mandatoryMatchedEquipment}
          currentUserName={currentUserName || 'เจ้าหน้าที่ช่าง'}
          canManagePolicy={canManageLotoPolicy}
          onClose={() => setLotoModalMode(null)}
          onConfirmStart={handleConfirmSmartLotoStart}
          onConfirmDeisolation={handleConfirmSmartLotoDeisolation}
          onSavePolicy={handleSaveMandatoryPolicy}
        />
      )}

      <ToolRequisitionModal
        open={toolRequisitionOpen}
        onClose={() => setToolRequisitionOpen(false)}
        authToken={authToken}
        activeUserName={currentUserName || rolePolicy.label}
        activeUserDepartment={departmentFilter || ''}
        activeUserRole={role}
        defaultJobOrBuilding={workOrderCode || reportWorkOrderCode || departmentFilter || ''}
        repairs={repairs}
        employees={employees}
        assets={assets}
        products={products}
        onNotify={onNotify}
      />
    </section>
  );
}

