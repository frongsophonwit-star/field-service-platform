import React, { useState } from 'react';
import {
  Cpu,
  BookOpen,
  ScanEye,
  Stethoscope,
  Calculator,
  GitBranch,
  PackageSearch,
  Store,
  FileSpreadsheet,
  ArrowRight,
  ShieldCheck,
  ShoppingBag,
  Brain,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Wrench,
} from 'lucide-react';
import type {
  KnowledgeDoc,
  ProductCatalogItem,
  MaintenanceReport,
  EngineeringDiagram,
  AnalysisRecord,
  NavSection,
  VerifiedKnowledgeEntry,
  UserJobRecord,
  UserMemoryProfile,
} from '../types/engineering';
import type { SystemHealthResponse } from '../services/apiClient';
import { formatThaiDateTime } from '../services/firestoreService';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  verifiedKnowledge: VerifiedKnowledgeEntry[];
  userJobs: UserJobRecord[];
  memoryProfile: UserMemoryProfile | null;
  knowledgeDocs: KnowledgeDoc[];
  products: ProductCatalogItem[];
  reports: MaintenanceReport[];
  diagrams: EngineeringDiagram[];
  analyses: AnalysisRecord[];
  health: SystemHealthResponse | null;
  loadingData: boolean;
}

const QUICK_ACCESS_TOOLS: Array<{
  id: NavSection;
  title: string;
  subtitle: string;
  accentBg: string;
  accentText: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'image-analysis',
    title: 'วิเคราะห์ภาพ 5 สาขา',
    subtitle: 'Auto-Detect · ครอปเฉพาะจุด · Mermaid',
    accentBg: 'bg-sky-600 text-white',
    accentText: 'text-sky-700',
    icon: ScanEye,
  },
  {
    id: 'shop',
    title: 'หน้าร้านอะไหล่ /shop',
    subtitle: 'Shopee · Lazada · ของส่วนตัว',
    accentBg: 'bg-slate-900 text-white',
    accentText: 'text-slate-700',
    icon: ShoppingBag,
  },
  {
    id: 'verified-knowledge',
    title: 'คลังความรู้จริง (Verified KB)',
    subtitle: 'สเปก · วงจร · SOP ที่ยืนยันแล้ว',
    accentBg: 'bg-emerald-700 text-white',
    accentText: 'text-emerald-700',
    icon: ShieldCheck,
  },
  {
    id: 'maintenance-reports',
    title: 'สร้างรายงานซ่อม',
    subtitle: 'PM / CM · PDF ภาษาไทย A4 · Excel',
    accentBg: 'bg-slate-800 text-white',
    accentText: 'text-slate-700',
    icon: FileSpreadsheet,
  },
];

const EXTRA_ENGINEERING_TOOLS: Array<{
  id: NavSection;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'engineering-ai',
    title: 'Engineering AI',
    subtitle: 'ถาม-ตอบวิเคราะห์ปัญหาอ้างอิงคลังความรู้จริงและคู่มือ',
    icon: Cpu,
  },
  {
    id: 'technical-diagnosis',
    title: 'Technical Diagnosis (RCA)',
    subtitle: 'เรียงลำดับจุดวัด ค่าที่คาดหวัง และขั้นตอนทดสอบหลังซ่อม',
    icon: Stethoscope,
  },
  {
    id: 'knowledge-base',
    title: 'คู่มือเอกสาร (RAG)',
    subtitle: 'อัปโหลด PDF / Datasheet / Wiring เพื่อค้นหาอ้างอิงเลขหน้า',
    icon: BookOpen,
  },
  {
    id: 'calculator',
    title: 'เครื่องคิดเลขวิศวกรรม',
    subtitle: 'ไฟฟ้า 1/3 เฟส · แรงดันตก · มอเตอร์ · ปั๊ม · HVAC',
    icon: Calculator,
  },
  {
    id: 'diagram-generator',
    title: 'สร้างไดอะแกรม Mermaid',
    subtitle: 'Power/Control · Wiring · P&ID · ซูม/แพนและซ่อม Syntax',
    icon: GitBranch,
  },
  {
    id: 'spare-parts',
    title: 'ตรวจความเข้ากันได้อะไหล่',
    subtitle: 'เทียบ Part Number, OEM และสเปกรุ่นตรง vs รุ่นเทียบ',
    icon: PackageSearch,
  },
  {
    id: 'marketplace',
    title: 'Marketplace Health',
    subtitle: 'สถานะเชื่อมต่อ Shopee & Lazada API และ Fault Isolation',
    icon: Store,
  },
];

