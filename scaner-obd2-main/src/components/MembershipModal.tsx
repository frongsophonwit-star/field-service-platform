import { useEffect, useState } from 'react';
import { Check, Crown, Lock, LogIn, ShieldCheck, X } from 'lucide-react';
import { MemberPlan, MemberProfile } from '../types/diagnostic';

interface MembershipModalProps {
  open: boolean;
  lockedFeatureLabel: string | null;
  cloudUser: { uid: string; email: string | null; displayName: string | null } | null;
  profile: MemberProfile | null;
  isPro: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSignInGoogle: () => Promise<void>;
  onSelectPlan: (plan: MemberPlan, shopName: string) => Promise<void>;
}

const PLAN_OPTIONS: Array<{
  id: Exclude<MemberPlan, 'free'>;
  title: string;
  price: string;
  cycle: string;
  note: string;
  highlight?: boolean;
}> = [
  {
    id: 'pro_trial',
    title: 'ทดลองใช้ Pro ฟรี 7 วัน',
    price: '฿0',
    cycle: '7 วันแรก',
    note: 'ปลดล็อกทุกฟังก์ชันสำคัญทันที ไม่ต้องผูกบัตร เพื่อทดสอบกับรถจริงก่อนสมัคร'
  },
  {
    id: 'pro_monthly',
    title: 'สมาชิก Pro รายเดือน',
    price: '฿149',
    cycle: '/ เดือน',
    note: 'เหมาะสำหรับช่างและอู่ซ่อมที่ใช้งานประจำ ยกเลิกหรือสลับแพ็กเกจได้ทุกเมื่อ'
  },
  {
    id: 'pro_yearly',
    title: 'สมาชิก Pro รายปี (คุ้มสุด)',
    price: '฿1,190',
    cycle: '/ ปี',
    note: 'ประหยัด 33% เฉลี่ยเดือนละ ฿99 พร้อมซิงก์ประวัติรถลูกค้าบนคลาวด์ไม่จำกัด',
    highlight: true
  }
];

const FEATURE_MATRIX: Array<{
  feature: string;
  free: string;
  pro: string;
}> = [
  {
    feature: 'เชื่อมต่อสายสแกน + อ่านโค้ด ECU (Mode 03 / 07) และ Freeze Frame',
    free: 'ฟรีไม่จำกัด',
    pro: 'รวมอยู่ในแพ็กเกจ'
  },
  {
    feature: 'ผังปลั๊กสแกนทุกรุ่น + ตัวนับไฟกระพริบหน้าปัด Honda + หน้าทดลอง (Demo)',
    free: 'ฟรีไม่จำกัด',
    pro: 'รวมอยู่ในแพ็กเกจ'
  },
  {
    feature: 'ค่าสดเซ็นเซอร์พื้นฐาน 3 ค่า (RPM, แบตเตอรี่, อุณหภูมิเครื่อง)',
    free: 'ฟรีไม่จำกัด',
    pro: 'ครบ 9 ค่า + กราฟสัญญาณ'
  },
  {
    feature: 'ลบโค้ดและดับไฟรูปเครื่องยนต์ (Clear DTCs Mode 04 & Reset MIL)',
    free: 'ต้องสมัคร Pro',
    pro: 'ปลดล็อกเต็มระบบ'
  },
  {
    feature: 'ภาพจุดตรวจซ่อมจริง + ค่ามาตรฐานมัลติมิเตอร์ + เช็กลิสต์วิธีแก้ทีละขั้น',
    free: 'ดูชื่อโค้ด/อาการ',
    pro: 'ภาพจุดซ่อมจริงครบทุกโค้ด'
  },
  {
    feature: 'เทสแอคชูเอเตอร์, รีเซ็ต TPS / ISC / โหมดความสูง 1–4 และเทสแบต/แผ่นชาร์จ',
    free: 'ต้องสมัคร Pro',
    pro: 'ปลดล็อกเต็มระบบ'
  },
  {
    feature: 'ซิงก์ประวัติรถลูกค้าบนคลาวด์ไม่จำกัด + ส่งออก CSV + พิมพ์ใบรายงาน',
    free: 'ในเครื่อง 5 รายการ',
    pro: 'ไม่จำกัด + คลาวด์ + CSV/พิมพ์'
  }
];

function formatPlanName(plan: MemberPlan): string {
  switch (plan) {
    case 'pro_trial':
      return 'MotoDiag Pro (ทดลองใช้ฟรี 7 วัน)';
    case 'pro_monthly':
      return 'MotoDiag Pro (รายเดือน)';
    case 'pro_yearly':
      return 'MotoDiag Pro (รายปี)';
    default:
      return 'แพ็กเกจฟรี (Free)';
  }
}

