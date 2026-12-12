import React, { useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

/**
 * PWA Update Banner (App Stability Shield — Layer 4)
 * Detects new Service Worker deployments via onNeedRefresh + updatefound
 * and displays a corner banner so users can update & reload immediately.
 */
export const PwaUpdateBanner: React.FC = () => {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updating, setUpdating] = useState(false);
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const waitingWorkerRef = useRef<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let mounted = true;
    const attachRegistrationWatcher = (reg: ServiceWorkerRegistration | undefined) => {
      if (!reg) return;
      if (reg.waiting && navigator.serviceWorker.controller) {
        waitingWorkerRef.current = reg.waiting;
        if (mounted) setNeedRefresh(true);
      }
      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorkerRef.current = reg.waiting || installing;
            if (mounted) setNeedRefresh(true);
          }
        });
      });
    };

    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          if (mounted) setNeedRefresh(true);
        },
        onRegisteredSW(_swUrl, registration) {
          attachRegistrationWatcher(registration);
        },
        onRegisterError() {
          // Ignore registration errors in restricted preview iframes
        },
      });
      updateSwRef.current = updateSW;
    } catch {
      // Fallback to native SW listener if virtual register fails
    }

    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => attachRegistrationWatcher(reg))
      .catch(() => {});

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => reg?.update())
          .catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  if (!needRefresh) return null;

  const handleUpdateNow = async () => {
    setUpdating(true);
    try {
      if (updateSwRef.current) {
        await updateSwRef.current(true);
      } else if (waitingWorkerRef.current) {
        waitingWorkerRef.current.postMessage({ type: 'SKIP_WAITING' });
      }
    } catch {
      // Proceed to reload anyway
    } finally {
      window.location.reload();
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9999] max-w-sm rounded-2xl border border-blue-200 bg-[#0B3D91] text-white shadow-2xl p-4 flex flex-col gap-2.5 no-print"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold">มีแอปเวอร์ชันใหม่พร้อมใช้งาน</p>
          <p className="mt-0.5 text-[11px] text-blue-100 leading-relaxed">
            กดอัปเดตเพื่อล้างแคชเก่าและใช้งานฟีเจอร์ล่าสุดได้ทันที
          </p>
        </div>
        <button
          type="button"
          onClick={() => setNeedRefresh(false)}
          aria-label="ปิดการแจ้งเตือนอัปเดต"
          className="rounded-lg px-1.5 py-0.5 text-xs text-blue-200 hover:bg-white/10 cursor-pointer"
        >
          ✕
        </button>
      </div>
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={updating}
          onClick={() => void handleUpdateNow()}
          className="rounded-xl bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#0B3D91] hover:bg-blue-50 disabled:opacity-60 cursor-pointer"
        >
          {updating ? 'กำลังอัปเดต...' : 'อัปเดตและรีโหลดทันที'}
        </button>
      </div>
    </div>
  );
};
