import { validateLiveStatsEndpoint } from './clientToolsLogic';
import { generateNextBookingNo } from './documentNumberEngine';
import { replaceLegacyDemoDomains } from './hubLogic';

export type MotorcycleCategory = 'AUTOMATIC' | 'CLASSIC_GEAR';
export type MotorcycleStatus = 'AVAILABLE' | 'PENDING_BOOKING' | 'RESERVED' | 'SOLD';
export type MotorcycleFilter =
  | 'ALL'
  | 'AUTOMATIC'
  | 'CLASSIC_GEAR'
  | 'AVAILABLE'
  | 'PENDING_BOOKING'
  | 'RESERVED'
  | 'SOLD';

export type InstallmentTermMonths = 6 | 12 | 18 | 24 | 36;
export const INSTALLMENT_TERM_OPTIONS: InstallmentTermMonths[] = [6, 12, 18, 24, 36];

export interface InspectionCheckItem {
  label: string;
  passed: boolean;
  note?: string;
}

export interface MotorcycleServiceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  mileageKm?: number;
  title: string;
  detail: string;
  technician?: string;
}

export interface MotorcycleItem {
  id: string;
  model: string;
  brand: string;
  year: number;
  category: MotorcycleCategory;
  status: MotorcycleStatus;
  mileageKm: number;
  cashPriceThb: number;
  minDownPaymentThb: number;
  monthlyInterestRatePct: number;
  color: string;
  engineCc: number;
  plateNumber?: string;
  mainImageUrl: string;
  galleryUrls: string[];
  engineSoundUrl?: string;
  inspectionSummary: string;
  inspectionChecklist: InspectionCheckItem[];
  serviceHistory?: MotorcycleServiceRecord[];
  notes?: string;
  isConsignment?: boolean;
  updatedAt: string;
}

export interface MotorcycleDraft {
  model: string;
  brand: string;
  year: number;
  category: MotorcycleCategory;
  status: MotorcycleStatus;
  mileageKm: number;
  cashPriceThb: number;
  minDownPaymentThb: number;
  monthlyInterestRatePct: number;
  color: string;
  engineCc: number;
  plateNumber?: string;
  mainImageUrl: string;
  galleryUrlsText?: string;
  engineSoundUrl?: string;
  inspectionSummary: string;
  notes?: string;
}

export type InstallmentContractStatus = 'ACTIVE' | 'COMPLETED' | 'OVERDUE';

export interface InstallmentPaymentRecord {
  id: string;
  receiptNo: string;
  installmentNo: number;
  paidDate: string; // YYYY-MM-DD
  amountThb: number;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  note?: string;
}

export interface InstallmentScheduleRow {
  installmentNo: number;
  dueDate: string;
  amountThb: number;
  status: 'PAID' | 'NEXT_DUE' | 'UPCOMING';
  paymentRecord?: InstallmentPaymentRecord;
}

export type CustomerSlipReviewStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export interface CustomerSlipSubmission {
  id: string;
  installmentNo: number;
  submittedAt: string; // YYYY-MM-DD
  amountThb: number;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  note?: string;
  status: CustomerSlipReviewStatus;
}

export interface InstallmentContractItem {
  id: string;
  contractNo: string;
  portalToken: string;
  motorcycleId: string;
  motorcycleLabel: string;
  plateNumber?: string;
  chassisNumber?: string;
  buyerName: string;
  buyerPhone: string;
  buyerIdRef?: string;
  buyerAddress?: string;
  cashPriceThb: number;
  downPaymentThb: number;
  termMonths: InstallmentTermMonths;
  monthlyInterestRatePct: number;
  monthlyInstallmentThb: number;
  startDate: string; // YYYY-MM-DD
  dueDay: number; // 1-28
  paidInstallments: number;
  lastPaidDate?: string;
  paymentRecords: InstallmentPaymentRecord[];
  pendingSlips?: CustomerSlipSubmission[];
  inspectionChecklist?: InspectionCheckItem[];
  serviceHistory?: MotorcycleServiceRecord[];
  status: InstallmentContractStatus;
  notes?: string;
}

export interface InstallmentContractDraft {
  motorcycleId: string;
  motorcycleLabel: string;
  plateNumber?: string;
  chassisNumber?: string;
  buyerName: string;
  buyerPhone: string;
  buyerIdRef?: string;
  buyerAddress?: string;
  cashPriceThb: number;
  downPaymentThb: number;
  termMonths: InstallmentTermMonths;
  monthlyInterestRatePct: number;
  startDate: string;
  dueDay: number;
  paidInstallments?: number;
  notes?: string;
}

export interface InstallmentCalculationResult {
  cashPriceThb: number;
  downPaymentThb: number;
  financedAmountThb: number;
  termMonths: InstallmentTermMonths;
  monthlyInterestRatePct: number;
  totalInterestThb: number;
  totalFinancedPayableThb: number;
  monthlyInstallmentThb: number;
  totalOverallPayableThb: number;
}

export interface InstallmentDueAlert {
  contract: InstallmentContractItem;
  nextInstallmentNo: number;
  nextDueDate: string;
  daysUntilDue: number;
  isOverdue: boolean;
  label: string;
}

export type MotorcycleBookingPaymentType = 'CASH' | 'INSTALLMENT';
export type MotorcycleBookingStatus =
  | 'PENDING_VERIFY'
  | 'APPROVED_RESERVED'
  | 'CONVERTED_TO_CONTRACT'
  | 'CANCELLED';

export interface MotorcycleBookingItem {
  id: string;
  bookingNo: string;
  motorcycleId: string;
  motorcycleLabel: string;
  plateNumber?: string;
  cashPriceThb: number;
  paymentType: MotorcycleBookingPaymentType;
  downPaymentThb: number;
  termMonths: InstallmentTermMonths;
  monthlyInterestRatePct: number;
  monthlyInstallmentThb: number;
  depositAmountThb: number;
  customerName: string;
  customerPhone: string;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  notes?: string;
  status: MotorcycleBookingStatus;
  convertedContractNo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MotorcycleBookingDraft {
  motorcycleId: string;
  customerName: string;
  customerPhone: string;
  paymentType: MotorcycleBookingPaymentType;
  downPaymentThb: number;
  termMonths: InstallmentTermMonths;
  depositAmountThb: number;
  slipDataUrl: string;
  slipFileName?: string;
  notes?: string;
}

export interface StoredMotorcycleWorkspace {
  motorcycles: MotorcycleItem[];
  contracts: InstallmentContractItem[];
  bookings: MotorcycleBookingItem[];
  motoApiUrl?: string;
  motoSheetUrl?: string;
  motoSheetName?: string;
}

export interface MotoValidationResult<T> {
  ok: boolean;
  error?: string;
  value?: T;
}

export const MOTORCYCLE_STORAGE_KEY = 'sophonwit_mep_motorcycle_workspace_v1';

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;
const SAFE_AUDIO_DATA_URL_RE =
  /^data:audio\/(mpeg|mp3|wav|ogg|webm|mp4|aac);base64,[A-Za-z0-9+/=\s]+$/i;

export function isSafeMediaUrl(raw?: string, allowAudioData = false): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return !trimmed.includes('..');
  }
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) return true;
  if (allowAudioData && SAFE_AUDIO_DATA_URL_RE.test(trimmed)) return true;
  const httpsCheck = validateLiveStatsEndpoint(trimmed);
  return httpsCheck.ok && Boolean(httpsCheck.value);
}

export function validateMotoApiUrl(rawUrl: string): MotoValidationResult<string> {
  const res = validateLiveStatsEndpoint(rawUrl);
  if (!res.ok) {
    return {
      ok: false,
      error: res.error || 'กรุณาระบุ Web App URL แบบ https:// ที่ถูกต้อง',
    };
  }
  return { ok: true, value: res.value || '' };
}

export function sanitizeGoogleSheetUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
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
    return undefined;
  }
  return undefined;
}

export function sanitizeSheetDisplayName(rawName?: string): string | undefined {
  if (!rawName || typeof rawName !== 'string') return undefined;
  const clean = rawName.replace(/\s+/g, ' ').trim().slice(0, 80);
  return clean || undefined;
}

