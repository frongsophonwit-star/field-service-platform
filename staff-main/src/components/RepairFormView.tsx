import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import type {
  AssetRecord,
  IndustryProfileConfig,
  IndustryType,
  Quotation,
  RepairPriority,
  SmartLotoRecord,
} from '../types';
import {
  REPAIR_DEPARTMENTS,
  REPAIR_ISSUE_GROUPS,
  validateRepairInput,
} from '../utils/repairLogic';
import {
  buildMinimalLotoRecord,
  generateWorkOrderCode,
  type MinimalLotoLockStatus,
  type WorkOrderRiskLevel,
} from '../utils/workOrderWorkflow';
import { ImagePreviewModal } from './ImagePreviewModal';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import { compressImageFilesBatch, formatFileSizeLabel } from '../utils/imageCompressor';
import {
  resolveIndustryTemplate,
  validateIndustryCustomFields,
} from '../utils/industryPacks';
import {
  reportActionError,
  reportOfflineLocalSaved,
  reportValidationError,
} from '../utils/actionFeedback';

export interface RepairFormSubmitPayload {
  name: string;
  company: string;
  department: string;
  branch?: string;
  issueGroup: string;
  description: string;
  imageUrls: string[];
  assetId?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  note?: string;
  priority?: RepairPriority;
  industryType?: IndustryType;
  templateId?: string;
  customFields?: Record<string, string>;
  workOrderCode?: string;
  isLoto?: boolean;
  riskLevel?: WorkOrderRiskLevel;
  lotoWpRef?: string;
  lotoPadlockCode?: string;
  lotoLockStatus?: MinimalLotoLockStatus;
  lotoRecord?: SmartLotoRecord;
}

interface RepairFormViewProps {
  isOnline: boolean;
  defaultReporterName?: string;
  defaultCompany?: string;
  defaultBranch?: string;
  branchOptions?: string[];
  existingWorkOrderCodes?: string[];
  assets?: AssetRecord[];
  quotations?: Quotation[];
  departmentOptions?: string[];
  industryProfile?: IndustryProfileConfig;
  onSubmitRepair: (
    input: RepairFormSubmitPayload
  ) => Promise<{ mode?: 'SERVER_SYNCED' | 'LOCAL_DEVICE_ONLY'; syncLabel?: string } | void>;
  onCancel: () => void;
}

