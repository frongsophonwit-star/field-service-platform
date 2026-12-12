import { getTodayIsoDate } from './saasControlLogic';

export type SiteViewMode = 'all' | 'resume' | 'services';

export function parseViewModeFromSearch(search: string): SiteViewMode {
  try {
    const params = new URLSearchParams(search);
    const v = params.get('view');
    if (v === 'resume' || v === 'services') return v;
  } catch {
    // Ignore malformed query
  }
  return 'all';
}

export function buildShareableViewUrl(
  origin: string,
  pathname: string,
  mode: SiteViewMode
): string {
  const base = `${origin}${pathname}`;
  if (mode === 'all') return base;
  return `${base}?view=${mode}`;
}

export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/* ============================================================================
   1. PUBLIC SERVICE & WEB APP CATALOG + INTERACTIVE QUOTE ESTIMATOR
   ============================================================================ */

export type ServiceOfferCategory =
  | 'เว็บแอปขายขาด'
  | 'ดูแลรายเดือน (SaaS)'
  | 'บริการเซ็ทอัพ & ซ่อมบำรุง';

export interface ServiceOfferItem {
  id: string;
  title: string;
  category: ServiceOfferCategory;
  summary: string;
  deliverables: string[];
  oneTimePriceLabel: string;
  monthlyPriceLabel?: string;
  demoType: 'facility_demo' | 'external_url' | 'quote';
  externalUrl?: string;
}

export interface ServiceOfferDraft {
  title: string;
  category: ServiceOfferCategory;
  summary: string;
  deliverablesText: string; // newline-separated
  oneTimePriceLabel: string;
  monthlyPriceLabel?: string;
  demoType: 'facility_demo' | 'external_url' | 'quote';
  externalUrl?: string;
}

export const INITIAL_SERVICE_CATALOG: ServiceOfferItem[] = [
  {
    id: 'svc-facility-app',
    title: 'Galaxy STAFF Service — ระบบแจ้งซ่อมอาคาร, แผน PM และคลังอะไหล่',
    category: 'เว็บแอปขายขาด',
    summary:
      'เว็บแอปสำหรับทีมช่างอาคารและนิติบุคคล ใช้งานบนมือถือและคอมพิวเตอร์ แจ้งซ่อมแนบรูป ตัดสต็อกอะไหล่ และแจ้งเตือนผ่าน LINE OA',
    deliverables: [
      'ติดตั้งระบบพร้อมใช้งานบนบัญชีของลูกค้า 100%',
      'หน้าแจ้งซ่อม, ติดตามใบงาน, สต็อกอะไหล่ และแผน PM',
      'คู่มือใช้งาน + ประกันแก้ไขข้อผิดพลาด (Bug) 30 วัน',
    ],
    oneTimePriceLabel: 'เริ่มต้น ฿18,500 (ขายขาด)',
    monthlyPriceLabel: 'หรือ ฿3,500 / เดือน (ดูแลครบวงจร)',
    demoType: 'external_url',
    externalUrl: 'https://field-service-staging-production.up.railway.app',
  },
  {
    id: 'svc-motodiag-ecu',
    title: 'MotoDiag ECU — ระบบวิเคราะห์โค้ดหัวฉีด & บันทึกประวัติซ่อมรถ',
    category: 'เว็บแอปขายขาด',
    summary:
      'เว็บแอปผู้ช่วยช่างมอเตอร์ไซค์และอู่ซ่อม สำหรับค้นหารหัสไฟรูปเครื่อง (ECU DTC), ค่ามาตรฐานเซนเซอร์, บันทึกประวัติเซอร์วิส และสร้างใบเสร็จ QR พร้อมเพย์',
    deliverables: [
      'ฐานข้อมูลรหัสผิดพลาดหัวฉีด Honda / Yamaha พร้อมแนวทางตรวจวัดไฟ',
      'บันทึกประวัติซ่อมตามทะเบียนรถและแจ้งเตือนรอบถ่ายน้ำมันเครื่อง',
      'ออกใบเสนอราคา / ใบเสร็จ PDF พร้อม QR PromptPay ในหน้าเดียว',
    ],
    oneTimePriceLabel: 'เริ่มต้น ฿9,500 (ขายขาด)',
    monthlyPriceLabel: 'หรือ ฿1,500 / เดือน',
    demoType: 'external_url',
    externalUrl: 'https://obd2-staging.pages.dev',
  },
];

