import React, { useEffect, useState } from 'react';
import { Stethoscope, ShieldAlert, Save, FilePlus2, AlertCircle } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { saveAnalysisRecord } from '../services/firestoreService';
import type {
  KnowledgeDoc,
  IndustryContext,
  TechnicalDiagnosisResponse,
  UserMemoryProfile,
  VerifiedKnowledgeEntry,
} from '../types/engineering';
import {
  buildIndustryAwarePayload,
  getIndustryPack,
} from '../types/engineering';

interface TechnicalDiagnosisViewProps {
  uid: string;
  userMemory?: UserMemoryProfile | null;
  verifiedKnowledge?: VerifiedKnowledgeEntry[];
  knowledgeDocs: KnowledgeDoc[];
  industryContext: IndustryContext;
  onAnalysisSaved: () => void;
  onCreateReportFromDiagnosis: (draft: {
    equipmentName: string;
    reportedSymptom: string;
    inspectionFindings: string;
    rootCause: string;
    correctiveAction: string;
    recommendations: string;
  }) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DOMAINS = [
  'Electrical Troubleshooting',
  'HVAC Troubleshooting',
  'Motor Troubleshooting',
  'Pump Troubleshooting',
  'Automotive Troubleshooting',
  'Motorcycle Troubleshooting',
  'PCB Troubleshooting',
  'Building Maintenance',
];

export function TechnicalDiagnosisView({
  uid,
  userMemory,
  verifiedKnowledge = [],
  knowledgeDocs,
  industryContext,
  onAnalysisSaved,
  onCreateReportFromDiagnosis,
  onNotify,
}: TechnicalDiagnosisViewProps) {
  const industryPack = getIndustryPack(industryContext.industryType);
  const industryDocs = knowledgeDocs.filter((doc) =>
    industryPack.knowledgeCategories.includes(doc.category)
  );
  const industryVerified = verifiedKnowledge.filter((entry) =>
    industryPack.disciplines.includes(entry.discipline)
  );
  const [domain, setDomain] = useState(DOMAINS[0]);
  const [equipmentName, setEquipmentName] = useState('');
  const [symptom, setSymptom] = useState('');
  const [measurements, setMeasurements] = useState('');
  const [history, setHistory] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TechnicalDiagnosisResponse | null>(null);

  useEffect(() => {
    setDomain(industryPack.defaultDomain);
  }, [industryContext.industryType]);

  const handleDiagnose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!equipmentName.trim() || !symptom.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const tokens = `${equipmentName} ${symptom} ${domain}`
        .toLowerCase()
        .split(/[\s,.;:/()-]+/)
        .filter((t) => t.length >= 2);
      const matchedVerified = [...industryVerified]
        .map((v) => {
          const hay = `${v.title} ${v.discipline} ${v.systemOrBuilding} ${v.content} ${v.keySpecs}`.toLowerCase();
          const score = tokens.reduce((acc, tok) => (hay.includes(tok) ? acc + 1 : acc), 0);
          return { v, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map(({ v }) => ({
          title: v.title,
          discipline: v.discipline,
          knowledgeType: v.knowledgeType,
          systemOrBuilding: v.systemOrBuilding,
          content: v.content.slice(0, 2200),
          keySpecs: v.keySpecs.slice(0, 800),
          safetyNotes: v.safetyNotes.slice(0, 600),
          verifiedDate: v.verifiedDate,
        }));

      const kbContext = industryDocs.slice(0, 3).map((d) => ({
        title: d.title,
        docType: d.docType,
        category: d.category,
        excerpt: d.extractedText.slice(0, 4000),
        sections: d.sections,
      }));
      const res = await apiClient.runDiagnosis({
        domain,
        equipmentName: equipmentName.trim(),
        symptom: [
          industryPack.promptContext,
          industryPack.safetyGate,
          `ชุดเช็กลิสต์: ${industryPack.checklist.join(' | ')}`,
          symptom.trim(),
        ].join('\n'),
        measurements: measurements.trim() || undefined,
        history: history.trim() || undefined,
        knowledgeDocs: kbContext,
        verifiedKnowledge: matchedVerified,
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
      });
      setResult(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์อาการเสียได้');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!result) return;
    setSaving(true);
    try {
      await saveAnalysisRecord(uid, {
        mode: 'technical_diagnosis',
        category: result.domain || domain,
        title: `RCA: ${equipmentName.trim()} — ${symptom.trim().slice(0, 80)}`,
        inputSummary: `${symptom} | Measurements: ${measurements || '-'}`,
        resultPayload: buildIndustryAwarePayload(
          result as unknown as Record<string, unknown>,
          industryContext
        ),
      });
      onAnalysisSaved();
      onNotify('บันทึกผลวิเคราะห์ RCA ลงฐานข้อมูลแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Technical Diagnosis — Root Cause Analysis</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          วิเคราะห์อาการเสียเชิงระบบ เรียงลำดับจุดวัด เครื่องมือ ค่าที่คาดหวัง วิธีแปลผล และขั้นตอนทดสอบหลังซ่อม โดยไม่แนะนำเปลี่ยนอะไหล่แบบสุ่ม
        </p>
      </div>

      <form onSubmit={handleDiagnose} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">สาขาระบบงาน (Domain)</label>
            <select
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {DOMAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ชื่ออุปกรณ์ / รุ่น / พิกัด</label>
            <input
              type="text"
              required
              value={equipmentName}
              onChange={(e) => setEquipmentName(e.target.value)}
              placeholder="เช่น Chiller Water Pump Grundfos CR 32-4 (3-Phase 11kW)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">อาการผิดปกติที่พบ</label>
          <textarea
            rows={3}
            required
            value={symptom}
            onChange={(e) => setSymptom(e.target.value)}
            placeholder="ระบุอาการที่เกิดขึ้น เวลาเกิดอาการ เสียง กลิ่น รหัสแจ้งเตือน (Error Code) หรือการทริปของอุปกรณ์ป้องกัน"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              ค่าตรวจวัดจริงหน้างาน (หลักฐานประกอบการปรับสมมติฐาน)
            </label>
            <textarea
              rows={3}
              value={measurements}
              onChange={(e) => setMeasurements(e.target.value)}
              placeholder="เช่น แรงดัน L1-L2=395V, L2-L3=394V, L3-L1=396V | กระแส 18A | Suction 65 psi | Discharge 280 psi"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">ประวัติการซ่อมหรือการเปลี่ยนแปลงล่าสุด</label>
            <textarea
              rows={3}
              value={history}
              onChange={(e) => setHistory(e.target.value)}
              placeholder="เช่น เพิ่งเปลี่ยน Mechanical Seal เมื่อ 2 สัปดาห์ก่อน หรือเพิ่งมีการล้างคอยล์ร้อน"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
          >
            <Stethoscope className="w-4 h-4" />
            {loading ? 'กำลังวิเคราะห์ Root Cause...' : 'วิเคราะห์สาเหตุและสร้างแผนตรวจวัด'}
          </button>
        </div>
      </form>

      {result && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">{result.domain}</p>
              <h2 className="text-lg font-semibold text-slate-900 mt-0.5">{result.symptom_summary}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onCreateReportFromDiagnosis({
                    equipmentName,
                    reportedSymptom: symptom,
                    inspectionFindings: measurements || 'รอผลตรวจวัดตามแผนตรวจสอบ',
                    rootCause: result.possible_causes.join('; '),
                    correctiveAction: result.inspection_priority_steps
                      .map((s) => `${s.priority}. ${s.check_point}: ${s.corrective_action}`)
                      .join('\n'),
                    recommendations: result.post_repair_verification.join('; '),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                ส่งต่อสร้างรายงานซ่อม
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'กำลังบันทึก...' : 'บันทึกผล RCA'}
              </button>
            </div>
          </div>

          {result.safety_warnings.length > 0 && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200">
              <p className="text-sm font-semibold text-red-900 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4" />
                มาตรการความปลอดภัยก่อนตรวจวัด (Safety Precautions)
              </p>
              <ul className="mt-2 space-y-1 text-sm text-red-900 list-disc pl-5">
                {result.safety_warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">สาเหตุที่เป็นไปได้ (Possible Root Causes)</h3>
              <ul className="mt-2 space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                {result.possible_causes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </div>
            {result.evidence_gaps.length > 0 && (
              <div className="p-4 rounded-lg bg-amber-50 border border-amber-200">
                <h3 className="text-sm font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4" />
                  ข้อมูลที่ยังขาดเพื่อยืนยันสาเหตุแน่ชัด
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-amber-900 list-disc pl-5">
                  {result.evidence_gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Priority Inspection Matrix */}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 mb-3">
              ลำดับความสำคัญในการตรวจสอบและจุดวัด (Priority Inspection Matrix)
            </h3>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold w-12">ลำดับ</th>
                    <th className="py-2.5 px-3 font-semibold">จุดวัด / ขั้นตอนตรวจ</th>
                    <th className="py-2.5 px-3 font-semibold">เครื่องมือ</th>
                    <th className="py-2.5 px-3 font-semibold">ค่าที่คาดหวัง</th>
                    <th className="py-2.5 px-3 font-semibold">วิธีแปลผล</th>
                    <th className="py-2.5 px-3 font-semibold">แนวทางแก้ไข</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-800">
                  {result.inspection_priority_steps.map((step, i) => (
                    <tr key={i} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-3 font-mono tabular-nums font-semibold text-slate-900">
                        {step.priority}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-900">{step.check_point}</td>
                      <td className="py-3 px-3">{step.tool_required}</td>
                      <td className="py-3 px-3 font-mono text-sky-900">{step.expected_value}</td>
                      <td className="py-3 px-3 leading-relaxed">{step.interpretation}</td>
                      <td className="py-3 px-3 leading-relaxed">{step.corrective_action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-slate-900">การทดสอบยืนยันหลังซ่อม (Post-Repair Verification)</h3>
            <ol className="mt-2 space-y-1.5 text-sm text-slate-700 list-decimal pl-5">
              {result.post_repair_verification.map((v, i) => (
                <li key={i}>{v}</li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}
