import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeCodeGsFilename,
  computeMaRenewalAlerts,
  computeNextMaEndDateAfterRenewal,
  generateClientCodeGs,
  parseLiveStatsPayload,
  validateClientSetupConfig,
  validateLiveStatsEndpoint,
} from './clientToolsLogic';
import { createEmptyChecklist, SaasAppItem } from './saasControlLogic';

test('Client Setup Generator validates IDs and safely serializes values into Code.gs', () => {
  const invalid = validateClientSetupConfig({
    companyName: 'A',
    sheetId: 'bad',
    driveFolderId: 'bad',
    lineToken: 'tok with spaces',
  });
  assert.equal(invalid.ok, false);

  const valid = validateClientSetupConfig({
    companyName: 'Galaxy Place "Tower A"',
    sheetId: '1AbCdEfGhIjKlMnOpQrStUvWxYz123456',
    driveFolderId: '0B1234567890abcdefGHIJ',
    lineToken: 'LINE_TOKEN_SAMPLE_999',
    appName: 'Galaxy STAFF Service',
  });
  assert.equal(valid.ok, true);
  assert.ok(valid.value);

  const code = generateClientCodeGs(valid.value, '2026-12-04');
  assert.ok(code.includes('COMPANY_NAME: "Galaxy Place \\"Tower A\\""'));
  assert.ok(code.includes('SHEET_ID: "1AbCdEfGhIjKlMnOpQrStUvWxYz123456"'));
  assert.ok(code.includes('DRIVE_FOLDER_ID: "0B1234567890abcdefGHIJ"'));
  assert.ok(code.includes('LINE_CHANNEL_ACCESS_TOKEN: "LINE_TOKEN_SAMPLE_999"'));
  assert.ok(code.includes('function setupClientProperties()'));
  assert.ok(code.includes('function resetForNewClient()'));
  assert.ok(code.includes('function doGet(e)'));

  assert.equal(buildSafeCodeGsFilename('Galaxy Place!'), 'Code-galaxy-place.gs');
});

test('MA Contract Renewal Alerts detect < 30 days remaining and expired contracts, sorted by urgency', () => {
  const now = new Date('2026-12-04T00:00:00Z');
  const apps: SaasAppItem[] = [
    {
      id: 'app-ok',
      dealType: 'MONTHLY_SAAS',
      appName: 'Safe App',
      companyName: 'Safe Corp',
      salePriceThb: 0,
      handoverDate: '2026-01-01',
      warrantyDays: 30,
      handoverChecklist: createEmptyChecklist(),
      monthlyFeeThb: 3000,
      dueDay: 5,
      status: 'ACTIVE',
      paymentState: 'PAID',
      maEndDate: '2027-06-01', // > 30 days away
    },
    {
      id: 'app-soon',
      dealType: 'MONTHLY_SAAS',
      appName: 'Soon MA',
      companyName: 'Condo A',
      salePriceThb: 0,
      handoverDate: '2026-01-01',
      warrantyDays: 30,
      handoverChecklist: createEmptyChecklist(),
      monthlyFeeThb: 3500,
      dueDay: 5,
      status: 'ACTIVE',
      paymentState: 'PENDING',
      maEndDate: '2026-12-20', // 16 days remaining
      maRenewalFeeThb: 3500,
    },
    {
      id: 'app-expired',
      dealType: 'ONE_TIME',
      appName: 'Expired Warranty',
      companyName: 'Tower B',
      salePriceThb: 18000,
      handoverDate: '2026-10-01',
      warrantyDays: 30, // ended 2026-10-31 -> expired
      handoverChecklist: createEmptyChecklist(),
      monthlyFeeThb: 0,
      dueDay: 1,
      status: 'ACTIVE',
      paymentState: 'PAID',
    },
  ];

  const alerts = computeMaRenewalAlerts(apps, {}, now, 30);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].app.id, 'app-expired');
  assert.equal(alerts[0].isExpired, true);
  assert.equal(alerts[0].renewalFeeThb, 4500);
  assert.equal(alerts[1].app.id, 'app-soon');
  assert.equal(alerts[1].isExpired, false);
  assert.equal(alerts[1].daysRemaining, 16);
  assert.equal(alerts[1].renewalFeeThb, 3500);

  const extended = computeNextMaEndDateAfterRenewal(apps[1], '2026-12-04');
  assert.equal(extended, '2027-01-19'); // 2026-12-20 + 30 days
});

test('Live Stats Endpoint validation blocks unsafe schemes/private hosts and parses JSON with fallback', () => {
  assert.equal(validateLiveStatsEndpoint('').ok, true);
  assert.equal(validateLiveStatsEndpoint('http://example.com/stats').ok, false);
  assert.equal(validateLiveStatsEndpoint('javascript:alert(1)').ok, false);
  assert.equal(validateLiveStatsEndpoint('https://127.0.0.1/stats').ok, false);
  assert.equal(validateLiveStatsEndpoint('https://192.168.1.5/stats').ok, false);
  assert.equal(
    validateLiveStatsEndpoint('https://script.google.com/macros/s/AKfycb123/exec').ok,
    true
  );

  const fallback = { completedRepairs: 240, pmCompleted: 60 };
  const direct = parseLiveStatsPayload(
    { completedRepairs: 312, pmCompleted: 84, updatedAt: '2026-12-04' },
    fallback
  );
  assert.deepEqual(direct, {
    completedRepairs: 312,
    pmCompleted: 84,
    isLive: true,
    updatedAt: '2026-12-04',
  });

  const nested = parseLiveStatsPayload(
    { data: { repairsClosed: '410', pmCount: 95 } },
    fallback
  );
  assert.equal(nested.completedRepairs, 410);
  assert.equal(nested.pmCompleted, 95);
  assert.equal(nested.isLive, true);

  const invalid = parseLiveStatsPayload({ foo: 'bar' }, fallback);
  assert.equal(invalid.completedRepairs, 240);
  assert.equal(invalid.pmCompleted, 60);
  assert.equal(invalid.isLive, false);
});
