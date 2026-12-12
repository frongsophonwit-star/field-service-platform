import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  FileCheck2,
  FlaskConical,
  Gauge,
  Lock,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type DataIntegrityAuditResult,
  type DiagnosticChecklistItem,
  type DiagnosticStatus,
  type LoadTestResult,
  type SaveDiagnosticsReportResult,
  type SmokeTestResult,
} from '../types';

interface EnterpriseDiagnosticsSectionProps {
  spreadsheetName: string;
  companyName?: string;
  hasGasUrl: boolean;
  onRunLoadTest: (concurrency: 10 | 25 | 50) => Promise<LoadTestResult>;
  onRunDataAudit: () => Promise<DataIntegrityAuditResult>;
  onRunSmokeTest: () => Promise<SmokeTestResult>;
  onSaveReportToVersionLog: (note: string) => Promise<SaveDiagnosticsReportResult>;
}

const CONCURRENCY_OPTIONS: Array<10 | 25 | 50> = [10, 25, 50];

function statusStyle(status: DiagnosticStatus) {
  if (status === 'pass') {
    return {
      label: 'ผ่าน',
      badge: 'border-emerald-200 bg-emerald-50 text-emerald-800',
      text: 'text-emerald-700',
      border: 'border-emerald-200 bg-emerald-50/50',
      Icon: CheckCircle2,
    };
  }
  if (status === 'warn') {
    return {
      label: 'เตือน',
      badge: 'border-amber-200 bg-amber-50 text-amber-800',
      text: 'text-amber-700',
      border: 'border-amber-200 bg-amber-50/60',
      Icon: AlertTriangle,
    };
  }
  return {
    label: 'ไม่ผ่าน',
    badge: 'border-red-200 bg-red-50 text-red-700',
    text: 'text-red-700',
    border: 'border-red-200 bg-red-50/60',
    Icon: XCircle,
  };
}

