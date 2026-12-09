import {
  computeWarrantyStatus,
  getTodayIsoDate,
  SaasAppItem,
} from './saasControlLogic';
import { computeDatePlusDays, MaFollowUpState } from './ownerWorkspaceLogic';

/* ============================================================================
   1. 1-CLICK CLIENT SETUP GENERATOR (Code.gs)
   ============================================================================ */

export interface ClientSetupConfig {
  companyName: string;
  sheetId: string;
  driveFolderId: string;
  lineToken: string;
  appName?: string;
}

export interface ClientSetupValidation {
  ok: boolean;
  error?: string;
  value?: ClientSetupConfig;
}

const GOOGLE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/;

export function validateClientSetupConfig(
  draft: ClientSetupConfig
): ClientSetupValidation {
  const companyName = draft.companyName.trim();
  const sheetId = draft.sheetId.trim();
  const driveFolderId = draft.driveFolderId.trim();
  const lineToken = draft.lineToken.trim();
  const appName = draft.appName?.trim() || 'Galaxy STAFF Service';

  if (companyName.length < 2) {
    return {
      ok: false,
      error: 'กรุณาระบุชื่อบริษัทหรือหน่วยงาน (อย่างน้อย 2 ตัวอักษร)',
    };
  }
  if (!GOOGLE_ID_RE.test(sheetId)) {
    return {
      ok: false,
      error: 'รูปแบบ Google Sheet ID ไม่ถูกต้อง (ต้องเป็นตัวอักษร/ตัวเลข/ขีด ความยาวอย่างน้อย 8 ตัวอักษร)',
    };
  }
  if (!GOOGLE_ID_RE.test(driveFolderId)) {
    return {
      ok: false,
      error: 'รูปแบบ Google Drive Folder ID ไม่ถูกต้อง (ต้องเป็นตัวอักษร/ตัวเลข/ขีด ความยาวอย่างน้อย 8 ตัวอักษร)',
    };
  }
  if (lineToken.length > 0 && /\s/.test(lineToken)) {
    return {
      ok: false,
      error: 'LINE Token ต้องไม่มีช่องว่างหรือการขึ้นบรรทัดใหม่',
    };
  }

  return {
    ok: true,
    value: {
      companyName,
      sheetId,
      driveFolderId,
      lineToken,
      appName,
    },
  };
}

/**
 * Generates a ready-to-deploy Google Apps Script (Code.gs) for a specific client.
 * Every user-supplied value is serialized via JSON.stringify so quotes, backslashes,
 * or control characters can never break syntax or inject script code.
 */
