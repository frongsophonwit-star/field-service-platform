import React, { useState } from 'react';
import {
  CheckCircle2,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import type { OwnerTenantRecord } from '../../types';
import {
  getControlRoleLabel,
  type ControlCenterRole,
  type ControlCenterUser,
} from '../../services/coreDataAdapter';
import { formatThaiDateTime, formatThaiNumber } from './formatters';

interface UsersRolesTabProps {
  users: ControlCenterUser[];
  tenants: OwnerTenantRecord[];
  loading: boolean;
  searchQuery: string;
  inFlightKeys: ReadonlySet<string>;
  onRefresh: () => Promise<void>;
  onCreateUser: (input: {
    name: string;
    pin: string;
    role: ControlCenterRole;
    active: boolean;
    tenantId?: string;
    tenantLabel?: string;
  }) => Promise<boolean>;
  onRequestUpdateUser: (
    user: ControlCenterUser,
    patch: { role?: ControlCenterRole; active?: boolean; tenantId?: string; tenantLabel?: string }
  ) => void;
}

const ROLE_BADGE: Record<ControlCenterRole, string> = {
  SUPER_ADMIN: 'bg-purple-100 text-purple-800 border-purple-200',
  TENANT_ADMIN: 'bg-blue-100 text-blue-800 border-blue-200',
  STAFF: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const UsersRolesTab: React.FC<UsersRolesTabProps> = ({
  users,
  tenants,
  loading,
  searchQuery,
  inFlightKeys,
  onRefresh,
  onCreateUser,
  onRequestUpdateUser,
}) => {
  const [roleFilter, setRoleFilter] = useState<ControlCenterRole | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newRole, setNewRole] = useState<ControlCenterRole>('STAFF');
  const [newTenantId, setNewTenantId] = useState('');

  const isCreating = inFlightKeys.has('user:create');
  const isRefreshing = inFlightKeys.has('users:refresh');

  const q = searchQuery.trim().toLowerCase();
  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (statusFilter === 'ACTIVE' && !u.active) return false;
    if (statusFilter === 'SUSPENDED' && u.active) return false;
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q) ||
      (u.tenantLabel || '').toLowerCase().includes(q) ||
      getControlRoleLabel(u.role).toLowerCase().includes(q)
    );
  });

  const superAdminCount = users.filter((u) => u.role === 'SUPER_ADMIN' && u.active).length;
  const tenantAdminCount = users.filter((u) => u.role === 'TENANT_ADMIN' && u.active).length;
  const activeCount = users.filter((u) => u.active).length;

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenant = tenants.find((t) => t.id === newTenantId);
    const ok = await onCreateUser({
      name: newName,
      pin: newPin,
      role: newRole,
      active: true,
      tenantId: tenant?.id,
      tenantLabel: tenant?.label,
    });
    if (ok) {
      setNewName('');
      setNewPin('');
      setNewRole('STAFF');
      setNewTenantId('');
      setShowCreate(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-[#0B3D91]" />
              ผู้ใช้งานและบทบาทสิทธิ์ (RBAC Control)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              จัดการระดับสิทธิ์ Super Admin / Tenant Admin / Staff และสถานะบัญชี (เปิดใช้งาน / ระงับบัญชี)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              รีเฟรชรายชื่อ
            </button>
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มผู้ใช้งาน
            </button>
          </div>
        </div>

        {/* Mini Role KPI + Filters */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              ทั้งหมด {formatThaiNumber(users.length)}
            </span>
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              เปิดใช้งาน {formatThaiNumber(activeCount)}
            </span>
            <span className="rounded-lg bg-purple-50 px-2.5 py-1 font-semibold text-purple-800">
              Super Admin {formatThaiNumber(superAdminCount)}
            </span>
            <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">
              Tenant Admin {formatThaiNumber(tenantAdminCount)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as ControlCenterRole | 'ALL')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">ทุกบทบาท</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="TENANT_ADMIN">Tenant Admin</option>
              <option value="STAFF">Staff</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">ทุกสถานะบัญชี</option>
              <option value="ACTIVE">เปิดใช้งาน (Active)</option>
              <option value="SUSPENDED">ระงับบัญชี (Suspended)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Add User Form */}
      {showCreate && (
        <form
          onSubmit={handleSubmitCreate}
          className="rounded-xl border border-blue-200 bg-white p-5 space-y-3"
        >
          <div className="text-sm font-bold text-slate-900">สร้างบัญชีผู้ใช้งานใหม่</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อผู้ใช้งาน *</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isCreating}
                placeholder="เช่น คุณวิชัย ศรีสุข"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">PIN 4 หลัก *</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                disabled={isCreating}
                placeholder="เช่น 4829"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">บทบาท (Role)</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as ControlCenterRole)}
                disabled={isCreating}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="TENANT_ADMIN">Tenant Admin</option>
                <option value="STAFF">Staff</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                สังกัดบริษัทลูกค้า (ไม่บังคับ)
              </label>
              <select
                value={newTenantId}
                onChange={(e) => setNewTenantId(e.target.value)}
                disabled={isCreating}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">ส่วนกลาง (Platform)</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              disabled={isCreating}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              {isCreating ? 'กำลังสร้างบัญชี...' : 'สร้างบัญชีผู้ใช้'}
            </button>
          </div>
        </form>
      )}

      {/* Users Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">กำลังโหลดรายชื่อผู้ใช้งาน...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            ไม่พบบัญชีผู้ใช้งานตามเงื่อนไขที่เลือก
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="px-4 py-3">ผู้ใช้งาน</th>
                  <th className="px-4 py-3">บทบาท (Role)</th>
                  <th className="px-4 py-3">ขอบเขตบริษัท</th>
                  <th className="px-4 py-3">สถานะบัญชี</th>
                  <th className="px-4 py-3 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((user) => {
                  const busy = inFlightKeys.has(`user:${user.id}`);
                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{user.name}</span>
                          {user.hasPin && (
                            <span
                              title="ตั้งรหัส PIN แล้ว"
                              className="inline-flex items-center text-emerald-600"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {user.id} · อัปเดต {formatThaiDateTime(user.updatedAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${ROLE_BADGE[user.role]}`}
                          >
                            {getControlRoleLabel(user.role)}
                          </span>
                          <select
                            aria-label={`เปลี่ยนบทบาทของ ${user.name}`}
                            value={user.role}
                            disabled={busy}
                            onChange={(e) =>
                              onRequestUpdateUser(user, {
                                role: e.target.value as ControlCenterRole,
                              })
                            }
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 disabled:opacity-50"
                          >
                            <option value="SUPER_ADMIN">Super Admin</option>
                            <option value="TENANT_ADMIN">Tenant Admin</option>
                            <option value="STAFF">Staff</option>
                          </select>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`กำหนดบริษัทให้ ${user.name}`}
                          value={user.tenantId || ''}
                          disabled={busy}
                          onChange={(e) => {
                            const tid = e.target.value;
                            const found = tenants.find((t) => t.id === tid);
                            onRequestUpdateUser(user, {
                              tenantId: tid,
                              tenantLabel: found?.label || '',
                            });
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 max-w-[180px] disabled:opacity-50"
                        >
                          <option value="">ส่วนกลาง (Platform)</option>
                          {tenants.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {user.active ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            เปิดใช้งาน
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                            <UserX className="h-3 w-3" />
                            ถูกระงับ
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRequestUpdateUser(user, { active: !user.active })}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                            user.active
                              ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                              : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          }`}
                        >
                          {user.active ? (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              {busy ? 'กำลังบันทึก...' : 'ระงับบัญชี'}
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              {busy ? 'กำลังบันทึก...' : 'เปิดบัญชี'}
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
