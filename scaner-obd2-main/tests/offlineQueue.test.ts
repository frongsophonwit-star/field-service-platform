import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OfflineScanQueue,
  RingBuffer,
  ScanQueueStore,
  OfflineScanReport
} from '../src/services/offlineScanQueue';
import { ServiceLogEntry } from '../src/types/diagnostic';

class MemoryStore implements ScanQueueStore {
  private readonly reports = new Map<string, OfflineScanReport>();

  async getAll(): Promise<OfflineScanReport[]> {
    return Array.from(this.reports.values());
  }

  async put(report: OfflineScanReport): Promise<void> {
    this.reports.set(report.client_event_id, report);
  }

  async delete(clientEventId: string): Promise<void> {
    this.reports.delete(clientEventId);
  }

  async count(): Promise<number> {
    return this.reports.size;
  }
}

function createLog(id: string): ServiceLogEntry {
  return {
    id,
    timestamp: '2026-12-10',
    brand: 'Honda',
    modelName: 'Test',
    ecuUnit: 'ECU',
    plateOrVin: '',
    connectionMode: 'bluetooth',
    action: 'scan',
    codesFound: ['P0300'],
    codesCleared: [],
    remainingCodes: ['P0300'],
    technicianNote: 'ทดสอบ'
  };
}

test('offline queue keeps idempotency and binds standalone reports to job_id', async () => {
  const store = new MemoryStore();
  const queue = new OfflineScanQueue(store);
  const report = await queue.enqueue({
    client_event_id: 'event-1',
    idempotency_key: 'idem-1',
    mode: 'standalone',
    dtcs: [],
    freeze_frames: [],
    live_pids: [],
    technician_note: 'บันทึกช่าง',
    photos: ['data:image/png;base64,test'],
    log: createLog('event-1')
  });

  assert.equal(report.client_event_id, 'event-1');
  assert.equal(report.idempotency_key, 'idem-1');
  assert.equal(report.photos.length, 1);
  assert.equal(await queue.bindPendingJobId('REP-001'), 1);

  let synced: OfflineScanReport | undefined;
  assert.equal(await queue.syncPending(async (item) => {
    synced = item;
  }), 1);
  assert.equal(synced?.job_id, 'REP-001');
  assert.equal(synced?.mode, 'job');
  assert.equal(await queue.pendingCount(), 0);
});

test('ring buffer retains only the latest 200 frames', () => {
  const buffer = new RingBuffer<number>(200);
  for (let i = 0; i < 250; i += 1) buffer.push(i);
  const snapshot = buffer.snapshot();
  assert.equal(snapshot.length, 200);
  assert.equal(snapshot[0], 50);
  assert.equal(snapshot[199], 249);
});