export function generatePortalToken(byteLength = 12): string {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const bytes = new Uint8Array(byteLength);
      globalThis.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // fallback below
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2).padEnd(16, 'a')}`.slice(
    0,
    byteLength * 2
  );
}

function constantTimeEquals(a: string, b: string): boolean {
  if (!a || !b) return false;
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    diff |= a.charCodeAt(i % a.length) ^ b.charCodeAt(i % b.length);
  }
  return diff === 0;
}

export function maskPhoneForPortal(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length < 7) return '***-****';
  return `${digits.slice(0, 3)}-xxx-${digits.slice(-4)}`;
}

export function buildCustomerPortalUrl(
  origin: string,
  pathname: string,
  contract: Pick<InstallmentContractItem, 'contractNo' | 'portalToken'>
): string {
  const cleanOrigin = origin.replace(/\/$/, '');
  const cleanPath = pathname || '/';
  return `${cleanOrigin}${cleanPath}?portal=${encodeURIComponent(
    contract.contractNo
  )}&token=${encodeURIComponent(contract.portalToken)}`;
}

export function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function extractIdLast4(raw?: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

export function findContractByPortalCredentials(
  contracts: InstallmentContractItem[],
  contractNo: string,
  token: string
): InstallmentContractItem | null {
  const cleanNo = contractNo.trim().toUpperCase();
  const cleanToken = token.trim();
  if (!cleanNo || cleanToken.length < 8) return null;
  for (const c of contracts) {
    if (
      c.contractNo.trim().toUpperCase() === cleanNo &&
      constantTimeEquals(c.portalToken, cleanToken)
    ) {
      return c;
    }
  }
  return null;
}

/**
 * Authenticates a customer using normalized phone number + last 4 digits of national ID
 * (optionally constrained to a specific contractNo if opened via ?contract=HP-...).
 * Uses constant-time string comparison to prevent timing leaks and returns ONLY the matching contract.
 */
export function findContractByPhoneAndIdLast4(
  contracts: InstallmentContractItem[],
  phoneInput: string,
  idLast4Input: string,
  optionalContractNo?: string
): InstallmentContractItem | null {
  const cleanPhone = normalizePhoneDigits(phoneInput);
  const cleanLast4 = normalizePhoneDigits(idLast4Input);
  const cleanContractNo = optionalContractNo ? optionalContractNo.trim().toUpperCase() : '';
  if (cleanPhone.length < 9 || cleanLast4.length !== 4) return null;

  for (const c of contracts) {
    if (cleanContractNo && c.contractNo.trim().toUpperCase() !== cleanContractNo) {
      continue;
    }
    const storedPhone = normalizePhoneDigits(c.buyerPhone);
    const storedLast4 = extractIdLast4(c.buyerIdRef);
    if (
      storedPhone.length >= 9 &&
      storedLast4.length === 4 &&
      constantTimeEquals(storedPhone, cleanPhone) &&
      constantTimeEquals(storedLast4, cleanLast4)
    ) {
      return c;
    }
  }
  return null;
}

export function getDefaultVehicleServiceHistory(
  startDate: string,
  mileageKm = 8500
): MotorcycleServiceRecord[] {
  return [
    {
      id: 'svc-pdi-1',
      date: startDate,
      mileageKm,
      title: 'ตรวจเช็กสภาพ 5 ระบบและเก็บงานก่อนส่งมอบ (PDI)',
      detail:
        'ตรวจวัดแรงดันไฟชาร์จและแบตเตอรี่ 14.2V, ไล่เช็กสายไฟส่องสว่าง/ไฟเลี้ยวครบทุกจุด, ทดสอบระบบเบรกหน้า-หลัง และศูนย์ถ่วงล้อ',
      technician: 'ช่างโสภณวิชญ์ สุขสวัสดิ์',
    },
    {
      id: 'svc-pdi-2',
      date: startDate,
      mileageKm,
      title: 'เปลี่ยนถ่ายน้ำมันเครื่องสังเคราะห์ 100% และเฟืองท้าย',
      detail:
        'ถ่ายน้ำมันเครื่องใหม่พร้อมกรองอากาศ ล้างทำความสะอาดชุดข้าง CVT และตั้งระยะฟรีเบรกพร้อมใช้งานทันที',
      technician: 'ช่างโสภณวิชญ์ สุขสวัสดิ์',
    },
  ];
}

export function calculateInstallmentPlan(input: {
  cashPriceThb: number;
  downPaymentThb: number;
  termMonths: InstallmentTermMonths;
  monthlyInterestRatePct: number;
}): InstallmentCalculationResult {
  const cashPrice = Number.isFinite(input.cashPriceThb)
    ? Math.max(0, Math.round(input.cashPriceThb))
    : 0;
  const downPayment = Number.isFinite(input.downPaymentThb)
    ? Math.min(cashPrice, Math.max(0, Math.round(input.downPaymentThb)))
    : 0;
  const termMonths: InstallmentTermMonths = INSTALLMENT_TERM_OPTIONS.includes(
    input.termMonths
  )
    ? input.termMonths
    : 24;
  const rate = Number.isFinite(input.monthlyInterestRatePct)
    ? Math.max(0, Math.min(10, input.monthlyInterestRatePct))
    : 1.59;

  const financedAmount = Math.max(0, cashPrice - downPayment);
  const totalInterest = Math.round(financedAmount * (rate / 100) * termMonths);
  const totalFinancedPayable = financedAmount + totalInterest;
  const monthlyInstallment =
    financedAmount === 0 ? 0 : Math.ceil(totalFinancedPayable / termMonths);
  const totalOverallPayable = downPayment + monthlyInstallment * termMonths;

  return {
    cashPriceThb: cashPrice,
    downPaymentThb: downPayment,
    financedAmountThb: financedAmount,
    termMonths,
    monthlyInterestRatePct: rate,
    totalInterestThb: totalInterest,
    totalFinancedPayableThb: totalFinancedPayable,
    monthlyInstallmentThb: monthlyInstallment,
    totalOverallPayableThb: totalOverallPayable,
  };
}

export function computeStartingMonthlyInstallment(bike: MotorcycleItem): number {
  return calculateInstallmentPlan({
    cashPriceThb: bike.cashPriceThb,
    downPaymentThb: bike.minDownPaymentThb,
    termMonths: 36,
    monthlyInterestRatePct: bike.monthlyInterestRatePct,
  }).monthlyInstallmentThb;
}

export function filterMotorcycles(
  bikes: MotorcycleItem[],
  filter: MotorcycleFilter
): MotorcycleItem[] {
  if (filter === 'ALL') return bikes;
  if (filter === 'AUTOMATIC' || filter === 'CLASSIC_GEAR') {
    return bikes.filter((b) => b.category === filter);
  }
  return bikes.filter((b) => b.status === filter);
}

export function buildMotorcycleLineBookingMessage(
  bike: MotorcycleItem,
  plan: InstallmentCalculationResult
): string {
  return [
    `สนใจจอง / สอบถามรถมอเตอร์ไซค์: ${bike.model} (ปี ${bike.year})`,
    `เลขไมล์: ${(Number(bike.mileageKm) || 0).toLocaleString('th-TH')} กม. · สี${bike.color}`,
    `ราคาเงินสด: ฿${(Number(plan.cashPriceThb) || 0).toLocaleString('th-TH')}`,
    `แผนผ่อนที่คำนวณไว้: ดาวน์ ฿${(Number(plan.downPaymentThb) || 0).toLocaleString('th-TH')} · ผ่อน ${plan.termMonths} งวด`,
    `ค่างวดประมาณ: ฿${(Number(plan.monthlyInstallmentThb) || 0).toLocaleString('th-TH')} / เดือน (ดอกเบี้ย ${plan.monthlyInterestRatePct}%/เดือน)`,
    `รบกวนแจ้งนัดดูรถหรือเงื่อนไขการจองครับ`,
  ].join('\n');
}

export function getDefaultInspectionChecklist(): InspectionCheckItem[] {
  return [
    { label: 'ระบบไฟหน้า-ไฟท้าย-ไฟเลี้ยว-แบตเตอรี่', passed: true, note: 'วัดแรงดันชาร์จและไฟส่องสว่างปกติ' },
    { label: 'เครื่องยนต์เดินเบาและกำลังอัด', passed: true, note: 'เสียงเงียบ เดินเบานิ่ง ไม่ควันขาว' },
    { label: 'ระบบเบรกหน้า-หลัง และผ้าเบรก', passed: true, note: 'เปลี่ยนถ่ายน้ำมันเบรกและเช็กระยะฟรีแล้ว' },
    { label: 'โช้คอัพ ลูกปืนคอ และดอกยางหน้า-หลัง', passed: true, note: 'ไม่มีซึม ศูนย์ตรง ยางพร้อมใช้งาน' },
    { label: 'เปลี่ยนถ่ายน้ำมันเครื่องและไส้กรอง', passed: true, note: 'เซอร์วิสใหม่ก่อนส่งมอบ' },
    { label: 'เล่มทะเบียนเขียว ภาษี และ พ.ร.บ.', passed: true, note: 'เอกสารโอนครบ ถูกต้องตามกฎหมาย' },
  ];
}

function getIsoOffsetDays(offsetDays: number, baseDate: Date = new Date()): string {
  const d = new Date(baseDate.getTime());
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayIsoDateMoto(): string {
  return getIsoOffsetDays(0);
}

export const INITIAL_MOTORCYCLES: MotorcycleItem[] = [
  {
    id: 'moto-pcx160-2023',
    model: 'Honda PCX 160 ABS',
    brand: 'Honda',
    year: 2023,
    category: 'AUTOMATIC',
    status: 'AVAILABLE',
    mileageKm: 8450,
    cashPriceThb: 72500,
    minDownPaymentThb: 7500,
    monthlyInterestRatePct: 1.59,
    color: 'ขาวมุก (Pearl White)',
    engineCc: 157,
    plateNumber: '5ขก 4821 กทม.',
    mainImageUrl: '/src/assets/images/moto_pcx_160_white_1796385843318.jpg',
    galleryUrls: [
      '/src/assets/images/moto_pcx_160_white_1796385843318.jpg',
      '/src/assets/images/moto_nmax_155_black_1796385845138.jpg',
    ],
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
    inspectionChecklist: getDefaultInspectionChecklist(),
    notes: 'รถบ้านมือเดียว กุญแจ Smart Key 2 ดอก เก็บงานสายไฟและเซอร์วิสชามข้างเรียบร้อย',
    updatedAt: getTodayIsoDateMoto(),
  },
  {
    id: 'moto-vespa-sprint-2022',
    model: 'Vespa Sprint 150 i-Get ABS',
    brand: 'Vespa',
    year: 2022,
    category: 'AUTOMATIC',
    status: 'AVAILABLE',
    mileageKm: 11200,
    cashPriceThb: 98000,
    minDownPaymentThb: 12000,
    monthlyInterestRatePct: 1.49,
    color: 'เทาด้าน (Matte Titanium Grey)',
    engineCc: 155,
    plateNumber: '4ขต 9012 กทม.',
    mainImageUrl: '/src/assets/images/moto_vespa_sprint_grey_1796385843587.jpg',
    galleryUrls: [
      '/src/assets/images/moto_vespa_sprint_grey_1796385843587.jpg',
    ],
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
    inspectionChecklist: getDefaultInspectionChecklist(),
    notes: 'เบาะหนังน้ำตาลแท้ ตรวจวัดระบบชาร์จไฟและเปลี่ยนแบตเตอรี่ลูกใหม่พร้อมใช้งาน',
    updatedAt: getTodayIsoDateMoto(),
  },
  {
    id: 'moto-nmax155-2023',
    model: 'Yamaha NMAX 155 Connected',
    brand: 'Yamaha',
    year: 2023,
    category: 'AUTOMATIC',
    status: 'RESERVED',
    mileageKm: 6900,
    cashPriceThb: 76900,
    minDownPaymentThb: 8900,
    monthlyInterestRatePct: 1.59,
    color: 'ดำด้านล้อทอง (Matte Charcoal)',
    engineCc: 155,
    plateNumber: '6ขพ 3315 กทม.',
    mainImageUrl: '/src/assets/images/moto_nmax_155_black_1796385845138.jpg',
    galleryUrls: [
      '/src/assets/images/moto_nmax_155_black_1796385845138.jpg',
    ],
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
    inspectionChecklist: getDefaultInspectionChecklist(),
    notes: 'ติดจองมัดจำแล้ว · ตรวจเช็กระบบ ABS และโช้คหลังซับแทงค์สมบูรณ์',
    updatedAt: getTodayIsoDateMoto(),
  },
  {
    id: 'moto-ct125-2022',
    model: 'Honda CT125 Hunter Cub',
    brand: 'Honda',
    year: 2022,
    category: 'CLASSIC_GEAR',
    status: 'AVAILABLE',
    mileageKm: 5300,
    cashPriceThb: 79500,
    minDownPaymentThb: 9500,
    monthlyInterestRatePct: 1.55,
    color: 'แดงคลาสสิก (Glowing Red)',
    engineCc: 125,
    plateNumber: '3ขม 7740 กทม.',
    mainImageUrl: '/src/assets/images/moto_ct125_classic_red_1796385845384.jpg',
    galleryUrls: [
      '/src/assets/images/moto_ct125_classic_red_1796385845384.jpg',
    ],
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
    inspectionChecklist: getDefaultInspectionChecklist(),
    notes: 'เกียร์วน 4 สปีด ประหยัดน้ำมัน ท่อยกเดิมโรงงาน เก็บงานระบบไฟและตั้งโซ่สเตอร์แล้ว',
    updatedAt: getTodayIsoDateMoto(),
  },
  {
    id: 'moto-sr400-2020',
    model: 'Yamaha SR400 FI Classic',
    brand: 'Yamaha',
    year: 2020,
    category: 'CLASSIC_GEAR',
    status: 'AVAILABLE',
    mileageKm: 14800,
    cashPriceThb: 229000,
    minDownPaymentThb: 39000,
    monthlyInterestRatePct: 1.39,
    color: 'เงินขัดด้าน (Brushed Silver)',
    engineCc: 399,
    plateNumber: '2ขร 4008 กทม.',
    mainImageUrl: '/src/assets/images/moto_sr400_classic_silver_1796385846760.jpg',
    galleryUrls: [
      '/src/assets/images/moto_sr400_classic_silver_1796385846760.jpg',
    ],
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
    inspectionChecklist: getDefaultInspectionChecklist(),
    notes: 'หัวฉีดแท้ศูนย์ สตาร์ทเท้าทีเดียวติด โครเมียมใส เช็กวาล์วและชุดสายไฟใหม่ทั้งหมด',
    updatedAt: getTodayIsoDateMoto(),
  },
];

function createInitialSampleContracts(): InstallmentContractItem[] {
  const now = new Date();
  // Contract 1: Due in 3 days so Owner Installment Alert shows immediately
  const dueSoon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3);
  const start1 = new Date(dueSoon.getFullYear(), dueSoon.getMonth() - 3, dueSoon.getDate());
  const start1Iso = `${start1.getFullYear()}-${String(start1.getMonth() + 1).padStart(2, '0')}-${String(
    Math.min(28, start1.getDate())
  ).padStart(2, '0')}`;
  const dueDay1 = Math.min(28, dueSoon.getDate());
  const calc1 = calculateInstallmentPlan({
    cashPriceThb: 76900,
    downPaymentThb: 12900,
    termMonths: 24,
    monthlyInterestRatePct: 1.59,
  });

  // Contract 2: Active contract due later in the cycle
  const dueLater = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 18);
  const start2 = new Date(dueLater.getFullYear(), dueLater.getMonth() - 2, dueLater.getDate());
  const start2Iso = `${start2.getFullYear()}-${String(start2.getMonth() + 1).padStart(2, '0')}-${String(
    Math.min(28, start2.getDate())
  ).padStart(2, '0')}`;
  const dueDay2 = Math.min(28, dueLater.getDate());
  const calc2 = calculateInstallmentPlan({
    cashPriceThb: 72500,
    downPaymentThb: 12500,
    termMonths: 18,
    monthlyInterestRatePct: 1.59,
  });

  return [
    {
      id: 'hp-2026-001',
      contractNo: 'HP-2026-001',
      portalToken: 'a7f3c9d2e81b40f692c1ab54',
      motorcycleId: 'moto-nmax155-2023',
      motorcycleLabel: 'Yamaha NMAX 155 Connected (ปี 2023)',
      plateNumber: '6ขพ 3315 กทม.',
      chassisNumber: 'MH3SG5620PK019284',
      buyerName: 'คุณกิตติพงษ์ รัตนกุล',
      buyerPhone: '089-412-5580',
      buyerIdRef: 'xxxx-9421',
      buyerAddress: 'แขวงลาดพร้าว เขตลาดพร้าว กรุงเทพมหานคร',
      cashPriceThb: 76900,
      downPaymentThb: 12900,
      termMonths: 24,
      monthlyInterestRatePct: 1.59,
      monthlyInstallmentThb: calc1.monthlyInstallmentThb,
      startDate: start1Iso,
      dueDay: dueDay1,
      paidInstallments: 2,
      lastPaidDate: getIsoOffsetDays(-27, now),
      paymentRecords: [
        {
          id: 'rcp-hp-2026-001-1',
          receiptNo: 'RCP-HP26001-01',
          installmentNo: 1,
          paidDate: getIsoOffsetDays(-57, now),
          amountThb: calc1.monthlyInstallmentThb,
          note: 'โอนผ่านพร้อมเพย์ ตรงเวลา',
        },
        {
          id: 'rcp-hp-2026-001-2',
          receiptNo: 'RCP-HP26001-02',
          installmentNo: 2,
          paidDate: getIsoOffsetDays(-27, now),
          amountThb: calc1.monthlyInstallmentThb,
          note: 'โอนผ่านพร้อมเพย์ ส่งสลิปทาง LINE',
        },
      ],
      pendingSlips: [],
      inspectionChecklist: getDefaultInspectionChecklist(),
      serviceHistory: getDefaultVehicleServiceHistory(start1Iso, 6900),
      status: 'ACTIVE',
      notes: 'ชำระตรงเวลา ส่งสลิปผ่าน LINE ทุกงวด',
    },
    {
      id: 'hp-2026-002',
      contractNo: 'HP-2026-002',
      portalToken: 'b4e91f8c27a560d341fe88c2',
      motorcycleId: 'moto-pcx160-2023',
      motorcycleLabel: 'Honda PCX 160 ABS (ปี 2023)',
      plateNumber: '5ขก 4821 กทม.',
      chassisNumber: 'MLHKF4700P5081120',
      buyerName: 'คุณนภัสสร วงศ์เจริญ',
      buyerPhone: '092-670-1143',
      buyerIdRef: 'xxxx-3087',
      buyerAddress: 'อำเภอเมืองนนทบุรี จังหวัดนนทบุรี',
      cashPriceThb: 72500,
      downPaymentThb: 12500,
      termMonths: 18,
      monthlyInterestRatePct: 1.59,
      monthlyInstallmentThb: calc2.monthlyInstallmentThb,
      startDate: start2Iso,
      dueDay: dueDay2,
      paidInstallments: 1,
      lastPaidDate: getIsoOffsetDays(-12, now),
      paymentRecords: [
        {
          id: 'rcp-hp-2026-002-1',
          receiptNo: 'RCP-HP26002-01',
          installmentNo: 1,
          paidDate: getIsoOffsetDays(-12, now),
          amountThb: calc2.monthlyInstallmentThb,
          note: 'โอนพร้อมเพย์งวดแรกเรียบร้อย',
        },
      ],
      pendingSlips: [],
      inspectionChecklist: getDefaultInspectionChecklist(),
      serviceHistory: getDefaultVehicleServiceHistory(start2Iso, 8400),
      status: 'ACTIVE',
      notes: 'รับเล่มสำเนาและตรวจรับรถครบถ้วน',
    },
  ];
}

export function getDefaultMotorcycleWorkspace(): StoredMotorcycleWorkspace {
  return {
    motorcycles: INITIAL_MOTORCYCLES,
    contracts: createInitialSampleContracts(),
    bookings: [],
    motoApiUrl: undefined,
    motoSheetUrl: undefined,
    motoSheetName: undefined,
  };
}

export function parseStoredMotorcycleWorkspace(
  raw: string | null
): StoredMotorcycleWorkspace {
  const fallback = getDefaultMotorcycleWorkspace();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredMotorcycleWorkspace>;
    const merged = { ...fallback, ...parsed };
    const motorcycles =
      Array.isArray(merged.motorcycles)
        ? merged.motorcycles
            .filter((b) => b && typeof b.id === 'string' && typeof b.model === 'string')
            .map((b) => ({
              ...b,
              mainImageUrl: isSafeMediaUrl(b.mainImageUrl)
                ? b.mainImageUrl
                : fallback.motorcycles[0].mainImageUrl,
              galleryUrls: Array.isArray(b.galleryUrls)
                ? b.galleryUrls.filter((u) => isSafeMediaUrl(u))
                : [b.mainImageUrl].filter((u) => isSafeMediaUrl(u)),
              engineSoundUrl:
                b.engineSoundUrl && isSafeMediaUrl(b.engineSoundUrl, true)
                  ? b.engineSoundUrl
                  : undefined,
              inspectionChecklist:
                Array.isArray(b.inspectionChecklist) && b.inspectionChecklist.length > 0
                  ? b.inspectionChecklist
                  : getDefaultInspectionChecklist(),
            }))
        : fallback.motorcycles;

    const contracts =     Array.isArray(merged.contracts)
      ? merged.contracts
          .filter(
            (c) => c && typeof c.id === 'string' && typeof c.buyerName === 'string'
          )
          .map((c) => ({
            ...c,
            portalToken:
              typeof c.portalToken === 'string' && c.portalToken.length >= 8
                ? c.portalToken
                : generatePortalToken(),
            paymentRecords: Array.isArray(c.paymentRecords)
              ? c.paymentRecords
                  .filter((r) => r && typeof r.receiptNo === 'string')
                  .map((r) => ({
                    ...r,
                    slipDataUrl:
                      r.slipDataUrl && isSafeMediaUrl(r.slipDataUrl)
                        ? r.slipDataUrl
                        : undefined,
                    slipDriveUrl:
                      r.slipDriveUrl && validateMotoApiUrl(r.slipDriveUrl).ok
                        ? r.slipDriveUrl
                        : undefined,
                  }))
              : [],
            pendingSlips: Array.isArray(c.pendingSlips)
              ? c.pendingSlips
                  .filter((s) => s && typeof s.id === 'string')
                  .map((s) => ({
                    ...s,
                    slipDataUrl:
                      s.slipDataUrl && isSafeMediaUrl(s.slipDataUrl)
                        ? s.slipDataUrl
                        : undefined,
                    slipDriveUrl:
                      s.slipDriveUrl && validateMotoApiUrl(s.slipDriveUrl).ok
                        ? s.slipDriveUrl
                        : undefined,
                  }))
              : [],
            inspectionChecklist:
              Array.isArray(c.inspectionChecklist) && c.inspectionChecklist.length > 0
                ? c.inspectionChecklist
                : getDefaultInspectionChecklist(),
            serviceHistory:
              Array.isArray(c.serviceHistory) && c.serviceHistory.length > 0
                ? c.serviceHistory
                : getDefaultVehicleServiceHistory(c.startDate || getTodayIsoDateMoto()),
          }))
      : fallback.contracts;

    const repairedApiUrl =
      typeof merged.motoApiUrl === 'string'
        ? replaceLegacyDemoDomains(merged.motoApiUrl)
        : undefined;
    const validUrl =
      repairedApiUrl && validateMotoApiUrl(repairedApiUrl).ok
        ? validateMotoApiUrl(repairedApiUrl).value || undefined
        : undefined;

    const bookings: MotorcycleBookingItem[] = Array.isArray(merged.bookings)
      ? merged.bookings
          .filter(
            (bk) =>
              bk &&
              typeof bk.id === 'string' &&
              typeof bk.motorcycleId === 'string' &&
              typeof bk.customerName === 'string'
          )
          .map((bk) => ({
            ...bk,
            paymentType: bk.paymentType === 'CASH' ? 'CASH' : 'INSTALLMENT',
            status:
              bk.status === 'APPROVED_RESERVED' ||
              bk.status === 'CONVERTED_TO_CONTRACT' ||
              bk.status === 'CANCELLED'
                ? bk.status
                : 'PENDING_VERIFY',
            slipDataUrl:
              bk.slipDataUrl && isSafeMediaUrl(bk.slipDataUrl) ? bk.slipDataUrl : undefined,
            slipDriveUrl:
              bk.slipDriveUrl && validateMotoApiUrl(bk.slipDriveUrl).ok
                ? bk.slipDriveUrl
                : undefined,
          }))
      : [];

    return {
      motorcycles,
      contracts,
      bookings,
      motoApiUrl: validUrl,
      motoSheetUrl: sanitizeGoogleSheetUrl(merged.motoSheetUrl),
      motoSheetName: sanitizeSheetDisplayName(merged.motoSheetName),
    };
  } catch {
    return fallback;
  }
}

export function validateMotorcycleDraft(
  draft: MotorcycleDraft
): MotoValidationResult<Omit<MotorcycleItem, 'id'>> {
  const model = draft.model.trim();
  const brand = draft.brand.trim() || model.split(/\s+/)[0] || 'Motorcycle';
  const color = draft.color.trim() || 'เดิมโรงงาน';
  const year = Math.round(Number(draft.year));
  const mileageKm = Math.round(Number(draft.mileageKm));
  const cashPriceThb = Math.round(Number(draft.cashPriceThb));
  const minDownPaymentThb = Math.round(Number(draft.minDownPaymentThb));
  const monthlyInterestRatePct = Number(draft.monthlyInterestRatePct);
  const engineCc = Math.round(Number(draft.engineCc)) || 125;

  if (model.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อรุ่นรถมอเตอร์ไซค์' };
  }
  if (!Number.isFinite(year) || year < 1980 || year > 2035) {
    return { ok: false, error: 'กรุณาระบุปี ค.ศ. ให้ถูกต้อง (เช่น 2023)' };
  }
  if (!Number.isFinite(mileageKm) || mileageKm < 0) {
    return { ok: false, error: 'เลขไมล์ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' };
  }
  if (!Number.isFinite(cashPriceThb) || cashPriceThb <= 0) {
    return { ok: false, error: 'กรุณาระบุราคาเงินสดมากกว่า 0 บาท' };
  }
  if (
    !Number.isFinite(minDownPaymentThb) ||
    minDownPaymentThb < 0 ||
    minDownPaymentThb >= cashPriceThb
  ) {
    return { ok: false, error: 'เงินดาวน์เริ่มต้นต้องน้อยกว่าราคาเงินสด' };
  }
  if (
    !Number.isFinite(monthlyInterestRatePct) ||
    monthlyInterestRatePct < 0 ||
    monthlyInterestRatePct > 10
  ) {
    return { ok: false, error: 'อัตราดอกเบี้ยต่อเดือนต้องอยู่ระหว่าง 0% – 10%' };
  }

  const mainImageUrl = draft.mainImageUrl.trim();
  if (!isSafeMediaUrl(mainImageUrl)) {
    return {
      ok: false,
      error: 'รูปหลักต้องเป็นรูปอัปโหลด หรือลิงก์ https:// ที่ถูกต้องเท่านั้น',
    };
  }

  const extraGallery = (draft.galleryUrlsText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && isSafeMediaUrl(line));
  const galleryUrls = Array.from(new Set([mainImageUrl, ...extraGallery]));

  const engineSoundUrl = draft.engineSoundUrl?.trim();
  if (engineSoundUrl && !isSafeMediaUrl(engineSoundUrl, true)) {
    return {
      ok: false,
      error: 'ลิงก์คลิปเสียงเครื่องยนต์ต้องเป็น https:// หรือไฟล์เสียงที่ปลอดภัย',
    };
  }

  return {
    ok: true,
    value: {
      model,
      brand,
      year,
      category: draft.category,
      status: draft.status,
      mileageKm,
      cashPriceThb,
      minDownPaymentThb,
      monthlyInterestRatePct,
      color,
      engineCc,
      plateNumber: draft.plateNumber?.trim() || undefined,
      mainImageUrl,
      galleryUrls,
      engineSoundUrl: engineSoundUrl || undefined,
      inspectionSummary:
        draft.inspectionSummary.trim() || 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
      inspectionChecklist: getDefaultInspectionChecklist(),
      notes: draft.notes?.trim() || undefined,
      updatedAt: getTodayIsoDateMoto(),
    },
  };
}

export function addMotorcycleItem(
  list: MotorcycleItem[],
  draft: MotorcycleDraft,
  idGen: () => string = () => `moto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): MotoValidationResult<MotorcycleItem[]> {
  const valid = validateMotorcycleDraft(draft);
  if (!valid.ok || !valid.value) return { ok: false, error: valid.error };
  return {
    ok: true,
    value: [{ id: idGen(), ...valid.value }, ...list],
  };
}

