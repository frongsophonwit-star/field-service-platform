import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Check, Copy, Download, Printer, QrCode, Smartphone, X } from 'lucide-react';
import { buildCustomerRepairQrUrl, REPAIR_DEPARTMENTS } from '../utils/repairLogic';

import { DEFAULT_COMPANY_BRANDING } from '../types';

interface CustomerQrPosterCardProps {
  variant?: 'compact' | 'full';
  companyName?: string;
  onOpenSettings?: () => void;
}

const LOCATION_OPTIONS = [
  { value: '', label: 'ทั่วไป (ลูกค้าเลือกสถานที่เอง)' },
  ...REPAIR_DEPARTMENTS.filter((d) => d !== 'อื่นๆ').map((d) => ({ value: d, label: d })),
];

const qrDataUrlCache = new Map<string, string>();

export const CustomerQrPosterCard: React.FC<CustomerQrPosterCardProps> = React.memo(({
  variant = 'compact',
  companyName = DEFAULT_COMPANY_BRANDING.companyName,
  onOpenSettings,
}) => {
  const [selectedDept, setSelectedDept] = useState('');
  const [customDept, setCustomDept] = useState('');
  const [posterTitle, setPosterTitle] = useState('สแกนเพื่อแจ้งซ่อมออนไลน์');
  const [contactNote, setContactNote] = useState(
    `แจ้งซ่อมและติดตามสถานะงานได้ทันทีผ่านมือถือ · ${companyName}`
  );
  const [qrError, setQrError] = useState('');
  const [copied, setCopied] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const effectiveDept = customDept.trim() || selectedDept;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const targetUrl = buildCustomerRepairQrUrl(origin, effectiveDept);
  const qrWidth = variant === 'compact' && !printPreviewOpen ? 256 : 640;
  const cacheKey = `${qrWidth}:${targetUrl}`;
  const [qrDataUrl, setQrDataUrl] = useState<string>(() => qrDataUrlCache.get(cacheKey) || '');

  useEffect(() => {
    const cached = qrDataUrlCache.get(cacheKey);
    if (cached) {
      setQrDataUrl(cached);
      setQrError('');
      return;
    }

    let cancelled = false;
    setQrError('');
    const delay = customDept.trim() ? 140 : 0;
    const timer = window.setTimeout(() => {
      QRCode.toDataURL(targetUrl, {
        width: qrWidth,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#0F244A',
          light: '#FFFFFF',
        },
      })
        .then((url) => {
          qrDataUrlCache.set(cacheKey, url);
          if (!cancelled) setQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrError('ไม่สามารถสร้าง QR Code ได้ในขณะนี้');
        });
    }, delay);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [targetUrl, qrWidth, cacheKey, customDept]);

  useEffect(() => {
    if (!printPreviewOpen) return;
    const onAfterPrint = () => {
      document.body.classList.remove('printing-qr-poster');
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintPreviewOpen(false);
    };
    window.addEventListener('afterprint', onAfterPrint);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.classList.remove('printing-qr-poster');
      window.removeEventListener('afterprint', onAfterPrint);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [printPreviewOpen]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      // Ignore clipboard failure in restricted iframes
    }
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    const slug = effectiveDept ? `-${effectiveDept.replace(/[^a-zA-Z0-9ก-๙_-]+/g, '_')}` : '';
    a.download = `galaxy-repair-qr${slug}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handlePrintPoster = () => {
    document.body.classList.add('printing-qr-poster');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const renderPosterModal = () => {
    if (!printPreviewOpen || typeof document === 'undefined') return null;
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ตัวอย่างป้ายพิมพ์ QR Code แจ้งซ่อมลูกค้า"
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#09152B]/70 p-0 backdrop-blur-xs sm:items-center sm:p-5 print:static print:bg-white print:p-0"
      >
        <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200/80 bg-white p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-2xl sm:p-6 print:max-h-none print:max-w-none print:overflow-visible print:border-0 print:p-0 print:shadow-none">
          {/* Modal Controls (no-print) */}
          <div className="no-print mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ตัวอย่างป้ายพิมพ์ QR Code (พร้อมพิมพ์ A4 / แปะหน้างาน)
              </h3>
              <p className="text-[11px] text-slate-500">
                ลูกค้าสแกนแล้วเปิดหน้าฟอร์มแจ้งซ่อมบนมือถือได้ทันทีโดยไม่ต้องใส่รหัสพนักงาน
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPrintPreviewOpen(false)}
              aria-label="ปิดหน้าต่างพิมพ์ QR Code"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Printable Poster Sheet */}
          <div className="qr-print-sheet rounded-2xl border-2 border-blue-600 bg-white p-6 text-center sm:p-8">
            <div className="text-xs font-bold tracking-widest text-[#0F244A] uppercase">
              {companyName}
            </div>
            <h2 className="mt-1.5 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {posterTitle || 'สแกนเพื่อแจ้งซ่อมออนไลน์'}
            </h2>
            {effectiveDept && (
              <p className="mt-1.5 text-sm font-bold text-blue-600">
                จุดบริการ / สถานที่: {effectiveDept}
              </p>
            )}

            <div className="mx-auto my-5 flex w-fit flex-col items-center rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code แจ้งซ่อมลูกค้า ${effectiveDept || ''}`}
                  className="h-52 w-52 sm:h-60 sm:w-60 print:h-72 print:w-72"
                />
              ) : (
                <div className="flex h-52 w-52 items-center justify-center text-xs text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Smartphone className="h-3.5 w-3.5 text-[#0F244A]" />
                เปิดกล้องมือถือหรือ LINE แล้วสแกนได้ทันที
              </div>
            </div>

            <div className="mx-auto max-w-sm space-y-1.5 text-xs text-slate-600">
              <p className="font-semibold text-slate-800">
                ขั้นตอน: 1. สแกน QR Code · 2. กรอกอาการเสียและแนบรูป · 3. รับรหัสติดตามงานทันที
              </p>
              {contactNote && <p className="text-slate-500">{contactNote}</p>}
              <p className="break-all pt-1 font-mono text-[10px] text-slate-400">
                {targetUrl}
              </p>
            </div>
          </div>

          {/* Modal Footer Actions (no-print) */}
          <div className="no-print mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!qrDataUrl}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-4 w-4 text-blue-600" />
              ดาวน์โหลด PNG
            </button>
            <button
              type="button"
              onClick={handlePrintPoster}
              disabled={!qrDataUrl}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              พิมพ์ป้าย QR Code (A4)
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  };

  if (variant === 'compact') {
    return (
      <>
        <section
          aria-label="QR Code แจ้งซ่อมสำหรับลูกค้า"
          className="rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <QrCode className="h-4 w-4 text-[#0F244A]" />
              <h3 className="text-sm font-bold text-slate-900">QR Code ฟอร์มแจ้งซ่อมลูกค้า</h3>
            </div>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap"
              >
                ปรับแต่งป้าย
              </button>
            )}
          </div>

          <div className="mt-3 flex items-center gap-3.5">
            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR Code สำหรับลูกค้าสแกนแจ้งซ่อม"
                  data-testid="dashboard-qr-image"
                  className="h-24 w-24 sm:h-28 sm:w-28"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center text-[11px] text-slate-400">
                  กำลังสร้าง...
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs leading-relaxed text-slate-600">
                ให้ลูกค้าสแกนจากกล้องมือถือเพื่อเปิดแบบฟอร์มแจ้งซ่อมและติดตามสถานะได้ทันที
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setPrintPreviewOpen(true)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  พิมพ์ป้าย QR
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!qrDataUrl}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 text-blue-600" />
                  PNG
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      คัดลอกแล้ว
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      ลิงก์
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {qrError && <p className="mt-2 text-xs text-red-600">{qrError}</p>}
        </section>
        {renderPosterModal()}
      </>
    );
  }

  return (
    <>
      <section
        aria-label="สร้างและพิมพ์ QR Code หน้าฟอร์มแจ้งซ่อมลูกค้า"
        className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[#0F244A]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                สร้างและพิมพ์ QR Code สำหรับหน้าฟอร์มแจ้งซ่อมลูกค้า
              </h2>
              <p className="text-xs text-slate-500">
                สร้างป้าย QR Code แปะตามอาคาร ห้อง หรืออุปกรณ์ เพื่อให้ลูกค้าสแกนแจ้งซ่อมจากมือถือได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setPrintPreviewOpen(true)}
            disabled={!qrDataUrl}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            ดูตัวอย่างและพิมพ์ป้าย (A4)
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Left: Customization Controls */}
          <div className="space-y-3.5 md:col-span-7">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="qr-dept-select" className="block text-xs font-semibold text-slate-700">
                  กำหนดสถานที่หน้างานอัตโนมัติ (ไม่บังคับ)
                </label>
                <select
                  id="qr-dept-select"
                  value={selectedDept}
                  onChange={(e) => {
                    setSelectedDept(e.target.value);
                    setCustomDept('');
                  }}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                >
                  {LOCATION_OPTIONS.map((opt) => (
                    <option key={opt.value || 'all'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="qr-dept-custom" className="block text-xs font-semibold text-slate-700">
                  หรือพิมพ์ชื่อจุด / ชั้น / อาคารเอง
                </label>
                <input
                  id="qr-dept-custom"
                  type="text"
                  value={customDept}
                  onChange={(e) => setCustomDept(e.target.value)}
                  placeholder="เช่น อาคาร A ชั้น 3 ห้องประชุม"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="qr-poster-title" className="block text-xs font-semibold text-slate-700">
                หัวข้อบนป้ายพิมพ์ QR Code
              </label>
              <input
                id="qr-poster-title"
                type="text"
                value={posterTitle}
                onChange={(e) => setPosterTitle(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="qr-contact-note" className="block text-xs font-semibold text-slate-700">
                ข้อความแนะนำ / เบอร์ติดต่อด่วนท้ายป้าย
              </label>
              <input
                id="qr-contact-note"
                type="text"
                value={contactNote}
                onChange={(e) => setContactNote(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-blue-500 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <div className="text-[11px] font-semibold text-slate-500">ลิงก์ปลายทางของ QR Code</div>
              <p className="mt-0.5 break-all font-mono text-xs text-slate-800">{targetUrl}</p>
            </div>
          </div>

          {/* Right: Live QR Preview + Actions */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center md:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code ฟอร์มแจ้งซ่อมลูกค้า ${effectiveDept || ''}`}
                  data-testid="settings-qr-image"
                  className="h-36 w-36 sm:h-40 sm:w-40"
                />
              ) : (
                <div className="flex h-36 w-36 items-center justify-center text-xs text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
            </div>

            {effectiveDept && (
              <p className="mt-2 text-xs font-bold text-[#0F244A]">จุดบริการ: {effectiveDept}</p>
            )}

            <div className="mt-3 flex w-full flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!qrDataUrl}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-blue-600" />
                บันทึก PNG
              </button>
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    คัดลอกแล้ว
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-slate-500" />
                    คัดลอกลิงก์
                  </>
                )}
              </button>
            </div>
            {qrError && <p className="mt-2 text-xs text-red-600">{qrError}</p>}
          </div>
        </div>
      </section>
      {renderPosterModal()}
    </>
  );
});
