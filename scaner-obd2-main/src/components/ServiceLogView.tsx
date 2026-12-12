import { useMemo, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Crown,
  Download,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  Printer,
  Search,
  Trash2
} from 'lucide-react';
import { ServiceLogAction, ServiceLogEntry } from '../types/diagnostic';

interface ServiceLogViewProps {
  logs: ServiceLogEntry[];
  plateOrVin: string;
  technicianNote: string;
  cloudUser: { uid: string; email: string | null; displayName: string | null } | null;
  cloudSyncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  cloudError: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onChangePlateOrVin: (v: string) => void;
  onChangeTechnicianNote: (v: string) => void;
  onUpdateLogDetails: (id: string, plate: string, note: string) => Promise<void>;
  onDeleteLog: (id: string) => Promise<void>;
  onClearLocalLogs: () => void;
  isPro?: boolean;
  onRequestUpgrade?: (featureLabel: string) => void;
}

const ACTION_META: Record<ServiceLogAction, { label: string; glyph: string; className: string }> = {
  scan: { label: 'สแกนอ่านโค้ด', glyph: '▲', className: 'text-amber-600 dark:text-amber-400' },
  clear: { label: 'ลบโค้ดและรีเซ็ต', glyph: '●', className: 'text-emerald-600 dark:text-emerald-400' },
  actuator: { label: 'เทสแอคชูเอเตอร์', glyph: '◆', className: 'text-sky-600 dark:text-sky-400' },
  battery: { label: 'เทสแบต/แผ่นชาร์จ', glyph: '⚡', className: 'text-violet-600 dark:text-violet-400' },
  special: { label: 'รีเซ็ต/ปรับจูนพิเศษ', glyph: '◈', className: 'text-teal-600 dark:text-teal-400' }
};

