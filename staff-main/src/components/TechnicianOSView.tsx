import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  WifiOff,
} from 'lucide-react';
import {
  calculateAssetHealth,
  canStartWorkOrder,
  evaluateDiagnostic,
  validateServiceReportReady,
  type DiagnosticInput,
  type DigitalServiceReportPayload,
  type LotoSafetyGate,
} from '../../../packages/contracts/src/technician-os-phase52';
import type { OutboxSyncItem } from '../../../packages/contracts/src/offline-sync-engine';

interface TechnicianOSViewProps {
  syncState: OutboxSyncItem['state'];
  workOrderCode: string;
  assetCode: string;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

type DiagnosticRecord = DiagnosticInput & {
  result: 'NORMAL' | 'WARNING' | 'CRITICAL';
};

const UNIT_OPTIONS: DiagnosticInput['unit'][] = ['V', 'A', 'Ohm', 'MOhm', 'Bar', 'C', 'RPM', '%'];

const SYNC_STATUS: Record<
  OutboxSyncItem['state'],
  { label: string; className: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  CLOUD_ACKED: {
    label: 'ซิงก์ออฟไลน์: ข้อมูลขึ้นคลาวด์แล้ว',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    Icon: Cloud,
  },
  LOCAL_SAVED: {
    label: 'ซิงก์ออฟไลน์: บันทึกในเครื่อง รอซิงก์',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
    Icon: WifiOff,
  },
  SYNCING: {
    label: 'ซิงก์ออฟไลน์: กำลังซิงก์...',
    className: 'border-blue-200 bg-blue-50 text-blue-800',
    Icon: RefreshCw,
  },
  DLQ_CONFLICT: {
    label: 'ซิงก์ออฟไลน์: พบข้อขัดแย้ง ต้องตรวจสอบ',
    className: 'border-rose-200 bg-rose-50 text-rose-800',
    Icon: AlertTriangle,
  },
};

const INITIAL_DIAGNOSTIC: DiagnosticInput = {
  parameter_name: '',
  measured_value: 0,
  unit: 'V',
  instrument_used: '',
  test_point: '',
  normal_min: 0,
  normal_max: 0,
};

export function TechnicianOSView({
  syncState,
  workOrderCode,
  assetCode,
  onNotify,
}: TechnicianOSViewProps) {
  const [gate, setGate] = useState<LotoSafetyGate>({
    requires_loto: true,
    loto_verified: false,
    ppe_checked: false,
    risk_assessed: false,
    permit_number: '',
  });
  const [workStarted, setWorkStarted] = useState(false);
  const [diagnostic, setDiagnostic] = useState<DiagnosticInput>(INITIAL_DIAGNOSTIC);
  const [diagnostics, setDiagnostics] = useState<DiagnosticRecord[]>([]);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);
  const [operatingHours, setOperatingHours] = useState(0);
  const [expectedLifespanHours, setExpectedLifespanHours] = useState(10000);
  const [openCriticalFaults, setOpenCriticalFaults] = useState(0);
  const [reportWorkOrderCode, setReportWorkOrderCode] = useState(workOrderCode);
  const [reportAssetCode, setReportAssetCode] = useState(assetCode);
  const [rootCause, setRootCause] = useState('');
  const [customerSignature, setCustomerSignature] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSummary, setReportSummary] = useState<DigitalServiceReportPayload | null>(null);

  useEffect(() => {
    setReportWorkOrderCode(workOrderCode);
    setReportAssetCode(assetCode);
  }, [workOrderCode, assetCode]);

  const gateResult = useMemo(() => canStartWorkOrder(gate), [gate]);
  const assetHealth = calculateAssetHealth(
    operatingHours,
    expectedLifespanHours,
    openCriticalFaults
  );
  const syncStatus = SYNC_STATUS[syncState];
  const SyncIcon = syncStatus.Icon;

  const updateGate = (field: keyof LotoSafetyGate, value: boolean | string) => {
    setGate((current) => ({ ...current, [field]: value }));
    setWorkStarted(false);
  };

  const handleStartWork = () => {
    if (!gateResult.allowed) {
      onNotify?.(gateResult.reason || 'ไม่ผ่านด่านความปลอดภัย', 'error');
      return;
    }
    setWorkStarted(true);
    onNotify?.('ผ่านด่าน LOTO และเริ่มงานได้', 'success');
  };

  const handleAddDiagnostic = (event: React.FormEvent) => {
    event.preventDefault();
    setDiagnosticError(null);
    try {
      const result = evaluateDiagnostic(diagnostic);
      setDiagnostics((current) => [...current, { ...diagnostic, result }]);
      setDiagnostic(INITIAL_DIAGNOSTIC);
      onNotify?.(`บันทึกค่าตรวจวัดแล้ว: ${result}`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'บันทึกค่าตรวจวัดไม่สำเร็จ';
      setDiagnosticError(message);
      onNotify?.(message, 'error');
    }
  };

  const handleCloseReport = () => {
    setReportError(null);
    const payload: DigitalServiceReportPayload = {
      work_order_code: reportWorkOrderCode.trim(),
      asset_code: reportAssetCode.trim(),
      root_cause_summary: rootCause.trim(),
      parts_replaced: [],
      customer_signature_data: customerSignature.trim(),
      closed_at: new Date().toISOString(),
    };
    if (!validateServiceReportReady(payload)) {
      const message = 'รายงานยังไม่พร้อมปิดงาน: ต้องมีเลขงาน สรุปสาเหตุอย่างน้อย 5 ตัวอักษร และลายเซ็นลูกค้า';
      setReportError(message);
      onNotify?.(message, 'error');
      return;
    }
    setReportSummary(payload);
    onNotify?.('สรุปรายงานปิดงานพร้อมส่ง', 'success');
  };

  return (
    <section className="space-y-4" aria-label="Technician OS">
      <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${syncStatus.className}`}>
        <SyncIcon className={`h-4 w-4 ${syncState === 'SYNCING' ? 'animate-spin' : ''}`} />
        <span>{syncStatus.label}</span>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#0B3D91]" />
            <h2 className="text-base font-bold text-slate-900">ด่านบังคับ LOTO ก่อนเริ่มงาน</h2>
          </div>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={gate.requires_loto}
                onChange={(event) => updateGate('requires_loto', event.target.checked)}
              />
              งานนี้ต้องตัดแยกพลังงาน (LOTO)
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={gate.ppe_checked}
                onChange={(event) => updateGate('ppe_checked', event.target.checked)}
              />
              ตรวจอุปกรณ์ PPE ครบถ้วน
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={gate.risk_assessed}
                onChange={(event) => updateGate('risk_assessed', event.target.checked)}
              />
              ประเมินความเสี่ยงแล้ว
            </label>
            {gate.requires_loto && (
              <>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={gate.loto_verified}
                    onChange={(event) => updateGate('loto_verified', event.target.checked)}
                  />
                  ยืนยัน LOTO / ตัดแยกพลังงานแล้ว
                </label>
                <input
                  type="text"
                  value={gate.permit_number || ''}
                  onChange={(event) => updateGate('permit_number', event.target.value)}
                  placeholder="เลขใบอนุญาต LOTO"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </>
            )}
          </div>
          <div className={`mt-4 rounded-xl px-3 py-2 text-sm ${gateResult.allowed ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>
            {gateResult.allowed ? 'ผ่านด่านความปลอดภัย' : gateResult.reason}
          </div>
          <button
            type="button"
            disabled={!gateResult.allowed}
            onClick={handleStartWork}
            className="mt-3 min-h-[44px] w-full rounded-xl bg-[#0B3D91] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {workStarted ? 'เริ่มงานแล้ว' : 'เริ่มงาน'}
          </button>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-[#0B3D91]" />
            <h2 className="text-base font-bold text-slate-900">สุขภาพทรัพย์สิน</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-600">
              ชั่วโมงใช้งาน
              <input type="number" min="0" value={operatingHours} onChange={(event) => setOperatingHours(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              อายุคาดหวัง (ชั่วโมง)
              <input type="number" min="1" value={expectedLifespanHours} onChange={(event) => setExpectedLifespanHours(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Fault Critical เปิดอยู่
              <input type="number" min="0" value={openCriticalFaults} onChange={(event) => setOpenCriticalFaults(Number(event.target.value))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </label>
          </div>
          <div className="mt-4 rounded-xl bg-slate-50 p-4">
            <p className="text-xs text-slate-500">คะแนนสุขภาพทรัพย์สิน</p>
            <p className="text-3xl font-black text-[#0B3D91]">{assetHealth}/100</p>
          </div>
        </article>
      </div>

      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <Stethoscope className="h-5 w-5 text-[#0B3D91]" />
          <h2 className="text-base font-bold text-slate-900">บันทึกค่าตรวจวัด</h2>
        </div>
        <form onSubmit={handleAddDiagnostic} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-slate-600">
            ชื่อพารามิเตอร์
            <input required value={diagnostic.parameter_name} onChange={(event) => setDiagnostic((current) => ({ ...current, parameter_name: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าที่วัด
            <input required type="number" step="any" value={diagnostic.measured_value} onChange={(event) => setDiagnostic((current) => ({ ...current, measured_value: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            หน่วย
            <select value={diagnostic.unit} onChange={(event) => setDiagnostic((current) => ({ ...current, unit: event.target.value as DiagnosticInput['unit'] }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {UNIT_OPTIONS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            เครื่องมือวัด
            <input required value={diagnostic.instrument_used} onChange={(event) => setDiagnostic((current) => ({ ...current, instrument_used: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            จุดวัด
            <input required value={diagnostic.test_point} onChange={(event) => setDiagnostic((current) => ({ ...current, test_point: event.target.value }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าปกติขั้นต่ำ
            <input required type="number" step="any" value={diagnostic.normal_min} onChange={(event) => setDiagnostic((current) => ({ ...current, normal_min: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            ค่าปกติสูงสุด
            <input required type="number" step="any" value={diagnostic.normal_max} onChange={(event) => setDiagnostic((current) => ({ ...current, normal_max: Number(event.target.value) }))} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <button type="submit" className="min-h-[44px] self-end rounded-xl bg-[#0B3D91] px-4 py-2 text-sm font-bold text-white">
            บันทึกค่าตรวจวัด
          </button>
        </form>
        {diagnosticError && <p className="mt-3 text-sm text-rose-700">{diagnosticError}</p>}
        {diagnostics.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead><tr className="border-b text-slate-500"><th className="py-2">พารามิเตอร์</th><th>ค่า</th><th>เครื่องมือ / จุดวัด</th><th>ผล</th></tr></thead>
              <tbody>{diagnostics.map((item, index) => (
                <tr key={`${item.parameter_name}-${index}`} className="border-b border-slate-100">
                  <td className="py-2">{item.parameter_name}</td>
                  <td>{item.measured_value} {item.unit}</td>
                  <td>{item.instrument_used} / {item.test_point}</td>
                  <td className="font-bold">{item.result}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </article>

      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-[#0B3D91]" />
          <h2 className="text-base font-bold text-slate-900">สรุปรายงานปิดงาน</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600">
            เลขงาน
            <input value={reportWorkOrderCode} onChange={(event) => setReportWorkOrderCode(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            รหัสทรัพย์สิน
            <input value={reportAssetCode} onChange={(event) => setReportAssetCode(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            สรุปสาเหตุ
            <textarea required value={rootCause} onChange={(event) => setRootCause(event.target.value)} rows={3} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            ข้อมูลลายเซ็นลูกค้า
            <input required value={customerSignature} onChange={(event) => setCustomerSignature(event.target.value)} placeholder="ข้อมูลลายเซ็นหรือรหัสยืนยัน" className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          </label>
        </div>
        {reportError && <p className="mt-3 text-sm text-rose-700">{reportError}</p>}
        <button type="button" onClick={handleCloseReport} className="mt-4 min-h-[44px] rounded-xl bg-emerald-600 px-5 py-2 text-sm font-bold text-white">
          สรุปรายงานปิดงาน
        </button>
        {reportSummary && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <p className="font-bold">รายงานพร้อมปิดงาน</p>
            <p>งาน {reportSummary.work_order_code} · ทรัพย์สิน {reportSummary.asset_code}</p>
            <p>สาเหตุ: {reportSummary.root_cause_summary}</p>
          </div>
        )}
      </article>
    </section>
  );
}
