import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Crop,
  RefreshCw,
  ScanEye,
  ShoppingBag,
  Square,
} from 'lucide-react';
import {
  IMAGE_QUALITY_META,
  TRIAGE_DISCIPLINE_META,
  mapTriageCodeToAppDiscipline,
} from '../utils/imageTriage';
import { ALL_TRIAGE_DISCIPLINES } from '../utils/visionHubDefaults';
import type {
  EngineeringDiscipline,
  ImageTriageResponse,
  TriageDisciplineCode,
  VisionHubConfig,
} from '../types/engineering';

interface ImageTriageCardProps {
  triage: ImageTriageResponse;
  activeCode: TriageDisciplineCode;
  visionHubConfig: VisionHubConfig;
  checkedQuestions: string[];
  onToggleQuestion: (question: string) => void;
  onClearCheckedQuestions: () => void;
  onSwitchBranch: (code: TriageDisciplineCode) => void;
  onInsertOcrToPrompt: (token: string) => void;
  onRunDeepStage2: () => void;
  onRescanTriage: () => void;
  onOpenLiveCamera?: () => void;
  onCropFirstPhoto?: () => void;
  onSearchOcrInShop?: (keyword: string, discipline: EngineeringDiscipline) => void;
  loadingDeep: boolean;
  loadingTriage: boolean;
}

