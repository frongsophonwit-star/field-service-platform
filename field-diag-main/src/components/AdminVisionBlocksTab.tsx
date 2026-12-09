import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  MessageSquarePlus,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { saveVisionHubConfig } from '../services/firestoreService';
import {
  ALL_TRIAGE_DISCIPLINES,
  DEFAULT_DISCIPLINE_BLOCKS,
  DEFAULT_VISION_HUB_CONFIG,
  buildSpecialToolLaunchUrl,
  mergeVisionHubConfig,
} from '../utils/visionHubDefaults';
import { ConfirmDialog } from './ConfirmDialog';
import { SafetyGateBanner } from './SafetyGateBanner';
import { SpecialToolSlotCard } from './SpecialToolSlotCard';
import type {
  DisciplineBlockConfig,
  SpecialToolSlotConfig,
  TriageDisciplineCode,
  VisionHubConfig,
} from '../types/engineering';

interface AdminVisionBlocksTabProps {
  adminEmail: string;
  visionHubConfig: VisionHubConfig;
  onOpenProductsTab?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const INTERNAL_TOOL_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'คำนวณวิศวกรรม (internal:calculator)', value: 'internal:calculator' },
  { label: 'ร้านอะไหล่ (internal:shop)', value: 'internal:shop' },
  { label: 'รายงานซ่อมบำรุง (internal:maintenance-reports)', value: 'internal:maintenance-reports' },
  { label: 'สร้างไดอะแกรม (internal:diagram-generator)', value: 'internal:diagram-generator' },
  { label: 'ล้าง URL (ใส่เว็บแอปภายนอกเอง)', value: '' },
];

function CharCounter({
  value,
  recommendedMax,
  hardMax,
}: {
  value: string;
  recommendedMax: number;
  hardMax: number;
}) {
  const len = value.length;
  const isOverRecommended = len > recommendedMax;
  const isNearHard = len >= Math.round(hardMax * 0.9);
  return (
    <span
      className={`text-[11px] font-mono tabular-nums ${
        isNearHard
          ? 'text-red-700 font-semibold'
          : isOverRecommended
            ? 'text-amber-700 font-medium'
            : 'text-slate-400'
      }`}
      title={`แนะนำไม่เกิน ${recommendedMax} ตัวอักษรเพื่อไม่ให้ล้นจอมือถือ (สูงสุด ${hardMax})`}
    >
      {len}/{hardMax}
      {isOverRecommended ? ` (แนะนำ ≤${recommendedMax})` : ''}
    </span>
  );
}

