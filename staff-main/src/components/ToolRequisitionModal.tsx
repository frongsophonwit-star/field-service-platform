import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  ExternalLink,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  createCoreDataAdapter,
  sanitizeSafeEvidenceImageUrl,
  type AuditActor,
} from '../services/coreDataAdapter';
import type {
  AssetRecord,
  Employee,
  RepairTicket,
  StockProduct,
  ToolIdentificationMode,
  ToolRequisitionRecord,
  ToolRequisitionStatus,
} from '../types';
import {
  compressImageFile,
  formatFileSizeLabel,
  type ImageCompressionProgress,
} from '../utils/imageCompressor';
import {
  evaluateToolFieldLocks,
  evaluateToolRequisitionStepAccess,
  generateRequisitionId,
  identifyToolFromImage,
  TOOL_AI_LOCK_CONFIDENCE_THRESHOLD,
  TOOL_CATEGORIES,
  TOOL_OCR_TIMEOUT_MS,
  validateDueReturnDateTime,
  type ToolCatalogSuggestion,
} from '../utils/toolRequisitionFlow';
import { reportActionError, reportValidationError } from '../utils/actionFeedback';

export interface ToolRequisitionModalProps {
  open: boolean;
  onClose: () => void;
  authToken?: string;
  activeUserId?: string;
  activeUserName?: string;
  activeUserDepartment?: string;
  activeUserRole?: string;
  defaultJobOrBuilding?: string;
  repairs?: RepairTicket[];
  employees?: Employee[];
  assets?: AssetRecord[];
  products?: StockProduct[];
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

const TOOL_UNITS = ['ชุด', 'เครื่อง', 'ตัว', 'อัน', 'กล่อง', 'เส้น', 'ชิ้น'];

const STEP_LABELS: ReadonlyArray<{ step: 1 | 2 | 3 | 4; short: string; title: string }> = [
  { step: 1, short: 'ถ่ายรูป & สแกน', title: 'ขั้นที่ 1: ถ่ายรูป & อ่านเครื่องมืออัตโนมัติ' },
  { step: 2, short: 'ตรวจผล & จำนวน', title: 'ขั้นที่ 2: ตรวจผลสแกน & ระบุจำนวน' },
  { step: 3, short: 'ใบงาน & กำหนดคืน', title: 'ขั้นที่ 3: ผูกใบงาน & กำหนดคืน' },
  { step: 4, short: 'สรุป & ยืนยัน', title: 'ขั้นที่ 4: สรุป & ยืนยันการเบิก' },
];

function formatLocalIsoDate(offsetDays = 0): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDefaultDueTime(): string {
  const date = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function formatThaiDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('th-TH', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function makeToolIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `TOOLREQ-${crypto.randomUUID().slice(0, 12).toUpperCase()}`;
  }
  return `TOOLREQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export const ToolRequisitionModal: React.FC<ToolRequisitionModalProps> = ({
  open,
  onClose,
  authToken = '',
  activeUserId = 'STAFF-USER',
  activeUserName = '',
  activeUserDepartment = '',
  activeUserRole = 'TECH',
  defaultJobOrBuilding = '',
  repairs = [],
  employees = [],
  assets = [],
  products = [],
  onNotify,
}) => {
  const adapter = useMemo(() => createCoreDataAdapter({ authToken }), [authToken]);

  const resolvedBorrowerName = useMemo(() => {
    if (activeUserName && activeUserName.trim()) return activeUserName.trim();
    const matched = employees.find(
      (e) => e.id === activeUserId || e.userId === activeUserId
    );
    return matched?.name || 'ช่างปฏิบัติการ';
  }, [activeUserId, activeUserName, employees]);

  const resolvedBorrowerDepartment = useMemo(() => {
    if (activeUserDepartment && activeUserDepartment.trim()) return activeUserDepartment.trim();
    const matched = employees.find(
      (e) =>
        e.id === activeUserId ||
        e.userId === activeUserId ||
        e.name.trim().toLowerCase() === resolvedBorrowerName.toLowerCase()
    );
    return matched?.department || 'ฝ่ายช่างปฏิบัติการ';
  }, [activeUserDepartment, activeUserId, employees, resolvedBorrowerName]);

  const actor: AuditActor = useMemo(
    () => ({
      id: activeUserId || 'STAFF-USER',
      name: resolvedBorrowerName,
      role: activeUserRole || 'TECH',
    }),
    [activeUserId, resolvedBorrowerName, activeUserRole]
  );

  // Permanently locked document metadata (regenerated per new requisition)
  const [requisitionId, setRequisitionId] = useState<string>(() => generateRequisitionId());
  const [borrowedAt, setBorrowedAt] = useState<string>(() => new Date().toISOString());
  const lockedStatusLabel = 'เบิกแล้ว';

  // 4-step wizard state
  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Photo + Vision/OCR state
  const [evidencePhotoUrl, setEvidencePhotoUrl] = useState('');
  const [compressionProgress, setCompressionProgress] =
    useState<ImageCompressionProgress | null>(null);
  const [compressionSummary, setCompressionSummary] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [scanCompleted, setScanCompleted] = useState(false);
  const [scanSucceeded, setScanSucceeded] = useState(false);
  const [scanConfidence, setScanConfidence] = useState<number>(0);
  const [scanBrandModel, setScanBrandModel] = useState<string>('');
  const [scanNotes, setScanNotes] = useState<string>('');
  const [scanFallbackReason, setScanFallbackReason] = useState<string>('');
  const [scanIsOffline, setScanIsOffline] = useState<boolean>(false);

  // Step 2: Tool info + Quantity
  const [toolName, setToolName] = useState('');
  const [toolCategory, setToolCategory] = useState<string>(TOOL_CATEGORIES[0]);
  const [toolCode, setToolCode] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('ชุด');

  // Step 3: Job/Building + Due Return Date/Time + Note
  const [jobOrBuilding, setJobOrBuilding] = useState(defaultJobOrBuilding || '');
  const [dueReturnDate, setDueReturnDate] = useState(() => formatLocalIsoDate(0));
  const [dueReturnTime, setDueReturnTime] = useState(() => formatDefaultDueTime());
  const [note, setNote] = useState('');

  // Submission & history states
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const pendingKeyRef = useRef<string | null>(null);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  const [records, setRecords] = useState<ToolRequisitionRecord[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ToolRequisitionStatus>('ALL');
  const [returningId, setReturningId] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const toolSuggestions = useMemo<ToolCatalogSuggestion[]>(() => {
    const items: ToolCatalogSuggestion[] = [];
    const seen = new Set<string>();
    for (const asset of assets) {
      const code = String(asset.code || asset.id || '').trim();
      const name = String(asset.name || '').trim();
      if (code && name && !seen.has(code.toLowerCase())) {
        seen.add(code.toLowerCase());
        items.push({
          code,
          name,
          category: asset.category || 'เครื่องมือช่างทั่วไป',
          unit: 'เครื่อง',
        });
      }
    }
    for (const prod of products) {
      const code = String(prod.sku || '').trim();
      const name = String(prod.name || '').trim();
      if (code && name && !seen.has(code.toLowerCase())) {
        seen.add(code.toLowerCase());
        items.push({
          code,
          name,
          category: prod.category || 'เครื่องมือช่างทั่วไป',
          unit: prod.unit || 'ชุด',
        });
      }
    }
    return items.slice(0, 80);
  }, [assets, products]);

  const fieldLocks = useMemo(
    () =>
      evaluateToolFieldLocks({
        confidence: scanConfidence,
        isOffline: scanIsOffline,
        scanSucceeded,
      }),
    [scanConfidence, scanIsOffline, scanSucceeded]
  );

  const stepAccess = useMemo(
    () =>
      evaluateToolRequisitionStepAccess({
        evidencePhotoUrl,
        scanCompleted,
        toolName,
        toolCategory,
        toolCode,
        quantity,
        jobOrBuilding,
        dueReturnDate,
        dueReturnTime,
      }),
    [
      evidencePhotoUrl,
      scanCompleted,
      toolName,
      toolCategory,
      toolCode,
      quantity,
      jobOrBuilding,
      dueReturnDate,
      dueReturnTime,
    ]
  );

  const loadRequisitions = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await adapter.listToolRequisitions({ forceRefresh: true, limit: 100 });
      setRecords(res.records);
    } catch {
      // Keep UI responsive on read fallback
    } finally {
      setLoadingList(false);
    }
  }, [adapter]);

  const resetWizardForNew = useCallback(() => {
    setRequisitionId(generateRequisitionId(new Date()));
    setBorrowedAt(new Date().toISOString());
    setCurrentStep(1);
    setEvidencePhotoUrl('');
    setCompressionProgress(null);
    setCompressionSummary('');
    setScanCompleted(false);
    setScanSucceeded(false);
    setScanConfidence(0);
    setScanBrandModel('');
    setScanNotes('');
    setScanFallbackReason('');
    setScanIsOffline(false);
    setToolName('');
    setToolCategory(TOOL_CATEGORIES[0]);
    setToolCode('');
    setQuantity('1');
    setUnit('ชุด');
    setDueReturnDate(formatLocalIsoDate(0));
    setDueReturnTime(formatDefaultDueTime());
    setNote('');
    pendingKeyRef.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    if (defaultJobOrBuilding) {
      setJobOrBuilding((prev) => prev || defaultJobOrBuilding);
    }
    setFormError('');
    setFormSuccess('');
    pendingKeyRef.current = null;
    void loadRequisitions();
  }, [open, defaultJobOrBuilding, loadRequisitions]);

  const activeRepairs = useMemo(
    () => repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น').slice(0, 40),
    [repairs]
  );

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'ALL') return records;
    return records.filter((rec) => rec.status === statusFilter);
  }, [records, statusFilter]);

  const stats = useMemo(() => {
    let issued = 0;
    let overdue = 0;
    let returned = 0;
    for (const r of records) {
      if (r.status === 'OVERDUE') overdue += 1;
      else if (r.status === 'RETURNED') returned += 1;
      else issued += 1;
    }
    return { total: records.length, issued, overdue, returned };
  }, [records]);

  const safePreviewEvidence = useMemo(
    () => sanitizeSafeEvidenceImageUrl(evidencePhotoUrl),
    [evidencePhotoUrl]
  );

  const handleSelectCatalogItem = (codeVal: string) => {
    if (fieldLocks.toolCode) return;
    setToolCode(codeVal);
    const matched = toolSuggestions.find(
      (item) => item.code.toLowerCase() === codeVal.trim().toLowerCase()
    );
    if (matched) {
      setToolName(matched.name);
      if (matched.category) setToolCategory(matched.category);
      if (matched.unit) setUnit(matched.unit);
    }
  };

  const handleRetakePhoto = () => {
    setEvidencePhotoUrl('');
    setCompressionProgress(null);
    setCompressionSummary('');
    setScanCompleted(false);
    setScanSucceeded(false);
    setScanConfidence(0);
    setScanBrandModel('');
    setScanNotes('');
    setScanFallbackReason('');
    setScanIsOffline(false);
    setToolName('');
    setToolCode('');
    setToolCategory(TOOL_CATEGORIES[0]);
    setFormError('');
    setCurrentStep(1);
  };

  const handleSelectPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setFormSuccess('');
    setCompressionSummary('');
    setScanFallbackReason('');
    setScanCompleted(false);
    setScanSucceeded(false);

    if (!file.type.startsWith('image/')) {
      setFormError('กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP)');
      e.target.value = '';
      return;
    }
    if (file.type === 'image/svg+xml') {
      setFormError('ไม่อนุญาตไฟล์ SVG เพื่อความปลอดภัย กรุณาใช้รูปถ่าย JPG, PNG หรือ WebP');
      e.target.value = '';
      return;
    }

    setCompressing(true);
    let safeUrl: string | undefined;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1024,
        maxHeight: 1024,
        maxSizeKB: 95,
        initialQuality: 0.78,
        onProgress: (p) => setCompressionProgress(p),
      });

      safeUrl = sanitizeSafeEvidenceImageUrl(compressed.dataUrl);
      if (!safeUrl) {
        throw new Error(
          'รูปภาพหลังบีบอัดยังมีขนาดใหญ่เกินกำหนด กรุณาเลือกรูปที่เล็กลงหรือลดความละเอียด'
        );
      }

      setEvidencePhotoUrl(safeUrl);
      setCompressionSummary(
        `บีบอัดสำเร็จ: ${formatFileSizeLabel(compressed.originalSizeBytes)} → ${formatFileSizeLabel(
          compressed.compressedSizeBytes
        )} (ประหยัด ${(Number(compressed.savedPercent) || 0).toLocaleString('th-TH')}%)`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บีบอัดรูปภาพหลักฐานไม่สำเร็จ');
      setCompressing(false);
      e.target.value = '';
      return;
    } finally {
      setCompressing(false);
      e.target.value = '';
    }

    // Step 1 auto-trigger Vision/OCR identification
    setAnalyzing(true);
    const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
    setScanIsOffline(offlineNow);
    try {
      const scanRes = await identifyToolFromImage({
        imageBase64: safeUrl,
        timeoutMs: TOOL_OCR_TIMEOUT_MS,
        isOffline: offlineNow,
        catalog: toolSuggestions,
      });

      setScanConfidence(scanRes.confidence);
      setScanBrandModel(scanRes.brandModel || '');
      setScanNotes(scanRes.notes || '');
      setScanSucceeded(scanRes.ok);
      setScanFallbackReason(scanRes.fallbackReason || '');
      setScanCompleted(true);

      if (scanRes.ok) {
        setToolName(scanRes.toolName);
        setToolCategory(scanRes.toolCategory || TOOL_CATEGORIES[0]);
        setToolCode(scanRes.toolCode);
        if (scanRes.estimatedQty && scanRes.estimatedQty >= 1) {
          setQuantity(String(scanRes.estimatedQty));
        }
      } else {
        setToolName('');
        setToolCode('');
      }

      // Automatically advance to Step 2 once scan completes
      setCurrentStep(2);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGoToStep = (targetStep: 1 | 2 | 3 | 4) => {
    if (targetStep <= stepAccess.maxUnlockedStep) {
      setFormError('');
      setCurrentStep(targetStep);
    }
  };

  const handleNextStep = () => {
    setFormError('');
    if (currentStep === 1) {
      if (!stepAccess.step1Done) {
        setFormError(stepAccess.stepErrors[1] || 'กรุณาถ่ายรูปเครื่องมือก่อน');
        return;
      }
      setCurrentStep(2);
      return;
    }
    if (currentStep === 2) {
      if (!stepAccess.step2Done) {
        setFormError(stepAccess.stepErrors[2] || 'กรุณาตรวจสอบข้อมูลเครื่องมือและจำนวนที่เบิก');
        return;
      }
      setCurrentStep(3);
      return;
    }
    if (currentStep === 3) {
      if (!stepAccess.step3Done) {
        setFormError(stepAccess.stepErrors[3] || 'กรุณาระบุใบงานและกำหนดคืนที่ถูกต้อง');
        return;
      }
      setCurrentStep(4);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;
    if (currentStep !== 4 || stepAccess.maxUnlockedStep < 4) {
      handleNextStep();
      return;
    }

    setFormError('');
    setFormSuccess('');

    const parsedQty = parseInt(quantity, 10);
    const dueCheck = validateDueReturnDateTime(dueReturnDate, dueReturnTime);
    if (!dueCheck.valid) {
      const msg = dueCheck.error || 'วัน-เวลากำหนดคืนไม่ถูกต้อง';
      setFormError(msg);
      reportValidationError('ยืนยันใบเบิกเครื่องมือ', ['วัน-เวลากำหนดคืน'], msg);
      setCurrentStep(3);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const idempotencyKey = pendingKeyRef.current || makeToolIdempotencyKey();
    pendingKeyRef.current = idempotencyKey;
    const identificationMode: ToolIdentificationMode = fieldLocks.identificationMode;
    const borrowDateIso = borrowedAt.slice(0, 10);

    try {
      const result = await adapter.createToolRequisition(
        {
          requisitionId,
          toolCode: toolCode.trim(),
          toolName: toolName.trim(),
          toolCategory: toolCategory.trim() || TOOL_CATEGORIES[0],
          requesterName: resolvedBorrowerName,
          borrowerDepartment: resolvedBorrowerDepartment,
          jobOrBuilding: jobOrBuilding.trim(),
          quantity: parsedQty,
          unit: unit.trim() || 'ชุด',
          borrowDate: borrowDateIso,
          borrowedAt,
          dueReturnDate,
          dueReturnTime,
          note: note.trim() || undefined,
          evidencePhotoUrl: safePreviewEvidence || undefined,
          scanConfidence,
          identificationMode,
          idempotencyKey,
        },
        actor
      );

      pendingKeyRef.current = null;
      const modeTag =
        identificationMode === 'MANUAL_FALLBACK'
          ? ' [MANUAL_FALLBACK]'
          : ` [AI ล็อกอัตโนมัติ ${(Number(scanConfidence) || 0).toLocaleString('th-TH')}%]`;
      const msg = result.deduplicated
        ? `ป้องกันการบันทึกใบเบิกซ้ำ (${result.record.toolCode}) เรียบร้อยแล้ว`
        : `บันทึกใบเบิก ${requisitionId} · ${result.record.toolCode} (${result.record.toolName}) จำนวน ${(Number(result.record.quantity) || 0).toLocaleString('th-TH')} ${result.record.unit} ลง 12_safety_measurements_log${modeTag} แล้ว`;
      setFormSuccess(msg);
      onNotify?.(msg, 'success');

      resetWizardForNew();
      await loadRequisitions();
    } catch (err) {
      pendingKeyRef.current = null;
      const msg = err instanceof Error ? err.message : 'บันทึกใบเบิกเครื่องมือไม่สำเร็จ';
      setFormError(msg);
      onNotify?.(msg, 'error');
      reportActionError(err, { actionName: 'ยืนยันใบเบิกเครื่องมือ' });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleMarkReturned = async (rec: ToolRequisitionRecord) => {
    if (returningId) return;
    setReturningId(rec.id);
    setFormError('');
    try {
      await adapter.markToolRequisitionReturned(
        {
          requisitionId: rec.id,
          returnNote: `รับคืนครบ ${(Number(rec.quantity) || 0).toLocaleString('th-TH')} ${rec.unit}`,
        },
        actor
      );
      const msg = `ยืนยันรับคืนเครื่องมือ ${rec.toolCode} (${rec.toolName}) เรียบร้อยแล้ว`;
      setFormSuccess(msg);
      onNotify?.(msg, 'success');
      await loadRequisitions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกรับคืนเครื่องมือไม่สำเร็จ';
      setFormError(msg);
      reportActionError(err, { actionName: 'ยืนยันรับคืนเครื่องมือ' });
    } finally {
      setReturningId(null);
    }
  };

  if (!open) return null;

  const progressPercent = (currentStep / 4) * 100;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ใบเบิกเครื่องมือ 4 ขั้น (AI Auto-Identify)"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                ใบเบิกเครื่องมือ 4 ขั้น (ถ่ายรูป · อ่านอัตโนมัติ · ล็อกช่อง)
              </h3>
              <p className="truncate text-[11px] text-slate-500">
                บันทึกลงแท็บเดิม 12_safety_measurements_log พร้อม idempotency_key และ Append-Only Audit Log
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างใบเบิกเครื่องมือ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5">
          {formError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
            >
              <span>{formError}</span>
              <button type="button" onClick={() => setFormError('')} aria-label="ปิดข้อผิดพลาด">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {formSuccess && (
            <div
              role="status"
              className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
            >
              <span>{formSuccess}</span>
              <button type="button" onClick={() => setFormSuccess('')} aria-label="ปิดข้อความสำเร็จ">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* 4-Step Progressive Disclosure Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-blue-200 bg-blue-50/30 p-3.5 sm:p-4 space-y-4"
            data-testid="tool-requisition-form"
          >
            {/* Progress Bar + Stepper Pills */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#0B3D91]">
                  {STEP_LABELS[currentStep - 1].title}
                </span>
                <span className="font-mono font-bold text-slate-600">
                  ขั้น {currentStep}/4 ({(Number(progressPercent) || 0).toLocaleString('th-TH')}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-[#0B3D91] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {STEP_LABELS.map((item) => {
                  const unlocked = item.step <= stepAccess.maxUnlockedStep;
                  const active = currentStep === item.step;
                  const done = item.step < currentStep && unlocked;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handleGoToStep(item.step)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                        active
                          ? 'border-[#0B3D91] bg-[#0B3D91] text-white shadow-xs'
                          : done
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : unlocked
                              ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {!unlocked ? (
                        <Lock className="h-3 w-3 shrink-0" />
                      ) : done ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <span className="font-mono">{item.step}.</span>
                      )}
                      <span className="truncate">{item.short}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Permanently Locked Document Header Fields (Always readOnly + Lock icon) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700">
                  <Lock className="h-3.5 w-3.5 text-[#0B3D91]" />
                  ข้อมูลใบเบิกที่ระบบสร้างและล็อกถาวร
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-[#0B3D91]">
                  <Lock className="h-2.5 w-2.5" />
                  สถานะ: {lockedStatusLabel}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <div>
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <Lock className="h-2.5 w-2.5" /> เลขใบเบิก (requisitionId)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={requisitionId}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-xs font-bold text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <Lock className="h-2.5 w-2.5" /> ผู้เบิก (borrowerName)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={resolvedBorrowerName}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <Lock className="h-2.5 w-2.5" /> แผนก (borrowerDepartment)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={resolvedBorrowerDepartment}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                    <Lock className="h-2.5 w-2.5" /> เวลาเบิก (borrowedAt)
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={formatThaiDateTime(borrowedAt)}
                    className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-700 cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            {/* STEP 1: Capture Photo & Auto AI Vision/OCR */}
            {currentStep === 1 && (
              <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                      <Camera className="h-4 w-4 text-[#0B3D91]" />
                      ถ่ายหรือแนบรูปเครื่องมือที่ต้องการเบิก *
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ระบบจะบีบอัดภาพฝั่ง Client และส่งวิเคราะห์ชนิดเครื่องมืออัตโนมัติ (Timeout 18 วินาที พร้อมโหมดสำรองเมื่อออฟไลน์)
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[10px] font-bold text-emerald-800">
                    <Sparkles className="h-3 w-3" />
                    AI Vision/OCR (mode: tool_identify)
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  capture="environment"
                  onChange={handleSelectPhotoFile}
                  className="hidden"
                />

                <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/40 p-6 text-center space-y-3">
                  {safePreviewEvidence ? (
                    <img
                      src={safePreviewEvidence}
                      alt="รูปเครื่องมือที่ถ่าย"
                      className="max-h-48 rounded-xl border border-slate-200 object-contain bg-white shadow-xs"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0B3D91]/10 text-[#0B3D91]">
                      <Camera className="h-7 w-7" />
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={compressing || analyzing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0B3D91] px-5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 shadow-sm"
                  >
                    {compressing || analyzing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    <span>
                      {compressing
                        ? 'กำลังบีบอัดรูปภาพ...'
                        : analyzing
                          ? 'กำลังให้ AI วิเคราะห์เครื่องมือ...'
                          : safePreviewEvidence
                            ? 'ถ่ายรูปใหม่ / เปลี่ยนรูป'
                            : 'ถ่ายรูป / แนบรูปเครื่องมือ (บังคับ)'}
                    </span>
                  </button>

                  {compressionProgress && compressing && (
                    <p className="text-xs text-slate-600">
                      {compressionProgress.label} (
                      {(Number(compressionProgress.percent) || 0).toLocaleString('th-TH')}%)
                    </p>
                  )}
                  {compressionSummary && !compressing && (
                    <p className="text-xs font-semibold text-emerald-700">{compressionSummary}</p>
                  )}
                </div>
              </div>
            )}

            {/* STEP 2: Review AI Scan Result + Lock Fields + Quantity */}
            {currentStep === 2 && (
              <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {safePreviewEvidence && (
                      <img
                        src={safePreviewEvidence}
                        alt="รูปเครื่องมือ"
                        className="h-14 w-14 rounded-xl border border-slate-200 object-cover bg-slate-50"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-900">ผลวิเคราะห์จากรูปภาพ</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                            scanConfidence >= TOOL_AI_LOCK_CONFIDENCE_THRESHOLD
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          ความมั่นใจ {(Number(scanConfidence) || 0).toLocaleString('th-TH')}%
                        </span>
                        {scanBrandModel && (
                          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-[#0B3D91]">
                            รุ่น/ยี่ห้อ: {scanBrandModel}
                          </span>
                        )}
                      </div>
                      {scanNotes && (
                        <p className="mt-0.5 text-[11px] text-slate-600">{scanNotes}</p>
                      )}
                      {fieldLocks.toolName ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          <Lock className="h-3 w-3" />
                          AI อ่านอัตโนมัติ (ล็อกแล้ว)
                        </span>
                      ) : (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          MANUAL_FALLBACK — ปลดล็อกเฉพาะช่องเลือกเครื่องมือ
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleRetakePhoto}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#0B3D91]" />
                    ถ่ายรูปใหม่
                  </button>
                </div>

                {scanFallbackReason && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {scanFallbackReason} (ระบบจะบันทึกสถานะ <strong>MANUAL_FALLBACK</strong> ลง Audit Log)
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {/* Tool Code */}
                  <div>
                    <label
                      htmlFor="tool-req-code"
                      className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                    >
                      {fieldLocks.toolCode && <Lock className="h-3 w-3 text-emerald-700" />}
                      รหัสอ้างอิงเครื่องมือ *
                    </label>
                    <input
                      id="tool-req-code"
                      list={fieldLocks.toolCode ? undefined : 'tool-req-code-options'}
                      type="text"
                      readOnly={fieldLocks.toolCode}
                      value={toolCode}
                      onChange={(e) => handleSelectCatalogItem(e.target.value)}
                      placeholder="เลือกจากคลังหรือกรอกรหัส เช่น TOOL-MM-01"
                      required
                      className={`mt-1 min-h-[42px] w-full rounded-xl border px-3 font-mono text-xs ${
                        fieldLocks.toolCode
                          ? 'border-emerald-200 bg-emerald-50/50 text-slate-800 font-bold cursor-not-allowed'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                    <datalist id="tool-req-code-options">
                      {toolSuggestions.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.code} — {item.name}
                        </option>
                      ))}
                    </datalist>
                  </div>

                  {/* Tool Name */}
                  <div>
                    <label
                      htmlFor="tool-req-name"
                      className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                    >
                      {fieldLocks.toolName && <Lock className="h-3 w-3 text-emerald-700" />}
                      ชื่อเครื่องมือ *
                    </label>
                    <input
                      id="tool-req-name"
                      type="text"
                      readOnly={fieldLocks.toolName}
                      value={toolName}
                      onChange={(e) => !fieldLocks.toolName && setToolName(e.target.value)}
                      placeholder="เช่น คลิปแอมป์ Fluke 376"
                      required
                      className={`mt-1 min-h-[42px] w-full rounded-xl border px-3 text-xs ${
                        fieldLocks.toolName
                          ? 'border-emerald-200 bg-emerald-50/50 text-slate-800 font-bold cursor-not-allowed'
                          : 'border-slate-300 bg-white text-slate-900'
                      }`}
                    />
                  </div>

                  {/* Tool Category */}
                  <div>
                    <label
                      htmlFor="tool-req-category"
                      className="flex items-center gap-1 text-xs font-semibold text-slate-700"
                    >
                      {fieldLocks.toolCategory && <Lock className="h-3 w-3 text-emerald-700" />}
                      หมวดหมู่เครื่องมือ *
                    </label>
                    {fieldLocks.toolCategory ? (
                      <input
                        id="tool-req-category"
                        type="text"
                        readOnly
                        value={toolCategory}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 text-xs font-bold text-slate-800 cursor-not-allowed"
                      />
                    ) : (
                      <select
                        id="tool-req-category"
                        value={toolCategory}
                        onChange={(e) => setToolCategory(e.target.value)}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                      >
                        {TOOL_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* Quantity & Unit (Always editable in Step 2) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label htmlFor="tool-req-qty" className="block text-xs font-bold text-[#0B3D91]">
                      จำนวนที่เบิก (&gt; 0) *
                    </label>
                    <input
                      id="tool-req-qty"
                      type="number"
                      min={1}
                      step={1}
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      required
                      className="mt-1 min-h-[42px] w-full rounded-xl border-2 border-blue-300 bg-white px-3 font-mono text-sm font-bold text-slate-900 tabular-nums focus:border-[#0B3D91] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="tool-req-unit" className="block text-xs font-semibold text-slate-700">
                      หน่วยนับ
                    </label>
                    <input
                      id="tool-req-unit"
                      list="tool-req-unit-list"
                      type="text"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                    <datalist id="tool-req-unit-list">
                      {TOOL_UNITS.map((u) => (
                        <option key={u} value={u} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Job/Building + Due Return Date/Time */}
            {currentStep === 3 && (
              <div className="rounded-xl border border-blue-200 bg-white p-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="tool-req-job" className="block text-xs font-bold text-slate-700">
                      ใบงาน / อาคารที่ใช้งาน *
                    </label>
                    <input
                      id="tool-req-job"
                      list="tool-req-jobs"
                      type="text"
                      value={jobOrBuilding}
                      onChange={(e) => setJobOrBuilding(e.target.value)}
                      placeholder="เช่น REP-1024 หรือ อาคาร A ชั้น 3 ห้องเครื่อง AHU"
                      required
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                    />
                    <datalist id="tool-req-jobs">
                      {activeRepairs.map((r) => (
                        <option key={r.id} value={`${r.id} (${r.department})`} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label
                      htmlFor="tool-req-due-date"
                      className="block text-xs font-bold text-slate-700"
                    >
                      วันที่กำหนดคืน (ห้ามย้อนหลัง) *
                    </label>
                    <input
                      id="tool-req-due-date"
                      type="date"
                      value={dueReturnDate}
                      min={formatLocalIsoDate(0)}
                      onChange={(e) => setDueReturnDate(e.target.value)}
                      required
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="tool-req-due-time"
                      className="block text-xs font-bold text-slate-700"
                    >
                      เวลากำหนดคืน (ห้ามย้อนหลัง) *
                    </label>
                    <input
                      id="tool-req-due-time"
                      type="time"
                      value={dueReturnTime}
                      onChange={(e) => setDueReturnTime(e.target.value)}
                      required
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="tool-req-note" className="block text-xs font-semibold text-slate-700">
                      หมายเหตุ / สภาพเครื่องมือก่อนเบิก (ไม่บังคับ)
                    </label>
                    <input
                      id="tool-req-note"
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="เช่น พร้อมแบตเตอรี่ 2 ก้อน + สายวัดครบชุด"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: Summary Card & Confirm */}
            {currentStep === 4 && (
              <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    <span className="text-sm font-bold text-slate-900">
                      ตรวจสอบสรุปใบเบิกก่อนยืนยัน
                    </span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      fieldLocks.identificationMode === 'AI_AUTO_LOCK'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {fieldLocks.identificationMode === 'AI_AUTO_LOCK'
                      ? `AI อ่านอัตโนมัติ (ล็อกแล้ว ${(Number(scanConfidence) || 0).toLocaleString('th-TH')}%)`
                      : 'MANUAL_FALLBACK (บันทึก Audit Log)'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-4">
                  {safePreviewEvidence && (
                    <img
                      src={safePreviewEvidence}
                      alt="รูปหลักฐานการเบิกเครื่องมือ"
                      className="h-32 w-full sm:w-32 rounded-xl border border-slate-200 object-cover bg-slate-50 shrink-0"
                    />
                  )}
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">เลขใบเบิก / สถานะ</div>
                      <div className="font-mono font-bold text-[#0B3D91]">
                        {requisitionId} · {lockedStatusLabel}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">ผู้เบิก / แผนก</div>
                      <div className="font-bold text-slate-900">
                        {resolvedBorrowerName} ({resolvedBorrowerDepartment})
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">เครื่องมือ / รหัส / หมวดหมู่</div>
                      <div className="font-bold text-slate-900">
                        {toolName} ({toolCode})
                      </div>
                      <div className="text-[11px] text-slate-600">{toolCategory}</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">จำนวนที่เบิก</div>
                      <div className="font-mono text-sm font-black text-[#0B3D91]">
                        {(Number(quantity) || 0).toLocaleString('th-TH')} {unit}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">ใบงาน / อาคาร</div>
                      <div className="font-bold text-slate-900">{jobOrBuilding}</div>
                    </div>
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <div className="text-[10px] text-slate-500">กำหนดคืน</div>
                      <div className="font-mono font-bold text-slate-900 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#0B3D91]" />
                        {dueReturnDate} {dueReturnTime} น.
                      </div>
                    </div>
                  </div>
                </div>
                {note.trim() && (
                  <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <strong>หมายเหตุ:</strong> {note.trim()}
                  </div>
                )}
              </div>
            )}

            {/* Wizard Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                {currentStep > 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    ย้อนกลับ
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ปิดหน้าต่าง
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {currentStep < 4 ? (
                  <button
                    type="button"
                    disabled={
                      compressing ||
                      analyzing ||
                      (currentStep === 1 && !stepAccess.step1Done) ||
                      (currentStep === 2 && !stepAccess.step2Done) ||
                      (currentStep === 3 && !stepAccess.step3Done)
                    }
                    onClick={handleNextStep}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-50"
                  >
                    <span>ถัดไป (ขั้นที่ {currentStep + 1})</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={submitting || compressing || analyzing}
                    data-testid="tool-requisition-submit-btn"
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>กำลังบันทึกใบเบิก...</span>
                      </>
                    ) : (
                      <>
                        <ClipboardList className="h-4 w-4" />
                        <span>ยืนยันบันทึกใบเบิกเครื่องมือ</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>

          {/* Recent Tool Requisition Ledger */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-xs font-bold text-slate-900 sm:text-sm">
                  ประวัติใบเบิกเครื่องมือ ({(Number(stats.total) || 0).toLocaleString('th-TH')} รายการ)
                </h4>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                  กำลังเบิก {(Number(stats.issued) || 0).toLocaleString('th-TH')}
                </span>
                {stats.overdue > 0 && (
                  <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                    เกินกำหนดคืน {(Number(stats.overdue) || 0).toLocaleString('th-TH')}
                  </span>
                )}
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  คืนแล้ว {(Number(stats.returned) || 0).toLocaleString('th-TH')}
                </span>
              </div>

              <select
                aria-label="กรองสถานะใบเบิกเครื่องมือ"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ToolRequisitionStatus)}
                className="min-h-[34px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-700"
              >
                <option value="ALL">ทุกสถานะ</option>
                <option value="ISSUED">กำลังเบิกใช้งาน</option>
                <option value="OVERDUE">เกินกำหนดคืน</option>
                <option value="RETURNED">รับคืนแล้ว</option>
              </select>
            </div>

            {loadingList ? (
              <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                กำลังโหลดประวัติใบเบิกเครื่องมือ...
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
                ยังไม่มีประวัติใบเบิกเครื่องมือในเงื่อนไขที่เลือก
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {filteredRecords.slice(0, 30).map((rec) => {
                  const safeImg = sanitizeSafeEvidenceImageUrl(rec.evidencePhotoUrl);
                  return (
                    <div
                      key={rec.id}
                      className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {safeImg ? (
                          <button
                            type="button"
                            onClick={() => setPreviewPhotoUrl(safeImg)}
                            className="shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:opacity-90"
                            title="ดูรูปหลักฐานขนาดใหญ่"
                          >
                            <img
                              src={safeImg}
                              alt={`หลักฐานใบเบิก ${rec.toolCode}`}
                              className="h-14 w-14 object-cover"
                            />
                          </button>
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-slate-400">
                            <Wrench className="h-5 w-5" />
                          </div>
                        )}

                        <div className="min-w-0 space-y-1 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {rec.requisitionId && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                {rec.requisitionId}
                              </span>
                            )}
                            <span className="font-mono font-bold text-[#0B3D91]">{rec.toolCode}</span>
                            <span className="font-bold text-slate-900">{rec.toolName}</span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {(Number(rec.quantity) || 0).toLocaleString('th-TH')} {rec.unit}
                            </span>
                            {rec.identificationMode === 'MANUAL_FALLBACK' && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                MANUAL_FALLBACK
                              </span>
                            )}
                            {rec.status === 'RETURNED' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                คืนแล้ว
                              </span>
                            ) : rec.status === 'OVERDUE' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                <AlertTriangle className="h-3 w-3" />
                                เกินกำหนดคืน
                              </span>
                            ) : (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                                เบิกแล้ว
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-600">
                            ผู้เบิก: <strong>{rec.requesterName}</strong>
                            {rec.borrowerDepartment ? ` (${rec.borrowerDepartment})` : ''} · งาน/อาคาร:{' '}
                            <strong>{rec.jobOrBuilding}</strong>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="h-3 w-3" />
                              {rec.borrowDate} → คืน {rec.dueReturnDate}
                              {rec.dueReturnTime ? ` ${rec.dueReturnTime}` : ''}
                            </span>
                            {rec.note && <span>· {rec.note}</span>}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                        {safeImg && safeImg.startsWith('http') && (
                          <a
                            href={safeImg}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3 w-3" />
                            เปิดลิงก์
                          </a>
                        )}
                        {rec.status !== 'RETURNED' && (
                          <button
                            type="button"
                            disabled={returningId === rec.id}
                            onClick={() => void handleMarkReturned(rec)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            <RotateCcw className="h-3 w-3" />
                            {returningId === rec.id ? 'กำลังรับคืน...' : 'ยืนยันรับคืน'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Preview for Safe Evidence Image */}
      {previewPhotoUrl && sanitizeSafeEvidenceImageUrl(previewPhotoUrl) && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setPreviewPhotoUrl(null)}
        >
          <div
            className="relative max-h-[88vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              aria-label="ปิดภาพตัวอย่าง"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/75 text-white hover:bg-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={sanitizeSafeEvidenceImageUrl(previewPhotoUrl)}
              alt="ภาพหลักฐานใบเบิกเครื่องมือขนาดใหญ่"
              className="max-h-[82vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
