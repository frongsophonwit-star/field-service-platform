import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  CalendarClock,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MapPin,
  Package,
  PackageSearch,
  QrCode,
  Search,
  ShieldCheck,
  Truck,
  Upload,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import {
  compressImageFileToDataUrl,
  lookupCustomerTrackingByPhone,
  lookupCustomerTrackingRemote,
  normalizePhoneDigitsHub,
  ORDER_STATUS_LABELS,
  REPAIR_PROGRESS_STEPS,
  REPAIR_STATUS_LABELS,
  RepairJob,
  SurplusOrder,
  SurplusOrderStatus,
} from '../utils/commerceHubLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { MotorcycleBookingItem } from '../utils/motorcycleLogic';
import { motoBookingToCustomerOrderRecord } from '../utils/commerceHubAdapters';
import { CustomerOrderRecord } from '../types/commerceHub';
import {
  BILLING_CYCLE_LABELS,
  CodeSubscriptionItem,
  computeSubscriptionRemainingDays,
  lookupSubscriptionsByPhone,
  resolveEffectiveSubscriptionStatus,
  SUBSCRIPTION_STATUS_LABELS,
} from '../utils/subscriptionLogic';
import { QrCodeSvg } from './QrCodeSvg';
import {
  CustomerStaffStatusRecord,
  fetchCustomerRepairStatusFromStaffGas,
  getCustomerParityStatusLabel,
} from '../utils/repairShowcaseBridge';

interface CustomerTrackingPortalProps {
  initialPhone?: string;
  orders: SurplusOrder[];
  repairJobs: RepairJob[];
  motoBookings?: MotorcycleBookingItem[];
  subscriptions?: CodeSubscriptionItem[];
  commerceApiUrl?: string;
  repairShopAddress: string;
  profile: ProfileData;
  paymentProfile: PaymentProfile;
  onBackToSite: () => void;
  onSubmitRepairSlip: (
    jobId: string,
    phone: string,
    payload: { slipDataUrl: string; slipFileName?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onSubmitRepairInbound: (
    jobId: string,
    phone: string,
    payload: { inboundTrackingNo: string; inboundCarrierName?: string }
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelRepairJob: (
    jobId: string,
    phone: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const ORDER_STEPS: SurplusOrderStatus[] = ['PENDING_SLIP', 'PACKING', 'SHIPPED'];

const INBOUND_CARRIER_OPTIONS = [
  'Flash Express',
  'Kerry Express',
  'J&T Express',
  'ไปรษณีย์ไทย (EMS)',
  'SPX Express',
  'ขนส่งอื่นๆ',
];

function formatThb(n: number): string {
  return `฿${(Number(n) || 0).toLocaleString('th-TH')}`;
}

async function copyTextSafe(text: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(ta);
  }
}

export function CustomerTrackingPortal({
  initialPhone = '',
  orders,
  repairJobs,
  motoBookings = [],
  subscriptions = [],
  commerceApiUrl,
  repairShopAddress,
  profile,
  paymentProfile,
  onBackToSite,
  onSubmitRepairSlip,
  onSubmitRepairInbound,
  onCancelRepairJob,
}: CustomerTrackingPortalProps) {
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [searchedPhone, setSearchedPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activePortalTab, setActivePortalTab] = useState<'ORDERS' | 'REPAIRS' | 'RENTALS'>(
    'ORDERS'
  );

  const [remoteResults, setRemoteResults] = useState<{
    orders: Array<Omit<SurplusOrder, 'shippingAddress'> & { maskedAddress: string }>;
    repairJobs: Array<Omit<RepairJob, 'customerAddress'>>;
  } | null>(null);
  const [staffStatusRecords, setStaffStatusRecords] = useState<CustomerStaffStatusRecord[]>([]);

  // Repair QR payment modal
  const [payingRepairJob, setPayingRepairJob] = useState<Omit<RepairJob, 'customerAddress'> | null>(
    null
  );
  const [repairSlipDataUrl, setRepairSlipDataUrl] = useState('');
  const [repairSlipFileName, setRepairSlipFileName] = useState('');
  const [repairPayError, setRepairPayError] = useState<string | null>(null);
  const [submittingRepairSlip, setSubmittingRepairSlip] = useState(false);
  const [repairSlipSuccess, setRepairSlipSuccess] = useState<string | null>(null);

  // Repair quote decision & inbound parcel tracking states
  const [inboundFormJobId, setInboundFormJobId] = useState<string | null>(null);
  const [inboundCarrierByJob, setInboundCarrierByJob] = useState<Record<string, string>>({});
  const [inboundTrackingByJob, setInboundTrackingByJob] = useState<Record<string, string>>({});
  const [inboundBusyJobId, setInboundBusyJobId] = useState<string | null>(null);
  const [inboundErrorByJob, setInboundErrorByJob] = useState<Record<string, string | null>>({});
  const [confirmCancelJobId, setConfirmCancelJobId] = useState<string | null>(null);
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);

  const runSearch = async (rawPhone: string) => {
    const trimmed = rawPhone.trim();
    const digits = normalizePhoneDigitsHub(trimmed);
    const isRepCode = /^REP-[A-Z0-9-]+$/i.test(trimmed);
    if (!isRepCode && digits.length < 9) {
      setErrorMsg('กรุณากรอกเบอร์โทรศัพท์ 9–10 หลัก หรือรหัสใบงาน REP-XXXX');
      return;
    }
    setErrorMsg(null);
    setLoading(true);
    setSearchedPhone(trimmed);

    try {
      const [commerceRes, staffRes] = await Promise.allSettled([
        commerceApiUrl && !isRepCode
          ? lookupCustomerTrackingRemote(commerceApiUrl, trimmed)
          : Promise.resolve(null),
        fetchCustomerRepairStatusFromStaffGas(trimmed),
      ]);

      if (
        commerceRes.status === 'fulfilled' &&
        commerceRes.value &&
        commerceRes.value.ok
      ) {
        setRemoteResults({
          orders: Array.isArray(commerceRes.value.orders)
            ? commerceRes.value.orders.filter(Boolean)
            : [],
          repairJobs: Array.isArray(commerceRes.value.repairJobs)
            ? commerceRes.value.repairJobs.filter(Boolean)
            : [],
        });
      } else {
        setRemoteResults(null);
      }

      if (staffRes.status === 'fulfilled' && staffRes.value.ok) {
        setStaffStatusRecords(staffRes.value.records);
      } else {
        setStaffStatusRecords([]);
      }
    } catch {
      setRemoteResults(null);
      setStaffStatusRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialPhone && normalizePhoneDigitsHub(initialPhone).length >= 9) {
      setPhoneInput(initialPhone);
      void runSearch(initialPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhone]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSearch(phoneInput);
  };

  const localResults = searchedPhone
    ? /^REP-[A-Z0-9-]+$/i.test(searchedPhone.trim())
      ? {
          orders: [],
          repairJobs: repairJobs
            .filter(
              (r) => r.jobNo.trim().toUpperCase() === searchedPhone.trim().toUpperCase()
            )
            .map(({ customerAddress: _omit, ...rest }) => rest),
        }
      : lookupCustomerTrackingByPhone(orders, repairJobs, searchedPhone)
    : { orders: [], repairJobs: [] };

  // Merge remote + local deduplicated by id (null/undefined-safe)
  const displayedOrders = (() => {
    const map = new Map<
      string,
      Omit<SurplusOrder, 'shippingAddress'> & { maskedAddress: string }
    >();
    for (const o of remoteResults?.orders || []) {
      if (o && o.id) map.set(o.id, o);
    }
    for (const o of localResults.orders || []) {
      if (o && o.id) map.set(o.id, o);
    }
    return Array.from(map.values());
  })();

  const displayedRepairs = (() => {
    const map = new Map<string, Omit<RepairJob, 'customerAddress'>>();
    for (const r of remoteResults?.repairJobs || []) {
      if (r && r.id) map.set(r.id, r);
    }
    for (const r of localResults.repairJobs || []) {
      if (r && r.id) map.set(r.id, r);
    }
    return Array.from(map.values());
  })();

  const displayedMotoBookings: CustomerOrderRecord[] = searchedPhone
    ? (Array.isArray(motoBookings) ? motoBookings : [])
        .filter(
          (b) =>
            b &&
            normalizePhoneDigitsHub(b.customerPhone || '') === normalizePhoneDigitsHub(searchedPhone)
        )
        .map((b) => motoBookingToCustomerOrderRecord(b, false))
    : [];

  const displayedSubscriptions = searchedPhone
    ? lookupSubscriptionsByPhone(Array.isArray(subscriptions) ? subscriptions : [], searchedPhone)
    : [];

  useEffect(() => {
    if (
      displayedOrders.length > 0 &&
      displayedRepairs.length === 0 &&
      displayedMotoBookings.length === 0 &&
      displayedSubscriptions.length === 0
    ) {
      setActivePortalTab('ORDERS');
    } else if (
      (displayedRepairs.length > 0 || staffStatusRecords.length > 0) &&
      displayedOrders.length === 0 &&
      displayedMotoBookings.length === 0 &&
      displayedSubscriptions.length === 0
    ) {
      setActivePortalTab('REPAIRS');
    } else if (
      displayedOrders.length === 0 &&
      displayedRepairs.length === 0 &&
      (displayedMotoBookings.length > 0 || displayedSubscriptions.length > 0)
    ) {
      setActivePortalTab('RENTALS');
    }
  }, [
    displayedOrders.length,
    displayedRepairs.length,
    staffStatusRecords.length,
    displayedMotoBookings.length,
    displayedSubscriptions.length,
  ]);

  const handleCopyTracking = async (id: string, trackingNo: string) => {
    await copyTextSafe(trackingNo);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2200);
  };

  const handleRepairSlipFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, 1280, 0.78);
      if (!res.ok || !res.dataUrl) {
        setRepairPayError(res.error || 'ไฟล์รูปภาพไม่ถูกต้อง');
        return;
      }
      setRepairSlipDataUrl(res.dataUrl);
      setRepairSlipFileName(file.name);
      setRepairPayError(null);
    } catch {
      setRepairPayError('ไม่สามารถบีบอัดรูปสลิปได้ กรุณาลองใหม่');
    }
  };

