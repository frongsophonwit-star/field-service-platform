import {
  ORG_ROLE_POLICIES,
  resolveRolePolicy,
} from '../../../packages/contracts/src/org-rbac.ts';

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowList = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const allowed = !origin || allowList.includes('*') || allowList.includes(origin) || origin.endsWith('.pages.dev') || origin.endsWith('.up.railway.app');
  return {
    'Access-Control-Allow-Origin': allowed ? (origin || '*') : (allowList[0] || '*'),
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-control-key',
    'Access-Control-Max-Age': '86400',
  };
}

function json(data, status, headers) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

function isAuthorized(request, env) {
  if (!env.CONTROL_ADMIN_KEY) return false;
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const headerKey = (request.headers.get('x-control-key') || '').trim();
  return bearer === env.CONTROL_ADMIN_KEY || headerKey === env.CONTROL_ADMIN_KEY;
}

function resolveOrgRole(roleInput) {
  const normalized = String(roleInput || '').trim().toUpperCase();
  if (normalized in ORG_ROLE_POLICIES) return normalized;
  if (normalized === 'ADMIN') return 'PRESIDENT';
  if (normalized === 'DEPT HEAD') return 'CHIEF_ENG';
  if (normalized === 'STAFF') return 'TECH';
  return 'TECH';
}

