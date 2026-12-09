import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WEBMAIN_GAS_URL,
  generateWebMainAppsScriptCode,
} from './commerceEngine';
import {
  CORE_SHEET_ORDER,
  exportDynamicSheetToCsv,
  filterDynamicSheetRows,
  inferFieldKind,
  isPrivateSheetName,
  isSensitiveColumnName,
  mergeDiscoveredSheetsInOrder,
  normalizeRemoteSheets,
  parseStoredDynamicHubConfig,
  sanitizeDynamicSheetRows,
  validateWebMainGasUrl,
} from './dynamicSheetEngine';

test('validateWebMainGasUrl accepts the default Apps Script URL and rejects unsafe URLs', () => {
  const valid = validateWebMainGasUrl(DEFAULT_WEBMAIN_GAS_URL);
  assert.equal(valid.ok, true);
  assert.equal(valid.value, DEFAULT_WEBMAIN_GAS_URL);

  const badScheme = validateWebMainGasUrl('javascript:alert(1)');
  assert.equal(badScheme.ok, false);

  const badHost = validateWebMainGasUrl('https://evil.example.com/exec');
  assert.equal(badHost.ok, false);
});

test('dynamic sheet engine infers field kinds, classifies private sheets, and strips sensitive columns', () => {
  assert.equal(inferFieldKind('ID', 0), 'id');
  assert.equal(inferFieldKind('รูปภาพ', 2), 'image');
  assert.equal(inferFieldKind('ค่าเช่าต่อวัน', 3), 'price');
  assert.equal(inferFieldKind('สถานะ', 4), 'status');
  assert.equal(inferFieldKind('เบอร์โทร', 5), 'phone');
  assert.equal(inferFieldKind('หมายเหตุ', 6), 'textarea');

  assert.equal(isPrivateSheetName('Orders'), true);
  assert.equal(isPrivateSheetName('_Internal_Log'), true);
  assert.equal(isPrivateSheetName('Tool_Rentals'), false);

  assert.equal(isSensitiveColumnName('Cost_Price'), true);
  assert.equal(isSensitiveColumnName('Secret_Mark'), true);
  assert.equal(isSensitiveColumnName('Brand_Model'), false);

  const sanitized = sanitizeDynamicSheetRows([
    { ID: 'M1', Brand_Model: 'Wave 110i', Cost_Price: 18000, Secret_Mark: 'XYZ' },
  ]);
  assert.equal('Cost_Price' in sanitized[0], false);
  assert.equal('Secret_Mark' in sanitized[0], false);
  assert.equal(sanitized[0].Brand_Model, 'Wave 110i');
});

test('filterDynamicSheetRows and exportDynamicSheetToCsv search cleanly and neutralize formula injection', () => {
  const rows = [
    { ID: 'T1', ชื่อเครื่องมือ: 'สว่านไร้สาย', ราคา: 350, สถานะ: 'ว่าง', หมายเหตุ: '=CMD()' },
    { ID: 'T2', ชื่อเครื่องมือ: 'มัลติมิเตอร์', ราคา: 200, สถานะ: 'กำลังเช่า', หมายเหตุ: 'ปกติ' },
  ];

  const onlyAvailable = filterDynamicSheetRows(rows, '', 'ว่าง');
  assert.equal(onlyAvailable.length, 1);
  assert.equal(onlyAvailable[0].ID, 'T1');

  const searched = filterDynamicSheetRows(rows, 'มัลติ', 'ALL');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].ID, 'T2');

  const csv = exportDynamicSheetToCsv({
    name: 'Tool_Rentals',
    isCore: false,
    isPrivate: false,
    locked: false,
    headers: ['ID', 'ชื่อเครื่องมือ', 'ราคา', 'สถานะ', 'หมายเหตุ'],
    rowCount: rows.length,
    rows,
    source: 'local',
  });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes("'=CMD()"));
});

