import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Info,
  Lock,
  WifiOff,
  X,
} from 'lucide-react';
import {
  dismissActionFeedback,
  formatActionFeedbackCopyText,
  subscribeActionFeedback,
  type ActionFeedbackEvent,
} from '../utils/actionFeedback';

const AUTO_DISMISS_MS_BY_TONE: Record<ActionFeedbackEvent['tone'], number> = {
  success: 5500,
  info: 6500,
  warning: 11000,
  error: 13000,
};

export const ActionStatusToast: React.FC = () => {
  const [event, setEvent] = useState<ActionFeedbackEvent | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return subscribeActionFeedback((next) => {
      setEvent(next);
      setCopied(false);
      setCopyFailed(false);
    });
  }, []);

  useEffect(() => {
    if (!event) return;
    const ms = AUTO_DISMISS_MS_BY_TONE[event.tone] || 10000;
    const timer = window.setTimeout(() => {
      dismissActionFeedback(event.id);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [event]);

  if (!event) return null;

  const palette = (() => {
    if (event.category === 'OFFLINE') {
      return {
        wrapper: 'border-orange-400 bg-orange-50/98 text-orange-950 ring-2 ring-orange-200/80',
        bar: 'bg-orange-600',
        iconBg: 'bg-orange-100 text-orange-700',
        Icon: WifiOff,
      };
    }
    if (event.category === 'TIMEOUT') {
      return {
        wrapper: 'border-amber-400 bg-amber-50/98 text-amber-950 ring-2 ring-amber-200/80',
        bar: 'bg-amber-600',
        iconBg: 'bg-amber-100 text-amber-800',
        Icon: Clock,
      };
    }
    if (event.category === 'RBAC') {
      return {
        wrapper: 'border-rose-400 bg-rose-50/98 text-rose-950 ring-2 ring-rose-200/80',
        bar: 'bg-rose-600',
        iconBg: 'bg-rose-100 text-rose-700',
        Icon: Lock,
      };
    }
    if (event.tone === 'error') {
      return {
        wrapper: 'border-red-400 bg-red-50/98 text-red-950 ring-2 ring-red-200/80',
        bar: 'bg-red-600',
        iconBg: 'bg-red-100 text-red-700',
        Icon: AlertTriangle,
      };
    }
    if (event.tone === 'warning') {
      return {
        wrapper: 'border-amber-400 bg-amber-50/98 text-amber-950 ring-2 ring-amber-200/80',
        bar: 'bg-amber-500',
        iconBg: 'bg-amber-100 text-amber-800',
        Icon: AlertTriangle,
      };
    }
    if (event.tone === 'success') {
      return {
        wrapper: 'border-emerald-300 bg-emerald-50/98 text-emerald-950 ring-2 ring-emerald-200/70',
        bar: 'bg-emerald-600',
        iconBg: 'bg-emerald-100 text-emerald-700',
        Icon: CheckCircle2,
      };
    }
    return {
      wrapper: 'border-blue-300 bg-blue-50/98 text-slate-900 ring-2 ring-blue-200/70',
      bar: 'bg-[#0B3D91]',
      iconBg: 'bg-blue-100 text-[#0B3D91]',
      Icon: Info,
    };
  })();

  const StatusIcon = palette.Icon;

  const handleCopyDiagnostic = async () => {
    const text = formatActionFeedbackCopyText(event);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setCopyFailed(false);
        window.setTimeout(() => setCopied(false), 2500);
        return;
      }
      throw new Error('Clipboard API unavailable');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', 'true');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) {
          setCopied(true);
          setCopyFailed(false);
          window.setTimeout(() => setCopied(false), 2500);
          return;
        }
      } catch {
        // Fallback failed
      }
      setCopyFailed(true);
    }
  };

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] w-[calc(100vw-1.5rem)] max-w-lg pointer-events-auto"
      role="alert"
      aria-live="assertive"
      data-testid="action-status-toast"
      data-category={event.category}
    >
      <div
        className={`overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-md transition-all ${palette.wrapper}`}
      >
        <div className={`h-1.5 w-full ${palette.bar}`} />
        <div className="p-3.5">
          <div className="flex items-start gap-2.5">
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${palette.iconBg}`}
            >
              <StatusIcon className="h-4 w-4" />
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold opacity-80">
                <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px]">
                  {event.actionName}
                </span>
                <span className="tabular-nums">{event.timestampLabel}</span>
              </div>

              <p className="text-xs font-extrabold leading-snug sm:text-sm">{event.headline}</p>

              {event.detail && event.detail !== event.headline && (
                <p className="text-[11px] leading-relaxed opacity-85 break-words">{event.detail}</p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyDiagnostic()}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-current/20 bg-white/85 px-2.5 py-1 text-[11px] font-bold text-slate-800 hover:bg-white cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      คัดลอกรายละเอียดแล้ว
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      คัดลอกรายละเอียดสถานะ/Error
                    </>
                  )}
                </button>
                {copyFailed && (
                  <span className="text-[10px] font-semibold text-red-700">
                    เบราว์เซอร์ไม่อนุญาต Clipboard
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => dismissActionFeedback(event.id)}
              aria-label="ปิดแถบแจ้งสถานะ"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/70 text-slate-600 hover:bg-white hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
