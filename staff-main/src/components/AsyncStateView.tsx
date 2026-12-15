import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Inbox,
  Loader2,
  RefreshCw,
} from 'lucide-react';

export type AsyncStateKind = 'loading' | 'empty' | 'error' | 'success';

export interface AsyncStateViewProps {
  state: AsyncStateKind;
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
  children?: React.ReactNode;
}

const DEFAULT_COPY: Record<AsyncStateKind, { title: string; description: string }> = {
  loading: {
    title: 'กำลังโหลดข้อมูลระบบ Staff OS...',
    description: 'กรุณารอสักครู่ ระบบกำลังซิงก์ข้อมูลล่าสุด',
  },
  empty: {
    title: 'ยังไม่มีข้อมูลในรายการนี้',
    description: 'เมื่อมีการบันทึกหรือสร้างรายการใหม่ ข้อมูลจะแสดงที่นี่ทันที',
  },
  error: {
    title: 'ไม่สามารถโหลดหรือดำเนินการข้อมูลได้',
    description: 'กรุณาตรวจสอบการเชื่อมต่อหรือลองใหม่อีกครั้ง',
  },
  success: {
    title: 'ดำเนินการสำเร็จแล้ว',
    description: 'บันทึกข้อมูลเรียบร้อยและพร้อมปฏิบัติงาน',
  },
};

export const AsyncStateView: React.FC<AsyncStateViewProps> = ({
  state,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
  className = '',
  children,
}) => {
  const copy = DEFAULT_COPY[state];
  const resolvedTitle = title || copy.title;
  const resolvedDescription = description ?? copy.description;

  if (state === 'loading') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="async-state-loading"
        className={`flex flex-col items-center justify-center rounded-2xl border border-blue-100 bg-white text-center shadow-2xs ${
          compact ? 'px-4 py-6' : 'px-6 py-10'
        } ${className}`}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
          <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        </div>
        <h3 className="mt-3 font-display text-sm font-bold text-[#0F244A]">
          {resolvedTitle}
        </h3>
        {resolvedDescription && (
          <p className="mt-1 max-w-md text-xs text-slate-500">{resolvedDescription}</p>
        )}
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div
        role="alert"
        data-testid="async-state-error"
        className={`flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/70 text-center ${
          compact ? 'px-4 py-5' : 'px-6 py-8'
        } ${className}`}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-3 font-display text-sm font-bold text-rose-900">
          {resolvedTitle}
        </h3>
        {resolvedDescription && (
          <p className="mt-1 max-w-md text-xs text-rose-700">{resolvedDescription}</p>
        )}
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F244A] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#173A7A] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {actionLabel || 'ลองใหม่อีกครั้ง'}
          </button>
        )}
      </div>
    );
  }

  if (state === 'success') {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="async-state-success"
        className={`flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50/80 text-center ${
          compact ? 'px-4 py-5' : 'px-6 py-8'
        } ${className}`}
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="mt-3 font-display text-sm font-bold text-emerald-950">
          {resolvedTitle}
        </h3>
        {resolvedDescription && (
          <p className="mt-1 max-w-md text-xs text-emerald-800">{resolvedDescription}</p>
        )}
        {children}
        {onAction && actionLabel && (
          <button
            type="button"
            onClick={onAction}
            className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 cursor-pointer"
          >
            {actionLabel}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="async-state-empty"
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 text-center ${
        compact ? 'px-4 py-6' : 'px-6 py-10'
      } ${className}`}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-slate-400 ring-1 ring-slate-200">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="mt-3 font-display text-sm font-bold text-[#0F244A]">
        {resolvedTitle}
      </h3>
      {resolvedDescription && (
        <p className="mt-1 max-w-md text-xs text-slate-500">{resolvedDescription}</p>
      )}
      {children}
      {onAction && actionLabel && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-700 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
