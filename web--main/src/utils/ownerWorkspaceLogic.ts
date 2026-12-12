import {
  computeWarrantyStatus,
  getCurrentYearMonth,
  getTodayIsoDate,
  SaasAppItem,
  SaasValidationResult,
  WarrantyStatusInfo,
} from './saasControlLogic';
import { validatePromptPayId } from './promptPay';

export type QuotationStatus = 'DRAFT' | 'SENT' | 'ACCEPTED';
export type QuotationOptionFocus = 'BOTH' | 'ONE_TIME' | 'MONTHLY_SAAS';
export type QuotationStage = 'LEAD' | 'OFFICIAL';

export interface QuotationItem {
  id: string;
  docNumber: string;
  createdDate: string; // YYYY-MM-DD
  validDays: number;
  clientName: string;
  clientContact: string;
  projectTitle: string;
  scopeSummary: string;
  oneTimePriceThb: number;
  monthlyFeeThb: number;
  monthlySetupFeeThb: number;
  optionFocus: QuotationOptionFocus;
  status: QuotationStatus;
  notes: string;
  stage?: QuotationStage;
  priceRangeDisplay?: string;
  selectedAddons?: string[];
  sourcePackageName?: string;
  leadRequestConfirmed?: boolean;
  idempotencyKey?: string;
  pdpaConsentAt?: string;
  businessVertical?: string;
  teamSizeBand?: string;
  recommendedTierId?: string;
  attributionSummary?: string;
}

export interface QuotationDraft {
  clientName: string;
  clientContact: string;
  projectTitle: string;
  scopeSummary: string;
  oneTimePriceThb: number;
  monthlyFeeThb: number;
  monthlySetupFeeThb: number;
  validDays: number;
  optionFocus: QuotationOptionFocus;
  status: QuotationStatus;
  notes: string;
  stage?: QuotationStage;
  priceRangeDisplay?: string;
  selectedAddons?: string[];
  sourcePackageName?: string;
  leadRequestConfirmed?: boolean;
  idempotencyKey?: string;
  pdpaConsentAt?: string;
  businessVertical?: string;
  teamSizeBand?: string;
  recommendedTierId?: string;
  attributionSummary?: string;
}

export interface PreliminaryLeadInput {
  docNumber?: string;
  clientName: string;
  clientContact: string;
  packageName: string;
  priceRangeDisplay: string;
  estimatedBasePriceThb: number;
  estimatedMonthlyThb: number;
  scopeItems: string[];
  selectedAddons: string[];
  customerNote: string;
  confirmedByCustomer?: boolean;
  idempotencyKey?: string;
  pdpaConsentAt?: string;
  businessVertical?: string;
  teamSizeBand?: string;
  recommendedTierId?: string;
  attributionSummary?: string;
}

export type BillingRecordStatus = 'PAID' | 'INVOICED';

export interface BillingRecord {
  id: string;
  appId: string;
  appName: string;
  companyName: string;
  billingMonth: string; // YYYY-MM
  amountThb: number;
  status: BillingRecordStatus;
  paidAt?: string; // YYYY-MM-DD
  dueDay: number;
  invoiceRef: string;
  note?: string;
}

export type MaFollowUpState = 'NONE' | 'CONTACTED' | 'RENEWED';

export type FuturePlanCategory =
  | 'เธฃเธฐเธเธเนเธซเธกเน'
  | 'เธเธฃเธดเธเธฒเธฃเน€เธชเธฃเธดเธก MA'
  | 'เนเธเธเธเธฒเธฃเธ•เธฅเธฒเธ”'
  | 'เธเธฃเธฑเธเธเธฃเธธเธเน€เธเธฃเธทเนเธญเธเธกเธทเธญ';

export type FuturePlanStage = 'PLANNED' | 'BUILDING' | 'READY';

export interface FuturePlanItem {
  id: string;
  title: string;
  category: FuturePlanCategory;
  stage: FuturePlanStage;
  targetNote: string;
  createdAt: string;
}

export type ExpenseCategory =
  | 'เธเนเธฒเนเธ”เน€เธกเธ/เนเธฎเธชเธ•เธดเนเธ'
  | 'เธเนเธฒ LINE OA / API'
  | 'เธเนเธฒเน€เธ”เธดเธเธ—เธฒเธ/เธซเธเนเธฒเธเธฒเธ'
  | 'เธญเธธเธเธเธฃเธ“เน/เธเธญเธเธ•เนเนเธงเธฃเน'
  | 'เธญเธทเนเธเน';

export interface ExpenseItem {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  description: string;
  amountThb: number;
}

export interface PaymentProfile {
  promptPayId: string; // 10-digit Thai mobile or 13-digit Tax/ID (digits only or formatted)
  accountName: string;
  bankDetails: string;
  defaultDepositPercent: number; // e.g., 50
  motoBookingDepositThb: number; // e.g., 1000 THB booking deposit for used motorcycles
}

export interface FinanceSummary {
  oneTimeIncomeThb: number;
  recurringIncomeThb: number;
  totalIncomeThb: number;
  totalExpensesThb: number;
  netProfitThb: number;
}

