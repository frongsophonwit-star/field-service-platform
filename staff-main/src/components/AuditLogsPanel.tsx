import React, { useMemo, useState } from 'react';
import { Download, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import type { AuditEntityType, AuditLogEntry } from '../types';

interface AuditLogsPanelProps {
  logs: AuditLogEntry[];
  onRefresh?: () => Promise<void>;
}

const ENTITY_OPTIONS: Array<{ value: AuditEntityType | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'ทั้งหมด' },
  { value: 'REPAIR', label: 'งานซ่อม' },
  { value: 'STOCK', label: 'คลังอะไหล่' },
  { value: 'WAREHOUSE', label: 'คลังย่อย' },
  { value: 'PROCUREMENT', label: 'จัดซื้อ PR/PO' },
  { value: 'INVOICE', label: 'ใบแจ้งหนี้/วางบิล' },
  { value: 'PAYMENT', label: 'การชำระเงิน/สลิป' },
  { value: 'EMPLOYEE', label: 'พนักงาน/RBAC' },
  { value: 'DEPARTMENT', label: 'แผนก' },
  { value: 'BRANDING', label: 'ตั้งค่าแบรนด์' },
  { value: 'SETTINGS', label: 'ตั้งค่าองค์กร / Industry Pack' },
];

export const AuditLogsPanel: React.FC<AuditLogsPanelProps> = ({ logs, onRefresh }) => {
  const [entityFilter, setEntityFilter] = useState<AuditEntityType | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((item) => {
      if (entityFilter !== 'ALL' && item.entityType !== entityFilter) return false;
      if (!q) return true;
      return (
        item.summary.toLowerCase().includes(q) ||
        item.actorName.toLowerCase().includes(q) ||
        item.action.toLowerCase().includes(q) ||
        item.entityId.toLowerCase().includes(q)
      );
    });
  }, [logs, entityFilter, search]);

  const handleRefresh = async () => {
    if (!onRefresh) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const header = ['Timestamp', 'Actor', 'Role', 'Action', 'Entity', 'EntityID', 'Summary'];
    const rows = filtered.map((l) => [
      l.timestamp,
      l.actorName,
      l.actorRole,
      l.action,
      l.entityType,
      l.entityId,
      l.summary.replace(/"/g, '""'),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.map((v) => `"${v}"`).join(','))].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `galaxy_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0B3D91]" />
              ประวัติการตรวจสอบและเปลี่ยนแปลงระบบ (Detailed Audit Logs)
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              บันทึกทุกการแก้ไขสิทธิ์พนักงาน โอนย้ายสต็อก อนุมัติ PR/PO ตรวจสลิป และออกบิลย้อนหลังสูงสุด 2,000 รายการ
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onRefresh && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                รีเฟรช
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> ส่งออก CSV
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อผู้ทำรายการ, รหัสเอกสาร, หรือรายละเอียด..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1565C0]/30"
            />
          </div>
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value as AuditEntityType | 'ALL')}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
          >
            {ENTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                หมวด: {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F4F7FB] border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="px-4 py-2.5">วัน-เวลา</th>
                <th className="px-4 py-2.5">ผู้ดำเนินการ</th>
                <th className="px-4 py-2.5">หมวด / รหัส</th>
                <th className="px-4 py-2.5">รายละเอียดการเปลี่ยนแปลง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                    ไม่พบประวัติการตรวจสอบตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 150).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                      {new Date(log.timestamp).toLocaleString('th-TH')}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{log.actorName}</div>
                      <div className="text-[10px] text-slate-500">{log.actorRole}</div>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#0B3D91] font-bold text-[10px]">
                        {log.entityType}
                      </span>
                      <div className="font-mono text-[11px] text-slate-600 mt-0.5">{log.entityId}</div>
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">
                      <div className="font-medium text-slate-900">{log.summary}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">{log.action}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
