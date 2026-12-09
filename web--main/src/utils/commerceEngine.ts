import { InstallmentPlanResult } from '../types/commerceHub';

export const DEFAULT_WEBMAIN_GAS_URL =
  'https://script.google.com/macros/s/AKfycbyOASAu9uxiIWYXculDrdzh8gfrtJ59U0Z6dh5C-TOjUg-4LW_2YqRIznECITRQEW9eIg/exec';

export const SOLUTION_HERO_CONFIG = {
  subHeadline:
    'บริการงานช่างระบบอาคาร • พัฒนาเว็บแอป/ระบบหลังบ้าน • โชว์รูมรถ & คลังอะไหล่แบ่งปัน',
  primaryCta: 'ดูผลงาน & โซลูชันทั้งหมด',
  secondaryCta: 'ติดต่อสอบถาม / จ้างงาน',
  resumeLabel: 'ดาวน์โหลด Resume', // แสดงเฉพาะในหมวด 01. ภาพรวม & โปรไฟล์
  experienceTimeline: [
    {
      period: 'พ.ศ. 2564 – 2567',
      role: 'ช่างเทคนิค & ดูแลระบบอาคาร (5-Year Track Record)',
      summary: 'ดูแลระบบไฟฟ้า แอร์ ประปา สื่อสาร และแผน PM หน้างานจริง',
    },
    {
      period: 'พ.ศ. 2568 – ปัจจุบัน',
      role: 'ผู้ให้บริการโซลูชัน พัฒนาเว็บแอป & โชว์รูมรถ/คลังอะไหล่',
      summary: 'พัฒนาเว็บแอป ระบบหลังบ้าน ซ่อมอิเล็กทรอนิกส์ และคัดสรรรถ/อะไหล่คุณภาพ',
    },
  ],
  contactStatement:
    'พร้อมให้คำปรึกษา ประเมินหน้างาน สั่งซื้อสินค้า/โปรแกรม และรับงานโปรเจกต์ (รวมถึงเปิดรับโอกาสงานประจำ/สัญญาจ้าง) ติดต่อได้ทันทีผ่านช่องทางด้านล่างครับ',
  sevenDayWarrantyPolicy:
    'รับประกันใจ 7 วันนับจากวันรับพัสดุ (ทดสอบก่อนส่งทุกชิ้น) กรุณาถ่ายคลิปตอนแกะกล่อง ห้ามดัดแปลง/ต่อผิดขั้ว หากมีปัญหาส่งกลับมาซ่อมดูแลให้ฟรีภายใน 7 วัน หรือคืนเงินตามเงื่อนไข และพ้น 7 วันส่งซ่อมราคาพิเศษได้ตลอด',
};

/**
 * คำนวณค่างวดมอเตอร์ไซค์แบบเรียลไทม์ (รับเงินดาวน์บาทหรือ % และจำนวนงวด 6-36 เดือน)
 */
export function calculateInstallmentPlan(params: {
  cashPrice: number;
  downPayment: number;
  months: number;
  monthlyRatePercent?: number;
}): InstallmentPlanResult {
  const cashPrice = Math.max(0, Number(params.cashPrice) || 0);
  const downPayment = Math.min(cashPrice, Math.max(0, Number(params.downPayment) || 0));
  const months = Math.max(1, Number(params.months) || 12);
  const monthlyRatePercent = Math.max(0, Number(params.monthlyRatePercent ?? 1.25));

  const financePrincipal = Math.max(0, cashPrice - downPayment);
  const totalInterest = Math.round(financePrincipal * (monthlyRatePercent / 100) * months);
  const totalPayable = financePrincipal + totalInterest;
  const monthlyPayment = Math.ceil(totalPayable / months);

  return {
    cashPrice,
    downPayment,
    financePrincipal,
    months,
    monthlyRatePercent,
    totalInterest,
    totalPayable,
    monthlyPayment,
  };
}

/**
 * สร้างโค้ด Google Apps Script (Code.gs) ฉบับสมบูรณ์สำหรับ web--main (Production Unified 8 Sheets)
 * รองรับ 8 ชีตหลักเรียงลำดับอัตโนมัติ:
 * 1. Products, 2. Orders, 3. Repair_Jobs, 4. Motorcycles, 5. Installment_Contracts, 6. Subscriptions, 7. Consignments, 8. Apps_Registry
 * + Append-Only Header Sync (ห้ามเขียนทับข้อมูลเก่า เพิ่มเฉพาะคอลัมน์ที่ยังไม่มีต่อท้าย)
 * + LockService.getScriptLock() ครอบทุกคำสั่งเขียนข้อมูลใน doPost ป้องกันข้อมูลทับกัน
 * + ตรวจสอบ OWNER_SECRET_KEY ฝั่ง Server จาก PropertiesService.getScriptProperties()
 * + กรองคอลัมน์ลับและแอปที่ซ่อน (เฉพาะ Owner Mode / In Progress) ออกจาก doGet สาธารณะ
 */
