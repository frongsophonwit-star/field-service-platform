import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  HardDrive,
  LayoutDashboard,
  LogOut,
  Upload,
} from 'lucide-react';
import { useInlineEdit } from '../contexts/InlineEditContext';
import { emitAppToast } from '../contexts/ToastContext';
import { getLocalStorageUsage, type LocalStorageUsageStats } from '../utils/safeStorage';

interface FloatingOwnerBarProps {
  onBackToWorkspace: () => void;
  onLockOwnerMode: () => void;
}

export function FloatingOwnerBar({
  onBackToWorkspace,
  onLockOwnerMode,
}: FloatingOwnerBarProps) {
  const { isOwnerMode, overridesCount, exportBackupJson, importBackupJson } =
    useInlineEdit();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [storageUsage, setStorageUsage] = useState<LocalStorageUsageStats>(() =>
    getLocalStorageUsage()
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const refresh = () => setStorageUsage(getLocalStorageUsage());
    refresh();
    window.addEventListener('storage-usage-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('storage-usage-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (!isOwnerMode) return null;

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await importBackupJson(file);
    setNotice({ ok: res.ok, text: res.message });
    emitAppToast(res.message, res.ok ? 'success' : 'error');
    setStorageUsage(getLocalStorageUsage());
    window.setTimeout(() => setNotice(null), 4000);
  };

  const handleExportBackup = () => {
    exportBackupJson();
    emitAppToast('ส่งออกไฟล์สำรองข้อมูล .json เรียบร้อยแล้ว', 'success');
  };

  return (
    <div
      data-testid="floating-owner-bar"
      role="region"
      aria-label="แถบสถานะโหมดแก้ไขสำหรับเจ้าของระบบ"
      className="sticky top-0 z-50 bg-slate-950/95 backdrop-blur-md text-white border-b border-amber-400/50 shadow-md no-print"
    >
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400 shrink-0 animate-pulse" />
          <span className="font-semibold text-amber-200 truncate">
            โหมดแก้ไข (แตะข้อความ ✏️ หรือรูป 📷 เพื่อแก้ได้ทุกหน้า)
          </span>
          {overridesCount > 0 && (
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-200 text-[11px] font-mono">
              แก้แล้ว {overridesCount} จุด
            </span>
          )}
          <span
            data-testid="owner-storage-usage-badge"
            title={
              storageUsage.isCritical
                ? 'พื้นที่จัดเก็บใกล้เต็มมาก! กรุณาสำรอง .json หรือลบรูปเก่าบางส่วน'
                : storageUsage.isNearFull
                  ? 'พื้นที่จัดเก็บใช้ไปเกิน 75% แล้ว ระบบจะบีบอัดรูปเพิ่มอัตโนมัติ'
                  : 'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์ (localStorage)'
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-mono tabular-nums ${
              storageUsage.isCritical
                ? 'bg-red-500/20 border-red-400 text-red-200 font-bold'
                : storageUsage.isNearFull
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-semibold'
                  : 'bg-slate-800 border-slate-600 text-slate-200'
            }`}
          >
            {storageUsage.isNearFull ? (
              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <HardDrive className="w-3 h-3 shrink-0 text-emerald-300" aria-hidden="true" />
            )}
            <span>
              Storage: {storageUsage.usedMb.toFixed(1)} / {storageUsage.limitMb.toFixed(1)} MB
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            data-testid="owner-bar-export-json-btn"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>สำรอง .json</span>
          </button>

          <button
            type="button"
            data-testid="owner-bar-import-json-btn"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
            <span>กู้คืน .json</span>
          </button>

          <button
            type="button"
            data-testid="back-to-owner-workspace-btn"
            onClick={onBackToWorkspace}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-medium transition-colors cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>จัดการเว็บ</span>
          </button>

          <a
            href="https://main.staff-os-prod.pages.dev/#view=staff"
            target="_blank"
            rel="noopener noreferrer"
            data-testid="owner-bar-staff-backend-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-950 font-semibold transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>หลังบ้าน</span>
          </a>

          <button
            type="button"
            data-testid="owner-bar-exit-btn"
            onClick={onLockOwnerMode}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600/90 hover:bg-red-600 text-white font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ออกจากโหมด Owner</span>
          </button>
        </div>
      </div>

      {storageUsage.isNearFull && (
        <div className="px-4 py-1 text-center text-[11px] font-medium bg-amber-900/90 text-amber-100 border-t border-amber-500/40">
          ⚠️ พื้นที่จัดเก็บข้อมูลบนเบราว์เซอร์ใช้ไป {storageUsage.usedMb.toFixed(1)} / {storageUsage.limitMb.toFixed(1)} MB ({storageUsage.percentUsed}%) — ระบบจะบีบอัดรูปที่ 720px อัตโนมัติ แนะนำให้กด &ldquo;สำรอง .json&rdquo; หรือลบรูปที่ไม่ใช้
        </div>
      )}

      {notice && (
        <div
          className={`px-4 py-1.5 text-center text-xs font-medium ${
            notice.ok
              ? 'bg-emerald-900/90 text-emerald-100'
              : 'bg-red-900/90 text-red-100'
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}
