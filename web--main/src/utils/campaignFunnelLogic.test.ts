import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAD_SUBMIT_COOLDOWN_MS,
  SessionStorageLike,
  buildCampaignLinkAndCta,
  buildLeadIdempotencyKey,
  loadCampaignAttributionFromSession,
  parseCampaignFromSearch,
  recommendPackageFromLeadProfile,
  sanitizeLeadText,
  saveCampaignAttributionToSession,
  validateLeadFormSubmission,
} from './campaignFunnelLogic';
import { upsertLeadQuotation } from './ownerWorkspaceLogic';

function createMemorySession(): SessionStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

test('parses valid Smart Campaign / UTM query parameters and maps verticals, tiers, and demos accurately', () => {
  const tiktokBldg = parseCampaignFromSearch(
    '?source=tiktok&vertical=building&plan=starter&demo=staff&campaign=clip-hvac-01'
  );
  assert.equal(tiktokBldg.hasCampaignParams, true);
  assert.equal(tiktokBldg.attribution.source, 'tiktok');
  assert.equal(tiktokBldg.attribution.vertical, 'building');
  assert.equal(tiktokBldg.attribution.plan, 'starter');
  assert.equal(tiktokBldg.attribution.demoShortcut, 'staff');
  assert.equal(tiktokBldg.autoOpenDemoSlug, 'galaxy-staff');
  assert.equal(tiktokBldg.caseStudyTrack, 'building_staff');
  assert.equal(tiktokBldg.highlightedTierId, 'starter');
  assert.equal(tiktokBldg.scrollTargetId, 'before-after-cases');

  const fbAuto = parseCampaignFromSearch(
    '?utm_source=fb&vertical=auto&plan=enterprise&demo=obd2&utm_campaign=obd2_reel_09'
  );
  assert.equal(fbAuto.attribution.source, 'fb');
  assert.equal(fbAuto.attribution.vertical, 'auto');
  assert.equal(fbAuto.attribution.plan, 'enterprise');
  assert.equal(fbAuto.autoOpenDemoSlug, 'motodiag-ecu');
  assert.equal(fbAuto.caseStudyTrack, 'obd2_auto');
  assert.equal(fbAuto.highlightedTierId, 'enterprise');
  assert.equal(fbAuto.attribution.campaignTag, 'obd2_reel_09');

  const planOnly = parseCampaignFromSearch('?source=line&plan=pro');
  assert.equal(planOnly.scrollTargetId, 'solution-pricing');
  assert.equal(planOnly.highlightedTierId, 'pro');
});

test('strict allowlist blocks XSS payloads, open redirects, and malformed URL query parameters', () => {
  const malicious = parseCampaignFromSearch(
    '?source=%3Cscript%3Ealert(1)%3C/script%3E&vertical=javascript:evil&plan=root_admin&demo=https://evil.example.com&campaign=../../etc/passwd'
  );
  assert.equal(malicious.hasCampaignParams, false);
  assert.equal(malicious.attribution.source, null);
  assert.equal(malicious.attribution.vertical, null);
  assert.equal(malicious.attribution.plan, null);
  assert.equal(malicious.attribution.demoShortcut, null);
  assert.equal(malicious.autoOpenDemoSlug, null);
  assert.equal(malicious.attribution.campaignTag, null);
  assert.equal(malicious.scrollTargetId, null);

  // Campaign Link Builder rejects unsafe base URLs
  assert.equal(
    buildCampaignLinkAndCta({
      baseUrl: 'javascript:alert(1)',
      source: 'tiktok',
      vertical: 'building',
      plan: 'starter',
    }).ok,
    false
  );
  assert.equal(
    buildCampaignLinkAndCta({
      baseUrl: '//evil.example.com/phish',
      source: 'youtube',
      vertical: 'auto',
      plan: 'enterprise',
    }).ok,
    false
  );
});

test('persists valid attribution in session storage and rejects tampered session data on read', () => {
  const session = createMemorySession();
  const parsed = parseCampaignFromSearch('?source=youtube&vertical=general&plan=pro&demo=diag');
  saveCampaignAttributionToSession(parsed.attribution, session);

  const loaded = loadCampaignAttributionFromSession(session);
  assert.ok(loaded);
  assert.equal(loaded.source, 'youtube');
  assert.equal(loaded.vertical, 'general');
  assert.equal(loaded.plan, 'pro');
  assert.equal(loaded.demoSlug, 'galaxy-staff');

  // Tampered session payload returns null safely
  session.setItem(
    'web_main_campaign_attribution_v1',
    JSON.stringify({ source: '<img onerror=alert(1)>', vertical: 'hacked', plan: 'free' })
  );
  assert.equal(loadCampaignAttributionFromSession(session), null);
});

