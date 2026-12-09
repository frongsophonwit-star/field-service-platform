import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSaasApp,
  applyAppPaymentConfirmed,
  applyAppStatusToggle,
  computeChecklistProgress,
  computeSaasSummary,
  computeWarrantyStatus,
  createEmptyChecklist,
  exportSaasConfigJson,
  filterProjectsByDealType,
  HANDOVER_CHECKLIST_STEPS,
  INITIAL_SAAS_APPS,
  parseSaasImportJson,
  removeSaasApp,
  toggleHandoverChecklistStep,
  updateSaasApp,
} from './saasControlLogic.ts';
import { generateStandaloneHtml } from './standaloneExport.ts';
import {
  INITIAL_CASE_STUDIES,
  INITIAL_CERTIFICATIONS,
  INITIAL_PROFILE,
} from '../data/portfolioData.ts';

test('computeWarrantyStatus accurately counts down 30-day bug warranty across active, expiring soon, and expired states', () => {
  const refNow = new Date('2026-06-20T10:00:00Z');

  const active = computeWarrantyStatus('2026-06-10', 30, refNow);
  assert.equal(active.state, 'ACTIVE');
  assert.equal(active.daysRemaining, 20);
  assert.equal(active.warrantyEndDate, '2026-07-10');

  const soon = computeWarrantyStatus('2026-05-24', 30, refNow);
  assert.equal(soon.state, 'EXPIRING_SOON');
  assert.equal(soon.daysRemaining, 3);

  const expired = computeWarrantyStatus('2026-05-01', 30, refNow);
  assert.equal(expired.state, 'EXPIRED');
  assert.equal(expired.daysRemaining, 0);
});

test('computeSaasSummary separates One-Time License sales and Active Monthly SaaS MRR accurately', () => {
  const refNow = new Date('2026-06-20T10:00:00Z');
  const fullDone = {
    transfer_sheet: true,
    transfer_drive: true,
    deploy_gas_client: true,
    setup_line_oa: true,
    run_reset_client: true,
    handover_master_pw: true,
  };

  const sample = [
    {
      ...INITIAL_SAAS_APPS[0],
      id: 'ot-1',
      dealType: 'ONE_TIME' as const,
      salePriceThb: 18000,
      handoverDate: '2026-06-15',
      warrantyDays: 30,
      handoverChecklist: createEmptyChecklist(),
    },
    {
      ...INITIAL_SAAS_APPS[0],
      id: 'ot-2',
      dealType: 'ONE_TIME' as const,
      salePriceThb: 12000,
      handoverDate: '2026-04-01',
      warrantyDays: 30,
      handoverChecklist: fullDone,
    },
    {
      ...INITIAL_SAAS_APPS[1],
      id: 'ms-1',
      dealType: 'MONTHLY_SAAS' as const,
      monthlyFeeThb: 3500,
      status: 'ACTIVE' as const,
      paymentState: 'PAID' as const,
    },
    {
      ...INITIAL_SAAS_APPS[1],
      id: 'ms-2',
      dealType: 'MONTHLY_SAAS' as const,
      monthlyFeeThb: 2500,
      status: 'SUSPENDED' as const,
      paymentState: 'PENDING' as const,
    },
  ];

  const summary = computeSaasSummary(sample, refNow);
  assert.equal(summary.totalOneTimeSales, 30000);
  assert.equal(summary.oneTimeCount, 2);
  assert.equal(summary.activeWarrantyCount, 1);
  assert.equal(summary.incompleteHandoverCount, 1);
  assert.equal(summary.totalMrr, 6000);
  assert.equal(summary.activeMrr, 3500);
  assert.equal(summary.monthlyCount, 2);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.suspendedCount, 1);
  assert.equal(summary.pendingPaymentCount, 1);
});

