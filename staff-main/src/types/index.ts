import type { IndustryPackId } from '@field-service/contracts';
import type {
  AssetCriticality,
  AssetHealthSnapshot,
  AssetHealthStatus,
  AssetRegistryProfile,
  EngineeringMeasurementEntry,
  EngineeringMeasurementTemplate,
  EngineeringMeasurementThreshold,
  InventoryMovementAction,
  InventoryMovementInput,
  InventoryMovementRecord,
  KpiFormulaMetric,
  KpiRoleView,
  MandatoryLotoPolicy,
  MeasurementGroupId,
  MeasurementPhase,
  MeasurementSeverity,
  MeasurementUnit,
  RoleKpiSummary,
  SmartLotoRecord,
  WorkOrderStage,
  WorkOrderSubStatus,
} from '@field-service/contracts/technician-os-phase52';

export type {
  AssetCriticality,
  AssetHealthSnapshot,
  AssetHealthStatus,
  AssetRegistryProfile,
  EngineeringMeasurementEntry,
  EngineeringMeasurementTemplate,
  EngineeringMeasurementThreshold,
  InventoryMovementAction,
  InventoryMovementInput,
  InventoryMovementRecord,
  KpiFormulaMetric,
  KpiRoleView,
  MandatoryLotoPolicy,
  MeasurementGroupId,
  MeasurementPhase,
  MeasurementSeverity,
  MeasurementUnit,
  RoleKpiSummary,
  SmartLotoRecord,
  WorkOrderStage,
  WorkOrderSubStatus,
};

export type RepairStatus = 'รอดำเนินการ' | 'กำลังดำเนินการ' | 'ดำเนินการเสร็จสิ้น';
export type RepairPriority = 'ปกติ' | 'ด่วน' | 'ด่วนมาก';

export interface RepairHistoryEntry {
  id: string;
  timestamp: string;
  status: RepairStatus;
  technician: string;
  note: string;
  actor: string;
  lineNotified?: boolean;
}

export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'VOID';

export interface GpsStamp {
  lat: number;
  lng: number;
  accuracy?: number;
  at: string;
  by: string;
  note?: string;
}

export interface RepairBackupMember {
  userId?: string;
  employeeId?: string;
  name: string;
  addedAt: string;
  addedBy: string;
  reason?: string;
}

