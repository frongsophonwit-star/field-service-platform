import { useState } from 'react';
import { Check, Download, Share2, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'header' | 'dark';
  label?: string;
  lang?: 'th' | 'en';
}

export function PWAInstallButton({
  variant = 'compact',
  label,
  lang = 'th',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const isEn = lang === 'en';
  const defaultLabel =
    variant === 'header'
      ? isEn
        ? 'Install'
        : 'ติดตั้งแอป'
      : isEn
        ? 'Install App'
        : 'ติดตั้งลงหน้าจอ (App)';
  const buttonLabel = label ?? defaultLabel;

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <p className="text-xs font-medium text-emerald-700">
          {isEn
            ? 'Installed on this device (Standalone mode)'
            : 'ติดตั้งแอปบนอุปกรณ์นี้เรียบร้อยแล้ว (โหมด Standalone)'}
        </p>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClass =
    variant === 'card'
      ? 'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap shrink-0'
      : variant === 'dark'
        ? 'inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0'
        : variant === 'header'
          ? 'inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 transition-colors whitespace-nowrap shrink-0'
          : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        data-testid={`pwa-install-btn-${variant}`}
        onClick={handleClick}
        className={buttonClass}
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
        ) : (
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>{buttonLabel}</span>
      </button>

      {showGuide && (
        <PWAInstallGuideModal
          isIOS={isIOS}
          lang={lang}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

interface PWAInstallGuideModalProps {
  isIOS: boolean;
  lang?: 'th' | 'en';
  onClose: () => void;
}

function PWAInstallGuideModal({
  isIOS,
  lang = 'th',
  onClose,
}: PWAInstallGuideModalProps) {
  const isEn = lang === 'en';
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-guide-title"
      data-testid="pwa-guide-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#09152B]/65 backdrop-blur-xs p-0 sm:p-4 no-print"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] px-5 py-4 text-white flex items-start justify-between gap-4">
          <div>
            <h3
              id="pwa-guide-title"
              className="font-display text-base font-bold text-white"
            >
              {isEn
                ? 'Install App on Your Mobile / Desktop'
                : 'วิธีติดตั้งแอปลงหน้าจอมือถือ / คอมพิวเตอร์'}
            </h3>
            <p className="text-xs text-blue-200 mt-0.5">
              {isEn
                ? 'Open full-screen like a native app and use offline anytime.'
                : 'เปิดใช้งานเต็มจอเหมือนแอปจริง และใช้งานได้แม้ออฟไลน์'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close install guide' : 'ปิดหน้าต่างวิธีติดตั้งแอป'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-blue-100 hover:text-white hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">

        {isIOS ? (
          <ol className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
            <li>
              1. {isEn ? 'Tap the ' : 'กดปุ่ม '}
              <strong>{isEn ? 'Share' : 'แชร์ (Share)'}</strong>
              {isEn ? ' icon at the bottom bar of Safari.' : ' ที่แถบด้านล่างของ Safari (ไอคอนสี่เหลี่ยมมีลูกศรชี้ขึ้น)'}
            </li>
            <li>
              2. {isEn ? 'Scroll down and tap ' : 'เลื่อนลงแล้วเลือก '}
              <strong>
                {isEn ? 'Add to Home Screen' : 'เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)'}
              </strong>
            </li>
            <li>
              3. {isEn ? 'Tap ' : 'กด '}
              <strong>{isEn ? 'Add' : 'เพิ่ม (Add)'}</strong>
              {isEn ? ' to place the Sophonwit app icon on your home screen.' : ' เพื่อสร้างไอคอนแอป Sophonwit ไว้บนหน้าจอมือถือ'}
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-xs text-slate-700 leading-relaxed">
            <li>
              1. <strong>Android (Chrome):</strong>{' '}
              {isEn
                ? 'Tap the 3-dot menu at the top right, then select "Install app" or "Add to Home screen".'
                : 'กดเมนูจุด 3 จุดมุมขวาบน แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก"'}
            </li>
            <li>
              2. <strong>iPhone / iPad (Safari):</strong>{' '}
              {isEn
                ? 'Tap the Share button at the bottom bar, then choose "Add to Home Screen".'
                : 'กดปุ่ม แชร์ (Share) ด้านล่างของ Safari แล้วเลือก "เพิ่มไปยังหน้าจอโฮม"'}
            </li>
            <li>
              3. <strong>Chrome / Edge (Desktop):</strong>{' '}
              {isEn
                ? 'Click the Install icon on the right side of the address bar.'
                : 'กดไอคอน ติดตั้ง (Install) ที่ด้านขวาของแถบ URL'}
            </li>
          </ol>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-5 text-xs font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm transition-colors cursor-pointer"
          >
            {isEn ? 'Got it' : 'เข้าใจแล้ว'}
          </button>
        </div>
        </div>
      </div>
    </div>
  );
}

interface MobileInstallBannerProps {
  lang?: 'th' | 'en';
}

export function MobileInstallBanner({ lang = 'th' }: MobileInstallBannerProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) {
    return null;
  }

  const isEn = lang === 'en';

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <div
        data-testid="mobile-install-banner"
        className="lg:hidden fixed bottom-[136px] inset-x-3 z-30 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3 no-print"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="Sophonwit App Icon"
            className="w-9 h-9 rounded-lg border border-white/15 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {isEn ? 'Install Sophonwit App' : 'ติดตั้งแอปลงมือถือ'}
            </p>
            <p className="text-[11px] text-slate-300 truncate">
              {isEn ? 'Full-screen & offline ready' : 'เปิดเต็มจอ ใช้งานไว แม้ออฟไลน์'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="mobile-banner-install-btn"
            onClick={handleInstallClick}
            className="px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            {isEn ? 'Install' : 'ติดตั้ง'}
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label={isEn ? 'Dismiss install banner' : 'ปิดแถบแนะนำติดตั้งแอป'}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showGuide && (
        <PWAInstallGuideModal
          isIOS={isIOS}
          lang={lang}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

interface ShareAppButtonProps {
  variant?: 'light' | 'dark';
  lang?: 'th' | 'en';
}

export function ShareAppButton({
  variant = 'light',
  lang = 'th',
}: ShareAppButtonProps) {
  const [copied, setCopied] = useState(false);
  const isEn = lang === 'en';

  const handleShare = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.href.split('#')[0] : '';
    const shareData = {
      title: isEn
        ? 'Sophonwit — Portfolio & Motorcycle Showroom'
        : 'โสภณวิชญ์ — พอร์ตโฟลิโอ & โชว์รูมรถมอเตอร์ไซค์',
      text: isEn
        ? 'Building MEP Portfolio, Web Apps & Inspected Motorcycles'
        : 'รวมผลงานช่างอาคาร 5 ระบบ ระบบเว็บแอป และโชว์รูมรถมอเตอร์ไซค์คัดสภาพ สด-ผ่อน',
      url: shareUrl,
    };

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(shareData);
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const cls =
    variant === 'dark'
      ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-200 border border-white/20 rounded-lg hover:bg-white/10 transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0';

  return (
    <button
      type="button"
      data-testid="share-app-btn"
      onClick={handleShare}
      className={cls}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
          <span>{isEn ? 'Link Copied' : 'คัดลอกลิงก์แล้ว'}</span>
        </>
      ) : (
        <>
          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isEn ? 'Share App' : 'แชร์ลิงก์แอป'}</span>
        </>
      )}
    </button>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="offline-indicator"
      className="fixed bottom-[84px] lg:bottom-6 left-4 z-50 inline-flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>โหมดออฟไลน์ — กำลังใช้ข้อมูลที่บันทึกไว้ในเครื่อง</span>
    </div>
  );
}
