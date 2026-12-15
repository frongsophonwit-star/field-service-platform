import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  getConfirmActionVariantStyle,
  validateConfirmActionReason,
  type ConfirmActionVariant,
} from '../utils/confirmActionModalLogic';

export type { ConfirmActionVariant };
export { getConfirmActionVariantStyle, validateConfirmActionReason };

export interface ConfirmActionModalProps {
  open: boolean;
  variant?: ConfirmActionVariant;
  title: string;
  description: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  busy?: boolean;
  onConfirm: (reason?: string) => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  variant = 'approve',
  title,
  description,
  details,
  confirmLabel,
  cancelLabel = 'ยกเลิก',
  requireReason = false,
  reasonLabel = 'เหตุผล / หมายเหตุ (บันทึกลง Audit Log)',
  reasonPlaceholder = 'ระบุเหตุผลในการดำเนินการ...',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setReason('');
      setReasonError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const style = getConfirmActionVariantStyle(variant);

  const renderIcon = () => {
    if (variant === 'danger' || variant === 'warning') {
      return <AlertTriangle className="h-5 w-5" aria-hidden="true" />;
    }
    if (variant === 'loto') {
      return <Lock className="h-5 w-5" aria-hidden="true" />;
    }
    if (variant === 'role') {
      return <KeyRound className="h-5 w-5" aria-hidden="true" />;
    }
    if (variant === 'close-job') {
      return <CheckCircle2 className="h-5 w-5" aria-hidden="true" />;
    }
    return <ShieldCheck className="h-5 w-5" aria-hidden="true" />;
  };

  const handleConfirmClick = () => {
    const check = validateConfirmActionReason(requireReason, reason);
    if (!check.valid) {
      setReasonError(check.error || 'กรุณาระบุเหตุผล');
      return;
    }
    setReasonError(null);
    void onConfirm(reason.trim() || undefined);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#09152B]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-modal-title"
      data-testid="confirm-action-modal"
    >
      <div
        className={`w-full max-w-md rounded-t-3xl border bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-2xl sm:p-6 ${style.accentBorderClass}`}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${style.iconBgClass}`}
            >
              {renderIcon()}
            </div>
            <div className="min-w-0">
              <span className="inline-block text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                {style.badgeLabel}
              </span>
              <h2
                id="confirm-action-modal-title"
                className="font-display text-base font-bold text-[#0F244A]"
              >
                {title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="ปิดหน้าต่างยืนยัน"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-600">{description}</p>

        {details && details.length > 0 && (
          <ul className="mt-3 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/80 p-3 text-xs text-slate-700">
            {details.map((item, idx) => (
              <li key={idx} className="leading-snug">
                • {item}
              </li>
            ))}
          </ul>
        )}

        {requireReason && (
          <div className="mt-4">
            <label
              htmlFor="confirm-action-reason"
              className="block text-xs font-bold text-[#0F244A]"
            >
              {reasonLabel} <span className="text-rose-600">*</span>
            </label>
            <textarea
              id="confirm-action-reason"
              rows={2}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                if (reasonError) setReasonError(null);
              }}
              placeholder={reasonPlaceholder}
              disabled={busy}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            {reasonError && (
              <p role="alert" className="mt-1 text-xs font-semibold text-rose-600">
                {reasonError}
              </p>
            )}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid="confirm-action-submit"
            onClick={handleConfirmClick}
            disabled={busy}
            className={`h-11 rounded-xl px-4 text-sm font-bold shadow-xs transition disabled:opacity-50 whitespace-nowrap cursor-pointer ${style.confirmButtonClass}`}
          >
            {busy ? 'กำลังดำเนินการ...' : confirmLabel || style.defaultConfirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