export interface RepairBackupRequest {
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

export interface RepairTicket {
  id: string;
  workOrderCode?: string; // WO-N-YYMM-XXXX (งานทั่วไป) หรือ WO-H-YYMM-XXXX (งานเสี่ยงสูง LOTO)
  riskLevel?: 'NORMAL' | 'HIGH';
  lotoWpRef?: string;
  lotoPadlockCode?: string;
  lotoLockStatus?: 'LOCKED' | 'UNLOCKED' | 'NONE';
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
  scheduledDate?: string; // YYYY-MM-DD (Asia/Bangkok)
  scheduledTime?: string; // HH:mm (Asia/Bangkok)
  gpsCheckIn?: GpsStamp;
  gpsCheckOut?: GpsStamp;
  warrantyDays?: number; // 0, 30, 90, 180, 365
  warrantyUntil?: string; // YYYY-MM-DD (Asia/Bangkok)
  customerRating?: number; // 1..5
  customerFeedback?: string;
  ratedAt?: string;
  name: string;
  company?: string;
  customerPhone?: string;
  source?: 'staff' | 'customer';
  priority?: RepairPriority;
  department: string;
  branch?: string;
  issueGroup: string;
  industryType?: IndustryType;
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
  addonDiagnostics?: AddonDiagnosticPayload[];
  workflowStage?: WorkOrderStage;
  subStatus?: WorkOrderSubStatus | '';
  building?: string;
  floor?: string;
  locationDetail?: string;
  rootCause?: string;
  resolutionSummary?: string;
  startedAt?: string;
  closedAt?: string;
  lotoRecord?: SmartLotoRecord;
  syncVersion?: number;
  syncState?: 'synced' | 'pending';
  updatedAt: string;
  is_demo?: boolean; // ป้ายกำกับข้อมูลสาธิต Sandbox แยกขาดจากข้อมูลจริงขององค์กร
}

export interface PublicRepairTrackingItem {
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

export type PMStatus = 'ACTIVE' | 'PAUSED';

export interface PMSchedule {
  id: string;
  title: string;
  assetId?: string;
  assetName?: string;
  department: string;
  branch?: string;
  issueGroup: string;
  industryType?: IndustryType;
  templateId?: string;
  customFields?: Record<string, string>;
  frequencyDays: number;
  nextDueDate: string; // YYYY-MM-DD
  scheduledDaysOfMonth?: number[];
  lastCompletedAt?: string;
  lastJobId?: string;
  assignedTechnician?: string;
  checklistNote?: string;
  status: PMStatus;
  createdAt: string;
  updatedAt: string;
}

export type UtilityMeterType = 'ELECTRIC' | 'WATER';
export type UtilityMeterStatus = 'ACTIVE' | 'INACTIVE';
export type UtilityAnomalyFlag = 'NORMAL' | 'HIGH_SPIKE' | 'ROLLOVER';
export type UtilityMeterReadingStatus = 'RECORDED' | 'PENDING_OCR';

export interface UtilityMeterReadingEdit {
  before: number;
  after: number;
  actor: string;
  timestamp: string;
}

export interface UtilityMeter {
  id: string;
  code: string;
  name: string;
  type: UtilityMeterType;
  location: string;
  unit: string; // e.g., 'kWh' | 'ลบ.ม.'
  unitRate: number; // THB per unit
  warningThreshold?: number; // Alert when single-period usage exceeds this
  lastReading: number;
  lastReadingDate?: string; // YYYY-MM-DD
  status: UtilityMeterStatus;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UtilityMeterReading {
  id: string;
  meterId: string;
  meterCode: string;
  meterName: string;
  meterType: UtilityMeterType;
  location: string;
  readingDate: string; // YYYY-MM-DD
  previousReading: number;
  currentReading: number;
  usage: number;
  unit: string;
  unitRate: number;
  estimatedCost: number;
  anomalyFlag: UtilityAnomalyFlag;
  photoUrl?: string;
  ocrRawReading?: string;
  status?: UtilityMeterReadingStatus;
  editHistory?: UtilityMeterReadingEdit[];
  recordedBy: string;
  note?: string;
  syncState?: 'synced' | 'pending';
  createdAt: string;
}

export type AssetStatus = 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';

export interface AssetRecord {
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
  criticality?: AssetCriticality;
  mandatoryLoto?: boolean;
  healthSnapshot?: AssetHealthSnapshot;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAssetInfo {
  id: string;
  code: string;
  name: string;
  category: string;
  department: string;
  locationDetail?: string;
  brandModel?: string;
  status: AssetStatus;
  recentRepairs: PublicRepairTrackingItem[];
}

export type EmployeeRole =
  | 'ผู้ดูแลระบบ'
  | 'หัวหน้าช่าง'
  | 'ช่างเทคนิค'
  | 'พนักงานคลัง'
  | 'ฝ่ายบริการลูกค้า'
  | (string & {});

export type EmployeeDutyStatus = 'พร้อมปฏิบัติงาน' | 'กำลังออกหน้างาน' | 'ลางาน / พัก';

export type IndustryType = IndustryPackId;

export type IndustryCustomFieldType = 'text' | 'number' | 'date' | 'select';

export interface IndustryCustomFieldDefinition {
  key: string;
  label: string;
  type: IndustryCustomFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface IndustryTemplate {
  templateId: string;
  label: string;
  issueGroups: string[];
  defaultParts: string[];
  checklistItems: string[];
  customFields: IndustryCustomFieldDefinition[];
}

export interface IndustryTemplateOverride {
  issueGroups?: string[];
  defaultParts?: string[];
  checklistItems?: string[];
}

export interface IndustryProfileConfig {
  enabledPacks: IndustryType[];
  templateOverrides: Partial<Record<IndustryType, IndustryTemplateOverride>>;
  updatedAt?: string;
  updatedBy?: string;
}

export type SectionLockKey = 'employees' | 'stock';

export interface Employee {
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
  userId?: string;
  accessRole?: UserAccessRole;
  accountActive?: boolean;
  permissions?: AppPermissionKey[];
  granular?: GranularPermissions;
  hasLoginPin?: boolean;
  shiftId?: string;
  createdAt: string;
}

export type AttendanceStatus = 'WORKING' | 'COMPLETED' | 'AUTO_CLOSED' | 'MANUAL_ADJUSTED';
export type AttendancePunctuality = 'ON_TIME' | 'LATE';

export interface AttendancePolicy {
  shiftStart: string; // HH:mm in Asia/Bangkok (e.g. "08:30")
  graceMinutes: number; // integer 0..120 (e.g. 5)
}

export interface WorkShift {
  id: string;
  code: string;
  name: string;
  startTime: string; // HH:mm (e.g. "08:30", "22:00")
  endTime: string; // HH:mm (e.g. "17:30", "07:00")
  breakMinutes: number; // e.g. 60
  graceMinutes: number; // late grace e.g. 5..15
  otGraceMinutes: number; // minutes past endTime before OT counts e.g. 15
  standardMinutes: number; // regular shift minutes e.g. 480 (8h)
  isOvernight: boolean; // true when shift crosses midnight (e.g. 22:00 - 07:00)
  isDefault?: boolean;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AttendanceArchiveStats {
  activeCount: number;
  archivedCount: number;
  threshold: number;
  lastArchivedAt?: string | null;
}

export interface DepartmentConfig {
  id: string;
  name: string;
  defaultAccessRole: UserAccessRole;
  defaultPermissions: AppPermissionKey[];
  defaultGranular?: GranularPermissions;
  defaultShiftId?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShiftRosterEntry {
  rosterId: string;
  department: string;
  branch?: string;
  employeeId: string;
  employeeName: string;
  workDate: string; // YYYY-MM-DD
  shiftCode: string; // M, A1, B1, O, SL, AL or custom WorkShift code
  startTime?: string; // Optional HH:mm (e.g. "08:30", "22:00")
  endTime?: string; // Optional HH:mm (e.g. "17:30", "07:00")
  isOvernight?: boolean; // true when endTime <= startTime (cross-midnight)
  updatedBy?: string;
  updatedAt?: string;
}

export interface AttendanceLog {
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

export interface AttendancePunctualityResult {
  punctuality: AttendancePunctuality;
  lateMinutes: number;
  shiftStart: string;
  graceMinutes: number;
}

export interface MonthlyAttendanceSummaryRow {
  employeeKey: string;
  employeeId: string;
  employeeName: string;
  role: UserAccessRole;
  workDays: number;
  totalShifts: number;
  completedMinutes: number;
  totalRegularMinutes: number;
  totalOtMinutes: number;
  completedShiftsCount: number;
  workingCount: number;
  autoClosedCount: number;
  lateCount: number;
  totalLateMinutes: number;
  onTimeCount: number;
}

export interface SystemVersionAddedColumn {
  sheet: string;
  columns: string[];
}

export interface SystemVersionLogEntry {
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

export interface SystemUpgradeResult {
  ok: boolean;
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
  needsCodeGsUpdate?: boolean;
  logEntry: SystemVersionLogEntry;
  versionHistory?: SystemVersionLogEntry[];
}

export type DiagnosticStatus = 'pass' | 'warn' | 'fail';

export interface DiagnosticChecklistItem {
  id: string;
  category: 'load' | 'integrity' | 'smoke' | 'rbac';
  title: string;
  status: DiagnosticStatus;
  detail: string;
  metric?: string;
  ranAt: string;
}

export interface LoadTestTargetStats {
  requests: number;
  successCount: number;
  failedCount: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  minMs: number;
}

export interface LoadTestResult {
  ok: boolean;
  concurrency: 10 | 25 | 50;
  totalRequests: number;
  successCount: number;
  failedCount: number;
  successRatePct: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  minMs: number;
  totalDurationMs: number;
  status: DiagnosticStatus;
  readinessLabel: string;
  serverTarget: LoadTestTargetStats;
  gasTarget: LoadTestTargetStats & {
    tested: boolean;
    configured: boolean;
    lockServiceReady?: boolean;
    note: string;
  };
  ranAt: string;
  checklist: DiagnosticChecklistItem[];
}

export interface SheetTabCapacityStat {
  name: string;
  exists: boolean;
  rowCount: number;
  colCount: number;
  usedCells: number;
  allocatedCells: number;
  source: 'google_sheet' | 'local_store';
}

export interface DataIntegrityAuditResult {
  ok: boolean;
  ranAt: string;
  overallStatus: DiagnosticStatus;
  sheetCapacity: {
    source: 'google_sheet' | 'local_store';
    spreadsheetName: string;
    coreTabsTotal: number;
    coreTabsPresent: number;
    missingCoreTabs: string[];
    totalRows: number;
    totalAllocatedCells: number;
    totalUsedCells: number;
    maxCellLimit: number;
    usagePct: number;
    status: DiagnosticStatus;
    needsCodeGsUpdate?: boolean;
    tabs: SheetTabCapacityStat[];
  };
  stockConsistency: {
    checkedProducts: number;
    checkedTransactions: number;
    mismatchCount: number;
    mismatches: Array<{
      sku: string;
      name: string;
      productQty: number;
      lastTxNewQty: number;
      lastTxId: string;
    }>;
    negativeStockCount: number;
    status: DiagnosticStatus;
  };
  attendanceIntegrity: {
    totalLogs: number;
    staleWorkingCount: number;
    staleWorkingLogs: Array<{
      id: string;
      employeeName: string;
      workDate: string;
      loginAt: string;
    }>;
    status: DiagnosticStatus;
  };
  rbacCheck: {
    passed: boolean;
    testedRole: 'Staff';
    expectedStatus: 403;
    actualStatus: number;
    detail: string;
    status: DiagnosticStatus;
  };
  checklist: DiagnosticChecklistItem[];
}

export interface SmokeTestStepResult {
  step: string;
  label: string;
  status: DiagnosticStatus;
  durationMs: number;
  detail: string;
}

export interface SmokeTestResult {
  ok: boolean;
  ranAt: string;
  overallStatus: DiagnosticStatus;
  testPrefix: '[SYS_TEST]';
  testTicketId: string;
  testAttendanceId: string;
  totalDurationMs: number;
  cleanedLocal: boolean;
  cleanedGas: boolean;
  gasTested: boolean;
  steps: SmokeTestStepResult[];
  checklist: DiagnosticChecklistItem[];
}

export interface SaveDiagnosticsReportResult {
  ok: boolean;
  logEntry: SystemVersionLogEntry;
  versionHistory: SystemVersionLogEntry[];
  gasOk: boolean;
  gasMessage: string;
}

export interface SystemFactoryResetResult {
  ok: boolean;
  mode: 'full' | 'users_only' | 'new_client';
  resetAt: string;
  version: string;
  adminUser: AppUser;
  token: string;
  users: AppUser[];
  employees: Employee[];
  activeEmployeeId: string;
  clearedCounts: {
    repairs: number;
    products: number;
    transactions: number;
    quotations: number;
    payments?: number;
    expenses?: number;
    pmSchedules?: number;
    assets?: number;
    attendanceLogs: number;
    lineLogs: number;
    removedUsers: number;
    removedEmployees: number;
  };
  gasTriggered: boolean;
  gasOk: boolean;
  gasMessage: string;
  needsCodeGsUpdate?: boolean;
  logEntry: SystemVersionLogEntry;
  versionHistory: SystemVersionLogEntry[];
}

export type StockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';
export type StockMovementType = 'IN' | 'OUT' | 'RETURN' | 'ADJUST';
export type StockRefType = 'JOB' | 'PO' | 'MANUAL' | 'VOID_REVERSAL';
export type StockMovementStatus = 'ACTIVE' | 'VOID';

export interface StockProduct {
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

export interface StockTransaction {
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

export type LineEventType =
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

export type LineDeliveryMode = 'gas_push' | 'push' | 'broadcast' | 'unconfigured';

export interface LineNotificationLog {
  id: string;
  timestamp: string;
  eventType: LineEventType;
  ticketId?: string;
  title: string;
  message: string;
  delivered: boolean;
  mode: 'live' | 'queued_unconfigured' | 'failed';
  detail?: string;
}

export type QuotationStatus = 'ร่าง' | 'ส่งเสนอแล้ว' | 'อนุมัติแล้ว' | 'ไม่อนุมัติ / ยกเลิก';

export interface QuotationItem {
  id: string;
  description: string;
  sku?: string;
  qty: number;
  unit: string;
  unitPrice: number;
}

export interface QuotationHistoryEntry {
  id: string;
  timestamp: string;
  status: QuotationStatus;
  actor: string;
  note: string;
}

export interface Quotation {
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

export type PaymentType = 'DEPOSIT' | 'INSTALLMENT' | 'FINAL' | 'REFUND';
export type PaymentMethod = 'CASH' | 'TRANSFER' | 'QR_PROMPTPAY' | 'CHEQUE';

export interface PaymentRecord {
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
  recordedBy: string;
  note?: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
}

export type JobExpenseCategory = 'LABOR' | 'TRAVEL' | 'OUTSOURCE' | 'CONSUMABLE' | 'OTHER';

export interface JobExpense {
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

export interface JobProfitRow {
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
  totalCost: number;
  grossProfit: number;
  netProfit: number;
  marginPct: number;
  paymentStatus: PaymentStatus;
}

export interface ProfitSummaryReport {
  fromDate: string;
  toDate: string;
  totals: {
    jobCount: number;
    quotedTotal: number;
    revenue: number;
    receivables: number;
    partsCost: number;
    otherExpenses: number;
    totalCost: number;
    grossProfit: number;
    netProfit: number;
    marginPct: number;
  };
  jobs: JobProfitRow[];
}

export interface PublicSharedDocument {
  quotation: {
    id: string;
    createdAt: string;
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
    pdfShareUrl?: string;
    paidAmount: number;
    balanceDue: number;
    paymentStatus: PaymentStatus;
  };
  payments: Array<{
    id: string;
    timestamp: string;
    paymentType: PaymentType;
    paymentMethod: PaymentMethod;
    amount: number;
    receiptPdfUrl?: string;
    note?: string;
  }>;
  repair?: {
    id: string;
    status: RepairStatus;
    department: string;
    issueGroup: string;
    signedByName?: string;
    signedAt?: string;
    customerSignatureUrl?: string;
  } | null;
  branding?: CompanyBranding;
}

export interface IssueGroupChartStat {
  issueGroup: string;
  pending: number;
  doing: number;
  done: number;
  total: number;
}

export interface DashboardSummary {
  done: number;
  doing: number;
  wait: number;
  total: number;
  latestNotice: {
    id: string;
    title: string;
    desc: string;
    date: string;
    department: string;
    status: RepairStatus;
  } | null;
}

export interface PivotRowStats {
  pending: number;
  doing: number;
  done: number;
  total: number;
}

export interface PivotSummary {
  totalJobs: number;
  bySite: Record<string, PivotRowStats>;
  byTechnician: Record<string, PivotRowStats>;
}

export type UserAccessRole = 'Admin' | 'Dept Head' | 'Staff';

export type AppPermissionKey =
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

export const ALL_APP_PERMISSIONS: AppPermissionKey[] = [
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

export const PERMISSION_OPTIONS: Array<{
  key: AppPermissionKey;
  label: string;
  description: string;
}> = [
  { key: 'home', label: 'หน้าหลัก (แดชบอร์ด)', description: 'ดูภาพรวมงานซ่อมและสถิติหน้าแรก' },
  { key: 'staff', label: 'จัดการงานซ่อม (งานช่าง)', description: 'รับงาน อัปเดตสถานะ และบันทึกผลซ่อม' },
  { key: 'form', label: 'แจ้งซ่อม (เจ้าหน้าที่)', description: 'เปิดใบแจ้งซ่อมใหม่ในระบบ' },
  { key: 'customer', label: 'ฟอร์มแจ้งซ่อมลูกค้า', description: 'เข้าดูและใช้งานหน้าฟอร์มลูกค้า' },
  { key: 'portal', label: 'ติดตามและประวัติการซ่อม', description: 'ค้นหาและดูประวัติการซ่อมทั้งหมด' },
  { key: 'strack', label: 'จัดการคลังอะไหล่', description: 'เพิ่ม/แก้ไขอะไหล่ และเบิก-รับสต็อก' },
  { key: 'quotations', label: 'ใบเสนอราคา', description: 'สร้าง แก้ไข และพิมพ์ใบเสนอราคา' },
  { key: 'summary', label: 'ดูสรุปรายงาน (กราฟ/Pivot)', description: 'ดูรายงานสรุปประสิทธิภาพและยอดงาน' },
  { key: 'employees', label: 'รายชื่อพนักงาน', description: 'ดูและจัดการข้อมูลทะเบียนพนักงานช่าง' },
  { key: 'settings', label: 'ตั้งค่าและคลาวด์', description: 'ตั้งค่า Google Sheets, แผนก สิทธิ์ใช้งาน และ PWA' },
];

export interface GranularPermissions {
  assignedJobsOnly: boolean; // ช่างเห็นเฉพาะงานที่รับผิดชอบและงานรอรับ
  canEditPrices: boolean; // แก้ไขราคา/ส่วนลดใบเสนอราคาและบิล
  canApprovePR: boolean; // อนุมัติใบขอซื้อ/ใบสั่งซื้อ (PR/PO)
  canDeleteRecords: boolean; // ลบใบแจ้งซ่อม/อะไหล่/เอกสาร
  canViewFinancials: boolean; // ดูต้นทุน กำไร รายรับ-รายจ่าย และบิล
  canViewAuditLogs: boolean; // ดูประวัติการเปลี่ยนแปลงข้อมูล (Audit Logs)
  canUseEngHelper?: boolean; // ใช้งานโมดูลเสริม วิเคราะห์ปัญหาหน้างาน (EngHelper)
  canUseObd2?: boolean; // ใช้งานโมดูลเสริม สแกน OBD2
}

export interface AppUser {
  id: string;
  name: string;
  accessRole: UserAccessRole;
  orgRole?: string;
  department?: string;
  active: boolean;
  permissions: AppPermissionKey[];
  granular?: GranularPermissions;
  hasPin: boolean;
  mustChangePin?: boolean;
  temporaryPinExpiresAt?: string;
  pinSyncMode?: 'SYNCED_BACKEND' | 'LOCAL_DEVICE_ONLY';
  createdAt: string;
  updatedAt: string;
  remotePolicyApplied?: boolean;
}

export interface CompanyBranding {
  companyName: string;
  companySubtitle: string;
  companyAddress: string;
  companyPhone: string;
  companyTaxId: string;
  promptPayId?: string;
  logoUrl?: string;
  primaryColor?: string;
  packageTier?: PackageTier;
}

export const DEFAULT_COMPANY_BRANDING: CompanyBranding = {
  companyName: 'Tech Flow',
  companySubtitle: 'สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.',
  companyAddress: '',
  companyPhone: '',
  companyTaxId: '',
  promptPayId: '',
  logoUrl: '',
  primaryColor: '#0B3D91',
  packageTier: 'enterprise',
};

export type InvoiceDocumentType = 'INVOICE' | 'BILLING_NOTE' | 'TAX_INVOICE';
export type InvoiceStatus = 'ISSUED' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'VOID';

export interface InvoiceRecord {
  id: string;
  documentType: InvoiceDocumentType;
  quotationId?: string;
  repairTicketId?: string;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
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
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: InvoiceStatus;
  paymentInfo?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type MAContractStatus = 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export interface MAContract {
  id: string;
  contractNo: string;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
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

export type SubscriptionPlanId = 'starter' | 'pro' | 'enterprise';
export type SubscriptionBillingCycle = 'monthly' | 'yearly';
export type SubscriptionStatus = 'trial' | 'active' | 'past_due' | 'grace_period' | 'suspended';
export type SubscriptionQuotaKind = 'activeSeats' | 'aiCalls' | 'storageGb';

export interface SubscriptionPlanLimits {
  activeSeats: number;
  aiCallsPerMonth: number;
  obd2Enabled: boolean;
  storageGb: number;
}

export interface SubscriptionAddOns {
  extraSeats: number;
  aiCredits: number;
}

export interface SubscriptionUsage {
  activeSeats: number;
  aiCallsThisMonth: number;
  storageGb: number;
}

export interface SubscriptionState {
  id: string;
  planId: SubscriptionPlanId;
  billingCycle: SubscriptionBillingCycle;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  addOns: SubscriptionAddOns;
  usage: SubscriptionUsage;
  processedWebhookKeys: string[];
  updatedAt: string;
}

export interface SubscriptionEntitlement {
  planId: SubscriptionPlanId;
  status: SubscriptionStatus;
  limits: SubscriptionPlanLimits;
  usage: SubscriptionUsage;
  remaining: {
    activeSeats: number;
    aiCalls: number;
    storageGb: number;
  };
  canRead: boolean;
  canExport: boolean;
  canCreateJob: boolean;
  canUseAddOn: boolean;
  canUseObd2: boolean;
  reason?: string;
}

export type SubscriptionInvoiceStatus = 'ISSUED' | 'PAID' | 'VOID';
export type SubscriptionPaymentMethod = 'PROMPTPAY_QR' | 'CREDIT_CARD';

export interface SubscriptionInvoice {
  id: string;
  providerEventId: string;
  amount: number;
  currency: 'THB';
  status: SubscriptionInvoiceStatus;
  paymentMethod: SubscriptionPaymentMethod;
  issuedAt: string;
  paidAt?: string;
}

export interface SubscriptionWebhookEvent {
  idempotencyKey: string;
  providerEventId: string;
  type: 'payment_succeeded' | 'payment_failed' | 'subscription_cancelled' | 'subscription_reactivated';
  planId?: SubscriptionPlanId;
  billingCycle?: SubscriptionBillingCycle;
  amount?: number;
  paymentMethod?: SubscriptionPaymentMethod;
  periodEnd?: string;
  receivedAt: string;
}

export interface OwnerTenantBillingSnapshot {
  clientName: string;
  contractType: 'MONTHLY_SAAS' | 'ONE_TIME_SALE';
  monthlyFee: number;
  dueDate: string;
  paymentStatus: 'PAID' | 'PENDING' | 'OVERDUE';
  systemStatus: 'ACTIVE' | 'SUSPENDED';
  lastPaidDate: string;
  note: string;
}

export interface OwnerTenantCounts {
  repairs: number;
  stockProducts: number;
  quotations: number;
  employees: number;
  payments: number;
}

export interface OwnerTenantRecord {
  id: string;
  label: string;
  gasWebAppUrl: string;
  notes?: string;
  addedAt: string;
  lastSyncedAt?: string;
  spreadsheetName?: string;
  lastBilling?: OwnerTenantBillingSnapshot;
  lastCounts?: OwnerTenantCounts;
  lastError?: string;
}

export interface AuthStatus {
  hasPasscode: boolean;
  usesEnvPasscode: boolean;
  hasBiometric: boolean;
  biometricCount: number;
  biometricLabel?: string;
  multiUserEnabled?: boolean;
  hasEmployeesPasscode?: boolean;
  hasStockPasscode?: boolean;
  usesEnvEmployeesPasscode?: boolean;
  usesEnvStockPasscode?: boolean;
  branding?: CompanyBranding;
  suspended?: boolean;
  suspendedMessage?: string;
}

export interface CloudBackupConfig {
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

export type AppView = AppPermissionKey | 'users';

export type WarehouseType = 'MAIN' | 'SITE' | 'TECH_VAN';

export interface WarehouseLocation {
  id: string;
  code: string;
  name: string;
  type: WarehouseType;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  branch?: string;
  address?: string;
  active: boolean;
  createdAt: string;
}

export type PurchaseRequestStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'PO_ISSUED'
  | 'RECEIVED'
  | 'REJECTED';

export interface PurchaseRequestItem {
  sku: string;
  name: string;
  unit: string;
  currentQty: number;
  minQty: number;
  orderQty: number;
  unitCost: number;
  lineTotal: number;
}

export interface PurchaseRequest {
  id: string; // PR-YYYYMMDD-001
  poNumber?: string; // PO-YYYYMMDD-001 when converted
  warehouseId: string;
  warehouseName: string;
  supplierName?: string;
  items: PurchaseRequestItem[];
  totalAmount: number;
  status: PurchaseRequestStatus;
  triggerSource: 'AUTO_LOW_STOCK' | 'MANUAL';
  requestedBy: string;
  requestedAt: string;
  approvedBy?: string;
  approvedAt?: string;
  receivedBy?: string;
  receivedAt?: string;
  note?: string;
}

export type AuditEntityType =
  | 'REPAIR'
  | 'QUOTATION'
  | 'INVOICE'
  | 'PAYMENT'
  | 'STOCK'
  | 'WAREHOUSE'
  | 'PROCUREMENT'
  | 'EMPLOYEE'
  | 'DEPARTMENT'
  | 'SHIFT'
  | 'SETTINGS'
  | 'BRANDING'
  | 'MA_CONTRACT'
  | 'PM';

export interface MobileNotificationItem {
  id: string;
  timestamp: string;
  eventType: string;
  ticketId?: string;
  workOrderCode?: string;
  isLoto?: boolean;
  riskLevel?: 'NORMAL' | 'HIGH';
  lotoWpRef?: string;
  lotoPadlockCode?: string;
  lotoLockStatus?: 'LOCKED' | 'UNLOCKED' | 'NONE';
  location?: string;
  issueDescription?: string;
  title: string;
  message: string;
  imageUrl?: string;
  imageUrls?: string[];
  relatedTicket?: RepairTicket;
  targetView?: AppView;
  priority?: 'normal' | 'urgent';
  readBy?: string[];
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserAccessRole;
  action: string; // e.g., CREATE, UPDATE, DELETE, PRICE_CHANGE, APPROVE_PR, VERIFY_SLIP, RBAC_UPDATE
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  before?: string;
  after?: string;
}

export type SlaState = 'SAFE' | 'WARNING' | 'BREACHED' | 'COMPLETED';

export interface SlaCountdownInfo {
  contractId?: string;
  contractNo?: string;
  slaHours: number;
  startedAtMs: number;
  deadlineMs: number;
  remainingMs: number;
  elapsedPct: number;
  state: SlaState;
  label: string;
}

export interface RouteOptimizationStop {
  order: number;
  ticketId: string;
  department: string;
  issueGroup: string;
  description: string;
  priority: RepairPriority;
  status: RepairStatus;
  lat: number;
  lng: number;
  hasExactGps: boolean;
  distanceFromPrevKm: number;
  cumulativeKm: number;
  etaMinutes: number;
}

export interface RouteOptimizationResult {
  originLat: number;
  originLng: number;
  stops: RouteOptimizationStop[];
  totalDistanceKm: number;
  naiveDistanceKm: number;
  savedDistanceKm: number;
  estimatedDriveMinutes: number;
  googleMapsUrl: string;
}

export interface PredictiveAssetRisk {
  assetId: string;
  assetCode: string;
  assetName: string;
  department: string;
  category: string;
  repairCount90d: number;
  totalRepairCount: number;
  partsUsedCount: number;
  ageYears: number;
  riskScore: number; // 0..100
  riskLevel: 'HIGH' | 'MEDIUM' | 'LOW';
  reasons: string[];
  recommendedAction: string;
}

export interface UtilityForecastItem {
  meterId: string;
  meterCode: string;
  meterName: string;
  meterType: UtilityMeterType;
  unit: string;
  lastUsage: number;
  avgUsage: number;
  predictedNextUsage: number;
  predictedNextCost: number;
  trendPct: number;
  anomalyRisk: 'HIGH' | 'WATCH' | 'NORMAL';
  reason: string;
}

export interface PredictiveAiSummary {
  headline: string;
  executiveBrief: string;
  topFailureAlerts: Array<{
    assetName: string;
    riskLevel: 'HIGH' | 'MEDIUM' | 'LOW';
    prediction: string;
    action: string;
  }>;
  utilityInsights: string[];
  costSavingRecommendations: string[];
  generatedAt: string;
  model: string;
}

export interface AiTicketTriageResult {
  headline: string;
  suggestedPriority: RepairPriority;
  probableCauses: string[];
  troubleshootingSteps: string[];
  recommendedParts: string[];
  safetyNote: string;
  estimatedDuration: string;
  model: string;
}

export interface SlipVerificationResult {
  verified: boolean;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  amountMatch: boolean;
  isDuplicateRef: boolean;
  extractedAmount: number | null;
  expectedAmount: number;
  bankName: string;
  transactionRef: string;
  transferDateTime: string;
  senderName: string;
  receiverName: string;
  notes: string;
  model: string;
}

export type AddonSourceApp = 'enghelper' | 'obd2';

export type PackageTier = 'starter' | 'pro' | 'enterprise';

export interface AddonDiagnosticPayload {
  jobId: string;
  sourceApp: AddonSourceApp;
  summary: string;
  dtcCodes?: string[];
  recommendedParts?: string[];
  timestamp: string;
  reportUrl?: string;
  industryType?: IndustryType;
  templateId?: string;
}

export interface ImpactBaselineConfig {
  baselineMttrHours: number; // เวลาเฉลี่ยปิดงานก่อนใช้ระบบ (ชั่วโมง)
  baselineAddonAttachRatePct: number; // อัตราแนบผลวิเคราะห์/OBD2 ก่อนใช้ระบบ (%)
  baselineCloseCompletenessPct: number; // ความครบถ้วนเอกสารปิดงานก่อนใช้ระบบ (%)
  baselineErrorRatePct: number; // อัตราข้อผิดพลาด/ข้อมูลตกหล่นก่อนใช้ระบบ (%)
  industryLabel?: string; // หมวดอุตสาหกรรมสำหรับ Case Study (ต้องไม่มี PII)
  updatedAt?: string;
  updatedBy?: string;
}

export interface ImpactMetricsSnapshot {
  datasetMode: 'PRODUCTION' | 'SANDBOX_DEMO';
  totalJobs: number;
  closedJobs: number;
  excludedDemoJobsCount: number;
  // 1. MTTR / Cycle Time
  mttrSampleSize: number;
  currentMttrHours: number | null;
  baselineMttrHours: number;
  mttrReductionPct: number | null;
  // 2. Add-on Zero-Retype Attachment Rate
  addonAttachedJobs: number;
  engHelperAttachedJobs: number;
  obd2AttachedJobs: number;
  currentAddonAttachRatePct: number;
  baselineAddonAttachRatePct: number;
  addonAttachGainPct: number;
  // 3. Closure Completeness & Error Reduction
  photoEvidenceRatePct: number;
  signatureEvidenceRatePct: number;
  partsOrNoteEvidenceRatePct: number;
  currentCloseCompletenessPct: number;
  baselineCloseCompletenessPct: number;
  completenessGainPct: number;
  currentErrorRatePct: number | null;
  baselineErrorRatePct: number;
  errorRateReductionPct: number | null;
  computedAt: string;
}

export interface AnonymizedCaseStudyExport {
  schemaVersion: 'galaxy-impact-v1';
  privacyCompliance: 'PDPA_ANONYMIZED_NO_PII';
  piiStrippedGuarantee: true;
  isDemoDataset: boolean;
  exportedAt: string;
  periodLabel: string;
  organizationProfile: {
    industry: string;
    packageTier: PackageTier;
    volumeTier: 'SMALL_1_25' | 'MEDIUM_26_100' | 'LARGE_100_PLUS' | 'NO_DATA';
  };
  metrics: {
    sampleClosedJobs: number;
    mttrBeforeHours: number;
    mttrAfterHours: number | null;
    mttrReductionPct: number | null;
    addonAttachBeforePct: number;
    addonAttachAfterPct: number;
    addonAttachGainPct: number;
    closeCompletenessBeforePct: number;
    closeCompletenessAfterPct: number;
    completenessGainPct: number;
    errorRateBeforePct: number;
    errorRateAfterPct: number | null;
    errorRateReductionPct: number | null;
  };
  highlights: string[];
  summaryCardText: string;
}

export type DemoScenarioId = 'mep_building' | 'field_diagnostic' | 'fleet_obd2';

// ============================================================================
// Tool Requisition (Stored in existing Tab 12: 12_safety_measurements_log)
// ============================================================================

export type ToolRequisitionStatus = 'ISSUED' | 'RETURNED' | 'OVERDUE';

export type ToolIdentificationMode = 'AI_AUTO_LOCK' | 'MANUAL_FALLBACK';

export interface ToolRequisitionRecord {
  id: string;
  requisitionId?: string; // TRQ-YYYYMMDD-XXX
  toolCode: string;
  toolName: string;
  toolCategory?: string;
  requesterName: string;
  borrowerDepartment?: string;
  jobOrBuilding: string;
  quantity: number;
  unit: string;
  borrowDate: string; // YYYY-MM-DD
  borrowedAt?: string; // ISO timestamp
  dueReturnDate: string; // YYYY-MM-DD
  dueReturnTime?: string; // HH:mm
  note?: string;
  evidencePhotoUrl?: string;
  scanConfidence?: number; // 0-100
  identificationMode?: ToolIdentificationMode;
  status: ToolRequisitionStatus;
  idempotencyKey: string;
  createdAt: string;
  createdBy: string;
  returnedAt?: string;
  returnedBy?: string;
  returnNote?: string;
  syncedToRemote: boolean;
}

export interface ToolRequisitionInput {
  requisitionId?: string;
  toolCode: string;
  toolName: string;
  toolCategory?: string;
  requesterName: string;
  borrowerDepartment?: string;
  jobOrBuilding: string;
  quantity: number;
  unit?: string;
  borrowDate: string;
  borrowedAt?: string;
  dueReturnDate: string;
  dueReturnTime?: string;
  note?: string;
  evidencePhotoUrl?: string;
  scanConfidence?: number;
  identificationMode?: ToolIdentificationMode;
  idempotencyKey?: string;
}

export interface UpsertStockProductInput {
  product: StockProduct;
  existingProducts: StockProduct[];
  existingTransactions: StockTransaction[];
  originalSku?: string;
  adjustReason?: string;
  idempotencyKey?: string;
}

export interface UpsertStockProductResult {
  product: StockProduct;
  products: StockProduct[];
  transactions: StockTransaction[];
  lineLog?: LineNotificationLog | null;
  mode: 'BACKEND' | 'LOCAL_FALLBACK';
  deduplicated: boolean;
  idempotencyKey: string;
}




