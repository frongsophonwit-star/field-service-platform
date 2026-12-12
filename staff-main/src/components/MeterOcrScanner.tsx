import React, { useState } from 'react';
import {
  sanitizeMeterDigits,
  evaluateMeterReading,
  buildMeterReadingCsv,
  type MeterReadingRecord,
  type UtilityMeterType,
} from '@field-service/contracts/meter-ocr';
import { Loader2, Camera, Edit3, X } from 'lucide-react';
import { fetchWithTimeout } from '../utils/safeHttp';
import { safeStorageGet, safeStorageSet } from '../utils/safeStorage';
import { compressImageFile } from '../utils/imageCompressor';
import { scanMeterImageWithOcr } from '../utils/meterOcrClient';

interface MeterOcrScannerProps {
  tenantId?: string;
  ocrEndpointUrl?: string;
  sheetWebhookUrl?: string;
}

type ExtendedMeterReadingRecord = MeterReadingRecord & {
  status?: 'RECORDED' | 'PENDING_OCR';
  ocrRawReading?: string;
  photoDataUrl?: string;
};

export const MeterOcrScanner: React.FC<MeterOcrScannerProps> = ({
  tenantId = 'default-tenant',
  ocrEndpointUrl = '',
  sheetWebhookUrl = '',
}) => {
  const [buildingZone, setBuildingZone] = useState('อาคาร A');
  const [roomNo, setRoomNo] = useState('401');
  const [meterType, setMeterType] = useState<UtilityMeterType>('WATER');
  const [prevReading, setPrevReading] = useState('120');
  const [detectedText, setDetectedText] = useState('');
  const [ocrRawReading, setOcrRawReading] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusTone, setStatusTone] = useState<'info' | 'ok' | 'pending'>('info');
  const [statusMsg, setStatusMsg] = useState('');
  const [reviewRecord, setReviewRecord] = useState<ExtendedMeterReadingRecord | null>(null);
  const [reviewInput, setReviewInput] = useState('');

  const [records, setRecords] = useState<ExtendedMeterReadingRecord[]>(() =>
    safeStorageGet<ExtendedMeterReadingRecord[]>('smart_meter_ocr_records_v1', [])
  );

  const preprocessAndScanImage = async (file: File) => {
    setIsProcessing(true);
    setOcrRawReading('');
    setStatusTone('info');
    setStatusMsg('กำลังบีบอัดภาพหน้าปัดมิเตอร์และส่งให้ OCR Worker...');

    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1024,
        maxHeight: 1024,
        maxSizeKB: 550,
      });
      setPreviewUrl(compressed.dataUrl);

      const ocrResult = await scanMeterImageWithOcr({
        imageBase64: compressed.dataUrl,
        meterCode: `${buildingZone}-${roomNo}`,
        meterType,
        endpointUrl: ocrEndpointUrl || undefined,
      });

      if (ocrResult.rawReading) {
        setOcrRawReading(ocrResult.rawReading);
      }

      if (ocrResult.ok && ocrResult.numericReading) {
        setDetectedText(ocrResult.numericReading);
        setStatusTone('ok');
        setStatusMsg('อ่านตัวเลขมิเตอร์อัตโนมัติสำเร็จ กรุณาตรวจสอบหรือแก้ไขก่อนกดยืนยัน & บันทึก');
      } else {
        setStatusTone('pending');
        setStatusMsg(
          'อ่านเลขไม่ชัดหรือไม่มีสัญญาณเน็ต — พิมพ์ตัวเลขเอง หรือกด "ยืนยัน & บันทึก" เพื่อเก็บเป็น PENDING_OCR ให้หัวหน้าช่างเปิดรูปกรอกย้อนหลังได้'
        );
      }
    } catch {
      setStatusTone('pending');
      setStatusMsg(
        'ไม่สามารถอ่านภาพอัตโนมัติได้ — พิมพ์ตัวเลขเอง หรือกด "ยืนยัน & บันทึก" เพื่อเก็บเป็น PENDING_OCR ได้ทันที'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveReading = async () => {
    const prev = Number(prevReading) || 0;
    const trimmedRoom = roomNo.trim() || 'GENERAL';
    const curr = detectedText.trim() ? sanitizeMeterDigits(detectedText) : null;
    const isPendingOcr = curr === null;

    const billingPeriod = new Date().toISOString().slice(0, 7);
    const evalResult = isPendingOcr
      ? {
          usage_units: 0,
          anomaly_status: 'OK' as const,
          anomaly_note: 'รอหัวหน้าช่างเปิดรูปยืนยันตัวเลข (PENDING_OCR)',
        }
      : evaluateMeterReading(prev, curr, meterType === 'WATER' ? 20 : 180);

    const newRecord: ExtendedMeterReadingRecord = {
      idempotency_key: `${billingPeriod}-${trimmedRoom}-${meterType}`,
      tenant_id: tenantId,
      building_zone: buildingZone,
      room_no: trimmedRoom,
      meter_type: meterType,
      billing_period: billingPeriod,
      previous_reading: prev,
      current_reading: isPendingOcr ? prev : curr,
      usage_units: evalResult.usage_units,
      ocr_raw_text: ocrRawReading || detectedText,
      ocrRawReading: ocrRawReading || undefined,
      photoDataUrl: previewUrl || undefined,
      status: isPendingOcr ? 'PENDING_OCR' : 'RECORDED',
      confidence_pct: isPendingOcr ? 0 : 95,
      anomaly_status: evalResult.anomaly_status,
      anomaly_note: evalResult.anomaly_note,
      recorded_at: new Date().toISOString(),
    };

    const updated = [
      newRecord,
      ...records.filter((r) => r.idempotency_key !== newRecord.idempotency_key),
    ];
    setRecords(updated);
    try {
      localStorage.setItem('smart_meter_ocr_records_v1', JSON.stringify(updated));
    } catch {
      // Ignore quota errors
    }

    if (isPendingOcr) {
      setStatusTone('pending');
      setStatusMsg(
        `บันทึกห้อง ${trimmedRoom} ในสถานะ PENDING_OCR เรียบร้อยแล้ว (หัวหน้าช่างสามารถเปิดรูปกรอกย้อนหลังได้)`
      );
    } else {
      setStatusTone('ok');
      setStatusMsg(
        evalResult.anomaly_status === 'OK'
          ? `บันทึกห้อง ${trimmedRoom} สำเร็จ (ใช้ไป ${(Number(evalResult.usage_units) || 0).toLocaleString('th-TH')} หน่วย)`
          : `บันทึกแล้วพร้อมแจ้งเตือน: ${evalResult.anomaly_note}`
      );
    }

    if (sheetWebhookUrl) {
      try {
        await fetchWithTimeout(sheetWebhookUrl, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'APPEND_METER_READING', record: newRecord }),
        });
      } catch {
        // เก็บไว้ใน localStorage แล้ว ซิงก์ภายหลังได้
      }
    }
  };

  const handleConfirmRetroactive = () => {
    if (!reviewRecord) return;
    const parsed = sanitizeMeterDigits(reviewInput);
    if (parsed === null) return;
    const evalResult = evaluateMeterReading(
      reviewRecord.previous_reading,
      parsed,
      reviewRecord.meter_type === 'WATER' ? 20 : 180
    );
    const updatedRecord: ExtendedMeterReadingRecord = {
      ...reviewRecord,
      current_reading: parsed,
      usage_units: evalResult.usage_units,
      status: 'RECORDED',
      anomaly_status: evalResult.anomaly_status,
      anomaly_note: evalResult.anomaly_note,
    };
    const nextList = records.map((r) =>
      r.idempotency_key === reviewRecord.idempotency_key ? updatedRecord : r
    );
    setRecords(nextList);
    try {
      localStorage.setItem('smart_meter_ocr_records_v1', JSON.stringify(nextList));
    } catch {
      // Ignore storage quota
    }
    setReviewRecord(null);
    setReviewInput('');
    setStatusTone('ok');
    setStatusMsg(`ยืนยันเลขย้อนหลังห้อง ${reviewRecord.room_no} (${(Number(parsed) || 0).toLocaleString('th-TH')}) เรียบร้อยแล้ว`);
  };

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const csv = buildMeterReadingCsv(records);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meter_readings_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      id="staff-meter-ocr-section"
      className="rounded-2xl border border-slate-700 bg-slate-900 p-4 text-slate-100 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-3">
        <div>
          <h3 className="text-lg font-bold text-slate-50 flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-400" />
            Smart Utility Meter OCR
          </h3>
          <p className="text-xs text-slate-400">
            ถ่ายภาพหน้าปัดมิเตอร์น้ำ-ไฟ ส่งอ่านตัวเลขอัตโนมัติผ่าน OCR Worker (หากอ่านไม่ออกบันทึก PENDING_OCR ได้ทันที)
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={records.length === 0}
          className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-40"
        >
          ส่งออก CSV ({(Number(records.length) || 0).toLocaleString('th-TH')})
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <input
          value={buildingZone}
          onChange={(e) => setBuildingZone(e.target.value)}
          placeholder="อาคาร/โซน"
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
        />
        <input
          value={roomNo}
          onChange={(e) => setRoomNo(e.target.value)}
          placeholder="เลขห้อง (เช่น 401)"
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
        />
        <select
          value={meterType}
          onChange={(e) => setMeterType(e.target.value as UtilityMeterType)}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
        >
          <option value="WATER">มิเตอร์น้ำ (m³)</option>
          <option value="ELECTRIC">มิเตอร์ไฟ (kWh)</option>
        </select>
        <input
          type="number"
          value={prevReading}
          onChange={(e) => setPrevReading(e.target.value)}
          placeholder="เลขเดือนก่อน"
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-white"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400">
          {isProcessing ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Camera className="h-4 w-4" />
          )}
          <span>{isProcessing ? 'กำลังอ่านเลข OCR...' : 'ถ่ายภาพหน้าปัดมิเตอร์'}</span>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            disabled={isProcessing}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void preprocessAndScanImage(f);
            }}
          />
        </label>

        <input
          type="text"
          inputMode="decimal"
          value={detectedText}
          onChange={(e) => setDetectedText(e.target.value)}
          placeholder="ตัวเลขที่อ่านได้ (แก้ไขได้)"
          aria-label="ตัวเลขที่อ่านได้ (แก้ไขได้)"
          className="flex-1 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-base font-mono font-bold text-amber-300"
        />

        <button
          type="button"
          onClick={() => void handleSaveReading()}
          disabled={isProcessing}
          className="min-h-[44px] rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          {detectedText.trim() ? 'ยืนยัน & บันทึก' : 'ยืนยัน & บันทึก (PENDING_OCR)'}
        </button>
      </div>

      {isProcessing && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {!isProcessing && statusMsg && (
        <p
          className={`rounded-lg px-3 py-2 text-xs font-medium ${
            statusTone === 'ok'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
          }`}
        >
          {statusMsg}
        </p>
      )}

      {ocrRawReading && (
        <p className="text-[11px] font-mono text-slate-400 break-all">
          ค่าดิบจาก OCR Worker (ocrRawReading): {ocrRawReading}
        </p>
      )}

      {previewUrl && (
        <img
          src={previewUrl}
          alt="Meter preview"
          className="max-h-40 rounded-lg border border-slate-700 object-contain"
        />
      )}

      {records.length > 0 && (
        <div className="max-h-60 overflow-auto rounded-lg border border-slate-700">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800 text-slate-300">
              <tr>
                <th className="p-2">ห้อง</th>
                <th className="p-2">ประเภท</th>
                <th className="p-2">เดิม → ใหม่</th>
                <th className="p-2">ใช้ไป</th>
                <th className="p-2">สถานะ</th>
                <th className="p-2 text-right">ตรวจย้อนหลัง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {records.map((r) => (
                <tr key={r.idempotency_key}>
                  <td className="p-2 font-semibold">{r.room_no}</td>
                  <td className="p-2">{r.meter_type === 'WATER' ? 'น้ำ' : 'ไฟ'}</td>
                  <td className="p-2 font-mono">
                    {(Number(r.previous_reading) || 0).toLocaleString('th-TH')} →{' '}
                    {r.status === 'PENDING_OCR'
                      ? 'รอตรวจ'
                      : (Number(r.current_reading) || 0).toLocaleString('th-TH')}
                  </td>
                  <td className="p-2 font-mono font-bold text-emerald-400">
                    {r.status === 'PENDING_OCR'
                      ? '-'
                      : (Number(r.usage_units) || 0).toLocaleString('th-TH')}
                  </td>
                  <td className="p-2">
                    {r.status === 'PENDING_OCR' ? (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        PENDING_OCR
                      </span>
                    ) : (
                      <span className={r.anomaly_status === 'OK' ? 'text-emerald-400' : 'text-rose-400'}>
                        {r.anomaly_status}
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewRecord(r);
                        setReviewInput(r.status === 'PENDING_OCR' ? '' : String(r.current_reading));
                      }}
                      className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-slate-700"
                    >
                      <Edit3 className="h-3 w-3" />
                      เปิดรูป/กรอก
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {reviewRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-4 space-y-3 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">
                เปิดภาพ & กรอกเลขย้อนหลัง ({reviewRecord.building_zone} ห้อง {reviewRecord.room_no})
              </div>
              <button
                type="button"
                onClick={() => setReviewRecord(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {reviewRecord.photoDataUrl ? (
              <img
                src={reviewRecord.photoDataUrl}
                alt="Meter retroactive review"
                className="max-h-56 w-full rounded-lg border border-slate-700 object-contain bg-black"
              />
            ) : (
              <p className="text-xs text-slate-400">รายการนี้ไม่มีภาพแนบ</p>
            )}
            {reviewRecord.ocrRawReading && (
              <p className="text-[11px] font-mono text-slate-400">
                OCR ดิบ: {reviewRecord.ocrRawReading}
              </p>
            )}
            <input
              type="text"
              inputMode="decimal"
              value={reviewInput}
              onChange={(e) => setReviewInput(e.target.value)}
              placeholder="กรอกเลขมิเตอร์ที่ถูกต้อง"
              className="w-full rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-base font-mono font-bold text-amber-300"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewRecord(null)}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-300"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmRetroactive}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                ยืนยันเลขย้อนหลัง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
