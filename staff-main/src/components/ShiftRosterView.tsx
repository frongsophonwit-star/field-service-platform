import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CloudUpload,
  FileSpreadsheet,
  Filter,
  Link2,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  CompanyBranding,
  DepartmentConfig,
  Employee,
  ShiftRosterEntry,
  UserAccessRole,
  WorkShift,
} from '../types';
import {
  mapSheetToShiftRosterPreview,
  parseGoogleSheetsCsv,
  parseSpreadsheetFile,
  type ShiftRosterImportRow,
} from '../utils/spreadsheetImport';

interface ShiftRosterViewProps {
  employees: Employee[];
  departments: DepartmentConfig[];
  workShifts: WorkShift[];
  currentUserId?: string;
  currentUserName?: string;
  currentUserDepartment?: string;
  currentUserRole: UserAccessRole;
  authToken?: string | null;
  branding?: CompanyBranding;
  onToast?: (message: string) => void;
}

type CycleMode = '16-15' | '1-end';

interface ShiftBadgeSpec {
  code: string;
  label: string;
  bg: string;
  text: string;
  border: string;
}

const BUILTIN_SHIFT_CODES: ShiftBadgeSpec[] = [
  { code: 'M', label: 'กะเช้า (M)', bg: 'bg-sky-50', text: 'text-sky-800', border: 'border-sky-200' },
  { code: 'A1', label: 'กะบ่าย (A1)', bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200' },
  { code: 'B1', label: 'กะดึก (B1)', bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200' },
  { code: 'O', label: 'วันหยุด (O)', bg: 'bg-slate-100', text: 'text-slate-600', border: 'border-slate-300' },
  { code: 'SL', label: 'ลาป่วย (SL)', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  { code: 'AL', label: 'พักร้อน (AL)', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
];

const THAI_SHORT_DAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const THAI_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildCycleDates(year: number, monthIndex0: number, cycleMode: CycleMode): string[] {
  const dates: string[] = [];
  if (cycleMode === '1-end') {
    const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      dates.push(`${year}-${pad2(monthIndex0 + 1)}-${pad2(d)}`);
    }
    return dates;
  }
  // 16 of selected month -> 15 of next month
  const start = new Date(year, monthIndex0, 16);
  const end = new Date(year, monthIndex0 + 1, 15);
  const cursor = new Date(start.getTime());
  while (cursor <= end) {
    dates.push(`${cursor.getFullYear()}-${pad2(cursor.getMonth() + 1)}-${pad2(cursor.getDate())}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function getShiftStyle(code: string): ShiftBadgeSpec {
  const upper = code.trim().toUpperCase();
  const found = BUILTIN_SHIFT_CODES.find((c) => c.code === upper);
  if (found) return found;
  if (!upper) {
    return { code: '', label: '-', bg: 'bg-white', text: 'text-slate-400', border: 'border-slate-200' };
  }
  if (upper.startsWith('N') || upper.includes('NIGHT')) {
    return { code: upper, label: upper, bg: 'bg-indigo-50', text: 'text-indigo-800', border: 'border-indigo-200' };
  }
  if (upper.startsWith('D') || upper.includes('DAY')) {
    return { code: upper, label: upper, bg: 'bg-blue-50', text: 'text-[#0F244A]', border: 'border-blue-200' };
  }
  return { code: upper, label: upper, bg: 'bg-teal-50', text: 'text-teal-800', border: 'border-teal-200' };
}

export const ShiftRosterView: React.FC<ShiftRosterViewProps> = ({
  employees,
  departments,
  workShifts,
  currentUserId,
  currentUserName,
  currentUserDepartment,
  currentUserRole,
  authToken,
  branding,
  onToast,
}) => {
  const today = useMemo(() => new Date(), []);
  const [year, setYear] = useState<number>(today.getFullYear());
  const [month, setMonth] = useState<number>(today.getMonth()); // 0..11
  const [cycleMode, setCycleMode] = useState<CycleMode>('16-15');
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');

  const myEmployee = useMemo(() => {
    const uid = (currentUserId || '').trim().toLowerCase();
    const uname = (currentUserName || '').trim().toLowerCase();
    return employees.find(
      (e) =>
        (uid && (e.userId?.toLowerCase() === uid || e.id.toLowerCase() === uid)) ||
        (uname && e.name.trim().toLowerCase() === uname)
    );
  }, [employees, currentUserId, currentUserName]);

  const isAdmin = currentUserRole === 'Admin';
  const isDeptHead = currentUserRole === 'Dept Head';
  const myDeptName = currentUserDepartment || myEmployee?.department || '';

  const [selectedDept, setSelectedDept] = useState<string>(() => {
    if (isDeptHead && myDeptName) return myDeptName;
    return 'ALL';
  });

  useEffect(() => {
    if (isDeptHead && myDeptName && selectedDept === 'ALL') {
      setSelectedDept(myDeptName);
    }
  }, [isDeptHead, myDeptName, selectedDept]);

  const canEditDept = useCallback(
    (deptName: string): boolean => {
      if (isAdmin) return true;
      if (isDeptHead && myDeptName) {
        return deptName.trim().toLowerCase() === myDeptName.trim().toLowerCase();
      }
      return false;
    },
    [isAdmin, isDeptHead, myDeptName]
  );

  const dates = useMemo(() => buildCycleDates(year, month, cycleMode), [year, month, cycleMode]);
  const startDate = dates[0] || '';
  const endDate = dates[dates.length - 1] || '';

  const allShiftSpecs = useMemo(() => {
    const list: ShiftBadgeSpec[] = [...BUILTIN_SHIFT_CODES];
    const seen = new Set(list.map((x) => x.code));
    for (const s of workShifts || []) {
      const code = String(s.code || '').trim().toUpperCase();
      if (code && !seen.has(code)) {
        seen.add(code);
        list.push({
          code,
          label: `${s.name} (${code})`,
          bg: s.isOvernight ? 'bg-indigo-50' : 'bg-blue-50',
          text: s.isOvernight ? 'text-indigo-800' : 'text-[#0F244A]',
          border: s.isOvernight ? 'border-indigo-200' : 'border-blue-200',
        });
      }
    }
    return list;
  }, [workShifts]);

  const [activeBrush, setActiveBrush] = useState<string>('M');
  const [rosterMap, setRosterMap] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Import modal states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [importingBusy, setImportingBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    sourceName: string;
    rows: ShiftRosterImportRow[];
    warnings: string[];
  } | null>(null);

  const deptOptions = useMemo(() => {
    const names = new Set<string>();
    for (const d of departments) if (d.name) names.add(d.name);
    for (const e of employees) if (e.department) names.add(e.department);
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'th'));
  }, [departments, employees]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of employees) {
      if (e.branch && e.branch.trim()) set.add(e.branch.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [employees]);

  const visibleEmployees = useMemo(() => {
    return employees.filter((e) => {
      if (selectedDept !== 'ALL' && e.department.trim().toLowerCase() !== selectedDept.trim().toLowerCase()) {
        return false;
      }
      if (selectedBranch !== 'ALL' && (e.branch || '').trim().toLowerCase() !== selectedBranch.trim().toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [employees, selectedDept, selectedBranch]);

  const cacheKey = `galaxy_shift_rosters_${startDate}_${endDate}`;

  const loadRosters = useCallback(async () => {
    if (!startDate || !endDate) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({
        startDate,
        endDate,
      });
      if (selectedDept !== 'ALL') params.set('department', selectedDept);
      if (selectedBranch !== 'ALL') params.set('branch', selectedBranch);

      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(`/api/shift-rosters?${params.toString()}`, { headers });
      if (!res.ok) throw new Error('ไม่สามารถโหลดตารางกะจากเซิร์ฟเวอร์ได้');
      const data = (await res.json()) as { items?: ShiftRosterEntry[] };
      const map: Record<string, string> = {};
      for (const item of data.items || []) {
        map[`${item.employeeId}__${item.workDate}`] = item.shiftCode;
      }
      setRosterMap(map);
      setDirtyKeys(new Set());
      try {
        localStorage.setItem(cacheKey, JSON.stringify(map));
      } catch {
        // ignore storage quota
      }
    } catch (err) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setRosterMap(JSON.parse(cached) as Record<string, string>);
        }
      } catch {
        // ignore
      }
      setErrorMsg(err instanceof Error ? err.message : 'โหลดตารางกะไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [authToken, cacheKey, endDate, selectedBranch, selectedDept, startDate]);

  useEffect(() => {
    void loadRosters();
  }, [loadRosters]);

  const setCellShift = (emp: Employee, workDate: string, code: string) => {
    if (!canEditDept(emp.department)) return;
    const key = `${emp.id}__${workDate}`;
    const cleaned = code.trim().toUpperCase().slice(0, 12);
    setRosterMap((prev) => ({ ...prev, [key]: cleaned }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const cycleCellShift = (emp: Employee, workDate: string) => {
    if (!canEditDept(emp.department)) return;
    const key = `${emp.id}__${workDate}`;
    const current = (rosterMap[key] || '').trim().toUpperCase();
    if (activeBrush === '__CLEAR__') {
      setCellShift(emp, workDate, '');
      return;
    }
    if (current === activeBrush) {
      // Toggle off to 'O' or empty on second click
      const nextCode = activeBrush === 'O' ? '' : 'O';
      setCellShift(emp, workDate, nextCode);
    } else {
      setCellShift(emp, workDate, activeBrush);
    }
  };

  const handleFillDefaultForMonth = () => {
    const editableEmps = visibleEmployees.filter((e) => canEditDept(e.department));
    if (editableEmps.length === 0) {
      setErrorMsg('ไม่มีพนักงานในแผนกที่คุณมีสิทธิ์จัดตารางกะ');
      return;
    }
    const shiftById = new Map<string, WorkShift>();
    for (const ws of workShifts) shiftById.set(ws.id, ws);
    const deptByName = new Map<string, DepartmentConfig>();
    for (const d of departments) deptByName.set(d.name.trim().toLowerCase(), d);

    const nextMap = { ...rosterMap };
    const nextDirty = new Set(dirtyKeys);
    let filled = 0;

    for (const emp of editableEmps) {
      const deptCfg = deptByName.get(emp.department.trim().toLowerCase());
      const shiftId = emp.shiftId || deptCfg?.defaultShiftId || 'SHIFT-DAY';
      const shiftObj = shiftById.get(shiftId);
      const defaultCode = (shiftObj?.code || 'M').toUpperCase();

      for (const workDate of dates) {
        const key = `${emp.id}__${workDate}`;
        if (nextMap[key]) continue; // preserve existing cell
        const dow = new Date(`${workDate}T00:00:00`).getDay();
        const code = dow === 0 ? 'O' : defaultCode;
        nextMap[key] = code;
        nextDirty.add(key);
        filled += 1;
      }
    }

    setRosterMap(nextMap);
    setDirtyKeys(nextDirty);
    setStatusMsg(`เติมกะเริ่มต้นอัตโนมัติให้ช่องว่างแล้ว ${filled} ช่อง (กด "บันทึกตารางกะ" เพื่อยืนยัน)`);
  };

  const handleSaveToCloud = async (overrideItems?: ShiftRosterImportRow[]) => {
    const itemsToSave: Array<{
      department: string;
      branch?: string;
      employeeId: string;
      employeeName: string;
      workDate: string;
      shiftCode: string;
    }> = [];

    if (overrideItems && overrideItems.length > 0) {
      for (const row of overrideItems) {
        if (!canEditDept(row.department)) continue;
        itemsToSave.push(row);
      }
    } else {
      const empById = new Map<string, Employee>();
      for (const e of employees) empById.set(e.id, e);
      const keys = dirtyKeys.size > 0 ? Array.from(dirtyKeys) : Object.keys(rosterMap);
      for (const key of keys) {
        const [employeeId, workDate] = key.split('__');
        if (!employeeId || !workDate) continue;
        const emp = empById.get(employeeId);
        if (!emp || !canEditDept(emp.department)) continue;
        itemsToSave.push({
          department: emp.department,
          branch: emp.branch,
          employeeId: emp.id,
          employeeName: emp.name,
          workDate,
          shiftCode: (rosterMap[key] || '').trim().toUpperCase(),
        });
      }
    }

    if (itemsToSave.length === 0) {
      setStatusMsg('ยังไม่มีรายการเปลี่ยนแปลงที่ต้องบันทึก');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/shift-rosters', {
        method: 'POST',
        headers,
        body: JSON.stringify({ items: itemsToSave }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; upserted?: number; gasSynced?: boolean };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'บันทึกตารางกะไม่สำเร็จ');
      }
      setDirtyKeys(new Set());
      const msg = `บันทึกตารางกะรายเดือนสำเร็จ ${data.upserted ?? itemsToSave.length} ช่อง${
        data.gasSynced ? ' และซิงก์ขึ้น Google Sheets แล้ว' : ''
      }`;
      setStatusMsg(msg);
      onToast?.(msg);
      if (overrideItems) {
        setShowImportModal(false);
        setImportPreview(null);
        await loadRosters();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บันทึกตารางกะไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setImportingBusy(true);
    setImportError(null);
    setImportPreview(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const defaultMonthKey = `${year}-${pad2(month + 1)}`;
      const rows = mapSheetToShiftRosterPreview(parsed, {
        employees,
        defaultMonthKey,
        cycleMode: cycleMode === '16-15' ? 'cycle_16_15' : 'cycle_1_end',
        defaultDepartment: selectedDept !== 'ALL' ? selectedDept : myDeptName || 'ฝ่ายอาคาร',
      });
      const warnings = Array.from(new Set(rows.map((r) => r.warning).filter((w): w is string => Boolean(w))));
      if (rows.length === 0) {
        throw new Error(warnings[0] || 'ไม่พบข้อมูลกะงานที่นำเข้าได้ในไฟล์นี้');
      }
      setImportPreview({
        sourceName: parsed.sourceName || file.name,
        rows,
        warnings,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'อ่านไฟล์ไม่สำเร็จ');
    } finally {
      setImportingBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFetchGoogleSheet = async () => {
    const trimmed = googleSheetUrl.trim();
    if (!trimmed) {
      setImportError('กรุณาวางลิงก์ Google Sheets ก่อน');
      return;
    }
    setImportingBusy(true);
    setImportError(null);
    setImportPreview(null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch('/api/import/google-sheet', {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json()) as { ok?: boolean; csv?: string; error?: string };
      if (!res.ok || !data.ok || !data.csv) {
        throw new Error(data.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ');
      }
      const parsed = parseGoogleSheetsCsv(data.csv);
      const defaultMonthKey = `${year}-${pad2(month + 1)}`;
      const rows = mapSheetToShiftRosterPreview(parsed, {
        employees,
        defaultMonthKey,
        cycleMode: cycleMode === '16-15' ? 'cycle_16_15' : 'cycle_1_end',
        defaultDepartment: selectedDept !== 'ALL' ? selectedDept : myDeptName || 'ฝ่ายอาคาร',
      });
      const warnings = Array.from(new Set(rows.map((r) => r.warning).filter((w): w is string => Boolean(w))));
      if (rows.length === 0) {
        throw new Error(warnings[0] || 'ไม่พบข้อมูลกะงานในชีต Google Sheets นี้');
      }
      setImportPreview({
        sourceName: 'Google Sheets (ออนไลน์)',
        rows,
        warnings,
      });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'ไม่สามารถนำเข้าจาก Google Sheets ได้');
    } finally {
      setImportingBusy(false);
    }
  };

  const cycleLabel = useMemo(() => {
    if (cycleMode === '1-end') {
      return `1 – ${new Date(year, month + 1, 0).getDate()} ${THAI_MONTHS[month]} ${year + 543}`;
    }
    const nextDate = new Date(year, month + 1, 15);
    return `16 ${THAI_MONTHS[month]} ${year + 543} – 15 ${THAI_MONTHS[nextDate.getMonth()]} ${nextDate.getFullYear() + 543}`;
  }, [cycleMode, month, year]);

  const canEditCurrentView =
    isAdmin || (isDeptHead && (selectedDept === 'ALL' || canEditDept(selectedDept)));

  return (
    <div className="space-y-4">
      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 8mm; }
          .no-print { display: none !important; }
          .print-roster-table { font-size: 9px !important; }
        }
      `}</style>

      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#0F244A] flex items-center gap-2">
              <Calendar className="w-5 h-5 text-blue-600" />
              ตารางกะพนักงานรายเดือน (Shift Rosters)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              รอบวันที่: <span className="font-semibold text-slate-700">{cycleLabel}</span>
              {!canEditCurrentView && (
                <span className="ml-2 inline-flex items-center gap-1 text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md font-semibold">
                  <Lock className="w-3 h-3" /> โหมดดูอย่างเดียว (Read-Only)
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEditCurrentView && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowImportModal(true);
                    setImportError(null);
                    setImportPreview(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  นำเข้า Excel / CSV / Sheets
                </button>
                <button
                  type="button"
                  onClick={handleFillDefaultForMonth}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-blue-50 text-[#0F244A] border border-blue-200 hover:bg-blue-100 transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  เติมกะเริ่มต้นทั้งเดือน
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToCloud()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 shadow-sm transition-colors"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  บันทึกตารางกะ {dirtyKeys.size > 0 ? `(${dirtyKeys.size})` : ''}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200 transition-colors"
            >
              <Printer className="w-4 h-4" />
              พิมพ์ A4 แนวนอน
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadRosters()}
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              title="รีเฟรชข้อมูล"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">รูปแบบรอบเดือน</label>
            <div className="grid grid-cols-2 gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCycleMode('16-15')}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors ${
                  cycleMode === '16-15' ? 'bg-white text-[#0F244A] shadow-xs' : 'text-slate-600'
                }`}
              >
                16 – 15
              </button>
              <button
                type="button"
                onClick={() => setCycleMode('1-end')}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors ${
                  cycleMode === '1-end' ? 'bg-white text-[#0F244A] shadow-xs' : 'text-slate-600'
                }`}
              >
                1 – สิ้นเดือน
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">เดือน</label>
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-blue-500 outline-none"
            >
              {THAI_MONTHS.map((mName, idx) => (
                <option key={mName} value={idx}>
                  {mName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">ปี (พ.ศ.)</label>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-blue-500 outline-none"
            >
              {[today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1].map((y) => (
                <option key={y} value={y}>
                  {y + 543} ({y})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1 flex items-center gap-1">
              <Filter className="w-3 h-3" /> แผนก
            </label>
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-blue-500 outline-none"
            >
              <option value="ALL">ทุกแผนก ({employees.length} คน)</option>
              {deptOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">สาขา / พื้นที่</label>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-blue-500 outline-none"
            >
              <option value="ALL">ทุกสาขา</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Shift Brush Palette */}
        {canEditCurrentView && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-500 mr-1">เลือกรหัสกะแล้วคลิกช่องในตาราง:</span>
            {allShiftSpecs.map((spec) => {
              const active = activeBrush === spec.code;
              return (
                <button
                  key={spec.code}
                  type="button"
                  onClick={() => setActiveBrush(spec.code)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${spec.bg} ${spec.text} ${
                    active ? 'ring-2 ring-[#0F244A] border-blue-600 scale-[1.03]' : spec.border
                  }`}
                >
                  {spec.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setActiveBrush('__CLEAR__')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-all bg-white text-slate-500 ${
                activeBrush === '__CLEAR__' ? 'ring-2 ring-rose-500 border-rose-500 text-rose-700' : 'border-slate-200'
              }`}
            >
              ล้างช่อง
            </button>
          </div>
        )}

        {statusMsg && (
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Print Header (visible on print only) */}
      <div className="hidden print:block mb-2">
        <div className="flex items-center justify-between border-b-2 border-blue-600 pb-1.5">
          <div>
            <div className="text-sm font-bold text-[#0F244A]">{branding?.companyName || 'TechFlow Service'}</div>
            <div className="text-[10px] text-slate-600">
              ตารางกะพนักงานรายเดือน · รอบ {cycleLabel}
              {selectedDept !== 'ALL' ? ` · แผนก: ${selectedDept}` : ''}
              {selectedBranch !== 'ALL' ? ` · สาขา: ${selectedBranch}` : ''}
            </div>
          </div>
          <div className="text-[10px] text-slate-500">
            รหัสกะ: M=เช้า · A1=บ่าย · B1=ดึก · O=หยุด · SL=ลาป่วย · AL=พักร้อน
          </div>
        </div>
      </div>

      {/* Roster Grid Table */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs print-roster-table">
            <thead>
              <tr className="bg-blue-600 text-white">
                <th className="sticky left-0 z-20 bg-blue-600 text-left px-3 py-2.5 min-w-[180px] border-r border-blue-800">
                  พนักงาน / แผนก
                </th>
                {dates.map((iso) => {
                  const dt = new Date(`${iso}T00:00:00`);
                  const dow = dt.getDay();
                  const dayNum = dt.getDate();
                  const isWeekend = dow === 0 || dow === 6;
                  return (
                    <th
                      key={iso}
                      className={`px-1 py-2 text-center min-w-[38px] border-r border-blue-800/60 ${
                        isWeekend ? 'bg-[#1D4ED8]' : ''
                      }`}
                    >
                      <div className="text-[10px] font-medium opacity-85">{THAI_SHORT_DAYS[dow]}</div>
                      <div className="font-bold text-xs">{dayNum}</div>
                    </th>
                  );
                })}
                <th className="px-2 py-2 text-center min-w-[54px] bg-[#092F73]">วันทำงาน</th>
              </tr>
            </thead>
            <tbody>
              {visibleEmployees.length === 0 ? (
                <tr>
                  <td colSpan={dates.length + 2} className="text-center py-10 text-slate-400">
                    ไม่พบพนักงานตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                visibleEmployees.map((emp) => {
                  const editable = canEditDept(emp.department);
                  let workDayCount = 0;
                  for (const d of dates) {
                    const code = (rosterMap[`${emp.id}__${d}`] || '').trim().toUpperCase();
                    if (code && code !== 'O' && code !== 'SL' && code !== 'AL') workDayCount += 1;
                  }
                  return (
                    <tr key={emp.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-slate-200">
                        <div className="font-bold text-slate-800 truncate max-w-[170px]">{emp.name}</div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[170px]">
                          {emp.code} · {emp.department}
                          {emp.branch ? ` (${emp.branch})` : ''}
                        </div>
                      </td>
                      {dates.map((iso) => {
                        const key = `${emp.id}__${iso}`;
                        const code = (rosterMap[key] || '').trim().toUpperCase();
                        const style = getShiftStyle(code);
                        const isDirty = dirtyKeys.has(key);
                        const dt = new Date(`${iso}T00:00:00`);
                        const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;

                        return (
                          <td
                            key={iso}
                            className={`p-0.5 text-center border-r border-slate-100 ${
                              isWeekend ? 'bg-slate-50/70' : ''
                            }`}
                          >
                            {editable ? (
                              <input
                                type="text"
                                value={code}
                                maxLength={8}
                                onClick={() => cycleCellShift(emp, iso)}
                                onChange={(e) => setCellShift(emp, iso, e.target.value)}
                                title={`${emp.name} (${iso}) — คลิกเพื่อใส่ ${activeBrush} หรือพิมพ์รหัสกะเอง`}
                                className={`w-9 h-8 text-center rounded-md border text-[11px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] ${
                                  style.bg
                                } ${style.text} ${style.border} ${isDirty ? 'ring-1 ring-amber-400' : ''}`}
                              />
                            ) : (
                              <span
                                className={`inline-flex items-center justify-center w-9 h-8 rounded-md border text-[11px] font-bold ${style.bg} ${style.text} ${style.border}`}
                              >
                                {code || '-'}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2 text-center font-bold text-[#0F244A] bg-[#F4F7FB]">
                        {workDayCount}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Import Excel / CSV / Google Sheets Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-[#09152B]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-[#F4F7FB]">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                <div>
                  <h4 className="text-sm font-bold text-[#0F244A]">
                    นำเข้าตารางกะจาก Excel / CSV / Google Sheets
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    รองรับไฟล์ .xlsx, .xls, .csv หรือวางลิงก์ Google Sheets (ตั้งแชร์แบบดูได้ทุกคน) พร้อมตรวจสอบตัวอย่างก่อนบันทึก
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Upload Excel/CSV */}
                <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-[#F4F7FB] flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-blue-600" /> อัปโหลดไฟล์ Excel / CSV
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      รองรับทั้งตารางแนวนอน (คอลัมน์วันที่ 1–31 หรือ YYYY-MM-DD) และตารางแนวตั้ง (รหัสพนักงาน, วันที่, รหัสกะ)
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleFileSelected(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={importingBusy}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {importingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    เลือกไฟล์ .xlsx / .xls / .csv
                  </button>
                </div>

                {/* Google Sheets Link */}
                <div className="border border-slate-200 rounded-xl p-4 bg-white flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-emerald-700" /> ดึงจากลิงก์ Google Sheets
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      วางลิงก์ https://docs.google.com/spreadsheets/d/... (เปิดสิทธิ์ดูอย่างเดียว)
                    </p>
                  </div>
                  <div className="flex gap-1.5 mt-2">
                    <input
                      type="url"
                      value={googleSheetUrl}
                      onChange={(e) => setGoogleSheetUrl(e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="flex-1 min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 outline-none"
                    />
                    <button
                      type="button"
                      disabled={importingBusy}
                      onClick={() => void handleFetchGoogleSheet()}
                      className="px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 shrink-0"
                    >
                      ดึงตัวอย่าง
                    </button>
                  </div>
                </div>
              </div>

              {importError && (
                <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                  {importError}
                </div>
              )}

              {importPreview && (
                <div className="space-y-2.5 border border-emerald-200 rounded-xl p-4 bg-emerald-50/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-900">
                      ตัวอย่างข้อมูลก่อนบันทึก: {importPreview.sourceName} (พบ {importPreview.rows.length} ช่องกะงาน)
                    </div>
                    <span className="text-[11px] text-emerald-700 font-semibold">
                      แสดงตัวอย่าง 30 รายการแรก
                    </span>
                  </div>

                  {importPreview.warnings.length > 0 && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-0.5">
                      {importPreview.warnings.slice(0, 5).map((w, idx) => (
                        <div key={idx}>• {w}</div>
                      ))}
                    </div>
                  )}

                  <div className="max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700 sticky top-0">
                        <tr>
                          <th className="text-left px-2.5 py-1.5">รหัสพนักงาน</th>
                          <th className="text-left px-2.5 py-1.5">ชื่อพนักงาน</th>
                          <th className="text-left px-2.5 py-1.5">แผนก</th>
                          <th className="text-left px-2.5 py-1.5">วันที่</th>
                          <th className="text-center px-2.5 py-1.5">รหัสกะ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.rows.slice(0, 30).map((row, idx) => {
                          const style = getShiftStyle(row.shiftCode);
                          return (
                            <tr key={`${row.employeeId}-${row.workDate}-${idx}`} className="border-t border-slate-100">
                              <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-600">{row.employeeId}</td>
                              <td className="px-2.5 py-1.5 font-semibold text-slate-800">{row.employeeName}</td>
                              <td className="px-2.5 py-1.5 text-slate-600">{row.department}</td>
                              <td className="px-2.5 py-1.5 font-mono text-[11px]">{row.workDate}</td>
                              <td className="px-2.5 py-1.5 text-center">
                                <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${style.bg} ${style.text} ${style.border}`}>
                                  {row.shiftCode}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="button"
                disabled={!importPreview || importPreview.rows.length === 0 || saving}
                onClick={() => importPreview && void handleSaveToCloud(importPreview.rows)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
                ยืนยันบันทึก {importPreview ? `(${importPreview.rows.length} ช่อง)` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
