import { sanitizeSheetRecord } from './sheetSanitizer';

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
  const value = import.meta.env[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readStoredConfig(mode: GasMode, storage: Storage): Partial<GasModeConfig> {
  const raw = storage.getItem(GAS_MODE_STORAGE_KEYS[mode]);
  if (!raw) return {};
  const parsed = JSON.parse(raw) as Partial<GasModeConfig>;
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
  storage: Storage = window.localStorage
): string {
  const activeMode = mode ?? getActiveGasMode(storage);
  const config = readGasModeConfig(activeMode, storage);
  return config.gasUrl || DEFAULT_GAS_URL;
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
