import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  ImagePlus,
  Link2,
  Phone,
  QrCode,
  Search,
  Send,
  Star,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type CompanyBranding,
  type PublicAssetInfo,
  type PublicRepairTrackingItem,
  type RepairPriority,
} from '../types';
import {
  extractDriveImagePreviewUrl,
  formatThaiDateTime,
  REPAIR_ISSUE_GROUPS,
  validateCustomerRepairInput,
} from '../utils/repairLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from '../utils/safeHttp';
import { enqueueOfflineSync } from '../services/offlineStore';
import { ImagePreviewModal } from './ImagePreviewModal';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import {
  AssetMaintenanceTimeline,
  mapPublicRepairsToTimeline,
} from './AssetMaintenanceTimeline';
import { compressImageFilesBatch, formatFileSizeLabel } from '../utils/imageCompressor';
import {
  reportActionError,
  reportOfflineLocalSaved,
  reportValidationError,
} from '../utils/actionFeedback';

interface CustomerRepairViewProps {
  isOnline: boolean;
  isStandalonePublic: boolean;
  branding?: CompanyBranding;
  onExitToStaff: () => void;
  onTicketSubmitted?: () => void;
}

const ISSUE_GROUPS = REPAIR_ISSUE_GROUPS;
const PRIORITIES: RepairPriority[] = ['ปกติ', 'ด่วน', 'ด่วนมาก'];

