import type {
  Employee,
  PMSchedule,
  Quotation,
  RepairTicket,
  StockProduct,
  StockTransaction,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import type { TenantJWT } from '@field-service/contracts';
import { registerBackgroundSync } from './pwaSyncPush';

const DB_NAME = 'galaxy_staff_offline_db';
const DB_VERSION = 2;
const STORE_KV = 'kv_cache';
const STORE_QUEUE = 'pending_sync_queue';
const INDEX_IDEMPOTENCY = 'idempotency_key';
export const MAX_OFFLINE_QUEUE_BYTES = 50 * 1024 * 1024;
export const MAX_OFFLINE_QUEUE_ITEMS = 500;

export type OfflineSyncKind =
  | 'create_repair'
  | 'customer_repair'
  | 'claim_repair'
  | 'update_repair'
  | 'upload_media'
  | 'request_backup'
  | 'utility_reading'
  | 'complete_pm'
  | 'stock_tx'
  | 'technician_os_record';

export interface OfflineSyncItem {
  id: string;
  kind: OfflineSyncKind;
  label?: string;
  payload: Record<string, unknown>;
  createdAt: string;
  client_event_id: string;
  idempotency_key: string;
  sync_version: number;
  tenant_id: TenantJWT['tenant_id'];
  retryCount?: number;
  lastError?: string;
}

export type OfflineSyncItemInput = Omit<
  OfflineSyncItem,
  'client_event_id' | 'idempotency_key' | 'sync_version' | 'tenant_id'
> &
  Partial<Pick<OfflineSyncItem, 'client_event_id' | 'idempotency_key' | 'sync_version' | 'tenant_id'>>;

type OfflineQueueListener = (items: OfflineSyncItem[]) => void;
const queueListeners = new Set<OfflineQueueListener>();

export function createOfflineClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function resolveOfflineTenantId(): string {
  if (typeof localStorage !== 'undefined') {
    const saved = localStorage.getItem('staff_tenant_id')?.trim();
    if (saved) return saved;
  }
  return 'default';
}

export function normalizeOfflineSyncItem(item: OfflineSyncItemInput): OfflineSyncItem {
  const clientEventId = item.client_event_id || createOfflineClientEventId();
  const tenantId = item.tenant_id || resolveOfflineTenantId();
  return {
    ...item,
    client_event_id: clientEventId,
    idempotency_key: item.idempotency_key || `${tenantId}:${clientEventId}`,
    sync_version: Number.isFinite(item.sync_version) ? Number(item.sync_version) : 1,
    tenant_id: tenantId,
  };
}

export function estimateOfflineQueueBytes(items: OfflineSyncItem[]): number {
  return items.reduce((sum, item) => {
    try {
      return sum + new TextEncoder().encode(JSON.stringify(item)).byteLength;
    } catch {
      return sum;
    }
  }, 0);
}

export function hasDuplicateOfflineIdempotencyKey(
  items: OfflineSyncItem[],
  idempotencyKey: string
): boolean {
  return items.some((item) => item.idempotency_key === idempotencyKey);
}

export function assertOfflineQueueCapacity(
  items: OfflineSyncItem[],
  item: OfflineSyncItem
): void {
  const existingIndex = items.findIndex((entry) => entry.id === item.id);
  if (existingIndex === -1 && items.length >= MAX_OFFLINE_QUEUE_ITEMS) {
    throw new Error(`Offline queue limit reached (${MAX_OFFLINE_QUEUE_ITEMS} items)`);
  }
  const next = existingIndex === -1
    ? [...items, item]
    : items.map((entry, index) => (index === existingIndex ? item : entry));
  if (estimateOfflineQueueBytes(next) > MAX_OFFLINE_QUEUE_BYTES) {
    throw new Error('Offline queue storage limit reached (50 MB)');
  }
}

export function calculateExponentialBackoffMs(retryCount: number): number {
  const safeRetry = Math.max(0, Math.floor(retryCount));
  return Math.min(30_000, 500 * 2 ** safeRetry);
}

async function compressOfflineDataUrl(dataUrl: string): Promise<string> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined' ||
    !dataUrl.startsWith('data:image/')
  ) {
    return dataUrl;
  }
  return await new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        resolve(dataUrl);
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    image.onerror = () => resolve(dataUrl);
    image.src = dataUrl;
  });
}

