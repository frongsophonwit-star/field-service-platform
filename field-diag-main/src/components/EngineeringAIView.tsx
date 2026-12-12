import React, { useEffect, useState } from 'react';
import {
  Send,
  BookOpen,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Code2,
  Save,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { validateSafeExternalUrl } from '../utils/marketplaceMatcher';
import {
  createVerifiedKnowledge,
  saveAnalysisRecord,
  formatThaiDateTime,
} from '../services/firestoreService';
import type {
  EngineeringAIResponse,
  EngineeringDiscipline,
  IndustryContext,
  KnowledgeDoc,
  AnalysisRecord,
  UserMemoryProfile,
  VerifiedKnowledgeEntry,
} from '../types/engineering';
import {
  buildIndustryAwarePayload,
  getIndustryPack,
} from '../types/engineering';

interface EngineeringAIViewProps {
  uid: string;
  verifierName: string;
  isAdmin?: boolean;
  userMemory: UserMemoryProfile | null;
  verifiedKnowledge: VerifiedKnowledgeEntry[];
  knowledgeDocs: KnowledgeDoc[];
  analyses: AnalysisRecord[];
  industryContext: IndustryContext;
  onAnalysisSaved: () => void;
  onVerifiedSaved: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const CATEGORIES = [
  'Auto-detect',
  'Electrical & Power Distribution',
  'Control Panel & PLC',
  'Motor & Drive',
  'Pump & Piping',
  'HVAC & Chiller',
  'PCB & Electronics',
  'Automotive & Motorcycle',
  'Building Maintenance',
];

export function EngineeringAIView({
  uid,
  verifierName,
  isAdmin = false,
  userMemory,
  verifiedKnowledge,
  knowledgeDocs,
  analyses,
  industryContext,
  onAnalysisSaved,
  onVerifiedSaved,
  onNotify,
}: EngineeringAIViewProps) {
  const industryPack = getIndustryPack(industryContext.industryType);
  const industryDocs = knowledgeDocs.filter((doc) =>
    industryPack.knowledgeCategories.includes(doc.category)
  );
  const industryVerified = verifiedKnowledge.filter((entry) =>
    industryPack.disciplines.includes(entry.discipline)
  );
  const [category, setCategory] = useState('Auto-detect');
  const [prompt, setPrompt] = useState('');
  const [useRag, setUseRag] = useState(true);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EngineeringAIResponse | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    setCategory(industryPack.defaultCategory);
  }, [industryContext.industryType]);

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : prev.length < 5 ? [...prev, id] : prev
    );
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setLoading(true);
    setError(null);

    try {
      let contextDocs: Array<{
        title: string;
        docType: string;
        category: string;
        excerpt: string;
        sections?: string[];
      }> = [];

      if (useRag && industryDocs.length > 0) {
        if (selectedDocIds.length > 0) {
          contextDocs = industryDocs
            .filter((d) => selectedDocIds.includes(d.id))
            .map((d) => ({
              title: d.title,
              docType: d.docType,
              category: d.category,
              excerpt: d.extractedText.slice(0, 6000),
              sections: d.sections,
            }));
        } else {
          // Automatic RAG retrieval via semantic search endpoint
          const searchRes = await apiClient.semanticSearch({
            query: prompt,
            docs: industryDocs.slice(0, 30).map((d) => ({
              id: d.id,
              title: d.title,
              summary: d.summary,
              extractedText: d.extractedText.slice(0, 6000),
              tags: d.tags,
            })),
          });
          const topIds = searchRes.data.ranked
            .filter((r) => r.score >= 0.25)
            .slice(0, 3)
            .map((r) => r.id);
          contextDocs = industryDocs
            .filter((d) => topIds.includes(d.id))
            .map((d) => ({
              title: d.title,
              docType: d.docType,
              category: d.category,
              excerpt: d.extractedText.slice(0, 6000),
              sections: d.sections,
            }));
        }
      }

      // Priority 1: pull relevant verified_knowledge entries first
      const qLower = prompt.toLowerCase();
      const matchedVerified = industryVerified
        .map((v) => {
          const hay = `${v.title} ${v.systemOrBuilding} ${v.discipline} ${v.keySpecs} ${v.content} ${v.tags.join(' ')}`.toLowerCase();
          const words = qLower.split(/\s+/).filter((w) => w.length >= 2);
          const hits = words.filter((w) => hay.includes(w)).length;
          return { v, score: hits };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map(({ v }) => ({
          title: v.title,
          discipline: v.discipline,
          knowledgeType: v.knowledgeType,
          sourceType: v.sourceType,
          referenceTitle: v.referenceTitle,
          referenceUrl: v.referenceUrl,
          linkStatus: v.linkStatus,
          verifiedBy: v.verifiedBy || v.verifiedByName,
          systemOrBuilding: v.systemOrBuilding,
          content: v.content.slice(0, 3500),
          keySpecs: v.keySpecs,
          safetyNotes: v.safetyNotes,
          verifiedDate: v.verifiedDate,
        }));

      const industryPrompt = [
        industryPack.promptContext,
        industryPack.safetyGate,
        `ชุดเช็กลิสต์: ${industryPack.checklist.join(' | ')}`,
        `คำถาม/เคสงาน: ${prompt.trim()}`,
      ].join('\n');

      const res = await apiClient.analyzeEngineering({
        prompt: industryPrompt,
        category,
        userMemory: userMemory
          ? {
              displayName: userMemory.displayName,
              jobTitle: userMemory.jobTitle,
              specialty: userMemory.specialty,
              responseStyle: userMemory.responseStyle,
              managedAssets: userMemory.managedAssets,
              notes: userMemory.notes,
            }
          : undefined,
        verifiedKnowledge: matchedVerified,
        knowledgeDocs: contextDocs,
      });
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ข้อมูลด้วย Gemini AI ได้');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveResult = async () => {
    if (!result) return;
    setSaving(true);
    try {
      await saveAnalysisRecord(uid, {
        mode: 'engineering_ai',
        category: result.category || category,
        title: prompt.trim().slice(0, 140),
        inputSummary: prompt.trim().slice(0, 2000),
        resultPayload: buildIndustryAwarePayload(
          result as unknown as Record<string, unknown>,
          industryContext
        ),
      });
      onAnalysisSaved();
      onNotify('บันทึกผลวิเคราะห์ลงประวัติฐานข้อมูลแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกผลวิเคราะห์ไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteToVerifiedKnowledge = async () => {
    if (!result) return;
    setVerifying(true);
    try {
      const catStr = `${result.category} ${category}`.toLowerCase();
      const inferredDiscipline: EngineeringDiscipline = catStr.includes('auto') || catStr.includes('motor') && catStr.includes('ev')
        ? 'EV/Auto'
        : catStr.includes('pcb') || catStr.includes('electr') && !catStr.includes('electrical')
          ? 'PCB'
          : catStr.includes('pump') || catStr.includes('hvac') || catStr.includes('mech')
            ? 'Mechanical/Piping'
            : catStr.includes('network') || catStr.includes('civil')
              ? 'Civil/Network'
              : 'MEP';

      const content = [
        `คำถาม/เคสงาน: ${prompt.trim()}`,
        result.verified_facts.length ? `\nข้อเท็จจริงที่ยืนยันแล้ว:\n- ${result.verified_facts.join('\n- ')}` : '',
        result.recommended_tests.length ? `\nจุดตรวจวัด:\n- ${result.recommended_tests.join('\n- ')}` : '',
        result.recommended_actions.length ? `\nแนวทางแก้ไข:\n- ${result.recommended_actions.join('\n- ')}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await createVerifiedKnowledge(uid, {
        verifiedByName: verifierName || userMemory?.displayName || 'Engineer',
        title: prompt.trim().slice(0, 140) || result.category,
        discipline: inferredDiscipline,
        knowledgeType: 'Troubleshooting Guide',
        systemOrBuilding: userMemory?.managedAssets?.split(',')[0]?.trim() || result.category || 'ระบบหน้างาน',
        content,
        keySpecs: result.verified_facts.slice(0, 3).join(' | '),
        mermaidCode: '',
        safetyNotes: result.safety_warnings.join(' · '),
        tags: [inferredDiscipline, result.category].filter(Boolean).slice(0, 8),
        verifiedDate: new Date().toISOString().slice(0, 10),
      });
      onVerifiedSaved();
      onNotify('ยืนยันและบันทึกลงคลังความรู้จริง (verified_knowledge) แล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกลงคลังความรู้จริงไม่สำเร็จ', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const aiHistory = analyses.filter((a) => a.mode === 'engineering_ai');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Engineering AI Core</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            วิเคราะห์ปัญหาวิศวกรรมแบบอ้างอิงหลักฐาน (Structured Output) แยกข้อเท็จจริงจากสมมติฐานและเชื่อมต่อ RAG Knowledge Base
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Query Form */}
        <form
          onSubmit={handleAnalyze}
          className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">หมวดหมู่งานวิศวกรรม</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none py-2">
                <input
                  type="checkbox"
                  checked={useRag}
                  onChange={(e) => setUseRag(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                />
                <span>ค้นหาและอ้างอิงจาก Knowledge Base ({industryDocs.length} เอกสาร)</span>
              </label>
            </div>
          </div>

          {useRag && industryDocs.length > 0 && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80">
              <p className="text-xs font-medium text-slate-700 mb-2">
                เลือกเอกสารเฉพาะเจาะจง (ไม่เลือก = ค้นหาอัตโนมัติด้วย Semantic Search สูงสุด 3 เอกสาร)
              </p>
              <div className="flex flex-wrap gap-2">
                {industryDocs.slice(0, 12).map((doc) => {
                  const active = selectedDocIds.includes(doc.id);
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`px-2.5 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {doc.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              รายละเอียดปัญหา ค่าตรวจวัด หรือคำถามทางเทคนิค
            </label>
            <textarea
              rows={5}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="ตัวอย่าง: มอเตอร์ปั๊มน้ำ 3 เฟส 15 kW 380V กินกระแส L1=31A, L2=30.5A, L3=24A หลังเดินเครื่อง 20 นาที Overload Relay ทริป ค่าฉนวน Megger วัดได้ 45 MΩ ขอการวิเคราะห์สาเหตุและจุดตรวจสอบ"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 leading-relaxed"
            />
          </div>

          {error && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-500">
              ระบบป้องกันการสร้างข้อมูลเท็จ: หากขาดค่าตรวจวัด AI จะแจ้งข้อมูลที่ต้องวัดเพิ่มเติมโดยไม่เดาตัวเลข
            </p>
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              {loading ? 'กำลังวิเคราะห์...' : 'วิเคราะห์ทางวิศวกรรม'}
            </button>
          </div>
        </form>

        {/* Saved History Sidebar */}
        <aside className="bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            ประวัติการวิเคราะห์ที่บันทึกไว้ ({aiHistory.length})
          </h2>
          {aiHistory.length === 0 ? (
            <p className="py-8 text-xs text-slate-500 text-center">
              ยังไม่มีรายการบันทึก เมื่อวิเคราะห์เสร็จสามารถกดบันทึกไว้ใช้อ้างอิงภายหลังได้
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
              {aiHistory.map((item) => (
                <button
                  key={item.analysisId}
                  type="button"
                  onClick={() => {
                    setPrompt(item.inputSummary);
                    const rawPayload = (item.resultPayload || {}) as Partial<EngineeringAIResponse>;
                    setResult({
                      ...rawPayload,
                      category: rawPayload.category || item.category || 'Electrical',
                      observations: Array.isArray(rawPayload.observations) ? rawPayload.observations : [],
                      verified_facts: Array.isArray(rawPayload.verified_facts) ? rawPayload.verified_facts : [],
                      possible_causes: Array.isArray(rawPayload.possible_causes) ? rawPayload.possible_causes : [],
                      recommended_tests: Array.isArray(rawPayload.recommended_tests) ? rawPayload.recommended_tests : [],
                      safety_warnings: Array.isArray(rawPayload.safety_warnings) ? rawPayload.safety_warnings : [],
                      recommended_actions: Array.isArray(rawPayload.recommended_actions) ? rawPayload.recommended_actions : [],
                      sources: Array.isArray(rawPayload.sources) ? rawPayload.sources : [],
                    });
                  }}
                  className="w-full text-left py-3 hover:bg-slate-50 px-2 -mx-2 rounded-lg transition-colors"
                >
                  <p className="text-xs font-medium text-slate-900 line-clamp-2">{item.title}</p>
                  <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                    {item.category} · {formatThaiDateTime(item.createdAt)}
                  </p>
                </button>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Structured Engineering Analysis Result */}
      {result && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">หมวดหมู่ผลการวิเคราะห์</p>
              <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{result.category}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handlePromoteToVerifiedKnowledge()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {verifying ? 'กำลังบันทึก...' : 'ยืนยันลงคลังความรู้จริง'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5" />
                {showRawJson ? 'มุมมองสรุป' : 'ดู JSON Schema'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveResult}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'กำลังบันทึก...' : 'บันทึกผลวิเคราะห์'}
              </button>
            </div>
          </div>

          {showRawJson ? (
            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
              {JSON.stringify(result, null, 2)}
            </pre>
          ) : (
            <>
              {/* Safety Warnings */}
              {result.safety_warnings.length > 0 && (
                <div className="p-4 rounded-lg bg-red-50 border border-red-200">
                  <div className="flex items-center gap-2 text-red-900 font-semibold text-sm">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>คำเตือนด้านความปลอดภัย (Safety Warnings)</span>
                  </div>
                  <ul className="mt-2 space-y-1.5 text-sm text-red-900 list-disc pl-5">
                    {result.safety_warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.insufficient_data_notes && (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">หมายเหตุข้อมูลที่ยังไม่เพียงพอ</p>
                    <p className="mt-1">{result.insufficient_data_notes}</p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      ข้อเท็จจริงที่ยืนยันได้ (Verified Facts)
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                      {result.verified_facts.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">ข้อสังเกตหน้างาน (Observations)</h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                      {result.observations.map((o, i) => (
                        <li key={i}>{o}</li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">สาเหตุที่เป็นไปได้ (Possible Causes)</h3>
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                      {result.possible_causes.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">การตรวจวัดที่แนะนำ (Recommended Tests)</h3>
                    <ol className="mt-2 space-y-1.5 text-sm text-slate-700 list-decimal pl-5">
                      {result.recommended_tests.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ol>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">แนวทางดำเนินการแก้ไข (Recommended Actions)</h3>
                    <ol className="mt-2 space-y-1.5 text-sm text-slate-700 list-decimal pl-5">
                      {result.recommended_actions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>

              {/* Source Citations */}
              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-slate-600" />
                  แหล่งอ้างอิง (Source Citations)
                </h3>
                {result.sources.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">ไม่พบเอกสารอ้างอิงในฐานข้อมูลสำหรับคำถามนี้</p>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {result.sources.map((src, i) => {
                      const candidateUrl = (src.reference_url || '').trim();
                      const verifiedRealUrl =
                        candidateUrl &&
                        validateSafeExternalUrl(candidateUrl).valid &&
                        verifiedKnowledge.some((vk) => (vk.referenceUrl || '').trim() === candidateUrl)
                          ? candidateUrl
                          : '';
                      return (
                        <div key={i} className="p-3.5 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-slate-900">{src.document_title}</span>
                            <span className="text-xs font-mono text-slate-600">
                              {src.source_type === 'VERIFIED_KNOWLEDGE_BASE'
                                ? 'อ้างอิงจากคลังความรู้จริง (Verified KB)'
                                : src.source_type === 'KNOWLEDGE_BASE'
                                  ? 'อ้างอิงจากคู่มือ Knowledge Base'
                                  : 'ความรู้ทางวิศวกรรมทั่วไป'}{' '}
                              · {src.page_or_section}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600 leading-relaxed">{src.excerpt}</p>
                          {verifiedRealUrl && (
                            <a
                              href={verifiedRealUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1.5 inline-flex items-center gap-1 text-xs text-sky-700 hover:underline font-medium"
                            >
                              เปิดเอกสารอ้างอิงต้นฉบับ
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
