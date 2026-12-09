export type DealType = 'ONE_TIME' | 'MONTHLY_SAAS';
export type SaasSystemStatus = 'ACTIVE' | 'SUSPENDED';
export type BillingPaymentState = 'PAID' | 'PENDING' | 'OVERDUE';

export type HandoverStepKey =
  | 'transfer_sheet'
  | 'transfer_drive'
  | 'deploy_gas_client'
  | 'setup_line_oa'
  | 'run_reset_client'
  | 'handover_master_pw';

export interface HandoverChecklist {
  transfer_sheet: boolean;
  transfer_drive: boolean;
  deploy_gas_client: boolean;
  setup_line_oa: boolean;
  run_reset_client: boolean;
  handover_master_pw: boolean;
}

export const HANDOVER_CHECKLIST_STEPS: {
  key: HandoverStepKey;
  label: string;
}[] = [
  { key: 'transfer_sheet', label: 'โอนสิทธิ์ Google Sheets ให้บัญชีลูกค้า' },
  { key: 'transfer_drive', label: 'โอนสิทธิ์โฟลเดอร์ Google Drive และไฟล์แนบ' },
  { key: 'deploy_gas_client', label: 'ติดตั้งและส่งมอบซอร์สโค้ดบนบัญชีลูกค้า' },
  { key: 'setup_line_oa', label: 'ตั้งค่า LINE OA และการแจ้งเตือนของลูกค้า' },
  { key: 'run_reset_client', label: 'ล้างข้อมูลทดสอบและตั้งต้นฐานข้อมูลใหม่ให้ลูกค้า' },
  { key: 'handover_master_pw', label: 'ส่งมอบรหัสผ่านหลัก (Settings) และลบสำเนาเดิม' },
];

export interface SaasAppItem {
  id: string;
  dealType: DealType;
  appName: string;
  companyName: string;
  clientContact?: string;
  projectNotes?: string;
  // One-Time License fields
  salePriceThb: number;
  handoverDate: string; // YYYY-MM-DD
  warrantyDays: number;
  handoverChecklist: HandoverChecklist;
  // Monthly Maintenance / SaaS fields (100% local in-app management, zero external API)
  monthlyFeeThb: number;
  dueDay: number;
  status: SaasSystemStatus;
  paymentState: BillingPaymentState;
  paidMonth?: string;
  lastUpdatedAt?: string;
  // MA Contract Renewal fields
  maEndDate?: string; // YYYY-MM-DD
  maRenewalFeeThb?: number;
}

export interface SaasAppDraft {
  dealType: DealType;
  appName: string;
  companyName: string;
  clientContact?: string;
  projectNotes?: string;
  salePriceThb: number;
  handoverDate: string;
  warrantyDays: number;
  monthlyFeeThb: number;
  dueDay: number;
  maEndDate?: string;
  maRenewalFeeThb?: number;
}

export interface WarrantyStatusInfo {
  handoverDate: string;
  warrantyEndDate: string;
  totalDays: number;
  daysRemaining: number;
  state: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED';
  label: string;
}

export interface ChecklistProgressInfo {
  completed: number;
  total: number;
  isComplete: boolean;
}

export interface SaasSummaryMetrics {
  totalOneTimeSales: number;
  oneTimeCount: number;
  activeWarrantyCount: number;
  incompleteHandoverCount: number;
  totalMrr: number;
  activeMrr: number;
  monthlyCount: number;
  totalApps: number;
  activeCount: number;
  suspendedCount: number;
  pendingPaymentCount: number;
}

export interface SaasValidationResult<T> {
  ok: boolean;
  error?: string;
  value?: T;
}

export const SAAS_STORAGE_KEY = 'sophonwit_saas_control_v1';

export function createEmptyChecklist(): HandoverChecklist {
  return {
    transfer_sheet: false,
    transfer_drive: false,
    deploy_gas_client: false,
    setup_line_oa: false,
    run_reset_client: false,
    handover_master_pw: false,
  };
}

