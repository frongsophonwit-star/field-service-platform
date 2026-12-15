import { useEffect, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  RefreshCw,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';

export interface SuccessBannerProps {
  message: string;
  onDismiss?: () => void;
  className?: string;
}

export function SuccessBanner({ message, onDismiss, className = '' }: SuccessBannerProps) {
  if (!message.trim()) return null;
  return (
    <div
      role="status"
      data-testid="async-success-banner"
      className={`flex items-start justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 shadow-xs ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
          aria-hidden="true"
        />
        <p className="text-xs sm:text-sm font-semibold leading-relaxed break-words">
          {message}
        </p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="ปิดข้อความแจ้งเตือนสำเร็จ"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export interface AsyncStateViewProps {
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  successMessage?: string | null;
  onRetry?: () => void;
  onDismissSuccess?: () => void;
  loadingVariant?: 'cards' | 'rows' | 'stats';
  loadingCount?: number;
  emptyIcon?: LucideIcon;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  errorTitle?: string;
  retryLabel?: string;
  className?: string;
  children?: ReactNode;
}

/**
 * 4-State UI Kit กลางของ TechFlow Center (Navy + Electric Blue)
 * รองรับครบทั้ง Loading (Skeleton), Empty State (ข้อมูลจริงเท่านั้น), Error State (พร้อมปุ่มลองใหม่) และ Success Banner
 */
export function AsyncStateView({
  loading = false,
  error = null,
  empty = false,
  successMessage = null,
  onRetry,
  onDismissSuccess,
  loadingVariant = 'cards',
  loadingCount = 3,
  emptyIcon: EmptyIcon = Inbox,
  emptyTitle = 'ยังไม่มีข้อมูลจริงในระบบ',
  emptyDescription = 'เมื่อมีรายการจริงเข้ามาหรือเพิ่มข้อมูลใหม่ ระบบจะแสดงที่นี่โดยอัตโนมัติ',
  emptyActionLabel,
  onEmptyAction,
  errorTitle = 'ไม่สามารถโหลดข้อมูลได้ในขณะนี้',
  retryLabel = 'ลองใหม่อีกครั้ง',
  className = '',
  children,
}: AsyncStateViewProps) {
  const safeCount = Math.max(1, Math.min(8, Number(loadingCount) || 3));

  return (
    <div className={`space-y-4 ${className}`}>
      {successMessage && (
        <SuccessBanner message={successMessage} onDismiss={onDismissSuccess} />
      )}

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          aria-label="กำลังโหลดข้อมูล"
          data-testid="async-loading-skeleton"
          className={
            loadingVariant === 'stats'
              ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5'
              : loadingVariant === 'cards'
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                : 'space-y-3'
          }
        >
          {Array.from({ length: safeCount }).map((_, idx) => (
            <div
              key={`skeleton-${idx}`}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs animate-pulse"
            >
              {loadingVariant === 'stats' ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="h-3 w-24 rounded-full bg-slate-200" />
                    <div className="h-8 w-8 rounded-xl bg-blue-100" />
                  </div>
                  <div className="h-7 w-28 rounded-lg bg-slate-200" />
                  <div className="h-3 w-36 rounded-full bg-slate-100" />
                </div>
              ) : loadingVariant === 'cards' ? (
                <div className="space-y-3">
                  <div className="h-32 w-full rounded-xl bg-slate-200/80" />
                  <div className="h-4 w-3/4 rounded-full bg-slate-200" />
                  <div className="h-3 w-1/2 rounded-full bg-slate-100" />
                  <div className="flex items-center justify-between pt-1">
                    <div className="h-6 w-20 rounded-lg bg-blue-100" />
                    <div className="h-8 w-24 rounded-xl bg-slate-200" />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="h-10 w-10 shrink-0 rounded-xl bg-blue-100/80" />
                    <div className="space-y-2 flex-1">
                      <div className="h-3.5 w-2/3 rounded-full bg-slate-200" />
                      <div className="h-3 w-1/3 rounded-full bg-slate-100" />
                    </div>
                  </div>
                  <div className="h-8 w-20 shrink-0 rounded-xl bg-slate-200" />
                </div>
              )}
            </div>
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          data-testid="async-error-state"
          className="rounded-2xl border border-red-200 bg-white p-6 sm:p-8 text-center shadow-xs"
        >
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-100">
            <XCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display text-base font-bold text-[#0F244A]">
            {errorTitle}
          </h3>
          <p className="mt-1.5 mx-auto max-w-md text-xs sm:text-sm text-slate-600 leading-relaxed">
            {error}
          </p>
          {onRetry && (
            <div className="mt-4">
              <button
                type="button"
                data-testid="async-retry-btn"
                onClick={onRetry}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors cursor-pointer"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{retryLabel}</span>
              </button>
            </div>
          )}
        </div>
      ) : empty ? (
        <div
          data-testid="async-empty-state"
          className="rounded-2xl border border-dashed border-slate-300 bg-white/90 p-6 sm:p-10 text-center"
        >
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
            <EmptyIcon className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-display text-base font-bold text-[#0F244A]">
            {emptyTitle}
          </h3>
          <p className="mt-1.5 mx-auto max-w-md text-xs sm:text-sm text-slate-500 leading-relaxed">
            {emptyDescription}
          </p>
          {emptyActionLabel && onEmptyAction && (
            <div className="mt-5">
              <button
                type="button"
                data-testid="async-empty-action-btn"
                onClick={onEmptyAction}
                className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition-colors cursor-pointer"
              >
                {emptyActionLabel}
              </button>
            </div>
          )}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

export type ConfirmActionTone = 'danger' | 'warning' | 'primary';

export interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmActionTone;
  requireKeyword?: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Modal ยืนยันความปลอดภัยสำหรับคำสั่งสำคัญ (ลบสินค้า/ออเดอร์, เปลี่ยนสถานะสำคัญ, กู้คืน .json, ล้างข้อมูล)
 * ออกแบบให้ใช้งานมือเดียวบนมือถือได้สะดวก (Bottom-sheet บนมือถือ / Centered บน Desktop)
 */
export function ConfirmActionModal({
  open,
  title,
  description,
  details,
  confirmLabel = 'ยืนยันดำเนินการ',
  cancelLabel = 'ยกเลิก',
  tone = 'danger',
  requireKeyword,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  const [typedKeyword, setTypedKeyword] = useState('');

  useEffect(() => {
    if (!open) {
      setTypedKeyword('');
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const needsKeyword = Boolean(requireKeyword && requireKeyword.trim());
  const keywordMatches =
    !needsKeyword ||
    typedKeyword.trim().toUpperCase() === requireKeyword!.trim().toUpperCase();

  const iconBgClass =
    tone === 'danger'
      ? 'bg-red-100 text-red-700 ring-red-200'
      : tone === 'warning'
        ? 'bg-amber-100 text-amber-700 ring-amber-200'
        : 'bg-blue-100 text-blue-700 ring-blue-200';

  const confirmBtnClass =
    tone === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : tone === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-blue-600 hover:bg-blue-700 text-white';

  const Icon = tone === 'danger' ? ShieldAlert : AlertTriangle;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-modal-title"
      data-testid="confirm-action-modal"
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#09152B]/65 backdrop-blur-xs p-0 sm:p-4 no-print"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden pb-safe">
        <div className="bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] px-5 py-4 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${iconBgClass}`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3
              id="confirm-action-modal-title"
              className="font-display text-sm sm:text-base font-bold leading-snug truncate"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="ปิดหน้าต่างยืนยัน"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-700 leading-relaxed">{description}</p>

          {details && details.length > 0 && (
            <ul className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 space-y-1.5 text-xs text-slate-700">
              {details.map((item, idx) => (
                <li key={`detail-${idx}`} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span className="break-words">{item}</span>
                </li>
              ))}
            </ul>
          )}

          {needsKeyword && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                พิมพ์คำว่า{' '}
                <span className="font-mono font-bold text-red-700">
                  {requireKeyword}
                </span>{' '}
                เพื่อยืนยัน:
              </label>
              <input
                type="text"
                value={typedKeyword}
                onChange={(e) => setTypedKeyword(e.target.value)}
                placeholder={requireKeyword}
                disabled={busy}
                data-testid="confirm-action-keyword-input"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={busy}
              data-testid="confirm-action-cancel-btn"
              onClick={onCancel}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={busy || !keywordMatches}
              data-testid="confirm-action-confirm-btn"
              onClick={() => void onConfirm()}
              className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-sm font-bold shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${confirmBtnClass}`}
            >
              {busy ? 'กำลังดำเนินการ...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
