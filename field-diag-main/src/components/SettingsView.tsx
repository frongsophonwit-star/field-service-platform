import React, { useEffect, useState } from 'react';
import { ShieldCheck, Save, Users, History, Brain, FolderLock, ArrowRight } from 'lucide-react';
import {
  updateOwnUserProfile,
  listAllUsersAdmin,
  updateUserRoleAdmin,
  listAuditLogs,
  formatThaiDateTime,
} from '../services/firestoreService';
import type {
  AuditLog,
  EngineeringDiscipline,
  ResponseStylePreference,
  UserJobRecord,
  UserMemoryProfile,
  UserProfile,
  UserRole,
} from '../types/engineering';
import type { SystemHealthResponse } from '../services/apiClient';

interface SettingsViewProps {
  profile: UserProfile;
  memoryProfile: UserMemoryProfile | null;
  userJobs: UserJobRecord[];
  isAdmin: boolean;
  health: SystemHealthResponse | null;
  onProfileUpdated: () => Promise<void>;
  onSaveMemoryProfile: (
    updates: Omit<UserMemoryProfile, 'uid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
  onOpenFieldJobs: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ROLES: UserRole[] = ['Administrator', 'Engineer', 'Technician', 'User'];

const SPECIALTY_OPTIONS: Array<{ id: EngineeringDiscipline | 'All-Discipline'; label: string }> = [
  { id: 'All-Discipline', label: 'ทุกสาขา (All-Discipline)' },
  { id: 'MEP', label: 'ไฟฟ้าอาคาร & ตู้คอนโทรล (MEP)' },
  { id: 'EV/Auto', label: 'รถยนต์ & มอเตอร์ไซค์ (EV/Auto)' },
  { id: 'PCB', label: 'อิเล็กทรอนิกส์ & บอร์ด (PCB)' },
  { id: 'Mechanical/Piping', label: 'เครื่องกล & ระบบท่อ (Mechanical / P&ID)' },
  { id: 'Civil/Network', label: 'โยธา & เครือข่าย (Civil / CCTV / Telecom)' },
];

const STYLE_OPTIONS: Array<{ id: ResponseStylePreference; label: string; desc: string }> = [
  { id: 'concise', label: 'สั้นกระชับ (Concise)', desc: 'เน้นประเด็นหลัก ตรวจวัดหน้างานเร็ว' },
  { id: 'step_by_step', label: 'ทีละขั้นตอน (Step-by-Step)', desc: 'เรียงลำดับขั้นตอนตรวจเช็กและไล่สายทีละจุด' },
  { id: 'detailed', label: 'ละเอียดเชิงวิศวกรรม (Detailed)', desc: 'อธิบายหลักการ สูตร มาตรฐาน และข้อควรระวังครบถ้วน' },
];

export function SettingsView({
  profile,
  memoryProfile,
  userJobs,
  isAdmin,
  health,
  onProfileUpdated,
  onSaveMemoryProfile,
  onOpenFieldJobs,
  onNotify,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [department, setDepartment] = useState(profile.department);
  const [saving, setSaving] = useState(false);

  // Personal AI Memory Profile (users/{uid}/profile/memory)
  const [memName, setMemName] = useState(memoryProfile?.displayName || profile.displayName);
  const [jobTitle, setJobTitle] = useState(memoryProfile?.jobTitle || 'วิศวกร / ช่างเทคนิคหน้างาน');
  const [specialty, setSpecialty] = useState<EngineeringDiscipline | 'All-Discipline'>(
    memoryProfile?.specialty || 'All-Discipline'
  );
  const [responseStyle, setResponseStyle] = useState<ResponseStylePreference>(
    memoryProfile?.responseStyle || 'step_by_step'
  );
  const [managedAssets, setManagedAssets] = useState(memoryProfile?.managedAssets || '');
  const [memNotes, setMemNotes] = useState(memoryProfile?.notes || '');
  const [savingMemory, setSavingMemory] = useState(false);

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setDepartment(profile.department);
  }, [profile]);

  useEffect(() => {
    if (memoryProfile) {
      setMemName(memoryProfile.displayName || profile.displayName);
      setJobTitle(memoryProfile.jobTitle || 'วิศวกร / ช่างเทคนิคหน้างาน');
      setSpecialty(memoryProfile.specialty || 'All-Discipline');
      setResponseStyle(memoryProfile.responseStyle || 'step_by_step');
      setManagedAssets(memoryProfile.managedAssets || '');
      setMemNotes(memoryProfile.notes || '');
    }
  }, [memoryProfile, profile.displayName]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingLogs(true);
      try {
        const logs = await listAuditLogs(profile.uid, isAdmin);
        if (active) setAuditLogs(logs);
        if (isAdmin) {
          const users = await listAllUsersAdmin();
          if (active) setAllUsers(users);
        }
      } catch (err) {
        console.warn('Settings auxiliary load:', err);
      } finally {
        if (active) setLoadingLogs(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [profile.uid, isAdmin]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateOwnUserProfile(profile.uid, { displayName, department });
      await onProfileUpdated();
      onNotify('อัปเดตข้อมูลบัญชีผู้ใช้เรียบร้อยแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'อัปเดตโปรไฟล์ไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMemory(true);
    try {
      await onSaveMemoryProfile({
        displayName: memName.trim() || profile.displayName,
        jobTitle: jobTitle.trim() || 'วิศวกร / ช่างเทคนิคหน้างาน',
        specialty,
        responseStyle,
        managedAssets: managedAssets.trim(),
        notes: memNotes.trim(),
      });
      onNotify('บันทึกโปรไฟล์ความจำ AI ส่วนบุคคลแล้ว — AI จะปรับคำตอบตามบทบาทของคุณทันที', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกโปรไฟล์ความจำ AI ไม่สำเร็จ', 'error');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleRoleChange = async (targetUid: string, nextRole: UserRole) => {
    try {
      await updateUserRoleAdmin(targetUid, nextRole);
      setAllUsers((prev) => prev.map((u) => (u.uid === targetUid ? { ...u, role: nextRole } : u)));
      onNotify('อัปเดตสิทธิ์ RBAC เรียบร้อยแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เปลี่ยนสิทธิ์ผู้ใช้ไม่สำเร็จ', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">โปรไฟล์ความจำ AI, บัญชีผู้ใช้ และความปลอดภัย</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          ตั้งค่าข้อมูลส่วนตัวเพื่อให้ EngHelper AI จำบทบาทหน้างาน สไตล์คำตอบ และอาคาร/เครื่องจักรที่คุณดูแล — แยกเก็บส่วนตัวต่อบัญชี Google
        </p>
      </div>

      {/* Personal AI Memory Profile (users/{uid}/profile/memory) */}
      <form onSubmit={handleSaveMemory} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Brain className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              โปรไฟล์ความจำ AI ส่วนบุคคล (User AI Memory Profile)
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Firestore: users/{profile.uid.slice(0, 8)}.../profile/memory
          </span>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          ข้อมูลนี้จะถูกส่งเป็นบริบทให้ Gemini AI ทุกครั้งที่คุณวิเคราะห์ภาพ ถามคำถาม หรือทำ RCA เพื่อให้คำแนะนำตรงกับตำแหน่งงานและอุปกรณ์จริงที่คุณดูแลอยู่
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อเรียกให้ AI รู้จัก *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={memName}
              onChange={(e) => setMemName(e.target.value)}
              placeholder="เช่น ช่างต้น / วิศวกรกานต์"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ตำแหน่ง / บทบาทหน้างาน *</label>
            <input
              type="text"
              required
              maxLength={120}
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="เช่น ช่างอาคาร, วิศวกรไฟฟ้า, หัวหน้าชุดซ่อมบำรุง"
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ความถนัดหลัก (5 สาขา)</label>
            <select
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value as EngineeringDiscipline | 'All-Discipline')}
              className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {SPECIALTY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">สไตล์การตอบที่ชอบ</label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {STYLE_OPTIONS.map((opt) => {
              const active = responseStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResponseStyle(opt.id)}
                  className={`text-left p-3 rounded-lg border transition-colors min-h-[44px] ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className={`text-[11px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              อาคาร / เครื่องจักร / ระบบที่ดูแลประจำ
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={managedAssets}
              onChange={(e) => setManagedAssets(e.target.value)}
              placeholder="เช่น อาคารสำนักงาน 18 ชั้น, ตู้ MDB 3P 400V, Chiller Trane 250RT, ปั๊ม Grundfos CR32, รถไฟฟ้า BYD"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ข้อกำหนดหรือเครื่องมือวัดที่มีประจำตัว (หมายเหตุเพิ่มเติม)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={memNotes}
              onChange={(e) => setMemNotes(e.target.value)}
              placeholder="เช่น มี Fluke 376 Clamp Meter, Megger, เน้นมาตรฐาน วสท. และสั่งอะไหล่จาก Shopee/Lazada"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingMemory}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 min-h-[44px]"
          >
            <Save className="w-4 h-4" />
            {savingMemory ? 'กำลังบันทึกความจำ AI...' : 'บันทึกโปรไฟล์ความจำ AI'}
          </button>
        </div>
      </form>

      {/* Private Field Job History Summary (users/{uid}/jobs) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
            <FolderLock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              ประวัติงานหน้างานส่วนตัว ({userJobs.length} รายการ)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              บันทึกภาพย่อและผลการวิเคราะห์ 5 สาขาไว้ใน <span className="font-mono">users/{'{uid}'}/jobs</span> แยกเป็นส่วนตัวโดยไม่ปะปนกับคลังความรู้จริงส่วนกลาง (Verified KB)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenFieldJobs}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium border border-slate-300 text-slate-800 bg-white hover:bg-slate-50 rounded-lg shrink-0 whitespace-nowrap min-h-[44px]"
        >
          เปิดดูประวัติงานหน้างาน
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Account Profile Settings */}
      <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">ข้อมูลบัญชีผู้ใช้ (Account & RBAC)</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล (Display Name)</label>
            <input
              type="text"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">แผนก / หน่วยงาน (Department)</label>
            <input
              type="text"
              maxLength={120}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">บทบาทสิทธิ์ (RBAC Role)</label>
            <input
              type="text"
              disabled
              value={`${profile.role} (${profile.email})`}
              className="w-full px-3 py-2 text-sm font-mono bg-slate-100 text-slate-600 border border-slate-200 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'กำลังบันทึก...' : 'บันทึกบัญชีผู้ใช้'}
          </button>
        </div>
      </form>

      {/* Server-Side Security Posture */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          ความปลอดภัยและขอบเขตการจัดเก็บ Secrets
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-900">API Keys & Credentials Isolation</p>
            <p>
              GEMINI_API_KEY, SHOPEE_AFFILIATE_* และ LAZADA_AFFILIATE_* ถูกอ่านและประมวลผลฝั่ง Server เท่านั้น ไม่ส่งผ่านหรือฝังในเบราว์เซอร์
            </p>
            <p className="font-mono text-slate-600">
              Gemini Server Status: {health?.geminiConfigured ? 'CONNECTED' : 'NOT_CONNECTED'}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-900">Firestore Security Rules & Private Isolation</p>
            <p>
              บังคับใช้ Default-Deny, แยกข้อมูลส่วนตัว <span className="font-mono">users/{'{uid}'}/profile/memory</span> และ{' '}
              <span className="font-mono">users/{'{uid}'}/jobs</span> เฉพาะเจ้าของบัญชี พร้อมแยกคลังความรู้จริง <span className="font-mono">verified_knowledge</span> ออกจากบันทึกงานทั่วไป
            </p>
          </div>
        </div>
      </section>

      {/* Admin RBAC Management */}
      {isAdmin && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-700" />
            จัดการสิทธิ์ผู้ใช้งาน (Administrator RBAC — {allUsers.length} บัญชี)
          </h2>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">ชื่อผู้ใช้</th>
                  <th className="py-2.5 px-4 font-semibold">อีเมล</th>
                  <th className="py-2.5 px-4 font-semibold">แผนก</th>
                  <th className="py-2.5 px-4 font-semibold">บทบาท (Role)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {allUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{u.displayName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{u.email}</td>
                    <td className="py-2.5 px-4 text-slate-600">{u.department}</td>
                    <td className="py-2.5 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => void handleRoleChange(u.uid, e.target.value as UserRole)}
                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Append-Only Security Audit Logs */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <History className="w-4 h-4 text-slate-700" />
          บันทึกการตรวจสอบความปลอดภัย (Immutable Audit Log)
        </h2>
        {loadingLogs ? (
          <p className="text-xs text-slate-500">กำลังโหลด Audit Log...</p>
        ) : auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">ยังไม่มีรายการ Audit Log</p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 font-semibold">เวลา</th>
                  <th className="py-2.5 px-3 font-semibold">ผู้ดำเนินการ</th>
                  <th className="py-2.5 px-3 font-semibold">การกระทำ</th>
                  <th className="py-2.5 px-3 font-semibold">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {auditLogs.slice(0, 25).map((log) => (
                  <tr key={log.logId}>
                    <td className="py-2 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatThaiDateTime(log.createdAt)}
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">{log.actorEmail}</td>
                    <td className="py-2 px-3 font-mono font-medium text-slate-900">{log.action}</td>
                    <td className="py-2 px-3 text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
