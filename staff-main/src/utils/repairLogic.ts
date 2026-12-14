import type {
  AppPermissionKey,
  AppUser,
  DashboardSummary,
  Employee,
  IssueGroupChartStat,
  PivotRowStats,
  PivotSummary,
  PublicRepairTrackingItem,
  Quotation,
  QuotationItem,
  RepairPriority,
  RepairStatus,
  RepairTicket,
  StockMovementType,
  StockProduct,
  StockStatus,
  StockTransaction,
  UserAccessRole,
} from '../types/index.ts';

export const REPAIR_ISSUE_GROUPS: string[] = [
  '🏢 งานโครงสร้าง ฝ้า ผนัง และประตูหน้าต่าง',
  '❄️ ระบบปรับอากาศและระบายอากาศ (HVAC)',
  '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล',
  '⚡ ระบบไฟฟ้ากำลังและแสงสว่าง',
  '🔒 ระบบรักษาความปลอดภัย กล้องวงจรปิด',
  '💻 ระบบคอมพิวเตอร์ เน็ตเวิร์ก และไอที',
  '⚙️ งานติดตั้ง',
  'อื่นๆ',
];

export const REPAIR_DEPARTMENTS: string[] = [
  'ฝ่ายอาคาร',
  'พิมพ์ที่อยู่: หมู่บ้านกลางกรุง',
  'พิมพ์ที่อยู่: 4/3',
  'พิมพ์ที่อยู่: ชั้น30 ตึกโมเดิร์นโฮม',
  'อื่นๆ',
];

export function extractSpreadsheetIdFromInput(input: string): string | null {
  const trimmed = String(input || '').trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,120})/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9_-]{20,120}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function extractDriveImagePreviewUrl(rawUrl: string): {
  isSafeUrl: boolean;
  previewUrl: string;
  openUrl: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { isSafeUrl: false, previewUrl: '', openUrl: '' };
  }
  if (trimmed.startsWith('data:image/')) {
    return { isSafeUrl: true, previewUrl: trimmed, openUrl: '' };
  }
  if (/^\/api\/media\/img_[a-f0-9]{24}\.(jpg|png|webp)$/i.test(trimmed)) {
    return { isSafeUrl: true, previewUrl: trimmed, openUrl: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { isSafeUrl: false, previewUrl: '', openUrl: '' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { isSafeUrl: false, previewUrl: '', openUrl: '' };
  }

  if (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com') {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
    const idParam = parsed.searchParams.get('id');
    const fileId = fileMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]{10,120}$/.test(idParam) ? idParam : '');
    if (fileId) {
      return {
        isSafeUrl: true,
        previewUrl: `https://lh3.googleusercontent.com/d/${fileId}`,
        openUrl: `https://drive.google.com/file/d/${fileId}/view`,
      };
    }
  }

  return {
    isSafeUrl: true,
    previewUrl: trimmed,
    openUrl: trimmed,
  };
}

export function parseReporterCell(raw: string): { name: string; company?: string } {
  const trimmed = String(raw || '').trim();
  const m = trimmed.match(/^(.+?)\s*\((?:ทีม|บริษัท):\s*([^)]+)\)\s*$/);
  if (m) {
    return {
      name: m[1].trim(),
      company: m[2].trim() || undefined,
    };
  }
  return { name: trimmed };
}

