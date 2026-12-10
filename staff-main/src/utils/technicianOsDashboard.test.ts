import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTechnicianDashboard,
  buildTechnicianDashboardCsv,
  getDashboardRangeStart,
  type TechnicianDashboardEvent,
} from './technicianOsDashboard';

const now = new Date('2026-12-11T12:00:00.000Z');
const events: TechnicianDashboardEvent[] = [
  { occurredAt: '2026-12-11T08:00:00.000Z', kind: 'diagnostic', status: 'NORMAL' },
  { occurredAt: '2026-12-11T09:00:00.000Z', kind: 'diagnostic', status: 'CRITICAL' },
  { occurredAt: '2026-12-10T09:00:00.000Z', kind: 'report', status: 'CLOSED' },
  { occurredAt: '2026-12-01T09:00:00.000Z', kind: 'shift', status: 'CLOCKED' },
];

test('buildTechnicianDashboard filters today and computes status totals', () => {
  const metrics = buildTechnicianDashboard(events, 'today', now);
  assert.equal(metrics.totalEvents, 2);
  assert.equal(metrics.diagnostics, 2);
  assert.equal(metrics.criticalAlerts, 1);
  assert.equal(metrics.statusCounts.NORMAL, 1);
  assert.equal(metrics.trend.length, 1);
});

test('buildTechnicianDashboard handles seven-day and month ranges', () => {
  const sevenDay = buildTechnicianDashboard(events, '7d', now);
  const month = buildTechnicianDashboard(events, 'month', now);
  assert.equal(sevenDay.totalEvents, 3);
  assert.equal(sevenDay.trend.length, 7);
  assert.equal(month.totalEvents, 4);
  assert.equal(month.trend.length, 11);
});

test('getDashboardRangeStart returns local start of range', () => {
  const format = (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  assert.equal(format(getDashboardRangeStart('today', now)), '2026-12-11');
  assert.equal(format(getDashboardRangeStart('7d', now)), '2026-12-5');
  assert.equal(format(getDashboardRangeStart('month', now)), '2026-12-1');
});

test('buildTechnicianDashboardCsv escapes quoted values', () => {
  const metrics = buildTechnicianDashboard(events, 'today', now);
  const csv = buildTechnicianDashboardCsv(metrics);
  assert.match(csv, /"จำนวนเหตุการณ์","2"/);
  assert.match(csv, /"วันที่","จำนวนเหตุการณ์"/);
});

test('dashboard integration produces range metrics and export-ready CSV', () => {
  const metrics = buildTechnicianDashboard(events, '7d', now);
  const csv = buildTechnicianDashboardCsv(metrics);
  assert.equal(metrics.totalEvents, 3);
  assert.equal(metrics.statusCounts.CLOSED, 1);
  assert.match(csv, /"รายงานปิดงาน","1"/);
  assert.match(csv, /"2026-12-10","1"/);
});
