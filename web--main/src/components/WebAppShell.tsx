import { ReactNode, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  LogOut,
  Menu,
  PackageSearch,
  Plus,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  STAFF_BACKEND_URL,
  WebNavId,
  WebNavItem,
} from '../config/webNavigation';
import { EditableText } from './EditableText';

interface WebAppShellProps {
  activeNavId: WebNavId;
  activeNavItem: WebNavItem;
  storefrontItems: WebNavItem[];
  ownerItems: WebNavItem[];
  isOwnerMode: boolean;
  topBanners?: ReactNode;
  onSelectNav: (id: WebNavId) => void;
  onOpenRepairRequest: () => void;
  onOpenTracking: () => void;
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
  topBanners,
  onSelectNav,
  onOpenRepairRequest,
  onOpenTracking,
  onBackupJson,
  onLockOwnerMode,
  onFooterSecretTap,
  onGoContact,
  children,
}: WebAppShellProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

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
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-5">
        {/* Brand Block */}
        <div className="flex items-center justify-between gap-2 px-1.5 pb-1">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex min-w-0 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 rounded-xl"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
              <Wrench className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-base font-extrabold leading-tight text-slate-900">
                TechFlow
              </div>
              <div className="truncate text-[11px] font-medium text-slate-500">
                อะไหล่ช่าง · ส่งซ่อม · ระบบหน้างาน
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            aria-label="ปิดแถบเมนู"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Storefront Menu Group */}
        <div>
          <p className="px-3 pb-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
            เมนูหน้าร้าน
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
                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                    isActive
                      ? 'bg-blue-700 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-blue-100 text-blue-800'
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
          <div className="border-t border-slate-200 pt-4">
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
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                      isActive
                        ? 'bg-blue-700 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-200/70'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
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

      {/* Sidebar Bottom Quick Actions */}
      <div className="mt-6 space-y-2 border-t border-slate-200 pt-4">
        {isOwnerMode ? (
          <>
            <a
              href={STAFF_BACKEND_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50/80 px-3 text-xs font-bold text-blue-800 transition hover:bg-blue-100"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              เปิดระบบหลังบ้านช่าง
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileDrawerOpen(false);
                onLockOwnerMode();
              }}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ออกจากโหมด Owner
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMobileDrawerOpen(false);
              onOpenRepairRequest();
            }}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-3 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800"
          >
            <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
            แจ้งซ่อมบอร์ดใหม่
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] min-w-0 overflow-x-clip bg-slate-100/80 text-slate-900">
      <div className="flex min-h-[100dvh]">
        {/* Desktop Left Sidebar (260px, sticky) */}
        <aside
          aria-label="แถบนำทางหลัก"
          className="no-print hidden w-[260px] shrink-0 border-r border-slate-200 bg-slate-50/90 lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:flex-col lg:overflow-y-auto"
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
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
              onClick={() => setMobileDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex h-full w-[280px] max-w-[85vw] flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 shadow-2xl">
              {renderSidebarNav()}
            </aside>
          </div>
        )}

        {/* Main Viewport Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Sticky Top Header Bar */}
          <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
            <div className="flex min-h-14 items-center justify-between gap-2 px-3.5 py-2 lg:min-h-16 lg:px-6">
              {/* Left: Mobile Hamburger + Active Page Title */}
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  data-testid="mobile-menu-trigger"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="เปิดเมนูหลัก"
                  aria-expanded={mobileDrawerOpen}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 lg:hidden"
                >
                  <Menu className="h-5 w-5" aria-hidden="true" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate text-[15px] font-bold tracking-tight text-slate-900 lg:text-lg">
                    {activeNavItem.label}
                  </h1>
                </div>
              </div>

              {/* Right: Quick Actions & Owner Controls */}
              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {isOwnerMode && (
                  <>
                    <span
                      data-testid="header-owner-badge"
                      className="hidden items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-800 sm:inline-flex"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Owner
                    </span>

                    <a
                      href={STAFF_BACKEND_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="header-staff-backend-link"
                      title="เปิดระบบหลังบ้านช่าง (staff-main)"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50/90 px-2.5 text-xs font-bold text-indigo-800 transition hover:bg-indigo-100 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden md:inline">หลังบ้าน</span>
                    </a>

                    <button
                      type="button"
                      data-testid="header-owner-backup-btn"
                      onClick={onBackupJson}
                      title="สำรองข้อมูลทั้งหมดเป็นไฟล์ .json"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="hidden md:inline">สำรอง .json</span>
                    </button>

                    <button
                      type="button"
                      data-testid="header-owner-logout-btn"
                      onClick={onLockOwnerMode}
                      title="ออกจากโหมด Owner"
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap"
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
                  className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition whitespace-nowrap ${
                    activeNavId === 'tracking'
                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <PackageSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">เช็กสถานะ</span>
                </button>

                <button
                  type="button"
                  data-testid="header-new-repair-btn"
                  onClick={onOpenRepairRequest}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 whitespace-nowrap"
                >
                  <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>แจ้งซ่อมใหม่</span>
                </button>
              </div>
            </div>
          </header>

          {/* Optional Top Banners (Early Access / Site Announcement) */}
          {topBanners}

          {/* Main Content Canvas */}
          <main className="flex-1 bg-slate-100/80">
            {children}
          </main>

          {/* Clean Footer with Secret 5-Tap Owner Door (No "สำหรับเจ้าของระบบ" link) */}
          <footer className="no-print border-t border-slate-200 bg-slate-950 text-slate-300 py-5">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
              <p onClick={onFooterSecretTap} className="select-none">
                <EditableText
                  id="footer.compact.info"
                  defaultValue="Tech Flow · โสภณวิชญ์ สุขสวัสดิ์ · โทร. 080-384-8064 · Line: @techflow.official"
                />
              </p>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={onGoContact}
                  className="text-slate-300 hover:text-white transition-colors"
                >
                  ช่องทางติดต่อ
                </button>
              </div>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
