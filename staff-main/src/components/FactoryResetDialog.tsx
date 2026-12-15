import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, RotateCcw, ShieldAlert, X } from 'lucide-react';

interface FactoryResetDialogProps {
  open: boolean;
  mode: 'full' | 'users_only' | 'new_client';
  spreadsheetName?: string;
  busy?: boolean;
  onConfirm: (
    confirmPhrase: string,
    options?: { initialPin?: string; ownerKey?: string }
  ) => Promise<void> | void;
  onCancel: () => void;
}

export const FactoryResetDialog: React.FC<FactoryResetDialogProps> = ({
  open,
  mode,
  spreadsheetName = 'ระบบงานช่าง',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [phrase, setPhrase] = useState('');
  const [initialPin, setInitialPin] = useState('');
  const [ownerKey, setOwnerKey] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (open) {
      setStep(1);
      setPhrase('');
      setInitialPin('');
      setOwnerKey('');
      setAcknowledged(false);
      setLocalError('');
    }
  }, [open, mode]);

  if (!open) return null;

  const isNewClient = mode === 'new_client';
  const isFull = mode === 'full' || isNewClient;
  const phraseMatches = phrase.trim().toUpperCase() === 'RESET';
  const cleanedPin = initialPin.replace(/\D/g, '').trim();
  const pinValid = !cleanedPin || /^\d{6}$/.test(cleanedPin);
  const canExecute = phraseMatches && acknowledged && pinValid && !busy;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phraseMatches) {
      setLocalError('กรุณาพิมพ์คำว่า RESET ให้ถูกต้องครบถ้วน');
      return;
    }
    if (!pinValid) {
      setLocalError('รหัส PIN เริ่มต้นต้องเป็นตัวเลข 6 หลัก (หรือเว้นว่างไว้เพื่อใช้ค่าเริ่มต้น)');
      return;
    }
    if (!acknowledged) {
      setLocalError('กรุณาติ๊กยืนยันรับทราบก่อนดำเนินการ');
      return;
    }
    setLocalError('');
    await onConfirm('RESET', {
      initialPin: cleanedPin || undefined,
      ownerKey: ownerKey.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#09152B]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="factory-reset-dialog-title"
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-rose-200 bg-white p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700">
              {step === 1 ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <ShieldAlert className="h-5 w-5" />
              )}
            </div>
            <div>
              <span className="inline-block rounded-md bg-red-50 px-2 py-0.5 font-mono text-[11px] font-bold text-red-700">
                ขั้นตอนยืนยัน {step} / 2
              </span>
              <h3
                id="factory-reset-dialog-title"
                className="mt-1 text-base font-bold text-slate-900"
              >
                {isNewClient
                  ? 'ยืนยันล้างข้อมูลทดสอบเพื่อส่งมอบลูกค้าใหม่ (Reset for New Client)'
                  : isFull
                    ? 'ยืนยันเริ่มนับ 1 ใหม่ทั้งระบบ (เหลือ Admin คนเดียว)'
                    : 'ยืนยันรีเซ็ตผู้ใช้งานเหลือ Admin คนเดียว'}
              </h3>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="ปิดหน้าต่าง"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {step === 1 ? (
          <div className="mt-4 space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isNewClient
                ? `ระบบจะล้างข้อมูลทดสอบทั้งหมด (รวมถึง Payments, Job_Expenses, PM_Schedules, Assets) ตั้งรหัสผ่านเริ่มต้นในแท็บ Settings ตามรหัสที่คุณกำหนดเอง และตั้งค่า Owner_Billing เป็น ACTIVE บน Google Sheet "${spreadsheetName}" พร้อมส่งมอบลูกค้าใหม่ทันที`
                : isFull
                  ? `ระบบจะล้างข้อมูลการทำงานเดิมทั้งหมดและรีเซ็ตผู้ใช้งานในแอป รวมถึงซิงก์ขึ้น Google Sheet "${spreadsheetName}" ให้เริ่มนับ 1 ใหม่ทันที`
                  : `ระบบจะลบบัญชีผู้ใช้งานและรายชื่อพนักงานอื่นทั้งหมดทั้งในระบบหลักและแท็บ Employees บน Google Sheet "${spreadsheetName}"`}
            </p>

            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 text-xs text-red-950">
              <p className="font-bold text-red-800">รายการที่จะถูกล้างออกทั้งหมด:</p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-relaxed">
                <li>
                  ผู้ใช้งานและพนักงานอื่นทั้งหมดในแท็บ <strong className="font-mono">Employees</strong> (รวมถึง Biometric ของบัญชีอื่น)
                </li>
                {isFull && (
                  <>
                    <li>งานซ่อมทั้งหมด (การตอบแบบฟอร์ม 1 / สถานะงานซ่อม)</li>
                    <li>คลังอะไหล่ทั้งหมด (Stock_Products / Stock_Transactions)</li>
                    <li>ใบเสนอราคา การรับชำระเงิน และค่าใช้จ่ายงาน (Quotations / Payments / Job_Expenses)</li>
                    <li>แผนบำรุงรักษาและทะเบียนทรัพย์สิน (PM_Schedules / Assets)</li>
                    <li>ประวัติเข้า-ออกงานทั้งหมด (Attendance_Logs) และประวัติแจ้งเตือนในแอป</li>
                    <li>แคชออฟไลน์และคิวซิงก์ค้างในเครื่องนี้ (IndexedDB)</li>
                  </>
                )}
              </ul>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950">
              <p className="flex items-center gap-1.5 font-bold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                สิ่งที่ระบบเก็บรักษาและตั้งค่าเริ่มต้นให้พร้อมใช้งาน:
              </p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-relaxed">
                <li>
                  บัญชีผู้ดูแลระบบตั้งต้นเพียงบัญชีเดียว:{' '}
                  <strong className="font-mono">EMP-ADMIN / USR-ADMIN</strong> (ใช้ PIN ที่กำหนดในขั้นตอนที่ 2)
                </li>
                {isNewClient && (
                  <>
                    <li>
                      ตั้งรหัสผ่านในแท็บ Settings ตามรหัส PIN ใหม่ที่คุณกำหนดเอง (ไม่บังคับใช้รหัสตายตัว)
                    </li>
                    <li>
                      ตั้งค่าสถานะในแท็บ <strong className="font-mono">Owner_Billing</strong> เป็น{' '}
                      <strong className="font-mono">ACTIVE</strong> พร้อมส่งมอบลูกค้าใหม่
                    </li>
                  </>
                )}
                <li>โครงสร้างหัวคอลัมน์ชีตหลักทั้งหมด และการเชื่อมต่อ Google Apps Script URL</li>
                <li>บันทึกประวัติจุดเริ่มต้นลงแท็บ <strong className="font-mono">System_Version_Log</strong></li>
              </ul>
            </div>

            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={onCancel}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                data-testid="factory-reset-step1-next"
                onClick={() => setStep(2)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700"
              >
                ไปขั้นตอนยืนยันที่ 2 / 2
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs leading-relaxed text-amber-950">
              <strong>การดำเนินการนี้ไม่สามารถย้อนกลับได้:</strong>{' '}
              เพื่อป้องกันการกดผิดพลาด กรุณาพิมพ์คำว่า{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-red-700">
                RESET
              </code>{' '}
              ในช่องด้านล่างและติ๊กยืนยันรับทราบ
            </div>

            <div>
              <label
                htmlFor="factory-reset-confirm-phrase"
                className="block text-xs font-bold text-slate-700"
              >
                พิมพ์คำว่า <span className="font-mono text-red-700">RESET</span> เพื่อยืนยัน *
              </label>
              <input
                id="factory-reset-confirm-phrase"
                data-testid="factory-reset-phrase-input"
                type="text"
                autoComplete="off"
                autoFocus
                disabled={busy}
                value={phrase}
                onChange={(e) => {
                  setPhrase(e.target.value);
                  setLocalError('');
                }}
                placeholder="พิมพ์ RESET"
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm font-bold tracking-wider text-slate-900 uppercase focus:border-red-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="factory-reset-initial-pin"
                  className="block text-xs font-bold text-slate-700"
                >
                  กำหนดรหัส PIN เริ่มต้นของ Admin (6 หลัก · ไม่บังคับ)
                </label>
                <input
                  id="factory-reset-initial-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  disabled={busy}
                  value={initialPin}
                  onChange={(e) => {
                    setInitialPin(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setLocalError('');
                  }}
                  placeholder="เว้นว่าง = ใช้ค่าเริ่มต้น"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="factory-reset-owner-key"
                  className="block text-xs font-bold text-slate-700"
                >
                  OWNER_SECRET_KEY (หากตั้งล็อกไว้ในเซิร์ฟเวอร์)
                </label>
                <input
                  id="factory-reset-owner-key"
                  type="password"
                  autoComplete="off"
                  disabled={busy}
                  value={ownerKey}
                  onChange={(e) => {
                    setOwnerKey(e.target.value);
                    setLocalError('');
                  }}
                  placeholder="กรอกเฉพาะกรณีเปิดล็อก Owner Key"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 placeholder:font-sans focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
              <input
                type="checkbox"
                data-testid="factory-reset-ack-checkbox"
                checked={acknowledged}
                disabled={busy}
                onChange={(e) => {
                  setAcknowledged(e.target.checked);
                  setLocalError('');
                }}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
              />
              <span>
                {isFull
                  ? 'รับทราบว่าข้อมูลงานซ่อม คลังอะไหล่ ใบเสนอราคา ลงเวลา และผู้ใช้อื่นทั้งหมดจะถูกล้าง เพื่อเริ่มนับ 1 ใหม่โดยเหลือเฉพาะบัญชี Admin เพียงบัญชีเดียว'
                  : 'รับทราบว่ารายชื่อผู้ใช้และพนักงานอื่นทั้งหมดจะถูกลบออก เพื่อเหลือเฉพาะบัญชี Admin เพียงบัญชีเดียว'}
              </span>
            </label>

            {localError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {localError}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-between">
              <button
                type="button"
                disabled={busy}
                onClick={() => setStep(1)}
                className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                ย้อนกลับ
              </button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onCancel}
                  className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="factory-reset-confirm-btn"
                  disabled={!canExecute}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                  {busy
                    ? 'กำลังรีเซ็ตและซิงก์...'
                    : isNewClient
                      ? 'ยืนยันล้างข้อมูลส่งมอบลูกค้าใหม่'
                      : isFull
                        ? 'ยืนยันเริ่มนับ 1 ใหม่ทันที'
                        : 'ยืนยันเหลือ Admin คนเดียว'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