export function ServiceLogView({
  logs,
  plateOrVin,
  technicianNote,
  cloudUser,
  cloudSyncStatus,
  cloudError,
  onSignInGoogle,
  onSignOutGoogle,
  onChangePlateOrVin,
  onChangeTechnicianNote,
  onUpdateLogDetails,
  onDeleteLog,
  onClearLocalLogs,
  isPro = true,
  onRequestUpgrade
}: ServiceLogViewProps) {
  const [searchPlate, setSearchPlate] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | ServiceLogAction>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPlate, setEditPlate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const FREE_LOG_LIMIT = 5;
  const visibleSourceLogs = useMemo(
    () => (isPro ? logs : logs.slice(0, FREE_LOG_LIMIT)),
    [isPro, logs]
  );
  const hiddenCount = isPro ? 0 : Math.max(0, logs.length - FREE_LOG_LIMIT);

  const filteredLogs = useMemo(() => {
    const q = searchPlate.trim().toLowerCase().replace(/\s+/g, '');
    return visibleSourceLogs.filter((entry) => {
      if (actionFilter !== 'all' && entry.action !== actionFilter) return false;
      if (!q) return true;
      const normalizedPlate = (entry.plateOrVin || '').toLowerCase().replace(/\s+/g, '');
      return (
        normalizedPlate.includes(q) ||
        entry.brand.toLowerCase().includes(q) ||
        entry.modelName.toLowerCase().includes(q) ||
        entry.technicianNote.toLowerCase().includes(q) ||
        entry.codesFound.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [visibleSourceLogs, searchPlate, actionFilter]);

  const handleExportCsv = () => {
    const header = [
      'วันเวลา',
      'แหล่งจัดเก็บ',
      'ยี่ห้อ',
      'รุ่นรถ',
      'กล่อง ECU',
      'ทะเบียน/เลขตัวถัง',
      'รายการ',
      'โค้ดที่พบ',
      'โค้ดที่ลบ',
      'โค้ดคงเหลือ',
      'หมายเหตุช่าง'
    ];
    const rows = filteredLogs.map((l) => [
      l.timestamp,
      l.source === 'cloud' ? 'Cloud Firestore' : 'Local Device',
      l.brand,
      l.modelName,
      l.ecuUnit,
      l.plateOrVin || '-',
      ACTION_META[l.action]?.label ?? l.action,
      l.codesFound.join(' ') || '0',
      l.codesCleared.join(' ') || '-',
      l.remainingCodes.join(' ') || '0',
      l.technicianNote || '-'
    ]);

    const csvContent =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `motodiag-ecu-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = (entry: ServiceLogEntry) => {
    setEditingId(entry.id);
    setEditPlate(entry.plateOrVin);
    setEditNote(entry.technicianNote);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setSavingEdit(true);
    try {
      await onUpdateLogDetails(editingId, editPlate, editNote);
      setEditingId(null);
    } catch {
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Cloud Sync Account Card */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {cloudUser && isPro ? (
                <Cloud className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <CloudOff className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span>ซิงค์ประวัติรถลูกค้าบนคลาวด์ (Cloud Workshop History)</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {!isPro
                ? 'แพ็กเกจฟรีเก็บประวัติในเครื่องได้สูงสุด 5 รายการล่าสุด · สมัคร MotoDiag Pro เพื่อซิงก์คลาวด์ไม่จำกัดข้ามอุปกรณ์ ส่งออก CSV และพิมพ์ใบรายงานให้ลูกค้า'
                : cloudUser
                ? `เข้าสู่ระบบแล้ว: ${cloudUser.email ?? cloudUser.displayName ?? 'บัญชี Google'} · สถานะ ${
                    cloudSyncStatus === 'syncing'
                      ? 'กำลังซิงค์...'
                      : cloudSyncStatus === 'error'
                      ? 'ซิงค์ขัดข้อง (กำลังใช้แคชในเครื่อง)'
                      : 'ซิงค์ข้อมูลข้ามอุปกรณ์เรียบร้อย'
                  }`
                : 'ลงชื่อเข้าใช้ด้วย Google เพื่อเก็บประวัติการสแกน/ลบโค้ดของลูกค้าบนคลาวด์ และค้นหาจากป้ายทะเบียนรถได้จากทุกเครื่อง'}
            </p>
            {cloudError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 pt-1">{cloudError}</p>
            )}
          </div>

          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {!isPro && (
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.('ซิงก์ประวัติรถลูกค้าบนคลาวด์ไม่จำกัด + ส่งออก CSV + พิมพ์ใบรายงาน')
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                สมัคร Pro เพื่อซิงก์คลาวด์ไม่จำกัด
              </button>
            )}
            {cloudUser ? (
              <button
                type="button"
                onClick={() => void onSignOutGoogle()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                ออกจากระบบ
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onSignInGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                เข้าสู่ระบบ Google
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Vehicle Job Identification for New Reports */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
              ข้อมูลรถคันปัจจุบันสำหรับแนบในรายงานผลสแกน
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              กรอกทะเบียนรถหรือหมายเหตุช่างไว้ก่อน ระบบจะแนบให้โดยอัตโนมัติเมื่อสแกน ลบโค้ด หรือทดสอบอุปกรณ์
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!isPro) {
                  onRequestUpgrade?.('พิมพ์ใบรายงานผลสแกน ECU ให้ลูกค้า');
                  return;
                }
                window.print();
              }}
              disabled={isPro && filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPro ? <Printer className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-amber-500" />}
              {isPro ? 'พิมพ์ใบรายงาน' : 'พิมพ์ใบรายงาน (Pro)'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isPro) {
                  onRequestUpgrade?.('ส่งออกประวัติการซ่อมเป็นไฟล์ CSV');
                  return;
                }
                handleExportCsv();
              }}
              disabled={isPro && filteredLogs.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-40 text-xs font-semibold text-white dark:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPro ? <Download className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5 text-amber-400 dark:text-amber-600" />}
              {isPro ? 'ส่งออก CSV' : 'ส่งออก CSV (Pro)'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div>
            <label
              htmlFor="plate-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              เลขทะเบียนรถ หรือเลขตัวถัง (VIN)
            </label>
            <input
              id="plate-input"
              type="text"
              maxLength={64}
              value={plateOrVin}
              onChange={(e) => onChangePlateOrVin(e.target.value)}
              placeholder="เช่น 1กข 4589 กรุงเทพฯ"
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label
              htmlFor="note-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              บันทึกอาการ / งานซ่อมของช่าง
            </label>
            <input
              id="note-input"
              type="text"
              maxLength={500}
              value={technicianNote}
              onChange={(e) => onChangeTechnicianNote(e.target.value)}
              placeholder="เช่น ล้างเรือนลิ้นเร่ง เปลี่ยนเซ็นเซอร์ EOT แล้วลบโค้ด"
              className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>
      </div>

      {/* History Table with License Plate Search & Filter */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              ประวัติการสแกนและงานซ่อม ({filteredLogs.length} / {visibleSourceLogs.length} รายการ
              {!isPro ? ` · โควต้าฟรีสูงสุด ${FREE_LOG_LIMIT} รายการ` : ''})
            </h3>
            {!cloudUser && logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLocalLogs}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0 no-print cursor-pointer"
              >
                ล้างประวัติในเครื่องทั้งหมด
              </button>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchPlate}
                onChange={(e) => setSearchPlate(e.target.value)}
                placeholder="ค้นหาจากป้ายทะเบียนรถ, VIN, รุ่นรถ หรือรหัสโค้ด..."
                className="w-full pl-9 pr-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D131A]">
              {(
                [
                  ['all', 'ทั้งหมด'],
                  ['scan', 'สแกน'],
                  ['clear', 'ลบโค้ด'],
                  ['actuator', 'เทสอุปกรณ์'],
                  ['battery', 'แบต/ชาร์จ'],
                  ['special', 'รีเซ็ตพิเศษ']
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActionFilter(key)}
                  className={`px-2.5 py-1 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    actionFilter === key
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {logs.length === 0
                ? 'ยังไม่มีบันทึกประวัติการสแกนหรือลบโค้ด'
                : 'ไม่พบประวัติที่ตรงกับเงื่อนไขการค้นหา'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
              เมื่อทำการสแกนโค้ด ลบโค้ด หรือทดสอบอุปกรณ์ในแอป ระบบจะบันทึกประวัติไว้ที่นี่โดยอัตโนมัติ
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">วันเวลา</th>
                  <th className="py-3 px-4 font-medium">รถจักรยานยนต์ / ทะเบียน</th>
                  <th className="py-3 px-4 font-medium">การดำเนินการ</th>
                  <th className="py-3 px-4 font-medium">ผลโค้ด / รายละเอียด</th>
                  <th className="py-3 px-4 font-medium">หมายเหตุช่าง</th>
                  <th className="py-3 px-4 font-medium text-right no-print">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredLogs.map((entry) => {
                  const meta = ACTION_META[entry.action] ?? ACTION_META.scan;
                  const isEditing = editingId === entry.id;
                  return (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <div>{entry.timestamp}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {entry.source === 'cloud' ? 'คลาวด์' : 'ในเครื่อง'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {entry.brand} {entry.modelName}
                        </div>
                        {isEditing ? (
                          <input
                            type="text"
                            maxLength={64}
                            value={editPlate}
                            onChange={(e) => setEditPlate(e.target.value)}
                            placeholder="เลขทะเบียน / VIN"
                            className="mt-1 w-full px-2 py-1 rounded border border-amber-500 bg-white dark:bg-[#0D131A] text-xs"
                          />
                        ) : (
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {entry.plateOrVin ? (
                              <strong className="text-slate-700 dark:text-slate-200 font-medium">
                                ทะเบียน {entry.plateOrVin} ·{' '}
                              </strong>
                            ) : null}
                            {entry.ecuUnit}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                        <span className={meta.className}>
                          {meta.glyph} {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 dark:text-slate-200">
                        {entry.action === 'clear' ? (
                          <div>
                            <div>
                              ลบแล้ว: {entry.codesCleared.length > 0 ? entry.codesCleared.join(', ') : 'ทั้งหมด'}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">
                              คงเหลือ:{' '}
                              {entry.remainingCodes.length > 0
                                ? entry.remainingCodes.join(', ')
                                : '0 โค้ด (ปกติ)'}
                            </div>
                          </div>
                        ) : entry.action === 'scan' ? (
                          <div>
                            {entry.codesFound.length > 0
                              ? entry.codesFound.join(', ')
                              : 'ไม่พบโค้ด (ปกติ)'}
                          </div>
                        ) : (
                          <div>
                            {entry.codesFound.length > 0 ? entry.codesFound.join(', ') : 'เสร็จสมบูรณ์'}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                        {isEditing ? (
                          <input
                            type="text"
                            maxLength={500}
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            placeholder="หมายเหตุช่าง"
                            className="w-full px-2 py-1 rounded border border-amber-500 bg-white dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100"
                          />
                        ) : (
                          <span className="line-clamp-2">{entry.technicianNote || '—'}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingEdit}
                              onClick={() => void saveEdit()}
                              className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-semibold cursor-pointer"
                            >
                              บันทึก
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(entry)}
                              aria-label="แก้ไขทะเบียนหรือหมายเหตุ"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteLog(entry.id)}
                              aria-label="ลบบันทึกนี้"
                              className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hiddenCount > 0 && (
          <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs no-print">
            <span className="text-amber-950 dark:text-amber-200">
              มีประวัติเก่าอีก <strong>{hiddenCount} รายการ</strong> ที่ถูกซ่อนไว้ภายใต้ขีดจำกัดแพ็กเกจฟรี (แสดง 5 รายการล่าสุด)
            </span>
            <button
              type="button"
              onClick={() => onRequestUpgrade?.('ดูประวัติการสแกนทั้งหมดไม่จำกัดรายการ')}
              className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Crown className="w-3.5 h-3.5" />
              สมัคร Pro เพื่อดูประวัติทั้งหมด
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