export function getTodayIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentYearMonth(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function computeWarrantyStatus(
  handoverDateIso: string,
  warrantyDays: number = 30,
  nowDate: Date = new Date()
): WarrantyStatusInfo {
  const safeDays =
    Number.isInteger(warrantyDays) && warrantyDays > 0 ? warrantyDays : 30;
  const parts = handoverDateIso.split('-').map(Number);
  const startUtc =
    parts.length === 3 &&
    Number.isInteger(parts[0]) &&
    Number.isInteger(parts[1]) &&
    Number.isInteger(parts[2])
      ? Date.UTC(parts[0], parts[1] - 1, parts[2])
      : Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());

  const endUtc = startUtc + safeDays * 24 * 60 * 60 * 1000;
  const todayUtc = Date.UTC(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );

  const daysRemaining = Math.ceil((endUtc - todayUtc) / (24 * 60 * 60 * 1000));
  const endObj = new Date(endUtc);
  const warrantyEndDate = `${endObj.getUTCFullYear()}-${String(
    endObj.getUTCMonth() + 1
  ).padStart(2, '0')}-${String(endObj.getUTCDate()).padStart(2, '0')}`;

  if (daysRemaining <= 0) {
    return {
      handoverDate: handoverDateIso,
      warrantyEndDate,
      totalDays: safeDays,
      daysRemaining: 0,
      state: 'EXPIRED',
      label: `หมดประกันแก้บั๊ก ${safeDays} วันแล้ว`,
    };
  }

  if (daysRemaining <= 7) {
    return {
      handoverDate: handoverDateIso,
      warrantyEndDate,
      totalDays: safeDays,
      daysRemaining,
      state: 'EXPIRING_SOON',
      label: `ใกล้หมดประกัน (เหลือ ${daysRemaining} วัน)`,
    };
  }

  return {
    handoverDate: handoverDateIso,
    warrantyEndDate,
    totalDays: safeDays,
    daysRemaining,
    state: 'ACTIVE',
    label: `อยู่ในประกันแก้บั๊ก (เหลือ ${daysRemaining} วัน)`,
  };
}

export function computeChecklistProgress(
  checklist: HandoverChecklist
): ChecklistProgressInfo {
  const total = HANDOVER_CHECKLIST_STEPS.length;
  const completed = HANDOVER_CHECKLIST_STEPS.filter((step) =>
    Boolean(checklist[step.key])
  ).length;
  return {
    completed,
    total,
    isComplete: completed === total,
  };
}

export const INITIAL_SAAS_APPS: SaasAppItem[] = [
  {
    id: 'proj-galaxy-staff-onetime',
    dealType: 'ONE_TIME',
    appName: 'ระบบงานช่าง - Galaxy STAFF Service',
    companyName: 'Galaxy Place',
    clientContact: 'ฝ่ายบริหารอาคาร Galaxy Place',
    projectNotes:
      'ระบบงานซ่อมอาคาร, คลังอะไหล่, ใบเสนอราคา, จัดการพนักงาน และแจ้งเตือนผ่าน LINE OA ครบชุด',
    salePriceThb: 18000,
    handoverDate: getTodayIsoDate(),
    warrantyDays: 30,
    handoverChecklist: {
      transfer_sheet: true,
      transfer_drive: true,
      deploy_gas_client: true,
      setup_line_oa: true,
      run_reset_client: false,
      handover_master_pw: false,
    },
    monthlyFeeThb: 0,
    dueDay: 1,
    status: 'ACTIVE',
    paymentState: 'PAID',
    paidMonth: getCurrentYearMonth(),
  },
  {
    id: 'saas-maintenance-cloud',
    dealType: 'MONTHLY_SAAS',
    appName: 'ระบบงานช่างและคลังอะไหล่ (ดูแลรายเดือน MA)',
    companyName: 'นิติบุคคลอาคารชุด (ตัวอย่างรายเดือน)',
    clientContact: 'ผู้จัดการอาคาร',
    projectNotes:
      'ดูแลความเสถียรระบบแจ้งซ่อม คลังอะไหล่ และอัปเดตเอกสารประจำเดือน (จัดการสถานะและออกใบแจ้งหนี้บนหน้าแอปได้ทันที)',
    salePriceThb: 0,
    handoverDate: getTodayIsoDate(),
    warrantyDays: 30,
    handoverChecklist: createEmptyChecklist(),
    monthlyFeeThb: 3500,
    dueDay: 5,
    status: 'ACTIVE',
    paymentState: 'PENDING',
    paidMonth: '',
    maEndDate: getTodayIsoDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)),
    maRenewalFeeThb: 3500,
  },
];

