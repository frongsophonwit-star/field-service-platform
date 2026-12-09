import { useState } from 'react';
import { Menu, PackageSearch, X } from 'lucide-react';
import { HEADER_I18N, PortfolioLang } from '../data/portfolioI18n';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../utils/portfolioLogic';
import { PublicCategoryId } from './CategoryShortcutCards';
import { PWAInstallButton, ShareAppButton } from './PWAControls';

interface HeaderProps {
  lang: PortfolioLang;
  activeCategory: PublicCategoryId;
  siteConfig?: SiteConfig;
  onSelectCategory: (category: PublicCategoryId) => void;
  onGoContact: () => void;
  onOpenCustomerPortal: () => void;
  onChangeLang: (lang: PortfolioLang) => void;
  isOwnerMode?: boolean;
  liveEditEnabled?: boolean;
  onToggleLiveEdit?: (enabled: boolean) => void;
  onOpenCms?: () => void;
}

const CATEGORY_TABS: Array<{
  id: PublicCategoryId;
  num: string;
  labelTh: string;
  shortTh: string;
  labelEn: string;
}> = [
  {
    id: 'store',
    num: '01',
    labelTh: '01. คลังอะไหล่ & เครื่องมือช่างแบ่งปัน',
    shortTh: '01. คลังอะไหล่',
    labelEn: '01. Parts Store',
  },
  {
    id: 'mep',
    num: '02',
    labelTh: '02. รับซ่อมบอร์ดอิเล็กทรอนิกส์ทางพัสดุ',
    shortTh: '02. รับซ่อมบอร์ดทางพัสดุ',
    labelEn: '02. Mail-in Board Repair',
  },
  {
    id: 'showroom',
    num: '03',
    labelTh: '03. โชว์รูมรถมอเตอร์ไซค์คัดสภาพ',
    shortTh: '03. โชว์รูมรถ',
    labelEn: '03. Showroom',
  },
  {
    id: 'software',
    num: '04',
    labelTh: '04. ร้านขายโค้ด เช่าระบบ & แพ็กเกจ',
    shortTh: '04. โค้ด & เช่าระบบ',
    labelEn: '04. Code & SaaS',
  },
  {
    id: 'profile',
    num: '05',
    labelTh: '05. โปรไฟล์ ผลงาน & โชว์โดเมนระบบ',
    shortTh: '05. โปรไฟล์ & โดเมน',
    labelEn: '05. Profile',
  },
];

