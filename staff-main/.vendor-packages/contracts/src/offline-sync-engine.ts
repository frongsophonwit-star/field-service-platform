export type OfflineSyncState =
  | 'LOCAL_SAVED'
  | 'SYNCING'
  | 'CLOUD_ACKED'
  | 'DLQ_CONFLICT';

export interface OutboxSyncItem<T = Record<string, unknown>> {
  idempotency_key: string;
  tenant_id: string;
  aggregate_type: 'WORK_ORDER' | 'DIAGNOSTIC' | 'PART_USAGE' | 'INSPECTION';
  aggregate_id: string;
  sync_version: number;
  state: OfflineSyncState;
  retry_count: number;
  last_error?: string;
  updated_at: string;
  payload: T;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function assertTenantIsolation<T extends { tenant_id: string }>(
  activeTenantId: string,
  records: T[]
): T[] {
  if (!UUID_REGEX.test(activeTenantId)) {
    throw new Error('SECURITY_VIOLATION: Invalid or missing active tenant_id');
  }
  const leaked = records.find((r) => r.tenant_id !== activeTenantId);
  if (leaked) {
    throw new Error(`SECURITY_VIOLATION: Cross-tenant data leak detected for tenant ${leaked.tenant_id}`);
  }
  return records;
}

export function transitionSyncState<T>(
  item: OutboxSyncItem<T>,
  event: 'START_SYNC' | 'ACK_SUCCESS' | 'RETRY_FAIL' | 'FATAL_CONFLICT',
  errorMessage?: string
): OutboxSyncItem<T> {
  const now = new Date().toISOString();
  switch (event) {
    case 'START_SYNC':
      return { ...item, state: 'SYNCING', updated_at: now };
    case 'ACK_SUCCESS':
      return {
        ...item,
        state: 'CLOUD_ACKED',
        sync_version: item.sync_version + 1,
        last_error: undefined,
        updated_at: now,
      };
    case 'RETRY_FAIL': {
      const nextRetry = item.retry_count + 1;
      return {
        ...item,
        state: nextRetry >= 5 ? 'DLQ_CONFLICT' : 'LOCAL_SAVED',
        retry_count: nextRetry,
        last_error: errorMessage ?? 'Network timeout',
        updated_at: now,
      };
    }
    case 'FATAL_CONFLICT':
      return {
        ...item,
        state: 'DLQ_CONFLICT',
        last_error: errorMessage ?? 'Version conflict or unauthorized tenant',
        updated_at: now,
      };
  }
}

export function enqueueIdempotentItem<T>(
  queue: OutboxSyncItem<T>[],
  incoming: OutboxSyncItem<T>
): OutboxSyncItem<T>[] {
  assertTenantIsolation(incoming.tenant_id, [incoming]);
  const exists = queue.some((q) => q.idempotency_key === incoming.idempotency_key);
  if (exists) return queue;
  return [...queue, { ...incoming, state: 'LOCAL_SAVED' }];
}
