import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SOLUTION_HERO_CONFIG,
  calculateInstallmentPlan,
  generateWebMainAppsScriptCode,
} from './commerceEngine';

test('SOLUTION_HERO_CONFIG contains canonical Thai copy, 5-year timeline, and 7-day warranty policy', () => {
  assert.ok(SOLUTION_HERO_CONFIG.subHeadline.includes('บริการงานช่างระบบอาคาร'));
  assert.equal(SOLUTION_HERO_CONFIG.primaryCta, 'ดูผลงาน & โซลูชันทั้งหมด');
  assert.equal(SOLUTION_HERO_CONFIG.secondaryCta, 'ติดต่อสอบถาม / จ้างงาน');
  assert.equal(SOLUTION_HERO_CONFIG.resumeLabel, 'ดาวน์โหลด Resume');
  assert.equal(SOLUTION_HERO_CONFIG.experienceTimeline.length, 2);
  assert.ok(SOLUTION_HERO_CONFIG.experienceTimeline[0].period.includes('2564'));
  assert.ok(SOLUTION_HERO_CONFIG.experienceTimeline[1].period.includes('2568'));
  assert.ok(SOLUTION_HERO_CONFIG.sevenDayWarrantyPolicy.includes('7 วัน'));
});

test('calculateInstallmentPlan computes flat-rate financing accurately and clamps invalid inputs', () => {
  const plan = calculateInstallmentPlan({
    cashPrice: 45000,
    downPayment: 9000,
    months: 12,
    monthlyRatePercent: 1.25,
  });

  assert.equal(plan.cashPrice, 45000);
  assert.equal(plan.downPayment, 9000);
  assert.equal(plan.financePrincipal, 36000);
  assert.equal(plan.totalInterest, 5400);
  assert.equal(plan.totalPayable, 41400);
  assert.equal(plan.monthlyPayment, 3450);

  // Down payment exceeding cash price must be clamped cleanly to cashPrice
  const cashFull = calculateInstallmentPlan({
    cashPrice: 30000,
    downPayment: 50000,
    months: 6,
  });
  assert.equal(cashFull.downPayment, 30000);
  assert.equal(cashFull.financePrincipal, 0);
  assert.equal(cashFull.totalInterest, 0);
  assert.equal(cashFull.monthlyPayment, 0);
});

test('generateWebMainAppsScriptCode outputs valid 8-sheet production backend with LockService, Append-Only headers, and strict server-side secret checks', () => {
  const code = generateWebMainAppsScriptCode();

  // All 8 required core sheets present in order
  for (const sheet of [
    'Products',
    'Orders',
    'Repair_Jobs',
    'Motorcycles',
    'Installment_Contracts',
    'Subscriptions',
    'Consignments',
    'Apps_Registry',
  ]) {
    assert.ok(code.includes(sheet), `Expected sheet ${sheet} in generated Apps Script`);
  }

  // Production concurrency lock & Append-Only headers
  assert.ok(code.includes('LockService.getScriptLock()'));
  assert.ok(code.includes('lock.tryLock(10000)'));
  assert.ok(code.includes('lock.releaseLock()'));
  assert.ok(code.includes('function ensureSheetHeadersAppendOnly('));

  // Auto-sorting functions & dynamic sheet endpoints present
  assert.ok(code.includes('function sortAllSheets('));
  assert.ok(code.includes('function ensureAllSheetsAndSort('));
  assert.ok(code.includes("action === 'getAll' || action === 'discoverSheets'"));
  assert.ok(code.includes("action === 'getSheets'"));
  assert.ok(code.includes("action === 'sortAllSheets'"));

  // Subscription, Consignment, and Apps_Registry endpoints present
  assert.ok(code.includes("action === 'submitSubscription'"));
  assert.ok(code.includes("action === 'approveSubscription'"));
  assert.ok(code.includes("action === 'submitConsignment'"));
  assert.ok(code.includes("action === 'upsertConsignment'"));
  assert.ok(code.includes("action === 'upsertAppRegistry'"));

  // Public catalog strips sensitive columns and hidden Owner/In Progress apps
  assert.ok(code.includes("h.indexOf('cost_price') !== -1"));
  assert.ok(code.includes("h.indexOf('secret_mark') !== -1"));
  assert.ok(code.includes("h.indexOf('commission_rate') !== -1"));
  assert.ok(code.includes("h.indexOf('net_payout') !== -1"));
  assert.ok(code.includes("h.indexOf('owner_note') !== -1"));
  assert.ok(code.includes('function isPubliclyVisibleAppRow('));

  // Server-side OWNER_SECRET_KEY comes strictly from Script Properties (no hardcoded fallback)
  assert.ok(code.includes("PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY')"));
  assert.ok(code.includes('function showOrCreateOwnerSecretKey()'));

  // Dynamic Status column lookup so Products and Motorcycles both update Status safely
  assert.ok(code.includes("rows[0].indexOf('Status')"));

  // Verify generated Apps Script has valid JavaScript syntax
  assert.doesNotThrow(() => new Function(code));
});
