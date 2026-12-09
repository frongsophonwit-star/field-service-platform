import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import type { TriageDisciplineCode } from '../types/engineering';

interface SafetyGateBannerProps {
  disciplineCode: TriageDisciplineCode;
  disciplineTitleTh: string;
  adminSafetyWarningTh: string;
  aiSafetyPrecheckTh?: string;
  acknowledged: boolean;
  onToggleAcknowledge: () => void;
  compact?: boolean;
}

export function SafetyGateBanner({
  disciplineCode,
  disciplineTitleTh,
  adminSafetyWarningTh,
  aiSafetyPrecheckTh,
  acknowledged,
  onToggleAcknowledge,
  compact = false,
}: SafetyGateBannerProps) {
  const [expandedAfterAck, setExpandedAfterAck] = useState(false);

  // Once acknowledged, collapse into a sleek single-line confirmation bar so technicians get maximum reading room
  if (acknowledged && !expandedAfterAck) {
    return (
      <div
        role="region"
        aria-label="สถานะยืนยันความปลอดภัยหน้างาน"
        className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-950"
      >
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span className="truncate font-medium">
            รับทราบจุดเสี่ยงแล้ว · {disciplineTitleTh}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExpandedAfterAck(true)}
          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100/80 rounded-lg whitespace-nowrap shrink-0"
        >
          ดูคำเตือน
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="คำเตือนความปลอดภัยหน้างาน"
      className={`rounded-2xl border transition-colors ${
        acknowledged
          ? 'bg-amber-50/60 border-amber-200 text-amber-950'
          : 'bg-amber-50 border-amber-300 text-amber-950'
      } ${compact ? 'p-3.5' : 'p-4'} space-y-3`}
    >
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0 mt-0.5">
          <ShieldAlert className="w-4 h-4 text-amber-800" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-amber-950">
              ความปลอดภัยก่อนลงมือทำ · {disciplineTitleTh}{' '}
              <span className="font-mono text-[11px] font-normal text-amber-800">
                ({disciplineCode})
              </span>
            </p>
            {acknowledged && (
              <button
                type="button"
                onClick={() => setExpandedAfterAck(false)}
                className="min-h-[30px] inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-amber-900 hover:bg-amber-100 rounded-lg shrink-0"
              >
                ย่อแถบ
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-amber-950">{adminSafetyWarningTh}</p>
          {aiSafetyPrecheckTh && (
            <p className="text-xs leading-relaxed text-red-900 pt-1.5 border-t border-amber-200/80">
              <strong className="font-semibold">จุดเสี่ยงจากภาพนี้:</strong> {aiSafetyPrecheckTh}
            </p>
          )}
        </div>
      </div>

      {!acknowledged && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-amber-200/80">
          <p className="text-[11px] text-amber-900/90">
            กดรับทราบก่อนเพื่อปลดล็อกขั้นตอนลงมือทำและจุดจิ้มมิเตอร์
          </p>
          <button
            type="button"
            onClick={() => {
              setExpandedAfterAck(false);
              onToggleAcknowledge();
            }}
            aria-pressed={acknowledged}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-amber-900 hover:bg-amber-950 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            รับทราบจุดเสี่ยงแล้ว — ดูขั้นตอนลงมือทำ
          </button>
        </div>
      )}
    </div>
  );
}