test('recommends Starter, Pro, or Field & Auto / Enterprise accurately with separated Onboarding estimates', () => {
  const starterRec = recommendPackageFromLeadProfile({
    businessVertical: 'building',
    teamSizeBand: '6-15',
    wantFieldDiag: false,
    wantObd2: false,
    onboardingNeed: 'NONE',
  });
  assert.equal(starterRec.tierId, 'starter');
  assert.equal(starterRec.monthlyPriceThb, 1500);
  assert.equal(starterRec.yearlyPriceThb, 15000);
  assert.equal(starterRec.onboardingEstimatedThb, 0);

  const proRec = recommendPackageFromLeadProfile({
    businessVertical: 'general',
    teamSizeBand: '6-15',
    wantFieldDiag: true,
    wantObd2: false,
    onboardingNeed: 'STANDARD_REMOTE',
  });
  assert.equal(proRec.tierId, 'pro');
  assert.equal(proRec.monthlyPriceThb, 2900);
  assert.equal(proRec.yearlyPriceThb, 29000);
  assert.equal(proRec.onboardingEstimatedThb, 4500);

  const entRec = recommendPackageFromLeadProfile({
    businessVertical: 'auto',
    teamSizeBand: '16-30',
    wantFieldDiag: true,
    wantObd2: true,
    onboardingNeed: 'MIGRATION_QR',
  });
  assert.equal(entRec.tierId, 'enterprise');
  assert.equal(entRec.monthlyPriceThb, 4900);
  assert.equal(entRec.yearlyPriceThb, 49000);
  assert.equal(entRec.onboardingEstimatedThb, 5000);
});

test('enforces PDPA consent, input sanitization, rate-limit cooldown, and idempotent lead creation', () => {
  // Missing PDPA consent fails
  const noConsent = validateLeadFormSubmission({
    clientName: 'คุณวิชัย อาคาร A',
    clientContact: '089-000-0000',
    pdpaConsent: false,
  });
  assert.equal(noConsent.ok, false);
  assert.match(noConsent.error || '', /PDPA/);

  // Cooldown blocks rapid double-submit
  const now = 1_700_000_000_000;
  const blocked = validateLeadFormSubmission({
    clientName: 'คุณวิชัย อาคาร A',
    clientContact: '089-000-0000',
    pdpaConsent: true,
    lastSubmittedAtMs: now - 2_000,
    nowMs: now,
  });
  assert.equal(blocked.ok, false);
  assert.ok((blocked.remainingCooldownSec ?? 0) >= 5);

  // Allowed once cooldown elapses
  const allowed = validateLeadFormSubmission({
    clientName: 'คุณวิชัย อาคาร A',
    clientContact: '089-000-0000',
    pdpaConsent: true,
    lastSubmittedAtMs: now - LEAD_SUBMIT_COOLDOWN_MS - 500,
    nowMs: now,
  });
  assert.equal(allowed.ok, true);

  // XSS angle brackets stripped from lead text
  assert.equal(sanitizeLeadText('<b>คุณเอ</b>'), 'bคุณเอ/b');

  // Idempotency key deduplicates lead quotation entries
  const idemKey = buildLeadIdempotencyKey({
    clientContact: 'line:wichai-demo',
    packageName: 'Pro',
    vertical: 'building',
    sessionBucket: '2026-12-09T10',
  });
  const first = upsertLeadQuotation([], {
    clientName: 'นิติบุคคลตัวอย่าง',
    clientContact: 'line:wichai-demo',
    packageName: 'Pro',
    priceRangeDisplay: '฿2,900/เดือน',
    estimatedBasePriceThb: 4500,
    estimatedMonthlyThb: 2900,
    scopeItems: ['staff-main Core'],
    selectedAddons: [],
    customerNote: 'ทดสอบ',
    idempotencyKey: idemKey,
    pdpaConsentAt: '2026-12-09T10:00:00.000Z',
    attributionSummary: 'source=tiktok · vertical=building',
  });
  assert.equal(first.ok, true);
  assert.equal(first.value?.length, 1);

  const duplicate = upsertLeadQuotation(first.value!, {
    clientName: 'นิติบุคคลตัวอย่าง',
    clientContact: 'line:wichai-demo',
    packageName: 'Pro',
    priceRangeDisplay: '฿2,900/เดือน',
    estimatedBasePriceThb: 4500,
    estimatedMonthlyThb: 2900,
    scopeItems: ['staff-main Core'],
    selectedAddons: [],
    customerNote: 'ทดสอบซ้ำ',
    idempotencyKey: idemKey,
    pdpaConsentAt: '2026-12-09T10:00:05.000Z',
  });
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.value?.length, 1);
  assert.equal(duplicate.created?.docNumber, first.created?.docNumber);
});

test('Owner Campaign Link Builder generates valid round-trip URLs and tailored Thai CTA copy', () => {
  const built = buildCampaignLinkAndCta({
    baseUrl: 'https://ops.example.com/',
    source: 'tiktok',
    vertical: 'auto',
    plan: 'enterprise',
    demo: 'obd2',
    campaignTag: 'OBD2 Clip 01!',
  });
  assert.equal(built.ok, true);
  assert.ok(built.url);
  assert.ok(built.ctaCopyTh?.includes(built.url));

  const parsedBack = parseCampaignFromSearch(new URL(built.url).search);
  assert.equal(parsedBack.attribution.source, 'tiktok');
  assert.equal(parsedBack.attribution.vertical, 'auto');
  assert.equal(parsedBack.attribution.plan, 'enterprise');
  assert.equal(parsedBack.autoOpenDemoSlug, 'motodiag-ecu');
  assert.equal(parsedBack.attribution.campaignTag, 'obd2-clip-01');
});
