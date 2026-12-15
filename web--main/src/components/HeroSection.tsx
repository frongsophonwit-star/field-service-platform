import {
  ArrowRight,
  Clock,
  Cpu,
  PackageSearch,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Video,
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
  onOpenRepairRequest: () => void;
  onOpenCustomerTracking: () => void;
  onJumpToRepairPage: () => void;
}

export function HeroSection({
  profile,
  lang,
  onExploreCatalog,
  onOpenRepairRequest,
  onOpenCustomerTracking,
  onJumpToRepairPage,
}: HeroSectionProps) {
  const isEn = lang === 'en';
  const t = HERO_I18N[lang];

  return (
    <section
      id="top"
      data-testid="landing-hero-section"
      className="relative"
    >
      {/* Navy Gradient Enterprise Hero Banner */}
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
                      ? 'TechFlow Core · Power Supply 12V/24V, Electronic PCBs & Curated Parts'
                      : 'TechFlow · ซ่อม Power Supply 12V/24V, บอร์ดอิเล็กทรอนิกส์ และอะไหล่คัดเกรด'
                  }
                />
              </div>

              <EditableText
                as="h1"
                id={`hero.title.${lang}`}
                multiline
                className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-white tracking-tight leading-[1.15] text-balance"
                defaultValue={
                  isEn
                    ? 'TechFlow Precision Electronics Repair & Tested Parts'
                    : 'TechFlow ศูนย์ซ่อม Power Supply 12V/24V บอร์ดอิเล็กทรอนิกส์ & อะไหล่คัดเกรด'
                }
              />

              <EditableText
                as="p"
                id={`hero.subtitle.${lang}`}
                multiline
                className="mt-3 text-sm sm:text-base text-blue-100/90 leading-relaxed max-w-xl"
                defaultValue={
                  isEn
                    ? 'Every board and switching power supply is load-tested on our workbench with video proof before payment. 30-day repair warranty & 24/7 phone tracking.'
                    : 'ตรวจเช็กและเทสต์โหลดจริงบนโต๊ะช่างทุกตัว ส่งคลิปผลเทสต์ก่อนโอน รับประกันงานซ่อม 30 วัน พร้อมเช็กสถานะใบงานและเลขพัสดุได้ 24 ชม.'
                }
              />

              {/* Primary Action CTAs: แจ้งซ่อม / ดูสินค้าทันที */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="hero-open-repair-cta"
                  onClick={onOpenRepairRequest}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-full shadow-lg shadow-blue-950/40 transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-300"
                >
                  <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.cta.repair.${lang}`}
                    defaultValue={isEn ? 'Request Repair (REP-XXXX)' : 'แจ้งซ่อม & ส่งซ่อมบอร์ด'}
                  />
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="hero-open-store-primary-cta"
                  onClick={onExploreCatalog}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-xs rounded-full transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  <ShoppingBag className="w-4 h-4 text-blue-200 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.cta.store.${lang}`}
                    defaultValue={isEn ? 'Browse Parts & Picks' : 'ดูคลังอะไหล่ & สินค้าแนะนำ'}
                  />
                </button>
              </div>
            </div>

            {/* Right Workbench Image */}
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
                      <Cpu className="w-8 h-8 text-blue-300 mb-2.5" aria-hidden="true" />
                      <p className="font-display font-bold text-base text-white">
                        TechFlow Precision Workbench
                      </p>
                      <p className="text-xs text-blue-200 mt-1">
                        Power Supply 12V/24V · บอร์ดอิเล็กทรอนิกส์ · อะไหล่คัดเกรด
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
                        ? `Owner-technician workbench · Call ${profile.phoneDisplay}`
                        : `โต๊ะเทสต์โหลดจริงช่าง TechFlow · โทร. ${profile.phoneDisplay}`
                    }
                  />
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </div>

      {/* Workbench Testing Standards Bar */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 -mt-8 relative z-10 space-y-4">
        <div
          data-testid="workbench-standards-bar"
          className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white rounded-2xl p-4 sm:p-5 shadow-md shadow-slate-900/5 border border-slate-200/80"
        >
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Video className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#0F244A]">
                เทสต์โหลดจริงบนโต๊ะช่าง
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                วัดไฟ 12V/24V และโหลดจริง พร้อมส่งคลิปยืนยันก่อนชำระเงินทุกเคส
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 md:border-l md:border-slate-200 md:pl-4">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#0F244A]">
                รับประกันงานซ่อม 30 วัน
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                คัดอะไหล่เกรดอุตสาหกรรม แจ้งราคาก่อนซ่อมชัดเจน ไม่บานปลาย
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 md:border-l md:border-slate-200 md:pl-4">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#0F244A]">
                เช็กสถานะได้ 24 ชม.
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                กรอกเบอร์โทร 10 หลักตรวจสอบความคืบหน้าใบงาน REP-XXXX และเลขพัสดุทันที
              </p>
            </div>
          </div>
        </div>

        {/* 3 Direct Shortcut Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            data-testid="hero-shortcut-repair"
            onClick={onJumpToRepairPage}
            className="group text-left bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <Wrench className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[#0F244A]">
                แจ้งซ่อม &amp; ส่งซ่อมบอร์ด
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                รับรหัส REP-XXXX พร้อมที่อยู่จัดส่งพัสดุ
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="hero-open-store-cta"
            onClick={onExploreCatalog}
            className="group text-left bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <ShoppingBag className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[#0F244A]">
                คลังอะไหล่ &amp; สินค้าแนะนำ
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                สินค้าพร้อมส่ง QR PromptPay &amp; ลิงก์ Affiliate
              </p>
            </div>
          </button>

          <button
            type="button"
            data-testid="hero-shortcut-tracking"
            onClick={onOpenCustomerTracking}
            className="group text-left bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200/80 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer flex items-center gap-3.5"
          >
            <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <PackageSearch className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-[#0F244A]">
                เช็กสถานะงานซ่อม &amp; พัสดุ
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                ค้นหาด้วยเบอร์โทร 10 หลัก ดูยอดและเลขพัสดุ
              </p>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
