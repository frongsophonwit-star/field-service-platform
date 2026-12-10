import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertTenantIsolation,
  enqueueIdempotentItem,
  transitionSyncState,
  type OutboxSyncItem,
} from './offline-sync-engine.ts';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

describe('Phase 5.1 Security & Offline Sync Engine', () => {
  test('blocks cross-tenant data access immediately', () => {
    const mixedRecords = [
      { id: 'wo-1', tenant_id: TENANT_A },
      { id: 'wo-2', tenant_id: TENANT_B },
    ];
    assert.throws(() => assertTenantIsolation(TENANT_A, mixedRecords), /SECURITY_VIOLATION/);
  });

  test('prevents duplicate offline sync records via idempotency_key', () => {
    const item: OutboxSyncItem = {
      idempotency_key: 'idem-key-001',
      tenant_id: TENANT_A,
      aggregate_type: 'WORK_ORDER',
      aggregate_id: 'wo-101',
      sync_version: 1,
      state: 'LOCAL_SAVED',
      retry_count: 0,
      updated_at: new Date().toISOString(),
      payload: { status: 'COMPLETED' },
    };
    const q1 = enqueueIdempotentItem([], item);
    const q2 = enqueueIdempotentItem(q1, item);
    assert.equal(q2.length, 1);
  });

  test('transitions LOCAL_SAVED -> SYNCING -> CLOUD_ACKED and escalates to DLQ after 5 retries', () => {
    let item: OutboxSyncItem = {
      idempotency_key: 'idem-key-002',
      tenant_id: TENANT_A,
      aggregate_type: 'DIAGNOSTIC',
      aggregate_id: 'diag-55',
      sync_version: 1,
      state: 'LOCAL_SAVED',
      retry_count: 0,
      updated_at: new Date().toISOString(),
      payload: { voltage: 220.4 },
    };

    item = transitionSyncState(item, 'START_SYNC');
    assert.equal(item.state, 'SYNCING');

    item = transitionSyncState(item, 'ACK_SUCCESS');
    assert.equal(item.state, 'CLOUD_ACKED');
    assert.equal(item.sync_version, 2);

    for (let i = 0; i < 5; i++) {
      item = transitionSyncState(item, 'RETRY_FAIL', '503 Service Unavailable');
    }
    assert.equal(item.state, 'DLQ_CONFLICT');
  });
});
