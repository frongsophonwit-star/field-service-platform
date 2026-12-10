import { useMemo, useState } from 'react';
import { Check, Copy, KeyRound, Send, ShieldCheck } from 'lucide-react';

const STAFF_TABS = [
  'home',
  'form',
  'customer',
  'staff',
  'portal',
  'strack',
  'quotations',
  'summary',
  'employees',
  'settings',
] as const;

type StaffTab = (typeof STAFF_TABS)[number];
type StaffRole = 'Admin' | 'Dept Head' | 'Staff';

interface StaffRemoteControlPanelProps {
  staffAppUrl?: string;
}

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

export function StaffRemoteControlPanel({ staffAppUrl }: StaffRemoteControlPanelProps) {
  const defaultEndpoint = useMemo(() => {
    const base = staffAppUrl?.trim() || 'https://field-service-staging-production.up.railway.app';
    return `${base.replace(/\/+$/, '')}/api/remote-policy`;
  }, [staffAppUrl]);
  const [endpoint, setEndpoint] = useState(defaultEndpoint);
  const [token, setToken] = useState('');
  const [role, setRole] = useState<StaffRole>('Staff');
  const [allowedTabs, setAllowedTabs] = useState<StaffTab[]>(['home', 'staff', 'portal']);
  const [temporaryPin, setTemporaryPin] = useState(makeTemporaryPin);
  const [notice, setNotice] = useState('');
  const [testing, setTesting] = useState(false);

  const command = useMemo(
    () =>
      JSON.stringify(
        {
          action: 'apply_remote_policy',
          role,
          allowedTabs,
          temporaryPin,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        },
        null,
        2
      ),
    [allowedTabs, role, temporaryPin]
  );

  const toggleTab = (tab: StaffTab) => {
    setAllowedTabs((current) =>
      current.includes(tab) ? current.filter((item) => item !== tab) : [...current, tab]
    );
  };

  const testEndpoint = async () => {
    setNotice('');
    const normalizedEndpoint = normalizeEndpoint(endpoint);
    if (!normalizedEndpoint) {
      setNotice('กรุณากรอก Endpoint HTTPS ที่ถูกต้อง');
      return;
    }
    if (!token.trim()) {
      setNotice('กรุณากรอก Remote Token ก่อนทดสอบ');
      return;
    }
    setTesting(true);
    try {
      const response = await fetch(normalizedEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token.trim()}`,
        },
        body: command,
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || data.ok !== true) {
        throw new Error(data.error || `Endpoint ตอบกลับสถานะ ${response.status}`);
      }
      setNotice('ทดสอบ Endpoint สำเร็จ และส่งคำสั่งไปยัง staff-main แล้ว');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'ทดสอบ Endpoint ไม่สำเร็จ');
    } finally {
      setTesting(false);
    }
  };

  const copyCommand = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setNotice('คัดลอกคำสั่ง Remote Policy แล้ว');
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
          <h3 className="text-sm font-bold text-navy-900">สั่งการ & คุมสิทธิ์ staff-main</h3>
          <p className="mt-1 text-xs text-slate-500">
            กำหนด role, แท็บที่อนุญาต และ PIN ชั่วคราว 4 หลัก จากหน้า Owner
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700">
          Endpoint
          <input
            type="url"
            value={endpoint}
            onChange={(event) => setEndpoint(event.target.value)}
            placeholder="https://field-service-staging-production.up.railway.app/api/remote-policy"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Remote Token
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="กรอก Token ที่เจ้าของระบบกำหนด"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-700">
          Role
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as StaffRole)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="Admin">Admin</option>
            <option value="Dept Head">Dept Head</option>
            <option value="Staff">Staff</option>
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

      <div>
        <p className="text-xs font-semibold text-slate-700">allowedTabs</p>
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {STAFF_TABS.map((tab) => (
            <label
              key={tab}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <input
                type="checkbox"
                checked={allowedTabs.includes(tab)}
                onChange={() => toggleTab(tab)}
              />
              {tab}
            </label>
          ))}
        </div>
      </div>

      <pre className="max-h-44 overflow-auto rounded-xl bg-slate-950 p-4 text-[11px] leading-relaxed text-slate-100">
        {command}
      </pre>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={testEndpoint}
          disabled={testing}
          className="inline-flex items-center gap-2 rounded-lg bg-navy-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
        >
          <Send className="h-3.5 w-3.5" />
          {testing ? 'กำลังทดสอบ...' : 'ทดสอบ Endpoint'}
        </button>
        <button
          type="button"
          onClick={copyCommand}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
        >
          <Copy className="h-3.5 w-3.5" />
          คัดลอกคำสั่ง
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
          <KeyRound className="h-3.5 w-3.5" />
          PIN ใช้ได้ 30 นาที
        </span>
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