export interface OwnerWorkspaceExtras {
  quotations: QuotationItem[];
  billingHistory: BillingRecord[];
  maStatusByAppId: Record<string, MaFollowUpState>;
  futurePlans: FuturePlanItem[];
  paymentProfile: PaymentProfile;
  expenses: ExpenseItem[];
}

export interface WarrantyAlertItem {
  app: SaasAppItem;
  warranty: WarrantyStatusInfo;
  maState: MaFollowUpState;
  isUrgent: boolean; // <= 7 days or expired
}

export const OWNER_EXTRAS_STORAGE_KEY = 'sophonwit_owner_workspace_extras_v1';

export function computeDatePlusDays(baseIso: string, addDays: number): string {
  const parts = baseIso.split('-').map(Number);
  const startUtc =
    parts.length === 3 &&
    Number.isInteger(parts[0]) &&
    Number.isInteger(parts[1]) &&
    Number.isInteger(parts[2])
      ? Date.UTC(parts[0], parts[1] - 1, parts[2])
      : Date.now();
  const target = new Date(startUtc + addDays * 24 * 60 * 60 * 1000);
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(target.getUTCDate()).padStart(2, '0')}`;
}

export function getPreviousYearMonth(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const INITIAL_OWNER_EXTRAS: OwnerWorkspaceExtras = {
  quotations: [
    {
      id: 'qt-sample-condo',
      docNumber: `QT-${getTodayIsoDate().replaceAll('-', '')}-001`,
      createdDate: getTodayIsoDate(),
      validDays: 15,
      clientName: 'เธเธดเธ•เธดเธเธธเธเธเธฅเธญเธฒเธเธฒเธฃเธเธธเธ” เน€เธ”เธญเธฐเน€เธฃเธชเธเธดเน€เธ”เธเธเน',
      clientContact: 'เธเธนเนเธเธฑเธ”เธเธฒเธฃเธเธดเธ•เธดเธเธธเธเธเธฅเธญเธฒเธเธฒเธฃเธเธธเธ”',
      projectTitle: 'เธฃเธฐเธเธเนเธเนเธเธเนเธญเธกเธญเธฒเธเธฒเธฃ, เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน, เนเธเน€เธชเธเธญเธฃเธฒเธเธฒ เนเธฅเธฐเนเธเนเธเน€เธ•เธทเธญเธ LINE OA',
      scopeSummary:
        'เธฃเธฐเธเธ Web App เนเธเนเธเธฒเธเธเธเธกเธทเธญเธ–เธทเธญเนเธฅเธฐเธเธญเธกเธเธดเธงเน€เธ•เธญเธฃเน, เธเธฑเธเธ—เธถเธเธเธฒเธเธเนเธญเธก/PM, เธ•เธฑเธ”เธชเธ•เนเธญเธเธญเธฐเนเธซเธฅเน, เธญเธญเธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒ เนเธฅเธฐเนเธเนเธเน€เธ•เธทเธญเธเธเนเธฒเธ LINE OA',
      oneTimePriceThb: 18500,
      monthlyFeeThb: 3500,
      monthlySetupFeeThb: 2500,
      optionFocus: 'BOTH',
      status: 'SENT',
      notes: 'เนเธเธเธเธฒเธขเธเธฒเธ”เธฃเธงเธกเธ•เธดเธ”เธ•เธฑเนเธเธเธเธเธฑเธเธเธตเธฅเธนเธเธเนเธฒ + เธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ 30 เธงเธฑเธ / เนเธเธเธฃเธฒเธขเน€เธ”เธทเธญเธเธฃเธงเธกเธ”เธนเนเธฅเธเธฃเธฑเธเนเธเนเนเธฅเธฐเธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅเธ•เธฅเธญเธ”เธญเธฒเธขเธธเธชเธฑเธเธเธฒ',
    },
  ],
  billingHistory: [
    {
      id: 'bill-prev-1',
      appId: 'saas-maintenance-cloud',
      appName: 'เธฃเธฐเธเธเธเธฒเธเธเนเธฒเธเนเธฅเธฐเธเธฅเธฑเธเธญเธฐเนเธซเธฅเน (Monthly SaaS)',
      companyName: 'เธเธดเธ•เธดเธเธธเธเธเธฅเธญเธฒเธเธฒเธฃเธเธธเธ” (เธ•เธฑเธงเธญเธขเนเธฒเธเธฃเธฒเธขเน€เธ”เธทเธญเธ)',
      billingMonth: getPreviousYearMonth(),
      amountThb: 3500,
      status: 'PAID',
      paidAt: `${getPreviousYearMonth()}-05`,
      dueDay: 5,
      invoiceRef: `INV-${getPreviousYearMonth().replaceAll('-', '')}-001`,
      note: 'เนเธญเธเธเธณเธฃเธฐเธ•เธฃเธเธฃเธญเธเธเธดเธฅเน€เธฃเธตเธขเธเธฃเนเธญเธข',
    },
  ],
  maStatusByAppId: {},
  futurePlans: [
    {
      id: 'plan-ma-annual',
      title: 'เนเธเนเธเน€เธเธเธชเธฑเธเธเธฒเธ”เธนเนเธฅเธฃเธฐเธเธเธฃเธฒเธขเธเธต (Annual MA) เธชเธณเธซเธฃเธฑเธเธฅเธนเธเธเนเธฒเธเธทเนเธญเธเธฒเธ”',
      category: 'เธเธฃเธดเธเธฒเธฃเน€เธชเธฃเธดเธก MA',
      stage: 'READY',
      targetNote: 'เน€เธชเธเธญเธฃเธฒเธเธฒ 4,500โ€“6,000 เธเธฒเธ—/เธเธต เธซเธฅเธฑเธเธเธฃเธเธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ 30 เธงเธฑเธ เธเธฃเธญเธเธเธฅเธธเธกเนเธเนเธเธฑเนเธเนเธฅเธฐเธเธฃเธฑเธเธฃเธฒเธขเธเธฒเธ',
      createdAt: getTodayIsoDate(),
    },
    {
      id: 'plan-fire-alert',
      title: 'เนเธกเธ”เธนเธฅเนเธเนเธเน€เธ•เธทเธญเธเธฃเธญเธเธ•เธฃเธงเธเน€เธเนเธเธ–เธฑเธเธ”เธฑเธเน€เธเธฅเธดเธ & Fire Pump เธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธเนเธฒเธ LINE',
      category: 'เธฃเธฐเธเธเนเธซเธกเน',
      stage: 'BUILDING',
      targetNote: 'เน€เธเธดเนเธกเธกเธนเธฅเธเนเธฒเธเธฒเธขเน€เธชเธฃเธดเธกเนเธซเนเธเธญเธเนเธ”เนเธฅเธฐเธญเธฒเธเธฒเธฃเธชเธณเธเธฑเธเธเธฒเธเธ—เธตเนเธ•เนเธญเธเธ•เธฃเธงเธเธเธงเธฒเธกเธเธฅเธญเธ”เธ เธฑเธขเธเธฃเธฐเธเธณเน€เธ”เธทเธญเธ',
      createdAt: getTodayIsoDate(),
    },
    {
      id: 'plan-meter-ocr',
      title: 'เธฃเธฐเธเธเธเธ”เธกเธดเน€เธ•เธญเธฃเนเธเนเธณ-เนเธเธเธฃเนเธญเธกเธญเธญเธเนเธเนเธเนเธเธขเธญเธ”เธซเนเธญเธเธเธฑเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด',
      category: 'เธฃเธฐเธเธเนเธซเธกเน',
      stage: 'PLANNED',
      targetNote: 'เธ•เนเธญเธขเธญเธ”เธเธฒเธเธเธฒเธเธเธฃเธฐเธเธณเธซเธเนเธฒเธเธฒเธ เน€เธเธทเนเธญเธเธฒเธขเธเธนเนเธเธฑเธเธฃเธฐเธเธเนเธเนเธเธเนเธญเธกเธญเธฒเธเธฒเธฃ',
      createdAt: getTodayIsoDate(),
    },
  ],
  paymentProfile: {
    promptPayId: '0803848064',
    accountName: 'เธเธฒเธข เนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน',
    bankDetails: 'เธเธฃเนเธญเธกเน€เธเธขเน 02-000-TECH (ฝ่ายปฏิบัติการกลาง) (เธชเนเธเธเธเนเธฒเธขเธ•เธฒเธกเธขเธญเธ”เธเธดเธฅเธญเธฑเธ•เนเธเธกเธฑเธ•เธด)',
    defaultDepositPercent: 50,
    motoBookingDepositThb: 1000,
  },
  expenses: [
    {
      id: 'exp-sample-line',
      date: getTodayIsoDate(),
      category: 'เธเนเธฒเนเธ”เน€เธกเธ/เนเธฎเธชเธ•เธดเนเธ',
      description: 'เธเนเธฒเธเธณเธฃเธธเธเธฃเธฑเธเธฉเธฒเน€เธเธฃเธทเนเธญเธเธกเธทเธญเธ—เธ”เธชเธญเธเนเธฅเธฐเนเธ”เน€เธกเธเธฃเธฐเธเธเธ•เธฑเธงเธญเธขเนเธฒเธ',
      amountThb: 450,
    },
  ],
};

export function validateQuotationDraft(
  draft: QuotationDraft
): SaasValidationResult<QuotationDraft> {
  const clientName = draft.clientName.trim();
  const projectTitle = draft.projectTitle.trim();
  const scopeSummary = draft.scopeSummary.trim();
  const oneTimePriceThb = Number(draft.oneTimePriceThb);
  const monthlyFeeThb = Number(draft.monthlyFeeThb);
  const monthlySetupFeeThb = Number(draft.monthlySetupFeeThb || 0);
  const validDays = Number(draft.validDays || 15);

  if (clientName.length < 2) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธทเนเธญเธฅเธนเธเธเนเธฒเธซเธฃเธทเธญเธเธฃเธดเธฉเธฑเธ— (เธญเธขเนเธฒเธเธเนเธญเธข 2 เธ•เธฑเธงเธญเธฑเธเธฉเธฃ)' };
  }
  if (projectTitle.length < 3) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธทเนเธญเธฃเธฐเธเธเธซเธฃเธทเธญเธฃเธฒเธขเธเธฒเธฃเธ—เธตเนเน€เธชเธเธญเธฃเธฒเธเธฒ' };
  }
  if (
    !Number.isFinite(oneTimePriceThb) ||
    oneTimePriceThb < 0 ||
    !Number.isFinite(monthlyFeeThb) ||
    monthlyFeeThb < 0 ||
    !Number.isFinite(monthlySetupFeeThb) ||
    monthlySetupFeeThb < 0
  ) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธฃเธฒเธเธฒเน€เธเนเธเธ•เธฑเธงเน€เธฅเธเธ—เธตเนเธ–เธนเธเธ•เนเธญเธ' };
  }
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > 180) {
    return { ok: false, error: 'เธญเธฒเธขเธธเนเธเน€เธชเธเธญเธฃเธฒเธเธฒเธ•เนเธญเธเธญเธขเธนเนเธฃเธฐเธซเธงเนเธฒเธ 1 เธ–เธถเธ 180 เธงเธฑเธ' };
  }

  return {
    ok: true,
    value: {
      clientName,
      clientContact: draft.clientContact.trim(),
      projectTitle,
      scopeSummary:
        scopeSummary ||
        'เธญเธญเธเนเธเธเนเธฅเธฐเธ•เธดเธ”เธ•เธฑเนเธเธฃเธฐเธเธเธเธฃเนเธญเธกเธเธนเนเธกเธทเธญเธเธฒเธฃเนเธเนเธเธฒเธเธเธเธเธฑเธเธเธต Google Workspace เธเธญเธเธฅเธนเธเธเนเธฒ',
      oneTimePriceThb: Math.round(oneTimePriceThb),
      monthlyFeeThb: Math.round(monthlyFeeThb),
      monthlySetupFeeThb: Math.round(monthlySetupFeeThb),
      validDays,
      optionFocus:
        draft.optionFocus === 'ONE_TIME' || draft.optionFocus === 'MONTHLY_SAAS'
          ? draft.optionFocus
          : 'BOTH',
      status:
        draft.status === 'SENT' || draft.status === 'ACCEPTED'
          ? draft.status
          : 'DRAFT',
      notes: draft.notes.trim(),
    },
  };
}

export function addQuotation(
  list: QuotationItem[],
  draft: QuotationDraft,
  todayIso: string = getTodayIsoDate()
): SaasValidationResult<QuotationItem[]> {
  const checked = validateQuotationDraft(draft);
  if (!checked.ok || !checked.value) {
    return { ok: false, error: checked.error };
  }

  const seq = String(list.length + 1).padStart(3, '0');
  const nextItem: QuotationItem = {
    id: `qt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    docNumber: `QT-${todayIso.replaceAll('-', '')}-${seq}`,
    createdDate: todayIso,
    ...checked.value,
  };

  return { ok: true, value: [nextItem, ...list] };
}

