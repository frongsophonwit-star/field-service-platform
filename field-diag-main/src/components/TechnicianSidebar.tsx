import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  FileSpreadsheet,
  GitBranch,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  PackageSearch,
  Plus,
  Search,
  Settings,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Store,
  Wrench,
  X,
} from 'lucide-react';
import { formatThaiDateTime } from '../services/firestoreService';
import { ALL_TRIAGE_DISCIPLINES, buildSpecialToolLaunchUrl } from '../utils/visionHubDefaults';
import { buildSpecialToolsRegistry } from '../utils/specialToolRegistry';
import { filterUserJobs } from '../utils/fieldDraftQueue';
import { mapTriageCodeToAppDiscipline } from '../utils/imageTriage';
import { PWAInstallButton } from './PWAInstallPrompt';
import type { InternalToolTarget } from './SpecialToolSlotCard';
import type {
  EngineeringDiscipline,
  IndustryType,
  NavSection,
  TriageDisciplineCode,
  UserJobRecord,
  VisionHubConfig,
} from '../types/engineering';
import { INDUSTRY_PACKS } from '../types/engineering';

interface TechnicianSidebarProps {
  open: boolean;
  onClose: () => void;
  activeNav: NavSection;
  activeDiscipline: 'AUTO' | EngineeringDiscipline;
  visionHubConfig: VisionHubConfig;
  userJobs: UserJobRecord[];
  loadingData: boolean;
  isStrictAdmin: boolean;
  displayName: string;
  jobTitle: string;
  industryType: IndustryType;
  templateId: string | null;
  isStandalone: boolean;
  onStartNewCase: () => void;
  onSelectDiscipline: (discipline: EngineeringDiscipline) => void;
  onSelectIndustry: (industryType: IndustryType) => void;
  onSelectHistoryJob: (job: UserJobRecord) => void;
  onOpenInternalTool: (target: InternalToolTarget, query?: string) => void;
  onOpenAdminBlocks: () => void;
  onOpenAdminProducts: () => void;
  onNavigate: (nav: NavSection) => void;
  onLogout: () => void;
}

const EXTRA_MODULES: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', icon: LayoutDashboard },
  { id: 'verified-knowledge', label: 'คลังความรู้จริง (Verified KB)', icon: ShieldCheck },
  { id: 'engineering-ai', label: 'ผู้ช่วยวิศวกรรม AI', icon: Cpu },
  { id: 'technical-diagnosis', label: 'วิเคราะห์อาการเสีย RCA', icon: Stethoscope },
  { id: 'calculator', label: 'คำนวณวิศวกรรม', icon: Calculator },
  { id: 'diagram-generator', label: 'สร้างไดอะแกรม Mermaid', icon: GitBranch },
  { id: 'maintenance-reports', label: 'รายงานซ่อมบำรุง A4', icon: FileSpreadsheet },
  { id: 'knowledge-base', label: 'คู่มือเอกสาร RAG', icon: BookOpen },
  { id: 'spare-parts', label: 'ตรวจรุ่นอะไหล่', icon: PackageSearch },
  { id: 'settings', label: 'ความจำ AI & ตั้งค่า', icon: Settings },
];