export function updateMotorcycleItem(
  list: MotorcycleItem[],
  id: string,
  draft: MotorcycleDraft
): MotoValidationResult<MotorcycleItem[]> {
  const valid = validateMotorcycleDraft(draft);
  if (!valid.ok || !valid.value) return { ok: false, error: valid.error };
  if (!list.some((b) => b.id === id)) {
    return { ok: false, error: 'ไม่พบข้อมูลรถที่ต้องการแก้ไข' };
  }
  return {
    ok: true,
    value: list.map((b) =>
      b.id === id
        ? {
            ...b,
            ...valid.value!,
            inspectionChecklist: b.inspectionChecklist,
          }
        : b
    ),
  };
}

export function removeMotorcycleItem(
  list: MotorcycleItem[],
  id: string
): MotorcycleItem[] {
  return list.filter((b) => b.id !== id);
}

export function addInstallmentContract(
  list: InstallmentContractItem[],
  draft: InstallmentContractDraft,
  idGen: () => string = () => `hp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`
): MotoValidationResult<InstallmentContractItem[]> {
  const buyerName = draft.buyerName.trim();
  const buyerPhone = draft.buyerPhone.trim();
  const motorcycleLabel = draft.motorcycleLabel.trim();

  if (buyerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุลผู้เช่าซื้อ' };
  }
  if (buyerPhone.replace(/[^\d]/g, '').length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ผู้เช่าซื้อให้ครบถ้วน' };
  }
  if (motorcycleLabel.length < 2) {
    return { ok: false, error: 'กรุณาระบุรุ่นรถมอเตอร์ไซค์' };
  }
  if (!Number.isFinite(draft.cashPriceThb) || draft.cashPriceThb <= 0) {
    return { ok: false, error: 'กรุณาระบุราคารถมากกว่า 0 บาท' };
  }
  if (
    !Number.isFinite(draft.downPaymentThb) ||
    draft.downPaymentThb < 0 ||
    draft.downPaymentThb >= draft.cashPriceThb
  ) {
    return { ok: false, error: 'เงินดาวน์ต้องน้อยกว่าราคารถ' };
  }

  const calc = calculateInstallmentPlan({
    cashPriceThb: draft.cashPriceThb,
    downPaymentThb: draft.downPaymentThb,
    termMonths: draft.termMonths,
    monthlyInterestRatePct: draft.monthlyInterestRatePct,
  });

  const dueDay = Math.min(28, Math.max(1, Math.round(Number(draft.dueDay) || 5)));
  const paidInstallments = Math.min(
    calc.termMonths,
    Math.max(0, Math.round(Number(draft.paidInstallments) || 0))
  );

  const yearStr = (draft.startDate || getTodayIsoDateMoto()).slice(0, 4);
  const seq = String(list.length + 1).padStart(3, '0');
  const nextContract: InstallmentContractItem = {
    id: idGen(),
    contractNo: `HP-${yearStr}-${seq}`,
    portalToken: generatePortalToken(),
    motorcycleId: draft.motorcycleId,
    motorcycleLabel,
    plateNumber: draft.plateNumber?.trim() || undefined,
    chassisNumber: draft.chassisNumber?.trim() || undefined,
    buyerName,
    buyerPhone,
    buyerIdRef: draft.buyerIdRef?.trim() || undefined,
    buyerAddress: draft.buyerAddress?.trim() || undefined,
    cashPriceThb: calc.cashPriceThb,
    downPaymentThb: calc.downPaymentThb,
    termMonths: calc.termMonths,
    monthlyInterestRatePct: calc.monthlyInterestRatePct,
    monthlyInstallmentThb: calc.monthlyInstallmentThb,
    startDate: draft.startDate || getTodayIsoDateMoto(),
    dueDay,
    paidInstallments,
    paymentRecords: [],
    status: paidInstallments >= calc.termMonths ? 'COMPLETED' : 'ACTIVE',
    notes: draft.notes?.trim() || undefined,
  };

  return { ok: true, value: [nextContract, ...list] };
}

