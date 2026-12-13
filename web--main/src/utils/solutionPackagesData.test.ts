import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOnboardingQuotationContext,
  FIELD_DIAGNOSTIC_SAMPLE_CASES,
  isSafePublicHttpUrl,
  ONBOARDING_CUSTOM_SERVICES,
} from '../data/solutionPackagesData';

test('Field diagnostic sample cases and Onboarding/MA services are populated', () => {
  assert.ok(FIELD_DIAGNOSTIC_SAMPLE_CASES.length >= 3);
  assert.equal(ONBOARDING_CUSTOM_SERVICES.length, 4);
});

test('Quotation context builder produces A4 modal payload for onboarding services', () => {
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