export function generateWebMainAppsScriptCode(): string {
  return `/**
 * Google Apps Script Backend สำหรับ web--main (My_Hub_Commerce_and_Moto — Production Unified 8 Sheets)
 * สร้างและจัดเรียงชีตหลักอัตโนมัติ 8 แท็บ:
 * 1. Products
 * 2. Orders
 * 3. Repair_Jobs
 * 4. Motorcycles
 * 5. Installment_Contracts
 * 6. Subscriptions
 * 7. Consignments
 * 8. Apps_Registry
 * (ชีตใหม่ที่สร้างเพิ่มในอนาคตจะเรียงต่อท้ายอัตโนมัติ)
 *
 * ความปลอดภัยระดับ Production:
 * - LockService.getScriptLock() (tryLock 10 วินาที + finally releaseLock) ครอบทุกการเขียนข้อมูลใน doPost
 * - Append-Only Columns: เพิ่มเฉพาะหัวตารางที่ยังขาดต่อท้ายด้านขวา ไม่ลบ/ไม่เขียนทับข้อมูลเดิม
 * - OWNER_SECRET_KEY เก็บใน PropertiesService.getScriptProperties() เท่านั้น (ไม่ฝังในโค้ด)
 * - ตัดคอลัมน์ลับ (Cost_Price, Secret_Mark, Commission_*, Net_Payout_THB, Owner_Note) ออกจาก doGet สาธารณะ
 */

const SHEETS = {
  PRODUCTS: 'Products',
  ORDERS: 'Orders',
  REPAIRS: 'Repair_Jobs',
  MOTOS: 'Motorcycles',
  CONTRACTS: 'Installment_Contracts',
  SUBSCRIPTIONS: 'Subscriptions',
  CONSIGNMENTS: 'Consignments',
  APPS_REGISTRY: 'Apps_Registry'
};

const CORE_SHEET_NAMES = [
  SHEETS.PRODUCTS,
  SHEETS.ORDERS,
  SHEETS.REPAIRS,
  SHEETS.MOTOS,
  SHEETS.CONTRACTS,
  SHEETS.SUBSCRIPTIONS,
  SHEETS.CONSIGNMENTS,
  SHEETS.APPS_REGISTRY
];

const PRIVATE_CORE_SHEETS = [
  SHEETS.CONTRACTS,
  SHEETS.ORDERS,
  SHEETS.REPAIRS,
  SHEETS.SUBSCRIPTIONS,
  SHEETS.CONSIGNMENTS
];

function showOrCreateOwnerSecretKey() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('OWNER_SECRET_KEY');
  if (!key) {
    key = 'OWN-' + Utilities.getUuid().replace(/-/g, '').slice(0, 18).toUpperCase();
    props.setProperty('OWNER_SECRET_KEY', key);
  }
  Logger.log('OWNER_SECRET_KEY = ' + key);
  return key;
}

function verifyOwnerKey(providedKey) {
  const savedKey = PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY');
  if (!savedKey) {
    return false;
  }
  return String(providedKey || '').trim() === String(savedKey).trim();
}

function isSensitiveHeader(headerName) {
  const h = String(headerName || '').trim().toLowerCase();
  return (
    h.indexOf('cost_price') !== -1 ||
    h.indexOf('secret_mark') !== -1 ||
    h.indexOf('secret') !== -1 ||
    h.indexOf('password') !== -1 ||
    h.indexOf('private') !== -1 ||
    h.indexOf('token') !== -1 ||
    h.indexOf('commission_rate') !== -1 ||
    h.indexOf('commission_fee') !== -1 ||
    h.indexOf('commission') !== -1 ||
    h.indexOf('net_payout') !== -1 ||
    h.indexOf('owner_note') !== -1 ||
    h.indexOf('seller_phone') !== -1 ||
    h.indexOf('seller_line') !== -1
  );
}

function isPrivateSheet(sheetName) {
  const name = String(sheetName || '');
  if (PRIVATE_CORE_SHEETS.indexOf(name) !== -1) return true;
  if (name.indexOf('_') === 0) return true;
  if (name.toLowerCase().indexOf('private') === 0) return true;
  return false;
}

function isPubliclyVisibleAppRow(rowObj) {
  const visibility = String(rowObj.Visibility || '').trim();
  const badge = String(rowObj.Badge_Text || '').trim().toLowerCase();
  if (visibility === 'เฉพาะ Owner Mode' || visibility.toLowerCase().indexOf('owner') !== -1) {
    return false;
  }
  if (badge === 'in progress' || badge.indexOf('กำลังพัฒนา') !== -1) {
    return false;
  }
  return true;
}

function sortAllSheets(ss) {
  const spreadsheet = ss || SpreadsheetApp.getActiveSpreadsheet();
  let nextPos = 1;
  CORE_SHEET_NAMES.forEach(name => {
    const sh = spreadsheet.getSheetByName(name);
    if (sh) {
      if (sh.getIndex() !== nextPos) {
        spreadsheet.setActiveSheet(sh);
        spreadsheet.moveActiveSheet(nextPos);
      }
      nextPos++;
    }
  });
  return spreadsheet.getSheets().map((sh, idx) => ({
    index: idx + 1,
    name: sh.getName(),
    isCore: CORE_SHEET_NAMES.indexOf(sh.getName()) !== -1
  }));
}

/**
 * Append-Only Header Sync:
 * หากชีตมีอยู่แล้ว จะตรวจเฉพาะหัวตารางที่ยังไม่มีและต่อท้ายด้านขวาเท่านั้น ห้ามลบหรือเขียนทับข้อมูลเดิมเด็ดขาด
 */
function ensureSheetHeadersAppendOnly(sh, requiredHeaders) {
  if (!sh || !Array.isArray(requiredHeaders) || requiredHeaders.length === 0) return;
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow === 0 || lastCol === 0) {
    sh.appendRow(requiredHeaders);
    sh.getRange(1, 1, 1, requiredHeaders.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    return;
  }
  const existingHeaders = sh
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(h => String(h || '').trim());
  const missing = requiredHeaders.filter(req => existingHeaders.indexOf(req) === -1);
  if (missing.length > 0) {
    const startCol = lastCol + 1;
    sh.getRange(1, startCol, 1, missing.length)
      .setValues([missing])
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
  }
}

function ensureAllSheetsAndSort() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  showOrCreateOwnerSecretKey();
  const schemas = {
    [SHEETS.PRODUCTS]: ['ID', 'Name', 'Category', 'Condition_Label', 'Price', 'Shipping_Fee', 'Stock_Qty', 'Status', 'Secret_Mark', 'Payload_JSON', 'Updated_At'],
    [SHEETS.ORDERS]: ['Order_ID', 'Type', 'Item_Title', 'Customer_Name', 'Phone', 'Total_Amount', 'Tracking_No', 'Status', 'Payload_JSON', 'Created_At'],
    [SHEETS.REPAIRS]: ['Job_ID', 'Customer_Name', 'Phone', 'Device_Name', 'Issue', 'Quote_Price', 'Tracking_No', 'Status', 'Updated_At'],
    [SHEETS.MOTOS]: ['ID', 'Brand_Model', 'Year', 'Category', 'Mileage_Km', 'Plate_No', 'Cost_Price', 'Cash_Price', 'Interest_Rate', 'Status', 'Payload_JSON', 'Updated_At'],
    [SHEETS.CONTRACTS]: ['Contract_ID', 'Moto_ID', 'Moto_Name', 'Customer_Name', 'Phone', 'Down_Payment', 'Monthly_Payment', 'Total_Months', 'Paid_Months', 'Next_Due_Date', 'Status', 'Updated_At'],
    [SHEETS.SUBSCRIPTIONS]: ['Sub_ID', 'Product_Name', 'Billing_Cycle', 'Duration_Days', 'Price_THB', 'Customer_Name', 'Phone', 'Org_Or_Domain', 'Status', 'Start_Date', 'Expiry_Date', 'Slip_Ref', 'Updated_At'],
    [SHEETS.CONSIGNMENTS]: ['ID', 'Code', 'Type', 'Title', 'Category_Label', 'Asking_Price_THB', 'Commission_Rate_Pct', 'Commission_Fee_THB', 'Net_Payout_THB', 'Location_Area', 'Description', 'Image_Drive_Url', 'Seller_Name', 'Seller_Phone', 'Seller_Line_Id', 'Status', 'Published_Item_ID', 'Owner_Note', 'Updated_At'],
    [SHEETS.APPS_REGISTRY]: ['App_ID', 'Title', 'Category', 'Description', 'Live_URL', 'Pricing_Model', 'Monthly_Price', 'Yearly_Price', 'Buyout_Price', 'Visibility', 'Badge_Text', 'Updated_At']
  };

  CORE_SHEET_NAMES.forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
    }
    ensureSheetHeadersAppendOnly(sh, schemas[name]);
  });

  return sortAllSheets(ss);
}

function ensureAllSheets() {
  return ensureAllSheetsAndSort();
}

function buildOrderedSheetsPayload(ss, hasOwnerAccess, includeRows) {
  return ss.getSheets().map((sh, idx) => {
    const name = sh.getName();
    const isCore = CORE_SHEET_NAMES.indexOf(name) !== -1;
    const isPriv = isPrivateSheet(name);
    const vals = sh.getDataRange().getValues();
    const rawHeaders = vals.length > 0 ? vals[0].map(h => String(h || '').trim()).filter(Boolean) : [];
    const headers = hasOwnerAccess
      ? rawHeaders
      : rawHeaders.filter(h => !isSensitiveHeader(h));

    let rows = [];
    if (includeRows && (!isPriv || hasOwnerAccess)) {
      rows = readRows(sh).map(r => (hasOwnerAccess ? r : sanitizeRowForPublic(r)));
      if (!hasOwnerAccess && name === SHEETS.APPS_REGISTRY) {
        rows = rows.filter(isPubliclyVisibleAppRow);
      }
    }

    return {
      index: idx + 1,
      name: name,
      isCore: isCore,
      isPrivate: isPriv,
      locked: isPriv && !hasOwnerAccess,
      headers: headers,
      rowCount: !hasOwnerAccess && name === SHEETS.APPS_REGISTRY ? rows.length : Math.max(0, vals.length - 1),
      rows: rows
    };
  });
}

function sanitizeRowForPublic(rowObj) {
  const copy = {};
  Object.keys(rowObj).forEach(k => {
    if (!isSensitiveHeader(k)) {
      copy[k] = rowObj[k];
    }
  });
  return copy;
}

function doGet(e) {
  ensureAllSheetsAndSort();
  const action = (e && e.parameter && e.parameter.action) || 'getAll';
  const providedKey = (e && e.parameter && e.parameter.ownerKey) || '';
  const hasOwnerAccess = Boolean(providedKey) && verifyOwnerKey(providedKey);
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  try {
    // 1) ดึงทุกชีตพร้อมข้อมูลเรียงตาม index (getAll / discoverSheets) รวมถึงชีตใหม่ที่เพิ่มในอนาคต
    if (action === 'getAll' || action === 'discoverSheets') {
      const sheets = buildOrderedSheetsPayload(ss, hasOwnerAccess, true);

      return jsonOut({
        ok: true,
        success: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        ownerUnlocked: hasOwnerAccess,
        sheets: sheets,
        syncedAt: new Date().toISOString()
      });
    }

    // 1.5) ดึงรายชื่อชีตและหัวตารางทั้งหมดเรียงตาม index (getSheets)
    if (action === 'getSheets') {
      const sheets = buildOrderedSheetsPayload(ss, hasOwnerAccess, false);

      return jsonOut({
        ok: true,
        success: true,
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        ownerUnlocked: hasOwnerAccess,
        sheets: sheets,
        syncedAt: new Date().toISOString()
      });
    }

    // 2) ดึงข้อมูลรายชีตแบบไดนามิกตามชื่อชีต
    if (action === 'getSheetRows') {
      const sheetName = String((e.parameter && e.parameter.sheet) || '').trim();
      const sh = ss.getSheetByName(sheetName);
      if (!sh) return jsonOut({ success: false, error: 'Sheet not found: ' + sheetName });
      if (isPrivateSheet(sheetName) && !hasOwnerAccess) {
        return jsonOut({ success: false, error: 'Unauthorized: Owner key required for ' + sheetName });
      }
      const vals = sh.getDataRange().getValues();
      const rawHeaders = vals.length > 0 ? vals[0].map(h => String(h || '').trim()).filter(Boolean) : [];
      const headers = hasOwnerAccess ? rawHeaders : rawHeaders.filter(h => !isSensitiveHeader(h));
      let rows = readRows(sh).map(r => (hasOwnerAccess ? r : sanitizeRowForPublic(r)));
      if (!hasOwnerAccess && sheetName === SHEETS.APPS_REGISTRY) {
        rows = rows.filter(isPubliclyVisibleAppRow);
      }
      return jsonOut({ success: true, sheet: sheetName, headers: headers, rows: rows });
    }

    // 3) ดึงแคตตาล็อกสาธารณะ (Motorcycles + Products + Apps_Registry โดยตัดคอลัมน์ลับและแอปที่ซ่อน)
    if (action === 'getPublicCatalog') {
      const motos = readRows(ss.getSheetByName(SHEETS.MOTOS)).map(sanitizeRowForPublic);
      const products = readRows(ss.getSheetByName(SHEETS.PRODUCTS)).map(sanitizeRowForPublic);
      const appsRegistry = readRows(ss.getSheetByName(SHEETS.APPS_REGISTRY))
        .filter(isPubliclyVisibleAppRow)
        .map(sanitizeRowForPublic);
      return jsonOut({
        success: true,
        motorcycles: motos,
        products: products,
        appsRegistry: appsRegistry
      });
    }

    // 4) ลูกค้าค้นหาออเดอร์/สัญญาผ่อน/งานซ่อม/วันหมดอายุเช่าระบบด้วยเบอร์โทร
    if (action === 'lookupCustomer') {
      const phone = String((e.parameter && e.parameter.phone) || '').replace(/[^0-9]/g, '');
      const orders = readRows(ss.getSheetByName(SHEETS.ORDERS)).filter(o => String(o.Phone || '').replace(/[^0-9]/g, '') === phone);
      const contracts = readRows(ss.getSheetByName(SHEETS.CONTRACTS)).filter(c => String(c.Phone || '').replace(/[^0-9]/g, '') === phone);
      const repairs = readRows(ss.getSheetByName(SHEETS.REPAIRS)).filter(r => String(r.Phone || '').replace(/[^0-9]/g, '') === phone);
      const subscriptions = readRows(ss.getSheetByName(SHEETS.SUBSCRIPTIONS)).filter(s => String(s.Phone || '').replace(/[^0-9]/g, '') === phone);
      return jsonOut({ success: true, orders: orders, contracts: contracts, repairs: repairs, subscriptions: subscriptions });
    }

    return jsonOut({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonOut({ success: false, error: err.toString() });
  }
}

function doPost(e) {
  // ป้องกันการเขียนข้อมูลชนกัน (Concurrency Lock)
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({
      ok: false,
      success: false,
      error: 'ระบบกำลังบันทึกข้อมูลจากผู้ใช้งานอื่นอยู่ กรุณาลองใหม่อีกครั้งใน 2-3 วินาที'
    });
  }

  try {
    ensureAllSheetsAndSort();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action;
    const data = body.data || {};

    // ฟังก์ชันช่วยรันเลขใบสั่งซื้อ/ใบแจ้งซ่อมอัตโนมัติแบบไม่ซ้ำ (รองรับเว็บขายของ, เว็บขายรถ, Shopee, Lazada)
    function nextSeqDocNo(sheet, colIdx, prefix, padLen) {
      const lastRow = sheet ? sheet.getLastRow() : 0;
      let maxSeq = 0;
      const upperPrefix = String(prefix || '').toUpperCase();
      if (lastRow >= 2) {
        const vals = sheet.getRange(2, colIdx, lastRow - 1, 1).getValues();
        for (let i = 0; i < vals.length; i++) {
          const code = String(vals[i][0] || '').trim().toUpperCase();
          if (code.indexOf(upperPrefix) !== 0) continue;
          const suffix = code.slice(upperPrefix.length);
          if (!/^[0-9]+$/.test(suffix)) continue;
          const num = parseInt(suffix, 10);
          if (!isNaN(num) && num > maxSeq) maxSeq = num;
        }
      }
      return upperPrefix + String(maxSeq + 1).padStart(padLen || 3, '0');
    }

    function channelOrderPrefix(channel, type) {
      const c = String(channel || '').trim().toUpperCase();
      if (c === 'WEB_AUTO' || c === 'CAR' || type === 'MOTO_BOOKING') return 'CAR';
      if (c === 'SHOPEE' || c === 'SHOPPY' || c === 'SHP') return 'SHP';
      if (c === 'LAZADA' || c === 'LZD') return 'LZD';
      if (c === 'LINE_WALKIN' || c === 'POS') return 'POS';
      return 'ORD';
    }

    const yy = String(new Date().getFullYear()).slice(-2);

    // ลูกค้าส่งคำขอจองรถ / สั่งซื้อสินค้า (รองรับเว็บขายของ, เว็บขายรถ, Shopee, Lazada พร้อมรันเลขอัตโนมัติ)
    if (action === 'submitCustomerOrder') {
      const orderSheet = ss.getSheetByName(SHEETS.ORDERS);
      const prefix = channelOrderPrefix(data.channel, data.type) + '-' + yy;
      const orderId = data.orderId || nextSeqDocNo(orderSheet, 1, prefix, 3);
      orderSheet.appendRow([
        orderId,
        data.channel || data.type || 'WEB_STORE',
        data.itemTitle || '',
        data.customerName || '',
        data.phone || '',
        data.totalAmount || 0,
        data.externalOrderRef || '',
        data.status || 'รอตรวจสอบยอด',
        JSON.stringify(data),
        new Date().toISOString()
      ]);

      if (data.type === 'GEAR_ORDER' && data.productId) {
        updateStatusById(ss.getSheetByName(SHEETS.PRODUCTS), data.productId, 'รอตรวจสอบยอด');
      }
      if (data.type === 'MOTO_BOOKING' && data.motoId) {
        updateStatusById(ss.getSheetByName(SHEETS.MOTOS), data.motoId, 'ติดจอง');
      }
      return jsonOut({ ok: true, success: true, orderId: orderId });
    }

    // แจ้งซ่อมใหม่อัตโนมัติ (รันเลข REP-YY01, REP-YY02... รองรับงานซ่อมจากหน้าเว็บ/รถ/Shopee/Lazada)
    if (action === 'submitRepairRequest') {
      const repairSheet = ss.getSheetByName(SHEETS.REPAIRS);
      const jobNo = data.jobNo || nextSeqDocNo(repairSheet, 1, 'REP-' + yy, 2);
      repairSheet.appendRow([
        jobNo,
        data.customerName || '',
        data.phone || '',
        data.deviceName || '',
        data.faultDescription || '',
        data.quoteAmount || 0,
        data.status || 'รอประเมินราคา',
        data.inboundTracking || '',
        data.outboundTracking || '',
        data.externalOrderRef || data.sourceChannel || 'WEB_REPAIR',
        new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, jobNo: jobNo });
    }

    // ลูกค้าส่งคำขอเช่าใช้งานระบบ (รายเดือน 30 วัน / รายปี 365 วัน -> สถานะเริ่มต้น PENDING)
    if (action === 'submitSubscription') {
      const subSheet = ss.getSheetByName(SHEETS.SUBSCRIPTIONS);
      const subId = data.subId || ('SUB-' + new Date().getTime());
      const cycle = data.billingCycle === 'YEARLY' ? 'YEARLY' : data.billingCycle === 'BUYOUT' ? 'BUYOUT' : 'MONTHLY';
      const durationDays = cycle === 'YEARLY' ? 365 : cycle === 'BUYOUT' ? 36500 : 30;
      subSheet.appendRow([
        subId,
        data.productName || '',
        cycle,
        durationDays,
        data.priceThb || 0,
        data.customerName || '',
        data.phone || '',
        data.orgOrDomain || '',
        'PENDING',
        '',
        '',
        data.slipFileName || '',
        new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, subId: subId, status: 'PENDING' });
    }

    // ลูกค้าส่งคำขอฝากขาย (เก็บในชีตส่วนตัว Consignments เฉพาะเจ้าของระบบเท่านั้น)
    if (action === 'submitConsignment') {
      const csgSheet = ss.getSheetByName(SHEETS.CONSIGNMENTS);
      const id = body.id || data.id || ('CSG-' + new Date().getTime());
      const code = body.code || data.code || id;
      const askingPrice = Number(body.askingPriceThb || data.askingPriceThb || 0);
      const ratePct = Number(body.commissionRatePct || data.commissionRatePct || 0);
      const fee = Math.round((askingPrice * ratePct) / 100);
      const netPayout = Math.max(0, askingPrice - fee);
      csgSheet.appendRow([
        id,
        code,
        body.type || data.type || 'SURPLUS_ITEM',
        body.title || data.title || '',
        body.categoryLabel || data.categoryLabel || '',
        askingPrice,
        ratePct,
        fee,
        netPayout,
        body.locationArea || data.locationArea || '',
        body.description || data.description || '',
        body.imageDriveUrl || data.imageDriveUrl || body.imageUrl || '',
        body.sellerName || data.sellerName || '',
        body.sellerPhone || data.sellerPhone || '',
        body.sellerLineId || data.sellerLineId || '',
        'PENDING_REVIEW',
        '',
        '',
        new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, id: id, code: code, status: 'PENDING_REVIEW' });
    }

    // งานหลังบ้านเจ้าของระบบทุกคำสั่งต้องยืนยัน OWNER_SECRET_KEY จาก Script Properties เท่านั้น
    if (!verifyOwnerKey(body.ownerKey)) {
      return jsonOut({ ok: false, success: false, error: 'Unauthorized OWNER_SECRET_KEY' });
    }

    // จัดเรียงชีตทั้งหมดตามลำดับมาตรฐาน (8 ชีตหลัก + ชีตใหม่ต่อท้าย)
    if (action === 'sortAllSheets') {
      const order = ensureAllSheetsAndSort();
      return jsonOut({ ok: true, success: true, sheets: order });
    }

    // สร้างชีตใหม่จากหน้าเว็บได้ทันที พร้อมสร้างหัวตารางและจัดเรียงชีตต่อท้ายอัตโนมัติ
    if (action === 'createDynamicSheet') {
      const sheetName = String(data.sheetName || '').trim();
      const headers = Array.isArray(data.headers) ? data.headers.map(h => String(h || '').trim()).filter(Boolean) : [];
      if (!sheetName) return jsonOut({ success: false, error: 'Missing sheetName' });
      const finalHeaders = headers.length > 0 ? headers : ['ID', 'ชื่อรายการ', 'หมวดหมู่', 'ราคา', 'สถานะ', 'หมายเหตุ', 'Updated_At'];
      let sh = ss.getSheetByName(sheetName);
      if (!sh) {
        sh = ss.insertSheet(sheetName);
      }
      ensureSheetHeadersAppendOnly(sh, finalHeaders);
      sortAllSheets(ss);
      return jsonOut({ ok: true, success: true, sheetName: sheetName, headers: finalHeaders, index: sh.getIndex() });
    }

    // เพิ่มหรือแก้ไขข้อมูลในชีตใดก็ได้แบบอัตโนมัติตามชื่อคอลัมน์ (Append-Only headers)
    if (action === 'upsertDynamicRow' || action === 'upsertRow') {
      const sheetName = String(data.sheetName || '').trim();
      const rowData = data.row || {};
      const sh = ss.getSheetByName(sheetName);
      if (!sh) return jsonOut({ success: false, error: 'Sheet not found: ' + sheetName });

      const incomingKeys = Object.keys(rowData);
      if (incomingKeys.length > 0) {
        ensureSheetHeadersAppendOnly(sh, incomingKeys);
      }
      const vals = sh.getDataRange().getValues();
      const headers = vals.length > 0 ? vals[0].map(h => String(h || '').trim()).filter(Boolean) : ['ID', 'Title', 'Status', 'Updated_At'];

      const idColName = headers[0];
      const rowId = String(rowData[idColName] || ('ROW-' + new Date().getTime()));
      const rowVals = headers.map((h, idx) => {
        if (idx === 0) return rowId;
        if (h === 'Updated_At' && !rowData[h]) return new Date().toISOString();
        return rowData[h] !== undefined && rowData[h] !== null ? rowData[h] : '';
      });

      upsertById(sh, rowId, rowVals);
      return jsonOut({ ok: true, success: true, sheetName: sheetName, id: rowId });
    }

    // ลบแถวข้อมูลในชีตใดก็ได้ด้วยรหัสคอลัมน์แรก (ID)
    if (action === 'deleteDynamicRow') {
      const sheetName = String(data.sheetName || '').trim();
      const rowId = String(data.rowId || '').trim();
      const sh = ss.getSheetByName(sheetName);
      if (!sh || !rowId) return jsonOut({ success: false, error: 'Missing sheetName or rowId' });
      const rows = sh.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === rowId) {
          sh.deleteRow(i + 1);
          return jsonOut({ ok: true, success: true, deletedId: rowId });
        }
      }
      return jsonOut({ success: false, error: 'Row not found: ' + rowId });
    }

    if (action === 'getAdminSnapshot') {
      return jsonOut({
        ok: true,
        success: true,
        motorcycles: readRows(ss.getSheetByName(SHEETS.MOTOS)),
        contracts: readRows(ss.getSheetByName(SHEETS.CONTRACTS)),
        products: readRows(ss.getSheetByName(SHEETS.PRODUCTS)),
        orders: readRows(ss.getSheetByName(SHEETS.ORDERS)),
        repairs: readRows(ss.getSheetByName(SHEETS.REPAIRS)),
        subscriptions: readRows(ss.getSheetByName(SHEETS.SUBSCRIPTIONS)),
        consignments: readRows(ss.getSheetByName(SHEETS.CONSIGNMENTS)),
        appsRegistry: readRows(ss.getSheetByName(SHEETS.APPS_REGISTRY))
      });
    }

    // เจ้าของระบบเพิ่ม/แก้ไขเว็บแอปใน Apps_Registry
    if (action === 'upsertAppRegistry') {
      const appId = data.appId || data.App_ID || ('APP-' + new Date().getTime());
      upsertById(ss.getSheetByName(SHEETS.APPS_REGISTRY), appId, [
        appId,
        data.title || data.Title || '',
        data.category || data.Category || 'ระบบองค์กร',
        data.description || data.Description || '',
        data.liveUrl || data.Live_URL || '',
        data.pricingModel || data.Pricing_Model || 'ฟรี',
        Number(data.monthlyPrice || data.Monthly_Price || 0),
        Number(data.yearlyPrice || data.Yearly_Price || 0),
        Number(data.buyoutPrice || data.Buyout_Price || 0),
        data.visibility || data.Visibility || 'สาธารณะ',
        data.badgeText || data.Badge_Text || 'พร้อมใช้งาน',
        new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, appId: appId });
    }

    // เจ้าของระบบเพิ่ม/อัปเดตรายการฝากขาย (รวม publishedItemId, ownerNote, และสถานะโอนคืนแล้ว)
    if (action === 'upsertConsignment') {
      const id = data.id || ('CSG-' + new Date().getTime());
      const askingPrice = Number(data.askingPriceThb || 0);
      const ratePct = Number(data.commissionRatePct || 0);
      const fee = Math.round((askingPrice * ratePct) / 100);
      const netPayout = Math.max(0, askingPrice - fee);
      upsertById(ss.getSheetByName(SHEETS.CONSIGNMENTS), id, [
        id,
        data.code || id,
        data.type || 'SURPLUS_ITEM',
        data.title || '',
        data.categoryLabel || '',
        askingPrice,
        ratePct,
        fee,
        netPayout,
        data.locationArea || '',
        data.description || '',
        data.imageDriveUrl || '',
        data.sellerName || '',
        data.sellerPhone || '',
        data.sellerLineId || '',
        data.status || 'PENDING_REVIEW',
        data.publishedItemId || '',
        data.ownerNote || '',
        new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, id: id });
    }

    // เจ้าของระบบอนุมัติสลิปเช่าโค้ด -> เปลี่ยนสถานะเป็น ACTIVE และบวกวันอัตโนมัติ (+30 หรือ +365 วัน)
    if (action === 'approveSubscription') {
      const sh = ss.getSheetByName(SHEETS.SUBSCRIPTIONS);
      const rows = sh.getDataRange().getValues();
      const targetId = String(data.subId || '');
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === targetId) {
          const cycle = String(rows[i][2]) === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
          const days = Number(rows[i][3]) || (cycle === 'YEARLY' ? 365 : 30);
          const now = new Date();
          const todayIso = now.toISOString().slice(0, 10);
          const existingExp = String(rows[i][10] || '');
          const base = existingExp && existingExp > todayIso ? new Date(existingExp + 'T00:00:00Z') : now;
          base.setUTCDate(base.getUTCDate() + days);
          const nextExpIso = base.toISOString().slice(0, 10);
          sh.getRange(i + 1, 9).setValue('ACTIVE');
          if (!rows[i][9]) sh.getRange(i + 1, 10).setValue(todayIso);
          sh.getRange(i + 1, 11).setValue(nextExpIso);
          sh.getRange(i + 1, 13).setValue(new Date().toISOString());
          return jsonOut({ ok: true, success: true, subId: targetId, status: 'ACTIVE', expiryDate: nextExpIso });
        }
      }
      return jsonOut({ success: false, error: 'Subscription not found: ' + targetId });
    }

    if (action === 'upsertMotorcycle') {
      const id = data.id || ('MOTO-' + new Date().getTime());
      upsertById(ss.getSheetByName(SHEETS.MOTOS), id, [
        id, data.brandModel || '', data.year || '', data.category || 'Auto',
        data.mileageKm || 0, data.plateNo || '', data.costPrice || 0,
        data.cashPrice || 0, data.monthlyInterestRate || 1.25,
        data.status || 'พร้อมขาย', JSON.stringify(data), new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, id: id });
    }

    if (action === 'upsertProduct') {
      const id = data.id || ('GEAR-' + new Date().getTime());
      upsertById(ss.getSheetByName(SHEETS.PRODUCTS), id, [
        id, data.name || '', data.category || 'เครื่องมือช่าง',
        data.conditionLabel || '', data.price || 0, data.shippingFee || 0,
        data.stockQty || 1, data.status || 'พร้อมส่ง', data.secretMarkOrSerial || '',
        JSON.stringify(data), new Date().toISOString()
      ]);
      return jsonOut({ ok: true, success: true, id: id });
    }

    if (action === 'updateOrderStatus') {
      const sh = ss.getSheetByName(SHEETS.ORDERS);
      const rows = sh.getDataRange().getValues();
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === String(data.orderId)) {
          sh.getRange(i + 1, 7).setValue(data.trackingNo || rows[i][6]);
          sh.getRange(i + 1, 8).setValue(data.status || rows[i][7]);
          break;
        }
      }
      return jsonOut({ ok: true, success: true });
    }

    return jsonOut({ success: false, error: 'Unknown POST action' });
  } catch (err) {
    return jsonOut({ ok: false, success: false, error: err.toString() });
  } finally {
    lock.releaseLock();
  }
}

function readRows(sheet) {
  if (!sheet) return [];
  const vals = sheet.getDataRange().getValues();
  if (vals.length <= 1) return [];
  const headers = vals[0];
  return vals.slice(1).map(r => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h !== '' && h !== null && h !== undefined) {
        obj[String(h).trim()] = r[idx];
      }
    });
    return obj;
  });
}

function upsertById(sheet, id, rowVals) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.getRange(i + 1, 1, 1, rowVals.length).setValues([rowVals]);
      return;
    }
  }
  sheet.appendRow(rowVals);
}

function updateStatusById(sheet, id, newStatus) {
  if (!sheet) return;
  const rows = sheet.getDataRange().getValues();
  if (rows.length <= 1) return;
  const statusColIndex = rows[0].indexOf('Status');
  const targetCol = statusColIndex >= 0 ? statusColIndex + 1 : 10;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      sheet.getRange(i + 1, targetCol).setValue(newStatus);
      return;
    }
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}
