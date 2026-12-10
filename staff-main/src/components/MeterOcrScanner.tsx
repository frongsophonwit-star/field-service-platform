import React, { useState, useRef } from 'react';
import {
  sanitizeMeterDigits,
  evaluateMeterReading,
  buildMeterReadingCsv,
  type MeterReadingRecord,
  type UtilityMeterType,
} from '../../../packages/contracts/src/meter-ocr';

interface MeterOcrScannerProps {
  tenantId?: string;
  ocrEndpointUrl?: string; // ใส่ URL ของ Cloudflare Worker / Gemini Vision Proxy เมื่อพร้อม
  sheetWebhookUrl?: string; // ใส่ URL ของ Google Apps Script Code.gs สำหรับซิงก์ลงชีต
}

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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [records, setRecords] = useState<MeterReadingRecord[]>(() => {
    try {
      const saved = localStorage.getItem('smart_meter_ocr_records_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const preprocessAndScanImage = async (file: File) => {
    setIsProcessing(true);
    setStatusMsg('กำลังปรับคอนทราสต์และย่อขนาดภาพ...');
    const imgUrl = URL.createObjectURL(file);
    setPreviewUrl(imgUrl);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = imgUrl;
      });

      const canvas = canvasRef.current ?? document.createElement('canvas');
      const maxWidth = 800;
      const scale = Math.min(1, maxWidth / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');

      let base64Image = '';
      if (ctx) {
        ctx.filter = 'grayscale(100%) contrast(150%)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        base64Image = canvas.toDataURL('image/jpeg', 0.75);
      }

      if (ocrEndpointUrl && base64Image) {
        setStatusMsg('กำลังส่งภาพไปแกะตัวเลขด้วย Vision OCR...');
        const res = await fetch(ocrEndpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image_base64: base64Image, meter_type: meterType }),
        });
        if (!res.ok) throw new Error(`OCR API error (${res.status})`);
        const data = await res.json();
        const parsed = sanitizeMeterDigits(String(data.text ?? data.reading ?? ''));
        setDetectedText(parsed !== null ? String(parsed) : '');
        setStatusMsg(parsed !== null ? '✅ แกะตัวเลขสำเร็จ กรุณาตรวจสอบและกดบันทึก' : '⚠️ อ่านเลขไม่ชัด กรุณาพิมพ์ยืนยัน');
      } else {
        setStatusMsg('📷 บีบอัดภาพพร้อมแล้ว (โหมดออฟไลน์: กรอกเลขจากภาพหรือเชื่อมต่อ OCR Endpoint)');
      }
    } catch (err) {
      setStatusMsg(`⚠️ แกะตัวเลขอัตโนมัติไม่สำเร็จ (${err instanceof Error ? err.message : 'Error'}) — กรอกเลขยืนยันด้วยมือได้ทันที`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveReading = async () => {
    const prev = Number(prevReading) || 0;
    const curr = sanitizeMeterDigits(detectedText);
    if (!roomNo.trim() || curr === null) {
      setStatusMsg('⚠️ กรุณาระบุเลขห้องและตัวเลขมิเตอร์ให้ถูกต้อง');
      return;
    }

    const billingPeriod = new Date().toISOString().slice(0, 7);
    const evalResult = evaluateMeterReading(prev, curr, meterType === 'WATER' ? 20 : 180);
    const newRecord: MeterReadingRecord = {
      idempotency_key: `${billingPeriod}-${roomNo.trim()}-${meterType}`,
      tenant_id: tenantId,
      building_zone: buildingZone,
      room_no: roomNo.trim(),
      meter_type: meterType,
      billing_period: billingPeriod,
      previous_reading: prev,
      current_reading: curr,
      usage_units: evalResult.usage_units,
      ocr_raw_text: detectedText,
      confidence_pct: ocrEndpointUrl ? 95 : 100,
      anomaly_status: evalResult.anomaly_status,
      anomaly_note: evalResult.anomaly_note,
      recorded_at: new Date().toISOString(),
    };

    const updated = [newRecord, ...records.filter((r) => r.idempotency_key !== newRecord.idempotency_key)];
    setRecords(updated);
    localStorage.setItem('smart_meter_ocr_records_v1', JSON.stringify(updated));
    setStatusMsg(
      evalResult.anomaly_status === 'OK'
        ? `✅ บันทึกห้อง ${roomNo} สำเร็จ (ใช้ไป ${evalResult.usage_units} หน่วย)`
        : `⚠️ บันทึกแล้วแต่พบแจ้งเตือน: ${evalResult.anomaly_note}`
    );

    if (sheetWebhookUrl) {
      try {
        await fetch(sheetWebhookUrl, {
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
    <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-3">
        <div>
          <h3 className="text-lg font-bold text-slate-50">📷 Smart Utility Meter OCR</h3>
          <p className="text-xs text-slate-400">ถ่ายภาพเลขมิเตอร์น้ำ-ไฟคอนโด แปลงเป็นตัวเลข ตรวจจุดผิดปกติ และสรุปเข้าชีต</p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={records.length === 0}
          className="rounded-lg bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-40"
        >
          📥 ส่งออก CSV ({records.length})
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
          <option value="WATER">💧 มิเตอร์น้ำ (m³)</option>
          <option value="ELECTRIC">⚡ มิเตอร์ไฟ (kWh)</option>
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
        <label className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400">
          📸 ถ่ายภาพหน้าปัดมิเตอร์
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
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
          className="flex-1 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2.5 text-base font-mono font-bold text-amber-300"
        />

        <button
          type="button"
          onClick={handleSaveReading}
          disabled={isProcessing}
          className="rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          💾 ยืนยัน & บันทึก
        </button>
      </div>

      {statusMsg && <p className="text-xs font-medium text-amber-300">{statusMsg}</p>}
      <canvas ref={canvasRef} className="hidden" />
      {previewUrl && (
        <img src={previewUrl} alt="Meter preview" className="max-h-40 rounded-lg border border-slate-700 object-contain" />
      )}

      {records.length > 0 && (
        <div className="max-h-56 overflow-auto rounded-lg border border-slate-700">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-800 text-slate-300">
              <tr>
                <th className="p-2">ห้อง</th>
                <th className="p-2">ประเภท</th>
                <th className="p-2">เดิม → ใหม่</th>
                <th className="p-2">ใช้ไป</th>
                <th className="p-2">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {records.map((r) => (
                <tr key={r.idempotency_key}>
                  <td className="p-2 font-semibold">{r.room_no}</td>
                  <td className="p-2">{r.meter_type === 'WATER' ? 'น้ำ' : 'ไฟ'}</td>
                  <td className="p-2 font-mono">{r.previous_reading} → {r.current_reading}</td>
                  <td className="p-2 font-mono font-bold text-emerald-400">{r.usage_units}</td>
                  <td className="p-2">
                    <span className={r.anomaly_status === 'OK' ? 'text-emerald-400' : 'text-rose-400'}>
                      {r.anomaly_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
