import { useEffect } from 'react';
import { Printer, X } from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import {
  BillingRecord,
  computeDatePlusDays,
  PaymentProfile,
  QuotationItem,
} from '../utils/ownerWorkspaceLogic';
import {
  buildPromptPayPayload,
  formatPromptPayDisplay,
} from '../utils/promptPay';
import { QrCodeSvg } from './QrCodeSvg';

interface QuotationDocumentModalProps {
  profile: ProfileData;
  quotation: QuotationItem;
  paymentProfile: PaymentProfile;
  onClose: () => void;
}

export function QuotationDocumentModal({
  profile,
  quotation,
  paymentProfile,
  onClose,
}: QuotationDocumentModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const validUntil = computeDatePlusDays(
    quotation.createdDate,
    quotation.validDays
  );
  const depositPct = paymentProfile.defaultDepositPercent;
  const depositAmount =
    quotation.optionFocus === 'MONTHLY_SAAS'
      ? quotation.monthlyFeeThb + quotation.monthlySetupFeeThb
      : Math.round((quotation.oneTimePriceThb * depositPct) / 100);
  const promptPayDepositPayload =
    paymentProfile.promptPayId && depositAmount > 0
      ? buildPromptPayPayload(paymentProfile.promptPayId, depositAmount)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quotation-doc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right action bar */}
        <div className="flex items-center justify-end gap-2 no-print">
          <button
            type="button"
            data-testid="pdf-modal-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>พิมพ์ / บันทึก PDF</span>
          </button>
          <button
            type="button"
            data-testid="pdf-modal-close-btn"
            onClick={onClose}
            aria-label="ปิด"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white rounded-lg hover:bg-slate-100 shadow-sm transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ปิด</span>
          </button>
        </div>

        {/* Clean centered A4 paper document */}
        <div
          id="printable-quotation-doc"
          data-testid="printable-quotation-doc"
          className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800"
        >
          {/* Header */}
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                QUOTATION · PROPOSAL
              </p>
              <h3
                id="quotation-doc-title"
                className="font-display text-2xl font-bold text-navy-900 mt-1"
              >
                ใบเสนอราคาพัฒนาระบบและซอร์สโค้ด
              </h3>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่:{' '}
                <strong className="text-navy-900">{quotation.docNumber}</strong>
              </p>
              <p>
                วันที่ออก:{' '}
                <strong className="text-navy-900">{quotation.createdDate}</strong>
              </p>
              <p>
                ยืนราคาถึง:{' '}
                <strong className="text-navy-900">{validUntil}</strong> ({quotation.validDays} วัน)
              </p>
            </div>
          </div>

          {/* Issuer & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้เสนอราคา</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="text-slate-600">
                ผู้พัฒนาระบบงานอาคารและระบบ IT หลังบ้าน
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · Line: {profile.lineId}
              </p>
              <p className="font-mono text-slate-600">{profile.email}</p>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">เสนอให้แก่ (ลูกค้า)</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {quotation.clientName}
              </p>
              {quotation.clientContact && (
                <p className="text-slate-600">ผู้ติดต่อ: {quotation.clientContact}</p>
              )}
              <p className="text-slate-700 font-medium mt-1">
                โครงการ: {quotation.projectTitle}
              </p>
            </div>
          </div>

          {/* Scope Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 text-xs space-y-1">
            <p className="font-semibold text-navy-900">ขอบเขตระบบที่ส่งมอบ</p>
            <p className="text-slate-700 leading-relaxed">{quotation.scopeSummary}</p>
          </div>

          {/* Option Comparison Table: One-Time License vs Monthly SaaS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {(quotation.optionFocus === 'BOTH' ||
              quotation.optionFocus === 'ONE_TIME') && (
              <div className="border-2 border-navy-900 rounded-lg p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <p className="font-mono text-[11px] font-semibold text-blue-800 uppercase">
                    OPTION A · ONE-TIME LICENSE
                  </p>
                  <h4 className="font-display text-base font-bold text-navy-900">
                    แพ็กเกจขายขาดซอร์สโค้ด
                  </h4>
                  <p className="font-mono text-2xl font-bold text-navy-900 tabular-nums">
                    ฿{(Number(quotation.oneTimePriceThb) || 0).toLocaleString('th-TH')}
                    <span className="text-xs font-sans font-normal text-slate-500 ml-1">
                      (จ่ายครั้งเดียวจบ)
                    </span>
                  </p>
                  <ul className="space-y-1.5 text-slate-700 pt-2 border-t border-slate-100">
                    <li>— โอนสิทธิ์ Google Sheets, Drive และ Code.gs เข้าบัญชีลูกค้า 100%</li>
                    <li>— เชื่อมต่อ LINE OA และรันล้างข้อมูลเริ่มต้นพร้อมใช้งานจริง</li>
                    <li>— ไม่มีค่าเช่ารายเดือนตลอดอายุการใช้งาน</li>
                    <li>— รับประกันแก้ไขข้อผิดพลาด (Bug Warranty) ฟรี 30 วัน</li>
                  </ul>
                </div>
              </div>
            )}

            {(quotation.optionFocus === 'BOTH' ||
              quotation.optionFocus === 'MONTHLY_SAAS') && (
              <div className="border border-slate-300 rounded-lg p-4 flex flex-col justify-between space-y-3 bg-slate-50/50">
                <div className="space-y-2">
                  <p className="font-mono text-[11px] font-semibold text-emerald-700 uppercase">
                    OPTION B · MONTHLY SAAS
                  </p>
                  <h4 className="font-display text-base font-bold text-navy-900">
                    แพ็กเกจดูแลรายเดือน (คลาวด์พร้อมใช้)
                  </h4>
                  <p className="font-mono text-2xl font-bold text-navy-900 tabular-nums">
                    ฿{(Number(quotation.monthlyFeeThb) || 0).toLocaleString('th-TH')}
                    <span className="text-xs font-sans font-normal text-slate-500 ml-1">
                      / เดือน
                    </span>
                  </p>
                  {quotation.monthlySetupFeeThb > 0 && (
                    <p className="text-xs font-mono text-slate-600 tabular-nums">
                      ค่าติดตั้งเริ่มต้นครั้งเดียว: ฿
                      {(Number(quotation.monthlySetupFeeThb) || 0).toLocaleString('th-TH')}
                    </p>
                  )}
                  <ul className="space-y-1.5 text-slate-700 pt-2 border-t border-slate-200">
                    <li>— พร้อมใช้งานทันที ไม่ต้องลงทุนก้อนใหญ่</li>
                    <li>— ดูแลแก้ไขบั๊กและอัปเดตความเสถียรตลอดอายุสัญญา</li>
                    <li>— ตรวจเช็กสถิติการใช้งานและสำรองโครงสร้างชีตสม่ำเสมอ</li>
                    <li>— สามารถอัปเกรดซื้อขาดซอร์สโค้ดในอนาคตได้</li>
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* PromptPay Deposit QR Strip (if configured in Owner Payment Profile) */}
          {promptPayDepositPayload && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <p className="font-semibold text-navy-900">
                  เงื่อนไขการชำระเงินและพร้อมเพย์มัดจำ ({depositPct}%)
                </p>
                <p className="text-slate-600 leading-relaxed">
                  มัดจำเริ่มงาน{' '}
                  <strong className="font-mono text-navy-900">
                    ฿{(Number(depositAmount) || 0).toLocaleString('th-TH')}
                  </strong>{' '}
                  และชำระส่วนที่เหลือในวันส่งมอบงาน ชื่อบัญชี {paymentProfile.accountName} (พร้อมเพย์{' '}
                  <span className="font-mono">
                    {formatPromptPayDisplay(paymentProfile.promptPayId)}
                  </span>
                  )
                </p>
              </div>
              <div className="bg-white border border-slate-200 p-1.5 rounded-md shrink-0 text-center">
                <QrCodeSvg
                  value={promptPayDepositPayload}
                  size={68}
                  label={`PromptPay QR มัดจำ ${depositAmount} บาท`}
                />
                <p className="text-[9px] font-mono text-blue-800 font-semibold mt-0.5">
                  PromptPay
                </p>
              </div>
            </div>
          )}

          {quotation.notes && (
            <div className="text-xs text-slate-600 border-t border-slate-100 pt-3">
              <strong className="text-navy-900">หมายเหตุเพิ่มเติม:</strong>{' '}
              {quotation.notes}
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-center">
            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">({profile.fullName})</p>
                <p className="text-slate-500 mt-0.5">ผู้เสนอราคา</p>
                <p className="text-slate-400 font-mono mt-0.5">
                  วันที่ {quotation.createdDate}
                </p>
              </div>
            </div>
            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">
                  ({quotation.clientContact || 'ผู้อนุมัติสั่งซื้อฝั่งลูกค้า'})
                </p>
                <p className="text-slate-500 mt-0.5">
                  อนุมัติสั่งจ้าง / {quotation.clientName}
                </p>
                <p className="text-slate-400 font-mono mt-0.5">
                  วันที่ ____ / ____ / ______
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface InvoiceDocumentModalProps {
  profile: ProfileData;
  record: BillingRecord;
  paymentProfile: PaymentProfile;
  onClose: () => void;
}

export function InvoiceDocumentModal({
  profile,
  record,
  paymentProfile,
  onClose,
}: InvoiceDocumentModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const isPaid = record.status === 'PAID';
  const dueDateDisplay = `${record.billingMonth}-${String(record.dueDay).padStart(
    2,
    '0'
  )}`;
  const promptPayPayload = paymentProfile.promptPayId
    ? buildPromptPayPayload(paymentProfile.promptPayId, record.amountThb)
    : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-doc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right action bar */}
        <div className="flex items-center justify-end gap-2 no-print">
          <button
            type="button"
            data-testid="pdf-modal-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>พิมพ์ / บันทึก PDF</span>
          </button>
          <button
            type="button"
            data-testid="pdf-modal-close-btn"
            onClick={onClose}
            aria-label="ปิด"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white rounded-lg hover:bg-slate-100 shadow-sm transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ปิด</span>
          </button>
        </div>

        {/* Clean centered A4 paper document */}
        <div
          id="printable-invoice-doc"
          data-testid="printable-invoice-doc"
          className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800"
        >
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                {isPaid ? 'MONTHLY SAAS RECEIPT' : 'MONTHLY SAAS INVOICE'}
              </p>
              <h3
                id="invoice-doc-title"
                className="font-display text-2xl font-bold text-navy-900 mt-1"
              >
                {isPaid ? 'ใบเสร็จรับเงินค่าบริการรายเดือน' : 'ใบแจ้งหนี้ค่าบริการรายเดือน'}
              </h3>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่:{' '}
                <strong className="text-navy-900">{record.invoiceRef}</strong>
              </p>
              <p>
                รอบบิล:{' '}
                <strong className="text-navy-900">{record.billingMonth}</strong>
              </p>
              <p>
                ครบกำหนด:{' '}
                <strong className="text-navy-900">{dueDateDisplay}</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้ให้บริการ</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · Line: {profile.lineId}
              </p>
              <p className="font-mono text-slate-600">{profile.email}</p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ลูกค้า / หน่วยงาน</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {record.companyName}
              </p>
              <p className="text-slate-600">ระบบ: {record.appName}</p>
              <p
                className={`font-semibold mt-1 ${
                  isPaid ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                สถานะ:{' '}
                {isPaid
                  ? `ชำระเงินเรียบร้อยแล้ว (${record.paidAt || record.billingMonth})`
                  : 'รอชำระเงินตามรอบบิล'}
              </p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">รายการค่าบริการ</th>
                  <th className="py-3 px-4 font-semibold text-right">จำนวนเงิน (บาท)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100">
                  <td className="py-3.5 px-4">
                    <p className="font-semibold text-navy-900 text-sm">
                      ค่าบริการดูแลระบบรายเดือน — {record.appName}
                    </p>
                    <p className="text-slate-600 mt-1">
                      ประจำรอบเดือน {record.billingMonth} (ดูแลระบบคลาวด์ ความเสถียร และการสนับสนุนทางเทคนิค)
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-sm font-bold text-navy-900 tabular-nums whitespace-nowrap align-top">
                    ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')}
                  </td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="py-3 px-4 font-semibold text-navy-900">
                    ยอดสุทธิรวมทั้งสิ้น
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-base font-bold text-navy-900 tabular-nums whitespace-nowrap">
                    ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* PromptPay Exact-Amount QR + Line Transfer Slip QR */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-navy-900">
                ช่องทางชำระเงินพร้อมเพย์ (ระบุยอด ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')} อัตโนมัติ) &amp; ส่งสลิปทาง Line
              </p>
              <p className="text-slate-600 leading-relaxed">
                ชื่อบัญชี: <strong className="text-navy-900">{paymentProfile.accountName}</strong>
                {paymentProfile.promptPayId && (
                  <>
                    {' '}· พร้อมเพย์{' '}
                    <span className="font-mono font-semibold text-navy-900">
                      {formatPromptPayDisplay(paymentProfile.promptPayId)}
                    </span>
                  </>
                )}
              </p>
              {paymentProfile.bankDetails && (
                <p className="text-slate-500">{paymentProfile.bankDetails}</p>
              )}
              {record.note && (
                <p className="text-slate-500">หมายเหตุ: {record.note}</p>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {promptPayPayload && (
                <div
                  data-testid="invoice-promptpay-qr"
                  className="bg-white border border-blue-200 p-1.5 rounded-md text-center"
                >
                  <QrCodeSvg
                    value={promptPayPayload}
                    size={76}
                    label={`PromptPay QR ยอด ${record.amountThb} บาท`}
                  />
                  <p className="text-[10px] font-mono font-semibold text-blue-800 mt-1">
                    PromptPay ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')}
                  </p>
                </div>
              )}

              <div className="bg-white border border-slate-200 p-1.5 rounded-md text-center">
                <QrCodeSvg
                  value={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                  size={76}
                  label={`QR Code ส่งสลิปทาง Line ${profile.lineId}`}
                />
                <p className="text-[10px] font-mono text-slate-600 mt-1">
                  ส่งสลิป Line
                </p>
              </div>
            </div>
          </div>

          <div className="pt-4 text-right text-xs">
            <p className="font-semibold text-navy-900">({profile.fullName})</p>
            <p className="text-slate-500">ผู้รับเงิน / ผู้ให้บริการระบบ</p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   ONE-PAGE A4 SERVICE AGREEMENT & SCOPE OF WORK PDF MODAL
   ============================================================================ */

export interface AgreementDraftInput {
  docRef: string;
  date: string;
  clientName: string;
  clientContact?: string;
  projectTitle: string;
  dealMode: 'ONE_TIME' | 'MONTHLY_SAAS';
  priceThb: number;
  warrantyDays: number;
  scopeSummary: string;
}

interface ServiceAgreementModalProps {
  profile: ProfileData;
  agreement: AgreementDraftInput;
  paymentProfile: PaymentProfile;
  onClose: () => void;
}

export function ServiceAgreementModal({
  profile,
  agreement,
  paymentProfile,
  onClose,
}: ServiceAgreementModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const depositPct = paymentProfile.defaultDepositPercent;
  const depositAmount = Math.round((agreement.priceThb * depositPct) / 100);
  const balanceAmount = agreement.priceThb - depositAmount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="agreement-doc-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right action bar */}
        <div className="flex items-center justify-end gap-2 no-print">
          <button
            type="button"
            data-testid="pdf-modal-print-btn"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>พิมพ์ / บันทึก PDF</span>
          </button>
          <button
            type="button"
            data-testid="pdf-modal-close-btn"
            onClick={onClose}
            aria-label="ปิด"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white rounded-lg hover:bg-slate-100 shadow-sm transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ปิด</span>
          </button>
        </div>

        {/* Clean centered A4 paper document */}
        <div
          id="printable-agreement-doc"
          data-testid="printable-agreement-doc"
          className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-5 text-slate-800 text-xs leading-relaxed"
        >
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                SERVICE AGREEMENT &amp; SCOPE OF WORK
              </p>
              <h3
                id="agreement-doc-title"
                className="font-display text-xl font-bold text-navy-900 mt-1"
              >
                บันทึกข้อตกลงว่าจ้างพัฒนาระบบและส่งมอบซอร์สโค้ด
              </h3>
            </div>
            <div className="font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่: <strong className="text-navy-900">{agreement.docRef}</strong>
              </p>
              <p>
                วันที่ทำสัญญา: <strong className="text-navy-900">{agreement.date}</strong>
              </p>
            </div>
          </div>

          <p>
            บันทึกข้อตกลงฉบับนี้ทำขึ้นระหว่าง{' '}
            <strong className="text-navy-900">{profile.fullName}</strong> (โทร{' '}
            <span className="font-mono">{profile.phoneDisplay}</span>) ซึ่งต่อไปนี้เรียกว่า{' '}
            <strong>&ldquo;ผู้รับจ้าง&rdquo;</strong> กับ{' '}
            <strong className="text-navy-900">{agreement.clientName}</strong>
            {agreement.clientContact ? ` (ผู้ประสานงาน: ${agreement.clientContact})` : ''}{' '}
            ซึ่งต่อไปนี้เรียกว่า <strong>&ldquo;ผู้ว่าจ้าง&rdquo;</strong> โดยทั้งสองฝ่ายตกลงเงื่อนไขร่วมกันดังนี้
          </p>

          <div className="space-y-3">
            <div className="border border-slate-200 rounded-lg p-3.5">
              <p className="font-semibold text-navy-900 mb-1">
                ข้อ 1. ขอบเขตงานและระบบที่ส่งมอบ (Scope of Work)
              </p>
              <p>
                <strong>ชื่อระบบ:</strong> {agreement.projectTitle}
              </p>
              <p className="mt-1 text-slate-700">{agreement.scopeSummary}</p>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5">
              <p className="font-semibold text-navy-900 mb-1">
                ข้อ 2. อัตราค่าบริการและเงื่อนไขการชำระเงิน (Payment Terms)
              </p>
              {agreement.dealMode === 'ONE_TIME' ? (
                <p>
                  ตกลงค่าจ้างแบบ<strong>ขายขาดซอร์สโค้ด (One-Time License)</strong> รวมเป็นเงิน{' '}
                  <strong className="font-mono text-navy-900">
                    ฿{(Number(agreement.priceThb) || 0).toLocaleString('th-TH')}
                  </strong>{' '}
                  แบ่งชำระเป็น 2 งวด: งวดที่ 1 มัดจำเริ่มดำเนินงาน {depositPct}% (
                  <span className="font-mono">฿{(Number(depositAmount) || 0).toLocaleString('th-TH')}</span>) และงวดที่ 2 ชำระส่วนที่เหลือ (
                  <span className="font-mono">฿{(Number(balanceAmount) || 0).toLocaleString('th-TH')}</span>) ในวันส่งมอบระบบพร้อมโอนสิทธิ์ทั้งหมดเข้าบัญชีผู้ว่าจ้าง
                </p>
              ) : (
                <p>
                  ตกลงค่าบริการแบบ<strong>ดูแลรายเดือน (Monthly SaaS)</strong> อัตรา{' '}
                  <strong className="font-mono text-navy-900">
                    ฿{(Number(agreement.priceThb) || 0).toLocaleString('th-TH')} / เดือน
                  </strong>{' '}
                  โดยชำระตามรอบบิลทุกเดือน หากเกินกำหนดชำระเกิน 7 วันหลังแจ้งเตือน ผู้รับจ้างขอสงวนสิทธิ์ระงับการเข้าถึงระบบชั่วคราว (Fail-Closed 503) จนกว่าจะได้รับชำระครบถ้วน
                </p>
              )}
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50">
              <p className="font-semibold text-navy-900 mb-1">
                ข้อ 3. การรับประกันแก้บั๊ก ({agreement.warrantyDays} วัน) และข้อยกเว้นขอบเขตงาน
              </p>
              <ul className="space-y-1 text-slate-700">
                <li>
                  — ผู้รับจ้างรับประกันแก้ไขข้อผิดพลาดที่เกิดจากโค้ดต้นฉบับฟรีเป็นเวลา{' '}
                  <strong>{agreement.warrantyDays} วัน</strong> นับจากวันส่งมอบงาน
                </li>
                <li>
                  — ข้อยกเว้น: ไม่ครอบคลุมการพัฒนาฟีเจอร์ใหม่เพิ่มเติม การเปลี่ยนโครงสร้างคอลัมน์ใน Google Sheets โดยผู้ว่าจ้างเอง หรือการเปลี่ยนแปลงนโยบายของบริการภายนอก (เช่น LINE / Google API)
                </li>
                <li>
                  — กรณีต้องการเพิ่มฟีเจอร์นอกขอบเขตข้อ 1 หรือต่อสัญญาดูแลระบบรายปี (MA) หลังหมดประกัน จะประเมินราคาเพิ่มเติมและขออนุมัติเป็นลายลักษณ์อักษรก่อนเริ่มงานทุกครั้ง
                </li>
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 pt-6 text-center">
            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">({profile.fullName})</p>
                <p className="text-slate-500 mt-0.5">ผู้รับจ้าง / ผู้พัฒนาระบบ</p>
                <p className="text-slate-400 font-mono mt-0.5">วันที่ {agreement.date}</p>
              </div>
            </div>
            <div className="space-y-8">
              <div className="border-b border-slate-400 mx-4" />
              <div>
                <p className="font-semibold text-navy-900">
                  ({agreement.clientContact || 'ผู้มีอำนาจลงนามฝ่ายผู้ว่าจ้าง'})
                </p>
                <p className="text-slate-500 mt-0.5">ผู้ว่าจ้าง / {agreement.clientName}</p>
                <p className="text-slate-400 font-mono mt-0.5">
                  วันที่ ____ / ____ / ______
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
