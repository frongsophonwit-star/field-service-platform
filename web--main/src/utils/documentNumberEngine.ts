export type OrderChannel =
  | 'WEB_STORE'
  | 'WEB_AUTO'
  | 'SHOPEE'
  | 'LAZADA'
  | 'LINE_WALKIN';

export type RepairSourceChannel =
  | 'WEB_REPAIR'
  | 'WEB_AUTO'
  | 'SHOPEE'
  | 'LAZADA'
  | 'LINE_WALKIN';

export const ORDER_CHANNEL_LABELS: Record<OrderChannel, string> = {
  WEB_STORE: 'เว็บขายของ',
  WEB_AUTO: 'เว็บขายรถ',
  SHOPEE: 'Shopee',
  LAZADA: 'Lazada',
  LINE_WALKIN: 'LINE / หน้าร้าน',
};

export const ORDER_CHANNEL_PREFIXES: Record<OrderChannel, string> = {
  WEB_STORE: 'ORD',
  WEB_AUTO: 'CAR',
  SHOPEE: 'SHP',
  LAZADA: 'LZD',
  LINE_WALKIN: 'POS',
};

export const ORDER_CHANNEL_REF_PLACEHOLDERS: Record<OrderChannel, string> = {
  WEB_STORE: 'เลขอ้างอิงเว็บ (ไม่บังคับ)',
  WEB_AUTO: 'ทะเบียนรถ / รหัสรถ เช่น 4กฉ 9012',
  SHOPEE: 'เลขคำสั่งซื้อ Shopee เช่น 261208ABCD123',
  LAZADA: 'เลขคำสั่งซื้อ Lazada เช่น 928471029384',
  LINE_WALKIN: 'ชื่อ LINE / เลขบิลหน้าร้าน',
};

export const REPAIR_CHANNEL_LABELS: Record<RepairSourceChannel, string> = {
  WEB_REPAIR: 'หน้าเว็บแจ้งซ่อม',
  WEB_AUTO: 'เว็บขายรถ / ศูนย์ซ่อมรถ',
  SHOPEE: 'Shopee (เคลม/ซ่อม)',
  LAZADA: 'Lazada (เคลม/ซ่อม)',
  LINE_WALKIN: 'LINE / หน้าร้าน',
};

export const ALL_ORDER_CHANNELS: OrderChannel[] = [
  'WEB_STORE',
  'WEB_AUTO',
  'SHOPEE',
  'LAZADA',
  'LINE_WALKIN',
];

export const ALL_REPAIR_CHANNELS: RepairSourceChannel[] = [
  'WEB_REPAIR',
  'WEB_AUTO',
  'SHOPEE',
  'LAZADA',
  'LINE_WALKIN',
];

export function normalizeOrderChannel(raw?: string): OrderChannel {
  const value = String(raw || '').trim().toUpperCase();
  if (value === 'WEB_AUTO' || value === 'CAR' || value === 'MOTO') return 'WEB_AUTO';
  if (value === 'SHOPEE' || value === 'SHOPPY' || value === 'SHP') return 'SHOPEE';
  if (value === 'LAZADA' || value === 'LZD') return 'LAZADA';
  if (value === 'LINE_WALKIN' || value === 'LINE' || value === 'POS') return 'LINE_WALKIN';
  return 'WEB_STORE';
}

export function normalizeRepairSourceChannel(raw?: string): RepairSourceChannel {
  const value = String(raw || '').trim().toUpperCase();
  if (value === 'WEB_AUTO' || value === 'CAR' || value === 'MOTO') return 'WEB_AUTO';
  if (value === 'SHOPEE' || value === 'SHOPPY' || value === 'SHP') return 'SHOPEE';
  if (value === 'LAZADA' || value === 'LZD') return 'LAZADA';
  if (value === 'LINE_WALKIN' || value === 'LINE' || value === 'POS') return 'LINE_WALKIN';
  return 'WEB_REPAIR';
}

function getTwoDigitYear(date: Date = new Date()): string {
  return String(date.getFullYear()).slice(-2);
}

function getYearMonthYYMM(date: Date = new Date()): string {
  const yy = String(date.getFullYear()).slice(-2);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  return `${yy}${mm}`;
}

/**
 * Finds the highest numeric suffix matching `^${escapedPrefix}(\d+)$`
 * so auto-running numbers never duplicate even after earlier records are deleted.
 */
function findMaxSequence(existingCodes: string[], exactPrefix: string): number {
  let maxSeq = 0;
  const upperPrefix = exactPrefix.toUpperCase();
  for (const raw of existingCodes) {
    const code = String(raw || '').trim().toUpperCase();
    if (!code.startsWith(upperPrefix)) continue;
    const suffix = code.slice(upperPrefix.length);
    if (!/^\d+$/.test(suffix)) continue;
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }
  return maxSeq;
}

/**
 * Auto-runs sequential Order Number by channel:
 * - WEB_STORE -> ORD-26001, ORD-26002...
 * - WEB_AUTO  -> CAR-26001, CAR-26002...
 * - SHOPEE    -> SHP-26001, SHP-26002...
 * - LAZADA    -> LZD-26001, LZD-26002...
 * - LINE_WALKIN -> POS-26001, POS-26002...
 */
export function generateNextOrderNo(
  existingOrderNos: string[],
  channel: OrderChannel = 'WEB_STORE',
  date: Date = new Date()
): string {
  const prefix = ORDER_CHANNEL_PREFIXES[normalizeOrderChannel(channel)];
  const yy = getTwoDigitYear(date);
  const yearPrefix = `${prefix}-${yy}`;
  const maxSeq = findMaxSequence(existingOrderNos, yearPrefix);
  const nextSeq = maxSeq + 1;
  return `${yearPrefix}${String(nextSeq).padStart(3, '0')}`;
}

/**
 * Auto-runs sequential Repair Request Number:
 * REP-2601, REP-2602, REP-2603 ... (grows smoothly to REP-26100+)
 */
export function generateNextRepairNo(
  existingJobNos: string[],
  date: Date = new Date()
): string {
  const yy = getTwoDigitYear(date);
  const yearPrefix = `REP-${yy}`;
  const maxSeq = findMaxSequence(existingJobNos, yearPrefix);
  const nextSeq = maxSeq + 1;
  return `${yearPrefix}${String(nextSeq).padStart(2, '0')}`;
}

/**
 * Auto-runs sequential Vehicle Booking Number:
 * BK-2612-001, BK-2612-002 ...
 */
export function generateNextBookingNo(
  existingBookingNos: string[],
  date: Date = new Date()
): string {
  const yymm = getYearMonthYYMM(date);
  const monthPrefix = `BK-${yymm}-`;
  const maxSeq = findMaxSequence(existingBookingNos, monthPrefix);
  const nextSeq = maxSeq + 1;
  return `${monthPrefix}${String(nextSeq).padStart(3, '0')}`;
}

/**
 * Auto-runs sequential Staff Facility Work Order Number:
 * WO-2569-106 -> WO-2569-107, WO-2569-108 ...
 */
export function generateNextWorkOrderNo(
  existingWorkOrderNos: string[],
  prefix = 'WO-2569'
): string {
  const fullPrefix = `${prefix}-`;
  const maxSeq = findMaxSequence(existingWorkOrderNos, fullPrefix);
  const nextSeq = maxSeq + 1;
  return `${fullPrefix}${String(nextSeq).padStart(3, '0')}`;
}
