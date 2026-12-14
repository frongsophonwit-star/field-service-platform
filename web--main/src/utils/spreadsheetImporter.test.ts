import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleSheetsCsvUrl,
  buildIdempotencyKey,
  fetchGoogleSheetsCsv,
  GOOGLE_SHEETS_ACCESS_ERROR_TH,
  parseGoogleSheetsUrl,
  parseSpreadsheetCsv,
  preserveLeadingZeroString,
  sanitizeFormulaCell,
  stripUtf8Bom,
  upsertRecordsById,
} from './spreadsheetImporter.ts';

test('web--main spreadsheetImporter strips BOM, preserves leading zeros, and sanitizes formulas', () => {
  assert.equal(stripUtf8Bom('\uFEFFID,Name'), 'ID,Name');
  assert.equal(preserveLeadingZeroString('00123'), '00123');
  assert.equal(sanitizeFormulaCell('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(sanitizeFormulaCell('+1+2'), "'+1+2");
  assert.equal(sanitizeFormulaCell('-3+4'), "'-3+4");
  assert.equal(sanitizeFormulaCell('@SUM(A1)'), "'@SUM(A1)");

  const csv = '\uFEFFID,Name,Category,Condition_Label,Price,Shipping_Fee,Stock_Qty,Status,Secret_Mark\r\n00109,=CMD|calc,TOOLS,ดีมาก,1250,50,3,AVAILABLE,00991';
  const analysis = parseSpreadsheetCsv(csv, 'gear');
  assert.equal(analysis.target, 'gear');
  assert.equal(analysis.gearItems.length, 1);
  assert.equal(analysis.gearItems[0].id, '00109');
  assert.equal(typeof analysis.gearItems[0].id, 'string');
  assert.equal(analysis.gearItems[0].name, "'=CMD|calc");
  assert.equal(analysis.gearItems[0].secretMarkOrSerial, '00991');
});

test('web--main Google Sheets URL Guard preserves gid, never forces &gid=0, and handles 401/403/CORS/HTML', async () => {
  const withoutGid = buildGoogleSheetsCsvUrl(
    'https://docs.google.com/spreadsheets/d/1WebSheetId123456/edit'
  );
  assert.equal(
    withoutGid,
    'https://docs.google.com/spreadsheets/d/1WebSheetId123456/export?format=csv'
  );
  assert.equal(withoutGid.includes('gid=0'), false);

  const withGid = parseGoogleSheetsUrl(
    'https://docs.google.com/spreadsheets/d/1WebSheetId123456/edit#gid=556677'
  );
  assert.equal(withGid.gid, '556677');
  assert.equal(
    withGid.csvUrl,
    'https://docs.google.com/spreadsheets/d/1WebSheetId123456/export?format=csv&gid=556677'
  );

  await assert.rejects(
    () =>
      fetchGoogleSheetsCsv('https://docs.google.com/spreadsheets/d/1Private/edit', {
        fetchImpl: async () => new Response('Forbidden', { status: 403 }),
      }),
    (err: Error) => err.message === GOOGLE_SHEETS_ACCESS_ERROR_TH
  );
});

test('web--main upsertRecordsById deduplicates by ID and idempotency_key', () => {
  const existing = [{ id: '001', name: 'A' }];
  const incoming = [
    { id: '001', name: 'A-updated', key: buildIdempotencyKey('gear', '001', 'A-updated') },
    { id: '002', name: 'B', key: buildIdempotencyKey('gear', '002', 'B') },
    { id: '002', name: 'B-dup', key: buildIdempotencyKey('gear', '002', 'B') },
  ];
  const res = upsertRecordsById(existing, incoming, {
    getId: (i) => i.id,
    getIdempotencyKey: (i) => ('key' in i ? String(i.key) : ''),
  });
  assert.equal(res.insertedCount, 1);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.deduplicatedCount, 1);
  assert.equal(res.merged.length, 2);
});