export async function prepareOfflinePayloadImages(
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const next = { ...payload };
  if (typeof next.dataUrl === 'string') {
    next.dataUrl = await compressOfflineDataUrl(next.dataUrl);
  }
  if (Array.isArray(next.imageUrls)) {
    next.imageUrls = await Promise.all(
      next.imageUrls.map((value) =>
        typeof value === 'string' ? compressOfflineDataUrl(value) : value
      )
    );
  }
  return next;
}

export function detectOfflineSyncConflict(
  clientVersion: number,
  serverVersion: number
): boolean {
  return serverVersion > clientVersion;
}

function sortQueueFifo(items: OfflineSyncItem[]): OfflineSyncItem[] {
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.createdAt || '') || 0;
    const tb = Date.parse(b.createdAt || '') || 0;
    if (ta !== tb) return ta - tb;
    return String(a.id).localeCompare(String(b.id));
  });
}

async function notifyOfflineQueueListeners(): Promise<void> {
  if (queueListeners.size === 0) return;
  const items = await getOfflineSyncQueue();
  for (const listener of queueListeners) {
    try {
      listener(items);
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribeOfflineSyncQueue(listener: OfflineQueueListener): () => void {
  queueListeners.add(listener);
  void getOfflineSyncQueue().then((items) => {
    if (queueListeners.has(listener)) {
      try {
        listener(items);
      } catch {
        // Ignore
      }
    }
  });
  return () => {
    queueListeners.delete(listener);
  };
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) {
    return cachedDbPromise;
  }
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      cachedDbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const queueStore = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        queueStore.createIndex(INDEX_IDEMPOTENCY, 'idempotency_key', { unique: true });
      } else {
        const queueStore = req.transaction?.objectStore(STORE_QUEUE);
        if (queueStore && !queueStore.indexNames.contains(INDEX_IDEMPOTENCY)) {
          queueStore.createIndex(INDEX_IDEMPOTENCY, 'idempotency_key', { unique: true });
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

async function kvGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function kvSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage failure in restricted environments
  }
}

export async function cacheRepairsOffline(repairs: RepairTicket[]): Promise<void> {
  await kvSet('repairs', repairs);
}

export async function getCachedRepairsOffline(): Promise<RepairTicket[]> {
  return (await kvGet<RepairTicket[]>('repairs')) || [];
}

export async function cacheStockOffline(
  products: StockProduct[],
  transactions: StockTransaction[]
): Promise<void> {
  await kvSet('stock_products', products);
  await kvSet('stock_transactions', transactions);
}

export async function getCachedStockOffline(): Promise<{
  products: StockProduct[];
  transactions: StockTransaction[];
}> {
  return {
    products: (await kvGet<StockProduct[]>('stock_products')) || [],
    transactions: (await kvGet<StockTransaction[]>('stock_transactions')) || [],
  };
}

export async function cacheEmployeesOffline(employees: Employee[], activeEmployeeId: string): Promise<void> {
  await kvSet('employees_list', employees);
  await kvSet('active_employee_id', activeEmployeeId);
}

export async function getCachedEmployeesOffline(): Promise<{
  employees: Employee[];
  activeEmployeeId: string;
}> {
  return {
    employees: (await kvGet<Employee[]>('employees_list')) || [],
    activeEmployeeId: (await kvGet<string>('active_employee_id')) || '',
  };
}

export async function cacheQuotationsOffline(quotations: Quotation[]): Promise<void> {
  await kvSet('quotations_list', quotations);
}

export async function getCachedQuotationsOffline(): Promise<Quotation[]> {
  return (await kvGet<Quotation[]>('quotations_list')) || [];
}

export async function cacheUtilitiesOffline(
  meters: UtilityMeter[],
  readings: UtilityMeterReading[]
): Promise<void> {
  await kvSet('utility_meters', meters);
  await kvSet('utility_readings', readings);
}

export async function getCachedUtilitiesOffline(): Promise<{
  meters: UtilityMeter[];
  readings: UtilityMeterReading[];
}> {
  return {
    meters: (await kvGet<UtilityMeter[]>('utility_meters')) || [],
    readings: (await kvGet<UtilityMeterReading[]>('utility_readings')) || [],
  };
}

export async function cachePmSchedulesOffline(pmSchedules: PMSchedule[]): Promise<void> {
  await kvSet('pm_schedules', pmSchedules);
}

export async function getCachedPmSchedulesOffline(): Promise<PMSchedule[]> {
  return (await kvGet<PMSchedule[]>('pm_schedules')) || [];
}

export async function enqueueOfflineSync(input: OfflineSyncItemInput): Promise<void> {
  const item = normalizeOfflineSyncItem({
    ...input,
    payload: await prepareOfflinePayloadImages(input.payload),
  });
  const db = await openDB();
  const queue = await getOfflineSyncQueue();
  if (hasDuplicateOfflineIdempotencyKey(queue, item.idempotency_key)) return;

  assertOfflineQueueCapacity(queue, item);

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await notifyOfflineQueueListeners();
  void registerBackgroundSync();
}

export async function updateOfflineSyncItem(item: OfflineSyncItem): Promise<void> {
  await enqueueOfflineSync(item);
}

export async function getOfflineSyncQueue(): Promise<OfflineSyncItem[]> {
  try {
    const db = await openDB();
    const raw = await new Promise<OfflineSyncItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result as OfflineSyncItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    return sortQueueFifo(raw);
  } catch {
    return [];
  }
}

export async function removeOfflineSyncItem(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyOfflineQueueListeners();
  } catch {
    // Ignore
  }
}

export async function clearAllOfflineCache(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_KV, STORE_QUEUE], 'readwrite');
      tx.objectStore(STORE_KV).clear();
      tx.objectStore(STORE_QUEUE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await notifyOfflineQueueListeners();
  } catch {
    // Ignore storage failure in restricted environments
  }
}

