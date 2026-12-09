import { useState } from 'react';
import { ArrowDownRight, MessageSquare, Wrench } from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { HERO_I18N, PortfolioLang } from '../data/portfolioI18n';
import { PortfolioWorkStats } from '../utils/clientToolsLogic';

interface HeroSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  certificationsCount: number;
  workStats: PortfolioWorkStats;
  onGoContact?: () => void;
  onExploreWork?: () => void;
}

export function HeroSection({
  profile,
  lang,
  certificationsCount,
  workStats,
  onGoContact,
  onExploreWork,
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
      className="bg-slate-50 border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-16">
        {/* Split-Screen Editorial Hero */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Typographic Hierarchy */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-xs sm:text-sm font-semibold text-blue-800 tracking-tight mb-4">
              {t.kicker}
            </p>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-navy-900 tracking-tight leading-[1.18] text-balance">
              {lang === 'en' ? t.fullName : profile.fullName}
            </h1>

            <p className="mt-4 text-sm sm:text-base font-medium text-slate-700 leading-relaxed">
              {t.roles.map((role, index) => (
                <span key={role}>
                  {index > 0 && (
                    <span className="mx-2 text-slate-400" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <span>{role}</span>
                </span>
              ))}
            </p>

            <p className="mt-5 text-sm sm:text-base text-slate-600 leading-[1.75] max-w-2xl">
              {lang === 'en' ? t.pitch : profile.headlinePitch}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              {onExploreWork ? (
                <button
                  type="button"
                  onClick={onExploreWork}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <span>{t.ctaCases}</span>
                  <ArrowDownRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <a
                  href="#case-studies"
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <span>{t.ctaCases}</span>
                  <ArrowDownRight className="w-4 h-4" aria-hidden="true" />
                </a>
              )}

              <button
                type="button"
                data-testid="hero-contact-cta"
                onClick={handleContactClick}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <MessageSquare className="w-4 h-4 text-blue-800" aria-hidden="true" />
                <span>{t.ctaContact}</span>
              </button>
            </div>
          </div>

          {/* Right Media Frame (matches left column height on lg) */}
          <div className="lg:col-span-5 flex">
            <figure className="relative w-full aspect-[4/3] lg:aspect-auto lg:h-full min-h-[280px] rounded-xl overflow-hidden bg-navy-900 border border-slate-200">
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
          className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x lg:divide-slate-200"
        >
          <div className="lg:pr-6">
            <p className="text-xs font-medium text-slate-500">{t.statExpTitle}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums">
              {profile.yearsExperience} {t.statExpUnit}
            </p>
            <p className="mt-1 text-xs text-slate-600">{t.statExpSub}</p>
          </div>

          <div className="lg:px-6">
            <p className="text-xs font-medium text-slate-500">{t.statSysTitle}</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums">
              {profile.systemsCount} {t.statSysUnit}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {t.statSysSub} ({certificationsCount} {t.statCertUnit})
            </p>
          </div>

          <div className="lg:px-6">
            <p className="text-xs font-medium text-slate-500">{t.statRepairsTitle}</p>
            <p
              data-testid="hero-stat-repairs"
              className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
            >
              {workStats.completedRepairs.toLocaleString('th-TH')} {t.statRepairsUnit}
            </p>
            <p className="mt-1 text-xs text-slate-600">{t.statRepairsSub}</p>
          </div>

          <div className="lg:pl-6">
            <p className="text-xs font-medium text-slate-500">{t.statPmTitle}</p>
            <p
              data-testid="hero-stat-pm"
              className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-navy-900 tabular-nums"
            >
              {workStats.pmCompleted.toLocaleString('th-TH')} {t.statPmUnit}
            </p>
            <p className="mt-1 text-xs text-slate-600">{t.statPmSub}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