const LEGACY_SERVICE_IDS = new Set(['svc-pos-billing', 'svc-setup-ma']);

export function replaceLegacyDemoDomains(raw: string): string {
  return raw
    .replace(
      /https?:\/\/motodiag-ecu[.]pages[.]dev/gi,
      'https://obd2-staging.pages.dev'
    )
    .replace(
      /https?:\/\/galaxy-staff[.]pages[.]dev/gi,
      'https://field-service-staging-production.up.railway.app'
    )
    .replace(
      /https?:\/\/(?:web-main-hub|web-staging-del)[.]pages[.]dev/gi,
      'https://web-staging-del-7ke.pages.dev'
    );
}

export function sanitizeLegacyServiceCatalog(
  catalog: ServiceOfferItem[]
): ServiceOfferItem[] {
  return catalog
    .filter((item) => !LEGACY_SERVICE_IDS.has(item.id))
    .map((item) => ({
      ...item,
      title: replaceLegacyDemoDomains(item.title),
      summary: replaceLegacyDemoDomains(item.summary),
      deliverables: item.deliverables.map(replaceLegacyDemoDomains),
      externalUrl: item.externalUrl
        ? replaceLegacyDemoDomains(item.externalUrl)
        : undefined,
    }));
}

export function validateServiceOfferDraft(draft: ServiceOfferDraft): {
  ok: boolean;
  error?: string;
  value?: Omit<ServiceOfferItem, 'id'>;
} {
  const title = draft.title.trim();
  const summary = draft.summary.trim();
  const oneTimePriceLabel = draft.oneTimePriceLabel.trim();
  const deliverables = draft.deliverablesText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (title.length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อเว็บแอปหรือบริการ (อย่างน้อย 3 ตัวอักษร)' };
  }
  if (summary.length < 8) {
    return { ok: false, error: 'กรุณาระบุคำอธิบายสั้นๆ อย่างน้อย 8 ตัวอักษร' };
  }
  if (oneTimePriceLabel.length < 2) {
    return { ok: false, error: 'กรุณาระบุราคาเริ่มต้นหรือรูปแบบค่าบริการ' };
  }

  let safeUrl: string | undefined;
  if (draft.demoType === 'external_url') {
    safeUrl = sanitizeExternalUrl(draft.externalUrl);
    if (!safeUrl) {
      return {
        ok: false,
        error: 'กรุณาระบุลิงก์เดโมที่ขึ้นต้นด้วย https:// หรือ http://',
      };
    }
  }

  return {
    ok: true,
    value: {
      title,
      category: draft.category,
      summary,
      deliverables:
        deliverables.length > 0
          ? deliverables
          : ['ติดตั้งและเซ็ทอัพพร้อมใช้งานจริง', 'คู่มือการใช้งานและดูแลหลังส่งมอบ'],
      oneTimePriceLabel,
      monthlyPriceLabel: draft.monthlyPriceLabel?.trim() || undefined,
      demoType: draft.demoType,
      externalUrl: safeUrl,
    },
  };
}