function formatExpiryThai(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function MembershipModal({
  open,
  lockedFeatureLabel,
  cloudUser,
  profile,
  isPro,
  isSubmitting,
  errorMessage,
  onClose,
  onSignInGoogle,
  onSelectPlan
}: MembershipModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<Exclude<MemberPlan, 'free'>>('pro_trial');
  const [shopName, setShopName] = useState(profile?.shopName ?? '');

  useEffect(() => {
    if (profile?.shopName) {
      setShopName(profile.shopName);
    }
    if (profile?.plan && profile.plan !== 'free') {
      setSelectedPlan(profile.plan);
    }
  }, [profile]);

  if (!open) return null;

  const expiryText = profile?.expiresAtIso ? formatExpiryThai(profile.expiresAtIso) : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="membership-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl my-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-600 dark:text-amber-400">
              <Crown className="w-3.5 h-3.5 shrink-0" />
              <span>สิทธิ์สมาชิก MotoDiag ECU</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">
                สถานะปัจจุบัน: {isPro && profile ? formatPlanName(profile.plan) : 'แพ็กเกจฟรี (Free)'}
              </span>
            </div>
            <h2
              id="membership-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50 mt-1"
            >
              สมัครสมาชิก MotoDiag Pro เพื่อปลดล็อกฟีเจอร์ซ่อมสำคัญทั้งหมด
            </h2>
            {lockedFeatureLabel && !isPro && (
              <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>ฟีเจอร์ที่คุณเลือกต้องใช้สิทธิ์สมาชิก Pro: {lockedFeatureLabel}</span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างสมัครสมาชิก"
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Active Pro Status Summary */}
          {isPro && profile && (
            <div className="rounded-md border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-200">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>บัญชีของคุณเปิดใช้งาน {formatPlanName(profile.plan)} แล้ว</span>
                </div>
                <div className="text-xs text-emerald-700/90 dark:text-emerald-300/90">
                  {cloudUser?.email ?? 'บัญชีสมาชิก'}
                  {profile.shopName ? ` · อู่/ร้าน: ${profile.shopName}` : ''}
                  {expiryText ? ` · ใช้งานได้ถึง ${expiryText}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void onSelectPlan('free', shopName)}
                className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D131A] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                สลับกลับเป็นแพ็กเกจฟรี (ทดสอบล็อก)
              </button>
            </div>
          )}

          {/* Error Notice */}
          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300"
            >
              {errorMessage}
            </div>
          )}

          {/* Free vs Pro Comparison Table */}
          <div className="rounded-md border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="grid grid-cols-12 bg-slate-50 dark:bg-[#0D131A] border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs font-semibold">
              <div className="col-span-6 text-slate-700 dark:text-slate-300">ความสามารถของแอป</div>
              <div className="col-span-3 text-center text-slate-500 dark:text-slate-400">ฟรี (Free)</div>
              <div className="col-span-3 text-center text-amber-600 dark:text-amber-400">สมาชิก Pro</div>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {FEATURE_MATRIX.map((row) => {
                const lockedInFree = row.free === 'ต้องสมัคร Pro';
                return (
                  <div key={row.feature} className="grid grid-cols-12 px-3.5 py-2.5 items-center gap-2">
                    <div className="col-span-6 text-slate-800 dark:text-slate-200 leading-snug">
                      {row.feature}
                    </div>
                    <div
                      className={`col-span-3 text-center font-medium ${
                        lockedInFree
                          ? 'text-slate-400 dark:text-slate-500'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lockedInFree ? 'ล็อก (Pro)' : row.free}
                    </div>
                    <div className="col-span-3 text-center font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{row.pro}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 1: Account Sign-In or Step 2: Plan Activation */}
          {!cloudUser ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  ขั้นตอนที่ 1: ลงทะเบียน / เข้าสู่ระบบด้วยบัญชี Google
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  ผูกสิทธิ์ MotoDiag Pro กับบัญชี Google ของคุณเพื่อปลดล็อกข้ามอุปกรณ์ และซิงก์ประวัติการสแกนลูกค้าอย่างปลอดภัย
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => void onSignInGoogle()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                สมัคร / เข้าสู่ระบบด้วย Google
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  เลือกแพ็กเกจสมาชิก MotoDiag Pro ({cloudUser.email ?? cloudUser.displayName})
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  บันทึกสิทธิ์ลงฐานข้อมูลบัญชีทันที
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {PLAN_OPTIONS.map((plan) => {
                  const active = selectedPlan === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlan(plan.id)}
                      className={`text-left p-4 rounded-lg border transition-colors flex flex-col justify-between gap-3 cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-[#0D131A]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {plan.title}
                          </span>
                          {plan.highlight && (
                            <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                              แนะนำ
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex items-baseline gap-1">
                          <span className="font-mono tabular-nums text-2xl font-bold text-slate-900 dark:text-slate-50">
                            {plan.price}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {plan.cycle}
                          </span>
                        </div>
                      </div>
                      <p className="text-[11.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {plan.note}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-3 pt-1">
                <div className="flex-1">
                  <label
                    htmlFor="member-shop-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    ชื่ออู่ / ชื่อช่าง (ไม่บังคับ · แสดงบนหน้าโปรไฟล์และใบรายงาน)
                  </label>
                  <input
                    id="member-shop-name"
                    type="text"
                    maxLength={100}
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="เช่น ช่างเอก มอเตอร์ไซค์หัวฉีด"
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void onSelectPlan(selectedPlan, shopName)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Crown className="w-4 h-4 shrink-0" />
                  {isSubmitting
                    ? 'กำลังเปิดสิทธิ์สมาชิก...'
                    : selectedPlan === 'pro_trial'
                    ? 'เริ่มทดลองใช้ Pro ฟรี 7 วัน'
                    : selectedPlan === 'pro_monthly'
                    ? 'สมัคร Pro รายเดือน (฿149)'
                    : 'สมัคร Pro รายปี (฿1,190)'}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                หมายเหตุ: สำหรับรุ่นเผยแพร่บน Google Play Store สามารถเชื่อมต่อระบบชำระเงิน Google Play Billing เข้ากับสถานะบัญชีนี้ได้โดยตรง ในเวอร์ชันทดสอบนี้ระบบจะบันทึกและเปิดสิทธิ์สมาชิก Pro ลงบัญชี Firestore ของคุณทันที
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