export interface RecordPaymentSlipInput {
  paidDate?: string;
  amountThb?: number;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  note?: string;
}

export function buildReceiptNo(contractNo: string, installmentNo: number): string {
  const cleanCode = contractNo.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-8) || 'CONTRACT';
  return `RCP-${cleanCode}-${String(installmentNo).padStart(2, '0')}`;
}

export function recordInstallmentPaymentWithReceipt(
  list: InstallmentContractItem[],
  contractId: string,
  input: RecordPaymentSlipInput = {}
): { contracts: InstallmentContractItem[]; createdRecord: InstallmentPaymentRecord | null } {
  let createdRecord: InstallmentPaymentRecord | null = null;
  const paidDate = input.paidDate || getTodayIsoDateMoto();
  const safeSlipDataUrl =
    input.slipDataUrl && isSafeMediaUrl(input.slipDataUrl) ? input.slipDataUrl : undefined;
  const safeSlipDriveUrl =
    input.slipDriveUrl && validateMotoApiUrl(input.slipDriveUrl).ok
      ? input.slipDriveUrl.trim()
      : undefined;

  const contracts = list.map((c) => {
    if (c.id !== contractId) return c;
    if (c.paidInstallments >= c.termMonths) return c;
    const nextPaid = Math.min(c.termMonths, c.paidInstallments + 1);
    const amountThb =
      typeof input.amountThb === 'number' && Number.isFinite(input.amountThb) && input.amountThb > 0
        ? Math.round(input.amountThb)
        : c.monthlyInstallmentThb;
    const record: InstallmentPaymentRecord = {
      id: `rcp-${c.id}-${nextPaid}-${Date.now().toString(36)}`,
      receiptNo: buildReceiptNo(c.contractNo, nextPaid),
      installmentNo: nextPaid,
      paidDate,
      amountThb,
      slipDataUrl: safeSlipDataUrl,
      slipDriveUrl: safeSlipDriveUrl,
      slipFileName: input.slipFileName?.trim() || undefined,
      note: input.note?.trim() || undefined,
    };
    createdRecord = record;
    return {
      ...c,
      paidInstallments: nextPaid,
      lastPaidDate: paidDate,
      paymentRecords: [...(c.paymentRecords || []), record],
      status: nextPaid >= c.termMonths ? ('COMPLETED' as const) : ('ACTIVE' as const),
    };
  });

  return { contracts, createdRecord };
}

export function recordInstallmentPayment(
  list: InstallmentContractItem[],
  contractId: string,
  paidDate: string = getTodayIsoDateMoto()
): InstallmentContractItem[] {
  return recordInstallmentPaymentWithReceipt(list, contractId, { paidDate }).contracts;
}

export function removeInstallmentContract(
  list: InstallmentContractItem[],
  contractId: string
): InstallmentContractItem[] {
  return list.filter((c) => c.id !== contractId);
}

/**
 * Creates a motorcycle booking request directly in-app and immediately locks
 * the motorcycle's status to PENDING_BOOKING ("รอตรวจสอบจอง") to prevent double bookings.
 */
export function createMotorcycleBookingWithLock(
  motorcycles: MotorcycleItem[],
  bookings: MotorcycleBookingItem[],
  draft: MotorcycleBookingDraft
): MotoValidationResult<{
  motorcycles: MotorcycleItem[];
  bookings: MotorcycleBookingItem[];
  createdBooking: MotorcycleBookingItem;
}> {
  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุลผู้จอง (อย่างน้อย 2 ตัวอักษร)' };
  }
  if (normalizePhoneDigits(customerPhone).length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ติดต่อ 9–10 หลักให้ครบถ้วน' };
  }
  if (!draft.slipDataUrl || !isSafeMediaUrl(draft.slipDataUrl)) {
    return { ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินมัดจำจองก่อนยืนยันคำขอ' };
  }

  const targetBike = motorcycles.find((b) => b.id === draft.motorcycleId);
  if (!targetBike) {
    return { ok: false, error: 'ไม่พบข้อมูลรถมอเตอร์ไซค์คันนี้ในระบบ' };
  }
  if (targetBike.status !== 'AVAILABLE') {
    return {
      ok: false,
      error:
        targetBike.status === 'PENDING_BOOKING'
          ? 'รถคันนี้มีลูกค้ารายอื่นยื่นจองและแนบสลิปแล้ว (กำลังรอตรวจสอบจอง)'
          : targetBike.status === 'RESERVED'
            ? 'รถคันนี้ติดจองแล้ว'
            : 'รถคันนี้จำหน่ายออกไปแล้ว',
    };
  }

  const paymentType: MotorcycleBookingPaymentType =
    draft.paymentType === 'CASH' ? 'CASH' : 'INSTALLMENT';
  const calc = calculateInstallmentPlan({
    cashPriceThb: targetBike.cashPriceThb,
    downPaymentThb:
      paymentType === 'CASH'
        ? targetBike.cashPriceThb
        : Math.max(targetBike.minDownPaymentThb, Math.round(Number(draft.downPaymentThb) || 0)),
    termMonths: draft.termMonths,
    monthlyInterestRatePct: targetBike.monthlyInterestRatePct,
  });

  const depositAmountThb = Math.max(0, Math.round(Number(draft.depositAmountThb) || 0));
  const today = getTodayIsoDateMoto();
  const bookingNo = generateNextBookingNo(bookings.map((b) => b.bookingNo));

  const createdBooking: MotorcycleBookingItem = {
    id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    bookingNo,
    motorcycleId: targetBike.id,
    motorcycleLabel: `${targetBike.model} (ปี ${targetBike.year})`,
    plateNumber: targetBike.plateNumber,
    cashPriceThb: targetBike.cashPriceThb,
    paymentType,
    downPaymentThb: paymentType === 'CASH' ? 0 : calc.downPaymentThb,
    termMonths: calc.termMonths,
    monthlyInterestRatePct: targetBike.monthlyInterestRatePct,
    monthlyInstallmentThb: paymentType === 'CASH' ? 0 : calc.monthlyInstallmentThb,
    depositAmountThb,
    customerName,
    customerPhone,
    slipDataUrl: draft.slipDataUrl,
    slipFileName: draft.slipFileName?.trim() || undefined,
    notes: draft.notes?.trim() || undefined,
    status: 'PENDING_VERIFY',
    createdAt: today,
    updatedAt: today,
  };

  const nextMotorcycles = motorcycles.map((b) =>
    b.id === targetBike.id
      ? { ...b, status: 'PENDING_BOOKING' as const, updatedAt: today }
      : b
  );

  return {
    ok: true,
    value: {
      motorcycles: nextMotorcycles,
      bookings: [createdBooking, ...bookings],
      createdBooking,
    },
  };
}

export function approveMotorcycleBooking(
  motorcycles: MotorcycleItem[],
  bookings: MotorcycleBookingItem[],
  bookingId: string
): { motorcycles: MotorcycleItem[]; bookings: MotorcycleBookingItem[] } {
  const target = bookings.find((b) => b.id === bookingId);
  if (!target) return { motorcycles, bookings };
  const today = getTodayIsoDateMoto();
  return {
    motorcycles: motorcycles.map((m) =>
      m.id === target.motorcycleId ? { ...m, status: 'RESERVED' as const, updatedAt: today } : m
    ),
    bookings: bookings.map((b) =>
      b.id === bookingId
        ? { ...b, status: 'APPROVED_RESERVED' as const, updatedAt: today }
        : b
    ),
  };
}

export function cancelMotorcycleBookingAndRestore(
  motorcycles: MotorcycleItem[],
  bookings: MotorcycleBookingItem[],
  bookingId: string
): { motorcycles: MotorcycleItem[]; bookings: MotorcycleBookingItem[] } {
  const target = bookings.find((b) => b.id === bookingId);
  if (!target) return { motorcycles, bookings };
  const today = getTodayIsoDateMoto();
  return {
    motorcycles: motorcycles.map((m) =>
      m.id === target.motorcycleId ? { ...m, status: 'AVAILABLE' as const, updatedAt: today } : m
    ),
    bookings: bookings.map((b) =>
      b.id === bookingId ? { ...b, status: 'CANCELLED' as const, updatedAt: today } : b
    ),
  };
}

export function markMotorcycleBookingConverted(
  motorcycles: MotorcycleItem[],
  bookings: MotorcycleBookingItem[],
  bookingId: string,
  contractNo?: string
): { motorcycles: MotorcycleItem[]; bookings: MotorcycleBookingItem[] } {
  const target = bookings.find((b) => b.id === bookingId);
  if (!target) return { motorcycles, bookings };
  const today = getTodayIsoDateMoto();
  return {
    motorcycles: motorcycles.map((m) =>
      m.id === target.motorcycleId ? { ...m, status: 'SOLD' as const, updatedAt: today } : m
    ),
    bookings: bookings.map((b) =>
      b.id === bookingId
        ? {
            ...b,
            status: 'CONVERTED_TO_CONTRACT' as const,
            convertedContractNo: contractNo || b.convertedContractNo,
            updatedAt: today,
          }
        : b
    ),
  };
}

