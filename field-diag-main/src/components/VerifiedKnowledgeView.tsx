import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Plus,
  Search,
  Trash2,
  X,
  Building2,
  CheckCircle2,
  Layers,
  ExternalLink,
  Link2,
  Loader2,
} from 'lucide-react';
import { createVerifiedKnowledge, deleteVerifiedKnowledge } from '../services/firestoreService';
import { apiClient } from '../services/apiClient';
import { validateSafeExternalUrl } from '../utils/marketplaceMatcher';
import { MermaidRenderer } from './MermaidRenderer';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  EngineeringDiscipline,
  ReferenceLinkStatus,
  VerifiedKnowledgeEntry,
  VerifiedKnowledgeSourceType,
  VerifiedKnowledgeType,
} from '../types/engineering';

interface VerifiedKnowledgeViewProps {
  uid: string;
  verifierName: string;
  isAdmin: boolean;
  entries: VerifiedKnowledgeEntry[];
  loading: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const DISCIPLINE_OPTIONS: Array<{ id: EngineeringDiscipline; label: string; shortLabel: string }> = [
  { id: 'MEP', label: 'ไฟฟ้าอาคาร & ตู้คอนโทรล (MEP)', shortLabel: 'ไฟฟ้าอาคาร (MEP)' },
  { id: 'EV/Auto', label: 'รถยนต์ & มอเตอร์ไซค์ (EV/Auto)', shortLabel: 'ยานยนต์ (EV/Auto)' },
  { id: 'PCB', label: 'อิเล็กทรอนิกส์ & บอร์ด (PCB)', shortLabel: 'อิเล็กทรอนิกส์ (PCB)' },
  { id: 'Mechanical/Piping', label: 'เครื่องกล & ระบบท่อ (P&ID / ไฮดรอลิก)', shortLabel: 'เครื่องกล & ท่อ' },
  { id: 'Civil/Network', label: 'โยธา & เครือข่าย (Civil / CCTV / Telecom)', shortLabel: 'โยธา & เครือข่าย' },
];

const KNOWLEDGE_TYPES: Array<{ id: VerifiedKnowledgeType; label: string }> = [
  { id: 'Equipment Spec', label: 'สเปกอุปกรณ์จริง (Equipment Spec)' },
  { id: 'Verified Circuit', label: 'วงจรที่ตรวจยืนยันแล้ว (Verified Circuit)' },
  { id: 'SOP', label: 'ขั้นตอนปฏิบัติงานมาตรฐาน (SOP)' },
  { id: 'Troubleshooting Guide', label: 'วิธีเช็กจุดเสียที่พิสูจน์แล้ว (Troubleshooting)' },
];

const SOURCE_TYPES: VerifiedKnowledgeSourceType[] = [
  'มาตรฐานสากล/วสท. (IEC/IEEE/ISO/EIT)',
  'Datasheet / คู่มือผู้ผลิต',
  'ตรวจวัดหน้างานจริง (Field Verified)',
];

const LINK_STATUS_STYLE: Record<ReferenceLinkStatus, { label: string; className: string }> = {
  verified: {
    label: 'ลิงก์ใช้งานได้',
    className: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  unverified: {
    label: 'รอตรวจลิงก์',
    className: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  broken: {
    label: 'ลิงก์เสีย',
    className: 'text-red-800 bg-red-50 border-red-200',
  },
  'no-link': {
    label: 'ไม่มีลิงก์ภายนอก',
    className: 'text-slate-700 bg-slate-100 border-slate-200',
  },
};

export function VerifiedKnowledgeView({
  uid,
  verifierName,
  isAdmin,
  entries,
  loading,
  onRefresh,
  onNotify,
}: VerifiedKnowledgeViewProps) {
  const [disciplineFilter, setDisciplineFilter] = useState<'ALL' | EngineeringDiscipline>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | VerifiedKnowledgeSourceType>('ALL');
  const [linkStatusFilter, setLinkStatusFilter] = useState<'ALL' | ReferenceLinkStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingLink, setCheckingLink] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VerifiedKnowledgeEntry | null>(null);

  // Form states
  const [title, setTitle] = useState('');
  const [discipline, setDiscipline] = useState<EngineeringDiscipline>('MEP');
  const [knowledgeType, setKnowledgeType] = useState<VerifiedKnowledgeType>('Equipment Spec');
  const [sourceType, setSourceType] = useState<VerifiedKnowledgeSourceType>('ตรวจวัดหน้างานจริง (Field Verified)');
  const [referenceTitle, setReferenceTitle] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [linkStatus, setLinkStatus] = useState<ReferenceLinkStatus>('no-link');
  const [lastCheckedAt, setLastCheckedAt] = useState('');
  const [systemOrBuilding, setSystemOrBuilding] = useState('');
  const [content, setContent] = useState('');
  const [keySpecs, setKeySpecs] = useState('');
  const [safetyNotes, setSafetyNotes] = useState('');
  const [mermaidCode, setMermaidCode] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [verifiedDate, setVerifiedDate] = useState(() => new Date().toISOString().slice(0, 10));

  const resetForm = () => {
    setTitle('');
    setDiscipline('MEP');
    setKnowledgeType('Equipment Spec');
    setSourceType('ตรวจวัดหน้างานจริง (Field Verified)');
    setReferenceTitle('');
    setReferenceUrl('');
    setLinkStatus('no-link');
    setLastCheckedAt('');
    setLinkFeedback(null);
    setSystemOrBuilding('');
    setContent('');
    setKeySpecs('');
    setSafetyNotes('');
    setMermaidCode('');
    setTagsText('');
    setVerifiedDate(new Date().toISOString().slice(0, 10));
  };

  const handleCheckLink = async () => {
    const trimmed = referenceUrl.trim();
    if (!trimmed) {
      setLinkStatus('no-link');
      setLastCheckedAt(new Date().toISOString());
      setLinkFeedback('ไม่มี URL อ้างอิง — ตั้งสถานะเป็นไม่มีลิงก์ภายนอก');
      return;
    }
    setCheckingLink(true);
    setLinkFeedback(null);
    try {
      const { result } = await apiClient.checkReferenceLink(trimmed);
      setLinkStatus(result.linkStatus);
      setLastCheckedAt(result.checkedAt);
      setLinkFeedback(result.message);
      onNotify(result.message, result.linkStatus === 'broken' ? 'error' : 'success');
    } catch (err) {
      setLinkStatus('unverified');
      const msg = err instanceof Error ? err.message : 'ตรวจลิงก์ไม่สำเร็จ';
      setLinkFeedback(msg);
      onNotify(msg, 'error');
    } finally {
      setCheckingLink(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !systemOrBuilding.trim() || !content.trim()) {
      onNotify('กรุณากรอกหัวข้อ ชื่อระบบ/อาคาร และเนื้อหาที่ยืนยันแล้วให้ครบถ้วน', 'error');
      return;
    }
    const cleanUrl = referenceUrl.trim();
    if (cleanUrl && !validateSafeExternalUrl(cleanUrl).valid) {
      onNotify('ลิงก์อ้างอิงต้องขึ้นต้นด้วย https:// ที่ถูกต้องเท่านั้น', 'error');
      return;
    }
    setSaving(true);
    try {
      await createVerifiedKnowledge(uid, {
        verifiedByName: verifierName || 'Engineer',
        verifiedBy: verifierName || 'Engineer',
        title: title.trim(),
        discipline,
        knowledgeType,
        sourceType,
        referenceTitle: referenceTitle.trim(),
        referenceUrl: cleanUrl,
        linkStatus: cleanUrl ? (linkStatus === 'no-link' ? 'unverified' : linkStatus) : 'no-link',
        lastCheckedAt,
        systemOrBuilding: systemOrBuilding.trim(),
        content: content.trim(),
        keySpecs: keySpecs.trim(),
        mermaidCode: mermaidCode.trim(),
        safetyNotes: safetyNotes.trim(),
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 15),
        verifiedDate,
      });
      onNotify('บันทึกลงคลังความรู้จริง (verified_knowledge) เรียบร้อยแล้ว', 'success');
      resetForm();
      setShowAddForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteVerifiedKnowledge(deleteTarget.id, deleteTarget.title);
      onNotify('ลบรายการออกจากคลังความรู้จริงแล้ว', 'success');
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ', 'error');
    }
  };

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((item) => {
      if (disciplineFilter !== 'ALL' && item.discipline !== disciplineFilter) return false;
      const itemSource = item.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)';
      if (sourceFilter !== 'ALL' && itemSource !== sourceFilter) return false;
      const itemLinkStatus: ReferenceLinkStatus =
        item.linkStatus || (item.referenceUrl ? 'unverified' : 'no-link');
      if (linkStatusFilter !== 'ALL' && itemLinkStatus !== linkStatusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.systemOrBuilding.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.keySpecs.toLowerCase().includes(q) ||
        (item.referenceTitle || '').toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [entries, disciplineFilter, sourceFilter, linkStatusFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            คลังความรู้จริงที่ยืนยันแล้ว (Verified Knowledge Base)
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            เก็บเฉพาะข้อมูลทางเทคนิคที่ผ่านการตรวจยืนยันพร้อมแหล่งที่มาจริง (มาตรฐาน วสท./IEC, Datasheet, วัดหน้างาน) — AI จะดึงข้อมูลจากคลังนี้มาอ้างอิงเป็นอันดับแรกเสมอ
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            {showAddForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {showAddForm ? 'ปิดฟอร์ม' : 'เพิ่มความรู้จริงที่ยืนยันแล้ว'}
          </button>
        )}
      </div>

      {/* Policy Notice */}
      <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-start gap-3 text-xs text-emerald-950">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <span className="font-semibold">มาตรฐานความโปร่งใสของแหล่งอ้างอิง (verified_knowledge):</span>{' '}
          แยกขาดจากแชตคุยเล่นและประวัติงานส่วนตัว ทุกรายการระบุแหล่งที่มาและตรวจสถานะลิงก์จริงได้ เพื่อให้ AI อ้างอิงเฉพาะเอกสารที่มีอยู่จริงโดยไม่สร้างลิงก์ปลอม
        </p>
      </div>

      {/* Add Verified Knowledge Form (Admin only) */}
      {isAdmin && showAddForm && (
        <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 pb-3 border-b border-slate-100">
            บันทึกความรู้จริงที่ผ่านการตรวจสอบหน้างานแล้ว
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อหัวข้อความรู้ *</label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น สเปกตู้ MDB อาคาร A และลำดับการปลดสับเบรกเกอร์"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อระบบ / อาคาร / เครื่องจักร *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={systemOrBuilding}
                onChange={(e) => setSystemOrBuilding(e.target.value)}
                placeholder="เช่น อาคารสำนักงาน 1 · ห้องไฟฟ้าชั้น B1 · ปั๊ม Booster ชุดที่ 2"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สาขางาน (5 สาขา)</label>
              <select
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value as EngineeringDiscipline)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {DISCIPLINE_OPTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทความรู้</label>
              <select
                value={knowledgeType}
                onChange={(e) => setKnowledgeType(e.target.value as VerifiedKnowledgeType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {KNOWLEDGE_TYPES.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">วันที่ตรวจสอบ/อัปเดต</label>
              <input
                type="date"
                value={verifiedDate}
                onChange={(e) => setVerifiedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Source & Link Check */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทแหล่งที่มา</label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as VerifiedKnowledgeSourceType)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                >
                  {SOURCE_TYPES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อเอกสาร / มาตรฐานอ้างอิง</label>
                <input
                  type="text"
                  value={referenceTitle}
                  onChange={(e) => setReferenceTitle(e.target.value)}
                  placeholder="เช่น มาตรฐาน วสท. 2564 หรือ Datasheet ผู้ผลิต"
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ลิงก์อ้างอิงต้นฉบับ (https:// · ไม่บังคับ)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={referenceUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setReferenceUrl(val);
                    if (!val.trim()) setLinkStatus('no-link');
                    else if (linkStatus === 'no-link') setLinkStatus('unverified');
                  }}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={checkingLink}
                  onClick={() => void handleCheckLink()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 min-h-[40px] shrink-0"
                >
                  {checkingLink ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                  ตรวจลิงก์
                </button>
              </div>
              {linkFeedback && (
                <p className="mt-1.5 text-xs text-slate-600">{linkFeedback}</p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              รายละเอียดความรู้ / ขั้นตอน SOP / การไล่สายที่ยืนยันแล้ว *
            </label>
            <textarea
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="ระบุหลักการทำงาน จุดต่อสาย ค่ามาตรฐานที่วัดได้จริง หรือขั้นตอนเช็กจุดเสียที่พิสูจน์แล้ว..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สเปกสำคัญ / รหัสอะไหล่ที่ยืนยัน (Key Specs)</label>
              <textarea
                rows={2}
                value={keySpecs}
                onChange={(e) => setKeySpecs(e.target.value)}
                placeholder="เช่น Schneider LC1D25M7 คอยล์ 220VAC, Overload LRD21 ตั้ง 14A"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ข้อควรระวังความปลอดภัยเฉพาะระบบ</label>
              <textarea
                rows={2}
                value={safetyNotes}
                onChange={(e) => setSafetyNotes(e.target.value)}
                placeholder="เช่น มีแหล่งจ่ายสำรองจาก Generator ต้องตัด ATS และวัด 0V ทุกเฟสก่อนแตะ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">โค้ดแผนผัง Mermaid.js (ถ้ามี)</label>
              <textarea
                rows={3}
                value={mermaidCode}
                onChange={(e) => setMermaidCode(e.target.value)}
                placeholder="flowchart TD ..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">คำค้น / แท็ก (คั่นด้วยลูกน้ำ)</label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="เช่น MDB, Booster Pump, Contactor, 380V"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                resetForm();
              }}
              className="px-4 py-2 text-sm border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg disabled:opacity-50"
            >
              {saving ? 'กำลังบันทึก...' : 'ยืนยันและบันทึกลงคลังความรู้จริง'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Multi-Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div className="relative lg:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อระบบ อาคาร ชื่อมาตรฐาน สเปก หรือขั้นตอน SOP..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'ALL' | VerifiedKnowledgeSourceType)}
            className="lg:col-span-3 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกประเภทแหล่งที่มา</option>
            {SOURCE_TYPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={linkStatusFilter}
            onChange={(e) => setLinkStatusFilter(e.target.value as 'ALL' | ReferenceLinkStatus)}
            className="lg:col-span-3 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกสถานะลิงก์อ้างอิง</option>
            <option value="verified">ลิงก์ใช้งานได้ (Verified)</option>
            <option value="unverified">รอตรวจลิงก์ (Unverified)</option>
            <option value="broken">ลิงก์เสีย (Broken)</option>
            <option value="no-link">ไม่มีลิงก์ภายนอก</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setDisciplineFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              disciplineFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            ทุกสาขา ({entries.length})
          </button>
          {DISCIPLINE_OPTIONS.map((d) => {
            const count = entries.filter((e) => e.discipline === d.id).length;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDisciplineFilter(d.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  disciplineFilter === d.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {d.shortLabel} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Verified Knowledge List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          กำลังโหลดคลังความรู้จริง...
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-3 text-sm font-medium text-slate-900">ยังไม่มีรายการในคลังความรู้จริงสำหรับเงื่อนไขนี้</p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            {isAdmin
              ? 'ผู้ดูแลระบบสามารถกดปุ่ม "ยืนยันและบันทึกลงคลังความรู้จริง" จากหน้าวิเคราะห์ภาพ หรือเพิ่มข้อมูลจริงที่หน้านี้และหน้า /admin ได้ทันที'
              : 'คลังความรู้จริงคัดกรองและอัปเดตโดยผู้ดูแลระบบ เมื่อมีรายการยืนยันแล้ว AI จะดึงไปอ้างอิงให้ทันที'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredEntries.map((item) => {
            const isOpen = expandedId === item.id;
            const status: ReferenceLinkStatus =
              item.linkStatus || (item.referenceUrl ? 'unverified' : 'no-link');
            const safeUrl =
              item.referenceUrl && validateSafeExternalUrl(item.referenceUrl).valid
                ? item.referenceUrl
                : '';
            return (
              <article key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-emerald-800">{item.discipline}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-700">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {item.systemOrBuilding}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">อัปเดต {item.verifiedDate}</span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border ${LINK_STATUS_STYLE[status].className}`}
                      >
                        {LINK_STATUS_STYLE[status].label}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-semibold text-slate-900">{item.title}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ยืนยันโดย {item.verifiedBy || item.verifiedByName}
                      {item.referenceTitle ? ` · อ้างอิง: ${item.referenceTitle}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : item.id)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      {isOpen ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียดเต็ม'}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="p-2 text-red-700 hover:bg-red-50 rounded-lg"
                        title="ลบรายการ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {isOpen ? item.content : item.content.slice(0, 260) + (item.content.length > 260 ? '...' : '')}
                </p>

                {safeUrl && (
                  <div className="p-3 rounded-lg bg-sky-50/70 border border-sky-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-sky-950">เอกสารอ้างอิงต้นฉบับ: </span>
                      <span className="text-sky-900">{item.referenceTitle || safeUrl}</span>
                      {item.lastCheckedAt && (
                        <span className="ml-2 text-[11px] font-mono text-slate-500">
                          (ตรวจล่าสุด {new Date(item.lastCheckedAt).toLocaleDateString('th-TH')})
                        </span>
                      )}
                    </div>
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-sky-800 hover:underline font-semibold shrink-0"
                    >
                      เปิดเอกสาร
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                )}

                {item.keySpecs && (
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <span className="font-semibold text-slate-900">สเปกสำคัญ: </span>
                    <span className="font-mono text-slate-700">{item.keySpecs}</span>
                  </div>
                )}

                {isOpen && item.safetyNotes && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                    <span className="font-semibold">ความปลอดภัยเฉพาะระบบ: </span>
                    {item.safetyNotes}
                  </div>
                )}

                {isOpen && item.mermaidCode && (
                  <div className="pt-2 space-y-2">
                    <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-sky-700" />
                      แผนผังวงจร / ระบบที่ยืนยันแล้ว
                    </p>
                    <MermaidRenderer code={item.mermaidCode} title={item.title} showSourceToggle />
                  </div>
                )}

                {item.tags.length > 0 && (
                  <p className="text-[11px] text-slate-500 pt-1">
                    คำค้น: {item.tags.join(' · ')}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายการจากคลังความรู้จริง"
        description={`ต้องการลบ "${deleteTarget?.title}" ออกจากคลังความรู้จริงหรือไม่?`}
        confirmLabel="ลบรายการ"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
