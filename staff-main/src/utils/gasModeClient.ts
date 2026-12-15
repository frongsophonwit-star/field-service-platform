import { ALL_APP_PERMISSIONS, type AppPermissionKey, type AppUser } from '../types';
import {
  SHA256_HEX_REGEX,
  createUnifiedAdminUser,
  isValidStaffPin,
  sha256Hex,
  verifyUnifiedAdminPin,
} from './pinSecurity';
import { sanitizeSheetRecord } from './sheetSanitizer';

export { isValidStaffPin };

export type GasMode = 'PROD' | 'DEV';

export const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbyOASAu9uxiIWYXculDrdzh8gfrtJ59U0Z6dh5C-TOjUg-4LW_2YqRIznECITRQEW9eIg/exec';

export interface GasModeConfig {
  envMode: GasMode;
  tenantId: string;
  gasUrl: string;
  gasApiKey: string;
}

export interface GasModeClient {
  config: GasModeConfig;
  getHealth(): Promise<unknown>;
  appendLog(
    sheet: '05_attendance_log' | '08_audit_log',
    eventId: string,
    record: Record<string, unknown>
  ): Promise<unknown>;
}

export const GAS_ENV_MODE_STORAGE_KEY = 'field_service_gas_env_mode_v1';

export const GAS_MODE_STORAGE_KEYS: Record<GasMode, string> = {
  PROD: 'field_service_gas_prod_config_v1',
  DEV: 'field_service_gas_dev_config_v1',
};

const ENV_KEYS: Record<
  GasMode,
  { tenantId: string; gasUrl: string; gasApiKey: string }
> = {
  PROD: {
    tenantId: 'VITE_GAS_PROD_TENANT_ID',
    gasUrl: 'VITE_GAS_PROD_URL',
    gasApiKey: 'VITE_GAS_PROD_API_KEY',
  },
  DEV: {
    tenantId: 'VITE_GAS_DEV_TENANT_ID',
    gasUrl: 'VITE_GAS_DEV_URL',
    gasApiKey: 'VITE_GAS_DEV_API_KEY',
  },
};

function normalizeMode(value: unknown): GasMode | null {
  const normalized = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return normalized === 'PROD' || normalized === 'DEV' ? normalized : null;
}

function readEnv(key: string): string {
  const env = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env;
  const value = env?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readStoredConfig(mode: GasMode, storage: Storage): Partial<GasModeConfig> {
  const raw = storage.getItem(GAS_MODE_STORAGE_KEYS[mode]);
  if (!raw) return {};
  let parsed: Partial<GasModeConfig>;
  try {
    parsed = JSON.parse(raw) as Partial<GasModeConfig>;
  } catch {
    return {};
  }
  const storedMode = normalizeMode(parsed.envMode);
  if (parsed.envMode !== undefined && storedMode !== mode) {
    throw new Error(`${GAS_MODE_STORAGE_KEYS[mode]} มี envMode ไม่ตรงกับโหมด ${mode}`);
  }
  return parsed;
}

export function getActiveGasMode(storage: Storage = window.localStorage): GasMode {
  const stored = storage.getItem(GAS_ENV_MODE_STORAGE_KEY);
  const candidate = stored || readEnv('VITE_GAS_ENV_MODE') || 'PROD';
  const mode = normalizeMode(candidate);
  if (!mode) {
    throw new Error('envMode ต้องเป็น PROD หรือ DEV');
  }
  return mode;
}

export function readGasModeConfig(
  mode: GasMode,
  storage: Storage = window.localStorage
): GasModeConfig {
  const stored = readStoredConfig(mode, storage);
  const envKeys = ENV_KEYS[mode];
  const fallbackGasUrl = mode === 'PROD' ? DEFAULT_GAS_URL : '';
  return {
    envMode: mode,
    tenantId: (stored.tenantId || readEnv(envKeys.tenantId)).trim(),
    gasUrl: (stored.gasUrl || readEnv(envKeys.gasUrl) || fallbackGasUrl).trim(),
    gasApiKey: (stored.gasApiKey || readEnv(envKeys.gasApiKey)).trim(),
  };
}

export function getEffectiveGasUrl(
  mode?: GasMode,
  storage?: Storage
): string {
  const resolvedStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!resolvedStorage) {
    return DEFAULT_GAS_URL;
  }
  const activeMode = mode ?? getActiveGasMode(resolvedStorage);
  const config = readGasModeConfig(activeMode, resolvedStorage);
  return config.gasUrl || DEFAULT_GAS_URL;
}

