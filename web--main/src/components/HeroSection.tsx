import {
  ArrowRight,
  PackageSearch,
  ShoppingBag,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { HERO_I18N, PortfolioLang } from '../data/portfolioI18n';
import { EditableImage } from './EditableImage';
import { EditableText } from './EditableText';

interface HeroSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  onExploreCatalog: () => void;
  onScrollToRoadmap: () => void;
  onOpenRepairRequest?: () => void;
  onOpenCustomerTracking?: () => void;
  onJumpToRepairPage?: () => void;
}

export function HeroSection({
  profile,
  lang,
  onExploreCatalog,
  onScrollToRoadmap,
  onOpenRepairRequest,
  onOpenCustomerTracking,
  onJumpToRepairPage,
}: HeroSectionProps) {
  const isEn = lang === 'en';
  const t = HERO_I18N[lang];

  const handleRepairClick = () => {
    onOpenRepairRequest?.();
  };

  const handleTrackingClick = () => {
    if (onOpenCustomerTracking) {
      onOpenCustomerTracking();
      return;
    }
    onScrollToRoadmap();
  };

  const handleShortcutRepairClick = () => {
    if (onJumpToRepairPage) {
      onJumpToRepairPage();
      return;
    }
    handleRepairClick();
  };

  return (
    <section
      id="top"
      data-testid="landing-hero-section"
      className="relative"
    >
      {/* Navy Gradient Hero Banner */}
      <div className="bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] text-white pt-8 pb-16 sm:pt-12 sm:pb-20 lg:pt-14 lg:pb-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
            {/* Left Copy & CTAs */}
            <div className="lg:col-span-7 flex flex-col justify-center">
              <div className="inline-flex items-center gap-1.5 self-start px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] sm:text-xs font-semibold text-blue-100 mb-4 backdrop-blur-xs">
                <Sparkles className="w-3.5 h-3.5 text-blue-300 shrink-0" aria-hidden="true" />
                <EditableText
                  id={`hero.badge.${lang}`}
                  defaultValue={
                    isEn
                      ? 'Appliances, Electronics PCB & Automotive OBD2'
                      : 'ดูแลเครื่องใช้ไฟฟ้า บอร์ดอิเล็กทรอนิกส์ & รถยนต์'
                  }
                />
              </div>

              <EditableText
                as="h1"
                id={`hero.title.${lang}`}
                multiline
                className="font-display text-3xl sm:text-4xl lg:text-[44px] font-extrabold text-white tracking-tight leading-[1.15] text-balance"
                defaultValue={
                  isEn
                    ? 'Fast, Reliable & Transparent Repair'
                    : 'แจ้งซ่อมง่าย รวดเร็ว ทันใจ'
                }
              />

              <EditableText
                as="p"
                id={`hero.subtitle.${lang}`}
                multiline
                className="mt-3 text-sm sm:text-base text-blue-100/90 leading-relaxed max-w-xl"
                defaultValue={
                  isEn
                    ? 'Owner-operated workshop — real load test video before payment & 24/7 phone tracking.'
                    : 'ช่างเจ้าของตรวจเช็กเองทุกเคส ส่งคลิปเทสต์โหลดจริงก่อนโอน ติดตามสถานะได้ 24 ชม.'
                }
              />

              {/* 2 Clean Action CTAs */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="hero-open-repair-cta"
                  onClick={handleRepairClick}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-full shadow-lg shadow-blue-950/40 transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
                >
                  <EditableText
                    id={`hero.cta.repair.${lang}`}
                    defaultValue={isEn ? 'Request Repair Now' : 'แจ้งซ่อมเลย'}
                  />
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="hero-roadmap-cta"
                  onClick={handleTrackingClick}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-xs rounded-full transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <PackageSearch className="w-4 h-4 text-blue-200 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.cta.track.${lang}`}
                    defaultValue={isEn ? 'Track Status' : 'เช็กสถานะ'}
                  />
                </button>
              </div>
            </div>

            {/* Right Real Technician / Workbench Image */}
            <div className="lg:col-span-5">
              <figure className="relative w-full h-48 sm:h-60 lg:h-68 rounded-2xl overflow-hidden bg-[#09152B] border border-white/15 shadow-2xl">
                <EditableImage
                  id="hero.mainImage"
                  defaultSrc={profile.heroImageUrl || ''}
                  alt={t.photoCaption}
                  className="w-full h-full object-cover object-center"
                  containerClassName="relative w-full h-full"
                  fallback={
                    <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#0F244A] to-[#173A7A] text-blue-100">
                      <Wrench className="w-8 h-8 text-blue-300 mb-2.5" aria-hidden="true" />
                      <p className="font-display font-bold text-base text-white">
                        TechFlow Smart Maintenance
                      </p>
                      <p className="text-xs text-blue-200 mt-1">
                        {isEn
                          ? 'PCB Mail-In Repair · OBD2 PDF · Appliances'
                          : 'ซ่อมบอร์ดส่งพัสดุ · สแกน OBD2 · ซ่อมเครื่องใช้ไฟฟ้า'}
                      </p>
                    </div>
                  }
                />

                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#09152B]/90 via-[#09152B]/50 to-transparent px-4 pt-8 pb-3 text-white">
                  <EditableText
                    as="p"
                    id={`hero.caption.${lang}`}
                    className="text-[11px] sm:text-xs font-medium text-blue-100 truncate"
                    defaultValue={
                      isEn
                        ? 'Owner-technician workbench · Call 080-384-8064'
                        : 'โต๊ะซ่อมช่างเจ้าของร้าน · โทร. 080-384-8064'
                    }
                  />
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Shortcut Cards Overlapping Bottom Edge of Hero */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-10 sm:-mt-12 relative z-10">
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <button
            type="button"
            data-testid="hero-shortcut-repair"
            onClick={handleShortcutRepairClick}
            className="group text-center sm:text-left bg-white rounded-2xl p-3 sm:p-5 shadow-md shadow-slate-900/5 border border-slate-200/80 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3.5"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <Wrench className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-bold text-[#0F244A] leading-snug">
                {isEn ? 'Board & Mail-In Repair' : 'แจ้งซ่อม / ส่งซ่อมบอร์ด'}
              </h2>
              <p className="hidden sm:block mt-1 text-xs text-slate-500 line-clamp-1">
                {isEn ? 'Free check & test video' : 'ตรวจเช็กฟรี ส่งพัสดุทั่วประเทศ'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="hero-open-store-cta"
            onClick={onExploreCatalog}
            className="group text-center sm:text-left bg-white rounded-2xl p-3 sm:p-5 shadow-md shadow-slate-900/5 border border-slate-200/80 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3.5"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-bold text-[#0F244A] leading-snug">
                {isEn ? 'Parts & Partner Store' : 'คลังอะไหล่ & ร้านแนะนำ'}
              </h2>
              <p className="hidden sm:block mt-1 text-xs text-slate-500 line-clamp-1">
                {isEn ? 'Tested parts ready to ship' : 'อะไหล่เทสต์จริง พร้อมส่งทุกวัน'}
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="hero-shortcut-tracking"
            onClick={handleTrackingClick}
            className="group text-center sm:text-left bg-white rounded-2xl p-3 sm:p-5 shadow-md shadow-slate-900/5 border border-slate-200/80 hover:border-blue-300 hover:shadow-lg transition-all cursor-pointer flex flex-col sm:flex-row items-center sm:items-start gap-2 sm:gap-3.5"
          >
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <PackageSearch className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xs sm:text-sm font-bold text-[#0F244A] leading-snug">
                {isEn ? 'Track Repair Status' : 'เช็กสถานะงานซ่อม'}
              </h2>
              <p className="hidden sm:block mt-1 text-xs text-slate-500 line-clamp-1">
                {isEn ? 'Search by phone number' : 'ค้นหาด้วยเบอร์โทร 10 หลัก'}
              </p>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
