import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  PackageSearch,
  QrCode,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { compressImageFileToDataUrl } from '../utils/commerceHubLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import {
  BILLING_CYCLE_LABELS,
  CodeRentalProduct,
  CodeSubscriptionDraft,
  CodeSubscriptionItem,
  computeYearlySavings,
  parseSubscriptionUpgradeIntent,
  SubscriptionBillingCycle,
  SUBSCRIPTION_ADDON_CATALOG,
  SUBSCRIPTION_PLAN_CATALOG,
} from '../utils/subscriptionLogic';
import {
  SubscriptionAddOnId,
  SubscriptionPaymentMethod,
} from '../types/commerceHub';
import { QrCodeSvg } from './QrCodeSvg';

interface CodeRentalSectionProps {
  lang: PortfolioLang;
  paymentProfile: PaymentProfile;
  onSubmitSubscription: (
    draft: CodeSubscriptionDraft
  ) => Promise<{ ok: boolean; error?: string; created?: CodeSubscriptionItem }>;
  onOpenCustomerTracking?: (prefillPhone?: string) => void;
}

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

const SUBSCRIPTION_PRODUCTS: CodeRentalProduct[] = SUBSCRIPTION_PLAN_CATALOG.map(
  (plan) => ({
    id: `subscription-${plan.id}`,
    planId: plan.id,
    name: plan.name,
    shortName: plan.shortName,
    category: plan.category,
    tagline: plan.tagline,
    monthlyPriceThb: plan.monthly.priceThb,
    yearlyPriceThb: plan.yearly.priceThb,
    features: plan.features,
    badge: plan.badge,
    quota: plan.monthly.quota,
  })
);

