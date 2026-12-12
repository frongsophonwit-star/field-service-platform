import {
  type AppPermissionKey,
  type AppUser,
  type UserAccessRole,
} from '../types';
import {
  ORG_ROLE_POLICIES,
  resolveRolePolicy,
  type OrgRoleCode,
} from '../../../packages/contracts/src/org-rbac';
import { normalizeOperationalRole } from './orgRoleHelper';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from './safeHttp';
import { safeJsonParse, safeStorageGet, safeStorageSet } from './safeStorage';

export interface RemotePolicy {
  role: OrgRoleCode;
  departmentCode: string;
  allowedTabs: string[];
  temporaryPin?: string;
  expiresAt?: string;
  pinResetActive?: boolean;
  pinExpiresAt?: string;
}

export interface EmergencyPinResetResult {
  ok: boolean;
  temporaryPin?: string;
  error?: string;
}

const REMOTE_POLICY_STORAGE_KEY = 'staff_remote_policy_v1';

const LEGACY_ROLE_TO_ORG_ROLE: Record<UserAccessRole, OrgRoleCode> = {
  Admin: 'PRESIDENT',
  'Dept Head': 'CHIEF_ENG',
  Staff: 'TECH',
};

const ORG_TAB_TO_APP_PERMISSION: Partial<Record<string, AppPermissionKey>> = {
  dashboard: 'home',
  'work-orders': 'staff',
  pm: 'staff',
  shifts: 'staff',
  meters: 'staff',
  assets: 'staff',
  attendance: 'staff',
  'dispatch-calendar': 'staff',
  'cleaning-tasks': 'staff',
  supplies: 'strack',
  patrol: 'staff',
  'visitor-access': 'staff',
  incidents: 'staff',
  billing: 'summary',
  'meter-summary': 'summary',
  'ot-export': 'summary',
  'contracts-summary': 'summary',
  approvals: 'staff',
  'executive-kpi': 'summary',
  'approvals-high': 'summary',
  reports: 'summary',
  'audit-log': 'settings',
  'tenant-control': 'settings',
};

function normalizeOrgRole(value: unknown): OrgRoleCode | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.toUpperCase();
  if (normalized in ORG_ROLE_POLICIES) return normalized as OrgRoleCode;
  const legacy = trimmed as UserAccessRole;
  if (LEGACY_ROLE_TO_ORG_ROLE[legacy]) return LEGACY_ROLE_TO_ORG_ROLE[legacy];
  return normalizeOperationalRole({ role: trimmed });
}

function normalizePolicy(value: unknown): RemotePolicy | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as {
    role?: unknown;
    accessRole?: unknown;
    allowedTabs?: unknown;
    temporaryPin?: unknown;
    expiresAt?: unknown;
    pinResetActive?: unknown;
    pinExpiresAt?: unknown;
  };
  const role = normalizeOrgRole(raw.role) || normalizeOrgRole(raw.accessRole);
  if (!role) return null;
  const policySpec = resolveRolePolicy(role);
  const allowedTabs = policySpec.allowedTabs;
  const temporaryPin =
    typeof raw.temporaryPin === 'string' && /^\d{4,6}$/.test(raw.temporaryPin)
      ? raw.temporaryPin
      : undefined;
  const expiresAt =
    typeof raw.expiresAt === 'string' && !Number.isNaN(Date.parse(raw.expiresAt))
      ? raw.expiresAt
      : undefined;
  const pinResetActive =
      typeof raw.pinResetActive === 'boolean' ? raw.pinResetActive : undefined;
  const pinExpiresAt =
      typeof raw.pinExpiresAt === 'number'
        ? new Date(raw.pinExpiresAt).toISOString()
        : typeof raw.pinExpiresAt === 'string' && !Number.isNaN(Date.parse(raw.pinExpiresAt))
          ? raw.pinExpiresAt
          : undefined;
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null;
  return {
    role,
    departmentCode: policySpec.departmentCode,
    allowedTabs,
    temporaryPin,
    expiresAt,
    pinResetActive,
    pinExpiresAt,
  };
}

function readLocalPolicy(): RemotePolicy | null {
  const stored = safeStorageGet<unknown>(REMOTE_POLICY_STORAGE_KEY, null);
  return stored ? normalizePolicy(stored) : null;
}

