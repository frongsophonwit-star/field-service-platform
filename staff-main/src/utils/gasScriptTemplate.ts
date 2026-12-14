/**
 * Ready-to-deploy Google Apps Script (Code.gs) template for Google Sheet "ระบบงานช่าง".
 * Matches server.ts endpoints:
 *  - GET  ?action=ping           (POST /api/gas/test)
 *  - GET  ?action=get_users      (live multi-user PIN & RBAC permissions from Users tab)
 *  - GET  ?action=line_status    (GET  /api/line/status?probeGas=1)
 *  - GET  ?action=pull           (POST /api/gas/pull)
 *  - GET  ?action=audit_capacity (14 core tabs row/cell quota capacity audit)
 *  - POST { action: 'line_notify', ... }      (Real-time LINE Push via Messaging API)
 *  - POST { action: 'line_overdue' }          (On-demand >48h overdue alert)
 *  - POST { action: 'line_daily' }            (On-demand Daily Summary)
 *  - POST { events: [...] }                   (LINE OA Webhook auto-capture Group ID / User ID)
 *  - POST { action: 'upsert_user', user }     (create/update user in Users tab with ScriptLock)
 *  - POST { action: 'delete_user', id }       (delete user from Users tab with ScriptLock)
 *  - POST { action: 'append_repair', row }    (atomic locked repair write via LockService.getScriptLock)
 *  - POST { action: 'record_stock', ... }     (atomic locked stock deduct/update via LockService.getScriptLock)
 *  - POST { action: 'record_attendance', ... }(atomic locked attendance check-in/out via LockService.getScriptLock)
 *  - POST { action: 'smoke_test_cleanup' }    (safely remove [SYS_TEST] rows across core tabs with ScriptLock)
 *  - POST { action: 'audit_capacity' }        (14 core tabs row/cell quota capacity audit)
 *  - POST { action: 'cleanup_unused_tabs' }   (safely remove unused empty/default tabs only)
 *  - POST { action: 'upgrade_version', ... }  (verify/add core sheet headers & write System_Version_Log)
 *  - POST { action: 'reset_start_fresh', ... }(wipe old rows keeping headers, leave single Admin USR-ADMIN with 6-digit PIN hash, log in System_Version_Log)
 *  - GET  ?action=get_branding   (read White-Label organization branding from Settings tab)
 *  - GET  ?action=owner_dashboard&key=... (Owner SaaS usage & Owner_Billing telemetry, protected by OWNER_SECRET_KEY)
 *  - POST { action: 'owner_dashboard', ownerKey } (Owner SaaS usage & Owner_Billing telemetry)
 *  - POST { action: 'owner_control', ownerKey, ... } (Remote update Payment_Status / System_Status ACTIVE|SUSPENDED)
 *  - POST { action: 'save_branding', branding } (Save White-Label company_* keys into Settings tab with ScriptLock)
 *  - POST { action: 'reset_for_new_client', ... } (Wipe all test tabs incl. Payments/Job_Expenses/PM_Schedules/Assets, reset Settings passcodes from ScriptProperties / initial_admin_pin_hash, leave EMP-ADMIN/USR-ADMIN, set Owner_Billing ACTIVE)
 *  - POST { action: 'sync_all', tabs: {...} } (POST /api/gas/sync & auto-sync with ScriptLock)
 * Plus standalone Time-driven Trigger & Maintenance functions:
 *  - setupSheets()
 *  - cleanupUnusedTabs()
 *  - upgradeSystemVersion()
 *  - resetSystemToFreshStart()
 *  - resetForNewClient()
 *  - setupLineConfig()
 *  - setupLineTriggers()
 *  - testLinePush()
 *  - sendOverdue48hAlert()
 *  - sendDailySummary()
 */