export function validateStockProductInput(input: {
  sku?: string;
  name?: string;
  category?: string;
  branch?: string;
  cost?: number;
  price?: number;
  qty?: number;
  min?: number;
}): { valid: boolean; error?: string } {
  if (!input.sku || !input.sku.trim()) {
    return { valid: false, error: 'กรุณาระบุรหัสอะไหล่ (SKU)' };
  }
  if (!input.name || !input.name.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่ออะไหล่' };
  }
  if (!input.category || !input.category.trim()) {
    return { valid: false, error: 'กรุณาระบุหมวดหมู่อะไหล่' };
  }
  if (typeof input.cost !== 'number' || Number.isNaN(input.cost) || input.cost < 0) {
    return { valid: false, error: 'ราคาทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
  }
  if (typeof input.price !== 'number' || Number.isNaN(input.price) || input.price < 0) {
    return { valid: false, error: 'ราคาขายต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
  }
  if (!Number.isInteger(input.qty) || (input.qty ?? -1) < 0) {
    return { valid: false, error: 'จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป' };
  }
  if (!Number.isInteger(input.min) || (input.min ?? -1) < 0) {
    return { valid: false, error: 'จุดเตือนขั้นต่ำต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป' };
  }
  return { valid: true };
}

export function normalizeStatusLabel(rawStatus?: string | null): RepairStatus {
  const val = String(rawStatus ?? '').trim();
  if (val === 'ซ่อมเสร็จสิ้น' || val === 'ดำเนินการเสร็จสิ้น' || val === 'เสร็จสิ้น') {
    return 'ดำเนินการเสร็จสิ้น';
  }
  if (val === 'กำลังดำเนินการ') {
    return 'กำลังดำเนินการ';
  }
  return 'รอดำเนินการ';
}

export function cleanSiteLabel(rawDept?: string | null): string {
  const s = String(rawDept ?? '').trim();
  if (!s) return 'ไม่ระบุสถานที่';
  return s.replace(/^(พิมพ์ที่อยู่:|แนบลิงก์ Google Maps:|อื่นๆ:)\s*/i, '').trim() || s;
}

export function normalizeTechGroupLabel(rawTech?: string | null): string {
  const cleaned = String(rawTech ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
    .join(', ');
  return cleaned || 'ไม่ระบุผู้รับผิดชอบ';
}

function getBangkokDateTimeParts(date: Date): {
  dd: string;
  mm: string;
  yyyy: string;
  hh: string;
  min: string;
  ss: string;
} {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const rawHour = pick('hour');
  return {
    dd: pick('day'),
    mm: pick('month'),
    yyyy: pick('year'),
    hh: rawHour === '24' ? '00' : rawHour,
    min: pick('minute'),
    ss: pick('second'),
  };
}

export function formatThaiDateTime(dateInput?: Date | string): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return String(dateInput || '');
  const p = getBangkokDateTimeParts(date);
  return `${p.dd}/${p.mm}/${p.yyyy}, ${p.hh}:${p.min}:${p.ss}`;
}

export function getTodayBangkokDateKey(dateInput?: Date): string {
  const p = getBangkokDateTimeParts(dateInput || new Date());
  return `${p.yyyy}-${p.mm}-${p.dd}`;
}

export function computeDashboardSummary(tickets: RepairTicket[]): DashboardSummary {
  let done = 0;
  let doing = 0;
  let wait = 0;
  let latestNotice: DashboardSummary['latestNotice'] = null;

  const sorted = [...tickets].sort((a, b) => {
    const tA = new Date(a.updatedAt || a.timestamp).getTime() || 0;
    const tB = new Date(b.updatedAt || b.timestamp).getTime() || 0;
    return tB - tA;
  });

  for (const ticket of sorted) {
    const status = normalizeStatusLabel(ticket.status);
    if (status === 'ดำเนินการเสร็จสิ้น') {
      done++;
    } else if (status === 'กำลังดำเนินการ') {
      doing++;
    } else {
      wait++;
      if (!latestNotice) {
        latestNotice = {
          id: ticket.id,
          title: `${ticket.issueGroup || 'งานแจ้งซ่อม'} — ${cleanSiteLabel(ticket.department)}`,
          desc: ticket.description || 'โปรดตรวจสอบและดำเนินการ',
          date: ticket.timestamp.split(',')[0] || 'วันนี้',
          department: cleanSiteLabel(ticket.department),
          status,
        };
      }
    }
  }

  if (!latestNotice && sorted.length > 0) {
    const first = sorted[0];
    latestNotice = {
      id: first.id,
      title: `${first.issueGroup || 'งานแจ้งซ่อม'} — ${cleanSiteLabel(first.department)}`,
      desc: first.description || 'ดำเนินการเรียบร้อย',
      date: first.timestamp.split(',')[0] || 'วันนี้',
      department: cleanSiteLabel(first.department),
      status: normalizeStatusLabel(first.status),
    };
  }

  return {
    done,
    doing,
    wait,
    total: tickets.length,
    latestNotice,
  };
}

export function computePivotSummary(tickets: RepairTicket[]): PivotSummary {
  const bySite: Record<string, PivotRowStats> = {};
  const byTechnician: Record<string, PivotRowStats> = {};

  for (const ticket of tickets) {
    const status = normalizeStatusLabel(ticket.status);
    const site = cleanSiteLabel(ticket.department);
    const tech = normalizeTechGroupLabel(ticket.technician);

    if (!bySite[site]) {
      bySite[site] = { pending: 0, doing: 0, done: 0, total: 0 };
    }
    if (!byTechnician[tech]) {
      byTechnician[tech] = { pending: 0, doing: 0, done: 0, total: 0 };
    }

    if (status === 'รอดำเนินการ') {
      bySite[site].pending++;
      byTechnician[tech].pending++;
    } else if (status === 'กำลังดำเนินการ') {
      bySite[site].doing++;
      byTechnician[tech].doing++;
    } else {
      bySite[site].done++;
      byTechnician[tech].done++;
    }

    bySite[site].total++;
    byTechnician[tech].total++;
  }

  return {
    totalJobs: tickets.length,
    bySite,
    byTechnician,
  };
}

export function generateNextPONumber(transactions: StockTransaction[]): string {
  let maxNum = 0;
  for (const tx of transactions) {
    const ref = String(tx.ref || '').trim();
    if (ref.startsWith('PO-')) {
      const parsed = parseInt(ref.replace('PO-', ''), 10);
      if (!Number.isNaN(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }
  return `PO-${String(maxNum + 1).padStart(4, '0')}`;
}

export function validateRepairInput(input: {
  name?: string;
  department?: string;
  issueGroup?: string;
  description?: string;
}): { valid: boolean; error?: string } {
  if (!input.name || !input.name.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่อผู้แจ้งซ่อม' };
  }
  if (!input.department || !input.department.trim()) {
    return { valid: false, error: 'กรุณาเลือกสถานที่ / แผนกที่แจ้ง' };
  }
  if (!input.issueGroup || !input.issueGroup.trim()) {
    return { valid: false, error: 'กรุณาเลือกกลุ่มของปัญหา' };
  }
  if (!input.description || !input.description.trim()) {
    return { valid: false, error: 'กรุณาระบุรายละเอียดอาการเสีย' };
  }
  return { valid: true };
}

export function computeStockStatus(qty: number, min: number): StockStatus {
  const safeQty = Number.isFinite(qty) ? qty : 0;
  const safeMin = Number.isFinite(min) ? Math.max(0, min) : 0;
  if (safeQty <= 0) return 'OUT_OF_STOCK';
  if (safeQty <= safeMin) return 'LOW_STOCK';
  return 'NORMAL';
}

export function formatStandardTimestamp(dateInput?: Date | string): string {
  const date = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(date.getTime())) return String(dateInput || '');
  const p = getBangkokDateTimeParts(date);
  return `${p.yyyy}-${p.mm}-${p.dd} ${p.hh}:${p.min}:${p.ss}`;
}

export function validateStockTransaction(
  product: StockProduct | undefined,
  type: StockMovementType,
  qty: number,
  options?: { adjustDirection?: 'ADD' | 'SUB'; note?: string }
): { valid: boolean; newQty?: number; signedQty?: number; error?: string } {
  if (!product) {
    return { valid: false, error: 'ไม่พบรหัสอะไหล่นี้ในคลัง' };
  }
  if (!Number.isInteger(qty) || qty < 1) {
    return { valid: false, error: 'กรุณาระบุจำนวนเป็นตัวเลขตั้งแต่ 1 ขึ้นไป' };
  }
  if (type === 'ADJUST' && (!options?.note || !options.note.trim())) {
    return { valid: false, error: 'การปรับยอด (ADJUST) จำเป็นต้องระบุเหตุผล/หมายเหตุทุกครั้ง' };
  }
  const isDeduct =
    type === 'OUT' || (type === 'ADJUST' && options?.adjustDirection === 'SUB');
  if (isDeduct && qty > product.qty) {
    return {
      valid: false,
      error: `เบิก/ลดยอดไม่ได้ คงเหลือในคลัง (${product.qty}) ไม่เพียงพอสำหรับ (${qty})`,
    };
  }
  const signedQty = isDeduct ? -qty : qty;
  const newQty = product.qty + signedQty;
  return { valid: true, newQty, signedQty };
}

export interface StockLedgerAuditIssue {
  kind: 'continuity_gap' | 'balance_mismatch' | 'duplicate_out_ref';
  sku: string;
  movementId?: string;
  message: string;
}

export function auditStockLedger(
  products: StockProduct[],
  transactions: StockTransaction[]
): StockLedgerAuditIssue[] {
  const issues: StockLedgerAuditIssue[] = [];
  const bySku = new Map<string, StockTransaction[]>();
  const productMap = new Map(products.map((p) => [p.sku, p]));

  for (const tx of transactions) {
    const list = bySku.get(tx.sku) || [];
    list.push(tx);
    bySku.set(tx.sku, list);
  }

  // Check duplicate OUT with same Ref_ID + Part_ID among ACTIVE rows (ignoring MANUAL/empty)
  const seenActiveOut = new Map<string, StockTransaction>();
  for (const tx of transactions) {
    if ((tx.status || 'ACTIVE') === 'VOID') continue;
    if (tx.type !== 'OUT') continue;
    const refNorm = String(tx.ref || '').trim().toUpperCase();
    if (!refNorm || refNorm === 'MANUAL') continue;
    const key = `${tx.sku}::${refNorm}`;
    if (seenActiveOut.has(key)) {
      issues.push({
        kind: 'duplicate_out_ref',
        sku: tx.sku,
        movementId: tx.id,
        message: `พบการเบิกออกซ้ำอ้างอิงเดิม (${tx.ref}) สำหรับ ${tx.sku} (${tx.id})`,
      });
    } else {
      seenActiveOut.set(key, tx);
    }
  }

  for (const [sku, list] of bySku.entries()) {
    // Only check chronological chain for rows that carry qtyBefore metadata
    const chronological = [...list].reverse();
    let prevAfter: number | null = null;
    for (const tx of chronological) {
      if (typeof tx.qtyBefore === 'number' && prevAfter !== null && tx.qtyBefore !== prevAfter) {
        issues.push({
          kind: 'continuity_gap',
          sku,
          movementId: tx.id,
          message: `ยอดไม่ต่อเนื่องที่ ${tx.id} (${sku}): แถวก่อนหลังทำ=${prevAfter} แต่แถวนี้ก่อนทำ=${tx.qtyBefore}`,
        });
      }
      prevAfter = tx.newQty;
    }

    const prod = productMap.get(sku);
    const latestActive = list.find((t) => (t.status || 'ACTIVE') === 'ACTIVE');
    if (prod && latestActive && prod.qty !== latestActive.newQty) {
      // Check if the absolute latest row (even a reversal) matches prod.qty
      const latestAny = list[0];
      if (!latestAny || prod.qty !== latestAny.newQty) {
        issues.push({
          kind: 'balance_mismatch',
          sku,
          movementId: latestAny?.id,
          message: `ยอดคงเหลือปัจจุบันของ ${sku} (${prod.qty}) ไม่ตรงกับยอดล่าสุดในประวัติ (${latestAny?.newQty ?? 'ไม่มี'})`,
        });
      }
    }
  }

  return issues;
}

export function filterAndSearchRepairs(
  tickets: RepairTicket[],
  options: {
    status?: RepairStatus | 'ALL';
    keyword?: string;
  }
): RepairTicket[] {
  const kw = (options.keyword || '').trim().toLowerCase();
  const statusFilter = options.status && options.status !== 'ALL' ? normalizeStatusLabel(options.status) : null;

  return tickets.filter((ticket) => {
    if (statusFilter && normalizeStatusLabel(ticket.status) !== statusFilter) {
      return false;
    }
    if (!kw) return true;
    const haystack = [
      ticket.id,
      ticket.name,
      ticket.department,
      ticket.issueGroup,
      ticket.description,
      ticket.technician,
      ticket.note,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(kw);
  });
}

export function buildSheetRowsFromRepairs(tickets: RepairTicket[]): string[][] {
  const headers = [
    'ประทับเวลา',
    'รายละเอียดปัญหา',
    'เอกสารประกอบปัญหา',
    'ชื่อผู้แจ้ง',
    'แผนก',
    'กลุ่มของปัญหา',
    'สถานะ',
    'ผู้รับผิดชอบ',
    'อาการ/ปัญหา',
    'วันที่แก้ไขสำเร็จ',
  ];

  const rows = tickets.map((t) => [
    t.timestamp,
    t.description,
    t.imageUrls.join('\n'),
    t.company ? `${t.name} (ทีม: ${t.company})` : t.name,
    t.department,
    t.issueGroup,
    t.status,
    t.technician,
    t.note,
    t.completedAt,
  ]);

  return [headers, ...rows];
}

export function parseImageCellUrls(raw: string): string[] {
  const text = String(raw || '').trim();
  if (!text) return [];
  const results: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('data:image/')) {
      results.push(trimmed);
      continue;
    }
    for (const part of trimmed.split(',')) {
      const candidate = part.trim();
      if (
        candidate.startsWith('https://') ||
        candidate.startsWith('http://') ||
        candidate.startsWith('/api/media/')
      ) {
        results.push(candidate);
      }
    }
  }
  return results;
}

export function extractWebRepairMetadata(input: {
  description?: string;
  rawReporter?: string;
  note?: string;
  department?: string;
  fallbackId: string;
}): {
  id: string;
  cleanReporterName: string;
  customerPhone?: string;
  source?: 'staff' | 'customer' | 'web--main';
} {
  const desc = String(input.description || '').trim();
  const note = String(input.note || '').trim();
  const dept = String(input.department || '').trim();
  const rawReporter = String(input.rawReporter || '').trim();

  const repIdMatch =
    desc.match(/\[(REP-[A-Z0-9-]+)\]/i) ||
    note.match(/(?:รหัส\s*:\s*|\[)(REP-[A-Z0-9-]+)/i) ||
    desc.match(/\b(REP-[A-Z0-9-]+)\b/i);
  const extractedId = repIdMatch?.[1]?.trim().toUpperCase() || input.fallbackId;

  const reporterPhoneMatch = rawReporter.match(/\(โทร:\s*([^)]+)\)/i);
  const notePhoneMatch = note.match(/โทร(?:ลูกค้า)?:\s*([0-9+\-\s]{8,20})/i);
  const customerPhone = (reporterPhoneMatch?.[1] || notePhoneMatch?.[1] || '').trim() || undefined;
  const cleanReporterName = rawReporter.replace(/\s*\(โทร:\s*[^)]+\)\s*/gi, ' ').trim();

  const isWebSource =
    /source\s*:\s*web--main/i.test(note) ||
    /หน้าร้าน\s*web/i.test(dept) ||
    /^REP-/i.test(extractedId);

  return {
    id: extractedId,
    cleanReporterName,
    customerPhone,
    source: isWebSource ? 'web--main' : undefined,
  };
}

export function isWebStorefrontRepairTicket(
  ticket: Pick<RepairTicket, 'id' | 'source' | 'department' | 'note'> | null | undefined
): boolean {
  if (!ticket) return false;
  if (ticket.source === 'web--main') return true;
  if (/^REP-/i.test(String(ticket.id || '').trim())) return true;
  if (/source\s*:\s*web--main/i.test(String(ticket.note || ''))) return true;
  if (/หน้าร้าน\s*web/i.test(String(ticket.department || ''))) return true;
  return false;
}

export interface ClaimableUserLike {
  accessRole?: UserAccessRole | string;
  role?: string;
  active?: boolean;
  permissions?: AppPermissionKey[];
}

const TECHNICIAN_CLAIM_ROLE_RE =
  /^(admin|dept head|staff|tech|chief_eng|deputy_chief|สตาฟช่าง|ช่าง|ช่างปฏิบัติการ|หัวหน้าช่าง|รองหัวหน้าช่าง)$/i;

/**
 * Checks whether a staff/technician user can claim a repair ticket (both WO-* and REP-* / web--main).
 */
export function canClaimRepairJob(
  user: ClaimableUserLike | null | undefined,
  ticket?: Pick<RepairTicket, 'id' | 'status' | 'source'> | null
): boolean {
  if (!user) return false;
  if (user.active === false) return false;
  if (ticket && ticket.status === 'ดำเนินการเสร็จสิ้น') return false;

  const accessRole = String(user.accessRole || '').trim();
  const roleTitle = String(user.role || '').trim();
  const perms = Array.isArray(user.permissions) ? user.permissions : null;

  if (accessRole === 'Admin') return true;
  if (perms !== null) {
    if (perms.includes('staff')) return true;
    // If explicit permissions list is provided and excludes 'staff', disallow claiming
    return false;
  }

  if (accessRole === 'Dept Head' || accessRole === 'Staff') return true;
  if (roleTitle && TECHNICIAN_CLAIM_ROLE_RE.test(roleTitle)) return true;

  return false;
}

export function parseRepairsFromSheetRows(rows: string[][]): RepairTicket[] {
  if (!rows || rows.length <= 1) return [];
  const tickets: RepairTicket[] = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const desc = String(row[1] || '').trim();
    const rawReporter = String(row[3] || '').trim();
    if (!desc && !rawReporter) continue;

    const note = String(row[8] || '').trim();
    const rawDepartment = (String(row[4] || '').trim() || 'ฝ่ายอาคาร').replace(
      /ฝ่ายอาคารสถานที่/g,
      'ฝ่ายอาคาร'
    );
    const webMeta = extractWebRepairMetadata({
      description: desc,
      rawReporter,
      note,
      department: rawDepartment,
      fallbackId: `SHEET-${i + 1}`,
    });
    const reporter = parseReporterCell(webMeta.cleanReporterName || rawReporter);
    const status = normalizeStatusLabel(row[6] || 'รอดำเนินการ');
    const timestamp = String(row[0] || formatThaiDateTime()).trim();
    const imageUrls = parseImageCellUrls(String(row[2] || ''));

    tickets.push({
      id: webMeta.id,
      timestamp,
      description: desc,
      imageUrls,
      name: reporter.name || 'ผู้แจ้งซ่อม',
      company: reporter.company,
      customerPhone: webMeta.customerPhone,
      source: webMeta.source,
      department: rawDepartment,
      issueGroup: String(row[5] || '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล').trim(),
      status,
      technician: String(row[7] || '').trim(),
      note,
      completedAt: String(row[9] || '').trim(),
      history: [
        {
          id: `hist-${i + 1}`,
          timestamp,
          status,
          technician: String(row[7] || '').trim(),
          note: note || 'นำเข้าจาก Google Sheet ระบบงานช่าง',
          actor: reporter.name || 'Google Sheet',
        },
      ],
      syncState: 'synced',
      updatedAt: new Date().toISOString(),
    });
  }

  return tickets;
}

export function buildLineStatusFlexPayload(
  targetUserId: string,
  ticket: RepairTicket,
  previousStatus?: RepairStatus,
  companyName = 'GALAXY STAFF SERVICE'
) {
  const isNew = !previousStatus;
  const headerBg =
    ticket.status === 'ดำเนินการเสร็จสิ้น'
      ? '#15803D'
      : ticket.status === 'กำลังดำเนินการ'
        ? '#B45309'
        : '#0B3D91';

  const headerTitle = isNew
    ? '⚡ แจ้งซ่อมใหม่เข้าระบบ'
    : `🔔 อัปเดตสถานะ: ${ticket.status}`;

  const bodyContents: Array<Record<string, unknown>> = [
    { type: 'text', text: `รหัสงาน: ${ticket.id}`, color: '#94A3B8', size: 'xs' },
    { type: 'text', text: `ผู้แจ้ง: ${ticket.name}`, color: '#F1F5F9', size: 'sm', wrap: true },
    { type: 'text', text: `สถานที่: ${ticket.department}`, color: '#F1F5F9', size: 'sm', wrap: true },
    { type: 'text', text: `หมวดปัญหา: ${ticket.issueGroup}`, color: '#38BDF8', size: 'sm', weight: 'bold', wrap: true },
    { type: 'text', text: `อาการ: ${ticket.description}`, color: '#CBD5E1', size: 'sm', wrap: true },
  ];

  if (previousStatus && previousStatus !== ticket.status) {
    bodyContents.push({
      type: 'text',
      text: `สถานะ: ${previousStatus} → ${ticket.status}`,
      color: '#FBBF24',
      size: 'sm',
      weight: 'bold',
      wrap: true,
    });
  }

  if (ticket.technician) {
    bodyContents.push({
      type: 'text',
      text: `ผู้รับผิดชอบ: ${ticket.technician}`,
      color: '#E2E8F0',
      size: 'sm',
      wrap: true,
    });
  }

  if (ticket.note) {
    bodyContents.push({
      type: 'text',
      text: `บันทึกช่าง: ${ticket.note}`,
      color: '#A7F3D0',
      size: 'sm',
      wrap: true,
    });
  }

  return {
    to: targetUserId,
    messages: [
      {
        type: 'flex',
        altText: `${headerTitle} — ${ticket.department} (${ticket.issueGroup})`,
        contents: {
          type: 'bubble',
          size: 'giga',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: headerBg,
            contents: [
              { type: 'text', text: companyName.toUpperCase(), weight: 'bold', size: 'xs', color: '#E0F2FE' },
              { type: 'text', text: headerTitle, weight: 'bold', size: 'lg', color: '#FFFFFF' },
            ],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            backgroundColor: '#0F172A',
            contents: bodyContents,
          },
        },
      },
    ],
  };
}

