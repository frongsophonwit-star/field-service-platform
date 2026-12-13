import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  History,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { Employee, RepairPriority, RepairStatus, RepairTicket } from '../types';
import {
  computeDashboardSummary,
  extractDriveImagePreviewUrl,
  filterAndSearchRepairs,
  REPAIR_ISSUE_GROUPS,
} from '../utils/repairLogic';
import { ConfirmDialog } from './ConfirmDialog';
import { ImagePreviewModal } from './ImagePreviewModal';
import type { RepairJobUpdatePayload } from './StaffJobsView';

interface TrackingHistoryViewProps {
  repairs: RepairTicket[];
  employees?: Employee[];
  selectedTicket: RepairTicket | null;
  isAdmin?: boolean;
  onSelectTicket: (ticket: RepairTicket | null) => void;
  onUpdateJob?: (id: string, updates: RepairJobUpdatePayload) => Promise<void>;
  onDeleteJob?: (id: string) => Promise<void>;
}

export const TrackingHistoryView: React.FC<TrackingHistoryViewProps> = ({
  repairs,
  employees = [],
  selectedTicket,
  isAdmin = false,
  onSelectTicket,
  onUpdateJob,
  onDeleteJob,
}) => {
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<RepairStatus | 'ALL'>('ALL');
  const [previewTarget, setPreviewTarget] = useState<{
    imageUrl: string;
    openUrl?: string;
    caption: string;
  } | null>(null);

  // Admin inline edit state for the selected ticket
  const [adminEditing, setAdminEditing] = useState(false);
  const [editDraft, setEditDraft] = useState<RepairJobUpdatePayload | null>(null);
  const [saving, setSaving] = useState(false);
  const [adminMsg, setAdminMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setAdminEditing(false);
    setAdminMsg(null);
    if (selectedTicket) {
      setEditDraft({
        status: selectedTicket.status,
        technician: selectedTicket.technician,
        note: selectedTicket.note,
        name: selectedTicket.name,
        customerPhone: selectedTicket.customerPhone || '',
        department: selectedTicket.department,
        issueGroup: selectedTicket.issueGroup,
        priority: selectedTicket.priority || 'ปกติ',
        description: selectedTicket.description,
        editReason: '',
      });
    } else {
      setEditDraft(null);
    }
  }, [selectedTicket]);

  useEffect(() => {
    if (!selectedTicket) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onSelectTicket(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTicket, onSelectTicket]);

  const summary = computeDashboardSummary(repairs);
  const filtered = filterAndSearchRepairs(repairs, {
    status: statusFilter,
    keyword,
  });

  const handleSaveAdminEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !editDraft || !onUpdateJob || !isAdmin) return;
    setSaving(true);
    setAdminMsg(null);
    try {
      await onUpdateJob(selectedTicket.id, editDraft);
      setAdminEditing(false);
      setAdminMsg({ text: 'บันทึกการแก้ไขและซิงก์ Google Sheets เรียบร้อยแล้ว' });
    } catch (err) {
      setAdminMsg({
        text: err instanceof Error ? err.message : 'บันทึกการแก้ไขไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selectedTicket || !onDeleteJob || !isAdmin) return;
    setDeleting(true);
    try {
      await onDeleteJob(selectedTicket.id);
      setConfirmDeleteOpen(false);
      onSelectTicket(null);
    } catch (err) {
      setAdminMsg({
        text: err instanceof Error ? err.message : 'ลบใบแจ้งซ่อมไม่สำเร็จ',
        isError: true,
      });
      setConfirmDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const renderStatus = (status: RepairStatus) => {
    if (status === 'ดำเนินการเสร็จสิ้น') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5" />
          ดำเนินการเสร็จสิ้น
        </span>
      );
    }
    if (status === 'กำลังดำเนินการ') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5" />
          กำลังดำเนินการ
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="h-3.5 w-3.5" />
        รอดำเนินการ
      </span>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                ติดตามสถานะและประวัติการซ่อมย้อนหลัง
              </h2>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#0B3D91] px-2 py-0.5 text-[10px] font-bold text-white">
                  <ShieldCheck className="h-3 w-3" />
                  Admin Edit
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              ค้นหาจากรหัสงาน ชื่อผู้แจ้ง สถานที่ หรือชื่อช่าง พร้อมดูไทม์ไลน์การซ่อมย้อนหลังได้ทันที
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="ค้นหารายการซ่อมย้อนหลัง"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="ค้นหาชื่อผู้แจ้ง สถานที่ รหัสงาน..."
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none sm:w-64"
              />
            </div>

            <select
              aria-label="กรองประวัติตามสถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as RepairStatus | 'ALL')}
              className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:border-[#1565C0] focus:outline-none"
            >
              <option value="ALL">ทุกสถานะ ({summary.total})</option>
              <option value="รอดำเนินการ">รอดำเนินการ ({summary.wait})</option>
              <option value="กำลังดำเนินการ">กำลังดำเนินการ ({summary.doing})</option>
              <option value="ดำเนินการเสร็จสิ้น">ดำเนินการเสร็จสิ้น ({summary.done})</option>
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'รอดำเนินการ' ? 'ALL' : 'รอดำเนินการ'))
            }
            className={`rounded-xl border px-3 py-2 text-left transition ${
              statusFilter === 'รอดำเนินการ'
                ? 'border-red-300 bg-red-50'
                : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
            }`}
          >
            <span className="block text-[11px] font-semibold text-red-700">รอดำเนินการ</span>
            <span className="mt-0.5 block font-mono text-lg font-bold text-slate-900 tabular-nums">
              {summary.wait}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'กำลังดำเนินการ' ? 'ALL' : 'กำลังดำเนินการ'))
            }
            className={`rounded-xl border px-3 py-2 text-left transition ${
              statusFilter === 'กำลังดำเนินการ'
                ? 'border-amber-300 bg-amber-50'
                : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
            }`}
          >
            <span className="block text-[11px] font-semibold text-amber-700">กำลังดำเนินการ</span>
            <span className="mt-0.5 block font-mono text-lg font-bold text-slate-900 tabular-nums">
              {summary.doing}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) =>
                prev === 'ดำเนินการเสร็จสิ้น' ? 'ALL' : 'ดำเนินการเสร็จสิ้น'
              )
            }
            className={`rounded-xl border px-3 py-2 text-left transition ${
              statusFilter === 'ดำเนินการเสร็จสิ้น'
                ? 'border-emerald-300 bg-emerald-50'
                : 'border-slate-200 bg-slate-50/70 hover:bg-slate-50'
            }`}
          >
            <span className="block text-[11px] font-semibold text-emerald-700">
              ดำเนินการเสร็จสิ้น
            </span>
            <span className="mt-0.5 block font-mono text-lg font-bold text-slate-900 tabular-nums">
              {summary.done}
            </span>
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ไม่พบรายการแจ้งซ่อมที่ตรงกับคำค้นหา
            </div>
          ) : (
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {filtered.map((item) => {
                const isSelected = selectedTicket?.id === item.id;
                const rowPhotos = Array.from(
                  new Set([
                    ...(item.imageUrls || []),
                    ...(item.beforePhotoUrls || []),
                    ...(item.afterPhotoUrls || []),
                  ])
                )
                  .map((u) => extractDriveImagePreviewUrl(u))
                  .filter((m) => m.isSafeUrl);

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between ${
                      isSelected ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-800 tabular-nums">
                          {item.workOrderCode || item.id}
                        </span>
                        {item.riskLevel === 'HIGH' && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                            LOTO
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{item.department}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{item.timestamp}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {item.issueGroup} — {item.description}
                      </h3>
                      <p className="text-xs text-slate-600">
                        ผู้แจ้ง: {item.name}
                        {item.technician ? ` · ผู้รับผิดชอบ: ${item.technician}` : ''}
                        {item.completedAt ? ` · เสร็จเมื่อ: ${item.completedAt}` : ''}
                      </p>
                      {item.note && (
                        <p className="text-xs text-slate-500">บันทึกช่าง: {item.note}</p>
                      )}
                      {rowPhotos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1.5">
                          {rowPhotos.slice(0, 4).map((imgMeta, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() =>
                                setPreviewTarget({
                                  imageUrl: imgMeta.previewUrl,
                                  openUrl: imgMeta.openUrl || undefined,
                                  caption: `หลักฐาน ${item.id} (${idx + 1}/${rowPhotos.length})`,
                                })
                              }
                              aria-label={`ดูรูปประกอบ ${item.id} รูปที่ ${idx + 1}`}
                              className="overflow-hidden rounded-lg border border-slate-200 bg-slate-100 hover:border-[#1565C0]"
                            >
                              <img
                                src={imgMeta.previewUrl}
                                alt={`รูปประกอบ ${item.id} #${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="h-12 w-14 object-cover"
                              />
                            </button>
                          ))}
                          {rowPhotos.length > 4 && (
                            <span className="inline-flex h-12 items-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-bold text-slate-600">
                              +{rowPhotos.length - 4} รูป
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {renderStatus(item.status)}
                      <button
                        type="button"
                        onClick={() => onSelectTicket(item)}
                        aria-label={`เปิดไทม์ไลน์ประวัติ ${item.id}`}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <History className="h-3.5 w-3.5 text-[#1565C0]" />
                        ประวัติ ({item.history?.length || 1})
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* History Timeline Modal / Bottom Sheet (fixed inset-0 z-50) */}
        {selectedTicket && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-label="รายละเอียดประวัติการซ่อมย้อนหลัง"
            onClick={(e) => {
              if (e.target === e.currentTarget) onSelectTicket(null);
            }}
          >
            <aside
              aria-label="รายละเอียดประวัติการซ่อมย้อนหลัง"
              className="flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:max-w-xl sm:rounded-2xl"
            >
              <div className="flex shrink-0 items-start justify-between gap-2 border-b border-slate-100 bg-white px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-mono text-xs font-bold text-[#1565C0] tabular-nums">
                      {selectedTicket.workOrderCode || selectedTicket.id}
                    </p>
                    {selectedTicket.riskLevel === 'HIGH' && (
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-extrabold text-rose-700">
                        LOTO
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    ประวัติการซ่อมย้อนหลัง
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectTicket(null)}
                  aria-label="ปิดรายละเอียดประวัติ"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-8">
                <div className="space-y-1 text-xs text-slate-600">
              <p className="font-semibold text-slate-900">{selectedTicket.issueGroup}</p>
              <p>{selectedTicket.description}</p>
              <p>
                สถานที่: {selectedTicket.department} · ผู้แจ้ง: {selectedTicket.name}
              </p>

              {/* Admin Inline Edit Controls */}
              {isAdmin && onUpdateJob && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminEditing((v) => !v);
                      setAdminMsg(null);
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                      adminEditing
                        ? 'border-[#0B3D91] bg-blue-50 text-[#0B3D91]'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    {adminEditing ? 'ยกเลิกแก้ไข' : 'แก้ไขงาน (Admin)'}
                  </button>
                  {onDeleteJob && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบใบงาน
                    </button>
                  )}
                </div>
              )}

              {adminMsg && (
                <p
                  role="status"
                  className={`mt-2 rounded-lg px-2.5 py-2 text-xs font-medium ${
                    adminMsg.isError
                      ? 'bg-red-50 text-red-700'
                      : 'bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {adminMsg.text}
                </p>
              )}

              {isAdmin && adminEditing && editDraft && (
                <form
                  onSubmit={handleSaveAdminEdit}
                  className="mt-3 space-y-2.5 rounded-xl border border-[#1565C0]/30 bg-blue-50/40 p-3"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      สถานะงาน
                    </label>
                    <select
                      value={editDraft.status}
                      onChange={(e) =>
                        setEditDraft({ ...editDraft, status: e.target.value as RepairStatus })
                      }
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900"
                    >
                      <option value="รอดำเนินการ">รอดำเนินการ</option>
                      <option value="กำลังดำเนินการ">กำลังดำเนินการ</option>
                      <option value="ดำเนินการเสร็จสิ้น">ดำเนินการเสร็จสิ้น</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      ช่างผู้รับผิดชอบ
                    </label>
                    <input
                      list="tracking-emp-list"
                      type="text"
                      value={editDraft.technician}
                      onChange={(e) => setEditDraft({ ...editDraft, technician: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                    />
                    <datalist id="tracking-emp-list">
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      สถานที่ / หน้างาน
                    </label>
                    <input
                      type="text"
                      value={editDraft.department || ''}
                      onChange={(e) => setEditDraft({ ...editDraft, department: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        ผู้แจ้ง
                      </label>
                      <input
                        type="text"
                        value={editDraft.name || ''}
                        onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        ความเร่งด่วน
                      </label>
                      <select
                        value={editDraft.priority || 'ปกติ'}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            priority: e.target.value as RepairPriority,
                          })
                        }
                        className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-900"
                      >
                        <option value="ปกติ">ปกติ</option>
                        <option value="ด่วน">ด่วน</option>
                        <option value="ด่วนมาก">ด่วนมาก</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      หมวดปัญหา
                    </label>
                    <select
                      value={editDraft.issueGroup || selectedTicket.issueGroup}
                      onChange={(e) => setEditDraft({ ...editDraft, issueGroup: e.target.value })}
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                    >
                      {!REPAIR_ISSUE_GROUPS.includes(
                        editDraft.issueGroup || selectedTicket.issueGroup
                      ) && (
                        <option value={editDraft.issueGroup || selectedTicket.issueGroup}>
                          {editDraft.issueGroup || selectedTicket.issueGroup}
                        </option>
                      )}
                      {REPAIR_ISSUE_GROUPS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      รายละเอียดอาการ
                    </label>
                    <textarea
                      rows={2}
                      value={editDraft.description || ''}
                      onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">
                      บันทึกช่าง / เหตุผล Admin
                    </label>
                    <input
                      type="text"
                      value={editDraft.note}
                      onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                      placeholder="บันทึกการซ่อมหรือเหตุผลการแก้ไข..."
                      className="mt-1 min-h-[38px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={saving}
                    className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข (Admin)'}
                  </button>
                </form>
              )}

              {(() => {
                const detailPhotos = Array.from(
                  new Set([
                    ...(selectedTicket.imageUrls || []),
                    ...(selectedTicket.beforePhotoUrls || []),
                    ...(selectedTicket.afterPhotoUrls || []),
                  ])
                );
                if (detailPhotos.length === 0) return null;
                return (
                  <div className="flex gap-2 overflow-x-auto pt-2">
                    {detailPhotos.map((url, idx) => {
                      const imgMeta = extractDriveImagePreviewUrl(url);
                      if (!imgMeta.isSafeUrl) return null;
                      return (
                        <div key={idx} className="relative shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                imageUrl: imgMeta.previewUrl,
                                openUrl: imgMeta.openUrl || undefined,
                                caption: `หลักฐาน ${selectedTicket.id} (${idx + 1}/${detailPhotos.length})`,
                              })
                            }
                            aria-label={`ขยายดูหลักฐาน ${selectedTicket.id} ภาพที่ ${idx + 1}`}
                            className="block cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                          >
                            <img
                              src={imgMeta.previewUrl}
                              alt={`หลักฐาน ${selectedTicket.id} ภาพที่ ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-14 w-16 object-cover sm:h-16 sm:w-20"
                            />
                          </button>
                          {imgMeta.openUrl && (
                            <a
                              href={imgMeta.openUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`เปิดรูปภาพ ${idx + 1}`}
                              className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded bg-slate-900/75 text-white hover:bg-[#0B3D91]"
                            >
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            <ol className="mt-5 space-y-4 border-t border-slate-100 pt-4">
              {(selectedTicket.history && selectedTicket.history.length > 0
                ? [...selectedTicket.history].reverse()
                : [
                    {
                      id: 'init',
                      timestamp: selectedTicket.timestamp,
                      status: selectedTicket.status,
                      technician: selectedTicket.technician,
                      note: selectedTicket.note || 'บันทึกเข้าระบบ',
                      actor: selectedTicket.name,
                    },
                  ]
              ).map((entry) => (
                <li
                  key={entry.id}
                  className="space-y-1 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    {renderStatus(entry.status)}
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {entry.timestamp}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{entry.note}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span>โดย: {entry.actor || 'ระบบ'}</span>
                    {entry.technician && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>ช่าง: {entry.technician}</span>
                      </>
                    )}
                    {entry.lineNotified && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <Bell className="h-3 w-3" />
                          แจ้ง LINE แล้ว
                        </span>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ol>
              </div>
            </aside>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen && Boolean(selectedTicket)}
        title="ยืนยันการลบใบแจ้งซ่อม (Admin)"
        description={
          selectedTicket
            ? `คุณต้องการลบใบแจ้งซ่อม ${selectedTicket.id} (${selectedTicket.department}) ใช่หรือไม่`
            : ''
        }
        confirmLabel="ยืนยันลบใบงาน"
        cancelLabel="ยกเลิก"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />

      <ImagePreviewModal
        imageUrl={previewTarget?.imageUrl || null}
        openUrl={previewTarget?.openUrl}
        caption={previewTarget?.caption}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
};