export interface GasRbacUserRecord {
  id: string;
  employeeId?: string;
  name: string;
  accessRole: 'Admin' | 'Staff';
  active: boolean;
  permissions: AppPermissionKey[];
  pin: string;
  departmentCode?: string;
  updatedAt: string;
}

const VALID_PERMISSION_SET = new Set<string>(ALL_APP_PERMISSIONS);

function parsePermissionsField(raw: unknown, accessRole: 'Admin' | 'Staff'): AppPermissionKey[] {
  if (accessRole === 'Admin') {
    return [...ALL_APP_PERMISSIONS];
  }
  let list: string[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((item) => String(item || '').trim());
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (Array.isArray(parsed)) {
          list = parsed.map((item) => String(item || '').trim());
        }
      } catch {
        list = [];
      }
    } else if (trimmed) {
      list = trimmed.split(',').map((item) => item.trim());
    }
  }
  const filtered = list.filter((p): p is AppPermissionKey => VALID_PERMISSION_SET.has(p));
  return filtered.length > 0 ? filtered : ['home', 'staff', 'form', 'portal'];
}

function normalizeGasRbacRow(raw: unknown): GasRbacUserRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const pin = String(row.pin ?? row.passcode ?? row.login_pin ?? row.loginPin ?? '').trim();
  const id = String(row.id ?? row.staff_id ?? row.staffId ?? row.userId ?? '').trim();
  const name = String(row.name ?? row.full_name ?? row.fullName ?? '').trim();
  if (!pin || (!id && !name)) return null;

  const roleRaw = String(row.accessRole ?? row.role ?? '').trim().toUpperCase();
  const accessRole: 'Admin' | 'Staff' =
    roleRaw === 'ADMIN' || roleRaw === 'PRESIDENT' || id === 'USR-ADMIN' ? 'Admin' : 'Staff';
  const statusRaw = String(row.status ?? '').trim().toUpperCase();
  const active =
    row.active === false ||
    String(row.active ?? '').trim().toLowerCase() === 'false' ||
    statusRaw === 'INACTIVE' ||
    statusRaw === 'LOCKED' ||
    statusRaw === 'SUSPENDED'
      ? false
      : true;
  const permissions = parsePermissionsField(
    row.permissions ?? row.allowed_tabs_json ?? row.allowedTabs,
    accessRole
  );
  const nowIso = new Date().toISOString();

  return {
    id: id || `USR-${name.replace(/\s+/g, '-')}`,
    employeeId: String(row.employeeId ?? row.employee_id ?? '').trim() || undefined,
    name: name || id,
    accessRole,
    active,
    permissions,
    pin,
    departmentCode: String(row.departmentCode ?? row.department_code ?? '').trim() || undefined,
    updatedAt: String(row.updatedAt ?? row.updated_at ?? '').trim() || nowIso,
  };
}

export async function fetchStaffRbacFromGas(
  gasUrl?: string,
  fetchImpl: typeof fetch = fetch
): Promise<GasRbacUserRecord[]> {
  const baseUrl = (gasUrl || getEffectiveGasUrl('PROD')).trim() || DEFAULT_GAS_URL;
  const url = new URL(baseUrl);
  url.searchParams.set('action', 'get_users');
  url.searchParams.set('sheet', '01_staff_rbac');

  const response = await fetchImpl(url.toString(), {
    method: 'GET',
    cache: 'no-store',
  });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json().catch(() => null)) as
    | { users?: unknown[]; rows?: unknown[]; data?: unknown[] }
    | unknown[]
    | null;
  if (!payload) return [];

  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(payload.users)
      ? payload.users
      : Array.isArray(payload.rows)
        ? payload.rows
        : Array.isArray(payload.data)
          ? payload.data
          : [];

  return rawList
    .map(normalizeGasRbacRow)
    .filter((u): u is GasRbacUserRecord => u !== null);
}