test('handover checklist includes 6 transfer/reset steps and updates completion accurately', () => {
  assert.equal(HANDOVER_CHECKLIST_STEPS.length, 6);
  assert.ok(
    HANDOVER_CHECKLIST_STEPS.some((s) => s.key === 'run_reset_client')
  );
  const start = INITIAL_SAAS_APPS;
  const firstId = start[0].id;
  const before = computeChecklistProgress(start[0].handoverChecklist);
  assert.equal(before.completed, 4);
  assert.equal(before.total, 6);
  assert.equal(before.isComplete, false);

  const step1 = toggleHandoverChecklistStep(start, firstId, 'run_reset_client');
  const step2 = toggleHandoverChecklistStep(step1, firstId, 'handover_master_pw');
  const after = computeChecklistProgress(step2[0].handoverChecklist);
  assert.equal(after.completed, 6);
  assert.equal(after.isComplete, true);
});

test('Multi-Project local CRUD supports One-Time License and Monthly SaaS plus JSON export/import round-trip', () => {
  const addedOneTime = addSaasApp(
    INITIAL_SAAS_APPS,
    {
      dealType: 'ONE_TIME',
      appName: 'ระบบแจ้งซ่อมอาคาร B',
      companyName: 'ABC Building',
      clientContact: 'คุณวิชัย',
      projectNotes: 'ขายขาดพร้อมคู่มือ',
      salePriceThb: 22000,
      handoverDate: '2026-06-15',
      warrantyDays: 30,
      monthlyFeeThb: 0,
      dueDay: 1,
    },
    () => 'proj-new-ot'
  );
  assert.equal(addedOneTime.ok, true);
  assert.equal(filterProjectsByDealType(addedOneTime.value!, 'ONE_TIME').length, 2);

  const addedSaas = addSaasApp(
    addedOneTime.value!,
    {
      dealType: 'MONTHLY_SAAS',
      appName: 'ระบบ PM คอนโด C',
      companyName: 'C Condo',
      clientContact: 'คุณสมหญิง',
      projectNotes: 'ดูแลรายเดือนพร้อมสำรองข้อมูล',
      salePriceThb: 0,
      handoverDate: '2026-06-15',
      warrantyDays: 30,
      monthlyFeeThb: 4000,
      dueDay: 10,
    },
    () => 'proj-new-saas'
  );
  assert.equal(addedSaas.ok, true);

  const updated = updateSaasApp(addedSaas.value!, 'proj-new-saas', {
    dealType: 'MONTHLY_SAAS',
    appName: 'ระบบ PM คอนโด C (Pro)',
    companyName: 'C Condo',
    clientContact: 'คุณสมหญิง',
    projectNotes: 'แพ็กเกจ Pro',
    salePriceThb: 0,
    handoverDate: '2026-06-15',
    warrantyDays: 30,
    monthlyFeeThb: 4500,
    dueDay: 15,
  });
  assert.equal(updated.ok, true);

  const paid = applyAppPaymentConfirmed(updated.value!, 'proj-new-saas', '2026-06');
  assert.equal(paid[0].paymentState, 'PAID');

  const suspended = applyAppStatusToggle(paid, 'proj-new-saas', 'SUSPENDED');
  assert.equal(suspended[0].status, 'SUSPENDED');

  const exportedJson = exportSaasConfigJson(suspended);
  const reimported = parseSaasImportJson(exportedJson);
  assert.equal(reimported.ok, true);
  assert.equal(reimported.value?.length, 4);
  assert.equal(reimported.value?.[0].appName, 'ระบบ PM คอนโด C (Pro)');

  const removed = removeSaasApp(reimported.value!, 'proj-new-saas');
  assert.equal(removed.length, 3);
});

test('Read-Only standalone HTML export never leaks Owner Workspace or System Settings data', () => {
  const html = generateStandaloneHtml(
    INITIAL_PROFILE,
    INITIAL_CERTIFICATIONS,
    INITIAL_CASE_STUDIES
  );
  assert.doesNotMatch(html, /owner-saas-control/);
  assert.doesNotMatch(html, /owner-tab-settings/);
  assert.doesNotMatch(html, /OWNER_SECRET_KEY/);
  assert.doesNotMatch(html, /owner_dashboard/);
  assert.doesNotMatch(html, /owner_control/);
});
