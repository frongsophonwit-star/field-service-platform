import { Bike, Code2, ShoppingBag, User, Wrench } from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { DEFAULT_SITE_CONFIG, SiteConfig } from '../utils/portfolioLogic';
import { PublicCategoryId } from './CategoryShortcutCards';

interface MobileBottomNavProps {
  lang: PortfolioLang;
  activeCategory: PublicCategoryId;
  siteConfig?: SiteConfig;
  onSelectCategory: (category: PublicCategoryId) => void;
}

const MOBILE_TABS: Array<{
  id: PublicCategoryId;
  labelTh: string;
  labelEn: string;
  icon: typeof User;
}> = [
  { id: 'store', labelTh: 'อะไหล่', labelEn: 'Parts', icon: ShoppingBag },
  { id: 'mep', labelTh: 'งานช่าง', labelEn: 'MEP', icon: Wrench },
  { id: 'showroom', labelTh: 'รถมือ 2', labelEn: 'Bikes', icon: Bike },
  { id: 'software', labelTh: 'โค้ด/เช่า', labelEn: 'Code', icon: Code2 },
  { id: 'profile', labelTh: 'โปรไฟล์', labelEn: 'Profile', icon: User },
];

export function MobileBottomNav({
  lang,
  activeCategory,
  siteConfig = DEFAULT_SITE_CONFIG,
  onSelectCategory,
}: MobileBottomNavProps) {
  const visibleTabs = MOBILE_TABS.filter((tab) => {
    if (tab.id === 'mep') return siteConfig.showMep;
    if (tab.id === 'software') return siteConfig.showSoftware;
    if (tab.id === 'store') return siteConfig.showStore;
    if (tab.id === 'showroom') return siteConfig.showShowroom;
    return true;
  });

  const gridColsClass =
    visibleTabs.length === 5
      ? 'grid-cols-5'
      : visibleTabs.length === 4
        ? 'grid-cols-4'
        : visibleTabs.length === 3
          ? 'grid-cols-3'
          : visibleTabs.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-1';

  return (
    <nav
      aria-label={lang === 'en' ? 'Mobile quick navigation' : 'แถบเมนูหลักบนมือถือ'}
      data-testid="mobile-bottom-nav"
      className="mobile-bottom-nav-safe lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe no-print"
    >
      <div className={`grid ${gridColsClass} h-16 max-w-lg mx-auto`}>
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`mobile-nav-${tab.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectCategory(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
                active
                  ? 'text-navy-900 font-semibold'
                  : 'text-slate-500 font-medium hover:text-navy-900'
              }`}
            >
              <span
                className={`inline-flex items-center justify-center w-9 h-6 rounded-md transition-colors ${
                  active ? 'bg-slate-100 text-blue-800' : 'text-slate-500'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="w-full px-0.5 text-center text-[11px] leading-none truncate">
                {lang === 'en' ? tab.labelEn : tab.labelTh}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