export function addServiceOffer(
  list: ServiceOfferItem[],
  draft: ServiceOfferDraft,
  idGen: () => string = () => `svc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): { ok: boolean; error?: string; value?: ServiceOfferItem[] } {
  const checked = validateServiceOfferDraft(draft);
  if (!checked.ok || !checked.value) return { ok: false, error: checked.error };
  return {
    ok: true,
    value: [{ id: idGen(), ...checked.value }, ...list],
  };
}

export function updateServiceOffer(
  list: ServiceOfferItem[],
  id: string,
  draft: ServiceOfferDraft
): { ok: boolean; error?: string; value?: ServiceOfferItem[] } {
  const checked = validateServiceOfferDraft(draft);
  if (!checked.ok || !checked.value) return { ok: false, error: checked.error };
  return {
    ok: true,
    value: list.map((item) => (item.id === id ? { id, ...checked.value! } : item)),
  };
}

export function removeServiceOffer(
  list: ServiceOfferItem[],
  id: string
): ServiceOfferItem[] {
  return list.filter((item) => item.id !== id);
}

/* Interactive Quote Estimator */
export type QuoteSystemType = 'facility' | 'pos_billing' | 'inventory' | 'setup_ma';
export type QuoteDealModel = 'ONE_TIME' | 'MONTHLY_SAAS';
export type QuoteTeamTier = 'small' | 'medium' | 'large';

export interface QuoteEstimatorInput {
  systemType: QuoteSystemType;
  dealModel: QuoteDealModel;
  teamTier: QuoteTeamTier;
  addLineOa: boolean;
  addPromptPayPdf: boolean;
  addOnsiteTraining: boolean;
}

export interface QuoteEstimateResult {
  minThb: number;
  maxThb: number;
  unitLabel: string;
  setupFeeThb: number;
  summaryText: string;
}

const SYSTEM_BASE_COSTS: Record<
  QuoteSystemType,
  { label: string; oneTime: number; monthly: number; setup: number }
> = {
  facility: {
    label: 'ระบบแจ้งซ่อมอาคาร, แผน PM และคลังอะไหล่',
    oneTime: 18500,
    monthly: 3500,
    setup: 2500,
  },
  pos_billing: {
    label: 'เว็บแอปขายหน้าร้าน รับเงิน และออกใบเสร็จ',
    oneTime: 14900,
    monthly: 2500,
    setup: 2000,
  },
  inventory: {
    label: 'ระบบสต็อกสินค้า / คลังอะไหล่ / เบิกจ่าย',
    oneTime: 12900,
    monthly: 2200,
    setup: 1500,
  },
  setup_ma: {
    label: 'บริการเซ็ทอัพ / ปรับปรุง / ซ่อมบำรุงระบบเดิม',
    oneTime: 4500,
    monthly: 1500,
    setup: 0,
  },
};

export function estimateQuotePrice(input: QuoteEstimatorInput): QuoteEstimateResult {
  const base = SYSTEM_BASE_COSTS[input.systemType];
  const tierExtraOneTime =
    input.teamTier === 'large' ? 4500 : input.teamTier === 'medium' ? 2000 : 0;
  const tierExtraMonthly =
    input.teamTier === 'large' ? 1200 : input.teamTier === 'medium' ? 500 : 0;

  const addonsOneTime =
    (input.addLineOa ? 2500 : 0) +
    (input.addPromptPayPdf ? 2000 : 0) +
    (input.addOnsiteTraining ? 3000 : 0);

  const addonsMonthly =
    (input.addLineOa ? 400 : 0) +
    (input.addPromptPayPdf ? 300 : 0) +
    (input.addOnsiteTraining ? 0 : 0);

  const addonsList: string[] = [];
  if (input.addLineOa) addonsList.push('แจ้งเตือน LINE OA');
  if (input.addPromptPayPdf) addonsList.push('QR พร้อมเพย์ & ออกใบเสร็จ PDF');
  if (input.addOnsiteTraining) addonsList.push('เซ็ทอัพและอบรมทีมหน้างาน');

  const teamLabel =
    input.teamTier === 'large'
      ? 'มากกว่า 30 ผู้ใช้งาน'
      : input.teamTier === 'medium'
        ? '11–30 ผู้ใช้งาน'
        : '1–10 ผู้ใช้งาน';

  if (input.dealModel === 'ONE_TIME') {
    const minThb = base.oneTime + tierExtraOneTime + addonsOneTime;
    const maxThb = Math.round((minThb * 1.15) / 100) * 100;
    const summaryText = [
      'สวัสดีครับ คุณโสภณวิชญ์ สนใจสอบถามราคาและคิวติดตั้งระบบครับ:',
      `- ประเภทงาน: ${base.label}`,
      '- รูปแบบ: ขายขาดซอร์สโค้ด (One-Time License + ประกันแก้บั๊ก 30 วัน)',
      `- ขนาดทีม: ${teamLabel}`,
      `- ออปชันเสริม: ${addonsList.length > 0 ? addonsList.join(', ') : 'มาตรฐาน'}`,
      `- งบประเมินเบื้องต้น: ฿${(Number(minThb) || 0).toLocaleString('th-TH')} – ฿${(Number(maxThb) || 0).toLocaleString('th-TH')}`,
    ].join('\n');

    return {
      minThb,
      maxThb,
      unitLabel: 'ขายขาด (ครั้งเดียว)',
      setupFeeThb: 0,
      summaryText,
    };
  }

  const minThb = base.monthly + tierExtraMonthly + addonsMonthly;
  const maxThb = Math.round((minThb * 1.15) / 100) * 100;
  const setupFeeThb = base.setup + (input.addOnsiteTraining ? 2500 : 0);
  const summaryText = [
    'สวัสดีครับ คุณโสภณวิชญ์ สนใจสอบถามแพ็กเกจดูแลรายเดือนครับ:',
    `- ประเภทงาน: ${base.label}`,
    '- รูปแบบ: ดูแลรายเดือน (Monthly SaaS)',
    `- ขนาดทีม: ${teamLabel}`,
    `- ออปชันเสริม: ${addonsList.length > 0 ? addonsList.join(', ') : 'มาตรฐาน'}`,
    `- ค่าบริการประเมิน: ฿${(Number(minThb) || 0).toLocaleString('th-TH')} – ฿${(Number(maxThb) || 0).toLocaleString('th-TH')} / เดือน (ค่าเซ็ทอัพเริ่มต้น ฿${(Number(setupFeeThb) || 0).toLocaleString('th-TH')})`,
  ].join('\n');

  return {
    minThb,
    maxThb,
    unitLabel: 'บาท / เดือน',
    setupFeeThb,
    summaryText,
  };
}

/* ============================================================================
   2. OWNER OPERATIONS HUB (100% LOCAL · STRICTLY HIDDEN FROM PUBLIC & HTML EXPORT)
   ============================================================================ */

export type PipelineStage =
  | 'LEAD'
  | 'DEPOSIT_PAID'
  | 'SETTING_UP'
  | 'DELIVERED'
  | 'MA_SUPPORT';

export const PIPELINE_STAGES: readonly { key: PipelineStage; label: string }[] = [
  { key: 'LEAD', label: 'รอคุยขอบเขต' },
  { key: 'DEPOSIT_PAID', label: 'มัดจำแล้ว' },
  { key: 'SETTING_UP', label: 'กำลังเซ็ทอัพ' },
  { key: 'DELIVERED', label: 'ส่งมอบแล้ว' },
  { key: 'MA_SUPPORT', label: 'ดูแลซ่อมบำรุง' },
];

export interface PipelineJobItem {
  id: string;
  clientName: string;
  jobTitle: string;
  dealType: 'ขายขาด' | 'รายเดือน' | 'เซ็ทอัพ/ซ่อมบำรุง';
  budgetThb: number;
  stage: PipelineStage;
  dueDate: string;
  notes: string;
}

export interface MilestonePaymentItem {
  id: string;
  projectTitle: string;
  clientName: string;
  label: string; // e.g., งวด 1: มัดจำ 50%
  amountThb: number;
  dueDate: string;
  status: 'PENDING' | 'PAID';
  paidAt?: string;
}

export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
export type SupportBillingType = 'WARRANTY_FREE' | 'PAID_SERVICE' | 'MA_INCLUDED';

export interface SupportTicketItem {
  id: string;
  clientName: string;
  appName: string;
  issueTitle: string;
  billingType: SupportBillingType;
  feeThb: number;
  status: SupportTicketStatus;
  reportedDate: string;
  resolutionNote: string;
}

export type AppLauncherCategory =
  | 'เว็บแอปของฉัน'
  | 'ระบบลูกค้า'
  | 'คู่มือ & เอกสาร'
  | 'เครื่องมือเซ็ทอัพ';

export interface AppLauncherItem {
  id: string;
  name: string;
  category: AppLauncherCategory;
  url: string;
  note: string;
}

export interface SetupTemplateStep {
  id: string;
  text: string;
  done: boolean;
}

export interface SetupTemplateItem {
  id: string;
  title: string;
  category: string;
  steps: SetupTemplateStep[];
}

export interface OwnerHubData {
  pipelineJobs: PipelineJobItem[];
  milestones: MilestonePaymentItem[];
  supportTickets: SupportTicketItem[];
  appLinks: AppLauncherItem[];
  setupTemplates: SetupTemplateItem[];
  lastBackupAt?: string; // ISO string
  unsavedChangesSinceBackup: number;
}

export const OWNER_HUB_STORAGE_KEY = 'sophonwit_owner_hub_v1';

export function getInitialOwnerHubData(): OwnerHubData {
  const today = getTodayIsoDate();
  return {
    pipelineJobs: [
      {
        id: 'pipe-1',
        clientName: 'นิติบุคคลอาคารชุด เดอะเรสซิเดนซ์',
        jobTitle: 'ติดตั้งระบบแจ้งซ่อม + คลังอะไหล่ + LINE OA',
        dealType: 'ขายขาด',
        budgetThb: 18500,
        stage: 'DEPOSIT_PAID',
        dueDate: today,
        notes: 'รับมัดจำ 50% แล้ว นัดเซ็ทอัพฐานข้อมูลและอบรมช่าง',
      },
      {
        id: 'pipe-2',
        clientName: 'ร้านค้าปลีก/อะไหล่ (ลูกค้าสนใจ POS)',
        jobTitle: 'เว็บแอปขายหน้าร้าน + QR พร้อมเพย์',
        dealType: 'รายเดือน',
        budgetThb: 2500,
        stage: 'LEAD',
        dueDate: today,
        notes: 'ส่งใบเสนอราคาแล้ว รอลูกค้าสรุปรายการสินค้าเริ่มต้น',
      },
      {
        id: 'pipe-3',
        clientName: 'Galaxy Place',
        jobTitle: 'ระบบงานช่าง - Galaxy STAFF Service',
        dealType: 'ขายขาด',
        budgetThb: 18000,
        stage: 'DELIVERED',
        dueDate: today,
        notes: 'ส่งมอบครบแล้ว อยู่ในช่วงประกันแก้บั๊ก 30 วัน',
      },
    ],
    milestones: [
      {
        id: 'ms-1',
        projectTitle: 'ระบบแจ้งซ่อมอาคาร + LINE OA',
        clientName: 'นิติบุคคลอาคารชุด เดอะเรสซิเดนซ์',
        label: 'งวดที่ 1: มัดจำเริ่มงาน (50%)',
        amountThb: 9250,
        dueDate: today,
        status: 'PAID',
        paidAt: today,
      },
      {
        id: 'ms-2',
        projectTitle: 'ระบบแจ้งซ่อมอาคาร + LINE OA',
        clientName: 'นิติบุคคลอาคารชุด เดอะเรสซิเดนซ์',
        label: 'งวดที่ 2: วันส่งมอบและอบรม (50%)',
        amountThb: 9250,
        dueDate: today,
        status: 'PENDING',
      },
    ],
    supportTickets: [
      {
        id: 'tk-1',
        clientName: 'Galaxy Place',
        appName: 'ระบบงานช่าง - Galaxy STAFF Service',
        issueTitle: 'ปรับหัวกระดาษใบแจ้งซ่อมให้แสดงโลโก้นิติบุคคล',
        billingType: 'WARRANTY_FREE',
        feeThb: 0,
        status: 'RESOLVED',
        reportedDate: today,
        resolutionNote: 'อัปเดตเทมเพลตพิมพ์ A4 เรียบร้อยแล้ว',
      },
    ],
    appLinks: [
      {
        id: 'lnk-1',
        name: 'ศูนย์จัดการพอร์ตโฟลิโอ (โหมดสมัครงาน HR)',
        category: 'เว็บแอปของฉัน',
        url: 'https://example.com/?view=resume',
        note: 'ตัวอย่างลิงก์สำหรับส่ง HR (สามารถแก้ไขเป็นโดเมนจริงของคุณได้)',
      },
      {
        id: 'lnk-2',
        name: 'LINE Official Account Manager',
        category: 'เครื่องมือเซ็ทอัพ',
        url: 'https://manager.line.biz/',
        note: 'ตั้งค่า Rich Menu และแจ้งเตือน LINE OA ให้ลูกค้า',
      },
    ],
    setupTemplates: [
      {
        id: 'tpl-webapp-setup',
        title: 'เซ็ทอัพเว็บแอปขายขาด & โอนสิทธิ์ให้ลูกค้า',
        category: 'เซ็ทอัพเว็บแอป',
        steps: [
          { id: 's1', text: 'สำรองต้นฉบับและตั้งชื่อโปรเจคตามชื่ออาคาร/ร้านลูกค้า', done: false },
          { id: 's2', text: 'ตั้งค่าโลโก้ ชื่อองค์กร และบัญชีรับเงินพร้อมเพย์ของลูกค้า', done: false },
          { id: 's3', text: 'ล้างข้อมูลทดสอบ (Reset Sample Data) ให้พร้อมใช้งานจริง', done: false },
          { id: 's4', text: 'ทดสอบใช้งานบนมือถือ + พิมพ์เอกสาร PDF + แนบคู่มือสั้น', done: false },
          { id: 's5', text: 'ส่งมอบรหัสผ่านผู้ดูแลระบบและออกใบรับเงิน/รับประกัน 30 วัน', done: false },
        ],
      },
      {
        id: 'tpl-line-oa',
        title: 'เซ็ทอัพ LINE OA & ระบบแจ้งเตือนงานซ่อม/รับเงิน',
        category: 'เซ็ทอัพ LINE OA',
        steps: [
          { id: 'l1', text: 'สร้างบัญชี LINE OA และยืนยันสิทธิ์ Admin ของลูกค้า', done: false },
          { id: 'l2', text: 'ตั้งค่า Rich Menu ปุ่มแจ้งซ่อม / เช็กสถานะ / ติดต่อช่าง', done: false },
          { id: 'l3', text: 'ทดสอบส่งข้อความแจ้งเตือนเข้ากลุ่มช่างและผู้จัดการอาคาร', done: false },
        ],
      },
      {
        id: 'tpl-ma-check',
        title: 'ตรวจเช็กบำรุงรักษาระบบประจำเดือน (MA Checkup)',
        category: 'ซ่อมบำรุงระบบ',
        steps: [
          { id: 'm1', text: 'สำรองไฟล์ฐานข้อมูล (.json / Excel) ประจำเดือน', done: false },
          { id: 'm2', text: 'ตรวจเช็กลิงก์ QR Code, ฟอร์ม PDF และสิทธิผู้ใช้งานทั้งหมด', done: false },
          { id: 'm3', text: 'ส่งรายงานสรุปสถานะและอัปเดตให้ผู้ประสานงานลูกค้า', done: false },
        ],
      },
    ],
    lastBackupAt: undefined,
    unsavedChangesSinceBackup: 0,
  };
}

export function addPipelineJob(
  list: PipelineJobItem[],
  draft: Omit<PipelineJobItem, 'id'>
): { ok: boolean; error?: string; value?: PipelineJobItem[] } {
  if (draft.clientName.trim().length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้าหรือบริษัท' };
  }
  if (draft.jobTitle.trim().length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่องานหรือระบบที่รับทำ' };
  }
  const budget = Number(draft.budgetThb);
  if (!Number.isFinite(budget) || budget < 0) {
    return { ok: false, error: 'กรุณาระบุมูลค่างานเป็นตัวเลข 0 ขึ้นไป' };
  }
  const next: PipelineJobItem = {
    id: `pipe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientName: draft.clientName.trim(),
    jobTitle: draft.jobTitle.trim(),
    dealType: draft.dealType,
    budgetThb: Math.round(budget),
    stage: draft.stage,
    dueDate: draft.dueDate || getTodayIsoDate(),
    notes: draft.notes.trim(),
  };
  return { ok: true, value: [next, ...list] };
}