export function validateCustomerRepairInput(input: {
  name?: string;
  customerPhone?: string;
  department?: string;
  issueGroup?: string;
  description?: string;
}): { valid: boolean; error?: string } {
  if (!input.name || !input.name.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่อลูกค้าหรือผู้ติดต่อ' };
  }
  const phone = (input.customerPhone || '').trim();
  if (!phone || phone.length < 8) {
    return { valid: false, error: 'กรุณาระบุเบอร์โทรศัพท์ติดต่อที่ถูกต้อง (อย่างน้อย 8 หลัก)' };
  }
  if (!input.department || !input.department.trim()) {
    return { valid: false, error: 'กรุณาระบุสถานที่ / อาคาร / สาขา' };
  }
  if (!input.issueGroup || !input.issueGroup.trim()) {
    return { valid: false, error: 'กรุณาเลือกประเภทปัญหาที่พบ' };
  }
  if (!input.description || !input.description.trim()) {
    return { valid: false, error: 'กรุณาอธิบายรายละเอียดอาการเสีย' };
  }
  return { valid: true };
}

export function getEmployeeRoles(emp: { role?: string; roles?: string[] }): string[] {
  const rawList = Array.isArray(emp.roles) && emp.roles.length > 0
    ? emp.roles
    : emp.role
      ? emp.role.split(/[,/]+/)
      : [];
  const unique: string[] = [];
  for (const item of rawList) {
    const cleaned = String(item || '').trim();
    if (cleaned && !unique.includes(cleaned)) {
      unique.push(cleaned);
    }
  }
  return unique;
}