export function validateSaasAppDraft(
  draft: SaasAppDraft
): SaasValidationResult<SaasAppDraft> {
  const dealType: DealType =
    draft.dealType === 'ONE_TIME' ? 'ONE_TIME' : 'MONTHLY_SAAS';
  const appName = draft.appName.trim();
  const companyName = draft.companyName.trim();
  const clientContact = draft.clientContact?.trim() || '';
  const projectNotes = draft.projectNotes?.trim() || '';

  if (appName.length < 2) {
    return {
      ok: false,
      error: 'กรุณาระบุชื่อโปรเจคหรือแอป (อย่างน้อย 2 ตัวอักษร)',
    };
  }
  if (companyName.length < 2) {
    return {
      ok: false,
      error: 'กรุณาระบุชื่อบริษัทหรือลูกค้า (อย่างน้อย 2 ตัวอักษร)',
    };
  }

  const rawMaEndDate = draft.maEndDate?.trim() || '';
  const maEndDate = /^\d{4}-\d{2}-\d{2}$/.test(rawMaEndDate)
    ? rawMaEndDate
    : undefined;
  const rawMaFee =
    draft.maRenewalFeeThb !== undefined && draft.maRenewalFeeThb !== null
      ? Number(draft.maRenewalFeeThb)
      : undefined;
  const maRenewalFeeThb =
    rawMaFee !== undefined && Number.isFinite(rawMaFee) && rawMaFee > 0
      ? Math.round(rawMaFee)
      : undefined;

  if (dealType === 'ONE_TIME') {
    const salePriceThb = Number(draft.salePriceThb);
    const warrantyDays = Number(draft.warrantyDays || 30);
    const handoverDate = draft.handoverDate.trim();

    if (
      !Number.isFinite(salePriceThb) ||
      salePriceThb < 0 ||
      salePriceThb > 50000000
    ) {
      return { ok: false, error: 'กรุณาระบุราคาขายขาดเป็นตัวเลขที่ถูกต้อง' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(handoverDate)) {
      return { ok: false, error: 'กรุณาระบุวันที่ส่งมอบในรูปแบบ YYYY-MM-DD' };
    }
    if (
      !Number.isInteger(warrantyDays) ||
      warrantyDays < 1 ||
      warrantyDays > 365
    ) {
      return { ok: false, error: 'จำนวนวันรับประกันต้องอยู่ระหว่าง 1 ถึง 365 วัน' };
    }

    return {
      ok: true,
      value: {
        dealType,
        appName,
        companyName,
        clientContact,
        projectNotes,
        salePriceThb: Math.round(salePriceThb),
        handoverDate,
        warrantyDays,
        monthlyFeeThb: 0,
        dueDay: 1,
        maEndDate,
        maRenewalFeeThb,
      },
    };
  }

  const monthlyFeeThb = Number(draft.monthlyFeeThb);
  const dueDay = Number(draft.dueDay);

  if (
    !Number.isFinite(monthlyFeeThb) ||
    monthlyFeeThb < 0 ||
    monthlyFeeThb > 10000000
  ) {
    return { ok: false, error: 'กรุณาระบุค่าบริการรายเดือนเป็นตัวเลขที่ถูกต้อง' };
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    return { ok: false, error: 'วันครบกำหนดชำระต้องเป็นตัวเลขระหว่าง 1 ถึง 31' };
  }

  return {
    ok: true,
    value: {
      dealType,
      appName,
      companyName,
      clientContact,
      projectNotes,
      salePriceThb: 0,
      handoverDate: draft.handoverDate || getTodayIsoDate(),
      warrantyDays: 30,
      monthlyFeeThb: Math.round(monthlyFeeThb),
      dueDay,
      maEndDate,
      maRenewalFeeThb,
    },
  };
}

export function computeSaasSummary(
  apps: SaasAppItem[],
  nowDate: Date = new Date()
): SaasSummaryMetrics {
  let totalOneTimeSales = 0;
  let oneTimeCount = 0;
  let activeWarrantyCount = 0;
  let incompleteHandoverCount = 0;

  let totalMrr = 0;
  let activeMrr = 0;
  let monthlyCount = 0;
  let activeCount = 0;
  let suspendedCount = 0;
  let pendingPaymentCount = 0;

  for (const app of apps) {
    if (app.dealType === 'ONE_TIME') {
      oneTimeCount += 1;
      totalOneTimeSales += Number.isFinite(app.salePriceThb)
        ? app.salePriceThb
        : 0;
      const warranty = computeWarrantyStatus(
        app.handoverDate,
        app.warrantyDays,
        nowDate
      );
      if (warranty.state !== 'EXPIRED') {
        activeWarrantyCount += 1;
      }
      const progress = computeChecklistProgress(app.handoverChecklist);
      if (!progress.isComplete) {
        incompleteHandoverCount += 1;
      }
    } else {
      monthlyCount += 1;
      const fee = Number.isFinite(app.monthlyFeeThb) ? app.monthlyFeeThb : 0;
      totalMrr += fee;
      if (app.status === 'ACTIVE') {
        activeCount += 1;
        activeMrr += fee;
      } else {
        suspendedCount += 1;
      }
      if (app.paymentState === 'PENDING' || app.paymentState === 'OVERDUE') {
        pendingPaymentCount += 1;
      }
    }
  }

  return {
    totalOneTimeSales,
    oneTimeCount,
    activeWarrantyCount,
    incompleteHandoverCount,
    totalMrr,
    activeMrr,
    monthlyCount,
    totalApps: apps.length,
    activeCount,
    suspendedCount,
    pendingPaymentCount,
  };
}

export function filterProjectsByDealType(
  apps: SaasAppItem[],
  filter: 'ALL' | DealType
): SaasAppItem[] {
  if (filter === 'ALL') return apps;
  return apps.filter((a) => a.dealType === filter);
}

export function addSaasApp(
  list: SaasAppItem[],
  draft: SaasAppDraft,
  idGenerator: () => string = () =>
    `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): SaasValidationResult<SaasAppItem[]> {
  const checked = validateSaasAppDraft(draft);
  if (!checked.ok || !checked.value) {
    return { ok: false, error: checked.error };
  }

  const nextItem: SaasAppItem = {
    id: idGenerator(),
    ...checked.value,
    handoverChecklist: createEmptyChecklist(),
    status: 'ACTIVE',
    paymentState: checked.value.dealType === 'ONE_TIME' ? 'PAID' : 'PENDING',
    paidMonth:
      checked.value.dealType === 'ONE_TIME' ? getCurrentYearMonth() : '',
    lastUpdatedAt: new Date().toISOString(),
  };

  return { ok: true, value: [nextItem, ...list] };
}

export function updateSaasApp(
  list: SaasAppItem[],
  id: string,
  draft: SaasAppDraft
): SaasValidationResult<SaasAppItem[]> {
  const checked = validateSaasAppDraft(draft);
  if (!checked.ok || !checked.value) {
    return { ok: false, error: checked.error };
  }

  if (!list.some((item) => item.id === id)) {
    return { ok: false, error: 'ไม่พบรายการโปรเจคที่ต้องการแก้ไข' };
  }

  return {
    ok: true,
    value: list.map((item) =>
      item.id === id
        ? { ...item, ...checked.value, lastUpdatedAt: new Date().toISOString() }
        : item
    ),
  };
}

export function toggleHandoverChecklistStep(
  list: SaasAppItem[],
  id: string,
  stepKey: HandoverStepKey
): SaasAppItem[] {
  return list.map((item) => {
    if (item.id !== id) return item;
    return {
      ...item,
      handoverChecklist: {
        ...item.handoverChecklist,
        [stepKey]: !item.handoverChecklist[stepKey],
      },
      lastUpdatedAt: new Date().toISOString(),
    };
  });
}

export function removeSaasApp(list: SaasAppItem[], id: string): SaasAppItem[] {
  return list.filter((item) => item.id !== id);
}

export function applyAppPaymentConfirmed(
  list: SaasAppItem[],
  id: string,
  paidMonth: string = getCurrentYearMonth(),
  updatedAt: string = new Date().toISOString()
): SaasAppItem[] {
  return list.map((item) =>
    item.id === id
      ? {
          ...item,
          paymentState: 'PAID',
          paidMonth,
          status: 'ACTIVE',
          lastUpdatedAt: updatedAt,
        }
      : item
  );
}

export function applyAppStatusToggle(
  list: SaasAppItem[],
  id: string,
  nextStatus: SaasSystemStatus,
  updatedAt: string = new Date().toISOString()
): SaasAppItem[] {
  return list.map((item) =>
    item.id === id
      ? {
          ...item,
          status: nextStatus,
          lastUpdatedAt: updatedAt,
        }
      : item
  );
}

function sanitizeChecklist(raw: unknown): HandoverChecklist {
  const base = createEmptyChecklist();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  base.transfer_sheet = Boolean(obj.transfer_sheet);
  base.transfer_drive = Boolean(obj.transfer_drive);
  base.deploy_gas_client = Boolean(obj.deploy_gas_client);
  base.setup_line_oa = Boolean(obj.setup_line_oa ?? obj.migrate_line_oa);
  base.run_reset_client = Boolean(obj.run_reset_client ?? obj.wipe_local_copy);
  base.handover_master_pw = Boolean(
    obj.handover_master_pw ?? obj.rotate_settings_pw
  );
  return base;
}

function sanitizeImportedApps(
  items: unknown[]
): SaasValidationResult<SaasAppItem[]> {
  const cleaned: SaasAppItem[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const entry = items[i] as Record<string, unknown>;
    if (!entry || typeof entry !== 'object') {
      return {
        ok: false,
        error: `รายการที่ ${i + 1} มีโครงสร้างข้อมูลไม่ถูกต้อง`,
      };
    }

    const dealType: DealType =
      entry.dealType === 'ONE_TIME' ? 'ONE_TIME' : 'MONTHLY_SAAS';

    const check = validateSaasAppDraft({
      dealType,
      appName: typeof entry.appName === 'string' ? entry.appName : '',
      companyName:
        typeof entry.companyName === 'string' ? entry.companyName : '',
      clientContact:
        typeof entry.clientContact === 'string' ? entry.clientContact : '',
      projectNotes:
        typeof entry.projectNotes === 'string' ? entry.projectNotes : '',
      salePriceThb: Number(entry.salePriceThb ?? 0),
      handoverDate:
        typeof entry.handoverDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.handoverDate)
          ? entry.handoverDate
          : getTodayIsoDate(),
      warrantyDays: Number(entry.warrantyDays ?? 30),
      monthlyFeeThb: Number(entry.monthlyFeeThb ?? 0),
      dueDay: Number(entry.dueDay ?? 1),
      maEndDate:
        typeof entry.maEndDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(entry.maEndDate)
          ? entry.maEndDate
          : undefined,
      maRenewalFeeThb:
        typeof entry.maRenewalFeeThb === 'number' &&
        Number.isFinite(entry.maRenewalFeeThb) &&
        entry.maRenewalFeeThb > 0
          ? entry.maRenewalFeeThb
          : undefined,
    });

    if (!check.ok || !check.value) {
      return {
        ok: false,
        error: `รายการที่ ${i + 1}: ${check.error}`,
      };
    }

    const status: SaasSystemStatus =
      entry.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';
    const paymentState: BillingPaymentState =
      entry.paymentState === 'PAID'
        ? 'PAID'
        : entry.paymentState === 'OVERDUE'
          ? 'OVERDUE'
          : 'PENDING';

    cleaned.push({
      id:
        typeof entry.id === 'string' && entry.id.trim().length > 0
          ? entry.id.trim()
          : `proj-import-${Date.now()}-${i}`,
      ...check.value,
      handoverChecklist: sanitizeChecklist(entry.handoverChecklist),
      status,
      paymentState,
      paidMonth:
        typeof entry.paidMonth === 'string' ? entry.paidMonth : undefined,
      lastUpdatedAt:
        typeof entry.lastUpdatedAt === 'string'
          ? entry.lastUpdatedAt
          : typeof entry.lastSyncedAt === 'string'
            ? entry.lastSyncedAt
            : undefined,
    });
  }

  return { ok: true, value: cleaned };
}

export function parseStoredSaasApps(raw: string | null): SaasAppItem[] {
  if (!raw) return INITIAL_SAAS_APPS;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_SAAS_APPS;
    const valid = sanitizeImportedApps(parsed);
    return valid.ok && valid.value ? valid.value : INITIAL_SAAS_APPS;
  } catch {
    return INITIAL_SAAS_APPS;
  }
}

export function exportSaasConfigJson(apps: SaasAppItem[]): string {
  return JSON.stringify(
    {
      schema: 'sophonwit-code-sales-and-saas-control',
      version: 4,
      exportedAt: new Date().toISOString(),
      apps,
    },
    null,
    2
  );
}

export function parseSaasImportJson(
  rawText: string
): SaasValidationResult<SaasAppItem[]> {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    const rawArray = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { apps?: unknown }).apps)
        ? (parsed as { apps: unknown[] }).apps
        : null;

    if (!rawArray) {
      return {
        ok: false,
        error: 'ไฟล์ JSON ไม่ตรงตามรูปแบบของศูนย์จัดการซอร์สโค้ดและระบบลูกค้า',
      };
    }

    return sanitizeImportedApps(rawArray);
  } catch {
    return {
      ok: false,
      error: 'ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบความถูกต้องของไฟล์',
    };
  }
}
