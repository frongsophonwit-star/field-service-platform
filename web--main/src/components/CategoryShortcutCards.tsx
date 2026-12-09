import {
  ArrowRight,
  Bike,
  Code2,
  Cpu,
  Globe,
  KeyRound,
  PackageSearch,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../utils/portfolioLogic';

export type PublicCategoryId = 'store' | 'mep' | 'showroom' | 'software' | 'profile';

interface CategoryShortcutCardsProps {
  lang: PortfolioLang;
  activeCategory: PublicCategoryId;
  availableProductsCount: number;
  availableBikesCount: number;
  siteConfig?: SiteConfig;
  onSelectCategory: (category: PublicCategoryId) => void;
  onOpenElectronicsRepair?: () => void;
  onOpenCustomerPortal?: () => void;
  onOpenCustomerTracking?: () => void;
}

export function CategoryShortcutCards({
  lang,
  activeCategory,
  availableProductsCount,
  availableBikesCount,
  siteConfig = DEFAULT_SITE_CONFIG,
  onSelectCategory,
  onOpenElectronicsRepair,
  onOpenCustomerPortal,
  onOpenCustomerTracking,
}: CategoryShortcutCardsProps) {
  const isEn = lang === 'en';

  return (
    <section
      aria-label={isEn ? 'All-in-One 5 Core Categories' : 'หมวดหมู่บริการและโซลูชันทั้ง 5 หมวดหลัก'}
      data-testid="category-shortcut-cards"
      className="bg-white border-b border-slate-200 py-10 sm:py-12"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-blue-800">
              {isEn
                ? 'All-in-One Technical & Commerce Hub · 5 Main Sections'
                : 'ศูนย์รวมโซลูชันครบวงจร · แบ่งชัดเจน 5 หมวดหลัก'}
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1">
              {isEn ? 'Explore All 5 Solution Categories' : 'ทางลัดเข้าสู่ 5 หมวดบริการและโซลูชันหลัก'}
            </h2>
          </div>

          {(onOpenCustomerTracking || onOpenCustomerPortal) && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onOpenCustomerTracking && (
                <button
                  type="button"
                  data-testid="shortcut-customer-tracking-btn"
                  onClick={onOpenCustomerTracking}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
                >
                  <PackageSearch className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isEn
                      ? 'Customer Portal (Parcels / Repair / Rental Expiry)'
                      : 'สำหรับลูกค้า (เช็กพัสดุ / ยอดผ่อน / สถานะซ่อม / วันหมดอายุเช่าระบบ)'}
                  </span>
                </button>
              )}
              {onOpenCustomerPortal && (
                <button
                  type="button"
                  data-testid="shortcut-customer-portal-btn"
                  onClick={onOpenCustomerPortal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5 text-blue-800 shrink-0" aria-hidden="true" />
                  <span>{isEn ? 'Installment Ledger' : 'เช็กตารางผ่อนรถ'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* 01. คลังอะไหล่ & เครื่องมือช่างแบ่งปัน */}
          {siteConfig.showStore && (
            <article
              data-testid="shortcut-card-store"
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:border-navy-900 hover:shadow-md ${
                activeCategory === 'store'
                  ? 'border-navy-900 ring-1 ring-navy-900/10'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-800">01.</span>
                  <ShoppingBag className="w-4 h-4 text-slate-500" aria-hidden="true" />
                </div>
                <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                  {isEn ? 'Surplus Parts & Gear Store' : 'คลังอะไหล่ & เครื่องมือช่างแบ่งปัน'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isEn
                    ? `${availableProductsCount} ready-to-ship tools & parts, PromptPay QR + slip lock, 7-day warranty.`
                    : `สินค้าพร้อมส่ง ${availableProductsCount} รายการ สแกน QR แนบสลิปล็อกของทันที ประกันใจ 7 วัน`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (activeCategory === 'store') {
                    document.getElementById('surplus-store')?.scrollIntoView({ behavior: 'smooth' });
                  } else {
                    onSelectCategory('store');
                  }
                }}
                className="pt-2.5 border-t border-slate-100 inline-flex items-center justify-between text-xs font-semibold text-navy-900 hover:text-blue-800 transition-colors"
              >
                <span>{isEn ? 'Shop Now' : 'เลือกซื้อสินค้า'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </article>
          )}

          {/* 02. งานช่างอาคาร PM & รับซ่อมอิเล็กทรอนิกส์ */}
          {siteConfig.showMep && (
            <article
              data-testid="shortcut-card-mep"
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:border-navy-900 hover:shadow-md ${
                activeCategory === 'mep'
                  ? 'border-navy-900 ring-1 ring-navy-900/10'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-800">02.</span>
                  <Wrench className="w-4 h-4 text-slate-500" aria-hidden="true" />
                </div>
                <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                  {isEn ? 'Building MEP & PCB Repair' : 'งานช่างอาคาร PM & รับซ่อมอิเล็กทรอนิกส์'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isEn
                    ? '5 building systems, PM planning, field photos & 4-step mail-in electronics repair.'
                    : 'ระบบอาคาร 5 ระบบ แผน PM ภาพหน้างานจริง พร้อมรับซ่อมเครื่องใช้ไฟฟ้า/บอร์ดทางพัสดุ 4 ขั้นตอน'}
                </p>
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectCategory('mep')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:text-blue-800 transition-colors"
                >
                  <span>{isEn ? 'MEP & PM' : 'ดูงานช่าง'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="shortcut-card-electronics-repair"
                  onClick={() =>
                    onOpenElectronicsRepair ? onOpenElectronicsRepair() : onSelectCategory('mep')
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:text-navy-900"
                >
                  <Cpu className="w-3 h-3" aria-hidden="true" />
                  <span>{isEn ? 'Mail-in Repair' : 'ส่งซ่อมพัสดุ'}</span>
                </button>
              </div>
            </article>
          )}

          {/* 03. โชว์รูมรถมอเตอร์ไซค์คัดสภาพ */}
          {siteConfig.showShowroom && (
            <article
              data-testid="shortcut-card-showroom"
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:border-navy-900 hover:shadow-md ${
                activeCategory === 'showroom'
                  ? 'border-navy-900 ring-1 ring-navy-900/10'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-800">03.</span>
                  <Bike className="w-4 h-4 text-slate-500" aria-hidden="true" />
                </div>
                <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                  {isEn ? 'Inspected Motorcycle Showroom' : 'โชว์รูมรถมอเตอร์ไซค์คัดสภาพ'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isEn
                    ? `${availableBikesCount} inspected bikes ready for sale, 6–36 mo calculator & in-app QR booking.`
                    : `พร้อมขาย ${availableBikesCount} คัน คัดสภาพโดยช่าง คำนวณผ่อน 6–36 เดือน และจองผ่านเว็บได้ทันที`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectCategory('showroom')}
                className="pt-2.5 border-t border-slate-100 inline-flex items-center justify-between text-xs font-semibold text-navy-900 hover:text-blue-800 transition-colors"
              >
                <span>{isEn ? 'Browse Bikes' : 'ดูรถพร้อมขาย'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </article>
          )}

          {/* 04. ร้านขายโค้ด เช่าระบบ & แพ็กเกจวางระบบ */}
          {siteConfig.showSoftware && (
            <article
              data-testid="shortcut-card-software"
              className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:border-navy-900 hover:shadow-md ${
                activeCategory === 'software'
                  ? 'border-navy-900 ring-1 ring-navy-900/10'
                  : 'border-slate-200'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-blue-800">04.</span>
                  <Code2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
                </div>
                <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                  {isEn ? 'Code Store & System Rentals' : 'ร้านขายโค้ด เช่าระบบ & แพ็กเกจ'}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {isEn
                    ? 'Buy source code outright, setup/MA packages, or rent SaaS monthly (30d) & yearly (365d).'
                    : 'ซื้อขาดซอร์สโค้ด แพ็กเกจติดตั้ง และเช่าระบบรายเดือน/รายปี (Save More) ชำระผ่าน QR ในเว็บ'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectCategory('software')}
                className="pt-2.5 border-t border-slate-100 inline-flex items-center justify-between text-xs font-semibold text-navy-900 hover:text-blue-800 transition-colors"
              >
                <span>{isEn ? 'Code Store & Rentals' : 'ดูโค้ด & เช่าระบบ'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </article>
          )}

          {/* 05. โปรไฟล์ ผลงาน & โชว์โดเมนระบบทั้งหมด */}
          <article
            data-testid="shortcut-card-profile"
            className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-all duration-150 hover:border-navy-900 hover:shadow-md ${
              activeCategory === 'profile'
                ? 'border-navy-900 ring-1 ring-navy-900/10'
                : 'border-slate-200'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-blue-800">05.</span>
                <Globe className="w-4 h-4 text-slate-500" aria-hidden="true" />
              </div>
              <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                {isEn ? 'Profile & Live System Domains' : 'โปรไฟล์ ผลงาน & โชว์โดเมนระบบ'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {isEn
                  ? '5-year track record (2021–Present), downloadable Resume PDF, live test domains & contact.'
                  : 'รวมโดเมนระบบที่พัฒนา ประสบการณ์ 5 ปี (2564–ปัจจุบัน) ปุ่มดาวน์โหลด Resume และช่องทางติดต่อ'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectCategory('profile')}
              className="pt-2.5 border-t border-slate-100 inline-flex items-center justify-between text-xs font-semibold text-navy-900 hover:text-blue-800 transition-colors"
            >
              <span>{isEn ? 'Profile & Domains' : 'ดูโดเมน & โปรไฟล์'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </article>
        </div>
      </div>
    </section>
  );
}