export function formatEmployeeRoles(emp: { role?: string; roles?: string[] }): string {
  const list = getEmployeeRoles(emp);
  return list.length > 0 ? list.join(', ') : 'ช่างเทคนิค';
}

export function validateEmployeeInput(input: {
  name?: string;
  role?: string;
  roles?: string[];
  department?: string;
  phone?: string;
}): { valid: boolean; error?: string } {
  if (!input.name || !input.name.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่อ-นามสกุลพนักงาน' };
  }
  const normalizedRoles = getEmployeeRoles({ role: input.role, roles: input.roles });
  if (normalizedRoles.length === 0) {
    return { valid: false, error: 'กรุณาเลือกหรือเพิ่มตำแหน่ง / บทบาทอย่างน้อย 1 ตำแหน่ง' };
  }
  if (!input.department || !input.department.trim()) {
    return { valid: false, error: 'กรุณาระบุแผนก / ทีมสังกัด' };
  }
  if (input.phone && input.phone.trim().length > 0 && input.phone.trim().length < 8) {
    return { valid: false, error: 'เบอร์โทรศัพท์ติดต่อต้องมีความยาวอย่างน้อย 8 ตัวอักษร (หรือเว้นว่างไว้)' };
  }
  return { valid: true };
}

export function computeEmployeeWorkload(
  employees: Employee[],
  tickets: RepairTicket[]
): Record<string, { active: number; done: number; total: number }> {
  const result: Record<string, { active: number; done: number; total: number }> = {};

  for (const emp of employees) {
    result[emp.id] = { active: 0, done: 0, total: 0 };
  }

  for (const ticket of tickets) {
    const techNames = String(ticket.technician || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (techNames.length === 0) continue;

    const status = normalizeStatusLabel(ticket.status);

    for (const emp of employees) {
      const empNameLower = emp.name.trim().toLowerCase();
      const firstToken = empNameLower.split(/\s+/)[0];
      const matches = techNames.some(
        (t) => t === empNameLower || (firstToken && t.includes(firstToken))
      );
      if (matches) {
        result[emp.id].total++;
        if (status === 'ดำเนินการเสร็จสิ้น') {
          result[emp.id].done++;
        } else {
          result[emp.id].active++;
        }
      }
    }
  }

  return result;
}

export function sanitizePublicTicket(ticket: RepairTicket): PublicRepairTrackingItem {
  return {
    id: ticket.id,
    timestamp: ticket.timestamp,
    department: cleanSiteLabel(ticket.department),
    issueGroup: ticket.issueGroup,
    description: ticket.description,
    priority: (ticket.priority || 'ปกติ') as RepairPriority,
    status: normalizeStatusLabel(ticket.status),
    technician: ticket.technician || 'รอจัดสรรช่าง',
    completedAt: ticket.completedAt || '',
    assetName: ticket.assetName || undefined,
    scheduledDate: ticket.scheduledDate || undefined,
    scheduledTime: ticket.scheduledTime || undefined,
    customerRating: typeof ticket.customerRating === 'number' ? ticket.customerRating : undefined,
    customerFeedback: ticket.customerFeedback || undefined,
    ratedAt: ticket.ratedAt || undefined,
  };
}

export function computeIssueGroupChartSummary(tickets: RepairTicket[]): IssueGroupChartStat[] {
  const map: Record<string, IssueGroupChartStat> = {};
  for (const ticket of tickets) {
    const grp = (ticket.issueGroup || 'อื่นๆ').trim();
    if (!map[grp]) {
      map[grp] = { issueGroup: grp, pending: 0, doing: 0, done: 0, total: 0 };
    }
    const status = normalizeStatusLabel(ticket.status);
    if (status === 'ดำเนินการเสร็จสิ้น') {
      map[grp].done++;
    } else if (status === 'กำลังดำเนินการ') {
      map[grp].doing++;
    } else {
      map[grp].pending++;
    }
    map[grp].total++;
  }
  return Object.values(map).sort((a, b) => b.total - a.total);
}

export function computeQuotationTotals(params: {
  items: Array<Pick<QuotationItem, 'qty' | 'unitPrice'>>;
  discountAmount?: number;
  vatEnabled?: boolean;
  withholdingTaxRate?: 0 | 3 | 5;
}): {
  itemsSubtotal: number;
  discountAmount: number;
  afterDiscount: number;
  vatAmount: number;
  withholdingAmount: number;
  grandTotal: number;
  netPayable: number;
} {
  const itemsSubtotal = Math.round(
    params.items.reduce((sum, item) => {
      const qty = Math.max(0, Number(item.qty) || 0);
      const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
      return sum + qty * unitPrice;
    }, 0) * 100
  ) / 100;
  const rawDiscount = Math.max(0, Number(params.discountAmount) || 0);
  const discountAmount = Math.min(itemsSubtotal, Math.round(rawDiscount * 100) / 100);
  const afterDiscount = Math.max(0, Math.round((itemsSubtotal - discountAmount) * 100) / 100);
  const vatEnabled = params.vatEnabled !== false;
  const vatAmount = vatEnabled ? Math.round(afterDiscount * 0.07 * 100) / 100 : 0;
  const grandTotal = Math.round((afterDiscount + vatAmount) * 100) / 100;
  const whtRate = params.withholdingTaxRate === 3 || params.withholdingTaxRate === 5 ? params.withholdingTaxRate : 0;
  const withholdingAmount = whtRate > 0 ? Math.round(afterDiscount * (whtRate / 100) * 100) / 100 : 0;
  const netPayable = Math.max(0, Math.round((grandTotal - withholdingAmount) * 100) / 100);

  return {
    itemsSubtotal,
    discountAmount,
    afterDiscount,
    vatAmount,
    withholdingAmount,
    grandTotal,
    netPayable,
  };
}

export function formatThaiBahtText(amount: number): string {
  const safe = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  const digits = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
  const units = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน', 'ล้าน'];

  const readInt = (numStr: string): string => {
    if (!numStr || /^0+$/.test(numStr)) return 'ศูนย์';
    const len = numStr.length;
    if (len > 6) {
      const head = numStr.slice(0, len - 6);
      const tail = numStr.slice(len - 6);
      const tailRead = /^0+$/.test(tail) ? '' : readInt(tail);
      return `${readInt(head)}ล้าน${tailRead}`;
    }
    let out = '';
    for (let i = 0; i < len; i++) {
      const d = Number(numStr[i]);
      const pos = len - i - 1;
      if (d === 0) continue;
      if (pos === 0 && d === 1 && len > 1) {
        out += 'เอ็ด';
      } else if (pos === 1 && d === 2) {
        out += 'ยี่สิบ';
      } else if (pos === 1 && d === 1) {
        out += 'สิบ';
      } else {
        out += `${digits[d]}${units[pos]}`;
      }
    }
    return out;
  };

  const [intPart, decPart] = safe.toFixed(2).split('.');
  const bahtText = `${readInt(intPart)}บาท`;
  if (decPart === '00') {
    return `${bahtText}ถ้วน`;
  }
  return `${bahtText}${readInt(decPart)}สตางค์`;
}

export function validateQuotationInput(input: {
  customerName?: string;
  projectTitle?: string;
  items?: Array<{ description?: string; qty?: number; unitPrice?: number }>;
}): { valid: boolean; error?: string } {
  if (!input.customerName || !input.customerName.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่อลูกค้า / หน่วยงาน' };
  }
  if (!input.projectTitle || !input.projectTitle.trim()) {
    return { valid: false, error: 'กรุณาระบุหัวข้องาน / โครงการเสนอราคา' };
  }
  if (!input.items || input.items.length === 0) {
    return { valid: false, error: 'กรุณาเพิ่มรายการสินค้าหรือค่าบริการอย่างน้อย 1 รายการ' };
  }
  for (const item of input.items) {
    if (!item.description || !item.description.trim()) {
      return { valid: false, error: 'กรุณาระบุรายละเอียดทุกรายการในใบเสนอราคา' };
    }
    if (!Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0) {
      return { valid: false, error: 'จำนวนรายการต้องมากกว่า 0' };
    }
    if (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0) {
      return { valid: false, error: 'ราคาต่อหน่วยต้องไม่ติดลบ' };
    }
  }
  return { valid: true };
}

export function generateNextQuotationNumber(existing: Array<Pick<Quotation, 'id'>>, year = new Date().getFullYear()): string {
  const prefix = `QT-${year}-`;
  let maxSeq = 0;
  for (const q of existing) {
    const match = String(q.id || '').match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function buildCustomerRepairQrUrl(origin: string, department?: string): string {
  const base = String(origin || '').replace(/\/+$/, '');
  const params = new URLSearchParams({ mode: 'customer' });
  const dept = String(department || '').trim();
  if (dept) {
    params.set('dept', dept);
  }
  return `${base}/?${params.toString()}`;
}

export const OVERDUE_PENDING_HOURS = 48;

export interface OverduePendingTicketInfo {
  ticket: RepairTicket;
  pendingHours: number;
  pendingSinceMs: number;
}

export function parseRepairTimestampMs(
  timestamp?: string | null,
  fallbackIso?: string | null
): number | null {
  const raw = String(timestamp || '').trim();
  if (raw) {
    // Match Thai / DD/MM/YYYY format: "20/11/2026, 17:00:17", "18/11/2026, 9:21:08", "20/11/2569 09:30"
    const dmyMatch = raw.match(
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
    );
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10);
      let year = parseInt(dmyMatch[3], 10);
      if (year >= 2400) {
        year -= 543; // Convert Buddhist Era (พ.ศ.) to Gregorian year
      }
      const hour = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0;
      const minute = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0;
      const second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        const ms = new Date(year, month - 1, day, hour, minute, second).getTime();
        if (!Number.isNaN(ms)) {
          return ms;
        }
      }
    }

    const parsedDirect = Date.parse(raw);
    if (!Number.isNaN(parsedDirect)) {
      return parsedDirect;
    }
  }

  const fb = String(fallbackIso || '').trim();
  if (fb) {
    const parsedFallback = Date.parse(fb);
    if (!Number.isNaN(parsedFallback)) {
      return parsedFallback;
    }
  }

  return null;
}

