import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Camera,
  CheckCircle2,
  Download,
  Droplets,
  Edit3,
  Gauge,
  History,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { UtilityMeter, UtilityMeterReading, UtilityMeterType } from '../types';
import { compressImageFile, formatFileSizeLabel } from '../utils/imageCompressor';
import {
  extractMeterDigitsOnly,
  METER_OCR_TIMEOUT_MS,
  scanMeterImageWithOcr,
} from '../utils/meterOcrClient';
import { getTodayBangkokDateKey, REPAIR_DEPARTMENTS } from '../utils/repairLogic';
import { reportActionError } from '../utils/actionFeedback';
import { computeMeterReadingMetrics } from '../utils/utilityPmLogic';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import { ImagePreviewModal } from './ImagePreviewModal';

interface UtilityMetersPanelProps {
  meters: UtilityMeter[];
  readings: UtilityMeterReading[];
  departmentOptions?: string[];
  isAdmin: boolean;
  isOnline: boolean;
  onCreateMeter: (payload: {
    code?: string;
    name: string;
    type: UtilityMeterType;
    location: string;
    unit?: string;
    unitRate: number;
    lastReading: number;
    warningThreshold?: number;
    note?: string;
  }) => Promise<boolean>;
  onSeedDefaultMeters: () => Promise<boolean>;
  onUpdateMeter: (
    id: string,
    payload: Partial<{
      name: string;
      location: string;
      unitRate: number;
      warningThreshold: number | null;
      status: 'ACTIVE' | 'INACTIVE';
      note: string;
    }>
  ) => Promise<boolean>;
  onDeleteMeter?: (id: string) => Promise<boolean>;
  onRecordReading: (payload: {
    meterId: string;
    currentReading?: number;
    readingDate: string;
    allowRollover?: boolean;
    note?: string;
    photoDataUrl?: string;
    ocrRawReading?: string;
    status?: 'PENDING_OCR';
  }) => Promise<boolean>;
  onUpdateReading?: (payload: {
    id: string;
    currentReading: number;
    actor: string;
    timestamp: string;
  }) => Promise<boolean>;
  onDeleteReading?: (id: string) => Promise<boolean>;
  onOpenExecutiveReport?: () => void;
  currentUserName?: string;
}

function formatThaiEditTimestamp(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  try {
    return new Intl.DateTimeFormat('th-TH', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(parsed));
  } catch {
    return iso;
  }
}

