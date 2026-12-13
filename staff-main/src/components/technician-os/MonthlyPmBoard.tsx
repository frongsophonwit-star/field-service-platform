import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Table2,
  TableProperties,
  X,
} from 'lucide-react';
import {
  STANDARD_DEPARTMENTS,
  type PmFreqCode,
} from '../../utils/orgRoleHelper';

export interface MonthlyPmItem {
  id: string;
  item: string;
  equipment: string;
  location: string;
  code: string;
  floor: string;
  frequency: PmFreqCode;
  days: Record<number, PmFreqCode | ''>;
  department?: string;
  checklistItems?: string[];
  checkedByDay?: Record<number, string[]>;
  notesByDay?: Record<number, string>;
}

const PM_FREQUENCIES: readonly PmFreqCode[] = ['Y', 'M', 'Q', 'S', 'A'];
const PM_DAY_OPTIONS: ReadonlyArray<{ code: PmFreqCode | ''; label: string }> = [
  { code: '', label: 'ว่าง' },
  { code: 'Y', label: 'Y (รายปี)' },
  { code: 'M', label: 'M (รายเดือน)' },
  { code: 'Q', label: 'Q (รายไตรมาส)' },
  { code: 'S', label: 'S (ครึ่งปี)' },
  { code: 'A', label: 'A (ตรวจพิเศษ)' },
];

const DEFAULT_FALLBACK_CHECKLIST = [
  'ตรวจสภาพอุปกรณ์และจุดเชื่อมต่อโดยรวมเรียบร้อย',
  'ทำความสะอาดและทดสอบการทำงานตามมาตรฐานความปลอดภัย',
  'บันทึกผลการตรวจและรายงานสิ่งผิดปกติ (ถ้ามี)',
];

interface MonthlyPmBoardProps {
  departmentFilter: string;
  departmentOptions: string[];
  items: MonthlyPmItem[];
  canEditPmFrequency: boolean;
  canCheckPm: boolean;
  onSelectDepartment: (department: string) => void;
  onAddPmItem: (item: {
    equipment: string;
    location: string;
    code: string;
    floor: string;
    frequency: PmFreqCode;
    checklistItems: string[];
    department: string;
  }) => void;
  onUpdatePmFrequency: (id: string, frequency: PmFreqCode) => void;
  onSavePmDayChecklist: (params: {
    id: string;
    day: number;
    status: PmFreqCode | '';
    checkedItems: string[];
    note: string;
  }) => void;
  onRestoreDepartmentSeeds: (department: string) => void;
}

