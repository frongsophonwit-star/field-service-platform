import { ChangeEvent, FormEvent, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudDownload,
  CloudUpload,
  Code2,
  ExternalLink,
  Eye,
  FileCheck,
  FileSpreadsheet,
  FileText,
  Link2,
  Pencil,
  Plus,
  QrCode,
  ReceiptText,
  Trash2,
  Upload,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  buildCustomerPortalUrl,
  calculateInstallmentPlan,
  computeContractRemainingBalance,
  computeInstallmentDueAlerts,
  computeNextDueDate,
  computeStartingMonthlyInstallment,
  getTodayIsoDateMoto,
  INSTALLMENT_TERM_OPTIONS,
  InstallmentContractDraft,
  InstallmentContractItem,
  InstallmentPaymentRecord,
  InstallmentTermMonths,
  MotorcycleBookingItem,
  MotorcycleCategory,
  MotorcycleDraft,
  MotorcycleItem,
  MotorcycleStatus,
  RecordPaymentSlipInput,
} from '../utils/motorcycleLogic';
import { isSafeImageDataUrl } from '../utils/portfolioLogic';
import { MultiImageUploader } from './MultiImageUploader';
import { emitAppToast } from '../contexts/ToastContext';
import { RecordPaymentSlipModal } from './MotorcycleDocumentModals';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import type {
  VehicleAffiliatePartner,
  VehicleAffiliateCategory,
} from '../utils/siteContent';
import type { VehicleAffiliatePartnerItem } from '../utils/spreadsheetImporter';

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
}

interface OwnerMotorcyclesTabProps {
  motorcycles: MotorcycleItem[];
  contracts: InstallmentContractItem[];
  bookings: MotorcycleBookingItem[];
  motoApiUrl?: string;
  hasSecretKey: boolean;
  isSyncingGas: boolean;
  onAddMotorcycle: (draft: MotorcycleDraft) => { ok: boolean; error?: string };
  onUpdateMotorcycle: (
    id: string,
    draft: MotorcycleDraft
  ) => { ok: boolean; error?: string };
  onImportMotorcycles: (
    items: MotorcycleItem[]
  ) => { ok: boolean; error?: string };
  onDeleteMotorcycle: (id: string) => void;
  onApproveBooking: (bookingId: string) => void;
  onCancelBooking: (bookingId: string) => void;
  onAddContract: (
    draft: InstallmentContractDraft,
    sourceBookingId?: string
  ) => { ok: boolean; error?: string };
  onRecordPaymentWithSlip: (
    contractId: string,
    input: RecordPaymentSlipInput
  ) => Promise<{ ok: boolean; error?: string; slipDriveUrl?: string }>;
  onDeleteContract: (contractId: string) => void;
  onOpenInstallmentInvoice: (contract: InstallmentContractItem) => void;
  onOpenHirePurchaseContract: (contract: InstallmentContractItem) => void;
  onOpenReceipt: (contract: InstallmentContractItem, record: InstallmentPaymentRecord) => void;
  onPreviewCustomerPortal: (contract: InstallmentContractItem) => void;
  onApprovePendingSlip: (contractId: string, submissionId: string) => void;
  onPushSyncGas: () => Promise<{ ok: boolean; message: string }>;
  onPullSyncGas: () => Promise<{ ok: boolean; message: string }>;
  onMoveToGear: () => void;
  onOpenCodeGsModal?: () => void;
  vehicleAffiliatePartners?: VehicleAffiliatePartner[];
  vehicleStorefrontUrl?: string;
  onUpdateVehicleAffiliates?: (
    items: VehicleAffiliatePartner[]
  ) => void;
  onUpdateVehicleStorefrontUrl?: (url: string) => void;
}

const DEFAULT_MOTO_DRAFT: MotorcycleDraft = {
  model: '',
  brand: 'Honda',
  year: 2024,
  category: 'AUTOMATIC',
  status: 'AVAILABLE',
  mileageKm: 5000,
  cashPriceThb: 65000,
  minDownPaymentThb: 6500,
  monthlyInterestRatePct: 1.59,
  color: 'ขาว-ดำ',
  engineCc: 150,
  plateNumber: '',
  mainImageUrl: '/src/assets/images/moto_pcx_160_white_1796385843318.jpg',
  galleryUrlsText: '',
  engineSoundUrl: '',
  inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
  notes: '',
};

function makeEmptyContractDraft(firstBike?: MotorcycleItem): InstallmentContractDraft {
  return {
    motorcycleId: firstBike?.id || '',
    motorcycleLabel: firstBike ? `${firstBike.model} (ปี ${firstBike.year})` : '',
    plateNumber: firstBike?.plateNumber || '',
    chassisNumber: '',
    buyerName: '',
    buyerPhone: '',
    buyerIdRef: '',
    buyerAddress: '',
    cashPriceThb: firstBike?.cashPriceThb || 70000,
    downPaymentThb: firstBike?.minDownPaymentThb || 10000,
    termMonths: 24,
    monthlyInterestRatePct: firstBike?.monthlyInterestRatePct || 1.59,
    startDate: getTodayIsoDateMoto(),
    dueDay: 5,
    paidInstallments: 0,
    notes: '',
  };
}

function formatThb(n: number): string {
  return `฿${(Number(n) || 0).toLocaleString('th-TH')}`;
}

function detectVehiclePartnerPlatform(rawUrl: string): string | null {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www[.]/, '');
    if (
      host === 'one2car.com' ||
      host.endsWith('.one2car.com')
    ) return 'One2car';
    if (host === 'kaidee.com' || host.endsWith('.kaidee.com')) return 'Kaidee';
    if (
      host === 'roddonjai.com' ||
      host.endsWith('.roddonjai.com')
    ) return 'Roddonjai';
    if (
      host === 'carpartner.com' ||
      host === 'carpartner.co.th' ||
      host.endsWith('.carpartner.com') ||
      host.endsWith('.carpartner.co.th')
    ) return 'CarPartner';
  } catch {
    return null;
  }
  return null;
}

function normalizeVehicleCategory(value: string): VehicleAffiliateCategory {
  if (value.includes('มอเตอร์') || value.toLowerCase().includes('motor')) {
    return 'มอเตอร์ไซค์';
  }
  if (value.includes('กระบะ') || value.includes('ตู้')) {
    return 'รถกระบะ/ตู้';
  }
  return 'รถยนต์';
}

function vehiclePartnerImage(host: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
}