export function generatePreliminaryQuotationDocNumber(
  list: QuotationItem[],
  todayIso: string = getTodayIsoDate()
): string {
  const dateCompact = todayIso.replaceAll('-', '');
  const prefix = `QT-EST-${dateCompact}-`;
  const existingCount = list.filter((q) => q.docNumber.startsWith(prefix)).length;
  const seq = String(existingCount + 1).padStart(3, '0');
  return `${prefix}${seq}`;
}

export function upsertLeadQuotation(
  list: QuotationItem[],
  input: PreliminaryLeadInput,
  todayIso: string = getTodayIsoDate()
): { ok: boolean; value?: QuotationItem[]; created?: QuotationItem; error?: string } {
  const clientName = input.clientName.trim();
  const clientContact = input.clientContact.trim();
  if (clientName.length < 2) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธทเนเธญเธเธนเนเธ•เธดเธ”เธ•เนเธญเธซเธฃเธทเธญเธเธทเนเธญเธเธฃเธดเธฉเธฑเธ—/เธเธดเธ•เธดเธเธธเธเธเธฅ' };
  }
  if (clientContact.length < 3) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเน€เธเธญเธฃเนเนเธ—เธฃเธจเธฑเธเธ—เน เธซเธฃเธทเธญ LINE ID เน€เธเธทเนเธญเธฃเธฑเธเธเธฒเธฃเธ•เธดเธ”เธ•เนเธญเธเธฅเธฑเธ' };
  }

  const cleanIdempotencyKey = input.idempotencyKey?.trim() || undefined;
  const existingByIdem = cleanIdempotencyKey
    ? list.find((q) => q.idempotencyKey === cleanIdempotencyKey)
    : undefined;
  const existingByDoc = input.docNumber?.trim()
    ? list.find((q) => q.docNumber === input.docNumber!.trim())
    : undefined;
  const existing = existingByDoc || existingByIdem;
  const docNumber =
    existing?.docNumber ||
    input.docNumber?.trim() ||
    generatePreliminaryQuotationDocNumber(list, todayIso);

  const addonsSummary =
    input.selectedAddons.length > 0
      ? `\nเธเธฃเธดเธเธฒเธฃเน€เธชเธฃเธดเธกเธ—เธตเนเน€เธฅเธทเธญเธ: ${input.selectedAddons.join(' + ')}`
      : '';
  const scopeText = `${input.scopeItems.join(', ')}${addonsSummary}`.trim();
  const notesCombined = [
    `[เนเธเน€เธชเธเธญเธฃเธฒเธเธฒเน€เธเธทเนเธญเธเธ•เนเธ ${docNumber}] เธเนเธงเธเธฃเธฒเธเธฒเธเธฃเธฐเน€เธกเธดเธ: ${input.priceRangeDisplay}`,
    input.businessVertical ? `เธชเธฒเธขเธเธธเธฃเธเธดเธ: ${input.businessVertical}` : '',
    input.teamSizeBand ? `เธ—เธตเธกเธเธฒเธ: ${input.teamSizeBand} เธเธ` : '',
    input.recommendedTierId ? `เนเธเนเธเน€เธเธเนเธเธฐเธเธณ: ${input.recommendedTierId}` : '',
    input.attributionSummary ? `เธ—เธตเนเธกเธฒเนเธเธกเน€เธเธ: ${input.attributionSummary}` : '',
    input.pdpaConsentAt ? `เธขเธทเธเธขเธฑเธ PDPA: ${input.pdpaConsentAt}` : '',
    input.customerNote.trim() ? `เธซเธกเธฒเธขเน€เธซเธ•เธธเธฅเธนเธเธเนเธฒ: ${input.customerNote.trim()}` : '',
    input.confirmedByCustomer ? 'เธฅเธนเธเธเนเธฒเธเธ”เธชเนเธเธเธณเธเธญเนเธซเนเธเนเธฒเธเธขเธทเธเธขเธฑเธเธฃเธฒเธเธฒเธเธฃเธดเธเนเธฅเนเธง' : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const item: QuotationItem = {
    id: existing?.id || `qt-lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    docNumber,
    createdDate: existing?.createdDate || todayIso,
    validDays: 15,
    clientName,
    clientContact,
    projectTitle: input.packageName.trim(),
    scopeSummary: scopeText || input.packageName.trim(),
    oneTimePriceThb: Math.max(0, Math.round(input.estimatedBasePriceThb || 0)),
    monthlyFeeThb: Math.max(0, Math.round(input.estimatedMonthlyThb || 0)),
    monthlySetupFeeThb: 0,
    optionFocus:
      input.estimatedMonthlyThb > 0 && input.estimatedBasePriceThb === 0
        ? 'MONTHLY_SAAS'
        : input.estimatedMonthlyThb > 0
          ? 'BOTH'
          : 'ONE_TIME',
    status: 'DRAFT',
    notes: notesCombined,
    stage: 'LEAD',
    priceRangeDisplay: input.priceRangeDisplay,
    selectedAddons: [...input.selectedAddons],
    sourcePackageName: input.packageName.trim(),
    leadRequestConfirmed: Boolean(input.confirmedByCustomer || existing?.leadRequestConfirmed),
    ...(cleanIdempotencyKey ? { idempotencyKey: cleanIdempotencyKey } : {}),
    ...(input.pdpaConsentAt ? { pdpaConsentAt: input.pdpaConsentAt } : {}),
    ...(input.businessVertical ? { businessVertical: input.businessVertical } : {}),
    ...(input.teamSizeBand ? { teamSizeBand: input.teamSizeBand } : {}),
    ...(input.recommendedTierId ? { recommendedTierId: input.recommendedTierId } : {}),
    ...(input.attributionSummary ? { attributionSummary: input.attributionSummary } : {}),
  };

  const nextList = existing
    ? list.map((q) => (q.id === existing.id ? item : q))
    : [item, ...list];

  return { ok: true, value: nextList, created: item };
}

export function updateQuotationStatus(
  list: QuotationItem[],
  id: string,
  status: QuotationStatus
): QuotationItem[] {
  return list.map((q) => (q.id === id ? { ...q, status } : q));
}

export function removeQuotation(list: QuotationItem[], id: string): QuotationItem[] {
  return list.filter((q) => q.id !== id);
}

export function upsertBillingRecord(
  history: BillingRecord[],
  app: Pick<SaasAppItem, 'id' | 'appName' | 'companyName' | 'monthlyFeeThb' | 'dueDay'>,
  billingMonth: string,
  status: BillingRecordStatus,
  note?: string,
  todayIso: string = getTodayIsoDate()
): BillingRecord[] {
  const existingIdx = history.findIndex(
    (b) => b.appId === app.id && b.billingMonth === billingMonth
  );

  if (existingIdx >= 0) {
    return history.map((b, idx) =>
      idx === existingIdx
        ? {
            ...b,
            amountThb: app.monthlyFeeThb,
            status,
            paidAt: status === 'PAID' ? b.paidAt || todayIso : b.paidAt,
            note: note !== undefined ? note : b.note,
          }
        : b
    );
  }

  const seq = String(history.length + 1).padStart(3, '0');
  const nextRecord: BillingRecord = {
    id: `bill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    appId: app.id,
    appName: app.appName,
    companyName: app.companyName,
    billingMonth,
    amountThb: app.monthlyFeeThb,
    status,
    paidAt: status === 'PAID' ? todayIso : undefined,
    dueDay: app.dueDay,
    invoiceRef: `INV-${billingMonth.replaceAll('-', '')}-${seq}`,
    note: note || (status === 'PAID' ? 'เธขเธทเธเธขเธฑเธเธฃเธฑเธเธเธณเธฃเธฐเน€เธเธดเธเธฃเธฒเธขเน€เธ”เธทเธญเธเนเธฅเนเธง' : 'เธญเธญเธเนเธเนเธเนเธเธซเธเธตเนเธเธฃเธฐเธเธณเธฃเธญเธเน€เธ”เธทเธญเธ'),
  };

  return [nextRecord, ...history];
}

