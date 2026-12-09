import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepairTicket, StockTransaction } from '../types';
import {
  DEFAULT_IMPACT_BASELINE,
  buildAnonymizedCaseStudyExport,
  computeBeforeAfterImpact,
  containsUnmaskedPii,
  safePercent,
  safeReductionPercent,
  scrubPiiText,
  validateAndNormalizeBaseline,
} from './impactAnalytics';
import { buildInteractiveDemoScenarios } from './demoScenarios';

function makeTicket(overrides: Partial<RepairTicket>): RepairTicket {
  const created = '2026-10-01T08:00:00.000Z';
  const completed = '2026-10-01T11:00:00.000Z';
  return {
    id: 'JOB-1001',
    timestamp: created,
    name: 'คุณสมชาย ใจดี',
    customerPhone: '089-123-4567',
    department: 'ฝ่ายวิศวกรรมอาคาร',
    issueGroup: 'ระบบปรับอากาศ',
    description: 'ตรวจซ่อมแอร์ชั้น 3',
    imageUrls: [],
    beforePhotoUrls: ['https://example.com/before.jpg'],
    afterPhotoUrls: ['https://example.com/after.jpg'],
    customerSignatureUrl: 'https://example.com/sig.png',
    signedByName: 'คุณวิชัย ผู้ตรวจรับ',
    technician: 'ช่างเอก',
    status: 'ดำเนินการเสร็จสิ้น',
    note: 'เปลี่ยนสายพานและทำความสะอาดคอยล์เย็นเรียบร้อย',
    completedAt: completed,
    history: [],
    updatedAt: completed,
    ...overrides,
  };
}

test('safePercent, safeReductionPercent, and validateAndNormalizeBaseline prevent divide-by-zero and negative inputs', () => {
  assert.equal(safePercent(5, 0), 0);
  assert.equal(safePercent(-3, 10), 0);
  assert.equal(safePercent(15, 10), 100);
  assert.equal(safeReductionPercent(0, 5), null);
  assert.equal(safeReductionPercent(-10, 5), null);
  assert.equal(safeReductionPercent(24, null), null);
  assert.equal(safeReductionPercent(24, 6), 75);

  const badZeroMttr = validateAndNormalizeBaseline({ baselineMttrHours: 0 });
  assert.equal(badZeroMttr.ok, false);

  const badNegPct = validateAndNormalizeBaseline({ baselineErrorRatePct: -5 });
  assert.equal(badNegPct.ok, false);

  const badOverPct = validateAndNormalizeBaseline({ baselineCloseCompletenessPct: 120 });
  assert.equal(badOverPct.ok, false);

  const validWithPiiIndustry = validateAndNormalizeBaseline({
    baselineMttrHours: 20,
    baselineAddonAttachRatePct: 10,
    baselineCloseCompletenessPct: 60,
    baselineErrorRatePct: 25,
    industryLabel: 'ศูนย์บริการ คุณสมชาย 089-123-4567',
  });
  assert.equal(validWithPiiIndustry.ok, true);
  if (validWithPiiIndustry.ok) {
    assert.equal(containsUnmaskedPii(validWithPiiIndustry.baseline.industryLabel || ''), false);
  }
});

test('computeBeforeAfterImpact calculates MTTR, add-on attachment, closure completeness, and isolates is_demo tickets', () => {
  const real1 = makeTicket({
    id: 'JOB-REAL-1',
    timestamp: '2026-10-01T08:00:00.000Z',
    completedAt: '2026-10-01T11:00:00.000Z', // 3.0 hrs
    note: '[ผลวิเคราะห์หน้างาน] ตรวจพบPressure Switch ค้าง | อะไหล่แนะนำ: Pressure Switch',
  });
  const real2 = makeTicket({
    id: 'JOB-REAL-2',
    timestamp: '2026-10-01T09:00:00.000Z',
    completedAt: '2026-10-01T14:00:00.000Z', // 5.0 hrs
    beforePhotoUrls: [],
    afterPhotoUrls: [],
    imageUrls: [],
    customerSignatureUrl: '',
    signedByName: '',
    note: '[ผลสแกน OBD2] พบโค้ด P0300 | รหัส DTC: P0300',
  });
  const demoTicket = makeTicket({
    id: 'DEMO-MEP-99',
    timestamp: '2026-10-01T08:00:00.000Z',
    completedAt: '2026-10-01T09:00:00.000Z', // 1.0 hr — must NOT pollute production!
    is_demo: true,
  });

  const txs: StockTransaction[] = [
    {
      id: 'TX-1',
      timestamp: '2026-10-01T10:30:00.000Z',
      type: 'OUT',
      sku: 'PS-01',
      productName: 'Pressure Switch',
      branch: 'สำนักงานใหญ่',
      qty: 1,
      newQty: 5,
      ref: 'JOB-REAL-1',
      user: 'ช่างเอก',
    },
  ];

  const prodMetrics = computeBeforeAfterImpact(
    [real1, real2, demoTicket],
    txs,
    {
      baselineMttrHours: 20,
      baselineAddonAttachRatePct: 0,
      baselineCloseCompletenessPct: 50,
      baselineErrorRatePct: 40,
    },
    { includeDemo: false }
  );

  assert.equal(prodMetrics.datasetMode, 'PRODUCTION');
  assert.equal(prodMetrics.totalJobs, 2);
  assert.equal(prodMetrics.excludedDemoJobsCount, 1);
  assert.equal(prodMetrics.currentMttrHours, 4); // avg(3, 5) = 4.0 hrs
  assert.equal(prodMetrics.mttrReductionPct, 80); // (20 - 4) / 20 = 80%
  assert.equal(prodMetrics.addonAttachedJobs, 2);
  assert.equal(prodMetrics.engHelperAttachedJobs, 1);
  assert.equal(prodMetrics.obd2AttachedJobs, 1);
  assert.equal(prodMetrics.currentAddonAttachRatePct, 100);
  // real1 completeness = 3/3 (100%), real2 completeness = 1/3 (33.33%) -> avg = 66.7%
  assert.equal(prodMetrics.currentCloseCompletenessPct, 66.7);
  assert.equal(prodMetrics.currentErrorRatePct, 33.3);
  assert.equal(prodMetrics.errorRateReductionPct, 16.8);

  // Empty dataset must never produce NaN or divide-by-zero
  const emptyMetrics = computeBeforeAfterImpact([], [], DEFAULT_IMPACT_BASELINE);
  assert.equal(emptyMetrics.totalJobs, 0);
  assert.equal(emptyMetrics.currentMttrHours, null);
  assert.equal(emptyMetrics.mttrReductionPct, null);
  assert.equal(emptyMetrics.currentAddonAttachRatePct, 0);
  assert.equal(emptyMetrics.currentCloseCompletenessPct, 0);
  assert.equal(emptyMetrics.currentErrorRatePct, null);
});

