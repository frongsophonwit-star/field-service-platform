import {
  FreezeFrameData,
  LiveSensorData,
  ScannedDtc,
  ServiceLogEntry
} from '../types/diagnostic';
import type { SharedJobPayload } from '@field-service/contracts';

export interface OfflineScanReport extends SharedJobPayload {
  client_event_id: string;
  idempotency_key: string;
  job_id?: string;
  mode: 'job' | 'standalone';
  created_at: string;
  dtcs: ScannedDtc[];
  freeze_frames: FreezeFrameData[];
  live_pids: LiveSensorData[];
  technician_note: string;
  photos: string[];
  log: ServiceLogEntry;
}

export interface ScanQueueStore {
  getAll(): Promise<OfflineScanReport[]>;
  put(report: OfflineScanReport): Promise<void>;
  delete(clientEventId: string): Promise<void>;
  count(): Promise<number>;
}

export class RingBuffer<T> {
  private readonly values: T[];
  private start = 0;
  private length = 0;

  constructor(private readonly capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new Error('Ring buffer capacity must be a positive integer');
    }
    this.values = new Array<T>(capacity);
  }

  push(value: T): void {
    const index = (this.start + this.length) % this.capacity;
    if (this.length < this.capacity) {
      this.values[index] = value;
      this.length += 1;
      return;
    }
    this.values[this.start] = value;
    this.start = (this.start + 1) % this.capacity;
  }

  snapshot(): T[] {
    return Array.from({ length: this.length }, (_, index) =>
      this.values[(this.start + index) % this.capacity]
    );
  }

  clear(): void {
    this.start = 0;
    this.length = 0;
  }
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
}

export class IndexedDbScanQueueStore implements ScanQueueStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private open(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('IndexedDB is not available'));
          return;
        }
        const request = indexedDB.open('motodiag-obd2-sync', 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('scan_reports')) {
            db.createObjectStore('scan_reports', { keyPath: 'client_event_id' });
          }
        };
        request.onerror = () => reject(request.error ?? new Error('Cannot open IndexedDB'));
        request.onblocked = () => reject(new Error('IndexedDB open was blocked'));
        request.onsuccess = () => resolve(request.result);
      });
    }
    return this.dbPromise;
  }

  private async transaction<T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>
  ): Promise<T> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('scan_reports', mode);
      const request = operation(tx.objectStore('scan_reports'));
      request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
      request.onsuccess = () => resolve(request.result);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
  }

  async getAll(): Promise<OfflineScanReport[]> {
    return this.transaction('readonly', (store) => store.getAll());
  }

  async put(report: OfflineScanReport): Promise<void> {
    await this.transaction('readwrite', (store) => store.put(report));
  }

  async delete(clientEventId: string): Promise<void> {
    await this.transaction('readwrite', (store) => store.delete(clientEventId));
  }

  async count(): Promise<number> {
    return this.transaction('readonly', (store) => store.count());
  }
}

export class OfflineScanQueue {
  constructor(private readonly store: ScanQueueStore) {}

  async enqueue(
    input: Omit<OfflineScanReport, 'client_event_id' | 'idempotency_key' | 'created_at'> &
      Partial<Pick<OfflineScanReport, 'client_event_id' | 'idempotency_key' | 'created_at'>>
  ): Promise<OfflineScanReport> {
    const clientEventId = input.client_event_id ?? createUuid();
    const report: OfflineScanReport = {
      ...input,
      client_event_id: clientEventId,
      idempotency_key: input.idempotency_key ?? clientEventId,
      created_at: input.created_at ?? new Date().toISOString()
    };
    await this.store.put(report);
    return report;
  }

  async bindPendingJobId(jobId: string): Promise<number> {
    const normalized = jobId.trim().slice(0, 80);
    if (!normalized) throw new Error('กรุณากรอก job_id ก่อนผูกใบงาน');
    const reports = await this.store.getAll();
    await Promise.all(
      reports.map((report) =>
        this.store.put({
          ...report,
          job_id: normalized,
          mode: 'job'
        })
      )
    );
    return reports.length;
  }

  async pendingCount(): Promise<number> {
    return this.store.count();
  }

  async syncPending(syncReport: (report: OfflineScanReport) => Promise<void>): Promise<number> {
    const reports = await this.store.getAll();
    let synced = 0;
    for (const report of reports) {
      await syncReport(report);
      await this.store.delete(report.client_event_id);
      synced += 1;
    }
    return synced;
  }
}
