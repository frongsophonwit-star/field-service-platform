import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertImportByteSize,
  autoCategorizeHeaders,
  buildGoogleSheetsCsvUrl,
  buildIdempotencyKey,
  buildUnifiedCsvTemplate,
  buildUnifiedImportPreview,
  fetchGoogleSheetsCsv,
  GOOGLE_SHEETS_ACCESS_ERROR_TH,
  mapSheetToEmployeesPreview,
  mapSheetToStockProductsPreview,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseDelimitedText,
  parseGoogleSheetsCsv,
  parseGoogleSheetsUrl,
  preserveLeadingZeroString,
  processInChunks,
  sanitizeFormulaCell,
  stripUtf8Bom,
  upsertRecordsById,
} from './spreadsheetImporter.ts';

test('stripUtf8Bom removes leading UTF-8 BOM without corrupting Thai text', () => {
  assert.equal(stripUtf8Bom('\uFEFFรหัสสินค้า,ชื่อสินค้า'), 'รหัสสินค้า,ชื่อสินค้า');
  assert.equal(stripUtf8Bom('SKU,Name'), 'SKU,Name');
});

test('preserveLeadingZeroString keeps leading zeros strictly as string for SKUs, phones, and PINs', () => {
  const csv = '\uFEFFEmployee_ID,Employee_Code,Employee_Name,Department,Role,Phone,PIN\r\n00105,007,สมชาย ใจดี,ฝ่ายอาคาร,ช่างไฟ,0812345678,0619';
  const parsed = parseGoogleSheetsCsv(csv, 'employees.csv');
  const emps = mapSheetToEmployeesPreview(parsed);
  assert.equal(emps.length, 1);
  assert.equal(emps[0].id, '00105');
  assert.equal(typeof emps[0].id, 'string');
  assert.equal(emps[0].code, '007');
  assert.equal(emps[0].phone, '0812345678');
  assert.equal(emps[0].pin, '0619');
  assert.equal(preserveLeadingZeroString("'00987"), '00987');

  const stockCsv = '\uFEFFSKU,Name,Category,Unit,Branch,Cost,Price,Qty,Min\r\n00042,เบรกเกอร์ 32A,ระบบไฟฟ้า,ตัว,สาขาหลัก,200,300,10,2';
  const stockParsed = parseGoogleSheetsCsv(stockCsv, 'stock.csv');
  const stockItems = mapSheetToStockProductsPreview(stockParsed);
  assert.equal(stockItems[0].sku, '00042');
  assert.equal(typeof stockItems[0].sku, 'string');
});

test('Google Sheets URL Guard handles /edit, #gid, ?gid, output=csv and NEVER forces &gid=0', () => {
  // Without gid -> must NOT append &gid=0
  const noGid = buildGoogleSheetsCsvUrl(
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/edit'
  );
  assert.equal(
    noGid,
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/export?format=csv'
  );
  assert.equal(noGid.includes('gid=0'), false);

  // With #gid=...
  const withHashGid = buildGoogleSheetsCsvUrl(
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/edit#gid=987654321'
  );
  assert.equal(
    withHashGid,
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/export?format=csv&gid=987654321'
  );

  // With ?gid=...
  const withQueryGid = parseGoogleSheetsUrl(
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/edit?gid=445566&usp=sharing'
  );
  assert.equal(withQueryGid.spreadsheetId, '1AbCdEfGhIjKlMnOpQrStUvWxYz12345678');
  assert.equal(withQueryGid.gid, '445566');
  assert.equal(
    withQueryGid.csvUrl,
    'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/export?format=csv&gid=445566'
  );

  // Published output=csv link
  const pubUrl =
    'https://docs.google.com/spreadsheets/d/e/2PACX-1vTestPublished/pub?gid=1234&single=true&output=csv';
  const parsedPub = parseGoogleSheetsUrl(pubUrl);
  assert.equal(parsedPub.isPublishedCsv, true);
  assert.equal(parsedPub.csvUrl, pubUrl);
});

