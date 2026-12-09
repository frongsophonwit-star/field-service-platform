import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppView, CompanyBranding } from '../types';
import {
  evaluateOnboardingChecklist,
  readOnboardingDismissed,
  writeOnboardingDismissed,
} from '../utils/onboardingLogic';

interface QuickSetupChecklistCardProps {
  branding?: CompanyBranding;
  departmentsCount: number;
  employeesCount: number;
  productsCount: number;
  assetsCount: number;
  repairsCount: number;
  canAccessView?: (view: AppView) => boolean;
  onNavigate: (view: AppView) => void;
  onOpenQuickGuide?: () => void;
}

export const QuickSetupChecklistCard: React.FC<QuickSetupChecklistCardProps> = ({
  branding,
  departmentsCount,
  employeesCount,
  productsCount,
  assetsCount,
  repairsCount,
  canAccessView,
  onNavigate,
  onOpenQuickGuide,
}) => {
  const companyName = branding?.companyName;
  const [dismissed, setDismissed] = useState<boolean>(() => readOnboardingDismissed(companyName));
  const [collapsed, setCollapsed] = useState<boolean>(false);

  const summary = useMemo(
    () =>
      evaluateOnboardingChecklist({
        branding,
        departmentsCount,
        employeesCount,
        productsCount,
        assetsCount,
        repairsCount,
      }),
    [branding, departmentsCount, employeesCount, productsCount, assetsCount, repairsCount]
  );

  const canAccess = (view: AppView) => (canAccessView ? canAccessView(view) : true);

  const handleDismiss = () => {
    setDismissed(true);
    writeOnboardingDismissed(companyName, true);
  };

  const handleReopen = () => {
    setDismissed(false);
    setCollapsed(false);
    writeOnboardingDismissed(companyName, false);
  };

  // Once dismissed, show only a tiny quiet chip so daily work stays completely uncluttered
  if (dismissed) {
    return (
      <div className="flex items-center justify-end">
        <button
          type="button"
          data-testid="onboarding-reopen-btn"
          onClick={handleReopen}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 text-[11px] font-semibold text-slate-600 transition hover:border-blue-200 hover:text-[#0B3D91] cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#1565C0]" />
          <span>
            เช็กลิสต์เริ่มต้น ({summary.completedCount}/{summary.totalCount})
          </span>
        </button>
      </div>
    );
  }

  return (
    <section
      data-testid="quick-setup-checklist"
      aria-label="เช็กลิสต์เริ่มต้นระบบองค์กร"
      className="rounded-2xl border border-blue-200/80 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
              <Sparkles className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-slate-900 sm:text-base">
              {summary.isAllDone
                ? 'ตั้งค่าเริ่มต้นองค์กรครบทุกขั้นตอนแล้ว'
                : 'เช็กลิสต์เริ่มต้นไวสำหรับองค์กรใหม่'}
            </h3>
            <span className="rounded-lg bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-[#0B3D91] tabular-nums">
              {summary.completedCount}/{summary.totalCount} ({summary.percent}%)
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {summary.isAllDone
              ? 'ทีมงานพร้อมใช้งานจริงครบทุกส่วน สามารถซ่อนเช็กลิสต์นี้ได้ทุกเมื่อ'
              : summary.nextStep
                ? `ขั้นตอนถัดไปที่แนะนำ: ${summary.nextStep.title}`
                : 'ทำตาม 4 ขั้นตอนสั้น ๆ เพื่อให้ทีมเริ่มรับงานจริงได้ทันที'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenQuickGuide && (
            <button
              type="button"
              onClick={onOpenQuickGuide}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-[#0B3D91] cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">คู่มือเริ่มต้น</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'ขยายเช็กลิสต์เริ่มต้น' : 'ย่อเช็กลิสต์เริ่มต้น'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 cursor-pointer"
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="ซ่อนเช็กลิสต์เริ่มต้น"
            title="ซ่อนเช็กลิสต์นี้ (เปิดกลับมาดูภายหลังได้)"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Slim Progress Bar */}
      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            summary.isAllDone ? 'bg-emerald-600' : 'bg-[#0B3D91]'
          }`}
          style={{ width: `${summary.percent}%` }}
        />
      </div>

      {!collapsed && (
        <div className="mt-4 grid grid-cols-1 gap-2.5 md:grid-cols-2">
          {summary.steps.map((step) => {
            const allowed = canAccess(step.targetView);
            return (
              <div
                key={step.id}
                data-testid={`onboarding-step-${step.id}`}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3 transition ${
                  step.completed
                    ? 'border-emerald-200/80 bg-emerald-50/40'
                    : 'border-slate-200/90 bg-[#F4F7FB]/70'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {step.completed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#0B3D91] bg-white font-mono text-[11px] font-bold text-[#0B3D91]">
                      {step.order}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-bold ${
                        step.completed ? 'text-emerald-900' : 'text-slate-900'
                      }`}
                    >
                      {step.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                      {step.description}
                    </p>
                  </div>
                </div>

                {allowed && (
                  <button
                    type="button"
                    onClick={() => onNavigate(step.targetView)}
                    className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                      step.completed
                        ? 'border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50'
                        : 'bg-[#0B3D91] text-white hover:bg-[#1565C0]'
                    }`}
                  >
                    <span>{step.actionLabel}</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