export const EnterpriseDiagnosticsSection: React.FC<EnterpriseDiagnosticsSectionProps> = ({
  spreadsheetName,
  companyName = DEFAULT_COMPANY_BRANDING.companyName,
  hasGasUrl,
  onRunLoadTest,
  onRunDataAudit,
  onRunSmokeTest,
  onSaveReportToVersionLog,
}) => {
  const [concurrency, setConcurrency] = useState<10 | 25 | 50>(10);
  const [busyLoad, setBusyLoad] = useState(false);
  const [busyAudit, setBusyAudit] = useState(false);
  const [busySmoke, setBusySmoke] = useState(false);
  const [busyAll, setBusyAll] = useState(false);
  const [busySaveReport, setBusySaveReport] = useState(false);

  const [loadResult, setLoadResult] = useState<LoadTestResult | null>(null);
  const [auditResult, setAuditResult] = useState<DataIntegrityAuditResult | null>(null);
  const [smokeResult, setSmokeResult] = useState<SmokeTestResult | null>(null);
  const [showTabMatrix, setShowTabMatrix] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reportNotice, setReportNotice] = useState<{ text: string; isError?: boolean } | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  const anyBusy = busyLoad || busyAudit || busySmoke || busyAll;

  const combinedChecklist = useMemo<DiagnosticChecklistItem[]>(() => {
    const items: DiagnosticChecklistItem[] = [];
    if (loadResult?.checklist) items.push(...loadResult.checklist);
    if (auditResult?.checklist) items.push(...auditResult.checklist);
    if (smokeResult?.checklist) items.push(...smokeResult.checklist);
    return items;
  }, [loadResult, auditResult, smokeResult]);

  const lastRunAt = useMemo(() => {
    const times = [loadResult?.ranAt, auditResult?.ranAt, smokeResult?.ranAt].filter(
      (t): t is string => Boolean(t)
    );
    if (times.length === 0) return null;
    return times.sort().at(-1) || times[0];
  }, [loadResult, auditResult, smokeResult]);

  const checklistSummary = useMemo(() => {
    const pass = combinedChecklist.filter((c) => c.status === 'pass').length;
    const warn = combinedChecklist.filter((c) => c.status === 'warn').length;
    const fail = combinedChecklist.filter((c) => c.status === 'fail').length;
    return { total: combinedChecklist.length, pass, warn, fail };
  }, [combinedChecklist]);

  const handleLoadTest = async () => {
    setErrorMsg(null);
    setReportNotice(null);
    setBusyLoad(true);
    try {
      const res = await onRunLoadTest(concurrency);
      setLoadResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ทดสอบโหลดไม่สำเร็จ');
    } finally {
      setBusyLoad(false);
    }
  };

  const handleDataAudit = async () => {
    setErrorMsg(null);
    setReportNotice(null);
    setBusyAudit(true);
    try {
      const res = await onRunDataAudit();
      setAuditResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ตรวจสอบความสมบูรณ์ของข้อมูลไม่สำเร็จ');
    } finally {
      setBusyAudit(false);
    }
  };

  const handleSmokeTest = async () => {
    setErrorMsg(null);
    setReportNotice(null);
    setBusySmoke(true);
    try {
      const res = await onRunSmokeTest();
      setSmokeResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ทดสอบครบวงจร E2E Smoke Test ไม่สำเร็จ');
    } finally {
      setBusySmoke(false);
    }
  };

  const handleRunFullSuite = async () => {
    setErrorMsg(null);
    setReportNotice(null);
    setBusyAll(true);
    try {
      const loadRes = await onRunLoadTest(concurrency);
      setLoadResult(loadRes);
      const auditRes = await onRunDataAudit();
      setAuditResult(auditRes);
      const smokeRes = await onRunSmokeTest();
      setSmokeResult(smokeRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'รันชุดทดสอบความพร้อมระบบไม่สำเร็จ');
    } finally {
      setBusyAll(false);
    }
  };

  const buildPlainTextReport = (): string => {
    const lines: string[] = [
      '=== รายงานผลการทดสอบความพร้อมและประสิทธิภาพระบบ (Enterprise Diagnostics & Load Test) ===',
      `ระบบ: ${companyName} · Google Sheet: "${spreadsheetName || 'ระบบงานช่าง'}"`,
      `เวลาทดสอบล่าสุด: ${lastRunAt || '-'}`,
      `สรุป Checklist: ผ่าน ${checklistSummary.pass} / เตือน ${checklistSummary.warn} / ไม่ผ่าน ${checklistSummary.fail} (ทั้งหมด ${checklistSummary.total} รายการ)`,
      '',
    ];

    if (loadResult) {
      lines.push(
        `[1] Concurrency Load Test (${loadResult.concurrency} Concurrent Requests):`,
        `  - สถานะ: ${loadResult.readinessLabel}`,
        `  - อัตราสำเร็จ: ${loadResult.successRatePct}% (${loadResult.successCount}/${loadResult.totalRequests})`,
        `  - เวลาตอบสนอง: Avg ${loadResult.avgMs} ms | P95 ${loadResult.p95Ms} ms | Max ${loadResult.maxMs} ms`,
        `  - Server API: Avg ${loadResult.serverTarget.avgMs} ms (${loadResult.serverTarget.successCount}/${loadResult.serverTarget.requests})`,
        `  - Apps Script: ${loadResult.gasTarget.note}`,
        ''
      );
    }

    if (auditResult) {
      lines.push(
        '[2] Data Integrity & Capacity Audit:',
        `  - ชีตหลัก 14 แท็บ: พบ ${auditResult.sheetCapacity.coreTabsPresent}/${auditResult.sheetCapacity.coreTabsTotal} แท็บ · ${(Number(auditResult.sheetCapacity.totalRows) || 0).toLocaleString()} แถว · ใช้เซลล์ ${auditResult.sheetCapacity.usagePct}%`,
        `  - ความตรงกันสต็อก: ตรวจ ${auditResult.stockConsistency.checkedProducts} รายการ · ไม่ตรง ${auditResult.stockConsistency.mismatchCount} · ติดลบ ${auditResult.stockConsistency.negativeStockCount}`,
        `  - ลงเวลา WORKING ค้างข้ามวัน: ${auditResult.attendanceIntegrity.staleWorkingCount} รายการ`,
        `  - RBAC Simulation (Staff -> Admin API): HTTP ${auditResult.rbacCheck.actualStatus} (${auditResult.rbacCheck.passed ? 'ผ่าน' : 'ไม่ผ่าน'})`,
        ''
      );
    }

    if (smokeResult) {
      lines.push(
        `[3] E2E Smoke Test (${smokeResult.testPrefix} + Auto-Cleanup):`,
        ...smokeResult.steps.map(
          (s) =>
            `  - [${s.status === 'pass' ? 'ผ่าน' : s.status === 'warn' ? 'เตือน' : 'ไม่ผ่าน'}] ${s.label} (${s.durationMs} ms): ${s.detail}`
        ),
        ''
      );
    }

    return lines.join('\n').trim();
  };

  const buildCompactLogNote = (): string => {
    const parts: string[] = [
      `ผ่าน ${checklistSummary.pass}/${checklistSummary.total} (เตือน ${checklistSummary.warn}, ไม่ผ่าน ${checklistSummary.fail})`,
    ];
    if (loadResult) {
      parts.push(
        `Load(${loadResult.concurrency}): ${loadResult.successRatePct}% Avg ${loadResult.avgMs}ms P95 ${loadResult.p95Ms}ms`
      );
    }
    if (auditResult) {
      parts.push(
        `Sheet ${auditResult.sheetCapacity.coreTabsPresent}/${auditResult.sheetCapacity.coreTabsTotal} (${auditResult.sheetCapacity.usagePct}%), StockDiff=${auditResult.stockConsistency.mismatchCount}, StaleWork=${auditResult.attendanceIntegrity.staleWorkingCount}, RBAC=${auditResult.rbacCheck.actualStatus}`
      );
    }
    if (smokeResult) {
      parts.push(
        `Smoke=${smokeResult.overallStatus.toUpperCase()} Cleanup=${smokeResult.cleanedLocal && smokeResult.cleanedGas ? 'OK' : 'WARN'}`
      );
    }
    return parts.join(' | ').slice(0, 360);
  };

  const handleCopyReport = async () => {
    if (combinedChecklist.length === 0) return;
    try {
      await navigator.clipboard.writeText(buildPlainTextReport());
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      setReportNotice({ text: 'ไม่สามารถคัดลอกรายงานอัตโนมัติได้', isError: true });
    }
  };

  const handleSaveReport = async () => {
    if (combinedChecklist.length === 0) return;
    setReportNotice(null);
    setBusySaveReport(true);
    try {
      const res = await onSaveReportToVersionLog(buildCompactLogNote());
      setReportNotice({
        text: res.gasMessage || `บันทึกรายงาน (${res.logEntry.version}) ลง System_Version_Log สำเร็จ`,
        isError: !res.ok,
      });
    } catch (err) {
      setReportNotice({
        text: err instanceof Error ? err.message : 'บันทึกรายงานลง System_Version_Log ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusySaveReport(false);
    }
  };

  const loadStatusMeta = loadResult ? statusStyle(loadResult.status) : null;

  return (
    <section
      aria-label="ศูนย์ทดสอบความพร้อมและประสิทธิภาพระบบ"
      data-testid="enterprise-diagnostics-section"
      className="rounded-2xl border border-[#0B3D91]/25 bg-white p-5 sm:p-6"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
            <Gauge className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                ศูนย์ทดสอบความพร้อมและประสิทธิภาพระบบ (Enterprise Diagnostics &amp; Load Test)
              </h2>
              <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-[#0B3D91]">
                เฉพาะ Admin
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              ทดสอบโหลดผู้ใช้พร้อมกัน ตรวจสอบสุขภาพข้อมูล 14 แท็บหลัก โควตาชีต สิทธิ์ RBAC และรัน E2E Smoke Test แบบลบข้อมูลอัตโนมัติ
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunFullSuite}
          disabled={anyBusy}
          data-testid="diagnostics-run-all-btn"
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className={`h-4 w-4 ${busyAll ? 'animate-pulse' : ''}`} />
          {busyAll ? 'กำลังรันชุดทดสอบทั้งหมด...' : 'รันทดสอบครบทุกหัวข้อ'}
        </button>
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
        >
          {errorMsg}
        </p>
      )}

      <div className="mt-5 space-y-6">
        {/* 1. Concurrency Load Test */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Activity className="h-4 w-4 text-[#1565C0]" />
                1. ทดสอบโหลดและผู้ใช้พร้อมกัน (Concurrency Load Test)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                ยิงคำขอไปยังเซิร์ฟเวอร์และแยกจังหวะทดสอบ Google Apps Script แบบ Light Ping (ไม่ชน{' '}
                <code className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px] text-slate-800">
                  LockService.getScriptLock()
                </code>
                {' '}ของคำสั่งเขียน)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-xl border border-slate-200 bg-white p-1"
                role="group"
                aria-label="จำนวนผู้ใช้จำลองพร้อมกัน"
              >
                {CONCURRENCY_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={anyBusy}
                    onClick={() => setConcurrency(opt)}
                    className={`min-h-[34px] rounded-lg px-3 font-mono text-xs font-bold transition ${
                      concurrency === opt
                        ? 'bg-[#0B3D91] text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt} req
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLoadTest}
                disabled={anyBusy}
                data-testid="diagnostics-load-btn"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1565C0] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D91] disabled:opacity-60 whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                {busyLoad ? `กำลังยิง ${concurrency} คำขอ...` : 'เริ่มทดสอบโหลด'}
              </button>
            </div>
          </div>

          {loadResult && loadStatusMeta && (
            <div className="mt-4 space-y-3" data-testid="diagnostics-load-result">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">อัตราสำเร็จ (%)</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                    {loadResult.successRatePct}%
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    {loadResult.successCount}/{loadResult.totalRequests} คำขอสำเร็จ
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">เวลาตอบสนองเฉลี่ย (Avg)</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-[#0B3D91] tabular-nums">
                    {(Number(loadResult.avgMs) || 0).toLocaleString()} ms
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                    เร็วสุด {loadResult.minMs} ms · รวม {loadResult.totalDurationMs} ms
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <p className="text-[11px] font-semibold text-slate-500">ช้าที่สุด (P95 / Max)</p>
                  <p className="mt-1 font-mono text-xl font-extrabold text-slate-900 tabular-nums">
                    {(Number(loadResult.p95Ms) || 0).toLocaleString()} / {(Number(loadResult.maxMs) || 0).toLocaleString()} ms
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    เกณฑ์ผ่าน: Express &lt; 500 ms · GAS &lt; 6,000 ms
                  </p>
                </div>

                <div className={`rounded-xl border p-3.5 ${loadStatusMeta.border}`}>
                  <p className="text-[11px] font-semibold text-slate-600">สถานะความพร้อม</p>
                  <div className={`mt-1 flex items-center gap-1.5 text-sm font-extrabold ${loadStatusMeta.text}`}>
                    <loadStatusMeta.Icon className="h-4 w-4 shrink-0" />
                    <span>{loadResult.readinessLabel}</span>
                  </div>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-600 tabular-nums">
                    รันเมื่อ {loadResult.ranAt}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="font-bold text-slate-800">
                    เซิร์ฟเวอร์หลัก (Express API · {loadResult.serverTarget.requests} Concurrent)
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-600 tabular-nums">
                    สำเร็จ {loadResult.serverTarget.successCount}/{loadResult.serverTarget.requests} · Avg{' '}
                    {loadResult.serverTarget.avgMs} ms · P95 {loadResult.serverTarget.p95Ms} ms · Max{' '}
                    {loadResult.serverTarget.maxMs} ms
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  <p className="flex items-center gap-1.5 font-bold text-slate-800">
                    <Lock className="h-3.5 w-3.5 text-[#1565C0]" />
                    Google Apps Script (Code.gs + LockService)
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {loadResult.gasTarget.tested
                      ? `สำเร็จ ${loadResult.gasTarget.successCount}/${loadResult.gasTarget.requests} · Avg ${loadResult.gasTarget.avgMs} ms · Max ${loadResult.gasTarget.maxMs} ms — `
                      : ''}
                    {loadResult.gasTarget.note}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Data Integrity & Capacity Audit */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Database className="h-4 w-4 text-[#1565C0]" />
                2. ตรวจสอบความสมบูรณ์ของข้อมูลและโควตาชีต (Data Integrity &amp; Capacity Audit)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                นับแถวและ % โควตาเซลล์ทั้ง 14 แท็บหลัก ตรวจยอดสต็อกตรงกัน ตรวจเวลา WORKING ค้างข้ามวัน และจำลองสิทธิ์ RBAC (403)
              </p>
            </div>

            <button
              type="button"
              onClick={handleDataAudit}
              disabled={anyBusy}
              data-testid="diagnostics-audit-btn"
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#0B3D91]/30 bg-white px-4 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-50 disabled:opacity-60 whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" />
              {busyAudit ? 'กำลังตรวจสุขภาพข้อมูล...' : 'ตรวจสุขภาพข้อมูลทั้ง 14 แท็บหลัก'}
            </button>
          </div>

          {auditResult && (
            <div className="mt-4 space-y-3" data-testid="diagnostics-audit-result">
              {/* Sheet Capacity Quota Bar */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      โควตาเซลล์ Google Sheet &ldquo;{auditResult.sheetCapacity.spreadsheetName}&rdquo; (
                      {auditResult.sheetCapacity.coreTabsPresent}/{auditResult.sheetCapacity.coreTabsTotal} แท็บหลัก)
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      รวม {(Number(auditResult.sheetCapacity.totalRows) || 0).toLocaleString()} แถวข้อมูล · ใช้พื้นที่{' '}
                      {(Number(auditResult.sheetCapacity.totalAllocatedCells) || 0).toLocaleString()} /{' '}
                      {(Number(auditResult.sheetCapacity.maxCellLimit) || 0).toLocaleString()} เซลล์ (
                      {auditResult.sheetCapacity.usagePct}%)
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowTabMatrix((v) => !v)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {showTabMatrix ? 'ซ่อนรายละเอียด 14 แท็บ' : 'ดูรายละเอียด 14 แท็บ'}
                  </button>
                </div>

                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      auditResult.sheetCapacity.usagePct >= 90
                        ? 'bg-red-600'
                        : auditResult.sheetCapacity.usagePct >= 70
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{
                      width: `${Math.max(1.5, Math.min(100, auditResult.sheetCapacity.usagePct))}%`,
                    }}
                  />
                </div>

                {auditResult.sheetCapacity.missingCoreTabs.length > 0 && (
                  <p className="mt-2 text-xs font-semibold text-amber-800">
                    แท็บหลักที่ยังไม่พบบนชีต: {auditResult.sheetCapacity.missingCoreTabs.join(', ')}
                  </p>
                )}

                {auditResult.sheetCapacity.needsCodeGsUpdate && hasGasUrl && (
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    หมายเหตุ: อัปเดตและ Deploy โค้ด Code.gs เวอร์ชันล่าสุดเพื่อวัดจำนวนเซลล์จริงจาก Google Sheet โดยตรง
                  </p>
                )}

                {showTabMatrix && (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[11px] font-bold text-slate-600">
                        <tr>
                          <th className="px-3 py-2">ชื่อแท็บหลัก</th>
                          <th className="px-3 py-2">สถานะ</th>
                          <th className="px-3 py-2 text-right">จำนวนแถว</th>
                          <th className="px-3 py-2 text-right">เซลล์ที่ใช้งาน</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {auditResult.sheetCapacity.tabs.map((tab) => (
                          <tr key={tab.name} className="bg-white">
                            <td className="px-3 py-1.5 font-mono font-semibold text-slate-800">
                              {tab.name}
                            </td>
                            <td className="px-3 py-1.5">
                              <span
                                className={`font-semibold ${
                                  tab.exists ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {tab.exists ? 'พร้อมใช้งาน' : 'ยังไม่พบแท็บ'}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-700">
                              {(Number(tab.rowCount) || 0).toLocaleString()}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono tabular-nums text-slate-500">
                              {(Number(tab.usedCells) || 0).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 3 Integrity Cards */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {/* Stock Consistency */}
                <div className={`rounded-xl border p-3.5 ${statusStyle(auditResult.stockConsistency.status).border}`}>
                  <p className="text-xs font-bold text-slate-900">ความตรงกันของยอดสต็อก</p>
                  <p className={`mt-1 font-mono text-sm font-extrabold ${statusStyle(auditResult.stockConsistency.status).text}`}>
                    {auditResult.stockConsistency.mismatchCount === 0 &&
                    auditResult.stockConsistency.negativeStockCount === 0
                      ? 'ตรงกันครบทุกรายการ'
                      : `ไม่ตรง ${auditResult.stockConsistency.mismatchCount} · ติดลบ ${auditResult.stockConsistency.negativeStockCount}`}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    ตรวจ Stock_Products ({auditResult.stockConsistency.checkedProducts}) เทียบ Stock_Transactions (
                    {auditResult.stockConsistency.checkedTransactions})
                  </p>
                  {auditResult.stockConsistency.mismatches.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t border-amber-200/80 pt-1.5 text-[11px] text-amber-900">
                      {auditResult.stockConsistency.mismatches.slice(0, 3).map((m) => (
                        <li key={m.sku} className="font-mono">
                          {m.sku}: คงเหลือ {m.productQty} ≠ ล่าสุด {m.lastTxNewQty}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Attendance Stale WORKING */}
                <div className={`rounded-xl border p-3.5 ${statusStyle(auditResult.attendanceIntegrity.status).border}`}>
                  <p className="text-xs font-bold text-slate-900">ลงเวลา WORKING ค้างข้ามวัน</p>
                  <p className={`mt-1 font-mono text-sm font-extrabold ${statusStyle(auditResult.attendanceIntegrity.status).text}`}>
                    {auditResult.attendanceIntegrity.staleWorkingCount === 0
                      ? 'ไม่พบรายการค้างข้ามวัน'
                      : `พบค้าง ${auditResult.attendanceIntegrity.staleWorkingCount} รายการ`}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    ตรวจสอบทั้งหมด {auditResult.attendanceIntegrity.totalLogs} รอบการทำงาน
                  </p>
                  {auditResult.attendanceIntegrity.staleWorkingLogs.length > 0 && (
                    <ul className="mt-2 space-y-1 border-t border-amber-200/80 pt-1.5 text-[11px] text-amber-900">
                      {auditResult.attendanceIntegrity.staleWorkingLogs.slice(0, 3).map((log) => (
                        <li key={log.id}>
                          {log.employeeName} ({log.workDate})
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* RBAC Simulation */}
                <div className={`rounded-xl border p-3.5 ${statusStyle(auditResult.rbacCheck.status).border}`}>
                  <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#1565C0]" />
                    จำลองสิทธิ์ RBAC (Staff → Admin)
                  </p>
                  <p className={`mt-1 font-mono text-sm font-extrabold ${statusStyle(auditResult.rbacCheck.status).text}`}>
                    {auditResult.rbacCheck.passed
                      ? `บล็อกสำเร็จ (HTTP ${auditResult.rbacCheck.actualStatus})`
                      : `ไม่ผ่าน (HTTP ${auditResult.rbacCheck.actualStatus})`}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">{auditResult.rbacCheck.detail}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. E2E Smoke Test + Auto-Cleanup */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <FlaskConical className="h-4 w-4 text-[#1565C0]" />
                3. ทดสอบครบวงจรแบบสะอาด (E2E Smoke Test + Auto-Cleanup)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                สร้างใบแจ้งซ่อมจำลอง <code className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[11px]">[SYS_TEST]</code> → อัปเดตสถานะ → ทดสอบลงเวลาเข้า-ออก → ลบแถวทดสอบออกจากระบบและ Google Sheet อัตโนมัติทันที
              </p>
            </div>

            <button
              type="button"
              onClick={handleSmokeTest}
              disabled={anyBusy}
              data-testid="diagnostics-smoke-btn"
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
            >
              <FlaskConical className="h-4 w-4" />
              {busySmoke ? 'กำลังทดสอบและล้างข้อมูล...' : 'เริ่มทดสอบครบวงจร [SYS_TEST]'}
            </button>
          </div>

          {smokeResult && (
            <div className="mt-4 space-y-2" data-testid="diagnostics-smoke-result">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  รหัสทดสอบชั่วคราว:{' '}
                  <strong className="font-mono text-slate-800">{smokeResult.testTicketId}</strong> ·{' '}
                  <strong className="font-mono text-slate-800">{smokeResult.testAttendanceId}</strong>
                </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  ใช้เวลารวม {smokeResult.totalDurationMs} ms · ล้างข้อมูล{' '}
                  {smokeResult.cleanedLocal && smokeResult.cleanedGas ? 'สะอาด 100%' : 'โปรดตรวจสอบ'}
                </span>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                {smokeResult.steps.map((step) => {
                  const meta = statusStyle(step.status);
                  const StepIcon = meta.Icon;
                  return (
                    <div
                      key={step.step}
                      className="flex flex-col gap-1 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-start gap-2">
                        <StepIcon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.text}`} />
                        <div>
                          <p className="font-bold text-slate-900">{step.label}</p>
                          <p className="text-slate-600">{step.detail}</p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-slate-500 tabular-nums">
                        {step.durationMs} ms
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 4. Test Report & Export */}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ClipboardCheck className="h-4 w-4 text-[#0B3D91]" />
                4. รายงานผลและส่งออก (Test Report Checklist)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {lastRunAt
                  ? `รันล่าสุดเมื่อ ${lastRunAt} · ผ่าน ${checklistSummary.pass} / เตือน ${checklistSummary.warn} / ไม่ผ่าน ${checklistSummary.fail}`
                  : 'ยังไม่มีผลการทดสอบ กดรันหัวข้อด้านบนเพื่อสร้างรายงานตรวจรับระบบ'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyReport}
                disabled={combinedChecklist.length === 0}
                data-testid="diagnostics-copy-report-btn"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                {copiedReport ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedReport ? 'คัดลอกสรุปรายงานแล้ว' : 'คัดลอกสรุปรายงาน'}
              </button>

              <button
                type="button"
                onClick={handleSaveReport}
                disabled={combinedChecklist.length === 0 || busySaveReport}
                data-testid="diagnostics-save-report-btn"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-50 whitespace-nowrap"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                {busySaveReport ? 'กำลังบันทึกลงชีต...' : 'บันทึกลง System_Version_Log'}
              </button>
            </div>
          </div>

          {reportNotice && (
            <p
              role="status"
              className={`mt-3 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                reportNotice.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {reportNotice.text}
            </p>
          )}

          {combinedChecklist.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              กด &ldquo;รันทดสอบครบทุกหัวข้อ&rdquo; หรือเลือกทดสอบทีละส่วนด้านบนเพื่อแสดง Checklist ตรวจรับระบบ
            </div>
          ) : (
            <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {combinedChecklist.map((item) => {
                const meta = statusStyle(item.status);
                const ItemIcon = meta.Icon;
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={`mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${meta.badge}`}
                      >
                        <ItemIcon className="h-3 w-3" />
                        {meta.label}
                      </span>
                      <div>
                        <p className="font-bold text-slate-900">{item.title}</p>
                        <p className="mt-0.5 text-slate-600">{item.detail}</p>
                      </div>
                    </div>

                    <div className="shrink-0 text-left sm:text-right">
                      {item.metric && (
                        <p className="font-mono text-[11px] font-bold text-slate-800 tabular-nums">
                          {item.metric}
                        </p>
                      )}
                      <p className="font-mono text-[10px] text-slate-400 tabular-nums">{item.ranAt}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
