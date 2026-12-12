import React, { useState } from 'react';
import { Calculator, AlertTriangle } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { CalculationOutput } from '../utils/engineeringCalc';

type Discipline = 'electrical' | 'mechanical' | 'hvac';

interface FormulaDef {
  id: string;
  discipline: Discipline;
  name: string;
  description: string;
  fields: Array<{
    key: string;
    label: string;
    type: 'number' | 'select';
    defaultValue: string;
    unit?: string;
    options?: Array<{ value: string; label: string }>;
  }>;
}

const FORMULAS: FormulaDef[] = [
  {
    id: 'ohms_law',
    discipline: 'electrical',
    name: "Ohm's Law (V, I, R)",
    description: 'คำนวณแรงดัน กระแส ความต้านทาน และกำลังไฟฟ้าสูญเสีย',
    fields: [
      {
        key: 'solveFor',
        label: 'ตัวแปรที่ต้องการหา',
        type: 'select',
        defaultValue: 'I',
        options: [
          { value: 'V', label: 'หาแรงดันไฟฟ้า (V)' },
          { value: 'I', label: 'หากระแสไฟฟ้า (I)' },
          { value: 'R', label: 'หาความต้านทาน (R)' },
        ],
      },
      { key: 'voltage', label: 'แรงดันไฟฟ้า (V)', type: 'number', defaultValue: '220', unit: 'V' },
      { key: 'current', label: 'กระแสไฟฟ้า (I)', type: 'number', defaultValue: '10', unit: 'A' },
      { key: 'resistance', label: 'ความต้านทาน (R)', type: 'number', defaultValue: '22', unit: 'Ω' },
    ],
  },
  {
    id: 'power_phase',
    discipline: 'electrical',
    name: 'Power Calculation (1-Phase / 3-Phase)',
    description: 'คำนวณ Active Power (kW), Apparent Power (kVA) และ Reactive Power (kVAR)',
    fields: [
      {
        key: 'phase',
        label: 'ระบบไฟฟ้า',
        type: 'select',
        defaultValue: 'three',
        options: [
          { value: 'single', label: '1 เฟส (Single Phase)' },
          { value: 'three', label: '3 เฟส (Three Phase)' },
        ],
      },
      { key: 'voltage', label: 'แรงดันไฟฟ้า (V)', type: 'number', defaultValue: '380', unit: 'V' },
      { key: 'current', label: 'กระแสไฟฟ้า (I)', type: 'number', defaultValue: '25', unit: 'A' },
      { key: 'powerFactor', label: 'Power Factor (cos φ)', type: 'number', defaultValue: '0.85' },
    ],
  },
  {
    id: 'current_from_power',
    discipline: 'electrical',
    name: 'Full Load Current (FLA)',
    description: 'คำนวณกระแสไฟฟ้าจากกำลังมอเตอร์/โหลด (kW) และพิกัดเบรกเกอร์เบื้องต้น',
    fields: [
      {
        key: 'phase',
        label: 'ระบบไฟฟ้า',
        type: 'select',
        defaultValue: 'three',
        options: [
          { value: 'single', label: '1 เฟส (Single Phase)' },
          { value: 'three', label: '3 เฟส (Three Phase)' },
        ],
      },
      { key: 'powerKw', label: 'กำลังไฟฟ้า (P)', type: 'number', defaultValue: '15', unit: 'kW' },
      { key: 'voltage', label: 'แรงดันไฟฟ้า (V)', type: 'number', defaultValue: '380', unit: 'V' },
      { key: 'powerFactor', label: 'Power Factor', type: 'number', defaultValue: '0.85' },
      { key: 'efficiency', label: 'ประสิทธิภาพเครื่องจักร (η)', type: 'number', defaultValue: '0.9' },
    ],
  },
  {
    id: 'voltage_drop',
    discipline: 'electrical',
    name: 'Voltage Drop (แรงดันตกในสาย)',
    description: 'คำนวณแรงดันตกและเปอร์เซ็นต์แรงดันตกตามขนาดสายและความยาว',
    fields: [
      {
        key: 'phase',
        label: 'ระบบไฟฟ้า',
        type: 'select',
        defaultValue: 'three',
        options: [
          { value: 'single', label: '1 เฟส (Single Phase)' },
          { value: 'three', label: '3 เฟส (Three Phase)' },
        ],
      },
      {
        key: 'conductor',
        label: 'ชนิดตัวนำ',
        type: 'select',
        defaultValue: 'copper',
        options: [
          { value: 'copper', label: 'ทองแดง (Copper)' },
          { value: 'aluminum', label: 'อลูมิเนียม (Aluminum)' },
        ],
      },
      { key: 'voltage', label: 'แรงดันต้นทาง (V)', type: 'number', defaultValue: '380', unit: 'V' },
      { key: 'current', label: 'กระแสโหลด (I)', type: 'number', defaultValue: '40', unit: 'A' },
      { key: 'lengthMeters', label: 'ความยาวสายทางเดียว (L)', type: 'number', defaultValue: '65', unit: 'm' },
      { key: 'crossSectionMm2', label: 'ขนาดหน้าตัดสาย (A)', type: 'number', defaultValue: '10', unit: 'mm²' },
    ],
  },
  {
    id: 'pf_correction',
    discipline: 'electrical',
    name: 'Power Factor Correction (kVAR)',
    description: 'คำนวณขนาด Capacitor Bank เพื่อปรับปรุง Power Factor',
    fields: [
      { key: 'activePowerKw', label: 'กำลังไฟฟ้าจริง (P)', type: 'number', defaultValue: '100', unit: 'kW' },
      { key: 'currentPf', label: 'PF ปัจจุบัน', type: 'number', defaultValue: '0.78' },
      { key: 'targetPf', label: 'PF เป้าหมาย', type: 'number', defaultValue: '0.95' },
    ],
  },
  {
    id: 'mechanical_torque_power',
    discipline: 'mechanical',
    name: 'Torque & Mechanical Power',
    description: 'คำนวณแรงบิด (N·m) หรือกำลังกล (kW / HP) จากความเร็วรอบ RPM',
    fields: [
      {
        key: 'mode',
        label: 'โหมดคำนวณ',
        type: 'select',
        defaultValue: 'torque_from_power',
        options: [
          { value: 'torque_from_power', label: 'หาแรงบิด (T) จากกำลัง (kW)' },
          { value: 'power_from_torque', label: 'หากำลัง (kW) จากแรงบิด (N·m)' },
        ],
      },
      { key: 'powerKw', label: 'กำลังกล (P)', type: 'number', defaultValue: '7.5', unit: 'kW' },
      { key: 'torqueNm', label: 'แรงบิด (T)', type: 'number', defaultValue: '50', unit: 'N·m' },
      { key: 'rpm', label: 'ความเร็วรอบ (RPM)', type: 'number', defaultValue: '1450', unit: 'RPM' },
    ],
  },
  {
    id: 'motor_rpm',
    discipline: 'mechanical',
    name: 'Motor Synchronous & Rotor RPM',
    description: 'คำนวณความเร็วซิงโครนัสและความเร็วรอบจริงของมอเตอร์เหนี่ยวนำ',
    fields: [
      { key: 'frequencyHz', label: 'ความถี่ไฟฟ้า (f)', type: 'number', defaultValue: '50', unit: 'Hz' },
      { key: 'poles', label: 'จำนวนขั้ว (Poles)', type: 'number', defaultValue: '4' },
      { key: 'slipPercent', label: 'Slip (%)', type: 'number', defaultValue: '3', unit: '%' },
    ],
  },
  {
    id: 'pressure_force',
    discipline: 'mechanical',
    name: 'Pressure (P = F / A)',
    description: 'คำนวณความดันจากแรงกระทำและพื้นที่หน้าตัดกระบอกสูบ/ท่อ',
    fields: [
      { key: 'forceNewtons', label: 'แรงกระทำ (F)', type: 'number', defaultValue: '12000', unit: 'N' },
      { key: 'areaCm2', label: 'พื้นที่หน้าตัด (A)', type: 'number', defaultValue: '20', unit: 'cm²' },
    ],
  },
  {
    id: 'flow_rate',
    discipline: 'mechanical',
    name: 'Pipe Flow Rate (Q = A × v)',
    description: 'คำนวณอัตราการไหลในท่อ (m³/h, L/min, GPM)',
    fields: [
      { key: 'pipeDiameterMm', label: 'เส้นผ่านศูนย์กลางภายในท่อ (ID)', type: 'number', defaultValue: '50', unit: 'mm' },
      { key: 'velocityMs', label: 'ความเร็วการไหล (v)', type: 'number', defaultValue: '1.8', unit: 'm/s' },
    ],
  },
  {
    id: 'temp_conversion',
    discipline: 'hvac',
    name: 'Temperature Conversion (°C / °F / K)',
    description: 'แปลงหน่วยอุณหภูมิพร้อมตรวจขอบเขตศูนย์สัมบูรณ์',
    fields: [
      {
        key: 'fromUnit',
        label: 'หน่วยต้นทาง',
        type: 'select',
        defaultValue: 'C',
        options: [
          { value: 'C', label: 'องศาเซลเซียส (°C)' },
          { value: 'F', label: 'องศาฟาเรนไฮต์ (°F)' },
          { value: 'K', label: 'เคลวิน (K)' },
        ],
      },
      { key: 'value', label: 'ค่าอุณหภูมิ', type: 'number', defaultValue: '25' },
    ],
  },
  {
    id: 'pressure_conversion',
    discipline: 'hvac',
    name: 'Pressure Conversion (bar / psi / kPa / MPa)',
    description: 'แปลงหน่วยความดันสารทำความเย็นและระบบท่อ',
    fields: [
      {
        key: 'fromUnit',
        label: 'หน่วยต้นทาง',
        type: 'select',
        defaultValue: 'psi',
        options: [
          { value: 'psi', label: 'psi' },
          { value: 'bar', label: 'bar' },
          { value: 'kPa', label: 'kPa' },
          { value: 'MPa', label: 'MPa' },
        ],
      },
      { key: 'value', label: 'ค่าความดัน', type: 'number', defaultValue: '120' },
    ],
  },
  {
    id: 'superheat_subcooling',
    discipline: 'hvac',
    name: 'Superheat & Subcooling',
    description: 'คำนวณค่า Superheat / Subcooling สำหรับตรวจสอบระบบปรับอากาศและ Chiller',
    fields: [
      {
        key: 'mode',
        label: 'ประเภทการตรวจวัด',
        type: 'select',
        defaultValue: 'superheat',
        options: [
          { value: 'superheat', label: 'Superheat (ด้าน Suction)' },
          { value: 'subcooling', label: 'Subcooling (ด้าน Liquid Line)' },
        ],
      },
      { key: 'measuredTempC', label: 'อุณหภูมิผิวท่อที่วัดได้', type: 'number', defaultValue: '12.5', unit: '°C' },
      { key: 'saturationTempC', label: 'อุณหภูมิอิ่มตัวจากเกจ (Saturation Temp)', type: 'number', defaultValue: '6.0', unit: '°C' },
    ],
  },
  {
    id: 'cooling_capacity',
    discipline: 'hvac',
    name: 'Chilled Water Cooling Capacity',
    description: 'คำนวณขนาดทำความเย็นเป็น kW, BTU/hr และ Refrigeration Tons (TR)',
    fields: [
      { key: 'waterFlowLpm', label: 'อัตราการไหลน้ำเย็น', type: 'number', defaultValue: '120', unit: 'L/min' },
      { key: 'tempInC', label: 'อุณหภูมิน้ำเข้า (Return)', type: 'number', defaultValue: '12', unit: '°C' },
      { key: 'tempOutC', label: 'อุณหภูมิน้ำออก (Supply)', type: 'number', defaultValue: '7', unit: '°C' },
    ],
  },
];

