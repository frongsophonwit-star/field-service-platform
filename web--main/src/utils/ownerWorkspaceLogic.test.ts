import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFuturePlan,
  addQuotation,
  buildMaRenewalLineMessage,
  computeBillingCollectedTotal,
  computeDatePlusDays,
  cycleFuturePlanStage,
  exportFullOwnerBackupJson,
  getWarrantyAlerts,
  INITIAL_OWNER_EXTRAS,
  parseStoredOwnerExtras,
  removeBillingRecord,
  removeFuturePlan,
  removeQuotation,
  updateQuotationStatus,
  upsertBillingRecord,
} from './ownerWorkspaceLogic.ts';
import { INITIAL_SAAS_APPS } from './saasControlLogic.ts';
import { buildPmChecklistCsv, PM_CHECKLIST_SAMPLE } from '../data/portfolioData.ts';

test('Quotation CRUD validates inputs, generates doc numbers, and updates status', () => {
  const bad = addQuotation([], {
    clientName: 'A',
    clientContact: '',
    projectTitle: 'X',
    scopeSummary: '',
    oneTimePriceThb: 10000,
    monthlyFeeThb: 2500,
    monthlySetupFeeThb: 0,
    validDays: 15,
    optionFocus: 'BOTH',
    status: 'DRAFT',
    notes: '',
  });
  assert.equal(bad.ok, false);

  const ok = addQuotation(
    [],
    {
      clientName: 'เธเธฃเธดเธฉเธฑเธ— เนเธเธฃเธเธ”เน เธเธญเธเนเธ” เธเธณเธเธฑเธ”',
      clientContact: 'เธเธธเธ“เธเธเธ”เธฅ',
      projectTitle: 'เธฃเธฐเธเธเนเธเนเธเธเนเธญเธกเธญเธฒเธเธฒเธฃ + LINE OA',
      scopeSummary: 'เธฃเธฐเธเธเธเธฒเธเธเนเธฒเธเนเธฅเธฐเธเธฅเธฑเธเธญเธฐเนเธซเธฅเนเธเธฃเธเธงเธเธเธฃ',
      oneTimePriceThb: 20000,
      monthlyFeeThb: 3500,
      monthlySetupFeeThb: 2000,
      validDays: 15,
      optionFocus: 'BOTH',
      status: 'SENT',
      notes: 'เธเธฃเธฐเธเธฑเธ 30 เธงเธฑเธ',
    },
    '2026-12-03'
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.value?.length, 1);
  assert.equal(ok.value?.[0].docNumber, 'QT-20261203-001');
  assert.equal(computeDatePlusDays('2026-12-03', 15), '2026-12-18');

  const accepted = updateQuotationStatus(ok.value!, ok.value![0].id, 'ACCEPTED');
  assert.equal(accepted[0].status, 'ACCEPTED');

  const cleared = removeQuotation(accepted, accepted[0].id);
  assert.equal(cleared.length, 0);
});

test('Monthly Billing History upserts per app/month, sums collected THB, and removes cleanly', () => {
  const sampleApp = INITIAL_SAAS_APPS[1];
  const invoiced = upsertBillingRecord(
    [],
    sampleApp,
    '2026-12',
    'INVOICED',
    'เธชเนเธเนเธเนเธเนเธเธซเธเธตเนเนเธฅเนเธง',
    '2026-12-01'
  );
  assert.equal(invoiced.length, 1);
  assert.equal(computeBillingCollectedTotal(invoiced), 0);

  const paid = upsertBillingRecord(
    invoiced,
    sampleApp,
    '2026-12',
    'PAID',
    'เธฃเธฑเธเนเธญเธเน€เธฃเธตเธขเธเธฃเนเธญเธข',
    '2026-12-05'
  );
  assert.equal(paid.length, 1);
  assert.equal(paid[0].status, 'PAID');
  assert.equal(computeBillingCollectedTotal(paid), 3500);

  const afterRemove = removeBillingRecord(paid, paid[0].id);
  assert.equal(afterRemove.length, 0);
});

