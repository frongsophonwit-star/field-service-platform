import React, { useEffect, useState } from 'react';
import { Upload, Search, Trash2, Edit3, Eye, Plus, FileText, X } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import {
  createKnowledgeDoc,
  updateKnowledgeDoc,
  deleteKnowledgeDoc,
  formatThaiDateTime,
} from '../services/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  IndustryContext,
  KnowledgeCategory,
  KnowledgeDoc,
  KnowledgeDocType,
} from '../types/engineering';
import { getIndustryPack } from '../types/engineering';

interface KnowledgeBaseViewProps {
  uid: string;
  docs: KnowledgeDoc[];
  loading: boolean;
  industryContext: IndustryContext;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DOC_TYPES: KnowledgeDocType[] = [
  'Service Manual',
  'Wiring Diagram',
  'Datasheet',
  'Technical Manual',
  'Equipment Specification',
  'Maintenance Procedure',
  'Engineering Reference',
  'Standard',
];

const CATEGORIES: KnowledgeCategory[] = [
  'Electrical',
  'Electronics',
  'HVAC',
  'Motor',
  'Pump',
  'Mechanical',
  'Automotive',
  'Motorcycle',
  'Plumbing',
  'Industrial',
  'General',
];

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

export function KnowledgeBaseView({
  uid,
  docs,
  loading,
  industryContext,
  onRefresh,
  onNotify,
}: KnowledgeBaseViewProps) {
  const industryPack = getIndustryPack(industryContext.industryType);
  const industryDocs = docs.filter((doc) =>
    industryPack.knowledgeCategories.includes(doc.category)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [semanticResults, setSemanticResults] = useState<
    Array<{ id: string; score: number; matchedSnippet: string }> | null
  >(null);
  const [semanticMethod, setSemanticMethod] = useState<string | null>(null);
  const [searchingSemantic, setSearchingSemantic] = useState(false);

  // Upload / Create / Edit state
  const [showForm, setShowForm] = useState(false);
  const [editingDoc, setEditingDoc] = useState<KnowledgeDoc | null>(null);
  const [viewingDoc, setViewingDoc] = useState<KnowledgeDoc | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeDoc | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<KnowledgeDocType>('Service Manual');
  const [category, setCategory] = useState<KnowledgeCategory>('Electrical');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('text/plain');
  const [pageCount, setPageCount] = useState(1);
  const [extractedText, setExtractedText] = useState('');
  const [summary, setSummary] = useState('');
  const [sectionsText, setSectionsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'workspace'>('workspace');

  const [page, setPage] = useState(1);
  const pageSize = 8;

  useEffect(() => {
    setCategory(industryPack.knowledgeCategories[0]);
    setCategoryFilter('ALL');
    setSemanticResults(null);
    setSemanticMethod(null);
    setPage(1);
  }, [industryContext.industryType]);

  const resetForm = () => {
    setEditingDoc(null);
    setTitle('');
    setDocType('Service Manual');
    setCategory(industryPack.knowledgeCategories[0]);
    setFileName('');
    setMimeType('text/plain');
    setPageCount(1);
    setExtractedText('');
    setSummary('');
    setSectionsText('');
    setTagsText('');
    setVisibility('workspace');
  };

  const openEdit = (doc: KnowledgeDoc) => {
    setEditingDoc(doc);
    setTitle(doc.title);
    setDocType(doc.docType);
    setCategory(doc.category);
    setFileName(doc.fileName);
    setMimeType(doc.mimeType);
    setPageCount(doc.pageCount);
    setExtractedText(doc.extractedText);
    setSummary(doc.summary);
    setSectionsText(doc.sections.join(', '));
    setTagsText(doc.tags.join(', '));
    setVisibility(doc.visibility);
    setShowForm(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      onNotify('ขนาดไฟล์เกิน 10 MB กรุณาเลือกไฟล์ขนาดเล็กลง', 'error');
      return;
    }

    setFileName(file.name);
    if (!title) {
      setTitle(file.name.replace(/\.[^/.]+$/, ''));
    }

    // Handle plain text or markdown directly
    if (file.type === 'text/plain' || file.name.endsWith('.md') || file.name.endsWith('.txt') || file.name.endsWith('.csv')) {
      try {
        setMimeType('text/plain');
        const text = await file.text();
        setExtractedText(text.slice(0, 120000));
        setSummary(text.slice(0, 260));
        onNotify('อ่านข้อความจากไฟล์เรียบร้อยแล้ว', 'success');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ข้อความได้', 'error');
      } finally {
        e.target.value = '';
      }
      return;
    }

    // PDF or Image -> server-side Gemini extraction
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      onNotify('รองรับเฉพาะไฟล์ PDF, JPG, PNG, WEBP, TXT หรือ MD เท่านั้น', 'error');
      e.target.value = '';
      return;
    }

    setMimeType(file.type);
    setExtracting(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const resultStr = String(reader.result || '');
          resolve(resultStr.includes(',') ? resultStr.split(',')[1] : resultStr);
        };
        reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
        reader.readAsDataURL(file);
      });

      const res = await apiClient.extractDocument({
        fileBase64: base64,
        mimeType: file.type,
        fileName: file.name,
      });
      setExtractedText(res.data.extractedText || '');
      setSummary(res.data.summary || '');
      setPageCount(res.data.pageCount || 1);
      setSectionsText((res.data.sections || []).join(', '));
      setTagsText((res.data.tags || []).join(', '));
      onNotify('สกัดข้อความและหัวข้อจากเอกสารด้วย Gemini AI สำเร็จ', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'สกัดข้อความจากไฟล์ไม่สำเร็จ', 'error');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const handleSaveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !extractedText.trim()) {
      onNotify('กรุณาระบุชื่อเอกสารและเนื้อหาทางเทคนิค', 'error');
      return;
    }
    setSaving(true);
    const sections = sectionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 40);
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);

    try {
      if (editingDoc) {
        await updateKnowledgeDoc(editingDoc.id, {
          title: title.trim(),
          docType,
          category,
          extractedText,
          summary: summary.trim() || extractedText.slice(0, 240),
          sections,
          tags,
          visibility,
        });
        onNotify('อัปเดตเอกสารใน Knowledge Base แล้ว', 'success');
      } else {
        await createKnowledgeDoc(uid, {
          title: title.trim(),
          docType,
          category,
          fileName: fileName || `${title.trim().slice(0, 40)}.txt`,
          mimeType,
          pageCount,
          extractedText,
          summary: summary.trim() || extractedText.slice(0, 240),
          sections,
          tags,
          visibility,
        });
        onNotify('เพิ่มเอกสารเข้า Knowledge Base เรียบร้อยแล้ว', 'success');
      }
      resetForm();
      setShowForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกเอกสารไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSemanticSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSemanticResults(null);
      setSemanticMethod(null);
      return;
    }
    if (industryDocs.length === 0) {
      setSemanticResults([]);
      return;
    }
    setSearchingSemantic(true);
    try {
      const res = await apiClient.semanticSearch({
        query: searchQuery.trim(),
        docs: industryDocs.slice(0, 50).map((d) => ({
          id: d.id,
          title: d.title,
          summary: d.summary,
          extractedText: d.extractedText.slice(0, 8000),
          tags: d.tags,
        })),
      });
      setSemanticResults(res.data.ranked.filter((r) => r.score > 0.05));
      setSemanticMethod(res.data.method);
      setPage(1);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ค้นหา Semantic Search ไม่สำเร็จ', 'error');
    } finally {
      setSearchingSemantic(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteKnowledgeDoc(deleteTarget.id, deleteTarget.title);
      onNotify('ลบเอกสารออกจาก Knowledge Base แล้ว', 'success');
      setDeleteTarget(null);
      if (viewingDoc?.id === deleteTarget.id) setViewingDoc(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบเอกสารไม่สำเร็จ', 'error');
    }
  };

  // Filtered & sorted list
  const filteredDocs = (() => {
    let list = industryDocs;
    if (categoryFilter !== 'ALL') {
      list = list.filter((d) => d.category === categoryFilter);
    }
    if (semanticResults) {
      const scoreMap = new Map(semanticResults.map((r) => [r.id, r]));
      return list
        .filter((d) => scoreMap.has(d.id))
        .sort((a, b) => (scoreMap.get(b.id)?.score ?? 0) - (scoreMap.get(a.id)?.score ?? 0));
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q) ||
          d.extractedText.toLowerCase().includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q))
      );
    }
    return list;
  })();

  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / pageSize));
  const pagedDocs = filteredDocs.slice((page - 1) * pageSize, page * pageSize);
  const snippetMap = new Map((semanticResults ?? []).map((r) => [r.id, r]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Engineering Knowledge Base (RAG)</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            จัดเก็บ Service Manual, Wiring Diagram, Datasheet และมาตรฐานงานช่าง พร้อม Vector Semantic Search และการอ้างอิงแหล่งที่มาจริง
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            resetForm();
            setShowForm(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          เพิ่มเอกสาร / อัปโหลดคู่มือ
        </button>
      </div>

      {/* Upload / Edit Form */}
      {showForm && (
        <form onSubmit={handleSaveDoc} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">
              {editingDoc ? 'แก้ไขเอกสาร Knowledge Base' : 'อัปโหลดและทำดัชนีเอกสารใหม่'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!editingDoc && (
            <div className="p-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900">อัปโหลดไฟล์ PDF, รูปภาพคู่มือ หรือไฟล์ข้อความ (.txt / .md)</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  ขนาดไม่เกิน 10 MB — ระบบจะสกัดข้อความ ชื่อหัวข้อ และเลขหน้าด้วย Gemini AI เพื่อใช้ทำ RAG Citation
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5" />
                {extracting ? 'กำลังสกัดข้อความ...' : 'เลือกไฟล์เอกสาร'}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                  disabled={extracting}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อเอกสาร (Title)</label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="เช่น Daikin VRV IV Service Manual หรือ Schneider Tesys D Datasheet"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">จำนวนหน้า (Page Count)</label>
              <input
                type="number"
                min={1}
                max={5000}
                value={pageCount}
                onChange={(e) => setPageCount(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทเอกสาร</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as KnowledgeDocType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {DOC_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">หมวดหมู่วิศวกรรม</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                {industryPack.knowledgeCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">สิทธิ์การเข้าถึงเอกสาร</label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'private' | 'workspace')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="workspace">แชร์ใน Workspace (ทีมวิศวกรเข้าถึงได้)</option>
                <option value="private">ส่วนตัว (เฉพาะเจ้าของเอกสาร)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">หัวข้อสำคัญในเอกสาร (คั่นด้วยลูกน้ำ)</label>
              <input
                type="text"
                value={sectionsText}
                onChange={(e) => setSectionsText(e.target.value)}
                placeholder="เช่น Page 1: Specifications, Page 4: Wiring Diagram, Page 12: Error Codes"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">คำค้น / Tags (คั่นด้วยลูกน้ำ)</label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="เช่น MDB, 3-Phase, Contactor, LC1D25"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">บทสรุปเอกสาร (Summary)</label>
            <input
              type="text"
              maxLength={2000}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="สรุปสาระสำคัญของเอกสารโดยย่อ"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ข้อความที่สกัดได้ / เนื้อหาเอกสารสำหรับ RAG (ระบุเลขหน้า เช่น [Page 1] เพื่อให้ AI อ้างอิงแม่นยำ)
            </label>
            <textarea
              rows={6}
              required
              value={extractedText}
              onChange={(e) => setExtractedText(e.target.value)}
              placeholder="วางเนื้อหาคู่มือหรืออัปโหลดไฟล์ PDF/ภาพด้านบนเพื่อให้ระบบสกัดข้อความอัตโนมัติ"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving || extracting}
              className="px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
            >
              {saving ? 'กำลังบันทึก...' : editingDoc ? 'บันทึกการแก้ไข' : 'บันทึกเข้าฐานข้อมูล'}
            </button>
          </div>
        </form>
      )}

      {/* Semantic Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <form onSubmit={handleSemanticSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) {
                  setSemanticResults(null);
                  setSemanticMethod(null);
                }
              }}
              placeholder="ค้นหาแบบ Semantic Search เช่น ค่าความต้านทานฉนวนมอเตอร์ หรือ Error Code E4..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">ทุกหมวดหมู่</option>
            {industryPack.knowledgeCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={searchingSemantic}
            className="px-4 py-2 text-sm font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {searchingSemantic ? 'กำลังค้นหา...' : 'Semantic Search'}
          </button>
        </form>
        {semanticMethod && (
          <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
            <span>
              โหมดค้นหา: <span className="font-mono font-medium text-slate-900">{semanticMethod}</span> · พบ{' '}
              <span className="font-mono tabular-nums">{filteredDocs.length}</span> เอกสารที่เกี่ยวข้อง
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSemanticResults(null);
                setSemanticMethod(null);
              }}
              className="text-sky-700 hover:underline"
            >
              ล้างผลค้นหา
            </button>
          </div>
        )}
      </div>

      {/* Document Table / List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">กำลังโหลดเอกสาร Knowledge Base...</div>
        ) : pagedDocs.length === 0 ? (
          <div className="p-12 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="mt-3 text-sm font-medium text-slate-900">
              {industryDocs.length === 0 ? 'ยังไม่มีเอกสารใน Knowledge Base' : 'ไม่พบเอกสารที่ตรงกับเงื่อนไขการค้นหาในฐานข้อมูล'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              อัปโหลด Service Manual, Datasheet หรือ Wiring Diagram เพื่อให้ Engineering AI ใช้อ้างอิงคำตอบพร้อมเลขหน้า
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {pagedDocs.map((doc) => {
              const hit = snippetMap.get(doc.id);
              const canModify = doc.ownerId === uid;
              return (
                <div key={doc.id} className="p-5 hover:bg-slate-50/70 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900">{doc.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {doc.docType} · {doc.category} · <span className="font-mono tabular-nums">{doc.pageCount} หน้า</span> ·{' '}
                        {doc.visibility === 'workspace' ? 'Workspace' : 'Private'} · อัปเดต {formatThaiDateTime(doc.updatedAt)}
                      </p>
                      <p className="mt-2 text-xs text-slate-700 leading-relaxed">
                        {hit ? `ข้อความที่ตรงคำค้น: "${hit.matchedSnippet}"` : doc.summary}
                      </p>
                      {hit && (
                        <p className="mt-1 text-xs font-mono tabular-nums text-sky-700">
                          Relevance Score: {(hit.score * 100).toFixed(1)}%
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewingDoc(doc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        อ่าน
                      </button>
                      {canModify && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            ลบ
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              หน้า {page} / {totalPages} (ทั้งหมด {filteredDocs.length} เอกสาร)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1.5 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                ก่อนหน้า
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-300 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                ถัดไป
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Document Reader Drawer/Modal */}
      {viewingDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">{viewingDoc.title}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {viewingDoc.docType} · {viewingDoc.category} · {viewingDoc.fileName} · {viewingDoc.pageCount} หน้า
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingDoc(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {viewingDoc.sections.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-1">สารบัญ / หัวข้ออ้างอิง</p>
                  <p className="text-xs text-slate-600">{viewingDoc.sections.join(' · ')}</p>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">เนื้อหาเอกสารฉบับเต็ม</p>
                <pre className="whitespace-pre-wrap text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-4 leading-relaxed">
                  {viewingDoc.extractedText}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบเอกสาร"
        description={`ต้องการลบเอกสาร "${deleteTarget?.title || ''}" ออกจาก Knowledge Base หรือไม่? การลบนี้ไม่สามารถย้อนกลับได้`}
        confirmLabel="ลบเอกสาร"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
