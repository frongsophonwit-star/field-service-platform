import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyActionError,
  clearActionFeedback,
  formatActionFeedbackCopyText,
  getActiveActionFeedback,
  reportActionError,
  reportOfflineLocalSaved,
  reportRbacDenied,
  reportValidationError,
} from './actionFeedback';
import {
  DEFAULT_GAS_PROD_URL,
  GAS_WEBAPP_URL_STORAGE_KEY,
  getEffectiveGasUrl,
  getEffectiveGasUrlInfo,
  isConfiguredGasWebAppUrl,
  resetEffectiveGasUrlToDefault,
  saveEffectiveGasUrl,
} from '../config/defaultEndpoints';
import { canClaimRepairJob } from './orgRoleHelper';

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

test('actionFeedback classifies Offline and Offline + Local Device Only truthfully', () => {
  clearActionFeedback();
  const offlineOnly = classifyActionError(new TypeError('Failed to fetch'), {
    actionName: 'ดึงข้อมูลจาก Google Sheets',
    isOffline: true,
  });
  assert.equal(offlineOnly.category, 'OFFLINE');
  assert.match(offlineOnly.headline, /ไม่มีสัญญาณอินเทอร์เน็ต \(Offline\)/);

  const localSaved = reportOfflineLocalSaved('ส่งใบแจ้งซ่อม', 'WO-N-2612-0001');
  assert.equal(localSaved.category, 'OFFLINE');
  assert.equal(localSaved.savedLocally, true);
  assert.match(localSaved.headline, /Local Device Only/);
  assert.equal(getActiveActionFeedback()?.id, localSaved.id);
});

test('actionFeedback classifies AbortError / 18s timeout truthfully', () => {
  const abortErr = new Error('The operation was aborted');
  abortErr.name = 'AbortError';
  const result = classifyActionError(abortErr, {
    actionName: 'ทดสอบเชื่อมต่อ Apps Script',
    timeoutSeconds: 18,
  });
  assert.equal(result.category, 'TIMEOUT');
  assert.match(result.headline, /หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ \(เกิน 18 วินาที\)/);
});

test('actionFeedback classifies HTTP errors, text/html responses, and missing Apps Script URL', () => {
  const http500 = classifyActionError(new Error('HTTP 500 Internal Server Error'), {
    actionName: 'ซิงก์ข้อมูล',
    httpStatus: 500,
  });
  assert.equal(http500.category, 'SERVER_ERROR');
  assert.match(http500.headline, /HTTP 500/);

  const htmlResp = classifyActionError(new Error('เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON'), {
    actionName: 'ดึงข้อมูลชีต',
    httpStatus: 200,
    contentType: 'text/html; charset=utf-8',
  });
  assert.equal(htmlResp.category, 'SERVER_ERROR');
  assert.match(htmlResp.headline, /text\/html ไม่ใช่ JSON/);

  const missingUrl = classifyActionError(new Error('ยังไม่ได้ตั้งค่า Apps Script URL'), {
    actionName: 'ทดสอบเชื่อมต่อ',
  });
  assert.equal(missingUrl.category, 'SERVER_ERROR');
  assert.match(missingUrl.headline, /ยังไม่ได้ตั้งค่า Apps Script URL/);
});

test('actionFeedback classifies RBAC, Validation, and Runtime/Storage errors and formats copy text', () => {
  const rbac = reportRbacDenied(
    'รับงานซ่อม',
    'HOUSEKEEPING',
    'เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น'
  );
  assert.equal(rbac.category, 'RBAC');
  assert.match(rbac.headline, /HOUSEKEEPING/);
  assert.match(rbac.headline, /เฉพาะสตาฟช่าง\/หัวหน้าช่าง\/รองหัวหน้าช่างเท่านั้น/);

  const validation = reportValidationError(
    'ส่งใบแจ้งซ่อม',
    ['ประเภทปัญหา (อื่นๆ)'],
    'กรุณาระบุประเภทปัญหา (อื่นๆ)'
  );
  assert.equal(validation.category, 'VALIDATION');
  assert.deepEqual(validation.missingFields, ['ประเภทปัญหา (อื่นๆ)']);

  const quotaErr = new Error('Storage quota exceeded');
  quotaErr.name = 'QuotaExceededError';
  const runtime = reportActionError(quotaErr, { actionName: 'บันทึกข้อมูลลงเครื่อง' });
  assert.equal(runtime.category, 'RUNTIME');
  assert.match(runtime.headline, /QuotaExceededError/);

  const copyText = formatActionFeedbackCopyText(runtime);
  assert.match(copyText, /บันทึกข้อมูลลงเครื่อง/);
  assert.match(copyText, /QuotaExceededError/);
  assert.match(copyText, /เวลา:/);
});

test('getEffectiveGasUrl reads localStorage first and falls back to DEFAULT_GAS_PROD_URL when empty', () => {
  const storage = createMemoryStorage();
  // Empty storage (Clear Site Data / Incognito) -> DEFAULT_GAS_PROD_URL
  assert.equal(getEffectiveGasUrl(storage), DEFAULT_GAS_PROD_URL);
  assert.equal(getEffectiveGasUrlInfo(storage).source, 'default_prod');

  // Custom URL saved in localStorage -> returns localStorage value
  const customExecUrl = 'https://script.google.com/macros/s/AKfycbTestDeployment123/exec';
  saveEffectiveGasUrl(customExecUrl, storage);
  assert.equal(storage.getItem(GAS_WEBAPP_URL_STORAGE_KEY), customExecUrl);
  assert.equal(getEffectiveGasUrl(storage), customExecUrl);
  assert.equal(getEffectiveGasUrlInfo(storage).source, 'localStorage');
  assert.equal(isConfiguredGasWebAppUrl(customExecUrl), true);
  assert.equal(isConfiguredGasWebAppUrl('วาง_PROD_EXEC_URL_ของคุณที่นี่'), false);

  // Reset restores DEFAULT_GAS_PROD_URL
  const restored = resetEffectiveGasUrlToDefault(storage);
  assert.equal(restored, DEFAULT_GAS_PROD_URL);
  assert.equal(getEffectiveGasUrl(storage), DEFAULT_GAS_PROD_URL);
});

test('canClaimRepairJob strictly permits ONLY 3 engineering groups and blocks all other roles', () => {
  // Permitted 3 engineering groups
  assert.equal(canClaimRepairJob({ role: 'TECH', department: 'ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'STAFF', department: 'แผนกช่างอาคาร (MEP)' }), true);
  assert.equal(canClaimRepairJob({ orgRole: 'CHIEF_ENG', department: 'MEP' }), true);
  assert.equal(canClaimRepairJob({ orgRole: 'DEPUTY_CHIEF_ENG', department: 'MEP' }), true);
  assert.equal(canClaimRepairJob({ role: 'ASSISTANT_CHIEF_ENG', department: 'ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'SUB_CHIEF_ENG', department: 'ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'LEAD_TECH', department: 'MEP' }), true);

  // Strictly blocked non-engineering roles
  assert.equal(canClaimRepairJob({ orgRole: 'HOUSEKEEPING', department: 'แผนกแม่บ้าน (Housekeeping)' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'SECURITY', department: 'แผนก รปภ. (Security)' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'FINANCE', department: 'แผนกบัญชีการเงิน (Finance)' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'MANAGER', department: 'ผู้จัดการอาคาร (Manager)' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'VP' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'PRESIDENT', accessRole: 'Admin' }), false);
  assert.equal(canClaimRepairJob({ role: 'STAFF', department: 'แผนกแม่บ้าน (Housekeeping)' }), false);
});
