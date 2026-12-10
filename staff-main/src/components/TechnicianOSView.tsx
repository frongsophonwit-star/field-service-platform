import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  TableProperties,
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
} from '@field-service/contracts/technician-os-phase52';
import type { OutboxSyncItem } from '@field-service/contracts/offline-sync-engine';
import { compressImageFile } from '../utils/imageCompressor';

interface TechnicianOSViewProps {
  syncState: OutboxSyncItem['state'];
  workOrderCode: string;
  assetCode: string;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

type DiagnosticRecord = DiagnosticInput & {
  result: 'NORMAL' | 'WARNING' | 'CRITICAL';
};

type TechnicianTab = 'work' | 'shift' | 'pm';
type ShiftCode = 'M' | 'A' | 'A1' | 'B' | 'B1' | 'O' | 'HD' | 'PL' | 'SL';
type ClockType = 'in' | 'out';
type PmFrequency = 'Y' | 'M' | 'Q' | 'S' | 'A';

interface GpsSnapshot {
  latitude: number;
  longitude: number;
  accuracy: number;
}

interface ShiftEntry {
  date: string;
  code: ShiftCode;
  checkInAt?: string;
  checkOutAt?: string;
  checkInGps?: GpsSnapshot;
  checkOutGps?: GpsSnapshot;
  checkInPhoto?: string;
  checkOutPhoto?: string;
}

interface ShiftAudit {
  id: string;
  editedAt: string;
  reason: string;
  before: Pick<ShiftEntry, 'date' | 'code' | 'checkInAt' | 'checkOutAt'>;
  after: Pick<ShiftEntry, 'date' | 'code' | 'checkInAt' | 'checkOutAt'>;
}

interface PmPlanItem {
  id: string;
  item: string;
  equipment: string;
  location: string;
  code: string;
  floor: string;
  frequency: PmFrequency;
  days: Record<number, PmFrequency | ''>;
}

const SHIFT_STORAGE_KEY = 'technician_os_shift_entries_v1';
const SHIFT_AUDIT_STORAGE_KEY = 'technician_os_shift_audit_v1';
const PM_STORAGE_KEY = 'technician_os_pm_plan_v1';
const SHIFT_CODES: ShiftCode[] = ['M', 'A', 'A1', 'B', 'B1', 'O', 'HD', 'PL', 'SL'];
const PM_FREQUENCIES: PmFrequency[] = ['Y', 'M', 'Q', 'S', 'A'];
const PM_DAY_STATUSES: Array<PmFrequency | ''> = ['', 'Y', 'M', 'Q', 'S', 'A'];
const SHIFT_CODE_STYLES: Record<ShiftCode, string> = {
  M: 'bg-blue-100 text-blue-800',
  A: 'bg-violet-100 text-violet-800',
  A1: 'bg-violet-200 text-violet-900',
  B: 'bg-amber-100 text-amber-800',
  B1: 'bg-orange-100 text-orange-800',
  O: 'bg-slate-100 text-slate-700',
  HD: 'bg-rose-100 text-rose-800',
  PL: 'bg-emerald-100 text-emerald-800',
  SL: 'bg-cyan-100 text-cyan-800',
};

const DEFAULT_PM_PLAN: PmPlanItem[] = [
  {
    id: 'pm-1',
    item: '1',
    equipment: 'MDB-01',
    location: 'ห้องไฟฟ้า',
    code: 'ELC-MDB-01',
    floor: 'ชั้น 1',
    frequency: 'M',
    days: {},
  },
  {
    id: 'pm-2',
    item: '2',
    equipment: 'AHU-01',
    location: 'ชั้น 3',
    code: 'HVAC-AHU-01',
    floor: 'ชั้น 3',
    frequency: 'Q',
    days: {},
  },
];

function readStorage<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch {
    return fallback;
  }
}

function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function buildShiftDates(): string[] {
  return Array.from({ length: 15 }, (_, index) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + index);
    return dateKey(date);
  });
}

