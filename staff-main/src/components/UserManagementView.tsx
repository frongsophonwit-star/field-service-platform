import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  ALL_APP_PERMISSIONS,
  PERMISSION_OPTIONS,
  type AppPermissionKey,
  type AppUser,
  type SystemFactoryResetResult,
  type UserAccessRole,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { FactoryResetDialog } from './FactoryResetDialog';
import {
  getUserPinStatusSummary,
  isLocalPinDuplicate,
  isValidPinFormat,
  normalizePinString,
} from '../utils/pinSecurity';
import { syncAccessRoleSelection } from '../utils/enterpriseLogic';

export interface UserFormPayload {
  name: string;
  pin?: string;
  accessRole: UserAccessRole;
  active: boolean;
  permissions: AppPermissionKey[];
  department?: string;
  phone?: string;
  specialty?: string;
}

interface UserManagementViewProps {
  users: AppUser[];
  currentUser: AppUser;
  sheetUsersSynced: boolean;
  onRefreshUsers: () => Promise<void>;
  onCreateUser: (payload: UserFormPayload & { pin: string }) => Promise<string | void>;
  onUpdateUser: (id: string, payload: Partial<UserFormPayload>) => Promise<string | void>;
  onDeleteUser: (id: string) => Promise<string | void>;
  onFactoryReset?: (
    mode: 'full' | 'users_only',
    confirmPhrase: string,
    options?: { initialPin?: string; ownerKey?: string }
  ) => Promise<SystemFactoryResetResult>;
}

const DEFAULT_STAFF_PERMISSIONS: AppPermissionKey[] = ['home', 'staff', 'form', 'portal'];