export function removeBillingRecord(
  history: BillingRecord[],
  id: string
): BillingRecord[] {
  return history.filter((b) => b.id !== id);
}

export function computeBillingCollectedTotal(history: BillingRecord[]): number {
  return history.reduce(
    (sum, r) => (r.status === 'PAID' && Number.isFinite(r.amountThb) ? sum + r.amountThb : sum),
    0
  );
}

export function getWarrantyAlerts(
  apps: SaasAppItem[],
  maStatusByAppId: Record<string, MaFollowUpState>,
  nowDate: Date = new Date()
): WarrantyAlertItem[] {
  return apps
    .filter((a) => a.dealType === 'ONE_TIME')
    .map((app) => {
      const warranty = computeWarrantyStatus(
        app.handoverDate,
        app.warrantyDays,
        nowDate
      );
      const maState: MaFollowUpState = maStatusByAppId[app.id] || 'NONE';
      const isUrgent =
        maState !== 'RENEWED' &&
        (warranty.state === 'EXPIRING_SOON' || warranty.state === 'EXPIRED');
      return { app, warranty, maState, isUrgent };
    })
    .sort((a, b) => a.warranty.daysRemaining - b.warranty.daysRemaining);
}

export function buildMaRenewalLineMessage(
  app: Pick<SaasAppItem, 'appName' | 'companyName'>,
  warranty: WarrantyStatusInfo
): string {
  const statusPhrase =
    warranty.state === 'EXPIRED'
      ? `เธเธฃเธเธฃเธฐเธขเธฐเธฃเธฑเธเธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ ${warranty.totalDays} เธงเธฑเธเนเธฅเนเธง (เธชเธดเนเธเธชเธธเธ” ${warranty.warrantyEndDate})`
      : `เนเธเธฅเนเธเธฃเธเธเธณเธซเธเธ”เธฃเธฑเธเธเธฃเธฐเธเธฑเธเนเธเนเธเธฑเนเธ ${warranty.totalDays} เธงเธฑเธเนเธเธญเธตเธ ${warranty.daysRemaining} เธงเธฑเธ (เธชเธดเนเธเธชเธธเธ” ${warranty.warrantyEndDate})`;
  return `เธชเธงเธฑเธชเธ”เธตเธเธฃเธฑเธ เธ—เธฒเธเธเธธเธ“เนเธชเธ เธ“เธงเธดเธเธเนเธเธญเธญเธเธธเธเธฒเธ•เนเธเนเธเธญเธฑเธเน€เธ”เธ•เธชเธณเธซเธฃเธฑเธเธฃเธฐเธเธ "${app.appName}" (${app.companyName}) เธเธ“เธฐเธเธตเน${statusPhrase} เธซเธฒเธเธ—เธฒเธเธญเธฒเธเธฒเธฃเนเธเนเธเธฒเธเธฃเธฒเธเธฃเธทเนเธเธซเธฃเธทเธญเธ•เนเธญเธเธเธฒเธฃเธ•เนเธญเธชเธฑเธเธเธฒเธ”เธนเนเธฅเธฃเธฐเธเธเธฃเธฒเธขเธเธต (MA) / เน€เธเธดเนเธกเธเธตเน€เธเธญเธฃเนเน€เธชเธฃเธดเธก เธชเธฒเธกเธฒเธฃเธ–เนเธเนเธเนเธ”เนเน€เธฅเธขเธเธฐเธเธฃเธฑเธ เธขเธดเธเธ”เธตเธ”เธนเนเธฅเธ•เนเธญเน€เธเธทเนเธญเธเธเธฃเธฑเธ`;
}

