/**
 * Pure TypeScript Spreadsheet (.xlsx, .xls, .csv, .tsv) & Google Sheets Importer
 * Zero external dependencies — parses OOXML .xlsx via native browser DecompressionStream('deflate-raw'),
 * HTML/XML .xls tables, RFC 4180 CSV/TSV (Thai UTF-8 BOM safe), and Google Sheets CSV exports.
 */

export interface ParsedSheetMatrix {
  headers: string[];
  rows: string[][];
  sourceName: string;
  detectedFormat: 'xlsx' | 'xls' | 'csv' | 'google_sheets';
}

export interface ImportedShiftRosterItem {
  employeeId: string;
  employeeName: string;
  department: string;
  branch?: string;
  workDate: string; // YYYY-MM-DD
  shiftCode: string;
  valid: boolean;
  warning?: string;
}

export interface ImportedPmScheduleItem {
  title: string;
  department: string;
  branch?: string;
  issueGroup: string;
  frequencyDays: number;
  nextDueDate: string; // YYYY-MM-DD
  assignedTechnician?: string;
  checklistNote?: string;
  assetId?: string;
  scheduledDaysOfMonth?: number[]; // e.g. [1, 15, 28] when imported from 1..31 monthly PM grid
  valid: boolean;
  warning?: string;
}

export type ShiftRosterImportRow = ImportedShiftRosterItem;
export type PmImportRow = ImportedPmScheduleItem;

/**
 * Parses RFC 4180 CSV or TSV text into a 2D string array.
 */
export function parseDelimitedText(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = cleaned.split('\n')[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter =
    tabCount > commaCount && tabCount >= semiCount
      ? '\t'
      : semiCount > commaCount && commaCount === 0
        ? ';'
        : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

/**
 * Converts Excel column letters (A, B, ..., AA) to 0-based column index.
 */
function excelColToIndex(colRef: string): number {
  let idx = 0;
  for (let i = 0; i < colRef.length; i++) {
    const code = colRef.charCodeAt(i) - 64;
    if (code >= 1 && code <= 26) {
      idx = idx * 26 + code;
    }
  }
  return Math.max(0, idx - 1);
}

/**
 * Converts Excel serial date (e.g. 46022) to YYYY-MM-DD when reasonable.
 */
function excelSerialToIsoDate(serial: number): string {
  const utcDays = Math.floor(serial - 25569);
  const d = new Date(utcDays * 86_400_000);
  if (Number.isNaN(d.getTime())) return String(serial);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแตกไฟล์ .xlsx อัตโนมัติ กรุณาบันทึกเป็น .csv แล้วนำเข้าอีกครั้ง');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Reads ZIP Central Directory and extracts requested XML files from an .xlsx ArrayBuffer.
 */
async function extractZipEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, string>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65_557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('รูปแบบไฟล์ .xlsx ไม่ถูกต้อง');
  }

  const cdCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < cdCount; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const needed =
      fileName === 'xl/sharedStrings.xml' ||
      fileName === 'xl/styles.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(fileName);
    if (!needed) continue;

    if (localHeaderOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compressedSize);

    let rawData: Uint8Array;
    if (method === 0) {
      rawData = slice;
    } else if (method === 8) {
      rawData = await inflateRawBytes(slice);
    } else {
      continue;
    }
    entries.set(fileName, decoder.decode(rawData));
  }

  return entries;
}

/**
 * Parses an OOXML .xlsx file into a 2D array of cell strings.
 */
