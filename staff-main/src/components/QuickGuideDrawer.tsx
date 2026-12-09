import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppView, PackageTier, UserAccessRole } from '../types';
import { PACKAGE_TIER_META } from '../utils/addonBridge';
import {
  QUICK_GUIDE_TOPICS,
  getQuickGuideTopicForView,
  type QuickGuideTopicId,
} from '../utils/quickGuides';

interface QuickGuideDrawerProps {
  open: boolean;
  activeView: AppView;
  initialTopic?: QuickGuideTopicId | null;
  userRole?: UserAccessRole;
  packageTier?: PackageTier;
  canAccessView?: (view: AppView) => boolean;
  onNavigate?: (view: AppView) => void;
  onClose: () => void;
}

const ROLE_LABELS: Record<UserAccessRole, string> = {
  Admin: 'แอดมิน (Admin)',
  'Dept Head': 'หัวหน้างาน (Dept Head)',
  Staff: 'ช่าง / พนักงาน (Staff)',
};

export const QuickGuideDrawer: React.FC<QuickGuideDrawerProps> = ({
  open,
  activeView,
  initialTopic = null,
  userRole = 'Staff',
  packageTier = 'enterprise',
  canAccessView,
  onNavigate,
  onClose,
}) => {
  const [selectedTopicId, setSelectedTopicId] = useState<QuickGuideTopicId>(() =>
    initialTopic || getQuickGuideTopicForView(activeView)
  );

  useEffect(() => {
    if (!open) return;
    setSelectedTopicId(initialTopic || getQuickGuideTopicForView(activeView));
  }, [open, activeView, initialTopic]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeTopic =
    QUICK_GUIDE_TOPICS.find((t) => t.id === selectedTopicId) || QUICK_GUIDE_TOPICS[0];
  const canJump =
    Boolean(onNavigate) &&
    activeTopic.targetView !== activeView &&
    (canAccessView ? canAccessView(activeTopic.targetView) : true);
  const tierMeta = PACKAGE_TIER_META[packageTier] || PACKAGE_TIER_META.enterprise;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="คู่มือการใช้งานย่อ"
      data-testid="quick-guide-drawer"
      className="fixed inset-0 z-50 flex items-end justify-end bg-slate-900/40 backdrop-blur-[1px] sm:items-stretch"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full flex-col rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl sm:h-full sm:max-h-none sm:max-w-md sm:rounded-none sm:border-l sm:border-t-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
              <BookOpen className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900">
                คู่มือการใช้งานย่อ (Quick Guide)
              </h2>
              <p className="truncate text-[11px] text-slate-500">
                สรุปวิธีใช้งานสำคัญแบบอ่านจบใน 1 นาที
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดคู่มือย่อ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Topic Selector Tabs */}
        <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 bg-[#F4F7FB] px-4 py-2.5 sm:px-5">
          {QUICK_GUIDE_TOPICS.map((topic) => {
            const isActive = topic.id === activeTopic.id;
            return (
              <button
                key={topic.id}
                type="button"
                data-testid={`quick-guide-tab-${topic.id}`}
                onClick={() => setSelectedTopicId(topic.id)}
                className={`min-h-[34px] shrink-0 rounded-xl px-3 text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#0B3D91] text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:text-[#0B3D91]'
                }`}
              >
                {topic.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Current Account Context Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="h-3.5 w-3.5 text-[#0B3D91]" />
              บทบาทของคุณ: {ROLE_LABELS[userRole]}
            </span>
            <span className="rounded-md bg-blue-50 px-2 py-0.5 font-semibold text-[#0B3D91]">
              แพ็กเกจ {tierMeta.label}
            </span>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-900">{activeTopic.title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{activeTopic.subtitle}</p>
          </div>

          <ol className="space-y-2.5">
            {activeTopic.steps.map((step, idx) => (
              <li
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-white p-3"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1565C0]" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900">{step.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200/80 bg-blue-50/60 p-3 text-xs text-slate-700">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#0B3D91]" />
            <p className="leading-relaxed">
              <span className="font-bold text-[#0B3D91]">ข้อแนะนำ: </span>
              {activeTopic.tip}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-safe sm:px-5">
          {canJump ? (
            <button
              type="button"
              onClick={() => {
                onNavigate?.(activeTopic.targetView);
                onClose();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white transition hover:bg-[#1565C0] cursor-pointer"
            >
              <span>{activeTopic.targetButtonLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              กดปุ่ม ? ด้านบนเพื่อเปิดคู่มือได้ทุกหน้า
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
};
