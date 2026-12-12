import React, { useMemo, useState } from 'react';
import { Download, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  formatSafeCsvCell,
  type AuditSeverity,
  type AuditTargetType,
  type ControlAuditEvent,
} from '../../services/coreDataAdapter';
import { formatThaiDateTime, formatThaiNumber } from './formatters';

interface AuditAlertsTabProps {
  logs: ControlAuditEvent[];
  loading: boolean;
  searchQuery: string;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}

const SEVERITY_BADGE: Record<AuditSeverity, string> = {
  INFO: 'bg-blue-50 text-blue-700 border-blue-200',
  WARNING: 'bg-amber-50 text-amber-800 border-amber-200',
  CRITICAL: 'bg-red-50 text-red-700 border-red-200',
};

const TARGET_LABEL: Record<AuditTargetType, string> = {
  TENANT: 'บริษัทลูกค้า',
  TENANT_APP: 'โมดูลแอปย่อย',
  USER: 'ผู้ใช้งาน & สิทธิ์',
  ENVIRONMENT: 'สภาพแวดล้อม',
  CONNECTOR: 'ตัวเชื่อมต่อ',
  WORK_ORDER: 'ใบงานซ่อม',
  LOTO_SAFETY: 'ความปลอดภัย LOTO',
  MEASUREMENT: 'ค่าตรวจวัดวิศวกรรม',
  ASSET_REGISTRY: 'ทะเบียนเครื่องจักร',
  INVENTORY: 'คลังอะไหล่ / เบิก-คืน',
  TOOL_REQUISITION: 'ใบเบิกเครื่องมือ',
  SYSTEM: 'ระบบหลัก',
};

export const AuditAlertsTab: React.FC<AuditAlertsTabProps> = ({
  logs,
  loading,
  searchQuery,
  refreshing,
  onRefresh,
}) => {
  const [severityFilter, setSeverityFilter] = useState<AuditSeverity | 'ALL'>('ALL');
  const [targetFilter, setTargetFilter] = useState<AuditTargetType | 'ALL'>('ALL');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((ev) => {
      if (severityFilter !== 'ALL' && ev.severity !== severityFilter) return false;
      if (targetFilter !== 'ALL' && ev.targetType !== targetFilter) return false;
      if (!q) return true;
      return (
        ev.actorName.toLowerCase().includes(q) ||
        ev.action.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q) ||
        (ev.tenantLabel || '').toLowerCase().includes(q) ||
        (ev.tenantId || '').toLowerCase().includes(q) ||
        ev.targetId.toLowerCase().includes(q)
      );
    });
  }, [logs, severityFilter, targetFilter, searchQuery]);

  const handleExportAuditCsv = () => {
    const header = [
      'Timestamp',
      'EnvMode',
      'Severity',
      'ActorName',
      'ActorRole',
      'Action',
      'TargetType',
      'TargetUser',
      'Reason',
      'TenantLabel',
      'TenantID',
      'Summary',
      'Before',
      'After',
    ];
    const rows = filtered.map((ev) => [
      ev.timestamp,
      ev.envMode,
      ev.severity,
      ev.actorName,
      ev.actorRole,
      ev.action,
      ev.targetType,
      ev.targetUserName || ev.targetId,
      ev.reason || '-',
      ev.tenantLabel || '-',
      ev.tenantId || '-',
      ev.summary,
      ev.before || '',
      ev.after || '',
    ]);
    const csvLines = [
      header.map((h) => formatSafeCsvCell(h)).join(','),
      ...rows.map((row) => row.map((cell) => formatSafeCsvCell(cell)).join(',')),
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `control_center_audit_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Append-Only Security Header */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-[#0B3D91]" />
              <h4 className="text-sm font-bold text-slate-900">
                ประวัติความปลอดภัย (Audit & Alerts — Append-Only View)
              </h4>
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                <Lock className="h-3 w-3" />
                อ่านอย่างเดียว (ห้ามแก้ไข/ลบ)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              บันทึกทุกเหตุการณ์สำคัญ: ใครดำเนินการ · แก้ไขอะไร · บริษัทไหน · เมื่อไหร่ ({formatThaiNumber(filtered.length)} รายการ)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
            <button
              type="button"
              onClick={handleExportAuditCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              <Download className="h-3.5 w-3.5" />
              ส่งออก CSV (Formula-Safe)
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as AuditSeverity | 'ALL')}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="ALL">ทุกระดับความสำคัญ</option>
            <option value="CRITICAL">CRITICAL (คำสั่งอันตราย)</option>
            <option value="WARNING">WARNING (เฝ้าระวัง)</option>
            <option value="INFO">INFO (ทั่วไป)</option>
          </select>

          <select
            value={targetFilter}
            onChange={(e) => setTargetFilter(e.target.value as AuditTargetType | 'ALL')}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="ALL">ทุกประเภทเป้าหมาย</option>
            {(Object.keys(TARGET_LABEL) as AuditTargetType[]).map((key) => (
              <option key={key} value={key}>
                {TARGET_LABEL[key]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Read-Only Audit Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">กำลังโหลดประวัติความปลอดภัย...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            ยังไม่มีบันทึก Audit Log ตามเงื่อนไขที่เลือก
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="px-4 py-2.5 whitespace-nowrap">เมื่อไหร่</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">ใครดำเนินการ</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">บริษัท / เป้าหมาย</th>
                  <th className="px-4 py-2.5">แก้อะไร (รายละเอียด)</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">ระดับ / ENV</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 200).map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {formatThaiDateTime(ev.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{ev.actorName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{ev.actorRole}</div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-800">
                        {ev.tenantLabel || 'ส่วนกลาง (Platform)'}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {TARGET_LABEL[ev.targetType] || ev.targetType} ·{' '}
                        <span className="font-mono">{ev.targetId}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{ev.summary}</div>
                      {ev.reason && (
                        <div className="mt-0.5 text-[11px] text-amber-800">
                          เหตุผล: {ev.reason}
                        </div>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-400">
                        <span>{ev.action}</span>
                        {ev.before && <span>· เดิม: {ev.before}</span>}
                        {ev.after && <span>→ ใหม่: {ev.after}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SEVERITY_BADGE[ev.severity]}`}
                        >
                          {ev.severity}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                            ev.envMode === 'PROD'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {ev.envMode}
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