test('Warranty alerts flag 7-day expiring and expired One-Time deals and generate Line MA renewal copy', () => {
  const refNow = new Date('2026-06-25T10:00:00Z');
  const soonApp = {
    ...INITIAL_SAAS_APPS[0],
    id: 'ot-soon',
    handoverDate: '2026-05-30', // 30 days -> 2026-06-29 (4 days left -> urgent!)
    warrantyDays: 30,
  };
  const safeApp = {
    ...INITIAL_SAAS_APPS[0],
    id: 'ot-safe',
    handoverDate: '2026-06-20', // 25 days left -> not urgent
    warrantyDays: 30,
  };

  const alerts = getWarrantyAlerts([safeApp, soonApp], {}, refNow);
  assert.equal(alerts[0].app.id, 'ot-soon');
  assert.equal(alerts[0].isUrgent, true);
  assert.equal(alerts[1].isUrgent, false);

  const msg = buildMaRenewalLineMessage(alerts[0].app, alerts[0].warranty);
  assert.match(msg, /Galaxy Place/);
  assert.match(msg, /MA/);

  // Once marked RENEWED, urgent flag clears
  const renewedAlerts = getWarrantyAlerts(
    [soonApp],
    { 'ot-soon': 'RENEWED' },
    refNow
  );
  assert.equal(renewedAlerts[0].isUrgent, false);
});

test('Future Plans roadmap supports adding, cycling stages, removing, and backup serialization', () => {
  const added = addFuturePlan(
    [],
    {
      title: 'เธฃเธฐเธเธเธ•เธฃเธงเธเน€เธเนเธ Chiller เธฃเธฒเธขเธงเธฑเธ',
      category: 'เธฃเธฐเธเธเนเธซเธกเน',
      targetNote: 'เน€เธ•เธฃเธตเธขเธกเธเธฒเธขเนเธซเนเนเธฃเธเนเธฃเธกเนเธฅเธฐเธญเธฒเธเธฒเธฃเธชเธณเธเธฑเธเธเธฒเธ',
    },
    '2026-12-03'
  );
  assert.equal(added.ok, true);
  assert.equal(added.value?.[0].stage, 'PLANNED');

  const building = cycleFuturePlanStage(added.value!, added.value![0].id);
  assert.equal(building[0].stage, 'BUILDING');

  const ready = cycleFuturePlanStage(building, building[0].id);
  assert.equal(ready[0].stage, 'READY');

  const backupJson = exportFullOwnerBackupJson(INITIAL_SAAS_APPS, {
    ...INITIAL_OWNER_EXTRAS,
    futurePlans: ready,
  });
  const parsed = JSON.parse(backupJson);
  assert.equal(parsed.version, 6);
  assert.equal(parsed.extras.futurePlans[0].stage, 'READY');

  const restored = parseStoredOwnerExtras(JSON.stringify(parsed.extras));
  assert.equal(restored.futurePlans.length, 1);

  assert.equal(removeFuturePlan(ready, ready[0].id).length, 0);
});

test('PM Checklist Sample builds valid UTF-8 BOM CSV with all sample items', () => {
  assert.ok(PM_CHECKLIST_SAMPLE.length >= 6);
  const csv = buildPmChecklistCsv();
  assert.ok(csv.startsWith('\uFEFF'));
  assert.match(csv, /PM-EL-01/);
  assert.match(csv, /Clamp Meter/);
});

test('PromptPay EMVCo QR payload generates valid Thai PromptPay format with CRC-16 checksum', async () => {
  const { buildPromptPayPayload, computeCrc16Ccitt, validatePromptPayId } = await import(
    './promptPay.ts'
  );

  assert.equal(validatePromptPayId('02-000-TECH (ฝ่ายปฏิบัติการกลาง)').ok, true);
  assert.equal(validatePromptPayId('12345').ok, false);

  const dynamicQr = buildPromptPayPayload('02-000-TECH (ฝ่ายปฏิบัติการกลาง)', 3500);
  assert.ok(dynamicQr);
  assert.ok(dynamicQr.startsWith('000201010212'));
  assert.ok(dynamicQr.includes('A000000677010111'));
  assert.ok(dynamicQr.includes('01130066803848064'));
  assert.ok(dynamicQr.includes('5303764'));
  assert.ok(dynamicQr.includes('54073500.00'));
  const bodyWithoutCrc = dynamicQr.slice(0, -4);
  const crc = dynamicQr.slice(-4);
  assert.equal(crc, computeCrc16Ccitt(bodyWithoutCrc));

  const taxIdQr = buildPromptPayPayload('1234567890123');
  assert.ok(taxIdQr);
  assert.ok(taxIdQr.startsWith('000201010211'));
  assert.ok(taxIdQr.includes('02131234567890123'));
});