export const UserManagementView: React.FC<UserManagementViewProps> = ({
  users,
  currentUser,
  sheetUsersSynced,
  onRefreshUsers,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
  onFactoryReset,
}) => {
  const [keyword, setKeyword] = useState('');
  const [filterTab, setFilterTab] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'ADMIN'>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resettingUsers, setResettingUsers] = useState(false);

  // Add / Edit Form State
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [accessRole, setAccessRole] = useState<UserAccessRole>('Staff');
  const [active, setActive] = useState(true);
  const [permissions, setPermissions] = useState<AppPermissionKey[]>(DEFAULT_STAFF_PERMISSIONS);
  const [department, setDepartment] = useState('ฝ่ายอาคาร');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Instant toggle / delete state
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let adminCount = 0;
    let activeAdminCount = 0;
    for (const u of users) {
      if (u.active) activeCount++;
      else inactiveCount++;
      if (u.accessRole === 'Admin') {
        adminCount++;
        if (u.active) activeAdminCount++;
      }
    }
    return {
      total: users.length,
      activeCount,
      inactiveCount,
      adminCount,
      activeAdminCount,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return users.filter((u) => {
      if (filterTab === 'ACTIVE' && !u.active) return false;
      if (filterTab === 'INACTIVE' && u.active) return false;
      if (filterTab === 'ADMIN' && u.accessRole !== 'Admin') return false;
      if (!kw) return true;
      return `${u.name} ${u.accessRole} ${u.id}`.toLowerCase().includes(kw);
    });
  }, [users, keyword, filterTab]);

  const permissionLabelMap = useMemo(() => {
    const map = new Map<AppPermissionKey, string>();
    for (const opt of PERMISSION_OPTIONS) {
      map.set(opt.key, opt.label);
    }
    return map;
  }, []);

  const openCreateForm = () => {
    setEditingUser(null);
    setName('');
    setPin('');
    setShowPin(false);
    setAccessRole('Staff');
    setActive(true);
    setPermissions([...DEFAULT_STAFF_PERMISSIONS]);
    setDepartment('ฝ่ายอาคาร');
    setPhone('');
    setSpecialty('');
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (u: AppUser) => {
    setEditingUser(u);
    setName(u.name);
    setPin('');
    setShowPin(false);
    setAccessRole(u.accessRole);
    setActive(u.active);
    setPermissions(
      u.accessRole === 'Admin' ? [...ALL_APP_PERMISSIONS] : [...(u.permissions || [])]
    );
    setFormError('');
    setFormOpen(true);
  };

  const togglePermission = (key: AppPermissionKey) => {
    setPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleRoleChange = (nextRole: UserAccessRole) => {
    const synced = syncAccessRoleSelection({ nextRole, department });
    setAccessRole(synced.accessRole);
    setPermissions(synced.permissions);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFeedback(null);

    const trimmedName = name.trim();
    const cleanedPin = normalizePinString(pin);

    if (!trimmedName) {
      setFormError('กรุณาระบุชื่อผู้ใช้งานหรือชื่อพนักงาน');
      return;
    }

    if (!editingUser) {
      if (!isValidPinFormat(cleanedPin)) {
        setFormError('กรุณากำหนดรหัส PIN เป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
        return;
      }
      if (isLocalPinDuplicate(cleanedPin)) {
        setFormError('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
        return;
      }
    } else if (cleanedPin) {
      if (!isValidPinFormat(cleanedPin)) {
        setFormError('รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (หรือเว้นว่างไว้หากไม่เปลี่ยน)');
        return;
      }
      if (isLocalPinDuplicate(cleanedPin, editingUser.id)) {
        setFormError('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
        return;
      }
    }

    const finalPermissions =
      accessRole === 'Admin' ? [...ALL_APP_PERMISSIONS] : permissions;

    setSaving(true);
    try {
      if (editingUser) {
        const msg = await onUpdateUser(editingUser.id, {
          name: trimmedName,
          pin: cleanedPin || undefined,
          accessRole,
          active,
          permissions: finalPermissions,
        });
        setFeedback({ text: msg || `อัปเดตบัญชี "${trimmedName}" เรียบร้อยแล้ว` });
      } else {
        const msg = await onCreateUser({
          name: trimmedName,
          pin: cleanedPin,
          accessRole,
          active,
          permissions: finalPermissions,
          department: department.trim() || 'ฝ่ายอาคาร',
          phone: phone.trim() || undefined,
          specialty: specialty.trim() || undefined,
        });
        setFeedback({ text: msg || `เพิ่มบัญชี "${trimmedName}" และเพิ่มพนักงานเรียบร้อยแล้ว` });
      }
      setFormOpen(false);
      setEditingUser(null);
      setPin('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกข้อมูลผู้ใช้งานไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleActive = async (target: AppUser) => {
    setFeedback(null);
    setTogglingId(target.id);
    try {
      const nextActive = !target.active;
      const msg = await onUpdateUser(target.id, { active: nextActive });
      setFeedback({
        text:
          msg ||
          (nextActive
            ? `เปิดสิทธิ์การเข้าใช้งานให้ "${target.name}" แล้ว`
            : `ระงับสิทธิ์การเข้าใช้งานของ "${target.name}" ทันทีแล้ว`),
      });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะสิทธิ์ได้',
        isError: true,
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const msg = await onDeleteUser(deleteTarget.id);
      setFeedback({ text: msg || `ลบบัญชี "${deleteTarget.name}" ออกจากระบบแล้ว` });
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'ลบบัญชีผู้ใช้งานไม่สำเร็จ',
        isError: true,
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await onRefreshUsers();
      setFeedback({ text: 'รีเฟรชรายชื่อผู้ใช้งานและสิทธิ์ล่าสุดเรียบร้อยแล้ว' });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'ดึงรายชื่อผู้ใช้งานไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <section aria-label="สรุปบัญชีผู้ใช้งาน" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">ผู้ใช้งานทั้งหมด</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {stats.total}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">เปิดใช้งาน (Active)</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {stats.activeCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">ระงับสิทธิ์ (Inactive)</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-red-700 tabular-nums">
            {stats.inactiveCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">ผู้ดูแลระบบ (Admin)</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B3D91] tabular-nums">
            {stats.adminCount}
          </p>
        </div>
      </section>

      {/* Main Toolbar & User Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-[#1565C0]" />
              จัดการผู้ใช้งานและสิทธิ์การเข้าถึงเมนู (Admin)
            </h2>
            <p className="text-xs text-slate-500">
              เพิ่ม แก้ไข ลบรายชื่อพนักงาน กำหนดรหัส PIN (4–6 หลัก)ไม่ซ้ำกัน เปิด/ปิดสิทธิ์ทันที และเลือกเมนูที่แต่ละคนมองเห็นได้
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onFactoryReset && (
              <button
                type="button"
                data-testid="reset-single-admin-btn"
                onClick={() => setResetDialogOpen(true)}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                รีเซ็ตเหลือ Admin คนเดียว
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              รีเฟรชรายชื่อ
            </button>
            <button
              type="button"
              onClick={openCreateForm}
              data-testid="add-user-btn"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              เพิ่มผู้ใช้งานใหม่
            </button>
          </div>
        </div>

        {/* Single-Admin Mode Indicator Banner */}
        {stats.total === 1 && stats.adminCount === 1 && (
          <div
            data-testid="single-admin-mode-banner"
            className="mt-4 flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-950 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <div>
                <p className="font-bold text-emerald-900">
                  โหมดแอดมินคนเดียว (Single-Admin Mode) — พร้อมเริ่มนับ 1 ใหม่
                </p>
                <p className="mt-0.5 text-emerald-800">
                  ขณะนี้ระบบมีผู้ดูแลระบบเพียงบัญชีเดียวคือ{' '}
                  <strong className="font-mono">Admin (USR-ADMIN)</strong>{' '}
                  สามารถใช้งานครบทุกเมนูได้ทันที หรือกด &ldquo;เพิ่มผู้ใช้งานใหม่&rdquo; เมื่อต้องการเพิ่มพนักงานในอนาคต
                </p>
              </div>
            </div>
          </div>
        )}

        {!sheetUsersSynced && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-700">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#0B3D91]" />
            <p>
              ข้อมูลผู้ใช้งานและสิทธิ์ถูกบันทึกไว้บนเซิร์ฟเวอร์เรียบร้อยแล้ว — หากต้องการซิงก์แท็บ{' '}
              <strong className="font-bold text-slate-900">Users</strong> ลง Google Sheets ด้วย ให้คัดลอกโค้ด{' '}
              <strong className="font-bold text-slate-900">Code.gs</strong> เวอร์ชันล่าสุดในเมนูตั้งค่าแล้วกด Deploy เป็น New version
            </p>
          </div>
        )}

        {feedback && (
          <p
            role={feedback.isError ? 'alert' : 'status'}
            className={`mt-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
              feedback.isError
                ? 'border border-red-200 bg-red-50 text-red-700'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {feedback.text}
          </p>
        )}

        {/* Create / Edit User Form */}
        {formOpen && (
          <form
            onSubmit={handleSubmitForm}
            className="mt-5 space-y-5 rounded-2xl border border-[#1565C0]/30 bg-blue-50/30 p-4 sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingUser
                  ? `แก้ไขบัญชีผู้ใช้งาน: ${editingUser.name}`
                  : 'เพิ่มผู้ใช้งานและกำหนดสิทธิ์เมนูใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingUser(null);
                  setFormError('');
                }}
                aria-label="ปิดแบบฟอร์ม"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="user-name-input" className="block text-xs font-semibold text-slate-700">
                  ชื่อผู้ใช้งาน / ชื่อพนักงาน *
                </label>
                <input
                  id="user-name-input"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น ช่างสมชาย, พนักงานคลังเอ"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                />
              </div>

              <div>
                <label htmlFor="user-pin-input" className="block text-xs font-semibold text-slate-700">
                  รหัส PIN (4–6 หลัก) {editingUser ? '(เว้นว่างถ้าไม่เปลี่ยน)' : '*'}
                </label>
                <div className="relative mt-1">
                  <input
                    id="user-pin-input"
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => {
                      setFormError('');
                      setPin(normalizePinString(e.target.value));
                    }}
                    placeholder={editingUser ? 'เว้นว่างหากใช้ PIN เดิม' : 'ตัวเลข 4–6 หลัก เช่น 0619 หรือ 482916'}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 pr-10 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((v) => !v)}
                    aria-label={showPin ? 'ซ่อน PIN' : 'แสดง PIN'}
                    className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                  >
                    {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="user-role-select" className="block text-xs font-semibold text-slate-700">
                  ระดับสิทธิ์ (Role)
                </label>
                <select
                  id="user-role-select"
                  value={accessRole}
                  onChange={(e) => handleRoleChange(e.target.value as UserAccessRole)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
                >
                  <option value="Staff">Staff (พนักงานทั่วไป — จำกัดสิทธิ์ตามเมนู)</option>
                  <option value="Dept Head">Dept Head (หัวหน้าแผนก — จัดตารางกะและคุมงานแผนก)</option>
                  <option value="Admin">Admin (ผู้ดูแลระบบ — ควบคุมทุกเมนูและผู้ใช้)</option>
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700">
                  สถานะสิทธิ์เข้าใช้งาน
                </span>
                <div className="mt-1 flex min-h-[42px] items-center justify-between rounded-xl border border-slate-300 bg-white px-3">
                  <span
                    className={`text-xs font-bold ${active ? 'text-emerald-700' : 'text-red-700'}`}
                  >
                    {active ? 'เปิดใช้งาน (Active)' : 'ระงับสิทธิ์ (Inactive)'}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={active}
                    aria-label="เปิดหรือปิดสิทธิ์การใช้งานของบัญชีนี้"
                    onClick={() => setActive((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                      active ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                        active ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {!editingUser && (
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5">
                <p className="text-xs font-bold text-emerald-900">
                  เชื่อมข้อมูลเข้าสู่ระบบพนักงานอัตโนมัติ (แท็บ Employees)
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800">
                  เมื่อสร้างบัญชีนี้ ระบบจะเพิ่มรายชื่อเข้าสู่เมนู &quot;ระบบพนักงาน&quot; และรายชื่อช่างให้อัตโนมัติทันที
                </p>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="user-emp-dept" className="block text-[11px] font-semibold text-slate-700">
                      แผนก / ทีมสังกัด
                    </label>
                    <input
                      id="user-emp-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="เช่น ฝ่ายอาคาร"
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="user-emp-phone" className="block text-[11px] font-semibold text-slate-700">
                      เบอร์โทรศัพท์ติดต่อ (ไม่บังคับ)
                    </label>
                    <input
                      id="user-emp-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="เช่น 089-111-2233"
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="user-emp-specialty" className="block text-[11px] font-semibold text-slate-700">
                      ความถนัด / หน้าที่หลัก (ไม่บังคับ)
                    </label>
                    <input
                      id="user-emp-specialty"
                      type="text"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="เช่น งานซ่อมบำรุงทั่วไป / ระบบไฟฟ้า"
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Per-Menu Permissions Selector */}
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    กำหนดสิทธิ์การเข้าถึงเมนูแต่ละส่วน ({accessRole === 'Admin' ? 'ทุกเมนู' : `${permissions.length}/${PERMISSION_OPTIONS.length} เมนู`})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {accessRole === 'Admin'
                      ? 'บัญชีระดับ Admin สามารถเข้าถึงได้ทุกเมนู รวมถึงหน้าจัดการผู้ใช้งานและสิทธิ์'
                      : 'เมนูที่ไม่ได้ติ๊กเลือกจะถูกซ่อนออกจากหน้าจอของพนักงานคนนี้โดยอัตโนมัติ'}
                  </p>
                </div>

                {accessRole !== 'Admin' && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPermissions(['home', 'staff', 'form', 'portal'])}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      ชุดช่างหน้างาน
                    </button>
                    <button
                      type="button"
                      onClick={() => setPermissions(['home', 'strack', 'quotations', 'summary'])}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      ชุดคลัง/เสนอราคา
                    </button>
                    <button
                      type="button"
                      onClick={() => setPermissions([...ALL_APP_PERMISSIONS])}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#0B3D91] hover:bg-blue-100"
                    >
                      เลือกทั้งหมด
                    </button>
                    <button
                      type="button"
                      onClick={() => setPermissions([])}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-50"
                    >
                      ล้างทั้งหมด
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PERMISSION_OPTIONS.map((opt) => {
                  const checked =
                    accessRole === 'Admin' || permissions.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                        checked
                          ? 'border-[#1565C0]/40 bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      } ${accessRole === 'Admin' ? 'cursor-not-allowed opacity-80' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={accessRole === 'Admin'}
                        onChange={() => togglePermission(opt.key)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3D91] focus:ring-[#1565C0]"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900">{opt.label}</div>
                        <div className="text-[11px] leading-snug text-slate-500">
                          {opt.description}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {formError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingUser(null);
                  setFormError('');
                }}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                {saving
                  ? 'กำลังบันทึก...'
                  : editingUser
                    ? 'บันทึกการแก้ไขผู้ใช้งาน'
                    : 'สร้างบัญชีผู้ใช้งาน'}
              </button>
            </div>
          </form>
        )}

        {/* Search & Filter Strip */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="ค้นหาชื่อผู้ใช้งานหรือระดับสิทธิ์..."
              className="min-h-[42px] w-full rounded-xl border border-slate-300 pl-10 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
            />
          </div>

          <div
            className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
            role="tablist"
            aria-label="กรองบัญชีผู้ใช้งาน"
          >
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${stats.total})` },
                { id: 'ACTIVE', label: `เปิดใช้งาน (${stats.activeCount})` },
                { id: 'INACTIVE', label: `ระงับสิทธิ์ (${stats.inactiveCount})` },
                { id: 'ADMIN', label: `Admin (${stats.adminCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filterTab === tab.id}
                onClick={() => setFilterTab(tab.id)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                  filterTab === tab.id
                    ? 'bg-white text-[#0B3D91] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Users Cards Grid */}
      {filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          ไม่พบบัญชีผู้ใช้งานที่ตรงกับเงื่อนไขการค้นหา
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredUsers.map((u) => {
            const isSelf = u.id === currentUser.id;
            const isLastActiveAdmin =
              u.accessRole === 'Admin' && u.active && stats.activeAdminCount <= 1;
            const isToggling = togglingId === u.id;

            return (
              <article
                key={u.id}
                data-testid={`user-card-${u.id}`}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 transition ${
                  u.active
                    ? 'border-slate-200'
                    : 'border-red-200/80 bg-red-50/20'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-bold text-slate-900">
                          {u.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                            u.accessRole === 'Admin'
                              ? 'bg-[#0B3D91] text-white'
                              : u.accessRole === 'Dept Head'
                                ? 'border border-indigo-200 bg-indigo-50 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {u.accessRole === 'Admin' ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : (
                            <UserCheck className="h-3 w-3" />
                          )}
                          {u.accessRole}
                        </span>
                        {isSelf && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            กำลังล็อกอินอยู่
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        {(() => {
                          const pinSummary = getUserPinStatusSummary({
                            userId: u.id,
                            hasPin: u.hasPin,
                            active: u.active,
                          });
                          const badgeTone =
                            pinSummary.kind === 'LOCKED'
                              ? 'bg-red-50 text-red-700 border-red-200'
                              : pinSummary.kind === 'TEMPORARY'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : pinSummary.kind === 'SET'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200';
                          return (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeTone}`}
                            >
                              <KeyRound className="h-3 w-3" />
                              PIN: {pinSummary.label}
                            </span>
                          );
                        })()}
                        <span aria-hidden="true">·</span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            u.active ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {u.active ? (
                            <>
                              <UserCheck className="h-3.5 w-3.5" />
                              เปิดใช้งาน (Active)
                            </>
                          ) : (
                            <>
                              <UserX className="h-3.5 w-3.5" />
                              ระงับสิทธิ์ (Inactive)
                            </>
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Instant Active / Inactive Switch */}
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={u.active}
                        aria-label={`เปิดหรือปิดสิทธิ์การใช้งานของ ${u.name}`}
                        disabled={isToggling || isLastActiveAdmin}
                        onClick={() => void handleQuickToggleActive(u)}
                        title={
                          isLastActiveAdmin
                            ? 'ไม่สามารถปิดสิทธิ์ Admin คนสุดท้ายที่เปิดใช้งานอยู่ได้'
                            : u.active
                              ? 'กดเพื่อระงับสิทธิ์ทันที'
                              : 'กดเพื่ออนุมัติสิทธิ์เข้าใช้งาน'
                        }
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          u.active ? 'bg-emerald-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                            u.active ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {isToggling ? 'กำลังอัปเดต...' : u.active ? 'อนุมัติแล้ว' : 'ถูกระงับ'}
                      </span>
                    </div>
                  </div>

                  {/* Assigned Menu Permissions */}
                  <div className="mt-3.5 border-t border-slate-100 pt-3">
                    <p className="text-[11px] font-semibold text-slate-500">
                      สิทธิ์การเข้าถึงเมนู:
                    </p>
                    {u.accessRole === 'Admin' ? (
                      <p className="mt-1 text-xs font-semibold text-[#0B3D91]">
                        เข้าถึงได้ครบทุกเมนู + จัดการผู้ใช้งานและสิทธิ์ทั้งหมด
                      </p>
                    ) : u.permissions.length === 0 ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        ยังไม่ได้กำหนดสิทธิ์เมนูใดๆ
                      </p>
                    ) : (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {u.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {permissionLabelMap.get(perm) || perm}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => openEditForm(u)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    แก้ไข / เปลี่ยน PIN &amp; สิทธิ์
                  </button>

                  {!isSelf && !isLastActiveAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบ
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบบัญชีผู้ใช้งาน"
        description={
          deleteTarget
            ? `คุณต้องการลบบัญชี "${deleteTarget.name}" (${deleteTarget.accessRole}) ออกจากระบบใช่หรือไม่`
            : ''
        }
        details={[
          'บัญชีที่ถูกลบจะไม่สามารถใช้รหัส PIN เดิมเข้าสู่ระบบได้อีกต่อไป',
          'หากต้องการเพียงระงับชั่วคราวโดยไม่ลบรายชื่อ สามารถกดสวิตช์ปิดสิทธิ์ (Inactive) แทนได้',
        ]}
        confirmLabel="ยืนยันลบบัญชี"
        cancelLabel="ยกเลิก"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {onFactoryReset && (
        <FactoryResetDialog
          open={resetDialogOpen}
          mode="users_only"
          busy={resettingUsers}
          onConfirm={async (confirmPhrase, options) => {
            setResettingUsers(true);
            setFeedback(null);
            try {
              const res = await onFactoryReset('users_only', confirmPhrase, options);
              setResetDialogOpen(false);
              setFeedback({
                text: `รีเซ็ตผู้ใช้งานเหลือ Admin (USR-ADMIN) คนเดียวเรียบร้อยแล้ว (ลบผู้ใช้เดิม ${res.clearedCounts.removedUsers} บัญชี, พนักงาน ${res.clearedCounts.removedEmployees} รายชื่อ) — ${res.gasMessage}`,
              });
            } catch (err) {
              setResetDialogOpen(false);
              setFeedback({
                text:
                  err instanceof Error
                    ? err.message
                    : 'ไม่สามารถรีเซ็ตผู้ใช้งานเหลือ Admin คนเดียวได้',
                isError: true,
              });
            } finally {
              setResettingUsers(false);
            }
          }}
          onCancel={() => {
            if (!resettingUsers) setResetDialogOpen(false);
          }}
        />
      )}
    </div>
  );
};
