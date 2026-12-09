import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Play,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  E2EMockRunReport,
  PHASE1_SCENARIO_CATALOG,
  PHASE1_UAT_CHECKLIST_TEMPLATE,
  Phase1ScenarioId,
  formatPhase1UatReportText,
  runPhase1EndToEndMockFlow,
} from '../utils/e2ePhase1MockRunner';
import { StaffLiveDemoState } from '../utils/staffLiveDemoLogic';

interface Phase1QaMockRunnerPanelProps {
  currentState: StaffLiveDemoState;
  onApplySimulatedStateToWorkspace: (nextState: StaffLiveDemoState, focusJobId: string) => void;
}

export function Phase1QaMockRunnerPanel({
  currentState,
  onApplySimulatedStateToWorkspace,
}: Phase1QaMockRunnerPanelProps) {
  const [scenarioId, setScenarioId] = useState<Phase1ScenarioId>('building_hvac');
  const [report, setReport] = useState<E2EMockRunReport>(() =>
    runPhase1EndToEndMockFlow({ scenarioId: 'building_hvac', baseState: currentState })
  );
  const [checkedUatIds, setCheckedUatIds] = useState<string[]>(() =>
    PHASE1_UAT_CHECKLIST_TEMPLATE.map((item) => item.id)
  );
  const [copiedReport, setCopiedReport] = useState(false);
  const [expandedStepNo, setExpandedStepNo] = useState<number | null>(5);

  const handleRunScenario = (nextScenario: Phase1ScenarioId = scenarioId) => {
    setScenarioId(nextScenario);
    const nextReport = runPhase1EndToEndMockFlow({
      scenarioId: nextScenario,
      baseState: currentState,
    });
    setReport(nextReport);
    setExpandedStepNo(5);
    if (nextReport.allPassed) {
      setCheckedUatIds(nextReport.uatChecklist.map((item) => item.id));
    }
  };

  const toggleUatItem = (id: string) => {
    setCheckedUatIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const groupedChecklist = useMemo(() => {
    const groups: Array<{ group: string; label: string; items: typeof report.uatChecklist }> = [];
    for (const item of report.uatChecklist) {
      let existing = groups.find((g) => g.group === item.group);
      if (!existing) {
        existing = { group: item.group, label: item.groupLabel, items: [] };
        groups.push(existing);
      }
      existing.items.push(item);
    }
    return groups;
  }, [report.uatChecklist]);

  const uatDoneCount = report.uatChecklist.filter((item) =>
    checkedUatIds.includes(item.id)
  ).length;

  const handleCopyUatReport = async () => {
    const text = formatPhase1UatReportText(report, checkedUatIds);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored in headless environments
    }
    setCopiedReport(true);
    window.setTimeout(() => setCopiedReport(false), 2400);
  };

  return (
    <div data-testid="phase1-qa-mock-runner" className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="space-y-1 max-w-2xl">
          <h3 className="text-base font-bold text-navy-900">
            ชุดทดสอบครบวงจรระยะที่ 1 (E2E Mock Runner & UAT Checklist)
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            จำลอง 1 เคสหน้างานจริงตั้งแต่รับใบงานใน staff-main → เปิดโมดูลเสริมพร้อมส่ง job_id →
            ซิงก์ผลกลับแบบกันซ้ำ → ผูกเคส Standalone ภายหลัง → ปิดงานพร้อมลายเซ็นและตรวจประวัติใบงานเดียว
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="qa-run-e2e-btn"
            onClick={() => handleRunScenario(scenarioId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>รันทดสอบครบ 5 ขั้นตอน</span>
          </button>

          <button
            type="button"
            data-testid="qa-apply-to-workspace-btn"
            onClick={() => onApplySimulatedStateToWorkspace(report.finalState, report.jobId)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>เปิดดูใบงาน {report.jobId} ในหน้าใบงานจริง</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scenario Selector + 4-Metric Flat Audit Strip */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {PHASE1_SCENARIO_CATALOG.map((item) => {
              const active = scenarioId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`qa-scenario-${item.id}`}
                  onClick={() => handleRunScenario(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-navy-900 shadow-sm'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {item.title}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 font-mono tabular-nums">
            tenant: {report.tenantId} · job: {report.jobId}
          </p>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
          <div className="p-4">
            <p className="text-xs text-slate-500">ผลทดสอบอัตโนมัติ (E2E)</p>
            <p
              data-testid="qa-pass-summary"
              className={`font-mono text-xl font-bold tabular-nums mt-1 ${
                report.allPassed ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {report.passedCount}/{report.totalCount} ผ่าน
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {report.allPassed ? 'พร้อมส่งมอบทดสอบลูกค้า' : 'มีขั้นตอนต้องตรวจสอบ'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">ความครบถ้วนใบงานเดียว</p>
            <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-1">
              {report.finalWorkOrder?.logs.length ?? 0} เหตุการณ์
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
              Event {report.integrityAudit.uniqueAddonEventsCount}/
              {report.integrityAudit.expectedAddonEventsCount} · ซ้ำ{' '}
              {report.integrityAudit.duplicateLogsCount}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">รายงานปิดงาน & ลายเซ็น</p>
            <p className="font-mono text-base font-bold text-navy-900 tabular-nums mt-1 truncate">
              {report.closingReport?.reportNo ?? '-'}
            </p>
            <p className="text-xs text-emerald-700 font-mono tabular-nums mt-0.5 truncate">
              {report.closingReport?.signatureCode ?? 'ยังไม่ปิดงาน'}
            </p>
          </div>

          <div className="p-4">
            <p className="text-xs text-slate-500">จุดตรวจส่งมอบลูกค้า (UAT)</p>
            <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-1">
              {uatDoneCount}/{report.uatChecklist.length}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              ติ๊กยืนยันทีละข้อบนหน้าจอจริง
            </p>
          </div>
        </div>
      </div>

      {/* 5-Step Execution Trace */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-navy-900" aria-hidden="true" />
            <h4 className="text-xs font-bold text-navy-900">
              ผลจำลองลำดับเหตุการณ์ 5 ขั้นตอน (Mock Flow Trace)
            </h4>
          </div>
          <span className="text-xs text-slate-500">
            คลิกแต่ละขั้นเพื่อดูหลักฐานข้อมูล (Evidence)
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {report.steps.map((step) => {
            const isOpen = expandedStepNo === step.stepNo;
            const passed = step.status === 'PASS';
            return (
              <div key={step.code} data-testid={`qa-step-${step.stepNo}`}>
                <button
                  type="button"
                  onClick={() => setExpandedStepNo(isOpen ? null : step.stepNo)}
                  className="w-full px-4 py-3.5 text-left hover:bg-slate-50/80 transition-colors flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {passed ? (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <XCircle
                        className="w-4 h-4 text-red-600 mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-semibold text-navy-900">
                        {step.stepNo}. {step.title}
                      </p>
                      <p className="text-xs text-slate-600">{step.assertionSummary}</p>
                      <p className="text-[11px] text-slate-500">
                        ผู้ดำเนินการ: {step.actor} · รหัสตรวจ: {step.code}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold shrink-0 ${
                      passed ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {passed ? 'ผ่าน' : 'ไม่ผ่าน'}
                  </span>
                </button>

                {isOpen && (
                  <div className="px-4 pb-4 pt-2 bg-slate-50/70 border-t border-slate-100">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                      {Object.entries(step.evidence).map(([k, v]) => (
                        <div
                          key={k}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-md flex items-center justify-between gap-2"
                        >
                          <span className="text-slate-500 font-mono">{k}</span>
                          <span className="font-mono font-semibold text-navy-900 truncate tabular-nums">
                            {String(v)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Unified Single Work-Order Timeline & Audit Summary */}
      {report.finalWorkOrder && (
        <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-4 h-4 text-navy-900" aria-hidden="true" />
              <h4 className="text-xs font-bold text-navy-900">
                หลักฐานประวัติใบงานเดียวหลังปิดงาน ({report.finalWorkOrder.id})
              </h4>
            </div>
            <span className="text-xs text-slate-600 font-mono tabular-nums">
              กันซ้ำ: {report.integrityAudit.idempotencyDuplicateBlocked ? 'ผ่าน' : 'ไม่ผ่าน'} ·
              กันข้ามองค์กร: {report.integrityAudit.crossTenantBlocked ? 'ผ่าน' : 'ไม่ผ่าน'} ·
              กันปิดซ้ำ: {report.integrityAudit.duplicateClosingBlocked ? 'ผ่าน' : 'ไม่ผ่าน'}
            </span>
          </div>

          <div className="p-4 space-y-4">
            {report.finalWorkOrder.recommendedPartsChecklist &&
              report.finalWorkOrder.recommendedPartsChecklist.length > 0 && (
                <div className="text-xs text-slate-700 pb-3 border-b border-slate-100">
                  <span className="font-semibold text-navy-900">
                    อะไหล่แนะนำรวมจากทุกโมดูล (ไม่ซ้ำซ้อน):{' '}
                  </span>
                  {report.finalWorkOrder.recommendedPartsChecklist.join(' · ')}
                </div>
              )}

            <ol className="space-y-2">
              {report.finalWorkOrder.logs.map((entry, idx) => (
                <li
                  key={entry.id}
                  className="text-xs flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 py-1.5 border-b border-slate-100 last:border-b-0"
                >
                  <div className="space-y-0.5">
                    <span className="font-mono text-slate-400 mr-1.5 tabular-nums">
                      0{idx + 1}.
                    </span>
                    <span className="font-semibold text-navy-900">{entry.action}</span>
                    <span className="text-slate-500"> · {entry.actor}</span>
                    <p className="text-slate-700 pl-6">{entry.note}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {entry.timestamp}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {/* UI & Data Verification Checklist for First Pilot Customer */}
      <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-navy-900" aria-hidden="true" />
            <h4 className="text-xs font-bold text-navy-900">
              รายการจุดตรวจหน้าจอและข้อมูลสำหรับส่งมอบลูกค้ารายแรก (UI & Data UAT Checklist)
            </h4>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCheckedUatIds([])}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ล้างติ๊ก</span>
            </button>
            <button
              type="button"
              data-testid="qa-copy-uat-report-btn"
              onClick={handleCopyUatReport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap"
            >
              {copiedReport ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedReport ? 'คัดลอกรายงาน UAT แล้ว' : 'คัดลอกรายงาน UAT ส่งลูกค้า'}</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {groupedChecklist.map((group) => (
            <div key={group.group} className="p-4 space-y-2.5">
              <p className="text-xs font-bold text-navy-900">{group.label}</p>
              <div className="space-y-2">
                {group.items.map((item) => {
                  const checked = checkedUatIds.includes(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-start gap-3 py-1.5 cursor-pointer hover:bg-slate-50/80 rounded-lg px-2 -mx-2 transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleUatItem(item.id)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                      />
                      <div className="space-y-0.5 text-xs">
                        <p
                          className={`font-medium ${
                            checked ? 'text-navy-900' : 'text-slate-800'
                          }`}
                        >
                          {item.checkTitle}
                        </p>
                        <p className="text-slate-500">
                          หน้าจอ: {item.screenTarget} · ผลที่คาดหวัง: {item.expectedOutcome}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