export const GAS_CODE_TEMPLATE = `/**
 * ============================================================================
 * White-Label Field Service & Maintenance System — Google Apps Script Web App (Code.gs)
 * เชื่อมต่อไฟล์ Google Sheet "ระบบงานช่าง" + แจ้งเตือน LINE Messaging API + ระบบควบคุมสิทธิ์ Owner_Billing
 * ============================================================================
 *
 * ความสามารถครบทุกระบบ (พร้อมทั้งขายขาดโค้ด & ปล่อยเช่ารายเดือน SaaS):
 *  1. แยกแบรนด์องค์กรออกจากโค้ด 100% (ดึง company_name, company_subtitle, company_address, company_phone, company_tax_id จากแท็บ Settings)
 *  2. ซิงก์ข้อมูลแท็บหลักอัตโนมัติภายใต้ LockService.getScriptLock() + Anti-Overwrite Guard + getDisplayValues() + setNumberFormat('@')
 *  3. ระบบควบคุมสิทธิ์และบิลจากเจ้าของระบบ (แท็บ Owner_Billing) พร้อม Fail-Closed Strict Mode เมื่อถูกระงับ (SUSPENDED)
 *  4. ตรวจสอบสิทธิ์ฝั่งหลังบ้าน (Admin / Dept Head / Staff) และล็อกคำสั่งล้างข้อมูล/รีเซ็ตระบบด้วย OWNER_SECRET_KEY เท่านั้น
 *  5. รองรับหลายสาขา/พื้นที่ (Branch Append-Only) และกำหนดรหัสผ่านเริ่มต้นได้อิสระ (INITIAL_ADMIN_PIN_HASH / INITIAL_ADMIN_PIN ใน Script Properties)
 *
 * วิธีตั้งค่าครั้งแรก (ทำครั้งเดียว):
 *  1. ตรวจสอบ SPREADSHEET_ID ด้านล่างให้ตรงกับไฟล์ Google Sheet ของลูกค้า
 *  2. ไปที่ Project Settings (รูปเฟืองซ้ายมือ) -> Script Properties -> เพิ่มค่าที่จำเป็น:
 *       - OWNER_SECRET_KEY          = (รหัสลับเฉพาะเจ้าของระบบสำหรับ owner_dashboard / owner_control / reset)
 *       - INITIAL_ADMIN_PIN_HASH    = (ทางเลือก: SHA-256 Hash ของรหัส PIN 6 หลักสำหรับรีเซ็ตส่งมอบลูกค้า)
 *  3. เลือกฟังก์ชัน setupSheets แล้วกด Run (สร้างแผ่นงานครบทุกแท็บหลัก รวม Shift_Rosters, Audit_Logs, Settings, Owner_Billing)
 *  4. กด Deploy -> Manage deployments -> Edit -> New version -> Deploy
 *     (Execute as: Me | Who has access: Anyone)
 */

var SPREADSHEET_ID = '1UHAlIYt3T-7yjuv_LAKnbdNd9j_OaPj__tmwNyk759k';

var EMPLOYEES_TAB_NAME = 'Employees';
var LEGACY_USERS_TAB_NAME = 'Users';
var USERS_TAB_NAME = EMPLOYEES_TAB_NAME;
var SETTINGS_TAB_NAME = 'Settings';
var LINE_LOGS_TAB_NAME = 'LINE_Logs';
var VERSION_LOG_TAB_NAME = 'System_Version_Log';
var OWNER_BILLING_TAB_NAME = 'Owner_Billing';
var SHIFT_ROSTERS_TAB_NAME = 'Shift_Rosters';
var AUDIT_LOGS_TAB_NAME = 'Audit_Logs';

var SUSPENDED_ERROR_MESSAGE = 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์';

var DEFAULT_COMPANY_BRANDING = {
  company_name: 'TechFlow Service',
  company_subtitle: 'สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.',
  company_address: '',
  company_phone: '',
  company_tax_id: '',
  company_promptpay_id: '',
  company_logo_url: '',
  company_primary_color: '#0B3D91'
};

var ALL_MENU_PERMISSIONS = [
  'home',
  'form',
  'customer',
  'staff',
  'portal',
  'strack',
  'quotations',
  'summary',
  'employees',
  'settings'
];

var SHEET_SCHEMAS = [
  {
    name: 'การตอบแบบฟอร์ม 1',
    headers: [
      'ประทับเวลา',
      'รายละเอียดของปัญหา',
      'รูปภาพประกอบ (ถ้ามี)',
      'ชื่อ-นามสกุล',
      'แผนก',
      'กลุ่มอาการแจ้งซ่อม',
      'สถานะ',
      'ช่างผู้รับผิดชอบ',
      'หมายเหตุ',
      'วันที่เสร็จ',
      'Before_Photo_URLs',
      'After_Photo_URLs',
      'Customer_Signature_File_ID',
      'Customer_Signature_URL',
      'Signed_By_Name',
      'Signed_At',
      'Quotation_ID',
      'Payment_Status',
      'Asset_ID',
      'Asset_Name',
      'Scheduled_Date',
      'Scheduled_Time',
      'Customer_Rating',
      'Customer_Feedback',
      'Branch'
    ]
  },
  {
    name: 'รอดำเนินการ',
    headers: [
      'ประทับเวลา',
      'รายละเอียดของปัญหา',
      'รูปภาพประกอบ (ถ้ามี)',
      'ชื่อ-นามสกุล',
      'แผนก',
      'กลุ่มอาการแจ้งซ่อม',
      'สถานะ',
      'ช่างผู้รับผิดชอบ',
      'หมายเหตุ',
      'วันที่เสร็จ'
    ]
  },
  {
    name: 'กำลังดำเนินการ',
    headers: [
      'ประทับเวลา',
      'รายละเอียดของปัญหา',
      'รูปภาพประกอบ (ถ้ามี)',
      'ชื่อ-นามสกุล',
      'แผนก',
      'กลุ่มอาการแจ้งซ่อม',
      'สถานะ',
      'ช่างผู้รับผิดชอบ',
      'หมายเหตุ',
      'วันที่เสร็จ'
    ]
  },
  {
    name: 'ดำเนินการเสร็จสิ้น',
    headers: [
      'ประทับเวลา',
      'รายละเอียดของปัญหา',
      'รูปภาพประกอบ (ถ้ามี)',
      'ชื่อ-นามสกุล',
      'แผนก',
      'กลุ่มอาการแจ้งซ่อม',
      'สถานะ',
      'ช่างผู้รับผิดชอบ',
      'หมายเหตุ',
      'วันที่เสร็จ'
    ]
  },
  {
    name: 'Stock_Products',
    headers: [
      'SKU',
      'ชื่ออะไหล่',
      'หมวดหมู่',
      'สาขา',
      'ราคาทุน',
      'ราคาขาย',
      'คงเหลือ',
      'จุดเตือน',
      'หน่วยนับ',
      'จำนวนสั่งซื้อแนะนำ',
      'สถานะสต็อก',
      'สถานะแจ้งเตือนล่าสุด',
      'เวลาแจ้งเตือนล่าสุด',
      'อัปเดตล่าสุด',
      'จุดเก็บ / หมายเหตุ'
    ]
  },
  {
    name: 'Stock_Transactions',
    headers: [
      'ประทับเวลา',
      'ประเภท',
      'SKU',
      'ชื่ออะไหล่',
      'สาขา',
      'จำนวน',
      'คงเหลือใหม่',
      'ผู้ทำรายการ',
      'อ้างอิง',
      'Movement_ID',
      'หน่วยนับ',
      'จำนวนสุทธิ (+/-)',
      'ยอดก่อนทำรายการ',
      'ประเภทอ้างอิง',
      'บทบาทผู้ทำรายการ',
      'สถานะรายการ',
      'หมายเหตุ',
      'อ้างอิงยกเลิก (VOID)',
      'Unit_Cost_Snapshot'
    ]
  },
  {
    name: 'Outstanding Task',
    headers: [
      'สรุปงานซ่อมตามหน้างานจริง (1 รายการ = 1 งาน)',
      'รอดำเนินการ',
      'กำลังดำเนินการ',
      'ดำเนินการเสร็จสิ้น',
      'รวม'
    ]
  },
  {
    name: 'Employees',
    headers: [
      'รหัสพนักงาน',
      'รหัสประจำตัว',
      'ชื่อ-นามสกุล',
      'ตำแหน่ง',
      'แผนก',
      'เบอร์โทร',
      'ความเชี่ยวชาญ',
      'สถานะ',
      'รหัสผ่านพนักงาน',
      'วันที่เพิ่ม',
      'User_ID',
      'ระดับสิทธิ์',
      'สถานะบัญชี',
      'สิทธิ์เมนู',
      'PIN_4_หลัก',
      'อัปเดตล่าสุด',
      'Default_Shift_ID',
      'Granular_JSON',
      'Branch'
    ]
  },
  {
    name: 'Quotations',
    headers: [
      'เลขที่ใบเสนอราคา',
      'วันที่สร้าง',
      'ใช้ได้ถึง',
      'รหัสงานซ่อม',
      'ชื่อลูกค้า',
      'บริษัท / ทีม',
      'ชื่องาน / โครงการ',
      'สถานะ',
      'ส่วนลด',
      'VAT 7%',
      'หัก ณ ที่จ่าย (%)',
      'ยอดสุทธิรวม VAT',
      'รายการ (JSON)',
      'หมายเหตุ',
      'PDF_File_ID',
      'PDF_Share_URL',
      'Public_View_Token',
      'Paid_Amount',
      'Balance_Due',
      'Payment_Status',
      'PDF_Updated_At'
    ]
  },
  {
    name: 'Payments',
    headers: [
      'Payment_ID',
      'Timestamp',
      'Job_ID',
      'Quotation_ID',
      'Customer_Name',
      'Payment_Type',
      'Payment_Method',
      'Amount',
      'Slip_File_URL',
      'Receipt_PDF_URL',
      'Status',
      'Recorded_By',
      'Note'
    ]
  },
  {
    name: 'Job_Expenses',
    headers: [
      'Expense_ID',
      'Timestamp',
      'Job_ID',
      'Category',
      'Description',
      'Amount',
      'Receipt_URL',
      'Status',
      'Recorded_By'
    ]
  },
  {
    name: 'Attendance_Logs',
    headers: [
      'Log_ID',
      'Employee_ID',
      'Employee_Name',
      'Role',
      'Work_Date',
      'Login_At',
      'Logout_At',
      'Status',
      'Work_Minutes',
      'Work_Duration',
      'Note',
      'Adjusted_By',
      'Adjusted_At',
      'Shift_ID',
      'Shift_Name',
      'Is_Overnight',
      'Regular_Minutes',
      'OT_Minutes',
      'Late_Minutes',
      'Punctuality'
    ]
  },
  {
    name: 'Attendance_Logs_Archive',
    headers: [
      'Log_ID',
      'Employee_ID',
      'Employee_Name',
      'Role',
      'Work_Date',
      'Login_At',
      'Logout_At',
      'Status',
      'Work_Minutes',
      'Work_Duration',
      'Note',
      'Adjusted_By',
      'Adjusted_At',
      'Shift_ID',
      'Shift_Name',
      'Is_Overnight',
      'Regular_Minutes',
      'OT_Minutes',
      'Late_Minutes',
      'Punctuality'
    ]
  },
  {
    name: 'Work_Shifts',
    headers: [
      'Shift_ID',
      'Code',
      'Name',
      'Start_Time',
      'End_Time',
      'Break_Minutes',
      'Grace_Minutes',
      'OT_Grace_Minutes',
      'Standard_Minutes',
      'Is_Overnight',
      'Is_Default',
      'Active'
    ]
  },
  {
    name: VERSION_LOG_TAB_NAME,
    headers: [
      'Version',
      'Updated_At',
      'Updated_By',
      'Note',
      'Created_Sheets',
      'Added_Columns',
      'Checked_Sheets'
    ]
  },
  {
    name: 'PM_Schedules',
    headers: [
      'PM_ID',
      'ชื่องานบำรุงรักษา',
      'รหัสทรัพย์สิน',
      'ชื่อเครื่องจักร/ทรัพย์สิน',
      'สถานที่/แผนก',
      'หมวดงาน',
      'รอบความถี่ (วัน)',
      'กำหนดครั้งถัดไป',
      'ทำล่าสุดเมื่อ',
      'ใบงานล่าสุด',
      'ช่างผู้รับผิดชอบ',
      'รายการตรวจเช็ก',
      'สถานะ',
      'Branch'
    ]
  },
  {
    name: 'Assets',
    headers: [
      'Asset_ID',
      'รหัสครุภัณฑ์/เครื่องจักร',
      'ชื่อเครื่องจักร/จุดติดตั้ง',
      'หมวดหมู่',
      'สถานที่/แผนก',
      'จุดติดตั้งย่อย',
      'ยี่ห้อ/รุ่น',
      'Serial_Number',
      'วันติดตั้ง',
      'หมดประกัน',
      'สถานะ',
      'หมายเหตุ',
      'Branch'
    ]
  },
  {
    name: OWNER_BILLING_TAB_NAME,
    headers: [
      'Client_Name',
      'Contract_Type',
      'Monthly_Fee',
      'Due_Date',
      'Payment_Status',
      'System_Status',
      'Last_Paid_Date',
      'Note'
    ]
  },
  {
    name: 'Invoices',
    headers: [
      'Invoice_ID',
      'Document_Type',
      'Quotation_ID',
      'Customer_Name',
      'Customer_Company',
      'Customer_Tax_ID',
      'Project_Title',
      'Issue_Date',
      'Due_Date',
      'Subtotal',
      'Discount',
      'VAT_Amount',
      'WHT_Amount',
      'Grand_Total',
      'Paid_Amount',
      'Balance_Due',
      'Status',
      'Created_By',
      'Notes'
    ]
  },
  {
    name: 'MA_Contracts',
    headers: [
      'Contract_ID',
      'Contract_No',
      'Customer_Name',
      'Customer_Company',
      'Customer_Phone',
      'Title',
      'Start_Date',
      'End_Date',
      'Annual_Fee',
      'Visit_Quota',
      'Visits_Used',
      'SLA_Hours',
      'Status',
      'Notes'
    ]
  },
  {
    name: 'Utility_Meters',
    headers: [
      'Meter_ID',
      'รหัสมิเตอร์',
      'ชื่อมิเตอร์/จุดติดตั้ง',
      'ประเภท (ELECTRIC/WATER)',
      'สถานที่/อาคาร',
      'หน่วยนับ',
      'อัตราค่าบริการ (บาท/หน่วย)',
      'เกณฑ์เตือนใช้เกิน/รอบ',
      'เลขมิเตอร์ล่าสุด',
      'วันที่จดล่าสุด',
      'สถานะ',
      'หมายเหตุ'
    ]
  },
  {
    name: 'Utility_Readings',
    headers: [
      'Reading_ID',
      'Meter_ID',
      'รหัสมิเตอร์',
      'ชื่อมิเตอร์',
      'ประเภท',
      'สถานที่',
      'วันที่จด',
      'เลขครั้งก่อน',
      'เลขครั้งล่าสุด',
      'หน่วยที่ใช้',
      'หน่วยนับ',
      'อัตราต่อหน่วย',
      'ค่าใช้จ่ายประมาณการ (บาท)',
      'สถานะผิดปกติ',
      'ผู้จดบันทึก',
      'หมายเหตุ',
      'ลิงก์รูปถ่ายมิเตอร์'
    ]
  },
  {
    name: 'Warehouses',
    headers: ['Warehouse_ID', 'Code', 'Name', 'Type', 'Assigned_Technician', 'Address', 'Active', 'Created_At', 'Branch']
  },
  {
    name: 'Purchase_Requests',
    headers: ['PR_ID', 'PR_No', 'PO_No', 'Status', 'Warehouse_ID', 'Items_JSON', 'Estimated_Total', 'Requested_By', 'Requested_At', 'Approved_By', 'Approved_At', 'Received_At', 'Note']
  },
  {
    name: 'Shift_Rosters',
    headers: [
      'Roster_ID',
      'Department',
      'Employee_ID',
      'Employee_Name',
      'Work_Date',
      'Shift_Code',
      'Updated_By',
      'Updated_At',
      'Branch'
    ]
  },
  {
    name: 'Audit_Logs',
    headers: ['Audit_ID', 'Timestamp', 'Actor_ID', 'Actor_Name', 'Actor_Role', 'Action', 'Entity_Type', 'Entity_ID', 'Summary', 'Before_JSON', 'After_JSON']
  }
];

var PULL_TABS = [
  'การตอบแบบฟอร์ม 1',
  'Stock_Products',
  'Stock_Transactions',
  'Employees',
  'Quotations',
  'Invoices',
  'MA_Contracts',
  'Attendance_Logs',
  'Work_Shifts',
  'Shift_Rosters',
  'PM_Schedules',
  'Assets',
  'Utility_Meters',
  'Utility_Readings',
  'Warehouses',
  'Purchase_Requests',
  'Audit_Logs',
  VERSION_LOG_TAB_NAME
];

// รายชื่อแท็บหลักที่ใช้งานจริง — รวม Shift_Rosters, Warehouses, Purchase_Requests, Audit_Logs (รวม 28 แท็บ)
var PROTECTED_CORE_TABS = [
  'การตอบแบบฟอร์ม 1',
  'รอดำเนินการ',
  'กำลังดำเนินการ',
  'ดำเนินการเสร็จสิ้น',
  'Outstanding Task',
  'Stock_Products',
  'Stock_Transactions',
  'Employees',
  'Quotations',
  'Invoices',
  'MA_Contracts',
  'Payments',
  'Job_Expenses',
  'PM_Schedules',
  'Assets',
  'Utility_Meters',
  'Utility_Readings',
  'Attendance_Logs',
  'Attendance_Logs_Archive',
  'Work_Shifts',
  'Shift_Rosters',
  'Warehouses',
  'Purchase_Requests',
  'Audit_Logs',
  VERSION_LOG_TAB_NAME,
  SETTINGS_TAB_NAME,
  LINE_LOGS_TAB_NAME,
  OWNER_BILLING_TAB_NAME
];

function getSpreadsheet_() {
  if (SPREADSHEET_ID && SPREADSHEET_ID !== 'ใส่_SPREADSHEET_ID_ที่นี่') {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  throw new Error('กรุณาใส่ SPREADSHEET_ID จริงในตัวแปร SPREADSHEET_ID ก่อนใช้งาน');
}

/**
 * ============================================================================
 * 1) ฟังก์ชันสำหรับกด Run เพื่อตั้งค่าครั้งแรก (Setup Helpers)
 * ============================================================================
 */

/**
 * กดรันครั้งเดียวจาก Apps Script Editor:
 * สร้างแผ่นงานที่ยังไม่มีทั้งหมด (ข้ามแผ่นงานที่มีอยู่แล้ว โดยไม่ลบข้อมูลเดิม)
 * และสร้างแท็บ Users (พร้อมบัญชีเริ่มต้น Admin PIN 6 หลัก), Settings และ LINE_Logs
 */
function setupSheets() {
  var ss = getSpreadsheet_();
  var created = [];
  var skipped = [];

  for (var i = 0; i < SHEET_SCHEMAS.length; i++) {
    var schema = SHEET_SCHEMAS[i];
    if (ss.getSheetByName(schema.name)) {
      skipped.push(schema.name);
      continue;
    }

    var sheet = ss.insertSheet(schema.name);
    var headerRange = sheet.getRange(1, 1, 1, schema.headers.length);
    headerRange.setNumberFormat('@');
    headerRange.setValues([schema.headers]);
    styleHeaderRow_(sheet, schema.headers.length);
    created.push(schema.name);
  }

  ensureUsersSheet_(ss);
  ensureSettingsSheet_(ss);
  ensureLineLogsSheet_(ss);
  ensureOwnerBillingSheet_(ss);
  SpreadsheetApp.flush();

  Logger.log('สร้างแผ่นงานใหม่ (' + created.length + '): ' + (created.join(', ') || 'ไม่มี'));
  Logger.log('ข้ามแผ่นงานที่มีอยู่แล้ว (' + skipped.length + '): ' + (skipped.join(', ') || 'ไม่มี'));
  Logger.log('เตรียมแท็บ Employees, Settings, LINE_Logs, Attendance_Logs และ Owner_Billing เรียบร้อยแล้ว');
}

/**
 * ตรวจสอบและลบแผ่นงานว่างที่ไม่ได้ใช้งานแล้ว (เช่น ชีต1, ชีต2, ชีต3, Sheet1)
 * ปลอดภัย 100%: ล็อกรายชื่อแท็บหลักทั้ง 13 แท็บไว้ห้ามลบ และไม่ลบแท็บอื่นที่มีข้อมูลอยู่
 */
function cleanupUnusedTabs_(ss) {
  // รวมแท็บ Users เดิม (ถ้ามี) เข้าสู่แท็บ Employees ก่อนทำความสะอาด
  migrateLegacyUsersToEmployees_(ss, true);
  var sheets = ss.getSheets();
  var deletedTabs = [];
  var skippedNonEmptyTabs = [];
  var keptTabs = [];

  for (var i = 0; i < sheets.length; i++) {
    var sheet = sheets[i];
    var name = sheet.getName();
    if (PROTECTED_CORE_TABS.indexOf(name) !== -1) {
      keptTabs.push(name);
      continue;
    }

    var isEmpty = sheet.getLastRow() === 0 && sheet.getLastColumn() === 0;
    if (!isEmpty) {
      skippedNonEmptyTabs.push(name);
      keptTabs.push(name);
      continue;
    }

    // ห้ามลบจนไม่เหลือแผ่นงานเลยอย่างน้อยต้องเหลือ 1 แผ่นงาน
    if (ss.getSheets().length <= 1) {
      keptTabs.push(name);
      continue;
    }

    ss.deleteSheet(sheet);
    deletedTabs.push(name);
  }

  SpreadsheetApp.flush();
  var remainingTabs = ss.getSheets().map(function(s) { return s.getName(); });
  return {
    ok: true,
    cleanupSupported: true,
    deletedTabs: deletedTabs,
    skippedNonEmptyTabs: skippedNonEmptyTabs,
    keptTabs: keptTabs,
    remainingTabs: remainingTabs,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName()
  };
}

/**
 * กดรันจาก Apps Script Editor เพื่อลบแท็บว่างที่ไม่ได้ใช้ (เช่น ชีต1, ชีต2, ชีต3)
 */
function cleanupUnusedTabs() {
  var ss = getSpreadsheet_();
  var res = cleanupUnusedTabs_(ss);
  Logger.log('ลบแท็บที่ไม่ได้ใช้งาน (' + res.deletedTabs.length + '): ' + (res.deletedTabs.join(', ') || 'ไม่มี'));
  Logger.log('ข้ามแท็บที่มีข้อมูล (' + res.skippedNonEmptyTabs.length + '): ' + (res.skippedNonEmptyTabs.join(', ') || 'ไม่มี'));
  Logger.log('แท็บหลักที่ยังคงอยู่ (' + res.remainingTabs.length + '): ' + res.remainingTabs.join(', '));
  return res;
}

/**
 * ตรวจสอบและอัปเวอร์ชันโครงสร้างชีตหลัก (สร้างชีตที่ขาด + เติมหัวคอลัมน์ที่ขาดโดยไม่ลบข้อมูลเดิม)
 * และบันทึกประวัติลงแท็บ System_Version_Log
 */
function upgradeSystemVersion_(ss, payload) {
  var opts = payload || {};
  var version = String(opts.version || ('v' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy.MM.dd-HHmm'))).trim();
  var note = String(opts.note || 'อัปเวอร์ชันและตรวจสอบโครงสร้างชีตหลัก').trim();
  var upgradedBy = String(opts.upgradedBy || 'Admin').trim();
  var upgradedAt = String(opts.upgradedAt || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss')).trim();

  var createdSheets = [];
  var addedColumns = [];
  var checkedSheets = [];

  for (var i = 0; i < SHEET_SCHEMAS.length; i++) {
    var schema = SHEET_SCHEMAS[i];
    var sheet = ss.getSheetByName(schema.name);
    checkedSheets.push(schema.name);

    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
      var hdrRange = sheet.getRange(1, 1, 1, schema.headers.length);
      hdrRange.setNumberFormat('@');
      hdrRange.setValues([schema.headers]);
      styleHeaderRow_(sheet, schema.headers.length);
      createdSheets.push(schema.name);
      continue;
    }

    var lastCol = sheet.getLastColumn();
    var existingHeaders = lastCol > 0
      ? sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(h) { return String(h || '').trim(); })
      : [];

    if (existingHeaders.length === 0 || existingHeaders.every(function(h) { return !h; })) {
      var initRange = sheet.getRange(1, 1, 1, schema.headers.length);
      initRange.setNumberFormat('@');
      initRange.setValues([schema.headers]);
      styleHeaderRow_(sheet, schema.headers.length);
      addedColumns.push({ sheet: schema.name, columns: schema.headers.slice() });
      continue;
    }

    var missingCols = [];
    for (var c = 0; c < schema.headers.length; c++) {
      var expected = String(schema.headers[c]).trim();
      if (existingHeaders.indexOf(expected) === -1) {
        missingCols.push(expected);
      }
    }

    if (missingCols.length > 0) {
      var startCol = existingHeaders.length + 1;
      var appendRange = sheet.getRange(1, startCol, 1, missingCols.length);
      appendRange.setNumberFormat('@');
      appendRange.setValues([missingCols]);
      styleHeaderRow_(sheet, existingHeaders.length + missingCols.length);
      addedColumns.push({ sheet: schema.name, columns: missingCols });
    }
  }

  ensureUsersSheet_(ss);
  migrateLegacyUsersToEmployees_(ss, true);
  ensureSettingsSheet_(ss);
  ensureLineLogsSheet_(ss);
  ensureOwnerBillingSheet_(ss);

  var verSheet = ss.getSheetByName(VERSION_LOG_TAB_NAME);
  if (verSheet) {
    var addedSummary = addedColumns.map(function(item) {
      return item.sheet + ': ' + item.columns.join(', ');
    }).join(' | ');
    var nextRow = Math.max(2, verSheet.getLastRow() + 1);
    var rowRange = verSheet.getRange(nextRow, 1, 1, 7);
    rowRange.setNumberFormat('@');
    rowRange.setValues([[
      version,
      upgradedAt,
      upgradedBy,
      note,
      createdSheets.join(', ') || '-',
      addedSummary || '-',
      checkedSheets.join(', ')
    ]]);
  }

  SpreadsheetApp.flush();

  return {
    ok: true,
    upgradeHandled: true,
    version: version,
    note: note,
    upgradedBy: upgradedBy,
    upgradedAt: upgradedAt,
    createdSheets: createdSheets,
    addedColumns: addedColumns,
    checkedSheets: checkedSheets,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName()
  };
}

/**
 * กดรันจาก Apps Script Editor เพื่ออัปเวอร์ชันโครงสร้างชีตหลักและบันทึกลง System_Version_Log
 */
function upgradeSystemVersion() {
  var ss = getSpreadsheet_();
  var res = upgradeSystemVersion_(ss, {
    version: 'v' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy.MM.dd') + '-manual',
    note: 'รันอัปเวอร์ชันโครงสร้างชีตจาก Apps Script Editor',
    upgradedBy: 'Apps Script Admin'
  });
  Logger.log(JSON.stringify(res, null, 2));
  return res;
}

/**
 * ============================================================================
 * 2) ระบบความปลอดภัยฝั่งหลังบ้าน (Server-Side Enforcement, Concurrency Lock, Anti-Overwrite)
 *    หมายเหตุ: ยกเลิกการเชื่อมต่อ LINE Messaging API Token/Webhook และใช้ระบบแจ้งเตือนในแอปแทน
 * ============================================================================
 */

function recordInAppAlertLog_(ss, eventType, ticketId, title, message) {
  appendLineLog_(ss, eventType || 'in_app', ticketId || '', title || 'แจ้งเตือนในแอป', message || '', 'in_app', 'Recorded for In-App Notification');
  return {
    ok: true,
    inAppOnly: true,
    delivered: true,
    eventType: eventType || 'in_app',
    ticketId: ticketId || '',
    timestamp: new Date().toISOString()
  };
}

/**
 * ตรวจสอบสิทธิ์และรหัสผ่าน (PIN) ของผู้สั่งงานฝั่ง Code.gs (Server-Side Enforcement)
 * รองรับระดับสิทธิ์: 'Admin' | 'Dept Head' | 'Staff'
 */
function verifyActorAuth_(ss, payload, requiredLevel, targetDepartment) {
  var p = payload && typeof payload === 'object' ? payload : {};
  // หากส่ง OWNER_SECRET_KEY ที่ถูกต้องมา ให้ผ่านสิทธิ์สูงสุดเสมอ
  if (p.ownerKey && verifyOwnerSecretKey_(p.ownerKey).ok) {
    return { ok: true, role: 'Admin', actorId: 'OWNER', actorName: 'System Owner', department: '' };
  }

  var actorId = String(p.actorId || p.userId || '').trim();
  var actorName = String(p.actorName || p.actor || '').trim();
  var actorPin = String(p.actorPin || p.pin || '').trim();
  var actorRoleHint = String(p.actorRole || '').trim();

  var users = readUsersFromSheet_(ss);
  if (!users || users.length === 0) {
    return { ok: true, role: 'Admin', actorId: actorId || 'EMP-ADMIN', actorName: actorName || 'Admin', department: '' };
  }

  var matched = null;
  for (var i = 0; i < users.length; i++) {
    var u = users[i];
    if (actorId && (String(u.id || '').trim() === actorId || String(u.employeeId || '').trim() === actorId)) {
      matched = u;
      break;
    }
    if (!matched && actorName && String(u.name || '').trim().toLowerCase() === actorName.toLowerCase()) {
      matched = u;
    }
  }

  // กรณีเรียกผ่าน Backend Server ที่ตรวจสอบ Bearer Token มาแล้วและไม่ได้แนบ actorPin
  var resolvedRole = matched
    ? String(matched.accessRole || 'Staff').trim()
    : (actorRoleHint || 'Staff');

  if (matched && actorPin) {
    var storedPin = String(matched.pin || '').trim();
    if (storedPin && storedPin !== actorPin) {
      return { ok: false, status: 401, error: 'รหัส PIN ของผู้ใช้งานไม่ถูกต้อง (Server-Side Auth Failed)' };
    }
    if (matched.active === false) {
      return { ok: false, status: 403, error: 'บัญชีผู้ใช้งานถูกระงับสิทธิ์ชั่วคราว' };
    }
  }

  var isAdmin = resolvedRole === 'Admin' || (matched && (matched.employeeId === 'EMP-ADMIN' || matched.id === 'USR-ADMIN'));
  var isDeptHead = resolvedRole === 'Dept Head' || resolvedRole === 'หัวหน้าแผนก';

  if (requiredLevel === 'Admin' && !isAdmin) {
    return { ok: false, status: 403, error: 'คำสั่งนี้สงวนสิทธิ์เฉพาะ Admin เท่านั้น (Server-Side RBAC)' };
  }
  if (requiredLevel === 'Dept Head' && !isAdmin && !isDeptHead) {
    return { ok: false, status: 403, error: 'คำสั่งนี้ต้องใช้สิทธิ์ Admin หรือ Dept Head เท่านั้น' };
  }
  if (requiredLevel === 'Dept Head' && isDeptHead && !isAdmin && targetDepartment) {
    var actorDept = String((matched && matched.department) || p.actorDepartment || '').trim().toLowerCase();
    var reqDept = String(targetDepartment || '').trim().toLowerCase();
    if (actorDept && reqDept && actorDept !== reqDept) {
      return { ok: false, status: 403, error: 'Dept Head สามารถแก้ไขข้อมูลได้เฉพาะแผนกของตนเองเท่านั้น' };
    }
  }

  return {
    ok: true,
    role: isAdmin ? 'Admin' : (isDeptHead ? 'Dept Head' : 'Staff'),
    actorId: (matched && (matched.employeeId || matched.id)) || actorId || '',
    actorName: (matched && matched.name) || actorName || 'Staff',
    department: (matched && matched.department) || ''
  };
}

/**
 * Hard Anti-Overwrite Guard: ป้องกันหน้าเว็บที่ยังโหลดไม่เสร็จ โหมด Incognito ว่างเปล่า หรือมีแค่ EMP-ADMIN
 * เผลอส่ง sync_all หรือ writeSheetRows_ มาล้าง/เขียนทับข้อมูลจริงใน Google Sheets
 */
function isAntiOverwriteBlocked_(ss, tabName, incomingRows, allowForce) {
  if (allowForce === true) return { blocked: false };
  var sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() <= 1) return { blocked: false };

  var existingValues = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(1, sheet.getLastColumn())).getDisplayValues();
  var existingDataCount = 0;
  for (var e = 0; e < existingValues.length; e++) {
    var hasCell = false;
    for (var c = 0; c < existingValues[e].length; c++) {
      if (String(existingValues[e][c] || '').trim() !== '') {
        hasCell = true;
        break;
      }
    }
    if (hasCell) existingDataCount++;
  }
  if (existingDataCount === 0) return { blocked: false };

  var incomingDataRows = [];
  if (Array.isArray(incomingRows) && incomingRows.length > 1) {
    for (var r = 1; r < incomingRows.length; r++) {
      var rowArr = Array.isArray(incomingRows[r]) ? incomingRows[r] : [incomingRows[r]];
      var nonEmpty = false;
      for (var k = 0; k < rowArr.length; k++) {
        if (String(rowArr[k] === null || rowArr[k] === undefined ? '' : rowArr[k]).trim() !== '') {
          nonEmpty = true;
          break;
        }
      }
      if (nonEmpty) incomingDataRows.push(rowArr);
    }
  }

  // 1) ห้ามเขียนทับชีต Employees ที่มีพนักงานมากกว่า 1 แถว ด้วยข้อมูลว่างหรือมีแค่ EMP-ADMIN ตัวเดียว
  if (tabName === EMPLOYEES_TAB_NAME && existingDataCount > 1 && incomingDataRows.length <= 1) {
    var onlyDefaultAdmin = incomingDataRows.length === 0 || (
      String(incomingDataRows[0][0] || '').trim() === 'EMP-ADMIN' ||
      String(incomingDataRows[0][10] || '').trim() === 'USR-ADMIN' ||
      String(incomingDataRows[0][2] || '').trim().toLowerCase() === 'admin'
    );
    if (onlyDefaultAdmin || incomingDataRows.length <= 1) {
      return {
        blocked: true,
        error: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
        reason: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น (ชีต Employees มี ' + existingDataCount + ' แถว แต่ข้อมูลใหม่มี ' + incomingDataRows.length + ' แถว)'
      };
    }
  }

  // 2) ห้ามล้างหรือเขียนทับชีตข้อมูลหลักและชีตรายงานทุกชีต (Employees, Repair_Jobs, การตอบแบบฟอร์ม 1, Attendance_Logs, PM_Schedules ฯลฯ) ด้วยข้อมูลว่าง
  var protectedTabs = [
    EMPLOYEES_TAB_NAME,
    'Repair_Jobs',
    'การตอบแบบฟอร์ม 1',
    'Attendance_Logs',
    'PM_Schedules',
    'รอดำเนินการ',
    'กำลังดำเนินการ',
    'ดำเนินการเสร็จสิ้น',
    'Outstanding Task',
    'Stock',
    'Stock_Products',
    'Stock_Transactions',
    'Quotations',
    'Invoices',
    'Payments',
    'Job_Expenses',
    'Assets',
    'Utility_Meters',
    'Utility_Readings',
    'MA_Contracts',
    'Warehouses',
    'Purchase_Requests',
    'Shift_Rosters'
  ];
  var isReportTab = /report|summary|pivot|รายงาน|สรุป/i.test(String(tabName || ''));
  if ((protectedTabs.indexOf(tabName) !== -1 || isReportTab) && existingDataCount > 0 && incomingDataRows.length === 0) {
    return {
      blocked: true,
      error: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
      reason: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น (ชีต ' + tabName + ' มีอยู่ ' + existingDataCount + ' แถว)'
    };
  }

  return { blocked: false };
}

/**
 * Concurrency-Locked Job Claim (รับงานแบบ Atomic ภายใต้ LockService ป้องกันช่างกดรับงานซ้อน)
 */
function claimRepairLocked_(ss, payload) {
  return withScriptLock_(25000, function() {
    var auth = verifyActorAuth_(ss, payload, 'Staff');
    if (!auth.ok) return auth;

    var jobId = String((payload && (payload.jobId || payload.ticketId || payload.id)) || '').trim();
    var rowIndex = Number(payload && payload.rowIndex) || 0;
    var techName = String((payload && (payload.technician || payload.actorName)) || auth.actorName || '').trim();
    var techId = String((payload && (payload.employeeId || payload.actorId)) || auth.actorId || '').trim();
    if (!techName) {
      return { ok: false, error: 'กรุณาระบุชื่อช่างที่กดรับงาน' };
    }

    var sheet = ss.getSheetByName('การตอบแบบฟอร์ม 1');
    if (!sheet || sheet.getLastRow() < 2) {
      return { ok: false, error: 'ไม่พบชีตใบแจ้งซ่อมในระบบ' };
    }

    var rows = sheet.getRange(1, 1, sheet.getLastRow(), sheet.getLastColumn()).getDisplayValues();
    var targetRow = -1;
    if (rowIndex >= 2 && rowIndex <= rows.length) {
      targetRow = rowIndex;
    } else if (jobId) {
      var mNum = jobId.match(/REP-(\d+)/i);
      if (mNum) {
        var idx = parseInt(mNum[1], 10) + 1;
        if (idx >= 2 && idx <= rows.length) targetRow = idx;
      }
      if (targetRow === -1) {
        for (var r = 1; r < rows.length; r++) {
          if (String(rows[r][0] || '').trim() === jobId) {
            targetRow = r + 1;
            break;
          }
        }
      }
    }

    if (targetRow === -1) {
      return { ok: false, error: 'ไม่พบใบงานที่ต้องการรับ: ' + jobId };
    }

    var curRow = rows[targetRow - 1];
    var curStatus = String(curRow[6] || '').trim() || 'รอดำเนินการ';
    var curTech = String(curRow[7] || '').trim();
    var allowOverride = auth.role === 'Admin' || auth.role === 'Dept Head';

    if (curStatus === 'ดำเนินการเสร็จสิ้น') {
      return { ok: false, conflict: true, error: 'ใบงานนี้ดำเนินการเสร็จสิ้นแล้ว ไม่สามารถรับซ้ำได้' };
    }
    if (curTech && curTech.toLowerCase() !== techName.toLowerCase() && !allowOverride) {
      return {
        ok: false,
        conflict: true,
        claimedBy: curTech,
        error: 'ใบงานนี้ถูกรับไปแล้วโดย ' + curTech + ' (Concurrency Lock)'
      };
    }

    sheet.getRange(targetRow, 7).setNumberFormat('@').setValue('กำลังดำเนินการ');
    sheet.getRange(targetRow, 8).setNumberFormat('@').setValue(techName);
    var oldNote = String(curRow[8] || '').trim();
    var claimTag = '[รับงานโดย: ' + techName + (techId ? ' (' + techId + ')' : '') + ' · ' + formatThaiDateTime_(new Date()) + ']';
    if (oldNote.indexOf('[รับงานโดย:') === -1) {
      sheet.getRange(targetRow, 9).setNumberFormat('@').setValue(oldNote ? (oldNote + ' ' + claimTag) : claimTag);
    }

    appendAuditLogRow_(ss, {
      actorId: techId || 'STAFF',
      actorName: techName,
      actorRole: auth.role,
      action: 'CLAIM_JOB',
      entityType: 'REPAIR',
      entityId: jobId || ('ROW-' + targetRow),
      summary: techName + ' กดรับงาน ' + (jobId || ('แถว ' + targetRow)) + ' สำเร็จ (Locked)'
    });
    SpreadsheetApp.flush();

    return {
      ok: true,
      locked: true,
      claimed: true,
      jobId: jobId || ('ROW-' + targetRow),
      technician: techName,
      status: 'กำลังดำเนินการ'
    };
  });
}

/**
 * Concurrency-Locked Batch PM Schedule Save (บันทึกแผน PM เป็นชุดจากหน้าเว็บหรือการนำเข้า Excel/Sheets)
 */
function savePmSchedulesLocked_(ss, items, actorName) {
  return withScriptLock_(25000, function() {
    var list = Array.isArray(items) ? items : [];
    if (list.length === 0) {
      return { ok: true, savedCount: 0 };
    }
    var schema = null;
    for (var s = 0; s < SHEET_SCHEMAS.length; s++) {
      if (SHEET_SCHEMAS[s].name === 'PM_Schedules') {
        schema = SHEET_SCHEMAS[s];
        break;
      }
    }
    var headers = schema ? schema.headers : [
      'PM_ID', 'ชื่องานบำรุงรักษา', 'รหัสทรัพย์สิน', 'ชื่อเครื่องจักร/ทรัพย์สิน',
      'สถานที่/แผนก', 'หมวดงาน', 'รอบความถี่ (วัน)', 'กำหนดครั้งถัดไป',
      'ทำล่าสุดเมื่อ', 'ใบงานล่าสุด', 'ช่างผู้รับผิดชอบ', 'รายการตรวจเช็ก', 'สถานะ', 'Branch'
    ];
    var sheet = ss.getSheetByName('PM_Schedules');
    if (!sheet) {
      sheet = ss.insertSheet('PM_Schedules');
      sheet.getRange(1, 1, 1, headers.length).setNumberFormat('@').setValues([headers]);
      styleHeaderRow_(sheet, headers.length);
    } else if (sheet.getLastColumn() < headers.length) {
      var existHdr = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
      for (var c = 0; c < headers.length; c++) {
        if (existHdr.indexOf(headers[c]) === -1) {
          sheet.getRange(1, sheet.getLastColumn() + 1).setNumberFormat('@').setValue(headers[c]);
        }
      }
    }

    var existingRows = readSheetRows_(ss, 'PM_Schedules');
    var hdrRow = existingRows.length > 0 ? existingRows[0] : headers.slice();
    var idToRowIdx = {};
    for (var r = 1; r < existingRows.length; r++) {
      var pid = String(existingRows[r][0] || '').trim();
      if (pid) idToRowIdx[pid] = r + 1;
    }

    var savedCount = 0;
    for (var i = 0; i < list.length; i++) {
      var pm = list[i] || {};
      var title = String(pm.title || '').trim();
      if (!title) continue;
      var pmId = String(pm.id || ('PM-' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd') + '-' + String(100 + i))).trim();
      var rowVals = [
        pmId,
        title,
        String(pm.assetId || '').trim(),
        String(pm.assetName || '').trim(),
        String(pm.department || 'ฝ่ายอาคาร').trim(),
        String(pm.issueGroup || 'ระบบปรับอากาศ (HVAC)').trim(),
        String(Number(pm.frequencyDays) || 30),
        String(pm.nextDueDate || '').trim(),
        String(pm.lastCompletedAt || '').trim(),
        String(pm.lastJobId || '').trim(),
        String(pm.assignedTechnician || '').trim(),
        String(pm.checklistNote || '').trim(),
        String(pm.status || 'ACTIVE').trim(),
        String(pm.branch || '').trim()
      ];
      while (rowVals.length < hdrRow.length) rowVals.push('');
      var writeAt = idToRowIdx[pmId] || (sheet.getLastRow() + 1);
      sheet.getRange(writeAt, 1, 1, rowVals.length).setNumberFormat('@').setValues([rowVals]);
      idToRowIdx[pmId] = writeAt;
      savedCount++;
    }

    appendAuditLogRow_(ss, {
      actorId: 'PM-SYNC',
      actorName: String(actorName || 'Admin'),
      actorRole: 'Admin',
      action: 'BATCH_PM_SAVE',
      entityType: 'SETTINGS',
      entityId: 'PM_Schedules',
      summary: 'บันทึกแผนบำรุงรักษา PM เป็นชุดจำนวน ' + savedCount + ' รายการ'
    });
    SpreadsheetApp.flush();

    return { ok: true, locked: true, savedCount: savedCount };
  });
}

/**
 * ============================================================================
 * 4) แท็บ Users, Settings และ LINE_Logs
 * ============================================================================
 */

function ensureSettingsSheet_(ss) {
  var sheet = ss.getSheetByName(SETTINGS_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SETTINGS_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var headers = ['key', 'value', 'updatedAt'];
    var hRange = sheet.getRange(1, 1, 1, headers.length);
    hRange.setNumberFormat('@');
    hRange.setValues([headers]);
    styleHeaderRow_(sheet, headers.length);
  }
  // เติมคีย์แบรนด์องค์กรเริ่มต้นเฉพาะคีย์ที่ยังไม่มีในแท็บ Settings (ไม่ทับค่าที่ลูกค้าปรับแต่งไว้แล้ว)
  var existingKeys = {};
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var keyRows = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < keyRows.length; i++) {
      var k = String(keyRows[i][0] || '').trim();
      if (k) existingKeys[k] = true;
    }
  }
  var defaultBrandKeys = [
    'company_name',
    'company_subtitle',
    'company_address',
    'company_phone',
    'company_tax_id',
    'company_promptpay_id',
    'company_logo_url',
    'company_primary_color'
  ];
  var nowIso = new Date().toISOString();
  var rowsToAppend = [];
  for (var b = 0; b < defaultBrandKeys.length; b++) {
    var bk = defaultBrandKeys[b];
    if (!existingKeys[bk]) {
      rowsToAppend.push([bk, String(DEFAULT_COMPANY_BRANDING[bk] || ''), nowIso]);
    }
  }
  if (rowsToAppend.length > 0) {
    var startRow = sheet.getLastRow() + 1;
    var addRange = sheet.getRange(startRow, 1, rowsToAppend.length, 3);
    addRange.setNumberFormat('@');
    addRange.setValues(rowsToAppend);
  }
  return sheet;
}

function readAllSettingsMap_(ss) {
  var map = {};
  var sheet = ss.getSheetByName(SETTINGS_TAB_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return map;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    var k = String(rows[i][0] || '').trim();
    if (k) map[k] = String(rows[i][1] || '').trim();
  }
  return map;
}

function sanitizeHexColorGas_(val, fallback) {
  var s = String(val || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(s) ? s.toUpperCase() : (fallback || '#0B3D91');
}

function getCompanyBranding_(ss) {
  var map = readAllSettingsMap_(ss);
  var companyName = map['company_name'] || DEFAULT_COMPANY_BRANDING.company_name;
  var companySubtitle = map['company_subtitle'] !== undefined && map['company_subtitle'] !== ''
    ? map['company_subtitle']
    : (map['company_name'] ? '' : DEFAULT_COMPANY_BRANDING.company_subtitle);
  return {
    companyName: companyName,
    companySubtitle: companySubtitle,
    companyAddress: map['company_address'] || '',
    companyPhone: map['company_phone'] || '',
    companyTaxId: map['company_tax_id'] || '',
    promptPayId: map['company_promptpay_id'] || '',
    logoUrl: map['company_logo_url'] || '',
    primaryColor: sanitizeHexColorGas_(map['company_primary_color'], '#0B3D91')
  };
}

function saveCompanyBranding_(ss, input) {
  var b = input && typeof input === 'object' ? input : {};
  var nextName = String(b.companyName !== undefined ? b.companyName : (b.company_name !== undefined ? b.company_name : '')).trim().slice(0, 120);
  if (!nextName) nextName = DEFAULT_COMPANY_BRANDING.company_name;
  var nextSubtitle = String(b.companySubtitle !== undefined ? b.companySubtitle : (b.company_subtitle !== undefined ? b.company_subtitle : '')).trim().slice(0, 200);
  var nextAddress = String(b.companyAddress !== undefined ? b.companyAddress : (b.company_address !== undefined ? b.company_address : '')).trim().slice(0, 300);
  var nextPhone = String(b.companyPhone !== undefined ? b.companyPhone : (b.company_phone !== undefined ? b.company_phone : '')).trim().slice(0, 60);
  var nextTaxId = String(b.companyTaxId !== undefined ? b.companyTaxId : (b.company_tax_id !== undefined ? b.company_tax_id : '')).trim().slice(0, 40);
  var nextPromptPay = String(b.promptPayId !== undefined ? b.promptPayId : (b.company_promptpay_id !== undefined ? b.company_promptpay_id : '')).replace(/\D/g, '').slice(0, 15);
  var rawLogo = String(b.logoUrl !== undefined ? b.logoUrl : (b.company_logo_url !== undefined ? b.company_logo_url : '')).trim().slice(0, 500);
  var nextLogo = (rawLogo.indexOf('https://') === 0 || rawLogo.indexOf('/api/media/logo_') === 0) ? rawLogo : '';
  var nextColor = sanitizeHexColorGas_(b.primaryColor !== undefined ? b.primaryColor : b.company_primary_color, '#0B3D91');

  upsertSettingValue_(ss, 'company_name', nextName);
  upsertSettingValue_(ss, 'company_subtitle', nextSubtitle);
  upsertSettingValue_(ss, 'company_address', nextAddress);
  upsertSettingValue_(ss, 'company_phone', nextPhone);
  upsertSettingValue_(ss, 'company_tax_id', nextTaxId);
  upsertSettingValue_(ss, 'company_promptpay_id', nextPromptPay);
  upsertSettingValue_(ss, 'company_logo_url', nextLogo);
  upsertSettingValue_(ss, 'company_primary_color', nextColor);
  SpreadsheetApp.flush();

  return {
    companyName: nextName,
    companySubtitle: nextSubtitle,
    companyAddress: nextAddress,
    companyPhone: nextPhone,
    companyTaxId: nextTaxId,
    promptPayId: nextPromptPay,
    logoUrl: nextLogo,
    primaryColor: nextColor
  };
}

function getDepartmentsConfig_(ss) {
  var map = readAllSettingsMap_(ss);
  var raw = map['departments_json'] || '';
  if (!raw) return [];
  try {
    var parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveDepartmentsConfig_(ss, departments) {
  var list = Array.isArray(departments) ? departments : [];
  var names = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    if (item && item.name && item.active !== false) {
      names.push(String(item.name).trim());
    }
  }
  upsertSettingValue_(ss, 'departments_json', JSON.stringify(list));
  upsertSettingValue_(ss, 'department_names', names.join(', '));
  SpreadsheetApp.flush();
  return list;
}

/**
 * ============================================================================
 * 4A) ระบบควบคุมสิทธิ์และบิลเจ้าของระบบ (Owner_Billing + Remote SaaS Control)
 * ============================================================================
 */

var OWNER_BILLING_HEADERS = [
  'Client_Name',
  'Contract_Type',
  'Monthly_Fee',
  'Due_Date',
  'Payment_Status',
  'System_Status',
  'Last_Paid_Date',
  'Note'
];

function ensureOwnerBillingSheet_(ss) {
  var sheet = ss.getSheetByName(OWNER_BILLING_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(OWNER_BILLING_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var hRange = sheet.getRange(1, 1, 1, OWNER_BILLING_HEADERS.length);
    hRange.setNumberFormat('@');
    hRange.setValues([OWNER_BILLING_HEADERS]);
    styleHeaderRow_(sheet, OWNER_BILLING_HEADERS.length);
  }
  if (sheet.getLastRow() <= 1) {
    var brand = getCompanyBranding_(ss);
    var initRow = [
      brand.companyName || DEFAULT_COMPANY_BRANDING.company_name,
      'MONTHLY_SAAS',
      '0',
      '',
      'PAID',
      'ACTIVE',
      '',
      'เริ่มต้นระบบพร้อมใช้งาน'
    ];
    var rRange = sheet.getRange(2, 1, 1, OWNER_BILLING_HEADERS.length);
    rRange.setNumberFormat('@');
    rRange.setValues([initRow]);
  }
  return sheet;
}

function readOwnerBilling_(ss) {
  var sheet = ss.getSheetByName(OWNER_BILLING_TAB_NAME);
  if (!sheet || sheet.getLastRow() <= 1) {
    var brand = getCompanyBranding_(ss);
    return {
      exists: Boolean(sheet),
      clientName: brand.companyName || DEFAULT_COMPANY_BRANDING.company_name,
      contractType: 'MONTHLY_SAAS',
      monthlyFee: '0',
      dueDate: '',
      paymentStatus: 'PAID',
      systemStatus: 'ACTIVE',
      lastPaidDate: '',
      note: ''
    };
  }
  var row = sheet.getRange(2, 1, 1, OWNER_BILLING_HEADERS.length).getDisplayValues()[0];
  var rawContract = String(row[1] || 'MONTHLY_SAAS').trim().toUpperCase();
  var rawPay = String(row[4] || 'PAID').trim().toUpperCase();
  var rawSys = String(row[5] || 'ACTIVE').trim().toUpperCase();
  return {
    exists: true,
    clientName: String(row[0] || '').trim(),
    contractType: rawContract === 'ONE_TIME_SALE' ? 'ONE_TIME_SALE' : 'MONTHLY_SAAS',
    monthlyFee: String(row[2] || '0').trim(),
    dueDate: String(row[3] || '').trim(),
    paymentStatus: (rawPay === 'PENDING' || rawPay === 'OVERDUE') ? rawPay : 'PAID',
    systemStatus: rawSys === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
    lastPaidDate: String(row[6] || '').trim(),
    note: String(row[7] || '').trim()
  };
}

var OWNER_STATUS_CACHE_KEY = 'owner_sys_status_v1';

function clearOwnerStatusCache_() {
  try {
    CacheService.getScriptCache().remove(OWNER_STATUS_CACHE_KEY);
  } catch (e) {}
}

function isSystemSuspended_(ss) {
  try {
    var cached = CacheService.getScriptCache().get(OWNER_STATUS_CACHE_KEY);
    if (cached === 'SUSPENDED') return true;
    if (cached === 'ACTIVE') return false;
  } catch (e) {}

  var sheet = ss.getSheetByName(OWNER_BILLING_TAB_NAME);
  if (!sheet || sheet.getLastRow() <= 1) {
    try { CacheService.getScriptCache().put(OWNER_STATUS_CACHE_KEY, 'ACTIVE', 30); } catch (e) {}
    return false;
  }
  var statusVal = String(sheet.getRange(2, 6).getDisplayValue() || '').trim().toUpperCase();
  var suspended = statusVal === 'SUSPENDED';
  try {
    CacheService.getScriptCache().put(OWNER_STATUS_CACHE_KEY, suspended ? 'SUSPENDED' : 'ACTIVE', 30);
  } catch (e) {}
  return suspended;
}

function constantTimeEqualGas_(a, b) {
  var s1 = String(a || '');
  var s2 = String(b || '');
  var len = Math.max(s1.length, s2.length);
  var diff = s1.length ^ s2.length;
  for (var i = 0; i < len; i++) {
    var c1 = i < s1.length ? s1.charCodeAt(i) : 0;
    var c2 = i < s2.length ? s2.charCodeAt(i) : 0;
    diff |= (c1 ^ c2);
  }
  return diff === 0;
}

function verifyOwnerSecretKey_(providedKey) {
  var props = PropertiesService.getScriptProperties();
  var expected = String(props.getProperty('OWNER_SECRET_KEY') || '').trim();
  if (!expected) {
    return {
      ok: false,
      error: 'ยังไม่ได้ตั้งค่า OWNER_SECRET_KEY ใน Script Properties ของ Google Apps Script'
    };
  }
  var supplied = String(providedKey || '').trim();
  if (!supplied || !constantTimeEqualGas_(supplied, expected)) {
    return {
      ok: false,
      unauthorized: true,
      error: 'OWNER_SECRET_KEY ไม่ถูกต้อง (ไม่ได้รับอนุญาต)'
    };
  }
  return { ok: true };
}

function countNonEmptyDataRows_(ss, tabName) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() <= 1) return 0;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.min(sheet.getLastColumn(), 3)).getDisplayValues();
  var count = 0;
  for (var i = 0; i < rows.length; i++) {
    var hasVal = false;
    for (var c = 0; c < rows[i].length; c++) {
      if (String(rows[i][c] || '').trim() !== '') {
        hasVal = true;
        break;
      }
    }
    if (hasVal) count++;
  }
  return count;
}

function getOwnerDashboardData_(ss) {
  ensureOwnerBillingSheet_(ss);
  var billing = readOwnerBilling_(ss);
  var branding = getCompanyBranding_(ss);
  var counts = {
    repairs: countNonEmptyDataRows_(ss, 'การตอบแบบฟอร์ม 1'),
    stockProducts: countNonEmptyDataRows_(ss, 'Stock_Products'),
    quotations: countNonEmptyDataRows_(ss, 'Quotations'),
    employees: countNonEmptyDataRows_(ss, 'Employees'),
    payments: countNonEmptyDataRows_(ss, 'Payments')
  };
  return {
    ok: true,
    ownerDashboard: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    branding: branding,
    billing: billing,
    usage: counts,
    counts: counts,
    serverTime: new Date().toISOString()
  };
}

function applyOwnerControlLocked_(ss, payload) {
  return withScriptLock_(25000, function() {
    var sheet = ensureOwnerBillingSheet_(ss);
    var current = readOwnerBilling_(ss);
    var opts = payload && typeof payload === 'object' ? payload : {};

    var nextClientName = opts.clientName !== undefined
      ? String(opts.clientName || '').trim().slice(0, 140)
      : current.clientName;

    var rawContract = opts.contractType !== undefined
      ? String(opts.contractType || '').trim().toUpperCase()
      : current.contractType;
    var nextContractType = rawContract === 'ONE_TIME_SALE' ? 'ONE_TIME_SALE' : 'MONTHLY_SAAS';

    var nextMonthlyFee = opts.monthlyFee !== undefined
      ? String(opts.monthlyFee === null ? '0' : opts.monthlyFee).trim().slice(0, 30)
      : current.monthlyFee;

    var nextDueDate = opts.dueDate !== undefined
      ? String(opts.dueDate || '').trim().slice(0, 30)
      : current.dueDate;

    var rawPay = opts.paymentStatus !== undefined
      ? String(opts.paymentStatus || '').trim().toUpperCase()
      : current.paymentStatus;
    var nextPaymentStatus = (rawPay === 'PENDING' || rawPay === 'OVERDUE') ? rawPay : 'PAID';

    var rawSys = opts.systemStatus !== undefined
      ? String(opts.systemStatus || '').trim().toUpperCase()
      : current.systemStatus;
    var nextSystemStatus = rawSys === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE';

    var nextLastPaidDate = opts.lastPaidDate !== undefined
      ? String(opts.lastPaidDate || '').trim().slice(0, 30)
      : current.lastPaidDate;
    if (opts.paymentStatus && nextPaymentStatus === 'PAID' && opts.lastPaidDate === undefined) {
      nextLastPaidDate = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
    }

    var nextNote = opts.note !== undefined
      ? String(opts.note || '').trim().slice(0, 300)
      : current.note;

    var rowValues = [
      nextClientName || current.clientName || DEFAULT_COMPANY_BRANDING.company_name,
      nextContractType,
      nextMonthlyFee || '0',
      nextDueDate,
      nextPaymentStatus,
      nextSystemStatus,
      nextLastPaidDate,
      nextNote
    ];

    var range = sheet.getRange(2, 1, 1, OWNER_BILLING_HEADERS.length);
    range.setNumberFormat('@');
    range.setValues([rowValues]);

    // บันทึกประวัติการควบคุมจากเจ้าของระบบลง System_Version_Log
    var verSheet = ss.getSheetByName(VERSION_LOG_TAB_NAME);
    if (verSheet && verSheet.getLastRow() >= 1) {
      var nowThai = formatThaiDateTime_(new Date());
      var logRow = [
        'owner-control',
        nowThai,
        'System Owner',
        'อัปเดต Owner_Billing: System=' + nextSystemStatus + ' | Payment=' + nextPaymentStatus + (nextNote ? ' (' + nextNote + ')' : ''),
        '-',
        '-',
        OWNER_BILLING_TAB_NAME
      ];
      var logNext = Math.max(2, verSheet.getLastRow() + 1);
      var logRng = verSheet.getRange(logNext, 1, 1, logRow.length);
      logRng.setNumberFormat('@');
      logRng.setValues([logRow]);
    }

    SpreadsheetApp.flush();
    try {
      CacheService.getScriptCache().put(OWNER_STATUS_CACHE_KEY, nextSystemStatus, 30);
    } catch (e) {}
    return {
      ok: true,
      locked: true,
      ownerControlApplied: true,
      billing: readOwnerBilling_(ss),
      updatedAt: new Date().toISOString()
    };
  });
}

function readSettingValue_(ss, key) {
  var sheet = ss.getSheetByName(SETTINGS_TAB_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return '';
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getDisplayValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      return String(rows[i][1] || '').trim();
    }
  }
  return '';
}

function upsertSettingValue_(ss, key, value) {
  var sheet = ensureSettingsSheet_(ss);
  var now = new Date().toISOString();
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    var keys = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
    for (var i = 0; i < keys.length; i++) {
      if (String(keys[i][0] || '').trim() === key) {
        var r = sheet.getRange(i + 2, 1, 1, 3);
        r.setNumberFormat('@');
        r.setValues([[key, String(value), now]]);
        return;
      }
    }
  }
  var newRange = sheet.getRange(lastRow + 1, 1, 1, 3);
  newRange.setNumberFormat('@');
  newRange.setValues([[key, String(value), now]]);
}

function ensureLineLogsSheet_(ss) {
  var sheet = ss.getSheetByName(LINE_LOGS_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(LINE_LOGS_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var headers = ['เวลา', 'ประเภท', 'รหัสอ้างอิง', 'หัวข้อ', 'ข้อความ', 'สถานะ', 'รายละเอียด'];
    var hRange = sheet.getRange(1, 1, 1, headers.length);
    hRange.setNumberFormat('@');
    hRange.setValues([headers]);
    styleHeaderRow_(sheet, headers.length);
  }
  return sheet;
}

function appendLineLog_(ss, eventType, ticketId, title, message, status, detail) {
  try {
    if (!ss) return;
    var sheet = ensureLineLogsSheet_(ss);
    var row = [
      formatThaiDateTime_(new Date()),
      String(eventType || ''),
      String(ticketId || ''),
      String(title || '').slice(0, 120),
      String(message || '').slice(0, 300),
      String(status || ''),
      String(detail || '').slice(0, 200)
    ];
    var nextRow = sheet.getLastRow() + 1;
    var range = sheet.getRange(nextRow, 1, 1, 7);
    range.setNumberFormat('@');
    range.setValues([row]);

    // จำกัดประวัติไว้ล่าสุดไม่เกิน 500 แถวเพื่อความเร็วของ Google Sheet
    if (sheet.getLastRow() > 520) {
      sheet.deleteRows(2, sheet.getLastRow() - 501);
    }
  } catch (err) {
    Logger.log('appendLineLog_ error: ' + err);
  }
}

/**
 * ล้างข้อมูลประวัติการแจ้งเตือนทั้งหมดในแท็บ LINE_Logs (คงหัวตารางแถวที่ 1 ไว้ครบถ้วน)
 */
function clearLineLogs_(ss, actorName) {
  var sheet = ensureLineLogsSheet_(ss);
  var lastRow = sheet.getLastRow();
  var clearedRows = 0;
  if (lastRow > 1) {
    clearedRows = lastRow - 1;
    sheet.deleteRows(2, clearedRows);
  }

  var verSheet = ss.getSheetByName(VERSION_LOG_TAB_NAME);
  if (verSheet && verSheet.getLastRow() >= 1) {
    var logRow = [
      'clear-line-logs',
      formatThaiDateTime_(new Date()),
      String(actorName || 'Admin').trim().slice(0, 80),
      'ล้างข้อความแจ้งเตือนในแท็บ LINE_Logs จำนวน ' + clearedRows + ' แถว (คงหัวตารางเดิม)',
      '-',
      '-',
      LINE_LOGS_TAB_NAME
    ];
    var logNext = Math.max(2, verSheet.getLastRow() + 1);
    var logRng = verSheet.getRange(logNext, 1, 1, logRow.length);
    logRng.setNumberFormat('@');
    logRng.setValues([logRow]);
  }

  SpreadsheetApp.flush();
  return {
    ok: true,
    locked: true,
    clearedRows: clearedRows,
    tabName: LINE_LOGS_TAB_NAME,
    clearedAt: new Date().toISOString()
  };
}

function clearLineLogs() {
  var ss = getSpreadsheet_();
  return withScriptLock_(15000, function() {
    var res = clearLineLogs_(ss, 'AppsScript-Admin');
    Logger.log('ล้างประวัติ LINE_Logs สำเร็จ: ' + JSON.stringify(res));
    return res;
  });
}

/**
 * เตรียมแท็บ Users และเติมบัญชีเริ่มต้น Admin (ใช้ SHA-256 Hash ของ PIN 6 หลัก) เฉพาะกรณีที่ยังไม่มีข้อมูลผู้ใช้เลย
 */
var UNIFIED_ADMIN_PIN_HASH = '01fd4d10e2dc405cf1909b47689607a412808ecb8b11e98d588c270b3bf9d36a';

function resolveInitialAdminPinHash_(ss) {
  var props = PropertiesService.getScriptProperties();
  var candidate = String(
    props.getProperty('INITIAL_ADMIN_PIN_HASH') ||
    readSettingValue_(ss, 'initial_admin_pin_hash') ||
    props.getProperty('INITIAL_ADMIN_PIN') ||
    readSettingValue_(ss, 'initial_admin_pin') ||
    UNIFIED_ADMIN_PIN_HASH
  ).trim();
  if (/^[0-9a-f]{64}$/i.test(candidate)) return candidate.toLowerCase();
  if (/^\\d{6}$/.test(candidate)) return candidate;
  return UNIFIED_ADMIN_PIN_HASH;
}

var UNIFIED_EMPLOYEE_HEADERS = [
  'รหัสพนักงาน',
  'รหัสประจำตัว',
  'ชื่อ-นามสกุล',
  'ตำแหน่ง',
  'แผนก',
  'เบอร์โทร',
  'ความเชี่ยวชาญ',
  'สถานะ',
  'รหัสผ่านพนักงาน',
  'วันที่เพิ่ม',
  'User_ID',
  'ระดับสิทธิ์',
  'สถานะบัญชี',
  'สิทธิ์เมนู',
  'PIN_4_หลัก',
  'อัปเดตล่าสุด'
];

function ensureUsersSheet_(ss) {
  var sheet = ss.getSheetByName(EMPLOYEES_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(EMPLOYEES_TAB_NAME);
  }

  var lastCol = sheet.getLastColumn();
  if (sheet.getLastRow() === 0 || lastCol === 0) {
    var hRange = sheet.getRange(1, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
    hRange.setNumberFormat('@');
    hRange.setValues([UNIFIED_EMPLOYEE_HEADERS]);
    styleHeaderRow_(sheet, UNIFIED_EMPLOYEE_HEADERS.length);
  } else if (lastCol < UNIFIED_EMPLOYEE_HEADERS.length) {
    var curHeaders = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    var fullHeaders = UNIFIED_EMPLOYEE_HEADERS.slice();
    for (var hc = 0; hc < curHeaders.length && hc < fullHeaders.length; hc++) {
      if (String(curHeaders[hc] || '').trim()) {
        fullHeaders[hc] = String(curHeaders[hc]).trim();
      }
    }
    var hUpgrade = sheet.getRange(1, 1, 1, fullHeaders.length);
    hUpgrade.setNumberFormat('@');
    hUpgrade.setValues([fullHeaders]);
    styleHeaderRow_(sheet, fullHeaders.length);
  }

  migrateLegacyUsersToEmployees_(ss, false);

  if (sheet.getLastRow() <= 1) {
    var now = new Date().toISOString();
    var defaultRow = [
      'EMP-ADMIN',
      'ADM-01',
      'Admin',
      'ผู้ดูแลระบบ',
      'ผู้ดูแลระบบหลัก (Admin)',
      '',
      'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน',
      'พร้อมปฏิบัติงาน',
      'ตั้งรหัสแล้ว',
      now,
      'USR-ADMIN',
      'Admin',
      'true',
      ALL_MENU_PERMISSIONS.join(','),
      resolveInitialAdminPinHash_(ss),
      now
    ];
    var rRange = sheet.getRange(2, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
    rRange.setNumberFormat('@');
    rRange.setValues([defaultRow]);
  }

  return sheet;
}

/**
 * รวมข้อมูลจากแท็บ Users เดิมเข้าสู่แท็บ Employees เดียวโดยอัตโนมัติ (ไม่สูญเสีย PIN หรือสิทธิ์เดิม)
 */
function migrateLegacyUsersToEmployees_(ss, deleteLegacyTab) {
  var legacySheet = ss.getSheetByName(LEGACY_USERS_TAB_NAME);
  if (!legacySheet) return { migrated: 0, deletedLegacy: false };

  var empSheet = ss.getSheetByName(EMPLOYEES_TAB_NAME);
  if (!empSheet) {
    empSheet = ss.insertSheet(EMPLOYEES_TAB_NAME);
    var initH = empSheet.getRange(1, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
    initH.setNumberFormat('@');
    initH.setValues([UNIFIED_EMPLOYEE_HEADERS]);
    styleHeaderRow_(empSheet, UNIFIED_EMPLOYEE_HEADERS.length);
  } else if (empSheet.getLastColumn() < UNIFIED_EMPLOYEE_HEADERS.length) {
    var hRange = empSheet.getRange(1, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
    hRange.setNumberFormat('@');
    hRange.setValues([UNIFIED_EMPLOYEE_HEADERS]);
    styleHeaderRow_(empSheet, UNIFIED_EMPLOYEE_HEADERS.length);
  }

  var legacyLastRow = legacySheet.getLastRow();
  var migrated = 0;
  if (legacyLastRow > 1) {
    var lCols = Math.max(legacySheet.getLastColumn(), 7);
    var legacyRows = legacySheet.getRange(2, 1, legacyLastRow - 1, lCols).getDisplayValues();
    var empLastRow = empSheet.getLastRow();
    var empRows = empLastRow > 1
      ? empSheet.getRange(2, 1, empLastRow - 1, UNIFIED_EMPLOYEE_HEADERS.length).getDisplayValues()
      : [];

    for (var i = 0; i < legacyRows.length; i++) {
      var uId = String(legacyRows[i][0] || '').trim();
      var uName = String(legacyRows[i][1] || '').trim();
      if (!uId || !uName) continue;
      var uRole = String(legacyRows[i][2] || 'Staff').trim() === 'Admin' ? 'Admin' : 'Staff';
      var uActive = String(legacyRows[i][3] || 'true').trim();
      var uPerms = String(legacyRows[i][4] || '').trim() || (uRole === 'Admin' ? ALL_MENU_PERMISSIONS.join(',') : 'home,staff,form,portal');
      var uPin = String(legacyRows[i][5] || '').trim();
      var uUpdated = String(legacyRows[i][6] || '').trim() || new Date().toISOString();

      var matchedIdx = -1;
      for (var e = 0; e < empRows.length; e++) {
        var rowUid = String(empRows[e][10] || '').trim();
        var rowEmpId = String(empRows[e][0] || '').trim();
        var rowName = String(empRows[e][2] || '').trim().toLowerCase();
        if (
          (rowUid && rowUid === uId) ||
          (uId === 'USR-ADMIN' && rowEmpId === 'EMP-ADMIN') ||
          rowName === uName.toLowerCase()
        ) {
          matchedIdx = e;
          break;
        }
      }

      if (matchedIdx !== -1) {
        var row = empRows[matchedIdx].slice();
        while (row.length < UNIFIED_EMPLOYEE_HEADERS.length) row.push('');
        row[8] = uPin ? 'ตั้งรหัสแล้ว' : (row[8] || 'ยังไม่ตั้ง');
        row[10] = uId;
        row[11] = uRole;
        row[12] = uActive || 'true';
        row[13] = uPerms;
        if (uPin) row[14] = uPin;
        row[15] = uUpdated;
        empRows[matchedIdx] = row;
        var writeRng = empSheet.getRange(matchedIdx + 2, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
        writeRng.setNumberFormat('@');
        writeRng.setValues([row]);
        migrated++;
      } else {
        var nextNum = empRows.length + 1;
        var newEmpId = uId === 'USR-ADMIN' ? 'EMP-ADMIN' : ('EMP-' + String(nextNum).padStart(3, '0'));
        var newCode = uRole === 'Admin' ? 'ADM-01' : ('STF-' + String(nextNum).padStart(2, '0'));
        var newRow = [
          newEmpId,
          newCode,
          uName,
          uRole === 'Admin' ? 'ผู้ดูแลระบบ' : 'ช่างเทคนิค',
          uRole === 'Admin' ? 'ผู้ดูแลระบบหลัก (Admin)' : 'ฝ่ายอาคาร',
          '',
          uRole === 'Admin' ? 'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน' : 'งานซ่อมบำรุงทั่วไป',
          uActive === 'false' ? 'ลางาน / พัก' : 'พร้อมปฏิบัติงาน',
          uPin ? 'ตั้งรหัสแล้ว' : 'ยังไม่ตั้ง',
          uUpdated,
          uId,
          uRole,
          uActive || 'true',
          uPerms,
          uPin,
          uUpdated
        ];
        empRows.push(newRow);
        var appendRowIdx = empSheet.getLastRow() + 1;
        var appendRng = empSheet.getRange(appendRowIdx, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
        appendRng.setNumberFormat('@');
        appendRng.setValues([newRow]);
        migrated++;
      }
    }
  }

  var deletedLegacy = false;
  if (deleteLegacyTab && ss.getSheets().length > 1) {
    ss.deleteSheet(legacySheet);
    deletedLegacy = true;
  }
  SpreadsheetApp.flush();
  return { migrated: migrated, deletedLegacy: deletedLegacy };
}

function readUsersFromSheet_(ss) {
  var sheet = ensureUsersSheet_(ss);
  var lastRow = sheet.getLastRow();
  var colCount = Math.max(sheet.getLastColumn(), UNIFIED_EMPLOYEE_HEADERS.length);
  if (lastRow <= 1) return [];

  var rows = sheet.getRange(2, 1, lastRow - 1, colCount).getDisplayValues();
  var users = [];
  for (var r = 0; r < rows.length; r++) {
    var empId = String(rows[r][0] || '').trim();
    var name = String(rows[r][2] || '').trim();
    var userId = String(rows[r][10] || '').trim();
    var pin = String(rows[r][14] || '').trim();
    if (!name) continue;
    if (!userId && !pin) {
      if (empId === 'EMP-ADMIN') {
        userId = 'USR-ADMIN';
        pin = resolveInitialAdminPinHash_(ss);
      } else {
        continue;
      }
    }
    var id = userId || ('USR-' + empId.replace(/[^A-Za-z0-9]/g, ''));
    var roleRaw = String(rows[r][11] || '').trim();
    var accessRole = (roleRaw === 'Admin' || empId === 'EMP-ADMIN') ? 'Admin' : 'Staff';
    var activeStr = String(rows[r][12] || 'true').trim().toLowerCase();
    var active = activeStr !== 'false' && activeStr !== '0' && activeStr !== 'inactive';
    var permRaw = String(rows[r][13] || '').trim();
    var permissions = permRaw
      ? permRaw.split(',').map(function(p) { return String(p).trim(); }).filter(function(p) { return p.length > 0; })
      : (accessRole === 'Admin' ? ALL_MENU_PERMISSIONS.slice() : ['home', 'staff', 'form', 'portal']);
    var updatedAt = String(rows[r][15] || rows[r][9] || '').trim() || new Date().toISOString();

    users.push({
      id: id,
      employeeId: empId,
      name: name,
      accessRole: accessRole,
      active: active,
      permissions: accessRole === 'Admin' ? ALL_MENU_PERMISSIONS.slice() : permissions,
      pin: pin,
      updatedAt: updatedAt
    });
  }

  return users;
}

function upsertUserInSheet_(ss, userPayload) {
  var sheet = ensureUsersSheet_(ss);
  var id = String(userPayload.id || '').trim();
  var employeeId = String(userPayload.employeeId || '').trim();
  var name = String(userPayload.name || '').trim();
  var accessRole = String(userPayload.accessRole || 'Staff').trim() === 'Admin' ? 'Admin' : 'Staff';
  var active = userPayload.active !== false;
  var permissions = Array.isArray(userPayload.permissions)
    ? userPayload.permissions.map(function(p) { return String(p).trim(); }).filter(function(p) { return p.length > 0; })
    : [];
  var pin = String(userPayload.pin === undefined || userPayload.pin === null ? '' : userPayload.pin).trim();
  var now = new Date().toISOString();

  if (!id || !name) {
    throw new Error('ข้อมูลรหัสหรือชื่อผู้ใช้งานไม่ครบถ้วน');
  }

  var lastRow = sheet.getLastRow();
  var rows = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, UNIFIED_EMPLOYEE_HEADERS.length).getDisplayValues()
    : [];

  var targetRowIndex = -1;
  var existingRow = null;
  var existingPin = '';

  for (var i = 0; i < rows.length; i++) {
    var rEmpId = String(rows[i][0] || '').trim();
    var rName = String(rows[i][2] || '').trim();
    var rUid = String(rows[i][10] || '').trim();
    var rPin = String(rows[i][14] || '').trim();
    var isTarget =
      (rUid && rUid === id) ||
      (employeeId && rEmpId === employeeId) ||
      (id === 'USR-ADMIN' && rEmpId === 'EMP-ADMIN') ||
      (!rUid && rName.toLowerCase() === name.toLowerCase());
    if (isTarget && targetRowIndex === -1) {
      targetRowIndex = i + 2;
      existingRow = rows[i];
      existingPin = rPin;
    } else if (pin && rPin === pin) {
      throw new Error('รหัส PIN 6 หลักนี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น');
    }
  }

  var finalPin = pin || existingPin;
  if (!/^\\d{6}$/.test(finalPin) && !/^[0-9a-f]{64}$/i.test(finalPin)) {
    throw new Error('รหัส PIN ต้องเป็นตัวเลข 6 หลักเท่านั้น');
  }

  var nextNum = rows.length + 1;
  var finalEmpId = employeeId || (existingRow && String(existingRow[0] || '').trim()) || (id === 'USR-ADMIN' ? 'EMP-ADMIN' : ('EMP-' + String(nextNum).padStart(3, '0')));
  var finalCode = String(userPayload.code || '').trim() || (existingRow && String(existingRow[1] || '').trim()) || (accessRole === 'Admin' ? 'ADM-01' : ('STF-' + String(nextNum).padStart(2, '0')));
  var finalRoleText = String(userPayload.roleText || '').trim() || (existingRow && String(existingRow[3] || '').trim()) || (accessRole === 'Admin' ? 'ผู้ดูแลระบบ' : 'ช่างเทคนิค');
  var finalDept = String(userPayload.department || '').trim() || (existingRow && String(existingRow[4] || '').trim()) || (accessRole === 'Admin' ? 'ผู้ดูแลระบบหลัก (Admin)' : 'ฝ่ายอาคาร');
  var finalPhone = userPayload.phone !== undefined ? String(userPayload.phone || '').trim() : (existingRow ? String(existingRow[5] || '').trim() : '');
  var finalSpec = String(userPayload.specialty || '').trim() || (existingRow && String(existingRow[6] || '').trim()) || (accessRole === 'Admin' ? 'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน' : 'งานซ่อมบำรุงทั่วไป');
  var finalDutyStatus = String(userPayload.dutyStatus || '').trim() || (existingRow && String(existingRow[7] || '').trim()) || (active ? 'พร้อมปฏิบัติงาน' : 'ลางาน / พัก');
  var finalCreatedAt = (existingRow && String(existingRow[9] || '').trim()) || now;

  var rowValues = [
    finalEmpId,
    finalCode,
    name,
    finalRoleText,
    finalDept,
    finalPhone,
    finalSpec,
    finalDutyStatus,
    'ตั้งรหัสแล้ว',
    finalCreatedAt,
    id,
    accessRole,
    active ? 'true' : 'false',
    (accessRole === 'Admin' ? ALL_MENU_PERMISSIONS : permissions).join(','),
    finalPin,
    now
  ];

  var writeRow = targetRowIndex !== -1 ? targetRowIndex : (sheet.getLastRow() + 1);
  var range = sheet.getRange(writeRow, 1, 1, UNIFIED_EMPLOYEE_HEADERS.length);
  range.setNumberFormat('@');
  range.setValues([rowValues]);
  SpreadsheetApp.flush();

  return { id: id, employeeId: finalEmpId, updatedAt: now };
}

function deleteUserFromSheet_(ss, userIdRaw) {
  var id = String(userIdRaw || '').trim();
  if (!id) throw new Error('ไม่ได้ระบุรหัสผู้ใช้งานที่จะลบ');

  var sheet = ensureUsersSheet_(ss);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return { deleted: false };

  var rows = sheet.getRange(2, 1, lastRow - 1, UNIFIED_EMPLOYEE_HEADERS.length).getDisplayValues();
  for (var r = 0; r < rows.length; r++) {
    var rEmpId = String(rows[r][0] || '').trim();
    var rUid = String(rows[r][10] || '').trim();
    if (rUid === id || rEmpId === id) {
      sheet.deleteRow(r + 2);
      SpreadsheetApp.flush();
      return { deleted: true, id: id };
    }
  }
  return { deleted: false, id: id };
}

/**
 * ============================================================================
 * 4B) Enterprise LockService & Diagnostics Helpers (Atomic Writes & Capacity Audit)
 * ============================================================================
 */

function withScriptLock_(timeoutMs, taskFn) {
  var lock = LockService.getScriptLock();
  var waitMs = Math.max(3000, Math.min(30000, Number(timeoutMs) || 25000));
  var acquired = lock.tryLock(waitMs);
  if (!acquired) {
    throw new Error('ระบบกำลังประมวลผลรายการเขียนพร้อมกันอยู่ (ScriptLock Busy) กรุณาลองใหม่อีกครั้ง');
  }
  try {
    return taskFn();
  } finally {
    lock.releaseLock();
  }
}

function auditSheetCapacity_(ss) {
  var sheets = ss.getSheets();
  var sheetByName = {};
  var totalAllocatedCells = 0;
  var totalUsedCells = 0;
  var totalRows = 0;

  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    var name = sh.getName();
    var maxRows = sh.getMaxRows();
    var maxCols = sh.getMaxColumns();
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    var allocated = maxRows * maxCols;
    var used = lastRow * lastCol;

    totalAllocatedCells += allocated;
    totalUsedCells += used;
    totalRows += Math.max(0, lastRow - 1);

    sheetByName[name] = {
      name: name,
      exists: true,
      rowCount: Math.max(0, lastRow - 1),
      colCount: lastCol,
      usedCells: used,
      allocatedCells: allocated
    };
  }

  var coreTabs = [];
  var missingCoreTabs = [];
  for (var c = 0; c < PROTECTED_CORE_TABS.length; c++) {
    var tabName = PROTECTED_CORE_TABS[c];
    if (sheetByName[tabName]) {
      coreTabs.push(sheetByName[tabName]);
    } else {
      missingCoreTabs.push(tabName);
      coreTabs.push({
        name: tabName,
        exists: false,
        rowCount: 0,
        colCount: 0,
        usedCells: 0,
        allocatedCells: 0
      });
    }
  }

  var maxCellLimit = 10000000;
  var usagePct = Number(((totalAllocatedCells / maxCellLimit) * 100).toFixed(3));

  return {
    ok: true,
    auditSupported: true,
    lockServiceReady: true,
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName(),
    totalSheets: sheets.length,
    coreTabsTotal: PROTECTED_CORE_TABS.length,
    coreTabsPresent: PROTECTED_CORE_TABS.length - missingCoreTabs.length,
    missingCoreTabs: missingCoreTabs,
    totalRows: totalRows,
    totalAllocatedCells: totalAllocatedCells,
    totalUsedCells: totalUsedCells,
    maxCellLimit: maxCellLimit,
    usagePct: usagePct,
    tabs: coreTabs,
    auditedAt: new Date().toISOString()
  };
}

function appendRepairRowLocked_(ss, rowData, options) {
  var result = withScriptLock_(25000, function() {
    var targetSheet = ss.getSheetByName('การตอบแบบฟอร์ม 1') || ss.insertSheet('การตอบแบบฟอร์ม 1');
    var row = Array.isArray(rowData) ? rowData.map(function(c) { return c === null || c === undefined ? '' : String(c); }) : [];
    if (row.length === 0) {
      throw new Error('ข้อมูลใบแจ้งซ่อมไม่ครบถ้วน');
    }
    var writeRow = Math.max(targetSheet.getLastRow() + 1, 2);
    var range = targetSheet.getRange(writeRow, 1, 1, row.length);
    range.setNumberFormat('@');
    range.setValues([row]);
    SpreadsheetApp.flush();
    return {
      ok: true,
      locked: true,
      sheet: targetSheet.getName(),
      rowIndex: writeRow,
      meta: {
        ticketId: String((options && options.ticketId) || ('ROW-' + writeRow)),
        description: String(row[1] || ''),
        name: String(row[3] || ''),
        department: String(row[4] || ''),
        issueGroup: String(row[5] || ''),
        priority: String((options && options.priority) || 'ปกติ')
      }
    };
  });

  // แจ้งเตือน LINE อัตโนมัติเมื่อมีใบแจ้งซ่อมใหม่ (ยกเว้นข้อมูลทดสอบ [SYS_TEST] หรือกรณี Express ส่งไปแล้ว)
  var skipNotify = Boolean(options && options.skipLineNotify === true) ||
    String((result.meta && result.meta.description) || '').indexOf('[SYS_TEST]') !== -1;
  if (result && result.ok && !skipNotify) {
    try {
      result.lineResult = notifyNewRepairToLine_(ss, result.meta);
    } catch (e) {}
  }
  return result;
}

function recordStockMovementLocked_(ss, payload) {
  var result = withScriptLock_(25000, function() {
    var txSheet = ss.getSheetByName('Stock_Transactions') || ss.insertSheet('Stock_Transactions');
    var prodSheet = ss.getSheetByName('Stock_Products') || ss.insertSheet('Stock_Products');
    var txRow = Array.isArray(payload.transactionRow) ? payload.transactionRow.map(function(c) { return c === null || c === undefined ? '' : String(c); }) : null;
    var sku = String(payload.sku || '').trim();
    var newQty = payload.newQty !== undefined && payload.newQty !== null ? String(payload.newQty) : null;

    if (txRow && txRow.length > 0) {
      var writeRow = Math.max(txSheet.getLastRow() + 1, 2);
      var range = txSheet.getRange(writeRow, 1, 1, txRow.length);
      range.setNumberFormat('@');
      range.setValues([txRow]);
    }

    var productUpdated = false;
    var lowStockMeta = null;
    if (sku && newQty !== null && prodSheet.getLastRow() > 1) {
      var prodRows = prodSheet.getRange(2, 1, prodSheet.getLastRow() - 1, Math.max(9, prodSheet.getLastColumn())).getDisplayValues();
      for (var r = 0; r < prodRows.length; r++) {
        if (String(prodRows[r][0] || '').trim() === sku) {
          prodSheet.getRange(r + 2, 7).setNumberFormat('@').setValue(newQty);
          productUpdated = true;
          var numNewQty = Number(String(newQty).replace(/,/g, ''));
          var numMin = Number(String(prodRows[r][7] || '0').replace(/,/g, '')) || 0;
          var txType = String(payload.type || (txRow && txRow[2]) || 'OUT').trim().toUpperCase();
          if (txType === 'OUT' && !isNaN(numNewQty) && numNewQty <= numMin) {
            lowStockMeta = {
              sku: sku,
              productName: String(prodRows[r][1] || sku).trim(),
              newQty: numNewQty,
              min: numMin,
              unit: String(prodRows[r][8] || 'ชิ้น').trim() || 'ชิ้น',
              user: String(payload.user || (txRow && txRow[7]) || 'เจ้าหน้าที่').trim(),
              ref: String(payload.ref || (txRow && txRow[8]) || '').trim()
            };
          }
          break;
        }
      }
    }

    SpreadsheetApp.flush();
    return { ok: true, locked: true, sku: sku, productUpdated: productUpdated, lowStockMeta: lowStockMeta };
  });

  // แจ้งเตือน LINE อัตโนมัติเมื่อเบิกอะไหล่แล้วคงเหลือต่ำกว่าหรือเท่ากับจุดสั่งซื้อ (Reorder Point)
  if (result && result.ok && result.lowStockMeta && payload.skipLineNotify !== true) {
    try {
      result.lineResult = notifyLowStockToLine_(ss, result.lowStockMeta);
    } catch (e) {}
  }
  return result;
}

var SHIFT_ROSTERS_HEADERS = [
  'Roster_ID',
  'Department',
  'Employee_ID',
  'Employee_Name',
  'Work_Date',
  'Shift_Code',
  'Updated_By',
  'Updated_At'
];

var AUDIT_LOG_HEADERS = [
  'Audit_ID',
  'Timestamp',
  'Actor_ID',
  'Actor_Name',
  'Actor_Role',
  'Action',
  'Entity_Type',
  'Entity_ID',
  'Summary',
  'Before_JSON',
  'After_JSON'
];

function ensureShiftRostersSheet_(ss) {
  var sheet = ss.getSheetByName(SHIFT_ROSTERS_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHIFT_ROSTERS_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var hRange = sheet.getRange(1, 1, 1, SHIFT_ROSTERS_HEADERS.length);
    hRange.setNumberFormat('@');
    hRange.setValues([SHIFT_ROSTERS_HEADERS]);
    styleHeaderRow_(sheet, SHIFT_ROSTERS_HEADERS.length);
  }
  return sheet;
}

function appendAuditLogRow_(ss, entry) {
  var sheet = ss.getSheetByName(AUDIT_LOGS_TAB_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(AUDIT_LOGS_TAB_NAME);
  }
  if (sheet.getLastRow() === 0) {
    var hRange = sheet.getRange(1, 1, 1, AUDIT_LOG_HEADERS.length);
    hRange.setNumberFormat('@');
    hRange.setValues([AUDIT_LOG_HEADERS]);
    styleHeaderRow_(sheet, AUDIT_LOG_HEADERS.length);
  }
  var nowIso = new Date().toISOString();
  var auditId = (entry && entry.id) ? String(entry.id) : ('AUD-' + Date.now() + '-' + Math.floor(Math.random() * 900 + 100));
  var row = [
    auditId,
    (entry && entry.timestamp) ? String(entry.timestamp) : nowIso,
    (entry && entry.actorId) ? String(entry.actorId) : 'USR-ADMIN',
    (entry && entry.actorName) ? String(entry.actorName) : 'Admin',
    (entry && entry.actorRole) ? String(entry.actorRole) : 'Admin',
    (entry && entry.action) ? String(entry.action) : 'SYSTEM_UPDATE',
    (entry && entry.entityType) ? String(entry.entityType) : 'SYSTEM',
    (entry && entry.entityId) ? String(entry.entityId) : '',
    (entry && entry.summary) ? String(entry.summary) : '',
    entry && entry.before !== undefined ? JSON.stringify(entry.before) : '',
    entry && entry.after !== undefined ? JSON.stringify(entry.after) : ''
  ];
  var writeRow = Math.max(sheet.getLastRow() + 1, 2);
  var rRange = sheet.getRange(writeRow, 1, 1, row.length);
  rRange.setNumberFormat('@');
  rRange.setValues([row]);
  return auditId;
}

/**
 * อ่านตารางกะรายเดือนจากชีต Shift_Rosters กรองตามแผนกและช่วงวันที่ (YYYY-MM-DD)
 */
function getShiftRosters(department, startDate, endDate) {
  var ss = getSpreadsheet_();
  return getShiftRosters_(ss, department, startDate, endDate);
}

function getShiftRosters_(ss, department, startDate, endDate) {
  var sheet = ensureShiftRostersSheet_(ss);
  if (sheet.getLastRow() <= 1) {
    return { ok: true, items: [], total: 0 };
  }
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, SHIFT_ROSTERS_HEADERS.length).getDisplayValues();
  var deptFilter = String(department || '').trim().toLowerCase();
  var startKey = String(startDate || '').trim();
  var endKey = String(endDate || '').trim();
  var items = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var rDept = String(r[1] || '').trim();
    var rEmpId = String(r[2] || '').trim();
    var rDate = String(r[4] || '').trim();
    var rCode = String(r[5] || '').trim().toUpperCase();
    if (!rEmpId || !rDate) continue;
    if (deptFilter && deptFilter !== 'all' && rDept.toLowerCase() !== deptFilter) continue;
    if (startKey && rDate < startKey) continue;
    if (endKey && rDate > endKey) continue;
    items.push({
      rosterId: String(r[0] || '').trim(),
      department: rDept,
      employeeId: rEmpId,
      employeeName: String(r[3] || '').trim(),
      workDate: rDate,
      shiftCode: rCode,
      updatedBy: String(r[6] || '').trim(),
      updatedAt: String(r[7] || '').trim()
    });
  }
  return { ok: true, items: items, total: items.length };
}

/**
 * บันทึก/อัปเดตตารางกะรายเดือนลงชีต Shift_Rosters แบบ Upsert ภายใต้ ScriptLock พร้อมบันทึก Audit_Logs
 */
function saveShiftRosters(items, actorName) {
  var ss = getSpreadsheet_();
  return saveShiftRostersLocked_(ss, items, actorName);
}

function saveShiftRostersLocked_(ss, items, actorName) {
  return withScriptLock_(25000, function() {
    var list = Array.isArray(items) ? items : [];
    var sheet = ensureShiftRostersSheet_(ss);
    var nowIso = new Date().toISOString();
    var updater = String(actorName || 'Admin').trim() || 'Admin';

    var existingValues = sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, SHIFT_ROSTERS_HEADERS.length).getDisplayValues()
      : [];
    var rowIndexByKey = {};
    for (var i = 0; i < existingValues.length; i++) {
      var empKey = String(existingValues[i][2] || '').trim();
      var dateKey = String(existingValues[i][4] || '').trim();
      if (empKey && dateKey) {
        rowIndexByKey[empKey + '|' + dateKey] = i;
      }
    }

    var savedCount = 0;
    var affectedDepts = {};
    for (var j = 0; j < list.length; j++) {
      var item = list[j] || {};
      var empId = String(item.employeeId || item.Employee_ID || '').trim();
      var workDate = String(item.workDate || item.Work_Date || '').trim();
      var shiftCode = String(item.shiftCode || item.Shift_Code || '').trim().toUpperCase();
      if (!empId || !workDate || !shiftCode) continue;

      var dept = String(item.department || item.Department || '').trim();
      var empName = String(item.employeeName || item.Employee_Name || '').trim();
      var rosterId = String(item.rosterId || item.Roster_ID || ('RST-' + empId + '-' + workDate.replace(/-/g, ''))).trim();
      var rowData = [
        rosterId,
        dept,
        empId,
        empName,
        workDate,
        shiftCode,
        updater,
        nowIso
      ];
      var key = empId + '|' + workDate;
      if (Object.prototype.hasOwnProperty.call(rowIndexByKey, key)) {
        existingValues[rowIndexByKey[key]] = rowData;
      } else {
        rowIndexByKey[key] = existingValues.length;
        existingValues.push(rowData);
      }
      if (dept) affectedDepts[dept] = true;
      savedCount++;
    }

    if (existingValues.length > 0) {
      var writeRange = sheet.getRange(2, 1, existingValues.length, SHIFT_ROSTERS_HEADERS.length);
      writeRange.setNumberFormat('@');
      writeRange.setValues(existingValues);
    }

    var deptList = Object.keys(affectedDepts);
    appendAuditLogRow_(ss, {
      actorName: updater,
      action: 'SAVE_SHIFT_ROSTERS',
      entityType: 'SHIFT_ROSTER',
      entityId: deptList.join(',') || 'ALL',
      summary: 'บันทึกตารางกะรายเดือน (Shift_Rosters) จำนวน ' + savedCount + ' ช่อง แผนก: ' + (deptList.join(', ') || '-'),
      after: { savedCount: savedCount, departments: deptList }
    });

    SpreadsheetApp.flush();
    return {
      ok: true,
      locked: true,
      savedCount: savedCount,
      updatedAt: nowIso
    };
  });
}

/**
 * ตรวจสอบกะการทำงานของพนักงานในวันที่ลงเวลา:
 * 1) เช็กจากชีต Shift_Rosters ของวันนั้น (Work_Date) ก่อน
 * 2) หากไม่พบ ค่อย fallback ไปใช้กะเริ่มต้นของพนักงานใน Employees หรือกะเริ่มต้นของแผนกใน Settings / Work_Shifts
 */
function lookupShiftFromRosterOrDefault_(ss, employeeId, employeeName, workDate) {
  var empIdStr = String(employeeId || '').trim();
  var empNameLower = String(employeeName || '').trim().toLowerCase();
  var dateStr = String(workDate || '').trim().slice(0, 10);

  // อ่านรายการ Work_Shifts ทั้งหมดเพื่อเทียบ Code หรือ Shift_ID
  var shifts = [];
  var wsSheet = ss.getSheetByName('Work_Shifts');
  if (wsSheet && wsSheet.getLastRow() > 1) {
    var wsRows = wsSheet.getRange(2, 1, wsSheet.getLastRow() - 1, Math.min(wsSheet.getLastColumn(), 12)).getDisplayValues();
    for (var s = 0; s < wsRows.length; s++) {
      shifts.push({
        id: String(wsRows[s][0] || '').trim(),
        code: String(wsRows[s][1] || '').trim().toUpperCase(),
        name: String(wsRows[s][2] || '').trim(),
        isOvernight: String(wsRows[s][9] || '').trim().toLowerCase() === 'true',
        isDefault: String(wsRows[s][10] || '').trim().toLowerCase() === 'true'
      });
    }
  }

  function findShiftByCodeOrId_(codeOrId) {
    var needle = String(codeOrId || '').trim().toUpperCase();
    if (!needle) return null;
    for (var i = 0; i < shifts.length; i++) {
      if (shifts[i].code === needle || shifts[i].id.toUpperCase() === needle) {
        return shifts[i];
      }
    }
    var fallbackMap = {
      'M': { id: 'SHIFT-M', code: 'M', name: 'กะเช้า (M)', isOvernight: false },
      'A1': { id: 'SHIFT-A1', code: 'A1', name: 'กะบ่าย (A1)', isOvernight: false },
      'B1': { id: 'SHIFT-B1', code: 'B1', name: 'กะเย็น/ดึก (B1)', isOvernight: true },
      'O': { id: 'SHIFT-OFF', code: 'O', name: 'Day Off (O)', isOvernight: false },
      'SL': { id: 'SHIFT-SL', code: 'SL', name: 'ลาป่วย (SL)', isOvernight: false },
      'AL': { id: 'SHIFT-AL', code: 'AL', name: 'พักร้อน/นักขัตฤกษ์ (AL)', isOvernight: false }
    };
    return fallbackMap[needle] || null;
  }

  // 1) เช็ก Shift_Rosters ของวันนั้นก่อน
  var rosterSheet = ss.getSheetByName(SHIFT_ROSTERS_TAB_NAME);
  if (rosterSheet && rosterSheet.getLastRow() > 1 && dateStr) {
    var rRows = rosterSheet.getRange(2, 1, rosterSheet.getLastRow() - 1, SHIFT_ROSTERS_HEADERS.length).getDisplayValues();
    for (var r = rRows.length - 1; r >= 0; r--) {
      var rEmpId = String(rRows[r][2] || '').trim();
      var rEmpName = String(rRows[r][3] || '').trim().toLowerCase();
      var rDate = String(rRows[r][4] || '').trim().slice(0, 10);
      var rShiftCode = String(rRows[r][5] || '').trim().toUpperCase();
      if (rDate === dateStr && rShiftCode && ((empIdStr && rEmpId === empIdStr) || (empNameLower && rEmpName === empNameLower))) {
        var matched = findShiftByCodeOrId_(rShiftCode);
        if (matched) {
          return {
            source: 'SHIFT_ROSTER',
            shiftId: matched.id,
            shiftCode: matched.code,
            shiftName: matched.name,
            isOvernight: Boolean(matched.isOvernight)
          };
        }
      }
    }
  }

  // 2) Fallback: กะเริ่มต้นของพนักงานใน Employees หรือกะเริ่มต้นของแผนกใน Settings
  var empSheet = ss.getSheetByName(EMPLOYEES_TAB_NAME);
  var empDepartment = '';
  if (empSheet && empSheet.getLastRow() > 1) {
    var headers = empSheet.getRange(1, 1, 1, empSheet.getLastColumn()).getDisplayValues()[0];
    var shiftColIdx = headers.indexOf('Default_Shift_ID');
    if (shiftColIdx === -1) shiftColIdx = headers.indexOf('Shift_ID');
    var eRows = empSheet.getRange(2, 1, empSheet.getLastRow() - 1, empSheet.getLastColumn()).getDisplayValues();
    for (var e = 0; e < eRows.length; e++) {
      var rowEmpId = String(eRows[e][0] || '').trim();
      var rowUserId = String(eRows[e][10] || '').trim();
      var rowName = String(eRows[e][2] || '').trim().toLowerCase();
      if ((empIdStr && (rowEmpId === empIdStr || rowUserId === empIdStr)) || (empNameLower && rowName === empNameLower)) {
        empDepartment = String(eRows[e][4] || '').trim();
        if (shiftColIdx !== -1) {
          var empShiftVal = String(eRows[e][shiftColIdx] || '').trim();
          var empShift = findShiftByCodeOrId_(empShiftVal);
          if (empShift) {
            return {
              source: 'EMPLOYEE_DEFAULT',
              shiftId: empShift.id,
              shiftCode: empShift.code,
              shiftName: empShift.name,
              isOvernight: Boolean(empShift.isOvernight)
            };
          }
        }
        break;
      }
    }
  }

  if (empDepartment) {
    var depts = getDepartmentsConfig_(ss);
    for (var d = 0; d < depts.length; d++) {
      if (depts[d] && String(depts[d].name || '').trim().toLowerCase() === empDepartment.toLowerCase()) {
        var deptShift = findShiftByCodeOrId_(depts[d].defaultShiftId);
        if (deptShift) {
          return {
            source: 'DEPARTMENT_DEFAULT',
            shiftId: deptShift.id,
            shiftCode: deptShift.code,
            shiftName: deptShift.name,
            isOvernight: Boolean(deptShift.isOvernight)
          };
        }
      }
    }
  }

  for (var k = 0; k < shifts.length; k++) {
    if (shifts[k].isDefault) {
      return {
        source: 'SYSTEM_DEFAULT',
        shiftId: shifts[k].id,
        shiftCode: shifts[k].code,
        shiftName: shifts[k].name,
        isOvernight: Boolean(shifts[k].isOvernight)
      };
    }
  }
  return null;
}

/**
 * อัปเดตสิทธิ์เมนู, สิทธิ์เชิงลึก (Granular_JSON) และกะเริ่มต้นของพนักงานทั้งแผนกพร้อมกัน (ยกเว้น EMP-ADMIN)
 * พร้อมบันทึกประวัติการแก้ไขลงแท็บ Audit_Logs
 */
function syncDepartmentMembersPermissions(payload) {
  var ss = getSpreadsheet_();
  return withScriptLock_(25000, function() {
    return syncDepartmentMembersInCurrentLock_(ss, payload || {});
  });
}

function syncDepartmentMembersInCurrentLock_(ss, payload) {
  var targetDeptName = String(payload.departmentName || payload.name || '').trim();
  var prevDeptName = String(payload.previousDepartmentName || targetDeptName).trim();
  if (!targetDeptName) {
    return { ok: false, error: 'กรุณาระบุชื่อแผนกที่ต้องการซิงก์สิทธิ์สมาชิก' };
  }

  var sheet = ensureUsersSheet_(ss);
  var lastRow = sheet.getLastRow();
  var lastCol = Math.max(sheet.getLastColumn(), UNIFIED_EMPLOYEE_HEADERS.length);
  var headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0].map(function(h) { return String(h || '').trim(); });

  // เพิ่มคอลัมน์ Default_Shift_ID และ Granular_JSON ต่อท้ายอย่างปลอดภัยหากยังไม่มี โดยไม่กระทบคอลัมน์เดิม
  var shiftColIdx = headers.indexOf('Default_Shift_ID');
  if (shiftColIdx === -1) {
    shiftColIdx = headers.length;
    headers.push('Default_Shift_ID');
  }
  var granularColIdx = headers.indexOf('Granular_JSON');
  if (granularColIdx === -1) {
    granularColIdx = headers.length;
    headers.push('Granular_JSON');
  }
  if (headers.length > lastCol) {
    var hRange = sheet.getRange(1, 1, 1, headers.length);
    hRange.setNumberFormat('@');
    hRange.setValues([headers]);
    styleHeaderRow_(sheet, headers.length);
  }

  var nextRole = String(payload.defaultAccessRole || 'Staff').trim() === 'Admin' ? 'Admin' : 'Staff';
  var nextPerms = Array.isArray(payload.defaultPermissions)
    ? payload.defaultPermissions.join(',')
    : String(payload.defaultPermissions || '');
  var nextShiftId = String(payload.defaultShiftId || '').trim();
  var nextGranularJson = payload.defaultGranular ? JSON.stringify(payload.defaultGranular) : '';
  var actorName = String(payload.actorName || payload.actor || 'Admin').trim();
  var nowIso = new Date().toISOString();

  var updatedIds = [];
  if (lastRow > 1) {
    var data = sheet.getRange(2, 1, lastRow - 1, headers.length).getDisplayValues();
    var targetLower = targetDeptName.toLowerCase();
    var prevLower = prevDeptName.toLowerCase();

    for (var i = 0; i < data.length; i++) {
      var empId = String(data[i][0] || '').trim().toUpperCase();
      var userId = String(data[i][10] || '').trim().toUpperCase();
      var curDept = String(data[i][4] || '').trim();
      var curDeptLower = curDept.toLowerCase();

      // ยกเว้นบัญชีผู้ดูแลระบบหลัก EMP-ADMIN / USR-ADMIN เสมอ
      if (empId === 'EMP-ADMIN' || userId === 'USR-ADMIN') continue;
      if (curDeptLower !== targetLower && curDeptLower !== prevLower) continue;

      data[i][4] = targetDeptName;
      data[i][11] = nextRole;
      if (nextPerms) data[i][13] = nextPerms;
      data[i][15] = nowIso;
      if (nextShiftId) data[i][shiftColIdx] = nextShiftId;
      if (nextGranularJson) data[i][granularColIdx] = nextGranularJson;
      updatedIds.push(empId || String(data[i][2] || ''));
    }

    if (updatedIds.length > 0) {
      var writeRange = sheet.getRange(2, 1, data.length, headers.length);
      writeRange.setNumberFormat('@');
      writeRange.setValues(data);
    }
  }

  appendAuditLogRow_(ss, {
    actorName: actorName,
    action: 'SYNC_DEPARTMENT_MEMBERS',
    entityType: 'DEPARTMENT',
    entityId: String(payload.departmentId || targetDeptName),
    summary: 'ซิงก์สิทธิ์เมนู สิทธิ์เชิงลึก และกะเริ่มต้นแผนก "' + targetDeptName + '" ให้พนักงาน ' + updatedIds.length + ' คน (ยกเว้น EMP-ADMIN)',
    after: {
      departmentName: targetDeptName,
      defaultAccessRole: nextRole,
      defaultShiftId: nextShiftId,
      updatedMembersCount: updatedIds.length,
      updatedEmployeeIds: updatedIds
    }
  });

  SpreadsheetApp.flush();
  return {
    ok: true,
    locked: true,
    departmentName: targetDeptName,
    updatedMembersCount: updatedIds.length,
    updatedEmployeeIds: updatedIds,
    updatedAt: nowIso
  };
}

function recordAttendanceLocked_(ss, payload) {
  return withScriptLock_(25000, function() {
    var sheet = ss.getSheetByName('Attendance_Logs') || ss.insertSheet('Attendance_Logs');
    var row = Array.isArray(payload.row) ? payload.row.map(function(c) { return c === null || c === undefined ? '' : String(c); }) : [];
    if (row.length === 0) {
      throw new Error('ข้อมูลบันทึกเวลาไม่ครบถ้วน');
    }

    // เช็กกะการทำงานจาก Shift_Rosters ของวันนั้นก่อน หากไม่มีค่อย fallback ไปใช้กะเริ่มต้นของพนักงาน/แผนก
    var empId = String(row[1] || payload.employeeId || '').trim();
    var empName = String(row[2] || payload.employeeName || '').trim();
    var workDate = String(row[4] || payload.workDate || '').trim().slice(0, 10);
    var resolvedShift = lookupShiftFromRosterOrDefault_(ss, empId, empName, workDate);
    if (resolvedShift) {
      while (row.length < 20) row.push('');
      if (resolvedShift.source === 'SHIFT_ROSTER' || !String(row[13] || '').trim()) {
        row[13] = resolvedShift.shiftId;
        row[14] = resolvedShift.shiftName;
        row[15] = resolvedShift.isOvernight ? 'TRUE' : 'FALSE';
      }
    }

    var logId = String(row[0] || '').trim();
    var targetRow = -1;
    if (logId && sheet.getLastRow() > 1) {
      var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
      for (var r = 0; r < ids.length; r++) {
        if (String(ids[r][0] || '').trim() === logId) {
          targetRow = r + 2;
          break;
        }
      }
    }
    var writeRow = targetRow !== -1 ? targetRow : Math.max(sheet.getLastRow() + 1, 2);
    var range = sheet.getRange(writeRow, 1, 1, row.length);
    range.setNumberFormat('@');
    range.setValues([row]);
    var archiveSummary = null;
    if (sheet.getLastRow() - 1 > 500) {
      archiveSummary = archiveAttendanceLogsInCurrentLock_(ss, 500);
    }
    SpreadsheetApp.flush();
    return {
      ok: true,
      locked: true,
      logId: logId,
      rowIndex: writeRow,
      updated: targetRow !== -1,
      resolvedShift: resolvedShift,
      archiveSummary: archiveSummary
    };
  });
}

function archiveAttendanceLogsInCurrentLock_(ss, maxRows) {
  var limit = Math.max(10, parseInt(maxRows || 500, 10) || 500);
  var activeSheet = ss.getSheetByName('Attendance_Logs');
  if (!activeSheet) {
    return { ok: true, movedCount: 0, activeCount: 0, archivedCount: 0, threshold: limit };
  }
  var lastRow = activeSheet.getLastRow();
  var lastCol = Math.max(activeSheet.getLastColumn(), 20);
  var archiveSheet = ss.getSheetByName('Attendance_Logs_Archive');
  var existingArchiveCount = archiveSheet && archiveSheet.getLastRow() > 1 ? archiveSheet.getLastRow() - 1 : 0;

  if (lastRow <= 1 || (lastRow - 1) <= limit) {
    return {
      ok: true,
      movedCount: 0,
      activeCount: Math.max(0, lastRow - 1),
      archivedCount: existingArchiveCount,
      threshold: limit
    };
  }

  var headers = activeSheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var dataRows = activeSheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();

  // Sort newest first by Login_At (col 5) descending while never archiving WORKING rows
  var workingRows = [];
  var closedRows = [];
  for (var i = 0; i < dataRows.length; i++) {
    var r = dataRows[i];
    var status = String(r[7] || '').trim().toUpperCase();
    if (status === 'WORKING') {
      workingRows.push(r);
    } else {
      closedRows.push(r);
    }
  }
  closedRows.sort(function(a, b) {
    return String(b[5] || '').localeCompare(String(a[5] || ''));
  });

  var closedKeepLimit = Math.max(0, limit - workingRows.length);
  var keptClosed = closedRows.slice(0, closedKeepLimit);
  var toArchive = closedRows.slice(closedKeepLimit);

  if (toArchive.length === 0) {
    return {
      ok: true,
      movedCount: 0,
      activeCount: dataRows.length,
      archivedCount: existingArchiveCount,
      threshold: limit
    };
  }

  if (!archiveSheet) {
    archiveSheet = ss.insertSheet('Attendance_Logs_Archive');
  }
  if (archiveSheet.getLastRow() === 0) {
    var ahRange = archiveSheet.getRange(1, 1, 1, headers.length);
    ahRange.setNumberFormat('@');
    ahRange.setValues([headers]);
    styleHeaderRow_(archiveSheet, headers.length);
  }

  var appendStart = archiveSheet.getLastRow() + 1;
  var appendRange = archiveSheet.getRange(appendStart, 1, toArchive.length, headers.length);
  appendRange.setNumberFormat('@');
  appendRange.setValues(toArchive);

  var remaining = workingRows.concat(keptClosed);
  remaining.sort(function(a, b) {
    return String(b[5] || '').localeCompare(String(a[5] || ''));
  });
  var rewritten = [headers].concat(remaining);
  writeSheetRows_(ss, 'Attendance_Logs', rewritten, { allowForce: true });
  SpreadsheetApp.flush();

  return {
    ok: true,
    movedCount: toArchive.length,
    activeCount: remaining.length,
    archivedCount: Math.max(0, archiveSheet.getLastRow() - 1),
    threshold: limit,
    archivedAt: new Date().toISOString()
  };
}

function archiveAttendanceLogsLocked_(ss, maxRows) {
  return withScriptLock_(25000, function() {
    return archiveAttendanceLogsInCurrentLock_(ss, maxRows || 500);
  });
}

/**
 * ฟังก์ชันตั้งเวลาอัตโนมัติ (Time-Driven Trigger) สำหรับย้าย Attendance_Logs เก่าเกิน 500 แถวไปที่ Attendance_Logs_Archive
 */
function autoArchiveAttendanceLogs() {
  var ss = getSpreadsheet_();
  var res = archiveAttendanceLogsLocked_(ss, 500);
  Logger.log('Auto-Archive Attendance_Logs: ' + JSON.stringify(res));
  return res;
}

function cleanupSysTestRows_(ss) {
  return withScriptLock_(25000, function() {
    var PREFIX = '[SYS_TEST]';
    var targetTabs = [
      'การตอบแบบฟอร์ม 1',
      'รอดำเนินการ',
      'กำลังดำเนินการ',
      'ดำเนินการเสร็จสิ้น',
      'Outstanding Task',
      'Attendance_Logs',
      'Stock_Transactions'
    ];
    var removedCount = 0;
    var cleanedTabs = [];

    for (var i = 0; i < targetTabs.length; i++) {
      var tabName = targetTabs[i];
      var sheet = ss.getSheetByName(tabName);
      if (!sheet) continue;
      var lastRow = sheet.getLastRow();
      var lastCol = sheet.getLastColumn();
      if (lastRow <= 1 || lastCol === 0) continue;

      var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getDisplayValues();
      var removedInTab = 0;
      for (var r = values.length - 1; r >= 0; r--) {
        var rowJoined = values[r].join(' ');
        if (rowJoined.indexOf(PREFIX) !== -1) {
          sheet.deleteRow(r + 2);
          removedCount++;
          removedInTab++;
        }
      }
      if (removedInTab > 0) {
        cleanedTabs.push(tabName + ' (' + removedInTab + ')');
      }
    }

    SpreadsheetApp.flush();
    return {
      ok: true,
      cleanupSupported: true,
      locked: true,
      prefix: PREFIX,
      removedCount: removedCount,
      cleanedTabs: cleanedTabs,
      cleanedAt: new Date().toISOString()
    };
  });
}

function resetStartFresh_(ss, payload) {
  var opts = payload && typeof payload === 'object' ? payload : {};
  var mode = String(opts.mode || 'full').trim().toLowerCase() === 'users_only' ? 'users_only' : 'full';
  var nowIso = new Date().toISOString();
  var nowThai = String(opts.resetAt || '').trim() || formatThaiDateTime_(new Date());
  var version = String(opts.version || '').trim() || 'v1.0.0-fresh-start';
  var resetBy = String(opts.resetBy || '').trim() || 'Admin';
  var note = String(opts.note || '').trim() || (
    mode === 'users_only'
      ? 'รีเซ็ตรายชื่อผู้ใช้และพนักงานให้เหลือ Admin (USR-ADMIN · PIN 6 หลัก) เพียงบัญชีเดียว'
      : 'เริ่มนับ 1 ใหม่ทั้งระบบ: ล้างข้อมูลเก่าทั้งหมด คงโครงสร้าง 14 แท็บหลัก และเหลือ Admin (USR-ADMIN · PIN 6 หลัก) เพียงบัญชีเดียว'
  );
  var adminPin = String(opts.adminPin || resolveInitialAdminPinHash_(ss)).trim();
  if (!/^\\d{6}$/.test(adminPin) && !/^[0-9a-f]{64}$/i.test(adminPin)) {
    adminPin = resolveInitialAdminPinHash_(ss);
  }

  var clearedTabs = [];

  // 1) If mode === 'full', clear all operational tabs down to header row only (preserve headers)
  if (mode === 'full') {
    var operationalTabNames = [
      'การตอบแบบฟอร์ม 1',
      'รอดำเนินการ',
      'กำลังดำเนินการ',
      'ดำเนินการเสร็จสิ้น',
      'Outstanding Task',
      'Stock_Products',
      'Stock_Transactions',
      'Quotations',
      'Invoices',
      'MA_Contracts',
      'Payments',
      'Job_Expenses',
      'PM_Schedules',
      'Assets',
      'Utility_Meters',
      'Utility_Readings',
      'Attendance_Logs',
      LINE_LOGS_TAB_NAME
    ];

    for (var s = 0; s < SHEET_SCHEMAS.length; s++) {
      var schema = SHEET_SCHEMAS[s];
      if (operationalTabNames.indexOf(schema.name) === -1) continue;
      writeSheetRows_(ss, schema.name, [schema.headers], { allowForce: true });
      clearedTabs.push(schema.name);
    }

    var lineSheet = ss.getSheetByName(LINE_LOGS_TAB_NAME);
    if (lineSheet) {
      writeSheetRows_(ss, LINE_LOGS_TAB_NAME, [
        ['เวลา', 'ประเภท', 'รหัสอ้างอิง', 'หัวข้อ', 'ข้อความ', 'สถานะ', 'รายละเอียด']
      ], { allowForce: true });
      clearedTabs.push(LINE_LOGS_TAB_NAME);
    }
  }

  // 2) Reset unified Employees tab to ONLY single Admin row (EMP-ADMIN / USR-ADMIN, 6-digit PIN / SHA-256 hash)
  var adminUnifiedRow = [
    'EMP-ADMIN',
    'ADM-01',
    'Admin',
    'ผู้ดูแลระบบ',
    'ผู้ดูแลระบบหลัก (Admin)',
    '',
    'บริหารระบบซ่อมบำรุง คลังอะไหล่ และสิทธิ์ผู้ใช้งาน',
    'พร้อมปฏิบัติงาน',
    'ตั้งรหัสแล้ว',
    nowIso,
    'USR-ADMIN',
    'Admin',
    'true',
    ALL_MENU_PERMISSIONS.join(','),
    adminPin,
    nowIso
  ];
  writeSheetRows_(ss, EMPLOYEES_TAB_NAME, [UNIFIED_EMPLOYEE_HEADERS, adminUnifiedRow], { allowForce: true });

  // ลบแท็บ Users ซ้ำซ้อน (ถ้ายังหลงเหลืออยู่) เพื่อให้เหลือแผ่นงานพนักงานเดียว
  var legacyUsersSheet = ss.getSheetByName(LEGACY_USERS_TAB_NAME);
  if (legacyUsersSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(legacyUsersSheet);
  }

  // 4) Record baseline entry in System_Version_Log
  var versionSheet = ss.getSheetByName(VERSION_LOG_TAB_NAME);
  var verHeaders = [
    'Version',
    'Updated_At',
    'Updated_By',
    'Note',
    'Created_Sheets',
    'Added_Columns',
    'Checked_Sheets'
  ];
  if (!versionSheet) {
    versionSheet = ss.insertSheet(VERSION_LOG_TAB_NAME);
    var vhRange = versionSheet.getRange(1, 1, 1, verHeaders.length);
    vhRange.setNumberFormat('@');
    vhRange.setValues([verHeaders]);
    styleHeaderRow_(versionSheet, verHeaders.length);
  } else if (versionSheet.getLastRow() === 0) {
    var vhRange2 = versionSheet.getRange(1, 1, 1, verHeaders.length);
    vhRange2.setNumberFormat('@');
    vhRange2.setValues([verHeaders]);
    styleHeaderRow_(versionSheet, verHeaders.length);
  }

  var logRow = [
    version,
    nowThai,
    resetBy,
    note,
    '-',
    '-',
    PROTECTED_CORE_TABS.join(', ')
  ];
  var writeRow = Math.max(versionSheet.getLastRow() + 1, 2);
  var logRange = versionSheet.getRange(writeRow, 1, 1, logRow.length);
  logRange.setNumberFormat('@');
  logRange.setValues([logRow]);

  SpreadsheetApp.flush();

  return {
    ok: true,
    resetHandled: true,
    locked: true,
    mode: mode,
    version: version,
    resetAt: nowThai,
    clearedTabs: clearedTabs,
    remainingUsers: ['USR-ADMIN'],
    spreadsheetId: ss.getId(),
    spreadsheetName: ss.getName()
  };
}

/**
 * ต่อยอดจาก resetStartFresh_(): ล้างข้อมูลทดสอบทั้งหมด (รวม Payments, Job_Expenses, PM_Schedules, Assets)
 * รีเซ็ตรหัสผ่านในแท็บ Settings จาก ScriptProperties / initial_admin_pin_hash, เหลือ EMP-ADMIN / USR-ADMIN (PIN 6 หลัก)
 * และตั้งค่า Owner_Billing เป็น ACTIVE พร้อมส่งมอบให้ลูกค้าใหม่ในคลิกเดียว
 */
function resetForNewClient_(ss, payload) {
  var opts = payload && typeof payload === 'object' ? payload : {};
  var props = PropertiesService.getScriptProperties();
  var configuredInitPin = String(
    opts.initialPin ||
    opts.adminPin ||
    props.getProperty('INITIAL_ADMIN_PIN_HASH') ||
    readSettingValue_(ss, 'initial_admin_pin_hash') ||
    props.getProperty('INITIAL_ADMIN_PIN') ||
    readSettingValue_(ss, 'initial_admin_pin') ||
    UNIFIED_ADMIN_PIN_HASH
  ).trim();
  if (!/^\\d{6}$/.test(configuredInitPin) && !/^[0-9a-f]{64}$/i.test(configuredInitPin)) {
    configuredInitPin = UNIFIED_ADMIN_PIN_HASH;
  }
  var configuredAppPasscode = String(
    opts.initialAppPasscode ||
    opts.initialPin ||
    props.getProperty('INITIAL_APP_PASSCODE') ||
    readSettingValue_(ss, 'app_passcode') ||
    configuredInitPin
  ).trim();

  var baseRes = resetStartFresh_(ss, {
    mode: 'full',
    version: String(opts.version || 'v1.0.0-client-handover').trim(),
    resetBy: String(opts.resetBy || 'System Owner').trim(),
    resetAt: opts.resetAt,
    note: String(opts.note || 'ส่งมอบลูกค้าใหม่ (resetForNewClient): ล้างข้อมูลทดสอบทั้งหมด กำหนดรหัสผ่านเริ่มต้นใหม่ เหลือ Admin ตั้งต้น และเปิด Owner_Billing = ACTIVE').trim(),
    adminPin: configuredInitPin
  });

  // 1) กำหนดรหัสผ่านเริ่มต้นในแท็บ Settings แบบยืดหยุ่น (ไม่ผูกตายตัวกับเลขปี พ.ศ. เดิม)
  clearOwnerStatusCache_();
  ensureSettingsSheet_(ss);
  upsertSettingValue_(ss, 'app_passcode', configuredAppPasscode);
  upsertSettingValue_(ss, 'employees_passcode', configuredAppPasscode);
  upsertSettingValue_(ss, 'stock_passcode', configuredAppPasscode);
  upsertSettingValue_(ss, 'section_settings_passcode', configuredAppPasscode);

  // หากมีการส่งข้อมูลแบรนด์ของลูกค้าใหม่มาด้วย ให้บันทึกทันที
  if (opts.branding && typeof opts.branding === 'object') {
    saveCompanyBranding_(ss, opts.branding);
  }

  // 2) ตั้งค่าแท็บ Owner_Billing เริ่มต้นเป็น ACTIVE พร้อมใช้งาน
  var brand = getCompanyBranding_(ss);
  var billingSheet = ensureOwnerBillingSheet_(ss);
  var clientName = String(opts.clientName || brand.companyName || DEFAULT_COMPANY_BRANDING.company_name).trim();
  var contractType = String(opts.contractType || 'MONTHLY_SAAS').trim().toUpperCase() === 'ONE_TIME_SALE'
    ? 'ONE_TIME_SALE'
    : 'MONTHLY_SAAS';
  var monthlyFee = String(opts.monthlyFee !== undefined && opts.monthlyFee !== null ? opts.monthlyFee : '0').trim();
  var handoverBillingRow = [
    clientName,
    contractType,
    monthlyFee,
    String(opts.dueDate || '').trim(),
    'PAID',
    'ACTIVE',
    Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd'),
    'พร้อมส่งมอบลูกค้าใหม่ (Reset for New Client)'
  ];
  writeSheetRows_(ss, OWNER_BILLING_TAB_NAME, [OWNER_BILLING_HEADERS, handoverBillingRow], { allowForce: true });
  if (billingSheet) {
    styleHeaderRow_(billingSheet, OWNER_BILLING_HEADERS.length);
  }

  SpreadsheetApp.flush();

  baseRes.newClientReady = true;
  baseRes.passcodesResetTo = configuredAppPasscode;
  baseRes.adminPin = configuredInitPin;
  baseRes.billing = readOwnerBilling_(ss);
  baseRes.branding = getCompanyBranding_(ss);
  return baseRes;
}

/**
 * รันจาก Apps Script Editor เพื่อรีเซ็ตเริ่มนับ 1 ใหม่ทั้งชีต (เหลือ Admin USR-ADMIN PIN 6 หลักคนเดียว)
 */
function resetSystemToFreshStart() {
  var ss = getSpreadsheet_();
  return withScriptLock_(25000, function() {
    var res = resetStartFresh_(ss, { mode: 'full', resetBy: 'AppsScript-Admin' });
    Logger.log('resetSystemToFreshStart result: ' + JSON.stringify(res));
    return res;
  });
}

/**
 * กดรันจาก Apps Script Editor 1 คลิกก่อนส่งมอบให้ลูกค้าใหม่:
 * ล้างข้อมูลทดสอบทั้งหมด (รวม Payments, Job_Expenses, PM_Schedules, Assets),
 * รีเซ็ตรหัสผ่านใน Settings จาก ScriptProperties / initial_admin_pin_hash, เหลือ EMP-ADMIN / USR-ADMIN (PIN 6 หลัก)
 * และตั้งค่า Owner_Billing เป็น ACTIVE
 */
function resetForNewClient() {
  var ss = getSpreadsheet_();
  return withScriptLock_(25000, function() {
    var res = resetForNewClient_(ss, { resetBy: 'AppsScript-Handover' });
    Logger.log('resetForNewClient result: ' + JSON.stringify(res));
    return res;
  });
}

/**
 * ============================================================================
 * 5) Web App Entrypoints (doGet & doPost)
 * ============================================================================
 */

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action)
      ? String(e.parameter.action).trim().toLowerCase()
      : 'pull';

    var isLightPing = action === 'ping' && (
      String((e && e.parameter && e.parameter.light) || '').trim() === '1' ||
      String((e && e.parameter && e.parameter.mode) || '').trim().toLowerCase() === 'load'
    );

    // โหมด ping แบบเบา (แยกจาก Write LockService และลดการเปิดอ่านทั้ง 20 แท็บพร้อมกันตอนทดสอบโหลด)
    if (isLightPing) {
      var cachedStatus = '';
      try { cachedStatus = CacheService.getScriptCache().get(OWNER_STATUS_CACHE_KEY) || ''; } catch (errCache) {}
      if (cachedStatus === 'SUSPENDED') {
        return jsonResponse_({
          ok: false,
          suspended: true,
          error: SUSPENDED_ERROR_MESSAGE
        });
      }
      if (!cachedStatus) {
        var ssCheck = getSpreadsheet_();
        if (isSystemSuspended_(ssCheck)) {
          return jsonResponse_({
            ok: false,
            suspended: true,
            error: SUSPENDED_ERROR_MESSAGE
          });
        }
      }
      return jsonResponse_({
        ok: true,
        light: true,
        supportsDiagnostics: true,
        supportsWhiteLabel: true,
        supportsOwnerBilling: true,
        lockServiceReady: typeof LockService !== 'undefined' && typeof LockService.getScriptLock === 'function',
        serverTime: new Date().toISOString()
      });
    }

    var ss = getSpreadsheet_();

    // Owner SaaS Dashboard (GET) — ยกเว้นการบล็อก SUSPENDED แต่ต้องยืนยัน OWNER_SECRET_KEY แบบเข้มงวด
    if (action === 'owner_dashboard') {
      var providedKey = (e && e.parameter && (e.parameter.key || e.parameter.secret || e.parameter.ownerKey)) || '';
      var authCheck = verifyOwnerSecretKey_(providedKey);
      if (!authCheck.ok) {
        return jsonResponse_(authCheck);
      }
      return jsonResponse_(getOwnerDashboardData_(ss));
    }

    // Fail-Closed Strict Mode: หาก Owner_Billing.System_Status เป็น SUSPENDED ให้บล็อกทันทีโดยไม่กระทบข้อมูลในชีต
    if (isSystemSuspended_(ss)) {
      return jsonResponse_({
        ok: false,
        suspended: true,
        error: SUSPENDED_ERROR_MESSAGE
      });
    }

    var sheetNames = ss.getSheets().map(function(s) { return s.getName(); });

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        tabs: sheetNames,
        supportsUsers: true,
        supportsLine: false,
        supportsInAppAlerts: true,
        supportsShiftRosters: true,
        supportsDiagnostics: true,
        supportsWhiteLabel: true,
        supportsOwnerBilling: true,
        lockServiceReady: true,
        branding: getCompanyBranding_(ss),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'get_branding') {
      return jsonResponse_({
        ok: true,
        branding: getCompanyBranding_(ss),
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'audit_capacity') {
      return jsonResponse_(auditSheetCapacity_(ss));
    }

    if (action === 'line_status') {
      return jsonResponse_({
        ok: true,
        lineHandled: false,
        inAppAlertsEnabled: true,
        configured: false,
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'get_users') {
      return jsonResponse_({
        ok: true,
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        usersTab: USERS_TAB_NAME,
        users: readUsersFromSheet_(ss),
        branding: getCompanyBranding_(ss),
        fetchedAt: new Date().toISOString()
      });
    }

    if (action === 'get_shift_rosters') {
      var qDept = (e && e.parameter && e.parameter.department) || '';
      var qStart = (e && e.parameter && e.parameter.startDate) || '';
      var qEnd = (e && e.parameter && e.parameter.endDate) || '';
      return jsonResponse_(getShiftRosters_(ss, qDept, qStart, qEnd));
    }

    var tabs = {};
    var repairTabName = sheetNames.indexOf('การตอบแบบฟอร์ม 1') !== -1
      ? 'การตอบแบบฟอร์ม 1'
      : (sheetNames.length > 0 ? sheetNames[0] : null);

    if (repairTabName) {
      tabs['การตอบแบบฟอร์ม 1'] = readSheetRows_(ss, repairTabName);
    }

    for (var i = 0; i < PULL_TABS.length; i++) {
      var tabName = PULL_TABS[i];
      if (tabName === 'การตอบแบบฟอร์ม 1') continue;
      if (sheetNames.indexOf(tabName) !== -1) {
        tabs[tabName] = readSheetRows_(ss, tabName);
      }
    }

    var archiveSheetForCount = ss.getSheetByName('Attendance_Logs_Archive');
    var attendanceArchiveCount = archiveSheetForCount && archiveSheetForCount.getLastRow() > 1
      ? archiveSheetForCount.getLastRow() - 1
      : 0;

    return jsonResponse_({
      ok: true,
      spreadsheetId: ss.getId(),
      spreadsheetName: ss.getName(),
      spreadsheetUrl: ss.getUrl(),
      branding: getCompanyBranding_(ss),
      departments: getDepartmentsConfig_(ss),
      attendanceArchiveCount: attendanceArchiveCount,
      tabs: tabs,
      pulledAt: new Date().toISOString()
    });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var ss = getSpreadsheet_();

    var action = (payload && payload.action)
      ? String(payload.action).trim().toLowerCase()
      : 'sync_all';

    // 0) Owner SaaS Endpoints (owner_dashboard / owner_control) — ตรวจสอบ OWNER_SECRET_KEY และทำงานได้แม้ระบบถูก SUSPENDED
    if (action === 'owner_dashboard') {
      var dashKey = (payload && (payload.ownerKey || payload.secret || payload.key))
        || (e && e.parameter && (e.parameter.key || e.parameter.secret || e.parameter.ownerKey))
        || '';
      var dashAuth = verifyOwnerSecretKey_(dashKey);
      if (!dashAuth.ok) {
        return jsonResponse_(dashAuth);
      }
      return jsonResponse_(getOwnerDashboardData_(ss));
    }

    if (action === 'owner_control') {
      var ctrlKey = (payload && (payload.ownerKey || payload.secret || payload.key))
        || (e && e.parameter && (e.parameter.key || e.parameter.secret || e.parameter.ownerKey))
        || '';
      var ctrlAuth = verifyOwnerSecretKey_(ctrlKey);
      if (!ctrlAuth.ok) {
        return jsonResponse_(ctrlAuth);
      }
      return jsonResponse_(applyOwnerControlLocked_(ss, payload));
    }

    // Fail-Closed Strict Mode: หาก Owner_Billing.System_Status เป็น SUSPENDED ให้บล็อกทันทีโดยไม่กระทบข้อมูลในชีต
    if (isSystemSuspended_(ss)) {
      return jsonResponse_({
        ok: false,
        suspended: true,
        error: SUSPENDED_ERROR_MESSAGE
      });
    }

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        spreadsheetUrl: ss.getUrl(),
        tabs: ss.getSheets().map(function(s) { return s.getName(); }),
        supportsUsers: true,
        supportsInAppNotifications: true,
        supportsDiagnostics: true,
        supportsWhiteLabel: true,
        supportsOwnerBilling: true,
        supportsShiftRosters: true,
        supportsAntiOverwrite: true,
        lockServiceReady: true,
        branding: getCompanyBranding_(ss),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'audit_capacity') {
      return jsonResponse_(auditSheetCapacity_(ss));
    }

    // แจ้งเตือนในแอป (แทน LINE Messaging API ที่ยกเลิกแล้ว)
    if (action === 'line_status') {
      return jsonResponse_({
        ok: true,
        inAppOnly: true,
        configured: false,
        message: 'ระบบเปลี่ยนมาใช้แจ้งเตือนในแอป (Badge + แถบแจ้งเตือนด่วน) แทน LINE API แล้ว',
        serverTime: new Date().toISOString()
      });
    }

    if (
      action === 'line_notify' ||
      action === 'notify_new_repair' ||
      action === 'notify_backup_request' ||
      action === 'notify_low_stock' ||
      action === 'line_overdue' ||
      action === 'line_daily'
    ) {
      return jsonResponse_(
        recordInAppAlertLog_(ss, action, payload.ticketId || payload.id || '', payload.title || action, payload.message || '')
      );
    }

    // 3) คำสั่งเขียนข้อมูลสำคัญแบบแยกส่วนภายใต้ LockService.getScriptLock() + Server-Side Enforcement
    if (action === 'append_repair') {
      return jsonResponse_(appendRepairRowLocked_(ss, payload.row, payload));
    }

    if (action === 'claim_repair') {
      return jsonResponse_(claimRepairLocked_(ss, payload));
    }

    if (action === 'record_stock') {
      var stockAuth = verifyActorAuth_(ss, payload, 'Staff');
      if (!stockAuth.ok) return jsonResponse_(stockAuth);
      return jsonResponse_(recordStockMovementLocked_(ss, payload));
    }

    if (action === 'record_attendance') {
      return jsonResponse_(recordAttendanceLocked_(ss, payload));
    }

    if (action === 'get_shift_rosters') {
      return jsonResponse_(getShiftRosters_(ss, payload.department, payload.startDate, payload.endDate));
    }

    if (action === 'save_shift_rosters') {
      var rosterAuth = verifyActorAuth_(ss, payload, 'Dept Head', payload.department);
      if (!rosterAuth.ok) return jsonResponse_(rosterAuth);
      return jsonResponse_(saveShiftRostersLocked_(ss, payload.items || [], payload.actorName || payload.actor || rosterAuth.actorName || 'Admin'));
    }

    if (action === 'save_pm_schedules') {
      var pmAuth = verifyActorAuth_(ss, payload, 'Dept Head', payload.department);
      if (!pmAuth.ok) return jsonResponse_(pmAuth);
      return jsonResponse_(savePmSchedulesLocked_(ss, payload.items || [], payload.actorName || payload.actor || pmAuth.actorName || 'Admin'));
    }

    if (action === 'smoke_test_cleanup') {
      return jsonResponse_(cleanupSysTestRows_(ss));
    }

    if (action === 'upload_repair_media' || action === 'upload_customer_signature') {
      return jsonResponse_(uploadDriveMediaLocked_(ss, payload, action));
    }

    if (action === 'generate_document_pdf') {
      return jsonResponse_(generateDocumentPdfLocked_(ss, payload));
    }

    if (action === 'record_payment') {
      return jsonResponse_(recordPaymentRowLocked_(ss, payload));
    }

    if (action === 'record_expense') {
      return jsonResponse_(recordExpenseRowLocked_(ss, payload));
    }

    // 4) งานเขียนแผ่นงานหลักทั้งหมด ภายใต้ LockService.getScriptLock() + RBAC + Anti-Overwrite Guard
    return jsonResponse_(
      withScriptLock_(25000, function() {
        if (action === 'upsert_user') {
          var upAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!upAuth.ok) return upAuth;
          var upRes = upsertUserInSheet_(ss, payload.user || {});
          return {
            ok: true,
            userUpdated: true,
            userId: upRes.id,
            updatedAt: upRes.updatedAt,
            usersTab: USERS_TAB_NAME,
            spreadsheetId: ss.getId(),
            spreadsheetName: ss.getName()
          };
        }

        if (action === 'delete_user') {
          var delAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!delAuth.ok) return delAuth;
          var delRes = deleteUserFromSheet_(ss, payload.id);
          return {
            ok: true,
            userDeleted: true,
            deleted: delRes.deleted,
            userId: delRes.id,
            usersTab: USERS_TAB_NAME,
            spreadsheetId: ss.getId(),
            spreadsheetName: ss.getName()
          };
        }

        if (action === 'cleanup_unused_tabs') {
          var cleanAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!cleanAuth.ok) return cleanAuth;
          return cleanupUnusedTabs_(ss);
        }

        if (action === 'upgrade_version') {
          var upgAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!upgAuth.ok) return upgAuth;
          return upgradeSystemVersion_(ss, payload);
        }

        if (action === 'reset_start_fresh') {
          var resetKey = (payload && (payload.ownerKey || payload.ownerSecretKey || payload.secret || payload.key)) || '';
          var resetAuth = verifyOwnerSecretKey_(resetKey);
          if (payload.forceReset !== true || !resetAuth.ok) {
            return {
              success: false,
              ok: false,
              error: 'BLOCKED_EMPTY_OVERWRITE: คำสั่งล้างข้อมูล/รีเซ็ตระบบต้องส่ง forceReset: true พร้อม OWNER_SECRET_KEY ที่ตรงกับ Script Properties เท่านั้น'
            };
          }
          return resetStartFresh_(ss, payload);
        }

        if (action === 'reset_for_new_client') {
          var newClientKey = (payload && (payload.ownerKey || payload.ownerSecretKey || payload.secret || payload.key)) || '';
          var newClientAuth = verifyOwnerSecretKey_(newClientKey);
          if (payload.forceReset !== true || !newClientAuth.ok) {
            return {
              success: false,
              ok: false,
              error: 'BLOCKED_EMPTY_OVERWRITE: คำสั่งส่งมอบลูกค้าใหม่ต้องส่ง forceReset: true พร้อม OWNER_SECRET_KEY ที่ตรงกับ Script Properties เท่านั้น'
            };
          }
          return resetForNewClient_(ss, payload);
        }

        if (action === 'clear_line_logs') {
          return clearLineLogs_(ss, payload.actor || payload.clearedBy || 'Admin');
        }

        if (action === 'save_branding') {
          var brandAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!brandAuth.ok) return brandAuth;
          var savedBrand = saveCompanyBranding_(ss, payload.branding || payload);
          return {
            ok: true,
            locked: true,
            brandingUpdated: true,
            branding: savedBrand,
            updatedAt: new Date().toISOString()
          };
        }

        if (action === 'save_departments') {
          var deptAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!deptAuth.ok) return deptAuth;
          var savedDepts = saveDepartmentsConfig_(ss, payload.departments || []);
          var bulkSyncResult = null;
          if (payload.applyToMembers && payload.syncTargetDepartment) {
            bulkSyncResult = syncDepartmentMembersInCurrentLock_(ss, payload.syncTargetDepartment);
          }
          return {
            ok: true,
            locked: true,
            departmentsUpdated: true,
            departments: savedDepts,
            bulkSyncResult: bulkSyncResult,
            updatedAt: new Date().toISOString()
          };
        }

        if (action === 'sync_department_members') {
          var syncDeptAuth = verifyActorAuth_(ss, payload, 'Admin');
          if (!syncDeptAuth.ok) return syncDeptAuth;
          return syncDepartmentMembersInCurrentLock_(ss, payload);
        }

        if (action === 'archive_attendance_logs') {
          return archiveAttendanceLogsInCurrentLock_(ss, payload.maxRows || 500);
        }

        var tabs = (payload && payload.tabs && typeof payload.tabs === 'object') ? payload.tabs : {};
        var tabKeys = Object.keys(tabs);
        var updatedTabs = [];
        var skippedProtectedTabs = [];
        var incomingOwnerKey = String((payload && (payload.ownerKey || payload.ownerSecretKey || payload.secret || payload.key)) || '').trim();
        var allowForceOverwrite = Boolean(
          payload &&
          payload.forceReset === true &&
          incomingOwnerKey &&
          verifyOwnerSecretKey_(incomingOwnerKey).ok
        );

        // Hard Guard Phase 1: ตรวจสอบทุกชีตก่อนล้างหรือเขียนทับแม้แต่ชีตเดียว
        if (!allowForceOverwrite) {
          for (var chk = 0; chk < tabKeys.length; chk++) {
            var chkTab = tabKeys[chk];
            if (
              chkTab === LEGACY_USERS_TAB_NAME ||
              chkTab === SETTINGS_TAB_NAME ||
              chkTab === LINE_LOGS_TAB_NAME ||
              chkTab === OWNER_BILLING_TAB_NAME
            ) {
              continue;
            }
            var chkRows = tabs[chkTab];
            if (!Array.isArray(chkRows) || chkRows.length === 0) continue;
            var preGuard = isAntiOverwriteBlocked_(ss, chkTab, chkRows, false);
            if (preGuard.blocked) {
              return {
                success: false,
                ok: false,
                blocked: true,
                blockedTab: chkTab,
                error: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
                detail: preGuard.reason
              };
            }
          }
        }

        for (var i = 0; i < tabKeys.length; i++) {
          var tabName = tabKeys[i];
          if (
            tabName === LEGACY_USERS_TAB_NAME ||
            tabName === SETTINGS_TAB_NAME ||
            tabName === LINE_LOGS_TAB_NAME ||
            tabName === OWNER_BILLING_TAB_NAME
          ) {
            continue;
          }
          var rows = tabs[tabName];
          if (!Array.isArray(rows) || rows.length === 0) continue;

          // Hard Guard Phase 2 (Defense-in-Depth)
          var guard = isAntiOverwriteBlocked_(ss, tabName, rows, allowForceOverwrite);
          if (guard.blocked) {
            return {
              success: false,
              ok: false,
              blocked: true,
              blockedTab: tabName,
              error: 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
              detail: guard.reason
            };
          }

          // รักษาค่า PIN_4_หลัก เดิมบนชีต Employees ไม่ให้หายเวลาซิงก์ข้อมูลทั้งหมด
          if (tabName === EMPLOYEES_TAB_NAME && rows.length > 1) {
            var existingUsers = readUsersFromSheet_(ss);
            var pinByUid = {};
            var pinByEmpId = {};
            var pinByName = {};
            for (var eu = 0; eu < existingUsers.length; eu++) {
              if (existingUsers[eu].id && existingUsers[eu].pin) pinByUid[existingUsers[eu].id] = existingUsers[eu].pin;
              if (existingUsers[eu].employeeId && existingUsers[eu].pin) pinByEmpId[existingUsers[eu].employeeId] = existingUsers[eu].pin;
              if (existingUsers[eu].name && existingUsers[eu].pin) pinByName[existingUsers[eu].name.toLowerCase()] = existingUsers[eu].pin;
            }
            var preservedRows = [rows[0]];
            for (var rIdx = 1; rIdx < rows.length; rIdx++) {
              var rowCopy = rows[rIdx].slice();
              while (rowCopy.length < UNIFIED_EMPLOYEE_HEADERS.length) rowCopy.push('');
              if (!String(rowCopy[14] || '').trim()) {
                var rEmpId = String(rowCopy[0] || '').trim();
                var rName = String(rowCopy[2] || '').trim().toLowerCase();
                var rUid = String(rowCopy[10] || '').trim();
                var keptPin = pinByUid[rUid] || pinByEmpId[rEmpId] || pinByName[rName] || (rUid === 'USR-ADMIN' || rEmpId === 'EMP-ADMIN' ? resolveInitialAdminPinHash_(ss) : '');
                if (keptPin) {
                  rowCopy[14] = keptPin;
                  rowCopy[8] = 'ตั้งรหัสแล้ว';
                }
              }
              preservedRows.push(rowCopy);
            }
            writeSheetRows_(ss, tabName, preservedRows, { allowForce: allowForceOverwrite });
            updatedTabs.push(tabName);
            continue;
          }

          writeSheetRows_(ss, tabName, rows, { allowForce: allowForceOverwrite });
          updatedTabs.push(tabName);
        }

        if (Array.isArray(payload.departments) && payload.departments.length > 0) {
          saveDepartmentsConfig_(ss, payload.departments);
        }

        var archiveSummarySync = archiveAttendanceLogsInCurrentLock_(ss, 500);

        SpreadsheetApp.flush();

        return {
          success: true,
          ok: true,
          locked: true,
          spreadsheetId: ss.getId(),
          spreadsheetName: ss.getName(),
          spreadsheetUrl: ss.getUrl(),
          updatedTabs: updatedTabs,
          skippedProtectedTabs: skippedProtectedTabs,
          archiveSummary: archiveSummarySync,
          syncedAt: new Date().toISOString()
        };
      })
    );
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  }
}

/**
 * ============================================================================
 * 5B) Google Drive Upload (Photos / Signatures) + PDF Generator + Payments/Expenses
 * ============================================================================
 */

function escapeHtmlGas_(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getOrCreateSubFolder_(parent, name) {
  var safeName = String(name || 'Misc').replace(/[\\\\/:*?"<>|]/g, '_').slice(0, 80);
  var it = parent.getFoldersByName(safeName);
  if (it.hasNext()) return it.next();
  return parent.createFolder(safeName);
}

function getAppDriveRootFolder_() {
  var rootName = 'ระบบงานช่าง_Files';
  var it = DriveApp.getFoldersByName(rootName);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(rootName);
}

function uploadDriveMediaLocked_(ss, payload, action) {
  var dataUrl = String((payload && payload.dataUrl) || '').trim();
  var match = dataUrl.match(/^data:(image\\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    return { ok: false, error: 'รูปแบบไฟล์รูปภาพไม่ถูกต้อง (รองรับเฉพาะ PNG/JPEG/WEBP)' };
  }
  var mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  var ext = mimeType === 'image/png' ? 'png' : (mimeType === 'image/webp' ? 'webp' : 'jpg');
  var bytes = Utilities.base64Decode(match[2]);
  if (bytes.length > 4 * 1024 * 1024) {
    return { ok: false, error: 'ขนาดไฟล์เกิน 4MB' };
  }

  var jobId = String((payload && payload.jobId) || 'GENERAL').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'GENERAL';
  var subCategory = action === 'upload_customer_signature'
    ? 'signatures'
    : (String((payload && payload.category) || 'photos').replace(/[^a-z_-]/gi, '') || 'photos');
  var ym = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM');
  var stamp = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd_HHmmss');
  var fileName = jobId + '_' + subCategory + '_' + stamp + '.' + ext;

  var rootFolder = getAppDriveRootFolder_();
  var monthFolder = getOrCreateSubFolder_(rootFolder, ym);
  var jobFolder = getOrCreateSubFolder_(monthFolder, jobId);
  var targetFolder = getOrCreateSubFolder_(jobFolder, subCategory);

  var blob = Utilities.newBlob(bytes, mimeType, fileName);
  var file = targetFolder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var fileId = file.getId();
  var viewUrl = 'https://drive.google.com/uc?export=view&id=' + fileId;

  return {
    ok: true,
    fileId: fileId,
    url: viewUrl,
    shareUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
    fileName: fileName,
    spreadsheetId: ss.getId()
  };
}

function generateDocumentPdfLocked_(ss, payload) {
  var brand = getCompanyBranding_(ss);
  var companyNameHtml = escapeHtmlGas_((payload && payload.companyName) || brand.companyName);
  var companySubtitleHtml = escapeHtmlGas_((payload && payload.companySubtitle !== undefined) ? payload.companySubtitle : brand.companySubtitle);
  var companyAddressHtml = escapeHtmlGas_((payload && payload.companyAddress !== undefined) ? payload.companyAddress : brand.companyAddress);
  var companyPhoneHtml = escapeHtmlGas_((payload && payload.companyPhone !== undefined) ? payload.companyPhone : brand.companyPhone);
  var companyTaxIdHtml = escapeHtmlGas_((payload && payload.companyTaxId !== undefined) ? payload.companyTaxId : brand.companyTaxId);
  var brandColor = sanitizeHexColorGas_((payload && payload.primaryColor) || brand.primaryColor, '#0B3D91');
  var rawLogoUrl = String((payload && payload.logoUrl) || brand.logoUrl || '').trim();
  var safeLogoHtml = (rawLogoUrl.indexOf('https://') === 0 && rawLogoUrl.length <= 500 && rawLogoUrl.indexOf('"') === -1 && rawLogoUrl.indexOf("'") === -1 && rawLogoUrl.indexOf('<') === -1 && rawLogoUrl.indexOf('>') === -1)
    ? '<img src="' + escapeHtmlGas_(rawLogoUrl) + '" style="height:44px;width:44px;object-fit:contain;border-radius:6px;margin-right:10px;" />'
    : '';
  var companyContactParts = [];
  if (companyPhoneHtml) companyContactParts.push('โทร: ' + companyPhoneHtml);
  if (companyTaxIdHtml) companyContactParts.push('เลขประจำตัวผู้เสียภาษี: ' + companyTaxIdHtml);
  var companyContactLine = companyContactParts.join(' · ');

  var docType = String((payload && payload.docType) || 'quotation').toLowerCase();
  var docId = String((payload && payload.docId) || ('DOC-' + Date.now())).replace(/[^A-Za-z0-9_-]/g, '');
  var title = docType === 'receipt' ? 'ใบเสร็จรับเงิน / RECEIPT' : 'ใบเสนอราคา / QUOTATION';
  var customerName = escapeHtmlGas_(payload && payload.customerName);
  var customerCompany = escapeHtmlGas_(payload && payload.customerCompany);
  var customerPhone = escapeHtmlGas_(payload && payload.customerPhone);
  var projectTitle = escapeHtmlGas_(payload && payload.projectTitle);
  var createdAt = escapeHtmlGas_((payload && payload.createdAt) || formatThaiDateTime_(new Date()));
  var validUntil = escapeHtmlGas_((payload && payload.validUntil) || '-');
  var notes = escapeHtmlGas_((payload && payload.notes) || '');
  var paymentInfo = escapeHtmlGas_((payload && payload.paymentInfo) || '');
  var items = Array.isArray(payload && payload.items) ? payload.items : [];

  var rowsHtml = '';
  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {};
    var qty = Number(it.qty) || 0;
    var price = Number(it.unitPrice) || 0;
    var lineTotal = qty * price;
    rowsHtml += '<tr>'
      + '<td style="text-align:center;">' + (i + 1) + '</td>'
      + '<td>' + escapeHtmlGas_(it.description || '-') + '</td>'
      + '<td style="text-align:right;">' + qty + ' ' + escapeHtmlGas_(it.unit || '') + '</td>'
      + '<td style="text-align:right;">' + formatNumber_(price) + '</td>'
      + '<td style="text-align:right;font-weight:bold;">' + formatNumber_(lineTotal) + '</td>'
      + '</tr>';
  }

  var subtotal = formatNumber_(payload && payload.subtotal);
  var discount = formatNumber_(payload && payload.discountAmount);
  var vatAmount = formatNumber_(payload && payload.vatAmount);
  var grandTotal = formatNumber_(payload && payload.grandTotal);
  var paidAmount = formatNumber_(payload && payload.paidAmount);
  var balanceDue = formatNumber_(payload && payload.balanceDue);

  var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>'
    + 'body{font-family:sans-serif;color:#0f172a;font-size:12px;margin:28px;}'
    + '.hdr{border-bottom:3px solid ' + brandColor + ';padding-bottom:12px;margin-bottom:16px;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;}'
    + '.brandWrap{display:flex;align-items:flex-start;}'
    + '.brand{font-size:18px;font-weight:bold;color:' + brandColor + ';}'
    + '.sub{font-size:11px;color:#475569;margin-top:2px;}'
    + '.docTitle{font-size:16px;font-weight:bold;color:#0f172a;text-align:right;}'
    + '.meta{width:100%;margin-bottom:14px;border-collapse:collapse;}'
    + '.meta td{padding:4px 6px;vertical-align:top;}'
    + 'table.items{width:100%;border-collapse:collapse;margin-top:8px;}'
    + 'table.items th{background:' + brandColor + ';color:#fff;padding:7px;font-size:11px;text-align:left;}'
    + 'table.items td{border-bottom:1px solid #cbd5e1;padding:7px;font-size:11px;}'
    + '.totals{width:280px;margin-left:auto;margin-top:14px;border-collapse:collapse;}'
    + '.totals td{padding:4px 6px;font-size:12px;}'
    + '.grand{font-weight:bold;font-size:14px;color:' + brandColor + ';border-top:2px solid ' + brandColor + ';border-bottom:2px solid ' + brandColor + ';}'
    + '.box{margin-top:16px;padding:10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:11px;}'
    + '</style></head><body>'
    + '<div class="hdr"><div class="brandWrap">' + safeLogoHtml + '<div><div class="brand">' + companyNameHtml + '</div>'
    + (companySubtitleHtml ? '<div class="sub">' + companySubtitleHtml + '</div>' : '')
    + (companyAddressHtml ? '<div class="sub">' + companyAddressHtml + '</div>' : '')
    + (companyContactLine ? '<div class="sub">' + companyContactLine + '</div>' : '')
    + '</div></div>'
    + '<div><div class="docTitle">' + title + '</div><div>เลขที่: <b>' + escapeHtmlGas_(docId) + '</b></div><div>วันที่: ' + createdAt + '</div></div></div>'
    + '<table class="meta"><tr>'
    + '<td><b>ลูกค้า:</b> ' + customerName + (customerCompany ? ' (' + customerCompany + ')' : '') + '<br><b>โทร:</b> ' + (customerPhone || '-') + '</td>'
    + '<td style="text-align:right;"><b>หัวข้องาน:</b> ' + projectTitle + '<br><b>ยืนยันราคาถึง:</b> ' + validUntil + '</td>'
    + '</tr></table>'
    + '<table class="items"><thead><tr><th style="width:40px;text-align:center;">#</th><th>รายการ</th><th style="width:90px;text-align:right;">จำนวน</th><th style="width:95px;text-align:right;">ราคา/หน่วย</th><th style="width:105px;text-align:right;">รวมเงิน</th></tr></thead><tbody>'
    + rowsHtml + '</tbody></table>'
    + '<table class="totals">'
    + '<tr><td>รวมเป็นเงิน</td><td style="text-align:right;">' + subtotal + ' บาท</td></tr>'
    + '<tr><td>ส่วนลด</td><td style="text-align:right;">-' + discount + ' บาท</td></tr>'
    + '<tr><td>ภาษีมูลค่าเพิ่ม (VAT 7%)</td><td style="text-align:right;">' + vatAmount + ' บาท</td></tr>'
    + '<tr class="grand"><td>ยอดสุทธิ</td><td style="text-align:right;">' + grandTotal + ' บาท</td></tr>'
    + '<tr><td>ชำระแล้วสะสม</td><td style="text-align:right;color:#059669;font-weight:bold;">' + paidAmount + ' บาท</td></tr>'
    + '<tr><td>ยอดคงค้าง</td><td style="text-align:right;color:#dc2626;font-weight:bold;">' + balanceDue + ' บาท</td></tr>'
    + '</table>'
    + (paymentInfo ? '<div class="box"><b>การชำระเงิน:</b> ' + paymentInfo + '</div>' : '')
    + (notes ? '<div class="box"><b>หมายเหตุ:</b> ' + notes + '</div>' : '')
    + '</body></html>';

  var pdfBlob = Utilities.newBlob(html, 'text/html', docId + '.html').getAs('application/pdf');
  pdfBlob.setName(docId + '.pdf');

  var rootFolder = getAppDriveRootFolder_();
  var pdfFolder = getOrCreateSubFolder_(rootFolder, 'PDFs');
  var file = pdfFolder.createFile(pdfBlob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var fileId = file.getId();
  return {
    ok: true,
    fileId: fileId,
    shareUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
    downloadUrl: 'https://drive.google.com/uc?export=download&id=' + fileId,
    updatedAt: formatThaiDateTime_(new Date())
  };
}

function recordPaymentRowLocked_(ss, payload) {
  return withScriptLock_(20000, function() {
    var sheet = ss.getSheetByName('Payments');
    if (!sheet) {
      sheet = ss.insertSheet('Payments');
      var hdr = ['Payment_ID','Timestamp','Job_ID','Quotation_ID','Customer_Name','Payment_Type','Payment_Method','Amount','Slip_File_URL','Receipt_PDF_URL','Status','Recorded_By','Note'];
      sheet.getRange(1, 1, 1, hdr.length).setValues([hdr]);
      styleHeaderRow_(sheet, hdr.length);
    }
    var p = (payload && payload.payment) || {};
    var row = [
      String(p.id || ''),
      String(p.timestamp || formatThaiDateTime_(new Date())),
      String(p.jobId || ''),
      String(p.quotationId || ''),
      String(p.customerName || ''),
      String(p.paymentType || 'DEPOSIT'),
      String(p.paymentMethod || 'TRANSFER'),
      String(Number(p.amount) || 0),
      String(p.slipFileUrl || ''),
      String(p.receiptPdfUrl || ''),
      String(p.status || 'POSTED'),
      String(p.recordedBy || ''),
      String(p.note || '')
    ];
    var nextRow = Math.max(2, sheet.getLastRow() + 1);
    var r = sheet.getRange(nextRow, 1, 1, row.length);
    r.setNumberFormat('@');
    r.setValues([row]);
    SpreadsheetApp.flush();
    return { ok: true, paymentId: p.id, row: nextRow };
  });
}

function recordExpenseRowLocked_(ss, payload) {
  return withScriptLock_(20000, function() {
    var sheet = ss.getSheetByName('Job_Expenses');
    if (!sheet) {
      sheet = ss.insertSheet('Job_Expenses');
      var hdr = ['Expense_ID','Timestamp','Job_ID','Category','Description','Amount','Receipt_URL','Status','Recorded_By'];
      sheet.getRange(1, 1, 1, hdr.length).setValues([hdr]);
      styleHeaderRow_(sheet, hdr.length);
    }
    var ex = (payload && payload.expense) || {};
    var row = [
      String(ex.id || ''),
      String(ex.timestamp || formatThaiDateTime_(new Date())),
      String(ex.jobId || ''),
      String(ex.category || 'OTHER'),
      String(ex.description || ''),
      String(Number(ex.amount) || 0),
      String(ex.receiptUrl || ''),
      String(ex.status || 'ACTIVE'),
      String(ex.recordedBy || '')
    ];
    var nextRow = Math.max(2, sheet.getLastRow() + 1);
    var r = sheet.getRange(nextRow, 1, 1, row.length);
    r.setNumberFormat('@');
    r.setValues([row]);
    SpreadsheetApp.flush();
    return { ok: true, expenseId: ex.id, row: nextRow };
  });
}

/**
 * ============================================================================
 * 6) Utility Helpers (Date Parsing, Sheet Read/Write, Formatting)
 * ============================================================================
 */

function parseThaiDateTime_(text) {
  if (!text) return null;
  var trimmed = String(text).trim();
  var m = trimmed.match(/^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})(?:,?\\s+(\\d{1,2}):(\\d{1,2})(?::(\\d{1,2}))?)?/);
  if (m) {
    var d = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var y = parseInt(m[3], 10);
    if (y >= 2400) y -= 543;
    var h = m[4] ? parseInt(m[4], 10) : 0;
    var min = m[5] ? parseInt(m[5], 10) : 0;
    var s = m[6] ? parseInt(m[6], 10) : 0;
    var parsed = new Date(y, mo - 1, d, h, min, s);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  var fallback = new Date(trimmed);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function formatThaiDateTime_(dateObj) {
  return Utilities.formatDate(dateObj || new Date(), 'Asia/Bangkok', 'dd/MM/yyyy HH:mm:ss');
}

function formatNumber_(num) {
  var n = Number(num) || 0;
  var parts = n.toFixed(2).split('.');
  parts[0] = parts[0].replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
  return parts.join('.');
}

function readSheetRows_(ss, name) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) return [];
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow === 0 || lastCol === 0) return [];
  return sheet.getRange(1, 1, lastRow, lastCol).getDisplayValues();
}

function writeSheetRows_(ss, tabName, rows, options) {
  var allowForce = Boolean(options && options.allowForce === true);
  var guard = isAntiOverwriteBlocked_(ss, tabName, rows, allowForce);
  if (guard.blocked) {
    throw new Error(guard.error || 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น');
  }

  var sheet = ss.getSheetByName(tabName);
  var isNewSheet = false;
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    isNewSheet = true;
  }

  var maxCols = 1;
  for (var r = 0; r < rows.length; r++) {
    if (Array.isArray(rows[r]) && rows[r].length > maxCols) {
      maxCols = rows[r].length;
    }
  }

  var normalized = rows.map(function(row) {
    var arr = Array.isArray(row)
      ? row.map(function(cell) { return cell === null || cell === undefined ? '' : String(cell); })
      : [String(row)];
    while (arr.length < maxCols) arr.push('');
    return arr;
  });

  sheet.clearContents();
  var range = sheet.getRange(1, 1, normalized.length, maxCols);
  range.setNumberFormat('@');
  range.setValues(normalized);

  if (isNewSheet || sheet.getFrozenRows() === 0) {
    styleHeaderRow_(sheet, maxCols);
  }
}

function styleHeaderRow_(sheet, colCount) {
  var headerRange = sheet.getRange(1, 1, 1, colCount);
  headerRange.setFontWeight('bold');
  headerRange.setBackground('#0B3D91');
  headerRange.setFontColor('#FFFFFF');
  sheet.setFrozenRows(1);
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
`;