export function addFuturePlan(
  list: FuturePlanItem[],
  draft: { title: string; category: FuturePlanCategory; targetNote: string },
  todayIso: string = getTodayIsoDate()
): SaasValidationResult<FuturePlanItem[]> {
  const title = draft.title.trim();
  if (title.length < 3) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธทเนเธญเนเธเธเธเธฒเธเธซเธฃเธทเธญเนเธกเธ”เธนเธฅเนเธซเธกเน (เธญเธขเนเธฒเธเธเนเธญเธข 3 เธ•เธฑเธงเธญเธฑเธเธฉเธฃ)' };
  }
  const next: FuturePlanItem = {
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    category: draft.category,
    stage: 'PLANNED',
    targetNote: draft.targetNote.trim(),
    createdAt: todayIso,
  };
  return { ok: true, value: [next, ...list] };
}

export function cycleFuturePlanStage(
  list: FuturePlanItem[],
  id: string
): FuturePlanItem[] {
  const order: FuturePlanStage[] = ['PLANNED', 'BUILDING', 'READY'];
  return list.map((item) => {
    if (item.id !== id) return item;
    const nextIdx = (order.indexOf(item.stage) + 1) % order.length;
    return { ...item, stage: order[nextIdx] };
  });
}

export function removeFuturePlan(
  list: FuturePlanItem[],
  id: string
): FuturePlanItem[] {
  return list.filter((p) => p.id !== id);
}

