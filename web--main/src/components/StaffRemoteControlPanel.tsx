import { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, KeyRound, Send, ShieldCheck } from 'lucide-react';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from '../utils/safeHttp';
import {
  ORG_ROLE_POLICIES,
  resolveRolePolicy,
  type OrgRoleCode,
} from '../../../packages/contracts/src/org-rbac';

interface StaffRemoteControlPanelProps {
  staffAppUrl?: string;
}

const ROLE_CODES = Object.keys(ORG_ROLE_POLICIES) as OrgRoleCode[];

function makeTemporaryPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function StaffRemoteControlPanel({ staffAppUrl: _staffAppUrl }: StaffRemoteControlPanelProps) {
  const defaultEndpoint = useMemo(
    () => 'https://staff-control-worker.frongsophonwit.workers.dev',
    []
  );
  const [endpoint, setEndpoint] = useState(defaultEndpoint);
  const [controlKey, setControlKey] = useState('');
  const [role, setRole] = useState<OrgRoleCode>('TECH');
  const [temporaryPin, setTemporaryPin] = useState(makeTemporaryPin);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const policySpec = resolveRolePolicy(role);
  const policyEndpoint = `${endpoint.replace(/\/+$/, '')}/policy`;
  const pinEndpoint = `${endpoint.replace(/\/+$/, '')}/pin-reset`;
  const policyCommand = useMemo(
    () =>
      JSON.stringify(
        {
          tenantId: 'default',
          role,
          departmentCode: policySpec.departmentCode,
          allowedTabs: policySpec.allowedTabs,
          updatedBy: 'web--main-owner',
        },
        null,
        2
      ),
    [policySpec.allowedTabs, policySpec.departmentCode, role]
  );
  const pinCommand = useMemo(
    () =>
      JSON.stringify(
        {
          tenantId: 'default',
          tempPin: temporaryPin,
          requestedBy: 'web--main-owner',
        },
        null,
        2
      ),
    [temporaryPin]
  );

  const postCommand = async (url: string, body: string) => {
    setNotice('');
    const normalizedEndpoint = normalizeEndpoint(url);
    if (!normalizedEndpoint) {
      setNotice('กรุณากรอก Endpoint HTTPS ที่ถูกต้อง');
      return false;
    }
    if (!controlKey.trim()) {
      setNotice('กรุณากรอก Control Admin Key ก่อนส่งคำสั่ง');
      return false;
    }
    setBusy(true);
    try {
      const res = await safeFetchJson<{ ok?: boolean; error?: string }>(normalizedEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-control-key': controlKey.trim(),
        },
        body,
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      if (!res.ok || res.data?.ok !== true) {
        throw new Error(res.data?.error || res.error || `Worker ตอบกลับสถานะ ${res.status}`);
      }
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ส่งคำสั่งไม่สำเร็จ');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sendPolicy = async () => {
    if (await postCommand(policyEndpoint, policyCommand)) {
      setNotice('อัปเดต Policy ตามมาตรฐานองค์กรสำเร็จ');
    }
  };

  const issuePin = async () => {
    if (await postCommand(pinEndpoint, pinCommand)) {
      setNotice(`ออก PIN ชั่วคราว ${temporaryPin} สำเร็จ (ใช้ได้ 15 นาที)`);
    }
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(`${policyCommand}\n\n${pinCommand}`);
      setNotice('คัดลอกคำสั่ง Policy และ PIN แล้ว');
    } catch {
      setNotice('คัดลอกไม่สำเร็จ กรุณาเลือกข้อความคำสั่งด้วยตนเอง');
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-5">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-blue-50 p-2 text-blue-800">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-navy-900">คุมสิทธิ์ staff-main ตามองค์กร</h3>
          <p className="mt-1 text-xs text-slate-500">
            เลือก 8 ตำแหน่งจาก ORG_ROLE_POLICIES ระบบเติม departmentCode และ allowedTabs อัตโนมัติ
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700">
          Worker Endpoint
          <input
            type="url"
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Control Admin Key
          <input
            type="password"
            value={controlKey}
            onChange={(event) => setControlKey(event.target.value)}
            placeholder="กรอก Key ที่ตั้งใน Worker"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </label>
      </div>

      {!controlKey.trim() && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ยังไม่ได้กรอก Control Admin Key — ไม่สามารถอัปเดต Policy หรือออก PIN ได้
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700">
          ตำแหน่งองค์กร (8 ตำแหน่ง)
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as OrgRoleCode)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            {ROLE_CODES.map((roleCode) => (
              <option key={roleCode} value={roleCode}>
                {ORG_ROLE_POLICIES[roleCode].labelTh} ({roleCode})
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-700">
          PIN ชั่วคราว 4 หลัก
          <div className="mt-1 flex gap-2">
            <input
              inputMode="numeric"
              maxLength={4}
              value={temporaryPin}
              onChange={(event) =>
                setTemporaryPin(event.target.value.replace(/\D/g, '').slice(0, 4))
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => setTemporaryPin(makeTemporaryPin())}
              className="rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700"
            >
              สุ่ม
            </button>
          </div>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">departmentCode</p>
          <p className="mt-1 font-mono text-sm font-bold text-navy-900">
            {policySpec.departmentCode}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">allowedTabs</p>
          <p className="mt-1 text-xs text-slate-700">
            {policySpec.allowedTabs.join(', ')}
          </p>
        </div>
      </div>

      <pre className="max-h-44 overflow-auto rounded-xl bg-slate-950 p-4 text-[11px] leading-relaxed text-slate-100">
        {policyCommand}
        {'\n\n'}
        {pinCommand}
      </pre>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void sendPolicy()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          <Send className="h-3.5 w-3.5" />
          อัปเดต Policy
        </button>
        <button
          type="button"
          onClick={() => void issuePin()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          <KeyRound className="h-3.5 w-3.5" />
          ออก PIN ชั่วคราว
        </button>
        <button
          type="button"
          onClick={() => void copyCommand()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
        >
          <Copy className="h-3.5 w-3.5" />
          คัดลอกคำสั่ง
        </button>
      </div>

      {notice && (
        <p className="flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
          <Check className="h-3.5 w-3.5" />
          {notice}
        </p>
      )}
    </section>
  );
}
