import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safeJsonParse,
  safeLocaleNumber,
  safeStorageGet,
  safeStorageSet,
  type StorageLike,
} from './safeStorage.ts';
import { safeFetchJson } from './safeHttp.ts';
import { createCoreDataAdapter } from '../services/coreDataAdapter.ts';

test('safeJsonParse recovers cleanly from malformed JSON, null, undefined, and strips __proto__', () => {
  assert.deepEqual(safeJsonParse('{bad-json', { ok: false }), { ok: false });
  assert.deepEqual(safeJsonParse(null, [1, 2]), [1, 2]);
  assert.deepEqual(safeJsonParse(undefined, 'default'), 'default');
  assert.deepEqual(safeJsonParse('', 99), 99);

  const parsed = safeJsonParse<Record<string, unknown>>(
    '{"name":"TechFlow","__proto__":{"polluted":true},"nested":{"constructor":"bad","qty":5}}',
    {}
  );
  assert.equal(parsed.name, 'TechFlow');
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(
    Object.prototype.hasOwnProperty.call(parsed.nested as Record<string, unknown>, 'constructor'),
    false
  );
  assert.equal((parsed.nested as Record<string, unknown>).qty, 5);
});

test('safeStorageSet handles QuotaExceededError gracefully without throwing', () => {
  const quotaStorage: StorageLike = {
    getItem: () => null,
    setItem: () => {
      const err = new Error('Storage quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };

  const result = safeStorageSet('big_key', { data: 'x'.repeat(100) }, quotaStorage);
  assert.equal(result.ok, false);
  assert.equal(result.quotaExceeded, true);
  assert.ok(result.error && result.error.includes('QuotaExceededError'));
  assert.deepEqual(safeStorageGet('big_key', ['fallback'], quotaStorage), ['fallback']);
  assert.equal(safeLocaleNumber(undefined), '0');
  assert.equal(safeLocaleNumber(null), '0');
  assert.equal(safeLocaleNumber('1250'), '1,250');
});

test('safeFetchJson enforces AbortController timeout and detects non-JSON HTML responses', async () => {
  // 1) Non-JSON HTML response (e.g. Cloudflare / login page)
  const htmlRes = await safeFetchJson<{ ok: boolean }>('https://example.com/api/test', {
    fetchImpl: async () =>
      new Response('<html><body>502 Bad Gateway</body></html>', {
        status: 502,
        headers: { 'content-type': 'text/html' },
      }),
  });
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.isNonJson, true);
  assert.equal(htmlRes.shouldFallbackLocal, true);

  // 2) AbortController timeout
  const timeoutRes = await safeFetchJson<{ ok: boolean }>('https://example.com/api/slow', {
    timeoutMs: 500,
    fetchImpl: async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      }),
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.timedOut, true);
  assert.equal(timeoutRes.shouldFallbackLocal, true);
});

test('CoreDataAdapter.submitRepairTicket falls back to Local Device Only on network failure and logs audit', async () => {
  const mem = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (k) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };

  const adapter = createCoreDataAdapter({
    kind: 'GOOGLE_SHEETS',
    authToken: 'live-token-123',
    storage,
    fetchImpl: async () => {
      throw new TypeError('Network disconnected');
    },
  });

  const res = await adapter.submitRepairTicket(
    {
      name: 'ช่างทดสอบ',
      department: 'ฝ่ายอาคาร',
      issueGroup: 'ระบบไฟฟ้า',
      description: 'ไฟทางเดินชั้น 2 ดับ',
      imageUrls: [],
    },
    { id: 'USR-1', name: 'ช่างทดสอบ', role: 'TECH' }
  );

  assert.equal(res.mode, 'LOCAL_DEVICE_ONLY');
  assert.equal(res.syncLabel, 'Local Device Only');
  assert.ok(res.ticket.id.startsWith('OFF-'));
  const audits = await adapter.listAuditLogs({ forceRefresh: true });
  assert.ok(audits.logs.some((log) => log.action === 'REPAIR_SUBMIT_LOCAL_FALLBACK'));
});
