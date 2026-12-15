import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Plus,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CompanyBranding,
  DEFAULT_COMPANY_BRANDING,
  InvoiceDocumentType,
  InvoiceRecord,
  Quotation,
  SlipVerificationResult,
} from '../types';
import { buildPromptPayPayload } from '../utils/promptPay';
import { compressImageFile } from '../utils/imageCompressor';

interface BillingInvoicesPanelProps {
  invoices: InvoiceRecord[];
  quotations: Quotation[];
  branding?: CompanyBranding;
  isAdmin: boolean;
  onCreateInvoice: (payload: {
    documentType: InvoiceDocumentType;
    quotationId?: string;
    customerName: string;
    customerCompany?: string;
    customerAddress?: string;
    customerPhone?: string;
    customerTaxId?: string;
    projectTitle: string;
    items: Array<{ description: string; qty: number; unit: string; unitPrice: number }>;
    discountPercent: number;
    vatEnabled: boolean;
    whtRate: number;
    issueDate: string;
    dueDate: string;
    paymentInfo?: string;
    notes?: string;
  }) => Promise<void>;
  onUpdateInvoice: (
    id: string,
    patch: { paidAmount?: number; status?: string; dueDate?: string; notes?: string }
  ) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onSendOverdueAlert: () => Promise<{ ok: boolean; overdueCount: number; unpaidCount: number }>;
  onGenerateMaRecurring?: (billingMonth?: string) => Promise<{ createdCount: number; billingMonth: string }>;
  onVerifySlip?: (payload: {
    invoiceId: string;
    expectedAmount: number;
    imageDataUrl: string;
    autoRecordPayment: boolean;
  }) => Promise<{ verification: SlipVerificationResult; recordedPayment: unknown }>;
}

const DOC_TYPE_LABEL: Record<InvoiceDocumentType, { th: string; en: string }> = {
  INVOICE: { th: 'ใบแจ้งหนี้', en: 'INVOICE' },
  BILLING_NOTE: { th: 'ใบวางบิล', en: 'BILLING NOTE' },
  TAX_INVOICE: { th: 'ใบกำกับภาษี / ใบเสร็จรับเงิน', en: 'TAX INVOICE' },
};

const STATUS_META: Record<string, { label: string; tone: string }> = {
  ISSUED: { label: 'รอชำระ', tone: 'text-blue-700' },
  PARTIAL: { label: 'ชำระบางส่วน', tone: 'text-amber-700' },
  PAID: { label: 'ชำระครบแล้ว', tone: 'text-emerald-700' },
  OVERDUE: { label: 'เกินกำหนด', tone: 'text-red-700' },
  VOID: { label: 'ยกเลิก', tone: 'text-slate-400' },
};

function todayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function daysOverdue(dueDate: string, today: string): number {
  if (!dueDate || dueDate >= today) return 0;
  const a = new Date(`${dueDate}T00:00:00`).getTime();
  const b = new Date(`${today}T00:00:00`).getTime();
  return Math.max(0, Math.floor((b - a) / 86400000));
}

