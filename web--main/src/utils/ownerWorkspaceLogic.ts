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
  | 'ระบบใหม่'
  | 'บริการเสริม MA'
  | 'แผนการตลาด'
  | 'ปรับปรุงเครื่องมือ';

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
  | 'ค่าโดเมน/โฮสติ้ง'
  | 'ค่า LINE OA / API'
  | 'ค่าเดินทาง/หน้างาน'
  | 'อุปกรณ์/ซอฟต์แวร์'
  | 'อื่นๆ';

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
      clientName: 'นิติบุคคลอาคารชุด เดอะเรสซิเดนซ์',
      clientContact: 'ผู้จัดการนิติบุคคลอาคารชุด',
      projectTitle: 'ระบบแจ้งซ่อมอาคาร, คลังอะไหล่, ใบเสนอราคา และแจ้งเตือน LINE OA',
      scopeSummary:
        'ระบบ Web App ใช้งานบนมือถือและคอมพิวเตอร์, บันทึกงานซ่อม/PM, ตัดสต็อกอะไหล่, ออกใบเสนอราคา และแจ้งเตือนผ่าน LINE OA',
      oneTimePriceThb: 18500,
      monthlyFeeThb: 3500,
      monthlySetupFeeThb: 2500,
      optionFocus: 'BOTH',
      status: 'SENT',
      notes: 'แบบขายขาดรวมติดตั้งบนบัญชีลูกค้า + ประกันแก้บั๊ก 30 วัน / แบบรายเดือนรวมดูแลปรับแก้และสำรองข้อมูลตลอดอายุสัญญา',
    },
  ],
  billingHistory: [
    {
      id: 'bill-prev-1',
      appId: 'saas-maintenance-cloud',
      appName: 'ระบบงานช่างและคลังอะไหล่ (Monthly SaaS)',
      companyName: 'นิติบุคคลอาคารชุด (ตัวอย่างรายเดือน)',
      billingMonth: getPreviousYearMonth(),
      amountThb: 3500,
      status: 'PAID',
      paidAt: `${getPreviousYearMonth()}-05`,
      dueDay: 5,
      invoiceRef: `INV-${getPreviousYearMonth().replaceAll('-', '')}-001`,
      note: 'โอนชำระตรงรอบบิลเรียบร้อย',
    },
  ],
  maStatusByAppId: {},
  futurePlans: [
    {
      id: 'plan-ma-annual',
      title: 'แพ็กเกจสัญญาดูแลระบบรายปี (Annual MA) สำหรับลูกค้าซื้อขาด',
      category: 'บริการเสริม MA',
      stage: 'READY',
      targetNote: 'เสนอราคา 4,500–6,000 บาท/ปี หลังครบประกันแก้บั๊ก 30 วัน ครอบคลุมแก้บั๊กและปรับรายงาน',
      createdAt: getTodayIsoDate(),
    },
    {
      id: 'plan-fire-alert',
      title: 'โมดูลแจ้งเตือนรอบตรวจเช็กถังดับเพลิง & Fire Pump อัตโนมัติผ่าน LINE',
      category: 'ระบบใหม่',
      stage: 'BUILDING',
      targetNote: 'เพิ่มมูลค่าขายเสริมให้คอนโดและอาคารสำนักงานที่ต้องตรวจความปลอดภัยประจำเดือน',
      createdAt: getTodayIsoDate(),
    },
    {
      id: 'plan-meter-ocr',
      title: 'ระบบจดมิเตอร์น้ำ-ไฟพร้อมออกใบแจ้งยอดห้องพักอัตโนมัติ',
      category: 'ระบบใหม่',
      stage: 'PLANNED',
      targetNote: 'ต่อยอดจากงานประจำหน้างาน เพื่อขายคู่กับระบบแจ้งซ่อมอาคาร',
      createdAt: getTodayIsoDate(),
    },
  ],
  paymentProfile: {
    promptPayId: '0803848064',
    accountName: 'นาย โสภณวิชญ์ สุขสวัสดิ์',
    bankDetails: 'พร้อมเพย์ 02-000-TECH (ฝ่ายปฏิบัติการกลาง) (สแกนจ่ายตามยอดบิลอัตโนมัติ)',
    defaultDepositPercent: 50,
    motoBookingDepositThb: 1000,
  },
  expenses: [
    {
      id: 'exp-sample-line',
      date: getTodayIsoDate(),
      category: 'ค่าโดเมน/โฮสติ้ง',
      description: 'ค่าบำรุงรักษาเครื่องมือทดสอบและโดเมนระบบตัวอย่าง',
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
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้าหรือบริษัท (อย่างน้อย 2 ตัวอักษร)' };
  }
  if (projectTitle.length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อระบบหรือรายการที่เสนอราคา' };
  }
  if (
    !Number.isFinite(oneTimePriceThb) ||
    oneTimePriceThb < 0 ||
    !Number.isFinite(monthlyFeeThb) ||
    monthlyFeeThb < 0 ||
    !Number.isFinite(monthlySetupFeeThb) ||
    monthlySetupFeeThb < 0
  ) {
    return { ok: false, error: 'กรุณาระบุราคาเป็นตัวเลขที่ถูกต้อง' };
  }
  if (!Number.isInteger(validDays) || validDays < 1 || validDays > 180) {
    return { ok: false, error: 'อายุใบเสนอราคาต้องอยู่ระหว่าง 1 ถึง 180 วัน' };
  }

  return {
    ok: true,
    value: {
      clientName,
      clientContact: draft.clientContact.trim(),
      projectTitle,
      scopeSummary:
        scopeSummary ||
        'ออกแบบและติดตั้งระบบพร้อมคู่มือการใช้งานบนบัญชี Google Workspace ของลูกค้า',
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
    return { ok: false, error: 'กรุณาระบุชื่อผู้ติดต่อหรือชื่อบริษัท/นิติบุคคล' };
  }
  if (clientContact.length < 3) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ หรือ LINE ID เพื่อรับการติดต่อกลับ' };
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
      ? `\nบริการเสริมที่เลือก: ${input.selectedAddons.join(' + ')}`
      : '';
  const scopeText = `${input.scopeItems.join(', ')}${addonsSummary}`.trim();
  const notesCombined = [
    `[ใบเสนอราคาเบื้องต้น ${docNumber}] ช่วงราคาประเมิน: ${input.priceRangeDisplay}`,
    input.businessVertical ? `สายธุรกิจ: ${input.businessVertical}` : '',
    input.teamSizeBand ? `ทีมงาน: ${input.teamSizeBand} คน` : '',
    input.recommendedTierId ? `แพ็กเกจแนะนำ: ${input.recommendedTierId}` : '',
    input.attributionSummary ? `ที่มาแคมเปญ: ${input.attributionSummary}` : '',
    input.pdpaConsentAt ? `ยืนยัน PDPA: ${input.pdpaConsentAt}` : '',
    input.customerNote.trim() ? `หมายเหตุลูกค้า: ${input.customerNote.trim()}` : '',
    input.confirmedByCustomer ? 'ลูกค้ากดส่งคำขอให้ช่างยืนยันราคาจริงแล้ว' : '',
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
    note: note || (status === 'PAID' ? 'ยืนยันรับชำระเงินรายเดือนแล้ว' : 'ออกใบแจ้งหนี้ประจำรอบเดือน'),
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
      ? `ครบระยะรับประกันแก้บั๊ก ${warranty.totalDays} วันแล้ว (สิ้นสุด ${warranty.warrantyEndDate})`
      : `ใกล้ครบกำหนดรับประกันแก้บั๊ก ${warranty.totalDays} วันในอีก ${warranty.daysRemaining} วัน (สิ้นสุด ${warranty.warrantyEndDate})`;
  return `สวัสดีครับ ทางคุณโสภณวิชญ์ขออนุญาตแจ้งอัปเดตสำหรับระบบ "${app.appName}" (${app.companyName}) ขณะนี้${statusPhrase} หากทางอาคารใช้งานราบรื่นหรือต้องการต่อสัญญาดูแลระบบรายปี (MA) / เพิ่มฟีเจอร์เสริม สามารถแจ้งได้เลยนะครับ ยินดีดูแลต่อเนื่องครับ`;
}

export function addFuturePlan(
  list: FuturePlanItem[],
  draft: { title: string; category: FuturePlanCategory; targetNote: string },
  todayIso: string = getTodayIsoDate()
): SaasValidationResult<FuturePlanItem[]> {
  const title = draft.title.trim();
  if (title.length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อแผนงานหรือโมดูลใหม่ (อย่างน้อย 3 ตัวอักษร)' };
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
    return { ok: false, error: 'เปอร์เซ็นต์มัดจำต้องอยู่ระหว่าง 0 ถึง 100%' };
  }
  const motoBookingDepositThb = Math.round(Number(draft.motoBookingDepositThb ?? 1000));
  if (
    !Number.isFinite(motoBookingDepositThb) ||
    motoBookingDepositThb < 0 ||
    motoBookingDepositThb > 100000
  ) {
    return { ok: false, error: 'ยอดมัดจำจองรถมือ 2 ต้องอยู่ระหว่าง 0 ถึง 100,000 บาท' };
  }
  return {
    ok: true,
    value: {
      promptPayId: checked.normalized || '',
      accountName: draft.accountName.trim() || 'นาย โสภณวิชญ์ สุขสวัสดิ์',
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
    return { ok: false, error: 'กรุณาระบุรายละเอียดรายจ่าย' };
  }
  if (!Number.isFinite(amountThb) || amountThb <= 0) {
    return { ok: false, error: 'กรุณาระบุจำนวนเงินรายจ่ายมากกว่า 0 บาท' };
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
  const headers = ['วันที่', 'ประเภท', 'หมวดหมู่', 'รายการ', 'รายรับ (บาท)', 'รายจ่าย (บาท)'];
  const rows: string[][] = [];

  for (const app of apps) {
    if (app.dealType === 'ONE_TIME') {
      rows.push([
        app.handoverDate,
        'รายรับ',
        'ขายขาดโค้ด (One-Time)',
        `${app.companyName} — ${app.appName}`,
        String(app.salePriceThb),
        '0',
      ]);
    }
  }

  for (const bill of billingHistory) {
    if (bill.status === 'PAID') {
      rows.push([
        bill.paidAt || `${bill.billingMonth}-01`,
        'รายรับ',
        'ดูแลรายเดือน (Monthly SaaS)',
        `${bill.invoiceRef} · ${bill.companyName} (${bill.billingMonth})`,
        String(bill.amountThb),
        '0',
      ]);
    }
  }

  for (const exp of expenses) {
    rows.push([
      exp.date,
      'รายจ่าย',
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
    'สรุปรวม',
    'กำไรสุทธิ (Net Profit)',
    `รายรับรวม ${summary.totalIncomeThb} - รายจ่ายรวม ${summary.totalExpensesThb} = ${summary.netProfitThb}`,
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