export function movePipelineJobStage(
  list: PipelineJobItem[],
  id: string,
  stage: PipelineStage
): PipelineJobItem[] {
  return list.map((job) => (job.id === id ? { ...job, stage } : job));
}

export function removePipelineJob(
  list: PipelineJobItem[],
  id: string
): PipelineJobItem[] {
  return list.filter((job) => job.id !== id);
}

export function addMilestonePayment(
  list: MilestonePaymentItem[],
  draft: Omit<MilestonePaymentItem, 'id' | 'status' | 'paidAt'>
): { ok: boolean; error?: string; value?: MilestonePaymentItem[] } {
  if (draft.clientName.trim().length < 2 || draft.projectTitle.trim().length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้าและชื่อโครงการ' };
  }
  if (draft.label.trim().length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่องวดชำระ เช่น งวด 1 มัดจำ 50%' };
  }
  const amount = Number(draft.amountThb);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'กรุณาระบุยอดเงินงวดนี้มากกว่า 0 บาท' };
  }
  const next: MilestonePaymentItem = {
    id: `ms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientName: draft.clientName.trim(),
    projectTitle: draft.projectTitle.trim(),
    label: draft.label.trim(),
    amountThb: Math.round(amount),
    dueDate: draft.dueDate || getTodayIsoDate(),
    status: 'PENDING',
  };
  return { ok: true, value: [next, ...list] };
}

export function toggleMilestonePaid(
  list: MilestonePaymentItem[],
  id: string,
  todayIso: string = getTodayIsoDate()
): MilestonePaymentItem[] {
  return list.map((m) => {
    if (m.id !== id) return m;
    const nextPaid = m.status !== 'PAID';
    return {
      ...m,
      status: nextPaid ? 'PAID' : 'PENDING',
      paidAt: nextPaid ? todayIso : undefined,
    };
  });
}

export function removeMilestonePayment(
  list: MilestonePaymentItem[],
  id: string
): MilestonePaymentItem[] {
  return list.filter((m) => m.id !== id);
}

export function computeMilestoneTotals(list: MilestonePaymentItem[]): {
  paidThb: number;
  pendingThb: number;
  paidCount: number;
  pendingCount: number;
} {
  return list.reduce(
    (acc, item) => {
      const amt = Number.isFinite(item.amountThb) ? item.amountThb : 0;
      if (item.status === 'PAID') {
        acc.paidThb += amt;
        acc.paidCount += 1;
      } else {
        acc.pendingThb += amt;
        acc.pendingCount += 1;
      }
      return acc;
    },
    { paidThb: 0, pendingThb: 0, paidCount: 0, pendingCount: 0 }
  );
}

export function addSupportTicket(
  list: SupportTicketItem[],
  draft: Omit<SupportTicketItem, 'id' | 'status' | 'reportedDate'>,
  todayIso: string = getTodayIsoDate()
): { ok: boolean; error?: string; value?: SupportTicketItem[] } {
  if (draft.clientName.trim().length < 2 || draft.issueTitle.trim().length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้าและรายละเอียดอาการ/งานซ่อมบำรุง' };
  }
  const fee = Number(draft.feeThb || 0);
  if (!Number.isFinite(fee) || fee < 0) {
    return { ok: false, error: 'ค่าบริการต้องเป็นตัวเลข 0 ขึ้นไป' };
  }
  const next: SupportTicketItem = {
    id: `tk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    clientName: draft.clientName.trim(),
    appName: draft.appName.trim() || 'ระบบทั่วไป',
    issueTitle: draft.issueTitle.trim(),
    billingType: draft.billingType,
    feeThb: draft.billingType === 'PAID_SERVICE' ? Math.round(fee) : 0,
    status: 'OPEN',
    reportedDate: todayIso,
    resolutionNote: draft.resolutionNote.trim(),
  };
  return { ok: true, value: [next, ...list] };
}

