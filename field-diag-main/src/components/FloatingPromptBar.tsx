import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Crop,
  Image as ImageIcon,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { TriageDisciplineCode } from '../types/engineering';

export interface ComposerPhotoPreview {
  id: string;
  label: string;
  previewDataUrl: string;
  resizedWidth: number;
  resizedHeight: number;
  hasBase64: boolean;
}

interface FloatingPromptBarProps {
  activeDisciplineCode: TriageDisciplineCode;
  activeDisciplineShortLabel: string;
  suggestedQuestions: string[];
  selectedQuestions: string[];
  onToggleQuestion: (question: string) => void;
  userQuestion: string;
  onChangeQuestion: (val: string) => void;
  photos: ComposerPhotoPreview[];
  maxPhotos: number;
  resolutionPreset: 1600 | 1280;
  onChangeResolution: (preset: 1600 | 1280) => void;
  onOpenLiveCamera: () => void;
  onPickGalleryFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemovePhoto: (id: string) => void;
  onCropPhoto: (id: string) => void;
  onOpenGuides: () => void;
  onFocusSpecialTool: () => void;
  onSubmitPrimary: () => void;
  onSubmitDirectDeep: () => void;
  hasTriageResult: boolean;
  isBusy: boolean;
  hideSuggestedChips?: boolean;
  hidePhotoStrip?: boolean;
  canSendWithoutPhoto?: boolean;
}

