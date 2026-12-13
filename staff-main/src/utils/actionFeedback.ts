/**
 * Real-Time Action Feedback & Diagnostic Status Engine
 * Categorizes button/action outcomes into exact, truthful diagnostic banners
 * (Offline / Local Fallback / Timeout 18s / Server HTTP & Content-Type / RBAC / Validation / Runtime).
 */

export type ActionStatusCategory =
  | 'OFFLINE'
  | 'TIMEOUT'
  | 'SERVER_ERROR'
  | 'RBAC'
  | 'VALIDATION'
  | 'RUNTIME'
  | 'SUCCESS'
  | 'INFO';

export type ActionStatusTone = 'error' | 'warning' | 'info' | 'success';

export interface ActionFeedbackEvent {
  id: string;
  actionName: string;
  category: ActionStatusCategory;
  tone: ActionStatusTone;
  headline: string;
  detail?: string;
  savedLocally?: boolean;
  httpStatus?: number;
  contentType?: string;
  currentRole?: string;
  requiredRole?: string;
  missingFields?: string[];
  timestampIso: string;
  timestampLabel: string;
}

export interface ReportActionStatusInput {
  actionName: string;
  category: ActionStatusCategory;
  headline: string;
  detail?: string;
  tone?: ActionStatusTone;
  savedLocally?: boolean;
  httpStatus?: number;
  contentType?: string;
  currentRole?: string;
  requiredRole?: string;
  missingFields?: string[];
}

export interface ReportActionErrorOptions {
  actionName: string;
  savedLocally?: boolean;
  httpStatus?: number;
  contentType?: string;
  currentRole?: string;
  requiredRole?: string;
  missingFields?: string[];
  isOffline?: boolean;
  timeoutSeconds?: number;
}

type ActionFeedbackListener = (event: ActionFeedbackEvent | null) => void;

const listeners = new Set<ActionFeedbackListener>();
let activeEvent: ActionFeedbackEvent | null = null;

function formatBangkokTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return iso;
  }
}

function defaultToneForCategory(category: ActionStatusCategory): ActionStatusTone {
  switch (category) {
    case 'OFFLINE':
    case 'TIMEOUT':
    case 'VALIDATION':
      return 'warning';
    case 'SERVER_ERROR':
    case 'RBAC':
    case 'RUNTIME':
      return 'error';
    case 'SUCCESS':
      return 'success';
    case 'INFO':
    default:
      return 'info';
  }
}

function emit(next: ActionFeedbackEvent | null): void {
  activeEvent = next;
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Never allow listener errors to break action execution
    }
  }
}

export function subscribeActionFeedback(listener: ActionFeedbackListener): () => void {
  listeners.add(listener);
  listener(activeEvent);
  return () => {
    listeners.delete(listener);
  };
}

export function getActiveActionFeedback(): ActionFeedbackEvent | null {
  return activeEvent;
}

export function dismissActionFeedback(id?: string): void {
  if (!id || activeEvent?.id === id) {
    emit(null);
  }
}

export function clearActionFeedback(): void {
  emit(null);
}

