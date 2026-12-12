import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  CloudUpload,
  Download,
  Edit3,
  FileSpreadsheet,
  LayoutGrid,
  Link2,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AssetRecord,
  Employee,
  IndustryProfileConfig,
  IndustryType,
  PMSchedule,
  PMStatus,
} from '../types';
import { compressImageFile, formatFileSizeLabel } from '../utils/imageCompressor';
import { getTodayBangkokDateKey, REPAIR_DEPARTMENTS } from '../utils/repairLogic';
import {
  buildUnifiedImportPreview,
  downloadUnifiedCsvTemplate,
  fetchGoogleSheetsCsvWithMeta,
  mapSheetToPmSchedulePreview,
  parseGoogleSheetsCsv,
  parseSpreadsheetFile,
  type PmImportRow,
} from '../utils/spreadsheetImporter';
import {
  buildPmAnnualMatrix,
  parsePmChecklistItems,
  THAI_MONTH_SHORT,
  type PmMonthCellState,
} from '../utils/utilityPmLogic';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import {
  resolveIndustryTemplate,
  validateIndustryCustomFields,
} from '../utils/industryPacks';

interface PMSchedulePanelProps {
  pmSchedules: PMSchedule[];
  assets: AssetRecord[];
  employees: Employee[];
  departmentOptions?: string[];
  industryProfile?: IndustryProfileConfig;
  isAdmin: boolean;
  isOnline?: boolean;
  authToken?: string | null;
  onCreatePm: (payload: {
    title: string;
    assetId?: string;
    department: string;
    branch?: string;
    issueGroup: string;
    frequencyDays: number;
    nextDueDate: string;
    scheduledDaysOfMonth?: number[];
    assignedTechnician?: string;
    checklistNote?: string;
    industryType?: IndustryType;
    templateId?: string;
    customFields?: Record<string, string>;
  }) => Promise<boolean>;
  onUpdatePm: (
    id: string,
    payload: Partial<{
      title: string;
      assetId: string;
      department: string;
      branch: string;
      issueGroup: string;
      frequencyDays: number;
      nextDueDate: string;
      scheduledDaysOfMonth: number[];
      assignedTechnician: string;
      checklistNote: string;
      status: PMStatus;
      industryType: IndustryType;
      templateId: string;
      customFields: Record<string, string>;
    }>
  ) => Promise<boolean>;
  onDeletePm?: (id: string) => Promise<boolean>;
  onBatchImportPm?: (items: PmImportRow[]) => Promise<{
    ok: boolean;
    createdCount?: number;
    updatedCount?: number;
    deduplicatedCount?: number;
    syncLabel?: string;
    error?: string;
  }>;
  onConvertPmToJob: (id: string) => Promise<string | null>;
  onCompletePmChecklist?: (
    id: string,
    payload: {
      checkedItems: string[];
      totalItems: number;
      note?: string;
      completedDate: string;
      photoDataUrl?: string;
    }
  ) => Promise<boolean>;
  onSendPmDueAlert: () => Promise<void>;
}

const FREQUENCY_PRESETS = [
  { label: 'ทุกสัปดาห์ (7 วัน)', days: 7 },
  { label: 'ทุก 2 สัปดาห์ (14 วัน)', days: 14 },
  { label: 'ทุกเดือน (30 วัน)', days: 30 },
  { label: 'ทุก 3 เดือน (90 วัน)', days: 90 },
  { label: 'ทุก 6 เดือน (180 วัน)', days: 180 },
  { label: 'ทุกปี (365 วัน)', days: 365 },
];

const DEFAULT_CHECKLIST_STEPS = [
  'ตรวจเช็กสภาพทั่วไปและจุดเชื่อมต่อสายไฟ/ท่อ',
  'ทำความสะอาดอุปกรณ์และบริเวณรอบจุดติดตั้ง',
  'ทดสอบการทำงานจริงหลังบำรุงรักษา (ปกติ)',
];

