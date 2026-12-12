import type {
  PMSchedule,
  RepairTicket,
  StockProduct,
  UtilityAnomalyFlag,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import { computeStockStatus, getOverduePendingTickets, getTodayBangkokDateKey } from './repairLogic';

export interface MeterReadingComputation {
  usage: number;
  estimatedCost: number;
  anomalyFlag: UtilityAnomalyFlag;
  anomalyReason?: string;
}

/**
 * Compute usage, cost, and anomaly detection (leak / power spike / meter rollover)
 * for a water or electricity meter reading.
 */
export function computeMeterReadingMetrics(params: {
  previousReading: number;
  currentReading: number;
  unitRate: number;
  warningThreshold?: number;
  recentUsages?: number[];
  allowRollover?: boolean;
}): MeterReadingComputation {
  const prev = Math.max(0, Number(params.previousReading) || 0);
  const curr = Math.max(0, Number(params.currentReading) || 0);
  const rate = Math.max(0, Number(params.unitRate) || 0);
  const threshold = Number(params.warningThreshold) || 0;

  let usage = Number((curr - prev).toFixed(2));
  let anomalyFlag: UtilityAnomalyFlag = 'NORMAL';
  let anomalyReason: string | undefined;

  if (curr < prev) {
    if (params.allowRollover) {
      // Meter reset / replaced: treat current reading as new usage from 0
      usage = Number(curr.toFixed(2));
      anomalyFlag = 'ROLLOVER';
      anomalyReason = 'รีเซ็ต/เปลี่ยนมิเตอร์ใหม่ (เริ่มนับจาก 0)';
    } else {
      usage = 0;
    }
  }

  const estimatedCost = Number((Math.max(0, usage) * rate).toFixed(2));

  if (anomalyFlag === 'NORMAL' && usage > 0) {
    if (threshold > 0 && usage >= threshold) {
      anomalyFlag = 'HIGH_SPIKE';
      anomalyReason = `ใช้เกินเกณฑ์เตือน (${(Number(threshold) || 0).toLocaleString('th-TH')} หน่วย/รอบ)`;
    } else if (Array.isArray(params.recentUsages) && params.recentUsages.length >= 2) {
      const validRecent = params.recentUsages.filter((n) => Number.isFinite(n) && n > 0);
      if (validRecent.length >= 2) {
        const avg = validRecent.reduce((sum, n) => sum + n, 0) / validRecent.length;
        if (avg >= 10 && usage >= avg * 1.65) {
          anomalyFlag = 'HIGH_SPIKE';
          anomalyReason = `สูงกว่าค่าเฉลี่ยล่าสุด (${Math.round(Number(avg) || 0).toLocaleString('th-TH')} หน่วย) เกิน 65%`;
        }
      }
    }
  }

  return { usage: Math.max(0, usage), estimatedCost, anomalyFlag, anomalyReason };
}

/** Parse PM checklist text (newline, semicolon, or bullet separated) into interactive items */
export function parsePmChecklistItems(checklistNote?: string): string[] {
  if (!checklistNote || !checklistNote.trim()) return [];
  const rawLines = checklistNote
    .split(/\r?\n|;|•|,/g)
    .map((s) => s.replace(/^[-*\d.)\s]+/, '').trim())
    .filter((s) => s.length >= 2);
  return Array.from(new Set(rawLines));
}

export const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
] as const;

export type PmMonthCellState = 'none' | 'scheduled' | 'due_soon' | 'overdue' | 'completed';

export interface PmAnnualRow {
  pm: PMSchedule;
  months: PmMonthCellState[]; // length 12 (0 = Jan .. 11 = Dec)
}

/**
 * Project every PM schedule onto a 12-month digital calendar matrix for a target Gregorian year.
 */
