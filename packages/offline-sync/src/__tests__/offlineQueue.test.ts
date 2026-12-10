import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OfflineQueue,
  type OfflineQueueItem,
  type OfflineQueueStore,
  redactPdpaPayload
} from '../index';

interface TestItem extends OfflineQueueItem {
  payload: Record<string, unknown>;
}

class MemoryStore implements OfflineQueueStore<TestItem> {
  private readonly items = new Map<string, TestItem>();

  async getAll(): Promise<TestItem[]> {
    return Array.from(this.items.values());
  }

  async put(item: TestItem): Promise<void> {
    this.items.set(item.client_event_id, item);
  }

  async delete(clientEventId: string): Promise<void> {
    this.items.delete(clientEventId);
  }

  async count(): Promise<number> {
    return this.items.size;
  }
}

test('enqueue adds items and prevents duplicate idempotency keys', async () => {
  const queue = new OfflineQueue(new MemoryStore());
  const first = await queue.enqueue({
    client_event_id: 'event-1',
    idempotency_key: 'idem-1',
    payload: { job_id: 'JOB-1' }
  });
  const duplicate = await queue.enqueue({
    client_event_id: 'event-2',
    idempotency_key: 'idem-1',
    payload: { job_id: 'JOB-2' }
  });

  assert.equal(first.client_event_id, 'event-1');
  assert.equal(duplicate.client_event_id, 'event-1');
  assert.equal((await queue.getAll()).length, 1);
});

test('syncPending detects CONFLICT and keeps the item', async () => {
  const queue = new OfflineQueue(new MemoryStore());
  await queue.enqueue({
    client_event_id: 'event-conflict',
    idempotency_key: 'idem-conflict',
    payload: {}
  });
  const result = await queue.syncPending(async () => ({
    status: 'CONFLICT',
    conflicts: [{
      client_event_id: 'event-conflict',
      idempotency_key: 'idem-conflict',
      client_sync_version: 1,
      server_sync_version: 2,
      reason: 'CONFLICT'
    }]
  }));

  assert.equal(result.conflicts.length, 1);
  assert.equal(result.conflicts[0].reason, 'CONFLICT');
  assert.equal((await queue.getAll()).length, 1);
});

test('PDPA redaction helper removes personal fields recursively', () => {
  const redacted = redactPdpaPayload({
    customer: {
      name: 'ช่าง',
      phone: '0812345678',
      address: 'บางกอก'
    },
    note: 'ไม่มีข้อมูลส่วนบุคคล'
  });
  assert.deepEqual(redacted, {
    customer: {
      name: 'ช่าง',
      phone: '[REDACTED]',
      address: '[REDACTED]'
    },
    note: 'ไม่มีข้อมูลส่วนบุคคล'
  });
});