export function cycleSupportTicketStatus(
  list: SupportTicketItem[],
  id: string
): SupportTicketItem[] {
  const order: SupportTicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED'];
  return list.map((t) => {
    if (t.id !== id) return t;
    const next = order[(order.indexOf(t.status) + 1) % order.length];
    return { ...t, status: next };
  });
}

export function removeSupportTicket(
  list: SupportTicketItem[],
  id: string
): SupportTicketItem[] {
  return list.filter((t) => t.id !== id);
}

export function addAppLauncherLink(
  list: AppLauncherItem[],
  draft: Omit<AppLauncherItem, 'id'>
): { ok: boolean; error?: string; value?: AppLauncherItem[] } {
  if (draft.name.trim().length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อแอปหรือทางลัด' };
  }
  const safeUrl = sanitizeExternalUrl(draft.url);
  if (!safeUrl) {
    return { ok: false, error: 'กรุณาระบุลิงก์ที่ขึ้นต้นด้วย https:// หรือ http://' };
  }
  const next: AppLauncherItem = {
    id: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: draft.name.trim(),
    category: draft.category,
    url: safeUrl,
    note: draft.note.trim(),
  };
  return { ok: true, value: [next, ...list] };
}

export function removeAppLauncherLink(
  list: AppLauncherItem[],
  id: string
): AppLauncherItem[] {
  return list.filter((l) => l.id !== id);
}

