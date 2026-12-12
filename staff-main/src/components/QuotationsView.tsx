import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Link2,
  Plus,
  Printer,
  Search,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type CompanyBranding,
  type InvoiceDocumentType,
  type InvoiceRecord,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentType,
  type Quotation,
  type QuotationItem,
  type QuotationStatus,
  type RepairTicket,
  type SlipVerificationResult,
  type StockProduct,
} from '../types';
import {
  computeQuotationTotals,
  formatThaiBahtText,
  generateNextQuotationNumber,
  validateQuotationInput,
} from '../utils/repairLogic';
import { BillingInvoicesPanel } from './BillingInvoicesPanel';
import { ConfirmDialog } from './ConfirmDialog';

export interface QuotationCreateInput {
  repairId?: string;
  customerName: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
  taxId?: string;
  projectTitle: string;
  items: QuotationItem[];
  discountAmount: number;
  vatEnabled: boolean;
  withholdingTaxRate: 0 | 3 | 5;
  validDays?: number;
  notes: string;
  paymentInfo: string;
  preparedBy: string;
  approvedBy?: string;
  status: QuotationStatus;
}

export interface QuotationPatchInput {
  repairId?: string;
  customerName?: string;
  customerCompany?: string;
  customerPhone?: string;
  customerAddress?: string;
  taxId?: string;
  projectTitle?: string;
  items?: QuotationItem[];
  discountAmount?: number;
  vatEnabled?: boolean;
  withholdingTaxRate?: 0 | 3 | 5;
  validUntil?: string;
  notes?: string;
  paymentInfo?: string;
  preparedBy?: string;
  approvedBy?: string;
  status?: QuotationStatus;
  historyNote?: string;
  notifyLine?: boolean;
}

