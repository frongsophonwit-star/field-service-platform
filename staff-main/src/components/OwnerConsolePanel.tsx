import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { OwnerTenantRecord, SubscriptionEntitlement, SubscriptionInvoice } from '../types';

interface OwnerConsolePanelProps {
  authToken: string;
}

const CONTRACT_LABEL: Record<'MONTHLY_SAAS' | 'ONE_TIME_SALE', string> = {
  MONTHLY_SAAS: 'เช่ารายเดือน (SaaS)',
  ONE_TIME_SALE: 'ขายขาด (One-Time)',
};

const PAYMENT_LABEL: Record<'PAID' | 'PENDING' | 'OVERDUE', { text: string; tone: string }> = {
  PAID: { text: 'ชำระแล้ว', tone: 'text-emerald-700' },
  PENDING: { text: 'รอชำระ', tone: 'text-amber-700' },
  OVERDUE: { text: 'เกินกำหนด', tone: 'text-red-700' },
};

export const OwnerConsolePanel: React.FC<OwnerConsolePanelProps> = ({ authToken }) => {
  const [tenants, setTenants] = useState<OwnerTenantRecord[]>([]);
  const [hasEnvOwnerKey, setHasEnvOwnerKey] = useState(false);
  const [ownerKey, setOwnerKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [subscriptionEntitlement, setSubscriptionEntitlement] = useState<SubscriptionEntitlement | null>(null);
  const [subscriptionInvoices, setSubscriptionInvoices] = useState<SubscriptionInvoice[]>([]);

  // Add tenant form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [adding, setAdding] = useState(false);

  // Edit billing inline state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFee, setEditFee] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'PAID' | 'PENDING' | 'OVERDUE'>('PAID');
  const [editContractType, setEditContractType] = useState<'MONTHLY_SAAS' | 'ONE_TIME_SALE'>('MONTHLY_SAAS');
  const [editNote, setEditNote] = useState('');

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    }),
    [authToken]
  );

  const loadTenants = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/owner/tenants', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'โหลดรายชื่อลูกค้าไม่สำเร็จ');
      setTenants(Array.isArray(data.tenants) ? data.tenants : []);
      setHasEnvOwnerKey(Boolean(data.hasEnvOwnerKey));
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'โหลดข้อมูลไม่สำเร็จ' });
    } finally {
      setLoading(false);
    }
  };

  const loadSubscription = async () => {
    try {
      const res = await fetch('/api/billing/subscription', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'โหลดข้อมูล Subscription ไม่สำเร็จ');
      setSubscriptionEntitlement(data.entitlement || null);
      setSubscriptionInvoices(Array.isArray(data.invoices) ? data.invoices : []);
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'โหลดข้อมูล Subscription ไม่สำเร็จ' });
    }
  };

  useEffect(() => {
    if (authToken) {
      void loadTenants();
      void loadSubscription();
      const subscriptionRefresh = window.setInterval(() => {
        void loadSubscription();
      }, 30000);
      return () => window.clearInterval(subscriptionRefresh);
    }
  }, [authToken]);

  const summary = useMemo(() => {
    let active = 0;
    let suspended = 0;
    let overdue = 0;
    let mrr = 0;
    for (const t of tenants) {
      const b = t.lastBilling;
      if (!b) continue;
      if (b.systemStatus === 'SUSPENDED') suspended += 1;
      else active += 1;
      if (b.paymentStatus === 'OVERDUE') overdue += 1;
      if (b.contractType === 'MONTHLY_SAAS' && b.systemStatus !== 'SUSPENDED') {
        mrr += Number(b.monthlyFee) || 0;
      }
    }
    return { total: tenants.length, active, suspended, overdue, mrr };
  }, [tenants]);

  const handleAddTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!newLabel.trim() || !newUrl.trim()) {
      setNotice({ type: 'err', text: 'กรุณาระบุชื่อลูกค้าและลิงก์ Web App (/exec)' });
      return;
    }
    setAdding(true);
    try {
      const res = await fetch('/api/owner/tenants', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          label: newLabel.trim(),
          gasWebAppUrl: newUrl.trim(),
          notes: newNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'เพิ่มลูกค้าไม่สำเร็จ');
      setTenants(Array.isArray(data.tenants) ? data.tenants : tenants);
      setNewLabel('');
      setNewUrl('');
      setNewNotes('');
      setShowAddForm(false);
      setNotice({ type: 'ok', text: `เพิ่มลูกค้า "${data.tenant?.label}" เข้าสู่คอนโซลแล้ว` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'เพิ่มลูกค้าไม่สำเร็จ' });
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteTenant = async (id: string, label: string) => {
    setNotice(null);
    try {
      const res = await fetch(`/api/owner/tenants/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ลบรายการไม่สำเร็จ');
      setTenants(Array.isArray(data.tenants) ? data.tenants : tenants.filter((t) => t.id !== id));
      setNotice({ type: 'ok', text: `นำ "${label}" ออกจากคอนโซลแล้ว (ไม่กระทบข้อมูลในชีตลูกค้า)` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ' });
    }
  };

  const handleSyncTenant = async (id: string) => {
    setNotice(null);
    setSyncingId(id);
    try {
      const res = await fetch(`/api/owner/tenants/${encodeURIComponent(id)}/dashboard`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ownerKey: ownerKey.trim() || undefined }),
      });
      const data = await res.json();
      if (data.tenant) {
        setTenants((prev) => prev.map((t) => (t.id === id ? data.tenant : t)));
      }
      if (!res.ok) throw new Error(data.error || 'ดึงสถานะลูกค้าไม่สำเร็จ');
      setNotice({ type: 'ok', text: `ซิงก์สถานะ "${data.tenant?.label}" สำเร็จแล้ว` });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ดึงสถานะลูกค้าไม่สำเร็จ' });
    } finally {
      setSyncingId(null);
    }
  };

  const handleSyncAll = async () => {
    if (tenants.length === 0) return;
    setNotice(null);
    setSyncingAll(true);
    let okCount = 0;
    let failCount = 0;
    for (const t of tenants) {
      try {
        const res = await fetch(`/api/owner/tenants/${encodeURIComponent(t.id)}/dashboard`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({ ownerKey: ownerKey.trim() || undefined }),
        });
        const data = await res.json();
        if (data.tenant) {
          setTenants((prev) => prev.map((x) => (x.id === t.id ? data.tenant : x)));
        }
        if (res.ok) okCount += 1;
        else failCount += 1;
      } catch {
        failCount += 1;
      }
    }
    setSyncingAll(false);
    setNotice({
      type: failCount === 0 ? 'ok' : 'err',
      text: `อัปเดตสถานะลูกค้าครบแล้ว (สำเร็จ ${okCount} ราย${failCount > 0 ? ` · ไม่สำเร็จ ${failCount} ราย` : ''})`,
    });
  };

  const handleControl = async (
    tenant: OwnerTenantRecord,
    patch: {
      systemStatus?: 'ACTIVE' | 'SUSPENDED';
      paymentStatus?: 'PAID' | 'PENDING' | 'OVERDUE';
      contractType?: 'MONTHLY_SAAS' | 'ONE_TIME_SALE';
      monthlyFee?: number;
      dueDate?: string;
      lastPaidDate?: string;
      note?: string;
    }
  ) => {
    setNotice(null);
    setSyncingId(tenant.id);
    try {
      const res = await fetch(`/api/owner/tenants/${encodeURIComponent(tenant.id)}/control`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          ownerKey: ownerKey.trim() || undefined,
          ...patch,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'อัปเดตคำสั่งควบคุมไม่สำเร็จ');
      if (Array.isArray(data.tenants)) setTenants(data.tenants);
      else if (data.tenant) setTenants((prev) => prev.map((t) => (t.id === tenant.id ? data.tenant : t)));
      setEditingId(null);
      setNotice({
        type: 'ok',
        text: `อัปเดตสิทธิ์และบิลของ "${tenant.label}" เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ส่งคำสั่งควบคุมไม่สำเร็จ' });
    } finally {
      setSyncingId(null);
    }
  };

  const openEditBilling = (tenant: OwnerTenantRecord) => {
    const b = tenant.lastBilling;
    setEditingId(tenant.id);
    setEditFee(String(b?.monthlyFee ?? 0));
    setEditDueDate(b?.dueDate || '');
    setEditPaymentStatus(b?.paymentStatus || 'PAID');
    setEditContractType(b?.contractType || 'MONTHLY_SAAS');
    setEditNote(b?.note || '');
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900">คอนโซลเจ้าของระบบ (SaaS Multi-Tenant)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ติดตามจำนวนงานจริงในชีตลูกค้าแต่ละราย และสั่งเปิด/ระงับสิทธิ์ (ACTIVE / SUSPENDED) หรืออัปเดตบิลจากศูนย์กลาง
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncAll()}
              disabled={syncingAll || tenants.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
              อัปเดตสถานะทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-white text-xs font-semibold"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              เพิ่มลูกค้า / ชีตใหม่
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">ลูกค้าทั้งหมด</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">{summary.total}</div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">เปิดใช้งาน / ระงับ</div>
            <div className="text-xl font-bold font-mono tabular-nums mt-0.5">
              <span className="text-emerald-700">{summary.active}</span>
              <span className="text-slate-400 mx-1">/</span>
              <span className={summary.suspended > 0 ? 'text-red-600' : 'text-slate-500'}>{summary.suspended}</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">ค้างชำระ (OVERDUE)</div>
            <div className={`text-xl font-bold font-mono tabular-nums mt-0.5 ${summary.overdue > 0 ? 'text-red-600' : 'text-slate-800'}`}>
              {summary.overdue}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] font-medium text-slate-500">รายได้รายเดือน (MRR)</div>
            <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
              ฿{(Number(summary.mrr) || 0).toLocaleString('th-TH')}
            </div>
          </div>
        </div>

        {/* Session-only OWNER_SECRET_KEY input */}
        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600 shrink-0">
            <KeyRound className="w-4 h-4 text-slate-500" />
            <span className="font-semibold">OWNER_SECRET_KEY</span>
          </div>
          <input
            type="password"
            value={ownerKey}
            onChange={(e) => setOwnerKey(e.target.value)}
            autoComplete="off"
            placeholder={
              hasEnvOwnerKey
                ? 'ใช้ค่า OWNER_SECRET_KEY จากเซิร์ฟเวอร์อัตโนมัติ (หรือกรอกทับเฉพาะรอบนี้)'
                : 'กรอกคีย์ลับ OWNER_SECRET_KEY ที่ตั้งใน Script Properties ของลูกค้า (เก็บในหน่วยความจำเท่านั้น)'
            }
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>
        <p className="text-[11px] text-slate-400 mt-1.5">
          เพื่อความปลอดภัย คีย์ลับจะไม่ถูกบันทึกลงดิสก์หรือเบราว์เซอร์ และการตรวจสถานะชีตลูกค้าที่ถูกระงับจะไม่กระทบการทำงานของเครื่องหลักนี้
        </p>
      </div>

      {subscriptionEntitlement && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Subscription & Usage</h4>
              <p className="text-xs text-slate-500 mt-1">
                แพ็กเกจ {subscriptionEntitlement.planId.toUpperCase()} · สถานะ {subscriptionEntitlement.status}
              </p>
            </div>
            <a
              href="https://web-staging-del.pages.dev/#solution-pricing"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 text-[#0B3D91] text-xs font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              อัปเกรดแพ็กเกจ
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            {([
              ['Active Seats', subscriptionEntitlement.usage.activeSeats, subscriptionEntitlement.limits.activeSeats],
              ['AI calls / month', subscriptionEntitlement.usage.aiCallsThisMonth, subscriptionEntitlement.limits.aiCallsPerMonth],
              ['Storage (GB)', subscriptionEntitlement.usage.storageGb, subscriptionEntitlement.limits.storageGb],
            ] as const).map(([label, used, limit]) => (
              <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">{label}</span>
                  <span className="font-mono text-slate-900">{used} / {limit}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 mt-2 overflow-hidden">
                  <div
                    className={`h-full ${used >= limit ? 'bg-red-500' : 'bg-blue-600'}`}
                    style={{ width: `${Math.min(100, limit > 0 ? (used / limit) * 100 : 0)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {subscriptionInvoices.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">ประวัติใบแจ้งหนี้ / ใบเสร็จ</div>
              <div className="space-y-1.5">
                {subscriptionInvoices.slice(0, 5).map((invoice) => (
                  <div key={invoice.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-mono text-slate-600">{invoice.id}</span>
                    <span className="text-slate-500">{invoice.status} · ฿{(Number(invoice.amount) || 0).toLocaleString('th-TH')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Add Tenant Form */}
      {showAddForm && (
        <form onSubmit={handleAddTenant} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="text-sm font-bold text-slate-900">เพิ่มลูกค้าเช่าระบบเข้าคอนโซล</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อองค์กร / ชื่อลูกค้า *</label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="เช่น บจก. เอเพ็กซ์ วิศวกรรม"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Google Apps Script Web App URL (/exec) *</label>
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">หมายเหตุภายใน (ไม่บังคับ)</label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="เช่น แพ็กเกจ Pro รายเดือน 1,500 บาท ติดต่อคุณสมชาย"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={adding}
              className="px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              {adding ? 'กำลังบันทึก...' : 'บันทึกรายชื่อลูกค้า'}
            </button>
          </div>
        </form>
      )}

      {/* Tenant List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">กำลังโหลดรายชื่อลูกค้า...</div>
        ) : tenants.length === 0 ? (
          <div className="p-8 text-center">
            <Building2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700">ยังไม่มีลูกค้าในคอนโซล SaaS</div>
            <p className="text-xs text-slate-500 mt-1">
              กด &ldquo;เพิ่มลูกค้า / ชีตใหม่&rdquo; แล้ววางลิงก์ Web App (/exec) ของลูกค้า เพื่อตรวจสอบยอดใช้งานและควบคุมสิทธิ์จากหน้านี้
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {tenants.map((tenant) => {
              const b = tenant.lastBilling;
              const c = tenant.lastCounts;
              const isSuspended = b?.systemStatus === 'SUSPENDED';
              const payMeta = b ? PAYMENT_LABEL[b.paymentStatus] : null;
              const isBusy = syncingId === tenant.id;
              const isEditing = editingId === tenant.id;

              return (
                <div key={tenant.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{tenant.label}</span>
                        <span className="text-xs text-slate-400 font-mono">{tenant.id}</span>
                        {b && (
                          <span className={`text-xs font-semibold ${isSuspended ? 'text-red-600' : 'text-emerald-700'}`}>
                            · {isSuspended ? 'ถูกระงับ (SUSPENDED)' : 'เปิดใช้งาน (ACTIVE)'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate font-mono">{tenant.gasWebAppUrl}</div>
                      {b ? (
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                          <span>{CONTRACT_LABEL[b.contractType]}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            ฿{(b.monthlyFee || 0).toLocaleString('th-TH')}/เดือน
                          </span>
                          <span>·</span>
                          <span className={`font-semibold ${payMeta?.tone || 'text-slate-700'}`}>{payMeta?.text}</span>
                          {b.dueDate && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums">ครบกำหนด {b.dueDate}</span>
                            </>
                          )}
                          {b.lastPaidDate && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums">จ่ายล่าสุด {b.lastPaidDate}</span>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">ยังไม่เคยดึงข้อมูลสถานะ — กด &ldquo;ซิงก์สถานะ&rdquo; เพื่อตรวจสอบ</div>
                      )}
                      {c && (
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums pt-0.5">
                          งานซ่อม {c.repairs} · สต็อก {c.stockProducts} · ใบเสนอราคา {c.quotations} · พนักงาน {c.employees} · รับชำระ {c.payments}
                          {tenant.lastSyncedAt ? ` · อัปเดต ${tenant.lastSyncedAt}` : ''}
                        </div>
                      )}
                      {tenant.lastError && (
                        <div className="text-xs text-red-600 pt-0.5">ข้อผิดพลาดล่าสุด: {tenant.lastError}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleSyncTenant(tenant.id)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        ซิงก์สถานะ
                      </button>

                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : openEditBilling(tenant))}
                        disabled={isBusy}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {isEditing ? 'ปิดแก้ไขบิล' : 'แก้บิล / รับชำระ'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void handleControl(tenant, {
                            systemStatus: isSuspended ? 'ACTIVE' : 'SUSPENDED',
                          })
                        }
                        disabled={isBusy}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                          isSuspended ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-red-600 hover:bg-red-700'
                        }`}
                      >
                        {isSuspended ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                        {isSuspended ? 'เปิดใช้งาน' : 'ระงับระบบ'}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDeleteTenant(tenant.id, tenant.label)}
                        disabled={isBusy}
                        title="นำออกจากคอนโซล"
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Inline Billing Control Form */}
                  {isEditing && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">ประเภทสัญญา</label>
                          <select
                            value={editContractType}
                            onChange={(e) => setEditContractType(e.target.value as 'MONTHLY_SAAS' | 'ONE_TIME_SALE')}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="MONTHLY_SAAS">เช่ารายเดือน (SaaS)</option>
                            <option value="ONE_TIME_SALE">ขายขาด (One-Time)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">ค่าบริการ (บาท)</label>
                          <input
                            type="number"
                            min={0}
                            value={editFee}
                            onChange={(e) => setEditFee(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">วันครบกำหนด (YYYY-MM-DD)</label>
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => setEditDueDate(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">สถานะการชำระ</label>
                          <select
                            value={editPaymentStatus}
                            onChange={(e) => setEditPaymentStatus(e.target.value as 'PAID' | 'PENDING' | 'OVERDUE')}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="PAID">ชำระแล้ว (PAID)</option>
                            <option value="PENDING">รอชำระ (PENDING)</option>
                            <option value="OVERDUE">เกินกำหนด (OVERDUE)</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={editNote}
                          onChange={(e) => setEditNote(e.target.value)}
                          placeholder="หมายเหตุในแท็บ Owner_Billing ของลูกค้า"
                          className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            const today = new Date().toISOString().slice(0, 10);
                            void handleControl(tenant, {
                              contractType: editContractType,
                              monthlyFee: Math.max(0, Number(editFee) || 0),
                              dueDate: editDueDate,
                              paymentStatus: editPaymentStatus,
                              lastPaidDate: editPaymentStatus === 'PAID' ? today : b?.lastPaidDate || '',
                              systemStatus: editPaymentStatus === 'PAID' ? 'ACTIVE' : b?.systemStatus,
                              note: editNote,
                            });
                          }}
                          className="px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                          style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
                        >
                          บันทึกไปยังชีตลูกค้า
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
