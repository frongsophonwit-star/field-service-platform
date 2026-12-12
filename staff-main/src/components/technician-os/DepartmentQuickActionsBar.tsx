import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ShieldAlert,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { OrgRoleCode } from '../../../../packages/contracts/src/org-rbac';
import {
  getDepartmentQuickActions,
  type DepartmentQuickAction,
  type QuickActionKind,
} from '../../utils/orgRoleHelper';

interface VisitorLogEntry {
  id: string;
  name: string;
  badgeNo: string;
  plate: string;
  purpose: string;
  loggedAt: string;
}

const VISITOR_LOG_STORAGE_KEY = 'technician_os_visitor_logs_v1';

function readVisitorLogs(): VisitorLogEntry[] {
  try {
    const raw = localStorage.getItem(VISITOR_LOG_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as VisitorLogEntry[]) : [];
  } catch {
    return [];
  }
}

const TONE_CLASS: Record<DepartmentQuickAction['tone'], string> = {
  blue: 'border-blue-200 bg-blue-50/70 hover:bg-blue-100/70 text-blue-950',
  emerald: 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-950',
  amber: 'border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 text-amber-950',
  rose: 'border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 text-rose-950',
  violet: 'border-violet-200 bg-violet-50/70 hover:bg-violet-100/70 text-violet-950',
};

const BADGE_CLASS: Record<DepartmentQuickAction['tone'], string> = {
  blue: 'bg-blue-600 text-white',
  emerald: 'bg-emerald-600 text-white',
  amber: 'bg-amber-600 text-white',
  rose: 'bg-rose-600 text-white',
  violet: 'bg-violet-600 text-white',
};

