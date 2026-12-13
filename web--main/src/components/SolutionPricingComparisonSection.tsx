import { useState } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  MessageCircle,
  Minus,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  buildOnboardingQuotationContext,
  buildSolutionTierQuotationContext,
  ONBOARDING_CUSTOM_SERVICES,
  SOLUTION_COMPARISON_ROWS,
  SOLUTION_TIER_PACKAGES,
  SolutionBillingDisplay,
  SolutionTierId,
} from '../data/solutionPackagesData';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';
import { PreliminaryPackageContext } from './PreliminaryQuotationModal';
import { EditableText } from './EditableText';

interface SolutionPricingComparisonSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  sectionId?: string;
  highlightedTierId?: SolutionTierId | null;
  onOpenDemoDomain: (slug: DemoSystemSlug) => void;
  onRequestQuotation: (ctx: PreliminaryPackageContext) => void;
  onOpenBudgetEstimator?: () => void;
}

export function SolutionPricingComparisonSection({
  profile,
  lang,
  sectionId = 'solution-pricing',
  highlightedTierId = null,
  onOpenDemoDomain,
  onRequestQuotation,
  onOpenBudgetEstimator,
}: SolutionPricingComparisonSectionProps) {
  const isEn = lang === 'en';
  const [billing, setBilling] = useState<SolutionBillingDisplay>('MONTHLY');

  const lineChatHref = `https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`;

  return (
    <section
      id={sectionId}
      data-testid="solution-pricing-comparison-section"
      aria-label={
        isEn
          ? '3-Tier Package Comparison & Separated Onboarding Fees'
          : 'ตารางเปรียบเทียบ 3 แพ็กเกจมาตรฐาน และค่าบริการติดตั้งปรับแต่งแยกส่วน'
      }
      className="bg-slate-50 border-b border-slate-200 py-14 sm:py-18"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
        {/* Header + Billing Mode Toggle */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <EditableText
              as="p"
              id={`pricing.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800"
              defaultValue={
                isEn
                  ? 'Transparent Pricing · 3 Standard Plans + Separate Onboarding'
                  : 'โครงสร้างแพ็กเกจชัดเจน · เปรียบเทียบเข้าใจได้ภายใน 10 วินาที'
              }
            />
            <EditableText
              as="h2"
              id={`pricing.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance"
              defaultValue={
                isEn
                  ? 'Compare Starter, Pro & Field & Auto / Enterprise'
                  : 'เลือกแพ็กเกจให้ตรงขนาดทีม: Starter, Pro และ Field & Auto / Enterprise'
              }
            />
            <EditableText
              as="p"
              id={`pricing.subtitle.${lang}`}
              multiline
              className="text-sm sm:text-base text-slate-600 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Standard package prices cover software access only. Setup, data migration, and custom development are listed separately below for full cost transparency.'
                  : 'ราคาแพ็กเกจมาตรฐานด้านล่างเป็นค่าสิทธิ์ใช้งานซอฟต์แวร์เท่านั้น โดยแยกค่าบริการติดตั้ง ย้ายข้อมูล และปรับแต่งเฉพาะองค์กรไว้อีกส่วนอย่างชัดเจน'
              }
            />
          </div>

          <div
            role="group"
            aria-label={isEn ? 'Select pricing display' : 'เลือกรูปแบบการแสดงราคา'}
            className="inline-flex items-center p-1 bg-slate-200/80 rounded-lg self-start lg:self-auto shrink-0"
          >
            <button
              type="button"
              data-testid="pricing-toggle-monthly"
              aria-pressed={billing === 'MONTHLY'}
              onClick={() => setBilling('MONTHLY')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                billing === 'MONTHLY'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {isEn ? 'Monthly (SaaS)' : 'เช่ารายเดือน (SaaS)'}
            </button>
            <button
              type="button"
              data-testid="pricing-toggle-buyout"
              aria-pressed={billing === 'BUYOUT'}
              onClick={() => setBilling('BUYOUT')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                billing === 'BUYOUT'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {isEn ? 'One-Time Buyout' : 'ซื้อขาด (License)'}
            </button>
          </div>
        </div>

        {/* 3 Tier Package Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
          {SOLUTION_TIER_PACKAGES.map((tier) => {
            const activePriceLabel =
              billing === 'MONTHLY'
                ? isEn
                  ? tier.monthlyPriceLabelEn
                  : tier.monthlyPriceLabelTh
                : isEn
                  ? tier.buyoutPriceLabelEn
                  : tier.buyoutPriceLabelTh;

            const alternatePriceLabel =
              billing === 'MONTHLY'
                ? isEn
                  ? `Or ${tier.buyoutPriceLabelEn}`
                  : `หรือซื้อขาด ${tier.buyoutPriceLabelTh}`
                : isEn
                  ? `Or ${tier.monthlyPriceLabelEn}`
                  : `หรือเช่ารายเดือน ${tier.monthlyPriceLabelTh}`;

            const isCaseHighlighted = highlightedTierId === tier.id;

            return (
              <article
                key={tier.id}
                data-testid={`solution-tier-card-${tier.id}`}
                className={`bg-white rounded-xl p-6 flex flex-col justify-between gap-6 transition-shadow ${
                  isCaseHighlighted
                    ? 'border-2 border-blue-700 ring-2 ring-blue-100 shadow-sm'
                    : tier.recommended
                      ? 'border-2 border-navy-900 shadow-sm'
                      : 'border border-slate-200'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-blue-800">
                      {tier.tierCode}
                    </span>
                    {isCaseHighlighted ? (
                      <span className="font-semibold text-blue-800">
                        {isEn ? 'Matches Selected Case' : 'ตรงกับเคสที่คุณเลือก'}
                      </span>
                    ) : (
                      tier.recommended && (
                        <span className="font-semibold text-navy-900">
                          {isEn ? tier.recommendedLabelEn : tier.recommendedLabelTh}
                        </span>
                      )
                    )}
                  </div>

                  <div>
                    <h3 className="font-display text-xl font-bold text-navy-900">
                      {tier.name}
                    </h3>
                    <p className="text-sm font-semibold text-blue-800 mt-1">
                      {isEn ? tier.taglineEn : tier.taglineTh}
                    </p>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                      {isEn ? tier.audienceEn : tier.audienceTh}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100">
                    <p
                      data-testid={`solution-tier-price-${tier.id}`}
                      className="font-mono text-2xl font-bold text-navy-900 tabular-nums"
                    >
                      {activePriceLabel}
                    </p>
                    <p className="font-mono text-xs text-slate-500 mt-1 tabular-nums">
                      {alternatePriceLabel}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {isEn
                        ? 'Excludes separate Onboarding / Custom fees'
                        : 'ไม่รวมค่าติดตั้ง/ย้ายข้อมูล/ปรับแต่ง (ดูแยกด้านล่าง)'}
                    </p>
                  </div>

                  <ul className="space-y-2.5 pt-2 text-xs sm:text-sm text-slate-700">
                    {(isEn ? tier.highlightsEn : tier.highlightsTh).map((line) => (
                      <li key={line} className="flex items-start gap-2 leading-relaxed">
                        <Check
                          className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <button
                    type="button"
                    data-testid={`solution-tier-quote-btn-${tier.id}`}
                    onClick={() =>
                      onRequestQuotation(
                        buildSolutionTierQuotationContext(tier, billing)
                      )
                    }
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      tier.recommended
                        ? 'text-white bg-navy-900 hover:bg-navy-800'
                        : 'text-white bg-blue-800 hover:bg-blue-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isEn
                        ? `Request A4 Quote (${tier.name})`
                        : `ขอใบเสนอราคา A4 (${tier.name})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid={`solution-tier-demo-btn-${tier.id}`}
                    onClick={() => onOpenDemoDomain(tier.demoSlug)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                    <span>{isEn ? tier.demoLabelEn : tier.demoLabelTh}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* 10-Second Scannable Comparison Matrix Table */}
        <div
          data-testid="solution-comparison-table"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-navy-900">
                {isEn
                  ? '10-Second Package Comparison Matrix'
                  : 'ตารางเปรียบเทียบความต่าง 3 แพ็กเกจ (ดูจบใน 10 วินาที)'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {isEn
                  ? 'Compare core operational modules, specialist field add-ons, and scaling capability side by side.'
                  : 'เทียบให้เห็นชัดระหว่างระบบหลัก staff-main, โมดูลวิเคราะห์หน้างาน, โมดูล OBD2 และการขยายสาขา'}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {billing === 'MONTHLY'
                ? isEn
                  ? 'Viewing: Monthly SaaS'
                  : 'กำลังแสดงราคา: รายเดือน SaaS'
                : isEn
                  ? 'Viewing: One-Time Buyout'
                  : 'กำลังแสดงราคา: ซื้อขาด License'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th scope="col" className="py-3.5 px-5 w-[40%]">
                    {isEn ? 'Capability / Module' : 'ขอบเขตความสามารถ / โมดูล'}
                  </th>
                  <th scope="col" className="py-3.5 px-4 text-center w-[20%]">
                    <span className="block text-navy-900 font-bold">Starter</span>
                    <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                      {billing === 'MONTHLY' ? '฿1,500/ด.' : '฿14,900'}
                    </span>
                  </th>
                  <th
                    scope="col"
                    className="py-3.5 px-4 text-center w-[20%] bg-blue-50/60"
                  >
                    <span className="block text-navy-900 font-bold">Pro</span>
                    <span className="font-mono text-[11px] font-normal text-blue-800 tabular-nums">
                      {billing === 'MONTHLY' ? '฿2,900/ด.' : '฿24,900'}
                    </span>
                  </th>
                  <th scope="col" className="py-3.5 px-4 text-center w-[20%]">
                    <span className="block text-navy-900 font-bold">
                      Field &amp; Auto / Enterprise
                    </span>
                    <span className="font-mono text-[11px] font-normal text-slate-500 tabular-nums">
                      {billing === 'MONTHLY' ? 'เริ่มต้น ฿4,900/ด.' : 'เริ่มต้น ฿39,000'}
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                {SOLUTION_COMPARISON_ROWS.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3.5 px-5 align-top">
                      <span className="block text-[11px] font-mono font-semibold text-blue-800">
                        {isEn ? row.categoryEn : row.categoryTh}
                      </span>
                      <span className="text-slate-800 font-medium leading-snug">
                        {isEn ? row.featureEn : row.featureTh}
                      </span>
                    </td>
                    {(['starter', 'pro', 'enterprise'] as const).map((tierKey) => {
                      const cell = row[tierKey];
                      const isProCol = tierKey === 'pro';
                      return (
                        <td
                          key={tierKey}
                          className={`py-3.5 px-4 text-center align-middle ${
                            isProCol ? 'bg-blue-50/35' : ''
                          }`}
                        >
                          <div className="inline-flex flex-col items-center gap-1">
                            {cell.included ? (
                              <Check
                                className="w-4 h-4 text-emerald-700"
                                aria-hidden="true"
                              />
                            ) : (
                              <Minus
                                className="w-4 h-4 text-slate-400"
                                aria-hidden="true"
                              />
                            )}
                            <span
                              className={`text-xs font-medium ${
                                cell.included ? 'text-navy-900' : 'text-slate-500'
                              }`}
                            >
                              {isEn ? cell.textEn : cell.textTh}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ================================================================
            SEPARATED ONBOARDING / CUSTOM SERVICES BLOCK
            ================================================================ */}
        <div
          id={`${sectionId}-onboarding`}
          data-testid="onboarding-custom-pricing-section"
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="max-w-2xl space-y-1.5">
              <p className="text-xs font-semibold text-blue-800">
                {isEn
                  ? 'Billed Separately · Onboarding, Migration & Custom Engineering'
                  : 'คิดค่าบริการแยกจากแพ็กเกจมาตรฐาน · Onboarding / Migration / Custom'}
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-navy-900 tracking-tight">
                {isEn
                  ? 'Installation, Data Migration & Custom Development Fees'
                  : 'ค่าบริการติดตั้ง ปรับแต่ง และย้ายข้อมูล (Onboarding & Custom)'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {isEn
                  ? 'Kept completely separate from standard Starter/Pro/Enterprise pricing so you only pay for the onboarding or customization your team actually needs.'
                  : 'แยกค่าใช้จ่ายส่วนนี้จากราคาแพ็กเกจมาตรฐานอย่างโปร่งใส เพื่อให้ลูกค้าเลือกเฉพาะบริการติดตั้ง ย้ายข้อมูล หรือปรับแต่งตามขอบเขตจริงขององค์กร'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenBudgetEstimator && (
                <button
                  type="button"
                  data-testid="onboarding-open-estimator-btn"
                  onClick={onOpenBudgetEstimator}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                  <span>{isEn ? 'Budget Estimator' : 'แถบเลื่อนประเมินงบ'}</span>
                </button>
              )}
              <a
                href={lineChatHref}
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
                      onRequestQuotation(buildOnboardingQuotationContext(svc))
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
      </div>
    </section>
  );
}
