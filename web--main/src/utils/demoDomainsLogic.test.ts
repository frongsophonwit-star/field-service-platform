import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareableDemoUrl,
  computeGarageJobTotal,
  createInitialSandboxSheets,
  DEMO_DOMAIN_CATALOG,
  INITIAL_ECU_BIKES,
  parseDemoSlugFromSearch,
  SANDBOX_CORE_SHEETS,
  sortSandboxSheets,
} from './demoDomainsLogic';

test('DEMO_DOMAIN_CATALOG defines all 5 live playable demo domains (SYS-01 to SYS-05)', () => {
  assert.equal(DEMO_DOMAIN_CATALOG.length, 5);
  assert.deepEqual(
    DEMO_DOMAIN_CATALOG.map((d) => d.code),
    ['SYS-01', 'SYS-02', 'SYS-03', 'SYS-04', 'SYS-05']
  );
  assert.deepEqual(
    DEMO_DOMAIN_CATALOG.map((d) => d.slug),
    ['web-main', 'galaxy-staff', 'motodiag-ecu', 'customer-portal', 'sheets-engine']
  );
});

test('parseDemoSlugFromSearch resolves canonical slugs and SYS-XX aliases cleanly', () => {
  assert.equal(parseDemoSlugFromSearch('?demo=web-main'), 'web-main');
  assert.equal(parseDemoSlugFromSearch('?demo=SYS-01'), 'web-main');
  assert.equal(parseDemoSlugFromSearch('?demo=galaxy-staff'), 'galaxy-staff');
  assert.equal(parseDemoSlugFromSearch('?demo=sys-03'), 'motodiag-ecu');
  assert.equal(parseDemoSlugFromSearch('?demo=track'), 'customer-portal');
  assert.equal(parseDemoSlugFromSearch('?demo=sheets-engine'), 'sheets-engine');
  assert.equal(parseDemoSlugFromSearch('?demo=unknown-app'), null);
  assert.equal(parseDemoSlugFromSearch(''), null);
});

test('buildShareableDemoUrl produces clean shareable URLs', () => {
  assert.equal(
    buildShareableDemoUrl('https://example.com/', '/', 'motodiag-ecu'),
    'https://example.com/?demo=motodiag-ecu'
  );
  assert.equal(
    buildShareableDemoUrl('https://app.run.app', '/hub', 'sheets-engine'),
    'https://app.run.app/hub?demo=sheets-engine'
  );
});

test('MotoDiag ECU profiles and garage job totals compute accurately', () => {
  assert.ok(INITIAL_ECU_BIKES.length >= 3);
  assert.equal(
    computeGarageJobTotal([
      { priceThb: 250 },
      { priceThb: 450 },
      { priceThb: 320 },
    ]),
    1020
  );
  assert.equal(computeGarageJobTotal([{ priceThb: -100 }, { priceThb: 500 }]), 500);
});

test('sortSandboxSheets keeps all 7 core sheets first in exact index order and appends custom sheets', () => {
  const initial = createInitialSandboxSheets();
  const shuffledWithNew = [
    { name: 'VIP_Warranty', isCore: false, headers: ['id'], rows: [] },
    initial[6], // Consignments
    initial[2], // Repair_Jobs
    initial[0], // Products
    { name: 'Daily_Cash', isCore: false, headers: ['id'], rows: [] },
    initial[4], // Installment_Contracts
    initial[1], // Orders
    initial[5], // Subscriptions
    initial[3], // Motorcycles
  ];

  const sorted = sortSandboxSheets(shuffledWithNew);
  assert.deepEqual(
    sorted.slice(0, 7).map((s) => s.name),
    [...SANDBOX_CORE_SHEETS]
  );
  assert.deepEqual(
    sorted.slice(7).map((s) => s.name),
    ['VIP_Warranty', 'Daily_Cash']
  );
});