export function reportActionStatus(input: ReportActionStatusInput): ActionFeedbackEvent {
  const nowIso = new Date().toISOString();
  const event: ActionFeedbackEvent = {
    id: `ACT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    actionName: input.actionName.trim() || 'การดำเนินการในระบบ',
    category: input.category,
    tone: input.tone || defaultToneForCategory(input.category),
    headline: input.headline.trim(),
    detail: input.detail?.trim() || undefined,
    savedLocally: input.savedLocally,
    httpStatus: input.httpStatus,
    contentType: input.contentType,
    currentRole: input.currentRole,
    requiredRole: input.requiredRole,
    missingFields: input.missingFields,
    timestampIso: nowIso,
    timestampLabel: formatBangkokTimestamp(nowIso),
  };
  emit(event);
  return event;
}

/**
 * Classifies any error/result into a truthful, specific ActionFeedbackEvent payload.
 */
export function classifyActionError(
  err: unknown,
  options: ReportActionErrorOptions
): ReportActionStatusInput {
  const timeoutSec = Math.max(1, Math.round(options.timeoutSeconds || 18));
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
  const errName =
    err instanceof Error
      ? err.name
      : err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name || '')
        : '';

  const offlineFlag =
    typeof options.isOffline === 'boolean'
      ? options.isOffline
      : typeof navigator !== 'undefined' && navigator.onLine === false;

  // 1. Validation (explicit missing fields)
  if (Array.isArray(options.missingFields) && options.missingFields.length > 0) {
    const fieldList = options.missingFields.map((f) => f.trim()).filter(Boolean);
    return {
      actionName: options.actionName,
      category: 'VALIDATION',
      tone: 'warning',
      headline: `📝 กรอกข้อมูลไม่ครบ: ${fieldList.join(', ')}`,
      detail: rawMessage || `กรุณาระบุข้อมูลให้ครบทุกช่อง: ${fieldList.join(', ')}`,
      missingFields: fieldList,
    };
  }

  // 2. RBAC (explicit role mismatch or permission error)
  if (
    options.currentRole ||
    options.requiredRole ||
    /ไม่มีสิทธิ์|สิทธิ์ไม่ถึง|permission denied|forbidden|เฉพาะสตาฟช่าง/i.test(rawMessage)
  ) {
    const roleNow = (options.currentRole || 'ไม่ระบุ').trim();
    const roleReq = (
      options.requiredRole || 'เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น'
    ).trim();
    return {
      actionName: options.actionName,
      category: 'RBAC',
      tone: 'error',
      headline: `🔒 สิทธิ์ไม่ถึง (Role ปัจจุบัน: ${roleNow} — ${roleReq})`,
      detail: rawMessage || undefined,
      currentRole: roleNow,
      requiredRole: roleReq,
    };
  }

  // 3. Timeout (AbortError / 18s timeout)
  if (
    errName === 'AbortError' ||
    /AbortError|หมดเวลา|timed?\s*out|timeout/i.test(rawMessage)
  ) {
    const base = `⏱️ หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ (เกิน ${timeoutSec} วินาที)`;
    return {
      actionName: options.actionName,
      category: 'TIMEOUT',
      tone: 'warning',
      headline: options.savedLocally
        ? `${base} · บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ`
        : base,
      detail: rawMessage || `การเชื่อมต่อใช้เวลานานเกิน ${timeoutSec} วินาที ระบบปลดสถานะโหลดแล้ว`,
      savedLocally: options.savedLocally,
    };
  }

  // 4. Offline / Network failure
  const isNetworkFailure =
    offlineFlag ||
    /Failed to fetch|NetworkError|Load failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ออฟไลน์|ไม่มีสัญญาณ/i.test(
      rawMessage
    );
  if (isNetworkFailure) {
    const base = '📡 ไม่มีสัญญาณอินเทอร์เน็ต (Offline)';
    return {
      actionName: options.actionName,
      category: 'OFFLINE',
      tone: options.savedLocally ? 'warning' : 'error',
      headline: options.savedLocally
        ? `${base} · บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ`
        : base,
      detail: rawMessage || 'ไม่สามารถติดต่อเซิร์ฟเวอร์ได้ในขณะนี้',
      savedLocally: options.savedLocally,
    };
  }

  // 5. Missing Apps Script URL
  if (/ยังไม่ได้ตั้งค่า.*(Apps Script|GAS|Web App URL)/i.test(rawMessage)) {
    return {
      actionName: options.actionName,
      category: 'SERVER_ERROR',
      tone: 'error',
      headline: '⚠️ ยังไม่ได้ตั้งค่า Apps Script URL',
      detail: rawMessage,
    };
  }

  // 6. Server / API Error (Non-JSON HTML or HTTP status)
  const contentType = (options.contentType || '').toLowerCase();
  const isHtmlResponse =
    contentType.includes('text/html') || /text\/html|ไม่ใช่ JSON/i.test(rawMessage);
  if (isHtmlResponse) {
    const statusText = options.httpStatus ? ` (HTTP ${options.httpStatus})` : '';
    const base = `⚠️ เซิร์ฟเวอร์ตอบกลับเป็น text/html ไม่ใช่ JSON${statusText}`;
    return {
      actionName: options.actionName,
      category: 'SERVER_ERROR',
      tone: options.savedLocally ? 'warning' : 'error',
      headline: options.savedLocally
        ? `${base} · บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ`
        : base,
      detail: rawMessage || undefined,
      httpStatus: options.httpStatus,
      contentType: options.contentType || 'text/html',
      savedLocally: options.savedLocally,
    };
  }

  const extractedStatusMatch = rawMessage.match(/HTTP\s+(\d{3})/i);
  const effectiveStatus =
    options.httpStatus || (extractedStatusMatch ? Number(extractedStatusMatch[1]) : 0);
  if (effectiveStatus >= 400) {
    const base = `⚠️ เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ${effectiveStatus})`;
    return {
      actionName: options.actionName,
      category: 'SERVER_ERROR',
      tone: options.savedLocally ? 'warning' : 'error',
      headline: options.savedLocally
        ? `${base} · บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ`
        : base,
      detail: rawMessage || undefined,
      httpStatus: effectiveStatus,
      savedLocally: options.savedLocally,
    };
  }

  // 7. Other Runtime / Storage Errors (e.g. QuotaExceededError, TypeError, etc.)
  const runtimeMsg =
    rawMessage ||
    (errName ? `${errName}: เกิดข้อผิดพลาดขณะทำงาน` : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุระหว่างทำงาน');
  const displayRuntime =
    errName && errName !== 'Error' && !runtimeMsg.includes(errName)
      ? `${errName}: ${runtimeMsg}`
      : runtimeMsg;

  return {
    actionName: options.actionName,
    category: 'RUNTIME',
    tone: 'error',
    headline: `⚠️ ${displayRuntime}`,
    detail: options.savedLocally
      ? 'บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ'
      : undefined,
    savedLocally: options.savedLocally,
  };
}

export function reportActionError(
  err: unknown,
  options: ReportActionErrorOptions
): ActionFeedbackEvent {
  const classified = classifyActionError(err, options);
  return reportActionStatus(classified);
}

export function reportValidationError(
  actionName: string,
  missingFields: string[],
  detail?: string
): ActionFeedbackEvent {
  return reportActionError(detail || '', {
    actionName,
    missingFields,
  });
}

export function reportRbacDenied(
  actionName: string,
  currentRole: string,
  requiredRole = 'เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น'
): ActionFeedbackEvent {
  return reportActionError('', {
    actionName,
    currentRole,
    requiredRole,
  });
}

export function reportOfflineLocalSaved(
  actionName: string,
  detail?: string
): ActionFeedbackEvent {
  return reportActionStatus({
    actionName,
    category: 'OFFLINE',
    tone: 'warning',
    headline:
      '📡 ไม่มีสัญญาณอินเทอร์เน็ต (Offline) · บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ',
    detail,
    savedLocally: true,
  });
}

export function formatActionFeedbackCopyText(event: ActionFeedbackEvent): string {
  const lines = [
    `[Diagnostic Status] ${event.category}`,
    `ปุ่ม/การทำงาน: ${event.actionName}`,
    `เวลา: ${event.timestampLabel} (${event.timestampIso})`,
    `สถานะ: ${event.headline}`,
  ];
  if (event.detail && event.detail !== event.headline) {
    lines.push(`รายละเอียดจริง: ${event.detail}`);
  }
  if (event.httpStatus) {
    lines.push(`HTTP Status: ${event.httpStatus}`);
  }
  if (event.contentType) {
    lines.push(`Content-Type: ${event.contentType}`);
  }
  if (event.currentRole) {
    lines.push(`Role ปัจจุบัน: ${event.currentRole}`);
  }
  if (event.requiredRole) {
    lines.push(`สิทธิ์ที่ต้องการ: ${event.requiredRole}`);
  }
  if (event.missingFields && event.missingFields.length > 0) {
    lines.push(`ช่องที่ขาด: ${event.missingFields.join(', ')}`);
  }
  if (typeof navigator !== 'undefined') {
    lines.push(`Network: ${navigator.onLine ? 'ONLINE' : 'OFFLINE'}`);
  }
  return lines.join('\n');
}
