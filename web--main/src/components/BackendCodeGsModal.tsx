import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import { generateCommerceBackendCodeGs } from '../utils/commerceHubLogic';
import { generateMotorcycleBackendCodeGs } from '../utils/motorcycleLogic';
import { generateWebMainAppsScriptCode } from '../utils/commerceEngine';

export function resolveSafeGoogleSheetHref(rawUrl?: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return 'https://docs.google.com/spreadsheets';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.toLowerCase() === 'docs.google.com' &&
      parsed.pathname.startsWith('/spreadsheets')
    ) {
      return parsed.toString();
    }
  } catch {
    // Fallback to Google Sheets home
  }
  return 'https://docs.google.com/spreadsheets';
}

interface BackendCodeGsModalProps {
  onClose: () => void;
  defaultTemplate?: 'commerce' | 'motorcycle' | 'unified';
  configuredWebAppUrl?: string;
  savedSheetUrl?: string;
  commerceWebAppUrl?: string;
  commerceSheetName?: string;
  commerceSheetUrl?: string;
  motoWebAppUrl?: string;
  motoSheetName?: string;
  motoSheetUrl?: string;
}

export function BackendCodeGsModal({
  onClose,
  defaultTemplate = 'unified',
  configuredWebAppUrl,
  savedSheetUrl,
  commerceWebAppUrl,
  commerceSheetName,
  commerceSheetUrl,
  motoWebAppUrl,
  motoSheetName,
  motoSheetUrl,
}: BackendCodeGsModalProps) {
  const [template, setTemplate] = useState<'commerce' | 'motorcycle' | 'unified'>(defaultTemplate);
  const codeSource = useMemo(
    () =>
      template === 'unified'
        ? generateWebMainAppsScriptCode()
        : template === 'commerce'
          ? generateCommerceBackendCodeGs()
          : generateMotorcycleBackendCodeGs(),
    [template]
  );
  const lineCount = useMemo(() => codeSource.split('\n').length, [codeSource]);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState(false);

  const activeWebAppUrl =
    template === 'commerce'
      ? commerceWebAppUrl || configuredWebAppUrl
      : motoWebAppUrl || configuredWebAppUrl;
  const activeSheetUrl =
    template === 'commerce'
      ? commerceSheetUrl || savedSheetUrl
      : motoSheetUrl;
  const activeSheetName = (
    template === 'commerce' ? commerceSheetName : motoSheetName
  )?.trim();

  const hasSavedSheetOrBackend = Boolean(
    (activeWebAppUrl && activeWebAppUrl.trim()) ||
      (activeSheetUrl && activeSheetUrl.trim()) ||
      activeSheetName
  );
  const existingSheetHref = resolveSafeGoogleSheetHref(activeSheetUrl);
  const existingSheetButtonLabel = activeSheetName
    ? `เปิดชีต: ${activeSheetName}`
    : template === 'commerce'
      ? 'เปิดชีตคลังอะไหล่เดิม'
      : 'เปิดชีตโชว์รูมรถเดิม';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyAll = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(codeSource);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.select();
      try {
        document.execCommand('copy');
        ok = true;
      } catch {
        ok = false;
      }
    }

    setCopied(true);
    setSelectedNotice(false);
    window.setTimeout(() => setCopied(false), 8000);
  };

  const handleSelectAll = () => {
    if (!textareaRef.current) return;
    textareaRef.current.focus();
    textareaRef.current.select();
    setSelectedNotice(true);
    window.setTimeout(() => setSelectedNotice(false), 2500);
  };

  const handleDownload = () => {
    const blob = new Blob([codeSource], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download =
      template === 'unified'
        ? 'WebMain_AllInOne_Code.gs'
        : template === 'commerce'
          ? 'Code.gs'
          : 'Motorcycle_Code.gs';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backend-codegs-modal-title"
      data-testid="owner-codegs-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
              <h2
                id="backend-codegs-modal-title"
                className="font-display text-base sm:text-lg font-bold text-navy-900"
              >
                โค้ดหลังบ้านฉบับสมบูรณ์ (Google Apps Script · Code.gs)
              </h2>
            </div>
            <p className="text-xs text-slate-600 mt-1">
              {template === 'unified'
                ? 'ชุดเดียวจบระดับ Production (My_Hub_Commerce_and_Moto) · 8 ชีตหลักเรียงอัตโนมัติ (Products, Orders, Repair_Jobs, Motorcycles, Installment_Contracts, Subscriptions, Consignments, Apps_Registry) + LockService กันเขียนชนกัน + Append-Only'
                : template === 'commerce'
                  ? 'แม่แบบเฉพาะคลังอะไหล่ & งานซ่อม (4 ชีต: Products, Orders, Repair_Jobs, Consignments)'
                  : 'แม่แบบเฉพาะโชว์รูมรถ & สัญญาผ่อน (5 ชีต: Motorcycles, Motorcycle_Bookings, Installment_Contracts, Payment_Receipts, MA_Contracts)'}
            </p>
          </div>
          <button
            type="button"
            data-testid="codegs-modal-close-btn"
            onClick={onClose}
            aria-label="ปิดหน้าต่างโค้ด Code.gs"
            className="p-2 text-slate-500 hover:text-navy-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Template Selector + Action Toolbar */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="codegs-tpl-unified"
              onClick={() => setTemplate('unified')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                template === 'unified'
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
              }`}
            >
              ชุดรวม Production (8 ชีต · แนะนำ)
            </button>
            <button
              type="button"
              data-testid="codegs-tpl-commerce"
              onClick={() => setTemplate('commerce')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                template === 'commerce'
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
              }`}
            >
              แยกคลังอะไหล่ (4 ชีต)
            </button>
            <button
              type="button"
              data-testid="codegs-tpl-motorcycle"
              onClick={() => setTemplate('motorcycle')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                template === 'motorcycle'
                  ? 'bg-navy-900 text-white border-navy-900'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
              }`}
            >
              แยกโชว์รูมรถ (5 ชีต)
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="codegs-modal-copy-btn"
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copied ? 'คัดลอกโค้ดทั้งหมดแล้ว!' : 'คัดลอกโค้ด Code.gs ฉบับสมบูรณ์'}</span>
            </button>

            <a
              href="https://sheets.new"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="codegs-create-sheet-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>สร้าง Google Sheet ใหม่</span>
              <ExternalLink className="w-3 h-3 opacity-85" aria-hidden="true" />
            </a>

            {hasSavedSheetOrBackend && (
              <a
                href={existingSheetHref}
                target="_blank"
                rel="noopener noreferrer"
                title={
                  activeSheetName
                    ? `${activeSheetName} (${existingSheetHref})`
                    : existingSheetHref
                }
                data-testid="codegs-open-existing-sheet-btn"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[200px]">{existingSheetButtonLabel}</span>
                <ExternalLink className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              data-testid="codegs-modal-select-btn"
              onClick={handleSelectAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>เลือกทั้งหมด</span>
            </button>

            <button
              type="button"
              data-testid="codegs-modal-download-btn"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ดาวน์โหลด</span>
            </button>
          </div>
        </div>

        {(copied || selectedNotice) && (
          <div
            role="status"
            data-testid="codegs-modal-status"
            className="px-5 sm:px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2.5 text-xs font-medium text-emerald-900 shrink-0"
          >
            <span>
              {copied
                ? 'คัดลอกโค้ดเรียบร้อยแล้ว ไปที่เมนู ส่วนขยาย (Extensions) → Apps Script แล้ววางทับทั้งหมดได้เลย'
                : 'คลุมดำโค้ดทั้งหมดแล้ว กด Ctrl+C (หรือ Cmd+C) เพื่อคัดลอกได้ทันที'}
            </span>
            {copied && (
              <a
                href="https://sheets.new"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="codegs-toast-create-sheet-link"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>คัดลอกสำเร็จ! คลิกที่นี่เพื่อเปิดสร้าง Google Sheet ใหม่ทันที ↗</span>
              </a>
            )}
          </div>
        )}

        {/* Code Viewer + Steps */}
        <div className="p-4 sm:p-5 flex-1 min-h-0 flex flex-col gap-4 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
            <span className="truncate">
              {activeSheetName ? (
                <>
                  <strong className="font-sans text-emerald-800">
                    ชีตที่ผูกไว้: {activeSheetName}
                  </strong>
                  {' · '}
                </>
              ) : null}
              {template === 'unified'
                ? 'Sheets (8 ชีตหลักเรียงอัตโนมัติ): Products · Orders · Repair_Jobs · Motorcycles · Installment_Contracts · Subscriptions · Consignments · Apps_Registry (+ LockService)'
                : template === 'commerce'
                  ? 'Sheets: Products · Orders · Repair_Jobs · Consignments'
                  : 'Sheets: Motorcycles · Motorcycle_Bookings · Installment_Contracts · Payment_Receipts · MA_Contracts'}
            </span>
            <span className="shrink-0">{(Number(lineCount) || 0).toLocaleString('th-TH')} บรรทัด</span>
          </div>

          <textarea
            ref={textareaRef}
            readOnly
            aria-label="ซอร์สโค้ด Google Apps Script Code.gs"
            data-testid="codegs-modal-textarea"
            value={codeSource}
            spellCheck={false}
            className="w-full h-[300px] sm:h-[360px] p-4 font-mono text-[11px] sm:text-xs leading-relaxed text-slate-100 bg-slate-950 border border-slate-800 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <details open className="group bg-slate-50 border border-slate-200 rounded-xl">
            <summary className="cursor-pointer list-none px-4 py-3 flex items-center justify-between gap-2 text-xs font-semibold text-navy-900 select-none">
              <span>วิธีติดตั้งและอัปเดตเวอร์ชันใน Google Apps Script (3 ขั้นตอน)</span>
              <ChevronDown
                className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180 shrink-0"
                aria-hidden="true"
              />
            </summary>
            <ol className="px-4 pb-4 pt-1 space-y-1.5 text-xs text-slate-700 list-decimal list-inside border-t border-slate-200/70">
              <li>
                เปิด Google Sheets → ไปที่ <strong>ส่วนขยาย (Extensions) → Apps Script</strong> → ลบโค้ดเดิมแล้ววางโค้ดนี้แทน → กดบันทึก (Save)
              </li>
              <li>
                เลือกฟังก์ชัน{' '}
                <code className="font-mono text-navy-900">
                  {template === 'unified'
                    ? 'ensureAllSheetsAndSort'
                    : template === 'commerce'
                      ? 'setupCommerceSheets'
                      : 'setupMotorcycleSheets'}
                </code>{' '}
                แล้วกด <strong>Run</strong> 1 ครั้ง — ระบบจะสร้างชีตทั้งหมด
                {template === 'unified' ? (
                  <>
                    {' '}พร้อมจัดเรียงลำดับชีตอัตโนมัติด้วย{' '}
                    <code className="font-mono text-navy-900">sortAllSheets</code> (8 ชีตหลักเรียงตามลำดับแบบ Append-Only ไม่ทับข้อมูลเก่า + ชีตใหม่ต่อท้าย) และสร้าง{' '}
                  </>
                ) : (
                  'พร้อมสร้าง '
                )}
                <code className="font-mono text-navy-900">OWNER_SECRET_KEY</code> ลงใน{' '}
                <strong>Project Settings → Script Properties</strong> ให้อัตโนมัติ (คัดลอกรหัสจากช่อง Execution Log ด้านล่าง หรือกดรัน{' '}
                <code className="font-mono text-navy-900">showOrCreateOwnerSecretKey</code> เพื่อขอดูรหัสได้ตลอด)
              </li>
              <li>
                กด <strong>Deploy → New deployment</strong> (หรือ Manage deployments → New version) เลือก Web app (Execute as: Me / Who has access: Anyone) แล้วนำ URL + รหัส{' '}
                <code className="font-mono text-navy-900">OWNER_SECRET_KEY</code> ไปวางในหน้าตั้งค่าหลังบ้าน (Owner Settings) — ตรวจสอบและอนุมัติคำขอจองรถ ออเดอร์ และสลิปทั้งหมดได้ทันทีในระบบหลังบ้าน
              </li>
            </ol>
          </details>
        </div>
      </div>
    </div>
  );
}
