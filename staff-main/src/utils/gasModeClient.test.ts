import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GAS_URL,
  fetchStaffRbacFromGas,
  getEffectiveGasUrl,
  isValidStaffPin,
  readGasModeConfig,
  verifyPinAgainstGasRbac,
} from './gasModeClient';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

test('PROD mode falls back to DEFAULT_GAS_URL on a fresh device with empty storage', () => {
  const storage = createMemoryStorage();
  const config = readGasModeConfig('PROD', storage);
  assert.equal(config.gasUrl, DEFAULT_GAS_URL);
  assert.equal(getEffectiveGasUrl('PROD', storage), DEFAULT_GAS_URL);
});

test('isValidStaffPin strictly enforces 6-digit PINs and rejects 4-digit or invalid PINs', () => {
  assert.equal(isValidStaffPin('1234'), false);
  assert.equal(isValidStaffPin('12345'), false);
  assert.equal(isValidStaffPin('110826'), true);
  assert.equal(isValidStaffPin('770826'), true);
  assert.equal(isValidStaffPin('123'), false);
  assert.equal(isValidStaffPin('1234567'), false);
  assert.equal(isValidStaffPin('1108ab'), false);
});

test('fetchStaffRbacFromGas and verifyPinAgainstGasRbac authenticate 6-digit department head PINs from 01_staff_rbac', async () => {
  let requestedUrl = '';
  const mockFetch: typeof fetch = async (input) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        ok: true,
        users: [
          {
            staff_id: 'STF-HEAD-01',
            full_name: 'หัวหน้าแผนกช่างอาคาร',
            role: 'CHIEF_ENG',
            department_code: 'ENG',
            allowed_tabs_json: '["home","staff","form","portal","summary"]',
            pin: '110826',
            status: 'ACTIVE',
          },
          {
            staff_id: 'STF-HEAD-07',
            full_name: 'หัวหน้าแผนกควบคุมระบบ',
            role: 'ADMIN',
            department_code: 'OPS',
            pin: '770826',
            status: 'ACTIVE',
          },
          {
            staff_id: 'STF-LOCKED',
            full_name: 'บัญชีถูกระงับ',
            role: 'TECH',
            pin: '330826',
            status: 'INACTIVE',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const rows = await fetchStaffRbacFromGas(undefined, mockFetch);
  assert.equal(rows.length, 3);
  assert.ok(requestedUrl.startsWith(DEFAULT_GAS_URL));
  assert.ok(requestedUrl.includes('action=get_users'));
  assert.ok(requestedUrl.includes('sheet=01_staff_rbac'));

  const headLogin = await verifyPinAgainstGasRbac('110826', undefined, mockFetch);
  assert.equal(headLogin.ok, true);
  if (headLogin.ok) {
    assert.equal(headLogin.user.id, 'STF-HEAD-01');
    assert.equal(headLogin.user.name, 'หัวหน้าแผนกช่างอาคาร');
    assert.equal(headLogin.user.active, true);
    assert.ok(headLogin.user.permissions.includes('staff'));
  }

  const adminHeadLogin = await verifyPinAgainstGasRbac('770826', undefined, mockFetch);
  assert.equal(adminHeadLogin.ok, true);
  if (adminHeadLogin.ok) {
    assert.equal(adminHeadLogin.user.accessRole, 'Admin');
  }

  const lockedLogin = await verifyPinAgainstGasRbac('330826', undefined, mockFetch);
  assert.equal(lockedLogin.ok, false);

  const wrongLogin = await verifyPinAgainstGasRbac('555555', undefined, mockFetch);
  assert.equal(wrongLogin.ok, false);
});