async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<string[][]> {
  const entries = await extractZipEntries(buffer);
  const parser = new DOMParser();

  // 1) Shared strings
  const sharedStrings: string[] = [];
  const ssXml = entries.get('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siNodes = Array.from(ssDoc.getElementsByTagName('si'));
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName('t'));
      sharedStrings.push(tNodes.map((t) => t.textContent || '').join(''));
    }
  }

  // 2) Date style indices from styles.xml
  const dateStyleIndexes = new Set<number>();
  const stylesXml = entries.get('xl/styles.xml');
  if (stylesXml) {
    const stDoc = parser.parseFromString(stylesXml, 'application/xml');
    const cellXfs = stDoc.getElementsByTagName('cellXfs')[0];
    if (cellXfs) {
      const xfs = Array.from(cellXfs.getElementsByTagName('xf'));
      xfs.forEach((xf, idx) => {
        const numFmtId = Number(xf.getAttribute('numFmtId') || '0');
        if (
          (numFmtId >= 14 && numFmtId <= 22) ||
          (numFmtId >= 45 && numFmtId <= 47)
        ) {
          dateStyleIndexes.add(idx);
        }
      });
    }
  }

  // 3) First worksheet
  const sheetKey =
    entries.has('xl/worksheets/sheet1.xml')
      ? 'xl/worksheets/sheet1.xml'
      : Array.from(entries.keys()).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));
  if (!sheetKey) {
    throw new Error('ไม่พบแผ่นงาน (Worksheet) ในไฟล์ Excel');
  }
  const sheetDoc = parser.parseFromString(entries.get(sheetKey) || '', 'application/xml');
  const rowNodes = Array.from(sheetDoc.getElementsByTagName('row'));
  const matrix: string[][] = [];

  for (const rNode of rowNodes) {
    const rowArr: string[] = [];
    const cNodes = Array.from(rNode.getElementsByTagName('c'));
    for (const cNode of cNodes) {
      const ref = cNode.getAttribute('r') || '';
      const colLetters = ref.replace(/\d+/g, '');
      const colIdx = colLetters ? excelColToIndex(colLetters) : rowArr.length;
      const cellType = cNode.getAttribute('t') || '';
      const styleIdx = Number(cNode.getAttribute('s') || '-1');

      let val = '';
      if (cellType === 'inlineStr') {
        const tNodes = Array.from(cNode.getElementsByTagName('t'));
        val = tNodes.map((t) => t.textContent || '').join('');
      } else {
        const vNode = cNode.getElementsByTagName('v')[0];
        const rawV = vNode?.textContent || '';
        if (cellType === 's') {
          val = sharedStrings[Number(rawV)] ?? '';
        } else if (cellType === 'b') {
          val = rawV === '1' ? 'TRUE' : 'FALSE';
        } else if (rawV && !cellType && dateStyleIndexes.has(styleIdx)) {
          const num = Number(rawV);
          val = Number.isFinite(num) && num > 20_000 && num < 80_000 ? excelSerialToIsoDate(num) : rawV;
        } else {
          val = rawV;
        }
      }

      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = val.trim();
    }
    if (rowArr.some((c) => c !== '')) {
      matrix.push(rowArr);
    }
  }

  return matrix;
}

/**
 * Parses HTML-table or XML Spreadsheet 2003 (.xls) exports.
 */
function parseLegacyXlsText(text: string): string[][] {
  const parser = new DOMParser();
  if (/<table[\s>]/i.test(text)) {
    const doc = parser.parseFromString(text, 'text/html');
    const trs = Array.from(doc.querySelectorAll('tr'));
    const out: string[][] = [];
    for (const tr of trs) {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((el) =>
        (el.textContent || '').replace(/\s+/g, ' ').trim()
      );
      if (cells.some(Boolean)) out.push(cells);
    }
    if (out.length > 0) return out;
  }
  if (/<Row[\s>]/i.test(text) && /<Data[\s>]/i.test(text)) {
    const doc = parser.parseFromString(text, 'application/xml');
    const rowEls = Array.from(doc.getElementsByTagName('Row'));
    const out: string[][] = [];
    for (const rowEl of rowEls) {
      const cells = Array.from(rowEl.getElementsByTagName('Cell')).map((c) => {
        const data = c.getElementsByTagName('Data')[0];
        return (data?.textContent || '').trim();
      });
      if (cells.some(Boolean)) out.push(cells);
    }
    if (out.length > 0) return out;
  }
  return parseDelimitedText(text);
}

/**
 * Reads an uploaded File (.xlsx, .xls, .csv, .tsv) into a normalized header + rows matrix.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedSheetMatrix> {
  const lower = file.name.toLowerCase();
  let matrix: string[][] = [];
  let detectedFormat: ParsedSheetMatrix['detectedFormat'] = 'csv';

  if (lower.endsWith('.xlsx')) {
    detectedFormat = 'xlsx';
    const buf = await file.arrayBuffer();
    matrix = await parseXlsxBuffer(buf);
  } else if (lower.endsWith('.xls')) {
    detectedFormat = 'xls';
    const buf = await file.arrayBuffer();
    // Check if actually ZIP-packaged xlsx renamed to .xls
    const headerBytes = new Uint8Array(buf.slice(0, 4));
    if (headerBytes[0] === 0x50 && headerBytes[1] === 0x4b) {
      matrix = await parseXlsxBuffer(buf);
    } else {
      const text = new TextDecoder('utf-8').decode(buf);
      matrix = parseLegacyXlsText(text);
    }
  } else {
    detectedFormat = 'csv';
    const text = await file.text();
    matrix = parseDelimitedText(text);
  }

  if (matrix.length === 0) {
    throw new Error('ไม่พบข้อมูลในไฟล์ที่เลือก กรุณาตรวจสอบว่ามีหัวตารางและข้อมูลอย่างน้อย 1 แถว');
  }

  const headers = matrix[0].map((h) => String(h || '').trim());
  const rows = matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));

  return {
    headers,
    rows,
    sourceName: file.name,
    detectedFormat,
  };
}

/**
 * Parses CSV text fetched from a Google Sheets URL.
 */
