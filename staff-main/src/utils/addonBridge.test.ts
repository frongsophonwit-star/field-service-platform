import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAddonDeepLink,
  formatAddonDiagnosticNote,
  getAddonFeatureFlags,
  mergeDiagnosticIntoJobNote,
  parseAddonPayloadFromJson,
  parseAddonPayloadFromQuery,
  sanitizeHttpUrl,
} from './addonBridge';

test('getAddonFeatureFlags enforces starter / pro / enterprise tier visibility', () => {
  const starter = getAddonFeatureFlags('starter');
  assert.equal(starter.enghelper, false);
  assert.equal(starter.obd2, false);
  assert.equal(starter.anyEnabled, false);

  const pro = getAddonFeatureFlags('pro');
  assert.equal(pro.enghelper, true);
  assert.equal(pro.obd2, false);
  assert.equal(pro.anyEnabled, true);

  const enterprise = getAddonFeatureFlags('enterprise');
  assert.equal(enterprise.enghelper, true);
  assert.equal(enterprise.obd2, true);
  assert.equal(enterprise.anyEnabled, true);
});

test('buildAddonDeepLink attaches job_id, asset_name, category, and safe return_url', () => {
  const link = buildAddonDeepLink('obd2', {
    jobId: 'REP-2026-001',
    assetName: 'รถตู้บริการ ทะเบียน 1กข-1234',
    category: 'ระบบเครื่องยนต์',
    returnUrl: 'https://staff.example.com/#staff',
    baseUrl: 'https://obd2.example.com/scan',
  });

  const parsed = new URL(link);
  assert.equal(parsed.origin + parsed.pathname, 'https://obd2.example.com/scan');
  assert.equal(parsed.searchParams.get('job_id'), 'REP-2026-001');
  assert.equal(parsed.searchParams.get('asset_name'), 'รถตู้บริการ ทะเบียน 1กข-1234');
  assert.equal(parsed.searchParams.get('category'), 'ระบบเครื่องยนต์');
  assert.equal(parsed.searchParams.get('return_url'), 'https://staff.example.com/#staff');
});

test('buildAddonDeepLink attaches industry_type and template_id', () => {
  const link = buildAddonDeepLink('obd2', {
    jobId: 'REP-AUTO-1',
    industryType: 'auto_fleet',
    templateId: 'auto_fleet_standard_v1',
  });
  const parsed = new URL(link);
  assert.equal(parsed.searchParams.get('industry_type'), 'auto_fleet');
  assert.equal(parsed.searchParams.get('template_id'), 'auto_fleet_standard_v1');
});

test('buildAddonDeepLink ignores unsafe javascript: baseUrl and returnUrl', () => {
  const link = buildAddonDeepLink('enghelper', {
    jobId: 'REP-002',
    baseUrl: 'javascript:alert(1)',
    returnUrl: 'javascript:alert(2)',
  });

  const parsed = new URL(link);
  assert.equal(parsed.protocol, 'https:');
  assert.equal(parsed.searchParams.get('return_url'), null);
});

test('parseAddonPayloadFromQuery parses flat query params and strips unsafe report_url', () => {
  const query =
    '?source_app=obd2&job_id=REP-900&summary=%E0%B8%9E%E0%B8%9A%E0%B9%82%E0%B8%84%E0%B9%89%E0%B8%94%E0%B9%84%E0%B8%9F%E0%B9%80%E0%B8%84%E0%B8%A3%E0%B8%B7%E0%B9%88%E0%B8%AD%E0%B8%87&dtc_codes=P0300,P0171,P0300&recommended_parts=%E0%B8%AB%E0%B8%B1%E0%B8%A7%E0%B9%80%E0%B8%97%E0%B8%B5%E0%B8%A2%E0%B8%99,%E0%B8%84%E0%B8%AD%E0%B8%A2%E0%B8%A5%E0%B9%8C&report_url=javascript:evil()&timestamp=2026-12-08T10:00:00Z';

  const result = parseAddonPayloadFromQuery(query);
  assert.ok(result);
  assert.equal(result.jobId, 'REP-900');
  assert.equal(result.sourceApp, 'obd2');
  assert.deepEqual(result.dtcCodes, ['P0300', 'P0171']);
  assert.deepEqual(result.recommendedParts, ['หัวเทียน', 'คอยล์']);
  assert.equal(result.reportUrl, undefined);
  assert.equal(result.timestamp, '2026-12-08T10:00:00Z');
});