export function CodeRentalSection({
  lang,
  paymentProfile,
  onSubmitSubscription,
  onOpenCustomerTracking,
}: CodeRentalSectionProps) {
  const isEn = lang === 'en';
  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>('YEARLY');
  const [selectedProduct, setSelectedProduct] = useState<CodeRentalProduct | null>(null);
  const [modalCycle, setModalCycle] = useState<SubscriptionBillingCycle>('YEARLY');

  // Checkout modal fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerOrgOrDomain, setCustomerOrgOrDomain] = useState('');
  const [note, setNote] = useState('');
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [tenantId, setTenantId] = useState('');
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<SubscriptionAddOnId[]>([]);
  const [paymentMethod, setPaymentMethod] =
    useState<SubscriptionPaymentMethod>('PROMPTPAY_QR');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [completedSub, setCompletedSub] = useState<CodeSubscriptionItem | null>(null);

  const openCheckout = (product: CodeRentalProduct) => {
    setSelectedProduct(product);
    setModalCycle(billingCycle);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerOrgOrDomain('');
    setNote('');
    setSlipDataUrl('');
    setSlipFileName('');
    setTenantId('');
    setSelectedAddOnIds([]);
    setPaymentMethod('PROMPTPAY_QR');
    setFormError(null);
    setCompletedSub(null);
  };

  useEffect(() => {
    const intent = parseSubscriptionUpgradeIntent(window.location.search);
    if (!intent) return;
    const target = SUBSCRIPTION_PRODUCTS.find(
      (product) => product.planId === intent.planId
    );
    if (!target) return;
    setSelectedProduct(target);
    setModalCycle('YEARLY');
    setSelectedAddOnIds(intent.addOnId ? [intent.addOnId] : []);
    setTenantId(intent.tenantId || '');
  }, []);

  const handleSlipFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await compressImageFileToDataUrl(file, 1024, 0.72);
    if (!res.ok || !res.dataUrl) {
      setFormError(res.error || 'ไม่สามารถอ่านรูปสลิปได้');
      return;
    }
    setSlipDataUrl(res.dataUrl);
    setSlipFileName(file.name);
    setFormError(null);
  };

  const activePrice =
    (selectedProduct
      ? modalCycle === 'YEARLY'
        ? selectedProduct.yearlyPriceThb
        : selectedProduct.monthlyPriceThb
      : 0) +
    SUBSCRIPTION_ADDON_CATALOG.filter((addon) =>
      selectedAddOnIds.includes(addon.id)
    ).reduce(
      (sum, addon) =>
        sum +
        (modalCycle === 'YEARLY'
          ? addon.yearlyPriceThb
          : addon.monthlyPriceThb),
      0
    );

  const activeQuota = selectedProduct?.quota
    ? {
        ...selectedProduct.quota,
        activeSeats:
          selectedProduct.quota.activeSeats +
          SUBSCRIPTION_ADDON_CATALOG.filter(
            (addon) =>
              selectedAddOnIds.includes(addon.id) &&
              addon.quotaKind === 'activeSeats'
          ).reduce((sum, addon) => sum + addon.quotaAmount, 0),
        aiCallsPerMonth:
          selectedProduct.quota.aiCallsPerMonth +
          SUBSCRIPTION_ADDON_CATALOG.filter(
            (addon) =>
              selectedAddOnIds.includes(addon.id) &&
              addon.quotaKind === 'aiCallsPerMonth'
          ).reduce((sum, addon) => sum + addon.quotaAmount, 0),
      }
    : null;

  const promptPayPayload =
    (paymentMethod === 'PROMPTPAY_QR' && selectedProduct
      ? buildPromptPayPayload(paymentProfile.promptPayId, activePrice)
      : '') || '';

  const handleConfirmRent = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    setSubmitting(true);
    setFormError(null);
    const res = await onSubmitSubscription({
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      billingCycle: modalCycle,
      priceThb: activePrice,
      customerName,
      customerPhone,
      customerOrgOrDomain,
      note,
      slipDataUrl,
      slipFileName,
      tenantId,
      planId: selectedProduct.planId,
      addOnIds: selectedAddOnIds,
      paymentMethod,
    });
    setSubmitting(false);
    if (!res.ok || !res.created) {
      setFormError(res.error || 'ไม่สามารถส่งคำขอเช่าระบบได้');
      return;
    }
    setCompletedSub(res.created);
  };

  return (
    <div
      id="code-rentals"
      data-testid="code-rental-subscriptions-zone"
      className="space-y-6 pt-8 border-t border-slate-200"
    >
      {/* Zone 2 Header + Monthly/Yearly Toggle */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
            <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {isEn
                ? 'Zone 2 · Monthly / Yearly System Rental Subscriptions'
                : 'โซน 2 · เช่าใช้งานระบบ รายเดือน / รายปี (Software Subscriptions)'}
            </span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1.5">
            {isEn
              ? 'Rent Production Web Apps (Monthly 30d / Yearly 365d)'
              : 'ปล่อยเช่าใช้งานระบบพร้อมหลังบ้าน รายเดือน (30 วัน) หรือ รายปี (365 วัน)'}
          </h3>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {isEn
              ? 'Subscribe in-app with PromptPay QR + slip upload. Status starts as PENDING and activates automatically with +30 or +365 days upon owner verification.'
              : 'สมัครเช่าและโอนผ่าน QR PromptPay พร้อมแนบสลิปจบในหน้าเว็บ ระบบบันทึกสถานะรอตรวจสอบ (PENDING) และเมื่อเจ้าของอนุมัติจะเปิดสิทธิ์อัตโนมัติ +30 หรือ +365 วัน พร้อมเช็กวันหมดอายุได้ตลอด 24 ชม.'}
          </p>
        </div>

        {/* Billing Cycle Toggle */}
        <div
          role="group"
          aria-label="เลือกรอบบิลเช่าระบบ"
          className="inline-flex items-center p-1 bg-slate-200/80 rounded-xl shrink-0 self-start lg:self-end"
        >
          <button
            type="button"
            data-testid="rental-cycle-monthly-btn"
            aria-pressed={billingCycle === 'MONTHLY'}
            onClick={() => setBillingCycle('MONTHLY')}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              billingCycle === 'MONTHLY'
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            {isEn ? 'Monthly (30 days)' : 'รายเดือน (30 วัน)'}
          </button>
          <button
            type="button"
            data-testid="rental-cycle-yearly-btn"
            aria-pressed={billingCycle === 'YEARLY'}
            onClick={() => setBillingCycle('YEARLY')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              billingCycle === 'YEARLY'
                ? 'bg-navy-900 text-white shadow-xs'
                : 'text-slate-700 hover:text-navy-900'
            }`}
          >
            <span>{isEn ? 'Yearly (365 days)' : 'รายปี (365 วัน)'}</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-600 text-white">
              Save More
            </span>
          </button>
        </div>
      </div>

      {/* 3 Rental System Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {SUBSCRIPTION_PRODUCTS.map((product) => {
          const isYearly = billingCycle === 'YEARLY';
          const price = isYearly ? product.yearlyPriceThb : product.monthlyPriceThb;
          const savings = computeYearlySavings(product);
          return (
            <article
              key={product.id}
              data-testid={`rental-plan-card-${product.id}`}
              className={`bg-white rounded-xl p-6 flex flex-col justify-between gap-6 ${
                product.badge === 'คุ้มค่าที่สุด'
                  ? 'border-2 border-navy-900 shadow-xs'
                  : 'border border-slate-200'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-blue-800">{product.category}</span>
                  {product.badge && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-navy-900 rounded">
                      <Sparkles className="w-3 h-3 text-blue-800" aria-hidden="true" />
                      {product.badge}
                    </span>
                  )}
                </div>

                <div>
                  <h4 className="font-display text-base sm:text-lg font-bold text-navy-900 leading-snug">
                    {product.name}
                  </h4>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                    {product.tagline}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums">
                      {formatThb(price)}
                    </span>
                    <span className="text-xs text-slate-500">
                      / {isYearly ? 'ปี (365 วัน)' : 'เดือน (30 วัน)'}
                    </span>
                  </div>
                  {isYearly ? (
                    <p className="text-xs font-semibold text-emerald-700 mt-1 font-mono tabular-nums">
                      ประหยัด {formatThb(savings.savingsThb)}/ปี (ลด {savings.savingsPercent}% · Save More)
                    </p>
                  ) : (
                    <p className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                      หรือเลือกแบบรายปี {formatThb(product.yearlyPriceThb)} (ประหยัด {savings.savingsPercent}%)
                    </p>
                  )}
                </div>

                <ul className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                  {product.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 leading-relaxed">
                      <Check className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  data-testid={`open-rental-checkout-${product.id}`}
                  onClick={() => openCheckout(product)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors"
                >
                  <QrCode className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isEn
                      ? `Rent ${isYearly ? 'Yearly' : 'Monthly'} · QR Checkout`
                      : `สมัครเช่า${isYearly ? 'รายปี' : 'รายเดือน'} & ชำระ QR`}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Customer Expiry Lookup Strip */}
      {onOpenCustomerTracking && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldCheck className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold text-navy-900">
                ลูกค้าเดิมสามารถเช็กวันหมดอายุเช่าระบบและสถานะการต่ออายุได้ทันที
              </p>
              <p className="text-slate-600 mt-0.5">
                ใช้เบอร์โทรศัพท์ที่ใช้สมัครเช่า ตรวจสอบวันเริ่มต้น-วันหมดอายุคงเหลือได้ในหน้า Customer Portal
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="rental-open-customer-portal-btn"
            onClick={() => onOpenCustomerTracking('')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <PackageSearch className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
            <span>เช็กวันหมดอายุเช่าระบบ</span>
          </button>
        </div>
      )}

      {/* Rental Checkout Modal (PromptPay QR + Slip Upload -> PENDING) */}
      {selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="code-rental-modal-title"
          data-testid="code-rental-checkout-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedProduct(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-blue-800">
                  สมัครเช่าใช้งานระบบ · โอนผ่าน PromptPay QR และแนบสลิปในหน้าเว็บ
                </p>
                <h3
                  id="code-rental-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-navy-900 mt-0.5 truncate"
                >
                  {selectedProduct.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setSelectedProduct(null)}
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-navy-900 hover:bg-slate-50 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 sm:p-6">
              {completedSub ? (
                <div
                  data-testid="code-rental-success-view"
                  className="space-y-5 text-center py-4"
                >
                  <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <p className="font-mono text-sm font-bold text-blue-800">
                      รหัสเช่าระบบ: {completedSub.subNo}
                    </p>
                    <h4 className="font-display text-lg font-bold text-navy-900">
                      ส่งคำขอสมัครใช้งานเรียบร้อยแล้ว
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                      สถานะปัจจุบันคือ <strong className="text-amber-800">รอตรวจสอบการชำระ (PENDING)</strong> ·
                      เมื่อยืนยันยอดเรียบร้อย ระบบจะเปิดสิทธิ์และนับวันใช้งานให้อัตโนมัติ{' '}
                      <strong className="font-mono">{completedSub.durationDays} วัน</strong>
                    </p>
                  </div>

                  {activeQuota && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-left text-xs max-w-md mx-auto">
                      <p className="font-semibold text-navy-900">โควตาที่ได้รับหลังเปิดสิทธิ์</p>
                      <p className="text-slate-700 mt-1">
                        {activeQuota.activeSeats} ช่าง ·{' '}
                        {(Number(activeQuota.aiCallsPerMonth) || 0).toLocaleString('th-TH')} วิเคราะห์/เดือน ·{' '}
                        {activeQuota.storageGb} GB ·{' '}
                        {activeQuota.obd2Enabled ? 'OBD2 เปิดใช้' : 'OBD2 ไม่รวม'}
                      </p>
                    </div>
                  )}

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs max-w-md mx-auto space-y-1">
                    <p className="font-semibold text-navy-900">ขั้นตอนเปิดสิทธิ์อัตโนมัติ</p>
                    <p>1. ยืนยันยอดผ่าน PromptPay QR หรือบัตรเครดิต</p>
                    <p>2. ระบบตรวจสอบและบันทึก payment_succeeded</p>
                    <p>3. เปิดแพ็กเกจ/เพิ่มโควตาและนับระยะเวลาใช้งาน</p>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-1.5 max-w-md mx-auto">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">แพ็กเกจ:</span>
                      <span className="font-semibold text-navy-900">
                        {BILLING_CYCLE_LABELS[completedSub.billingCycle]}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">ยอดโอน:</span>
                      <span className="font-mono font-bold text-navy-900 tabular-nums">
                        {formatThb(completedSub.priceThb)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">ชื่อร้าน / โดเมน:</span>
                      <span className="font-mono text-slate-700">{completedSub.customerOrgOrDomain}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    {onOpenCustomerTracking && (
                      <button
                        type="button"
                        data-testid="rental-success-track-btn"
                        onClick={() => {
                          const ph = completedSub.customerPhone;
                          setSelectedProduct(null);
                          onOpenCustomerTracking(ph);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
                      >
                        <PackageSearch className="w-4 h-4" aria-hidden="true" />
                        <span>เช็กสถานะ &amp; วันหมดอายุของฉัน</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleConfirmRent}
                  data-testid="code-rental-checkout-form"
                  className="space-y-5"
                  noValidate
                >
                  {/* Modal Plan Selector */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-testid="modal-cycle-monthly"
                      onClick={() => setModalCycle('MONTHLY')}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        modalCycle === 'MONTHLY'
                          ? 'border-navy-900 bg-slate-50'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-600">รายเดือน (30 วัน)</p>
                      <p className="font-mono text-lg font-bold text-navy-900 tabular-nums mt-0.5">
                        {formatThb(selectedProduct.monthlyPriceThb)}
                      </p>
                    </button>
                    <button
                      type="button"
                      data-testid="modal-cycle-yearly"
                      onClick={() => setModalCycle('YEARLY')}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        modalCycle === 'YEARLY'
                          ? 'border-navy-900 bg-slate-50'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-semibold text-slate-600">รายปี (365 วัน)</p>
                        <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-600 text-white">
                          Save More
                        </span>
                      </div>
                      <p className="font-mono text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
                        {formatThb(selectedProduct.yearlyPriceThb)}
                      </p>
                    </button>
                  </div>

                  {activeQuota && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-xs">
                      <p className="font-semibold text-navy-900">โควตาที่จะได้รับ</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
                        <span>{activeQuota.activeSeats} ช่าง</span>
                        <span>
                          {(Number(activeQuota.aiCallsPerMonth) || 0).toLocaleString('th-TH')} วิเคราะห์/เดือน
                        </span>
                        <span>{activeQuota.storageGb} GB</span>
                        <span>{activeQuota.obd2Enabled ? 'OBD2 เปิดใช้' : 'OBD2 ไม่รวม'}</span>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SUBSCRIPTION_ADDON_CATALOG.map((addon) => {
                      const checked = selectedAddOnIds.includes(addon.id);
                      return (
                        <button
                          type="button"
                          key={addon.id}
                          onClick={() =>
                            setSelectedAddOnIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== addon.id)
                                : [...prev, addon.id]
                            )
                          }
                          className={`p-3 rounded-xl border text-left ${
                            checked ? 'border-blue-700 bg-blue-50' : 'border-slate-200'
                          }`}
                        >
                          <p className="font-semibold text-navy-900">{addon.name}</p>
                          <p className="text-[11px] text-slate-600 mt-1">
                            {addon.description}
                          </p>
                          <p className="font-mono text-xs font-bold text-blue-800 mt-1">
                            {formatThb(
                              modalCycle === 'YEARLY'
                                ? addon.yearlyPriceThb
                                : addon.monthlyPriceThb
                            )}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {(['PROMPTPAY_QR', 'CREDIT_CARD'] as SubscriptionPaymentMethod[]).map(
                      (method) => (
                        <button
                          type="button"
                          key={method}
                          onClick={() => setPaymentMethod(method)}
                          className={`p-3 rounded-xl border text-left ${
                            paymentMethod === method
                              ? 'border-navy-900 bg-slate-50'
                              : 'border-slate-200'
                          }`}
                        >
                          <p className="text-xs font-semibold text-navy-900">
                            {method === 'PROMPTPAY_QR' ? 'PromptPay QR' : 'บัตรเครดิต'}
                          </p>
                          <p className="text-[11px] text-slate-600 mt-1">
                            {method === 'PROMPTPAY_QR'
                              ? 'สแกนจ่ายและแนบสลิป'
                              : 'ขอรับลิงก์ชำระผ่านช่องทางที่กำหนด'}
                          </p>
                        </button>
                      )
                    )}
                  </div>

                  {paymentMethod === 'PROMPTPAY_QR' ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 shrink-0">
                        <QrCodeSvg
                          value={promptPayPayload}
                          size={136}
                          label={`PromptPay QR ${selectedProduct.shortName} ${formatThb(activePrice)}`}
                        />
                      </div>
                      <div className="text-xs space-y-1.5 text-center sm:text-left">
                        <p className="font-semibold text-blue-800">
                          สแกนจ่าย PromptPay QR ยอดตรงอัตโนมัติ
                        </p>
                        <p className="font-mono text-xl font-bold text-navy-900 tabular-nums">
                          {formatThb(activePrice)}
                        </p>
                        <p className="text-slate-700">
                          บัญชีรับโอน: <strong>{paymentProfile.accountName}</strong>
                        </p>
                        <p className="font-mono text-slate-600">
                          พร้อมเพย์: {formatPromptPayDisplay(paymentProfile.promptPayId)}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
                      <p className="font-semibold text-navy-900">ชำระด้วยบัตรเครดิต</p>
                      <p className="text-slate-600 mt-1">
                        ระบบจะสร้างคำขอและส่งลิงก์ชำระผ่านช่องทางที่กำหนด
                        โดยไม่เก็บข้อมูลบัตรบนหน้าเว็บ
                      </p>
                      <p className="font-mono text-xl font-bold text-navy-900 mt-2">
                        {formatThb(activePrice)}
                      </p>
                    </div>
                  )}

                  {/* Customer Info Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                    <div>
                      <label
                        htmlFor="rental-customer-name"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        ชื่อ-นามสกุล / ผู้ติดต่อ *
                      </label>
                      <input
                        id="rental-customer-name"
                        data-testid="rental-customer-name-input"
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="เช่น คุณสมชาย ใจดี"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rental-customer-phone"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        เบอร์โทรศัพท์ (ใช้เช็กวันหมดอายุ) *
                      </label>
                      <input
                        id="rental-customer-phone"
                        data-testid="rental-customer-phone-input"
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="rental-org-domain"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        ชื่อร้าน / องค์กร / โดเมนที่ต้องการตั้งชื่อ
                      </label>
                      <input
                        id="rental-org-domain"
                        data-testid="rental-org-domain-input"
                        type="text"
                        value={customerOrgOrDomain}
                        onChange={(e) => setCustomerOrgOrDomain(e.target.value)}
                        placeholder="เช่น นิติบุคคลอาคารชุด ABC หรือ myshop.web.app"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label
                        htmlFor="rental-note"
                        className="block font-semibold text-slate-700 mb-1"
                      >
                        หมายเหตุเพิ่มเติม (ถ้ามี)
                      </label>
                      <input
                        id="rental-note"
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="เช่น ต้องการให้ช่วยเชื่อม Google Sheets ด้วย"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                  </div>

                  {/* Slip Upload */}
                  {paymentMethod === 'PROMPTPAY_QR' && (
                  <div className="space-y-2 text-xs">
                    <label className="block font-semibold text-slate-700">
                      แนบรูปสลิปการโอนเงิน *
                    </label>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl cursor-pointer hover:border-blue-700 hover:bg-slate-50 transition-colors">
                      <Upload className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <span className="font-semibold text-navy-900">
                        {slipFileName ? `แนบสลิปแล้ว: ${slipFileName}` : 'เลือกรูปสลิปโอนเงิน (.jpg / .png)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        data-testid="rental-slip-input"
                        onChange={(e) => void handleSlipFile(e)}
                        className="sr-only"
                      />
                    </label>
                    {slipDataUrl && (
                      <div className="flex items-center gap-3 p-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                        <img
                          src={slipDataUrl}
                          alt="ตัวอย่างสลิปเช่าระบบ"
                          className="w-12 h-12 rounded object-cover border border-emerald-300"
                        />
                        <div className="text-[11px] text-emerald-900">
                          <p className="font-semibold">อัปโหลดสลิปเรียบร้อยแล้ว</p>
                          <p className="text-emerald-700">พร้อมกดยืนยันส่งให้เจ้าของระบบอนุมัติ</p>
                        </div>
                      </div>
                    )}
                  </div>
                  )}

                  {formError && (
                    <p
                      role="alert"
                      data-testid="rental-checkout-error"
                      className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                    >
                      {formError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-navy-900"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="rental-submit-btn"
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg transition-colors"
                    >
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {submitting ? 'กำลังบันทึกคำขอ...' : 'ยืนยันสมัครเช่าระบบ & ส่งสลิป'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