export function ImageTriageCard({
  triage,
  activeCode,
  visionHubConfig,
  checkedQuestions,
  onToggleQuestion,
  onClearCheckedQuestions,
  onSwitchBranch,
  onInsertOcrToPrompt,
  onRunDeepStage2,
  onRescanTriage,
  onOpenLiveCamera,
  onCropFirstPhoto,
  onSearchOcrInShop,
  loadingDeep,
  loadingTriage,
}: ImageTriageCardProps) {
  const [showBranchPresets, setShowBranchPresets] = useState(false);

  const qualityMeta = IMAGE_QUALITY_META[triage.image_quality.status];
  const primaryMeta = TRIAGE_DISCIPLINE_META[triage.primary_discipline];
  const activeAppDiscipline = mapTriageCodeToAppDiscipline(activeCode);
  const activeBranchConfig = visionHubConfig.branches[activeCode];

  const secondaryThaiNames = triage.secondary_disciplines
    .map((sec) => TRIAGE_DISCIPLINE_META[sec]?.shortLabel || sec)
    .join(', ');

  // Deduplicate Admin branch presets against AI questions
  const extraBranchQuestions = activeBranchConfig.suggestedQuestions.filter(
    (q) => !triage.suggested_questions_th.includes(q)
  );

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Header: Detected Primary + Secondary Disciplines */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>
              ตรวจพบ:{' '}
              <strong className="font-semibold text-sky-900">{primaryMeta.thaiLabel}</strong>
            </span>
            {secondaryThaiNames && (
              <>
                <span aria-hidden="true">·</span>
                <span>เกี่ยวข้องกับ {secondaryThaiNames}</span>
              </>
            )}
            {!qualityMeta.isIssue && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  ภาพคมชัด
                </span>
              </>
            )}
          </div>
          <p className="text-sm text-slate-900 leading-relaxed">{triage.brief_summary_th}</p>
        </div>

        <button
          type="button"
          disabled={loadingTriage || loadingDeep}
          onClick={onRescanTriage}
          title="สแกนภาพใหม่"
          className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingTriage ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">สแกนใหม่</span>
        </button>
      </div>

      {/* 1. Image Quality Gate — Shown prominently ONLY when quality needs attention */}
      {qualityMeta.isIssue && (
        <div className="p-3.5 rounded-xl border bg-amber-50 border-amber-300 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">ภาพยังไม่ชัดพอ ({qualityMeta.labelTh})</p>
              <p className="mt-0.5 text-amber-900">{triage.image_quality.advice_th}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenLiveCamera && (
              <button
                type="button"
                onClick={onOpenLiveCamera}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl"
              >
                <Camera className="w-3.5 h-3.5" />
                ถ่ายซ้ำ
              </button>
            )}
            {onCropFirstPhoto && (
              <button
                type="button"
                onClick={onCropFirstPhoto}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-800 hover:bg-amber-900 text-white rounded-xl"
              >
                <Crop className="w-3.5 h-3.5" />
                ครอปซูม
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. Sleek 1-Row 5-Branch Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
        {ALL_TRIAGE_DISCIPLINES.map((code) => {
          const meta = TRIAGE_DISCIPLINE_META[code];
          const isActive = activeCode === code;
          const isPrimary = triage.primary_discipline === code;
          return (
            <button
              key={code}
              type="button"
              onClick={() => onSwitchBranch(code)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 ${
                isActive
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>{meta.shortLabel}</span>
              {isPrimary && (
                <span className={`text-[10px] ${isActive ? 'text-sky-300' : 'text-sky-700'}`}>
                  · แนะนำ
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 3. OCR Codes & Detected Equipment (Clean minimal layout without heavy boxes) */}
      {(triage.ocr_text.length > 0 || triage.detected_items.length > 0) && (
        <div className="pt-4 border-t border-slate-100 space-y-3">
          {triage.detected_items.length > 0 && (
            <p className="text-xs text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-800">จุดที่พบ: </span>
              {triage.detected_items.join(' · ')}
            </p>
          )}

          {triage.ocr_text.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-800">
                รหัสที่อ่านได้จากภาพ ({triage.ocr_text.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {triage.ocr_text.map((token, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-slate-50 border border-slate-200 max-w-full"
                  >
                    <span className="text-xs font-mono text-slate-900 truncate max-w-[180px]">
                      {token}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInsertOcrToPrompt(token)}
                      className="min-h-[28px] px-2 text-[11px] font-medium text-slate-700 hover:bg-white rounded-lg border border-transparent hover:border-slate-200"
                    >
                      ถาม
                    </button>
                    {onSearchOcrInShop && (
                      <button
                        type="button"
                        onClick={() => onSearchOcrInShop(token, activeAppDiscipline)}
                        className="min-h-[28px] inline-flex items-center gap-1 px-2 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg"
                      >
                        <ShoppingBag className="w-3 h-3" />
                        อะไหล่
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Focused Multi-Select Suggested Questions */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-900">
            ต้องการให้ช่วยวิเคราะห์เรื่องไหนต่อ?
          </p>
          {checkedQuestions.length > 0 && (
            <button
              type="button"
              onClick={onClearCheckedQuestions}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              ล้างที่เลือก ({checkedQuestions.length})
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {triage.suggested_questions_th.map((q, idx) => {
            const selected = checkedQuestions.includes(q);
            return (
              <button
                key={`ai-${idx}`}
                type="button"
                disabled={loadingDeep}
                onClick={() => onToggleQuestion(q)}
                aria-pressed={selected}
                className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-colors disabled:opacity-50 ${
                  selected
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100 text-slate-800'
                }`}
              >
                {selected ? (
                  <CheckSquare className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <span className="text-xs font-medium leading-snug">{q}</span>
              </button>
            );
          })}
        </div>

        {/* Optional Branch Preset Questions (Collapsed by default so screen never feels crowded) */}
        {extraBranchQuestions.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowBranchPresets((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 py-1"
            >
              {showBranchPresets ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              คำถามประจำสาขาเพิ่มเติม ({extraBranchQuestions.length})
            </button>

            {showBranchPresets && (
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {extraBranchQuestions.map((q, idx) => {
                  const selected = checkedQuestions.includes(q);
                  return (
                    <button
                      key={`admin-${activeCode}-${idx}`}
                      type="button"
                      disabled={loadingDeep}
                      onClick={() => onToggleQuestion(q)}
                      aria-pressed={selected}
                      className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-start gap-2.5 transition-colors disabled:opacity-50 ${
                        selected
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {selected ? (
                        <CheckSquare className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                      <span className="text-xs font-medium leading-snug">{q}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={loadingDeep}
            onClick={onRunDeepStage2}
            className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl disabled:opacity-50"
          >
            <ScanEye className="w-4 h-4" />
            {loadingDeep
              ? 'กำลังวิเคราะห์เชิงลึก...'
              : checkedQuestions.length > 0
                ? `เริ่มวิเคราะห์เชิงลึก (${checkedQuestions.length} ข้อ)`
                : 'วิเคราะห์เชิงลึกพร้อมแผนผังและจุดวัด'}
          </button>
        </div>
      </div>
    </section>
  );
}