export function toggleTemplateStep(
  templates: SetupTemplateItem[],
  templateId: string,
  stepId: string
): SetupTemplateItem[] {
  return templates.map((tpl) => {
    if (tpl.id !== templateId) return tpl;
    return {
      ...tpl,
      steps: tpl.steps.map((s) => (s.id === stepId ? { ...s, done: !s.done } : s)),
    };
  });
}

export function resetTemplateSteps(
  templates: SetupTemplateItem[],
  templateId: string
): SetupTemplateItem[] {
  return templates.map((tpl) =>
    tpl.id === templateId
      ? { ...tpl, steps: tpl.steps.map((s) => ({ ...s, done: false })) }
      : tpl
  );
}

export function addSetupTemplate(
  templates: SetupTemplateItem[],
  draft: { title: string; category: string; stepsText: string }
): { ok: boolean; error?: string; value?: SetupTemplateItem[] } {
  const title = draft.title.trim();
  const lines = draft.stepsText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (title.length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อชุดเช็กลิสต์เซ็ทอัพ' };
  }
  if (lines.length === 0) {
    return { ok: false, error: 'กรุณาระบุขั้นตอนอย่างน้อย 1 ข้อ (ขึ้นบรรทัดใหม่เพื่อแยกข้อ)' };
  }
  const next: SetupTemplateItem = {
    id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    category: draft.category.trim() || 'เซ็ทอัพทั่วไป',
    steps: lines.map((text, idx) => ({
      id: `st-${Date.now()}-${idx}`,
      text,
      done: false,
    })),
  };
  return { ok: true, value: [next, ...templates] };
}

