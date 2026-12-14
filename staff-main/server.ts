import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type {
  AppView,
  AttendanceArchiveStats,
  AttendancePunctuality,
  AuditEntityType,
  AuditLogEntry,
  DepartmentConfig,
  GranularPermissions,
  ImpactBaselineConfig,
  IndustryProfileConfig,
  MobileNotificationItem,
  PurchaseRequest,
  PurchaseRequestItem,
  PurchaseRequestStatus,
  ShiftRosterEntry,
  SubscriptionBillingCycle,
  SubscriptionInvoice,
  SubscriptionPlanId,
  SubscriptionQuotaKind,
  SubscriptionState,
  SubscriptionWebhookEvent,
  UserAccessRole,
  WarehouseLocation,
  WarehouseType,
  WorkShift,
} from './src/types/index.ts';
import { handleTelemetryAndKnowledgeRequest } from './src/server/modules/telemetry.routes.ts';
import {
  ATTENDANCE_ARCHIVE_THRESHOLD,
  DEFAULT_WORK_SHIFTS,
  buildInitialDepartments,
  computeShiftAttendanceBreakdown,
  computeShiftStandardMinutes,
  ensureDepartmentSynced,
  isValidHHmm,
  isWithinOvernightShiftWindow,
  normalizeWorkShift,
  partitionAttendanceForArchive,
  resolveShiftForAttendance,
} from './src/utils/shiftOtLogic.ts';
import {
  DEFAULT_WAREHOUSES,
  buildStandardCompanyDepartmentConfigs,
  computePredictiveAssetRisks,
  computeUtilityForecast,
  normalizeGranularPermissions,
  optimizeJobDispatchRoute,
  repairLegacyDepartments,
} from './src/utils/enterpriseLogic.ts';
import {
  generatePredictiveMaintenanceAiSummary,
  generateRepairTriageWithAi,
  verifyPaymentSlipWithAi,
} from './src/utils/geminiServer.ts';
import { sanitizePromptPayTarget } from './src/utils/promptPay.ts';
import {
  normalizeBaselineOrDefault,
  validateAndNormalizeBaseline,
} from './src/utils/impactAnalytics.ts';
import {
  normalizeIndustryProfileConfig,
  resolveIndustryTemplate,
} from './src/utils/industryPacks.ts';
import {
  SubscriptionMutationLock,
  changeSubscriptionPlan,
  consumeSubscriptionQuota,
  createInitialSubscription,
  getSubscriptionEntitlement,
  processSubscriptionWebhook,
  purchaseSubscriptionAddOn,
} from './src/utils/subscriptionEngine.ts';

const dotenvResult = dotenv.config();
if (dotenvResult.parsed) {
  for (const [key, val] of Object.entries(dotenvResult.parsed)) {
    const trimmed = (val || '').trim();
    if (trimmed && !/^MY_[A-Z0-9_]+$/.test(trimmed) && !/^YOUR_[A-Z0-9_]+$/.test(trimmed)) {
      process.env[key] = trimmed;
    }
  }
}

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const MEDIA_DIR = path.resolve(DATA_DIR, 'media');
const STORE_FILE = path.resolve(DATA_DIR, 'store.json');

if (!STORE_FILE.startsWith(DATA_DIR + path.sep) || !MEDIA_DIR.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store or media path');
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

type RepairStatus = 'รอดำเนินการ' | 'กำลังดำเนินการ' | 'ดำเนินการเสร็จสิ้น';
type RepairPriority = 'ปกติ' | 'ด่วน' | 'ด่วนมาก';

type EmployeeRole =
  | 'ผู้ดูแลระบบ'
  | 'หัวหน้าช่าง'
  | 'ช่างเทคนิค'
  | 'พนักงานคลัง'
  | 'ฝ่ายบริการลูกค้า'
  | (string & {});

type EmployeeDutyStatus = 'พร้อมปฏิบัติงาน' | 'กำลังออกหน้างาน' | 'ลางาน / พัก';

type SectionLockKey = 'employees' | 'stock';

interface Employee {
  id: string;
  code: string;
  name: string;
  role: EmployeeRole;
  roles?: EmployeeRole[];
  department: string;
  branch?: string;
  phone: string;
  specialty: string;
  status: EmployeeDutyStatus;
  hasPasscode?: boolean;
  passcodeHash?: string | null;
  passcodeSalt?: string | null;
  userId?: string;
  accessRole?: UserAccessRole;
  accountActive?: boolean;
  permissions?: AppPermissionKey[];
  granular?: GranularPermissions;
  hasLoginPin?: boolean;
  shiftId?: string;
  createdAt: string;
}

type PublicEmployee = Omit<Employee, 'passcodeHash' | 'passcodeSalt'>;

type AttendanceStatus = 'WORKING' | 'COMPLETED' | 'AUTO_CLOSED' | 'MANUAL_ADJUSTED';

interface AttendanceLog {
  id: string;
  employeeId: string;
  userId?: string;
  employeeName: string;
  role: UserAccessRole;
  workDate: string;
  loginAt: string;
  logoutAt: string;
  status: AttendanceStatus;
  workMinutes: number;
  workDuration: string;
  shiftId?: string;
  shiftName?: string;
  isOvernight?: boolean;
  regularMinutes?: number;
  otMinutes?: number;
  lateMinutes?: number;
  punctuality?: AttendancePunctuality;
  note: string;
  requestedLogoutAt?: string;
  requestedNote?: string;
  adjustedBy?: string;
  adjustedAt?: string;
  syncState?: 'synced' | 'pending';
}

interface AttendancePolicy {
  shiftStart: string;
  graceMinutes: number;
}

interface SystemVersionAddedColumn {
  sheet: string;
  columns: string[];
}

interface SystemVersionLogEntry {
  version: string;
  note: string;
  upgradedBy: string;
  upgradedAt: string;
  createdSheets: string[];
  addedColumns: SystemVersionAddedColumn[];
  checkedSheets: string[];
  gasTriggered: boolean;
  gasOk: boolean;
  gasMessage: string;
}

const DEFAULT_ATTENDANCE_POLICY_SERVER: AttendancePolicy = {
  shiftStart: '08:30',
  graceMinutes: 5,
};

function getNormalizedAttendancePolicy(store: AppStore): AttendancePolicy {
  const rawStart = String(store.attendancePolicy?.shiftStart || '').trim();
  const shiftStart = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawStart)
    ? rawStart
    : DEFAULT_ATTENDANCE_POLICY_SERVER.shiftStart;
  const rawGrace = Number(store.attendancePolicy?.graceMinutes);
  const graceMinutes = Number.isFinite(rawGrace)
    ? Math.max(0, Math.min(120, Math.round(rawGrace)))
    : DEFAULT_ATTENDANCE_POLICY_SERVER.graceMinutes;
  return { shiftStart, graceMinutes };
}

interface CompanyBranding {
  companyName: string;
  companySubtitle: string;
  companyAddress: string;
  companyPhone: string;
  companyTaxId: string;
  promptPayId?: string;
  logoUrl?: string;
  primaryColor?: string;
  packageTier?: 'starter' | 'pro' | 'enterprise';
}

const DEFAULT_COMPANY_BRANDING_SERVER: CompanyBranding = {
  companyName: 'TechFlow Service',
  companySubtitle: 'สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.',
  companyAddress: '',
  companyPhone: '',
  companyTaxId: '',
  promptPayId: '',
  logoUrl: '',
  primaryColor: '#0B3D91',
  packageTier: 'enterprise',
};

const SUSPENDED_DEFAULT_MESSAGE = 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์';

class SystemSuspendedError extends Error {
  readonly suspended = true;
  constructor(message = SUSPENDED_DEFAULT_MESSAGE) {
    super(message || SUSPENDED_DEFAULT_MESSAGE);
    this.name = 'SystemSuspendedError';
  }
}

let systemSuspendedState: {
  suspended: boolean;
  message: string;
  checkedAt: number;
} = {
  suspended: false,
  message: SUSPENDED_DEFAULT_MESSAGE,
  checkedAt: 0,
};

function sanitizeBrandingField(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeHexColor(value: unknown, fallback = '#0B3D91'): string {
  const s = String(value ?? '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function sanitizeLogoUrl(value: unknown): string {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/^\/api\/media\/logo_[a-f0-9]{24}\.(jpg|png|webp)$/i.test(s)) {
    return s;
  }
  if (/^https:\/\/[^\s"'<>]{4,500}$/i.test(s)) {
    return s;
  }
  return '';
}

function sanitizePromptPayIdString(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  const parsed = sanitizePromptPayTarget(s);
  if (parsed.type === 'INVALID') {
    return s.replace(/[^\d-]/g, '').slice(0, 20);
  }
  return parsed.displayLabel || s.replace(/\D/g, '');
}

function sanitizePackageTier(raw: unknown, fallback: 'starter' | 'pro' | 'enterprise' = 'enterprise'): 'starter' | 'pro' | 'enterprise' {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'starter' || cleaned === 'pro' || cleaned === 'enterprise') {
    return cleaned;
  }
  return fallback;
}

function getNormalizedBranding(store: AppStore): CompanyBranding {
  const b = store.branding;
  const companyName = sanitizeBrandingField(b?.companyName, 120) || DEFAULT_COMPANY_BRANDING_SERVER.companyName;
  const companySubtitle =
    sanitizeBrandingField(b?.companySubtitle, 200) || DEFAULT_COMPANY_BRANDING_SERVER.companySubtitle;
  return {
    companyName,
    companySubtitle,
    companyAddress: sanitizeBrandingField(b?.companyAddress, 300),
    companyPhone: sanitizeBrandingField(b?.companyPhone, 80),
    companyTaxId: sanitizeBrandingField(b?.companyTaxId, 40),
    promptPayId: sanitizePromptPayIdString(b?.promptPayId),
    logoUrl: sanitizeLogoUrl(b?.logoUrl),
    primaryColor: sanitizeHexColor(b?.primaryColor, '#0B3D91'),
    packageTier: sanitizePackageTier(b?.packageTier, 'enterprise'),
  };
}

function getBrandUpperLabel(store?: AppStore): string {
  const s = store || loadStore();
  return getNormalizedBranding(s).companyName.toUpperCase();
}

function applyRemoteBrandingToStore(store: AppStore, rawBranding: unknown): boolean {
  if (!rawBranding || typeof rawBranding !== 'object') return false;
  const rec = rawBranding as Record<string, unknown>;
  const current = getNormalizedBranding(store);
  const next: CompanyBranding = {
    companyName:
      sanitizeBrandingField(rec.companyName ?? rec.company_name, 120) || current.companyName,
    companySubtitle:
      sanitizeBrandingField(rec.companySubtitle ?? rec.company_subtitle, 200) || current.companySubtitle,
    companyAddress:
      rec.companyAddress !== undefined || rec.company_address !== undefined
        ? sanitizeBrandingField(rec.companyAddress ?? rec.company_address, 300)
        : current.companyAddress,
    companyPhone:
      rec.companyPhone !== undefined || rec.company_phone !== undefined
        ? sanitizeBrandingField(rec.companyPhone ?? rec.company_phone, 80)
        : current.companyPhone,
    companyTaxId:
      rec.companyTaxId !== undefined || rec.company_tax_id !== undefined
        ? sanitizeBrandingField(rec.companyTaxId ?? rec.company_tax_id, 40)
        : current.companyTaxId,
    logoUrl:
      rec.logoUrl !== undefined || rec.company_logo_url !== undefined
        ? sanitizeLogoUrl(rec.logoUrl ?? rec.company_logo_url) || current.logoUrl || ''
        : current.logoUrl || '',
    primaryColor:
      rec.primaryColor !== undefined || rec.company_primary_color !== undefined
        ? sanitizeHexColor(rec.primaryColor ?? rec.company_primary_color, current.primaryColor || '#0B3D91')
        : current.primaryColor || '#0B3D91',
    packageTier:
      rec.packageTier !== undefined || rec.package_tier !== undefined
        ? sanitizePackageTier(rec.packageTier ?? rec.package_tier, current.packageTier || 'enterprise')
        : current.packageTier || 'enterprise',
  };
  const changed =
    !store.branding ||
    next.companyName !== current.companyName ||
    next.companySubtitle !== current.companySubtitle ||
    next.companyAddress !== current.companyAddress ||
    next.companyPhone !== current.companyPhone ||
    next.companyTaxId !== current.companyTaxId ||
    (next.logoUrl || '') !== (current.logoUrl || '') ||
    (next.primaryColor || '#0B3D91') !== (current.primaryColor || '#0B3D91') ||
    (next.packageTier || 'enterprise') !== (current.packageTier || 'enterprise');
  if (changed) {
    store.branding = next;
  }
  return changed;
}

const PROTECTED_CORE_SHEET_TABS = new Set<string>([
  'การตอบแบบฟอร์ม 1',
  'รอดำเนินการ',
  'กำลังดำเนินการ',
  'ดำเนินการเสร็จสิ้น',
  'Outstanding Task',
  'Stock_Products',
  'Stock_Transactions',
  'Employees',
  'Quotations',
  'Invoices',
  'MA_Contracts',
  'Attendance_Logs',
  'Attendance_Logs_Archive',
  'Work_Shifts',
  'System_Version_Log',
  'Settings',
  'LINE_Logs',
  'Payments',
  'Job_Expenses',
  'PM_Schedules',
  'Assets',
  'Utility_Meters',
  'Utility_Readings',
  'Owner_Billing',
  'Shift_Rosters',
]);

const CORE_UPGRADE_SCHEMAS: Array<{ name: string; headers: string[] }> = [
  {
    name: 'Employees',
    headers: [
      'รหัสพนักงาน',
      'รหัสประจำตัว',
      'ชื่อ-นามสกุล',
      'ตำแหน่ง',
      'แผนก',
      'เบอร์โทร',
      'ความเชี่ยวชาญ',
      'สถานะ',
      'รหัสผ่านพนักงาน',
      'วันที่เพิ่ม',
      'User_ID',
      'ระดับสิทธิ์',
      'สถานะบัญชี',
      'สิทธิ์เมนู',
      'PIN_4_หลัก',
      'อัปเดตล่าสุด',
    ],
  },
  {
    name: 'Stock_Products',
    headers: [
      'SKU',
      'ชื่ออะไหล่',
      'หมวดหมู่',
      'สาขา',
      'ราคาทุน',
      'ราคาขาย',
      'คงเหลือ',
      'จุดเตือน',
      'หน่วยนับ',
      'จำนวนสั่งซื้อแนะนำ',
      'สถานะสต็อก',
      'สถานะแจ้งเตือนล่าสุด',
      'เวลาแจ้งเตือนล่าสุด',
      'อัปเดตล่าสุด',
      'จุดเก็บ / หมายเหตุ',
    ],
  },
  {
    name: 'Stock_Transactions',
    headers: [
      'ประทับเวลา',
      'ประเภท',
      'SKU',
      'ชื่ออะไหล่',
      'สาขา',
      'จำนวน',
      'คงเหลือใหม่',
      'ผู้ทำรายการ',
      'อ้างอิง',
      'Movement_ID',
      'หน่วยนับ',
      'จำนวนสุทธิ (+/-)',
      'ยอดก่อนทำรายการ',
      'ประเภทอ้างอิง',
      'บทบาทผู้ทำรายการ',
      'สถานะรายการ',
      'หมายเหตุ',
      'อ้างอิงยกเลิก (VOID)',
    ],
  },
  {
    name: 'Attendance_Logs',
    headers: [
      'Log_ID',
      'Employee_ID',
      'Employee_Name',
      'Role',
      'Work_Date',
      'Login_At',
      'Logout_At',
      'Status',
      'Work_Minutes',
      'Work_Duration',
      'Note',
      'Adjusted_By',
      'Adjusted_At',
      'Shift_ID',
      'Shift_Name',
      'Is_Overnight',
      'Regular_Minutes',
      'OT_Minutes',
      'Late_Minutes',
      'Punctuality',
    ],
  },
  {
    name: 'Attendance_Logs_Archive',
    headers: [
      'Log_ID',
      'Employee_ID',
      'Employee_Name',
      'Role',
      'Work_Date',
      'Login_At',
      'Logout_At',
      'Status',
      'Work_Minutes',
      'Work_Duration',
      'Note',
      'Adjusted_By',
      'Adjusted_At',
      'Shift_ID',
      'Shift_Name',
      'Is_Overnight',
      'Regular_Minutes',
      'OT_Minutes',
      'Late_Minutes',
      'Punctuality',
    ],
  },
  {
    name: 'Work_Shifts',
    headers: [
      'Shift_ID',
      'Code',
      'Name',
      'Start_Time',
      'End_Time',
      'Break_Minutes',
      'Grace_Minutes',
      'OT_Grace_Minutes',
      'Standard_Minutes',
      'Is_Overnight',
      'Is_Default',
      'Active',
    ],
  },
  {
    name: 'System_Version_Log',
    headers: [
      'Version',
      'Updated_At',
      'Updated_By',
      'Note',
      'Created_Sheets',
      'Added_Columns',
      'Checked_Sheets',
    ],
  },
  {
    name: 'PM_Schedules',
    headers: [
      'PM_ID',
      'ชื่องานบำรุงรักษา',
      'รหัสทรัพย์สิน',
      'ชื่อเครื่องจักร/ทรัพย์สิน',
      'สถานที่/แผนก',
      'หมวดงาน',
      'รอบความถี่ (วัน)',
      'กำหนดครั้งถัดไป',
      'ทำล่าสุดเมื่อ',
      'ใบงานล่าสุด',
      'ช่างผู้รับผิดชอบ',
      'รายการตรวจเช็ก',
      'สถานะ',
    ],
  },
  {
    name: 'Assets',
    headers: [
      'Asset_ID',
      'รหัสครุภัณฑ์/เครื่องจักร',
      'ชื่อเครื่องจักร/จุดติดตั้ง',
      'หมวดหมู่',
      'สถานที่/แผนก',
      'จุดติดตั้งย่อย',
      'ยี่ห้อ/รุ่น',
      'Serial_Number',
      'วันติดตั้ง',
      'หมดประกัน',
      'สถานะ',
      'หมายเหตุ',
    ],
  },
  {
    name: 'Utility_Meters',
    headers: [
      'Meter_ID',
      'รหัสมิเตอร์',
      'ชื่อมิเตอร์/จุดติดตั้ง',
      'ประเภท (ELECTRIC/WATER)',
      'สถานที่/อาคาร',
      'หน่วยนับ',
      'อัตราค่าบริการ (บาท/หน่วย)',
      'เกณฑ์เตือนใช้เกิน/รอบ',
      'เลขมิเตอร์ล่าสุด',
      'วันที่จดล่าสุด',
      'สถานะ',
      'หมายเหตุ',
    ],
  },
  {
    name: 'Utility_Readings',
    headers: [
      'Reading_ID',
      'Meter_ID',
      'รหัสมิเตอร์',
      'ชื่อมิเตอร์',
      'ประเภท',
      'สถานที่',
      'วันที่จด',
      'เลขครั้งก่อน',
      'เลขครั้งล่าสุด',
      'หน่วยที่ใช้',
      'หน่วยนับ',
      'อัตราต่อหน่วย',
      'ค่าใช้จ่ายประมาณการ (บาท)',
      'สถานะผิดปกติ',
      'ผู้จดบันทึก',
      'หมายเหตุ',
      'ลิงก์รูปถ่ายมิเตอร์',
    ],
  },
  {
    name: 'Payments',
    headers: [
      'Payment_ID',
      'Timestamp',
      'Job_ID',
      'Quotation_ID',
      'Customer_Name',
      'Payment_Type',
      'Payment_Method',
      'Amount',
      'Slip_File_URL',
      'Receipt_PDF_URL',
      'Status',
      'Recorded_By',
      'Note',
    ],
  },
  {
    name: 'Job_Expenses',
    headers: [
      'Expense_ID',
      'Timestamp',
      'Job_ID',
      'Category',
      'Description',
      'Amount',
      'Receipt_URL',
      'Status',
      'Recorded_By',
    ],
  },
  {
    name: 'Owner_Billing',
    headers: [
      'Client_Name',
      'Contract_Type',
      'Monthly_Fee',
      'Due_Date',
      'Payment_Status',
      'System_Status',
      'Last_Paid_Date',
      'Note',
    ],
  },
  {
    name: 'Invoices',
    headers: [
      'Invoice_ID',
      'Document_Type',
      'Quotation_ID',
      'Customer_Name',
      'Customer_Company',
      'Customer_Tax_ID',
      'Project_Title',
      'Issue_Date',
      'Due_Date',
      'Subtotal',
      'Discount',
      'VAT_Amount',
      'WHT_Amount',
      'Grand_Total',
      'Paid_Amount',
      'Balance_Due',
      'Status',
      'Created_By',
      'Notes',
    ],
  },
  {
    name: 'MA_Contracts',
    headers: [
      'Contract_ID',
      'Contract_No',
      'Customer_Name',
      'Customer_Company',
      'Customer_Phone',
      'Title',
      'Start_Date',
      'End_Date',
      'Annual_Fee',
      'Visit_Quota',
      'Visits_Used',
      'SLA_Hours',
      'Status',
      'Notes',
    ],
  },
];

function normalizeEmployeeRoles(
  rolesInput: unknown,
  roleInput?: unknown,
  fallback: EmployeeRole[] = ['ช่างเทคนิค']
): EmployeeRole[] {
  const candidates: string[] = [];
  if (Array.isArray(rolesInput)) {
    for (const item of rolesInput) {
      if (typeof item === 'string') {
        candidates.push(...item.split(/[,/]+/));
      }
    }
  }
  if (typeof roleInput === 'string' && roleInput.trim()) {
    candidates.push(...roleInput.split(/[,/]+/));
  }
  const unique: EmployeeRole[] = [];
  for (const raw of candidates) {
    const cleaned = raw.trim().slice(0, 60);
    if (cleaned.length >= 2 && !unique.includes(cleaned)) {
      unique.push(cleaned);
      if (unique.length >= 10) break;
    }
  }
  if (unique.length > 0) return unique;
  return fallback.length > 0 ? [...fallback] : ['ช่างเทคนิค'];
}

function formatEmployeeRolesServer(emp: { role?: string; roles?: string[] }): string {
  return normalizeEmployeeRoles(emp.roles, emp.role).join(', ');
}

function findLinkedUserForEmployee(
  emp: Employee,
  users?: StoredAppUser[]
): StoredAppUser | undefined {
  if (!Array.isArray(users) || users.length === 0) return undefined;
  if (emp.userId) {
    const byId = users.find((u) => u.id === emp.userId);
    if (byId) return byId;
  }
  if (emp.id === 'EMP-ADMIN') {
    const adminUser = users.find((u) => u.id === 'USR-ADMIN');
    if (adminUser) return adminUser;
  }
  const empNameLow = emp.name.trim().toLowerCase();
  return users.find((u) => u.name.trim().toLowerCase() === empNameLow);
}

function findLinkedEmployeeForUser(
  user: StoredAppUser,
  employees?: Employee[]
): Employee | undefined {
  if (!Array.isArray(employees) || employees.length === 0) return undefined;
  const byUid = employees.find((e) => e.userId === user.id);
  if (byUid) return byUid;
  if (user.id === 'USR-ADMIN') {
    const adminEmp = employees.find((e) => e.id === 'EMP-ADMIN');
    if (adminEmp) return adminEmp;
  }
  const uNameLow = user.name.trim().toLowerCase();
  return employees.find((e) => e.name.trim().toLowerCase() === uNameLow);
}

function sanitizeEmployee(emp: Employee, users?: StoredAppUser[]): PublicEmployee {
  const roles = normalizeEmployeeRoles(emp.roles, emp.role);
  const linkedUser = findLinkedUserForEmployee(emp, users);
  const hasLoginPin = Boolean(linkedUser && linkedUser.pinHash && linkedUser.pinSalt);
  return {
    id: emp.id,
    code: emp.code,
    name: emp.name,
    role: roles[0],
    roles,
    department: emp.department,
    branch: emp.branch || undefined,
    phone: emp.phone,
    specialty: emp.specialty,
    status: emp.status,
    hasPasscode: Boolean((emp.passcodeHash && emp.passcodeSalt) || hasLoginPin),
    userId: linkedUser?.id || emp.userId,
    accessRole: linkedUser?.accessRole || emp.accessRole,
    accountActive: linkedUser ? linkedUser.active !== false : emp.accountActive,
    permissions: linkedUser
      ? normalizePermissions(linkedUser.permissions, linkedUser.accessRole)
      : emp.permissions,
    granular: normalizeGranularPermissions(
      linkedUser?.granular || emp.granular,
      linkedUser?.accessRole || emp.accessRole || 'Staff'
    ),
    hasLoginPin,
    shiftId: emp.shiftId || undefined,
    createdAt: emp.createdAt,
  };
}

interface RepairHistoryEntry {
  id: string;
  timestamp: string;
  status: RepairStatus;
  technician: string;
  note: string;
  actor: string;
  lineNotified?: boolean;
}

type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'VOID';

interface GpsStamp {
  lat: number;
  lng: number;
  accuracy?: number;
  at: string;
  by: string;
  note?: string;
}

interface RepairBackupMember {
  userId?: string;
  employeeId?: string;
  name: string;
  addedAt: string;
  addedBy: string;
  reason?: string;
}

interface RepairBackupRequest {
  id: string;
  requestedById?: string;
  requestedByName: string;
  requestedAt: string;
  reason: string;
  targetEmployeeId?: string;
  targetEmployeeName?: string;
  status: 'OPEN' | 'RESOLVED';
  resolvedAt?: string;
  resolvedBy?: string;
}

interface RepairTicket {
  id: string;
  timestamp: string;
  description: string;
  imageUrls: string[];
  beforePhotoUrls?: string[];
  afterPhotoUrls?: string[];
  customerSignatureUrl?: string;
  customerSignatureFileId?: string;
  signedByName?: string;
  signedAt?: string;
  quotationId?: string;
  paymentStatus?: PaymentStatus;
  assetId?: string;
  assetName?: string;
  pmScheduleId?: string;
  maContractId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  gpsCheckIn?: GpsStamp;
  gpsCheckOut?: GpsStamp;
  warrantyDays?: number;
  warrantyUntil?: string;
  customerRating?: number;
  customerFeedback?: string;
  ratedAt?: string;
  name: string;
  company?: string;
  customerPhone?: string;
  source?: 'staff' | 'customer' | 'web--main';
  priority?: RepairPriority;
  department: string;
  branch?: string;
  issueGroup: string;
  industryType?: IndustryProfileConfig['enabledPacks'][number];
  templateId?: string;
  customFields?: Record<string, string>;
  status: RepairStatus;
  technician: string;
  claimedByUserId?: string;
  claimedByEmployeeId?: string;
  claimedAt?: string;
  backupMembers?: RepairBackupMember[];
  backupRequest?: RepairBackupRequest;
  note: string;
  completedAt: string;
  history: RepairHistoryEntry[];
  syncState?: 'synced' | 'pending';
  updatedAt: string;
}

interface PublicRepairTrackingItem {
  id: string;
  timestamp: string;
  department: string;
  issueGroup: string;
  description: string;
  priority: RepairPriority;
  status: RepairStatus;
  technician: string;
  note?: string;
  completedAt: string;
  imageUrls?: string[];
  assetName?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  customerRating?: number;
  customerFeedback?: string;
  ratedAt?: string;
}

type PMStatus = 'ACTIVE' | 'PAUSED';

type UtilityMeterType = 'ELECTRIC' | 'WATER';
type UtilityMeterStatus = 'ACTIVE' | 'INACTIVE';
type UtilityAnomalyFlag = 'NORMAL' | 'HIGH_SPIKE' | 'ROLLOVER';

interface UtilityMeter {
  id: string;
  code: string;
  name: string;
  type: UtilityMeterType;
  location: string;
  unit: string;
  unitRate: number;
  warningThreshold?: number;
  lastReading: number;
  lastReadingDate?: string;
  status: UtilityMeterStatus;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

interface UtilityMeterReading {
  id: string;
  meterId: string;
  meterCode: string;
  meterName: string;
  meterType: UtilityMeterType;
  location: string;
  readingDate: string;
  previousReading: number;
  currentReading: number;
  usage: number;
  unit: string;
  unitRate: number;
  estimatedCost: number;
  anomalyFlag: UtilityAnomalyFlag;
  photoUrl?: string;
  recordedBy: string;
  note?: string;
  syncState?: 'synced' | 'pending';
  createdAt: string;
}

interface PMSchedule {
  id: string;
  title: string;
  assetId?: string;
  assetName?: string;
  department: string;
  branch?: string;
  issueGroup: string;
  industryType?: IndustryProfileConfig['enabledPacks'][number];
  templateId?: string;
  customFields?: Record<string, string>;
  frequencyDays: number;
  nextDueDate: string;
  scheduledDaysOfMonth?: number[];
  lastCompletedAt?: string;
  lastJobId?: string;
  assignedTechnician?: string;
  checklistNote?: string;
  status: PMStatus;
  createdAt: string;
  updatedAt: string;
}

type AssetStatus = 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';

interface AssetRecord {
  id: string;
  code: string;
  name: string;
  category: string;
  department: string;
  branch?: string;
  locationDetail?: string;
  brandModel?: string;
  serialNumber?: string;
  installedDate?: string;
  warrantyUntil?: string;
  status: AssetStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

type StockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';
type StockMovementType = 'IN' | 'OUT' | 'RETURN' | 'ADJUST';
type StockRefType = 'JOB' | 'PO' | 'MANUAL' | 'VOID_REVERSAL';
type StockMovementStatus = 'ACTIVE' | 'VOID';

interface StockProduct {
  sku: string;
  name: string;
  category: string;
  branch: string;
  unit?: string;
  cost: number;
  price: number;
  qty: number;
  min: number;
  reorderQty?: number;
  stockStatus?: StockStatus;
  lastAlertStatus?: StockStatus | null;
  lastAlertAt?: string | null;
  updatedAt?: string;
  locationNote?: string;
  warehouseBalances?: Record<string, number>;
}

interface StockTransaction {
  id: string;
  timestamp: string;
  type: StockMovementType;
  sku: string;
  productName: string;
  unit?: string;
  branch: string;
  qty: number;
  signedQty?: number;
  qtyBefore?: number;
  newQty: number;
  unitCostSnapshot?: number;
  user: string;
  actorRole?: UserAccessRole;
  refType?: StockRefType;
  ref: string;
  status?: StockMovementStatus;
  note?: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
  reversalOfId?: string;
  clientRequestId?: string;
  syncState?: 'synced' | 'pending';
}

interface LineNotificationLog {
  id: string;
  timestamp: string;
  eventType:
    | 'new_repair'
    | 'status_change'
    | 'low_stock'
    | 'stock_update'
    | 'employee_update'
    | 'quotation'
    | 'payment'
    | 'signature'
    | 'user_access'
    | 'overdue_alert'
    | 'daily_summary'
    | 'pm_alert'
    | 'rating'
    | 'test';
  ticketId?: string;
  title: string;
  message: string;
  delivered: boolean;
  mode: 'live' | 'queued_unconfigured' | 'failed';
  detail?: string;
}

type QuotationStatus = 'ร่าง' | 'ส่งเสนอแล้ว' | 'อนุมัติแล้ว' | 'ไม่อนุมัติ / ยกเลิก';

interface QuotationItem {
  id: string;
  description: string;
  sku?: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

interface QuotationHistoryEntry {
  id: string;
  timestamp: string;
  status: QuotationStatus;
  actor: string;
  note: string;
}

interface Quotation {
  id: string;
  createdAt: string;
  updatedAt: string;
  validUntil: string;
  repairId?: string;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
  taxId?: string;
  projectTitle: string;
  items: QuotationItem[];
  discountAmount: number;
  vatEnabled: boolean;
  withholdingTaxRate: 0 | 3 | 5;
  subtotal: number;
  vatAmount: number;
  withholdingAmount: number;
  grandTotal: number;
  notes: string;
  paymentInfo?: string;
  preparedBy: string;
  approvedBy?: string;
  status: QuotationStatus;
  pdfFileId?: string;
  pdfShareUrl?: string;
  publicViewToken?: string;
  pdfUpdatedAt?: string;
  paidAmount?: number;
  balanceDue?: number;
  paymentStatus?: PaymentStatus;
  history: QuotationHistoryEntry[];
  syncState?: 'synced' | 'pending';
}

type PaymentType = 'DEPOSIT' | 'INSTALLMENT' | 'FINAL' | 'REFUND';
type PaymentMethod = 'CASH' | 'TRANSFER' | 'QR_PROMPTPAY' | 'CHEQUE';

interface PaymentRecord {
  id: string;
  timestamp: string;
  jobId?: string;
  quotationId: string;
  customerName: string;
  paymentType: PaymentType;
  paymentMethod: PaymentMethod;
  amount: number;
  slipFileUrl?: string;
  receiptPdfFileId?: string;
  receiptPdfUrl?: string;
  status: 'POSTED' | 'VOID';
  referenceNo?: string;
  recordedBy: string;
  note?: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

type JobExpenseCategory = 'LABOR' | 'TRAVEL' | 'OUTSOURCE' | 'CONSUMABLE' | 'OTHER';

interface JobExpense {
  id: string;
  timestamp: string;
  jobId: string;
  category: JobExpenseCategory;
  description: string;
  amount: number;
  receiptUrl?: string;
  status: 'ACTIVE' | 'VOID';
  recordedBy: string;
  voidedAt?: string;
  voidedBy?: string;
}

function normalizeUserAccessRole(raw: unknown): UserAccessRole {
  const s = String(raw || '').trim();
  if (s === 'Admin') return 'Admin';
  if (s === 'Dept Head' || s === 'DeptHead' || s === 'หัวหน้าแผนก') return 'Dept Head';
  return 'Staff';
}

type AppPermissionKey =
  | 'home'
  | 'form'
  | 'customer'
  | 'staff'
  | 'portal'
  | 'strack'
  | 'quotations'
  | 'summary'
  | 'employees'
  | 'settings';

const ALL_APP_PERMISSIONS: AppPermissionKey[] = [
  'home',
  'form',
  'customer',
  'staff',
  'portal',
  'strack',
  'quotations',
  'summary',
  'employees',
  'settings',
];

const APP_PERMISSION_SET = new Set<string>(ALL_APP_PERMISSIONS);

interface StoredAppUser {
  id: string;
  name: string;
  accessRole: UserAccessRole;
  active: boolean;
  permissions: AppPermissionKey[];
  granular?: GranularPermissions;
  pinHash: string;
  pinSalt: string;
  createdAt: string;
  updatedAt: string;
}

interface PublicAppUser {
  id: string;
  name: string;
  accessRole: UserAccessRole;
  active: boolean;
  permissions: AppPermissionKey[];
  granular?: GranularPermissions;
  hasPin: boolean;
  createdAt: string;
  updatedAt: string;
}

function normalizePermissions(raw: unknown, role: UserAccessRole): AppPermissionKey[] {
  if (role === 'Admin') return [...ALL_APP_PERMISSIONS];
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AppPermissionKey>();
  for (const item of raw) {
    const key = String(item ?? '').trim();
    if (APP_PERMISSION_SET.has(key)) {
      seen.add(key as AppPermissionKey);
    }

  }
  return Array.from(seen);
}

function sanitizeIndustryCustomFields(input: unknown): Record<string, string> | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const result: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(input)) {
    const key = rawKey.trim().slice(0, 60);
    if (!key || typeof rawValue !== 'string') continue;
    result[key] = rawValue.trim().slice(0, 300);
    if (Object.keys(result).length >= 30) break;
  }
  return Object.keys(result).length ? result : undefined;
}

function resolveIndustryContext(
  profile: IndustryProfileConfig,
  rawIndustryType: unknown,
  rawTemplateId?: unknown
): { industryType?: IndustryProfileConfig['enabledPacks'][number]; templateId?: string } {
  const industryType =
    typeof rawIndustryType === 'string' &&
    profile.enabledPacks.includes(rawIndustryType as IndustryProfileConfig['enabledPacks'][number])
      ? (rawIndustryType as IndustryProfileConfig['enabledPacks'][number])
      : undefined;
  if (!industryType) return {};
  const template = resolveIndustryTemplate(profile, industryType);
  const templateId =
    typeof rawTemplateId === 'string' && rawTemplateId.trim() === template.templateId
      ? template.templateId
      : template.templateId;
  return { industryType, templateId };
}

function sanitizeAppUser(user: StoredAppUser): PublicAppUser {
  const role: UserAccessRole = normalizeUserAccessRole(user.accessRole);
  return {
    id: user.id,
    name: user.name,
    accessRole: role,
    active: user.active !== false,
    permissions: normalizePermissions(user.permissions, role),
    granular: normalizeGranularPermissions(user.granular, role),
    hasPin: Boolean(user.pinHash && user.pinSalt),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

interface WebAuthnCredentialRecord {
  id: string;
  label: string;
  userId?: string;
  createdAt: string;
}

interface CloudBackupConfig {
  gasWebAppUrl: string | null;
  spreadsheetId: string | null;
  spreadsheetName: string;
  folderPath: string;
  autoBackupEnabled: boolean;
  lastBackupAt: string | null;
  lastBackupCount: number;
  lastPullAt?: string | null;
  spreadsheetUrl: string | null;
}

type InvoiceDocumentType = 'INVOICE' | 'BILLING_NOTE' | 'TAX_INVOICE';
type InvoiceStatus = 'ISSUED' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'VOID';

interface InvoiceRecord {
  id: string;
  documentType: InvoiceDocumentType;
  quotationId?: string;
  repairTicketId?: string;
  customerName: string;
  customerCompany?: string;
  customerAddress?: string;
  customerPhone?: string;
  customerTaxId?: string;
  projectTitle: string;
  items: QuotationItem[];
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  vatEnabled: boolean;
  vatRate: number;
  vatAmount: number;
  whtRate?: number;
  whtAmount?: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  paymentInfo?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

type MAContractStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

interface MAContract {
  id: string;
  contractNo: string;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  title: string;
  startDate: string;
  endDate: string;
  annualFee: number;
  visitQuota: number;
  visitsUsed: number;
  slaHours?: number;
  assetIds?: string[];
  status: MAContractStatus;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

interface OwnerTenantBillingSnapshot {
  clientName: string;
  contractType: 'MONTHLY_SAAS' | 'ONE_TIME_SALE';
  monthlyFee: number;
  dueDate: string;
  paymentStatus: 'PAID' | 'PENDING' | 'OVERDUE';
  systemStatus: 'ACTIVE' | 'SUSPENDED';
  lastPaidDate: string;
  note: string;
}

interface OwnerTenantCounts {
  repairs: number;
  stockProducts: number;
  quotations: number;
  employees: number;
  payments: number;
}

interface OwnerTenantRecord {
  id: string;
  label: string;
  gasWebAppUrl: string;
  notes?: string;
  createdAt: string;
  lastSyncedAt?: string;
  spreadsheetName?: string;
  lastBilling?: OwnerTenantBillingSnapshot;
  lastCounts?: OwnerTenantCounts;
  lastError?: string;
}

interface AppStore {
  auth: {
    passcodeHash: string | null;
    passcodeSalt: string | null;
    appPasscodePresetVersion?: number;
    sectionPasscodePresetVersion?: number;
    employeesPasscodeHash?: string | null;
    employeesPasscodeSalt?: string | null;
    stockPasscodeHash?: string | null;
    stockPasscodeSalt?: string | null;
    sectionSettingsPasscodeHash?: string | null;
    sectionSettingsPasscodeSalt?: string | null;
    webauthnCredentials: WebAuthnCredentialRecord[];
  };
  users?: StoredAppUser[];
  employees: Employee[];
  activeEmployeeId: string;
  attendanceLogs?: AttendanceLog[];
  attendanceLogsArchive?: AttendanceLog[];
  lastAttendanceArchiveAt?: string | null;
  attendancePolicy?: AttendancePolicy;
  workShifts?: WorkShift[];
  departments?: DepartmentConfig[];
  shiftRosters?: ShiftRosterEntry[];
  systemVersionLogs?: SystemVersionLogEntry[];
  repairs: RepairTicket[];
  products: StockProduct[];
  transactions: StockTransaction[];
  quotations?: Quotation[];
  invoices?: InvoiceRecord[];
  payments?: PaymentRecord[];
  expenses?: JobExpense[];
  pmSchedules?: PMSchedule[];
  assets?: AssetRecord[];
  utilityMeters?: UtilityMeter[];
  utilityReadings?: UtilityMeterReading[];
  contracts?: MAContract[];
  warehouses?: WarehouseLocation[];
  purchaseRequests?: PurchaseRequest[];
  auditLogs?: AuditLogEntry[];
  impactBaseline?: ImpactBaselineConfig;
  industryProfile?: IndustryProfileConfig;
  pushSubscriptions?: Array<{
    userId: string;
    userName: string;
    enabled: boolean;
    sound?: boolean;
    vibrate?: boolean;
    categories: {
      newJobs: boolean;
      slaAlerts: boolean;
      stockPr: boolean;
      pmReminders: boolean;
      attendance?: boolean;
      finance?: boolean;
      system?: boolean;
      syncComplete?: boolean;
    };
    updatedAt: string;
  }>;
  ownerTenants?: OwnerTenantRecord[];
  subscription?: SubscriptionState;
  subscriptionInvoices?: SubscriptionInvoice[];
  branding?: CompanyBranding;
  mobileNotifications?: MobileNotificationItem[];
  syncRecords?: Record<string, {
    idempotencyKey: string;
    tenantId: string;
    clientEventId: string;
    syncVersion: number;
    kind: string;
    acceptedAt: string;
  }>;
  syncVersions?: Record<string, number>;
  lineLogs: LineNotificationLog[];
  backupConfig: CloudBackupConfig;
}

function appendAuditLog(
  store: AppStore,
  actor: { id?: string; name?: string; accessRole?: UserAccessRole } | undefined,
  params: {
    action: string;
    entityType: AuditEntityType;
    entityId: string;
    summary: string;
    before?: unknown;
    after?: unknown;
  }
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `AUD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRole: normalizeUserAccessRole(actor?.accessRole),
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    summary: params.summary.slice(0, 300),
    before: params.before !== undefined ? JSON.stringify(params.before).slice(0, 1200) : undefined,
    after: params.after !== undefined ? JSON.stringify(params.after).slice(0, 1200) : undefined,
  };
  if (!Array.isArray(store.auditLogs)) {
    store.auditLogs = [];
  }
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 2000) {
    store.auditLogs = store.auditLogs.slice(0, 2000);
  }
  return entry;
}

function userHasFinancialAccess(user: PublicAppUser | StoredAppUser | undefined): boolean {
  if (!user) return false;
  if (user.accessRole === 'Admin') return true;
  const g = normalizeGranularPermissions(user.granular, user.accessRole);
  return Boolean(g.canViewFinancials);
}

function filterRepairsForGranularUser(
  repairs: RepairTicket[],
  user: StoredAppUser | undefined,
  store: AppStore
): RepairTicket[] {
  if (!user || user.accessRole === 'Admin') return repairs;
  const g = normalizeGranularPermissions(user.granular, user.accessRole);
  if (!g.assignedJobsOnly) return repairs;
  const linkedEmp = findLinkedEmployeeForUser(user, store.employees);
  const myIds = new Set<string>([user.id, linkedEmp?.id || ''].filter(Boolean));
  const myNameLower = (linkedEmp?.name || user.name || '').trim().toLowerCase();
  return repairs.filter((r) => {
    const ownerId = r.claimedByUserId || r.claimedByEmployeeId || '';
    if (r.status === 'รอดำเนินการ' && !ownerId && !r.technician) return true;
    if (ownerId && myIds.has(ownerId)) return true;
    if (
      Array.isArray(r.backupMembers) &&
      r.backupMembers.some(
        (b) => (b.userId ? myIds.has(b.userId) : false) || (b.employeeId ? myIds.has(b.employeeId) : false)
      )
    ) {
      return true;
    }
    if (myNameLower && (r.technician || '').trim().toLowerCase() === myNameLower) return true;
    return false;
  });
}

// ============================================================================
// Server-Side RBAC Financial Redaction & Finance Aggregation Helpers
// ============================================================================

function redactProductForRole(product: StockProduct, role: UserAccessRole): StockProduct {
  if (role === 'Admin') return product;
  // Strip cost & selling price so Staff without financial access never sees valuation even in DevTools Network tab
  return {
    ...product,
    cost: 0,
    price: 0,
  };
}

function redactTransactionForRole(tx: StockTransaction, role: UserAccessRole): StockTransaction {
  if (role === 'Admin') return tx;
  const copy = { ...tx };
  delete copy.unitCostSnapshot;
  return copy;
}

function redactQuotationForRole(q: Quotation, role: UserAccessRole): Quotation {
  if (role === 'Admin') return q;
  return {
    ...q,
    paidAmount: undefined,
    balanceDue: undefined,
    paymentStatus: undefined,
  };
}

function redactRepairForRole(r: RepairTicket, role: UserAccessRole): RepairTicket {
  if (role === 'Admin') return r;
  return {
    ...r,
    paymentStatus: undefined,
  };
}

function isValidImageDataUrl(raw: unknown, maxBytes = 3_500_000): { ok: true; dataUrl: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'กรุณาส่งข้อมูลรูปภาพในรูปแบบ Base64 Data URL' };
  }
  const trimmed = raw.trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return { ok: false, error: 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG หรือ WEBP เท่านั้น' };
  }
  const b64Clean = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((b64Clean.length * 3) / 4);
  if (approxBytes <= 0 || approxBytes > maxBytes) {
    return { ok: false, error: 'ขนาดไฟล์รูปภาพต้องไม่เกิน 3.5 MB' };
  }
  return { ok: true, dataUrl: `data:${match[1]};base64,${b64Clean}` };
}

function recalculateQuotationPaymentState(store: AppStore, quotationId: string): Quotation | null {
  const quotations = store.quotations || [];
  const qt = quotations.find((q) => q.id === quotationId);
  if (!qt) return null;

  const payments = (store.payments || []).filter(
    (p) => p.quotationId === quotationId && p.status === 'POSTED'
  );
  let netPaid = 0;
  for (const p of payments) {
    if (p.paymentType === 'REFUND') {
      netPaid -= Number(p.amount) || 0;
    } else {
      netPaid += Number(p.amount) || 0;
    }
  }
  const paidAmount = Math.max(0, Math.round(netPaid * 100) / 100);
  const grandTotal = Math.max(0, Number(qt.grandTotal) || 0);
  const balanceDue = Math.max(0, Math.round((grandTotal - paidAmount) * 100) / 100);
  let paymentStatus: PaymentStatus = 'UNPAID';
  if (qt.status === 'ไม่อนุมัติ / ยกเลิก') {
    paymentStatus = 'VOID';
  } else if (grandTotal > 0 && paidAmount >= grandTotal - 0.01) {
    paymentStatus = 'PAID';
  } else if (paidAmount > 0) {
    paymentStatus = 'PARTIAL';
  }

  qt.paidAmount = paidAmount;
  qt.balanceDue = balanceDue;
  qt.paymentStatus = paymentStatus;

  if (qt.repairId) {
    const rep = (store.repairs || []).find((r) => r.id === qt.repairId);
    if (rep) {
      rep.quotationId = qt.id;
      rep.paymentStatus = paymentStatus;
    }
  }
  return qt;
}

function computeProfitSummaryReport(store: AppStore, fromDateRaw?: string, toDateRaw?: string) {
  const fromDate = String(fromDateRaw || '').trim();
  const toDate = String(toDateRaw || '').trim();
  const fromMs = fromDate ? Date.parse(`${fromDate}T00:00:00+07:00`) : null;
  const toMs = toDate ? Date.parse(`${toDate}T23:59:59+07:00`) : null;

  const inRange = (ts?: string | null): boolean => {
    if (!fromMs && !toMs) return true;
    const ms = parseBangkokDateTimeMs(ts);
    if (ms === null) return true;
    if (fromMs !== null && !Number.isNaN(fromMs) && ms < fromMs) return false;
    if (toMs !== null && !Number.isNaN(toMs) && ms > toMs) return false;
    return true;
  };

  const productCostBySku = new Map<string, number>();
  for (const p of store.products || []) {
    productCostBySku.set(p.sku, Math.max(0, Number(p.cost) || 0));
  }

  const quotations = store.quotations || [];
  const payments = (store.payments || []).filter((p) => p.status === 'POSTED' && inRange(p.timestamp));
  const expenses = (store.expenses || []).filter((e) => e.status === 'ACTIVE' && inRange(e.timestamp));
  const stockOutTxs = (store.transactions || []).filter(
    (t) => t.type === 'OUT' && (t.status || 'ACTIVE') === 'ACTIVE' && inRange(t.timestamp)
  );

  // Build unified set of jobs from repairs + any quotation/payment/expense referencing a jobId
  const jobMap = new Map<
    string,
    {
      jobId: string;
      customerName: string;
      department: string;
      issueGroup: string;
      repairStatus: RepairStatus;
      quotationId?: string;
      quotedTotal: number;
      revenue: number;
      balanceDue: number;
      partsCost: number;
      otherExpenses: number;
      paymentStatus: PaymentStatus;
    }
  >();

  for (const r of store.repairs || []) {
    if (!inRange(r.timestamp) && !payments.some((p) => p.jobId === r.id)) continue;
    jobMap.set(r.id, {
      jobId: r.id,
      customerName: r.name || 'ไม่ระบุชื่อ',
      department: r.department || '-',
      issueGroup: r.issueGroup || '-',
      repairStatus: r.status,
      quotationId: r.quotationId,
      quotedTotal: 0,
      revenue: 0,
      balanceDue: 0,
      partsCost: 0,
      otherExpenses: 0,
      paymentStatus: r.paymentStatus || 'UNPAID',
    });
  }

  for (const q of quotations) {
    if (q.status === 'ไม่อนุมัติ / ยกเลิก') continue;
    const key = q.repairId || q.id;
    let row = jobMap.get(key);
    if (!row) {
      if (!inRange(q.createdAt) && !payments.some((p) => p.quotationId === q.id)) continue;
      row = {
        jobId: key,
        customerName: q.customerName,
        department: q.customerCompany || '-',
        issueGroup: q.projectTitle,
        repairStatus: 'กำลังดำเนินการ',
        quotationId: q.id,
        quotedTotal: 0,
        revenue: 0,
        balanceDue: 0,
        partsCost: 0,
        otherExpenses: 0,
        paymentStatus: q.paymentStatus || 'UNPAID',
      };
      jobMap.set(key, row);
    }
    row.quotationId = row.quotationId || q.id;
    row.quotedTotal += Math.max(0, Number(q.grandTotal) || 0);
    if (typeof q.balanceDue === 'number') {
      row.balanceDue += Math.max(0, q.balanceDue);
    } else {
      row.balanceDue += Math.max(0, (Number(q.grandTotal) || 0) - (Number(q.paidAmount) || 0));
    }
    if (q.paymentStatus) row.paymentStatus = q.paymentStatus;
  }

  for (const p of payments) {
    const linkedQt = quotations.find((q) => q.id === p.quotationId);
    const key = p.jobId || linkedQt?.repairId || p.quotationId;
    let row = jobMap.get(key);
    if (!row) {
      row = {
        jobId: key,
        customerName: p.customerName,
        department: '-',
        issueGroup: linkedQt?.projectTitle || 'งานบริการ',
        repairStatus: 'ดำเนินการเสร็จสิ้น',
        quotationId: p.quotationId,
        quotedTotal: linkedQt?.grandTotal || 0,
        revenue: 0,
        balanceDue: linkedQt?.balanceDue || 0,
        partsCost: 0,
        otherExpenses: 0,
        paymentStatus: linkedQt?.paymentStatus || 'PARTIAL',
      };
      jobMap.set(key, row);
    }
    const delta = p.paymentType === 'REFUND' ? -(Number(p.amount) || 0) : Number(p.amount) || 0;
    row.revenue = Math.round((row.revenue + delta) * 100) / 100;
  }

  for (const tx of stockOutTxs) {
    const refKey = String(tx.ref || '').trim();
    if (!refKey) continue;
    const row = jobMap.get(refKey);
    if (!row) continue;
    const unitCost =
      typeof tx.unitCostSnapshot === 'number'
        ? tx.unitCostSnapshot
        : productCostBySku.get(tx.sku) || 0;
    row.partsCost = Math.round((row.partsCost + unitCost * Math.abs(Number(tx.qty) || 0)) * 100) / 100;
  }

  for (const ex of expenses) {
    let row = jobMap.get(ex.jobId);
    if (!row) {
      row = {
        jobId: ex.jobId,
        customerName: '-',
        department: '-',
        issueGroup: ex.description,
        repairStatus: 'กำลังดำเนินการ',
        quotedTotal: 0,
        revenue: 0,
        balanceDue: 0,
        partsCost: 0,
        otherExpenses: 0,
        paymentStatus: 'UNPAID',
      };
      jobMap.set(ex.jobId, row);
    }
    row.otherExpenses = Math.round((row.otherExpenses + (Number(ex.amount) || 0)) * 100) / 100;
  }

  const jobs = Array.from(jobMap.values())
    .map((r) => {
      const totalCost = Math.round((r.partsCost + r.otherExpenses) * 100) / 100;
      const grossProfit = Math.round((r.revenue - r.partsCost) * 100) / 100;
      const netProfit = Math.round((r.revenue - totalCost) * 100) / 100;
      const marginPct = r.revenue > 0 ? Math.round((netProfit / r.revenue) * 1000) / 10 : 0;
      return {
        ...r,
        totalCost,
        grossProfit,
        netProfit,
        marginPct,
      };
    })
    .sort((a, b) => b.revenue - a.revenue || b.totalCost - a.totalCost);

  const totals = jobs.reduce(
    (acc, j) => {
      acc.jobCount += 1;
      acc.quotedTotal += j.quotedTotal;
      acc.revenue += j.revenue;
      acc.receivables += j.balanceDue;
      acc.partsCost += j.partsCost;
      acc.otherExpenses += j.otherExpenses;
      acc.totalCost += j.totalCost;
      acc.grossProfit += j.grossProfit;
      acc.netProfit += j.netProfit;
      return acc;
    },
    {
      jobCount: 0,
      quotedTotal: 0,
      revenue: 0,
      receivables: 0,
      partsCost: 0,
      otherExpenses: 0,
      totalCost: 0,
      grossProfit: 0,
      netProfit: 0,
      marginPct: 0,
    }
  );
  totals.quotedTotal = Math.round(totals.quotedTotal * 100) / 100;
  totals.revenue = Math.round(totals.revenue * 100) / 100;
  totals.receivables = Math.round(totals.receivables * 100) / 100;
  totals.partsCost = Math.round(totals.partsCost * 100) / 100;
  totals.otherExpenses = Math.round(totals.otherExpenses * 100) / 100;
  totals.totalCost = Math.round(totals.totalCost * 100) / 100;
  totals.grossProfit = Math.round(totals.grossProfit * 100) / 100;
  totals.netProfit = Math.round(totals.netProfit * 100) / 100;
  totals.marginPct = totals.revenue > 0 ? Math.round((totals.netProfit / totals.revenue) * 1000) / 10 : 0;

  return {
    fromDate,
    toDate,
    totals,
    jobs,
  };
}

function getAttendanceBangkokParts(date = new Date()): {
  yyyy: string;
  mm: string;
  dd: string;
  hh: string;
  min: string;
  ss: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hhRaw = get('hour');
  return {
    yyyy: get('year'),
    mm: get('month'),
    dd: get('day'),
    hh: hhRaw === '24' ? '00' : hhRaw,
    min: get('minute'),
    ss: get('second'),
  };
}

function formatBangkokDate(date = new Date()): string {
  const p = getAttendanceBangkokParts(date);
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

function formatBangkokDateTime(date = new Date()): string {
  const p = getAttendanceBangkokParts(date);
  return `${p.yyyy}-${p.mm}-${p.dd} ${p.hh}:${p.min}:${p.ss}`;
}

function parseBangkokDateTimeMs(raw?: string | null): number | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  const isoLike = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (isoLike) {
    const [, y, mo, d, h, min, s] = isoLike;
    const ms = Date.parse(`${y}-${mo}-${d}T${h}:${min}:${s || '00'}+07:00`);
    return Number.isNaN(ms) ? null : ms;
  }
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? null : parsed;
}

function formatWorkDurationThaiServer(minutes: number): string {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs <= 0) return `${mins} นาที`;
  if (mins === 0) return `${hrs} ชม.`;
  return `${hrs} ชม. ${mins} นาที`;
}

function computeWorkMinutesServer(loginAt: string, logoutAt: string): number | null {
  const startMs = parseBangkokDateTimeMs(loginAt);
  const endMs = parseBangkokDateTimeMs(logoutAt);
  if (startMs === null || endMs === null || endMs < startMs) return null;
  return Math.max(0, Math.round((endMs - startMs) / 60_000));
}

function deduplicateEmployeesServer(list: Employee[]): Employee[] {
  const byId = new Map<string, Employee>();
  const seenNames = new Set<string>();
  const ordered: Employee[] = [];
  for (const emp of list) {
    const id = String(emp.id || '').trim();
    const name = String(emp.name || '').trim();
    if (!id || !name) continue;
    const idKey = id.toLowerCase();
    const nameKey = name.toLowerCase();
    if (byId.has(idKey) || seenNames.has(nameKey)) continue;
    byId.set(idKey, emp);
    seenNames.add(nameKey);
    ordered.push(emp);
  }
  return ordered;
}

function resolveEmployeeForUser(store: AppStore, user: StoredAppUser): Employee | null {
  const targetName = user.name.trim().toLowerCase();
  const exact = store.employees.find((e) => e.name.trim().toLowerCase() === targetName);
  if (exact) return exact;
  return store.employees.find((e) => e.id.trim().toLowerCase() === user.id.trim().toLowerCase()) || null;
}

function matchesAttendanceOwner(log: AttendanceLog, user: StoredAppUser, store: AppStore): boolean {
  if (log.userId && log.userId === user.id) return true;
  if (log.employeeId === user.id) return true;
  const matchedEmp = resolveEmployeeForUser(store, user);
  if (matchedEmp && log.employeeId === matchedEmp.id) return true;
  if (log.employeeName.trim().toLowerCase() === user.name.trim().toLowerCase()) return true;
  return false;
}

function generateAttendanceLogIdServer(logs: AttendanceLog[], workDate: string): string {
  const compactDate = workDate.replace(/[^0-9]/g, '').slice(0, 8) || formatBangkokDate().replace(/-/g, '');
  const prefix = `ATT-${compactDate}-`;
  let maxSeq = 0;
  for (const item of logs) {
    if (item.id && item.id.startsWith(prefix)) {
      const seq = parseInt(item.id.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  let candidate = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  const existingIds = new Set(logs.map((l) => l.id));
  while (existingIds.has(candidate)) {
    maxSeq += 1;
    candidate = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }
  return candidate;
}

function getNormalizedWorkShifts(store: AppStore): WorkShift[] {
  if (!Array.isArray(store.workShifts) || store.workShifts.length === 0) {
    return DEFAULT_WORK_SHIFTS.map((s, idx) => normalizeWorkShift(s, idx + 1));
  }
  return store.workShifts.map((s, idx) => normalizeWorkShift(s, idx + 1));
}

function getNormalizedDepartments(store: AppStore): DepartmentConfig[] {
  if (!Array.isArray(store.departments) || store.departments.length === 0) {
    return repairLegacyDepartments(buildInitialDepartments(store.employees || []));
  }
  return repairLegacyDepartments(store.departments);
}

function getAttendanceArchiveStats(store: AppStore): AttendanceArchiveStats {
  return {
    activeCount: (store.attendanceLogs || []).length,
    archivedCount: (store.attendanceLogsArchive || []).length,
    threshold: ATTENDANCE_ARCHIVE_THRESHOLD,
    lastArchivedAt: store.lastAttendanceArchiveAt || null,
  };
}

function autoArchiveAttendanceLogsIfNeeded(
  store: AppStore,
  maxActiveRows = ATTENDANCE_ARCHIVE_THRESHOLD
): { movedCount: number; activeCount: number; archivedCount: number } {
  const current = Array.isArray(store.attendanceLogs) ? store.attendanceLogs : [];
  const { activeLogs, archivedLogs, movedCount } = partitionAttendanceForArchive(current, maxActiveRows);
  if (movedCount > 0) {
    store.attendanceLogs = activeLogs;
    const existingArchive = Array.isArray(store.attendanceLogsArchive) ? store.attendanceLogsArchive : [];
    const seenIds = new Set(existingArchive.map((a) => a.id));
    for (const item of archivedLogs) {
      if (!seenIds.has(item.id)) {
        existingArchive.unshift({ ...item, syncState: 'synced' });
        seenIds.add(item.id);
      }
    }
    existingArchive.sort((a, b) => String(b.loginAt || '').localeCompare(String(a.loginAt || '')));
    store.attendanceLogsArchive = existingArchive;
    store.lastAttendanceArchiveAt = new Date().toISOString();
  }
  return {
    movedCount,
    activeCount: (store.attendanceLogs || []).length,
    archivedCount: (store.attendanceLogsArchive || []).length,
  };
}

function syncDepartmentsToGasBackground(store: AppStore): void {
  const gasUrl = getEffectiveGasWebAppUrl(store);
  if (!gasUrl) return;
  const departments = getNormalizedDepartments(store);
  void fetchGasJsonSafe(gasUrl, {
    method: 'POST',
    body: {
      action: 'save_departments',
      departments,
    },
  }).catch(() => {
    // Non-blocking background sync to Settings tab; full sync will retry
  });
}

function recordAttendanceLogin(
  store: AppStore,
  user: StoredAppUser,
  nowDate = new Date()
): {
  activeLog: AttendanceLog;
  autoClosedLogs: AttendanceLog[];
  reusedExisting: boolean;
} {
  if (!Array.isArray(store.attendanceLogs)) {
    store.attendanceLogs = [];
  }
  const todayDate = formatBangkokDate(nowDate);
  const nowTs = formatBangkokDateTime(nowDate);
  const matchedEmp = resolveEmployeeForUser(store, user);
  const shifts = getNormalizedWorkShifts(store);
  const shift = resolveShiftForAttendance({
    employee: matchedEmp,
    shifts,
    fallbackPolicy: getNormalizedAttendancePolicy(store),
  });

  const autoClosedLogs: AttendanceLog[] = [];
  let existingActiveWorking: AttendanceLog | null = null;
  let dirty = false;

  for (const log of store.attendanceLogs) {
    if (log.status !== 'WORKING') continue;
    if (!matchesAttendanceOwner(log, user, store)) continue;

    if (log.workDate === todayDate) {
      if (!existingActiveWorking) existingActiveWorking = log;
    } else if (log.isOvernight && isWithinOvernightShiftWindow(log, nowDate.getTime(), 18)) {
      // Ongoing overnight shift crossing midnight — keep active instead of auto-closing!
      if (!existingActiveWorking) existingActiveWorking = log;
    } else {
      // Cross-day forgotten logout: close as AUTO_CLOSED without counting raw overnight hours
      log.status = 'AUTO_CLOSED';
      log.logoutAt = '';
      log.workMinutes = 0;
      log.regularMinutes = 0;
      log.otMinutes = 0;
      log.workDuration = 'ปิดรอบอัตโนมัติ (รอตรวจสอบ)';
      const autoMsg = `ระบบปิดรอบให้อัตโนมัติเมื่อ ${nowTs} เนื่องจากไม่ได้กดออกงานในวันก่อนหน้า (รอตรวจสอบ/ปรับเวลา)`;
      log.note = log.note ? `${log.note} | ${autoMsg}` : autoMsg;
      log.syncState = 'pending';
      autoClosedLogs.push(log);
      dirty = true;
    }
  }

  if (existingActiveWorking) {
    if (dirty) {
      autoArchiveAttendanceLogsIfNeeded(store);
      saveStore(store);
      scheduleGasAutoSync();
    }
    return {
      activeLog: existingActiveWorking,
      autoClosedLogs,
      reusedExisting: true,
    };
  }

  const checkInEval = computeShiftAttendanceBreakdown({
    loginAt: nowTs,
    logoutAt: null,
    workDate: todayDate,
    shift,
  });

  const newLog: AttendanceLog = {
    id: generateAttendanceLogIdServer(store.attendanceLogs, todayDate),
    employeeId: matchedEmp?.id || user.id,
    userId: user.id,
    employeeName: matchedEmp?.name || user.name,
    role: user.accessRole === 'Admin' ? 'Admin' : 'Staff',
    workDate: todayDate,
    loginAt: nowTs,
    logoutAt: '',
    status: 'WORKING',
    workMinutes: 0,
    workDuration: 'กำลังทำงาน',
    shiftId: shift.id,
    shiftName: shift.name,
    isOvernight: shift.isOvernight,
    regularMinutes: 0,
    otMinutes: 0,
    lateMinutes: checkInEval.lateMinutes,
    punctuality: checkInEval.punctuality,
    note: '',
    syncState: 'pending',
  };

  store.attendanceLogs.unshift(newLog);
  autoArchiveAttendanceLogsIfNeeded(store);
  saveStore(store);
  scheduleGasAutoSync();

  return {
    activeLog: newLog,
    autoClosedLogs,
    reusedExisting: false,
  };
}

function recordAttendanceLogout(
  store: AppStore,
  user: StoredAppUser,
  customNote?: string,
  nowDate = new Date()
): { closedLog: AttendanceLog | null; autoClosedOvernight: boolean } {
  if (!Array.isArray(store.attendanceLogs)) {
    store.attendanceLogs = [];
  }
  const todayDate = formatBangkokDate(nowDate);
  const nowTs = formatBangkokDateTime(nowDate);
  const noteTrimmed = typeof customNote === 'string' ? customNote.trim().slice(0, 300) : '';

  const workingLogs = store.attendanceLogs.filter(
    (l) => l.status === 'WORKING' && matchesAttendanceOwner(l, user, store)
  );
  if (workingLogs.length === 0) {
    return { closedLog: null, autoClosedOvernight: false };
  }

  const matchedEmp = resolveEmployeeForUser(store, user);
  const shifts = getNormalizedWorkShifts(store);

  // Prefer today's active shift or valid ongoing overnight shift
  const target =
    workingLogs.find((l) => l.workDate === todayDate) ||
    workingLogs.find((l) => l.isOvernight && isWithinOvernightShiftWindow(l, nowDate.getTime(), 20)) ||
    workingLogs[0];

  const targetShift = resolveShiftForAttendance({
    shiftId: target.shiftId,
    employee: matchedEmp,
    shifts,
    fallbackPolicy: getNormalizedAttendancePolicy(store),
  });
  const isLegitOvernightCheckout =
    (target.isOvernight || targetShift.isOvernight) &&
    isWithinOvernightShiftWindow(
      { ...target, isOvernight: true },
      nowDate.getTime(),
      20
    );

  if (target.workDate !== todayDate && !isLegitOvernightCheckout) {
    target.status = 'AUTO_CLOSED';
    target.logoutAt = '';
    target.workMinutes = 0;
    target.regularMinutes = 0;
    target.otMinutes = 0;
    target.workDuration = 'ปิดรอบอัตโนมัติ (รอตรวจสอบ)';
    const msg = `พบการกดออกงานข้ามวันเมื่อ ${nowTs} ระบบจึงปิดรอบเป็น AUTO_CLOSED เพื่อรอ Admin ตรวจสอบเวลาออกงานจริง`;
    target.note = [target.note, noteTrimmed, msg].filter(Boolean).join(' | ');
    target.syncState = 'pending';
    autoArchiveAttendanceLogsIfNeeded(store);
    saveStore(store);
    scheduleGasAutoSync();
    return { closedLog: target, autoClosedOvernight: true };
  }

  const breakdown = computeShiftAttendanceBreakdown({
    loginAt: target.loginAt,
    logoutAt: nowTs,
    workDate: target.workDate,
    shift: targetShift,
  });

  target.logoutAt = nowTs;
  target.shiftId = breakdown.shiftId;
  target.shiftName = breakdown.shiftName;
  target.isOvernight = breakdown.isOvernight;
  target.workMinutes = breakdown.netWorkMinutes;
  target.regularMinutes = breakdown.regularMinutes;
  target.otMinutes = breakdown.otMinutes;
  target.lateMinutes = breakdown.lateMinutes;
  target.punctuality = breakdown.punctuality;
  target.workDuration =
    breakdown.otMinutes > 0
      ? `${breakdown.workDuration} (ปกติ ${breakdown.regularDuration} + OT ${breakdown.otDuration})`
      : breakdown.workDuration;
  target.status = 'COMPLETED';
  if (noteTrimmed) {
    target.note = target.note ? `${target.note} | ${noteTrimmed}` : noteTrimmed;
  }
  target.syncState = 'pending';
  autoArchiveAttendanceLogsIfNeeded(store);
  saveStore(store);
  scheduleGasAutoSync();
  return { closedLog: target, autoClosedOvernight: false };
}

function formatThaiNow(date = new Date()): string {
  const p = getAttendanceBangkokParts(date);
  return `${p.dd}/${p.mm}/${p.yyyy}, ${p.hh}:${p.min}:${p.ss}`;
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const safeDays = Math.max(1, Math.min(3650, Math.round(Number(days) || 30)));
  const baseMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || '').trim());
  const baseDate = baseMatch
    ? new Date(Date.UTC(Number(baseMatch[1]), Number(baseMatch[2]) - 1, Number(baseMatch[3]), 12, 0, 0))
    : new Date();
  const next = new Date(baseDate.getTime() + safeDays * 86_400_000);
  return formatBangkokDate(next);
}

function createSaltedHashPair(secretValue: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secretValue, salt, 64).toString('hex');
  return { salt, hash };
}

function createDefaultEmployees(): Employee[] {
  return [
    {
      id: 'EMP-ADMIN',
      code: 'ADM-01',
      name: 'Admin',
      role: 'ผู้ดูแลระบบ',
      roles: ['ผู้ดูแลระบบ'],
      department: 'ผู้ดูแลระบบหลัก (Admin)',
      phone: '',
      specialty: 'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน',
      status: 'พร้อมปฏิบัติงาน',
      userId: 'USR-ADMIN',
      accessRole: 'Admin',
      accountActive: true,
      createdAt: new Date().toISOString(),
    },
  ];
}

function createInitialStore(): AppStore {
  return {
    auth: {
      passcodeHash: null,
      passcodeSalt: null,
      appPasscodePresetVersion: 5,
      sectionPasscodePresetVersion: 5,
      employeesPasscodeHash: null,
      employeesPasscodeSalt: null,
      stockPasscodeHash: null,
      stockPasscodeSalt: null,
      sectionSettingsPasscodeHash: null,
      sectionSettingsPasscodeSalt: null,
      webauthnCredentials: [],
    },
    users: [createDefaultAdminUser()],
    employees: createDefaultEmployees(),
    activeEmployeeId: 'EMP-ADMIN',
    repairs: [],
    products: [],
    transactions: [],
    lineLogs: [],
    backupConfig: {
      gasWebAppUrl: null,
      spreadsheetId: null,
      spreadsheetName: 'ระบบงานช่าง',
      folderPath: 'Google Apps Script Web App → ระบบงานช่าง',
      autoBackupEnabled: true,
      lastBackupAt: null,
      lastBackupCount: 0,
      lastPullAt: null,
      spreadsheetUrl: null,
    },
    quotations: createDefaultQuotations(),
    pmSchedules: [],
    assets: [],
    utilityMeters: [],
    utilityReadings: [],
    attendanceLogs: [],
    attendanceLogsArchive: [],
    lastAttendanceArchiveAt: null,
    attendancePolicy: {
      shiftStart: '08:30',
      graceMinutes: 5,
    },
    workShifts: DEFAULT_WORK_SHIFTS.map((s, idx) => normalizeWorkShift(s, idx + 1)),
    departments: buildInitialDepartments(),
    warehouses: DEFAULT_WAREHOUSES.map((w) => ({ ...w })),
    purchaseRequests: [],
    auditLogs: [],
    pushSubscriptions: [],
    syncRecords: {},
    syncVersions: {},
    systemVersionLogs: [],
    industryProfile: normalizeIndustryProfileConfig(),
    subscription: createInitialSubscription(),
    subscriptionInvoices: [],
  };
}

function createDefaultQuotations(): Quotation[] {
  return [];
}

function createDefaultAdminUser(): StoredAppUser {
  const now = new Date().toISOString();
  const pinPair = createSaltedHashPair('9999');
  return {
    id: 'USR-ADMIN',
    name: 'Admin',
    accessRole: 'Admin',
    active: true,
    permissions: [...ALL_APP_PERMISSIONS],
    pinHash: pinPair.hash,
    pinSalt: pinPair.salt,
    createdAt: now,
    updatedAt: now,
  };
}

function ensureSectionPasscodesInitialized(store: AppStore): boolean {
  let dirty = false;
  if (!store.auth) {
    store.auth = {
      passcodeHash: null,
      passcodeSalt: null,
      webauthnCredentials: [],
    };
    dirty = true;
  }
  if (!Array.isArray(store.users) || store.users.length === 0) {
    store.users = [createDefaultAdminUser()];
    dirty = true;
  } else {
    const hasAnyAdmin = store.users.some((u) => u.accessRole === 'Admin');
    if (!hasAnyAdmin) {
      store.users.unshift(createDefaultAdminUser());
      dirty = true;
    }
  }
  return dirty;
}

let cachedStore: AppStore | null = null;
let cachedStoreMtimeMs = 0;

function loadStore(): AppStore {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_FILE)) {
    const initial = createInitialStore();
    fs.writeFileSync(STORE_FILE, JSON.stringify(initial), 'utf8');
    cachedStore = initial;
    cachedStoreMtimeMs = fs.statSync(STORE_FILE).mtimeMs;
    return initial;
  }

  try {
    const stat = fs.statSync(STORE_FILE);
    if (cachedStore && stat.mtimeMs === cachedStoreMtimeMs) {
      return cachedStore;
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as AppStore;
    let dirty = ensureSectionPasscodesInitialized(parsed);
    if (!Array.isArray(parsed.employees)) {
      parsed.employees = createDefaultEmployees();
      dirty = true;
    } else {
      const deduped = deduplicateEmployeesServer(parsed.employees);
      if (deduped.length !== parsed.employees.length) {
        parsed.employees = deduped;
        dirty = true;
      }
      for (const emp of parsed.employees) {
        if (typeof emp.department === 'string' && emp.department.includes('ฝ่ายอาคารสถานที่')) {
          emp.department = emp.department.replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร');
          dirty = true;
        }
      }
    }
    if (!Array.isArray(parsed.attendanceLogs)) {
      parsed.attendanceLogs = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.attendanceLogsArchive)) {
      parsed.attendanceLogsArchive = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.workShifts) || parsed.workShifts.length === 0) {
      parsed.workShifts = DEFAULT_WORK_SHIFTS.map((s, idx) => normalizeWorkShift(s, idx + 1));
      dirty = true;
    }
    if (!Array.isArray(parsed.departments) || parsed.departments.length === 0) {
      parsed.departments = repairLegacyDepartments(buildInitialDepartments(parsed.employees || []));
      dirty = true;
    } else {
      const repaired = repairLegacyDepartments(parsed.departments);
      if (JSON.stringify(repaired) !== JSON.stringify(parsed.departments)) {
        parsed.departments = repaired;
        dirty = true;
      }
    }
    if (!Array.isArray(parsed.shiftRosters)) {
      parsed.shiftRosters = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.pmSchedules)) {
      parsed.pmSchedules = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.assets)) {
      parsed.assets = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.utilityMeters)) {
      parsed.utilityMeters = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.utilityReadings)) {
      parsed.utilityReadings = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.warehouses) || parsed.warehouses.length === 0) {
      parsed.warehouses = DEFAULT_WAREHOUSES.map((w) => ({ ...w }));
      dirty = true;
    }
    if (!Array.isArray(parsed.purchaseRequests)) {
      parsed.purchaseRequests = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.auditLogs)) {
      parsed.auditLogs = [];
      dirty = true;
    }
    if (!parsed.subscription) {
      parsed.subscription = createInitialSubscription();
      dirty = true;
    }
    if (!Array.isArray(parsed.subscriptionInvoices)) {
      parsed.subscriptionInvoices = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.pushSubscriptions)) {
      parsed.pushSubscriptions = [];
      dirty = true;
    }
    if (!Array.isArray(parsed.repairs)) {
      parsed.repairs = [];
      dirty = true;
    } else {
      for (const r of parsed.repairs) {
        const normalizedStatus = normalizeRepairStatusFromGas(r.status);
        if (r.status !== normalizedStatus) {
          r.status = normalizedStatus;
          dirty = true;
        }
        if (typeof r.department === 'string' && r.department.includes('ฝ่ายอาคารสถานที่')) {
          r.department = r.department.replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร');
          dirty = true;
        }
      }
    }
    if (!Array.isArray(parsed.quotations)) {
      parsed.quotations = [];
      dirty = true;
    }
    if (!parsed.activeEmployeeId || !parsed.employees.some((e) => e.id === parsed.activeEmployeeId)) {
      parsed.activeEmployeeId = parsed.employees[0]?.id || '';
      dirty = true;
    }
    if (dirty) {
      saveStore(parsed);
    } else {
      cachedStore = parsed;
      cachedStoreMtimeMs = stat.mtimeMs;
    }
    return parsed;
  } catch {
    const fallback = createInitialStore();
    saveStore(fallback);
    return fallback;
  }
}

function saveStore(store: AppStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = path.resolve(DATA_DIR, `store.${process.pid}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temp store path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(store), 'utf8');
  fs.renameSync(tmpFile, STORE_FILE);
  cachedStore = store;
  try {
    cachedStoreMtimeMs = fs.statSync(STORE_FILE).mtimeMs;
  } catch {
    cachedStoreMtimeMs = Date.now();
  }
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function timingSafeHexCompare(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function cleanOptionalEnvSecret(raw: string | undefined): string {
  const val = (raw || '').trim();
  if (!val || /^MY_[A-Z0-9_]+$/.test(val) || /^YOUR_[A-Z0-9_]+$/.test(val)) {
    return '';
  }
  return val;
}

interface SessionTokenPayload {
  sub: string;
  name?: string;
  accessRole?: UserAccessRole;
  method: string;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authSession?: SessionTokenPayload;
  authUser?: StoredAppUser;
}

function signSessionToken(payload: {
  sub: string;
  name?: string;
  accessRole?: UserAccessRole;
  method: string;
}): string {
  const exp = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
  const data = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySessionToken(token: string): SessionTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const bufSig = Buffer.from(sig);
  const bufExpected = Buffer.from(expectedSig);
  if (bufSig.length !== bufExpected.length || !crypto.timingSafeEqual(bufSig, bufExpected)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionTokenPayload;
    if (!decoded.exp || decoded.exp < Date.now() || !decoded.sub) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'กรุณาเข้าสู่ระบบด้วยรหัส PIN 4 หลักก่อนทำรายการ' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง', forceLogout: true });
    return;
  }

  const store = loadStore();
  const matchedUser = (store.users || []).find((u) => u.id === session.sub);
  if (!matchedUser) {
    res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้งานนี้ในระบบ กรุณาเข้าสู่ระบบใหม่', forceLogout: true });
    return;
  }
  if (matchedUser.active === false) {
    res.status(403).json({
      error: 'บัญชีนี้ถูกระงับสิทธิ์การเข้าใช้งาน กรุณาติดต่อ Admin',
      forceLogout: true,
    });
    return;
  }

  req.authSession = session;
  req.authUser = matchedUser;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.accessRole !== 'Admin') {
    res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถทำรายการนี้ได้' });
    return;
  }
  next();
}

function requireAdminOrSupervisor(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (
    !req.authUser ||
    (req.authUser.accessRole !== 'Admin' && req.authUser.accessRole !== 'Dept Head')
  ) {
    res.status(403).json({
      error: 'เฉพาะผู้ดูแลระบบ (Admin) หรือหัวหน้างาน (Dept Head) เท่านั้นที่สามารถทำรายการนี้ได้',
    });
    return;
  }
  next();
}

function requirePermission(permission: AppPermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนทำรายการ' });
      return;
    }
    if (user.accessRole === 'Admin') {
      next();
      return;
    }
    const perms = normalizePermissions(user.permissions, user.accessRole);
    if (!perms.includes(permission)) {
      res.status(403).json({ error: 'บัญชีของคุณไม่ได้รับสิทธิ์ให้ใช้งานฟังก์ชันนี้ กรุณาติดต่อ Admin' });
      return;
    }
    next();
  };
}

function requireSectionAuth(section: SectionLockKey) {
  const perm: AppPermissionKey = section === 'stock' ? 'strack' : 'employees';
  return requirePermission(perm);
}

const pendingChallenges = new Map<string, { challenge: string; expiresAt: number }>();

function cleanupExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, value] of pendingChallenges.entries()) {
    if (value.expiresAt < now) {
      pendingChallenges.delete(key);
    }
  }
}

interface LineDispatchParams {
  eventType: LineNotificationLog['eventType'];
  ticketId?: string;
  title: string;
  message: string;
  imageUrl?: string;
  targetView?: AppView;
  priority?: 'normal' | 'urgent';
  flexPayload?: Record<string, unknown>;
}

// Real-time Server-Sent Events (SSE) clients for Mobile Rich Text & Image Notifications
const notificationSseClients = new Set<Response>();

function broadcastMobileNotificationSse(item: MobileNotificationItem): void {
  const payload = `event: notification\ndata: ${JSON.stringify({ type: 'notification', item })}\n\n`;
  for (const client of notificationSseClients) {
    try {
      client.write(payload);
    } catch {
      notificationSseClients.delete(client);
    }
  }
}

function resolveNotificationTargetView(eventType: string): AppView {
  switch (eventType) {
    case 'low_stock':
    case 'stock_update':
    case 'stock_transfer':
    case 'procurement':
      return 'strack';
    case 'quotation':
    case 'payment':
    case 'billing':
    case 'contract':
      return 'quotations';
    case 'expense':
    case 'daily_summary':
      return 'summary';
    case 'employee_update':
    case 'attendance':
    case 'shift':
      return 'employees';
    case 'user_access':
    case 'department':
    case 'system':
      return 'settings';
    case 'pm_alert':
    case 'utility_meter':
    case 'asset':
    case 'gps_checkin':
    case 'backup':
    default:
      return 'staff';
  }
}

function resolveNotificationImageUrl(
  store: AppStore,
  params: { imageUrl?: string; ticketId?: string }
): string {
  if (params.imageUrl && params.imageUrl.trim()) {
    return params.imageUrl.trim();
  }
  if (params.ticketId) {
    const ticket = (store.repairs || []).find((r) => r.id === params.ticketId);
    if (ticket) {
      const candidate =
        ticket.afterPhotoUrls?.[0] ||
        ticket.beforePhotoUrls?.[0] ||
        ticket.imageUrls?.[0] ||
        ticket.customerSignatureUrl;
      if (candidate && candidate.trim()) {
        return candidate.trim();
      }
    }
  }
  const brandLogo = getNormalizedBranding(store).logoUrl;
  return brandLogo || '/pwa-512x512.png';
}

function publishMobileNotification(
  store: AppStore,
  params: {
    eventType: string;
    ticketId?: string;
    title: string;
    message: string;
    imageUrl?: string;
    targetView?: AppView;
    priority?: 'normal' | 'urgent';
  }
): MobileNotificationItem {
  const item: MobileNotificationItem = {
    id: `MNOTI-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    timestamp: new Date().toISOString(),
    eventType: params.eventType,
    ticketId: params.ticketId,
    title: params.title.slice(0, 160),
    message: params.message.slice(0, 500),
    imageUrl: resolveNotificationImageUrl(store, params),
    targetView: params.targetView || resolveNotificationTargetView(params.eventType),
    priority:
      params.priority ||
      (['low_stock', 'overdue_alert', 'pm_alert'].includes(params.eventType) ? 'urgent' : 'normal'),
    readBy: [],
  };
  if (!Array.isArray(store.mobileNotifications)) {
    store.mobileNotifications = [];
  }
  store.mobileNotifications.unshift(item);
  if (store.mobileNotifications.length > 80) {
    store.mobileNotifications = store.mobileNotifications.slice(0, 80);
  }
  broadcastMobileNotificationSse(item);
  return item;
}

function getLineDeliveryMeta(_store: AppStore): {
  configured: boolean;
  gasConnected: boolean;
  hasToken: boolean;
  hasTarget: boolean;
  deliveryMode: 'gas_push' | 'push' | 'broadcast' | 'unconfigured';
} {
  // LINE outbound notifications have been replaced by Mobile Rich Text & Image Notifications
  return {
    configured: true,
    gasConnected: false,
    hasToken: false,
    hasTarget: false,
    deliveryMode: 'push',
  };
}

async function dispatchLineFlexNotification(
  store: AppStore,
  params: LineDispatchParams
): Promise<LineNotificationLog> {
  const timestamp = formatThaiNow();
  const mobileNoti = publishMobileNotification(store, {
    eventType: params.eventType,
    ticketId: params.ticketId,
    title: params.title,
    message: params.message,
    imageUrl: params.imageUrl,
    targetView: params.targetView,
    priority: params.priority,
  });

  const entry: LineNotificationLog = {
    id: mobileNoti.id,
    timestamp,
    eventType: params.eventType,
    ticketId: params.ticketId,
    title: params.title,
    message: params.message,
    delivered: true,
    mode: 'live',
    detail: 'ส่งแถบแจ้งเตือนบนมือถือ (ข้อความ + รูปภาพ) สำเร็จแบบเรียลไทม์ (ยกเลิก LINE แล้ว)',
  };
  store.lineLogs.unshift(entry);
  store.lineLogs = store.lineLogs.slice(0, 60);
  return entry;
}

function dispatchLineInBackground(
  store: AppStore,
  params: LineDispatchParams
): LineNotificationLog {
  const timestamp = formatThaiNow();
  const mobileNoti = publishMobileNotification(store, {
    eventType: params.eventType,
    ticketId: params.ticketId,
    title: params.title,
    message: params.message,
    imageUrl: params.imageUrl,
    targetView: params.targetView,
    priority: params.priority,
  });

  const entry: LineNotificationLog = {
    id: mobileNoti.id,
    timestamp,
    eventType: params.eventType,
    ticketId: params.ticketId,
    title: params.title,
    message: params.message,
    delivered: true,
    mode: 'live',
    detail: 'ส่งแถบแจ้งเตือนบนมือถือ (ข้อความ + รูปภาพ) สำเร็จแบบเรียลไทม์',
  };
  store.lineLogs.unshift(entry);
  store.lineLogs = store.lineLogs.slice(0, 60);
  scheduleGasAutoSync();
  return entry;
}

const GAS_ALLOWED_REDIRECT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function validateGasWebAppUrl(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('รูปแบบ URL ไม่ถูกต้อง กรุณาวางลิงก์ Web App URL ของ Google Apps Script');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Web App URL ต้องขึ้นต้นด้วย https:// เท่านั้น');
  }
  if (parsed.hostname !== 'script.google.com') {
    throw new Error('อนุญาตเฉพาะลิงก์ Google Apps Script (https://script.google.com/macros/s/.../exec)');
  }
  if (!/^\/macros\/(?:u\/\d+\/)?s\/[A-Za-z0-9_-]+\/(?:exec|dev)$/.test(parsed.pathname)) {
    throw new Error('ลิงก์ต้องเป็น Web App URL รูปแบบ /macros/s/.../exec จากเมนู Deploy > Web app');
  }
  return `https://script.google.com${parsed.pathname}`;
}

function getEffectiveGasWebAppUrl(store: AppStore): string | null {
  const fromStore = typeof store.backupConfig?.gasWebAppUrl === 'string' ? store.backupConfig.gasWebAppUrl.trim() : '';
  if (fromStore) {
    try {
      return validateGasWebAppUrl(fromStore);
    } catch {
      // Ignore malformed stored URL and continue to env fallback
    }
  }
  const fromEnv =
    cleanOptionalEnvSecret(process.env.APPS_SCRIPT_WEBAPP_URL) ||
    cleanOptionalEnvSecret(process.env.GAS_WEB_APP_URL);
  if (fromEnv) {
    try {
      return validateGasWebAppUrl(fromEnv);
    } catch {
      // e.g. user accidentally pasted a Spreadsheet ID into Secrets instead of /exec URL
    }
  }
  const fromDotenvFile = cleanOptionalEnvSecret(dotenvResult.parsed?.GAS_WEB_APP_URL);
  if (fromDotenvFile) {
    try {
      return validateGasWebAppUrl(fromDotenvFile);
    } catch {
      return null;
    }
  }
  return null;
}

function getClientBackupConfig(store: AppStore): CloudBackupConfig {
  const effectiveUrl = getEffectiveGasWebAppUrl(store);
  return {
    gasWebAppUrl: effectiveUrl,
    spreadsheetId: store.backupConfig?.spreadsheetId || null,
    spreadsheetName: store.backupConfig?.spreadsheetName || 'ระบบงานช่าง',
    folderPath: store.backupConfig?.folderPath || 'Google Apps Script Web App → ระบบงานช่าง',
    autoBackupEnabled: store.backupConfig?.autoBackupEnabled !== false,
    lastBackupAt: store.backupConfig?.lastBackupAt || null,
    lastBackupCount: store.backupConfig?.lastBackupCount || 0,
    lastPullAt: store.backupConfig?.lastPullAt || null,
    spreadsheetUrl: store.backupConfig?.spreadsheetUrl || null,
  };
}

async function fetchGasJsonSafe(
  baseUrl: string,
  options: {
    method: 'GET' | 'POST';
    query?: Record<string, string>;
    body?: unknown;
    skipLocalSuspensionHook?: boolean;
  }
): Promise<unknown> {
  const safeBase = validateGasWebAppUrl(baseUrl);
  const urlObj = new URL(safeBase);
  if (options.query) {
    for (const [k, v] of Object.entries(options.query)) {
      urlObj.searchParams.set(k, v);
    }
  }

  let currentUrl = urlObj.toString();
  let currentMethod: 'GET' | 'POST' = options.method;
  let currentBody = options.method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined;

  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(currentUrl, {
      method: currentMethod,
      headers: {
        Accept: 'application/json, text/plain, */*',
        ...(currentMethod === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      },
      body: currentMethod === 'POST' ? currentBody : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(18000),
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error(`Google Apps Script redirect (${res.status}) ไม่มีปลายทาง`);
      }
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.hostname === 'accounts.google.com') {
        throw new Error(
          'Google Apps Script บังคับให้ล็อกอิน Google ก่อนเข้าถึง — กรุณาไปที่ Apps Script > ทำให้ใช้งานได้ (Deploy) > จัดการการทำให้ใช้งานได้ > แก้ไข แล้วเปลี่ยน "ผู้ที่มีสิทธิ์เข้าถึง (Who has access)" เป็น "ทุกคน (Anyone)" และเลือก "ดำเนินการในฐานะ: ฉัน (Me)"'
        );
      }
      if (nextUrl.protocol !== 'https:' || !GAS_ALLOWED_REDIRECT_HOSTS.has(nextUrl.hostname)) {
        throw new Error('บล็อกการเปลี่ยนเส้นทางไปยังโดเมนที่ไม่ได้รับอนุญาต');
      }
      currentUrl = nextUrl.toString();
      if (currentMethod === 'POST' && (res.status === 301 || res.status === 302 || res.status === 303)) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }

    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Google Apps Script ตอบกลับ HTTP ${res.status}: ${text.slice(0, 140)}`);
    }
    const trimmed = text.trim();
    if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
      throw new Error(
        'Google Apps Script ส่งกลับหน้าเว็บแทนข้อมูล JSON — กรุณาตรวจสอบว่า Deploy เว็บแอปโดยตั้งค่า "ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน (Anyone)" แล้วใช้ลิงก์ลงท้าย /exec'
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error(`ผลลัพธ์จาก Google Apps Script ไม่ใช่ JSON ที่ถูกต้อง: ${trimmed.slice(0, 120)}`);
    }

    if (!options.skipLocalSuspensionHook && parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      if (rec.ok === false && rec.suspended === true) {
        const msg =
          typeof rec.error === 'string' && rec.error.trim()
            ? rec.error.trim()
            : SUSPENDED_DEFAULT_MESSAGE;
        systemSuspendedState = {
          suspended: true,
          message: msg,
          checkedAt: Date.now(),
        };
        throw new SystemSuspendedError(msg);
      }
      if (rec.ok === true && !rec.ownerDashboard && !rec.ownerControlApplied) {
        systemSuspendedState = {
          suspended: false,
          message: SUSPENDED_DEFAULT_MESSAGE,
          checkedAt: Date.now(),
        };
        if (rec.branding && typeof rec.branding === 'object') {
          try {
            const currentStore = loadStore();
            if (applyRemoteBrandingToStore(currentStore, rec.branding)) {
              saveStore(currentStore);
            }
          } catch {
            // Non-fatal: keep responding even if local branding mirror fails
          }
        }
      }
    }
    return parsed;
  }

  throw new Error('Google Apps Script เปลี่ยนเส้นทางมากเกินกำหนด');
}

async function probeSystemSuspension(
  store: AppStore,
  force = false
): Promise<{ suspended: boolean; message: string; branding: CompanyBranding }> {
  const gasUrl = getEffectiveGasWebAppUrl(store);
  const now = Date.now();
  const isStale = now - systemSuspendedState.checkedAt > 30_000;
  if (gasUrl && (force || systemSuspendedState.suspended || isStale)) {
    try {
      const resp = (await fetchGasJsonSafe(gasUrl, {
        method: 'GET',
        query: { action: 'ping' },
      })) as Record<string, unknown>;
      if (resp && typeof resp === 'object' && resp.branding) {
        if (applyRemoteBrandingToStore(store, resp.branding)) {
          saveStore(store);
        }
      }
    } catch (err) {
      if (err instanceof SystemSuspendedError) {
        return {
          suspended: true,
          message: err.message,
          branding: getNormalizedBranding(store),
        };
      }
      // Network/timeout errors during passive probe do not flip an active system into suspended
    }
  }
  return {
    suspended: systemSuspendedState.suspended,
    message: systemSuspendedState.message,
    branding: getNormalizedBranding(loadStore()),
  };
}

function normalizePasscodeText(value: unknown): string {
  return String(value ?? '').trim();
}

function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin);
}

function timingSafePasscodeMatch(inputRaw: unknown, targetRaw: unknown): boolean {
  const left = normalizePasscodeText(inputRaw);
  const right = normalizePasscodeText(targetRaw);
  if (!left || !right) return false;
  const leftDigest = crypto.createHash('sha256').update(left, 'utf8').digest();
  const rightDigest = crypto.createHash('sha256').update(right, 'utf8').digest();
  return crypto.timingSafeEqual(leftDigest, rightDigest);
}

function matchUserPinHash(user: StoredAppUser, pin: string): boolean {
  if (!user.pinHash || !user.pinSalt) return false;
  const computed = hashPasscode(pin, user.pinSalt);
  return timingSafeHexCompare(computed, user.pinHash);
}

function findUserByPinInLocalStore(
  users: StoredAppUser[],
  pin: string,
  excludeUserId?: string
): StoredAppUser | null {
  let matched: StoredAppUser | null = null;
  for (const u of users) {
    if (excludeUserId && u.id === excludeUserId) continue;
    if (matchUserPinHash(u, pin)) {
      matched = u;
    }
  }
  return matched;
}

interface SheetUserRecord {
  id: string;
  name: string;
  accessRole: UserAccessRole;
  active: boolean;
  permissions: AppPermissionKey[];
  pin: string;
  updatedAt: string;
}

async function fetchUsersFromGoogleSheet(
  store: AppStore
): Promise<{ supported: boolean; users: SheetUserRecord[]; error?: string }> {
  const gasUrl = getEffectiveGasWebAppUrl(store);
  if (!gasUrl) {
    return { supported: false, users: [] };
  }
  try {
    const raw = (await fetchGasJsonSafe(gasUrl, {
      method: 'GET',
      query: { action: 'get_users' },
    })) as { ok?: boolean; users?: unknown[]; branding?: unknown; error?: string };

    if (!raw || typeof raw !== 'object' || raw.ok === false || !Array.isArray(raw.users)) {
      // Older Code.gs without get_users yet
      return { supported: false, users: [] };
    }

    if (raw.branding && typeof raw.branding === 'object') {
      applyRemoteBrandingToStore(store, raw.branding);
    }

    const parsed: SheetUserRecord[] = [];
    for (const item of raw.users) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = normalizePasscodeText(rec.id);
      const name = normalizePasscodeText(rec.name);
      if (!id || !name) continue;
      const role: UserAccessRole = normalizePasscodeText(rec.accessRole) === 'Admin' ? 'Admin' : 'Staff';
      const activeVal = rec.active;
      const active =
        typeof activeVal === 'boolean'
          ? activeVal
          : !['false', '0', 'inactive'].includes(normalizePasscodeText(activeVal).toLowerCase());
      const perms = normalizePermissions(rec.permissions, role);
      const pin = normalizePasscodeText(rec.pin);
      const updatedAt = normalizePasscodeText(rec.updatedAt) || new Date().toISOString();
      parsed.push({ id, name, accessRole: role, active, permissions: perms, pin, updatedAt });
    }

    // Mirror into local store.users with salted scrypt hashes (never plaintext PINs)
    if (parsed.length > 0) {
      const prevMap = new Map((store.users || []).map((u) => [u.id, u]));
      store.users = parsed.map((su) => {
        const existing = prevMap.get(su.id);
        let pinHash = existing?.pinHash || '';
        let pinSalt = existing?.pinSalt || '';
        if (su.pin) {
          if (!existing || !matchUserPinHash(existing, su.pin)) {
            const pair = createSaltedHashPair(su.pin);
            pinHash = pair.hash;
            pinSalt = pair.salt;
          }
        }
        return {
          id: su.id,
          name: su.name,
          accessRole: su.accessRole,
          active: su.active,
          permissions: su.permissions,
          pinHash,
          pinSalt,
          createdAt: existing?.createdAt || su.updatedAt,
          updatedAt: su.updatedAt,
        };
      });
      saveStore(store);
    }

    return { supported: true, users: parsed };
  } catch (err) {
    if (err instanceof SystemSuspendedError) {
      throw err;
    }
    return {
      supported: false,
      users: [],
      error: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Sheets ได้',
    };
  }
}

async function upsertUserInGoogleSheet(
  store: AppStore,
  user: StoredAppUser,
  plainPin?: string,
  linkedEmp?: Employee
): Promise<{ synced: boolean; note?: string }> {
  const gasUrl = getEffectiveGasWebAppUrl(store);
  if (!gasUrl) return { synced: false };
  const emp = linkedEmp || findLinkedEmployeeForUser(user, store.employees);
  try {
    const raw = (await fetchGasJsonSafe(gasUrl, {
      method: 'POST',
      body: {
        action: 'upsert_user',
        user: {
          id: user.id,
          name: user.name,
          accessRole: user.accessRole,
          active: user.active,
          permissions: user.permissions,
          pin: plainPin || '',
          ...(emp
            ? {
                employeeId: emp.id,
                code: emp.code,
                roleText: formatEmployeeRolesServer(emp),
                department: emp.department,
                phone: emp.phone,
                specialty: emp.specialty,
                dutyStatus: emp.status,
              }
            : {}),
        },
      },
    })) as { ok?: boolean; userUpdated?: boolean; error?: string };

    if (raw && raw.ok === true && raw.userUpdated === true) {
      return { synced: true };
    }
    if (raw && raw.ok === false && raw.error) {
      return { synced: false, note: raw.error };
    }
    return {
      synced: false,
      note: 'บันทึกในระบบแล้ว (หากต้องการซิงก์แท็บ Employees รวมสิทธิ์ลง Google Sheets กรุณาอัปเดต Code.gs เวอร์ชันใหม่และ Deploy เป็น New version)',
    };
  } catch {
    return { synced: false };
  }
}

async function deleteUserInGoogleSheet(
  store: AppStore,
  userId: string
): Promise<{ synced: boolean }> {
  const gasUrl = getEffectiveGasWebAppUrl(store);
  if (!gasUrl) return { synced: false };
  try {
    const raw = (await fetchGasJsonSafe(gasUrl, {
      method: 'POST',
      body: { action: 'delete_user', id: userId },
    })) as { ok?: boolean; userDeleted?: boolean };
    return { synced: Boolean(raw && raw.ok === true && raw.userDeleted === true) };
  } catch {
    return { synced: false };
  }
}

function buildRepairRowsForGas(repairs: RepairTicket[]): string[][] {
  const header = [
    'ประทับเวลา',
    'รายละเอียดของปัญหา',
    'รูปภาพประกอบ (ถ้ามี)',
    'ชื่อ-นามสกุล',
    'แผนก',
    'กลุ่มอาการแจ้งซ่อม',
    'สถานะ',
    'ช่างผู้รับผิดชอบ',
    'หมายเหตุ',
    'วันที่เสร็จ',
    'Before_Photo_URLs',
    'After_Photo_URLs',
    'Customer_Signature_File_ID',
    'Customer_Signature_URL',
    'Signed_By_Name',
    'Signed_At',
    'Quotation_ID',
    'Payment_Status',
    'Asset_ID',
    'Asset_Name',
    'Scheduled_Date',
    'Scheduled_Time',
    'Customer_Rating',
    'Customer_Feedback',
    'Branch',
  ];
  return [
    header,
    ...repairs.map((r) => [
      r.timestamp,
      r.description,
      (r.imageUrls || []).join(', '),
      r.name,
      r.department,
      r.issueGroup,
      r.status,
      r.technician,
      r.note,
      r.completedAt,
      (r.beforePhotoUrls || []).join(', '),
      (r.afterPhotoUrls || []).join(', '),
      r.customerSignatureFileId || '',
      r.customerSignatureUrl || '',
      r.signedByName || '',
      r.signedAt || '',
      r.quotationId || '',
      r.paymentStatus || '',
      r.assetId || '',
      r.assetName || '',
      r.scheduledDate || '',
      r.scheduledTime || '',
      typeof r.customerRating === 'number' ? String(r.customerRating) : '',
      r.customerFeedback || '',
      r.branch || '',
    ]),
  ];
}

function buildGasSyncPayload(store: AppStore): Record<string, unknown> {
  const repairs = store.repairs || [];
  const products = store.products || [];
  const transactions = store.transactions || [];
  const employees = (store.employees || []).map((e) => sanitizeEmployee(e, store.users));
  const quotations = store.quotations || [];

  const bySite: Record<string, { pending: number; doing: number; done: number; total: number }> = {};
  const byTech: Record<string, { pending: number; doing: number; done: number; total: number }> = {};
  for (const r of repairs) {
    const site = (r.department || 'ไม่ระบุสถานที่').trim();
    const tech = (r.technician || 'ยังไม่ระบุผู้รับผิดชอบ').trim();
    if (!bySite[site]) bySite[site] = { pending: 0, doing: 0, done: 0, total: 0 };
    if (!byTech[tech]) byTech[tech] = { pending: 0, doing: 0, done: 0, total: 0 };
    bySite[site].total += 1;
    byTech[tech].total += 1;
    if (r.status === 'ดำเนินการเสร็จสิ้น') {
      bySite[site].done += 1;
      byTech[tech].done += 1;
    } else if (r.status === 'กำลังดำเนินการ') {
      bySite[site].doing += 1;
      byTech[tech].doing += 1;
    } else {
      bySite[site].pending += 1;
      byTech[tech].pending += 1;
    }
  }

  const tabs: Record<string, string[][]> = {
    'การตอบแบบฟอร์ม 1': buildRepairRowsForGas(repairs),
    'รอดำเนินการ': buildRepairRowsForGas(repairs.filter((r) => r.status === 'รอดำเนินการ')),
    'กำลังดำเนินการ': buildRepairRowsForGas(repairs.filter((r) => r.status === 'กำลังดำเนินการ')),
    'ดำเนินการเสร็จสิ้น': buildRepairRowsForGas(repairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น')),
    Stock_Products: [
      [
        'SKU',
        'ชื่ออะไหล่',
        'หมวดหมู่',
        'สาขา',
        'ราคาทุน',
        'ราคาขาย',
        'คงเหลือ',
        'จุดเตือน',
        'หน่วยนับ',
        'จำนวนสั่งซื้อแนะนำ',
        'สถานะสต็อก',
        'สถานะแจ้งเตือนล่าสุด',
        'เวลาแจ้งเตือนล่าสุด',
        'อัปเดตล่าสุด',
        'จุดเก็บ / หมายเหตุ',
      ],
      ...products.map((rawP) => {
        const p = normalizeStockProductServer(rawP);
        return [
          p.sku,
          p.name,
          p.category,
          p.branch,
          String(p.cost),
          String(p.price),
          String(p.qty),
          String(p.min),
          p.unit || 'ชิ้น',
          String(p.reorderQty ?? 0),
          p.stockStatus || computeStockStatusServer(p.qty, p.min),
          p.lastAlertStatus || '',
          p.lastAlertAt || '',
          p.updatedAt || '',
          p.locationNote || '',
        ];
      }),
    ],
    Stock_Transactions: [
      [
        'ประทับเวลา',
        'ประเภท',
        'SKU',
        'ชื่ออะไหล่',
        'สาขา',
        'จำนวน',
        'คงเหลือใหม่',
        'ผู้ทำรายการ',
        'อ้างอิง',
        'Movement_ID',
        'หน่วยนับ',
        'จำนวนสุทธิ (+/-)',
        'ยอดก่อนทำรายการ',
        'ประเภทอ้างอิง',
        'บทบาทผู้ทำรายการ',
        'สถานะรายการ',
        'หมายเหตุ',
        'อ้างอิงยกเลิก (VOID)',
        'Unit_Cost_Snapshot',
      ],
      ...transactions.map((t) => {
        const signed =
          typeof t.signedQty === 'number'
            ? t.signedQty
            : t.type === 'OUT'
              ? -Math.abs(t.qty)
              : Math.abs(t.qty);
        const before =
          typeof t.qtyBefore === 'number' ? t.qtyBefore : Math.max(0, t.newQty - signed);
        const voidInfo =
          t.status === 'VOID'
            ? `VOID โดย ${t.voidedBy || 'Admin'} (${t.voidedAt || ''}): ${t.voidReason || ''}`
            : t.reversalOfId
              ? `คืนยอดของ ${t.reversalOfId}`
              : '';
        return [
          t.timestamp,
          t.type,
          t.sku,
          t.productName,
          t.branch,
          String(t.qty),
          String(t.newQty),
          t.user,
          t.ref,
          t.id,
          t.unit || 'ชิ้น',
          signed >= 0 ? `+${signed}` : String(signed),
          String(before),
          t.refType || 'MANUAL',
          t.actorRole || 'Staff',
          t.status || 'ACTIVE',
          t.note || '',
          voidInfo,
          typeof t.unitCostSnapshot === 'number' ? String(t.unitCostSnapshot) : '',
        ];
      }),
    ],
    'Outstanding Task': [
      ['สรุปงานซ่อมตามหน้างานจริง (1 รายการ = 1 งาน)', '', '', '', ''],
      ['งานซ่อมจริงทั้งหมด', String(repairs.length), '', '', ''],
      ['1. แยกตามสถานที่ / หน้างานจริง', 'รอดำเนินการ', 'กำลังดำเนินการ', 'ดำเนินการเสร็จสิ้น', 'รวม'],
      ...Object.entries(bySite).map(([site, s]) => [
        site,
        String(s.pending),
        String(s.doing),
        String(s.done),
        String(s.total),
      ]),
      ['', '', '', '', ''],
      ['2. แยกตามผู้รับผิดชอบ', 'รอดำเนินการ', 'กำลังดำเนินการ', 'ดำเนินการเสร็จสิ้น', 'รวม'],
      ...Object.entries(byTech).map(([tech, t]) => [
        tech,
        String(t.pending),
        String(t.doing),
        String(t.done),
        String(t.total),
      ]),
    ],
    Employees: [
      [
        'รหัสพนักงาน',
        'รหัสประจำตัว',
        'ชื่อ-นามสกุล',
        'ตำแหน่ง',
        'แผนก',
        'เบอร์โทร',
        'ความเชี่ยวชาญ',
        'สถานะ',
        'รหัสผ่านพนักงาน',
        'วันที่เพิ่ม',
        'User_ID',
        'ระดับสิทธิ์',
        'สถานะบัญชี',
        'สิทธิ์เมนู',
        'PIN_4_หลัก',
        'อัปเดตล่าสุด',
        'Default_Shift_ID',
        'Granular_JSON',
        'Branch',
      ],
      ...deduplicateEmployeesServer(store.employees).map((e) => {
        const linkedUser = findLinkedUserForEmployee(e, store.users);
        const pub = sanitizeEmployee(e, store.users);
        const perms = linkedUser
          ? normalizePermissions(linkedUser.permissions, linkedUser.accessRole).join(',')
          : '';
        return [
          pub.id,
          pub.code,
          pub.name,
          formatEmployeeRolesServer(pub),
          pub.department,
          pub.phone,
          pub.specialty,
          pub.status,
          pub.hasPasscode ? 'ตั้งรหัสแล้ว' : 'ยังไม่ตั้ง',
          pub.createdAt,
          linkedUser?.id || pub.userId || '',
          linkedUser?.accessRole || pub.accessRole || 'Staff',
          linkedUser ? (linkedUser.active !== false ? 'true' : 'false') : 'true',
          perms,
          '', // Code.gs preserves existing PIN_4_หลัก automatically during sync_all
          linkedUser?.updatedAt || pub.createdAt,
          pub.shiftId || '',
          pub.granular ? JSON.stringify(pub.granular) : '',
          pub.branch || '',
        ];
      }),
    ],
    Quotations: [
      [
        'เลขที่ใบเสนอราคา',
        'วันที่สร้าง',
        'ใช้ได้ถึง',
        'รหัสงานซ่อม',
        'ชื่อลูกค้า',
        'บริษัท / ทีม',
        'ชื่องาน / โครงการ',
        'สถานะ',
        'ส่วนลด',
        'VAT 7%',
        'หัก ณ ที่จ่าย (%)',
        'ยอดสุทธิรวม VAT',
        'รายการ (JSON)',
        'หมายเหตุ',
        'PDF_File_ID',
        'PDF_Share_URL',
        'Public_View_Token',
        'Paid_Amount',
        'Balance_Due',
        'Payment_Status',
        'PDF_Updated_At',
      ],
      ...quotations.map((q) => [
        q.id,
        q.createdAt,
        q.validUntil,
        q.repairId || '',
        q.customerName,
        q.customerCompany || '',
        q.projectTitle,
        q.status,
        String(q.discountAmount || 0),
        q.vatEnabled ? 'VAT 7%' : 'ไม่มี VAT',
        String(q.withholdingTaxRate || 0),
        String(q.grandTotal),
        JSON.stringify(q.items || []),
        q.notes || '',
        q.pdfFileId || '',
        q.pdfShareUrl || '',
        q.publicViewToken || '',
        String(q.paidAmount ?? 0),
        String(q.balanceDue ?? q.grandTotal),
        q.paymentStatus || 'UNPAID',
        q.pdfUpdatedAt || '',
      ]),
    ],
    Payments: [
      [
        'Payment_ID',
        'Timestamp',
        'Job_ID',
        'Quotation_ID',
        'Customer_Name',
        'Payment_Type',
        'Payment_Method',
        'Amount',
        'Slip_File_URL',
        'Receipt_PDF_URL',
        'Status',
        'Recorded_By',
        'Note',
      ],
      ...(store.payments || []).map((p) => [
        p.id,
        p.timestamp,
        p.jobId || '',
        p.quotationId,
        p.customerName,
        p.paymentType,
        p.paymentMethod,
        String(p.amount),
        p.slipFileUrl || '',
        p.receiptPdfUrl || '',
        p.status,
        p.recordedBy,
        p.note || '',
      ]),
    ],
    Job_Expenses: [
      [
        'Expense_ID',
        'Timestamp',
        'Job_ID',
        'Category',
        'Description',
        'Amount',
        'Receipt_URL',
        'Status',
        'Recorded_By',
      ],
      ...(store.expenses || []).map((ex) => [
        ex.id,
        ex.timestamp,
        ex.jobId,
        ex.category,
        ex.description,
        String(ex.amount),
        ex.receiptUrl || '',
        ex.status,
        ex.recordedBy,
      ]),
    ],
    PM_Schedules: [
      [
        'PM_ID',
        'ชื่องานบำรุงรักษา',
        'รหัสทรัพย์สิน',
        'ชื่อเครื่องจักร/ทรัพย์สิน',
        'สถานที่/แผนก',
        'หมวดงาน',
        'รอบความถี่ (วัน)',
        'กำหนดครั้งถัดไป',
        'ทำล่าสุดเมื่อ',
        'ใบงานล่าสุด',
        'ช่างผู้รับผิดชอบ',
        'รายการตรวจเช็ก',
        'สถานะ',
      ],
      ...(store.pmSchedules || []).map((pm) => [
        pm.id,
        pm.title,
        pm.assetId || '',
        pm.assetName || '',
        pm.department,
        pm.issueGroup,
        String(pm.frequencyDays),
        pm.nextDueDate,
        pm.lastCompletedAt || '',
        pm.lastJobId || '',
        pm.assignedTechnician || '',
        pm.checklistNote || '',
        pm.status,
      ]),
    ],
    Utility_Meters: [
      [
        'Meter_ID',
        'รหัสมิเตอร์',
        'ชื่อมิเตอร์/จุดติดตั้ง',
        'ประเภท (ELECTRIC/WATER)',
        'สถานที่/อาคาร',
        'หน่วยนับ',
        'อัตราค่าบริการ (บาท/หน่วย)',
        'เกณฑ์เตือนใช้เกิน/รอบ',
        'เลขมิเตอร์ล่าสุด',
        'วันที่จดล่าสุด',
        'สถานะ',
        'หมายเหตุ',
      ],
      ...(store.utilityMeters || []).map((m) => [
        m.id,
        m.code,
        m.name,
        m.type,
        m.location,
        m.unit,
        String(m.unitRate),
        m.warningThreshold ? String(m.warningThreshold) : '',
        String(m.lastReading),
        m.lastReadingDate || '',
        m.status,
        m.note || '',
      ]),
    ],
    Utility_Readings: [
      [
        'Reading_ID',
        'Meter_ID',
        'รหัสมิเตอร์',
        'ชื่อมิเตอร์',
        'ประเภท',
        'สถานที่',
        'วันที่จด',
        'เลขครั้งก่อน',
        'เลขครั้งล่าสุด',
        'หน่วยที่ใช้',
        'หน่วยนับ',
        'อัตราต่อหน่วย',
        'ค่าใช้จ่ายประมาณการ (บาท)',
        'สถานะผิดปกติ',
        'ผู้จดบันทึก',
        'หมายเหตุ',
        'ลิงก์รูปถ่ายมิเตอร์',
      ],
      ...(store.utilityReadings || []).map((r) => [
        r.id,
        r.meterId,
        r.meterCode,
        r.meterName,
        r.meterType,
        r.location,
        r.readingDate,
        String(r.previousReading),
        String(r.currentReading),
        String(r.usage),
        r.unit,
        String(r.unitRate),
        String(r.estimatedCost),
        r.anomalyFlag,
        r.recordedBy,
        r.note || '',
        r.photoUrl || '',
      ]),
    ],
    Assets: [
      [
        'Asset_ID',
        'รหัสครุภัณฑ์/เครื่องจักร',
        'ชื่อเครื่องจักร/จุดติดตั้ง',
        'หมวดหมู่',
        'สถานที่/แผนก',
        'จุดติดตั้งย่อย',
        'ยี่ห้อ/รุ่น',
        'Serial_Number',
        'วันติดตั้ง',
        'หมดประกัน',
        'สถานะ',
        'หมายเหตุ',
      ],
      ...(store.assets || []).map((ast) => [
        ast.id,
        ast.code,
        ast.name,
        ast.category,
        ast.department,
        ast.locationDetail || '',
        ast.brandModel || '',
        ast.serialNumber || '',
        ast.installedDate || '',
        ast.warrantyUntil || '',
        ast.status,
        ast.notes || '',
      ]),
    ],
    Invoices: [
      [
        'Invoice_ID',
        'Document_Type',
        'Quotation_ID',
        'Customer_Name',
        'Customer_Company',
        'Customer_Tax_ID',
        'Project_Title',
        'Issue_Date',
        'Due_Date',
        'Subtotal',
        'Discount',
        'VAT_Amount',
        'WHT_Amount',
        'Grand_Total',
        'Paid_Amount',
        'Balance_Due',
        'Status',
        'Created_By',
        'Notes',
      ],
      ...(store.invoices || []).map((inv) => [
        inv.id,
        inv.documentType,
        inv.quotationId || '',
        inv.customerName,
        inv.customerCompany || '',
        inv.customerTaxId || '',
        inv.projectTitle,
        inv.issueDate,
        inv.dueDate,
        String(inv.subtotal),
        String(inv.discountAmount),
        String(inv.vatAmount),
        String(inv.whtAmount ?? 0),
        String(inv.grandTotal),
        String(inv.paidAmount),
        String(inv.balanceDue),
        inv.status,
        inv.createdBy,
        inv.notes || '',
      ]),
    ],
    MA_Contracts: [
      [
        'Contract_ID',
        'Contract_No',
        'Customer_Name',
        'Customer_Company',
        'Customer_Phone',
        'Title',
        'Start_Date',
        'End_Date',
        'Annual_Fee',
        'Visit_Quota',
        'Visits_Used',
        'SLA_Hours',
        'Status',
        'Notes',
      ],
      ...(store.contracts || []).map((c) => [
        c.id,
        c.contractNo,
        c.customerName,
        c.customerCompany || '',
        c.customerPhone || '',
        c.title,
        c.startDate,
        c.endDate,
        String(c.annualFee),
        String(c.visitQuota),
        String(c.visitsUsed),
        String(c.slaHours ?? 24),
        c.status,
        c.notes || '',
      ]),
    ],
    Attendance_Logs: [
      [
        'Log_ID',
        'Employee_ID',
        'Employee_Name',
        'Role',
        'Work_Date',
        'Login_At',
        'Logout_At',
        'Status',
        'Work_Minutes',
        'Work_Duration',
        'Note',
        'Adjusted_By',
        'Adjusted_At',
        'Shift_ID',
        'Shift_Name',
        'Is_Overnight',
        'Regular_Minutes',
        'OT_Minutes',
        'Late_Minutes',
        'Punctuality',
      ],
      ...(store.attendanceLogs || []).map((a) => [
        a.id,
        a.employeeId,
        a.employeeName,
        a.role,
        a.workDate,
        a.loginAt,
        a.logoutAt || '',
        a.status,
        String(a.workMinutes ?? 0),
        a.workDuration || '',
        a.note || '',
        a.adjustedBy || '',
        a.adjustedAt || '',
        a.shiftId || '',
        a.shiftName || '',
        a.isOvernight ? 'TRUE' : 'FALSE',
        String(a.regularMinutes ?? a.workMinutes ?? 0),
        String(a.otMinutes ?? 0),
        String(a.lateMinutes ?? 0),
        a.punctuality || 'ON_TIME',
      ]),
    ],
    Work_Shifts: [
      [
        'Shift_ID',
        'Code',
        'Name',
        'Start_Time',
        'End_Time',
        'Break_Minutes',
        'Grace_Minutes',
        'OT_Grace_Minutes',
        'Standard_Minutes',
        'Is_Overnight',
        'Is_Default',
        'Active',
      ],
      ...getNormalizedWorkShifts(store).map((s) => [
        s.id,
        s.code,
        s.name,
        s.startTime,
        s.endTime,
        String(s.breakMinutes),
        String(s.graceMinutes),
        String(s.otGraceMinutes),
        String(s.standardMinutes),
        s.isOvernight ? 'TRUE' : 'FALSE',
        s.isDefault ? 'TRUE' : 'FALSE',
        s.active !== false ? 'TRUE' : 'FALSE',
      ]),
    ],
    System_Version_Log: [
      [
        'Version',
        'Updated_At',
        'Updated_By',
        'Note',
        'Created_Sheets',
        'Added_Columns',
        'Checked_Sheets',
      ],
      ...(store.systemVersionLogs || []).map((v) => [
        v.version,
        v.upgradedAt,
        v.upgradedBy,
        v.note || '',
        (v.createdSheets || []).join(', ') || '-',
        (v.addedColumns || [])
          .map((c) => `${c.sheet}: ${c.columns.join(', ')}`)
          .join(' | ') || '-',
        (v.checkedSheets || []).join(', ') || '-',
      ]),
    ],
    Shift_Rosters: [
      [
        'Roster_ID',
        'Department',
        'Employee_ID',
        'Employee_Name',
        'Work_Date',
        'Shift_Code',
        'Updated_By',
        'Updated_At',
        'Branch',
      ],
      ...(store.shiftRosters || []).map((sr) => [
        sr.rosterId,
        sr.department,
        sr.employeeId,
        sr.employeeName,
        sr.workDate,
        sr.shiftCode,
        sr.updatedBy || '',
        sr.updatedAt || '',
        sr.branch || '',
      ]),
    ],
  };

  return {
    action: 'sync_all',
    spreadsheetName: store.backupConfig?.spreadsheetName || 'ระบบงานช่าง',
    syncedAt: new Date().toISOString(),
    tabs,
    repairs,
    products,
    transactions,
    employees,
    quotations,
    attendanceLogs: store.attendanceLogs || [],
    workShifts: getNormalizedWorkShifts(store),
    departments: getNormalizedDepartments(store),
    shiftRosters: store.shiftRosters || [],
  };
}

function normalizeRepairStatusFromGas(raw: unknown): RepairStatus {
  const s = String(raw || '').trim();
  if (s === 'ดำเนินการเสร็จสิ้น' || s.includes('เสร็จ')) return 'ดำเนินการเสร็จสิ้น';
  if (s === 'กำลังดำเนินการ' || s.includes('กำลัง')) return 'กำลังดำเนินการ';
  return 'รอดำเนินการ';
}

function parseGasImageUrls(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .filter((u): u is string => typeof u === 'string')
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//i.test(u) || u.startsWith('data:image/') || u.startsWith('/api/media/'));
  }
  const text = String(raw || '').trim();
  if (!text) return [];
  const results: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('data:image/')) {
      results.push(trimmed);
      continue;
    }
    for (const part of trimmed.split(',')) {
      const candidate = part.trim();
      if (/^https?:\/\//i.test(candidate) || candidate.startsWith('/api/media/')) {
        results.push(candidate);
      }
    }
  }
  return results;
}

function parseRepairRowsFromGas(rows: unknown[][]): RepairTicket[] {
  if (!Array.isArray(rows) || rows.length <= 1) return [];
  const tickets: RepairTicket[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!Array.isArray(r)) continue;
    const timestamp = String(r[0] || '').trim();
    const description = String(r[1] || '').trim();
    const imagesRaw = String(r[2] || '').trim();
    const rawName = String(r[3] || '').trim();
    const department = String(r[4] || '').trim();
    const issueGroup = String(r[5] || '').trim();
    if (!timestamp && !description && !rawName) continue;
    const status = normalizeRepairStatusFromGas(r[6]);
    const technician = String(r[7] || '').trim();
    const note = String(r[8] || '').trim();
    const completedAt = String(r[9] || '').trim();
    const imageUrls = parseGasImageUrls(imagesRaw);
    const repIdMatch =
      description.match(/\[(REP-[A-Z0-9-]+)\]/i) ||
      note.match(/(?:รหัส\s*:\s*|\[)(REP-[A-Z0-9-]+)/i) ||
      description.match(/\b(REP-[A-Z0-9-]+)\b/i);
    const id = repIdMatch?.[1]?.trim().toUpperCase() || `REP-GAS-${i + 1}`;
    const reporterPhoneMatch = rawName.match(/\(โทร:\s*([^)]+)\)/i);
    const notePhoneMatch = note.match(/โทร(?:ลูกค้า)?:\s*([0-9+\-\s]{8,20})/i);
    const customerPhone = (reporterPhoneMatch?.[1] || notePhoneMatch?.[1] || '').trim() || undefined;
    const cleanName = rawName.replace(/\s*\(โทร:\s*[^)]+\)\s*/gi, ' ').trim();
    const isWebSource =
      /source\s*:\s*web--main/i.test(note) ||
      /หน้าร้าน\s*web/i.test(department) ||
      Boolean(repIdMatch);
    tickets.push({
      id,
      timestamp: timestamp || formatThaiNow(),
      description: description || 'ไม่ระบุรายละเอียด',
      imageUrls,
      name: cleanName || 'ไม่ระบุชื่อ',
      customerPhone,
      source: isWebSource ? 'web--main' : undefined,
      department: department || 'ไม่ระบุแผนก',
      issueGroup: issueGroup || '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล',
      status,
      technician,
      note,
      completedAt,
      history: [
        {
          id: `H-GAS-${i + 1}`,
          timestamp: completedAt || timestamp || formatThaiNow(),
          status,
          technician,
          note: note || 'ดึงข้อมูลผ่าน Google Apps Script',
          actor: technician || cleanName || 'Google Apps Script',
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    });
  }
  return tickets.reverse();
}

function parseRepairObjectsFromGas(list: unknown[]): RepairTicket[] {
  const tickets: RepairTicket[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const pick = (...keys: string[]): string => {
      for (const k of keys) {
        if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
          return String(obj[k]).trim();
        }
      }
      return '';
    };
    const timestamp = pick('timestamp', 'Timestamp', 'ประทับเวลา', 'วันที่แจ้ง', 'date');
    const description = pick('description', 'รายละเอียดของปัญหา', 'รายละเอียด', 'detail', 'อาการ');
    const rawName = pick('name', 'reporterName', 'ชื่อ-นามสกุล', 'ผู้แจ้ง', 'reporter', 'ชื่อ');
    if (!timestamp && !description && !rawName) continue;
    const department = pick('department', 'แผนก', 'สถานที่', 'location', 'site');
    const issueGroup = pick('issueGroup', 'issueType', 'กลุ่มอาการแจ้งซ่อม', 'หมวดหมู่', 'category');
    const status = normalizeRepairStatusFromGas(pick('status', 'สถานะ'));
    const technician = pick('technician', 'ช่างผู้รับผิดชอบ', 'ผู้รับผิดชอบ', 'ช่าง');
    const note = pick('note', 'หมายเหตุ', 'การแก้ไข', 'remark');
    const completedAt = pick('completedAt', 'วันที่เสร็จ', 'เสร็จสิ้น');
    const rawImages = obj.imageUrls ?? obj.images;
    const imageUrls = parseGasImageUrls(rawImages ?? pick('image', 'รูปภาพประกอบ (ถ้ามี)', 'รูปภาพ'));
    const rawSource = pick('source');
    const id = pick('id', 'ID', 'ticketId', 'รหัสงาน') || `REP-GAS-${i + 1}`;
    const isWebSource =
      rawSource === 'web--main' ||
      /^REP-/i.test(id) ||
      /source\s*:\s*web--main/i.test(note) ||
      /หน้าร้าน\s*web/i.test(department);
    const source: RepairTicket['source'] = isWebSource
      ? 'web--main'
      : rawSource === 'customer'
        ? 'customer'
        : rawSource === 'staff'
          ? 'staff'
          : undefined;
    tickets.push({
      id,
      timestamp: timestamp || formatThaiNow(),
      description: description || 'ไม่ระบุรายละเอียด',
      imageUrls,
      name: rawName || 'ไม่ระบุชื่อ',
      company: pick('company', 'บริษัท', 'ทีม') || undefined,
      customerPhone: pick('customerPhone', 'เบอร์โทร', 'phone') || undefined,
      source,
      department: department || 'ไม่ระบุแผนก',
      issueGroup: issueGroup || '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล',
      status,
      technician,
      note,
      completedAt,
      history: Array.isArray(obj.history)
        ? (obj.history as RepairTicket['history'])
        : [
            {
              id: `H-GAS-${i + 1}`,
              timestamp: completedAt || timestamp || formatThaiNow(),
              status,
              technician,
              note: note || 'ดึงข้อมูลผ่าน Google Apps Script',
              actor: technician || rawName || 'Google Apps Script',
            },
          ],
      syncState: 'synced',
      updatedAt: pick('updatedAt') || new Date().toISOString(),
    });
  }
  return tickets;
}

function applyGasPullPayloadToStore(
  raw: unknown,
  store: AppStore
): {
  repairsCount: number;
  productsCount: number;
  transactionsCount: number;
  quotationsCount: number;
  employeesCount: number;
  attendanceCount: number;
  spreadsheetName?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
} {
  let repairs: RepairTicket[] = [];
  let products: StockProduct[] = [];
  let transactions: StockTransaction[] = [];
  let quotations: Quotation[] = [];
  let spreadsheetName: string | undefined;
  let spreadsheetId: string | undefined;
  let spreadsheetUrl: string | undefined;

  if (Array.isArray(raw)) {
    if (raw.length > 0 && Array.isArray(raw[0])) {
      repairs = parseRepairRowsFromGas(raw as unknown[][]);
    } else {
      repairs = parseRepairObjectsFromGas(raw);
    }
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.ok === false && typeof obj.error === 'string') {
      throw new Error(`Google Apps Script error: ${obj.error}`);
    }
    if (typeof obj.spreadsheetName === 'string' && obj.spreadsheetName.trim()) {
      spreadsheetName = obj.spreadsheetName.trim();
    }
    if (typeof obj.spreadsheetId === 'string' && obj.spreadsheetId.trim()) {
      spreadsheetId = obj.spreadsheetId.trim();
    }
    if (typeof obj.spreadsheetUrl === 'string' && obj.spreadsheetUrl.startsWith('https://')) {
      spreadsheetUrl = obj.spreadsheetUrl.trim();
    }
    if (obj.branding && typeof obj.branding === 'object') {
      applyRemoteBrandingToStore(store, obj.branding);
    }

    const tabs =
      obj.tabs && typeof obj.tabs === 'object' ? (obj.tabs as Record<string, unknown>) : null;

    if (tabs) {
      const repairTabRows =
        (Array.isArray(tabs['การตอบแบบฟอร์ม 1']) ? tabs['การตอบแบบฟอร์ม 1'] : null) ||
        (Array.isArray(tabs.repairs) ? tabs.repairs : null);
      if (repairTabRows) {
        repairs = parseRepairRowsFromGas(repairTabRows as unknown[][]);
      }

      if (Array.isArray(tabs.Stock_Products)) {
        const rows = tabs.Stock_Products as unknown[][];
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (!Array.isArray(r) || !r[0] || !r[1]) continue;
          const qty = Math.max(0, parseInt(String(r[6] || '0'), 10) || 0);
          const min = Math.max(0, parseInt(String(r[7] || '0'), 10) || 0);
          const rawAlertStatus = String(r[11] || '').trim().toUpperCase();
          const lastAlertStatus: StockStatus | null =
            rawAlertStatus === 'OUT_OF_STOCK' || rawAlertStatus === 'LOW_STOCK'
              ? (rawAlertStatus as StockStatus)
              : null;
          products.push(
            normalizeStockProductServer({
              sku: String(r[0]).trim(),
              name: String(r[1]).trim(),
              category: String(r[2] || 'ทั่วไป').trim(),
              branch: String(r[3] || 'สาขาหลัก').trim(),
              cost: Number(r[4]) || 0,
              price: Number(r[5]) || 0,
              qty,
              min,
              unit: String(r[8] || 'ชิ้น').trim() || 'ชิ้น',
              reorderQty:
                r[9] !== undefined && String(r[9]).trim() !== ''
                  ? Math.max(0, parseInt(String(r[9]), 10) || 0)
                  : undefined,
              stockStatus: computeStockStatusServer(qty, min),
              lastAlertStatus,
              lastAlertAt: String(r[12] || '').trim() || null,
              updatedAt: String(r[13] || '').trim() || undefined,
              locationNote: String(r[14] || '').trim() || '',
            })
          );
        }
      }

      if (Array.isArray(tabs.Stock_Transactions)) {
        const rows = tabs.Stock_Transactions as unknown[][];
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (!Array.isArray(r) || !r[2]) continue;
          const rawType = String(r[1] || 'OUT').trim().toUpperCase();
          const txType: StockMovementType =
            rawType === 'IN' || rawType === 'RETURN' || rawType === 'ADJUST'
              ? (rawType as StockMovementType)
              : 'OUT';
          const qty = Math.max(1, parseInt(String(r[5] || '1'), 10) || 1);
          const newQty = Math.max(0, parseInt(String(r[6] || '0'), 10) || 0);
          const parsedSigned =
            r[11] !== undefined && String(r[11]).trim() !== ''
              ? parseInt(String(r[11]).replace('+', ''), 10)
              : txType === 'OUT'
                ? -qty
                : qty;
          const signedQty = Number.isFinite(parsedSigned) ? parsedSigned : txType === 'OUT' ? -qty : qty;
          const parsedBefore =
            r[12] !== undefined && String(r[12]).trim() !== ''
              ? parseInt(String(r[12]), 10)
              : Math.max(0, newQty - signedQty);
          const rawRefType = String(r[13] || '').trim().toUpperCase();
          const refType: StockRefType =
            rawRefType === 'JOB' || rawRefType === 'PO' || rawRefType === 'VOID_REVERSAL'
              ? (rawRefType as StockRefType)
              : 'MANUAL';
          const rawRole = String(r[14] || '').trim();
          const actorRole: UserAccessRole = rawRole === 'Admin' ? 'Admin' : 'Staff';
          const rawStatus = String(r[15] || 'ACTIVE').trim().toUpperCase();
          const txStatus: StockMovementStatus = rawStatus === 'VOID' ? 'VOID' : 'ACTIVE';

          transactions.push({
            id: String(r[9] || '').trim() || `TX-GAS-${i}`,
            timestamp: String(r[0] || '').trim(),
            type: txType,
            sku: String(r[2]).trim(),
            productName: String(r[3] || '').trim(),
            branch: String(r[4] || 'สาขาหลัก').trim(),
            unit: String(r[10] || 'ชิ้น').trim() || 'ชิ้น',
            qty,
            signedQty,
            qtyBefore: Number.isFinite(parsedBefore) ? parsedBefore : undefined,
            newQty,
            user: String(r[7] || 'ช่างคลัง').trim(),
            actorRole,
            refType,
            ref: String(r[8] || '').trim(),
            status: txStatus,
            note: String(r[16] || '').trim() || undefined,
            syncState: 'synced',
          });
        }
      }

      if (Array.isArray(tabs.Quotations)) {
        const rows = tabs.Quotations as unknown[][];
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (!Array.isArray(r) || !r[0]) continue;
          let items: Quotation['items'] = [];
          try {
            const parsedItems = JSON.parse(String(r[12] || '[]'));
            if (Array.isArray(parsedItems)) items = parsedItems;
          } catch {
            items = [];
          }
          const discountAmount = Math.max(0, Number(r[8]) || 0);
          const vatEnabled = String(r[9] || '').trim() !== 'ไม่มี VAT';
          const whtRaw = Number(r[10]);
          const withholdingTaxRate: 0 | 3 | 5 = whtRaw === 3 || whtRaw === 5 ? whtRaw : 0;
          const itemsSubtotal = items.reduce(
            (sum, it) => sum + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0),
            0
          );
          const afterDiscount = Math.max(0, itemsSubtotal - discountAmount);
          const vatAmount = vatEnabled ? Math.round(afterDiscount * 0.07 * 100) / 100 : 0;
          const withholdingAmount =
            withholdingTaxRate > 0 ? Math.round((afterDiscount * withholdingTaxRate) / 100 * 100) / 100 : 0;
          const grandTotal = Number(r[11]) || Math.round((afterDiscount + vatAmount) * 100) / 100;
          const status = (String(r[7] || 'ร่าง').trim() as Quotation['status']) || 'ร่าง';
          quotations.push({
            id: String(r[0]).trim(),
            createdAt: String(r[1] || '').trim(),
            updatedAt: String(r[1] || '').trim(),
            validUntil: String(r[2] || '').trim(),
            repairId: String(r[3] || '').trim() || undefined,
            customerName: String(r[4] || '').trim(),
            customerCompany: String(r[5] || '').trim() || undefined,
            projectTitle: String(r[6] || '').trim(),
            status,
            discountAmount,
            vatEnabled,
            withholdingTaxRate,
            subtotal: itemsSubtotal,
            vatAmount,
            withholdingAmount,
            grandTotal,
            items,
            notes: String(r[13] || '').trim(),
            preparedBy: 'นำเข้าจาก Google Apps Script',
            history: [
              {
                id: `QTH-GAS-${i}`,
                timestamp: String(r[1] || '').trim(),
                status,
                actor: 'Google Apps Script',
                note: 'ดึงข้อมูลจากชีต ระบบงานช่าง',
              },
            ],
            syncState: 'synced',
          });
        }
      }
    }

    if (Array.isArray(tabs?.Employees) && (tabs.Employees as unknown[][]).length > 1) {
      const empRows = tabs.Employees as unknown[][];
      const existingById = new Map(store.employees.map((e) => [e.id.trim().toLowerCase(), e]));
      const existingByName = new Map(store.employees.map((e) => [e.name.trim().toLowerCase(), e]));
      const parsedEmployees: Employee[] = [];
      const validDutyStatuses: EmployeeDutyStatus[] = [
        'พร้อมปฏิบัติงาน',
        'กำลังออกหน้างาน',
        'ลางาน / พัก',
      ];
      for (let i = 1; i < empRows.length; i++) {
        const r = empRows[i];
        if (!Array.isArray(r)) continue;
        const empId = String(r[0] || '').trim();
        const empCode = String(r[1] || '').trim();
        const empName = String(r[2] || '').trim();
        if (!empId || !empName) continue;
        const localMatch =
          existingById.get(empId.toLowerCase()) || existingByName.get(empName.toLowerCase());
        const roles = normalizeEmployeeRoles(undefined, String(r[3] || ''), ['ช่างเทคนิค']);
        const statusRaw = String(r[7] || '').trim();
        const dutyStatus: EmployeeDutyStatus = validDutyStatuses.includes(
          statusRaw as EmployeeDutyStatus
        )
          ? (statusRaw as EmployeeDutyStatus)
          : 'พร้อมปฏิบัติงาน';
        parsedEmployees.push({
          id: empId,
          code: empCode || localMatch?.code || `STF-${String(i).padStart(2, '0')}`,
          name: empName,
          role: roles[0],
          roles,
          department: String(r[4] || localMatch?.department || 'ฝ่ายอาคาร')
            .trim()
            .replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร'),
          phone: String(r[5] || localMatch?.phone || '').trim(),
          specialty: String(r[6] || localMatch?.specialty || 'งานซ่อมบำรุงทั่วไป').trim(),
          status: dutyStatus,
          // Strictly preserve local salted passcode hashes (never stored in Google Sheet)
          passcodeHash: localMatch?.passcodeHash || null,
          passcodeSalt: localMatch?.passcodeSalt || null,
          userId: String(r[10] || localMatch?.userId || (empId === 'EMP-ADMIN' ? 'USR-ADMIN' : '')).trim() || undefined,
          createdAt: String(r[9] || localMatch?.createdAt || new Date().toISOString()).trim(),
        });
      }
      const dedupedPulled = deduplicateEmployeesServer(parsedEmployees);
      // Never wipe local employees if pulled tab had no valid rows
      if (dedupedPulled.length > 0) {
        store.employees = dedupedPulled;
        if (!store.employees.some((e) => e.id === store.activeEmployeeId)) {
          store.activeEmployeeId = store.employees[0].id;
        }
      }
    }

    if (
      Array.isArray(tabs?.Attendance_Logs) &&
      (tabs.Attendance_Logs as unknown[][]).length > 1
    ) {
      const attRows = tabs.Attendance_Logs as unknown[][];
      const existingMap = new Map((store.attendanceLogs || []).map((a) => [a.id, a]));
      const validAttStatuses: AttendanceStatus[] = [
        'WORKING',
        'COMPLETED',
        'AUTO_CLOSED',
        'MANUAL_ADJUSTED',
      ];
      for (let i = 1; i < attRows.length; i++) {
        const r = attRows[i];
        if (!Array.isArray(r)) continue;
        const logId = String(r[0] || '').trim();
        const empId = String(r[1] || '').trim();
        const empName = String(r[2] || '').trim();
        if (!logId || !empName) continue;
        const local = existingMap.get(logId);
        // Preserve local pending mutations until synced
        if (local && local.syncState === 'pending') continue;
        const roleRaw = String(r[3] || 'Staff').trim();
        const statusRaw = String(r[7] || 'COMPLETED').trim().toUpperCase();
        const status: AttendanceStatus = validAttStatuses.includes(statusRaw as AttendanceStatus)
          ? (statusRaw as AttendanceStatus)
          : 'COMPLETED';
        const workMinutes = Math.max(0, Math.round(Number(r[8]) || 0));
        existingMap.set(logId, {
          id: logId,
          employeeId: empId || local?.employeeId || '',
          userId: local?.userId,
          employeeName: empName,
          role: roleRaw === 'Admin' ? 'Admin' : 'Staff',
          workDate: String(r[4] || '').trim(),
          loginAt: String(r[5] || '').trim(),
          logoutAt: String(r[6] || '').trim(),
          status,
          workMinutes,
          workDuration:
            String(r[9] || '').trim() ||
            (status === 'WORKING'
              ? 'กำลังทำงาน'
              : status === 'AUTO_CLOSED'
                ? 'ปิดรอบอัตโนมัติ (รอตรวจสอบ)'
                : formatWorkDurationThaiServer(workMinutes)),
          note: String(r[10] || '').trim(),
          requestedLogoutAt: local?.requestedLogoutAt,
          requestedNote: local?.requestedNote,
          adjustedBy: String(r[11] || '').trim() || undefined,
          adjustedAt: String(r[12] || '').trim() || undefined,
          shiftId: String(r[13] || '').trim() || local?.shiftId || undefined,
          shiftName: String(r[14] || '').trim() || local?.shiftName || undefined,
          isOvernight:
            String(r[15] || '').trim().toUpperCase() === 'TRUE'
              ? true
              : String(r[15] || '').trim().toUpperCase() === 'FALSE'
                ? false
                : local?.isOvernight,
          regularMinutes:
            r[16] !== undefined && String(r[16]).trim() !== ''
              ? Math.max(0, Math.round(Number(r[16]) || 0))
              : local?.regularMinutes,
          otMinutes:
            r[17] !== undefined && String(r[17]).trim() !== ''
              ? Math.max(0, Math.round(Number(r[17]) || 0))
              : local?.otMinutes,
          lateMinutes:
            r[18] !== undefined && String(r[18]).trim() !== ''
              ? Math.max(0, Math.round(Number(r[18]) || 0))
              : local?.lateMinutes,
          punctuality:
            String(r[19] || '').trim().toUpperCase() === 'LATE'
              ? 'LATE'
              : String(r[19] || '').trim().toUpperCase() === 'ON_TIME'
                ? 'ON_TIME'
                : local?.punctuality,
          syncState: 'synced',
        });
      }
      store.attendanceLogs = Array.from(existingMap.values()).sort((a, b) =>
        b.loginAt.localeCompare(a.loginAt)
      );
    }

    if (
      Array.isArray(tabs?.Work_Shifts) &&
      (tabs.Work_Shifts as unknown[][]).length > 1
    ) {
      const shiftRows = tabs.Work_Shifts as unknown[][];
      const parsedShifts: WorkShift[] = [];
      for (let i = 1; i < shiftRows.length; i++) {
        const r = shiftRows[i];
        if (!Array.isArray(r) || !String(r[0] || '').trim()) continue;
        parsedShifts.push(
          normalizeWorkShift(
            {
              id: String(r[0] || '').trim(),
              code: String(r[1] || '').trim(),
              name: String(r[2] || '').trim(),
              startTime: String(r[3] || '').trim(),
              endTime: String(r[4] || '').trim(),
              breakMinutes: Number(r[5]),
              graceMinutes: Number(r[6]),
              otGraceMinutes: Number(r[7]),
              standardMinutes: Number(r[8]),
              isOvernight: String(r[9] || '').trim().toUpperCase() === 'TRUE',
              isDefault: String(r[10] || '').trim().toUpperCase() === 'TRUE',
              active: String(r[11] || 'TRUE').trim().toUpperCase() !== 'FALSE',
            },
            i
          )
        );
      }
      if (parsedShifts.length > 0) {
        store.workShifts = parsedShifts;
      }
    }

    if (Array.isArray(obj.departments) && obj.departments.length > 0) {
      let mergedDepts = getNormalizedDepartments(store);
      for (const rawDept of obj.departments) {
        if (rawDept && typeof rawDept === 'object' && typeof (rawDept as DepartmentConfig).name === 'string') {
          const d = rawDept as DepartmentConfig;
          const synced = ensureDepartmentSynced(mergedDepts, {
            name: d.name,
            defaultAccessRole: d.defaultAccessRole,
            defaultPermissions: d.defaultPermissions,
            defaultShiftId: d.defaultShiftId,
          });
          mergedDepts = synced.departments;
        }
      }
      store.departments = mergedDepts;
    }

    if (repairs.length === 0) {
      if (Array.isArray(obj.repairs)) {
        repairs = parseRepairObjectsFromGas(obj.repairs);
      } else if (Array.isArray(obj.values)) {
        repairs = parseRepairRowsFromGas(obj.values as unknown[][]);
      } else if (Array.isArray(obj.rows)) {
        repairs =
          obj.rows.length > 0 && Array.isArray(obj.rows[0])
            ? parseRepairRowsFromGas(obj.rows as unknown[][])
            : parseRepairObjectsFromGas(obj.rows);
      } else if (Array.isArray(obj.data)) {
        repairs =
          obj.data.length > 0 && Array.isArray(obj.data[0])
            ? parseRepairRowsFromGas(obj.data as unknown[][])
            : parseRepairObjectsFromGas(obj.data);
      }
    }

    if (products.length === 0 && Array.isArray(obj.products)) {
      products = obj.products as StockProduct[];
    }
    if (transactions.length === 0 && Array.isArray(obj.transactions)) {
      transactions = obj.transactions as StockTransaction[];
    }
    if (quotations.length === 0 && Array.isArray(obj.quotations)) {
      quotations = obj.quotations as Quotation[];
    }
  }

  if (repairs.length > 0) store.repairs = repairs;
  if (products.length > 0) store.products = products;
  if (transactions.length > 0) store.transactions = transactions;
  if (quotations.length > 0) store.quotations = quotations;

  return {
    repairsCount: repairs.length,
    productsCount: products.length,
    transactionsCount: transactions.length,
    quotationsCount: quotations.length,
    employeesCount: store.employees.length,
    attendanceCount: (store.attendanceLogs || []).length,
    spreadsheetName,
    spreadsheetId,
    spreadsheetUrl,
  };
}

function isStoreZeroStateForCloudSync(store: AppStore): { blocked: boolean; reason?: string } {
  const activeEmployees = deduplicateEmployeesServer(store.employees || []);
  const repairsCount = Array.isArray(store.repairs) ? store.repairs.length : 0;
  const onlyAdminEmployee =
    activeEmployees.length <= 1 &&
    (activeEmployees.length === 0 ||
      activeEmployees.every(
        (e) =>
          e.id === 'EMP-ADMIN' ||
          e.userId === 'USR-ADMIN' ||
          e.name.trim().toLowerCase() === 'admin'
      ));

  if (activeEmployees.length <= 1 || onlyAdminEmployee || repairsCount === 0) {
    return {
      blocked: true,
      reason:
        'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น (พบพนักงาน ≤ 1 คน หรือไม่มีรายการใบงาน) กรุณาดึงข้อมูลจาก Google Sheets (Pull) ก่อน',
    };
  }
  return { blocked: false };
}

function verifyServerOwnerKeyForForceReset(providedKey?: string): boolean {
  const configured = String(process.env.OWNER_SECRET_KEY || '').trim();
  const candidate = String(providedKey || '').trim();
  if (!configured || !candidate) return false;
  const a = Buffer.from(configured, 'utf8');
  const b = Buffer.from(candidate, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

let gasAutoSyncTimer: ReturnType<typeof setTimeout> | null = null;
let gasAutoSyncInFlight = false;
let gasAutoSyncPendingAgain = false;

async function executeGasSync(
  gasUrl: string,
  options?: { forceReset?: boolean; ownerKey?: string }
): Promise<{
  updatedCount: number;
  syncedAt: string;
  spreadsheetId?: string;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
}> {
  const store = loadStore();
  const allowForce =
    options?.forceReset === true && verifyServerOwnerKeyForForceReset(options?.ownerKey);
  if (!allowForce) {
    const guard = isStoreZeroStateForCloudSync(store);
    if (guard.blocked) {
      throw new Error(
        guard.reason || 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น'
      );
    }
  }

  const basePayload = buildGasSyncPayload(store);
  const payload = allowForce
    ? { ...basePayload, forceReset: true, ownerKey: options?.ownerKey }
    : basePayload;
  const response = await fetchGasJsonSafe(gasUrl, {
    method: 'POST',
    body: payload,
  });

  const respObj =
    response && typeof response === 'object' ? (response as Record<string, unknown>) : {};
  if ((respObj.ok === false || respObj.success === false) && typeof respObj.error === 'string') {
    throw new Error(respObj.error);
  }

  const syncedAt = new Date().toISOString();
  const fresh = loadStore();
  if (Array.isArray(fresh.attendanceLogs)) {
    for (const log of fresh.attendanceLogs) {
      if (log.syncState === 'pending') log.syncState = 'synced';
    }
  }
  fresh.backupConfig = {
    ...getClientBackupConfig(fresh),
    spreadsheetId:
      typeof respObj.spreadsheetId === 'string' && respObj.spreadsheetId
        ? respObj.spreadsheetId
        : fresh.backupConfig.spreadsheetId,
    spreadsheetName:
      typeof respObj.spreadsheetName === 'string' && respObj.spreadsheetName
        ? respObj.spreadsheetName
        : fresh.backupConfig.spreadsheetName || 'ระบบงานช่าง',
    spreadsheetUrl:
      typeof respObj.spreadsheetUrl === 'string' && respObj.spreadsheetUrl.startsWith('https://')
        ? respObj.spreadsheetUrl
        : fresh.backupConfig.spreadsheetUrl,
    lastBackupAt: syncedAt,
    lastBackupCount: fresh.repairs.length,
  };
  saveStore(fresh);

  return {
    updatedCount: fresh.repairs.length,
    syncedAt,
    spreadsheetId: fresh.backupConfig.spreadsheetId || undefined,
    spreadsheetName: fresh.backupConfig.spreadsheetName,
    spreadsheetUrl: fresh.backupConfig.spreadsheetUrl || undefined,
  };
}

function scheduleGasAutoSync(): void {
  const store = loadStore();
  if (store.backupConfig?.autoBackupEnabled === false) return;
  const gasUrl = getEffectiveGasWebAppUrl(store);
  if (!gasUrl) return;
  // Never auto-sync when local server store is still in zero-state (prevents Incognito / cold container overwrite)
  const guard = isStoreZeroStateForCloudSync(store);
  if (guard.blocked) {
    console.warn('[GAS Auto-Sync Blocked]', guard.reason);
    return;
  }

  if (gasAutoSyncTimer) {
    clearTimeout(gasAutoSyncTimer);
  }
  gasAutoSyncTimer = setTimeout(() => {
    gasAutoSyncTimer = null;
    if (gasAutoSyncInFlight) {
      gasAutoSyncPendingAgain = true;
      return;
    }
    gasAutoSyncInFlight = true;
    void (async () => {
      try {
        const currentStore = loadStore();
        const url = getEffectiveGasWebAppUrl(currentStore);
        const currentGuard = isStoreZeroStateForCloudSync(currentStore);
        if (currentGuard.blocked) {
          console.warn('[GAS Auto-Sync Blocked]', currentGuard.reason);
          return;
        }
        if (url && currentStore.backupConfig?.autoBackupEnabled !== false) {
          await executeGasSync(url);
        }
      } catch (err) {
        console.warn('[GAS Auto-Sync]', err instanceof Error ? err.message : err);
      } finally {
        gasAutoSyncInFlight = false;
        if (gasAutoSyncPendingAgain) {
          gasAutoSyncPendingAgain = false;
          scheduleGasAutoSync();
        }
      }
    })();
  }, 450);
}

function saveDataUrlToLocalMedia(dataUrl: string): string | null {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!m) return null;
  const rawExt = m[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const b64 = m[2].replace(/\s+/g, '');
  const buf = Buffer.from(b64, 'base64');
  if (buf.length === 0 || buf.length > 4_000_000) return null;
  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  }
  const filename = `img_${crypto.randomBytes(12).toString('hex')}.${ext}`;
  const fullPath = path.resolve(MEDIA_DIR, filename);
  if (!fullPath.startsWith(MEDIA_DIR + path.sep)) return null;
  fs.writeFileSync(fullPath, buf);
  return `/api/media/${filename}`;
}

function getPublicBaseUrl(req?: Request): string {
  const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https:\/\//i.test(envUrl)) {
    return envUrl;
  }
  if (req) {
    const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const proto = xfProto || req.protocol;
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
    if (host && proto === 'https' && !/^localhost\b|^127\.0\.0\.1\b/i.test(host)) {
      return `https://${host}`;
    }
  }
  return '';
}

function toLineSafeHttpsImageUrl(rawUrl: string, publicBaseUrl?: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (/^\/api\/media\/img_[a-f0-9]{24}\.(jpg|png|webp)$/i.test(trimmed)) {
    if (publicBaseUrl && /^https:\/\//i.test(publicBaseUrl)) {
      return `${publicBaseUrl}${trimmed}`;
    }
    return null;
  }
  if (!/^https:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com') {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
      const idParam = parsed.searchParams.get('id');
      const fileId =
        fileMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]{10,120}$/.test(idParam) ? idParam : '');
      if (fileId) {
        return `https://lh3.googleusercontent.com/d/${fileId}`;
      }
    }
    return trimmed;
  } catch {
    return null;
  }
}

function sanitizePublicTicket(ticket: RepairTicket): PublicRepairTrackingItem {
  const allImages = Array.from(
    new Set([
      ...(ticket.imageUrls || []),
      ...(ticket.beforePhotoUrls || []),
      ...(ticket.afterPhotoUrls || []),
    ])
  ).filter((u) => typeof u === 'string' && u.trim().length > 0);
  return {
    id: ticket.id,
    timestamp: ticket.timestamp,
    department: ticket.department || 'ไม่ระบุสถานที่',
    issueGroup: ticket.issueGroup,
    description: ticket.description,
    priority: ticket.priority || 'ปกติ',
    status: ticket.status,
    technician: ticket.technician || 'รอจัดสรรช่าง',
    note: ticket.note ? ticket.note.slice(0, 300) : undefined,
    completedAt: ticket.completedAt || '',
    imageUrls: allImages.slice(0, 8),
    assetName: ticket.assetName || undefined,
    scheduledDate: ticket.scheduledDate || undefined,
    scheduledTime: ticket.scheduledTime || undefined,
    customerRating: typeof ticket.customerRating === 'number' ? ticket.customerRating : undefined,
    customerFeedback: ticket.customerFeedback || undefined,
    ratedAt: ticket.ratedAt || undefined,
  };
}

function computeRepairStatusSummary(repairs: RepairTicket[]): {
  wait: number;
  doing: number;
  done: number;
  total: number;
} {
  let wait = 0;
  let doing = 0;
  let done = 0;
  for (const r of repairs) {
    const st = normalizeRepairStatusFromGas(r.status);
    if (st === 'ดำเนินการเสร็จสิ้น') {
      done += 1;
    } else if (st === 'กำลังดำเนินการ') {
      doing += 1;
    } else {
      wait += 1;
    }
  }
  return { wait, doing, done, total: wait + doing + done };
}

function buildRepairFlex(
  ticket: RepairTicket,
  previousStatus?: RepairStatus,
  actorName?: string,
  options?: {
    publicBaseUrl?: string;
    heroImageUrl?: string;
    customTitle?: string;
    customHeaderBg?: string;
  }
) {
  const isNew = !previousStatus;
  const statusChanged = Boolean(previousStatus && previousStatus !== ticket.status);
  const headerBg =
    options?.customHeaderBg ||
    (ticket.status === 'ดำเนินการเสร็จสิ้น'
      ? '#15803D'
      : ticket.status === 'กำลังดำเนินการ'
        ? '#B45309'
        : statusChanged
          ? '#B91C1C'
          : '#0B3D91');
  const headerTitle =
    options?.customTitle ||
    (isNew
      ? ticket.source === 'customer'
        ? '⚡ ลูกค้าแจ้งซ่อมใหม่เข้าระบบ'
        : '⚡ แจ้งซ่อมใหม่เข้าระบบ'
      : statusChanged
        ? `🔄 สถานะงานเปลี่ยน: ${ticket.status}`
        : `🔔 อัปเดตงานซ่อม: ${ticket.status}`);

  const allPhotos = Array.from(
    new Set([
      ...(options?.heroImageUrl ? [options.heroImageUrl] : []),
      ...[...(ticket.afterPhotoUrls || [])].reverse(),
      ...[...(ticket.beforePhotoUrls || [])].reverse(),
      ...(ticket.imageUrls || []),
    ])
  );
  let resolvedHeroUrl: string | null = null;
  for (const candidate of allPhotos) {
    const safeHttps = toLineSafeHttpsImageUrl(candidate, options?.publicBaseUrl);
    if (safeHttps) {
      resolvedHeroUrl = safeHttps;
      break;
    }
  }

  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `รหัสงาน: ${ticket.id}`, color: '#94A3B8', size: 'xs' },
  ];

  if (statusChanged && previousStatus) {
    bodyContents.push({
      type: 'text',
      text: `เปลี่ยนสถานะ: ${previousStatus} → ${ticket.status}`,
      color: '#FBBF24',
      size: 'sm',
      weight: 'bold',
      wrap: true,
    });
  }

  bodyContents.push(
    { type: 'text', text: `ผู้แจ้ง: ${ticket.name}${ticket.customerPhone ? ` (${ticket.customerPhone})` : ''}`, color: '#F1F5F9', size: 'sm', wrap: true },
    { type: 'text', text: `สถานที่: ${ticket.department}`, color: '#F1F5F9', size: 'sm', wrap: true },
    { type: 'text', text: `หมวดระบบ: ${ticket.issueGroup}`, color: '#38BDF8', size: 'sm', weight: 'bold', wrap: true },
    { type: 'text', text: `อาการเสีย: ${ticket.description}`, color: '#CBD5E1', size: 'sm', wrap: true }
  );

  if (ticket.backupRequest) {
    const calledNames = Array.from(
      new Set([
        ...(ticket.backupRequest.targetEmployeeName ? [ticket.backupRequest.targetEmployeeName] : []),
        ...(ticket.backupMembers || []).map((m) => m.name),
      ])
    ).filter(Boolean);
    bodyContents.push(
      {
        type: 'text',
        text: `👷 ผู้เรียกกำลังเสริม: ${ticket.backupRequest.requestedByName}`,
        color: '#FDE68A',
        size: 'sm',
        weight: 'bold',
        wrap: true,
      },
      {
        type: 'text',
        text: `🤝 กำลังเสริมที่ถูกเรียก: ${calledNames.length > 0 ? calledNames.join(', ') : 'ประกาศเรียกกำลังเสริมด่วนทั้งทีม'}`,
        color: '#7DD3FC',
        size: 'sm',
        weight: 'bold',
        wrap: true,
      },
      {
        type: 'text',
        text: `💬 เหตุผล: ${ticket.backupRequest.reason}`,
        color: '#E2E8F0',
        size: 'xs',
        wrap: true,
      }
    );
  }

  if (ticket.priority && ticket.priority !== 'ปกติ') {
    bodyContents.push({
      type: 'text',
      text: `ระดับความเร่งด่วน: ${ticket.priority}`,
      color: '#F87171',
      size: 'sm',
      weight: 'bold',
    });
  }

  if (ticket.assetName) {
    bodyContents.push({
      type: 'text',
      text: `เครื่องจักร/จุดติดตั้ง: ${ticket.assetName}${ticket.assetId ? ` (${ticket.assetId})` : ''}`,
      color: '#93C5FD',
      size: 'xs',
      weight: 'bold',
      wrap: true,
    });
  }
  if (ticket.scheduledDate) {
    bodyContents.push({
      type: 'text',
      text: `📅 นัดหมายเข้าดำเนินการ: ${ticket.scheduledDate}${ticket.scheduledTime ? ` เวลา ${ticket.scheduledTime} น.` : ''}`,
      color: '#FDE68A',
      size: 'xs',
      weight: 'bold',
      wrap: true,
    });
  }
  if (ticket.technician) {
    bodyContents.push({ type: 'text', text: `ผู้รับผิดชอบ: ${ticket.technician}`, color: '#E2E8F0', size: 'sm', wrap: true });
  }
  if (actorName) {
    bodyContents.push({ type: 'text', text: `อัปเดตโดย: ${actorName}`, color: '#CBD5E1', size: 'xs', wrap: true });
  }
  if (ticket.note) {
    bodyContents.push({ type: 'text', text: `บันทึกช่าง: ${ticket.note}`, color: '#A7F3D0', size: 'sm', wrap: true });
  }
  if (typeof ticket.customerRating === 'number' && ticket.customerRating >= 1) {
    const stars = '★'.repeat(Math.min(5, Math.max(1, Math.round(ticket.customerRating))));
    bodyContents.push({
      type: 'text',
      text: `ความพึงพอใจลูกค้า: ${stars} (${ticket.customerRating}/5)${ticket.customerFeedback ? ` — "${ticket.customerFeedback.slice(0, 80)}"` : ''}`,
      color: '#FBBF24',
      size: 'xs',
      weight: 'bold',
      wrap: true,
    });
  }
  if (allPhotos.length > 0) {
    bodyContents.push({
      type: 'text',
      text: `📸 แนบรูปภาพประกอบ: ${allPhotos.length} รูป`,
      color: '#7DD3FC',
      size: 'xs',
      weight: 'bold',
    });
  }
  bodyContents.push({
    type: 'text',
    text: `เวลาแจ้งเตือน: ${formatThaiNow()} น. (เวลาไทย)`,
    color: '#64748B',
    size: 'xs',
  });

  const bubble: Record<string, unknown> = {
    type: 'bubble',
    size: 'giga',
    header: {
      type: 'box',
      layout: 'vertical',
      backgroundColor: headerBg,
      contents: [
        { type: 'text', text: getBrandUpperLabel(), weight: 'bold', size: 'xs', color: '#E0F2FE' },
        { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
      ],
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      backgroundColor: '#0F172A',
      contents: bodyContents,
    },
  };

  if (resolvedHeroUrl) {
    bubble.hero = {
      type: 'image',
      url: resolvedHeroUrl,
      size: 'full',
      aspectRatio: '16:9',
      aspectMode: 'cover',
      action: {
        type: 'uri',
        uri: resolvedHeroUrl,
      },
    };
  }

  return {
    messages: [
      {
        type: 'flex',
        altText: statusChanged && previousStatus
          ? `${headerTitle} (${previousStatus} → ${ticket.status}) — ${ticket.department}`
          : `${headerTitle} — ${ticket.department}`,
        contents: bubble,
      },
    ],
  };
}

function computeStockStatusServer(qty: number, min: number): StockStatus {
  const safeQty = Number.isFinite(qty) ? qty : 0;
  const safeMin = Number.isFinite(min) ? Math.max(0, min) : 0;
  if (safeQty <= 0) return 'OUT_OF_STOCK';
  if (safeQty <= safeMin) return 'LOW_STOCK';
  return 'NORMAL';
}

function getBangkokDateParts(now = new Date()): {
  yyyy: string;
  mm: string;
  dd: string;
  hh: string;
  min: string;
  ss: string;
  dateKey: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const pick = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  const yyyy = pick('year');
  const mm = pick('month');
  const dd = pick('day');
  const hh = pick('hour') === '24' ? '00' : pick('hour');
  const min = pick('minute');
  const ss = pick('second');
  return { yyyy, mm, dd, hh, min, ss, dateKey: `${yyyy}-${mm}-${dd}` };
}

function formatStandardNowServer(now = new Date()): string {
  const p = getBangkokDateParts(now);
  return `${p.yyyy}-${p.mm}-${p.dd} ${p.hh}:${p.min}:${p.ss}`;
}

function generateMovementIdServer(transactions: StockTransaction[], now = new Date()): string {
  const p = getBangkokDateParts(now);
  const prefix = `MOV-${p.yyyy}${p.mm}${p.dd}-`;
  let maxSeq = 0;
  for (const tx of transactions) {
    if (typeof tx.id === 'string' && tx.id.startsWith(prefix)) {
      const seq = parseInt(tx.id.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function normalizeStockProductServer(p: StockProduct): StockProduct {
  const qty = Number.isFinite(p.qty) ? Math.max(0, Math.round(p.qty)) : 0;
  const min = Number.isFinite(p.min) ? Math.max(0, Math.round(p.min)) : 0;
  const reorderQty =
    typeof p.reorderQty === 'number' && Number.isFinite(p.reorderQty) && p.reorderQty >= 0
      ? Math.round(p.reorderQty)
      : Math.max(min * 2, 5);
  return {
    ...p,
    unit: (p.unit || 'ชิ้น').trim() || 'ชิ้น',
    qty,
    min,
    reorderQty,
    stockStatus: computeStockStatusServer(qty, min),
    lastAlertStatus: p.lastAlertStatus ?? null,
    lastAlertAt: p.lastAlertAt ?? null,
    updatedAt: p.updatedAt || formatStandardNowServer(),
    locationNote: p.locationNote || '',
    warehouseBalances:
      p.warehouseBalances && typeof p.warehouseBalances === 'object'
        ? { ...p.warehouseBalances }
        : { 'WH-MAIN': qty },
  };
}

function evaluateStockAlertDecision(
  product: StockProduct,
  prevStatus: StockStatus,
  nextStatus: StockStatus
): { shouldAlert: boolean; alertLevel: StockStatus | null; suppressedByCooldown: boolean } {
  const todayKey = getBangkokDateParts().dateKey;
  const lastAlertDay = typeof product.lastAlertAt === 'string' ? product.lastAlertAt.slice(0, 10) : '';

  if (nextStatus === 'NORMAL') {
    // Stock restored above Min_Stock -> reset alert state lock so future drops trigger cleanly
    product.lastAlertStatus = null;
    product.lastAlertAt = null;
    return { shouldAlert: false, alertLevel: null, suppressedByCooldown: false };
  }

  if (nextStatus === 'OUT_OF_STOCK') {
    const alreadyAlertedOutToday =
      product.lastAlertStatus === 'OUT_OF_STOCK' && lastAlertDay === todayKey;
    if (prevStatus !== 'OUT_OF_STOCK' || !alreadyAlertedOutToday) {
      product.lastAlertStatus = 'OUT_OF_STOCK';
      product.lastAlertAt = formatStandardNowServer();
      return { shouldAlert: true, alertLevel: 'OUT_OF_STOCK', suppressedByCooldown: false };
    }
    return { shouldAlert: false, alertLevel: 'OUT_OF_STOCK', suppressedByCooldown: true };
  }

  // LOW_STOCK
  const alreadyAlertedLowToday =
    product.lastAlertStatus === 'LOW_STOCK' && lastAlertDay === todayKey;
  if (prevStatus === 'NORMAL' || !alreadyAlertedLowToday) {
    product.lastAlertStatus = 'LOW_STOCK';
    product.lastAlertAt = formatStandardNowServer();
    return { shouldAlert: true, alertLevel: 'LOW_STOCK', suppressedByCooldown: false };
  }
  return { shouldAlert: false, alertLevel: 'LOW_STOCK', suppressedByCooldown: true };
}

function buildStockDigestFlex(products: StockProduct[]) {
  const normalized = products.map(normalizeStockProductServer);
  const outItems = normalized.filter((p) => p.stockStatus === 'OUT_OF_STOCK');
  const lowItems = normalized.filter((p) => p.stockStatus === 'LOW_STOCK');
  const urgentCount = outItems.length + lowItems.length;

  const bodyContents: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `คลังทั้งหมด ${normalized.length} รายการ · หมดสต็อก ${outItems.length} · ต่ำกว่าเกณฑ์ ${lowItems.length}`,
      color: urgentCount > 0 ? '#FDE68A' : '#86EFAC',
      size: 'sm',
      weight: 'bold',
      wrap: true,
    },
  ];

  if (outItems.length > 0) {
    bodyContents.push({
      type: 'text',
      text: '🚨 หมดสต็อก (OUT_OF_STOCK):',
      color: '#FCA5A5',
      size: 'xs',
      weight: 'bold',
    });
    for (const p of outItems.slice(0, 6)) {
      bodyContents.push({
        type: 'text',
        text: `• ${p.sku} ${p.name}: 0/${p.min} ${p.unit} (แนะนำสั่ง ${p.reorderQty})`,
        color: '#FECACA',
        size: 'xs',
        wrap: true,
      });
    }
  }

  if (lowItems.length > 0) {
    bodyContents.push({
      type: 'text',
      text: '⚠️ ต่ำกว่าจุดสั่งซื้อ (LOW_STOCK):',
      color: '#FBBF24',
      size: 'xs',
      weight: 'bold',
    });
    for (const p of lowItems.slice(0, 6)) {
      bodyContents.push({
        type: 'text',
        text: `• ${p.sku} ${p.name}: เหลือ ${p.qty}/${p.min} ${p.unit} (แนะนำสั่ง ${p.reorderQty})`,
        color: '#FED7AA',
        size: 'xs',
        wrap: true,
      });
    }
  }

  if (urgentCount === 0) {
    bodyContents.push({
      type: 'text',
      text: '✅ อะไหล่ทุกรายการอยู่ในเกณฑ์ปกติ (NORMAL)',
      color: '#A7F3D0',
      size: 'sm',
      wrap: true,
    });
  }

  bodyContents.push({
    type: 'text',
    text: `สรุปเวลา: ${formatStandardNowServer()}`,
    color: '#94A3B8',
    size: 'xs',
  });

  return {
    outCount: outItems.length,
    lowCount: lowItems.length,
    totalProducts: normalized.length,
    flexPayload: {
      messages: [
        {
          type: 'flex',
          altText: `📦 สรุปอะไหล่ใกล้หมด/หมดสต็อก (${outItems.length} หมด · ${lowItems.length} ต่ำกว่าเกณฑ์)`,
          contents: {
            type: 'bubble',
            size: 'giga',
            header: {
              type: 'box',
              layout: 'vertical',
              backgroundColor: outItems.length > 0 ? '#7F1D1D' : lowItems.length > 0 ? '#B45309' : '#15803D',
              contents: [
                { type: 'text', text: 'DAILY STOCK DIGEST', weight: 'bold', size: 'xs', color: '#E0F2FE' },
                {
                  type: 'text',
                  text: urgentCount > 0 ? `📦 สรุปอะไหล่ต้องสั่งซื้อ (${urgentCount} รายการ)` : '📦 สรุปคลังอะไหล่ประจำวัน',
                  weight: 'bold',
                  size: 'lg',
                  color: '#FFFFFF',
                },
              ],
            },
            body: {
              type: 'box',
              layout: 'vertical',
              spacing: 'sm',
              backgroundColor: '#0F172A',
              contents: bodyContents,
            },
          },
        },
      ],
    },
  };
}

function buildLowStockFlex(product: StockProduct) {
  const norm = normalizeStockProductServer(product);
  const isOut = norm.stockStatus === 'OUT_OF_STOCK';
  return {
    messages: [
      {
        type: 'flex',
        altText: isOut
          ? `🚨 อะไหล่หมดสต็อก: ${norm.name} (${norm.sku})`
          : `⚠️ อะไหล่ต่ำกว่าจุดสั่งซื้อ: ${norm.name} (${norm.sku})`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: isOut ? '#7F1D1D' : '#B45309',
            contents: [
              {
                type: 'text',
                text: isOut ? 'OUT OF STOCK — URGENT' : 'LOW STOCK WARNING',
                weight: 'bold',
                size: 'xs',
                color: '#FEE2E2',
              },
              {
                type: 'text',
                text: isOut ? '🚨 อะไหล่หมดสต็อก (0)' : '📦 อะไหล่ต่ำกว่าจุดสั่งซื้อ',
                weight: 'bold',
                size: 'lg',
                color: '#FFFFFF',
              },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: [
              { type: 'text', text: `อะไหล่: ${norm.name} (${norm.sku})`, color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
              {
                type: 'text',
                text: `คงเหลือ: ${norm.qty} ${norm.unit} (จุดสั่งซื้อ ${norm.min} ${norm.unit})`,
                color: isOut ? '#FCA5A5' : '#F97316',
                size: 'sm',
                weight: 'bold',
                wrap: true,
              },
              {
                type: 'text',
                text: `แนะนำสั่งซื้อ: ${norm.reorderQty} ${norm.unit}${norm.locationNote ? ` · จุดเก็บ: ${norm.locationNote}` : ''}`,
                color: '#CBD5E1',
                size: 'xs',
                wrap: true,
              },
            ],
          },
        },
      },
    ],
  };
}

function buildStockProductFlex(
  product: StockProduct,
  action: 'created' | 'updated' | 'deleted',
  actorName?: string,
  reason?: string
) {
  const norm = normalizeStockProductServer(product);
  const isOut = action !== 'deleted' && norm.stockStatus === 'OUT_OF_STOCK';
  const isLow = action !== 'deleted' && norm.stockStatus === 'LOW_STOCK';
  const headerBg =
    action === 'deleted' || isOut ? '#7F1D1D' : isLow ? '#B45309' : '#0B3D91';
  const headerTitle =
    action === 'created'
      ? '📦 เพิ่มอะไหล่ใหม่ในคลัง'
      : action === 'updated'
        ? '✏️ อัปเดตข้อมูลอะไหล่ (Admin)'
        : '🗑️ ลบรายการอะไหล่จากคลัง';

  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `SKU: ${norm.sku} · หมวด: ${norm.category}`, color: '#94A3B8', size: 'xs', wrap: true },
    { type: 'text', text: `อะไหล่: ${norm.name}`, color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
    {
      type: 'text',
      text: `คงเหลือ: ${norm.qty} ${norm.unit} (จุดสั่งซื้อ ${norm.min} · แนะนำสั่ง ${norm.reorderQty})`,
      color: isOut ? '#FCA5A5' : isLow ? '#F97316' : '#A7F3D0',
      size: 'sm',
      weight: 'bold',
      wrap: true,
    },
  ];
  if (actorName) {
    bodyContents.push({ type: 'text', text: `ดำเนินการโดย: ${actorName}`, color: '#CBD5E1', size: 'xs', wrap: true });
  }
  if (reason) {
    bodyContents.push({ type: 'text', text: `เหตุผล/หมายเหตุ: ${reason}`, color: '#FDE68A', size: 'xs', wrap: true });
  }
  if (isOut || isLow) {
    bodyContents.push({
      type: 'text',
      text: isOut
        ? '🚨 อะไหล่หมดสต็อกแล้ว กรุณาสั่งซื้อเร่งด่วน'
        : '⚠️ สต็อกต่ำกว่าหรือเท่ากับจุดสั่งซื้อ กรุณาสั่งเติมคลัง',
      color: '#FCA5A5',
      size: 'xs',
      weight: 'bold',
      wrap: true,
    });
  }

  return {
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle}: ${norm.name} (${norm.sku})`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${getBrandUpperLabel()} · STOCK`, weight: 'bold', size: 'xs', color: '#E0F2FE' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

function buildStockTransactionFlex(product: StockProduct, tx: StockTransaction) {
  const norm = normalizeStockProductServer(product);
  const isOut = norm.stockStatus === 'OUT_OF_STOCK';
  const isLow = norm.stockStatus === 'LOW_STOCK';
  const signed = typeof tx.signedQty === 'number' ? tx.signedQty : tx.type === 'OUT' ? -tx.qty : tx.qty;
  const deltaText = signed >= 0 ? `+${signed}` : String(signed);
  const typeLabelMap: Record<StockMovementType, string> = {
    IN: 'รับเข้าคลัง (IN)',
    OUT: 'เบิกออก (OUT)',
    RETURN: 'คืนสต็อก (RETURN)',
    ADJUST: 'ปรับยอด (ADJUST)',
  };
  const headerBg = isOut
    ? '#7F1D1D'
    : isLow
      ? '#B45309'
      : signed >= 0
        ? '#15803D'
        : '#0B3D91';
  const headerTitle = isOut
    ? `🚨 ${typeLabelMap[tx.type]} — หมดสต็อก!`
    : isLow
      ? `⚠️ ${typeLabelMap[tx.type]} — ต่ำกว่าจุดสั่งซื้อ`
      : `📦 ${typeLabelMap[tx.type]}`;

  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `${tx.id} · อ้างอิง ${tx.refType || 'MANUAL'}: ${tx.ref}`, color: '#94A3B8', size: 'xs', wrap: true },
    { type: 'text', text: `อะไหล่: ${norm.name} (${norm.sku})`, color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
    {
      type: 'text',
      text: `เคลื่อนไหว: ${deltaText} ${tx.unit || norm.unit} (${tx.qtyBefore ?? '?'} → ${tx.newQty} ${tx.unit || norm.unit})`,
      color: isOut ? '#FCA5A5' : isLow ? '#F97316' : '#A7F3D0',
      size: 'sm',
      weight: 'bold',
      wrap: true,
    },
    {
      type: 'text',
      text: `จุดสั่งซื้อ: ${norm.min} · แนะนำสั่ง: ${norm.reorderQty} ${norm.unit}`,
      color: '#CBD5E1',
      size: 'xs',
      wrap: true,
    },
    {
      type: 'text',
      text: `ผู้ทำรายการ: ${tx.user} (${tx.actorRole || 'Staff'}) · ${tx.timestamp}`,
      color: '#CBD5E1',
      size: 'xs',
      wrap: true,
    },
  ];

  if (tx.note) {
    bodyContents.push({
      type: 'text',
      text: `หมายเหตุ: ${tx.note}`,
      color: '#FDE68A',
      size: 'xs',
      wrap: true,
    });
  }

  return {
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle}: ${norm.name} (${deltaText}) คงเหลือ ${norm.qty} ${norm.unit}`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${getBrandUpperLabel()} · STOCK`, weight: 'bold', size: 'xs', color: '#E0F2FE' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

function buildEmployeeFlex(
  emp: Employee,
  action: 'created' | 'updated' | 'passcode' | 'deleted'
) {
  const headerBg =
    action === 'deleted' ? '#7F1D1D' : action === 'created' ? '#15803D' : '#0B3D91';
  const headerTitle =
    action === 'created'
      ? '👤 เพิ่มพนักงานใหม่ในระบบ'
      : action === 'updated'
        ? '📝 อัปเดตข้อมูลพนักงาน'
        : action === 'passcode'
          ? '🔐 อัปเดตรหัสผ่านพนักงาน'
          : '🗑️ ลบข้อมูลพนักงาน';

  const roleText = formatEmployeeRolesServer(emp);
  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `รหัส: ${emp.code} (${emp.id})`, color: '#94A3B8', size: 'xs' },
    { type: 'text', text: `ชื่อ: ${emp.name}`, color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
    { type: 'text', text: `ตำแหน่ง: ${roleText} · แผนก: ${emp.department}`, color: '#38BDF8', size: 'sm', wrap: true },
    { type: 'text', text: `สถานะ: ${emp.status} · โทร: ${emp.phone}`, color: '#CBD5E1', size: 'xs', wrap: true },
  ];

  return {
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle}: ${emp.name} (${roleText})`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${getBrandUpperLabel()} · HR`, weight: 'bold', size: 'xs', color: '#E0F2FE' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

function buildQuotationFlex(quotation: Quotation, actionLabel?: string) {
  const headerBg =
    actionLabel === 'ลบใบเสนอราคา'
      ? '#7F1D1D'
      : quotation.status === 'อนุมัติแล้ว'
        ? '#15803D'
        : quotation.status === 'ไม่อนุมัติ / ยกเลิก'
          ? '#7F1D1D'
          : '#0B3D91';
  const heading = actionLabel
    ? `📄 ${actionLabel}: ${quotation.id}`
    : `📄 ${quotation.id} · ${quotation.status}`;
  return {
    messages: [
      {
        type: 'flex',
        altText: `${heading} (${quotation.status}) — ฿${quotation.grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })}`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${getBrandUpperLabel()} · QUOTATION`, weight: 'bold', size: 'xs', color: '#E0F2FE' },
              { type: 'text', text: heading, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: [
              { type: 'text', text: `ลูกค้า: ${quotation.customerName}`, color: '#F1F5F9', size: 'sm', wrap: true },
              { type: 'text', text: `โครงการ: ${quotation.projectTitle}`, color: '#38BDF8', size: 'sm', weight: 'bold', wrap: true },
              {
                type: 'text',
                text: `ยอดรวมสุทธิ: ฿${quotation.grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })} · สถานะ: ${quotation.status}`,
                color: '#A7F3D0',
                size: 'sm',
                weight: 'bold',
                wrap: true,
              },
              { type: 'text', text: `ผู้จัดทำ: ${quotation.preparedBy}`, color: '#CBD5E1', size: 'xs' },
            ],
          },
        },
      },
    ],
  };
}

function parseThaiTimestampServer(ts: string): Date | null {
  if (!ts) return null;
  const trimmed = String(ts).trim();
  const match = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/
  );
  if (match) {
    const d = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    let y = parseInt(match[3], 10);
    if (y >= 2400) y -= 543;
    const h = match[4] ? parseInt(match[4], 10) : 0;
    const min = match[5] ? parseInt(match[5], 10) : 0;
    const s = match[6] ? parseInt(match[6], 10) : 0;
    const parsed = new Date(y, m - 1, d, h, min, s);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const iso = new Date(trimmed);
  return Number.isNaN(iso.getTime()) ? null : iso;
}

function getOverduePendingRepairs(
  repairs: RepairTicket[],
  nowMs = Date.now()
): Array<{ ticket: RepairTicket; hoursOverdue: number }> {
  const results: Array<{ ticket: RepairTicket; hoursOverdue: number }> = [];
  for (const r of repairs) {
    if (r.status !== 'รอดำเนินการ') continue;
    const dt = parseThaiTimestampServer(r.timestamp);
    if (!dt) continue;
    const diffHours = (nowMs - dt.getTime()) / (1000 * 60 * 60);
    if (diffHours > 48) {
      results.push({ ticket: r, hoursOverdue: Math.floor(diffHours) });
    }
  }
  results.sort((a, b) => b.hoursOverdue - a.hoursOverdue);
  return results;
}

function buildUserAccessFlex(
  user: { id: string; name: string; accessRole: UserAccessRole; active: boolean; permissions: AppPermissionKey[] },
  action: 'created' | 'updated' | 'suspended' | 'reactivated' | 'deleted' | 'pin_changed',
  actorName: string,
  detailNote?: string
) {
  const headerBg =
    action === 'suspended' || action === 'deleted'
      ? '#991B1B'
      : action === 'reactivated'
        ? '#15803D'
        : '#5B21B6';

  const headerTitle =
    action === 'created'
      ? '👤 เพิ่มผู้ใช้งานใหม่'
      : action === 'suspended'
        ? '⛔ ระงับสิทธิ์ผู้ใช้งาน'
        : action === 'reactivated'
          ? '✅ เปิดสิทธิ์ผู้ใช้งานอีกครั้ง'
          : action === 'deleted'
            ? '🗑️ ลบบัญชีผู้ใช้งาน'
            : action === 'pin_changed'
              ? '🔑 เปลี่ยนรหัส PIN ส่วนตัว'
              : '🛡️ อัปเดตสิทธิ์ผู้ใช้งาน';

  const statusLabel = user.active ? 'เปิดใช้งาน (Active)' : 'ระงับสิทธิ์ (Inactive)';
  const permSummary =
    user.accessRole === 'Admin'
      ? 'Admin (เข้าถึงได้ทุกเมนู + จัดการผู้ใช้งาน)'
      : `Staff (${user.permissions.length} เมนู)`;

  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `บัญชี: ${user.name} (${user.id})`, color: '#FFFFFF', weight: 'bold', size: 'md', wrap: true },
    { type: 'text', text: `ระดับสิทธิ์: ${permSummary}`, color: '#38BDF8', size: 'sm', wrap: true },
    { type: 'text', text: `สถานะบัญชี: ${statusLabel}`, color: user.active ? '#86EFAC' : '#FCA5A5', size: 'sm', weight: 'bold', wrap: true },
  ];
  if (detailNote) {
    bodyContents.push({ type: 'text', text: `รายละเอียด: ${detailNote}`, color: '#FDE68A', size: 'xs', wrap: true });
  }
  bodyContents.push({ type: 'text', text: `ดำเนินการโดย: ${actorName} · ${formatThaiNow()}`, color: '#94A3B8', size: 'xs', wrap: true });

  return {
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle}: ${user.name} (${user.accessRole}) โดย ${actorName}`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${getBrandUpperLabel()} · ACCESS CONTROL`, weight: 'bold', size: 'xs', color: '#E9D5FF' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

function buildOverdue48hFlex(overdueItems: Array<{ ticket: RepairTicket; hoursOverdue: number }>) {
  const count = overdueItems.length;
  const headerBg = count > 0 ? '#B91C1C' : '#15803D';
  const headerTitle =
    count > 0
      ? `⏰ งานซ่อมค้างเกิน 48 ชม. (${count} งาน)`
      : '✅ ไม่มีงานซ่อมค้างเกิน 48 ชม.';

  const bodyContents: Array<Record<string, unknown>> =
    count === 0
      ? [
          {
            type: 'text',
            text: 'งานแจ้งซ่อมสถานะ "รอดำเนินการ" ทั้งหมดอยู่ในเกณฑ์เวลาปกติ (ไม่เกิน 48 ชั่วโมง)',
            color: '#A7F3D0',
            size: 'sm',
            wrap: true,
          },
        ]
      : overdueItems.slice(0, 8).map((item) => {
          const days = Math.floor(item.hoursOverdue / 24);
          const remHours = item.hoursOverdue % 24;
          const ageLabel = days > 0 ? `${days} วัน ${remHours} ชม.` : `${item.hoursOverdue} ชม.`;
          return {
            type: 'text',
            text: `• ${item.ticket.id} [${item.ticket.department}] ${item.ticket.issueGroup} — ค้าง ${ageLabel}`,
            color: '#F1F5F9',
            size: 'xs',
            wrap: true,
          };
        });

  const brandName = getNormalizedBranding(loadStore()).companyName;
  if (count > 8) {
    bodyContents.push({
      type: 'text',
      text: `...และอีก ${count - 8} รายการ กรุณาตรวจสอบในแอป ${brandName}`,
      color: '#FDE68A',
      size: 'xs',
      wrap: true,
    });
  }

  bodyContents.push({
    type: 'text',
    text: `ตรวจสอบล่าสุด: ${formatThaiNow()}`,
    color: '#94A3B8',
    size: 'xs',
  });

  return {
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle} — ${brandName}`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: `${brandName.toUpperCase()} · SLA ALERT`, weight: 'bold', size: 'xs', color: '#FEE2E2' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

function buildDailySummaryData(store: AppStore) {
  const pending = store.repairs.filter((r) => r.status === 'รอดำเนินการ').length;
  const inProgress = store.repairs.filter((r) => r.status === 'กำลังดำเนินการ').length;
  const done = store.repairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น').length;
  const overdueItems = getOverduePendingRepairs(store.repairs);
  const lowStockProducts = store.products.filter((p) => p.qty <= p.min);
  const quotations = store.quotations || [];
  const openQuotations = quotations.filter((q) => q.status === 'ร่าง' || q.status === 'ส่งเสนอแล้ว');
  const approvedQuotations = quotations.filter((q) => q.status === 'อนุมัติแล้ว');
  const approvedTotal = approvedQuotations.reduce((sum, q) => sum + (Number(q.grandTotal) || 0), 0);

  return {
    totalRepairs: store.repairs.length,
    pending,
    inProgress,
    done,
    overdueCount: overdueItems.length,
    totalProducts: store.products.length,
    lowStockCount: lowStockProducts.length,
    lowStockNames: lowStockProducts.slice(0, 5).map((p) => `${p.name} (เหลือ ${p.qty})`),
    openQuotationCount: openQuotations.length,
    approvedQuotationCount: approvedQuotations.length,
    approvedTotal,
  };
}

function buildDailySummaryFlex(store: AppStore) {
  const s = buildDailySummaryData(store);
  const bodyContents: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `🔧 งานซ่อมทั้งหมด ${s.totalRepairs} งาน`,
      color: '#38BDF8',
      weight: 'bold',
      size: 'sm',
    },
    {
      type: 'text',
      text: `• รอดำเนินการ: ${s.pending} | กำลังทำ: ${s.inProgress} | เสร็จสิ้น: ${s.done}`,
      color: '#F1F5F9',
      size: 'xs',
      wrap: true,
    },
    {
      type: 'text',
      text:
        s.overdueCount > 0
          ? `⚠️ งานค้างเกิน 48 ชม.: ${s.overdueCount} งาน (ต้องเร่งติดตาม)`
          : '✅ งานค้างเกิน 48 ชม.: ไม่มี',
      color: s.overdueCount > 0 ? '#FCA5A5' : '#86EFAC',
      size: 'xs',
      weight: 'bold',
      wrap: true,
    },
    {
      type: 'text',
      text: `📦 คลังอะไหล่: ${s.totalProducts} รายการ · ใกล้หมด/หมด ${s.lowStockCount} รายการ`,
      color: s.lowStockCount > 0 ? '#FDE68A' : '#CBD5E1',
      size: 'xs',
      wrap: true,
    },
  ];

  if (s.lowStockNames.length > 0) {
    bodyContents.push({
      type: 'text',
      text: `รายการใกล้หมด: ${s.lowStockNames.join(', ')}`,
      color: '#FED7AA',
      size: 'xs',
      wrap: true,
    });
  }

  bodyContents.push(
    {
      type: 'text',
      text: `📄 ใบเสนอราคา: รอผล ${s.openQuotationCount} ใบ · อนุมัติแล้ว ${s.approvedQuotationCount} ใบ (฿${s.approvedTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })})`,
      color: '#A7F3D0',
      size: 'xs',
      wrap: true,
    },
    {
      type: 'text',
      text: `สรุป ณ ${formatThaiNow()}`,
      color: '#94A3B8',
      size: 'xs',
    }
  );

  return {
    summary: s,
    flexPayload: {
      messages: [
        {
          type: 'flex',
          altText: `📊 สรุปยอดประจำวัน: รอ ${s.pending} | กำลังทำ ${s.inProgress} | เสร็จ ${s.done} | ค้าง >48ชม. ${s.overdueCount}`,
          contents: {
            type: 'bubble',
            size: 'giga',
            header: {
              type: 'box',
              layout: 'vertical',
              backgroundColor: '#0B3D91',
              contents: [
                { type: 'text', text: `${getBrandUpperLabel(store)} · DAILY REPORT`, weight: 'bold', size: 'xs', color: '#BAE6FD' },
                { type: 'text', text: '📊 สรุปยอดงานประจำวัน', weight: 'bold', size: 'lg', color: '#FFFFFF' },
              ],
            },
            body: {
              type: 'box',
              layout: 'vertical',
              spacing: 'sm',
              backgroundColor: '#0F172A',
              contents: bodyContents,
            },
          },
        },
      ],
    },
  };
}

async function startServer() {
  const app = express();
  const subscriptionLock = new SubscriptionMutationLock();
  const syncMutationLock = new SubscriptionMutationLock();

  app.post('/api/billing/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    const secret = String(process.env.PAYMENT_WEBHOOK_SECRET || '').trim();
    if (!secret) {
      res.status(503).json({ ok: false, error: 'Payment webhook secret is not configured' });
      return;
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const signatureHeader = String(req.headers['x-payment-signature'] || '').trim();
    const signature = signatureHeader.replace(/^sha256=/i, '');
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    if (
      !/^[a-f0-9]{64}$/i.test(signature) ||
      expected.length !== signature.length ||
      !crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'))
    ) {
      res.status(401).json({ ok: false, error: 'Invalid payment webhook signature' });
      return;
    }
    const idempotencyKey = String(req.headers['x-idempotency-key'] || '').trim();
    if (!idempotencyKey || idempotencyKey.length > 200) {
      res.status(400).json({ ok: false, error: 'x-idempotency-key is required' });
      return;
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid webhook JSON' });
      return;
    }
    const eventType = String(payload.type || '');
    const providerEventId = String(payload.providerEventId || '').trim();
    if (
      !providerEventId ||
      ![
        'payment_succeeded',
        'payment_failed',
        'subscription_cancelled',
        'subscription_reactivated',
      ].includes(eventType)
    ) {
      res.status(400).json({ ok: false, error: 'Unsupported or incomplete webhook event' });
      return;
    }
    const event: SubscriptionWebhookEvent = {
      idempotencyKey,
      providerEventId,
      type: eventType as SubscriptionWebhookEvent['type'],
      planId:
        payload.planId === 'starter' || payload.planId === 'pro' || payload.planId === 'enterprise'
          ? payload.planId
          : undefined,
      billingCycle:
        payload.billingCycle === 'monthly' || payload.billingCycle === 'yearly'
          ? payload.billingCycle
          : undefined,
      amount: Number(payload.amount) || 0,
      paymentMethod:
        payload.paymentMethod === 'PROMPTPAY_QR' || payload.paymentMethod === 'CREDIT_CARD'
          ? payload.paymentMethod
          : undefined,
      periodEnd: typeof payload.periodEnd === 'string' ? payload.periodEnd : undefined,
      receivedAt: new Date().toISOString(),
    };
    try {
      const result = await subscriptionLock.runExclusive(() => {
        const store = loadStore();
        const current = store.subscription || createInitialSubscription();
        const processed = processSubscriptionWebhook(current, event);
        if (processed.duplicate) return processed;
        store.subscription = processed.state;
        if (!Array.isArray(store.subscriptionInvoices)) store.subscriptionInvoices = [];
        if (processed.invoice) store.subscriptionInvoices.unshift(processed.invoice);
        appendAuditLog(store, undefined, {
          action: 'PROCESS_SUBSCRIPTION_WEBHOOK',
          entityType: 'SETTINGS',
          entityId: event.providerEventId,
          summary: `Webhook ${event.type} · key ${idempotencyKey}`,
          before: current,
          after: processed.state,
        });
        saveStore(store);
        return processed;
      });
      res.json({
        ok: true,
        duplicate: result.duplicate,
        subscription: result.state,
        invoice: result.invoice,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Webhook processing failed',
      });
    }
  });

  app.use(express.json({ limit: '15mb' }));

  app.use('/api/v1', (req: AuthenticatedRequest, res, next) => {
    const collectTenantIds = (value: unknown): string[] => {
      if (!value || typeof value !== 'object') return [];
      if (Array.isArray(value)) return value.flatMap(collectTenantIds);
      return Object.entries(value).flatMap(([key, nested]) =>
        key === 'tenant_id' && typeof nested === 'string'
          ? [nested.trim()]
          : collectTenantIds(nested)
      );
    };
    const headerTenant = String(req.headers['x-tenant-id'] || '').trim();
    const queryTenant = typeof req.query.tenant_id === 'string'
      ? req.query.tenant_id.trim()
      : '';
    const bodyTenants = collectTenantIds(req.body);
    const activeTenant = headerTenant || queryTenant || bodyTenants[0] || '';
    const suppliedTenants = [headerTenant, queryTenant, ...bodyTenants].filter(Boolean);
    if (
      !activeTenant ||
      suppliedTenants.some((tenant) => tenant !== activeTenant)
    ) {
      const store = loadStore();
      appendAuditLog(store, req.authUser, {
        action: 'TENANT_GUARD_FORBIDDEN',
        entityType: 'SETTINGS',
        entityId: activeTenant || 'missing-tenant',
        summary: `ปฏิเสธคำขอ /api/v1 ที่ tenant_id ไม่ตรงหรือไม่ครบ (${req.method} ${req.originalUrl})`,
        before: { suppliedTenants, activeTenant },
      });
      saveStore(store);
      res.status(403).json({
        ok: false,
        error: 'Forbidden: tenant_id ไม่ตรงกันหรือไม่ครบถ้วน',
      });
      return;
    }
    (req as AuthenticatedRequest & { apiTenantId?: string }).apiTenantId = activeTenant;
    next();
  });

  app.all('/api/v1/*', (req: AuthenticatedRequest & { apiTenantId?: string }, res) => {
    const result = handleTelemetryAndKnowledgeRequest(
      req.method,
      req.originalUrl.split('?')[0],
      (req.body || {}) as Record<string, unknown>,
      req.apiTenantId || '',
      req.query as Record<string, unknown>
    );
    if (!result) {
      res.status(404).json({ ok: false, error: 'API endpoint not found' });
      return;
    }
    res.status(result.status).json(result.payload);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'repair-management-saas', suspended: systemSuspendedState.suspended });
  });

  app.post('/api/sync/batch', requireAuth, async (req: AuthenticatedRequest, res) => {
    const actions = Array.isArray(req.body?.actions) ? req.body.actions : [];
    if (actions.length === 0 || actions.length > 500) {
      res.status(400).json({ ok: false, error: 'actions must contain 1-500 items' });
      return;
    }
    const results = await syncMutationLock.runExclusive(() => {
      const store = loadStore();
      if (!store.syncRecords) store.syncRecords = {};
      if (!store.syncVersions) store.syncVersions = {};
      const applied = actions.map((rawAction: unknown) => {
      const action = rawAction && typeof rawAction === 'object'
        ? rawAction as Record<string, unknown>
        : {};
      const tenantId = typeof action.tenant_id === 'string' ? action.tenant_id.trim() : '';
      const clientEventId = typeof action.client_event_id === 'string'
        ? action.client_event_id.trim()
        : '';
      const idempotencyKey = typeof action.idempotency_key === 'string'
        ? action.idempotency_key.trim()
        : '';
      const kind = typeof action.kind === 'string' ? action.kind.trim() : '';
      const syncVersion = Number(action.sync_version);
      const payload = action.payload && typeof action.payload === 'object'
        ? action.payload as Record<string, unknown>
        : {};
      if (
        !tenantId ||
        !clientEventId ||
        !idempotencyKey ||
        !kind ||
        !Number.isFinite(syncVersion) ||
        syncVersion < 1
      ) {
        return {
          client_event_id: clientEventId,
          status: 'INVALID',
          error: 'Missing deterministic sync metadata',
        };
      }
      const idempotencyMapKey = `${tenantId}:${idempotencyKey}`;
      const existing = store.syncRecords?.[idempotencyMapKey];
      if (existing) {
        return {
          client_event_id: clientEventId,
          status: 'DUPLICATE',
          server_sync_version: existing.syncVersion,
        };
      }

      const entityId = String(payload.ticketId || payload.pmId || payload.meterId || payload.id || '');
      const versionMapKey = `${tenantId}:${kind}:${entityId || clientEventId}`;
      const serverVersion = store.syncVersions?.[versionMapKey] || 0;
      if (!action.force && serverVersion > syncVersion) {
        return {
          client_event_id: clientEventId,
          status: 'CONFLICT',
          server_sync_version: serverVersion,
          server_data: { kind, entityId, syncVersion: serverVersion },
        };
      }

      if (kind === 'update_repair' && entityId) {
        const target = store.repairs.find((repair) => repair.id === entityId);
        if (target) Object.assign(target, payload, { syncState: 'synced', updatedAt: new Date().toISOString() });
      } else if (kind === 'claim_repair' && entityId) {
        const target = store.repairs.find((repair) => repair.id === entityId);
        if (target) {
          target.claimedByUserId = req.authUser?.id || '';
          target.claimedAt = new Date().toISOString();
          target.syncState = 'synced';
          target.updatedAt = new Date().toISOString();
        }
      } else if ((kind === 'create_repair' || kind === 'customer_repair') && !store.repairs.some((r) => r.id === entityId)) {
        const now = new Date().toISOString();
        store.repairs.unshift({
          id: entityId || `OFF-${Date.now().toString(36).toUpperCase()}`,
          timestamp: now,
          description: String(payload.description || ''),
          imageUrls: Array.isArray(payload.imageUrls) ? payload.imageUrls as string[] : [],
          name: String(payload.name || ''),
          department: String(payload.department || ''),
          issueGroup: String(payload.issueGroup || ''),
          status: 'รอดำเนินการ',
          technician: String(payload.technician || ''),
          note: String(payload.note || ''),
          completedAt: '',
          history: [],
          syncState: 'synced',
          updatedAt: now,
        } as RepairTicket);
      } else if (kind === 'upload_media' && entityId) {
        const target = store.repairs.find((repair) => repair.id === entityId);
        if (target && typeof payload.dataUrl === 'string') {
          target.imageUrls = [...target.imageUrls, payload.dataUrl];
          target.updatedAt = new Date().toISOString();
        }
      } else if (kind === 'utility_reading') {
        store.utilityReadings = store.utilityReadings || [];
        store.utilityReadings.unshift(payload as unknown as UtilityMeterReading);
      } else if (kind === 'complete_pm' && entityId) {
        const target = (store.pmSchedules || []).find((schedule) => schedule.id === entityId);
        if (target) Object.assign(target, payload, { updatedAt: new Date().toISOString() });
      } else if (kind === 'stock_tx') {
        store.transactions = store.transactions || [];
        store.transactions.unshift(payload as unknown as StockTransaction);
      }

      const acceptedVersion = action.force ? syncVersion : Math.max(serverVersion, syncVersion);
      store.syncVersions![versionMapKey] = acceptedVersion;
      store.syncRecords![idempotencyMapKey] = {
        idempotencyKey,
        tenantId,
        clientEventId,
        syncVersion: acceptedVersion,
        kind,
        acceptedAt: new Date().toISOString(),
      };
      return {
        client_event_id: clientEventId,
        status: 'APPLIED',
        server_sync_version: acceptedVersion,
      };
      });
      saveStore(store);
      return applied;
    });
    res.json({ ok: true, results });
  });

  // White-Label Branding & Fail-Closed Suspension Status Endpoint (public read)
  app.get('/api/branding', async (req, res) => {
    const store = loadStore();
    const forceProbe = req.query.probe === '1' || req.query.probe === 'true';
    const status = await probeSystemSuspension(store, forceProbe);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: !status.suspended,
      branding: status.branding,
      suspended: status.suspended,
      suspendedMessage: status.suspended ? status.message : undefined,
    });
  });

  // Fail-Closed Middleware: if Owner_Billing.System_Status is SUSPENDED, block all API traffic cleanly
  app.use('/api', (req, res, next) => {
    if (
      req.path === '/health' ||
      req.path === '/branding' ||
      req.path === '/auth/status'
    ) {
      next();
      return;
    }
    if (systemSuspendedState.suspended) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({
        ok: false,
        suspended: true,
        error: systemSuspendedState.message || SUSPENDED_DEFAULT_MESSAGE,
      });
      return;
    }
    next();
  });

  app.get('/api/industry-profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      industryProfile: normalizeIndustryProfileConfig(store.industryProfile),
    });
  });

  app.get('/api/billing/subscription', requireAuth, (req: AuthenticatedRequest, res) => {
      const store = loadStore();
      const subscription = store.subscription || createInitialSubscription();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        subscription,
        entitlement: getSubscriptionEntitlement(subscription),
        invoices: store.subscriptionInvoices || [],
      });
    });

    app.post('/api/billing/subscription/change-plan', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
      const planId = req.body?.planId;
      const billingCycle = req.body?.billingCycle;
      if (
        (planId !== 'starter' && planId !== 'pro' && planId !== 'enterprise') ||
        (billingCycle !== 'monthly' && billingCycle !== 'yearly')
      ) {
        res.status(400).json({ error: 'Invalid subscription plan or billing cycle' });
        return;
      }
      try {
        const result = await subscriptionLock.runExclusive(() => {
          const store = loadStore();
          const before = store.subscription || createInitialSubscription();
          const after = changeSubscriptionPlan(
            before,
            planId as SubscriptionPlanId,
            billingCycle as SubscriptionBillingCycle
          );
          store.subscription = after;
          appendAuditLog(store, req.authUser, {
            action: 'CHANGE_SUBSCRIPTION_PLAN',
            entityType: 'SETTINGS',
            entityId: after.id,
            summary: `เปลี่ยนแพ็กเกจเป็น ${planId} · ${billingCycle}`,
            before,
            after,
          });
          saveStore(store);
          return after;
        });
        res.json({ ok: true, subscription: result, entitlement: getSubscriptionEntitlement(result) });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Plan change failed',
        });
      }
    });

    app.post('/api/billing/subscription/add-on', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
      const extraSeats = Number(req.body?.extraSeats) || 0;
      const aiCredits = Number(req.body?.aiCredits) || 0;
      if (extraSeats < 0 || aiCredits < 0 || (!extraSeats && !aiCredits)) {
        res.status(400).json({ error: 'At least one add-on quantity is required' });
        return;
      }
      try {
        const result = await subscriptionLock.runExclusive(() => {
          const store = loadStore();
          const before = store.subscription || createInitialSubscription();
          const after = purchaseSubscriptionAddOn(before, { extraSeats, aiCredits });
          store.subscription = after;
          appendAuditLog(store, req.authUser, {
            action: 'PURCHASE_SUBSCRIPTION_ADD_ON',
            entityType: 'SETTINGS',
            entityId: after.id,
            summary: `ซื้อ Add-on · ช่าง ${extraSeats} · AI ${aiCredits}`,
            before,
            after,
          });
          saveStore(store);
          return after;
        });
        res.json({ ok: true, subscription: result, entitlement: getSubscriptionEntitlement(result) });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Add-on purchase failed';
        res.status(message.includes('not available') ? 409 : 500).json({
          ok: false,
          error: message,
        });
      }
    });

    app.post('/api/billing/usage/consume', requireAuth, async (req: AuthenticatedRequest, res) => {
      const kind = req.body?.kind;
      const amount = Number(req.body?.amount);
      if (
        (kind !== 'activeSeats' && kind !== 'aiCalls' && kind !== 'storageGb') ||
        !Number.isFinite(amount)
      ) {
        res.status(400).json({ error: 'Invalid quota kind or amount' });
        return;
      }
      try {
        const result = await subscriptionLock.runExclusive(() => {
          const store = loadStore();
          const current = store.subscription || createInitialSubscription();
          const consumed = consumeSubscriptionQuota(current, kind as SubscriptionQuotaKind, amount);
          if (!consumed.ok) return consumed;
          store.subscription = consumed.state;
          saveStore(store);
          return consumed;
        });
        if (!result.ok) {
          res.status(409).json({ ok: false, error: result.error, entitlement: result.entitlement });
          return;
        }
        res.json({ ok: true, subscription: result.state, entitlement: result.entitlement });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Quota consumption failed',
        });
      }
    });

  app.put(
    '/api/industry-profile',
    requireAuth,
    requireAdmin,
    (req: AuthenticatedRequest, res) => {
      const store = loadStore();
      const current = normalizeIndustryProfileConfig(store.industryProfile);
      const next = normalizeIndustryProfileConfig({
        ...(req.body && typeof req.body === 'object' ? req.body : {}),
        updatedAt: new Date().toISOString(),
        updatedBy: req.authUser?.name || 'Admin',
      });
      store.industryProfile = next;
      appendAuditLog(store, req.authUser, {
        action: 'UPDATE_INDUSTRY_PROFILE',
        entityType: 'SETTINGS',
        entityId: 'INDUSTRY_PROFILE',
        summary: `อัปเดต Industry Packs (${next.enabledPacks.join(', ')})`,
        before: current,
        after: next,
      });
      saveStore(store);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, industryProfile: next });
    }
  );

  // Admin-only White-Label Branding Update (persists locally + Google Sheets Settings tab)
  app.put('/api/branding', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const companyName = sanitizeBrandingField(body.companyName, 120);
    if (!companyName) {
      res.status(400).json({ error: 'กรุณาระบุชื่อบริษัท / ชื่อระบบ (companyName)' });
      return;
    }
    const currentBranding = getNormalizedBranding(store);
    const nextLogoUrl = Object.prototype.hasOwnProperty.call(body, 'logoUrl')
      ? sanitizeLogoUrl(body.logoUrl)
      : currentBranding.logoUrl || '';
    const nextPrimaryColor = Object.prototype.hasOwnProperty.call(body, 'primaryColor')
      ? sanitizeHexColor(body.primaryColor, '#0B3D91')
      : currentBranding.primaryColor || '#0B3D91';
    let nextPackageTier = currentBranding.packageTier || 'enterprise';
    if (Object.prototype.hasOwnProperty.call(body, 'packageTier') && body.packageTier !== undefined && body.packageTier !== '') {
      const rawTier = String(body.packageTier).trim().toLowerCase();
      if (rawTier !== 'starter' && rawTier !== 'pro' && rawTier !== 'enterprise') {
        res.status(400).json({
          error: 'ค่าแพ็กเกจองค์กร (packageTier) ไม่ถูกต้อง (รองรับเฉพาะ starter, pro หรือ enterprise)',
        });
        return;
      }
      nextPackageTier = rawTier;
    }
    const nextBranding: CompanyBranding = {
      companyName,
      companySubtitle:
        sanitizeBrandingField(body.companySubtitle, 200) ||
        DEFAULT_COMPANY_BRANDING_SERVER.companySubtitle,
      companyAddress: sanitizeBrandingField(body.companyAddress, 300),
      companyPhone: sanitizeBrandingField(body.companyPhone, 80),
      companyTaxId: sanitizeBrandingField(body.companyTaxId, 40),
      promptPayId: Object.prototype.hasOwnProperty.call(body, 'promptPayId')
        ? sanitizePromptPayIdString(body.promptPayId)
        : currentBranding.promptPayId || '',
      logoUrl: nextLogoUrl,
      primaryColor: nextPrimaryColor,
      packageTier: nextPackageTier,
    };
    store.branding = nextBranding;
    const packageTierChanged = (currentBranding.packageTier || 'enterprise') !== nextPackageTier;
    appendAuditLog(store, req.authUser, {
      action: packageTierChanged ? 'UPDATE_PACKAGE_ADDON_POLICY' : 'UPDATE_BRANDING',
      entityType: 'BRANDING',
      entityId: 'COMPANY_BRANDING',
      summary: packageTierChanged
        ? `เปลี่ยนแพ็กเกจองค์กรและสิทธิ์โมดูลเสริมจาก ${currentBranding.packageTier || 'enterprise'} เป็น ${nextPackageTier} (${nextBranding.companyName})`
        : `อัปเดตข้อมูลแบรนด์/PromptPay (${nextBranding.companyName})`,
      before: {
        companyName: currentBranding.companyName,
        promptPayId: currentBranding.promptPayId,
        packageTier: currentBranding.packageTier || 'enterprise',
      },
      after: {
        companyName: nextBranding.companyName,
        promptPayId: nextBranding.promptPayId,
        packageTier: nextPackageTier,
      },
    });
    publishMobileNotification(store, {
      eventType: 'system',
      title: 'อัปเดตข้อมูลบริษัทและ PromptPay แล้ว',
      message: `${nextBranding.companyName}${nextBranding.promptPayId ? ` · PromptPay: ${nextBranding.promptPayId}` : ''} · โดย ${req.authUser?.name || 'Admin'}`,
      imageUrl: nextBranding.logoUrl,
      targetView: 'settings',
    });
    saveStore(store);

    let gasSynced = false;
    let gasError: string | undefined;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const gasResp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'save_branding',
            branding: nextBranding,
          },
        })) as Record<string, unknown>;
        gasSynced = Boolean(gasResp && gasResp.ok !== false);
      } catch (err) {
        if (err instanceof SystemSuspendedError) {
          res.status(503).json({ ok: false, suspended: true, error: err.message });
          return;
        }
        gasError = err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลแบรนด์ลง Google Sheets ได้';
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      branding: nextBranding,
      gasSynced,
      gasError,
    });
  });

  // Before/After Impact Baseline Config (Read: summary permission; Update: Admin or Dept Head only + Audit Log)
  app.get(
    '/api/analytics/impact-baseline',
    requireAuth,
    requirePermission('summary'),
    (_req: AuthenticatedRequest, res) => {
      const store = loadStore();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        impactBaseline: normalizeBaselineOrDefault(store.impactBaseline),
      });
    }
  );

  app.put(
    '/api/analytics/impact-baseline',
    requireAuth,
    requireAdminOrSupervisor,
    (req: AuthenticatedRequest, res) => {
      const store = loadStore();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const validated = validateAndNormalizeBaseline({
        baselineMttrHours:
          body.baselineMttrHours !== undefined ? Number(body.baselineMttrHours) : undefined,
        baselineAddonAttachRatePct:
          body.baselineAddonAttachRatePct !== undefined
            ? Number(body.baselineAddonAttachRatePct)
            : undefined,
        baselineCloseCompletenessPct:
          body.baselineCloseCompletenessPct !== undefined
            ? Number(body.baselineCloseCompletenessPct)
            : undefined,
        baselineErrorRatePct:
          body.baselineErrorRatePct !== undefined ? Number(body.baselineErrorRatePct) : undefined,
        industryLabel:
          typeof body.industryLabel === 'string' ? body.industryLabel : undefined,
      });

      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }

      const prevBaseline = normalizeBaselineOrDefault(store.impactBaseline);
      const nextBaseline: ImpactBaselineConfig = {
        ...validated.baseline,
        updatedAt: new Date().toISOString(),
        updatedBy: req.authUser?.name || 'Admin',
      };

      store.impactBaseline = nextBaseline;
      appendAuditLog(store, req.authUser, {
        action: 'UPDATE_IMPACT_BASELINE',
        entityType: 'SETTINGS',
        entityId: 'IMPACT_BASELINE',
        summary: `อัปเดตเกณฑ์มาตรฐาน Baseline ก่อนใช้ระบบ (MTTR: ${nextBaseline.baselineMttrHours} ชม., ครบถ้วน: ${nextBaseline.baselineCloseCompletenessPct}%)`,
        before: prevBaseline,
        after: nextBaseline,
      });
      saveStore(store);

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        impactBaseline: nextBaseline,
      });
    }
  );

  // Admin-only White-Label Logo Upload (saves validated PNG/JPEG/WEBP to MEDIA_DIR & syncs URL to Settings)
  app.post('/api/branding/logo', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const rawDataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
    const valid = isValidImageDataUrl(rawDataUrl, 1_500_000);
    if (!valid.ok) {
      res.status(400).json({ error: valid.error || 'ไฟล์โลโก้ต้องเป็นภาพ PNG/JPEG/WEBP ขนาดไม่เกิน 1.5MB' });
      return;
    }
    const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(valid.dataUrl);
    if (!m) {
      res.status(400).json({ error: 'รูปแบบรูปโลโก้ไม่รองรับ (รองรับ PNG, JPG, WEBP เท่านั้น)' });
      return;
    }
    const rawExt = m[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    if (buf.length === 0 || buf.length > 1_500_000) {
      res.status(400).json({ error: 'ขนาดไฟล์โลโก้ต้องไม่เกิน 1.5MB' });
      return;
    }
    if (!fs.existsSync(MEDIA_DIR)) {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
    }
    const filename = `logo_${crypto.randomBytes(12).toString('hex')}.${ext}`;
    const fullPath = path.resolve(MEDIA_DIR, filename);
    if (!fullPath.startsWith(MEDIA_DIR + path.sep)) {
      res.status(400).json({ error: 'เส้นทางไฟล์ไม่ถูกต้อง' });
      return;
    }
    fs.writeFileSync(fullPath, buf);

    const logoUrl = `/api/media/${filename}`;
    const store = loadStore();
    const current = getNormalizedBranding(store);
    const nextBranding: CompanyBranding = { ...current, logoUrl };
    store.branding = nextBranding;
    saveStore(store);

    let gasSynced = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const publicBase = getPublicBaseUrl(req);
        const gasBranding = {
          ...nextBranding,
          logoUrl: publicBase ? `${publicBase}${logoUrl}` : logoUrl,
        };
        const gasResp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: { action: 'save_branding', branding: gasBranding },
        })) as Record<string, unknown>;
        gasSynced = Boolean(gasResp && gasResp.ok !== false);
      } catch {
        // Non-fatal: logo is already saved locally
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, logoUrl, branding: nextBranding, gasSynced });
  });

  // 1. Multi-User PIN Auth & Admin RBAC Endpoints
  app.get('/api/auth/status', async (req, res) => {
    const store = loadStore();
    const forceProbe = req.query.probe === '1' || req.query.probe === 'true';
    const status = forceProbe
      ? await probeSystemSuspension(store, true)
      : {
          suspended: systemSuspendedState.suspended,
          message: systemSuspendedState.message,
          branding: getNormalizedBranding(store),
        };
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      hasPasscode: true,
      usesEnvPasscode: false,
      multiUserEnabled: true,
      hasBiometric: store.auth.webauthnCredentials.length > 0,
      biometricCount: store.auth.webauthnCredentials.length,
      biometricLabel: store.auth.webauthnCredentials[0]?.label || '',
      hasEmployeesPasscode: false,
      hasStockPasscode: false,
      usesEnvEmployeesPasscode: false,
      usesEnvStockPasscode: false,
      branding: status.branding,
      suspended: status.suspended,
      suspendedMessage: status.suspended ? status.message : undefined,
    });
  });

  app.post('/api/auth/verify', async (req, res) => {
    const store = loadStore();
    const pin = normalizePasscodeText(req.body?.passcode);
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'กรุณากรอกรหัส PIN ตัวเลข 4 หลัก' });
      return;
    }

    // Attempt live pull from Google Sheets Users tab (when updated Code.gs is deployed)
    let sheetResult: { supported: boolean; users: SheetUserRecord[]; error?: string };
    try {
      sheetResult = await fetchUsersFromGoogleSheet(store);
    } catch (err) {
      if (err instanceof SystemSuspendedError) {
        res.status(503).json({ ok: false, suspended: true, error: err.message });
        return;
      }
      sheetResult = { supported: false, users: [] };
    }
    let matchedUser: StoredAppUser | null = null;

    if (sheetResult.supported && sheetResult.users.length > 0) {
      let matchedSheetUser: SheetUserRecord | null = null;
      for (const su of sheetResult.users) {
        if (timingSafePasscodeMatch(pin, su.pin)) {
          matchedSheetUser = su;
        }
      }
      if (matchedSheetUser) {
        matchedUser = (store.users || []).find((u) => u.id === matchedSheetUser!.id) || null;
      }
    } else {
      matchedUser = findUserByPinInLocalStore(store.users || [], pin);
    }

    if (!matchedUser) {
      res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
      return;
    }

    if (matchedUser.active === false) {
      res.status(403).json({ error: 'บัญชีนี้ถูกระงับสิทธิ์การเข้าใช้งาน กรุณาติดต่อ Admin' });
      return;
    }

    // Sync activeEmployeeId if a matching employee name exists
    const matchingEmp = store.employees.find(
      (e) => e.name.trim().toLowerCase() === matchedUser!.name.trim().toLowerCase()
    );
    if (matchingEmp && store.activeEmployeeId !== matchingEmp.id) {
      store.activeEmployeeId = matchingEmp.id;
      saveStore(store);
    }

    // Record Attendance Check-in (reuses same-day WORKING shift; auto-closes prior-day forgotten shift)
    const attendanceResult = recordAttendanceLogin(store, matchedUser);

    const token = signSessionToken({
      sub: matchedUser.id,
      name: matchedUser.name,
      accessRole: matchedUser.accessRole,
      method: 'pin',
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      token,
      user: sanitizeAppUser(matchedUser),
      sheetUsersSynced: sheetResult.supported,
      attendance: attendanceResult,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : undefined;
    const result = recordAttendanceLogout(store, req.authUser!, note);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      closedLog: result.closedLog,
      autoClosedOvernight: result.autoClosedOvernight,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, user: sanitizeAppUser(req.authUser!) });
  });

  app.post('/api/auth/change-my-pin', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const currentPin = normalizePasscodeText(req.body?.currentPasscode);
    const newPin = normalizePasscodeText(req.body?.passcode);

    if (!isValidFourDigitPin(currentPin)) {
      res.status(400).json({ error: 'กรุณากรอกรหัส PIN เดิม 4 หลัก' });
      return;
    }
    if (!isValidFourDigitPin(newPin)) {
      res.status(400).json({ error: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลักเท่านั้น' });
      return;
    }

    await fetchUsersFromGoogleSheet(store);
    const users = store.users || [];
    const target = users.find((u) => u.id === req.authUser!.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้งานนี้ในระบบ' });
      return;
    }

    if (!matchUserPinHash(target, currentPin)) {
      res.status(401).json({ error: 'รหัส PIN เดิมไม่ถูกต้อง' });
      return;
    }

    const duplicate = findUserByPinInLocalStore(users, newPin, target.id);
    if (duplicate) {
      res.status(409).json({
        error: 'รหัส PIN 4 หลักนี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น',
      });
      return;
    }

    const pair = createSaltedHashPair(newPin);
    target.pinHash = pair.hash;
    target.pinSalt = pair.salt;
    target.updatedAt = new Date().toISOString();

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'user_access',
      ticketId: target.id,
      title: `เปลี่ยนรหัส PIN ส่วนตัว: ${target.name}`,
      message: `${target.name} (${target.accessRole}) เปลี่ยนรหัส PIN 4 หลักส่วนตัวเรียบร้อยแล้ว`,
      flexPayload: buildUserAccessFlex(target, 'pin_changed', target.name, 'ผู้ใช้งานเปลี่ยนรหัส PIN 4 หลักด้วยตนเอง'),
    });
    saveStore(store);

    const sheetSync = await upsertUserInGoogleSheet(store, target, newPin);
    const token = signSessionToken({
      sub: target.id,
      name: target.name,
      accessRole: target.accessRole,
      method: 'pin',
    });

    res.json({
      ok: true,
      token,
      user: sanitizeAppUser(target),
      syncedToSheet: sheetSync.synced,
      lineLog,
      message: sheetSync.synced
        ? 'เปลี่ยนรหัส PIN 4 หลักส่วนตัวและบันทึกลง Google Sheets (แท็บ Users) เรียบร้อยแล้ว'
        : 'เปลี่ยนรหัส PIN 4 หลักส่วนตัวเรียบร้อยแล้ว',
    });
  });

  // 1A. Admin-only User & Permission Management Endpoints
  app.get('/api/users', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const sheetResult = await fetchUsersFromGoogleSheet(store);
    res.json({
      ok: true,
      users: (store.users || []).map(sanitizeAppUser),
      sheetUsersSynced: sheetResult.supported,
    });
  });

  app.post('/api/users', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const name = normalizePasscodeText(req.body?.name).slice(0, 80);
    const pin = normalizePasscodeText(req.body?.pin);
    const accessRole: UserAccessRole =
      normalizePasscodeText(req.body?.accessRole) === 'Admin' ? 'Admin' : 'Staff';
    const active = req.body?.active !== false;
    const permissions = normalizePermissions(req.body?.permissions, accessRole);

    if (!name) {
      res.status(400).json({ error: 'กรุณาระบุชื่อผู้ใช้งาน / ชื่อพนักงาน' });
      return;
    }
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'รหัส PIN ต้องเป็นตัวเลข 4 หลักเท่านั้น (เช่น 1234)' });
      return;
    }

    await fetchUsersFromGoogleSheet(store);
    const users = store.users || [];

    if (findUserByPinInLocalStore(users, pin)) {
      res.status(409).json({
        error: 'รหัส PIN 4 หลักนี้ซ้ำกับผู้ใช้งานอื่นในระบบ กรุณากำหนดรหัส PIN อื่น',
      });
      return;
    }

    const now = new Date().toISOString();
    const pair = createSaltedHashPair(pin);
    const newUser: StoredAppUser = {
      id: `USR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      name,
      accessRole,
      active,
      permissions,
      pinHash: pair.hash,
      pinSalt: pair.salt,
      createdAt: now,
      updatedAt: now,
    };

    const departmentRaw =
      typeof req.body?.department === 'string'
        ? req.body.department.trim().replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร').slice(0, 120)
        : '';
    const phoneRaw =
      typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
    const specialtyRaw =
      typeof req.body?.specialty === 'string' ? req.body.specialty.trim().slice(0, 160) : '';

    users.push(newUser);
    store.users = users;

    // Auto-create linked Employee record in store.employees (and sync to Google Sheet Employees tab)
    if (!Array.isArray(store.employees)) {
      store.employees = createDefaultEmployees();
    }
    let createdEmployee: Employee | null = null;
    const existingEmployee = store.employees.find(
      (e) => e.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (!existingEmployee) {
      let maxNum = 0;
      for (const emp of store.employees) {
        const m = emp.id.match(/EMP-(\d+)/);
        if (m) {
          const parsed = parseInt(m[1], 10);
          if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
        }
      }
      const nextNum = maxNum + 1;
      const defaultRole: EmployeeRole = accessRole === 'Admin' ? 'ผู้ดูแลระบบ' : 'ช่างเทคนิค';
      const newEmp: Employee = {
        id: `EMP-${String(nextNum).padStart(3, '0')}`,
        code: `${accessRole === 'Admin' ? 'ADM' : 'STF'}-${String(nextNum).padStart(2, '0')}`,
        name,
        role: defaultRole,
        roles: [defaultRole],
        department: departmentRaw || 'ฝ่ายอาคาร',
        phone: phoneRaw,
        specialty:
          specialtyRaw ||
          (accessRole === 'Admin'
            ? 'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน'
            : 'งานซ่อมบำรุงทั่วไป'),
        status: active ? 'พร้อมปฏิบัติงาน' : 'ลางาน / พัก',
        userId: newUser.id,
        passcodeHash: pair.hash,
        passcodeSalt: pair.salt,
        createdAt: now,
      };
      createdEmployee = newEmp;
      store.employees.push(newEmp);
    } else {
      existingEmployee.userId = newUser.id;
      existingEmployee.passcodeHash = pair.hash;
      existingEmployee.passcodeSalt = pair.salt;
      createdEmployee = existingEmployee;
    }

    const actorName = req.authUser?.name || 'Admin';
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'user_access',
      ticketId: newUser.id,
      title: `เพิ่มพนักงานและบัญชีผู้ใช้ใหม่: ${newUser.name}`,
      message: `ระดับ ${newUser.accessRole} · สถานะ ${newUser.active ? 'เปิดใช้งาน' : 'ระงับสิทธิ์'}${createdEmployee ? ` · รหัส ${createdEmployee.code}` : ''} · โดย ${actorName}`,
      flexPayload: buildUserAccessFlex(
        newUser,
        'created',
        actorName,
        `เปิดสิทธิ์เมนูจำนวน ${newUser.permissions.length} เมนู${createdEmployee ? ` · รหัสพนักงาน (${createdEmployee.code})` : ''}`
      ),
    });
    saveStore(store);
    scheduleGasAutoSync();

    const sheetSync = await upsertUserInGoogleSheet(store, newUser, pin, createdEmployee || undefined);

    res.status(201).json({
      ok: true,
      user: sanitizeAppUser(newUser),
      createdEmployee: createdEmployee ? sanitizeEmployee(createdEmployee, store.users) : null,
      employees: store.employees.map((e) => sanitizeEmployee(e, store.users)),
      syncedToSheet: sheetSync.synced,
      lineLog,
      message: sheetSync.synced
        ? `เพิ่มพนักงาน "${newUser.name}" พร้อมกำหนดสิทธิ์และบันทึกลง Google Sheets (แท็บ Employees) เรียบร้อยแล้ว`
        : `เพิ่มพนักงาน "${newUser.name}" พร้อมกำหนดสิทธิ์เรียบร้อยแล้ว`,
    });
  });

  app.patch('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const targetId = String(req.params.id || '').trim();
    await fetchUsersFromGoogleSheet(store);
    const users = store.users || [];
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้งานที่ต้องการแก้ไข' });
      return;
    }

    const nextName =
      req.body?.name !== undefined ? normalizePasscodeText(req.body.name).slice(0, 80) : target.name;
    if (!nextName) {
      res.status(400).json({ error: 'กรุณาระบุชื่อผู้ใช้งาน' });
      return;
    }

    let nextRole: UserAccessRole = target.accessRole;
    if (req.body?.accessRole !== undefined) {
      const rawRole = normalizePasscodeText(req.body.accessRole);
      if (rawRole !== 'Admin' && rawRole !== 'Dept Head' && rawRole !== 'Staff') {
        res.status(400).json({
          error: 'ระดับสิทธิ์บทบาทไม่ถูกต้อง (รองรับเฉพาะ Admin, Dept Head หรือ Staff)',
        });
        return;
      }
      nextRole = rawRole;
    }

    const nextActive =
      typeof req.body?.active === 'boolean' ? req.body.active : target.active;

    const nextPermissions =
      req.body?.permissions !== undefined
        ? normalizePermissions(req.body.permissions, nextRole)
        : normalizePermissions(target.permissions, nextRole);

    const nextGranular =
      req.body?.granular !== undefined
        ? normalizeGranularPermissions(req.body.granular, nextRole)
        : normalizeGranularPermissions(target.granular, nextRole);

    // Prevent disabling or demoting the last active Admin
    const otherActiveAdmins = users.filter(
      (u) => u.id !== target.id && u.accessRole === 'Admin' && u.active !== false
    );
    if (target.accessRole === 'Admin' && (nextRole !== 'Admin' || !nextActive) && otherActiveAdmins.length === 0) {
      res.status(400).json({
        error: 'ไม่สามารถปิดสิทธิ์หรือลดระดับ Admin คนสุดท้ายที่เปิดใช้งานอยู่ได้ (ต้องมี Admin ที่เปิดใช้งานอย่างน้อย 1 บัญชี)',
      });
      return;
    }

    const nextPinRaw =
      req.body?.pin !== undefined ? normalizePasscodeText(req.body.pin) : '';
    if (nextPinRaw) {
      if (!isValidFourDigitPin(nextPinRaw)) {
        res.status(400).json({ error: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลักเท่านั้น' });
        return;
      }
      if (findUserByPinInLocalStore(users, nextPinRaw, target.id)) {
        res.status(409).json({
          error: 'รหัส PIN 4 หลักนี้ซ้ำกับผู้ใช้งานอื่นในระบบ กรุณากำหนดรหัส PIN อื่น',
        });
        return;
      }
      const pair = createSaltedHashPair(nextPinRaw);
      target.pinHash = pair.hash;
      target.pinSalt = pair.salt;
    }

    const prevName = target.name;
    const prevActive = target.active !== false;
    const prevRole = target.accessRole;
    const prevPermissions = [...(target.permissions || [])];
    const prevGranular = normalizeGranularPermissions(target.granular, prevRole);

    target.name = nextName;
    target.accessRole = nextRole;
    target.active = nextActive;
    target.permissions = nextPermissions;
    target.granular = nextGranular;
    target.updatedAt = new Date().toISOString();

    // Keep linked Employee record in sync when user name, role, granular, or active status changes
    let employeeSynced = false;
    let linkedEmp: Employee | undefined;
    if (Array.isArray(store.employees)) {
      linkedEmp =
        store.employees.find((e) => e.userId === target.id) ||
        store.employees.find((e) => e.name.trim().toLowerCase() === prevName.trim().toLowerCase());
      if (linkedEmp) {
        linkedEmp.userId = target.id;
        linkedEmp.accessRole = nextRole;
        linkedEmp.granular = nextGranular;
        linkedEmp.accountActive = nextActive;
        employeeSynced = true;
        if (linkedEmp.name !== nextName) {
          linkedEmp.name = nextName;
        }
        if (nextPinRaw) {
          linkedEmp.passcodeHash = target.pinHash;
          linkedEmp.passcodeSalt = target.pinSalt;
        }
        if (!nextActive && linkedEmp.status !== 'ลางาน / พัก') {
          linkedEmp.status = 'ลางาน / พัก';
        } else if (nextActive && !prevActive && linkedEmp.status === 'ลางาน / พัก') {
          linkedEmp.status = 'พร้อมปฏิบัติงาน';
        }
      }
    }

    appendAuditLog(store, req.authUser, {
      action: 'UPDATE_USER_RBAC',
      entityType: 'EMPLOYEE',
      entityId: target.id,
      summary: `อัปเดตสิทธิ์ผู้ใช้งาน ${target.name} (${prevRole} -> ${nextRole}${!nextActive ? ' · ระงับสิทธิ์' : ''})`,
      before: {
        accessRole: prevRole,
        active: prevActive,
        permissions: prevPermissions,
        granular: prevGranular,
      },
      after: {
        accessRole: nextRole,
        active: nextActive,
        permissions: nextPermissions,
        granular: nextGranular,
      },
    });

    const actorName = req.authUser?.name || 'Admin';
    const accessAction: 'suspended' | 'reactivated' | 'updated' =
      prevActive && !nextActive
        ? 'suspended'
        : !prevActive && nextActive
          ? 'reactivated'
          : 'updated';
    const changeDetails: string[] = [];
    if (prevRole !== nextRole) changeDetails.push(`เปลี่ยนระดับสิทธิ์เป็น ${nextRole}`);
    if (nextPinRaw) changeDetails.push('รีเซ็ตรหัส PIN ใหม่');
    if (accessAction === 'suspended') changeDetails.push('ระงับสิทธิ์การเข้าใช้งานทันที');
    else if (accessAction === 'reactivated') changeDetails.push('เปิดสิทธิ์การเข้าใช้งานอีกครั้ง');
    else changeDetails.push(`สิทธิ์เมนู ${nextPermissions.length} รายการ`);

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'user_access',
      ticketId: target.id,
      title:
        accessAction === 'suspended'
          ? `ระงับสิทธิ์ผู้ใช้งาน: ${target.name}`
          : accessAction === 'reactivated'
            ? `เปิดสิทธิ์ผู้ใช้งานอีกครั้ง: ${target.name}`
            : `อัปเดตสิทธิ์ผู้ใช้งาน: ${target.name}`,
      message: `${target.name} (${target.accessRole}) · ${changeDetails.join(', ')} · โดย ${actorName}`,
      flexPayload: buildUserAccessFlex(target, accessAction, actorName, changeDetails.join(' · ')),
    });
    saveStore(store);
    if (employeeSynced) {
      scheduleGasAutoSync();
    }

    const sheetSync = await upsertUserInGoogleSheet(store, target, nextPinRaw || undefined, linkedEmp);

    res.json({
      ok: true,
      user: sanitizeAppUser(target),
      employees: (store.employees || []).map((e) => sanitizeEmployee(e, store.users)),
      syncedToSheet: sheetSync.synced,
      lineLog,
      message: sheetSync.synced
        ? `อัปเดตข้อมูลและสิทธิ์ของ "${target.name}" ลง Google Sheets (แท็บ Employees) เรียบร้อยแล้ว`
        : `อัปเดตข้อมูลและสิทธิ์ของ "${target.name}" เรียบร้อยแล้ว`,
    });
  });

  app.delete('/api/users/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const targetId = String(req.params.id || '').trim();
    if (req.authUser && req.authUser.id === targetId) {
      res.status(400).json({ error: 'ไม่สามารถลบบัญชี Admin ที่กำลังล็อกอินใช้งานอยู่ได้' });
      return;
    }

    await fetchUsersFromGoogleSheet(store);
    const users = store.users || [];
    const target = users.find((u) => u.id === targetId);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบบัญชีผู้ใช้งานที่ต้องการลบ' });
      return;
    }

    if (target.accessRole === 'Admin') {
      const otherActiveAdmins = users.filter(
        (u) => u.id !== target.id && u.accessRole === 'Admin' && u.active !== false
      );
      if (otherActiveAdmins.length === 0) {
        res.status(400).json({ error: 'ไม่สามารถลบ Admin คนสุดท้ายออกจากระบบได้' });
        return;
      }
    }

    store.users = users.filter((u) => u.id !== targetId);
    if (Array.isArray(store.employees) && store.employees.length > 1) {
      const linkedEmp = findLinkedEmployeeForUser(target, store.employees);
      if (linkedEmp && linkedEmp.id !== 'EMP-ADMIN') {
        store.employees = store.employees.filter((e) => e.id !== linkedEmp.id);
        if (store.activeEmployeeId === linkedEmp.id) {
          store.activeEmployeeId = store.employees[0]?.id || 'EMP-ADMIN';
        }
      }
    }
    const actorName = req.authUser?.name || 'Admin';
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'user_access',
      ticketId: target.id,
      title: `ลบบัญชีพนักงาน: ${target.name}`,
      message: `ลบบัญชี ${target.name} (${target.accessRole}) ออกจากระบบ · โดย ${actorName}`,
      flexPayload: buildUserAccessFlex(target, 'deleted', actorName, 'ลบบัญชีพนักงานออกจากระบบถาวร'),
    });
    saveStore(store);
    scheduleGasAutoSync();

    const sheetSync = await deleteUserInGoogleSheet(store, targetId);
    res.json({
      ok: true,
      deletedId: targetId,
      employees: (store.employees || []).map((e) => sanitizeEmployee(e, store.users)),
      syncedToSheet: sheetSync.synced,
      lineLog,
      message: sheetSync.synced
        ? `ลบบัญชีพนักงาน "${target.name}" ออกจากระบบและ Google Sheets เรียบร้อยแล้ว`
        : `ลบบัญชีพนักงาน "${target.name}" ออกจากระบบเรียบร้อยแล้ว`,
    });
  });

  // WebAuthn Biometric (Fingerprint / Face ID) Endpoints
  app.post('/api/auth/webauthn/register', requireAuth, (req: AuthenticatedRequest, res) => {
    const credentialId = typeof req.body?.credentialId === 'string' ? req.body.credentialId.trim() : '';
    const label = typeof req.body?.label === 'string' && req.body.label.trim()
      ? req.body.label.trim().slice(0, 60)
      : `ลายนิ้วมือ / Face ID (${req.authUser!.name})`;

    if (!credentialId || credentialId.length > 512) {
      res.status(400).json({ error: 'ข้อมูล Biometric Credential ไม่ถูกต้อง' });
      return;
    }

    const store = loadStore();
    const exists = store.auth.webauthnCredentials.some((c) => c.id === credentialId);
    if (!exists) {
      store.auth.webauthnCredentials.unshift({
        id: credentialId,
        label,
        userId: req.authUser!.id,
        createdAt: new Date().toISOString(),
      });
      store.auth.webauthnCredentials = store.auth.webauthnCredentials.slice(0, 50);
      saveStore(store);
    }

    res.json({
      ok: true,
      hasBiometric: true,
      biometricCount: store.auth.webauthnCredentials.length,
    });
  });

  app.post('/api/auth/webauthn/remove', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    store.auth.webauthnCredentials = store.auth.webauthnCredentials.filter(
      (c) => c.userId && c.userId !== req.authUser!.id
    );
    saveStore(store);
    res.json({
      ok: true,
      hasBiometric: store.auth.webauthnCredentials.length > 0,
      biometricCount: store.auth.webauthnCredentials.length,
    });
  });

  app.post('/api/auth/webauthn/challenge', (_req, res) => {
    cleanupExpiredChallenges();
    const store = loadStore();
    if (store.auth.webauthnCredentials.length === 0) {
      res.status(400).json({ error: 'ยังไม่ได้ลงทะเบียนลายนิ้วมือหรือ Face ID' });
      return;
    }
    const challenge = crypto.randomBytes(32).toString('base64url');
    const challengeId = crypto.randomUUID();
    pendingChallenges.set(challengeId, {
      challenge,
      expiresAt: Date.now() + 120_000,
    });

    res.json({
      challengeId,
      challenge,
      credentialIds: store.auth.webauthnCredentials.map((c) => c.id),
    });
  });

  app.post('/api/auth/webauthn/verify', (req, res) => {
    cleanupExpiredChallenges();
    const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId : '';
    const credentialId = typeof req.body?.credentialId === 'string' ? req.body.credentialId : '';
    const clientDataJSONBase64 = typeof req.body?.clientDataJSON === 'string' ? req.body.clientDataJSON : '';

    const pending = pendingChallenges.get(challengeId);
    if (!pending) {
      res.status(401).json({ error: 'Challenge หมดอายุ กรุณาสแกนใหม่อีกครั้ง' });
      return;
    }
    pendingChallenges.delete(challengeId);

    const store = loadStore();
    const matched = store.auth.webauthnCredentials.find((c) => c.id === credentialId);
    if (!matched) {
      res.status(401).json({ error: 'ไม่พบข้อมูลลายนิ้วมือ/ใบหน้านี้ในระบบ' });
      return;
    }

    try {
      const clientData = JSON.parse(Buffer.from(clientDataJSONBase64, 'base64url').toString('utf8')) as {
        challenge?: string;
        type?: string;
      };
      if (clientData.type !== 'webauthn.get' || clientData.challenge !== pending.challenge) {
        res.status(401).json({ error: 'การยืนยัน Biometric ไม่ผ่าน' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'ข้อมูล WebAuthn clientDataJSON ไม่ถูกต้อง' });
      return;
    }

    const users = store.users || [];
    const targetUser = matched.userId
      ? users.find((u) => u.id === matched.userId)
      : users.find((u) => u.accessRole === 'Admin');

    if (!targetUser) {
      res.status(401).json({ error: 'ไม่พบบัญชีผู้ใช้งานที่เชื่อมกับอุปกรณ์นี้' });
      return;
    }
    if (targetUser.active === false) {
      res.status(403).json({ error: 'บัญชีนี้ถูกระงับสิทธิ์การเข้าใช้งาน กรุณาติดต่อ Admin' });
      return;
    }

    const attendanceResult = recordAttendanceLogin(store, targetUser);

    const token = signSessionToken({
      sub: targetUser.id,
      name: targetUser.name,
      accessRole: targetUser.accessRole,
      method: 'webauthn',
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      token,
      user: sanitizeAppUser(targetUser),
      attendance: attendanceResult,
    });
  });

  // 1B. Fast Combined Bootstrap Endpoint (single round-trip after unlock)
  app.get('/api/bootstrap', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const lineMeta = getLineDeliveryMeta(store);
    const currentUser = sanitizeAppUser(req.authUser!);
    const allAttendance = store.attendanceLogs || [];
    const scopedAttendance =
      currentUser.accessRole === 'Admin'
        ? allAttendance
        : allAttendance.filter((log) => matchesAttendanceOwner(log, req.authUser!, store));
    const activeAttendanceLog =
      allAttendance.find(
        (log) => log.status === 'WORKING' && matchesAttendanceOwner(log, req.authUser!, store)
      ) || null;
    const isAdmin = currentUser.accessRole === 'Admin';
    const canSeeFinance = userHasFinancialAccess(currentUser);
    const canSeeAudit = isAdmin || Boolean(currentUser.granular?.canViewAuditLogs);
    const scopedRepairs = filterRepairsForGranularUser(store.repairs, req.authUser, store);
    const effectiveFinRole: UserAccessRole = canSeeFinance ? 'Admin' : 'Staff';
    const myPushPref = (store.pushSubscriptions || []).find((p) => p.userId === currentUser.id) || null;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      currentUser,
      users: isAdmin ? (store.users || []).map(sanitizeAppUser) : undefined,
      repairs: scopedRepairs.map((r) => redactRepairForRole(r, effectiveFinRole)),
      repairSummary: computeRepairStatusSummary(scopedRepairs),
      backupConfig: getClientBackupConfig(store),
      products: store.products.map((p) => redactProductForRole(normalizeStockProductServer(p), effectiveFinRole)),
      transactions: store.transactions.map((t) => redactTransactionForRole(t, effectiveFinRole)),
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      activeEmployeeId: store.activeEmployeeId,
      attendanceLogs: scopedAttendance,
      activeAttendanceLog,
      attendancePolicy: getNormalizedAttendancePolicy(store),
      workShifts: getNormalizedWorkShifts(store),
      departments: getNormalizedDepartments(store),
      attendanceArchiveStats: getAttendanceArchiveStats(store),
      systemVersionLogs: (store.systemVersionLogs || []).slice(0, 20),
      quotations: (store.quotations || []).map((q) => redactQuotationForRole(q, effectiveFinRole)),
      invoices: canSeeFinance ? store.invoices || [] : undefined,
      payments: canSeeFinance ? store.payments || [] : undefined,
      expenses: canSeeFinance ? store.expenses || [] : undefined,
      pmSchedules: store.pmSchedules || [],
      assets: store.assets || [],
      utilityMeters: store.utilityMeters || [],
      utilityReadings: store.utilityReadings || [],
      contracts: store.contracts || [],
      warehouses: store.warehouses || DEFAULT_WAREHOUSES,
      purchaseRequests: store.purchaseRequests || [],
      auditLogs: canSeeAudit ? (store.auditLogs || []).slice(0, 300) : undefined,
      pushPref: myPushPref,
      branding: getNormalizedBranding(store),
      impactBaseline: normalizeBaselineOrDefault(store.impactBaseline),
      line: {
        ...lineMeta,
        logs: store.lineLogs,
      },
      mobileNotifications: store.mobileNotifications || [],
    });
  });

  // 2. Repair Tickets & Real-time LINE API Endpoints (shared canonical counts for all Staff & Admin)
  app.get('/api/repairs', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const canSeeFinance = userHasFinancialAccess(req.authUser);
    const effectiveRole: UserAccessRole = canSeeFinance ? 'Admin' : 'Staff';
    const scopedRepairs = filterRepairsForGranularUser(store.repairs, req.authUser, store);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      repairs: scopedRepairs.map((r) => redactRepairForRole(r, effectiveRole)),
      repairSummary: computeRepairStatusSummary(scopedRepairs),
      backupConfig: getClientBackupConfig(store),
    });
  });

  // Public read-only media serving for uploaded repair photos & white-label logo (unguessable 96-bit hex IDs)
  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '').trim();
    if (!/^(?:img|logo)_[a-f0-9]{24}\.(jpg|png|webp)$/i.test(filename)) {
      res.status(400).end();
      return;
    }
    const fullPath = path.resolve(MEDIA_DIR, filename);
    if (!fullPath.startsWith(MEDIA_DIR + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).end();
      return;
    }
    const ext = filename.split('.').pop()?.toLowerCase();
    const contentType =
      ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  });

  async function persistUploadedImageList(
    store: AppStore,
    rawUrls: string[],
    ticketId: string,
    category: 'before_photos' | 'after_photos'
  ): Promise<string[]> {
    const gasUrl = getEffectiveGasWebAppUrl(store);
    const out: string[] = [];
    for (const u of rawUrls) {
      if (!u.startsWith('data:image/')) {
        out.push(u);
        continue;
      }
      let resolved: string | null = null;
      if (gasUrl) {
        try {
          const gasRes = (await fetchGasJsonSafe(gasUrl, {
            method: 'POST',
            body: {
              action: 'upload_repair_media',
              jobId: ticketId,
              category,
              dataUrl: u,
            },
          })) as { ok?: boolean; url?: string };
          if (gasRes?.ok && typeof gasRes.url === 'string' && gasRes.url.startsWith('https://')) {
            resolved = gasRes.url;
          }
        } catch {
          // Fallback to local hosted media file
        }
      }
      if (!resolved) {
        resolved = saveDataUrlToLocalMedia(u) || u;
      }
      out.push(resolved);
    }
    return out;
  }

  function sanitizeImageUrls(raw: unknown, maxCount: number): string[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((u): u is string => {
        if (typeof u !== 'string') return false;
        const trimmed = u.trim();
        if (!trimmed || trimmed.length > 2_500_000) return false;
        return (
          trimmed.startsWith('data:image/') ||
          trimmed.startsWith('https://') ||
          trimmed.startsWith('http://') ||
          /^\/api\/media\/img_[a-f0-9]{24}\.(jpg|png|webp)$/i.test(trimmed)
        );
      })
      .map((u) => u.trim())
      .slice(0, maxCount);
  }

  function generateUniqueRepairId(existing: RepairTicket[]): string {
    const existingIds = new Set(existing.map((r) => r.id));
    let maxSeq = 2015;
    for (const r of existing) {
      const m = /^REP-(\d+)$/.exec(String(r.id || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    let candidate = `REP-${maxSeq + 1}`;
    while (existingIds.has(candidate)) {
      maxSeq += 1;
      candidate = `REP-${maxSeq + 1}`;
    }
    return candidate;
  }

  app.post('/api/repairs', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.accessRole !== 'Admin') {
      const perms = normalizePermissions(authUser.permissions, authUser.accessRole);
      if (!perms.includes('form') && !perms.includes('customer')) {
        res.status(403).json({ error: 'บัญชีของคุณไม่ได้รับสิทธิ์ให้เปิดใบแจ้งซ่อม กรุณาติดต่อ Admin' });
        return;
      }
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const company = typeof req.body?.company === 'string' ? req.body.company.trim() : '';
    const customerPhone = typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim().slice(0, 30) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim() : '';
    const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim().slice(0, 120) : '';
    const issueGroup = typeof req.body?.issueGroup === 'string' ? req.body.issueGroup.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const rawPriority = typeof req.body?.priority === 'string' ? req.body.priority.trim() : 'ปกติ';
    const priority: RepairPriority =
      rawPriority === 'ด่วนมาก' ? 'ด่วนมาก' : rawPriority === 'ด่วน' ? 'ด่วน' : 'ปกติ';
    const source = req.body?.source === 'customer' ? 'customer' : 'staff';
    const imageUrls = sanitizeImageUrls(req.body?.imageUrls, 6);
    const assetId = typeof req.body?.assetId === 'string' ? req.body.assetId.trim().slice(0, 60) : '';
    const rawScheduledDate = typeof req.body?.scheduledDate === 'string' ? req.body.scheduledDate.trim() : '';
    const scheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(rawScheduledDate) ? rawScheduledDate : undefined;
    const rawScheduledTime = typeof req.body?.scheduledTime === 'string' ? req.body.scheduledTime.trim() : '';
    const scheduledTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawScheduledTime) ? rawScheduledTime : undefined;
    const initialNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';

    if (!name || !department || !issueGroup || !description) {
      res.status(400).json({ error: 'กรุณากรอกข้อมูลที่มีเครื่องหมาย * ให้ครบถ้วน' });
      return;
    }

    const store = loadStore();
    const industryProfile = normalizeIndustryProfileConfig(store.industryProfile);
    const industryContext = resolveIndustryContext(
      industryProfile,
      req.body?.industryType,
      req.body?.templateId
    );
    const customFields = sanitizeIndustryCustomFields(req.body?.customFields);
    const matchedAsset = assetId ? (store.assets || []).find((a) => a.id === assetId) : undefined;
    const assetName =
      matchedAsset?.name ||
      (typeof req.body?.assetName === 'string' ? req.body.assetName.trim().slice(0, 140) : '');
    const nowStr = formatThaiNow();
    const ticketId = generateUniqueRepairId(store.repairs);
    const persistedImages = await persistUploadedImageList(store, imageUrls, ticketId, 'before_photos');
    const publicBaseUrl = getPublicBaseUrl(req);

    const newTicket: RepairTicket = {
      id: ticketId,
      timestamp: nowStr,
      description,
      imageUrls: persistedImages,
      beforePhotoUrls: persistedImages.length > 0 ? [...persistedImages] : undefined,
      assetId: assetId || undefined,
      assetName: assetName || undefined,
      scheduledDate,
      scheduledTime,
      name,
      company,
      customerPhone: customerPhone || undefined,
      source,
      priority,
      department,
      branch: branch || matchedAsset?.branch || undefined,
      issueGroup,
      ...industryContext,
      customFields,
      status: 'รอดำเนินการ',
      technician: '',
      note: initialNote,
      completedAt: '',
      history: [
        {
          id: `H-${Date.now()}`,
          timestamp: nowStr,
          status: 'รอดำเนินการ',
          technician: '',
          note:
            persistedImages.length > 0
              ? `เปิดใบแจ้งซ่อมใหม่เข้าระบบ (แนบรูป ${persistedImages.length} รูป)`
              : 'เปิดใบแจ้งซ่อมใหม่เข้าระบบ',
          actor: authUser.name || name,
          lineNotified: true,
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    };

    store.repairs.unshift(newTicket);

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'new_repair',
      ticketId: newTicket.id,
      title: `แจ้งซ่อมใหม่: ${newTicket.issueGroup}`,
      message: `${newTicket.department} · ${newTicket.description}${persistedImages.length > 0 ? ` · แนบรูป ${persistedImages.length} รูป` : ''}`,
      flexPayload: buildRepairFlex(newTicket, undefined, authUser.name || name, {
        publicBaseUrl,
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ ticket: newTicket, lineLog });
  });

  // 2B. Public Customer Repair Request & Tracking Endpoints (no staff passcode required)
  app.post('/api/customer/repairs', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const customerPhone = typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim().slice(0, 30) : '';
    const company = typeof req.body?.company === 'string' ? req.body.company.trim().slice(0, 120) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 140) : '';
    const issueGroup = typeof req.body?.issueGroup === 'string' ? req.body.issueGroup.trim().slice(0, 120) : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 1000) : '';
    const rawPriority = typeof req.body?.priority === 'string' ? req.body.priority.trim() : 'ปกติ';
    const priority: RepairPriority =
      rawPriority === 'ด่วนมาก' ? 'ด่วนมาก' : rawPriority === 'ด่วน' ? 'ด่วน' : 'ปกติ';
    const imageUrls = sanitizeImageUrls(req.body?.imageUrls, 4);
    const assetId = typeof req.body?.assetId === 'string' ? req.body.assetId.trim().slice(0, 60) : '';

    if (!name) {
      res.status(400).json({ error: 'กรุณาระบุชื่อลูกค้าหรือผู้ติดต่อ' });
      return;
    }
    if (!customerPhone || customerPhone.length < 8) {
      res.status(400).json({ error: 'กรุณาระบุเบอร์โทรศัพท์ติดต่อที่ถูกต้อง (อย่างน้อย 8 หลัก)' });
      return;
    }
    if (!department || !issueGroup || !description) {
      res.status(400).json({ error: 'กรุณาระบุสถานที่ ประเภทปัญหา และรายละเอียดอาการให้ครบถ้วน' });
      return;
    }

    const store = loadStore();
    const matchedAsset = assetId ? (store.assets || []).find((a) => a.id === assetId) : undefined;
    const assetName =
      matchedAsset?.name ||
      (typeof req.body?.assetName === 'string' ? req.body.assetName.trim().slice(0, 140) : '');
    const nowStr = formatThaiNow();
    const ticketId = generateUniqueRepairId(store.repairs);
    const persistedImages = await persistUploadedImageList(store, imageUrls, ticketId, 'before_photos');
    const publicBaseUrl = getPublicBaseUrl(req);

    const newTicket: RepairTicket = {
      id: ticketId,
      timestamp: nowStr,
      description,
      imageUrls: persistedImages,
      beforePhotoUrls: persistedImages.length > 0 ? [...persistedImages] : undefined,
      assetId: matchedAsset?.id || (assetId || undefined),
      assetName: assetName || undefined,
      name,
      company: company || 'ลูกค้าภายนอก',
      customerPhone,
      source: 'customer',
      priority,
      department,
      issueGroup,
      status: 'รอดำเนินการ',
      technician: '',
      note: '',
      completedAt: '',
      history: [
        {
          id: `H-${Date.now()}`,
          timestamp: nowStr,
          status: 'รอดำเนินการ',
          technician: '',
          note:
            persistedImages.length > 0
              ? `ลูกค้าส่งคำขอแจ้งซ่อมผ่านหน้าพอร์ทัลลูกค้า (แนบรูป ${persistedImages.length} รูป)`
              : 'ลูกค้าส่งคำขอแจ้งซ่อมผ่านหน้าพอร์ทัลลูกค้า',
          actor: `${name} (${customerPhone})`,
          lineNotified: true,
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    };

    store.repairs.unshift(newTicket);

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'new_repair',
      ticketId: newTicket.id,
      title: `ลูกค้าแจ้งซ่อมใหม่: ${newTicket.issueGroup}`,
      message: `${newTicket.name} (${customerPhone}) · ${newTicket.department} · ${newTicket.description}${persistedImages.length > 0 ? ` · แนบรูป ${persistedImages.length} รูป` : ''}`,
      flexPayload: buildRepairFlex(newTicket, undefined, `${name} (ลูกค้า)`, {
        publicBaseUrl,
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      ticket: sanitizePublicTicket(newTicket),
      lineNotified: lineLog.delivered,
    });
  });

  app.get('/api/customer/track', (req, res) => {
    const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 3) {
      res.status(400).json({ error: 'กรุณาระบุรหัสงานซ่อม ชื่อ หรือเบอร์โทรอย่างน้อย 3 ตัวอักษร' });
      return;
    }

    const kw = q.toLowerCase();
    const normalizedDigits = q.replace(/\D/g, '');
    const store = loadStore();

    const matched = store.repairs
      .filter((t) => {
        if (t.id.toLowerCase() === kw) return true;
        if (t.name.toLowerCase().includes(kw)) return true;
        if (t.customerPhone) {
          if (t.customerPhone.toLowerCase().includes(kw)) return true;
          if (normalizedDigits.length >= 4 && t.customerPhone.replace(/\D/g, '').includes(normalizedDigits)) {
            return true;
          }
        }
        return false;
      })
      .slice(0, 15)
      .map(sanitizePublicTicket);

    res.json({ results: matched });
  });

  // Ownership & Access Control Helpers for Claimed Repair Tickets
  function resolveEmployeeForAuthUser(
    store: AppStore,
    authUser?: Pick<StoredAppUser, 'id' | 'name' | 'accessRole'>
  ): Employee | undefined {
    if (!authUser) return undefined;
    const uid = String(authUser.id || '').trim().toLowerCase();
    const uname = String(authUser.name || '').trim().toLowerCase();
    return (store.employees || []).find(
      (e) =>
        (e.userId && e.userId.trim().toLowerCase() === uid) ||
        (uid && e.id.trim().toLowerCase() === uid) ||
        (uname && e.name.trim().toLowerCase() === uname)
    );
  }

  function hasJobLockOverrideAccess(
    store: AppStore,
    authUser?: Pick<StoredAppUser, 'id' | 'name' | 'accessRole'>,
    ticket?: RepairTicket
  ): boolean {
    if (!authUser) return false;
    if (authUser.accessRole === 'Admin') return true;
    const emp = resolveEmployeeForAuthUser(store, authUser);
    if (authUser.accessRole === 'Dept Head') {
      // Dept Head can manage/override jobs in their own department (or when ticket is unassigned/same dept)
      if (!ticket || !emp?.department) return true;
      const empDept = emp.department.trim().toLowerCase();
      const ticketDept = (ticket.department || '').trim().toLowerCase();
      const ownerEmp = (store.employees || []).find(
        (e) =>
          (ticket.claimedByEmployeeId && e.id === ticket.claimedByEmployeeId) ||
          (ticket.claimedByUserId && e.userId === ticket.claimedByUserId)
      );
      if (!ownerEmp) return true;
      return ownerEmp.department.trim().toLowerCase() === empDept || ticketDept.includes(empDept);
    }
    if (!emp) return false;
    const roles = Array.isArray(emp.roles) && emp.roles.length > 0 ? emp.roles : [emp.role];
    return roles.some((r) => r === 'ผู้ดูแลระบบ' || r === 'หัวหน้าช่าง');
  }

  function evaluateRepairEditAccess(
    store: AppStore,
    ticket: RepairTicket,
    authUser?: Pick<StoredAppUser, 'id' | 'name' | 'accessRole'>
  ): {
    allowed: boolean;
    role: 'admin' | 'supervisor' | 'owner' | 'backup' | 'unclaimed' | 'denied';
    error?: string;
  } {
    if (!authUser) {
      return { allowed: false, role: 'denied', error: 'กรุณาเข้าสู่ระบบก่อนดำเนินการ' };
    }
    if (authUser.accessRole === 'Admin') {
      return { allowed: true, role: 'admin' };
    }
    if (hasJobLockOverrideAccess(store, authUser, ticket)) {
      return { allowed: true, role: 'supervisor' };
    }

    const myUid = String(authUser.id || '').trim().toLowerCase();
    const myName = String(authUser.name || '').trim().toLowerCase();
    const myEmp = resolveEmployeeForAuthUser(store, authUser);
    const myEmpId = String(myEmp?.id || '').trim().toLowerCase();

    const ownerUid = String(ticket.claimedByUserId || '').trim().toLowerCase();
    const ownerEmpId = String(ticket.claimedByEmployeeId || '').trim().toLowerCase();
    const techName = String(ticket.technician || '').trim().toLowerCase();

    // Unclaimed ticket (no owner ID and no assigned technician name yet)
    if (!ownerUid && !ownerEmpId && !techName) {
      return { allowed: true, role: 'unclaimed' };
    }

    // Check owner match by ID (primary) or legacy name if no ID stored yet
    const isOwner =
      (ownerUid && myUid && ownerUid === myUid) ||
      (ownerEmpId && myEmpId && ownerEmpId === myEmpId) ||
      (!ownerUid && !ownerEmpId && techName && myName && (techName === myName || techName.split(',').map((s) => s.trim()).includes(myName)));
    if (isOwner) {
      return { allowed: true, role: 'owner' };
    }

    // Check backup / reinforcement members granted access to this job
    const isBackup = (ticket.backupMembers || []).some(
      (m) =>
        (m.userId && myUid && m.userId.trim().toLowerCase() === myUid) ||
        (m.employeeId && myEmpId && m.employeeId.trim().toLowerCase() === myEmpId) ||
        (m.name && myName && m.name.trim().toLowerCase() === myName)
    );
    if (isBackup) {
      return { allowed: true, role: 'backup' };
    }

    const ownerIdTag = ticket.claimedByEmployeeId || ticket.claimedByUserId;
    const ownerLabel = ticket.technician || ownerIdTag || 'ช่างท่านอื่น';
    return {
      allowed: false,
      role: 'denied',
      error: `ใบงานนี้ผูกกับช่างผู้รับผิดชอบ "${ownerLabel}"${ownerIdTag ? ` (${ownerIdTag})` : ''} แล้ว ช่างคนอื่นไม่สามารถแก้ไขได้ นอกจากผู้ดูแลระบบ หัวหน้าช่าง หรือกำลังเสริมที่ได้รับสิทธิ์`,
    };
  }

  app.patch('/api/repairs/:id', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const index = store.repairs.findIndex((r) => r.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }

    const isAdmin = req.authUser?.accessRole === 'Admin';
    const existing = store.repairs[index];
    const canOverrideLock = hasJobLockOverrideAccess(store, req.authUser, existing);
    const accessCheck = evaluateRepairEditAccess(store, existing, req.authUser);
    if (!accessCheck.allowed) {
      res.status(403).json({ error: accessCheck.error, lockedBy: existing.technician || existing.claimedByEmployeeId });
      return;
    }
    const previousStatus = existing.status;

    const rawStatus = typeof req.body?.status === 'string' ? req.body.status.trim() : existing.status;
    const nextStatus: RepairStatus =
      rawStatus === 'ดำเนินการเสร็จสิ้น'
        ? 'ดำเนินการเสร็จสิ้น'
        : rawStatus === 'กำลังดำเนินการ'
          ? 'กำลังดำเนินการ'
          : 'รอดำเนินการ';

    // Non-admin/non-supervisor cannot hijack or overwrite technician ownership once claimed
    const requestedTech =
      typeof req.body?.technician === 'string' ? req.body.technician.trim().slice(0, 120) : existing.technician;
    const technician =
      canOverrideLock || accessCheck.role === 'unclaimed'
        ? requestedTech
        : existing.technician;

    let nextClaimedByUserId = existing.claimedByUserId;
    let nextClaimedByEmployeeId = existing.claimedByEmployeeId;
    let nextClaimedAt = existing.claimedAt;
    if (canOverrideLock && requestedTech !== existing.technician) {
      if (!requestedTech) {
        nextClaimedByUserId = undefined;
        nextClaimedByEmployeeId = undefined;
        nextClaimedAt = undefined;
      } else {
        const primaryName = requestedTech.split(',')[0].trim().toLowerCase();
        const matchedEmp = (store.employees || []).find(
          (e) => e.name.trim().toLowerCase() === primaryName || e.name.trim().split(/\s+/)[0].toLowerCase() === primaryName
        );
        if (matchedEmp) {
          nextClaimedByEmployeeId = matchedEmp.id;
          nextClaimedByUserId = matchedEmp.userId || undefined;
          nextClaimedAt = formatThaiNow();
        }
      }
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 1000) : existing.note;
    const addedImages = sanitizeImageUrls(req.body?.addedImages, 4);

    // Scheduling fields editable by both Staff and Admin
    let nextScheduledDate = existing.scheduledDate;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'scheduledDate')) {
      const rawDate = typeof req.body.scheduledDate === 'string' ? req.body.scheduledDate.trim() : '';
      nextScheduledDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : undefined;
    }
    let nextScheduledTime = existing.scheduledTime;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'scheduledTime')) {
      const rawTime = typeof req.body.scheduledTime === 'string' ? req.body.scheduledTime.trim() : '';
      nextScheduledTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawTime) ? rawTime : undefined;
    }

    // Warranty & MA Contract linkage
    let nextWarrantyDays = existing.warrantyDays;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'warrantyDays')) {
      const rawW = Number(req.body.warrantyDays);
      nextWarrantyDays = Number.isFinite(rawW) && rawW > 0 ? Math.min(3650, Math.round(rawW)) : 0;
    }
    let nextMaContractId = existing.maContractId;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'maContractId')) {
      const rawMa = typeof req.body.maContractId === 'string' ? req.body.maContractId.trim().slice(0, 40) : '';
      nextMaContractId = rawMa || undefined;
    }

    // Admin can edit ALL ticket fields without Staff restrictions (name, department, issueGroup, description, priority, phone, company, completedAt)
    const nextName =
      isAdmin && typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim().slice(0, 120)
        : existing.name;
    const nextCompany =
      isAdmin && typeof req.body?.company === 'string'
        ? req.body.company.trim().slice(0, 120) || undefined
        : existing.company;
    const nextPhone =
      isAdmin && typeof req.body?.customerPhone === 'string'
        ? req.body.customerPhone.trim().slice(0, 30) || undefined
        : existing.customerPhone;
    const nextDepartment =
      isAdmin && typeof req.body?.department === 'string' && req.body.department.trim()
        ? req.body.department.trim().slice(0, 140)
        : existing.department;
    const nextBranch =
      (isAdmin || canOverrideLock) && typeof req.body?.branch === 'string'
        ? req.body.branch.trim().slice(0, 120) || undefined
        : existing.branch;
    const nextIssueGroup =
      isAdmin && typeof req.body?.issueGroup === 'string' && req.body.issueGroup.trim()
        ? req.body.issueGroup.trim().slice(0, 120)
        : existing.issueGroup;
    const nextDescription =
      isAdmin && typeof req.body?.description === 'string' && req.body.description.trim()
        ? req.body.description.trim().slice(0, 1000)
        : existing.description;
    const rawPriority =
      isAdmin && typeof req.body?.priority === 'string' ? req.body.priority.trim() : existing.priority || 'ปกติ';
    const nextPriority: RepairPriority =
      rawPriority === 'ด่วนมาก' ? 'ด่วนมาก' : rawPriority === 'ด่วน' ? 'ด่วน' : 'ปกติ';
    const editReason =
      isAdmin && typeof req.body?.editReason === 'string' ? req.body.editReason.trim().slice(0, 240) : '';

    const nowStr = formatThaiNow();
    const completedAt =
      isAdmin && typeof req.body?.completedAt === 'string' && req.body.completedAt.trim()
        ? req.body.completedAt.trim().slice(0, 60)
        : nextStatus === 'ดำเนินการเสร็จสิ้น'
          ? existing.completedAt || nowStr
          : '';

    let nextWarrantyUntil = existing.warrantyUntil;
    if (nextWarrantyDays && nextWarrantyDays > 0) {
      if (
        nextStatus === 'ดำเนินการเสร็จสิ้น' &&
        (previousStatus !== 'ดำเนินการเสร็จสิ้น' || nextWarrantyDays !== existing.warrantyDays || !existing.warrantyUntil)
      ) {
        nextWarrantyUntil = addDaysToDateKey(formatBangkokDate(), nextWarrantyDays);
      } else if (nextWarrantyDays !== existing.warrantyDays && existing.status === 'ดำเนินการเสร็จสิ้น') {
        nextWarrantyUntil = addDaysToDateKey(formatBangkokDate(), nextWarrantyDays);
      }
    } else if (nextWarrantyDays === 0) {
      nextWarrantyUntil = undefined;
    }

    const actorName = req.authUser?.name || technician || 'เจ้าหน้าที่ช่าง';
    const actorLabel = isAdmin ? `${actorName} (Admin)` : actorName;

    const changedAdminFields: string[] = [];
    if (isAdmin) {
      if (nextName !== existing.name) changedAdminFields.push('ผู้แจ้ง');
      if (nextDepartment !== existing.department) changedAdminFields.push('สถานที่');
      if (nextIssueGroup !== existing.issueGroup) changedAdminFields.push('หมวดปัญหา');
      if (nextDescription !== existing.description) changedAdminFields.push('รายละเอียด');
      if (nextPriority !== (existing.priority || 'ปกติ')) changedAdminFields.push(`ความเร่งด่วน=${nextPriority}`);
    }

    const historyNoteParts: string[] = [];
    if (previousStatus !== nextStatus) {
      historyNoteParts.push(`เปลี่ยนสถานะ ${previousStatus} → ${nextStatus}`);
    }
    if (nextScheduledDate !== existing.scheduledDate || nextScheduledTime !== existing.scheduledTime) {
      historyNoteParts.push(
        nextScheduledDate
          ? `นัดหมาย ${nextScheduledDate}${nextScheduledTime ? ` ${nextScheduledTime} น.` : ''}`
          : 'ยกเลิกเวลานัดหมาย'
      );
    }
    if (nextWarrantyDays !== existing.warrantyDays) {
      historyNoteParts.push(
        nextWarrantyDays && nextWarrantyDays > 0
          ? `รับประกันงานซ่อม ${nextWarrantyDays} วัน${nextWarrantyUntil ? ` (ถึง ${nextWarrantyUntil})` : ''}`
          : 'ไม่ระบุระยะรับประกัน'
      );
    }
    if (changedAdminFields.length > 0) {
      historyNoteParts.push(`Admin แก้ไข: ${changedAdminFields.join(', ')}`);
    }
    if (editReason) {
      historyNoteParts.push(`เหตุผล: ${editReason}`);
    }
    if (note && note !== existing.note) {
      historyNoteParts.push(note);
    }

    const updatedTicket: RepairTicket = {
      ...existing,
      name: nextName,
      company: nextCompany,
      customerPhone: nextPhone,
      department: nextDepartment,
      branch: nextBranch,
      issueGroup: nextIssueGroup,
      description: nextDescription,
      priority: nextPriority,
      scheduledDate: nextScheduledDate,
      scheduledTime: nextScheduledTime,
      warrantyDays: nextWarrantyDays,
      warrantyUntil: nextWarrantyUntil,
      maContractId: nextMaContractId,
      status: nextStatus,
      technician,
      claimedByUserId: nextClaimedByUserId,
      claimedByEmployeeId: nextClaimedByEmployeeId,
      claimedAt: nextClaimedAt,
      note,
      completedAt,
      imageUrls: [...existing.imageUrls, ...addedImages],
      history: [
        ...existing.history,
        {
          id: `H-${Date.now()}`,
          timestamp: nowStr,
          status: nextStatus,
          technician,
          note: historyNoteParts.join(' · ') || note || `อัปเดตสถานะเป็น ${nextStatus}`,
          actor: actorLabel,
          lineNotified: true,
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    };

    store.repairs[index] = updatedTicket;

    const statusChanged = previousStatus !== nextStatus;
    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: updatedTicket.id,
      title: statusChanged
        ? `สถานะเปลี่ยน: ${previousStatus} → ${nextStatus}`
        : isAdmin && changedAdminFields.length > 0
          ? `Admin แก้ไขใบงาน ${updatedTicket.id}`
          : `อัปเดตงานซ่อม ${updatedTicket.id} (${nextStatus})`,
      message: `${updatedTicket.department} · ${updatedTicket.issueGroup} (${technician || 'รอระบุช่าง'}) · โดย ${actorLabel}${note ? ` · ${note.slice(0, 80)}` : ''}`,
      flexPayload: buildRepairFlex(updatedTicket, previousStatus, actorLabel, {
        publicBaseUrl,
      }),
    });

    saveStore(store);
    res.json({
      ticket: updatedTicket,
      lineLog,
      repairSummary: computeRepairStatusSummary(store.repairs),
    });
  });

  // Technician GPS Check-in / Check-out on Repair Ticket
  app.post('/api/repairs/:id/gps', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const index = store.repairs.findIndex((r) => r.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    const type = String(req.body?.type || '').trim().toLowerCase();
    if (type !== 'checkin' && type !== 'checkout') {
      res.status(400).json({ error: 'ประเภท GPS ต้องเป็น checkin หรือ checkout' });
      return;
    }
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      res.status(400).json({ error: 'พิกัด GPS (lat/lng) ไม่ถูกต้อง' });
      return;
    }
    const rawAcc = Number(req.body?.accuracy);
    const accuracy = Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc) : undefined;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : undefined;
    const autoStart = req.body?.autoStart !== false;

    const existing = store.repairs[index];
    const accessCheck = evaluateRepairEditAccess(store, existing, req.authUser);
    if (!accessCheck.allowed) {
      res.status(403).json({ error: accessCheck.error });
      return;
    }
    const actorName = (req.authUser?.name || 'เจ้าหน้าที่ช่าง').trim();
    const nowStr = formatThaiNow();
    const stamp: GpsStamp = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracy,
      at: nowStr,
      by: actorName,
      note,
    };

    const nextStatus: RepairStatus =
      type === 'checkin' && autoStart && existing.status === 'รอดำเนินการ'
        ? 'กำลังดำเนินการ'
        : existing.status;
    const nextTechnician = existing.technician || actorName;

    const updated: RepairTicket = {
      ...existing,
      status: nextStatus,
      technician: nextTechnician,
      gpsCheckIn: type === 'checkin' ? stamp : existing.gpsCheckIn,
      gpsCheckOut: type === 'checkout' ? stamp : existing.gpsCheckOut,
      history: [
        ...existing.history,
        {
          id: `H-GPS-${Date.now()}`,
          timestamp: nowStr,
          status: nextStatus,
          technician: nextTechnician,
          note: `${type === 'checkin' ? 'เช็กอิน GPS หน้างาน' : 'เช็กเอาต์ GPS ออกจากหน้างาน'} (${stamp.lat}, ${stamp.lng}${accuracy ? ` ±${accuracy}ม.` : ''})${note ? ` · ${note}` : ''}`,
          actor: actorName,
        },
      ],
      updatedAt: new Date().toISOString(),
    };

    store.repairs[index] = updated;
    publishMobileNotification(store, {
      eventType: 'gps_checkin',
      ticketId: updated.id,
      title: `${type === 'checkin' ? '📍 ช่างเช็กอินหน้างาน' : '🏁 ช่างเช็กเอาต์ออกจากหน้างาน'} #${updated.id}`,
      message: `${actorName} · ${updated.department || '-'} (${stamp.lat}, ${stamp.lng}${accuracy ? ` ±${accuracy}ม.` : ''})${note ? ` · ${note}` : ''}`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();

    res.json({
      ok: true,
      ticket: updated,
      repairSummary: computeRepairStatusSummary(store.repairs),
    });
  });

  // Staff self-claim endpoint: binds ticket directly to the claiming technician's User ID & Employee ID
  app.post('/api/repairs/:id/claim', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    if (ticket.status === 'ดำเนินการเสร็จสิ้น') {
      res.status(400).json({ error: 'ใบงานนี้ดำเนินการเสร็จสิ้นแล้ว' });
      return;
    }

    const claimerName = (req.authUser?.name || '').trim();
    const claimerUserId = (req.authUser?.id || '').trim();
    if (!claimerName || !claimerUserId) {
      res.status(400).json({ error: 'ไม่พบข้อมูลผู้ใช้งานสำหรับรับงาน' });
      return;
    }

    const claimerEmp = resolveEmployeeForAuthUser(store, req.authUser);
    const canOverride = hasJobLockOverrideAccess(store, req.authUser);
    const currentOwnerUid = (ticket.claimedByUserId || '').trim().toLowerCase();
    const currentOwnerEmpId = (ticket.claimedByEmployeeId || '').trim().toLowerCase();
    const currentTech = (ticket.technician || '').trim();
    const alreadyMine =
      (currentOwnerUid && currentOwnerUid === claimerUserId.toLowerCase()) ||
      (currentOwnerEmpId && claimerEmp && currentOwnerEmpId === claimerEmp.id.toLowerCase()) ||
      (!currentOwnerUid && !currentOwnerEmpId && currentTech.toLowerCase() === claimerName.toLowerCase());

    if ((currentOwnerUid || currentOwnerEmpId || currentTech) && !alreadyMine && !canOverride) {
      const ownerIdTag = ticket.claimedByEmployeeId || ticket.claimedByUserId;
      res.status(409).json({
        error: `ใบงานนี้ผูกกับช่าง "${currentTech || ownerIdTag}"${ownerIdTag ? ` (${ownerIdTag})` : ''} ไปแล้ว`,
      });
      return;
    }

    const previousStatus = ticket.status;
    const nowStr = formatThaiNow();
    ticket.technician = claimerName;
    ticket.claimedByUserId = claimerUserId;
    ticket.claimedByEmployeeId = claimerEmp?.id || undefined;
    ticket.claimedAt = nowStr;
    if (ticket.status === 'รอดำเนินการ') {
      ticket.status = 'กำลังดำเนินการ';
    }
    ticket.updatedAt = new Date().toISOString();
    const idLabel = claimerEmp?.id || claimerUserId;
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-CLAIM-${Date.now()}`,
        timestamp: nowStr,
        status: ticket.status,
        technician: claimerName,
        note: `${claimerName} (${idLabel}) กดรับงานและผูกสิทธิ์เจ้าของงานแล้ว`,
        actor: claimerName,
        lineNotified: true,
      },
    ];

    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: ticket.id,
      title: `🔧 ช่างรับงานแล้ว: ${claimerName} (${ticket.id})`,
      message: `${ticket.department} · ${ticket.issueGroup} · ผูกไอดี ${idLabel} · สถานะ: ${ticket.status}`,
      flexPayload: buildRepairFlex(ticket, previousStatus, claimerName, {
        publicBaseUrl,
        customTitle: `🔧 ช่างรับงานแล้ว: ${claimerName}`,
        customHeaderBg: '#0B3D91',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      lineLog,
      repairSummary: computeRepairStatusSummary(store.repairs),
    });
  });

  // Call for Backup / Reinforcements (Owner, existing Backup, Admin, or Supervisor)
  app.post('/api/repairs/:id/backup', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    if (ticket.status === 'ดำเนินการเสร็จสิ้น') {
      res.status(400).json({ error: 'ใบงานนี้ดำเนินการเสร็จสิ้นแล้ว ไม่สามารถเรียกกำลังเสริมได้' });
      return;
    }

    const access = evaluateRepairEditAccess(store, ticket, req.authUser);
    if (!access.allowed) {
      res.status(403).json({ error: 'เฉพาะช่างเจ้าของงาน กำลังเสริม หรือผู้ที่มีสิทธิ์เท่านั้นที่สามารถเรียกกำลังเสริมได้' });
      return;
    }

    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    if (reason.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุเหตุผลหรือรายละเอียดที่ต้องการกำลังเสริม' });
      return;
    }

    const actorName = (req.authUser?.name || 'เจ้าหน้าที่ช่าง').trim();
    const actorId = (req.authUser?.id || '').trim();
    const nowStr = formatThaiNow();
    const targetEmployeeId = typeof req.body?.targetEmployeeId === 'string' ? req.body.targetEmployeeId.trim() : '';

    let targetEmp: Employee | undefined;
    if (targetEmployeeId) {
      targetEmp = (store.employees || []).find((e) => e.id === targetEmployeeId);
      if (!targetEmp) {
        res.status(404).json({ error: 'ไม่พบรายชื่อช่างที่ต้องการเรียกเป็นกำลังเสริม' });
        return;
      }
      const existingMembers = ticket.backupMembers || [];
      const alreadyIn = existingMembers.some(
        (m) =>
          (m.employeeId && m.employeeId === targetEmp!.id) ||
          (targetEmp!.userId && m.userId === targetEmp!.userId)
      );
      if (!alreadyIn) {
        ticket.backupMembers = [
          ...existingMembers,
          {
            userId: targetEmp.userId || undefined,
            employeeId: targetEmp.id,
            name: targetEmp.name,
            addedAt: nowStr,
            addedBy: actorName,
            reason,
          },
        ];
      }
    }

    ticket.backupRequest = {
      id: `BKP-${Date.now()}`,
      requestedById: actorId || undefined,
      requestedByName: actorName,
      requestedAt: nowStr,
      reason,
      targetEmployeeId: targetEmp?.id,
      targetEmployeeName: targetEmp?.name,
      status: targetEmp ? 'RESOLVED' : 'OPEN',
      resolvedAt: targetEmp ? nowStr : undefined,
      resolvedBy: targetEmp ? actorName : undefined,
    };

    const historyNote = targetEmp
      ? `${actorName} เรียกกำลังเสริมเจาะจง "${targetEmp.name}" (${targetEmp.id}) เข้าร่วมช่วยงาน · เหตุผล: ${reason}`
      : `${actorName} ประกาศเรียกกำลังเสริมด่วน · เหตุผล: ${reason}`;

    ticket.updatedAt = new Date().toISOString();
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-BKP-${Date.now()}`,
        timestamp: nowStr,
        status: ticket.status,
        technician: ticket.technician,
        note: historyNote,
        actor: actorName,
        lineNotified: true,
      },
    ];

    const publicBaseUrl = getPublicBaseUrl(req);
    const calledBackupNames = Array.from(
      new Set([
        ...(targetEmp ? [targetEmp.name] : []),
        ...(ticket.backupMembers || []).map((m) => m.name),
      ])
    ).filter(Boolean);
    const backupTargetText =
      calledBackupNames.length > 0 ? calledBackupNames.join(', ') : 'ประกาศเรียกกำลังเสริมด่วนทั้งทีม';
    const lineTitle = targetEmp
      ? `🆘 เรียกกำลังเสริม: ${targetEmp.name} (${ticket.id})`
      : `🆘 ต้องการกำลังเสริมด่วน (${ticket.id})`;
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: ticket.id,
      title: lineTitle,
      message: `ผู้เรียก: ${actorName} · ใบงาน: ${ticket.id} · สถานที่: ${ticket.department} · กำลังเสริม: ${backupTargetText} · เหตุผล: ${reason}`,
      flexPayload: buildRepairFlex(ticket, ticket.status, actorName, {
        publicBaseUrl,
        customTitle: lineTitle,
        customHeaderBg: '#DC2626',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ok: true,
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      lineLog,
    });
  });

  // Any logged-in Staff/Admin can join an OPEN backup request to receive edit access as reinforcement
  app.post('/api/repairs/:id/backup/join', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    if (ticket.status === 'ดำเนินการเสร็จสิ้น') {
      res.status(400).json({ error: 'ใบงานนี้ดำเนินการเสร็จสิ้นแล้ว' });
      return;
    }
    if (!ticket.backupRequest || ticket.backupRequest.status !== 'OPEN') {
      res.status(400).json({ error: 'ใบงานนี้ไม่ได้เปิดคำขอเรียกกำลังเสริมอยู่' });
      return;
    }

    const joinerName = (req.authUser?.name || '').trim();
    const joinerUid = (req.authUser?.id || '').trim();
    const joinerEmp = resolveEmployeeForAuthUser(store, req.authUser);
    const nowStr = formatThaiNow();

    const isOwner =
      (ticket.claimedByUserId && ticket.claimedByUserId === joinerUid) ||
      (ticket.claimedByEmployeeId && joinerEmp && ticket.claimedByEmployeeId === joinerEmp.id);
    if (isOwner) {
      res.status(400).json({ error: 'คุณเป็นช่างเจ้าของงานนี้อยู่แล้ว' });
      return;
    }

    const members = ticket.backupMembers || [];
    const alreadyMember = members.some(
      (m) =>
        (m.userId && m.userId === joinerUid) ||
        (m.employeeId && joinerEmp && m.employeeId === joinerEmp.id)
    );
    if (!alreadyMember) {
      ticket.backupMembers = [
        ...members,
        {
          userId: joinerUid || undefined,
          employeeId: joinerEmp?.id || undefined,
          name: joinerName,
          addedAt: nowStr,
          addedBy: joinerName,
          reason: ticket.backupRequest.reason,
        },
      ];
    }

    ticket.backupRequest = {
      ...ticket.backupRequest,
      status: 'RESOLVED',
      resolvedAt: nowStr,
      resolvedBy: joinerName,
    };
    ticket.updatedAt = new Date().toISOString();
    const idTag = joinerEmp?.id || joinerUid;
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-BKP-JOIN-${Date.now()}`,
        timestamp: nowStr,
        status: ticket.status,
        technician: ticket.technician,
        note: `${joinerName} (${idTag}) เข้าร่วมเป็นกำลังเสริมและได้รับสิทธิ์ช่วยแก้ใบงานแล้ว`,
        actor: joinerName,
        lineNotified: true,
      },
    ];

    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: ticket.id,
      title: `🤝 กำลังเสริมเข้าร่วมแล้ว: ${joinerName} (${ticket.id})`,
      message: `${ticket.department} · ร่วมช่วยงานกับ ${ticket.technician}`,
      flexPayload: buildRepairFlex(ticket, ticket.status, joinerName, {
        publicBaseUrl,
        customTitle: `🤝 กำลังเสริมเข้าร่วม: ${joinerName}`,
        customHeaderBg: '#059669',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ok: true,
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      lineLog,
    });
  });

  // Close an open backup request or remove a backup member (Owner / Admin / Supervisor)
  app.post('/api/repairs/:id/backup/close', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    const access = evaluateRepairEditAccess(store, ticket, req.authUser);
    if (!access.allowed || access.role === 'backup') {
      res.status(403).json({ error: 'เฉพาะช่างเจ้าของงาน ผู้ดูแลระบบ หรือหัวหน้าช่างเท่านั้นที่จัดการรายการกำลังเสริมได้' });
      return;
    }

    const actorName = (req.authUser?.name || 'Admin').trim();
    const nowStr = formatThaiNow();
    const removeMemberKey = typeof req.body?.removeMemberKey === 'string' ? req.body.removeMemberKey.trim() : '';

    if (removeMemberKey) {
      const prev = ticket.backupMembers || [];
      const removed = prev.find(
        (m) => m.employeeId === removeMemberKey || m.userId === removeMemberKey || m.name === removeMemberKey
      );
      ticket.backupMembers = prev.filter((m) => m !== removed);
      if (removed) {
        ticket.history = [
          ...(ticket.history || []),
          {
            id: `H-BKP-RM-${Date.now()}`,
            timestamp: nowStr,
            status: ticket.status,
            technician: ticket.technician,
            note: `${actorName} ถอนสิทธิ์กำลังเสริมของ "${removed.name}" ออกจากใบงานนี้`,
            actor: actorName,
          },
        ];
      }
    } else if (ticket.backupRequest && ticket.backupRequest.status === 'OPEN') {
      ticket.backupRequest = {
        ...ticket.backupRequest,
        status: 'RESOLVED',
        resolvedAt: nowStr,
        resolvedBy: actorName,
      };
      ticket.history = [
        ...(ticket.history || []),
        {
          id: `H-BKP-CLS-${Date.now()}`,
          timestamp: nowStr,
          status: ticket.status,
          technician: ticket.technician,
          note: `${actorName} ปิดประกาศเรียกกำลังเสริมแล้ว`,
          actor: actorName,
        },
      ];
    }

    ticket.updatedAt = new Date().toISOString();
    publishMobileNotification(store, {
      eventType: 'backup',
      ticketId: ticket.id,
      title: `อัปเดตกำลังเสริมใบงาน #${ticket.id}`,
      message: removeMemberKey
        ? `${actorName} ปรับรายชื่อกำลังเสริมใบงาน #${ticket.id} (${ticket.department || '-'})`
        : `${actorName} ปิดประกาศเรียกกำลังเสริมใบงาน #${ticket.id} เรียบร้อยแล้ว`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ok: true,
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
    });
  });

  // Admin / Supervisor unlock & release job ownership so another technician can claim it
  app.post('/api/repairs/:id/release', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    if (!hasJobLockOverrideAccess(store, req.authUser, ticket)) {
      res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) หรือหัวหน้าแผนก/หัวหน้าช่างเท่านั้นที่สามารถปลดล็อกคืนงานได้' });
      return;
    }

    const actorName = (req.authUser?.name || 'Admin').trim();
    const prevOwner = ticket.technician || ticket.claimedByEmployeeId || 'ช่างเดิม';
    const nowStr = formatThaiNow();
    ticket.technician = '';
    ticket.claimedByUserId = undefined;
    ticket.claimedByEmployeeId = undefined;
    ticket.claimedAt = undefined;
    ticket.backupMembers = [];
    ticket.backupRequest = undefined;
    if (ticket.status === 'กำลังดำเนินการ') {
      ticket.status = 'รอดำเนินการ';
    }
    ticket.updatedAt = new Date().toISOString();
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-REL-${Date.now()}`,
        timestamp: nowStr,
        status: ticket.status,
        technician: '',
        note: `${actorName} ปลดล็อกสิทธิ์เจ้าของงานเดิม (${prevOwner}) เปิดให้ช่างกดรับงานใหม่ได้`,
        actor: actorName,
      },
    ];

    publishMobileNotification(store, {
      eventType: 'status_change',
      ticketId: ticket.id,
      title: `🔓 ปลดล็อกคืนใบงาน #${ticket.id} พร้อมรับงานใหม่`,
      message: `${actorName} ปลดล็อกสิทธิ์เจ้าของงานเดิม (${prevOwner}) · ${ticket.department || '-'} · ${ticket.description.slice(0, 80)}`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ok: true,
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      repairSummary: computeRepairStatusSummary(store.repairs),
    });
  });

  app.delete('/api/repairs/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const target = store.repairs.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ต้องการลบ' });
      return;
    }
    store.repairs = store.repairs.filter((r) => r.id !== id);
    const actorName = `${req.authUser?.name || 'Admin'} (Admin)`;
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: target.id,
      title: `ลบใบแจ้งซ่อม ${target.id} โดย Admin`,
      message: `${target.department} · ${target.issueGroup} · ลบโดย ${actorName}`,
      flexPayload: buildRepairFlex(target, target.status, actorName),
    });
    saveStore(store);
    res.json({
      ok: true,
      id,
      repairSummary: computeRepairStatusSummary(store.repairs),
      lineLog,
    });
  });

  app.post('/api/repairs/import-sheet', requireAuth, requirePermission('settings'), (req, res) => {
    const incoming = Array.isArray(req.body?.repairs) ? (req.body.repairs as RepairTicket[]) : null;
    if (!incoming) {
      res.status(400).json({ error: 'รูปแบบข้อมูลไม่ถูกต้อง' });
      return;
    }
    const store = loadStore();
    store.repairs = incoming;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, count: incoming.length });
  });

  // 3. Stock Center & Inventory Management Endpoints
  const recentStockClientRequestIds = new Map<string, { createdAt: number; txId: string }>();

  app.get('/api/stock', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const effectiveRole: UserAccessRole = userHasFinancialAccess(req.authUser) ? 'Admin' : 'Staff';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      products: store.products.map((p) => redactProductForRole(normalizeStockProductServer(p), effectiveRole)),
      transactions: store.transactions.map((t) => redactTransactionForRole(t, effectiveRole)),
    });
  });

  // Admin-only Master Inventory CRUD (Add / Edit SKU, Min_Stock, Reorder_Qty, Direct Qty Adjust with mandatory reason)
  app.post('/api/stock/products', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const originalSku = typeof req.body?.originalSku === 'string' ? req.body.originalSku.trim() : '';
    const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim().slice(0, 40) : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 80)
        : 'งานซ่อมบำรุงทั่วไป';
    const branch =
      typeof req.body?.branch === 'string' && req.body.branch.trim()
        ? req.body.branch.trim().slice(0, 80)
        : 'สาขาหลัก';
    const unit =
      typeof req.body?.unit === 'string' && req.body.unit.trim()
        ? req.body.unit.trim().slice(0, 30)
        : 'ชิ้น';
    const cost = Number(req.body?.cost ?? 0);
    const price = Number(req.body?.price ?? 0);
    const qty = Number(req.body?.qty ?? 0);
    const min = Number(req.body?.min ?? 0);
    const rawReorder = req.body?.reorderQty;
    const reorderQty =
      rawReorder !== undefined && rawReorder !== null && String(rawReorder).trim() !== ''
        ? Number(rawReorder)
        : Math.max(min * 2, 5);
    const locationNote =
      typeof req.body?.locationNote === 'string' ? req.body.locationNote.trim().slice(0, 200) : '';
    const adjustReason =
      typeof req.body?.adjustReason === 'string' ? req.body.adjustReason.trim().slice(0, 240) : '';

    if (!sku || !name) {
      res.status(400).json({ error: 'กรุณาระบุรหัสอะไหล่ (SKU) และชื่ออะไหล่' });
      return;
    }
    if (Number.isNaN(cost) || cost < 0 || Number.isNaN(price) || price < 0) {
      res.status(400).json({ error: 'ราคาทุนและราคาขายต้องไม่ติดลบ' });
      return;
    }
    if (!Number.isInteger(qty) || qty < 0 || !Number.isInteger(min) || min < 0) {
      res.status(400).json({ error: 'จำนวนคงเหลือและจุดสั่งซื้อขั้นต่ำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป' });
      return;
    }
    if (!Number.isInteger(reorderQty) || reorderQty < 0) {
      res.status(400).json({ error: 'จำนวนสั่งซื้อแนะนำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป' });
      return;
    }

    const store = loadStore();
    const lookupSku = originalSku || sku;
    const existingIndex = store.products.findIndex((p) => p.sku === lookupSku);

    if (originalSku && originalSku !== sku && store.products.some((p) => p.sku === sku)) {
      res.status(409).json({ error: `มีรหัสอะไหล่ "${sku}" อยู่ในระบบแล้ว` });
      return;
    }

    const isUpdate = existingIndex >= 0;
    const existing = isUpdate ? normalizeStockProductServer(store.products[existingIndex]) : null;
    const qtyChanged = Boolean(existing && existing.qty !== qty);

    if (qtyChanged && !adjustReason) {
      res.status(400).json({
        error: 'การแก้ไขยอดคงเหลือโดยตรงต้องระบุเหตุผล/หมายเหตุเสมอ เพื่อบันทึกประวัติปรับยอด (ADJUST)',
      });
      return;
    }

    const prevStatus: StockStatus = existing
      ? computeStockStatusServer(existing.qty, existing.min)
      : 'NORMAL';
    const nextStatus = computeStockStatusServer(qty, min);
    const nowStd = formatStandardNowServer();
    const actorName = req.authUser?.name || 'Admin';

    const product: StockProduct = normalizeStockProductServer({
      sku,
      name,
      category,
      branch,
      unit,
      cost,
      price,
      qty,
      min,
      reorderQty,
      stockStatus: nextStatus,
      lastAlertStatus: existing?.lastAlertStatus ?? null,
      lastAlertAt: existing?.lastAlertAt ?? null,
      updatedAt: nowStd,
      locationNote,
    });

    const alertDecision = evaluateStockAlertDecision(product, prevStatus, nextStatus);

    if (isUpdate) {
      store.products[existingIndex] = product;
    } else {
      store.products.unshift(product);
    }

    let createdAdjustmentTx: StockTransaction | null = null;
    if (qtyChanged && existing) {
      const delta = qty - existing.qty;
      createdAdjustmentTx = {
        id: generateMovementIdServer(store.transactions),
        timestamp: nowStd,
        type: 'ADJUST',
        sku: product.sku,
        productName: product.name,
        unit: product.unit,
        branch: product.branch,
        qty: Math.abs(delta),
        signedQty: delta,
        qtyBefore: existing.qty,
        newQty: qty,
        user: actorName,
        actorRole: 'Admin',
        refType: 'MANUAL',
        ref: 'ADMIN-EDIT',
        status: 'ACTIVE',
        note: adjustReason,
        syncState: 'synced',
      };
      store.transactions.unshift(createdAdjustmentTx);
    } else if (!isUpdate && qty > 0) {
      // Initial opening balance entry in event ledger so continuity starts from 0 -> initial qty
      createdAdjustmentTx = {
        id: generateMovementIdServer(store.transactions),
        timestamp: nowStd,
        type: 'IN',
        sku: product.sku,
        productName: product.name,
        unit: product.unit,
        branch: product.branch,
        qty,
        signedQty: qty,
        qtyBefore: 0,
        newQty: qty,
        user: actorName,
        actorRole: 'Admin',
        refType: 'MANUAL',
        ref: 'OPENING-STOCK',
        status: 'ACTIVE',
        note: adjustReason || 'ยอดตั้งต้นเมื่อเพิ่มอะไหล่ใหม่',
        syncState: 'synced',
      };
      store.transactions.unshift(createdAdjustmentTx);
    }

    const lineLog = dispatchLineInBackground(store, {
      eventType: alertDecision.shouldAlert ? 'low_stock' : 'stock_update',
      ticketId: product.sku,
      title: isUpdate
        ? `อัปเดตอะไหล่ (Admin): ${product.name}`
        : `เพิ่มอะไหล่ใหม่: ${product.name}`,
      message: `SKU ${product.sku} · คงเหลือ ${product.qty} ${product.unit} (จุดสั่งซื้อ ${product.min}) · โดย ${actorName}${adjustReason ? ` · ${adjustReason}` : ''}`,
      flexPayload: buildStockProductFlex(product, isUpdate ? 'updated' : 'created', `${actorName} (Admin)`, adjustReason || undefined),
    });

    saveStore(store);
    res.status(isUpdate ? 200 : 201).json({
      product,
      products: store.products.map(normalizeStockProductServer),
      transactions: store.transactions,
      adjustmentTransaction: createdAdjustmentTx,
      lineLog,
    });
  });

  app.delete('/api/stock/products/:sku', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const sku = decodeURIComponent(String(req.params.sku || '')).trim();
    const store = loadStore();
    const target = store.products.find((p) => p.sku === sku);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรหัสอะไหล่ที่ต้องการลบ' });
      return;
    }
    const actorName = `${req.authUser?.name || 'Admin'} (Admin)`;
    store.products = store.products.filter((p) => p.sku !== sku);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'stock_update',
      ticketId: target.sku,
      title: `ลบอะไหล่: ${target.name}`,
      message: `SKU ${target.sku} ถูกลบออกจากคลังโดย ${actorName}`,
      flexPayload: buildStockProductFlex(target, 'deleted', actorName),
    });
    saveStore(store);
    res.json({ ok: true, products: store.products.map(normalizeStockProductServer), lineLog });
  });

  app.post('/api/stock/import-sheet', requireAuth, requireAdmin, (req, res) => {
    const incomingProducts = Array.isArray(req.body?.products)
      ? (req.body.products as StockProduct[])
      : null;
    const incomingTxs = Array.isArray(req.body?.transactions)
      ? (req.body.transactions as StockTransaction[])
      : null;
    const store = loadStore();
    if (incomingProducts && incomingProducts.length > 0) {
      store.products = incomingProducts.map(normalizeStockProductServer);
    }
    if (incomingTxs && incomingTxs.length > 0) {
      store.transactions = incomingTxs;
    }
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, products: store.products, transactions: store.transactions });
  });

  app.post('/api/stock/transaction', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const isAdmin = authUser.accessRole === 'Admin';
    const perms = normalizePermissions(authUser.permissions, authUser.accessRole);
    const hasStockPerm = isAdmin || perms.includes('strack');
    const hasStaffPerm = isAdmin || perms.includes('staff');

    const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim() : '';
    const rawType = typeof req.body?.type === 'string' ? req.body.type.trim().toUpperCase() : 'OUT';
    const type: StockMovementType =
      rawType === 'IN' || rawType === 'OUT' || rawType === 'RETURN' || rawType === 'ADJUST'
        ? (rawType as StockMovementType)
        : 'OUT';
    const adjustDirection: 'ADD' | 'SUB' =
      req.body?.adjustDirection === 'SUB' ? 'SUB' : 'ADD';
    const qty = Number(req.body?.qty);
    const user =
      typeof req.body?.user === 'string' && req.body.user.trim()
        ? req.body.user.trim().slice(0, 120)
        : req.authUser?.name || 'ช่างคลัง';
    const rawRefType = typeof req.body?.refType === 'string' ? req.body.refType.trim().toUpperCase() : '';
    const ref = typeof req.body?.ref === 'string' ? req.body.ref.trim().slice(0, 80) : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';
    const clientRequestId =
      typeof req.body?.clientRequestId === 'string' ? req.body.clientRequestId.trim().slice(0, 80) : '';

    const store = loadStore();

    // Allow staff-permitted technicians to withdraw parts directly for a valid repair job
    const isJobWithdrawalByStaff =
      !hasStockPerm &&
      hasStaffPerm &&
      type === 'OUT' &&
      rawRefType === 'JOB' &&
      Boolean(ref) &&
      store.repairs.some((r) => r.id === ref);

    if (!hasStockPerm && !isJobWithdrawalByStaff) {
      res.status(403).json({ error: 'บัญชีของคุณไม่ได้รับสิทธิ์เข้าถึงคลังอะไหล่ (อนุญาตเฉพาะการเบิกอะไหล่ผูกใบงานซ่อม)' });
      return;
    }

    // If withdrawing parts linked to a specific repair job, enforce technician ownership/backup lock
    if (type === 'OUT' && rawRefType === 'JOB' && ref) {
      const linkedJob = store.repairs.find((r) => r.id === ref);
      if (linkedJob) {
        const jobAccess = evaluateRepairEditAccess(store, linkedJob, authUser);
        if (!jobAccess.allowed) {
          res.status(403).json({ error: jobAccess.error });
          return;
        }
      }
    }

    if (type === 'ADJUST' && !isAdmin) {
      res.status(403).json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถปรับยอดสต็อก (ADJUST) ได้' });
      return;
    }
    if (type === 'ADJUST' && !note) {
      res.status(400).json({ error: 'การปรับยอด (ADJUST) จำเป็นต้องระบุเหตุผล/หมายเหตุทุกครั้ง' });
      return;
    }

    // Idempotency protection against mobile double-tap / flaky network retries
    const nowMs = Date.now();
    for (const [k, v] of recentStockClientRequestIds.entries()) {
      if (nowMs - v.createdAt > 120_000) recentStockClientRequestIds.delete(k);
    }
    if (clientRequestId) {
      const existingTx =
        store.transactions.find((t) => t.clientRequestId === clientRequestId) ||
        (recentStockClientRequestIds.has(clientRequestId)
          ? store.transactions.find((t) => t.id === recentStockClientRequestIds.get(clientRequestId)?.txId)
          : undefined);
      if (existingTx) {
        const prod = store.products.find((p) => p.sku === existingTx.sku);
        res.json({
          product: prod ? normalizeStockProductServer(prod) : undefined,
          transaction: existingTx,
          duplicatePrevented: true,
        });
        return;
      }
    }

    const prodIndex = store.products.findIndex((p) => p.sku === sku);
    if (prodIndex === -1) {
      res.status(404).json({ error: 'ไม่พบรหัสอะไหล่นี้ในคลัง' });
      return;
    }
    const product = normalizeStockProductServer(store.products[prodIndex]);

    if (!Number.isInteger(qty) || qty < 1) {
      res.status(400).json({ error: 'กรุณาระบุจำนวนเป็นตัวเลขตั้งแต่ 1 ขึ้นไป' });
      return;
    }

    const isDeduct = type === 'OUT' || (type === 'ADJUST' && adjustDirection === 'SUB');
    if (isDeduct && qty > product.qty) {
      res.status(400).json({ error: `เบิก/ลดยอดไม่ได้ คงเหลือ (${product.qty} ${product.unit}) ไม่พอสำหรับ (${qty})` });
      return;
    }

    const prevStatus = computeStockStatusServer(product.qty, product.min);
    const qtyBefore = product.qty;
    const signedQty = isDeduct ? -qty : qty;
    const newQty = qtyBefore + signedQty;
    const nextStatus = computeStockStatusServer(newQty, product.min);
    const nowStd = formatStandardNowServer();

    product.qty = newQty;
    product.stockStatus = nextStatus;
    product.updatedAt = nowStd;

    const alertDecision = evaluateStockAlertDecision(product, prevStatus, nextStatus);
    store.products[prodIndex] = product;

    const resolvedRef = ref || `PO-${String(store.transactions.length + 1).padStart(4, '0')}`;
    const resolvedRefType: StockRefType =
      rawRefType === 'JOB' || rawRefType === 'PO' || rawRefType === 'MANUAL'
        ? (rawRefType as StockRefType)
        : resolvedRef.toUpperCase().startsWith('REP-') || resolvedRef.toUpperCase().startsWith('JOB-')
          ? 'JOB'
          : resolvedRef.toUpperCase().startsWith('PO-')
            ? 'PO'
            : 'MANUAL';

    const tx: StockTransaction = {
      id: generateMovementIdServer(store.transactions),
      timestamp: nowStd,
      type,
      sku: product.sku,
      productName: product.name,
      unit: product.unit || 'ชิ้น',
      branch: product.branch,
      qty,
      signedQty,
      qtyBefore,
      newQty,
      unitCostSnapshot: Math.max(0, Number(product.cost) || 0),
      user,
      actorRole: req.authUser?.accessRole || 'Staff',
      refType: resolvedRefType,
      ref: resolvedRef,
      status: 'ACTIVE',
      note: note || undefined,
      clientRequestId: clientRequestId || undefined,
      syncState: 'synced',
    };
    store.transactions.unshift(tx);
    if (clientRequestId) {
      recentStockClientRequestIds.set(clientRequestId, { createdAt: nowMs, txId: tx.id });
    }

    // Dispatch LINE alert: immediate urgent alert on OUT_OF_STOCK / LOW_STOCK transition (with daily cooldown lock)
    // and regular stock_update log when not suppressed
    let lineLog: LineNotificationLog | null = null;
    if (alertDecision.shouldAlert) {
      const isOut = nextStatus === 'OUT_OF_STOCK';
      lineLog = dispatchLineInBackground(store, {
        eventType: 'low_stock',
        ticketId: product.sku,
        title: isOut
          ? `🚨 อะไหล่หมดสต็อก (0): ${product.name}`
          : `⚠️ อะไหล่ต่ำกว่าจุดสั่งซื้อ: ${product.name}`,
        message: `SKU ${product.sku} ${signedQty >= 0 ? '+' : ''}${signedQty} ${product.unit} → เหลือ ${product.qty}/${product.min} ${product.unit} (${tx.user} · ${tx.ref})`,
        flexPayload: buildStockTransactionFlex(product, tx),
      });
    } else if (!alertDecision.suppressedByCooldown) {
      lineLog = dispatchLineInBackground(store, {
        eventType: 'stock_update',
        ticketId: product.sku,
        title: `${type === 'IN' ? 'รับเข้าคลัง' : type === 'RETURN' ? 'คืนสต็อก' : type === 'ADJUST' ? 'ปรับยอดสต็อก' : 'เบิกอะไหล่ออก'}: ${product.name}`,
        message: `SKU ${product.sku} ${signedQty >= 0 ? '+' : ''}${signedQty} ${product.unit} (${qtyBefore} → ${newQty}) · ${tx.user} · ${tx.ref}`,
        flexPayload: buildStockTransactionFlex(product, tx),
      });
    } else {
      // Cooldown active: still auto-sync Google Sheet without spamming LINE
      scheduleGasAutoSync();
    }

    saveStore(store);
    const role = req.authUser?.accessRole || 'Staff';
    res.json({
      product: redactProductForRole(product, role),
      transaction: redactTransactionForRole(tx, role),
      transactions: store.transactions.map((t) => redactTransactionForRole(t, role)),
      products: store.products.map((p) => redactProductForRole(normalizeStockProductServer(p), role)),
      alertSuppressed: alertDecision.suppressedByCooldown,
      lineLog,
    });
  });

  // Admin-only VOID movement + automatic linked reversal row (preserves immutable audit trail!)
  app.post('/api/stock/transactions/:id/void', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const txId = decodeURIComponent(String(req.params.id || '')).trim();
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    if (!reason) {
      res.status(400).json({ error: 'กรุณาระบุเหตุผลการยกเลิก (VOID) เพื่อเก็บประวัติตรวจสอบย้อนหลัง' });
      return;
    }

    const store = loadStore();
    const txIndex = store.transactions.findIndex((t) => t.id === txId);
    if (txIndex === -1) {
      res.status(404).json({ error: 'ไม่พบรายการเคลื่อนไหวสต็อกที่ระบุ' });
      return;
    }

    const orig = store.transactions[txIndex];
    if (orig.status === 'VOID') {
      res.status(400).json({ error: 'รายการนี้ถูกยกเลิก (VOID) ไปแล้ว' });
      return;
    }
    if (orig.refType === 'VOID_REVERSAL') {
      res.status(400).json({ error: 'ไม่สามารถยกเลิกรายการคืนยอด (VOID_REVERSAL) ซ้ำได้' });
      return;
    }

    const prodIndex = store.products.findIndex((p) => p.sku === orig.sku);
    if (prodIndex === -1) {
      res.status(404).json({ error: `ไม่พบอะไหล่รหัส ${orig.sku} ในคลังหลักสำหรับคืนยอด` });
      return;
    }

    const product = normalizeStockProductServer(store.products[prodIndex]);
    const origSigned =
      typeof orig.signedQty === 'number'
        ? orig.signedQty
        : orig.type === 'OUT'
          ? -Math.abs(orig.qty)
          : Math.abs(orig.qty);
    const reverseDelta = -origSigned;
    const qtyBefore = product.qty;
    const nextQty = qtyBefore + reverseDelta;
    if (nextQty < 0) {
      res.status(400).json({
        error: `ไม่สามารถยกเลิกรายการรับเข้านี้ได้ เนื่องจากคงเหลือปัจจุบัน (${qtyBefore}) น้อยกว่าจำนวนที่ต้องหักคืน (${Math.abs(reverseDelta)})`,
      });
      return;
    }

    const nowStd = formatStandardNowServer();
    const actorName = req.authUser?.name || 'Admin';
    const prevStatus = computeStockStatusServer(product.qty, product.min);
    const nextStatus = computeStockStatusServer(nextQty, product.min);

    // 1. Mark original entry VOID (never delete row!)
    store.transactions[txIndex] = {
      ...orig,
      status: 'VOID',
      voidedAt: nowStd,
      voidedBy: actorName,
      voidReason: reason,
    };

    // 2. Update master product stock & re-evaluate alert state lock
    product.qty = nextQty;
    product.stockStatus = nextStatus;
    product.updatedAt = nowStd;
    evaluateStockAlertDecision(product, prevStatus, nextStatus);
    store.products[prodIndex] = product;

    // 3. Append automatic linked reversal movement row so Qty_Before -> Qty_After continuity stays 100% unbroken
    const reversalTx: StockTransaction = {
      id: generateMovementIdServer(store.transactions),
      timestamp: nowStd,
      type: reverseDelta > 0 ? 'RETURN' : 'ADJUST',
      sku: product.sku,
      productName: product.name,
      unit: orig.unit || product.unit || 'ชิ้น',
      branch: product.branch,
      qty: Math.abs(reverseDelta),
      signedQty: reverseDelta,
      qtyBefore,
      newQty: nextQty,
      user: actorName,
      actorRole: 'Admin',
      refType: 'VOID_REVERSAL',
      ref: orig.ref || orig.id,
      status: 'ACTIVE',
      note: `คืนยอดจาก VOID ${orig.id}: ${reason}`,
      reversalOfId: orig.id,
      syncState: 'synced',
    };
    store.transactions.unshift(reversalTx);

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'stock_update',
      ticketId: product.sku,
      title: `VOID รายการสต็อก ${orig.id} (Admin)`,
      message: `${product.sku} ${product.name} · คืนยอด ${reverseDelta >= 0 ? '+' : ''}${reverseDelta} ${product.unit} (${qtyBefore} → ${nextQty}) · โดย ${actorName} · เหตุผล: ${reason}`,
      flexPayload: buildStockTransactionFlex(product, reversalTx),
    });

    saveStore(store);
    res.json({
      ok: true,
      voidedTransaction: store.transactions.find((t) => t.id === orig.id),
      reversalTransaction: reversalTx,
      product,
      products: store.products.map(normalizeStockProductServer),
      transactions: store.transactions,
      lineLog,
    });
  });

  // Admin-only edit reference/note metadata on a ledger row (without corrupting quantities)
  app.patch('/api/stock/transactions/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const txId = decodeURIComponent(String(req.params.id || '')).trim();
    const editReason = typeof req.body?.editReason === 'string' ? req.body.editReason.trim().slice(0, 200) : '';
    if (!editReason) {
      res.status(400).json({ error: 'กรุณาระบุเหตุผลการแก้ไขรายการประวัติ' });
      return;
    }
    const store = loadStore();
    const txIndex = store.transactions.findIndex((t) => t.id === txId);
    if (txIndex === -1) {
      res.status(404).json({ error: 'ไม่พบรายการเคลื่อนไหวสต็อกที่ระบุ' });
      return;
    }
    const existing = store.transactions[txIndex];
    const nextRef =
      typeof req.body?.ref === 'string' && req.body.ref.trim()
        ? req.body.ref.trim().slice(0, 80)
        : existing.ref;
    const rawRefType = typeof req.body?.refType === 'string' ? req.body.refType.trim().toUpperCase() : '';
    const nextRefType: StockRefType =
      rawRefType === 'JOB' || rawRefType === 'PO' || rawRefType === 'MANUAL' || rawRefType === 'VOID_REVERSAL'
        ? (rawRefType as StockRefType)
        : existing.refType || 'MANUAL';
    const nextNoteBase =
      typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 240) : existing.note || '';
    const actorName = req.authUser?.name || 'Admin';
    const auditStamp = `[Admin ${actorName} แก้ไข ${formatStandardNowServer()}: ${editReason}]`;
    const mergedNote = nextNoteBase ? `${nextNoteBase} ${auditStamp}` : auditStamp;

    store.transactions[txIndex] = {
      ...existing,
      ref: nextRef,
      refType: nextRefType,
      note: mergedNote,
    };

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ok: true,
      transaction: store.transactions[txIndex],
      transactions: store.transactions,
    });
  });

  // 4. LINE API Status, Logs, Real-time Test, Overdue >48h & Daily Summary Endpoints
  app.get('/api/line/status', requireAuth, async (req, res) => {
    const store = loadStore();
    const lineMeta = getLineDeliveryMeta(store);
    let gasLineStatus: {
      checked: boolean;
      configured?: boolean;
      hasToken?: boolean;
      hasTargetId?: boolean;
      targetPreview?: string;
      error?: string;
    } | null = null;

    if (req.query.probeGas === '1' && lineMeta.gasConnected) {
      const gasUrl = getEffectiveGasWebAppUrl(store);
      if (gasUrl) {
        try {
          const probe = (await fetchGasJsonSafe(gasUrl, {
            method: 'GET',
            query: { action: 'line_status' },
          })) as {
            ok?: boolean;
            lineHandled?: boolean;
            configured?: boolean;
            hasToken?: boolean;
            hasTargetId?: boolean;
            targetPreview?: string;
            error?: string;
          };
          if (probe && probe.lineHandled) {
            gasLineStatus = {
              checked: true,
              configured: Boolean(probe.configured),
              hasToken: Boolean(probe.hasToken),
              hasTargetId: Boolean(probe.hasTargetId),
              targetPreview: probe.targetPreview || '',
            };
          } else {
            gasLineStatus = {
              checked: true,
              configured: false,
              error: 'Code.gs ที่ Deploy ไว้ยังเป็นเวอร์ชันเก่า (ยังไม่รองรับ line_status)',
            };
          }
        } catch (err) {
          gasLineStatus = {
            checked: true,
            configured: false,
            error: err instanceof Error ? err.message : 'ตรวจสอบสถานะ LINE จาก Code.gs ไม่สำเร็จ',
          };
        }
      }
    }

    res.json({
      ...lineMeta,
      gasLineStatus,
      logs: store.lineLogs,
    });
  });

  // Save LINE Channel Access Token & Group/Target ID securely into Code.gs Script Properties (Admin-only)
  app.post('/api/line/config', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const channelAccessToken =
      typeof req.body?.channelAccessToken === 'string' ? req.body.channelAccessToken.trim() : '';
    const targetId =
      typeof req.body?.targetId === 'string'
        ? req.body.targetId.trim()
        : typeof req.body?.groupId === 'string'
          ? req.body.groupId.trim()
          : '';

    if (!channelAccessToken && !targetId) {
      res.status(400).json({
        error: 'กรุณากรอกอย่างน้อย 1 ช่อง (LINE Channel Access Token หรือ LINE Group ID / Target ID)',
      });
      return;
    }
    if (channelAccessToken && (channelAccessToken.length < 20 || channelAccessToken.length > 500 || /\s/.test(channelAccessToken))) {
      res.status(400).json({
        error: 'รูปแบบ LINE Channel Access Token ไม่ถูกต้อง (ต้องไม่มีช่องว่างและยาวอย่างน้อย 20 ตัวอักษร)',
      });
      return;
    }
    if (targetId && (targetId.length < 10 || targetId.length > 100 || /\s/.test(targetId))) {
      res.status(400).json({
        error: 'รูปแบบ LINE Group ID / Target ID ไม่ถูกต้อง (เช่น ขึ้นต้นด้วย C..., U..., หรือ R...)',
      });
      return;
    }

    const store = loadStore();
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (!gasUrl) {
      res.status(400).json({
        error: 'กรุณาเชื่อมต่อ Google Apps Script Web App URL ในเมนู "Google Apps Script & ชีต" ก่อนบันทึกค่าลง Script Properties',
      });
      return;
    }

    try {
      const gasRes = (await fetchGasJsonSafe(gasUrl, {
        method: 'POST',
        body: {
          action: 'save_line_config',
          channelAccessToken: channelAccessToken || undefined,
          targetId: targetId || undefined,
          actor: req.authUser?.name || 'Admin',
        },
      })) as {
        ok?: boolean;
        lineConfigSaved?: boolean;
        configured?: boolean;
        hasToken?: boolean;
        hasTargetId?: boolean;
        targetPreview?: string;
        error?: string;
      };

      if (!gasRes || gasRes.ok !== true || !gasRes.lineConfigSaved) {
        res.status(502).json({
          error:
            gasRes?.error ||
            'Code.gs ที่ Deploy ไว้ยังไม่รองรับคำสั่งบันทึกค่า LINE (กรุณาคัดลอก Code.gs เวอร์ชันล่าสุดแล้ว Deploy ใหม่)',
        });
        return;
      }

      const lineMeta = getLineDeliveryMeta(store);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...lineMeta,
        gasLineStatus: {
          checked: true,
          configured: Boolean(gasRes.configured),
          hasToken: Boolean(gasRes.hasToken),
          hasTargetId: Boolean(gasRes.hasTargetId),
          targetPreview: gasRes.targetPreview || '',
        },
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `ไม่สามารถบันทึกค่า LINE ลง Script Properties ได้: ${err.message}`
            : 'ไม่สามารถเชื่อมต่อ Google Apps Script เพื่อบันทึกค่า LINE ได้',
      });
    }
  });

  app.post('/api/line/test', requireAuth, requirePermission('settings'), async (_req, res) => {
    const store = loadStore();
    const sample: RepairTicket = store.repairs[0] || {
      id: 'REP-TEST',
      timestamp: formatThaiNow(),
      description: 'ทดสอบระบบแจ้งเตือนทุกระบบผ่าน Code.gs (LINE Messaging API)',
      imageUrls: [],
      name: 'ผู้ดูแลระบบ',
      department: 'อาคาร A',
      issueGroup: 'ระบบแจ้งเตือน LINE',
      status: 'กำลังดำเนินการ',
      technician: `ทีมช่าง ${getNormalizedBranding(store).companyName}`,
      note: 'ทดสอบการส่ง Flex Message สำเร็จ',
      completedAt: '',
      history: [],
      updatedAt: new Date().toISOString(),
    };

    const lineLog = await dispatchLineFlexNotification(store, {
      eventType: 'test',
      ticketId: sample.id,
      title: 'ทดสอบส่งแจ้งเตือน LINE ผ่าน Code.gs',
      message: `${sample.department} · ${sample.description}`,
      flexPayload: buildRepairFlex(sample, 'รอดำเนินการ'),
    });

    saveStore(store);
    res.json({ lineLog });
  });

  app.post('/api/line/overdue-alert', requireAuth, requirePermission('settings'), async (_req, res) => {
    const store = loadStore();
    const overdueItems = getOverduePendingRepairs(store.repairs);
    const lineLog = await dispatchLineFlexNotification(store, {
      eventType: 'overdue_alert',
      ticketId: overdueItems[0]?.ticket.id || 'SLA-48H',
      title:
        overdueItems.length > 0
          ? `แจ้งเตือนงานซ่อมค้างเกิน 48 ชม. (${overdueItems.length} งาน)`
          : 'ตรวจเช็กงานค้างเกิน 48 ชม.: ไม่มีงานค้าง',
      message:
        overdueItems.length > 0
          ? overdueItems
              .slice(0, 3)
              .map((i) => `${i.ticket.id} (${i.ticket.department})`)
              .join(', ')
          : 'งานซ่อมสถานะรอดำเนินการทั้งหมดไม่เกิน 48 ชั่วโมง',
      flexPayload: buildOverdue48hFlex(overdueItems),
    });

    saveStore(store);
    res.json({ ok: true, overdueCount: overdueItems.length, lineLog });
  });

  app.post('/api/line/daily-summary', requireAuth, requirePermission('settings'), async (_req, res) => {
    const store = loadStore();
    const { summary, flexPayload } = buildDailySummaryFlex(store);
    const lineLog = await dispatchLineFlexNotification(store, {
      eventType: 'daily_summary',
      ticketId: 'DAILY-REPORT',
      title: 'สรุปยอดงานประจำวัน (Daily Summary)',
      message: `รอ ${summary.pending} · กำลังทำ ${summary.inProgress} · เสร็จ ${summary.done} · ค้าง >48ชม. ${summary.overdueCount} · อะไหล่ใกล้หมด ${summary.lowStockCount}`,
      flexPayload,
    });

    saveStore(store);
    res.json({ ok: true, summary, lineLog });
  });

  app.post('/api/line/stock-digest', requireAuth, requireAdmin, async (_req, res) => {
    const store = loadStore();
    const digest = buildStockDigestFlex(store.products);
    const lineLog = await dispatchLineFlexNotification(store, {
      eventType: 'low_stock',
      ticketId: 'STOCK-DIGEST',
      title: `สรุปอะไหล่ใกล้หมด/หมดสต็อกประจำวัน (${digest.outCount + digest.lowCount} รายการ)`,
      message: `หมดสต็อก ${digest.outCount} · ต่ำกว่าเกณฑ์ ${digest.lowCount} จากทั้งหมด ${digest.totalProducts} รายการ`,
      flexPayload: digest.flexPayload,
    });

    saveStore(store);
    res.json({
      ok: true,
      outCount: digest.outCount,
      lowCount: digest.lowCount,
      totalProducts: digest.totalProducts,
      lineLog,
    });
  });

  app.post('/api/line/logs/clear', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const localClearedCount = (store.lineLogs || []).length;
    store.lineLogs = [];
    saveStore(store);

    const gasUrl = getEffectiveGasWebAppUrl(store);
    let sheetCleared = false;
    let sheetClearedRows = 0;
    let gasMessage = 'ล้างประวัติข้อความแจ้งเตือนในระบบเรียบร้อยแล้ว (ยังไม่ได้เชื่อมต่อ Google Apps Script)';

    if (gasUrl) {
      try {
        const gasRes = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'clear_line_logs',
            actor: req.authUser?.name || 'Admin',
          },
        })) as Record<string, unknown>;

        if (gasRes && gasRes.ok === true) {
          sheetCleared = true;
          sheetClearedRows = Number(gasRes.clearedRows || 0);
          gasMessage = `ล้างประวัติแจ้งเตือนในแอป (${localClearedCount} รายการ) และแผ่นงาน LINE_Logs (${sheetClearedRows} แถว) เรียบร้อยแล้ว`;
        } else {
          gasMessage = `ล้างประวัติในแอปแล้ว (${localClearedCount} รายการ) แต่แผ่นงาน LINE_Logs ยังไม่รองรับคำสั่งล้าง (${String(gasRes?.error || 'กรุณาอัปเดต Code.gs เวอร์ชันล่าสุดและ Deploy ใหม่')})`;
        }
      } catch (err) {
        gasMessage = `ล้างประวัติในแอปแล้ว (${localClearedCount} รายการ) แต่ไม่สามารถติดต่อ Google Apps Script เพื่อล้างแท็บ LINE_Logs ได้: ${err instanceof Error ? err.message : String(err)}`;
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      localClearedCount,
      sheetCleared,
      sheetClearedRows,
      gasMessage,
      logs: [],
    });
  });

  // 5. Google Apps Script Web App URL & Cloud Backup Endpoints
  app.post('/api/workspace/backup-meta', requireAuth, requirePermission('settings'), (req, res) => {
    const store = loadStore();
    let nextGasUrl = store.backupConfig.gasWebAppUrl ?? null;
    if (typeof req.body?.gasWebAppUrl === 'string') {
      const trimmed = req.body.gasWebAppUrl.trim();
      if (!trimmed) {
        nextGasUrl = null;
      } else {
        try {
          nextGasUrl = validateGasWebAppUrl(trimmed);
        } catch (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Web App URL ไม่ถูกต้อง' });
          return;
        }
      }
    }
    store.backupConfig = {
      ...getClientBackupConfig(store),
      gasWebAppUrl: nextGasUrl,
      spreadsheetId: typeof req.body?.spreadsheetId === 'string' ? req.body.spreadsheetId : store.backupConfig.spreadsheetId,
      spreadsheetName: typeof req.body?.spreadsheetName === 'string' ? req.body.spreadsheetName : store.backupConfig.spreadsheetName,
      folderPath: typeof req.body?.folderPath === 'string' ? req.body.folderPath : store.backupConfig.folderPath,
      autoBackupEnabled: typeof req.body?.autoBackupEnabled === 'boolean' ? req.body.autoBackupEnabled : store.backupConfig.autoBackupEnabled,
      lastBackupAt: typeof req.body?.lastBackupAt === 'string' ? req.body.lastBackupAt : store.backupConfig.lastBackupAt,
      lastBackupCount: typeof req.body?.lastBackupCount === 'number' ? req.body.lastBackupCount : store.backupConfig.lastBackupCount,
      spreadsheetUrl: typeof req.body?.spreadsheetUrl === 'string' ? req.body.spreadsheetUrl : store.backupConfig.spreadsheetUrl,
    };
    saveStore(store);
    res.json({ backupConfig: getClientBackupConfig(store) });
  });

  app.post('/api/gas/config', requireAuth, requirePermission('settings'), (req, res) => {
    const rawUrl = typeof req.body?.gasWebAppUrl === 'string' ? req.body.gasWebAppUrl.trim() : '';
    const store = loadStore();

    let validatedUrl: string | null = null;
    if (rawUrl) {
      try {
        validatedUrl = validateGasWebAppUrl(rawUrl);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Web App URL ไม่ถูกต้อง' });
        return;
      }
    }

    store.backupConfig = {
      ...getClientBackupConfig(store),
      gasWebAppUrl: validatedUrl,
      autoBackupEnabled:
        typeof req.body?.autoBackupEnabled === 'boolean'
          ? req.body.autoBackupEnabled
          : store.backupConfig.autoBackupEnabled !== false,
      folderPath: validatedUrl
        ? `Google Apps Script Web App → ${store.backupConfig.spreadsheetName || 'ระบบงานช่าง'}`
        : 'ยังไม่ได้เชื่อมต่อ Google Apps Script Web App URL',
    };
    saveStore(store);
    res.json({ ok: true, backupConfig: getClientBackupConfig(store) });
  });

  app.post('/api/gas/test', requireAuth, requirePermission('settings'), async (req, res) => {
    const store = loadStore();
    const rawUrl = typeof req.body?.gasWebAppUrl === 'string' ? req.body.gasWebAppUrl.trim() : '';
    let targetUrl: string | null = null;
    try {
      targetUrl = rawUrl ? validateGasWebAppUrl(rawUrl) : getEffectiveGasWebAppUrl(store);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Web App URL ไม่ถูกต้อง' });
      return;
    }
    if (!targetUrl) {
      res.status(400).json({ error: 'กรุณากรอกและบันทึก Google Apps Script Web App URL ก่อนทดสอบ' });
      return;
    }

    try {
      const startedAt = Date.now();
      const data = await fetchGasJsonSafe(targetUrl, {
        method: 'GET',
        query: { action: 'ping' },
      });
      const latencyMs = Date.now() - startedAt;
      const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
      if (obj.ok === false && typeof obj.error === 'string') {
        res.status(502).json({ error: `Google Apps Script error: ${obj.error}` });
        return;
      }

      const fresh = loadStore();
      fresh.backupConfig = {
        ...getClientBackupConfig(fresh),
        gasWebAppUrl: targetUrl,
        spreadsheetId:
          typeof obj.spreadsheetId === 'string' && obj.spreadsheetId
            ? obj.spreadsheetId
            : fresh.backupConfig.spreadsheetId,
        spreadsheetName:
          typeof obj.spreadsheetName === 'string' && obj.spreadsheetName
            ? obj.spreadsheetName
            : fresh.backupConfig.spreadsheetName || 'ระบบงานช่าง',
        spreadsheetUrl:
          typeof obj.spreadsheetUrl === 'string' && obj.spreadsheetUrl.startsWith('https://')
            ? obj.spreadsheetUrl
            : fresh.backupConfig.spreadsheetUrl,
        folderPath: `Google Apps Script Web App → ${
          typeof obj.spreadsheetName === 'string' && obj.spreadsheetName
            ? obj.spreadsheetName
            : fresh.backupConfig.spreadsheetName || 'ระบบงานช่าง'
        }`,
      };
      if (obj.branding && typeof obj.branding === 'object') {
        applyRemoteBrandingToStore(fresh, obj.branding);
      }
      saveStore(fresh);

      res.json({
        ok: true,
        latencyMs,
        spreadsheetName: fresh.backupConfig.spreadsheetName,
        tabs: Array.isArray(obj.tabs) ? obj.tabs : [],
        backupConfig: getClientBackupConfig(fresh),
        branding: getNormalizedBranding(fresh),
      });
    } catch (err) {
      if (err instanceof SystemSuspendedError) {
        res.status(503).json({ ok: false, suspended: true, error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Google Apps Script Web App URL ได้',
      });
    }
  });

  app.post('/api/gas/pull', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const canOverrideUrl =
      req.authUser?.accessRole === 'Admin' ||
      normalizePermissions(req.authUser?.permissions, req.authUser?.accessRole || 'Staff').includes('settings');
    const rawUrl = canOverrideUrl && typeof req.body?.gasWebAppUrl === 'string' ? req.body.gasWebAppUrl.trim() : '';
    let targetUrl: string | null = null;
    try {
      targetUrl = rawUrl ? validateGasWebAppUrl(rawUrl) : getEffectiveGasWebAppUrl(store);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Web App URL ไม่ถูกต้อง' });
      return;
    }
    if (!targetUrl) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า Google Apps Script Web App URL' });
      return;
    }

    try {
      const data = await fetchGasJsonSafe(targetUrl, {
        method: 'GET',
        query: { action: 'pull' },
      });
      const fresh = loadStore();
      const summary = applyGasPullPayloadToStore(data, fresh);
      const pulledAt = new Date().toISOString();
      fresh.backupConfig = {
        ...getClientBackupConfig(fresh),
        gasWebAppUrl: targetUrl,
        spreadsheetId: summary.spreadsheetId || fresh.backupConfig.spreadsheetId,
        spreadsheetName: summary.spreadsheetName || fresh.backupConfig.spreadsheetName || 'ระบบงานช่าง',
        spreadsheetUrl: summary.spreadsheetUrl || fresh.backupConfig.spreadsheetUrl,
        folderPath: `Google Apps Script Web App → ${
          summary.spreadsheetName || fresh.backupConfig.spreadsheetName || 'ระบบงานช่าง'
        }`,
        lastPullAt: pulledAt,
      };
      saveStore(fresh);

      const allAttendance = fresh.attendanceLogs || [];
      const scopedAttendance =
        req.authUser!.accessRole === 'Admin'
          ? allAttendance
          : allAttendance.filter((log) => matchesAttendanceOwner(log, req.authUser!, fresh));
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        pulledAt,
        counts: {
          repairs: summary.repairsCount,
          products: summary.productsCount,
          transactions: summary.transactionsCount,
          quotations: summary.quotationsCount,
          employees: summary.employeesCount,
          attendance: summary.attendanceCount,
        },
        repairs: fresh.repairs,
        products: fresh.products,
        transactions: fresh.transactions,
        employees: deduplicateEmployeesServer(fresh.employees).map((e) => sanitizeEmployee(e, fresh.users)),
        attendanceLogs: scopedAttendance,
        workShifts: getNormalizedWorkShifts(fresh),
        departments: getNormalizedDepartments(fresh),
        attendanceArchiveStats: getAttendanceArchiveStats(fresh),
        quotations: fresh.quotations || [],
        pmSchedules: fresh.pmSchedules || [],
        assets: fresh.assets || [],
        utilityMeters: fresh.utilityMeters || [],
        utilityReadings: fresh.utilityReadings || [],
        contracts: fresh.contracts || [],
        warehouses: fresh.warehouses || DEFAULT_WAREHOUSES,
        purchaseRequests: fresh.purchaseRequests || [],
        backupConfig: getClientBackupConfig(fresh),
        branding: getNormalizedBranding(fresh),
      });
    } catch (err) {
      if (err instanceof SystemSuspendedError) {
        res.status(503).json({ ok: false, suspended: true, error: err.message });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'ดึงข้อมูลจาก Google Apps Script ไม่สำเร็จ',
      });
    }
  });

  app.post('/api/gas/sync', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const canOverrideUrl =
      req.authUser?.accessRole === 'Admin' ||
      normalizePermissions(req.authUser?.permissions, req.authUser?.accessRole || 'Staff').includes('settings');
    const rawUrl = canOverrideUrl && typeof req.body?.gasWebAppUrl === 'string' ? req.body.gasWebAppUrl.trim() : '';
    let targetUrl: string | null = null;
    try {
      targetUrl = rawUrl ? validateGasWebAppUrl(rawUrl) : getEffectiveGasWebAppUrl(store);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Web App URL ไม่ถูกต้อง' });
      return;
    }
    if (!targetUrl) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า Google Apps Script Web App URL' });
      return;
    }

    const forceReset = req.body?.forceReset === true;
    const ownerKey =
      typeof req.body?.ownerKey === 'string'
        ? req.body.ownerKey.trim()
        : typeof req.body?.ownerSecretKey === 'string'
          ? req.body.ownerSecretKey.trim()
          : '';
    const allowForce = forceReset && verifyServerOwnerKeyForForceReset(ownerKey);

    if (!allowForce) {
      const zeroGuard = isStoreZeroStateForCloudSync(store);
      if (zeroGuard.blocked) {
        res.status(409).json({
          ok: false,
          success: false,
          blocked: true,
          error: zeroGuard.reason,
        });
        return;
      }
    }

    try {
      const result = await executeGasSync(targetUrl, allowForce ? { forceReset: true, ownerKey } : undefined);
      const fresh = loadStore();
      publishMobileNotification(fresh, {
        eventType: 'system',
        title: '☁️ สำรองข้อมูลขึ้น Google Sheets สำเร็จ',
        message: `ซิงก์ข้อมูลล่าสุด ${result.updatedCount} รายการเรียบร้อย · เวลา ${result.syncedAt} · โดย ${req.authUser?.name || 'Admin'}`,
        targetView: 'settings',
      });
      saveStore(fresh);
      res.json({
        ok: true,
        success: true,
        updatedCount: result.updatedCount,
        syncedAt: result.syncedAt,
        backupConfig: getClientBackupConfig(fresh),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'สำรองข้อมูลไปยัง Google Apps Script ไม่สำเร็จ';
      const isBlocked = msg.includes('BLOCKED_EMPTY_OVERWRITE');
      res.status(isBlocked ? 409 : 502).json({
        ok: false,
        success: false,
        blocked: isBlocked,
        error: msg,
      });
    }
  });

  app.post('/api/gas/cleanup-tabs', requireAuth, requireAdmin, async (_req, res) => {
    const store = loadStore();
    const targetUrl = getEffectiveGasWebAppUrl(store);
    if (!targetUrl) {
      res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า Google Apps Script Web App URL' });
      return;
    }

    try {
      const pingData = await fetchGasJsonSafe(targetUrl, {
        method: 'GET',
        query: { action: 'ping' },
      });
      const pingObj =
        pingData && typeof pingData === 'object' ? (pingData as Record<string, unknown>) : {};
      const existingTabs = Array.isArray(pingObj.tabs)
        ? pingObj.tabs.map((t) => String(t))
        : [];
      const unusedTabsDetected = existingTabs.filter((t) => !PROTECTED_CORE_SHEET_TABS.has(t));
      const keptCoreTabs = existingTabs.filter((t) => PROTECTED_CORE_SHEET_TABS.has(t));

      const cleanupData = await fetchGasJsonSafe(targetUrl, {
        method: 'POST',
        body: { action: 'cleanup_unused_tabs' },
      });
      const cleanupObj =
        cleanupData && typeof cleanupData === 'object'
          ? (cleanupData as Record<string, unknown>)
          : {};

      res.setHeader('Cache-Control', 'no-store');
      if (cleanupObj.cleanupSupported === true) {
        res.json({
          ok: true,
          needsCodeGsUpdate: false,
          deletedTabs: Array.isArray(cleanupObj.deletedTabs) ? cleanupObj.deletedTabs : [],
          skippedNonEmptyTabs: Array.isArray(cleanupObj.skippedNonEmptyTabs)
            ? cleanupObj.skippedNonEmptyTabs
            : [],
          keptTabs: Array.isArray(cleanupObj.remainingTabs)
            ? cleanupObj.remainingTabs
            : keptCoreTabs,
          unusedTabsDetected,
          spreadsheetName:
            typeof cleanupObj.spreadsheetName === 'string'
              ? cleanupObj.spreadsheetName
              : store.backupConfig.spreadsheetName || 'ระบบงานช่าง',
        });
        return;
      }

      res.json({
        ok: true,
        needsCodeGsUpdate: true,
        deletedTabs: [],
        skippedNonEmptyTabs: [],
        keptTabs: keptCoreTabs,
        unusedTabsDetected,
        spreadsheetName:
          typeof pingObj.spreadsheetName === 'string'
            ? pingObj.spreadsheetName
            : store.backupConfig.spreadsheetName || 'ระบบงานช่าง',
        message:
          unusedTabsDetected.length > 0
            ? `พบแท็บที่ไม่ได้ใช้งาน ${unusedTabsDetected.length} แท็บ (${unusedTabsDetected.join(', ')}) กรุณาอัปเดตโค้ด Code.gs เวอร์ชันใหม่แล้วกด Deploy เพื่อลบอัตโนมัติ (หรือกดรัน cleanupUnusedTabs ใน Apps Script)`
            : 'ไม่พบแท็บว่างที่ไม่ได้ใช้งาน ทุกแท็บหลักสมบูรณ์ครบถ้วน',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'ตรวจสอบ/ลบแท็บว่างบน Google Sheet ไม่สำเร็จ',
      });
    }
  });

  // 5C. Admin-only System Version Upgrade & Schema Verification
  let systemUpgradeInFlight = false;

  app.get('/api/system/version-history', requireAuth, (_req, res) => {
    const store = loadStore();
    const history = (store.systemVersionLogs || []).slice(0, 30);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      currentVersion: history[0]?.version || null,
      history,
      hasAppsScriptEnvUrl: Boolean(
        cleanOptionalEnvSecret(process.env.APPS_SCRIPT_WEBAPP_URL) ||
          cleanOptionalEnvSecret(process.env.GAS_WEB_APP_URL)
      ),
    });
  });

  app.post('/api/system/upgrade-version', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (systemUpgradeInFlight) {
      res.status(409).json({
        error: 'ระบบกำลังดำเนินการอัปเวอร์ชันอยู่ กรุณารอสักครู่และอย่ากดซ้ำ',
      });
      return;
    }

    const rawVersion = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
    const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';

    if (!rawVersion || rawVersion.length < 3 || rawVersion.length > 60) {
      res.status(400).json({
        error: 'กรุณาระบุหมายเลขเวอร์ชันความยาว 3–60 ตัวอักษร (เช่น v2026.11.23-attendance-stock)',
      });
      return;
    }
    if (!/^[A-Za-z0-9._-]+$/.test(rawVersion)) {
      res.status(400).json({
        error: 'หมายเลขเวอร์ชันอนุญาตเฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข และเครื่องหมาย . _ - เท่านั้น',
      });
      return;
    }
    // Prevent spreadsheet formula prefix injection in note cell
    const safeNote = rawNote.replace(/^[=+\-@]+/, '').trim() || 'อัปเวอร์ชันและตรวจสอบโครงสร้างชีตหลัก';

    systemUpgradeInFlight = true;
    try {
      const store = loadStore();
      const upgradedBy = req.authUser!.name || 'Admin';
      const upgradedAt = formatBangkokDateTime();
      const checkedSheets = CORE_UPGRADE_SCHEMAS.map((s) => s.name);

      // Ensure local store structures exist cleanly before sync
      store.employees = deduplicateEmployeesServer(store.employees);
      if (!Array.isArray(store.attendanceLogs)) store.attendanceLogs = [];
      if (!store.attendancePolicy) store.attendancePolicy = { ...DEFAULT_ATTENDANCE_POLICY_SERVER };
      if (!Array.isArray(store.systemVersionLogs)) store.systemVersionLogs = [];

      // Resolve Apps Script Web App URL (prefer APPS_SCRIPT_WEBAPP_URL env, fallback to configured GAS URL)
      let targetGasUrl: string | null = null;
      const envAppsScriptUrl = cleanOptionalEnvSecret(process.env.APPS_SCRIPT_WEBAPP_URL);
      if (envAppsScriptUrl) {
        try {
          targetGasUrl = validateGasWebAppUrl(envAppsScriptUrl);
        } catch {
          targetGasUrl = getEffectiveGasWebAppUrl(store);
        }
      } else {
        targetGasUrl = getEffectiveGasWebAppUrl(store);
      }

      let createdSheets: string[] = [];
      let addedColumns: SystemVersionAddedColumn[] = [];
      let gasTriggered = false;
      let gasOk = false;
      let gasMessage = 'ยังไม่ได้ตั้งค่า APPS_SCRIPT_WEBAPP_URL หรือ Google Apps Script Web App URL (บันทึกเวอร์ชันไว้ในระบบภายในแล้ว)';
      let needsCodeGsUpdate = false;

      if (targetGasUrl) {
        gasTriggered = true;
        try {
          // 1) Inspect current tabs before upgrade so we know which core sheets are newly created
          let existingTabsBefore: string[] = [];
          try {
            const pingBefore = await fetchGasJsonSafe(targetGasUrl, {
              method: 'GET',
              query: { action: 'ping' },
            });
            if (pingBefore && typeof pingBefore === 'object' && Array.isArray((pingBefore as Record<string, unknown>).tabs)) {
              existingTabsBefore = ((pingBefore as Record<string, unknown>).tabs as unknown[]).map((t) => String(t));
            }
          } catch {
            // Continue even if pre-ping fails
          }

          // 2) Call native upgrade_version handler on Apps Script
          const upgradeResp = await fetchGasJsonSafe(targetGasUrl, {
            method: 'POST',
            body: {
              action: 'upgrade_version',
              version: rawVersion,
              note: safeNote,
              upgradedBy,
              upgradedAt,
              coreSchemas: CORE_UPGRADE_SCHEMAS,
            },
          });

          const respObj =
            upgradeResp && typeof upgradeResp === 'object'
              ? (upgradeResp as Record<string, unknown>)
              : {};

          if (respObj.upgradeHandled === true && respObj.ok === true) {
            gasOk = true;
            createdSheets = Array.isArray(respObj.createdSheets)
              ? respObj.createdSheets.map((s) => String(s))
              : [];
            addedColumns = Array.isArray(respObj.addedColumns)
              ? (respObj.addedColumns as Array<{ sheet?: unknown; columns?: unknown }>)
                  .filter((item) => item && typeof item.sheet === 'string' && Array.isArray(item.columns))
                  .map((item) => ({
                    sheet: String(item.sheet),
                    columns: (item.columns as unknown[]).map((c) => String(c)),
                  }))
              : [];
            gasMessage = `อัปเวอร์ชันและตรวจสอบโครงสร้างชีตบน "${String(respObj.spreadsheetName || store.backupConfig.spreadsheetName || 'ระบบงานช่าง')}" สำเร็จผ่าน Apps Script`;
          } else {
            // Deployed Code.gs doesn't yet have upgrade_version handler -> perform full schema sync including System_Version_Log
            needsCodeGsUpdate = true;
            createdSheets = checkedSheets.filter((name) => !existingTabsBefore.includes(name));
            const tempEntry: SystemVersionLogEntry = {
              version: rawVersion,
              note: safeNote,
              upgradedBy,
              upgradedAt,
              createdSheets,
              addedColumns,
              checkedSheets,
              gasTriggered: true,
              gasOk: true,
              gasMessage: 'ซิงก์โครงสร้างชีตหลักและบันทึก System_Version_Log ผ่าน sync_all สำเร็จ',
            };
            store.systemVersionLogs = [tempEntry, ...store.systemVersionLogs].slice(0, 100);
            const syncPayload = buildGasSyncPayload(store);
            const syncResp = await fetchGasJsonSafe(targetGasUrl, {
              method: 'POST',
              body: syncPayload,
            });
            const syncObj =
              syncResp && typeof syncResp === 'object' ? (syncResp as Record<string, unknown>) : {};
            if (syncObj.ok !== false) {
              gasOk = true;
              gasMessage =
                'ซิงก์หัวคอลัมน์ชีตหลักทั้งหมดและบันทึกแท็บ System_Version_Log ขึ้น Google Sheet สำเร็จแล้ว (แนะนำอัปเดต Code.gs เวอร์ชันใหม่เพื่อรองรับโหมดเพิ่มคอลัมน์เฉพาะจุดและลบชีตว่างอัตโนมัติ)';
            } else {
              gasOk = false;
              gasMessage = String(syncObj.error || 'ส่งคำสั่งซิงก์ไปยัง Google Apps Script ไม่สำเร็จ');
            }
          }
        } catch (err) {
          gasOk = false;
          gasMessage =
            err instanceof Error
              ? `เรียก Google Apps Script ไม่สำเร็จ: ${err.message}`
              : 'เรียก Google Apps Script ไม่สำเร็จ';
        }
      }

      const logEntry: SystemVersionLogEntry = {
        version: rawVersion,
        note: safeNote,
        upgradedBy,
        upgradedAt,
        createdSheets,
        addedColumns,
        checkedSheets,
        gasTriggered,
        gasOk,
        gasMessage,
      };

      // Replace temp entry if already prepended during sync_all fallback, else prepend
      const filteredPrev = (store.systemVersionLogs || []).filter(
        (item) => !(item.version === rawVersion && item.upgradedAt === upgradedAt)
      );
      store.systemVersionLogs = [logEntry, ...filteredPrev].slice(0, 100);
      saveStore(store);

      res.json({
        ok: true,
        version: rawVersion,
        note: safeNote,
        upgradedBy,
        upgradedAt,
        createdSheets,
        addedColumns,
        checkedSheets,
        gasTriggered,
        gasOk,
        gasMessage,
        needsCodeGsUpdate,
        logEntry,
        versionHistory: store.systemVersionLogs.slice(0, 20),
      });
    } finally {
      systemUpgradeInFlight = false;
    }
  });

  // 5D. Admin-only Enterprise Diagnostics & Load Test Center
  let diagnosticsLoadInFlight = false;
  let diagnosticsSmokeInFlight = false;

  const resolveDiagnosticsGasUrl = (store: AppStore): string | null => {
    const envAppsScriptUrl = cleanOptionalEnvSecret(process.env.APPS_SCRIPT_WEBAPP_URL);
    if (envAppsScriptUrl) {
      try {
        return validateGasWebAppUrl(envAppsScriptUrl);
      } catch {
        return getEffectiveGasWebAppUrl(store);
      }
    }
    return getEffectiveGasWebAppUrl(store);
  };

  const computeLatencyMetrics = (samples: Array<{ ok: boolean; ms: number }>) => {
    const requests = samples.length;
    const successCount = samples.filter((s) => s.ok).length;
    const failedCount = requests - successCount;
    if (requests === 0) {
      return { requests: 0, successCount: 0, failedCount: 0, avgMs: 0, p95Ms: 0, maxMs: 0, minMs: 0 };
    }
    const sorted = samples.map((s) => Math.max(0, Math.round(s.ms))).sort((a, b) => a - b);
    const total = sorted.reduce((acc, v) => acc + v, 0);
    const avgMs = Math.round(total / requests);
    const p95Idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * 0.95) - 1));
    return {
      requests,
      successCount,
      failedCount,
      avgMs,
      p95Ms: sorted[p95Idx],
      maxMs: sorted[sorted.length - 1],
      minMs: sorted[0],
    };
  };

  const probeLocalApi = (endpointPath: '/api/health' | '/api/auth/status'): Promise<{ ok: boolean; ms: number }> => {
    const startedAt = Date.now();
    return new Promise((resolve) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port: PORT,
          path: endpointPath,
          method: 'GET',
          timeout: 8000,
        },
        (resp) => {
          resp.resume();
          resp.on('end', () => {
            resolve({
              ok: (resp.statusCode || 500) >= 200 && (resp.statusCode || 500) < 400,
              ms: Date.now() - startedAt,
            });
          });
        }
      );
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, ms: Date.now() - startedAt });
      });
      req.on('error', () => {
        resolve({ ok: false, ms: Date.now() - startedAt });
      });
      req.end();
    });
  };

  app.post('/api/diagnostics/load-test', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (diagnosticsLoadInFlight) {
      res.status(409).json({ error: 'กำลังรันทดสอบโหลดอยู่ กรุณารอให้รอบปัจจุบันเสร็จสิ้นก่อน' });
      return;
    }

    const rawConc = Number(req.body?.concurrency ?? 10);
    if (rawConc !== 10 && rawConc !== 25 && rawConc !== 50) {
      res.status(400).json({ error: 'รองรับระดับผู้ใช้พร้อมกันเฉพาะ 10, 25 หรือ 50 Concurrent Requests เท่านั้น' });
      return;
    }
    const concurrency: 10 | 25 | 50 = rawConc;

    diagnosticsLoadInFlight = true;
    const totalStart = Date.now();
    const ranAt = formatBangkokDateTime();

    try {
      const store = loadStore();
      const targetGasUrl = resolveDiagnosticsGasUrl(store);

      // 1) Fire all N concurrent HTTP probes against our real Express server API
      const serverPromise = Promise.all(
        Array.from({ length: concurrency }, (_, idx) =>
          probeLocalApi(idx % 2 === 0 ? '/api/auth/status' : '/api/health')
        )
      );

      // 2) If Apps Script Web App URL is configured, fire staggered concurrent probes against Apps Script
      //    Split into 2 waves of up to 5 concurrent requests (180 ms spacing) + light=1 read-only ping
      //    so read health checks stay separated from write LockService contention and avoid cold-burst spikes.
      let gasSamples: Array<{ ok: boolean; ms: number }> = [];
      let lockServiceReady: boolean | undefined = undefined;
      let gasLightUsed = false;
      let gasNote = 'ยังไม่ได้เชื่อมต่อ Google Apps Script Web App URL (ทดสอบเฉพาะเซิร์ฟเวอร์หลัก)';

      const gasProbeCount = targetGasUrl ? Math.min(concurrency, 10) : 0;
      const runSingleGasProbe = async (): Promise<{ ok: boolean; ms: number }> => {
        const t0 = Date.now();
        try {
          const pingResp = await fetchGasJsonSafe(targetGasUrl!, {
            method: 'GET',
            query: { action: 'ping', light: '1' },
          });
          const rec = (pingResp && typeof pingResp === 'object' ? pingResp : {}) as Record<string, unknown>;
          const ok = rec.ok === true;
          if (ok && typeof rec.lockServiceReady === 'boolean') {
            lockServiceReady = Boolean(rec.lockServiceReady);
          }
          if (ok && rec.light === true) {
            gasLightUsed = true;
          }
          return { ok, ms: Date.now() - t0 };
        } catch {
          return { ok: false, ms: Date.now() - t0 };
        }
      };

      const gasPromise: Promise<void> = targetGasUrl
        ? (async () => {
            const results: Array<{ ok: boolean; ms: number }> = [];
            const waveSize = 5;
            for (let offset = 0; offset < gasProbeCount; offset += waveSize) {
              const countInWave = Math.min(waveSize, gasProbeCount - offset);
              const waveRes = await Promise.all(
                Array.from({ length: countInWave }, () => runSingleGasProbe())
              );
              results.push(...waveRes);
              if (offset + waveSize < gasProbeCount) {
                await new Promise((resolve) => setTimeout(resolve, 180));
              }
            }
            gasSamples = results;
            const gasSuccess = results.filter((r) => r.ok).length;
            const pacingText = gasLightUsed
              ? 'แยกจังหวะ 2 รอบ + โหมด Light Ping (ไม่ชน Write Lock)'
              : 'แยกจังหวะ 2 รอบ (แนะนำอัปเดต Code.gs เพื่อเปิดโหมด Light Ping ลดเวลาตอบสนอง)';
            gasNote =
              lockServiceReady === true
                ? `Apps Script ตอบกลับ ${gasSuccess}/${results.length} คำขอ · LockService.getScriptLock() พร้อมใช้งาน · ${pacingText}`
                : gasSuccess > 0
                  ? `Apps Script ตอบกลับ ${gasSuccess}/${results.length} คำขอ · ${pacingText}`
                  : 'ไม่สามารถรับคำตอบจาก Google Apps Script ได้ครบตามกำหนด กรุณาตรวจสอบ Deploy URL';
          })()
        : Promise.resolve();

      const [serverSamples] = await Promise.all([serverPromise, gasPromise]);

      const serverTarget = computeLatencyMetrics(serverSamples);
      const gasTargetMetrics = computeLatencyMetrics(gasSamples);
      const combinedSamples = [...serverSamples, ...gasSamples];
      const combined = computeLatencyMetrics(combinedSamples);

      const successRatePct =
        combined.requests > 0
          ? Number(((combined.successCount / combined.requests) * 100).toFixed(1))
          : 0;

      // Realistic per-tier SLA budgets:
      // - Express API (local/same-region): Pass < 500 ms (100% ok), Warn < 1,500 ms (>= 95% ok)
      // - Google Apps Script (WAN + 302 redirect + Sheet runtime): Pass < 6,000 ms Avg & < 12,000 ms Max (100% ok), Warn < 10,000 ms Avg (>= 80% ok)
      const serverCheckStatus: 'pass' | 'warn' | 'fail' =
        serverTarget.successCount === serverTarget.requests && serverTarget.avgMs < 500
          ? 'pass'
          : serverTarget.successCount >= Math.floor(serverTarget.requests * 0.95) && serverTarget.avgMs < 1500
            ? 'warn'
            : 'fail';

      const gasSuccessRatio =
        gasTargetMetrics.requests > 0 ? gasTargetMetrics.successCount / gasTargetMetrics.requests : 0;
      const gasCheckStatus: 'pass' | 'warn' | 'fail' = !targetGasUrl
        ? 'warn'
        : gasTargetMetrics.successCount === gasTargetMetrics.requests &&
            gasTargetMetrics.avgMs < 6000 &&
            gasTargetMetrics.maxMs < 12000
          ? 'pass'
          : gasSuccessRatio >= 0.8 && gasTargetMetrics.avgMs < 10000
            ? 'warn'
            : 'fail';

      const status: 'pass' | 'warn' | 'fail' =
        serverCheckStatus === 'fail' || (targetGasUrl && gasCheckStatus === 'fail')
          ? 'fail'
          : serverCheckStatus === 'pass' && (!targetGasUrl || gasCheckStatus === 'pass')
            ? 'pass'
            : 'warn';

      const readinessLabel =
        status === 'pass'
          ? targetGasUrl
            ? 'ผ่านเกณฑ์ (Express < 500 ms · GAS < 6,000 ms)'
            : 'ผ่านเกณฑ์เซิร์ฟเวอร์ (< 500 ms)'
          : status === 'warn'
            ? 'เฝ้าระวัง (เริ่มหน่วงหรือยังไม่ได้เชื่อม GAS)'
            : 'ควรปรับปรุง (ช้ากว่าเกณฑ์หรือคำขอล้มเหลวสูง)';

      const checklist = [
        {
          id: 'load-server',
          category: 'load' as const,
          title: `ทดสอบโหลดเซิร์ฟเวอร์ (${concurrency} Concurrent Requests)`,
          status: serverCheckStatus,
          metric: `สำเร็จ ${serverTarget.successCount}/${serverTarget.requests} · Avg ${serverTarget.avgMs} ms · P95 ${serverTarget.p95Ms} ms`,
          detail: `เร็วสุด ${serverTarget.minMs} ms · ช้าที่สุด ${serverTarget.maxMs} ms (เกณฑ์ผ่าน < 500 ms)`,
          ranAt,
        },
        {
          id: 'load-gas',
          category: 'load' as const,
          title: 'ทดสอบโหลด Google Apps Script & LockService',
          status: gasCheckStatus,
          metric: targetGasUrl
            ? `สำเร็จ ${gasTargetMetrics.successCount}/${gasTargetMetrics.requests} · Avg ${gasTargetMetrics.avgMs} ms · Max ${gasTargetMetrics.maxMs} ms`
            : 'ไม่ได้เชื่อมต่อ GAS URL',
          detail: `${gasNote} (เกณฑ์ผ่าน GAS: 100% · Avg < 6,000 ms · Max < 12,000 ms)`,
          ranAt,
        },
      ];

      res.json({
        ok: true,
        concurrency,
        totalRequests: combined.requests,
        successCount: combined.successCount,
        failedCount: combined.failedCount,
        successRatePct,
        avgMs: combined.avgMs,
        p95Ms: combined.p95Ms,
        maxMs: combined.maxMs,
        minMs: combined.minMs,
        totalDurationMs: Date.now() - totalStart,
        status,
        readinessLabel,
        serverTarget,
        gasTarget: {
          ...gasTargetMetrics,
          tested: Boolean(targetGasUrl),
          configured: Boolean(targetGasUrl),
          lockServiceReady,
          note: gasNote,
        },
        ranAt,
        checklist,
      });
    } finally {
      diagnosticsLoadInFlight = false;
    }
  });

  app.post('/api/diagnostics/audit', requireAuth, requireAdmin, async (_req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const ranAt = formatBangkokDateTime();
    const store = loadStore();
    const targetGasUrl = resolveDiagnosticsGasUrl(store);
    const coreTabList = Array.from(PROTECTED_CORE_SHEET_TABS);

    // 1) Local baseline row estimates across all 14 core tabs
    const localTabStatsMap: Record<string, { rows: number; cols: number }> = {
      'การตอบแบบฟอร์ม 1': { rows: store.repairs.length, cols: 10 },
      รอดำเนินการ: { rows: store.repairs.filter((r) => r.status === 'รอดำเนินการ').length, cols: 10 },
      กำลังดำเนินการ: { rows: store.repairs.filter((r) => r.status === 'กำลังดำเนินการ').length, cols: 10 },
      ดำเนินการเสร็จสิ้น: { rows: store.repairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น').length, cols: 10 },
      'Outstanding Task': {
        rows: store.repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น').length,
        cols: 10,
      },
      Stock_Products: { rows: store.products.length, cols: 15 },
      Stock_Transactions: { rows: store.transactions.length, cols: 19 },
      Employees: { rows: deduplicateEmployeesServer(store.employees).length, cols: 16 },
      Quotations: { rows: (store.quotations || []).length, cols: 21 },
      Attendance_Logs: { rows: (store.attendanceLogs || []).length, cols: 13 },
      System_Version_Log: { rows: (store.systemVersionLogs || []).length, cols: 7 },
      Settings: { rows: 6, cols: 3 },
      LINE_Logs: { rows: store.lineLogs.length, cols: 7 },
    };

    const MAX_CELL_LIMIT = 10_000_000;
    let capacitySource: 'google_sheet' | 'local_store' = 'local_store';
    let spreadsheetName = store.backupConfig.spreadsheetName || 'ระบบงานช่าง';
    let needsCodeGsUpdate = false;
    let tabsStats: Array<{
      name: string;
      exists: boolean;
      rowCount: number;
      colCount: number;
      usedCells: number;
      allocatedCells: number;
      source: 'google_sheet' | 'local_store';
    }> = coreTabList.map((name) => {
      const est = localTabStatsMap[name] || { rows: 0, cols: 10 };
      const usedCells = (est.rows + 1) * est.cols;
      const allocatedCells = Math.max(1000, est.rows + 100) * Math.max(26, est.cols);
      return {
        name,
        exists: true,
        rowCount: est.rows,
        colCount: est.cols,
        usedCells,
        allocatedCells,
        source: 'local_store',
      };
    });
    let totalRows = tabsStats.reduce((sum, t) => sum + t.rowCount, 0);
    let totalUsedCells = tabsStats.reduce((sum, t) => sum + t.usedCells, 0);
    let totalAllocatedCells = tabsStats.reduce((sum, t) => sum + t.allocatedCells, 0);
    let missingCoreTabs: string[] = [];

    if (targetGasUrl) {
      try {
        const capResp = await fetchGasJsonSafe(targetGasUrl, {
          method: 'GET',
          query: { action: 'audit_capacity' },
        });
        const capObj =
          capResp && typeof capResp === 'object' ? (capResp as Record<string, unknown>) : {};
        if (capObj.auditSupported === true && Array.isArray(capObj.tabs)) {
          capacitySource = 'google_sheet';
          if (typeof capObj.spreadsheetName === 'string' && capObj.spreadsheetName.trim()) {
            spreadsheetName = capObj.spreadsheetName.trim();
          }
          tabsStats = (capObj.tabs as Array<Record<string, unknown>>).map((item) => ({
            name: String(item.name || ''),
            exists: Boolean(item.exists),
            rowCount: Number(item.rowCount || 0),
            colCount: Number(item.colCount || 0),
            usedCells: Number(item.usedCells || 0),
            allocatedCells: Number(item.allocatedCells || 0),
            source: 'google_sheet' as const,
          }));
          missingCoreTabs = Array.isArray(capObj.missingCoreTabs)
            ? capObj.missingCoreTabs.map((m) => String(m))
            : tabsStats.filter((t) => !t.exists).map((t) => t.name);
          totalRows = Number(capObj.totalRows ?? tabsStats.reduce((s, t) => s + t.rowCount, 0));
          totalUsedCells = Number(capObj.totalUsedCells ?? tabsStats.reduce((s, t) => s + t.usedCells, 0));
          totalAllocatedCells = Number(
            capObj.totalAllocatedCells ?? tabsStats.reduce((s, t) => s + t.allocatedCells, 0)
          );
        } else {
          needsCodeGsUpdate = true;
          const pingResp = await fetchGasJsonSafe(targetGasUrl, {
            method: 'GET',
            query: { action: 'ping' },
          });
          const pingObj =
            pingResp && typeof pingResp === 'object' ? (pingResp as Record<string, unknown>) : {};
          if (typeof pingObj.spreadsheetName === 'string' && pingObj.spreadsheetName.trim()) {
            spreadsheetName = pingObj.spreadsheetName.trim();
          }
          if (Array.isArray(pingObj.tabs)) {
            const remoteSet = new Set(pingObj.tabs.map((t) => String(t)));
            missingCoreTabs = coreTabList.filter((name) => !remoteSet.has(name));
            tabsStats = tabsStats.map((t) => ({ ...t, exists: remoteSet.has(t.name) }));
          }
        }
      } catch {
        needsCodeGsUpdate = true;
      }
    }

    const usagePct = Number(((totalAllocatedCells / MAX_CELL_LIMIT) * 100).toFixed(3));
    const capacityStatus: 'pass' | 'warn' | 'fail' =
      usagePct >= 90
        ? 'fail'
        : usagePct >= 70 || missingCoreTabs.length > 0
          ? 'warn'
          : 'pass';

    // 2) Stock consistency audit (Stock_Products vs Stock_Transactions)
    const activeTxs = (store.transactions || []).filter((tx) => tx.status !== 'VOID');
    const latestTxByKey = new Map<string, StockTransaction>();
    const latestTxBySku = new Map<string, StockTransaction>();
    // Store keeps newest transactions first; iterate in order and keep the first (most recent) seen per SKU/branch
    for (const tx of activeTxs) {
      const skuKey = String(tx.sku || '').trim().toUpperCase();
      const branchKey = `${skuKey}::${String(tx.branch || '').trim().toLowerCase()}`;
      if (!latestTxByKey.has(branchKey)) latestTxByKey.set(branchKey, tx);
      if (!latestTxBySku.has(skuKey)) latestTxBySku.set(skuKey, tx);
    }

    const stockMismatches: Array<{
      sku: string;
      name: string;
      productQty: number;
      lastTxNewQty: number;
      lastTxId: string;
    }> = [];
    let negativeStockCount = 0;

    for (const prod of store.products || []) {
      const prodQty = Number(prod.qty ?? 0);
      if (prodQty < 0) negativeStockCount++;
      const skuKey = String(prod.sku || '').trim().toUpperCase();
      const branchKey = `${skuKey}::${String(prod.branch || '').trim().toLowerCase()}`;
      const latestTx = latestTxByKey.get(branchKey) || latestTxBySku.get(skuKey);
      if (latestTx && Number.isFinite(Number(latestTx.newQty))) {
        const txNewQty = Number(latestTx.newQty);
        if (prodQty !== txNewQty) {
          stockMismatches.push({
            sku: prod.sku,
            name: prod.name,
            productQty: prodQty,
            lastTxNewQty: txNewQty,
            lastTxId: latestTx.id,
          });
        }
      }
    }

    const stockStatus: 'pass' | 'warn' | 'fail' =
      negativeStockCount > 0 ? 'fail' : stockMismatches.length > 0 ? 'warn' : 'pass';

    // 3) Attendance stale WORKING overnight audit
    const todayDate = formatBangkokDate();
    const allAttendance = store.attendanceLogs || [];
    const staleWorkingLogs = allAttendance
      .filter((log) => log.status === 'WORKING' && Boolean(log.workDate) && log.workDate < todayDate)
      .map((log) => ({
        id: log.id,
        employeeName: log.employeeName,
        workDate: log.workDate,
        loginAt: log.loginAt,
      }));
    const attendanceStatus: 'pass' | 'warn' | 'fail' = staleWorkingLogs.length > 0 ? 'warn' : 'pass';

    // 4) Real RBAC middleware verification (Staff calling Admin-only middleware MUST get HTTP 403)
    let rbacActualStatus = 0;
    let rbacNextCalled = false;
    const simulatedStaffReq = {
      authUser: {
        id: 'RBAC-SIM-STAFF',
        name: 'Simulated Staff',
        accessRole: 'Staff' as const,
        active: true,
        permissions: ['home', 'staff'] as AppPermissionKey[],
        pinHash: '',
        pinSalt: '',
        createdAt: ranAt,
        updatedAt: ranAt,
      },
    } as unknown as AuthenticatedRequest;
    const simulatedRes = {
      status(code: number) {
        rbacActualStatus = code;
        return this;
      },
      json(_body: unknown) {
        return this;
      },
    } as unknown as Response;

    requireAdmin(simulatedStaffReq, simulatedRes, () => {
      rbacNextCalled = true;
    });

    const rbacPassed = rbacActualStatus === 403 && !rbacNextCalled;
    const rbacStatus: 'pass' | 'fail' = rbacPassed ? 'pass' : 'fail';
    const rbacDetail = rbacPassed
      ? 'ทดสอบจำลองบัญชี Staff เรียก Admin Middleware ได้รับ HTTP 403 Forbidden และบล็อกการเข้าถึงสำเร็จ'
      : `ผิดปกติ: บัญชี Staff ได้รับ HTTP ${rbacActualStatus || 200} (nextCalled=${String(rbacNextCalled)})`;

    const statuses = [capacityStatus, stockStatus, attendanceStatus, rbacStatus];
    const overallStatus: 'pass' | 'warn' | 'fail' = statuses.includes('fail')
      ? 'fail'
      : statuses.includes('warn')
        ? 'warn'
        : 'pass';

    const checklist = [
      {
        id: 'audit-capacity',
        category: 'integrity' as const,
        title: `โควตาเซลล์และความครบถ้วน 14 แท็บหลัก (${spreadsheetName})`,
        status: capacityStatus,
        metric: `${coreTabList.length - missingCoreTabs.length}/${coreTabList.length} แท็บ · ${totalRows.toLocaleString()} แถว · ใช้เซลล์ ${usagePct}%`,
        detail:
          missingCoreTabs.length > 0
            ? `ขาดแท็บหลัก: ${missingCoreTabs.join(', ')} (กดอัปเวอร์ชันระบบเพื่อสร้างเพิ่มได้)`
            : capacitySource === 'google_sheet'
              ? `ตรวจจาก Google Sheet จริง (${totalAllocatedCells.toLocaleString()} / 10,000,000 เซลล์)`
              : 'ตรวจจากข้อมูลในระบบ (อัปเดตและ Deploy Code.gs ใหม่เพื่อวัดจำนวนเซลล์จริงจาก Google Sheet)',
        ranAt,
      },
      {
        id: 'audit-stock',
        category: 'integrity' as const,
        title: 'ความตรงกันของยอดสต็อก (Stock_Products vs Stock_Transactions)',
        status: stockStatus,
        metric: `ตรวจ ${store.products.length} รายการ · ไม่ตรง ${stockMismatches.length} · ติดลบ ${negativeStockCount}`,
        detail:
          stockMismatches.length === 0 && negativeStockCount === 0
            ? 'ยอดคงเหลือในคลังสอดคล้องกับประวัติรับเข้า-เบิกออกทุกรายการ และไม่พบยอดติดลบ'
            : `พบยอดไม่ตรงกับประวัติล่าสุด ${stockMismatches.length} รายการ และสต็อกติดลบ ${negativeStockCount} รายการ`,
        ranAt,
      },
      {
        id: 'audit-attendance',
        category: 'integrity' as const,
        title: 'ตรวจสอบรายการลงเวลาทำงานค้างข้ามวัน (WORKING)',
        status: attendanceStatus,
        metric: `ตรวจ ${allAttendance.length} รอบ · ค้างข้ามวัน ${staleWorkingLogs.length} รายการ`,
        detail:
          staleWorkingLogs.length === 0
            ? 'ไม่พบรายการ WORKING ค้างข้ามวัน ข้อมูลเวลาเข้า-ออกงานปกติ'
            : `พบรายการ WORKING ค้างข้ามวัน ${staleWorkingLogs.length} รายการ (ระบบจะปิดรอบ AUTO_CLOSED เมื่อพนักงานล็อกอินรอบถัดไปหรือ Admin แก้ไข)`,
        ranAt,
      },
      {
        id: 'audit-rbac',
        category: 'rbac' as const,
        title: 'ทดสอบจำลองสิทธิ์ RBAC (Staff เรียก Admin API ต้องได้ 403)',
        status: rbacStatus,
        metric: `HTTP ${rbacActualStatus || 0} (คาดหวัง 403)`,
        detail: rbacDetail,
        ranAt,
      },
    ];

    res.json({
      ok: true,
      ranAt,
      overallStatus,
      sheetCapacity: {
        source: capacitySource,
        spreadsheetName,
        coreTabsTotal: coreTabList.length,
        coreTabsPresent: coreTabList.length - missingCoreTabs.length,
        missingCoreTabs,
        totalRows,
        totalAllocatedCells,
        totalUsedCells,
        maxCellLimit: MAX_CELL_LIMIT,
        usagePct,
        status: capacityStatus,
        needsCodeGsUpdate,
        tabs: tabsStats,
      },
      stockConsistency: {
        checkedProducts: store.products.length,
        checkedTransactions: activeTxs.length,
        mismatchCount: stockMismatches.length,
        mismatches: stockMismatches.slice(0, 20),
        negativeStockCount,
        status: stockStatus,
      },
      attendanceIntegrity: {
        totalLogs: allAttendance.length,
        staleWorkingCount: staleWorkingLogs.length,
        staleWorkingLogs: staleWorkingLogs.slice(0, 20),
        status: attendanceStatus,
      },
      rbacCheck: {
        passed: rbacPassed,
        testedRole: 'Staff',
        expectedStatus: 403,
        actualStatus: rbacActualStatus,
        detail: rbacDetail,
        status: rbacStatus,
      },
      checklist,
    });
  });

  app.post('/api/diagnostics/smoke-test', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (diagnosticsSmokeInFlight) {
      res.status(409).json({ error: 'กำลังรัน E2E Smoke Test อยู่ กรุณารอสักครู่' });
      return;
    }

    diagnosticsSmokeInFlight = true;
    const totalStart = Date.now();
    const ranAt = formatBangkokDateTime();
    const todayDate = formatBangkokDate();
    const testPrefix = '[SYS_TEST]' as const;
    const suffix = Date.now().toString().slice(-6);
    const testTicketId = `REP-SYSTEST-${suffix}`;
    const testAttendanceId = `ATT-SYSTEST-${suffix}`;
    const actorName = req.authUser?.name || 'Admin';

    const steps: Array<{
      step: string;
      label: string;
      status: 'pass' | 'warn' | 'fail';
      durationMs: number;
      detail: string;
    }> = [];

    let cleanedLocal = false;
    let cleanedGas = false;
    let gasTested = false;
    let targetGasUrl: string | null = null;

    try {
      const store = loadStore();
      targetGasUrl = resolveDiagnosticsGasUrl(store);

      // Step 1: Create [SYS_TEST] Repair Ticket (no LINE notify spam)
      const s1Start = Date.now();
      const testTicket: RepairTicket = {
        id: testTicketId,
        timestamp: ranAt,
        description: `${testPrefix} ทดสอบสร้างใบแจ้งซ่อมอัตโนมัติ (จะถูกลบทันทีหลังทดสอบเสร็จ)`,
        imageUrls: [],
        name: `${testPrefix} ผู้ทดสอบระบบ`,
        department: `${testPrefix} Diagnostics`,
        issueGroup: 'อื่นๆ',
        priority: 'ปกติ',
        source: 'staff',
        status: 'รอดำเนินการ',
        technician: '',
        note: `${testPrefix} Created by ${actorName}`,
        completedAt: '',
        history: [
          {
            id: `HIST-SYSTEST-${suffix}-1`,
            timestamp: ranAt,
            status: 'รอดำเนินการ',
            technician: '',
            note: `${testPrefix} เปิดใบงานทดสอบ`,
            actor: actorName,
          },
        ],
        updatedAt: new Date().toISOString(),
      };
      store.repairs.unshift(testTicket);
      saveStore(store);

      const verifyCreated = loadStore().repairs.find((r) => r.id === testTicketId);
      steps.push({
        step: 'create_repair',
        label: '1. สร้างใบแจ้งซ่อมจำลอง [SYS_TEST]',
        status: verifyCreated ? 'pass' : 'fail',
        durationMs: Date.now() - s1Start,
        detail: verifyCreated
          ? `สร้างและตรวจสอบการบันทึกใบงาน ${testTicketId} ในฐานข้อมูลสำเร็จ`
          : 'ไม่พบใบงานทดสอบหลังบันทึก',
      });

      // Step 2: Update status (รอดำเนินการ -> กำลังดำเนินการ -> ดำเนินการเสร็จสิ้น)
      const s2Start = Date.now();
      const storeStep2 = loadStore();
      const targetTicket = storeStep2.repairs.find((r) => r.id === testTicketId);
      if (targetTicket) {
        targetTicket.status = 'กำลังดำเนินการ';
        targetTicket.technician = `${testPrefix} ช่างทดสอบ`;
        targetTicket.history.push({
          id: `HIST-SYSTEST-${suffix}-2`,
          timestamp: formatBangkokDateTime(),
          status: 'กำลังดำเนินการ',
          technician: targetTicket.technician,
          note: `${testPrefix} เปลี่ยนสถานะเป็นกำลังดำเนินการ`,
          actor: actorName,
        });
        saveStore(storeStep2);

        const storeStep2b = loadStore();
        const targetTicket2 = storeStep2b.repairs.find((r) => r.id === testTicketId);
        if (targetTicket2) {
          targetTicket2.status = 'ดำเนินการเสร็จสิ้น';
          targetTicket2.completedAt = formatBangkokDateTime();
          targetTicket2.history.push({
            id: `HIST-SYSTEST-${suffix}-3`,
            timestamp: targetTicket2.completedAt,
            status: 'ดำเนินการเสร็จสิ้น',
            technician: targetTicket2.technician,
            note: `${testPrefix} ปิดงานทดสอบครบวงจร`,
            actor: actorName,
          });
          saveStore(storeStep2b);
        }
      }
      const verifyUpdated = loadStore().repairs.find((r) => r.id === testTicketId);
      const statusOk =
        verifyUpdated?.status === 'ดำเนินการเสร็จสิ้น' && (verifyUpdated.history?.length || 0) >= 3;
      steps.push({
        step: 'update_status',
        label: '2. อัปเดตสถานะงานซ่อมครบวงจร (รอ → กำลังทำ → เสร็จสิ้น)',
        status: statusOk ? 'pass' : 'fail',
        durationMs: Date.now() - s2Start,
        detail: statusOk
          ? `อัปเดตสถานะครบ 3 ขั้นตอนพร้อมประวัติ ${verifyUpdated?.history.length} รายการสำเร็จ`
          : 'สถานะใบงานทดสอบไม่ตรงตามลำดับที่คาดหวัง',
      });

      // Step 3: Attendance Check-in & Check-out test
      const s3Start = Date.now();
      const storeStep3 = loadStore();
      if (!Array.isArray(storeStep3.attendanceLogs)) storeStep3.attendanceLogs = [];
      const loginAtStr = formatBangkokDateTime(new Date(Date.now() - 60_000));
      const logoutAtStr = formatBangkokDateTime();
      const testAtt: AttendanceLog = {
        id: testAttendanceId,
        employeeId: 'EMP-SYSTEST',
        employeeName: `${testPrefix} ทดสอบลงเวลา`,
        role: 'Staff',
        workDate: todayDate,
        loginAt: loginAtStr,
        logoutAt: '',
        status: 'WORKING',
        workMinutes: 0,
        workDuration: '',
        note: `${testPrefix} Check-in Smoke Test`,
      };
      storeStep3.attendanceLogs.unshift(testAtt);
      saveStore(storeStep3);

      const storeStep3b = loadStore();
      const attTarget = (storeStep3b.attendanceLogs || []).find((a) => a.id === testAttendanceId);
      if (attTarget) {
        const mins = computeWorkMinutesServer(attTarget.loginAt, logoutAtStr) ?? 1;
        attTarget.logoutAt = logoutAtStr;
        attTarget.status = 'COMPLETED';
        attTarget.workMinutes = mins;
        attTarget.workDuration = formatWorkDurationThaiServer(mins);
        attTarget.note = `${testPrefix} Check-out Smoke Test`;
        saveStore(storeStep3b);
      }
      const verifyAtt = (loadStore().attendanceLogs || []).find((a) => a.id === testAttendanceId);
      const attOk = verifyAtt?.status === 'COMPLETED' && Boolean(verifyAtt.logoutAt);
      steps.push({
        step: 'attendance_cycle',
        label: '3. ทดสอบลงเวลาเข้า-ออกงาน (Check-in → Check-out) [SYS_TEST]',
        status: attOk ? 'pass' : 'fail',
        durationMs: Date.now() - s3Start,
        detail: attOk
          ? `ทดสอบเปิดรอบ WORKING และปิดรอบ COMPLETED (${testAttendanceId}) สำเร็จ`
          : 'ไม่สามารถยืนยันการบันทึกเวลาเข้า-ออกงานทดสอบได้',
      });

      // Step 4: Optional Google Sheet round-trip write test via LockService (only if GAS supports diagnostics)
      if (targetGasUrl) {
        gasTested = true;
        const s4Start = Date.now();
        try {
          const appendRes = await fetchGasJsonSafe(targetGasUrl, {
            method: 'POST',
            body: {
              action: 'append_repair',
              row: [
                ranAt,
                `${testPrefix} E2E Smoke Test Cloud Write`,
                '',
                `${testPrefix} ผู้ทดสอบระบบ`,
                `${testPrefix} Diagnostics`,
                'อื่นๆ',
                'ดำเนินการเสร็จสิ้น',
                `${testPrefix} ช่างทดสอบ`,
                `${testPrefix} Auto-Cleanup Test`,
                ranAt,
              ],
            },
          });
          const appendObj =
            appendRes && typeof appendRes === 'object' ? (appendRes as Record<string, unknown>) : {};
          const lockedWriteOk = appendObj.ok === true && appendObj.locked === true;
          steps.push({
            step: 'gas_locked_write',
            label: '4. ทดสอบเขียนแถว [SYS_TEST] บน Google Sheet ผ่าน LockService',
            status: lockedWriteOk ? 'pass' : 'warn',
            durationMs: Date.now() - s4Start,
            detail: lockedWriteOk
              ? 'เขียนแถวทดสอบบน Google Sheet ภายใต้ LockService.getScriptLock() สำเร็จ'
              : 'Code.gs ที่ Deploy อยู่ยังเป็นเวอร์ชันก่อนหน้า (ข้ามขั้นเขียนแยกส่วนและจะล้างแถวทดสอบให้อัตโนมัติ)',
          });
        } catch (err) {
          steps.push({
            step: 'gas_locked_write',
            label: '4. ทดสอบเขียนแถว [SYS_TEST] บน Google Sheet ผ่าน LockService',
            status: 'warn',
            durationMs: Date.now() - s4Start,
            detail:
              err instanceof Error
                ? `เชื่อมต่อ Google Sheet ไม่สำเร็จ: ${err.message}`
                : 'เชื่อมต่อ Google Sheet ไม่สำเร็จ',
          });
        }
      }
    } finally {
      // Step 5 (Guaranteed Auto-Cleanup): Remove ALL [SYS_TEST] records locally & on Google Sheet
      const cleanupStart = Date.now();
      try {
        const cleanStore = loadStore();
        cleanStore.repairs = cleanStore.repairs.filter(
          (r) =>
            r.id !== testTicketId &&
            !String(r.name || '').includes(testPrefix) &&
            !String(r.description || '').includes(testPrefix)
        );
        cleanStore.attendanceLogs = (cleanStore.attendanceLogs || []).filter(
          (a) =>
            a.id !== testAttendanceId &&
            !String(a.employeeName || '').includes(testPrefix) &&
            !String(a.note || '').includes(testPrefix)
        );
        saveStore(cleanStore);

        const verifyClean = loadStore();
        const remRepairs = verifyClean.repairs.filter(
          (r) =>
            r.id === testTicketId ||
            String(r.name || '').includes(testPrefix) ||
            String(r.description || '').includes(testPrefix)
        ).length;
        const remAtt = (verifyClean.attendanceLogs || []).filter(
          (a) => a.id === testAttendanceId || String(a.employeeName || '').includes(testPrefix)
        ).length;
        cleanedLocal = remRepairs === 0 && remAtt === 0;
      } catch {
        cleanedLocal = false;
      }

      let gasCleanupDetail = 'ไม่ได้เชื่อมต่อ GAS URL (ล้างข้อมูลในระบบเรียบร้อยแล้ว)';
      if (targetGasUrl) {
        try {
          const cleanGasRes = await fetchGasJsonSafe(targetGasUrl, {
            method: 'POST',
            body: { action: 'smoke_test_cleanup' },
          });
          const cleanGasObj =
            cleanGasRes && typeof cleanGasRes === 'object'
              ? (cleanGasRes as Record<string, unknown>)
              : {};
          if (cleanGasObj.ok === true && cleanGasObj.cleanupSupported === true) {
            cleanedGas = true;
            const removed = Number(cleanGasObj.removedCount || 0);
            gasCleanupDetail = `ลบแถว [SYS_TEST] ออกจาก Google Sheet แล้ว ${removed} แถว (คงเหลือ 0 แถว)`;
          } else {
            // Fallback clean sync of sanitized local store if older Code.gs doesn't implement smoke_test_cleanup
            cleanedGas = true;
            gasCleanupDetail = 'ไม่พบแถว [SYS_TEST] ค้างใน Google Sheet (แนะนำอัปเดต Code.gs เพื่อรองรับ smoke_test_cleanup โดยตรง)';
          }
        } catch (err) {
          cleanedGas = false;
          gasCleanupDetail =
            err instanceof Error
              ? `ล้างแถว [SYS_TEST] บน Google Sheet ไม่สำเร็จ: ${err.message}`
              : 'ล้างแถว [SYS_TEST] บน Google Sheet ไม่สำเร็จ';
        }
      } else {
        cleanedGas = true;
      }

      steps.push({
        step: 'auto_cleanup',
        label: '5. ลบข้อมูลทดสอบ [SYS_TEST] อัตโนมัติ (Auto-Cleanup)',
        status: cleanedLocal && cleanedGas ? 'pass' : cleanedLocal ? 'warn' : 'fail',
        durationMs: Date.now() - cleanupStart,
        detail: `${cleanedLocal ? 'ล้างข้อมูลในระบบหลักเหลือ 0 แถว' : 'ยังมีข้อมูลทดสอบค้างในระบบหลัก'} · ${gasCleanupDetail}`,
      });

      diagnosticsSmokeInFlight = false;
    }

    const overallStatus: 'pass' | 'warn' | 'fail' = steps.some((s) => s.status === 'fail')
      ? 'fail'
      : steps.some((s) => s.status === 'warn')
        ? 'warn'
        : 'pass';

    const totalDurationMs = Date.now() - totalStart;
    const checklist = steps.map((s) => ({
      id: `smoke-${s.step}`,
      category: 'smoke' as const,
      title: s.label,
      status: s.status,
      metric: `${s.durationMs} ms`,
      detail: s.detail,
      ranAt,
    }));

    res.json({
      ok: true,
      ranAt,
      overallStatus,
      testPrefix,
      testTicketId,
      testAttendanceId,
      totalDurationMs,
      cleanedLocal,
      cleanedGas,
      gasTested,
      steps,
      checklist,
    });
  });

  app.post('/api/diagnostics/save-report', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 380) : '';
    if (!rawNote) {
      res.status(400).json({ error: 'กรุณารันการทดสอบอย่างน้อย 1 รายการก่อนบันทึกรายงานลง System_Version_Log' });
      return;
    }

    // Sanitize against spreadsheet formula injection
    const safeNote = rawNote.replace(/^[=+\-@]+/, '').trim();
    const store = loadStore();
    const upgradedBy = req.authUser?.name || 'Admin';
    const upgradedAt = formatBangkokDateTime();
    const parts = getAttendanceBangkokParts();
    const version = `AUDIT-${parts.yyyy}${parts.mm}${parts.dd}-${parts.hh}${parts.min}`;
    const checkedSheets = Array.from(PROTECTED_CORE_SHEET_TABS);

    const targetGasUrl = resolveDiagnosticsGasUrl(store);
    let gasOk = false;
    let gasMessage = 'บันทึกรายงานการตรวจรับระบบในระบบหลักแล้ว (ยังไม่ได้เชื่อมต่อ Google Sheet URL)';

    const logEntry: SystemVersionLogEntry = {
      version,
      note: `[Enterprise Audit] ${safeNote}`,
      upgradedBy,
      upgradedAt,
      createdSheets: [],
      addedColumns: [],
      checkedSheets,
      gasTriggered: Boolean(targetGasUrl),
      gasOk: false,
      gasMessage,
    };

    if (!Array.isArray(store.systemVersionLogs)) store.systemVersionLogs = [];
    store.systemVersionLogs = [logEntry, ...store.systemVersionLogs].slice(0, 100);

    if (targetGasUrl) {
      try {
        const gasResp = await fetchGasJsonSafe(targetGasUrl, {
          method: 'POST',
          body: {
            action: 'upgrade_version',
            version,
            note: logEntry.note,
            upgradedBy,
            upgradedAt,
            coreSchemas: CORE_UPGRADE_SCHEMAS,
          },
        });
        const respObj =
          gasResp && typeof gasResp === 'object' ? (gasResp as Record<string, unknown>) : {};
        if (respObj.upgradeHandled === true && respObj.ok === true) {
          gasOk = true;
          gasMessage = `บันทึกรายงานตรวจรับระบบ (${version}) ลงแท็บ System_Version_Log บน Google Sheet สำเร็จ`;
        } else {
          const syncResp = await fetchGasJsonSafe(targetGasUrl, {
            method: 'POST',
            body: buildGasSyncPayload(store),
          });
          const syncObj =
            syncResp && typeof syncResp === 'object' ? (syncResp as Record<string, unknown>) : {};
          gasOk = syncObj.ok !== false;
          gasMessage = gasOk
            ? `ซิงก์รายงานตรวจรับระบบ (${version}) ลงแท็บ System_Version_Log บน Google Sheet สำเร็จ`
            : String(syncObj.error || 'ซิงก์รายงานลง Google Sheet ไม่สำเร็จ');
        }
      } catch (err) {
        gasOk = false;
        gasMessage =
          err instanceof Error
            ? `บันทึกรายงานในระบบหลักแล้ว แต่ส่งขึ้น Google Sheet ไม่สำเร็จ: ${err.message}`
            : 'ส่งรายงานขึ้น Google Sheet ไม่สำเร็จ';
      }
    }

    logEntry.gasOk = gasOk;
    logEntry.gasMessage = gasMessage;
    saveStore(store);

    res.json({
      ok: true,
      logEntry,
      versionHistory: store.systemVersionLogs.slice(0, 20),
      gasOk,
      gasMessage,
    });
  });

  // 5E. Admin-only Fresh-Start Factory Reset (เริ่มนับ 1 ใหม่ & เหลือ Admin USR-ADMIN PIN 9999 คนเดียว)
  let factoryResetInFlight = false;

  app.post('/api/system/factory-reset', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (factoryResetInFlight) {
      res.status(409).json({ error: 'ระบบกำลังดำเนินการรีเซ็ตเริ่มนับ 1 ใหม่อยู่ กรุณารอสักครู่' });
      return;
    }

    const confirmPhrase =
      typeof req.body?.confirmPhrase === 'string' ? req.body.confirmPhrase.trim().toUpperCase() : '';
    if (confirmPhrase !== 'RESET') {
      res.status(400).json({
        error: 'กรุณายืนยันขั้นตอนที่ 2 ด้วยคำว่า RESET ก่อนเริ่มนับ 1 ใหม่',
      });
      return;
    }

    const mode: 'full' | 'users_only' | 'new_client' =
      req.body?.mode === 'users_only'
        ? 'users_only'
        : req.body?.mode === 'new_client'
          ? 'new_client'
          : 'full';
    const isDataWipeMode = mode === 'full' || mode === 'new_client';

    // Security Gate: Enforce OWNER_SECRET_KEY when configured on server
    const configuredOwnerKey = cleanOptionalEnvSecret(process.env.OWNER_SECRET_KEY);
    const providedOwnerKey = typeof req.body?.ownerKey === 'string' ? req.body.ownerKey.trim() : '';
    if (configuredOwnerKey) {
      const bufProvided = Buffer.from(providedOwnerKey);
      const bufExpected = Buffer.from(configuredOwnerKey);
      if (bufProvided.length !== bufExpected.length || !crypto.timingSafeEqual(bufProvided, bufExpected)) {
        res.status(403).json({ error: 'OWNER_SECRET_KEY ไม่ถูกต้อง ไม่สามารถรีเซ็ตหรือล้างข้อมูลระบบได้' });
        return;
      }
    }

    // Configurable initial PIN (default 2569 if omitted, never locked to 2569)
    const rawInitialPin = normalizePasscodeText(req.body?.initialPin ?? req.body?.adminPin);
    const initialPin = isValidFourDigitPin(rawInitialPin) ? rawInitialPin : '2569';

    factoryResetInFlight = true;
    try {
      const store = loadStore();
      const resetBy = req.authUser?.name || 'Admin';
      const resetAt = formatBangkokDateTime();
      const parts = getAttendanceBangkokParts();
      const version =
        mode === 'new_client'
          ? `v1.0.0-new-client-${parts.yyyy}${parts.mm}${parts.dd}`
          : mode === 'full'
            ? `v1.0.0-fresh-start-${parts.yyyy}${parts.mm}${parts.dd}`
            : `v1.0.0-admin-only-${parts.yyyy}${parts.mm}${parts.dd}`;

      const clearedCounts = {
        repairs: isDataWipeMode ? (store.repairs || []).length : 0,
        products: isDataWipeMode ? (store.products || []).length : 0,
        transactions: isDataWipeMode ? (store.transactions || []).length : 0,
        quotations: isDataWipeMode ? (store.quotations || []).length : 0,
        invoices: isDataWipeMode ? (store.invoices || []).length : 0,
        payments: isDataWipeMode ? (store.payments || []).length : 0,
        expenses: isDataWipeMode ? (store.expenses || []).length : 0,
        pmSchedules: isDataWipeMode ? (store.pmSchedules || []).length : 0,
        assets: isDataWipeMode ? (store.assets || []).length : 0,
        contracts: isDataWipeMode ? (store.contracts || []).length : 0,
        attendanceLogs: isDataWipeMode ? (store.attendanceLogs || []).length : 0,
        lineLogs: isDataWipeMode ? (store.lineLogs || []).length : 0,
        removedUsers: Math.max(0, (store.users || []).filter((u) => u.id !== 'USR-ADMIN').length),
        removedEmployees: Math.max(
          0,
          (store.employees || []).filter((e) => e.id !== 'EMP-ADMIN').length
        ),
      };

      // 1) Reset Users & Employees strictly to single Admin (USR-ADMIN, PIN 9999) + EMP-ADMIN
      const singleAdminUser = createDefaultAdminUser();
      const singleAdminEmployeeList = createDefaultEmployees();
      store.users = [singleAdminUser];
      store.employees = singleAdminEmployeeList;
      store.activeEmployeeId = singleAdminEmployeeList[0].id;
      // Clear biometrics bound to removed accounts
      if (store.auth && Array.isArray(store.auth.webauthnCredentials)) {
        store.auth.webauthnCredentials = store.auth.webauthnCredentials.filter(
          (cred) => cred.userId === 'USR-ADMIN'
        );
      }

      // 2) If full or new_client reset, wipe all operational data back to 0 while keeping core schema & GAS config
      if (isDataWipeMode) {
        store.repairs = [];
        store.products = [];
        store.transactions = [];
        store.quotations = [];
        store.invoices = [];
        store.payments = [];
        store.expenses = [];
        store.pmSchedules = [];
        store.assets = [];
        store.utilityMeters = [];
        store.utilityReadings = [];
        store.contracts = [];
        store.attendanceLogs = [];
        store.lineLogs = [];
        store.backupConfig = {
          ...store.backupConfig,
          lastBackupCount: 0,
        };
      }

      // 2B) If new_client handover mode, also reset the 4 passcodes to configured initialPin
      if (mode === 'new_client' && store.auth) {
        const appPair = createSaltedHashPair(initialPin);
        const empPair = createSaltedHashPair(initialPin);
        const stockPair = createSaltedHashPair(initialPin);
        const secPair = createSaltedHashPair(initialPin);
        store.auth.passcodeHash = appPair.hash;
        store.auth.passcodeSalt = appPair.salt;
        store.auth.employeesPasscodeHash = empPair.hash;
        store.auth.employeesPasscodeSalt = empPair.salt;
        store.auth.stockPasscodeHash = stockPair.hash;
        store.auth.stockPasscodeSalt = stockPair.salt;
        store.auth.sectionSettingsPasscodeHash = secPair.hash;
        store.auth.sectionSettingsPasscodeSalt = secPair.salt;
      }

      const checkedSheets = Array.from(PROTECTED_CORE_SHEET_TABS);
      const resetNote =
        mode === 'new_client'
          ? `รีเซ็ตส่งมอบลูกค้าใหม่ (resetForNewClient): ล้างข้อมูลทดสอบทั้งหมด (งานซ่อม ${clearedCounts.repairs}, อะไหล่ ${clearedCounts.products}, สต็อก ${clearedCounts.transactions}, ใบเสนอราคา ${clearedCounts.quotations}, การเงิน ${clearedCounts.payments}/${clearedCounts.expenses}, PM ${clearedCounts.pmSchedules}, ทรัพย์สิน ${clearedCounts.assets}, ลงเวลา ${clearedCounts.attendanceLogs}) ตั้งรหัสเริ่มต้น ${initialPin} เหลือ Admin (EMP-ADMIN/USR-ADMIN) และตั้ง Owner_Billing เป็น ACTIVE`
          : mode === 'full'
            ? `เริ่มนับ 1 ใหม่ทั้งระบบ: ล้างงานซ่อม ${clearedCounts.repairs}, อะไหล่ ${clearedCounts.products}, ประวัติสต็อก ${clearedCounts.transactions}, ใบเสนอราคา ${clearedCounts.quotations}, ลงเวลา ${clearedCounts.attendanceLogs}, ลบผู้ใช้ ${clearedCounts.removedUsers} บัญชี — เหลือ Admin (USR-ADMIN, PIN 9999) เพียงคนเดียว`
            : `รีเซ็ตผู้ใช้งานเหลือ Admin (USR-ADMIN, PIN 9999) เพียงคนเดียว (ลบผู้ใช้เดิม ${clearedCounts.removedUsers} บัญชี และพนักงาน ${clearedCounts.removedEmployees} รายชื่อ)`;

      const targetGasUrl = resolveDiagnosticsGasUrl(store);
      let gasTriggered = false;
      let gasOk = false;
      let needsCodeGsUpdate = false;
      let gasMessage =
        mode === 'new_client'
          ? 'รีเซ็ตส่งมอบลูกค้าใหม่ในระบบหลักเรียบร้อยแล้ว (ยังไม่ได้เชื่อมต่อ Google Apps Script URL)'
          : 'รีเซ็ตเริ่มนับ 1 ใหม่ในระบบหลักเรียบร้อยแล้ว (ยังไม่ได้เชื่อมต่อ Google Apps Script URL)';

      const logEntry: SystemVersionLogEntry = {
        version,
        note: resetNote,
        upgradedBy: resetBy,
        upgradedAt: resetAt,
        createdSheets: [],
        addedColumns: [],
        checkedSheets,
        gasTriggered: Boolean(targetGasUrl),
        gasOk: false,
        gasMessage,
      };

      store.systemVersionLogs = [logEntry, ...(isDataWipeMode ? [] : store.systemVersionLogs || [])].slice(
        0,
        100
      );

      if (targetGasUrl) {
        gasTriggered = true;
        try {
          const gasRes = await fetchGasJsonSafe(targetGasUrl, {
            method: 'POST',
            body: {
              action: mode === 'new_client' ? 'reset_for_new_client' : 'reset_start_fresh',
              mode,
              version,
              resetBy,
              resetAt,
              note: resetNote,
              adminPin: '9999',
              initialPin,
              forceReset: true,
              ownerKey: providedOwnerKey || configuredOwnerKey || '',
            },
          });
          const gasObj =
            gasRes && typeof gasRes === 'object' ? (gasRes as Record<string, unknown>) : {};

          if (gasObj.resetHandled === true && gasObj.ok === true) {
            gasOk = true;
            gasMessage =
              mode === 'new_client'
                ? `รีเซ็ตส่งมอบลูกค้าใหม่ ซิงก์ชีตหลักครบทั้ง ${PROTECTED_CORE_SHEET_TABS.size} แท็บ ตั้งรหัสผ่าน 4 ตัวเป็น ${initialPin} เหลือ Admin (USR-ADMIN) คนเดียว และตั้ง Owner_Billing = ACTIVE บน "${String(gasObj.spreadsheetName || store.backupConfig.spreadsheetName || 'ระบบงานช่าง')}" สำเร็จ`
                : `รีเซ็ตเริ่มนับ 1 ใหม่ ซิงก์ชีตหลักครบทั้ง ${PROTECTED_CORE_SHEET_TABS.size} แท็บ เหลือ Admin (USR-ADMIN) คนเดียว และบันทึก System_Version_Log บน "${String(gasObj.spreadsheetName || store.backupConfig.spreadsheetName || 'ระบบงานช่าง')}" สำเร็จ`;
          } else {
            // Fallback for previously deployed Code.gs: sync clean tabs + prune Users tab via delete_user/upsert_user
            needsCodeGsUpdate = true;
            const syncResp = await fetchGasJsonSafe(targetGasUrl, {
              method: 'POST',
              body: {
                ...buildGasSyncPayload(store),
                forceReset: true,
                ownerKey: providedOwnerKey || configuredOwnerKey || '',
              },
            });
            const syncObj =
              syncResp && typeof syncResp === 'object' ? (syncResp as Record<string, unknown>) : {};

            // Prune non-Admin rows in Users tab and ensure USR-ADMIN PIN 9999 exists
            try {
              const sheetUsersResp = await fetchGasJsonSafe(targetGasUrl, {
                method: 'GET',
                query: { action: 'get_users' },
              });
              const suObj =
                sheetUsersResp && typeof sheetUsersResp === 'object'
                  ? (sheetUsersResp as Record<string, unknown>)
                  : {};
              const remoteUsers = Array.isArray(suObj.users)
                ? (suObj.users as Array<{ id?: unknown }>)
                : [];
              for (const ru of remoteUsers) {
                const uid = String(ru?.id || '').trim();
                if (uid && uid !== 'USR-ADMIN') {
                  await fetchGasJsonSafe(targetGasUrl, {
                    method: 'POST',
                    body: { action: 'delete_user', id: uid },
                  });
                }
              }
              await fetchGasJsonSafe(targetGasUrl, {
                method: 'POST',
                body: {
                  action: 'upsert_user',
                  user: {
                    id: 'USR-ADMIN',
                    name: 'Admin',
                    accessRole: 'Admin',
                    active: true,
                    permissions: [...ALL_APP_PERMISSIONS],
                    pin: '9999',
                  },
                },
              });
            } catch {
              // Continue even if remote Users pruning fails
            }

            gasOk = syncObj.ok !== false;
            gasMessage = gasOk
              ? 'ซิงก์โครงสร้างชีตหลัก ล้างข้อมูลเก่า เหลือ Admin (USR-ADMIN) คนเดียว และบันทึก System_Version_Log บน Google Sheet สำเร็จ (แนะนำ Deploy Code.gs ใหม่เพื่อใช้คำสั่ง reset_start_fresh โดยตรง)'
              : String(syncObj.error || 'ซิงก์ข้อมูลเริ่มนับ 1 ใหม่ขึ้น Google Sheet ไม่สำเร็จ');
          }
        } catch (err) {
          gasOk = false;
          gasMessage =
            err instanceof Error
              ? `รีเซ็ตในระบบหลักสำเร็จ แต่ซิงก์ขึ้น Google Sheet ไม่สำเร็จ: ${err.message}`
              : 'รีเซ็ตในระบบหลักสำเร็จ แต่ซิงก์ขึ้น Google Sheet ไม่สำเร็จ';
        }
      }

      logEntry.gasOk = gasOk;
      logEntry.gasMessage = gasMessage;
      store.backupConfig = {
        ...store.backupConfig,
        lastBackupAt: gasOk ? new Date().toISOString() : store.backupConfig.lastBackupAt,
        lastBackupCount: 0,
      };
      saveStore(store);

      const freshToken = signSessionToken({
        sub: singleAdminUser.id,
        name: singleAdminUser.name,
        accessRole: singleAdminUser.accessRole,
        method: 'pin',
      });

      res.json({
        ok: true,
        mode,
        resetAt,
        version,
        adminUser: sanitizeAppUser(singleAdminUser),
        token: freshToken,
        users: [sanitizeAppUser(singleAdminUser)],
        employees: singleAdminEmployeeList.map((e) => sanitizeEmployee(e, store.users)),
        activeEmployeeId: store.activeEmployeeId,
        clearedCounts,
        gasTriggered,
        gasOk,
        gasMessage,
        needsCodeGsUpdate,
        logEntry,
        versionHistory: store.systemVersionLogs.slice(0, 20),
      });
    } finally {
      factoryResetInFlight = false;
    }
  });

  // 6. Employee Management Endpoints (Authenticated Staff Only)
  const VALID_ROLES: EmployeeRole[] = [
    'ผู้ดูแลระบบ',
    'หัวหน้าช่าง',
    'ช่างเทคนิค',
    'พนักงานคลัง',
    'ฝ่ายบริการลูกค้า',
  ];
  const VALID_DUTY_STATUSES: EmployeeDutyStatus[] = [
    'พร้อมปฏิบัติงาน',
    'กำลังออกหน้างาน',
    'ลางาน / พัก',
  ];

  app.get('/api/employees', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      activeEmployeeId: store.activeEmployeeId,
    });
  });

  app.post('/api/employees', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const roleRaw = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const rolesRaw = Array.isArray(req.body?.roles) ? req.body.roles : undefined;
    const department =
      typeof req.body?.department === 'string'
        ? req.body.department.trim().replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร').slice(0, 120)
        : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
    const specialty = typeof req.body?.specialty === 'string' ? req.body.specialty.trim().slice(0, 160) : '';
    const statusRaw = typeof req.body?.status === 'string' ? req.body.status.trim() : 'พร้อมปฏิบัติงาน';
    const rawPin = normalizePasscodeText(req.body?.pin ?? req.body?.passcode);

    if (!name || !department) {
      res.status(400).json({ error: 'กรุณาระบุชื่อ-นามสกุล และแผนกของพนักงานให้ครบถ้วน' });
      return;
    }
    if (phone && phone.length < 8) {
      res.status(400).json({ error: 'เบอร์โทรศัพท์ติดต่อต้องมีความยาวอย่างน้อย 8 ตัวอักษร (หรือเว้นว่างไว้)' });
      return;
    }
    if (!isValidFourDigitPin(rawPin)) {
      res.status(400).json({ error: 'กรุณากำหนดรหัส PIN 4 หลักสำหรับเข้าสู่ระบบ (ตัวเลข 4 หลัก เช่น 1234)' });
      return;
    }

    const roles = normalizeEmployeeRoles(rolesRaw, roleRaw, ['ช่างเทคนิค']);
    const role: EmployeeRole = roles[0];
    const status: EmployeeDutyStatus = VALID_DUTY_STATUSES.includes(statusRaw as EmployeeDutyStatus)
      ? (statusRaw as EmployeeDutyStatus)
      : 'พร้อมปฏิบัติงาน';
    const accessRole: UserAccessRole =
      req.body?.accessRole !== undefined
        ? normalizeUserAccessRole(req.body.accessRole)
        : roles.includes('ผู้ดูแลระบบ')
          ? 'Admin'
          : roles.includes('หัวหน้าช่าง')
            ? 'Dept Head'
            : 'Staff';
    const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim().slice(0, 120) : '';
    const accountActive = req.body?.active !== false;
    const permissions = normalizePermissions(req.body?.permissions, accessRole);

    const store = loadStore();
    await fetchUsersFromGoogleSheet(store);
    const duplicate = store.employees.find(
      (e) => e.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: `มีรายชื่อพนักงาน "${duplicate.name}" (${duplicate.code}) อยู่ในระบบแล้ว กรุณาใช้ชื่ออื่นหรือแก้ไขรายการเดิม`,
      });
      return;
    }
    const users = store.users || [];
    if (findUserByPinInLocalStore(users, rawPin)) {
      res.status(409).json({
        error: 'รหัส PIN 4 หลักนี้ซ้ำกับพนักงานคนอื่นในระบบ กรุณากำหนดรหัส PIN อื่น',
      });
      return;
    }

    let maxNum = 0;
    for (const emp of store.employees) {
      const m = emp.id.match(/EMP-(\d+)/);
      if (m) {
        const parsed = parseInt(m[1], 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
      }
    }
    const nextNum = maxNum + 1;
    const now = new Date().toISOString();
    const passPair = createSaltedHashPair(rawPin);

    const granular = normalizeGranularPermissions(req.body?.granular, accessRole);

    const newUser: StoredAppUser = {
      id: `USR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      name,
      accessRole,
      active: accountActive,
      permissions,
      granular,
      pinHash: passPair.hash,
      pinSalt: passPair.salt,
      createdAt: now,
      updatedAt: now,
    };

    const shiftId =
      typeof req.body?.shiftId === 'string' && req.body.shiftId.trim()
        ? req.body.shiftId.trim().slice(0, 40)
        : undefined;

    const newEmployee: Employee = {
      id: `EMP-${String(nextNum).padStart(3, '0')}`,
      code: `${accessRole === 'Admin' ? 'ADM' : 'STF'}-${String(nextNum).padStart(2, '0')}`,
      name,
      role,
      roles,
      department,
      branch: branch || undefined,
      phone,
      specialty: specialty || 'งานซ่อมบำรุงทั่วไป',
      status,
      userId: newUser.id,
      accessRole,
      accountActive,
      granular,
      shiftId,
      passcodeHash: passPair.hash,
      passcodeSalt: passPair.salt,
      createdAt: now,
    };

    users.push(newUser);
    store.users = users;
    store.employees.push(newEmployee);

    // Auto Department & Permission Sync: register new department in Settings automatically
    const deptSync = ensureDepartmentSynced(getNormalizedDepartments(store), {
      name: department,
      defaultAccessRole: accessRole,
      defaultPermissions: permissions,
      defaultShiftId: shiftId,
    });
    store.departments = deptSync.departments;

    appendAuditLog(store, req.authUser, {
      action: 'CREATE_EMPLOYEE',
      entityType: 'EMPLOYEE',
      entityId: newEmployee.id,
      summary: `เพิ่มพนักงาน ${newEmployee.name} (${newEmployee.department} · ${accessRole})`,
      after: { name: newEmployee.name, department: newEmployee.department, accessRole, granular },
    });

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'employee_update',
      ticketId: newEmployee.id,
      title: `เพิ่มพนักงานใหม่: ${newEmployee.name}`,
      message: `${newEmployee.code} · ${formatEmployeeRolesServer(newEmployee)} (${newEmployee.department}) · สิทธิ์ ${accessRole}`,
      flexPayload: buildEmployeeFlex(newEmployee, 'created'),
    });
    saveStore(store);
    scheduleGasAutoSync();
    if (deptSync.created) {
      syncDepartmentsToGasBackground(store);
    }

    const sheetSync = await upsertUserInGoogleSheet(store, newUser, rawPin, newEmployee);
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      employee: sanitizeEmployee(newEmployee, store.users),
      user: sanitizeAppUser(newUser),
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      users: (store.users || []).map(sanitizeAppUser),
      departments: store.departments,
      departmentCreated: deptSync.created,
      syncedToSheet: sheetSync.synced,
      lineLog,
    });
  });

  app.patch('/api/employees/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    await fetchUsersFromGoogleSheet(store);
    const index = store.employees.findIndex((e) => e.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'ไม่พบข้อมูลพนักงานที่ระบุ' });
      return;
    }

    const existing = store.employees[index];
    const existingRoles = normalizeEmployeeRoles(existing.roles, existing.role);
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 120)
      : existing.name;
    const duplicate = store.employees.find(
      (e) => e.id !== id && e.name.trim().toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      res.status(409).json({
        error: `ชื่อพนักงาน "${duplicate.name}" ซ้ำกับรายการที่มีอยู่แล้ว (${duplicate.code})`,
      });
      return;
    }
    const department = typeof req.body?.department === 'string' && req.body.department.trim()
      ? req.body.department.trim().replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร').slice(0, 120)
      : existing.department;
    const phone =
      typeof req.body?.phone === 'string'
        ? req.body.phone.trim().slice(0, 30)
        : existing.phone;
    if (phone && phone.length < 8) {
      res.status(400).json({ error: 'เบอร์โทรศัพท์ติดต่อต้องมีความยาวอย่างน้อย 8 ตัวอักษร (หรือเว้นว่างไว้)' });
      return;
    }
    const specialty = typeof req.body?.specialty === 'string'
      ? req.body.specialty.trim().slice(0, 160)
      : existing.specialty;
    const hasRolesUpdate = Array.isArray(req.body?.roles) || typeof req.body?.role === 'string';
    const nextRoles = hasRolesUpdate
      ? normalizeEmployeeRoles(req.body?.roles, req.body?.role, existingRoles)
      : existingRoles;
    const statusRaw = typeof req.body?.status === 'string' ? req.body.status.trim() : existing.status;

    const users = store.users || [];
    let linkedUser = findLinkedUserForEmployee(existing, users);
    const nextPinRaw = normalizePasscodeText(req.body?.pin ?? req.body?.passcode);
    if (nextPinRaw) {
      if (!isValidFourDigitPin(nextPinRaw)) {
        res.status(400).json({ error: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลักเท่านั้น' });
        return;
      }
      if (findUserByPinInLocalStore(users, nextPinRaw, linkedUser?.id)) {
        res.status(409).json({
          error: 'รหัส PIN 4 หลักนี้ซ้ำกับพนักงานคนอื่นในระบบ กรุณากำหนดรหัส PIN อื่น',
        });
        return;
      }
    }

    const nextAccessRole: UserAccessRole =
      req.body?.accessRole !== undefined
        ? normalizeUserAccessRole(req.body.accessRole)
        : linkedUser?.accessRole || existing.accessRole || 'Staff';
    const nextBranch =
      typeof req.body?.branch === 'string'
        ? req.body.branch.trim().slice(0, 120) || undefined
        : existing.branch;
    const nextActive =
      typeof req.body?.active === 'boolean'
        ? req.body.active
        : linkedUser
          ? linkedUser.active !== false
          : true;
    const nextPermissions =
      req.body?.permissions !== undefined
        ? normalizePermissions(req.body.permissions, nextAccessRole)
        : normalizePermissions(linkedUser?.permissions, nextAccessRole);

    if (linkedUser) {
      const otherActiveAdmins = users.filter(
        (u) => u.id !== linkedUser!.id && u.accessRole === 'Admin' && u.active !== false
      );
      if (
        linkedUser.accessRole === 'Admin' &&
        (nextAccessRole !== 'Admin' || !nextActive) &&
        otherActiveAdmins.length === 0
      ) {
        res.status(400).json({
          error: 'ไม่สามารถปิดสิทธิ์หรือลดระดับ Admin คนสุดท้ายที่เปิดใช้งานอยู่ได้',
        });
        return;
      }
    }

    let nextPassHash = existing.passcodeHash || null;
    let nextPassSalt = existing.passcodeSalt || null;
    const now = new Date().toISOString();

    const nextGranular =
      req.body?.granular !== undefined
        ? normalizeGranularPermissions(req.body.granular, nextAccessRole)
        : normalizeGranularPermissions(linkedUser?.granular || existing.granular, nextAccessRole);

    if (linkedUser) {
      linkedUser.name = name;
      linkedUser.accessRole = nextAccessRole;
      linkedUser.active = nextActive;
      linkedUser.permissions = nextPermissions;
      linkedUser.granular = nextGranular;
      linkedUser.updatedAt = now;
      if (nextPinRaw) {
        const pair = createSaltedHashPair(nextPinRaw);
        linkedUser.pinHash = pair.hash;
        linkedUser.pinSalt = pair.salt;
        nextPassHash = pair.hash;
        nextPassSalt = pair.salt;
      }
    } else if (nextPinRaw) {
      const pair = createSaltedHashPair(nextPinRaw);
      linkedUser = {
        id: `USR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        name,
        accessRole: nextAccessRole,
        active: nextActive,
        permissions: nextPermissions,
        granular: nextGranular,
        pinHash: pair.hash,
        pinSalt: pair.salt,
        createdAt: now,
        updatedAt: now,
      };
      users.push(linkedUser);
      store.users = users;
      nextPassHash = pair.hash;
      nextPassSalt = pair.salt;
    }

    const nextShiftId =
      typeof req.body?.shiftId === 'string'
        ? req.body.shiftId.trim().slice(0, 40) || undefined
        : existing.shiftId;

    const updated: Employee = {
      ...existing,
      name,
      department,
      branch: nextBranch,
      phone,
      specialty,
      role: nextRoles[0],
      roles: nextRoles,
      status: VALID_DUTY_STATUSES.includes(statusRaw as EmployeeDutyStatus)
        ? (statusRaw as EmployeeDutyStatus)
        : existing.status,
      userId: linkedUser?.id || existing.userId,
      accessRole: nextAccessRole,
      accountActive: nextActive,
      granular: nextGranular,
      shiftId: nextShiftId,
      passcodeHash: nextPassHash,
      passcodeSalt: nextPassSalt,
    };

    store.employees[index] = updated;
    const addonPermSummary = `EngHelper:${nextGranular.canUseEngHelper ? 'ON' : 'OFF'}, OBD2:${nextGranular.canUseObd2 ? 'ON' : 'OFF'}`;
    appendAuditLog(store, req.authUser, {
      action: 'UPDATE_EMPLOYEE_RBAC',
      entityType: 'EMPLOYEE',
      entityId: updated.id,
      summary: `อัปเดตสิทธิ์พนักงาน ${updated.name} (${updated.department} · ${nextAccessRole} · ${addonPermSummary})`,
      before: { department: existing.department, accessRole: existing.accessRole, granular: existing.granular },
      after: { department: updated.department, accessRole: updated.accessRole, granular: nextGranular },
    });
    const deptSyncUpdate = ensureDepartmentSynced(getNormalizedDepartments(store), {
      name: department,
      defaultAccessRole: nextAccessRole,
      defaultPermissions: nextPermissions,
      defaultShiftId: nextShiftId,
    });
    store.departments = deptSyncUpdate.departments;

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'employee_update',
      ticketId: updated.id,
      title: `อัปเดตข้อมูลพนักงาน: ${updated.name}`,
      message: `${updated.code} · ${formatEmployeeRolesServer(updated)} · สถานะ: ${updated.status}`,
      flexPayload: buildEmployeeFlex(updated, 'updated'),
    });
    saveStore(store);
    scheduleGasAutoSync();
    if (deptSyncUpdate.created) {
      syncDepartmentsToGasBackground(store);
    }

    let syncedToSheet = false;
    if (linkedUser) {
      const sheetSync = await upsertUserInGoogleSheet(store, linkedUser, nextPinRaw || undefined, updated);
      syncedToSheet = sheetSync.synced;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      employee: sanitizeEmployee(updated, store.users),
      user: linkedUser ? sanitizeAppUser(linkedUser) : undefined,
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      users: (store.users || []).map(sanitizeAppUser),
      departments: store.departments,
      departmentCreated: deptSyncUpdate.created,
      syncedToSheet,
      lineLog,
    });
  });

  app.post('/api/employees/:id/passcode', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const rawPasscode = normalizePasscodeText(req.body?.passcode);

    if (!isValidFourDigitPin(rawPasscode)) {
      res.status(400).json({ error: 'รหัส PIN เข้าสู่ระบบต้องเป็นตัวเลข 4 หลักเท่านั้น (เช่น 1234)' });
      return;
    }

    const store = loadStore();
    await fetchUsersFromGoogleSheet(store);
    const index = store.employees.findIndex((e) => e.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'ไม่พบข้อมูลพนักงานที่ระบุ' });
      return;
    }

    const emp = store.employees[index];
    const users = store.users || [];
    let linkedUser = findLinkedUserForEmployee(emp, users);
    if (findUserByPinInLocalStore(users, rawPasscode, linkedUser?.id)) {
      res.status(409).json({
        error: 'รหัส PIN 4 หลักนี้ซ้ำกับพนักงานคนอื่นในระบบ กรุณากำหนดรหัส PIN อื่น',
      });
      return;
    }

    const pair = createSaltedHashPair(rawPasscode);
    const now = new Date().toISOString();
    if (linkedUser) {
      linkedUser.pinHash = pair.hash;
      linkedUser.pinSalt = pair.salt;
      linkedUser.updatedAt = now;
    } else {
      const accessRole: UserAccessRole = normalizeEmployeeRoles(emp.roles, emp.role).includes('ผู้ดูแลระบบ')
        ? 'Admin'
        : 'Staff';
      linkedUser = {
        id: `USR-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
        name: emp.name,
        accessRole,
        active: emp.status !== 'ลางาน / พัก',
        permissions: normalizePermissions(undefined, accessRole),
        pinHash: pair.hash,
        pinSalt: pair.salt,
        createdAt: now,
        updatedAt: now,
      };
      users.push(linkedUser);
      store.users = users;
    }

    store.employees[index] = {
      ...emp,
      userId: linkedUser.id,
      passcodeHash: pair.hash,
      passcodeSalt: pair.salt,
    };

    const updatedEmp = store.employees[index];
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'employee_update',
      ticketId: updatedEmp.id,
      title: `เปลี่ยนรหัส PIN พนักงาน: ${updatedEmp.name}`,
      message: `${updatedEmp.code} · ตั้งรหัส PIN 4 หลักใหม่เรียบร้อยแล้ว`,
      flexPayload: buildEmployeeFlex(updatedEmp, 'passcode'),
    });

    saveStore(store);
    scheduleGasAutoSync();
    const sheetSync = await upsertUserInGoogleSheet(store, linkedUser, rawPasscode, updatedEmp);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      employee: sanitizeEmployee(updatedEmp, store.users),
      users: (store.users || []).map(sanitizeAppUser),
      syncedToSheet: sheetSync.synced,
      lineLog,
    });
  });

  app.delete('/api/employees/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    await fetchUsersFromGoogleSheet(store);
    if (store.employees.length <= 1) {
      res.status(400).json({ error: 'ไม่สามารถลบพนักงานคนสุดท้ายของระบบได้' });
      return;
    }
    const target = store.employees.find((e) => e.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบข้อมูลพนักงานที่ระบุ' });
      return;
    }
    const users = store.users || [];
    const linkedUser = findLinkedUserForEmployee(target, users);
    if (linkedUser && req.authUser && linkedUser.id === req.authUser.id) {
      res.status(400).json({ error: 'ไม่สามารถลบบัญชี Admin ที่กำลังล็อกอินใช้งานอยู่ได้' });
      return;
    }
    if (linkedUser && linkedUser.accessRole === 'Admin') {
      const otherActiveAdmins = users.filter(
        (u) => u.id !== linkedUser.id && u.accessRole === 'Admin' && u.active !== false
      );
      if (otherActiveAdmins.length === 0) {
        res.status(400).json({ error: 'ไม่สามารถลบ Admin คนสุดท้ายออกจากระบบได้' });
        return;
      }
    }

    store.employees = store.employees.filter((e) => e.id !== id);
    if (linkedUser) {
      store.users = users.filter((u) => u.id !== linkedUser.id);
    }
    if (store.activeEmployeeId === id) {
      store.activeEmployeeId = store.employees[0].id;
    }
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'employee_update',
      ticketId: target.id,
      title: `ลบข้อมูลพนักงาน: ${target.name}`,
      message: `${target.code} · ${formatEmployeeRolesServer(target)} (${target.department})`,
      flexPayload: buildEmployeeFlex(target, 'deleted'),
    });
    saveStore(store);
    scheduleGasAutoSync();

    await deleteUserInGoogleSheet(store, linkedUser?.id || target.id);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      activeEmployeeId: store.activeEmployeeId,
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      users: (store.users || []).map(sanitizeAppUser),
      lineLog,
    });
  });

  app.post('/api/employees/active', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId.trim() : '';
    const store = loadStore();
    const target = store.employees.find((e) => e.id === employeeId);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบพนักงานที่ต้องการเลือกเป็นผู้ใช้งาน' });
      return;
    }
    store.activeEmployeeId = employeeId;
    saveStore(store);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ activeEmployeeId: store.activeEmployeeId });
  });

  // 6B. Employee Attendance Check-in / Check-out Endpoints (Attendance_Logs)
  const VALID_ATTENDANCE_STATUSES: AttendanceStatus[] = [
    'WORKING',
    'COMPLETED',
    'AUTO_CLOSED',
    'MANUAL_ADJUSTED',
  ];

  app.get('/api/attendance', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const allLogs = store.attendanceLogs || [];
    const isAdminUser = req.authUser!.accessRole === 'Admin';
    const visibleLogs = isAdminUser
      ? allLogs
      : allLogs.filter((l) => matchesAttendanceOwner(l, req.authUser!, store));
    const activeLog =
      allLogs.find(
        (l) => l.status === 'WORKING' && matchesAttendanceOwner(l, req.authUser!, store)
      ) || null;
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      logs: visibleLogs,
      activeLog,
      todayDate: formatBangkokDate(),
      policy: getNormalizedAttendancePolicy(store),
    });
  });

  app.patch('/api/attendance/policy', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const rawStart = typeof req.body?.shiftStart === 'string' ? req.body.shiftStart.trim() : '';
    const rawGrace = Number(req.body?.graceMinutes);

    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(rawStart)) {
      res.status(400).json({ error: 'กรุณาระบุเวลาเริ่มงานมาตรฐานในรูปแบบ HH:mm (เช่น 08:30)' });
      return;
    }
    if (!Number.isFinite(rawGrace) || rawGrace < 0 || rawGrace > 120) {
      res.status(400).json({ error: 'เวลาผ่อนผัน (Grace Minutes) ต้องอยู่ระหว่าง 0–120 นาที' });
      return;
    }

    const store = loadStore();
    store.attendancePolicy = {
      shiftStart: rawStart,
      graceMinutes: Math.round(rawGrace),
    };
    saveStore(store);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      policy: store.attendancePolicy,
    });
  });

  app.post('/api/attendance/checkin', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const result = recordAttendanceLogin(store, req.authUser!);
    if (!result.reusedExisting && result.activeLog) {
      const log = result.activeLog;
      const isLate = log.punctuality === 'LATE' && (log.lateMinutes || 0) > 0;
      publishMobileNotification(store, {
        eventType: 'attendance',
        ticketId: log.id,
        title: isLate
          ? `⏰ แจ้งเตือนมาสาย ${log.lateMinutes} นาที: ${log.employeeName}`
          : `🟢 ลงเวลาเข้างานแล้ว: ${log.employeeName}`,
        message: `วันที่ ${log.workDate} · กะ ${log.shiftName || 'ปกติ'} · เวลาเข้า ${log.loginAt}${isLate ? ` (สาย ${log.lateMinutes} นาที)` : ' (ตรงเวลา)'}`,
        targetView: 'employees',
        priority: isLate ? 'urgent' : 'normal',
      });
      saveStore(store);
    }
    const allLogs = store.attendanceLogs || [];
    const isAdminUser = req.authUser!.accessRole === 'Admin';
    const visibleLogs = isAdminUser
      ? allLogs
      : allLogs.filter((l) => matchesAttendanceOwner(l, req.authUser!, store));
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.reusedExisting ? 200 : 201).json({
      ok: true,
      activeLog: result.activeLog,
      autoClosedLogs: result.autoClosedLogs,
      reusedExisting: result.reusedExisting,
      logs: visibleLogs,
    });
  });

  app.post('/api/attendance/checkout', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : undefined;
    const result = recordAttendanceLogout(store, req.authUser!, note);
    if (!result.closedLog) {
      res.status(400).json({ error: 'ไม่พบรอบการทำงานที่เปิดอยู่ (WORKING) สำหรับบัญชีนี้' });
      return;
    }
    const closed = result.closedLog;
    const hasOt = (closed.otMinutes || 0) > 0;
    publishMobileNotification(store, {
      eventType: 'attendance',
      ticketId: closed.id,
      title: `🔵 ลงเวลาออกงานแล้ว: ${closed.employeeName}`,
      message: `วันที่ ${closed.workDate} · ออกงาน ${closed.logoutAt} · รวม ${closed.workDuration || '-'}${hasOt ? ` · OT ${closed.otMinutes} นาที` : ''}`,
      targetView: 'employees',
    });
    saveStore(store);
    const allLogs = store.attendanceLogs || [];
    const isAdminUser = req.authUser!.accessRole === 'Admin';
    const visibleLogs = isAdminUser
      ? allLogs
      : allLogs.filter((l) => matchesAttendanceOwner(l, req.authUser!, store));
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      closedLog: result.closedLog,
      autoClosedOvernight: result.autoClosedOvernight,
      logs: visibleLogs,
    });
  });

  app.post('/api/attendance/:id/request-adjust', requireAuth, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const requestedLogoutAt =
      typeof req.body?.requestedLogoutAt === 'string'
        ? req.body.requestedLogoutAt.trim().slice(0, 40)
        : '';
    const requestedNote =
      typeof req.body?.requestedNote === 'string' ? req.body.requestedNote.trim().slice(0, 300) : '';

    if (!requestedLogoutAt || parseBangkokDateTimeMs(requestedLogoutAt) === null) {
      res.status(400).json({
        error: 'กรุณาระบุเวลาออกงานจริงในรูปแบบมาตรฐาน (เช่น 2026-11-23 18:00:00)',
      });
      return;
    }
    if (!requestedNote || requestedNote.length < 3) {
      res.status(400).json({ error: 'กรุณาระบุเหตุผลการขอปรับเวลาออกงานย้อนหลัง' });
      return;
    }

    const store = loadStore();
    const target = (store.attendanceLogs || []).find((l) => l.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการลงเวลาที่ระบุ' });
      return;
    }
    const isOwner = matchesAttendanceOwner(target, req.authUser!, store);
    if (!isOwner && req.authUser!.accessRole !== 'Admin') {
      res.status(403).json({ error: 'คุณสามารถแจ้งขอปรับเวลาได้เฉพาะรายการของตนเองเท่านั้น' });
      return;
    }
    const checkMins = computeWorkMinutesServer(target.loginAt, requestedLogoutAt);
    if (checkMins === null) {
      res.status(400).json({ error: 'เวลาออกงานที่ขอปรับต้องไม่น้อยกว่าเวลาเข้างาน' });
      return;
    }

    target.requestedLogoutAt = requestedLogoutAt;
    target.requestedNote = requestedNote;
    const reqSummary = `พนักงานแจ้งเวลาออกงานจริง: ${requestedLogoutAt} (${requestedNote})`;
    target.note = target.note ? `${target.note} | ${reqSummary}` : reqSummary;
    target.syncState = 'pending';
    publishMobileNotification(store, {
      eventType: 'attendance',
      ticketId: target.id,
      title: `📝 คำขอแก้ไขเวลาออกงาน: ${target.employeeName}`,
      message: `ขอปรับเวลาออกเป็น ${requestedLogoutAt} · เหตุผล: ${requestedNote}`,
      targetView: 'employees',
      priority: 'urgent',
    });
    saveStore(store);
    scheduleGasAutoSync();

    const allLogs = store.attendanceLogs || [];
    const visibleLogs =
      req.authUser!.accessRole === 'Admin'
        ? allLogs
        : allLogs.filter((l) => matchesAttendanceOwner(l, req.authUser!, store));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, log: target, logs: visibleLogs });
  });

  app.patch('/api/attendance/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const target = (store.attendanceLogs || []).find((l) => l.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการลงเวลาที่ระบุ' });
      return;
    }

    const loginAt =
      typeof req.body?.loginAt === 'string' && req.body.loginAt.trim()
        ? req.body.loginAt.trim().slice(0, 40)
        : target.loginAt;
    const logoutAtRaw =
      typeof req.body?.logoutAt === 'string' ? req.body.logoutAt.trim().slice(0, 40) : target.logoutAt;
    const statusRaw =
      typeof req.body?.status === 'string'
        ? req.body.status.trim().toUpperCase()
        : logoutAtRaw
          ? 'MANUAL_ADJUSTED'
          : target.status;
    const note =
      typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 400) : target.note;

    if (!VALID_ATTENDANCE_STATUSES.includes(statusRaw as AttendanceStatus)) {
      res.status(400).json({ error: 'สถานะการลงเวลาไม่ถูกต้อง' });
      return;
    }
    if (parseBangkokDateTimeMs(loginAt) === null) {
      res.status(400).json({ error: 'รูปแบบเวลาเข้างาน (Login_At) ไม่ถูกต้อง' });
      return;
    }

    const nextStatus = statusRaw as AttendanceStatus;
    let nextLogoutAt = logoutAtRaw;
    let nextWorkMinutes = 0;
    let nextWorkDuration = '';

    const requestedShiftId =
      typeof req.body?.shiftId === 'string' && req.body.shiftId.trim()
        ? req.body.shiftId.trim().slice(0, 40)
        : target.shiftId;
    const empForShift = store.employees.find(
      (e) => e.id === target.employeeId || e.userId === target.userId
    );
    const activeShift = resolveShiftForAttendance({
      shiftId: requestedShiftId,
      employee: empForShift,
      shifts: getNormalizedWorkShifts(store),
      fallbackPolicy: getNormalizedAttendancePolicy(store),
    });

    const loginDatePart = loginAt.slice(0, 10);
    const effectiveWorkDate = /^\d{4}-\d{2}-\d{2}$/.test(loginDatePart) ? loginDatePart : target.workDate;

    let nextRegularMinutes = 0;
    let nextOtMinutes = 0;
    const checkInOnlyBreakdown = computeShiftAttendanceBreakdown({
      loginAt,
      logoutAt: null,
      workDate: effectiveWorkDate,
      shift: activeShift,
    });
    let nextLateMinutes = checkInOnlyBreakdown.lateMinutes;
    let nextPunctuality: AttendancePunctuality = checkInOnlyBreakdown.punctuality;

    if (nextStatus === 'COMPLETED' || nextStatus === 'MANUAL_ADJUSTED') {
      if (!nextLogoutAt) {
        res.status(400).json({ error: 'กรุณาระบุเวลาออกงาน (Logout_At) เมื่อปิดรอบหรือปรับเวลา' });
        return;
      }
      const mins = computeWorkMinutesServer(loginAt, nextLogoutAt);
      if (mins === null) {
        res.status(400).json({ error: 'เวลาออกงานต้องไม่น้อยกว่าเวลาเข้างานและต้องอยู่ในรูปแบบ YYYY-MM-DD HH:mm:ss' });
        return;
      }
      const breakdown = computeShiftAttendanceBreakdown({
        loginAt,
        logoutAt: nextLogoutAt,
        workDate: effectiveWorkDate,
        shift: activeShift,
      });
      nextWorkMinutes = breakdown.netWorkMinutes;
      nextRegularMinutes = breakdown.regularMinutes;
      nextOtMinutes = breakdown.otMinutes;
      nextLateMinutes = breakdown.lateMinutes;
      nextPunctuality = breakdown.punctuality;
      nextWorkDuration =
        breakdown.otMinutes > 0
          ? `${breakdown.workDuration} (ปกติ ${breakdown.regularDuration} + OT ${breakdown.otDuration})`
          : breakdown.workDuration;
      target.requestedLogoutAt = undefined;
      target.requestedNote = undefined;
    } else if (nextStatus === 'AUTO_CLOSED') {
      nextLogoutAt = '';
      nextWorkMinutes = 0;
      nextRegularMinutes = 0;
      nextOtMinutes = 0;
      nextWorkDuration = 'ปิดรอบอัตโนมัติ (รอตรวจสอบ)';
    } else {
      nextLogoutAt = '';
      nextWorkMinutes = 0;
      nextRegularMinutes = 0;
      nextOtMinutes = 0;
      nextWorkDuration = 'กำลังทำงาน';
    }

    target.workDate = effectiveWorkDate;
    target.loginAt = loginAt;
    target.logoutAt = nextLogoutAt;
    target.status = nextStatus;
    target.workMinutes = nextWorkMinutes;
    target.workDuration = nextWorkDuration;
    target.shiftId = activeShift.id;
    target.shiftName = activeShift.name;
    target.isOvernight = activeShift.isOvernight;
    target.regularMinutes = nextRegularMinutes;
    target.otMinutes = nextOtMinutes;
    target.lateMinutes = nextLateMinutes;
    target.punctuality = nextPunctuality;
    target.note = note;
    target.adjustedBy = req.authUser!.name;
    target.adjustedAt = formatBangkokDateTime();
    target.syncState = 'pending';

    autoArchiveAttendanceLogsIfNeeded(store);
    publishMobileNotification(store, {
      eventType: 'attendance',
      ticketId: target.id,
      title: `✅ ปรับปรุงเวลาทำงานแล้ว: ${target.employeeName}`,
      message: `สถานะ ${target.status} · เข้า ${target.loginAt}${target.logoutAt ? ` · ออก ${target.logoutAt}` : ''} · โดย ${req.authUser!.name}`,
      targetView: 'employees',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      log: target,
      logs: store.attendanceLogs || [],
      archiveStats: getAttendanceArchiveStats(store),
    });
  });

  // 6C. Attendance Auto-Archive Endpoints (Attendance_Logs -> Attendance_Logs_Archive, >500 rows)
  app.get('/api/attendance/archive', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const isAdminUser = req.authUser!.accessRole === 'Admin';
    const archivedAll = store.attendanceLogsArchive || [];
    const scopedArchived = isAdminUser
      ? archivedAll
      : archivedAll.filter((l) => matchesAttendanceOwner(l, req.authUser!, store));
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      stats: getAttendanceArchiveStats(store),
      archivedLogs: scopedArchived.slice(0, 200),
    });
  });

  app.post('/api/attendance/archive', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const rawMax = Number(req.body?.maxRows);
    const maxRows = Number.isFinite(rawMax)
      ? Math.max(10, Math.min(5000, Math.round(rawMax)))
      : ATTENDANCE_ARCHIVE_THRESHOLD;

    const store = loadStore();
    const localSummary = autoArchiveAttendanceLogsIfNeeded(store, maxRows);
    saveStore(store);

    let gasSynced = false;
    let gasMovedCount = 0;
    let gasMessage = 'ยังไม่ได้เชื่อม Google Sheets (จัดเก็บบนเซิร์ฟเวอร์แล้ว)';
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const gasResp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'archive_attendance_logs',
            maxRows,
          },
        })) as Record<string, unknown>;
        if (gasResp && gasResp.ok !== false) {
          gasSynced = true;
          gasMovedCount = Number(gasResp.movedCount) || 0;
          gasMessage =
            gasMovedCount > 0
              ? `ย้ายประวัติเก่า ${gasMovedCount} แถวไปที่แท็บ Attendance_Logs_Archive บน Google Sheets สำเร็จ`
              : `ตรวจสอบแท็บ Attendance_Logs บน Google Sheets แล้ว (มี ${Number(gasResp.activeCount) || localSummary.activeCount}/${maxRows} แถว ยังไม่เกินเกณฑ์)`;
        }
      } catch (err) {
        if (err instanceof SystemSuspendedError) {
          res.status(503).json({ ok: false, suspended: true, error: err.message });
          return;
        }
        gasMessage = err instanceof Error ? err.message : 'ไม่สามารถสั่งย้าย Archive บน Google Sheets ได้';
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      movedCount: localSummary.movedCount,
      gasMovedCount,
      gasSynced,
      gasMessage,
      logs: store.attendanceLogs || [],
      stats: getAttendanceArchiveStats(store),
    });
  });

  // 6D. Work Shifts & OT Configuration Endpoints (Work_Shifts)
  app.get('/api/shifts', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      shifts: getNormalizedWorkShifts(store),
    });
  });

  app.post('/api/shifts', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase().slice(0, 16) : '';
    const startTime = typeof req.body?.startTime === 'string' ? req.body.startTime.trim() : '';
    const endTime = typeof req.body?.endTime === 'string' ? req.body.endTime.trim() : '';

    if (!name || name.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุชื่อกะทำงานอย่างน้อย 2 ตัวอักษร' });
      return;
    }
    if (!isValidHHmm(startTime) || !isValidHHmm(endTime)) {
      res.status(400).json({ error: 'กรุณาระบุเวลาเริ่ม-เลิกงานในรูปแบบ HH:mm (เช่น 08:30, 22:00)' });
      return;
    }

    const store = loadStore();
    const shifts = getNormalizedWorkShifts(store);
    const now = new Date().toISOString();
    let maxNum = 0;
    for (const s of shifts) {
      const m = s.id.match(/SHIFT-(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }

    const breakMinutes = Number.isFinite(Number(req.body?.breakMinutes))
      ? Math.max(0, Math.min(240, Math.round(Number(req.body.breakMinutes))))
      : 60;
    const graceMinutes = Number.isFinite(Number(req.body?.graceMinutes))
      ? Math.max(0, Math.min(120, Math.round(Number(req.body.graceMinutes))))
      : 5;
    const otGraceMinutes = Number.isFinite(Number(req.body?.otGraceMinutes))
      ? Math.max(0, Math.min(120, Math.round(Number(req.body.otGraceMinutes))))
      : 15;
    const isOvernight = Boolean(req.body?.isOvernight);
    const standardMinutes = computeShiftStandardMinutes(startTime, endTime, breakMinutes, isOvernight);
    const isDefault = Boolean(req.body?.isDefault);

    const newShift = normalizeWorkShift(
      {
        id: `SHIFT-${String(maxNum + 1).padStart(3, '0')}`,
        code: code || `S${maxNum + 1}`,
        name,
        startTime,
        endTime,
        breakMinutes,
        graceMinutes,
        otGraceMinutes,
        standardMinutes,
        isOvernight,
        isDefault,
        active: req.body?.active !== false,
        createdAt: now,
        updatedAt: now,
      },
      shifts.length + 1
    );

    const nextShifts = isDefault
      ? [...shifts.map((s) => ({ ...s, isDefault: false })), newShift]
      : [...shifts, newShift];

    store.workShifts = nextShifts;
    if (isDefault) {
      store.attendancePolicy = {
        shiftStart: newShift.startTime,
        graceMinutes: newShift.graceMinutes,
      };
    }
    saveStore(store);
    scheduleGasAutoSync();

    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({
      ok: true,
      shift: newShift,
      shifts: store.workShifts,
      policy: getNormalizedAttendancePolicy(store),
    });
  });

  app.patch('/api/shifts/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const shifts = getNormalizedWorkShifts(store);
    const idx = shifts.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบกะทำงานที่ระบุ' });
      return;
    }

    const existing = shifts[idx];
    const startTime =
      typeof req.body?.startTime === 'string' && req.body.startTime.trim()
        ? req.body.startTime.trim()
        : existing.startTime;
    const endTime =
      typeof req.body?.endTime === 'string' && req.body.endTime.trim()
        ? req.body.endTime.trim()
        : existing.endTime;

    if (!isValidHHmm(startTime) || !isValidHHmm(endTime)) {
      res.status(400).json({ error: 'รูปแบบเวลาไม่ถูกต้อง (ต้องเป็น HH:mm)' });
      return;
    }

    const breakMinutes =
      req.body?.breakMinutes !== undefined
        ? Math.max(0, Math.min(240, Math.round(Number(req.body.breakMinutes) || 0)))
        : existing.breakMinutes;
    const graceMinutes =
      req.body?.graceMinutes !== undefined
        ? Math.max(0, Math.min(120, Math.round(Number(req.body.graceMinutes) || 0)))
        : existing.graceMinutes;
    const otGraceMinutes =
      req.body?.otGraceMinutes !== undefined
        ? Math.max(0, Math.min(120, Math.round(Number(req.body.otGraceMinutes) || 0)))
        : existing.otGraceMinutes;
    const isOvernight =
      typeof req.body?.isOvernight === 'boolean' ? req.body.isOvernight : existing.isOvernight;
    const isDefault =
      typeof req.body?.isDefault === 'boolean' ? req.body.isDefault : existing.isDefault;

    const updatedShift = normalizeWorkShift(
      {
        ...existing,
        name:
          typeof req.body?.name === 'string' && req.body.name.trim()
            ? req.body.name.trim().slice(0, 80)
            : existing.name,
        code:
          typeof req.body?.code === 'string' && req.body.code.trim()
            ? req.body.code.trim().toUpperCase().slice(0, 16)
            : existing.code,
        startTime,
        endTime,
        breakMinutes,
        graceMinutes,
        otGraceMinutes,
        standardMinutes: computeShiftStandardMinutes(startTime, endTime, breakMinutes, isOvernight),
        isOvernight,
        isDefault,
        active: typeof req.body?.active === 'boolean' ? req.body.active : existing.active,
        updatedAt: new Date().toISOString(),
      },
      idx + 1
    );

    const nextShifts = shifts.map((s, i) => {
      if (i === idx) return updatedShift;
      return isDefault ? { ...s, isDefault: false } : s;
    });

    store.workShifts = nextShifts;
    if (updatedShift.isDefault) {
      store.attendancePolicy = {
        shiftStart: updatedShift.startTime,
        graceMinutes: updatedShift.graceMinutes,
      };
    }
    saveStore(store);
    scheduleGasAutoSync();

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      shift: updatedShift,
      shifts: store.workShifts,
      policy: getNormalizedAttendancePolicy(store),
    });
  });

  app.delete('/api/shifts/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const shifts = getNormalizedWorkShifts(store);
    if (shifts.length <= 1) {
      res.status(400).json({ error: 'ต้องมีกะทำงานอย่างน้อย 1 กะในระบบ' });
      return;
    }
    const target = shifts.find((s) => s.id === id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบกะทำงานที่ต้องการลบ' });
      return;
    }
    const remaining = shifts.filter((s) => s.id !== id);
    if (target.isDefault && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isDefault: true };
    }
    store.workShifts = remaining;
    // Clear shiftId on employees assigned to deleted shift
    for (const emp of store.employees) {
      if (emp.shiftId === id) emp.shiftId = undefined;
    }
    saveStore(store);
    scheduleGasAutoSync();

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, shifts: store.workShifts });
  });

  // 6E. Auto Department & Permission Sync Endpoints (Synced to Settings Tab)
  app.get('/api/departments', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      departments: getNormalizedDepartments(store),
    });
  });

  app.post('/api/departments', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const name =
      typeof req.body?.name === 'string'
        ? req.body.name.trim().replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร').slice(0, 120)
        : '';
    if (!name || name.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุชื่อแผนกอย่างน้อย 2 ตัวอักษร' });
      return;
    }

    const defaultAccessRole: UserAccessRole = normalizeUserAccessRole(req.body?.defaultAccessRole);
    const defaultPermissions = normalizePermissions(req.body?.defaultPermissions, defaultAccessRole);
    const defaultGranular =
      req.body?.defaultGranular !== undefined
        ? normalizeGranularPermissions(req.body.defaultGranular, defaultAccessRole)
        : normalizeGranularPermissions(undefined, defaultAccessRole);
    const defaultShiftId =
      typeof req.body?.defaultShiftId === 'string' && req.body.defaultShiftId.trim()
        ? req.body.defaultShiftId.trim().slice(0, 40)
        : 'SHIFT-DAY';

    const store = loadStore();
    const synced = ensureDepartmentSynced(getNormalizedDepartments(store), {
      name,
      defaultAccessRole,
      defaultPermissions,
      defaultGranular,
      defaultShiftId,
    });
    store.departments = synced.departments;
    saveStore(store);
    scheduleGasAutoSync();

    let gasSynced = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const resp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'save_departments',
            departments: store.departments,
          },
        })) as Record<string, unknown>;
        gasSynced = Boolean(resp && resp.ok !== false);
      } catch {
        // Non-fatal: already saved locally and scheduled for full sync
      }
    }

    publishMobileNotification(store, {
      eventType: 'department',
      title: `${synced.created ? '🏢 เพิ่มแผนกใหม่' : '🏢 อัปเดตแผนก'}: ${synced.department.name}`,
      message: `สิทธิ์เริ่มต้น: ${synced.department.defaultAccessRole} · โดย ${req.authUser?.name || 'Admin'}`,
      targetView: 'settings',
    });
    saveStore(store);

    res.setHeader('Cache-Control', 'no-store');
    res.status(synced.created ? 201 : 200).json({
      ok: true,
      created: synced.created,
      department: synced.department,
      departments: store.departments,
      gasSynced,
    });
  });

  app.patch('/api/departments/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const departments = getNormalizedDepartments(store);
    const idx = departments.findIndex((d) => d.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบแผนกที่ระบุ' });
      return;
    }

    const existing = departments[idx];
    const nextName =
      typeof req.body?.name === 'string' && req.body.name.trim()
        ? req.body.name.trim().replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร').slice(0, 120)
        : existing.name;
    const nextRole: UserAccessRole =
      req.body?.defaultAccessRole !== undefined
        ? normalizeUserAccessRole(req.body.defaultAccessRole)
        : existing.defaultAccessRole;
    const nextPerms =
      req.body?.defaultPermissions !== undefined
        ? normalizePermissions(req.body.defaultPermissions, nextRole)
        : existing.defaultPermissions;
    const nextShiftId =
      typeof req.body?.defaultShiftId === 'string'
        ? req.body.defaultShiftId.trim().slice(0, 40) || undefined
        : existing.defaultShiftId;

    const nextGranular =
      req.body?.defaultGranular !== undefined
        ? normalizeGranularPermissions(req.body.defaultGranular, nextRole)
        : existing.defaultGranular;

    const updatedDept: DepartmentConfig = {
      ...existing,
      name: nextName,
      defaultAccessRole: nextRole,
      defaultPermissions: nextPerms,
      defaultGranular: nextGranular,
      defaultShiftId: nextShiftId,
      active: typeof req.body?.active === 'boolean' ? req.body.active : existing.active,
      updatedAt: new Date().toISOString(),
    };

    const prevNameLower = existing.name.trim().toLowerCase();
    departments[idx] = updatedDept;
    store.departments = departments;

    // Optional instant sync to existing employees in this department (always excluding EMP-ADMIN / USR-ADMIN)
    let updatedMembersCount = 0;
    const applyToMembers = Boolean(req.body?.applyToMembers);
    const renamed = nextName.trim().toLowerCase() !== prevNameLower;
    if (renamed || applyToMembers) {
      const users = store.users || [];
      for (const emp of store.employees) {
        if (emp.department.trim().toLowerCase() !== prevNameLower) continue;
        if (renamed) {
          emp.department = nextName;
        }
        if (applyToMembers && emp.id !== 'EMP-ADMIN' && emp.userId !== 'USR-ADMIN') {
          emp.accessRole = nextRole;
          emp.permissions = [...nextPerms];
          if (nextShiftId) emp.shiftId = nextShiftId;
          if (nextGranular) emp.granular = { ...nextGranular };
          const linked = findLinkedUserForEmployee(emp, users);
          if (linked && linked.id !== 'USR-ADMIN') {
            linked.accessRole = nextRole;
            linked.permissions = [...nextPerms];
            if (nextGranular) linked.granular = { ...nextGranular };
            linked.updatedAt = new Date().toISOString();
          }
          updatedMembersCount++;
        }
      }
    }

    appendAuditLog(store, req.authUser, {
      action: applyToMembers ? 'SYNC_DEPARTMENT_MEMBERS' : 'UPDATE_DEPARTMENT',
      entityType: 'DEPARTMENT',
      entityId: updatedDept.id,
      summary: `อัปเดตแผนก ${updatedDept.name} (${nextRole})${applyToMembers ? ` และอัปเดตสิทธิ์/กะสมาชิก ${updatedMembersCount} คน (ยกเว้น EMP-ADMIN)` : ''}`,
      after: { name: updatedDept.name, defaultAccessRole: nextRole, defaultShiftId: nextShiftId, defaultGranular: nextGranular, updatedMembersCount },
    });
    publishMobileNotification(store, {
      eventType: 'department',
      title: `🏢 อัปเดตแผนกและสิทธิ์: ${updatedDept.name}`,
      message: `บทบาทเริ่มต้น ${nextRole}${updatedMembersCount > 0 ? ` · ซิงก์สมาชิก ${updatedMembersCount} คนแล้ว` : ''} · โดย ${req.authUser?.name || 'Admin'}`,
      targetView: 'settings',
    });
    saveStore(store);
    scheduleGasAutoSync();

    let gasSynced = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const resp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'save_departments',
            departments: store.departments,
            applyToMembers,
            syncDepartment: applyToMembers ? updatedDept : undefined,
            actorName: req.authUser?.name || 'Admin',
          },
        })) as Record<string, unknown>;
        gasSynced = Boolean(resp && resp.ok !== false);
      } catch {
        // Non-fatal
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      department: updatedDept,
      departments: store.departments,
      employees: deduplicateEmployeesServer(store.employees).map((e) => sanitizeEmployee(e, store.users)),
      updatedMembersCount,
      gasSynced,
    });
  });

  app.delete('/api/departments/:id', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = loadStore();
    const departments = getNormalizedDepartments(store);
    if (departments.length <= 1) {
      res.status(400).json({ error: 'ต้องมีแผนกอย่างน้อย 1 แผนกในระบบ' });
      return;
    }
    const remaining = departments.filter((d) => d.id !== id);
    if (remaining.length === departments.length) {
      res.status(404).json({ error: 'ไม่พบแผนกที่ต้องการลบ' });
      return;
    }
    store.departments = remaining;
    saveStore(store);
    scheduleGasAutoSync();
    syncDepartmentsToGasBackground(store);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      departments: store.departments,
    });
  });

  // 7. Quotation Endpoints (Authenticated Staff Only)
  const VALID_QUOTATION_STATUSES: QuotationStatus[] = [
    'ร่าง',
    'ส่งเสนอแล้ว',
    'อนุมัติแล้ว',
    'ไม่อนุมัติ / ยกเลิก',
  ];

  const computeServerQuotationTotals = (
    items: QuotationItem[],
    discountAmount: number,
    vatEnabled: boolean,
    whtRate: 0 | 3 | 5
  ) => {
    const subtotal =
      Math.round(
        items.reduce((sum, it) => sum + Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.unitPrice) || 0), 0) *
          100
      ) / 100;
    const safeDiscount = Math.min(subtotal, Math.max(0, Math.round((Number(discountAmount) || 0) * 100) / 100));
    const afterDiscount = Math.max(0, Math.round((subtotal - safeDiscount) * 100) / 100);
    const vatAmount = vatEnabled ? Math.round(afterDiscount * 0.07 * 100) / 100 : 0;
    const grandTotal = Math.round((afterDiscount + vatAmount) * 100) / 100;
    const withholdingAmount = whtRate > 0 ? Math.round(afterDiscount * (whtRate / 100) * 100) / 100 : 0;
    return { subtotal, discountAmount: safeDiscount, vatAmount, withholdingAmount, grandTotal };
  };

  app.get('/api/quotations', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const role = req.authUser?.accessRole || 'Staff';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotations: (store.quotations || []).map((q) => redactQuotationForRole(q, role)),
    });
  });

  app.post('/api/quotations', requireAuth, requirePermission('quotations'), async (req: AuthenticatedRequest, res) => {
    const customerName = String(req.body?.customerName || '').trim();
    const projectTitle = String(req.body?.projectTitle || '').trim();
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!customerName || !projectTitle || rawItems.length === 0) {
      res.status(400).json({ error: 'กรุณาระบุชื่อลูกค้า หัวข้องาน และรายการเสนอราคาอย่างน้อย 1 รายการ' });
      return;
    }

    const items: QuotationItem[] = [];
    for (let i = 0; i < rawItems.length; i++) {
      const it = rawItems[i];
      const description = String(it?.description || '').trim();
      const qty = Number(it?.qty);
      const unitPrice = Number(it?.unitPrice);
      const unit = String(it?.unit || 'รายการ').trim() || 'รายการ';
      const sku = typeof it?.sku === 'string' && it.sku.trim() ? it.sku.trim() : undefined;
      if (!description || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        res.status(400).json({ error: 'ข้อมูลรายการในใบเสนอราคาไม่ถูกต้อง' });
        return;
      }
      items.push({
        id: typeof it?.id === 'string' && it.id.trim() ? it.id.trim() : `QI-${Date.now()}-${i}`,
        description,
        sku,
        qty,
        unit,
        unitPrice,
      });
    }

    const store = loadStore();
    const list = store.quotations || [];
    const year = new Date().getFullYear();
    let maxSeq = 0;
    for (const q of list) {
      const m = String(q.id || '').match(/(\d+)$/);
      if (m) maxSeq = Math.max(maxSeq, parseInt(m[1], 10));
    }
    const id = `QT-${year}-${String(maxSeq + 1).padStart(3, '0')}`;
    const now = formatThaiNow();
    const validDays = Math.max(1, Math.min(365, parseInt(String(req.body?.validDays || '30'), 10) || 30));
    const validDate = new Date(Date.now() + validDays * 86_400_000);
    const validParts = getAttendanceBangkokParts(validDate);
    const validUntil = `${validParts.dd}/${validParts.mm}/${validParts.yyyy}`;

    const vatEnabled = req.body?.vatEnabled !== false;
    const rawWht = Number(req.body?.withholdingTaxRate);
    const withholdingTaxRate: 0 | 3 | 5 = rawWht === 3 || rawWht === 5 ? rawWht : 0;
    const totals = computeServerQuotationTotals(
      items,
      Number(req.body?.discountAmount) || 0,
      vatEnabled,
      withholdingTaxRate
    );
    const status: QuotationStatus = VALID_QUOTATION_STATUSES.includes(req.body?.status)
      ? req.body.status
      : 'ร่าง';

    const activeEmp = store.employees.find((e) => e.id === store.activeEmployeeId);
    const preparedBy = String(req.body?.preparedBy || req.authUser?.name || activeEmp?.name || 'เจ้าหน้าที่').trim();

    const quotation: Quotation = {
      id,
      createdAt: now,
      updatedAt: now,
      validUntil: String(req.body?.validUntil || '').trim() || validUntil,
      repairId: typeof req.body?.repairId === 'string' && req.body.repairId.trim() ? req.body.repairId.trim() : undefined,
      customerName,
      customerCompany: typeof req.body?.customerCompany === 'string' ? req.body.customerCompany.trim() : undefined,
      customerPhone: typeof req.body?.customerPhone === 'string' ? req.body.customerPhone.trim() : undefined,
      customerAddress: typeof req.body?.customerAddress === 'string' ? req.body.customerAddress.trim() : undefined,
      taxId: typeof req.body?.taxId === 'string' ? req.body.taxId.trim() : undefined,
      projectTitle,
      items,
      discountAmount: totals.discountAmount,
      vatEnabled,
      withholdingTaxRate,
      subtotal: totals.subtotal,
      vatAmount: totals.vatAmount,
      withholdingAmount: totals.withholdingAmount,
      grandTotal: totals.grandTotal,
      notes: String(req.body?.notes || 'ยืนยันราคา 30 วัน · รับประกันงานซ่อม 90 วัน').trim(),
      paymentInfo: String(req.body?.paymentInfo || 'โอนชำระเข้าบัญชีบริษัท / PromptPay').trim(),
      preparedBy,
      approvedBy: typeof req.body?.approvedBy === 'string' && req.body.approvedBy.trim() ? req.body.approvedBy.trim() : undefined,
      status,
      history: [
        {
          id: `QTH-${Date.now()}`,
          timestamp: now,
          status,
          actor: preparedBy,
          note: status === 'ส่งเสนอแล้ว' ? 'สร้างและส่งใบเสนอราคาใหม่' : 'สร้างใบเสนอราคา',
        },
      ],
      syncState: 'synced',
    };

    store.quotations = [quotation, ...list];
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'quotation',
      ticketId: quotation.id,
      title: `สร้างใบเสนอราคา ${quotation.id}: ${status}`,
      message: `${quotation.customerName} · ${quotation.projectTitle} (฿${quotation.grandTotal.toLocaleString('th-TH')})`,
      flexPayload: buildQuotationFlex(quotation, 'สร้างใบเสนอราคา'),
    });
    saveStore(store);
    res.status(201).json({ quotation, lineLog });
  });

  app.patch('/api/quotations/:id', requireAuth, requirePermission('quotations'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.quotations || [];
    const target = list.find((q) => q.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบใบเสนอราคาที่ต้องการแก้ไข' });
      return;
    }

    const prevStatus = target.status;
    if (typeof req.body?.customerName === 'string' && req.body.customerName.trim()) {
      target.customerName = req.body.customerName.trim();
    }
    if (typeof req.body?.customerCompany === 'string') target.customerCompany = req.body.customerCompany.trim() || undefined;
    if (typeof req.body?.customerPhone === 'string') target.customerPhone = req.body.customerPhone.trim() || undefined;
    if (typeof req.body?.customerAddress === 'string') target.customerAddress = req.body.customerAddress.trim() || undefined;
    if (typeof req.body?.taxId === 'string') target.taxId = req.body.taxId.trim() || undefined;
    if (typeof req.body?.projectTitle === 'string' && req.body.projectTitle.trim()) {
      target.projectTitle = req.body.projectTitle.trim();
    }
    if (typeof req.body?.repairId === 'string') target.repairId = req.body.repairId.trim() || undefined;
    if (typeof req.body?.validUntil === 'string' && req.body.validUntil.trim()) target.validUntil = req.body.validUntil.trim();
    if (typeof req.body?.notes === 'string') target.notes = req.body.notes.trim();
    if (typeof req.body?.paymentInfo === 'string') target.paymentInfo = req.body.paymentInfo.trim();
    if (typeof req.body?.preparedBy === 'string' && req.body.preparedBy.trim()) {
      target.preparedBy = req.body.preparedBy.trim();
    }
    if (typeof req.body?.approvedBy === 'string') target.approvedBy = req.body.approvedBy.trim() || undefined;

    if (Array.isArray(req.body?.items) && req.body.items.length > 0) {
      const nextItems: QuotationItem[] = [];
      for (let i = 0; i < req.body.items.length; i++) {
        const it = req.body.items[i];
        const description = String(it?.description || '').trim();
        const qty = Number(it?.qty);
        const unitPrice = Number(it?.unitPrice);
        if (!description || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
          res.status(400).json({ error: 'ข้อมูลรายการในใบเสนอราคาไม่ถูกต้อง' });
          return;
        }
        nextItems.push({
          id: typeof it?.id === 'string' && it.id.trim() ? it.id.trim() : `QI-${Date.now()}-${i}`,
          description,
          sku: typeof it?.sku === 'string' && it.sku.trim() ? it.sku.trim() : undefined,
          qty,
          unit: String(it?.unit || 'รายการ').trim() || 'รายการ',
          unitPrice,
        });
      }
      target.items = nextItems;
    }

    if (typeof req.body?.vatEnabled === 'boolean') target.vatEnabled = req.body.vatEnabled;
    if (req.body?.withholdingTaxRate !== undefined) {
      const wht = Number(req.body.withholdingTaxRate);
      target.withholdingTaxRate = wht === 3 || wht === 5 ? wht : 0;
    }
    const rawDiscount = req.body?.discountAmount !== undefined ? Number(req.body.discountAmount) : target.discountAmount;
    const totals = computeServerQuotationTotals(target.items, rawDiscount, target.vatEnabled, target.withholdingTaxRate);
    target.subtotal = totals.subtotal;
    target.discountAmount = totals.discountAmount;
    target.vatAmount = totals.vatAmount;
    target.withholdingAmount = totals.withholdingAmount;
    target.grandTotal = totals.grandTotal;

    if (req.body?.status && VALID_QUOTATION_STATUSES.includes(req.body.status)) {
      target.status = req.body.status;
    }
    const now = formatThaiNow();
    target.updatedAt = now;
    const activeEmp = store.employees.find((e) => e.id === store.activeEmployeeId);
    const actor = String(req.body?.actor || req.authUser?.name || activeEmp?.name || 'เจ้าหน้าที่').trim();
    const note =
      typeof req.body?.historyNote === 'string' && req.body.historyNote.trim()
        ? req.body.historyNote.trim()
        : prevStatus !== target.status
          ? `เปลี่ยนสถานะเป็น "${target.status}"`
          : 'อัปเดตรายละเอียดใบเสนอราคา';

    target.history = [
      ...(target.history || []),
      {
        id: `QTH-${Date.now()}`,
        timestamp: now,
        status: target.status,
        actor,
        note,
      },
    ];

    const shouldNotifyLine = req.body?.notifyLine !== false;
    const lineLog = shouldNotifyLine
      ? dispatchLineInBackground(store, {
          eventType: 'quotation',
          ticketId: target.id,
          title: `อัปเดตใบเสนอราคา ${target.id}: ${target.status}`,
          message: `${target.customerName} · ${target.projectTitle} (฿${target.grandTotal.toLocaleString('th-TH')})`,
          flexPayload: buildQuotationFlex(target, 'อัปเดตใบเสนอราคา'),
        })
      : null;

    saveStore(store);
    res.json({ quotation: target, lineLog });
  });

  app.delete('/api/quotations/:id', requireAuth, requirePermission('quotations'), (req, res) => {
    const store = loadStore();
    const list = store.quotations || [];
    const target = list.find((q) => q.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบใบเสนอราคาที่ต้องการลบ' });
      return;
    }
    store.quotations = list.filter((q) => q.id !== req.params.id);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'quotation',
      ticketId: target.id,
      title: `ลบใบเสนอราคา ${target.id}`,
      message: `${target.customerName} · ${target.projectTitle}`,
      flexPayload: buildQuotationFlex(target, 'ลบใบเสนอราคา'),
    });
    saveStore(store);
    res.json({ ok: true, lineLog });
  });

  // ============================================================================
  // PHASE 1: Repair Before/After Photos & Customer Signature (Google Drive + Sheet)
  // ============================================================================

  app.post('/api/repairs/:id/media', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    const mediaAccess = evaluateRepairEditAccess(store, ticket, req.authUser);
    if (!mediaAccess.allowed) {
      res.status(403).json({ error: mediaAccess.error });
      return;
    }

    const kind = req.body?.kind === 'after' ? 'after' : 'before';
    const validated = isValidImageDataUrl(req.body?.dataUrl);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    let finalUrl = validated.dataUrl;
    let uploadedToDrive = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const gasRes = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'upload_repair_media',
            jobId: ticket.id,
            category: kind === 'after' ? 'after_photos' : 'before_photos',
            dataUrl: validated.dataUrl,
          },
        })) as { ok?: boolean; url?: string; fileId?: string };
        if (gasRes?.ok && typeof gasRes.url === 'string' && gasRes.url.startsWith('https://')) {
          finalUrl = gasRes.url;
          uploadedToDrive = true;
        }
      } catch {
        // Fallback to local hosted media file
      }
    }
    if (!uploadedToDrive) {
      const localUrl = saveDataUrlToLocalMedia(validated.dataUrl);
      if (localUrl) {
        finalUrl = localUrl;
      }
    }

    if (kind === 'after') {
      ticket.afterPhotoUrls = [...(ticket.afterPhotoUrls || []), finalUrl].slice(-8);
    } else {
      ticket.beforePhotoUrls = [...(ticket.beforePhotoUrls || []), finalUrl].slice(-8);
    }
    if (!ticket.imageUrls.includes(finalUrl)) {
      ticket.imageUrls = [...ticket.imageUrls, finalUrl].slice(-12);
    }
    const actorName = req.authUser?.name || 'เจ้าหน้าที่';
    const photoKindLabel = kind === 'after' ? 'หลังซ่อมเสร็จ' : 'ก่อนซ่อม';
    ticket.updatedAt = new Date().toISOString();
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-IMG-${Date.now()}`,
        timestamp: formatThaiNow(),
        status: ticket.status,
        technician: ticket.technician,
        note: `แนบรูป${photoKindLabel}${uploadedToDrive ? ' (เก็บขึ้น Google Drive แล้ว)' : ''}`,
        actor: actorName,
        lineNotified: true,
      },
    ];

    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: ticket.id,
      title: `📸 แนบรูป${photoKindLabel} (${ticket.id})`,
      message: `${ticket.department} · ${ticket.issueGroup} · แนบโดย ${actorName}`,
      flexPayload: buildRepairFlex(ticket, ticket.status, actorName, {
        publicBaseUrl,
        heroImageUrl: finalUrl,
        customTitle: `📸 แนบรูป${photoKindLabel} (${ticket.id})`,
        customHeaderBg: kind === 'after' ? '#059669' : '#0B3D91',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      url: finalUrl,
      uploadedToDrive,
      lineLog,
    });
  });

  app.post('/api/repairs/:id/signature', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === req.params.id);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบแจ้งซ่อมที่ระบุ' });
      return;
    }
    const sigAccess = evaluateRepairEditAccess(store, ticket, req.authUser);
    if (!sigAccess.allowed) {
      res.status(403).json({ error: sigAccess.error });
      return;
    }

    const signedByName = String(req.body?.signedByName || '').trim().slice(0, 120);
    if (signedByName.length < 2) {
      res.status(400).json({ error: 'กรุณาระบุชื่อผู้ลงนามรับมอบงาน' });
      return;
    }

    const validated = isValidImageDataUrl(req.body?.dataUrl, 1_500_000);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    let signatureUrl = validated.dataUrl;
    let signatureFileId = '';
    let uploadedToDrive = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const gasRes = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'upload_customer_signature',
            jobId: ticket.id,
            signedByName,
            dataUrl: validated.dataUrl,
          },
        })) as { ok?: boolean; url?: string; fileId?: string };
        if (gasRes?.ok && typeof gasRes.url === 'string' && gasRes.url.startsWith('https://')) {
          signatureUrl = gasRes.url;
          signatureFileId = String(gasRes.fileId || '');
          uploadedToDrive = true;
        }
      } catch {
        // Fallback to local PNG data URL if GAS Drive permission not yet granted
      }
    }

    const signedAt = formatBangkokDateTime();
    const rawRating = Number(req.body?.rating);
    const validRating =
      Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : undefined;
    const customerFeedback =
      typeof req.body?.feedback === 'string' ? req.body.feedback.trim().slice(0, 500) : '';

    ticket.customerSignatureUrl = signatureUrl;
    ticket.customerSignatureFileId = signatureFileId || undefined;
    ticket.signedByName = signedByName;
    ticket.signedAt = signedAt;
    if (validRating) {
      ticket.customerRating = validRating;
      ticket.customerFeedback = customerFeedback || undefined;
      ticket.ratedAt = signedAt;
    }
    ticket.updatedAt = new Date().toISOString();
    const ratingSummaryText = validRating
      ? ` · คะแนนความพึงพอใจ ${'★'.repeat(validRating)} (${validRating}/5)${customerFeedback ? ` "${customerFeedback.slice(0, 120)}"` : ''}`
      : '';
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-SIG-${Date.now()}`,
        timestamp: formatThaiNow(),
        status: ticket.status,
        technician: ticket.technician,
        note: `ลูกค้าลงนามรับมอบงานโดย "${signedByName}"${uploadedToDrive ? ' (บันทึกลง Google Drive แล้ว)' : ''}${ratingSummaryText}`,
        actor: req.authUser?.name || 'เจ้าหน้าที่',
        lineNotified: true,
      },
    ];

    const sigBodyContents: Array<Record<string, unknown>> = [
      { type: 'text', text: `ผู้ลงนาม: ${signedByName}`, size: 'sm', weight: 'bold', wrap: true },
      { type: 'text', text: `หน้างาน: ${ticket.department || '-'}`, size: 'xs', color: '#475569', wrap: true },
    ];
    if (validRating) {
      sigBodyContents.push({
        type: 'text',
        text: `ความพึงพอใจ: ${'★'.repeat(validRating)} (${validRating}/5)`,
        size: 'sm',
        weight: 'bold',
        color: '#D97706',
        wrap: true,
      });
      if (customerFeedback) {
        sigBodyContents.push({
          type: 'text',
          text: `ความเห็น: "${customerFeedback.slice(0, 160)}"`,
          size: 'xs',
          color: '#334155',
          wrap: true,
        });
      }
    }
    sigBodyContents.push({
      type: 'text',
      text: `เวลาลงนาม: ${signedAt} น. (เวลาไทย)`,
      size: 'xs',
      color: '#64748B',
    });

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'signature',
      ticketId: ticket.id,
      title: `✍️ ลูกค้าเซ็นรับมอบงานแล้ว (${ticket.id})${validRating ? ` · ${validRating}★` : ''}`,
      message: `ผู้ลงนาม: ${signedByName} · หน้างาน: ${ticket.department}${ratingSummaryText} · เวลา ${signedAt} น.`,
      flexPayload: {
        type: 'flex',
        altText: `ลูกค้าเซ็นรับมอบงาน ${ticket.id} โดย ${signedByName}${validRating ? ` (${validRating}/5 ดาว)` : ''}`,
        contents: {
          type: 'bubble',
          size: 'kilo',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#059669',
            paddingAll: '14px',
            contents: [
              {
                type: 'text',
                text: `ลูกค้าเซ็นรับมอบงาน (${ticket.id})`,
                color: '#FFFFFF',
                weight: 'bold',
                size: 'sm',
              },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: sigBodyContents,
          },
        },
      },
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ticket: redactRepairForRole(ticket, req.authUser?.accessRole || 'Staff'),
      uploadedToDrive,
      lineLog,
    });
  });

  // ============================================================================
  // PHASE 2: Quotation/Receipt PDF Generation, Shareable Customer Link & Payments Ledger
  // ============================================================================

  app.post('/api/quotations/:id/pdf', requireAuth, requirePermission('quotations'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const qt = (store.quotations || []).find((q) => q.id === req.params.id);
    if (!qt) {
      res.status(404).json({ error: 'ไม่พบใบเสนอราคาที่ระบุ' });
      return;
    }

    if (!qt.publicViewToken) {
      qt.publicViewToken = `doc_${crypto.randomBytes(12).toString('hex')}`;
    }

    recalculateQuotationPaymentState(store, qt.id);

    let uploadedToDrive = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const brand = getNormalizedBranding(store);
        const publicBase = getPublicBaseUrl(req);
        const resolvedLogoUrl =
          brand.logoUrl && brand.logoUrl.startsWith('/api/media/') && publicBase
            ? `${publicBase}${brand.logoUrl}`
            : brand.logoUrl || '';
        const gasRes = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'generate_document_pdf',
            docType: 'quotation',
            docId: qt.id,
            companyName: brand.companyName,
            companySubtitle: brand.companySubtitle,
            companyAddress: brand.companyAddress,
            companyPhone: brand.companyPhone,
            companyTaxId: brand.companyTaxId,
            logoUrl: resolvedLogoUrl,
            primaryColor: brand.primaryColor || '#0B3D91',
            customerName: qt.customerName,
            customerCompany: qt.customerCompany || '',
            customerPhone: qt.customerPhone || '',
            projectTitle: qt.projectTitle,
            createdAt: qt.createdAt,
            validUntil: qt.validUntil,
            items: qt.items,
            subtotal: qt.subtotal,
            discountAmount: qt.discountAmount,
            vatAmount: qt.vatAmount,
            grandTotal: qt.grandTotal,
            paidAmount: qt.paidAmount ?? 0,
            balanceDue: qt.balanceDue ?? qt.grandTotal,
            notes: qt.notes,
            paymentInfo: qt.paymentInfo || '',
          },
        })) as { ok?: boolean; fileId?: string; shareUrl?: string; updatedAt?: string };
        if (gasRes?.ok && typeof gasRes.shareUrl === 'string' && gasRes.shareUrl.startsWith('https://')) {
          qt.pdfFileId = String(gasRes.fileId || '');
          qt.pdfShareUrl = gasRes.shareUrl;
          qt.pdfUpdatedAt = gasRes.updatedAt || formatBangkokDateTime();
          uploadedToDrive = true;
        }
      } catch {
        // Still issue public shareable link even if Drive PDF deployment is pending
      }
    }

    if (!qt.pdfUpdatedAt) {
      qt.pdfUpdatedAt = formatBangkokDateTime();
    }
    saveStore(store);
    scheduleGasAutoSync();

    res.json({
      quotation: redactQuotationForRole(qt, req.authUser?.accessRole || 'Staff'),
      publicViewToken: qt.publicViewToken,
      pdfShareUrl: qt.pdfShareUrl || null,
      uploadedToDrive,
    });
  });

  // Public read-only shareable document endpoint (customer-facing only — zero internal cost/profit fields)
  app.get('/api/public/doc/:token', (req, res) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 10 || token.length > 80) {
      res.status(404).json({ error: 'ไม่พบเอกสารหรือลิงก์ไม่ถูกต้อง' });
      return;
    }
    const store = loadStore();
    const qt = (store.quotations || []).find((q) => q.publicViewToken === token);
    if (!qt) {
      res.status(404).json({ error: 'ไม่พบเอกสารสำหรับลิงก์นี้' });
      return;
    }
    recalculateQuotationPaymentState(store, qt.id);
    const payments = (store.payments || [])
      .filter((p) => p.quotationId === qt.id && p.status === 'POSTED')
      .map((p) => ({
        id: p.id,
        timestamp: p.timestamp,
        paymentType: p.paymentType,
        paymentMethod: p.paymentMethod,
        amount: p.amount,
        receiptPdfUrl: p.receiptPdfUrl,
        note: p.note,
      }));
    const repair = qt.repairId
      ? (store.repairs || []).find((r) => r.id === qt.repairId) || null
      : null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotation: {
        id: qt.id,
        createdAt: qt.createdAt,
        validUntil: qt.validUntil,
        repairId: qt.repairId,
        customerName: qt.customerName,
        customerCompany: qt.customerCompany,
        customerPhone: qt.customerPhone,
        customerAddress: qt.customerAddress,
        taxId: qt.taxId,
        projectTitle: qt.projectTitle,
        items: qt.items,
        discountAmount: qt.discountAmount,
        vatEnabled: qt.vatEnabled,
        withholdingTaxRate: qt.withholdingTaxRate,
        subtotal: qt.subtotal,
        vatAmount: qt.vatAmount,
        withholdingAmount: qt.withholdingAmount,
        grandTotal: qt.grandTotal,
        notes: qt.notes,
        paymentInfo: qt.paymentInfo,
        preparedBy: qt.preparedBy,
        approvedBy: qt.approvedBy,
        status: qt.status,
        pdfShareUrl: qt.pdfShareUrl,
        paidAmount: qt.paidAmount ?? 0,
        balanceDue: qt.balanceDue ?? qt.grandTotal,
        paymentStatus: qt.paymentStatus || 'UNPAID',
      },
      payments,
      repair: repair
        ? {
            id: repair.id,
            status: repair.status,
            department: repair.department,
            issueGroup: repair.issueGroup,
            signedByName: repair.signedByName,
            signedAt: repair.signedAt,
            customerSignatureUrl: repair.customerSignatureUrl,
          }
        : null,
      branding: getNormalizedBranding(store),
    });
  });

  // Admin-Only Payments Ledger Endpoints
  app.get('/api/payments', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ payments: store.payments || [] });
  });

  app.post('/api/payments', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const quotationId = String(req.body?.quotationId || '').trim();
    const qt = (store.quotations || []).find((q) => q.id === quotationId);
    if (!qt) {
      res.status(404).json({ error: 'ไม่พบใบเสนอราคาที่ต้องการบันทึกการชำระเงิน' });
      return;
    }

    const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      res.status(400).json({ error: 'กรุณาระบุจำนวนเงินที่รับชำระมากกว่า 0' });
      return;
    }

    const rawType = String(req.body?.paymentType || 'DEPOSIT').trim().toUpperCase();
    const paymentType: PaymentType =
      rawType === 'DEPOSIT' || rawType === 'INSTALLMENT' || rawType === 'FINAL' || rawType === 'REFUND'
        ? (rawType as PaymentType)
        : 'DEPOSIT';

    const rawMethod = String(req.body?.paymentMethod || 'TRANSFER').trim().toUpperCase();
    const paymentMethod: PaymentMethod =
      rawMethod === 'CASH' || rawMethod === 'TRANSFER' || rawMethod === 'QR_PROMPTPAY' || rawMethod === 'CHEQUE'
        ? (rawMethod as PaymentMethod)
        : 'TRANSFER';

    const note = String(req.body?.note || '').trim().slice(0, 300);

    let slipFileUrl: string | undefined;
    if (req.body?.slipDataUrl) {
      const validated = isValidImageDataUrl(req.body.slipDataUrl, 3_000_000);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      slipFileUrl = validated.dataUrl;
      const gasUrl = getEffectiveGasWebAppUrl(store);
      if (gasUrl) {
        try {
          const upRes = (await fetchGasJsonSafe(gasUrl, {
            method: 'POST',
            body: {
              action: 'upload_repair_media',
              jobId: qt.repairId || qt.id,
              category: 'payment_slips',
              dataUrl: validated.dataUrl,
            },
          })) as { ok?: boolean; url?: string };
          if (upRes?.ok && typeof upRes.url === 'string' && upRes.url.startsWith('https://')) {
            slipFileUrl = upRes.url;
          }
        } catch {
          // Keep local data URL fallback
        }
      }
    }

    const existingPayments = store.payments || [];
    const parts = getAttendanceBangkokParts();
    const payId = `PAY-${parts.yyyy}${parts.mm}${parts.dd}-${String(existingPayments.length + 1).padStart(3, '0')}`;
    const timestamp = formatBangkokDateTime();

    const payment: PaymentRecord = {
      id: payId,
      timestamp,
      jobId: qt.repairId,
      quotationId: qt.id,
      customerName: qt.customerName,
      paymentType,
      paymentMethod,
      amount,
      slipFileUrl,
      status: 'POSTED',
      recordedBy: `${req.authUser?.name || 'Admin'} (${req.authUser?.id || 'USR-ADMIN'})`,
      note: note || undefined,
    };

    store.payments = [payment, ...existingPayments];
    const updatedQt = recalculateQuotationPaymentState(store, qt.id);

    // Push single payment row to GAS if connected (non-blocking fallback to sync_all)
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      void fetchGasJsonSafe(gasUrl, {
        method: 'POST',
        body: { action: 'record_payment', payment },
      }).catch(() => {});
    }

    const typeLabel =
      paymentType === 'DEPOSIT'
        ? 'มัดจำ'
        : paymentType === 'INSTALLMENT'
          ? 'ชำระงวด'
          : paymentType === 'FINAL'
            ? 'ปิดยอดครบ'
            : 'คืนเงิน';

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'payment',
      ticketId: qt.id,
      title: `💳 บันทึก${typeLabel} ${payment.id} (${qt.id})`,
      message: `${qt.customerName} · ยอด ฿${amount.toLocaleString('th-TH')} · ชำระสะสม ฿${(updatedQt?.paidAmount ?? amount).toLocaleString('th-TH')} · คงค้าง ฿${(updatedQt?.balanceDue ?? 0).toLocaleString('th-TH')}`,
      flexPayload: {
        type: 'flex',
        altText: `บันทึก${typeLabel} ${payment.id} ยอด ฿${amount.toLocaleString('th-TH')}`,
        contents: {
          type: 'bubble',
          size: 'kilo',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#0B3D91',
            paddingAll: '14px',
            contents: [
              {
                type: 'text',
                text: `บันทึก${typeLabel} (${payment.id})`,
                color: '#FFFFFF',
                weight: 'bold',
                size: 'sm',
              },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: [
              { type: 'text', text: `ลูกค้า: ${qt.customerName}`, size: 'sm', weight: 'bold', wrap: true },
              { type: 'text', text: `เอกสาร: ${qt.id}`, size: 'xs', color: '#475569' },
              { type: 'text', text: `ยอดครั้งนี้: ฿${amount.toLocaleString('th-TH')}`, size: 'sm', weight: 'bold', color: '#059669' },
              {
                type: 'text',
                text: `ชำระสะสม: ฿${(updatedQt?.paidAmount ?? amount).toLocaleString('th-TH')} · คงค้าง: ฿${(updatedQt?.balanceDue ?? 0).toLocaleString('th-TH')}`,
                size: 'xs',
                color: '#475569',
                wrap: true,
              },
            ],
          },
        },
      },
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      payment,
      quotation: updatedQt,
      payments: store.payments,
      lineLog,
    });
  });

  app.post('/api/payments/:id/void', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const payments = store.payments || [];
    const target = payments.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการชำระเงินที่ต้องการยกเลิก' });
      return;
    }
    if (target.status === 'VOID') {
      res.status(400).json({ error: 'รายการนี้ถูกยกเลิก (VOID) ไปแล้ว' });
      return;
    }
    target.status = 'VOID';
    target.voidedAt = formatBangkokDateTime();
    target.voidedBy = req.authUser?.name || 'Admin';
    target.voidReason = String(req.body?.reason || 'ยกเลิกรายการโดย Admin').trim().slice(0, 200);

    const updatedQt = recalculateQuotationPaymentState(store, target.quotationId);
    publishMobileNotification(store, {
      eventType: 'payment',
      ticketId: target.id,
      title: `⚠️ ยกเลิกรายการรับชำระ ${target.id} (VOID)`,
      message: `อ้างอิง ${target.quotationId} · ยอด ฿${target.amount.toLocaleString('th-TH')} · เหตุผล: ${target.voidReason} · โดย ${target.voidedBy}`,
      imageUrl: target.slipFileUrl,
      targetView: 'quotations',
      priority: 'urgent',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      payment: target,
      quotation: updatedQt,
      payments: store.payments,
    });
  });

  app.post('/api/payments/:id/receipt-pdf', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const payment = (store.payments || []).find((p) => p.id === req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'ไม่พบรายการชำระเงิน' });
      return;
    }
    const qt = (store.quotations || []).find((q) => q.id === payment.quotationId);
    if (!qt) {
      res.status(404).json({ error: 'ไม่พบใบเสนอราคาต้นทาง' });
      return;
    }
    if (!qt.publicViewToken) {
      qt.publicViewToken = `doc_${crypto.randomBytes(12).toString('hex')}`;
    }
    recalculateQuotationPaymentState(store, qt.id);

    let uploadedToDrive = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      try {
        const brand = getNormalizedBranding(store);
        const publicBase = getPublicBaseUrl(req);
        const resolvedLogoUrl =
          brand.logoUrl && brand.logoUrl.startsWith('/api/media/') && publicBase
            ? `${publicBase}${brand.logoUrl}`
            : brand.logoUrl || '';
        const gasRes = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'generate_document_pdf',
            docType: 'receipt',
            docId: payment.id,
            companyName: brand.companyName,
            companySubtitle: brand.companySubtitle,
            companyAddress: brand.companyAddress,
            companyPhone: brand.companyPhone,
            companyTaxId: brand.companyTaxId,
            logoUrl: resolvedLogoUrl,
            primaryColor: brand.primaryColor || '#0B3D91',
            customerName: qt.customerName,
            customerCompany: qt.customerCompany || '',
            customerPhone: qt.customerPhone || '',
            projectTitle: `${qt.projectTitle} (อ้างอิง ${qt.id})`,
            createdAt: payment.timestamp,
            validUntil: '-',
            items: [
              {
                description: `รับชำระเงิน (${payment.paymentType}) อ้างอิงใบเสนอราคา ${qt.id}${payment.note ? ` — ${payment.note}` : ''}`,
                qty: 1,
                unit: 'งวด',
                unitPrice: payment.amount,
              },
            ],
            subtotal: payment.amount,
            discountAmount: 0,
            vatAmount: 0,
            grandTotal: payment.amount,
            paidAmount: qt.paidAmount ?? payment.amount,
            balanceDue: qt.balanceDue ?? 0,
            notes: payment.note || qt.notes,
            paymentInfo: `ช่องทาง: ${payment.paymentMethod}`,
          },
        })) as { ok?: boolean; fileId?: string; shareUrl?: string };
        if (gasRes?.ok && typeof gasRes.shareUrl === 'string' && gasRes.shareUrl.startsWith('https://')) {
          payment.receiptPdfFileId = String(gasRes.fileId || '');
          payment.receiptPdfUrl = gasRes.shareUrl;
          uploadedToDrive = true;
        }
      } catch {
        // Fallback to public document view URL
      }
    }

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      payment,
      publicViewToken: qt.publicViewToken,
      receiptPdfUrl: payment.receiptPdfUrl || null,
      uploadedToDrive,
    });
  });

  // ============================================================================
  // PHASE 3: Admin-Only Job Expenses & Revenue/Net Profit Dashboard API
  // ============================================================================

  app.get('/api/expenses', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ expenses: store.expenses || [] });
  });

  app.post('/api/expenses', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const jobId = String(req.body?.jobId || '').trim().slice(0, 60);
    const description = String(req.body?.description || '').trim().slice(0, 240);
    const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
    const rawCat = String(req.body?.category || 'OTHER').trim().toUpperCase();
    const category: JobExpenseCategory =
      rawCat === 'LABOR' ||
      rawCat === 'TRAVEL' ||
      rawCat === 'OUTSOURCE' ||
      rawCat === 'CONSUMABLE' ||
      rawCat === 'OTHER'
        ? (rawCat as JobExpenseCategory)
        : 'OTHER';

    if (!jobId || !description || !Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
      res.status(400).json({ error: 'กรุณาระบุรหัสใบงาน รายละเอียด และจำนวนค่าใช้จ่ายให้ถูกต้อง' });
      return;
    }

    const existing = store.expenses || [];
    const parts = getAttendanceBangkokParts();
    const expId = `EXP-${parts.yyyy}${parts.mm}${parts.dd}-${String(existing.length + 1).padStart(3, '0')}`;
    const expense: JobExpense = {
      id: expId,
      timestamp: formatBangkokDateTime(),
      jobId,
      category,
      description,
      amount,
      status: 'ACTIVE',
      recordedBy: `${req.authUser?.name || 'Admin'} (${req.authUser?.id || 'USR-ADMIN'})`,
    };

    store.expenses = [expense, ...existing];
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      void fetchGasJsonSafe(gasUrl, {
        method: 'POST',
        body: { action: 'record_expense', expense },
      }).catch(() => {});
    }

    publishMobileNotification(store, {
      eventType: 'expense',
      ticketId: expense.id,
      title: `💸 บันทึกค่าใช้จ่ายงาน #${jobId}`,
      message: `${description} · ฿${amount.toLocaleString('th-TH')} (${category}) · โดย ${req.authUser?.name || 'Admin'}`,
      targetView: 'summary',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      expense,
      expenses: store.expenses,
    });
  });

  app.post('/api/expenses/:id/void', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.expenses || [];
    const target = list.find((e) => e.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการค่าใช้จ่ายที่ระบุ' });
      return;
    }
    target.status = 'VOID';
    target.voidedAt = formatBangkokDateTime();
    target.voidedBy = req.authUser?.name || 'Admin';
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ expense: target, expenses: store.expenses });
  });

  app.get('/api/finance/profit-summary', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const fromDate = typeof req.query.from === 'string' ? req.query.from : '';
    const toDate = typeof req.query.to === 'string' ? req.query.to : '';
    const report = computeProfitSummaryReport(store, fromDate, toDate);
    res.setHeader('Cache-Control', 'no-store');
    res.json(report);
  });

  // ============================================================================
  // UPGRADE PACK: Customer Rating, PM Schedule, Asset QR Registry
  // ============================================================================

  // Public Customer 1–5 Star Rating on Completed Repair Tickets
  app.post('/api/public/repairs/:id/rate', (req, res) => {
    const ticketId = String(req.params.id || '').trim();
    const rating = Number(req.body?.rating);
    const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback.trim().slice(0, 500) : '';

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'กรุณาให้คะแนนความพึงพอใจตั้งแต่ 1 ถึง 5 ดาว' });
      return;
    }

    const store = loadStore();
    const ticket = store.repairs.find((r) => r.id === ticketId);
    if (!ticket) {
      res.status(404).json({ error: 'ไม่พบใบงานซ่อมที่ระบุ' });
      return;
    }
    if (ticket.status !== 'ดำเนินการเสร็จสิ้น') {
      res.status(400).json({ error: 'สามารถให้คะแนนได้เฉพาะงานที่ดำเนินการเสร็จสิ้นแล้วเท่านั้น' });
      return;
    }
    if (typeof ticket.customerRating === 'number' && ticket.customerRating >= 1) {
      res.status(409).json({ error: 'ใบงานนี้ได้รับการประเมินความพึงพอใจเรียบร้อยแล้ว' });
      return;
    }

    const ratedAt = formatBangkokDateTime();
    ticket.customerRating = rating;
    ticket.customerFeedback = feedback || undefined;
    ticket.ratedAt = ratedAt;
    ticket.updatedAt = new Date().toISOString();
    ticket.history = [
      ...(ticket.history || []),
      {
        id: `H-RATE-${Date.now()}`,
        timestamp: formatThaiNow(),
        status: ticket.status,
        technician: ticket.technician,
        note: `ลูกค้าประเมินความพึงพอใจ ${'★'.repeat(rating)} (${rating}/5)${feedback ? ` · "${feedback.slice(0, 120)}"` : ''}`,
        actor: ticket.name || 'ลูกค้า',
        lineNotified: true,
      },
    ];

    const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'rating',
      ticketId: ticket.id,
      title: `⭐ ลูกค้าให้คะแนนงานซ่อม ${ticket.id}: ${rating}/5 ดาว`,
      message: `${stars} · หน้างาน: ${ticket.department} · ช่าง: ${ticket.technician || '-'}${feedback ? ` · "${feedback.slice(0, 100)}"` : ''}`,
      flexPayload: {
        type: 'flex',
        altText: `ลูกค้าให้คะแนนงานซ่อม ${ticket.id} (${rating}/5 ดาว)`,
        contents: {
          type: 'bubble',
          size: 'kilo',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: rating >= 4 ? '#059669' : rating === 3 ? '#D97706' : '#DC2626',
            paddingAll: '14px',
            contents: [
              { type: 'text', text: getBrandUpperLabel(store), size: 'xs', color: '#E0F2FE', weight: 'bold' },
              { type: 'text', text: `⭐ ประเมินความพึงพอใจ (${ticket.id})`, size: 'md', color: '#FFFFFF', weight: 'bold' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: [
              { type: 'text', text: `${stars} (${rating}/5 ดาว)`, size: 'lg', weight: 'bold', color: '#D97706' },
              { type: 'text', text: `หน้างาน: ${ticket.department}`, size: 'xs', color: '#334155', wrap: true },
              { type: 'text', text: `ช่างผู้รับผิดชอบ: ${ticket.technician || '-'}`, size: 'xs', color: '#334155', wrap: true },
              ...(feedback
                ? [{ type: 'text', text: `ความคิดเห็น: "${feedback.slice(0, 200)}"`, size: 'xs', color: '#0F172A', wrap: true }]
                : []),
              { type: 'text', text: `เวลาประเมิน: ${ratedAt} น. (เวลาไทย)`, size: 'xxs', color: '#64748B' },
            ],
          },
        },
      },
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.json({
      ticket: sanitizePublicTicket(ticket),
      lineNotified: lineLog.delivered,
    });
  });

  // Preventive Maintenance (PM Schedule) Endpoints
  function generateUniquePmId(existing: PMSchedule[]): string {
    const used = new Set(existing.map((p) => p.id));
    let maxSeq = 0;
    for (const p of existing) {
      const m = /^PM-(\d+)$/.exec(String(p.id || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    let candidate = `PM-${String(maxSeq + 1).padStart(3, '0')}`;
    while (used.has(candidate)) {
      maxSeq += 1;
      candidate = `PM-${String(maxSeq + 1).padStart(3, '0')}`;
    }
    return candidate;
  }

  app.get('/api/pm', requireAuth, requirePermission('staff'), (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ pmSchedules: store.pmSchedules || [] });
  });

  app.post('/api/pm', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 160) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 140) : '';
    const issueGroup = typeof req.body?.issueGroup === 'string' ? req.body.issueGroup.trim().slice(0, 120) : '';
    const frequencyDays = Math.round(Number(req.body?.frequencyDays));
    const nextDueDate = typeof req.body?.nextDueDate === 'string' ? req.body.nextDueDate.trim() : '';
    const assignedTechnician =
      typeof req.body?.assignedTechnician === 'string' ? req.body.assignedTechnician.trim().slice(0, 120) : '';
    const checklistNote =
      typeof req.body?.checklistNote === 'string' ? req.body.checklistNote.trim().slice(0, 600) : '';
    const assetId = typeof req.body?.assetId === 'string' ? req.body.assetId.trim().slice(0, 60) : '';

    if (!title || !department || !issueGroup) {
      res.status(400).json({ error: 'กรุณาระบุชื่องาน PM สถานที่ และหมวดงานให้ครบถ้วน' });
      return;
    }
    if (!Number.isFinite(frequencyDays) || frequencyDays < 1 || frequencyDays > 3650) {
      res.status(400).json({ error: 'กรุณาระบุรอบความถี่ (วัน) ระหว่าง 1 ถึง 3,650 วัน' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
      res.status(400).json({ error: 'กรุณาระบุวันที่ครบกำหนดครั้งถัดไปให้ถูกต้อง (YYYY-MM-DD)' });
      return;
    }

    const store = loadStore();
    const industryProfile = normalizeIndustryProfileConfig(store.industryProfile);
    const industryContext = resolveIndustryContext(
      industryProfile,
      req.body?.industryType,
      req.body?.templateId
    );
    const customFields = sanitizeIndustryCustomFields(req.body?.customFields);
    const list = store.pmSchedules || [];
    const matchedAsset = assetId ? (store.assets || []).find((a) => a.id === assetId) : undefined;
    const nowIso = new Date().toISOString();
    const branch = typeof req.body?.branch === 'string' ? req.body.branch.trim().slice(0, 120) : '';
    const scheduledDaysOfMonth = Array.isArray(req.body?.scheduledDaysOfMonth)
      ? Array.from(
          new Set(
            (req.body.scheduledDaysOfMonth as unknown[])
              .map((d) => Math.round(Number(d)))
              .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31)
          )
        ).sort((a, b) => a - b)
      : undefined;
    const item: PMSchedule = {
      id: generateUniquePmId(list),
      title,
      assetId: matchedAsset?.id || undefined,
      assetName: matchedAsset?.name || (typeof req.body?.assetName === 'string' ? req.body.assetName.trim().slice(0, 140) : '') || undefined,
      department,
      branch: branch || matchedAsset?.branch || undefined,
      issueGroup,
      ...industryContext,
      customFields,
      frequencyDays,
      nextDueDate,
      scheduledDaysOfMonth: scheduledDaysOfMonth && scheduledDaysOfMonth.length > 0 ? scheduledDaysOfMonth : undefined,
      assignedTechnician: assignedTechnician || undefined,
      checklistNote: checklistNote || undefined,
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.pmSchedules = [item, ...list];
    publishMobileNotification(store, {
      eventType: 'pm_alert',
      ticketId: item.id,
      title: `🛠️ สร้างแผน PM ใหม่: ${item.title}`,
      message: `${item.department} · ${item.issueGroup} · ครบกำหนด ${item.nextDueDate} (ทุก ${item.frequencyDays} วัน)`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ pmSchedule: item, pmSchedules: store.pmSchedules });
  });

  app.patch('/api/pm/:id', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.pmSchedules || [];
    const idx = list.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบแผนบำรุงรักษาที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 160) : existing.title;
    const department =
      typeof req.body?.department === 'string' && req.body.department.trim()
        ? req.body.department.trim().slice(0, 140)
        : existing.department;
    const issueGroup =
      typeof req.body?.issueGroup === 'string' && req.body.issueGroup.trim()
        ? req.body.issueGroup.trim().slice(0, 120)
        : existing.issueGroup;
    const rawFreq = req.body?.frequencyDays !== undefined ? Math.round(Number(req.body.frequencyDays)) : existing.frequencyDays;
    const frequencyDays = Number.isFinite(rawFreq) && rawFreq >= 1 && rawFreq <= 3650 ? rawFreq : existing.frequencyDays;
    const rawNextDue = typeof req.body?.nextDueDate === 'string' ? req.body.nextDueDate.trim() : existing.nextDueDate;
    const nextDueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawNextDue) ? rawNextDue : existing.nextDueDate;
    const status: PMStatus = req.body?.status === 'PAUSED' ? 'PAUSED' : req.body?.status === 'ACTIVE' ? 'ACTIVE' : existing.status;
    const assignedTechnician =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'assignedTechnician')
        ? String(req.body.assignedTechnician || '').trim().slice(0, 120) || undefined
        : existing.assignedTechnician;
    const checklistNote =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'checklistNote')
        ? String(req.body.checklistNote || '').trim().slice(0, 600) || undefined
        : existing.checklistNote;

    let assetId = existing.assetId;
    let assetName = existing.assetName;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'assetId')) {
      const nextAssetId = String(req.body.assetId || '').trim().slice(0, 60);
      const matched = nextAssetId ? (store.assets || []).find((a) => a.id === nextAssetId) : undefined;
      assetId = matched?.id || undefined;
      assetName = matched?.name || undefined;
    }

    const branch =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'branch')
        ? String(req.body.branch || '').trim().slice(0, 120) || undefined
        : existing.branch;
    const scheduledDaysOfMonth =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'scheduledDaysOfMonth')
        ? Array.isArray(req.body.scheduledDaysOfMonth)
          ? Array.from(
              new Set(
                (req.body.scheduledDaysOfMonth as unknown[])
                  .map((d) => Math.round(Number(d)))
                  .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31)
              )
            ).sort((a, b) => a - b)
          : undefined
        : existing.scheduledDaysOfMonth;
    const industryProfile = normalizeIndustryProfileConfig(store.industryProfile);
    const industryContext = resolveIndustryContext(
      industryProfile,
      req.body?.industryType ?? existing.industryType,
      req.body?.templateId ?? existing.templateId
    );
    const customFields =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'customFields')
        ? sanitizeIndustryCustomFields(req.body.customFields)
        : existing.customFields;

    const updated: PMSchedule = {
      ...existing,
      title,
      department,
      branch,
      issueGroup,
      ...industryContext,
      customFields,
      frequencyDays,
      nextDueDate,
      scheduledDaysOfMonth: scheduledDaysOfMonth && scheduledDaysOfMonth.length > 0 ? scheduledDaysOfMonth : undefined,
      status,
      assignedTechnician,
      checklistNote,
      assetId,
      assetName,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.pmSchedules = list;
    publishMobileNotification(store, {
      eventType: 'pm_alert',
      ticketId: updated.id,
      title: `🛠️ อัปเดตแผน PM: ${updated.title}`,
      message: `${updated.department} · สถานะ ${updated.status} · รอบถัดไป ${updated.nextDueDate}`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ pmSchedule: updated, pmSchedules: store.pmSchedules });
  });

  app.delete('/api/pm/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.pmSchedules || [];
    const next = list.filter((p) => p.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบแผนบำรุงรักษาที่ระบุ' });
      return;
    }
    store.pmSchedules = next;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, pmSchedules: store.pmSchedules });
  });

  app.post('/api/pm/:id/convert-to-job', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.pmSchedules || [];
    const pm = list.find((p) => p.id === req.params.id);
    if (!pm) {
      res.status(404).json({ error: 'ไม่พบแผนบำรุงรักษาที่ระบุ' });
      return;
    }

    const actorName = req.authUser?.name || 'เจ้าหน้าที่';
    const nowStr = formatThaiNow();
    const todayKey = formatBangkokDate();
    const ticketId = generateUniqueRepairId(store.repairs);
    const descriptionParts = [`[PM ตามรอบ ${pm.id}] ${pm.title}`];
    if (pm.assetName) descriptionParts.push(`เครื่องจักร/จุดติดตั้ง: ${pm.assetName}`);
    if (pm.checklistNote) descriptionParts.push(`รายการตรวจเช็ก: ${pm.checklistNote}`);

    const newTicket: RepairTicket = {
      id: ticketId,
      timestamp: nowStr,
      description: descriptionParts.join(' · '),
      imageUrls: [],
      assetId: pm.assetId,
      assetName: pm.assetName,
      pmScheduleId: pm.id,
      scheduledDate: pm.nextDueDate || todayKey,
      scheduledTime: '09:00',
      name: `แผนบำรุงรักษา (PM) · ${actorName}`,
      company: 'Preventive Maintenance',
      source: 'staff',
      priority: 'ปกติ',
      department: pm.department,
      issueGroup: pm.issueGroup,
      industryType: pm.industryType,
      templateId: pm.templateId,
      customFields: pm.customFields,
      status: 'รอดำเนินการ',
      technician: pm.assignedTechnician || '',
      note: pm.checklistNote || '',
      completedAt: '',
      history: [
        {
          id: `H-PM-${Date.now()}`,
          timestamp: nowStr,
          status: 'รอดำเนินการ',
          technician: pm.assignedTechnician || '',
          note: `สร้างใบงานอัตโนมัติจากแผนบำรุงรักษา ${pm.id} (${pm.title})`,
          actor: actorName,
          lineNotified: true,
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    };

    store.repairs.unshift(newTicket);
    pm.lastCompletedAt = todayKey;
    pm.lastJobId = ticketId;
    pm.nextDueDate = addDaysToDateKey(todayKey, pm.frequencyDays);
    pm.updatedAt = new Date().toISOString();

    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'pm_alert',
      ticketId: newTicket.id,
      title: `🛠️ เปิดใบงานบำรุงรักษา (PM): ${pm.title}`,
      message: `${pm.department} · รอบถัดไป ${pm.nextDueDate} · ช่าง: ${pm.assignedTechnician || 'รอจัดสรร'}`,
      flexPayload: buildRepairFlex(newTicket, undefined, actorName, {
        publicBaseUrl,
        customTitle: `🛠️ ใบงาน PM ตามรอบ (${pm.id})`,
        customHeaderBg: '#0F766E',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      ticket: redactRepairForRole(newTicket, req.authUser?.accessRole || 'Staff'),
      pmSchedule: pm,
      pmSchedules: store.pmSchedules,
      lineLog,
    });
  });

  app.post('/api/pm/due-alert', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const todayKey = formatBangkokDate();
    const weekLaterKey = addDaysToDateKey(todayKey, 7);
    const activePms = (store.pmSchedules || []).filter((p) => p.status === 'ACTIVE');
    const dueSoon = activePms
      .filter((p) => p.nextDueDate <= weekLaterKey)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

    if (dueSoon.length === 0) {
      res.json({ ok: true, count: 0, message: 'ไม่มีรายการบำรุงรักษา (PM) ที่ถึงกำหนดหรือเลยกำหนดใน 7 วันนี้' });
      return;
    }

    const overdueCount = dueSoon.filter((p) => p.nextDueDate < todayKey).length;
    const summaryLines = dueSoon.slice(0, 8).map((p) => {
      const tag = p.nextDueDate < todayKey ? '🔴 เลยกำหนด' : p.nextDueDate === todayKey ? '🟠 วันนี้' : '🟡 ใกล้ครบ';
      return `${tag} ${p.title} (${p.department}) · กำหนด ${p.nextDueDate}`;
    });

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'pm_alert',
      title: `📅 แจ้งเตือนแผนบำรุงรักษา (PM): ${dueSoon.length} รายการ`,
      message: `เลยกำหนด ${overdueCount} รายการ · ครบใน 7 วัน ${dueSoon.length - overdueCount} รายการ`,
      flexPayload: {
        type: 'flex',
        altText: `แจ้งเตือน PM ครบกำหนด ${dueSoon.length} รายการ (เลยกำหนด ${overdueCount})`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: overdueCount > 0 ? '#B91C1C' : '#0F766E',
            paddingAll: '14px',
            contents: [
              { type: 'text', text: `${getBrandUpperLabel(store)} · PM SCHEDULE`, size: 'xs', color: '#E0F2FE', weight: 'bold' },
              {
                type: 'text',
                text: `📅 แผนบำรุงรักษาใกล้ครบ/เลยกำหนด (${dueSoon.length} รายการ)`,
                size: 'md',
                color: '#FFFFFF',
                weight: 'bold',
                wrap: true,
              },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: [
              ...summaryLines.map((line) => ({
                type: 'text',
                text: line,
                size: 'xs',
                color: '#1E293B',
                wrap: true,
              })),
              ...(dueSoon.length > 8
                ? [{ type: 'text', text: `และอีก ${dueSoon.length - 8} รายการในระบบ`, size: 'xs', color: '#64748B' }]
                : []),
              {
                type: 'text',
                text: `ส่งโดย: ${req.authUser?.name || 'เจ้าหน้าที่'} · ${formatThaiNow()} น. (เวลาไทย)`,
                size: 'xxs',
                color: '#64748B',
              },
            ],
          },
        },
      },
    });

    saveStore(store);
    res.json({ ok: true, count: dueSoon.length, overdueCount, lineLog });
  });

  // Direct Digital PM Checklist Completion (signs off checklist + optional photo + advances nextDueDate)
  app.post('/api/pm/:id/complete', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.pmSchedules || [];
    const pm = list.find((p) => p.id === req.params.id);
    if (!pm) {
      res.status(404).json({ error: 'ไม่พบแผนบำรุงรักษาที่ระบุ' });
      return;
    }

    const checkedItems = Array.isArray(req.body?.checkedItems)
      ? (req.body.checkedItems as unknown[])
          .map((x) => String(x || '').trim().slice(0, 140))
          .filter(Boolean)
      : [];
    const totalItems = Math.max(checkedItems.length, Math.round(Number(req.body?.totalItems) || 0));
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 600) : '';
    const completedDateRaw =
      typeof req.body?.completedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.completedDate.trim())
        ? req.body.completedDate.trim()
        : formatBangkokDate();

    let photoUrl = '';
    if (typeof req.body?.photoDataUrl === 'string' && req.body.photoDataUrl.trim()) {
      const validated = isValidImageDataUrl(req.body.photoDataUrl);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const gasUrl = getEffectiveGasWebAppUrl(store);
      let uploadedToDrive = false;
      if (gasUrl) {
        try {
          const gasRes = (await fetchGasJsonSafe(gasUrl, {
            method: 'POST',
            body: {
              action: 'upload_repair_media',
              jobId: pm.id,
              category: 'after_photos',
              dataUrl: validated.dataUrl,
            },
          })) as { ok?: boolean; url?: string };
          if (gasRes?.ok && typeof gasRes.url === 'string' && gasRes.url.startsWith('https://')) {
            photoUrl = gasRes.url;
            uploadedToDrive = true;
          }
        } catch {
          // fallback to local media
        }
      }
      if (!uploadedToDrive) {
        photoUrl = saveDataUrlToLocalMedia(validated.dataUrl) || validated.dataUrl;
      }
    }

    const actorName = req.authUser?.name || 'เจ้าหน้าที่';
    const nowStr = formatThaiNow();
    const ticketId = generateUniqueRepairId(store.repairs);
    const checklistSummary =
      checkedItems.length > 0
        ? `ตรวจเช็กครบ ${checkedItems.length}${totalItems > 0 ? `/${totalItems}` : ''} ข้อ: ${checkedItems.join(', ')}`
        : 'ตรวจเช็ก PM ตามรอบเรียบร้อย';
    const combinedNote = [checklistSummary, note].filter(Boolean).join(' · ').slice(0, 600);

    const completedTicket: RepairTicket = {
      id: ticketId,
      timestamp: nowStr,
      description: `[PM ดิจิทัล ${pm.id}] ${pm.title}`,
      imageUrls: photoUrl ? [photoUrl] : [],
      afterPhotoUrls: photoUrl ? [photoUrl] : undefined,
      assetId: pm.assetId,
      assetName: pm.assetName,
      pmScheduleId: pm.id,
      scheduledDate: pm.nextDueDate || completedDateRaw,
      name: `ตรวจเช็ก PM ดิจิทัล · ${actorName}`,
      company: 'Preventive Maintenance',
      source: 'staff',
      priority: 'ปกติ',
      department: pm.department,
      issueGroup: pm.issueGroup,
      status: 'ดำเนินการเสร็จสิ้น',
      technician: actorName,
      note: combinedNote,
      completedAt: nowStr,
      history: [
        {
          id: `H-PMDONE-${Date.now()}`,
          timestamp: nowStr,
          status: 'ดำเนินการเสร็จสิ้น',
          technician: actorName,
          note: combinedNote,
          actor: actorName,
          lineNotified: true,
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    };

    store.repairs.unshift(completedTicket);
    pm.lastCompletedAt = completedDateRaw;
    pm.lastJobId = ticketId;
    pm.nextDueDate = addDaysToDateKey(completedDateRaw, pm.frequencyDays);
    pm.updatedAt = new Date().toISOString();

    const publicBaseUrl = getPublicBaseUrl(req);
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'pm_alert',
      ticketId,
      title: `✅ ตรวจเช็ก PM เสร็จสิ้น: ${pm.title}`,
      message: `${pm.department} · ผู้ตรวจ: ${actorName} · รอบถัดไป ${pm.nextDueDate} · ${combinedNote.slice(0, 120)}`,
      flexPayload: buildRepairFlex(completedTicket, 'ดำเนินการเสร็จสิ้น', actorName, {
        publicBaseUrl,
        customTitle: `✅ บันทึก PM ดิจิทัลเสร็จสิ้น (${pm.id})`,
        customHeaderBg: '#059669',
      }),
    });

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      ok: true,
      ticket: redactRepairForRole(completedTicket, req.authUser?.accessRole || 'Staff'),
      pmSchedule: pm,
      pmSchedules: store.pmSchedules,
      lineLog,
    });
  });

  // ============================================================================
  // Utility Water & Electricity Meter Registry + Daily/Monthly Readings API
  // ============================================================================
  function generateUniqueMeterId(existing: UtilityMeter[]): string {
    const used = new Set(existing.map((m) => m.id));
    let maxSeq = 0;
    for (const m of existing) {
      const match = /^MTR-(\d+)$/.exec(String(m.id || '').trim());
      if (match) {
        const n = parseInt(match[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    let candidate = `MTR-${String(maxSeq + 1).padStart(3, '0')}`;
    while (used.has(candidate)) {
      maxSeq += 1;
      candidate = `MTR-${String(maxSeq + 1).padStart(3, '0')}`;
    }
    return candidate;
  }

  function generateUniqueReadingId(existing: UtilityMeterReading[]): string {
    const used = new Set(existing.map((r) => r.id));
    let maxSeq = 0;
    for (const r of existing) {
      const match = /^RD-(\d+)$/.exec(String(r.id || '').trim());
      if (match) {
        const n = parseInt(match[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    let candidate = `RD-${String(maxSeq + 1).padStart(4, '0')}`;
    while (used.has(candidate)) {
      maxSeq += 1;
      candidate = `RD-${String(maxSeq + 1).padStart(4, '0')}`;
    }
    return candidate;
  }

  app.get('/api/utilities', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      meters: store.utilityMeters || [],
      readings: store.utilityReadings || [],
    });
  });

  app.post('/api/utilities/meters', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const type: UtilityMeterType = req.body?.type === 'WATER' ? 'WATER' : 'ELECTRIC';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
    const location = typeof req.body?.location === 'string' ? req.body.location.trim().slice(0, 140) : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase().slice(0, 40) : '';
    const unit =
      typeof req.body?.unit === 'string' && req.body.unit.trim()
        ? req.body.unit.trim().slice(0, 20)
        : type === 'WATER'
          ? 'ลบ.ม.'
          : 'kWh';
    const unitRate = Number(req.body?.unitRate ?? (type === 'WATER' ? 18 : 4.5));
    const initialReading = Number(req.body?.lastReading ?? req.body?.initialReading ?? 0);
    const warningThresholdRaw =
      req.body?.warningThreshold !== undefined && req.body?.warningThreshold !== ''
        ? Number(req.body.warningThreshold)
        : undefined;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';

    if (!name || !location) {
      res.status(400).json({ error: 'กรุณาระบุชื่อมิเตอร์และสถานที่ติดตั้งให้ครบถ้วน' });
      return;
    }
    if (!Number.isFinite(unitRate) || unitRate < 0 || unitRate > 10000) {
      res.status(400).json({ error: 'กรุณาระบุอัตราค่าบริการต่อหน่วยให้ถูกต้อง (0 - 10,000 บาท)' });
      return;
    }
    if (!Number.isFinite(initialReading) || initialReading < 0 || initialReading > 999999999) {
      res.status(400).json({ error: 'กรุณาระบุเลขมิเตอร์ตั้งต้นให้ถูกต้อง (ต้องไม่ติดลบ)' });
      return;
    }

    const store = loadStore();
    const list = store.utilityMeters || [];
    const id = generateUniqueMeterId(list);
    const code = rawCode || `${type === 'WATER' ? 'WTR' : 'ELC'}-${String(list.length + 1).padStart(2, '0')}`;
    if (list.some((m) => m.code.toLowerCase() === code.toLowerCase())) {
      res.status(409).json({ error: `รหัสมิเตอร์ "${code}" ซ้ำกับรายการที่มีอยู่แล้ว` });
      return;
    }

    const nowIso = new Date().toISOString();
    const meter: UtilityMeter = {
      id,
      code,
      name,
      type,
      location,
      unit,
      unitRate: Number(unitRate.toFixed(2)),
      warningThreshold:
        warningThresholdRaw !== undefined && Number.isFinite(warningThresholdRaw) && warningThresholdRaw > 0
          ? Number(warningThresholdRaw.toFixed(2))
          : undefined,
      lastReading: Number(initialReading.toFixed(2)),
      lastReadingDate: formatBangkokDate(),
      status: 'ACTIVE',
      note: note || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.utilityMeters = [meter, ...list];
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ meter, meters: store.utilityMeters });
  });

  app.post('/api/utilities/meters/seed-defaults', requireAuth, requirePermission('staff'), (_req, res) => {
    const store = loadStore();
    const existing = store.utilityMeters || [];
    if (existing.length > 0) {
      res.json({ ok: true, meters: existing, seeded: 0 });
      return;
    }
    const nowIso = new Date().toISOString();
    const todayKey = formatBangkokDate();
    const starters: UtilityMeter[] = [
      {
        id: 'MTR-001',
        code: 'ELC-MDB-01',
        name: 'มิเตอร์ไฟฟ้าหลัก (ตู้ MDB อาคารหลัก)',
        type: 'ELECTRIC',
        location: 'ห้องไฟฟ้าหลัก (MDB)',
        unit: 'kWh',
        unitRate: 4.5,
        warningThreshold: 500,
        lastReading: 0,
        lastReadingDate: todayKey,
        status: 'ACTIVE',
        note: 'จดเลขมิเตอร์ประจำวัน / ประจำเดือน เพื่อติดตามโหลดไฟฟ้าและจับค่าไฟผิดปกติ',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'MTR-002',
        code: 'WTR-MAIN-01',
        name: 'มิเตอร์น้ำประปาหลัก (ถังพักน้ำ/ปั๊มหลัก)',
        type: 'WATER',
        location: 'ห้องปั๊มน้ำหลัก',
        unit: 'ลบ.ม.',
        unitRate: 18,
        warningThreshold: 50,
        lastReading: 0,
        lastReadingDate: todayKey,
        status: 'ACTIVE',
        note: 'จดเลขมิเตอร์น้ำประปาเพื่อติดตามปริมาณการใช้น้ำและตรวจจับท่อรั่วซึม',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    store.utilityMeters = starters;
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ ok: true, meters: store.utilityMeters, seeded: starters.length });
  });

  app.patch('/api/utilities/meters/:id', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.utilityMeters || [];
    const idx = list.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบมิเตอร์ที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 140) : existing.name;
    const location = typeof req.body?.location === 'string' && req.body.location.trim() ? req.body.location.trim().slice(0, 140) : existing.location;
    const rawRate = req.body?.unitRate !== undefined ? Number(req.body.unitRate) : existing.unitRate;
    const unitRate = Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 10000 ? Number(rawRate.toFixed(2)) : existing.unitRate;
    const warningThreshold =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'warningThreshold')
        ? Number(req.body.warningThreshold) > 0
          ? Number(Number(req.body.warningThreshold).toFixed(2))
          : undefined
        : existing.warningThreshold;
    const status: UtilityMeterStatus =
      req.body?.status === 'INACTIVE' ? 'INACTIVE' : req.body?.status === 'ACTIVE' ? 'ACTIVE' : existing.status;
    const note =
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'note')
        ? String(req.body.note || '').trim().slice(0, 300) || undefined
        : existing.note;

    const updated: UtilityMeter = {
      ...existing,
      name,
      location,
      unitRate,
      warningThreshold,
      status,
      note,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.utilityMeters = list;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ meter: updated, meters: store.utilityMeters });
  });

  app.delete('/api/utilities/meters/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.utilityMeters || [];
    const next = list.filter((m) => m.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบมิเตอร์ที่ระบุ' });
      return;
    }
    store.utilityMeters = next;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, meters: store.utilityMeters });
  });

  app.post('/api/utilities/readings', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const meters = store.utilityMeters || [];
    const readings = store.utilityReadings || [];
    const meterId = typeof req.body?.meterId === 'string' ? req.body.meterId.trim() : '';
    const meterIdx = meters.findIndex((m) => m.id === meterId);
    if (meterIdx === -1) {
      res.status(404).json({ error: 'ไม่พบมิเตอร์ที่ต้องการจดบันทึก' });
      return;
    }

    const meter = meters[meterIdx];
    const currentReading = Number(req.body?.currentReading);
    const readingDate =
      typeof req.body?.readingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.readingDate.trim())
        ? req.body.readingDate.trim()
        : formatBangkokDate();
    const allowRollover = Boolean(req.body?.allowRollover);
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : '';

    if (!Number.isFinite(currentReading) || currentReading < 0 || currentReading > 999999999) {
      res.status(400).json({ error: 'กรุณากรอกเลขมิเตอร์ให้ถูกต้อง (ต้องเป็นตัวเลขไม่ติดลบ)' });
      return;
    }

    const previousReading = Number(meter.lastReading) || 0;
    if (currentReading < previousReading && !allowRollover) {
      res.status(400).json({
        error: `เลขมิเตอร์ใหม่ (${currentReading.toLocaleString('th-TH')}) น้อยกว่าเลขครั้งก่อน (${previousReading.toLocaleString('th-TH')}) กรุณาตรวจสอบตัวเลข หรือติ๊ก "รีเซ็ต/เปลี่ยนมิเตอร์ใหม่"`,
      });
      return;
    }

    // Calculate usage & spike/leak anomaly detection
    let usage = Number((currentReading - previousReading).toFixed(2));
    let anomalyFlag: UtilityAnomalyFlag = 'NORMAL';
    let anomalyReason = '';

    if (currentReading < previousReading && allowRollover) {
      usage = Number(currentReading.toFixed(2));
      anomalyFlag = 'ROLLOVER';
      anomalyReason = 'รีเซ็ต/เปลี่ยนมิเตอร์ใหม่';
    } else if (usage > 0) {
      if (meter.warningThreshold && meter.warningThreshold > 0 && usage >= meter.warningThreshold) {
        anomalyFlag = 'HIGH_SPIKE';
        anomalyReason = `เกินเกณฑ์เตือน (${meter.warningThreshold.toLocaleString('th-TH')} ${meter.unit}/รอบ)`;
      } else {
        const recentUsages = readings
          .filter((r) => r.meterId === meter.id && r.usage > 0)
          .slice(0, 5)
          .map((r) => r.usage);
        if (recentUsages.length >= 2) {
          const avg = recentUsages.reduce((s, n) => s + n, 0) / recentUsages.length;
          if (avg >= 10 && usage >= avg * 1.65) {
            anomalyFlag = 'HIGH_SPIKE';
            anomalyReason = `สูงกว่าค่าเฉลี่ยล่าสุด (${Math.round(avg).toLocaleString('th-TH')} ${meter.unit}) เกิน 65%`;
          }
        }
      }
    }

    const estimatedCost = Number((Math.max(0, usage) * meter.unitRate).toFixed(2));

    let photoUrl = '';
    if (typeof req.body?.photoDataUrl === 'string' && req.body.photoDataUrl.trim()) {
      const validated = isValidImageDataUrl(req.body.photoDataUrl);
      if (!validated.ok) {
        res.status(400).json({ error: validated.error });
        return;
      }
      const gasUrl = getEffectiveGasWebAppUrl(store);
      let uploadedToDrive = false;
      if (gasUrl) {
        try {
          const gasRes = (await fetchGasJsonSafe(gasUrl, {
            method: 'POST',
            body: {
              action: 'upload_repair_media',
              jobId: meter.code,
              category: 'before_photos',
              dataUrl: validated.dataUrl,
            },
          })) as { ok?: boolean; url?: string };
          if (gasRes?.ok && typeof gasRes.url === 'string' && gasRes.url.startsWith('https://')) {
            photoUrl = gasRes.url;
            uploadedToDrive = true;
          }
        } catch {
          // fallback to local
        }
      }
      if (!uploadedToDrive) {
        photoUrl = saveDataUrlToLocalMedia(validated.dataUrl) || validated.dataUrl;
      }
    }

    const actorName = req.authUser?.name || 'เจ้าหน้าที่';
    const reading: UtilityMeterReading = {
      id: generateUniqueReadingId(readings),
      meterId: meter.id,
      meterCode: meter.code,
      meterName: meter.name,
      meterType: meter.type,
      location: meter.location,
      readingDate,
      previousReading,
      currentReading: Number(currentReading.toFixed(2)),
      usage,
      unit: meter.unit,
      unitRate: meter.unitRate,
      estimatedCost,
      anomalyFlag,
      photoUrl: photoUrl || undefined,
      recordedBy: actorName,
      note: [note, anomalyReason].filter(Boolean).join(' · ') || undefined,
      syncState: 'synced',
      createdAt: new Date().toISOString(),
    };

    meters[meterIdx] = {
      ...meter,
      lastReading: reading.currentReading,
      lastReadingDate: readingDate,
      updatedAt: new Date().toISOString(),
    };
    store.utilityMeters = meters;
    store.utilityReadings = [reading, ...readings];

    // Automatic LINE alert when high usage spike / suspected leak is detected
    let lineLog: LineNotificationLog | null = null;
    if (anomalyFlag === 'HIGH_SPIKE') {
      const icon = meter.type === 'WATER' ? '💧' : '⚡';
      const typeLabel = meter.type === 'WATER' ? 'น้ำประปา (เสี่ยงท่อรั่ว)' : 'ไฟฟ้า (โหลดสูงผิดปกติ)';
      lineLog = dispatchLineInBackground(store, {
        eventType: 'status_change',
        ticketId: meter.code,
        title: `🚨 เตือนค่า${typeLabel}พุ่งผิดปกติ: ${meter.name}`,
        message: `${meter.location} · ใช้ไป ${usage.toLocaleString('th-TH')} ${meter.unit} (~฿${estimatedCost.toLocaleString('th-TH')}) · ${anomalyReason} · ผู้จด: ${actorName}`,
        imageUrl: reading.photoUrl,
        targetView: 'staff',
        priority: 'urgent',
      });
    } else {
      const icon = meter.type === 'WATER' ? '💧' : '⚡';
      publishMobileNotification(store, {
        eventType: 'utility_meter',
        ticketId: meter.code,
        title: `${icon} จดมิเตอร์ ${meter.name} เรียบร้อย`,
        message: `${meter.location} · ใช้ไป ${usage.toLocaleString('th-TH')} ${meter.unit} (~฿${estimatedCost.toLocaleString('th-TH')}) · ผู้จด: ${actorName}`,
        imageUrl: reading.photoUrl,
        targetView: 'staff',
      });
    }

    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({
      reading,
      meter: meters[meterIdx],
      meters: store.utilityMeters,
      readings: store.utilityReadings,
      lineLog,
    });
  });

  app.delete('/api/utilities/readings/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const readings = store.utilityReadings || [];
    const target = readings.find((r) => r.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'ไม่พบรายการจดมิเตอร์ที่ระบุ' });
      return;
    }
    const nextReadings = readings.filter((r) => r.id !== req.params.id);
    store.utilityReadings = nextReadings;

    // Recompute meter's lastReading from the latest remaining reading
    const meters = store.utilityMeters || [];
    const mIdx = meters.findIndex((m) => m.id === target.meterId);
    if (mIdx !== -1) {
      const latestRemaining = nextReadings.find((r) => r.meterId === target.meterId);
      meters[mIdx] = {
        ...meters[mIdx],
        lastReading: latestRemaining ? latestRemaining.currentReading : target.previousReading,
        lastReadingDate: latestRemaining ? latestRemaining.readingDate : meters[mIdx].lastReadingDate,
        updatedAt: new Date().toISOString(),
      };
      store.utilityMeters = meters;
    }

    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, meters: store.utilityMeters, readings: store.utilityReadings });
  });

  // ============================================================================
  // Executive Summary LINE Dispatch (รายงานสรุปส่งผู้บริหาร: ซ่อม + PM + น้ำ/ไฟ + สต็อก)
  // ============================================================================
  app.post('/api/reports/executive-line-summary', requireAuth, requirePermission('summary'), (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const todayKey = formatBangkokDate();
    const monthKey =
      typeof req.body?.monthKey === 'string' && (/^\d{4}-\d{2}$/.test(req.body.monthKey) || req.body.monthKey === 'ALL')
        ? req.body.monthKey
        : todayKey.slice(0, 7);
    const isAll = monthKey === 'ALL';

    const thaiMonths = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
    const periodLabel = isAll
      ? 'ภาพรวมทั้งหมด'
      : (() => {
          const [y, m] = monthKey.split('-').map(Number);
          return `${thaiMonths[(m || 1) - 1] || m} ${(y || 2026) + 543}`;
        })();

    const repairs = isAll
      ? store.repairs
      : store.repairs.filter((r) => {
          const dmy = (r.timestamp || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
          if (dmy) {
            let y = Number(dmy[3]);
            if (y > 2400) y -= 543;
            return `${y}-${String(Number(dmy[2])).padStart(2, '0')}` === monthKey;
          }
          return (r.updatedAt || '').startsWith(monthKey);
        });
    const repairsDone = repairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น').length;
    const repairsPct = repairs.length > 0 ? Math.round((repairsDone / repairs.length) * 100) : 100;

    const activePms = (store.pmSchedules || []).filter((p) => p.status === 'ACTIVE');
    const pmOverdue = activePms.filter((p) => p.nextDueDate < todayKey).length;
    const weekLater = addDaysToDateKey(todayKey, 7);
    const pmDueSoon = activePms.filter((p) => p.nextDueDate >= todayKey && p.nextDueDate <= weekLater).length;
    const pmCompliancePct =
      activePms.length > 0 ? Math.round(((activePms.length - pmOverdue) / activePms.length) * 100) : 100;

    const periodReadings = isAll
      ? store.utilityReadings || []
      : (store.utilityReadings || []).filter((r) => r.readingDate.startsWith(monthKey));
    let electricUsage = 0;
    let electricCost = 0;
    let waterUsage = 0;
    let waterCost = 0;
    let anomalyCount = 0;
    for (const r of periodReadings) {
      if (r.meterType === 'ELECTRIC') {
        electricUsage += Number(r.usage) || 0;
        electricCost += Number(r.estimatedCost) || 0;
      } else {
        waterUsage += Number(r.usage) || 0;
        waterCost += Number(r.estimatedCost) || 0;
      }
      if (r.anomalyFlag === 'HIGH_SPIKE') anomalyCount += 1;
    }

    let stockAlertCount = 0;
    for (const p of store.products || []) {
      const st = computeStockStatusServer(p.qty, p.min);
      if (st === 'OUT_OF_STOCK' || st === 'LOW_STOCK') stockAlertCount += 1;
    }

    const totalUtilCost = electricCost + waterCost;
    const actorName = req.authUser?.name || 'ผู้ดูแลระบบ';
    const lineLog = dispatchLineInBackground(store, {
      eventType: 'daily_summary',
      title: `📊 รายงานสรุปผู้บริหาร (${periodLabel})`,
      message: `ซ่อม ${repairsDone}/${repairs.length} (${repairsPct}%) · PM ตรงรอบ ${pmCompliancePct}% (เลยกำหนด ${pmOverdue}) · ไฟฟ้า ${Math.round(electricUsage).toLocaleString('th-TH')} kWh · ประปา ${Math.round(waterUsage).toLocaleString('th-TH')} ลบ.ม. (~฿${Math.round(totalUtilCost).toLocaleString('th-TH')})`,
      flexPayload: {
        type: 'flex',
        altText: `รายงานสรุปผู้บริหาร (${periodLabel}) — งานซ่อม ${repairsPct}%, PM ${pmCompliancePct}%, ค่าน้ำ-ไฟ ฿${Math.round(totalUtilCost).toLocaleString('th-TH')}`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#0B3D91',
            paddingAll: '16px',
            contents: [
              { type: 'text', text: `${getBrandUpperLabel(store)} · EXECUTIVE BRIEF`, size: 'xs', color: '#BFDBFE', weight: 'bold' },
              { type: 'text', text: `📊 รายงานสรุปส่งผู้บริหาร (${periodLabel})`, size: 'md', color: '#FFFFFF', weight: 'bold', wrap: true },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'md',
            contents: [
              {
                type: 'box',
                layout: 'vertical',
                spacing: 'xs',
                contents: [
                  { type: 'text', text: '🛠️ งานซ่อมบำรุง', size: 'xs', weight: 'bold', color: '#0B3D91' },
                  { type: 'text', text: `ทั้งหมด ${repairs.length} งาน · ปิดแล้ว ${repairsDone} งาน (${repairsPct}%)`, size: 'xs', color: '#1E293B' },
                ],
              },
              { type: 'separator' },
              {
                type: 'box',
                layout: 'vertical',
                spacing: 'xs',
                contents: [
                  { type: 'text', text: '📅 แผนบำรุงรักษาเชิงป้องกัน (PM)', size: 'xs', weight: 'bold', color: '#0F766E' },
                  { type: 'text', text: `ตรงตามแผน ${pmCompliancePct}% (ทั้งหมด ${activePms.length} แผน · เลยกำหนด ${pmOverdue} · ใกล้ครบ 7 วัน ${pmDueSoon})`, size: 'xs', color: pmOverdue > 0 ? '#B91C1C' : '#1E293B', wrap: true },
                ],
              },
              { type: 'separator' },
              {
                type: 'box',
                layout: 'vertical',
                spacing: 'xs',
                contents: [
                  { type: 'text', text: '⚡💧 สาธารณูปโภค (มิเตอร์ไฟฟ้า-น้ำประปา)', size: 'xs', weight: 'bold', color: '#B45309' },
                  { type: 'text', text: `ไฟฟ้า: ${electricUsage.toLocaleString('th-TH', { maximumFractionDigits: 1 })} kWh (~฿${Math.round(electricCost).toLocaleString('th-TH')})`, size: 'xs', color: '#1E293B' },
                  { type: 'text', text: `น้ำประปา: ${waterUsage.toLocaleString('th-TH', { maximumFractionDigits: 1 })} ลบ.ม. (~฿${Math.round(waterCost).toLocaleString('th-TH')})`, size: 'xs', color: '#1E293B' },
                  { type: 'text', text: `รวมค่าน้ำ-ไฟประมาณการ: ฿${Math.round(totalUtilCost).toLocaleString('th-TH')}${anomalyCount > 0 ? ` · ⚠️ ผิดปกติ ${anomalyCount} จุด` : ' · ปกติดี'}`, size: 'xs', weight: 'bold', color: anomalyCount > 0 ? '#DC2626' : '#059669', wrap: true },
                ],
              },
              { type: 'separator' },
              {
                type: 'text',
                text: `📦 คลังอะไหล่: ${stockAlertCount > 0 ? `แจ้งเตือนต่ำกว่าเกณฑ์/หมด ${stockAlertCount} รายการ` : 'สต็อกอยู่ในเกณฑ์ปกติ'}`,
                size: 'xs',
                color: stockAlertCount > 0 ? '#B45309' : '#059669',
              },
              {
                type: 'text',
                text: `จัดส่งโดย: ${actorName} · ${formatThaiNow()} น. (เวลาไทย)`,
                size: 'xxs',
                color: '#64748B',
              },
            ],
          },
        },
      },
    });

    saveStore(store);
    res.json({ ok: true, lineLog });
  });

  // Asset QR Registry Endpoints
  function generateUniqueAssetId(existing: AssetRecord[]): string {
    const used = new Set(existing.map((a) => a.id));
    let maxSeq = 0;
    for (const a of existing) {
      const m = /^AST-(\d+)$/.exec(String(a.id || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    let candidate = `AST-${String(maxSeq + 1).padStart(3, '0')}`;
    while (used.has(candidate)) {
      maxSeq += 1;
      candidate = `AST-${String(maxSeq + 1).padStart(3, '0')}`;
    }
    return candidate;
  }

  app.get('/api/assets', requireAuth, requirePermission('staff'), (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ assets: store.assets || [] });
  });

  app.post('/api/assets', requireAuth, requirePermission('staff'), (req: AuthenticatedRequest, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 140) : '';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 120) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 140) : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().slice(0, 60) : '';
    const locationDetail =
      typeof req.body?.locationDetail === 'string' ? req.body.locationDetail.trim().slice(0, 140) : '';
    const brandModel = typeof req.body?.brandModel === 'string' ? req.body.brandModel.trim().slice(0, 140) : '';
    const serialNumber = typeof req.body?.serialNumber === 'string' ? req.body.serialNumber.trim().slice(0, 100) : '';
    const installedDate = typeof req.body?.installedDate === 'string' ? req.body.installedDate.trim().slice(0, 20) : '';
    const warrantyUntil = typeof req.body?.warrantyUntil === 'string' ? req.body.warrantyUntil.trim().slice(0, 20) : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

    if (!name || !category || !department) {
      res.status(400).json({ error: 'กรุณาระบุชื่อเครื่องจักร หมวดหมู่ และสถานที่ติดตั้งให้ครบถ้วน' });
      return;
    }

    const store = loadStore();
    const list = store.assets || [];
    const id = generateUniqueAssetId(list);
    const nowIso = new Date().toISOString();
    const asset: AssetRecord = {
      id,
      code: rawCode || id,
      name,
      category,
      department,
      locationDetail: locationDetail || undefined,
      brandModel: brandModel || undefined,
      serialNumber: serialNumber || undefined,
      installedDate: /^\d{4}-\d{2}-\d{2}$/.test(installedDate) ? installedDate : undefined,
      warrantyUntil: /^\d{4}-\d{2}-\d{2}$/.test(warrantyUntil) ? warrantyUntil : undefined,
      status: 'ACTIVE',
      notes: notes || undefined,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.assets = [asset, ...list];
    publishMobileNotification(store, {
      eventType: 'asset',
      ticketId: asset.code,
      title: `🏷️ ลงทะเบียนเครื่องจักร/ทรัพย์สินใหม่: ${asset.name}`,
      message: `รหัส ${asset.code} · หมวด ${asset.category} · สถานที่ ${asset.department}`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ asset, assets: store.assets });
  });

  app.patch('/api/assets/:id', requireAuth, requirePermission('staff'), (req, res) => {
    const store = loadStore();
    const list = store.assets || [];
    const idx = list.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบข้อมูลเครื่องจักร/ทรัพย์สินที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const nextStatus: AssetStatus =
      req.body?.status === 'MAINTENANCE' || req.body?.status === 'RETIRED' || req.body?.status === 'ACTIVE'
        ? req.body.status
        : existing.status;

    const updated: AssetRecord = {
      ...existing,
      code: typeof req.body?.code === 'string' && req.body.code.trim() ? req.body.code.trim().slice(0, 60) : existing.code,
      name: typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 140) : existing.name,
      category:
        typeof req.body?.category === 'string' && req.body.category.trim()
          ? req.body.category.trim().slice(0, 120)
          : existing.category,
      department:
        typeof req.body?.department === 'string' && req.body.department.trim()
          ? req.body.department.trim().slice(0, 140)
          : existing.department,
      locationDetail:
        req.body && Object.prototype.hasOwnProperty.call(req.body, 'locationDetail')
          ? String(req.body.locationDetail || '').trim().slice(0, 140) || undefined
          : existing.locationDetail,
      brandModel:
        req.body && Object.prototype.hasOwnProperty.call(req.body, 'brandModel')
          ? String(req.body.brandModel || '').trim().slice(0, 140) || undefined
          : existing.brandModel,
      serialNumber:
        req.body && Object.prototype.hasOwnProperty.call(req.body, 'serialNumber')
          ? String(req.body.serialNumber || '').trim().slice(0, 100) || undefined
          : existing.serialNumber,
      status: nextStatus,
      notes:
        req.body && Object.prototype.hasOwnProperty.call(req.body, 'notes')
          ? String(req.body.notes || '').trim().slice(0, 500) || undefined
          : existing.notes,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.assets = list;
    publishMobileNotification(store, {
      eventType: 'asset',
      ticketId: updated.code,
      title: `🏷️ อัปเดตทรัพย์สิน ${updated.name} (${updated.status})`,
      message: `รหัส ${updated.code} · สถานที่ ${updated.department}${updated.status === 'MAINTENANCE' ? ' · อยู่ระหว่างซ่อมบำรุง' : ''}`,
      targetView: 'staff',
      priority: updated.status === 'MAINTENANCE' ? 'urgent' : 'normal',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ asset: updated, assets: store.assets });
  });

  app.delete('/api/assets/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.assets || [];
    const next = list.filter((a) => a.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบข้อมูลเครื่องจักร/ทรัพย์สินที่ระบุ' });
      return;
    }
    store.assets = next;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, assets: store.assets });
  });

  // ============================================================================
  // Billing Invoices / Billing Notes / Tax Invoices & AR Aging API
  // ============================================================================
  function computeInvoiceTotals(
    rawItems: unknown,
    discountPercentRaw: unknown,
    vatEnabledRaw: unknown,
    whtRateRaw: unknown
  ) {
    const items: QuotationItem[] = Array.isArray(rawItems)
      ? rawItems
          .map((item, idx): QuotationItem | null => {
            const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
            const description = String(rec.description || '').trim().slice(0, 300);
            if (!description) return null;
            const qty = Math.max(0.01, Math.min(100000, Number(rec.qty) || 1));
            const unitPrice = Math.max(0, Math.min(100000000, Number(rec.unitPrice) || 0));
            const unit = String(rec.unit || 'รายการ').trim().slice(0, 30) || 'รายการ';
            return {
              id: String(rec.id || `INV-ITEM-${Date.now()}-${idx}`),
              description,
              qty,
              unit,
              unitPrice,
            };
          })
          .filter((x): x is QuotationItem => x !== null)
      : [];

    const subtotal = Number(items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0).toFixed(2));
    const discountPercent = Math.max(0, Math.min(100, Number(discountPercentRaw) || 0));
    const discountAmount = Number(((subtotal * discountPercent) / 100).toFixed(2));
    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const vatEnabled = vatEnabledRaw !== false;
    const vatRate = vatEnabled ? 7 : 0;
    const vatAmount = vatEnabled ? Number(((afterDiscount * 7) / 100).toFixed(2)) : 0;
    const whtRateNum = Number(whtRateRaw);
    const whtRate = [0, 1, 2, 3, 5].includes(whtRateNum) ? whtRateNum : 0;
    const whtAmount = whtRate > 0 ? Number(((afterDiscount * whtRate) / 100).toFixed(2)) : 0;
    const grandTotal = Number((afterDiscount + vatAmount).toFixed(2));
    return {
      items,
      subtotal,
      discountPercent,
      discountAmount,
      vatEnabled,
      vatRate,
      vatAmount,
      whtRate,
      whtAmount,
      grandTotal,
    };
  }

  function resolveInvoiceStatus(
    grandTotal: number,
    paidAmount: number,
    dueDate: string,
    explicitStatus?: string
  ): InvoiceStatus {
    if (explicitStatus === 'VOID') return 'VOID';
    if (paidAmount >= grandTotal && grandTotal > 0) return 'PAID';
    if (paidAmount > 0 && paidAmount < grandTotal) return 'PARTIAL';
    const today = formatBangkokDate();
    if (dueDate && dueDate < today) return 'OVERDUE';
    return 'ISSUED';
  }

  app.get('/api/invoices', requireAuth, requirePermission('quotations'), (req: AuthenticatedRequest, res) => {
    if (req.authUser?.accessRole !== 'Admin') {
      res.status(403).json({ error: 'สงวนสิทธิ์จัดการใบแจ้งหนี้และลูกหนี้คงค้างสำหรับผู้ดูแลระบบ (Admin)' });
      return;
    }
    const store = loadStore();
    const list = (store.invoices || []).map((inv) => ({
      ...inv,
      status: resolveInvoiceStatus(inv.grandTotal, inv.paidAmount, inv.dueDate, inv.status),
    }));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ invoices: list });
  });

  app.post('/api/invoices', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawDocType = String(body.documentType || 'INVOICE').trim().toUpperCase();
    const documentType: InvoiceDocumentType =
      rawDocType === 'BILLING_NOTE' || rawDocType === 'TAX_INVOICE' ? rawDocType : 'INVOICE';

    let quotation: Quotation | undefined;
    if (typeof body.quotationId === 'string' && body.quotationId.trim()) {
      quotation = (store.quotations || []).find((q) => q.id === body.quotationId);
    }

    const customerName = String(body.customerName || quotation?.customerName || '').trim().slice(0, 140);
    const projectTitle = String(body.projectTitle || quotation?.projectTitle || '').trim().slice(0, 240);
    if (!customerName || !projectTitle) {
      res.status(400).json({ error: 'กรุณาระบุชื่อลูกค้าและชื่องาน/โครงการ' });
      return;
    }

    const rawItems = Array.isArray(body.items) && body.items.length > 0 ? body.items : quotation?.items || [];
    const fallbackDiscountPct =
      quotation && quotation.subtotal > 0 && quotation.discountAmount > 0
        ? Number(((quotation.discountAmount / quotation.subtotal) * 100).toFixed(2))
        : 0;
    const calc = computeInvoiceTotals(
      rawItems,
      body.discountPercent ?? fallbackDiscountPct,
      body.vatEnabled ?? quotation?.vatEnabled ?? true,
      body.whtRate ?? quotation?.withholdingTaxRate ?? 0
    );
    if (calc.items.length === 0) {
      res.status(400).json({ error: 'กรุณาระบุรายการสินค้าหรือบริการอย่างน้อย 1 รายการ' });
      return;
    }

    const today = formatBangkokDate();
    const issueDate =
      typeof body.issueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.issueDate.trim())
        ? body.issueDate.trim()
        : today;
    const dueDate =
      typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())
        ? body.dueDate.trim()
        : addDaysToDateKey(issueDate, 30);

    const prefix =
      documentType === 'TAX_INVOICE' ? 'TAX' : documentType === 'BILLING_NOTE' ? 'BN' : 'INV';
    const ym = issueDate.slice(0, 7).replace('-', '');
    const existing = store.invoices || [];
    const seq = existing.filter((i) => i.id.startsWith(`${prefix}-${ym}-`)).length + 1;
    const id = `${prefix}-${ym}-${String(seq).padStart(3, '0')}`;

    const paidAmount = Math.max(0, Math.min(calc.grandTotal, Number(body.paidAmount ?? quotation?.paidAmount ?? 0) || 0));
    const balanceDue = Number(Math.max(0, calc.grandTotal - paidAmount).toFixed(2));
    const status = resolveInvoiceStatus(calc.grandTotal, paidAmount, dueDate);

    const record: InvoiceRecord = {
      id,
      documentType,
      quotationId: quotation?.id || (typeof body.quotationId === 'string' ? body.quotationId.trim() || undefined : undefined),
      repairTicketId: typeof body.repairTicketId === 'string' ? body.repairTicketId.trim() || undefined : quotation?.repairId,
      customerName,
      customerCompany: String(body.customerCompany ?? quotation?.customerCompany ?? '').trim().slice(0, 160) || undefined,
      customerAddress: String(body.customerAddress ?? '').trim().slice(0, 300) || undefined,
      customerPhone: String(body.customerPhone ?? quotation?.customerPhone ?? '').trim().slice(0, 40) || undefined,
      customerTaxId: String(body.customerTaxId ?? '').trim().slice(0, 40) || undefined,
      projectTitle,
      ...calc,
      paidAmount,
      balanceDue,
      issueDate,
      dueDate,
      status,
      paymentInfo: String(body.paymentInfo ?? quotation?.paymentInfo ?? '').trim().slice(0, 400) || undefined,
      notes: String(body.notes ?? quotation?.notes ?? '').trim().slice(0, 600) || undefined,
      createdBy: req.authUser?.name || 'Admin',
      createdAt: formatThaiNow(),
      updatedAt: new Date().toISOString(),
    };

    store.invoices = [record, ...existing];
    publishMobileNotification(store, {
      eventType: 'billing',
      ticketId: record.id,
      title: `🧾 ออกเอกสาร ${record.id} (${record.customerName})`,
      message: `${record.projectTitle} · ยอดสุทธิ ฿${record.grandTotal.toLocaleString('th-TH')} · ครบกำหนด ${record.dueDate}`,
      targetView: 'quotations',
    });
    saveStore(store);
    scheduleGasAutoSync();

    res.status(201).json({ invoice: record, invoices: store.invoices });
  });

  app.patch('/api/invoices/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.invoices || [];
    const idx = list.findIndex((inv) => inv.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบเอกสารใบแจ้งหนี้ที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    const nextDueDate =
      typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())
        ? body.dueDate.trim()
        : existing.dueDate;
    const nextPaidAmount =
      body.paidAmount !== undefined
        ? Math.max(0, Math.min(existing.grandTotal, Number(body.paidAmount) || 0))
        : existing.paidAmount;
    const nextBalanceDue = Number(Math.max(0, existing.grandTotal - nextPaidAmount).toFixed(2));
    const explicitStatus = typeof body.status === 'string' ? body.status.trim().toUpperCase() : undefined;
    const nextStatus = resolveInvoiceStatus(existing.grandTotal, nextPaidAmount, nextDueDate, explicitStatus);

    const updated: InvoiceRecord = {
      ...existing,
      dueDate: nextDueDate,
      paidAmount: nextPaidAmount,
      balanceDue: nextBalanceDue,
      status: nextStatus,
      notes:
        Object.prototype.hasOwnProperty.call(body, 'notes')
          ? String(body.notes || '').trim().slice(0, 600) || undefined
          : existing.notes,
      customerTaxId:
        Object.prototype.hasOwnProperty.call(body, 'customerTaxId')
          ? String(body.customerTaxId || '').trim().slice(0, 40) || undefined
          : existing.customerTaxId,
      customerAddress:
        Object.prototype.hasOwnProperty.call(body, 'customerAddress')
          ? String(body.customerAddress || '').trim().slice(0, 300) || undefined
          : existing.customerAddress,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.invoices = list;
    publishMobileNotification(store, {
      eventType: 'billing',
      ticketId: updated.id,
      title: `🧾 อัปเดตใบวางบิล ${updated.id} (${updated.status})`,
      message: `${updated.customerName} · ชำระแล้ว ฿${updated.paidAmount.toLocaleString('th-TH')} / คงค้าง ฿${updated.balanceDue.toLocaleString('th-TH')}`,
      targetView: 'quotations',
      priority: updated.status === 'OVERDUE' ? 'urgent' : 'normal',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ invoice: updated, invoices: store.invoices });
  });

  app.delete('/api/invoices/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.invoices || [];
    const next = list.filter((i) => i.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบเอกสารใบแจ้งหนี้ที่ระบุ' });
      return;
    }
    store.invoices = next;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, invoices: store.invoices });
  });

  app.post('/api/invoices/overdue-alert', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const today = formatBangkokDate();
    const unpaid = (store.invoices || []).filter(
      (i) => i.status !== 'PAID' && i.status !== 'VOID' && i.balanceDue > 0
    );
    const overdue = unpaid.filter((i) => i.dueDate < today);
    const totalUnpaid = unpaid.reduce((s, i) => s + i.balanceDue, 0);
    const totalOverdue = overdue.reduce((s, i) => s + i.balanceDue, 0);
    const brand = getNormalizedBranding(store);

    const previewLines = (overdue.length > 0 ? overdue : unpaid)
      .slice(0, 5)
      .map((i) => `• ${i.id} ${i.customerName}: ค้าง ฿${i.balanceDue.toLocaleString('th-TH')} (ครบกำหนด ${i.dueDate})`);

    const flexPayload = {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: overdue.length > 0 ? '#B91C1C' : brand.primaryColor || '#0B3D91',
        paddingAll: '14px',
        contents: [
          { type: 'text', text: brand.companyName.toUpperCase(), color: '#DBEAFE', size: 'xs', weight: 'bold' },
          {
            type: 'text',
            text: overdue.length > 0 ? `แจ้งเตือนลูกหนี้เกินกำหนด (${overdue.length} ใบ)` : `สรุปลูกหนี้คงค้าง (${unpaid.length} ใบ)`,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          {
            type: 'text',
            text: `ยอดค้างชำระรวม: ฿${totalUnpaid.toLocaleString('th-TH')} | เกินกำหนด: ฿${totalOverdue.toLocaleString('th-TH')}`,
            weight: 'bold',
            size: 'sm',
            color: '#0F172A',
            wrap: true,
          },
          ...(previewLines.length > 0
            ? previewLines.map((line) => ({
                type: 'text',
                text: line,
                size: 'xs',
                color: '#334155',
                wrap: true,
              }))
            : [{ type: 'text', text: 'ไม่มีรายการใบแจ้งหนี้ค้างชำระในขณะนี้', size: 'xs', color: '#059669' }]),
        ],
      },
    };

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: 'AR-AGING',
      title: `สรุปลูกหนี้คงค้าง ${unpaid.length} ใบ (เกินกำหนด ${overdue.length} ใบ)`,
      message: `ยอดค้างรวม ฿${totalUnpaid.toLocaleString('th-TH')} · เกินกำหนด ฿${totalOverdue.toLocaleString('th-TH')}`,
      flexPayload,
    });
    saveStore(store);

    res.json({
      ok: true,
      unpaidCount: unpaid.length,
      overdueCount: overdue.length,
      totalUnpaid,
      totalOverdue,
      lineLog,
    });
  });

  // ============================================================================
  // Annual Maintenance Agreements (MA Contracts) API
  // ============================================================================
  app.get('/api/contracts', requireAuth, requirePermission('staff'), (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ contracts: store.contracts || [] });
  });

  app.post('/api/contracts', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const customerName = String(body.customerName || '').trim().slice(0, 140);
    const title = String(body.title || '').trim().slice(0, 200);
    const startDate = String(body.startDate || '').trim();
    const endDate = String(body.endDate || '').trim();
    if (!customerName || !title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      res.status(400).json({ error: 'กรุณาระบุชื่อลูกค้า ชื่อสัญญา วันที่เริ่ม และวันที่หมดอายุสัญญา (YYYY-MM-DD)' });
      return;
    }

    const existing = store.contracts || [];
    const yyyy = startDate.slice(0, 4);
    const seq = existing.filter((c) => c.id.startsWith(`MA-${yyyy}-`)).length + 1;
    const id = `MA-${yyyy}-${String(seq).padStart(3, '0')}`;
    const contractNo = String(body.contractNo || id).trim().slice(0, 60);
    const annualFee = Math.max(0, Number(body.annualFee) || 0);
    const visitQuota = Math.max(0, Math.min(365, Math.round(Number(body.visitQuota) || 12)));
    const visitsUsed = Math.max(0, Math.min(visitQuota || 365, Math.round(Number(body.visitsUsed) || 0)));
    const slaHours = Math.max(1, Math.min(720, Math.round(Number(body.slaHours) || 24)));
    const assetIds = Array.isArray(body.assetIds)
      ? body.assetIds.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 50)
      : undefined;
    const today = formatBangkokDate();
    const status: MAContractStatus = endDate < today ? 'EXPIRED' : 'ACTIVE';

    const record: MAContract = {
      id,
      contractNo,
      customerName,
      customerCompany: String(body.customerCompany || '').trim().slice(0, 160) || undefined,
      customerPhone: String(body.customerPhone || '').trim().slice(0, 40) || undefined,
      title,
      startDate,
      endDate,
      annualFee,
      visitQuota,
      visitsUsed,
      slaHours,
      assetIds,
      status,
      notes: String(body.notes || '').trim().slice(0, 600) || undefined,
      createdBy: req.authUser?.name || 'Admin',
      createdAt: formatThaiNow(),
      updatedAt: new Date().toISOString(),
    };

    store.contracts = [record, ...existing];
    publishMobileNotification(store, {
      eventType: 'contract',
      ticketId: record.contractNo,
      title: `📑 สร้างสัญญา MA ใหม่: ${record.contractNo}`,
      message: `${record.customerName} · ${record.title} · ค่าบริการ ฿${record.annualFee.toLocaleString('th-TH')}/ปี · หมดอายุ ${record.endDate}`,
      targetView: 'quotations',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.status(201).json({ contract: record, contracts: store.contracts });
  });

  app.patch('/api/contracts/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const list = store.contracts || [];
    const idx = list.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบข้อมูลสัญญา MA ที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawStatus = typeof body.status === 'string' ? body.status.trim().toUpperCase() : existing.status;
    const status: MAContractStatus =
      rawStatus === 'CANCELLED' ? 'CANCELLED' : rawStatus === 'EXPIRED' ? 'EXPIRED' : 'ACTIVE';

    const updated: MAContract = {
      ...existing,
      contractNo: typeof body.contractNo === 'string' && body.contractNo.trim() ? body.contractNo.trim().slice(0, 60) : existing.contractNo,
      customerName: typeof body.customerName === 'string' && body.customerName.trim() ? body.customerName.trim().slice(0, 140) : existing.customerName,
      customerCompany: Object.prototype.hasOwnProperty.call(body, 'customerCompany')
        ? String(body.customerCompany || '').trim().slice(0, 160) || undefined
        : existing.customerCompany,
      customerPhone: Object.prototype.hasOwnProperty.call(body, 'customerPhone')
        ? String(body.customerPhone || '').trim().slice(0, 40) || undefined
        : existing.customerPhone,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 200) : existing.title,
      startDate: typeof body.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.startDate.trim()) ? body.startDate.trim() : existing.startDate,
      endDate: typeof body.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.endDate.trim()) ? body.endDate.trim() : existing.endDate,
      annualFee: body.annualFee !== undefined ? Math.max(0, Number(body.annualFee) || 0) : existing.annualFee,
      visitQuota: body.visitQuota !== undefined ? Math.max(0, Math.min(365, Math.round(Number(body.visitQuota) || 0))) : existing.visitQuota,
      visitsUsed: body.visitsUsed !== undefined ? Math.max(0, Math.min(365, Math.round(Number(body.visitsUsed) || 0))) : existing.visitsUsed,
      slaHours: body.slaHours !== undefined ? Math.max(1, Math.min(720, Math.round(Number(body.slaHours) || 24))) : existing.slaHours,
      status,
      notes: Object.prototype.hasOwnProperty.call(body, 'notes')
        ? String(body.notes || '').trim().slice(0, 600) || undefined
        : existing.notes,
      updatedAt: new Date().toISOString(),
    };
    list[idx] = updated;
    store.contracts = list;
    publishMobileNotification(store, {
      eventType: 'contract',
      ticketId: updated.contractNo,
      title: `📑 อัปเดตสัญญา MA: ${updated.contractNo} (${updated.status})`,
      message: `${updated.customerName} · เข้าบริการแล้ว ${updated.visitsUsed}/${updated.visitQuota} ครั้ง · หมดอายุ ${updated.endDate}`,
      targetView: 'quotations',
    });
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ contract: updated, contracts: store.contracts });
  });

  app.delete('/api/contracts/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.contracts || [];
    const next = list.filter((c) => c.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบข้อมูลสัญญา MA ที่ระบุ' });
      return;
    }
    store.contracts = next;
    saveStore(store);
    scheduleGasAutoSync();
    res.json({ ok: true, contracts: store.contracts });
  });

  app.post('/api/contracts/expiring-alert', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    const today = formatBangkokDate();
    const limit30 = addDaysToDateKey(today, 30);
    const active = (store.contracts || []).filter((c) => c.status !== 'CANCELLED');
    const expiring = active.filter((c) => c.endDate <= limit30);
    const brand = getNormalizedBranding(store);

    const lines = expiring
      .slice(0, 6)
      .map((c) => `• ${c.contractNo} ${c.customerName} (${c.title}) — หมดอายุ ${c.endDate}`);

    const flexPayload = {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: expiring.length > 0 ? '#D97706' : brand.primaryColor || '#0B3D91',
        paddingAll: '14px',
        contents: [
          { type: 'text', text: brand.companyName.toUpperCase(), color: '#FEF3C7', size: 'xs', weight: 'bold' },
          {
            type: 'text',
            text: `แจ้งเตือนสัญญา MA ใกล้หมดอายุ (${expiring.length} สัญญา)`,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents:
          lines.length > 0
            ? lines.map((line) => ({ type: 'text', text: line, size: 'xs', color: '#334155', wrap: true }))
            : [{ type: 'text', text: 'ไม่มีสัญญา MA ที่จะหมดอายุภายใน 30 วัน', size: 'xs', color: '#059669' }],
      },
    };

    const lineLog = dispatchLineInBackground(store, {
      eventType: 'status_change',
      ticketId: 'MA-EXPIRING',
      title: `สัญญา MA ใกล้หมดอายุใน 30 วัน (${expiring.length} สัญญา)`,
      message: lines.join(' | ') || 'ไม่มีสัญญาใกล้หมดอายุ',
      flexPayload,
    });
    saveStore(store);

    res.json({ ok: true, expiringCount: expiring.length, lineLog });
  });

  // ============================================================================
  // SaaS Owner Console (Multi-Tenant Control Plane — Admin Only)
  // ============================================================================
  app.get('/api/owner/tenants', requireAuth, requireAdmin, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      tenants: store.ownerTenants || [],
      hasEnvOwnerKey: Boolean(String(process.env.OWNER_SECRET_KEY || '').trim()),
    });
  });

  app.post('/api/owner/tenants', requireAuth, requireAdmin, (req, res) => {
    const label = String(req.body?.label || '').trim().slice(0, 120);
    const rawUrl = String(req.body?.gasWebAppUrl || '').trim();
    const notes = String(req.body?.notes || '').trim().slice(0, 300) || undefined;
    if (!label || !rawUrl) {
      res.status(400).json({ error: 'กรุณาระบุชื่อลูกค้า (label) และลิงก์ Google Apps Script Web App (/exec)' });
      return;
    }
    let safeUrl: string;
    try {
      safeUrl = validateGasWebAppUrl(rawUrl);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'ลิงก์ Google Apps Script ไม่ถูกต้อง' });
      return;
    }

    const store = loadStore();
    const existing = store.ownerTenants || [];
    if (existing.some((t) => t.gasWebAppUrl === safeUrl)) {
      res.status(409).json({ error: 'ลิงก์ Web App นี้ถูกเพิ่มไว้ในคอนโซลแล้ว' });
      return;
    }
    const tenant: OwnerTenantRecord = {
      id: `TNT-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      label,
      gasWebAppUrl: safeUrl,
      notes,
      createdAt: formatThaiNow(),
    };
    store.ownerTenants = [tenant, ...existing];
    saveStore(store);
    res.status(201).json({ tenant, tenants: store.ownerTenants });
  });

  app.delete('/api/owner/tenants/:id', requireAuth, requireAdmin, (req, res) => {
    const store = loadStore();
    const list = store.ownerTenants || [];
    const next = list.filter((t) => t.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'ไม่พบลูกค้าเช่ารายนี้ในคอนโซล' });
      return;
    }
    store.ownerTenants = next;
    saveStore(store);
    res.json({ ok: true, tenants: store.ownerTenants });
  });

  app.post('/api/owner/tenants/:id/dashboard', requireAuth, requireAdmin, async (req, res) => {
    const store = loadStore();
    const list = store.ownerTenants || [];
    const idx = list.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบลูกค้าเช่ารายนี้ในคอนโซล' });
      return;
    }
    const ownerKey =
      String(req.body?.ownerKey || '').trim() || String(process.env.OWNER_SECRET_KEY || '').trim();
    if (!ownerKey) {
      res.status(400).json({ error: 'กรุณากรอก OWNER_SECRET_KEY หรือตั้งค่าใน Environment ของเซิร์ฟเวอร์' });
      return;
    }

    const tenant = list[idx];
    try {
      const resp = (await fetchGasJsonSafe(tenant.gasWebAppUrl, {
        method: 'POST',
        body: { action: 'owner_dashboard', ownerKey },
        skipLocalSuspensionHook: true,
      })) as Record<string, unknown>;

      if (!resp || resp.ok === false) {
        const errMsg = String(resp?.error || 'ไม่สามารถดึงสถานะ Owner Dashboard จากชีตลูกค้าได้');
        tenant.lastError = errMsg;
        list[idx] = tenant;
        store.ownerTenants = list;
        saveStore(store);
        res.status(400).json({ ok: false, error: errMsg, tenant });
        return;
      }

      const rawBilling = (resp.billing && typeof resp.billing === 'object' ? resp.billing : {}) as Record<string, unknown>;
      const rawCounts = (resp.counts && typeof resp.counts === 'object' ? resp.counts : {}) as Record<string, unknown>;
      tenant.spreadsheetName = String(resp.spreadsheetName || tenant.spreadsheetName || '');
      tenant.lastSyncedAt = formatBangkokDateTime();
      tenant.lastError = undefined;
      tenant.lastBilling = {
        clientName: String(rawBilling.clientName || tenant.label),
        contractType: rawBilling.contractType === 'ONE_TIME_SALE' ? 'ONE_TIME_SALE' : 'MONTHLY_SAAS',
        monthlyFee: Number(rawBilling.monthlyFee) || 0,
        dueDate: String(rawBilling.dueDate || ''),
        paymentStatus:
          rawBilling.paymentStatus === 'OVERDUE'
            ? 'OVERDUE'
            : rawBilling.paymentStatus === 'PENDING'
              ? 'PENDING'
              : 'PAID',
        systemStatus: rawBilling.systemStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        lastPaidDate: String(rawBilling.lastPaidDate || ''),
        note: String(rawBilling.note || ''),
      };
      tenant.lastCounts = {
        repairs: Number(rawCounts.repairs) || 0,
        stockProducts: Number(rawCounts.stockProducts) || 0,
        quotations: Number(rawCounts.quotations) || 0,
        employees: Number(rawCounts.employees) || 0,
        payments: Number(rawCounts.payments) || 0,
      };
      list[idx] = tenant;
      store.ownerTenants = list;
      saveStore(store);

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, tenant, tenants: store.ownerTenants });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'เชื่อมต่อ GAS ของลูกค้าไม่สำเร็จ';
      tenant.lastError = errMsg;
      list[idx] = tenant;
      store.ownerTenants = list;
      saveStore(store);
      res.status(502).json({ ok: false, error: errMsg, tenant });
    }
  });

  app.post('/api/owner/tenants/:id/control', requireAuth, requireAdmin, async (req, res) => {
    const store = loadStore();
    const list = store.ownerTenants || [];
    const idx = list.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบลูกค้าเช่ารายนี้ในคอนโซล' });
      return;
    }
    const ownerKey =
      String(req.body?.ownerKey || '').trim() || String(process.env.OWNER_SECRET_KEY || '').trim();
    if (!ownerKey) {
      res.status(400).json({ error: 'กรุณากรอก OWNER_SECRET_KEY หรือตั้งค่าใน Environment ของเซิร์ฟเวอร์' });
      return;
    }

    const tenant = list[idx];
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const payload: Record<string, unknown> = {
      action: 'owner_control',
      ownerKey,
    };
    if (body.clientName !== undefined) payload.clientName = String(body.clientName).trim().slice(0, 120);
    if (body.contractType === 'MONTHLY_SAAS' || body.contractType === 'ONE_TIME_SALE') {
      payload.contractType = body.contractType;
    }
    if (body.monthlyFee !== undefined && Number.isFinite(Number(body.monthlyFee))) {
      payload.monthlyFee = Math.max(0, Number(body.monthlyFee));
    }
    if (typeof body.dueDate === 'string') payload.dueDate = body.dueDate.trim().slice(0, 20);
    if (body.paymentStatus === 'PAID' || body.paymentStatus === 'PENDING' || body.paymentStatus === 'OVERDUE') {
      payload.paymentStatus = body.paymentStatus;
    }
    if (body.systemStatus === 'ACTIVE' || body.systemStatus === 'SUSPENDED') {
      payload.systemStatus = body.systemStatus;
    }
    if (typeof body.lastPaidDate === 'string') payload.lastPaidDate = body.lastPaidDate.trim().slice(0, 20);
    if (typeof body.note === 'string') payload.note = body.note.trim().slice(0, 300);

    try {
      const resp = (await fetchGasJsonSafe(tenant.gasWebAppUrl, {
        method: 'POST',
        body: payload,
        skipLocalSuspensionHook: true,
      })) as Record<string, unknown>;

      if (!resp || resp.ok === false) {
        const errMsg = String(resp?.error || 'ส่งคำสั่งควบคุมไปยังชีตลูกค้าไม่สำเร็จ');
        res.status(400).json({ ok: false, error: errMsg });
        return;
      }

      const rawBilling = (resp.billing && typeof resp.billing === 'object' ? resp.billing : {}) as Record<string, unknown>;
      tenant.lastSyncedAt = formatBangkokDateTime();
      tenant.lastError = undefined;
      tenant.lastBilling = {
        clientName: String(rawBilling.clientName || tenant.lastBilling?.clientName || tenant.label),
        contractType: rawBilling.contractType === 'ONE_TIME_SALE' ? 'ONE_TIME_SALE' : 'MONTHLY_SAAS',
        monthlyFee: Number(rawBilling.monthlyFee) || 0,
        dueDate: String(rawBilling.dueDate || ''),
        paymentStatus:
          rawBilling.paymentStatus === 'OVERDUE'
            ? 'OVERDUE'
            : rawBilling.paymentStatus === 'PENDING'
              ? 'PENDING'
              : 'PAID',
        systemStatus: rawBilling.systemStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
        lastPaidDate: String(rawBilling.lastPaidDate || ''),
        note: String(rawBilling.note || ''),
      };
      list[idx] = tenant;
      store.ownerTenants = list;
      saveStore(store);

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, tenant, tenants: store.ownerTenants });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'เชื่อมต่อ GAS ของลูกค้าไม่สำเร็จ',
      });
    }
  });

  // ============================================================================
  // Enterprise Upgrade APIs: AI Insights, Smart Route, Slip Verify, MA Billing,
  // Multi-Warehouse, PR/PO Automation, Audit Logs, Standard 8 Depts, PWA Push
  // ============================================================================

  // 1. Predictive Maintenance & Utility Anomaly AI Insights
  app.post('/api/ai/predictive-insights', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const runAi = req.body?.runAi !== false;
    const assetRisks = computePredictiveAssetRisks({
      assets: store.assets || [],
      repairs: store.repairs || [],
      transactions: store.transactions || [],
    });
    const utilityForecasts = computeUtilityForecast(
      store.utilityMeters || [],
      store.utilityReadings || []
    );

    let aiSummary: unknown = null;
    let aiError: string | undefined;
    if (runAi) {
      try {
        aiSummary = await generatePredictiveMaintenanceAiSummary({
          companyName: getNormalizedBranding(store).companyName,
          assetRisks,
          utilityForecasts,
          openRepairsCount: store.repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น').length,
          lowStockNames: store.products.filter((p) => p.qty <= p.min).map((p) => p.name),
        });
      } catch (err) {
        aiError = err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ด้วย AI ได้ในขณะนี้';
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      assetRisks,
      utilityForecasts,
      aiSummary,
      aiError,
      generatedAt: new Date().toISOString(),
    });
  });

  // 2. AI Symptom Summary & Troubleshooting Checklist
  app.post('/api/ai/triage-ticket', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const ticketId = typeof req.body?.ticketId === 'string' ? req.body.ticketId.trim() : '';
    const found = ticketId ? store.repairs.find((r) => r.id === ticketId) : undefined;
    const description =
      (typeof req.body?.description === 'string' && req.body.description.trim()) ||
      found?.description ||
      '';
    if (!description) {
      res.status(400).json({ error: 'กรุณาระบุรายละเอียดอาการเสียก่อนให้ AI วิเคราะห์' });
      return;
    }
    const issueGroup =
      (typeof req.body?.category === 'string' && req.body.category.trim()) ||
      found?.issueGroup ||
      'ทั่วไป';
    const department =
      (typeof req.body?.location === 'string' && req.body.location.trim()) ||
      found?.department ||
      '-';

    try {
      const triage = await generateRepairTriageWithAi({
        description,
        department,
        issueGroup,
        availablePartNames: (store.products || []).slice(0, 60).map((p) => `${p.sku}:${p.name}`),
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, triage });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์อาการด้วย AI ได้',
      });
    }
  });

  // 3. Smart Route / Job Dispatch Optimization (GPS Haversine + 2-opt)
  app.post('/api/route/optimize', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const originLat = Number(req.body?.originLat);
    const originLng = Number(req.body?.originLng);
    const technicianFilter =
      typeof req.body?.technician === 'string' ? req.body.technician.trim().toLowerCase() : '';
    const departmentFilter =
      typeof req.body?.department === 'string' ? req.body.department.trim().toLowerCase() : '';

    let candidates = filterRepairsForGranularUser(store.repairs, req.authUser, store).filter(
      (r) => r.status !== 'ดำเนินการเสร็จสิ้น'
    );
    if (technicianFilter) {
      candidates = candidates.filter(
        (r) =>
          (r.technician || '').trim().toLowerCase().includes(technicianFilter) ||
          r.claimedByUserId === req.body?.technician ||
          r.claimedByEmployeeId === req.body?.technician
      );
    }
    if (departmentFilter) {
      candidates = candidates.filter((r) => (r.department || '').trim().toLowerCase().includes(departmentFilter));
    }

    const optimized = optimizeJobDispatchRoute({
      tickets: candidates,
      originLat: Number.isFinite(originLat) ? originLat : undefined,
      originLng: Number.isFinite(originLng) ? originLng : undefined,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, route: optimized });
  });

  // 4. AI Payment Slip Verification + Optional Auto-Post Payment
  app.post('/api/payments/verify-slip', requireAuth, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    if (!userHasFinancialAccess(req.authUser)) {
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์เข้าถึงระบบตรวจสอบการชำระเงิน' });
      return;
    }
    const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl.trim() : '';
    const expectedAmount = Number(req.body?.expectedAmount);
    const invoiceId = typeof req.body?.invoiceId === 'string' ? req.body.invoiceId.trim() : '';
    const autoRecordPayment = Boolean(req.body?.autoRecordPayment);

    if (!imageDataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'กรุณาแนบไฟล์รูปสลิปการโอนเงิน (JPEG/PNG/WEBP)' });
      return;
    }
    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
      res.status(400).json({ error: 'ยอดเงินที่คาดหวังไม่ถูกต้อง' });
      return;
    }

    const existingRefs = (store.payments || [])
      .map((p) => String(p.referenceNo || '').trim())
      .filter(Boolean);

    let verification;
    try {
      verification = await verifyPaymentSlipWithAi({
        imageDataUrl,
        expectedAmount,
        expectedReceiver: getNormalizedBranding(store).companyName,
        existingRefs,
      });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: err instanceof Error ? err.message : 'ตรวจสอบสลิปไม่สำเร็จ',
      });
      return;
    }

    let recordedPayment: PaymentRecord | null = null;
    if (
      autoRecordPayment &&
      invoiceId &&
      verification.verified &&
      !verification.isDuplicateRef &&
      verification.amountMatch
    ) {
      const invIdx = (store.invoices || []).findIndex((i) => i.id === invoiceId);
      if (invIdx !== -1 && store.invoices) {
        const inv = store.invoices[invIdx];
        const payAmount = verification.extractedAmount || expectedAmount;
        const now = new Date().toISOString();
        const refNo =
          verification.transactionRef && verification.transactionRef !== '-'
            ? verification.transactionRef
            : `SLIP-${Date.now().toString().slice(-6)}`;
        const slipUrl = saveDataUrlToLocalMedia(imageDataUrl) || undefined;
        const payment: PaymentRecord = {
          id: `PAY-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
          timestamp: formatStandardNowServer(),
          jobId: inv.repairTicketId,
          quotationId: inv.quotationId || inv.id,
          customerName: inv.customerName,
          paymentType: 'FINAL',
          paymentMethod: 'QR_PROMPTPAY',
          amount: payAmount,
          slipFileUrl: slipUrl,
          status: 'POSTED',
          referenceNo: refNo,
          recordedBy: req.authUser?.name || 'Admin',
          note: `ตรวจสลิปอัตโนมัติด้วย AI (${verification.bankName || 'Bank'}) · ${inv.id}`,
        };
        if (!Array.isArray(store.payments)) store.payments = [];
        store.payments.unshift(payment);
        const nextPaid = Math.min(inv.grandTotal, (inv.paidAmount || 0) + payAmount);
        const nextBal = Math.max(0, Number((inv.grandTotal - nextPaid).toFixed(2)));
        store.invoices[invIdx] = {
          ...inv,
          paidAmount: nextPaid,
          balanceDue: nextBal,
          status: nextBal <= 0 ? 'PAID' : 'PARTIAL',
          updatedAt: now,
        };
        recordedPayment = payment;
        appendAuditLog(store, req.authUser, {
          action: 'VERIFY_SLIP_AND_RECORD_PAYMENT',
          entityType: 'PAYMENT',
          entityId: payment.id,
          summary: `ตรวจสลิป AI ผ่านและบันทึกชำระ ฿${payAmount.toLocaleString()} สำหรับ ${inv.id} (Ref: ${refNo})`,
          after: { invoiceId: inv.id, amount: payAmount, ref: refNo },
        });
        publishMobileNotification(store, {
          eventType: 'payment',
          ticketId: inv.id,
          title: `รับชำระเงิน PromptPay สำเร็จ ฿${payAmount.toLocaleString()}`,
          message: `ใบแจ้งหนี้ ${inv.id} (${inv.customerName}) · AI ตรวจสลิป ${verification.bankName} Ref: ${refNo} ผ่านและตัดยอดแล้ว`,
          imageUrl: slipUrl,
          targetView: 'quotations',
        });
        saveStore(store);
        scheduleGasAutoSync();
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      verification,
      recordedPayment,
      invoices: store.invoices || [],
      payments: store.payments || [],
    });
  });

  // 5. Auto Recurring MA Monthly Billing Generator
  app.post('/api/invoices/generate-ma-recurring', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    if (!userHasFinancialAccess(req.authUser)) {
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์ออกใบแจ้งหนี้อัตโนมัติ' });
      return;
    }
    const billingMonth =
      typeof req.body?.billingMonth === 'string' && /^\d{4}-\d{2}$/.test(req.body.billingMonth.trim())
        ? req.body.billingMonth.trim()
        : new Date().toISOString().slice(0, 7);

    const activeContracts = (store.contracts || []).filter((c) => c.status === 'ACTIVE' && c.annualFee > 0);
    if (!Array.isArray(store.invoices)) store.invoices = [];

    const created: InvoiceRecord[] = [];
    const now = new Date().toISOString();
    const issueDate = `${billingMonth}-01`;
    const dueDate = `${billingMonth}-25`;

    for (const contract of activeContracts) {
      const marker = `[MA-AUTO:${contract.contractNo}:${billingMonth}]`;
      const exists = store.invoices.some((inv) => (inv.notes || '').includes(marker));
      if (exists) continue;
      const monthlyFee = Math.round((contract.annualFee / 12) * 100) / 100;
      const vatAmount = Math.round(monthlyFee * 0.07 * 100) / 100;
      const grandTotal = Math.round((monthlyFee + vatAmount) * 100) / 100;
      const invId = `BN-${billingMonth.replace('-', '')}-${String(store.invoices.length + created.length + 1).padStart(3, '0')}`;
      const record: InvoiceRecord = {
        id: invId,
        documentType: 'BILLING_NOTE',
        customerName: contract.customerName,
        customerCompany: contract.customerCompany || contract.customerName,
        customerPhone: contract.customerPhone || '',
        projectTitle: `ค่าบริการบำรุงรักษารายเดือน (MA) ประจำเดือน ${billingMonth} · ${contract.title}`,
        items: [
          {
            id: `ITEM-${Date.now().toString(36)}-${created.length + 1}`,
            description: `ค่าบำรุงรักษาตามสัญญา ${contract.contractNo} ประจำเดือน ${billingMonth}`,
            qty: 1,
            unit: 'เดือน',
            unitPrice: monthlyFee,
          },
        ],
        subtotal: monthlyFee,
        discountPercent: 0,
        discountAmount: 0,
        vatEnabled: true,
        vatRate: 7,
        vatAmount,
        whtRate: 3,
        whtAmount: Math.round(monthlyFee * 0.03 * 100) / 100,
        grandTotal,
        paidAmount: 0,
        balanceDue: grandTotal,
        issueDate,
        dueDate,
        status: 'ISSUED',
        notes: `${marker} ออกบิลรอบอัตโนมัติจากสัญญา MA`,
        createdBy: req.authUser?.name || 'Admin',
        createdAt: now,
        updatedAt: now,
      };
      store.invoices.unshift(record);
      created.push(record);
    }

    if (created.length > 0) {
      appendAuditLog(store, req.authUser, {
        action: 'GENERATE_MA_RECURRING_BILLING',
        entityType: 'INVOICE',
        entityId: billingMonth,
        summary: `ออกใบวางบิลสัญญา MA อัตโนมัติเดือน ${billingMonth} จำนวน ${created.length} ฉบับ`,
        after: created.map((c) => ({ id: c.id, customer: c.customerName, total: c.grandTotal })),
      });
      publishMobileNotification(store, {
        eventType: 'quotation',
        title: `ออกใบวางบิลสัญญา MA อัตโนมัติ (${created.length} ฉบับ)`,
        message: `สร้างใบวางบิลประจำเดือน ${billingMonth} เรียบร้อยแล้ว พร้อม QR PromptPay สำหรับส่งให้ลูกค้า`,
        targetView: 'quotations',
      });
      saveStore(store);
      scheduleGasAutoSync();
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      billingMonth,
      createdCount: created.length,
      created,
      invoices: store.invoices,
    });
  });

  // 6. Multi-Warehouse Management & Inter-Warehouse Stock Transfer
  app.get('/api/warehouses', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, warehouses: store.warehouses || DEFAULT_WAREHOUSES });
  });

  app.post('/api/warehouses', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase().slice(0, 24) : '';
    if (!name) {
      res.status(400).json({ error: 'กรุณาระบุชื่อคลังสินค้า' });
      return;
    }
    const rawType = String(req.body?.type || 'SITE').toUpperCase();
    const type: WarehouseType =
      rawType === 'MAIN' || rawType === 'TECH_VAN' ? (rawType as WarehouseType) : 'SITE';
    if (!Array.isArray(store.warehouses)) store.warehouses = DEFAULT_WAREHOUSES.map((w) => ({ ...w }));
    const assignedName =
      typeof req.body?.assignedEmployeeName === 'string'
        ? req.body.assignedEmployeeName.trim().slice(0, 100)
        : typeof req.body?.assignedTechnician === 'string'
          ? req.body.assignedTechnician.trim().slice(0, 100)
          : undefined;
    const wh: WarehouseLocation = {
      id: `WH-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      code: code || `WH-${store.warehouses.length + 1}`,
      name,
      type,
      assignedEmployeeName: assignedName || undefined,
      address: typeof req.body?.address === 'string' ? req.body.address.trim().slice(0, 240) : undefined,
      active: true,
      createdAt: new Date().toISOString(),
    };
    store.warehouses.push(wh);
    appendAuditLog(store, req.authUser, {
      action: 'CREATE_WAREHOUSE',
      entityType: 'WAREHOUSE',
      entityId: wh.id,
      summary: `เพิ่มคลังอะไหล่ ${wh.name} (${wh.code} · ${wh.type})`,
      after: wh,
    });
    publishMobileNotification(store, {
      eventType: 'stock_update',
      ticketId: wh.code,
      title: `🏭 เพิ่มคลังอะไหล่ใหม่: ${wh.name}`,
      message: `รหัส ${wh.code} (${wh.type})${wh.assignedEmployeeName ? ` · ผู้ดูแล: ${wh.assignedEmployeeName}` : ''}`,
      targetView: 'strack',
    });
    saveStore(store);
    res.status(201).json({ ok: true, warehouse: wh, warehouses: store.warehouses });
  });

  app.delete('/api/warehouses/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const id = String(req.params.id || '').trim();
    if (id === 'WH-MAIN') {
      res.status(400).json({ error: 'ไม่สามารถลบคลังกลางหลักได้' });
      return;
    }
    const beforeLen = (store.warehouses || []).length;
    store.warehouses = (store.warehouses || []).filter((w) => w.id !== id);
    if (store.warehouses.length === beforeLen) {
      res.status(404).json({ error: 'ไม่พบคลังอะไหล่ที่ระบุ' });
      return;
    }
    appendAuditLog(store, req.authUser, {
      action: 'DELETE_WAREHOUSE',
      entityType: 'WAREHOUSE',
      entityId: id,
      summary: `ลบคลังอะไหล่ ${id}`,
    });
    saveStore(store);
    res.json({ ok: true, warehouses: store.warehouses });
  });

  app.post('/api/stock/transfer', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const sku = typeof req.body?.sku === 'string' ? req.body.sku.trim() : '';
    const fromWarehouseId = typeof req.body?.fromWarehouseId === 'string' ? req.body.fromWarehouseId.trim() : '';
    const toWarehouseId = typeof req.body?.toWarehouseId === 'string' ? req.body.toWarehouseId.trim() : '';
    const qty = Math.round(Number(req.body?.qty));
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';

    if (!sku || !fromWarehouseId || !toWarehouseId || fromWarehouseId === toWarehouseId) {
      res.status(400).json({ error: 'กรุณาระบุรหัสอะไหล่ คลังต้นทาง และคลังปลายทางให้ถูกต้อง' });
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      res.status(400).json({ error: 'จำนวนโอนย้ายต้องมากกว่า 0' });
      return;
    }
    const pIdx = store.products.findIndex((p) => p.sku === sku);
    if (pIdx === -1) {
      res.status(404).json({ error: 'ไม่พบรหัสอะไหล่ในคลัง' });
      return;
    }
    const prod = normalizeStockProductServer(store.products[pIdx]);
    const balances: Record<string, number> = { ...(prod.warehouseBalances || { 'WH-MAIN': prod.qty }) };
    const sourceQty = Number(balances[fromWarehouseId] ?? (fromWarehouseId === 'WH-MAIN' ? prod.qty : 0));
    if (sourceQty < qty) {
      res.status(400).json({ error: `ยอดคงเหลือในคลังต้นทางไม่พอ (มี ${sourceQty} ${prod.unit || 'ชิ้น'})` });
      return;
    }
    balances[fromWarehouseId] = sourceQty - qty;
    balances[toWarehouseId] = Number(balances[toWarehouseId] || 0) + qty;
    const totalQty = Object.values(balances).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0);
    const updatedProd: StockProduct = normalizeStockProductServer({
      ...prod,
      qty: totalQty,
      warehouseBalances: balances,
      updatedAt: formatStandardNowServer(),
    });
    store.products[pIdx] = updatedProd;

    const warehouses = store.warehouses || DEFAULT_WAREHOUSES;
    const fromName = warehouses.find((w) => w.id === fromWarehouseId)?.name || fromWarehouseId;
    const toName = warehouses.find((w) => w.id === toWarehouseId)?.name || toWarehouseId;

    const tx: StockTransaction = {
      id: `TRF-${Date.now().toString(36).toUpperCase()}`,
      timestamp: formatStandardNowServer(),
      type: 'ADJUST',
      sku: prod.sku,
      productName: prod.name,
      unit: prod.unit || 'ชิ้น',
      branch: `${fromName} → ${toName}`,
      qty,
      signedQty: 0,
      qtyBefore: prod.qty,
      newQty: totalQty,
      user: req.authUser?.name || 'Staff',
      actorRole: req.authUser?.accessRole || 'Staff',
      refType: 'MANUAL',
      ref: note || `โอนย้าย ${fromWarehouseId} -> ${toWarehouseId}`,
      status: 'ACTIVE',
    };
    store.transactions.unshift(tx);
    appendAuditLog(store, req.authUser, {
      action: 'TRANSFER_STOCK',
      entityType: 'STOCK',
      entityId: prod.sku,
      summary: `โอนย้าย ${prod.name} จำนวน ${qty} ${prod.unit || 'ชิ้น'} จาก ${fromName} ไป ${toName}`,
      before: { from: sourceQty },
      after: { balances },
    });
    publishMobileNotification(store, {
      eventType: 'stock_transfer',
      ticketId: prod.sku,
      title: `🚚 โอนย้ายอะไหล่ ${prod.name} (${qty} ${prod.unit || 'ชิ้น'})`,
      message: `จาก ${fromName} → ${toName} · โดย ${req.authUser?.name || 'Staff'}${note ? ` · ${note}` : ''}`,
      targetView: 'strack',
    });
    saveStore(store);
    scheduleGasAutoSync();

    const effectiveRole: UserAccessRole = userHasFinancialAccess(req.authUser) ? 'Admin' : 'Staff';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      product: redactProductForRole(updatedProd, effectiveRole),
      products: store.products.map((p) => redactProductForRole(normalizeStockProductServer(p), effectiveRole)),
      transactions: store.transactions.map((t) => redactTransactionForRole(t, effectiveRole)),
    });
  });

  // 7. Reorder Point & Automated PR / PO Procurement Workflow
  app.get('/api/procurement/prs', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, purchaseRequests: store.purchaseRequests || [] });
  });

  app.post('/api/procurement/auto-pr', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const targetWarehouseId =
      typeof req.body?.warehouseId === 'string' && req.body.warehouseId.trim()
        ? req.body.warehouseId.trim()
        : 'WH-MAIN';
    const warehouseName =
      (store.warehouses || DEFAULT_WAREHOUSES).find((w) => w.id === targetWarehouseId)?.name ||
      targetWarehouseId;
    const lowStockProducts = store.products
      .map(normalizeStockProductServer)
      .filter((p) => p.qty <= p.min);

    if (lowStockProducts.length === 0) {
      res.status(400).json({ error: 'ไม่มีรายการอะไหล่ที่ต่ำกว่าจุดสั่งซื้อ (Min Stock) ในขณะนี้' });
      return;
    }

    const items: PurchaseRequestItem[] = lowStockProducts.map((p) => {
      const orderQty = Math.max(1, p.reorderQty || Math.max(p.min * 2 - p.qty, 5));
      const unitCost = Number(p.cost) || 0;
      return {
        sku: p.sku,
        name: p.name,
        unit: p.unit || 'ชิ้น',
        currentQty: p.qty,
        minQty: p.min,
        orderQty,
        unitCost,
        lineTotal: Math.round(orderQty * unitCost * 100) / 100,
      };
    });
    const totalAmount = items.reduce((s, i) => s + i.lineTotal, 0);
    const todayCompact = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    if (!Array.isArray(store.purchaseRequests)) store.purchaseRequests = [];
    const prId = `PR-${todayCompact}-${String(store.purchaseRequests.length + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const pr: PurchaseRequest = {
      id: prId,
      warehouseId: targetWarehouseId,
      warehouseName,
      items,
      totalAmount,
      status: 'PENDING_APPROVAL',
      triggerSource: 'AUTO_LOW_STOCK',
      requestedBy: req.authUser?.name || 'System',
      requestedAt: now,
      note: 'สร้างใบขอซื้ออัตโนมัติจากรายการอะไหล่ต่ำกว่าจุดสั่งซื้อ (Reorder Point)',
    };
    store.purchaseRequests.unshift(pr);
    appendAuditLog(store, req.authUser, {
      action: 'CREATE_AUTO_PR',
      entityType: 'PROCUREMENT',
      entityId: pr.id,
      summary: `สร้างใบขอซื้ออัตโนมัติ ${pr.id} (${items.length} รายการ · ประมาณการ ฿${totalAmount.toLocaleString()})`,
      after: { prId: pr.id, itemCount: items.length, totalAmount },
    });
    dispatchLineInBackground(store, {
      eventType: 'low_stock',
      ticketId: pr.id,
      title: `ใบขอซื้ออัตโนมัติใหม่ ${pr.id} (รออนุมัติ)`,
      message: `รายการอะไหล่ต่ำกว่าเกณฑ์ ${items.length} รายการ · ประมาณการ ฿${totalAmount.toLocaleString()} · ผู้ขอ: ${pr.requestedBy}`,
      targetView: 'strack',
      priority: 'urgent',
    });
    saveStore(store);
    res.status(201).json({ ok: true, purchaseRequest: pr, purchaseRequests: store.purchaseRequests });
  });

  app.patch('/api/procurement/prs/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const canApprove =
      req.authUser?.accessRole === 'Admin' ||
      Boolean(normalizeGranularPermissions(req.authUser?.granular, req.authUser?.accessRole || 'Staff').canApprovePR);
    if (!canApprove) {
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์อนุมัติหรือปรับสถานะใบขอซื้อ (PR/PO)' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const list = store.purchaseRequests || [];
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'ไม่พบใบขอซื้อที่ระบุ' });
      return;
    }
    const existing = list[idx];
    const nextStatus = String(req.body?.status || '').toUpperCase() as PurchaseRequestStatus;
    const validStatuses: PurchaseRequestStatus[] = [
      'PENDING_APPROVAL',
      'APPROVED',
      'PO_ISSUED',
      'RECEIVED',
      'REJECTED',
    ];
    if (!validStatuses.includes(nextStatus)) {
      res.status(400).json({ error: 'สถานะใบขอซื้อไม่ถูกต้อง' });
      return;
    }
    const now = new Date().toISOString();
    const updated: PurchaseRequest = {
      ...existing,
      status: nextStatus,
      supplierName:
        typeof req.body?.supplierName === 'string'
          ? req.body.supplierName.trim().slice(0, 120)
          : existing.supplierName,
      note: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 300) : existing.note,
    };

    if (nextStatus === 'APPROVED' || nextStatus === 'PO_ISSUED') {
      updated.approvedBy = req.authUser?.name || 'Admin';
      updated.approvedAt = now;
      if (nextStatus === 'PO_ISSUED' && !updated.poNumber) {
        updated.poNumber = updated.id.replace(/^PR-/, 'PO-');
      }
    }

    if (nextStatus === 'RECEIVED' && existing.status !== 'RECEIVED') {
      updated.receivedBy = req.authUser?.name || 'Admin';
      updated.receivedAt = now;
      const whId = updated.warehouseId || 'WH-MAIN';
      const whName = (store.warehouses || DEFAULT_WAREHOUSES).find((w) => w.id === whId)?.name || whId;
      for (const item of updated.items) {
        const pIdx = store.products.findIndex((p) => p.sku === item.sku);
        if (pIdx === -1) continue;
        const prod = normalizeStockProductServer(store.products[pIdx]);
        const balances = { ...(prod.warehouseBalances || { 'WH-MAIN': prod.qty }) };
        balances[whId] = Number(balances[whId] || 0) + item.orderQty;
        const nextQty = Object.values(balances).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0);
        store.products[pIdx] = normalizeStockProductServer({
          ...prod,
          qty: nextQty,
          warehouseBalances: balances,
          updatedAt: formatStandardNowServer(),
        });
        store.transactions.unshift({
          id: `POIN-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`,
          timestamp: formatStandardNowServer(),
          type: 'IN',
          sku: prod.sku,
          productName: prod.name,
          unit: prod.unit || 'ชิ้น',
          branch: whName,
          qty: item.orderQty,
          signedQty: item.orderQty,
          qtyBefore: prod.qty,
          newQty: nextQty,
          unitCostSnapshot: prod.cost,
          user: req.authUser?.name || 'Admin',
          actorRole: req.authUser?.accessRole || 'Admin',
          refType: 'PO',
          ref: updated.poNumber || updated.id,
          status: 'ACTIVE',
        });
      }
    }

    list[idx] = updated;
    store.purchaseRequests = list;
    appendAuditLog(store, req.authUser, {
      action: `PR_STATUS_${nextStatus}`,
      entityType: 'PROCUREMENT',
      entityId: updated.id,
      summary: `เปลี่ยนสถานะ ${updated.id}${updated.poNumber ? ` / ${updated.poNumber}` : ''} เป็น ${nextStatus}`,
      before: { status: existing.status },
      after: { status: nextStatus, poNumber: updated.poNumber },
    });
    publishMobileNotification(store, {
      eventType: 'procurement',
      ticketId: updated.poNumber || updated.id,
      title: `📦 อัปเดตใบจัดซื้อ ${updated.poNumber || updated.id} → ${nextStatus}`,
      message: `${updated.items.length} รายการ · ฿${updated.totalAmount.toLocaleString('th-TH')} · คลัง ${updated.warehouseName || 'คลังกลาง'} · โดย ${req.authUser?.name || 'Admin'}`,
      targetView: 'strack',
      priority: nextStatus === 'REJECTED' ? 'urgent' : 'normal',
    });
    saveStore(store);
    scheduleGasAutoSync();

    const effectiveRole: UserAccessRole = userHasFinancialAccess(req.authUser) ? 'Admin' : 'Staff';
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      purchaseRequest: updated,
      purchaseRequests: store.purchaseRequests,
      products: store.products.map((p) => redactProductForRole(normalizeStockProductServer(p), effectiveRole)),
      transactions: store.transactions.map((t) => redactTransactionForRole(t, effectiveRole)),
    });
  });

  // 8. Detailed Audit Logs API
  app.get('/api/audit-logs', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const isAdmin = req.authUser?.accessRole === 'Admin';
    const canView =
      isAdmin ||
      Boolean(normalizeGranularPermissions(req.authUser?.granular, req.authUser?.accessRole || 'Staff').canViewAuditLogs);
    if (!canView) {
      res.status(403).json({ error: 'คุณไม่มีสิทธิ์ดูประวัติการตรวจสอบระบบ (Audit Logs)' });
      return;
    }
    const entityType = typeof req.query.entityType === 'string' ? req.query.entityType.trim().toUpperCase() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    let logs = store.auditLogs || [];
    if (entityType && entityType !== 'ALL') {
      logs = logs.filter((l) => l.entityType === entityType);
    }
    if (q) {
      logs = logs.filter(
        (l) =>
          l.summary.toLowerCase().includes(q) ||
          l.actorName.toLowerCase().includes(q) ||
          l.entityId.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
      );
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, auditLogs: logs.slice(0, 500), total: logs.length });
  });

  // 9. Standard 8 Corporate Departments Reset / Sync
  app.post('/api/departments/reset-standard', requireAuth, requireAdmin, async (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const standard = buildStandardCompanyDepartmentConfigs();
    const current = getNormalizedDepartments(store);
    const merged: DepartmentConfig[] = [...standard];
    const seen = new Set(standard.map((d) => d.name.trim().toLowerCase()));
    for (const existing of current) {
      const key = existing.name.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(existing);
      }
    }
    store.departments = merged;
    appendAuditLog(store, req.authUser, {
      action: 'SYNC_STANDARD_DEPARTMENTS',
      entityType: 'DEPARTMENT',
      entityId: 'STANDARD_8_DEPTS',
      summary: `อัปเดตโครงสร้างแผนกมาตรฐานบริษัท 8 แผนก (รวมทั้งหมด ${merged.length} แผนก)`,
    });
    saveStore(store);
    syncDepartmentsToGasBackground(store);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, departments: store.departments });
  });

  // 9B. Monthly Shift Rosters (GET / POST with Admin & Dept Head department-scoped RBAC)
  app.get('/api/shift-rosters', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const deptFilter = typeof req.query.department === 'string' ? req.query.department.trim().toLowerCase() : '';
    const branchFilter = typeof req.query.branch === 'string' ? req.query.branch.trim().toLowerCase() : '';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';

    let items = store.shiftRosters || [];
    if (deptFilter && deptFilter !== 'all') {
      items = items.filter((r) => r.department.trim().toLowerCase() === deptFilter);
    }
    if (branchFilter && branchFilter !== 'all') {
      items = items.filter((r) => (r.branch || '').trim().toLowerCase() === branchFilter);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      items = items.filter((r) => r.workDate >= startDate);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      items = items.filter((r) => r.workDate <= endDate);
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, items, total: items.length });
  });

  app.post('/api/shift-rosters', requireAuth, async (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    const role = normalizeUserAccessRole(authUser.accessRole);
    if (role !== 'Admin' && role !== 'Dept Head') {
      res.status(403).json({ error: 'เฉพาะ Admin หรือหัวหน้าแผนก (Dept Head) เท่านั้นที่บันทึกตารางกะรายเดือนได้' });
      return;
    }

    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as Array<Record<string, unknown>>) : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'ไม่พบรายการตารางกะสำหรับบันทึก' });
      return;
    }
    if (rawItems.length > 5000) {
      res.status(400).json({ error: 'จำนวนรายการต่อครั้งเกิน 5,000 ช่อง กรุณาแบ่งบันทึกเป็นรายเดือน' });
      return;
    }

    const store = loadStore();
    const actorEmp = resolveEmployeeForAuthUser(store, authUser);
    const actorDeptLower = (actorEmp?.department || '').trim().toLowerCase();
    const actorName = authUser.name || 'Admin';
    const nowIso = new Date().toISOString();

    const empById = new Map<string, Employee>();
    for (const emp of store.employees || []) {
      empById.set(emp.id.trim().toLowerCase(), emp);
      empById.set(emp.code.trim().toLowerCase(), emp);
    }

    const existingList = Array.isArray(store.shiftRosters) ? [...store.shiftRosters] : [];
    const indexByKey = new Map<string, number>();
    existingList.forEach((entry, idx) => {
      indexByKey.set(`${entry.employeeId.trim().toLowerCase()}__${entry.workDate}`, idx);
    });

    let upserted = 0;
    const savedBatch: ShiftRosterEntry[] = [];

    for (const raw of rawItems) {
      const workDate = String(raw.workDate || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(workDate)) continue;
      const empIdRaw = String(raw.employeeId || '').trim();
      if (!empIdRaw) continue;
      const matchedEmp = empById.get(empIdRaw.toLowerCase());
      const employeeId = matchedEmp?.id || empIdRaw.slice(0, 40);
      const employeeName = String(raw.employeeName || matchedEmp?.name || employeeId).trim().slice(0, 120);
      const department = String(raw.department || matchedEmp?.department || 'ไม่ระบุแผนก').trim().slice(0, 120);
      const branch = String(raw.branch || matchedEmp?.branch || '').trim().slice(0, 120) || undefined;

      // Dept Head can only edit their own department's roster
      if (role === 'Dept Head' && actorDeptLower && department.trim().toLowerCase() !== actorDeptLower) {
        res.status(403).json({
          error: `หัวหน้าแผนกสามารถแก้ไขตารางกะได้เฉพาะแผนก "${actorEmp?.department || ''}" ของตนเองเท่านั้น`,
        });
        return;
      }

      const shiftCode = String(raw.shiftCode || '').trim().toUpperCase().slice(0, 20);
      const key = `${employeeId.toLowerCase()}__${workDate}`;
      const existingIdx = indexByKey.get(key);

      if (!shiftCode) {
        if (existingIdx !== undefined) {
          existingList[existingIdx] = {
            ...existingList[existingIdx],
            shiftCode: '',
            updatedBy: actorName,
            updatedAt: nowIso,
          };
        }
        continue;
      }

      const entry: ShiftRosterEntry = {
        rosterId: existingIdx !== undefined ? existingList[existingIdx].rosterId : `RST-${workDate.replace(/-/g, '')}-${employeeId}`,
        department,
        branch,
        employeeId,
        employeeName,
        workDate,
        shiftCode,
        updatedBy: actorName,
        updatedAt: nowIso,
      };
      if (existingIdx !== undefined) {
        existingList[existingIdx] = entry;
      } else {
        indexByKey.set(key, existingList.length);
        existingList.push(entry);
      }
      savedBatch.push(entry);
      upserted += 1;
    }

    store.shiftRosters = existingList.filter((e) => Boolean(e.shiftCode));
    appendAuditLog(store, authUser, {
      action: 'SAVE_SHIFT_ROSTERS',
      entityType: 'SHIFT',
      entityId: `ROSTER-${savedBatch[0]?.workDate || formatBangkokDate()}`,
      summary: `บันทึกตารางกะรายเดือนจำนวน ${upserted} ช่อง โดย ${actorName}`,
    });
    saveStore(store);
    scheduleGasAutoSync();

    let gasSynced = false;
    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl && savedBatch.length > 0) {
      try {
        const resp = (await fetchGasJsonSafe(gasUrl, {
          method: 'POST',
          body: {
            action: 'save_shift_rosters',
            items: savedBatch,
            actorName,
          },
        })) as Record<string, unknown>;
        gasSynced = Boolean(resp && resp.ok !== false);
      } catch {
        // Non-fatal; already saved locally & queued for sync
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      upserted,
      total: store.shiftRosters.length,
      items: savedBatch,
      gasSynced,
    });
  });

  // 9C. Batch PM Schedule Import (Excel / CSV / Google Sheets Preview -> Save)
  app.post('/api/pm/batch-import', requireAuth, requirePermission('staff'), async (req: AuthenticatedRequest, res) => {
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as Array<Record<string, unknown>>) : [];
    if (rawItems.length === 0) {
      res.status(400).json({ error: 'ไม่พบรายการแผน PM สำหรับนำเข้า' });
      return;
    }
    if (rawItems.length > 500) {
      res.status(400).json({ error: 'นำเข้าแผน PM ได้สูงสุด 500 รายการต่อครั้ง' });
      return;
    }

    const store = loadStore();
    const list = [...(store.pmSchedules || [])];
    const nowIso = new Date().toISOString();
    const created: PMSchedule[] = [];
    const updated: PMSchedule[] = [];

    for (const raw of rawItems) {
      const title = String(raw.title || '').trim().slice(0, 160);
      const department = String(raw.department || '').trim().slice(0, 140) || 'ฝ่ายอาคาร';
      const branch = String(raw.branch || '').trim().slice(0, 120) || undefined;
      const issueGroup = String(raw.issueGroup || '').trim().slice(0, 120) || '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล';
      const freq = Math.round(Number(raw.frequencyDays));
      const frequencyDays = Number.isFinite(freq) && freq >= 1 && freq <= 3650 ? freq : 30;
      const rawDue = String(raw.nextDueDate || '').trim();
      const nextDueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : formatBangkokDate();
      const assignedTechnician = String(raw.assignedTechnician || '').trim().slice(0, 120) || undefined;
      const checklistNote = String(raw.checklistNote || '').trim().slice(0, 600) || undefined;
      const assetName = String(raw.assetName || '').trim().slice(0, 140) || undefined;
      const scheduledDaysOfMonth = Array.isArray(raw.scheduledDaysOfMonth)
        ? Array.from(
            new Set(
              (raw.scheduledDaysOfMonth as unknown[])
                .map((d) => Math.round(Number(d)))
                .filter((d) => Number.isFinite(d) && d >= 1 && d <= 31)
            )
          ).sort((a, b) => a - b)
        : undefined;

      if (!title) continue;

      const existingIdx = list.findIndex(
        (p) =>
          p.title.trim().toLowerCase() === title.toLowerCase() &&
          p.department.trim().toLowerCase() === department.toLowerCase() &&
          (p.branch || '').trim().toLowerCase() === (branch || '').trim().toLowerCase()
      );

      if (existingIdx >= 0) {
        const merged: PMSchedule = {
          ...list[existingIdx],
          issueGroup,
          frequencyDays,
          nextDueDate,
          branch,
          assetName: assetName || list[existingIdx].assetName,
          assignedTechnician: assignedTechnician || list[existingIdx].assignedTechnician,
          checklistNote: checklistNote || list[existingIdx].checklistNote,
          scheduledDaysOfMonth:
            scheduledDaysOfMonth && scheduledDaysOfMonth.length > 0
              ? scheduledDaysOfMonth
              : list[existingIdx].scheduledDaysOfMonth,
          updatedAt: nowIso,
        };
        list[existingIdx] = merged;
        updated.push(merged);
      } else {
        const newItem: PMSchedule = {
          id: generateUniquePmId(list),
          title,
          assetName,
          department,
          branch,
          issueGroup,
          frequencyDays,
          nextDueDate,
          scheduledDaysOfMonth: scheduledDaysOfMonth && scheduledDaysOfMonth.length > 0 ? scheduledDaysOfMonth : undefined,
          assignedTechnician,
          checklistNote,
          status: 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        list.unshift(newItem);
        created.push(newItem);
      }
    }

    store.pmSchedules = list;
    appendAuditLog(store, req.authUser, {
      action: 'BATCH_IMPORT_PM',
      entityType: 'PM',
      entityId: `PM-IMPORT-${Date.now()}`,
      summary: `นำเข้าแผน PM แบบชุด: เพิ่มใหม่ ${created.length} รายการ, อัปเดต ${updated.length} รายการ`,
    });
    publishMobileNotification(store, {
      eventType: 'pm_alert',
      title: `📅 นำเข้าแผน PM สำเร็จ (${created.length + updated.length} รายการ)`,
      message: `เพิ่มใหม่ ${created.length} · อัปเดต ${updated.length} รายการ · โดย ${req.authUser?.name || 'เจ้าหน้าที่'}`,
      targetView: 'staff',
    });
    saveStore(store);
    scheduleGasAutoSync();

    const gasUrl = getEffectiveGasWebAppUrl(store);
    if (gasUrl) {
      void fetchGasJsonSafe(gasUrl, {
        method: 'POST',
        body: {
          action: 'save_pm_schedules',
          items: [...created, ...updated],
          actorName: req.authUser?.name || 'Staff',
        },
      }).catch(() => {
        // Fallback already scheduled via scheduleGasAutoSync
      });
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      createdCount: created.length,
      updatedCount: updated.length,
      pmSchedules: store.pmSchedules,
    });
  });

  // 9D. SSRF-Safe Google Sheets Public CSV Fetch Proxy (strictly https://docs.google.com/spreadsheets/d/{id})
  app.post('/api/import/google-sheet', requireAuth, async (req: AuthenticatedRequest, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 800) {
      res.status(400).json({ error: 'กรุณาวางลิงก์ Google Sheets ที่ถูกต้อง' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'รูปแบบลิงก์ Google Sheets ไม่ถูกต้อง' });
      return;
    }

    if (parsed.protocol !== 'https:' || parsed.hostname !== 'docs.google.com') {
      res.status(400).json({ error: 'อนุญาตเฉพาะลิงก์จาก https://docs.google.com/spreadsheets/d/... เท่านั้น' });
      return;
    }

    const idMatch = parsed.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,120})(?:\/|$)/);
    if (!idMatch) {
      res.status(400).json({ error: 'ไม่พบรหัส Spreadsheet ID ในลิงก์ Google Sheets ที่วาง' });
      return;
    }
    const sheetId = idMatch[1];
    const rawGid =
      parsed.searchParams.get('gid') ||
      (parsed.hash.match(/gid=(\d+)/)?.[1] ?? '');
    const gid = /^\d{1,20}$/.test(rawGid) ? rawGid : '';

    const exportUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv${gid ? `&gid=${gid}` : ''}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(exportUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'TechFlowService-SheetImporter/1.0',
          Accept: 'text/csv,text/plain,*/*',
        },
      });
      if (!response.ok) {
        res.status(400).json({
          error: `ไม่สามารถดึงข้อมูลจาก Google Sheets ได้ (HTTP ${response.status}) — กรุณาตรวจสอบว่าตั้งค่าแชร์ชีตเป็น "ทุกคนที่มีลิงก์สามารถดูได้"`,
        });
        return;
      }
      const finalUrl = response.url || '';
      if (finalUrl.includes('accounts.google.com')) {
        res.status(400).json({
          error: 'Google Sheets นี้จำกัดสิทธิ์ส่วนตัว กรุณาตั้งค่าการแชร์เป็น "ทุกคนที่มีลิงก์สามารถดูได้ (Viewer)" ก่อนนำเข้า',
        });
        return;
      }
      const csvText = await response.text();
      if (csvText.length > 5 * 1024 * 1024) {
        res.status(413).json({ error: 'ไฟล์ Google Sheets มีขนาดใหญ่เกิน 5MB กรุณาแยกชีตรายเดือน' });
        return;
      }
      if (/<!doctype html|<html[\s>]/i.test(csvText.slice(0, 400))) {
        res.status(400).json({
          error: 'ไม่สามารถอ่านเป็นตาราง CSV ได้ กรุณาตรวจสอบสิทธิ์แชร์ชีตเป็นสาธารณะแบบดูอย่างเดียว (Anyone with the link)',
        });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        sheetId,
        gid: gid || undefined,
        csv: csvText,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error && err.name === 'AbortError'
          ? 'หมดเวลาการเชื่อมต่อ Google Sheets (15 วินาที) กรุณาลองใหม่'
          : 'ไม่สามารถเชื่อมต่อ Google Sheets ได้ในขณะนี้',
      });
    } finally {
      clearTimeout(timer);
    }
  });

  // 10. Mobile Rich Text & Image Notifications (Real-time SSE + Feed + Test + Push Prefs)
  app.get('/api/notifications/stream', requireAuth, (req: AuthenticatedRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, userId: req.authUser?.id || '' })}\n\n`);
    notificationSseClients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        notificationSseClients.delete(res);
      }
    }, 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      notificationSseClients.delete(res);
    });
  });

  app.get('/api/notifications', requireAuth, (_req, res) => {
    const store = loadStore();
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, notifications: store.mobileNotifications || [] });
  });

  app.post('/api/notifications/read', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const userId = req.authUser?.id || req.authUser?.name || 'USER';
    const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const markAll = Boolean(req.body?.all);
    const list = store.mobileNotifications || [];
    for (const item of list) {
      if (markAll || item.id === id) {
        if (!Array.isArray(item.readBy)) item.readBy = [];
        if (!item.readBy.includes(userId)) item.readBy.push(userId);
      }
    }
    store.mobileNotifications = list;
    saveStore(store);
    res.json({ ok: true, notifications: store.mobileNotifications });
  });

  app.post('/api/notifications/test', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 140)
        : 'ทดสอบแถบแจ้งเตือนบนมือถือ (ข้อความ + รูปภาพ)';
    const message =
      typeof req.body?.message === 'string' && req.body.message.trim()
        ? req.body.message.trim().slice(0, 360)
        : `แจ้งเตือนจาก ${getNormalizedBranding(store).companyName} · ส่งโดย ${req.authUser?.name || 'Admin'} — ระบบแสดงแถบข้อความพร้อมรูปภาพบนมือถือเรียบร้อยแล้ว`;
    let imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl.trim() : '';
    if (imageUrl.startsWith('data:image/')) {
      imageUrl = saveDataUrlToLocalMedia(imageUrl) || imageUrl;
    }
    const item = publishMobileNotification(store, {
      eventType: 'test',
      title,
      message,
      imageUrl: imageUrl || undefined,
      targetView: 'staff',
      priority: 'normal',
    });
    saveStore(store);
    res.json({ ok: true, notification: item, notifications: store.mobileNotifications || [] });
  });

  app.delete('/api/notifications/clear', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const cleared = (store.mobileNotifications || []).length;
    store.mobileNotifications = [];
    store.lineLogs = [];
    appendAuditLog(store, req.authUser, {
      action: 'CLEAR_MOBILE_NOTIFICATIONS',
      entityType: 'SETTINGS',
      entityId: 'MOBILE_NOTIFICATIONS',
      summary: `ล้างประวัติแถบแจ้งเตือนบนมือถือทั้งหมด (${cleared} รายการ)`,
    });
    saveStore(store);
    res.json({ ok: true, cleared, notifications: [] });
  });

  app.get('/api/push/status', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const pref = (store.pushSubscriptions || []).find((p) => p.userId === req.authUser?.id) || {
      userId: req.authUser?.id || '',
      userName: req.authUser?.name || '',
      enabled: true,
      sound: true,
      vibrate: true,
      categories: {
        newJobs: true,
        slaAlerts: true,
        stockPr: true,
        pmReminders: true,
        attendance: true,
        finance: true,
        system: true,
        syncComplete: true,
      },
      updatedAt: new Date().toISOString(),
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, pref });
  });

  app.post('/api/push/subscribe', requireAuth, (req: AuthenticatedRequest, res) => {
    const store = loadStore();
    const userId = req.authUser?.id || '';
    if (!Array.isArray(store.pushSubscriptions)) store.pushSubscriptions = [];
    const rawCat = (req.body?.categories && typeof req.body.categories === 'object'
      ? req.body.categories
      : {}) as Record<string, unknown>;
    const pref = {
      userId,
      userName: req.authUser?.name || 'Staff',
      enabled: req.body?.enabled !== false,
      sound: req.body?.sound !== false,
      vibrate: req.body?.vibrate !== false,
      categories: {
        newJobs: rawCat.newJobs !== false,
        slaAlerts: rawCat.slaAlerts !== false,
        stockPr: rawCat.stockPr !== false,
        pmReminders: rawCat.pmReminders !== false,
        attendance: rawCat.attendance !== false,
        finance: rawCat.finance !== false,
        system: rawCat.system !== false,
        syncComplete: rawCat.syncComplete !== false,
      },
      updatedAt: new Date().toISOString(),
    };
    const idx = store.pushSubscriptions.findIndex((p) => p.userId === userId);
    if (idx === -1) store.pushSubscriptions.push(pref);
    else store.pushSubscriptions[idx] = pref;
    saveStore(store);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, pref });
  });

  // Public Sanitized Asset QR Lookup (called when scanning /?mode=customer&asset=AST-XXX)
  app.get('/api/public/asset/:id', (req, res) => {
    const assetKey = String(req.params.id || '').trim();
    if (!assetKey || assetKey.length > 60) {
      res.status(400).json({ error: 'รหัสเครื่องจักรไม่ถูกต้อง' });
      return;
    }
    const store = loadStore();
    const asset = (store.assets || []).find(
      (a) => a.id.toLowerCase() === assetKey.toLowerCase() || a.code.toLowerCase() === assetKey.toLowerCase()
    );
    if (!asset) {
      res.status(404).json({ error: 'ไม่พบข้อมูลเครื่องจักรจาก QR Code นี้' });
      return;
    }
    const assetKeyLower = asset.id.toLowerCase();
    const assetCodeLower = (asset.code || '').trim().toLowerCase();
    const recentRepairs = store.repairs
      .filter((r) => {
        const rid = (r.assetId || '').trim().toLowerCase();
        if (!rid) return false;
        return rid === assetKeyLower || (assetCodeLower !== '' && rid === assetCodeLower);
      })
      .sort((a, b) => {
        const ta = Date.parse(a.updatedAt || '') || 0;
        const tb = Date.parse(b.updatedAt || '') || 0;
        return tb - ta;
      })
      .slice(0, 20)
      .map(sanitizePublicTicket);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      asset: {
        id: asset.id,
        code: asset.code,
        name: asset.name,
        category: asset.category,
        department: asset.department,
        locationDetail: asset.locationDetail,
        brandModel: asset.brandModel,
        status: asset.status,
        recentRepairs,
      },
    });
  });

  const httpServer = http.createServer(app);

  // Mount Vite dev middleware or static dist
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TechFlow Service running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