export function generateClientCodeGs(
  config: ClientSetupConfig,
  generatedDateIso: string = getTodayIsoDate()
): string {
  const safeCompany = JSON.stringify(config.companyName.trim());
  const safeAppName = JSON.stringify((config.appName || 'Galaxy STAFF Service').trim());
  const safeSheetId = JSON.stringify(config.sheetId.trim());
  const safeDriveId = JSON.stringify(config.driveFolderId.trim());
  const safeLineToken = JSON.stringify(config.lineToken.trim());
  const safeDate = JSON.stringify(generatedDateIso);

  return `/**
 * ============================================================================
 * 1-CLICK CLIENT SETUP — Google Apps Script (Code.gs)
 * System  : ${config.appName?.trim() || 'Galaxy STAFF Service'}
 * Client  : ${config.companyName.trim().replaceAll('*/', '* /')}
 * Created : ${generatedDateIso}
 * ============================================================================
 * วิธีติดตั้งสำหรับลูกค้าใหม่:
 * 1. วางโค้ดนี้ลงในไฟล์ Code.gs บน Google Apps Script ของบัญชีลูกค้า
 * 2. กดรันฟังก์ชัน setupClientProperties() 1 ครั้งเพื่อบันทึกค่า Script Properties
 * 3. กดรันฟังก์ชัน resetForNewClient() 1 ครั้งหากต้องการล้างข้อมูลทดสอบ
 * 4. Deploy -> New deployment -> Web app (Execute as: Me, Access: Anyone)
 */

const CLIENT_BOOTSTRAP_CONFIG = Object.freeze({
  APP_NAME: ${safeAppName},
  COMPANY_NAME: ${safeCompany},
  SHEET_ID: ${safeSheetId},
  DRIVE_FOLDER_ID: ${safeDriveId},
  LINE_CHANNEL_ACCESS_TOKEN: ${safeLineToken},
  DEPLOYED_DATE: ${safeDate},
});

/**
 * บันทึกค่าเฉพาะของลูกค้าลง Script Properties เพื่อความปลอดภัยและแก้ไขง่ายในอนาคต
 */
function setupClientProperties() {
  const props = PropertiesService.getScriptProperties();
  props.setProperties({
    APP_NAME: CLIENT_BOOTSTRAP_CONFIG.APP_NAME,
    COMPANY_NAME: CLIENT_BOOTSTRAP_CONFIG.COMPANY_NAME,
    SHEET_ID: CLIENT_BOOTSTRAP_CONFIG.SHEET_ID,
    DRIVE_FOLDER_ID: CLIENT_BOOTSTRAP_CONFIG.DRIVE_FOLDER_ID,
    LINE_TOKEN: CLIENT_BOOTSTRAP_CONFIG.LINE_CHANNEL_ACCESS_TOKEN,
    DEPLOYED_DATE: CLIENT_BOOTSTRAP_CONFIG.DEPLOYED_DATE,
  }, false);

  Logger.log('Configured Script Properties for: ' + CLIENT_BOOTSTRAP_CONFIG.COMPANY_NAME);
  return { ok: true, companyName: CLIENT_BOOTSTRAP_CONFIG.COMPANY_NAME };
}

/**
 * อ่านค่า Config จาก Script Properties (รองรับ fallback ไปที่ CLIENT_BOOTSTRAP_CONFIG)
 */
function getClientConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    appName: props.getProperty('APP_NAME') || CLIENT_BOOTSTRAP_CONFIG.APP_NAME,
    companyName: props.getProperty('COMPANY_NAME') || CLIENT_BOOTSTRAP_CONFIG.COMPANY_NAME,
    sheetId: props.getProperty('SHEET_ID') || CLIENT_BOOTSTRAP_CONFIG.SHEET_ID,
    driveFolderId: props.getProperty('DRIVE_FOLDER_ID') || CLIENT_BOOTSTRAP_CONFIG.DRIVE_FOLDER_ID,
    lineToken: props.getProperty('LINE_TOKEN') || CLIENT_BOOTSTRAP_CONFIG.LINE_CHANNEL_ACCESS_TOKEN,
  };
}

/**
 * ล้างแถวข้อมูลทดสอบในชีตงานซ่อม/PM ก่อนส่งมอบให้ลูกค้า (คงหัวตารางแถวที่ 1 ไว้)
 */
function resetForNewClient() {
  const cfg = getClientConfig_();
  const ss = SpreadsheetApp.openById(cfg.sheetId);
  const targetSheets = ['Repairs', 'PM_Logs', 'Stock_History'];

  targetSheets.forEach(function (sheetName) {
    const sheet = ss.getSheetByName(sheetName);
    if (sheet && sheet.getLastRow() > 1) {
      sheet.deleteRows(2, sheet.getLastRow() - 1);
    }
  });

  Logger.log('Reset sample rows completed for: ' + cfg.companyName);
  return { ok: true, resetSheets: targetSheets };
}

/**
 * ส่งข้อความแจ้งเตือนงานซ่อมผ่าน LINE Messaging API (Broadcast / Push)
 */
function sendLineNotification(messageText, toUserId) {
  const cfg = getClientConfig_();
  if (!cfg.lineToken) {
    throw new Error('ยังไม่ได้ตั้งค่า LINE_TOKEN ใน Script Properties');
  }

  const endpoint = toUserId
    ? 'https://api.line.me/v2/bot/message/push'
    : 'https://api.line.me/v2/bot/message/broadcast';

  const payload = toUserId
    ? { to: toUserId, messages: [{ type: 'text', text: String(messageText) }] }
    : { messages: [{ type: 'text', text: String(messageText) }] };

  const res = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + cfg.lineToken },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  return { statusCode: res.getResponseCode(), body: res.getContentText() };
}

/**
 * Read-Only Stats Endpoint สำหรับเชื่อมสถิติผลงานจริงเข้าหน้า Portfolio
 * ตัวอย่างผลลัพธ์ JSON: { "completedRepairs": 248, "pmCompleted": 64 }
 */
function doGet(e) {
  const cfg = getClientConfig_();
  const ss = SpreadsheetApp.openById(cfg.sheetId);

  const countCompleted = function (sheetName) {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet || sheet.getLastRow() <= 1) return 0;
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getValues();
    return rows.filter(function (row) {
      const joined = row.join(' ').toLowerCase();
      return joined.indexOf('done') !== -1 || joined.indexOf('completed') !== -1 || joined.indexOf('เสร็จ') !== -1;
    }).length;
  };

  const result = {
    company: cfg.companyName,
    completedRepairs: countCompleted('Repairs'),
    pmCompleted: countCompleted('PM_Logs'),
    updatedAt: new Date().toISOString(),
  };

  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
}

export function buildSafeCodeGsFilename(companyName: string): string {
  const slug = companyName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return slug ? `Code-${slug}.gs` : 'Code.gs';
}

/* ============================================================================
   2. MA CONTRACT RENEWAL ALERT (< 30 DAYS OR EXPIRED)
   ============================================================================ */

export interface MaRenewalAlertItem {
  app: SaasAppItem;
  expiryDate: string; // YYYY-MM-DD
  daysRemaining: number; // <= 0 means expired
  isExpired: boolean;
  renewalFeeThb: number;
  label: string;
}

const DEFAULT_ANNUAL_MA_FEE_THB = 4500;

function computeDaysUntilIsoDate(targetIso: string, nowDate: Date): number {
  const parts = targetIso.split('-').map(Number);
  if (
    parts.length !== 3 ||
    !Number.isInteger(parts[0]) ||
    !Number.isInteger(parts[1]) ||
    !Number.isInteger(parts[2])
  ) {
    return 999;
  }
  const targetUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const todayUtc = Date.UTC(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  );
  return Math.ceil((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

export function getAppMaExpiryDate(app: SaasAppItem): string | null {
  if (app.maEndDate && /^\d{4}-\d{2}-\d{2}$/.test(app.maEndDate)) {
    return app.maEndDate;
  }
  if (app.dealType === 'ONE_TIME') {
    return computeWarrantyStatus(app.handoverDate, app.warrantyDays).warrantyEndDate;
  }
  return null;
}

export function getAppRenewalFeeThb(app: SaasAppItem): number {
  if (
    typeof app.maRenewalFeeThb === 'number' &&
    Number.isFinite(app.maRenewalFeeThb) &&
    app.maRenewalFeeThb > 0
  ) {
    return Math.round(app.maRenewalFeeThb);
  }
  if (app.dealType === 'MONTHLY_SAAS' && app.monthlyFeeThb > 0) {
    return Math.round(app.monthlyFeeThb);
  }
  return DEFAULT_ANNUAL_MA_FEE_THB;
}

/**
 * Returns all clients whose MA contract (or warranty period leading into MA)
 * has fewer than `thresholdDays` (default 30) days remaining or has already expired.
 */
export function computeMaRenewalAlerts(
  apps: SaasAppItem[],
  maStatusByAppId: Record<string, MaFollowUpState> = {},
  nowDate: Date = new Date(),
  thresholdDays: number = 30
): MaRenewalAlertItem[] {
  const alerts: MaRenewalAlertItem[] = [];

  for (const app of apps) {
    const expiryDate = getAppMaExpiryDate(app);
    if (!expiryDate) continue;

    // If explicitly marked renewed AND has no upcoming explicit maEndDate within threshold, skip
    if (maStatusByAppId[app.id] === 'RENEWED' && !app.maEndDate) {
      continue;
    }

    const daysRemaining = computeDaysUntilIsoDate(expiryDate, nowDate);
    if (daysRemaining >= thresholdDays) continue;

    const isExpired = daysRemaining <= 0;
    const renewalFeeThb = getAppRenewalFeeThb(app);
    const label = isExpired
      ? daysRemaining === 0
        ? 'ครบกำหนดหมดอายุวันนี้'
        : `หมดอายุแล้ว ${Math.abs(daysRemaining)} วัน`
      : `เหลือ ${daysRemaining} วัน (หมดอายุ ${expiryDate})`;

    alerts.push({
      app,
      expiryDate,
      daysRemaining,
      isExpired,
      renewalFeeThb,
      label,
    });
  }

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

/**
 * Computes the next MA expiry date after renewal (+30 days for monthly, +365 days for annual/one-time).
 */
export function computeNextMaEndDateAfterRenewal(
  app: SaasAppItem,
  todayIso: string = getTodayIsoDate()
): string {
  const currentExpiry = getAppMaExpiryDate(app);
  const baseDate =
    currentExpiry && currentExpiry > todayIso ? currentExpiry : todayIso;
  const addDays = app.dealType === 'MONTHLY_SAAS' ? 30 : 365;
  return computeDatePlusDays(baseDate, addDays);
}

/* ============================================================================
   3. PORTFOLIO LIVE STATS ENDPOINT VALIDATION & PAYLOAD PARSER
   ============================================================================ */

export interface PortfolioWorkStats {
  completedRepairs: number;
  pmCompleted: number;
  isLive: boolean;
  updatedAt?: string;
}

const PRIVATE_HOST_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/i;

export function validateLiveStatsEndpoint(rawUrl: string): {
  ok: boolean;
  error?: string;
  value: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: 'ลิงก์ API สถิติผลงานต้องขึ้นต้นด้วย https:// เท่านั้นเพื่อความปลอดภัย',
        value: '',
      };
    }
    if (PRIVATE_HOST_RE.test(parsed.hostname)) {
      return {
        ok: false,
        error: 'ไม่อนุญาตให้ใช้ที่อยู่เครือข่ายภายใน (localhost หรือ Private IP)',
        value: '',
      };
    }
    if (parsed.username || parsed.password) {
      return {
        ok: false,
        error: 'ห้ามใส่ชื่อผู้ใช้หรือรหัสผ่านลงใน URL',
        value: '',
      };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: 'รูปแบบ URL ไม่ถูกต้อง (ตัวอย่าง: https://script.google.com/macros/s/.../exec)',
      value: '',
    };
  }
}

function toSafeCount(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10_000_000) {
    return Math.round(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    if (n >= 0 && n <= 10_000_000) return n;
  }
  return null;
}

/**
 * Safely parses Read-Only JSON from Galaxy STAFF Service / GAS endpoint.
 * Falls back cleanly to portfolioData.ts numbers whenever fields are missing or invalid.
 */
export function parseLiveStatsPayload(
  raw: unknown,
  fallback: { completedRepairs: number; pmCompleted: number }
): PortfolioWorkStats {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback, isLive: false };
  }

  const root = raw as Record<string, unknown>;
  const nested =
    (root.data && typeof root.data === 'object'
      ? (root.data as Record<string, unknown>)
      : null) ||
    (root.stats && typeof root.stats === 'object'
      ? (root.stats as Record<string, unknown>)
      : null) ||
    root;

  const repairs =
    toSafeCount(nested.completedRepairs) ??
    toSafeCount(nested.repairsClosed) ??
    toSafeCount(nested.closedRepairs) ??
    toSafeCount(nested.totalRepairs);

  const pm =
    toSafeCount(nested.pmCompleted) ??
    toSafeCount(nested.pmCount) ??
    toSafeCount(nested.completedPm) ??
    toSafeCount(nested.totalPm);

  if (repairs === null && pm === null) {
    return { ...fallback, isLive: false };
  }

  return {
    completedRepairs: repairs ?? fallback.completedRepairs,
    pmCompleted: pm ?? fallback.pmCompleted,
    isLive: true,
    updatedAt:
      typeof root.updatedAt === 'string'
        ? root.updatedAt
        : typeof nested.updatedAt === 'string'
          ? nested.updatedAt
          : undefined,
  };
}