test('fetchGoogleSheetsCsv surfaces clear Thai access message on 401/403/CORS/login HTML redirect', async () => {
  const url = 'https://docs.google.com/spreadsheets/d/1PrivateSheetId/edit';

  // 1) 403 Forbidden
  await assert.rejects(
    () =>
      fetchGoogleSheetsCsv(url, {
        fetchImpl: async () => new Response('Forbidden', { status: 403 }),
      }),
    (err: Error) => err.message === GOOGLE_SHEETS_ACCESS_ERROR_TH
  );

  // 2) 401 Unauthorized
  await assert.rejects(
    () =>
      fetchGoogleSheetsCsv(url, {
        fetchImpl: async () => new Response('Unauthorized', { status: 401 }),
      }),
    (err: Error) => err.message === GOOGLE_SHEETS_ACCESS_ERROR_TH
  );

  // 3) CORS TypeError
  await assert.rejects(
    () =>
      fetchGoogleSheetsCsv(url, {
        fetchImpl: async () => {
          throw new TypeError('Failed to fetch');
        },
      }),
    (err: Error) => err.message === GOOGLE_SHEETS_ACCESS_ERROR_TH
  );

  // 4) Redirect to Google Login HTML
  await assert.rejects(
    () =>
      fetchGoogleSheetsCsv(url, {
        fetchImpl: async () =>
          new Response('<!doctype html><html><body>accounts.google.com ServiceLogin</body></html>', {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
      }),
    (err: Error) => err.message === GOOGLE_SHEETS_ACCESS_ERROR_TH
  );
});

test('sanitizeFormulaCell neutralizes =, +, -, @ injection vectors including leading whitespace', () => {
  assert.equal(sanitizeFormulaCell('=CMD|\' /C calc\'!A0'), "'=CMD|' /C calc'!A0");
  assert.equal(sanitizeFormulaCell('+1+1'), "'+1+1");
  assert.equal(sanitizeFormulaCell('-2+3'), "'-2+3");
  assert.equal(sanitizeFormulaCell('@SUM(A1:A10)'), "'@SUM(A1:A10)");
  assert.equal(sanitizeFormulaCell('   =HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(sanitizeFormulaCell('ปกติ 00123'), 'ปกติ 00123');
});

test('upsertRecordsById deduplicates by ID and idempotency_key without creating duplicates', () => {
  const existing = [
    { id: '001', name: 'Old Motor', qty: 2 },
    { id: '002', name: 'Pump', qty: 5 },
  ];
  const incoming = [
    { id: '001', name: 'Updated Motor', qty: 4, key: buildIdempotencyKey('stock', '001', 4) },
    { id: '003', name: 'Valve', qty: 10, key: buildIdempotencyKey('stock', '003', 10) },
    // Duplicate idempotency_key within same batch
    { id: '003', name: 'Valve Duplicate', qty: 10, key: buildIdempotencyKey('stock', '003', 10) },
  ];

  const firstPass = upsertRecordsById(existing, incoming, {
    getId: (item) => item.id,
    getIdempotencyKey: (item) => ('key' in item ? String(item.key) : ''),
  });

  assert.equal(firstPass.insertedCount, 1);
  assert.equal(firstPass.updatedCount, 1);
  assert.equal(firstPass.deduplicatedCount, 1);
  assert.equal(firstPass.merged.length, 3);
  assert.equal(firstPass.merged.find((x) => x.id === '001')?.name, 'Updated Motor');

  // Re-running with recorded idempotency keys deduplicates all incoming items
  const secondPass = upsertRecordsById(firstPass.merged, incoming, {
    getId: (item) => item.id,
    getIdempotencyKey: (item) => ('key' in item ? String(item.key) : ''),
    existingIdempotencyKeys: new Set(firstPass.appliedIdempotencyKeys),
  });
  assert.equal(secondPass.insertedCount, 0);
  assert.equal(secondPass.updatedCount, 0);
  assert.equal(secondPass.deduplicatedCount, 3);
});

test('enforces 5MB limit, 5,000-row cap, chunked processing, auto-categorize mismatch, and CSV templates', async () => {
  assert.throws(() => assertImportByteSize(MAX_IMPORT_BYTES + 1), /5 MB/);

  const bigRows = ['SKU,Name'];
  for (let i = 0; i < MAX_IMPORT_ROWS + 50; i++) {
    bigRows.push(`00${i},Item ${i}`);
  }
  const parsedBig = parseGoogleSheetsCsv(bigRows.join('\n'), 'big.csv');
  assert.equal(parsedBig.rows.length, MAX_IMPORT_ROWS);
  assert.equal(parsedBig.truncated, true);

  const chunked = await processInChunks([1, 2, 3, 4, 5], (n) => n * 2, { chunkSize: 2 });
  assert.deepEqual(chunked, [2, 4, 6, 8, 10]);

  const cat = autoCategorizeHeaders(['รหัสอะไหล่', 'ชื่ออะไหล่', 'ราคาทุน', 'จุดสั่งซื้อ', 'คงเหลือ']);
  assert.equal(cat.category, 'stock_products');

  const preview = buildUnifiedImportPreview({
    sheet: {
      headers: ['SKU', 'Name', 'Cost', 'Min', 'Reorder_Qty'],
      rows: [['001', 'Breaker', '100', '2', '5']],
      sourceName: 'wrong.csv',
      detectedFormat: 'csv',
    },
    expectedCategory: 'pm_schedule',
    items: [{ valid: true }],
  });
  assert.equal(preview.isCategoryMismatch, true);
  assert.ok(preview.mismatchMessage && preview.mismatchMessage.includes('คลังอะไหล่'));

  const tpl = buildUnifiedCsvTemplate('stock_products');
  assert.equal(tpl.filename, 'template-stock-products.csv');
  assert.ok(tpl.content.includes('SKU'));
  assert.ok(parseDelimitedText(tpl.content).length >= 2);
});
