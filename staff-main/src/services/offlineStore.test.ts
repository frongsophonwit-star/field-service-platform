import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertOfflineQueueCapacity,
  calculateExponentialBackoffMs,
  detectOfflineSyncConflict,
  hasDuplicateOfflineIdempotencyKey,
  normalizeOfflineSyncItem,
  type OfflineSyncItem,
} from './offlineStore';

function createItem(id: string, idempotencyKey = `${id}-key`): OfflineSyncItem {
  return normalizeOfflineSyncItem({
    id,
    kind: 'update_repair',
    payload: { ticketId: id },
    createdAt: '2026-01-01T00:00:00.000Z',
    tenant_id: 'tenant-a',
    idempotency_key: idempotencyKey,
  });
}

test('offline queue normalizes deterministic sync metadata', () => {
  const item = createItem('ticket-1');
  assert.match(item.client_event_id, /^[0-9a-f-]{36}$/i);
  assert.equal(item.tenant_id, 'tenant-a');
  assert.equal(item.sync_version, 1);
  assert.equal(item.idempotency_key, 'ticket-1-key');
});

test('offline queue rejects duplicate idempotency keys', () => {
  const item = createItem('ticket-1');
  assert.equal(hasDuplicateOfflineIdempotencyKey([item], item.idempotency_key), true);
  assert.equal(hasDuplicateOfflineIdempotencyKey([item], 'different-key'), false);
});

test('offline queue enforces 500 item capacity', () => {
  const queue = Array.from({ length: 500 }, (_, index) => createItem(`ticket-${index}`));
  assert.throws(
    () => assertOfflineQueueCapacity(queue, createItem('ticket-new')),
    /500/
  );
});

test('sync conflict detection uses server sync version', () => {
  assert.equal(detectOfflineSyncConflict(3, 4), true);
  assert.equal(detectOfflineSyncConflict(4, 4), false);
});

test('retry backoff grows exponentially and caps at 30 seconds', () => {
  assert.equal(calculateExponentialBackoffMs(0), 500);
  assert.equal(calculateExponentialBackoffMs(1), 1000);
  assert.equal(calculateExponentialBackoffMs(2), 2000);
  assert.equal(calculateExponentialBackoffMs(99), 30_000);
});
