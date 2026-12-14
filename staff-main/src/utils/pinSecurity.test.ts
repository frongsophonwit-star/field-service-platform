import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SHA256_HEX_REGEX,
  UNIFIED_ADMIN_PIN_HASH,
  createUnifiedAdminUser,
  isValidStaffPin,
  sha256Hex,
  verifyUnifiedAdminPin,
} from './pinSecurity';

test('isValidStaffPin enforces strictly 6 numeric digits', () => {
  assert.equal(isValidStaffPin('123456'), true);
  assert.equal(isValidStaffPin('000000'), true);
  assert.equal(isValidStaffPin('1234'), false);
  assert.equal(isValidStaffPin('12345'), false);
  assert.equal(isValidStaffPin('1234567'), false);
  assert.equal(isValidStaffPin('12ab56'), false);
  assert.equal(isValidStaffPin(''), false);
});

test('UNIFIED_ADMIN_PIN_HASH is a valid 64-char SHA-256 hex digest and verifyUnifiedAdminPin checks hashes', async () => {
  assert.equal(SHA256_HEX_REGEX.test(UNIFIED_ADMIN_PIN_HASH), true);
  const customHash = await sha256Hex('654321');
  assert.equal(await verifyUnifiedAdminPin('654321', customHash), true);
  assert.equal(await verifyUnifiedAdminPin('123456', customHash), false);
  assert.equal(await verifyUnifiedAdminPin('6543', customHash), false);
});

test('createUnifiedAdminUser produces active USR-ADMIN account with full permissions', () => {
  const admin = createUnifiedAdminUser();
  assert.equal(admin.id, 'USR-ADMIN');
  assert.equal(admin.accessRole, 'Admin');
  assert.equal(admin.active, true);
  assert.ok(admin.permissions.length > 0);
});
