import {
  AddonSourceModule,
  AddonSyncPayload,
  DeepLinkLaunchContext,
} from '../types/addonBridge';
import {
  StorageAdapter,
  bindStandalonePayloadToJob,
  buildAddonDeepLink,
  buildIdempotencyKey,
  buildReturnToStaffUrl,
  createFieldDiagPayload,
  createObd2Payload,
  decodePayloadFromUrl,
  enqueueStandaloneAddonPayload,
  loadStandaloneAddonQueue,
  markStandaloneRecordLinked,
  parseAddonLaunchParams,
} from './addonBridge';
import {
  DEFAULT_STAFF_TENANT_ID,
  StaffLiveDemoState,
  StaffWorkOrder,
  WorkOrderClosingReport,
  advanceWorkOrderStatus,
  applyAddonSyncPayloadToStaffState,
  closeWorkOrderWithSignOff,
  createInitialStaffDemoState,
  createWorkOrder,
} from './staffLiveDemoLogic';

export type Phase1ScenarioId = 'building_hvac' | 'automotive_obd2';

export interface E2EStepResult {
  stepNo: number;
  code: string;
  title: string;
  actor: string;
  status: 'PASS' | 'FAIL';
  assertionSummary: string;
  evidence: Record<string, string | number | boolean>;
}

export interface E2EIntegrityAudit {
  singleJobHistoryComplete: boolean;
  uniqueAddonEventsCount: number;
  expectedAddonEventsCount: number;
  duplicateLogsCount: number;
  duplicatePartsCount: number;
  hasLinkedAddonResult: boolean;
  hasStandaloneLateBoundResult: boolean;
  standaloneOriginPreserved: boolean;
  idempotencyDuplicateBlocked: boolean;
  crossTenantBlocked: boolean;
  hasClosingSignOffReport: boolean;
  duplicateClosingBlocked: boolean;
}

export interface UatChecklistItem {
  id: string;
  group: 'WORK_ORDER_DEEPLINK' | 'RETURN_SYNC_IDEMPOTENCY' | 'STANDALONE_LATE_BIND' | 'CLOSE_AND_AUDIT';
  groupLabel: string;
  screenTarget: string;
  checkTitle: string;
  expectedOutcome: string;
  autoVerifiedByStep: number;
}

export interface E2EMockRunReport {
  scenarioId: Phase1ScenarioId;
  scenarioTitle: string;
  scenarioSubtitle: string;
  tenantId: string;
  jobId: string;
  primaryAddonModule: AddonSourceModule;
  standaloneAddonModule: AddonSourceModule;
  ranAt: string;
  allPassed: boolean;
  passedCount: number;
  totalCount: number;
  steps: E2EStepResult[];
  integrityAudit: E2EIntegrityAudit;
  finalState: StaffLiveDemoState;
  finalWorkOrder: StaffWorkOrder | null;
  closingReport: WorkOrderClosingReport | null;
  deepLinkPreview: string;
  linkedLaunchContext: DeepLinkLaunchContext | null;
  standalonePayload: AddonSyncPayload | null;
  uatChecklist: UatChecklistItem[];
}

export const PHASE1_SCENARIO_CATALOG: Array<{
  id: Phase1ScenarioId;
  title: string;
  subtitle: string;
  primaryModule: AddonSourceModule;
  standaloneModule: AddonSourceModule;
}> = [
  {
    id: 'building_hvac',
    title: 'เคสหน้างานอาคาร (HVAC + Standalone OBD2)',
    subtitle:
      'รับใบงานแอร์ห้องประชุม → เปิดวิเคราะห์หน้างานพร้อม job_id → ซิงก์ผลกลับ (กันซ้ำ) → ผูกเคส Standalone ภายหลัง → ปิดงานพร้อมลายเซ็น',
    primaryModule: 'field_diag',
    standaloneModule: 'obd2',
  },
  {
    id: 'automotive_obd2',
    title: 'เคสศูนย์บริการรถ (OBD2 + Standalone หน้างาน)',
    subtitle:
      'รับใบงานซ่อมรถหัวฉีด → เปิดสแกน OBD2 พร้อม job_id → ซิงก์รหัส DTC กลับ (กันซ้ำ) → ผูกผลวิเคราะห์หน้างาน Standalone → ปิดงานพร้อมลายเซ็น',
    primaryModule: 'obd2',
    standaloneModule: 'field_diag',
  },
];

