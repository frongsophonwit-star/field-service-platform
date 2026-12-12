import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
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
  ToolRequisitionRecord,
  ToolRequisitionStatus,
} from '../types';
import {
  compressImageFile,
  formatFileSizeLabel,
  type ImageCompressionProgress,
} from '../utils/imageCompressor';

export interface ToolRequisitionModalProps {
  open: boolean;
  onClose: () => void;
  authToken?: string;
  activeUserId?: string;
  activeUserName?: string;
  activeUserRole?: string;
  defaultJobOrBuilding?: string;
  repairs?: RepairTicket[];
  employees?: Employee[];
  assets?: AssetRecord[];
  products?: StockProduct[];
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

const TOOL_UNITS = ['ชุด', 'เครื่อง', 'ตัว', 'อัน', 'กล่อง', 'เส้น', 'ชิ้น'];

function formatLocalIsoDate(offsetDays = 0): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + offsetDays);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
  activeUserRole = 'TECH',
  defaultJobOrBuilding = '',
  repairs = [],
  employees = [],
  assets = [],
  products = [],
  onNotify,
}) => {
  const adapter = useMemo(() => createCoreDataAdapter({ authToken }), [authToken]);
  const actor: AuditActor = useMemo(
    () => ({
      id: activeUserId || 'STAFF-USER',
      name: activeUserName || 'ช่างปฏิบัติการ',
      role: activeUserRole || 'TECH',
    }),
    [activeUserId, activeUserName, activeUserRole]
  );

  // Form states
  const [toolCode, setToolCode] = useState('');
  const [toolName, setToolName] = useState('');
  const [requesterName, setRequesterName] = useState(activeUserName || '');
  const [jobOrBuilding, setJobOrBuilding] = useState(defaultJobOrBuilding || '');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('ชุด');
  const [borrowDate, setBorrowDate] = useState(() => formatLocalIsoDate(0));
  const [dueReturnDate, setDueReturnDate] = useState(() => formatLocalIsoDate(1));
  const [note, setNote] = useState('');

  // Evidence photo states (client-compressed file OR safe https:// URL)
  const [photoMode, setPhotoMode] = useState<'upload' | 'url'>('upload');
  const [evidencePhotoUrl, setEvidencePhotoUrl] = useState('');
  const [externalUrlInput, setExternalUrlInput] = useState('');
  const [compressionProgress, setCompressionProgress] = useState<ImageCompressionProgress | null>(null);
  const [compressionSummary, setCompressionSummary] = useState('');
  const [compressing, setCompressing] = useState(false);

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

  useEffect(() => {
    if (!open) return;
    setRequesterName((prev) => prev || activeUserName || '');
    if (defaultJobOrBuilding) {
      setJobOrBuilding((prev) => prev || defaultJobOrBuilding);
    }
    setFormError('');
    setFormSuccess('');
    pendingKeyRef.current = null;
    void loadRequisitions();
  }, [open, activeUserName, defaultJobOrBuilding, loadRequisitions]);

  const toolSuggestions = useMemo(() => {
    const items: Array<{ code: string; name: string; unit?: string }> = [];
    const seen = new Set<string>();
    for (const asset of assets) {
      const code = String(asset.code || asset.id || '').trim();
      const name = String(asset.name || '').trim();
      if (code && name && !seen.has(code.toLowerCase())) {
        seen.add(code.toLowerCase());
        items.push({ code, name, unit: 'เครื่อง' });
      }
    }
    for (const prod of products) {
      const code = String(prod.sku || '').trim();
      const name = String(prod.name || '').trim();
      if (code && name && !seen.has(code.toLowerCase())) {
        seen.add(code.toLowerCase());
        items.push({ code, name, unit: prod.unit || 'ชุด' });
      }
    }
    return items.slice(0, 60);
  }, [assets, products]);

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

  const handleToolCodeChange = (val: string) => {
    setToolCode(val);
    const matched = toolSuggestions.find(
      (item) => item.code.toLowerCase() === val.trim().toLowerCase()
    );
    if (matched) {
      if (!toolName.trim()) setToolName(matched.name);
      if (matched.unit) setUnit(matched.unit);
    }
  };

  const handleSelectPhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setCompressionSummary('');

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
    try {
      // Compress tightly on client so base64 stays safely under Sheet / localStorage caps (~120KB)
      const compressed = await compressImageFile(file, {
        maxWidth: 1024,
        maxHeight: 1024,
        maxSizeKB: 95,
        initialQuality: 0.78,
        onProgress: (p) => setCompressionProgress(p),
      });

      const safeUrl = sanitizeSafeEvidenceImageUrl(compressed.dataUrl);
      if (!safeUrl) {
        throw new Error(
          'รูปภาพหลังบีบอัดยังมีขนาดใหญ่เกินกำหนด กรุณาเลือกรูปที่เล็กลงหรือลดความละเอียด'
        );
      }

      setEvidencePhotoUrl(safeUrl);
      setExternalUrlInput('');
      setCompressionSummary(
        `บีบอัดสำเร็จ: ${formatFileSizeLabel(compressed.originalSizeBytes)} → ${formatFileSizeLabel(
          compressed.compressedSizeBytes
        )} (ประหยัด ${(Number(compressed.savedPercent) || 0).toLocaleString('th-TH')}%)`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บีบอัดรูปภาพหลักฐานไม่สำเร็จ');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleApplyExternalUrl = () => {
    setFormError('');
    const trimmed = externalUrlInput.trim();
    if (!trimmed) {
      setEvidencePhotoUrl('');
      setCompressionSummary('');
      return;
    }
    const safe = sanitizeSafeEvidenceImageUrl(trimmed);
    if (!safe) {
      setFormError(
        'URL รูปภาพไม่ปลอดภัยหรือรูปแบบไม่ถูกต้อง (อนุญาตเฉพาะ https:// หรือ http:// ที่ถูกต้อง และบล็อก javascript:/data:text/html)'
      );
      return;
    }
    setEvidencePhotoUrl(safe);
    setCompressionSummary('ตรวจสอบลิงก์รูปภาพปลอดภัยแล้ว');
  };

  const handleClearEvidence = () => {
    setEvidencePhotoUrl('');
    setExternalUrlInput('');
    setCompressionProgress(null);
    setCompressionSummary('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || submitting) return;

    setFormError('');
    setFormSuccess('');

    // Validate external URL if user typed one without pressing apply
    let finalPhotoUrl = evidencePhotoUrl;
    if (photoMode === 'url' && externalUrlInput.trim() && !evidencePhotoUrl) {
      const safe = sanitizeSafeEvidenceImageUrl(externalUrlInput.trim());
      if (!safe) {
        setFormError(
          'URL รูปภาพไม่ปลอดภัย (อนุญาตเฉพาะ https:// หรือ http:// ที่ถูกต้องเท่านั้น)'
        );
        return;
      }
      finalPhotoUrl = safe;
    }

    const parsedQty = parseInt(quantity, 10);
    if (!toolCode.trim()) {
      setFormError('กรุณาระบุรหัสเครื่องมือ');
      return;
    }
    if (!toolName.trim()) {
      setFormError('กรุณาระบุชื่อเครื่องมือ');
      return;
    }
    if (!requesterName.trim()) {
      setFormError('กรุณาระบุชื่อผู้เบิกเครื่องมือ');
      return;
    }
    if (!jobOrBuilding.trim()) {
      setFormError('กรุณาระบุเลขใบงานหรืออาคาร/พื้นที่');
      return;
    }
    if (!Number.isInteger(parsedQty) || parsedQty < 1) {
      setFormError('จำนวนที่เบิกต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
      return;
    }
    if (!borrowDate || !dueReturnDate) {
      setFormError('กรุณาระบุวันที่เบิกและวันที่กำหนดคืน');
      return;
    }
    if (dueReturnDate < borrowDate) {
      setFormError('วันที่กำหนดคืนต้องไม่น้อยกว่าวันที่เบิกเครื่องมือ');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const idempotencyKey = pendingKeyRef.current || makeToolIdempotencyKey();
    pendingKeyRef.current = idempotencyKey;

    try {
      const result = await adapter.createToolRequisition(
        {
          toolCode: toolCode.trim(),
          toolName: toolName.trim(),
          requesterName: requesterName.trim(),
          jobOrBuilding: jobOrBuilding.trim(),
          quantity: parsedQty,
          unit: unit.trim() || 'ชุด',
          borrowDate,
          dueReturnDate,
          note: note.trim() || undefined,
          evidencePhotoUrl: finalPhotoUrl || undefined,
          idempotencyKey,
        },
        actor
      );

      pendingKeyRef.current = null;
      const msg = result.deduplicated
        ? `ป้องกันการบันทึกใบเบิกซ้ำ (${result.record.toolCode}) เรียบร้อยแล้ว`
        : `บันทึกใบเบิกเครื่องมือ ${result.record.toolCode} (${result.record.toolName}) จำนวน ${(Number(result.record.quantity) || 0).toLocaleString('th-TH')} ${result.record.unit} ลง 12_safety_measurements_log พร้อม Audit Log แล้ว`;
      setFormSuccess(msg);
      onNotify?.(msg, 'success');

      setToolCode('');
      setToolName('');
      setQuantity('1');
      setNote('');
      handleClearEvidence();
      await loadRequisitions();
    } catch (err) {
      pendingKeyRef.current = null;
      const msg = err instanceof Error ? err.message : 'บันทึกใบเบิกเครื่องมือไม่สำเร็จ';
      setFormError(msg);
      onNotify?.(msg, 'error');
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
    } finally {
      setReturningId(null);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ใบเบิกเครื่องมือ (Tool Requisition)"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
              <Wrench className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-slate-900 sm:text-base">
                ใบเบิกเครื่องมือ (Tool Requisition) + แนบรูปภาพหลักฐาน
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
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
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

          {/* Requisition Form */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-blue-200 bg-blue-50/35 p-4 space-y-4"
            data-testid="tool-requisition-form"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#0B3D91]">กรอกข้อมูลใบเบิกเครื่องมือ</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                <ShieldCheck className="h-3 w-3 text-emerald-600" />
                บีบอัดรูปฝั่ง Client + กรอง URL ปลอดภัย
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="tool-req-code" className="block text-xs font-semibold text-slate-700">
                  รหัสเครื่องมือ *
                </label>
                <input
                  id="tool-req-code"
                  list="tool-req-code-options"
                  type="text"
                  value={toolCode}
                  onChange={(e) => handleToolCodeChange(e.target.value)}
                  placeholder="เช่น TOOL-MM-01"
                  required
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
                />
                <datalist id="tool-req-code-options">
                  {toolSuggestions.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} — {item.name}
                    </option>
                  ))}
                </datalist>
              </div>

              <div className="lg:col-span-2">
                <label htmlFor="tool-req-name" className="block text-xs font-semibold text-slate-700">
                  ชื่อเครื่องมือ / อุปกรณ์ *
                </label>
                <input
                  id="tool-req-name"
                  type="text"
                  value={toolName}
                  onChange={(e) => setToolName(e.target.value)}
                  placeholder="เช่น คลิปแอมป์ Fluke 376, สว่านโรตารี่ไร้สาย, เกจวัดน้ำยา R32"
                  required
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="tool-req-requester" className="block text-xs font-semibold text-slate-700">
                  ผู้เบิกเครื่องมือ *
                </label>
                <input
                  id="tool-req-requester"
                  list="tool-req-employees"
                  type="text"
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder="ชื่อช่างผู้เบิก"
                  required
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                />
                <datalist id="tool-req-employees">
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.name} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="tool-req-job" className="block text-xs font-semibold text-slate-700">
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

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="tool-req-qty" className="block text-xs font-semibold text-slate-700">
                    จำนวน *
                  </label>
                  <input
                    id="tool-req-qty"
                    type="number"
                    min={1}
                    step={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="tool-req-unit" className="block text-xs font-semibold text-slate-700">
                    หน่วย
                  </label>
                  <input
                    id="tool-req-unit"
                    list="tool-req-unit-list"
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  />
                  <datalist id="tool-req-unit-list">
                    {TOOL_UNITS.map((u) => (
                      <option key={u} value={u} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="tool-req-borrow-date" className="block text-xs font-semibold text-slate-700">
                    วันที่เบิก *
                  </label>
                  <input
                    id="tool-req-borrow-date"
                    type="date"
                    value={borrowDate}
                    onChange={(e) => setBorrowDate(e.target.value)}
                    required
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2 font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label htmlFor="tool-req-due-date" className="block text-xs font-semibold text-slate-700">
                    กำหนดคืน *
                  </label>
                  <input
                    id="tool-req-due-date"
                    type="date"
                    value={dueReturnDate}
                    min={borrowDate}
                    onChange={(e) => setDueReturnDate(e.target.value)}
                    required
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2 font-mono text-[11px]"
                  />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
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

            {/* Evidence Photo Section */}
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <ImageIcon className="h-4 w-4 text-[#0B3D91]" />
                  <span>รูปภาพหลักฐานการเบิกเครื่องมือ (ไม่บังคับ)</span>
                </div>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setPhotoMode('upload')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      photoMode === 'upload'
                        ? 'bg-white text-[#0B3D91] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ถ่ายรูป / อัปโหลด (บีบอัดอัตโนมัติ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoMode('url')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      photoMode === 'url'
                        ? 'bg-white text-[#0B3D91] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    วางลิงก์รูปภาพ HTTPS
                  </button>
                </div>
              </div>

              {photoMode === 'upload' ? (
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    capture="environment"
                    onChange={handleSelectPhotoFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={compressing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-bold text-[#0B3D91] hover:bg-blue-100 disabled:opacity-60"
                  >
                    {compressing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4" />
                    )}
                    <span>{compressing ? 'กำลังบีบอัดรูปภาพ...' : 'เลือกรูป / ถ่ายรูปหลักฐาน'}</span>
                  </button>
                  {compressionProgress && compressing && (
                    <span className="text-[11px] text-slate-600">
                      {compressionProgress.label} ({(Number(compressionProgress.percent) || 0).toLocaleString('th-TH')}%)
                    </span>
                  )}
                  {compressionSummary && !compressing && (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {compressionSummary}
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={externalUrlInput}
                    onChange={(e) => setExternalUrlInput(e.target.value)}
                    placeholder="https://example.com/tool-photo.jpg"
                    className="min-h-[40px] flex-1 rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={handleApplyExternalUrl}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    ตรวจสอบลิงก์
                  </button>
                </div>
              )}

              {safePreviewEvidence && (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5">
                  <img
                    src={safePreviewEvidence}
                    alt="ตัวอย่างรูปหลักฐานใบเบิกเครื่องมือ"
                    className="h-16 w-16 rounded-lg border border-slate-200 object-cover bg-white"
                  />
                  <div className="min-w-0 flex-1 text-[11px]">
                    <div className="font-bold text-emerald-800">พร้อมแนบหลักฐานรูปภาพ (ผ่านตัวกรองความปลอดภัย)</div>
                    <div className="truncate text-slate-500">
                      {safePreviewEvidence.startsWith('data:image/')
                        ? 'รูปภาพบีบอัดในเครื่อง (Base64 JPEG)'
                        : safePreviewEvidence}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearEvidence}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                    title="ลบรูปหลักฐาน"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ปิดหน้าต่าง
              </button>
              <button
                type="submit"
                disabled={submitting || compressing}
                data-testid="tool-requisition-submit-btn"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B3D91] px-5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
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
                            <span className="font-mono font-bold text-[#0B3D91]">{rec.toolCode}</span>
                            <span className="font-bold text-slate-900">{rec.toolName}</span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                              {(Number(rec.quantity) || 0).toLocaleString('th-TH')} {rec.unit}
                            </span>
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
                                กำลังเบิกใช้งาน
                              </span>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-600">
                            ผู้เบิก: <strong>{rec.requesterName}</strong> · งาน/อาคาร:{' '}
                            <strong>{rec.jobOrBuilding}</strong>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="h-3 w-3" />
                              {rec.borrowDate} → คืน {rec.dueReturnDate}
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