export function computeNextDueDate(contract: InstallmentContractItem): string {
  const parts = (contract.startDate || getTodayIsoDateMoto()).split('-').map(Number);
  const startY = parts[0] || new Date().getFullYear();
  const startM = (parts[1] || 1) - 1;
  const target = new Date(
    startY,
    startM + contract.paidInstallments + 1,
    Math.min(28, Math.max(1, contract.dueDay || 5))
  );
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(
    target.getDate()
  ).padStart(2, '0')}`;
}

export function computeInstallmentDueAlerts(
  contracts: InstallmentContractItem[],
  today: Date = new Date()
): InstallmentDueAlert[] {
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const alerts: InstallmentDueAlert[] = [];

  for (const contract of contracts) {
    if (contract.status === 'COMPLETED' || contract.paidInstallments >= contract.termMonths) {
      continue;
    }
    const nextDueIso = computeNextDueDate(contract);
    const [y, m, d] = nextDueIso.split('-').map(Number);
    const dueDate = new Date(y, (m || 1) - 1, d || 1);
    const diffDays = Math.round(
      (dueDate.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000)
    );

    if (diffDays <= 7) {
      const isOverdue = diffDays < 0;
      alerts.push({
        contract,
        nextInstallmentNo: contract.paidInstallments + 1,
        nextDueDate: nextDueIso,
        daysUntilDue: diffDays,
        isOverdue,
        label: isOverdue
          ? `เลยกำหนดชำระ ${Math.abs(diffDays)} วัน (ครบกำหนด ${nextDueIso})`
          : diffDays === 0
            ? `ครบกำหนดชำระวันนี้ (${nextDueIso})`
            : `ครบกำหนดในอีก ${diffDays} วัน (${nextDueIso})`,
      });
    }
  }

  return alerts.sort((a, b) => a.daysUntilDue - b.daysUntilDue);
}

export function computeContractRemainingBalance(
  contract: InstallmentContractItem
): number {
  const remainingCount = Math.max(0, contract.termMonths - contract.paidInstallments);
  return remainingCount * contract.monthlyInstallmentThb;
}

export function buildContractSchedule(
  contract: InstallmentContractItem
): InstallmentScheduleRow[] {
  const parts = (contract.startDate || getTodayIsoDateMoto()).split('-').map(Number);
  const startY = parts[0] || new Date().getFullYear();
  const startM = (parts[1] || 1) - 1;
  const dueDay = Math.min(28, Math.max(1, contract.dueDay || 5));
  const recordByNo = new Map<number, InstallmentPaymentRecord>();
  for (const r of contract.paymentRecords || []) {
    recordByNo.set(r.installmentNo, r);
  }

  const rows: InstallmentScheduleRow[] = [];
  for (let i = 1; i <= contract.termMonths; i += 1) {
    const d = new Date(startY, startM + i, dueDay);
    const dueDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    const isPaid = i <= contract.paidInstallments;
    const isNext = i === contract.paidInstallments + 1 && contract.status !== 'COMPLETED';
    rows.push({
      installmentNo: i,
      dueDate,
      amountThb: contract.monthlyInstallmentThb,
      status: isPaid ? 'PAID' : isNext ? 'NEXT_DUE' : 'UPCOMING',
      paymentRecord: recordByNo.get(i),
    });
  }
  return rows;
}

export interface MaAlertSummaryInput {
  clientName: string;
  appName: string;
  maEndDate: string;
  daysRemaining: number;
  renewalFeeThb: number;
}

export function buildDailyLineAlertSummary(
  contracts: InstallmentContractItem[],
  maAlerts: MaAlertSummaryInput[],
  today: Date = new Date()
): { hasAlerts: boolean; message: string; motoCount: number; maCount: number } {
  const motoAlerts = computeInstallmentDueAlerts(contracts, today);
  const dateLabel = getIsoOffsetDays(0, today);
  const lines: string[] = [`📋 แจ้งเตือนประจำวัน (${dateLabel})`];

  if (motoAlerts.length > 0) {
    lines.push('');
    lines.push(`🏍️ งวดผ่อนรถมอเตอร์ไซค์ (${motoAlerts.length} รายการ):`);
    for (const a of motoAlerts) {
      lines.push(
        `• ${a.contract.buyerName} (${a.contract.contractNo}) — งวด ${a.nextInstallmentNo}/${a.contract.termMonths} ยอด ฿${(Number(a.contract.monthlyInstallmentThb) || 0).toLocaleString('th-TH')} · ${a.label}`
      );
    }
  }

  if (maAlerts.length > 0) {
    lines.push('');
    lines.push(`🛠️ สัญญาดูแลระบบ MA ใกล้หมดอายุ (${maAlerts.length} รายการ):`);
    for (const m of maAlerts) {
      const statusText =
        m.daysRemaining < 0
          ? `หมดอายุแล้ว ${Math.abs(m.daysRemaining)} วัน`
          : `เหลือ ${m.daysRemaining} วัน (หมด ${m.maEndDate})`;
      lines.push(
        `• ${m.clientName} (${m.appName}) — ${statusText} · ค่าต่ออายุ ฿${(Number(m.renewalFeeThb) || 0).toLocaleString('th-TH')}`
      );
    }
  }

  if (motoAlerts.length === 0 && maAlerts.length === 0) {
    lines.push('✅ วันนี้ไม่มีงวดผ่อนรถหรือสัญญา MA ที่ใกล้ครบกำหนด');
  }

  return {
    hasAlerts: motoAlerts.length > 0 || maAlerts.length > 0,
    message: lines.join('\n'),
    motoCount: motoAlerts.length,
    maCount: maAlerts.length,
  };
}

/**
 * Generates a complete, production-ready Google Apps Script (Code.gs) that:
 * - Auto-creates `Motorcycles`, `Motorcycle_Bookings`, `Installment_Contracts`, `Payment_Receipts`, and `MA_Contracts` sheets
 * - Verifies `OWNER_SECRET_KEY` from Script Properties (never hardcoded in source)
 * - Serves public read-only showroom inventory via doGet(e) (never exposes buyer PII)
 * - Accepts in-app motorcycle bookings (`submitMotoBooking`) with ScriptLock + Drive slip upload + PENDING_BOOKING lock
 * - Supports full Owner CRUD & sync via doPost(e) with constant-time secret verification
 */
export function generateMotorcycleBackendCodeGs(): string {
  return `/**
 * ============================================================================
 * MOTORCYCLE SHOWROOM & INSTALLMENT BACKEND (Google Apps Script — Code.gs)
 * 1) ฐานข้อมูลโชว์รูมรถ (Motorcycles) & คำขอจองรถ (Motorcycle_Bookings)
 * 2) สัญญาเช่าซื้อ (Installment_Contracts) & ใบเสร็จรับเงิน (Payment_Receipts)
 * 3) บันทึกสลิปโอนเงินลง Google Drive อัตโนมัติ + หน้าเช็กยอดผ่อนลูกค้าแบบปลอดภัย
 * 4) ควบคุมและอนุมัติทั้งหมดจบภายในระบบหลังบ้าน (Owner Workspace) บนหน้าเว็บ
 * ============================================================================
 * วิธีติดตั้ง (3 ขั้นตอน):
 * 1) เปิด Google Sheets ใหม่ -> ส่วนขยาย (Extensions) -> Apps Script -> วางโค้ดนี้ทั้งหมด -> บันทึก (Save)
 * 2) เลือกฟังก์ชัน setupMotorcycleSheets แล้วกด Run 1 ครั้ง
 *    -> ระบบจะสร้างชีตทั้ง 5 ชีต + สร้าง OWNER_SECRET_KEY ลง Script Properties ให้อัตโนมัติ
 *    -> ดูรหัส OWNER_SECRET_KEY ได้ที่ Execution Log ด้านล่าง (หรือ Project Settings -> Script Properties)
 * 3) กด Deploy -> New deployment -> Web app (Execute as: Me / Who has access: Anyone)
 *    แล้วนำ Web App URL + OWNER_SECRET_KEY ไปวางในหน้าตั้งค่าหลังบ้าน (Owner Settings)
 * ============================================================================
 */

var SHEET_MOTORCYCLES = 'Motorcycles';
var SHEET_BOOKINGS = 'Motorcycle_Bookings';
var SHEET_CONTRACTS = 'Installment_Contracts';
var SHEET_RECEIPTS = 'Payment_Receipts';
var SHEET_MA = 'MA_Contracts';

var MOTO_HEADERS = [
  'id', 'model', 'brand', 'year', 'category', 'status', 'mileageKm',
  'cashPriceThb', 'minDownPaymentThb', 'monthlyInterestRatePct', 'color',
  'engineCc', 'plateNumber', 'mainImageUrl', 'galleryUrlsJson',
  'engineSoundUrl', 'inspectionSummary', 'inspectionChecklistJson',
  'notes', 'updatedAt', 'serviceHistoryJson'
];

var BOOKING_HEADERS = [
  'id', 'bookingNo', 'motorcycleId', 'motorcycleLabel', 'plateNumber',
  'cashPriceThb', 'paymentType', 'downPaymentThb', 'termMonths',
  'monthlyInterestRatePct', 'monthlyInstallmentThb', 'depositAmountThb',
  'customerName', 'customerPhone', 'slipDriveUrl', 'slipFileName',
  'notes', 'status', 'convertedContractNo', 'createdAt', 'updatedAt'
];

var CONTRACT_HEADERS = [
  'id', 'contractNo', 'portalToken', 'motorcycleId', 'motorcycleLabel', 'plateNumber',
  'chassisNumber', 'buyerName', 'buyerPhone', 'buyerIdRef', 'buyerAddress',
  'cashPriceThb', 'downPaymentThb', 'termMonths', 'monthlyInterestRatePct',
  'monthlyInstallmentThb', 'startDate', 'dueDay', 'paidInstallments',
  'lastPaidDate', 'paymentRecordsJson', 'status', 'notes',
  'pendingSlipsJson', 'serviceHistoryJson'
];

var RECEIPT_HEADERS = [
  'receiptNo', 'contractNo', 'buyerName', 'motorcycleLabel', 'installmentNo',
  'termMonths', 'paidDate', 'amountThb', 'slipDriveUrl', 'slipFileName', 'note',
  'recordedAt', 'reviewStatus'
];

var MA_HEADERS = [
  'id', 'clientName', 'appName', 'maEndDate', 'renewalFeeThb', 'status'
];

function ensureOwnerSecretKey_() {
  var props = PropertiesService.getScriptProperties();
  var existing = String(props.getProperty('OWNER_SECRET_KEY') || '').trim();
  if (existing) {
    return { key: existing, created: false };
  }
  var generated = (Utilities.getUuid() + Utilities.getUuid())
    .replace(/-/g, '')
    .slice(0, 20)
    .toUpperCase();
  props.setProperty('OWNER_SECRET_KEY', generated);
  return { key: generated, created: true };
}

/**
 * รันฟังก์ชันนี้เมื่อต้องการสร้างหรือขอดู OWNER_SECRET_KEY ใน Script Properties
 */
function showOrCreateOwnerSecretKey() {
  var res = ensureOwnerSecretKey_();
  Logger.log(
    res.created
      ? '✅ สร้าง OWNER_SECRET_KEY ใหม่ลงใน Script Properties เรียบร้อยแล้ว'
      : '🔑 พบ OWNER_SECRET_KEY เดิมใน Script Properties'
  );
  Logger.log('OWNER_SECRET_KEY = ' + res.key);
  Logger.log('👉 นำรหัสนี้ไปวางที่หน้าตั้งค่าหลังบ้าน (หรือเข้าไปแก้เองได้ที่ Project Settings > Script Properties)');
  return res.key;
}

/**
 * รัน 1 ครั้งเพื่อสร้างชีตครบทั้ง 5 ชีต และสร้าง OWNER_SECRET_KEY อัตโนมัติใน Script Properties
 */
function setupMotorcycleSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetWithHeaders_(ss, SHEET_MOTORCYCLES, MOTO_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_BOOKINGS, BOOKING_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_CONTRACTS, CONTRACT_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_RECEIPTS, RECEIPT_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_MA, MA_HEADERS);
  var keyInfo = ensureOwnerSecretKey_();
  Logger.log('✅ สร้างชีตครบทั้ง 5 ชีต (Motorcycles, Motorcycle_Bookings, Installment_Contracts, Payment_Receipts, MA_Contracts) เรียบร้อยแล้ว');
  Logger.log(
    (keyInfo.created ? '🆕 สร้าง OWNER_SECRET_KEY อัตโนมัติใน Script Properties แล้ว: ' : '🔑 OWNER_SECRET_KEY ปัจจุบัน: ') +
    keyInfo.key
  );
  Logger.log('👉 คัดลอกรหัสนี้ไปวางในหน้าตั้งค่าเว็บได้เลย (ดู/แก้ได้ตลอดที่ Project Settings > Script Properties)');
}

function ensureSheetsExist_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    motoSheet: ensureSheetWithHeaders_(ss, SHEET_MOTORCYCLES, MOTO_HEADERS),
    bookingSheet: ensureSheetWithHeaders_(ss, SHEET_BOOKINGS, BOOKING_HEADERS),
    contractSheet: ensureSheetWithHeaders_(ss, SHEET_CONTRACTS, CONTRACT_HEADERS),
    receiptSheet: ensureSheetWithHeaders_(ss, SHEET_RECEIPTS, RECEIPT_HEADERS),
    maSheet: ensureSheetWithHeaders_(ss, SHEET_MA, MA_HEADERS)
  };
}

function ensureSheetWithHeaders_(ss, sheetName, headers) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function constantTimeEquals_(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  var diff = a.length ^ b.length;
  var len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i % a.length) ^ b.charCodeAt(i % b.length));
  }
  return diff === 0;
}

function normalizeDigits_(val) {
  return String(val || '').replace(/[^\\d]/g, '');
}

function extractIdLast4_(val) {
  var d = normalizeDigits_(val);
  return d.length >= 4 ? d.slice(-4) : '';
}

function verifyOwnerSecret_(providedKey) {
  var stored = PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY');
  return constantTimeEquals_(String(stored || ''), String(providedKey || ''));
}

function getOrCreateSlipFolder_() {
  var folderId = PropertiesService.getScriptProperties().getProperty('SLIP_DRIVE_FOLDER_ID');
  if (folderId) {
    return DriveApp.getFolderById(folderId);
  }
  var iter = DriveApp.getFoldersByName('Payment_Slips');
  if (iter.hasNext()) return iter.next();
  return DriveApp.createFolder('Payment_Slips');
}

