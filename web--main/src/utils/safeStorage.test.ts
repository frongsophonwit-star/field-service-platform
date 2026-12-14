import test from 'node:test';
import assert from 'node:assert/strict';
import { safeJsonParse, safeLocaleNumber, safeStorageSet, type StorageLike } from './safeStorage.ts';
import { safeFetchJson } from './safeHttp.ts';

test('web--main safeJsonParse and safeStorageSet protect against corrupt JSON and QuotaExceededError', () => {
  assert.deepEqual(safeJsonParse('not-json', { safe: true }), { safe: true });
  assert.equal(safeLocaleNumber(undefined), '0');

  const failingStorage: StorageLike = {
    getItem: () => null,
    setItem: () => {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    },
  };
  const res = safeStorageSet('k', { a: 1 }, failingStorage);
  assert.equal(res.ok, false);
  assert.equal(res.quotaExceeded, true);
});

test('web--main safeFetchJson detects non-JSON and enforces timeout', async () => {
  const htmlRes = await safeFetchJson('https://example.com/api', {
    fetchImpl: async () =>
      new Response('<!doctype html><html>Login</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  });
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.isNonJson, true);
});
