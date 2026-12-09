import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_APP_PERMISSIONS,
  PERMISSION_OPTIONS,
  type AppPermissionKey,
  type DepartmentConfig,
  type Employee,
  type GranularPermissions,
  type UserAccessRole,
  type WorkShift,
} from '../types';
import {
  CAREER_TRACK_PRESETS,
  inferDepartmentRolePreset,
  normalizeGranularPermissions,
  repairLegacyDepartments,
} from '../utils/enterpriseLogic';
import { ConfirmDialog } from './ConfirmDialog';

export interface DepartmentDraftPayload {
  name: string;
  defaultAccessRole: UserAccessRole;
  defaultPermissions: AppPermissionKey[];
  defaultGranular?: GranularPermissions;
  defaultShiftId?: string;
  applyToMembers?: boolean;
}

interface DepartmentSyncPanelProps {
  departments: DepartmentConfig[];
  workShifts: WorkShift[];
  employees?: Employee[];
  isAdmin: boolean;
  onCreateDepartment: (payload: DepartmentDraftPayload) => Promise<{ gasSynced?: boolean } | void>;
  onUpdateDepartment: (
    id: string,
    payload: Partial<DepartmentDraftPayload>
  ) => Promise<{ updatedMembersCount?: number; gasSynced?: boolean } | void>;
  onDeleteDepartment: (id: string) => Promise<void>;
  onResetStandardDepartments?: () => Promise<void>;
}

const ROLE_OPTIONS: Array<{ value: UserAccessRole; label: string }> = [
  { value: 'Staff', label: 'Staff (พนักงานตามสิทธิ์เมนู)' },
  { value: 'Dept Head', label: 'Dept Head (หัวหน้าแผนก — จัดตารางกะและคุมงานแผนก)' },
  { value: 'Admin', label: 'Admin (ผู้ดูแลระบบทั้งหมด)' },
];