function parseBulkVehiclePaste(
  raw: string,
  existing: VehicleAffiliatePartner[]
): { items: VehicleAffiliatePartner[]; skipped: number } {
  const seen = new Set(existing.map((item) => item.affiliateUrl.toLowerCase()));
  const imported: VehicleAffiliatePartner[] = [];
  let skipped = 0;
  raw.split(/\r?\n/).forEach((line) => {
    const cells = line.split(/\t|\|/).map((cell) => cell.trim());
    const url = (cells.length > 1 ? cells[1] : cells[0]).trim();
    if (!url) return;
    const platform = detectVehiclePartnerPlatform(url);
    if (!platform) {
      skipped += 1;
      return;
    }
    const normalizedUrl = url.toLowerCase();
    if (seen.has(normalizedUrl)) {
      skipped += 1;
      return;
    }
    seen.add(normalizedUrl);
    const host = new URL(url).hostname.replace(/^www[.]/, '');
    imported.push({
      id: `vehicle-aff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: cells.length > 1 && cells[0] ? cells[0] : `รถแนะนำ ${platform}`,
      yearCondition: '',
      platform,
      category: normalizeVehicleCategory(cells[3] || ''),
      priceRange: cells[2] || '',
      specNote: '',
      affiliateUrl: url,
      imageUrl: vehiclePartnerImage(host),
      isActive: true,
    });
  });
  return { items: [...existing, ...imported], skipped };
}

export function OwnerMotorcyclesTab({
  motorcycles,
  contracts,
  bookings,
  motoApiUrl,
  hasSecretKey,
  isSyncingGas,
  onAddMotorcycle,
  onUpdateMotorcycle,
  onImportMotorcycles,
  onDeleteMotorcycle,
  onApproveBooking,
  onCancelBooking,
  onAddContract,
  onRecordPaymentWithSlip,
  onDeleteContract,
  onOpenInstallmentInvoice,
  onOpenHirePurchaseContract,
  onOpenReceipt,
  onPreviewCustomerPortal,
  onApprovePendingSlip,
  onPushSyncGas,
  onPullSyncGas,
  onMoveToGear,
  onOpenCodeGsModal,
  vehicleAffiliatePartners = [],
  vehicleStorefrontUrl = '',
  onUpdateVehicleAffiliates,
  onUpdateVehicleStorefrontUrl,
}: OwnerMotorcyclesTabProps) {
  const [subTab, setSubTab] = useState<'inventory' | 'contracts'>('inventory');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [payingContractId, setPayingContractId] = useState<string | null>(null);
  const [convertingBookingId, setConvertingBookingId] = useState<string | null>(null);
  const [convertingBookingNo, setConvertingBookingNo] = useState<string | null>(null);
  const [previewSlip, setPreviewSlip] = useState<{ src: string; title: string } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [vehicleImportOpen, setVehicleImportOpen] = useState(false);
  const [vehicleBulkPaste, setVehicleBulkPaste] = useState('');
  const [vehicleBulkOpen, setVehicleBulkOpen] = useState(false);
  const [vehicleBulkError, setVehicleBulkError] = useState<string | null>(null);
  const [vehicleBulkNotice, setVehicleBulkNotice] = useState<string | null>(null);
  const [vehicleFormOpen, setVehicleFormOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehicleDraft, setVehicleDraft] = useState<VehicleAffiliatePartner>({
    id: '',
    title: '',
    yearCondition: '',
    platform: 'One2car',
    category: 'รถยนต์',
    priceRange: '',
    specNote: '',
    affiliateUrl: '',
    imageUrl: '',
    isActive: true,
  });

  // Motorcycle form state
  const [motoFormOpen, setMotoFormOpen] = useState(false);
  const [editingMotoId, setEditingMotoId] = useState<string | null>(null);
  const [motoDraft, setMotoDraft] = useState<MotorcycleDraft>(DEFAULT_MOTO_DRAFT);

  // Contract form state
  const [contractFormOpen, setContractFormOpen] = useState(false);
  const [contractDraft, setContractDraft] = useState<InstallmentContractDraft>(() =>
    makeEmptyContractDraft(motorcycles[0])
  );

  const pendingBookingsCount = bookings.filter((b) => b.status === 'PENDING_VERIFY').length;
  const activeBookingsCount = bookings.filter(
    (b) => b.status === 'PENDING_VERIFY' || b.status === 'APPROVED_RESERVED'
  ).length;

  const payingContract = payingContractId
    ? contracts.find((c) => c.id === payingContractId) || null
    : null;

  const dueAlerts = computeInstallmentDueAlerts(contracts);
  const liveCalc = calculateInstallmentPlan({
    cashPriceThb: contractDraft.cashPriceThb,
    downPaymentThb: contractDraft.downPaymentThb,
    termMonths: contractDraft.termMonths,
    monthlyInterestRatePct: contractDraft.monthlyInterestRatePct,
  });

  const openAddMoto = () => {
    setEditingMotoId(null);
    setMotoDraft(DEFAULT_MOTO_DRAFT);
    setErrorMsg(null);
    setMotoFormOpen(true);
  };

  const openEditMoto = (bike: MotorcycleItem) => {
    setEditingMotoId(bike.id);
    setMotoDraft({
      model: bike.model,
      brand: bike.brand,
      year: bike.year,
      category: bike.category,
      status: bike.status,
      mileageKm: bike.mileageKm,
      cashPriceThb: bike.cashPriceThb,
      minDownPaymentThb: bike.minDownPaymentThb,
      monthlyInterestRatePct: bike.monthlyInterestRatePct,
      color: bike.color,
      engineCc: bike.engineCc,
      plateNumber: bike.plateNumber || '',
      mainImageUrl: bike.mainImageUrl,
      galleryUrlsText: bike.galleryUrls.slice(1).join('\n'),
      engineSoundUrl: bike.engineSoundUrl || '',
      inspectionSummary: bike.inspectionSummary,
      notes: bike.notes || '',
    });
    setErrorMsg(null);
    setMotoFormOpen(true);
  };

  const getMotoDraftImages = (): string[] => {
    const extra = (motoDraft.galleryUrlsText || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const all = [motoDraft.mainImageUrl.trim(), ...extra].filter(Boolean);
    return Array.from(new Set(all)).slice(0, 10);
  };

  const handleMotoImagesChange = (nextImages: string[]) => {
    const clean = nextImages.slice(0, 10);
    setMotoDraft((prev) => ({
      ...prev,
      mainImageUrl: clean[0] || '',
      galleryUrlsText: clean.slice(1).join('\n'),
    }));
    setErrorMsg(null);
  };

  const handleMotoSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = editingMotoId
      ? onUpdateMotorcycle(editingMotoId, motoDraft)
      : onAddMotorcycle(motoDraft);
    if (!res.ok) {
      const msg = res.error || 'กรุณาตรวจสอบข้อมูลรถมอเตอร์ไซค์';
      setErrorMsg(msg);
      emitAppToast(msg, 'error');
      return;
    }
    setMotoFormOpen(false);
    setEditingMotoId(null);
    setErrorMsg(null);
    const okMsg = editingMotoId
      ? 'อัปเดตข้อมูลรถมอเตอร์ไซค์ในโชว์รูมแล้ว'
      : 'เพิ่มรถมอเตอร์ไซค์เข้าสต็อกโชว์รูมแล้ว';
    setNotice(okMsg);
    emitAppToast(okMsg, 'success');
  };

  const handleSelectBikeForContract = (bikeId: string) => {
    const found = motorcycles.find((b) => b.id === bikeId);
    if (!found) {
      setContractDraft((prev) => ({ ...prev, motorcycleId: bikeId }));
      return;
    }
    setContractDraft((prev) => ({
      ...prev,
      motorcycleId: found.id,
      motorcycleLabel: `${found.model} (ปี ${found.year})`,
      plateNumber: found.plateNumber || '',
      cashPriceThb: found.cashPriceThb,
      downPaymentThb: found.minDownPaymentThb,
      monthlyInterestRatePct: found.monthlyInterestRatePct,
    }));
  };

  const handleConvertBookingToContract = (bk: MotorcycleBookingItem) => {
    const bike = motorcycles.find((m) => m.id === bk.motorcycleId);
    const termCandidate = bk.termMonths && INSTALLMENT_TERM_OPTIONS.includes(bk.termMonths as InstallmentTermMonths)
      ? (bk.termMonths as InstallmentTermMonths)
      : 24;
    const defaultDown =
      bk.paymentType === 'INSTALLMENT' && typeof bk.downPaymentThb === 'number'
        ? bk.downPaymentThb
        : bike?.minDownPaymentThb || Math.round(bk.cashPriceThb * 0.15);

    setContractDraft({
      motorcycleId: bk.motorcycleId,
      motorcycleLabel: bike ? `${bike.model} (ปี ${bike.year})` : bk.motorcycleLabel,
      plateNumber: bike?.plateNumber || '',
      chassisNumber: '',
      buyerName: bk.customerName,
      buyerPhone: bk.customerPhone,
      buyerIdRef: '',
      buyerAddress: '',
      cashPriceThb: bk.cashPriceThb,
      downPaymentThb: defaultDown,
      termMonths: termCandidate,
      monthlyInterestRatePct:
        bk.monthlyInterestRatePct ?? bike?.monthlyInterestRatePct ?? 1.59,
      startDate: getTodayIsoDateMoto(),
      dueDay: 5,
      paidInstallments: 0,
      notes: `แปลงจากคำขอจอง ${bk.bookingNo} (มัดจำแล้ว ${formatThb(bk.depositAmountThb)})${bk.notes ? ` · ${bk.notes}` : ''}`,
    });
    setConvertingBookingId(bk.id);
    setConvertingBookingNo(bk.bookingNo);
    setSubTab('contracts');
    setContractFormOpen(true);
    setErrorMsg(null);
    setNotice(
      `ดึงข้อมูลจากคำขอจอง ${bk.bookingNo} (${bk.customerName}) มาใส่ในฟอร์มสัญญาแล้ว ตรวจสอบแล้วกดบันทึกสัญญาได้เลย`
    );
  };

  const handleContractSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddContract(contractDraft, convertingBookingId || undefined);
    if (!res.ok) {
      setErrorMsg(res.error || 'กรุณาตรวจสอบข้อมูลสัญญาเช่าซื้อ');
      return;
    }
    const convertedNo = convertingBookingNo;
    setContractFormOpen(false);
    setConvertingBookingId(null);
    setConvertingBookingNo(null);
    setContractDraft(makeEmptyContractDraft(motorcycles[0]));
    setErrorMsg(null);
    setNotice(
      convertedNo
        ? `แปลงคำขอจอง ${convertedNo} เป็นสัญญาเช่าซื้อเรียบร้อยแล้ว (เปลี่ยนสถานะรถเป็น ขายแล้ว อัตโนมัติ)`
        : 'บันทึกสัญญาเช่าซื้อเรียบร้อยแล้ว สามารถออกบิล QR หรือพิมพ์สัญญา PDF ได้ทันที'
    );
  };

  const handleSyncAction = async (mode: 'push' | 'pull') => {
    setErrorMsg(null);
    const res = mode === 'push' ? await onPushSyncGas() : await onPullSyncGas();
    if (res.ok) {
      setNotice(res.message);
    } else {
      setErrorMsg(res.message);
    }
  };

  const handleImportConfirm = async (items: MotorcycleItem[]) => {
    const res = onImportMotorcycles(items);
    if (!res.ok) return res;
    const syncRes = await onPushSyncGas();
    setNotice(
      syncRes.ok
        ? `นำเข้า ${items.length} รายการและซิงก์ขึ้น Google Sheets เรียบร้อยแล้ว`
        : `นำเข้า ${items.length} รายการแล้ว (ยังไม่ได้ซิงก์: ${syncRes.message})`
    );
    setImportOpen(false);
    return { ok: true };
  };

  const handleVehicleBulkImport = async () => {
    setVehicleBulkError(null);
    setVehicleBulkNotice(null);
    const parsed = parseBulkVehiclePaste(vehicleBulkPaste, vehicleAffiliatePartners);
    if (parsed.items.length === vehicleAffiliatePartners.length) {
      setVehicleBulkError('ไม่พบลิงก์รถใหม่ที่ปลอดภัย กรุณาตรวจสอบโดเมนและรายการซ้ำ');
      return;
    }
    onUpdateVehicleAffiliates?.(parsed.items);
    const sync = await onPushSyncGas();
    setVehicleBulkNotice(
      `เปิดขาย ${parsed.items.length - vehicleAffiliatePartners.length} รายการรถแล้ว${parsed.skipped ? ` · ข้าม ${parsed.skipped} รายการซ้ำ/ไม่ปลอดภัย` : ''} · ${sync.ok ? 'ซิงก์ Google Sheets สำเร็จ' : sync.message}`
    );
    setVehicleBulkPaste('');
  };

  const handleVehicleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const platform = detectVehiclePartnerPlatform(vehicleDraft.affiliateUrl);
    if (!platform) {
      setVehicleBulkError('ลิงก์รถต้องเป็น One2car, Kaidee, Roddonjai หรือ CarPartner');
      return;
    }
    const normalized: VehicleAffiliatePartner = {
      ...vehicleDraft,
      id:
        editingVehicleId ||
        `vehicle-aff-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: vehicleDraft.title.trim(),
      yearCondition: vehicleDraft.yearCondition.trim(),
      platform,
      category: normalizeVehicleCategory(vehicleDraft.category),
      priceRange: vehicleDraft.priceRange.trim(),
      specNote: vehicleDraft.specNote.trim(),
      affiliateUrl: vehicleDraft.affiliateUrl.trim(),
      imageUrl:
        vehicleDraft.imageUrl.trim() ||
        vehiclePartnerImage(new URL(vehicleDraft.affiliateUrl).hostname),
      isActive: true,
    };
    const next = editingVehicleId
      ? vehicleAffiliatePartners.map((item) =>
          item.id === editingVehicleId ? normalized : item
        )
      : [...vehicleAffiliatePartners, normalized];
    onUpdateVehicleAffiliates?.(next);
    setVehicleFormOpen(false);
    setEditingVehicleId(null);
    setVehicleBulkNotice('บันทึกข้อมูลรถพาร์ทเนอร์เรียบร้อยแล้ว');
  };

  const handleVehicleImportConfirm = async (
    items: VehicleAffiliatePartnerItem[]
  ) => {
    const imported = items
      .filter((item) => detectVehiclePartnerPlatform(item.affiliateUrl))
      .map((item): VehicleAffiliatePartner => ({
        id: item.id,
        title: item.vehicleTitle,
        yearCondition: '',
        platform: detectVehiclePartnerPlatform(item.affiliateUrl) || item.platform,
        category: normalizeVehicleCategory(item.category),
        priceRange: item.priceRange,
        specNote: item.specNote,
        affiliateUrl: item.affiliateUrl,
        imageUrl: vehiclePartnerImage(new URL(item.affiliateUrl).hostname),
        isActive: item.isActive,
      }));
    onUpdateVehicleAffiliates?.([
      ...vehicleAffiliatePartners,
      ...imported,
    ]);
    setVehicleImportOpen(false);
    setVehicleBulkNotice(`นำเข้า ${imported.length} รายการรถพาร์ทเนอร์แล้ว`);
    return { ok: true };
  };

  return (
    <div
      data-testid="owner-tab-motorcycles"
      className="space-y-6 bg-slate-300/70 p-4 sm:p-6 rounded-xl"
    >
      {/* Incoming Vehicle Bookings Panel (Approve / Convert to Contract / Cancel) */}
      <section
        data-testid="owner-moto-bookings-panel"
        aria-label="รายการจองรถเข้าใหม่"
        className={`rounded-xl border p-5 space-y-4 ${
          pendingBookingsCount > 0
            ? 'bg-red-50/40 border-red-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Clock
                className={`w-4 h-4 shrink-0 ${
                  pendingBookingsCount > 0 ? 'text-red-600' : 'text-navy-900'
                }`}
                aria-hidden="true"
              />
              <h3 className="font-display text-sm sm:text-base font-bold text-navy-900">
                รายการจองรถเข้าใหม่ ({bookings.length})
              </h3>
              {pendingBookingsCount > 0 && (
                <span
                  data-testid="owner-moto-pending-bookings-badge"
                  className="px-2 py-0.5 text-[11px] font-mono font-bold rounded-full bg-red-600 text-white"
                >
                  รอตรวจ {pendingBookingsCount}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600">
              ตรวจสอบสลิปมัดจำจอง อนุมัติเปลี่ยนสถานะรถเป็นติดจอง หรือแปลงเป็นสัญญาเช่าซื้อได้ทันทีจากหน้านี้
            </p>
          </div>
          {activeBookingsCount > 0 && (
            <span className="text-xs font-medium text-slate-500 font-mono tabular-nums">
              กำลังดำเนินการ {activeBookingsCount} รายการ
            </span>
          )}
        </div>

        {bookings.length === 0 ? (
          <div className="bg-slate-50 border border-dashed border-slate-200 rounded-lg px-4 py-5 text-center text-xs text-slate-500">
            ยังไม่มีคำขอจองรถเข้ามา เมื่อลูกค้ากดจองและแนบสลิปมัดจำจากหน้าโชว์รูม รายการจะเด้งแจ้งเตือนที่นี่ทันที
          </div>
        ) : (
          <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl">
            {bookings.map((bk) => {
              const slipSrc = bk.slipDataUrl || bk.slipDriveUrl;
              const isPending = bk.status === 'PENDING_VERIFY';
              const isApproved = bk.status === 'APPROVED_RESERVED';
              const isConverted = bk.status === 'CONVERTED_TO_CONTRACT';
              const statusLabel = isPending
                ? 'รอตรวจสลิปมัดจำ'
                : isApproved
                  ? 'อนุมัติแล้ว (รถติดจอง)'
                  : isConverted
                    ? 'แปลงเป็นสัญญาแล้ว'
                    : 'ยกเลิกการจองแล้ว';
              const statusColor = isPending
                ? 'text-red-700 font-bold'
                : isApproved
                  ? 'text-amber-700 font-semibold'
                  : isConverted
                    ? 'text-emerald-700 font-semibold'
                    : 'text-slate-500 font-medium';

              return (
                <article
                  key={bk.id}
                  data-testid={`owner-moto-booking-row-${bk.id}`}
                  className="p-4 sm:p-5 space-y-3.5"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-blue-800">{bk.bookingNo}</span>
                        <span aria-hidden="true">·</span>
                        <span className={statusColor}>{statusLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {bk.paymentType === 'CASH' ? 'ซื้อเงินสด' : 'ซื้อเงินผ่อน'}
                        </span>
                      </div>

                      <h4 className="font-display text-sm sm:text-base font-bold text-navy-900">
                        {bk.motorcycleLabel}
                      </h4>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                        <span>
                          ผู้จอง: <strong className="text-navy-900">{bk.customerName}</strong>
                        </span>
                        <span className="font-mono">โทร: {bk.customerPhone}</span>
                        <span className="font-mono font-semibold text-navy-900 tabular-nums">
                          ราคาสด {formatThb(bk.cashPriceThb)}
                        </span>
                        <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                          มัดจำ {formatThb(bk.depositAmountThb)}
                        </span>
                      </div>

                      {bk.paymentType === 'INSTALLMENT' && (
                        <p className="text-xs font-mono text-blue-800 tabular-nums">
                          แผนผ่อนที่คำนวณไว้: ดาวน์ {formatThb(bk.downPaymentThb ?? 0)} ·{' '}
                          {bk.termMonths ?? 24} งวด · ค่างวด{' '}
                          {formatThb(bk.monthlyInstallmentThb ?? 0)}/เดือน
                        </p>
                      )}

                      {bk.notes && (
                        <p className="text-xs text-slate-600">หมายเหตุลูกค้า: {bk.notes}</p>
                      )}
                    </div>

                    {/* Slip Thumbnail / Link */}
                    {slipSrc && (
                      <div className="flex items-center gap-2.5 shrink-0">
                        {bk.slipDataUrl && isSafeImageDataUrl(bk.slipDataUrl) ? (
                          <button
                            type="button"
                            data-testid={`view-booking-slip-btn-${bk.id}`}
                            onClick={() =>
                              setPreviewSlip({
                                src: bk.slipDataUrl!,
                                title: `สลิปมัดจำจอง ${bk.bookingNo} · ${bk.customerName}`,
                              })
                            }
                            className="group flex items-center gap-2 p-1.5 pr-3 rounded-lg border border-slate-200 bg-slate-50 hover:border-blue-600 transition-colors text-left"
                          >
                            <img
                              src={bk.slipDataUrl}
                              alt={`สลิป ${bk.bookingNo}`}
                              className="w-11 h-11 rounded object-cover border border-slate-200"
                            />
                            <span className="text-xs font-semibold text-blue-800 inline-flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>ดูสลิป</span>
                            </span>
                          </button>
                        ) : bk.slipDriveUrl ? (
                          <a
                            href={bk.slipDriveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>เปิดสลิปบน Drive</span>
                          </a>
                        ) : null}
                      </div>
                    )}
                  </div>

                  {/* Action Buttons */}
                  {(isPending || isApproved) && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      {isPending && (
                        <button
                          type="button"
                          data-testid={`approve-booking-btn-${bk.id}`}
                          onClick={() => {
                            onApproveBooking(bk.id);
                            setErrorMsg(null);
                            setNotice(
                              `อนุมัติการจอง ${bk.bookingNo} แล้ว เปลี่ยนสถานะรถเป็น "ติดจอง" เรียบร้อย`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>อนุมัติการจอง (เปลี่ยนสถานะรถเป็น ติดจอง)</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`convert-booking-btn-${bk.id}`}
                        onClick={() => handleConvertBookingToContract(bk)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>แปลงเป็นสัญญาเช่าซื้อทันที</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`cancel-booking-btn-${bk.id}`}
                        onClick={() => {
                          onCancelBooking(bk.id);
                          setErrorMsg(null);
                          setNotice(
                            `ยกเลิกการจอง ${bk.bookingNo} และคืนสถานะรถเป็น "พร้อมขาย" แล้ว`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ยกเลิกการจอง (คืนสถานะรถเป็น พร้อมขาย)</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Installment Due / Overdue Alert Strip */}
      {dueAlerts.length > 0 && (
        <div
          data-testid="moto-due-alert-strip"
          role="region"
          aria-label="แจ้งเตือนงวดผ่อนชำระรถมอเตอร์ไซค์"
          className="bg-amber-50/75 border border-amber-200 rounded-xl px-5 py-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              แจ้งเตือนงวดชำระรถมอเตอร์ไซค์ใกล้ครบกำหนด / เลยกำหนด ({dueAlerts.length} สัญญา)
            </span>
          </div>

          <div className="divide-y divide-amber-200/70">
            {dueAlerts.map((alert) => (
              <div
                key={alert.contract.id}
                data-testid={`moto-due-row-${alert.contract.id}`}
                className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-navy-900">
                    {alert.contract.buyerName}
                  </span>
                  <span className="mx-1.5 text-amber-700/60" aria-hidden="true">·</span>
                  <span className="text-slate-700">{alert.contract.motorcycleLabel}</span>
                  <span className="mx-1.5 text-amber-700/60" aria-hidden="true">·</span>
                  <span
                    className={`font-semibold ${
                      alert.isOverdue ? 'text-red-700' : 'text-amber-800'
                    }`}
                  >
                    งวดที่ {alert.nextInstallmentNo}/{alert.contract.termMonths} · {alert.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-navy-900 tabular-nums">
                    {formatThb(alert.contract.monthlyInstallmentThb)}
                  </span>
                  <button
                    type="button"
                    data-testid={`moto-alert-qr-btn-${alert.contract.id}`}
                    onClick={() => onOpenInstallmentInvoice(alert.contract)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ออกบิล QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayingContractId(alert.contract.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                  >
                    <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>รับชำระ &amp; แนบสลิป</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-navigation + GAS Sync Controls */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            data-testid="moto-subtab-inventory"
            onClick={() => setSubTab('inventory')}
            className={`px-3.5 py-2 rounded-xl font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'inventory'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
            }`}
          >
            สต็อกรถมอเตอร์ไซค์ ({motorcycles.length})
          </button>
          <button
            type="button"
            data-testid="moto-subtab-contracts"
            onClick={() => setSubTab('contracts')}
            className={`px-3.5 py-2 rounded-xl font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === 'contracts'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
            }`}
          >
            สัญญาเช่าซื้อ &amp; งวดผ่อน ({contracts.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>นำเข้า CSV / Excel</span>
          </button>
          {onOpenCodeGsModal && (
            <button
              type="button"
              data-testid="moto-tab-open-codegs-btn"
              onClick={onOpenCodeGsModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>คัดลอก Code.gs</span>
            </button>
          )}
          {motoApiUrl && (
            <>
              <button
                type="button"
                disabled={isSyncingGas || !hasSecretKey}
                onClick={() => handleSyncAction('pull')}
                title={!hasSecretKey ? 'กรอก OWNER_SECRET_KEY ในแท็บตั้งค่าก่อน' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <CloudDownload className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>ดึงข้อมูลจาก Sheets</span>
              </button>
              <button
                type="button"
                disabled={isSyncingGas || !hasSecretKey}
                onClick={() => handleSyncAction('push')}
                title={!hasSecretKey ? 'กรอก OWNER_SECRET_KEY ในแท็บตั้งค่าก่อน' : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isSyncingGas ? 'กำลังซิงค์...' : 'ซิงค์ขึ้น Sheets'}</span>
              </button>
            </>
          )}
        </div>

        {importOpen && (
          <SpreadsheetImportModal
            target="motorcycle"
            onClose={() => setImportOpen(false)}
            onConfirm={(items) =>
              handleImportConfirm(items as MotorcycleItem[])
            }
            onMoveTarget={onMoveToGear}
          />
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="bg-blue-50/70 border border-blue-200 rounded-lg px-4 py-2.5 text-xs font-medium text-blue-900 flex items-center justify-between gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-blue-700 hover:text-navy-900 font-semibold"
          >
            ปิด
          </button>
        </div>
      )}
      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {errorMsg}
        </p>
      )}

      {/* Vehicle partner affiliate manager */}
      {subTab === 'inventory' && (
        <section
          data-testid="vehicle-affiliate-manager"
          className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                รถแนะนำพาร์ทเนอร์ &amp; ลิงก์นายหน้ารับค่าคอมมิชชัน
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                เปิดลิงก์ One2car, Kaidee, Roddonjai และ CarPartner แบบกลุ่มหรือรายคัน
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setVehicleImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>นำเข้า CSV รถพาร์ทเนอร์</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingVehicleId(null);
                  setVehicleDraft({
                    id: '',
                    title: '',
                    yearCondition: '',
                    platform: 'One2car',
                    category: 'รถยนต์',
                    priceRange: '',
                    specNote: '',
                    affiliateUrl: '',
                    imageUrl: '',
                    isActive: true,
                  });
                  setVehicleFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เพิ่มรายคัน</span>
              </button>
            </div>
          </div>

          {/* Collapsible Bulk Paste Accordion */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 overflow-hidden">
            <button
              type="button"
              aria-expanded={vehicleBulkOpen}
              onClick={() => setVehicleBulkOpen((prev) => !prev)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-bold text-[#0F244A]">
                <Zap className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                <span>วางลิงก์รถแบบกลุ่ม (Bulk Paste)</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 shrink-0">
                <span>{vehicleBulkOpen ? 'ซ่อน' : 'เปิดใช้งาน'}</span>
                {vehicleBulkOpen ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
            </button>
            {vehicleBulkOpen && (
              <div className="border-t border-slate-200/80 p-3.5 space-y-2.5 bg-white">
                <textarea
                  value={vehicleBulkPaste}
                  onChange={(event) => setVehicleBulkPaste(event.target.value)}
                  rows={4}
                  placeholder={'https://www.one2car.com/...\nHonda PCX 160 2024 | https://www.one2car.com/... | ฿45,000 | มอเตอร์ไซค์'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-blue-500 focus:outline-none px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
                />
                {vehicleBulkError && <p className="text-xs font-medium text-red-700">{vehicleBulkError}</p>}
                {vehicleBulkNotice && <p className="text-xs font-medium text-emerald-700">{vehicleBulkNotice}</p>}
                <button
                  type="button"
                  disabled={!vehicleBulkPaste.trim()}
                  onClick={() => void handleVehicleBulkImport()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>แปลงและเพิ่มลิงก์รถทั้งหมด</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <input
              value={vehicleStorefrontUrl}
              onChange={(event) =>
                onUpdateVehicleStorefrontUrl?.(event.target.value)
              }
              placeholder="ลิงก์หน้ารวมรถพาร์ทเนอร์ / หน้าเพจแนะนำรถ"
              className="px-3 py-2 text-sm rounded-xl bg-slate-50/70 border border-slate-200 focus:bg-white focus:border-blue-500 focus:outline-none text-slate-900"
            />
            <span className="px-2 py-2 text-xs font-medium text-slate-500 self-center">
              Storefront URL
            </span>
          </div>

          {vehicleFormOpen && (
            <form
              onSubmit={handleVehicleSubmit}
              className="rounded-2xl bg-slate-50/70 border border-slate-200 p-4 grid gap-3 sm:grid-cols-2"
            >
              <input
                value={vehicleDraft.title}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({ ...prev, title: event.target.value }))
                }
                placeholder="รุ่นรถ"
                className="px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              />
              <input
                value={vehicleDraft.yearCondition}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({
                    ...prev,
                    yearCondition: event.target.value,
                  }))
                }
                placeholder="ปี / สภาพ"
                className="px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              />
              <input
                value={vehicleDraft.priceRange}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({ ...prev, priceRange: event.target.value }))
                }
                placeholder="ช่วงราคา"
                className="px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              />
              <select
                value={vehicleDraft.category}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({
                    ...prev,
                    category: normalizeVehicleCategory(event.target.value),
                  }))
                }
                className="px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              >
                <option value="มอเตอร์ไซค์">มอเตอร์ไซค์</option>
                <option value="รถยนต์">รถยนต์</option>
                <option value="รถกระบะ/ตู้">รถกระบะ/ตู้</option>
              </select>
              <input
                value={vehicleDraft.affiliateUrl}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({
                    ...prev,
                    affiliateUrl: event.target.value,
                  }))
                }
                placeholder="ลิงก์รับค่าคอม"
                className="sm:col-span-2 px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              />
              <textarea
                value={vehicleDraft.specNote}
                onChange={(event) =>
                  setVehicleDraft((prev) => ({ ...prev, specNote: event.target.value }))
                }
                placeholder="สเปก / หมายเหตุ"
                rows={2}
                className="sm:col-span-2 px-3 py-2 text-sm rounded-xl bg-white border border-slate-200 focus:border-blue-500 focus:outline-none"
              />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVehicleFormOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  บันทึก
                </button>
              </div>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {vehicleAffiliatePartners.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl bg-slate-50/60 border border-slate-200/80 p-3.5 space-y-1.5"
              >
                <span className="inline-flex items-center rounded-full bg-blue-50 text-blue-700 px-2.5 py-0.5 text-[11px] font-semibold">
                  {item.platform} · {item.category}
                </span>
                <h4 className="text-sm font-bold text-[#0F244A]">{item.title}</h4>
                <p className="text-xs text-slate-600">{item.yearCondition} · {item.priceRange}</p>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingVehicleId(item.id);
                      setVehicleDraft(item);
                      setVehicleFormOpen(true);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    แก้ไข
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateVehicleAffiliates?.(
                        vehicleAffiliatePartners.filter((entry) => entry.id !== item.id)
                      )
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-red-50 text-red-700 hover:bg-red-100 cursor-pointer"
                  >
                    ลบ
                  </button>
                </div>
              </article>
            ))}
          </div>

          {vehicleImportOpen && (
            <SpreadsheetImportModal
              target="vehicleAffiliate"
              onClose={() => setVehicleImportOpen(false)}
              onConfirm={(items) =>
                handleVehicleImportConfirm(items as VehicleAffiliatePartnerItem[])
              }
              onMoveTarget={() => setVehicleImportOpen(false)}
            />
          )}
        </section>
      )}

      {/* ====================================================================
          SUBTAB 1: MOTORCYCLE INVENTORY MANAGEMENT
         ==================================================================== */}
      {subTab === 'inventory' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              เพิ่มหรือแก้ไขรถมอเตอร์ไซค์เพื่อแสดงในหน้าโชว์รูมสาธารณะทันที
            </p>
            <button
              type="button"
              data-testid="add-moto-btn"
              onClick={openAddMoto}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>เพิ่มรถเข้าสต็อก</span>
            </button>
          </div>

          {motoFormOpen && (
            <form
              onSubmit={handleMotoSubmit}
              data-testid="moto-stock-form"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              noValidate
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-display text-base font-semibold text-navy-900">
                  {editingMotoId ? 'แก้ไขข้อมูลรถมอเตอร์ไซค์' : 'เพิ่มรถมอเตอร์ไซค์ใหม่เข้าโชว์รูม'}
                </h3>
                <button
                  type="button"
                  onClick={() => setMotoFormOpen(false)}
                  className="text-xs font-medium text-slate-500 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="moto-model" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    รุ่นรถมอเตอร์ไซค์ *
                  </label>
                  <input
                    id="moto-model"
                    type="text"
                    required
                    value={motoDraft.model}
                    onChange={(e) => setMotoDraft((p) => ({ ...p, model: e.target.value }))}
                    placeholder="เช่น Honda PCX 160 ABS"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-year" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ปีรถ (ค.ศ.) *
                  </label>
                  <input
                    id="moto-year"
                    type="number"
                    min={1980}
                    max={2035}
                    value={motoDraft.year}
                    onChange={(e) => setMotoDraft((p) => ({ ...p, year: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-category" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ประเภท *
                  </label>
                  <select
                    id="moto-category"
                    value={motoDraft.category}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, category: e.target.value as MotorcycleCategory }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    <option value="AUTOMATIC">รถออโตเมติก</option>
                    <option value="CLASSIC_GEAR">รถคลาสสิก/เกียร์</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="moto-status" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    สถานะ *
                  </label>
                  <select
                    id="moto-status"
                    value={motoDraft.status}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, status: e.target.value as MotorcycleStatus }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    <option value="AVAILABLE">พร้อมขาย</option>
                    <option value="PENDING_BOOKING">รอตรวจสอบจอง</option>
                    <option value="RESERVED">ติดจอง</option>
                    <option value="SOLD">ขายแล้ว</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="moto-mileage" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เลขไมล์ (กม.) *
                  </label>
                  <input
                    id="moto-mileage"
                    type="number"
                    min={0}
                    value={motoDraft.mileageKm}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, mileageKm: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-cash" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ราคาเงินสด (บาท) *
                  </label>
                  <input
                    id="moto-cash"
                    type="number"
                    min={1000}
                    step={500}
                    value={motoDraft.cashPriceThb}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, cashPriceThb: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-down" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เงินดาวน์เริ่มต้น (บาท) *
                  </label>
                  <input
                    id="moto-down"
                    type="number"
                    min={0}
                    step={500}
                    value={motoDraft.minDownPaymentThb}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, minDownPaymentThb: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-rate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ดอกเบี้ย (%/เดือน) *
                  </label>
                  <input
                    id="moto-rate"
                    type="number"
                    min={0}
                    max={10}
                    step={0.05}
                    value={motoDraft.monthlyInterestRatePct}
                    onChange={(e) =>
                      setMotoDraft((p) => ({
                        ...p,
                        monthlyInterestRatePct: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-color" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    สีรถ
                  </label>
                  <input
                    id="moto-color"
                    type="text"
                    value={motoDraft.color}
                    onChange={(e) => setMotoDraft((p) => ({ ...p, color: e.target.value }))}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-plate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เลขทะเบียน
                  </label>
                  <input
                    id="moto-plate"
                    type="text"
                    value={motoDraft.plateNumber || ''}
                    onChange={(e) => setMotoDraft((p) => ({ ...p, plateNumber: e.target.value }))}
                    placeholder="เช่น 5ขก 4821 กทม."
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="moto-cc" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ขนาดเครื่องยนต์ (cc)
                  </label>
                  <input
                    id="moto-cc"
                    type="number"
                    min={50}
                    max={2500}
                    value={motoDraft.engineCc}
                    onChange={(e) =>
                      setMotoDraft((p) => ({ ...p, engineCc: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3 space-y-3">
                  <MultiImageUploader
                    images={getMotoDraftImages()}
                    onChange={handleMotoImagesChange}
                    maxImages={10}
                    label="รูปภาพรถ (รองรับสูงสุด 10 รูป · ตั้งรูปปกและลบรายรูปได้)"
                    helperText="เลือกหลายมุมพร้อมกันได้ ระบบบีบอัดอัตโนมัติ (960px WebP/JPEG) พร้อมเกราะป้องกัน Storage เต็ม"
                    inputTestId="owner-moto-multi-image-input"
                  />
                  <div>
                    <label htmlFor="moto-img-url" className="block text-xs font-semibold text-slate-700 mb-1">
                      หรือวางลิงก์รูปปกหลัก (https://)
                    </label>
                    <input
                      id="moto-img-url"
                      type="text"
                      value={motoDraft.mainImageUrl}
                      onChange={(e) =>
                        setMotoDraft((p) => ({ ...p, mainImageUrl: e.target.value }))
                      }
                      className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="moto-notes" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    หมายเหตุช่าง / จุดเด่นรถ
                  </label>
                  <input
                    id="moto-notes"
                    type="text"
                    value={motoDraft.notes || ''}
                    onChange={(e) => setMotoDraft((p) => ({ ...p, notes: e.target.value }))}
                    placeholder="เช่น รถบ้านมือเดียว เช็กไฟและถ่ายน้ำมันเครื่องใหม่พร้อมใช้"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setMotoFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="save-moto-btn"
                  className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                >
                  {editingMotoId ? 'บันทึกการแก้ไขรถ' : 'เพิ่มรถเข้าสต็อก'}
                </button>
              </div>
            </form>
          )}

          {/* Inventory List */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {motorcycles.map((bike) => {
              const startMonthly = computeStartingMonthlyInstallment(bike);
              return (
                <article
                  key={bike.id}
                  data-testid={`owner-moto-row-${bike.id}`}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-20 aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                      <img
                        src={bike.mainImageUrl}
                        alt={bike.model}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{bike.category === 'AUTOMATIC' ? 'รถออโตเมติก' : 'รถคลาสสิก/เกียร์'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">ปี {bike.year}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            bike.status === 'AVAILABLE'
                              ? 'text-emerald-700 font-semibold'
                              : bike.status === 'PENDING_BOOKING'
                                ? 'text-blue-700 font-semibold'
                                : bike.status === 'RESERVED'
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-500 font-semibold'
                          }
                        >
                          {bike.status === 'AVAILABLE'
                            ? 'พร้อมขาย'
                            : bike.status === 'PENDING_BOOKING'
                              ? 'รอตรวจสอบจอง'
                              : bike.status === 'RESERVED'
                                ? 'ติดจอง'
                                : 'ขายแล้ว'}
                        </span>
                      </div>
                      <h4 className="font-display text-sm sm:text-base font-bold text-navy-900 truncate">
                        {bike.model}
                      </h4>
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        ไมล์ {(Number(bike.mileageKm) || 0).toLocaleString('th-TH')} กม.
                        {bike.plateNumber ? ` · ${bike.plateNumber}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="sm:text-right">
                      <p className="font-mono text-base font-bold text-navy-900 tabular-nums">
                        {formatThb(bike.cashPriceThb)}
                      </p>
                      <p className="text-xs font-mono text-blue-800 tabular-nums">
                        ผ่อนเริ่ม {formatThb(startMonthly)}/ด.
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditMoto(bike)}
                        aria-label={`แก้ไข ${bike.model}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteMotorcycle(bike.id)}
                        aria-label={`ลบ ${bike.model}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* ====================================================================
          SUBTAB 2: INSTALLMENT CONTRACTS & BILLING / PDF HANDOVER
         ==================================================================== */}
      {subTab === 'contracts' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              จัดการสัญญาเช่าซื้อ ติดตามงวดค้างชำระ ออกบิลค่างวด QR PromptPay และพิมพ์สัญญาเช่าซื้อ/ใบส่งมอบรถ PDF
            </p>
            <button
              type="button"
              data-testid="add-contract-btn"
              onClick={() => {
                setContractDraft(makeEmptyContractDraft(motorcycles[0]));
                setErrorMsg(null);
                setContractFormOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{contractFormOpen ? 'ซ่อนฟอร์มสัญญา' : 'สร้างสัญญาเช่าซื้อใหม่'}</span>
            </button>
          </div>

          {contractFormOpen && (
            <form
              onSubmit={handleContractSubmit}
              data-testid="moto-contract-form"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              noValidate
            >
              <h3 className="font-display text-base font-semibold text-navy-900 border-b border-slate-100 pb-3">
                {convertingBookingNo
                  ? `บันทึกสัญญาเช่าซื้อ (แปลงจากคำขอจอง ${convertingBookingNo})`
                  : 'บันทึกสัญญาเช่าซื้อรถมอเตอร์ไซค์ใหม่'}
              </h3>

              {convertingBookingNo && (
                <div
                  data-testid="converting-booking-banner"
                  className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-blue-900"
                >
                  <span>
                    ดึงข้อมูลผู้ซื้อและแผนผ่อนจากคำขอจอง <strong>{convertingBookingNo}</strong> แล้ว — เมื่อกดบันทึก ระบบจะเปลี่ยนสถานะรถเป็น <strong>ขายแล้ว</strong> อัตโนมัติ
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setConvertingBookingId(null);
                      setConvertingBookingNo(null);
                    }}
                    className="text-blue-800 font-semibold underline shrink-0"
                  >
                    ล้างการผูก
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="hp-bike-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เลือกรถจากสต็อก (ดึงราคาอัตโนมัติ)
                  </label>
                  <select
                    id="hp-bike-select"
                    value={contractDraft.motorcycleId}
                    onChange={(e) => handleSelectBikeForContract(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    <option value="">-- กำหนดรุ่นรถเอง --</option>
                    {motorcycles.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.model} (ปี {b.year}) — {formatThb(b.cashPriceThb)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="hp-buyer-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ชื่อ-นามสกุลผู้เช่าซื้อ *
                  </label>
                  <input
                    id="hp-buyer-name"
                    type="text"
                    required
                    value={contractDraft.buyerName}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, buyerName: e.target.value }))
                    }
                    placeholder="เช่น นายสมชาย ใจดี"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-buyer-phone" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เบอร์โทรศัพท์ *
                  </label>
                  <input
                    id="hp-buyer-phone"
                    type="text"
                    required
                    value={contractDraft.buyerPhone}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, buyerPhone: e.target.value }))
                    }
                    placeholder="08x-xxx-xxxx"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-moto-label" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    รุ่นรถในสัญญา *
                  </label>
                  <input
                    id="hp-moto-label"
                    type="text"
                    required
                    value={contractDraft.motorcycleLabel}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, motorcycleLabel: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-cash" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    ราคาเงินสด (บาท) *
                  </label>
                  <input
                    id="hp-cash"
                    type="number"
                    min={1000}
                    step={500}
                    value={contractDraft.cashPriceThb}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, cashPriceThb: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-down" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เงินดาวน์ (บาท) *
                  </label>
                  <input
                    id="hp-down"
                    type="number"
                    min={0}
                    step={500}
                    value={contractDraft.downPaymentThb}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, downPaymentThb: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="hp-term" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      จำนวนงวด *
                    </label>
                    <select
                      id="hp-term"
                      value={contractDraft.termMonths}
                      onChange={(e) =>
                        setContractDraft((p) => ({
                          ...p,
                          termMonths: Number(e.target.value) as InstallmentTermMonths,
                        }))
                      }
                      className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    >
                      {INSTALLMENT_TERM_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t} งวด
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hp-due-day" className="block text-xs font-semibold text-slate-700 mb-1.5">
                      จ่ายทุกวันที่
                    </label>
                    <input
                      id="hp-due-day"
                      type="number"
                      min={1}
                      max={28}
                      value={contractDraft.dueDay}
                      onChange={(e) =>
                        setContractDraft((p) => ({ ...p, dueDay: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="hp-plate" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เลขทะเบียน
                  </label>
                  <input
                    id="hp-plate"
                    type="text"
                    value={contractDraft.plateNumber || ''}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, plateNumber: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-chassis" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    เลขตัวถัง (VIN)
                  </label>
                  <input
                    id="hp-chassis"
                    type="text"
                    value={contractDraft.chassisNumber || ''}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, chassisNumber: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label htmlFor="hp-start" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    วันที่ทำสัญญา
                  </label>
                  <input
                    id="hp-start"
                    type="date"
                    value={contractDraft.startDate}
                    onChange={(e) =>
                      setContractDraft((p) => ({ ...p, startDate: e.target.value }))
                    }
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              {/* Live Calculated Installment Preview */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">
                  ยอดจัด {formatThb(liveCalc.financedAmountThb)} · ผ่อน {liveCalc.termMonths} งวด (ดอกเบี้ย {liveCalc.monthlyInterestRatePct}%/ด.)
                </span>
                <span className="font-mono text-sm font-bold text-blue-800 tabular-nums">
                  ค่างวด {formatThb(liveCalc.monthlyInstallmentThb)} / เดือน
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setContractFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="save-contract-btn"
                  className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                >
                  บันทึกสัญญาเช่าซื้อ
                </button>
              </div>
            </form>
          )}

          {/* Contracts List */}
          {contracts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
              ยังไม่มีสัญญาเช่าซื้อ กด &quot;สร้างสัญญาเช่าซื้อใหม่&quot; เพื่อบันทึกและออกเอกสาร
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {contracts.map((c) => {
                const isDone = c.status === 'COMPLETED' || c.paidInstallments >= c.termMonths;
                const remaining = computeContractRemainingBalance(c);
                const nextDue = computeNextDueDate(c);

                return (
                  <article
                    key={c.id}
                    data-testid={`owner-contract-row-${c.id}`}
                    className="p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-blue-800">
                            {c.contractNo}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-navy-900">{c.buyerName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{c.buyerPhone}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              isDone
                                ? 'text-emerald-700 font-semibold'
                                : 'text-amber-700 font-semibold'
                            }
                          >
                            {isDone
                              ? 'ปิดสัญญาครบแล้ว'
                              : `งวดถัดไป ${nextDue}`}
                          </span>
                        </div>
                        <h4 className="font-display text-base font-bold text-navy-900 flex items-center gap-2">
                          <Bike className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>{c.motorcycleLabel}</span>
                        </h4>
                        <p className="text-xs font-mono text-slate-600 tabular-nums">
                          ชำระแล้ว {c.paidInstallments}/{c.termMonths} งวด · คงเหลือ{' '}
                          {formatThb(remaining)}
                          {c.plateNumber ? ` · ทะเบียน ${c.plateNumber}` : ''}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-1 shrink-0">
                        <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                          {formatThb(c.monthlyInstallmentThb)}
                          <span className="text-xs font-sans font-normal text-slate-500">/ด.</span>
                        </p>
                        <button
                          type="button"
                          onClick={() => onDeleteContract(c.id)}
                          aria-label={`ลบสัญญา ${c.contractNo}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        data-testid={`contract-invoice-btn-${c.id}`}
                        onClick={() => onOpenInstallmentInvoice(c)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ออกบิลค่างวด (QR)</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`contract-pdf-btn-${c.id}`}
                        onClick={() => onOpenHirePurchaseContract(c)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                      >
                        <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>สัญญาเช่าซื้อ (PDF)</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`contract-copy-portal-btn-${c.id}`}
                        onClick={async () => {
                          const url = buildCustomerPortalUrl(
                            window.location.origin,
                            window.location.pathname,
                            c
                          );
                          await copyTextToClipboard(url);
                          setNotice(
                            `คัดลอกลิงก์เช็กยอดของ ${c.buyerName} (${c.contractNo}) แล้ว ส่งให้ลูกค้าทาง LINE ได้ทันที`
                          );
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
                      >
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>คัดลอกลิงก์เช็กยอดลูกค้า</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`contract-preview-portal-btn-${c.id}`}
                        onClick={() => onPreviewCustomerPortal(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>เปิดหน้าลูกค้า</span>
                      </button>

                      {!isDone && (
                        <button
                          type="button"
                          data-testid={`contract-pay-btn-${c.id}`}
                          onClick={() => setPayingContractId(c.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                        >
                          <ReceiptText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>รับชำระงวดที่ {c.paidInstallments + 1} + สลิป</span>
                        </button>
                      )}
                    </div>

                    {/* Customer Pending Slips Waiting for Owner Approval */}
                    {c.pendingSlips &&
                      c.pendingSlips.filter((s) => s.status === 'PENDING_REVIEW').length > 0 && (
                        <div
                          data-testid={`contract-pending-slips-${c.id}`}
                          className="pt-3 border-t border-amber-200 bg-amber-50/60 -mx-5 px-5 py-3 space-y-2"
                        >
                          <p className="text-xs font-bold text-amber-900">
                            ลูกค้าส่งสลิปใหม่ — รอตรวจสอบสลิป (
                            {c.pendingSlips.filter((s) => s.status === 'PENDING_REVIEW').length}{' '}
                            รายการ)
                          </p>
                          <div className="space-y-2">
                            {c.pendingSlips
                              .filter((s) => s.status === 'PENDING_REVIEW')
                              .map((sub) => (
                                <div
                                  key={sub.id}
                                  className="bg-white border border-amber-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {sub.slipDataUrl && (
                                      <img
                                        src={sub.slipDataUrl}
                                        alt="สลิปลูกค้า"
                                        className="w-10 h-12 object-cover rounded border border-slate-200 shrink-0"
                                      />
                                    )}
                                    <div className="min-w-0">
                                      <p className="font-semibold text-navy-900">
                                        งวดที่ {sub.installmentNo} · ยอด{' '}
                                        <span className="font-mono">
                                          ฿{(Number(sub.amountThb) || 0).toLocaleString('th-TH')}
                                        </span>
                                      </p>
                                      <p className="text-slate-500">
                                        ส่งเมื่อ {sub.submittedAt}
                                        {sub.note ? ` · ${sub.note}` : ''}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    {sub.slipDriveUrl && (
                                      <a
                                        href={sub.slipDriveUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                                      >
                                        เปิดสลิป Drive
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      data-testid={`approve-slip-btn-${sub.id}`}
                                      onClick={() => {
                                        onApprovePendingSlip(c.id, sub.id);
                                        setNotice(
                                          `อนุมัติสลิปงวดที่ ${sub.installmentNo} ของ ${c.buyerName} และออกใบเสร็จ PDF เรียบร้อยแล้ว`
                                        );
                                      }}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors whitespace-nowrap"
                                    >
                                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>อนุมัติสลิป &amp; ออกใบเสร็จ PDF</span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}

                    {/* Payment Receipts History Strip */}
                    {c.paymentRecords && c.paymentRecords.length > 0 && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-[11px] font-semibold text-slate-500">
                          ประวัติใบเสร็จรับเงิน ({c.paymentRecords.length} งวด)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {c.paymentRecords.map((rec) => (
                            <div
                              key={rec.id}
                              className="inline-flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px]"
                            >
                              <span className="font-mono font-semibold text-navy-900">
                                งวด {rec.installmentNo}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono text-slate-600">{rec.paidDate}</span>
                              <button
                                type="button"
                                data-testid={`contract-receipt-btn-${c.id}-${rec.installmentNo}`}
                                onClick={() => onOpenReceipt(c, rec)}
                                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-900"
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>ใบเสร็จ PDF</span>
                              </button>
                              {rec.slipDriveUrl && (
                                <a
                                  href={rec.slipDriveUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-800 hover:underline font-medium"
                                >
                                  สลิป Drive
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {payingContract && (
        <RecordPaymentSlipModal
          contract={payingContract}
          hasDriveSync={Boolean(motoApiUrl && hasSecretKey)}
          onClose={() => setPayingContractId(null)}
          onConfirm={async (input) => {
            const res = await onRecordPaymentWithSlip(payingContract.id, input);
            if (res.ok) {
              setPayingContractId(null);
              setNotice(
                res.slipDriveUrl
                  ? `บันทึกชำระงวดที่ ${payingContract.paidInstallments + 1} และอัปโหลดสลิปขึ้น Google Drive พร้อมออกใบเสร็จ PDF แล้ว`
                  : `บันทึกชำระงวดที่ ${payingContract.paidInstallments + 1} ของ ${payingContract.buyerName} พร้อมออกใบเสร็จ PDF แล้ว`
              );
            }
            return res;
          }}
        />
      )}
      {previewSlip && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewSlip.title}
          data-testid="booking-slip-preview-modal"
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
          onClick={() => setPreviewSlip(null)}
        >
          <div
            className="bg-white rounded-xl max-w-lg w-full overflow-hidden border border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-navy-900 truncate">{previewSlip.title}</p>
              <button
                type="button"
                aria-label="ปิดหน้าต่างดูสลิป"
                onClick={() => setPreviewSlip(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={previewSlip.src}
                alt={previewSlip.title}
                className="max-w-full max-h-[68vh] object-contain rounded-lg border border-slate-200"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