test('parseAddonPayloadFromQuery parses base64 addon_payload parameter', () => {
  const raw = JSON.stringify({
    jobId: 'REP-777',
    sourceApp: 'enghelper',
    summary: 'คอมเพรสเซอร์แอร์แรงดันน้ำยาต่ำ ควรเช็กรอยรั่วแฟลร์นัท',
    recommendedParts: ['น้ำยา R32', 'แฟลร์นัท 3/8'],
    reportUrl: 'https://enghelper.example.com/reports/777',
    timestamp: '2026-12-08T11:20:00Z',
  });
  const encoded = Buffer.from(raw, 'utf8').toString('base64url');
  const parsed = parseAddonPayloadFromQuery(`?addon_payload=${encoded}`);

  assert.ok(parsed);
  assert.equal(parsed.jobId, 'REP-777');
  assert.equal(parsed.sourceApp, 'enghelper');
  assert.equal(parsed.reportUrl, 'https://enghelper.example.com/reports/777');
  assert.deepEqual(parsed.recommendedParts, ['น้ำยา R32', 'แฟลร์นัท 3/8']);
});

test('parseAddonPayloadFromJson accepts snake_case, fallback jobId, and rejects malformed JSON', () => {
  const okRes = parseAddonPayloadFromJson(
    JSON.stringify({
      source_app: 'obd2',
      summary: 'ตรวจพบแรงดันแบตเตอรี่ต่ำ 11.4V',
      dtc_codes: ['P0562'],
      recommended_parts: ['แบตเตอรี่ 12V'],
    }),
    'REP-FALLBACK'
  );
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.payload.jobId, 'REP-FALLBACK');
    assert.equal(okRes.payload.sourceApp, 'obd2');
    assert.deepEqual(okRes.payload.dtcCodes, ['P0562']);
  }

  const badJson = parseAddonPayloadFromJson('{not-json}');
  assert.equal(badJson.ok, false);

  const badSource = parseAddonPayloadFromJson(
    JSON.stringify({ sourceApp: 'unknown', jobId: 'REP-1', summary: 'test' })
  );
  assert.equal(badSource.ok, false);
});

test('formatAddonDiagnosticNote & mergeDiagnosticIntoJobNote append cleanly without duplication', () => {
  const payload = {
    jobId: 'REP-101',
    sourceApp: 'obd2' as const,
    summary: 'เซ็นเซอร์ O2 แรงดันผิดปกติ',
    dtcCodes: ['P0134'],
    recommendedParts: ['O2 Sensor Bank 1'],
    timestamp: '2026-12-08T11:30:00Z',
    reportUrl: 'https://obd2.example.com/r/101',
  };

  const formatted = formatAddonDiagnosticNote(payload);
  assert.match(formatted, /\[ผลสแกน OBD2\]/);
  assert.match(formatted, /P0134/);
  assert.match(formatted, /O2 Sensor Bank 1/);

  const mergedOnce = mergeDiagnosticIntoJobNote('หมายเหตุเดิม', payload);
  assert.ok(mergedOnce.startsWith('หมายเหตุเดิม\n'));
  const mergedTwice = mergeDiagnosticIntoJobNote(mergedOnce, payload);
  assert.equal(mergedTwice, mergedOnce);
});

test('sanitizeHttpUrl allows only http/https schemes', () => {
  assert.equal(sanitizeHttpUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(sanitizeHttpUrl('http://localhost:3000/x'), 'http://localhost:3000/x');
  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeHttpUrl('data:text/html,<h1>x</h1>'), undefined);
});