export function AdminVisionBlocksTab({
  adminEmail,
  visionHubConfig,
  onOpenProductsTab,
  onNotify,
}: AdminVisionBlocksTabProps) {
  const [draft, setDraft] = useState<VisionHubConfig>(() =>
    mergeVisionHubConfig(visionHubConfig)
  );
  const [activeBranch, setActiveBranch] = useState<TriageDisciplineCode>('MEP');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showTechPreview, setShowTechPreview] = useState(false);
  const [previewSafetyAck, setPreviewSafetyAck] = useState(false);

  useEffect(() => {
    setDraft(mergeVisionHubConfig(visionHubConfig));
    setIsDirty(false);
  }, [visionHubConfig]);

  // Live merged preview ensures automatic fallback copy is shown if Admin empties any field
  const safeResolvedDraft = useMemo(() => mergeVisionHubConfig(draft), [draft]);
  const currentBranch: DisciplineBlockConfig = draft.branches[activeBranch];
  const defaultBranch: DisciplineBlockConfig = DEFAULT_DISCIPLINE_BLOCKS[activeBranch];
  const previewBranch: DisciplineBlockConfig = safeResolvedDraft.branches[activeBranch];

  const updateGlobal = <K extends keyof VisionHubConfig>(key: K, value: VisionHubConfig[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const updateBranch = (
    code: TriageDisciplineCode,
    updater: (prev: DisciplineBlockConfig) => DisciplineBlockConfig
  ) => {
    setDraft((prev) => ({
      ...prev,
      branches: {
        ...prev.branches,
        [code]: updater(prev.branches[code]),
      },
    }));
    setIsDirty(true);
  };

  const updateBranchTool = (
    code: TriageDisciplineCode,
    patch: Partial<SpecialToolSlotConfig>
  ) => {
    updateBranch(code, (b) => ({
      ...b,
      specialTool: {
        ...b.specialTool,
        ...patch,
      },
    }));
  };

  const handleAddQuestion = () => {
    const clean = newQuestionText.trim().slice(0, 300);
    if (!clean) return;
    if (currentBranch.suggestedQuestions.length >= 15) {
      onNotify('เพิ่มคำถามแนะนำได้สูงสุด 15 ข้อต่อสาขา', 'error');
      return;
    }
    updateBranch(activeBranch, (b) => ({
      ...b,
      suggestedQuestions: [...b.suggestedQuestions, clean],
    }));
    setNewQuestionText('');
  };

  const handleEditQuestion = (index: number, value: string) => {
    updateBranch(activeBranch, (b) => {
      const next = [...b.suggestedQuestions];
      next[index] = value.slice(0, 300);
      return { ...b, suggestedQuestions: next };
    });
  };

  const handleDeleteQuestion = (index: number) => {
    updateBranch(activeBranch, (b) => {
      const next = b.suggestedQuestions.filter((_, i) => i !== index);
      return {
        ...b,
        suggestedQuestions: next.length > 0 ? next : [defaultBranch.suggestedQuestions[0]],
      };
    });
  };

  const handleMoveQuestion = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= currentBranch.suggestedQuestions.length) return;
    updateBranch(activeBranch, (b) => {
      const next = [...b.suggestedQuestions];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return { ...b, suggestedQuestions: next };
    });
  };

  const sampleToolLaunch = useMemo(
    () =>
      buildSpecialToolLaunchUrl(currentBranch.specialTool, {
        code: activeBranch === 'EV_AUTO' ? 'P0105' : 'MCB-32A',
        symptom:
          activeBranch === 'EV_AUTO' ? 'ไฟเครื่องโชว์ รอบเดินเบาไม่นิ่ง' : 'ตรวจสอบสเปกหน้างาน',
        context: 'EngHelper Field Scan Preview',
        discipline: activeBranch,
      }),
    [currentBranch.specialTool, activeBranch]
  );

  const handleSave = async () => {
    for (const code of ALL_TRIAGE_DISCIPLINES) {
      const tool = draft.branches[code].specialTool;
      const check = buildSpecialToolLaunchUrl(tool, { code: 'TEST', discipline: code });
      if (check.kind === 'invalid') {
        setActiveBranch(code);
        onNotify(`ลิงก์เครื่องมือพิเศษของสาขา ${code} ไม่ถูกต้อง: ${check.reason}`, 'error');
        return;
      }
    }

    setSaving(true);
    try {
      await saveVisionHubConfig({
        hubTitleTh: safeResolvedDraft.hubTitleTh,
        hubSubtitleTh: safeResolvedDraft.hubSubtitleTh,
        photoGuideTh: safeResolvedDraft.photoGuideTh,
        diagramGuideGeneralTh: safeResolvedDraft.diagramGuideGeneralTh,
        qualityGateNoteTh: safeResolvedDraft.qualityGateNoteTh,
        branches: safeResolvedDraft.branches,
        updatedBy: adminEmail,
      });
      setIsDirty(false);
      onNotify(
        'บันทึกบล็อคข้อความและเครื่องมือพิเศษ 5 สาขาเรียบร้อยแล้ว (อัปเดตทันทีหน้าช่าง)',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetAllConfirmed = () => {
    setDraft(mergeVisionHubConfig(DEFAULT_VISION_HUB_CONFIG));
    setIsDirty(true);
    setConfirmResetAll(false);
    onNotify('คืนค่าเริ่มต้นทั้งหมดในแบบร่างแล้ว กด "บันทึกการตั้งค่าทั้งหมด" เพื่อเผยแพร่', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header + Preview as Tech + Primary Actions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[11px] font-mono text-sky-800 font-semibold">
            Admin Editable Blocks · แยกข้อความคงที่ออกจาก discipline_code และผลสด AI
          </p>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900">
            จัดการบล็อคข้อความ คำเตือน คำถามแนะนำ และเครื่องมือพิเศษ (5 สาขา)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            หากลบข้อความช่องใดจนว่าง ระบบจะใช้ข้อความสำรองอัตโนมัติ (Fallback) เพื่อไม่ให้หน้างานช่างพังหรือว่างเปล่า
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDirty && (
            <span className="text-xs font-medium text-amber-800 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200">
              ยังไม่บันทึก
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowTechPreview((v) => !v)}
            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors ${
              showTechPreview
                ? 'bg-sky-700 text-white border-sky-700'
                : 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
            }`}
          >
            {showTechPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showTechPreview ? 'ซ่อน Preview as Tech' : 'Preview as Tech'}
          </button>

          {onOpenProductsTab && (
            <button
              type="button"
              onClick={onOpenProductsTab}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-xl"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-slate-600" />
              แก้รายการสินค้า
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => setConfirmResetAll(true)}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-xl disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            รีเซ็ตทั้งหมด
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'กำลังบันทึก...' : 'บันทึกทั้งหมด'}
          </button>
        </div>
      </div>

      {/* LIVE "PREVIEW AS TECH" PANEL */}
      {showTechPreview && (
        <section className="rounded-2xl border-2 border-sky-300 bg-[#F8FAFC] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-sky-200">
            <div>
              <p className="text-xs font-semibold text-sky-950 flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-sky-700" />
                Preview as Tech — จำลองหน้าจอที่ช่างเห็นจริงสำหรับสาขา {activeBranch}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                ตัวแปรระบบ <code className="font-mono text-slate-900">discipline_code="{activeBranch}"</code> ถูกล็อกปลอดภัยแยกจากข้อความที่แอดมินแก้
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowTechPreview(false)}
              className="text-xs font-medium text-sky-800 hover:underline"
            >
              ปิดโหมดตัวอย่าง
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            {/* Welcome Preview */}
            <div className="space-y-1">
              <p className="text-[11px] font-mono text-slate-400">ข้อความต้อนรับ (Admin Static + Fallback)</p>
              <h3 className="text-lg font-semibold text-slate-900">{safeResolvedDraft.hubTitleTh}</h3>
              <p className="text-xs text-slate-600">{safeResolvedDraft.hubSubtitleTh}</p>
            </div>

            {/* Safety Gate Preview */}
            <SafetyGateBanner
              disciplineCode={activeBranch}
              disciplineTitleTh={previewBranch.titleTh}
              adminSafetyWarningTh={previewBranch.safetyWarningTh}
              aiSafetyPrecheckTh="(ตัวอย่างผล AI สด) พบคราบเขม่าบริเวณขั้วต่อ L2 ควรตรวจสอบหลังตัดไฟ"
              acknowledged={previewSafetyAck}
              onToggleAcknowledge={() => setPreviewSafetyAck((v) => !v)}
              compact
            />

            {/* Floating Question Chips Preview */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-mono text-slate-400">
                แถบชิปคำถามแนะนำเหนือช่องพิมพ์ ({previewBranch.suggestedQuestions.length} ข้อ)
              </p>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {previewBranch.suggestedQuestions.map((q, idx) => (
                  <span
                    key={idx}
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-full text-slate-800 whitespace-nowrap shrink-0"
                  >
                    {q}
                  </span>
                ))}
              </div>
            </div>

            {/* Special Tool Slot Preview */}
            <SpecialToolSlotCard
              disciplineCode={activeBranch}
              branchConfig={previewBranch}
              ocrTokens={[activeBranch === 'EV_AUTO' ? 'P0105' : 'LC1D25M7']}
              symptomText="ตัวอย่างอาการหน้างาน"
              aiSummaryText="ตัวอย่างสรุปจาก AI"
            />
          </div>
        </section>
      )}

      {/* SECTION 1: Global Vision Hub Blocks */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-sky-700" />
            1. ข้อความต้อนรับและคู่มือส่วนกลาง (มี Fallback อัตโนมัติหากเว้นว่าง)
          </h3>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Hub Title */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">ข้อความต้อนรับหลัก (หัวข้อ)</label>
              <div className="flex items-center gap-2.5">
                <CharCounter value={draft.hubTitleTh} recommendedMax={72} hardMax={180} />
                <button
                  type="button"
                  onClick={() => updateGlobal('hubTitleTh', DEFAULT_VISION_HUB_CONFIG.hubTitleTh)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
            </div>
            <input
              type="text"
              maxLength={180}
              value={draft.hubTitleTh}
              onChange={(e) => updateGlobal('hubTitleTh', e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* Hub Subtitle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">คำอธิบายต้อนรับใต้หัวข้อ</label>
              <div className="flex items-center gap-2.5">
                <CharCounter value={draft.hubSubtitleTh} recommendedMax={160} hardMax={400} />
                <button
                  type="button"
                  onClick={() => updateGlobal('hubSubtitleTh', DEFAULT_VISION_HUB_CONFIG.hubSubtitleTh)}
                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
            </div>
            <input
              type="text"
              maxLength={400}
              value={draft.hubSubtitleTh}
              onChange={(e) => updateGlobal('hubSubtitleTh', e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* Photo Guide */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">คำแนะนำการถ่ายภาพหน้างาน</label>
              <button
                type="button"
                onClick={() => updateGlobal('photoGuideTh', DEFAULT_VISION_HUB_CONFIG.photoGuideTh)}
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={1200}
              value={draft.photoGuideTh}
              onChange={(e) => updateGlobal('photoGuideTh', e.target.value)}
              className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* Diagram Guide */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">คำแนะนำการอ่านไดอะแกรมทั่วไป</label>
              <button
                type="button"
                onClick={() =>
                  updateGlobal('diagramGuideGeneralTh', DEFAULT_VISION_HUB_CONFIG.diagramGuideGeneralTh)
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={1200}
              value={draft.diagramGuideGeneralTh}
              onChange={(e) => updateGlobal('diagramGuideGeneralTh', e.target.value)}
              className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* Quality Gate Note */}
          <div className="lg:col-span-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                คำอธิบายขั้นตอนตรวจคุณภาพภาพ (Image Quality Gate Note)
              </label>
              <button
                type="button"
                onClick={() =>
                  updateGlobal('qualityGateNoteTh', DEFAULT_VISION_HUB_CONFIG.qualityGateNoteTh)
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <input
              type="text"
              maxLength={600}
              value={draft.qualityGateNoteTh}
              onChange={(e) => updateGlobal('qualityGateNoteTh', e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>
      </section>

      {/* SECTION 2: 5-Branch Deep Editable Blocks + Special Tool Registry */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-sky-700" />
              2. ตั้งค่ารายสาขาทั้ง 5 สาขา + Special Tool Registry
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              รหัสระบบ <code className="font-mono text-slate-700">discipline_code</code> ถูกตรึงคงที่เพื่อป้องกันการจับคู่สาขาผิดพลาด
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              updateBranch(activeBranch, () => ({
                ...DEFAULT_DISCIPLINE_BLOCKS[activeBranch],
                suggestedQuestions: [...DEFAULT_DISCIPLINE_BLOCKS[activeBranch].suggestedQuestions],
                specialTool: { ...DEFAULT_DISCIPLINE_BLOCKS[activeBranch].specialTool },
              }))
            }
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset เฉพาะสาขา {activeBranch}
          </button>
        </div>

        {/* 5 Branch Sub-Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {ALL_TRIAGE_DISCIPLINES.map((code) => {
            const active = activeBranch === code;
            const b = draft.branches[code];
            return (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setActiveBranch(code);
                  setPreviewSafetyAck(false);
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span className="block font-mono text-[10px] font-semibold opacity-80">{code}</span>
                <span className="block text-xs font-medium truncate mt-0.5">{b.titleTh}</span>
              </button>
            );
          })}
        </div>

        {/* Branch Basic Info + Safety + Diagram Guide */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">ชื่อแสดงผลสาขา</label>
              <div className="flex items-center gap-2.5">
                <CharCounter value={currentBranch.titleTh} recommendedMax={48} hardMax={140} />
                <button
                  type="button"
                  onClick={() =>
                    updateBranch(activeBranch, (b) => ({ ...b, titleTh: defaultBranch.titleTh }))
                  }
                  className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
            </div>
            <input
              type="text"
              maxLength={140}
              value={currentBranch.titleTh}
              onChange={(e) =>
                updateBranch(activeBranch, (b) => ({ ...b, titleTh: e.target.value }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">ขอบเขตงานย่อยของสาขา</label>
              <button
                type="button"
                onClick={() =>
                  updateBranch(activeBranch, (b) => ({ ...b, subtitleTh: defaultBranch.subtitleTh }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <input
              type="text"
              maxLength={320}
              value={currentBranch.subtitleTh}
              onChange={(e) =>
                updateBranch(activeBranch, (b) => ({ ...b, subtitleTh: e.target.value }))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* Safety Warning */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-amber-950 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                คำเตือน Safety Gate ({activeBranch})
              </label>
              <button
                type="button"
                onClick={() =>
                  updateBranch(activeBranch, (b) => ({
                    ...b,
                    safetyWarningTh: defaultBranch.safetyWarningTh,
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={1000}
              value={currentBranch.safetyWarningTh}
              onChange={(e) =>
                updateBranch(activeBranch, (b) => ({ ...b, safetyWarningTh: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-amber-300 bg-amber-50/40 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-600"
            />
          </div>

          {/* Branch Diagram & Photo Guide */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                คำแนะนำการถ่ายภาพ &amp; ไดอะแกรม ({activeBranch})
              </label>
              <button
                type="button"
                onClick={() =>
                  updateBranch(activeBranch, (b) => ({
                    ...b,
                    diagramGuideTh: defaultBranch.diagramGuideTh,
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            </div>
            <textarea
              rows={3}
              maxLength={1000}
              value={currentBranch.diagramGuideTh}
              onChange={(e) =>
                updateBranch(activeBranch, (b) => ({ ...b, diagramGuideTh: e.target.value }))
              }
              className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>

        {/* Suggested Questions CRUD + Reorder */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <MessageSquarePlus className="w-4 h-4 text-sky-700" />
                คำถามแนะนำประจำสาขา {activeBranch} ({currentBranch.suggestedQuestions.length}/15 ข้อ)
              </h4>
              <p className="text-[11px] text-slate-500">
                แสดงเป็นชิปเหนือช่องพิมพ์และในขั้นที่ 2 (เพิ่ม แก้ไข ลบ และจัดลำดับขึ้น-ลงได้)
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                updateBranch(activeBranch, (b) => ({
                  ...b,
                  suggestedQuestions: [...defaultBranch.suggestedQuestions],
                }))
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-sky-700"
            >
              <RotateCcw className="w-3 h-3" />
              คืนค่าชุดคำถามเริ่มต้น
            </button>
          </div>

          <div className="space-y-2">
            {currentBranch.suggestedQuestions.map((q, idx) => (
              <div
                key={`${activeBranch}-q-${idx}`}
                className="flex items-center gap-2 bg-white p-2 rounded-xl border border-slate-200"
              >
                <span className="text-[11px] font-mono text-slate-400 w-6 text-center shrink-0">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  maxLength={300}
                  value={q}
                  onChange={(e) => handleEditQuestion(idx, e.target.value)}
                  className="flex-1 min-h-[38px] px-2.5 py-1.5 text-xs text-slate-900 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-sky-600"
                />
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMoveQuestion(idx, -1)}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 disabled:opacity-30"
                    title="เลื่อนขึ้น"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === currentBranch.suggestedQuestions.length - 1}
                    onClick={() => handleMoveQuestion(idx, 1)}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 disabled:opacity-30"
                    title="เลื่อนลง"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteQuestion(idx)}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-red-200 hover:bg-red-50 text-red-700"
                    title="ลบคำถามนี้"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <input
              type="text"
              maxLength={300}
              value={newQuestionText}
              onChange={(e) => setNewQuestionText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddQuestion();
                }
              }}
              placeholder="พิมพ์คำถามแนะนำใหม่สำหรับสาขานี้แล้วกด เพิ่มคำถาม"
              className="flex-1 min-h-[42px] px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
            <button
              type="button"
              onClick={handleAddQuestion}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-sky-700 hover:bg-sky-800 text-white rounded-xl shrink-0"
            >
              <Plus className="w-4 h-4" />
              เพิ่มคำถาม
            </button>
          </div>
        </div>

        {/* Special Tool Slot Editor (With Character Counters on Short Labels) */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Wrench className="w-4 h-4 text-sky-700" />
                Special Tool Registry — สาขา {activeBranch}
                {activeBranch === 'EV_AUTO' && (
                  <span className="text-sky-800 font-normal">
                    · รองรับเชื่อมต่อเว็บแอปสแกนเนอร์ OBD2 มอเตอร์ไซค์
                  </span>
                )}
              </h4>
            </div>
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentBranch.specialTool.enabled}
                  onChange={(e) => updateBranchTool(activeBranch, { enabled: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-sky-700 focus:ring-sky-600"
                />
                เปิดใช้งานช่องนี้
              </label>
              <button
                type="button"
                onClick={() =>
                  updateBranch(activeBranch, (b) => ({
                    ...b,
                    specialTool: { ...defaultBranch.specialTool },
                  }))
                }
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-sky-700"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Slot
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-slate-700">ชื่อช่องเครื่องมือ</label>
                <CharCounter
                  value={currentBranch.specialTool.slotTitle}
                  recommendedMax={64}
                  hardMax={140}
                />
              </div>
              <input
                type="text"
                maxLength={140}
                value={currentBranch.specialTool.slotTitle}
                onChange={(e) => updateBranchTool(activeBranch, { slotTitle: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-slate-700">
                  ข้อความบนปุ่มกด (ควรสั้นเพื่อไม่ล้นจอมือถือ)
                </label>
                <CharCounter
                  value={currentBranch.specialTool.buttonLabel}
                  recommendedMax={32}
                  hardMax={80}
                />
              </div>
              <input
                type="text"
                maxLength={80}
                value={currentBranch.specialTool.buttonLabel}
                onChange={(e) => updateBranchTool(activeBranch, { buttonLabel: e.target.value })}
                className="w-full min-h-[40px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-700">คำอธิบายช่องเครื่องมือ</label>
              <textarea
                rows={2}
                maxLength={400}
                value={currentBranch.specialTool.slotDescription}
                onChange={(e) =>
                  updateBranchTool(activeBranch, { slotDescription: e.target.value })
                }
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
            </div>

            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-700">
                URL เว็บแอปเครื่องมือพิเศษ หรือโมดูลภายใน
              </label>
              <input
                type="text"
                maxLength={600}
                value={currentBranch.specialTool.toolUrl}
                onChange={(e) => updateBranchTool(activeBranch, { toolUrl: e.target.value })}
                placeholder={
                  activeBranch === 'EV_AUTO'
                    ? 'เช่น https://moto-obd2-scanner.example.com/diagnose'
                    : 'เช่น https://your-tool.example.com หรือ internal:calculator'
                }
                className="w-full min-h-[40px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-xl"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {INTERNAL_TOOL_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => updateBranchTool(activeBranch, { toolUrl: preset.value })}
                    className="px-2.5 py-1 text-[11px] rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Query Param รหัส / DTC
                  </label>
                  <CharCounter
                    value={currentBranch.specialTool.queryParamCode}
                    recommendedMax={18}
                    hardMax={40}
                  />
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={currentBranch.specialTool.queryParamCode}
                  onChange={(e) =>
                    updateBranchTool(activeBranch, { queryParamCode: e.target.value })
                  }
                  placeholder="dtc หรือ code"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Query Param อาการ
                  </label>
                  <CharCounter
                    value={currentBranch.specialTool.queryParamSymptom}
                    recommendedMax={18}
                    hardMax={40}
                  />
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={currentBranch.specialTool.queryParamSymptom}
                  onChange={(e) =>
                    updateBranchTool(activeBranch, { queryParamSymptom: e.target.value })
                  }
                  placeholder="symptom"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-xl"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-semibold text-slate-700">
                    Query Param บริบท AI
                  </label>
                  <CharCounter
                    value={currentBranch.specialTool.queryParamContext}
                    recommendedMax={18}
                    hardMax={40}
                  />
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={currentBranch.specialTool.queryParamContext}
                  onChange={(e) =>
                    updateBranchTool(activeBranch, { queryParamContext: e.target.value })
                  }
                  placeholder="context"
                  className="w-full min-h-[38px] px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-700">
                ข้อความสถานะใต้การ์ด
              </label>
              <input
                type="text"
                maxLength={240}
                value={currentBranch.specialTool.statusNote}
                onChange={(e) => updateBranchTool(activeBranch, { statusNote: e.target.value })}
                className="w-full min-h-[38px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl"
              />
            </div>
          </div>

          {/* Live Link Preview */}
          <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs space-y-1.5">
            <p className="font-semibold text-slate-800 flex items-center gap-1.5">
              {sampleToolLaunch.kind === 'invalid' ? (
                <AlertCircle className="w-4 h-4 text-red-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              )}
              พรีวิวการส่งต่อลิงก์จริง ({activeBranch})
            </p>
            {sampleToolLaunch.kind === 'external' && sampleToolLaunch.url && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <code className="text-[11px] font-mono text-sky-900 break-all bg-sky-50 px-2 py-1 rounded">
                  {sampleToolLaunch.url}
                </code>
                <a
                  href={sampleToolLaunch.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline shrink-0"
                >
                  ทดสอบเปิดลิงก์
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
            {sampleToolLaunch.kind === 'internal' && (
              <p className="text-slate-600">
                เชื่อมโมดูลภายในแอป:{' '}
                <code className="font-mono text-slate-900">
                  internal:{sampleToolLaunch.internalTarget}
                </code>
              </p>
            )}
            {sampleToolLaunch.kind === 'unconfigured' && (
              <p className="text-amber-800">{sampleToolLaunch.reason}</p>
            )}
            {sampleToolLaunch.kind === 'invalid' && (
              <p className="text-red-700">{sampleToolLaunch.reason}</p>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Save Bar */}
      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าทั้งหมดลงระบบ'}
        </button>
      </div>

      <ConfirmDialog
        open={confirmResetAll}
        title="รีเซ็ตบล็อคข้อความและเครื่องมือ 5 สาขาทั้งหมด?"
        description="ค่าที่กรอกไว้ในแบบร่างจะถูกแทนที่ด้วยข้อความเริ่มต้นของ EngHelper ทั้ง 5 สาขา (คุณต้องกดปุ่มบันทึกอีกครั้งจึงจะมีผลจริง)"
        confirmLabel="คืนค่าเริ่มต้นทั้งหมด"
        onConfirm={handleResetAllConfirmed}
        onCancel={() => setConfirmResetAll(false)}
      />
    </div>
  );
}
