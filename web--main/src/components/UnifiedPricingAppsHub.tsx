import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Layers,
  Lock,
  QrCode,
  SearchCheck,
  Sparkles,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import { PaymentProfile, PreliminaryLeadInput, QuotationItem } from '../utils/ownerWorkspaceLogic';
import {
  CodeSubscriptionDraft,
  CodeSubscriptionItem,
  SubscriptionBillingCycle,
} from '../utils/subscriptionLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { compressImageWithStorageGuard } from '../utils/imageCompressor';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';
import { EditableText } from './EditableText';
import { QrCodeSvg } from './QrCodeSvg';
import {
  PreliminaryPackageContext,
  PreliminaryQuotationModal,
} from './PreliminaryQuotationModal';
import { emitAppToast } from '../contexts/ToastContext';

export type UnifiedPricingMode = 'MONTHLY' | 'YEARLY' | 'BUYOUT';

export interface UnifiedPlanSpec {
  id: 'starter' | 'pro' | 'enterprise';
  code: string;
  name: string;
  subtitleTh: string;
  subtitleEn: string;
  quotaLabelTh: string;
  quotaLabelEn: string;
  monthlyThb: number;
  yearlyThb: number;
  buyoutThb: number;
  buyoutIsFrom?: boolean;
  popular?: boolean;
  liveUrlFallback: string;
  demoSlug: DemoSystemSlug;
  highlightsTh: string[];
  highlightsEn: string[];
}

export interface UnifiedAddonAppSpec {
  id: string;
  name: string;
  summaryTh: string;
  summaryEn: string;
  monthlyThb: number;
  yearlyThb: number;
  buyoutThb: number;
  liveUrl: string;
  ownerOnly?: boolean;
  badgeTh?: string;
}

export interface UnifiedSetupServiceSpec {
  id: string;
  titleTh: string;
  titleEn: string;
  priceTh: string;
  descTh: string;
  descEn: string;
  estimatedBaseThb: number;
  estimatedMonthlyThb: number;
}

/** Single Source of Truth for all plans, add-on apps, and setup/MA fees */
export const UNIFIED_CORE_PLANS: UnifiedPlanSpec[] = [
  {
    id: 'starter',
    code: 'PLAN 01',
    name: 'Starter',
    subtitleTh: 'staff-main Core · โควตา 3 คน',
    subtitleEn: 'staff-main Core · 3 Users',
    quotaLabelTh: 'โควตาผู้ใช้งาน 3 คน',
    quotaLabelEn: 'Up to 3 users',
    monthlyThb: 1500,
    yearlyThb: 14900,
    buyoutThb: 18500,
    liveUrlFallback: 'https://staff-main.pages.dev',
    demoSlug: 'galaxy-staff',
    highlightsTh: [
      'ระบบหลัก staff-main ครบ: กะงาน/OT, ใบงานซ่อม (CM), แผน PM',
      'คลังสต็อกอะไหล่เบิก-รับเข้า + แจ้งเตือนของใกล้หมด',
      'ออกเอกสาร A4 และแยกสิทธิ์ผู้ใช้ (แอดมิน / ช่าง)',
      'ใช้งานผ่านมือถือและคอมพิวเตอร์ได้ทันที 1 อาคาร/สาขา',
    ],
    highlightsEn: [
      'Full staff-main Core: Shifts/OT, CM work orders, PM plans',
      'Spare parts inventory with low-stock alerts',
      'A4 reports and role-based user access',
      'Mobile & desktop ready for 1 building/branch',
    ],
  },
  {
    id: 'pro',
    code: 'PLAN 02',
    name: 'Pro',
    subtitleTh: 'Core + วิเคราะห์หน้างาน Field Diag · โควตา 10 คน',
    subtitleEn: 'Core + Field Diag · 10 Users',
    quotaLabelTh: 'โควตาผู้ใช้งาน 10 คน',
    quotaLabelEn: 'Up to 10 users',
    monthlyThb: 2500,
    yearlyThb: 24900,
    buyoutThb: 32900,
    popular: true,
    liveUrlFallback: 'https://field-diag-staging.pages.dev/?demo=1',
    demoSlug: 'galaxy-staff',
    highlightsTh: [
      'ครบทุกฟีเจอร์ใน Starter (staff-main Core + แผน PM)',
      'เพิ่มโมดูลวิเคราะห์ปัญหาหน้างาน Field Diag (รูปภาพ/จุดเช็ก)',
      'สรุปสาเหตุและแนวทางซ่อมแนบกลับใบงานอัตโนมัติ',
      'รายงานสรุปงานช่างและประวัติอาการเสียสำหรับผู้บริหาร',
    ],
    highlightsEn: [
      'Everything in Starter (staff-main Core + PM plans)',
      'Field Diag troubleshooting module (photos & checkpoints)',
      'Attach root-cause & repair summary directly to work orders',
      'Executive summary & recurring fault history',
    ],
  },
  {
    id: 'enterprise',
    code: 'PLAN 03',
    name: 'Enterprise',
    subtitleTh: 'Core + Field + OBD2 · โควตา 50 คน',
    subtitleEn: 'Core + Field + OBD2 · 50 Users',
    quotaLabelTh: 'โควตาผู้ใช้งาน 50 คน',
    quotaLabelEn: 'Up to 50 users',
    monthlyThb: 4900,
    yearlyThb: 48900,
    buyoutThb: 59000,
    buyoutIsFrom: true,
    liveUrlFallback: 'https://obd2-staging.pages.dev/?demo=1',
    demoSlug: 'motodiag-ecu',
    highlightsTh: [
      'ครบทุกฟีเจอร์ใน Starter + Pro (Core + Field Diag + แผน PM)',
      'เพิ่มโมดูลสแกนโค้ด OBD2 ยานยนต์/มอเตอร์ไซค์ + ประวัติตามทะเบียน',
      'รองรับหลายสาขา แยกสิทธิ์รายศูนย์/แผนก สูงสุด 50 ผู้ใช้งาน',
      'รองรับการปรับแต่งเวิร์กโฟลว์ รายงาน และเชื่อมต่อระบบภายนอก',
    ],
    highlightsEn: [
      'Everything in Starter + Pro (Core + Field Diag + PM)',
      'OBD2 vehicle/motorcycle diagnostic module & plate history',
      'Multi-branch scale with site-level permissions (50 users)',
      'Ready for custom workflows and external integrations',
    ],
  },
];