interface QuotationsViewProps {
  quotations: Quotation[];
  invoices?: InvoiceRecord[];
  repairs: RepairTicket[];
  products: StockProduct[];
  payments?: PaymentRecord[];
  isAdmin?: boolean;
  activeEmployeeName?: string;
  branding?: CompanyBranding;
  isOnline: boolean;
  onCreateQuotation: (input: QuotationCreateInput) => Promise<Quotation>;
  onUpdateQuotation: (id: string, patch: QuotationPatchInput) => Promise<Quotation>;
  onDeleteQuotation: (id: string) => Promise<void>;
  onCreateInvoice?: (payload: {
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
  onUpdateInvoice?: (
    id: string,
    patch: { paidAmount?: number; status?: string; dueDate?: string; notes?: string }
  ) => Promise<void>;
  onDeleteInvoice?: (id: string) => Promise<void>;
  onSendInvoiceOverdueAlert?: () => Promise<{ ok: boolean; overdueCount: number; unpaidCount: number }>;
  onGenerateMaRecurring?: (billingMonth?: string) => Promise<{ createdCount: number; billingMonth: string }>;
  onVerifySlip?: (payload: {
    invoiceId: string;
    expectedAmount: number;
    imageDataUrl: string;
    autoRecordPayment: boolean;
  }) => Promise<{ verification: SlipVerificationResult; recordedPayment: unknown }>;
  onGenerateQuotationPdf?: (id: string) => Promise<{
    publicViewToken: string;
    pdfShareUrl: string | null;
    uploadedToDrive: boolean;
  }>;
  onRecordPayment?: (payload: {
    quotationId: string;
    paymentType: PaymentType;
    paymentMethod: PaymentMethod;
    amount: number;
    note?: string;
  }) => Promise<void>;
  onVoidPayment?: (paymentId: string, reason?: string) => Promise<void>;
  onGenerateReceiptPdf?: (paymentId: string) => Promise<{
    receiptPdfUrl: string | null;
    publicViewToken: string;
    uploadedToDrive: boolean;
  }>;
}

const STATUS_TABS: Array<{ value: QuotationStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'ทั้งหมด' },
  { value: 'ร่าง', label: 'ร่าง' },
  { value: 'ส่งเสนอแล้ว', label: 'ส่งเสนอแล้ว' },
  { value: 'อนุมัติแล้ว', label: 'อนุมัติแล้ว' },
  { value: 'ไม่อนุมัติ / ยกเลิก', label: 'ยกเลิก' },
];

const formatCurrency = (val: number) =>
  (Number(val) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const QuotationsView: React.FC<QuotationsViewProps> = ({
  quotations,
  invoices = [],
  repairs,
  products,
  payments = [],
  isAdmin = false,
  activeEmployeeName,
  branding = DEFAULT_COMPANY_BRANDING,
  isOnline,
  onCreateQuotation,
  onUpdateQuotation,
  onDeleteQuotation,
  onCreateInvoice,
  onUpdateInvoice,
  onDeleteInvoice,
  onSendInvoiceOverdueAlert,
  onGenerateMaRecurring,
  onVerifySlip,
  onGenerateQuotationPdf,
  onRecordPayment,
  onVoidPayment,
  onGenerateReceiptPdf,
}) => {
  const [docSectionTab, setDocSectionTab] = useState<'quotations' | 'invoices'>('quotations');
  const [statusFilter, setStatusFilter] = useState<QuotationStatus | 'ALL'>('ALL');
  const [keyword, setKeyword] = useState('');
  const [selectedId, setSelectedId] = useState<string>(quotations[0]?.id || '');

  // Form Modal State
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [repairId, setRepairId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [items, setItems] = useState<QuotationItem[]>([
    { id: 'QI-init-1', description: '', qty: 1, unit: 'งาน', unitPrice: 0 },
  ]);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [vatEnabled, setVatEnabled] = useState(true);
  const [withholdingTaxRate, setWithholdingTaxRate] = useState<0 | 3 | 5>(0);
  const [validDays, setValidDays] = useState('30');
  const [notes, setNotes] = useState('ยืนยันราคา 30 วัน · รับประกันงานซ่อมและอะไหล่ 90 วัน');
  const [paymentInfo, setPaymentInfo] = useState('โอนชำระเข้าบัญชีบริษัท / PromptPay (สแกน QR หน้างาน)');
  const [preparedBy, setPreparedBy] = useState(activeEmployeeName || 'เจ้าหน้าที่');
  const [approvedBy, setApprovedBy] = useState('ท่านประธาน');
  const [initialStatus, setInitialStatus] = useState<QuotationStatus>('ส่งเสนอแล้ว');
  const [selectedSkuToAdd, setSelectedSkuToAdd] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Action & Status Update State
  const [notifyLineOnStatus, setNotifyLineOnStatus] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [confirmDeleteTarget, setConfirmDeleteTarget] = useState<Quotation | null>(null);

  // Phase 2: Share Link / PDF & Payment Recording States
  const [busyPdf, setBusyPdf] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);
  const [paymentFormOpen, setPaymentFormOpen] = useState(false);
  const [payType, setPayType] = useState<PaymentType>('DEPOSIT');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('TRANSFER');
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [busyPayment, setBusyPayment] = useState(false);

  const buildPublicShareUrl = (token?: string) => {
    if (!token || typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}?doc=${encodeURIComponent(token)}`;
  };

  const handleGeneratePdfAndLink = async (q: Quotation) => {
    if (!onGenerateQuotationPdf) return;
    setBusyPdf(true);
    setActionMsg(null);
    try {
      const res = await onGenerateQuotationPdf(q.id);
      const shareUrl = buildPublicShareUrl(res.publicViewToken);
      if (shareUrl && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl).catch(() => {});
        setCopiedShareLink(true);
        setTimeout(() => setCopiedShareLink(false), 3000);
      }
      setActionMsg({
        text: res.uploadedToDrive
          ? 'สร้าง PDF บน Google Drive และคัดลอกลิงก์แชร์สำหรับลูกค้าแล้ว!'
          : 'สร้างและคัดลอกลิงก์แชร์ใบเสนอราคาสำหรับลูกค้าแล้ว!',
      });
    } catch (err) {
      setActionMsg({
        text: err instanceof Error ? err.message : 'สร้าง PDF/ลิงก์ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyPdf(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuotation || !onRecordPayment) return;
    const amt = Number(payAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setActionMsg({ text: 'กรุณาระบุจำนวนเงินรับชำระมากกว่า 0', isError: true });
      return;
    }
    setBusyPayment(true);
    setActionMsg(null);
    try {
      await onRecordPayment({
        quotationId: activeQuotation.id,
        paymentType: payType,
        paymentMethod: payMethod,
        amount: amt,
        note: payNote.trim() || undefined,
      });
      setPayAmount('');
      setPayNote('');
      setPaymentFormOpen(false);
      setActionMsg({ text: `บันทึกรับชำระเงิน ฿${formatCurrency(amt)} และอัปเดตยอดคงค้างเรียบร้อยแล้ว` });
    } catch (err) {
      setActionMsg({
        text: err instanceof Error ? err.message : 'บันทึกการชำระเงินไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyPayment(false);
    }
  };

  const filteredQuotations = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return quotations.filter((q) => {
      if (statusFilter !== 'ALL' && q.status !== statusFilter) return false;
      if (!kw) return true;
      return [q.id, q.customerName, q.customerCompany || '', q.projectTitle, q.repairId || '']
        .join(' ')
        .toLowerCase()
        .includes(kw);
    });
  }, [quotations, statusFilter, keyword]);

  const activeQuotation = useMemo(() => {
    return (
      quotations.find((q) => q.id === selectedId) ||
      filteredQuotations[0] ||
      quotations[0] ||
      null
    );
  }, [quotations, filteredQuotations, selectedId]);

  const activePayments = useMemo(
    () =>
      activeQuotation
        ? payments.filter((p) => p.quotationId === activeQuotation.id)
        : [],
    [payments, activeQuotation]
  );

  const stats = useMemo(() => {
    let sent = 0;
    let approved = 0;
    let approvedValue = 0;
    for (const q of quotations) {
      if (q.status === 'ส่งเสนอแล้ว') sent++;
      if (q.status === 'อนุมัติแล้ว') {
        approved++;
        approvedValue += q.grandTotal;
      }
    }
    return { total: quotations.length, sent, approved, approvedValue };
  }, [quotations]);

  const liveFormTotals = useMemo(
    () =>
      computeQuotationTotals({
        items,
        discountAmount: Math.max(0, Number(discountAmount) || 0),
        vatEnabled,
        withholdingTaxRate,
      }),
    [items, discountAmount, vatEnabled, withholdingTaxRate]
  );

  const activeTotals = useMemo(() => {
    if (!activeQuotation) return null;
    return computeQuotationTotals({
      items: activeQuotation.items,
      discountAmount: activeQuotation.discountAmount,
      vatEnabled: activeQuotation.vatEnabled,
      withholdingTaxRate: activeQuotation.withholdingTaxRate,
    });
  }, [activeQuotation]);

  const statusMeta = (status: QuotationStatus) => {
    if (status === 'อนุมัติแล้ว') {
      return { label: 'อนุมัติแล้ว', color: 'text-emerald-700', Icon: CheckCircle2 };
    }
    if (status === 'ส่งเสนอแล้ว') {
      return { label: 'ส่งเสนอแล้ว', color: 'text-[#0B3D91]', Icon: Send };
    }
    if (status === 'ไม่อนุมัติ / ยกเลิก') {
      return { label: 'ไม่อนุมัติ / ยกเลิก', color: 'text-red-700', Icon: XCircle };
    }
    return { label: 'ร่าง', color: 'text-amber-700', Icon: Clock };
  };

  const openCreateModal = () => {
    setEditingId(null);
    setRepairId('');
    setCustomerName('');
    setCustomerCompany('');
    setCustomerPhone('');
    setCustomerAddress('');
    setTaxId('');
    setProjectTitle('');
    setItems([{ id: `QI-${Date.now()}`, description: '', qty: 1, unit: 'งาน', unitPrice: 0 }]);
    setDiscountAmount('0');
    setVatEnabled(true);
    setWithholdingTaxRate(0);
    setValidDays('30');
    setNotes('ยืนยันราคา 30 วัน · รับประกันงานซ่อมและอะไหล่ 90 วัน');
    setPaymentInfo('โอนชำระเข้าบัญชีบริษัท / PromptPay (สแกน QR หน้างาน)');
    setPreparedBy(activeEmployeeName || 'เจ้าหน้าที่');
    setApprovedBy('ท่านประธาน');
    setInitialStatus('ส่งเสนอแล้ว');
    setSelectedSkuToAdd('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (q: Quotation) => {
    setEditingId(q.id);
    setRepairId(q.repairId || '');
    setCustomerName(q.customerName);
    setCustomerCompany(q.customerCompany || '');
    setCustomerPhone(q.customerPhone || '');
    setCustomerAddress(q.customerAddress || '');
    setTaxId(q.taxId || '');
    setProjectTitle(q.projectTitle);
    setItems(
      q.items.length > 0
        ? q.items.map((it) => ({ ...it }))
        : [{ id: `QI-${Date.now()}`, description: '', qty: 1, unit: 'งาน', unitPrice: 0 }]
    );
    setDiscountAmount(String(q.discountAmount || 0));
    setVatEnabled(q.vatEnabled);
    setWithholdingTaxRate(q.withholdingTaxRate || 0);
    setValidDays('30');
    setNotes(q.notes || '');
    setPaymentInfo(q.paymentInfo || '');
    setPreparedBy(q.preparedBy || activeEmployeeName || 'เจ้าหน้าที่');
    setApprovedBy(q.approvedBy || '');
    setInitialStatus(q.status);
    setSelectedSkuToAdd('');
    setFormError('');
    setFormOpen(true);
  };

  const handleLinkRepairChange = (nextRepairId: string) => {
    setRepairId(nextRepairId);
    const ticket = repairs.find((r) => r.id === nextRepairId);
    if (!ticket) return;
    setCustomerName(ticket.name || '');
    setCustomerCompany(ticket.company || '');
    setCustomerPhone(ticket.customerPhone || '');
    setCustomerAddress(ticket.department || '');
    setProjectTitle(`${ticket.issueGroup} — ${ticket.description}`.slice(0, 120));
  };

  const handleAddEmptyRow = () => {
    setItems((prev) => [
      ...prev,
      { id: `QI-${Date.now()}-${prev.length}`, description: '', qty: 1, unit: 'รายการ', unitPrice: 0 },
    ]);
  };

  const handleAddFromStock = () => {
    const product = products.find((p) => p.sku === selectedSkuToAdd);
    if (!product) return;
    setItems((prev) => {
      const cleaned =
        prev.length === 1 && !prev[0].description.trim() && prev[0].unitPrice === 0 ? [] : prev;
      return [
        ...cleaned,
        {
          id: `QI-${Date.now()}-${cleaned.length}`,
          description: `${product.name} (${product.sku})`,
          sku: product.sku,
          qty: 1,
          unit: 'ชิ้น',
          unitPrice: product.price,
        },
      ];
    });
    setSelectedSkuToAdd('');
  };

  const handleUpdateRow = (idx: number, patch: Partial<QuotationItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleRemoveRow = (idx: number) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const validation = validateQuotationInput({ customerName, projectTitle, items });
    if (!validation.valid) {
      setFormError(validation.error || 'กรุณาตรวจสอบข้อมูลใบเสนอราคา');
      return;
    }

    setSaving(true);
    try {
      const cleanedItems = items.map((it) => ({
        ...it,
        description: it.description.trim(),
        unit: it.unit.trim() || 'รายการ',
        qty: Number(it.qty) || 1,
        unitPrice: Number(it.unitPrice) || 0,
      }));
      if (editingId) {
        const updated = await onUpdateQuotation(editingId, {
          repairId: repairId.trim(),
          customerName: customerName.trim(),
          customerCompany: customerCompany.trim(),
          customerPhone: customerPhone.trim(),
          customerAddress: customerAddress.trim(),
          taxId: taxId.trim(),
          projectTitle: projectTitle.trim(),
          items: cleanedItems,
          discountAmount: Math.max(0, Number(discountAmount) || 0),
          vatEnabled,
          withholdingTaxRate,
          notes: notes.trim(),
          paymentInfo: paymentInfo.trim(),
          preparedBy: preparedBy.trim() || undefined,
          approvedBy: approvedBy.trim(),
          historyNote: 'แก้ไขรายละเอียดและรายการราคาในใบเสนอราคา',
        });
        setSelectedId(updated.id);
        setActionMsg({ text: `บันทึกการแก้ไขใบเสนอราคา ${updated.id} เรียบร้อยแล้ว` });
      } else {
        const created = await onCreateQuotation({
          repairId: repairId.trim() || undefined,
          customerName: customerName.trim(),
          customerCompany: customerCompany.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          customerAddress: customerAddress.trim() || undefined,
          taxId: taxId.trim() || undefined,
          projectTitle: projectTitle.trim(),
          items: cleanedItems,
          discountAmount: Math.max(0, Number(discountAmount) || 0),
          vatEnabled,
          withholdingTaxRate,
          validDays: Math.max(1, parseInt(validDays, 10) || 30),
          notes: notes.trim(),
          paymentInfo: paymentInfo.trim(),
          preparedBy: preparedBy.trim() || activeEmployeeName || 'เจ้าหน้าที่',
          approvedBy: approvedBy.trim() || undefined,
          status: initialStatus,
        });
        setSelectedId(created.id);
        setActionMsg({ text: `สร้างใบเสนอราคา ${created.id} สำเร็จแล้ว` });
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกใบเสนอราคาไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (q: Quotation, nextStatus: QuotationStatus) => {
    setBusyAction(true);
    setActionMsg(null);
    try {
      const updated = await onUpdateQuotation(q.id, {
        status: nextStatus,
        notifyLine: notifyLineOnStatus,
        historyNote: `อัปเดตสถานะใบเสนอราคาเป็น "${nextStatus}"`,
      });
      setSelectedId(updated.id);
      setActionMsg({
        text: notifyLineOnStatus
          ? `เปลี่ยนสถานะ ${updated.id} เป็น "${nextStatus}" และแจ้ง LINE แล้ว`
          : `เปลี่ยนสถานะ ${updated.id} เป็น "${nextStatus}" แล้ว`,
      });
    } catch (err) {
      setActionMsg({
        text: err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteTarget) return;
    setBusyAction(true);
    setActionMsg(null);
    try {
      const deletingId = confirmDeleteTarget.id;
      await onDeleteQuotation(deletingId);
      setConfirmDeleteTarget(null);
      if (selectedId === deletingId) {
        const next = quotations.find((q) => q.id !== deletingId);
        setSelectedId(next?.id || '');
      }
      setActionMsg({ text: `ลบใบเสนอราคา ${deletingId} เรียบร้อยแล้ว` });
    } catch (err) {
      setActionMsg({
        text: err instanceof Error ? err.message : 'ลบใบเสนอราคาไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyAction(false);
    }
  };

  const brandColor = branding.primaryColor || '#0B3D91';

  return (
    <div className="space-y-5">
      {/* Top Document Type Switcher: Quotations vs Billing/Invoices & AR Aging */}
      {onCreateInvoice && onUpdateInvoice && (
        <div className="no-print flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 w-fit">
          <button
            type="button"
            onClick={() => setDocSectionTab('quotations')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              docSectionTab === 'quotations'
                ? 'text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            style={docSectionTab === 'quotations' ? { backgroundColor: brandColor } : undefined}
          >
            ใบเสนอราคา ({quotations.length})
          </button>
          <button
            type="button"
            onClick={() => setDocSectionTab('invoices')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
              docSectionTab === 'invoices'
                ? 'text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
            style={docSectionTab === 'invoices' ? { backgroundColor: brandColor } : undefined}
          >
            ใบแจ้งหนี้ / วางบิล &amp; AR Aging ({invoices.length})
          </button>
        </div>
      )}

      {docSectionTab === 'invoices' &&
      onCreateInvoice &&
      onUpdateInvoice ? (
        <BillingInvoicesPanel
          invoices={invoices}
          quotations={quotations}
          branding={branding}
          isAdmin={isAdmin}
          onCreateInvoice={onCreateInvoice}
          onUpdateInvoice={onUpdateInvoice}
          onDeleteInvoice={onDeleteInvoice}
          onSendOverdueAlert={onSendInvoiceOverdueAlert}
          onGenerateMaRecurring={onGenerateMaRecurring}
          onVerifySlip={onVerifySlip}
        />
      ) : (
        <>
      {/* Top Toolbar & Summary Strip (hidden when printing) */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-[#1565C0]" />
            <div>
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                ใบเสนอราคาและประวัติเอกสาร (Quotation)
              </h2>
              <p className="text-xs text-slate-500">
                เชื่อมใบแจ้งซ่อม ดึงอะไหล่จากคลัง คำนวณ VAT 7% / หัก ณ ที่จ่าย แจ้ง LINE และพิมพ์ A4 ได้ทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            สร้างใบเสนอราคาใหม่
          </button>
        </div>

        {/* Compact 3-column mobile KPI strip */}
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 sm:p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">ใบเสนอราคาทั้งหมด</div>
            <div className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums sm:text-2xl">
              {stats.total}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 sm:p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">รอผล / ส่งเสนอ</div>
            <div className="mt-1 font-mono text-lg font-bold text-[#0B3D91] tabular-nums sm:text-2xl">
              {stats.sent}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 sm:p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">ยอดอนุมัติแล้ว</div>
            <div className="mt-1 truncate font-mono text-base font-bold text-emerald-700 tabular-nums sm:text-2xl">
              ฿{(Number(stats.approvedValue) || 0).toLocaleString('th-TH', { maximumFractionDigits: 0 })}
            </div>
          </div>
        </div>

        {/* Filter & Search Row */}
        <div className="mt-4 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="กรองสถานะใบเสนอราคา"
            className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
          >
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.value}
                onClick={() => setStatusFilter(tab.value)}
                className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                  statusFilter === tab.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="ค้นหาใบเสนอราคา"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="ค้นหาเลข QT, ลูกค้า, รหัสงาน..."
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
            />
          </div>
        </div>
      </section>

      {actionMsg && (
        <p
          role="status"
          className={`no-print rounded-xl px-4 py-2.5 text-xs font-semibold ${
            actionMsg.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
          }`}
        >
          {actionMsg.text}
        </p>
      )}

      {/* Split Workspace: List + Print/History Preview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <section className="no-print space-y-2.5 lg:col-span-5">
          {filteredQuotations.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ไม่พบใบเสนอราคาที่ตรงกับเงื่อนไข
            </div>
          ) : (
            filteredQuotations.map((q) => {
              const meta = statusMeta(q.status);
              const StatusIcon = meta.Icon;
              const isActive = activeQuotation?.id === q.id;
              return (
                <article
                  key={q.id}
                  onClick={() => setSelectedId(q.id)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isActive
                      ? 'border-[#0B3D91] bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {q.id}
                        </span>
                        {q.repairId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#1565C0] tabular-nums">
                              อ้างอิง {q.repairId}
                            </span>
                          </>
                        )}
                        {q.syncState === 'pending' && (
                          <span className="text-amber-700 font-semibold">(รอซิงก์)</span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-sm font-bold text-slate-900">
                        {q.projectTitle}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-slate-600">
                        {q.customerName}
                        {q.customerCompany ? ` · ${q.customerCompany}` : ''}
                      </p>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className={`inline-flex items-center gap-1 text-xs font-bold ${meta.color} whitespace-nowrap`}>
                        <StatusIcon className="h-3.5 w-3.5" />
                        {meta.label}
                      </span>
                      <div className="mt-1 font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                        ฿{formatCurrency(q.grandTotal)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500">
                    <span className="font-mono tabular-nums">อัปเดต: {q.updatedAt}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(q);
                        }}
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3 w-3" />
                        แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteTarget(q);
                        }}
                        aria-label={`ลบใบเสนอราคา ${q.id}`}
                        className="inline-flex min-h-[30px] items-center justify-center rounded-lg border border-red-200 bg-white px-2 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>

        {/* Right Detail, Print A4 Sheet & History */}
        <section className="space-y-4 lg:col-span-7">
          {!activeQuotation || !activeTotals ? (
            <div className="no-print rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              เลือกใบเสนอราคาทางซ้าย หรือกด &ldquo;สร้างใบเสนอราคาใหม่&rdquo; เพื่อเริ่มต้น
            </div>
          ) : (
            <>
              {/* Action Controls Bar (no-print) */}
              <div className="no-print rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
                    >
                      <Printer className="h-4 w-4" />
                      พิมพ์ / บันทึก PDF (A4)
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(activeQuotation)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      แก้ไขรายการ
                    </button>
                    {onGenerateQuotationPdf && (
                      <button
                        type="button"
                        disabled={busyPdf || !isOnline}
                        onClick={() => void handleGeneratePdfAndLink(activeQuotation)}
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap"
                      >
                        {copiedShareLink ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                        {busyPdf
                          ? 'กำลังสร้าง PDF...'
                          : copiedShareLink
                            ? 'คัดลอกลิงก์แล้ว'
                            : 'สร้าง PDF & ลิงก์ลูกค้า'}
                      </button>
                    )}
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={notifyLineOnStatus}
                      onChange={(e) => setNotifyLineOnStatus(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                    />
                    <Bell className="h-3.5 w-3.5 text-emerald-600" />
                    แจ้งเตือน LINE เมื่อเปลี่ยนสถานะ
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <span className="text-xs font-semibold text-slate-500">เปลี่ยนสถานะ:</span>
                  {(['ร่าง', 'ส่งเสนอแล้ว', 'อนุมัติแล้ว', 'ไม่อนุมัติ / ยกเลิก'] as QuotationStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busyAction || activeQuotation.status === st}
                        onClick={() => handleStatusChange(activeQuotation, st)}
                        className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                          activeQuotation.status === st
                            ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        } disabled:opacity-60`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>

                {/* Shareable Customer Link & Drive PDF Strip */}
                {(activeQuotation.publicViewToken || activeQuotation.pdfShareUrl) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-3.5 py-2.5 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#0B3D91]">
                        ลิงก์เอกสารสำหรับส่งลูกค้า (เปิดดูยอดและใบเสร็จได้โดยไม่ต้องล็อกอิน)
                      </div>
                      {activeQuotation.publicViewToken && (
                        <div className="truncate font-mono text-[11px] text-slate-600">
                          {buildPublicShareUrl(activeQuotation.publicViewToken)}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeQuotation.publicViewToken && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const u = buildPublicShareUrl(activeQuotation.publicViewToken);
                              void navigator.clipboard?.writeText(u);
                              setCopiedShareLink(true);
                              setTimeout(() => setCopiedShareLink(false), 2500);
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#0B3D91] bg-white px-2.5 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            คัดลอกลิงก์
                          </button>
                          <a
                            href={buildPublicShareUrl(activeQuotation.publicViewToken)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B3D91] px-2.5 text-[11px] font-bold text-white hover:bg-[#1565C0]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            เปิดดูหน้าลูกค้า
                          </a>
                        </>
                      )}
                      {activeQuotation.pdfShareUrl && activeQuotation.pdfShareUrl.startsWith('https://') && (
                        <a
                          href={activeQuotation.pdfShareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-800"
                        >
                          <Download className="h-3.5 w-3.5" />
                          PDF (Drive)
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Phase 2 Admin-Only Payment Ledger (Deposits / Installments / Balance Due) */}
              {isAdmin && (
                <section className="no-print rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4.5 w-4.5 text-[#0B3D91]" />
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          การชำระเงิน (มัดจำ / แบ่งจ่าย / ยอดคงค้าง)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          เฉพาะ Admin · ซิงก์ลงแท็บ Payments และอัปเดตสถานะอัตโนมัติ
                        </p>
                      </div>
                    </div>
                    {onRecordPayment && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentFormOpen((v) => !v);
                          const rem =
                            activeQuotation.balanceDue ??
                            Math.max(0, activeQuotation.grandTotal - (activeQuotation.paidAmount ?? 0));
                          if (!payAmount && rem > 0) setPayAmount(String(rem));
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {paymentFormOpen ? 'ปิดฟอร์ม' : 'บันทึกรับชำระเงิน'}
                      </button>
                    )}
                  </div>

                  {/* Summary Strip */}
                  <div className="mt-3 grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">ยอดสุทธิ</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                        ฿{formatCurrency(activeQuotation.grandTotal)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                      <div className="text-[11px] text-emerald-700">ชำระแล้ว</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-800 tabular-nums">
                        ฿{formatCurrency(activeQuotation.paidAmount ?? 0)}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                      <div className="text-[11px] text-amber-800">ยอดคงค้าง</div>
                      <div className="mt-0.5 font-mono text-sm font-extrabold text-amber-900 tabular-nums">
                        ฿
                        {formatCurrency(
                          activeQuotation.balanceDue ??
                            Math.max(0, activeQuotation.grandTotal - (activeQuotation.paidAmount ?? 0))
                        )}
                      </div>
                    </div>
                  </div>

                  {paymentFormOpen && onRecordPayment && (
                    <form
                      onSubmit={handleSubmitPayment}
                      className="mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 sm:grid-cols-2"
                    >
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700">ประเภทรายการ</label>
                        <select
                          value={payType}
                          onChange={(e) => setPayType(e.target.value as PaymentType)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                        >
                          <option value="DEPOSIT">มัดจำ (DEPOSIT)</option>
                          <option value="INSTALLMENT">ชำระงวด (INSTALLMENT)</option>
                          <option value="FINAL">ปิดยอดครบ (FINAL)</option>
                          <option value="REFUND">คืนเงิน (REFUND)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700">ช่องทางชำระ</label>
                        <select
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                        >
                          <option value="TRANSFER">โอนผ่านธนาคาร</option>
                          <option value="QR_PROMPTPAY">QR PromptPay</option>
                          <option value="CASH">เงินสด</option>
                          <option value="CHEQUE">เช็ค</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700">จำนวนเงิน (บาท) *</label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder="0.00"
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700">หมายเหตุ</label>
                        <input
                          type="text"
                          value={payNote}
                          onChange={(e) => setPayNote(e.target.value)}
                          placeholder="เช่น มัดจำงวดที่ 1"
                          className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                        />
                      </div>
                      <div className="flex justify-end gap-2 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => setPaymentFormOpen(false)}
                          className="min-h-[36px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
                        >
                          ยกเลิก
                        </button>
                        <button
                          type="submit"
                          disabled={busyPayment}
                          className="min-h-[36px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                        >
                          {busyPayment ? 'กำลังบันทึก...' : 'ยืนยันรับชำระ'}
                        </button>
                      </div>
                    </form>
                  )}

                  {activePayments.length > 0 && (
                    <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {activePayments.map((p) => (
                        <div
                          key={p.id}
                          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs ${
                            p.status === 'VOID' ? 'bg-slate-50 opacity-60 line-through' : ''
                          }`}
                        >
                          <div>
                            <span className="font-mono font-bold text-[#0B3D91]">{p.id}</span> ·{' '}
                            <span className="font-semibold text-slate-800">{p.paymentType}</span> ({p.paymentMethod})
                            <div className="text-[11px] text-slate-500">
                              {p.timestamp}
                              {p.note ? ` · ${p.note}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-extrabold text-emerald-700 tabular-nums">
                              ฿{formatCurrency(p.amount)}
                            </span>
                            {p.status === 'POSTED' && onGenerateReceiptPdf && (
                              <button
                                type="button"
                                disabled={busyPayment}
                                onClick={async () => {
                                  setBusyPayment(true);
                                  try {
                                    const r = await onGenerateReceiptPdf(p.id);
                                    setActionMsg({
                                      text: r.uploadedToDrive
                                        ? `ออกใบเสร็จ PDF (${p.id}) บน Google Drive เรียบร้อยแล้ว`
                                        : `พร้อมเปิดใบเสร็จ ${p.id} ผ่านหน้าลิงก์ลูกค้าแล้ว`,
                                    });
                                  } catch (err) {
                                    setActionMsg({
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'ออกใบเสร็จรับเงิน PDF ไม่สำเร็จ',
                                      isError: true,
                                    });
                                  } finally {
                                    setBusyPayment(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50"
                              >
                                <Download className="h-3 w-3" />
                                ใบเสร็จ
                              </button>
                            )}
                            {p.receiptPdfUrl && p.receiptPdfUrl.startsWith('https://') && (
                              <a
                                href={p.receiptPdfUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-bold text-[#0B3D91]"
                              >
                                <ExternalLink className="h-3 w-3" />
                                เปิด PDF
                              </a>
                            )}
                            {p.status === 'POSTED' && onVoidPayment && (
                              <button
                                type="button"
                                disabled={busyPayment}
                                onClick={async () => {
                                  if (!window.confirm(`ยืนยันการยกเลิก (VOID) รายการรับเงิน ${p.id} ยอด ฿${formatCurrency(p.amount)}?`)) {
                                    return;
                                  }
                                  setBusyPayment(true);
                                  try {
                                    await onVoidPayment(p.id);
                                    setActionMsg({ text: `ยกเลิกรายการรับเงิน ${p.id} (VOID) เรียบร้อยแล้ว` });
                                  } catch (err) {
                                    setActionMsg({
                                      text:
                                        err instanceof Error
                                          ? err.message
                                          : 'ยกเลิกรายการรับเงินไม่สำเร็จ',
                                      isError: true,
                                    });
                                  } finally {
                                    setBusyPayment(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                <Ban className="h-3 w-3" />
                                VOID
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* A4 Print Sheet */}
              <article
                aria-label={`ใบเสนอราคา ${activeQuotation.id}`}
                className="quotation-print-sheet rounded-2xl border border-slate-200 bg-white p-5 sm:p-8"
              >
                {/* Company + QT Header */}
                <div
                  className="flex flex-col justify-between gap-4 border-b-2 pb-4 sm:flex-row sm:items-start"
                  style={{ borderColor: brandColor }}
                >
                  <div className="flex items-start gap-3">
                    {branding.logoUrl && (
                      <img
                        src={branding.logoUrl}
                        alt={branding.companyName}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-lg border border-slate-200 bg-white object-contain p-1 shrink-0"
                      />
                    )}
                    <div>
                      <div
                        className="text-xs font-bold tracking-wider uppercase"
                        style={{ color: brandColor }}
                      >
                        {branding.companyName}
                      </div>
                      <h3 className="mt-0.5 text-xl font-extrabold text-slate-900">
                        ใบเสนอราคา / QUOTATION
                      </h3>
                      {branding.companySubtitle && (
                        <p className="mt-1 text-xs text-slate-600">{branding.companySubtitle}</p>
                      )}
                      {branding.companyAddress && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{branding.companyAddress}</p>
                      )}
                      {(branding.companyPhone || branding.companyTaxId) && (
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {[
                            branding.companyPhone ? `โทร: ${branding.companyPhone}` : '',
                            branding.companyTaxId
                              ? `เลขประจำตัวผู้เสียภาษี: ${branding.companyTaxId}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1 text-left text-xs sm:text-right">
                    <div>
                      <span className="text-slate-500">เลขที่เอกสาร: </span>
                      <strong className="font-mono text-sm text-slate-900 tabular-nums">
                        {activeQuotation.id}
                      </strong>
                    </div>
                    <div className="font-mono text-slate-600 tabular-nums">
                      วันที่ออก: {(activeQuotation.createdAt || '').split(',')[0] || '-'}
                    </div>
                    <div className="font-mono text-slate-600 tabular-nums">
                      ยืนยันราคาถึง: {activeQuotation.validUntil}
                    </div>
                    {activeQuotation.repairId && (
                      <div className="font-mono text-[#1565C0] tabular-nums">
                        อ้างอิงใบแจ้งซ่อม: {activeQuotation.repairId}
                      </div>
                    )}
                  </div>
                </div>

                {/* Customer & Project Metadata */}
                <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-slate-50/80 p-4 text-xs sm:grid-cols-2">
                  <div className="space-y-1">
                    <div className="font-bold text-slate-500">เรียน / ลูกค้า</div>
                    <div className="text-sm font-bold text-slate-900">
                      {activeQuotation.customerName}
                      {activeQuotation.customerCompany
                        ? ` (${activeQuotation.customerCompany})`
                        : ''}
                    </div>
                    {activeQuotation.customerAddress && (
                      <div className="text-slate-700">{activeQuotation.customerAddress}</div>
                    )}
                    {activeQuotation.customerPhone && (
                      <div className="font-mono text-slate-600 tabular-nums">
                        โทร: {activeQuotation.customerPhone}
                      </div>
                    )}
                    {activeQuotation.taxId && (
                      <div className="font-mono text-slate-600 tabular-nums">
                        เลขประจำตัวผู้เสียภาษี: {activeQuotation.taxId}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="font-bold text-slate-500">ชื่องาน / โครงการ</div>
                    <div className="text-sm font-bold text-slate-900">
                      {activeQuotation.projectTitle}
                    </div>
                    <div className="text-slate-600">
                      สถานะเอกสาร:{' '}
                      <strong className={statusMeta(activeQuotation.status).color}>
                        {activeQuotation.status}
                      </strong>
                    </div>
                    <div className="text-slate-600">
                      ผู้จัดทำ: <strong className="text-slate-800">{activeQuotation.preparedBy}</strong>
                    </div>
                  </div>
                </div>

                {/* Itemized Table */}
                <div className="mt-5 overflow-x-auto print:overflow-visible">
                  <table className="w-full min-w-[540px] border-collapse text-left text-xs sm:min-w-0">
                    <thead>
                      <tr className="border-y border-slate-300 bg-slate-100 text-slate-700">
                        <th className="px-2.5 py-2.5 text-center w-10">#</th>
                        <th className="px-2.5 py-2.5">รายการสินค้า / บริการ</th>
                        <th className="px-2.5 py-2.5 text-right w-16">จำนวน</th>
                        <th className="px-2.5 py-2.5 text-center w-16">หน่วย</th>
                        <th className="px-2.5 py-2.5 text-right w-24">ราคา/หน่วย</th>
                        <th className="px-2.5 py-2.5 text-right w-28">จำนวนเงิน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeQuotation.items.map((item, idx) => {
                        const lineTotal = item.qty * item.unitPrice;
                        return (
                          <tr key={item.id}>
                            <td className="px-2.5 py-2.5 text-center font-mono text-slate-500 tabular-nums">
                              {idx + 1}
                            </td>
                            <td className="px-2.5 py-2.5 text-slate-900">
                              <div className="font-medium">{item.description}</div>
                              {item.sku && (
                                <div className="font-mono text-[10px] text-slate-500">
                                  SKU: {item.sku}
                                </div>
                              )}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                              {item.qty}
                            </td>
                            <td className="px-2.5 py-2.5 text-center text-slate-600">
                              {item.unit}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                              {formatCurrency(item.unitPrice)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {formatCurrency(lineTotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Totals + Thai Baht Text */}
                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-12">
                  <div className="space-y-2 text-xs sm:col-span-7">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <span className="font-semibold text-slate-500">ตัวอักษร: </span>
                      <strong className="text-slate-900">
                        ({formatThaiBahtText(activeTotals.grandTotal)})
                      </strong>
                    </div>
                    {activeQuotation.notes && (
                      <div>
                        <span className="font-bold text-slate-700">เงื่อนไขและหมายเหตุ: </span>
                        <span className="text-slate-600">{activeQuotation.notes}</span>
                      </div>
                    )}
                    {activeQuotation.paymentInfo && (
                      <div>
                        <span className="font-bold text-slate-700">ช่องทางชำระเงิน: </span>
                        <span className="text-slate-600">{activeQuotation.paymentInfo}</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5 text-xs sm:col-span-5">
                    <div className="flex justify-between text-slate-600">
                      <span>รวมเป็นเงิน (Subtotal)</span>
                      <span className="font-mono tabular-nums">
                        {formatCurrency(activeTotals.itemsSubtotal)}
                      </span>
                    </div>
                    {activeTotals.discountAmount > 0 && (
                      <div className="flex justify-between text-red-700">
                        <span>ส่วนลด (Discount)</span>
                        <span className="font-mono tabular-nums">
                          -{formatCurrency(activeTotals.discountAmount)}
                        </span>
                      </div>
                    )}
                    {activeQuotation.vatEnabled && (
                      <div className="flex justify-between text-slate-600">
                        <span>ภาษีมูลค่าเพิ่ม 7% (VAT)</span>
                        <span className="font-mono tabular-nums">
                          {formatCurrency(activeTotals.vatAmount)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-extrabold text-slate-900">
                      <span>ยอดรวมสุทธิ (Grand Total)</span>
                      <span className="font-mono text-[#0B3D91] tabular-nums">
                        ฿{formatCurrency(activeTotals.grandTotal)}
                      </span>
                    </div>
                    {activeQuotation.withholdingTaxRate > 0 && (
                      <>
                        <div className="flex justify-between text-slate-600">
                          <span>หัก ณ ที่จ่าย {activeQuotation.withholdingTaxRate}%</span>
                          <span className="font-mono tabular-nums">
                            -{formatCurrency(activeTotals.withholdingAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between font-bold text-emerald-800">
                          <span>ยอดชำระสุทธิหลังหัก</span>
                          <span className="font-mono tabular-nums">
                            ฿{formatCurrency(activeTotals.netPayable)}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Signature Lines */}
                <div className="mt-8 grid grid-cols-3 gap-4 border-t border-slate-200 pt-6 text-center text-[11px] text-slate-600">
                  <div>
                    <div className="mx-auto mb-2 h-8 border-b border-dashed border-slate-400" />
                    <div className="font-semibold text-slate-800">
                      ({activeQuotation.preparedBy || 'ผู้เสนอราคา'})
                    </div>
                    <div>ผู้จัดทำ / ผู้เสนอราคา</div>
                  </div>
                  <div>
                    <div className="mx-auto mb-2 h-8 border-b border-dashed border-slate-400" />
                    <div className="font-semibold text-slate-800">
                      ({activeQuotation.approvedBy || 'ผู้อนุมัติ'})
                    </div>
                    <div>ผู้อนุมัติราคา</div>
                  </div>
                  <div>
                    <div className="mx-auto mb-2 h-8 border-b border-dashed border-slate-400" />
                    <div className="font-semibold text-slate-800">
                      (ลงชื่อลูกค้า / ผู้สั่งจ้าง)
                    </div>
                    <div>วันที่ ______/______/______</div>
                  </div>
                </div>
              </article>

              {/* Audit History Timeline (no-print) */}
              <section className="no-print rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <History className="h-4 w-4 text-[#1565C0]" />
                  <h4 className="text-sm font-bold text-slate-900">
                    ประวัติการดำเนินการใบเสนอราคา ({activeQuotation.history?.length || 0})
                  </h4>
                </div>
                <ol className="mt-3 space-y-3">
                  {[...(activeQuotation.history || [])].reverse().map((h) => {
                    const meta = statusMeta(h.status);
                    return (
                      <li
                        key={h.id}
                        className="flex flex-col gap-0.5 border-b border-slate-100 pb-2.5 text-xs last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <span className={`font-bold ${meta.color}`}>{h.status}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-700">{h.note}</span>
                          <span className="ml-1.5 text-[11px] text-slate-500">
                            (โดย {h.actor})
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {h.timestamp}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </>
          )}
        </section>
      </div>

      {/* Create / Edit Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? `แก้ไขใบเสนอราคา ${editingId}` : 'สร้างใบเสนอราคาใหม่'}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-5"
        >
          <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 sm:text-lg">
                  {editingId
                    ? `แก้ไขใบเสนอราคา ${editingId}`
                    : `สร้างใบเสนอราคาใหม่ (${generateNextQuotationNumber(quotations)})`}
                </h3>
                <p className="text-xs text-slate-500">
                  {isOnline
                    ? 'สามารถดึงข้อมูลจากใบแจ้งซ่อมและรายการอะไหล่ในคลังได้ทันที'
                    : 'กำลังทำงานในโหมดออฟไลน์ ข้อมูลจะซิงก์ขึ้นเซิร์ฟเวอร์เมื่อกลับมาออนไลน์'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="ปิดหน้าต่างสร้างใบเสนอราคา"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              {/* Link to Repair Ticket */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qt-repair" className="block text-xs font-semibold text-slate-700">
                    เชื่อมโยงใบแจ้งซ่อม (ไม่บังคับ)
                  </label>
                  <select
                    id="qt-repair"
                    value={repairId}
                    onChange={(e) => handleLinkRepairChange(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  >
                    <option value="">-- ไม่เชื่อมโยงใบแจ้งซ่อม --</option>
                    {repairs.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} · {r.name} ({r.department})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="qt-project" className="block text-xs font-semibold text-slate-700">
                    ชื่องาน / โครงการเสนอราคา *
                  </label>
                  <input
                    id="qt-project"
                    type="text"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    placeholder="เช่น ซ่อมระบบไฟฟ้าและเปลี่ยนเบรกเกอร์"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              {/* Customer Info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qt-cust-name" className="block text-xs font-semibold text-slate-700">
                    ชื่อลูกค้า / ผู้ติดต่อ *
                  </label>
                  <input
                    id="qt-cust-name"
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="เช่น คุณสมชาย ใจดี"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="qt-cust-company" className="block text-xs font-semibold text-slate-700">
                    บริษัท / หน่วยงาน
                  </label>
                  <input
                    id="qt-cust-company"
                    type="text"
                    value={customerCompany}
                    onChange={(e) => setCustomerCompany(e.target.value)}
                    placeholder="เช่น Galaxy Head Office"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="qt-cust-phone" className="block text-xs font-semibold text-slate-700">
                    เบอร์โทรศัพท์ลูกค้า
                  </label>
                  <input
                    id="qt-cust-phone"
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="08x-xxx-xxxx"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="qt-cust-tax" className="block text-xs font-semibold text-slate-700">
                    เลขผู้เสียภาษี (ถ้ามี)
                  </label>
                  <input
                    id="qt-cust-tax"
                    type="text"
                    value={taxId}
                    onChange={(e) => setTaxId(e.target.value)}
                    placeholder="13 หลัก"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="qt-cust-addr" className="block text-xs font-semibold text-slate-700">
                  สถานที่หน้างาน / ที่อยู่
                </label>
                <input
                  id="qt-cust-addr"
                  type="text"
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="ระบุอาคาร ชั้น หรือที่อยู่ลูกค้า"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                />
              </div>

              {/* Line Items & Quick Stock Picker */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-xs font-bold text-slate-900">รายการสินค้าและค่าบริการ *</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {products.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="เลือกอะไหล่จากคลัง"
                          value={selectedSkuToAdd}
                          onChange={(e) => setSelectedSkuToAdd(e.target.value)}
                          className="min-h-[36px] max-w-[190px] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800"
                        >
                          <option value="">+ เลือกจากคลังอะไหล่...</option>
                          {products.map((p) => (
                            <option key={p.sku} value={p.sku}>
                              {p.sku} · {p.name} (฿{p.price})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={handleAddFromStock}
                          disabled={!selectedSkuToAdd}
                          className="min-h-[36px] rounded-lg border border-[#1565C0]/40 bg-blue-50 px-2.5 text-xs font-semibold text-[#0B3D91] disabled:opacity-50"
                        >
                          เพิ่มจากคลัง
                        </button>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleAddEmptyRow}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มแถวว่าง
                    </button>
                  </div>
                </div>

                <div className="mt-3 space-y-2.5">
                  {items.map((item, idx) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-12 items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <input
                          type="text"
                          aria-label={`รายละเอียดรายการที่ ${idx + 1}`}
                          value={item.description}
                          onChange={(e) => handleUpdateRow(idx, { description: e.target.value })}
                          placeholder="รายละเอียดสินค้า / ค่าแรง"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          aria-label={`จำนวนรายการที่ ${idx + 1}`}
                          value={item.qty}
                          onChange={(e) => handleUpdateRow(idx, { qty: Number(e.target.value) })}
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-2 text-right font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="col-span-3 sm:col-span-2">
                        <input
                          type="text"
                          aria-label={`หน่วยรายการที่ ${idx + 1}`}
                          value={item.unit}
                          onChange={(e) => handleUpdateRow(idx, { unit: e.target.value })}
                          placeholder="หน่วย"
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-2 text-xs"
                        />
                      </div>
                      <div className="col-span-4 sm:col-span-2">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          aria-label={`ราคาต่อหน่วยรายการที่ ${idx + 1}`}
                          value={item.unitPrice}
                          onChange={(e) => handleUpdateRow(idx, { unitPrice: Number(e.target.value) })}
                          className="min-h-[38px] w-full rounded-lg border border-slate-300 px-2 text-right font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          disabled={items.length <= 1}
                          aria-label={`ลบแถวที่ ${idx + 1}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Tax, Discount, Terms */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="qt-discount" className="block text-xs font-semibold text-slate-700">
                    ส่วนลด (บาท)
                  </label>
                  <input
                    id="qt-discount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountAmount}
                    onChange={(e) => setDiscountAmount(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-right font-mono text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="qt-wht" className="block text-xs font-semibold text-slate-700">
                    หัก ณ ที่จ่าย (WHT)
                  </label>
                  <select
                    id="qt-wht"
                    value={withholdingTaxRate}
                    onChange={(e) => setWithholdingTaxRate(Number(e.target.value) as 0 | 3 | 5)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  >
                    <option value={0}>ไม่หัก (0%)</option>
                    <option value={3}>ค่าบริการ (3%)</option>
                    <option value={5}>ค่าเช่า / อื่นๆ (5%)</option>
                  </select>
                </div>

                {!editingId && (
                  <div>
                    <label htmlFor="qt-valid-days" className="block text-xs font-semibold text-slate-700">
                      ยืนยันราคา (วัน)
                    </label>
                    <input
                      id="qt-valid-days"
                      type="number"
                      min="1"
                      max="365"
                      value={validDays}
                      onChange={(e) => setValidDays(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-xs tabular-nums"
                    />
                  </div>
                )}

                <div className="flex items-end pb-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={vatEnabled}
                      onChange={(e) => setVatEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                    />
                    คิด VAT 7%
                  </label>
                </div>
              </div>

              {/* Live Calculation Banner */}
              <div className="flex flex-col justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs sm:flex-row sm:items-center">
                <div>
                  <span className="font-semibold text-slate-600">ยอดรวมสุทธิ: </span>
                  <strong className="font-mono text-base text-[#0B3D91] tabular-nums">
                    ฿{formatCurrency(liveFormTotals.grandTotal)}
                  </strong>
                  <span className="ml-2 text-slate-600">
                    ({formatThaiBahtText(liveFormTotals.grandTotal)})
                  </span>
                </div>
                {withholdingTaxRate > 0 && (
                  <div className="font-mono font-semibold text-emerald-800 tabular-nums">
                    ยอดรับหลังหัก ณ ที่จ่าย: ฿{formatCurrency(liveFormTotals.netPayable)}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qt-notes" className="block text-xs font-semibold text-slate-700">
                    เงื่อนไขการรับประกัน / หมายเหตุ
                  </label>
                  <input
                    id="qt-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qt-payment" className="block text-xs font-semibold text-slate-700">
                    ข้อมูลการชำระเงิน / PromptPay
                  </label>
                  <input
                    id="qt-payment"
                    type="text"
                    value={paymentInfo}
                    onChange={(e) => setPaymentInfo(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qt-prepared" className="block text-xs font-semibold text-slate-700">
                    ผู้เสนอราคา
                  </label>
                  <input
                    id="qt-prepared"
                    type="text"
                    value={preparedBy}
                    onChange={(e) => setPreparedBy(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="qt-approved" className="block text-xs font-semibold text-slate-700">
                    ผู้อนุมัติ
                  </label>
                  <input
                    id="qt-approved"
                    type="text"
                    value={approvedBy}
                    onChange={(e) => setApprovedBy(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
                  />
                </div>
              </div>

              {!editingId && (
                <div>
                  <span className="block text-xs font-semibold text-slate-700">สถานะเริ่มต้น</span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {(['ร่าง', 'ส่งเสนอแล้ว'] as QuotationStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setInitialStatus(st)}
                        className={`min-h-[38px] rounded-xl border px-3.5 text-xs font-semibold ${
                          initialStatus === st
                            ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {st === 'ส่งเสนอแล้ว' ? 'บันทึกและส่งเสนอ (แจ้ง LINE)' : 'บันทึกเป็นฉบับร่าง'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {formError && (
                <p role="alert" className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-[#0B3D91] px-5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                >
                  {saving ? 'กำลังบันทึก...' : editingId ? 'บันทึกการแก้ไข' : 'บันทึกใบเสนอราคา'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteTarget)}
        title={`ยืนยันการลบใบเสนอราคา ${confirmDeleteTarget?.id || ''}`}
        description="ข้อมูลใบเสนอราคาและประวัติการดำเนินการของเอกสารนี้จะถูกลบออกจากระบบถาวร"
        details={
          confirmDeleteTarget
            ? [
                `ลูกค้า: ${confirmDeleteTarget.customerName}`,
                `ชื่องาน: ${confirmDeleteTarget.projectTitle}`,
                `ยอดรวม: ฿${formatCurrency(confirmDeleteTarget.grandTotal)}`,
              ]
            : undefined
        }
        confirmLabel="ยืนยันลบเอกสาร"
        cancelLabel="ยกเลิก"
        busy={busyAction}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteTarget(null)}
      />
        </>
      )}
    </div>
  );
};
