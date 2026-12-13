import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  MapPin,
  MessageCircle,
  PackageSearch,
  Pencil,
  Play,
  Plus,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  buildOnboardingQuotationContext,
  ONBOARDING_CUSTOM_SERVICES,
} from '../data/solutionPackagesData';
import {
  APP_REGISTRY_CATEGORIES,
  AppRegistryCategory,
  AppRegistryItem,
  filterVisibleRegistryApps,
} from '../utils/appsRegistryLogic';
import {
  estimateQuotePrice,
  QuoteDealModel,
  QuoteSystemType,
  QuoteTeamTier,
  ServiceOfferCategory,
  ServiceOfferDraft,
  ServiceOfferItem,
} from '../utils/hubLogic';
import { compressImageFile } from '../utils/imageCompressor';
import {
  PaymentProfile,
  PreliminaryLeadInput,
  QuotationItem,
} from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import {
  CodeSubscriptionDraft,
  CodeSubscriptionItem,
  SubscriptionBillingCycle,
} from '../utils/subscriptionLogic';
import {
  PreliminaryPackageContext,
  PreliminaryQuotationModal,
} from './PreliminaryQuotationModal';
import { QrCodeSvg } from './QrCodeSvg';

interface ServicesAndAppsSectionProps {
  profile: ProfileData;
  paymentProfile?: PaymentProfile;
  lang: PortfolioLang;
  services: ServiceOfferItem[];
  appsRegistry?: AppRegistryItem[];
  staffAppUrl?: string;
  isOwnerMode: boolean;
  onAddService: (draft: ServiceOfferDraft) => { ok: boolean; error?: string };
  onUpdateService: (
    id: string,
    draft: ServiceOfferDraft
  ) => { ok: boolean; error?: string };
  onDeleteService: (id: string) => void;
  onOpenFacilityDemo: () => void;
  onSubmitSubscription?: (
    draft: CodeSubscriptionDraft
  ) => Promise<{ ok: boolean; error?: string; created?: CodeSubscriptionItem }>;
  onOpenCustomerTracking?: (prefillPhone?: string) => void;
  onOpenResume?: () => void;
  onSaveLeadQuotation?: (
    input: PreliminaryLeadInput
  ) => { ok: boolean; created?: QuotationItem; error?: string };
}

const SERVICE_CATEGORIES: ServiceOfferCategory[] = [
  'เว็บแอปขายขาด',
  'ดูแลรายเดือน (SaaS)',
  'บริการเซ็ทอัพ & ซ่อมบำรุง',
];

const EMPTY_SERVICE_DRAFT: ServiceOfferDraft = {
  title: '',
  category: 'เว็บแอปขายขาด',
  summary: '',
  deliverablesText:
    'ติดตั้งและเซ็ทอัพพร้อมใช้งานจริงบนบัญชีลูกค้า\nคู่มือใช้งานและรับประกันแก้บั๊ก 30 วัน',
  oneTimePriceLabel: 'เริ่มต้น ฿15,000 (ขายขาด)',
  monthlyPriceLabel: 'หรือ ฿2,500 / เดือน',
  demoType: 'quote',
  externalUrl: '',
};

async function copyToClipboardSafe(text: string): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Fallback below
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