async function sha256Hex(input) {
  const buf = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function appendAudit(env, tenantId, entry) {
  const key = `audit:${tenantId}`;
  const current = (await env.CONTROL_KV.get(key, { type: 'json' })) || [];
  const next = [{ ...entry, at: new Date().toISOString() }, ...current].slice(0, 50);
  await env.CONTROL_KV.put(key, JSON.stringify(next));
}

const LINE_ALLOWED_EVENT_TYPES = new Set(['NEW_REPAIR', 'NEW_ORDER', 'SOS_ALERT', 'TEST']);
const LINE_DEDUP_TTL_SECONDS = 3600;
const LINE_RATE_LIMIT_MAX = 15;
const LINE_RATE_LIMIT_TTL_SECONDS = 600;
const DEFAULT_STAFF_TICKET_BASE = 'https://main.staff-os-prod.pages.dev/#view=staff&ticket=';

function cleanLineText(value, maxLen = 200) {
  const text = String(value ?? '').replace(/\r\n/g, '\n').trim();
  if (!text) return '';
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function sanitizeSafeUrl(rawUrl) {
  const trimmed = cleanLineText(rawUrl, 300);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function formatLineNotifyMessage(payload) {
  const eventType = payload.eventType;
  const code = cleanLineText(payload.code, 64) || '-';
  const title = cleanLineText(payload.title, 160) || '-';
  const detail = cleanLineText(payload.detail, 500) || '-';
  const phone = cleanLineText(payload.phone, 40);
  const deepLinkUrl = sanitizeSafeUrl(payload.deepLinkUrl);
  const amountNum = Number(payload.amount);
  const amountStr = Number.isFinite(amountNum) && amountNum > 0
    ? amountNum.toLocaleString('th-TH')
    : '0';

  if (eventType === 'NEW_REPAIR') {
    const ticketUrl = deepLinkUrl || `${DEFAULT_STAFF_TICKET_BASE}${encodeURIComponent(code)}`;
    return [
      `🔧 แจ้งซ่อมใหม่ [${code}]`,
      `หมวด: ${title}`,
      `อาการ: ${detail}`,
      `เบอร์ลูกค้า: ${phone || '-'}`,
      `เปิดใบงาน: ${ticketUrl}`,
    ].join('\n');
  }

  if (eventType === 'NEW_ORDER') {
    const lines = [
      `🛒 ออเดอร์อะไหล่ใหม่ [${code}]`,
      `สินค้า: ${title}`,
      `ยอดโอน: ฿${amountStr}`,
    ];
    if (detail && detail !== '-') lines.push(`รายละเอียด: ${detail}`);
    if (phone) lines.push(`เบอร์ลูกค้า: ${phone}`);
    lines.push('ตรวจสอบที่โหมด Owner บนหน้าเว็บ');
    return lines.join('\n');
  }

  if (eventType === 'SOS_ALERT') {
    const lines = [
      `🚨 แจ้งเตือนงานด่วน/SOS [${code}]`,
      `หัวข้อ: ${title}`,
      `รายละเอียด: ${detail}`,
    ];
    if (phone) lines.push(`ผู้แจ้ง/ติดต่อ: ${phone}`);
    lines.push(deepLinkUrl ? `เปิดใบงาน: ${deepLinkUrl}` : 'กรุณาตรวจสอบด่วนในระบบ Staff OS');
    return lines.join('\n');
  }

  return [
    `✅ ทดสอบส่งแจ้งเตือน LINE [${code === '-' ? 'TEST' : code}]`,
    `หัวข้อ: ${title === '-' ? 'ทดสอบการเชื่อมต่อ LINE Messaging API' : title}`,
    `รายละเอียด: ${detail === '-' ? 'ระบบพร้อมส่งแจ้งเตือนงานซ่อมและออเดอร์แล้ว' : detail}`,
  ].join('\n');
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });

    const url = new URL(request.url);
    const tenantId = (url.searchParams.get('tenant_id') || 'default').trim();

    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        return json({ ok: true, service: 'staff-control-worker' }, 200, headers);
      }

      if (request.method === 'GET' && url.pathname === '/policy') {
        const storedPolicy = await env.CONTROL_KV.get(`policy:${tenantId}`, { type: 'json' });
        const role = resolveOrgRole(storedPolicy?.role);
        const roleSpec = resolveRolePolicy(role);
        const policy = storedPolicy ? {
          ...storedPolicy,
          role,
          departmentCode: roleSpec.departmentCode,
          allowedTabs: roleSpec.allowedTabs,
        } : {
          tenantId,
          role: 'TECH',
          departmentCode: 'ENG',
          allowedTabs: ORG_ROLE_POLICIES.TECH.allowedTabs,
          policyVersion: 0,
          updatedAt: null,
        };
        const pinMeta = await env.CONTROL_KV.get(`pin:${tenantId}`, { type: 'json' });
        const pinResetActive = Boolean(pinMeta && !pinMeta.used && Date.now() < pinMeta.expiresAt);
        return json({ ok: true, policy, pinResetActive, pinExpiresAt: pinResetActive ? pinMeta.expiresAt : null }, 200, headers);
      }

      if (request.method === 'POST' && url.pathname === '/policy') {
        if (!isAuthorized(request, env)) return json({ error: 'Unauthorized' }, 401, headers);
        const body = await request.json();
        const targetTenant = (body.tenantId || tenantId).trim();
        const prev = (await env.CONTROL_KV.get(`policy:${targetTenant}`, { type: 'json' })) || { policyVersion: 0 };
        const role = resolveOrgRole(body.role);
        const roleSpec = resolveRolePolicy(role);
        const nextPolicy = {
          tenantId: targetTenant,
          role,
          departmentCode: roleSpec.departmentCode,
          allowedTabs: roleSpec.allowedTabs,
          lockedUsers: Array.isArray(body.lockedUsers) ? body.lockedUsers : [],
          policyVersion: Number(prev.policyVersion || 0) + 1,
          updatedBy: body.updatedBy || 'web--main-owner',
          updatedAt: new Date().toISOString(),
        };
        await env.CONTROL_KV.put(`policy:${targetTenant}`, JSON.stringify(nextPolicy));
        await appendAudit(env, targetTenant, { action: 'POLICY_UPDATE', role: nextPolicy.role, version: nextPolicy.policyVersion });
        return json({ ok: true, policy: nextPolicy }, 200, headers);
      }

      if (request.method === 'POST' && url.pathname === '/pin-reset') {
        if (!isAuthorized(request, env)) return json({ error: 'Unauthorized' }, 401, headers);
        const body = await request.json();
        const targetTenant = (body.tenantId || tenantId).trim();
        const rawPin = String(body.tempPin || '').trim();
        if (!/^\d{4,6}$/.test(rawPin)) return json({ error: 'tempPin must be 4 digits' }, 400, headers);

        const ttlSec = Math.max(60, Number(env.PIN_RESET_TTL_SECONDS || 900));
        const expiresAt = Date.now() + ttlSec * 1000;
        const salt = crypto.randomUUID();
        const pinHash = await sha256Hex(`${salt}:${targetTenant}:${rawPin}`);

        await env.CONTROL_KV.put(
          `pin:${targetTenant}`,
          JSON.stringify({ salt, pinHash, expiresAt, used: false, requestedBy: body.requestedBy || 'web--main-owner' }),
          { expirationTtl: ttlSec + 60 }
        );
        await appendAudit(env, targetTenant, { action: 'PIN_RESET_ISSUED', expiresAt });
        return json({ ok: true, tenantId: targetTenant, expiresAt, ttlSeconds: ttlSec }, 200, headers);
      }

      if (request.method === 'POST' && url.pathname === '/pin/verify') {
        const body = await request.json();
        const targetTenant = (body.tenantId || tenantId).trim();
        const pin = String(body.pin || '').trim();
        if (!/^\d{4,6}$/.test(pin)) return json({ ok: false, error: 'Invalid PIN format' }, 400, headers);

        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        const rateKey = `rate:${targetTenant}:${ip}`;
        const rate = (await env.CONTROL_KV.get(rateKey, { type: 'json' })) || { fails: 0 };
        if (rate.fails >= 5) return json({ ok: false, error: 'Too many attempts. Try later.' }, 429, headers);

        const record = await env.CONTROL_KV.get(`pin:${targetTenant}`, { type: 'json' });
        if (!record || record.used || Date.now() > record.expiresAt) {
          return json({ ok: false, error: 'No active remote PIN reset' }, 404, headers);
        }

        const candidateHash = await sha256Hex(`${record.salt}:${targetTenant}:${pin}`);
        if (candidateHash !== record.pinHash) {
          await env.CONTROL_KV.put(rateKey, JSON.stringify({ fails: rate.fails + 1 }), { expirationTtl: 600 });
          return json({ ok: false, error: 'PIN mismatch' }, 401, headers);
        }

        record.used = true;
        await env.CONTROL_KV.put(`pin:${targetTenant}`, JSON.stringify(record), { expirationTtl: 120 });
        await env.CONTROL_KV.delete(rateKey);
        await appendAudit(env, targetTenant, { action: 'PIN_RESET_CONSUMED', ip });
        return json({ ok: true, tenantId: targetTenant, verified: true }, 200, headers);
      }

      if (request.method === 'POST' && url.pathname === '/alerts/line-notify') {
        const lineToken = String(env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
        const lineTargetUserId = String(env.LINE_TARGET_USER_ID || '').trim();
        if (!lineToken || !lineTargetUserId) {
          return json({ ok: false, mode: 'NOT_CONFIGURED' }, 200, headers);
        }

        const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
        const rateKey = `line_rate:${ip}`;
        const rateState = (await env.CONTROL_KV.get(rateKey, { type: 'json' })) || { count: 0 };
        const currentCount = Number(rateState?.count) || 0;
        if (currentCount >= LINE_RATE_LIMIT_MAX) {
          return json({ ok: false, mode: 'RATE_LIMITED', error: 'Rate limit exceeded' }, 429, headers);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ ok: false, error: 'Invalid JSON payload' }, 400, headers);
        }
        if (!body || typeof body !== 'object') {
          return json({ ok: false, error: 'Invalid JSON payload' }, 400, headers);
        }

        const eventType = String(body.eventType || '').trim().toUpperCase();
        if (!LINE_ALLOWED_EVENT_TYPES.has(eventType)) {
          return json({ ok: false, error: 'Invalid eventType' }, 400, headers);
        }

        const rawEventId = cleanLineText(body.eventId, 120);
        if (!rawEventId) {
          return json({ ok: false, error: 'Missing eventId' }, 400, headers);
        }

        const dedupKey = `line_alert:${rawEventId}`;
        const existingAlert = await env.CONTROL_KV.get(dedupKey, { type: 'json' });
        if (existingAlert) {
          return json({ ok: true, deduplicated: true, eventId: rawEventId }, 200, headers);
        }

        await env.CONTROL_KV.put(
          rateKey,
          JSON.stringify({ count: currentCount + 1 }),
          { expirationTtl: LINE_RATE_LIMIT_TTL_SECONDS }
        );

        const code = cleanLineText(body.code, 64) || rawEventId;
        const messageText = formatLineNotifyMessage({
          eventType,
          code,
          title: body.title,
          detail: body.detail,
          phone: body.phone,
          amount: body.amount,
          deepLinkUrl: body.deepLinkUrl,
        });

        const lineResponse = await fetch('https://api.line.me/v2/bot/message/push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${lineToken}`,
          },
          body: JSON.stringify({
            to: lineTargetUserId,
            messages: [{ type: 'text', text: messageText }],
          }),
        });

        if (!lineResponse.ok) {
          await appendAudit(env, 'default', {
            action: 'LINE_NOTIFY_FAILED',
            eventType,
            eventId: rawEventId,
            code,
            status: lineResponse.status,
          });
          return json(
            { ok: false, mode: 'LINE_API_ERROR', status: lineResponse.status, error: 'LINE push failed' },
            502,
            headers
          );
        }

        await env.CONTROL_KV.put(
          dedupKey,
          JSON.stringify({ sentAt: new Date().toISOString(), eventType, code }),
          { expirationTtl: LINE_DEDUP_TTL_SECONDS }
        );
        await appendAudit(env, 'default', {
          action: 'LINE_NOTIFY_SENT',
          eventType,
          eventId: rawEventId,
          code,
        });

        return json({ ok: true, mode: 'SENT', eventId: rawEventId, eventType, code }, 200, headers);
      }

      if (request.method === 'GET' && url.pathname === '/audit') {
        if (!isAuthorized(request, env)) return json({ error: 'Unauthorized' }, 401, headers);
        const logs = (await env.CONTROL_KV.get(`audit:${tenantId}`, { type: 'json' })) || [];
        return json({ ok: true, tenantId, logs }, 200, headers);
      }

      return json({ error: 'Not Found' }, 404, headers);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'Internal Error' }, 500, headers);
    }
  },
};

