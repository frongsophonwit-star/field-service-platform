import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOnboardingQuotationContext,
  buildSolutionTierQuotationContext,
  FIELD_ADDON_MODULES,
  FIELD_DIAGNOSTIC_SAMPLE_CASES,
  isSafePublicHttpUrl,
  ONBOARDING_CUSTOM_SERVICES,
  SOLUTION_COMPARISON_ROWS,
  SOLUTION_TIER_PACKAGES,
  STAFF_CORE_MODULES,
  ZONE_ONE_GENERAL_SERVICES,
} from '../data/solutionPackagesData';

test('3-Zone Landing data defines General Services, 6 Core staff-main modules, and 2 distinct Add-ons', () => {
  assert.equal(ZONE_ONE_GENERAL_SERVICES.length, 3);
  assert.equal(STAFF_CORE_MODULES.length, 6);

  const coreIds = STAFF_CORE_MODULES.map((m) => m.id);
  assert.deepEqual(coreIds, [
    'core-shift-ot',
    'core-workorder',
    'core-pm',
    'core-stock',
    'core-docs',
    'core-rbac',
  ]);

  assert.equal(FIELD_ADDON_MODULES.length, 2);
  assert.equal(FIELD_ADDON_MODULES[0].id, 'field-diagnostic');
  assert.equal(FIELD_ADDON_MODULES[1].id, 'obd2-auto');
  assert.equal(FIELD_ADDON_MODULES[1].demoSlug, 'motodiag-ecu');
  assert.ok(FIELD_DIAGNOSTIC_SAMPLE_CASES.length >= 3);
});

test('3-Tier pricing matrix separates Starter, Pro, and Field & Auto / Enterprise cleanly', () => {
  assert.equal(SOLUTION_TIER_PACKAGES.length, 3);
  const [starter, pro, enterprise] = SOLUTION_TIER_PACKAGES;

  assert.equal(starter.id, 'starter');
  assert.equal(starter.includedCoreStaff, true);
  assert.equal(starter.includedFieldDiagnostic, false);
  assert.equal(starter.includedObd2, false);

  assert.equal(pro.id, 'pro');
  assert.equal(pro.includedCoreStaff, true);
  assert.equal(pro.includedFieldDiagnostic, true);
  assert.equal(pro.includedObd2, false);

  assert.equal(enterprise.id, 'enterprise');
  assert.equal(enterprise.includedCoreStaff, true);
  assert.equal(enterprise.includedFieldDiagnostic, true);
  assert.equal(enterprise.includedObd2, true);
  assert.equal(enterprise.includedScaleCustom, true);

  assert.ok(SOLUTION_COMPARISON_ROWS.length >= 5);
  const onboardingSepRow = SOLUTION_COMPARISON_ROWS.find(
    (r) => r.id === 'row-onboarding-sep'
  );
  assert.ok(onboardingSepRow);
  assert.equal(onboardingSepRow.starter.included, false);
  assert.equal(onboardingSepRow.pro.included, false);
  assert.equal(onboardingSepRow.enterprise.included, false);
});

test('Quotation context builders produce A4 modal payloads for tiers and separated onboarding services', () => {
  const pro = SOLUTION_TIER_PACKAGES.find((t) => t.id === 'pro')!;
  const monthlyCtx = buildSolutionTierQuotationContext(pro, 'MONTHLY');
  assert.match(monthlyCtx.name, /Pro/);
  assert.equal(monthlyCtx.estimatedMonthlyThb, 2900);
  assert.equal(monthlyCtx.estimatedBasePriceThb, 0);

  const buyoutCtx = buildSolutionTierQuotationContext(pro, 'BUYOUT');
  assert.equal(buyoutCtx.estimatedBasePriceThb, 24900);
  assert.equal(buyoutCtx.estimatedMonthlyThb, 0);

  assert.equal(ONBOARDING_CUSTOM_SERVICES.length, 4);
  const onbCtx = buildOnboardingQuotationContext(ONBOARDING_CUSTOM_SERVICES[0]);
  assert.match(onbCtx.subtitle, /Onboarding \/ Custom/);
  assert.ok(onbCtx.estimatedBasePriceThb > 0);
  assert.ok(onbCtx.features.length >= 3);
});

test('Zero Trust URL check rejects javascript: and unsafe schemes', () => {
  assert.equal(isSafePublicHttpUrl('https://web-staging-del-7ke.pages.dev'), true);
  assert.equal(isSafePublicHttpUrl('http://localhost:3000'), true);
  assert.equal(isSafePublicHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafePublicHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafePublicHttpUrl(''), false);
});