export const BillingInvoicesPanel: React.FC<BillingInvoicesPanelProps> = ({
  invoices,
  quotations,
  branding,
  isAdmin,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onSendOverdueAlert,
  onGenerateMaRecurring,
  onVerifySlip,
}) => {
  const brand = branding || DEFAULT_COMPANY_BRANDING;
  const brandColor = brand.primaryColor || '#0F244A';
  const today = useMemo(() => todayYmd(), []);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNPAID' | 'OVERDUE' | 'PAID'>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [maBillingBusy, setMaBillingBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecord | null>(null);
  const [partialPayId, setPartialPayId] = useState<string | null>(null);
  const [partialPayAmount, setPartialPayAmount] = useState('');

  // PromptPay Dynamic QR & AI Slip Verification modal state
  const [qrModalInvoice, setQrModalInvoice] = useState<InvoiceRecord | null>(null);
  const [qrPromptPayId, setQrPromptPayId] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [slipDataUrl, setSlipDataUrl] = useState<string>('');
  const [slipBusy, setSlipBusy] = useState(false);
  const [slipResult, setSlipResult] = useState<SlipVerificationResult | null>(null);
  const [slipError, setSlipError] = useState<string | null>(null);

  useEffect(() => {
    if (!qrModalInvoice) {
      setQrDataUrl('');
      return;
    }
    const target = qrPromptPayId.trim() || brand.promptPayId || brand.companyTaxId || brand.companyPhone || '';
    const payload = buildPromptPayPayload(target, qrModalInvoice.balanceDue > 0 ? qrModalInvoice.balanceDue : qrModalInvoice.grandTotal);
    if (!payload) {
      setQrDataUrl('');
      return;
    }
    void QRCode.toDataURL(payload, { width: 240, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [qrModalInvoice, qrPromptPayId, brand.promptPayId, brand.companyTaxId, brand.companyPhone]);

  const handleOpenQrModal = (inv: InvoiceRecord) => {
    setQrModalInvoice(inv);
    setQrPromptPayId(brand.promptPayId || brand.companyTaxId || brand.companyPhone || '');
    setSlipDataUrl('');
    setSlipResult(null);
    setSlipError(null);
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSlipError(null);
    setSlipResult(null);
    try {
      const compressed = await compressImageFile(file);
      setSlipDataUrl(compressed.dataUrl);
    } catch {
      setSlipError('ไม่สามารถอ่านไฟล์รูปภาพสลิปได้');
    }
  };

  const handleVerifySlipNow = async (autoRecordPayment: boolean) => {
    if (!qrModalInvoice || !slipDataUrl || !onVerifySlip) return;
    setSlipBusy(true);
    setSlipError(null);
    try {
      const res = await onVerifySlip({
        invoiceId: qrModalInvoice.id,
        expectedAmount: qrModalInvoice.balanceDue > 0 ? qrModalInvoice.balanceDue : qrModalInvoice.grandTotal,
        imageDataUrl: slipDataUrl,
        autoRecordPayment,
      });
      setSlipResult(res.verification);
      if (res.recordedPayment) {
        setNotice({
          type: 'ok',
          text: `ตรวจสลิป AI ผ่านและบันทึกชำระเงินสำหรับ ${qrModalInvoice.id} เรียบร้อยแล้ว`,
        });
      }
    } catch (err) {
      setSlipError(err instanceof Error ? err.message : 'ตรวจสอบสลิปไม่สำเร็จ');
    } finally {
      setSlipBusy(false);
    }
  };

  const handleGenerateMaBills = async () => {
    if (!onGenerateMaRecurring) return;
    setMaBillingBusy(true);
    setNotice(null);
    try {
      const res = await onGenerateMaRecurring();
      setNotice({
        type: 'ok',
        text:
          res.createdCount > 0
            ? `ออกใบวางบิลสัญญา MA ประจำเดือน ${res.billingMonth} อัตโนมัติแล้ว ${res.createdCount} ฉบับ`
            : `สัญญา MA ทุกฉบับในเดือน ${res.billingMonth} ออกบิลครบแล้ว`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'ออกบิล MA อัตโนมัติไม่สำเร็จ',
      });
    } finally {
      setMaBillingBusy(false);
    }
  };

  // Form state
  const [docType, setDocType] = useState<InvoiceDocumentType>('INVOICE');
  const [sourceQuotationId, setSourceQuotationId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerTaxId, setCustomerTaxId] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [issueDate, setIssueDate] = useState(() => todayYmd());
  const [dueDate, setDueDate] = useState(() => addDaysYmd(todayYmd(), 30));
  const [discountPercent, setDiscountPercent] = useState('0');
  const [vatEnabled, setVatEnabled] = useState(true);
  const [whtRate, setWhtRate] = useState('0');
  const [paymentInfo, setPaymentInfo] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<Array<{ description: string; qty: number; unit: string; unitPrice: number }>>([
    { description: '', qty: 1, unit: 'งาน', unitPrice: 0 },
  ]);

  // AR Aging computation
  const aging = useMemo(() => {
    let current = 0;
    let d1to7 = 0;
    let d8to30 = 0;
    let dOver30 = 0;
    let unpaidCount = 0;
    for (const inv of invoices) {
      if (inv.status === 'PAID' || inv.status === 'VOID' || inv.balanceDue <= 0) continue;
      unpaidCount += 1;
      const ov = daysOverdue(inv.dueDate, today);
      if (ov <= 0) current += inv.balanceDue;
      else if (ov <= 7) d1to7 += inv.balanceDue;
      else if (ov <= 30) d8to30 += inv.balanceDue;
      else dOver30 += inv.balanceDue;
    }
    return { current, d1to7, d8to30, dOver30, total: current + d1to7 + d8to30 + dOver30, unpaidCount };
  }, [invoices, today]);

  const filteredInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'PAID') return inv.status === 'PAID';
      if (statusFilter === 'OVERDUE') return inv.status !== 'PAID' && inv.status !== 'VOID' && inv.dueDate < today;
      return inv.status !== 'PAID' && inv.status !== 'VOID';
    });
  }, [invoices, statusFilter, today]);

  const handleImportQuotation = (qtId: string) => {
    setSourceQuotationId(qtId);
    const qt = quotations.find((q) => q.id === qtId);
    if (!qt) return;
    setCustomerName(qt.customerName || '');
    setCustomerCompany(qt.customerCompany || '');
    setCustomerPhone(qt.customerPhone || '');
    setProjectTitle(qt.projectTitle || '');
    const derivedDiscPct =
      qt.subtotal > 0 && qt.discountAmount > 0
        ? Number(((qt.discountAmount / qt.subtotal) * 100).toFixed(2))
        : 0;
    setDiscountPercent(String(derivedDiscPct));
    setVatEnabled(qt.vatEnabled);
    if (qt.withholdingTaxRate) setWhtRate(String(qt.withholdingTaxRate));
    setPaymentInfo(qt.paymentInfo || '');
    setNotes(qt.notes || '');
    if (qt.items.length > 0) {
      setItems(
        qt.items.map((it) => ({
          description: it.description,
          qty: it.qty,
          unit: it.unit,
          unitPrice: it.unitPrice,
        }))
      );
    }
  };

  const draftTotals = useMemo(() => {
    const subtotal = items.reduce((s, it) => s + (Number(it.qty) || 0) * (Number(it.unitPrice) || 0), 0);
    const disc = (subtotal * (Math.max(0, Math.min(100, Number(discountPercent) || 0)))) / 100;
    const afterDisc = Math.max(0, subtotal - disc);
    const vat = vatEnabled ? (afterDisc * 7) / 100 : 0;
    const wht = (afterDisc * (Number(whtRate) || 0)) / 100;
    return { subtotal, disc, vat, wht, grandTotal: afterDisc + vat, netTransfer: afterDisc + vat - wht };
  }, [items, discountPercent, vatEnabled, whtRate]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const validItems = items.filter((it) => it.description.trim());
    if (!customerName.trim() || !projectTitle.trim() || validItems.length === 0) {
      setNotice({ type: 'err', text: 'กรุณากรอกชื่อลูกค้า หัวข้องาน และรายการอย่างน้อย 1 รายการ' });
      return;
    }
    setSaving(true);
    try {
      await onCreateInvoice({
        documentType: docType,
        quotationId: sourceQuotationId || undefined,
        customerName: customerName.trim(),
        customerCompany: customerCompany.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        customerTaxId: customerTaxId.trim() || undefined,
        projectTitle: projectTitle.trim(),
        items: validItems,
        discountPercent: Number(discountPercent) || 0,
        vatEnabled,
        whtRate: Number(whtRate) || 0,
        issueDate,
        dueDate,
        paymentInfo: paymentInfo.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setShowCreate(false);
      setSourceQuotationId('');
      setCustomerName('');
      setCustomerCompany('');
      setCustomerTaxId('');
      setCustomerAddress('');
      setCustomerPhone('');
      setProjectTitle('');
      setItems([{ description: '', qty: 1, unit: 'งาน', unitPrice: 0 }]);
      setNotice({ type: 'ok', text: 'ออกเอกสารใบแจ้งหนี้ / ใบวางบิลเรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ออกเอกสารไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendAlert = async () => {
    setNotice(null);
    setSendingAlert(true);
    try {
      const res = await onSendOverdueAlert();
      setNotice({
        type: 'ok',
        text: `ส่งสรุปลูกหนี้คงค้างเข้า LINE แล้ว (ค้างชำระ ${res.unpaidCount} ใบ · เกินกำหนด ${res.overdueCount} ใบ)`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ส่งแจ้งเตือน LINE ไม่สำเร็จ' });
    } finally {
      setSendingAlert(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* AR Aging KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">ยังไม่ถึงกำหนดชำระ</div>
          <div className="text-xl font-extrabold text-[#0F244A] font-mono tabular-nums mt-1">
            ฿{(Number(aging.current) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">อยู่ในเครดิตเทอมปกติ</div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-amber-700">เกินกำหนด 1–7 วัน</div>
          <div className="text-xl font-extrabold text-amber-700 font-mono tabular-nums mt-1">
            ฿{(Number(aging.d1to7) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">ควรเริ่มติดตามชำระ</div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-orange-700">เกินกำหนด 8–30 วัน</div>
          <div className="text-xl font-extrabold text-orange-700 font-mono tabular-nums mt-1">
            ฿{(Number(aging.d8to30) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">เร่งรัดวางบิล</div>
        </div>
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-rose-700">เกินกำหนด &gt; 30 วัน</div>
          <div className="text-xl font-extrabold text-rose-700 font-mono tabular-nums mt-1">
            ฿{(Number(aging.dOver30) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">ลูกหนี้ค้างนาน ({aging.unpaidCount} ใบค้างรวม)</div>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/80 p-1">
          {([
            ['ALL', 'ทั้งหมด'],
            ['UNPAID', 'ค้างชำระ'],
            ['OVERDUE', 'เกินกำหนด'],
            ['PAID', 'ชำระครบ'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === key
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-[#0F244A]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <a
          href="https://web-staging-del.pages.dev/#solution-pricing"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-[#0F244A] hover:bg-blue-100 text-xs font-semibold"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          อัปเกรดแพ็กเกจ
        </a>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {onGenerateMaRecurring && (
              <button
                type="button"
                onClick={() => void handleGenerateMaBills()}
                disabled={maBillingBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50/70 text-[#0F244A] hover:bg-blue-100/80 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {maBillingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarClock className="w-3.5 h-3.5" />}
                ออกบิลรอบสัญญา MA อัตโนมัติ
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSendAlert()}
              disabled={sendingAlert}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              {sendingAlert ? 'กำลังส่ง LINE...' : 'แจ้งเตือนยอดค้างเข้า LINE'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer"
              style={{ backgroundColor: brandColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              ออกใบแจ้งหนี้ / วางบิล / ใบกำกับภาษี
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Create Form */}
      {showCreate && isAdmin && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900">สร้างเอกสารการเงินใหม่</h4>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ประเภทเอกสาร</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as InvoiceDocumentType)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="INVOICE">ใบแจ้งหนี้ (INV)</option>
                <option value="BILLING_NOTE">ใบวางบิล (BN)</option>
                <option value="TAX_INVOICE">ใบกำกับภาษี / ใบเสร็จ (TAX)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">ดึงรายการจากใบเสนอราคา (1 คลิก — ไม่บังคับ)</label>
              <select
                value={sourceQuotationId}
                onChange={(e) => handleImportQuotation(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="">-- กรอกรายการเอง --</option>
                {quotations.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.id} · {q.customerName} — {q.projectTitle} (฿{q.grandTotal.toLocaleString('th-TH')})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อลูกค้า *</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">บริษัท / หน่วยงาน</label>
              <input
                type="text"
                value={customerCompany}
                onChange={(e) => setCustomerCompany(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">เลขประจำตัวผู้เสียภาษีลูกค้า</label>
              <input
                type="text"
                value={customerTaxId}
                onChange={(e) => setCustomerTaxId(e.target.value)}
                placeholder="01055XXXXXXXX"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">เบอร์โทรลูกค้า</label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">หัวข้องาน / โครงการ *</label>
              <input
                type="text"
                value={projectTitle}
                onChange={(e) => setProjectTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ที่อยู่ลูกค้า (สำหรับใบกำกับภาษี)</label>
              <input
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">วันที่ออกเอกสาร</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">วันครบกำหนดชำระ</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ส่วนลด (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">หัก ณ ที่จ่าย (WHT)</label>
              <select
                value={whtRate}
                onChange={(e) => setWhtRate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
              >
                <option value="0">ไม่หัก (0%)</option>
                <option value="1">1% (ค่าขนส่ง)</option>
                <option value="3">3% (ค่าบริการ/รับเหมา)</option>
                <option value="5">5% (ค่าเช่า)</option>
              </select>
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">รายการสินค้า / บริการ</span>
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, { description: '', qty: 1, unit: 'งาน', unitPrice: 0 }])}
                className="text-xs font-semibold text-blue-700 hover:underline"
              >
                + เพิ่มแถวรายการ
              </button>
            </div>
            {items.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={it.description}
                  onChange={(e) =>
                    setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))
                  }
                  placeholder={`รายการที่ ${idx + 1}`}
                  className="col-span-12 sm:col-span-6 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  value={it.qty}
                  onChange={(e) =>
                    setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) || 0 } : x)))
                  }
                  className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-mono text-right"
                />
                <input
                  type="text"
                  value={it.unit}
                  onChange={(e) =>
                    setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)))
                  }
                  className="col-span-3 sm:col-span-1 rounded-lg border border-slate-200 px-2 py-1.5 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={it.unitPrice}
                  onChange={(e) =>
                    setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, unitPrice: Number(e.target.value) || 0 } : x)))
                  }
                  className="col-span-4 sm:col-span-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-mono text-right"
                />
                <button
                  type="button"
                  disabled={items.length <= 1}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-slate-400 hover:text-red-600 disabled:opacity-30 flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input type="checkbox" checked={vatEnabled} onChange={(e) => setVatEnabled(e.target.checked)} />
              คำนวณภาษีมูลค่าเพิ่ม VAT 7%
            </label>
            <div className="text-right text-xs font-mono tabular-nums space-y-0.5">
              <div className="text-slate-600">
                รวมสุทธิ: <span className="text-base font-bold text-slate-900">฿{draftTotals.grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
              {draftTotals.wht > 0 && (
                <div className="text-slate-500">
                  หัก ณ ที่จ่าย {whtRate}%: -฿{draftTotals.wht.toLocaleString('th-TH', { minimumFractionDigits: 2 })} · ยอดโอนจริง ฿{draftTotals.netTransfer.toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50"
              style={{ backgroundColor: brandColor }}
            >
              {saving ? 'กำลังออกเอกสาร...' : 'บันทึกและออกเอกสาร'}
            </button>
          </div>
        </form>
      )}

      {/* Invoice Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredInvoices.length === 0 ? (
          <div className="p-10 text-center">
            <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700">ยังไม่มีเอกสารใบแจ้งหนี้ / ใบวางบิล</div>
            <p className="text-xs text-slate-500 mt-1">
              สามารถออกเอกสารใหม่ได้ทันที หรือดึงรายการจากใบเสนอราคาที่ลูกค้าอนุมัติแล้วใน 1 คลิก
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredInvoices.map((inv) => {
              const ov = inv.status !== 'PAID' && inv.status !== 'VOID' ? daysOverdue(inv.dueDate, today) : 0;
              const statusKey = ov > 0 ? 'OVERDUE' : inv.status;
              const stMeta = STATUS_META[statusKey] || STATUS_META.ISSUED;
              const docLabel = DOC_TYPE_LABEL[inv.documentType] || DOC_TYPE_LABEL.INVOICE;

              return (
                <div key={inv.id} className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-mono font-bold text-slate-900">{inv.id}</span>
                      <span className="text-xs text-slate-500">{docLabel.th}</span>
                      <span className="text-slate-300">·</span>
                      <span className={`text-xs font-bold ${stMeta.tone}`}>
                        {stMeta.label}
                        {ov > 0 ? ` (${ov} วัน)` : ''}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700 font-medium truncate">
                      {inv.customerName}
                      {inv.customerCompany ? ` (${inv.customerCompany})` : ''} — {inv.projectTitle}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ออกวันที่ {inv.issueDate} · ครบกำหนด {inv.dueDate}
                      {inv.quotationId ? ` · อ้างอิง ${inv.quotationId}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                    <div className="text-left sm:text-right font-mono tabular-nums">
                      <div className="text-sm font-bold text-[#0F244A]">
                        ฿{(Number(inv.grandTotal) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        รับแล้ว ฿{(Number(inv.paidAmount) || 0).toLocaleString('th-TH')} · ค้าง{' '}
                        <span className={inv.balanceDue > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-700'}>
                          ฿{(Number(inv.balanceDue) || 0).toLocaleString('th-TH')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewInvoice(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        พิมพ์ A4
                      </button>

                      {isAdmin && inv.status !== 'PAID' && inv.status !== 'VOID' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenQrModal(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            PromptPay QR & สลิป AI
                          </button>
                          <button
                            type="button"
                            onClick={() => void onUpdateInvoice(inv.id, { paidAmount: inv.grandTotal, status: 'PAID' })}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                          >
                            รับครบแล้ว
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPartialPayId(partialPayId === inv.id ? null : inv.id);
                              setPartialPayAmount(String(inv.paidAmount || ''));
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            รับบางส่วน
                          </button>
                        </>
                      )}

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => void onDeleteInvoice(inv.id)}
                          title="ลบเอกสาร"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {partialPayId === inv.id && (
                    <div className="lg:col-span-2 w-full flex items-center gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs text-slate-600">ยอดรับชำระสะสม (บาท):</span>
                      <input
                        type="number"
                        min={0}
                        max={inv.grandTotal}
                        step="any"
                        value={partialPayAmount}
                        onChange={(e) => setPartialPayAmount(e.target.value)}
                        className="w-36 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await onUpdateInvoice(inv.id, { paidAmount: Number(partialPayAmount) || 0 });
                          setPartialPayId(null);
                        }}
                        className="px-3 py-1 rounded-lg text-white text-xs font-semibold"
                        style={{ backgroundColor: brandColor }}
                      >
                        บันทึก
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Printable A4 Modal */}
      {previewInvoice && (
        <div className="fixed inset-0 z-50 bg-[#09152B]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto print:static print:bg-white print:p-0">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl max-w-3xl w-full shadow-2xl overflow-hidden print:shadow-none print:max-w-none">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 print:hidden">
              <span className="text-sm font-bold text-slate-900">
                ตัวอย่างเอกสาร {previewInvoice.id}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-semibold"
                  style={{ backgroundColor: brandColor }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  พิมพ์ / บันทึก PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewInvoice(null)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-8 space-y-6 text-slate-900">
              <div
                className="flex items-start justify-between gap-4 pb-4 border-b-2"
                style={{ borderColor: brandColor }}
              >
                <div className="flex items-start gap-3">
                  <img
                    src={brand.logoUrl || '/icon.svg'}
                    alt={brand.companyName}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                  />
                  <div>
                    <div className="text-lg font-extrabold" style={{ color: brandColor }}>
                      {brand.companyName}
                    </div>
                    {brand.companySubtitle && (
                      <div className="text-xs text-slate-600">{brand.companySubtitle}</div>
                    )}
                    {brand.companyAddress && (
                      <div className="text-xs text-slate-500 mt-0.5">{brand.companyAddress}</div>
                    )}
                    <div className="text-xs text-slate-500 mt-0.5">
                      {[brand.companyPhone ? `โทร: ${brand.companyPhone}` : '', brand.companyTaxId ? `เลขผู้เสียภาษี: ${brand.companyTaxId}` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-base font-extrabold text-slate-900">
                    {DOC_TYPE_LABEL[previewInvoice.documentType].th}
                  </div>
                  <div className="text-[11px] font-bold tracking-wider text-slate-500">
                    {DOC_TYPE_LABEL[previewInvoice.documentType].en}
                  </div>
                  <div className="text-xs font-mono mt-1">เลขที่: {previewInvoice.id}</div>
                  <div className="text-xs font-mono text-slate-600">วันที่ออก: {previewInvoice.issueDate}</div>
                  <div className="text-xs font-mono text-slate-600">ครบกำหนด: {previewInvoice.dueDate}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-700">ลูกค้า / ผู้รับบริการ</div>
                  <div className="font-semibold text-slate-900">{previewInvoice.customerName}</div>
                  {previewInvoice.customerCompany && <div>{previewInvoice.customerCompany}</div>}
                  {previewInvoice.customerAddress && <div className="text-slate-600">{previewInvoice.customerAddress}</div>}
                  {previewInvoice.customerTaxId && (
                    <div className="font-mono text-slate-600">เลขผู้เสียภาษี: {previewInvoice.customerTaxId}</div>
                  )}
                  {previewInvoice.customerPhone && <div className="text-slate-600">โทร: {previewInvoice.customerPhone}</div>}
                </div>
                <div className="text-right space-y-0.5">
                  <div className="font-bold text-slate-700">โครงการ / รายละเอียดงาน</div>
                  <div className="font-semibold text-slate-900">{previewInvoice.projectTitle}</div>
                  {previewInvoice.quotationId && (
                    <div className="font-mono text-slate-600">อ้างอิงใบเสนอราคา: {previewInvoice.quotationId}</div>
                  )}
                </div>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr style={{ backgroundColor: brandColor }} className="text-white">
                    <th className="py-2 px-2.5 text-center w-10">#</th>
                    <th className="py-2 px-2.5 text-left">รายการ</th>
                    <th className="py-2 px-2.5 text-right w-24">จำนวน</th>
                    <th className="py-2 px-2.5 text-right w-28">ราคา/หน่วย</th>
                    <th className="py-2 px-2.5 text-right w-28">จำนวนเงิน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {previewInvoice.items.map((it, idx) => (
                    <tr key={it.id || idx}>
                      <td className="py-2 px-2.5 text-center font-mono">{idx + 1}</td>
                      <td className="py-2 px-2.5">{it.description}</td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                        {it.qty} {it.unit}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums">
                        {(Number(it.unitPrice) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold">
                        {(Number(it.qty * it.unitPrice) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <div className="w-72 text-xs font-mono tabular-nums space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">รวมเป็นเงิน</span>
                    <span>฿{(Number(previewInvoice.subtotal) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {previewInvoice.discountAmount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">ส่วนลด ({previewInvoice.discountPercent}%)</span>
                      <span>-฿{(Number(previewInvoice.discountAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  {previewInvoice.vatEnabled && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">ภาษีมูลค่าเพิ่ม VAT 7%</span>
                      <span>฿{(Number(previewInvoice.vatAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div
                    className="flex justify-between pt-2 border-t-2 font-bold text-sm"
                    style={{ borderColor: brandColor, color: brandColor }}
                  >
                    <span>ยอดสุทธิทั้งสิ้น</span>
                    <span>฿{(Number(previewInvoice.grandTotal) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                  </div>
                  {(previewInvoice.whtAmount || 0) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>หัก ณ ที่จ่าย ({previewInvoice.whtRate}%)</span>
                      <span>-฿{(Number(previewInvoice.whtAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-emerald-700">
                    <span>รับชำระแล้ว</span>
                    <span>฿{(Number(previewInvoice.paidAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between font-bold text-rose-700">
                    <span>ยอดคงค้าง</span>
                    <span>฿{(Number(previewInvoice.balanceDue) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>
              </div>

              {(previewInvoice.paymentInfo || previewInvoice.notes) && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 space-y-1">
                  {previewInvoice.paymentInfo && <div><span className="font-bold">ข้อมูลการโอนชำระ:</span> {previewInvoice.paymentInfo}</div>}
                  {previewInvoice.notes && <div><span className="font-bold">หมายเหตุ:</span> {previewInvoice.notes}</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PromptPay Dynamic QR & AI Bank Slip Verification Modal */}
      {qrModalInvoice && (
        <div className="fixed inset-0 z-50 bg-[#09152B]/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-5 space-y-4">
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <div className="text-xs font-bold text-blue-600 inline-flex items-center gap-1">
                  <QrCode className="w-3.5 h-3.5" /> PromptPay Dynamic QR & ตรวจสอบสลิปด้วย AI
                </div>
                <h4 className="text-base font-bold text-slate-900 mt-0.5">
                  {qrModalInvoice.id} · {qrModalInvoice.customerName}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setQrModalInvoice(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Left: Dynamic PromptPay QR */}
              <div className="rounded-2xl border border-blue-100 bg-[#F4F7FB] p-4 flex flex-col items-center text-center space-y-3">
                <div className="text-xs font-bold text-[#0F244A]">สแกนจ่ายผ่าน Thai PromptPay (ล็อกยอดอัตโนมัติ)</div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                  ฿{(qrModalInvoice.balanceDue > 0 ? qrModalInvoice.balanceDue : qrModalInvoice.grandTotal).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="PromptPay Dynamic QR"
                    className="w-48 h-48 rounded-xl bg-white p-2 border border-slate-200 shadow-xs"
                  />
                ) : (
                  <div className="w-48 h-48 rounded-xl bg-white border border-dashed border-slate-300 flex items-center justify-center p-4 text-xs text-slate-500">
                    กรุณาระบุเบอร์พร้อมเพย์ 10 หลัก หรือเลขผู้เสียภาษี 13 หลักด้านล่างเพื่อสร้าง QR
                  </div>
                )}
                <div className="w-full text-left">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    เบอร์พร้อมเพย์ / เลขผู้เสียภาษี 13 หลัก
                  </label>
                  <input
                    type="text"
                    value={qrPromptPayId}
                    onChange={(e) => setQrPromptPayId(e.target.value)}
                    placeholder="เช่น 0812345678 หรือ 0105560123456"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                  />
                </div>
              </div>

              {/* Right: AI Slip Verification */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#0F244A]" />
                  อัปโหลดสลิปโอนเงินให้ AI ตรวจสอบอัตโนมัติ
                </div>
                <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 hover:border-blue-500/50 p-4 cursor-pointer bg-slate-50/50 text-xs text-slate-600">
                  <Upload className="w-5 h-5 text-blue-600" />
                  <span>{slipDataUrl ? 'เปลี่ยนรูปสลิปโอนเงิน' : 'เลือกรูปสลิปการโอนเงิน (JPG/PNG)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleSlipFileChange(e)}
                    className="hidden"
                  />
                </label>

                {slipDataUrl && (
                  <img
                    src={slipDataUrl}
                    alt="Uploaded Bank Slip"
                    className="w-full max-h-40 object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                )}

                {onVerifySlip && slipDataUrl && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={slipBusy}
                      onClick={() => void handleVerifySlipNow(false)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-blue-600 text-[#0F244A] hover:bg-blue-50 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {slipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      ตรวจสลิปอย่างเดียว
                    </button>
                    <button
                      type="button"
                      disabled={slipBusy}
                      onClick={() => void handleVerifySlipNow(true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {slipBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      ตรวจ & ตัดยอดทันที
                    </button>
                  </div>
                )}

                {slipError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                    {slipError}
                  </div>
                )}

                {slipResult && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-1 ${
                      slipResult.verified && slipResult.amountMatch && !slipResult.isDuplicateRef
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <div className="font-bold">
                      {slipResult.verified && slipResult.amountMatch && !slipResult.isDuplicateRef
                        ? 'สลิปถูกต้องและยอดเงินตรงกัน'
                        : 'พบจุดที่ควรตรวจสอบเพิ่มเติม'}
                    </div>
                    <div>ธนาคาร: {slipResult.bankName || '-'} · Ref: {slipResult.transactionRef || '-'}</div>
                    <div>
                      ยอดในสลิป: ฿{(slipResult.extractedAmount || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}{' '}
                      ({slipResult.amountMatch ? 'ตรงตามใบแจ้งหนี้' : 'ไม่ตรงยอดค้าง'})
                    </div>
                    {slipResult.isDuplicateRef && (
                      <div className="font-bold text-rose-700">คำเตือน: พบเลขที่อ้างอิงสลิปนี้ถูกใช้แล้วในระบบ!</div>
                    )}
                    <div className="text-[11px] opacity-90">{slipResult.notes}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
