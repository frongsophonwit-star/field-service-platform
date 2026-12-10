import {
  ALL_APP_PERMISSIONS,
  type AppPermissionKey,
  type AppUser,
  type UserAccessRole,
} from '../types';

export interface RemotePolicy {
  role: UserAccessRole;
  allowedTabs: AppPermissionKey[];
  temporaryPin?: string;
  expiresAt?: string;
}

export interface EmergencyPinResetResult {
  ok: boolean;
  temporaryPin?: string;
  error?: string;
}

const REMOTE_POLICY_STORAGE_KEY = 'staff_remote_policy_v1';

function normalizeAllowedTabs(value: unknown): AppPermissionKey[] {
  if (!Array.isArray(value)) return [];
  return ALL_APP_PERMISSIONS.filter(
    (tab) => value.includes(tab)
  );
}

function normalizePolicy(value: unknown): RemotePolicy | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as {
    role?: unknown;
    accessRole?: unknown;
    allowedTabs?: unknown;
    temporaryPin?: unknown;
    expiresAt?: unknown;
  };
  const role =
    raw.role === 'Admin' || raw.role === 'Dept Head' || raw.role === 'Staff'
      ? raw.role
      : raw.accessRole === 'Admin' || raw.accessRole === 'Dept Head' || raw.accessRole === 'Staff'
        ? raw.accessRole
        : null;
  if (!role) return null;
  const allowedTabs = normalizeAllowedTabs(raw.allowedTabs);
  const temporaryPin =
    typeof raw.temporaryPin === 'string' && /^\d{4}$/.test(raw.temporaryPin)
      ? raw.temporaryPin
      : undefined;
  const expiresAt =
    typeof raw.expiresAt === 'string' && !Number.isNaN(Date.parse(raw.expiresAt))
      ? raw.expiresAt
      : undefined;
  if (expiresAt && Date.parse(expiresAt) <= Date.now()) return null;
  return { role, allowedTabs, temporaryPin, expiresAt };
}

function readLocalPolicy(): RemotePolicy | null {
  try {
    const raw = localStorage.getItem(REMOTE_POLICY_STORAGE_KEY);
    return raw ? normalizePolicy(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function getQueryConfig(): { endpoint?: string; token?: string; policy?: RemotePolicy } {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  const endpoint = params.get('remotePolicyEndpoint')?.trim() || undefined;
  const token = params.get('remotePolicyToken')?.trim() || undefined;
  const rawPolicy = params.get('remotePolicy');
  let policy: RemotePolicy | undefined;
  if (rawPolicy) {
    try {
      policy = normalizePolicy(JSON.parse(rawPolicy)) ?? undefined;
    } catch {
      policy = undefined;
    }
  }
  return { endpoint, token, policy };
}

export async function loadRemotePolicy(): Promise<RemotePolicy | null> {
  const query = getQueryConfig();
  if (query.policy) return query.policy;

  if (query.endpoint) {
    try {
      const response = await fetch(query.endpoint, {
        headers: query.token ? { Authorization: `Bearer ${query.token}` } : undefined,
      });
      if (response.ok) {
        const data = (await response.json()) as unknown;
        const policy = normalizePolicy(data);
        if (policy) {
          localStorage.setItem(REMOTE_POLICY_STORAGE_KEY, JSON.stringify(policy));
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
  return {
    ...user,
    accessRole: policy.role,
    permissions: policy.allowedTabs,
    remotePolicyApplied: true,
  };
}

export async function requestEmergencyPinReset(): Promise<EmergencyPinResetResult> {
  const query = getQueryConfig();
  const endpoint = query.endpoint;
  const token = query.token;
  if (endpoint) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ action: 'emergency_pin_reset', adminId: 'EMP-ADMIN' }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        temporaryPin?: string;
        pin?: string;
        error?: string;
      };
      const temporaryPin = data.temporaryPin || data.pin;
      if (response.ok && data.ok === true && temporaryPin && /^\d{4}$/.test(temporaryPin)) {
        return { ok: true, temporaryPin };
      }
      if (response.ok && data.ok === true) {
        return { ok: false, error: 'เซิร์ฟเวอร์ไม่ได้ส่ง PIN ชั่วคราว 4 หลักกลับมา' };
      }
      return { ok: false, error: data.error || 'กู้คืน PIN ไม่สำเร็จ' };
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