test('PDPA Anonymizer masks 100% of PII (names, phones, emails, GPS, national IDs, license plates) before export', () => {
  const dirtyText =
    'ลูกค้า คุณสมชาย ใจดี โทร 089-123-4567 อีเมล somchai@company.co.th พิกัด 13.7563, 100.5018 ทะเบียน 1กก 1234 เลขบัตร 1-1007-01234-56-7';
  const cleaned = scrubPiiText(dirtyText, 400);

  assert.equal(cleaned.includes('สมชาย'), false);
  assert.equal(cleaned.includes('089-123-4567'), false);
  assert.equal(cleaned.includes('somchai@company.co.th'), false);
  assert.equal(cleaned.includes('13.7563'), false);
  assert.equal(cleaned.includes('1กก 1234'), false);
  assert.equal(cleaned.includes('1-1007-01234-56-7'), false);
  assert.equal(containsUnmaskedPii(cleaned), false);

  const scenarios = buildInteractiveDemoScenarios();
  const demoMetrics = computeBeforeAfterImpact(
    scenarios.map((s) => s.demoTicket),
    scenarios.flatMap((s) => s.demoTransactions),
    DEFAULT_IMPACT_BASELINE,
    { includeDemo: true }
  );

  const exported = buildAnonymizedCaseStudyExport({
    metrics: demoMetrics,
    baseline: {
      ...DEFAULT_IMPACT_BASELINE,
      industryLabel: 'ศูนย์บริการฟลีต คุณวิชัย 081-999-8888 รถ กข-4567 พิกัด 13.7563, 100.5018',
    },
    packageTier: 'enterprise',
    periodLabel: 'รอบสาธิต Q4 ติดต่อ test@demo.th',
  });

  const serialized = JSON.stringify(exported);
  assert.equal(exported.privacyCompliance, 'PDPA_ANONYMIZED_NO_PII');
  assert.equal(exported.piiStrippedGuarantee, true);
  assert.equal(exported.isDemoDataset, true);
  assert.equal(containsUnmaskedPii(serialized), false);
  assert.equal(serialized.includes('081-999-8888'), false);
  assert.equal(serialized.includes('กข-4567'), false);
  assert.equal(serialized.includes('test@demo.th'), false);
  assert.equal(serialized.includes('13.7563'), false);
});

test('buildInteractiveDemoScenarios delivers 3 isolated verticals tagged is_demo: true with valid Impact metrics', () => {
  const scenarios = buildInteractiveDemoScenarios();
  assert.equal(scenarios.length, 3);
  assert.deepEqual(
    scenarios.map((s) => s.id),
    ['mep_building', 'field_diagnostic', 'fleet_obd2']
  );

  for (const sc of scenarios) {
    assert.equal(sc.demoTicket.is_demo, true);
    assert.equal(sc.steps.length, 4);
    assert.equal(sc.demoTicket.status, 'ดำเนินการเสร็จสิ้น');
  }

  const sandboxMetrics = computeBeforeAfterImpact(
    scenarios.map((s) => s.demoTicket),
    scenarios.flatMap((s) => s.demoTransactions),
    DEFAULT_IMPACT_BASELINE,
    { includeDemo: true }
  );

  assert.equal(sandboxMetrics.datasetMode, 'SANDBOX_DEMO');
  assert.equal(sandboxMetrics.totalJobs, 3);
  assert.equal(sandboxMetrics.closedJobs, 3);
  assert.equal(sandboxMetrics.currentCloseCompletenessPct, 100);
  assert.equal(sandboxMetrics.currentErrorRatePct, 0);
  assert.equal(sandboxMetrics.engHelperAttachedJobs, 1);
  assert.equal(sandboxMetrics.obd2AttachedJobs, 1);
  assert.equal(sandboxMetrics.addonAttachedJobs, 2);
  assert.equal(sandboxMetrics.currentAddonAttachRatePct, 66.7);
  assert.ok(sandboxMetrics.currentMttrHours !== null && sandboxMetrics.currentMttrHours < 5);
  assert.ok(sandboxMetrics.mttrReductionPct !== null && sandboxMetrics.mttrReductionPct > 80);
});
