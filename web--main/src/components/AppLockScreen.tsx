import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, Play } from 'lucide-react';
import {
  STAFF_DEMO_PIN,
  StaffMember,
  verifyDemoPin,
} from '../utils/staffLiveDemoLogic';

interface AppLockScreenProps {
  staffMembers: StaffMember[];
  selectedStaffId: string;
  onSelectStaffId: (staffId: string) => void;
  onUnlock: (staffId: string) => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLEAR', '0', 'BACK'] as const;

export function AppLockScreen({
  staffMembers,
  selectedStaffId,
  onSelectStaffId,
  onUnlock,
}: AppLockScreenProps) {
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const activeStaff =
    staffMembers.find((s) => s.id === selectedStaffId) ?? staffMembers[0];

  const attemptUnlock = useCallback(
    (candidatePin: string) => {
      if (verifyDemoPin(candidatePin)) {
        setErrorMsg(null);
        setUnlocking(true);
        window.setTimeout(() => {
          onUnlock(activeStaff?.id ?? staffMembers[0]?.id ?? 'emp-01');
        }, 120);
      } else {
        setErrorMsg(`รหัสไม่ถูกต้อง กรุณากด ${STAFF_DEMO_PIN} หรือใช้ปุ่มทดลองใช้งานด้านล่าง`);
        setPin('');
      }
    },
    [activeStaff, onUnlock, staffMembers]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (unlocking) return;
      setErrorMsg(null);
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + digit;
        if (next.length === 4) {
          window.setTimeout(() => attemptUnlock(next), 80);
        }
        return next;
      });
    },
    [attemptUnlock, unlocking]
  );

  const handleBackspace = useCallback(() => {
    if (unlocking) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  }, [unlocking]);

  const handleClear = useCallback(() => {
    if (unlocking) return;
    setErrorMsg(null);
    setPin('');
  }, [unlocking]);

  const handleInstantDemoUnlock = () => {
    if (unlocking) return;
    setErrorMsg(null);
    setPin(STAFF_DEMO_PIN);
    setUnlocking(true);
    window.setTimeout(() => {
      onUnlock(activeStaff?.id ?? staffMembers[0]?.id ?? 'emp-01');
    }, 100);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter' && pin.length === 4) {
        e.preventDefault();
        attemptUnlock(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attemptUnlock, handleBackspace, handleDigit, pin]);

  return (
    <div
      data-testid="staff-app-lock-screen"
      className="py-4 sm:py-6 flex items-center justify-center"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
        {/* Title & Clear Demo Context */}
        <div className="text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-navy-900 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="font-display text-xl font-bold text-navy-900">
            เข้าสู่ระบบพนักงาน
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            ระบบทดลองใช้งานสำหรับลูกค้าประเมินงาน · ข้อมูลแยกอิสระและรีเซ็ตได้ตลอดเวลา
          </p>
        </div>

        {/* 1-Click Instant Demo Entry */}
        <button
          type="button"
          data-testid="instant-demo-login-btn"
          onClick={handleInstantDemoUnlock}
          disabled={unlocking}
          className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap"
        >
          <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ทดลองใช้งานเดโม (PIN ทดลอง: {STAFF_DEMO_PIN})</span>
        </button>

        {/* Staff Selector */}
        <div className="space-y-1.5">
          <label
            htmlFor="demo-staff-select"
            className="block text-xs font-medium text-slate-500"
          >
            เข้าใช้งานในชื่อพนักงาน
          </label>
          <select
            id="demo-staff-select"
            value={activeStaff?.id ?? ''}
            onChange={(e) => onSelectStaffId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm font-medium text-navy-900 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:border-navy-900"
          >
            {staffMembers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {member.role}
              </option>
            ))}
          </select>
        </div>

        {/* PIN Indicators + Keypad */}
        <div className="pt-2 border-t border-slate-100 space-y-4">
          <div className="text-center space-y-3">
            <p className="text-xs text-slate-500">
              หรือลองกดรหัส PIN <span className="font-mono font-semibold text-navy-900 tabular-nums">{STAFF_DEMO_PIN}</span> ด้วยตนเอง
            </p>

            <div
              aria-label="ช่องแสดงรหัส PIN 4 หลัก"
              className="flex items-center justify-center gap-3.5"
            >
              {[0, 1, 2, 3].map((idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center font-mono text-base font-bold transition-colors ${
                      unlocking
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : filled
                          ? 'border-navy-900 bg-slate-50 text-navy-900'
                          : 'border-slate-200 bg-white text-slate-300'
                    }`}
                  >
                    {filled ? '●' : ''}
                  </div>
                );
              })}
            </div>

            {errorMsg && (
              <p role="alert" className="text-xs text-red-700 font-medium">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {KEYPAD_KEYS.map((key) => {
              if (key === 'CLEAR') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleClear}
                    disabled={unlocking || pin.length === 0}
                    className="min-h-[46px] rounded-xl text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-35 transition-colors"
                  >
                    ล้าง
                  </button>
                );
              }
              if (key === 'BACK') {
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={handleBackspace}
                    disabled={unlocking || pin.length === 0}
                    aria-label="ลบตัวเลขล่าสุด"
                    className="min-h-[46px] rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 transition-colors"
                  >
                    <Delete className="w-4 h-4" aria-hidden="true" />
                  </button>
                );
              }
              return (
                <button
                  key={key}
                  type="button"
                  data-testid={`pin-key-${key}`}
                  onClick={() => handleDigit(key)}
                  disabled={unlocking}
                  className="min-h-[46px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 active:bg-slate-100 font-mono text-base font-semibold text-navy-900 tabular-nums transition-colors"
                >
                  {key}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
