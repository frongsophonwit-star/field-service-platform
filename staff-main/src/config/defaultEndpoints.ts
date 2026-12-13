/**
 * Default Production Endpoints & Resilient GAS URL Resolution
 * Ensures the app automatically recovers the default PROD Google Apps Script URL
 * after Clear Site Data or in Incognito windows when localStorage is empty.
 */

import { safeJsonParse, safeStorageSet } from '../utils/safeStorage';

export const GAS_WEBAPP_URL_STORAGE_KEY = 'techflow_gas_webapp_url_v1';
const GAS_PROD_CONFIG_STORAGE_KEY = 'field_service_gas_prod_config_v1';

const rawViteGasProdUrl =
  typeof import.meta !== 'undefined' &&
  import.meta.env &&
  typeof import.meta.env.VITE_GAS_PROD_URL === 'string'
    ? import.meta.env.VITE_GAS_PROD_URL
    : '';

export const DEFAULT_GAS_PROD_URL = (
  rawViteGasProdUrl || 'วาง_PROD_EXEC_URL_ของคุณที่นี่'
).trim();

function resolveStorage(explicit?: Storage | null): Storage | null {
  if (explicit) return explicit;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function isPlaceholderGasUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return true;
  return (
    trimmed === 'วาง_PROD_EXEC_URL_ของคุณที่นี่' ||
    trimmed.includes('วาง_PROD_EXEC_URL')
  );
}

export function isConfiguredGasWebAppUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed || isPlaceholderGasUrl(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

function readStoredGasUrl(storage: Storage | null): string {
  if (!storage) return '';
  try {
    const direct = (storage.getItem(GAS_WEBAPP_URL_STORAGE_KEY) || '').trim();
    if (direct) return direct;

    const rawProdCfg = storage.getItem(GAS_PROD_CONFIG_STORAGE_KEY);
    if (rawProdCfg) {
      const parsed = safeJsonParse<{ gasUrl?: string }>(rawProdCfg, {});
      if (typeof parsed.gasUrl === 'string' && parsed.gasUrl.trim()) {
        return parsed.gasUrl.trim();
      }
    }
  } catch {
    // Ignore storage read restrictions (e.g. private mode)
  }
  return '';
}

/**
 * Reads the Apps Script Web App URL from localStorage first.
 * If empty (e.g., after Clear site data or in Incognito), automatically falls back
 * to DEFAULT_GAS_PROD_URL.
 */
export function getEffectiveGasUrl(storage?: Storage | null): string {
  const targetStorage = resolveStorage(storage);
  const stored = readStoredGasUrl(targetStorage);
  if (stored) {
    return stored;
  }
  return DEFAULT_GAS_PROD_URL;
}

export interface EffectiveGasUrlInfo {
  url: string;
  source: 'localStorage' | 'default_prod';
  isConfigured: boolean;
}

export function getEffectiveGasUrlInfo(storage?: Storage | null): EffectiveGasUrlInfo {
  const targetStorage = resolveStorage(storage);
  const stored = readStoredGasUrl(targetStorage);
  if (stored) {
    return {
      url: stored,
      source: 'localStorage',
      isConfigured: isConfiguredGasWebAppUrl(stored),
    };
  }
  return {
    url: DEFAULT_GAS_PROD_URL,
    source: 'default_prod',
    isConfigured: isConfiguredGasWebAppUrl(DEFAULT_GAS_PROD_URL),
  };
}

export function saveEffectiveGasUrl(url: string, storage?: Storage | null): void {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return;
  const trimmed = (url || '').trim();
  try {
    if (!trimmed) {
      targetStorage.removeItem(GAS_WEBAPP_URL_STORAGE_KEY);
    } else {
      safeStorageSet(GAS_WEBAPP_URL_STORAGE_KEY, trimmed, targetStorage);
    }
  } catch {
    // Ignore storage errors
  }
}

export function resetEffectiveGasUrlToDefault(storage?: Storage | null): string {
  const targetStorage = resolveStorage(storage);
  if (targetStorage) {
    try {
      targetStorage.removeItem(GAS_WEBAPP_URL_STORAGE_KEY);
      const rawProdCfg = targetStorage.getItem(GAS_PROD_CONFIG_STORAGE_KEY);
      if (rawProdCfg) {
        const parsed = safeJsonParse<Record<string, unknown>>(rawProdCfg, {});
        if ('gasUrl' in parsed) {
          delete parsed.gasUrl;
          safeStorageSet(GAS_PROD_CONFIG_STORAGE_KEY, parsed, targetStorage);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return DEFAULT_GAS_PROD_URL;
}
