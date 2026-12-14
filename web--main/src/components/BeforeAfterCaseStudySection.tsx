import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  Check,
  FileText,
  Minus,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  BEFORE_AFTER_CASE_STUDIES,
  BeforeAfterCaseStudy,
  buildCaseStudyQuotationContext,
  CaseStudyTrackId,
} from '../data/beforeAfterCaseStudiesData';
import { SolutionTierId } from '../data/solutionPackagesData';
import { DemoSystemSlug } from '../utils/demoDomainsLogic';
import { PreliminaryPackageContext } from './PreliminaryQuotationModal';

interface BeforeAfterCaseStudySectionProps {
  lang: PortfolioLang;
  sectionId?: string;
  initialTrack?: CaseStudyTrackId | 'ALL';
  onSelectTierInPricing: (tierId: SolutionTierId) => void;
  onRequestQuotation: (ctx: PreliminaryPackageContext) => void;
  onOpenDemoDomain: (slug: DemoSystemSlug) => void;
}

type FilterOption = 'ALL' | CaseStudyTrackId;

export function BeforeAfterCaseStudySection({
  lang,
  sectionId = 'before-after-cases',
  initialTrack = 'ALL',
  onSelectTierInPricing,
  onRequestQuotation,
  onOpenDemoDomain,
}: BeforeAfterCaseStudySectionProps) {
  const isEn = lang === 'en';
  const [activeTrack, setActiveTrack] = useState<FilterOption>(initialTrack);

  const visibleCases = useMemo<BeforeAfterCaseStudy[]>(() => {
    if (activeTrack === 'ALL') return BEFORE_AFTER_CASE_STUDIES;
    return BEFORE_AFTER_CASE_STUDIES.filter((item) => item.track === activeTrack);
  }, [activeTrack]);

  const filterTabs: Array<{ id: FilterOption; labelTh: string; labelEn: string }> = [
    { id: 'ALL', labelTh: 'ทั้งหมด (3 เคส)', labelEn: 'All Cases (3)' },
    { id: 'building_staff', labelTh: 'งานอาคาร & staff-main', labelEn: 'Building & staff-main' },
    { id: 'field_diag', labelTh: 'วิเคราะห์ปัญหาหน้างาน', labelEn: 'Field Diagnostics' },
    { id: 'obd2_auto', labelTh: 'โมดูล OBD2 ยานยนต์', labelEn: 'OBD2 Automotive' },
  ];

  return (
    <section
      id={sectionId}
      data-testid="before-after-case-studies-section"
      aria-label={
        isEn
          ? 'Before vs After Operational Case Studies'
          : 'กรณีศึกษาเปรียบเทียบก่อนใช้และหลังใช้ระบบ'
      }
      className="bg-white border-b border-slate-200 py-14 sm:py-18"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
        {/* Section Header & Segmented Filter */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-2.5">
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'Measured Impact · Before vs After Operational Comparison'
                : 'ผลลัพธ์เปรียบเทียบจริง · ก่อนใช้ vs หลังใช้ระบบ'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 tracking-tight text-balance">
              {isEn
                ? 'How Teams Cut Diagnostic Time & Eliminate Paperwork Retyping'
                : 'ภาพเปรียบเทียบก่อนใช้และหลังใช้ระบบ สำหรับทีมช่างอาคาร วิเคราะห์หน้างาน และอู่รถ OBD2'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              {isEn
                ? 'Quantified workflow benchmarks across our Core staff-main platform and specialist field add-ons. All cases use anonymized or simulated data under PDPA & Zero Trust standards.'
                : 'เทียบตัวเลขเวลาการทำงาน ความแม่นยำ และการลดการพิมพ์ซ้ำในแต่ละสายงาน พร้อมเชื่อมตรงไปยังแพ็กเกจที่เหมาะสมและเดโมทดลองใช้จริง'}
            </p>
          </div>

          <div
            role="tablist"
            aria-label={isEn ? 'Filter case studies by solution track' : 'กรองกรณีศึกษาตามสายงาน'}
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto"
          >
            {filterTabs.map((tab) => {
              const active = activeTrack === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`case-filter-${tab.id}`}
                  onClick={() => setActiveTrack(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-navy-900 shadow-xs'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {isEn ? tab.labelEn : tab.labelTh}
                </button>
              );
            })}
          </div>
        </div>

        {/* Case Study List (Single-elevation flat containers, zero nested cards) */}
        <div className="space-y-8">
          {visibleCases.map((study) => (
            <article
              key={study.id}
              data-testid={`before-after-case-${study.id}`}
              className="border border-slate-200 rounded-xl bg-white overflow-hidden"
            >
              {/* Case Header */}
              <div className="p-5 sm:p-6 border-b border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono font-bold text-navy-900 tabular-nums">
                      {study.index}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-blue-800">
                      {isEn ? study.sectorEn : study.sectorTh}
                    </span>
                  </div>
                  <span
                    data-testid={`case-governance-status-${study.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span>{isEn ? study.governanceBadgeEn : study.governanceBadgeTh}</span>
                  </span>
                </div>

                <h3 className="font-display text-lg sm:text-xl font-bold text-navy-900 tracking-tight text-balance">
                  {isEn ? study.titleEn : study.titleTh}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-4xl">
                  {isEn ? study.contextEn : study.contextTh}
                </p>
              </div>

              {/* Before vs After Workflow Narrative Split */}
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 border-b border-slate-200">
                <div className="p-5 sm:p-6 bg-slate-50/60 space-y-2.5">
                  <p className="text-xs font-bold text-slate-600">
                    {isEn ? 'Before Using the System (Manual & Fragmented)' : 'ก่อนใช้ระบบ (ทำงานแยกส่วน / จดมือ)'}
                  </p>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-600">
                    {(isEn ? study.beforePainPointsEn : study.beforePainPointsTh).map((point) => (
                      <li key={point} className="flex items-start gap-2">
                        <Minus className="w-3.5 h-3.5 text-slate-400 mt-1 shrink-0" aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-5 sm:p-6 bg-white space-y-2.5">
                  <p className="text-xs font-bold text-emerald-800">
                    {isEn ? 'After Using the System (Connected & Traceable)' : 'หลังใช้ระบบ (เชื่อมข้อมูลครบในใบงานเดียว)'}
                  </p>
                  <ul className="space-y-2 text-xs sm:text-sm text-slate-800">
                    {(isEn ? study.afterOutcomesEn : study.afterOutcomesTh).map((point) => (
                      <li key={point} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-700 mt-1 shrink-0" aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Quantified Before vs After Metrics Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-5 sm:px-6 min-w-[220px]">
                        {isEn ? 'Operational Metric' : 'ตัวชี้วัดการทำงานหน้างาน'}
                      </th>
                      <th className="py-3 px-4 min-w-[140px]">
                        {isEn ? 'Before' : 'ก่อนใช้ระบบ'}
                      </th>
                      <th className="py-3 px-4 min-w-[150px]">
                        {isEn ? 'After' : 'หลังใช้ระบบ'}
                      </th>
                      <th className="py-3 px-5 sm:px-6 text-right min-w-[150px]">
                        {isEn ? 'Measured Change' : 'ผลลัพธ์ที่เปลี่ยนไป'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {study.metrics.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3 px-5 sm:px-6 font-medium text-navy-900">
                          {isEn ? row.labelEn : row.labelTh}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-500 tabular-nums">
                          {isEn ? row.beforeEn : row.beforeTh}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-navy-900 tabular-nums">
                          {isEn ? row.afterEn : row.afterTh}
                        </td>
                        <td className="py-3 px-5 sm:px-6 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                          {isEn ? row.impactEn : row.impactTh}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Linked Package & Direct Conversion Footer */}
              <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-navy-900">
                    {isEn ? 'Matching Standard Plan: ' : 'แพ็กเกจมาตรฐานที่ตรงกับเคสนี้: '}
                    <span className="text-blue-800">
                      {isEn ? study.recommendedTierLabelEn : study.recommendedTierLabelTh}
                    </span>
                  </p>
                  <p className="text-slate-500">
                    {isEn ? study.pdpaNoteEn : study.pdpaNoteTh}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid={`case-cta-quote-${study.id}`}
                    onClick={() =>
                      onRequestQuotation(buildCaseStudyQuotationContext(study, 'MONTHLY'))
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isEn ? 'Request Quote for This Flow' : 'ขอใบเสนอราคาแพ็กเกจนี้'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid={`case-cta-tier-${study.id}`}
                    onClick={() => onSelectTierInPricing(study.recommendedTierId)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{isEn ? 'Compare Matching Plan' : 'ดูตารางเทียบแพ็กเกจนี้'}</span>
                    <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    data-testid={`case-cta-demo-${study.id}`}
                    onClick={() => onOpenDemoDomain(study.demoSlug)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 hover:text-navy-900 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isEn ? study.demoCtaLabelEn : study.demoCtaLabelTh}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Quiet PDPA & Zero Trust Governance Footer */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-start sm:items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <span>
              {isEn
                ? 'PDPA & Zero Trust Notice: All benchmarks above use synthetic or anonymized data. No real customer names, plates, IDs, or private API credentials are stored in the client bundle.'
                : 'มาตรฐาน PDPA & Zero Trust: ตัวเลขและกรณีศึกษาข้างต้นใช้ข้อมูลจำลอง/ปรับนิรนามทั้งหมด ไม่เปิดเผยข้อมูลส่วนบุคคลของลูกค้าจริง และไม่ฝัง Secret หรือ API Key ในโค้ดฝั่งหน้าบ้าน'}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-400 shrink-0">
            Onboarding / Custom priced separately
          </span>
        </div>
      </div>
    </section>
  );
}
