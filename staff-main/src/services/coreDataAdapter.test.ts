import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PostgresCoreAdapter,
  SheetsCoreAdapter,
  clampCacheTtlMs,
  createCoreDataAdapter,
  formatSafeCsvCell,
  preventFormulaInjection,
  sanitizeOutboundRecord,
  sanitizeUtf8Strict,
  type KeyValueStorage,
} from './coreDataAdapter';

function createMemoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

test('sanitizeUtf8Strict strips control chars, BiDi overrides, and unpaired surrogates while preserving Thai UTF-8', () => {
  const dirty = '\uFEFF\u0000บริษัท\u0007 เทคโฟลว์\u202E\uD800 จำกัด\u007F';
  const cleaned = sanitizeUtf8Strict(dirty);
  assert.equal(cleaned, 'บริษัท เทคโฟลว์ จำกัด');
});

test('preventFormulaInjection neutralizes =, +, -, @ prefixes including leading spaces', () => {
  assert.equal(preventFormulaInjection('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(preventFormulaInjection('+cmd|"/C calc"!A0'), '\'+cmd|"/C calc"!A0');
  assert.equal(preventFormulaInjection('-2+3+cmd'), '\'-2+3+cmd');
  assert.equal(preventFormulaInjection('  @SUM(A1:A5)'), '\'@SUM(A1:A5)');
  assert.equal(preventFormulaInjection('บจก. เอเพ็กซ์'), 'บจก. เอเพ็กซ์');
});

test('sanitizeOutboundRecord recursively sanitizes nested objects/arrays and strips prototype pollution keys', () => {
  const payload = JSON.parse(
    '{"name":"=SUM(1,2)","nested":{"note":"+123","items":["@evil","ok"]},"__proto__":{"polluted":true}}'
  ) as Record<string, unknown>;
  const safe = sanitizeOutboundRecord(payload);
  assert.equal(safe.name, "'=SUM(1,2)");
  assert.deepEqual(safe.nested, { note: "'+123", items: ["'@evil", 'ok'] });
  assert.equal(Object.prototype.hasOwnProperty.call(safe, '__proto__'), false);
});

test('formatSafeCsvCell protects CSV cells from formula injection and escapes quotes', () => {
  assert.equal(formatSafeCsvCell('=1+1'), `"'=1+1"`);
  assert.equal(formatSafeCsvCell('Say "Hi"'), `"Say ""Hi"""`);
});

test('clampCacheTtlMs enforces 30s to 60s window', () => {
  assert.equal(clampCacheTtlMs(5_000), 30_000);
  assert.equal(clampCacheTtlMs(45_000), 45_000);
  assert.equal(clampCacheTtlMs(120_000), 60_000);
});

test('SheetsCoreAdapter caches listTenants within TTL and invalidates after mutation + appends audit event', async () => {
  let now = 1_700_000_000_000;
  let fetchCalls = 0;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    fetchCalls += 1;

    if (url.endsWith('/api/owner/tenants') && (!init?.method || init.method === 'GET')) {
      return new Response(
        JSON.stringify({
          tenants: [
            {
              id: 'TNT-001',
              label: 'Apex Co.',
              gasWebAppUrl: 'https://script.google.com/macros/s/abc/exec',
              addedAt: '2026-01-01',
            },
          ],
          hasEnvOwnerKey: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/api/audit-logs')) {
      return new Response(JSON.stringify({ auditLogs: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const storage = createMemoryStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: 'test-token',
    envMode: 'DEV',
    cacheTtlMs: 45_000,
    fetchImpl: mockFetch,
    storage,
    nowFn: () => now,
  });

  const first = await adapter.listTenants();
  assert.equal(first.fromCache, false);
  assert.equal(first.tenants.length, 1);
  assert.equal(fetchCalls, 1);

  // Within 45s TTL -> served from cache without calling fetch again
  now += 20_000;
  const second = await adapter.listTenants();
  assert.equal(second.fromCache, true);
  assert.equal(fetchCalls, 1);

  // Toggling app flag records an immutable audit event
  const updatedState = await adapter.setTenantAppFlag(
    {
      tenant: first.tenants[0],
      appKey: 'obd2',
      enabled: true,
    },
    { id: 'USR-1', name: 'Owner', role: 'SUPER_ADMIN' }
  );
  assert.equal(updatedState.flags.obd2, true);

  const audit = await adapter.listAuditLogs({ forceRefresh: true });
  assert.equal(audit.logs.length, 1);
  assert.equal(audit.logs[0].action, 'TENANT_APP_ENABLE');
  assert.equal(audit.logs[0].tenantId, 'TNT-001');

  // After TTL expires -> refetches
  now += 46_000;
  const third = await adapter.listTenants();
  assert.equal(third.fromCache, false);
  assert.equal(fetchCalls, 3); // +1 for /api/audit-logs, +1 for expired /api/owner/tenants
});

test('createCoreDataAdapter factory switches cleanly between SheetsCoreAdapter and PostgresCoreAdapter', async () => {
  const sheets = createCoreDataAdapter({ kind: 'GOOGLE_SHEETS', authToken: 't', envMode: 'DEV' });
  assert.equal(sheets.kind, 'GOOGLE_SHEETS');
  assert.equal(sheets instanceof SheetsCoreAdapter, true);

  const pg = createCoreDataAdapter({ kind: 'POSTGRESQL', authToken: 't', envMode: 'PROD' });
  assert.equal(pg.kind, 'POSTGRESQL');
  assert.equal(pg instanceof PostgresCoreAdapter, true);
  assert.equal(pg.getConnectorDescriptor().status, 'STANDBY');

  const ping = await pg.pingConnector();
  assert.equal(ping.ok, false);
  assert.match(ping.message, /Standby\/Stub/);
});