export function DashboardView({
  onNavigate,
  verifiedKnowledge,
  userJobs,
  memoryProfile,
  knowledgeDocs,
  products,
  reports,
  diagrams,
  analyses,
  health,
  loadingData,
}: DashboardViewProps) {
  // All React Hooks strictly at top of component
  const [showExtraTools, setShowExtraTools] = useState(false);

  const openReports = reports.filter(
    (r) => r.workStatus !== 'Closed' && r.workStatus !== 'Verified Completed'
  ).length;

  return (
    <div className="space-y-6">
      {/* Compact Header & Live KPI Strip */}
      <section className="bg-[#0F172A] text-white rounded-xl p-5 sm:p-6 border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-sky-300 tracking-wide">
              EngHelper · พื้นที่ปฏิบัติงานวิศวกรและช่างเทคนิค
            </p>
            <h1 className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
              พร้อมลุยงานหน้างาน — เลือกเครื่องมือหลักได้ด้วยมือเดียว
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg transition-colors whitespace-nowrap min-h-[42px] shrink-0 self-start sm:self-auto"
          >
            <Brain className="w-3.5 h-3.5 text-sky-400" />
            ความจำ AI: {memoryProfile?.displayName || 'ตั้งค่าโปรไฟล์'}
          </button>
        </div>

        {/* 4-column real KPI strip */}
        <div className="mt-5 pt-5 border-t border-slate-800 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-[11px] text-slate-400">คลังความรู้จริง (Verified KB)</p>
            <p className="mt-0.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-white">
              {loadingData ? '—' : verifiedKnowledge.length}
            </p>
            <p className="text-[11px] text-slate-400">
              + {loadingData ? '—' : knowledgeDocs.length} คู่มือ RAG
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">ประวัติงานหน้างานส่วนตัว</p>
            <p className="mt-0.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-white">
              {loadingData ? '—' : userJobs.length}
            </p>
            <p className="text-[11px] text-slate-400">
              {diagrams.length} ไดอะแกรม · {analyses.length} บันทึก AI
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">อะไหล่ในหน้าร้าน /shop</p>
            <p className="mt-0.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-white">
              {loadingData ? '—' : products.length}
            </p>
            <p className="text-[11px] text-slate-400">
              ตรงรุ่น{' '}
              {loadingData
                ? '—'
                : products.filter((p) => p.compatibilityStatus === 'EXACT MATCH').length}{' '}
              รายการ
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">รายงานซ่อมบำรุง</p>
            <p className="mt-0.5 text-xl sm:text-2xl font-semibold font-mono tabular-nums text-white">
              {loadingData ? '—' : reports.length}
            </p>
            <p className="text-[11px] text-slate-400">
              กำลังดำเนินการ {loadingData ? '—' : openReports} รายการ
            </p>
          </div>
        </div>
      </section>

      {/* ZONE 1: Quick Access — 4 Large One-Handed Field Action Buttons */}
      <section aria-label="เครื่องมือหลักหน้างาน">
        <div className="flex items-end justify-between mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              เครื่องมือหลักหน้างาน (Quick Access)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              4 ปุ่มหลักสำหรับใช้งานมือเดียวหน้างานจริง กดเข้าถึงได้ทันที
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {QUICK_ACCESS_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onNavigate(tool.id)}
                className="group text-left bg-white border border-slate-200 hover:border-sky-600 rounded-xl p-5 min-h-[124px] flex flex-col justify-between transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
              >
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${tool.accentBg}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-sky-700 transition-transform group-hover:translate-x-0.5" />
                </div>
                <div className="mt-4">
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900">
                    {tool.title}
                  </h3>
                  <p className={`mt-0.5 text-xs font-medium ${tool.accentText}`}>
                    {tool.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ZONE 2: Extra Engineering Tools (Collapsible / Compact List) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowExtraTools((prev) => !prev)}
          aria-expanded={showExtraTools}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors min-h-[56px]"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">
                เครื่องมือวิศวกรรมเพิ่มเติม ({EXTRA_ENGINEERING_TOOLS.length} เครื่องมือ)
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Engineering AI · RCA · คู่มือ RAG · เครื่องคิดเลข · Mermaid · ตรวจความเข้ากันได้อะไหล่ · Marketplace Health
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 shrink-0 whitespace-nowrap">
            {showExtraTools ? 'พับเก็บ' : 'เปิดดูทั้งหมด'}
            {showExtraTools ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </span>
        </button>

        {showExtraTools && (
          <div className="border-t border-slate-200 divide-y divide-slate-100">
            {EXTRA_ENGINEERING_TOOLS.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="w-full px-5 py-3.5 min-h-[54px] flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{mod.title}</p>
                      <p className="text-xs text-slate-500 truncate">{mod.subtitle}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Personal AI Memory Profile Quick Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 flex items-center justify-center shrink-0">
            <Brain className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-900">
              ความจำ AI ส่วนบุคคล: {memoryProfile?.displayName || 'ยังไม่ได้ตั้งค่า'} ·{' '}
              {memoryProfile?.jobTitle || 'วิศวกร / ช่างเทคนิค'}
            </p>
            <p className="text-xs text-slate-600 mt-0.5 truncate">
              สาขาหลัก: {memoryProfile?.specialty || 'All-Discipline'} · สไตล์คำตอบ:{' '}
              {memoryProfile?.responseStyle || 'step_by_step'}
              {memoryProfile?.managedAssets ? ` · ดูแล: ${memoryProfile.managedAssets}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg shrink-0 whitespace-nowrap min-h-[40px]"
        >
          ปรับแต่งความจำ AI
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Recent Verified Knowledge & Maintenance Reports */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">ความรู้จริงล่าสุด (Verified KB)</h2>
            <button
              type="button"
              onClick={() => onNavigate('verified-knowledge')}
              className="text-xs font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap"
            >
              เปิดคลังความรู้จริง
            </button>
          </div>
          {verifiedKnowledge.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">ยังไม่มีรายการความรู้จริงที่ยืนยันแล้ว</p>
              <button
                type="button"
                onClick={() => onNavigate('verified-knowledge')}
                className="mt-3 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                เพิ่มความรู้จริงรายการแรก
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {verifiedKnowledge.slice(0, 5).map((v) => (
                <div key={v.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{v.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {v.discipline} · {v.systemOrBuilding} · {v.knowledgeType}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {v.verifiedDate}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h2 className="text-sm font-semibold text-slate-900">รายงานซ่อมบำรุงล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('maintenance-reports')}
              className="text-xs font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap"
            >
              ดูทั้งหมด
            </button>
          </div>
          {reports.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">ยังไม่มีรายงานซ่อมบำรุงในระบบ</p>
              <button
                type="button"
                onClick={() => onNavigate('maintenance-reports')}
                className="mt-3 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors min-h-[40px]"
              >
                สร้างรายงานแรก
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {reports.slice(0, 5).map((r) => (
                <div key={r.reportId} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">{r.equipmentName}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {r.reportType} · {r.location} · {r.reportDate}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-700 shrink-0">{r.workStatus}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Compact Live Service Health Footer */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
            <h2 className="text-xs font-semibold text-slate-900">
              สถานะการเชื่อมต่อบริการหลัก (Server-Side Health)
            </h2>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500">
            {health ? `อัปเดตล่าสุด ${formatThaiDateTime(health.timestamp)}` : 'กำลังตรวจสอบ...'}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
            <span className="font-medium text-slate-900">Gemini Engineering AI</span>
            <span
              className={`font-mono font-medium ${
                health?.geminiConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {health ? (health.geminiConfigured ? 'CONNECTED' : 'NOT CONNECTED') : 'CHECKING'}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
            <span className="font-medium text-slate-900">Shopee Thailand</span>
            <span
              className={`font-mono font-medium ${
                health?.marketplaces.shopee.status === 'CONNECTED'
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {health?.marketplaces.shopee.status === 'CONNECTED' ? 'CONNECTED' : 'FALLBACK READY'}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
            <span className="font-medium text-slate-900">Lazada Thailand</span>
            <span
              className={`font-mono font-medium ${
                health?.marketplaces.lazada.status === 'CONNECTED'
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {health?.marketplaces.lazada.status === 'CONNECTED' ? 'CONNECTED' : 'FALLBACK READY'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
