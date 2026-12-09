import { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-semibold text-amber-700 dark:text-amber-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        ติดตั้งแอปลงเครื่อง (ใช้งานออฟไลน์)
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        {isIOS ? 'วิธีติดตั้งแอปบน iPhone / iPad' : 'ติดตั้งเป็นแอป PWA (ออฟไลน์)'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-6 space-y-4">
            <h3
              id="pwa-guide-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              {isIOS ? 'ติดตั้งแอปบน iPhone / iPad' : 'ติดตั้งแอปลงอุปกรณ์ (PWA)'}
            </h3>
            {isIOS ? (
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>1. แตะปุ่ม <strong>แชร์ (Share)</strong> ที่แถบเครื่องมือด้านล่างของ Safari</li>
                <li>2. เลื่อนลงแล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong></li>
                <li>3. กด <strong>เพิ่ม (Add)</strong> เพื่อเปิดใช้งานเหมือนแอปและใช้งานออฟไลน์ได้</li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>1. เปิดเมนูเบราว์เซอร์ (Chrome / Edge) ที่มุมขวาบน</li>
                <li>2. เลือก <strong>ติดตั้งแอป (Install MotoDiag ECU)</strong> หรือ <strong>เพิ่มลงหน้าจอหลัก</strong></li>
                <li>3. หลังติดตั้งแล้วสามารถเปิดสแกนโค้ด ค้นหารหัส และดูผังปลั๊กได้แม้ไม่มีอินเทอร์เน็ต</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-md border border-amber-500/40 bg-slate-900 text-amber-300 px-3.5 py-2 text-xs font-medium shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>โหมดออฟไลน์ — ใช้งานสแกนโค้ด ค้นหารหัส และประวัติในเครื่องได้ตามปกติ</span>
    </div>
  );
}
