import { ReactNode, useEffect, useState } from 'react';
import {
  Building2,
  Download,
  ExternalLink,
  LogOut,
  Menu,
  MessageCircle,
  PackageSearch,
  Phone,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  MOBILE_BOTTOM_NAV_ITEMS,
  STAFF_BACKEND_URL,
  WebNavId,
  WebNavItem,
} from '../config/webNavigation';
import { EditableText } from './EditableText';
import { TechFlowLogo } from './TechFlowLogo';

interface WebAppShellProps {
  activeNavId: WebNavId;
  activeNavItem: WebNavItem;
  storefrontItems: WebNavItem[];
  ownerItems: WebNavItem[];
  isOwnerMode: boolean;
  staffAppUrl?: string;
  phoneDisplay?: string;
  phoneHref?: string;
  lineId?: string;
  topBanners?: ReactNode;
  onSelectNav: (id: WebNavId) => void;
  onOpenRepairRequest: () => void;
  onOpenTracking: () => void;
  onOpenClientPortal?: () => void;
  onBackupJson: () => void;
  onLockOwnerMode: () => void;
  onFooterSecretTap: () => void;
  onGoContact: () => void;
  children: ReactNode;
}

export function WebAppShell({
  activeNavId,
  activeNavItem,
  storefrontItems,
  ownerItems,
  isOwnerMode,
  staffAppUrl,
  phoneDisplay = '080-384-8064',
  phoneHref = 'tel:0803848064',
  lineId = '@techflow.official',
  topBanners,
  onSelectNav,
  onOpenRepairRequest,
  onOpenTracking,
  onOpenClientPortal,
  onBackupJson,
  onLockOwnerMode,
  onFooterSecretTap,
  onGoContact,
  children,
}: WebAppShellProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const resolvedStaffUrl = staffAppUrl?.trim() || STAFF_BACKEND_URL;
  const lineHref = `https://line.me/ti/p/~${encodeURIComponent(lineId)}`;

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen]);

  const handleNavClick = (id: WebNavId) => {
    onSelectNav(id);
    setMobileDrawerOpen(false);
  };

  const renderSidebarNav = () => (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        {/* Navy Gradient Brand Header */}
        <div className="bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] px-4 py-5 text-white">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleNavClick('home')}
              className="flex min-w-0 items-center gap-3 text-left rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 cursor-pointer"
            >
              <TechFlowLogo
                variant="center"
                size={40}
                className="shrink-0 rounded-xl shadow-md ring-1 ring-white/15"
              />
              <div className="min-w-0">
                <div className="truncate font-display text-base font-extrabold tracking-tight leading-tight text-white">
                  TechFlow
                </div>
                <div className="truncate text-[10px] font-bold tracking-[0.14em] text-blue-200 uppercase mt-0.5">
                  SMART MAINTENANCE
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="ปิดแถบเมนู"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 lg:hidden cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Navigation Lists */}
        <div className="p-3.5 space-y-5">
          {/* Storefront Menu Group */}
          <div>
            <p className="px-3 pb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              เมนูบริการ
            </p>
            <nav aria-label="เมนูหน้าร้าน" className="space-y-1">
              {storefrontItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`sidebar-nav-${item.id}`}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavClick(item.id)}
                    className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-[#0F244A]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon
                        className={`w-5 h-5 shrink-0 ${
                          isActive ? 'text-white' : 'text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Owner Menu Group (Visible ONLY when Owner Mode is unlocked) */}
          {isOwnerMode && ownerItems.length > 0 && (
            <div className="border-t border-slate-200/80 pt-4">
              <p className="flex items-center gap-1.5 px-3 pb-1.5 text-[11px] font-bold tracking-wider text-blue-700 uppercase">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                จัดการร้าน (Owner)
              </p>
              <nav aria-label="เมนูจัดการร้าน" className="space-y-1">
                {ownerItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNavId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`sidebar-nav-${item.id}`}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => handleNavClick(item.id)}
                      className={`flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-[#0F244A]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={`w-5 h-5 shrink-0 ${
                            isActive ? 'text-white' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-red-600 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </div>

      {/* Sidebar Bottom Contact Card + Primary CTA */}
      <div className="p-3.5 space-y-2.5 border-t border-slate-200/80 bg-slate-50/70">
        {/* Contact Card */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500">ติดต่อเรา</span>
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          </div>
          <a
            href={phoneHref}
            className="flex items-center gap-2 font-mono text-sm font-bold text-[#0F244A] hover:text-blue-600 transition-colors"
          >
            <Phone className="h-3.5 w-3.5 text-blue-600 shrink-0" aria-hidden="true" />
            <span>{phoneDisplay}</span>
          </a>
          <a
            href={lineHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 text-xs font-bold text-white transition-colors"
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>แชท LINE คุยกับช่าง</span>
          </a>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={() => {
            setMobileDrawerOpen(false);
            onOpenRepairRequest();
          }}
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>แจ้งซ่อมบอร์ดใหม่</span>
        </button>

        {/* Owner Quick Controls */}
        {isOwnerMode && (
          <div className="pt-1 space-y-1.5 border-t border-slate-200/80">
            <a
              href={resolvedStaffUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-700 transition hover:bg-blue-100"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>เปิดระบบหลังบ้านช่าง</span>
            </a>
            {onOpenClientPortal && (
              <button
                type="button"
                data-testid="sidebar-client-portal-btn"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenClientPortal();
                }}
                className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-[#0F244A] cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                <span>พอร์ทัลลูกค้าองค์กร (Client Portal)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                onLockOwnerMode();
              }}
              className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>ออกจากโหมด Owner</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] min-w-0 overflow-x-clip bg-[#F4F7FB] text-slate-900">
      <div className="flex min-h-[100dvh]">
        {/* Desktop Left Sidebar (260px, sticky) */}
        <aside
          aria-label="แถบนำทางหลัก"
          className="no-print scrollbar-thin hidden w-[260px] shrink-0 border-r border-slate-200/80 bg-white lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:flex-col lg:overflow-y-auto"
        >
          {renderSidebarNav()}
        </aside>

        {/* Mobile Slide-Over Sidebar Drawer */}
        {mobileDrawerOpen && (
          <div
            className="no-print fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="เมนูนำทางมือถือ"
          >
            <div
              className="fixed inset-0 bg-[#09152B]/50 backdrop-blur-xs transition-opacity"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="scrollbar-thin relative z-10 flex h-full w-[276px] max-w-[85vw] flex-col overflow-y-auto bg-white shadow-2xl">
              {renderSidebarNav()}
            </aside>
          </div>
        )}

        {/* Main Viewport Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky Top Header Bar */}
          <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
            <div className="grid grid-cols-[auto_1fr_auto] lg:flex h-[60px] lg:h-16 items-center lg:justify-between gap-2 px-3.5 lg:px-6">
              {/* Left: Mobile Drawer Button (and Desktop Page Title) */}
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  data-testid="mobile-menu-trigger"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="เปิดเมนูหลัก"
                  aria-expanded={mobileDrawerOpen}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden cursor-pointer"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </button>
                <div className="hidden lg:block min-w-0">
                  <h1 className="truncate font-display text-lg font-bold tracking-tight text-[#0F244A]">
                    {activeNavItem.label}
                  </h1>
                </div>
              </div>

              {/* Center on Mobile: Compact TF Brand Mark + Active Page Title */}
              <div className="min-w-0 flex items-center justify-center gap-2 lg:hidden">
                <TechFlowLogo
                  variant="center"
                  size={24}
                  className="shrink-0 rounded-md shadow-xs"
                />
                <h1 className="truncate font-display text-[15px] font-bold tracking-tight text-[#0F244A]">
                  {activeNavItem.label}
                </h1>
              </div>

              {/* Right: Quick Actions & Owner Controls */}
              <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2">
                {isOwnerMode && (
                  <>
                    <span
                      data-testid="header-owner-badge"
                      className="hidden items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 sm:inline-flex"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Owner
                    </span>

                    <a
                      href={resolvedStaffUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="header-staff-backend-link"
                      title="เปิดระบบหลังบ้านช่าง (staff-main)"
                      className="inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-2.5 text-xs font-bold text-blue-700 transition hover:bg-blue-100 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">หลังบ้าน</span>
                    </a>

                    <button
                      type="button"
                      data-testid="header-owner-backup-btn"
                      onClick={onBackupJson}
                      title="สำรองข้อมูลทั้งหมดเป็นไฟล์ .json"
                      className="hidden md:inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>สำรอง .json</span>
                    </button>

                    <button
                      type="button"
                      data-testid="header-owner-logout-btn"
                      onClick={onLockOwnerMode}
                      title="ออกจากโหมด Owner"
                      className="hidden lg:inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden xl:inline">ออกจากโหมด Owner</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  data-testid="header-tracking-btn"
                  onClick={onOpenTracking}
                  className={`hidden sm:inline-flex h-9 lg:h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    activeNavId === 'tracking'
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <PackageSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>เช็กสถานะ</span>
                </button>

                <button
                  type="button"
                  data-testid="header-new-repair-btn"
                  onClick={onOpenRepairRequest}
                  className="inline-flex h-9 lg:h-10 items-center gap-1 rounded-xl bg-blue-600 hover:bg-blue-700 px-3 lg:px-3.5 text-xs font-bold text-white shadow-sm transition whitespace-nowrap cursor-pointer"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>แจ้งซ่อม</span>
                </button>
              </div>
            </div>
          </header>

          {/* Optional Top Banners (Site Announcement) */}
          {topBanners}

          {/* Main Content Canvas */}
          <main className="flex-1 bg-[#F4F7FB] pb-28 lg:pb-10">
            {children}
          </main>

          {/* Clean Navy Footer with Secret 5-Tap Owner Door (No cursor-pointer) */}
          <footer className="no-print border-t border-slate-800 bg-[#09152B] text-slate-300 pt-6 pb-28 lg:pb-6">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <p onClick={onFooterSecretTap} className="select-none text-center sm:text-left">
                <EditableText
                  id="footer.compact.info"
                  defaultValue="Tech Flow · โสภณวิชญ์ สุขสวัสดิ์ · โทร. 080-384-8064 · Line: @techflow.official"
                />
              </p>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onGoContact}
                  className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  ช่องทางติดต่อ
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (4 Tabs, No Account Tab) */}
      <nav
        aria-label="แถบเมนูหลักบนมือถือ"
        data-testid="mobile-bottom-nav"
        className="mobile-bottom-nav-safe lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_16px_rgba(15,36,74,0.06)] pb-safe no-print"
      >
        <div className="grid grid-cols-4 h-[68px] max-w-lg mx-auto">
          {MOBILE_BOTTOM_NAV_ITEMS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeNavId === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`mobile-nav-${tab.id}`}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavClick(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
                  isActive
                    ? 'text-blue-600 font-bold'
                    : 'text-slate-500 font-medium hover:text-[#0F244A]'
                }`}
              >
                {isActive && (
                  <span
                    className="absolute top-0 inset-x-4 h-[2.5px] rounded-b-full bg-blue-600"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={`inline-flex items-center justify-center w-11 h-7 rounded-full transition-colors ${
                    isActive ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <span className="w-full px-0.5 text-center leading-none truncate">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