export function getTicketPendingSinceMs(ticket: RepairTicket): number | null {
  if (normalizeStatusLabel(ticket.status) !== 'รอดำเนินการ') {
    return null;
  }

  // If history exists, find the start of the current contiguous 'รอดำเนินการ' streak
  if (Array.isArray(ticket.history) && ticket.history.length > 0) {
    let streakStartTimestamp: string | null = null;
    for (let i = ticket.history.length - 1; i >= 0; i--) {
      const entry = ticket.history[i];
      if (normalizeStatusLabel(entry.status) === 'รอดำเนินการ') {
        streakStartTimestamp = entry.timestamp;
      } else {
        break;
      }
    }
    if (streakStartTimestamp) {
      const parsedStreak = parseRepairTimestampMs(streakStartTimestamp);
      if (parsedStreak !== null) {
        return parsedStreak;
      }
    }
  }

  return parseRepairTimestampMs(ticket.timestamp, ticket.updatedAt);
}

export function getPendingHours(ticket: RepairTicket, nowMs = Date.now()): number | null {
  const sinceMs = getTicketPendingSinceMs(ticket);
  if (sinceMs === null) return null;
  const elapsedMs = nowMs - sinceMs;
  if (elapsedMs < 0) return 0;
  return elapsedMs / (1000 * 60 * 60);
}

