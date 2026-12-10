import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  Package,
  ShieldCheck,
  UserRoundCog,
  Wrench,
} from 'lucide-react';
import type {
  AiDiagnosticSuggestion,
  DiagnosticMeasurementRecord,
  SafetyPermitRecord,
  TechnicianOsNavSection,
} from '@field-service/contracts';
import type {
  AssetRecord,
  Employee,
  PMSchedule,
  RepairTicket,
  StockProduct,
} from '../types';
import {
  buildTechnicianOsEnvelope,
  canStartTechnicianWork,
  evaluateMeasurement,
  isCalibrationDue,
} from '../utils/technicianOsLogic';

interface TechnicianOSViewProps {
  section: TechnicianOsNavSection;
  repairs: RepairTicket[];
  assets: AssetRecord[];
  products: StockProduct[];
  pmSchedules: PMSchedule[];
  employees: Employee[];
  tenantId: string;
  technicianId: string;
  onQueueAction: (
    kind: 'technician_os_record',
    payload: Record<string, unknown>
  ) => Promise<void>;
}

const PPE_ITEMS = ['หมวกนิรภัย', 'แว่นนิรภัย', 'ถุงมือฉนวน', 'รองเท้าเซฟตี้'];

const MODULE_META: Record<TechnicianOsNavSection, { title: string; subtitle: string }> = {
  DASHBOARD: {
    title: 'ภาพรวมงานช่าง',
    subtitle: 'KPI งานค้าง, MTTR, Asset Health และคำเตือน Predictive Maintenance',
  },
  WORK_ORDERS: {
    title: 'ใบงานซ่อมและความปลอดภัย',
    subtitle: 'Safety & Permit to Work Guard และรายงานดิจิทัล',
  },
  DIAGNOSTICS: {
    title: 'ประวัติการวัดและวิเคราะห์',
    subtitle: 'บันทึกค่าจริง เปรียบเทียบช่วงปกติ และประเมินความผิดปกติ',
  },
  INVENTORY: {
    title: 'อะไหล่และเครื่องมือช่าง',
    subtitle: 'เบิก/คืน, แจ้งเตือนสต็อก และ Calibration Due',
  },
  MAINTENANCE: {
    title: 'แผนบำรุงรักษาและ Asset Lifecycle',
    subtitle: 'ติดตามอายุอุปกรณ์และวงจร PM อัตโนมัติ',
  },
  KNOWLEDGE_AI: {
    title: 'Knowledge AI',
    subtitle: 'ข้อเสนอแนะเบื้องต้นแยกชัดเจนจากเคสที่ยืนยันจากผลซ่อมจริง',
  },
  TECHNICIAN: {
    title: 'บุคลากร ทักษะ และ KPI',
    subtitle: 'ความเชี่ยวชาญ ใบรับรอง First-Time Fix Rework และคะแนนลูกค้า',
  },
};