  const handleConfirmRepairSlip = async (e: FormEvent) => {
    e.preventDefault();
    if (!payingRepairJob) return;
    if (!repairSlipDataUrl) {
      setRepairPayError('กรุณาแนบรูปสลิปโอนเงินค่าซ่อมก่อนกดส่ง');
      return;
    }
    setSubmittingRepairSlip(true);
    setRepairPayError(null);
    try {
      const res = await onSubmitRepairSlip(payingRepairJob.id, searchedPhone, {
        slipDataUrl: repairSlipDataUrl,
        slipFileName: repairSlipFileName,
      });
      if (!res.ok) {
        setRepairPayError(res.error || 'ไม่สามารถส่งสลิปได้');
        return;
      }
      setRepairSlipSuccess(
        `ส่งสลิปค่าซ่อมใบงาน ${payingRepairJob.jobNo} เรียบร้อยแล้ว ช่างเจ้าของจะตรวจสอบยอดและจัดส่งพัสดุกลับให้ทันที`
      );
      setPayingRepairJob(null);
      setRepairSlipDataUrl('');
      setRepairSlipFileName('');
    } catch (err) {
      setRepairPayError(err instanceof Error ? err.message : 'ไม่สามารถส่งสลิปได้');
    } finally {
      setSubmittingRepairSlip(false);
    }
  };