test('parseStoredDynamicHubConfig falls back safely to DEFAULT_WEBMAIN_GAS_URL and Apps Script supports auto-sheet & sort actions', () => {
  const cfg = parseStoredDynamicHubConfig(null);
  assert.equal(cfg.webAppUrl, DEFAULT_WEBMAIN_GAS_URL);

  const code = generateWebMainAppsScriptCode();
  for (const token of [
    'ensureAllSheetsAndSort',
    'sortAllSheets',
    'getAll',
    'getSheets',
    'discoverSheets',
    'getSheetRows',
    'createDynamicSheet',
    'upsertDynamicRow',
    'deleteDynamicRow',
  ]) {
    assert.ok(code.includes(token), `Expected ${token} in Apps Script Code.gs`);
  }
  assert.doesNotThrow(() => new Function(code));
});

test('normalizeRemoteSheets and mergeDiscoveredSheetsInOrder preserve exact Code.gs sheets array order by index including future sheets', () => {
  assert.deepEqual([...CORE_SHEET_ORDER], [
    'Products',
    'Orders',
    'Repair_Jobs',
    'Motorcycles',
    'Installment_Contracts',
    'Subscriptions',
    'Consignments',
    'Apps_Registry',
  ]);

  // Simulate remote payload returned out of order with explicit Code.gs `index`
  const remote = normalizeRemoteSheets([
    { index: 9, name: 'Tool_Rentals', headers: ['ID', 'Name'], rows: [{ ID: 'T1', Name: 'Drill' }] },
    { index: 4, name: 'Motorcycles', headers: ['ID'], rows: [{ ID: 'M1' }] },
    { index: 1, name: 'Products', headers: ['ID'], rows: [{ ID: 'P1' }] },
    { index: 8, name: 'Apps_Registry', headers: ['App_ID', 'Title'], rows: [{ App_ID: 'APP-01', Title: 'Demo' }] },
    { index: 7, name: 'Consignments', headers: ['ID'], rows: [] },
    { index: 2, name: 'Orders', headers: ['Order_ID'], rows: [] },
    { index: 6, name: 'Subscriptions', headers: ['Sub_ID'], rows: [] },
    { index: 3, name: 'Repair_Jobs', headers: ['Job_ID'], rows: [] },
    { index: 5, name: 'Installment_Contracts', headers: ['Contract_ID'], rows: [] },
    { index: 10, name: 'Future_CRM_2027', headers: ['ID', 'Lead'], rows: [{ ID: 'L1', Lead: 'ACME' }] },
  ]);

  assert.deepEqual(
    remote.map((s) => s.name),
    [
      'Products',
      'Orders',
      'Repair_Jobs',
      'Motorcycles',
      'Installment_Contracts',
      'Subscriptions',
      'Consignments',
      'Apps_Registry',
      'Tool_Rentals',
      'Future_CRM_2027',
    ]
  );

  // Even if localCoreSheets was built in a different order, merged order must follow remote Code.gs order strictly
  const localDifferentOrder = [
    {
      name: 'Motorcycles',
      isCore: true,
      isPrivate: false,
      locked: false,
      headers: ['ID'],
      rowCount: 1,
      rows: [{ ID: 'LOCAL-M1' }],
      source: 'local' as const,
    },
    {
      name: 'Products',
      isCore: true,
      isPrivate: false,
      locked: false,
      headers: ['ID'],
      rowCount: 1,
      rows: [{ ID: 'LOCAL-P1' }],
      source: 'local' as const,
    },
  ];

  const merged = mergeDiscoveredSheetsInOrder(remote, localDifferentOrder, []);
  assert.deepEqual(
    merged.map((s) => s.name),
    [
      'Products',
      'Orders',
      'Repair_Jobs',
      'Motorcycles',
      'Installment_Contracts',
      'Subscriptions',
      'Consignments',
      'Apps_Registry',
      'Tool_Rentals',
      'Future_CRM_2027',
    ]
  );
  assert.equal(merged[7].isCore, true);
  assert.equal(merged[8].isCore, false);
  assert.equal(merged[9].isCore, false);
});
