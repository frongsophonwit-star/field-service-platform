import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  History,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { PublicRepairTrackingItem, RepairTicket } from '../types';

export interface MaintenanceTimelineEntry {
  id: string;
  timestamp: string;
  completedAt?: string;
  updatedAt?: string;
  status: 'รอดำเนินการ' | 'กำลังดำเนินการ' | 'ดำเนินการเสร็จสิ้น';
  issueGroup: string;
  description: string;
  resolutionNote?: string;
  technician: string;
  backupNames?: string[];
}

export function mapRepairTicketsToTimeline(repairs: RepairTicket[]): MaintenanceTimelineEntry[] {
  return [...repairs]
    .sort((a, b) => {
      const ta = Date.parse(a.updatedAt || '') || 0;
      const tb = Date.parse(b.updatedAt || '') || 0;
      if (tb !== ta) return tb - ta;
      return String(b.id).localeCompare(String(a.id));
    })
    .map((r) => {
      const latestTechNote = [...(r.history || [])]
        .reverse()
        .find((h) => h.note && h.note.trim() && !h.note.startsWith('เปิดใบแจ้งซ่อมใหม่'))?.note;
      return {
        id: r.id,
        timestamp: r.timestamp,
        completedAt: r.completedAt || undefined,
        updatedAt: r.updatedAt,
        status: r.status,
        issueGroup: r.issueGroup,
        description: r.description,
        resolutionNote: (r.note || '').trim() || (latestTechNote || '').trim() || undefined,
        technician: (r.technician || '').trim() || 'รอจัดสรรช่าง',
        backupNames: (r.backupMembers || []).map((m) => m.name).filter(Boolean),
      };
    });
}

export function mapPublicRepairsToTimeline(
  repairs: PublicRepairTrackingItem[]
): MaintenanceTimelineEntry[] {
  return repairs.map((r) => ({
    id: r.id,
    timestamp: r.timestamp,
    completedAt: r.completedAt || undefined,
    status: r.status,
    issueGroup: r.issueGroup,
    description: r.description,
    resolutionNote: (r.note || '').trim() || undefined,
    technician: (r.technician || '').trim() || 'รอจัดสรรช่าง',
  }));
}

interface AssetMaintenanceTimelineProps {
  entries: MaintenanceTimelineEntry[];
  assetName?: string;
  compact?: boolean;
  maxInitialItems?: number;
}

export const AssetMaintenanceTimeline: React.FC<AssetMaintenanceTimelineProps> = ({
  entries,
  assetName,
  compact = false,
  maxInitialItems = 6,
}) => {
  const [expanded, setExpanded] = React.useState(!compact);
  const visibleEntries = expanded ? entries : entries.slice(0, maxInitialItems);
  const hiddenCount = Math.max(0, entries.length - visibleEntries.length);

  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center">
        <History className="mx-auto h-5 w-5 text-slate-400" />
        <p className="mt-1.5 text-xs font-semibold text-slate-600">
          ยังไม่มีประวัติการซ่อมบำรุงย้อนหลัง{assetName ? `ของ ${assetName}` : 'ของเครื่องนี้'}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-400">
          เมื่อมีการแจ้งซ่อมที่ผูกกับรหัสเครื่องจักรนี้ รายการจะแสดงเรียงตามวันที่ล่าสุดอัตโนมัติ
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
          <History className="h-3.5 w-3.5 text-[#0B3D91]" />
          ประวัติการซ่อมบำรุงย้อนหลังของเครื่องนี้ ({entries.length} รายการ)
        </h4>
        {compact && entries.length > maxInitialItems && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-[11px] font-bold text-[#1565C0] hover:underline cursor-pointer"
          >
            {expanded ? 'ย่อรายการ' : `ดูทั้งหมด (${entries.length})`}
          </button>
        )}
      </div>

      <ol className="relative space-y-3 border-l-2 border-slate-200 pl-4 ml-1.5">
        {visibleEntries.map((item) => {
          const isDone = item.status === 'ดำเนินการเสร็จสิ้น';
          const isDoing = item.status === 'กำลังดำเนินการ';
          const dotColor = isDone
            ? 'bg-emerald-500 ring-emerald-100'
            : isDoing
              ? 'bg-amber-500 ring-amber-100'
              : 'bg-red-500 ring-red-100';
          const badgeClass = isDone
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : isDoing
              ? 'bg-amber-50 text-amber-800 border-amber-200'
              : 'bg-red-50 text-red-700 border-red-200';
          const StatusIcon = isDone ? CheckCircle2 : isDoing ? Clock : AlertCircle;

          return (
            <li key={item.id} className="relative">
              <span
                aria-hidden="true"
                className={`absolute -left-[22px] top-1.5 h-3 w-3 rounded-full ring-4 ${dotColor}`}
              />
              <div className="rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-mono font-bold text-[#0B3D91] tabular-nums">
                      {item.id}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono text-slate-500 tabular-nums">{item.timestamp}</span>
                    {item.issueGroup && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-700">{item.issueGroup}</span>
                      </>
                    )}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${badgeClass}`}
                  >
                    <StatusIcon className="h-3 w-3" />
                    {item.status}
                  </span>
                </div>

                <div className="text-xs text-slate-800">
                  <span className="font-semibold text-slate-500">อาการเสีย: </span>
                  <span>{item.description}</span>
                </div>

                <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                    <Wrench className="h-3 w-3 text-[#1565C0]" />
                    วิธีแก้ไข:{' '}
                  </span>
                  <span>
                    {item.resolutionNote
                      ? item.resolutionNote
                      : isDone
                        ? 'ดำเนินการแก้ไขเรียบร้อยแล้ว'
                        : 'อยู่ระหว่างตรวจสอบ / รอบันทึกวิธีแก้ไข'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                    ช่างผู้รับผิดชอบ:{' '}
                    <strong className="text-slate-900">{item.technician}</strong>
                    {item.backupNames && item.backupNames.length > 0 && (
                      <span className="text-slate-500">
                        {' '}
                        (+ กำลังเสริม: {item.backupNames.join(', ')})
                      </span>
                    )}
                  </span>
                  {item.completedAt && (
                    <span className="font-mono text-[10px] text-emerald-700 tabular-nums">
                      ปิดงาน: {item.completedAt}
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-[#0B3D91] hover:bg-slate-50 cursor-pointer"
        >
          แสดงประวัติการซ่อมเพิ่มเติมอีก {hiddenCount} รายการ
        </button>
      )}
    </div>
  );
};