function saveSlipToDrive_(dataUrl, fileName) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  var match = dataUrl.match(/^data:(image\\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+\\/=\\s]+)$/i);
  if (!match) return '';
  var mime = match[1];
  var ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
  var bytes = Utilities.base64Decode(match[3].replace(/\\s+/g, ''));
  if (bytes.length > 4 * 1024 * 1024) {
    throw new Error('ไฟล์สลิปใหญ่เกิน 4 MB');
  }
  var safeName = String(fileName || ('slip-' + Date.now() + '.' + ext)).replace(/[^A-Za-z0-9._-]/g, '_');
  var blob = Utilities.newBlob(bytes, mime, safeName);
  var folder = getOrCreateSlipFolder_();
  var file = folder.createFile(blob);
  return file.getUrl();
}

function maskPhone_(phone) {
  var d = normalizeDigits_(phone);
  if (d.length < 7) return '***-****';
  return d.slice(0, 3) + '-xxx-' + d.slice(-4);
}

/**
 * ส่งออกเฉพาะข้อมูลที่ลูกค้าควรเห็นเท่านั้น:
 * - ซ่อนราคาทุน, เลขบัตรประชาชน, ที่อยู่ และข้อมูลสัญญาของลูกค้าคนอื่นทั้งหมด
 * - แนบรายการตรวจเช็กสภาพรถและประวัติการเซอร์วิสของรถคันนั้น
 */
function sanitizeContractForCustomer_(c, motorcycles) {
  var bike = null;
  if (Array.isArray(motorcycles)) {
    for (var i = 0; i < motorcycles.length; i++) {
      if (motorcycles[i].id === c.motorcycleId) {
        bike = motorcycles[i];
        break;
      }
    }
  }
  return {
    id: c.id,
    contractNo: c.contractNo,
    portalToken: c.portalToken,
    motorcycleId: c.motorcycleId,
    motorcycleLabel: c.motorcycleLabel,
    plateNumber: c.plateNumber,
    buyerName: c.buyerName,
    buyerPhone: maskPhone_(c.buyerPhone),
    cashPriceThb: c.cashPriceThb,
    downPaymentThb: c.downPaymentThb,
    termMonths: c.termMonths,
    monthlyInterestRatePct: c.monthlyInterestRatePct,
    monthlyInstallmentThb: c.monthlyInstallmentThb,
    startDate: c.startDate,
    dueDay: c.dueDay,
    paidInstallments: c.paidInstallments,
    lastPaidDate: c.lastPaidDate,
    paymentRecords: c.paymentRecords || [],
    pendingSlips: c.pendingSlips || [],
    inspectionChecklist: (bike && bike.inspectionChecklist) || [],
    serviceHistory: (c.serviceHistory && c.serviceHistory.length > 0) ? c.serviceHistory : ((bike && bike.serviceHistory) || []),
    status: c.status
  };
}

function findMatchingCustomerContract_(contracts, req) {
  var reqContractNo = String(req.contractNo || '').trim().toUpperCase();
  var reqToken = String(req.portalToken || req.token || '').trim();
  var reqPhone = normalizeDigits_(req.phone || '');
  var reqLast4 = normalizeDigits_(req.idLast4 || '');

  for (var i = 0; i < contracts.length; i++) {
    var c = contracts[i];
    var noMatch = !reqContractNo || String(c.contractNo || '').toUpperCase() === reqContractNo;
    if (!noMatch) continue;

    // 1) Token authentication (via personalized portal link)
    if (reqToken.length >= 8 && reqContractNo && constantTimeEquals_(String(c.portalToken || ''), reqToken)) {
      return c;
    }

    // 2) Phone + National ID Last 4 digits authentication
    if (reqPhone.length >= 9 && reqLast4.length === 4) {
      var storedPhone = normalizeDigits_(c.buyerPhone);
      var storedLast4 = extractIdLast4_(c.buyerIdRef);
      if (storedPhone.length >= 9 && storedLast4.length === 4 &&
          constantTimeEquals_(storedPhone, reqPhone) &&
          constantTimeEquals_(storedLast4, reqLast4)) {
        return c;
      }
    }
  }
  return null;
}

/**
 * Public Read-Only Endpoint (GET):
 * - ปกติ: ส่งเฉพาะรายการรถสำหรับหน้าโชว์รูมสาธารณะ (ไม่เปิดเผยข้อมูลลูกค้า)
 * - ?action=portal&contractNo=...&token=... : ส่งเฉพาะสัญญาที่ Token ตรงกันแบบ constant-time
 */
function doGet(e) {
  try {
    var sheets = ensureSheetsExist_();
    var params = (e && e.parameter) ? e.parameter : {};

    if (params.action === 'portal') {
      var reqNo = String(params.contractNo || '').trim().toUpperCase();
      var reqToken = String(params.token || '').trim();
      if (!reqNo || reqToken.length < 8) {
        return jsonResponse_({ ok: false, error: 'ลิงก์เช็กยอดไม่ถูกต้องหรือหมดอายุ' });
      }
      var contracts = readContracts_(sheets.contractSheet);
      var motorcycles = readMotorcycles_(sheets.motoSheet);
      var matched = findMatchingCustomerContract_(contracts, { contractNo: reqNo, token: reqToken });
      if (matched) {
        return jsonResponse_({
          ok: true,
          contract: sanitizeContractForCustomer_(matched, motorcycles)
        });
      }
      return jsonResponse_({ ok: false, error: 'ไม่พบข้อมูลสัญญา หรือรหัสเข้าถึงไม่ถูกต้อง' });
    }

    var motorcyclesList = readMotorcycles_(sheets.motoSheet);
    return jsonResponse_({
      ok: true,
      motorcycles: motorcyclesList,
      updatedAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/**
 * Authenticated API (POST):
 * - Public Customer: submitMotoBooking (จองรถพร้อมแนบสลิปมัดจำ + ล็อกสถานะรถเป็น PENDING_BOOKING)
 * - Customer Self-Service: customerLookup / customerSubmitSlip (ยืนยันด้วย เบอร์โทร+เลขท้ายบัตร 4 หลัก หรือ Token)
 * - Owner Admin (ping / getOwnerData / recordPaymentWithSlip / syncAll / rotateOwnerSecret): ยืนยันด้วย OWNER_SECRET_KEY
 */
function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var req = JSON.parse(rawBody);
    var sheets = ensureSheetsExist_();
    var action = String(req.action || '');

    // === 0. PUBLIC CUSTOMER: SUBMIT MOTORCYCLE BOOKING (Atomic ScriptLock + PENDING_BOOKING) ===
    if (action === 'submitMotoBooking') {
      var bName = String(req.customerName || '').trim().slice(0, 100);
      var bPhone = String(req.customerPhone || '').trim().slice(0, 30);
      if (bName.length < 2 || normalizeDigits_(bPhone).length < 9) {
        return jsonResponse_({ ok: false, error: 'กรุณากรอกชื่อ-นามสกุล และเบอร์โทรศัพท์ (9–10 หลัก) ให้ครบถ้วน' });
      }
      if (!req.slipDataUrl || typeof req.slipDataUrl !== 'string') {
        return jsonResponse_({ ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินมัดจำจองก่อนยืนยันคำขอ' });
      }
      var bookingLock = LockService.getScriptLock();
      if (!bookingLock.tryLock(10000)) {
        return jsonResponse_({ ok: false, error: 'ระบบกำลังบันทึกคำขอจองอื่นอยู่ กรุณาลองอีกครั้งใน 3 วินาที' });
      }
      try {
        var allMotoList = readMotorcycles_(sheets.motoSheet);
        var targetBike = null;
        for (var mIdx = 0; mIdx < allMotoList.length; mIdx++) {
          if (String(allMotoList[mIdx].id) === String(req.motorcycleId)) {
            targetBike = allMotoList[mIdx];
            break;
          }
        }
        if (!targetBike || String(targetBike.status) !== 'AVAILABLE') {
          return jsonResponse_({ ok: false, error: 'ขออภัย รถคันนี้ถูกจองหรือจำหน่ายไปแล้วโดยลูกค้ารายอื่น' });
        }
        var bkSlipUrl = saveSlipToDrive_(
          req.slipDataUrl,
          req.slipFileName || ('booking-' + targetBike.id + '-' + Date.now() + '.jpg')
        );
        var tzBk = Session.getScriptTimeZone() || 'Asia/Bangkok';
        var todayBk = Utilities.formatDate(new Date(), tzBk, 'yyyy-MM-dd');
        var existingBookings = readBookings_(sheets.bookingSheet);
        var bookingNo = 'BK-' + todayBk.slice(2, 4) + todayBk.slice(5, 7) + '-' + ('000' + (existingBookings.length + 1)).slice(-3);

        var payType = String(req.paymentType) === 'CASH' ? 'CASH' : 'INSTALLMENT';
        var cashPrice = Math.max(0, Math.round(Number(targetBike.cashPriceThb) || 0));
        var downPayment = payType === 'CASH'
          ? 0
          : Math.min(cashPrice, Math.max(Number(targetBike.minDownPaymentThb) || 0, Math.round(Number(req.downPaymentThb) || 0)));
        var termMonths = [6, 12, 18, 24, 36].indexOf(Number(req.termMonths)) >= 0 ? Number(req.termMonths) : 24;
        var ratePct = Number(targetBike.monthlyInterestRatePct) || 1.59;
        var financed = Math.max(0, cashPrice - downPayment);
        var monthlyInst = payType === 'CASH' || financed === 0
          ? 0
          : Math.ceil((financed + Math.round(financed * (ratePct / 100) * termMonths)) / termMonths);
        var depositThb = Math.max(0, Math.round(Number(req.depositAmountThb) || 1000));

        targetBike.status = 'PENDING_BOOKING';
        targetBike.updatedAt = todayBk;
        upsertRowById_(sheets.motoSheet, MOTO_HEADERS, motorcycleToRow_(targetBike));

        var newBooking = {
          id: 'bk-' + Date.now(),
          bookingNo: bookingNo,
          motorcycleId: targetBike.id,
          motorcycleLabel: targetBike.model + ' (ปี ' + targetBike.year + ')',
          plateNumber: targetBike.plateNumber || '',
          cashPriceThb: cashPrice,
          paymentType: payType,
          downPaymentThb: downPayment,
          termMonths: termMonths,
          monthlyInterestRatePct: ratePct,
          monthlyInstallmentThb: monthlyInst,
          depositAmountThb: depositThb,
          customerName: bName,
          customerPhone: bPhone,
          slipDriveUrl: bkSlipUrl || '',
          slipFileName: String(req.slipFileName || '').slice(0, 120),
          notes: String(req.notes || '').slice(0, 300),
          status: 'PENDING_VERIFY',
          convertedContractNo: '',
          createdAt: todayBk,
          updatedAt: todayBk
        };
        existingBookings.unshift(newBooking);
        replaceAllRows_(sheets.bookingSheet, BOOKING_HEADERS, existingBookings.map(bookingToRow_));

        return jsonResponse_({
          ok: true,
          bookingNo: bookingNo,
          slipDriveUrl: bkSlipUrl,
          booking: newBooking
        });
      } finally {
        bookingLock.releaseLock();
      }
    }

    // === 1. CUSTOMER SELF-SERVICE: LOOKUP BY PHONE + LAST 4 ID ===
    if (action === 'customerLookup') {
      var allContracts = readContracts_(sheets.contractSheet);
      var allBikes = readMotorcycles_(sheets.motoSheet);
      var found = findMatchingCustomerContract_(allContracts, req);
      if (!found) {
        return jsonResponse_({
          ok: false,
          error: 'ไม่พบข้อมูลสัญญาที่ตรงกับเบอร์โทรศัพท์และเลขท้ายบัตรประชาชน 4 หลัก กรุณาตรวจสอบอีกครั้ง'
        });
      }
      return jsonResponse_({
        ok: true,
        contract: sanitizeContractForCustomer_(found, allBikes)
      });
    }

    // === 2. CUSTOMER SELF-SERVICE: UPLOAD SLIP ("รอตรวจสอบสลิป") ===
    if (action === 'customerSubmitSlip') {
      var listContracts = readContracts_(sheets.contractSheet);
      var listBikes = readMotorcycles_(sheets.motoSheet);
      var matchedContract = findMatchingCustomerContract_(listContracts, req);
      if (!matchedContract) {
        return jsonResponse_({
          ok: false,
          error: 'ไม่สามารถยืนยันตัวตนลูกค้าได้ กรุณาเข้าสู่ระบบเช็กยอดใหม่อีกครั้ง'
        });
      }
      if (!req.slipDataUrl) {
        return jsonResponse_({ ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินก่อนส่งยืนยัน' });
      }
      var slipUrl = saveSlipToDrive_(
        req.slipDataUrl,
        req.slipFileName || (matchedContract.contractNo + '-customer-slip.jpg')
      );
      var tzNow = Session.getScriptTimeZone() || 'Asia/Bangkok';
      var todayStr = Utilities.formatDate(new Date(), tzNow, 'yyyy-MM-dd');
      var targetInstallment = Math.min(matchedContract.termMonths, Number(matchedContract.paidInstallments || 0) + 1);
      var submitAmount = Number(req.amountThb || matchedContract.monthlyInstallmentThb || 0);
      var pendingItem = {
        id: 'slip-' + Date.now(),
        installmentNo: targetInstallment,
        submittedAt: todayStr,
        amountThb: submitAmount,
        slipDriveUrl: slipUrl || undefined,
        slipFileName: req.slipFileName || undefined,
        note: req.note ? String(req.note).slice(0, 200) : 'ลูกค้าส่งสลิปผ่านหน้า Customer Portal',
        status: 'PENDING_REVIEW'
      };
      matchedContract.pendingSlips = (matchedContract.pendingSlips || []).concat([pendingItem]);
      upsertRowById_(sheets.contractSheet, CONTRACT_HEADERS, contractToRow_(matchedContract));

      sheets.receiptSheet.appendRow([
        'PENDING-' + matchedContract.contractNo + '-' + targetInstallment,
        matchedContract.contractNo,
        matchedContract.buyerName,
        matchedContract.motorcycleLabel,
        targetInstallment,
        matchedContract.termMonths,
        todayStr,
        submitAmount,
        slipUrl,
        String(req.slipFileName || ''),
        String(pendingItem.note || ''),
        new Date().toISOString(),
        'รอตรวจสอบสลิป'
      ]);

      return jsonResponse_({
        ok: true,
        statusLabel: 'รอตรวจสอบสลิป',
        slipDriveUrl: slipUrl,
        submission: pendingItem,
        contract: sanitizeContractForCustomer_(matchedContract, listBikes)
      });
    }

    // === 3. OWNER AUTHENTICATED ACTIONS ===
    var storedOwnerKey = String(
      PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY') || ''
    ).trim();
    if (!storedOwnerKey) {
      return jsonResponse_({
        ok: false,
        error: 'ยังไม่มี OWNER_SECRET_KEY ใน Apps Script — กดเลือกฟังก์ชัน setupMotorcycleSheets (หรือ showOrCreateOwnerSecretKey) แล้วกด Run 1 ครั้ง ระบบจะสร้างรหัสลง Script Properties ให้อัตโนมัติ'
      });
    }
    if (!verifyOwnerSecret_(req.secretKey)) {
      return jsonResponse_({
        ok: false,
        error: 'Unauthorized: OWNER_SECRET_KEY ไม่ถูกต้อง (ดูรหัสได้ที่ Project Settings > Script Properties หรือรัน showOrCreateOwnerSecretKey)'
      });
    }

    var activeSs = SpreadsheetApp.getActiveSpreadsheet();
    var metaSheetName = activeSs ? activeSs.getName() : '';
    var metaSheetUrl = activeSs ? activeSs.getUrl() : '';

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        message: 'เชื่อมต่อฐานข้อมูลครบ 5 ชีต (รถ/คำขอจอง/สัญญา/ใบเสร็จ/MA) สำเร็จ',
        motorcyclesCount: Math.max(0, sheets.motoSheet.getLastRow() - 1),
        bookingsCount: Math.max(0, sheets.bookingSheet.getLastRow() - 1),
        contractsCount: Math.max(0, sheets.contractSheet.getLastRow() - 1),
        receiptsCount: Math.max(0, sheets.receiptSheet.getLastRow() - 1)
      });
    }

    if (action === 'rotateOwnerSecret') {
      var nextKey = String(req.newSecretKey || '').trim();
      if (nextKey.length < 12 || nextKey.length > 128 || /\\s/.test(nextKey)) {
        return jsonResponse_({
          ok: false,
          error: 'OWNER_SECRET_KEY ใหม่ต้องยาว 12–128 ตัวอักษร และห้ามมีช่องว่าง'
        });
      }
      PropertiesService.getScriptProperties().setProperty('OWNER_SECRET_KEY', nextKey);
      return jsonResponse_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        message: 'เปลี่ยน OWNER_SECRET_KEY ใน Script Properties ของชีต "' + metaSheetName + '" เรียบร้อยแล้ว'
      });
    }

    if (action === 'getOwnerData') {
      return jsonResponse_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        motorcycles: readMotorcycles_(sheets.motoSheet),
        bookings: readBookings_(sheets.bookingSheet),
        contracts: readContracts_(sheets.contractSheet)
      });
    }

    if (action === 'recordPaymentWithSlip' && req.contractId) {
      var contracts = readContracts_(sheets.contractSheet);
      var target = null;
      for (var i = 0; i < contracts.length; i++) {
        if (contracts[i].id === String(req.contractId)) {
          target = contracts[i];
          break;
        }
      }
      if (!target) {
        return jsonResponse_({ ok: false, error: 'ไม่พบสัญญาใน Google Sheets' });
      }
      var slipDriveUrl = req.slipDriveUrl ? String(req.slipDriveUrl) : '';
      if (!slipDriveUrl && req.slipDataUrl) {
        slipDriveUrl = saveSlipToDrive_(req.slipDataUrl, req.slipFileName || (target.contractNo + '-slip.jpg'));
      }
      var tz = Session.getScriptTimeZone() || 'Asia/Bangkok';
      var paidDate = req.paidDate || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
      var nextPaid = Math.min(target.termMonths, Number(target.paidInstallments || 0) + 1);
      var receiptNo = req.receiptNo || ('RCP-' + String(target.contractNo).replace(/[^A-Za-z0-9]/g, '') + '-' + ('0' + nextPaid).slice(-2));
      var amountThb = Number(req.amountThb || target.monthlyInstallmentThb || 0);
      var record = {
        id: 'rcp-' + Date.now(),
        receiptNo: receiptNo,
        installmentNo: nextPaid,
        paidDate: paidDate,
        amountThb: amountThb,
        slipDriveUrl: slipDriveUrl || undefined,
        slipFileName: req.slipFileName || undefined,
        note: req.note || undefined
      };
      target.paidInstallments = nextPaid;
      target.lastPaidDate = paidDate;
      target.paymentRecords = (target.paymentRecords || []).concat([record]);
      target.pendingSlips = (target.pendingSlips || []).map(function (p) {
        if (p.installmentNo === nextPaid && p.status === 'PENDING_REVIEW') {
          p.status = 'APPROVED';
        }
        return p;
      });
      target.status = target.paidInstallments >= target.termMonths ? 'COMPLETED' : 'ACTIVE';
      upsertRowById_(sheets.contractSheet, CONTRACT_HEADERS, contractToRow_(target));
      sheets.receiptSheet.appendRow([
        receiptNo, target.contractNo, target.buyerName, target.motorcycleLabel,
        nextPaid, target.termMonths, paidDate, amountThb,
        slipDriveUrl, String(req.slipFileName || ''), String(req.note || ''),
        new Date().toISOString(), 'APPROVED'
      ]);
      return jsonResponse_({
        ok: true,
        receiptNo: receiptNo,
        slipDriveUrl: slipDriveUrl,
        contracts: readContracts_(sheets.contractSheet)
      });
    }

    if (action === 'syncAll') {
      if (Array.isArray(req.motorcycles)) {
        replaceAllRows_(sheets.motoSheet, MOTO_HEADERS, req.motorcycles.map(motorcycleToRow_));
      }
      if (Array.isArray(req.bookings)) {
        replaceAllRows_(sheets.bookingSheet, BOOKING_HEADERS, req.bookings.map(bookingToRow_));
      }
      if (Array.isArray(req.contracts)) {
        replaceAllRows_(sheets.contractSheet, CONTRACT_HEADERS, req.contracts.map(contractToRow_));
      }
      if (Array.isArray(req.maContracts)) {
        replaceAllRows_(sheets.maSheet, MA_HEADERS, req.maContracts.map(function (m) {
          return [
            String(m.id || ''), String(m.clientName || ''), String(m.appName || ''),
            String(m.maEndDate || ''), Number(m.renewalFeeThb || 0), String(m.status || 'ACTIVE')
          ];
        }));
      }
      return jsonResponse_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        motorcycles: readMotorcycles_(sheets.motoSheet),
        bookings: readBookings_(sheets.bookingSheet),
        contracts: readContracts_(sheets.contractSheet)
      });
    }

    return jsonResponse_({ ok: false, error: 'ไม่รู้จัก action: ' + action });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

