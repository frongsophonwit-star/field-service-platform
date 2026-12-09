import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FlaskConical,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import type {
  CompanyBranding,
  DemoScenarioId,
  ImpactBaselineConfig,
  RepairTicket,
  StockTransaction,
} from '../types';
import {
  DEFAULT_IMPACT_BASELINE,
  buildAnonymizedCaseStudyExport,
  computeBeforeAfterImpact,
  containsUnmaskedPii,
  normalizeBaselineOrDefault,
  validateAndNormalizeBaseline,
} from '../utils/impactAnalytics';
import { buildInteractiveDemoScenarios } from '../utils/demoScenarios';

interface BeforeAfterImpactPanelProps {
  repairs: RepairTicket[];
  transactions?: StockTransaction[];
  branding?: CompanyBranding;
  impactBaseline?: ImpactBaselineConfig;
  canManageImpact: boolean; // Admin or Dept Head (Supervisor) only
  onSaveImpactBaseline?: (
    next: ImpactBaselineConfig
  ) => Promise<ImpactBaselineConfig | void>;
}

type PanelTab = 'impact' | 'demo';

export const BeforeAfterImpactPanel: React.FC<BeforeAfterImpactPanelProps> = ({
  repairs,
  transactions = [],
  branding,
  impactBaseline,
  canManageImpact,
  onSaveImpactBaseline,
}) => {
  const [activeTab, setActiveTab] = useState<PanelTab>('impact');
  const [sandboxMode, setSandboxMode] = useState<boolean>(false);

  // Baseline editing state (Admin / Supervisor only)
  const normalizedBaseline = useMemo(
    () => normalizeBaselineOrDefault(impactBaseline),
    [impactBaseline]
  );
  const [editingBaseline, setEditingBaseline] = useState(false);
  const [mttrInput, setMttrInput] = useState(String(normalizedBaseline.baselineMttrHours));
  const [addonInput, setAddonInput] = useState(
    String(normalizedBaseline.baselineAddonAttachRatePct)
  );
  const [closeInput, setCloseInput] = useState(
    String(normalizedBaseline.baselineCloseCompletenessPct)
  );
  const [errInput, setErrInput] = useState(String(normalizedBaseline.baselineErrorRatePct));
  const [industryInput, setIndustryInput] = useState(
    normalizedBaseline.industryLabel || DEFAULT_IMPACT_BASELINE.industryLabel || ''
  );
  const [savingBaseline, setSavingBaseline] = useState(false);
  const [baselineFeedback, setBaselineFeedback] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);

  // PDPA Anonymized Export UI state
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState<'json' | 'card' | null>(null);

  // Interactive 3-Scenario Sandbox state (100% isolated in memory, is_demo: true)
  const demoScenarios = useMemo(() => buildInteractiveDemoScenarios(), []);
  const [selectedScenarioId, setSelectedScenarioId] = useState<DemoScenarioId>('mep_building');
  const [completedStepByScenario, setCompletedStepByScenario] = useState<
    Record<DemoScenarioId, number>
  >({
    mep_building: 1,
    field_diagnostic: 1,
    fleet_obd2: 1,
  });

  useEffect(() => {
    setMttrInput(String(normalizedBaseline.baselineMttrHours));
    setAddonInput(String(normalizedBaseline.baselineAddonAttachRatePct));
    setCloseInput(String(normalizedBaseline.baselineCloseCompletenessPct));
    setErrInput(String(normalizedBaseline.baselineErrorRatePct));
    setIndustryInput(
      normalizedBaseline.industryLabel || DEFAULT_IMPACT_BASELINE.industryLabel || ''
    );
  }, [normalizedBaseline]);

  const demoRepairs = useMemo(
    () => demoScenarios.map((s) => s.demoTicket),
    [demoScenarios]
  );
  const demoTransactions = useMemo(
    () => demoScenarios.flatMap((s) => s.demoTransactions),
    [demoScenarios]
  );

  // Compute Before/After metrics cleanly (PRODUCTION strictly filters out is_demo; SANDBOX_DEMO uses only demo dataset)
  const metrics = useMemo(() => {
    if (sandboxMode) {
      return computeBeforeAfterImpact(demoRepairs, demoTransactions, normalizedBaseline, {
        includeDemo: true,
      });
    }
    return computeBeforeAfterImpact(repairs, transactions, normalizedBaseline, {
      includeDemo: false,
    });
  }, [sandboxMode, demoRepairs, demoTransactions, repairs, transactions, normalizedBaseline]);

  const anonymizedExport = useMemo(
    () =>
      buildAnonymizedCaseStudyExport({
        metrics,
        baseline: normalizedBaseline,
        packageTier: branding?.packageTier || 'enterprise',
        periodLabel: sandboxMode
          ? 'ชุดข้อมูลสาธิต 3 สายงาน (Sandbox is_demo)'
          : 'ผลลัพธ์จากใบงานจริงขององค์กร',
      }),
    [metrics, normalizedBaseline, branding?.packageTier, sandboxMode]
  );

  const exportJsonText = useMemo(
    () => JSON.stringify(anonymizedExport, null, 2),
    [anonymizedExport]
  );
  const piiCheckClean = useMemo(
    () => !containsUnmaskedPii(exportJsonText),
    [exportJsonText]
  );

  const activeScenario =
    demoScenarios.find((s) => s.id === selectedScenarioId) || demoScenarios[0];
  const currentStepCount = completedStepByScenario[activeScenario.id] || 1;

  const handleSaveBaselineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageImpact) return;
    setBaselineFeedback(null);

    const validated = validateAndNormalizeBaseline({
      baselineMttrHours: Number(mttrInput),
      baselineAddonAttachRatePct: Number(addonInput),
      baselineCloseCompletenessPct: Number(closeInput),
      baselineErrorRatePct: Number(errInput),
      industryLabel: industryInput,
    });

    if (!validated.ok) {
      setBaselineFeedback({ text: validated.error, isError: true });
      return;
    }

    if (!onSaveImpactBaseline) {
      setBaselineFeedback({
        text: 'บันทึกเกณฑ์มาตรฐาน Baseline ไม่สำเร็จ (ไม่พบการเชื่อมต่อเซิร์ฟเวอร์)',
        isError: true,
      });
      return;
    }

    setSavingBaseline(true);
    try {
      await onSaveImpactBaseline(validated.baseline);
      setBaselineFeedback({
        text: 'บันทึกค่า Baseline ก่อนใช้ระบบ และบันทึกลง Audit Logs เรียบร้อยแล้ว',
      });
      setEditingBaseline(false);
    } catch (err) {
      setBaselineFeedback({
        text: err instanceof Error ? err.message : 'บันทึกค่า Baseline ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setSavingBaseline(false);
    }
  };

  const handleCopyText = async (mode: 'json' | 'card') => {
    if (!canManageImpact || !piiCheckClean) return;
    const text = mode === 'json' ? exportJsonText : anonymizedExport.summaryCardText;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2200);
    } catch {
      setBaselineFeedback({
        text: 'ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกข้อความจากกล่องตัวอย่างด้านล่าง',
        isError: true,
      });
    }
  };

  const handleDownloadJson = () => {
    if (!canManageImpact || !piiCheckClean) return;
    const blob = new Blob([exportJsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `galaxy-impact-anonymized-${sandboxMode ? 'sandbox' : 'org'}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      data-testid="before-after-impact-panel"
      aria-label="ระบบวัดผลก่อนใช้เทียบหลังใช้ และชุดเคสสาธิตหน้างานจริง"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 no-print"
    >
      {/* Top Header & Tab Switcher */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
            <TrendingUp className="h-5 w-5" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                วัดผลประสิทธิภาพ “ก่อนใช้ vs หลังใช้” &amp; เคสสาธิตหน้างาน
              </h2>
              {sandboxMode && (
                <span
                  data-testid="sandbox-active-badge"
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800"
                >
                  <FlaskConical className="h-3 w-3" />
                  SANDBOX (is_demo: true)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              เปรียบเทียบข้อมูลใบงานจริงกับเกณฑ์ก่อนใช้ระบบ พร้อมส่งออกแบบลบข้อมูลส่วนบุคคล (PDPA) และชุดจำลอง 3 สายงาน
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-[#F4F7FB] p-1">
            <button
              type="button"
              data-testid="impact-tab-metrics"
              onClick={() => setActiveTab('impact')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                activeTab === 'impact'
                  ? 'bg-[#0B3D91] text-white'
                  : 'text-slate-600 hover:text-[#0B3D91]'
              }`}
            >
              สรุปก่อนใช้ vs หลังใช้
            </button>
            <button
              type="button"
              data-testid="impact-tab-demo"
              onClick={() => setActiveTab('demo')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                activeTab === 'demo'
                  ? 'bg-[#0B3D91] text-white'
                  : 'text-slate-600 hover:text-[#0B3D91]'
              }`}
            >
              เคสสาธิต 3 สายงาน (Sandbox)
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: BEFORE / AFTER IMPACT ENGINE & PDPA EXPORT */}
      {activeTab === 'impact' && (
        <div className="space-y-4">
          {/* Dataset Isolation Bar */}
          <div
            className={`flex flex-col gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between ${
              sandboxMode
                ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                : 'border-slate-200 bg-[#F4F7FB]/80 text-slate-700'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${
                  sandboxMode ? 'text-amber-700' : 'text-[#0B3D91]'
                }`}
              />
              {sandboxMode ? (
                <span>
                  กำลังแสดงผลจาก <strong>ชุดเคสสาธิต Sandbox (3 ใบงาน · is_demo: true)</strong> — แยกขาดจากข้อมูลจริงและไม่บันทึกเข้า Audit Log การเงิน
                </span>
              ) : (
                <span>
                  กำลังคำนวณจาก <strong>ข้อมูลจริงขององค์กร</strong> ({metrics.totalJobs} ใบงาน · ปิดงานแล้ว{' '}
                  {metrics.closedJobs} ใบงาน)
                  {metrics.excludedDemoJobsCount > 0 &&
                    ` · คัดแยกข้อมูล Demo ออกแล้ว ${metrics.excludedDemoJobsCount} รายการ`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {sandboxMode ? (
                <button
                  type="button"
                  data-testid="exit-sandbox-btn"
                  onClick={() => setSandboxMode(false)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 text-[11px] font-bold text-amber-900 hover:bg-amber-100/60 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  กลับสู่ข้อมูลจริง
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="enter-sandbox-btn"
                  onClick={() => setSandboxMode(true)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 cursor-pointer"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  ดูตัวอย่างด้วยชุด Sandbox (3 เคส)
                </button>
              )}

              {canManageImpact && (
                <button
                  type="button"
                  data-testid="toggle-baseline-editor-btn"
                  onClick={() => {
                    setBaselineFeedback(null);
                    setEditingBaseline((v) => !v);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:border-blue-200 hover:text-[#0B3D91] cursor-pointer"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  ตั้งค่า Baseline
                </button>
              )}
            </div>
          </div>

          {/* 4 Impact Comparison KPI Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* KPI 1: MTTR */}
            <div
              data-testid="impact-kpi-mttr"
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  เวลาปิดงานเฉลี่ย (MTTR)
                </span>
                {metrics.mttrReductionPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      metrics.mttrReductionPct >= 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {metrics.mttrReductionPct >= 0 ? (
                      <ArrowDownRight className="h-3 w-3" />
                    ) : (
                      <ArrowUpRight className="h-3 w-3" />
                    )}
                    {metrics.mttrReductionPct >= 0
                      ? `เร็วขึ้น ${metrics.mttrReductionPct}%`
                      : `เพิ่ม ${Math.abs(metrics.mttrReductionPct)}%`}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {metrics.currentMttrHours !== null ? `${metrics.currentMttrHours} ชม.` : '—'}
                </span>
                <span className="text-[11px] text-slate-500">
                  ก่อนใช้ {metrics.baselineMttrHours} ชม.
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {metrics.mttrSampleSize > 0
                  ? `คำนวณจากใบงานที่ปิดแล้ว ${metrics.mttrSampleSize} รายการ`
                  : 'ยังไม่มีใบงานที่ปิดครบเวลาเริ่ม-จบ'}
              </p>
            </div>

            {/* KPI 2: Add-on Zero-Retype Attachment */}
            <div
              data-testid="impact-kpi-addon"
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  แนบผลหน้างาน / OBD2
                </span>
                <span className="inline-flex items-center gap-0.5 rounded-md bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#0B3D91] tabular-nums">
                  {metrics.addonAttachGainPct >= 0 ? '+' : ''}
                  {metrics.addonAttachGainPct}%
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {metrics.currentAddonAttachRatePct}%
                </span>
                <span className="text-[11px] text-slate-500">
                  ก่อนใช้ {metrics.baselineAddonAttachRatePct}%
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                วิเคราะห์หน้างาน {metrics.engHelperAttachedJobs} · OBD2 {metrics.obd2AttachedJobs}{' '}
                (จาก {metrics.totalJobs} ใบงาน)
              </p>
            </div>

            {/* KPI 3: Closure Completeness */}
            <div
              data-testid="impact-kpi-completeness"
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  ความครบถ้วนหลักฐานปิดงาน
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    metrics.completenessGainPct >= 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {metrics.completenessGainPct >= 0 ? '+' : ''}
                  {metrics.completenessGainPct}%
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {metrics.currentCloseCompletenessPct}%
                </span>
                <span className="text-[11px] text-slate-500">
                  ก่อนใช้ {metrics.baselineCloseCompletenessPct}%
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                รูป {metrics.photoEvidenceRatePct}% · ลายเซ็น {metrics.signatureEvidenceRatePct}% ·
                อะไหล่/บันทึก {metrics.partsOrNoteEvidenceRatePct}%
              </p>
            </div>

            {/* KPI 4: Error Rate Reduction */}
            <div
              data-testid="impact-kpi-error"
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  อัตราข้อมูลตกหล่น / ผิดพลาด
                </span>
                {metrics.errorRateReductionPct !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      metrics.errorRateReductionPct >= 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {metrics.errorRateReductionPct >= 0
                      ? `ลดลง ${metrics.errorRateReductionPct}%`
                      : `เพิ่ม ${Math.abs(metrics.errorRateReductionPct)}%`}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {metrics.currentErrorRatePct !== null
                    ? `${metrics.currentErrorRatePct}%`
                    : '—'}
                </span>
                <span className="text-[11px] text-slate-500">
                  ก่อนใช้ {metrics.baselineErrorRatePct}%
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                วัดจากสัดส่วนใบงานที่ปิดโดยหลักฐานไม่ครบ (รูป/ลายเซ็น/อะไหล่)
              </p>
            </div>
          </div>

          {/* Admin / Supervisor Baseline Editor */}
          {editingBaseline && canManageImpact && (
            <form
              onSubmit={handleSaveBaselineSubmit}
              data-testid="baseline-editor-form"
              className="rounded-2xl border border-blue-200 bg-[#F4F7FB]/80 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#0B3D91]">
                    ตั้งค่าเกณฑ์มาตรฐาน “ก่อนใช้ระบบ” (Baseline Config)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    เฉพาะแอดมินและหัวหน้างานเท่านั้นที่แก้ไขได้ · บันทึกลง Audit Logs ทุกครั้ง
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700">MTTR ก่อนใช้ (ชม.)</span>
                  <input
                    type="number"
                    step="0.5"
                    min="0.25"
                    max="720"
                    required
                    value={mttrInput}
                    onChange={(e) => setMttrInput(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700">แนบผลโมดูลก่อนใช้ (%)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    required
                    value={addonInput}
                    onChange={(e) => setAddonInput(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700">ความครบถ้วนก่อนใช้ (%)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    required
                    value={closeInput}
                    onChange={(e) => setCloseInput(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700">อัตราผิดพลาดก่อนใช้ (%)</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="100"
                    required
                    value={errInput}
                    onChange={(e) => setErrInput(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-semibold text-slate-700">หมวดธุรกิจ (ไม่มี PII)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={industryInput}
                    onChange={(e) => setIndustryInput(e.target.value)}
                    placeholder="เช่น งานอาคารและ MEP"
                    className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingBaseline(false)}
                  className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingBaseline}
                  className="min-h-[38px] rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
                >
                  {savingBaseline ? 'กำลังบันทึก...' : 'บันทึกค่า Baseline'}
                </button>
              </div>
            </form>
          )}

          {baselineFeedback && (
            <p
              role={baselineFeedback.isError ? 'alert' : 'status'}
              className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
                baselineFeedback.isError
                  ? 'bg-red-50 text-red-700'
                  : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {baselineFeedback.text}
            </p>
          )}

          {/* PDPA Anonymized Export Strip (Admin / Supervisor Only) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    PDPA Anonymized Export (สำหรับอัปเดต Case Study บน web--main)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    ลบชื่อบริษัท ชื่อลูกค้า เบอร์โทร พิกัด GPS และทะเบียนรถออก 100% ก่อนส่งออก
                  </p>
                </div>
              </div>

              {canManageImpact ? (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="toggle-export-preview-btn"
                    onClick={() => setExportPreviewOpen((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {exportPreviewOpen ? 'ซ่อนตัวอย่างส่งออก' : 'ดูตัวอย่าง JSON / Card'}
                  </button>
                  <button
                    type="button"
                    data-testid="copy-anonymized-card-btn"
                    disabled={!piiCheckClean}
                    onClick={() => void handleCopyText('card')}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                  >
                    {copiedMode === 'card' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedMode === 'card' ? 'คัดลอก Summary แล้ว' : 'คัดลอก Summary Card'}
                  </button>
                  <button
                    type="button"
                    data-testid="download-anonymized-json-btn"
                    disabled={!piiCheckClean}
                    onClick={handleDownloadJson}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-[11px] font-bold text-white hover:bg-[#1565C0] disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    ดาวน์โหลด JSON (No PII)
                  </button>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  เฉพาะแอดมินหรือหัวหน้างานเท่านั้นที่ส่งออกหรือแก้ Baseline ได้
                </span>
              )}
            </div>

            {exportPreviewOpen && canManageImpact && (
              <div
                data-testid="anonymized-export-preview"
                className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 lg:grid-cols-2"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      Summary Card (พร้อมวางใน Case Study)
                    </span>
                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                      {piiCheckClean ? 'PDPA Verified: 0 PII' : 'ตรวจพบข้อมูลอ่อนไหว'}
                    </span>
                  </div>
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-800">
                    {anonymizedExport.summaryCardText}
                  </pre>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">
                      Anonymized JSON (Schema: {anonymizedExport.schemaVersion})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText('json')}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B3D91] hover:underline cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedMode === 'json' ? 'คัดลอก JSON แล้ว' : 'คัดลอก JSON'}
                    </button>
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3 font-mono text-[10px] leading-relaxed text-slate-100">
                    {exportJsonText}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: 3 INTERACTIVE REAL-WORLD SANDBOX DEMO SCENARIOS */}
      {activeTab === 'demo' && (
        <div data-testid="demo-scenarios-sandbox" className="space-y-4">
          {/* Isolation Guarantee Banner */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-bold">
                  โหมดสาธิตหน้างานจริง (Sandbox · is_demo: true)
                </p>
                <p className="mt-0.5 text-[11px] text-amber-800">
                  ข้อมูลทั้งหมดทำงานในหน่วยความจำแยกต่างหาก ไม่เขียนทับใบงานจริง ไม่ซิงก์ขึ้น Google Sheets และไม่ปะปนใน Audit Log การเงินขององค์กร
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="preview-demo-in-impact-btn"
              onClick={() => {
                setSandboxMode(true);
                setActiveTab('impact');
              }}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap cursor-pointer"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              ดูผล Before/After จาก 3 เคสนี้
            </button>
          </div>

          {/* 3 Vertical Scenario Cards */}
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
            {demoScenarios.map((scenario) => {
              const isSelected = scenario.id === activeScenario.id;
              const progress = completedStepByScenario[scenario.id] || 1;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  data-testid={`demo-scenario-card-${scenario.id}`}
                  onClick={() => setSelectedScenarioId(scenario.id)}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    isSelected
                      ? 'border-[#0B3D91] bg-blue-50/40 ring-1 ring-[#0B3D91]/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-[#0B3D91]">
                        {scenario.badge}
                      </span>
                      <span className="rounded-md bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800">
                        is_demo: true
                      </span>
                    </div>
                    <h3 className="mt-2 text-xs font-bold text-slate-900">
                      {scenario.title}
                    </h3>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                      {scenario.subtitle}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
                    <span className="font-semibold text-emerald-700">
                      {scenario.durationLabel}
                    </span>
                    <span className="font-mono font-bold text-slate-500">
                      {progress}/4 ขั้น
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive 4-Step Walkthrough Player */}
          <div className="rounded-2xl border border-slate-200 bg-[#F4F7FB]/70 p-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-[#0B3D91]">
                    {activeScenario.demoTicket.id}
                  </span>
                  <span className="text-xs font-bold text-slate-900">
                    {activeScenario.demoTicket.assetName}
                  </span>
                  <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 border border-slate-200">
                    สายงาน: {activeScenario.vertical}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {activeScenario.demoTicket.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setCompletedStepByScenario((prev) => ({
                      ...prev,
                      [activeScenario.id]: 1,
                    }))
                  }
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  เริ่มใหม่
                </button>
                <button
                  type="button"
                  data-testid="demo-run-all-steps-btn"
                  onClick={() =>
                    setCompletedStepByScenario((prev) => ({
                      ...prev,
                      [activeScenario.id]: activeScenario.steps.length,
                    }))
                  }
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-[#0B3D91] px-3.5 text-[11px] font-bold text-white hover:bg-[#1565C0] cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  จำลองจบทั้ง 4 ขั้นตอน
                </button>
              </div>
            </div>

            <ol className="space-y-2">
              {activeScenario.steps.map((step) => {
                const isReached = step.stepNumber <= currentStepCount;
                const isNext = step.stepNumber === currentStepCount + 1;
                return (
                  <li
                    key={step.stepNumber}
                    className={`rounded-xl border p-3 transition ${
                      isReached
                        ? 'border-emerald-200 bg-white'
                        : isNext
                          ? 'border-blue-200 bg-white/90'
                          : 'border-slate-200/80 bg-white/50 opacity-70'
                    }`}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isReached ? (
                          <CheckCircle2 className="mt-0.5 h-4.5 w-4.5 shrink-0 text-emerald-600" />
                        ) : (
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 font-mono text-[11px] font-bold text-slate-500">
                            {step.stepNumber}
                          </span>
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-bold text-slate-900">
                              ขั้นที่ {step.stepNumber}: {step.title}
                            </p>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {step.actor}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                step.statusBadge === 'ดำเนินการเสร็จสิ้น'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-blue-50 text-[#0B3D91]'
                              }`}
                            >
                              {step.statusBadge}
                            </span>
                          </div>
                          <p className="text-xs text-slate-700">{step.actionSummary}</p>
                          <p className="text-[11px] text-slate-500">
                            ผลในระบบ: {step.systemEffect}
                          </p>
                          {isReached && step.previewSnippet && (
                            <p className="mt-1.5 break-all rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-700">
                              {step.previewSnippet}
                            </p>
                          )}
                        </div>
                      </div>

                      {isNext && (
                        <button
                          type="button"
                          onClick={() =>
                            setCompletedStepByScenario((prev) => ({
                              ...prev,
                              [activeScenario.id]: step.stepNumber,
                            }))
                          }
                          className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-xl bg-[#0B3D91] px-3 text-[11px] font-bold text-white hover:bg-[#1565C0] whitespace-nowrap cursor-pointer"
                        >
                          <Play className="h-3 w-3" />
                          จำลองขั้นนี้
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
};