function computeDueMeta(nextDueDate: string, status: PMStatus, todayKey: string) {
  if (status === 'PAUSED') {
    return {
      bucket: 'paused' as const,
      label: 'พักแผนชั่วคราว',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  const todayMs = Date.parse(`${todayKey}T00:00:00+07:00`);
  const dueMs = Date.parse(`${nextDueDate}T00:00:00+07:00`);
  const diffDays = Number.isNaN(todayMs) || Number.isNaN(dueMs) ? 999 : Math.round((dueMs - todayMs) / 86_400_000);
  if (diffDays < 0) {
    return {
      bucket: 'overdue' as const,
      label: `เลยกำหนด ${Math.abs(diffDays)} วัน`,
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (diffDays === 0) {
    return {
      bucket: 'due_soon' as const,
      label: 'ครบกำหนดวันนี้',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (diffDays <= 7) {
    return {
      bucket: 'due_soon' as const,
      label: `อีก ${diffDays} วัน`,
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    bucket: 'normal' as const,
    label: `อีก ${diffDays} วัน`,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
}

function renderMatrixCell(state: PmMonthCellState) {
  if (state === 'completed') {
    return (
      <span
        title="ดำเนินการเสร็จสิ้นแล้ว"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 text-emerald-700 font-bold text-[11px]"
      >
        ✓
      </span>
    );
  }
  if (state === 'overdue') {
    return (
      <span
        title="เลยกำหนดตรวจเช็ก"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-rose-100 text-rose-700 font-bold text-[11px]"
      >
        !
      </span>
    );
  }
  if (state === 'due_soon') {
    return (
      <span
        title="ครบกำหนดใน 7 วัน"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-amber-800 font-bold text-[11px]"
      >
        ●
      </span>
    );
  }
  if (state === 'scheduled') {
    return (
      <span
        title="มีแผนตามรอบ"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-[#1565C0] text-[10px]"
      >
        •
      </span>
    );
  }
  return <span className="text-slate-200">–</span>;
}

export const PMSchedulePanel: React.FC<PMSchedulePanelProps> = ({
  pmSchedules,
  assets,
  employees,
  departmentOptions,
  industryProfile,
  isAdmin,
  isOnline = true,
  authToken,
  onCreatePm,
  onUpdatePm,
  onDeletePm,
  onBatchImportPm,
  onConvertPmToJob,
  onCompletePmChecklist,
  onSendPmDueAlert,
}) => {
  const effectiveDepartments =
    departmentOptions && departmentOptions.length > 0 ? departmentOptions : REPAIR_DEPARTMENTS;
  const todayKey = useMemo(() => getTodayBangkokDateKey(), []);
  const enabledPacks = industryProfile?.enabledPacks || ['general_service'];
  const [industryType, setIndustryType] = useState<IndustryType>(enabledPacks[0]);
  const selectedTemplate = resolveIndustryTemplate(
    industryProfile || { enabledPacks, templateOverrides: {} },
    industryType
  );
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const currentYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
  const currentMonth1 = Number(todayKey.slice(5, 7)) || new Date().getMonth() + 1;

  const [viewMode, setViewMode] = useState<'cards' | 'monthly' | 'matrix'>('cards');
  const [matrixYear, setMatrixYear] = useState<number>(currentYear);
  const [monthlyYear, setMonthlyYear] = useState<number>(currentYear);
  const [monthlyMonth, setMonthlyMonth] = useState<number>(currentMonth1);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [editingPm, setEditingPm] = useState<PMSchedule | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [alertSending, setAlertSending] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'ALL' | 'DUE' | 'ACTIVE' | 'PAUSED'>('ALL');

  // Create / Edit Form state
  const [title, setTitle] = useState('');
  const [assetId, setAssetId] = useState('');
  const [department, setDepartment] = useState(effectiveDepartments[0] || 'ฝ่ายอาคาร');
  const [branch, setBranch] = useState('');
  const [issueGroup, setIssueGroup] = useState(selectedTemplate.issueGroups[0] || '');
  const [frequencyDays, setFrequencyDays] = useState<number>(30);
  const [nextDueDate, setNextDueDate] = useState<string>(todayKey);
  const [assignedTechnician, setAssignedTechnician] = useState('');
  const [checklistNote, setChecklistNote] = useState('');

  // Spreadsheet / Google Sheets Import Preview state
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importSaving, setImportSaving] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    sourceName: string;
    rows: PmImportRow[];
    warnings: string[];
    validCount: number;
    errorCount: number;
    sheetCount: number;
    mismatchMessage?: string;
  } | null>(null);

  // Digital Checklist Sign-Off Modal state
  const [activeChecklistPm, setActiveChecklistPm] = useState<PMSchedule | null>(null);
  const [checklistItems, setChecklistItems] = useState<string[]>([]);
  const [checkedSet, setCheckedSet] = useState<Set<string>>(new Set());
  const [checkNote, setCheckNote] = useState('');
  const [checkDate, setCheckDate] = useState(todayKey);
  const [checkPhoto, setCheckPhoto] = useState('');
  const [uploadBanner, setUploadBanner] = useState<UploadProgressState | null>(null);
  const [completingChecklist, setCompletingChecklist] = useState(false);

  const enriched = useMemo(() => {
    return pmSchedules
      .map((pm) => ({ pm, due: computeDueMeta(pm.nextDueDate, pm.status, todayKey) }))
      .sort((a, b) => {
        const order = { overdue: 0, due_soon: 1, normal: 2, paused: 3 };
        if (order[a.due.bucket] !== order[b.due.bucket]) {
          return order[a.due.bucket] - order[b.due.bucket];
        }
        return a.pm.nextDueDate.localeCompare(b.pm.nextDueDate);
      });
  }, [pmSchedules, todayKey]);

  const stats = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let active = 0;
    for (const item of enriched) {
      if (item.pm.status === 'ACTIVE') active += 1;
      if (item.due.bucket === 'overdue') overdue += 1;
      else if (item.due.bucket === 'due_soon') dueSoon += 1;
    }
    const compliancePct = active > 0 ? Math.round(((active - overdue) / active) * 100) : 100;
    return { overdue, dueSoon, active, total: enriched.length, compliancePct };
  }, [enriched]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const pm of pmSchedules) if (pm.branch && pm.branch.trim()) set.add(pm.branch.trim());
    for (const a of assets) if (a.branch && a.branch.trim()) set.add(a.branch.trim());
    for (const e of employees) if (e.branch && e.branch.trim()) set.add(e.branch.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [pmSchedules, assets, employees]);

  const filtered = useMemo(() => {
    return enriched.filter(({ pm, due }) => {
      if (branchFilter !== 'ALL' && (pm.branch || '').trim() !== branchFilter) return false;
      if (filterMode === 'DUE') return due.bucket === 'overdue' || due.bucket === 'due_soon';
      if (filterMode === 'ACTIVE') return pm.status === 'ACTIVE';
      if (filterMode === 'PAUSED') return pm.status === 'PAUSED';
      return true;
    });
  }, [enriched, filterMode, branchFilter]);

  const annualMatrix = useMemo(
    () => buildPmAnnualMatrix(filtered.map((f) => f.pm), matrixYear, todayKey),
    [filtered, matrixYear, todayKey]
  );

  const daysInMonthlyView = useMemo(
    () => new Date(monthlyYear, monthlyMonth, 0).getDate(),
    [monthlyYear, monthlyMonth]
  );

  const computeMonthlyScheduledDays = (pm: PMSchedule): Set<number> => {
    const set = new Set<number>();
    if (Array.isArray(pm.scheduledDaysOfMonth) && pm.scheduledDaysOfMonth.length > 0) {
      for (const d of pm.scheduledDaysOfMonth) {
        if (d >= 1 && d <= daysInMonthlyView) set.add(d);
      }
      return set;
    }
    if (!pm.nextDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(pm.nextDueDate)) return set;
    const baseMs = Date.parse(`${pm.nextDueDate}T00:00:00Z`);
    if (Number.isNaN(baseMs)) return set;
    const stepMs = Math.max(1, pm.frequencyDays || 30) * 86_400_000;
    const monthStartMs = Date.UTC(monthlyYear, monthlyMonth - 1, 1);
    const monthEndMs = Date.UTC(monthlyYear, monthlyMonth - 1, daysInMonthlyView);
    let cursor = baseMs;
    if (cursor > monthStartMs) {
      const stepsBack = Math.ceil((cursor - monthStartMs) / stepMs);
      cursor -= stepsBack * stepMs;
    }
    let guard = 0;
    while (cursor <= monthEndMs && guard < 120) {
      if (cursor >= monthStartMs) {
        set.add(new Date(cursor).getUTCDate());
      }
      cursor += stepMs;
      guard += 1;
    }
    return set;
  };

  const openNewForm = () => {
    setEditingPm(null);
    setTitle('');
    setAssetId('');
    setDepartment(effectiveDepartments[0] || 'ฝ่ายอาคาร');
    setBranch('');
    setIssueGroup(selectedTemplate.issueGroups[0] || '');
    setFrequencyDays(30);
    setNextDueDate(todayKey);
    setAssignedTechnician('');
    setChecklistNote('');
    setShowCreate(true);
  };

  const openEditForm = (pm: PMSchedule) => {
    setEditingPm(pm);
    setTitle(pm.title);
    setAssetId(pm.assetId || '');
    setDepartment(pm.department);
    setBranch(pm.branch || '');
    setIssueGroup(pm.issueGroup);
    setFrequencyDays(pm.frequencyDays);
    setNextDueDate(pm.nextDueDate);
    setAssignedTechnician(pm.assignedTechnician || '');
    setChecklistNote(pm.checklistNote || '');
    setShowCreate(true);
  };

  const openDigitalChecklist = (pm: PMSchedule) => {
    const parsed = parsePmChecklistItems(pm.checklistNote);
    const items = parsed.length > 0 ? parsed : DEFAULT_CHECKLIST_STEPS;
    setActiveChecklistPm(pm);
    setChecklistItems(items);
    setCheckedSet(new Set());
    setCheckNote('');
    setCheckDate(todayKey);
    setCheckPhoto('');
    setUploadBanner(null);
  };

  const handleSelectAsset = (nextAssetId: string) => {
    setAssetId(nextAssetId);
    const found = assets.find((a) => a.id === nextAssetId);
    if (found) {
      setDepartment(found.department);
      if (!title.trim()) {
        setTitle(`ตรวจเช็กบำรุงรักษาตามรอบ: ${found.name}`);
      }
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !department.trim() || !nextDueDate) return;
    const fieldCheck = validateIndustryCustomFields(selectedTemplate, customFieldValues);
    if (!fieldCheck.valid) return;
    setSubmitting(true);
    try {
      const ok = editingPm
        ? await onUpdatePm(editingPm.id, {
            title: title.trim(),
            assetId: assetId || '',
            department: department.trim(),
            branch: branch.trim(),
            issueGroup,
            frequencyDays,
            nextDueDate,
            assignedTechnician: assignedTechnician || '',
            checklistNote: checklistNote.trim(),
            industryType,
            templateId: selectedTemplate.templateId,
            customFields: customFieldValues,
          })
        : await onCreatePm({
            title: title.trim(),
            assetId: assetId || undefined,
            department: department.trim(),
            branch: branch.trim() || undefined,
            issueGroup,
            frequencyDays,
            nextDueDate,
            assignedTechnician: assignedTechnician || undefined,
            checklistNote: checklistNote.trim() || undefined,
            industryType,
            templateId: selectedTemplate.templateId,
            customFields: customFieldValues,
          });
      if (ok) {
        setTitle('');
        setAssetId('');
        setBranch('');
        setChecklistNote('');
        setEditingPm(null);
        setShowCreate(false);
        setCustomFieldValues({});
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleImportFileChange = async (file: File | null) => {
    if (!file) return;
    setImportBusy(true);
    setImportError(null);
    setImportPreview(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const monthKey = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}`;
      const rawRows = mapSheetToPmSchedulePreview(parsed, {
        defaultDepartment: effectiveDepartments[0] || 'ฝ่ายอาคาร',
        defaultMonthKey: monthKey,
        todayKey,
      });
      const defaultBranch = branchFilter !== 'ALL' ? branchFilter : undefined;
      const rows = defaultBranch
        ? rawRows.map((r) => ({ ...r, branch: r.branch || defaultBranch }))
        : rawRows;
      const summary = buildUnifiedImportPreview({
        sheet: parsed,
        expectedCategory: 'pm_schedule',
        items: rows,
      });
      if (summary.items.length === 0) {
        throw new Error(summary.warnings[0] || summary.errors[0] || 'ไม่พบรายการแผน PM ในไฟล์นี้');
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
      setImportError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ได้');
    } finally {
      setImportBusy(false);
      if (importFileRef.current) importFileRef.current.value = '';
    }
  };

  const handleImportGoogleSheet = async () => {
    const trimmed = googleSheetUrl.trim();
    if (!trimmed) {
      setImportError('กรุณาวางลิงก์ Google Sheets ก่อน');
      return;
    }
    setImportBusy(true);
    setImportError(null);
    setImportPreview(null);
    try {
      const fetched = await fetchGoogleSheetsCsvWithMeta(trimmed, {
        proxyEndpoint: authToken ? '/api/import/google-sheet' : undefined,
        authToken: authToken || undefined,
      });
      const parsed = parseGoogleSheetsCsv(fetched.csvText, 'Google Sheets (ออนไลน์)');
      const monthKey = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}`;
      const rawRows = mapSheetToPmSchedulePreview(parsed, {
        defaultDepartment: effectiveDepartments[0] || 'ฝ่ายอาคาร',
        defaultMonthKey: monthKey,
        todayKey,
      });
      const defaultBranch = branchFilter !== 'ALL' ? branchFilter : undefined;
      const rows = defaultBranch
        ? rawRows.map((r) => ({ ...r, branch: r.branch || defaultBranch }))
        : rawRows;
      const summary = buildUnifiedImportPreview({
        sheet: parsed,
        expectedCategory: 'pm_schedule',
        items: rows,
      });
      if (summary.items.length === 0) {
        throw new Error(summary.warnings[0] || summary.errors[0] || 'ไม่พบรายการแผน PM ใน Google Sheets นี้');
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
      setImportError(err instanceof Error ? err.message : 'นำเข้าจาก Google Sheets ไม่สำเร็จ');
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmBatchImport = async () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    setImportSaving(true);
    setImportError(null);
    try {
      const validRows = importPreview.rows.filter((r) => r.valid !== false);
      if (validRows.length === 0) {
        throw new Error('ไม่มีแถวข้อมูลที่ผ่านการตรวจสอบสำหรับบันทึก');
      }
      if (onBatchImportPm) {
        const result = await onBatchImportPm(validRows);
        if (!result.ok) throw new Error(result.error || 'บันทึกแผน PM ไม่สำเร็จ');
        const badgeText = result.syncLabel ? ` [${result.syncLabel}]` : '';
        const dedupText = result.deduplicatedCount ? `, ข้ามซ้ำ ${result.deduplicatedCount} รายการ` : '';
        setImportSuccess(
          `นำเข้าแผน PM สำเร็จ: เพิ่มใหม่ ${result.createdCount ?? 0} รายการ, อัปเดต ${result.updatedCount ?? 0} รายการ${dedupText}${badgeText}`
        );
      } else {
        let okCount = 0;
        for (const row of validRows) {
          const ok = await onCreatePm({
            title: row.title,
            department: row.department,
            branch: row.branch,
            issueGroup: row.issueGroup,
            frequencyDays: row.frequencyDays,
            nextDueDate: row.nextDueDate,
            scheduledDaysOfMonth: row.scheduledDaysOfMonth,
            assignedTechnician: row.assignedTechnician,
            checklistNote: row.checklistNote,
          });
          if (ok) okCount += 1;
        }
        setImportSuccess(`นำเข้าแผน PM สำเร็จ ${okCount} รายการ`);
      }
      setShowImportModal(false);
      setImportPreview(null);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'บันทึกแผน PM ไม่สำเร็จ');
    } finally {
      setImportSaving(false);
    }
  };

  const handleChecklistPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setUploadBanner({ stage: 'compressing', percent: 20, label: 'กำลังบีบอัดรูปหลักฐานการตรวจ PM...' });
      const res = await compressImageFile(file, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 650,
        onProgress: (p) =>
          setUploadBanner({ stage: 'compressing', percent: p.percent, label: p.label }),
      });
      setCheckPhoto(res.dataUrl);
      setUploadBanner({
        stage: 'done',
        percent: 100,
        label: 'รูปหลักฐานพร้อมบันทึกแล้ว',
        detail: `${formatFileSizeLabel(res.originalSizeBytes)} → ${formatFileSizeLabel(res.compressedSizeBytes)}`,
      });
    } catch {
      setUploadBanner(null);
    }
  };

  const handleSubmitChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChecklistPm || !onCompletePmChecklist) return;
    setCompletingChecklist(true);
    try {
      if (checkPhoto) {
        setUploadBanner({
          stage: 'uploading',
          percent: 75,
          label: isOnline ? 'กำลังบันทึกผลตรวจ PM และอัปโหลดรูป...' : 'กำลังเก็บผลตรวจ PM ในคิวออฟไลน์...',
        });
      }
      const ok = await onCompletePmChecklist(activeChecklistPm.id, {
        checkedItems: Array.from(checkedSet),
        totalItems: checklistItems.length,
        note: checkNote.trim() || undefined,
        completedDate: checkDate,
        photoDataUrl: checkPhoto || undefined,
      });
      if (ok) {
        setActiveChecklistPm(null);
        setUploadBanner(null);
      }
    } finally {
      setCompletingChecklist(false);
    }
  };

  const handleTriggerAlert = async () => {
    setAlertSending(true);
    try {
      await onSendPmDueAlert();
    } finally {
      setAlertSending(false);
    }
  };

  const handleConvert = async (id: string) => {
    setConvertingId(id);
    try {
      await onConvertPmToJob(id);
    } finally {
      setConvertingId(null);
    }
  };

  const checkedCount = checkedSet.size;
  const checkProgressPct =
    checklistItems.length > 0 ? Math.round((checkedCount / checklistItems.length) * 100) : 0;

  return (
    <div className="space-y-4">
      {/* Header & KPI Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
              <CalendarClock className="h-5 w-5 text-[#0B3D91]" />
              ตารางแผน PM ดิจิทัล (Preventive Maintenance)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              ดูตารางแผน PM รายเดือน (1–31) และรายปี 12 เดือน ติ๊กเช็กลิสต์หน้างานพร้อมแนบรูป หรือนำเข้าจาก Excel/Google Sheets ได้ทันที
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowImportModal(true);
                setImportError(null);
                setImportPreview(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              นำเข้า Excel / Sheets
            </button>
            <button
              type="button"
              onClick={handleTriggerAlert}
              disabled={alertSending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              {alertSending ? 'กำลังแจ้งเตือน...' : 'แจ้งเตือน PM ในแอป'}
            </button>
            <button
              type="button"
              onClick={() => (showCreate ? setShowCreate(false) : openNewForm())}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1565C0] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {showCreate ? 'ปิดฟอร์ม' : 'เพิ่มแผน PM ใหม่'}
            </button>
          </div>
        </div>

        {importSuccess && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {importSuccess}
            </span>
            <button type="button" onClick={() => setImportSuccess(null)} className="text-emerald-600 hover:text-emerald-900">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5">
            <div className="text-[11px] font-medium text-rose-700">เลยกำหนด</div>
            <div className="text-xl font-bold text-rose-800 tabular-nums">{stats.overdue}</div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
            <div className="text-[11px] font-medium text-amber-800">ครบกำหนดใน 7 วัน</div>
            <div className="text-xl font-bold text-amber-900 tabular-nums">{stats.dueSoon}</div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
            <div className="text-[11px] font-medium text-emerald-700">ตรงตามแผน (Compliance)</div>
            <div className="text-xl font-bold text-emerald-800 tabular-nums">{stats.compliancePct}%</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] font-medium text-slate-600">แผนที่ใช้งานอยู่ / ทั้งหมด</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums">
              {stats.active} / {stats.total}
            </div>
          </div>
        </div>
      </div>

      {/* Create / Edit PM Form */}
      {showCreate && (
        <form
          onSubmit={handleSaveForm}
          className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4 sm:p-5 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-[#0B3D91]">
              {editingPm ? `แก้ไขแผนบำรุงรักษา ${editingPm.id}` : 'เพิ่มแผนบำรุงรักษาตามรอบเวลาใหม่'}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreate(false);
                setEditingPm(null);
              }}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {enabledPacks.length > 1 && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">สายธุรกิจ *</label>
                <select
                  value={industryType}
                  onChange={(e) => {
                    setIndustryType(e.target.value as IndustryType);
                    setCustomFieldValues({});
                    setIssueGroup('');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                >
                  {enabledPacks.map((type) => (
                    <option key={type} value={type}>
                      {resolveIndustryTemplate(
                        industryProfile || { enabledPacks, templateOverrides: {} },
                        type
                      ).label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">ชื่องานบำรุงรักษา *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น ล้างแอร์ห้องประชุมชั้น 3, ตรวจเช็กตู้ MDB ประจำเดือน"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">ผูกกับเครื่องจักร / QR (ไม่บังคับ)</label>
              <select
                value={assetId}
                onChange={(e) => handleSelectAsset(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              >
                <option value="">-- ไม่ผูกเครื่องจักรเฉพาะ --</option>
                {assets.map((ast) => (
                  <option key={ast.id} value={ast.id}>
                    {ast.code} · {ast.name} ({ast.department})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">สถานที่ / แผนก *</label>
              <input
                type="text"
                required
                list="pm-dept-list"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
              <datalist id="pm-dept-list">
                {effectiveDepartments.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">สาขา / พื้นที่ (ไม่บังคับ)</label>
              <input
                type="text"
                list="pm-branch-list"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="เช่น สำนักงานใหญ่, สาขาชลบุรี"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
              <datalist id="pm-branch-list">
                {branchOptions.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">หมวดงาน *</label>
              <select
                value={issueGroup}
                onChange={(e) => setIssueGroup(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              >
                {selectedTemplate.issueGroups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            {selectedTemplate.customFields.map((field) => (
              <div key={field.key}>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {field.label}{field.required ? ' *' : ''}
                </label>
                <input
                  type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                  value={customFieldValues[field.key] || ''}
                  onChange={(e) =>
                    setCustomFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
                />
              </div>
            ))}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">ช่างผู้รับผิดชอบประจำ</label>
              <select
                value={assignedTechnician}
                onChange={(e) => setAssignedTechnician(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              >
                <option value="">-- ยังไม่ระบุช่างประจำ --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.name}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">รอบความถี่ (วัน) *</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={3650}
                  required
                  value={frequencyDays}
                  onChange={(e) => setFrequencyDays(Math.max(1, Number(e.target.value) || 30))}
                  className="w-28 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:border-[#1565C0] focus:bg-white focus:outline-none"
                />
                <select
                  value={FREQUENCY_PRESETS.some((p) => p.days === frequencyDays) ? String(frequencyDays) : ''}
                  onChange={(e) => {
                    if (e.target.value) setFrequencyDays(Number(e.target.value));
                  }}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs focus:border-[#1565C0] focus:bg-white focus:outline-none"
                >
                  <option value="">เลือกรอบมาตรฐาน</option>
                  {FREQUENCY_PRESETS.map((p) => (
                    <option key={p.days} value={p.days}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">กำหนดเข้าทำครั้งถัดไป *</label>
              <input
                type="date"
                required
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                รายการตรวจเช็ก (Checklist — คั่นด้วยเครื่องหมายจุลภาค , หรือขึ้นบรรทัดใหม่ เพื่อสร้างปุ่มติ๊กดิจิทัล)
              </label>
              <textarea
                rows={3}
                value={checklistNote}
                onChange={(e) => setChecklistNote(e.target.value)}
                placeholder={'ล้างฟิลเตอร์แอร์\nตรวจวัดกระแสไฟคอมเพรสเซอร์\nเช็กรอยรั่วน้ำยาและท่อน้ำทิ้ง'}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowCreate(false);
                setEditingPm(null);
              }}
              className="rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'กำลังบันทึก...' : editingPm ? 'บันทึกการแก้ไขแผน PM' : 'บันทึกแผน PM'}
            </button>
          </div>
        </form>
      )}

      {/* View Switcher & Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ALL', `ทั้งหมด (${stats.total})`],
              ['DUE', `ใกล้ครบ/เลยกำหนด (${stats.overdue + stats.dueSoon})`],
              ['ACTIVE', `ใช้งานอยู่ (${stats.active})`],
              ['PAUSED', `พักแผน (${stats.total - stats.active})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                filterMode === key
                  ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {branchOptions.length > 0 && (
            <select
              aria-label="กรองตามสาขา"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">ทุกสาขา</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                viewMode === 'cards' ? 'bg-[#0B3D91] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> การ์ดงาน
            </button>
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                viewMode === 'monthly' ? 'bg-[#0B3D91] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" /> ตารางรายเดือน (1–31)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                viewMode === 'matrix' ? 'bg-[#0B3D91] text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" /> ตาราง 12 เดือน
            </button>
          </div>
        </div>
      </div>

      {/* Monthly PM 1-31 Matrix */}
      {viewMode === 'monthly' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B3D91]">
                ตารางแผนบำรุงรักษารายเดือน (วันที่ 1–{daysInMonthlyView}) · {THAI_MONTH_SHORT[monthlyMonth - 1]} พ.ศ. {monthlyYear + 543}
              </h3>
              <p className="text-[11px] text-slate-500">
                แสดงวันเข้าทำ PM ตามรอบและวันกำหนดรายเดือน คลิกชื่องานเพื่อเปิดเช็กลิสต์ดิจิทัลได้ทันที
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={monthlyMonth}
                onChange={(e) => setMonthlyMonth(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-[#F4F7FB] px-2.5 py-1 text-xs font-bold text-slate-700"
              >
                {THAI_MONTH_SHORT.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    เดือน {m}
                  </option>
                ))}
              </select>
              <select
                value={monthlyYear}
                onChange={(e) => setMonthlyYear(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-[#F4F7FB] px-2.5 py-1 text-xs font-bold text-slate-700"
              >
                {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <option key={y} value={y}>
                    พ.ศ. {y + 543}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">ไม่มีแผน PM ตามเงื่อนไขที่เลือก</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="bg-[#0B3D91] text-white">
                    <th className="sticky left-0 z-10 bg-[#0B3D91] px-2.5 py-2 text-left min-w-[200px] border-r border-blue-800">
                      แผนงาน / แผนก / สาขา
                    </th>
                    {Array.from({ length: daysInMonthlyView }, (_, idx) => idx + 1).map((day) => {
                      const iso = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                      const isToday = iso === todayKey;
                      return (
                        <th
                          key={day}
                          className={`px-1 py-2 text-center min-w-[26px] border-r border-blue-800/50 ${
                            isToday ? 'bg-amber-500 text-white' : ''
                          }`}
                        >
                          {day}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map(({ pm }) => {
                    const scheduledDays = computeMonthlyScheduledDays(pm);
                    return (
                      <tr key={pm.id} className="hover:bg-blue-50/30">
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-2 border-r border-slate-200">
                          <button
                            type="button"
                            onClick={() => openDigitalChecklist(pm)}
                            className="text-left hover:underline cursor-pointer"
                          >
                            <div className="font-bold text-slate-900 truncate max-w-[190px]">{pm.title}</div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                              {pm.department}
                              {pm.branch ? ` · ${pm.branch}` : ''}
                            </div>
                          </button>
                        </td>
                        {Array.from({ length: daysInMonthlyView }, (_, idx) => idx + 1).map((day) => {
                          const iso = `${monthlyYear}-${String(monthlyMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                          const isCompletedOnDay = pm.lastCompletedAt === iso;
                          const isPlanned = scheduledDays.has(day);
                          const isOverdue = isPlanned && iso < todayKey && !isCompletedOnDay;
                          return (
                            <td key={day} className="px-0.5 py-1.5 text-center border-r border-slate-100">
                              {isCompletedOnDay ? (
                                <span
                                  title={`ตรวจเสร็จแล้ว (${iso})`}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-emerald-100 text-emerald-700 font-bold"
                                >
                                  ✓
                                </span>
                              ) : isOverdue ? (
                                <span
                                  title={`เลยกำหนด (${iso})`}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-rose-100 text-rose-700 font-bold"
                                >
                                  !
                                </span>
                              ) : isPlanned ? (
                                <span
                                  title={`แผน PM วันที่ ${iso}`}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-blue-100 text-[#0B3D91] font-bold"
                                >
                                  ●
                                </span>
                              ) : (
                                <span className="text-slate-200">·</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Digital 12-Month PM Schedule Matrix */}
      {viewMode === 'matrix' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ตารางแผนบำรุงรักษาประจำปี พ.ศ. {matrixYear + 543} ({matrixYear})
              </h3>
              <p className="text-[11px] text-slate-500">
                คลิกที่ชื่อแผนงานเพื่อเปิดเช็กลิสต์ดิจิทัลและบันทึกผลตรวจทันที
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMatrixYear((y) => y - 1)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                ‹ {matrixYear - 1 + 543}
              </button>
              <button
                type="button"
                onClick={() => setMatrixYear(currentYear)}
                className="rounded-lg border border-[#0B3D91] bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#0B3D91] cursor-pointer"
              >
                ปี {matrixYear + 543}
              </button>
              <button
                type="button"
                onClick={() => setMatrixYear((y) => y + 1)}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                {matrixYear + 1 + 543} ›
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-emerald-100 text-[10px] font-bold text-emerald-700">✓</span>
              ทำเสร็จแล้ว
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-rose-100 text-[10px] font-bold text-rose-700">!</span>
              เลยกำหนด
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-amber-100 text-[10px] font-bold text-amber-800">●</span>
              ครบใน 7 วัน
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-blue-50 text-[10px] text-[#1565C0]">•</span>
              ตามแผน
            </span>
          </div>

          {annualMatrix.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">ไม่มีแผนบำรุงรักษาในหมวดนี้</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                    <th className="px-2.5 py-2 text-left">แผนงาน / สถานที่</th>
                    <th className="px-2 py-2 text-center">รอบ</th>
                    {THAI_MONTH_SHORT.map((m) => (
                      <th key={m} className="px-1.5 py-2 text-center">
                        {m}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {annualMatrix.map(({ pm, months }) => (
                    <tr key={pm.id} className="hover:bg-slate-50/70">
                      <td className="px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => openDigitalChecklist(pm)}
                          className="text-left hover:underline cursor-pointer"
                        >
                          <div className="font-bold text-slate-900">{pm.title}</div>
                          <div className="text-[10px] text-slate-500">
                            {pm.department} · กำหนดถัดไป {pm.nextDueDate}
                          </div>
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-center font-mono text-[11px] text-slate-600">
                        {pm.frequencyDays}ว.
                      </td>
                      {months.map((st, idx) => (
                        <td key={idx} className="px-1 py-2 text-center">
                          {renderMatrixCell(st)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PM Cards List */}
      {viewMode === 'cards' && (
        <>
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ยังไม่มีแผนบำรุงรักษาในหมวดนี้ — กด &ldquo;เพิ่มแผน PM ใหม่&rdquo; เพื่อเริ่มต้น
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filtered.map(({ pm, due }) => {
                const parsedSteps = parsePmChecklistItems(pm.checklistNote);
                return (
                  <div
                    key={pm.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#0B3D91] tabular-nums">
                              {pm.id}
                            </span>
                            <span className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${due.badgeClass}`}>
                              {due.bucket === 'overdue' && <AlertTriangle className="-mt-0.5 mr-1 inline h-3 w-3" />}
                              {due.label}
                            </span>
                            <span className="text-[11px] text-slate-500 tabular-nums">ทุก {pm.frequencyDays} วัน</span>
                          </div>
                          <h3 className="mt-1.5 text-sm font-bold text-slate-900">{pm.title}</h3>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-slate-600">
                        <div>
                          <span className="text-slate-400">สถานที่:</span>{' '}
                          <span className="font-medium text-slate-800">{pm.department}</span> ·{' '}
                          <span className="text-slate-600">{pm.issueGroup}</span>
                        </div>
                        {pm.assetName && (
                          <div>
                            <span className="text-slate-400">เครื่องจักร:</span>{' '}
                            <span className="font-semibold text-[#1565C0]">
                              {pm.assetName} {pm.assetId ? `(${pm.assetId})` : ''}
                            </span>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-x-4 gap-y-1">
                          <span className="tabular-nums">
                            <span className="text-slate-400">กำหนดถัดไป:</span>{' '}
                            <strong className="text-slate-900">{pm.nextDueDate}</strong>
                          </span>
                          <span>
                            <span className="text-slate-400">ช่างประจำ:</span>{' '}
                            <span className="font-medium text-slate-800">{pm.assignedTechnician || 'ยังไม่ระบุ'}</span>
                          </span>
                        </div>
                        {pm.lastCompletedAt && (
                          <div className="flex items-center gap-1 text-[11px] text-emerald-700 tabular-nums">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            ตรวจเช็กรอบล่าสุด: {pm.lastCompletedAt} {pm.lastJobId ? `(${pm.lastJobId})` : ''}
                          </div>
                        )}
                        {parsedSteps.length > 0 && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                            เช็กลิสต์ ({parsedSteps.length} ข้อ): {parsedSteps.slice(0, 3).join(' · ')}
                            {parsedSteps.length > 3 ? ` (+อีก ${parsedSteps.length - 3} ข้อ)` : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onCompletePmChecklist && (
                          <button
                            type="button"
                            disabled={pm.status === 'PAUSED'}
                            onClick={() => openDigitalChecklist(pm)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors cursor-pointer"
                          >
                            <ClipboardCheck className="h-3.5 w-3.5" />
                            ตรวจเช็ก PM ดิจิทัล
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={convertingId === pm.id || pm.status === 'PAUSED'}
                          onClick={() => handleConvert(pm.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#0B3D91]/25 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#0B3D91] hover:bg-blue-100 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Wrench className="h-3.5 w-3.5" />
                          {convertingId === pm.id ? 'กำลังเปิด...' : 'เปิดใบงานซ่อม'}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditForm(pm)}
                          title="แก้ไขแผน PM"
                          className="inline-flex items-center rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdatePm(pm.id, { status: pm.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' })
                          }
                          title={pm.status === 'ACTIVE' ? 'พักแผนชั่วคราว' : 'เปิดใช้งานแผน'}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          {pm.status === 'ACTIVE' ? (
                            <PauseCircle className="h-3.5 w-3.5" />
                          ) : (
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                        </button>
                        {isAdmin && onDeletePm && (
                          <button
                            type="button"
                            onClick={() => void onDeletePm(pm.id)}
                            className="inline-flex items-center rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="ลบแผนบำรุงรักษา"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Interactive Digital PM Checklist Sign-Off Modal */}
      {activeChecklistPm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-emerald-700">
                  เช็กลิสต์ PM ดิจิทัล · {activeChecklistPm.id}
                </div>
                <h3 className="mt-0.5 text-base font-bold text-slate-900">{activeChecklistPm.title}</h3>
                <p className="text-xs text-slate-500">
                  {activeChecklistPm.department} · รอบทุก {activeChecklistPm.frequencyDays} วัน
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveChecklistPm(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitChecklist} className="mt-4 space-y-4">
              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-700">
                    ความคืบหน้าการตรวจเช็ก ({checkedCount}/{checklistItems.length} ข้อ)
                  </span>
                  <span className="text-emerald-700 tabular-nums">{checkProgressPct}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${checkProgressPct}%` }}
                  />
                </div>
              </div>

              {/* Interactive Checklist Items */}
              <div className="space-y-2">
                {checklistItems.map((item) => {
                  const checked = checkedSet.has(item);
                  return (
                    <label
                      key={item}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition ${
                        checked
                          ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setCheckedSet((prev) => {
                            const next = new Set(prev);
                            if (next.has(item)) next.delete(item);
                            else next.add(item);
                            return next;
                          });
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
                      />
                      <span className={`font-medium ${checked ? 'line-through opacity-80' : ''}`}>{item}</span>
                    </label>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    setCheckedSet(
                      checkedCount === checklistItems.length ? new Set() : new Set(checklistItems)
                    )
                  }
                  className="text-[11px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                >
                  {checkedCount === checklistItems.length ? 'ล้างการติ๊กทั้งหมด' : 'ติ๊กผ่านครบทุกข้อ'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">วันที่ตรวจเช็ก</label>
                  <input
                    type="date"
                    required
                    value={checkDate}
                    onChange={(e) => setCheckDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold tabular-nums focus:border-[#1565C0] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">แนบรูปหลักฐาน (ไม่บังคับ)</label>
                  <label className="flex h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-emerald-600">
                    <Camera className="h-3.5 w-3.5 text-emerald-600" />
                    {checkPhoto ? 'เปลี่ยนรูปหลักฐาน' : 'ถ่ายรูปหลังตรวจ PM'}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handleChecklistPhoto} />
                  </label>
                </div>
              </div>

              {uploadBanner && <UploadProgressBanner progress={uploadBanner} />}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">ค่าที่วัดได้ / บันทึกเพิ่มเติม</label>
                <textarea
                  rows={2}
                  value={checkNote}
                  onChange={(e) => setCheckNote(e.target.value)}
                  placeholder="เช่น กระแสไฟ 4.2A ปกติ, น้ำยาแอร์เต็ม, เสียงมอเตอร์เรียบ"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-[#1565C0] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveChecklistPm(null)}
                  className="flex-1 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={completingChecklist}
                  className="flex-[2] rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {completingChecklist
                    ? 'กำลังบันทึก...'
                    : 'บันทึกตรวจ PM เสร็จสิ้น & เลื่อนรอบถัดไป'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import PM Excel / CSV / Google Sheets Modal with Preview */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-[#F4F7FB]">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
                <div>
                  <h4 className="text-sm font-bold text-[#0B3D91]">
                    นำเข้าตารางแผน PM จาก Excel / CSV / Google Sheets
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    รองรับไฟล์ .xlsx, .xls, .csv หรือวางลิงก์ Google Sheets (รองรับทั้งตารางรายเดือน 1–31 และตารางรายการมาตรฐาน)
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
                <div className="border border-dashed border-slate-300 rounded-xl p-4 bg-[#F4F7FB] flex flex-col justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Upload className="w-4 h-4 text-[#1565C0]" /> อัปโหลดไฟล์ Excel / CSV
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      เลือกไฟล์ .xlsx, .xls หรือ .csv เพื่อดูตัวอย่างรายการก่อนบันทึกจริง
                    </p>
                  </div>
                  <input
                    ref={importFileRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={(e) => void handleImportFileChange(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={() => importFileRef.current?.click()}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-60"
                    >
                      {importBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                      เลือกไฟล์ .xlsx / .xls / .csv
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadUnifiedCsvTemplate('pm_schedule')}
                      className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      ไฟล์แม่แบบ .csv
                    </button>
                  </div>
                </div>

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
                      disabled={importBusy}
                      onClick={() => void handleImportGoogleSheet()}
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
                      ตัวอย่างแผน PM ก่อนบันทึก: {importPreview.sourceName}
                      {importPreview.sheetCount > 1 ? ` (${importPreview.sheetCount} ชีต)` : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                        ผ่าน {(Number(importPreview.validCount) || 0).toLocaleString('th-TH')} แถว
                      </span>
                      {importPreview.errorCount > 0 && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-rose-800">
                          ผิดพลาด {(Number(importPreview.errorCount) || 0).toLocaleString('th-TH')} แถว
                        </span>
                      )}
                    </div>
                  </div>
                  {importPreview.mismatchMessage && (
                    <div className="flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-[11px] font-semibold text-orange-900">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-orange-600 mt-0.5" />
                      <span>{importPreview.mismatchMessage}</span>
                    </div>
                  )}
                  {importPreview.warnings.length > 0 && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                      {importPreview.warnings.slice(0, 4).map((w, idx) => (
                        <div key={idx}>• {w}</div>
                      ))}
                    </div>
                  )}
                  <div className="max-h-60 overflow-auto rounded-lg border border-slate-200 bg-white">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700 sticky top-0">
                        <tr>
                          <th className="text-left px-2.5 py-1.5">ชื่องาน PM</th>
                          <th className="text-left px-2.5 py-1.5">แผนก / สาขา</th>
                          <th className="text-center px-2.5 py-1.5">รอบ (วัน)</th>
                          <th className="text-left px-2.5 py-1.5">กำหนดถัดไป</th>
                          <th className="text-left px-2.5 py-1.5">วันที่ในเดือน</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.rows.slice(0, 30).map((row, idx) => (
                          <tr key={`${row.title}-${idx}`} className="border-t border-slate-100">
                            <td className="px-2.5 py-1.5 font-semibold text-slate-800">{row.title}</td>
                            <td className="px-2.5 py-1.5 text-slate-600">
                              {row.department}
                              {row.branch ? ` (${row.branch})` : ''}
                            </td>
                            <td className="px-2.5 py-1.5 text-center font-mono">{row.frequencyDays}</td>
                            <td className="px-2.5 py-1.5 font-mono text-[11px]">{row.nextDueDate}</td>
                            <td className="px-2.5 py-1.5 text-[11px] text-[#0B3D91]">
                              {row.scheduledDaysOfMonth?.length
                                ? row.scheduledDaysOfMonth.join(', ')
                                : '-'}
                            </td>
                          </tr>
                        ))}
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
                disabled={!importPreview || importPreview.rows.length === 0 || importSaving}
                onClick={() => void handleConfirmBatchImport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-50"
              >
                {importSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CloudUpload className="w-4 h-4" />}
                ยืนยันนำเข้า {importPreview ? `(${importPreview.rows.length} รายการ)` : ''}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
