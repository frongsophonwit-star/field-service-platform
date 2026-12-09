import React, { createContext, useContext, useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, X, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallContextValue {
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  canInstall: boolean;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  triggerInstall: () => Promise<void>;
}

const PWAInstallContext = createContext<PWAInstallContextValue | null>(null);

export function PWAInstallProvider({ children }: { children: React.ReactNode }) {
  const { isInstallable, isInstalled, isIOS, canInstall, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const triggerInstall = async () => {
    if (isInstalled) return;
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <PWAInstallContext.Provider
      value={{
        isInstallable,
        isInstalled,
        isIOS,
        canInstall,
        bannerDismissed,
        dismissBanner: () => setBannerDismissed(true),
        triggerInstall,
      }}
    >
      {children}

      {/* iOS / iPadOS Safari 2-Step Home Screen Install Modal */}
      {showIOSGuide && !isInstalled && (
        <div
          className="no-print fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-guide-title"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-5 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="EngHelper"
                  className="w-10 h-10 rounded-lg border border-slate-200 shrink-0"
                />
                <div>
                  <h3 id="ios-install-guide-title" className="text-sm font-semibold text-slate-900">
                    ติดตั้ง EngHelper บน iPhone / iPad
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">เปิดใช้งานเต็มจอเหมือนแอปจริงใน 2 ขั้นตอน</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="ปิดหน้าต่างแนะนำการติดตั้ง"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-2.5">
              <li className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" />
                </div>
                <div className="text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900">1. กดปุ่มแชร์ (Share) ด้านล่าง</p>
                  <p className="mt-0.5">แตะไอคอนสี่เหลี่ยมมีลูกศรชี้ขึ้นที่แถบเครื่องมือด้านล่างของ Safari</p>
                </div>
              </li>
              <li className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" />
                </div>
                <div className="text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900">2. เลือก &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo;</p>
                  <p className="mt-0.5">เลื่อนลงและแตะ Add to Home Screen จากนั้นกด &ldquo;เพิ่ม&rdquo; มุมขวาบน</p>
                </div>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] py-2.5 px-4 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}
    </PWAInstallContext.Provider>
  );
}

export function usePWAInstallContext(): PWAInstallContextValue {
  const ctx = useContext(PWAInstallContext);
  if (!ctx) {
    throw new Error('usePWAInstallContext must be used inside PWAInstallProvider');
  }
  return ctx;
}

export function PWAInstallButton({
  variant = 'header',
}: {
  variant?: 'header' | 'sidebar' | 'login';
}) {
  const { isInstalled, canInstall, triggerInstall } = usePWAInstallContext();

  // Hide automatically when already running in standalone PWA mode or unsupported
  if (isInstalled || !canInstall) {
    return null;
  }

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        onClick={() => void triggerInstall()}
        className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">ติดตั้งแอปลงมือถือ</span>
      </button>
    );
  }

  if (variant === 'login') {
    return (
      <button
        type="button"
        onClick={() => void triggerInstall()}
        className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-medium rounded-lg transition-colors min-h-[44px]"
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        ติดตั้งเป็นแอปบนมือถือ (เต็มจอ)
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[34px]"
      title="ติดตั้ง EngHelper ลงหน้าจอมือถือ"
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span className="hidden sm:inline">ติดตั้งแอปลงมือถือ</span>
      <span className="sm:hidden">ติดตั้งแอป</span>
    </button>
  );
}

export function PWAInstallBanner() {
  const { isInstalled, canInstall, bannerDismissed, dismissBanner, triggerInstall } =
    usePWAInstallContext();

  if (isInstalled || !canInstall || bannerDismissed) {
    return null;
  }

  return (
    <div className="no-print lg:hidden fixed bottom-16 inset-x-3 z-30">
      <div className="bg-white border border-blue-200 rounded-xl p-3 shadow-md flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="EngHelper"
            className="w-9 h-9 rounded-lg border border-slate-200 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900 truncate">
              ติดตั้งเป็นแอปบนมือถือ
            </p>
            <p className="text-[11px] text-slate-600 truncate">
              เปิดใช้งานเต็มจอไวขึ้นบน Android และ iOS
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void triggerInstall()}
            className="min-h-[36px] px-3 py-1.5 text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white rounded-lg whitespace-nowrap"
          >
            ติดตั้งแอป
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
            aria-label="ซ่อนแถบติดตั้งแอป"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="no-print fixed bottom-20 lg:bottom-5 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-md"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>ไม่มีสัญญาณอินเทอร์เน็ต — ระบบกำลังทำงานในโหมดออฟไลน์</span>
    </div>
  );
}
