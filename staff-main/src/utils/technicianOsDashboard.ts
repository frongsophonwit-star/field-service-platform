export type TechnicianDashboardRange = 'today' | '7d' | 'month';

export interface TechnicianDashboardEvent {
  occurredAt: string;
  kind: 'diagnostic' | 'report' | 'shift';
  status: 'NORMAL' | 'WARNING' | 'CRITICAL' | 'CLOSED' | 'CLOCKED';
}

export interface TechnicianDashboardMetrics {
  range: TechnicianDashboardRange;
  totalEvents: number;
  diagnostics: number;
  reportsClosed: number;
  shiftRecords: number;
  criticalAlerts: number;
  statusCounts: Record<'NORMAL' | 'WARNING' | 'CRITICAL' | 'CLOSED' | 'CLOCKED', number>;
  trend: Array<{ date: string; count: number }>;
}

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDashboardRangeStart(
  range: TechnicianDashboardRange,
  now = new Date()
): Date {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (range === '7d') start.setDate(start.getDate() - 6);
  if (range === 'month') start.setDate(1);
  return start;
}

export function buildTechnicianDashboard(
  events: TechnicianDashboardEvent[],
  range: TechnicianDashboardRange,
  now = new Date()
): TechnicianDashboardMetrics {
  const start = getDashboardRangeStart(range, now);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const filtered = events.filter((event) => {
    const occurredAt = new Date(event.occurredAt);
    return !Number.isNaN(occurredAt.getTime()) && occurredAt >= start && occurredAt <= end;
  });
  const statusCounts: TechnicianDashboardMetrics['statusCounts'] = {
    NORMAL: 0,
    WARNING: 0,
    CRITICAL: 0,
    CLOSED: 0,
    CLOCKED: 0,
  };
  filtered.forEach((event) => {
    statusCounts[event.status] += 1;
  });

  const trendDays = range === 'today' ? 1 : range === '7d' ? 7 : now.getDate();
  const trend = Array.from({ length: trendDays }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = localDateKey(date);
    return {
      date: key,
      count: filtered.filter(
        (event) => localDateKey(new Date(event.occurredAt)) === key
      ).length,
    };
  });

  return {
    range,
    totalEvents: filtered.length,
    diagnostics: filtered.filter((event) => event.kind === 'diagnostic').length,
    reportsClosed: filtered.filter((event) => event.kind === 'report').length,
    shiftRecords: filtered.filter((event) => event.kind === 'shift').length,
    criticalAlerts: statusCounts.CRITICAL,
    statusCounts,
    trend,
  };
}

export function buildTechnicianDashboardCsv(metrics: TechnicianDashboardMetrics): string {
  const rows = [
    ['ช่วงเวลา', metrics.range],
    ['จำนวนเหตุการณ์', String(metrics.totalEvents)],
    ['ค่าตรวจวัด', String(metrics.diagnostics)],
    ['รายงานปิดงาน', String(metrics.reportsClosed)],
    ['บันทึกกะ', String(metrics.shiftRecords)],
    ['Critical', String(metrics.criticalAlerts)],
    [],
    ['วันที่', 'จำนวนเหตุการณ์'],
    ...metrics.trend.map((item) => [item.date, String(item.count)]),
  ];
  return rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
    .join('\r\n');
}