export const RepairFormView: React.FC<RepairFormViewProps> = ({
  isOnline,
  defaultReporterName = '',
  defaultCompany = '',
  defaultBranch = '',
  branchOptions = [],
  existingWorkOrderCodes = [],
  assets = [],
  quotations = [],
  departmentOptions,
  industryProfile,
  onSubmitRepair,
  onCancel,
}) => {
  const effectiveDepartments =
    departmentOptions && departmentOptions.length > 0 ? departmentOptions : REPAIR_DEPARTMENTS;
  // 4 Core Fields (Always visible)
  const enabledPacks = industryProfile?.enabledPacks || ['general_service'];
  const [industryType, setIndustryType] = useState<IndustryType>(enabledPacks[0]);
  const selectedTemplate = resolveIndustryTemplate(
    industryProfile || { enabledPacks, templateOverrides: {} },
    industryType
  );
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [department, setDepartment] = useState('');
  const [issueGroup, setIssueGroup] = useState('');
  const [customIssueGroup, setCustomIssueGroup] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);

  const issueGroupOptions = useMemo(() => {
    const base =
      selectedTemplate.issueGroups && selectedTemplate.issueGroups.length > 0
        ? [...selectedTemplate.issueGroups]
        : [...REPAIR_ISSUE_GROUPS];
    if (!base.includes('อื่นๆ')) {
      base.push('อื่นๆ');
    }
    return base;
  }, [selectedTemplate.issueGroups]);

  // Auto-filled reporter + Accordion optional fields
  const [showMore, setShowMore] = useState(false);
  const [name, setName] = useState(defaultReporterName);
  const [company, setCompany] = useState(defaultCompany);
  const [branch, setBranch] = useState(defaultBranch);
  const [assetId, setAssetId] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [note, setNote] = useState('');
  const [quotationRef, setQuotationRef] = useState('');
  const [priority, setPriority] = useState<RepairPriority>('ปกติ');

  // Minimal Embedded LOTO state (default: งานทั่วไป ไม่ต้อง LOTO)
  const [riskLevel, setRiskLevel] = useState<WorkOrderRiskLevel>('NORMAL');
  const [wpRef, setWpRef] = useState('');
  const [padlockCode, setPadlockCode] = useState('');
  const [lotoLockStatus, setLotoLockStatus] = useState<'LOCKED' | 'UNLOCKED'>('LOCKED');

  const previewWorkOrderCode = useMemo(
    () => generateWorkOrderCode(riskLevel, existingWorkOrderCodes),
    [riskLevel, existingWorkOrderCodes]
  );
  const autoAssessorName = (name || defaultReporterName || 'เจ้าหน้าที่').trim();
  const autoAssessedTimeLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat('th-TH', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date());
    } catch {
      return new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    }
  }, [riskLevel]);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [syncBadge, setSyncBadge] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [compressing, setCompressing] = useState(false);

  useEffect(() => {
    if (defaultReporterName && !name) {
      setName(defaultReporterName);
    }
  }, [defaultReporterName, name]);

  useEffect(() => {
    if (defaultCompany && !company) {
      setCompany(defaultCompany);
    }
  }, [defaultCompany, company]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const remainingSlots = Math.max(0, 4 - images.length);
    const files = Array.from(inputEl.files || []).slice(0, remainingSlots || 4);
    if (files.length === 0) return;

    setError('');
    setCompressing(true);
    setUploadProgress({
      stage: 'compressing',
      percent: 10,
      label: `กำลังบีบอัดรูปภาพ (${files.length} รูป)...`,
    });

    try {
      const results = await compressImageFilesBatch(files, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 700,
        onProgress: (p) => {
          setUploadProgress({
            stage: 'compressing',
            percent: p.percent,
            label: p.label,
          });
        },
      });
      const totalOrig = results.reduce((sum, r) => sum + r.originalSizeBytes, 0);
      const totalComp = results.reduce((sum, r) => sum + r.compressedSizeBytes, 0);
      setImages((prev) => [...prev, ...results.map((r) => r.dataUrl).filter(Boolean)].slice(0, 4));
      setUploadProgress({
        stage: 'done',
        percent: 100,
        label: `บีบอัดรูปพร้อมอัปโหลดแล้ว (${results.length} รูป)`,
        detail: `ขนาดไฟล์ลดลง ${formatFileSizeLabel(totalOrig)} → ${formatFileSizeLabel(totalComp)} (กว้างไม่เกิน 1280px)`,
      });
    } catch {
      setUploadProgress(null);
      setError('ไม่สามารถอ่านหรือบีบอัดไฟล์รูปภาพที่เลือกได้ กรุณาลองเลือกไฟล์ใหม่อีกครั้ง');
    } finally {
      setCompressing(false);
      inputEl.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const finalName = name.trim() || defaultReporterName.trim() || 'เจ้าหน้าที่';
    const finalDepartment = department.trim();
    const finalIssueGroup =
      issueGroup === 'อื่นๆ'
        ? customIssueGroup.trim()
          ? `อื่นๆ: ${customIssueGroup.trim()}`
          : ''
        : issueGroup;

    const missingFields: string[] = [];
    if (!finalDepartment) missingFields.push('สถานที่ / จุดติดตั้ง');
    if (!issueGroup) {
      missingFields.push('ประเภทปัญหาที่พบ');
    } else if (issueGroup === 'อื่นๆ' && !customIssueGroup.trim()) {
      missingFields.push('ประเภทปัญหา (อื่นๆ)');
    }
    if (!description.trim()) missingFields.push('รายละเอียดอาการเสีย');

    const fieldCheck = validateIndustryCustomFields(selectedTemplate, customFieldValues);
    if (!fieldCheck.valid) {
      const msg = fieldCheck.errors[0];
      setError(msg);
      reportValidationError('ส่งใบแจ้งซ่อม', [msg], msg);
      return;
    }

    if (missingFields.length > 0) {
      const msg =
        issueGroup === 'อื่นๆ' && !customIssueGroup.trim()
          ? 'กรุณาระบุประเภทปัญหา (อื่นๆ)'
          : `กรุณากรอกข้อมูลให้ครบถ้วน: ${missingFields.join(', ')}`;
      setError(msg);
      reportValidationError('ส่งใบแจ้งซ่อม', missingFields, msg);
      return;
    }

    const check = validateRepairInput({
      name: finalName,
      department: finalDepartment,
      issueGroup: finalIssueGroup,
      description,
    });
    if (!check.valid) {
      const msg = check.error || 'กรุณากรอกข้อมูลที่มีเครื่องหมาย * ให้ครบถ้วน';
      setError(msg);
      reportValidationError('ส่งใบแจ้งซ่อม', [msg], msg);
      return;
    }

    if (riskLevel === 'HIGH' && !wpRef.trim() && !padlockCode.trim()) {
      const msg = 'กรุณากรอกเลข Work Permit และรหัสแม่กุญแจ';
      setError(
        'งานเสี่ยงสูง (บังคับ LOTO) กรุณาระบุเลขใบอนุญาต Work Permit (wp_ref) หรือรหัสแม่กุญแจ (padlock_code)'
      );
      reportValidationError(
        'ส่งใบแจ้งซ่อม (LOTO)',
        ['เลขใบอนุญาต Work Permit (wp_ref)', 'รหัสแม่กุญแจ (padlock_code)'],
        msg
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const effectiveWoCode = generateWorkOrderCode(riskLevel, existingWorkOrderCodes);
    const effectiveLockStatus: MinimalLotoLockStatus =
      riskLevel === 'HIGH' ? lotoLockStatus : 'NONE';
    const lotoRecord = buildMinimalLotoRecord({
      jobId: effectiveWoCode,
      riskLevel,
      wpRef: riskLevel === 'HIGH' ? wpRef.trim() : undefined,
      padlockCode: riskLevel === 'HIGH' ? padlockCode.trim() : undefined,
      lockStatus: effectiveLockStatus,
      assessorName: finalName,
      nowIso,
    });

    const noteParts: string[] = [];
    if (quotationRef.trim()) {
      noteParts.push(`[ใบเสนอราคา: ${quotationRef.trim()}]`);
    }
    if (riskLevel === 'HIGH') {
      const lotoSummary = [
        wpRef.trim() ? `WP:${wpRef.trim()}` : '',
        padlockCode.trim() ? `LOCK:${padlockCode.trim()}` : '',
        `STATUS:${lotoLockStatus}`,
      ]
        .filter(Boolean)
        .join(' ');
      noteParts.push(`[LOTO ${lotoSummary}]`);
    }
    if (note.trim()) {
      noteParts.push(note.trim());
    }

    setSubmitting(true);
    if (images.length > 0) {
      setUploadProgress({
        stage: 'uploading',
        percent: 65,
        label: isOnline
          ? `กำลังอัปโหลดรูปภาพ (${images.length} รูป) เข้า Google Drive และบันทึกใบงาน...`
          : 'กำลังบันทึกใบงานพร้อมรูปภาพลงคิวออฟไลน์...',
      });
    }
    try {
      const submitRes = await onSubmitRepair({
        name: finalName,
        company: company.trim(),
        department: finalDepartment,
        branch: branch.trim() || undefined,
        issueGroup: finalIssueGroup,
        description: description.trim(),
        imageUrls: images,
        assetId: assetId.trim() || undefined,
        scheduledDate: scheduledDate || undefined,
        scheduledTime: scheduledTime || undefined,
        note: noteParts.join(' ') || undefined,
        priority,
        industryType,
        templateId: selectedTemplate.templateId,
        customFields: customFieldValues,
        workOrderCode: effectiveWoCode,
        isLoto: riskLevel === 'HIGH',
        riskLevel,
        lotoWpRef: riskLevel === 'HIGH' ? wpRef.trim() || undefined : undefined,
        lotoPadlockCode: riskLevel === 'HIGH' ? padlockCode.trim() || undefined : undefined,
        lotoLockStatus: effectiveLockStatus,
        lotoRecord,
      });
      setDepartment('');
      setIssueGroup('');
      setCustomIssueGroup('');
      setDescription('');
      setImages([]);
      setAssetId('');
      setScheduledDate('');
      setScheduledTime('');
      setNote('');
      setQuotationRef('');
      setPriority('ปกติ');
      setRiskLevel('NORMAL');
      setWpRef('');
      setPadlockCode('');
      setLotoLockStatus('LOCKED');
      setCustomFieldValues({});
      setShowMore(false);
      setUploadProgress(null);
      const isLocalOnly = submitRes?.mode === 'LOCAL_DEVICE_ONLY' || !isOnline;
      if (isLocalOnly) {
        reportOfflineLocalSaved(
          'ส่งใบแจ้งซ่อม',
          `บันทึกใบงาน ${effectiveWoCode} ในเครื่องแล้ว (Local Device Only)`
        );
      }
      setSyncBadge(
        submitRes?.syncLabel || (isLocalOnly ? 'Local Device Only' : 'Synced to Server/Worker')
      );
      setSuccessMsg(
        riskLevel === 'HIGH'
          ? `ส่งใบแจ้งซ่อม LOTO (${effectiveWoCode}) เรียบร้อยแล้ว — แตะกรอบแจ้งเตือนด้านบนเพื่อซูมดูรายละเอียด LOTO และรูปหน้างานได้ทันที`
          : isLocalOnly
            ? `บันทึกใบแจ้งซ่อม (${effectiveWoCode}) ลงอุปกรณ์เรียบร้อยแล้ว ระบบจะซิงก์ขึ้นคลาวด์ทันทีเมื่อเชื่อมต่อได้`
            : `ส่งใบแจ้งซ่อม (${effectiveWoCode}) เรียบร้อยแล้ว แจ้งเตือนทีมช่างในแอปและบันทึกข้อมูลอัตโนมัติเรียบร้อย`
      );
    } catch (err) {
      setUploadProgress(null);
      setSyncBadge(null);
      setError(err instanceof Error ? err.message : 'ส่งใบแจ้งซ่อมไม่สำเร็จ');
      reportActionError(err, { actionName: 'ส่งใบแจ้งซ่อม' });
    } finally {
      setSubmitting(false);
    }
  };

  const optionalFilledCount = [
    branch.trim(),
    assetId.trim(),
    scheduledDate,
    scheduledTime,
    note.trim(),
    quotationRef.trim(),
    priority !== 'ปกติ' ? priority : '',
  ].filter(Boolean).length;

  return (
    <div className="mx-auto max-w-xl">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">แจ้งซ่อมใหม่</h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                  riskLevel === 'HIGH'
                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                    : 'bg-blue-50 text-[#0B3D91] border border-blue-200'
                }`}
              >
                {previewWorkOrderCode}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              ผู้แจ้ง:{' '}
              <span className="font-semibold text-slate-800">
                {name.trim() || defaultReporterName || 'ผู้ใช้งานระบบ'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[36px] shrink-0 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            กลับ
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {enabledPacks.length > 1 && (
            <div>
              <label className="block text-xs font-bold text-slate-700">สายธุรกิจ *</label>
              <select
                value={industryType}
                onChange={(e) => {
                  setIndustryType(e.target.value as IndustryType);
                  setCustomFieldValues({});
                  setIssueGroup('');
                }}
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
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
          {/* 1. สถานที่ / จุดติดตั้ง (พิมพ์เองเท่านั้น ไม่มีปุ่มแนะนำสถานที่) */}
          <div>
            <label htmlFor="repair-dept" className="block text-xs font-bold text-slate-700">
              1. สถานที่ / จุดติดตั้ง *
            </label>
            <input
              id="repair-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="พิมพ์สถานที่ อาคาร ชั้น ห้อง หรือจุดติดตั้ง..."
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/15"
            />
          </div>

          {/* 2. ประเภทปัญหาที่พบ / กลุ่มอาการ */}
          <div>
            <label htmlFor="repair-issue" className="block text-xs font-bold text-slate-700">
              2. ประเภทปัญหาที่พบ *
            </label>
            <select
              id="repair-issue"
              value={issueGroup}
              onChange={(e) => {
                const next = e.target.value;
                setIssueGroup(next);
                if (next !== 'อื่นๆ') setCustomIssueGroup('');
              }}
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/15"
            >
              <option value="">-- เลือกประเภทปัญหา --</option>
              {issueGroupOptions.map((grp) => (
                <option key={grp} value={grp}>
                  {grp}
                </option>
              ))}
            </select>
            {issueGroup === 'อื่นๆ' && (
              <input
                id="repair-issue-other"
                type="text"
                required
                value={customIssueGroup}
                onChange={(e) => setCustomIssueGroup(e.target.value)}
                placeholder="กรุณาระบุประเภทปัญหา (อื่นๆ) *"
                className="mt-2 min-h-[42px] w-full rounded-xl border border-amber-400 bg-amber-50/40 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:bg-white focus:outline-none"
              />
            )}
          </div>

          {selectedTemplate.customFields.map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-bold text-slate-700">
                {field.label}{field.required ? ' *' : ''}
              </label>
              <input
                type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                value={customFieldValues[field.key] || ''}
                placeholder={field.placeholder}
                onChange={(e) =>
                  setCustomFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          ))}

          {/* 3. รายละเอียดอาการเสีย */}
          <div>
            <label htmlFor="repair-desc" className="block text-xs font-bold text-slate-700">
              3. รายละเอียดอาการเสีย *
            </label>
            <textarea
              id="repair-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="อธิบายอาการเสียสั้นๆ ตำแหน่งห้อง หรือจุดที่พบปัญหา..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/15"
            />
          </div>

          {/* 4. ปุ่มแนบรูปถ่ายหน้างาน */}
          <div>
            <span className="block text-xs font-bold text-slate-700">
              4. รูปถ่ายหน้างาน (ไม่บังคับ · สูงสุด 4 รูป)
            </span>
            <label
              htmlFor="repair-images"
              className="mt-1.5 flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/80 px-4 py-2.5 text-xs font-bold text-[#0B3D91] transition hover:border-[#1565C0] hover:bg-blue-50/50"
            >
              <ImagePlus className="h-4 w-4 text-[#1565C0]" />
              {images.length > 0 ? `เพิ่มรูปถ่ายหน้างาน (${images.length}/4)` : 'แตะเพื่อถ่ายรูป / แนบรูปถ่ายหน้างาน'}
              <input
                id="repair-images"
                type="file"
                accept="image/*"
                multiple
                disabled={compressing || submitting}
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            <UploadProgressBanner progress={uploadProgress} className="mt-2" />

            {images.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {images.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-16 sm:w-20"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewImg(src)}
                      aria-label={`ดูรูปประกอบแจ้งซ่อม ${idx + 1}`}
                      className="h-full w-full cursor-pointer"
                    >
                      <img
                        src={src}
                        alt={`รูปประกอบแจ้งซ่อม ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`ลบรูปที่ ${idx + 1}`}
                      className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-slate-900/75 text-white hover:bg-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. ประเภทความเสี่ยง & Minimal LOTO (ฝังในฟอร์มโดยตรง) */}
          <div
            className={`rounded-2xl border-2 p-3.5 space-y-3 transition-colors ${
              riskLevel === 'HIGH'
                ? 'border-rose-300 bg-rose-50/50'
                : 'border-slate-200 bg-slate-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800">
                5. ระดับความเสี่ยง & LOTO (รหัสอัตโนมัติ:{' '}
                <span className="font-mono text-[#0B3D91]">{previewWorkOrderCode}</span>)
              </span>
              <span className="text-[11px] text-slate-500">
                ผู้ประเมิน: <strong className="text-slate-700">{autoAssessorName}</strong> ·{' '}
                {autoAssessedTimeLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="ระดับความเสี่ยง LOTO">
              <button
                type="button"
                role="radio"
                aria-checked={riskLevel === 'NORMAL'}
                onClick={() => setRiskLevel('NORMAL')}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
                  riskLevel === 'NORMAL'
                    ? 'border-[#0B3D91] bg-[#0B3D91] text-white shadow-xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>งานทั่วไป (ไม่ต้อง LOTO)</span>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={riskLevel === 'HIGH'}
                onClick={() => setRiskLevel('HIGH')}
                className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-xs font-extrabold transition cursor-pointer ${
                  riskLevel === 'HIGH'
                    ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                    : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                }`}
              >
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>งานเสี่ยงสูง (บังคับ LOTO)</span>
              </button>
            </div>

            {riskLevel === 'HIGH' && (
              <div className="space-y-2.5 rounded-xl border border-rose-200 bg-white p-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="repair-wp-ref" className="block text-[11px] font-bold text-slate-700">
                      เลขใบอนุญาต Work Permit (wp_ref)
                    </label>
                    <input
                      id="repair-wp-ref"
                      type="text"
                      value={wpRef}
                      onChange={(e) => setWpRef(e.target.value)}
                      placeholder="เช่น WP-2026-014"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="repair-padlock-code" className="block text-[11px] font-bold text-slate-700">
                      รหัสแม่กุญแจ (padlock_code)
                    </label>
                    <input
                      id="repair-padlock-code"
                      type="text"
                      value={padlockCode}
                      onChange={(e) => setPadlockCode(e.target.value)}
                      placeholder="เช่น LOTO-PAD-07"
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-semibold text-slate-600">
                    สถานะแม่กุญแจ LOTO:
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setLotoLockStatus((prev) => (prev === 'LOCKED' ? 'UNLOCKED' : 'LOCKED'))
                    }
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      lotoLockStatus === 'LOCKED'
                        ? 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {lotoLockStatus === 'LOCKED' ? (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        <span>LOCKED (กำลังล็อกพลังงาน)</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" />
                        <span>UNLOCKED (ปลดล็อกแล้ว)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Accordion: + รายละเอียดเพิ่มเติม (Asset_ID, วัน-เวลานัดหมาย, หมายเหตุ, เชื่อมใบเสนอราคา) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60">
            <button
              type="button"
              onClick={() => setShowMore((prev) => !prev)}
              aria-expanded={showMore}
              className="flex min-h-[42px] w-full items-center justify-between px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:text-[#0B3D91] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5 text-[#1565C0]" />
                รายละเอียดเพิ่มเติม
                {optionalFilledCount > 0 && (
                  <span className="rounded-full bg-[#0B3D91] px-1.5 py-0.5 font-mono text-[10px] text-white tabular-nums">
                    {optionalFilledCount}
                  </span>
                )}
              </span>
              {showMore ? (
                <ChevronUp className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {showMore && (
              <div className="grid grid-cols-1 gap-3 border-t border-slate-200/80 p-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="repair-branch" className="block text-[11px] font-semibold text-slate-600">
                    สาขา / พื้นที่หน้างาน (Branch / Site)
                  </label>
                  <input
                    id="repair-branch"
                    list="repair-branches-list"
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    placeholder="เช่น สำนักงานใหญ่, สาขาพระราม 9, โรงงานชลบุรี"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                  {branchOptions.length > 0 && (
                    <datalist id="repair-branches-list">
                      {branchOptions.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                  )}
                </div>

                <div>
                  <label htmlFor="repair-asset" className="block text-[11px] font-semibold text-slate-600">
                    รหัสทรัพย์สิน / เครื่องจักร (Asset_ID)
                  </label>
                  <input
                    id="repair-asset"
                    list="repair-assets-list"
                    type="text"
                    value={assetId}
                    onChange={(e) => setAssetId(e.target.value)}
                    placeholder="เช่น AST-001 หรือเลือกจากรายการ"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none"
                  />
                  {assets.length > 0 && (
                    <datalist id="repair-assets-list">
                      {assets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code || a.id} · {a.name} ({a.department})
                        </option>
                      ))}
                    </datalist>
                  )}
                </div>

                <div>
                  <label htmlFor="repair-priority" className="block text-[11px] font-semibold text-slate-600">
                    ความเร่งด่วน
                  </label>
                  <select
                    id="repair-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as RepairPriority)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  >
                    <option value="ปกติ">ปกติ</option>
                    <option value="ด่วน">ด่วน</option>
                    <option value="ด่วนมาก">ด่วนมาก</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="repair-sched-date" className="block text-[11px] font-semibold text-slate-600">
                    วันนัดหมายเข้าซ่อม
                  </label>
                  <input
                    id="repair-sched-date"
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs tabular-nums text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="repair-sched-time" className="block text-[11px] font-semibold text-slate-600">
                    เวลานัดหมาย (น.)
                  </label>
                  <input
                    id="repair-sched-time"
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs tabular-nums text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="repair-quotation" className="block text-[11px] font-semibold text-slate-600">
                    เชื่อมใบเสนอราคา (ถ้ามี)
                  </label>
                  <input
                    id="repair-quotation"
                    list="repair-quotations-list"
                    type="text"
                    value={quotationRef}
                    onChange={(e) => setQuotationRef(e.target.value)}
                    placeholder="พิมพ์เลขที่ใบเสนอราคา หรือเลือกจากรายการ"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none"
                  />
                  {quotations.length > 0 && (
                    <datalist id="repair-quotations-list">
                      {quotations.slice(0, 40).map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.id} · {q.customerName} ({q.projectTitle})
                        </option>
                      ))}
                    </datalist>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="repair-note" className="block text-[11px] font-semibold text-slate-600">
                    หมายเหตุเพิ่มเติม
                  </label>
                  <input
                    id="repair-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="เช่น ติดต่อ รปภ. เพื่อขอรับกุญแจห้องเครื่อง..."
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="repair-name" className="block text-[11px] font-semibold text-slate-600">
                    ชื่อผู้แจ้ง (ดึงจากบัญชีอัตโนมัติ)
                  </label>
                  <input
                    id="repair-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="ชื่อผู้แจ้ง"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="repair-company" className="block text-[11px] font-semibold text-slate-600">
                    ทีม / บริษัท
                  </label>
                  <input
                    id="repair-company"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="ชื่อหน่วยงาน / บริษัท"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          {successMsg && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
              {syncBadge && (
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    syncBadge === 'Synced to Server/Worker'
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-amber-100 text-amber-900 border border-amber-300'
                  }`}
                >
                  {syncBadge}
                </span>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || compressing}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            {compressing
              ? 'กำลังบีบอัดรูปภาพ...'
              : submitting
                ? 'กำลังอัปโหลดและส่งใบแจ้งซ่อม...'
                : 'ส่งใบแจ้งซ่อม'}
          </button>
        </form>
      </div>
      <ImagePreviewModal
        imageUrl={previewImg}
        caption="ภาพประกอบการแจ้งซ่อม"
        onClose={() => setPreviewImg(null)}
      />
    </div>
  );
};
