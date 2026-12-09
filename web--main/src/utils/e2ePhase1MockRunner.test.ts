import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHASE1_UAT_CHECKLIST_TEMPLATE,
  formatPhase1UatReportText,
  runPhase1EndToEndMockFlow,
} from './e2ePhase1MockRunner';
import {
  closeWorkOrderWithSignOff,
  createInitialStaffDemoState,
} from './staffLiveDemoLogic';

test('Phase 1 E2E Mock Flow (Building HVAC + Standalone OBD2) passes all 5 steps with zero duplication', () => {
  const report = runPhase1EndToEndMockFlow({ scenarioId: 'building_hvac' });

  assert.equal(report.allPassed, true);
  assert.equal(report.passedCount, 5);
  assert.equal(report.totalCount, 5);
  assert.equal(report.primaryAddonModule, 'field_diag');
  assert.equal(report.standaloneAddonModule, 'obd2');

  // Verify Deep Link & Linked Context
  assert.ok(report.deepLinkPreview.includes(`job_id=${encodeURIComponent(report.jobId)}`));
  assert.equal(report.linkedLaunchContext?.mode, 'linked');
  assert.equal(report.linkedLaunchContext?.context.job_id, report.jobId);

  // Verify Integrity Audit of the single work order
  assert.equal(report.integrityAudit.singleJobHistoryComplete, true);
  assert.equal(report.integrityAudit.uniqueAddonEventsCount, 2);
  assert.equal(report.integrityAudit.duplicateLogsCount, 0);
  assert.equal(report.integrityAudit.duplicatePartsCount, 0);
  assert.equal(report.integrityAudit.hasLinkedAddonResult, true);
  assert.equal(report.integrityAudit.hasStandaloneLateBoundResult, true);
  assert.equal(report.integrityAudit.standaloneOriginPreserved, true);
  assert.equal(report.integrityAudit.idempotencyDuplicateBlocked, true);
  assert.equal(report.integrityAudit.crossTenantBlocked, true);
  assert.equal(report.integrityAudit.hasClosingSignOffReport, true);
  assert.equal(report.integrityAudit.duplicateClosingBlocked, true);

  // Verify final work order timeline has exactly 5 chronological entries
  assert.ok(report.finalWorkOrder);
  assert.equal(report.finalWorkOrder.status, 'ดำเนินการเสร็จสิ้น');
  assert.equal(report.finalWorkOrder.logs.length, 5);
  assert.equal(report.finalWorkOrder.addonResults?.length, 2);
  assert.equal(report.closingReport?.attachedEventIds.length, 2);
  assert.match(report.closingReport?.reportNo ?? '', /^RPT-/);
  assert.match(report.closingReport?.signatureCode ?? '', /^SIG-/);
});

test('Phase 1 E2E Mock Flow (Automotive OBD2 + Standalone Field Diag) passes all 5 steps and keeps single history intact', () => {
  const report = runPhase1EndToEndMockFlow({ scenarioId: 'automotive_obd2' });

  assert.equal(report.allPassed, true);
  assert.equal(report.passedCount, 5);
  assert.equal(report.primaryAddonModule, 'obd2');
  assert.equal(report.standaloneAddonModule, 'field_diag');
  assert.equal(report.integrityAudit.singleJobHistoryComplete, true);
  assert.equal(report.integrityAudit.duplicateLogsCount, 0);
  assert.equal(report.integrityAudit.duplicatePartsCount, 0);

  // Ensure both OBD2 DTC and Standalone field_diag results appear in the single work order logs
  const combinedLogs = (report.finalWorkOrder?.logs ?? []).map((l) => l.note).join('\n');
  assert.match(combinedLogs, /P0122/);
  assert.match(combinedLogs, /\[ผลวิเคราะห์หน้างาน\]/);
  assert.match(combinedLogs, /RPT-/);
});

test('closeWorkOrderWithSignOff validates required inputs and blocks closing the same job twice', () => {
  const initial = createInitialStaffDemoState();
  const targetId = initial.workOrders[0].id;

  const invalid = closeWorkOrderWithSignOff(initial, {
    orderId: targetId,
    signedByTechnician: 'ช่างสมชาย',
    signedByCustomer: '',
    closingSummary: 'ทดสอบ',
  });
  assert.equal(invalid.ok, false);

  const closed = closeWorkOrderWithSignOff(initial, {
    orderId: targetId,
    signedByTechnician: 'ช่างสมชาย',
    signedByCustomer: 'คุณวิภา ผู้ตรวจรับ',
    closingSummary: 'เปลี่ยนอะไหล่และทดสอบเดินเครื่องเรียบร้อย',
  });
  assert.equal(closed.ok, true);
  assert.ok(closed.report);

  const secondClose = closeWorkOrderWithSignOff(closed.state, {
    orderId: targetId,
    signedByTechnician: 'ช่างสมชาย',
    signedByCustomer: 'คุณวิภา ผู้ตรวจรับ',
    closingSummary: 'พยายามปิดงานซ้ำ',
  });
  assert.equal(secondClose.ok, false);
});

test('formatPhase1UatReportText outputs complete Thai UAT summary for pilot customer delivery', () => {
  const report = runPhase1EndToEndMockFlow({ scenarioId: 'building_hvac' });
  const text = formatPhase1UatReportText(
    report,
    PHASE1_UAT_CHECKLIST_TEMPLATE.map((i) => i.id)
  );

  assert.match(text, /Phase 1 E2E & UAT/);
  assert.match(text, /5\/5 ขั้นตอน/);
  assert.match(text, /8\/8 รายการ/);
  assert.match(text, new RegExp(report.jobId));
  assert.match(text, /Log ซ้ำ 0/);
});