function getQueryConfig(): { endpoint?: string; token?: string; policy?: RemotePolicy } {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const endpoint = params.get('remotePolicyEndpoint')?.trim() || undefined;
  const token = params.get('remotePolicyToken')?.trim() || undefined;
  const rawPolicy = params.get('remotePolicy');
  const parsedPolicy = rawPolicy ? safeJsonParse<unknown>(rawPolicy, null) : null;
  const policy = parsedPolicy ? (normalizePolicy(parsedPolicy) ?? undefined) : undefined;
  return { endpoint, token, policy };
}

export async function loadRemotePolicy(): Promise<RemotePolicy | null> {
  const query = getQueryConfig();
  if (query.policy) return query.policy;

  if (query.endpoint) {
    try {
      const res = await safeFetchJson<Record<string, unknown>>(query.endpoint, {
        headers: query.token ? { Authorization: `Bearer ${query.token}` } : undefined,
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      if (res.ok && res.data) {
        const responseData = res.data;
        const payload =
          responseData?.policy && typeof responseData.policy === 'object'
            ? {
                ...(responseData.policy as Record<string, unknown>),
                pinResetActive: responseData.pinResetActive,
                pinExpiresAt: responseData.pinExpiresAt,
              }
            : responseData;
        const policy = normalizePolicy(payload);
        if (policy) {
          safeStorageSet(REMOTE_POLICY_STORAGE_KEY, policy);
          return policy;
        }
      }
    } catch {
      // Fall through to local policy.
    }
  }
  return readLocalPolicy();
}

export function applyRemotePolicyToUser(
  user: AppUser,
  policy: RemotePolicy | null
): AppUser {
  if (!policy) return user;
  const accessRole: UserAccessRole =
    policy.role === 'PRESIDENT' || policy.role === 'MANAGER' || policy.role === 'VP'
      ? 'Admin'
      : policy.role === 'CHIEF_ENG'
        ? 'Dept Head'
        : 'Staff';
  const permissions = Array.from(
    new Set<AppPermissionKey>([
      ...policy.allowedTabs
        .map((tab) => ORG_TAB_TO_APP_PERMISSION[tab])
        .filter((tab): tab is AppPermissionKey => Boolean(tab)),
      'settings',
    ])
  );
  const pinExpiresMs = policy.pinExpiresAt ? Date.parse(policy.pinExpiresAt) : NaN;
  const hasActiveTempPin =
    Boolean(policy.pinResetActive) &&
    (!policy.pinExpiresAt || (Number.isFinite(pinExpiresMs) && pinExpiresMs > Date.now()));
  return {
    ...user,
    accessRole,
    orgRole: policy.role,
    permissions,
    mustChangePin: Boolean(user.mustChangePin || hasActiveTempPin),
    temporaryPinExpiresAt: user.temporaryPinExpiresAt || (hasActiveTempPin ? policy.pinExpiresAt : undefined),
    remotePolicyApplied: true,
  };
}

export async function requestEmergencyPinReset(): Promise<EmergencyPinResetResult> {
  const query = getQueryConfig();
  const endpoint = query.endpoint;
  const token = query.token;
  if (endpoint) {
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        temporaryPin?: string;
        pin?: string;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'emergency_pin_reset', adminId: 'EMP-ADMIN' }),
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      const data = res.data || {};
      const temporaryPin = data.temporaryPin || data.pin;
      if (res.ok && data.ok === true && temporaryPin && /^\d{4,6}$/.test(temporaryPin)) {
        return { ok: true, temporaryPin };
      }
      if (res.ok && data.ok === true) {
        return { ok: false, error: 'เซิร์ฟเวอร์ไม่ได้ส่ง PIN ชั่วคราว 4–6 หลักกลับมา' };
      }
      return { ok: false, error: data.error || res.error || 'กู้คืน PIN ไม่สำเร็จ' };
    } catch {
      // Fall through to local policy.
    }
  }

  const localPolicy = readLocalPolicy();
  if (localPolicy?.temporaryPin) {
    return { ok: true, temporaryPin: localPolicy.temporaryPin };
  }
  return {
    ok: false,
    error: 'ไม่พบ Endpoint หรือ PIN ชั่วคราวในเครื่อง กรุณาติดต่อเจ้าของระบบ',
  };
}