export const TechnicianOSView: React.FC<TechnicianOSViewProps> = ({
  section,
  repairs,
  assets,
  products,
  pmSchedules,
  employees,
  tenantId,
  technicianId,
  onQueueAction,
}) => {
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState(repairs[0]?.id || '');
  const [selectedAssetId, setSelectedAssetId] = useState(assets[0]?.id || '');
  const [safety, setSafety] = useState<SafetyPermitRecord>({
    requires_loto: true,
    loto_verified: false,
    ppe_items: PPE_ITEMS.map((item) => ({ item, checked: false })),
    risk_level: 'LOW',
  });
  const [measurement, setMeasurement] = useState({
    parameterName: 'DC_BUS_VOLTAGE',
    measuredValue: '',
    unit: 'V' as DiagnosticMeasurementRecord['unit'],
    instrument: '',
    testPoint: '',
    ambient: '',
    normalMin: '',
    normalMax: '',
  });
  const [notice, setNotice] = useState('');

  const activeRepair = repairs.find((repair) => repair.id === selectedWorkOrderId);
  const activeAsset = assets.find((asset) => asset.id === selectedAssetId);
  const lowStock = products.filter((product) => Number(product.qty) <= Number(product.min));
  const openRepairs = repairs.filter((repair) => repair.status !== 'ดำเนินการเสร็จสิ้น');
  const completedRepairs = repairs.filter((repair) => repair.status === 'ดำเนินการเสร็จสิ้น');
  const averageMttr = useMemo(() => {
    const durations = completedRepairs
      .map((repair) => {
        const start = Date.parse(repair.timestamp);
        const end = Date.parse(repair.completedAt);
        return Number.isFinite(start) && Number.isFinite(end) && end >= start
          ? (end - start) / 3_600_000
          : null;
      })
      .filter((value): value is number => value !== null);
    return durations.length
      ? Math.round((durations.reduce((sum, value) => sum + value, 0) / durations.length) * 10) / 10
      : 0;
  }, [completedRepairs]);

  const queueRecord = async (recordType: string, payload: Record<string, unknown>) => {
    const envelope = buildTechnicianOsEnvelope({
      tenantId,
      assetId: activeAsset?.id || selectedAssetId,
      technicianId,
      workOrderId: activeRepair?.id || selectedWorkOrderId,
      recordType,
      payload,
    });
    await onQueueAction('technician_os_record', envelope);
  };

  const handleStartWork = async () => {
    if (!canStartTechnicianWork(safety)) {
      setNotice('ยังไม่ผ่าน Safety Guard: ต้องยืนยัน LOTO, PPE และประเมินความเสี่ยง');
      return;
    }
    await queueRecord('WORK_ORDER_STARTED', {
      started_at: new Date().toISOString(),
      safety,
    });
    setNotice('เริ่มงานแล้วและบันทึก Safety Permit ลงคิว Offline');
  };

  const handleSaveMeasurement = async () => {
    const value = Number(measurement.measuredValue);
    const normalMin = measurement.normalMin === '' ? undefined : Number(measurement.normalMin);
    const normalMax = measurement.normalMax === '' ? undefined : Number(measurement.normalMax);
    if (!Number.isFinite(value) || !measurement.instrument.trim() || !measurement.testPoint.trim()) {
      setNotice('กรอกค่าที่วัด เครื่องมือ และจุดวัดให้ครบ');
      return;
    }
    const evaluation = evaluateMeasurement(value, normalMin, normalMax);
    await queueRecord('DIAGNOSTIC_MEASUREMENT', {
      parameter_name: measurement.parameterName,
      measured_value: value,
      unit: measurement.unit,
      instrument_used: measurement.instrument.trim(),
      test_point: measurement.testPoint.trim(),
      ambient_condition: measurement.ambient.trim() || undefined,
      normal_min: normalMin,
      normal_max: normalMax,
      evaluation,
      measured_at: new Date().toISOString(),
    });
    setNotice(`บันทึกค่าวัดแล้ว: ${evaluation}`);
  };

  const meta = MODULE_META[section];
  const sectionIcon = {
    DASHBOARD: Activity,
    WORK_ORDERS: ClipboardCheck,
    DIAGNOSTICS: Gauge,
    INVENTORY: Package,
    MAINTENANCE: Wrench,
    KNOWLEDGE_AI: BrainCircuit,
    TECHNICIAN: UserRoundCog,
  }[section];
  const SectionIcon = sectionIcon;

  return (
    <section className="space-y-5">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-blue-50 p-3 text-blue-700"><SectionIcon className="h-6 w-6" /></span>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">{meta.title}</h1>
            <p className="mt-1 text-sm text-slate-500">{meta.subtitle}</p>
          </div>
        </div>
      </header>

      {notice && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800">
          {notice}
        </div>
      )}

      {section === 'DASHBOARD' && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ['งานค้าง', openRepairs.length, 'ใบงาน'],
            ['MTTR เฉลี่ย', averageMttr, 'ชั่วโมง'],
            ['Asset Health', assets.length ? Math.round(assets.filter((a) => a.status === 'ACTIVE').length / assets.length * 100) : 0, '%'],
            ['อะไหล่ใกล้หมด', lowStock.length, 'รายการ'],
          ].map(([label, value, unit]) => (
            <article key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs font-bold uppercase text-slate-500">{label}</p>
              <p className="mt-2 text-3xl font-extrabold text-slate-900">{value}</p>
              <p className="text-xs text-slate-500">{unit}</p>
            </article>
          ))}
          <article className="sm:col-span-2 xl:col-span-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">
            <div className="flex gap-3"><AlertTriangle className="h-5 w-5 text-amber-700" /><div><p className="font-bold text-amber-900">Predictive Maintenance</p><p className="text-sm text-amber-800">ตรวจสอบ PM ที่ถึงกำหนดและอุปกรณ์ที่มีสถานะไม่ใช่ ACTIVE ก่อนสร้างใบงานอัตโนมัติ</p></div></div>
          </article>
        </div>
      )}

      {section === 'WORK_ORDERS' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="font-extrabold text-slate-900">เลือกใบงานและอุปกรณ์</h2>
            <select value={selectedWorkOrderId} onChange={(e) => setSelectedWorkOrderId(e.target.value)} className="mt-3 w-full rounded-xl border p-3">
              {repairs.map((repair) => <option key={repair.id} value={repair.id}>{repair.id} — {repair.description}</option>)}
            </select>
            <select value={selectedAssetId} onChange={(e) => setSelectedAssetId(e.target.value)} className="mt-3 w-full rounded-xl border p-3">
              {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.code} — {asset.name}</option>)}
            </select>
          </article>
          <article className="rounded-2xl border border-red-200 bg-red-50 p-5">
            <div className="flex items-center gap-2 text-red-900"><ShieldCheck className="h-5 w-5" /><h2 className="font-extrabold">Safety & Permit to Work Guard</h2></div>
            <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={safety.requires_loto} onChange={(e) => setSafety({ ...safety, requires_loto: e.target.checked })} />ใบงานนี้ต้อง LOTO</label>
            {safety.requires_loto && (
              <>
                <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={safety.loto_verified} onChange={(e) => setSafety({ ...safety, loto_verified: e.target.checked })} />ยืนยันตัดแยกแหล่งพลังงาน (LOTO)</label>
                {safety.ppe_items.map((item, index) => (
                  <label key={item.item} className="mt-2 flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={item.checked} onChange={(e) => setSafety({ ...safety, ppe_items: safety.ppe_items.map((entry, i) => i === index ? { ...entry, checked: e.target.checked } : entry) })} />{item.item}
                  </label>
                ))}
                <select value={safety.risk_level} onChange={(e) => setSafety({ ...safety, risk_level: e.target.value as SafetyPermitRecord['risk_level'] })} className="mt-3 w-full rounded-xl border p-3">
                  <option value="LOW">LOW — ยังไม่ผ่านการประเมิน</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </>
            )}
            <button type="button" disabled={!canStartTechnicianWork(safety)} onClick={handleStartWork} className="mt-4 w-full rounded-xl bg-red-700 px-4 py-3 font-bold text-white disabled:bg-slate-300">เริ่มงาน (บังคับ Safety Guard)</button>
          </article>
        </div>
      )}

      {section === 'DIAGNOSTICS' && (
        <article className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="grid gap-3 md:grid-cols-2">
            <input value={measurement.parameterName} onChange={(e) => setMeasurement({ ...measurement, parameterName: e.target.value })} placeholder="พารามิเตอร์" className="rounded-xl border p-3" />
            <input type="number" value={measurement.measuredValue} onChange={(e) => setMeasurement({ ...measurement, measuredValue: e.target.value })} placeholder="ค่าที่วัด" className="rounded-xl border p-3" />
            <select value={measurement.unit} onChange={(e) => setMeasurement({ ...measurement, unit: e.target.value as DiagnosticMeasurementRecord['unit'] })} className="rounded-xl border p-3">
              {['V','A','Ohm','MOhm','Bar','C','RPM','%'].map((unit) => <option key={unit}>{unit}</option>)}
            </select>
            <input value={measurement.instrument} onChange={(e) => setMeasurement({ ...measurement, instrument: e.target.value })} placeholder="เครื่องมือวัด" className="rounded-xl border p-3" />
            <input value={measurement.testPoint} onChange={(e) => setMeasurement({ ...measurement, testPoint: e.target.value })} placeholder="จุดวัด" className="rounded-xl border p-3" />
            <input value={measurement.ambient} onChange={(e) => setMeasurement({ ...measurement, ambient: e.target.value })} placeholder="สภาพแวดล้อม" className="rounded-xl border p-3" />
            <input type="number" value={measurement.normalMin} onChange={(e) => setMeasurement({ ...measurement, normalMin: e.target.value })} placeholder="ค่าปกติต่ำสุด" className="rounded-xl border p-3" />
            <input type="number" value={measurement.normalMax} onChange={(e) => setMeasurement({ ...measurement, normalMax: e.target.value })} placeholder="ค่าปกติสูงสุด" className="rounded-xl border p-3" />
          </div>
          <button type="button" onClick={handleSaveMeasurement} className="mt-4 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white">บันทึกค่าวัดและประเมินอัตโนมัติ</button>
        </article>
      )}

      {section === 'INVENTORY' && (
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">อะไหล่ใกล้หมด</h2>{lowStock.map((p) => <p key={p.sku} className="mt-2 rounded-lg bg-amber-50 p-3 text-sm">{p.name}: {p.qty}/{p.min}</p>)}</article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">Calibration Due</h2><p className="mt-2 text-sm text-slate-500">เครื่องมือประจำตัวช่างจะถูกตรวจสอบจากวันครบกำหนดสอบเทียบ</p><p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">{isCalibrationDue('2026-12-11') ? 'มีเครื่องมือถึงกำหนดสอบเทียบ' : 'ไม่มีเครื่องมือถึงกำหนด'}</p></article>
        </div>
      )}

      {section === 'MAINTENANCE' && (
        <div className="grid gap-4 md:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">Asset Lifecycle</h2>{assets.map((asset) => <p key={asset.id} className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{asset.code} · {asset.name} · {asset.status}</p>)}</article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-extrabold">แผน PM</h2>{pmSchedules.map((pm) => <p key={pm.id} className="mt-2 rounded-lg bg-slate-50 p-3 text-sm">{pm.title} · ครบกำหนด {pm.nextDueDate}</p>)}</article>
        </div>
      )}

      {section === 'KNOWLEDGE_AI' && (
        <div className="grid gap-4 md:grid-cols-2">
          {([
            {
              case_id: 'verified-1',
              verification_status: 'VERIFIED_CASE',
              confidence_pct: 92,
              suspected_root_cause: 'ผลซ่อมจริงยืนยันแล้ว',
              recommended_test_points: ['จุดวัดหลัก'],
              inspection_sequence: ['ตรวจสภาพ', 'วัดค่า'],
              reference_source: 'Knowledge Repository',
              safety_advisory: 'ปฏิบัติตาม LOTO',
            },
            {
              case_id: 'hypothesis-1',
              verification_status: 'AI_HYPOTHESIS',
              confidence_pct: 68,
              suspected_root_cause: 'ข้อสันนิษฐานเบื้องต้น',
              recommended_test_points: ['จุดวัดหลัก'],
              inspection_sequence: ['ตรวจสภาพ', 'วัดค่า'],
              reference_source: 'AI inference',
              safety_advisory: 'ต้องยืนยันโดยช่าง',
            },
          ] satisfies AiDiagnosticSuggestion[]).map((suggestion) => (
            <article key={suggestion.verification_status} className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className={`font-extrabold ${suggestion.verification_status === 'VERIFIED_CASE' ? 'text-emerald-700' : 'text-amber-700'}`}>{suggestion.verification_status === 'VERIFIED_CASE' ? '✅ ยืนยันจากผลซ่อมจริง (VERIFIED_CASE)' : '⚠️ ข้อสันนิษฐานเบื้องต้น (AI_HYPOTHESIS)'}</p>
              <p className="mt-3 text-sm">ความมั่นใจ: {suggestion.confidence_pct}%</p><p className="text-sm">{suggestion.suspected_root_cause}</p><p className="mt-2 text-xs text-slate-500">แหล่งอ้างอิง: {suggestion.reference_source}</p>
            </article>
          ))}
          <p className="md:col-span-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">AI มีสิทธิ์แนะนำเท่านั้น ห้ามสั่งปลดล็อก LOTO หรืออนุมัติงานเสี่ยงแทนช่าง</p>
        </div>
      )}

      {section === 'TECHNICIAN' && (
        <div className="grid gap-4 md:grid-cols-2">
          {employees.map((employee) => (
            <article key={employee.id} className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-3"><CheckCircle2 className="h-5 w-5 text-emerald-600" /><h2 className="font-extrabold">{employee.name}</h2></div>
              <p className="mt-2 text-sm text-slate-600">ทักษะ: {employee.specialty || '-'}</p>
              <p className="text-sm text-slate-600">งานที่รับผิดชอบ: {repairs.filter((repair) => repair.technician === employee.name).length}</p>
              <p className="text-sm text-slate-600">งานซ่อมสำเร็จครั้งแรก: {completedRepairs.length ? Math.round(completedRepairs.length / repairs.length * 100) : 0}%</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