export function updatePaymentProfile(
  draft: PaymentProfile
): SaasValidationResult<PaymentProfile> {
  const checked = validatePromptPayId(draft.promptPayId);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }
  const deposit = Number(draft.defaultDepositPercent);
  if (!Number.isInteger(deposit) || deposit < 0 || deposit > 100) {
    return { ok: false, error: 'เน€เธเธญเธฃเนเน€เธเนเธเธ•เนเธกเธฑเธ”เธเธณเธ•เนเธญเธเธญเธขเธนเนเธฃเธฐเธซเธงเนเธฒเธ 0 เธ–เธถเธ 100%' };
  }
  const motoBookingDepositThb = Math.round(Number(draft.motoBookingDepositThb ?? 1000));
  if (
    !Number.isFinite(motoBookingDepositThb) ||
    motoBookingDepositThb < 0 ||
    motoBookingDepositThb > 100000
  ) {
    return { ok: false, error: 'เธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ–เธกเธทเธญ 2 เธ•เนเธญเธเธญเธขเธนเนเธฃเธฐเธซเธงเนเธฒเธ 0 เธ–เธถเธ 100,000 เธเธฒเธ—' };
  }
  return {
    ok: true,
    value: {
      promptPayId: checked.normalized || '',
      accountName: draft.accountName.trim() || 'เธเธฒเธข เนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน',
      bankDetails: draft.bankDetails.trim(),
      defaultDepositPercent: deposit,
      motoBookingDepositThb,
    },
  };
}