export const PHASE1_UAT_CHECKLIST_TEMPLATE: UatChecklistItem[] = [
  {
    id: 'uat-01',
    group: 'WORK_ORDER_DEEPLINK',
    groupLabel: '1. รับใบงาน & Deep Link',
    screenTarget: 'staff-main › ใบงานซ่อม',
    checkTitle: 'เปิดใบงานใหม่และกด "รับงาน" เปลี่ยนสถานะเป็นกำลังดำเนินการ',
    expectedOutcome: 'ได้เลข job_id รันอัตโนมัติ มี tenant_id และบันทึกเวลาผู้รับงานในประวัติ',
    autoVerifiedByStep: 1,
  },
  {
    id: 'uat-02',
    group: 'WORK_ORDER_DEEPLINK',
    groupLabel: '1. รับใบงาน & Deep Link',
    screenTarget: 'staff-main › การ์ดใบงาน › ปุ่มโมดูลเสริม',
    checkTitle: 'กดเปิดโมดูลวิเคราะห์หน้างาน / OBD2 พร้อมส่ง job_id และอาการเบื้องต้น',
    expectedOutcome: 'โมดูลปลายทางแสดงแถบ Linked Mode ระบุเลข job_id และหมวดงานตรงกับใบงานเดิม',
    autoVerifiedByStep: 2,
  },
  {
    id: 'uat-03',
    group: 'RETURN_SYNC_IDEMPOTENCY',
    groupLabel: '2. ส่งผลกลับ & กันข้อมูลซ้ำ',
    screenTarget: 'Add-on Module › ปุ่มส่งผลกลับเข้าใบงาน',
    checkTitle: 'ส่งผลตรวจ (สาเหตุ/รหัส DTC/จุดเช็ก/อะไหล่แนะนำ) กลับเข้า staff-main',
    expectedOutcome: 'ผลตรวจแนบในใบงานเดิมทันที รายการอะไหล่แนะนำรวมเข้าเช็กลิสต์โดยไม่ต้องพิมพ์ซ้ำ',
    autoVerifiedByStep: 3,
  },
  {
    id: 'uat-04',
    group: 'RETURN_SYNC_IDEMPOTENCY',
    groupLabel: '2. ส่งผลกลับ & กันข้อมูลซ้ำ',
    screenTarget: 'staff-main › แผงซิงก์ผล / นำเข้าซ้ำ',
    checkTitle: 'กดส่งผลเดิมซ้ำอีกครั้งเพื่อตรวจ Idempotency และทดสอบข้าม tenant_id',
    expectedOutcome: 'ระบบแจ้งข้ามข้อมูลซ้ำ (DUPLICATE_IGNORED) ไม่มี Log ซ้อน และปฏิเสธข้อมูลข้ามองค์กร',
    autoVerifiedByStep: 3,
  },
  {
    id: 'uat-05',
    group: 'STANDALONE_LATE_BIND',
    groupLabel: '3. โหมด Standalone & ผูกภายหลัง',
    screenTarget: 'Add-on Module (Standalone) › บันทึกเคส Standalone',
    checkTitle: 'ใช้งานโมดูลแบบไม่มี job_id (ออฟไลน์/ฉุกเฉิน) และเก็บลงคิวเครื่อง',
    expectedOutcome: 'บันทึกสำเร็จด้วย mode="standalone", job_id=null และป้องกันไม่ให้แทรกใบงานก่อนผูก',
    autoVerifiedByStep: 4,
  },
  {
    id: 'uat-06',
    group: 'STANDALONE_LATE_BIND',
    groupLabel: '3. โหมด Standalone & ผูกภายหลัง',
    screenTarget: 'staff-main › แผงซิงก์ผล / ผูก Standalone',
    checkTitle: 'เลือกเคส Standalone จากคิวแล้วกดผูกเข้ากับ job_id ใบงานหลัก',
    expectedOutcome: 'ผลตรวจถูกแนบเข้าใบงาน พร้อมเก็บรหัส standalone_origin_event_id และเปลี่ยนคิวเป็น LINKED',
    autoVerifiedByStep: 4,
  },
  {
    id: 'uat-07',
    group: 'CLOSE_AND_AUDIT',
    groupLabel: '4. ปิดงานพร้อมลายเซ็น & ประวัติเดียวครบถ้วน',
    screenTarget: 'staff-main › รายละเอียดใบงาน › ปิดงานพร้อมลายเซ็น',
    checkTitle: 'กรอกชื่อช่าง ชื่อผู้ตรวจรับ/ลูกค้า สรุปงาน และกดปิดงานพร้อมออกรายงาน',
    expectedOutcome: 'สถานะเป็น "ดำเนินการเสร็จสิ้น" แสดงเลขรายงาน RPT-xxx และรหัสลายเซ็น SIG-xxx',
    autoVerifiedByStep: 5,
  },
  {
    id: 'uat-08',
    group: 'CLOSE_AND_AUDIT',
    groupLabel: '4. ปิดงานพร้อมลายเซ็น & ประวัติเดียวครบถ้วน',
    screenTarget: 'staff-main › ไทม์ไลน์ประวัติใบงานเดียว',
    checkTitle: 'ตรวจประวัติใบงานเดียวตั้งแต่เปิดงาน → รับงาน → ผล Linked → ผล Standalone → ปิดงาน',
    expectedOutcome: 'ข้อมูลทุกขั้นครบในใบงานเดียว ไม่มีรายการซ้ำซ้อน และไม่สามารถปิดงานซ้ำได้',
    autoVerifiedByStep: 5,
  },
];