export function Header({
  lang,
  activeCategory,
  siteConfig = DEFAULT_SITE_CONFIG,
  onSelectCategory,
  onGoContact,
  onOpenCustomerPortal,
  onChangeLang,
  isOwnerMode = false,
  liveEditEnabled = false,
  onToggleLiveEdit,
  onOpenCms,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const t = HEADER_I18N[lang];
  const visibleTabs = CATEGORY_TABS.filter((tab) => {
    if (tab.id === 'mep') return siteConfig.showMep;
    if (tab.id === 'software') return siteConfig.showSoftware;
    if (tab.id === 'store') return siteConfig.showStore;
    if (tab.id === 'showroom') return siteConfig.showShowroom;
    return true;
  });

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200 no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectCategory(siteConfig.showStore ? 'store' : 'profile')}
          className="font-display text-base sm:text-lg font-bold tracking-tight text-navy-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 rounded-sm cursor-pointer"
        >
          {t.brandName}
        </button>

        {/* Zone 2: 5 Ordered Clean Single-Line Category Navigation Tabs */}
        <nav
          aria-label={t.navAria}
          data-testid="main-category-nav"
          className="hidden lg:flex items-center gap-3.5 text-[13px] font-medium text-slate-600"
        >
          {visibleTabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`nav-cat-${tab.id}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectCategory(tab.id)}
                className={`whitespace-nowrap shrink-0 py-1.5 border-b-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 cursor-pointer ${
                  active
                    ? 'border-navy-900 text-navy-900 font-semibold'
                    : 'border-transparent hover:text-navy-900'
                }`}
              >
                {lang === 'en' ? tab.labelEn : tab.shortTh}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact TH/EN toggle + Customer Portal CTA + Contact CTA + mobile toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-mono font-semibold"
          >
            <button
              type="button"
              data-testid="lang-btn-th"
              aria-pressed={lang === 'th'}
              onClick={() => onChangeLang('th')}
              className={`px-2 py-1 rounded-md transition-colors ${
                lang === 'th'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-500 hover:text-navy-900'
              }`}
            >
              TH
            </button>
            <button
              type="button"
              data-testid="lang-btn-en"
              aria-pressed={lang === 'en'}
              onClick={() => onChangeLang('en')}
              className={`px-2 py-1 rounded-md transition-colors ${
                lang === 'en'
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-500 hover:text-navy-900'
              }`}
            >
              EN
            </button>
          </div>

          <div className="hidden xl:block">
            <PWAInstallButton variant="header" lang={lang} />
          </div>

          <button
            type="button"
            data-testid="header-customer-portal-btn"
            onClick={onOpenCustomerPortal}
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-800 border border-blue-800 rounded-lg hover:bg-blue-900 transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            <PackageSearch className="w-3.5 h-3.5 text-white" aria-hidden="true" />
            <span>{lang === 'en' ? 'Customer Portal' : 'เช็กสถานะลูกค้า'}</span>
          </button>

          <button
            type="button"
            onClick={onGoContact}
            className="hidden sm:inline-flex items-center justify-center px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {t.cta}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={mobileMenuOpen ? t.closeMenu : t.openMenu}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 text-navy-900 hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Category Drawer */}
      {mobileMenuOpen && (
        <nav
          id="mobile-navigation"
          aria-label={t.navAria}
          className="lg:hidden bg-white border-t border-slate-200 px-4 py-4 space-y-1 shadow-sm"
        >
          {visibleTabs.map((tab) => {
            const active = activeCategory === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onSelectCategory(tab.id);
                  setMobileMenuOpen(false);
                }}
                className={`block w-full text-left px-3 py-3 text-sm rounded-lg transition-colors ${
                  active
                    ? 'bg-slate-100 text-navy-900 font-semibold'
                    : 'text-slate-700 font-medium hover:text-navy-900 hover:bg-slate-50'
                }`}
              >
                {lang === 'en' ? tab.labelEn : tab.labelTh}
              </button>
            );
          })}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <PWAInstallButton
              variant="compact"
              lang={lang}
              label={lang === 'en' ? 'Install on Mobile' : 'ติดตั้งลงมือถือ (App)'}
            />
            <ShareAppButton lang={lang} />
          </div>
          <div className="pt-2 space-y-2">
            {isOwnerMode && (
              <label className="w-full flex items-center justify-between gap-3 px-3 py-2 text-sm rounded-lg bg-slate-50">
                <span>เปิดโหมดแก้ไขหน้าเว็บสด</span>
                <input
                  type="checkbox"
                  checked={liveEditEnabled}
                  onChange={(event) => onToggleLiveEdit?.(event.target.checked)}
                />
              </label>
            )}
            {isOwnerMode && liveEditEnabled && (
              <button
                type="button"
                onClick={() => {
                  onOpenCms?.();
                  setMobileMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-sm font-semibold text-blue-800 bg-blue-50 rounded-lg"
              >
                ✏️ แก้ไขเนื้อหาเว็บ
              </button>
            )}
            <button
              type="button"
              data-testid="mobile-customer-portal-btn"
              onClick={() => {
                onOpenCustomerPortal();
                setMobileMenuOpen(false);
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-navy-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors"
            >
              <PackageSearch className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <span>
                {lang === 'en'
                  ? 'Customer Portal (Parcel / Repair / Expiry)'
                  : 'สำหรับลูกค้า (เช็กพัสดุ / ยอดผ่อน / ซ่อม / วันหมดอายุเช่าระบบ)'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onGoContact();
                setMobileMenuOpen(false);
              }}
              className="block w-full text-center px-4 py-3 text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              {t.cta}
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}

function isEnLabel(lang: PortfolioLang): string {
  return lang === 'en' ? 'Quick category switcher' : 'แถบสลับหมวดหมู่ด่วน';
}