interface DepartmentQuickActionsBarProps {
  role: OrgRoleCode;
  onAction: (kind: QuickActionKind, action: DepartmentQuickAction) => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

export const DepartmentQuickActionsBar: React.FC<DepartmentQuickActionsBarProps> = ({
  role,
  onAction,
  onNotify,
}) => {
  const { departmentTitle, actions } = getDepartmentQuickActions(role);
  const [activeSop, setActiveSop] = useState<{ title: string; steps: string[] } | null>(null);
  const [checkedSopSteps, setCheckedSopSteps] = useState<Record<number, boolean>>({});
  const [showVisitorModal, setShowVisitorModal] = useState(false);
  const [visitorLogs, setVisitorLogs] = useState<VisitorLogEntry[]>(readVisitorLogs);
  const [visitorName, setVisitorName] = useState('');
  const [visitorBadge, setVisitorBadge] = useState('');
  const [visitorPlate, setVisitorPlate] = useState('');
  const [visitorPurpose, setVisitorPurpose] = useState('');

  const handleCardClick = (action: DepartmentQuickAction) => {
    if (action.actionKind === 'OPEN_SOP') {
      setCheckedSopSteps({});
      setActiveSop({
        title: action.sopTitle || action.title,
        steps: action.sopSteps || [],
      });
      return;
    }
    if (action.actionKind === 'OPEN_VISITOR_LOG') {
      setShowVisitorModal(true);
      return;
    }
    onAction(action.actionKind, action);
  };

  const handleSaveVisitor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!visitorName.trim()) {
      onNotify?.('กรุณาระบุชื่อผู้มาติดต่อ', 'error');
      return;
    }
    const entry: VisitorLogEntry = {
      id: `VIS-${Date.now()}`,
      name: visitorName.trim(),
      badgeNo: visitorBadge.trim() || '-',
      plate: visitorPlate.trim() || '-',
      purpose: visitorPurpose.trim() || 'ติดต่อสำนักงาน',
      loggedAt: new Date().toISOString(),
    };
    const next = [entry, ...visitorLogs].slice(0, 100);
    setVisitorLogs(next);
    try {
      localStorage.setItem(VISITOR_LOG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
    setVisitorName('');
    setVisitorBadge('');
    setVisitorPlate('');
    setVisitorPurpose('');
    onNotify?.(`บันทึกผู้มาติดต่อ "${entry.name}" เรียบร้อยแล้ว`, 'success');
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#0B3D91]" />
          <h3 className="text-sm font-bold text-slate-900">{departmentTitle}</h3>
        </div>
        <span className="text-[11px] font-medium text-slate-500">
          แตะการ์ดเพื่อเปิดใช้งานหรือดู SOP ประจำแผนกทันที
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
        {actions.map((action) => (
          <button
            key={action.id}
            type="button"
            onClick={() => handleCardClick(action)}
            className={`group flex flex-col justify-between gap-2 rounded-xl border p-3 text-left transition cursor-pointer min-h-[84px] ${TONE_CLASS[action.tone]}`}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-extrabold leading-snug">{action.title}</span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${BADGE_CLASS[action.tone]}`}
              >
                {action.badge}
              </span>
            </div>
            <p className="text-[11px] opacity-80 leading-relaxed">{action.subtitle}</p>
          </button>
        ))}
      </div>

      {/* SOP / Management Guide Modal */}
      {activeSop && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#0B3D91]" />
                <h4 className="text-sm font-bold text-slate-900">{activeSop.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setActiveSop(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5">
              {activeSop.steps.map((step, idx) => {
                const checked = Boolean(checkedSopSteps[idx]);
                return (
                  <label
                    key={idx}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs cursor-pointer transition ${
                      checked
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCheckedSopSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300"
                    />
                    <span className="leading-relaxed">{step}</span>
                  </label>
                );
              })}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-5 py-3">
              <span className="text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                เช็กแล้ว {(Number(Object.values(checkedSopSteps).filter(Boolean).length) || 0).toLocaleString('th-TH')} / {(Number(activeSop.steps.length) || 0).toLocaleString('th-TH')} ข้อ
              </span>
              <button
                type="button"
                onClick={() => setActiveSop(null)}
                className="rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white"
              >
                ปิดหน้าต่าง SOP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Visitor Log Modal (Security) */}
      {showVisitorModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <h4 className="text-sm font-bold text-slate-900">
                  บันทึกผู้มาติดต่อ / แลกบัตร (Security Log)
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setShowVisitorModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveVisitor} className="p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  value={visitorName}
                  onChange={(e) => setVisitorName(e.target.value)}
                  placeholder="ชื่อผู้มาติดต่อ *"
                  required
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={visitorBadge}
                  onChange={(e) => setVisitorBadge(e.target.value)}
                  placeholder="เลขบัตรแลกเข้า (เช่น V-014)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={visitorPlate}
                  onChange={(e) => setVisitorPlate(e.target.value)}
                  placeholder="ทะเบียนรถ (ถ้ามี)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <input
                  value={visitorPurpose}
                  onChange={(e) => setVisitorPurpose(e.target.value)}
                  placeholder="ติดต่อห้อง / แผนก / วัตถุประสงค์"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
              >
                บันทึกผู้มาติดต่อเข้าพื้นที่
              </button>

              {visitorLogs.length > 0 && (
                <div className="max-h-44 overflow-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {visitorLogs.slice(0, 8).map((v) => (
                    <div key={v.id} className="px-3 py-2 text-xs flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {v.name} · บัตร {v.badgeNo}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          รถ: {v.plate} · {v.purpose}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {new Intl.DateTimeFormat('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        }).format(new Date(v.loggedAt))}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </form>
            <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <ClipboardList className="h-3.5 w-3.5" />
                รวม {(Number(visitorLogs.length) || 0).toLocaleString('th-TH')} รายการ
              </span>
              <span className="inline-flex items-center gap-1 text-amber-700">
                <ShieldAlert className="h-3.5 w-3.5" />
                เก็บข้อมูลในเครื่อง (พร้อมซิงก์)
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
