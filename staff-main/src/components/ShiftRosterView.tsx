import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  FileSpreadsheet,
  Filter,
  LayoutGrid,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Printer,
  RefreshCw,
  Save,
  Sparkles,
  Table2,
  Upload,
  WifiOff,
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
import { createCoreDataAdapter } from '../services/coreDataAdapter';
import { isLocalFallbackAuthToken } from '../utils/pinSecurity';
import {
  safeFetchJson,
  SYNC_STATUS_BADGE_LABELS,
  type SyncDeliveryMode,
} from '../utils/safeHttp';
import { safeStorageGet, safeStorageSet } from '../utils/safeStorage';
import {
  buildUnifiedImportPreview,
  downloadUnifiedCsvTemplate,
  fetchGoogleSheetsCsvWithMeta,
  mapSheetToShiftRosterPreview,
  parseGoogleSheetsCsv,
  parseSpreadsheetFile,
  type ShiftRosterImportRow,
} from '../utils/spreadsheetImporter';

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
    return { code: upper, label: upper, bg: 'bg-blue-50', text: 'text-[#0B3D91]', border: 'border-blue-200' };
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
          text: s.isOvernight ? 'text-indigo-800' : 'text-[#0B3D91]',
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
  const [syncMode, setSyncMode] = useState<SyncDeliveryMode>(() =>
    !authToken || isLocalFallbackAuthToken(authToken) ? 'LOCAL_DEVICE_ONLY' : 'SERVER_SYNCED'
  );

  // Mobile-first view toggle + fullscreen modal
  const [viewMode, setViewMode] = useState<'card' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [cardGroupBy, setCardGroupBy] = useState<'date' | 'employee'>('date');
  const [selectedCardDate, setSelectedCardDate] = useState<string>('');
  const [selectedCardEmpId, setSelectedCardEmpId] = useState<string>('');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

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
    validCount: number;
    errorCount: number;
    sheetCount: number;
    mismatchMessage?: string;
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

  useEffect(() => {
    if (dates.length === 0) return;
    setSelectedCardDate((prev) => {
      if (prev && dates.includes(prev)) return prev;
      const todayIso = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
      return dates.includes(todayIso) ? todayIso : dates[0];
    });
  }, [dates, today]);

  useEffect(() => {
    if (visibleEmployees.length === 0) {
      setSelectedCardEmpId('');
      return;
    }
    setSelectedCardEmpId((prev) =>
      prev && visibleEmployees.some((e) => e.id === prev) ? prev : visibleEmployees[0].id
    );
  }, [visibleEmployees]);

  const readNormalizedCachedMap = useCallback((): Record<string, string> => {
    const cached = safeStorageGet<Record<string, string> | null>(cacheKey, null);
    if (!cached || typeof cached !== 'object') return {};
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(cached)) {
      const normalizedKey = k.includes('|') && !k.includes('__') ? k.replace('|', '__') : k;
      normalized[normalizedKey] = String(v || '');
    }
    return normalized;
  }, [cacheKey]);

  const loadRosters = useCallback(async () => {
    if (!startDate || !endDate) return;
    setLoading(true);
    setErrorMsg(null);
    const localOnly =
      !authToken ||
      isLocalFallbackAuthToken(authToken) ||
      (typeof navigator !== 'undefined' && navigator.onLine === false);

    if (localOnly) {
      setRosterMap(readNormalizedCachedMap());
      setDirtyKeys(new Set());
      setSyncMode('LOCAL_DEVICE_ONLY');
      setLoading(false);
      return;
    }

    try {
      const params = new URLSearchParams({
        startDate,
        endDate,
      });
      if (selectedDept !== 'ALL') params.set('department', selectedDept);
      if (selectedBranch !== 'ALL') params.set('branch', selectedBranch);

      const headers: Record<string, string> = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await safeFetchJson<{ items?: ShiftRosterEntry[] }>(
        `/api/shift-rosters?${params.toString()}`,
        { headers }
      );
      if (!res.ok || !res.data) {
        if (res.isNonJson || res.shouldFallbackLocal || res.isNetworkError || res.timedOut) {
          setRosterMap(readNormalizedCachedMap());
          setSyncMode('LOCAL_DEVICE_ONLY');
          setErrorMsg(null);
          return;
        }
        throw new Error(res.error || 'ไม่สามารถโหลดตารางกะจากเซิร์ฟเวอร์ได้');
      }
      const map: Record<string, string> = {};
      for (const item of res.data.items || []) {
        map[`${item.employeeId}__${item.workDate}`] = item.shiftCode;
      }
      setRosterMap(map);
      setDirtyKeys(new Set());
      setSyncMode('SERVER_SYNCED');
      safeStorageSet(cacheKey, map);
    } catch (err) {
      setRosterMap(readNormalizedCachedMap());
      setSyncMode('LOCAL_DEVICE_ONLY');
      const msg = err instanceof Error ? err.message : 'โหลดตารางกะไม่สำเร็จ';
      if (!/ไม่ใช่ JSON|text\/html/i.test(msg)) {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, cacheKey, endDate, readNormalizedCachedMap, selectedBranch, selectedDept, startDate]);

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
      const adapter = createCoreDataAdapter({ authToken: authToken || '' });
      const normalizedRows: ShiftRosterImportRow[] = itemsToSave.map((item) => ({
        employeeId: item.employeeId,
        employeeName: item.employeeName,
        department: item.department,
        branch: item.branch,
        workDate: item.workDate,
        shiftCode: item.shiftCode,
        valid: Boolean(item.employeeId && item.workDate),
      }));
      const result = await adapter.saveShiftRosterBatch(
        normalizedRows,
        {
          id: currentUserId || 'STAFF',
          name: currentUserName || 'เจ้าหน้าที่',
          role: currentUserRole,
        },
        { storageCacheKey: cacheKey }
      );
      setDirtyKeys(new Set());
      setSyncMode(result.mode);
      if (result.mode === 'LOCAL_DEVICE_ONLY') {
        setRosterMap((prev) => {
          const next = { ...prev };
          for (const item of normalizedRows) {
            next[`${item.employeeId}__${item.workDate}`] = item.shiftCode;
          }
          safeStorageSet(cacheKey, next);
          return next;
        });
      }
      const dedupText = result.deduplicatedCount
        ? ` (ข้ามซ้ำ ${(Number(result.deduplicatedCount) || 0).toLocaleString('th-TH')})`
        : '';
      const msg = `บันทึกตารางกะรายเดือนสำเร็จ ${(Number(result.upsertedCount) || 0).toLocaleString('th-TH')} ช่อง${dedupText} [${result.syncLabel}]${
        result.gasSynced ? ' และซิงก์ขึ้น Google Sheets แล้ว' : ''
      }`;
      setStatusMsg(msg);
      onToast?.(msg);
      if (overrideItems) {
        setShowImportModal(false);
        setImportPreview(null);
        if (result.mode === 'SERVER_SYNCED') {
          await loadRosters();
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกตารางกะไม่สำเร็จ';
      if (/ไม่ใช่ JSON|text\/html|content-type/i.test(msg) || isLocalFallbackAuthToken(authToken)) {
        setRosterMap((prev) => {
          const next = { ...prev };
          for (const item of itemsToSave) {
            next[`${item.employeeId}__${item.workDate}`] = item.shiftCode;
          }
          safeStorageSet(cacheKey, next);
          return next;
        });
        setDirtyKeys(new Set());
        setSyncMode('LOCAL_DEVICE_ONLY');
        const fallbackMsg = `บันทึกตารางกะลงเครื่องสำเร็จ ${(Number(itemsToSave.length) || 0).toLocaleString('th-TH')} ช่อง [${SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY}]`;
        setStatusMsg(fallbackMsg);
        onToast?.(fallbackMsg);
      } else {
        setErrorMsg(msg);
      }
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
      const summary = buildUnifiedImportPreview({
        sheet: parsed,
        expectedCategory: 'shift_roster',
        items: rows,
      });
      if (summary.items.length === 0) {
        throw new Error(summary.warnings[0] || summary.errors[0] || 'ไม่พบข้อมูลกะงานที่นำเข้าได้ในไฟล์นี้');
      }
      setImportPreview({
        sourceName: summary.sourceName,
        rows: summary.items,
        warnings: summary.warnings,
        validCount: summary.validCount,
        errorCount: summary.errorCount,
        sheetCount: summary.sheetCount,
        mismatchMessage: summary.mismatchMessage,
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
      const fetched = await fetchGoogleSheetsCsvWithMeta(trimmed, {
        proxyEndpoint: authToken ? '/api/import/google-sheet' : undefined,
        authToken: authToken || undefined,
      });
      const parsed = parseGoogleSheetsCsv(fetched.csvText, 'Google Sheets (ออนไลน์)');
      const defaultMonthKey = `${year}-${pad2(month + 1)}`;
      const rows = mapSheetToShiftRosterPreview(parsed, {
        employees,
        defaultMonthKey,
        cycleMode: cycleMode === '16-15' ? 'cycle_16_15' : 'cycle_1_end',
        defaultDepartment: selectedDept !== 'ALL' ? selectedDept : myDeptName || 'ฝ่ายอาคาร',
      });
      const summary = buildUnifiedImportPreview({
        sheet: parsed,
        expectedCategory: 'shift_roster',
        items: rows,
      });
      if (summary.items.length === 0) {
        throw new Error(summary.warnings[0] || summary.errors[0] || 'ไม่พบข้อมูลกะงานในชีต Google Sheets นี้');
      }
      setImportPreview({
        sourceName: summary.sourceName,
        rows: summary.items,
        warnings: summary.warnings,
        validCount: summary.validCount,
        errorCount: summary.errorCount,
        sheetCount: summary.sheetCount,
        mismatchMessage: summary.mismatchMessage,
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
            <h3 className="text-base font-bold text-[#0B3D91] flex flex-wrap items-center gap-2">
              <Calendar className="w-5 h-5 text-[#1565C0]" />
              ตารางกะพนักงานรายเดือน (Shift Rosters)
              {syncMode === 'LOCAL_DEVICE_ONLY' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                  <WifiOff className="w-3 h-3" />
                  {SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  <CheckCircle2 className="w-3 h-3" />
                  {SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED}
                </span>
              )}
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
            {/* Mobile / Full Table View Mode Toggle + Fullscreen */}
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
                <LayoutGrid className="w-3.5 h-3.5" />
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
                <Table2 className="w-3.5 h-3.5" />
                โหมดตารางเต็ม
              </button>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 hover:bg-indigo-100 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              ขยายเต็มจอ
            </button>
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
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-blue-50 text-[#0B3D91] border border-blue-200 hover:bg-blue-100 transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  เติมกะเริ่มต้นทั้งเดือน
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToCloud()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-60 shadow-sm transition-colors"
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
                  cycleMode === '16-15' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
                }`}
              >
                16 – 15
              </button>
              <button
                type="button"
                onClick={() => setCycleMode('1-end')}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors ${
                  cycleMode === '1-end' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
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
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#1565C0] outline-none"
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
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#1565C0] outline-none"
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
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#1565C0] outline-none"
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
              className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-semibold text-slate-800 focus:bg-white focus:border-[#1565C0] outline-none"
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
                    active ? 'ring-2 ring-[#0B3D91] border-[#0B3D91] scale-[1.03]' : spec.border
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
        <div className="flex items-center justify-between border-b-2 border-[#0B3D91] pb-1.5">
          <div>
            <div className="text-sm font-bold text-[#0B3D91]">{branding?.companyName || 'TechFlow Service'}</div>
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

      {/* Mobile Card View */}
      {viewMode === 'card' && (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-3.5 space-y-3 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setCardGroupBy('date')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'date' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
                }`}
              >
                ดูตามวัน
              </button>
              <button
                type="button"
                onClick={() => setCardGroupBy('employee')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'employee' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
                }`}
              >
                ดูตามรายชื่อพนักงาน
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              แตะเปลี่ยนกะได้เต็มจอโดยไม่ต้องปัดซ้าย-ขวา
            </span>
          </div>

          {visibleEmployees.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              ไม่พบพนักงานตามเงื่อนไขที่เลือก
            </div>
          ) : cardGroupBy === 'date' ? (
            <div className="space-y-3">
              {/* Date Picker Strip */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const idx = dates.indexOf(selectedCardDate);
                    if (idx > 0) setSelectedCardDate(dates[idx - 1]);
                  }}
                  disabled={dates.indexOf(selectedCardDate) <= 0}
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                  aria-label="วันก่อนหน้า"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                  value={selectedCardDate}
                  onChange={(e) => setSelectedCardDate(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-bold text-[#0B3D91] focus:bg-white focus:border-[#1565C0] outline-none"
                >
                  {dates.map((iso) => {
                    const dt = new Date(`${iso}T00:00:00`);
                    return (
                      <option key={iso} value={iso}>
                        วัน{THAI_SHORT_DAYS[dt.getDay()]}ที่ {dt.getDate()} {THAI_MONTHS[dt.getMonth()]} ({iso})
                      </option>
                    );
                  })}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const idx = dates.indexOf(selectedCardDate);
                    if (idx >= 0 && idx < dates.length - 1) setSelectedCardDate(dates[idx + 1]);
                  }}
                  disabled={dates.indexOf(selectedCardDate) >= dates.length - 1}
                  className="p-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 disabled:opacity-40"
                  aria-label="วันถัดไป"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {visibleEmployees.map((emp) => {
                  const editable = canEditDept(emp.department);
                  const key = `${emp.id}__${selectedCardDate}`;
                  const code = (rosterMap[key] || '').trim().toUpperCase();
                  const style = getShiftStyle(code);
                  const isDirty = dirtyKeys.has(key);
                  return (
                    <div
                      key={emp.id}
                      className={`rounded-xl border p-3 flex flex-col gap-2 ${
                        isDirty ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 line-clamp-2">{emp.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {emp.code} · {emp.department}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 inline-flex items-center justify-center min-w-[40px] px-2 py-1 rounded-lg border text-xs font-bold ${style.bg} ${style.text} ${style.border}`}
                        >
                          {code || '-'}
                        </span>
                      </div>
                      {editable && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                          {allShiftSpecs.map((spec) => (
                            <button
                              key={spec.code}
                              type="button"
                              onClick={() => setCellShift(emp, selectedCardDate, spec.code)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-all ${spec.bg} ${spec.text} ${
                                code === spec.code ? 'ring-2 ring-[#0B3D91] border-[#0B3D91]' : spec.border
                              }`}
                            >
                              {spec.code}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setCellShift(emp, selectedCardDate, '')}
                            className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-200 bg-white text-slate-500"
                          >
                            ล้าง
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Employee Selector */}
              <select
                value={selectedCardEmpId}
                onChange={(e) => setSelectedCardEmpId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-[#F4F7FB] px-3 py-2 text-xs font-bold text-[#0B3D91] focus:bg-white focus:border-[#1565C0] outline-none"
              >
                {visibleEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.code} · {emp.department})
                  </option>
                ))}
              </select>

              {(() => {
                const activeEmp = visibleEmployees.find((e) => e.id === selectedCardEmpId) || visibleEmployees[0];
                if (!activeEmp) return null;
                const editable = canEditDept(activeEmp.department);
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {dates.map((iso) => {
                      const dt = new Date(`${iso}T00:00:00`);
                      const dow = dt.getDay();
                      const isWeekend = dow === 0 || dow === 6;
                      const key = `${activeEmp.id}__${iso}`;
                      const code = (rosterMap[key] || '').trim().toUpperCase();
                      const style = getShiftStyle(code);
                      const isDirty = dirtyKeys.has(key);
                      return (
                        <div
                          key={iso}
                          className={`rounded-xl border p-2.5 flex flex-col gap-1.5 ${
                            isDirty
                              ? 'border-amber-300 bg-amber-50/40'
                              : isWeekend
                                ? 'border-blue-100 bg-blue-50/30'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-bold text-slate-700">
                              {THAI_SHORT_DAYS[dow]} {dt.getDate()}/{dt.getMonth() + 1}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${style.bg} ${style.text} ${style.border}`}
                            >
                              {code || '-'}
                            </span>
                          </div>
                          {editable ? (
                            <select
                              value={code}
                              onChange={(e) => setCellShift(activeEmp, iso, e.target.value)}
                              className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-bold text-slate-800"
                            >
                              <option value="">- ว่าง -</option>
                              {allShiftSpecs.map((spec) => (
                                <option key={spec.code} value={spec.code}>
                                  {spec.label}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* Roster Grid Table */}
      <div className={`bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden ${viewMode === 'card' ? 'hidden print:block' : ''}`}>
        <div className="sm:hidden flex items-center justify-center gap-2 bg-blue-50/80 border-b border-blue-100 px-3 py-1.5 text-[11px] font-semibold text-[#0B3D91] no-print">
          <span>← ปัดซ้าย-ขวาเพื่อดูวันอื่น →</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs print-roster-table">
            <thead>
              <tr className="bg-[#0B3D91] text-white">
                <th className="sticky left-0 z-20 bg-[#0B3D91] text-left px-2 sm:px-3 py-2.5 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[180px] text-xs border-r border-blue-800">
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
                        isWeekend ? 'bg-[#1565C0]' : ''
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
                      <td className="sticky left-0 z-10 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none border-r border-slate-200">
                        <div className="text-xs font-bold text-slate-800 line-clamp-2 sm:truncate sm:max-w-[170px]">{emp.name}</div>
                        <div className="text-[10px] text-slate-500 truncate max-w-[110px] sm:max-w-[170px]">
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
                                className={`w-9 h-8 text-center rounded-md border text-[11px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#1565C0] ${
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
                      <td className="px-2 py-2 text-center font-bold text-[#0B3D91] bg-[#F4F7FB]">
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

      {/* Fullscreen Matrix Modal */}
      {fullscreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ตารางกะพนักงานรายเดือนแบบเต็มจอ"
          className="fixed inset-0 z-50 bg-white flex flex-col no-print"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-[#0B3D91] text-white shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">ตารางกะพนักงานรายเดือน · {cycleLabel}</div>
              <div className="text-[11px] text-blue-100">← ปัดซ้าย-ขวาเพื่อดูวันอื่น →</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {canEditCurrentView && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveToCloud()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  บันทึก {dirtyKeys.size > 0 ? `(${dirtyKeys.size})` : ''}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFullscreenOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/15 text-white hover:bg-white/25"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                ปิดเต็มจอ
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 z-30">
                <tr className="bg-[#0B3D91] text-white">
                  <th className="sticky left-0 z-30 bg-[#0B3D91] text-left px-2 sm:px-3 py-2.5 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[180px] text-xs border-r border-blue-800">
                    พนักงาน / แผนก
                  </th>
                  {dates.map((iso) => {
                    const dt = new Date(`${iso}T00:00:00`);
                    const dow = dt.getDay();
                    const isWeekend = dow === 0 || dow === 6;
                    return (
                      <th
                        key={iso}
                        className={`px-1 py-2 text-center min-w-[38px] border-r border-blue-800/60 ${
                          isWeekend ? 'bg-[#1565C0]' : ''
                        }`}
                      >
                        <div className="text-[10px] font-medium opacity-85">{THAI_SHORT_DAYS[dow]}</div>
                        <div className="font-bold text-xs">{dt.getDate()}</div>
                      </th>
                    );
                  })}
                  <th className="px-2 py-2 text-center min-w-[54px] bg-[#092F73]">วันทำงาน</th>
                </tr>
              </thead>
              <tbody>
                {visibleEmployees.map((emp) => {
                  const editable = canEditDept(emp.department);
                  let workDayCount = 0;
                  for (const d of dates) {
                    const c = (rosterMap[`${emp.id}__${d}`] || '').trim().toUpperCase();
                    if (c && c !== 'O' && c !== 'SL' && c !== 'AL') workDayCount += 1;
                  }
                  return (
                    <tr key={emp.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                      <td className="sticky left-0 z-10 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none border-r border-slate-200">
                        <div className="text-xs font-bold text-slate-800 line-clamp-2">{emp.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{emp.code}</div>
                      </td>
                      {dates.map((iso) => {
                        const key = `${emp.id}__${iso}`;
                        const code = (rosterMap[key] || '').trim().toUpperCase();
                        const style = getShiftStyle(code);
                        const isDirty = dirtyKeys.has(key);
                        return (
                          <td key={iso} className="p-0.5 text-center border-r border-slate-100">
                            {editable ? (
                              <input
                                type="text"
                                value={code}
                                maxLength={8}
                                onClick={() => cycleCellShift(emp, iso)}
                                onChange={(e) => setCellShift(emp, iso, e.target.value)}
                                className={`w-9 h-8 text-center rounded-md border text-[11px] font-bold uppercase cursor-pointer ${style.bg} ${style.text} ${style.border} ${
                                  isDirty ? 'ring-1 ring-amber-400' : ''
                                }`}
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
                      <td className="px-2 py-2 text-center font-bold text-[#0B3D91] bg-[#F4F7FB]">
                        {workDayCount}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Import Excel / CSV / Google Sheets Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-[#F4F7FB]">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                <div>
                  <h4 className="text-sm font-bold text-[#0B3D91]">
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
                      <Upload className="w-4 h-4 text-[#1565C0]" /> อัปโหลดไฟล์ Excel / CSV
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
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={importingBusy}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-60"
                    >
                      {importingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                      เลือกไฟล์ .xlsx / .xls / .csv
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadUnifiedCsvTemplate('shift_roster')}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      ไฟล์แม่แบบ .csv
                    </button>
                  </div>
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
                      className="flex-1 min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-xs focus:border-[#1565C0] outline-none"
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
                      ตัวอย่างข้อมูลก่อนบันทึก: {importPreview.sourceName}
                      {importPreview.sheetCount > 1 ? ` (${importPreview.sheetCount} ชีต)` : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                        ผ่าน {(Number(importPreview.validCount) || 0).toLocaleString('th-TH')} ช่อง
                      </span>
                      {importPreview.errorCount > 0 && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                          ผิดพลาด {(Number(importPreview.errorCount) || 0).toLocaleString('th-TH')} ช่อง
                        </span>
                      )}
                      <span className="text-emerald-700 font-semibold">
                        แสดงตัวอย่าง 30 รายการแรก
                      </span>
                    </div>
                  </div>
                  {importPreview.mismatchMessage && (
                    <div className="flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-[11px] font-semibold text-orange-900">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-orange-600 mt-0.5" />
                      <span>{importPreview.mismatchMessage}</span>
                    </div>
                  )}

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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-50"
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