export function FloatingPromptBar({
  activeDisciplineCode,
  activeDisciplineShortLabel,
  suggestedQuestions,
  selectedQuestions,
  onToggleQuestion,
  userQuestion,
  onChangeQuestion,
  photos,
  maxPhotos,
  resolutionPreset,
  onChangeResolution,
  onOpenLiveCamera,
  onPickGalleryFiles,
  onRemovePhoto,
  onCropPhoto,
  onOpenGuides,
  onFocusSpecialTool,
  onSubmitPrimary,
  onSubmitDirectDeep,
  hasTriageResult,
  isBusy,
  hideSuggestedChips = false,
  hidePhotoStrip = false,
  canSendWithoutPhoto = true,
}: FloatingPromptBarProps) {
  const [hubMenuOpen, setHubMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hasValidPhoto = photos.some((p) => p.hasBase64);
  const hasPromptText = userQuestion.trim().length > 0 || selectedQuestions.length > 0;
  const canSubmit = !isBusy && (hasValidPhoto || (canSendWithoutPhoto && hasPromptText));

  // Auto-grow textarea cleanly up to ~4 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [userQuestion]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSubmit) {
        onSubmitPrimary();
      }
    }
  };

  const visibleChips = hideSuggestedChips ? [] : suggestedQuestions.slice(0, 4);

  return (
    <div className="sticky bottom-0 z-20 pt-2 pb-3 sm:pb-4 bg-gradient-to-t from-[#F8FAFC] via-[#F8FAFC]/95 to-transparent">
      <div className="max-w-3xl mx-auto space-y-2">
        {/* Compact Horizontal Suggested Chips (Hidden when Triage Card already displays checkboxes) */}
        {visibleChips.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            {visibleChips.map((q, idx) => {
              const selected = selectedQuestions.includes(q);
              return (
                <button
                  key={`${activeDisciplineCode}-chip-${idx}`}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onToggleQuestion(q)}
                  aria-pressed={selected}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-full border transition-colors whitespace-nowrap shrink-0 max-w-[260px] sm:max-w-[320px] ${
                    selected
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
                  <span className="truncate">{q}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Pop-up Unified Camera & Mode Hub Menu (Triggered by + button) */}
        {hubMenuOpen && (
          <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-semibold text-slate-900 truncate">
                แนบภาพและเครื่องมือ · {activeDisciplineShortLabel}
              </p>
              <button
                type="button"
                onClick={() => setHubMenuOpen(false)}
                className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="ปิดเมนูแนบภาพ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                disabled={photos.length >= maxPhotos}
                onClick={() => {
                  setHubMenuOpen(false);
                  onOpenLiveCamera();
                }}
                className="min-h-[46px] flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl disabled:opacity-40 text-left"
              >
                <Camera className="w-4 h-4 text-sky-400 shrink-0" />
                <span>ถ่ายภาพสด</span>
              </button>

              <button
                type="button"
                disabled={photos.length >= maxPhotos}
                onClick={() => {
                  setHubMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                className="min-h-[46px] flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 rounded-xl disabled:opacity-40 text-left"
              >
                <ImageIcon className="w-4 h-4 text-sky-700 shrink-0" />
                <span>เลือกภาพ/ผัง</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHubMenuOpen(false);
                  onFocusSpecialTool();
                }}
                className="min-h-[46px] flex items-center gap-2 px-3 py-2 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-xl text-left"
              >
                <Wrench className="w-4 h-4 text-slate-600 shrink-0" />
                <span>เครื่องมือสาขา</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHubMenuOpen(false);
                  onOpenGuides();
                }}
                className="min-h-[46px] flex items-center gap-2 px-3 py-2 text-xs font-medium bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 rounded-xl text-left"
              >
                <BookOpen className="w-4 h-4 text-slate-600 shrink-0" />
                <span>คู่มือถ่ายภาพ</span>
              </button>
            </div>

            {/* Resolution setting tucked neatly inside Hub Menu instead of cluttering main canvas */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] text-slate-500">ขนาดย่อภาพอัตโนมัติ</span>
              <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => onChangeResolution(1600)}
                  className={`px-2.5 py-1 rounded-md font-mono transition-colors ${
                    resolutionPreset === 1600
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600'
                  }`}
                >
                  คมชัด 1600px
                </button>
                <button
                  type="button"
                  onClick={() => onChangeResolution(1280)}
                  className={`px-2.5 py-1 rounded-md font-mono transition-colors ${
                    resolutionPreset === 1280
                      ? 'bg-white text-slate-900 shadow-xs font-semibold'
                      : 'text-slate-600'
                  }`}
                >
                  เน็ตอ่อน 1280px
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden Multi-File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={onPickGalleryFiles}
          className="hidden"
        />

        {/* Floating Gemini Composer */}
        <div className="rounded-[26px] bg-white border border-slate-200 shadow-sm focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10 transition-all p-2 sm:p-2.5 space-y-2">
          {/* Attached Photos Strip (Hidden once thread displays the photo strip to prevent duplication) */}
          {!hidePhotoStrip && photos.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 px-1 no-scrollbar">
              {photos.map((photo, idx) => (
                <div
                  key={photo.id}
                  className="relative shrink-0 w-16 h-16 rounded-xl border border-slate-200 bg-slate-100 overflow-hidden"
                >
                  <img
                    src={photo.previewDataUrl}
                    alt={photo.label}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => onRemovePhoto(photo.id)}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/85 hover:bg-red-700 text-white flex items-center justify-center"
                    aria-label="ลบรูปนี้"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  {photo.hasBase64 && (
                    <button
                      type="button"
                      onClick={() => onCropPhoto(photo.id)}
                      className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 hover:bg-sky-700 text-white text-[10px] font-medium inline-flex items-center gap-0.5"
                      title="ครอปเฉพาะจุด"
                    >
                      <Crop className="w-2.5 h-2.5" />
                      ครอป
                    </button>
                  )}
                  <span className="absolute top-1 left-1 px-1 rounded bg-slate-900/75 text-white text-[9px] font-mono tabular-nums">
                    #{idx + 1}
                  </span>
                </div>
              ))}
              {photos.length < maxPhotos && (
                <button
                  type="button"
                  onClick={() => setHubMenuOpen(true)}
                  className="shrink-0 w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-600"
                >
                  <Plus className="w-4 h-4" />
                  เพิ่มรูป
                </button>
              )}
            </div>
          )}

          {/* Main Input Row */}
          <div className="flex items-end gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setHubMenuOpen((v) => !v)}
              aria-expanded={hubMenuOpen}
              aria-label="เปิดกล้องหรือแนบภาพ"
              className={`min-h-[44px] min-w-[44px] rounded-full inline-flex items-center justify-center transition-colors shrink-0 ${
                hubMenuOpen
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              <Plus className={`w-5 h-5 transition-transform ${hubMenuOpen ? 'rotate-45' : ''}`} />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={userQuestion}
              onChange={(e) => onChangeQuestion(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                selectedQuestions.length > 0
                  ? `เลือกแล้ว ${selectedQuestions.length} ข้อ · พิมพ์เพิ่มหรือกดส่ง`
                  : hasValidPhoto
                    ? 'พิมพ์อาการที่พบ หรือกดส่งเพื่อสแกนภาพทันที...'
                    : 'พิมพ์คำถามช่าง หรือกด + เพื่อถ่ายภาพหน้างาน...'
              }
              className="flex-1 min-h-[44px] max-h-28 resize-none bg-transparent py-2.5 px-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none leading-snug"
            />

            {hasValidPhoto && !hasTriageResult && !isBusy && (
              <button
                type="button"
                onClick={onSubmitDirectDeep}
                title="ข้ามไปวิเคราะห์เชิงลึกพร้อมแผนผังทันที"
                className="hidden sm:inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-full whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-sky-700" />
                วิเคราะห์ลึกเลย
              </button>
            )}

            <button
              type="button"
              disabled={!canSubmit}
              onClick={onSubmitPrimary}
              aria-label={hasValidPhoto ? 'ส่งวิเคราะห์ภาพ' : 'ส่งคำถาม'}
              className="min-h-[44px] min-w-[44px] px-3.5 sm:px-4 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-35 transition-colors shrink-0"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline whitespace-nowrap">
                {isBusy
                  ? 'กำลังวิเคราะห์...'
                  : hasValidPhoto
                    ? hasTriageResult || selectedQuestions.length > 0
                      ? `วิเคราะห์${selectedQuestions.length > 0 ? ` (${selectedQuestions.length})` : ''}`
                      : 'สแกนภาพ'
                    : 'ส่งคำถาม'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
