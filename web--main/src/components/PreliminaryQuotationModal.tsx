import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileText,
  MessageCircle,
  Printer,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import {
  computeDatePlusDays,
  PreliminaryLeadInput,
  QuotationItem,
} from '../utils/ownerWorkspaceLogic';
import { getTodayIsoDate } from '../utils/saasControlLogic';
import {
  buildLeadIdempotencyKey,
  CampaignAttribution,
  CampaignBusinessVertical,
  formatAttributionTag,
  getBusinessVerticalLabel,
  LEAD_SUBMIT_COOLDOWN_MS,
  LeadOnboardingNeed,
  LeadTeamSizeBand,
  loadCampaignAttributionFromSession,
  recommendPackageFromLeadProfile,
  sanitizeLeadText,
  validateLeadFormSubmission,
} from '../utils/campaignFunnelLogic';
import { QrCodeSvg } from './QrCodeSvg';
import { emitAppToast } from '../contexts/ToastContext';

export interface PreliminaryPackageContext {
  id: string;
  name: string;
  subtitle: string;
  priceRangeDisplay: string;
  priceUnit: string;
  estimatedBasePriceThb: number;
  estimatedMonthlyThb: number;
  features: string[];
  initialNote?: string;
}

interface PreliminaryQuotationModalProps {
  pkg: PreliminaryPackageContext;
  profile: ProfileData;
  campaignAttribution?: CampaignAttribution | null;
  onSaveLeadQuotation: (
    input: PreliminaryLeadInput
  ) => { ok: boolean; created?: QuotationItem; error?: string };
  onClose: () => void;
}

const ADDON_ONSITE_QR = {
  id: 'addon-onsite-qr',
  label: 'บริการเข้าสำรวจหน้างานและติดป้าย QR Code พื้นที่ กทม./ปริมณฑล (+฿2,500/วัน)',
  shortLabel: 'เข้าสำรวจหน้างาน & ติดป้าย QR Code กทม./ปริมณฑล',
  priceLabel: '+฿2,500 / วัน',
  priceThb: 2500,
};

const ADDON_MA_CONTRACT = {
  id: 'addon-ma-monthly',
  label: 'พ่วงสัญญาดูแลระบบรายเดือน MA (เริ่มต้น ฿1,500/เดือน)',
  shortLabel: 'สัญญาดูแลระบบรายเดือน (MA Contract)',
  priceLabel: 'เริ่มต้น +฿1,500 / เดือน',
  monthlyThb: 1500,
};

function formatThaiDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const yearBe = Number(parts[0]) + 543;
  return `${parts[2]}/${parts[1]}/${yearBe}`;
}

function inferInitialVertical(
  pkg: PreliminaryPackageContext,
  attribution: CampaignAttribution | null
): CampaignBusinessVertical {
  if (attribution?.vertical) return attribution.vertical;
  const text = `${pkg.id} ${pkg.name} ${pkg.subtitle}`.toLowerCase();
  if (text.includes('obd2') || text.includes('auto') || text.includes('enterprise') || text.includes('รถ')) {
    return 'auto';
  }
  if (text.includes('pro') || text.includes('วิเคราะห์') || text.includes('diag')) {
    return 'general';
  }
  return 'building';
}