export function isTicketOverduePending(
  ticket: RepairTicket,
  nowMs = Date.now(),
  thresholdHours = OVERDUE_PENDING_HOURS
): boolean {
  const hours = getPendingHours(ticket, nowMs);
  return hours !== null && hours > thresholdHours;
}

export function getOverduePendingTickets(
  tickets: RepairTicket[],
  nowMs = Date.now(),
  thresholdHours = OVERDUE_PENDING_HOURS
): OverduePendingTicketInfo[] {
  const overdue: OverduePendingTicketInfo[] = [];
  for (const ticket of tickets) {
    const sinceMs = getTicketPendingSinceMs(ticket);
    if (sinceMs === null) continue;
    const pendingHours = (nowMs - sinceMs) / (1000 * 60 * 60);
    if (pendingHours > thresholdHours) {
      overdue.push({
        ticket,
        pendingHours,
        pendingSinceMs: sinceMs,
      });
    }
  }
  return overdue.sort((a, b) => b.pendingHours - a.pendingHours);
}

export function formatOverdueDurationThai(hours: number): string {
  const totalHours = Math.max(0, Math.floor(hours));
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (days <= 0) {
    return `${totalHours} ชม.`;
  }
  if (remHours === 0) {
    return `${days} วัน`;
  }
  return `${days} วัน ${remHours} ชม.`;
}