export const UtilityMetersPanel: React.FC<UtilityMetersPanelProps> = ({
  meters,
  readings,
  departmentOptions,
  isAdmin,
  isOnline,
  onCreateMeter,
  onSeedDefaultMeters,
  onUpdateMeter,
  onDeleteMeter,
  onRecordReading,
  onUpdateReading,
  onDeleteReading,
  onOpenExecutiveReport,
  currentUserName,
}) => {
  const effectiveDepartments =
    departmentOptions && departmentOptions.length > 0 ? departmentOptions : REPAIR_DEPARTMENTS;
  const todayKey = useMemo(() => getTodayBangkokDateKey(), []);
  const currentMonthKey = todayKey.slice(0, 7);

  const [subView, setSubView] = useState<'meters' | 'history'>('meters');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'ELECTRIC' | 'WATER' | 'ALERT'>('ALL');
  const [showMeterForm, setShowMeterForm] = useState(false);
  const [editingMeter, setEditingMeter] = useState<UtilityMeter | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [savingMeter, setSavingMeter] = useState(false);

  // Meter form state
  const [meterType, setMeterType] = useState<UtilityMeterType>('ELECTRIC');
  const [meterCode, setMeterCode] = useState('');
  const [meterName, setMeterName] = useState('');
  const [meterLocation, setMeterLocation] = useState(effectiveDepartments[0] || 'ฝ่ายอาคาร');
  const [meterRate, setMeterRate] = useState<string>('4.5');
  const [meterInitial, setMeterInitial] = useState<string>('0');
  const [meterThreshold, setMeterThreshold] = useState<string>('500');
  const [meterNote, setMeterNote] = useState('');

  // Quick Reading Modal state
  const [recordingMeter, setRecordingMeter] = useState<UtilityMeter | null>(null);
  const [readingValue, setReadingValue] = useState('');
  const [readingDate, setReadingDate] = useState(todayKey);
  const [readingNote, setReadingNote] = useState('');
  const [allowRollover, setAllowRollover] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState<string>('');
  const [uploadBanner, setUploadBanner] = useState<UploadProgressState | null>(null);
  const [savingReading, setSavingReading] = useState(false);
  const [readingError, setReadingError] = useState('');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [ocrRawReading, setOcrRawReading] = useState('');
  const [ocrStatus, setOcrStatus] = useState('');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrFallbackPending, setOcrFallbackPending] = useState(false);
  const [hasScannedOnce, setHasScannedOnce] = useState(false);
  const [editingReading, setEditingReading] = useState<UtilityMeterReading | null>(null);
  const [editReadingValue, setEditReadingValue] = useState('');
  const [editReadingError, setEditReadingError] = useState('');
  const [savingEditReading, setSavingEditReading] = useState(false);

  // Monthly KPI summary
  const monthSummary = useMemo(() => {
    const monthReadings = readings.filter((r) => r.readingDate.startsWith(currentMonthKey));
    let electricUsage = 0;
    let electricCost = 0;
    let waterUsage = 0;
    let waterCost = 0;
    let anomalies = 0;
    for (const r of monthReadings) {
      if (r.meterType === 'ELECTRIC') {
        electricUsage += r.usage;
        electricCost += r.estimatedCost;
      } else {
        waterUsage += r.usage;
        waterCost += r.estimatedCost;
      }
      if (r.anomalyFlag === 'HIGH_SPIKE') anomalies += 1;
    }
    const recordedTodayIds = new Set(
      readings.filter((r) => r.readingDate === todayKey).map((r) => r.meterId)
    );
    return {
      electricUsage: Number(electricUsage.toFixed(1)),
      electricCost: Math.round(electricCost),
      waterUsage: Number(waterUsage.toFixed(1)),
      waterCost: Math.round(waterCost),
      anomalies,
      recordedTodayCount: recordedTodayIds.size,
      recordedTodayIds,
    };
  }, [readings, currentMonthKey, todayKey]);

  const filteredMeters = useMemo(() => {
    return meters.filter((m) => {
      if (typeFilter === 'ELECTRIC') return m.type === 'ELECTRIC';
      if (typeFilter === 'WATER') return m.type === 'WATER';
      if (typeFilter === 'ALERT') {
        const latest = readings.find((r) => r.meterId === m.id);
        return latest?.anomalyFlag === 'HIGH_SPIKE';
      }
      return true;
    });
  }, [meters, readings, typeFilter]);

  const filteredReadings = useMemo(() => {
    return readings.filter((r) => {
      if (typeFilter === 'ELECTRIC') return r.meterType === 'ELECTRIC';
      if (typeFilter === 'WATER') return r.meterType === 'WATER';
      if (typeFilter === 'ALERT') return r.anomalyFlag === 'HIGH_SPIKE';
      return true;
    });
  }, [readings, typeFilter]);

  const livePreview = useMemo(() => {
    if (!recordingMeter) return null;
    const parsed = Number(readingValue);
    if (readingValue.trim() === '' || !Number.isFinite(parsed) || parsed < 0) return null;
    const recentUsages = readings
      .filter((r) => r.meterId === recordingMeter.id && r.usage > 0)
      .slice(0, 5)
      .map((r) => r.usage);
    const isLower = parsed < recordingMeter.lastReading;
    const metrics = computeMeterReadingMetrics({
      previousReading: recordingMeter.lastReading,
      currentReading: parsed,
      unitRate: recordingMeter.unitRate,
      warningThreshold: recordingMeter.warningThreshold,
      recentUsages,
      allowRollover,
    });
    return { parsed, isLower, ...metrics };
  }, [recordingMeter, readingValue, readings, allowRollover]);

  const openCreateForm = () => {
    setEditingMeter(null);
    setMeterType('ELECTRIC');
    setMeterCode('');
    setMeterName('');
    setMeterLocation(effectiveDepartments[0] || 'ฝ่ายอาคาร');
    setMeterRate('4.5');
    setMeterInitial('0');
    setMeterThreshold('500');
    setMeterNote('');
    setShowMeterForm(true);
  };

  const openEditForm = (m: UtilityMeter) => {
    setEditingMeter(m);
    setMeterType(m.type);
    setMeterCode(m.code);
    setMeterName(m.name);
    setMeterLocation(m.location);
    setMeterRate(String(m.unitRate));
    setMeterInitial(String(m.lastReading));
    setMeterThreshold(m.warningThreshold ? String(m.warningThreshold) : '');
    setMeterNote(m.note || '');
    setShowMeterForm(true);
  };

  const openRecordModal = (m: UtilityMeter) => {
    setRecordingMeter(m);
    setReadingValue('');
    setReadingDate(todayKey);
    setReadingNote('');
    setAllowRollover(false);
    setReadingPhoto('');
    setUploadBanner(null);
    setReadingError('');
    setOcrRawReading('');
    setOcrStatus('');
    setOcrLoading(false);
    setOcrFallbackPending(false);
    setHasScannedOnce(false);
  };

  const handleMeterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meterName.trim() || !meterLocation.trim()) return;
    setSavingMeter(true);
    try {
      const ok = editingMeter
        ? await onUpdateMeter(editingMeter.id, {
            name: meterName.trim(),
            location: meterLocation.trim(),
            unitRate: Math.max(0, Number(meterRate) || 0),
            warningThreshold: meterThreshold.trim() ? Math.max(0, Number(meterThreshold) || 0) : null,
            note: meterNote.trim(),
          })
        : await onCreateMeter({
            code: meterCode.trim() || undefined,
            name: meterName.trim(),
            type: meterType,
            location: meterLocation.trim(),
            unit: meterType === 'WATER' ? 'm³' : 'kWh',
            unitRate: Math.max(0, Number(meterRate) || 0),
            lastReading: Math.max(0, Number(meterInitial) || 0),
            warningThreshold: meterThreshold.trim() ? Math.max(0, Number(meterThreshold) || 0) : undefined,
            note: meterNote.trim() || undefined,
          });
      if (ok) {
        setShowMeterForm(false);
        setEditingMeter(null);
      }
    } finally {
      setSavingMeter(false);
    }
  };

  const runOcrScan = async (photoDataUrl: string) => {
    if (!photoDataUrl || ocrLoading) return;
    setReadingError('');
    setOcrLoading(true);
    setOcrFallbackPending(false);
    setOcrStatus('กำลังส่งภาพไปอ่านเลขมิเตอร์อัตโนมัติ (OCR Worker · Timeout 18 วินาที)...');

    try {
      const ocrResult = await scanMeterImageWithOcr({
        imageBase64: photoDataUrl,
        meterCode: recordingMeter?.code || '',
        meterType: recordingMeter?.type || 'ELECTRIC',
        timeoutMs: METER_OCR_TIMEOUT_MS,
      });

      setHasScannedOnce(true);

      if (ocrResult.rawReading) {
        setOcrRawReading(ocrResult.rawReading);
      }

      const strictDigits = extractMeterDigitsOnly(
        ocrResult.numericReading || ocrResult.rawReading || ''
      );

      if (ocrResult.ok && strictDigits) {
        setReadingValue(strictDigits);
        setOcrFallbackPending(false);
        const confSuffix =
          typeof ocrResult.confidencePct === 'number' && ocrResult.confidencePct > 0
            ? ` (ความมั่นใจ ${(Number(ocrResult.confidencePct) || 0).toLocaleString('th-TH')}%)`
            : '';
        setOcrStatus(
          `อ่านเลขมิเตอร์อัตโนมัติสำเร็จ${confSuffix} — ตรวจสอบและแก้ไขได้ก่อนยืนยัน`
        );
      } else {
        setOcrFallbackPending(true);
        const detailNote = ocrResult.notes ? ` (${ocrResult.notes})` : '';
        setOcrStatus(
          `${ocrResult.error || 'อ่านเลขไม่ชัดเจนหรือไม่มีสัญญาณเน็ต'}${detailNote} — พิมพ์ตัวเลขเอง กด "🔄 สแกนอีกครั้ง" หรือกด "ยืนยัน & บันทึก" เพื่อเก็บเป็น PENDING_OCR`
        );
      }
    } catch (err) {
      setHasScannedOnce(true);
      setOcrFallbackPending(true);
      setOcrStatus(
        `ไม่สามารถอ่านภาพอัตโนมัติได้ (${err instanceof Error ? err.message : 'Error'}) — สามารถกด "🔄 สแกนอีกครั้ง", กรอกเลขเอง หรือบันทึกแบบ PENDING_OCR ได้`
      );
    } finally {
      setOcrLoading(false);
    }
  };

  const handlePhotoAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setReadingError('');
    setOcrFallbackPending(false);
    setHasScannedOnce(false);
    try {
      setUploadBanner({ stage: 'compressing', percent: 15, label: 'กำลังบีบอัดรูปหน้าปัดมิเตอร์...' });
      const res = await compressImageFile(file, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 650,
        onProgress: (p) =>
          setUploadBanner({ stage: 'compressing', percent: p.percent, label: p.label }),
      });
      setReadingPhoto(res.dataUrl);
      setOcrRawReading('');
      setUploadBanner({
        stage: 'done',
        percent: 100,
        label: 'เตรียมรูปหน้าปัดมิเตอร์พร้อมส่งแล้ว',
        detail: `${formatFileSizeLabel(res.originalSizeBytes)} → ${formatFileSizeLabel(res.compressedSizeBytes)}`,
      });
      await runOcrScan(res.dataUrl);
    } catch (err) {
      setUploadBanner(null);
      setOcrFallbackPending(true);
      setOcrStatus(
        `ไม่สามารถเตรียมรูปภาพได้ (${err instanceof Error ? err.message : 'Error'}) — สามารถกรอกเลขเองหรือบันทึกแบบ PENDING_OCR ได้`
      );
    }
  };

  const handleReadingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recordingMeter) return;
    setReadingError('');
    const isPendingOcr = readingValue.trim() === '';
    const parsed = Number(readingValue);
    if (!isPendingOcr && (!Number.isFinite(parsed) || parsed < 0)) {
      setReadingError('กรุณากรอกตัวเลขมิเตอร์ให้ถูกต้อง');
      return;
    }
    if (!isPendingOcr && parsed < recordingMeter.lastReading && !allowRollover) {
      setReadingError('ตัวเลขน้อยกว่าครั้งก่อน กรุณาตรวจสอบอีกครั้ง หรือติ๊กยืนยันเปลี่ยน/รีเซ็ตมิเตอร์');
      return;
    }

    setSavingReading(true);
    try {
      if (readingPhoto) {
        setUploadBanner({
          stage: 'uploading',
          percent: 75,
          label: isOnline ? 'กำลังบันทึกเลขมิเตอร์และอัปโหลดรูป...' : 'กำลังเก็บในคิวออฟไลน์...',
        });
      }
      const ok = await onRecordReading({
        meterId: recordingMeter.id,
        currentReading: isPendingOcr ? undefined : parsed,
        readingDate,
        allowRollover,
        note: readingNote.trim() || undefined,
        photoDataUrl: readingPhoto || undefined,
        ocrRawReading: ocrRawReading || undefined,
        status: isPendingOcr ? 'PENDING_OCR' : undefined,
      });
      if (ok) {
        setRecordingMeter(null);
        setUploadBanner(null);
      }
    } catch (err) {
      setReadingError(err instanceof Error ? err.message : 'บันทึกเลขมิเตอร์ไม่สำเร็จ');
    } finally {
      setSavingReading(false);
    }
  };

  const openReadingEdit = (reading: UtilityMeterReading) => {
    setEditingReading(reading);
    setEditReadingValue(
      reading.status === 'PENDING_OCR' ? '' : String(reading.currentReading)
    );
    setEditReadingError('');
  };

  const handleReadingEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReading || !onUpdateReading) return;
    const parsed = Number(editReadingValue);
    if (editReadingValue.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      setEditReadingError('กรุณากรอกตัวเลขมิเตอร์ให้ถูกต้อง');
      return;
    }
    setSavingEditReading(true);
    setEditReadingError('');
    try {
      const ok = await onUpdateReading({
        id: editingReading.id,
        currentReading: parsed,
        actor: currentUserName?.trim() || 'เจ้าหน้าที่',
        timestamp: new Date().toISOString(),
      });
      if (ok) setEditingReading(null);
    } catch (err) {
      setEditReadingError(err instanceof Error ? err.message : 'บันทึกการแก้ไม่สำเร็จ');
    } finally {
      setSavingEditReading(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'รหัสรายการ',
      'วันที่จด',
      'รหัสมิเตอร์',
      'ชื่อมิเตอร์',
      'ประเภท',
      'สถานที่',
      'เลขครั้งก่อน',
      'เลขล่าสุด',
      'หน่วยที่ใช้',
      'หน่วยนับ',
      'อัตราต่อหน่วย',
      'ค่าใช้จ่ายประมาณการ(บาท)',
      'สถานะ',
      'ผู้จด',
      'หมายเหตุ',
    ];
    const rows = filteredReadings.map((r) => [
      r.id,
      r.readingDate,
      r.meterCode,
      r.meterName,
      r.meterType === 'ELECTRIC' ? 'ไฟฟ้า' : 'น้ำประปา',
      r.location,
      r.previousReading,
      r.currentReading,
      r.usage,
      r.unit,
      r.unitRate,
      r.estimatedCost,
      r.anomalyFlag === 'HIGH_SPIKE' ? 'พุ่งผิดปกติ' : r.anomalyFlag === 'ROLLOVER' ? 'รีเซ็ตมิเตอร์' : 'ปกติ',
      r.recordedBy,
      r.note || '',
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows]
        .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `utility-meter-readings-${todayKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-w-0 overflow-x-clip space-y-4">
      {/* Header & Monthly KPI Strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 sm:text-lg">
              <Gauge className="h-5 w-5 text-[#0B3D91]" />
              ระบบจดมิเตอร์น้ำ-ไฟดิจิทัล
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              คำนวณหน่วยที่ใช้และค่าใช้จ่ายอัตโนมัติ ตรวจจับท่อน้ำรั่ว/ไฟพุ่งผิดปกติพร้อมแจ้งเตือน LINE และรองรับจดตอนออฟไลน์
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenExecutiveReport && (
              <button
                type="button"
                onClick={onOpenExecutiveReport}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-100 transition cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                รายงานส่งผู้บริหาร
              </button>
            )}
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มจุดมิเตอร์
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-800">
              <Zap className="h-3.5 w-3.5" /> ไฟฟ้าเดือนนี้
            </div>
            <div className="mt-0.5 text-lg font-bold text-amber-950 tabular-nums">
              {(Number(monthSummary.electricUsage) || 0).toLocaleString('th-TH')} <span className="text-xs font-semibold">kWh</span>
            </div>
            <div className="text-[11px] text-amber-800 tabular-nums">
              ประมาณ ฿{(Number(monthSummary.electricCost) || 0).toLocaleString('th-TH')}
            </div>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-sky-800">
              <Droplets className="h-3.5 w-3.5" /> น้ำประปาเดือนนี้
            </div>
            <div className="mt-0.5 text-lg font-bold text-sky-950 tabular-nums">
              {(Number(monthSummary.waterUsage) || 0).toLocaleString('th-TH')} <span className="text-xs font-semibold">ลบ.ม.</span>
            </div>
            <div className="text-[11px] text-sky-800 tabular-nums">
              ประมาณ ฿{(Number(monthSummary.waterCost) || 0).toLocaleString('th-TH')}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
            <div className="text-[11px] font-semibold text-emerald-700">จดแล้ววันนี้</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-900 tabular-nums">
              {monthSummary.recordedTodayCount} / {meters.filter((m) => m.status === 'ACTIVE').length}
            </div>
            <div className="text-[11px] text-emerald-700">จุดมิเตอร์ที่ใช้งาน</div>
          </div>

          <div
            className={`rounded-xl border px-3 py-2.5 ${
              monthSummary.anomalies > 0
                ? 'border-rose-200 bg-rose-50/80'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            <div
              className={`text-[11px] font-semibold ${
                monthSummary.anomalies > 0 ? 'text-rose-700' : 'text-slate-600'
              }`}
            >
              แจ้งเตือนผิดปกติเดือนนี้
            </div>
            <div
              className={`mt-0.5 text-lg font-bold tabular-nums ${
                monthSummary.anomalies > 0 ? 'text-rose-800' : 'text-slate-900'
              }`}
            >
              {monthSummary.anomalies} <span className="text-xs font-semibold">ครั้ง</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {monthSummary.anomalies > 0 ? 'ควรตรวจเช็กจุดรั่ว/โหลดไฟ' : 'ทุกจุดอยู่ในเกณฑ์ปกติ'}
            </div>
          </div>
        </div>
      </div>

      {/* Add / Edit Meter Form */}
      {showMeterForm && (() => {
        const isWaterForm = meterType === 'WATER';
        const inputFocusCls = isWaterForm
          ? 'focus:border-sky-500 focus:ring-2 focus:ring-sky-200/70'
          : 'focus:border-amber-500 focus:ring-2 focus:ring-amber-200/70';
        return (
          <form
            onSubmit={handleMeterSubmit}
            className={`rounded-2xl border-2 p-4 sm:p-5 shadow-sm space-y-4 transition-colors ${
              isWaterForm
                ? 'border-sky-400 bg-sky-50/40'
                : 'border-amber-400 bg-amber-50/40'
            }`}
          >
            {/* Large 2-Color Segmented Switcher at the very top */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold ${
                      isWaterForm
                        ? 'bg-sky-600 text-white'
                        : 'bg-amber-500 text-white'
                    }`}
                  >
                    {isWaterForm ? '💧 มิเตอร์น้ำ (m³)' : '⚡ มิเตอร์ไฟ (kWh)'}
                  </span>
                  <h3
                    className={`text-sm font-extrabold ${
                      isWaterForm ? 'text-sky-900' : 'text-amber-950'
                    }`}
                  >
                    {editingMeter
                      ? `แก้ไขข้อมูลมิเตอร์ ${editingMeter.code}`
                      : isWaterForm
                        ? 'เพิ่มจุดจดมิเตอร์น้ำประปา'
                        : 'เพิ่มจุดจดมิเตอร์ไฟฟ้า'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMeterForm(false);
                    setEditingMeter(null);
                  }}
                  aria-label="ปิดฟอร์มเพิ่มจุดมิเตอร์"
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-white/80 hover:text-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {!editingMeter && (
                <div
                  role="radiogroup"
                  aria-label="เลือกประเภทมิเตอร์"
                  className="grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xs"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isWaterForm}
                    onClick={() => {
                      setMeterType('WATER');
                      setMeterRate('18');
                      setMeterThreshold('50');
                    }}
                    className={`flex min-h-[54px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition cursor-pointer ${
                      isWaterForm
                        ? 'bg-sky-600 text-white shadow-md ring-2 ring-sky-300'
                        : 'bg-sky-50/70 text-sky-800 hover:bg-sky-100/80'
                    }`}
                  >
                    <Droplets className="h-5 w-5 shrink-0" />
                    <span>💧 มิเตอร์น้ำ (m³)</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!isWaterForm}
                    onClick={() => {
                      setMeterType('ELECTRIC');
                      setMeterRate('4.5');
                      setMeterThreshold('500');
                    }}
                    className={`flex min-h-[54px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition cursor-pointer ${
                      !isWaterForm
                        ? 'bg-amber-500 text-white shadow-md ring-2 ring-amber-300'
                        : 'bg-amber-50/70 text-amber-900 hover:bg-amber-100/80'
                    }`}
                  >
                    <Zap className="h-5 w-5 shrink-0" />
                    <span>⚡ มิเตอร์ไฟ (kWh)</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">ชื่อมิเตอร์ / จุดติดตั้ง *</label>
                <input
                  type="text"
                  required
                  value={meterName}
                  onChange={(e) => setMeterName(e.target.value)}
                  placeholder={isWaterForm ? 'เช่น มิเตอร์ประปาหลัก หอพัก' : 'เช่น มิเตอร์ไฟฟ้า ตู้ MDB อาคาร A'}
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none ${inputFocusCls}`}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">สถานที่ / อาคาร *</label>
                <input
                  type="text"
                  required
                  list="meter-loc-list"
                  value={meterLocation}
                  onChange={(e) => setMeterLocation(e.target.value)}
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none ${inputFocusCls}`}
                />
                <datalist id="meter-loc-list">
                  {effectiveDepartments.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              {!editingMeter && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">รหัสมิเตอร์ (เว้นว่างให้สร้างอัตโนมัติ)</label>
                  <input
                    type="text"
                    value={meterCode}
                    onChange={(e) => setMeterCode(e.target.value)}
                    placeholder={isWaterForm ? 'เช่น WTR-MAIN-01' : 'เช่น ELC-MDB-01'}
                    className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm uppercase focus:outline-none ${inputFocusCls}`}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  อัตราค่าบริการ (บาท/{isWaterForm ? 'm³' : 'kWh'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={meterRate}
                  onChange={(e) => setMeterRate(e.target.value)}
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums focus:outline-none ${inputFocusCls}`}
                />
              </div>

              {!editingMeter && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">เลขมิเตอร์ตั้งต้นปัจจุบัน</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={meterInitial}
                    onChange={(e) => setMeterInitial(e.target.value)}
                    className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums focus:outline-none ${inputFocusCls}`}
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  เกณฑ์เตือนใช้เกินต่อรอบ ({isWaterForm ? 'm³' : 'kWh'})
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={meterThreshold}
                  onChange={(e) => setMeterThreshold(e.target.value)}
                  placeholder="เช่น 500 (เว้นว่างเพื่อใช้ค่าเฉลี่ย)"
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums focus:outline-none ${inputFocusCls}`}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">หมายเหตุจุดติดตั้ง</label>
                <input
                  type="text"
                  value={meterNote}
                  onChange={(e) => setMeterNote(e.target.value)}
                  placeholder="เช่น จดทุกวันเวลา 08:30 น. / ตู้ไฟฝั่งขวาชั้น 1"
                  className={`w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none ${inputFocusCls}`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowMeterForm(false);
                  setEditingMeter(null);
                }}
                className="rounded-xl bg-white border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingMeter}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold text-white shadow-xs disabled:opacity-60 cursor-pointer transition ${
                  isWaterForm
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {savingMeter
                  ? 'กำลังบันทึก...'
                  : editingMeter
                    ? 'บันทึกการแก้ไข'
                    : isWaterForm
                      ? '💧 บันทึกมิเตอร์น้ำ (m³)'
                      : '⚡ บันทึกมิเตอร์ไฟ (kWh)'}
              </button>
            </div>
          </form>
        );
      })()}

      {/* Subview & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubView('meters')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              subView === 'meters'
                ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" />
            จุดจดมิเตอร์ ({meters.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
              subView === 'history'
                ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            ประวัติการจด ({readings.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['ALL', 'ทั้งหมด', 'border-slate-900 bg-slate-900 text-white'],
              ['WATER', '💧 น้ำ', 'border-sky-600 bg-sky-600 text-white'],
              ['ELECTRIC', '⚡ ไฟ', 'border-amber-500 bg-amber-500 text-white'],
              ['ALERT', '🚨 ผิดปกติ', 'border-rose-600 bg-rose-600 text-white'],
            ] as const
          ).map(([key, label, activeCls]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                typeFilter === key
                  ? activeCls
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          ))}
          {readings.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3 w-3" /> CSV
            </button>
          )}
        </div>
      </div>

      {/* Meters Grid View */}
      {subView === 'meters' && (
        <>
          {meters.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Gauge className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-2 text-sm font-bold text-slate-800">ยังไม่มีจุดจดมิเตอร์น้ำ-ไฟในระบบ</p>
              <p className="mt-1 text-xs text-slate-500">
                สามารถกดสร้างมิเตอร์มาตรฐาน 2 จุด (ไฟฟ้าหลัก + น้ำประปาหลัก) เพื่อเริ่มใช้งานได้ทันที หรือเพิ่มเองทีละจุด
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={seeding}
                  onClick={async () => {
                    setSeeding(true);
                    try {
                      await onSeedDefaultMeters();
                    } finally {
                      setSeeding(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {seeding ? 'กำลังสร้าง...' : 'สร้างมิเตอร์ตั้งต้น (ไฟฟ้าหลัก + ประปาหลัก)'}
                </button>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> เพิ่มจุดมิเตอร์เอง
                </button>
              </div>
            </div>
          ) : filteredMeters.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              ไม่พบจุดมิเตอร์ในตัวกรองที่เลือก
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filteredMeters.map((m) => {
                const isElec = m.type === 'ELECTRIC';
                const recordedToday = monthSummary.recordedTodayIds.has(m.id);
                const latestReading = readings.find((r) => r.meterId === m.id);
                const hasSpike = latestReading?.anomalyFlag === 'HIGH_SPIKE';

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col justify-between gap-3 rounded-2xl border bg-white p-4 shadow-xs ${
                      hasSpike ? 'border-rose-300 ring-1 ring-rose-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              isElec
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-sky-200 bg-sky-50 text-sky-800'
                            }`}
                          >
                            {isElec ? <Zap className="h-3 w-3" /> : <Droplets className="h-3 w-3" />}
                            {m.code}
                          </span>
                          {recordedToday && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> จดวันนี้แล้ว
                            </span>
                          )}
                          {hasSpike && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                              <AlertTriangle className="h-3 w-3" /> ยอดล่าสุดพุ่งผิดปกติ
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-slate-500">
                          ฿{m.unitRate}/{m.unit}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{m.name}</h3>
                        <p className="text-xs text-slate-500">{m.location}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-2.5">
                        <div>
                          <div className="text-[10px] font-medium text-slate-500">เลขมิเตอร์ล่าสุด</div>
                          <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
                            {(Number(m.lastReading) || 0).toLocaleString('th-TH')} <span className="text-[11px] font-normal text-slate-500">{m.unit}</span>
                          </div>
                          {m.lastReadingDate && (
                            <div className="text-[10px] text-slate-400">อัปเดต {m.lastReadingDate}</div>
                          )}
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-slate-500">ใช้ไปรอบล่าสุด</div>
                          {latestReading ? (
                            <>
                              <div className="font-mono text-base font-bold text-[#0B3D91] tabular-nums">
                                +{(Number(latestReading.usage) || 0).toLocaleString('th-TH')} <span className="text-[11px] font-normal text-slate-500">{m.unit}</span>
                              </div>
                              <div className="text-[10px] text-slate-500 tabular-nums">
                                ~฿{(Number(latestReading.estimatedCost) || 0).toLocaleString('th-TH')} ({latestReading.recordedBy})
                              </div>
                            </>
                          ) : (
                            <div className="mt-1 text-xs text-slate-400">ยังไม่เคยจดบันทึก</div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => openRecordModal(m)}
                        className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] transition cursor-pointer"
                      >
                        <Gauge className="h-3.5 w-3.5" />
                        จดเลขมิเตอร์วันนี้
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(m)}
                          title="แก้ไขข้อมูลมิเตอร์"
                          className="inline-flex h-[38px] items-center justify-center rounded-xl border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && onDeleteMeter && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await onDeleteMeter(m.id);
                              } catch (err) {
                                reportActionError(err, { actionName: 'ลบจุดมิเตอร์' });
                              }
                            }}
                            title="ลบจุดมิเตอร์"
                            className="inline-flex h-[38px] items-center justify-center rounded-xl border border-rose-200 px-2.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* History Table View */}
      {subView === 'history' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          {filteredReadings.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">ยังไม่มีประวัติการจดมิเตอร์</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">วันที่จด</th>
                    <th className="px-3 py-2.5">มิเตอร์ / สถานที่</th>
                    <th className="px-3 py-2.5 text-right">ก่อน → ล่าสุด</th>
                    <th className="px-3 py-2.5 text-right">หน่วยที่ใช้</th>
                    <th className="px-3 py-2.5 text-right">ค่าใช้จ่าย</th>
                    <th className="px-3 py-2.5">ผู้จด / หลักฐาน</th>
                    {isAdmin && onDeleteReading && <th className="px-3 py-2.5 text-right">จัดการ</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReadings.slice(0, 80).map((r) => (
                    <tr key={r.id} className={r.anomalyFlag === 'HIGH_SPIKE' ? 'bg-rose-50/40' : 'hover:bg-slate-50/60'}>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] text-slate-700">
                        {r.readingDate}
                        {r.status === 'PENDING_OCR' && (
                          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                            PENDING_OCR
                          </span>
                        )}
                        {r.syncState === 'pending' && r.status !== 'PENDING_OCR' && (
                          <span className="ml-1 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                            รอซิงก์
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${
                              r.meterType === 'WATER'
                                ? 'border-sky-300 bg-sky-100 text-sky-800'
                                : 'border-amber-300 bg-amber-100 text-amber-900'
                            }`}
                          >
                            {r.meterType === 'WATER' ? '💧 น้ำ' : '⚡ ไฟ'}
                          </span>
                          <span className="font-bold text-slate-900">{r.meterName}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {r.meterCode} · {r.location}
                        </div>
                        {r.note && <div className="mt-0.5 text-[10px] text-slate-500">{r.note}</div>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                        {(Number(r.previousReading) || 0).toLocaleString('th-TH')} →{' '}
                        <strong className="text-slate-900">{(Number(r.currentReading) || 0).toLocaleString('th-TH')}</strong>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                        <span className={r.anomalyFlag === 'HIGH_SPIKE' ? 'text-rose-700' : 'text-[#0B3D91]'}>
                          +{(Number(r.usage) || 0).toLocaleString('th-TH')} {r.unit}
                        </span>
                        {r.anomalyFlag === 'HIGH_SPIKE' && (
                          <div className="text-[10px] font-semibold text-rose-600">⚠️ พุ่งผิดปกติ</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                        ฿{(Number(r.estimatedCost) || 0).toLocaleString('th-TH')}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="text-[11px] font-medium text-slate-700">{r.recordedBy}</div>
                        {r.photoUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewImageUrl(r.photoUrl!)}
                            className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#1565C0] hover:underline cursor-pointer"
                          >
                            <Camera className="h-3 w-3" /> ดูรูปหน้าปัด
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openReadingEdit(r)}
                          className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#0B3D91] hover:underline cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" /> เปิดภาพ & กรอกย้อนหลัง
                        </button>
                      </td>
                      {isAdmin && onDeleteReading && (
                        <td className="px-3 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await onDeleteReading(r.id);
                              } catch (err) {
                                reportActionError(err, { actionName: 'ลบรายการจดมิเตอร์' });
                              }
                            }}
                            title="ลบรายการจดผิดพลาด"
                            className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Fast Field Meter Reading Modal */}
      {recordingMeter && (() => {
        const isWaterRec = recordingMeter.type === 'WATER';
        return (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div
            className={`w-full max-w-md rounded-t-3xl border-t-4 bg-white p-5 shadow-2xl sm:rounded-2xl sm:border-2 ${
              isWaterRec ? 'border-sky-500' : 'border-amber-500'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold text-white ${
                      isWaterRec ? 'bg-sky-600' : 'bg-amber-500'
                    }`}
                  >
                    {isWaterRec ? '💧 มิเตอร์น้ำ (m³)' : '⚡ มิเตอร์ไฟ (kWh)'}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    {recordingMeter.code} · {recordingMeter.location}
                  </span>
                </div>
                <h3
                  className={`mt-1 text-base font-bold ${
                    isWaterRec ? 'text-sky-950' : 'text-amber-950'
                  }`}
                >
                  {recordingMeter.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRecordingMeter(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleReadingSubmit} className="mt-4 space-y-3.5">
              {/* Previous Reading Reference */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-slate-600">เลขมิเตอร์ครั้งก่อน</span>
                <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                  {(Number(recordingMeter.lastReading) || 0).toLocaleString('th-TH')} {recordingMeter.unit}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    ตัวเลขที่อ่านได้ (แก้ไขได้) · ({recordingMeter.unit})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    autoFocus
                    value={readingValue}
                    onChange={(e) => {
                      setReadingValue(e.target.value);
                      if (e.target.value.trim()) setOcrFallbackPending(false);
                    }}
                    placeholder={`ตัวเลขที่อ่านได้ (แก้ไขได้) หรือเว้นว่างเพื่อเก็บเป็น PENDING_OCR`}
                    className="w-full rounded-xl border-2 border-[#0B3D91]/30 bg-white px-4 py-3 font-mono text-xl font-bold text-slate-900 tabular-nums focus:border-[#0B3D91] focus:outline-none"
                  />
                  {ocrLoading && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>กำลังส่งภาพให้ OCR Worker อ่านตัวเลข...</span>
                    </div>
                  )}
                  {!ocrLoading && ocrStatus && (
                    <p
                      className={`mt-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
                        ocrFallbackPending
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {ocrStatus}
                    </p>
                  )}
                  {ocrRawReading && (
                    <p className="mt-1 break-all text-[10px] font-mono text-slate-500">
                      ค่าดิบ OCR (ocrRawReading): {ocrRawReading}
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">วันที่จด</label>
                  <input
                    type="date"
                    required
                    value={readingDate}
                    onChange={(e) => setReadingDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold tabular-nums focus:border-[#1565C0] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">แนบรูปหน้าปัด (ไม่บังคับ)</label>
                  <label className="flex h-[36px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-700 hover:border-[#0B3D91] hover:bg-blue-50/40">
                    <Camera className="h-3.5 w-3.5 text-[#0B3D91]" />
                    {readingPhoto ? 'เปลี่ยนรูปถ่าย' : 'ถ่ายรูปหน้าปัด'}
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoAttach} />
                  </label>
                </div>

                {readingPhoto && (
                  <div className="sm:col-span-2 flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-2.5">
                    <button
                      type="button"
                      onClick={() => setPreviewImageUrl(readingPhoto)}
                      className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white cursor-pointer"
                      title="แตะเพื่อดูรูปหน้าปัดเต็มจอ"
                    >
                      <img
                        src={readingPhoto}
                        alt="รูปหน้าปัดมิเตอร์ที่แนบ"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-[11px] font-semibold text-slate-700">
                        แนบรูปหน้าปัดแล้ว — สั่งสแกนตัวเลขจากรูปเดิมได้ทันที
                      </p>
                      <button
                        type="button"
                        data-testid="meter-ocr-scan-button"
                        disabled={ocrLoading}
                        onClick={() => void runOcrScan(readingPhoto)}
                        className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer transition"
                      >
                        {ocrLoading ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>กำลังสแกนตัวเลขจากรูป...</span>
                          </>
                        ) : hasScannedOnce ? (
                          <span>🔄 สแกนอีกครั้ง</span>
                        ) : (
                          <span>🔍 สแกนตัวเลขจากรูป</span>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {uploadBanner && <UploadProgressBanner progress={uploadBanner} />}

              {/* Live Calculation Preview */}
              {livePreview && (
                <div
                  className={`rounded-xl border p-3 ${
                    livePreview.isLower && !allowRollover
                      ? 'border-amber-300 bg-amber-50'
                      : livePreview.anomalyFlag === 'HIGH_SPIKE'
                        ? 'border-rose-300 bg-rose-50'
                        : 'border-emerald-200 bg-emerald-50/70'
                  }`}
                >
                  {livePreview.isLower && !allowRollover ? (
                    <div className="space-y-2 text-xs text-amber-900">
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        เลขมิเตอร์น้อยกว่าครั้งก่อน ({(Number(recordingMeter.lastReading) || 0).toLocaleString('th-TH')})
                      </div>
                      <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowRollover}
                          onChange={(e) => setAllowRollover(e.target.checked)}
                          className="h-4 w-4 rounded border-amber-400"
                        />
                        ยืนยันว่ามีการเปลี่ยนมิเตอร์ใหม่ / เลขวนกลับเริ่มจาก 0
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">หน่วยที่ใช้รอบนี้</span>
                        <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          +{(Number(livePreview.usage) || 0).toLocaleString('th-TH')} {recordingMeter.unit}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">ค่าใช้จ่ายประมาณการ</span>
                        <span className="font-mono text-sm font-bold text-[#0B3D91] tabular-nums">
                          ฿{(Number(livePreview.estimatedCost) || 0).toLocaleString('th-TH')}
                        </span>
                      </div>
                      {livePreview.anomalyFlag === 'HIGH_SPIKE' && (
                        <div className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-rose-100/80 px-2.5 py-1.5 text-[11px] font-bold text-rose-800">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            ตรวจพบยอดใช้พุ่งผิดปกติ ({livePreview.anomalyReason}) — ระบบจะส่งแจ้งเตือน LINE อัตโนมัติหลังบันทึก
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">หมายเหตุ (ถ้ามี)</label>
                <input
                  type="text"
                  value={readingNote}
                  onChange={(e) => setReadingNote(e.target.value)}
                  placeholder="เช่น เช็กแล้วเปิดแอร์ห้องประชุมเพิ่ม / ปั๊มทำงานปกติ"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs focus:border-[#1565C0] focus:bg-white focus:outline-none"
                />
              </div>

              {readingError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {readingError}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRecordingMeter(null)}
                  className="flex-1 rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingReading || ocrLoading || Boolean(livePreview?.isLower && !allowRollover)}
                  className={`flex-[2] rounded-xl py-2.5 text-xs font-extrabold text-white disabled:opacity-50 cursor-pointer transition ${
                    isWaterRec
                      ? 'bg-sky-600 hover:bg-sky-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {savingReading
                    ? 'กำลังบันทึก...'
                    : ocrLoading
                      ? 'กำลังอ่านเลข OCR...'
                      : readingValue.trim() === ''
                        ? 'ยืนยัน & บันทึก (PENDING_OCR)'
                        : isOnline
                          ? isWaterRec
                            ? '💧 ยืนยัน & บันทึกมิเตอร์น้ำ'
                            : '⚡ ยืนยัน & บันทึกมิเตอร์ไฟ'
                          : 'ยืนยัน & บันทึก (คิวออฟไลน์)'}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {editingReading && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs">
          <div className="flex max-h-[96vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">เปิดภาพ & กรอกย้อนหลัง</p>
                <p className="text-[11px] text-slate-500">
                  {editingReading.meterCode} · {editingReading.meterName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReading(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid min-h-0 flex-1 gap-0 md:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
              <div className="flex min-h-[280px] items-center justify-center bg-slate-950 p-3">
                {editingReading.photoUrl ? (
                  <img
                    src={editingReading.photoUrl}
                    alt="รูปหน้าปัดมิเตอร์"
                    referrerPolicy="no-referrer"
                    className="max-h-[72vh] w-auto max-w-full object-contain"
                  />
                ) : (
                  <div className="text-xs text-slate-400">รายการนี้ไม่มีรูปหน้าปัด</div>
                )}
              </div>
              <form onSubmit={handleReadingEditSubmit} className="space-y-3 p-4">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-800">
                    เลขมิเตอร์ยืนยัน ({editingReading.unit})
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    autoFocus
                    value={editReadingValue}
                    onChange={(e) => setEditReadingValue(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#0B3D91]/30 px-3 py-3 font-mono text-xl font-bold"
                  />
                </div>
                {editingReading.ocrRawReading && (
                  <p className="break-all text-[10px] text-slate-500">
                    OCR ดิบ: {editingReading.ocrRawReading}
                  </p>
                )}
                {editingReading.editHistory?.length ? (
                  <div className="rounded-xl bg-slate-50 p-3 text-[10px] text-slate-600">
                    <p className="font-bold text-slate-800">ประวัติการแก้ล่าสุด</p>
                    {editingReading.editHistory.slice(-3).reverse().map((entry, index) => (
                      <p key={`${entry.timestamp}-${index}`} className="mt-1">
                        {(Number(entry.before) || 0).toLocaleString('th-TH')} → {(Number(entry.after) || 0).toLocaleString('th-TH')} · {entry.actor} ·{' '}
                        {formatThaiEditTimestamp(entry.timestamp)}
                      </p>
                    ))}
                  </div>
                ) : null}
                {editReadingError && (
                  <p className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-700">
                    {editReadingError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={savingEditReading || !onUpdateReading}
                  className="w-full rounded-xl bg-[#0B3D91] py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {savingEditReading ? 'กำลังบันทึก...' : 'ยืนยันและบันทึกประวัติแก้'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      <ImagePreviewModal
        imageUrl={previewImageUrl}
        caption="รูปถ่ายหน้าปัดมิเตอร์"
        onClose={() => setPreviewImageUrl(null)}
      />
    </div>
  );
};
