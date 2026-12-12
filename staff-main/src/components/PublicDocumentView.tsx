import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  PenTool,
  Printer,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type CompanyBranding,
  type PaymentMethod,
  type PaymentType,
  type PublicSharedDocument,
} from '../types';
import { formatThaiBahtText } from '../utils/repairLogic';

interface PublicDocumentViewProps {
  token: string;
  branding?: CompanyBranding;
  onExitToApp: () => void;
}

const formatBaht = (val: number) =>
  (Number(val) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const PAYMENT_TYPE_LABEL: Record<PaymentType, string> = {
  DEPOSIT: 'มัดจำ',
  INSTALLMENT: 'ชำระงวด',
  FINAL: 'ปิดยอด',
  REFUND: 'คืนเงิน',
};

const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'เงินสด',
  TRANSFER: 'โอนผ่านธนาคาร',
  QR_PROMPTPAY: 'QR PromptPay',
  CHEQUE: 'เช็ค',
};

export const PublicDocumentView: React.FC<PublicDocumentViewProps> = ({
  token,
  branding: fallbackBranding,
  onExitToApp,
}) => {
  const [doc, setDoc] = useState<PublicSharedDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await fetch(`/api/public/doc/${encodeURIComponent(token)}`, {
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as PublicSharedDocument & {
          error?: string;
        };
        if (!res.ok || !data.quotation) {
          throw new Error(data.error || 'ไม่พบเอกสารสำหรับลิงก์นี้');
        }
        if (active) setDoc(data);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดเอกสารได้');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FB] p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#0B3D91]" />
          <p className="mt-4 text-sm font-bold text-slate-700">กำลังโหลดเอกสาร...</p>
        </div>
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FB] p-6">
        <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-7 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">ไม่พบเอกสาร</h1>
          <p className="mt-1 text-xs text-slate-600">{error || 'ลิงก์อาจหมดอายุหรือไม่ถูกต้อง'}</p>
          <button
            type="button"
            onClick={onExitToApp}
            className="mt-5 min-h-[42px] rounded-xl bg-[#0B3D91] px-5 text-xs font-bold text-white hover:bg-[#1565C0]"
          >
            กลับสู่หน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  const { quotation: q, payments, repair } = doc;
  const activeBrand: CompanyBranding = {
    ...DEFAULT_COMPANY_BRANDING,
    ...(fallbackBranding || {}),
    ...(doc.branding || {}),
  };
  const paidPct =
    q.grandTotal > 0 ? Math.min(100, Math.round((q.paidAmount / q.grandTotal) * 100)) : 0;

  return (
    <div className="min-h-screen bg-[#F4F7FB] px-4 py-6 text-slate-900 sm:px-6 lg:py-10">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Top Action Bar (Hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
              <FileText className="h-4.5 w-4.5" />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900">{activeBrand.companyName}</div>
              <div className="text-[11px] text-slate-500">เอกสารออนไลน์สำหรับลูกค้า · {q.id}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {q.pdfShareUrl && q.pdfShareUrl.startsWith('https://') && (
              <a
                href={q.pdfShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0B3D91] bg-blue-50 px-3.5 text-xs font-bold text-[#0B3D91] hover:bg-blue-100"
              >
                <Download className="h-4 w-4" />
                ดาวน์โหลด PDF (Drive)
              </a>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0]"
            >
              <Printer className="h-4 w-4" />
              พิมพ์ / บันทึก PDF
            </button>
          </div>
        </div>

        {/* Main Printable Document Card */}
        <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <header
            className="flex flex-col justify-between gap-4 border-b-2 pb-5 sm:flex-row"
            style={{ borderColor: activeBrand.primaryColor || '#0B3D91' }}
          >
            <div className="flex items-start gap-3">
              {activeBrand.logoUrl && (
                <img
                  src={activeBrand.logoUrl}
                  alt={activeBrand.companyName}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                />
              )}
              <div>
                <h1
                  className="text-xl font-extrabold"
                  style={{ color: activeBrand.primaryColor || '#0B3D91' }}
                >
                  {activeBrand.companyName}
                </h1>
                {activeBrand.companySubtitle && (
                  <p className="mt-0.5 text-xs text-slate-500">{activeBrand.companySubtitle}</p>
                )}
                {activeBrand.companyAddress && (
                  <p className="mt-1 text-xs text-slate-600">{activeBrand.companyAddress}</p>
                )}
                {(activeBrand.companyPhone || activeBrand.companyTaxId) && (
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {[
                      activeBrand.companyPhone ? `โทร: ${activeBrand.companyPhone}` : '',
                      activeBrand.companyTaxId
                        ? `เลขประจำตัวผู้เสียภาษี: ${activeBrand.companyTaxId}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-lg font-extrabold text-slate-900">ใบเสนอราคา / ใบแจ้งยอด</div>
              <div
                className="mt-0.5 font-mono text-sm font-bold"
                style={{ color: activeBrand.primaryColor || '#0B3D91' }}
              >
                {q.id}
              </div>
              <div className="text-xs text-slate-500">
                วันที่ออกเอกสาร: {q.createdAt} · ยืนยันราคาถึง: {q.validUntil}
              </div>
            </div>
          </header>

          {/* Customer & Project Meta */}
          <div className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs sm:grid-cols-2">
            <div className="space-y-1">
              <div className="font-bold text-slate-500">ข้อมูลลูกค้า</div>
              <div className="text-sm font-bold text-slate-900">
                {q.customerName}
                {q.customerCompany ? ` · ${q.customerCompany}` : ''}
              </div>
              {q.customerPhone && <div className="text-slate-600">โทร: {q.customerPhone}</div>}
              {q.customerAddress && <div className="text-slate-600">{q.customerAddress}</div>}
              {q.taxId && <div className="font-mono text-slate-600">เลขประจำตัวผู้เสียภาษี: {q.taxId}</div>}
            </div>
            <div className="space-y-1 sm:text-right">
              <div className="font-bold text-slate-500">ชื่องาน / โครงการ</div>
              <div className="text-sm font-bold text-slate-900">{q.projectTitle}</div>
              {q.repairId && (
                <div className="font-mono text-slate-600">อ้างอิงใบงานซ่อม: {q.repairId}</div>
              )}
              <div
                className="pt-1 font-bold"
                style={{ color: activeBrand.primaryColor || '#0B3D91' }}
              >
                สถานะเอกสาร: {q.status}
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr
                  className="text-white"
                  style={{ backgroundColor: activeBrand.primaryColor || '#0B3D91' }}
                >
                  <th className="rounded-tl-xl px-3 py-2.5 text-center">#</th>
                  <th className="px-3 py-2.5">รายการ</th>
                  <th className="px-3 py-2.5 text-right">จำนวน</th>
                  <th className="px-3 py-2.5 text-right">ราคา/หน่วย</th>
                  <th className="rounded-tr-xl px-3 py-2.5 text-right">จำนวนเงิน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {q.items.map((it, idx) => (
                  <tr key={it.id || idx}>
                    <td className="px-3 py-3 text-center font-mono text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-3 font-medium text-slate-900">{it.description}</td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      {it.qty} {it.unit}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums">
                      ฿{formatBaht(it.unitPrice)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                      ฿{formatBaht(it.qty * it.unitPrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals & Payment Progress */}
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-12">
            <div className="space-y-3 sm:col-span-6">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="font-bold text-slate-700">ตัวอักษรยอดสุทธิ</div>
                <div className="mt-1 font-semibold text-[#0B3D91]">
                  ({formatThaiBahtText(q.grandTotal)})
                </div>
              </div>
              {q.paymentInfo && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                  <div className="font-bold text-slate-700">ช่องทางการชำระเงิน</div>
                  <p className="mt-1 text-slate-600">{q.paymentInfo}</p>
                </div>
              )}
              {q.notes && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                  <div className="font-bold text-slate-700">หมายเหตุและเงื่อนไข</div>
                  <p className="mt-1 text-slate-600">{q.notes}</p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs sm:col-span-6">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-600">รวมเป็นเงิน</span>
                  <span className="font-mono font-semibold tabular-nums">฿{formatBaht(q.subtotal)}</span>
                </div>
                {q.discountAmount > 0 && (
                  <div className="flex justify-between text-red-700">
                    <span>ส่วนลด</span>
                    <span className="font-mono font-semibold tabular-nums">
                      -฿{formatBaht(q.discountAmount)}
                    </span>
                  </div>
                )}
                {q.vatEnabled && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">ภาษีมูลค่าเพิ่ม (VAT 7%)</span>
                    <span className="font-mono font-semibold tabular-nums">
                      ฿{formatBaht(q.vatAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t-2 border-[#0B3D91] pt-2 text-sm font-extrabold text-[#0B3D91]">
                  <span>ยอดสุทธิทั้งสิ้น</span>
                  <span className="font-mono tabular-nums">฿{formatBaht(q.grandTotal)}</span>
                </div>
                <div className="flex justify-between pt-2 font-bold text-emerald-700">
                  <span>ชำระแล้วสะสม ({paidPct}%)</span>
                  <span className="font-mono tabular-nums">฿{formatBaht(q.paidAmount)}</span>
                </div>
                <div className="flex justify-between font-bold text-red-700">
                  <span>ยอดคงค้างชำระ</span>
                  <span className="font-mono tabular-nums">฿{formatBaht(q.balanceDue)}</span>
                </div>
                <div className="pt-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-600 transition-all"
                      style={{ width: `${paidPct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Payment Receipts History */}
          {payments.length > 0 && (
            <section className="mt-6 border-t border-slate-200 pt-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CreditCard className="h-4 w-4 text-emerald-700" />
                ประวัติการรับชำระเงิน / ใบเสร็จ ({payments.length} รายการ)
              </div>
              <div className="mt-3 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">
                        {PAYMENT_TYPE_LABEL[p.paymentType]} ·{' '}
                        <span className="font-mono text-[#0B3D91]">{p.id}</span>
                      </div>
                      <div className="text-slate-500">
                        {p.timestamp} · {PAYMENT_METHOD_LABEL[p.paymentMethod]}
                        {p.note ? ` · ${p.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-extrabold text-emerald-700 tabular-nums">
                        ฿{formatBaht(p.amount)}
                      </span>
                      {p.receiptPdfUrl && p.receiptPdfUrl.startsWith('https://') && (
                        <a
                          href={p.receiptPdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="no-print inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50"
                        >
                          <Download className="h-3 w-3" />
                          ใบเสร็จ PDF
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Linked Repair & Customer Sign-off */}
          {repair && (
            <section className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Wrench className="h-3.5 w-3.5 text-[#0B3D91]" />
                  สถานะงานซ่อม ({repair.id})
                </div>
                <div className="mt-1.5 font-semibold text-slate-900">
                  {repair.department} · {repair.issueGroup}
                </div>
                <div className="mt-1 inline-flex items-center gap-1 font-bold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {repair.status}
                </div>
              </div>

              {repair.customerSignatureUrl && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                    <PenTool className="h-3.5 w-3.5" />
                    ลายเซ็นลูกค้าตรวจรับงานแล้ว
                  </div>
                  <img
                    src={repair.customerSignatureUrl}
                    alt={`ลายเซ็น ${repair.signedByName || ''}`}
                    referrerPolicy="no-referrer"
                    className="mt-2 h-16 rounded-lg border border-slate-200 bg-white object-contain p-1"
                  />
                  <div className="mt-1.5 text-[11px] text-slate-600">
                    ลงนามโดย: <span className="font-bold text-slate-900">{repair.signedByName}</span> ·{' '}
                    {repair.signedAt}
                  </div>
                </div>
              )}
            </section>
          )}
        </article>
      </div>
    </div>
  );
};