export function removeSetupTemplate(
  templates: SetupTemplateItem[],
  id: string
): SetupTemplateItem[] {
  return templates.filter((t) => t.id !== id);
}

/* Backup Reminder Evaluator */
export interface BackupReminderInfo {
  shouldRemind: boolean;
  reason: string;
  daysSinceBackup: number | null;
}

export function computeBackupReminderStatus(
  lastBackupAt: string | undefined,
  unsavedChangesSinceBackup: number,
  nowDate: Date = new Date()
): BackupReminderInfo {
  if (!lastBackupAt) {
    if (unsavedChangesSinceBackup >= 3) {
      return {
        shouldRemind: true,
        reason: `มีการแก้ไขข้อมูลแล้ว ${unsavedChangesSinceBackup} รายการ และยังไม่เคยสำรองไฟล์ .json`,
        daysSinceBackup: null,
      };
    }
    return {
      shouldRemind: false,
      reason: 'ยังไม่มีประวัติการสำรองข้อมูล (แนะนำกดสำรอง .json หลังอัปเดตงาน)',
      daysSinceBackup: null,
    };
  }

  const parsedMs = Date.parse(lastBackupAt);
  if (!Number.isFinite(parsedMs)) {
    return {
      shouldRemind: unsavedChangesSinceBackup >= 3,
      reason: 'แนะนำสำรองข้อมูล .json ไว้ป้องกันข้อมูลสูญหาย',
      daysSinceBackup: null,
    };
  }

  const diffDays = Math.floor(
    (nowDate.getTime() - parsedMs) / (24 * 60 * 60 * 1000)
  );
  if (diffDays >= 7) {
    return {
      shouldRemind: true,
      reason: `ไม่ได้สำรองข้อมูลมาแล้ว ${diffDays} วัน แนะนำกดสำรองไฟล์ .json เก็บไว้`,
      daysSinceBackup: diffDays,
    };
  }
  if (unsavedChangesSinceBackup >= 5) {
    return {
      shouldRemind: true,
      reason: `มีการเปลี่ยนแปลงใหม่ ${unsavedChangesSinceBackup} รายการนับจากสำรองครั้งล่าสุด`,
      daysSinceBackup: diffDays,
    };
  }

  return {
    shouldRemind: false,
    reason: `สำรองล่าสุดเมื่อ ${diffDays === 0 ? 'วันนี้' : `${diffDays} วันที่แล้ว`}`,
    daysSinceBackup: diffDays,
  };
}

