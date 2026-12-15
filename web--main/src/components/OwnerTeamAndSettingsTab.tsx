import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { sendLineAlertBestEffort } from '../utils/lineAlertClient';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';

export type TeamMemberRole = 'OWNER' | 'ADMIN' | 'TECH' | 'SALES';

export interface CompanyTeamMember {
  id: string;
  name: string;
  role: TeamMemberRole;
  phone: string;
  active: boolean;
  note?: string;
}

export type GasEnvironmentMode = 'PROD' | 'DEV';

export interface GasConnectionConfig {
  activeEnv: GasEnvironmentMode;
  prodUrl: string;
  devUrl: string;
}

const ROLE_LABELS: Record<TeamMemberRole, string> = {
  OWNER: 'เจ้าของบริษัท (สิทธิ์เต็ม)',
  ADMIN: 'ผู้ดูแลระบบ / บัญชี',
  TECH: 'ช่างซ่อม / เทสต์โหลด',
  SALES: 'ดูแลออเดอร์ & พัสดุ',
};

interface OwnerTeamAndSettingsTabProps {
  teamMembers: CompanyTeamMember[];
  gasConfig: GasConnectionConfig;
  commerceSecretKey: string;
  isSyncingGas: boolean;
  repairShopAddress: string;
  paymentProfile: PaymentProfile;
  lastBackupAt?: string;
  onAddTeamMember: (draft: Omit<CompanyTeamMember, 'id'>) => void;
  onToggleTeamMemberActive: (id: string) => void;
  onDeleteTeamMember: (id: string) => void;
  onSaveGasConfig: (
    nextConfig: GasConnectionConfig,
    secretKey: string
  ) => Promise<{ ok: boolean; message: string }>;
  onSyncGasNow: () => Promise<{ ok: boolean; message: string }>;
  onSaveShopConfig: (
    nextAddress: string,
    nextPayment: PaymentProfile
  ) => { ok: boolean; error?: string };
  onBackupJson: () => void;
  onRestoreJsonFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onOpenChangePin: () => void;
}