function readMotorcycles_(sheet) {
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    if (!row[0]) continue;
    out.push({
      id: String(row[0]),
      model: String(row[1] || ''),
      brand: String(row[2] || ''),
      year: Number(row[3] || 2023),
      category: String(row[4] || 'AUTOMATIC'),
      status: String(row[5] || 'AVAILABLE'),
      mileageKm: Number(row[6] || 0),
      cashPriceThb: Number(row[7] || 0),
      minDownPaymentThb: Number(row[8] || 0),
      monthlyInterestRatePct: Number(row[9] || 1.59),
      color: String(row[10] || ''),
      engineCc: Number(row[11] || 125),
      plateNumber: row[12] ? String(row[12]) : undefined,
      mainImageUrl: String(row[13] || ''),
      galleryUrls: safeJsonParse_(row[14], []),
      engineSoundUrl: row[15] ? String(row[15]) : undefined,
      inspectionSummary: String(row[16] || 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว'),
      inspectionChecklist: safeJsonParse_(row[17], []),
      notes: row[18] ? String(row[18]) : undefined,
      updatedAt: String(row[19] || ''),
      serviceHistory: safeJsonParse_(row[20], [])
    });
  }
  return out;
}

function readBookings_(sheet) {
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    if (!row[0]) continue;
    out.push({
      id: String(row[0]),
      bookingNo: String(row[1] || ''),
      motorcycleId: String(row[2] || ''),
      motorcycleLabel: String(row[3] || ''),
      plateNumber: row[4] ? String(row[4]) : undefined,
      cashPriceThb: Number(row[5] || 0),
      paymentType: String(row[6] || 'INSTALLMENT'),
      downPaymentThb: Number(row[7] || 0),
      termMonths: Number(row[8] || 24),
      monthlyInterestRatePct: Number(row[9] || 1.59),
      monthlyInstallmentThb: Number(row[10] || 0),
      depositAmountThb: Number(row[11] || 1000),
      customerName: String(row[12] || ''),
      customerPhone: String(row[13] || ''),
      slipDriveUrl: row[14] ? String(row[14]) : undefined,
      slipFileName: row[15] ? String(row[15]) : undefined,
      notes: row[16] ? String(row[16]) : undefined,
      status: String(row[17] || 'PENDING_VERIFY'),
      convertedContractNo: row[18] ? String(row[18]) : undefined,
      createdAt: String(row[19] || ''),
      updatedAt: String(row[20] || '')
    });
  }
  return out;
}

function readContracts_(sheet) {
  var rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return [];
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    if (!row[0]) continue;
    out.push({
      id: String(row[0]),
      contractNo: String(row[1] || ''),
      portalToken: String(row[2] || ''),
      motorcycleId: String(row[3] || ''),
      motorcycleLabel: String(row[4] || ''),
      plateNumber: row[5] ? String(row[5]) : undefined,
      chassisNumber: row[6] ? String(row[6]) : undefined,
      buyerName: String(row[7] || ''),
      buyerPhone: String(row[8] || ''),
      buyerIdRef: row[9] ? String(row[9]) : undefined,
      buyerAddress: row[10] ? String(row[10]) : undefined,
      cashPriceThb: Number(row[11] || 0),
      downPaymentThb: Number(row[12] || 0),
      termMonths: Number(row[13] || 24),
      monthlyInterestRatePct: Number(row[14] || 1.59),
      monthlyInstallmentThb: Number(row[15] || 0),
      startDate: String(row[16] || ''),
      dueDay: Number(row[17] || 5),
      paidInstallments: Number(row[18] || 0),
      lastPaidDate: row[19] ? String(row[19]) : undefined,
      paymentRecords: safeJsonParse_(row[20], []),
      status: String(row[21] || 'ACTIVE'),
      notes: row[22] ? String(row[22]) : undefined,
      pendingSlips: safeJsonParse_(row[23], []),
      serviceHistory: safeJsonParse_(row[24], [])
    });
  }
  return out;
}

function motorcycleToRow_(m) {
  return [
    String(m.id || ''), String(m.model || ''), String(m.brand || ''),
    Number(m.year || 2023), String(m.category || 'AUTOMATIC'), String(m.status || 'AVAILABLE'),
    Number(m.mileageKm || 0), Number(m.cashPriceThb || 0), Number(m.minDownPaymentThb || 0),
    Number(m.monthlyInterestRatePct || 1.59), String(m.color || ''), Number(m.engineCc || 125),
    String(m.plateNumber || ''), String(m.mainImageUrl || ''),
    JSON.stringify(Array.isArray(m.galleryUrls) ? m.galleryUrls : []),
    String(m.engineSoundUrl || ''), String(m.inspectionSummary || ''),
    JSON.stringify(Array.isArray(m.inspectionChecklist) ? m.inspectionChecklist : []),
    String(m.notes || ''), String(m.updatedAt || new Date().toISOString().slice(0, 10)),
    JSON.stringify(Array.isArray(m.serviceHistory) ? m.serviceHistory : [])
  ];
}