  const handleSubmitInboundTracking = async (job: Omit<RepairJob, 'customerAddress'>) => {
    const trackingNo = (inboundTrackingByJob[job.id] ?? job.inboundTrackingNo ?? '').trim();
    const carrierName =
      inboundCarrierByJob[job.id] ?? job.inboundCarrierName ?? INBOUND_CARRIER_OPTIONS[0];
    if (trackingNo.length < 4) {
      setInboundErrorByJob((prev) => ({
        ...prev,
        [job.id]: 'กรุณากรอกเลขพัสดุขาเข้าอย่างน้อย 4 ตัวอักษร',
      }));
      return;
    }
    setInboundBusyJobId(job.id);
    setInboundErrorByJob((prev) => ({ ...prev, [job.id]: null }));
    try {
      const res = await onSubmitRepairInbound(job.id, searchedPhone, {
        inboundTrackingNo: trackingNo,
        inboundCarrierName: carrierName,
      });
      if (!res.ok) {
        setInboundErrorByJob((prev) => ({
          ...prev,
          [job.id]: res.error || 'ไม่สามารถบันทึกเลขพัสดุขาเข้าได้',
        }));
        return;
      }
      setInboundFormJobId(null);
      setConfirmCancelJobId(null);
      setRepairSlipSuccess(
        `บันทึกเลขพัสดุขาเข้า (${carrierName}: ${trackingNo}) สำหรับใบงาน ${job.jobNo} เรียบร้อยแล้ว`
      );
    } catch (err) {
      setInboundErrorByJob((prev) => ({
        ...prev,
        [job.id]: err instanceof Error ? err.message : 'ไม่สามารถบันทึกเลขพัสดุขาเข้าได้',
      }));
    } finally {
      setInboundBusyJobId(null);
    }
  };

  const handleConfirmCancelJob = async (job: Omit<RepairJob, 'customerAddress'>) => {
    setInboundBusyJobId(job.id);
    setInboundErrorByJob((prev) => ({ ...prev, [job.id]: null }));
    try {
      const res = await onCancelRepairJob(job.id, searchedPhone);
      if (!res.ok) {
        setInboundErrorByJob((prev) => ({
          ...prev,
          [job.id]: res.error || 'ไม่สามารถยกเลิกใบซ่อมได้',
        }));
        return;
      }
      setConfirmCancelJobId(null);
      setInboundFormJobId(null);
      setRepairSlipSuccess(`ยกเลิกใบแจ้งซ่อม ${job.jobNo} เรียบร้อยแล้ว`);
    } catch (err) {
      setInboundErrorByJob((prev) => ({
        ...prev,
        [job.id]: err instanceof Error ? err.message : 'ไม่สามารถยกเลิกใบซ่อมได้',
      }));
    } finally {
      setInboundBusyJobId(null);
    }
  };

  const totalFound =
    displayedOrders.length +
    displayedRepairs.length +
    staffStatusRecords.length +
    displayedMotoBookings.length +
    displayedSubscriptions.length;