export function CalculatorView() {
  const [discipline, setDiscipline] = useState<Discipline>('electrical');
  const [selectedId, setSelectedId] = useState<string>('power_phase');
  const [values, setValues] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    FORMULAS.forEach((f) =>
      f.fields.forEach((fld) => {
        init[`${f.id}.${fld.key}`] = fld.defaultValue;
      })
    );
    return init;
  });
  const [calculating, setCalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<CalculationOutput | null>(null);

  const disciplineFormulas = FORMULAS.filter((f) => f.discipline === discipline);
  const activeFormula = FORMULAS.find((f) => f.id === selectedId) || disciplineFormulas[0];

  const handleDisciplineChange = (next: Discipline) => {
    setDiscipline(next);
    const first = FORMULAS.find((f) => f.discipline === next);
    if (first) setSelectedId(first.id);
    setOutput(null);
    setError(null);
  };

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCalculating(true);
    setError(null);
    try {
      const params: Record<string, unknown> = {};
      for (const fld of activeFormula.fields) {
        const raw = values[`${activeFormula.id}.${fld.key}`];
        if (fld.type === 'number') {
          if (raw === '' || raw === undefined) {
            params[fld.key] = undefined;
          } else {
            params[fld.key] = Number(raw);
          }
        } else {
          params[fld.key] = raw;
        }
      }
      const res = await apiClient.calculate(activeFormula.id, params);
      setOutput(res.result);
    } catch (err) {
      setOutput(null);
      setError(err instanceof Error ? err.message : 'คำนวณไม่สำเร็จ');
    } finally {
      setCalculating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Engineering Calculator</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            คำนวณด้วยฟังก์ชันคณิตศาสตร์จริงผ่าน Backend API (/api/v1/calculate) แสดงสูตร ค่าแทน ผลลัพธ์ และตรวจสอบขอบเขตความสมเหตุสมผล
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          {(
            [
              { id: 'electrical', label: 'Electrical' },
              { id: 'mechanical', label: 'Mechanical' },
              { id: 'hvac', label: 'HVAC' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleDisciplineChange(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                discipline === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Formula Selector */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
          {disciplineFormulas.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setSelectedId(f.id);
                setOutput(null);
                setError(null);
              }}
              className={`w-full text-left px-3.5 py-3 rounded-lg transition-colors ${
                activeFormula.id === f.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-800 hover:bg-slate-100'
              }`}
            >
              <p className="text-sm font-medium">{f.name}</p>
              <p
                className={`text-xs mt-0.5 ${
                  activeFormula.id === f.id ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {f.description}
              </p>
            </button>
          ))}
        </div>

        {/* Inputs & Results */}
        <div className="lg:col-span-2 space-y-5">
          <form onSubmit={handleCalculate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900">{activeFormula.name}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{activeFormula.description}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {activeFormula.fields.map((fld) => {
                const key = `${activeFormula.id}.${fld.key}`;
                return (
                  <div key={fld.key}>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      {fld.label} {fld.unit ? `(${fld.unit})` : ''}
                    </label>
                    {fld.type === 'select' ? (
                      <select
                        value={values[key] || ''}
                        onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {fld.options?.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        step="any"
                        value={values[key] ?? ''}
                        onChange={(e) => setValues((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            {error && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">{error}</div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={calculating}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
              >
                <Calculator className="w-4 h-4" />
                {calculating ? 'กำลังคำนวณ...' : 'คำนวณผลลัพธ์'}
              </button>
            </div>
          </form>

          {output && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-medium">สูตรคำนวณที่ใช้ (Formula)</p>
                  <p className="mt-1 font-mono text-slate-900 text-sm">{output.formula}</p>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500 font-medium">การแทนค่าตัวแปร (Substitution)</p>
                  <p className="mt-1 font-mono text-slate-900 text-sm">{output.substitutedValues}</p>
                </div>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {output.results.map((r, i) => (
                  <div key={i} className="px-4 py-3 flex items-center justify-between gap-4">
                    <span className="text-sm text-slate-700">{r.label}</span>
                    <span className="text-base font-semibold font-mono tabular-nums text-slate-900">
                      {(Number(r.value) || 0).toLocaleString('en-US', { maximumFractionDigits: 4 })}{' '}
                      <span className="text-xs font-normal text-slate-500">{r.unit}</span>
                    </span>
                  </div>
                ))}
              </div>

              {output.warnings.length > 0 && (
                <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 space-y-1">
                  <p className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    ข้อควรระวังทางวิศวกรรม
                  </p>
                  <ul className="list-disc pl-5 text-xs text-amber-900 space-y-1">
                    {output.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {output.notes && <p className="text-xs text-slate-600">{output.notes}</p>}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
