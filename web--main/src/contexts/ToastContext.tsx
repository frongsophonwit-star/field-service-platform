import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  durationMs: number;
}

export interface ShowToastOptions {
  variant?: ToastVariant;
  durationMs?: number;
}

interface ToastContextValue {
  showToast: (message: string, options?: ShowToastOptions) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const APP_TOAST_EVENT = 'app-toast';

/**
 * Fires a global Thai status toast from anywhere (including non-React utilities).
 */
export function emitAppToast(
  message: string,
  variant: ToastVariant = 'info',
  durationMs = 4500
): void {
  if (typeof window === 'undefined' || !message.trim()) return;
  try {
    window.dispatchEvent(
      new CustomEvent(APP_TOAST_EVENT, {
        detail: { message: message.trim(), variant, durationMs },
      })
    );
  } catch {
    // Ignore dispatch errors in restricted environments
  }
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Record<string, number>>({});

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
    const timer = timersRef.current[id];
    if (timer) {
      window.clearTimeout(timer);
      delete timersRef.current[id];
    }
  }, []);

  const showToast = useCallback(
    (message: string, options: ShowToastOptions = {}) => {
      const clean = String(message || '').trim();
      if (!clean) return;
      const variant: ToastVariant = options.variant ?? 'info';
      const durationMs = options.durationMs ?? (variant === 'error' ? 6000 : 4200);
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => {
        // Deduplicate identical consecutive message
        const filtered = prev.filter((t) => t.message !== clean);
        return [...filtered.slice(-3), { id, message: clean, variant, durationMs }];
      });

      if (durationMs > 0) {
        timersRef.current[id] = window.setTimeout(() => {
          dismissToast(id);
        }, durationMs);
      }
    },
    [dismissToast]
  );

  useEffect(() => {
    const onAppToast = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          message?: string;
          variant?: ToastVariant;
          durationMs?: number;
        }>
      ).detail;
      if (detail?.message) {
        showToast(detail.message, {
          variant: detail.variant,
          durationMs: detail.durationMs,
        });
      }
    };

    const onQuotaExceeded = () => {
      showToast(
        'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์ใกล้เต็ม/เต็มแล้ว (5.0 MB) ระบบกำลังลดขนาดรูปอัตโนมัติ หรือกรุณาลบรูป/รายการเก่าบางส่วน',
        { variant: 'warning', durationMs: 6500 }
      );
    };

    const onOffline = () => {
      showToast(
        'ขณะนี้อุปกรณ์ออฟไลน์ (ไม่มีอินเทอร์เน็ต) ข้อมูลบางส่วนจะบันทึกไว้ในเครื่องก่อน',
        { variant: 'warning', durationMs: 5000 }
      );
    };

    window.addEventListener(APP_TOAST_EVENT, onAppToast);
    window.addEventListener('storage-quota-exceeded', onQuotaExceeded);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener(APP_TOAST_EVENT, onAppToast);
      window.removeEventListener('storage-quota-exceeded', onQuotaExceeded);
      window.removeEventListener('offline', onOffline);
      Object.values(timersRef.current).forEach((t) => window.clearTimeout(t));
    };
  }, [showToast]);

  const value = useMemo(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          data-testid="app-toast-container"
          className="fixed bottom-20 lg:bottom-5 left-1/2 -translate-x-1/2 z-[90] w-[calc(100%-1.5rem)] max-w-md flex flex-col gap-2 pointer-events-none no-print"
        >
          {toasts.map((toast) => {
            const styles =
              toast.variant === 'success'
                ? 'bg-emerald-950/95 border-emerald-500/60 text-emerald-50'
                : toast.variant === 'error'
                  ? 'bg-red-950/95 border-red-500/60 text-red-50'
                  : toast.variant === 'warning'
                    ? 'bg-amber-950/95 border-amber-500/60 text-amber-50'
                    : 'bg-slate-900/95 border-slate-600 text-slate-50';

            const Icon =
              toast.variant === 'success'
                ? CheckCircle2
                : toast.variant === 'error'
                  ? XCircle
                  : toast.variant === 'warning'
                    ? AlertTriangle
                    : Info;

            const iconColor =
              toast.variant === 'success'
                ? 'text-emerald-400'
                : toast.variant === 'error'
                  ? 'text-red-400'
                  : toast.variant === 'warning'
                    ? 'text-amber-400'
                    : 'text-sky-400';

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-3 rounded-xl border shadow-xl backdrop-blur-md text-xs sm:text-sm leading-snug ${styles}`}
              >
                <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
                <p className="flex-1 font-medium">{toast.message}</p>
                <button
                  type="button"
                  aria-label="ปิดการแจ้งเตือน"
                  onClick={() => dismissToast(toast.id)}
                  className="p-0.5 rounded hover:bg-white/10 text-white/70 hover:text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      showToast: (message, options) =>
        emitAppToast(message, options?.variant ?? 'info', options?.durationMs),
      dismissToast: () => {},
    };
  }
  return ctx;
}
