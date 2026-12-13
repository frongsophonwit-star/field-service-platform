import { useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Cpu,
  Database,
  FileText,
  Globe,
  PackageSearch,
  Play,
  Wrench,
} from 'lucide-react';
import { CONTACT_I18N, PortfolioLang } from '../data/portfolioI18n';
import {
  buildShareableDemoUrl,
  DEMO_DOMAIN_CATALOG,
  DemoSystemSlug,
} from '../utils/demoDomainsLogic';
import { PublicCategoryId } from './CategoryShortcutCards';
import { EditableText } from './EditableText';

interface LiveSystemsDomainsSectionProps {
  lang: PortfolioLang;
  onOpenFacilityDemo: () => void;
  onOpenDemoDomain: (slug: DemoSystemSlug) => void;
  onOpenCustomerTracking: () => void;
  onSelectCategory: (category: PublicCategoryId) => void;
  onOpenResume?: () => void;
}

export function LiveSystemsDomainsSection({
  lang,
  onOpenDemoDomain,
  onOpenCustomerTracking,
  onSelectCategory,
  onOpenResume,
}: LiveSystemsDomainsSectionProps) {
  const isEn = lang === 'en';
  const contactCopy = CONTACT_I18N[lang];
  const [copiedSlug, setCopiedSlug] = useState<DemoSystemSlug | null>(null);

  const handleCopyDemoLink = async (slug: DemoSystemSlug) => {
    try {
      const shareUrl = buildShareableDemoUrl(
        window.location.origin,
        window.location.pathname,
        slug
      );
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
      }
    } catch {
      // Ignore clipboard restriction in non-secure environments
    }
    setCopiedSlug(slug);
    window.setTimeout(() => setCopiedSlug((prev) => (prev === slug ? null : prev)), 2000);
  };

  return (
    <section
      id="live-domains"
      data-testid="live-systems-domains-section"
      aria-label={isEn ? 'Live Systems & Developed Domains' : 'ระบบทั้งหมดและโดเมนทดลองเล่นจริง'}
      className="bg-slate-50 border-b border-slate-200 py-14 sm:py-16"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <EditableText
                id={`profile.domains.eyebrow.${lang}`}
                defaultValue={
                  isEn
                    ? '05. Profile, Track Record & Live Playable Domains'
                    : '05. โปรไฟล์ ผลงาน & โดเมนทดลองเล่นจริงครบทุกหัวข้อ'
                }
              />
            </div>
            <EditableText
              as="h1"
              id={`profile.domains.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-bold text-navy-900 mt-1.5"
              defaultValue={
                isEn
                  ? 'Live Systems & Interactive Test Domains'
                  : 'ระบบทั้งหมด & โดเมนทดลองเล่นจริง (Interactive Test Domains)'
              }
            />
            <EditableText
              as="p"
              id={`profile.domains.subtitle.${lang}`}
              multiline
              className="text-sm text-slate-600 mt-2 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Every system below includes a live interactive sandbox and direct shareable test link (?demo=...) you can try immediately.'
                  : 'รวมเว็บแอป ระบบช่าง เครื่องมือวิเคราะห์โค้ด พอร์ทัลลูกค้า และระบบหลังบ้าน 7 ชีต กดทดลองเล่นจริงได้ครบทั้ง 5 ระบบพร้อมลิงก์โดเมนทดสอบแยกแต่ละหัวข้อ'
              }
            />
          </div>

          <button
            type="button"
            onClick={() => onSelectCategory('software')}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-4 h-4" aria-hidden="true" />
            <span>{isEn ? 'Rent / Buy Source Code' : 'ไปหน้าร้านขายโค้ด & เช่าระบบ'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {DEMO_DOMAIN_CATALOG.map((sys) => {
            const Icon =
              sys.slug === 'galaxy-staff'
                ? Wrench
                : sys.slug === 'motodiag-ecu'
                  ? Cpu
                  : sys.slug === 'customer-portal'
                    ? PackageSearch
                    : sys.slug === 'sheets-engine'
                      ? Database
                      : Globe;

            const isCopied = copiedSlug === sys.slug;

            return (
              <article
                key={sys.id}
                data-testid={`live-domain-card-${sys.id}`}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-navy-900 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="font-mono font-bold text-slate-700">{sys.code}</span>
                    <span className="font-medium text-emerald-700">
                      {isEn ? 'Interactive Demo Ready' : sys.statusLabel}
                    </span>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 text-blue-800 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-base font-bold text-navy-900 leading-snug">
                        {sys.name}
                      </h2>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => onOpenDemoDomain(sys.slug)}
                          className="font-mono text-[11px] text-blue-800 hover:underline truncate text-left"
                          title={`เปิดโดเมนทดลองเล่น ${sys.domainLabel}`}
                        >
                          {sys.domainLabel}
                        </button>
                        <button
                          type="button"
                          data-testid={`copy-domain-link-${sys.slug}`}
                          onClick={() => handleCopyDemoLink(sys.slug)}
                          title="คัดลอกลิงก์โดเมนทดลองเล่น"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-navy-900 whitespace-nowrap shrink-0"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                              <span className="text-emerald-700">คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>ลิงก์</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <EditableText
                    as="p"
                    id={`profile.domain.summary.${sys.slug}`}
                    multiline
                    className="text-xs text-slate-600 leading-relaxed"
                    defaultValue={sys.summary}
                  />
                  <p className="font-mono text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    {sys.techStack}
                  </p>
                </div>

                <div className="pt-2 space-y-2">
                  <button
                    type="button"
                    data-testid={`launch-demo-${sys.slug}`}
                    onClick={() => onOpenDemoDomain(sys.slug)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isEn ? 'Launch Interactive Demo' : 'ทดลองเล่นโดเมนระบบจริง'}
                    </span>
                  </button>

                  {sys.slug === 'web-main' ? (
                    <button
                      type="button"
                      onClick={() => onSelectCategory('store')}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>{isEn ? 'Open Live Storefront' : 'เข้าชมหน้าร้านหลัก'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  ) : sys.slug === 'customer-portal' ? (
                    <button
                      type="button"
                      onClick={onOpenCustomerTracking}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <PackageSearch className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{isEn ? 'Open Live Customer Portal' : 'เปิดหน้าเช็กสถานะใช้งานจริง'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectCategory('software')}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <span>{isEn ? 'View Buy / Rent Pricing' : 'ดูราคาขายขาด / เช่าระบบ'}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {onOpenResume && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <EditableText
                as="p"
                id={`profile.resume.eyebrow.${lang}`}
                className="text-xs font-semibold text-blue-800"
                defaultValue={isEn ? 'Technician Profile Document' : 'เอกสารแนะนำตัวและประวัติการทำงาน'}
              />
              <EditableText
                as="h2"
                id={`profile.resume.title.${lang}`}
                className="font-display text-base sm:text-lg font-bold text-navy-900 mt-0.5"
                defaultValue={
                  isEn
                    ? 'Download / Preview Resume (PDF)'
                    : 'ดาวน์โหลดหรือดูเอกสาร Resume ฉบับเต็ม'
                }
              />
            </div>

            <button
              type="button"
              data-testid="experience-download-resume-btn"
              onClick={onOpenResume}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
              <EditableText
                id={`profile.resume.btn.${lang}`}
                defaultValue={contactCopy.resumeLabel}
              />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
