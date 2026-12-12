import { useState } from 'react';
import { ArrowDownRight, ShoppingBag, Wrench } from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { HERO_I18N, PortfolioLang } from '../data/portfolioI18n';

interface HeroSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  onExploreCatalog: () => void;
  onScrollToRoadmap: () => void;
}

export function HeroSection({
  profile,
  lang,
  onExploreCatalog,
  onScrollToRoadmap,
}: HeroSectionProps) {
  const [imageError, setImageError] = useState(false);
  const isEn = lang === 'en';
  const t = HERO_I18N[lang];

  return (
    <section
      id="top"
      data-testid="landing-hero-section"
      className="bg-white border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Typographic Hierarchy */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900 mb-4">
              <span>
                {isEn
                  ? 'Live Early Access Platform · Sales, Field Services & Operations'
                  : 'เปิดใช้งานจริงช่วง Early Access (Beta) · ครบจบทั้งงานขายและงานช่าง'}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-4xl lg:text-[42px] font-bold text-navy-900 tracking-tight leading-[1.2] text-balance">
              {isEn
                ? 'One Hub for Sales, Technician Services, Spare Parts & Field Operations'
                : 'ศูนย์รวมงานขาย บริการช่าง อะไหล่ และการพัฒนาระบบบริหารงานภาคสนาม'}
            </h1>

            <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl line-clamp-3 sm:line-clamp-2">
              {isEn
                ? 'Shop bench-tested parts and workshop gear, book building or PCB repair, and follow our Early Access field-service platform as new modules roll out.'
                : 'เลือกซื้ออะไหล่และเครื่องมือช่างคัดสภาพ ใช้บริการช่างอาคารและรับซ่อมบอร์ด พร้อมขอใบเสนอราคาและติดตามแผนพัฒนาระบบทีมช่างภาคสนามได้ในที่เดียว'}
            </p>

            {/* Exactly 2 Main Action Buttons */}
            <div className="mt-7 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
              <button
                type="button"
                data-testid="hero-open-store-cta"
                onClick={onExploreCatalog}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-navy-900 rounded-xl hover:bg-navy-800 transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {isEn ? 'Explore Products & Services' : 'ดูสินค้าและบริการ'}
                </span>
              </button>

              <button
                type="button"
                data-testid="hero-roadmap-cta"
                onClick={onScrollToRoadmap}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-navy-900 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200 transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <ArrowDownRight className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                <span>
                  {isEn ? 'Track System Progress' : 'ติดตามความคืบหน้าระบบ'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Visual Frame */}
          <div className="lg:col-span-5">
            <figure className="relative w-full h-52 sm:h-64 lg:h-72 rounded-2xl overflow-hidden bg-slate-900 border border-slate-300 shadow-sm">
              {!imageError && profile.heroImageUrl ? (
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
                  <p className="font-display font-semibold text-base">
                    Tech Flow Field Service Platform
                  </p>
                  <p className="text-xs text-slate-300 mt-1">
                    {isEn
                      ? 'Sales · Technician Services · Spare Parts · Field Platform'
                      : 'งานขาย · บริการช่าง · อะไหล่ · ระบบบริหารงานภาคสนาม'}
                  </p>
                </div>
              )}

              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-950/90 via-navy-950/55 to-transparent px-5 pt-10 pb-4 text-white">
                <p className="text-xs font-medium text-slate-100">
                  {isEn
                    ? 'Field engineering, spare parts & digital operations built from real job-site workflows'
                    : 'งานช่างระบบอาคาร อะไหล่คัดสภาพ และแพลตฟอร์มภาคสนามจากหน้างานจริง'}
                </p>
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
