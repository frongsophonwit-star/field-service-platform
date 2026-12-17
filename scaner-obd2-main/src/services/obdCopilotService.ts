import type {
  AllowedObdToolName,
  DecodedDtc,
  LivePidReading,
  ObdToolExecutionResult,
  VehicleType,
} from './obdToolExecutor';

export type AiSeverity = 'NORMAL' | 'WARNING' | 'CRITICAL';
export type AiProvider = 'GEMINI' | 'RULE_FALLBACK' | 'OFFLINE_LOCAL';

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface ObdAiResponse {
  ok: boolean;
  provider: AiProvider;
  modelUsed?: string;
  reply_th: string;
  requested_tools: AllowedObdToolName[];
  pid_list: string[];
  severity: AiSeverity;
  recommended_checks: string[];
  requires_clear_dtc_confirmation: boolean;
}

const DEFAULT_WORKER_URL = 'https://obd-ai-worker.frongsophonwit.workers.dev/api/obd-chat';
const REQUEST_TIMEOUT_MS = 18000;

const ALLOWED_TOOLS = new Set<AllowedObdToolName>([
  'scan_dtc_and_freeze_frame',
  'read_live_pids',
  'check_battery_and_charging',
  'check_readiness_monitors',
  'request_clear_dtc',
]);

const ALLOWED_PIDS = new Set<string>([
  '010C', '010D', '0105', '010F', '0111', '010B', '0104', '0106', '0107', '0142',
]);

function getWorkerEndpoint(): string {
  const envUrl = (import.meta as unknown as { env?: { VITE_OBD_AI_WORKER_URL?: string } }).env
    ?.VITE_OBD_AI_WORKER_URL;
  return (envUrl && envUrl.trim()) || DEFAULT_WORKER_URL;
}

function sanitizeResponse(raw: Record<string, unknown>, fallbackProvider: AiProvider): ObdAiResponse {
  const rawTools = Array.isArray(raw.requested_tools) ? raw.requested_tools : [];
  const requested_tools = rawTools.filter(
    (t): t is AllowedObdToolName => typeof t === 'string' && ALLOWED_TOOLS.has(t as AllowedObdToolName)
  );

  const rawPids = Array.isArray(raw.pid_list) ? raw.pid_list : [];
  const pid_list = rawPids
    .map((p) => String(p).trim().toUpperCase())
    .filter((p) => ALLOWED_PIDS.has(p));

  const sev = raw.severity;
  const severity: AiSeverity =
    sev === 'CRITICAL' || sev === 'WARNING' || sev === 'NORMAL' ? sev : 'NORMAL';

  const recommended_checks = Array.isArray(raw.recommended_checks)
    ? raw.recommended_checks.map((s) => String(s).trim()).filter(Boolean).slice(0, 6)
    : [];

  const prov = raw.provider;
  const provider: AiProvider =
    prov === 'GEMINI' || prov === 'RULE_FALLBACK' || prov === 'OFFLINE_LOCAL'
      ? prov
      : fallbackProvider;

  return {
    ok: true,
    provider,
    modelUsed: typeof raw.modelUsed === 'string' ? raw.modelUsed : undefined,
    reply_th:
      typeof raw.reply_th === 'string' && raw.reply_th.trim()
        ? raw.reply_th.trim()
        : 'วิเคราะห์ข้อมูลเรียบร้อย กรุณาตรวจเช็กค่าที่อ่านได้บนหน้าจอครับ',
    requested_tools,
    pid_list,
    severity,
    recommended_checks,
    requires_clear_dtc_confirmation:
      Boolean(raw.requires_clear_dtc_confirmation) || requested_tools.includes('request_clear_dtc'),
  };
}