function toDateTimeLocal(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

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
  const [activeTab, setActiveTab] = useState<TechnicianTab>('work');
  const [shiftDates] = useState(buildShiftDates);
  const [shiftEntries, setShiftEntries] = useState<ShiftEntry[]>(() =>
    readStorage<ShiftEntry[]>(SHIFT_STORAGE_KEY, [])
  );
  const [shiftAudits, setShiftAudits] = useState<ShiftAudit[]>(() =>
    readStorage<ShiftAudit[]>(SHIFT_AUDIT_STORAGE_KEY, [])
  );
  const [adminMode, setAdminMode] = useState(false);
  const [adminReason, setAdminReason] = useState('');
  const [pendingClock, setPendingClock] = useState<{
    date: string;
    type: ClockType;
    gps: GpsSnapshot;
  } | null>(null);
  const clockPhotoInputRef = useRef<HTMLInputElement>(null);
  const [pmPlan, setPmPlan] = useState<PmPlanItem[]>(() =>
    readStorage<PmPlanItem[]>(PM_STORAGE_KEY, DEFAULT_PM_PLAN)
  );

  useEffect(() => {
    setReportWorkOrderCode(workOrderCode);
    setReportAssetCode(assetCode);
  }, [workOrderCode, assetCode]);

  useEffect(() => {
    localStorage.setItem(SHIFT_STORAGE_KEY, JSON.stringify(shiftEntries));
  }, [shiftEntries]);

  useEffect(() => {
    localStorage.setItem(SHIFT_AUDIT_STORAGE_KEY, JSON.stringify(shiftAudits));
  }, [shiftAudits]);

  useEffect(() => {
    localStorage.setItem(PM_STORAGE_KEY, JSON.stringify(pmPlan));
  }, [pmPlan]);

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

  const getShiftEntry = (date: string): ShiftEntry =>
    shiftEntries.find((entry) => entry.date === date) || { date, code: 'M' };

  const handleClockStart = (date: string, type: ClockType) => {
    const entry = getShiftEntry(date);
    if (type === 'in' && entry.checkInAt) {
      onNotify?.('บันทึกเวลาเข้าแล้ว ห้ามบันทึกซ้ำ', 'error');
      return;
    }
    if (type === 'out' && entry.checkOutAt) {
      onNotify?.('บันทึกเวลาออกแล้ว ห้ามบันทึกซ้ำ', 'error');
      return;
    }
    if (type === 'out' && !entry.checkInAt) {
      onNotify?.('ต้องบันทึกเวลาเข้าก่อนจึงจะบันทึกเวลาออกได้', 'error');
      return;
    }
    if (!navigator.geolocation) {
      onNotify?.('อุปกรณ์นี้ไม่รองรับ GPS', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPendingClock({
          date,
          type,
          gps: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          },
        });
        clockPhotoInputRef.current?.click();
      },
      (error) => onNotify?.(`ไม่สามารถอ่าน GPS: ${error.message}`, 'error'),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
    );
  };

  const handleClockPhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !pendingClock) return;
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 500,
      });
      const now = new Date().toISOString();
      setShiftEntries((current) => {
        const existing = current.find((entry) => entry.date === pendingClock.date);
        const base = existing || { date: pendingClock.date, code: 'M' as ShiftCode };
        const updated =
          pendingClock.type === 'in'
            ? {
                ...base,
                checkInAt: now,
                checkInGps: pendingClock.gps,
                checkInPhoto: compressed.dataUrl,
              }
            : {
                ...base,
                checkOutAt: now,
                checkOutGps: pendingClock.gps,
                checkOutPhoto: compressed.dataUrl,
              };
        return [...current.filter((entry) => entry.date !== pendingClock.date), updated];
      });
      onNotify?.(
        pendingClock.type === 'in' ? 'บันทึกเวลาเข้าพร้อม GPS/รูปแล้ว' : 'บันทึกเวลาออกพร้อม GPS/รูปแล้ว',
        'success'
      );
    } catch (error) {
      onNotify?.(error instanceof Error ? error.message : 'ไม่สามารถประมวลผลรูปถ่าย', 'error');
    } finally {
      setPendingClock(null);
    }
  };

  const handleAdminShiftEdit = (
    date: string,
    field: 'code' | 'checkInAt' | 'checkOutAt',
    value: string
  ) => {
    if (!adminReason.trim()) {
      onNotify?.('โหมด Admin ต้องกรอกเหตุผลก่อนแก้ไข', 'error');
      return;
    }
    const existing = getShiftEntry(date);
    const before = {
      date: existing.date,
      code: existing.code,
      checkInAt: existing.checkInAt,
      checkOutAt: existing.checkOutAt,
    };
    const normalizedValue =
      field === 'code'
        ? (value as ShiftCode)
        : value
          ? new Date(value).toISOString()
          : undefined;
    const updated: ShiftEntry = { ...existing, [field]: normalizedValue };
    const after = {
      date: updated.date,
      code: updated.code,
      checkInAt: updated.checkInAt,
      checkOutAt: updated.checkOutAt,
    };
    setShiftEntries((current) => [
      ...current.filter((entry) => entry.date !== date),
      updated,
    ]);
    setShiftAudits((current) => [
      {
        id: `${Date.now()}-${date}`,
        editedAt: new Date().toISOString(),
        reason: adminReason.trim(),
        before,
        after,
      },
      ...current,
    ]);
    setAdminReason('');
    onNotify?.('แก้ไขกะ/เวลาและบันทึกประวัติแล้ว', 'success');
  };

  const handlePmDayCycle = (id: string, day: number) => {
    setPmPlan((current) =>
      current.map((item) => {
        if (item.id !== id) return item;
        const currentStatus = item.days[day] || '';
        const nextIndex = (PM_DAY_STATUSES.indexOf(currentStatus) + 1) % PM_DAY_STATUSES.length;
        return { ...item, days: { ...item.days, [day]: PM_DAY_STATUSES[nextIndex] } };
      })
    );
  };

  const handlePmFrequency = (id: string, frequency: PmFrequency) => {
    setPmPlan((current) =>
      current.map((item) => (item.id === id ? { ...item, frequency } : item))
    );
  };

  return (
    <section className="space-y-4" aria-label="Technician OS">
      <div className="flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2">
        {([
          ['work', 'งานปัจจุบัน'],
          ['shift', 'ตารางกะ 15-15'],
          ['pm', 'แผน PM รายเดือน'],
        ] as Array<[TechnicianTab, string]>).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`min-h-[44px] shrink-0 rounded-xl px-4 text-sm font-bold ${
              activeTab === tab
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'work' && (
        <>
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
        </>
      )}

      {activeTab === 'shift' && (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#0B3D91]" />
              <h2 className="text-base font-bold text-slate-900">ตารางกะ 15-15</h2>
            </div>
            <button
              type="button"
              onClick={() => setAdminMode((current) => !current)}
              className={`min-h-[44px] rounded-xl px-4 text-sm font-bold ${
                adminMode ? 'bg-rose-600 text-white' : 'border border-slate-300 text-slate-700'
              }`}
            >
              {adminMode ? 'ออกโหมด Admin' : 'โหมด Admin'}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {SHIFT_CODES.map((code) => (
              <span key={code} className={`rounded-full px-3 py-1 text-xs font-bold ${SHIFT_CODE_STYLES[code]}`}>
                {code}
              </span>
            ))}
          </div>

          {adminMode && (
            <label className="mt-4 block text-xs font-bold text-slate-700">
              เหตุผลการแก้ไข (บังคับ)
              <input
                value={adminReason}
                onChange={(event) => setAdminReason(event.target.value)}
                placeholder="ระบุเหตุผลก่อนแก้กะหรือเวลา"
                className="mt-1 w-full rounded-xl border border-rose-300 px-3 py-2 text-sm"
              />
            </label>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="sticky left-0 bg-white py-2">วันที่</th>
                  <th>กะ</th>
                  <th>เวลาเข้า</th>
                  <th>เวลาออก</th>
                  <th>GPS / รูป</th>
                  <th>บันทึกกันโกง</th>
                </tr>
              </thead>
              <tbody>
                {shiftDates.map((date) => {
                  const entry = getShiftEntry(date);
                  return (
                    <tr key={date} className="border-b border-slate-100">
                      <td className="sticky left-0 bg-white py-2 font-semibold text-slate-800">{date}</td>
                      <td>
                        {adminMode ? (
                          <select
                            value={entry.code}
                            onChange={(event) => handleAdminShiftEdit(date, 'code', event.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          >
                            {SHIFT_CODES.map((code) => <option key={code}>{code}</option>)}
                          </select>
                        ) : (
                          <span className={`rounded-full px-2 py-1 font-bold ${SHIFT_CODE_STYLES[entry.code]}`}>
                            {entry.code}
                          </span>
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(entry.checkInAt)}
                            onChange={(event) => handleAdminShiftEdit(date, 'checkInAt', event.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          entry.checkInAt ? new Date(entry.checkInAt).toLocaleString('th-TH') : '-'
                        )}
                      </td>
                      <td>
                        {adminMode ? (
                          <input
                            type="datetime-local"
                            value={toDateTimeLocal(entry.checkOutAt)}
                            onChange={(event) => handleAdminShiftEdit(date, 'checkOutAt', event.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1"
                          />
                        ) : (
                          entry.checkOutAt ? new Date(entry.checkOutAt).toLocaleString('th-TH') : '-'
                        )}
                      </td>
                      <td>
                        {(entry.checkInGps || entry.checkOutGps) && (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <MapPin className="h-3.5 w-3.5" />
                            {entry.checkInGps ? 'เข้า' : ''}{entry.checkOutGps ? ' · ออก' : ''}
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={Boolean(entry.checkInAt)}
                            onClick={() => handleClockStart(date, 'in')}
                            className="rounded-lg bg-[#0B3D91] px-3 py-2 font-bold text-white disabled:bg-slate-300"
                          >
                            เข้า
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(entry.checkOutAt)}
                            onClick={() => handleClockStart(date, 'out')}
                            className="rounded-lg border border-[#0B3D91] px-3 py-2 font-bold text-[#0B3D91] disabled:border-slate-300 disabled:text-slate-300"
                          >
                            ออก
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <input
            ref={clockPhotoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => void handleClockPhoto(event)}
          />

          {shiftAudits.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-slate-900">ประวัติแก้ไข Admin (before/after)</h3>
              <div className="mt-2 space-y-2">
                {shiftAudits.slice(0, 10).map((audit) => (
                  <div key={audit.id} className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                    <p className="font-bold">{audit.reason}</p>
                    <p>{audit.before.date}: กะ {audit.before.code} / เข้า {audit.before.checkInAt || '-'} / ออก {audit.before.checkOutAt || '-'}</p>
                    <p>→ กะ {audit.after.code} / เข้า {audit.after.checkInAt || '-'} / ออก {audit.after.checkOutAt || '-'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      )}

      {activeTab === 'pm' && (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <TableProperties className="h-5 w-5 text-[#0B3D91]" />
            <h2 className="text-base font-bold text-slate-900">แผน PM รายเดือน</h2>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  {['Item', 'Equipment', 'Location', 'Code', 'Floor', 'Y/M/Q/S/A'].map((header, index) => (
                    <th
                      key={header}
                      className={`${index === 0 ? 'sticky left-0 z-10 bg-slate-50' : ''} border border-slate-200 px-3 py-2 text-left`}
                    >
                      {header}
                    </th>
                  ))}
                  {Array.from({ length: 31 }, (_, index) => (
                    <th key={index} className="min-w-[44px] border border-slate-200 px-2 py-2 text-center">{index + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pmPlan.map((item) => (
                  <tr key={item.id}>
                    <td className="sticky left-0 border border-slate-200 bg-white px-3 py-2">{item.item}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.equipment}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.location}</td>
                    <td className="border border-slate-200 px-3 py-2 font-mono">{item.code}</td>
                    <td className="border border-slate-200 px-3 py-2">{item.floor}</td>
                    <td className="border border-slate-200 px-2 py-2">
                      <select
                        value={item.frequency}
                        onChange={(event) => handlePmFrequency(item.id, event.target.value as PmFrequency)}
                        className="rounded-lg border border-slate-300 px-2 py-1"
                      >
                        {PM_FREQUENCIES.map((frequency) => <option key={frequency}>{frequency}</option>)}
                      </select>
                    </td>
                    {Array.from({ length: 31 }, (_, index) => {
                      const day = index + 1;
                      const status = item.days[day] || '';
                      return (
                        <td key={day} className="border border-slate-200 p-1 text-center">
                          <button
                            type="button"
                            onClick={() => handlePmDayCycle(item.id, day)}
                            className={`min-h-[36px] min-w-[36px] rounded-lg font-bold ${
                              status ? 'bg-[#0B3D91] text-white' : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            {status || '-'}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-slate-500">กดช่องรายวันเพื่อสลับสถานะ: ว่าง → Y → M → Q → S → A</p>
        </article>
      )}
    </section>
  );
}
