import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOCAL_PIN_STORE_KEY,
  TEMP_PIN_TTL_MS,
  changeLocalFallbackPin,
  getUserPinStatusSummary,
  isValidPinFormat,
  issueTemporaryResetPinLocal,
  redactPinFromAuditText,
  validatePersonalPinChange,
  verifyLocalFallbackLogin,
  type PinStorageLike,
} from './pinSecurity';

function createMemoryStorage(): PinStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('isValidPinFormat & validatePersonalPinChange enforce 4-6 digits and clear Thai errors', () => {
  assert.equal(isValidPinFormat('123'), false);
  assert.equal(isValidPinFormat('1234'), true);
  assert.equal(isValidPinFormat('12345'), true);
  assert.equal(isValidPinFormat('123456'), true);
  assert.equal(isValidPinFormat('1234567'), false);
  assert.equal(isValidPinFormat('12ab'), false);

  const badCurrent = validatePersonalPinChange('12', '4567');
  assert.equal(badCurrent.ok, false);
  if (!badCurrent.ok) {
    assert.equal(badCurrent.error, 'รหัส PIN เดิมต้องเป็นตัวเลข 4–6 หลัก');
  }

  const badNew = validatePersonalPinChange('9999', '12');
  assert.equal(badNew.ok, false);
  if (!badNew.ok) {
    assert.equal(badNew.error, 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
  }

  const samePin = validatePersonalPinChange('9999', '9999');
  assert.equal(samePin.ok, false);
  if (!samePin.ok) {
    assert.equal(samePin.error, 'รหัส PIN ใหม่ต้องไม่ซ้ำกับรหัสเดิม');
  }

  const valid = validatePersonalPinChange('9999', '246810');
  assert.equal(valid.ok, true);
});

test('USR-ADMIN local fallback PIN change stores salted hash (zero plaintext), revokes old PIN, and issues opaque token', () => {
  const storage = createMemoryStorage();
  let now = 1_750_000_000_000;

  assert.throws(
    () =>
      changeLocalFallbackPin({
        userId: 'USR-ADMIN',
        currentPin: '1234',
        newPin: '246810',
        storage,
        nowFn: () => now,
      }),
    /รหัส PIN เดิมไม่ถูกต้อง/
  );

  const res = changeLocalFallbackPin({
    userId: 'USR-ADMIN',
    userName: 'ผู้ดูแลระบบเริ่มต้น (Admin)',
    currentPin: '9999',
    newPin: '246810',
    storage,
    nowFn: () => now,
  });

  assert.equal(res.syncMode, 'LOCAL_DEVICE_ONLY');
  assert.equal(res.token.includes('246810'), false, 'Session token must never leak plaintext PIN');

  const rawStored = storage.getItem(LOCAL_PIN_STORE_KEY) || '';
  assert.equal(rawStored.includes('246810'), false, 'Local storage must never contain plaintext PIN');

  // Old default 9999 is immediately revoked
  const oldLogin = verifyLocalFallbackLogin('9999', { storage, nowFn: () => now });
  assert.equal(oldLogin.ok, false);

  // New 6-digit PIN works
  const newLogin = verifyLocalFallbackLogin('246810', { storage, nowFn: () => now });
  assert.equal(newLogin.ok, true);
  if (newLogin.ok) {
    assert.equal(newLogin.user.id, 'USR-ADMIN');
    assert.equal(newLogin.isTemporaryPin, false);
  }
});

test('Temporary Reset PIN enforces 15-minute TTL, sets mustChangePin on login, and clears after permanent change', () => {
  const storage = createMemoryStorage();
  let now = 1_750_000_000_000;

  assert.throws(
    () =>
      issueTemporaryResetPinLocal({
        targetUserId: 'CHIEF-01',
        targetUserName: 'หัวหน้าช่างอาคาร',
        reason: 'ขอ',
        issuedBy: 'ผู้จัดการอาคาร',
        storage,
        nowFn: () => now,
      }),
    /เหตุผล/
  );

  const issued = issueTemporaryResetPinLocal({
    targetUserId: 'CHIEF-01',
    targetUserName: 'หัวหน้าช่างอาคาร',
    reason: 'พนักงานลืม PIN ระหว่างเข้ากะเช้า',
    issuedBy: 'ผู้จัดการอาคาร',
    storage,
    nowFn: () => now,
  });

  assert.equal(isValidPinFormat(issued.temporaryPin), true);
  assert.equal(issued.ttlMinutes, 15);

  const statusBefore = getUserPinStatusSummary({
    userId: 'CHIEF-01',
    hasPin: true,
    active: true,
    storage,
    nowFn: () => now + 60_000,
  });
  assert.equal(statusBefore.kind, 'TEMPORARY');
  assert.equal(statusBefore.label, 'รอตั้งค่าใหม่ (Temporary)');

  // Login within 15 minutes succeeds with mustChangePin = true
  const loginOk = verifyLocalFallbackLogin(issued.temporaryPin, {
    storage,
    nowFn: () => now + 5 * 60_000,
  });
  assert.equal(loginOk.ok, true);
  if (loginOk.ok) {
    assert.equal(loginOk.isTemporaryPin, true);
    assert.equal(loginOk.user.mustChangePin, true);
  }

  // Login after 15 minutes fails with clear expiry message
  const loginExpired = verifyLocalFallbackLogin(issued.temporaryPin, {
    storage,
    nowFn: () => now + TEMP_PIN_TTL_MS + 1_000,
  });
  assert.equal(loginExpired.ok, false);
  if (!loginExpired.ok) {
    assert.equal(loginExpired.expiredTemporary, true);
    assert.match(loginExpired.error || '', /หมดอายุ/);
  }

  // Replacing temporary PIN within validity clears temporary state
  const changed = changeLocalFallbackPin({
    userId: 'CHIEF-01',
    currentPin: issued.temporaryPin,
    newPin: '583921',
    storage,
    nowFn: () => now + 2 * 60_000,
  });
  assert.equal(changed.clearedTemporaryPin, true);

  const statusAfter = getUserPinStatusSummary({
    userId: 'CHIEF-01',
    hasPin: true,
    active: true,
    storage,
    nowFn: () => now + 3 * 60_000,
  });
  assert.equal(statusAfter.kind, 'SET');
  assert.equal(statusAfter.label, 'ตั้งค่าแล้ว');

  const lockedStatus = getUserPinStatusSummary({
    userId: 'CHIEF-01',
    hasPin: true,
    active: false,
    storage,
    nowFn: () => now + 3 * 60_000,
  });
  assert.equal(lockedStatus.kind, 'LOCKED');
  assert.equal(lockedStatus.label, 'ถูกล็อก');
});

test('redactPinFromAuditText scrubs accidental PIN patterns before audit persistence', () => {
  assert.equal(
    redactPinFromAuditText('Reset user PIN=482916 and passcode: 9999'),
    'Reset user PIN=[REDACTED] and PIN=[REDACTED]'
  );
});