export function localOfflineFallback(
  message: string,
  vehicleType: VehicleType,
  toolResults: ObdToolExecutionResult[]
): ObdAiResponse {
  const text = message.toLowerCase();
  if (toolResults.length === 0) {
    if (/ลบโค้ด|ลบไฟ|clear|reset/.test(text)) {
      return {
        ok: true,
        provider: 'OFFLINE_LOCAL',
        reply_th: 'รับทราบครับ เพื่อความปลอดภัย กรุณายืนยันการลบไฟเครื่อง (Mode 04) ผ่านปุ่มสีแดงด้านล่างขณะจอดสนิทครับ',
        requested_tools: ['request_clear_dtc'],
        pid_list: [],
        severity: 'WARNING',
        recommended_checks: ['ตรวจให้แน่ใจว่ารถจอดสนิท (0 km/h)', 'จดบันทึกรหัส DTC เดิมก่อนลบ'],
        requires_clear_dtc_confirmation: true,
      };
    }
    if (/แบต|ชาร์จ|ไฟตก|สตาร์|battery|volt/.test(text)) {
      return {
        ok: true,
        provider: 'OFFLINE_LOCAL',
        reply_th: 'กำลังอ่านแรงดันแบตเตอรี่และระบบชาร์จจากหัวสแกน (โหมดวิเคราะห์ในเครื่อง)...',
        requested_tools: ['check_battery_and_charging'],
        pid_list: [],
        severity: 'NORMAL',
        recommended_checks: [],
        requires_clear_dtc_confirmation: false,
      };
    }
    if (/สั่น|อืด|เร่ง|ดับ|กินน้ำมัน|ร้อน|เซนเซอร์|สด/.test(text)) {
      return {
        ok: true,
        provider: 'OFFLINE_LOCAL',
        reply_th: 'กำลังสแกนโค้ดเสียและอ่านค่าเซนเซอร์สด (โหมดวิเคราะห์ในเครื่อง)...',
        requested_tools: ['scan_dtc_and_freeze_frame', 'read_live_pids'],
        pid_list:
          vehicleType === 'MOTO'
            ? ['010C', '0105', '0111', '010B']
            : ['010C', '0105', '0111', '0106', '0107'],
        severity: 'NORMAL',
        recommended_checks: [],
        requires_clear_dtc_confirmation: false,
      };
    }
    return {
      ok: true,
      provider: 'OFFLINE_LOCAL',
      reply_th: 'กำลังสแกนโค้ดผิดปกติ (DTC) และแรงดันแบตเตอรี่เบื้องต้น (โหมดวิเคราะห์ในเครื่อง)...',
      requested_tools: ['scan_dtc_and_freeze_frame', 'check_battery_and_charging'],
      pid_list: [],
      severity: 'NORMAL',
      recommended_checks: [],
      requires_clear_dtc_confirmation: false,
    };
  }

  const summaryLines: string[] = [];
  const checks: string[] = [];
  let severity: AiSeverity = 'NORMAL';

  for (const res of toolResults) {
    const data = res.data;
    if (res.tool === 'scan_dtc_and_freeze_frame') {
      const confirmed = Array.isArray(data.confirmedDtcs) ? (data.confirmedDtcs as DecodedDtc[]) : [];
      const pending = Array.isArray(data.pendingDtcs) ? (data.pendingDtcs as DecodedDtc[]) : [];
      const all = [...confirmed, ...pending];
      if (all.length > 0) {
        severity = 'WARNING';
        summaryLines.push(
          `พบรหัสผิดปกติ ${all.length} รายการ: ${all.map((d) => `${d.code} — ${d.descriptionTh}`).join('; ')}`
        );
        checks.push('ตรวจปลั๊กและสายไฟของเซนเซอร์ตามรหัสที่พบก่อนเปลี่ยนอะไหล่');
      } else {
        summaryLines.push('ไม่พบรหัสผิดปกติ (DTC) ค้างในกล่อง ECU');
      }
    }
    if (res.tool === 'check_battery_and_charging') {
      const summaryTh = typeof data.summaryTh === 'string' ? data.summaryTh : '';
      const health = typeof data.health === 'string' ? data.health : 'NORMAL';
      if (summaryTh) summaryLines.push(`ระบบไฟ: ${summaryTh}`);
      if (health === 'CRITICAL') severity = 'CRITICAL';
      else if (health === 'WARNING' && severity === 'NORMAL') severity = 'WARNING';
    }
    if (res.tool === 'read_live_pids' && Array.isArray(data.readings)) {
      const readings = data.readings as LivePidReading[];
      const bad = readings.filter((r) => r.status !== 'NORMAL');
      if (bad.length > 0) {
        severity = bad.some((r) => r.status === 'CRITICAL') ? 'CRITICAL' : 'WARNING';
        summaryLines.push(
          `ค่าเซนเซอร์ควรเฝ้าระวัง: ${bad.map((r) => `${r.labelTh} ${r.value} ${r.unit}`).join(', ')}`
        );
        checks.push('เทียบค่าเซนเซอร์ตอนเครื่องอุ่นและรอบเดินเบานิ่งอีก 1 ครั้ง');
      } else if (readings.length > 0) {
        summaryLines.push(`ค่าเซนเซอร์สด ${readings.length} รายการอยู่ในเกณฑ์ปกติ`);
      }
    }
  }

  return {
    ok: true,
    provider: 'OFFLINE_LOCAL',
    reply_th: summaryLines.join('\n') || 'อ่านค่าจากกล่อง ECU เรียบร้อย (วิเคราะห์ในเครื่อง)',
    requested_tools: [],
    pid_list: [],
    severity,
    recommended_checks: checks.length > 0 ? checks : ['หากอาการยังอยู่ แนะนำเปิด Pro Drawer ดูกราฟสดเทียบขณะเร่งเครื่อง'],
    requires_clear_dtc_confirmation: false,
  };
}

export async function requestObdAi(params: {
  message: string;
  vehicleType: VehicleType;
  history: ChatHistoryItem[];
  toolResults: ObdToolExecutionResult[];
  vehicleInfo?: Record<string, unknown>;
}): Promise<ObdAiResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const resp = await fetch(getWorkerEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        message: params.message.slice(0, 600),
        vehicleType: params.vehicleType,
        vehicleInfo: params.vehicleInfo || {},
        history: params.history.slice(-6),
        toolResults: params.toolResults,
      }),
    });

    if (!resp.ok) {
      return localOfflineFallback(params.message, params.vehicleType, params.toolResults);
    }

    const json = (await resp.json()) as Record<string, unknown>;
    return sanitizeResponse(json, 'GEMINI');
  } catch {
    return localOfflineFallback(params.message, params.vehicleType, params.toolResults);
  } finally {
    clearTimeout(timer);
  }
}