  return (
    <div
      data-testid="customer-tracking-portal"
      className="bg-[#F4F7FB] py-6 sm:py-8 flex flex-col"
    >
      <div className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 space-y-6">
        {/* Navy Gradient Hero Banner + Phone / REP-XXXX Lookup */}
        <div className="bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] rounded-2xl p-5 sm:p-7 text-white shadow-md space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-[11px] font-semibold text-blue-100">
                <PackageSearch className="w-3.5 h-3.5 text-blue-300 shrink-0" aria-hidden="true" />
                <span>Customer Self-Service Tracking · ไม่ต้องสมัครสมาชิก</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                เช็กสถานะงานซ่อม &amp; พัสดุ
              </h1>
              <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed max-w-2xl">
                กรอกเบอร์โทรศัพท์ 10 หลัก หรือรหัสใบงาน REP-XXXX เพื่อติดตาม Timeline สถานะงานซ่อม เลขพัสดุ คลิปเทสต์ สแกนจ่าย QR และรายการสั่งซื้อ
              </p>
            </div>
            <button
              type="button"
              data-testid="tracking-back-site-btn"
              onClick={onBackToSite}
              className="inline-flex h-10 items-center gap-1.5 px-3.5 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl transition-colors whitespace-nowrap shrink-0 self-start cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับหน้าหลัก</span>
            </button>
          </div>

          <form
            data-testid="tracking-phone-form"
            onSubmit={handleSubmit}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              data-testid="tracking-phone-input"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="กรอกเบอร์โทร 08x-xxx-xxxx หรือรหัสใบงาน REP-XXXX"
              className="flex-1 h-12 px-4 text-sm font-mono bg-white text-slate-900 placeholder:text-slate-400 border border-white/20 rounded-xl shadow-xs focus:outline-none focus:ring-2 focus:ring-blue-400"
            />
            <button
              type="submit"
              disabled={loading}
              data-testid="tracking-search-btn"
              className="inline-flex h-12 items-center justify-center gap-2 px-6 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-500 shadow-sm disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? 'กำลังค้นหา...' : 'ค้นหาสถานะ'}</span>
            </button>
          </form>

          {errorMsg && (
            <p
              role="alert"
              data-testid="tracking-error"
              className="text-xs font-medium text-red-100 bg-red-500/20 border border-red-300/40 rounded-xl px-3.5 py-2.5"
            >
              {errorMsg}
            </p>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-blue-200/90">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
            <span>
              ระบบแสดงเฉพาะรายการที่ตรงกับเบอร์โทรของคุณ และปกปิดที่อยู่เต็มเพื่อความเป็นส่วนตัว
            </span>
          </p>
        </div>

        {repairSlipSuccess && (
          <div
            role="status"
            data-testid="repair-slip-success-banner"
            className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-semibold text-emerald-800 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{repairSlipSuccess}</span>
          </div>
        )}

        {/* Search Results */}
        {searchedPhone && !loading && (
          <div className="space-y-6">
            {totalFound === 0 ? (
              <div
                data-testid="tracking-empty-result"
                className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2"
              >
                <p className="text-sm font-semibold text-navy-900">
                  ไม่พบรายการสั่งซื้อหรืองานซ่อมของเบอร์ {searchedPhone}
                </p>
                <p className="text-xs text-slate-500">
                  กรุณาตรวจสอบตัวเลขเบอร์โทรศัพท์ หรือทัก LINE: {profile.lineId} เพื่อให้ช่างตรวจสอบให้ทันที
                </p>
              </div>
            ) : (
              <>
                {/* 0A. Code Rental Subscriptions (Expiry & Active Status) */}
                {activePortalTab === 'RENTALS' && displayedSubscriptions.length > 0 && (
                  <section data-testid="tracking-subscriptions-list" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-navy-900">
                        รายการเช่าใช้งานระบบ / ซอร์สโค้ด ({displayedSubscriptions.length})
                      </h2>
                    </div>

                    {displayedSubscriptions.map((sub) => {
                      const effectiveStatus = resolveEffectiveSubscriptionStatus(sub);
                      const remainingDays = computeSubscriptionRemainingDays(sub.expiryDate);
                      return (
                        <article
                          key={sub.id}
                          data-testid={`tracked-subscription-${sub.id}`}
                          className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-bold text-blue-800">
                                {sub.subNo} · {BILLING_CYCLE_LABELS[sub.billingCycle]}
                              </p>
                              <h3 className="font-display text-base font-bold text-navy-900 mt-0.5">
                                {sub.productName}
                              </h3>
                              <p className="text-xs text-slate-600 mt-0.5">
                                ผู้เช่า: {sub.customerName} · ร้าน/โดเมน:{' '}
                                <span className="font-mono text-slate-800">
                                  {sub.customerOrgOrDomain}
                                </span>
                              </p>
                            </div>

                            <div className="text-right shrink-0">
                              <p className="font-mono text-base font-bold text-navy-900 tabular-nums">
                                {formatThb(sub.priceThb)}
                              </p>
                              <span
                                data-testid={`tracked-subscription-status-${sub.id}`}
                                className={`inline-block mt-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                                  effectiveStatus === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : effectiveStatus === 'PENDING'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-red-50 text-red-700 border-red-200'
                                }`}
                              >
                                {SUBSCRIPTION_STATUS_LABELS[effectiveStatus]}
                              </span>
                            </div>
                          </div>

                          {effectiveStatus === 'PENDING' ? (
                            <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3.5 py-2.5 text-xs text-amber-900">
                              ได้รับสลิปโอนเงินแล้ว อยู่ระหว่างเจ้าของระบบตรวจสอบยอด เมื่ออนุมัติระบบจะเปิดสิทธิ์และเริ่มนับอายุ{' '}
                              <strong className="font-mono">{sub.durationDays} วัน</strong> ทันที
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                              <div>
                                <p className="text-slate-500">วันเริ่มใช้งาน</p>
                                <p className="font-mono font-semibold text-navy-900 mt-0.5">
                                  {sub.startDate || '-'}
                                </p>
                              </div>
                              <div>
                                <p className="text-slate-500">วันหมดอายุ (Expiry Date)</p>
                                <p
                                  data-testid={`tracked-subscription-expiry-${sub.id}`}
                                  className="font-mono font-bold text-blue-800 mt-0.5"
                                >
                                  {sub.expiryDate || '-'}
                                </p>
                              </div>
                              <div>
                                <p className="text-slate-500">ระยะเวลาคงเหลือ</p>
                                <p
                                  className={`font-mono font-bold mt-0.5 tabular-nums ${
                                    remainingDays !== null && remainingDays >= 7
                                      ? 'text-emerald-700'
                                      : remainingDays !== null && remainingDays >= 0
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                  }`}
                                >
                                  {remainingDays === null
                                    ? '-'
                                    : remainingDays >= 0
                                      ? `เหลือ ${remainingDays} วัน`
                                      : `หมดอายุแล้ว ${Math.abs(remainingDays)} วัน`}
                                </p>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                )}

                {/* 0. Motorcycle Bookings (MOTO_BOOKING) */}
                {activePortalTab === 'RENTALS' && displayedMotoBookings.length > 0 && (
                  <section data-testid="tracking-moto-bookings-list" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Bike className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-navy-900">
                        รายการจองรถมอเตอร์ไซค์ ({displayedMotoBookings.length})
                      </h2>
                    </div>

                    {displayedMotoBookings.map((bk) => (
                      <article
                        key={bk.orderId}
                        data-testid={`tracked-moto-booking-${bk.orderId}`}
                        className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-mono text-xs font-bold text-blue-800">
                              {bk.orderId} · จองเมื่อ {bk.createdAt}
                            </p>
                            <h3 className="font-display text-base font-bold text-navy-900 mt-0.5">
                              {bk.itemTitle}
                            </h3>
                            {bk.paymentPlanSummary && (
                              <p className="text-xs font-mono text-slate-600 mt-1">
                                {bk.paymentPlanSummary}
                              </p>
                            )}
                            <p className="text-xs text-slate-500 mt-1">{bk.shippingOrNotes}</p>
                          </div>
                          <span
                            className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                              bk.status === 'รอตรวจสอบยอด'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : bk.status === 'ยืนยันยอดแล้ว' || bk.status === 'เสร็จสิ้น'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {bk.status}
                          </span>
                        </div>
                      </article>
                    ))}
                  </section>
                )}

                <div
                  role="tablist"
                  aria-label="รายการสั่งซื้อและงานซ่อม"
                  className="grid grid-cols-3 gap-2 bg-white border border-slate-200/80 rounded-2xl p-1.5 shadow-xs"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePortalTab === 'ORDERS'}
                    onClick={() => setActivePortalTab('ORDERS')}
                    className={`h-11 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      activePortalTab === 'ORDERS'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F244A]'
                    }`}
                  >
                    รายการสั่งซื้ออะไหล่ ({displayedOrders.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePortalTab === 'REPAIRS'}
                    onClick={() => setActivePortalTab('REPAIRS')}
                    className={`h-11 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      activePortalTab === 'REPAIRS'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F244A]'
                    }`}
                  >
                    รายการส่งซ่อมบอร์ด ({displayedRepairs.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activePortalTab === 'RENTALS'}
                    onClick={() => setActivePortalTab('RENTALS')}
                    className={`h-11 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      activePortalTab === 'RENTALS'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-[#0F244A]'
                    }`}
                  >
                    เช่าระบบ / ผ่อนรถ ({displayedMotoBookings.length + displayedSubscriptions.length})
                  </button>
                </div>

                {/* 1. Surplus Orders */}
                {activePortalTab === 'ORDERS' && displayedOrders.length > 0 && (
                  <section data-testid="tracking-orders-list" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-navy-900">
                        รายการสั่งซื้ออะไหล่ / เครื่องมือช่าง ({displayedOrders.length})
                      </h2>
                    </div>

                    {displayedOrders.map((order) => {
                      const activeStepIdx = ORDER_STEPS.indexOf(order.status);
                      return (
                        <article
                          key={order.id}
                          data-testid={`tracked-order-${order.id}`}
                          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <p className="font-mono text-xs font-bold text-blue-800">
                                {order.orderNo} · สั่งซื้อเมื่อ {order.createdAt}
                              </p>
                              <h3 className="font-display text-base font-bold text-navy-900 mt-0.5">
                                {order.productTitle}
                              </h3>
                              <p className="text-xs text-slate-500 mt-0.5">
                                ผู้รับ: {order.customerName} · ที่อยู่จัดส่ง: {order.maskedAddress}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="font-mono text-base font-bold text-navy-900 tabular-nums">
                                {formatThb(order.totalThb)}
                              </p>
                              <span
                                className={`inline-block mt-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                                  order.status === 'SHIPPED'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : order.status === 'CANCELLED'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {ORDER_STATUS_LABELS[order.status]}
                              </span>
                            </div>
                          </div>

                          {/* Parcel-App Style Order Status Timeline */}
                          {order.status !== 'CANCELLED' && (
                            <div className="relative pt-2 pb-1">
                              <div className="hidden sm:block absolute top-6 left-[16%] right-[16%] h-0.5 bg-slate-200" aria-hidden="true" />
                              <div className="grid grid-cols-3 gap-2">
                                {ORDER_STEPS.map((st, idx) => {
                                  const done = activeStepIdx >= idx;
                                  const isCurrent = activeStepIdx === idx;
                                  return (
                                    <div key={st} className="relative flex flex-col items-center text-center gap-1.5">
                                      <div
                                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                          done
                                            ? isCurrent
                                              ? 'bg-blue-600 text-white ring-4 ring-blue-100 shadow-sm'
                                              : 'bg-emerald-600 text-white'
                                            : 'bg-slate-100 text-slate-400 border border-slate-200'
                                        }`}
                                      >
                                        {done && !isCurrent ? (
                                          <Check className="w-4 h-4" aria-hidden="true" />
                                        ) : (
                                          idx + 1
                                        )}
                                      </div>
                                      <span
                                        className={`text-[11px] font-semibold leading-snug ${
                                          done ? 'text-[#0F244A]' : 'text-slate-400'
                                        }`}
                                      >
                                        {ORDER_STATUS_LABELS[st]}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Tracking No Box */}
                          {order.trackingNo && (
                            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-xs">
                                <p className="text-emerald-800 font-semibold">
                                  เลขพัสดุจัดส่ง ({order.carrierName || 'ขนส่งพัสดุ'})
                                </p>
                                <p
                                  data-testid={`tracking-no-order-${order.id}`}
                                  className="font-mono text-sm font-bold text-navy-900 mt-0.5"
                                >
                                  {order.trackingNo}
                                </p>
                              </div>
                              <button
                                type="button"
                                data-testid={`copy-tracking-order-${order.id}`}
                                onClick={() => handleCopyTracking(order.id, order.trackingNo!)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50"
                              >
                                {copiedId === order.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {copiedId === order.id ? 'คัดลอกเลขพัสดุแล้ว' : 'คัดลอกเลขพัสดุ'}
                                </span>
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                )}

                {/* 2A. Live Staff-OS Two-Way Status Parity Cards */}
                {staffStatusRecords.length > 0 && (
                  <section data-testid="tracking-staff-parity-list" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-blue-600" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-[#0F244A]">
                        สถานะงานซ่อมล่าสุดจากระบบช่าง (Staff-OS Live Sync · {staffStatusRecords.length})
                      </h2>
                    </div>

                    {staffStatusRecords.map((rec) => {
                      const badgeCls =
                        rec.status === 'CLOSED' || rec.status === 'COMPLETED'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : rec.status === 'IN_PROGRESS'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200';
                      return (
                        <article
                          key={rec.workOrderCode}
                          data-testid={`staff-parity-card-${rec.workOrderCode}`}
                          className="bg-white border border-blue-200/80 rounded-2xl p-4 sm:p-5 space-y-2.5 shadow-sm"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-bold text-blue-700">
                                {rec.workOrderCode} · {rec.category}
                              </p>
                              <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 mt-0.5">
                                {rec.title}
                              </h3>
                            </div>
                            <span
                              data-testid={`staff-parity-status-${rec.workOrderCode}`}
                              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${badgeCls}`}
                            >
                              {getCustomerParityStatusLabel(rec.status)} ({rec.status})
                            </span>
                          </div>

                          {rec.technician && (
                            <p className="text-xs text-slate-600">
                              ช่างผู้รับผิดชอบ: <span className="font-semibold text-slate-800">{rec.technician}</span>
                            </p>
                          )}
                          {rec.summary && (
                            <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                              {rec.summary}
                            </p>
                          )}
                          {rec.afterImages.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {rec.afterImages.map((imgUrl, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setPreviewPhotoUrl(imgUrl)}
                                  className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 cursor-pointer"
                                >
                                  <img
                                    src={imgUrl}
                                    alt={`รูปหลังซ่อม ${rec.workOrderCode}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                )}

                {/* 2. Mail-in Repair Jobs */}
                {activePortalTab === 'REPAIRS' && displayedRepairs.length > 0 && (
                  <section data-testid="tracking-repairs-list" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Wrench className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <h2 className="font-display text-base font-bold text-navy-900">
                        รายการส่งซ่อมเครื่องใช้ไฟฟ้า / บอร์ดอิเล็กทรอนิกส์ ({displayedRepairs.length})
                      </h2>
                    </div>

                    {displayedRepairs.map((job) => {
                      const activeStepIdx = REPAIR_PROGRESS_STEPS.indexOf(job.status);
                      const totalRepairDue = job.repairFeeThb + job.returnShippingFeeThb;
                      const isQuotedOrLater =
                        job.status !== 'WAITING_PARCEL' && job.status !== 'CANCELLED';
                      const isImageMedia =
                        job.testMediaUrl &&
                        (/\.(jpg|jpeg|png|webp)$/i.test(job.testMediaUrl) ||
                          job.testMediaUrl.startsWith('data:image/'));
                      const faultPhotos = job.faultPhotos || [];
                      const isInboundFormOpen = inboundFormJobId === job.id;
                      const inboundCarrierVal =
                        inboundCarrierByJob[job.id] ??
                        job.inboundCarrierName ??
                        INBOUND_CARRIER_OPTIONS[0];
                      const inboundTrackVal =
                        inboundTrackingByJob[job.id] ?? job.inboundTrackingNo ?? '';
                      const inboundErr = inboundErrorByJob[job.id];
                      const isBusy = inboundBusyJobId === job.id;

                      return (
                        <article
                          key={job.id}
                          data-testid={`tracked-repair-${job.id}`}
                          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="font-mono text-xs font-bold text-blue-800">
                                {job.jobNo} · แจ้งซ่อมเมื่อ {job.createdAt}
                              </p>
                              <h3 className="font-display text-base font-bold text-navy-900 mt-0.5">
                                {job.deviceName}
                              </h3>
                              <p className="text-xs text-slate-600 mt-1">
                                <strong>อาการแจ้งซ่อม:</strong> {job.faultDescription}
                              </p>
                              {job.quoteNote && (
                                <p className="text-xs text-blue-900 bg-blue-50/70 border border-blue-200 rounded-lg px-3 py-2 mt-2">
                                  <strong>หมายเหตุประเมินราคาจากช่าง:</strong> {job.quoteNote}
                                </p>
                              )}
                              {job.repairDetail && (
                                <p className="text-xs text-slate-700 mt-1.5">
                                  <strong>รายละเอียดการซ่อมของช่าง:</strong> {job.repairDetail}
                                </p>
                              )}
                            </div>

                            <div className="text-right shrink-0">
                              {job.status === 'WAITING_PARCEL' && job.repairFeeThb === 0 ? (
                                <p className="text-sm font-bold text-amber-800">รอประเมินราคา</p>
                              ) : (
                                <>
                                  <p className="font-mono text-base font-bold text-navy-900 tabular-nums">
                                    {formatThb(totalRepairDue)}
                                  </p>
                                  <p className="text-[11px] text-slate-500">
                                    ค่าซ่อม {formatThb(job.repairFeeThb)} + ส่งกลับ{' '}
                                    {formatThb(job.returnShippingFeeThb)}
                                  </p>
                                </>
                              )}
                              <span
                                data-testid={`tracked-repair-status-${job.id}`}
                                className={`inline-block mt-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md border ${
                                  job.status === 'SHIPPED_BACK'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : job.status === 'CANCELLED'
                                      ? 'bg-red-50 text-red-700 border-red-200'
                                      : job.status === 'REPAIRED_UNPAID'
                                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                                        : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                {REPAIR_STATUS_LABELS[job.status]}
                              </span>
                            </div>
                          </div>

                          {/* 5-Step Parcel-App Repair Timeline (or Cancelled State) */}
                          {job.status === 'CANCELLED' ? (
                            <div
                              data-testid={`repair-cancelled-banner-${job.id}`}
                              className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-semibold text-red-800 flex items-center gap-2"
                            >
                              <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>
                                ใบแจ้งซ่อมนี้ถูกยกเลิกโดยลูกค้าแล้ว (ไม่มีค่าใช้จ่ายในการประเมินราคา)
                              </span>
                            </div>
                          ) : (
                            <div
                              data-testid={`repair-stepper-${job.id}`}
                              className="relative bg-slate-50/80 border border-slate-200/80 rounded-xl p-4"
                            >
                              <div
                                className="hidden sm:block absolute top-8 left-[10%] right-[10%] h-0.5 bg-slate-200"
                                aria-hidden="true"
                              />
                              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 sm:gap-2">
                                {REPAIR_PROGRESS_STEPS.map((st, idx) => {
                                  const done = activeStepIdx >= idx;
                                  const isCurrent = activeStepIdx === idx;
                                  return (
                                    <div
                                      key={st}
                                      className="relative flex sm:flex-col items-center sm:text-center gap-3 sm:gap-2"
                                    >
                                      <div
                                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 transition-all ${
                                          done
                                            ? isCurrent
                                              ? 'bg-blue-600 text-white ring-4 ring-blue-100 shadow-sm'
                                              : 'bg-emerald-600 text-white'
                                            : 'bg-white text-slate-400 border border-slate-200'
                                        }`}
                                      >
                                        {done && !isCurrent ? (
                                          <Check className="w-4 h-4" aria-hidden="true" />
                                        ) : (
                                          idx + 1
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <p
                                          className={`text-[11px] font-semibold leading-snug ${
                                            isCurrent
                                              ? 'text-blue-700 font-bold'
                                              : done
                                                ? 'text-[#0F244A]'
                                                : 'text-slate-400'
                                          }`}
                                        >
                                          {REPAIR_STATUS_LABELS[st]}
                                        </p>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Customer-Uploaded Fault Photos (1–7 thumbnails) */}
                          {faultPhotos.length > 0 && (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                                <Camera className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                                <span>รูปอาการเสียที่แนบมา ({faultPhotos.length} รูป · กดดูภาพขยาย)</span>
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {faultPhotos.map((src, idx) => (
                                  <button
                                    key={`${job.id}-fault-${idx}`}
                                    type="button"
                                    onClick={() => setPreviewPhotoUrl(src)}
                                    className="w-14 h-14 rounded-lg overflow-hidden border border-slate-200 hover:border-blue-600 transition-colors bg-slate-100 shrink-0"
                                  >
                                    <img
                                      src={src}
                                      alt={`รูปอาการเสีย ${job.jobNo} รูปที่ ${idx + 1}`}
                                      className="w-full h-full object-cover"
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Pending Quote Info */}
                          {job.status === 'WAITING_PARCEL' && (
                            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600">
                              ช่างได้รับรูปอาการเสียแล้ว กำลังตรวจสอบเพื่อแจ้งราคาประเมินและที่อยู่สำหรับส่งพัสดุในหน้านี้ (ประเมินฟรี ไม่มีค่าใช้จ่าย)
                            </div>
                          )}

                          {/* Auto-Displayed Shop Mail-in Address + Quote Decision + Inbound Tracking */}
                          {job.status === 'WAITING_PARCEL' && (
                            <div
                              data-testid={`repair-quote-action-panel-${job.id}`}
                              className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5"
                            >
                              {/* Shop Shipping Address (Auto-displayed after quote) */}
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-200">
                                <div className="text-xs space-y-1">
                                  <p className="font-semibold text-navy-900 flex items-center gap-1.5">
                                    <MapPin className="w-3.5 h-3.5 text-blue-800 shrink-0" aria-hidden="true" />
                                    <span>ที่อยู่สำหรับส่งพัสดุมาซ่อม (แพ็กกันกระแทก + แนบเบอร์โทรในกล่อง)</span>
                                  </p>
                                  <p
                                    data-testid={`repair-shop-address-${job.id}`}
                                    className="text-slate-700 whitespace-pre-line leading-relaxed"
                                  >
                                    {repairShopAddress}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  data-testid={`copy-shop-address-${job.id}`}
                                  onClick={() =>
                                    handleCopyTracking(`addr-${job.id}`, repairShopAddress)
                                  }
                                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0"
                                >
                                  {copiedId === `addr-${job.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>
                                    {copiedId === `addr-${job.id}`
                                      ? 'คัดลอกที่อยู่แล้ว'
                                      : 'คัดลอกที่อยู่ส่งซ่อม'}
                                  </span>
                                </button>
                              </div>

                              {/* Already submitted inbound tracking OR decision actions */}
                              {job.inboundTrackingNo && !isInboundFormOpen ? (
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <div className="text-xs">
                                    <p className="font-semibold text-emerald-800 flex items-center gap-1.5">
                                      <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>
                                        ตกลงส่งซ่อมแล้ว · พัสดุขาเข้า ({job.inboundCarrierName || 'ขนส่งพัสดุ'})
                                      </span>
                                    </p>
                                    <p
                                      data-testid={`inbound-tracking-display-${job.id}`}
                                      className="font-mono text-sm font-bold text-navy-900 mt-0.5"
                                    >
                                      {job.inboundTrackingNo}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInboundFormJobId(job.id);
                                      setInboundTrackingByJob((prev) => ({
                                        ...prev,
                                        [job.id]: job.inboundTrackingNo || '',
                                      }));
                                      setInboundCarrierByJob((prev) => ({
                                        ...prev,
                                        [job.id]:
                                          job.inboundCarrierName || INBOUND_CARRIER_OPTIONS[0],
                                      }));
                                    }}
                                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                                  >
                                    แก้ไขเลขพัสดุขาเข้า
                                  </button>
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      data-testid={`repair-accept-quote-btn-${job.id}`}
                                      onClick={() => {
                                        setInboundFormJobId(isInboundFormOpen ? null : job.id);
                                        setConfirmCancelJobId(null);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                                    >
                                      <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>ตกลงส่งซ่อม &amp; กรอกเลขพัสดุขาเข้า</span>
                                    </button>

                                    {confirmCancelJobId === job.id ? (
                                      <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5 text-xs">
                                        <span className="font-semibold text-red-800">
                                          ยืนยันยกเลิกใบซ่อม?
                                        </span>
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          data-testid={`repair-confirm-cancel-btn-${job.id}`}
                                          onClick={() => void handleConfirmCancelJob(job)}
                                          className="px-2.5 py-1 font-semibold text-white bg-red-600 rounded hover:bg-red-700 disabled:opacity-50"
                                        >
                                          ยืนยันยกเลิก
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmCancelJobId(null)}
                                          className="px-2 py-1 font-semibold text-slate-600 hover:text-navy-900"
                                        >
                                          กลับ
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        data-testid={`repair-cancel-quote-btn-${job.id}`}
                                        onClick={() => {
                                          setConfirmCancelJobId(job.id);
                                          setInboundFormJobId(null);
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                                      >
                                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>ยกเลิกใบซ่อม</span>
                                      </button>
                                    )}
                                  </div>

                                  {isInboundFormOpen && (
                                    <div
                                      data-testid={`repair-inbound-form-${job.id}`}
                                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-200"
                                    >
                                      <select
                                        value={inboundCarrierVal}
                                        data-testid={`inbound-carrier-select-${job.id}`}
                                        onChange={(e) =>
                                          setInboundCarrierByJob((prev) => ({
                                            ...prev,
                                            [job.id]: e.target.value,
                                          }))
                                        }
                                        className="sm:col-span-4 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                                      >
                                        {INBOUND_CARRIER_OPTIONS.map((c) => (
                                          <option key={c} value={c}>
                                            {c}
                                          </option>
                                        ))}
                                      </select>
                                      <input
                                        type="text"
                                        data-testid={`inbound-tracking-input-${job.id}`}
                                        value={inboundTrackVal}
                                        onChange={(e) =>
                                          setInboundTrackingByJob((prev) => ({
                                            ...prev,
                                            [job.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="กรอกเลขพัสดุขาเข้า (เช่น TH0123456789)"
                                        className="sm:col-span-5 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                                      />
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        data-testid={`inbound-tracking-submit-btn-${job.id}`}
                                        onClick={() => void handleSubmitInboundTracking(job)}
                                        className="sm:col-span-3 px-3 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-60 whitespace-nowrap"
                                      >
                                        {isBusy ? 'กำลังบันทึก...' : 'บันทึกเลขพัสดุ'}
                                      </button>
                                    </div>
                                  )}

                                  {inboundErr && (
                                    <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                                      {inboundErr}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Show Inbound Tracking Reference for Later Stages */}
                          {isQuotedOrLater &&
                            job.status !== 'WAITING_PARCEL' &&
                            job.inboundTrackingNo && (
                              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                                <Truck className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                                <span>
                                  พัสดุขาเข้า ({job.inboundCarrierName || 'ขนส่งพัสดุ'}):{' '}
                                  <strong className="font-mono text-navy-900">
                                    {job.inboundTrackingNo}
                                  </strong>
                                </span>
                              </p>
                            )}

                          {/* Test Video / Photo Proof */}
                          {job.testMediaUrl && (
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                {isImageMedia && (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhotoUrl(job.testMediaUrl!)}
                                    className="shrink-0"
                                  >
                                    <img
                                      src={job.testMediaUrl}
                                      alt={`ผลทดสอบหลังซ่อม ${job.deviceName}`}
                                      className="w-16 h-12 object-cover rounded-lg border border-slate-200 hover:border-blue-600"
                                    />
                                  </button>
                                )}
                                <div className="text-xs">
                                  <p className="font-semibold text-navy-900">
                                    หลักฐานการทดสอบหลังซ่อมโดยช่าง
                                  </p>
                                  <p className="text-slate-500">
                                    ทดสอบจ่ายไฟและโหลดจริงผ่านเรียบร้อยแล้ว
                                  </p>
                                </div>
                              </div>
                              {job.testMediaUrl.startsWith('https://') && (
                                <a
                                  href={job.testMediaUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>เปิดดูคลิป/รูปทดสอบ</span>
                                </a>
                              )}
                            </div>
                          )}

                          {/* QR Payment CTA strictly when Repaired & Unpaid */}
                          {job.status === 'REPAIRED_UNPAID' && !job.isPaid && totalRepairDue > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              {job.paymentSubmittedAt ? (
                                <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                  ส่งสลิปโอนเงินแล้วเมื่อ {job.paymentSubmittedAt} · รอช่างตรวจสอบยอดและแพ็กส่งกลับ
                                </p>
                              ) : (
                                <button
                                  type="button"
                                  data-testid={`repair-pay-qr-btn-${job.id}`}
                                  onClick={() => {
                                    setPayingRepairJob(job);
                                    setRepairSlipDataUrl('');
                                    setRepairSlipFileName('');
                                    setRepairPayError(null);
                                  }}
                                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                                >
                                  <QrCode className="w-4 h-4" aria-hidden="true" />
                                  <span>
                                    สแกนจ่าย QR PromptPay ค่าซ่อม ({formatThb(totalRepairDue)})
                                  </span>
                                </button>
                              )}
                            </div>
                          )}

                          {/* Return Tracking Number */}
                          {job.trackingNo && (
                            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-xs">
                                <p className="text-emerald-800 font-semibold">
                                  เลขพัสดุส่งกลับ ({job.carrierName || 'ขนส่งพัสดุ'})
                                </p>
                                <p
                                  data-testid={`tracking-no-repair-${job.id}`}
                                  className="font-mono text-sm font-bold text-navy-900 mt-0.5"
                                >
                                  {job.trackingNo}
                                </p>
                              </div>
                              <button
                                type="button"
                                data-testid={`copy-tracking-repair-${job.id}`}
                                onClick={() => handleCopyTracking(job.id, job.trackingNo!)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-emerald-300 rounded-lg hover:bg-emerald-50"
                              >
                                {copiedId === job.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {copiedId === job.id ? 'คัดลอกเลขพัสดุแล้ว' : 'คัดลอกเลขพัสดุ'}
                                </span>
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Repair QR Payment Modal */}
      {payingRepairJob && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="repair-pay-qr-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPayingRepairJob(null);
          }}
          className="fixed inset-0 z-50 bg-[#09152B]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-blue-200">
                  ชำระค่าซ่อม · {payingRepairJob.jobNo}
                </p>
                <h3 className="font-display text-sm font-bold text-white">
                  {payingRepairJob.deviceName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPayingRepairJob(null)}
                aria-label="ปิดหน้าต่างชำระค่าซ่อม"
                className="p-2 text-blue-100 hover:text-white hover:bg-white/15 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleConfirmRepairSlip} className="p-5 space-y-4">
              <div className="flex flex-col items-center bg-slate-50 border border-slate-200 rounded-xl p-4">
                {(() => {
                  const qrValue = buildPromptPayPayload(
                    paymentProfile.promptPayId,
                    payingRepairJob.repairFeeThb + payingRepairJob.returnShippingFeeThb
                  );
                  return qrValue ? (
                    <QrCodeSvg
                      value={qrValue}
                      size={170}
                      label="QR PromptPay ชำระค่าซ่อม"
                    />
                  ) : (
                    <p className="text-xs text-slate-500 py-8">ไม่พบรหัสพร้อมเพย์</p>
                  );
                })()}
                <p className="font-mono text-lg font-bold text-navy-900 mt-2">
                  {formatThb(payingRepairJob.repairFeeThb + payingRepairJob.returnShippingFeeThb)}
                </p>
                <p className="text-[11px] text-slate-500">
                  พร้อมเพย์: {formatPromptPayDisplay(paymentProfile.promptPayId)} (
                  {paymentProfile.accountName || profile.fullName})
                </p>
              </div>

              <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs font-semibold text-navy-900">
                <Upload className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>
                  {repairSlipFileName
                    ? `แนบสลิปแล้ว: ${repairSlipFileName}`
                    : 'อัปโหลดรูปสลิปโอนค่าซ่อม'}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  data-testid="repair-slip-file-input"
                  onChange={handleRepairSlipFile}
                  className="hidden"
                />
              </label>

              {repairPayError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {repairPayError}
                </p>
              )}

              <button
                type="submit"
                disabled={submittingRepairSlip}
                data-testid="repair-slip-submit-btn"
                className="w-full h-11 text-xs font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm disabled:opacity-60 cursor-pointer"
              >
                {submittingRepairSlip ? 'กำลังส่งสลิป...' : 'ยืนยันส่งสลิปค่าซ่อม'}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Photo Preview Lightbox */}
      {previewPhotoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-3 max-w-2xl w-full space-y-2 shadow-2xl"
          >
            <div className="flex items-center justify-between text-xs font-bold text-navy-900 px-1">
              <span>ภาพขยาย</span>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                aria-label="ปิดภาพขยาย"
                className="p-1 text-slate-500 hover:text-navy-900 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewPhotoUrl}
              alt="ภาพขยายอาการเสียหรือผลทดสอบ"
              className="w-full max-h-[78vh] object-contain rounded-lg bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