export function parseGoogleSheetsCsv(csvText: string, sourceName = 'Google Sheets'): ParsedSheetMatrix {
  const matrix = parseDelimitedText(csvText);
  if (matrix.length === 0) {
    throw new Error('ไม่พบข้อมูลใน Google Sheets ลิงก์นี้ (ตรวจสอบว่าตั้งค่าแชร์เป็น "ทุกคนที่มีลิงก์อ่านได้" แล้ว)');
  }
  return {
    headers: matrix[0].map((h) => String(h || '').trim()),
    rows: matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== '')),
    sourceName,
    detectedFormat: 'google_sheets',
  };
}

/**
 * Normalizes flexible date inputs (YYYY-MM-DD, DD/MM/YYYY, DD/MM/BBBB Thai year) to YYYY-MM-DD.
 */
export function normalizeFlexibleIsoDate(raw: string, fallbackYearMonth?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (year > 2400) year -= 543;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  if (fallbackYearMonth && /^\d{4}-\d{2}$/.test(fallbackYearMonth)) {
    const dayOnly = s.match(/^(\d{1,2})$/);
    if (dayOnly) {
      const d = Number(dayOnly[1]);
      if (d >= 1 && d <= 31) {
        return `${fallbackYearMonth}-${String(d).padStart(2, '0')}`;
      }
    }
  }
  return '';
}

/**
 * Converts parsed spreadsheet rows into Shift Roster preview items.
 * Supports BOTH:
 *  1) Wide monthly matrix (columns: Employee_ID/Name, Department?, Branch?, 1..31 or YYYY-MM-DD)
 *  2) Tall table (columns: Employee_ID, Employee_Name, Department, Work_Date, Shift_Code, Branch?)
 */
