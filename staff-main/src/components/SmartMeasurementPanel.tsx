import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Camera,
  CheckCircle2,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import {
  evaluateEngineeringMeasurement,
  type EngineeringMeasurementEntry,
  type MeasurementGroupId,
  type MeasurementPhase,
  type MeasurementUnit,
} from '@field-service/contracts/technician-os-phase52';
import {
  createCoreDataAdapter,
  type AuditActor,
} from '../services/coreDataAdapter';
import { compressImageFile } from '../utils/imageCompressor';
import {
  ENGINEERING_MEASUREMENT_TEMPLATES,
  getSeverityBadgeMeta,
  getTemplatesByGroup,
  MEASUREMENT_GROUPS,
} from '../utils/engineeringMeasurement';
import { AssetDegradationTrendSvg } from './AssetDegradationTrendSvg';

interface SmartMeasurementPanelProps {
  authToken?: string;
  jobId?: string;
  assetId: string;
  assetName?: string;
  actor: AuditActor;
  onAssetIdChange?: (nextAssetId: string) => void;
  onMeasurementSaved?: (entry: EngineeringMeasurementEntry) => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
  compact?: boolean;
}

const UNIT_LIST: readonly MeasurementUnit[] = [
  'V',
  'A',
  'Ohm',
  'MOhm',
  'C',
  'Bar',
  'PSI',
  'mm/s',
  'State',
  '%',
] as const;

