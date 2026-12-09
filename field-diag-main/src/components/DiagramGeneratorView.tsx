import React, { useEffect, useState } from 'react';
import { GitBranch, RefreshCw, Save, Trash2 } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { saveDiagram, deleteDiagram, formatThaiDateTime } from '../services/firestoreService';
import { MermaidRenderer } from './MermaidRenderer';
import type { DiagramType, EngineeringDiagram } from '../types/engineering';

interface DiagramGeneratorViewProps {
  uid: string;
  savedDiagrams: EngineeringDiagram[];
  initialDraft?: {
    title: string;
    diagramType: DiagramType;
    mermaidCode: string;
    notes: string;
  } | null;
  onClearDraft?: () => void;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const DIAGRAM_TYPES: DiagramType[] = [
  'Electrical Diagram',
  'Power Circuit',
  'Control Circuit',
  'Wiring Diagram',
  'Process Flow',
  'P&ID Concept',
  'Troubleshooting Flowchart',
  'Network Diagram',
];

const DEFAULT_MERMAID = `flowchart LR
  subgraph ZONE_POWER["โซนแหล่งจ่าย (Power Source)"]
    MDB["ตู้จ่ายไฟหลัก MDB 380V 3-Phase"] --> MCCB["MCCB 100A 3P"]
  end
  subgraph ZONE_CTRL["โซนป้องกันและควบคุม (Control & Protection)"]
    KM1["Magnetic Contactor KM1"] --> OL["Thermal Overload Relay"]
    CTRL["วงจรควบคุม 220V (Start / Stop / E-Stop)"] -.-> KM1
  end
  subgraph ZONE_LOAD["โซนโหลดปลายทาง (Load)"]
    M1["มอเตอร์ปั๊มน้ำ 15 kW"]
  end
  MCCB --> KM1
  OL --> M1`;

export function DiagramGeneratorView({
  uid,
  savedDiagrams,
  initialDraft,
  onClearDraft,
  onRefresh,
  onNotify,
}: DiagramGeneratorViewProps) {
  const [diagramType, setDiagramType] = useState<DiagramType>('Power Circuit');
  const [title, setTitle] = useState('วงจรสตาร์ทมอเตอร์ DOL แบบจัดกลุ่มโซน');
  const [description, setDescription] = useState('');
  const [mermaidCode, setMermaidCode] = useState(DEFAULT_MERMAID);
  const [notes, setNotes] = useState('ตัวอย่างแผนภาพวงจรกำลังและควบคุมที่จัดกลุ่ม Subgraph แยกโซนเพื่อไม่ให้เส้นทับกัน');
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialDraft) {
      setTitle(initialDraft.title);
      setDiagramType(initialDraft.diagramType);
      setMermaidCode(initialDraft.mermaidCode);
      setNotes(initialDraft.notes);
      onClearDraft?.();
    }
  }, [initialDraft, onClearDraft]);

  const handleGenerate = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!description.trim()) {
      onNotify('กรุณาระบุรายละเอียดไดอะแกรมที่ต้องการสร้าง', 'error');
      return;
    }
    setGenerating(true);
    try {
      const res = await apiClient.generateDiagram({
        diagramType,
        description: `${description.trim()} (บังคับจัดกลุ่มด้วย subgraph แยกโซนให้ชัดเจนเพื่อไม่ให้เส้นทับกัน)`,
      });
      setTitle(res.data.title || title);
      setMermaidCode(res.data.mermaidCode);
      setNotes(res.data.notes || '');
      onNotify('สร้าง Mermaid Diagram จัดกลุ่มโซนเรียบร้อยแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'สร้างไดอะแกรมไม่สำเร็จ', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleSave = async () => {
    if (syntaxError) {
      onNotify('กรุณาแก้ไข Syntax Error ก่อนบันทึกไดอะแกรม', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveDiagram(uid, {
        title: title.trim() || 'Engineering Diagram',
        diagramType,
        mermaidCode,
        notes,
      });
      onRefresh();
      onNotify('บันทึกไดอะแกรมลง Firestore แล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSaved = async (diagramId: string) => {
    try {
      await deleteDiagram(diagramId);
      onRefresh();
      onNotify('ลบไดอะแกรมแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Engineering Diagram Generator (Mermaid.js)</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          สร้างและแก้ไขแผนผังวงจรไฟฟ้า คอนโทรล ยานยนต์ ท่อ/P&ID และเครือข่ายแบบจัดกลุ่ม Subgraph ลดเส้นไขว้ พร้อมตรวจสอบ Syntax ก่อนแสดงผล
        </p>
      </div>

      {/* AI Generation Prompt Bar */}
      <form onSubmit={handleGenerate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทไดอะแกรม</label>
            <select
              value={diagramType}
              onChange={(e) => setDiagramType(e.target.value as DiagramType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {DIAGRAM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อไดอะแกรม</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="อธิบายวงจรหรือระบบ เช่น วงจร Star-Delta Starter มอเตอร์ 30kW หรือระบบไฟหน้ารถยนต์ผ่านรีเลย์ 4 ขา"
            className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <GitBranch className="w-4 h-4" />
            {generating ? 'กำลังสร้าง...' : 'สร้างด้วย AI'}
          </button>
          <button
            type="button"
            disabled={generating || !description.trim()}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            Regenerate
          </button>
        </div>
      </form>

      {/* Split Preview & Source Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Diagram Preview (Zone Grouped)</h2>
            <button
              type="button"
              disabled={saving || Boolean(syntaxError)}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </div>
          <div className="mt-4 flex-1">
            <MermaidRenderer
              code={mermaidCode}
              title={title}
              diagramType={diagramType}
              onCodeFixed={(fixed) => setMermaidCode(fixed)}
              onSyntaxStateChange={setSyntaxError}
            />
          </div>
          {notes && <p className="mt-3 text-xs text-slate-600">{notes}</p>}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">Mermaid Source (แก้ไขได้ทันที)</h2>
          </div>
          <textarea
            value={mermaidCode}
            onChange={(e) => setMermaidCode(e.target.value)}
            rows={15}
            spellCheck={false}
            className="mt-4 flex-1 w-full p-4 text-xs font-mono bg-slate-950 text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600 leading-relaxed"
          />
        </div>
      </div>

      {/* Saved Diagrams Library */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
          ไดอะแกรมที่บันทึกไว้ ({savedDiagrams.length})
        </h2>
        {savedDiagrams.length === 0 ? (
          <p className="py-6 text-xs text-slate-500 text-center">ยังไม่มีไดอะแกรมที่บันทึกไว้</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {savedDiagrams.map((d) => (
              <div key={d.diagramId} className="py-3 flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setTitle(d.title);
                    setDiagramType(d.diagramType);
                    setMermaidCode(d.mermaidCode);
                    setNotes(d.notes);
                  }}
                  className="text-left min-w-0 flex-1 hover:text-sky-700"
                >
                  <p className="text-sm font-medium text-slate-900 truncate">{d.title}</p>
                  <p className="text-xs text-slate-500">
                    {d.diagramType} · อัปเดต {formatThaiDateTime(d.updatedAt)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteSaved(d.diagramId)}
                  className="p-2 text-slate-400 hover:text-red-700 rounded-lg"
                  aria-label="ลบไดอะแกรม"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
