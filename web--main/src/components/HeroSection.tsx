import { useState } from 'react';
import {
  ArrowDownRight,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wrench,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { HERO_I18N, PortfolioLang } from '../data/portfolioI18n';
import { PortfolioWorkStats } from '../utils/clientToolsLogic';
import { DEFAULT_SITE_CONTENT, SiteContent } from '../utils/siteContent';

interface HeroSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  certificationsCount: number;
  workStats: PortfolioWorkStats;
  onGoContact?: () => void;
  onExploreWork?: () => void;
  onOpenStore?: () => void;
  onOpenRepair?: () => void;
  onOpenCustomerPortal?: () => void;
  content?: SiteContent;
}

export function HeroSection({
  profile,
  lang,
  certificationsCount,
  workStats,
  onGoContact,
  onExploreWork,
  onOpenStore,
  onOpenRepair,
  onOpenCustomerPortal,
  content = DEFAULT_SITE_CONTENT,
}: HeroSectionProps) {
  const [imageError, setImageError] = useState(false);
  const t = HERO_I18N[lang];

  const handleContactClick = () => {
    if (onGoContact) {
      onGoContact();
      return;
    }
    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section
      id="top"
      className="bg-slate-300/70 border-b border-slate-400"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-16">
        {/* Split-Screen Editorial Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Typographic Hierarchy */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs sm:text-sm font-semibold text-blue-800 tracking-tight mb-4">
              {lang === 'en'
                ? '2 high-intent services · Ready to order in 1 tap'
                : '2 บริการทำเงินหลัก · เลือกหรือส่งซ่อมได้ทันที'}
            </p>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-navy-900 tracking-tight leading-[1.18] text-balance line-clamp-2">
              {lang === 'en'
                ? 'Technician-Tested Parts & Mail-in Electronics Repair'
                : content.heroTitle}
            </h1>

            <p className="mt-5 text-sm sm:text-base text-slate-600 leading-[1.75] max-w-2xl">
              {lang === 'en'
                ? 'Buy bench-tested surplus parts and workshop gear, or ship an inverter, appliance or control board for expert component-level repair.'
                : content.heroSubtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                data-testid="hero-open-store-cta"
                onClick={onOpenStore}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-slate-950 bg-amber-500 rounded-lg hover:bg-orange-600 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-600"
              >
                <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                <span>
                  {lang === 'en'
                    ? 'Shop Ready-to-Ship Parts & Tools'
                    : content.storeCta}
                </span>
              </button>

              <button
                type="button"
                data-testid="hero-open-repair-cta"
                onClick={onOpenRepair}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-sky-600 border border-sky-700 rounded-lg hover:bg-sky-700 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
              >
                <Wrench className="w-4 h-4 text-white" aria-hidden="true" />
                <span>
                  {lang === 'en'
                    ? 'Send a Board / Appliance for Repair'
                    : content.repairCta}
                </span>
              </button>
            </div>

            <div
              data-testid="hero-trust-bar"
              className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-3"
            >
              <div className="flex items-start gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3">
                <ShieldCheck className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                <p className="text-xs font-medium text-slate-700">
                  {content.trustItems[0]}
                </p>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3">
                <Truck className="w-4 h-4 text-blue-800 mt-0.5 shrink-0" />
                <p className="text-xs font-medium text-slate-700">
                  {content.trustItems[1]}
                </p>
              </div>
              <button
                type="button"
                data-testid="hero-trust-portal-btn"
                onClick={onOpenCustomerPortal}
                className="flex items-start gap-2 rounded-xl border border-sky-300 bg-sky-100 px-4 py-3 text-left hover:bg-sky-200 transition-colors"
              >
                <PackageSearch className="w-4 h-4 text-blue-800 mt-0.5 shrink-0" />
                <span className="text-xs font-semibold text-navy-900">
                  {content.trustItems[2]}
                </span>
              </button>
            </div>
          </div>

          {/* Right Media Frame (matches left column height on lg) */}
          <div className="lg:col-span-5 flex">
            <figure className="relative w-full h-40 sm:h-64 lg:h-full lg:min-h-[280px] rounded-xl overflow-hidden bg-slate-900 border border-slate-700">
              {!imageError ? (
                <img
                  src={profile.heroImageUrl}
                  alt={t.photoCaption}
                  referrerPolicy="no-referrer"
                  onError={() => setImageError(true)}
                  className="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-navy-900 to-navy-800 text-slate-200">
                  <Wrench className="w-8 h-8 text-blue-300 mb-3" aria-hidden="true" />
                  <p className="font-display font-semibold text-base">{t.fullName}</p>
                  <p className="text-xs text-slate-300 mt-1">
                    Multi-Skilled Building Maintenance (MEP &amp; Civil)
                  </p>
                </div>
              )}

              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-950/90 via-navy-950/55 to-transparent px-5 pt-10 pb-4 text-white">
                <p className="text-xs font-medium text-slate-200">
                  {t.photoCaption}
                </p>
              </figcaption>
            </figure>
          </div>
        </div>

        {/* Full-Width Quick Stats Strip (with Live Stats Widget + offline fallback) */}
        <div
          aria-label={t.statsLabel}
          data-testid="hero-live-stats-strip"
          className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-2 lg:gap-0 lg:divide-x lg:divide-slate-200"
        >
          <div className="p-2.5 rounded-lg border border-slate-200 lg:p-0 lg:rounded-none lg:border-0 lg:pr-6">
            <p className="text-xs font-medium text-slate-500">{t.statExpTitle}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums">
              {profile.yearsExperience} {t.statExpUnit}
            </p>
            <p className="hidden sm:block mt-1 text-xs text-slate-600">{t.statExpSub}</p>
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 lg:p-0 lg:rounded-none lg:border-0 lg:px-6">
            <p className="text-xs font-medium text-slate-500">{t.statSysTitle}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums">
              {profile.systemsCount} {t.statSysUnit}
            </p>
            <p className="hidden sm:block mt-1 text-xs text-slate-600">
              {t.statSysSub} ({certificationsCount} {t.statCertUnit})
            </p>
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 lg:p-0 lg:rounded-none lg:border-0 lg:px-6">
            <p className="text-xs font-medium text-slate-500">{t.statRepairsTitle}</p>
            <p
              data-testid="hero-stat-repairs"
              className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
            >
              {(Number(workStats.completedRepairs) || 0).toLocaleString('th-TH')} {t.statRepairsUnit}
            </p>
            <p className="hidden sm:block mt-1 text-xs text-slate-600">{t.statRepairsSub}</p>
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 lg:p-0 lg:rounded-none lg:border-0 lg:pl-6">
            <p className="text-xs font-medium text-slate-500">{t.statPmTitle}</p>
            <p
              data-testid="hero-stat-pm"
              className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
            >
              {(Number(workStats.pmCompleted) || 0).toLocaleString('th-TH')} {t.statPmUnit}
            </p>
            <p className="hidden sm:block mt-1 text-xs text-slate-600">{t.statPmSub}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
