import { ChangeEvent, FormEvent, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  SearchCheck,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { emitAppToast } from '../contexts/ToastContext';
import {
  compressImageFileToDataUrl,
  CustomerRepairRequestDraft,
  MAX_REPAIR_FAULT_PHOTOS,
  MIN_REPAIR_FAULT_PHOTOS,
  normalizePhoneDigitsHub,
  RepairJob,
} from '../utils/commerceHubLogic';

interface MailInRepairModalProps {
  lang: PortfolioLang;
  repairShopAddress: string;
  initialDeviceName?: string;
  initialFaultDescription?: string;
  onClose: () => void;
  onSubmitRepairRequest: (
    draft: CustomerRepairRequestDraft
  ) => Promise<{ ok: boolean; createdJob?: RepairJob; error?: string }>;
  onOpenCustomerTracking: (phone?: string) => void;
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

export function MailInRepairModal({
  lang,
  repairShopAddress,
  initialDeviceName = '',
  initialFaultDescription = '',
  onClose,
  onSubmitRepairRequest,
  onOpenCustomerTracking,
}: MailInRepairModalProps) {
  const isEn = lang === 'en';
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deviceName, setDeviceName] = useState(initialDeviceName);
  const [faultDescription, setFaultDescription] = useState(initialFaultDescription);
  const [faultPhotos, setFaultPhotos] = useState<string[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdJob, setCreatedJob] = useState<RepairJob | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);

  const remainingSlots = Math.max(0, MAX_REPAIR_FAULT_PHOTOS - faultPhotos.length);

  const handlePhotoFilesChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    if (remainingSlots <= 0) {
      setPhotoNote(
        isEn
          ? `Maximum ${MAX_REPAIR_FAULT_PHOTOS} photos reached.`
          : `แนบรูปภาพครบสูงสุด ${MAX_REPAIR_FAULT_PHOTOS} รูปแล้ว`
      );
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    const wasClamped = fileList.length > remainingSlots;
    setCompressing(true);
    setErrorMsg(null);
    setPhotoNote(null);

    const added: string[] = [];
    let firstErr: string | null = null;

    try {
      for (const file of toProcess) {
        const res = await compressImageFileToDataUrl(file, 960, 0.72);
        if (res.ok && res.dataUrl) {
          added.push(res.dataUrl);
        } else if (!firstErr && res.error) {
          firstErr = res.error;
        }
      }
    } finally {
      setCompressing(false);
    }

    if (added.length > 0) {
      setFaultPhotos((prev) => [...prev, ...added].slice(0, MAX_REPAIR_FAULT_PHOTOS));
      emitAppToast(`แนบรูปอาการเสีย ${added.length} รูปเรียบร้อยแล้ว`, 'success');
    }

    if (firstErr) {
      setErrorMsg(firstErr);
      emitAppToast(firstErr, 'error');
    } else if (wasClamped) {
      const clampMsg = isEn
        ? `Added ${added.length} photos (limit ${MAX_REPAIR_FAULT_PHOTOS} photos total).`
        : `เพิ่มรูปได้อีก ${added.length} รูป (จำกัดสูงสุดรวม ${MAX_REPAIR_FAULT_PHOTOS} รูป)`;
      setPhotoNote(clampMsg);
      emitAppToast(clampMsg, 'info');
    }
  };

  const handleRemovePhoto = (index: number) => {
    setFaultPhotos((prev) => prev.filter((_, i) => i !== index));
    setPhotoNote(null);
  };

  const handleSetCoverPhoto = (index: number) => {
    if (index <= 0 || index >= faultPhotos.length) return;
    setFaultPhotos((prev) => {
      const target = prev[index];
      return [target, ...prev.filter((_, i) => i !== index)];
    });
    emitAppToast('ตั้งเป็นรูปปกหลักเรียบร้อยแล้ว', 'success');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);

    if (customerName.trim().length < 2) {
      const msg = isEn ? 'Please enter your full name.' : 'กรุณาระบุชื่อ-นามสกุล';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (normalizePhoneDigitsHub(customerPhone).length < 9) {
      const msg = isEn
        ? 'Please enter a valid 9–10 digit phone number for tracking.'
        : 'กรุณาระบุเบอร์โทรศัพท์ 9–10 หลัก เพื่อใช้เช็กสถานะงานซ่อม';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (deviceName.trim().length < 2) {
      const msg = isEn
        ? 'Please enter the appliance model or PCB board type.'
        : 'กรุณาระบุรุ่นเครื่องใช้ไฟฟ้าหรือชนิดบอร์ดอิเล็กทรอนิกส์';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (faultDescription.trim().length < 4) {
      const msg = isEn ? 'Please describe the fault symptom.' : 'กรุณาอธิบายรายละเอียดอาการเสีย';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (faultPhotos.length < MIN_REPAIR_FAULT_PHOTOS) {
      const msg = isEn
        ? `Please attach at least ${MIN_REPAIR_FAULT_PHOTOS} photo (up to ${MAX_REPAIR_FAULT_PHOTOS} photos).`
        : `กรุณาแนบรูปภาพจุดเสียหรือบอร์ดอย่างน้อย ${MIN_REPAIR_FAULT_PHOTOS} รูป (สูงสุด ${MAX_REPAIR_FAULT_PHOTOS} รูป)`;
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmitRepairRequest({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deviceName: deviceName.trim(),
        faultDescription: faultDescription.trim(),
        faultPhotos,
      });
      if (!res.ok || !res.createdJob) {
        const err = res.error || 'ไม่สามารถส่งใบแจ้งซ่อมได้ กรุณาลองใหม่อีกครั้ง';
        setErrorMsg(err);
        emitAppToast(err, 'error');
        return;
      }
      setCreatedJob(res.createdJob);
      emitAppToast(
        typeof navigator !== 'undefined' && !navigator.onLine
          ? `บันทึกใบแจ้งซ่อม ${res.createdJob.jobNo} ในเครื่องแล้ว (ออฟไลน์)`
          : `ส่งใบแจ้งซ่อม ${res.createdJob.jobNo} เรียบร้อยแล้ว`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างส่งใบแจ้งซ่อม';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyJobNo = async () => {
    if (!createdJob) return;
    await copyTextSafe(createdJob.jobNo);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyAddressAndCode = async () => {
    if (!createdJob) return;
    await copyTextSafe(
      `${createdJob.jobNo}\nที่อยู่จัดส่งพัสดุ:\n${repairShopAddress}`
    );
    setCopiedAddress(true);
    window.setTimeout(() => setCopiedAddress(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mail-in-repair-modal-title"
      data-testid="mail-in-repair-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#09152B]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-xl sm:my-auto overflow-hidden max-h-[92vh] flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 ring-1 ring-white/20">
              <Wrench className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-blue-200 uppercase tracking-wide">
                {isEn ? 'Mail-in Repair Request' : 'แจ้งซ่อมพัสดุ & ประเมินราคาฟรี'}
              </p>
              <h3
                id="mail-in-repair-modal-title"
                className="font-display text-sm sm:text-base font-bold text-white truncate"
              >
                {createdJob
                  ? isEn
                    ? 'Repair Request Submitted'
                    : 'รับข้อมูลแจ้งซ่อมเรียบร้อยแล้ว'
                  : isEn
                    ? 'Submit Fault Symptoms & Board Photos'
                    : 'ส่งอาการเสีย & รูปบอร์ดประเมินราคา'}
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close modal' : 'ปิดหน้าต่าง'}
            className="p-2 text-blue-100 hover:text-white hover:bg-white/15 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto scrollbar-thin p-5 flex-1">
          {createdJob ? (
            <div data-testid="repair-request-success" className="space-y-5 py-2">
              <div className="flex flex-col items-center text-center space-y-2.5">
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                </div>
                <h4 className="font-display text-lg font-bold text-navy-900">
                  {isEn ? 'Your repair ticket has been created' : 'สร้างใบแจ้งซ่อมเข้าระบบเรียบร้อยแล้ว'}
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md leading-relaxed">
                  {isEn
                    ? 'The technician will inspect your photos and update the estimated cost together with the shipping address directly in the Customer Tracking Portal.'
                    : 'ช่างเจ้าของจะลงมือตรวจเช็กอาการเสียเองและแจ้งราคาประเมิน พร้อมแสดงที่อยู่สำหรับส่งพัสดุให้อัตโนมัติในหน้าเช็กสถานะงานซ่อม'}
                </p>
              </div>

              {/* Ticket Reference Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      {isEn ? 'Repair Ticket Number' : 'รหัสใบแจ้งซ่อม'}
                    </p>
                    <p
                      data-testid="repair-created-job-no"
                      className="font-mono text-xl font-bold text-blue-800 tabular-nums"
                    >
                      {createdJob.jobNo}
                    </p>
                  </div>

                  <div
                    data-testid="repair-success-shop-address"
                    className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-navy-900">
                      ที่อยู่จัดส่งพัสดุของร้าน · แนบรหัสใบซ่อมไว้ในกล่อง
                    </p>
                    <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {repairShopAddress}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopyAddressAndCode}
                      className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900"
                    >
                      {copiedAddress ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedAddress
                          ? 'คัดลอกที่อยู่ + รหัสแล้ว'
                          : 'คัดลอกที่อยู่จัดส่ง + รหัสใบซ่อม'}
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyJobNo}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                  >
                    {copiedCode ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedCode ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}</span>
                  </button>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <dt className="text-slate-500">อุปกรณ์ / บอร์ด</dt>
                    <dd className="font-semibold text-navy-900 mt-0.5">{createdJob.deviceName}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">เบอร์โทรติดตามสถานะ</dt>
                    <dd className="font-mono font-semibold text-navy-900 tabular-nums mt-0.5">
                      {createdJob.customerPhone}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">จำนวนรูปที่แนบ</dt>
                    <dd className="font-mono font-semibold text-navy-900 tabular-nums mt-0.5">
                      {(createdJob.faultPhotos || []).length} รูป
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">สถานะปัจจุบัน</dt>
                    <dd className="font-semibold text-amber-800 mt-0.5">รอประเมินราคา</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  data-testid="repair-go-tracking-now-btn"
                  onClick={() => {
                    const targetPhone = createdJob.customerPhone;
                    onClose();
                    onOpenCustomerTracking(targetPhone);
                  }}
                  className="flex-1 h-11 inline-flex items-center justify-center gap-2 px-4 text-sm font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm transition-colors cursor-pointer"
                >
                  <SearchCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isEn ? 'Go to Repair Status Portal' : 'ไปหน้าเช็กสถานะงานซ่อมทันที'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-4 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  {isEn ? 'Close' : 'ปิดหน้าต่าง'}
                </button>
              </div>
            </div>
          ) : (
            <form
              data-testid="mail-in-repair-form"
              onSubmit={handleSubmit}
              className="space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {isEn ? 'Full Name *' : 'ชื่อ-นามสกุล *'}
                  </label>
                  <input
                    type="text"
                    required
                    data-testid="repair-req-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={isEn ? 'Your full name' : 'เช่น คุณสมชาย ใจดี'}
                    className="w-full h-11 px-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {isEn ? 'Phone Number (for tracking) *' : 'เบอร์โทรศัพท์ (ใช้เช็กสถานะ) *'}
                  </label>
                  <input
                    type="tel"
                    required
                    data-testid="repair-req-phone"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="08x-xxx-xxxx"
                    className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {isEn
                    ? 'Appliance Model / Electronic Board Type *'
                    : 'รุ่นเครื่องใช้ไฟฟ้า / ชนิดบอร์ดอิเล็กทรอนิกส์ *'}
                </label>
                <input
                  type="text"
                  required
                  data-testid="repair-req-device"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder={
                    isEn
                      ? 'e.g. Daikin Inverter Outdoor PCB 12,000 BTU'
                      : 'เช่น บอร์ดคอยล์ร้อนแอร์ Daikin Inverter 12,000 BTU หรือ บอร์ดเครื่องซักผ้า LG'
                  }
                  className="w-full h-11 px-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {isEn ? 'Fault Description *' : 'รายละเอียดอาการเสีย *'}
                </label>
                <textarea
                  rows={3}
                  required
                  data-testid="repair-req-fault"
                  value={faultDescription}
                  onChange={(e) => setFaultDescription(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Describe symptoms, error codes, blown fuse, burnt smell, etc.'
                      : 'ระบุอาการเสีย โค้ด Error ไฟไม่เข้า ไฟกระพริบ จิ้งจกเข้า หรือจุดที่เคยซ่อมมาก่อน'
                  }
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 resize-y"
                />
              </div>

              {/* Multi-Photo Upload Section (1–7 photos, recommend 5–7) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                    <span>
                      {isEn
                        ? `Fault / PCB Photos (1–${MAX_REPAIR_FAULT_PHOTOS} photos) *`
                        : `รูปภาพจุดเสีย / บอร์ดอิเล็กทรอนิกส์ (สูงสุด ${MAX_REPAIR_FAULT_PHOTOS} รูป) *`}
                    </span>
                  </label>
                  <span
                    data-testid="repair-req-photo-count"
                    className={`font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded border ${
                      faultPhotos.length >= 5
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : faultPhotos.length >= MIN_REPAIR_FAULT_PHOTOS
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {faultPhotos.length} / {MAX_REPAIR_FAULT_PHOTOS} รูป
                  </span>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  {isEn
                    ? `Attach up to ${MAX_REPAIR_FAULT_PHOTOS} clear angles (front PCB, back solder side, burnt area, nameplate sticker). Images are auto-compressed.`
                    : `แนบได้สูงสุด ${MAX_REPAIR_FAULT_PHOTOS} มุม (ด้านหน้าบอร์ด, ด้านหลังลายวงจร, จุดไหม้/ซีบวม, ป้ายรุ่นเครื่อง) ระบบจะบีบอัดรูปให้อัตโนมัติ`}
                </p>

                {remainingSlots > 0 && (
                  <label className="flex flex-col sm:flex-row items-center justify-center gap-2 px-4 py-3.5 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer transition-colors text-xs font-semibold text-navy-900">
                    <ImagePlus className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                    <span>
                      {compressing
                        ? isEn
                          ? 'Compressing photos...'
                          : 'กำลังบีบอัดและเตรียมรูปภาพ...'
                        : isEn
                          ? `Select Photos (up to ${remainingSlots} more)`
                          : `เลือกรูปภาพอาการเสีย (เลือกได้หลายรูปพร้อมกัน · เพิ่มได้อีก ${remainingSlots} รูป)`}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      disabled={compressing}
                      data-testid="repair-req-photo-input"
                      onChange={handlePhotoFilesChange}
                      className="hidden"
                    />
                  </label>
                )}

                {photoNote && (
                  <p className="text-[11px] font-medium text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3 py-1.5">
                    {photoNote}
                  </p>
                )}

                {faultPhotos.length > 0 && (
                  <div
                    data-testid="repair-req-photo-grid"
                    className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1"
                  >
                    {faultPhotos.map((src, idx) => (
                      <div
                        key={`fault-photo-${idx}`}
                        className={`relative group aspect-square rounded-lg overflow-hidden border bg-slate-100 ${
                          idx === 0
                            ? 'border-amber-500 ring-2 ring-amber-200'
                            : 'border-slate-200'
                        }`}
                      >
                        <img
                          src={src}
                          alt={`รูปอาการเสียที่ ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        {idx === 0 ? (
                          <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold bg-amber-500 text-slate-950 rounded">
                            <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                            ปก
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetCoverPhoto(idx)}
                            className="absolute inset-x-1 bottom-1 py-0.5 px-1 text-[10px] font-semibold bg-slate-900/80 hover:bg-amber-500 hover:text-slate-950 text-white rounded transition-colors cursor-pointer truncate"
                          >
                            ตั้งเป็นรูปปก
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          aria-label={`ลบรูปที่ ${idx + 1}`}
                          data-testid={`repair-req-remove-photo-${idx}`}
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/80 text-white hover:bg-red-600 inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  data-testid="repair-req-error"
                  className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                >
                  {errorMsg}
                </p>
              )}

              <div className="pt-3 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-11 px-4 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'ยกเลิก'}
                </button>
                <button
                  type="submit"
                  disabled={submitting || compressing}
                  data-testid="repair-req-submit-btn"
                  className="h-11 inline-flex items-center justify-center gap-2 px-5 text-xs sm:text-sm font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Wrench className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {submitting
                      ? isEn
                        ? 'Submitting...'
                        : 'กำลังบันทึกใบแจ้งซ่อม...'
                      : isEn
                        ? 'Submit Repair Request (Free Estimate)'
                        : 'ส่งข้อมูลแจ้งซ่อมเพื่อประเมินราคาฟรี'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