test('Finance ledger aggregates One-Time + Recurring income minus expenses and neutralizes CSV formula injection', async () => {
  const { addExpense, buildFinanceLedgerCsv, computeFinanceSummary, removeExpense } =
    await import('./ownerWorkspaceLogic.ts');

  const added = addExpense([], {
    date: '2026-12-03',
    category: 'เธเนเธฒ LINE OA / API',
    description: '=SUM(A1:A5) เธเนเธฒเนเธเนเธเน€เธเธเธเนเธญเธเธงเธฒเธก',
    amountThb: 1200,
  });
  assert.equal(added.ok, true);
  assert.equal(added.value?.length, 1);

  const summary = computeFinanceSummary(
    INITIAL_SAAS_APPS,
    INITIAL_OWNER_EXTRAS.billingHistory,
    added.value!
  );
  assert.equal(summary.oneTimeIncomeThb, 18000);
  assert.equal(summary.recurringIncomeThb, 3500);
  assert.equal(summary.totalExpensesThb, 1200);
  assert.equal(summary.netProfitThb, 20300);

  const csv = buildFinanceLedgerCsv(
    INITIAL_SAAS_APPS,
    INITIAL_OWNER_EXTRAS.billingHistory,
    added.value!
  );
  assert.ok(csv.startsWith('\uFEFF'));
  // Neutralized leading '=' with single quote to block CSV formula injection
  assert.ok(csv.includes(`"'=SUM(A1:A5)`));
  assert.equal(removeExpense(added.value!, added.value![0].id).length, 0);
});

test('Preliminary Lead Quotation generates QT-EST-YYYYMMDD-XXX, marks stage LEAD, and persists through parseStoredOwnerExtras', async () => {
  const { generatePreliminaryQuotationDocNumber, upsertLeadQuotation } = await import(
    './ownerWorkspaceLogic.ts'
  );

  const docNo = generatePreliminaryQuotationDocNumber([], '2026-12-07');
  assert.equal(docNo, 'QT-EST-20261207-001');

  const res = upsertLeadQuotation(
    [],
    {
      docNumber: docNo,
      clientName: 'เธเธดเธ•เธดเธเธธเธเธเธฅเธญเธฒเธเธฒเธฃเธเธธเธ” เน€เธ”เธญเธฐ เธชเธเธฒเธข',
      clientContact: '089-111-2222',
      packageName: 'Pro Setup (เธ•เธดเธ”เธ•เธฑเนเธเธเธฃเธเธฃเธฐเธเธ)',
      priceRangeDisplay: 'เธฟ7,500โ€“เธฟ12,000',
      estimatedBasePriceThb: 7500,
      estimatedMonthlyThb: 0,
      scopeItems: ['เธ•เธดเธ”เธ•เธฑเนเธเธฃเธฐเธเธเนเธเนเธเธเนเธญเธก + เนเธเธ PM + LINE OA'],
      selectedAddons: ['เธเธฃเธดเธเธฒเธฃเน€เธเนเธฒเธชเธณเธฃเธงเธเธซเธเนเธฒเธเธฒเธเนเธฅเธฐเธ•เธดเธ”เธเนเธฒเธข QR Code เธเธทเนเธเธ—เธตเน เธเธ—เธก./เธเธฃเธดเธกเธ“เธ‘เธฅ (+เธฟ2,500/เธงเธฑเธ)'],
      customerNote: 'เธ•เนเธญเธเธเธฒเธฃเน€เธเนเธฒเธชเธณเธฃเธงเธเธงเธฑเธเน€เธชเธฒเธฃเน',
      confirmedByCustomer: true,
    },
    '2026-12-07'
  );

  assert.equal(res.ok, true);
  assert.equal(res.created?.stage, 'LEAD');
  assert.equal(res.created?.docNumber, 'QT-EST-20261207-001');
  assert.equal(
    computeDatePlusDays(res.created!.createdDate, res.created!.validDays),
    '2026-12-22'
  );

  const restored = parseStoredOwnerExtras(
    JSON.stringify({ ...INITIAL_OWNER_EXTRAS, quotations: res.value })
  );
  assert.equal(restored.quotations[0].stage, 'LEAD');
  assert.equal(restored.quotations[0].priceRangeDisplay, 'เธฟ7,500โ€“เธฟ12,000');
  assert.equal(restored.quotations[0].leadRequestConfirmed, true);
});



