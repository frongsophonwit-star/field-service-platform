import { ChangeEvent, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShoppingBag,
  Upload,
  X,
} from 'lucide-react';
import type { GearProductItem } from '../types/commerceHub';
import type { MotorcycleItem } from '../utils/motorcycleLogic';
import type {
  AffiliatePartnerItem,
  VehicleAffiliatePartnerItem,
} from '../utils/spreadsheetImporter';
import {
  appendWebImportAuditLog,
  buildIdempotencyKey,
  convertAffiliateToGearProduct,
  downloadCsvTemplate,
  downloadCsvTemplatesAll,
  fetchGoogleSheetsCsv,
  getWebImportIdempotencyKeys,
  parseSpreadsheetCsv,
  parseSpreadsheetFiles,
  recordWebImportIdempotencyKeys,
  SpreadsheetImportAnalysis,
  SpreadsheetImportTarget,
  upsertRecordsById,
} from '../utils/spreadsheetImporter';

type ImportPreviewItem =
  | GearProductItem
  | MotorcycleItem
  | VehicleAffiliatePartnerItem
  | AffiliatePartnerItem;

interface SpreadsheetImportModalProps {
  target: SpreadsheetImportTarget;
  onClose: () => void;
  onConfirm: (
    items:
      | GearProductItem[]
      | MotorcycleItem[]
      | VehicleAffiliatePartnerItem[]
      | AffiliatePartnerItem[]
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onMoveTarget: () => void;
}

function itemLabel(item: ImportPreviewItem): string {
  if ('name' in item) return item.name || '-';
  if ('productName' in item) return item.productName || '-';
  if ('vehicleTitle' in item) return item.vehicleTitle || '-';
  return `${item.brand || ''} ${item.model || ''}`.trim() || '-';
}

function itemSubtitle(item: ImportPreviewItem): string {
  if ('productName' in item) {
    return [item.shopName, item.category].filter(Boolean).join(' · ');
  }
  if ('category' in item && typeof item.category === 'string') {
    return item.category;
  }
  return '';
}

function formatItemPrice(item: ImportPreviewItem): string {
  if ('priceRange' in item) {
    return item.priceRange ? String(item.priceRange) : '฿0';
  }
  const raw = 'price' in item ? item.price : item.cashPriceThb;
  return `฿${(Number(raw) || 0).toLocaleString('th-TH')}`;
}

function itemImageUrl(item: ImportPreviewItem): string {
  if ('imageUrl' in item && typeof item.imageUrl === 'string') {
    return item.imageUrl.trim();
  }
  if ('mainImageUrl' in item && typeof item.mainImageUrl === 'string') {
    return item.mainImageUrl.trim();
  }
  return '';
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
  const [syncBadge, setSyncBadge] = useState<'Synced to Server/Worker' | 'Local Device Only' | null>(null);
  const [brokenPreviewImages, setBrokenPreviewImages] = useState<Record<string, boolean>>({});

  const isAffiliateIntoGear =
    target === 'gear' &&
    !(analysis?.gearItems?.length) &&
    (analysis?.affiliateItems?.length || 0) > 0;

  const items: ImportPreviewItem[] =
    target === 'gear'
      ? analysis?.gearItems?.length
        ? analysis.gearItems
        : analysis?.affiliateItems || []
      : target === 'affiliate'
        ? analysis?.affiliateItems || []
        : target === 'motorcycle'
          ? analysis?.motorcycleItems || []
          : target === 'vehicleAffiliate'
            ? analysis?.vehicleAffiliateItems || []
            : [];

  const wrongTarget =
    !isAffiliateIntoGear &&
    Boolean(analysis?.target && analysis.target !== target);

  const applyAnalysis = (
    nextAnalysis: SpreadsheetImportAnalysis,
    label: string
  ) => {
    setAnalysis(nextAnalysis);
    setSourceLabel(label);
    setError(nextAnalysis.errors[0] || null);
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setBusy(true);
    setError(null);
    try {
      applyAnalysis(
        await parseSpreadsheetFiles(files, target),
        files.map((file) => file.name).join(', ')
      );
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
      const rawPayload = isAffiliateIntoGear
        ? (analysis?.affiliateItems || []).map(convertAffiliateToGearProduct)
        : (items as
            | GearProductItem[]
            | MotorcycleItem[]
            | VehicleAffiliatePartnerItem[]
            | AffiliatePartnerItem[]);

      // Upsert by ID + idempotency_key deduplication to prevent duplicate imports
      const existingKeys = getWebImportIdempotencyKeys();
      const deduped = upsertRecordsById<ImportPreviewItem>([], rawPayload, {
        getId: (item) => String(item.id || ''),
        getIdempotencyKey: (item) =>
          buildIdempotencyKey(target, item.id, itemLabel(item), formatItemPrice(item)),
        existingIdempotencyKeys: existingKeys,
      });

      const payloadToSave = (
        deduped.merged.length > 0 ? deduped.merged : rawPayload
      ) as
        | GearProductItem[]
        | MotorcycleItem[]
        | VehicleAffiliatePartnerItem[]
        | AffiliatePartnerItem[];

      const res = await onConfirm(payloadToSave);
      if (!res.ok) {
        setError(res.error || 'นำเข้าข้อมูลไม่สำเร็จ');
        return;
      }

      recordWebImportIdempotencyKeys(deduped.appliedIdempotencyKeys);
      appendWebImportAuditLog({
        target,
        sourceName: sourceLabel || 'spreadsheet',
        totalRows: items.length,
        validCount: analysis?.validCount ?? items.length,
        errorCount: analysis?.errorCount ?? 0,
        insertedCount: deduped.insertedCount,
        updatedCount: deduped.updatedCount,
        deduplicatedCount: deduped.deduplicatedCount,
        syncMode: 'LOCAL_DEVICE_ONLY',
        idempotencyBatchKey: analysis?.idempotencyBatchKey || buildIdempotencyKey(target, sourceLabel),
      });
      setSyncBadge('Local Device Only');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ');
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
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-slate-100 shadow-2xl border border-slate-300">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-slate-900 border-b border-slate-700 px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              พรีวิวข้อมูลก่อนนำเข้า
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              ตรวจสอบรายการและราคา แล้วกดยืนยันนำเข้า
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-950 bg-amber-500 rounded-xl hover:bg-orange-600 cursor-pointer">
              <Upload className="w-4 h-4" aria-hidden="true" />
              เลือกไฟล์ CSV / Excel
              <input
                type="file"
                multiple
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
            <button
              type="button"
              onClick={downloadCsvTemplatesAll}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-900 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              📄 โหลดไฟล์แม่แบบ CSV ทุกหมวด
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
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 border border-sky-700 rounded-lg hover:bg-sky-700 disabled:opacity-60"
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 shrink-0 text-blue-700" aria-hidden="true" />
                  <span className="text-xs font-semibold text-slate-700 truncate">
                    {sourceLabel}
                  </span>
                  {(analysis.sheetCount || 1) > 1 && (
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                      {analysis.sheetCount} ชีต
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                    ผ่าน {(Number(analysis.validCount ?? items.length) || 0).toLocaleString('th-TH')} แถว
                  </span>
                  {(analysis.errorCount || 0) > 0 && (
                    <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-bold text-rose-800">
                      ผิดพลาด {(Number(analysis.errorCount) || 0).toLocaleString('th-TH')} แถว
                    </span>
                  )}
                  <span className="text-sm font-bold text-navy-900">
                    รวม {(Number(items.length) || 0).toLocaleString('th-TH')} รายการ
                  </span>
                </div>
              </div>
              {syncBadge && (
                <div className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                  สถานะซิงก์: {syncBadge}
                </div>
              )}
              {analysis.warnings && analysis.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 space-y-1">
                  {analysis.warnings.map((w, idx) => (
                    <p key={idx}>{w}</p>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    ['gear', 'คลังอะไหล่'],
                    ['motorcycle', 'โชว์รูมรถ'],
                    ['software', 'โค้ด & เช่า'],
                    ['affiliate', 'ร้านพาร์ทเนอร์'],
                    ['vehicleAffiliate', 'รถพาร์ทเนอร์'],
                    ['diagnostic', 'ฐานความรู้ซ่อม'],
                  ] as const
                ).map(([key, label]) => (
                  <div
                    key={key}
                    className="rounded-lg border border-slate-300 bg-slate-100 px-3 py-2"
                  >
                    <p className="text-[10px] text-slate-600">{label}</p>
                    <p className="font-mono text-sm font-bold text-slate-900">
                      {analysis.categoryCounts[key]} รายการ
                    </p>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left w-12">รูป</th>
                      <th className="px-3 py-2 text-left">ชื่อสินค้า / รุ่นรถ</th>
                      <th className="px-3 py-2 text-right">ราคา</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => {
                      const subtitle = itemSubtitle(item);
                      const thumbUrl = itemImageUrl(item);
                      const imgKey = `${item.id}:${thumbUrl}`;
                      return (
                        <tr key={item.id} className="border-t border-slate-100">
                          <td className="px-3 py-2 align-middle">
                            <div className="w-10 h-10 rounded-lg bg-slate-200 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                              {thumbUrl && !brokenPreviewImages[imgKey] ? (
                                <img
                                  src={thumbUrl}
                                  alt={itemLabel(item)}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setBrokenPreviewImages((prev) => ({ ...prev, [imgKey]: true }))
                                  }
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ShoppingBag className="w-4 h-4 text-slate-400" aria-hidden="true" />
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            <div>{itemLabel(item)}</div>
                            {subtitle && (
                              <div className="text-[11px] font-normal text-slate-500">
                                {subtitle}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right text-slate-700 whitespace-nowrap">
                            {formatItemPrice(item)}
                          </td>
                        </tr>
                      );
                    })}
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
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 rounded-lg hover:bg-orange-600 disabled:opacity-50"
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
