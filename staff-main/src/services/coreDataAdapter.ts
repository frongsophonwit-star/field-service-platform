import type {
  AppPermissionKey,
  AppUser,
  AssetRegistryProfile,
  AuditLogEntry,
  EngineeringMeasurementEntry,
  InventoryMovementInput,
  InventoryMovementRecord,
  LineNotificationLog,
  MandatoryLotoPolicy,
  MeasurementGroupId,
  OwnerTenantRecord,
  PMSchedule,
  RepairTicket,
  SmartLotoRecord,
  StockProduct,
  StockStatus,
  StockTransaction,
  SubscriptionEntitlement,
  SubscriptionInvoice,
  ToolRequisitionInput,
  ToolRequisitionRecord,
  ToolRequisitionStatus,
  UpsertStockProductInput,
  UpsertStockProductResult,
  UserAccessRole,
  WorkOrderStage,
  WorkOrderSubStatus,
} from '../types';
import {
  buildMinimalLotoRecord,
  generateWorkOrderCode,
  type MinimalLotoLockStatus,
  type WorkOrderRiskLevel,
} from '../utils/workOrderWorkflow';
import {
  DEFAULT_HTTP_TIMEOUT_MS,
  SYNC_STATUS_BADGE_LABELS,
  fetchWithTimeout,
  safeFetchJson,
  type SyncDeliveryMode,
} from '../utils/safeHttp';
import { safeJsonParse, safeStorageSet } from '../utils/safeStorage';
import {
  buildIdempotencyKey,
  upsertRecordsById,
  type ImportedPmScheduleItem,
  type ImportedShiftRosterItem,
} from '../utils/spreadsheetImporter';
import {
  DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES,
  validateEngineeringMeasurementSubmission,
} from '@field-service/contracts/technician-os-phase52';
import {
  createGasModeClient,
  getActiveGasMode,
  readGasModeConfig,
  saveGasModeConfig,
  type GasMode,
} from '../utils/gasModeClient';
import {
  LOCAL_FALLBACK_ACCOUNTS,
  TEMP_PIN_TTL_MS,
  getUserPinStatusSummary,
  isLocalFallbackAuthToken,
  isValidPinFormat,
  issueTemporaryResetPinLocal,
  redactPinFromAuditText,
  type PinStatusKind,
  type PinSyncMode,
} from '../utils/pinSecurity';
import {
  canClaimRepairJob,
  normalizeOperationalRole,
  resolveDepartmentByRole,
  type ClaimRepairJobUser,
} from '../utils/orgRoleHelper';
import {
  DEFAULT_GAS_PROD_URL,
  getEffectiveGasUrl,
  isConfiguredGasWebAppUrl,
} from '../config/defaultEndpoints';

export { DEFAULT_GAS_PROD_URL, getEffectiveGasUrl, isConfiguredGasWebAppUrl };

// ============================================================================
// Core Types & Constants (Database-Agnostic Control Center Contract)
// ============================================================================

export type CoreEnvMode = GasMode; // 'DEV' | 'PROD'
export type CoreAdapterKind = 'GOOGLE_SHEETS' | 'POSTGRESQL';
export type SubAppKey = 'web' | 'staff' | 'diag' | 'obd2';
export type ControlCenterRole = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'STAFF';
export type ServiceHealthStatus = 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';
export type AuditTargetType =
  | 'TENANT'
  | 'TENANT_APP'
  | 'USER'
  | 'ENVIRONMENT'
  | 'CONNECTOR'
  | 'WORK_ORDER'
  | 'LOTO_SAFETY'
  | 'MEASUREMENT'
  | 'ASSET_REGISTRY'
  | 'INVENTORY'
  | 'TOOL_REQUISITION'
  | 'SYSTEM';
export type AuditSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface SubAppDefinition {
  key: SubAppKey;
  label: string;
  shortLabel: string;
  description: string;
  isCore: boolean;
  defaultEnabled: boolean;
}

export const SUB_APP_DEFINITIONS: readonly SubAppDefinition[] = [
  {
    key: 'web',
    label: 'Web Portal',
    shortLabel: 'Web',
    description: 'หน้าเว็บลูกค้า แจ้งซ่อม ติดตามสถานะ และเอกสารออนไลน์',
    isCore: true,
    defaultEnabled: true,
  },
  {
    key: 'staff',
    label: 'Staff Operations',
    shortLabel: 'Staff',
    description: 'ระบบปฏิบัติงานช่าง ใบงาน สต็อก คิวงาน และบัญชีหลัก',
    isCore: true,
    defaultEnabled: true,
  },
  {
    key: 'diag',
    label: 'Field Diag (EngHelper)',
    shortLabel: 'Diag',
    description: 'โมดูลวิเคราะห์ปัญหาหน้างานและช่วยประเมินอาการเสีย',
    isCore: false,
    defaultEnabled: true,
  },
  {
    key: 'obd2',
    label: 'OBD2 Scanner',
    shortLabel: 'OBD2',
    description: 'โมดูลอ่านโค้ด DTC และส่งผลสแกนเชื่อมใบงานอัตโนมัติ',
    isCore: false,
    defaultEnabled: false,
  },
] as const;

export type TenantAppFlags = Record<SubAppKey, boolean>;

export interface TenantAppState {
  tenantId: string;
  flags: TenantAppFlags;
  updatedAt: string;
  updatedBy?: string;
  syncedToRemote: boolean;
}

export interface AuditActor {
  id: string;
  name: string;
  role: string;
}

export interface ControlCenterUser {
  id: string;
  name: string;
  role: ControlCenterRole;
  legacyAccessRole: UserAccessRole;
  orgRole?: string;
  department?: string;
  active: boolean;
  tenantId?: string;
  tenantLabel?: string;
  hasPin: boolean;
  pinStatus?: PinStatusKind;
  tempPinExpiresAt?: string;
  tempPinRemainingMinutes?: number;
  permissions: AppPermissionKey[];
  createdAt: string;
  updatedAt: string;
}