export function mapSheetToShiftRosterPreview(
  sheet: ParsedSheetMatrix,
  opts: {
    defaultDepartment: string;
    defaultMonthKey: string; // YYYY-MM
    cycleMode?: 'cycle_1_end' | 'cycle_16_15';
    employees: Array<{ id: string; code?: string; name: string; department?: string; branch?: string }>;
  }
): ImportedShiftRosterItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const empIdCol = findCol([/employee.?id/, /รหัสพนักงาน/, /^emp/, /^id$/]);
  const empNameCol = findCol([/employee.?name/, /ชื่อพนักงาน/, /ชื่อ-นามสกุล/, /^ชื่อ/, /^name$/]);
  const deptCol = findCol([/department/, /แผนก/, /ฝ่าย/]);
  const branchCol = findCol([/branch/, /site/, /area/, /สาขา/, /พื้นที่/, /จังหวัด/]);
  const workDateCol = findCol([/work.?date/, /วันที่/, /^date$/]);
  const shiftCodeCol = findCol([/shift.?code/, /รหัสกะ/, /กะทำงาน/, /^shift$/]);

  const matchEmployee = (rawId: string, rawName: string) => {
    const idClean = rawId.trim().toLowerCase();
    const nameClean = rawName.trim().toLowerCase();
    return opts.employees.find(
      (e) =>
        (idClean && (e.id.toLowerCase() === idClean || (e.code || '').toLowerCase() === idClean)) ||
        (nameClean && e.name.trim().toLowerCase() === nameClean)
    );
  };

  const results: ImportedShiftRosterItem[] = [];

  // Mode A: Tall table format (Work_Date + Shift_Code columns present)
  if (workDateCol !== -1 && shiftCodeCol !== -1) {
    for (const r of rows) {
      const rawId = empIdCol !== -1 ? String(r[empIdCol] || '').trim() : '';
      const rawName = empNameCol !== -1 ? String(r[empNameCol] || '').trim() : '';
      const matched = matchEmployee(rawId, rawName);
      const employeeId = matched?.id || rawId || `EMP-${rawName.slice(0, 8)}`;
      const employeeName = matched?.name || rawName || rawId;
      const department =
        (deptCol !== -1 ? String(r[deptCol] || '').trim() : '') ||
        matched?.department ||
        opts.defaultDepartment;
      const branch =
        (branchCol !== -1 ? String(r[branchCol] || '').trim() : '') ||
        matched?.branch ||
        undefined;
      const workDate = normalizeFlexibleIsoDate(String(r[workDateCol] || ''), opts.defaultMonthKey);
      const shiftCode = String(r[shiftCodeCol] || '').trim().toUpperCase();
      if (!employeeName && !employeeId) continue;

      const valid = Boolean(employeeId && workDate && shiftCode);
      results.push({
        employeeId,
        employeeName: employeeName || employeeId,
        department,
        branch,
        workDate,
        shiftCode,
        valid,
        warning: !workDate
          ? 'รูปแบบวันที่ไม่ถูกต้อง'
          : !shiftCode
            ? 'ไม่มีรหัสกะ'
            : !matched
              ? 'ไม่พบรหัสในทะเบียนพนักงาน (จะบันทึกตามชื่อที่นำเข้า)'
              : undefined,
      });
    }
    return results;
  }

  // Mode B: Wide matrix format (header columns contain date keys or day numbers 1..31)
  const dateCols: Array<{ idx: number; isoDate: string }> = [];
  const [baseYear, baseMonth] = opts.defaultMonthKey.split('-').map(Number);

  headers.forEach((h, idx) => {
    if (idx === empIdCol || idx === empNameCol || idx === deptCol || idx === branchCol) return;
    const isoDirect = normalizeFlexibleIsoDate(h);
    if (isoDirect) {
      dateCols.push({ idx, isoDate: isoDirect });
      return;
    }
    const dayMatch = h.match(/(?:^|\D)(\d{1,2})(?:\D|$)/);
    if (dayMatch) {
      const dayNum = Number(dayMatch[1]);
      if (dayNum >= 1 && dayNum <= 31 && baseYear && baseMonth) {
        let targetYear = baseYear;
        let targetMonth = baseMonth;
        if (opts.cycleMode === 'cycle_16_15' && dayNum <= 15) {
          targetMonth += 1;
          if (targetMonth > 12) {
            targetMonth = 1;
            targetYear += 1;
          }
        }
        dateCols.push({
          idx,
          isoDate: `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`,
        });
      }
    }
  });

  const resolvedNameCol = empNameCol !== -1 ? empNameCol : empIdCol !== -1 ? empIdCol : 0;

  for (const r of rows) {
    const rawId = empIdCol !== -1 ? String(r[empIdCol] || '').trim() : '';
    const rawName = String(r[resolvedNameCol] || '').trim();
    if (!rawId && !rawName) continue;
    const matched = matchEmployee(rawId, rawName);
    const employeeId = matched?.id || rawId || `EMP-${rawName.slice(0, 8)}`;
    const employeeName = matched?.name || rawName || rawId;
    const department =
      (deptCol !== -1 ? String(r[deptCol] || '').trim() : '') ||
      matched?.department ||
      opts.defaultDepartment;
    const branch =
      (branchCol !== -1 ? String(r[branchCol] || '').trim() : '') ||
      matched?.branch ||
      undefined;

    for (const dc of dateCols) {
      const code = String(r[dc.idx] || '').trim().toUpperCase();
      if (!code || code === '-' || code === '–') continue;
      results.push({
        employeeId,
        employeeName,
        department,
        branch,
        workDate: dc.isoDate,
        shiftCode: code,
        valid: Boolean(employeeId && dc.isoDate && code),
        warning: !matched ? 'ไม่พบชื่อในทะเบียนพนักงาน (จะบันทึกตามชื่อที่นำเข้า)' : undefined,
      });
    }
  }

  return results;
}

/**
 * Converts parsed spreadsheet rows into PM Schedule preview items.
 * Supports BOTH standard PM table rows AND monthly 1..31 PM plan sheets!
 */
