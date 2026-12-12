import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { Check, ExternalLink, Printer, ReceiptText, Upload, X } from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import {
  computeContractRemainingBalance,
  computeNextDueDate,
  getTodayIsoDateMoto,
  InstallmentContractItem,
  InstallmentPaymentRecord,
  RecordPaymentSlipInput,
} from '../utils/motorcycleLogic';
import { isSafeImageDataUrl } from '../utils/portfolioLogic';
import { compressImageFile } from '../utils/imageCompressor';
import { QrCodeSvg } from './QrCodeSvg';

interface InstallmentInvoiceModalProps {
  profile: ProfileData;
  contract: InstallmentContractItem;
  paymentProfile: PaymentProfile;
  onClose: () => void;
}

export function InstallmentInvoiceModal({
  profile,
  contract,
  paymentProfile,
  onClose,
}: InstallmentInvoiceModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const nextNo = Math.min(contract.termMonths, contract.paidInstallments + 1);
  const nextDueDate = computeNextDueDate(contract);
  const remainingBalance = computeContractRemainingBalance(contract);
  const promptPayPayload =
    paymentProfile.promptPayId && contract.monthlyInstallmentThb > 0
      ? buildPromptPayPayload(paymentProfile.promptPayId, contract.monthlyInstallmentThb)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="moto-invoice-doc-title"
      data-testid="moto-invoice-pdf-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Clean top-right controls only */}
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

        {/* Clean centered A4 paper */}
        <div className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800">
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                INSTALLMENT BILLING STATEMENT
              </p>
              <h3
                id="moto-invoice-doc-title"
                className="font-display text-2xl font-bold text-navy-900 mt-1"
              >
                ใบแจ้งชำระค่างวดเช่าซื้อรถมอเตอร์ไซค์
              </h3>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่สัญญา: <strong className="text-navy-900">{contract.contractNo}</strong>
              </p>
              <p>
                งวดที่เรียกเก็บ:{' '}
                <strong className="text-navy-900">
                  {nextNo} / {contract.termMonths}
                </strong>
              </p>
              <p>
                วันครบกำหนด: <strong className="text-navy-900">{nextDueDate}</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้ให้เช่าซื้อ / ผู้รับชำระ</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · Line: {profile.lineId}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้เช่าซื้อ (ลูกค้า)</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {contract.buyerName}
              </p>
              <p className="font-mono text-slate-600">โทร: {contract.buyerPhone}</p>
              {contract.buyerAddress && (
                <p className="text-slate-600">{contract.buyerAddress}</p>
              )}
            </div>
          </div>

          {/* Item Table */}
          <table className="w-full text-left border-collapse text-xs border border-slate-200">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">รายการ</th>
                <th className="py-3 px-4 font-semibold text-right">จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-4 px-4">
                  <p className="font-semibold text-navy-900">
                    ค่างวดเช่าซื้อรถมอเตอร์ไซค์ งวดที่ {nextNo} จากทั้งหมด {contract.termMonths} งวด
                  </p>
                  <p className="text-slate-600 mt-1">
                    รุ่นรถ: {contract.motorcycleLabel}
                    {contract.plateNumber ? ` · ทะเบียน ${contract.plateNumber}` : ''}
                  </p>
                  <p className="text-slate-500 mt-0.5 font-mono">
                    ชำระแล้ว {contract.paidInstallments} งวด · ยอดคงเหลือก่อนชำระงวดนี้ ฿
                    {(Number(remainingBalance) || 0).toLocaleString('th-TH')}
                  </p>
                </td>
                <td className="py-4 px-4 text-right font-mono text-base font-bold text-navy-900 tabular-nums whitespace-nowrap">
                  ฿{(Number(contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}
                </td>
              </tr>
            </tbody>
            <tfoot className="bg-slate-50 border-t border-slate-200">
              <tr>
                <td className="py-3.5 px-4 font-bold text-navy-900">ยอดชำระสุทธิประจำงวด</td>
                <td className="py-3.5 px-4 text-right font-mono text-lg font-bold text-blue-800 tabular-nums whitespace-nowrap">
                  ฿{(Number(contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* PromptPay QR Payment Box */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row items-center justify-between gap-5 text-xs">
            <div className="space-y-1.5">
              <p className="font-semibold text-navy-900">
                ช่องทางชำระค่างวดผ่านพร้อมเพย์ (PromptPay QR)
              </p>
              <p className="text-slate-700">
                ชื่อบัญชี: <strong className="text-navy-900">{paymentProfile.accountName}</strong>
              </p>
              <p className="font-mono text-slate-700">
                พร้อมเพย์:{' '}
                <strong className="text-navy-900">
                  {formatPromptPayDisplay(paymentProfile.promptPayId)}
                </strong>
                {paymentProfile.bankDetails ? ` · ${paymentProfile.bankDetails}` : ''}
              </p>
              <p className="text-slate-500">
                สแกน QR Code เพื่อชำระยอดตรง ฿{(Number(contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')} แล้วส่งสลิปยืนยันทาง Line: {profile.lineId}
              </p>
            </div>
            {promptPayPayload && (
              <div className="bg-white border border-slate-200 p-2 rounded-lg shrink-0 text-center">
                <QrCodeSvg
                  value={promptPayPayload}
                  size={104}
                  label={`PromptPay QR ค่างวด ${contract.monthlyInstallmentThb} บาท`}
                />
                <p className="text-[10px] font-mono text-blue-800 font-semibold mt-1">
                  PromptPay · ฿{(Number(contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface HirePurchaseContractModalProps {
  profile: ProfileData;
  contract: InstallmentContractItem;
  onClose: () => void;
}

export function HirePurchaseContractModal({
  profile,
  contract,
  onClose,
}: HirePurchaseContractModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const financedAmount = Math.max(0, contract.cashPriceThb - contract.downPaymentThb);
  const totalInstallmentSum = contract.monthlyInstallmentThb * contract.termMonths;
  const totalContractValue = contract.downPaymentThb + totalInstallmentSum;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="moto-contract-doc-title"
      data-testid="moto-contract-pdf-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right controls only */}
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

        {/* Clean centered A4 paper */}
        <div className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800">
          <div className="border-b-2 border-navy-900 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-blue-800 uppercase tracking-wider">
                HIRE-PURCHASE AGREEMENT &amp; VEHICLE HANDOVER
              </p>
              <h3
                id="moto-contract-doc-title"
                className="font-display text-2xl font-bold text-navy-900 mt-1"
              >
                หนังสือสัญญาเช่าซื้อรถจักรยานยนต์ และใบส่งมอบรถ
              </h3>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่สัญญา: <strong className="text-navy-900">{contract.contractNo}</strong>
              </p>
              <p>
                วันที่ทำสัญญา: <strong className="text-navy-900">{contract.startDate}</strong>
              </p>
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ฝ่ายผู้ให้เช่าซื้อ / ผู้ส่งมอบรถ</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · Line: {profile.lineId}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ฝ่ายผู้เช่าซื้อ / ผู้รับมอบรถ</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {contract.buyerName}
              </p>
              <p className="font-mono text-slate-600">
                โทร: {contract.buyerPhone}
                {contract.buyerIdRef ? ` · อ้างอิงบัตร: ${contract.buyerIdRef}` : ''}
              </p>
              {contract.buyerAddress && (
                <p className="text-slate-600">{contract.buyerAddress}</p>
              )}
            </div>
          </div>

          {/* Vehicle & Financial Summary */}
          <div className="border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <p className="font-semibold text-navy-900">
              ข้อ 1. รายละเอียดทรัพย์สินที่เช่าซื้อและเงื่อนไขการชำระเงิน
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-slate-700">
              <p>
                รุ่นรถจักรยานยนต์:{' '}
                <strong className="text-navy-900">{contract.motorcycleLabel}</strong>
              </p>
              <p>
                หมายเลขทะเบียน:{' '}
                <strong className="font-mono text-navy-900">
                  {contract.plateNumber || 'รอจดทะเบียน / ตามเล่ม'}
                </strong>
              </p>
              <p>
                หมายเลขตัวถัง:{' '}
                <strong className="font-mono text-navy-900">
                  {contract.chassisNumber || 'ระบุตามคู่มือจดทะเบียน'}
                </strong>
              </p>
              <p>
                วันครบกำหนดชำระทุกเดือน:{' '}
                <strong className="font-mono text-navy-900">วันที่ {contract.dueDay} ของทุกเดือน</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
              <div>
                <p className="text-slate-500">ราคาเงินสด</p>
                <p className="font-mono text-sm font-bold text-navy-900 tabular-nums mt-0.5">
                  ฿{(Number(contract.cashPriceThb) || 0).toLocaleString('th-TH')}
                </p>
              </div>
              <div>
                <p className="text-slate-500">เงินดาวน์วันรับรถ</p>
                <p className="font-mono text-sm font-bold text-navy-900 tabular-nums mt-0.5">
                  ฿{(Number(contract.downPaymentThb) || 0).toLocaleString('th-TH')}
                </p>
              </div>
              <div>
                <p className="text-slate-500">ยอดจัดเช่าซื้อ</p>
                <p className="font-mono text-sm font-bold text-navy-900 tabular-nums mt-0.5">
                  ฿{(Number(financedAmount) || 0).toLocaleString('th-TH')}
                </p>
              </div>
              <div>
                <p className="text-slate-500">ค่างวด / เดือน ({contract.termMonths} งวด)</p>
                <p className="font-mono text-sm font-bold text-blue-800 tabular-nums mt-0.5">
                  ฿{(Number(contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}
                </p>
              </div>
            </div>
            <p className="text-slate-500 font-mono">
              ยอดรวมตามสัญญาเช่าซื้อทั้งหมด (รวมดาวน์): ฿{(Number(totalContractValue) || 0).toLocaleString('th-TH')} (อัตราดอกเบี้ย {contract.monthlyInterestRatePct}% ต่อเดือน)
            </p>
          </div>

          {/* Key Clauses & Handover Confirmation */}
          <div className="space-y-2 text-xs text-slate-700 leading-relaxed">
            <p className="font-semibold text-navy-900">
              ข้อ 2. ข้อตกลงการเช่าซื้อและการตรวจรับมอบรถ
            </p>
            <p>
              2.1 กรรมสิทธิ์ในรถจักรยานยนต์ยังคงเป็นของผู้ให้เช่าซื้อจนกว่าผู้เช่าซื้อจะชำระค่างวดครบถ้วนตามสัญญา เมื่อชำระครบแล้วผู้ให้เช่าซื้อจะดำเนินการโอนกรรมสิทธิ์และส่งมอบเล่มทะเบียนตัวจริงให้ทันที
            </p>
            <p>
              2.2 ผู้เช่าซื้อได้ตรวจสอบสภาพรถจักรยานยนต์ ระบบไฟฟ้า เครื่องยนต์ ระบบเบรก กุญแจ และเอกสารสำเนาคู่มือจดทะเบียนเรียบร้อยแล้ว และรับมอบรถไปใช้งานในสภาพสมบูรณ์ ณ วันทำสัญญานี้
            </p>
            <p>
              2.3 ผู้เช่าซื้อตกลงชำระค่างวดตรงตามกำหนดทุกวันที่ {contract.dueDay} ของเดือน และห้ามนำรถไปจำนำ ขายต่อ หรือโอนสิทธิ์ให้บุคคลภายนอกก่อนชำระค่างวดครบถ้วน
            </p>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-6 pt-8 text-center text-xs">
            <div className="space-y-1.5">
              <div className="border-b border-slate-400 h-10" />
              <p className="font-semibold text-navy-900">({profile.fullName})</p>
              <p className="text-slate-500">ผู้ให้เช่าซื้อ / ผู้ส่งมอบรถ</p>
            </div>
            <div className="space-y-1.5">
              <div className="border-b border-slate-400 h-10" />
              <p className="font-semibold text-navy-900">({contract.buyerName})</p>
              <p className="text-slate-500">ผู้เช่าซื้อ / ผู้รับมอบรถ</p>
            </div>
            <div className="space-y-1.5">
              <div className="border-b border-slate-400 h-10" />
              <p className="font-semibold text-navy-900">(........................................)</p>
              <p className="text-slate-500">พยาน</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface InstallmentReceiptModalProps {
  profile: ProfileData;
  contract: InstallmentContractItem;
  record: InstallmentPaymentRecord;
  onClose: () => void;
}

export function InstallmentReceiptModal({
  profile,
  contract,
  record,
  onClose,
}: InstallmentReceiptModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const remainingAfterThisInstallment =
    Math.max(0, contract.termMonths - record.installmentNo) *
    contract.monthlyInstallmentThb;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="moto-receipt-doc-title"
      data-testid="moto-receipt-pdf-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto p-4 sm:p-8 flex flex-col items-center"
    >
      <div className="w-full max-w-[794px] mx-auto my-auto flex flex-col gap-3">
        {/* Minimal top-right controls only */}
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

        {/* Clean centered A4 paper */}
        <div className="printable-document bg-white rounded-lg shadow-2xl p-6 sm:p-10 space-y-6 text-slate-800">
          <div className="border-b-2 border-emerald-800 pb-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                OFFICIAL PAYMENT RECEIPT
              </p>
              <h3
                id="moto-receipt-doc-title"
                className="font-display text-2xl font-bold text-navy-900 mt-1"
              >
                ใบเสร็จรับเงินค่างวดรถมอเตอร์ไซค์
              </h3>
            </div>
            <div className="text-xs font-mono text-slate-600 sm:text-right space-y-0.5">
              <p>
                เลขที่ใบเสร็จ: <strong className="text-navy-900">{record.receiptNo}</strong>
              </p>
              <p>
                เลขที่สัญญา: <strong className="text-navy-900">{contract.contractNo}</strong>
              </p>
              <p>
                วันที่รับชำระ: <strong className="text-navy-900">{record.paidDate}</strong>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ผู้รับเงิน / ผู้ให้เช่าซื้อ</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {profile.fullName}
              </p>
              <p className="font-mono text-slate-600">
                โทร: {profile.phoneDisplay} · Line: {profile.lineId}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="font-semibold text-slate-500">ได้รับเงินจาก (ผู้เช่าซื้อ)</p>
              <p className="font-display text-sm font-bold text-navy-900">
                {contract.buyerName}
              </p>
              <p className="font-mono text-slate-600">โทร: {contract.buyerPhone}</p>
              {contract.plateNumber && (
                <p className="text-slate-600">ทะเบียนรถ: {contract.plateNumber}</p>
              )}
            </div>
          </div>

          <table className="w-full text-left border-collapse text-xs border border-slate-200">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">รายการรับชำระ</th>
                <th className="py-3 px-4 font-semibold text-right">จำนวนเงิน (บาท)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="py-4 px-4">
                  <p className="font-semibold text-navy-900">
                    รับชำระค่างวดเช่าซื้อ งวดที่ {record.installmentNo} จากทั้งหมด{' '}
                    {contract.termMonths} งวด
                  </p>
                  <p className="text-slate-600 mt-1">
                    รุ่นรถ: {contract.motorcycleLabel}
                    {contract.plateNumber ? ` · ทะเบียน ${contract.plateNumber}` : ''}
                  </p>
                  {record.note && (
                    <p className="text-slate-500 mt-0.5">หมายเหตุ: {record.note}</p>
                  )}
                  <p className="text-slate-500 mt-1 font-mono">
                    ยอดคงเหลือหลังชำระงวดนี้: ฿
                    {(Number(remainingAfterThisInstallment) || 0).toLocaleString('th-TH')} (เหลือ{' '}
                    {Math.max(0, contract.termMonths - record.installmentNo)} งวด)
                  </p>
                </td>
                <td className="py-4 px-4 text-right font-mono text-base font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                  ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')}
                </td>
              </tr>
            </tbody>
            <tfoot className="bg-emerald-50/50 border-t border-slate-200">
              <tr>
                <td className="py-3.5 px-4 font-bold text-navy-900">
                  ยอดรับชำระสุทธิ (ชำระเรียบร้อยแล้ว)
                </td>
                <td className="py-3.5 px-4 text-right font-mono text-lg font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                  ฿{(Number(record.amountThb) || 0).toLocaleString('th-TH')}
                </td>
              </tr>
            </tfoot>
          </table>

          {/* Attached Payment Slip Evidence (if provided) */}
          {(record.slipDataUrl || record.slipDriveUrl) && (
            <div className="border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4 text-xs bg-slate-50/60">
              {record.slipDataUrl && (
                <img
                  src={record.slipDataUrl}
                  alt={`หลักฐานสลิปโอนเงิน ${record.receiptNo}`}
                  className="w-28 max-h-40 object-contain rounded border border-slate-200 bg-white shrink-0"
                />
              )}
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-navy-900">หลักฐานการโอนเงิน (Payment Slip)</p>
                {record.slipFileName && (
                  <p className="font-mono text-slate-600 truncate">ไฟล์: {record.slipFileName}</p>
                )}
                {record.slipDriveUrl && (
                  <a
                    href={record.slipDriveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-blue-800 hover:underline no-print"
                  >
                    <span>เปิดไฟล์สลิปที่บันทึกบน Google Drive</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                )}
                <p className="text-slate-500">
                  ตรวจสอบยอดโอนและออกใบเสร็จรับเงินฉบับนี้เรียบร้อยแล้ว
                </p>
              </div>
            </div>
          )}

          {/* Receiver Signature */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
            <div className="space-y-1.5">
              <div className="border-b border-slate-300 h-10" />
              <p className="font-semibold text-navy-900">({contract.buyerName})</p>
              <p className="text-slate-500">ผู้ชำระเงิน</p>
            </div>
            <div className="space-y-1.5">
              <div className="border-b border-slate-300 h-10" />
              <p className="font-semibold text-navy-900">({profile.fullName})</p>
              <p className="text-slate-500">ผู้รับเงิน / ออกใบเสร็จ</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RecordPaymentSlipModalProps {
  contract: InstallmentContractItem;
  hasDriveSync: boolean;
  onClose: () => void;
  onConfirm: (
    input: RecordPaymentSlipInput
  ) => Promise<{ ok: boolean; error?: string; slipDriveUrl?: string }>;
}

export function RecordPaymentSlipModal({
  contract,
  hasDriveSync,
  onClose,
  onConfirm,
}: RecordPaymentSlipModalProps) {
  const nextNo = Math.min(contract.termMonths, contract.paidInstallments + 1);
  const [paidDate, setPaidDate] = useState(getTodayIsoDateMoto());
  const [amountThb, setAmountThb] = useState(contract.monthlyInstallmentThb);
  const [note, setNote] = useState('โอนชำระผ่านพร้อมเพย์เรียบร้อย');
  const [slipDataUrl, setSlipDataUrl] = useState<string | undefined>(undefined);
  const [slipFileName, setSlipFileName] = useState<string | undefined>(undefined);
  const [slipCompressionInfo, setSlipCompressionInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handleSlipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSlipCompressionInfo('กำลังบีบอัดรูปสลิปอัตโนมัติ...');
    const res = await compressImageFile(file);
    if (!res.ok || !res.dataUrl || !isSafeImageDataUrl(res.dataUrl)) {
      setSlipCompressionInfo(null);
      setErrorMsg(res.error || 'รองรับเฉพาะไฟล์รูปภาพ PNG / JPG / WebP');
      return;
    }
    setSlipDataUrl(res.dataUrl);
    setSlipFileName(file.name);
    setSlipCompressionInfo(res.summaryText || 'บีบอัดรูปสลิปเรียบร้อยแล้ว');
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(amountThb) || amountThb <= 0) {
      setErrorMsg('กรุณาระบุยอดเงินที่รับชำระมากกว่า 0 บาท');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onConfirm({
        paidDate,
        amountThb,
        note,
        slipDataUrl,
        slipFileName,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'บันทึกการรับชำระไม่สำเร็จ');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-slip-title"
      data-testid="record-payment-slip-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 flex items-center justify-center no-print"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden"
        noValidate
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono font-semibold text-blue-800">
              {contract.contractNo} · งวดที่ {nextNo}/{contract.termMonths}
            </p>
            <h3
              id="record-payment-slip-title"
              className="font-display text-base font-bold text-navy-900 mt-0.5"
            >
              บันทึกชำระค่างวด + แนบสลิป &amp; ออกใบเสร็จ PDF
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="ปิดหน้าต่างบันทึกรับชำระ"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3">
            <p className="font-semibold text-navy-900">{contract.buyerName}</p>
            <p className="text-slate-600 mt-0.5">{contract.motorcycleLabel}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="pay-slip-date" className="block font-semibold text-slate-700 mb-1.5">
                วันที่รับชำระ *
              </label>
              <input
                id="pay-slip-date"
                type="date"
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
            <div>
              <label htmlFor="pay-slip-amount" className="block font-semibold text-slate-700 mb-1.5">
                ยอดเงินที่ได้รับ (บาท) *
              </label>
              <input
                id="pay-slip-amount"
                type="number"
                min={1}
                value={amountThb}
                onChange={(e) => setAmountThb(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pay-slip-note" className="block font-semibold text-slate-700 mb-1.5">
              หมายเหตุบนใบเสร็จ
            </label>
            <input
              id="pay-slip-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น โอนผ่านพร้อมเพย์เรียบร้อย"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          {/* Slip Upload Box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">
                แนบภาพสลิปโอนเงิน (ไม่บังคับ)
              </span>
              {hasDriveSync && (
                <span className="text-[11px] font-medium text-emerald-700">
                  เชื่อม Google Drive แล้ว · อัปโหลดเก็บอัตโนมัติ
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{slipDataUrl ? 'เปลี่ยนรูปสลิป' : 'เลือกรูปสลิป (PNG/JPG)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleSlipUpload}
                  className="sr-only"
                />
              </label>
              {slipFileName && (
                <span className="font-mono text-slate-600 truncate max-w-[220px]">
                  {slipFileName}
                </span>
              )}
              {slipDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setSlipDataUrl(undefined);
                    setSlipFileName(undefined);
                    setSlipCompressionInfo(null);
                  }}
                  className="text-red-700 hover:underline font-medium"
                >
                  ลบสลิป
                </button>
              )}
            </div>

            {slipCompressionInfo && (
              <p className="text-[11px] font-medium text-emerald-700">{slipCompressionInfo}</p>
            )}

            {slipDataUrl && (
              <div className="pt-1">
                <img
                  src={slipDataUrl}
                  alt="ตัวอย่างสลิปโอนเงิน"
                  className="max-h-40 rounded-lg border border-slate-200 object-contain bg-slate-50 p-1"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={submitting}
            data-testid="confirm-record-payment-slip-btn"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 disabled:opacity-60 transition-colors"
          >
            {submitting ? (
              <span>กำลังบันทึก...</span>
            ) : (
              <>
                <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>บันทึกชำระ &amp; ออกใบเสร็จ PDF</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