export const UNIFIED_ADDON_APPS: UnifiedAddonAppSpec[] = [
  {
    id: 'addon-motodiag-obd2',
    name: 'MotoDiag ECU & OBD2',
    summaryTh: 'อ่าน-แปลโค้ดไฟ MIL/OBD2 ประวัติซ่อมตามทะเบียน และใบเสร็จ QR',
    summaryEn: 'MIL/OBD2 fault decoder, plate history & PromptPay QR receipts',
    monthlyThb: 890,
    yearlyThb: 8900,
    buyoutThb: 12900,
    liveUrl: 'https://obd2-staging.pages.dev/?demo=1',
  },
  {
    id: 'addon-web-main-kit',
    name: 'Web--Main Starter Kit',
    summaryTh: 'ต้นแบบเว็บขายอะไหล่ + โชว์รูม + แจ้งซ่อม + พอร์ทัลลูกค้า พร้อม Code.gs',
    summaryEn: 'Storefront + Showroom + Mail-in Repair + Customer Portal + Code.gs',
    monthlyThb: 1200,
    yearlyThb: 11900,
    buyoutThb: 12900,
    liveUrl: 'https://web-staging-del-7ke.pages.dev',
  },
  {
    id: 'addon-meter-ocr',
    name: 'Smart Utility Meter OCR',
    summaryTh: 'สแกนเลขมิเตอร์น้ำ-ไฟคอนโดด้วยกล้องมือถือและสรุปยอดเข้าชีต (เฉพาะ Owner)',
    summaryEn: 'Mobile camera utility meter OCR to Google Sheets (Owner Preview)',
    monthlyThb: 0,
    yearlyThb: 0,
    buyoutThb: 0,
    liveUrl: 'https://meter-ocr-preview.pages.dev',
    ownerOnly: true,
    badgeTh: 'Owner Only',
  },
];

export const UNIFIED_SETUP_SERVICES: UnifiedSetupServiceSpec[] = [
  {
    id: 'setup-standard',
    titleTh: 'ติดตั้งออนไลน์ (Standard)',
    titleEn: 'Remote Setup (Standard)',
    priceTh: '฿3,500 – 5,500',
    descTh: 'ติดตั้งบนบัญชีลูกค้า ตั้งค่าสิทธิ์ผู้ใช้ เชื่อม LINE และอบรมออนไลน์ 1 ชม.',
    descEn: 'Deploy on client account, user roles, LINE alerts & 1-hr online training.',
    estimatedBaseThb: 4500,
    estimatedMonthlyThb: 0,
  },
  {
    id: 'setup-turnkey',
    titleTh: 'ติดตั้งครบจบ + ย้ายข้อมูล + ป้าย QR (Turnkey)',
    titleEn: 'Turnkey Setup + Migration + QR Tags',
    priceTh: '฿7,500 – 12,000',
    descTh: 'ติดตั้งครบชุด นำเข้าทะเบียนเครื่องจักร/สต็อก Excel และทำไฟล์ป้าย QR พร้อมใช้',
    descEn: 'Full setup, Excel asset/stock import & print-ready QR code tags.',
    estimatedBaseThb: 9500,
    estimatedMonthlyThb: 0,
  },
  {
    id: 'setup-ma',
    titleTh: 'สัญญาดูแลระบบ (MA / Support)',
    titleEn: 'Maintenance & Support (MA)',
    priceTh: 'เริ่มต้น ฿1,500/เดือน',
    descTh: 'ซัพพอร์ตด่วนผ่านแชต/รีโมต แก้บั๊ก อัปเดตระบบ และสำรองข้อมูลรายเดือน',
    descEn: 'Priority remote support, bug fixes, updates & monthly backups.',
    estimatedBaseThb: 0,
    estimatedMonthlyThb: 1500,
  },
];

interface CheckoutTarget {
  id: string;
  name: string;
  monthlyThb: number;
  yearlyThb: number;
  cycle: SubscriptionBillingCycle;
}