export const DepartmentSyncPanel: React.FC<DepartmentSyncPanelProps> = ({
  departments,
  workShifts,
  employees = [],
  isAdmin,
  onCreateDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onResetStandardDepartments,
}) => {
  const repairedDepartments = useMemo(() => repairLegacyDepartments(departments), [departments]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentConfig | null>(null);
  const [name, setName] = useState('');
  const [defaultAccessRole, setDefaultAccessRole] = useState<UserAccessRole>('Staff');
  const [defaultPermissions, setDefaultPermissions] = useState<AppPermissionKey[]>([
    'home',
    'staff',
    'form',
    'portal',
  ]);
  const [defaultGranular, setDefaultGranular] = useState<GranularPermissions>(() =>
    normalizeGranularPermissions(undefined, 'Staff')
  );
  const [defaultShiftId, setDefaultShiftId] = useState('SHIFT-DAY');
  const [applyToMembers, setApplyToMembers] = useState(false);
  const [userEditedPerms, setUserEditedPerms] = useState(false);
  const [userEditedGranular, setUserEditedGranular] = useState(false);
  const [autoMatchedLabel, setAutoMatchedLabel] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [resettingStd, setResettingStd] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingSyncPayload, setPendingSyncPayload] = useState<DepartmentDraftPayload | null>(null);

  const memberCountByDept = useMemo(() => {
    const map = new Map<string, number>();
    for (const emp of employees) {
      if (emp.id === 'EMP-ADMIN' || emp.userId === 'USR-ADMIN') continue;
      const key = (emp.department || '').trim().toLowerCase();
      if (!key) continue;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [employees]);

  const editingAffectedCount = useMemo(() => {
    if (!editingDept) return 0;
    const oldKey = editingDept.name.trim().toLowerCase();
    const newKey = name.trim().toLowerCase();
    if (!newKey || newKey === oldKey) {
      return memberCountByDept.get(oldKey) || 0;
    }
    return employees.filter(
      (e) =>
        e.id !== 'EMP-ADMIN' &&
        e.userId !== 'USR-ADMIN' &&
        ((e.department || '').trim().toLowerCase() === oldKey ||
          (e.department || '').trim().toLowerCase() === newKey)
    ).length;
  }, [editingDept, name, memberCountByDept, employees]);

  const openNewForm = () => {
    setEditingDept(null);
    setName('');
    setDefaultAccessRole('Staff');
    setDefaultPermissions(['home', 'staff', 'form', 'portal']);
    setDefaultGranular(normalizeGranularPermissions(undefined, 'Staff'));
    setDefaultShiftId(workShifts.find((s) => s.isDefault)?.id || workShifts[0]?.id || 'SHIFT-DAY');
    setApplyToMembers(false);
    setUserEditedPerms(false);
    setUserEditedGranular(false);
    setAutoMatchedLabel(null);
    setError('');
    setFormOpen(true);
  };

  const openEditForm = (dept: DepartmentConfig) => {
    setEditingDept(dept);
    setName(dept.name);
    setDefaultAccessRole(dept.defaultAccessRole);
    setDefaultPermissions(
      dept.defaultAccessRole === 'Admin'
        ? [...ALL_APP_PERMISSIONS]
        : [...(dept.defaultPermissions || ['home', 'staff', 'form', 'portal'])]
    );
    setDefaultGranular(
      normalizeGranularPermissions(dept.defaultGranular, dept.defaultAccessRole)
    );
    setDefaultShiftId(dept.defaultShiftId || 'SHIFT-DAY');
    // Default false so admin intentionally opts in before bulk-updating members
    setApplyToMembers(false);
    setUserEditedPerms(false);
    setUserEditedGranular(false);
    setAutoMatchedLabel(null);
    setError('');
    setFormOpen(true);
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    const trimmed = nextName.trim();
    if (trimmed.length < 2) {
      setAutoMatchedLabel(null);
      return;
    }
    // Auto-select menu & granular RBAC while preserving any manual ticks the admin already made
    const inferred = inferDepartmentRolePreset(trimmed);
    if (!inferred) {
      setAutoMatchedLabel(null);
      return;
    }
    const matchedPreset = CAREER_TRACK_PRESETS.find((p) => p.id === inferred.presetId);
    setAutoMatchedLabel(matchedPreset?.label || null);
    if (!userEditedPerms && !userEditedGranular) {
      setDefaultAccessRole(inferred.accessRole);
    }
    if (!userEditedPerms) {
      setDefaultPermissions(
        inferred.accessRole === 'Admin'
          ? [...ALL_APP_PERMISSIONS]
          : [...inferred.permissions]
      );
    }
    if (!userEditedGranular) {
      setDefaultGranular(
        normalizeGranularPermissions(inferred.granular, inferred.accessRole)
      );
    }
  };

  const handleApplyCareerPreset = (presetId: string) => {
    const preset = CAREER_TRACK_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDefaultAccessRole(preset.accessRole);
    setDefaultPermissions(
      preset.accessRole === 'Admin' ? [...ALL_APP_PERMISSIONS] : [...preset.permissions]
    );
    setDefaultGranular(normalizeGranularPermissions(preset.granular, preset.accessRole));
    setUserEditedPerms(false);
    setUserEditedGranular(false);
    setAutoMatchedLabel(preset.label);
  };

  const togglePerm = (key: AppPermissionKey) => {
    setUserEditedPerms(true);
    setDefaultPermissions((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleResetStandard = async () => {
    if (!onResetStandardDepartments) return;
    setResettingStd(true);
    setError('');
    setFeedback(null);
    try {
      await onResetStandardDepartments();
      setFeedback('โหลดโครงสร้างแผนกมาตรฐานองค์กรครบ 8 แผนก พร้อมสิทธิ์เริ่มต้นเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดแผนกมาตรฐานไม่สำเร็จ');
    } finally {
      setResettingStd(false);
    }
  };

  const executeSave = async (payload: DepartmentDraftPayload) => {
    setSaving(true);
    setError('');
    setFeedback(null);
    try {
      if (editingDept) {
        const res = await onUpdateDepartment(editingDept.id, payload);
        const syncedMembers = res?.updatedMembersCount || 0;
        setFeedback(
          `อัปเดตแผนก "${payload.name}" และซิงก์ลง Settings อัตโนมัติแล้ว${
            payload.applyToMembers
              ? ` (อัปเดตสิทธิ์และกะเริ่มต้นให้พนักงานในแผนก ${syncedMembers} คน · ยกเว้น EMP-ADMIN)`
              : ''
          }`
        );
      } else {
        await onCreateDepartment(payload);
        setFeedback(
          `เพิ่มแผนก "${payload.name}" พร้อมซิงก์รายชื่อแผนกและสิทธิ์เข้า Settings และทุกหน้าฟอร์มอัตโนมัติแล้ว`
        );
      }
      setFormOpen(false);
      setEditingDept(null);
      setPendingSyncPayload(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกแผนกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback(null);
    if (!name.trim() || name.trim().length < 2) {
      setError('กรุณาระบุชื่อแผนกอย่างน้อย 2 ตัวอักษร');
      return;
    }
    const payload: DepartmentDraftPayload = {
      name: name.trim(),
      defaultAccessRole,
      defaultPermissions:
        defaultAccessRole === 'Admin' ? [...ALL_APP_PERMISSIONS] : defaultPermissions,
      defaultGranular: normalizeGranularPermissions(defaultGranular, defaultAccessRole),
      defaultShiftId,
      applyToMembers: editingDept ? applyToMembers : undefined,
    };

    if (editingDept && applyToMembers) {
      setPendingSyncPayload(payload);
      return;
    }
    await executeSave(payload);
  };

  const handleDelete = async (dept: DepartmentConfig) => {
    setError('');
    setFeedback(null);
    try {
      await onDeleteDepartment(dept.id);
      setFeedback(`ลบแผนก "${dept.name}" และซิงก์ Settings เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบแผนกไม่สำเร็จ');
    }
  };

  const shiftMap = new Map(workShifts.map((s) => [s.id, s]));
  const permLabelMap = new Map(PERMISSION_OPTIONS.map((p) => [p.key, p.label]));

  const roleBadgeClass = (role: UserAccessRole) => {
    if (role === 'Admin') return 'bg-[#0B3D91] text-white';
    if (role === 'Dept Head') return 'border border-indigo-200 bg-indigo-50 text-indigo-800';
    return 'bg-[#F4F7FB] text-[#0B3D91]';
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Building2 className="h-5 w-5 text-[#1565C0]" />
            แผนกและสิทธิ์เริ่มต้นอัตโนมัติ (Auto Department &amp; Granular RBAC)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            พิมพ์ชื่อแผนกแล้วระบบจะช่วยติ๊กสิทธิ์เมนูและสิทธิ์เชิงลึกตามสายงานให้อัตโนมัติ รองรับ 3 ระดับ (Admin / Dept Head / Staff) และซิงก์เข้า{' '}
            <strong className="font-mono text-slate-700">Settings</strong> ทันที
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            {onResetStandardDepartments && (
              <button
                type="button"
                disabled={resettingStd}
                onClick={() => void handleResetStandard()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-100/80 whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                <Building2 className="h-4 w-4" />
                {resettingStd ? 'กำลังโหลด...' : 'โหลดแผนกมาตรฐานบริษัท 8 แผนก'}
              </button>
            )}
            <button
              type="button"
              onClick={openNewForm}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              เพิ่มแผนกใหม่ (ซิงก์ทันที)
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-blue-200/80 bg-[#F4F7FB] px-3.5 py-2.5 text-xs text-[#0B3D91]">
        <RefreshCw className="h-4 w-4 shrink-0 text-[#1565C0]" />
        <span>
          เชื่อมต่อ Auto-Sync อยู่ทั้งหมด <strong className="font-mono">{repairedDepartments.length}</strong> แผนก ·
          เมื่อเลือกแผนกในหน้าพนักงาน ระบบจะดึงสิทธิ์และกะเริ่มต้นไปกรอกให้อัตโนมัติ (ยกเว้น EMP-ADMIN)
        </span>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-emerald-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {error && !formOpen && (
        <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {error}
        </p>
      )}

      {isAdmin && formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#1565C0]/30 bg-[#F4F7FB] p-4 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
            <h3 className="text-sm font-bold text-[#0B3D91]">
              {editingDept ? `แก้ไขแผนก & สิทธิ์: ${editingDept.name}` : 'เพิ่มแผนกใหม่พร้อมกำหนดสิทธิ์เริ่มต้น'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg p-1 text-slate-500 hover:bg-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">ชื่อแผนก / หน่วยงาน *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="เช่น ฝ่ายซ่อมบำรุง / คลังอะไหล่ / บัญชี / หัวหน้าแผนก"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
              />
              {autoMatchedLabel && (
                <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#1565C0]">
                  <Sparkles className="h-3 w-3" />
                  เลือกชุดสิทธิ์อัตโนมัติ: {autoMatchedLabel}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">ระดับสิทธิ์เริ่มต้น (3 ระดับ)</label>
              <select
                value={defaultAccessRole}
                onChange={(e) => {
                  const raw = e.target.value;
                  const next: UserAccessRole =
                    raw === 'Admin' ? 'Admin' : raw === 'Dept Head' ? 'Dept Head' : 'Staff';
                  setDefaultAccessRole(next);
                  if (next === 'Admin') {
                    setDefaultPermissions([...ALL_APP_PERMISSIONS]);
                  }
                  if (!userEditedGranular) {
                    setDefaultGranular(normalizeGranularPermissions(undefined, next));
                  }
                }}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">กะทำงานเริ่มต้นของแผนก</label>
              <select
                value={defaultShiftId}
                onChange={(e) => setDefaultShiftId(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
              >
                {workShifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}–{s.endTime}{s.isOvernight ? ' ข้ามคืน' : ''})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 8 Career Track Preset Chips */}
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-slate-700">
              ชุดสิทธิ์มาตรฐานตามสายงาน (กดเลือก 1 คลิก — ปรับแต่งเพิ่มเติมได้ด้านล่าง)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {CAREER_TRACK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyCareerPreset(preset.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 transition cursor-pointer"
                >
                  <span>{preset.label}</span>
                  <span className="rounded bg-[#F4F7FB] px-1 text-[10px] font-mono text-slate-500">
                    {preset.accessRole}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {defaultAccessRole !== 'Admin' && (
            <div className="space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <Shield className="h-3.5 w-3.5 text-[#1565C0]" />
                    สิทธิ์เมนูเริ่มต้นสำหรับพนักงานในแผนกนี้ ({defaultPermissions.length}/{PERMISSION_OPTIONS.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUserEditedPerms(true);
                      setDefaultPermissions([...ALL_APP_PERMISSIONS]);
                    }}
                    className="text-[11px] font-bold text-[#0B3D91] hover:underline cursor-pointer"
                  >
                    เลือกทั้งหมด
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {PERMISSION_OPTIONS.map((opt) => {
                    const checked = defaultPermissions.includes(opt.key);
                    return (
                      <label
                        key={opt.key}
                        className={`flex min-h-[36px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                          checked
                            ? 'border-[#0B3D91] bg-white text-[#0B3D91]'
                            : 'border-slate-200 bg-white/70 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePerm(opt.key)}
                          className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                        />
                        <span className="truncate">{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Granular RBAC Controls */}
              <div className="pt-2 border-t border-slate-200/80 space-y-2">
                <span className="block text-xs font-semibold text-slate-700">
                  สิทธิ์เชิงลึก (Granular RBAC Permissions)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([
                    ['assignedJobsOnly', 'เห็นเฉพาะงานที่รับผิดชอบ (และงานรอรับใหม่)'],
                    ['canEditPrices', 'อนุญาตแก้ไขราคาสินค้า/ใบเสนอราคา'],
                    ['canApprovePR', 'อนุมัติใบขอซื้อ (PR) และออกใบสั่งซื้อ (PO)'],
                    ['canViewFinancials', 'เข้าถึงราคาทุน ใบแจ้งหนี้ การเงิน และตรวจสลิป'],
                    ['canDeleteRecords', 'อนุญาตลบเอกสารหรือรายการสำคัญ'],
                    ['canViewAuditLogs', 'ดูประวัติตรวจสอบระบบ (Audit Logs)'],
                  ] as const).map(([gKey, gLabel]) => (
                    <label
                      key={gKey}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(defaultGranular[gKey])}
                        onChange={(e) => {
                          setUserEditedGranular(true);
                          setDefaultGranular((prev) => ({ ...prev, [gKey]: e.target.checked }));
                        }}
                        className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                      />
                      <span>{gLabel}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {defaultAccessRole === 'Admin' && (
            <p className="rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B3D91]">
              ระดับสิทธิ์ Admin สามารถเข้าถึงได้ครบทุกเมนูและสิทธิ์เชิงลึกทั้งหมดโดยอัตโนมัติ
            </p>
          )}

          {editingDept && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#0B3D91]">
              <input
                type="checkbox"
                checked={applyToMembers}
                onChange={(e) => setApplyToMembers(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
              />
              <span>
                อัปเดตสิทธิ์เมนู สิทธิ์เชิงลึก และกะเริ่มต้นนี้ให้พนักงานทุกคนในแผนกทันที{' '}
                <strong className="font-mono text-[#1565C0]">(พบ {editingAffectedCount} คน)</strong>
                <span className="block text-[11px] font-normal text-slate-500">
                  ระบบจะถามยืนยันอีกครั้งก่อนบันทึก และจะไม่เปลี่ยนแปลงสิทธิ์ของบัญชีหลัก EMP-ADMIN
                </span>
              </span>
            </label>
          )}

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] rounded-xl bg-[#0B3D91] px-5 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'กำลังบันทึก & ซิงก์...' : editingDept ? 'บันทึก & ซิงก์ Settings' : 'เพิ่มแผนก & ซิงก์ทันที'}
            </button>
          </div>
        </form>
      )}

      {/* Synced Departments List */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {repairedDepartments.map((dept) => {
          const shift = dept.defaultShiftId ? shiftMap.get(dept.defaultShiftId) : undefined;
          const deptMemberCount = memberCountByDept.get(dept.name.trim().toLowerCase()) || 0;
          return (
            <article
              key={dept.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold text-slate-400">{dept.id}</span>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${roleBadgeClass(dept.defaultAccessRole)}`}>
                        {dept.defaultAccessRole}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                        <Users className="h-3 w-3 text-[#1565C0]" />
                        {deptMemberCount} คน
                      </span>
                      {shift && (
                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                          {shift.name} ({shift.startTime}–{shift.endTime})
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-slate-900">{dept.name}</h4>
                  </div>
                </div>

                <p className="mt-2 text-[11px] text-slate-500 leading-relaxed">
                  สิทธิ์เริ่มต้น ({dept.defaultPermissions.length} เมนู):{' '}
                  <span className="text-slate-700">
                    {dept.defaultPermissions.map((k) => permLabelMap.get(k) || k).join(', ')}
                  </span>
                </p>
              </div>

              {isAdmin && (
                <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => openEditForm(dept)}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 cursor-pointer"
                  >
                    <Edit3 className="h-3 w-3" />
                    แก้ไขสิทธิ์ / ชื่อ
                  </button>
                  {repairedDepartments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(dept)}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      ลบ
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <ConfirmDialog
        open={Boolean(pendingSyncPayload)}
        title="ยืนยันอัปเดตสิทธิ์และกะเริ่มต้นให้พนักงานทั้งแผนก"
        description={
          pendingSyncPayload
            ? `คุณกำลังอัปเดตสิทธิ์ระดับ "${pendingSyncPayload.defaultAccessRole}", สิทธิ์เมนู (${pendingSyncPayload.defaultPermissions.length} เมนู), สิทธิ์เชิงลึก และกะเริ่มต้น ให้พนักงานทุกคนในแผนก "${pendingSyncPayload.name}" (พบ ${editingAffectedCount} คน)`
            : ''
        }
        details={[
          'ระบบจะข้ามบัญชีผู้ดูแลหลัก (EMP-ADMIN) โดยอัตโนมัติเพื่อความปลอดภัย',
          'บันทึกประวัติการเปลี่ยนแปลงทั้งหมดลง Audit_Logs และซิงก์ขึ้น Google Sheets ทันที',
        ]}
        confirmLabel="ยืนยันอัปเดตทั้งแผนก"
        cancelLabel="ยกเลิก"
        busy={saving}
        onConfirm={async () => {
          if (pendingSyncPayload) {
            await executeSave(pendingSyncPayload);
          }
        }}
        onCancel={() => {
          if (!saving) setPendingSyncPayload(null);
        }}
      />
    </section>
  );
};
