import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Moon,
  Plus,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { AttendanceArchiveStats, AttendanceLog, WorkShift } from '../types';
import { formatWorkDurationThai } from '../utils/repairLogic';
import { computeShiftStandardMinutes } from '../utils/shiftOtLogic';

export interface WorkShiftDraftPayload {
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  otGraceMinutes: number;
  isOvernight: boolean;
  isDefault: boolean;
  active: boolean;
}

interface WorkShiftsPanelProps {
  shifts: WorkShift[];
  archiveStats: AttendanceArchiveStats;
  isAdmin: boolean;
  onCreateShift: (payload: WorkShiftDraftPayload) => Promise<void>;
  onUpdateShift: (id: string, payload: Partial<WorkShiftDraftPayload>) => Promise<void>;
  onDeleteShift: (id: string) => Promise<void>;
  onRunArchive: () => Promise<{
    movedCount: number;
    gasMovedCount: number;
    gasMessage: string;
  }>;
  onFetchArchivedLogs: () => Promise<AttendanceLog[]>;
}

export const WorkShiftsPanel: React.FC<WorkShiftsPanelProps> = ({
  shifts,
  archiveStats,
  isAdmin,
  onCreateShift,
  onUpdateShift,
  onDeleteShift,
  onRunArchive,
  onFetchArchivedLogs,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<WorkShift | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('17:30');
  const [breakMinutes, setBreakMinutes] = useState('60');
  const [graceMinutes, setGraceMinutes] = useState('5');
  const [otGraceMinutes, setOtGraceMinutes] = useState('15');
  const [isOvernight, setIsOvernight] = useState(false);
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [archiving, setArchiving] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState<string | null>(null);
  const [archivePreviewOpen, setArchivePreviewOpen] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archivedLogs, setArchivedLogs] = useState<AttendanceLog[]>([]);

  const previewStandardMins = computeShiftStandardMinutes(
    startTime,
    endTime,
    Number(breakMinutes) || 0,
    isOvernight
  );

  const openNewForm = () => {
    setEditingShift(null);
    setCode('');
    setName('');
    setStartTime('22:00');
    setEndTime('07:00');
    setBreakMinutes('60');
    setGraceMinutes('10');
    setOtGraceMinutes('15');
    setIsOvernight(true);
    setIsDefault(false);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (shift: WorkShift) => {
    setEditingShift(shift);
    setCode(shift.code);
    setName(shift.name);
    setStartTime(shift.startTime);
    setEndTime(shift.endTime);
    setBreakMinutes(String(shift.breakMinutes));
    setGraceMinutes(String(shift.graceMinutes));
    setOtGraceMinutes(String(shift.otGraceMinutes));
    setIsOvernight(Boolean(shift.isOvernight));
    setIsDefault(Boolean(shift.isDefault));
    setFormError('');
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFeedback(null);
    if (!name.trim() || name.trim().length < 2) {
      setFormError('กรุณาระบุชื่อกะทำงานอย่างน้อย 2 ตัวอักษร');
      return;
    }
    setSaving(true);
    try {
      const payload: WorkShiftDraftPayload = {
        code: code.trim().toUpperCase() || name.trim().slice(0, 6).toUpperCase(),
        name: name.trim(),
        startTime,
        endTime,
        breakMinutes: Math.max(0, Math.min(240, Math.round(Number(breakMinutes) || 0))),
        graceMinutes: Math.max(0, Math.min(120, Math.round(Number(graceMinutes) || 0))),
        otGraceMinutes: Math.max(0, Math.min(120, Math.round(Number(otGraceMinutes) || 0))),
        isOvernight,
        isDefault,
        active: true,
      };
      if (editingShift) {
        await onUpdateShift(editingShift.id, payload);
        setFeedback(`อัปเดตกะทำงาน "${payload.name}" และซิงก์ลงแท็บ Work_Shifts เรียบร้อยแล้ว`);
      } else {
        await onCreateShift(payload);
        setFeedback(`เพิ่มกะทำงาน "${payload.name}" เรียบร้อยแล้ว`);
      }
      setFormOpen(false);
      setEditingShift(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกกะทำงานไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (shift: WorkShift) => {
    setFormError('');
    setFeedback(null);
    try {
      await onDeleteShift(shift.id);
      setFeedback(`ลบกะทำงาน "${shift.name}" ออกจากระบบแล้ว`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'ลบกะทำงานไม่สำเร็จ');
    }
  };

  const handleTriggerArchive = async () => {
    setArchiving(true);
    setArchiveMsg(null);
    try {
      const res = await onRunArchive();
      const totalMoved = Math.max(res.movedCount, res.gasMovedCount);
      setArchiveMsg(
        totalMoved > 0
          ? `ย้ายประวัติลงเวลาเก่า ${totalMoved} แถวไปเก็บใน Attendance_Logs_Archive เรียบร้อยแล้ว (${res.gasMessage})`
          : res.gasMessage
      );
      if (archivePreviewOpen) {
        const rows = await onFetchArchivedLogs();
        setArchivedLogs(rows);
      }
    } catch (err) {
      setArchiveMsg(err instanceof Error ? err.message : 'ไม่สามารถรันระบบ Auto-Archive ได้');
    } finally {
      setArchiving(false);
    }
  };

  const handleToggleArchivePreview = async () => {
    if (archivePreviewOpen) {
      setArchivePreviewOpen(false);
      return;
    }
    setArchivePreviewOpen(true);
    setArchiveLoading(true);
    try {
      const rows = await onFetchArchivedLogs();
      setArchivedLogs(rows);
    } catch {
      setArchivedLogs([]);
    } finally {
      setArchiveLoading(false);
    }
  };

  const pctUsed = Math.min(
    100,
    Math.round((archiveStats.activeCount / Math.max(1, archiveStats.threshold)) * 100)
  );
  const nearLimit = pctUsed >= 85;

  return (
    <div className="space-y-5">
      {/* Section 1: Work Shifts & OT Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Clock className="h-5 w-5 text-[#1565C0]" />
              กะทำงาน &amp; กติกาคำนวณ OT อัตโนมัติ (Work Shifts &amp; OT)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              รองรับเวลาเริ่ม-เลิกงานจริง ผ่อนผันสาย แยกชั่วโมงปกติกับ OT อัตโนมัติ และรองรับกะข้ามคืน (Is_Overnight: true)
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              เพิ่มกะทำงานใหม่
            </button>
          )}
        </div>

        {feedback && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {isAdmin && formOpen && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#1565C0]/30 bg-[#F4F7FB] p-4 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
              <h4 className="text-sm font-bold text-[#0B3D91]">
                {editingShift ? `แก้ไขกะทำงาน: ${editingShift.name}` : 'เพิ่มกะทำงานใหม่ (Work Shift)'}
              </h4>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">รหัสกะ (Code)</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 12))}
                  placeholder="เช่น DAY, NIGHT"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-semibold text-slate-700">ชื่อกะทำงาน *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น กะดึก (ข้ามคืน) / กะเช้าอาคาร"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">เวลาเริ่มงาน *</label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">เวลาเลิกงาน *</label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">พักเบรก (นาที)</label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">ผ่อนผันสาย (นาที)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={graceMinutes}
                  onChange={(e) => setGraceMinutes(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">เกณฑ์เริ่มนับ OT หลังเลิกกะ (นาที)</label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={otGraceMinutes}
                  onChange={(e) => setOtGraceMinutes(e.target.value)}
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-4 pt-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isOvernight}
                    onChange={(e) => setIsOvernight(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                  />
                  <Moon className="h-3.5 w-3.5 text-[#1565C0]" />
                  กะข้ามคืน (Is_Overnight: true)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                  />
                  ตั้งเป็นกะมาตรฐานหลัก (Default)
                </label>
                <span className="text-xs font-semibold text-[#0B3D91]">
                  ชั่วโมงปกติต่อกะ: <strong className="font-mono">{formatWorkDurationThai(previewStandardMins)}</strong>
                </span>
              </div>
            </div>

            {formError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] rounded-xl bg-[#0B3D91] px-5 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                {saving ? 'กำลังบันทึก...' : editingShift ? 'บันทึกการแก้ไขกะ' : 'บันทึกกะทำงานใหม่'}
              </button>
            </div>
          </form>
        )}

        {/* Shift Cards */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {shifts.map((shift) => (
            <article
              key={shift.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-[#F4F7FB]/70 p-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#0B3D91] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {shift.code}
                      </span>
                      {shift.isOvernight ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          <Moon className="h-3 w-3" />
                          ข้ามคืน (Is_Overnight)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-white px-2 py-0.5 text-[10px] font-bold text-[#1565C0]">
                          <Sun className="h-3 w-3" />
                          กะกลางวัน
                        </span>
                      )}
                      {shift.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          ค่าเริ่มต้น
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1.5 text-sm font-bold text-slate-900">{shift.name}</h4>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">เวลาทำงาน</span>
                    <span className="font-mono font-bold text-[#0B3D91]">
                      {shift.startTime} – {shift.endTime} น.
                      {shift.isOvernight ? ' (+1 วัน)' : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">ชั่วโมงปกติ / พักเบรก</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {formatWorkDurationThai(shift.standardMinutes)} · พัก {shift.breakMinutes} น.
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">ผ่อนผันสาย / เกณฑ์ OT</span>
                    <span className="font-mono font-semibold text-slate-800">
                      สายได้ {shift.graceMinutes} น. · OT &gt; {shift.otGraceMinutes} น.
                    </span>
                  </div>
                </div>
              </div>

              {isAdmin && (
                <div className="mt-3 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditForm(shift)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50"
                  >
                    <Edit3 className="h-3 w-3" />
                    แก้ไข
                  </button>
                  {shifts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(shift)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      ลบ
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      {/* Section 2: Auto-Archive System (Attendance_Logs -> Attendance_Logs_Archive, > 500 rows) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Archive className="h-5 w-5 text-[#1565C0]" />
              ระบบย้ายประวัติลงเวลาอัตโนมัติ (Auto-Archive &gt; {archiveStats.threshold} แถว)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              ย้ายข้อมูลเก่าใน <strong className="font-mono text-slate-700">Attendance_Logs</strong> ที่เกิน {archiveStats.threshold} แถวไปเก็บใน{' '}
              <strong className="font-mono text-slate-700">Attendance_Logs_Archive</strong> อัตโนมัติ (ไม่ย้ายรอบที่กำลังทำงาน) เพื่อป้องกัน Google Sheets หน่วง (Sheet Lag)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleArchivePreview()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="h-3.5 w-3.5 text-[#1565C0]" />
              {archivePreviewOpen ? 'ซ่อนประวัติใน Archive' : `ดูประวัติใน Archive (${archiveStats.archivedCount})`}
            </button>
            {isAdmin && (
              <button
                type="button"
                disabled={archiving}
                onClick={() => void handleTriggerArchive()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${archiving ? 'animate-spin' : ''}`} />
                {archiving ? 'กำลังตรวจสอบ & ย้าย Archive...' : 'ตรวจสอบ & ย้ายลง Archive ทันที'}
              </button>
            )}
          </div>
        </div>

        {/* Capacity Progress Bar */}
        <div className="rounded-xl border border-slate-200 bg-[#F4F7FB] p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              แถวใช้งานปัจจุบัน (Attendance_Logs):{' '}
              <strong className="font-mono text-[#0B3D91]">
                {archiveStats.activeCount} / {archiveStats.threshold} แถว ({pctUsed}%)
              </strong>
            </span>
            <span className="font-semibold text-slate-600">
              เก็บไว้ใน Attendance_Logs_Archive:{' '}
              <strong className="font-mono text-slate-900">{archiveStats.archivedCount} แถว</strong>
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all ${
                nearLimit ? 'bg-amber-500' : 'bg-[#1565C0]'
              }`}
              style={{ width: `${Math.max(2, pctUsed)}%` }}
            />
          </div>
          {archiveStats.lastArchivedAt && (
            <p className="text-[11px] text-slate-500">
              ย้ายเข้า Archive ล่าสุด: <span className="font-mono">{archiveStats.lastArchivedAt}</span>
            </p>
          )}
        </div>

        {archiveMsg && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-[#0B3D91]">
            {archiveMsg}
          </div>
        )}

        {archivePreviewOpen && (
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            {archiveLoading ? (
              <p className="p-4 text-center text-xs text-slate-500">กำลังโหลดข้อมูล Archive...</p>
            ) : archivedLogs.length === 0 ? (
              <p className="p-4 text-center text-xs text-slate-500">
                ยังไม่มีประวัติใน Attendance_Logs_Archive (ระบบจะย้ายอัตโนมัติทันทีเมื่อประวัติเกิน {archiveStats.threshold} แถว)
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="px-3 py-2">วันที่ / Log_ID</th>
                      <th className="px-3 py-2">พนักงาน</th>
                      <th className="px-3 py-2">เข้า-ออกงาน</th>
                      <th className="px-3 py-2">ชั่วโมงปกติ / OT</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {archivedLogs.slice(0, 30).map((log) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                          {log.workDate} · {log.id}
                        </td>
                        <td className="px-3 py-2 font-semibold text-slate-900">{log.employeeName}</td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-600">
                          {log.loginAt} → {log.logoutAt || '-'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-[#0B3D91]">
                          ปกติ {formatWorkDurationThai(log.regularMinutes ?? log.workMinutes)}
                          {(log.otMinutes || 0) > 0 && (
                            <span className="ml-1.5 font-bold text-indigo-700">
                              + OT {formatWorkDurationThai(log.otMinutes || 0)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