function bookingToRow_(b) {
  return [
    String(b.id || ''), String(b.bookingNo || ''), String(b.motorcycleId || ''),
    String(b.motorcycleLabel || ''), String(b.plateNumber || ''),
    Number(b.cashPriceThb || 0), String(b.paymentType || 'INSTALLMENT'),
    Number(b.downPaymentThb || 0), Number(b.termMonths || 24),
    Number(b.monthlyInterestRatePct || 1.59), Number(b.monthlyInstallmentThb || 0),
    Number(b.depositAmountThb || 1000), String(b.customerName || ''),
    String(b.customerPhone || ''), String(b.slipDriveUrl || ''),
    String(b.slipFileName || ''), String(b.notes || ''),
    String(b.status || 'PENDING_VERIFY'), String(b.convertedContractNo || ''),
    String(b.createdAt || ''), String(b.updatedAt || '')
  ];
}

function contractToRow_(c) {
  // Strip bulky base64 slipDataUrl before writing to Google Sheets (Drive URL is preserved)
  var cleanRecords = Array.isArray(c.paymentRecords) ? c.paymentRecords.map(function (rec) {
    return {
      id: rec.id, receiptNo: rec.receiptNo, installmentNo: rec.installmentNo,
      paidDate: rec.paidDate, amountThb: rec.amountThb,
      slipDriveUrl: rec.slipDriveUrl, slipFileName: rec.slipFileName, note: rec.note
    };
  }) : [];
  var cleanPending = Array.isArray(c.pendingSlips) ? c.pendingSlips.map(function (p) {
    return {
      id: p.id, installmentNo: p.installmentNo, submittedAt: p.submittedAt,
      amountThb: p.amountThb, slipDriveUrl: p.slipDriveUrl, slipFileName: p.slipFileName,
      note: p.note, status: p.status
    };
  }) : [];
  return [
    String(c.id || ''), String(c.contractNo || ''), String(c.portalToken || ''),
    String(c.motorcycleId || ''), String(c.motorcycleLabel || ''),
    String(c.plateNumber || ''), String(c.chassisNumber || ''),
    String(c.buyerName || ''), String(c.buyerPhone || ''),
    String(c.buyerIdRef || ''), String(c.buyerAddress || ''),
    Number(c.cashPriceThb || 0), Number(c.downPaymentThb || 0),
    Number(c.termMonths || 24), Number(c.monthlyInterestRatePct || 1.59),
    Number(c.monthlyInstallmentThb || 0), String(c.startDate || ''),
    Number(c.dueDay || 5), Number(c.paidInstallments || 0),
    String(c.lastPaidDate || ''), JSON.stringify(cleanRecords),
    String(c.status || 'ACTIVE'), String(c.notes || ''),
    JSON.stringify(cleanPending),
    JSON.stringify(Array.isArray(c.serviceHistory) ? c.serviceHistory : [])
  ];
}

function upsertRowById_(sheet, headers, rowValues) {
  var id = String(rowValues[0]);
  var rows = sheet.getDataRange().getValues();
  for (var r = 1; r < rows.length; r++) {
    if (String(rows[r][0]) === id) {
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([rowValues]);
      return;
    }
  }
  sheet.appendRow(rowValues);
}

function replaceAllRows_(sheet, headers, rowMatrix) {
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (rowMatrix.length > 0) {
    sheet.getRange(2, 1, rowMatrix.length, headers.length).setValues(rowMatrix);
  }
}

function safeJsonParse_(text, fallback) {
  try {
    return text ? JSON.parse(String(text)) : fallback;
  } catch (e) {
    return fallback;
  }
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
}

export function submitCustomerSlipLocal(
  contracts: InstallmentContractItem[],
  contractId: string,
  input: {
    amountThb?: number;
    slipDataUrl?: string;
    slipDriveUrl?: string;
    slipFileName?: string;
    note?: string;
  }
): { contracts: InstallmentContractItem[]; submission: CustomerSlipSubmission | null } {
  let submission: CustomerSlipSubmission | null = null;
  const safeSlipDataUrl =
    input.slipDataUrl && isSafeMediaUrl(input.slipDataUrl) ? input.slipDataUrl : undefined;
  const safeSlipDriveUrl =
    input.slipDriveUrl && validateMotoApiUrl(input.slipDriveUrl).ok
      ? input.slipDriveUrl.trim()
      : undefined;

  const updated = contracts.map((c) => {
    if (c.id !== contractId || c.paidInstallments >= c.termMonths) return c;
    const nextInstallment = Math.min(c.termMonths, c.paidInstallments + 1);
    const created: CustomerSlipSubmission = {
      id: `slip-${c.id}-${nextInstallment}-${Date.now().toString(36)}`,
      installmentNo: nextInstallment,
      submittedAt: getTodayIsoDateMoto(),
      amountThb:
        typeof input.amountThb === 'number' && input.amountThb > 0
          ? Math.round(input.amountThb)
          : c.monthlyInstallmentThb,
      slipDataUrl: safeSlipDataUrl,
      slipDriveUrl: safeSlipDriveUrl,
      slipFileName: input.slipFileName?.trim() || undefined,
      note: input.note?.trim() || 'ลูกค้าส่งสลิปผ่านหน้า Customer Portal',
      status: 'PENDING_REVIEW',
    };
    submission = created;
    return {
      ...c,
      pendingSlips: [...(c.pendingSlips || []), created],
    };
  });

  return { contracts: updated, submission };
}

export function approvePendingSlipLocal(
  contracts: InstallmentContractItem[],
  contractId: string,
  submissionId: string
): {
  contracts: InstallmentContractItem[];
  createdRecord: InstallmentPaymentRecord | null;
} {
  const target = contracts.find((c) => c.id === contractId);
  const sub = target?.pendingSlips?.find((s) => s.id === submissionId);
  if (!target || !sub) {
    return { contracts, createdRecord: null };
  }
  const recorded = recordInstallmentPaymentWithReceipt(contracts, contractId, {
    paidDate: sub.submittedAt || getTodayIsoDateMoto(),
    amountThb: sub.amountThb,
    slipDataUrl: sub.slipDataUrl,
    slipDriveUrl: sub.slipDriveUrl,
    slipFileName: sub.slipFileName,
    note: sub.note || 'อนุมัติสลิปจากหน้าเช็กยอดลูกค้า',
  });

  const finalContracts = recorded.contracts.map((c) =>
    c.id === contractId
      ? {
          ...c,
          pendingSlips: (c.pendingSlips || []).map((p) =>
            p.id === submissionId ? { ...p, status: 'APPROVED' as const } : p
          ),
        }
      : c
  );

  return { contracts: finalContracts, createdRecord: recorded.createdRecord };
}

export async function fetchPublicPortalContract(
  apiUrl: string,
  contractNo: string,
  token: string
): Promise<{ ok: boolean; contract?: InstallmentContractItem; error?: string }> {
  const validUrl = validateMotoApiUrl(apiUrl);
  if (!validUrl.ok || !validUrl.value) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  }
  const url = `${validUrl.value}${validUrl.value.includes('?') ? '&' : '?'}action=portal&contractNo=${encodeURIComponent(
    contractNo.trim()
  )}&token=${encodeURIComponent(token.trim())}`;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!res.ok) return { ok: false, error: 'ไม่สามารถดึงข้อมูลสัญญาได้' };
    const json = (await res.json()) as {
      ok?: boolean;
      contract?: InstallmentContractItem;
      error?: string;
    };
    if (!json || !json.ok || !json.contract) {
      return { ok: false, error: json?.error || 'ไม่พบข้อมูลสัญญา หรือรหัสเข้าถึงไม่ถูกต้อง' };
    }
    return { ok: true, contract: json.contract };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อฐานข้อมูลสัญญาได้ในขณะนี้' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function lookupCustomerContractRemote(
  apiUrl: string,
  credentials: { phone: string; idLast4: string; contractNo?: string }
): Promise<{ ok: boolean; contract?: InstallmentContractItem; error?: string }> {
  const validUrl = validateMotoApiUrl(apiUrl);
  if (!validUrl.ok || !validUrl.value) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(validUrl.value, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'customerLookup',
        phone: normalizePhoneDigits(credentials.phone),
        idLast4: normalizePhoneDigits(credentials.idLast4),
        contractNo: credentials.contractNo?.trim() || '',
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: 'ไม่สามารถเชื่อมต่อฐานข้อมูลสัญญาได้' };
    const json = (await res.json()) as {
      ok?: boolean;
      contract?: InstallmentContractItem;
      error?: string;
    };
    if (!json || !json.ok || !json.contract) {
      return {
        ok: false,
        error: json?.error || 'ไม่พบข้อมูลสัญญาที่ตรงกับเบอร์โทรและเลขท้ายบัตรประชาชน 4 หลัก',
      };
    }
    return { ok: true, contract: json.contract };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อฐานข้อมูลสัญญาได้ในขณะนี้' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function submitCustomerSlipRemote(
  apiUrl: string,
  payload: {
    contractNo: string;
    portalToken?: string;
    phone?: string;
    idLast4?: string;
    amountThb: number;
    slipDataUrl: string;
    slipFileName?: string;
    note?: string;
  }
): Promise<{
  ok: boolean;
  contract?: InstallmentContractItem;
  slipDriveUrl?: string;
  error?: string;
}> {
  const validUrl = validateMotoApiUrl(apiUrl);
  if (!validUrl.ok || !validUrl.value) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(validUrl.value, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'customerSubmitSlip',
        contractNo: payload.contractNo,
        portalToken: payload.portalToken || '',
        phone: payload.phone ? normalizePhoneDigits(payload.phone) : '',
        idLast4: payload.idLast4 ? normalizePhoneDigits(payload.idLast4) : '',
        amountThb: payload.amountThb,
        slipDataUrl: payload.slipDataUrl,
        slipFileName: payload.slipFileName || '',
        note: payload.note || '',
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: 'ไม่สามารถส่งสลิปเข้าสู่ระบบได้' };
    const json = (await res.json()) as {
      ok?: boolean;
      contract?: InstallmentContractItem;
      slipDriveUrl?: string;
      error?: string;
    };
    if (!json || !json.ok) {
      return { ok: false, error: json?.error || 'ส่งสลิปไม่สำเร็จ' };
    }
    return { ok: true, contract: json.contract, slipDriveUrl: json.slipDriveUrl };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบหลังบ้านได้ในขณะนี้' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function submitMotorcycleBookingRemote(
  apiUrl: string,
  draft: MotorcycleBookingDraft
): Promise<{
  ok: boolean;
  bookingNo?: string;
  slipDriveUrl?: string;
  error?: string;
}> {
  const validUrl = validateMotoApiUrl(apiUrl);
  if (!validUrl.ok || !validUrl.value) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(validUrl.value, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'submitMotoBooking',
        motorcycleId: draft.motorcycleId,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone,
        paymentType: draft.paymentType,
        downPaymentThb: draft.downPaymentThb,
        termMonths: draft.termMonths,
        depositAmountThb: draft.depositAmountThb,
        slipDataUrl: draft.slipDataUrl,
        slipFileName: draft.slipFileName || '',
        notes: draft.notes || '',
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: 'ส่งคำขอจองรถไม่สำเร็จ' };
    const json = (await res.json()) as {
      ok?: boolean;
      bookingNo?: string;
      slipDriveUrl?: string;
      error?: string;
    };
    if (!json || !json.ok) {
      return { ok: false, error: json?.error || 'ส่งคำขอจองรถไม่สำเร็จ' };
    }
    return { ok: true, bookingNo: json.bookingNo, slipDriveUrl: json.slipDriveUrl };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อระบบหลังบ้านได้ในขณะนี้' };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function callMotorcycleOwnerApi<T = Record<string, unknown>>(
  apiUrl: string,
  secretKey: string,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const validUrl = validateMotoApiUrl(apiUrl);
  if (!validUrl.ok || !validUrl.value) {
    return { ok: false, error: validUrl.error || 'กรุณาระบุ Web App URL ที่ถูกต้อง' };
  }
  if (!secretKey.trim()) {
    return { ok: false, error: 'กรุณากรอก OWNER_SECRET_KEY ก่อนเชื่อมต่อ' };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(validUrl.value, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action,
        secretKey: secretKey.trim(),
        ...payload,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `เซิร์ฟเวอร์ตอบกลับสถานะ ${res.status}` };
    }
    const json = (await res.json()) as { ok?: boolean; error?: string } & T;
    if (!json || !json.ok) {
      return { ok: false, error: json?.error || 'การเชื่อมต่อไม่สำเร็จ' };
    }
    return { ok: true, data: json };
  } catch {
    return { ok: false, error: 'ไม่สามารถเชื่อมต่อ Web App URL ได้ (ตรวจสอบอินเทอร์เน็ตหรือสิทธิ์ Deploy)' };
  } finally {
    window.clearTimeout(timer);
  }
}
