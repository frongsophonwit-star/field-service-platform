import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  evaluateCsvChannelAndLinks,
  validateSafeExternalUrl,
  type CsvImportPreviewRow,
} from '../utils/marketplaceMatcher';
import type { MarketplaceName, ProductCatalogItem } from '../types/engineering';

interface AdminCsvPreviewModalProps {
  fileName: string;
  rows: CsvImportPreviewRow[];
  existingProducts: ProductCatalogItem[];
  importing: boolean;
  onChangeRows: (nextRows: CsvImportPreviewRow[]) => void;
  onConfirmImport: () => void;
  onClose: () => void;
}

export function AdminCsvPreviewModal({
  fileName,
  rows,
  existingProducts,
  importing,
  onChangeRows,
  onConfirmImport,
  onClose,
}: AdminCsvPreviewModalProps) {
  const selectedRows = rows.filter((r) => r.selected);
  const mismatchCount = selectedRows.filter((r) => r.hasMismatchWarning).length;
  const duplicateCount = rows.filter((r) => r.isDuplicate).length;

  const updateRowChannel = (rowIndex: number, nextChannel: MarketplaceName) => {
    onChangeRows(
      rows.map((r) => {
        if (r.rowIndex !== rowIndex) return r;
        const partNo = (r.draft.partNumber || '').trim();
        const isDuplicate = existingProducts.some(
          (p) =>
            p.partNumber.toUpperCase() === partNo.toUpperCase() &&
            p.marketplace === nextChannel
        );
        const linkEval = evaluateCsvChannelAndLinks(
          nextChannel,
          r.draft.productUrl || '',
          r.draft.affiliateUrl || ''
        );
        return {
          ...r,
          marketplace: nextChannel,
          draft: { ...r.draft, marketplace: nextChannel },
          effectiveUrl: linkEval.effectiveUrl,
          hasMismatchWarning: linkEval.hasMismatchWarning,
          warnings: linkEval.warnings,
          isDuplicate,
          selected: isDuplicate ? false : r.selected,
        };
      })
    );
  };

  const toggleRowSelection = (rowIndex: number) => {
    onChangeRows(
      rows.map((r) => (r.rowIndex === rowIndex ? { ...r, selected: !r.selected } : r))
    );
  };

  const toggleSelectAll = (checked: boolean) => {
    onChangeRows(rows.map((r) => ({ ...r, selected: checked && !r.isDuplicate })));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="ตรวจสอบข้อมูล CSV ก่อนนำเข้า"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[11px] font-mono text-sky-700">CSV Import Pre-Check · {fileName}</p>
            <h2 className="text-base font-semibold text-slate-900 mt-0.5">
              ตรวจสอบช่องทางขายและลิงก์ก่อนยืนยันนำเข้า CSV
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              สามารถสลับช่องทางขาย (Shopee / Lazada / ร้านของฉัน) หรือติ๊กข้ามรายการที่ไม่ต้องการได้ก่อนบันทึกลง Firestore
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Mismatch Warning Banner */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-medium text-slate-800">
              อ่านได้ทั้งหมด {rows.length} แถว
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-medium text-emerald-900">
              เลือกนำเข้า {selectedRows.length} รายการ
            </span>
            {duplicateCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-medium text-slate-700">
                ซ้ำกับรายการเดิม {duplicateCount} แถว
              </span>
            )}
            {mismatchCount > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 font-semibold text-amber-900 inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                พบช่องทางขายไม่ตรงกับลิงก์ {mismatchCount} รายการ
              </span>
            )}
          </div>

          {mismatchCount > 0 && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                กรุณาตรวจสอบแถวที่มีป้ายเตือนสีเหลืองด้านล่าง แล้วแก้ช่องทางขายให้ตรงกับลิงก์ (Shopee / Lazada / ร้านของฉัน) ก่อนกดยืนยันนำเข้า
              </span>
            </div>
          )}
        </div>

        {/* Preview Table */}
        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
              <tr>
                <th className="py-2.5 px-3 w-10">
                  <input
                    type="checkbox"
                    checked={
                      rows.some((r) => !r.isDuplicate) &&
                      rows.filter((r) => !r.isDuplicate).every((r) => r.selected)
                    }
                    onChange={(e) => toggleSelectAll(e.target.checked)}
                    aria-label="เลือกทั้งหมด"
                  />
                </th>
                <th className="py-2.5 px-3 font-semibold">#</th>
                <th className="py-2.5 px-3 font-semibold">สินค้า &amp; รหัสรุ่น (PN)</th>
                <th className="py-2.5 px-3 font-semibold">ช่องทางขาย (ปรับแก้ได้)</th>
                <th className="py-2.5 px-3 font-semibold">ลิงก์สินค้า / Affiliate</th>
                <th className="py-2.5 px-3 font-semibold text-right">ราคา / สต็อก</th>
                <th className="py-2.5 px-3 font-semibold">สถานะตรวจสอบ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row) => {
                const isSafeLink =
                  Boolean(row.effectiveUrl) && validateSafeExternalUrl(row.effectiveUrl).valid;
                return (
                  <tr
                    key={row.rowIndex}
                    className={`align-top ${
                      row.isDuplicate
                        ? 'bg-slate-50/70 opacity-65'
                        : row.hasMismatchWarning
                          ? 'bg-amber-50/40'
                          : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={row.isDuplicate || importing}
                        onChange={() => toggleRowSelection(row.rowIndex)}
                        aria-label={`เลือกแถวที่ ${row.rowIndex}`}
                      />
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{row.rowIndex}</td>
                    <td className="py-2.5 px-3 min-w-[200px]">
                      <p className="font-medium text-slate-900 line-clamp-2">
                        {row.draft.productName}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                        PN: {row.draft.partNumber}
                        {row.draft.brand ? ` · ${row.draft.brand}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 min-w-[165px]">
                      <select
                        value={row.marketplace}
                        disabled={importing}
                        onChange={(e) =>
                          updateRowChannel(row.rowIndex, e.target.value as MarketplaceName)
                        }
                        className={`w-full px-2.5 py-1.5 text-xs font-medium border rounded-lg bg-white ${
                          row.hasMismatchWarning
                            ? 'border-amber-400 text-amber-950'
                            : 'border-slate-300 text-slate-900'
                        }`}
                      >
                        <option value="Shopee Thailand">Shopee Thailand</option>
                        <option value="Lazada Thailand">Lazada Thailand</option>
                        <option value="Personal Store">ร้านของฉัน (Personal)</option>
                        <option value="Manual Catalog">Catalog ทั่วไป</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3 max-w-[260px]">
                      {row.effectiveUrl ? (
                        isSafeLink ? (
                          <a
                            href={row.effectiveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-700 hover:underline break-all font-mono text-[11px] line-clamp-2"
                          >
                            <span className="truncate max-w-[220px]">{row.effectiveUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : (
                          <span className="font-mono text-[11px] text-red-700 break-all">
                            {row.effectiveUrl}
                          </span>
                        )
                      ) : (
                        <span className="text-slate-400 italic">ไม่มีลิงก์</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <p className="font-semibold text-slate-900">
                        {row.draft.price && row.draft.price > 0
                          ? `฿${(Number(row.draft.price) || 0).toLocaleString('th-TH')}`
                          : '—'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        สต็อก {typeof row.draft.stockQty === 'number' ? row.draft.stockQty : 0}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 min-w-[180px] space-y-1">
                      {row.isDuplicate ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border text-slate-600 bg-slate-100 border-slate-200">
                          ซ้ำกับรายการเดิม (ข้าม)
                        </span>
                      ) : row.warnings.length === 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border text-emerald-800 bg-emerald-50 border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          พร้อมนำเข้า
                        </span>
                      ) : (
                        row.warnings.map((w, i) => (
                          <p
                            key={i}
                            className={`text-[11px] px-2 py-0.5 rounded border ${
                              row.hasMismatchWarning
                                ? 'text-amber-900 bg-amber-50 border-amber-200 font-medium'
                                : 'text-slate-600 bg-slate-50 border-slate-200'
                            }`}
                          >
                            {w}
                          </p>
                        ))
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-600">
            ระบบจะนำเข้าเฉพาะแถวที่ติ๊กเลือก ({selectedRows.length} จาก {rows.length} แถว)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg min-h-[40px]"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={importing || selectedRows.length === 0}
              onClick={onConfirmImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg min-h-[40px]"
            >
              {importing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  กำลังนำเข้าสินค้า...
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  ยืนยันนำเข้า {selectedRows.length} รายการ
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