export function buildPmAnnualMatrix(
  pmSchedules: PMSchedule[],
  year: number,
  todayKey: string = getTodayBangkokDateKey()
): PmAnnualRow[] {
  const yearStartMs = Date.parse(`${year}-01-01T00:00:00+07:00`);
  const yearEndMs = Date.parse(`${year}-12-31T23:59:59+07:00`);
  const todayMs = Date.parse(`${todayKey}T00:00:00+07:00`);
  const weekMs = 7 * 86_400_000;

  return pmSchedules.map((pm) => {
    const months: PmMonthCellState[] = Array.from({ length: 12 }, () => 'none');
    const freqDays = Math.max(1, Number(pm.frequencyDays) || 30);
    const freqMs = freqDays * 86_400_000;

    // Mark completed month if lastCompletedAt falls in this year
    if (pm.lastCompletedAt && /^\d{4}-\d{2}-\d{2}$/.test(pm.lastCompletedAt)) {
      const [cy, cm] = pm.lastCompletedAt.split('-').map(Number);
      if (cy === year && cm >= 1 && cm <= 12) {
        months[cm - 1] = 'completed';
      }
    }

    if (pm.status === 'ACTIVE' && /^\d{4}-\d{2}-\d{2}$/.test(pm.nextDueDate)) {
      const anchorMs = Date.parse(`${pm.nextDueDate}T00:00:00+07:00`);
      if (!Number.isNaN(anchorMs)) {
        // Project forward and backward within target year (bounded iterations)
        const markOccurrence = (occMs: number) => {
          if (occMs < yearStartMs || occMs > yearEndMs) return;
          const d = new Date(occMs + 7 * 3600 * 1000); // shift to UTC+7
          const mIdx = d.getUTCMonth();
          if (mIdx < 0 || mIdx > 11) return;
          const current = months[mIdx];
          if (occMs < todayMs) {
            if (current !== 'completed') months[mIdx] = 'overdue';
          } else if (occMs <= todayMs + weekMs) {
            if (current === 'none' || current === 'scheduled') months[mIdx] = 'due_soon';
          } else if (current === 'none') {
            months[mIdx] = 'scheduled';
          }
        };

        markOccurrence(anchorMs);
        // Forward projection
        let cursor = anchorMs + freqMs;
        let guard = 0;
        while (cursor <= yearEndMs && guard < 400) {
          markOccurrence(cursor);
          cursor += freqMs;
          guard += 1;
        }
        // Backward projection (to show earlier scheduled slots in the year)
        cursor = anchorMs - freqMs;
        guard = 0;
        while (cursor >= yearStartMs && guard < 400) {
          if (cursor >= todayMs) {
            markOccurrence(cursor);
          }
          cursor -= freqMs;
          guard += 1;
        }
      }
    }

    return { pm, months };
  });
}

export interface ExecutiveSummaryMetrics {
  monthKey: string; // YYYY-MM
  prevMonthKey: string;
  monthLabelThai: string;
  // Repairs
  repairsTotal: number;
  repairsDone: number;
  repairsDoing: number;
  repairsWait: number;
  repairsCompletionPct: number;
  overdue48hCount: number;
  // Digital PM
  pmActiveCount: number;
  pmOverdueCount: number;
  pmDueSoonCount: number;
  pmCompletedInMonth: number;
  pmCompliancePct: number;
  // Utilities (Electric & Water)
  electricUsage: number;
  electricCost: number;
  electricPrevUsage: number;
  electricDeltaPct: number | null;
  waterUsage: number;
  waterCost: number;
  waterPrevUsage: number;
  waterDeltaPct: number | null;
  totalUtilityCost: number;
  anomalyReadings: UtilityMeterReading[];
  meterBreakdown: Array<{
    meterId: string;
    meterCode: string;
    meterName: string;
    meterType: 'ELECTRIC' | 'WATER';
    location: string;
    unit: string;
    usage: number;
    cost: number;
    readingsCount: number;
    hasAnomaly: boolean;
  }>;
  // Stock alerts
  stockOutCount: number;
  stockLowCount: number;
}

