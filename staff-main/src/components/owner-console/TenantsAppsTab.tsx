import React, { useState } from 'react';
import {
  Building2,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import type { OwnerTenantRecord } from '../../types';
import {
  SUB_APP_DEFINITIONS,
  defaultTenantAppFlags,
  type SubAppKey,
  type TenantAppState,
  type TenantControlPatch,
} from '../../services/coreDataAdapter';
import { formatThaiBaht, formatThaiNumber } from './formatters';

interface TenantsAppsTabProps {
  tenants: OwnerTenantRecord[];
  tenantApps: Record<string, TenantAppState>;
  hasEnvOwnerKey: boolean;
  ownerKey: string;
  onChangeOwnerKey: (val: string) => void;
  loading: boolean;
  inFlightKeys: ReadonlySet<string>;
  onAddTenant: (input: { label: string; gasWebAppUrl: string; notes?: string }) => Promise<boolean>;
  onSyncTenant: (tenantId: string) => Promise<void>;
  onSyncAll: () => Promise<void>;
  onUpdateBilling: (tenant: OwnerTenantRecord, patch: TenantControlPatch) => Promise<boolean>;
  onRequestToggleTenantStatus: (tenant: OwnerTenantRecord, nextStatus: 'ACTIVE' | 'SUSPENDED') => void;
  onRequestDeleteTenant: (tenant: OwnerTenantRecord) => void;
  onRequestToggleAppFlag: (tenant: OwnerTenantRecord, appKey: SubAppKey, nextEnabled: boolean) => void;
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

export const TenantsAppsTab: React.FC<TenantsAppsTabProps> = ({
  tenants,
  tenantApps,
  hasEnvOwnerKey,
  ownerKey,
  onChangeOwnerKey,
  loading,
  inFlightKeys,
  onAddTenant,
  onSyncTenant,
  onSyncAll,
  onUpdateBilling,
  onRequestToggleTenantStatus,
  onRequestDeleteTenant,
  onRequestToggleAppFlag,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Inline billing editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFee, setEditFee] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<'PAID' | 'PENDING' | 'OVERDUE'>('PAID');
  const [editContractType, setEditContractType] = useState<'MONTHLY_SAAS' | 'ONE_TIME_SALE'>('MONTHLY_SAAS');
  const [editNote, setEditNote] = useState('');

  const isAdding = inFlightKeys.has('tenant:add');
  const isSyncingAll = inFlightKeys.has('tenant:sync_all');

  const handleSubmitAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onAddTenant({
      label: newLabel,
      gasWebAppUrl: newUrl,
      notes: newNotes || undefined,
    });
    if (ok) {
      setNewLabel('');
      setNewUrl('');
      setNewNotes('');
      setShowAddForm(false);
    }
  };

  const openEditBilling = (tenant: OwnerTenantRecord) => {
    const b = tenant.lastBilling;
    setEditingId(tenant.id);
    setEditFee(String(Number(b?.monthlyFee) || 0));
    setEditDueDate(b?.dueDate || '');
    setEditPaymentStatus(b?.paymentStatus || 'PAID');
    setEditContractType(b?.contractType || 'MONTHLY_SAAS');
    setEditNote(b?.note || '');
  };

  return (
    <div className="space-y-4">
      {/* Toolbar + OWNER_SECRET_KEY */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              รายชื่อบริษัทลูกค้า & สวิตช์โมดูลแอปย่อย (Feature Flags)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              เปิด/ปิดโมดูล Web, Staff, Diag และ OBD2 แยกรายบริษัท พร้อม Step-up Confirmation เมื่อปิดโมดูลหลักหรือระงับบริษัท
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onSyncAll()}
              disabled={isSyncingAll || tenants.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncingAll ? 'animate-spin' : ''}`} />
              ซิงก์ทุกบริษัท
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มบริษัทลูกค้า
            </button>
          </div>
        </div>

        {/* Session-only OWNER_SECRET_KEY */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 shrink-0">
            <KeyRound className="h-4 w-4 text-slate-400" />
            <span>OWNER_SECRET_KEY</span>
          </div>
          <input
            type="password"
            value={ownerKey}
            onChange={(e) => onChangeOwnerKey(e.target.value)}
            autoComplete="off"
            placeholder={
              hasEnvOwnerKey
                ? 'ใช้คีย์ลับจากเซิร์ฟเวอร์อัตโนมัติ (หรือกรอกทับเฉพาะรอบนี้ — ไม่บันทึกลงดิสก์)'
                : 'กรอก OWNER_SECRET_KEY ของชีตลูกค้า (เก็บในหน่วยความจำเท่านั้น)'
            }
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Add Tenant Form */}
      {showAddForm && (
        <form
          onSubmit={handleSubmitAdd}
          className="rounded-xl border border-blue-200 bg-white p-5 space-y-3 shadow-xs"
        >
          <div className="text-sm font-bold text-slate-900">เพิ่มบริษัทลูกค้าเข้า Control Center</div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อองค์กร / บริษัทลูกค้า *
              </label>
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                disabled={isAdding}
                placeholder="เช่น บจก. เอเพ็กซ์ วิศวกรรม"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:bg-slate-100"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Google Apps Script Web App URL (/exec) *
              </label>
              <input
                type="url"
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                disabled={isAdding}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono focus:border-blue-500 focus:outline-none disabled:bg-slate-100"
                required
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              หมายเหตุภายใน (ไม่บังคับ)
            </label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              disabled={isAdding}
              placeholder="เช่น แพ็กเกจ Enterprise · ผู้ดูแลคุณสมชาย"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none disabled:bg-slate-100"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              disabled={isAdding}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isAdding}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              {isAdding ? 'กำลังบันทึก...' : 'บันทึกบริษัทลูกค้า'}
            </button>
          </div>
        </form>
      )}

      {/* Tenants List */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">กำลังโหลดข้อมูลบริษัทลูกค้า...</div>
        ) : tenants.length === 0 ? (
          <div className="p-10 text-center">
            <Building2 className="h-8 w-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700">ไม่พบบริษัทลูกค้าตามเงื่อนไข</div>
            <p className="text-xs text-slate-500 mt-1">
              กด &ldquo;เพิ่มบริษัทลูกค้า&rdquo; หรือเคลียร์ช่องค้นหาด้านบนเพื่อดูรายชื่อทั้งหมด
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {tenants.map((tenant) => {
              const b = tenant.lastBilling;
              const c = tenant.lastCounts;
              const isSuspended = b?.systemStatus === 'SUSPENDED';
              const payMeta = b ? PAYMENT_LABEL[b.paymentStatus] : null;
              const isTenantBusy =
                inFlightKeys.has(`tenant:${tenant.id}`) ||
                inFlightKeys.has(`tenant:sync:${tenant.id}`);
              const isEditing = editingId === tenant.id;
              const flags = tenantApps[tenant.id]?.flags || defaultTenantAppFlags();

              return (
                <div key={tenant.id} className="p-4 sm:p-5 space-y-4">
                  {/* Tenant Header & Actions */}
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{tenant.label}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono text-slate-600">
                          {tenant.id}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            isSuspended
                              ? 'bg-red-100 text-red-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isSuspended ? 'SUSPENDED' : 'ACTIVE'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate font-mono">
                        {tenant.gasWebAppUrl}
                      </div>
                      {b ? (
                        <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5">
                          <span>{CONTRACT_LABEL[b.contractType]}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800">
                            {formatThaiBaht(b.monthlyFee)}/เดือน
                          </span>
                          <span>·</span>
                          <span className={`font-semibold ${payMeta?.tone || 'text-slate-700'}`}>
                            {payMeta?.text}
                          </span>
                          {b.dueDate && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums">ครบกำหนด {b.dueDate}</span>
                            </>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400">
                          ยังไม่เคยซิงก์สถานะบิล — กด &ldquo;ซิงก์&rdquo; เพื่อดึงข้อมูลล่าสุด
                        </div>
                      )}
                      {c && (
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          งานซ่อม {formatThaiNumber(c.repairs)} · สต็อก {formatThaiNumber(c.stockProducts)} · ใบเสนอราคา{' '}
                          {formatThaiNumber(c.quotations)} · พนักงาน {formatThaiNumber(c.employees)} · รับชำระ{' '}
                          {formatThaiNumber(c.payments)}
                        </div>
                      )}
                      {tenant.lastError && (
                        <div className="text-xs text-red-600 font-medium">
                          Error ล่าสุด: {tenant.lastError}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void onSyncTenant(tenant.id)}
                        disabled={isTenantBusy}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isTenantBusy ? 'animate-spin' : ''}`} />
                        ซิงก์
                      </button>

                      <button
                        type="button"
                        onClick={() => (isEditing ? setEditingId(null) : openEditBilling(tenant))}
                        disabled={isTenantBusy}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {isEditing ? 'ปิดแก้บิล' : 'แก้บิล'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onRequestToggleTenantStatus(tenant, isSuspended ? 'ACTIVE' : 'SUSPENDED')
                        }
                        disabled={isTenantBusy}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                          isSuspended
                            ? 'bg-emerald-600 hover:bg-emerald-700'
                            : 'bg-red-600 hover:bg-red-700'
                        }`}
                      >
                        {isSuspended ? (
                          <PlayCircle className="h-3.5 w-3.5" />
                        ) : (
                          <PauseCircle className="h-3.5 w-3.5" />
                        )}
                        {isSuspended ? 'เปิดบริษัท' : 'ระงับบริษัท'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onRequestDeleteTenant(tenant)}
                        disabled={isTenantBusy}
                        title="นำบริษัทออกจากคอนโซล"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:border-red-200 hover:text-red-600 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Per-Tenant Sub-App Feature Flag Toggles */}
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                        <Shield className="h-3.5 w-3.5 text-[#0B3D91]" />
                        โมดูลแอปย่อยที่เปิดให้บริษัทนี้ (Feature Flags)
                      </div>
                      {tenantApps[tenant.id]?.updatedBy && (
                        <span className="text-[10px] text-slate-400">
                          แก้ล่าสุดโดย {tenantApps[tenant.id].updatedBy}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
                      {SUB_APP_DEFINITIONS.map((app) => {
                        const enabled = Boolean(flags[app.key]);
                        const flagBusy = inFlightKeys.has(`app:${tenant.id}:${app.key}`);
                        return (
                          <div
                            key={app.key}
                            className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition ${
                              enabled
                                ? 'border-blue-200 bg-white'
                                : 'border-slate-200 bg-slate-100/70'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {app.shortLabel}
                                </span>
                                {app.isCore && (
                                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800">
                                    CORE
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate" title={app.description}>
                                {app.label}
                              </div>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={enabled}
                              aria-label={`${enabled ? 'ปิด' : 'เปิด'}โมดูล ${app.label} ของ ${tenant.label}`}
                              disabled={flagBusy || isTenantBusy}
                              onClick={() => onRequestToggleAppFlag(tenant, app.key, !enabled)}
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                                enabled ? 'bg-[#0B3D91]' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                  enabled ? 'translate-x-6' : 'translate-x-1'
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Inline Billing Editor */}
                  {isEditing && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            ประเภทสัญญา
                          </label>
                          <select
                            value={editContractType}
                            onChange={(e) =>
                              setEditContractType(e.target.value as 'MONTHLY_SAAS' | 'ONE_TIME_SALE')
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <option value="MONTHLY_SAAS">เช่ารายเดือน (SaaS)</option>
                            <option value="ONE_TIME_SALE">ขายขาด (One-Time)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            ค่าบริการ (บาท)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={editFee}
                            onChange={(e) => setEditFee(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            วันครบกำหนด
                          </label>
                          <input
                            type="date"
                            value={editDueDate}
                            onChange={(e) => setEditDueDate(e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            สถานะการชำระ
                          </label>
                          <select
                            value={editPaymentStatus}
                            onChange={(e) =>
                              setEditPaymentStatus(e.target.value as 'PAID' | 'PENDING' | 'OVERDUE')
                            }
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
                          disabled={isTenantBusy}
                          onClick={async () => {
                            const today = new Date().toISOString().slice(0, 10);
                            const ok = await onUpdateBilling(tenant, {
                              contractType: editContractType,
                              monthlyFee: Math.max(0, Number(editFee) || 0),
                              dueDate: editDueDate,
                              paymentStatus: editPaymentStatus,
                              lastPaidDate:
                                editPaymentStatus === 'PAID' ? today : b?.lastPaidDate || '',
                              systemStatus:
                                editPaymentStatus === 'PAID' ? 'ACTIVE' : b?.systemStatus,
                              note: editNote,
                            });
                            if (ok) setEditingId(null);
                          }}
                          className="shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                          style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
                        >
                          {isTenantBusy ? 'กำลังบันทึก...' : 'บันทึกข้อมูลบิล'}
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