export const MonthlyPmBoard: React.FC<MonthlyPmBoardProps> = ({
  departmentFilter,
  departmentOptions,
  items,
  canEditPmFrequency,
  canCheckPm,
  onSelectDepartment,
  onAddPmItem,
  onUpdatePmFrequency,
  onSavePmDayChecklist,
  onRestoreDepartmentSeeds,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newEquipment, setNewEquipment] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newCode, setNewCode] = useState('');
  const [newFloor, setNewFloor] = useState('ชั้น 1');
  const [newFrequency, setNewFrequency] = useState<PmFreqCode>('M');
  const [newChecklistText, setNewChecklistText] = useState(
    DEFAULT_FALLBACK_CHECKLIST.join('\n')
  );

  // Interactive Checklist & Day Status Drawer/Modal
  const [selectedCell, setSelectedCell] = useState<{
    itemId: string;
    day: number;
  } | null>(null);
  const [draftStatus, setDraftStatus] = useState<PmFreqCode | ''>('');
  const [draftChecked, setDraftChecked] = useState<string[]>([]);
  const [draftNote, setDraftNote] = useState('');

  const activeItem = useMemo(
    () => (selectedCell ? items.find((i) => i.id === selectedCell.itemId) || null : null),
    [selectedCell, items]
  );

  const pmScheduledCount = useMemo(
    () =>
      items.reduce(
        (total, item) =>
          total + Object.values(item.days).filter((status) => Boolean(status)).length,
        0
      ),
    [items]
  );

  const openChecklistModal = (item: MonthlyPmItem, day: number) => {
    setSelectedCell({ itemId: item.id, day });
    const currentStatus = item.days[day] || '';
    setDraftStatus(currentStatus || item.frequency || 'M');
    setDraftChecked(item.checkedByDay?.[day] || []);
    setDraftNote(item.notesByDay?.[day] || '');
  };

  const handleToggleChecklistItem = (label: string) => {
    setDraftChecked((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  const handleConfirmChecklistModal = () => {
    if (!selectedCell) return;
    onSavePmDayChecklist({
      id: selectedCell.itemId,
      day: selectedCell.day,
      status: draftStatus,
      checkedItems: draftChecked,
      note: draftNote.trim(),
    });
    setSelectedCell(null);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEquipment.trim()) return;
    const checklistItems = newChecklistText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    onAddPmItem({
      equipment: newEquipment.trim(),
      location: newLocation.trim() || 'พื้นที่ส่วนกลาง',
      code: newCode.trim() || `PM-${Date.now().toString(36).slice(-4).toUpperCase()}`,
      floor: newFloor.trim() || 'ชั้น 1',
      frequency: newFrequency,
      checklistItems: checklistItems.length > 0 ? checklistItems : DEFAULT_FALLBACK_CHECKLIST,
      department: departmentFilter,
    });
    setNewEquipment('');
    setNewLocation('');
    setNewCode('');
    setShowAddForm(false);
  };

  const todayDayOfMonth = Math.min(31, Math.max(1, new Date().getDate()));

  // Mobile-first view mode + fullscreen modal
  const [viewMode, setViewMode] = useState<'card' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [cardGroupBy, setCardGroupBy] = useState<'day' | 'item'>('day');
  const [selectedCardDay, setSelectedCardDay] = useState<number>(todayDayOfMonth);
  const [selectedCardItemId, setSelectedCardItemId] = useState<string>(() => items[0]?.id || '');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  useEffect(() => {
    if (items.length === 0) {
      setSelectedCardItemId('');
      return;
    }
    setSelectedCardItemId((prev) =>
      prev && items.some((i) => i.id === prev) ? prev : items[0].id
    );
  }, [items]);

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
      {/* Header + Department Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <TableProperties className="h-5 w-5 text-[#0B3D91]" />
          <div>
            <h2 className="text-base font-bold text-slate-900">แผน PM รายเดือน (แยกตามแผนก)</h2>
            <p className="text-[11px] text-slate-500">
              แตะที่รายการหรือช่องวันที่ (1–31) เพื่อเปิด Checklist และเปลี่ยนสถานะได้ทันที
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle + Fullscreen */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === 'card'
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              โหมดมือถือ (การ์ด)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              โหมดตารางเต็ม
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFullscreenOpen(true)}
            disabled={items.length === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-800 hover:bg-indigo-100 disabled:opacity-40"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            ขยายเต็มจอ
          </button>
          <button
            type="button"
            onClick={() => onRestoreDepartmentSeeds(departmentFilter)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            โหลดแผนตั้งต้น
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0]"
          >
            <Plus className="h-4 w-4" />
            เพิ่มรายการ PM ใหม่
          </button>
        </div>
      </div>

      {/* Department Selector Bar (Dropdown + 5 Department Quick Pills) */}
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-slate-700">เลือกแผนก:</span>
          <select
            aria-label="เลือกแผนกสำหรับแผน PM รายเดือน"
            value={departmentFilter}
            onChange={(event) => onSelectDepartment(event.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#0B3D91] focus:outline-none"
          >
            {departmentOptions.map((dept) => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-slate-500">
            กำลังแสดงแผน PM ของ <strong className="text-slate-800">{departmentFilter}</strong>
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {STANDARD_DEPARTMENTS.map((dept) => {
            const active = departmentFilter === dept.name;
            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => onSelectDepartment(dept.name)}
                className={`rounded-full px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-blue-50'
                }`}
              >
                {dept.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Create New PM Item Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3"
        >
          <div className="text-xs font-bold text-slate-900">
            เพิ่มรายการ PM ใหม่ใน {departmentFilter}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <input
              value={newEquipment}
              onChange={(e) => setNewEquipment(e.target.value)}
              placeholder="ชื่ออุปกรณ์ / งานตรวจเช็ก *"
              required
              className="lg:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              value={newLocation}
              onChange={(e) => setNewLocation(e.target.value)}
              placeholder="สถานที่ / โซน"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="รหัสอุปกรณ์ (เช่น MEP-05)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
            />
            <div className="flex gap-2">
              <input
                value={newFloor}
                onChange={(e) => setNewFloor(e.target.value)}
                placeholder="ชั้น"
                className="w-1/2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              />
              <select
                value={newFrequency}
                onChange={(e) => setNewFrequency(e.target.value as PmFreqCode)}
                className="w-1/2 rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-bold"
              >
                {PM_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              หัวข้อ Checklist (1 บรรทัดต่อ 1 ข้อ)
            </label>
            <textarea
              rows={3}
              value={newChecklistText}
              onChange={(e) => setNewChecklistText(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B3D91] px-4 py-1.5 text-xs font-bold text-white"
            >
              บันทึกรายการ PM
            </button>
          </div>
        </form>
      )}

      {/* KPI Strip */}
      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-xl bg-blue-50 px-3 py-2 text-blue-900">
          <p className="text-[11px] font-bold">รายการ PM ในแผนกนี้</p>
          <p className="text-xl font-black font-mono">
            {(Number(items.length) || 0).toLocaleString('th-TH')}
          </p>
        </div>
        <div className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-900">
          <p className="text-[11px] font-bold">ช่องวันที่ที่วางแผน/ตรวจแล้ว</p>
          <p className="text-xl font-black font-mono">
            {(Number(pmScheduledCount) || 0).toLocaleString('th-TH')}
          </p>
        </div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
          <p className="text-[11px] font-bold">ช่องที่เหลือในเดือนนี้</p>
          <p className="text-xl font-black font-mono">
            {(Number(Math.max(0, items.length * 31 - pmScheduledCount)) || 0).toLocaleString('th-TH')}
          </p>
        </div>
      </div>

      {/* PM 1-31 Matrix Table / Mobile Card View */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-slate-700">ยังไม่มีรายการ PM ใน {departmentFilter}</p>
          <p className="text-xs text-slate-500">
            กด &ldquo;โหลดแผนตั้งต้น&rdquo; หรือ &ldquo;เพิ่มรายการ PM ใหม่&rdquo; ด้านบนเพื่อเริ่มใช้งาน
          </p>
        </div>
      ) : viewMode === 'card' ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setCardGroupBy('day')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'day' ? 'bg-[#0B3D91] text-white' : 'text-slate-600'
                }`}
              >
                ดูตามวัน
              </button>
              <button
                type="button"
                onClick={() => setCardGroupBy('item')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'item' ? 'bg-[#0B3D91] text-white' : 'text-slate-600'
                }`}
              >
                ดูตามรายการ PM
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              เปิด Checklist เต็มจอโดยไม่ต้องปัดซ้าย-ขวา
            </span>
          </div>

          {cardGroupBy === 'day' ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCardDay((d) => Math.max(1, d - 1))}
                  disabled={selectedCardDay <= 1}
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40"
                  aria-label="วันก่อนหน้า"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  value={selectedCardDay}
                  onChange={(e) => setSelectedCardDay(Number(e.target.value))}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#0B3D91]"
                >
                  {Array.from({ length: 31 }, (_, idx) => {
                    const day = idx + 1;
                    return (
                      <option key={day} value={day}>
                        วันที่ {day} ของเดือน {day === todayDayOfMonth ? '(วันนี้)' : ''}
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={() => setSelectedCardDay((d) => Math.min(31, d + 1))}
                  disabled={selectedCardDay >= 31}
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40"
                  aria-label="วันถัดไป"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                {selectedCardDay !== todayDayOfMonth && (
                  <button
                    type="button"
                    onClick={() => setSelectedCardDay(todayDayOfMonth)}
                    className="rounded-xl border border-blue-200 bg-blue-50 px-2.5 py-2 text-xs font-bold text-[#0B3D91]"
                  >
                    วันนี้
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {items.map((item) => {
                  const status = item.days[selectedCardDay] || '';
                  const checkedCount = item.checkedByDay?.[selectedCardDay]?.length || 0;
                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 line-clamp-2">
                            {item.item}. {item.equipment}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.code} · {item.location} · {item.floor}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center justify-center min-w-[34px] h-7 px-2 rounded-lg text-xs font-bold ${
                            checkedCount > 0
                              ? 'bg-emerald-600 text-white'
                              : status
                                ? 'bg-[#0B3D91] text-white'
                                : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {checkedCount > 0 ? '✓' : status || '-'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-600">
                          <span>ความถี่:</span>
                          <select
                            value={item.frequency}
                            onChange={(event) =>
                              onUpdatePmFrequency(item.id, event.target.value as PmFreqCode)
                            }
                            disabled={!canEditPmFrequency}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold disabled:opacity-60"
                          >
                            {PM_FREQUENCIES.map((frequency) => (
                              <option key={frequency} value={frequency}>
                                {frequency}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => openChecklistModal(item, selectedCardDay)}
                          disabled={!canCheckPm}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-50"
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          เปิด Checklist
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <select
                value={selectedCardItemId}
                onChange={(e) => setSelectedCardItemId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#0B3D91]"
              >
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.item}. {item.equipment} ({item.code})
                  </option>
                ))}
              </select>

              {(() => {
                const activeCardItem = items.find((i) => i.id === selectedCardItemId) || items[0];
                if (!activeCardItem) return null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {activeCardItem.item}. {activeCardItem.equipment}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {activeCardItem.code} · {activeCardItem.location} · {activeCardItem.floor} · รอบ {activeCardItem.frequency}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                      {Array.from({ length: 31 }, (_, idx) => {
                        const day = idx + 1;
                        const status = activeCardItem.days[day] || '';
                        const checkedCount = activeCardItem.checkedByDay?.[day]?.length || 0;
                        const isToday = day === todayDayOfMonth;
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => openChecklistModal(activeCardItem, day)}
                            disabled={!canCheckPm}
                            className={`flex flex-col items-center justify-center min-h-[46px] rounded-xl border text-xs font-bold transition ${
                              checkedCount > 0
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : status
                                  ? 'bg-[#0B3D91] text-white border-[#0B3D91]'
                                  : isToday
                                    ? 'bg-blue-50 text-[#0B3D91] border-blue-300'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-blue-50'
                            } disabled:opacity-50`}
                          >
                            <span className="text-[10px] opacity-80">{day}</span>
                            <span>{checkedCount > 0 ? '✓' : status || '-'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="sm:hidden flex items-center justify-center gap-2 bg-blue-50/80 border-b border-blue-100 px-3 py-1.5 text-[11px] font-semibold text-[#0B3D91]">
            <span>← ปัดซ้าย-ขวาเพื่อดูวันอื่น →</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-10 border border-slate-200 bg-slate-50 px-2 sm:px-3 py-2 text-left w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[200px] text-xs">
                    รายการ / อุปกรณ์
                  </th>
                  <th className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-left">สถานที่</th>
                  <th className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-left">รหัส</th>
                  <th className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-left">ชั้น</th>
                  <th className="hidden sm:table-cell border border-slate-200 px-2 py-2 text-center">ความถี่</th>
                  {Array.from({ length: 31 }, (_, index) => (
                    <th
                      key={index}
                      className={`min-w-[42px] border border-slate-200 px-1.5 py-2 text-center ${
                        index + 1 === todayDayOfMonth ? 'bg-blue-100 text-[#0B3D91] font-extrabold' : ''
                      }`}
                    >
                      {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 border border-slate-200 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none">
                      <button
                        type="button"
                        onClick={() => openChecklistModal(item, todayDayOfMonth)}
                        className="text-left group w-full cursor-pointer"
                      >
                        <div className="text-xs font-bold text-slate-900 group-hover:text-[#0B3D91] flex items-start gap-1">
                          <ClipboardCheck className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#0B3D91]" />
                          <span className="line-clamp-2">
                            {item.item}. {item.equipment}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                          {item.code} · รอบ {item.frequency}
                        </div>
                      </button>
                    </td>
                    <td className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-slate-700">{item.location}</td>
                    <td className="hidden sm:table-cell border border-slate-200 px-3 py-2 font-mono text-slate-600">
                      {item.code}
                    </td>
                    <td className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-slate-700">{item.floor}</td>
                    <td className="hidden sm:table-cell border border-slate-200 px-2 py-2 text-center">
                      <select
                        value={item.frequency}
                        onChange={(event) =>
                          onUpdatePmFrequency(item.id, event.target.value as PmFreqCode)
                        }
                        disabled={!canEditPmFrequency}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold disabled:opacity-60"
                      >
                        {PM_FREQUENCIES.map((frequency) => (
                          <option key={frequency} value={frequency}>
                            {frequency}
                          </option>
                        ))}
                      </select>
                    </td>
                    {Array.from({ length: 31 }, (_, index) => {
                      const day = index + 1;
                      const status = item.days[day] || '';
                      const checkedCount = item.checkedByDay?.[day]?.length || 0;
                      return (
                        <td key={day} className="border border-slate-200 p-1 text-center">
                          <button
                            type="button"
                            onClick={() => openChecklistModal(item, day)}
                            disabled={!canCheckPm}
                            title={`วันที่ ${day}: แตะเพื่อเปิด Checklist หรือเปลี่ยนสถานะ`}
                            className={`min-h-[38px] min-w-[38px] rounded-lg font-bold transition cursor-pointer ${
                              checkedCount > 0
                                ? 'bg-emerald-600 text-white'
                                : status
                                  ? 'bg-[#0B3D91] text-white'
                                  : 'bg-slate-100 text-slate-400 hover:bg-blue-50 hover:text-[#0B3D91]'
                            } disabled:opacity-50`}
                          >
                            {checkedCount > 0 ? '✓' : status || '-'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Fullscreen Matrix Modal */}
      {fullscreenOpen && items.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="แผน PM รายเดือนแบบเต็มจอ"
          className="fixed inset-0 z-40 bg-white flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-[#0B3D91] text-white shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">แผน PM รายเดือน · {departmentFilter}</div>
              <div className="text-[11px] text-blue-100">← ปัดซ้าย-ขวาเพื่อดูวันอื่น · แตะช่องวันที่เพื่อเปิด Checklist →</div>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25 shrink-0"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              ปิดเต็มจอ
            </button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-30 border border-slate-200 bg-slate-50 px-2 sm:px-3 py-2 text-left w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[200px] text-xs">
                    รายการ / อุปกรณ์
                  </th>
                  <th className="hidden sm:table-cell border border-slate-200 px-3 py-2 text-left">รหัส</th>
                  <th className="hidden sm:table-cell border border-slate-200 px-2 py-2 text-center">ความถี่</th>
                  {Array.from({ length: 31 }, (_, index) => (
                    <th
                      key={index}
                      className={`min-w-[42px] border border-slate-200 px-1.5 py-2 text-center ${
                        index + 1 === todayDayOfMonth ? 'bg-blue-100 text-[#0B3D91] font-extrabold' : ''
                      }`}
                    >
                      {index + 1}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="sticky left-0 z-10 border border-slate-200 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none">
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">
                        {item.item}. {item.equipment}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{item.code}</div>
                    </td>
                    <td className="hidden sm:table-cell border border-slate-200 px-3 py-2 font-mono text-slate-600">
                      {item.code}
                    </td>
                    <td className="hidden sm:table-cell border border-slate-200 px-2 py-2 text-center font-bold">
                      {item.frequency}
                    </td>
                    {Array.from({ length: 31 }, (_, index) => {
                      const day = index + 1;
                      const status = item.days[day] || '';
                      const checkedCount = item.checkedByDay?.[day]?.length || 0;
                      return (
                        <td key={day} className="border border-slate-200 p-1 text-center">
                          <button
                            type="button"
                            onClick={() => openChecklistModal(item, day)}
                            disabled={!canCheckPm}
                            className={`min-h-[38px] min-w-[38px] rounded-lg font-bold transition cursor-pointer ${
                              checkedCount > 0
                                ? 'bg-emerald-600 text-white'
                                : status
                                  ? 'bg-[#0B3D91] text-white'
                                  : 'bg-slate-100 text-slate-400 hover:bg-blue-50 hover:text-[#0B3D91]'
                            } disabled:opacity-50`}
                          >
                            {checkedCount > 0 ? '✓' : status || '-'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-500">
        สีน้ำเงิน = วางแผนตรวจตามรอบ (Y/M/Q/S/A) · สีเขียว (✓) = ติ๊ก Checklist เสร็จสิ้นแล้ว · แตะช่องวันที่ใดก็ได้เพื่อเปิด Checklist
      </p>

      {/* Interactive PM Checklist & Day Status Modal */}
      {selectedCell && activeItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div>
                <div className="text-[11px] font-bold text-[#0B3D91]">
                  {departmentFilter} · วันที่ {selectedCell.day} ของเดือน
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5">
                  {activeItem.equipment} ({activeItem.code})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeItem.location} · {activeItem.floor}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* Day Status Picker */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  สถานะช่องวันที่ {selectedCell.day}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PM_DAY_OPTIONS.map((opt) => (
                    <button
                      key={opt.code || 'empty'}
                      type="button"
                      onClick={() => setDraftStatus(opt.code)}
                      className={`min-h-[38px] rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                        draftStatus === opt.code
                          ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Checklist Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700">
                    รายการตรวจสอบ (Checklist)
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700">
                    ติ๊กแล้ว {(Number(draftChecked.length) || 0).toLocaleString('th-TH')} /{' '}
                    {(
                      Number((activeItem.checklistItems || DEFAULT_FALLBACK_CHECKLIST).length) || 0
                    ).toLocaleString('th-TH')}
                  </span>
                </div>
                <div className="space-y-2">
                  {(activeItem.checklistItems && activeItem.checklistItems.length > 0
                    ? activeItem.checklistItems
                    : DEFAULT_FALLBACK_CHECKLIST
                  ).map((step, idx) => {
                    const checked = draftChecked.includes(step);
                    return (
                      <label
                        key={idx}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                          checked
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleChecklistItem(step)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300"
                        />
                        <span className="leading-relaxed">{step}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  บันทึกหน้างาน / หมายเหตุ
                </label>
                <input
                  type="text"
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="เช่น ตรวจวัดแรงดันปกติ ไม่มีจุดรั่วซึม"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmChecklistModal}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                บันทึกผล PM วันที่ {selectedCell.day}
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