export function ServicesAndAppsSection({
  profile,
  paymentProfile,
  lang,
  services,
  appsRegistry = [],
  staffAppUrl = '',
  isOwnerMode,
  onAddService,
  onUpdateService,
  onDeleteService,
  onOpenFacilityDemo,
  onSubmitSubscription,
  onOpenCustomerTracking,
  onOpenResume,
  onSaveLeadQuotation,
}: ServicesAndAppsSectionProps) {
  const isEn = lang === 'en';
  const [catFilter, setCatFilter] = useState<'ALL' | ServiceOfferCategory>('ALL');
  const [appCatFilter, setAppCatFilter] = useState<'ALL' | AppRegistryCategory>('ALL');
  const [estimatorOpen, setEstimatorOpen] = useState(false);

  // Owner inline catalog editor
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ServiceOfferDraft>(EMPTY_SERVICE_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);

  // Interactive Slider Quote Estimator state (Image 1 upgrade)
  const [systemType, setSystemType] = useState<QuoteSystemType>('facility');
  const [dealModel, setDealModel] = useState<QuoteDealModel>('ONE_TIME');
  const [userCountSlider, setUserCountSlider] = useState<number>(12);
  const [moduleCountSlider, setModuleCountSlider] = useState<number>(4);
  const [maMonthsSlider, setMaMonthsSlider] = useState<number>(3);
  const [addLineOa, setAddLineOa] = useState(true);
  const [addPromptPayPdf, setAddPromptPayPdf] = useState(false);
  const [addOnsiteTraining, setAddOnsiteTraining] = useState(false);
  const [estimatorHighlight, setEstimatorHighlight] = useState(false);
  const [copiedQuote, setCopiedQuote] = useState(false);
  const [copiedServiceId, setCopiedServiceId] = useState<string | null>(null);

  // 2-Step Preliminary Quotation Modal state (Image 2 upgrade)
  const [activePrelimPkg, setActivePrelimPkg] = useState<PreliminaryPackageContext | null>(null);

  // Dynamic Apps_Registry Checkout Modal (PromptPay QR + Slip -> Subscriptions)
  const [checkoutApp, setCheckoutApp] = useState<AppRegistryItem | null>(null);
  const [checkoutPlan, setCheckoutPlan] = useState<'MONTHLY' | 'YEARLY' | 'BUYOUT'>('YEARLY');
  const [appBuyerName, setAppBuyerName] = useState('');
  const [appBuyerPhone, setAppBuyerPhone] = useState('');
  const [appBuyerOrg, setAppBuyerOrg] = useState('');
  const [appSlipDataUrl, setAppSlipDataUrl] = useState('');
  const [appSlipFileName, setAppSlipFileName] = useState('');
  const [appSlipStatus, setAppSlipStatus] = useState<string | null>(null);
  const [appCheckoutBusy, setAppCheckoutBusy] = useState(false);
  const [appCheckoutErr, setAppCheckoutErr] = useState<string | null>(null);
  const [appCheckoutSuccess, setAppCheckoutSuccess] = useState<CodeSubscriptionItem | null>(null);

  const visibleServices =
    catFilter === 'ALL'
      ? services
      : services.filter((s) => s.category === catFilter);

  const visibleRegistryApps = useMemo(
    () => filterVisibleRegistryApps(appsRegistry, isOwnerMode, appCatFilter),
    [appsRegistry, isOwnerMode, appCatFilter]
  );

  const teamTier: QuoteTeamTier =
    userCountSlider <= 10 ? 'small' : userCountSlider <= 30 ? 'medium' : 'large';

  const baseEstimate = estimateQuotePrice({
    systemType,
    dealModel,
    teamTier,
    addLineOa,
    addPromptPayPdf,
    addOnsiteTraining,
  });

  // Slider fine-tuning on top of base estimate
  const extraModulesCount = Math.max(0, moduleCountSlider - 3);
  const moduleAdjustmentMin =
    dealModel === 'ONE_TIME' ? extraModulesCount * 1200 : extraModulesCount * 250;
  const moduleAdjustmentMax =
    dealModel === 'ONE_TIME' ? extraModulesCount * 1800 : extraModulesCount * 400;
  const maAddonTotal = maMonthsSlider * 1500;

  const sliderEstimateMin = baseEstimate.minThb + moduleAdjustmentMin;
  const sliderEstimateMax = baseEstimate.maxThb + moduleAdjustmentMax;

  const sliderSummaryText = [
    baseEstimate.summaryText,
    `จำนวนผู้ใช้งาน: ${userCountSlider} คน · โมดูลปรับแต่ง: ${moduleCountSlider} โมดูล`,
    `ช่วงงบประเมินตามแถบเลื่อน: ฿${sliderEstimateMin.toLocaleString('th-TH')} – ฿${sliderEstimateMax.toLocaleString('th-TH')} (${baseEstimate.unitLabel})`,
    maMonthsSlider > 0
      ? `แพ็กเกจดูแล MA เพิ่มเติม: ${maMonthsSlider} เดือน (~฿${maAddonTotal.toLocaleString('th-TH')})`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const openAddForm = () => {
    setEditingId(null);
    setDraft(EMPTY_SERVICE_DRAFT);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (item: ServiceOfferItem) => {
    setEditingId(item.id);
    setDraft({
      title: item.title,
      category: item.category,
      summary: item.summary,
      deliverablesText: item.deliverables.join('\n'),
      oneTimePriceLabel: item.oneTimePriceLabel,
      monthlyPriceLabel: item.monthlyPriceLabel || '',
      demoType: item.demoType,
      externalUrl: item.externalUrl || '',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmitService = (e: FormEvent) => {
    e.preventDefault();
    const res = editingId
      ? onUpdateService(editingId, draft)
      : onAddService(draft);
    if (!res.ok) {
      setFormError(res.error || 'กรุณาตรวจสอบข้อมูลเว็บแอป/บริการ');
      return;
    }
    setFormError(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(EMPTY_SERVICE_DRAFT);
  };

  const handleCopyQuote = async () => {
    await copyToClipboardSafe(sliderSummaryText);
    setCopiedQuote(true);
    window.setTimeout(() => setCopiedQuote(false), 2400);
  };

  const handleInquireService = async (item: ServiceOfferItem) => {
    const inquiryMsg = isEn
      ? `Hi, I am interested in "${item.title}" (${item.oneTimePriceLabel}). Could you share details and pricing?`
      : `สวัสดีครับ สนใจสั่งทำระบบ / สอบถามราคา "${item.title}" (${item.oneTimePriceLabel}) ขอรายละเอียดเพิ่มเติมครับ`;
    await copyToClipboardSafe(inquiryMsg);
    setCopiedServiceId(item.id);
    window.setTimeout(() => {
      setCopiedServiceId((cur) => (cur === item.id ? null : cur));
    }, 3000);
  };

  const scrollToEstimator = (presetSystem?: QuoteSystemType) => {
    if (presetSystem) setSystemType(presetSystem);
    setEstimatorOpen(true);
    setEstimatorHighlight(true);
    window.setTimeout(() => setEstimatorHighlight(false), 1800);
    window.setTimeout(() => {
      document.getElementById('quote-estimator')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const openAppCheckoutModal = (app: AppRegistryItem) => {
    setCheckoutApp(app);
    const defaultPlan: 'MONTHLY' | 'YEARLY' | 'BUYOUT' =
      app.Pricing_Model === 'ซื้อขาด' && app.Buyout_Price > 0
        ? 'BUYOUT'
        : app.Yearly_Price > 0
          ? 'YEARLY'
          : app.Monthly_Price > 0
            ? 'MONTHLY'
            : 'BUYOUT';
    setCheckoutPlan(defaultPlan);
    setAppBuyerName('');
    setAppBuyerPhone('');
    setAppBuyerOrg('');
    setAppSlipDataUrl('');
    setAppSlipFileName('');
    setAppSlipStatus(null);
    setAppCheckoutErr(null);
    setAppCheckoutSuccess(null);
  };

  const activeAppPrice = checkoutApp
    ? checkoutPlan === 'BUYOUT'
      ? checkoutApp.Buyout_Price || checkoutApp.Yearly_Price || checkoutApp.Monthly_Price
      : checkoutPlan === 'YEARLY'
        ? checkoutApp.Yearly_Price || checkoutApp.Monthly_Price * 10
        : checkoutApp.Monthly_Price || Math.round(checkoutApp.Yearly_Price / 10)
    : 0;

  const activeAppQrPayload =
    checkoutApp && paymentProfile && activeAppPrice > 0
      ? buildPromptPayPayload(paymentProfile.promptPayId, activeAppPrice) ?? ''
      : '';

  const handleAppSlipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAppSlipStatus('กำลังบีบอัดรูปสลิปอัตโนมัติ...');
    const res = await compressImageFile(file);
    if (!res.ok || !res.dataUrl) {
      setAppCheckoutErr(res.error || 'ไม่สามารถอ่านรูปสลิปได้');
      setAppSlipStatus(null);
      return;
    }
    setAppSlipDataUrl(res.dataUrl);
    setAppSlipFileName(file.name);
    setAppSlipStatus(res.summaryText);
    setAppCheckoutErr(null);
  };

  const handleSubmitAppCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (!checkoutApp || !onSubmitSubscription) return;
    setAppCheckoutBusy(true);
    setAppCheckoutErr(null);
    const cycle: SubscriptionBillingCycle =
      checkoutPlan === 'MONTHLY' ? 'MONTHLY' : 'YEARLY';
    const planLabel =
      checkoutPlan === 'BUYOUT'
        ? `${checkoutApp.Title} (ซื้อขาด Source Code)`
        : checkoutApp.Title;

    const res = await onSubmitSubscription({
      productId: checkoutApp.App_ID,
      productName: planLabel,
      billingCycle: cycle,
      priceThb: activeAppPrice,
      customerName: appBuyerName,
      customerPhone: appBuyerPhone,
      customerOrgOrDomain: appBuyerOrg || checkoutApp.Live_URL,
      note:
        checkoutPlan === 'BUYOUT'
          ? `สั่งซื้อขาดซอร์สโค้ดจาก Apps_Registry (${checkoutApp.App_ID})`
          : `เช่าใช้งานจาก Apps_Registry (${checkoutApp.App_ID})`,
      slipDataUrl: appSlipDataUrl,
      slipFileName: appSlipFileName,
    });
    setAppCheckoutBusy(false);
    if (!res.ok || !res.created) {
      setAppCheckoutErr(res.error || 'ไม่สามารถส่งคำขอได้ กรุณาตรวจสอบข้อมูลและแนบสลิป');
      return;
    }
    setAppCheckoutSuccess(res.created);
  };

  const handleOpenEstimatorPrelimQuote = () => {
    const sysLabels: Record<QuoteSystemType, string> = {
      facility: 'ระบบแจ้งซ่อมอาคาร, PM และคลังอะไหล่',
      pos_billing: 'เว็บแอปขายหน้าร้าน รับเงิน และใบเสร็จ',
      inventory: 'ระบบสต็อกสินค้า / เบิกจ่ายอะไหล่',
      setup_ma: 'บริการเซ็ทอัพ / ปรับปรุง / ซ่อมบำรุงระบบเดิม',
    };
    const features: string[] = [
      `รองรับทีมผู้ใช้งานประมาณ ${userCountSlider} คน`,
      `ปรับแต่งโมดูลและหน้าจอใช้งาน ${moduleCountSlider} โมดูลหลัก`,
      ...(addLineOa ? ['เชื่อมต่อแจ้งเตือนสถานะผ่าน LINE OA'] : []),
      ...(addPromptPayPdf ? ['ระบบสร้าง QR พร้อมเพย์และพิมพ์เอกสาร PDF A4'] : []),
      ...(addOnsiteTraining ? ['บริการอบรมและเซ็ทอัพหน้างาน'] : []),
      ...(maMonthsSlider > 0
        ? [`แพ็กเกจดูแลระบบหลังส่งมอบ MA ${maMonthsSlider} เดือน (~฿${maAddonTotal.toLocaleString('th-TH')})`]
        : []),
    ];

    setActivePrelimPkg({
      id: `est-${systemType}`,
      name: `${sysLabels[systemType]} (${dealModel === 'ONE_TIME' ? 'ขายขาดซอร์สโค้ด' : 'ดูแลรายเดือน SaaS'})`,
      subtitle: `ประเมินจากแถบเลื่อนตัวช่วย: ${userCountSlider} ผู้ใช้งาน · ${moduleCountSlider} โมดูล`,
      priceRangeDisplay: `฿${sliderEstimateMin.toLocaleString('th-TH')} – ฿${sliderEstimateMax.toLocaleString('th-TH')}`,
      priceUnit: baseEstimate.unitLabel,
      estimatedBasePriceThb: dealModel === 'ONE_TIME' ? sliderEstimateMin : baseEstimate.setupFeeThb,
      estimatedMonthlyThb: dealModel === 'MONTHLY_SAAS' ? sliderEstimateMin : maMonthsSlider > 0 ? 1500 : 0,
      features,
      initialNote: `ประเมินเบื้องต้นผ่านแถบเลื่อน (${userCountSlider} คน / ${moduleCountSlider} โมดูล / MA ${maMonthsSlider} เดือน)`,
    });
  };

  return (
    <section
      id="services"
      data-testid="services-showcase-section"
      className="bg-slate-50 border-y border-slate-200 py-16 sm:py-20"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Section Header + Category Filter + Owner Add Button */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-blue-800 mb-2">
              {isEn
                ? '04. Systems & Pricing · Live Apps, Onboarding & MA'
                : '04. ระบบ & ราคา · แอปพร้อมใช้งานจริง ค่าบริการติดตั้ง & ดูแลระบบ'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance">
              {isEn
                ? 'Live Apps, Onboarding & Maintenance Services'
                : 'ศูนย์รวมแอปพร้อมใช้งาน ค่าบริการติดตั้ง & ดูแลระบบ'}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
              {isEn
                ? 'Try live production apps, review transparent Onboarding & MA service fees, estimate your budget, or check active subscription status.'
                : 'ทดลองใช้งานแอปจริงที่เปิดใช้งานอยู่ ดูค่าบริการติดตั้งและดูแลระบบ (Onboarding & MA) ประเมินงบประมาณเบื้องต้น หรือเช็กวันหมดอายุเช่าระบบได้ทันที'}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
              <a
                href="#apps-registry-showcase"
                className="px-3 py-1.5 font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
              >
                {isEn ? 'Live Apps' : 'แอปพร้อมใช้งานจริง (Live Apps)'}
              </a>
              <a
                href="#onboarding-ma-section"
                className="px-3 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
              >
                {isEn ? 'Onboarding & MA' : 'ค่าบริการติดตั้ง & ดูแลระบบ (Onboarding & MA)'}
              </a>
              <a
                href="#bottom-tools-bar"
                className="px-3 py-1.5 font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                {isEn ? 'Budget Estimator & Tools' : 'ตัวช่วยประเมินงบ & เครื่องมือ'}
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="กรองหมวดบริการ"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/75 rounded-lg"
            >
              {(
                [
                  { id: 'ALL', label: `ทั้งหมด (${services.length})` },
                  ...SERVICE_CATEGORIES.map((c) => ({ id: c, label: c })),
                ] as const
              ).map((item) => {
                const active = catFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCatFilter(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-navy-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {isOwnerMode && (
              <button
                type="button"
                data-testid="add-service-btn"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0 no-print"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>เพิ่มแอป / บริการ</span>
              </button>
            )}
          </div>
        </div>

        {/* ================================================================
            DYNAMIC APPS REGISTRY SHOWCASE (Apps_Registry)
            ================================================================ */}
        {appsRegistry.length > 0 && (
          <div
            id="apps-registry-showcase"
            data-testid="apps-registry-public-section"
            className="space-y-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
          >
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apps Registry · ศูนย์รวมเว็บแอปพร้อมใช้งานทุกหมวดหมู่</span>
                </div>
                <h3 className="font-display text-lg sm:text-xl font-bold text-navy-900 mt-1">
                  เว็บแอปที่เปิดใช้งานจริง (รองรับเปิดใช้งาน ซื้อขาด และเช่ารายเดือน-รายปี)
                </h3>
              </div>

              <div
                role="group"
                aria-label="กรองหมวดหมู่แอป"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(['ALL', ...APP_REGISTRY_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAppCatFilter(cat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      appCatFilter === cat
                        ? 'bg-white text-navy-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    {cat === 'ALL' ? 'ทุกหมวดหมู่' : cat}
                  </button>
                ))}
              </div>
            </div>

            {visibleRegistryApps.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                ยังไม่มีแอปสาธารณะในหมวดหมู่นี้
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {visibleRegistryApps.map((app) => {
                  const isHiddenOrWip =
                    app.Visibility === 'เฉพาะ Owner Mode' ||
                    app.Badge_Text.trim().toLowerCase() === 'in progress';
                  const resolvedAppUrl =
                    app.App_ID === 'APP-GALAXY-PM'
                      ? staffAppUrl
                      : app.Live_URL;

                  return (
                    <article
                      key={app.App_ID}
                      data-testid={`registry-app-card-${app.App_ID}`}
                      className="bg-slate-50/70 border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-navy-900 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-blue-800">{app.Category}</span>
                          <span
                            className={`font-semibold ${
                              isHiddenOrWip ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {app.Badge_Text}
                            {app.Visibility === 'เฉพาะ Owner Mode' ? ' (Owner Only)' : ''}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-display text-base font-bold text-navy-900 leading-snug">
                            {app.Title}
                          </h4>
                          <p className="font-mono text-[11px] text-slate-500 mt-0.5 truncate">
                            {resolvedAppUrl || 'ยังไม่ได้ตั้งค่า URL เปิดใช้งาน'}
                          </p>
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">{app.Description}</p>
                      </div>

                      <div className="pt-3 border-t border-slate-200 space-y-2.5">
                        <div className="text-xs font-mono text-navy-900 tabular-nums space-y-0.5">
                          {app.Pricing_Model === 'ฟรี' ? (
                            <p className="font-bold text-emerald-700">ใช้งานฟรี (Free Access)</p>
                          ) : (
                            <>
                              {app.Monthly_Price > 0 && (
                                <p>
                                  เช่ารายเดือน:{' '}
                                  <strong>฿{app.Monthly_Price.toLocaleString('th-TH')}/เดือน</strong>
                                  {app.Yearly_Price > 0 && (
                                    <span className="text-slate-600">
                                      {' '}
                                      · รายปี ฿{app.Yearly_Price.toLocaleString('th-TH')}
                                    </span>
                                  )}
                                </p>
                              )}
                              {app.Buyout_Price > 0 && (
                                <p className="text-blue-800 font-semibold">
                                  ซื้อขาดซอร์สโค้ด: ฿{app.Buyout_Price.toLocaleString('th-TH')}
                                </p>
                              )}
                            </>
                          )}
                        </div>

                        <div className="flex flex-col gap-2">
                          {resolvedAppUrl ? (
                            <a
                              href={resolvedAppUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>เปิดใช้งานแอป (แท็บใหม่)</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={onOpenFacilityDemo}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>เปิด Modal ตัวอย่างในเว็บ</span>
                            </button>
                          )}

                          {app.Pricing_Model !== 'ฟรี' && onSubmitSubscription && paymentProfile && (
                            <button
                              type="button"
                              data-testid={`registry-rent-btn-${app.App_ID}`}
                              onClick={() => openAppCheckoutModal(app)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                            >
                              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>ซื้อขาด / เช่าใช้งาน (รายเดือน-รายปี)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Owner-Only Inline Add/Edit Catalog Form */}
        {isOwnerMode && formOpen && (
          <form
            onSubmit={handleSubmitService}
            data-testid="service-editor-form"
            className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 no-print"
            noValidate
          >
            <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3">
              <h3 className="font-display text-base font-semibold text-navy-900">
                {editingId ? 'แก้ไขรายการเว็บแอป / บริการ' : 'เพิ่มเว็บแอปหรือบริการใหม่บนหน้าแรก'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className="text-xs font-medium text-slate-500 hover:text-navy-900"
              >
                ยกเลิก
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="svc-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ชื่อเว็บแอป / บริการ *
                </label>
                <input
                  id="svc-title"
                  type="text"
                  value={draft.title}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="เช่น เว็บแอปจองคิวและรับชำระเงินพร้อมเพย์"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="svc-category"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  หมวดหมู่ *
                </label>
                <select
                  id="svc-category"
                  value={draft.category}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      category: e.target.value as ServiceOfferCategory,
                    }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  {SERVICE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="svc-summary"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  คำอธิบายจุดเด่น *
                </label>
                <textarea
                  id="svc-summary"
                  rows={2}
                  value={draft.summary}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, summary: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="svc-deliverables"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  รายการที่ลูกค้าได้รับ (1 บรรทัดต่อ 1 ข้อ)
                </label>
                <textarea
                  id="svc-deliverables"
                  rows={3}
                  value={draft.deliverablesText}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, deliverablesText: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="svc-onetime-label"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ข้อความราคาหลัก (เช่น ขายขาด / ต่อครั้ง) *
                </label>
                <input
                  id="svc-onetime-label"
                  type="text"
                  value={draft.oneTimePriceLabel}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, oneTimePriceLabel: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="svc-monthly-label"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ข้อความราคารอง (เช่น รายเดือน / MA รายปี)
                </label>
                <input
                  id="svc-monthly-label"
                  type="text"
                  value={draft.monthlyPriceLabel || ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, monthlyPriceLabel: e.target.value }))
                  }
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="svc-demo-type"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  การทำงานของปุ่มหลักในการ์ด
                </label>
                <select
                  id="svc-demo-type"
                  value={draft.demoType}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      demoType: e.target.value as ServiceOfferDraft['demoType'],
                    }))
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="quote">เลื่อนไปแถบเลื่อนคำนวณราคา</option>
                  <option value="external_url">เปิดลิงก์เว็บแอปจริง (https://...)</option>
                  <option value="facility_demo">เปิดเดโมระบบงานช่างในหน้านี้</option>
                </select>
              </div>

              {draft.demoType === 'external_url' && (
                <div>
                  <label
                    htmlFor="svc-ext-url"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    ลิงก์เปิดแอป (https://...) *
                  </label>
                  <input
                    id="svc-ext-url"
                    type="url"
                    value={draft.externalUrl || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, externalUrl: e.target.value }))
                    }
                    placeholder="https://your-app.example.com"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {formError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
              >
                {editingId ? 'บันทึกการแก้ไข' : 'เพิ่มลงหน้าร้าน'}
              </button>
            </div>
          </form>
        )}

        {/* ZONE 1: ซื้อขาดซอร์สโค้ด & ระบบพร้อมติดตั้ง */}
        <div id="source-code-zone" className="space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'Zone 1 · One-Time Source Code & Custom Apps'
                : 'โซน 1 · ซื้อขาดซอร์สโค้ด & ระบบพร้อมติดตั้ง (Source Code & Setup)'}
            </p>
          </div>
        </div>

        {/* 2-Column App & Service Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleServices.map((item, idx) => (
            <article
              key={item.id}
              data-testid={`service-card-${item.id}`}
              className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-800">{item.category}</span>
                  </div>

                  {isOwnerMode && (
                    <div className="flex items-center gap-1 shrink-0 no-print">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        aria-label={`แก้ไข ${item.title}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-navy-900 hover:bg-slate-50"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteService(item.id)}
                        aria-label={`ลบ ${item.title}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <h3 className="font-display text-lg font-semibold text-navy-900 leading-snug">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                    {item.summary}
                  </p>
                </div>

                <ul className="space-y-2 pt-3 border-t border-slate-100 text-xs text-slate-700">
                  {item.deliverables.map((line) => (
                    <li key={line} className="flex items-start gap-2 leading-relaxed">
                      <Check
                        className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
                    {item.oneTimePriceLabel}
                  </p>
                  {item.monthlyPriceLabel && (
                    <p className="font-mono text-xs text-slate-500 mt-0.5 tabular-nums">
                      {item.monthlyPriceLabel}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2">
                    {item.demoType === 'facility_demo' ? (
                      <button
                        type="button"
                        onClick={onOpenFacilityDemo}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isEn ? 'Try Live Demo' : 'ทดลองเล่นเดโม'}</span>
                      </button>
                    ) : item.demoType === 'external_url' && item.externalUrl ? (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {isEn ? '▷ Try Live Demo' : '▷ ทดลองเล่นเดโม'}
                        </span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => scrollToEstimator('facility')}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isEn ? 'Slide to Estimate' : 'คำนวณราคาเบื้องต้น'}</span>
                      </button>
                    )}
                  </div>

                  <a
                    href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`service-inquire-btn-${item.id}`}
                    onClick={() => void handleInquireService(item)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
                  >
                    {copiedServiceId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    )}
                    <span>
                      {copiedServiceId === item.id
                        ? isEn
                          ? 'Inquiry copied · Opening LINE'
                          : 'คัดลอกข้อความแล้ว · เปิด LINE'
                        : isEn
                          ? 'Order System / Request Quote (LINE)'
                          : 'สนใจสั่งทำระบบ / สอบถามราคา'}
                    </span>
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* ================================================================
            ONBOARDING & MA SERVICES (ค่าบริการติดตั้ง & ดูแลระบบ)
            ================================================================ */}
        <div
          id="onboarding-ma-section"
          data-testid="onboarding-custom-pricing-section"
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="max-w-2xl space-y-1.5">
              <p className="text-xs font-semibold text-blue-800">
                {isEn
                  ? 'Onboarding & Maintenance (MA)'
                  : 'ค่าบริการติดตั้ง & ดูแลระบบ (Onboarding & MA)'}
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 tracking-tight">
                {isEn
                  ? 'Installation, Data Migration, Custom Setup & MA Support'
                  : 'บริการติดตั้งระบบ ย้ายข้อมูล ปรับแต่งเฉพาะองค์กร และสัญญาดูแล MA'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {isEn
                  ? 'Choose only the onboarding, migration, or ongoing MA support your team needs—with instant A4 preliminary quotation.'
                  : 'เลือกเฉพาะบริการติดตั้ง ย้ายข้อมูล หรือดูแลระบบหลังส่งมอบ (MA) ตามขอบเขตจริง พร้อมออกใบเสนอราคาประเมินเบื้องต้น A4 ได้ทันที'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>
                  {isEn
                    ? `Consult on LINE (${profile.lineId})`
                    : `ปรึกษาขอบเขตทาง LINE (${profile.lineId})`}
                </span>
              </a>
            </div>
          </div>

          {/* Nationwide Online 100% vs BKK Onsite Coverage Strip */}
          <div
            data-testid="service-coverage-notice"
            className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div className="flex items-start gap-3">
              <Globe className="w-4 h-4 text-blue-800 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  {isEn
                    ? '100% Online Setup & Training Nationwide'
                    : 'ติดตั้งและอบรมการใช้งานผ่านระบบออนไลน์ 100% (ทั่วประเทศ)'}
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {isEn
                    ? 'Deploy on your account, connect LINE notifications, and train your team remotely nationwide.'
                    : 'ดำเนินการติดตั้งระบบบนบัญชีลูกค้า เชื่อมต่อแจ้งเตือน LINE และอบรมการใช้งานแบบออนไลน์ครบทุกขั้นตอนทั่วประเทศ'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 md:border-l md:border-slate-200 md:pl-5">
              <MapPin className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-navy-900">
                  {isEn
                    ? 'Onsite Survey & QR Tagging (Bangkok & Metro)'
                    : 'บริการเข้าสำรวจหน้างานและติดป้าย QR Code (กทม. และปริมณฑล)'}
                </p>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {isEn
                    ? 'Available for equipment survey, repair QR tagging, and onsite technician training (+฿2,500/day).'
                    : 'รองรับการเข้าสำรวจจุดติดตั้งเครื่องจักร ติดป้าย QR Code แจ้งซ่อม และเทรนนิ่งหน้างานเฉพาะพื้นที่ กทม. และปริมณฑล (+฿2,500/วัน)'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ONBOARDING_CUSTOM_SERVICES.map((svc) => (
              <div
                key={svc.id}
                data-testid={`onboarding-item-${svc.id}`}
                className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-mono text-xs font-semibold text-blue-800">
                      {svc.code}
                    </span>
                    <div className="text-right">
                      <p className="font-mono text-sm sm:text-base font-bold text-navy-900 tabular-nums whitespace-nowrap">
                        {isEn ? svc.priceDisplayEn : svc.priceDisplayTh}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {isEn ? svc.billingNoteEn : svc.billingNoteTh}
                      </p>
                    </div>
                  </div>
                  <h4 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                    {isEn ? svc.titleEn : svc.titleTh}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isEn ? svc.scopeEn : svc.scopeTh}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid={`onboarding-quote-btn-${svc.id}`}
                    onClick={() =>
                      setActivePrelimPkg(buildOnboardingQuotationContext(svc))
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 hover:text-navy-900 transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Request A4 Quote for This Service'
                        : 'ขอใบเสนอราคา A4 รายการนี้'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ================================================================
            BOTTOM TOOLS BAR (กล่องพับได้ประเมินงบ + เช็กวันหมดอายุ + ดาวน์โหลด Resume)
            ================================================================ */}
        <div id="bottom-tools-bar" data-testid="bottom-tools-bar" className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-blue-800 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  {isEn
                    ? 'Quick Tools · Budget Estimator, Customer Portal & Resume'
                    : 'เครื่องมือด่วน · ประเมินงบประมาณ เช็กวันหมดอายุเช่าระบบ และดาวน์โหลด Resume'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isEn
                    ? 'Open the collapsible budget slider, check active subscription expiry by phone number, or view/download the technical resume.'
                    : 'เปิดกล่องพับตัวช่วยประเมินงบประมาณ ตรวจสอบวันหมดอายุเช่าระบบด้วยเบอร์โทร หรือเปิดดู/ดาวน์โหลด Resume ฉบับเต็ม'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="toggle-budget-estimator-btn"
                aria-expanded={estimatorOpen}
                onClick={() => setEstimatorOpen((prev) => !prev)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isEn ? 'Budget Estimator' : 'ตัวช่วยประเมินงบประมาณ'}
                </span>
                {estimatorOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>

              {onOpenCustomerTracking && (
                <button
                  type="button"
                  data-testid="rental-open-customer-portal-btn"
                  onClick={() => onOpenCustomerTracking('')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <PackageSearch className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                  <span>{isEn ? 'Check Subscription Expiry' : 'เช็กวันหมดอายุเช่าระบบ'}</span>
                </button>
              )}

              {onOpenResume && (
                <button
                  type="button"
                  data-testid="services-download-resume-btn"
                  onClick={onOpenResume}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                  <span>{isEn ? 'Download Resume' : 'ดาวน์โหลด Resume'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Interactive Slider Quote Estimator */}
          {estimatorOpen && (
            <div
              id="quote-estimator"
              data-testid="quote-estimator"
              className={`bg-white rounded-xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start transition-all duration-300 ${
                estimatorHighlight
                  ? 'border-2 border-blue-700 ring-4 ring-blue-100'
                  : 'border border-slate-200'
              }`}
            >
          <div className="lg:col-span-7 space-y-5">
            <div className="flex items-start gap-2.5">
              <Calculator
                className="w-5 h-5 text-blue-800 mt-0.5 shrink-0"
                aria-hidden="true"
              />
              <div>
                <h3 className="font-display text-lg font-semibold text-navy-900">
                  {isEn
                    ? 'Interactive Budget Estimator (Sliders)'
                    : 'แถบเลื่อนตัวช่วยประเมินงบประมาณเบื้องต้น'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  เลื่อนแถบปรับขนาดทีม จำนวนโมดูล และระยะดูแล MA เพื่อดูช่วงงบประมาณแบบเรียลไทม์ พร้อมกดออกใบเสนอราคา A4 ได้ทันที
                </p>
              </div>
            </div>

            {/* Row 1: System Type + Deal Model */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="est-system"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  1. ประเภทระบบหรือบริการ
                </label>
                <select
                  id="est-system"
                  value={systemType}
                  onChange={(e) => setSystemType(e.target.value as QuoteSystemType)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="facility">ระบบแจ้งซ่อมอาคาร, PM และคลังอะไหล่</option>
                  <option value="pos_billing">เว็บแอปขายหน้าร้าน รับเงิน และใบเสร็จ</option>
                  <option value="inventory">ระบบสต็อกสินค้า / เบิกจ่ายอะไหล่</option>
                  <option value="setup_ma">บริการเซ็ทอัพ / ปรับปรุง / ซ่อมบำรุงระบบเดิม</option>
                </select>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">
                  2. รูปแบบการถือครองระบบ
                </p>
                <div
                  role="group"
                  aria-label="รูปแบบดีล"
                  className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    data-testid="est-deal-onetime"
                    aria-pressed={dealModel === 'ONE_TIME'}
                    onClick={() => setDealModel('ONE_TIME')}
                    className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      dealModel === 'ONE_TIME'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    ขายขาดซอร์สโค้ด
                  </button>
                  <button
                    type="button"
                    data-testid="est-deal-monthly"
                    aria-pressed={dealModel === 'MONTHLY_SAAS'}
                    onClick={() => setDealModel('MONTHLY_SAAS')}
                    className={`px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      dealModel === 'MONTHLY_SAAS'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    ดูแลรายเดือน SaaS
                  </button>
                </div>
              </div>
            </div>

            {/* Interactive Range Sliders */}
            <div className="space-y-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
              {/* Slider 1: Users */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="est-slider-users" className="font-semibold text-slate-700">
                    3. ขนาดทีมผู้ใช้งาน (เลื่อนปรับจำนวนคน)
                  </label>
                  <span className="font-mono font-bold text-navy-900 tabular-nums">
                    {userCountSlider} คน ({teamTier === 'small' ? 'ทีมเล็ก' : teamTier === 'medium' ? 'องค์กรกลาง' : 'หลายสาขา'})
                  </span>
                </div>
                <input
                  id="est-slider-users"
                  data-testid="est-slider-users"
                  type="range"
                  min={1}
                  max={60}
                  step={1}
                  value={userCountSlider}
                  onChange={(e) => setUserCountSlider(Number(e.target.value))}
                  className="w-full accent-navy-900 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>1 คน</span>
                  <span>10 คน</span>
                  <span>30 คน</span>
                  <span>60+ คน</span>
                </div>
              </div>

              {/* Slider 2: Modules */}
              <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="est-slider-modules" className="font-semibold text-slate-700">
                    4. จำนวนโมดูล / หน้าจอใช้งานที่ต้องการ
                  </label>
                  <span className="font-mono font-bold text-blue-800 tabular-nums">
                    {moduleCountSlider} โมดูล
                  </span>
                </div>
                <input
                  id="est-slider-modules"
                  data-testid="est-slider-modules"
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={moduleCountSlider}
                  onChange={(e) => setModuleCountSlider(Number(e.target.value))}
                  className="w-full accent-blue-700 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>1 (พื้นฐาน)</span>
                  <span>4 (มาตรฐาน)</span>
                  <span>8 (ครบวงจร)</span>
                  <span>12 (องค์กรใหญ่)</span>
                </div>
              </div>

              {/* Slider 3: MA Support Months */}
              <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="est-slider-ma" className="font-semibold text-slate-700">
                    5. สัญญาดูแลระบบ MA หลังส่งมอบ (ไม่บังคับ)
                  </label>
                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                    {maMonthsSlider === 0
                      ? 'ยังไม่พ่วง MA'
                      : `${maMonthsSlider} เดือน (+฿${maAddonTotal.toLocaleString('th-TH')})`}
                  </span>
                </div>
                <input
                  id="est-slider-ma"
                  data-testid="est-slider-ma"
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={maMonthsSlider}
                  onChange={(e) => setMaMonthsSlider(Number(e.target.value))}
                  className="w-full accent-emerald-700 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-slate-400">
                  <span>0 เดือน</span>
                  <span>3 เดือน</span>
                  <span>6 เดือน</span>
                  <span>12 เดือน</span>
                </div>
              </div>
            </div>

            {/* Extra Feature Checkboxes */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">
                6. ออปชันเสริมที่ต้องการ (เลือกได้หลายข้อ)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={addLineOa}
                    onChange={(e) => setAddLineOa(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-navy-900"
                  />
                  <span className="text-slate-700">แจ้งเตือน LINE OA</span>
                </label>

                <label className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={addPromptPayPdf}
                    onChange={(e) => setAddPromptPayPdf(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-navy-900"
                  />
                  <span className="text-slate-700">QR พร้อมเพย์ &amp; PDF</span>
                </label>

                <label className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2.5 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={addOnsiteTraining}
                    onChange={(e) => setAddOnsiteTraining(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-navy-900"
                  />
                  <span className="text-slate-700">อบรมเซ็ทอัพหน้างาน</span>
                </label>
              </div>
            </div>
          </div>

          {/* Right: Live Price Result + Print A4 Quotation + Copy for LINE */}
          <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
            <p className="text-xs font-semibold text-slate-500">
              งบประมาณประเมินเบื้องต้น ({baseEstimate.unitLabel})
            </p>
            <p
              data-testid="quote-estimate-range"
              className="font-mono text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
            >
              ฿{sliderEstimateMin.toLocaleString('th-TH')} – ฿
              {sliderEstimateMax.toLocaleString('th-TH')}
            </p>
            <div className="space-y-1 text-xs text-slate-600 font-mono tabular-nums">
              {baseEstimate.setupFeeThb > 0 && (
                <p>
                  ค่าติดตั้งเซ็ทอัพเริ่มต้นประมาณ ฿
                  {baseEstimate.setupFeeThb.toLocaleString('th-TH')} (จ่ายครั้งเดียว)
                </p>
              )}
              {maMonthsSlider > 0 && (
                <p className="text-emerald-800">
                  + MA ดูแลระบบ {maMonthsSlider} เดือน: ฿{maAddonTotal.toLocaleString('th-TH')}
                </p>
              )}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed border-t border-slate-200 pt-3">
              ราคาจริงปรับตามขอบเขตงานและจำนวนรายงานที่ต้องการ สามารถออกใบเสนอราคาประเมินเบื้องต้น (A4) หรือคัดลอกสรุปส่งทาง LINE ได้ทันทีครับ
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                data-testid="estimator-open-prelim-qt-btn"
                onClick={handleOpenEstimatorPrelimQuote}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ออกใบเสนอราคาเบื้องต้น A4 จากยอดนี้</span>
              </button>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  data-testid="copy-quote-line-btn"
                  onClick={handleCopyQuote}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                >
                  {copiedQuote ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-blue-300" aria-hidden="true" />
                      <span>คัดลอกสรุปแล้ว</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>คัดลอกสรุปส่ง LINE</span>
                    </>
                  )}
                </button>

                <a
                  href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
                >
                  <span>เปิด LINE ({profile.lineId})</span>
                </a>
              </div>
            </div>
          </div>
            </div>
          )}
        </div>
      </div>

      {/* 2-Step Preliminary Quotation A4 Modal */}
      {activePrelimPkg && (
        <PreliminaryQuotationModal
          pkg={activePrelimPkg}
          profile={profile}
          onSaveLeadQuotation={(input) => {
            if (onSaveLeadQuotation) {
              return onSaveLeadQuotation(input);
            }
            const today = new Date().toISOString().slice(0, 10);
            return {
              ok: true,
              created: {
                id: `qt-lead-${Date.now()}`,
                docNumber: input.docNumber || `QT-EST-${today.replaceAll('-', '')}-001`,
                createdDate: today,
                validDays: 15,
                clientName: input.clientName,
                clientContact: input.clientContact,
                projectTitle: input.packageName,
                scopeSummary: input.scopeItems.join(', '),
                oneTimePriceThb: input.estimatedBasePriceThb,
                monthlyFeeThb: input.estimatedMonthlyThb,
                monthlySetupFeeThb: 0,
                optionFocus: 'BOTH',
                status: 'DRAFT',
                notes: input.customerNote,
                stage: 'LEAD',
                priceRangeDisplay: input.priceRangeDisplay,
                selectedAddons: input.selectedAddons,
              },
            };
          }}
          onClose={() => setActivePrelimPkg(null)}
        />
      )}

      {/* Apps_Registry PromptPay QR & Slip Checkout Modal */}
      {checkoutApp && paymentProfile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="registry-checkout-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-xs p-4 overflow-y-auto no-print"
        >
          <div className="w-full max-w-xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 bg-navy-900 text-white flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono text-blue-300">
                  {checkoutApp.App_ID} · Apps_Registry Checkout
                </p>
                <h3 id="registry-checkout-title" className="font-display text-base font-bold">
                  {checkoutApp.Title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutApp(null)}
                aria-label="ปิดหน้าต่างสั่งซื้อ/เช่าแอป"
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {appCheckoutSuccess ? (
              <div className="p-6 space-y-4 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-base font-bold text-navy-900">
                    บันทึกคำขอและสลิปเรียบร้อยแล้ว ({appCheckoutSuccess.subNo})
                  </p>
                  <p className="text-xs text-slate-600">
                    รายการถูกส่งเข้าแท็บ Subscriptions ของระบบหลังบ้านแล้ว เจ้าของระบบจะตรวจสอบสลิปและเปิดสิทธิ์ใช้งานให้ทันที
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {onOpenCustomerTracking && (
                    <button
                      type="button"
                      onClick={() => {
                        const phone = appBuyerPhone;
                        setCheckoutApp(null);
                        onOpenCustomerTracking(phone);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
                    >
                      ไปหน้าเช็กสถานะด้วยเบอร์โทร
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setCheckoutApp(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    ปิดหน้าต่าง
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitAppCheckout}
                className="p-5 overflow-y-auto space-y-4 text-xs"
              >
                {/* Plan Selector */}
                <div className="grid grid-cols-3 gap-2">
                  {checkoutApp.Monthly_Price > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckoutPlan('MONTHLY')}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        checkoutPlan === 'MONTHLY'
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      <p className="text-[11px] opacity-80">เช่ารายเดือน (30 วัน)</p>
                      <p className="font-mono font-bold tabular-nums mt-0.5">
                        ฿{checkoutApp.Monthly_Price.toLocaleString('th-TH')}
                      </p>
                    </button>
                  )}
                  {checkoutApp.Yearly_Price > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckoutPlan('YEARLY')}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        checkoutPlan === 'YEARLY'
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      <p className="text-[11px] opacity-80">เช่ารายปี (365 วัน)</p>
                      <p className="font-mono font-bold tabular-nums mt-0.5">
                        ฿{checkoutApp.Yearly_Price.toLocaleString('th-TH')}
                      </p>
                    </button>
                  )}
                  {checkoutApp.Buyout_Price > 0 && (
                    <button
                      type="button"
                      onClick={() => setCheckoutPlan('BUYOUT')}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        checkoutPlan === 'BUYOUT'
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      <p className="text-[11px] opacity-80">ซื้อขาด Source Code</p>
                      <p className="font-mono font-bold tabular-nums mt-0.5">
                        ฿{checkoutApp.Buyout_Price.toLocaleString('th-TH')}
                      </p>
                    </button>
                  )}
                </div>

                {/* PromptPay QR */}
                {activeAppQrPayload && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-center gap-4">
                    <div className="p-2 bg-white border border-slate-200 rounded-lg shrink-0">
                      <QrCodeSvg
                        value={activeAppQrPayload}
                        size={120}
                        label={`PromptPay QR ${activeAppPrice} THB`}
                      />
                    </div>
                    <div className="space-y-1 text-center sm:text-left">
                      <p className="font-semibold text-navy-900">สแกนชำระผ่านพร้อมเพย์</p>
                      <p className="font-mono text-lg font-bold text-blue-800 tabular-nums">
                        ฿{activeAppPrice.toLocaleString('th-TH')}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        บัญชี: {paymentProfile.accountName} (
                        {formatPromptPayDisplay(paymentProfile.promptPayId)})
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ชื่อผู้สมัคร / ชื่อบริษัท *
                    </label>
                    <input
                      type="text"
                      required
                      value={appBuyerName}
                      onChange={(e) => setAppBuyerName(e.target.value)}
                      placeholder="เช่น คุณธนพล / บจก. เอ็นจิเนียริ่ง"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      เบอร์โทร (ใช้เช็กสถานะ 24 ชม.) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={appBuyerPhone}
                      onChange={(e) => setAppBuyerPhone(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      โดเมนหรือชื่อหน่วยงานที่ต้องการติดตั้ง
                    </label>
                    <input
                      type="text"
                      value={appBuyerOrg}
                      onChange={(e) => setAppBuyerOrg(e.target.value)}
                      placeholder="เช่น คอนโดเดอะปาร์ค หรือ myshop.pages.dev"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {/* Compressed Slip Upload */}
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700">
                    แนบสลิปโอนเงิน (บีบอัดขนาดอัตโนมัติ) *
                  </label>
                  <label className="flex items-center justify-center gap-2 px-4 py-3 border border-dashed border-slate-300 rounded-xl cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span className="font-medium text-slate-700">
                      {appSlipFileName ? `เปลี่ยนรูปสลิป (${appSlipFileName})` : 'เลือกรูปสลิปโอนเงิน'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAppSlipUpload}
                      className="sr-only"
                    />
                  </label>
                  {appSlipStatus && (
                    <p className="text-[11px] font-medium text-emerald-700">{appSlipStatus}</p>
                  )}
                </div>

                {appCheckoutErr && (
                  <p role="alert" className="text-xs font-semibold text-red-700">
                    {appCheckoutErr}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setCheckoutApp(null)}
                    className="px-4 py-2 font-semibold text-slate-600 hover:text-navy-900"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={appCheckoutBusy}
                    className="px-5 py-2 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg disabled:opacity-50"
                  >
                    {appCheckoutBusy ? 'กำลังบันทึก...' : 'ยืนยันส่งสลิป & สมัครใช้งาน'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
