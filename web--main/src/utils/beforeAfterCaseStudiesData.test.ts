import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEFORE_AFTER_CASE_STUDIES,
  buildCaseStudyQuotationContext,
  verifyPdpaSafeCaseStudies,
} from '../data/beforeAfterCaseStudiesData';
import { SOLUTION_TIER_PACKAGES } from '../data/solutionPackagesData';

test('Before/After case studies cover Building staff-main, Field Diagnostics, and OBD2 tracks mapped to the 3 standard tiers', () => {
  assert.equal(BEFORE_AFTER_CASE_STUDIES.length, 3);
  const tracks = BEFORE_AFTER_CASE_STUDIES.map((c) => c.track);
  assert.deepEqual(tracks, ['building_staff', 'field_diag', 'obd2_auto']);

  const tierIds = new Set(SOLUTION_TIER_PACKAGES.map((t) => t.id));
  for (const study of BEFORE_AFTER_CASE_STUDIES) {
    assert.ok(tierIds.has(study.recommendedTierId), `Invalid tier id: ${study.recommendedTierId}`);
    assert.ok(study.metrics.length >= 4, `${study.id} should include at least 4 quantified metrics`);
    assert.ok(study.beforePainPointsTh.length >= 3);
    assert.ok(study.afterOutcomesTh.length >= 3);
  }
});

test('Case study quotation builder links directly to matching standard package and preserves separate Onboarding disclaimer', () => {
  for (const study of BEFORE_AFTER_CASE_STUDIES) {
    const monthlyCtx = buildCaseStudyQuotationContext(study, 'MONTHLY');
    assert.ok(monthlyCtx.name.includes('แพ็กเกจ'));
    assert.match(monthlyCtx.subtitle, /ยังไม่รวมค่าติดตั้ง/);
    assert.match(monthlyCtx.initialNote || '', new RegExp(study.titleTh.slice(0, 12)));

    const buyoutCtx = buildCaseStudyQuotationContext(study, 'BUYOUT');
    assert.ok(buyoutCtx.estimatedBasePriceThb > 0);
    assert.equal(buyoutCtx.estimatedMonthlyThb, 0);
  }
});

test('PDPA & Zero Trust hygiene guard passes on all bundled case studies and catches PII or secret leaks', () => {
  const cleanResult = verifyPdpaSafeCaseStudies(BEFORE_AFTER_CASE_STUDIES);
  assert.equal(cleanResult.ok, true, `Unexpected PDPA violations: ${cleanResult.violations.join('; ')}`);
  assert.equal(cleanResult.violations.length, 0);

  // Verify the validator rejects PII (mobile phone, email) and secrets if accidentally added
  const tainted = [
    {
      ...BEFORE_AFTER_CASE_STUDIES[0],
      contextTh: 'ติดต่อคุณเอ 081-234-5678 หรือ test@example.com key AIzaSyDummySecretValue1234567890',
    },
  ];
  const taintedResult = verifyPdpaSafeCaseStudies(tainted);
  assert.equal(taintedResult.ok, false);
  assert.ok(taintedResult.violations.length >= 3);
});
