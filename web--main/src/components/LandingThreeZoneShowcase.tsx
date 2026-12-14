import { useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  ClipboardCheck,
  Cpu,
  FileText,
  Gauge,
  Play,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import {
  buildSolutionTierQuotationContext,
  FIELD_ADDON_MODULES,
  FIELD_DIAGNOSTIC_SAMPLE_CASES,
  SOLUTION_TIER_PACKAGES,
  STAFF_CORE_MODULES,
  ZONE_ONE_GENERAL_SERVICES,
} from '../data/solutionPackagesData';
import { PortfolioLang } from '../data/portfolioI18n';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';
import { PublicCategoryId } from './CategoryShortcutCards';
import { PreliminaryPackageContext } from './PreliminaryQuotationModal';

interface LandingThreeZoneShowcaseProps {
  lang: PortfolioLang;
  onSelectCategory: (category: PublicCategoryId) => void;
  onOpenElectronicsRepair: () => void;
  onOpenPmSample: () => void;
  onOpenDemoDomain: (slug: DemoSystemSlug) => void;
  onRequestQuotation: (ctx: PreliminaryPackageContext) => void;
}

export function LandingThreeZoneShowcase({
  lang,
  onSelectCategory,
  onOpenElectronicsRepair,
  onOpenPmSample,
  onOpenDemoDomain,
  onRequestQuotation,
}: LandingThreeZoneShowcaseProps) {
  const isEn = lang === 'en';
  const [diagPreviewOpen, setDiagPreviewOpen] = useState(false);
  const [selectedDiagCaseId, setSelectedDiagCaseId] = useState(
    FIELD_DIAGNOSTIC_SAMPLE_CASES[0].id
  );

  const activeDiagCase =
    FIELD_DIAGNOSTIC_SAMPLE_CASES.find((c) => c.id === selectedDiagCaseId) ??
    FIELD_DIAGNOSTIC_SAMPLE_CASES[0];

  const starterTier = SOLUTION_TIER_PACKAGES.find((t) => t.id === 'starter')!;
  const proTier = SOLUTION_TIER_PACKAGES.find((t) => t.id === 'pro')!;
  const enterpriseTier = SOLUTION_TIER_PACKAGES.find((t) => t.id === 'enterprise')!;

  const scrollToPricing = () => {
    document.getElementById('solution-pricing')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  return (
    <section
      id="landing-3zones"
      data-testid="landing-three-zone-showcase"
      aria-label={
        isEn
          ? 'Three Core Solution Zones'
          : 'โครงสร้างบริการและโซลูชันหลัก 3 โซน'
      }
      className="bg-white border-b border-slate-200 py-14 sm:py-18"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-14">
        {/* Top Framing Header + 3-Zone Jump Navigation */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-slate-200 pb-8">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'Solution Architecture · 3 Clear Zones'
                : 'โครงสร้างบริการและซอฟต์แวร์ · แยกชัดเจน 3 โซน'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance">
              {isEn
                ? 'Building Services, Technician Core System & Field Add-ons'
                : 'ครบตั้งแต่หน้างานช่างอาคาร ระบบหลักทีมช่าง จนถึงเครื่องมือวิเคราะห์หน้างาน'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {isEn
                ? 'Choose the exact scope your team needs—general building MEP services, the staff-main core platform, or specialized field & OBD2 diagnostic add-ons.'
                : 'เลือกใช้ได้ตรงตามขนาดงานจริง แยกชัดเจนระหว่างงานบริการช่างอาคาร ระบบจัดการทีมช่างหลัก (staff-main) และโมดูลเสริมช่วยวิเคราะห์หน้างาน'}
            </p>
          </div>

          <nav
            aria-label={isEn ? 'Jump to zone' : 'ทางลัดไปยังแต่ละโซน'}
            className="flex flex-wrap items-center gap-2 text-xs font-semibold shrink-0"
          >
            <a
              href="#zone-1-general"
              className="px-3.5 py-2 rounded-lg bg-slate-100 text-navy-900 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              01. {isEn ? 'Building & MEP' : 'งานอาคาร & ช่างทั่วไป'}
            </a>
            <a
              href="#zone-2-core-staff"
              className="px-3.5 py-2 rounded-lg bg-navy-900 text-white hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              02. {isEn ? 'Core: staff-main' : 'ระบบหลัก staff-main'}
            </a>
            <a
              href="#zone-3-addons"
              className="px-3.5 py-2 rounded-lg bg-slate-100 text-navy-900 hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              03. {isEn ? 'Field Add-ons' : 'เครื่องมือช่วยหน้างาน'}
            </a>
            <button
              type="button"
              onClick={scrollToPricing}
              className="px-3.5 py-2 rounded-lg border border-blue-800 text-blue-800 hover:bg-blue-50 transition-colors whitespace-nowrap"
            >
              {isEn ? 'Compare 3 Plans' : 'เทียบ 3 แพ็กเกจ'}
            </button>
          </nav>
        </div>

        {/* ================================================================
            ZONE 01: บริการและโซลูชันงานอาคาร/ช่างทั่วไป
            ================================================================ */}
        <div
          id="zone-1-general"
          data-testid="landing-zone-1-general"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          <div className="lg:col-span-4 space-y-3">
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'Zone 01 · General Building & Field Services'
                : 'โซนที่ 1 · บริการและโซลูชันงานอาคาร / ช่างทั่วไป'}
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 leading-snug text-balance">
              {isEn
                ? 'Hands-On Building Maintenance, PCB Repair & Parts'
                : 'บริการงานช่างระบบอาคาร 5 ระบบ รับซ่อมบอร์ด และคลังอะไหล่'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isEn
                ? 'Executed by licensed building technicians with field-tested instruments—covering emergency CM, scheduled PM, mail-in electronics repair, and inspected surplus gear.'
                : 'ดูแลโดยช่างระบบอาคารที่มีใบอนุญาตและประสบการณ์หน้างานจริง 5 ปี ครอบคลุมงานแก้ไขฉุกเฉิน แผน PM ส่งซ่อมบอร์ดทางพัสดุ และคลังอะไหล่พร้อมส่ง'}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="zone1-open-mep-btn"
                onClick={() => onSelectCategory('mep')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isEn ? 'Explore MEP & Case Studies' : 'ดูงานช่างอาคาร & ผลงาน'}</span>
              </button>
              <button
                type="button"
                data-testid="zone1-open-pm-btn"
                onClick={onOpenPmSample}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                <span>{isEn ? 'PM Checklist Sample' : 'ดูตัวอย่างแผน PM'}</span>
              </button>
              <button
                type="button"
                data-testid="zone1-open-repair-btn"
                onClick={onOpenElectronicsRepair}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:text-navy-900 transition-colors whitespace-nowrap"
              >
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isEn ? 'Mail-in PCB Repair' : 'ส่งซ่อมพัสดุ'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-8 divide-y divide-slate-200 border border-slate-200 rounded-xl bg-slate-50/70">
            {ZONE_ONE_GENERAL_SERVICES.map((item) => (
              <div
                key={item.id}
                className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start gap-4"
              >
                <span className="font-mono text-xs font-bold text-blue-800 tabular-nums shrink-0 pt-0.5">
                  {item.index}.
                </span>
                <div className="space-y-1">
                  <h4 className="font-display text-base font-bold text-navy-900">
                    {isEn ? item.titleEn : item.titleTh}
                  </h4>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {isEn ? item.summaryEn : item.summaryTh}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ================================================================
            ZONE 02: ระบบจัดการทีมช่างและองค์กร (Core: staff-main)
            ================================================================ */}
        <div
          id="zone-2-core-staff"
          data-testid="landing-zone-2-core-staff"
          className="rounded-2xl bg-navy-950 text-white border border-navy-800 p-6 sm:p-8 lg:p-10 space-y-8"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-white/10 pb-6">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-xs font-semibold text-blue-300">
                {isEn
                  ? 'Zone 02 · Core Platform (staff-main)'
                  : 'โซนที่ 2 · ระบบจัดการทีมช่างและองค์กร (Core: staff-main)'}
              </p>
              <h3 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                {isEn
                  ? 'One Operational Core for Field Teams & Building Organizations'
                  : 'แกนหลักควบคุมงานช่างและองค์กรครบ 6 มิติในระบบเดียว'}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                {isEn
                  ? 'Built around real technician workflows: shifts & OT, repair work orders, PM schedules, spare parts stock, printable A4 documents, and role-based access.'
                  : 'ออกแบบจากหน้างานจริงของทีมช่างอาคารและองค์กร ครอบคลุมตั้งแต่ตารางกะ/OT, ใบงานซ่อม, แผน PM, สต็อกอะไหล่, เอกสาร A4 จนถึงการแยกสิทธิ์ผู้ใช้งานอย่างปลอดภัย'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                data-testid="zone2-try-staff-demo-btn"
                onClick={() => onOpenDemoDomain('galaxy-staff')}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-navy-950 bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>
                  {isEn
                    ? 'Launch staff-main Live Demo'
                    : 'ทดลองใช้งานจริง staff-main (PIN: 1234)'}
                </span>
              </button>
              <button
                type="button"
                data-testid="zone2-quote-starter-btn"
                onClick={() =>
                  onRequestQuotation(
                    buildSolutionTierQuotationContext(starterTier, 'MONTHLY')
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isEn ? 'Request Starter Quote' : 'ขอใบเสนอราคา Starter'}
                </span>
              </button>
            </div>
          </div>

          {/* 6 Core Modules Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {STAFF_CORE_MODULES.map((mod) => (
              <div
                key={mod.id}
                className="rounded-xl bg-white/[0.04] border border-white/10 p-5 space-y-2"
              >
                <div className="flex items-center gap-2 text-xs text-blue-300 font-mono tabular-nums">
                  <span>{mod.code}.</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-slate-300">Core Module</span>
                </div>
                <h4 className="font-display text-base font-bold text-white">
                  {isEn ? mod.titleEn : mod.titleTh}
                </h4>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {isEn ? mod.summaryEn : mod.summaryTh}
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10 text-xs text-slate-300">
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Zero Trust Architecture: role-separated client views with no hardcoded secrets.'
                  : 'โครงสร้าง Zero Trust แยกสิทธิ์การใช้งานตามบทบาทจริง ไม่มีรหัสลับหรือสิทธิ์แอดมินแฝงในหน้าบ้าน'}
              </span>
            </span>
            <button
              type="button"
              onClick={scrollToPricing}
              className="inline-flex items-center gap-1 font-semibold text-blue-300 hover:text-white transition-colors whitespace-nowrap"
            >
              <span>
                {isEn
                  ? 'See Starter vs Pro vs Enterprise'
                  : 'ดูตารางเปรียบเทียบ Starter / Pro / Enterprise'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ================================================================
            ZONE 03: เครื่องมือช่วยหน้างาน (Add-ons)
            ================================================================ */}
        <div
          id="zone-3-addons"
          data-testid="landing-zone-3-addons"
          className="space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold text-blue-800">
                {isEn
                  ? 'Zone 03 · Field Diagnostic & Automotive Add-ons'
                  : 'โซนที่ 3 · เครื่องมือช่วยหน้างาน (Add-ons)'}
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 tracking-tight text-balance">
                {isEn
                  ? 'Plug-In Specialist Modules for Faster Field Troubleshooting'
                  : 'โมดูลเสริมเฉพาะทางสำหรับทีมช่างหน้างานและศูนย์บริการยานยนต์'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isEn
                  ? 'Add specialized diagnostic tools on top of staff-main Core—keeping operations unified while helping technicians solve faults faster.'
                  : 'ต่อยอดจากระบบหลัก staff-main ได้ทันที แยกชัดเจนระหว่างโมดูลวิเคราะห์ปัญหาหน้างานอาคาร และโมดูล OBD2 สำหรับยานยนต์และมอเตอร์ไซค์'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {FIELD_ADDON_MODULES.map((addon) => {
              const isFieldDiag = addon.id === 'field-diagnostic';
              const targetTier = isFieldDiag ? proTier : enterpriseTier;

              return (
                <article
                  key={addon.id}
                  data-testid={`addon-card-${addon.id}`}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-3 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-blue-800">
                        {addon.code}
                      </span>
                      <span>
                        {isEn ? addon.targetTierLabelEn : addon.targetTierLabelTh}
                      </span>
                    </div>

                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0 text-navy-900">
                        {isFieldDiag ? (
                          <Camera className="w-5 h-5 text-blue-800" aria-hidden="true" />
                        ) : (
                          <Gauge className="w-5 h-5 text-blue-800" aria-hidden="true" />
                        )}
                      </div>
                      <div>
                        <h4 className="font-display text-lg font-bold text-navy-900">
                          {isEn ? addon.titleEn : addon.titleTh}
                        </h4>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                          {isEn ? addon.subtitleEn : addon.subtitleTh}
                        </p>
                      </div>
                    </div>

                    <ul className="space-y-2.5 pt-3 border-t border-slate-200 text-xs sm:text-sm text-slate-700">
                      {(isEn ? addon.capabilitiesEn : addon.capabilitiesTh).map(
                        (cap) => (
                          <li
                            key={cap}
                            className="flex items-start gap-2 leading-relaxed"
                          >
                            <Check
                              className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{cap}</span>
                          </li>
                        )
                      )}
                    </ul>
                  </div>

                  <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
                    {addon.demoActionType === 'field_preview' ? (
                      <button
                        type="button"
                        data-testid="addon-field-diag-demo-btn"
                        onClick={() => setDiagPreviewOpen((prev) => !prev)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {diagPreviewOpen
                            ? isEn
                              ? 'Hide Diagnostic Demo'
                              : 'ซ่อนตัวอย่างวิเคราะห์หน้างาน'
                            : isEn
                              ? 'Try Field Diagnostic Preview'
                              : 'ทดลองดูตัวอย่างวิเคราะห์หน้างาน'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="addon-obd2-demo-btn"
                        onClick={() =>
                          onOpenDemoDomain(addon.demoSlug || 'motodiag-ecu')
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {isEn
                            ? 'Launch OBD2 / ECU Live Demo'
                            : 'ทดลองใช้งานเดโม OBD2 / ECU'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`addon-quote-btn-${addon.id}`}
                      onClick={() =>
                        onRequestQuotation(
                          buildSolutionTierQuotationContext(targetTier, 'MONTHLY')
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                      <span>
                        {isFieldDiag
                          ? isEn
                            ? 'Quote Pro Plan'
                            : 'ขอใบเสนอราคา Pro'
                          : isEn
                            ? 'Quote Field & Auto'
                            : 'ขอใบเสนอราคา Field & Auto'}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Interactive Field Problem Diagnostic Preview Drawer (Add-on 01 Live Walkthrough) */}
          {diagPreviewOpen && (
            <div
              data-testid="field-diagnostic-interactive-preview"
              className="bg-white border border-slate-300 rounded-xl p-6 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <p className="text-xs font-semibold text-blue-800">
                    Add-on 01 Interactive Preview · โมดูลวิเคราะห์ปัญหาหน้างาน
                  </p>
                  <h4 className="font-display text-base sm:text-lg font-bold text-navy-900 mt-0.5">
                    ทดลองเลือกอาการหน้างานเพื่อดูขั้นตอนจุดเช็กและผลวิเคราะห์มาตรฐาน
                  </h4>
                </div>
                <div
                  role="group"
                  aria-label="เลือกตัวอย่างระบบหน้างาน"
                  className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  {FIELD_DIAGNOSTIC_SAMPLE_CASES.map((sample) => {
                    const active = sample.id === activeDiagCase.id;
                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => setSelectedDiagCaseId(sample.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-white text-navy-900 shadow-xs'
                            : 'text-slate-600 hover:text-navy-900'
                        }`}
                      >
                        {sample.systemTh}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-sm">
                <div className="lg:col-span-7 space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-slate-500">
                      อาการที่รับแจ้งจากหน้างาน
                    </p>
                    <p className="font-semibold text-navy-900">
                      {activeDiagCase.symptomTh}
                    </p>
                    <p className="text-xs text-slate-600">
                      ภาพถ่ายอ้างอิงที่ระบบแนะนำ: {activeDiagCase.photoHintTh}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">
                      จุดตรวจเช็กมาตรฐาน (Inspection Checkpoints)
                    </p>
                    <ul className="space-y-2 text-xs sm:text-sm text-slate-700">
                      {activeDiagCase.checkpointsTh.map((cp, idx) => (
                        <li key={cp} className="flex items-start gap-2.5">
                          <span className="font-mono text-xs font-bold text-blue-800 tabular-nums">
                            0{idx + 1}.
                          </span>
                          <span>{cp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      ผลวิเคราะห์สาเหตุเบื้องต้น
                    </p>
                    <p className="text-sm font-semibold text-navy-900 mt-1 leading-relaxed">
                      {activeDiagCase.probableCauseTh}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-200">
                    <p className="text-xs font-semibold text-slate-500">
                      แนวทางแก้ไขแนะนำสำหรับแนบใบงาน
                    </p>
                    <p className="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed">
                      {activeDiagCase.recommendedActionTh}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenDemoDomain('galaxy-staff')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เปิดใบงานในเดโม staff-main</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onRequestQuotation(
                          buildSolutionTierQuotationContext(proTier, 'MONTHLY')
                        )
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>ขอใบเสนอราคา Pro</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