export function parseStandardDateTimeMs(ts?: string | null): number | null {
  const raw = String(ts || '').trim();
  if (!raw) return null;
  const isoLike = raw.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
  );
  if (isoLike) {
    const [, y, mo, d, h, min, s] = isoLike;
    // Interpret standard YYYY-MM-DD HH:mm:ss timestamps consistently in Asia/Bangkok (+07:00)
    const parsed = Date.parse(`${y}-${mo}-${d}T${h}:${min}:${s || '00'}+07:00`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return parseRepairTimestampMs(raw);
}

export function formatWorkDurationThai(minutes: number): string {
  const safe = Math.max(0, Math.round(Number(minutes) || 0));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs <= 0) {
    return `${mins} นาที`;
  }
  if (mins === 0) {
    return `${hrs} ชม.`;
  }
  return `${hrs} ชม. ${mins} นาที`;
}

export function computeWorkMinutesBetween(
  loginAt?: string | null,
  logoutAt?: string | null
): number | null {
  const startMs = parseStandardDateTimeMs(loginAt);
  const endMs = parseStandardDateTimeMs(logoutAt);
  if (startMs === null || endMs === null) return null;
  if (endMs < startMs) return null;
  return Math.max(0, Math.round((endMs - startMs) / 60_000));
}

export function deduplicateEmployees<T extends { id: string; name: string }>(list: T[]): T[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const result: T[] = [];
  for (const item of list) {
    const idKey = String(item.id || '').trim().toLowerCase();
    const nameKey = String(item.name || '').trim().toLowerCase();
    if (!idKey || !nameKey) continue;
    if (seenIds.has(idKey) || seenNames.has(nameKey)) continue;
    seenIds.add(idKey);
    seenNames.add(nameKey);
    result.push(item);
  }
  return result;
}

export const DEFAULT_ATTENDANCE_POLICY = {
  shiftStart: '08:30',
  graceMinutes: 5,
} as const;

export function normalizeAttendancePolicy(input?: {
  shiftStart?: string;
  graceMinutes?: number;
}): { shiftStart: string; graceMinutes: number } {
  const rawStart = String(input?.shiftStart || '').trim();
  const shiftStart = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawStart)
    ? rawStart
    : DEFAULT_ATTENDANCE_POLICY.shiftStart;
  const rawGrace = Number(input?.graceMinutes);
  const graceMinutes = Number.isFinite(rawGrace)
    ? Math.max(0, Math.min(120, Math.round(rawGrace)))
    : DEFAULT_ATTENDANCE_POLICY.graceMinutes;
  return { shiftStart, graceMinutes };
}