function createIsolatedMemoryStorage(): StorageAdapter {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

/**
 * Executes a deterministic, full end-to-end Phase 1 QA & Integration flow
 * across staff-main, Deep Links, Linked Return Sync, Idempotency/Tenant guards,
 * Standalone offline queue + late binding, and Sign-Off Closing Report.
 */
export function runPhase1EndToEndMockFlow(options?: {
  scenarioId?: Phase1ScenarioId;
  baseState?: StaffLiveDemoState;
  staffBaseUrl?: string;
  addonBaseUrl?: string;
}): E2EMockRunReport {
  const scenarioId: Phase1ScenarioId = options?.scenarioId ?? 'building_hvac';
  const scenarioMeta =
    PHASE1_SCENARIO_CATALOG.find((item) => item.id === scenarioId) ??
    PHASE1_SCENARIO_CATALOG[0];

  const staffBaseUrl = options?.staffBaseUrl ?? 'https://staff.galaxy-ops.example.com/app';
  const addonBaseUrl = options?.addonBaseUrl ?? 'https://addons.galaxy-ops.example.com/module';
  const allowedStaffOrigins = [new URL(staffBaseUrl).origin];
  const allowedAddonOrigins = [new URL(addonBaseUrl).origin];

  const memoryQueueStorage = createIsolatedMemoryStorage();
  const steps: E2EStepResult[] = [];

  let state: StaffLiveDemoState = options?.baseState
    ? structuredClone(options.baseState)
    : createInitialStaffDemoState();
  const tenantId = state.tenantId || DEFAULT_STAFF_TENANT_ID;

  // --------------------------------------------------------------------------
  // STEP 1: Create & Accept Work Order in staff-main
  // --------------------------------------------------------------------------
  const isAuto = scenarioId === 'automotive_obd2';
  const technicianName = isAuto ? 'ช่างสมชาย ใจดี' : 'ช่างณัฐพล แสงทอง';
  const assigneeId = isAuto ? 'emp-01' : 'emp-02';
  const customerName = isAuto ? 'คุณธนกร (เจ้าของรถ PCX 160)' : 'คุณพิมพ์ชนก (ผู้จัดการอาคาร A)';

  const orderInput = isAuto
    ? {
        title: 'Honda PCX 160 ไฟ MIL กระพริบ เร่งสะดุดช่วงรอบกลาง',
        location: 'ศูนย์บริการช่องซ่อม 2 · ทะเบียน 4กข-8824',
        system: 'ซ่อมบำรุงอาคาร' as const,
        priority: 'ด่วนมาก' as const,
        assigneeId,
        reportedBy: customerName,
      }
    : {
        title: 'แอร์ Split Type ห้องประชุม 504 คอมเพรสเซอร์ตัดบ่อย มีลมร้อน',
        location: 'อาคาร A ชั้น 5 · ห้องประชุม 504 (FCU-504)',
        system: 'ระบบแอร์' as const,
        priority: 'ด่วนมาก' as const,
        assigneeId,
        reportedBy: customerName,
      };

  state = createWorkOrder(state, orderInput);
  const createdOrder = state.workOrders[0];
  const jobId = createdOrder?.id ?? '';

  state = advanceWorkOrderStatus(
    state,
    jobId,
    technicianName,
    `${technicianName} รับใบงานและเตรียมเปิดเครื่องมือตรวจหน้างานพร้อมรหัส ${jobId}`
  );
  const acceptedOrder = state.workOrders.find((w) => w.id === jobId);
  const step1Pass = Boolean(
    acceptedOrder &&
      acceptedOrder.status === 'กำลังดำเนินการ' &&
      acceptedOrder.logs.length === 2 &&
      tenantId.length > 0
  );

  steps.push({
    stepNo: 1,
    code: 'STEP-01-ACCEPT-JOB',
    title: 'ช่างเปิดและรับใบงานใน staff-main',
    actor: technicianName,
    status: step1Pass ? 'PASS' : 'FAIL',
    assertionSummary: step1Pass
      ? `สร้างใบงาน ${jobId} ภายใต้ ${tenantId} และเปลี่ยนสถานะเป็น "กำลังดำเนินการ" เรียบร้อย`
      : 'ไม่สามารถสร้างหรือรับใบงานใน staff-main ได้',
    evidence: {
      tenant_id: tenantId,
      job_id: jobId,
      status: acceptedOrder?.status ?? 'UNKNOWN',
      asset_location: acceptedOrder?.location ?? '-',
      logs_count: acceptedOrder?.logs.length ?? 0,
    },
  });

  // --------------------------------------------------------------------------
  // STEP 2: Launch Field Add-on via Deep Link (passing job_id + work context)
  // --------------------------------------------------------------------------
  const primaryModule: AddonSourceModule = scenarioMeta.primaryModule;
  const deepLinkRes = buildAddonDeepLink({
    targetBaseUrl: `${addonBaseUrl}/${primaryModule}`,
    sourceModule: primaryModule,
    context: {
      tenant_id: tenantId,
      job_id: jobId,
      work_category: acceptedOrder?.system ?? orderInput.system,
      asset_type: isAuto ? 'รถจักรยานยนต์หัวฉีด PGM-FI' : 'เครื่องปรับอากาศ Split Type',
      initial_symptom: orderInput.title,
      asset_label: isAuto ? 'Honda PCX 160 (4กข-8824)' : 'FCU-504 ห้องประชุม',
      location: orderInput.location,
    },
    returnUrl: staffBaseUrl,
    allowedTargetOrigins: allowedAddonOrigins,
    allowedReturnOrigins: allowedStaffOrigins,
  });

  let parsedLaunch: DeepLinkLaunchContext | null = null;
  if (deepLinkRes.ok && deepLinkRes.value) {
    const u = new URL(deepLinkRes.value);
    parsedLaunch = parseAddonLaunchParams(u.search, primaryModule, {
      defaultTenantId: tenantId,
      allowedReturnOrigins: allowedStaffOrigins,
    });
  }

  const step2Pass = Boolean(
    deepLinkRes.ok &&
      parsedLaunch &&
      parsedLaunch.mode === 'linked' &&
      parsedLaunch.source_module === primaryModule &&
      parsedLaunch.context.job_id === jobId &&
      parsedLaunch.context.tenant_id === tenantId &&
      parsedLaunch.return_url === staffBaseUrl
  );

  steps.push({
    stepNo: 2,
    code: 'STEP-02-DEEP-LINK',
    title: `เปิดโมดูล ${primaryModule === 'obd2' ? 'OBD2 / ECU' : 'วิเคราะห์หน้างาน'} พร้อมส่ง job_id`,
    actor: technicianName,
    status: step2Pass ? 'PASS' : 'FAIL',
    assertionSummary: step2Pass
      ? `Deep Link ส่งบริบท job_id=${jobId} และ return_url ครบถ้วน โมดูลปลายทางเข้าสู่ Linked Mode อัตโนมัติ`
      : `สร้างหรืออ่าน Deep Link ไม่สำเร็จ (${deepLinkRes.error ?? 'unknown'})`,
    evidence: {
      source_module: primaryModule,
      parsed_mode: parsedLaunch?.mode ?? 'NONE',
      parsed_job_id: parsedLaunch?.context.job_id ?? 'NONE',
      return_url_verified: parsedLaunch?.return_url === staffBaseUrl,
      deep_link_length: deepLinkRes.value?.length ?? 0,
    },
  });

  // --------------------------------------------------------------------------
  // STEP 3: Return Diagnostic Result to staff-main + Idempotency + Tenant Guard
  // --------------------------------------------------------------------------
  const linkedIdempotencyKey = buildIdempotencyKey({
    tenant_id: tenantId,
    job_id: jobId,
    source_module: primaryModule,
    fingerprint: `qa-phase1-${scenarioId}`,
  });

  const linkedPayloadRes =
    primaryModule === 'obd2'
      ? createObd2Payload({
          mode: 'linked',
          idempotencyKey: linkedIdempotencyKey,
          context: parsedLaunch?.context ?? {
            tenant_id: tenantId,
            job_id: jobId,
            work_category: orderInput.system,
            asset_type: 'รถจักรยานยนต์หัวฉีด PGM-FI',
            initial_symptom: orderInput.title,
          },
          result: {
            protocol: 'ISO 14230-4 KWP / Honda DLC',
            vehicle_label: 'Honda PCX 160 (4กข-8824)',
            dtc_codes: [
              {
                code: 'P0122',
                mil_blink: '8 ครั้งสั้น',
                description: 'TPS Sensor Voltage Low',
                severity: 'HIGH',
              },
            ],
            key_metrics: [
              { label: 'Battery', value: '12.6', unit: 'V', status: 'NORMAL' },
              { label: 'TPS Signal', value: '0.18', unit: 'V', status: 'FAULT' },
              { label: 'ECT Temp', value: '86', unit: '°C', status: 'NORMAL' },
            ],
            inspection_notes: 'พบแรงดัน TPS ต่ำกว่าเกณฑ์มาตรฐานขณะเดินเบาและเร่งเครื่อง',
            recommended_parts: [
              { part_code: 'TPS-PCX160', part_name: 'เซ็นเซอร์เรือนลิ้นเร่ง TPS แท้', quantity: 1 },
            ],
            recommended_checkpoints: [
              'ตรวจปลั๊กและสายไฟ 5V จากกล่อง ECM',
              'รีเซ็ตค่ามุมลิ้นเร่งหลังเปลี่ยนอะไหล่',
            ],
          },
        })
      : createFieldDiagPayload({
          mode: 'linked',
          idempotencyKey: linkedIdempotencyKey,
          context: parsedLaunch?.context ?? {
            tenant_id: tenantId,
            job_id: jobId,
            work_category: orderInput.system,
            asset_type: 'เครื่องปรับอากาศ Split Type',
            initial_symptom: orderInput.title,
          },
          result: {
            preliminary_cause: 'Capacitor คอยล์ร้อนเสื่อมค่า (วัดได้ 18uF จากสเปก 35uF) ทำให้คอมเพรสเซอร์โอเวอร์โหลดตัด',
            next_checkpoints: [
              'ตรวจวัดค่าไมโครฟารัดของ Capacitor คอยล์ร้อน',
              'วัดกระแสคอมเพรสเซอร์ขณะเดินเครื่องเต็มโหลด',
              'ตรวจอุณหภูมิลมออกหน้ากากหลังเปลี่ยนอะไหล่',
            ],
            recommended_parts: [
              { part_code: 'SP-AC-008', part_name: 'Capacitor คอยล์ร้อนแอร์ 35uF 450V', quantity: 1 },
            ],
            recommended_checklist: [
              'ตัดเบรกเกอร์และคายประจุก่อนถอดสาย',
              'ทดสอบเดินเครื่องต่อเนื่อง 15 นาที',
            ],
            media_urls: ['https://cdn.galaxy-ops.example.com/qa/fcu-504-cap.jpg'],
            technician_notes: 'ลูกค้าแจ้งอาการตัดทุก 10 นาที ตรวจคอยล์ร้อนพบกระแสพุ่ง 12.4A',
            severity: 'HIGH',
          },
        });

  let decodedLinkedPayload: AddonSyncPayload | null = null;
  let returnUrlUsedClipboard = false;
  if (linkedPayloadRes.ok && linkedPayloadRes.value) {
    const returnUrlRes = buildReturnToStaffUrl(
      staffBaseUrl,
      linkedPayloadRes.value,
      allowedStaffOrigins
    );
    if (returnUrlRes.ok && returnUrlRes.value) {
      returnUrlUsedClipboard = returnUrlRes.value.useClipboardFallback;
      const encoded = new URL(returnUrlRes.value.url).searchParams.get('addon_sync');
      if (encoded) {
        const decodedRes = decodePayloadFromUrl(encoded);
        if (decodedRes.ok && decodedRes.value) {
          decodedLinkedPayload = decodedRes.value;
        }
      }
    }
  }

  const applyFirstRes = decodedLinkedPayload
    ? applyAddonSyncPayloadToStaffState(state, decodedLinkedPayload, technicianName)
    : null;
  if (applyFirstRes?.ok) {
    state = applyFirstRes.state;
  }

  const logsAfterFirstSync = state.workOrders.find((w) => w.id === jobId)?.logs.length ?? 0;

  // Replay exact same payload to verify Idempotency Check
  const replayRes = decodedLinkedPayload
    ? applyAddonSyncPayloadToStaffState(state, decodedLinkedPayload, technicianName)
    : null;
  const logsAfterReplay = state.workOrders.find((w) => w.id === jobId)?.logs.length ?? 0;
  const idempotencyBlocked = Boolean(
    replayRes?.ok &&
      replayRes.status === 'DUPLICATE_IGNORED' &&
      logsAfterReplay === logsAfterFirstSync
  );

  // Test Cross-Tenant isolation guard
  const foreignPayloadRes = createFieldDiagPayload({
    mode: 'linked',
    context: {
      tenant_id: 'tenant-unauthorized-external',
      job_id: jobId,
      work_category: orderInput.system,
      asset_type: 'Unknown',
      initial_symptom: 'Cross-tenant test',
    },
    result: {
      preliminary_cause: 'Unauthorized injection attempt',
      next_checkpoints: [],
      recommended_parts: [],
      recommended_checklist: [],
      media_urls: [],
      technician_notes: '',
    },
  });
  const crossTenantRes =
    foreignPayloadRes.ok && foreignPayloadRes.value
      ? applyAddonSyncPayloadToStaffState(state, foreignPayloadRes.value, 'External')
      : null;
  const crossTenantBlocked = Boolean(
    crossTenantRes && !crossTenantRes.ok && crossTenantRes.status === 'REJECTED'
  );

  const step3Pass = Boolean(
    applyFirstRes?.ok &&
      applyFirstRes.status === 'APPLIED' &&
      idempotencyBlocked &&
      crossTenantBlocked
  );

  steps.push({
    stepNo: 3,
    code: 'STEP-03-RETURN-SYNC',
    title: 'ส่งผลตรวจกลับเข้าใบงานเดิม + ทดสอบกันข้อมูลซ้ำ & ข้ามองค์กร',
    actor: technicianName,
    status: step3Pass ? 'PASS' : 'FAIL',
    assertionSummary: step3Pass
      ? 'แนบผลตรวจเข้าใบงานเดิมสำเร็จ ส่งซ้ำถูกข้ามอัตโนมัติ (DUPLICATE_IGNORED) และกันข้อมูลข้ามองค์กรได้'
      : 'การซิงก์ผลตรวจกลับหรือระบบกันซ้ำ/ข้ามองค์กรไม่ผ่านเกณฑ์',
    evidence: {
      first_apply_status: applyFirstRes?.status ?? 'FAILED',
      replay_status: replayRes?.status ?? 'FAILED',
      cross_tenant_status: crossTenantRes?.status ?? 'FAILED',
      event_id: decodedLinkedPayload?.meta.event_id ?? '-',
      idempotency_key: decodedLinkedPayload?.meta.idempotency_key ?? '-',
      clipboard_fallback: returnUrlUsedClipboard,
    },
  });

  // --------------------------------------------------------------------------
  // STEP 4: Standalone Mode offline record -> Late Binding to job_id
  // --------------------------------------------------------------------------
  const standaloneModule: AddonSourceModule = scenarioMeta.standaloneModule;
  const standaloneCreatedRes =
    standaloneModule === 'obd2'
      ? createObd2Payload({
          mode: 'standalone',
          context: {
            tenant_id: tenantId,
            job_id: null,
            work_category: 'ตรวจวัดอุปกรณ์เสริม (Standalone)',
            asset_type: 'ชุดควบคุม/พัดลมคอยล์ร้อนอินเวอร์เตอร์',
            initial_symptom: 'บันทึกค่ากระแสและโค้ดเช็กภาคสนามแบบออฟไลน์ก่อนผูกใบงาน',
          },
          result: {
            protocol: 'Standalone Field Logger',
            vehicle_label: 'FCU-504 Inverter Outdoor Unit',
            dtc_codes: [
              {
                code: 'E5-OL',
                description: 'Compressor Overload Protection Triggered',
                severity: 'MEDIUM',
              },
            ],
            key_metrics: [
              { label: 'Running Amp', value: '5.8', unit: 'A', status: 'NORMAL' },
              { label: 'Supply Volt', value: '226', unit: 'V', status: 'NORMAL' },
            ],
            inspection_notes: 'บันทึกผลตรวจภาคสนามแบบ Standalone แล้วนำกลับมาผูกเข้ากับใบงานภายหลัง',
            recommended_parts: [
              { part_code: 'SP-AC-014', part_name: 'น้ำยาแอร์ R32 ตรวจเช็กแรงดันเติมเสริม', quantity: 1 },
            ],
            recommended_checkpoints: ['ตรวจความแน่นขั้วสายไฟคอมเพรสเซอร์'],
          },
        })
      : createFieldDiagPayload({
          mode: 'standalone',
          context: {
            tenant_id: tenantId,
            job_id: null,
            work_category: 'วิเคราะห์อาการหน้างาน (Standalone)',
            asset_type: 'ชุดปลั๊กและสายไฟเรือนลิ้นเร่ง',
            initial_symptom: 'ตรวจพบรอยคราบออกไซด์ที่ขั้วปลั๊กระหว่างตรวจนอกสถานที่ (ไม่มี job_id)',
          },
          result: {
            preliminary_cause: 'ขั้วปลั๊กเซ็นเซอร์มีคราบออกไซด์ทำให้สัญญาณแรงดันตกเป็นช่วงๆ',
            next_checkpoints: ['ฉีดสเปรย์ล้างหน้าสัมผัสไฟฟ้า', 'ตรวจยางซีลกันน้ำที่ปลั๊ก'],
            recommended_parts: [
              { part_code: 'CON-CLEAN-01', part_name: 'สเปรย์ล้างหน้าสัมผัส Contact Cleaner', quantity: 1 },
            ],
            recommended_checklist: ['ทดสอบขยับสายไฟขณะติดเครื่องเดินเบา'],
            media_urls: ['https://cdn.galaxy-ops.example.com/qa/tps-connector.jpg'],
            technician_notes: 'เคสบันทึก Standalone ออฟไลน์แล้วค่อยผูกเข้าใบงานหลักที่ศูนย์',
            severity: 'MEDIUM',
          },
        });

  const standalonePayload = standaloneCreatedRes.ok ? standaloneCreatedRes.value ?? null : null;

  // Enqueue into offline standalone queue + verify direct unbound apply returns PENDING_BIND
  const enqRes = standalonePayload
    ? enqueueStandaloneAddonPayload(standalonePayload, memoryQueueStorage)
    : null;
  const unboundApplyRes = standalonePayload
    ? applyAddonSyncPayloadToStaffState(state, standalonePayload, technicianName)
    : null;

  // Late bind to job_id and sync into staff-main
  const boundRes = standalonePayload
    ? bindStandalonePayloadToJob(standalonePayload, { tenant_id: tenantId, job_id: jobId })
    : null;
  const boundApplyRes =
    boundRes?.ok && boundRes.value
      ? applyAddonSyncPayloadToStaffState(state, boundRes.value, technicianName)
      : null;

  if (boundApplyRes?.ok) {
    state = boundApplyRes.state;
  }

  const queueAfterMark =
    standalonePayload && boundApplyRes?.ok
      ? markStandaloneRecordLinked(standalonePayload.meta.event_id, jobId, memoryQueueStorage)
      : loadStandaloneAddonQueue(memoryQueueStorage);

  // Confirm late-bound replay is also idempotent
  const boundReplayRes =
    boundRes?.ok && boundRes.value
      ? applyAddonSyncPayloadToStaffState(state, boundRes.value, technicianName)
      : null;

  const standaloneOriginPreserved = Boolean(
    standalonePayload &&
      boundRes?.value?.meta.standalone_origin_event_id === standalonePayload.meta.event_id
  );

  const step4Pass = Boolean(
    enqRes?.ok &&
      !enqRes.value?.duplicate &&
      unboundApplyRes &&
      !unboundApplyRes.ok &&
      unboundApplyRes.status === 'PENDING_BIND' &&
      boundRes?.ok &&
      standaloneOriginPreserved &&
      boundApplyRes?.ok &&
      boundApplyRes.status === 'APPLIED' &&
      boundReplayRes?.status === 'DUPLICATE_IGNORED' &&
      queueAfterMark[0]?.status === 'LINKED' &&
      queueAfterMark[0]?.linked_job_id === jobId
  );

  steps.push({
    stepNo: 4,
    code: 'STEP-04-STANDALONE-LATE-BIND',
    title: 'จำลอง Standalone Mode ออฟไลน์แล้วผูกเข้ากับ job_id ภายหลัง',
    actor: technicianName,
    status: step4Pass ? 'PASS' : 'FAIL',
    assertionSummary: step4Pass
      ? `บันทึกคิวออฟไลน์ (job_id=null) → กันแทรกก่อนผูก (PENDING_BIND) → ผูกเข้า ${jobId} สำเร็จพร้อมเก็บ origin event ID`
      : 'โฟลว์ Standalone Mode หรือการผูกเข้าใบงานภายหลังไม่ผ่านเกณฑ์',
    evidence: {
      standalone_module: standaloneModule,
      unbound_guard_status: unboundApplyRes?.status ?? 'FAILED',
      late_bind_status: boundApplyRes?.status ?? 'FAILED',
      late_bind_replay_status: boundReplayRes?.status ?? 'FAILED',
      origin_event_id: standalonePayload?.meta.event_id ?? '-',
      queue_status_after_bind: queueAfterMark[0]?.status ?? 'UNKNOWN',
    },
  });

  // --------------------------------------------------------------------------
  // STEP 5: Close Work Order with Sign-Off Report + Audit Integrity Check
  // --------------------------------------------------------------------------
  const closeRes = closeWorkOrderWithSignOff(state, {
    orderId: jobId,
    signedByTechnician: technicianName,
    signedByCustomer: customerName,
    closingSummary: isAuto
      ? 'เปลี่ยนเซ็นเซอร์ TPS ล้างขั้วปลั๊ก รีเซ็ตกล่อง ECM และทดสอบวิ่งจริงแล้ว ไฟ MIL ดับปกติ'
      : 'เปลี่ยน Capacitor คอยล์ร้อน 35uF ตรวจวัดกระแสและแรงดันน้ำยา ทดสอบความเย็น 15 นาที ปกติ',
  });
  if (closeRes.ok) {
    state = closeRes.state;
  }

  // Attempting to close again must be blocked
  const duplicateCloseRes = closeWorkOrderWithSignOff(state, {
    orderId: jobId,
    signedByTechnician: technicianName,
    signedByCustomer: customerName,
    closingSummary: 'ทดสอบปิดงานซ้ำ',
  });

  const finalOrder = state.workOrders.find((w) => w.id === jobId) ?? null;
  const addonResults = finalOrder?.addonResults ?? [];
  const uniqueEventIds = new Set(addonResults.map((a) => a.meta.event_id));
  const logIds = (finalOrder?.logs ?? []).map((l) => l.id);
  const duplicateLogsCount = logIds.length - new Set(logIds).size;
  const partsList = finalOrder?.recommendedPartsChecklist ?? [];
  const duplicatePartsCount = partsList.length - new Set(partsList).size;

  const hasLinkedAddonResult = addonResults.some(
    (a) => a.meta.mode === 'linked' && !a.meta.standalone_origin_event_id
  );
  const hasStandaloneLateBoundResult = addonResults.some(
    (a) => a.meta.mode === 'linked' && Boolean(a.meta.standalone_origin_event_id)
  );
  const hasClosingSignOffReport = Boolean(
    finalOrder?.status === 'ดำเนินการเสร็จสิ้น' &&
      finalOrder.closingReport &&
      finalOrder.closingReport.attachedEventIds.length === 2 &&
      finalOrder.closingReport.signedByCustomer === customerName &&
      finalOrder.closingReport.signedByTechnician === technicianName
  );
  const duplicateClosingBlocked = !duplicateCloseRes.ok;

  // Expected timeline logs: 1.เปิดใบงาน 2.รับงาน 3.รับผล Linked 4.รับผล Standalone Late-Bind 5.ปิดงานพร้อมลายเซ็น
  const singleJobHistoryComplete = Boolean(
    finalOrder &&
      finalOrder.logs.length === 5 &&
      duplicateLogsCount === 0 &&
      duplicatePartsCount === 0 &&
      uniqueEventIds.size === 2 &&
      hasLinkedAddonResult &&
      hasStandaloneLateBoundResult &&
      hasClosingSignOffReport
  );

  const step5Pass = singleJobHistoryComplete && duplicateClosingBlocked;

  steps.push({
    stepNo: 5,
    code: 'STEP-05-SIGN-OFF-AUDIT',
    title: 'ปิดงานพร้อมลายเซ็น/รายงาน และตรวจความครบถ้วนในประวัติใบงานเดียว',
    actor: `${technicianName} · ผู้ตรวจรับ: ${customerName}`,
    status: step5Pass ? 'PASS' : 'FAIL',
    assertionSummary: step5Pass
      ? `ปิดงาน ${jobId} ออกรายงาน ${closeRes.report?.reportNo} (${closeRes.report?.signatureCode}) ประวัติครบ 5 ขั้นตอนในใบงานเดียว ไม่พบข้อมูลซ้ำซ้อน`
      : 'การปิดงานพร้อมลายเซ็นหรือการตรวจความสมบูรณ์ของประวัติใบงานไม่ผ่านเกณฑ์',
    evidence: {
      final_status: finalOrder?.status ?? 'UNKNOWN',
      report_no: closeRes.report?.reportNo ?? '-',
      signature_code: closeRes.report?.signatureCode ?? '-',
      timeline_logs_count: finalOrder?.logs.length ?? 0,
      attached_addon_events: uniqueEventIds.size,
      duplicate_logs: duplicateLogsCount,
      duplicate_parts: duplicatePartsCount,
      duplicate_close_blocked: duplicateClosingBlocked,
    },
  });

  const passedCount = steps.filter((s) => s.status === 'PASS').length;

  return {
    scenarioId,
    scenarioTitle: scenarioMeta.title,
    scenarioSubtitle: scenarioMeta.subtitle,
    tenantId,
    jobId,
    primaryAddonModule: primaryModule,
    standaloneAddonModule: standaloneModule,
    ranAt: new Date().toISOString(),
    allPassed: passedCount === steps.length,
    passedCount,
    totalCount: steps.length,
    steps,
    integrityAudit: {
      singleJobHistoryComplete,
      uniqueAddonEventsCount: uniqueEventIds.size,
      expectedAddonEventsCount: 2,
      duplicateLogsCount,
      duplicatePartsCount,
      hasLinkedAddonResult,
      hasStandaloneLateBoundResult,
      standaloneOriginPreserved,
      idempotencyDuplicateBlocked: idempotencyBlocked,
      crossTenantBlocked,
      hasClosingSignOffReport,
      duplicateClosingBlocked,
    },
    finalState: state,
    finalWorkOrder: finalOrder,
    closingReport: closeRes.report ?? null,
    deepLinkPreview: deepLinkRes.value ?? '',
    linkedLaunchContext: parsedLaunch,
    standalonePayload,
    uatChecklist: PHASE1_UAT_CHECKLIST_TEMPLATE,
  };
}

/**
 * Formats an executable UAT & QA sign-off summary text ready to paste into LINE / email
 * when delivering Phase 1 pilot testing to the first customer.
 */
export function formatPhase1UatReportText(
  report: E2EMockRunReport,
  checkedItemIds: string[]
): string {
  const checkedSet = new Set(checkedItemIds);
  const uatDone = report.uatChecklist.filter((item) => checkedSet.has(item.id)).length;
  const lines = [
    `รายงานทดสอบระบบแบบครบวงจร (Phase 1 E2E & UAT)`,
    `เคสทดสอบ: ${report.scenarioTitle}`,
    `องค์กร (tenant_id): ${report.tenantId} | ใบงาน (job_id): ${report.jobId}`,
    `ผลทดสอบอัตโนมัติ (Mock Runner): ${report.passedCount}/${report.totalCount} ขั้นตอน (${report.allPassed ? 'ผ่านครบทั้งหมด' : 'มีรายการต้องแก้ไข'})`,
    `ผลตรวจหน้าจอโดยผู้ทดสอบ (UAT Checklist): ${uatDone}/${report.uatChecklist.length} รายการ`,
    '',
    'สรุปแต่ละขั้นตอน:',
    ...report.steps.map(
      (s) => `  [${s.status}] ขั้นที่ ${s.stepNo}: ${s.title} — ${s.assertionSummary}`
    ),
    '',
    `เลขรายงานปิดงาน: ${report.closingReport?.reportNo ?? '-'} | รหัสลายเซ็น: ${report.closingReport?.signatureCode ?? '-'}`,
    `ตรวจความสมบูรณ์ประวัติใบงานเดียว: Event ไม่ซ้ำ ${report.integrityAudit.uniqueAddonEventsCount}/${report.integrityAudit.expectedAddonEventsCount} · Log ซ้ำ ${report.integrityAudit.duplicateLogsCount} · อะไหล่ซ้ำ ${report.integrityAudit.duplicatePartsCount}`,
  ];
  return lines.join('\n');
}