export function PreliminaryQuotationModal({
  pkg,
  profile,
  campaignAttribution,
  onSaveLeadQuotation,
  onClose,
}: PreliminaryQuotationModalProps) {
  const resolvedAttribution = useMemo(
    () => campaignAttribution ?? loadCampaignAttributionFromSession(),
    [campaignAttribution]
  );

  const [step, setStep] = useState<1 | 2>(1);
  const [clientName, setClientName] = useState('');
  const [clientContact, setClientContact] = useState('');

  // Phase 2 Lead Qualification Fields
  const [businessVertical, setBusinessVertical] = useState<CampaignBusinessVertical>(() =>
    inferInitialVertical(pkg, resolvedAttribution)
  );
  const [teamSizeBand, setTeamSizeBand] = useState<LeadTeamSizeBand>('6-15');
  const [wantFieldDiag, setWantFieldDiag] = useState<boolean>(() => {
    const lower = `${pkg.id} ${pkg.name}`.toLowerCase();
    return (
      resolvedAttribution?.plan === 'pro' ||
      resolvedAttribution?.plan === 'enterprise' ||
      resolvedAttribution?.demoShortcut === 'diag' ||
      lower.includes('pro') ||
      lower.includes('enterprise') ||
      lower.includes('วิเคราะห์')
    );
  });
  const [wantObd2, setWantObd2] = useState<boolean>(() => {
    const lower = `${pkg.id} ${pkg.name}`.toLowerCase();
    return (
      resolvedAttribution?.vertical === 'auto' ||
      resolvedAttribution?.plan === 'enterprise' ||
      resolvedAttribution?.demoShortcut === 'obd2' ||
      lower.includes('enterprise') ||
      lower.includes('obd2')
    );
  });
  const [onboardingNeed, setOnboardingNeed] = useState<LeadOnboardingNeed>('STANDARD_REMOTE');
  const [addOnsiteQr, setAddOnsiteQr] = useState(false);
  const [addMaContract, setAddMaContract] = useState(false);
  const [customerNote, setCustomerNote] = useState(pkg.initialNote || '');
  const [pdpaConsent, setPdpaConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSubmittedAtMs, setLastSubmittedAtMs] = useState<number | null>(null);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);
  const [activeIdempotencyKey, setActiveIdempotencyKey] = useState<string>('');

  const [generatedDoc, setGeneratedDoc] = useState<QuotationItem | null>(null);
  const [sentToTech, setSentToTech] = useState(false);
  const [copiedLineMsg, setCopiedLineMsg] = useState(false);

  const todayIso = useMemo(() => getTodayIsoDate(), []);
  const expiryIso = useMemo(() => computeDatePlusDays(todayIso, 15), [todayIso]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!lastSubmittedAtMs) return;
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - lastSubmittedAtMs;
      const remain = Math.max(0, Math.ceil((LEAD_SUBMIT_COOLDOWN_MS - elapsed) / 1000));
      setCooldownRemainingSec(remain);
      if (remain === 0) window.clearInterval(tick);
    }, 500);
    return () => window.clearInterval(tick);
  }, [lastSubmittedAtMs]);

  const recommendation = useMemo(
    () =>
      recommendPackageFromLeadProfile({
        businessVertical,
        teamSizeBand,
        wantFieldDiag,
        wantObd2,
        onboardingNeed,
      }),
    [businessVertical, teamSizeBand, wantFieldDiag, wantObd2, onboardingNeed]
  );

  const attributionSummary = useMemo(
    () => formatAttributionTag(resolvedAttribution),
    [resolvedAttribution]
  );

  const selectedAddons = useMemo(() => {
    const list: string[] = [];
    if (wantFieldDiag) list.push('โมดูลเสริม: วิเคราะห์ปัญหาหน้างาน (Field Diagnostics)');
    if (wantObd2) list.push('โมดูลเสริม: สแกน OBD2 ยานยนต์ & มอเตอร์ไซค์');
    if (onboardingNeed !== 'NONE') {
      list.push(`${recommendation.onboardingLabelTh} (${recommendation.onboardingPriceDisplayTh})`);
    }
    if (addOnsiteQr) list.push(`${ADDON_ONSITE_QR.shortLabel} (${ADDON_ONSITE_QR.priceLabel})`);
    if (addMaContract) list.push(`${ADDON_MA_CONTRACT.shortLabel} (${ADDON_MA_CONTRACT.priceLabel})`);
    return list;
  }, [
    wantFieldDiag,
    wantObd2,
    onboardingNeed,
    recommendation.onboardingLabelTh,
    recommendation.onboardingPriceDisplayTh,
    addOnsiteQr,
    addMaContract,
  ]);

  const combinedRangeDisplay = useMemo(() => {
    const parts: string[] = [
      `แพ็กเกจแนะนำ ${recommendation.tierName}: ฿${(Number(recommendation.monthlyPriceThb) || 0).toLocaleString('th-TH')}/เดือน (หรือ ฿${(Number(recommendation.yearlyPriceThb) || 0).toLocaleString('th-TH')}/ปี)`,
    ];
    if (onboardingNeed !== 'NONE') {
      parts.push(`+ Onboarding แยก: ${recommendation.onboardingPriceDisplayTh}`);
    }
    if (addOnsiteQr) parts.push('+ ฿2,500/วัน (หน้างาน กทม./ปริมณฑล)');
    if (addMaContract) parts.push('+ MA เริ่มต้น ฿1,500/เดือน');
    return parts.join(' ');
  }, [
    recommendation.tierName,
    recommendation.monthlyPriceThb,
    recommendation.yearlyPriceThb,
    recommendation.onboardingPriceDisplayTh,
    onboardingNeed,
    addOnsiteQr,
    addMaContract,
  ]);

  const estimatedBaseTotal =
    (pkg.estimatedBasePriceThb || recommendation.onboardingEstimatedThb) +
    (pkg.estimatedBasePriceThb > 0 ? recommendation.onboardingEstimatedThb : 0) +
    (addOnsiteQr ? ADDON_ONSITE_QR.priceThb : 0);
  const estimatedMonthlyTotal =
    (pkg.estimatedMonthlyThb > 0 ? pkg.estimatedMonthlyThb : recommendation.monthlyPriceThb) +
    (addMaContract ? ADDON_MA_CONTRACT.monthlyThb : 0);

  const lineContactUrl = `https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`;
  const qrContactValue =
    typeof window !== 'undefined' && window.location.origin
      ? `${window.location.origin}${window.location.pathname}`
      : lineContactUrl;

  const handleUnlockStep2 = (e: FormEvent) => {
    e.preventDefault();
    const nowMs = Date.now();
    const validation = validateLeadFormSubmission({
      clientName,
      clientContact,
      pdpaConsent,
      lastSubmittedAtMs,
      nowMs,
    });
    if (!validation.ok) {
      const msg = validation.error || 'กรุณาตรวจสอบข้อมูลให้ครบถ้วน';
      setFormError(msg);
      emitAppToast(msg, 'error');
      if (validation.remainingCooldownSec) {
        setCooldownRemainingSec(validation.remainingCooldownSec);
      }
      return;
    }

    const cleanName = sanitizeLeadText(clientName, 120);
    const cleanContact = sanitizeLeadText(clientContact, 120);
    const cleanNote = sanitizeLeadText(customerNote, 500);
    const idempotencyKey =
      activeIdempotencyKey ||
      buildLeadIdempotencyKey({
        clientContact: cleanContact,
        packageName: `${pkg.name}-${recommendation.tierId}`,
        vertical: businessVertical,
      });

    const res = onSaveLeadQuotation({
      docNumber: generatedDoc?.docNumber,
      clientName: cleanName,
      clientContact: cleanContact,
      packageName: `${pkg.name} (แนะนำ: ${recommendation.tierName})`,
      priceRangeDisplay: combinedRangeDisplay,
      estimatedBasePriceThb: estimatedBaseTotal,
      estimatedMonthlyThb: estimatedMonthlyTotal,
      scopeItems: pkg.features,
      selectedAddons,
      customerNote: cleanNote,
      confirmedByCustomer: false,
      idempotencyKey,
      pdpaConsentAt: new Date(nowMs).toISOString(),
      businessVertical: getBusinessVerticalLabel(businessVertical),
      teamSizeBand,
      recommendedTierId: recommendation.tierId,
      attributionSummary: attributionSummary || undefined,
    });

    if (!res.ok || !res.created) {
      const msg = res.error || 'ไม่สามารถสร้างใบเสนอราคาเบื้องต้นได้';
      setFormError(msg);
      emitAppToast(msg, 'error');
      return;
    }

    setFormError(null);
    setActiveIdempotencyKey(idempotencyKey);
    setLastSubmittedAtMs(nowMs);
    setCooldownRemainingSec(Math.ceil(LEAD_SUBMIT_COOLDOWN_MS / 1000));
    setGeneratedDoc(res.created);
    setStep(2);
    emitAppToast(`สร้างใบเสนอราคา A4 (${res.created.docNumber}) เรียบร้อยแล้ว`, 'success');
  };

  const handleConfirmSendToTech = () => {
    if (!generatedDoc || sentToTech) return;
    const cleanName = sanitizeLeadText(clientName, 120);
    const cleanContact = sanitizeLeadText(clientContact, 120);
    const cleanNote = sanitizeLeadText(customerNote, 500);

    const res = onSaveLeadQuotation({
      docNumber: generatedDoc.docNumber,
      clientName: cleanName,
      clientContact: cleanContact,
      packageName: `${pkg.name} (แนะนำ: ${recommendation.tierName})`,
      priceRangeDisplay: combinedRangeDisplay,
      estimatedBasePriceThb: estimatedBaseTotal,
      estimatedMonthlyThb: estimatedMonthlyTotal,
      scopeItems: pkg.features,
      selectedAddons,
      customerNote: cleanNote,
      confirmedByCustomer: true,
      idempotencyKey: activeIdempotencyKey || undefined,
      pdpaConsentAt: generatedDoc.pdpaConsentAt || new Date().toISOString(),
      businessVertical: getBusinessVerticalLabel(businessVertical),
      teamSizeBand,
      recommendedTierId: recommendation.tierId,
      attributionSummary: attributionSummary || undefined,
    });
    if (res.ok && res.created) {
      setGeneratedDoc(res.created);
      setSentToTech(true);
    }
  };

  const handleCopyAndOpenLine = async () => {
    const docNo = generatedDoc?.docNumber || `QT-EST-${todayIso.replaceAll('-', '')}-001`;
    const msg = [
      `สวัสดีครับ ขอสอบถามและยืนยันราคาใบเสนอราคาเบื้องต้นเลขที่ ${docNo}`,
      `แพ็กเกจแนะนำ: ${recommendation.tierName} (฿${(Number(recommendation.monthlyPriceThb) || 0).toLocaleString('th-TH')}/เดือน หรือ ฿${(Number(recommendation.yearlyPriceThb) || 0).toLocaleString('th-TH')}/ปี)`,
      `สายธุรกิจ: ${getBusinessVerticalLabel(businessVertical)} · ทีมงาน ${teamSizeBand} คน`,
      `บริการ Onboarding (แยกต่างหาก): ${recommendation.onboardingLabelTh} (${recommendation.onboardingPriceDisplayTh})`,
      `ผู้ติดต่อ/บริษัท: ${sanitizeLeadText(clientName, 120)} (${sanitizeLeadText(clientContact, 120)})`,
      attributionSummary ? `อ้างอิงแคมเปญ: ${attributionSummary}` : '',
      customerNote.trim() ? `ขอบเขตเพิ่มเติม: ${sanitizeLeadText(customerNote, 300)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(msg);
      }
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedLineMsg(true);
    window.setTimeout(() => setCopiedLineMsg(false), 3000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="prelim-qt-title"
      data-testid="preliminary-quotation-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/75 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Modal Top Bar (hidden on print) */}
        <div className="px-5 sm:px-6 py-4 bg-navy-900 text-white flex items-center justify-between gap-4 no-print shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-mono text-blue-300">
              {step === 1
                ? 'ขั้นตอนที่ 1 จาก 2 · ประเมินแพ็กเกจอัตโนมัติ & กรอกข้อมูลเพื่อปลดล็อกใบเสนอราคา A4'
                : `ขั้นตอนที่ 2 จาก 2 · ใบเสนอราคาประเมินเบื้องต้น (${generatedDoc?.docNumber || ''})`}
            </p>
            <h2 id="prelim-qt-title" className="font-display text-base sm:text-lg font-bold mt-0.5 truncate">
              {pkg.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างใบเสนอราคา"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: LEAD QUALIFICATION & PDPA CONSENT FORM */}
        {step === 1 && (
          <form
            onSubmit={handleUnlockStep2}
            data-testid="prelim-qt-step1-form"
            className="p-5 sm:p-6 overflow-y-auto space-y-5 no-print"
            noValidate
          >
            {/* Attribution notice if arrived from content campaign */}
            {attributionSummary && (
              <div
                data-testid="lead-attribution-banner"
                className="px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  ดึงบริบทจากลิงก์แคมเปญอัตโนมัติ (ไม่ต้องกรอกซ้ำ)
                </span>
                <span className="font-mono text-[11px] text-blue-800">{attributionSummary}</span>
              </div>
            )}

            {/* Live Automatic Package Recommendation (Separating Software Plan vs Onboarding) */}
            <div
              data-testid="lead-auto-recommendation-box"
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-blue-800">
                    แพ็กเกจที่ระบบแนะนำตามข้อมูลของคุณ · แยกค่าแพ็กเกจออกจาก Onboarding ชัดเจน
                  </p>
                  <p className="text-base font-bold text-navy-900">
                    {recommendation.tierName} — {recommendation.taglineTh}
                  </p>
                  <p className="text-xs text-slate-600">{recommendation.reasonTh}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200 text-xs">
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <p className="text-slate-500">สิทธิ์ซอฟต์แวร์ (รายเดือน)</p>
                  <p className="font-mono text-base font-bold text-navy-900 tabular-nums mt-0.5">
                    ฿{(Number(recommendation.monthlyPriceThb) || 0).toLocaleString('th-TH')} / เดือน
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <p className="text-slate-500">สิทธิ์ซอฟต์แวร์ (รายปี · ประหยัด 2 เดือน)</p>
                  <p className="font-mono text-base font-bold text-emerald-800 tabular-nums mt-0.5">
                    ฿{(Number(recommendation.yearlyPriceThb) || 0).toLocaleString('th-TH')} / ปี
                  </p>
                </div>
                <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                  <p className="text-slate-500">ค่า Onboarding / Custom (จ่ายแยก)</p>
                  <p className="font-mono text-sm font-bold text-blue-900 tabular-nums mt-0.5">
                    {recommendation.onboardingPriceDisplayTh}
                  </p>
                </div>
              </div>
            </div>

            {/* Lead Qualification Controls */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="lead-business-vertical"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ประเภทธุรกิจ / สายงานหลัก
                </label>
                <select
                  id="lead-business-vertical"
                  data-testid="lead-vertical-select"
                  value={businessVertical}
                  onChange={(e) => {
                    const next = e.target.value as CampaignBusinessVertical;
                    setBusinessVertical(next);
                    if (next === 'auto') setWantObd2(true);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="building">งานอาคาร / นิติบุคคล / MEP</option>
                  <option value="general">ทีมช่างบริการ &amp; ซ่อมบำรุงทั่วไป</option>
                  <option value="auto">อู่ซ่อม / ศูนย์บริการยานยนต์ &amp; ฟลีต</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="lead-team-size"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  จำนวนช่าง / ผู้ใช้งานโดยประมาณ
                </label>
                <select
                  id="lead-team-size"
                  data-testid="lead-team-size-select"
                  value={teamSizeBand}
                  onChange={(e) => setTeamSizeBand(e.target.value as LeadTeamSizeBand)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="1-5">1 – 5 คน (ทีมขนาดเล็ก / 1 สาขา)</option>
                  <option value="6-15">6 – 15 คน (ทีมช่างอาคาร / อู่มาตรฐาน)</option>
                  <option value="16-30">16 – 30 คน (หลายทีม / 1–2 สาขา)</option>
                  <option value="30+">มากกว่า 30 คน (หลายสาขา / ระดับองค์กร)</option>
                </select>
              </div>
            </div>

            {/* Add-ons & Onboarding Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">โมดูลเสริมหน้างานที่สนใจ</p>
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 hover:border-navy-900 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    data-testid="lead-want-field-diag"
                    checked={wantFieldDiag}
                    onChange={(e) => setWantFieldDiag(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                  />
                  <span className="text-slate-800">
                    โมดูลวิเคราะห์ปัญหาหน้างาน (รูปภาพ / จุดเช็ก / ส่งผลกลับใบงาน)
                  </span>
                </label>
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 hover:border-navy-900 cursor-pointer text-xs">
                  <input
                    type="checkbox"
                    data-testid="lead-want-obd2"
                    checked={wantObd2}
                    onChange={(e) => setWantObd2(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                  />
                  <span className="text-slate-800">
                    โมดูล OBD2 ยานยนต์ &amp; มอเตอร์ไซค์ (โค้ดไฟ MIL/DTC + ประวัติตามทะเบียน)
                  </span>
                </label>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="lead-onboarding-need"
                  className="block text-xs font-semibold text-slate-700"
                >
                  ความต้องการบริการติดตั้ง / ย้ายข้อมูล / ปรับแต่ง (แยกจากค่าแพ็กเกจ)
                </label>
                <select
                  id="lead-onboarding-need"
                  data-testid="lead-onboarding-select"
                  value={onboardingNeed}
                  onChange={(e) => setOnboardingNeed(e.target.value as LeadOnboardingNeed)}
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                >
                  <option value="NONE">ยังไม่ต้องการ (ใช้เฉพาะสิทธิ์ซอฟต์แวร์ก่อน)</option>
                  <option value="STANDARD_REMOTE">
                    ONB-01: ติดตั้งออนไลน์ + ตั้งสิทธิ์ + อบรม 1 ชม. (฿3,500–5,500)
                  </option>
                  <option value="MIGRATION_QR">
                    ONB-02: ย้ายข้อมูลเดิม + จัดทำป้าย QR Code (฿4,000–6,500)
                  </option>
                  <option value="CUSTOM_DEV">
                    ONB-03: ปรับแต่งฟีเจอร์ / เอกสารเฉพาะองค์กร (ประเมินตามขอบเขต)
                  </option>
                </select>

                <div className="space-y-1.5 pt-1">
                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="lead-addon-onsite"
                      checked={addOnsiteQr}
                      onChange={(e) => setAddOnsiteQr(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                    />
                    <span>{ADDON_ONSITE_QR.label}</span>
                  </label>
                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="lead-addon-ma"
                      checked={addMaContract}
                      onChange={(e) => setAddMaContract(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                    />
                    <span>{ADDON_MA_CONTRACT.label}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Required Contact Inputs */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <label
                  htmlFor="lead-client-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  ชื่อผู้ติดต่อ / ชื่อบริษัทหรือนิติบุคคล <span className="text-red-600">*</span>
                </label>
                <input
                  id="lead-client-name"
                  data-testid="lead-client-name-input"
                  type="text"
                  required
                  maxLength={120}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="เช่น คุณสมชาย / นิติบุคคลอาคารชุด เดอะสกาย"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label
                  htmlFor="lead-client-contact"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เบอร์โทรศัพท์ หรือ LINE ID <span className="text-red-600">*</span>
                </label>
                <input
                  id="lead-client-contact"
                  data-testid="lead-client-contact-input"
                  type="text"
                  required
                  maxLength={120}
                  value={clientContact}
                  onChange={(e) => setClientContact(e.target.value)}
                  placeholder="เช่น 089-123-4567 หรือ LINE: somchai99"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                />
              </div>
            </div>

            {/* Optional Scope Note */}
            <div>
              <label
                htmlFor="lead-scope-note"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                หมายเหตุ / ขอบเขตงานคร่าวๆ (ไม่บังคับ)
              </label>
              <textarea
                id="lead-scope-note"
                rows={2}
                maxLength={500}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="เช่น คอนโด 2 อาคาร ต้องการเริ่มทดลองใช้งานต้นเดือนหน้า..."
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            {/* Mandatory PDPA Consent Checkbox */}
            <label
              data-testid="lead-pdpa-consent-box"
              className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
            >
              <input
                type="checkbox"
                data-testid="lead-pdpa-consent-checkbox"
                checked={pdpaConsent}
                onChange={(e) => setPdpaConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <strong className="text-navy-900 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>ยืนยันความยินยอมตาม พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA) *</span>
                </strong>{' '}
                ข้าพเจ้ายินยอมให้ใช้ชื่อและช่องทางติดต่อข้างต้นเฉพาะเพื่อจัดทำใบเสนอราคาเบื้องต้นและติดต่อประสานงานตามคำขอนี้เท่านั้น โดยไม่เผยแพร่แก่บุคคลภายนอก
              </span>
            </label>

            {formError && (
              <p
                role="alert"
                data-testid="prelim-qt-form-error"
                className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
              >
                {formError}
              </p>
            )}

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">
                แพ็กเกจแนะนำ:{' '}
                <strong className="font-mono text-navy-900 tabular-nums">
                  {recommendation.tierName} (฿{(Number(recommendation.monthlyPriceThb) || 0).toLocaleString('th-TH')}/เดือน)
                </strong>
                {onboardingNeed !== 'NONE' && (
                  <span className="text-blue-800">
                    {' '}
                    + Onboarding {recommendation.onboardingPriceDisplayTh}
                  </span>
                )}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-600 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="prelim-qt-generate-btn"
                  disabled={cooldownRemainingSec > 0}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {cooldownRemainingSec > 0
                      ? `รอ ${cooldownRemainingSec} วินาที...`
                      : 'สร้างใบเสนอราคาเบื้องต้น (A4)'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: A4 PRINTABLE PRELIMINARY QUOTATION */}
        {step === 2 && generatedDoc && (
          <>
            <div className="p-5 sm:p-8 overflow-y-auto flex-1 bg-slate-100/70">
              <div
                data-testid="prelim-qt-a4-preview"
                className="printable-document bg-white border border-slate-300 rounded-lg p-6 sm:p-10 max-w-[794px] mx-auto text-slate-900 space-y-6 shadow-xs"
              >
                {/* A4 Document Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-navy-900">
                  <div className="space-y-1">
                    <p className="text-xs font-mono font-bold text-blue-800 uppercase tracking-wide">
                      PRELIMINARY QUOTATION · เอกสารประเมินราคาเบื้องต้น
                    </p>
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900">
                      ใบเสนอราคาประเมินเบื้องต้น (Preliminary Quotation)
                    </h3>
                    <p className="text-xs text-slate-600">
                      ผู้ให้บริการ: <strong>{profile.fullName}</strong> · โทร {profile.phoneDisplay} · LINE: {profile.lineId}
                    </p>
                  </div>

                  <div className="sm:text-right text-xs space-y-1 font-mono bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 shrink-0 tabular-nums">
                    <p>
                      <span className="text-slate-500">เลขที่เอกสาร:</span>{' '}
                      <strong className="text-navy-900">{generatedDoc.docNumber}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">วันที่ออกเอกสาร:</span>{' '}
                      <strong className="text-navy-900">{formatThaiDate(todayIso)}</strong>
                    </p>
                    <p>
                      <span className="text-slate-500">วันหมดอายุ (+15 วัน):</span>{' '}
                      <strong className="text-blue-800">{formatThaiDate(expiryIso)}</strong>
                    </p>
                  </div>
                </div>

                {/* Client & Qualification Information */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
                  <div>
                    <p className="text-slate-500 font-semibold">เรียน / ชื่อลูกค้าหรือนิติบุคคล</p>
                    <p className="text-sm font-bold text-navy-900 mt-0.5">{generatedDoc.clientName}</p>
                    <p className="text-slate-600 mt-1">
                      สายงาน: {getBusinessVerticalLabel(businessVertical)} · ทีมงาน {teamSizeBand} คน
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-semibold">ข้อมูลติดต่อกลับ (เบอร์โทร / LINE)</p>
                    <p className="text-sm font-mono font-semibold text-navy-900 mt-0.5">
                      {generatedDoc.clientContact}
                    </p>
                    {attributionSummary && (
                      <p className="text-[11px] font-mono text-slate-500 mt-1">
                        ที่มา: {attributionSummary}
                      </p>
                    )}
                  </div>
                </div>

                {/* Scope & Separated Software vs Onboarding Pricing Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-navy-900 text-white">
                        <th className="py-2.5 px-3 text-left font-semibold w-10">#</th>
                        <th className="py-2.5 px-3 text-left font-semibold">
                          รายการแพ็กเกจ &amp; ขอบเขตงาน (แยกค่าแพ็กเกจและ Onboarding ชัดเจน)
                        </th>
                        <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                          ยอดประเมินเบื้องต้น
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b border-slate-200 align-top">
                        <td className="py-3 px-3 font-mono font-semibold text-slate-500">01</td>
                        <td className="py-3 px-3 space-y-1.5">
                          <p className="font-bold text-sm text-navy-900">
                            สิทธิ์ใช้งานซอฟต์แวร์แนะนำ: แพ็กเกจ {recommendation.tierName}
                          </p>
                          <p className="text-slate-600">{recommendation.taglineTh}</p>
                          <ul className="space-y-1 pt-1 text-slate-700">
                            {pkg.features.map((feat) => (
                              <li key={feat}>• {feat}</li>
                            ))}
                          </ul>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold text-navy-900 whitespace-nowrap tabular-nums">
                          ฿{(Number(recommendation.monthlyPriceThb) || 0).toLocaleString('th-TH')} / เดือน
                          <span className="block text-[11px] text-emerald-800 mt-0.5">
                            หรือ ฿{(Number(recommendation.yearlyPriceThb) || 0).toLocaleString('th-TH')} / ปี
                          </span>
                          <span className="block text-[10px] font-sans font-normal text-slate-500 mt-0.5">
                            สิทธิ์ซอฟต์แวร์มาตรฐาน
                          </span>
                        </td>
                      </tr>

                      {onboardingNeed !== 'NONE' && (
                        <tr className="border-b border-slate-200 align-top">
                          <td className="py-3 px-3 font-mono font-semibold text-slate-500">02</td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-navy-900">
                              {recommendation.onboardingLabelTh}
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              ค่าบริการติดตั้ง / ย้ายข้อมูล / ปรับแต่ง (จ่ายครั้งเดียว แยกจากค่าสิทธิ์แพ็กเกจ)
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-navy-900 whitespace-nowrap tabular-nums">
                            {recommendation.onboardingPriceDisplayTh}
                          </td>
                        </tr>
                      )}

                      {addOnsiteQr && (
                        <tr className="border-b border-slate-200 align-top">
                          <td className="py-3 px-3 font-mono font-semibold text-slate-500">
                            {onboardingNeed !== 'NONE' ? '03' : '02'}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-navy-900">
                              {ADDON_ONSITE_QR.shortLabel}
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              เข้าสำรวจพื้นที่หน้างาน จุดติดตั้ง และติดป้าย QR Code พร้อมใช้งาน
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-navy-900 whitespace-nowrap tabular-nums">
                            {ADDON_ONSITE_QR.priceLabel}
                          </td>
                        </tr>
                      )}

                      {addMaContract && (
                        <tr className="border-b border-slate-200 align-top">
                          <td className="py-3 px-3 font-mono font-semibold text-slate-500">
                            {1 + (onboardingNeed !== 'NONE' ? 1 : 0) + (addOnsiteQr ? 1 : 0) + 1}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-semibold text-navy-900">
                              {ADDON_MA_CONTRACT.shortLabel}
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              ซัพพอร์ตด่วน แก้ไขบั๊ก ปรับจูนระบบ และสำรองฐานข้อมูลรายเดือน
                            </p>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-bold text-navy-900 whitespace-nowrap tabular-nums">
                            {ADDON_MA_CONTRACT.priceLabel}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Estimated Range Summary */}
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-600">
                      สรุปช่วงงบประมาณประเมินเบื้องต้น (แยกสิทธิ์ซอฟต์แวร์ออกจากค่า Onboarding)
                    </p>
                    {customerNote.trim() && (
                      <p className="text-xs text-slate-700 mt-1">
                        หมายเหตุเพิ่มเติมจากผู้ขอประเมิน: {sanitizeLeadText(customerNote, 300)}
                      </p>
                    )}
                    {activeIdempotencyKey && (
                      <p className="text-[10px] font-mono text-slate-500 mt-1">
                        Ref: {activeIdempotencyKey} · PDPA Consent Verified
                      </p>
                    )}
                  </div>
                  <p className="font-mono text-sm sm:text-base font-bold text-blue-900 tabular-nums text-right">
                    {combinedRangeDisplay}
                  </p>
                </div>

                {/* Disclaimer Box */}
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 leading-relaxed">
                  <strong>หมายเหตุสำคัญ:</strong> เอกสารนี้เป็นการประเมินราคาเบื้องต้นเท่านั้น
                  ราคาสุทธิและระยะเวลาดำเนินการจะยืนยันเป็นทางการหลังประเมินขอบเขตงานจริง
                </div>

                {/* Footer Contact QR Code */}
                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="text-xs text-slate-600 space-y-1">
                    <p className="font-bold text-navy-900">
                      ช่องทางติดต่อสอบถามเพิ่มเติม (สำหรับผู้บริหาร / กรรมการนิติบุคคล)
                    </p>
                    <p>
                      {profile.fullName} · โทรศัพท์: {profile.phoneDisplay}
                    </p>
                    <p>
                      LINE ID: <span className="font-mono font-semibold">{profile.lineId}</span> · อีเมล:{' '}
                      <span className="font-mono">{profile.email}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      สแกน QR Code ด้านขวาเพื่อดูผลงานและติดต่อผ่านหน้าเว็บ/LINE ได้ทันที
                    </p>
                  </div>

                  <div className="flex items-center gap-3 p-2.5 bg-white border border-slate-200 rounded-lg shrink-0">
                    <QrCodeSvg
                      value={qrContactValue}
                      size={78}
                      label="QR Code เว็บไซต์ผลงานและช่องทางติดต่อ"
                    />
                    <div className="text-[10px] font-mono text-slate-600 leading-tight">
                      <p className="font-bold text-navy-900">SCAN TO CONTACT</p>
                      <p className="mt-1">LINE: {profile.lineId}</p>
                      <p>โทร: {profile.phoneDisplay}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom 3 Action Buttons (hidden on print) */}
            <div className="px-5 sm:px-6 py-4 bg-white border-t border-slate-200 space-y-3 no-print shrink-0">
              {sentToTech && (
                <div
                  role="status"
                  data-testid="prelim-qt-sent-banner"
                  className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>
                    ส่งคำขอเลขที่ {generatedDoc.docNumber} เข้าสู่ระบบหลังบ้านเรียบร้อยแล้ว ช่างจะตรวจสอบขอบเขตงานและยืนยันราคาจริงกลับทาง {generatedDoc.clientContact} ครับ
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>แก้ไขข้อมูล</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="prelim-qt-print-btn"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>พิมพ์ / บันทึกเป็น PDF (A4)</span>
                  </button>

                  <button
                    type="button"
                    data-testid="prelim-qt-confirm-btn"
                    disabled={sentToTech}
                    onClick={handleConfirmSendToTech}
                    className={`inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      sentToTech
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                        : 'bg-navy-900 text-white hover:bg-navy-800'
                    }`}
                  >
                    {sentToTech ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {sentToTech ? 'ส่งคำขอยืนยันราคาแล้ว' : 'ส่งคำขอให้ช่างยืนยันราคาจริง'}
                    </span>
                  </button>

                  <a
                    href={lineContactUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="prelim-qt-line-btn"
                    onClick={() => void handleCopyAndOpenLine()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {copiedLineMsg ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    )}
                    <span>
                      {copiedLineMsg
                        ? `คัดลอกเลขที่ ${generatedDoc.docNumber} แล้ว · เปิด LINE`
                        : 'ทัก LINE พร้อมแนบเลขที่ใบเสนอราคา'}
                    </span>
                  </a>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
