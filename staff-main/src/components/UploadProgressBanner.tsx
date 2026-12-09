import React from 'react';
import { Loader2, CheckCircle2 } from 'lucide-react';

export interface UploadProgressState {
  stage: 'compressing' | 'uploading' | 'done';
  percent: number;
  label: string;
  detail?: string;
}

interface UploadProgressBannerProps {
  progress: UploadProgressState | null;
  className?: string;
}

export const UploadProgressBanner: React.FC<UploadProgressBannerProps> = ({
  progress,
  className = '',
}) => {
  if (!progress) return null;

  const pct = Math.max(4, Math.min(100, Math.round(progress.percent)));
  const isDone = progress.stage === 'done';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border px-3 py-2.5 text-xs ${
        isDone
          ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
          : 'border-blue-200 bg-blue-50/80 text-[#0B3D91]'
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold">
          {isDone ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1565C0]" />
          )}
          <span className="truncate">{progress.label}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">{pct}%</span>
      </div>

      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
        <div
          className={`h-full rounded-full transition-all duration-200 ${
            isDone ? 'bg-emerald-500' : 'bg-[#1565C0]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {progress.detail && (
        <p className="mt-1 text-[11px] text-slate-600">{progress.detail}</p>
      )}
    </div>
  );
};
