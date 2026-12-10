import { ChangeEvent, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type { GearProductItem } from '../types/commerceHub';
import type { MotorcycleItem } from '../utils/motorcycleLogic';
import {
  downloadCsvTemplate,
  fetchGoogleSheetsCsv,
  parseSpreadsheetCsv,
  parseSpreadsheetFile,
  SpreadsheetImportAnalysis,
  SpreadsheetImportTarget,
} from '../utils/spreadsheetImporter';

interface SpreadsheetImportModalProps {
  target: SpreadsheetImportTarget;
  onClose: () => void;
  onConfirm: (
    items: GearProductItem[] | MotorcycleItem[]
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onMoveTarget: () => void;
}

function itemLabel(item: GearProductItem | MotorcycleItem): string {
  return 'name' in item ? item.name : `${item.brand} ${item.model}`;
}

function itemPrice(item: GearProductItem | MotorcycleItem): number {
  return 'price' in item ? item.price : item.cashPriceThb;
}

export function SpreadsheetImportModal({
  target,
  onClose,
  onConfirm,
  onMoveTarget,
}: SpreadsheetImportModalProps) {
  const [analysis, setAnalysis] = useState<SpreadsheetImportAnalysis | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [googleSheetUrl, setGoogleSheetUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const items =
    target === 'gear'
      ? analysis?.gearItems || []
      : analysis?.motorcycleItems || [];
  const wrongTarget = Boolean(
    analysis?.target && analysis.target !== target
  );

  const applyAnalysis = (
    nextAnalysis: SpreadsheetImportAnalysis,
    label: string
  ) => {
    setAnalysis(nextAnalysis);
    setSourceLabel(label);
    setError(nextAnalysis.errors[0] || null);
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      applyAnalysis(await parseSpreadsheetFile(file, target), file.name);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ที่เลือกได้'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFetchGoogleSheet = async () => {
    if (!googleSheetUrl.trim()) {
      setError('กรุณาวางลิงก์ Google Sheets ก่อน');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const csv = await fetchGoogleSheetsCsv(googleSheetUrl);
      applyAnalysis(
        parseSpreadsheetCsv(csv, target),
        googleSheetUrl.trim()
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!items.length || wrongTarget) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await onConfirm(items);
      if (!res.ok) {
        setError(res.error || 'นำเข้าข้อมูลไม่สำเร็จ');
        return;
      }
      onClose();
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="พรีวิวข้อมูลก่อนนำเข้า"
      className="fixed inset-0 z-[100] bg-slate-950/55 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-white border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-navy-900">
              พรีวิวข้อมูลก่อนนำเข้า
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ตรวจสอบรายการและราคา แล้วกดยืนยันนำเข้า
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-navy-900 rounded-xl hover:bg-navy-800 cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              เลือกไฟล์ CSV / Excel
              <input
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFile}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => downloadCsvTemplate(target)}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-navy-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              โหลดไฟล์ตัวอย่าง (.csv)
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              value={googleSheetUrl}
              onChange={(event) => setGoogleSheetUrl(event.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/... หรือลิงก์ CSV"
              className="flex-1 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleFetchGoogleSheet}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              ดึงข้อมูลจาก Google Sheets
            </button>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          {wrongTarget && (
            <div className="rounded-xl border border-orange-300 bg-orange-50 p-4 text-sm text-orange-950">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-5 h-5 shrink-0 text-orange-600" aria-hidden="true" />
                <div className="space-y-3">
                  <p className="font-bold">ตรวจพบข้อมูลคนละหมวดกับแท็บนี้</p>
                  <p className="text-xs">
                    ระบบกันไม่ให้ข้อมูลลงผิดตาราง กรุณาย้ายไปนำเข้าในหมวดที่ถูกต้อง
                  </p>
                  <button
                    type="button"
                    onClick={onMoveTarget}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-orange-600 rounded-lg hover:bg-orange-700"
                  >
                    ย้ายไปนำเข้าในหมวดที่ถูกต้องทันที
                  </button>
                </div>
              </div>
            </div>
          )}

          {analysis && !wrongTarget && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span className="text-xs font-semibold text-slate-700">
                    {sourceLabel}
                  </span>
                </div>
                <span className="text-sm font-bold text-navy-900">
                  {items.length} รายการ
                </span>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">ชื่อสินค้า / รุ่นรถ</th>
                      <th className="px-3 py-2 text-right">ราคา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {itemLabel(item)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-700">
                          ฿{itemPrice(item).toLocaleString('th-TH')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={!items.length || wrongTarget || confirming}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
            >
              {confirming && (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              )}
              ยืนยันนำเข้า
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