export function addExpense(
  list: ExpenseItem[],
  draft: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amountThb: number;
  }
): SaasValidationResult<ExpenseItem[]> {
  const description = draft.description.trim();
  const amountThb = Number(draft.amountThb);
  if (description.length < 2) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธฃเธฒเธขเธฅเธฐเน€เธญเธตเธขเธ”เธฃเธฒเธขเธเนเธฒเธข' };
  }
  if (!Number.isFinite(amountThb) || amountThb <= 0) {
    return { ok: false, error: 'เธเธฃเธธเธ“เธฒเธฃเธฐเธเธธเธเธณเธเธงเธเน€เธเธดเธเธฃเธฒเธขเธเนเธฒเธขเธกเธฒเธเธเธงเนเธฒ 0 เธเธฒเธ—' };
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(draft.date)
    ? draft.date
    : getTodayIsoDate();

  const next: ExpenseItem = {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date,
    category: draft.category,
    description,
    amountThb: Math.round(amountThb),
  };
  return { ok: true, value: [next, ...list] };
}

export function removeExpense(list: ExpenseItem[], id: string): ExpenseItem[] {
  return list.filter((e) => e.id !== id);
}

export function computeFinanceSummary(
  apps: SaasAppItem[],
  billingHistory: BillingRecord[],
  expenses: ExpenseItem[],
  yearFilter?: string // e.g. '2026' or 'ALL'
): FinanceSummary {
  const matchesYear = (iso?: string) =>
    !yearFilter || yearFilter === 'ALL' || Boolean(iso && iso.startsWith(yearFilter));

  const oneTimeIncomeThb = apps.reduce((sum, a) => {
    if (a.dealType !== 'ONE_TIME') return sum;
    if (!matchesYear(a.handoverDate)) return sum;
    return sum + (Number.isFinite(a.salePriceThb) ? a.salePriceThb : 0);
  }, 0);

  const recurringIncomeThb = billingHistory.reduce((sum, b) => {
    if (b.status !== 'PAID') return sum;
    if (!matchesYear(b.paidAt || b.billingMonth)) return sum;
    return sum + (Number.isFinite(b.amountThb) ? b.amountThb : 0);
  }, 0);

  const totalExpensesThb = expenses.reduce((sum, e) => {
    if (!matchesYear(e.date)) return sum;
    return sum + (Number.isFinite(e.amountThb) ? e.amountThb : 0);
  }, 0);

  const totalIncomeThb = oneTimeIncomeThb + recurringIncomeThb;
  return {
    oneTimeIncomeThb,
    recurringIncomeThb,
    totalIncomeThb,
    totalExpensesThb,
    netProfitThb: totalIncomeThb - totalExpensesThb,
  };
}

/**
 * Escapes CSV cells safely, including formula-injection neutralization (=, +, -, @).
 */
function escapeSafeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function buildFinanceLedgerCsv(
  apps: SaasAppItem[],
  billingHistory: BillingRecord[],
  expenses: ExpenseItem[]
): string {
  const headers = ['เธงเธฑเธเธ—เธตเน', 'เธเธฃเธฐเน€เธ เธ—', 'เธซเธกเธงเธ”เธซเธกเธนเน', 'เธฃเธฒเธขเธเธฒเธฃ', 'เธฃเธฒเธขเธฃเธฑเธ (เธเธฒเธ—)', 'เธฃเธฒเธขเธเนเธฒเธข (เธเธฒเธ—)'];
  const rows: string[][] = [];

  for (const app of apps) {
    if (app.dealType === 'ONE_TIME') {
      rows.push([
        app.handoverDate,
        'เธฃเธฒเธขเธฃเธฑเธ',
        'เธเธฒเธขเธเธฒเธ”เนเธเนเธ” (One-Time)',
        `${app.companyName} โ€” ${app.appName}`,
        String(app.salePriceThb),
        '0',
      ]);
    }
  }

  for (const bill of billingHistory) {
    if (bill.status === 'PAID') {
      rows.push([
        bill.paidAt || `${bill.billingMonth}-01`,
        'เธฃเธฒเธขเธฃเธฑเธ',
        'เธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ (Monthly SaaS)',
        `${bill.invoiceRef} ยท ${bill.companyName} (${bill.billingMonth})`,
        String(bill.amountThb),
        '0',
      ]);
    }
  }

  for (const exp of expenses) {
    rows.push([
      exp.date,
      'เธฃเธฒเธขเธเนเธฒเธข',
      exp.category,
      exp.description,
      '0',
      String(exp.amountThb),
    ]);
  }

  rows.sort((a, b) => b[0].localeCompare(a[0]));

  const summary = computeFinanceSummary(apps, billingHistory, expenses);
  rows.push([
    '',
    'เธชเธฃเธธเธเธฃเธงเธก',
    'เธเธณเนเธฃเธชเธธเธ—เธเธด (Net Profit)',
    `เธฃเธฒเธขเธฃเธฑเธเธฃเธงเธก ${summary.totalIncomeThb} - เธฃเธฒเธขเธเนเธฒเธขเธฃเธงเธก ${summary.totalExpensesThb} = ${summary.netProfitThb}`,
    String(summary.totalIncomeThb),
    String(summary.totalExpensesThb),
  ]);

  const lines = [
    headers.map(escapeSafeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeSafeCsvCell).join(',')),
  ];
  return `\uFEFF${lines.join('\n')}\n`;
}

export function parseStoredOwnerExtras(raw: string | null): OwnerWorkspaceExtras {
  if (!raw) return INITIAL_OWNER_EXTRAS;
  try {
    const parsed = JSON.parse(raw) as Partial<OwnerWorkspaceExtras>;
    const rawPay = parsed.paymentProfile;
    const paymentProfile: PaymentProfile =
      rawPay && typeof rawPay === 'object'
        ? {
            promptPayId:
              typeof rawPay.promptPayId === 'string'
                ? rawPay.promptPayId
                : INITIAL_OWNER_EXTRAS.paymentProfile.promptPayId,
            accountName:
              typeof rawPay.accountName === 'string' && rawPay.accountName.trim()
                ? rawPay.accountName
                : INITIAL_OWNER_EXTRAS.paymentProfile.accountName,
            bankDetails:
              typeof rawPay.bankDetails === 'string'
                ? rawPay.bankDetails
                : INITIAL_OWNER_EXTRAS.paymentProfile.bankDetails,
            defaultDepositPercent:
              typeof rawPay.defaultDepositPercent === 'number' &&
              Number.isInteger(rawPay.defaultDepositPercent)
                ? rawPay.defaultDepositPercent
                : 50,
            motoBookingDepositThb:
              typeof rawPay.motoBookingDepositThb === 'number' &&
              Number.isFinite(rawPay.motoBookingDepositThb) &&
              rawPay.motoBookingDepositThb >= 0
                ? Math.round(rawPay.motoBookingDepositThb)
                : 1000,
          }
        : INITIAL_OWNER_EXTRAS.paymentProfile;

    return {
      quotations: Array.isArray(parsed.quotations)
        ? parsed.quotations
        : INITIAL_OWNER_EXTRAS.quotations,
      billingHistory: Array.isArray(parsed.billingHistory)
        ? parsed.billingHistory
        : INITIAL_OWNER_EXTRAS.billingHistory,
      maStatusByAppId:
        parsed.maStatusByAppId && typeof parsed.maStatusByAppId === 'object'
          ? (parsed.maStatusByAppId as Record<string, MaFollowUpState>)
          : {},
      futurePlans: Array.isArray(parsed.futurePlans)
        ? parsed.futurePlans
        : INITIAL_OWNER_EXTRAS.futurePlans,
      paymentProfile,
      expenses: Array.isArray(parsed.expenses)
        ? parsed.expenses
        : INITIAL_OWNER_EXTRAS.expenses,
    };
  } catch {
    return INITIAL_OWNER_EXTRAS;
  }
}

export function exportFullOwnerBackupJson(
  apps: SaasAppItem[],
  extras: OwnerWorkspaceExtras,
  hub?: unknown,
  serviceCatalog?: unknown
): string {
  return JSON.stringify(
    {
      schema: 'sophonwit-code-sales-and-saas-control',
      version: 6,
      exportedAt: new Date().toISOString(),
      apps,
      extras,
      ...(hub ? { hub } : {}),
      ...(serviceCatalog ? { serviceCatalog } : {}),
    },
    null,
    2
  );
}

export function getInvoiceOrCurrentMonth(billingMonth?: string): string {
  if (billingMonth && /^\d{4}-\d{2}$/.test(billingMonth)) return billingMonth;
  return getCurrentYearMonth();
}