export const SmartMeasurementPanel: React.FC<SmartMeasurementPanelProps> = ({
  authToken = '',
  jobId = 'STANDALONE',
  assetId,
  assetName,
  actor,
  onAssetIdChange,
  onMeasurementSaved,
  onNotify,
  compact = false,
}) => {
  const coreAdapter = useMemo(
    () => createCoreDataAdapter({ authToken }),
    [authToken]
  );

  const [group, setGroup] = useState<MeasurementGroupId>('ELECTRICAL');
  const groupTemplates = useMemo(() => getTemplatesByGroup(group), [group]);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].id
  );
  const [phase, setPhase] = useState<MeasurementPhase>('BEFORE_REPAIR');
  const [localAssetId, setLocalAssetId] = useState(assetId);
  const [parameterKey, setParameterKey] = useState(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].parameterKey
  );
  const [parameterLabel, setParameterLabel] = useState(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].parameterLabelTh
  );
  const [measuredValueText, setMeasuredValueText] = useState('');
  const [unit, setUnit] = useState<MeasurementUnit>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].unit
  );
  const [normalMin, setNormalMin] = useState(
    String(ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.normalMin)
  );
  const [normalMax, setNormalMax] = useState(
    String(ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.normalMax)
  );
  const [warningMin, setWarningMin] = useState<number | undefined>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.warningMin
  );
  const [warningMax, setWarningMax] = useState<number | undefined>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.warningMax
  );
  const [criticalMin, setCriticalMin] = useState<number | undefined>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.criticalMin
  );
  const [criticalMax, setCriticalMax] = useState<number | undefined>(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].threshold.criticalMax
  );
  const [instrumentNameCode, setInstrumentNameCode] = useState(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].defaultInstrument
  );
  const [testPoint, setTestPoint] = useState(
    ENGINEERING_MEASUREMENT_TEMPLATES[0].defaultTestPoint
  );
  const [preliminaryRootCause, setPreliminaryRootCause] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [entries, setEntries] = useState<EngineeringMeasurementEntry[]>([]);
  const [chartParamKey, setChartParamKey] = useState<string>('');

  useEffect(() => {
    setLocalAssetId(assetId);
  }, [assetId]);

  const effectiveAssetId = (onAssetIdChange ? assetId : localAssetId).trim();

  // Load persisted measurements for current asset via CoreDataAdapter
  useEffect(() => {
    let active = true;
    void coreAdapter
      .listEngineeringMeasurements({
        assetId: effectiveAssetId || undefined,
        limit: 120,
      })
      .then((res) => {
        if (active) setEntries(res.entries);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coreAdapter, effectiveAssetId]);

  const applyTemplate = (templateId: string) => {
    const tpl = ENGINEERING_MEASUREMENT_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setSelectedTemplateId(tpl.id);
    setGroup(tpl.group);
    setParameterKey(tpl.parameterKey);
    setParameterLabel(tpl.parameterLabelTh);
    setUnit(tpl.unit);
    setNormalMin(String(tpl.threshold.normalMin));
    setNormalMax(String(tpl.threshold.normalMax));
    setWarningMin(tpl.threshold.warningMin);
    setWarningMax(tpl.threshold.warningMax);
    setCriticalMin(tpl.threshold.criticalMin);
    setCriticalMax(tpl.threshold.criticalMax);
    setInstrumentNameCode(tpl.defaultInstrument);
    setTestPoint(tpl.defaultTestPoint);
    setChartParamKey(tpl.parameterKey);
    setErrorMsg(null);
  };

  const handleGroupChange = (nextGroup: MeasurementGroupId) => {
    setGroup(nextGroup);
    const first = getTemplatesByGroup(nextGroup)[0];
    if (first) applyTemplate(first.id);
  };

  const parsedValue = useMemo(() => {
    if (!measuredValueText.trim()) return null;
    const num = Number(measuredValueText);
    return Number.isFinite(num) ? num : null;
  }, [measuredValueText]);

  const threshold = useMemo(
    () => ({
      normalMin: Number(normalMin),
      normalMax: Number(normalMax),
      warningMin,
      warningMax,
      criticalMin,
      criticalMax,
    }),
    [normalMin, normalMax, warningMin, warningMax, criticalMin, criticalMax]
  );

  const liveSeverity = useMemo(
    () => evaluateEngineeringMeasurement(parsedValue, threshold),
    [parsedValue, threshold]
  );
  const liveSeverityMeta = getSeverityBadgeMeta(liveSeverity);
  const requiresRootCause = liveSeverity === 'FAIL' || liveSeverity === 'CRITICAL';
  const activeTemplate = ENGINEERING_MEASUREMENT_TEMPLATES.find(
    (t) => t.id === selectedTemplateId
  );

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg(null);
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 960,
        maxHeight: 960,
        initialQuality: 0.75,
        maxSizeKB: 300,
      });
      setPhotoDataUrl(compressed.dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'บีบอัดรูปเครื่องมือวัดไม่สำเร็จ');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (requiresRootCause && preliminaryRootCause.trim().length < 3) {
      const msg =
        liveSeverity === 'CRITICAL'
          ? 'ค่าตรวจวัดอยู่ในระดับ CRITICAL — บังคับระบุสาเหตุเบื้องต้นก่อนบันทึก'
          : 'ค่าตรวจวัดอยู่ในระดับ FAIL — บังคับระบุสาเหตุเบื้องต้นก่อนบันทึก';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
      return;
    }

    setSaving(true);
    try {
      const saved = await coreAdapter.recordEngineeringMeasurement(
        {
          jobId: jobId || 'STANDALONE',
          assetId: effectiveAssetId,
          assetName,
          group,
          phase,
          templateId: selectedTemplateId,
          parameterKey,
          parameterLabel,
          measuredValue: parsedValue,
          unit,
          threshold,
          instrumentNameCode,
          testPoint,
          preliminaryRootCause: preliminaryRootCause.trim() || undefined,
          photoDataUrl: photoDataUrl || undefined,
        },
        actor
      );
      setEntries((prev) => [saved, ...prev]);
      setChartParamKey(saved.parameterKey);
      setMeasuredValueText('');
      setPreliminaryRootCause('');
      setPhotoDataUrl('');
      onMeasurementSaved?.(saved);
      onNotify?.(
        `บันทึกค่าตรวจวัด ${saved.parameterLabel} (${saved.status}) ลง 12_safety_measurements_log แล้ว`,
        saved.status === 'CRITICAL' || saved.status === 'FAIL' ? 'error' : 'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกค่าตรวจวัดไม่สำเร็จ';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
        {/* Header + Before/After Phase Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-[#0B3D91]" />
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                Smart Engineering Measurement (ก่อนซ่อม / หลังซ่อม)
              </h2>
              <p className="text-[11px] text-slate-500">
                4 กลุ่มวิศวกรรม · คำนวณ PASS / WARNING / FAIL / CRITICAL / INSUFFICIENT_DATA อัตโนมัติ
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setPhase('BEFORE_REPAIR')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-extrabold transition ${
                phase === 'BEFORE_REPAIR'
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ก่อนซ่อม (Before)
            </button>
            <button
              type="button"
              onClick={() => setPhase('AFTER_REPAIR')}
              className={`min-h-[36px] rounded-lg px-3 text-xs font-extrabold transition ${
                phase === 'AFTER_REPAIR'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              หลังซ่อม (After)
            </button>
          </div>
        </div>

        {/* 4 Engineering Groups */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {MEASUREMENT_GROUPS.map((g) => {
            const active = group === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => handleGroupChange(g.id)}
                className={`min-h-[48px] rounded-xl border-2 px-3 py-2 text-left transition ${
                  active
                    ? 'border-[#0B3D91] bg-blue-50 text-[#0B3D91]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-200'
                }`}
              >
                <div className="text-xs font-extrabold">{g.shortLabel}</div>
                <div className="truncate text-[10px] text-slate-500">{g.description}</div>
              </button>
            );
          })}
        </div>

        {/* Measurement Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-bold text-slate-700">
                รหัสเครื่องจักร (Asset ID) *
              </label>
              <input
                type="text"
                required
                value={effectiveAssetId}
                onChange={(e) => {
                  setLocalAssetId(e.target.value);
                  onAssetIdChange?.(e.target.value);
                }}
                placeholder="เช่น MEP-MDB-01"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-bold text-slate-700">
                เทมเพลตพารามิเตอร์ ({MEASUREMENT_GROUPS.find((g) => g.id === group)?.labelTh})
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => applyTemplate(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
              >
                {groupTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.parameterLabelTh} ({tpl.threshold.normalMin}–{tpl.threshold.normalMax} {tpl.unit})
                  </option>
                ))}
              </select>
              {activeTemplate?.helperNote && (
                <p className="mt-1 text-[11px] text-slate-500">{activeTemplate.helperNote}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                ค่าที่วัดได้ ({unit})
              </label>
              <input
                type="number"
                step="any"
                value={measuredValueText}
                onChange={(e) => setMeasuredValueText(e.target.value)}
                placeholder="กรอกตัวเลขที่วัดได้"
                className="mt-1 min-h-[44px] w-full rounded-xl border-2 border-[#1565C0]/40 bg-white px-3 text-sm font-extrabold text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">หน่วยวัด</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900"
              >
                {UNIT_LIST.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">เกณฑ์ปกติต่ำสุด</label>
              <input
                type="number"
                step="any"
                required
                value={normalMin}
                onChange={(e) => setNormalMin(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">เกณฑ์ปกติสูงสุด</label>
              <input
                type="number"
                step="any"
                required
                value={normalMax}
                onChange={(e) => setNormalMax(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-mono text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700">
                ชื่อ / รหัสเครื่องมือวัด *
              </label>
              <input
                type="text"
                required
                value={instrumentNameCode}
                onChange={(e) => setInstrumentNameCode(e.target.value)}
                placeholder="เช่น Fluke 376FC #METER-04"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700">จุดตรวจวัด (Test Point)</label>
              <input
                type="text"
                value={testPoint}
                onChange={(e) => setTestPoint(e.target.value)}
                placeholder="เช่น ขั้วเบรกเกอร์หลัก L1-L2"
                className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
          </div>

          {/* Live Evaluation Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold ${liveSeverityMeta.badgeClass}`}
          >
            <span>ผลการประเมินอัตโนมัติ: {liveSeverityMeta.labelTh}</span>
            <span className="font-mono text-[11px]">
              {phase === 'BEFORE_REPAIR' ? 'ก่อนซ่อม (BEFORE)' : 'หลังซ่อม (AFTER)'}
            </span>
          </div>

          {/* Red Alert + Mandatory Root Cause on FAIL / CRITICAL */}
          {requiresRootCause && (
            <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-rose-800">
                <AlertOctagon className="h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  แจ้งเตือนระดับ {liveSeverity}: ค่าตรวจวัดออกนอกเกณฑ์ปลอดภัย — บังคับระบุสาเหตุเบื้องต้นก่อนบันทึก
                </span>
              </div>
              <input
                type="text"
                required
                data-testid="measurement-root-cause-input"
                value={preliminaryRootCause}
                onChange={(e) => setPreliminaryRootCause(e.target.value)}
                placeholder="ระบุสาเหตุเบื้องต้น เช่น ขั้วสายหลวม / แบริ่งสึกหรอ / น้ำยาแอร์รั่ว..."
                className="min-h-[44px] w-full rounded-xl border-2 border-rose-300 bg-white px-3 text-xs font-semibold text-slate-900"
              />
            </div>
          )}

          {/* Photo Attachment + Submit */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl border border-dashed border-[#1565C0] bg-blue-50/50 px-3.5 text-xs font-bold text-[#0B3D91] hover:bg-blue-50">
                <Camera className="h-4 w-4" />
                <span>
                  {uploadingPhoto
                    ? 'กำลังบีบอัดรูป...'
                    : photoDataUrl
                      ? 'เปลี่ยนรูปหน้าจอมิเตอร์'
                      : 'แนบรูปหน้าจอเครื่องมือวัด'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              {photoDataUrl && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1">
                  <img
                    src={photoDataUrl}
                    alt="หน้าจอเครื่องมือวัด"
                    className="h-8 w-8 rounded object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoDataUrl('')}
                    className="text-rose-600 hover:text-rose-800"
                    aria-label="ลบรูปเครื่องมือวัด"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving || (requiresRootCause && preliminaryRootCause.trim().length < 3)}
              data-testid="measurement-submit-btn"
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 text-xs font-extrabold text-white shadow-sm hover:bg-[#1565C0] disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{saving ? 'กำลังบันทึก...' : 'บันทึกค่าตรวจวัด'}</span>
            </button>
          </div>

          {errorMsg && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
              {errorMsg}
            </p>
          )}
        </form>
      </div>

      {/* SVG Trend Chart */}
      <AssetDegradationTrendSvg
        assetId={effectiveAssetId}
        entries={entries}
        selectedParameterKey={chartParamKey}
        onSelectParameterKey={setChartParamKey}
      />

      {/* Measurement History Table */}
      {!compact && entries.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <h3 className="mb-3 text-xs font-extrabold text-slate-900">
            ประวัติค่าตรวจวัด ({(Number(entries.length) || 0).toLocaleString('th-TH')} รายการ · บันทึกใน 12_safety_measurements_log)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                  <th className="py-2 pr-3">ช่วง</th>
                  <th className="py-2 pr-3">พารามิเตอร์</th>
                  <th className="py-2 pr-3">ค่าที่วัด</th>
                  <th className="py-2 pr-3">ผลประเมิน</th>
                  <th className="py-2 pr-3">เครื่องมือ / สาเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, 12).map((item) => {
                  const badge = getSeverityBadgeMeta(item.status);
                  return (
                    <tr key={item.id} className="border-b border-slate-100 align-top">
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            item.phase === 'AFTER_REPAIR'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-blue-50 text-[#0B3D91]'
                          }`}
                        >
                          {item.phase === 'AFTER_REPAIR' ? 'หลังซ่อม' : 'ก่อนซ่อม'}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-semibold text-slate-900">
                        <div>{item.parameterLabel}</div>
                        <div className="text-[10px] text-slate-400">{item.testPoint}</div>
                      </td>
                      <td className="py-2 pr-3 font-mono font-bold whitespace-nowrap">
                        {item.measuredValue === null
                          ? 'N/A'
                          : `${(Number(item.measuredValue) || 0).toLocaleString('th-TH')} ${item.unit}`}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        <span
                          className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badge.badgeClass}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3 text-[11px] text-slate-600">
                        <div>{item.instrumentNameCode}</div>
                        {item.preliminaryRootCause && (
                          <div className="font-semibold text-rose-700">
                            สาเหตุ: {item.preliminaryRootCause}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