export function getPreviousMonthKey(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  let y = Number(match[1]);
  let m = Number(match[2]) - 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function formatThaiMonthLabel(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const y = Number(match[1]) + 543;
  const m = Number(match[2]);
  const monthName = THAI_MONTH_SHORT[m - 1] || match[2];
  return `${monthName} ${y}`;
}

function getTicketMonthKey(ticket: RepairTicket): string {
  // Prefer updatedAt / scheduledDate ISO YYYY-MM, else parse DD/MM/YYYY timestamp
  if (ticket.timestamp) {
    const dmy = ticket.timestamp.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (dmy) {
      let y = Number(dmy[3]);
      if (y > 2400) y -= 543;
      return `${y}-${String(Number(dmy[2])).padStart(2, '0')}`;
    }
    const iso = ticket.timestamp.match(/^(\d{4})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}`;
  }
  if (ticket.updatedAt && /^\d{4}-\d{2}/.test(ticket.updatedAt)) {
    return ticket.updatedAt.slice(0, 7);
  }
  return '';
}

/**
 * Compute comprehensive monthly Executive Summary combining Repairs, Digital PM,
 * Utility Water/Electricity Meters, and Stock Alerts.
 */
export function computeExecutiveSummary(params: {
  monthKey: string; // YYYY-MM or 'ALL'
  repairs: RepairTicket[];
  pmSchedules: PMSchedule[];
  meters: UtilityMeter[];
  readings: UtilityMeterReading[];
  products: StockProduct[];
  todayKey?: string;
}): ExecutiveSummaryMetrics {
  const todayKey = params.todayKey || getTodayBangkokDateKey();
  const isAll = params.monthKey === 'ALL';
  const prevMonthKey = isAll ? '' : getPreviousMonthKey(params.monthKey);
  const monthLabelThai = isAll ? 'ภาพรวมทั้งหมด' : formatThaiMonthLabel(params.monthKey);

  // 1) Repairs in selected period
  const periodRepairs = isAll
    ? params.repairs
    : params.repairs.filter((r) => getTicketMonthKey(r) === params.monthKey);
  const repairsDone = periodRepairs.filter((r) => r.status === 'ดำเนินการเสร็จสิ้น').length;
  const repairsDoing = periodRepairs.filter((r) => r.status === 'กำลังดำเนินการ').length;
  const repairsWait = periodRepairs.filter((r) => r.status === 'รอดำเนินการ').length;
  const repairsTotal = periodRepairs.length;
  const repairsCompletionPct =
    repairsTotal > 0 ? Math.round((repairsDone / repairsTotal) * 100) : 100;
  const overdue48hCount = getOverduePendingTickets(params.repairs, Date.now(), 48).length;

  // 2) PM Compliance
  const activePms = params.pmSchedules.filter((p) => p.status === 'ACTIVE');
  const todayMs = Date.parse(`${todayKey}T00:00:00+07:00`);
  let pmOverdueCount = 0;
  let pmDueSoonCount = 0;
  let pmCompletedInMonth = 0;

  for (const pm of activePms) {
    const dueMs = Date.parse(`${pm.nextDueDate}T00:00:00+07:00`);
    if (!Number.isNaN(dueMs) && !Number.isNaN(todayMs)) {
      const diff = Math.round((dueMs - todayMs) / 86_400_000);
      if (diff < 0) pmOverdueCount += 1;
      else if (diff <= 7) pmDueSoonCount += 1;
    }
    if (
      pm.lastCompletedAt &&
      (isAll || pm.lastCompletedAt.startsWith(params.monthKey))
    ) {
      pmCompletedInMonth += 1;
    }
  }
  const pmOnTrackCount = Math.max(0, activePms.length - pmOverdueCount);
  const pmCompliancePct =
    activePms.length > 0 ? Math.round((pmOnTrackCount / activePms.length) * 100) : 100;

  // 3) Utilities (Electric & Water)
  const periodReadings = isAll
    ? params.readings
    : params.readings.filter((r) => r.readingDate.startsWith(params.monthKey));
  const prevReadings = !isAll
    ? params.readings.filter((r) => r.readingDate.startsWith(prevMonthKey))
    : [];

  let electricUsage = 0;
  let electricCost = 0;
  let waterUsage = 0;
  let waterCost = 0;
  let electricPrevUsage = 0;
  let waterPrevUsage = 0;

  const breakdownMap = new Map<
    string,
    {
      meterId: string;
      meterCode: string;
      meterName: string;
      meterType: 'ELECTRIC' | 'WATER';
      location: string;
      unit: string;
      usage: number;
      cost: number;
      readingsCount: number;
      hasAnomaly: boolean;
    }
  >();

  for (const r of periodReadings) {
    const usage = Math.max(0, Number(r.usage) || 0);
    const cost = Math.max(0, Number(r.estimatedCost) || 0);
    if (r.meterType === 'ELECTRIC') {
      electricUsage += usage;
      electricCost += cost;
    } else {
      waterUsage += usage;
      waterCost += cost;
    }

    const existing = breakdownMap.get(r.meterId) || {
      meterId: r.meterId,
      meterCode: r.meterCode,
      meterName: r.meterName,
      meterType: r.meterType,
      location: r.location,
      unit: r.unit,
      usage: 0,
      cost: 0,
      readingsCount: 0,
      hasAnomaly: false,
    };
    existing.usage = Number((existing.usage + usage).toFixed(2));
    existing.cost = Number((existing.cost + cost).toFixed(2));
    existing.readingsCount += 1;
    if (r.anomalyFlag === 'HIGH_SPIKE') existing.hasAnomaly = true;
    breakdownMap.set(r.meterId, existing);
  }

  for (const r of prevReadings) {
    const usage = Math.max(0, Number(r.usage) || 0);
    if (r.meterType === 'ELECTRIC') electricPrevUsage += usage;
    else waterPrevUsage += usage;
  }

  const electricDeltaPct =
    electricPrevUsage > 0
      ? Math.round(((electricUsage - electricPrevUsage) / electricPrevUsage) * 100)
      : null;
  const waterDeltaPct =
    waterPrevUsage > 0
      ? Math.round(((waterUsage - waterPrevUsage) / waterPrevUsage) * 100)
      : null;

  const anomalyReadings = periodReadings.filter((r) => r.anomalyFlag === 'HIGH_SPIKE');
  const meterBreakdown = Array.from(breakdownMap.values()).sort((a, b) => b.cost - a.cost);

  // 4) Stock Alerts
  let stockOutCount = 0;
  let stockLowCount = 0;
  for (const p of params.products) {
    const st = p.stockStatus || computeStockStatus(p.qty, p.min);
    if (st === 'OUT_OF_STOCK') stockOutCount += 1;
    else if (st === 'LOW_STOCK') stockLowCount += 1;
  }

  return {
    monthKey: params.monthKey,
    prevMonthKey,
    monthLabelThai,
    repairsTotal,
    repairsDone,
    repairsDoing,
    repairsWait,
    repairsCompletionPct,
    overdue48hCount,
    pmActiveCount: activePms.length,
    pmOverdueCount,
    pmDueSoonCount,
    pmCompletedInMonth,
    pmCompliancePct,
    electricUsage: Number(electricUsage.toFixed(2)),
    electricCost: Number(electricCost.toFixed(2)),
    electricPrevUsage: Number(electricPrevUsage.toFixed(2)),
    electricDeltaPct,
    waterUsage: Number(waterUsage.toFixed(2)),
    waterCost: Number(waterCost.toFixed(2)),
    waterPrevUsage: Number(waterPrevUsage.toFixed(2)),
    waterDeltaPct,
    totalUtilityCost: Number((electricCost + waterCost).toFixed(2)),
    anomalyReadings,
    meterBreakdown,
    stockOutCount,
    stockLowCount,
  };
}