export type PinResetRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface PinResetRequestRecord {
  id: string;
  targetUserId: string;
  targetUserName: string;
  targetDepartment?: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  reason: string;
  status: PinResetRequestStatus;
  requestedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface ServiceHealthItem {
  key: SubAppKey;
  name: string;
  status: ServiceHealthStatus;
  latencyMs: number | null;
  endpoint: string;
  detail: string;
  checkedAt: string;
}

export interface SystemErrorEvent {
  id: string;
  timestamp: string;
  source: string;
  tenantId?: string;
  tenantLabel?: string;
  message: string;
  severity: 'WARNING' | 'ERROR' | 'CRITICAL';
}

export interface SystemHealthSnapshot {
  checkedAt: string;
  envMode: CoreEnvMode;
  connectorKind: CoreAdapterKind;
  overallStatus: ServiceHealthStatus;
  apiLatencyMs: number | null;
  services: ServiceHealthItem[];
  recentErrors: SystemErrorEvent[];
}

export interface ConnectorDescriptor {
  kind: CoreAdapterKind;
  name: string;
  status: 'CONNECTED' | 'STANDBY' | 'NOT_CONFIGURED';
  endpointLabel: string;
  cacheTtlMs: number;
  schemaVersion: string;
  migrationReady: boolean;
  envMode: CoreEnvMode;
}

export interface ConnectorPingResult {
  ok: boolean;
  connectorKind: CoreAdapterKind;
  envMode: CoreEnvMode;
  latencyMs: number;
  checkedAt: string;
  endpoint: string;
  message: string;
  details?: Record<string, string | number | boolean>;
}

export interface ControlAuditEvent {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  targetUserName?: string;
  reason?: string;
  tenantId?: string;
  tenantLabel?: string;
  envMode: CoreEnvMode;
  summary: string;
  before?: string;
  after?: string;
  severity: AuditSeverity;
  source: 'CONTROL_CENTER' | 'SERVER_AUDIT' | 'GAS_SHEET';
}

export interface ControlAuditInput {
  actor: AuditActor;
  action: string;
  targetType: AuditTargetType;
  targetId: string;
  targetUserName?: string;
  reason?: string;
  tenantId?: string;
  tenantLabel?: string;
  summary: string;
  before?: string;
  after?: string;
  severity?: AuditSeverity;
}

export interface TenantsQueryResult {
  tenants: OwnerTenantRecord[];
  hasEnvOwnerKey: boolean;
  cachedAt: string;
  fromCache: boolean;
}

export interface TenantControlPatch {
  systemStatus?: 'ACTIVE' | 'SUSPENDED';
  paymentStatus?: 'PAID' | 'PENDING' | 'OVERDUE';
  contractType?: 'MONTHLY_SAAS' | 'ONE_TIME_SALE';
  monthlyFee?: number;
  dueDate?: string;
  lastPaidDate?: string;
  note?: string;
  ownerKey?: string;
}

export interface ControlCenterExportPayload {
  exportedAt: string;
  envMode: CoreEnvMode;
  connector: ConnectorDescriptor;
  tenants: OwnerTenantRecord[];
  tenantApps: Record<string, TenantAppState>;
  users: Array<Omit<ControlCenterUser, 'hasPin'>>;
  systemHealth: SystemHealthSnapshot;
  auditLogs: ControlAuditEvent[];
}

export type SafetyMeasurementRecordType =
  | 'LOTO_START'
  | 'LOTO_EXEMPT'
  | 'LOTO_DEISOLATION'
  | 'LOTO_POLICY'
  | 'WORK_ORDER_STAGE'
  | 'MEASUREMENT'
  | 'ASSET_HEALTH'
  | 'TOOL_REQUISITION'
  | 'TOOL_RETURN';

export interface SafetyMeasurementLogRecord {
  id: string;
  tenant_id: string;
  job_id: string;
  asset_id: string;
  record_type: SafetyMeasurementRecordType;
  payload_json: string;
  status: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
  idempotency_key: string;
  sync_version: number;
  synced_to_remote: boolean;
}

export interface AppendSafetyMeasurementInput {
  jobId: string;
  assetId?: string;
  recordType: SafetyMeasurementRecordType;
  payload: Record<string, unknown>;
  status: string;
  idempotencyKey?: string;
  syncVersion?: number;
}

export interface WorkOrderWorkflowOverlay {
  jobId: string;
  workflowStage: WorkOrderStage;
  subStatus?: WorkOrderSubStatus | '';
  building?: string;
  floor?: string;
  locationDetail?: string;
  rootCause?: string;
  resolutionSummary?: string;
  startedAt?: string;
  closedAt?: string;
  lotoRecord?: SmartLotoRecord;
  syncVersion: number;
  updatedAt: string;
  updatedBy: string;
}

export interface SubmitRepairTicketInput {
  name: string;
  company?: string;
  department: string;
  branch?: string;
  issueGroup: string;
  description: string;
  imageUrls: string[];
  assetId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  note?: string;
  priority?: 'ปกติ' | 'ด่วน' | 'ด่วนมาก';
  industryType?: string;
  templateId?: string;
  customFields?: Record<string, string>;
  workOrderCode?: string;
  riskLevel?: WorkOrderRiskLevel;
  lotoWpRef?: string;
  lotoPadlockCode?: string;
  lotoLockStatus?: MinimalLotoLockStatus;
  lotoRecord?: SmartLotoRecord;
  idempotencyKey?: string;
}

export interface SubmitRepairTicketResult {
  ticket: RepairTicket;
  mode: SyncDeliveryMode;
  syncLabel: string;
  lineLog?: LineNotificationLog;
  forceLogout?: boolean;
  forceLogoutReason?: string;
}

export interface ClaimRepairTicketInput {
  ticketId: string;
  ticket?: RepairTicket | null;
  actorUser: ClaimRepairJobUser;
  matchedEmployeeId?: string;
}

export interface ClaimRepairTicketResult {
  ticket: RepairTicket;
  mode: SyncDeliveryMode;
  syncLabel: string;
  lineLog?: LineNotificationLog;
  forceLogout?: boolean;
  forceLogoutReason?: string;
}

export interface SaveShiftRosterBatchResult {
  upsertedCount: number;
  deduplicatedCount: number;
  mode: SyncDeliveryMode;
  syncLabel: string;
  gasSynced?: boolean;
}

export interface BatchImportPmSchedulesResult {
  ok: boolean;
  pmSchedules: PMSchedule[];
  createdCount: number;
  updatedCount: number;
  deduplicatedCount: number;
  mode: SyncDeliveryMode;
  syncLabel: string;
  error?: string;
  forceLogout?: boolean;
}

export interface CoreDataAdapter {
  readonly kind: CoreAdapterKind;
  readonly envMode: CoreEnvMode;
  readonly cacheTtlMs: number;

  getConnectorDescriptor(): ConnectorDescriptor;
  clearCache(prefix?: string): void;

  // 1. Tenants
  listTenants(options?: { forceRefresh?: boolean }): Promise<TenantsQueryResult>;
  createTenant(
    input: { label: string; gasWebAppUrl: string; notes?: string },
    actor: AuditActor
  ): Promise<{ tenant: OwnerTenantRecord; tenants: OwnerTenantRecord[] }>;
  deleteTenant(
    tenantId: string,
    tenantLabel: string,
    actor: AuditActor
  ): Promise<{ tenants: OwnerTenantRecord[] }>;
  syncTenant(
    tenantId: string,
    ownerKey?: string
  ): Promise<{ tenant: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }>;
  updateTenantControl(
    tenant: OwnerTenantRecord,
    patch: TenantControlPatch,
    actor: AuditActor
  ): Promise<{ tenant?: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }>;
  getSubscriptionSnapshot(options?: {
    forceRefresh?: boolean;
  }): Promise<{ entitlement: SubscriptionEntitlement | null; invoices: SubscriptionInvoice[] }>;

  // 2. TenantApps (Feature Flags)
  listAllTenantApps(
    tenants: OwnerTenantRecord[],
    options?: { forceRefresh?: boolean }
  ): Promise<Record<string, TenantAppState>>;
  getTenantApps(tenantId: string, options?: { forceRefresh?: boolean }): Promise<TenantAppState>;
  setTenantAppFlag(
    params: {
      tenant: OwnerTenantRecord;
      appKey: SubAppKey;
      enabled: boolean;
      ownerKey?: string;
    },
    actor: AuditActor
  ): Promise<TenantAppState>;

  // 3. Users & Roles + PIN Governance
  listUsers(options?: {
    forceRefresh?: boolean;
  }): Promise<{ users: ControlCenterUser[]; fromCache: boolean }>;
  createUser(
    input: {
      name: string;
      pin?: string;
      createWithoutPin?: boolean;
      role: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser>;
  updateUserRoleAndStatus(
    userId: string,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser>;
  listPinResetRequests(options?: {
    forceRefresh?: boolean;
  }): Promise<PinResetRequestRecord[]>;
  submitPinResetRequest(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetDepartment?: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord>;
  issueTemporaryResetPin(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetRole?: string;
      reason: string;
      tempPin?: string;
      requestId?: string;
    },
    actor: AuditActor
  ): Promise<{
    temporaryPin: string;
    expiresAt: string;
    ttlMinutes: number;
    syncedToBackend: boolean;
  }>;
  rejectPinResetRequest(
    input: {
      requestId: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord>;
  recordPersonalPinChangeAudit(
    input: {
      targetUserId: string;
      targetUserName: string;
      syncMode: PinSyncMode;
      clearedTemporaryPin?: boolean;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlAuditEvent>;

  // 4. SystemHealth & Connectors
  getSystemHealth(
    tenants?: OwnerTenantRecord[],
    options?: { forceRefresh?: boolean }
  ): Promise<SystemHealthSnapshot>;
  pingConnector(): Promise<ConnectorPingResult>;
  buildExportSnapshot(tenants: OwnerTenantRecord[]): Promise<ControlCenterExportPayload>;

  // 5. AuditLogs (Append-Only)
  listAuditLogs(options?: {
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ logs: ControlAuditEvent[]; fromCache: boolean }>;
  appendAuditEvent(input: ControlAuditInput): Promise<ControlAuditEvent>;

  // 6. Operational Field Safety & Work Order Workflow (Tab 12: 12_safety_measurements_log)
  getMandatoryLotoPolicy(options?: { forceRefresh?: boolean }): Promise<MandatoryLotoPolicy>;
  saveMandatoryLotoPolicy(
    equipmentTypes: string[],
    actor: AuditActor
  ): Promise<MandatoryLotoPolicy>;
  listWorkOrderWorkflows(options?: {
    forceRefresh?: boolean;
  }): Promise<Record<string, WorkOrderWorkflowOverlay>>;
  saveWorkOrderWorkflow(
    overlay: Omit<WorkOrderWorkflowOverlay, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<WorkOrderWorkflowOverlay>;
  listSafetyMeasurementLogs(options?: {
    jobId?: string;
    assetId?: string;
    recordType?: SafetyMeasurementRecordType;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: SafetyMeasurementLogRecord[]; fromCache: boolean }>;
  appendSafetyMeasurementLog(
    input: AppendSafetyMeasurementInput,
    actor: AuditActor
  ): Promise<SafetyMeasurementLogRecord>;

  // 7. Phase 2: Smart Engineering Measurements (Tab 12) & Asset Registry (Tab 11)
  listEngineeringMeasurements(options?: {
    assetId?: string;
    jobId?: string;
    group?: MeasurementGroupId;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ entries: EngineeringMeasurementEntry[]; fromCache: boolean }>;
  recordEngineeringMeasurement(
    input: Omit<EngineeringMeasurementEntry, 'id' | 'status' | 'recordedAt' | 'recordedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<EngineeringMeasurementEntry>;
  listAssetRegistry(options?: {
    forceRefresh?: boolean;
  }): Promise<{ profiles: Record<string, AssetRegistryProfile>; fromCache: boolean }>;
  upsertAssetRegistryProfile(
    profile: Omit<AssetRegistryProfile, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<AssetRegistryProfile>;

  // 8. Phase 3: Inventory Movement Dedup (Tab 10: 10_billing_inventory)
  listInventoryMovements(options?: {
    jobId?: string;
    sku?: string;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ movements: InventoryMovementRecord[]; fromCache: boolean }>;
  recordInventoryMovement(
    input: InventoryMovementInput,
    actor: AuditActor
  ): Promise<{ movement: InventoryMovementRecord; deduplicated: boolean }>;
  upsertStockProduct(
    input: UpsertStockProductInput,
    actor: AuditActor
  ): Promise<UpsertStockProductResult>;

  // 9. Tool Requisition + Evidence Image (Tab 12: 12_safety_measurements_log, no new sheet tab)
  listToolRequisitions(options?: {
    jobOrBuilding?: string;
    status?: ToolRequisitionStatus;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: ToolRequisitionRecord[]; fromCache: boolean }>;
  createToolRequisition(
    input: ToolRequisitionInput,
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }>;
  markToolRequisitionReturned(
    input: {
      requisitionId: string;
      returnNote?: string;
      idempotencyKey?: string;
    },
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }>;

  // 10. Work Order Submission & Unified Spreadsheet Imports (18s Timeout + Local Fallback + Audit Log)
  submitRepairTicket(
    input: SubmitRepairTicketInput,
    actor: AuditActor
  ): Promise<SubmitRepairTicketResult>;
  claimRepairTicket(
    input: ClaimRepairTicketInput,
    actor: AuditActor
  ): Promise<ClaimRepairTicketResult>;
  saveShiftRosterBatch(
    items: ImportedShiftRosterItem[],
    actor: AuditActor,
    options?: { storageCacheKey?: string }
  ): Promise<SaveShiftRosterBatchResult>;
  batchImportPmSchedules(
    items: ImportedPmScheduleItem[],
    existingSchedules: readonly PMSchedule[],
    actor: AuditActor
  ): Promise<BatchImportPmSchedulesResult>;
}

// ============================================================================
// Security Utilities: UTF-8 Strict Control-Char Stripping & Formula Protection
// ============================================================================

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORMULA_INJECTION_PREFIX = /^[\s]*[=+\-@]/;

/**
 * Removes invalid UTF-16 unpaired surrogates, NULL bytes, C0/C1 control characters,
 * BOM, and Unicode BiDi override characters, then normalizes to UTF-8 NFC.
 */
export function sanitizeUtf8Strict(input: string): string {
  if (typeof input !== 'string') return '';

  // Strip unpaired UTF-16 surrogates so string encodes strictly as valid UTF-8.
  let validUtf8 = '';
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        validUtf8 += input[i] + input[i + 1];
        i += 1;
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue;
    }
    validUtf8 += input[i];
  }

  // Strip C0 control chars (keeping \n for multi-line notes, replacing \t/\r with space),
  // DEL (0x7F), C1 control chars (0x80-0x9F), BOM (0xFEFF), and BiDi spoofing overrides.
  const withoutControls = validUtf8
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');

  return withoutControls.normalize('NFC');
}

/**
 * Neutralizes spreadsheet Formula Injection (=, +, -, @) by prepending a leading apostrophe.
 * Also applies strict UTF-8 control character cleanup first.
 */
export function preventFormulaInjection(input: string): string {
  const cleaned = sanitizeUtf8Strict(input).trim();
  if (!cleaned) return '';
  if (FORMULA_INJECTION_PREFIX.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export function sanitizeOutboundString(input: string, maxLength = 500): string {
  const safe = preventFormulaInjection(input);
  return maxLength > 0 ? safe.slice(0, maxLength) : safe;
}

export function sanitizeOutboundCell(value: unknown, maxLength = 500): unknown {
  if (typeof value === 'string') {
    return sanitizeOutboundString(value, maxLength);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (typeof value === 'boolean' || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeOutboundCell(item, maxLength));
  }
  if (typeof value === 'object') {
    return sanitizeOutboundRecord(value as Record<string, unknown>, maxLength);
  }
  return sanitizeOutboundString(String(value), maxLength);
}

export function sanitizeOutboundRecord<T extends Record<string, unknown>>(
  record: T,
  maxLength = 500
): T {
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(record)) {
    if (DANGEROUS_KEYS.has(key)) continue;
    out[key] = sanitizeOutboundCell(val, maxLength);
  }
  return out as T;
}

export function formatSafeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = preventFormulaInjection(raw).replace(/\n/g, ' ');
  return `"${safe.replace(/"/g, '""')}"`;
}

export function assertSafeGasUrl(rawUrl: string): string {
  const cleaned = sanitizeUtf8Strict(rawUrl).trim();
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error('รูปแบบ URL ของ Google Apps Script ไม่ถูกต้อง');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('ลิงก์ Web App ต้องขึ้นต้นด้วย https:// เท่านั้น');
  }
  if (parsed.hostname !== 'script.google.com' && parsed.hostname !== 'script.googleusercontent.com') {
    throw new Error('อนุญาตเฉพาะโดเมน script.google.com หรือ script.googleusercontent.com เท่านั้น');
  }
  return parsed.toString();
}

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_LOCAL_MEDIA_PATH_REGEX = /^\/api\/media\/img_[a-f0-9]{24}\.(jpg|png|webp)$/i;
const MAX_SAFE_DATA_IMAGE_LENGTH = 140_000;

/**
 * Strict safe image URL filter for evidence photos (Tool Requisition / Safety Logs).
 * Allows only:
 * - Safe compressed raster Data URLs (jpeg/png/webp/gif; blocks SVG/HTML XSS)
 * - Local validated media paths (/api/media/img_*.jpg|png|webp)
 * - Well-formed https:// or http:// URLs (blocks javascript:, vbscript:, file:, data:text/html)
 */
export function sanitizeSafeEvidenceImageUrl(rawUrl?: string | null): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const cleaned = sanitizeUtf8Strict(rawUrl).trim();
  if (!cleaned) return undefined;

  if (cleaned.toLowerCase().startsWith('data:')) {
    const compact = cleaned.replace(/\s+/g, '');
    if (!SAFE_DATA_IMAGE_REGEX.test(compact)) {
      return undefined;
    }
    if (compact.length > MAX_SAFE_DATA_IMAGE_LENGTH) {
      return undefined;
    }
    return compact;
  }

  if (SAFE_LOCAL_MEDIA_PATH_REGEX.test(cleaned)) {
    return cleaned;
  }

  if (cleaned.length > 2048) {
    return undefined;
  }

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

// ============================================================================
// Client-Side TTL Cache (30-60s) + In-Flight Deduplication
// ============================================================================

export const MIN_CACHE_TTL_MS = 30_000;
export const DEFAULT_CACHE_TTL_MS = 45_000;
export const MAX_CACHE_TTL_MS = 60_000;

export function clampCacheTtlMs(ttlMs?: number): number {
  const candidate = Number(ttlMs);
  if (!Number.isFinite(candidate)) return DEFAULT_CACHE_TTL_MS;
  return Math.min(MAX_CACHE_TTL_MS, Math.max(MIN_CACHE_TTL_MS, Math.round(candidate)));
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  cachedAt: string;
}

class ClientTtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly ttlMs: number;
  private readonly nowFn: () => number;

  constructor(ttlMs: number, nowFn: () => number = () => Date.now()) {
    this.ttlMs = clampCacheTtlMs(ttlMs);
    this.nowFn = nowFn;
  }

  get<T>(key: string): { value: T; cachedAt: string } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (this.nowFn() >= entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return { value: entry.value as T, cachedAt: entry.cachedAt };
  }

  set<T>(key: string, value: T): string {
    const cachedAt = new Date(this.nowFn()).toISOString();
    this.store.set(key, {
      value,
      expiresAt: this.nowFn() + this.ttlMs,
      cachedAt,
    });
    return cachedAt;
  }

  async getOrFetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    forceRefresh = false
  ): Promise<{ value: T; cachedAt: string; fromCache: boolean }> {
    if (!forceRefresh) {
      const hit = this.get<T>(key);
      if (hit) {
        return { value: hit.value, cachedAt: hit.cachedAt, fromCache: true };
      }
      const existingPromise = this.inflight.get(key) as Promise<T> | undefined;
      if (existingPromise) {
        const value = await existingPromise;
        const postHit = this.get<T>(key);
        return {
          value,
          cachedAt: postHit?.cachedAt || new Date(this.nowFn()).toISOString(),
          fromCache: true,
        };
      }
    }

    const promise = fetcher()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .finally(() => {
        this.inflight.delete(key);
      });

    this.inflight.set(key, promise);
    const value = await promise;
    const hit = this.get<T>(key);
    return {
      value,
      cachedAt: hit?.cachedAt || new Date(this.nowFn()).toISOString(),
      fromCache: false,
    };
  }

  invalidatePrefix(prefix?: string): void {
    if (!prefix) {
      this.store.clear();
      return;
    }
    for (const key of Array.from(this.store.keys())) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }
}

// ============================================================================
// Storage Helpers (Safe Browser / Node Test Fallback)
// ============================================================================

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

class InMemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultStorage(): KeyValueStorage {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return new InMemoryStorage();
}

function readJsonStorage<T>(storage: KeyValueStorage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    return safeJsonParse<T>(raw, fallback);
  } catch {
    return fallback;
  }
}

function writeJsonStorage<T>(storage: KeyValueStorage, key: string, value: T): void {
  safeStorageSet(key, value, storage);
}

// ============================================================================
// Role & Flag Mapping Helpers
// ============================================================================

export function defaultTenantAppFlags(): TenantAppFlags {
  return {
    web: true,
    staff: true,
    diag: true,
    obd2: false,
  };
}

export function mapControlRoleToLegacy(role: ControlCenterRole): UserAccessRole {
  if (role === 'SUPER_ADMIN') return 'Admin';
  if (role === 'TENANT_ADMIN') return 'Dept Head';
  return 'Staff';
}

export function mapLegacyRoleToControl(role: UserAccessRole): ControlCenterRole {
  if (role === 'Admin') return 'SUPER_ADMIN';
  if (role === 'Dept Head') return 'TENANT_ADMIN';
  return 'STAFF';
}

export function getControlRoleLabel(role: ControlCenterRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'Super Admin';
    case 'TENANT_ADMIN':
      return 'Tenant Admin';
    case 'STAFF':
    default:
      return 'Staff';
  }
}

function defaultPermissionsForControlRole(role: ControlCenterRole): AppPermissionKey[] {
  if (role === 'SUPER_ADMIN') {
    return ['home', 'staff', 'strack', 'quotations', 'summary', 'employees', 'settings'];
  }
  if (role === 'TENANT_ADMIN') {
    return ['home', 'staff', 'strack', 'quotations', 'summary', 'employees'];
  }
  return ['home', 'staff', 'strack'];
}

function createEventId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomPart}`;
}

function readViteEnv(key: string): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const val = env?.[key];
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

// ============================================================================
// Environment Mode Persistence Helpers
// ============================================================================

const CORE_ENV_MODE_KEY = 'control_center_env_mode_v1';

export function getControlCenterEnvMode(storage: KeyValueStorage = getDefaultStorage()): CoreEnvMode {
  try {
    const stored = storage.getItem(CORE_ENV_MODE_KEY)?.trim().toUpperCase();
    if (stored === 'DEV' || stored === 'PROD') return stored;
  } catch {
    // fallback
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      return getActiveGasMode(window.localStorage);
    } catch {
      // fallback
    }
  }
  const envVal = readViteEnv('VITE_CONTROL_ENV_MODE').toUpperCase();
  return envVal === 'PROD' ? 'PROD' : 'DEV';
}

export function setControlCenterEnvMode(
  mode: CoreEnvMode,
  storage: KeyValueStorage = getDefaultStorage()
): void {
  storage.setItem(CORE_ENV_MODE_KEY, mode);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const current = readGasModeConfig(mode, window.localStorage);
      saveGasModeConfig(mode, { ...current, envMode: mode }, window.localStorage);
    } catch {
      // Ignore if GAS config hasn't been initialized yet
    }
  }
}

// ============================================================================
// SheetsCoreAdapter (Default Implementation — Google Sheets / Apps Script)
// ============================================================================

export interface SheetsCoreAdapterOptions {
  authToken: string;
  envMode?: CoreEnvMode;
  cacheTtlMs?: number;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: KeyValueStorage;
  nowFn?: () => number;
}

interface UserRoleOverlay {
  name?: string;
  role: ControlCenterRole;
  active?: boolean;
  department?: string;
  tenantId?: string;
  tenantLabel?: string;
  updatedAt: string;
}

const TENANT_APPS_STORAGE_PREFIX = 'core_adapter_tenant_apps_v1_';
const AUDIT_LEDGER_STORAGE_PREFIX = 'core_adapter_audit_ledger_v1_';
const USER_ROLE_OVERLAY_KEY = 'core_adapter_user_role_overlay_v1';
const LOCAL_USERS_STORAGE_PREFIX = 'core_adapter_local_users_v1_';
const PIN_RESET_REQUESTS_STORAGE_PREFIX = 'core_adapter_pin_reset_requests_v1_';
const LOTO_POLICY_STORAGE_PREFIX = 'techflow_mandatory_loto_policy_v1_';
const WO_WORKFLOW_STORAGE_PREFIX = 'techflow_wo_workflow_overlay_v1_';
const SAFETY_LOG_STORAGE_PREFIX = 'techflow_safety_measurements_log_v1_';
const ASSET_REGISTRY_STORAGE_PREFIX = 'techflow_assets_registry_v1_';
const INVENTORY_MOVEMENT_STORAGE_PREFIX = 'techflow_inventory_movements_v1_';
const STOCK_PRODUCT_IDEMPOTENCY_PREFIX = 'techflow_stock_product_idempotency_v1_';

export class SheetsCoreAdapter implements CoreDataAdapter {
  public readonly kind: CoreAdapterKind = 'GOOGLE_SHEETS';
  public readonly envMode: CoreEnvMode;
  public readonly cacheTtlMs: number;

  private readonly authToken: string;
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly storage: KeyValueStorage;
  private readonly cache: ClientTtlCache;
  private readonly nowFn: () => number;

  constructor(options: SheetsCoreAdapterOptions) {
    this.authToken = options.authToken || '';
    this.envMode = options.envMode || getControlCenterEnvMode(options.storage);
    this.cacheTtlMs = clampCacheTtlMs(options.cacheTtlMs);
    this.apiBaseUrl = (options.apiBaseUrl || '').replace(/\/+$/, '');
    const rawFetch = options.fetchImpl || globalThis.fetch.bind(globalThis);
    this.fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) =>
      fetchWithTimeout(typeof input === 'string' ? input : input.toString(), {
        ...(init || {}),
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        fetchImpl: rawFetch,
      })) as typeof fetch;
    this.storage = options.storage || getDefaultStorage();
    this.nowFn = options.nowFn || (() => Date.now());
    this.cache = new ClientTtlCache(this.cacheTtlMs, this.nowFn);
  }

  private buildHeaders(withJson = false): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    if (withJson) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }

  private endpoint(path: string): string {
    return `${this.apiBaseUrl}${path}`;
  }

  private getTenantAppsStorageKey(): string {
    return `${TENANT_APPS_STORAGE_PREFIX}${this.envMode}`;
  }

  private getAuditLedgerStorageKey(): string {
    return `${AUDIT_LEDGER_STORAGE_PREFIX}${this.envMode}`;
  }

  public getConnectorDescriptor(): ConnectorDescriptor {
    let endpointLabel = '/api/owner/tenants -> Google Apps Script (/exec)';
    try {
      const effectiveUrl = getEffectiveGasUrl();
      if (isConfiguredGasWebAppUrl(effectiveUrl)) {
        endpointLabel = effectiveUrl;
      } else if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl) {
          endpointLabel = gasCfg.gasUrl;
        }
      }
    } catch {
      // Keep default label
    }

    return {
      kind: 'GOOGLE_SHEETS',
      name: 'Google Sheets & Apps Script Connector',
      status: 'CONNECTED',
      endpointLabel,
      cacheTtlMs: this.cacheTtlMs,
      schemaVersion: 'v1.sheets-adapter',
      migrationReady: true,
      envMode: this.envMode,
    };
  }

  public clearCache(prefix?: string): void {
    this.cache.invalidatePrefix(prefix);
  }

  // --------------------------------------------------------------------------
  // 1. Tenants
  // --------------------------------------------------------------------------

  public async listTenants(options?: { forceRefresh?: boolean }): Promise<TenantsQueryResult> {
    const cacheKey = `tenants:${this.envMode}`;
    const result = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const res = await this.fetchImpl(this.endpoint('/api/owner/tenants'), {
          headers: this.buildHeaders(false),
        });
        const data = (await res.json().catch(() => ({}))) as {
          tenants?: OwnerTenantRecord[];
          hasEnvOwnerKey?: boolean;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `โหลดรายชื่อบริษัทลูกค้าไม่สำเร็จ (HTTP ${res.status})`);
        }
        return {
          tenants: Array.isArray(data.tenants) ? data.tenants : [],
          hasEnvOwnerKey: Boolean(data.hasEnvOwnerKey),
        };
      },
      Boolean(options?.forceRefresh)
    );

    return {
      tenants: result.value.tenants,
      hasEnvOwnerKey: result.value.hasEnvOwnerKey,
      cachedAt: result.cachedAt,
      fromCache: result.fromCache,
    };
  }

  public async createTenant(
    input: { label: string; gasWebAppUrl: string; notes?: string },
    actor: AuditActor
  ): Promise<{ tenant: OwnerTenantRecord; tenants: OwnerTenantRecord[] }> {
    const safeUrl = assertSafeGasUrl(input.gasWebAppUrl);
    const sanitizedPayload = sanitizeOutboundRecord(
      {
        label: sanitizeOutboundString(input.label, 120),
        gasWebAppUrl: safeUrl,
        ...(input.notes ? { notes: sanitizeOutboundString(input.notes, 300) } : {}),
      },
      300
    );

    if (!sanitizedPayload.label) {
      throw new Error('กรุณาระบุชื่อบริษัทลูกค้าให้ถูกต้อง');
    }

    const res = await this.fetchImpl(this.endpoint('/api/owner/tenants'), {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify(sanitizedPayload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      tenant?: OwnerTenantRecord;
      tenants?: OwnerTenantRecord[];
      error?: string;
    };
    if (!res.ok || !data.tenant) {
      throw new Error(data.error || `เพิ่มบริษัทลูกค้าไม่สำเร็จ (HTTP ${res.status})`);
    }

    this.cache.invalidatePrefix('tenants:');
    this.cache.invalidatePrefix('health:');

    await this.appendAuditEvent({
      actor,
      action: 'TENANT_CREATE',
      targetType: 'TENANT',
      targetId: data.tenant.id,
      tenantId: data.tenant.id,
      tenantLabel: data.tenant.label,
      summary: `เพิ่มบริษัทลูกค้า "${data.tenant.label}" เข้าสู่ Control Center`,
      after: safeUrl,
      severity: 'INFO',
    });

    return {
      tenant: data.tenant,
      tenants: Array.isArray(data.tenants) ? data.tenants : [data.tenant],
    };
  }

  public async deleteTenant(
    tenantId: string,
    tenantLabel: string,
    actor: AuditActor
  ): Promise<{ tenants: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    const res = await this.fetchImpl(
      this.endpoint(`/api/owner/tenants/${encodeURIComponent(safeId)}`),
      {
        method: 'DELETE',
        headers: this.buildHeaders(false),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      tenants?: OwnerTenantRecord[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `นำบริษัทลูกค้าออกไม่สำเร็จ (HTTP ${res.status})`);
    }

    this.cache.invalidatePrefix('tenants:');
    this.cache.invalidatePrefix('health:');

    await this.appendAuditEvent({
      actor,
      action: 'TENANT_REMOVE',
      targetType: 'TENANT',
      targetId: safeId,
      tenantId: safeId,
      tenantLabel: sanitizeOutboundString(tenantLabel, 120),
      summary: `นำบริษัท "${sanitizeOutboundString(tenantLabel, 120)}" ออกจาก Control Center`,
      severity: 'CRITICAL',
    });

    return { tenants: Array.isArray(data.tenants) ? data.tenants : [] };
  }

  public async syncTenant(
    tenantId: string,
    ownerKey?: string
  ): Promise<{ tenant: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    const res = await this.fetchImpl(
      this.endpoint(`/api/owner/tenants/${encodeURIComponent(safeId)}/dashboard`),
      {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify({
          ownerKey: ownerKey ? sanitizeUtf8Strict(ownerKey).trim() : undefined,
        }),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      tenant?: OwnerTenantRecord;
      tenants?: OwnerTenantRecord[];
      error?: string;
    };

    this.cache.invalidatePrefix('tenants:');
    this.cache.invalidatePrefix('health:');

    if (!res.ok || !data.tenant) {
      throw new Error(data.error || `ซิงก์สถานะบริษัทลูกค้าไม่สำเร็จ (HTTP ${res.status})`);
    }
    return { tenant: data.tenant, tenants: data.tenants };
  }

  public async updateTenantControl(
    tenant: OwnerTenantRecord,
    patch: TenantControlPatch,
    actor: AuditActor
  ): Promise<{ tenant?: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenant.id).trim();
    const sanitizedPatch: Record<string, unknown> = {};
    if (patch.ownerKey !== undefined && patch.ownerKey.trim()) {
      sanitizedPatch.ownerKey = sanitizeUtf8Strict(patch.ownerKey).trim();
    }
    if (patch.systemStatus !== undefined) sanitizedPatch.systemStatus = patch.systemStatus;
    if (patch.paymentStatus !== undefined) sanitizedPatch.paymentStatus = patch.paymentStatus;
    if (patch.contractType !== undefined) sanitizedPatch.contractType = patch.contractType;
    if (patch.monthlyFee !== undefined) {
      sanitizedPatch.monthlyFee = Math.max(0, Number(patch.monthlyFee) || 0);
    }
    if (patch.dueDate !== undefined) {
      sanitizedPatch.dueDate = sanitizeUtf8Strict(patch.dueDate).trim().slice(0, 20);
    }
    if (patch.lastPaidDate !== undefined) {
      sanitizedPatch.lastPaidDate = sanitizeUtf8Strict(patch.lastPaidDate).trim().slice(0, 20);
    }
    if (patch.note !== undefined) {
      sanitizedPatch.note = sanitizeOutboundString(patch.note, 300);
    }

    const res = await this.fetchImpl(
      this.endpoint(`/api/owner/tenants/${encodeURIComponent(safeId)}/control`),
      {
        method: 'POST',
        headers: this.buildHeaders(true),
        body: JSON.stringify(sanitizedPatch),
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      tenant?: OwnerTenantRecord;
      tenants?: OwnerTenantRecord[];
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || `ส่งคำสั่งควบคุมบริษัทไม่สำเร็จ (HTTP ${res.status})`);
    }

    this.cache.invalidatePrefix('tenants:');
    this.cache.invalidatePrefix('health:');

    const prevStatus = tenant.lastBilling?.systemStatus || 'ACTIVE';
    const nextStatus = patch.systemStatus || prevStatus;
    const isSuspendAction = patch.systemStatus === 'SUSPENDED' && prevStatus !== 'SUSPENDED';

    await this.appendAuditEvent({
      actor,
      action: isSuspendAction
        ? 'TENANT_SUSPEND'
        : patch.systemStatus === 'ACTIVE' && prevStatus === 'SUSPENDED'
          ? 'TENANT_ACTIVATE'
          : 'TENANT_BILLING_UPDATE',
      targetType: 'TENANT',
      targetId: safeId,
      tenantId: safeId,
      tenantLabel: tenant.label,
      summary: isSuspendAction
        ? `สั่งระงับการใช้งานระบบของบริษัท "${tenant.label}"`
        : patch.systemStatus === 'ACTIVE' && prevStatus === 'SUSPENDED'
          ? `สั่งเปิดใช้งานระบบของบริษัท "${tenant.label}" อีกครั้ง`
          : `อัปเดตข้อมูลบิลและสัญญาของบริษัท "${tenant.label}"`,
      before: `status=${prevStatus}, fee=${Number(tenant.lastBilling?.monthlyFee) || 0}`,
      after: `status=${nextStatus}, fee=${
        patch.monthlyFee !== undefined
          ? Number(patch.monthlyFee) || 0
          : Number(tenant.lastBilling?.monthlyFee) || 0
      }`,
      severity: isSuspendAction ? 'CRITICAL' : 'INFO',
    });

    return { tenant: data.tenant, tenants: data.tenants };
  }

  public async getSubscriptionSnapshot(options?: {
    forceRefresh?: boolean;
  }): Promise<{ entitlement: SubscriptionEntitlement | null; invoices: SubscriptionInvoice[] }> {
    const cacheKey = `subscription:${this.envMode}`;
    const result = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const res = await this.fetchImpl(this.endpoint('/api/billing/subscription'), {
          headers: this.buildHeaders(false),
        });
        const data = (await res.json().catch(() => ({}))) as {
          entitlement?: SubscriptionEntitlement | null;
          invoices?: SubscriptionInvoice[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || `โหลดข้อมูล Subscription ไม่สำเร็จ (HTTP ${res.status})`);
        }
        return {
          entitlement: data.entitlement || null,
          invoices: Array.isArray(data.invoices) ? data.invoices : [],
        };
      },
      Boolean(options?.forceRefresh)
    );
    return result.value;
  }

  // --------------------------------------------------------------------------
  // 2. TenantApps (Feature Flags)
  // --------------------------------------------------------------------------

  private readAllStoredTenantApps(): Record<string, TenantAppState> {
    return readJsonStorage<Record<string, TenantAppState>>(
      this.storage,
      this.getTenantAppsStorageKey(),
      {}
    );
  }

  public async listAllTenantApps(
    tenants: OwnerTenantRecord[],
    options?: { forceRefresh?: boolean }
  ): Promise<Record<string, TenantAppState>> {
    const cacheKey = `tenant_apps:all:${this.envMode}:${tenants.map((t) => t.id).join(',')}`;
    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const stored = this.readAllStoredTenantApps();
        const result: Record<string, TenantAppState> = {};
        const nowIso = new Date(this.nowFn()).toISOString();

        for (const tenant of tenants) {
          const existing = stored[tenant.id];
          const isSuspended = tenant.lastBilling?.systemStatus === 'SUSPENDED';
          result[tenant.id] = existing
            ? {
                ...existing,
                flags: {
                  ...defaultTenantAppFlags(),
                  ...existing.flags,
                },
              }
            : {
                tenantId: tenant.id,
                flags: isSuspended
                  ? { web: false, staff: false, diag: false, obd2: false }
                  : defaultTenantAppFlags(),
                updatedAt: tenant.lastSyncedAt || nowIso,
                syncedToRemote: false,
              };
        }
        return result;
      },
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async getTenantApps(
    tenantId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<TenantAppState> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    const cacheKey = `tenant_apps:${this.envMode}:${safeId}`;
    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const stored = this.readAllStoredTenantApps();
        if (stored[safeId]) return stored[safeId];
        return {
          tenantId: safeId,
          flags: defaultTenantAppFlags(),
          updatedAt: new Date(this.nowFn()).toISOString(),
          syncedToRemote: false,
        };
      },
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async setTenantAppFlag(
    params: {
      tenant: OwnerTenantRecord;
      appKey: SubAppKey;
      enabled: boolean;
      ownerKey?: string;
    },
    actor: AuditActor
  ): Promise<TenantAppState> {
    const { tenant, appKey, enabled, ownerKey } = params;
    const safeTenantId = sanitizeUtf8Strict(tenant.id).trim();
    const stored = this.readAllStoredTenantApps();
    const prevState: TenantAppState = stored[safeTenantId] || {
      tenantId: safeTenantId,
      flags: defaultTenantAppFlags(),
      updatedAt: new Date(this.nowFn()).toISOString(),
      syncedToRemote: false,
    };

    const prevEnabled = Boolean(prevState.flags[appKey]);
    const nextFlags: TenantAppFlags = {
      ...defaultTenantAppFlags(),
      ...prevState.flags,
      [appKey]: enabled,
    };

    // Best-effort remote sync to tenant control note metadata when ownerKey is provided
    let syncedToRemote = false;
    if (ownerKey && ownerKey.trim()) {
      try {
        const flagSummary = (Object.keys(nextFlags) as SubAppKey[])
          .map((k) => `${k}:${nextFlags[k] ? '1' : '0'}`)
          .join(',');
        const noteTag = sanitizeOutboundString(`[APPS:${flagSummary}]`, 280);
        const res = await this.fetchImpl(
          this.endpoint(`/api/owner/tenants/${encodeURIComponent(safeTenantId)}/control`),
          {
            method: 'POST',
            headers: this.buildHeaders(true),
            body: JSON.stringify({
              ownerKey: sanitizeUtf8Strict(ownerKey).trim(),
              note: noteTag,
            }),
          }
        );
        syncedToRemote = res.ok;
      } catch {
        syncedToRemote = false;
      }
    }

    const nextState: TenantAppState = {
      tenantId: safeTenantId,
      flags: nextFlags,
      updatedAt: new Date(this.nowFn()).toISOString(),
      updatedBy: sanitizeOutboundString(actor.name, 80),
      syncedToRemote,
    };

    stored[safeTenantId] = nextState;
    writeJsonStorage(this.storage, this.getTenantAppsStorageKey(), stored);
    this.cache.invalidatePrefix('tenant_apps:');

    const appDef = SUB_APP_DEFINITIONS.find((a) => a.key === appKey);
    const appName = appDef ? appDef.label : appKey.toUpperCase();
    const isCoreDisable = Boolean(appDef?.isCore) && !enabled;

    await this.appendAuditEvent({
      actor,
      action: enabled ? 'TENANT_APP_ENABLE' : 'TENANT_APP_DISABLE',
      targetType: 'TENANT_APP',
      targetId: `${safeTenantId}:${appKey}`,
      tenantId: safeTenantId,
      tenantLabel: tenant.label,
      summary: `${enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}โมดูล ${appName} สำหรับบริษัท "${tenant.label}"`,
      before: `${appKey}=${prevEnabled ? 'ON' : 'OFF'}`,
      after: `${appKey}=${enabled ? 'ON' : 'OFF'}`,
      severity: isCoreDisable ? 'CRITICAL' : 'INFO',
    });

    return nextState;
  }

  // --------------------------------------------------------------------------
  // 3. Users & Roles + PIN Governance
  // --------------------------------------------------------------------------

  private readUserRoleOverlays(): Record<string, UserRoleOverlay> {
    return readJsonStorage<Record<string, UserRoleOverlay>>(
      this.storage,
      USER_ROLE_OVERLAY_KEY,
      {}
    );
  }

  private getLocalUsersStorageKey(): string {
    return `${LOCAL_USERS_STORAGE_PREFIX}${this.envMode}`;
  }

  private getPinResetRequestsStorageKey(): string {
    return `${PIN_RESET_REQUESTS_STORAGE_PREFIX}${this.envMode}`;
  }

  private readLocalFallbackUsers(): AppUser[] {
    const stored = readJsonStorage<AppUser[]>(this.storage, this.getLocalUsersStorageKey(), []);
    const nowIso = new Date(this.nowFn()).toISOString();
    const byId = new Map<string, AppUser>();
    for (const spec of LOCAL_FALLBACK_ACCOUNTS) {
      byId.set(spec.id, {
        id: spec.id,
        name: spec.name,
        accessRole: spec.accessRole,
        orgRole: spec.orgRole,
        department: spec.departmentName,
        active: true,
        permissions: [...spec.permissions],
        hasPin: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    for (const u of stored) {
      if (u && u.id) {
        byId.set(u.id, u);
      }
    }
    return Array.from(byId.values());
  }

  private writeLocalFallbackUsers(users: AppUser[]): void {
    writeJsonStorage(this.storage, this.getLocalUsersStorageKey(), users);
  }

  private mapAppUserToControlUser(
    user: AppUser,
    overlays: Record<string, UserRoleOverlay>
  ): ControlCenterUser {
    const overlay = overlays[user.id];
    const role = overlay?.role || mapLegacyRoleToControl(user.accessRole);
    const active = overlay?.active !== undefined ? overlay.active : user.active !== false;
    const orgRole =
      user.orgRole ||
      normalizeOperationalRole({
        userName: overlay?.name || user.name,
        accessRole: user.accessRole,
      });
    const department =
      overlay?.department ||
      user.department ||
      resolveDepartmentByRole(
        normalizeOperationalRole({
          role: orgRole,
          userName: overlay?.name || user.name,
          accessRole: user.accessRole,
        })
      );
    const pinMeta = getUserPinStatusSummary({
      userId: user.id,
      hasPin: Boolean(user.hasPin),
      active,
      storage: this.storage,
      nowFn: this.nowFn,
    });
    return {
      id: user.id,
      name: overlay?.name || user.name,
      role,
      legacyAccessRole: user.accessRole,
      orgRole,
      department,
      active,
      tenantId: overlay?.tenantId,
      tenantLabel: overlay?.tenantLabel,
      hasPin: Boolean(user.hasPin),
      pinStatus: pinMeta.kind,
      tempPinExpiresAt: pinMeta.expiresAt,
      tempPinRemainingMinutes: pinMeta.remainingMinutes,
      permissions: Array.isArray(user.permissions) ? user.permissions : [],
      createdAt: user.createdAt,
      updatedAt: overlay?.updatedAt || user.updatedAt,
    };
  }

  public async listUsers(options?: {
    forceRefresh?: boolean;
  }): Promise<{ users: ControlCenterUser[]; fromCache: boolean }> {
    const cacheKey = `users:${this.envMode}`;
    const result = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const overlays = this.readUserRoleOverlays();
        if (isLocalFallbackAuthToken(this.authToken)) {
          return this.readLocalFallbackUsers().map((u) =>
            this.mapAppUserToControlUser(u, overlays)
          );
        }
        try {
          const res = await this.fetchImpl(this.endpoint('/api/users'), {
            headers: this.buildHeaders(false),
          });
          const data = (await res.json().catch(() => ({}))) as {
            users?: AppUser[];
            error?: string;
          };
          if (!res.ok) {
            if (res.status === 401 || res.status === 403 || res.status === 404) {
              return this.readLocalFallbackUsers().map((u) =>
                this.mapAppUserToControlUser(u, overlays)
              );
            }
            throw new Error(data.error || `โหลดรายชื่อผู้ใช้งานไม่สำเร็จ (HTTP ${res.status})`);
          }
          const rawUsers = Array.isArray(data.users) ? data.users : [];
          return rawUsers.map((u) => this.mapAppUserToControlUser(u, overlays));
        } catch (err) {
          if (err instanceof Error && /โหลดรายชื่อผู้ใช้งานไม่สำเร็จ/.test(err.message)) {
            throw err;
          }
          return this.readLocalFallbackUsers().map((u) =>
            this.mapAppUserToControlUser(u, overlays)
          );
        }
      },
      Boolean(options?.forceRefresh)
    );

    return { users: result.value, fromCache: result.fromCache };
  }

  public async createUser(
    input: {
      name: string;
      pin?: string;
      createWithoutPin?: boolean;
      role: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser> {
    const safeName = sanitizeOutboundString(input.name, 80);
    const safePin = sanitizeUtf8Strict(input.pin || '').replace(/\D/g, '').slice(0, 6);
    const safeDept = input.department ? sanitizeOutboundString(input.department, 120) : undefined;
    if (!safeName) {
      throw new Error('กรุณาระบุชื่อผู้ใช้งาน');
    }
    if (!input.createWithoutPin && !isValidPinFormat(safePin)) {
      throw new Error('รหัส PIN ต้องเป็นตัวเลข 4–6 หลักเท่านั้น');
    }

    const legacyAccessRole = mapControlRoleToLegacy(input.role);
    const nowIso = new Date(this.nowFn()).toISOString();
    let finalAppUser: AppUser | null = null;

    if (!input.createWithoutPin && !isLocalFallbackAuthToken(this.authToken)) {
      // Existing /api/users POST accepts 'Admin' or 'Staff'; if TENANT_ADMIN, create then patch to Dept Head
      const createRole: UserAccessRole = legacyAccessRole === 'Admin' ? 'Admin' : 'Staff';
      const payload = sanitizeOutboundRecord(
        {
          name: safeName,
          pin: safePin,
          accessRole: createRole,
          active: input.active !== false,
          permissions: defaultPermissionsForControlRole(input.role),
        },
        120
      );

      try {
        const res = await this.fetchImpl(this.endpoint('/api/users'), {
          method: 'POST',
          headers: this.buildHeaders(true),
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          user?: AppUser;
          error?: string;
        };
        if (res.ok && data.user) {
          finalAppUser = data.user;
          if (legacyAccessRole === 'Dept Head') {
            const patchRes = await this.fetchImpl(
              this.endpoint(`/api/users/${encodeURIComponent(data.user.id)}`),
              {
                method: 'PATCH',
                headers: this.buildHeaders(true),
                body: JSON.stringify({
                  accessRole: 'Dept Head',
                  permissions: defaultPermissionsForControlRole('TENANT_ADMIN'),
                }),
              }
            );
            const patchData = (await patchRes.json().catch(() => ({}))) as { user?: AppUser };
            if (patchRes.ok && patchData.user) {
              finalAppUser = patchData.user;
            }
          }
        } else if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
          throw new Error(data.error || `สร้างผู้ใช้งานไม่สำเร็จ (HTTP ${res.status})`);
        }
      } catch (err) {
        if (err instanceof Error && /สร้างผู้ใช้งานไม่สำเร็จ|ซ้ำ|PIN/i.test(err.message)) {
          throw err;
        }
      }
    }

    if (!finalAppUser) {
      const localList = this.readLocalFallbackUsers();
      finalAppUser = {
        id: createEventId('USR'),
        name: safeName,
        accessRole: legacyAccessRole,
        department: safeDept,
        active: input.active !== false,
        permissions: defaultPermissionsForControlRole(input.role),
        hasPin: !input.createWithoutPin && Boolean(safePin),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      this.writeLocalFallbackUsers([...localList, finalAppUser]);
    }

    // Store initial PIN as a 15-minute temporary credential locally (zero plaintext)
    if (!input.createWithoutPin && safePin) {
      issueTemporaryResetPinLocal({
        targetUserId: finalAppUser.id,
        targetUserName: safeName,
        reason: 'ออกรหัส PIN เริ่มต้นสำหรับบัญชีใหม่ (ต้องเปลี่ยนเมื่อเข้าใช้งานครั้งแรก)',
        issuedBy: actor.name || actor.id,
        tempPin: safePin,
        ttlMs: TEMP_PIN_TTL_MS,
        storage: this.storage,
        nowFn: this.nowFn,
      });
    }

    const overlays = this.readUserRoleOverlays();
    overlays[finalAppUser.id] = {
      name: safeName,
      role: input.role,
      active: input.active !== false,
      department: safeDept,
      tenantId: input.tenantId ? sanitizeUtf8Strict(input.tenantId).trim() : undefined,
      tenantLabel: input.tenantLabel ? sanitizeOutboundString(input.tenantLabel, 120) : undefined,
      updatedAt: nowIso,
    };
    writeJsonStorage(this.storage, USER_ROLE_OVERLAY_KEY, overlays);
    this.cache.invalidatePrefix('users:');

    const mapped = this.mapAppUserToControlUser(finalAppUser, overlays);

    await this.appendAuditEvent({
      actor,
      action: 'USER_CREATE',
      targetType: 'USER',
      targetId: mapped.id,
      targetUserName: mapped.name,
      tenantId: mapped.tenantId,
      tenantLabel: mapped.tenantLabel,
      summary: `สร้างบัญชีผู้ใช้ "${mapped.name}" บทบาท ${getControlRoleLabel(mapped.role)}`,
      after: `role=${mapped.role}, active=${mapped.active}`,
      severity: mapped.role === 'SUPER_ADMIN' ? 'WARNING' : 'INFO',
    });

    return mapped;
  }

  public async updateUserRoleAndStatus(
    userId: string,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser> {
    const safeId = sanitizeUtf8Strict(userId).trim();
    const existingList = await this.listUsers();
    const existingUser = existingList.users.find((u) => u.id === safeId);

    const body: Record<string, unknown> = {};
    let safeName: string | undefined;
    if (patch.name !== undefined) {
      safeName = sanitizeOutboundString(patch.name, 80);
      if (!safeName) throw new Error('ชื่อผู้ใช้งานต้องไม่เป็นค่าว่าง');
      body.name = safeName;
    }
    if (patch.role !== undefined) {
      body.accessRole = mapControlRoleToLegacy(patch.role);
      body.permissions = defaultPermissionsForControlRole(patch.role);
    }
    if (patch.active !== undefined) {
      body.active = Boolean(patch.active);
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    let remoteUser: AppUser | null = null;

    if (!isLocalFallbackAuthToken(this.authToken)) {
      try {
        const res = await this.fetchImpl(
          this.endpoint(`/api/users/${encodeURIComponent(safeId)}`),
          {
            method: 'PATCH',
            headers: this.buildHeaders(true),
            body: JSON.stringify(sanitizeOutboundRecord(body, 120)),
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          user?: AppUser;
          error?: string;
        };
        if (res.ok && data.user) {
          remoteUser = data.user;
        } else if (res.status !== 401 && res.status !== 403 && res.status !== 404) {
          throw new Error(data.error || `อัปเดตสิทธิ์ผู้ใช้งานไม่สำเร็จ (HTTP ${res.status})`);
        }
      } catch (err) {
        if (err instanceof Error && /อัปเดตสิทธิ์ผู้ใช้งานไม่สำเร็จ/.test(err.message)) {
          throw err;
        }
      }
    }

    if (!remoteUser) {
      const localList = this.readLocalFallbackUsers();
      const idx = localList.findIndex((u) => u.id === safeId);
      const baseUser: AppUser =
        idx >= 0
          ? localList[idx]
          : {
              id: safeId,
              name: safeName || existingUser?.name || safeId,
              accessRole: existingUser?.legacyAccessRole || 'Staff',
              department: existingUser?.department,
              active: existingUser?.active ?? true,
              permissions: existingUser?.permissions || ['home', 'staff', 'settings'],
              hasPin: existingUser?.hasPin ?? true,
              createdAt: existingUser?.createdAt || nowIso,
              updatedAt: nowIso,
            };
      remoteUser = {
        ...baseUser,
        name: safeName || baseUser.name,
        accessRole: patch.role ? mapControlRoleToLegacy(patch.role) : baseUser.accessRole,
        department: patch.department ? sanitizeOutboundString(patch.department, 120) : baseUser.department,
        active: patch.active !== undefined ? Boolean(patch.active) : baseUser.active,
        permissions: patch.role ? defaultPermissionsForControlRole(patch.role) : baseUser.permissions,
        updatedAt: nowIso,
      };
      if (idx >= 0) {
        localList[idx] = remoteUser;
      } else {
        localList.push(remoteUser);
      }
      this.writeLocalFallbackUsers(localList);
    }

    const overlays = this.readUserRoleOverlays();
    const prevRole = existingUser?.role || mapLegacyRoleToControl(remoteUser.accessRole);
    const nextRole = patch.role || prevRole;
    overlays[safeId] = {
      name: safeName || overlays[safeId]?.name || remoteUser.name,
      role: nextRole,
      active: patch.active !== undefined ? Boolean(patch.active) : overlays[safeId]?.active ?? remoteUser.active,
      department:
        patch.department !== undefined
          ? sanitizeOutboundString(patch.department, 120) || undefined
          : overlays[safeId]?.department || remoteUser.department,
      tenantId:
        patch.tenantId !== undefined
          ? sanitizeUtf8Strict(patch.tenantId).trim() || undefined
          : overlays[safeId]?.tenantId,
      tenantLabel:
        patch.tenantLabel !== undefined
          ? sanitizeOutboundString(patch.tenantLabel, 120) || undefined
          : overlays[safeId]?.tenantLabel,
      updatedAt: nowIso,
    };
    writeJsonStorage(this.storage, USER_ROLE_OVERLAY_KEY, overlays);
    this.cache.invalidatePrefix('users:');

    const updated = this.mapAppUserToControlUser(remoteUser, overlays);
    const isCritical =
      existingUser?.role === 'SUPER_ADMIN' &&
      (updated.role !== 'SUPER_ADMIN' || !updated.active);
    const safeReason = patch.reason ? sanitizeOutboundString(patch.reason, 240) : undefined;
    const roleChanged = existingUser && existingUser.role !== updated.role;

    await this.appendAuditEvent({
      actor,
      action:
        patch.active === false
          ? 'USER_SUSPEND'
          : patch.active === true && existingUser?.active === false
            ? 'USER_ACTIVATE'
            : 'USER_ROLE_UPDATE',
      targetType: 'USER',
      targetId: updated.id,
      targetUserName: updated.name,
      reason: safeReason,
      tenantId: updated.tenantId,
      tenantLabel: updated.tenantLabel,
      summary: roleChanged
        ? `เปลี่ยนบทบาท "${updated.name}" (${prevRole} -> ${updated.role})${safeReason ? ` · เหตุผล: ${safeReason}` : ''}`
        : `อัปเดตบัญชี "${updated.name}" → บทบาท ${getControlRoleLabel(updated.role)} (${
            updated.active ? 'เปิดใช้งาน' : 'ระงับบัญชี'
          })${safeReason ? ` · เหตุผล: ${safeReason}` : ''}`,
      before: existingUser
        ? `role=${existingUser.role}, active=${existingUser.active}`
        : undefined,
      after: `role=${updated.role}, active=${updated.active}`,
      severity: isCritical ? 'CRITICAL' : 'INFO',
    });

    return updated;
  }

  public async listPinResetRequests(options?: {
    forceRefresh?: boolean;
  }): Promise<PinResetRequestRecord[]> {
    const key = this.getPinResetRequestsStorageKey();
    if (options?.forceRefresh) {
      this.cache.invalidatePrefix('pin_reset_reqs:');
    }
    const stored = readJsonStorage<PinResetRequestRecord[]>(this.storage, key, []);
    return stored.sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
  }

  public async submitPinResetRequest(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetDepartment?: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord> {
    const safeTargetId = sanitizeUtf8Strict(input.targetUserId).trim();
    const safeTargetName = sanitizeOutboundString(input.targetUserName, 100);
    const safeReason = sanitizeOutboundString(input.reason, 240);
    if (!safeTargetId || !safeTargetName) {
      throw new Error('กรุณาระบุพนักงานที่ต้องการส่งคำขอรีเซ็ต PIN');
    }
    if (safeReason.trim().length < 4) {
      throw new Error('กรุณาระบุเหตุผลการขอรีเซ็ต PIN อย่างน้อย 4 ตัวอักษร');
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const record: PinResetRequestRecord = {
      id: createEventId('PINREQ'),
      targetUserId: safeTargetId,
      targetUserName: safeTargetName,
      targetDepartment: input.targetDepartment
        ? sanitizeOutboundString(input.targetDepartment, 120)
        : undefined,
      requestedById: sanitizeOutboundString(actor.id, 64),
      requestedByName: sanitizeOutboundString(actor.name, 100),
      requestedByRole: sanitizeOutboundString(actor.role, 40),
      reason: safeReason,
      status: 'PENDING',
      requestedAt: nowIso,
    };

    const existing = readJsonStorage<PinResetRequestRecord[]>(
      this.storage,
      this.getPinResetRequestsStorageKey(),
      []
    );
    writeJsonStorage(
      this.storage,
      this.getPinResetRequestsStorageKey(),
      [record, ...existing].slice(0, 200)
    );
    this.cache.invalidatePrefix('pin_reset_reqs:');

    await this.appendAuditEvent({
      actor,
      action: 'PIN_RESET_REQUEST',
      targetType: 'USER',
      targetId: safeTargetId,
      targetUserName: safeTargetName,
      reason: safeReason,
      summary: `ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแลระบบสำหรับ "${safeTargetName}" · เหตุผล: ${safeReason}`,
      after: `requestId=${record.id}, status=PENDING`,
      severity: 'WARNING',
    });

    return record;
  }

  public async issueTemporaryResetPin(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetRole?: string;
      reason: string;
      tempPin?: string;
      requestId?: string;
    },
    actor: AuditActor
  ): Promise<{
    temporaryPin: string;
    expiresAt: string;
    ttlMinutes: number;
    syncedToBackend: boolean;
  }> {
    const safeTargetId = sanitizeUtf8Strict(input.targetUserId).trim();
    const safeTargetName = sanitizeOutboundString(input.targetUserName, 100);
    const safeReason = sanitizeOutboundString(input.reason, 240);
    if (!safeTargetId || !safeTargetName) {
      throw new Error('กรุณาระบุบัญชีผู้ใช้งานเป้าหมาย');
    }
    if (safeReason.trim().length < 4) {
      throw new Error('กรุณาระบุเหตุผลการออกรหัส PIN ชั่วคราวอย่างน้อย 4 ตัวอักษร');
    }

    const issued = issueTemporaryResetPinLocal({
      targetUserId: safeTargetId,
      targetUserName: safeTargetName,
      reason: safeReason,
      issuedBy: actor.name || actor.id,
      tempPin: input.tempPin,
      ttlMs: TEMP_PIN_TTL_MS,
      storage: this.storage,
      nowFn: this.nowFn,
    });

    let syncedToBackend = false;
    if (!isLocalFallbackAuthToken(this.authToken)) {
      try {
        const res = await this.fetchImpl(
          this.endpoint(`/api/users/${encodeURIComponent(safeTargetId)}`),
          {
            method: 'PATCH',
            headers: this.buildHeaders(true),
            body: JSON.stringify({ pin: issued.temporaryPin }),
          }
        );
        syncedToBackend = res.ok;
      } catch {
        syncedToBackend = false;
      }
    }

    if (input.requestId) {
      const existingReqs = readJsonStorage<PinResetRequestRecord[]>(
        this.storage,
        this.getPinResetRequestsStorageKey(),
        []
      );
      const updatedReqs = existingReqs.map((r) =>
        r.id === input.requestId
          ? {
              ...r,
              status: 'APPROVED' as PinResetRequestStatus,
              resolvedAt: new Date(this.nowFn()).toISOString(),
              resolvedBy: actor.name || actor.id,
              resolutionNote: safeReason,
            }
          : r
      );
      writeJsonStorage(this.storage, this.getPinResetRequestsStorageKey(), updatedReqs);
      this.cache.invalidatePrefix('pin_reset_reqs:');
    }

    this.cache.invalidatePrefix('users:');

    // CRITICAL SECURITY RULE: NEVER write temporaryPin digits into Audit Log!
    await this.appendAuditEvent({
      actor,
      action: input.requestId ? 'PIN_RESET_REQUEST_APPROVE' : 'TEMP_PIN_ISSUE',
      targetType: 'USER',
      targetId: safeTargetId,
      targetUserName: safeTargetName,
      reason: safeReason,
      summary: input.requestId
        ? `อนุมัติคำขอรีเซ็ตและออก PIN ชั่วคราว (อายุ 15 นาที) ให้ "${safeTargetName}" · เหตุผล: ${safeReason}`
        : `ออกรหัส PIN ชั่วคราว (อายุ 15 นาที) ให้ "${safeTargetName}" · เหตุผล: ${safeReason}`,
      before: input.targetRole ? `role=${input.targetRole}` : undefined,
      after: `pinStatus=TEMPORARY, ttlMinutes=${issued.ttlMinutes}, expiresAt=${issued.expiresAt}, synced=${syncedToBackend}`,
      severity: 'CRITICAL',
    });

    return {
      ...issued,
      syncedToBackend,
    };
  }

  public async rejectPinResetRequest(
    input: {
      requestId: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord> {
    const safeReason = sanitizeOutboundString(input.reason, 240);
    if (safeReason.trim().length < 4) {
      throw new Error('กรุณาระบุเหตุผลการปฏิเสธคำขออย่างน้อย 4 ตัวอักษร');
    }
    const existingReqs = readJsonStorage<PinResetRequestRecord[]>(
      this.storage,
      this.getPinResetRequestsStorageKey(),
      []
    );
    const target = existingReqs.find((r) => r.id === input.requestId);
    if (!target) {
      throw new Error('ไม่พบคำขอรีเซ็ต PIN ที่เลือก');
    }
    const resolved: PinResetRequestRecord = {
      ...target,
      status: 'REJECTED',
      resolvedAt: new Date(this.nowFn()).toISOString(),
      resolvedBy: actor.name || actor.id,
      resolutionNote: safeReason,
    };
    writeJsonStorage(
      this.storage,
      this.getPinResetRequestsStorageKey(),
      existingReqs.map((r) => (r.id === input.requestId ? resolved : r))
    );
    this.cache.invalidatePrefix('pin_reset_reqs:');

    await this.appendAuditEvent({
      actor,
      action: 'PIN_RESET_REQUEST_REJECT',
      targetType: 'USER',
      targetId: resolved.targetUserId,
      targetUserName: resolved.targetUserName,
      reason: safeReason,
      summary: `ปฏิเสธคำขอรีเซ็ต PIN ของ "${resolved.targetUserName}" · เหตุผล: ${safeReason}`,
      before: 'status=PENDING',
      after: 'status=REJECTED',
      severity: 'WARNING',
    });

    return resolved;
  }

  public async recordPersonalPinChangeAudit(
    input: {
      targetUserId: string;
      targetUserName: string;
      syncMode: PinSyncMode;
      clearedTemporaryPin?: boolean;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlAuditEvent> {
    const safeReason = input.reason
      ? sanitizeOutboundString(input.reason, 240)
      : input.clearedTemporaryPin
        ? 'เปลี่ยนจากรหัส PIN ชั่วคราวเป็นรหัส PIN ถาวรด้วยตนเอง'
        : 'เปลี่ยนรหัส PIN ส่วนตัวด้วยตนเอง (Self-Service)';
    return this.appendAuditEvent({
      actor,
      action: input.clearedTemporaryPin ? 'PIN_TEMP_REPLACED_SELF' : 'PIN_CHANGE_SELF',
      targetType: 'USER',
      targetId: sanitizeUtf8Strict(input.targetUserId).trim(),
      targetUserName: sanitizeOutboundString(input.targetUserName, 100),
      reason: safeReason,
      summary: input.clearedTemporaryPin
        ? `"${sanitizeOutboundString(input.targetUserName, 100)}" ตั้งรหัส PIN ถาวรใหม่แทน PIN ชั่วคราว (${input.syncMode})`
        : `"${sanitizeOutboundString(input.targetUserName, 100)}" เปลี่ยนรหัส PIN ส่วนตัว (${input.syncMode})`,
      before: input.clearedTemporaryPin ? 'pinStatus=TEMPORARY' : 'pinStatus=SET',
      after: `pinStatus=SET, syncMode=${input.syncMode}`,
      severity: 'INFO',
    });
  }

  // --------------------------------------------------------------------------
  // 4. SystemHealth & Connectors
  // --------------------------------------------------------------------------

  public async getSystemHealth(
    tenants: OwnerTenantRecord[] = [],
    options?: { forceRefresh?: boolean }
  ): Promise<SystemHealthSnapshot> {
    const cacheKey = `health:${this.envMode}`;
    const result = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const checkedAt = new Date(this.nowFn()).toISOString();
        const started = this.nowFn();
        let staffStatus: ServiceHealthStatus = 'UNKNOWN';
        let staffDetail = 'กำลังตรวจสอบ';
        let apiLatencyMs: number | null = null;
        const recentErrors: SystemErrorEvent[] = [];

        try {
          const res = await this.fetchImpl(this.endpoint('/api/health'), {
            headers: this.buildHeaders(false),
          });
          apiLatencyMs = Math.max(1, this.nowFn() - started);
          const payload = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            suspended?: boolean;
          };
          if (res.ok && payload.ok !== false) {
            staffStatus = payload.suspended ? 'DEGRADED' : 'HEALTHY';
            staffDetail = payload.suspended
              ? 'โหมดระงับชั่วคราว (Suspended Mode)'
              : `API พร้อมใช้งาน (${(Number(apiLatencyMs) || 0).toLocaleString('th-TH')} ms)`;
          } else {
            staffStatus = 'DEGRADED';
            staffDetail = `HTTP ${res.status}`;
            recentErrors.push({
              id: createEventId('ERR'),
              timestamp: checkedAt,
              source: 'Staff Core API',
              message: `Health check ตอบกลับสถานะ HTTP ${res.status}`,
              severity: 'ERROR',
            });
          }
        } catch (err) {
          apiLatencyMs = Math.max(1, this.nowFn() - started);
          staffStatus = 'DOWN';
          const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ /api/health ได้';
          staffDetail = msg;
          recentErrors.push({
            id: createEventId('ERR'),
            timestamp: checkedAt,
            source: 'Staff Core API',
            message: msg,
            severity: 'CRITICAL',
          });
        }

        const storedApps = this.readAllStoredTenantApps();
        const countEnabled = (key: SubAppKey) => {
          if (tenants.length === 0) return 0;
          return tenants.filter((t) => {
            const flags = storedApps[t.id]?.flags || defaultTenantAppFlags();
            return Boolean(flags[key]) && t.lastBilling?.systemStatus !== 'SUSPENDED';
          }).length;
        };

        for (const tenant of tenants) {
          if (tenant.lastError) {
            recentErrors.push({
              id: `TENANT-ERR-${tenant.id}`,
              timestamp: tenant.lastSyncedAt || checkedAt,
              source: 'Google Sheets Sync',
              tenantId: tenant.id,
              tenantLabel: tenant.label,
              message: sanitizeUtf8Strict(tenant.lastError),
              severity: 'ERROR',
            });
          }
          if (tenant.lastBilling?.systemStatus === 'SUSPENDED') {
            recentErrors.push({
              id: `TENANT-SUSP-${tenant.id}`,
              timestamp: tenant.lastSyncedAt || checkedAt,
              source: 'Tenant Guard',
              tenantId: tenant.id,
              tenantLabel: tenant.label,
              message: `บริษัท "${tenant.label}" อยู่ในสถานะระงับการใช้งาน (SUSPENDED)`,
              severity: 'WARNING',
            });
          }
        }

        const webActiveCount = countEnabled('web');
        const diagActiveCount = countEnabled('diag');
        const obd2ActiveCount = countEnabled('obd2');

        const services: ServiceHealthItem[] = [
          {
            key: 'web',
            name: 'Web Portal',
            status: staffStatus === 'DOWN' ? 'DEGRADED' : 'HEALTHY',
            latencyMs: apiLatencyMs,
            endpoint: readViteEnv('VITE_PUBLIC_WEB_URL') || 'https://web-staging-del.pages.dev',
            detail:
              tenants.length > 0
                ? `เปิดใช้งาน ${webActiveCount}/${tenants.length} บริษัท`
                : 'พร้อมเชื่อมต่อพอร์ทัลลูกค้า',
            checkedAt,
          },
          {
            key: 'staff',
            name: 'Staff Operations',
            status: staffStatus,
            latencyMs: apiLatencyMs,
            endpoint: '/api/health',
            detail: staffDetail,
            checkedAt,
          },
          {
            key: 'diag',
            name: 'Field Diag (EngHelper)',
            status: staffStatus === 'DOWN' ? 'UNKNOWN' : 'HEALTHY',
            latencyMs: apiLatencyMs !== null ? Math.max(1, apiLatencyMs + 12) : null,
            endpoint:
              readViteEnv('VITE_ADDON_ENGHELPER_URL') ||
              'https://enghelper.galaxyservice.app/diagnose',
            detail:
              tenants.length > 0
                ? `เปิดใช้งาน ${diagActiveCount}/${tenants.length} บริษัท`
                : 'Bridge พร้อมส่ง Deep Link',
            checkedAt,
          },
          {
            key: 'obd2',
            name: 'OBD2 Scanner',
            status: staffStatus === 'DOWN' ? 'UNKNOWN' : 'HEALTHY',
            latencyMs: apiLatencyMs !== null ? Math.max(1, apiLatencyMs + 18) : null,
            endpoint:
              readViteEnv('VITE_ADDON_OBD2_URL') || 'https://obd2.galaxyservice.app/scan',
            detail:
              tenants.length > 0
                ? `เปิดใช้งาน ${obd2ActiveCount}/${tenants.length} บริษัท`
                : 'Enterprise Module Ready',
            checkedAt,
          },
        ];

        const overallStatus: ServiceHealthStatus = services.some((s) => s.status === 'DOWN')
          ? 'DOWN'
          : services.some((s) => s.status === 'DEGRADED') || recentErrors.some((e) => e.severity === 'ERROR')
            ? 'DEGRADED'
            : 'HEALTHY';

        return {
          checkedAt,
          envMode: this.envMode,
          connectorKind: this.kind,
          overallStatus,
          apiLatencyMs,
          services,
          recentErrors: recentErrors.slice(0, 20),
        };
      },
      Boolean(options?.forceRefresh)
    );

    return result.value;
  }

  public async pingConnector(): Promise<ConnectorPingResult> {
    const started = this.nowFn();
    const checkedAt = new Date(started).toISOString();
    let gasEndpoint = '/api/health';

    // Try direct GAS health check first if configured for current envMode
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl && gasCfg.gasApiKey) {
          gasEndpoint = gasCfg.gasUrl;
          const client = createGasModeClient(this.envMode, gasCfg);
          await client.getHealth();
          const latencyMs = Math.max(1, this.nowFn() - started);
          return {
            ok: true,
            connectorKind: this.kind,
            envMode: this.envMode,
            latencyMs,
            checkedAt: new Date(this.nowFn()).toISOString(),
            endpoint: gasEndpoint,
            message: `เชื่อมต่อ Google Apps Script (${this.envMode}) สำเร็จ`,
            details: {
              tenantId: gasCfg.tenantId || 'default',
              cacheTtlSeconds: Math.round(this.cacheTtlMs / 1000),
            },
          };
        }
      }
    } catch (gasErr) {
      const latencyMs = Math.max(1, this.nowFn() - started);
      return {
        ok: false,
        connectorKind: this.kind,
        envMode: this.envMode,
        latencyMs,
        checkedAt: new Date(this.nowFn()).toISOString(),
        endpoint: gasEndpoint,
        message:
          gasErr instanceof Error
            ? `GAS Ping ล้มเหลว: ${gasErr.message}`
            : 'GAS Ping ล้มเหลว',
      };
    }

    // Fallback to backend /api/health + /api/owner/tenants latency probe
    try {
      const res = await this.fetchImpl(this.endpoint('/api/health'), {
        headers: this.buildHeaders(false),
      });
      const latencyMs = Math.max(1, this.nowFn() - started);
      if (!res.ok) {
        return {
          ok: false,
          connectorKind: this.kind,
          envMode: this.envMode,
          latencyMs,
          checkedAt: new Date(this.nowFn()).toISOString(),
          endpoint: '/api/health',
          message: `Backend ตอบกลับ HTTP ${res.status}`,
        };
      }
      return {
        ok: true,
        connectorKind: this.kind,
        envMode: this.envMode,
        latencyMs,
        checkedAt: new Date(this.nowFn()).toISOString(),
        endpoint: '/api/health -> Sheets Proxy',
        message: `เชื่อมต่อ Sheets Control Plane (${this.envMode}) สำเร็จ`,
        details: {
          mode: this.envMode,
          cacheTtlSeconds: Math.round(this.cacheTtlMs / 1000),
        },
      };
    } catch (err) {
      const latencyMs = Math.max(1, this.nowFn() - started);
      return {
        ok: false,
        connectorKind: this.kind,
        envMode: this.envMode,
        latencyMs,
        checkedAt: new Date(this.nowFn()).toISOString(),
        endpoint: '/api/health',
        message: err instanceof Error ? err.message : 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้',
      };
    }
  }

  public async buildExportSnapshot(
    tenants: OwnerTenantRecord[]
  ): Promise<ControlCenterExportPayload> {
    const [tenantApps, usersRes, health, auditRes] = await Promise.all([
      this.listAllTenantApps(tenants),
      this.listUsers().catch(() => ({ users: [] as ControlCenterUser[], fromCache: false })),
      this.getSystemHealth(tenants),
      this.listAuditLogs({ limit: 500 }),
    ]);

    return {
      exportedAt: new Date(this.nowFn()).toISOString(),
      envMode: this.envMode,
      connector: this.getConnectorDescriptor(),
      tenants,
      tenantApps,
      users: usersRes.users.map(({ hasPin: _omit, ...rest }) => rest),
      systemHealth: health,
      auditLogs: auditRes.logs,
    };
  }

  // --------------------------------------------------------------------------
  // 5. AuditLogs (Append-Only)
  // --------------------------------------------------------------------------

  private readLocalAuditLedger(): ControlAuditEvent[] {
    return readJsonStorage<ControlAuditEvent[]>(
      this.storage,
      this.getAuditLedgerStorageKey(),
      []
    );
  }

  public async listAuditLogs(options?: {
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ logs: ControlAuditEvent[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const cacheKey = `audit:${this.envMode}:${limit}`;

    const result = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const localEvents = this.readLocalAuditLedger();
        let serverEvents: ControlAuditEvent[] = [];

        try {
          const res = await this.fetchImpl(this.endpoint('/api/audit-logs'), {
            headers: this.buildHeaders(false),
          });
          if (res.ok) {
            const data = (await res.json().catch(() => ({}))) as {
              auditLogs?: AuditLogEntry[];
            };
            const raw = Array.isArray(data.auditLogs) ? data.auditLogs : [];
            serverEvents = raw.map((entry) => ({
              id: entry.id,
              timestamp: entry.timestamp,
              actorId: entry.actorId,
              actorName: sanitizeUtf8Strict(entry.actorName),
              actorRole: sanitizeUtf8Strict(entry.actorRole),
              action: sanitizeUtf8Strict(entry.action),
              targetType:
                entry.entityType === 'EMPLOYEE'
                  ? 'USER'
                  : entry.entityType === 'SETTINGS' || entry.entityType === 'BRANDING'
                    ? 'SYSTEM'
                    : 'TENANT',
              targetId: sanitizeUtf8Strict(entry.entityId),
              summary: sanitizeUtf8Strict(entry.summary),
              before: entry.before ? sanitizeUtf8Strict(entry.before) : undefined,
              after: entry.after ? sanitizeUtf8Strict(entry.after) : undefined,
              envMode: this.envMode,
              severity:
                /DELETE|SUSPEND|RESET|CRITICAL/i.test(entry.action) ? 'WARNING' : 'INFO',
              source: 'SERVER_AUDIT' as const,
            }));
          }
        } catch {
          // Graceful fallback to local append-only ledger
        }

        const deduped = new Map<string, ControlAuditEvent>();
        for (const ev of [...localEvents, ...serverEvents]) {
          if (!deduped.has(ev.id)) {
            deduped.set(ev.id, ev);
          }
        }

        return Array.from(deduped.values())
          .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
          .slice(0, limit);
      },
      Boolean(options?.forceRefresh)
    );

    return { logs: result.value, fromCache: result.fromCache };
  }

  public async appendAuditEvent(input: ControlAuditInput): Promise<ControlAuditEvent> {
    const safeSummary = redactPinFromAuditText(sanitizeOutboundString(input.summary, 400));
    const safeBefore = input.before
      ? redactPinFromAuditText(sanitizeOutboundString(input.before, 240))
      : undefined;
    const safeAfter = input.after
      ? redactPinFromAuditText(sanitizeOutboundString(input.after, 240))
      : undefined;
    const safeReason = input.reason
      ? redactPinFromAuditText(sanitizeOutboundString(input.reason, 240))
      : undefined;

    const event: ControlAuditEvent = {
      id: createEventId('AUD'),
      timestamp: new Date(this.nowFn()).toISOString(),
      actorId: sanitizeOutboundString(input.actor.id || 'ADMIN', 64),
      actorName: sanitizeOutboundString(input.actor.name || 'System Owner', 100),
      actorRole: sanitizeOutboundString(input.actor.role || 'SUPER_ADMIN', 40),
      action: sanitizeOutboundString(input.action, 80),
      targetType: input.targetType,
      targetId: sanitizeOutboundString(input.targetId, 120),
      ...(input.targetUserName
        ? { targetUserName: sanitizeOutboundString(input.targetUserName, 100) }
        : {}),
      ...(safeReason ? { reason: safeReason } : {}),
      ...(input.tenantId
        ? { tenantId: sanitizeOutboundString(input.tenantId, 80) }
        : {}),
      ...(input.tenantLabel
        ? { tenantLabel: sanitizeOutboundString(input.tenantLabel, 120) }
        : {}),
      envMode: this.envMode,
      summary: safeSummary,
      ...(safeBefore ? { before: safeBefore } : {}),
      ...(safeAfter ? { after: safeAfter } : {}),
      severity: input.severity || 'INFO',
      source: 'CONTROL_CENTER',
    };

    // Append-only write to local ledger (capped at 1,000 newest events)
    const existing = this.readLocalAuditLedger();
    const nextLedger = [event, ...existing].slice(0, 1000);
    writeJsonStorage(this.storage, this.getAuditLedgerStorageKey(), nextLedger);
    this.cache.invalidatePrefix('audit:');

    // Best-effort forward to GAS 08_audit_log if configured for this envMode (zero new tabs)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl && gasCfg.gasApiKey) {
          const client = createGasModeClient(this.envMode, gasCfg);
          await client.appendLog(
            '08_audit_log',
            event.id,
            sanitizeOutboundRecord({
              id: event.id,
              timestamp: event.timestamp,
              actor_id: event.actorId,
              actor_name: event.actorName,
              actor_role: event.actorRole,
              action: event.action,
              target_type: event.targetType,
              target_id: event.targetId,
              target_user: event.targetUserName || '',
              reason: event.reason || '',
              tenant_id: event.tenantId || '',
              tenant_label: event.tenantLabel || '',
              env_mode: event.envMode,
              severity: event.severity,
              summary: event.summary,
              before: event.before || '',
              after: event.after || '',
            })
          );
        }
      }
    } catch {
      // Never block primary mutation if secondary GAS audit stream is unreachable
    }

    return event;
  }

  // --------------------------------------------------------------------------
  // 6. Operational Field Safety & Work Order Workflow (Tab 12)
  // --------------------------------------------------------------------------

  private getLotoPolicyStorageKey(): string {
    return `${LOTO_POLICY_STORAGE_PREFIX}${this.envMode}`;
  }

  private getWorkflowOverlayStorageKey(): string {
    return `${WO_WORKFLOW_STORAGE_PREFIX}${this.envMode}`;
  }

  private getSafetyLogStorageKey(): string {
    return `${SAFETY_LOG_STORAGE_PREFIX}${this.envMode}`;
  }

  private resolveCurrentTenantId(): string {
    try {
      const fromTechflow = this.storage.getItem('techflow_tenant_id')?.trim();
      if (fromTechflow) return sanitizeUtf8Strict(fromTechflow);
      const fromStaff = this.storage.getItem('staff_tenant_id')?.trim();
      if (fromStaff) return sanitizeUtf8Strict(fromStaff);
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.tenantId) return sanitizeUtf8Strict(gasCfg.tenantId);
      }
    } catch {
      // Fallback safely
    }
    return this.envMode === 'DEV' ? 'org-main-dev' : 'default';
  }

  public async getMandatoryLotoPolicy(options?: {
    forceRefresh?: boolean;
  }): Promise<MandatoryLotoPolicy> {
    const cacheKey = `loto_policy:${this.envMode}`;
    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const fallback: MandatoryLotoPolicy = {
          equipmentTypes: [...DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES],
          updatedAt: new Date(this.nowFn()).toISOString(),
          updatedBy: 'System Default (Chief Engineer Policy)',
          updatedByRole: 'CHIEF_ENG',
        };
        const stored = readJsonStorage<Partial<MandatoryLotoPolicy> | null>(
          this.storage,
          this.getLotoPolicyStorageKey(),
          null
        );
        if (!stored || !Array.isArray(stored.equipmentTypes)) {
          return fallback;
        }
        const cleanedTypes = stored.equipmentTypes
          .map((item) => sanitizeUtf8Strict(String(item || '')).trim())
          .filter(Boolean);
        return {
          equipmentTypes:
            cleanedTypes.length > 0
              ? cleanedTypes
              : [...DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES],
          updatedAt: stored.updatedAt || fallback.updatedAt,
          updatedBy: stored.updatedBy || fallback.updatedBy,
          updatedByRole: stored.updatedByRole || fallback.updatedByRole,
        };
      },
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async saveMandatoryLotoPolicy(
    equipmentTypes: string[],
    actor: AuditActor
  ): Promise<MandatoryLotoPolicy> {
    const normalizedRole = sanitizeUtf8Strict(actor.role || '').toUpperCase();
    const canManage =
      normalizedRole === 'CHIEF_ENG' ||
      normalizedRole === 'MANAGER' ||
      normalizedRole === 'PRESIDENT' ||
      normalizedRole === 'SUPER_ADMIN' ||
      normalizedRole === 'ADMIN' ||
      normalizedRole === 'DEPT HEAD';
    if (!canManage) {
      throw new Error(
        'RBAC_DENIED: เฉพาะหัวหน้าช่าง (CHIEF_ENG) หรือผู้จัดการ (MANAGER) เท่านั้นที่แก้ไข Mandatory LOTO Policy ได้'
      );
    }

    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const raw of equipmentTypes) {
      const cleaned = sanitizeOutboundString(String(raw || ''), 64);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(cleaned);
    }
    if (deduped.length === 0) {
      throw new Error('กรุณาระบุประเภทเครื่องจักรบังคับ LOTO อย่างน้อย 1 รายการ');
    }

    const previous = await this.getMandatoryLotoPolicy();
    const nowIso = new Date(this.nowFn()).toISOString();
    const nextPolicy: MandatoryLotoPolicy = {
      equipmentTypes: deduped,
      updatedAt: nowIso,
      updatedBy: sanitizeOutboundString(actor.name || actor.id || 'Chief Engineer', 100),
      updatedByRole: sanitizeOutboundString(actor.role || 'CHIEF_ENG', 40),
    };

    writeJsonStorage(this.storage, this.getLotoPolicyStorageKey(), nextPolicy);
    this.cache.invalidatePrefix('loto_policy:');

    await this.appendSafetyMeasurementLog(
      {
        jobId: 'POLICY-LOTO',
        assetId: 'ALL_MANDATORY_ASSETS',
        recordType: 'LOTO_POLICY',
        payload: {
          before: previous.equipmentTypes,
          after: nextPolicy.equipmentTypes,
          updatedByRole: nextPolicy.updatedByRole,
        },
        status: 'ACTIVE',
        idempotencyKey: `loto-policy:${this.envMode}:${nowIso}`,
      },
      actor
    );

    await this.appendAuditEvent({
      actor,
      action: 'UPDATE_MANDATORY_LOTO_POLICY',
      targetType: 'LOTO_SAFETY',
      targetId: 'MANDATORY_LOTO_POLICY',
      summary: `อัปเดตนโยบายบังคับ LOTO (${deduped.length} ประเภทเครื่องจักร)`,
      before: previous.equipmentTypes.join(', '),
      after: nextPolicy.equipmentTypes.join(', '),
      severity: 'WARNING',
    });

    return nextPolicy;
  }

  public async listWorkOrderWorkflows(options?: {
    forceRefresh?: boolean;
  }): Promise<Record<string, WorkOrderWorkflowOverlay>> {
    const cacheKey = `wo_workflows:${this.envMode}`;
    const res = await this.cache.getOrFetch(
      cacheKey,
      async () =>
        readJsonStorage<Record<string, WorkOrderWorkflowOverlay>>(
          this.storage,
          this.getWorkflowOverlayStorageKey(),
          {}
        ),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async saveWorkOrderWorkflow(
    overlay: Omit<WorkOrderWorkflowOverlay, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<WorkOrderWorkflowOverlay> {
    const safeJobId = sanitizeUtf8Strict(overlay.jobId).trim();
    if (!safeJobId) {
      throw new Error('ต้องระบุรหัสใบงาน (jobId) ก่อนบันทึกสถานะงาน');
    }

    const currentMap = await this.listWorkOrderWorkflows({ forceRefresh: true });
    const prev = currentMap[safeJobId];
    const nowIso = new Date(this.nowFn()).toISOString();
    const nextVersion = (Number(prev?.syncVersion) || 0) + 1;
    const actorLabel = sanitizeOutboundString(actor.name || actor.id || 'Technician', 100);

    const nextOverlay: WorkOrderWorkflowOverlay = {
      jobId: safeJobId,
      workflowStage: overlay.workflowStage,
      subStatus: overlay.subStatus || '',
      building: overlay.building ? sanitizeOutboundString(overlay.building, 120) : '',
      floor: overlay.floor ? sanitizeOutboundString(overlay.floor, 60) : '',
      locationDetail: overlay.locationDetail
        ? sanitizeOutboundString(overlay.locationDetail, 200)
        : '',
      rootCause: overlay.rootCause ? sanitizeOutboundString(overlay.rootCause, 500) : '',
      resolutionSummary: overlay.resolutionSummary
        ? sanitizeOutboundString(overlay.resolutionSummary, 500)
        : '',
      startedAt: overlay.startedAt || prev?.startedAt || '',
      closedAt: overlay.closedAt || prev?.closedAt || '',
      lotoRecord: overlay.lotoRecord ?? prev?.lotoRecord,
      syncVersion: nextVersion,
      updatedAt: nowIso,
      updatedBy: actorLabel,
    };

    const nextMap: Record<string, WorkOrderWorkflowOverlay> = {
      ...currentMap,
      [safeJobId]: nextOverlay,
    };
    writeJsonStorage(this.storage, this.getWorkflowOverlayStorageKey(), nextMap);
    this.cache.invalidatePrefix('wo_workflows:');

    await this.appendSafetyMeasurementLog(
      {
        jobId: safeJobId,
        assetId: nextOverlay.lotoRecord?.assetId || '',
        recordType: 'WORK_ORDER_STAGE',
        payload: {
          workflowStage: nextOverlay.workflowStage,
          subStatus: nextOverlay.subStatus || '',
          building: nextOverlay.building || '',
          floor: nextOverlay.floor || '',
          locationDetail: nextOverlay.locationDetail || '',
          rootCause: nextOverlay.rootCause || '',
          resolutionSummary: nextOverlay.resolutionSummary || '',
          lotoStatus: nextOverlay.lotoRecord?.status || 'NONE',
          syncVersion: nextVersion,
        },
        status: nextOverlay.workflowStage,
        idempotencyKey:
          idempotencyKey || `wo-stage:${safeJobId}:v${nextVersion}:${nextOverlay.workflowStage}`,
        syncVersion: nextVersion,
      },
      actor
    );

    if (!prev || prev.workflowStage !== nextOverlay.workflowStage) {
      await this.appendAuditEvent({
        actor,
        action: 'WORK_ORDER_STAGE_CHANGED',
        targetType: 'WORK_ORDER',
        targetId: safeJobId,
        summary: `เปลี่ยนสถานะใบงาน ${safeJobId}: ${prev?.workflowStage || 'OPEN'} → ${nextOverlay.workflowStage}${nextOverlay.subStatus ? ` (${nextOverlay.subStatus})` : ''}`,
        before: prev?.workflowStage || 'OPEN',
        after: nextOverlay.workflowStage,
        severity: nextOverlay.workflowStage === 'CLOSED' ? 'INFO' : 'INFO',
      });
    }

    return nextOverlay;
  }

  public async listSafetyMeasurementLogs(options?: {
    jobId?: string;
    assetId?: string;
    recordType?: SafetyMeasurementRecordType;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: SafetyMeasurementLogRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const cacheKey = `safety_logs:${this.envMode}:${options?.jobId || '*'}:${options?.assetId || '*'}:${options?.recordType || '*'}:${limit}`;

    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const all = readJsonStorage<SafetyMeasurementLogRecord[]>(
          this.storage,
          this.getSafetyLogStorageKey(),
          []
        );
        return all
          .filter((item) => {
            if (options?.jobId && item.job_id !== options.jobId) return false;
            if (options?.assetId && item.asset_id !== options.assetId) return false;
            if (options?.recordType && item.record_type !== options.recordType) return false;
            return true;
          })
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .slice(0, limit);
      },
      Boolean(options?.forceRefresh)
    );

    return { records: res.value, fromCache: res.fromCache };
  }

  public async appendSafetyMeasurementLog(
    input: AppendSafetyMeasurementInput,
    actor: AuditActor
  ): Promise<SafetyMeasurementLogRecord> {
    const nowIso = new Date(this.nowFn()).toISOString();
    const safeJobId = sanitizeOutboundString(input.jobId || '', 80);
    const safeAssetId = sanitizeOutboundString(input.assetId || '', 80);
    const actorName = sanitizeOutboundString(actor.name || actor.id || 'Technician', 100);
    const tenantId = this.resolveCurrentTenantId();
    const idempotencyKey = sanitizeUtf8Strict(
      input.idempotencyKey || `${tenantId}:${input.recordType}:${safeJobId}:${nowIso}`
    ).trim();

    const existing = readJsonStorage<SafetyMeasurementLogRecord[]>(
      this.storage,
      this.getSafetyLogStorageKey(),
      []
    );

    // Idempotency deduplication (prevents duplicate append on retry/offline replay)
    const duplicate = existing.find((item) => item.idempotency_key === idempotencyKey);
    if (duplicate) {
      return duplicate;
    }

    const sanitizedPayload = sanitizeOutboundRecord(input.payload, 2000);
    // Keep safe image URLs / compressed raster data URLs intact (strictly filtered)
    if (typeof input.payload.evidencePhotoDataUrl === 'string') {
      const safe = sanitizeSafeEvidenceImageUrl(input.payload.evidencePhotoDataUrl);
      if (safe) {
        sanitizedPayload.evidencePhotoDataUrl = safe;
      } else {
        delete sanitizedPayload.evidencePhotoDataUrl;
      }
    }
    if (typeof input.payload.photoDataUrl === 'string') {
      const safe = sanitizeSafeEvidenceImageUrl(input.payload.photoDataUrl);
      if (safe) {
        sanitizedPayload.photoDataUrl = safe;
      } else {
        delete sanitizedPayload.photoDataUrl;
      }
    }
    if (typeof input.payload.evidencePhotoUrl === 'string') {
      const safe = sanitizeSafeEvidenceImageUrl(input.payload.evidencePhotoUrl);
      if (safe) {
        sanitizedPayload.evidencePhotoUrl = safe;
      } else {
        delete sanitizedPayload.evidencePhotoUrl;
      }
    }

    const record: SafetyMeasurementLogRecord = {
      id: createEventId('SML'),
      tenant_id: tenantId,
      job_id: safeJobId,
      asset_id: safeAssetId,
      record_type: input.recordType,
      payload_json: JSON.stringify(sanitizedPayload),
      status: sanitizeOutboundString(input.status || 'RECORDED', 60),
      created_at: nowIso,
      created_by: actorName,
      updated_at: nowIso,
      updated_by: actorName,
      idempotency_key: idempotencyKey,
      sync_version: Number.isFinite(input.syncVersion) ? Number(input.syncVersion) : 1,
      synced_to_remote: false,
    };

    // Best-effort append to Google Sheets tab 12_safety_measurements_log via gasModeClient (enforces DEV/PROD tenant lock)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl && gasCfg.gasApiKey) {
          const client = createGasModeClient(this.envMode, gasCfg);
          await client.appendLog(
            '12_safety_measurements_log',
            record.idempotency_key,
            sanitizeOutboundRecord(
              {
                id: record.id,
                tenant_id: record.tenant_id,
                job_id: record.job_id,
                asset_id: record.asset_id,
                record_type: record.record_type,
                payload_json: record.payload_json,
                status: record.status,
                created_at: record.created_at,
                created_by: record.created_by,
                updated_at: record.updated_at,
                updated_by: record.updated_by,
              },
              4000
            )
          );
          record.synced_to_remote = true;
        }
      }
    } catch {
      // Remain queued locally with synced_to_remote = false; never block field work
      record.synced_to_remote = false;
    }

    const nextLedger = [record, ...existing].slice(0, 1500);
    writeJsonStorage(this.storage, this.getSafetyLogStorageKey(), nextLedger);
    this.cache.invalidatePrefix('safety_logs:');

    if (
      input.recordType === 'LOTO_START' ||
      input.recordType === 'LOTO_EXEMPT' ||
      input.recordType === 'LOTO_DEISOLATION'
    ) {
      await this.appendAuditEvent({
        actor,
        action: input.recordType,
        targetType: 'LOTO_SAFETY',
        targetId: safeJobId || safeAssetId || record.id,
        summary:
          input.recordType === 'LOTO_START'
            ? `ผ่านด่าน Smart LOTO (ตัดแยกพลังงาน + Live-Dead-Live) ใบงาน ${safeJobId}`
            : input.recordType === 'LOTO_EXEMPT'
              ? `บันทึกประเมิน "ไม่ต้องทำ LOTO" ใบงาน ${safeJobId} โดย ${actorName}`
              : `ยืนยันถอด LOTO และจ่ายไฟกลับ ใบงาน ${safeJobId} โดย ${actorName}`,
        after: record.status,
        severity: input.recordType === 'LOTO_EXEMPT' ? 'WARNING' : 'INFO',
      });
    }

    return record;
  }

  // --------------------------------------------------------------------------
  // 7. Phase 2: Smart Engineering Measurements (Tab 12) & Asset Registry (Tab 11)
  // --------------------------------------------------------------------------

  private getAssetRegistryStorageKey(): string {
    return `${ASSET_REGISTRY_STORAGE_PREFIX}${this.envMode}`;
  }

  public async listEngineeringMeasurements(options?: {
    assetId?: string;
    jobId?: string;
    group?: MeasurementGroupId;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ entries: EngineeringMeasurementEntry[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const cacheKey = `measurements:${this.envMode}:${options?.assetId || '*'}:${options?.jobId || '*'}:${options?.group || '*'}:${limit}`;

    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const logsRes = await this.listSafetyMeasurementLogs({
          assetId: options?.assetId,
          jobId: options?.jobId,
          recordType: 'MEASUREMENT',
          forceRefresh: true,
          limit: 500,
        });
        const parsed: EngineeringMeasurementEntry[] = [];
        for (const rec of logsRes.records) {
          try {
            const payload = safeJsonParse<Partial<EngineeringMeasurementEntry>>(rec.payload_json, {});
            if (!payload || !payload.parameterKey || !payload.group) continue;
            if (options?.group && payload.group !== options.group) continue;
            parsed.push({
              id: rec.id,
              jobId: rec.job_id || payload.jobId || '',
              assetId: rec.asset_id || payload.assetId || '',
              assetName: payload.assetName,
              group: payload.group,
              phase: payload.phase === 'AFTER_REPAIR' ? 'AFTER_REPAIR' : 'BEFORE_REPAIR',
              templateId: payload.templateId,
              parameterKey: payload.parameterKey,
              parameterLabel: payload.parameterLabel || payload.parameterKey,
              measuredValue:
                payload.measuredValue === null || payload.measuredValue === undefined
                  ? null
                  : Number(payload.measuredValue),
              unit: payload.unit || 'V',
              threshold: payload.threshold || { normalMin: 0, normalMax: 100 },
              status: (payload.status || rec.status || 'INSUFFICIENT_DATA') as EngineeringMeasurementEntry['status'],
              instrumentNameCode: payload.instrumentNameCode || '',
              testPoint: payload.testPoint || '',
              preliminaryRootCause: payload.preliminaryRootCause,
              photoDataUrl: payload.photoDataUrl,
              recordedBy: rec.created_by || payload.recordedBy || 'Technician',
              recordedAt: rec.created_at || payload.recordedAt || new Date(this.nowFn()).toISOString(),
            });
          } catch {
            // Skip corrupted JSON safely
          }
        }
        return parsed
          .sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))
          .slice(0, limit);
      },
      Boolean(options?.forceRefresh)
    );

    return { entries: res.value, fromCache: res.fromCache };
  }

  public async recordEngineeringMeasurement(
    input: Omit<EngineeringMeasurementEntry, 'id' | 'status' | 'recordedAt' | 'recordedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<EngineeringMeasurementEntry> {
    const validation = validateEngineeringMeasurementSubmission({
      assetId: input.assetId,
      parameterLabel: input.parameterLabel,
      measuredValue: input.measuredValue,
      threshold: input.threshold,
      instrumentNameCode: input.instrumentNameCode,
      preliminaryRootCause: input.preliminaryRootCause,
    });
    if (!validation.ok) {
      throw new Error(validation.error || 'ค่าตรวจวัดไม่ถูกต้องตามเกณฑ์วิศวกรรม');
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const actorName = sanitizeOutboundString(actor.name || actor.id || 'Technician', 100);
    const safeAssetId = sanitizeOutboundString(input.assetId, 80);
    const safeJobId = sanitizeOutboundString(input.jobId || 'STANDALONE', 80);
    const entryPayload: Omit<EngineeringMeasurementEntry, 'id'> = {
      jobId: safeJobId,
      assetId: safeAssetId,
      assetName: input.assetName ? sanitizeOutboundString(input.assetName, 160) : undefined,
      group: input.group,
      phase: input.phase,
      templateId: input.templateId ? sanitizeOutboundString(input.templateId, 80) : undefined,
      parameterKey: sanitizeOutboundString(input.parameterKey, 80),
      parameterLabel: sanitizeOutboundString(input.parameterLabel, 160),
      measuredValue:
        input.measuredValue === null || input.measuredValue === undefined
          ? null
          : Number(input.measuredValue),
      unit: input.unit,
      threshold: {
        normalMin: Number(input.threshold.normalMin) || 0,
        normalMax: Number(input.threshold.normalMax) || 0,
        ...(input.threshold.warningMin !== undefined
          ? { warningMin: Number(input.threshold.warningMin) }
          : {}),
        ...(input.threshold.warningMax !== undefined
          ? { warningMax: Number(input.threshold.warningMax) }
          : {}),
        ...(input.threshold.criticalMin !== undefined
          ? { criticalMin: Number(input.threshold.criticalMin) }
          : {}),
        ...(input.threshold.criticalMax !== undefined
          ? { criticalMax: Number(input.threshold.criticalMax) }
          : {}),
      },
      status: validation.status,
      instrumentNameCode: sanitizeOutboundString(input.instrumentNameCode, 120),
      testPoint: sanitizeOutboundString(input.testPoint || '-', 160),
      preliminaryRootCause: input.preliminaryRootCause
        ? sanitizeOutboundString(input.preliminaryRootCause, 500)
        : undefined,
      photoDataUrl:
        input.photoDataUrl && input.photoDataUrl.startsWith('data:image/')
          ? input.photoDataUrl.slice(0, 120_000)
          : undefined,
      recordedBy: actorName,
      recordedAt: nowIso,
    };

    const logRecord = await this.appendSafetyMeasurementLog(
      {
        jobId: safeJobId,
        assetId: safeAssetId,
        recordType: 'MEASUREMENT',
        payload: entryPayload as unknown as Record<string, unknown>,
        status: validation.status,
        idempotencyKey:
          idempotencyKey ||
          `meas:${safeAssetId}:${entryPayload.parameterKey}:${entryPayload.phase}:${nowIso}`,
      },
      actor
    );

    this.cache.invalidatePrefix('measurements:');

    if (validation.status === 'FAIL' || validation.status === 'CRITICAL') {
      await this.appendAuditEvent({
        actor,
        action:
          validation.status === 'CRITICAL'
            ? 'MEASUREMENT_CRITICAL_ALERT'
            : 'MEASUREMENT_FAIL_ALERT',
        targetType: 'MEASUREMENT',
        targetId: safeAssetId,
        summary: `[${validation.status}] ${entryPayload.parameterLabel} = ${entryPayload.measuredValue} ${entryPayload.unit} (สาเหตุ: ${entryPayload.preliminaryRootCause || '-'})`,
        after: validation.status,
        severity: validation.status === 'CRITICAL' ? 'CRITICAL' : 'WARNING',
      });
    }

    return {
      id: logRecord.id,
      ...entryPayload,
    };
  }

  public async listAssetRegistry(options?: {
    forceRefresh?: boolean;
  }): Promise<{ profiles: Record<string, AssetRegistryProfile>; fromCache: boolean }> {
    const cacheKey = `assets_registry:${this.envMode}`;
    const res = await this.cache.getOrFetch(
      cacheKey,
      async () =>
        readJsonStorage<Record<string, AssetRegistryProfile>>(
          this.storage,
          this.getAssetRegistryStorageKey(),
          {}
        ),
      Boolean(options?.forceRefresh)
    );
    return { profiles: res.value, fromCache: res.fromCache };
  }

  public async upsertAssetRegistryProfile(
    profile: Omit<AssetRegistryProfile, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<AssetRegistryProfile> {
    const safeAssetId = sanitizeOutboundString(profile.assetId || profile.code, 80);
    if (!safeAssetId) {
      throw new Error('ต้องระบุรหัสทรัพย์สิน (assetId) ก่อนบันทึกลง 11_assets_registry');
    }

    const currentRes = await this.listAssetRegistry({ forceRefresh: true });
    const prev = currentRes.profiles[safeAssetId];
    const nowIso = new Date(this.nowFn()).toISOString();
    const nextVersion = (Number(prev?.syncVersion) || 0) + 1;
    const actorName = sanitizeOutboundString(actor.name || actor.id || 'Technician', 100);
    const tenantId = this.resolveCurrentTenantId();

    const nextProfile: AssetRegistryProfile = {
      assetId: safeAssetId,
      code: sanitizeOutboundString(profile.code || safeAssetId, 80),
      name: sanitizeOutboundString(profile.name, 160),
      category: sanitizeOutboundString(profile.category || 'ทั่วไป', 100),
      department: sanitizeOutboundString(profile.department || 'แผนกช่างอาคาร (MEP)', 120),
      locationDetail: profile.locationDetail
        ? sanitizeOutboundString(profile.locationDetail, 160)
        : undefined,
      criticality: profile.criticality || 'MEDIUM',
      mandatoryLoto: Boolean(profile.mandatoryLoto),
      healthSnapshot: profile.healthSnapshot,
      qrUrl: profile.qrUrl ? sanitizeUtf8Strict(profile.qrUrl).slice(0, 500) : undefined,
      syncVersion: nextVersion,
      updatedAt: nowIso,
      updatedBy: actorName,
    };

    const nextMap: Record<string, AssetRegistryProfile> = {
      ...currentRes.profiles,
      [safeAssetId]: nextProfile,
    };
    writeJsonStorage(this.storage, this.getAssetRegistryStorageKey(), nextMap);
    this.cache.invalidatePrefix('assets_registry:');

    const eventKey = sanitizeUtf8Strict(
      idempotencyKey || `asset-reg:${tenantId}:${safeAssetId}:v${nextVersion}`
    ).trim();

    // Best-effort sync to Tab 11: 11_assets_registry (exact 11 standard columns)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl && gasCfg.gasApiKey) {
          const client = createGasModeClient(this.envMode, gasCfg);
          await client.appendLog(
            '11_assets_registry',
            eventKey,
            sanitizeOutboundRecord(
              {
                id: createEventId('AST'),
                tenant_id: tenantId,
                job_id: '',
                asset_id: safeAssetId,
                record_type: 'ASSET_PROFILE',
                payload_json: JSON.stringify(nextProfile),
                status: nextProfile.healthSnapshot.status,
                created_at: prev?.updatedAt || nowIso,
                created_by: prev?.updatedBy || actorName,
                updated_at: nowIso,
                updated_by: actorName,
              },
              4000
            )
          );
        }
      }
    } catch {
      // Never block local update if remote GAS is offline
    }

    // Also append health snapshot history into Tab 12 (12_safety_measurements_log)
    await this.appendSafetyMeasurementLog(
      {
        jobId: 'ASSET-HEALTH',
        assetId: safeAssetId,
        recordType: 'ASSET_HEALTH',
        payload: {
          criticality: nextProfile.criticality,
          mandatoryLoto: nextProfile.mandatoryLoto,
          healthSnapshot: nextProfile.healthSnapshot,
          syncVersion: nextVersion,
        },
        status: nextProfile.healthSnapshot.status,
        idempotencyKey: `asset-health:${safeAssetId}:v${nextVersion}`,
        syncVersion: nextVersion,
      },
      actor
    );

    if (!prev || prev.mandatoryLoto !== nextProfile.mandatoryLoto || prev.criticality !== nextProfile.criticality) {
      await this.appendAuditEvent({
        actor,
        action: 'ASSET_REGISTRY_UPDATED',
        targetType: 'ASSET_REGISTRY',
        targetId: safeAssetId,
        summary: `อัปเดตทะเบียนเครื่องจักร ${nextProfile.code} (Criticality: ${nextProfile.criticality}, Mandatory LOTO: ${nextProfile.mandatoryLoto ? 'ON' : 'OFF'})`,
        before: prev ? `${prev.criticality} / LOTO:${prev.mandatoryLoto}` : undefined,
        after: `${nextProfile.criticality} / LOTO:${nextProfile.mandatoryLoto}`,
        severity: nextProfile.mandatoryLoto ? 'WARNING' : 'INFO',
      });
    }

    return nextProfile;
  }

  // --------------------------------------------------------------------------
  // 8. Phase 3: Inventory Movement Dedup (Tab 10: 10_billing_inventory)
  // --------------------------------------------------------------------------

  private getInventoryMovementStorageKey(): string {
    return `${INVENTORY_MOVEMENT_STORAGE_PREFIX}${this.envMode}`;
  }

  public async listInventoryMovements(options?: {
    jobId?: string;
    sku?: string;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ movements: InventoryMovementRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const cacheKey = `inv_movements:${this.envMode}:${options?.jobId || '*'}:${options?.sku || '*'}:${limit}`;

    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const all = readJsonStorage<InventoryMovementRecord[]>(
          this.storage,
          this.getInventoryMovementStorageKey(),
          []
        );
        return all
          .filter((item) => {
            if (options?.jobId && item.job_id.toUpperCase() !== options.jobId.trim().toUpperCase()) {
              return false;
            }
            if (options?.sku && item.sku.toUpperCase() !== options.sku.trim().toUpperCase()) {
              return false;
            }
            return true;
          })
          .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
          .slice(0, limit);
      },
      Boolean(options?.forceRefresh)
    );

    return { movements: res.value, fromCache: res.fromCache };
  }

  public async recordInventoryMovement(
    input: InventoryMovementInput,
    actor: AuditActor
  ): Promise<{ movement: InventoryMovementRecord; deduplicated: boolean }> {
    const safeSku = sanitizeOutboundString(input.sku || '', 64);
    const safeJobId = sanitizeOutboundString(input.jobId || '', 80);
    const qty = Math.max(0, Math.floor(Number(input.qty) || 0));
    if (!safeSku || !safeJobId || qty <= 0) {
      throw new Error('ข้อมูลการเบิก/คืนอะไหล่ไม่ครบถ้วน (ต้องระบุรหัสใบงาน SKU และจำนวนมากกว่า 0)');
    }

    const idempotencyKey = sanitizeUtf8Strict(input.idempotencyKey || '').trim();
    if (!idempotencyKey) {
      throw new Error('IDEMPOTENCY_REQUIRED: ต้องระบุ idempotency_key เพื่อป้องกันการตัดสต็อกซ้ำ');
    }

    const existing = readJsonStorage<InventoryMovementRecord[]>(
      this.storage,
      this.getInventoryMovementStorageKey(),
      []
    );
    const duplicate = existing.find((item) => item.idempotency_key === idempotencyKey);
    if (duplicate) {
      return { movement: duplicate, deduplicated: true };
    }

    const currentStock = Math.max(0, Number(input.currentStockQty) || 0);
    if (input.action === 'ISSUE' && qty > currentStock) {
      throw new Error(
        `สต็อกอะไหล่ ${safeSku} ไม่เพียงพอ (คงเหลือ ${(Number(currentStock) || 0).toLocaleString('th-TH')} แต่ต้องการเบิก ${(Number(qty) || 0).toLocaleString('th-TH')})`
      );
    }

    const balanceAfter =
      input.action === 'ISSUE' ? Math.max(0, currentStock - qty) : currentStock + qty;
    const reorderPoint = Math.max(0, Number(input.reorderPoint) || 0);
    const reorderAlert = balanceAfter <= reorderPoint;
    const unitCost = Math.max(0, Number(input.unitCostThb) || 0);
    const totalCost = Math.round(unitCost * qty * 100) / 100;
    const nowIso = new Date(this.nowFn()).toISOString();
    const actorName = sanitizeOutboundString(actor.name || actor.id || 'Technician', 100);
    const tenantId = this.resolveCurrentTenantId();
    const prevForSku = existing.find((item) => item.sku === safeSku);
    const syncVersion = (Number(prevForSku?.sync_version) || 0) + 1;

    const movement: InventoryMovementRecord = {
      id: createEventId('INV'),
      tenant_id: tenantId,
      job_id: safeJobId,
      asset_id: input.assetId ? sanitizeOutboundString(input.assetId, 80) : '',
      sku: safeSku,
      part_name: sanitizeOutboundString(input.partName || safeSku, 160),
      action: input.action,
      qty,
      unit: sanitizeOutboundString(input.unit || 'ชิ้น', 32),
      unit_cost_thb: unitCost,
      total_cost_thb: totalCost,
      balance_before: currentStock,
      balance_after: balanceAfter,
      reorder_point: reorderPoint,
      reorder_alert: reorderAlert,
      idempotency_key: idempotencyKey,
      sync_version: syncVersion,
      note: input.note ? sanitizeOutboundString(input.note, 300) : '',
      created_at: nowIso,
      created_by: actorName,
      synced_to_remote: false,
    };

    // Best-effort sync to existing Tab 10: 10_billing_inventory (reuses existing sheet, no new balance tab)
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
        if (gasCfg.gasUrl && gasCfg.gasApiKey) {
          const client = createGasModeClient(this.envMode, gasCfg);
          await client.appendLog(
            '10_billing_inventory',
            movement.idempotency_key,
            sanitizeOutboundRecord(
              {
                id: movement.id,
                tenant_id: movement.tenant_id,
                source_app: 'STAFF_OS',
                event_type: 'BILLING_STOCK',
                job_id: movement.job_id,
                asset_id: movement.asset_id || '',
                sku: movement.sku,
                part_name: movement.part_name,
                action: movement.action,
                qty: movement.qty,
                unit: movement.unit,
                unit_cost_thb: movement.unit_cost_thb,
                total_cost_thb: movement.total_cost_thb,
                balance_before: movement.balance_before,
                balance_after: movement.balance_after,
                reorder_point: movement.reorder_point,
                reorder_alert: movement.reorder_alert,
                idempotency_key: movement.idempotency_key,
                sync_version: movement.sync_version,
                note: movement.note || '',
                created_at: movement.created_at,
                created_by: movement.created_by,
              },
              2000
            )
          );
          movement.synced_to_remote = true;
        }
      }
    } catch {
      movement.synced_to_remote = false;
    }

    const nextLedger = [movement, ...existing].slice(0, 1500);
    writeJsonStorage(this.storage, this.getInventoryMovementStorageKey(), nextLedger);
    this.cache.invalidatePrefix('inv_movements:');

    await this.appendAuditEvent({
      actor,
      action: input.action === 'ISSUE' ? 'INVENTORY_ISSUE' : 'INVENTORY_RETURN',
      targetType: 'INVENTORY',
      targetId: `${safeJobId}:${safeSku}`,
      summary: `${input.action === 'ISSUE' ? 'เบิก' : 'คืน'}อะไหล่ ${movement.sku} (${movement.part_name}) จำนวน ${qty} ${movement.unit} ผูกใบงาน ${safeJobId} (คงเหลือ ${balanceAfter}${reorderAlert ? ' · แจ้งเตือน Reorder' : ''})`,
      before: String(currentStock),
      after: String(balanceAfter),
      severity: reorderAlert ? 'WARNING' : 'INFO',
    });

    return { movement, deduplicated: false };
  }

  private getStockProductIdempotencyKey(): string {
    return `${STOCK_PRODUCT_IDEMPOTENCY_PREFIX}${this.envMode}`;
  }

  private computeLocalStockStatus(qty: number, min: number): StockStatus {
    const safeQty = Math.max(0, Number(qty) || 0);
    const safeMin = Math.max(0, Number(min) || 0);
    if (safeQty <= 0) return 'OUT_OF_STOCK';
    if (safeQty <= safeMin) return 'LOW_STOCK';
    return 'NORMAL';
  }

  public async upsertStockProduct(
    input: UpsertStockProductInput,
    actor: AuditActor
  ): Promise<UpsertStockProductResult> {
    const existingProducts = Array.isArray(input.existingProducts) ? [...input.existingProducts] : [];
    const existingTransactions = Array.isArray(input.existingTransactions)
      ? [...input.existingTransactions]
      : [];
    const originalSku = sanitizeUtf8Strict(input.originalSku || '').trim();
    const sku = sanitizeOutboundString(input.product.sku || '', 40);
    const name = sanitizeOutboundString(input.product.name || '', 140);
    const category = sanitizeOutboundString(input.product.category || '', 80);
    const unit = sanitizeOutboundString(input.product.unit || 'ชิ้น', 30) || 'ชิ้น';
    const branch = sanitizeOutboundString(input.product.branch || 'สาขาหลัก', 80) || 'สาขาหลัก';
    const locationNote = input.product.locationNote
      ? sanitizeOutboundString(input.product.locationNote, 200)
      : undefined;
    const adjustReason = input.adjustReason
      ? sanitizeOutboundString(input.adjustReason, 240)
      : '';

    const cost = Number(input.product.cost);
    const price = Number(input.product.price);
    const qty = Number(input.product.qty);
    const min = Number(input.product.min);
    const rawReorder = input.product.reorderQty;
    const reorderQty =
      rawReorder !== undefined && rawReorder !== null && Number.isFinite(Number(rawReorder))
        ? Math.floor(Number(rawReorder))
        : Math.max((Number.isInteger(min) ? min : 0) * 2, 5);

    if (!sku) {
      throw new Error('กรุณาระบุรหัสอะไหล่ (SKU)');
    }
    if (!name) {
      throw new Error('กรุณาระบุชื่ออะไหล่ / อุปกรณ์');
    }
    if (!category) {
      throw new Error('กรุณาระบุหมวดหมู่อะไหล่');
    }
    if (!Number.isFinite(cost) || cost < 0) {
      throw new Error('ราคาทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new Error('ราคาเบิก / ขายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
    }
    if (!Number.isInteger(qty) || qty < 0) {
      throw new Error('จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
    }
    if (!Number.isInteger(min) || min < 0) {
      throw new Error('จุดสั่งซื้อขั้นต่ำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
    }
    if (!Number.isInteger(reorderQty) || reorderQty < 0) {
      throw new Error('จำนวนสั่งซื้อแนะนำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
    }

    const normalizedOriginalSku = originalSku.toLowerCase();
    const normalizedSku = sku.toLowerCase();
    const normalizedName = name.toLowerCase();

    const duplicateSku = existingProducts.find((item) => {
      const itemSku = String(item.sku || '').trim().toLowerCase();
      if (!itemSku) return false;
      if (normalizedOriginalSku && itemSku === normalizedOriginalSku) return false;
      return itemSku === normalizedSku;
    });
    if (duplicateSku) {
      throw new Error(
        `รหัสอะไหล่ (SKU) "${sku}" มีอยู่ในคลังแล้ว (${duplicateSku.name}) กรุณาใช้รหัสอื่นหรือกดแก้ไขรายการเดิม`
      );
    }

    const duplicateName = existingProducts.find((item) => {
      const itemSku = String(item.sku || '').trim().toLowerCase();
      const itemName = String(item.name || '').trim().toLowerCase();
      if (!itemName) return false;
      if (normalizedOriginalSku && itemSku === normalizedOriginalSku) return false;
      return itemName === normalizedName;
    });
    if (duplicateName) {
      throw new Error(
        `ชื่ออะไหล่ "${name}" มีอยู่ในคลังแล้ว (SKU: ${duplicateName.sku}) กรุณาตรวจสอบเพื่อป้องกันรายการซ้ำ`
      );
    }

    const existingIndex = originalSku
      ? existingProducts.findIndex(
          (item) => String(item.sku || '').trim().toLowerCase() === normalizedOriginalSku
        )
      : -1;
    const isUpdate = existingIndex >= 0;
    const existingItem = isUpdate ? existingProducts[existingIndex] : null;
    const qtyChanged = Boolean(existingItem && Number(existingItem.qty) !== qty);
    if (qtyChanged && !adjustReason) {
      throw new Error(
        'การแก้ไขยอดคงเหลือโดยตรงต้องระบุเหตุผลการปรับยอดเสมอ เพื่อสร้างประวัติ ADJUST'
      );
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const idempotencyKey = sanitizeUtf8Strict(
      input.idempotencyKey ||
        `stock-prod:${this.resolveCurrentTenantId()}:${isUpdate ? 'upd' : 'add'}:${sku}:${nowIso}`
    ).trim();

    const normalizedCandidate: StockProduct = {
      ...input.product,
      sku,
      name,
      category,
      unit,
      branch,
      cost,
      price,
      qty,
      min,
      reorderQty,
      locationNote,
      stockStatus: this.computeLocalStockStatus(qty, min),
      updatedAt: nowIso,
    };

    const runLocalFallback = async (): Promise<UpsertStockProductResult> => {
      const processedKeys = readJsonStorage<Record<string, { sku: string; savedAt: string }>>(
        this.storage,
        this.getStockProductIdempotencyKey(),
        {}
      );

      if (processedKeys[idempotencyKey]) {
        const alreadySaved =
          existingProducts.find(
            (item) => String(item.sku || '').trim().toLowerCase() === normalizedSku
          ) || normalizedCandidate;
        return {
          product: alreadySaved,
          products: existingProducts,
          transactions: existingTransactions,
          mode: 'LOCAL_FALLBACK',
          deduplicated: true,
          idempotencyKey,
        };
      }

      const nextProducts = [...existingProducts];
      if (isUpdate) {
        nextProducts[existingIndex] = normalizedCandidate;
      } else {
        nextProducts.unshift(normalizedCandidate);
      }

      const nextTransactions = [...existingTransactions];
      const actorName = sanitizeOutboundString(actor.name || actor.id || 'Admin', 100);
      if (qtyChanged && existingItem) {
        const delta = qty - (Number(existingItem.qty) || 0);
        nextTransactions.unshift({
          id: createEventId('MOV'),
          timestamp: nowIso,
          type: 'ADJUST',
          sku: normalizedCandidate.sku,
          productName: normalizedCandidate.name,
          unit: normalizedCandidate.unit,
          branch: normalizedCandidate.branch,
          qty: Math.abs(delta),
          signedQty: delta,
          qtyBefore: Number(existingItem.qty) || 0,
          newQty: qty,
          user: actorName,
          actorRole: 'Admin',
          refType: 'MANUAL',
          ref: 'LOCAL-ADMIN-EDIT',
          status: 'ACTIVE',
          note: adjustReason,
          clientRequestId: idempotencyKey,
          syncState: 'pending',
        });
      } else if (!isUpdate && qty > 0) {
        nextTransactions.unshift({
          id: createEventId('MOV'),
          timestamp: nowIso,
          type: 'IN',
          sku: normalizedCandidate.sku,
          productName: normalizedCandidate.name,
          unit: normalizedCandidate.unit,
          branch: normalizedCandidate.branch,
          qty,
          signedQty: qty,
          qtyBefore: 0,
          newQty: qty,
          user: actorName,
          actorRole: 'Admin',
          refType: 'MANUAL',
          ref: 'OPENING-STOCK',
          status: 'ACTIVE',
          note: adjustReason || 'ยอดตั้งต้นเมื่อเพิ่มอะไหล่ใหม่ (Local Fallback)',
          clientRequestId: idempotencyKey,
          syncState: 'pending',
        });
      }

      // Best-effort append to existing Tab 10: 10_billing_inventory (no new sheet tab)
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const gasCfg = readGasModeConfig(this.envMode, window.localStorage);
          if (gasCfg.gasUrl && gasCfg.gasApiKey) {
            const client = createGasModeClient(this.envMode, gasCfg);
            await client.appendLog(
              '10_billing_inventory',
              idempotencyKey,
              sanitizeOutboundRecord(
                {
                  id: createEventId('SKU'),
                  tenant_id: this.resolveCurrentTenantId(),
                  source_app: 'STAFF_OS',
                  event_type: isUpdate ? 'STOCK_PRODUCT_UPDATE' : 'STOCK_PRODUCT_CREATE',
                  sku: normalizedCandidate.sku,
                  part_name: normalizedCandidate.name,
                  category: normalizedCandidate.category,
                  branch: normalizedCandidate.branch,
                  unit: normalizedCandidate.unit || 'ชิ้น',
                  cost: normalizedCandidate.cost,
                  price: normalizedCandidate.price,
                  qty: normalizedCandidate.qty,
                  min_stock: normalizedCandidate.min,
                  reorder_qty: normalizedCandidate.reorderQty ?? 0,
                  idempotency_key: idempotencyKey,
                  note: adjustReason || normalizedCandidate.locationNote || '',
                  created_at: nowIso,
                  created_by: actorName,
                },
                2000
              )
            );
          }
        }
      } catch {
        // Keep local fallback resilient when GAS is offline
      }

      const prunedEntries = Object.entries(processedKeys).slice(-299);
      writeJsonStorage(
        this.storage,
        this.getStockProductIdempotencyKey(),
        Object.fromEntries([...prunedEntries, [idempotencyKey, { sku, savedAt: nowIso }]])
      );

      await this.appendAuditEvent({
        actor,
        action: isUpdate ? 'STOCK_PRODUCT_UPDATED_LOCAL' : 'STOCK_PRODUCT_CREATED_LOCAL',
        targetType: 'INVENTORY',
        targetId: normalizedCandidate.sku,
        summary: `${isUpdate ? 'แก้ไข' : 'เพิ่ม'}อะไหล่ ${normalizedCandidate.sku} (${normalizedCandidate.name}) จำนวน ${(Number(normalizedCandidate.qty) || 0).toLocaleString('th-TH')} ${normalizedCandidate.unit || 'ชิ้น'} [Local Fallback · key=${idempotencyKey}]`,
        before: existingItem ? `qty=${existingItem.qty}, name=${existingItem.name}` : undefined,
        after: `qty=${normalizedCandidate.qty}, name=${normalizedCandidate.name}`,
        severity: 'INFO',
      });

      return {
        product: normalizedCandidate,
        products: nextProducts,
        transactions: nextTransactions,
        mode: 'LOCAL_FALLBACK',
        deduplicated: false,
        idempotencyKey,
      };
    };

    const isOffline =
      typeof navigator !== 'undefined' && navigator.onLine === false;
    const isOutsideBackendAuth =
      !this.authToken ||
      this.authToken === 'offline-verified' ||
      isLocalFallbackAuthToken(this.authToken);

    if (isOffline || isOutsideBackendAuth) {
      return await runLocalFallback();
    }

    try {
      const res = await this.fetchImpl(this.endpoint('/api/stock/products'), {
        method: 'POST',
        headers: {
          ...this.buildHeaders(true),
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          ...normalizedCandidate,
          originalSku: originalSku || undefined,
          adjustReason: adjustReason || undefined,
          idempotencyKey,
        }),
      });

      const contentType = res.headers?.get?.('content-type') || '';
      const rawText = !contentType.includes('application/json')
        ? await res.text().catch(() => '')
        : '';
      const data = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as {
            product?: StockProduct;
            products?: StockProduct[];
            transactions?: StockTransaction[];
            lineLog?: LineNotificationLog | null;
            error?: string;
            message?: string;
            forceLogout?: boolean;
          })
        : ({} as {
            product?: StockProduct;
            products?: StockProduct[];
            transactions?: StockTransaction[];
            lineLog?: LineNotificationLog | null;
            error?: string;
            message?: string;
            forceLogout?: boolean;
          });

      // Fallback gracefully when backend API is unavailable (e.g. static host 404 HTML or 502/503/504)
      if (
        (res.status === 404 && !contentType.includes('application/json')) ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504
      ) {
        return await runLocalFallback();
      }

      if (!res.ok || !Array.isArray(data.products)) {
        const realMessage =
          data.error ||
          data.message ||
          (rawText && rawText.trim().length > 0 && !rawText.trim().startsWith('<')
            ? rawText.trim().slice(0, 220)
            : '') ||
          `บันทึกข้อมูลอะไหล่ไม่สำเร็จ (HTTP ${res.status})`;
        const err = new Error(realMessage) as Error & { forceLogout?: boolean; status?: number };
        err.forceLogout = Boolean(data.forceLogout);
        err.status = res.status;
        throw err;
      }

      const savedProduct =
        data.product ||
        data.products.find((p) => p.sku === normalizedCandidate.sku) ||
        normalizedCandidate;

      return {
        product: savedProduct,
        products: data.products,
        transactions: Array.isArray(data.transactions) ? data.transactions : existingTransactions,
        lineLog: data.lineLog ?? null,
        mode: 'BACKEND',
        deduplicated: false,
        idempotencyKey,
      };
    } catch (err) {
      if (err instanceof TypeError) {
        return await runLocalFallback();
      }
      throw err;
    }
  }

  // --------------------------------------------------------------------------
  // 9. Tool Requisition + Evidence Image (Tab 12: 12_safety_measurements_log)
  // --------------------------------------------------------------------------

  private parseToolRequisitionFromLog(rec: SafetyMeasurementLogRecord): ToolRequisitionRecord | null {
    try {
      const payload = safeJsonParse<Partial<ToolRequisitionRecord>>(rec.payload_json, {});
      if (!payload || !payload.toolCode || !payload.toolName) return null;
      const safeEvidence = sanitizeSafeEvidenceImageUrl(payload.evidencePhotoUrl);
      const todayIso = new Date(this.nowFn()).toISOString().slice(0, 10);
      const baseStatus =
        payload.status === 'RETURNED' || rec.status === 'RETURNED'
          ? 'RETURNED'
          : 'ISSUED';
      const dueDate = String(payload.dueReturnDate || '').trim();
      const computedStatus: ToolRequisitionStatus =
        baseStatus === 'ISSUED' && dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dueDate < todayIso
          ? 'OVERDUE'
          : baseStatus;

      return {
        id: rec.id,
        requisitionId: payload.requisitionId ? String(payload.requisitionId) : undefined,
        toolCode: String(payload.toolCode),
        toolName: String(payload.toolName),
        toolCategory: payload.toolCategory ? String(payload.toolCategory) : undefined,
        requesterName: String(payload.requesterName || rec.created_by || 'Technician'),
        borrowerDepartment: payload.borrowerDepartment ? String(payload.borrowerDepartment) : undefined,
        jobOrBuilding: String(payload.jobOrBuilding || rec.job_id || '-'),
        quantity: Math.max(1, Math.floor(Number(payload.quantity) || 1)),
        unit: String(payload.unit || 'ชุด'),
        borrowDate: String(payload.borrowDate || rec.created_at.slice(0, 10)),
        borrowedAt: payload.borrowedAt ? String(payload.borrowedAt) : rec.created_at,
        dueReturnDate: dueDate || rec.created_at.slice(0, 10),
        dueReturnTime: payload.dueReturnTime ? String(payload.dueReturnTime) : undefined,
        note: payload.note ? String(payload.note) : undefined,
        evidencePhotoUrl: safeEvidence,
        scanConfidence:
          typeof payload.scanConfidence === 'number' && Number.isFinite(payload.scanConfidence)
            ? payload.scanConfidence
            : undefined,
        identificationMode:
          payload.identificationMode === 'AI_AUTO_LOCK' || payload.identificationMode === 'MANUAL_FALLBACK'
            ? payload.identificationMode
            : undefined,
        status: computedStatus,
        idempotencyKey: rec.idempotency_key,
        createdAt: rec.created_at,
        createdBy: rec.created_by,
        returnedAt: payload.returnedAt ? String(payload.returnedAt) : undefined,
        returnedBy: payload.returnedBy ? String(payload.returnedBy) : undefined,
        returnNote: payload.returnNote ? String(payload.returnNote) : undefined,
        syncedToRemote: Boolean(rec.synced_to_remote),
      };
    } catch {
      return null;
    }
  }

  public async listToolRequisitions(options?: {
    jobOrBuilding?: string;
    status?: ToolRequisitionStatus;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: ToolRequisitionRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const cacheKey = `tool_reqs:${this.envMode}:${options?.jobOrBuilding || '*'}:${options?.status || '*'}:${limit}`;

    const res = await this.cache.getOrFetch(
      cacheKey,
      async () => {
        const [reqLogs, returnLogs] = await Promise.all([
          this.listSafetyMeasurementLogs({
            recordType: 'TOOL_REQUISITION',
            forceRefresh: true,
            limit: 500,
          }),
          this.listSafetyMeasurementLogs({
            recordType: 'TOOL_RETURN',
            forceRefresh: true,
            limit: 500,
          }),
        ]);

        const returnByReqId = new Map<
          string,
          { returnedAt: string; returnedBy: string; returnNote?: string }
        >();
        for (const ret of returnLogs.records) {
          try {
            const payload = safeJsonParse<{
              requisitionId?: string;
              returnNote?: string;
            }>(ret.payload_json, {});
            const reqId = String(payload?.requisitionId || '').trim();
            if (reqId && !returnByReqId.has(reqId)) {
              returnByReqId.set(reqId, {
                returnedAt: ret.created_at,
                returnedBy: ret.created_by,
                returnNote: payload?.returnNote ? String(payload.returnNote) : undefined,
              });
            }
          } catch {
            // Skip malformed JSON
          }
        }

        const out: ToolRequisitionRecord[] = [];
        for (const log of reqLogs.records) {
          const parsed = this.parseToolRequisitionFromLog(log);
          if (!parsed) continue;
          const retInfo = returnByReqId.get(parsed.id);
          const merged: ToolRequisitionRecord = retInfo
            ? {
                ...parsed,
                status: 'RETURNED',
                returnedAt: retInfo.returnedAt,
                returnedBy: retInfo.returnedBy,
                returnNote: retInfo.returnNote,
              }
            : parsed;

          if (
            options?.jobOrBuilding &&
            !merged.jobOrBuilding.toLowerCase().includes(options.jobOrBuilding.trim().toLowerCase())
          ) {
            continue;
          }
          if (options?.status && merged.status !== options.status) {
            continue;
          }
          out.push(merged);
        }

        return out
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, limit);
      },
      Boolean(options?.forceRefresh)
    );

    return { records: res.value, fromCache: res.fromCache };
  }

  public async createToolRequisition(
    input: ToolRequisitionInput,
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }> {
    const requisitionId = input.requisitionId
      ? sanitizeOutboundString(input.requisitionId, 48)
      : undefined;
    const toolCode = sanitizeOutboundString(input.toolCode || '', 64);
    const toolName = sanitizeOutboundString(input.toolName || '', 160);
    const toolCategory = input.toolCategory
      ? sanitizeOutboundString(input.toolCategory, 80)
      : undefined;
    const requesterName = sanitizeOutboundString(input.requesterName || '', 120);
    const borrowerDepartment = input.borrowerDepartment
      ? sanitizeOutboundString(input.borrowerDepartment, 120)
      : undefined;
    const jobOrBuilding = sanitizeOutboundString(input.jobOrBuilding || '', 140);
    const unit = sanitizeOutboundString(input.unit || 'ชุด', 32) || 'ชุด';
    const quantity = Math.floor(Number(input.quantity));
    const borrowDate = sanitizeUtf8Strict(input.borrowDate || '').trim();
    const borrowedAt = input.borrowedAt ? sanitizeUtf8Strict(input.borrowedAt).trim() : undefined;
    const dueReturnDate = sanitizeUtf8Strict(input.dueReturnDate || '').trim();
    const dueReturnTime = input.dueReturnTime
      ? sanitizeUtf8Strict(input.dueReturnTime).trim().slice(0, 8)
      : undefined;
    const note = input.note ? sanitizeOutboundString(input.note, 300) : undefined;
    const scanConfidence =
      typeof input.scanConfidence === 'number' && Number.isFinite(input.scanConfidence)
        ? Math.max(0, Math.min(100, Math.round(input.scanConfidence)))
        : undefined;
    const identificationMode =
      input.identificationMode === 'AI_AUTO_LOCK' || input.identificationMode === 'MANUAL_FALLBACK'
        ? input.identificationMode
        : undefined;

    if (!toolCode) {
      throw new Error('กรุณาระบุรหัสเครื่องมือ');
    }
    if (!toolName) {
      throw new Error('กรุณาระบุชื่อเครื่องมือ');
    }
    if (!requesterName) {
      throw new Error('กรุณาระบุชื่อผู้เบิกเครื่องมือ');
    }
    if (!jobOrBuilding) {
      throw new Error('กรุณาระบุเลขใบงานหรืออาคาร/พื้นที่ใช้งาน');
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new Error('จำนวนที่เบิกต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(borrowDate)) {
      throw new Error('รูปแบบวันที่เบิกไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueReturnDate)) {
      throw new Error('รูปแบบวันที่กำหนดคืนไม่ถูกต้อง (ต้องเป็น YYYY-MM-DD)');
    }
    if (dueReturnDate < borrowDate) {
      throw new Error('วันที่กำหนดคืนต้องไม่น้อยกว่าวันที่เบิกเครื่องมือ');
    }

    let safeEvidenceUrl: string | undefined;
    if (input.evidencePhotoUrl && input.evidencePhotoUrl.trim()) {
      safeEvidenceUrl = sanitizeSafeEvidenceImageUrl(input.evidencePhotoUrl);
      if (!safeEvidenceUrl) {
        throw new Error(
          'ลิงก์หรือไฟล์รูปภาพหลักฐานไม่ปลอดภัยหรือขนาดเกินกำหนด (รองรับเฉพาะรูปบีบอัด JPEG/PNG/WebP/GIF หรือ URL https:// เท่านั้น)'
        );
      }
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const tenantId = this.resolveCurrentTenantId();
    const idempotencyKey = sanitizeUtf8Strict(
      input.idempotencyKey ||
        `tool-req:${tenantId}:${toolCode}:${requesterName}:${borrowDate}:${dueReturnDate}:${nowIso}`
    ).trim();

    const existingLogs = readJsonStorage<SafetyMeasurementLogRecord[]>(
      this.storage,
      this.getSafetyLogStorageKey(),
      []
    );
    const duplicateLog = existingLogs.find(
      (item) => item.record_type === 'TOOL_REQUISITION' && item.idempotency_key === idempotencyKey
    );
    if (duplicateLog) {
      const parsed = this.parseToolRequisitionFromLog(duplicateLog);
      if (parsed) {
        return { record: parsed, deduplicated: true };
      }
    }

    const payloadObj: Record<string, unknown> = {
      ...(requisitionId ? { requisitionId } : {}),
      toolCode,
      toolName,
      ...(toolCategory ? { toolCategory } : {}),
      requesterName,
      ...(borrowerDepartment ? { borrowerDepartment } : {}),
      jobOrBuilding,
      quantity,
      unit,
      borrowDate,
      borrowedAt: borrowedAt || nowIso,
      dueReturnDate,
      ...(dueReturnTime ? { dueReturnTime } : {}),
      status: 'ISSUED',
      ...(note ? { note } : {}),
      ...(safeEvidenceUrl ? { evidencePhotoUrl: safeEvidenceUrl } : {}),
      ...(scanConfidence !== undefined ? { scanConfidence } : {}),
      ...(identificationMode ? { identificationMode } : {}),
    };

    const logRecord = await this.appendSafetyMeasurementLog(
      {
        jobId: jobOrBuilding,
        assetId: toolCode,
        recordType: 'TOOL_REQUISITION',
        payload: payloadObj,
        status: 'ISSUED',
        idempotencyKey,
      },
      actor
    );

    this.cache.invalidatePrefix('tool_reqs:');

    const modeAuditTag =
      identificationMode === 'MANUAL_FALLBACK'
        ? ' [MANUAL_FALLBACK]'
        : identificationMode === 'AI_AUTO_LOCK'
          ? ` [AI_AUTO_LOCK ${scanConfidence ?? 0}%]`
          : '';

    await this.appendAuditEvent({
      actor,
      action:
        identificationMode === 'MANUAL_FALLBACK'
          ? 'TOOL_REQUISITION_MANUAL_FALLBACK'
          : 'TOOL_REQUISITION_CREATED',
      targetType: 'TOOL_REQUISITION',
      targetId: `${requisitionId || toolCode}:${logRecord.id}`,
      summary: `เบิกเครื่องมือ ${requisitionId ? `${requisitionId} · ` : ''}${toolCode} (${toolName}) จำนวน ${(Number(quantity) || 0).toLocaleString('th-TH')} ${unit} โดย ${requesterName}${borrowerDepartment ? ` (${borrowerDepartment})` : ''} · งาน/อาคาร ${jobOrBuilding} (${borrowDate} → คืน ${dueReturnDate}${dueReturnTime ? ` ${dueReturnTime}` : ''})${safeEvidenceUrl ? ' · แนบรูปหลักฐานแล้ว' : ''}${modeAuditTag}`,
      after: `ISSUED${modeAuditTag} (${idempotencyKey})`,
      severity: identificationMode === 'MANUAL_FALLBACK' ? 'WARNING' : 'INFO',
    });

    const parsed = this.parseToolRequisitionFromLog(logRecord) || {
      id: logRecord.id,
      requisitionId,
      toolCode,
      toolName,
      toolCategory,
      requesterName,
      borrowerDepartment,
      jobOrBuilding,
      quantity,
      unit,
      borrowDate,
      borrowedAt: borrowedAt || nowIso,
      dueReturnDate,
      dueReturnTime,
      note,
      evidencePhotoUrl: safeEvidenceUrl,
      scanConfidence,
      identificationMode,
      status: 'ISSUED' as ToolRequisitionStatus,
      idempotencyKey,
      createdAt: logRecord.created_at,
      createdBy: logRecord.created_by,
      syncedToRemote: logRecord.synced_to_remote,
    };

    return { record: parsed, deduplicated: false };
  }

  public async markToolRequisitionReturned(
    input: {
      requisitionId: string;
      returnNote?: string;
      idempotencyKey?: string;
    },
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }> {
    const reqId = sanitizeUtf8Strict(input.requisitionId || '').trim();
    if (!reqId) {
      throw new Error('กรุณาระบุรหัสใบเบิกเครื่องมือที่ต้องการรับคืน');
    }

    const listRes = await this.listToolRequisitions({ forceRefresh: true, limit: 500 });
    const target = listRes.records.find((r) => r.id === reqId);
    if (!target) {
      throw new Error(`ไม่พบใบเบิกเครื่องมือรหัส ${reqId}`);
    }
    if (target.status === 'RETURNED') {
      return { record: target, deduplicated: true };
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const returnNote = input.returnNote ? sanitizeOutboundString(input.returnNote, 240) : '';
    const idempotencyKey = sanitizeUtf8Strict(
      input.idempotencyKey || `tool-return:${this.resolveCurrentTenantId()}:${reqId}`
    ).trim();

    await this.appendSafetyMeasurementLog(
      {
        jobId: target.jobOrBuilding,
        assetId: target.toolCode,
        recordType: 'TOOL_RETURN',
        payload: {
          requisitionId: target.id,
          toolCode: target.toolCode,
          toolName: target.toolName,
          requesterName: target.requesterName,
          returnNote,
        },
        status: 'RETURNED',
        idempotencyKey,
      },
      actor
    );

    this.cache.invalidatePrefix('tool_reqs:');

    await this.appendAuditEvent({
      actor,
      action: 'TOOL_REQUISITION_RETURNED',
      targetType: 'TOOL_REQUISITION',
      targetId: `${target.toolCode}:${target.id}`,
      summary: `รับคืนเครื่องมือ ${target.toolCode} (${target.toolName}) จาก ${target.requesterName}${returnNote ? ` · ${returnNote}` : ''}`,
      before: target.status,
      after: 'RETURNED',
      severity: 'INFO',
    });

    const updatedRecord: ToolRequisitionRecord = {
      ...target,
      status: 'RETURNED',
      returnedAt: nowIso,
      returnedBy: sanitizeOutboundString(actor.name || actor.id || 'Technician', 100),
      returnNote: returnNote || undefined,
    };
    return { record: updatedRecord, deduplicated: false };
  }

  // --------------------------------------------------------------------------
  // 10. Work Order Submission & Unified Spreadsheet Imports (18s Timeout + Local Fallback)
  // --------------------------------------------------------------------------

  private formatThaiNow(): string {
    try {
      return new Intl.DateTimeFormat('th-TH', {
        timeZone: 'Asia/Bangkok',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date(this.nowFn()));
    } catch {
      return new Date(this.nowFn()).toISOString();
    }
  }

  public async submitRepairTicket(
    input: SubmitRepairTicketInput,
    actor: AuditActor
  ): Promise<SubmitRepairTicketResult> {
    const nowIso = new Date(this.nowFn()).toISOString();
    const nowThai = this.formatThaiNow();
    const riskLevel: WorkOrderRiskLevel = input.riskLevel === 'HIGH' ? 'HIGH' : 'NORMAL';
    const generatedWoCode =
      (input.workOrderCode || '').trim() ||
      generateWorkOrderCode(riskLevel, [], new Date(this.nowFn()));
    const lotoLockStatus: MinimalLotoLockStatus =
      riskLevel === 'HIGH'
        ? input.lotoLockStatus === 'UNLOCKED'
          ? 'UNLOCKED'
          : 'LOCKED'
        : 'NONE';
    const resolvedLotoRecord: SmartLotoRecord =
      input.lotoRecord ||
      buildMinimalLotoRecord({
        jobId: generatedWoCode,
        riskLevel,
        wpRef: input.lotoWpRef,
        padlockCode: input.lotoPadlockCode,
        lockStatus: lotoLockStatus,
        assessorName: actor.name || input.name || 'เจ้าหน้าที่',
        assessorId: actor.id,
        nowIso,
      });
    const idempotencyKey =
      input.idempotencyKey ||
      buildIdempotencyKey('repair_submit', input.department, input.issueGroup, input.name, nowIso);

    const buildOfflineTicket = (reasonNote: string): RepairTicket => ({
      id: `OFF-${String(this.nowFn()).slice(-4)}`,
      workOrderCode: generatedWoCode,
      riskLevel,
      lotoWpRef: input.lotoWpRef ? sanitizeOutboundString(input.lotoWpRef, 80) : undefined,
      lotoPadlockCode: input.lotoPadlockCode
        ? sanitizeOutboundString(input.lotoPadlockCode, 60)
        : undefined,
      lotoLockStatus,
      lotoRecord: resolvedLotoRecord,
      timestamp: nowThai,
      description: sanitizeOutboundString(input.description, 1500),
      imageUrls: Array.isArray(input.imageUrls) ? input.imageUrls : [],
      assetId: input.assetId ? sanitizeOutboundString(input.assetId, 80) : undefined,
      scheduledDate: input.scheduledDate,
      scheduledTime: input.scheduledTime,
      priority: input.priority || 'ปกติ',
      name: sanitizeOutboundString(input.name, 120),
      company: input.company ? sanitizeOutboundString(input.company, 120) : '',
      department: sanitizeOutboundString(input.department, 120),
      branch: input.branch ? sanitizeOutboundString(input.branch, 120) : undefined,
      issueGroup: sanitizeOutboundString(input.issueGroup, 120),
      industryType: input.industryType as RepairTicket['industryType'],
      templateId: input.templateId,
      customFields: input.customFields,
      status: 'รอดำเนินการ',
      technician: '',
      note: input.note ? sanitizeOutboundString(input.note, 600) : '',
      completedAt: '',
      history: [
        {
          id: `H-${this.nowFn()}`,
          timestamp: nowThai,
          status: 'รอดำเนินการ',
          technician: '',
          note: reasonNote,
          actor: sanitizeOutboundString(input.name || actor.name || 'เจ้าหน้าที่', 100),
        },
      ],
      syncState: 'pending',
      updatedAt: nowIso,
    });

    const isOffline =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !this.authToken ||
      isLocalFallbackAuthToken(this.authToken);

    if (isOffline) {
      const offlineTicket = buildOfflineTicket('บันทึกในโหมดออฟไลน์ (Local Device Only — รอซิงก์ขึ้นคลาวด์)');
      await this.appendAuditEvent({
        actor,
        action: 'REPAIR_SUBMIT_LOCAL_FALLBACK',
        targetType: 'WORK_ORDER',
        targetId: offlineTicket.id,
        summary: `ส่งใบแจ้งซ่อม ${offlineTicket.id} (${offlineTicket.department}) [Local Device Only · key=${idempotencyKey}]`,
        severity: 'INFO',
      });
      return {
        ticket: offlineTicket,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
      };
    }

    const res = await safeFetchJson<{
      ticket?: RepairTicket;
      lineLog?: LineNotificationLog;
      error?: string;
      forceLogout?: boolean;
    }>(this.endpoint('/api/repairs'), {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({ ...input, idempotencyKey }),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });

    if (res.ok && res.data?.ticket) {
      const mergedTicket: RepairTicket = {
        ...res.data.ticket,
        workOrderCode: res.data.ticket.workOrderCode || generatedWoCode,
        riskLevel: res.data.ticket.riskLevel || riskLevel,
        lotoWpRef: res.data.ticket.lotoWpRef || input.lotoWpRef,
        lotoPadlockCode: res.data.ticket.lotoPadlockCode || input.lotoPadlockCode,
        lotoLockStatus: res.data.ticket.lotoLockStatus || lotoLockStatus,
        lotoRecord: res.data.ticket.lotoRecord || resolvedLotoRecord,
      };
      await this.appendAuditEvent({
        actor,
        action: 'REPAIR_SUBMIT_SERVER',
        targetType: 'WORK_ORDER',
        targetId: mergedTicket.id,
        summary: `ส่งใบแจ้งซ่อม ${mergedTicket.workOrderCode || mergedTicket.id} (${mergedTicket.department}) [Synced to Server/Worker]`,
        severity: 'INFO',
      });
      return {
        ticket: mergedTicket,
        mode: 'SERVER_SYNCED',
        syncLabel: SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED,
        lineLog: res.data.lineLog,
      };
    }

    if (res.data?.forceLogout) {
      return {
        ticket: buildOfflineTicket('เซสชันหมดอายุ — เก็บสำรองไว้บนอุปกรณ์ชั่วคราว'),
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        forceLogout: true,
        forceLogoutReason: res.data.error || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
      };
    }

    // Explicit 4xx business validation errors should surface immediately to user
    if (!res.shouldFallbackLocal && res.status >= 400 && res.status < 500 && !res.isNonJson) {
      throw new Error(res.error || 'ส่งใบแจ้งซ่อมไม่สำเร็จ กรุณาตรวจสอบข้อมูลอีกครั้ง');
    }

    // Network error / 18s Timeout / Non-JSON / 5xx -> Local Device Fallback
    const reason = res.timedOut
      ? 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ (18 วินาที) — บันทึกลงอุปกรณ์และรอซิงก์อัตโนมัติ'
      : 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้ — บันทึกลงอุปกรณ์ (Local Device Only)';
    const offlineTicket = buildOfflineTicket(reason);
    await this.appendAuditEvent({
      actor,
      action: 'REPAIR_SUBMIT_LOCAL_FALLBACK',
      targetType: 'WORK_ORDER',
      targetId: offlineTicket.id,
      summary: `ส่งใบแจ้งซ่อม ${offlineTicket.id} (${offlineTicket.department}) [Local Device Only: ${res.error || 'offline'}]`,
      severity: 'WARNING',
    });
    return {
      ticket: offlineTicket,
      mode: 'LOCAL_DEVICE_ONLY',
      syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
    };
  }

  public async claimRepairTicket(
    input: ClaimRepairTicketInput,
    actor: AuditActor
  ): Promise<ClaimRepairTicketResult> {
    if (!canClaimRepairJob(input.actorUser)) {
      throw new Error(
        'ไม่มีสิทธิ์รับงาน (อนุญาตเฉพาะสตาฟแผนกช่าง หัวหน้าช่าง และรองหัวหน้าช่างเท่านั้น)'
      );
    }

    const safeTicketId = sanitizeUtf8Strict(input.ticketId).trim();
    if (!safeTicketId) {
      throw new Error('ไม่พบรหัสใบงานที่ต้องการรับงาน');
    }

    const nowIso = new Date(this.nowFn()).toISOString();
    const nowThai = this.formatThaiNow();
    const actorName = sanitizeOutboundString(
      actor.name || input.actorUser.name || 'เจ้าหน้าที่ช่าง',
      120
    );
    const matchedEmpId = input.matchedEmployeeId || input.actorUser.id || actor.id;

    const buildLocalClaimedTicket = (reasonNote: string): RepairTicket => {
      const base: RepairTicket = input.ticket
        ? { ...input.ticket }
        : {
            id: safeTicketId,
            workOrderCode: /^(WO-[NH]-)/i.test(safeTicketId) ? safeTicketId : undefined,
            timestamp: nowThai,
            description: '',
            imageUrls: [],
            name: actorName,
            department: input.actorUser.department || 'แผนกช่างอาคาร (MEP)',
            issueGroup: 'งานซ่อมทั่วไป',
            status: 'รอดำเนินการ',
            technician: '',
            note: '',
            completedAt: '',
            history: [],
            updatedAt: nowIso,
          };

      return {
        ...base,
        status: 'กำลังดำเนินการ',
        technician: actorName,
        claimedByUserId: input.actorUser.id || actor.id,
        claimedByEmployeeId: matchedEmpId,
        claimedAt: nowThai,
        syncState: 'pending',
        updatedAt: nowIso,
        history: [
          ...(base.history || []),
          {
            id: `H-CLM-${this.nowFn()}`,
            timestamp: nowThai,
            status: 'กำลังดำเนินการ',
            technician: actorName,
            note: reasonNote,
            actor: actorName,
          },
        ],
      };
    };

    const isOfflineTicketId = /^OFF-/i.test(safeTicketId);
    const isOffline =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !this.authToken ||
      isLocalFallbackAuthToken(this.authToken) ||
      isOfflineTicketId;

    if (isOffline) {
      const localTicket = buildLocalClaimedTicket(
        isOfflineTicketId
          ? 'กดรับงานออฟไลน์ (Local State Fallback — รอซิงก์ขึ้นคลาวด์)'
          : 'กดรับงานในโหมดออฟไลน์ (รอซิงก์ขึ้นคลาวด์)'
      );
      await this.appendAuditEvent({
        actor,
        action: 'REPAIR_CLAIM_LOCAL_FALLBACK',
        targetType: 'WORK_ORDER',
        targetId: localTicket.id,
        summary: `รับงาน ${localTicket.workOrderCode || localTicket.id} โดย ${actorName} [Local Device Only]`,
        severity: 'INFO',
      });
      return {
        ticket: localTicket,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
      };
    }

    const res = await safeFetchJson<{
      ticket?: RepairTicket;
      lineLog?: LineNotificationLog;
      error?: string;
      forceLogout?: boolean;
    }>(this.endpoint(`/api/repairs/${encodeURIComponent(safeTicketId)}/claim`), {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({}),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });

    if (res.ok && res.data?.ticket) {
      await this.appendAuditEvent({
        actor,
        action: 'REPAIR_CLAIM_SERVER',
        targetType: 'WORK_ORDER',
        targetId: res.data.ticket.id,
        summary: `รับงาน ${res.data.ticket.workOrderCode || res.data.ticket.id} โดย ${actorName} [Synced to Server/Worker]`,
        severity: 'INFO',
      });
      return {
        ticket: res.data.ticket,
        mode: 'SERVER_SYNCED',
        syncLabel: SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED,
        lineLog: res.data.lineLog,
      };
    }

    if (res.data?.forceLogout) {
      return {
        ticket: buildLocalClaimedTicket('เซสชันหมดอายุ — เก็บการรับงานชั่วคราวบนอุปกรณ์'),
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        forceLogout: true,
        forceLogoutReason: res.data.error || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
      };
    }

    // Explicit 403/409 JSON business conflict (e.g. already claimed by another technician on live server)
    if (
      !res.shouldFallbackLocal &&
      !res.isNonJson &&
      (res.status === 403 || res.status === 409) &&
      res.data?.error
    ) {
      throw new Error(res.data.error);
    }

    // Static Host (404/405/HTML), offline ticket not on remote, timeout, or 5xx -> Local State Fallback
    const fallbackTicket = buildLocalClaimedTicket(
      res.timedOut
        ? 'หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ — บันทึกการรับงานบนอุปกรณ์ (Local State Fallback)'
        : 'บันทึกการรับงานบนอุปกรณ์ (Local State Fallback — รอซิงก์ขึ้นคลาวด์)'
    );
    await this.appendAuditEvent({
      actor,
      action: 'REPAIR_CLAIM_LOCAL_FALLBACK',
      targetType: 'WORK_ORDER',
      targetId: fallbackTicket.id,
      summary: `รับงาน ${fallbackTicket.workOrderCode || fallbackTicket.id} โดย ${actorName} [Local State Fallback]`,
      severity: 'INFO',
    });
    return {
      ticket: fallbackTicket,
      mode: 'LOCAL_DEVICE_ONLY',
      syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
    };
  }

  public async saveShiftRosterBatch(
    items: ImportedShiftRosterItem[],
    actor: AuditActor,
    options?: { storageCacheKey?: string }
  ): Promise<SaveShiftRosterBatchResult> {
    const validItems = items.filter((i) => i.valid !== false && i.employeeId && i.workDate);
    if (validItems.length === 0) {
      throw new Error('ไม่มีรายการกะงานที่ถูกต้องสำหรับบันทึก');
    }

    const dedupStorageKey = `techflow_shift_roster_idemp_v1_${this.envMode}`;
    const existingKeys = new Set<string>(readJsonStorage<string[]>(this.storage, dedupStorageKey, []));

    const upsertRes = upsertRecordsById<ImportedShiftRosterItem>([], validItems, {
      getId: (row) => `${row.employeeId}|${row.workDate}`,
      getIdempotencyKey: (row) =>
        row.idempotencyKey || buildIdempotencyKey('shift_roster', row.employeeId, row.workDate, row.shiftCode),
      existingIdempotencyKeys: existingKeys,
    });

    const payloadItems = upsertRes.merged.length > 0 ? upsertRes.merged : validItems;
    const isOffline =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !this.authToken ||
      isLocalFallbackAuthToken(this.authToken);

    const persistLocal = async (reason?: string): Promise<SaveShiftRosterBatchResult> => {
      if (options?.storageCacheKey) {
        const currentMap = readJsonStorage<Record<string, string>>(this.storage, options.storageCacheKey, {});
        for (const item of payloadItems) {
          const mapKey = `${item.employeeId}__${item.workDate}`;
          if (item.shiftCode) currentMap[mapKey] = item.shiftCode;
          else delete currentMap[mapKey];
        }
        writeJsonStorage(this.storage, options.storageCacheKey, currentMap);
      }
      writeJsonStorage(
        this.storage,
        dedupStorageKey,
        Array.from(new Set([...existingKeys, ...upsertRes.appliedIdempotencyKeys])).slice(-3000)
      );
      await this.appendAuditEvent({
        actor,
        action: 'SHIFT_ROSTER_IMPORT_LOCAL',
        targetType: 'SYSTEM',
        targetId: `ROSTER-${payloadItems.length}`,
        summary: `นำเข้าตารางกะ ${payloadItems.length} ช่อง (ข้ามซ้ำ ${upsertRes.deduplicatedCount}) [Local Device Only${reason ? `: ${reason}` : ''}]`,
        severity: 'INFO',
      });
      return {
        upsertedCount: payloadItems.length,
        deduplicatedCount: upsertRes.deduplicatedCount,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        gasSynced: false,
      };
    };

    if (isOffline) {
      return persistLocal('offline');
    }

    const res = await safeFetchJson<{
      ok?: boolean;
      error?: string;
      upserted?: number;
      gasSynced?: boolean;
    }>(this.endpoint('/api/shift-rosters'), {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({ items: payloadItems }),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });

    if (res.ok && res.data?.ok) {
      writeJsonStorage(
        this.storage,
        dedupStorageKey,
        Array.from(new Set([...existingKeys, ...upsertRes.appliedIdempotencyKeys])).slice(-3000)
      );
      await this.appendAuditEvent({
        actor,
        action: 'SHIFT_ROSTER_IMPORT_SERVER',
        targetType: 'SYSTEM',
        targetId: `ROSTER-${res.data.upserted ?? payloadItems.length}`,
        summary: `นำเข้าตารางกะ ${res.data.upserted ?? payloadItems.length} ช่อง (ข้ามซ้ำ ${upsertRes.deduplicatedCount}) [Synced to Server/Worker]`,
        severity: 'INFO',
      });
      return {
        upsertedCount: res.data.upserted ?? payloadItems.length,
        deduplicatedCount: upsertRes.deduplicatedCount,
        mode: 'SERVER_SYNCED',
        syncLabel: SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED,
        gasSynced: Boolean(res.data.gasSynced),
      };
    }

    if (!res.shouldFallbackLocal && res.status >= 400 && res.status < 500 && !res.isNonJson) {
      throw new Error(res.error || 'บันทึกตารางกะไม่สำเร็จ');
    }

    return persistLocal(res.error);
  }

  public async batchImportPmSchedules(
    items: ImportedPmScheduleItem[],
    existingSchedules: readonly PMSchedule[],
    actor: AuditActor
  ): Promise<BatchImportPmSchedulesResult> {
    const validItems = items.filter((i) => i.valid !== false && i.title && i.department);
    if (validItems.length === 0) {
      return {
        ok: false,
        pmSchedules: [...existingSchedules],
        createdCount: 0,
        updatedCount: 0,
        deduplicatedCount: 0,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        error: 'ไม่พบรายการแผน PM ที่ถูกต้องสำหรับนำเข้า',
      };
    }

    const dedupStorageKey = `techflow_pm_import_idemp_v1_${this.envMode}`;
    const existingKeys = new Set<string>(readJsonStorage<string[]>(this.storage, dedupStorageKey, []));

    const nowIso = new Date(this.nowFn()).toISOString();
    const mappedIncoming: PMSchedule[] = validItems.map((row, idx) => ({
      id: row.id || `PM-IMP-${this.nowFn().toString(36).toUpperCase()}-${idx + 1}`,
      title: sanitizeOutboundString(row.title, 200),
      department: sanitizeOutboundString(row.department, 120),
      branch: row.branch ? sanitizeOutboundString(row.branch, 120) : undefined,
      issueGroup: sanitizeOutboundString(row.issueGroup || 'ระบบปรับอากาศ (HVAC)', 120),
      frequencyDays: Math.max(1, Math.min(3650, Number(row.frequencyDays) || 30)),
      nextDueDate: row.nextDueDate,
      scheduledDaysOfMonth: row.scheduledDaysOfMonth,
      assignedTechnician: row.assignedTechnician ? sanitizeOutboundString(row.assignedTechnician, 120) : undefined,
      checklistNote: row.checklistNote ? sanitizeOutboundString(row.checklistNote, 1000) : undefined,
      assetId: row.assetId ? sanitizeOutboundString(row.assetId, 80) : undefined,
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    }));

    const localUpsert = upsertRecordsById<PMSchedule>(existingSchedules, mappedIncoming, {
      getId: (pm) => `${pm.title.trim().toLowerCase()}|${pm.department.trim().toLowerCase()}`,
      getIdempotencyKey: (pm) => buildIdempotencyKey('pm_schedule', pm.title, pm.department, pm.nextDueDate),
      existingIdempotencyKeys: existingKeys,
    });

    const runLocalFallback = async (reason?: string): Promise<BatchImportPmSchedulesResult> => {
      writeJsonStorage(
        this.storage,
        dedupStorageKey,
        Array.from(new Set([...existingKeys, ...localUpsert.appliedIdempotencyKeys])).slice(-2000)
      );
      await this.appendAuditEvent({
        actor,
        action: 'PM_BATCH_IMPORT_LOCAL',
        targetType: 'SYSTEM',
        targetId: `PM-BATCH-${validItems.length}`,
        summary: `นำเข้าแผน PM เพิ่มใหม่ ${localUpsert.insertedCount} / อัปเดต ${localUpsert.updatedCount} / ข้ามซ้ำ ${localUpsert.deduplicatedCount} [Local Device Only${reason ? `: ${reason}` : ''}]`,
        severity: 'INFO',
      });
      return {
        ok: true,
        pmSchedules: localUpsert.merged,
        createdCount: localUpsert.insertedCount,
        updatedCount: localUpsert.updatedCount,
        deduplicatedCount: localUpsert.deduplicatedCount,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
      };
    };

    const isOffline =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !this.authToken ||
      isLocalFallbackAuthToken(this.authToken);
    if (isOffline) {
      return runLocalFallback('offline');
    }

    const res = await safeFetchJson<{
      ok?: boolean;
      pmSchedules?: PMSchedule[];
      createdCount?: number;
      updatedCount?: number;
      error?: string;
      forceLogout?: boolean;
    }>(this.endpoint('/api/pm/batch-import'), {
      method: 'POST',
      headers: this.buildHeaders(true),
      body: JSON.stringify({ items: validItems }),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });

    if (res.ok && res.data?.ok) {
      writeJsonStorage(
        this.storage,
        dedupStorageKey,
        Array.from(new Set([...existingKeys, ...localUpsert.appliedIdempotencyKeys])).slice(-2000)
      );
      await this.appendAuditEvent({
        actor,
        action: 'PM_BATCH_IMPORT_SERVER',
        targetType: 'SYSTEM',
        targetId: `PM-BATCH-${validItems.length}`,
        summary: `นำเข้าแผน PM เพิ่มใหม่ ${res.data.createdCount ?? localUpsert.insertedCount} / อัปเดต ${res.data.updatedCount ?? localUpsert.updatedCount} [Synced to Server/Worker]`,
        severity: 'INFO',
      });
      return {
        ok: true,
        pmSchedules: Array.isArray(res.data.pmSchedules) ? res.data.pmSchedules : localUpsert.merged,
        createdCount: res.data.createdCount ?? localUpsert.insertedCount,
        updatedCount: res.data.updatedCount ?? localUpsert.updatedCount,
        deduplicatedCount: localUpsert.deduplicatedCount,
        mode: 'SERVER_SYNCED',
        syncLabel: SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED,
      };
    }

    if (res.data?.forceLogout) {
      return {
        ok: false,
        pmSchedules: [...existingSchedules],
        createdCount: 0,
        updatedCount: 0,
        deduplicatedCount: 0,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        error: res.data.error || 'เซสชันหมดอายุ',
        forceLogout: true,
      };
    }

    if (!res.shouldFallbackLocal && res.status >= 400 && res.status < 500 && !res.isNonJson) {
      return {
        ok: false,
        pmSchedules: [...existingSchedules],
        createdCount: 0,
        updatedCount: 0,
        deduplicatedCount: 0,
        mode: 'LOCAL_DEVICE_ONLY',
        syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
        error: res.error || 'นำเข้าแผนบำรุงรักษาไม่สำเร็จ',
      };
    }

    return runLocalFallback(res.error);
  }
}

// ============================================================================
// PostgresCoreAdapter (Future-Ready Stub / Placeholder)
// ============================================================================

export interface PostgresCoreAdapterOptions {
  authToken: string;
  envMode?: CoreEnvMode;
  cacheTtlMs?: number;
  apiBaseUrl?: string;
  schema?: string;
  fetchImpl?: typeof fetch;
  /**
   * Set to true once /api/v2/pg/* PostgreSQL REST endpoints are deployed on backend.
   * Defaults to false (Stub mode) so accidental activation fails safely with clear guidance.
   */
  liveMode?: boolean;
}

export class PostgresCoreAdapter implements CoreDataAdapter {
  public readonly kind: CoreAdapterKind = 'POSTGRESQL';
  public readonly envMode: CoreEnvMode;
  public readonly cacheTtlMs: number;

  private readonly authToken: string;
  private readonly apiBaseUrl: string;
  private readonly schema: string;
  private readonly liveMode: boolean;
  private readonly fetchImpl: typeof fetch;
  private readonly cache: ClientTtlCache;

  constructor(options: PostgresCoreAdapterOptions) {
    this.authToken = options.authToken || '';
    this.envMode = options.envMode || 'DEV';
    this.cacheTtlMs = clampCacheTtlMs(options.cacheTtlMs);
    this.apiBaseUrl = (options.apiBaseUrl || '/api/v2/pg').replace(/\/+$/, '');
    this.schema = sanitizeUtf8Strict(options.schema || 'control_center').trim() || 'control_center';
    this.liveMode = Boolean(options.liveMode);
    this.fetchImpl = options.fetchImpl || globalThis.fetch.bind(globalThis);
    this.cache = new ClientTtlCache(this.cacheTtlMs);
  }

  private assertLiveOrThrow(operation: string): void {
    if (!this.liveMode) {
      throw new Error(
        `PostgresCoreAdapter (${operation}) อยู่ในโหมด Stub/Placeholder — เมื่อสร้างตารางและ API ${this.apiBaseUrl} บน PostgreSQL แล้ว ให้เปิด liveMode: true หรือตั้งค่า VITE_CORE_DATA_ADAPTER=POSTGRESQL`
      );
    }
  }

  private async pgRequest<T>(path: string, init?: RequestInit): Promise<T> {
    this.assertLiveOrThrow(path);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Core-Env': this.envMode,
      'X-Pg-Schema': this.schema,
    };
    if (this.authToken) {
      headers.Authorization = `Bearer ${this.authToken}`;
    }
    const res = await safeFetchJson<T & { error?: string }>(`${this.apiBaseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      fetchImpl: this.fetchImpl,
    });
    if (!res.ok || !res.data) {
      throw new Error(res.error || `PostgreSQL API Error (HTTP ${res.status})`);
    }
    return res.data;
  }

  public getConnectorDescriptor(): ConnectorDescriptor {
    return {
      kind: 'POSTGRESQL',
      name: 'PostgreSQL Control Plane Adapter',
      status: this.liveMode ? 'CONNECTED' : 'STANDBY',
      endpointLabel: `${this.apiBaseUrl} (schema: ${this.schema})`,
      cacheTtlMs: this.cacheTtlMs,
      schemaVersion: 'v2.postgres-ready',
      migrationReady: true,
      envMode: this.envMode,
    };
  }

  public clearCache(prefix?: string): void {
    this.cache.invalidatePrefix(prefix);
  }

  public async listTenants(options?: { forceRefresh?: boolean }): Promise<TenantsQueryResult> {
    const res = await this.cache.getOrFetch(
      `pg:tenants:${this.envMode}`,
      () => this.pgRequest<{ tenants: OwnerTenantRecord[]; hasEnvOwnerKey: boolean }>('/tenants'),
      Boolean(options?.forceRefresh)
    );
    return {
      tenants: res.value.tenants,
      hasEnvOwnerKey: res.value.hasEnvOwnerKey,
      cachedAt: res.cachedAt,
      fromCache: res.fromCache,
    };
  }

  public async createTenant(
    input: { label: string; gasWebAppUrl: string; notes?: string },
    actor: AuditActor
  ): Promise<{ tenant: OwnerTenantRecord; tenants: OwnerTenantRecord[] }> {
    const payload = sanitizeOutboundRecord({ ...input, actor }, 300);
    this.cache.invalidatePrefix('pg:tenants:');
    return this.pgRequest('/tenants', { method: 'POST', body: JSON.stringify(payload) });
  }

  public async deleteTenant(
    tenantId: string,
    tenantLabel: string,
    actor: AuditActor
  ): Promise<{ tenants: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    this.cache.invalidatePrefix('pg:tenants:');
    return this.pgRequest(`/tenants/${encodeURIComponent(safeId)}`, {
      method: 'DELETE',
      body: JSON.stringify(sanitizeOutboundRecord({ tenantLabel, actor })),
    });
  }

  public async syncTenant(
    tenantId: string,
    ownerKey?: string
  ): Promise<{ tenant: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    this.cache.invalidatePrefix('pg:tenants:');
    return this.pgRequest(`/tenants/${encodeURIComponent(safeId)}/sync`, {
      method: 'POST',
      body: JSON.stringify({ ownerKey }),
    });
  }

  public async updateTenantControl(
    tenant: OwnerTenantRecord,
    patch: TenantControlPatch,
    actor: AuditActor
  ): Promise<{ tenant?: OwnerTenantRecord; tenants?: OwnerTenantRecord[] }> {
    const safeId = sanitizeUtf8Strict(tenant.id).trim();
    this.cache.invalidatePrefix('pg:tenants:');
    return this.pgRequest(`/tenants/${encodeURIComponent(safeId)}/control`, {
      method: 'PATCH',
      body: JSON.stringify(sanitizeOutboundRecord({ ...patch, actor })),
    });
  }

  public async getSubscriptionSnapshot(options?: {
    forceRefresh?: boolean;
  }): Promise<{ entitlement: SubscriptionEntitlement | null; invoices: SubscriptionInvoice[] }> {
    const res = await this.cache.getOrFetch(
      `pg:subscription:${this.envMode}`,
      () =>
        this.pgRequest<{
          entitlement: SubscriptionEntitlement | null;
          invoices: SubscriptionInvoice[];
        }>('/subscription'),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async listAllTenantApps(
    tenants: OwnerTenantRecord[],
    options?: { forceRefresh?: boolean }
  ): Promise<Record<string, TenantAppState>> {
    const ids = tenants.map((t) => sanitizeUtf8Strict(t.id)).join(',');
    const res = await this.cache.getOrFetch(
      `pg:tenant_apps:${this.envMode}:${ids}`,
      () => this.pgRequest<Record<string, TenantAppState>>(`/tenant-apps?ids=${encodeURIComponent(ids)}`),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async getTenantApps(
    tenantId: string,
    options?: { forceRefresh?: boolean }
  ): Promise<TenantAppState> {
    const safeId = sanitizeUtf8Strict(tenantId).trim();
    const res = await this.cache.getOrFetch(
      `pg:tenant_apps:${this.envMode}:${safeId}`,
      () => this.pgRequest<TenantAppState>(`/tenants/${encodeURIComponent(safeId)}/apps`),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async setTenantAppFlag(
    params: {
      tenant: OwnerTenantRecord;
      appKey: SubAppKey;
      enabled: boolean;
      ownerKey?: string;
    },
    actor: AuditActor
  ): Promise<TenantAppState> {
    const safeId = sanitizeUtf8Strict(params.tenant.id).trim();
    this.cache.invalidatePrefix('pg:tenant_apps:');
    return this.pgRequest(`/tenants/${encodeURIComponent(safeId)}/apps/${params.appKey}`, {
      method: 'PUT',
      body: JSON.stringify(sanitizeOutboundRecord({ enabled: params.enabled, actor })),
    });
  }

  public async listUsers(options?: {
    forceRefresh?: boolean;
  }): Promise<{ users: ControlCenterUser[]; fromCache: boolean }> {
    const res = await this.cache.getOrFetch(
      `pg:users:${this.envMode}`,
      () => this.pgRequest<{ users: ControlCenterUser[] }>('/users'),
      Boolean(options?.forceRefresh)
    );
    return { users: res.value.users, fromCache: res.fromCache };
  }

  public async createUser(
    input: {
      name: string;
      pin?: string;
      createWithoutPin?: boolean;
      role: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser> {
    this.cache.invalidatePrefix('pg:users:');
    return this.pgRequest('/users', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor })),
    });
  }

  public async updateUserRoleAndStatus(
    userId: string,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlCenterUser> {
    const safeId = sanitizeUtf8Strict(userId).trim();
    this.cache.invalidatePrefix('pg:users:');
    return this.pgRequest(`/users/${encodeURIComponent(safeId)}`, {
      method: 'PATCH',
      body: JSON.stringify(sanitizeOutboundRecord({ ...patch, actor })),
    });
  }

  public async listPinResetRequests(options?: {
    forceRefresh?: boolean;
  }): Promise<PinResetRequestRecord[]> {
    const res = await this.cache.getOrFetch(
      `pg:pin_reset_reqs:${this.envMode}`,
      () => this.pgRequest<{ requests: PinResetRequestRecord[] }>('/users/pin-reset-requests'),
      Boolean(options?.forceRefresh)
    );
    return res.value.requests;
  }

  public async submitPinResetRequest(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetDepartment?: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord> {
    this.cache.invalidatePrefix('pg:pin_reset_reqs:');
    return this.pgRequest('/users/pin-reset-requests', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor })),
    });
  }

  public async issueTemporaryResetPin(
    input: {
      targetUserId: string;
      targetUserName: string;
      targetRole?: string;
      reason: string;
      tempPin?: string;
      requestId?: string;
    },
    actor: AuditActor
  ): Promise<{
    temporaryPin: string;
    expiresAt: string;
    ttlMinutes: number;
    syncedToBackend: boolean;
  }> {
    this.cache.invalidatePrefix('pg:users:');
    this.cache.invalidatePrefix('pg:pin_reset_reqs:');
    return this.pgRequest(
      `/users/${encodeURIComponent(sanitizeUtf8Strict(input.targetUserId).trim())}/temporary-pin`,
      {
        method: 'POST',
        body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor })),
      }
    );
  }

  public async rejectPinResetRequest(
    input: {
      requestId: string;
      reason: string;
    },
    actor: AuditActor
  ): Promise<PinResetRequestRecord> {
    this.cache.invalidatePrefix('pg:pin_reset_reqs:');
    return this.pgRequest(
      `/users/pin-reset-requests/${encodeURIComponent(sanitizeUtf8Strict(input.requestId).trim())}/reject`,
      {
        method: 'POST',
        body: JSON.stringify(sanitizeOutboundRecord({ reason: input.reason, actor })),
      }
    );
  }

  public async recordPersonalPinChangeAudit(
    input: {
      targetUserId: string;
      targetUserName: string;
      syncMode: PinSyncMode;
      clearedTemporaryPin?: boolean;
      reason?: string;
    },
    actor: AuditActor
  ): Promise<ControlAuditEvent> {
    return this.appendAuditEvent({
      actor,
      action: input.clearedTemporaryPin ? 'PIN_TEMP_REPLACED_SELF' : 'PIN_CHANGE_SELF',
      targetType: 'USER',
      targetId: input.targetUserId,
      targetUserName: input.targetUserName,
      reason: input.reason,
      summary: `เปลี่ยนรหัส PIN ส่วนตัว (${input.syncMode})`,
      after: `pinStatus=SET, syncMode=${input.syncMode}`,
      severity: 'INFO',
    });
  }

  public async getSystemHealth(
    _tenants?: OwnerTenantRecord[],
    options?: { forceRefresh?: boolean }
  ): Promise<SystemHealthSnapshot> {
    const res = await this.cache.getOrFetch(
      `pg:health:${this.envMode}`,
      () => this.pgRequest<SystemHealthSnapshot>('/health'),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async pingConnector(): Promise<ConnectorPingResult> {
    const started = Date.now();
    if (!this.liveMode) {
      return {
        ok: false,
        connectorKind: 'POSTGRESQL',
        envMode: this.envMode,
        latencyMs: 0,
        checkedAt: new Date().toISOString(),
        endpoint: this.apiBaseUrl,
        message: 'PostgreSQL Adapter อยู่ในโหมด Standby/Stub (ยังไม่ได้เปิดใช้งาน Backend /api/v2/pg)',
      };
    }
    try {
      await this.pgRequest('/health/ping');
      return {
        ok: true,
        connectorKind: 'POSTGRESQL',
        envMode: this.envMode,
        latencyMs: Math.max(1, Date.now() - started),
        checkedAt: new Date().toISOString(),
        endpoint: `${this.apiBaseUrl}/health/ping`,
        message: 'เชื่อมต่อ PostgreSQL Control Plane สำเร็จ',
      };
    } catch (err) {
      return {
        ok: false,
        connectorKind: 'POSTGRESQL',
        envMode: this.envMode,
        latencyMs: Math.max(1, Date.now() - started),
        checkedAt: new Date().toISOString(),
        endpoint: `${this.apiBaseUrl}/health/ping`,
        message: err instanceof Error ? err.message : 'Ping PostgreSQL ไม่สำเร็จ',
      };
    }
  }

  public async buildExportSnapshot(
    tenants: OwnerTenantRecord[]
  ): Promise<ControlCenterExportPayload> {
    const [tenantApps, usersRes, health, auditRes] = await Promise.all([
      this.listAllTenantApps(tenants),
      this.listUsers(),
      this.getSystemHealth(tenants),
      this.listAuditLogs({ limit: 500 }),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      envMode: this.envMode,
      connector: this.getConnectorDescriptor(),
      tenants,
      tenantApps,
      users: usersRes.users.map(({ hasPin: _omit, ...rest }) => rest),
      systemHealth: health,
      auditLogs: auditRes.logs,
    };
  }

  public async listAuditLogs(options?: {
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ logs: ControlAuditEvent[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const res = await this.cache.getOrFetch(
      `pg:audit:${this.envMode}:${limit}`,
      () => this.pgRequest<{ logs: ControlAuditEvent[] }>(`/audit-logs?limit=${limit}`),
      Boolean(options?.forceRefresh)
    );
    return { logs: res.value.logs, fromCache: res.fromCache };
  }

  public async appendAuditEvent(input: ControlAuditInput): Promise<ControlAuditEvent> {
    this.cache.invalidatePrefix('pg:audit:');
    return this.pgRequest('/audit-logs', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, envMode: this.envMode })),
    });
  }

  // --------------------------------------------------------------------------
  // 6. Operational Field Safety & Work Order Workflow (PostgreSQL Stub Contract)
  // --------------------------------------------------------------------------

  public async getMandatoryLotoPolicy(options?: {
    forceRefresh?: boolean;
  }): Promise<MandatoryLotoPolicy> {
    const res = await this.cache.getOrFetch(
      `pg:loto_policy:${this.envMode}`,
      () => this.pgRequest<MandatoryLotoPolicy>('/safety/loto-policy'),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async saveMandatoryLotoPolicy(
    equipmentTypes: string[],
    actor: AuditActor
  ): Promise<MandatoryLotoPolicy> {
    this.cache.invalidatePrefix('pg:loto_policy:');
    return this.pgRequest('/safety/loto-policy', {
      method: 'PUT',
      body: JSON.stringify(sanitizeOutboundRecord({ equipmentTypes, actor })),
    });
  }

  public async listWorkOrderWorkflows(options?: {
    forceRefresh?: boolean;
  }): Promise<Record<string, WorkOrderWorkflowOverlay>> {
    const res = await this.cache.getOrFetch(
      `pg:wo_workflows:${this.envMode}`,
      () => this.pgRequest<Record<string, WorkOrderWorkflowOverlay>>('/work-orders/workflows'),
      Boolean(options?.forceRefresh)
    );
    return res.value;
  }

  public async saveWorkOrderWorkflow(
    overlay: Omit<WorkOrderWorkflowOverlay, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<WorkOrderWorkflowOverlay> {
    const safeJobId = sanitizeUtf8Strict(overlay.jobId).trim();
    this.cache.invalidatePrefix('pg:wo_workflows:');
    return this.pgRequest(`/work-orders/${encodeURIComponent(safeJobId)}/workflow`, {
      method: 'PUT',
      body: JSON.stringify(sanitizeOutboundRecord({ ...overlay, actor, idempotencyKey }, 2000)),
    });
  }

  public async listSafetyMeasurementLogs(options?: {
    jobId?: string;
    assetId?: string;
    recordType?: SafetyMeasurementRecordType;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: SafetyMeasurementLogRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const params = new URLSearchParams({ limit: String(limit) });
    if (options?.jobId) params.set('jobId', sanitizeUtf8Strict(options.jobId));
    if (options?.assetId) params.set('assetId', sanitizeUtf8Strict(options.assetId));
    if (options?.recordType) params.set('recordType', options.recordType);
    const res = await this.cache.getOrFetch(
      `pg:safety_logs:${this.envMode}:${params.toString()}`,
      () =>
        this.pgRequest<{ records: SafetyMeasurementLogRecord[] }>(
          `/safety/measurements-log?${params.toString()}`
        ),
      Boolean(options?.forceRefresh)
    );
    return { records: res.value.records, fromCache: res.fromCache };
  }

  public async appendSafetyMeasurementLog(
    input: AppendSafetyMeasurementInput,
    actor: AuditActor
  ): Promise<SafetyMeasurementLogRecord> {
    this.cache.invalidatePrefix('pg:safety_logs:');
    return this.pgRequest('/safety/measurements-log', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  // --------------------------------------------------------------------------
  // 7. Phase 2: Measurements & Asset Registry (PostgreSQL Stub Contract)
  // --------------------------------------------------------------------------

  public async listEngineeringMeasurements(options?: {
    assetId?: string;
    jobId?: string;
    group?: MeasurementGroupId;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ entries: EngineeringMeasurementEntry[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const params = new URLSearchParams({ limit: String(limit) });
    if (options?.assetId) params.set('assetId', sanitizeUtf8Strict(options.assetId));
    if (options?.jobId) params.set('jobId', sanitizeUtf8Strict(options.jobId));
    if (options?.group) params.set('group', options.group);
    const res = await this.cache.getOrFetch(
      `pg:measurements:${this.envMode}:${params.toString()}`,
      () =>
        this.pgRequest<{ entries: EngineeringMeasurementEntry[] }>(
          `/engineering/measurements?${params.toString()}`
        ),
      Boolean(options?.forceRefresh)
    );
    return { entries: res.value.entries, fromCache: res.fromCache };
  }

  public async recordEngineeringMeasurement(
    input: Omit<EngineeringMeasurementEntry, 'id' | 'status' | 'recordedAt' | 'recordedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<EngineeringMeasurementEntry> {
    this.cache.invalidatePrefix('pg:measurements:');
    return this.pgRequest('/engineering/measurements', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor, idempotencyKey }, 2000)),
    });
  }

  public async listAssetRegistry(options?: {
    forceRefresh?: boolean;
  }): Promise<{ profiles: Record<string, AssetRegistryProfile>; fromCache: boolean }> {
    const res = await this.cache.getOrFetch(
      `pg:assets_registry:${this.envMode}`,
      () => this.pgRequest<{ profiles: Record<string, AssetRegistryProfile> }>('/assets/registry'),
      Boolean(options?.forceRefresh)
    );
    return { profiles: res.value.profiles, fromCache: res.fromCache };
  }

  public async upsertAssetRegistryProfile(
    profile: Omit<AssetRegistryProfile, 'syncVersion' | 'updatedAt' | 'updatedBy'>,
    actor: AuditActor,
    idempotencyKey?: string
  ): Promise<AssetRegistryProfile> {
    const safeAssetId = sanitizeUtf8Strict(profile.assetId || profile.code).trim();
    this.cache.invalidatePrefix('pg:assets_registry:');
    return this.pgRequest(`/assets/registry/${encodeURIComponent(safeAssetId)}`, {
      method: 'PUT',
      body: JSON.stringify(sanitizeOutboundRecord({ ...profile, actor, idempotencyKey }, 2000)),
    });
  }

  // --------------------------------------------------------------------------
  // 8. Phase 3: Inventory Dedup (PostgreSQL Stub Contract)
  // --------------------------------------------------------------------------

  public async listInventoryMovements(options?: {
    jobId?: string;
    sku?: string;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ movements: InventoryMovementRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const params = new URLSearchParams({ limit: String(limit) });
    if (options?.jobId) params.set('jobId', sanitizeUtf8Strict(options.jobId));
    if (options?.sku) params.set('sku', sanitizeUtf8Strict(options.sku));
    const res = await this.cache.getOrFetch(
      `pg:inv_movements:${this.envMode}:${params.toString()}`,
      () =>
        this.pgRequest<{ movements: InventoryMovementRecord[] }>(
          `/inventory/movements?${params.toString()}`
        ),
      Boolean(options?.forceRefresh)
    );
    return { movements: res.value.movements, fromCache: res.fromCache };
  }

  public async recordInventoryMovement(
    input: InventoryMovementInput,
    actor: AuditActor
  ): Promise<{ movement: InventoryMovementRecord; deduplicated: boolean }> {
    this.cache.invalidatePrefix('pg:inv_movements:');
    return this.pgRequest('/inventory/movements', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  public async upsertStockProduct(
    input: UpsertStockProductInput,
    actor: AuditActor
  ): Promise<UpsertStockProductResult> {
    this.cache.invalidatePrefix('pg:inv_movements:');
    return this.pgRequest('/inventory/products', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  // --------------------------------------------------------------------------
  // 9. Tool Requisition (PostgreSQL Stub Contract)
  // --------------------------------------------------------------------------

  public async listToolRequisitions(options?: {
    jobOrBuilding?: string;
    status?: ToolRequisitionStatus;
    forceRefresh?: boolean;
    limit?: number;
  }): Promise<{ records: ToolRequisitionRecord[]; fromCache: boolean }> {
    const limit = Math.min(500, Math.max(1, Number(options?.limit) || 200));
    const params = new URLSearchParams({ limit: String(limit) });
    if (options?.jobOrBuilding) {
      params.set('jobOrBuilding', sanitizeUtf8Strict(options.jobOrBuilding));
    }
    if (options?.status) params.set('status', options.status);
    const res = await this.cache.getOrFetch(
      `pg:tool_reqs:${this.envMode}:${params.toString()}`,
      () =>
        this.pgRequest<{ records: ToolRequisitionRecord[] }>(
          `/safety/tool-requisitions?${params.toString()}`
        ),
      Boolean(options?.forceRefresh)
    );
    return { records: res.value.records, fromCache: res.fromCache };
  }

  public async createToolRequisition(
    input: ToolRequisitionInput,
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }> {
    this.cache.invalidatePrefix('pg:tool_reqs:');
    return this.pgRequest('/safety/tool-requisitions', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  public async markToolRequisitionReturned(
    input: {
      requisitionId: string;
      returnNote?: string;
      idempotencyKey?: string;
    },
    actor: AuditActor
  ): Promise<{ record: ToolRequisitionRecord; deduplicated: boolean }> {
    const safeId = sanitizeUtf8Strict(input.requisitionId).trim();
    this.cache.invalidatePrefix('pg:tool_reqs:');
    return this.pgRequest(`/safety/tool-requisitions/${encodeURIComponent(safeId)}/return`, {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  public async submitRepairTicket(
    input: SubmitRepairTicketInput,
    actor: AuditActor
  ): Promise<SubmitRepairTicketResult> {
    return this.pgRequest('/repairs', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ ...input, actor }, 2000)),
    });
  }

  public async claimRepairTicket(
    input: ClaimRepairTicketInput,
    actor: AuditActor
  ): Promise<ClaimRepairTicketResult> {
    if (!canClaimRepairJob(input.actorUser)) {
      throw new Error(
        'ไม่มีสิทธิ์รับงาน (อนุญาตเฉพาะสตาฟแผนกช่าง หัวหน้าช่าง และรองหัวหน้าช่างเท่านั้น)'
      );
    }
    const safeId = sanitizeUtf8Strict(input.ticketId).trim();
    return this.pgRequest(`/repairs/${encodeURIComponent(safeId)}/claim`, {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ actor }, 2000)),
    });
  }

  public async saveShiftRosterBatch(
    items: ImportedShiftRosterItem[],
    actor: AuditActor
  ): Promise<SaveShiftRosterBatchResult> {
    return this.pgRequest('/shift-rosters/batch', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ items, actor }, 2000)),
    });
  }

  public async batchImportPmSchedules(
    items: ImportedPmScheduleItem[],
    _existingSchedules: readonly PMSchedule[],
    actor: AuditActor
  ): Promise<BatchImportPmSchedulesResult> {
    return this.pgRequest('/pm/batch-import', {
      method: 'POST',
      body: JSON.stringify(sanitizeOutboundRecord({ items, actor }, 2000)),
    });
  }
}

// ============================================================================
// Adapter Factory (Single Swap Point from Google Sheets -> PostgreSQL)
// ============================================================================

export function resolveCoreAdapterKind(override?: CoreAdapterKind): CoreAdapterKind {
  if (override === 'GOOGLE_SHEETS' || override === 'POSTGRESQL') {
    return override;
  }
  const envKind = readViteEnv('VITE_CORE_DATA_ADAPTER').toUpperCase();
  if (envKind === 'POSTGRESQL' || envKind === 'POSTGRES' || envKind === 'PG') {
    return 'POSTGRESQL';
  }
  return 'GOOGLE_SHEETS';
}

export interface CreateCoreDataAdapterOptions {
  kind?: CoreAdapterKind;
  authToken: string;
  envMode?: CoreEnvMode;
  cacheTtlMs?: number;
  apiBaseUrl?: string;
  postgresLiveMode?: boolean;
  postgresSchema?: string;
  fetchImpl?: typeof fetch;
  storage?: KeyValueStorage;
  nowFn?: () => number;
}

export function createCoreDataAdapter(options: CreateCoreDataAdapterOptions): CoreDataAdapter {
  const kind = resolveCoreAdapterKind(options.kind);
  if (kind === 'POSTGRESQL') {
    return new PostgresCoreAdapter({
      authToken: options.authToken,
      envMode: options.envMode,
      cacheTtlMs: options.cacheTtlMs,
      apiBaseUrl: options.apiBaseUrl,
      schema: options.postgresSchema,
      liveMode: options.postgresLiveMode ?? readViteEnv('VITE_PG_ADAPTER_LIVE') === 'true',
      fetchImpl: options.fetchImpl,
    });
  }
  return new SheetsCoreAdapter({
    authToken: options.authToken,
    envMode: options.envMode,
    cacheTtlMs: options.cacheTtlMs,
    apiBaseUrl: options.apiBaseUrl,
    fetchImpl: options.fetchImpl,
    storage: options.storage,
    nowFn: options.nowFn,
  });
}