export const CustomerRepairView: React.FC<CustomerRepairViewProps> = ({
  isOnline,
  isStandalonePublic,
  branding = DEFAULT_COMPANY_BRANDING,
  onExitToStaff,
  onTicketSubmitted,
}) => {
  const [activeTab, setActiveTab] = useState<'form' | 'track'>('form');

  // Form state
  const [name, setName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [company, setCompany] = useState('');
  const [department, setDepartment] = useState(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('dept') || '').trim().slice(0, 140);
  });
  const [issueGroup, setIssueGroup] = useState('');
  const [customIssueGroup, setCustomIssueGroup] = useState('');
  const [priority, setPriority] = useState<RepairPriority>('ปกติ');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<PublicRepairTrackingItem | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [compressing, setCompressing] = useState(false);

  // Public tracking state
  const [trackQuery, setTrackQuery] = useState('');
  const [trackResults, setTrackResults] = useState<PublicRepairTrackingItem[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  // Asset QR pre-fill state
  const [scannedAsset, setScannedAsset] = useState<PublicAssetInfo | null>(null);
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetNotFound, setAssetNotFound] = useState(false);

  // Customer Satisfaction 1-5 Star Rating state per ticket
  const [ratingDrafts, setRatingDrafts] = useState<Record<string, number>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [ratingSubmittingId, setRatingSubmittingId] = useState<string | null>(null);
  const [ratingErrors, setRatingErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawAssetId = (new URLSearchParams(window.location.search).get('asset') || '').trim();
    if (!rawAssetId) return;
    let active = true;
    setAssetLoading(true);
    setAssetNotFound(false);
    fetch(`/api/public/asset/${encodeURIComponent(rawAssetId)}`)
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setAssetNotFound(true);
          return;
        }
        const data = (await res.json().catch(() => ({}))) as { asset?: PublicAssetInfo };
        if (!data.asset) {
          setAssetNotFound(true);
          return;
        }
        setScannedAsset(data.asset);
        const loc = data.asset.locationDetail
          ? `${data.asset.department} (${data.asset.locationDetail})`
          : data.asset.department;
        if (loc) setDepartment((prev) => prev || loc);
        if (data.asset.category && ISSUE_GROUPS.includes(data.asset.category as (typeof ISSUE_GROUPS)[number])) {
          setIssueGroup((prev) => prev || data.asset!.category);
        }
      })
      .catch(() => {
        if (active) setAssetNotFound(true);
      })
      .finally(() => {
        if (active) setAssetLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?mode=customer` : '/?mode=customer';

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareLink(true);
      setTimeout(() => setCopiedShareLink(false), 2500);
    } catch (err) {
      reportActionError(err, { actionName: 'คัดลอกลิงก์แจ้งซ่อมลูกค้า' });
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const remainingSlots = Math.max(0, 4 - images.length);
    const files = Array.from(inputEl.files || []).slice(0, remainingSlots || 4);
    if (files.length === 0) return;

    setFormError('');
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
        label: `บีบอัดรูปพร้อมส่งแล้ว (${results.length} รูป)`,
        detail: `ลดขนาด ${formatFileSizeLabel(totalOrig)} → ${formatFileSizeLabel(totalComp)}`,
      });
    } catch {
      setUploadProgress(null);
      setFormError('ไม่สามารถอ่านหรือบีบอัดไฟล์รูปภาพที่เลือกได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setCompressing(false);
      inputEl.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const missingFields: string[] = [];
    if (!name.trim()) missingFields.push('ชื่อลูกค้า / ผู้ติดต่อ');
    if (!customerPhone.trim()) missingFields.push('เบอร์โทรศัพท์ติดต่อ');
    if (!department.trim()) missingFields.push('สถานที่ / อาคาร / สาขา');
    if (!issueGroup) {
      missingFields.push('ประเภทปัญหาที่พบ');
    } else if (issueGroup === 'อื่นๆ' && !customIssueGroup.trim()) {
      missingFields.push('ประเภทปัญหา (อื่นๆ)');
    }
    if (!description.trim()) missingFields.push('รายละเอียดอาการเสีย');

    if (missingFields.length > 0) {
      const msg =
        issueGroup === 'อื่นๆ' && !customIssueGroup.trim()
          ? 'กรุณาระบุประเภทปัญหา (อื่นๆ)'
          : `กรุณากรอกข้อมูลให้ครบถ้วน: ${missingFields.join(', ')}`;
      setFormError(msg);
      reportValidationError('ส่งแบบฟอร์มแจ้งซ่อมลูกค้า', missingFields, msg);
      return;
    }

    const resolvedIssueGroup =
      issueGroup === 'อื่นๆ' ? `อื่นๆ: ${customIssueGroup.trim()}` : issueGroup;

    const check = validateCustomerRepairInput({
      name,
      customerPhone,
      department,
      issueGroup: resolvedIssueGroup,
      description,
    });
    if (!check.valid) {
      const msg = check.error || 'กรุณากรอกข้อมูลให้ครบถ้วน';
      setFormError(msg);
      reportValidationError('ส่งแบบฟอร์มแจ้งซ่อมลูกค้า', [msg], msg);
      return;
    }

    const payload = {
      name: name.trim(),
      customerPhone: customerPhone.trim(),
      company: company.trim(),
      department: department.trim(),
      issueGroup: resolvedIssueGroup,
      priority,
      description: description.trim(),
      imageUrls: images,
      ...(scannedAsset
        ? {
            assetId: scannedAsset.id,
            assetName: scannedAsset.name,
          }
        : {}),
    };

    setSubmitting(true);
    if (images.length > 0) {
      setUploadProgress({
        stage: 'uploading',
        percent: 70,
        label: isOnline
          ? `กำลังอัปโหลดรูปภาพ (${images.length} รูป) และส่งคำขอแจ้งซ่อม...`
          : 'กำลังบันทึกคำขอแจ้งซ่อมลงคิวออฟไลน์...',
      });
    }
    try {
      if (!isOnline) {
        const offlineId = `OFF-${Date.now().toString().slice(-4)}`;
        await enqueueOfflineSync({
          id: offlineId,
          kind: 'customer_repair',
          label: `ลูกค้าแจ้งซ่อม: ${payload.department}`,
          payload,
          createdAt: new Date().toISOString(),
        });
        reportOfflineLocalSaved(
          'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
          `รหัสติดตามชั่วคราว ${offlineId}`
        );
        setSubmittedTicket({
          id: offlineId,
          timestamp: formatThaiDateTime(),
          department: payload.department,
          issueGroup: payload.issueGroup,
          description: payload.description,
          priority: payload.priority,
          status: 'รอดำเนินการ',
          technician: 'รอจัดสรรช่าง (บันทึกออฟไลน์)',
          completedAt: '',
        });
      } else {
        const res = await safeFetchJson<{
          ticket?: PublicRepairTrackingItem;
          error?: string;
        }>('/api/customer/repairs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        });
        if (res.ok && res.data?.ticket) {
          setSubmittedTicket(res.data.ticket);
          onTicketSubmitted?.();
        } else if (res.shouldFallbackLocal) {
          const offlineId = `OFF-${Date.now().toString().slice(-4)}`;
          await enqueueOfflineSync({
            id: offlineId,
            kind: 'customer_repair',
            label: `ลูกค้าแจ้งซ่อม: ${payload.department}`,
            payload,
            createdAt: new Date().toISOString(),
          });
          reportActionError(new Error(res.error || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้'), {
            actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
            savedLocally: true,
            httpStatus: res.status,
            contentType: res.contentType,
          });
          setSubmittedTicket({
            id: offlineId,
            timestamp: formatThaiDateTime(),
            department: payload.department,
            issueGroup: payload.issueGroup,
            description: payload.description,
            priority: payload.priority,
            status: 'รอดำเนินการ',
            technician: 'รอจัดสรรช่าง (Local Device Only — รอซิงก์อัตโนมัติ)',
            completedAt: '',
          });
        } else {
          setUploadProgress(null);
          const msg = res.error || 'ส่งคำขอแจ้งซ่อมไม่สำเร็จ กรุณาลองใหม่';
          setFormError(msg);
          reportActionError(new Error(msg), {
            actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
            httpStatus: res.status,
            contentType: res.contentType,
          });
          return;
        }
      }

      setName('');
      setCustomerPhone('');
      setCompany('');
      setDepartment('');
      setIssueGroup('');
      setCustomIssueGroup('');
      setPriority('ปกติ');
      setDescription('');
      setImages([]);
      setUploadProgress(null);
    } catch (err) {
      setUploadProgress(null);
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถส่งคำขอแจ้งซ่อมได้ กรุณาตรวจสอบการเชื่อมต่อ';
      setFormError(msg);
      reportActionError(err, { actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า' });
    } finally {
      setSubmitting(false);
    }
  };

  const runTrackSearch = async (queryText: string) => {
    const q = queryText.trim();
    setTrackError('');
    if (q.length < 3) {
      setTrackError('กรุณากรอกรหัสงานซ่อม ชื่อ หรือเบอร์โทรอย่างน้อย 3 ตัวอักษร');
      return;
    }
    setTrackLoading(true);
    setHasSearched(true);
    try {
      const res = await safeFetchJson<{
        results?: PublicRepairTrackingItem[];
        error?: string;
      }>(`/api/customer/track?q=${encodeURIComponent(q)}`, {
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      if (!res.ok) {
        setTrackError(res.error || 'ค้นหาข้อมูลไม่สำเร็จ');
        setTrackResults([]);
        return;
      }
      setTrackResults(res.data?.results || []);
    } catch {
      setTrackError('ไม่สามารถเชื่อมต่อระบบค้นหาสถานะได้ในขณะนี้');
      setTrackResults([]);
    } finally {
      setTrackLoading(false);
    }
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runTrackSearch(trackQuery);
  };

  const handleSubmitPublicRating = async (ticketId: string) => {
    const score = ratingDrafts[ticketId] || 0;
    if (score < 1 || score > 5) {
      setRatingErrors((prev) => ({ ...prev, [ticketId]: 'กรุณาเลือกคะแนนดาว 1 ถึง 5 ดาวก่อนส่ง' }));
      return;
    }
    setRatingErrors((prev) => ({ ...prev, [ticketId]: '' }));
    setRatingSubmittingId(ticketId);
    try {
      const res = await fetch(`/api/public/repairs/${encodeURIComponent(ticketId)}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: score,
          feedback: (feedbackDrafts[ticketId] || '').trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: PublicRepairTrackingItem;
        error?: string;
      };
      if (!res.ok || !data.ticket) {
        setRatingErrors((prev) => ({
          ...prev,
          [ticketId]: data.error || 'บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่',
        }));
        return;
      }
      setTrackResults((prev) => prev.map((t) => (t.id === ticketId ? data.ticket! : t)));
    } catch {
      setRatingErrors((prev) => ({
        ...prev,
        [ticketId]: 'ไม่สามารถเชื่อมต่อระบบเพื่อบันทึกคะแนนได้',
      }));
    } finally {
      setRatingSubmittingId(null);
    }
  };

  const statusMeta = (status: PublicRepairTrackingItem['status']) => {
    if (status === 'ดำเนินการเสร็จสิ้น') {
      return { label: 'ดำเนินการเสร็จสิ้น', color: 'text-emerald-700', Icon: CheckCircle2 };
    }
    if (status === 'กำลังดำเนินการ') {
      return { label: 'กำลังดำเนินการ', color: 'text-amber-700', Icon: Clock };
    }
    return { label: 'รอดำเนินการ', color: 'text-red-700', Icon: AlertCircle };
  };

  return (
    <div className={isStandalonePublic ? 'min-h-screen bg-[#F4F7FB] px-4 py-5 sm:py-8' : ''}>
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Header Bar */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                ศูนย์แจ้งซ่อมสำหรับลูกค้า
              </h2>
              <p className="text-xs text-slate-500">
                {branding.companyName} · สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToStaff}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isStandalonePublic ? 'สำหรับเจ้าหน้าที่ (เข้าสู่ระบบ)' : 'กลับหน้าหลัก'}
          </button>
        </div>

        {/* Shareable Customer URL Banner when Staff is previewing */}
        {!isStandalonePublic && (
          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Link2 className="h-3.5 w-3.5 text-[#1565C0]" />
                ลิงก์สำหรับส่งให้ลูกค้าแจ้งซ่อมโดยตรง (ไม่ต้องใช้รหัสผ่านเจ้าหน้าที่)
              </p>
              <p className="mt-0.5 truncate font-mono text-xs text-slate-500">{shareUrl}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              {copiedShareLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  คัดลอกลิงก์แล้ว
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  คัดลอกลิงก์ลูกค้า
                </>
              )}
            </button>
          </div>
        )}

        {/* Mode Switcher Tabs */}
        <div
          className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5"
          role="tablist"
          aria-label="โหมดบริการลูกค้า"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'form'}
            onClick={() => setActiveTab('form')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === 'form'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            แบบฟอร์มแจ้งซ่อม
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'track'}
            onClick={() => setActiveTab('track')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === 'track'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            ติดตามสถานะงานซ่อม
          </button>
        </div>

        {/* Tab 1: Customer Repair Intake Form */}
        {activeTab === 'form' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            {submittedTicket ? (
              <div className="space-y-4 py-2 text-center" role="status">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">ส่งคำขอแจ้งซ่อมสำเร็จ</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    ระบบได้บันทึกข้อมูลและแจ้งเตือนทีมช่างผ่าน LINE เรียลไทม์แล้ว กรุณาเก็บรหัสงานเพื่อติดตามสถานะ
                  </p>
                </div>

                <div className="mx-auto max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-xs font-medium text-slate-500">รหัสติดตามงานซ่อมของคุณ</p>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <span
                      data-testid="customer-ticket-id"
                      className="font-mono text-2xl font-extrabold text-[#0B3D91] tabular-nums"
                    >
                      {submittedTicket.id}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(submittedTicket.id);
                          setCopiedId(true);
                          setTimeout(() => setCopiedId(false), 2000);
                        } catch {
                          // Ignore
                        }
                      }}
                      aria-label="คัดลอกรหัสงานซ่อม"
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      {copiedId ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    {submittedTicket.department} · {submittedTicket.issueGroup}
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setTrackQuery(submittedTicket.id);
                      setActiveTab('track');
                      runTrackSearch(submittedTicket.id);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0]"
                  >
                    <Search className="h-4 w-4" />
                    ติดตามสถานะใบงานนี้
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmittedTicket(null)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    แจ้งซ่อมรายการเพิ่มเติม
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {assetLoading && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs font-medium text-[#0B3D91]">
                    กำลังดึงข้อมูลอุปกรณ์จาก QR Code...
                  </div>
                )}
                {assetNotFound && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
                    ไม่พบข้อมูลอุปกรณ์จาก QR Code ที่สแกน คุณยังสามารถกรอกแบบฟอร์มแจ้งซ่อมได้ตามปกติ
                  </div>
                )}
                {scannedAsset && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B3D91] text-white">
                          <QrCode className="h-4.5 w-4.5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#0B3D91]">
                              {scannedAsset.code || scannedAsset.id}
                            </span>
                            <span className="text-xs font-bold text-slate-900">
                              {scannedAsset.name}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600">
                            {scannedAsset.category} · {scannedAsset.department}
                            {scannedAsset.locationDetail ? ` (${scannedAsset.locationDetail})` : ''}
                            {scannedAsset.brandModel ? ` · ${scannedAsset.brandModel}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-[#0B3D91] ring-1 ring-blue-200">
                        ผูกอุปกรณ์อัตโนมัติ
                      </span>
                    </div>
                    <div className="mt-3 border-t border-blue-200/70 pt-3">
                      <AssetMaintenanceTimeline
                        entries={mapPublicRepairsToTimeline(scannedAsset.recentRepairs || [])}
                        assetName={scannedAsset.name}
                        compact
                        maxInitialItems={3}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cust-name" className="block text-sm font-semibold text-slate-700">
                      ชื่อลูกค้า / ผู้ติดต่อ *
                    </label>
                    <input
                      id="cust-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="เช่น คุณสมชาย ใจดี"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="cust-phone" className="block text-sm font-semibold text-slate-700">
                      เบอร์โทรศัพท์ติดต่อ *
                    </label>
                    <input
                      id="cust-phone"
                      type="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="เช่น 081-234-5678"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="cust-company" className="block text-sm font-semibold text-slate-700">
                      ชื่อบริษัท / หน่วยงาน (ถ้ามี)
                    </label>
                    <input
                      id="cust-company"
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="เช่น บจก. เอสที เซอร์วิส"
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                  </div>

                  <div>
                    <label htmlFor="cust-issue" className="block text-sm font-semibold text-slate-700">
                      ประเภทปัญหาที่พบ *
                    </label>
                    <select
                      id="cust-issue"
                      value={issueGroup}
                      onChange={(e) => {
                        const next = e.target.value;
                        setIssueGroup(next);
                        if (next !== 'อื่นๆ') setCustomIssueGroup('');
                      }}
                      className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    >
                      <option value="">-- เลือกประเภทปัญหา --</option>
                      {ISSUE_GROUPS.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                    {issueGroup === 'อื่นๆ' && (
                      <input
                        id="cust-issue-other"
                        type="text"
                        required
                        value={customIssueGroup}
                        onChange={(e) => setCustomIssueGroup(e.target.value)}
                        placeholder="กรุณาระบุประเภทปัญหา (อื่นๆ) *"
                        className="mt-2 min-h-[42px] w-full rounded-xl border border-amber-400 bg-amber-50/40 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:bg-white focus:outline-none"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="cust-dept" className="block text-sm font-semibold text-slate-700">
                    สถานที่ / อาคาร / สาขาที่ต้องการให้เข้าซ่อม *
                  </label>
                  <input
                    id="cust-dept"
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="พิมพ์อาคาร ชั้น ห้อง หรือที่อยู่หน้างาน"
                    className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                  />
                </div>

                <div>
                  <span className="block text-sm font-semibold text-slate-700">ระดับความเร่งด่วน</span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {PRIORITIES.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                          priority === p
                            ? p === 'ด่วนมาก'
                              ? 'border-red-600 bg-red-600 text-white'
                              : p === 'ด่วน'
                                ? 'border-amber-600 bg-amber-600 text-white'
                                : 'border-[#0B3D91] bg-[#0B3D91] text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="cust-desc" className="block text-sm font-semibold text-slate-700">
                    รายละเอียดอาการเสีย *
                  </label>
                  <textarea
                    id="cust-desc"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="กรุณาอธิบายอาการที่พบ รุ่นอุปกรณ์ หรือช่วงเวลาที่สะดวกให้ช่างเข้าตรวจสอบ..."
                    className="mt-1.5 w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                  />
                </div>

                <div>
                  <label
                    htmlFor="cust-images"
                    className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <ImagePlus className="h-4 w-4 text-[#1565C0]" />
                    แนบรูปภาพอาการเสีย (สูงสุด 4 รูป)
                      <input
                        id="cust-images"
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
                    <div className="mt-3 flex flex-wrap gap-2">
                      {images.map((src, idx) => (
                        <div
                          key={idx}
                          className="relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 sm:h-16 sm:w-20"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewImg(src)}
                            aria-label={`ดูภาพอาการเสียจากลูกค้า ${idx + 1}`}
                            className="h-full w-full cursor-pointer"
                          >
                            <img
                              src={src}
                              alt={`ภาพอาการเสียจากลูกค้า ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label={`ลบรูปที่ ${idx + 1}`}
                            className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-slate-900/75 text-white hover:bg-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {formError && (
                  <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || compressing}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {compressing
                    ? 'กำลังบีบอัดรูปภาพ...'
                    : submitting
                      ? 'กำลังส่งคำขอแจ้งซ่อม...'
                      : 'ส่งคำขอแจ้งซ่อม'}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Tab 2: Public Repair Status Tracker */}
        {activeTab === 'track' && (
          <div className="space-y-4">
            <form
              onSubmit={handleTrackSubmit}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <label htmlFor="cust-track-input" className="block text-sm font-bold text-slate-900">
                ค้นหาสถานะงานซ่อมของคุณ
              </label>
              <p className="mt-0.5 text-xs text-slate-500">
                กรอกรหัสใบงาน (เช่น REP-2601) ชื่อผู้แจ้ง หรือเบอร์โทรศัพท์ที่ใช้แจ้งซ่อม
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  id="cust-track-input"
                  type="text"
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  placeholder="ระบุรหัสงานซ่อม ชื่อ หรือเบอร์โทร..."
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                />
                <button
                  type="submit"
                  disabled={trackLoading}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                >
                  <Search className="h-4 w-4" />
                  {trackLoading ? 'กำลังค้นหา...' : 'ตรวจสอบสถานะ'}
                </button>
              </div>
              {trackError && (
                <p role="alert" className="mt-2.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {trackError}
                </p>
              )}
            </form>

            {hasSearched && !trackLoading && trackResults.length === 0 && !trackError && (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                ไม่พบรายการแจ้งซ่อมที่ตรงกับ &ldquo;{trackQuery}&rdquo;
              </div>
            )}

            {trackResults.length > 0 && (
              <div className="space-y-3">
                {trackResults.map((item) => {
                  const meta = statusMeta(item.status);
                  const StatusIcon = meta.Icon;
                  return (
                    <article
                      key={item.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {item.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{item.department}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.timestamp}</span>
                          </div>
                          <h3 className="mt-1 text-base font-bold text-slate-900">
                            {item.issueGroup}
                          </h3>
                        </div>

                        <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${meta.color} whitespace-nowrap`}>
                          <StatusIcon className="h-4 w-4" />
                          {meta.label}
                        </span>
                      </div>

                      <p className="mt-2 text-sm text-slate-700">{item.description}</p>

                      {item.imageUrls && item.imageUrls.length > 0 && (
                        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
                          {item.imageUrls.map((url, idx) => {
                            const imgMeta = extractDriveImagePreviewUrl(url);
                            if (!imgMeta.isSafeUrl) return null;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setPreviewImg(imgMeta.previewUrl)}
                                aria-label={`ดูรูปประกอบ ${item.id} ภาพที่ ${idx + 1}`}
                                className="shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 hover:border-[#1565C0]"
                              >
                                <img
                                  src={imgMeta.previewUrl}
                                  alt={`รูปประกอบ ${item.id} #${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="h-16 w-20 object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                        {item.assetName && (
                          <span className="inline-flex items-center gap-1 font-medium text-[#0B3D91]">
                            <Cpu className="h-3.5 w-3.5" />
                            {item.assetName}
                          </span>
                        )}
                        {item.scheduledDate && (
                          <span className="inline-flex items-center gap-1 font-mono text-indigo-700 tabular-nums">
                            <CalendarClock className="h-3.5 w-3.5" />
                            นัดเข้าซ่อม: {item.scheduledDate}
                            {item.scheduledTime ? ` ${item.scheduledTime} น.` : ''}
                          </span>
                        )}
                        <span>
                          ระดับความเร่งด่วน:{' '}
                          <strong
                            className={
                              item.priority === 'ด่วนมาก'
                                ? 'text-red-700'
                                : item.priority === 'ด่วน'
                                  ? 'text-amber-700'
                                  : 'text-slate-800'
                            }
                          >
                            {item.priority}
                          </strong>
                        </span>
                        <span>
                          ผู้รับผิดชอบ:{' '}
                          <strong className="text-slate-800">{item.technician}</strong>
                        </span>
                        {item.completedAt && (
                          <span className="font-mono text-emerald-700 tabular-nums">
                            ปิดงานเมื่อ: {item.completedAt}
                          </span>
                        )}
                      </div>

                      {item.status === 'ดำเนินการเสร็จสิ้น' && (
                        <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/50 p-3.5">
                          {item.customerRating ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800">
                                  คะแนนความพึงพอใจของคุณ
                                </span>
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((n) => (
                                    <Star
                                      key={n}
                                      className={`h-4 w-4 ${
                                        n <= (item.customerRating || 0)
                                          ? 'fill-amber-400 text-amber-500'
                                          : 'text-slate-300'
                                      }`}
                                    />
                                  ))}
                                  <span className="ml-1 font-mono text-xs font-bold text-amber-800">
                                    {item.customerRating}/5
                                  </span>
                                </div>
                              </div>
                              {item.customerFeedback && (
                                <p className="text-xs text-slate-600">
                                  &ldquo;{item.customerFeedback}&rdquo;
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-800">
                                  ประเมินความพึงพอใจงานซ่อมนี้
                                </span>
                                <div className="flex items-center gap-1">
                                  {[1, 2, 3, 4, 5].map((n) => {
                                    const active = n <= (ratingDrafts[item.id] || 0);
                                    return (
                                      <button
                                        key={n}
                                        type="button"
                                        onClick={() => {
                                          setRatingDrafts((prev) => ({ ...prev, [item.id]: n }));
                                          setRatingErrors((prev) => ({ ...prev, [item.id]: '' }));
                                        }}
                                        aria-label={`ให้คะแนน ${n} ดาว`}
                                        className="rounded-md p-1 transition hover:scale-110"
                                      >
                                        <Star
                                          className={`h-5 w-5 ${
                                            active
                                              ? 'fill-amber-400 text-amber-500'
                                              : 'text-slate-300 hover:text-amber-400'
                                          }`}
                                        />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <div className="flex flex-col gap-2 sm:flex-row">
                                <input
                                  type="text"
                                  value={feedbackDrafts[item.id] || ''}
                                  onChange={(e) =>
                                    setFeedbackDrafts((prev) => ({
                                      ...prev,
                                      [item.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="ข้อเสนอแนะเพิ่มเติม (ไม่บังคับ)..."
                                  maxLength={300}
                                  className="min-h-[38px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={ratingSubmittingId === item.id}
                                  onClick={() => void handleSubmitPublicRating(item.id)}
                                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                                >
                                  {ratingSubmittingId === item.id ? 'กำลังส่ง...' : 'ส่งคะแนน'}
                                </button>
                              </div>
                              {ratingErrors[item.id] && (
                                <p className="text-xs font-medium text-red-700">
                                  {ratingErrors[item.id]}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-center gap-2 pt-2 text-xs text-slate-500">
              <Phone className="h-3.5 w-3.5" />
              <span>หากเป็นเหตุเร่งด่วนด้านความปลอดภัย กรุณาติดต่อฝ่ายซ่อมบำรุงหน้างานโดยตรง</span>
            </div>
          </div>
        )}
      </div>
      <ImagePreviewModal
        imageUrl={previewImg}
        caption="ภาพอาการเสียที่แนบ"
        onClose={() => setPreviewImg(null)}
      />
    </div>
  );
};
