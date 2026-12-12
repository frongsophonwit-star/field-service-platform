import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bike,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  MessageSquare,
  Phone,
  ShieldCheck,
  Square,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  buildMotorcycleLineBookingMessage,
  calculateInstallmentPlan,
  INSTALLMENT_TERM_OPTIONS,
  InstallmentTermMonths,
  MotorcycleBookingDraft,
  MotorcycleBookingPaymentType,
  MotorcycleItem,
} from '../utils/motorcycleLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { isSafeImageDataUrl } from '../utils/portfolioLogic';
import { compressImageFile } from '../utils/imageCompressor';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { QrCodeSvg } from './QrCodeSvg';

interface MotorcycleDetailModalProps {
  bike: MotorcycleItem;
  profile: ProfileData;
  paymentProfile: PaymentProfile;
  lang: PortfolioLang;
  onSubmitBooking: (
    draft: MotorcycleBookingDraft
  ) => Promise<{ ok: boolean; bookingNo?: string; error?: string }>;
  onClose: () => void;
}

async function copyTextSafe(text: string): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  const el = document.createElement('textarea');
  el.value = text;
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  document.execCommand('copy');
  document.body.removeChild(el);
}

export function MotorcycleDetailModal({
  bike,
  profile,
  paymentProfile,
  lang,
  onSubmitBooking,
  onClose,
}: MotorcycleDetailModalProps) {
  const isEn = lang === 'en';
  const gallery =
    bike.galleryUrls && bike.galleryUrls.length > 0
      ? bike.galleryUrls
      : [bike.mainImageUrl];

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [imageError, setImageError] = useState(false);

  // Real-time Installment Calculator State
  const [downPayment, setDownPayment] = useState<number>(bike.minDownPaymentThb);
  const [termMonths, setTermMonths] = useState<InstallmentTermMonths>(24);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  // In-App Booking Flow State
  const [bookingStep, setBookingStep] = useState<'overview' | 'form' | 'confirmed'>('overview');
  const [paymentType, setPaymentType] = useState<MotorcycleBookingPaymentType>('INSTALLMENT');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [bookingNotes, setBookingNotes] = useState('');
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [slipCompressionInfo, setSlipCompressionInfo] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [confirmedBookingNo, setConfirmedBookingNo] = useState<string | null>(null);

  // Synthesized Engine Sound Player State (when custom audio URL is not provided)
  const [isPlayingEngine, setIsPlayingEngine] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stopTimerRef = useRef<number | null>(null);

  const stopEnginePreview = () => {
    if (stopTimerRef.current) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsPlayingEngine(false);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      stopEnginePreview();
    };
  }, [onClose]);

  const handlePlayEnginePreview = () => {
    if (isPlayingEngine) {
      stopEnginePreview();
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const osc = ctx.createOscillator();
      const subOsc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      const baseFreq = bike.engineCc >= 300 ? 48 : 66;
      const revFreq = bike.engineCc >= 300 ? 115 : 155;

      osc.type = 'sawtooth';
      subOsc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, ctx.currentTime);
      subOsc.frequency.setValueAtTime(baseFreq / 2, ctx.currentTime);

      osc.frequency.linearRampToValueAtTime(baseFreq, ctx.currentTime + 1.0);
      osc.frequency.exponentialRampToValueAtTime(revFreq, ctx.currentTime + 1.9);
      osc.frequency.exponentialRampToValueAtTime(baseFreq, ctx.currentTime + 2.8);
      osc.frequency.linearRampToValueAtTime(baseFreq, ctx.currentTime + 3.8);

      subOsc.frequency.linearRampToValueAtTime(baseFreq / 2, ctx.currentTime + 1.0);
      subOsc.frequency.exponentialRampToValueAtTime(revFreq / 2, ctx.currentTime + 1.9);
      subOsc.frequency.exponentialRampToValueAtTime(baseFreq / 2, ctx.currentTime + 2.8);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(240, ctx.currentTime);
      filter.frequency.linearRampToValueAtTime(620, ctx.currentTime + 1.9);
      filter.frequency.linearRampToValueAtTime(240, ctx.currentTime + 2.8);

      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.14, ctx.currentTime + 3.4);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 3.9);

      osc.connect(filter);
      subOsc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      subOsc.start();
      osc.stop(ctx.currentTime + 4.0);
      subOsc.stop(ctx.currentTime + 4.0);

      setIsPlayingEngine(true);
      stopTimerRef.current = window.setTimeout(() => {
        stopEnginePreview();
      }, 4050);
    } catch {
      setIsPlayingEngine(false);
    }
  };

  const maxDownPayment = Math.max(0, bike.cashPriceThb - 1000);
  const calc = calculateInstallmentPlan({
    cashPriceThb: bike.cashPriceThb,
    downPaymentThb: downPayment,
    termMonths,
    monthlyInterestRatePct: bike.monthlyInterestRatePct,
  });

  const depositAmountThb = Math.max(0, Math.round(paymentProfile.motoBookingDepositThb ?? 1000));
  const summaryText = buildMotorcycleLineBookingMessage(bike, calc);
  const lineInquiryHref = `https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`;
  const isAvailable = bike.status === 'AVAILABLE';

  const handleCopySummary = async () => {
    await copyTextSafe(summaryText);
    setCopiedSummary(true);
    setCopyNotice('คัดลอกสรุปยอดเรียบร้อยแล้ว');
    window.setTimeout(() => setCopiedSummary(false), 2500);
  };

  const handleSlipUpload = async (file: File | null) => {
    if (!file) return;
    setBookingError(null);
    setSlipCompressionInfo('กำลังบีบอัดรูปสลิปอัตโนมัติ...');
    const res = await compressImageFile(file);
    if (!res.ok || !res.dataUrl || !isSafeImageDataUrl(res.dataUrl)) {
      setSlipCompressionInfo(null);
      setBookingError(res.error || 'รองรับเฉพาะไฟล์รูปภาพ PNG / JPG / WebP เท่านั้น');
      return;
    }
    setSlipDataUrl(res.dataUrl);
    setSlipFileName(file.name);
    setSlipCompressionInfo(res.summaryText || 'บีบอัดรูปสลิปเรียบร้อยแล้ว');
    setBookingError(null);
  };

  const handleBookingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    if (!customerName.trim() || customerName.trim().length < 2) {
      setBookingError('กรุณากรอกชื่อ-นามสกุลผู้จอง');
      return;
    }
    if (customerPhone.replace(/[^\d]/g, '').length < 9) {
      setBookingError('กรุณากรอกเบอร์โทรศัพท์ 9–10 หลักให้ครบถ้วน');
      return;
    }
    if (!slipDataUrl) {
      setBookingError('กรุณาแนบรูปสลิปโอนเงินมัดจำจองก่อนกดยืนยัน');
      return;
    }

    setIsSubmittingBooking(true);
    try {
      const res = await onSubmitBooking({
        motorcycleId: bike.id,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        paymentType,
        downPaymentThb: paymentType === 'CASH' ? 0 : calc.downPaymentThb,
        termMonths: calc.termMonths,
        depositAmountThb,
        slipDataUrl,
        slipFileName: slipFileName || 'booking-deposit-slip.jpg',
        notes: bookingNotes.trim() || undefined,
      });
      if (!res.ok) {
        setBookingError(res.error || 'ไม่สามารถส่งคำขอจองรถได้ กรุณาลองใหม่');
        return;
      }
      setConfirmedBookingNo(res.bookingNo || 'BK-CONFIRMED');
      setBookingStep('confirmed');
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  const currentPhoto = gallery[activeImageIdx] || bike.mainImageUrl;

  const unavailableStatusLabel =
    bike.status === 'PENDING_BOOKING'
      ? 'รอตรวจสอบจอง (มีผู้ยื่นจองแล้ว)'
      : bike.status === 'RESERVED'
        ? 'รถคันนี้ติดจองแล้ว'
        : 'รถคันนี้จำหน่ายแล้ว';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="moto-detail-title"
      data-testid="moto-detail-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-start justify-center"
    >
      <div className="w-full max-w-5xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Clean Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              <span>{bike.category === 'AUTOMATIC' ? 'รถออโตเมติก' : 'รถคลาสสิก/เกียร์'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span className="font-mono">ปี {bike.year}</span>
              {bike.plateNumber && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>ทะเบียน {bike.plateNumber}</span>
                </>
              )}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span
                data-testid="moto-detail-status-label"
                className={
                  bike.status === 'AVAILABLE'
                    ? 'text-emerald-700 font-semibold'
                    : bike.status === 'PENDING_BOOKING'
                      ? 'text-blue-800 font-semibold'
                      : bike.status === 'RESERVED'
                        ? 'text-amber-700 font-semibold'
                        : 'text-slate-500 font-semibold'
                }
              >
                {bike.status === 'AVAILABLE'
                  ? 'พร้อมขาย'
                  : bike.status === 'PENDING_BOOKING'
                    ? 'รอตรวจสอบจอง'
                    : bike.status === 'RESERVED'
                      ? 'ติดจอง'
                      : 'ขายแล้ว'}
              </span>
            </p>
            <h2
              id="moto-detail-title"
              className="font-display text-lg sm:text-xl font-bold text-navy-900 truncate mt-0.5"
            >
              {bike.model}
            </h2>
          </div>

          <button
            type="button"
            data-testid="moto-detail-close-btn"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียดรถ"
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-slate-600 hover:text-navy-900 hover:bg-slate-50 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Two-Column Automotive Retail PDP Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* Left Column (7 cols): Multi-angle Gallery + Engine Sound + Inspection Checklist */}
          <div className="lg:col-span-7 p-6 space-y-6">
            {/* Gallery Viewer */}
            <div className="space-y-3">
              <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                {!imageError ? (
                  <img
                    src={currentPhoto}
                    alt={`${bike.model} มุมที่ ${activeImageIdx + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() => setImageError(true)}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-600">
                    <Bike className="w-10 h-10 text-navy-900 mb-2" aria-hidden="true" />
                    <p className="font-display font-semibold text-navy-900">{bike.model}</p>
                  </div>
                )}
              </div>

              {gallery.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {gallery.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveImageIdx(idx);
                        setImageError(false);
                      }}
                      className={`w-20 aspect-[4/3] rounded-lg overflow-hidden border-2 shrink-0 transition-colors ${
                        activeImageIdx === idx
                          ? 'border-navy-900'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <img
                        src={imgUrl}
                        alt={`ภาพมุมที่ ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Engine Sound Clip Section */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                  <p className="text-xs font-semibold text-navy-900">
                    {isEn ? 'Engine Sound Preview' : 'คลิปเสียงเครื่องยนต์ (เดินเบา & รอบเครื่อง)'}
                  </p>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {bike.engineCc} cc
                </span>
              </div>

              {bike.engineSoundUrl ? (
                <audio
                  controls
                  src={bike.engineSoundUrl}
                  className="w-full h-9"
                  aria-label={`เสียงเครื่องยนต์ ${bike.model}`}
                />
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-600">
                    ทดสอบฟังโทนเสียงเครื่องยนต์ {bike.engineCc} cc (หรืออัปโหลดคลิปเสียงจริงเพิ่มได้ในโหมดเจ้าของระบบ)
                  </p>
                  <button
                    type="button"
                    data-testid="moto-engine-sound-btn"
                    onClick={handlePlayEnginePreview}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      isPlayingEngine
                        ? 'bg-red-700 text-white hover:bg-red-800'
                        : 'bg-navy-900 text-white hover:bg-navy-800'
                    }`}
                  >
                    {isPlayingEngine ? (
                      <>
                        <Square className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>หยุดเสียง</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ฟังเสียงเครื่องยนต์</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Technician Inspection Checklist */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-navy-900">
                  รายการตรวจเช็กสภาพก่อนส่งมอบ ({bike.inspectionChecklist.length} รายการ)
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {bike.inspectionChecklist.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 bg-white text-xs"
                  >
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-navy-900">{item.label}</p>
                      {item.note && (
                        <p className="text-slate-500 mt-0.5 leading-relaxed">{item.note}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {bike.notes && (
                <p className="text-xs text-slate-600 leading-relaxed pt-1">
                  <strong className="text-navy-900">หมายเหตุช่าง:</strong> {bike.notes}
                </p>
              )}
            </div>
          </div>

          {/* Right Column (5 cols): Calculator OR In-App Booking Form OR Confirmed State */}
          <div className="lg:col-span-5 p-6 bg-slate-50/70 flex flex-col justify-between gap-6">
            {bookingStep === 'overview' && (
              <>
                <div className="space-y-5">
                  {/* Cash Price Header */}
                  <div className="pb-4 border-b border-slate-200 flex items-baseline justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-500">ราคาเงินสด</p>
                      <p
                        data-testid="moto-detail-cash-price"
                        className="font-mono text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums mt-0.5"
                      >
                        ฿{(Number(bike.cashPriceThb) || 0).toLocaleString('th-TH')}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-600 font-mono tabular-nums">
                      <p>ไมล์ {(Number(bike.mileageKm) || 0).toLocaleString('th-TH')} กม.</p>
                      <p className="mt-0.5">สี{bike.color}</p>
                    </div>
                  </div>

                  {/* Real-Time Installment Calculator */}
                  <div className="space-y-4">
                    <div>
                      <h3 className="font-display text-sm font-bold text-navy-900">
                        เครื่องคำนวณค่างวดแบบเรียลไทม์
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        ปรับเงินดาวน์และจำนวนงวดเพื่อดูยอดผ่อนต่อเดือนทันที (ดอกเบี้ย {bike.monthlyInterestRatePct}%/เดือน)
                      </p>
                    </div>

                    {/* Down Payment Input + Slider */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <label
                          htmlFor="moto-calc-down"
                          className="font-semibold text-slate-700"
                        >
                          เงินดาวน์ (บาท)
                        </label>
                        <input
                          id="moto-calc-down"
                          data-testid="moto-calc-down-input"
                          type="number"
                          min={0}
                          max={maxDownPayment}
                          step={500}
                          value={downPayment}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDownPayment(
                              Number.isFinite(val)
                                ? Math.min(maxDownPayment, Math.max(0, val))
                                : 0
                            );
                          }}
                          className="w-32 px-2.5 py-1.5 text-right font-mono text-sm font-bold text-navy-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700 tabular-nums"
                        />
                      </div>

                      <input
                        type="range"
                        aria-label="ปรับยอดเงินดาวน์"
                        data-testid="moto-calc-down-slider"
                        min={0}
                        max={maxDownPayment}
                        step={500}
                        value={downPayment}
                        onChange={(e) => setDownPayment(Number(e.target.value))}
                        className="w-full accent-navy-900 cursor-pointer"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { label: 'ดาวน์เริ่มต้น', amount: bike.minDownPaymentThb },
                          {
                            label: 'ดาวน์ 20%',
                            amount: Math.round((bike.cashPriceThb * 0.2) / 500) * 500,
                          },
                          {
                            label: 'ดาวน์ 30%',
                            amount: Math.round((bike.cashPriceThb * 0.3) / 500) * 500,
                          },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              setDownPayment(Math.min(maxDownPayment, preset.amount))
                            }
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:border-navy-900 hover:text-navy-900 transition-colors"
                          >
                            {preset.label} (฿{(Number(preset.amount) || 0).toLocaleString('th-TH')})
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Term Selector (6, 12, 18, 24, 36 months) */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-slate-700">
                        จำนวนงวดผ่อนชำระ (เดือน)
                      </p>
                      <div
                        role="group"
                        aria-label="เลือกจำนวนงวด"
                        className="grid grid-cols-5 gap-1.5"
                      >
                        {INSTALLMENT_TERM_OPTIONS.map((term) => {
                          const active = termMonths === term;
                          return (
                            <button
                              key={term}
                              type="button"
                              data-testid={`moto-term-btn-${term}`}
                              aria-pressed={active}
                              onClick={() => setTermMonths(term)}
                              className={`py-2 text-xs font-mono font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-navy-900 text-white border-navy-900'
                                  : 'bg-white text-slate-700 border-slate-300 hover:border-navy-900'
                              }`}
                            >
                              {term} งวด
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Calculated Output Card */}
                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-slate-100">
                        <span className="text-xs font-semibold text-slate-600">
                          ค่างวดประมาณ / เดือน
                        </span>
                        <span
                          data-testid="moto-calc-monthly-output"
                          className="font-mono text-2xl font-bold text-blue-800 tabular-nums"
                        >
                          ฿{(Number(calc.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs text-slate-600">
                        <div className="flex justify-between gap-2">
                          <span>ยอดจัดไฟแนนซ์</span>
                          <span className="font-mono font-semibold text-navy-900 tabular-nums">
                            ฿{(Number(calc.financedAmountThb) || 0).toLocaleString('th-TH')}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>ระยะเวลาผ่อน</span>
                          <span className="font-mono font-semibold text-navy-900 tabular-nums">
                            {calc.termMonths} เดือน (ดอกเบี้ย {calc.monthlyInterestRatePct}%/ด.)
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>ยอดรวมตลอดสัญญา (รวมดาวน์)</span>
                          <span className="font-mono font-semibold text-navy-900 tabular-nums">
                            ฿{(Number(calc.totalOverallPayableThb) || 0).toLocaleString('th-TH')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Primary In-App Booking CTA + Secondary General Inquiry Actions */}
                <div className="space-y-2.5 pt-4 border-t border-slate-200">
                  {isAvailable ? (
                    <button
                      type="button"
                      data-testid="moto-open-booking-btn"
                      onClick={() => {
                        setBookingError(null);
                        setBookingStep('form');
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                    >
                      <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                      <span>จองรถคันนี้ / ยื่นคำขอซื้อ (สด-ผ่อน)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled
                      data-testid="moto-unavailable-btn"
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-slate-500 bg-slate-200 rounded-lg cursor-not-allowed"
                    >
                      <span>{unavailableStatusLabel}</span>
                    </button>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      data-testid="moto-copy-summary-btn"
                      onClick={handleCopySummary}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      {copiedSummary ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span>คัดลอกแล้ว</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>คัดลอกสรุปยอด</span>
                        </>
                      )}
                    </button>

                    <a
                      href={lineInquiryHref}
                      target="_blank"
                      rel="noreferrer"
                      data-testid="moto-inquiry-line-btn"
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2.5 text-xs font-semibold text-emerald-800 bg-white border border-slate-300 rounded-lg hover:bg-emerald-50 transition-colors whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ทัก LINE</span>
                    </a>

                    <a
                      href={profile.phoneHref}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>โทรสอบถาม</span>
                    </a>
                  </div>

                  {copyNotice && (
                    <p role="status" className="text-xs font-medium text-emerald-700 text-center">
                      {copyNotice}
                    </p>
                  )}
                </div>
              </>
            )}

            {bookingStep === 'form' && (
              <form
                onSubmit={handleBookingSubmit}
                data-testid="moto-booking-form"
                className="space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="font-display text-sm font-bold text-navy-900">
                      ฟอร์มจองรถ / ยื่นคำขอซื้อในระบบ
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      บันทึกคำขอและล็อกสถานะรถทันทีเมื่อแนบสลิปมัดจำ
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBookingStep('overview')}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-navy-900"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>กลับคำนวณ</span>
                  </button>
                </div>

                {/* Prefilled Vehicle & Plan Summary */}
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">รุ่นรถ</span>
                    <span className="font-semibold text-navy-900 text-right">
                      {bike.model} (ปี {bike.year})
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">ราคาเงินสด</span>
                    <span className="font-mono font-bold text-navy-900 tabular-nums">
                      ฿{(Number(bike.cashPriceThb) || 0).toLocaleString('th-TH')}
                    </span>
                  </div>
                  {paymentType === 'INSTALLMENT' && (
                    <div className="flex justify-between gap-2 pt-1 border-t border-slate-100">
                      <span className="text-slate-500">แผนผ่อนที่เลือก</span>
                      <span className="font-mono font-semibold text-blue-800 text-right tabular-nums">
                        ดาวน์ ฿{(Number(calc.downPaymentThb) || 0).toLocaleString('th-TH')} · {calc.termMonths} งวด (฿
                        {(Number(calc.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}/ด.)
                      </span>
                    </div>
                  )}
                </div>

                {/* Payment Mode: Cash vs Installment */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">รูปแบบการซื้อที่ต้องการ *</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="moto-booking-type-cash"
                      onClick={() => setPaymentType('CASH')}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        paymentType === 'CASH'
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-navy-900'
                      }`}
                    >
                      ซื้อเงินสด
                    </button>
                    <button
                      type="button"
                      data-testid="moto-booking-type-installment"
                      onClick={() => setPaymentType('INSTALLMENT')}
                      className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                        paymentType === 'INSTALLMENT'
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:border-navy-900'
                      }`}
                    >
                      ซื้อเงินผ่อน
                    </button>
                  </div>
                </div>

                {/* Customer Name & Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="moto-bk-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      ชื่อ-นามสกุล *
                    </label>
                    <input
                      id="moto-bk-name"
                      data-testid="moto-booking-name"
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="เช่น คุณสมชาย ใจดี"
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="moto-bk-phone"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      เบอร์โทรศัพท์ *
                    </label>
                    <input
                      id="moto-bk-phone"
                      data-testid="moto-booking-phone"
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08x-xxx-xxxx"
                      className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="moto-bk-notes"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    หมายเหตุ / วันเวลาที่สะดวกนัดดูรถ (ไม่บังคับ)
                  </label>
                  <input
                    id="moto-bk-notes"
                    type="text"
                    value={bookingNotes}
                    onChange={(e) => setBookingNotes(e.target.value)}
                    placeholder="เช่น สะดวกดูรถวันเสาร์ช่วงบ่าย"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                {/* PromptPay QR Code for Configurable Booking Deposit */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-navy-900">
                      โอนมัดจำจองผ่าน PromptPay QR
                    </p>
                    <span
                      data-testid="moto-booking-deposit-amount"
                      className="font-mono text-sm font-bold text-blue-800 tabular-nums"
                    >
                      ฿{(Number(depositAmountThb) || 0).toLocaleString('th-TH')}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <div className="shrink-0 bg-white border border-slate-200 p-2 rounded-lg">
                      {buildPromptPayPayload(paymentProfile.promptPayId, depositAmountThb) ? (
                        <QrCodeSvg
                          value={
                            buildPromptPayPayload(paymentProfile.promptPayId, depositAmountThb) || ''
                          }
                          size={128}
                          label={`PromptPay QR มัดจำจอง ${depositAmountThb} บาท`}
                        />
                      ) : (
                        <div className="w-[128px] h-[128px] flex items-center justify-center text-[11px] text-slate-400 text-center">
                          รอตั้งค่าพร้อมเพย์
                        </div>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-600 space-y-1 text-center sm:text-left">
                      <p className="font-semibold text-navy-900">
                        ชื่อบัญชี: {paymentProfile.accountName}
                      </p>
                      <p className="font-mono text-slate-700">
                        พร้อมเพย์: {formatPromptPayDisplay(paymentProfile.promptPayId)}
                      </p>
                      <p>{paymentProfile.bankDetails}</p>
                      <p className="text-slate-500">
                        เงินมัดจำจะถูกหักเป็นส่วนหนึ่งของยอดเงินสด/เงินดาวน์ในวันรับรถ
                      </p>
                    </div>
                  </div>
                </div>

                {/* Deposit Slip Upload */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="moto-bk-slip"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    แนบรูปสลิปโอนเงินมัดจำจอง *
                  </label>
                  <div className="flex items-center gap-3">
                    <label
                      htmlFor="moto-bk-slip"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{slipDataUrl ? 'เปลี่ยนรูปสลิป' : 'เลือกไฟล์สลิปโอนเงิน'}</span>
                    </label>
                    <input
                      id="moto-bk-slip"
                      data-testid="moto-booking-slip-input"
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSlipUpload(e.target.files?.[0] || null)}
                      className="sr-only"
                    />
                    {slipFileName && (
                      <span className="text-[11px] text-emerald-700 font-medium truncate">
                        {slipFileName}
                      </span>
                    )}
                  </div>
                  {slipCompressionInfo && (
                    <p className="text-[11px] text-emerald-700 font-medium mt-1">
                      {slipCompressionInfo}
                    </p>
                  )}
                  {slipDataUrl && (
                    <img
                      src={slipDataUrl}
                      alt="ตัวอย่างสลิปมัดจำจองรถ"
                      data-testid="moto-booking-slip-preview"
                      className="mt-2 w-24 h-28 object-cover rounded-lg border border-slate-200"
                    />
                  )}
                </div>

                {bookingError && (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {bookingError}
                  </p>
                )}

                <button
                  type="submit"
                  data-testid="moto-booking-submit-btn"
                  disabled={isSubmittingBooking}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmittingBooking
                      ? 'กำลังบันทึกคำขอจองรถ...'
                      : 'ยืนยันการจอง & ส่งสลิปมัดจำ'}
                  </span>
                </button>
              </form>
            )}

            {bookingStep === 'confirmed' && (
              <div
                data-testid="moto-booking-confirmed"
                className="space-y-5 my-auto"
              >
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-800">
                    <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <h3 className="font-display text-base font-bold">
                      ส่งคำขอจองรถเรียบร้อยแล้ว!
                    </h3>
                  </div>
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    ระบบบันทึกรหัสการจอง{' '}
                    <span className="font-mono font-bold">{confirmedBookingNo}</span>{' '}
                    และเปลี่ยนสถานะรถ <strong>{bike.model}</strong> เป็น{' '}
                    <strong>&quot;รอตรวจสอบจอง&quot;</strong> ให้คุณทันที
                    เจ้าหน้าที่จะตรวจสอบสลิปมัดจำและติดต่อกลับทางเบอร์{' '}
                    <span className="font-mono font-semibold">{customerPhone}</span> ครับ
                  </p>
                  <div className="pt-2 border-t border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <p>
                      รูปแบบ:{' '}
                      <strong>
                        {paymentType === 'CASH'
                          ? `ซื้อเงินสด (฿${(Number(bike.cashPriceThb) || 0).toLocaleString('th-TH')})`
                          : `ซื้อเงินผ่อน (ดาวน์ ฿${(Number(calc.downPaymentThb) || 0).toLocaleString('th-TH')} · ${calc.termMonths} งวด · ฿${(Number(calc.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}/ด.)`}
                      </strong>
                    </p>
                    <p>
                      ยอดมัดจำที่แจ้งโอน:{' '}
                      <strong className="font-mono">
                        ฿{(Number(depositAmountThb) || 0).toLocaleString('th-TH')}
                      </strong>
                    </p>
                  </div>
                </div>

                {/* Secondary Actions After Booking Confirmation */}
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="moto-confirmed-copy-btn"
                    onClick={handleCopySummary}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>คัดลอกสรุปยอดแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>คัดลอกสรุปยอด</span>
                      </>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={lineInquiryHref}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-emerald-800 bg-white border border-slate-300 rounded-lg hover:bg-emerald-50 transition-colors whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ทัก LINE สอบถาม</span>
                    </a>
                    <a
                      href={profile.phoneHref}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>โทรสอบถาม</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                  >
                    ปิดหน้าต่างและกลับสู่โชว์รูม
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