export function TechnicianSidebar({
  open,
  onClose,
  activeNav,
  activeDiscipline,
  visionHubConfig,
  userJobs,
  loadingData,
  isStrictAdmin,
  displayName,
  jobTitle,
  industryType,
  templateId,
  isStandalone,
  onStartNewCase,
  onSelectDiscipline,
  onSelectIndustry,
  onSelectHistoryJob,
  onOpenInternalTool,
  onOpenAdminBlocks,
  onOpenAdminProducts,
  onNavigate,
  onLogout,
}: TechnicianSidebarProps) {
  const [historySearch, setHistorySearch] = useState('');
  const [historyDiscipline, setHistoryDiscipline] = useState<'ALL' | EngineeringDiscipline>('ALL');
  const [showSpecialTools, setShowSpecialTools] = useState(false);
  const [showExtraModules, setShowExtraModules] = useState(false);

  const specialRegistry = useMemo(
    () => buildSpecialToolsRegistry(visionHubConfig),
    [visionHubConfig]
  );

  const filteredJobs = useMemo(
    () => filterUserJobs(userJobs, historySearch, historyDiscipline),
    [userJobs, historySearch, historyDiscipline]
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white text-slate-900">
      {/* Top Brand + New Case Action */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-slate-900 flex items-center justify-center shrink-0">
            <Wrench className="w-3.5 h-3.5 text-white" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-900 truncate">
            EngHelper
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="ปิดแถบด้านข้าง"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* New Case CTA */}
        <button
          type="button"
          onClick={() => {
            onStartNewCase();
            onClose();
          }}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl transition-colors"
        >
          <Plus className="w-4 h-4" />
          เริ่มเคสใหม่ / ถ่ายภาพใหม่
        </button>

        {isStandalone && (
          <div className="space-y-1.5 p-3 rounded-xl bg-sky-50 border border-sky-100">
            <label htmlFor="standalone-industry" className="block text-[11px] font-semibold text-sky-950">
              สายอุตสาหกรรม (Standalone)
            </label>
            <select
              id="standalone-industry"
              value={industryType}
              onChange={(e) => {
                onSelectIndustry(e.target.value as IndustryType);
                onClose();
              }}
              className="w-full min-h-[40px] px-3 py-2 text-xs bg-white border border-sky-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
            >
              {(Object.keys(INDUSTRY_PACKS) as IndustryType[]).map((type) => (
                <option key={type} value={type}>
                  {INDUSTRY_PACKS[type].labelTh}
                </option>
              ))}
            </select>
            {templateId && (
              <p className="text-[10px] text-sky-800 font-mono truncate">
                Template: {templateId}
              </p>
            )}
          </div>
        )}

        {/* Section 1: 5 Disciplines Switcher */}
        <div className="space-y-1.5">
          <p className="px-1 text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" />
            เลือกสาขางาน (5 สาขา)
          </p>
          <div className="space-y-0.5">
            {ALL_TRIAGE_DISCIPLINES.map((code: TriageDisciplineCode) => {
              const mapped = mapTriageCodeToAppDiscipline(code);
              const entry = specialRegistry[code];
              const isSelected = activeNav === 'image-analysis' && activeDiscipline === mapped;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    onSelectDiscipline(mapped);
                    onClose();
                  }}
                  className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-sky-50 text-sky-950 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{entry.disciplineShortTh}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Section 2: Personal Job History with OCR & Discipline Search */}
        <div className="space-y-2 pt-3 border-t border-slate-100">
          <div className="px-1 flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              ประวัติงานส่วนตัว ({userJobs.length})
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="ค้นหารหัส OCR, รุ่น, อาการ..."
                className="w-full min-h-[38px] pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-sky-600"
              />
            </div>

            {userJobs.length > 2 && (
              <select
                value={historyDiscipline}
                onChange={(e) =>
                  setHistoryDiscipline(e.target.value as 'ALL' | EngineeringDiscipline)
                }
                aria-label="กรองประวัติงานตามสาขา"
                className="w-full min-h-[36px] px-2.5 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-sky-600"
              >
                <option value="ALL">ทุกสาขา (5 สาขา)</option>
                <option value="MEP">ไฟฟ้าอาคาร (MEP)</option>
                <option value="Mechanical/Piping">เครื่องกล &amp; ท่อ</option>
                <option value="Civil/Network">โยธา &amp; เครือข่าย</option>
                <option value="PCB">อิเล็กทรอนิกส์ (PCB)</option>
                <option value="EV/Auto">ยานยนต์ &amp; OBD2</option>
              </select>
            )}
          </div>

          {loadingData ? (
            <div className="space-y-2 py-1">
              <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-12 rounded-xl bg-slate-100 animate-pulse" />
            </div>
          ) : filteredJobs.length === 0 ? (
            <p className="px-2 py-4 text-center text-[11px] text-slate-400 leading-relaxed">
              {userJobs.length === 0
                ? 'ยังไม่มีประวัติงาน — ถ่ายภาพหน้างานแล้วระบบจะเก็บไว้ให้ถามต่อได้'
                : 'ไม่พบประวัติที่ตรงกับคำค้นหา'}
            </p>
          ) : (
            <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
              {filteredJobs.slice(0, 20).map((job) => (
                <button
                  key={job.jobId}
                  type="button"
                  onClick={() => {
                    onSelectHistoryJob(job);
                    onClose();
                  }}
                  className="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left transition-colors flex items-start gap-2.5 border border-transparent hover:border-slate-200"
                >
                  {job.thumbnailDataUrl ? (
                    <img
                      src={job.thumbnailDataUrl}
                      alt={job.title}
                      className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                      <History className="w-4 h-4" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900 line-clamp-1">{job.title}</p>
                    <p className="text-[10px] text-slate-500 mt-0.5 truncate font-mono tabular-nums">
                      {job.discipline} · {formatThaiDateTime(job.createdAt)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Section 3: Special Tools Registry per Discipline */}
        <div className="space-y-1.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowSpecialTools((v) => !v)}
            className="w-full px-1 py-1 flex items-center justify-between text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <span className="flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5" />
              เครื่องมือพิเศษรายสาขา (5 สาขา)
            </span>
            {showSpecialTools ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showSpecialTools && (
            <div className="space-y-1">
              {ALL_TRIAGE_DISCIPLINES.map((code) => {
                const entry = specialRegistry[code];
                if (!entry.config.enabled) return null;
                const launch = buildSpecialToolLaunchUrl(entry.config, { discipline: code });

                if (launch.kind === 'external' && launch.url) {
                  return (
                    <a
                      key={code}
                      href={launch.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-slate-100 text-xs text-slate-800 flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate font-medium">{entry.config.buttonLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                    </a>
                  );
                }

                if (launch.kind === 'internal' && launch.internalTarget) {
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => {
                        onOpenInternalTool(launch.internalTarget!);
                        onClose();
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-slate-100 text-left text-xs text-slate-800 flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate font-medium">{entry.config.buttonLabel}</span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">{code}</span>
                    </button>
                  );
                }

                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => {
                      onSelectDiscipline(mapTriageCodeToAppDiscipline(code));
                      onClose();
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-slate-100 text-left text-xs text-slate-600 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="truncate">{entry.config.buttonLabel}</span>
                    <span className="text-[10px] text-amber-700 shrink-0">รอตั้ง URL</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Section 4: Admin Editable Blocks (Strict Admin Only) */}
        {isStrictAdmin && (
          <div className="space-y-1.5 pt-3 border-t border-slate-100">
            <p className="px-1 text-[11px] font-semibold text-sky-800 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              โหมดผู้ดูแลระบบ (/admin)
            </p>
            <button
              type="button"
              onClick={() => {
                onOpenAdminBlocks();
                onClose();
              }}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-left text-xs font-semibold text-sky-950 flex items-center gap-2 transition-colors"
            >
              <Settings2 className="w-4 h-4 text-sky-700 shrink-0" />
              <span className="truncate">Admin Editable Blocks (5 สาขา)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenAdminProducts();
                onClose();
              }}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-slate-100 text-left text-xs font-medium text-slate-700 flex items-center gap-2 transition-colors"
            >
              <Store className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="truncate">จัดการสินค้า ออเดอร์ &amp; สถิติคลิก</span>
            </button>
          </div>
        )}

        {/* Section 5: Collapsible Full Engineering Modules (Preserves all existing tools cleanly) */}
        <div className="space-y-1 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowExtraModules((v) => !v)}
            className="w-full px-1 py-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <span>เครื่องมือวิศวกรรมเพิ่มเติม ({EXTRA_MODULES.length})</span>
            {showExtraModules ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showExtraModules && (
            <div className="space-y-0.5 pt-1">
              {EXTRA_MODULES.map((mod) => {
                const Icon = mod.icon;
                const active = activeNav === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    onClick={() => {
                      onNavigate(mod.id);
                      onClose();
                    }}
                    className={`w-full min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-medium flex items-center gap-2.5 transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
                    <span className="truncate">{mod.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Footer Profile & Logout */}
      <div className="p-3.5 border-t border-slate-200 space-y-2 shrink-0 bg-slate-50/70">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">{displayName}</p>
          <p className="text-[11px] text-slate-500 truncate">{jobTitle}</p>
        </div>
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          ออกจากระบบ
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Slide-over Drawer (Mobile & Tablet, and Desktop toggleable) */}
      {open && (
        <div className="no-print fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside
            className="relative w-80 max-w-[88vw] h-full border-r border-slate-200 shadow-xl z-10"
            aria-label="แถบเมนูและประวัติงานช่าง"
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