export function OwnerTeamAndSettingsTab({
  teamMembers,
  gasConfig,
  commerceSecretKey,
  isSyncingGas,
  repairShopAddress,
  paymentProfile,
  lastBackupAt,
  onAddTeamMember,
  onToggleTeamMemberActive,
  onDeleteTeamMember,
  onSaveGasConfig,
  onSyncGasNow,
  onSaveShopConfig,
  onBackupJson,
  onRestoreJsonFile,
  onOpenChangePin,
}: OwnerTeamAndSettingsTabProps) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Team form state
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<TeamMemberRole>('TECH');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberNote, setMemberNote] = useState('');
  const [teamNotice, setTeamNotice] = useState<string | null>(null);

  // GAS PROD/DEV config state
  const [activeEnv, setActiveEnv] = useState<GasEnvironmentMode>(gasConfig.activeEnv);
  const [prodUrl, setProdUrl] = useState(gasConfig.prodUrl);
  const [devUrl, setDevUrl] = useState(gasConfig.devUrl);
  const [secretKey, setSecretKey] = useState(commerceSecretKey);
  const [gasNotice, setGasNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingGas, setTestingGas] = useState(false);

  // LINE test state
  const [testingLine, setTestingLine] = useState(false);
  const [lineNotice, setLineNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Backup / Restore notice
  const [backupNotice, setBackupNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Shop address & PromptPay state
  const [shopAddr, setShopAddr] = useState(repairShopAddress);
  const [promptPayId, setPromptPayId] = useState(paymentProfile.promptPayId);
  const [accountName, setAccountName] = useState(paymentProfile.accountName);
  const [bankDetails, setBankDetails] = useState(paymentProfile.bankDetails);
  const [shopNotice, setShopNotice] = useState<string | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleAddMember = (e: FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) {
      setTeamNotice('กรุณากรอกชื่อทีมงาน');
      return;
    }
    onAddTeamMember({
      name: memberName.trim(),
      role: memberRole,
      phone: memberPhone.trim(),
      active: true,
      note: memberNote.trim() || undefined,
    });
    setMemberName('');
    setMemberPhone('');
    setMemberNote('');
    setTeamNotice('เพิ่มรายชื่อทีมงานเรียบร้อยแล้ว');
  };

  const handleSaveGas = async (e: FormEvent) => {
    e.preventDefault();
    setGasNotice(null);
    setTestingGas(true);
    try {
      const res = await onSaveGasConfig(
        {
          activeEnv,
          prodUrl: prodUrl.trim(),
          devUrl: devUrl.trim(),
        },
        secretKey.trim()
      );
      setGasNotice({ ok: res.ok, text: res.message });
    } finally {
      setTestingGas(false);
    }
  };

  const handleSyncNow = async () => {
    setGasNotice(null);
    setTestingGas(true);
    try {
      const res = await onSyncGasNow();
      setGasNotice({ ok: res.ok, text: res.message });
    } finally {
      setTestingGas(false);
    }
  };

  const handleTestLineAlert = async () => {
    setLineNotice(null);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLineNotice({ ok: false, text: 'อุปกรณ์ออฟไลน์อยู่ ไม่สามารถส่งแจ้งเตือน LINE ได้' });
      return;
    }
    setTestingLine(true);
    try {
      const res = await sendLineAlertBestEffort({
        eventId: `test-line-${Date.now()}`,
        eventType: 'TEST',
        code: 'TEST-LINE',
        title: 'ทดสอบการแจ้งเตือน LINE (TechFlow Core Platform)',
        detail: `ทดสอบจากหน้าตั้งค่าฐานข้อมูล (${activeEnv}) · สถานะระบบพร้อมใช้งาน`,
      });
      if (res.ok) {
        setLineNotice({
          ok: true,
          text: `ส่งแจ้งเตือนทดสอบเข้า LINE สำเร็จ (${res.mode || 'LIVE'})`,
        });
      } else {
        setLineNotice({
          ok: false,
          text: `ส่งแจ้งเตือนไม่สำเร็จ: ${res.error || 'กรุณาตรวจสอบ LINE Worker'}`,
        });
      }
    } finally {
      setTestingLine(false);
    }
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupNotice(null);
    const res = await onRestoreJsonFile(file);
    setBackupNotice({ ok: res.ok, text: res.message });
  };

  const handleSaveShop = (e: FormEvent) => {
    e.preventDefault();
    setShopNotice(null);
    const res = onSaveShopConfig(shopAddr.trim(), {
      ...paymentProfile,
      promptPayId: promptPayId.trim(),
      accountName: accountName.trim(),
      bankDetails: bankDetails.trim(),
    });
    setShopNotice(res.ok ? 'บันทึกที่อยู่ร้านและบัญชีรับเงินเรียบร้อยแล้ว' : res.error || 'บันทึกไม่สำเร็จ');
  };

  const activeGasUrl = activeEnv === 'PROD' ? prodUrl.trim() : devUrl.trim();

  return (
    <section
      data-testid="owner-team-settings-tab"
      className="space-y-6"
      aria-label="ทีมงานและตั้งค่าฐานข้อมูล"
    >
      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-bold tracking-[0.14em] text-blue-200 uppercase">
              TEAM · DATABASE (PROD/DEV) · LINE · BACKUP
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              4. ทีมงาน &amp; ตั้งค่าฐานข้อมูล (PROD/DEV)
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/90">
              จัดการรายชื่อทีมงาน สลับฐานข้อมูล Google Apps Script (PROD/DEV) ทดสอบ LINE และสำรองข้อมูล .json
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
                isOnline
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                  : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isOnline ? 'ออนไลน์ (พร้อมซิงก์)' : 'ออฟไลน์'}</span>
            </span>
          </div>
        </div>
      </div>

      {/* 1. Google Apps Script (PROD / DEV) Connection */}
      <form
        onSubmit={(e) => void handleSaveGas(e)}
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Database className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                ตั้งค่าการเชื่อมต่อ Google Apps Script (PROD / DEV)
              </h3>
              <p className="text-xs text-slate-500">
                ส่ง POST ด้วย Content-Type: text/plain;charset=utf-8 และ redirect: follow เพื่อลดปัญหา CORS Preflight
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(['PROD', 'DEV'] as const).map((env) => (
              <button
                key={env}
                type="button"
                data-testid={`gas-env-btn-${env}`}
                onClick={() => setActiveEnv(env)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeEnv === env
                    ? env === 'PROD'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0F244A]'
                }`}
              >
                {env}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>Google Apps Script URL — PROD (/exec)</span>
            <input
              type="url"
              value={prodUrl}
              onChange={(e) => setProdUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>

          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>Google Apps Script URL — DEV (/exec)</span>
            <input
              type="url"
              value={devUrl}
              onChange={(e) => setDevUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-mono text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        <label className="block text-xs font-semibold text-slate-700 space-y-1">
          <span>OWNER_SECRET_KEY (เก็บเฉพาะใน Session ไม่บันทึกลงเครื่อง)</span>
          <input
            type="password"
            value={secretKey}
            onChange={(e) => setSecretKey(e.target.value)}
            placeholder="กรอกรหัสลับสำหรับซิงก์หลังบ้าน (ถ้ามี)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={testingGas || isSyncingGas}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>บันทึกการตั้งค่า ({activeEnv})</span>
          </button>

          <button
            type="button"
            disabled={!activeGasUrl || testingGas || isSyncingGas || !isOnline}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 px-4 py-2.5 text-xs font-bold text-blue-700 transition disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${testingGas || isSyncingGas ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>ทดสอบเชื่อมต่อ &amp; ซิงก์ ({activeEnv})</span>
          </button>
        </div>

        {gasNotice && (
          <p
            className={`text-xs font-semibold ${
              gasNotice.ok ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {gasNotice.text}
          </p>
        )}
      </form>

      {/* 2. LINE Alert Test + JSON Backup/Restore + Unified 6-Digit PIN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* LINE Alert Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                ระบบแจ้งเตือน LINE อัตโนมัติ
              </h3>
              <p className="text-xs text-slate-500">
                แจ้งเตือนทันทีเมื่อลูกค้าส่งใบแจ้งซ่อม REP-XXXX หรือสั่งซื้อสินค้าใหม่
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="test-line-alert-btn"
            disabled={testingLine || !isOnline}
            onClick={() => void handleTestLineAlert()}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition disabled:opacity-50 cursor-pointer"
          >
            <BellRing className="h-4 w-4" aria-hidden="true" />
            <span>{testingLine ? 'กำลังส่งทดสอบ...' : 'ทดสอบแจ้งเตือน LINE ทันที'}</span>
          </button>

          {lineNotice && (
            <p
              className={`text-xs font-semibold ${
                lineNotice.ok ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {lineNotice.text}
            </p>
          )}
        </div>

        {/* Backup / Restore JSON + PIN Security Card */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                สำรอง/กู้คืนไฟล์ .json &amp; PIN 6 หลัก
              </h3>
              <p className="text-xs text-slate-500">
                {lastBackupAt
                  ? `สำรองข้อมูลล่าสุด: ${lastBackupAt.slice(0, 10)}`
                  : 'แนะนำให้สำรองข้อมูลเป็นไฟล์ .json สม่ำเสมอ'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="settings-backup-json-btn"
              onClick={() => {
                onBackupJson();
                setBackupNotice({ ok: true, text: 'ดาวน์โหลดไฟล์สำรองข้อมูล .json เรียบร้อยแล้ว' });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>สำรองไฟล์ .json</span>
            </button>

            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition cursor-pointer">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>กู้คืนไฟล์ .json</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={onOpenChangePin}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-900 transition cursor-pointer"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>เปลี่ยน PIN 6 หลัก</span>
            </button>
          </div>

          {backupNotice && (
            <p
              className={`text-xs font-semibold ${
                backupNotice.ok ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {backupNotice.text}
            </p>
          )}
        </div>
      </div>

      {/* 3. Team Members & Basic Roles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleAddMember}
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-[#0F244A]">
              เพิ่มรายชื่อทีมงาน &amp; สิทธิ์พื้นฐาน
            </h3>
          </div>

          <input
            type="text"
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
            placeholder="ชื่อ-นามสกุล / ชื่อเล่นทีมงาน"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />

          <select
            value={memberRole}
            onChange={(e) => setMemberRole(e.target.value as TeamMemberRole)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          >
            {(Object.keys(ROLE_LABELS) as TeamMemberRole[]).map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>

          <input
            type="tel"
            value={memberPhone}
            onChange={(e) => setMemberPhone(e.target.value)}
            placeholder="เบอร์โทรติดต่อ (ไม่บังคับ)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />

          <input
            type="text"
            value={memberNote}
            onChange={(e) => setMemberNote(e.target.value)}
            placeholder="หน้าที่รับผิดชอบ เช่น ซ่อมบอร์ด 12V/24V, แพ็กพัสดุ"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />

          {teamNotice && <p className="text-xs font-semibold text-blue-700">{teamNotice}</p>}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>เพิ่มสมาชิกทีม</span>
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-[#0F244A]">
              รายชื่อทีมงานในระบบ ({(Number(teamMembers.length) || 0).toLocaleString('th-TH')} คน)
            </h3>
          </div>

          {teamMembers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
              ยังไม่มีรายชื่อทีมงานเพิ่มเติม — เพิ่มช่างหรือแอดมินได้จากแบบฟอร์มด้านซ้าย
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {teamMembers.map((member) => (
                <div
                  key={member.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-[#0F244A]">{member.name}</span>
                      <span className="inline-flex rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {ROLE_LABELS[member.role]}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {member.phone || 'ไม่ระบุเบอร์โทร'}
                      {member.note ? ` · ${member.note}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleTeamMemberActive(member.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        member.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {member.active ? 'ใช้งานอยู่' : 'ระงับสิทธิ์'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTeamMember(member.id)}
                      aria-label={`ลบทีมงาน ${member.name}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. Shop Address & PromptPay Settings */}
      <form
        onSubmit={handleSaveShop}
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
      >
        <div>
          <h3 className="font-display text-base font-bold text-[#0F244A]">
            ที่อยู่จัดส่งพัสดุรับซ่อม &amp; บัญชีรับโอน QR PromptPay
          </h3>
          <p className="text-xs text-slate-500">
            ใช้แสดงบนหน้าแจ้งซ่อม หน้าเช็กสถานะ และสร้าง QR PromptPay อัตโนมัติ
          </p>
        </div>

        <label className="block text-xs font-semibold text-slate-700 space-y-1">
          <span>ที่อยู่สำหรับลูกค้าส่งพัสดุซ่อมบอร์ด</span>
          <textarea
            rows={2}
            value={shopAddr}
            onChange={(e) => setShopAddr(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>หมายเลข PromptPay</span>
            <input
              type="text"
              value={promptPayId}
              onChange={(e) => setPromptPayId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm font-mono text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>ชื่อบัญชี</span>
            <input
              type="text"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>รายละเอียดธนาคาร / เลขบัญชี</span>
            <input
              type="text"
              value={bankDetails}
              onChange={(e) => setBankDetails(e.target.value)}
              placeholder="เช่น กสิกรไทย 123-4-56789-0"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>บันทึกข้อมูลร้าน</span>
          </button>
          {shopNotice && <p className="text-xs font-semibold text-emerald-700">{shopNotice}</p>}
        </div>
      </form>
    </section>
  );
}
