import { FormEvent, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Eye,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BILLING_CYCLE_LABELS,
  CODE_RENTAL_CATALOG,
  CodeSubscriptionItem,
  computeSubscriptionRemainingDays,
  ManualCodeSubscriptionDraft,
  resolveEffectiveSubscriptionStatus,
  SUBSCRIPTION_STATUS_LABELS,
  SubscriptionBillingCycle,
  SubscriptionStatus,
} from '../utils/subscriptionLogic';

interface OwnerSubscriptionsTabProps {
  subscriptions: CodeSubscriptionItem[];
  onApproveSubscription: (id: string) => void;
  onExtendSubscription: (id: string, extraDays: number) => void;
  onSwitchCycle: (id: string, nextCycle: SubscriptionBillingCycle) => void;
  onToggleSuspend: (id: string) => void;
  onAddManualSubscription: (
    draft: ManualCodeSubscriptionDraft
  ) => { ok: boolean; error?: string };
  onDeleteSubscription: (id: string) => void;
}

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

export function OwnerSubscriptionsTab({
  subscriptions,
  onApproveSubscription,
  onExtendSubscription,
  onSwitchCycle,
  onToggleSuspend,
  onAddManualSubscription,
  onDeleteSubscription,
}: OwnerSubscriptionsTabProps) {
  const [filter, setFilter] = useState<'ALL' | SubscriptionStatus>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [productId, setProductId] = useState(CODE_RENTAL_CATALOG[0].id);
  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>('MONTHLY');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerOrgOrDomain, setCustomerOrgOrDomain] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [previewSlip, setPreviewSlip] = useState<{
    subNo: string;
    customerName: string;
    url: string;
  } | null>(null);

  const selectedCatalog =
    CODE_RENTAL_CATALOG.find((p) => p.id === productId) || CODE_RENTAL_CATALOG[0];

  const pendingCount = subscriptions.filter((s) => s.status === 'PENDING').length;
  const activeCount = subscriptions.filter(
    (s) => resolveEffectiveSubscriptionStatus(s) === 'ACTIVE'
  ).length;
  const totalRevenue = subscriptions
    .filter((s) => s.status !== 'PENDING')
    .reduce((sum, s) => sum + s.priceThb, 0);

  const visibleList = subscriptions.filter((s) => {
    if (filter === 'ALL') return true;
    return resolveEffectiveSubscriptionStatus(s) === filter;
  });

  const handleAddSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddManualSubscription({
      productId: selectedCatalog.id,
      productName: selectedCatalog.name,
      billingCycle,
      priceThb:
        billingCycle === 'YEARLY'
          ? selectedCatalog.yearlyPriceThb
          : selectedCatalog.monthlyPriceThb,
      customerName,
      customerPhone,
      customerOrgOrDomain,
      note,
    });
    if (!res.ok) {
      setFormError(res.error || 'กรุณาตรวจสอบข้อมูลให้ครบถ้วน');
      return;
    }
    setCustomerName('');
    setCustomerPhone('');
    setCustomerOrgOrDomain('');
    setNote('');
    setFormError(null);
    setFormOpen(false);
  };

  return (
    <div data-testid="owner-tab-subscriptions" className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-navy-900">
            จัดการเช่าโค้ด &amp; สมาชิก (Code Rental Subscriptions)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            ตรวจสอบสลิปเช่าระบบ อนุมัติเปิดสิทธิ์ (+30 / +365 วันอัตโนมัติ) สลับแผนรายเดือน-รายปี ต่ออายุ และระงับสิทธิ์
          </p>
        </div>

        <button
          type="button"
          data-testid="owner-add-subscription-toggle-btn"
          onClick={() => {
            setFormOpen((p) => !p);
            setFormError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{formOpen ? 'ซ่อนฟอร์มเพิ่มสมาชิก' : 'เพิ่มผู้เช่าระบบเอง'}</span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x sm:divide-slate-200 text-xs">
        <div className="sm:pr-4">
          <p className="text-slate-500">รอตรวจสอบสลิป (PENDING)</p>
          <p className="font-mono text-xl font-bold text-amber-700 tabular-nums mt-0.5">
            {pendingCount} รายการ
          </p>
        </div>
        <div className="sm:px-4">
          <p className="text-slate-500">สมาชิกที่กำลังใช้งาน (ACTIVE)</p>
          <p className="font-mono text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
            {activeCount} รายการ
          </p>
        </div>
        <div className="sm:pl-4">
          <p className="text-slate-500">ยอดเช่าระบบที่อนุมัติแล้ว</p>
          <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {formatThb(totalRevenue)}
          </p>
        </div>
      </div>

      {/* Manual Add Form */}
      {formOpen && (
        <form
          onSubmit={handleAddSubmit}
          data-testid="owner-manual-subscription-form"
          className="bg-white border border-slate-300 rounded-xl p-5 space-y-4 text-xs"
          noValidate
        >
          <p className="font-display text-sm font-bold text-navy-900">
            เพิ่มผู้เช่าระบบและเปิดสิทธิ์ทันที (ACTIVE)
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ระบบที่ให้เช่า</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {CODE_RENTAL_CATALOG.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortName} ({formatThb(p.monthlyPriceThb)}/ด. · {formatThb(p.yearlyPriceThb)}/ปี)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">รอบบิลเช่าใช้งาน</label>
              <select
                value={billingCycle}
                onChange={(e) => setBillingCycle(e.target.value as SubscriptionBillingCycle)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="MONTHLY">รายเดือน (+30 วัน)</option>
                <option value="YEARLY">รายปี (+365 วัน)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ชื่อลูกค้า *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="เช่น คุณสมศักดิ์ ร้านช่างแอร์"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">เบอร์โทรศัพท์ *</label>
              <input
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ชื่อร้าน / โดเมน</label>
              <input
                type="text"
                value={customerOrgOrDomain}
                onChange={(e) => setCustomerOrgOrDomain(e.target.value)}
                placeholder="เช่น myshop.web.app"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น โอนเข้าบัญชีโดยตรง"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg"
            >
              บันทึก &amp; เปิดสิทธิ์ทันที
            </button>
          </div>
        </form>
      )}

      {/* Status Filter Strip */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg text-xs">
        {(
          [
            { id: 'ALL', label: `ทั้งหมด (${subscriptions.length})` },
            { id: 'PENDING', label: `รอตรวจสลิป (${pendingCount})` },
            { id: 'ACTIVE', label: `ใช้งานอยู่ (${activeCount})` },
            { id: 'SUSPENDED', label: 'ระงับสิทธิ์' },
            { id: 'EXPIRED', label: 'หมดอายุ' },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-navy-900 font-semibold shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Subscriptions List */}
      {visibleList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
          ยังไม่มีรายการเช่าระบบในหมวดสถานะนี้
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleList.map((sub) => {
            const effStatus = resolveEffectiveSubscriptionStatus(sub);
            const remDays = computeSubscriptionRemainingDays(sub.expiryDate);
            const nextCycle: SubscriptionBillingCycle =
              sub.billingCycle === 'YEARLY' ? 'MONTHLY' : 'YEARLY';

            return (
              <article
                key={sub.id}
                data-testid={`owner-sub-card-${sub.id}`}
                className={`bg-white border rounded-xl p-5 space-y-4 ${
                  effStatus === 'PENDING' ? 'border-amber-300' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-800">{sub.subNo}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-700">
                        {BILLING_CYCLE_LABELS[sub.billingCycle]}
                      </span>
                      <span
                        data-testid={`owner-sub-status-${sub.id}`}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          effStatus === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : effStatus === 'PENDING'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {SUBSCRIPTION_STATUS_LABELS[effStatus]}
                      </span>
                    </div>
                    <h4 className="font-display text-sm sm:text-base font-bold text-navy-900">
                      {sub.productName}
                    </h4>
                    <p className="text-xs text-slate-600">
                      ลูกค้า: <strong className="text-navy-900">{sub.customerName}</strong> · โทร{' '}
                      <span className="font-mono">{sub.customerPhone}</span> · ร้าน/โดเมน:{' '}
                      <span className="font-mono text-slate-800">{sub.customerOrgOrDomain}</span>
                    </p>
                    {sub.note && <p className="text-xs text-slate-500">หมายเหตุ: {sub.note}</p>}
                  </div>

                  <div className="text-left sm:text-right shrink-0 space-y-1">
                    <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                      {formatThb(sub.priceThb)}
                    </p>
                    {sub.expiryDate ? (
                      <p
                        data-testid={`owner-sub-expiry-${sub.id}`}
                        className="text-xs font-mono text-slate-600"
                      >
                        หมดอายุ {sub.expiryDate}{' '}
                        {remDays !== null && (
                          <span
                            className={`font-semibold ${
                              remDays >= 7
                                ? 'text-emerald-700'
                                : remDays >= 0
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            ({remDays >= 0 ? `เหลือ ${remDays} วัน` : `เกิน ${Math.abs(remDays)} วัน`})
                          </span>
                        )}
                      </p>
                    ) : (
                      <p className="text-xs text-amber-700 font-medium">
                        ยังไม่เริ่มนับอายุ (รออนุมัติสลิป)
                      </p>
                    )}
                  </div>
                </div>

                {/* Action Bar */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    {sub.slipDataUrl && (
                      <button
                        type="button"
                        data-testid={`owner-sub-view-slip-${sub.id}`}
                        onClick={() =>
                          setPreviewSlip({
                            subNo: sub.subNo,
                            customerName: sub.customerName,
                            url: sub.slipDataUrl!,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ดูสลิปโอนเงิน</span>
                      </button>
                    )}

                    {effStatus === 'PENDING' ? (
                      <button
                        type="button"
                        data-testid={`owner-sub-approve-${sub.id}`}
                        onClick={() => onApproveSubscription(sub.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          อนุมัติสลิป &amp; เปิดสิทธิ์ (+{sub.durationDays} วัน)
                        </span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          data-testid={`owner-sub-extend-30-${sub.id}`}
                          onClick={() => onExtendSubscription(sub.id, 30)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                          <span>ต่ออายุ +30 วัน</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`owner-sub-extend-365-${sub.id}`}
                          onClick={() => onExtendSubscription(sub.id, 365)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                        >
                          <CalendarClock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          <span>ต่ออายุ +365 วัน</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      data-testid={`owner-sub-switch-cycle-${sub.id}`}
                      onClick={() => onSwitchCycle(sub.id, nextCycle)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        สลับเป็น{nextCycle === 'YEARLY' ? 'รายปี' : 'รายเดือน'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {effStatus !== 'PENDING' && (
                      <button
                        type="button"
                        data-testid={`owner-sub-toggle-suspend-${sub.id}`}
                        onClick={() => onToggleSuspend(sub.id)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 font-semibold rounded-lg border ${
                          sub.status === 'SUSPENDED'
                            ? 'text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100'
                            : 'text-amber-800 bg-amber-50 border-amber-200 hover:bg-amber-100'
                        }`}
                      >
                        {sub.status === 'SUSPENDED' ? (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>เปิดสิทธิ์ใช้งาน</span>
                          </>
                        ) : (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>ระงับสิทธิ์</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label={`ลบรายการ ${sub.subNo}`}
                      onClick={() => onDeleteSubscription(sub.id)}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:text-red-700 hover:border-red-200 hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Slip Image Preview Modal */}
      {previewSlip && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewSlip(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full overflow-hidden shadow-2xl">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-navy-900">
                สลิปโอนเงิน {previewSlip.subNo} · {previewSlip.customerName}
              </p>
              <button
                type="button"
                aria-label="ปิดรูปสลิป"
                onClick={() => setPreviewSlip(null)}
                className="p-1 text-slate-500 hover:text-navy-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-slate-50 flex justify-center">
              <img
                src={previewSlip.url}
                alt={`สลิป ${previewSlip.subNo}`}
                className="max-h-[70vh] rounded-lg border border-slate-200 object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