export function mapSheetToPmSchedulePreview(
  sheet: ParsedSheetMatrix,
  opts: {
    defaultDepartment: string;
    defaultMonthKey: string; // YYYY-MM
    todayKey: string;
  }
): ImportedPmScheduleItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const titleCol = findCol([/title/, /ชื่องาน/, /รายการ/, /แผนงาน/, /pm.?name/, /อุปกรณ์/, /task/]);
  const deptCol = findCol([/department/, /แผนก/, /สถานที่/, /ฝ่าย/, /location/]);
  const branchCol = findCol([/branch/, /site/, /area/, /สาขา/, /พื้นที่/, /จังหวัด/]);
  const issueCol = findCol([/issue/, /หมวด/, /ระบบ/, /category/, /system/]);
  const freqCol = findCol([/freq/, /รอบ/, /ความถี่/, /days/]);
  const dueCol = findCol([/next.?due/, /due.?date/, /กำหนด/, /วันที่/]);
  const techCol = findCol([/tech/, /ช่าง/, /ผู้รับผิดชอบ/, /assigned/]);
  const checkCol = findCol([/check/, /หมายเหตุ/, /ขั้นตอน/, /note/]);
  const assetCol = findCol([/asset/, /รหัสเครื่อง/, /เครื่องจักร/]);

  // Detect day columns 1..31 for monthly PM schedule grid
  const dayCols: Array<{ idx: number; day: number }> = [];
  headers.forEach((h, idx) => {
    if (
      idx === titleCol ||
      idx === deptCol ||
      idx === branchCol ||
      idx === issueCol ||
      idx === freqCol ||
      idx === dueCol ||
      idx === techCol ||
      idx === checkCol ||
      idx === assetCol
    ) {
      return;
    }
    const trimmed = h.trim();
    if (/^\d{1,2}$/.test(trimmed)) {
      const d = Number(trimmed);
      if (d >= 1 && d <= 31) dayCols.push({ idx, day: d });
    }
  });

  const resolvedTitleCol = titleCol !== -1 ? titleCol : 0;
  const out: ImportedPmScheduleItem[] = [];

  for (const r of rows) {
    const title = String(r[resolvedTitleCol] || '').trim();
    if (!title) continue;

    const department =
      (deptCol !== -1 ? String(r[deptCol] || '').trim() : '') || opts.defaultDepartment;
    const branch = branchCol !== -1 ? String(r[branchCol] || '').trim() || undefined : undefined;
    const issueGroup =
      (issueCol !== -1 ? String(r[issueCol] || '').trim() : '') || 'ระบบปรับอากาศ (HVAC)';
    const assignedTechnician =
      techCol !== -1 ? String(r[techCol] || '').trim() || undefined : undefined;
    const checklistNote =
      checkCol !== -1 ? String(r[checkCol] || '').trim() || undefined : undefined;
    const assetId = assetCol !== -1 ? String(r[assetCol] || '').trim() || undefined : undefined;

    // Gather marked days in 1..31 monthly grid
    const markedDays: number[] = [];
    for (const dc of dayCols) {
      const mark = String(r[dc.idx] || '').trim();
      if (mark && mark !== '-' && mark !== '0' && mark.toLowerCase() !== 'false') {
        markedDays.push(dc.day);
      }
    }

    let freq = 30;
    if (freqCol !== -1) {
      const rawFreq = String(r[freqCol] || '').trim();
      const numMatch = rawFreq.match(/\d+/);
      if (numMatch) {
        freq = Math.max(1, Math.min(3650, Number(numMatch[0])));
      } else if (/สัปดาห์|week/i.test(rawFreq)) {
        freq = 7;
      } else if (/ปี|year/i.test(rawFreq)) {
        freq = 365;
      } else if (/ไตรมาส|quarter/i.test(rawFreq)) {
        freq = 90;
      }
    } else if (markedDays.length >= 2) {
      const avgGap = Math.round((markedDays[markedDays.length - 1] - markedDays[0]) / (markedDays.length - 1));
      freq = Math.max(1, Math.min(31, avgGap || 7));
    }

    let nextDueDate = dueCol !== -1 ? normalizeFlexibleIsoDate(String(r[dueCol] || ''), opts.defaultMonthKey) : '';
    if (!nextDueDate && markedDays.length > 0 && /^\d{4}-\d{2}$/.test(opts.defaultMonthKey)) {
      const firstDay = markedDays[0];
      nextDueDate = `${opts.defaultMonthKey}-${String(firstDay).padStart(2, '0')}`;
    }
    if (!nextDueDate) {
      nextDueDate = opts.todayKey;
    }

    const extraChecklist =
      markedDays.length > 0
        ? [checklistNote, `วันตรวจประจำเดือน: วันที่ ${markedDays.join(', ')}`].filter(Boolean).join('\n')
        : checklistNote;

    out.push({
      title,
      department,
      branch,
      issueGroup,
      frequencyDays: freq,
      nextDueDate,
      assignedTechnician,
      checklistNote: extraChecklist,
      assetId,
      scheduledDaysOfMonth: markedDays.length > 0 ? markedDays : undefined,
      valid: Boolean(title && department && nextDueDate),
      warning: !nextDueDate ? 'ใช้กำหนดวันที่วันนี้แทน' : undefined,
    });
  }

  return out;
}