export async function verifyPinAgainstGasRbac(
  pin: string,
  gasUrl?: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: true; user: AppUser } | { ok: false; error: string }> {
  const cleaned = String(pin || '').replace(/\D/g, '').trim();
  if (!isValidStaffPin(cleaned)) {
    return { ok: false, error: 'กรุณากรอกรหัส PIN ตัวเลข 6 หลัก' };
  }

  const inputHash = await sha256Hex(cleaned);
  const isUnifiedAdmin = await verifyUnifiedAdminPin(cleaned);

  let users: GasRbacUserRecord[] = [];
  try {
    users = await fetchStaffRbacFromGas(gasUrl, fetchImpl);
  } catch {
    users = [];
  }

  if (users.length === 0) {
    if (isUnifiedAdmin) {
      return { ok: true, user: createUnifiedAdminUser() };
    }
    return { ok: false, error: 'ไม่พบรายชื่อผู้ใช้งานจากฐานข้อมูลคลาวด์ (01_staff_rbac)' };
  }

  const matched = users.find((u) => {
    const storedPin = String(u.pin || '').trim();
    if (SHA256_HEX_REGEX.test(storedPin)) {
      return storedPin.toLowerCase() === inputHash;
    }
    if (storedPin === cleaned) {
      return true;
    }
    if ((u.id === 'USR-ADMIN' || u.accessRole === 'Admin') && isUnifiedAdmin) {
      return true;
    }
    return false;
  });

  if (!matched) {
    if (isUnifiedAdmin) {
      return { ok: true, user: createUnifiedAdminUser() };
    }
    return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง' };
  }
  if (!matched.active) {
    return { ok: false, error: 'บัญชีนี้ถูกระงับสิทธิ์การเข้าใช้งาน กรุณาติดต่อ Admin' };
  }

  const appUser: AppUser = {
    id: matched.id,
    name: matched.name,
    accessRole: matched.accessRole,
    active: matched.active,
    permissions: matched.permissions,
    hasPin: true,
    createdAt: matched.updatedAt,
    updatedAt: matched.updatedAt,
  };
  return { ok: true, user: appUser };
}

export function saveGasModeConfig(
  mode: GasMode,
  config: GasModeConfig,
  storage: Storage = window.localStorage
): void {
  if (config.envMode !== mode) {
    throw new Error(`config envMode ไม่ตรงกับโหมด ${mode}`);
  }
  storage.setItem(GAS_MODE_STORAGE_KEYS[mode], JSON.stringify(config));
  storage.setItem(GAS_ENV_MODE_STORAGE_KEY, mode);
}

export function assertProdTenantLock(config: GasModeConfig): void {
  if (config.envMode === 'PROD' && config.tenantId.trim() === 'org-main-dev') {
    throw new Error('ห้ามส่ง tenant org-main-dev ไปยังโหมด PROD');
  }
}

export function createGasModeClient(
  mode: GasMode,
  config: GasModeConfig = readGasModeConfig(mode)
): GasModeClient {
  if (config.envMode !== mode) {
    throw new Error(`GAS Client ${mode} รับ config ของโหมดอื่นไม่ได้`);
  }
  assertProdTenantLock(config);

  const request = async (action: 'health' | 'append', init?: RequestInit): Promise<unknown> => {
    assertProdTenantLock(config);
    if (!config.gasUrl) throw new Error(`ยังไม่ได้ตั้งค่า GAS URL สำหรับโหมด ${mode}`);
    if (!config.gasApiKey) throw new Error(`ยังไม่ได้ตั้งค่า GAS API Key สำหรับโหมด ${mode}`);

    const url = new URL(config.gasUrl);
    url.searchParams.set('action', action);
    const headers = new Headers(init?.headers);
    headers.set('X-GAS-API-Key', config.gasApiKey);
    const response = await fetch(url.toString(), { ...init, headers });
    const payload = await response.json();
    if (!response.ok) {
      const message =
        typeof payload === 'object' && payload !== null && 'error' in payload
          ? String(payload.error)
          : `GAS ${mode} ตอบกลับ ${response.status}`;
      throw new Error(message);
    }
    return payload;
  };

  return {
    config,
    getHealth: () => request('health', { method: 'GET' }),
    appendLog: (sheet, eventId, record) =>
      request('append', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'append',
          tenant_id: config.tenantId,
          sheet,
          event_id: eventId,
          record: sanitizeSheetRecord(record),
        }),
      }),
  };
}
