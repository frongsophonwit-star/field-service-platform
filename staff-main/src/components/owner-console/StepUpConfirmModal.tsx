import React, { useEffect, useState } from 'react';
import { AlertTriangle, Lock, ShieldAlert, X } from 'lucide-react';

export interface StepUpConfirmationRequest {
  title: string;
  description: string;
  targetLabel?: string;
  impactNotes: string[];
  /** Exact uppercase phrase user must type to unlock confirmation (e.g. 'CONFIRM PROD', 'SUSPEND'). */
  confirmPhrase: string;
  confirmButtonLabel: string;
  tone?: 'danger' | 'warning';
  onConfirm: () => Promise<void>;
}

interface StepUpConfirmModalProps {
  request: StepUpConfirmationRequest | null;
  busy: boolean;
  errorText?: string | null;
  onClose: () => void;
  onExecute: () => Promise<void>;
}

export const StepUpConfirmModal: React.FC<StepUpConfirmModalProps> = ({
  request,
  busy,
  errorText,
  onClose,
  onExecute,
}) => {
  const [typedPhrase, setTypedPhrase] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    setTypedPhrase('');
    setAcknowledged(false);
  }, [request]);

  if (!request) return null;

  const expected = request.confirmPhrase.trim().toUpperCase();
  const matches = typedPhrase.trim().toUpperCase() === expected;
  const canConfirm = matches && acknowledged && !busy;
  const isDanger = request.tone !== 'warning';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    void onExecute();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-confirm-title"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
      >
        <div
          className={`flex items-start justify-between gap-3 px-5 py-4 border-b ${
            isDanger ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isDanger ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isDanger ? <ShieldAlert className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600">
                <Lock className="h-3 w-3" />
                Step-Up Security Confirmation
              </div>
              <h2 id="step-up-confirm-title" className="text-base font-bold text-slate-900 mt-0.5">
                {request.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่างยืนยันความปลอดภัย"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white/70 hover:text-slate-800 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm leading-relaxed text-slate-700">{request.description}</p>

          {request.targetLabel && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-slate-500">เป้าหมาย: </span>
              <span className="font-bold text-slate-900">{request.targetLabel}</span>
            </div>
          )}

          {request.impactNotes.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
              <div className="text-xs font-bold text-amber-900">ผลกระทบที่ต้องรับทราบก่อนยืนยัน:</div>
              <ul className="space-y-1 text-xs text-amber-900/90">
                {request.impactNotes.map((note, idx) => (
                  <li key={idx}>• {note}</li>
                ))}
              </ul>
            </div>
          )}

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 p-3 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={busy}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              ข้าพเจ้าตรวจสอบเป้าหมายและสภาพแวดล้อมเรียบร้อยแล้ว และยอมรับให้บันทึกคำสั่งนี้ลงใน Audit Log แบบถาวร
            </span>
          </label>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              พิมพ์คำยืนยัน{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-red-700">
                {expected}
              </code>{' '}
              เพื่อปลดล็อกปุ่มดำเนินการ
            </label>
            <input
              type="text"
              value={typedPhrase}
              onChange={(e) => setTypedPhrase(e.target.value)}
              disabled={busy}
              autoComplete="off"
              spellCheck={false}
              placeholder={expected}
              className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono uppercase tracking-wide text-slate-900 focus:border-red-500 focus:outline-none disabled:bg-slate-100"
            />
          </div>

          {errorText && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
            >
              {errorText}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className={`min-h-[42px] rounded-xl px-4 py-2 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-45 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-amber-600 hover:bg-amber-700'
            }`}
          >
            {busy ? 'กำลังดำเนินการ...' : request.confirmButtonLabel}
          </button>
        </div>
      </form>
    </div>
  );
};