export function evaluateAttendancePunctuality(
  loginAt?: string | null,
  workDate?: string | null,
  policyInput?: { shiftStart?: string; graceMinutes?: number }
): {
  punctuality: 'ON_TIME' | 'LATE';
  lateMinutes: number;
  shiftStart: string;
  graceMinutes: number;
} {
  const policy = normalizeAttendancePolicy(policyInput);
  const loginMs = parseStandardDateTimeMs(loginAt);
  const datePart =
    String(workDate || '').trim() ||
    String(loginAt || '')
      .trim()
      .slice(0, 10);

  if (loginMs === null || !/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    return {
      punctuality: 'ON_TIME',
      lateMinutes: 0,
      shiftStart: policy.shiftStart,
      graceMinutes: policy.graceMinutes,
    };
  }

  const shiftStartMs = parseStandardDateTimeMs(`${datePart} ${policy.shiftStart}:00`);
  if (shiftStartMs === null) {
    return {
      punctuality: 'ON_TIME',
      lateMinutes: 0,
      shiftStart: policy.shiftStart,
      graceMinutes: policy.graceMinutes,
    };
  }

  const diffMs = loginMs - shiftStartMs;
  const graceMs = policy.graceMinutes * 60_000;
  if (diffMs <= graceMs) {
    return {
      punctuality: 'ON_TIME',
      lateMinutes: 0,
      shiftStart: policy.shiftStart,
      graceMinutes: policy.graceMinutes,
    };
  }

  const lateMinutes = Math.max(1, Math.floor(diffMs / 60_000));
  return {
    punctuality: 'LATE',
    lateMinutes,
    shiftStart: policy.shiftStart,
    graceMinutes: policy.graceMinutes,
  };
}

export function formatDecimalHoursThai(minutes: number): string {
  const safe = Math.max(0, Number(minutes) || 0);
  const hours = safe / 60;
  const rounded = Math.round(hours * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} ชม.`;
}

export function computeMonthlyAttendanceSummary<
  T extends {
    employeeId: string;
    employeeName: string;
    role: 'Admin' | 'Dept Head' | 'Staff';
    workDate: string;
    loginAt: string;
    status: 'WORKING' | 'COMPLETED' | 'AUTO_CLOSED' | 'MANUAL_ADJUSTED';
    workMinutes: number;
    regularMinutes?: number;
    otMinutes?: number;
    lateMinutes?: number;
    punctuality?: 'ON_TIME' | 'LATE';
  },
>(
  logs: T[],
  monthKey: string, // YYYY-MM
  policyInput?: { shiftStart?: string; graceMinutes?: number }
): Array<{
  employeeKey: string;
  employeeId: string;
  employeeName: string;
  role: 'Admin' | 'Dept Head' | 'Staff';
  workDays: number;
  totalShifts: number;
  completedMinutes: number;
  totalRegularMinutes: number;
  totalOtMinutes: number;
  completedShiftsCount: number;
  workingCount: number;
  autoClosedCount: number;
  lateCount: number;
  totalLateMinutes: number;
  onTimeCount: number;
}> {
  const normalizedMonth = String(monthKey || '').trim().slice(0, 7);
  const policy = normalizeAttendancePolicy(policyInput);

  const buckets = new Map<
    string,
    {
      employeeKey: string;
      employeeId: string;
      employeeName: string;
      role: 'Admin' | 'Dept Head' | 'Staff';
      dates: Set<string>;
      totalShifts: number;
      completedMinutes: number;
      totalRegularMinutes: number;
      totalOtMinutes: number;
      completedShiftsCount: number;
      workingCount: number;
      autoClosedCount: number;
      lateCount: number;
      totalLateMinutes: number;
      onTimeCount: number;
    }
  >();

  for (const log of logs) {
    const logMonth = String(log.workDate || log.loginAt || '').trim().slice(0, 7);
    if (normalizedMonth && logMonth !== normalizedMonth) continue;

    const empKey = (log.employeeId || log.employeeName || '').trim().toLowerCase();
    if (!empKey) continue;

    let bucket = buckets.get(empKey);
    if (!bucket) {
      bucket = {
        employeeKey: empKey,
        employeeId: log.employeeId,
        employeeName: log.employeeName,
        role: log.role,
        dates: new Set<string>(),
        totalShifts: 0,
        completedMinutes: 0,
        totalRegularMinutes: 0,
        totalOtMinutes: 0,
        completedShiftsCount: 0,
        workingCount: 0,
        autoClosedCount: 0,
        lateCount: 0,
        totalLateMinutes: 0,
        onTimeCount: 0,
      };
      buckets.set(empKey, bucket);
    }

    if (log.workDate) bucket.dates.add(log.workDate);
    bucket.totalShifts += 1;

    if (log.status === 'COMPLETED' || log.status === 'MANUAL_ADJUSTED') {
      const workMins = Math.max(0, Number(log.workMinutes) || 0);
      const otMins = typeof log.otMinutes === 'number' && Number.isFinite(log.otMinutes)
        ? Math.max(0, Math.round(log.otMinutes))
        : 0;
      const regMins = typeof log.regularMinutes === 'number' && Number.isFinite(log.regularMinutes)
        ? Math.max(0, Math.round(log.regularMinutes))
        : Math.max(0, workMins - otMins);
      bucket.completedMinutes += workMins;
      bucket.totalRegularMinutes += regMins;
      bucket.totalOtMinutes += otMins;
      bucket.completedShiftsCount += 1;
    } else if (log.status === 'WORKING') {
      bucket.workingCount += 1;
    } else if (log.status === 'AUTO_CLOSED') {
      bucket.autoClosedCount += 1;
    }

    if (log.punctuality === 'LATE' || log.punctuality === 'ON_TIME') {
      if (log.punctuality === 'LATE') {
        bucket.lateCount += 1;
        bucket.totalLateMinutes += Math.max(0, Number(log.lateMinutes) || 0);
      } else {
        bucket.onTimeCount += 1;
      }
    } else {
      const punc = evaluateAttendancePunctuality(log.loginAt, log.workDate, policy);
      if (punc.punctuality === 'LATE') {
        bucket.lateCount += 1;
        bucket.totalLateMinutes += punc.lateMinutes;
      } else {
        bucket.onTimeCount += 1;
      }
    }
  }

  return Array.from(buckets.values())
    .map(({ dates, ...rest }) => ({
      ...rest,
      workDays: dates.size,
    }))
    .sort((a, b) => a.employeeName.localeCompare(b.employeeName, 'th'));
}