// Offline salted PBKDF2 lock verifier (never stores plaintext passcode)
async function derivePBKDF2Hex(passcode: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltBytes = new Uint8Array(
    saltHex.match(/.{1,2}/g)?.map((b) => parseInt(b, 16)) || []
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function saveOfflinePasscodeVerifier(passcode: string): Promise<void> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return;
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hashHex = await derivePBKDF2Hex(passcode, saltHex);
  await kvSet('offline_lock_verifier', { saltHex, hashHex });
}

export async function verifyOfflinePasscode(passcode: string): Promise<boolean> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  const record = await kvGet<{ saltHex: string; hashHex: string }>('offline_lock_verifier');
  if (!record?.saltHex || !record?.hashHex) return false;
  const computed = await derivePBKDF2Hex(passcode, record.saltHex);
  return computed === record.hashHex;
}

export async function saveOfflineSectionVerifier(
  section: 'employees' | 'stock',
  passcode: string
): Promise<void> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return;
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const hashHex = await derivePBKDF2Hex(passcode, saltHex);
  await kvSet(`offline_section_verifier_${section}`, { saltHex, hashHex });
}

export async function verifyOfflineSectionPasscode(
  section: 'employees' | 'stock',
  passcode: string
): Promise<boolean> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  const record = await kvGet<{ saltHex: string; hashHex: string }>(
    `offline_section_verifier_${section}`
  );
  if (!record?.saltHex || !record?.hashHex) return false;
  const computed = await derivePBKDF2Hex(passcode, record.saltHex);
  return computed === record.hashHex;
}

