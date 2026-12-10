import type {
  SyncBatchResponse,
  SyncConflictItem
} from '@field-service/contracts';

export const MAX_OFFLINE_QUEUE_ITEMS = 500;
export const MAX_OFFLINE_QUEUE_BYTES = 50 * 1024 * 1024;

export interface OfflineQueueItem {
  client_event_id: string;
  idempotency_key: string;
  sync_version: number;
  created_at: string;
  retry_count?: number;
  next_retry_at?: string;
  last_error?: string;
}

export interface OfflineQueueStore<T extends OfflineQueueItem> {
  getAll(): Promise<T[]>;
  put(item: T): Promise<void>;
  delete(clientEventId: string): Promise<void>;
  count(): Promise<number>;
}

export type OfflineQueueInput<T extends OfflineQueueItem> =
  Omit<T, 'client_event_id' | 'idempotency_key' | 'sync_version' | 'created_at'> &
  Partial<Pick<T, 'client_event_id' | 'idempotency_key' | 'sync_version' | 'created_at'>>;

export interface OfflineQueueOptions {
  maxItems?: number;
  maxBytes?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

export class SyncConflictError extends Error {
  constructor(public readonly conflict: SyncConflictItem) {
    super(`Offline sync conflict: ${conflict.reason}`);
    this.name = 'SyncConflictError';
  }
}

export function createClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function calculateExponentialBackoffMs(
  retryCount: number,
  baseMs = 500,
  maxMs = 30_000
): number {
  const safeRetry = Math.max(0, Math.floor(retryCount));
  return Math.min(maxMs, baseMs * 2 ** safeRetry);
}

export function estimateQueueBytes(items: readonly OfflineQueueItem[]): number {
  return items.reduce((sum, item) => {
    try {
      return sum + new TextEncoder().encode(JSON.stringify(item)).byteLength;
    } catch {
      return sum;
    }
  }, 0);
}

export function assertQueueCapacity(
  items: readonly OfflineQueueItem[],
  item: OfflineQueueItem,
  maxItems = MAX_OFFLINE_QUEUE_ITEMS,
  maxBytes = MAX_OFFLINE_QUEUE_BYTES
): void {
  const existingIndex = items.findIndex(
    (entry) => entry.client_event_id === item.client_event_id
  );
  if (existingIndex === -1 && items.length >= maxItems) {
    throw new Error(`Offline queue limit reached (${maxItems} items)`);
  }
  const next = existingIndex === -1
    ? [...items, item]
    : items.map((entry, index) => (index === existingIndex ? item : entry));
  if (estimateQueueBytes(next) > maxBytes) {
    throw new Error(`Offline queue storage limit reached (${maxBytes} bytes)`);
  }
}

export function detectSyncConflict(
  clientSyncVersion: number,
  serverSyncVersion: number
): boolean {
  return serverSyncVersion > clientSyncVersion;
}

export async function compressImagePayload(
  payload: Record<string, unknown>,
  maxDimension = 1200,
  quality = 0.82
): Promise<Record<string, unknown>> {
  const compressValue = async (value: unknown): Promise<unknown> => {
    if (typeof value === 'string' && value.startsWith('data:image/')) {
      return compressDataUrl(value, maxDimension, quality);
    }
    if (Array.isArray(value)) {
      return Promise.all(value.map(compressValue));
    }
    if (value && typeof value === 'object') {
      const entries = await Promise.all(
        Object.entries(value).map(async ([key, nested]) => [key, await compressValue(nested)])
      );
      return Object.fromEntries(entries);
    }
    return value;
  };
  return (await compressValue(payload)) as Record<string, unknown>;
}

async function compressDataUrl(
  dataUrl: string,
  maxDimension: number,
  quality: number
): Promise<string> {
  if (
    typeof document === 'undefined' ||
    typeof Image === 'undefined'
  ) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) {
        resolve(dataUrl);
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    image.onerror = () => resolve(dataUrl);
    image.src = dataUrl;
  });
}

export function redactPdpaPayload(
  value: unknown,
  sensitiveKeys = ['password', 'passcode', 'phone', 'email', 'national_id', 'address']
): unknown {
  const blocked = new Set(sensitiveKeys.map((key) => key.toLowerCase()));
  if (Array.isArray(value)) {
    return value.map((entry) => redactPdpaPayload(entry, sensitiveKeys));
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [
      key,
      blocked.has(key.toLowerCase())
        ? '[REDACTED]'
        : redactPdpaPayload(nested, sensitiveKeys)
    ])
  );
}

export class OfflineQueue<T extends OfflineQueueItem> {
  private readonly maxItems: number;
  private readonly maxBytes: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;

  constructor(
    private readonly store: OfflineQueueStore<T>,
    options: OfflineQueueOptions = {}
  ) {
    this.maxItems = options.maxItems ?? MAX_OFFLINE_QUEUE_ITEMS;
    this.maxBytes = options.maxBytes ?? MAX_OFFLINE_QUEUE_BYTES;
    this.baseBackoffMs = options.baseBackoffMs ?? 500;
    this.maxBackoffMs = options.maxBackoffMs ?? 30_000;
  }

  async enqueue(input: OfflineQueueInput<T>): Promise<T> {
    const existing = await this.store.getAll();
    const idempotencyKey = input.idempotency_key ?? createClientEventId();
    const duplicate = existing.find((item) => item.idempotency_key === idempotencyKey);
    if (duplicate) return duplicate;

    const item = {
      ...input,
      client_event_id: input.client_event_id ?? createClientEventId(),
      idempotency_key: idempotencyKey,
      sync_version: input.sync_version ?? 1,
      created_at: input.created_at ?? new Date().toISOString(),
      retry_count: 0
    } as T;
    assertQueueCapacity(existing, item, this.maxItems, this.maxBytes);
    await this.store.put(item);
    return item;
  }

  async getAll(): Promise<T[]> {
    return this.store.getAll();
  }

  async syncPending(
    syncItem: (item: T) => Promise<SyncBatchResponse | void>
  ): Promise<{ synced: number; conflicts: SyncConflictItem[]; failed: number }> {
    const items = await this.store.getAll();
    let synced = 0;
    const conflicts: SyncConflictItem[] = [];
    let failed = 0;

    for (const item of items) {
      if (item.next_retry_at && Date.parse(item.next_retry_at) > Date.now()) continue;
      try {
        const response = await syncItem(item);
        if (response?.status === 'CONFLICT') {
          const conflict = response.conflicts?.[0];
          if (conflict) {
            conflicts.push(conflict);
            continue;
          }
          throw new SyncConflictError({
            client_event_id: item.client_event_id,
            idempotency_key: item.idempotency_key,
            client_sync_version: item.sync_version,
            server_sync_version: item.sync_version + 1,
            reason: 'CONFLICT'
          });
        }
        if (response?.status === 'ERROR') {
          throw new Error(response.error ?? 'Offline sync failed');
        }
        await this.store.delete(item.client_event_id);
        synced += 1;
      } catch (error) {
        failed += 1;
        const retryCount = (item.retry_count ?? 0) + 1;
        await this.store.put({
          ...item,
          retry_count: retryCount,
          next_retry_at: new Date(
            Date.now() + calculateExponentialBackoffMs(
              retryCount,
              this.baseBackoffMs,
              this.maxBackoffMs
            )
          ).toISOString(),
          last_error: error instanceof Error ? error.message : String(error)
        });
      }
    }
    return { synced, conflicts, failed };
  }
}