export function parseStoredOwnerHub(raw: string | null): OwnerHubData {
  const fallback = getInitialOwnerHubData();
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<OwnerHubData>;
    return {
      pipelineJobs: Array.isArray(parsed.pipelineJobs)
        ? parsed.pipelineJobs
        : fallback.pipelineJobs,
      milestones: Array.isArray(parsed.milestones)
        ? parsed.milestones
        : fallback.milestones,
      supportTickets: Array.isArray(parsed.supportTickets)
        ? parsed.supportTickets
        : fallback.supportTickets,
      appLinks: Array.isArray(parsed.appLinks)
        ? parsed.appLinks.filter((l) => Boolean(sanitizeExternalUrl(l?.url)))
        : fallback.appLinks,
      setupTemplates: Array.isArray(parsed.setupTemplates)
        ? parsed.setupTemplates
        : fallback.setupTemplates,
      lastBackupAt:
        typeof parsed.lastBackupAt === 'string' ? parsed.lastBackupAt : undefined,
      unsavedChangesSinceBackup:
        typeof parsed.unsavedChangesSinceBackup === 'number' &&
        Number.isFinite(parsed.unsavedChangesSinceBackup)
          ? parsed.unsavedChangesSinceBackup
          : 0,
    };
  } catch {
    return fallback;
  }
}