interface UnifiedPricingAppsHubProps {
  profile: ProfileData;
  paymentProfile?: PaymentProfile;
  lang: PortfolioLang;
  staffAppUrl?: string;
  isOwnerMode?: boolean;
  sectionId?: string;
  highlightedTierId?: 'starter' | 'pro' | 'enterprise' | null;
  onOpenDemoDomain?: (slug: DemoSystemSlug) => void;
  onSubmitSubscription?: (
    draft: CodeSubscriptionDraft
  ) => Promise<{ ok: boolean; error?: string; created?: CodeSubscriptionItem }>;
  onSaveLeadQuotation?: (
    input: PreliminaryLeadInput
  ) => { ok: boolean; created?: QuotationItem; error?: string };
  onOpenCustomerTracking?: (prefillPhone?: string) => void;
  onOpenResume?: () => void;
}

function fmtThb(n: number): string {
  return `฿${(Number(n) || 0).toLocaleString('th-TH')}`;
}

export function UnifiedPricingAppsHub({
  profile,
  paymentProfile,
  lang,
  staffAppUrl = '',
  isOwnerMode = false,
  sectionId = 'unified-pricing-hub',
  highlightedTierId = null,
  onOpenDemoDomain,
  onSubmitSubscription,
  onSaveLeadQuotation,
  onOpenCustomerTracking,
  onOpenResume,
}: UnifiedPricingAppsHubProps) {
  const isEn = lang === 'en';
  const [mode, setMode] = useState<UnifiedPricingMode>('MONTHLY');
  const [estimatorOpen, setEstimatorOpen] = useState(false);

  // Estimator sliders synced strictly to Single Source of Truth base prices
  const [estUsers, setEstUsers] = useState<number>(8);
  const [estIncludeField, setEstIncludeField] = useState<boolean>(true);
  const [estIncludeObd2, setEstIncludeObd2] = useState<boolean>(false);
  const [estSetupType, setEstSetupType] = useState<'none' | 'standard' | 'turnkey'>('standard');
  const [estMaMonths, setEstMaMonths] = useState<number>(0);

  // Modals
  const [activeQuotationPkg, setActiveQuotationPkg] =
    useState<PreliminaryPackageContext | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<CheckoutTarget | null>(null);
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerOrg, setBuyerOrg] = useState('');
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutErr, setCheckoutErr] = useState<string | null>(null);
  const [checkoutDone, setCheckoutDone] = useState<CodeSubscriptionItem | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  const visibleAddons = useMemo(
    () => UNIFIED_ADDON_APPS.filter((app) => !app.ownerOnly || isOwnerMode),
    [isOwnerMode]
  );

  // Compute recommended tier & synced estimate from Single Source of Truth
  const syncedEstimate = useMemo(() => {
    const matchedPlan =
      estIncludeObd2 || estUsers > 10
        ? UNIFIED_CORE_PLANS[2] // Enterprise
        : estIncludeField || estUsers > 3
          ? UNIFIED_CORE_PLANS[1] // Pro
          : UNIFIED_CORE_PLANS[0]; // Starter

    const planCost =
      mode === 'MONTHLY'
        ? matchedPlan.monthlyThb
        : mode === 'YEARLY'
          ? matchedPlan.yearlyThb
          : matchedPlan.buyoutThb;

    const setupCost =
      estSetupType === 'standard'
        ? 4500
        : estSetupType === 'turnkey'
          ? 9500
          : 0;
    const maCost = estMaMonths * 1500;
    const total = planCost + setupCost + maCost;

    return {
      plan: matchedPlan,
      planCost,
      setupCost,
      maCost,
      total,
    };
  }, [estUsers, estIncludeField, estIncludeObd2, estSetupType, estMaMonths, mode]);

  const resolvePlanLiveUrl = (plan: UnifiedPlanSpec): string => {
    if (plan.id === 'starter' && staffAppUrl && /^https?:\/\//i.test(staffAppUrl)) {
      return staffAppUrl;
    }
    return plan.liveUrlFallback;
  };

  const openCheckoutModal = (
    id: string,
    name: string,
    monthlyThb: number,
    yearlyThb: number
  ) => {
    const cycle: SubscriptionBillingCycle =
      mode === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    setCheckoutTarget({ id, name, monthlyThb, yearlyThb, cycle });
    setBuyerName('');
    setBuyerPhone('');
    setBuyerOrg('');
    setSlipDataUrl('');
    setSlipFileName('');
    setCheckoutErr(null);
    setCheckoutDone(null);
  };

  const openPlanBuyoutQuote = (plan: UnifiedPlanSpec) => {
    setActiveQuotationPkg({
      id: `unified-${plan.id}-buyout`,
      name: `แพ็กเกจ ${plan.name} — ${plan.subtitleTh}`,
      subtitle: 'ซื้อขาดซอร์สโค้ด (ไม่รวมค่าบริการติดตั้ง/ย้ายข้อมูล)',
      priceRangeDisplay: `${plan.buyoutIsFrom ? 'เริ่มต้น ' : ''}${fmtThb(plan.buyoutThb)}`,
      priceUnit: 'ชำระครั้งเดียว (ซื้อขาดซอร์สโค้ด)',
      estimatedBasePriceThb: plan.buyoutThb,
      estimatedMonthlyThb: 0,
      features: plan.highlightsTh,
      initialNote: `สนใจซื้อขาดซอร์สโค้ดแพ็กเกจ ${plan.name}`,
    });
  };

  const openAddonQuote = (app: UnifiedAddonAppSpec) => {
    setActiveQuotationPkg({
      id: `unified-${app.id}-${mode.toLowerCase()}`,
      name: `${app.name} (${mode === 'BUYOUT' ? 'ซื้อขาดซอร์สโค้ด' : mode === 'YEARLY' ? 'รายปี' : 'รายเดือน'})`,
      subtitle: app.summaryTh,
      priceRangeDisplay:
        mode === 'BUYOUT'
          ? fmtThb(app.buyoutThb)
          : mode === 'YEARLY'
            ? `${fmtThb(app.yearlyThb)} / ปี`
            : `${fmtThb(app.monthlyThb)} / เดือน`,
      priceUnit: mode === 'BUYOUT' ? 'ซื้อขาดซอร์สโค้ด' : 'เช่าใช้งานระบบ',
      estimatedBasePriceThb: mode === 'BUYOUT' ? app.buyoutThb : 0,
      estimatedMonthlyThb: mode === 'MONTHLY' ? app.monthlyThb : 0,
      features: [app.summaryTh],
      initialNote: `สนใจแอปแยกเดี่ยว ${app.name}`,
    });
  };

  const openSetupQuote = (svc: UnifiedSetupServiceSpec) => {
    setActiveQuotationPkg({
      id: svc.id,
      name: svc.titleTh,
      subtitle: svc.descTh,
      priceRangeDisplay: svc.priceTh,
      priceUnit: svc.estimatedMonthlyThb > 0 ? 'รายเดือน / สัญญา MA' : 'ค่าบริการติดตั้งครั้งเดียว',
      estimatedBasePriceThb: svc.estimatedBaseThb,
      estimatedMonthlyThb: svc.estimatedMonthlyThb,
      features: [svc.descTh],
      initialNote: `ขอใบเสนอราคา: ${svc.titleTh}`,
    });
  };

  const handleSlipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageWithStorageGuard(file);
      if (!res.ok || !res.dataUrl) {
        const msg = res.error || 'ไม่สามารถอ่านรูปสลิปได้';
        setCheckoutErr(msg);
        emitAppToast(msg, 'error');
        return;
      }
      setSlipDataUrl(res.dataUrl);
      setSlipFileName(file.name);
      setCheckoutErr(null);
      emitAppToast('แนบสลิปโอนเงินเรียบร้อยแล้ว', 'success');
    } catch {
      const msg = 'ไม่สามารถบีบอัดรูปสลิปได้ กรุณาลองใหม่อีกครั้ง';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
    }
  };

  const handleCheckoutSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!checkoutTarget) return;
    if (buyerName.trim().length < 2) {
      const msg = 'กรุณาระบุชื่อ-นามสกุลผู้สมัคร';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (buyerPhone.replace(/\D/g, '').length < 9) {
      const msg = 'กรุณาระบุเบอร์โทรศัพท์ 9–10 หลักเพื่อใช้เช็กวันหมดอายุ';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (!slipDataUrl) {
      const msg = 'กรุณาแนบรูปสลิปโอนเงินก่อนกดยืนยัน';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (!onSubmitSubscription) {
      const msg = 'ระบบรับสมัครยังไม่พร้อมใช้งาน กรุณาติดต่อผ่าน LINE';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
      return;
    }

    const amount =
      checkoutTarget.cycle === 'YEARLY'
        ? checkoutTarget.yearlyThb
        : checkoutTarget.monthlyThb;

    setCheckoutBusy(true);
    setCheckoutErr(null);
    try {
      const res = await onSubmitSubscription({
        productId: checkoutTarget.id,
        productName: checkoutTarget.name,
        billingCycle: checkoutTarget.cycle,
        priceThb: amount,
        customerName: buyerName.trim(),
        customerPhone: buyerPhone.trim(),
        customerOrgOrDomain: buyerOrg.trim() || '-',
        slipDataUrl,
        slipFileName,
      });
      if (!res.ok || !res.created) {
        const msg = res.error || 'ส่งคำขอสมัครใช้งานไม่สำเร็จ';
        setCheckoutErr(msg);
        emitAppToast(msg, 'error');
        return;
      }
      setCheckoutDone(res.created);
      emitAppToast(
        `ส่งคำขอสมัครใช้งาน ${res.created.subNo} เรียบร้อยแล้ว`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการส่งคำขอ';
      setCheckoutErr(msg);
      emitAppToast(msg, 'error');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const checkoutAmount = checkoutTarget
    ? checkoutTarget.cycle === 'YEARLY'
      ? checkoutTarget.yearlyThb
      : checkoutTarget.monthlyThb
    : 0;
  const promptPayId = paymentProfile?.promptPayId || profile.phoneDisplay;
  const qrPayload =
    checkoutTarget && checkoutAmount > 0
      ? buildPromptPayPayload(promptPayId, checkoutAmount)
      : '';

  return (
    <section
      id={sectionId}
      data-testid="unified-pricing-apps-hub"
      className="bg-slate-50 border-b border-slate-200 py-10 sm:py-14"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Header + 3-Mode Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl space-y-1.5">
            <EditableText
              as="p"
              id={`pricing.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800 uppercase tracking-wide"
              defaultValue={
                isEn
                  ? 'Unified Pricing & Apps Hub · Single Source of Truth'
                  : 'ศูนย์รวมระบบ & ราคากลางชุดเดียว (Unified Pricing & Apps Hub)'
              }
            />
            <EditableText
              as="h2"
              id={`pricing.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight"
              defaultValue={
                isEn
                  ? 'Transparent System Plans, Standalone Apps & Setup Fees'
                  : 'แพ็กเกจระบบงานช่าง แอปแยกเดี่ยว และค่าติดตั้งชัดเจนในหน้าเดียว'
              }
            />
            <EditableText
              as="p"
              id={`pricing.subtitle.${lang}`}
              multiline
              className="text-sm text-slate-600 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Switch between Monthly, Annual (~17% off), or Source Code Buyout. Every plan links directly to the live app.'
                  : 'สลับดูราคารายเดือน รายปี (ประหยัด ~17%) หรือซื้อขาดซอร์สโค้ดได้ทันที พร้อมปุ่มเปิดทดลองแอปจริงทุกแพ็กเกจ'
              }
            />
          </div>

          {/* 3-Mode Pricing Switch */}
          <div
            role="tablist"
            aria-label="เลือกรูปแบบราคา"
            data-testid="unified-pricing-mode-toggle"
            className="inline-flex flex-wrap items-center p-1 bg-white border border-slate-300 rounded-xl shadow-xs self-start lg:self-auto"
          >
            {(
              [
                {
                  id: 'MONTHLY',
                  labelTh: 'รายเดือน (30 วัน)',
                  labelEn: 'Monthly (30d)',
                },
                {
                  id: 'YEARLY',
                  labelTh: 'รายปี (ประหยัด ~17%)',
                  labelEn: 'Yearly (~17% off)',
                },
                {
                  id: 'BUYOUT',
                  labelTh: 'ซื้อขาดซอร์สโค้ด',
                  labelEn: 'Source Buyout',
                },
              ] as const
            ).map((opt) => {
              const active = mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`pricing-mode-${opt.id.toLowerCase()}`}
                  onClick={() => setMode(opt.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-navy-900 hover:bg-slate-50'
                  }`}
                >
                  {isEn ? opt.labelEn : opt.labelTh}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3 Core Package Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {UNIFIED_CORE_PLANS.map((plan) => {
            const isHighlighted =
              highlightedTierId === plan.id || (!highlightedTierId && plan.popular);
            const liveUrl = resolvePlanLiveUrl(plan);
            const priceDisplay =
              mode === 'MONTHLY'
                ? `${fmtThb(plan.monthlyThb)}/ด.`
                : mode === 'YEARLY'
                  ? `${fmtThb(plan.yearlyThb)}/ปี`
                  : `${plan.buyoutIsFrom ? 'เริ่มต้น ' : ''}${fmtThb(plan.buyoutThb)}`;
            const subPriceNote =
              mode === 'MONTHLY'
                ? `รายปี ${fmtThb(plan.yearlyThb)}/ปี · ซื้อขาด ${plan.buyoutIsFrom ? 'เริ่มต้น ' : ''}${fmtThb(plan.buyoutThb)}`
                : mode === 'YEARLY'
                  ? `เฉลี่ย ~${fmtThb(Math.round(plan.yearlyThb / 12))}/ด. · ประหยัด ~17%`
                  : 'ชำระครั้งเดียว ได้ซอร์สโค้ดครบชุด (ไม่รวมค่าติดตั้ง)';

            return (
              <article
                key={plan.id}
                data-testid={`unified-plan-card-${plan.id}`}
                className={`bg-white rounded-2xl p-6 flex flex-col justify-between gap-6 transition-all ${
                  isHighlighted
                    ? 'border-2 border-navy-900 shadow-md ring-2 ring-blue-100'
                    : 'border border-slate-200 shadow-xs'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                      {plan.code}
                    </span>
                    {plan.popular && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-bold">
                        <Sparkles className="w-3 h-3 text-amber-700" aria-hidden="true" />
                        <span>{isEn ? 'Popular' : 'ยอดนิยม'}</span>
                      </span>
                    )}
                  </div>

                  <div>
                    <EditableText
                      as="h3"
                      id={`pricing.plan.${plan.id}.name`}
                      className="font-display text-xl font-bold text-navy-900"
                      defaultValue={plan.name}
                    />
                    <EditableText
                      as="p"
                      id={`pricing.plan.${plan.id}.subtitle.${lang}`}
                      className="text-xs font-medium text-slate-600 mt-1"
                      defaultValue={isEn ? plan.subtitleEn : plan.subtitleTh}
                    />
                  </div>

                  <div className="pt-3 border-t border-slate-100">
                    <p
                      data-testid={`unified-plan-price-${plan.id}`}
                      className="font-mono text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
                    >
                      {priceDisplay}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">{subPriceNote}</p>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-700">
                    {(isEn ? plan.highlightsEn : plan.highlightsTh).map((feat) => (
                      <li key={feat} className="flex items-start gap-2 leading-relaxed">
                        <Check
                          className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`plan-live-demo-${plan.id}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                    <span>{isEn ? 'Open Live App' : 'เปิดทดลองแอปจริง'}</span>
                  </a>

                  {mode === 'BUYOUT' ? (
                    <button
                      type="button"
                      data-testid={`plan-buyout-quote-${plan.id}`}
                      onClick={() => openPlanBuyoutQuote(plan)}
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-navy-900 hover:bg-navy-800 text-white'
                          : 'bg-blue-800 hover:bg-blue-900 text-white'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isEn ? 'Request A4 Quotation' : 'ขอใบเสนอราคา A4'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-testid={`plan-subscribe-qr-${plan.id}`}
                      onClick={() =>
                        openCheckoutModal(
                          `plan-${plan.id}`,
                          `แพ็กเกจ ${plan.name} (${plan.subtitleTh})`,
                          plan.monthlyThb,
                          plan.yearlyThb
                        )
                      }
                      className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-navy-900 hover:bg-navy-800 text-white'
                          : 'bg-blue-800 hover:bg-blue-900 text-white'
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isEn ? 'Subscribe / Pay QR' : 'สมัคร/ชำระ QR'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Compact Add-on Apps Row */}
        <div
          data-testid="unified-addon-apps-row"
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <EditableText
                as="h3"
                id={`pricing.addons.title.${lang}`}
                className="font-display text-sm sm:text-base font-bold text-navy-900"
                defaultValue={
                  isEn ? 'Standalone Add-on Apps' : 'แถบแอปแยกเดี่ยว (Standalone Add-on Apps)'
                }
              />
            </div>
            <span className="text-[11px] text-slate-500">
              {isEn
                ? 'Available as standalone rental or source code buyout'
                : 'เลือกเช่าหรือซื้อขาดเฉพาะแอปที่ใช้งานได้'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleAddons.map((app) => (
              <div
                key={app.id}
                data-testid={`addon-app-${app.id}`}
                className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                  app.ownerOnly
                    ? 'bg-amber-50/60 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-bold text-navy-900">
                      {app.name}
                    </h4>
                    {app.ownerOnly && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-bold">
                        <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                        Owner Only
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isEn ? app.summaryEn : app.summaryTh}
                  </p>
                  {!app.ownerOnly && (
                    <p className="font-mono text-xs font-bold text-blue-900 pt-1 tabular-nums">
                      {fmtThb(app.monthlyThb)}/ด. · {fmtThb(app.yearlyThb)}/ปี · ซื้อขาด{' '}
                      {fmtThb(app.buyoutThb)}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80">
                  <a
                    href={app.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3 h-3 text-blue-800" aria-hidden="true" />
                    <span>{isEn ? 'Open App' : 'เปิดแอปจริง'}</span>
                  </a>
                  {!app.ownerOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        mode === 'BUYOUT'
                          ? openAddonQuote(app)
                          : openCheckoutModal(
                              app.id,
                              app.name,
                              app.monthlyThb,
                              app.yearlyThb
                            )
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors cursor-pointer"
                    >
                      {mode === 'BUYOUT' ? (
                        <>
                          <FileText className="w-3 h-3" aria-hidden="true" />
                          <span>ขอใบเสนอราคา</span>
                        </>
                      ) : (
                        <>
                          <QrCode className="w-3 h-3" aria-hidden="true" />
                          <span>สมัคร/ชำระ QR</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Setup & Maintenance Row (1 Row, 3 Compact Cards) */}
        <div
          data-testid="unified-setup-services-row"
          className="space-y-3"
        >
          <div className="flex items-center gap-2">
            <Wrench className="w-4 h-4 text-blue-800" aria-hidden="true" />
            <EditableText
              as="h3"
              id={`pricing.setup.title.${lang}`}
              className="font-display text-sm sm:text-base font-bold text-navy-900"
              defaultValue={
                isEn
                  ? 'Setup, Data Migration & Maintenance (Optional)'
                  : 'ค่าบริการติดตั้ง & ดูแลระบบ (แยกคิดตามจริง)'
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {UNIFIED_SETUP_SERVICES.map((svc) => (
              <article
                key={svc.id}
                data-testid={`setup-card-${svc.id}`}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-xs"
              >
                <div className="space-y-1.5">
                  <h4 className="font-display text-sm font-bold text-navy-900">
                    {isEn ? svc.titleEn : svc.titleTh}
                  </h4>
                  <p className="font-mono text-base font-bold text-blue-800 tabular-nums">
                    {svc.priceTh}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isEn ? svc.descEn : svc.descTh}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openSetupQuote(svc)}
                  className="self-start inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:text-navy-900 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? 'Request Quote' : 'ขอใบเสนอราคา A4'}</span>
                </button>
              </article>
            ))}
          </div>
        </div>

        {/* Compact Utility Bar (Collapsible Budget Estimator + Check Expiry + Download Resume) */}
        <div
          data-testid="unified-utility-bar"
          className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              data-testid="toggle-budget-estimator-btn"
              onClick={() => setEstimatorOpen((prev) => !prev)}
              aria-expanded={estimatorOpen}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors cursor-pointer"
            >
              <Calculator className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Preliminary Budget Estimator'
                  : 'ตัวช่วยประเมินงบประมาณเบื้องต้น'}
              </span>
              {estimatorOpen ? (
                <ChevronUp className="w-4 h-4 text-slate-600" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-600" aria-hidden="true" />
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenCustomerTracking && (
                <button
                  type="button"
                  data-testid="utility-check-expiry-btn"
                  onClick={() => onOpenCustomerTracking('')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-xl transition-colors cursor-pointer"
                >
                  <SearchCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {isEn ? 'Check Rental Expiry' : 'เช็กวันหมดอายุเช่าระบบ'}
                  </span>
                </button>
              )}

              {onOpenResume && (
                <button
                  type="button"
                  data-testid="utility-download-resume-btn"
                  onClick={onOpenResume}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                  <span>{isEn ? 'Download Resume' : 'ดาวน์โหลด Resume'}</span>
                </button>
              )}

              {onOpenDemoDomain && (
                <button
                  type="button"
                  onClick={() => onOpenDemoDomain('galaxy-staff')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
                >
                  <span>{isEn ? 'Interactive Demo' : 'ลองเดโมจำลอง'}</span>
                </button>
              )}
            </div>
          </div>

          {estimatorOpen && (
            <div
              data-testid="collapsible-budget-estimator"
              className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              <div className="lg:col-span-7 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
                    <span>จำนวนผู้ใช้งานในทีม</span>
                    <span className="font-mono text-navy-900">{estUsers} คน</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={50}
                    value={estUsers}
                    onChange={(e) => setEstUsers(Number(e.target.value))}
                    className="w-full accent-navy-900 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>1–3 (Starter)</span>
                    <span>4–10 (Pro)</span>
                    <span>11–50 (Enterprise)</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={estIncludeField}
                      onChange={(e) => setEstIncludeField(e.target.checked)}
                    />
                    <span>รวมวิเคราะห์หน้างาน Field Diag</span>
                  </label>
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={estIncludeObd2}
                      onChange={(e) => setEstIncludeObd2(e.target.checked)}
                    />
                    <span>รวมโมดูล OBD2 ยานยนต์/มอเตอร์ไซค์</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      บริการติดตั้งเริ่มต้น
                    </label>
                    <select
                      value={estSetupType}
                      onChange={(e) =>
                        setEstSetupType(
                          e.target.value as 'none' | 'standard' | 'turnkey'
                        )
                      }
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="none">ไม่รับบริการติดตั้ง (฿0)</option>
                      <option value="standard">ติดตั้งออนไลน์ Standard (~฿4,500)</option>
                      <option value="turnkey">ติดตั้งครบจบ Turnkey (~฿9,500)</option>
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                      <span>ดูแลระบบ MA เพิ่มเติม</span>
                      <span className="font-mono text-navy-900">
                        {estMaMonths} เดือน ({fmtThb(estMaMonths * 1500)})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={12}
                      value={estMaMonths}
                      onChange={(e) => setEstMaMonths(Number(e.target.value))}
                      className="w-full accent-navy-900 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-900 text-white rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>แพ็กเกจที่แนะนำตรงฐานราคา</span>
                  <span className="font-mono font-bold text-amber-300">
                    {syncedEstimate.plan.name} (
                    {mode === 'MONTHLY'
                      ? 'รายเดือน'
                      : mode === 'YEARLY'
                        ? 'รายปี'
                        : 'ซื้อขาด'}
                    )
                  </span>
                </div>

                <div className="space-y-1 text-xs text-slate-200 border-t border-white/10 pt-3">
                  <div className="flex justify-between">
                    <span>ค่าแพ็กเกจ {syncedEstimate.plan.name}</span>
                    <span className="font-mono">{fmtThb(syncedEstimate.planCost)}</span>
                  </div>
                  {syncedEstimate.setupCost > 0 && (
                    <div className="flex justify-between">
                      <span>ค่าติดตั้งเบื้องต้น</span>
                      <span className="font-mono">{fmtThb(syncedEstimate.setupCost)}</span>
                    </div>
                  )}
                  {syncedEstimate.maCost > 0 && (
                    <div className="flex justify-between">
                      <span>ดูแล MA ({estMaMonths} เดือน)</span>
                      <span className="font-mono">{fmtThb(syncedEstimate.maCost)}</span>
                    </div>
                  )}
                </div>

                <div className="border-t border-white/15 pt-3 flex items-end justify-between">
                  <span className="text-xs text-slate-300">งบประมาณรวมเบื้องต้น</span>
                  <span className="font-mono text-2xl font-bold text-emerald-300 tabular-nums">
                    {fmtThb(syncedEstimate.total)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setActiveQuotationPkg({
                      id: `est-${syncedEstimate.plan.id}-${mode.toLowerCase()}`,
                      name: `ประเมินงบ: แพ็กเกจ ${syncedEstimate.plan.name} (${estUsers} คน)`,
                      subtitle: `โหมด ${mode === 'MONTHLY' ? 'รายเดือน' : mode === 'YEARLY' ? 'รายปี' : 'ซื้อขาดซอร์สโค้ด'} · อ้างอิงฐานราคากลาง`,
                      priceRangeDisplay: fmtThb(syncedEstimate.total),
                      priceUnit: 'ยอดรวมเบื้องต้นตามตัวช่วยคำนวณ',
                      estimatedBasePriceThb: syncedEstimate.total,
                      estimatedMonthlyThb:
                        mode === 'MONTHLY' ? syncedEstimate.planCost : 0,
                      features: [
                        `แพ็กเกจหลัก: ${syncedEstimate.plan.name} (${fmtThb(syncedEstimate.planCost)})`,
                        `บริการติดตั้ง: ${fmtThb(syncedEstimate.setupCost)}`,
                        `ดูแลระบบ MA: ${estMaMonths} เดือน (${fmtThb(syncedEstimate.maCost)})`,
                      ],
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ออกใบเสนอราคา A4 จากยอดนี้</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PromptPay QR & Slip Rental Checkout Modal */}
      {checkoutTarget && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="unified-qr-checkout-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCheckoutTarget(null);
          }}
          className="fixed inset-0 z-[75] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg my-auto overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-blue-200 font-semibold">
                  สมัครใช้งานระบบ / ชำระเงิน PromptPay QR
                </p>
                <h3 className="font-display text-sm sm:text-base font-bold truncate">
                  {checkoutTarget.name}
                </h3>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่างชำระเงิน"
                onClick={() => setCheckoutTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {checkoutDone ? (
                <div className="text-center space-y-3 py-4">
                  <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
                  <h4 className="font-display text-lg font-bold text-navy-900">
                    ส่งคำขอสมัครใช้งานเรียบร้อยแล้ว
                  </h4>
                  <p className="text-xs text-slate-600">
                    เลขที่รายการ{' '}
                    <span className="font-mono font-bold text-navy-900">
                      {checkoutDone.subNo}
                    </span>{' '}
                    · สามารถเช็กสถานะและวันหมดอายุด้วยเบอร์โทรได้ตลอด 24 ชม.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {onOpenCustomerTracking && (
                      <button
                        type="button"
                        onClick={() => {
                          const phone = checkoutDone.customerPhone;
                          setCheckoutTarget(null);
                          onOpenCustomerTracking(phone);
                        }}
                        className="px-4 py-2 text-xs font-bold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
                      >
                        เช็กวันหมดอายุทันที
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCheckoutTarget(null)}
                      className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {/* Cycle Switch inside Modal */}
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() =>
                        setCheckoutTarget((prev) =>
                          prev ? { ...prev, cycle: 'MONTHLY' } : prev
                        )
                      }
                      className={`py-2 rounded-lg transition-colors cursor-pointer ${
                        checkoutTarget.cycle === 'MONTHLY'
                          ? 'bg-white text-navy-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      รายเดือน · {fmtThb(checkoutTarget.monthlyThb)}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCheckoutTarget((prev) =>
                          prev ? { ...prev, cycle: 'YEARLY' } : prev
                        )
                      }
                      className={`py-2 rounded-lg transition-colors cursor-pointer ${
                        checkoutTarget.cycle === 'YEARLY'
                          ? 'bg-white text-navy-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      รายปี · {fmtThb(checkoutTarget.yearlyThb)}
                    </button>
                  </div>

                  {/* PromptPay QR Box */}
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                    {qrPayload && (
                      <div className="bg-white p-2 rounded-lg border border-slate-200 shrink-0">
                        <QrCodeSvg
                          value={qrPayload}
                          size={132}
                          label={`PromptPay QR ${fmtThb(checkoutAmount)}`}
                        />
                      </div>
                    )}
                    <div className="space-y-1 text-center sm:text-left text-xs">
                      <p className="font-semibold text-slate-600">ยอดชำระ PromptPay</p>
                      <p className="font-mono text-2xl font-bold text-navy-900 tabular-nums">
                        {fmtThb(checkoutAmount)}
                      </p>
                      <p className="font-mono text-slate-600">
                        {formatPromptPayDisplay(promptPayId)}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(promptPayId);
                          setCopiedId(true);
                          emitAppToast('คัดลอกเบอร์ PromptPay แล้ว', 'success', 2000);
                          window.setTimeout(() => setCopiedId(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline cursor-pointer"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>{copiedId ? 'คัดลอกแล้ว' : 'คัดลอกเลข PromptPay'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ชื่อ-นามสกุลผู้สมัคร *
                      </label>
                      <input
                        type="text"
                        required
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="เช่น สมชาย ใจดี"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        เบอร์โทร (ใช้เช็กวันหมดอายุ) *
                      </label>
                      <input
                        type="tel"
                        required
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder="08x-xxx-xxxx"
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        ชื่อบริษัท / อาคาร / ร้านค้า (ไม่บังคับ)
                      </label>
                      <input
                        type="text"
                        value={buyerOrg}
                        onChange={(e) => setBuyerOrg(e.target.value)}
                        placeholder="เช่น นิติบุคคลอาคารชุด..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Slip Upload */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      แนบรูปสลิปโอนเงิน *
                    </label>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs font-semibold text-navy-900">
                      <Upload className="w-4 h-4 text-blue-800" aria-hidden="true" />
                      <span>
                        {slipFileName
                          ? `แนบสลิปแล้ว: ${slipFileName}`
                          : 'อัปโหลดรูปสลิปโอนเงิน'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleSlipUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {checkoutErr && (
                    <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                      {checkoutErr}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={checkoutBusy}
                    className="w-full py-2.5 text-xs font-bold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    {checkoutBusy ? 'กำลังส่งข้อมูล...' : 'ยืนยันการสมัครและส่งสลิป'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* A4 Preliminary Quotation Modal */}
      {activeQuotationPkg && (
        <PreliminaryQuotationModal
          pkg={activeQuotationPkg}
          profile={profile}
          onSaveLeadQuotation={
            onSaveLeadQuotation ??
            (() => ({ ok: false, error: 'ระบบบันทึกใบเสนอราคายังไม่พร้อมใช้งาน' }))
          }
          onClose={() => setActiveQuotationPkg(null)}
        />
      )}
    </section>
  );
}
