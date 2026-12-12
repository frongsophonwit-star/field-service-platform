import { FormEvent, useState } from 'react';
import {
  BadgeCheck,
  Bike,
  Check,
  CheckCircle2,
  CloudDownload,
  CloudUpload,
  Copy,
  ExternalLink,
  Handshake,
  MapPin,
  Percent,
  Phone,
  Plus,
  StickyNote,
  Tag,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  calculateConsignmentBreakdown,
  CONSIGNMENT_STATUS_LABELS,
  CONSIGNMENT_TYPE_LABELS,
  ConsignmentDraft,
  ConsignmentRatesConfig,
  ConsignmentStatus,
  ConsignmentSubmission,
  ConsignmentType,
  isSafeConsignmentDriveUrl,
} from '../utils/consignmentLogic';
import type { SurplusCategory, SurplusCondition } from '../utils/commerceHubLogic';
import type { MotorcycleCategory } from '../utils/motorcycleLogic';

interface OwnerConsignmentTabProps {
  consignments: ConsignmentSubmission[];
  rates: ConsignmentRatesConfig;
  onUpdateRates: (next: ConsignmentRatesConfig) => void;
  onAddOwnerConsignment?: (
    draft: ConsignmentDraft,
    autoPublish?: boolean
  ) => { ok: boolean; error?: string; created?: ConsignmentSubmission; publishedLabel?: string };
  onApproveAndPublish: (
    id: string,
    overrides: { askingPriceThb: number; commissionRatePct: number; ownerNote?: string }
  ) => { ok: boolean; error?: string; publishedLabel?: string };
  onMarkSold: (id: string) => void;
  onMarkPaidOut: (id: string) => void;
  onReject: (id: string, ownerNote?: string) => void;
  onDelete: (id: string) => void;
  hasRemoteBackend?: boolean;
  isSyncingRemote?: boolean;
  onPushSyncRemote?: () => Promise<{ ok: boolean; message: string }>;
  onPullSyncRemote?: () => Promise<{ ok: boolean; message: string }>;
}

function formatThb(amount: number): string {
  return `฿${(Number(Math.round(Number(amount) || 0)) || 0).toLocaleString('th-TH')}`;
}

export function OwnerConsignmentTab({
  consignments,
  rates,
  onUpdateRates,
  onAddOwnerConsignment,
  onApproveAndPublish,
  onMarkSold,
  onMarkPaidOut,
  onReject,
  onDelete,
  hasRemoteBackend = false,
  isSyncingRemote = false,
  onPushSyncRemote,
  onPullSyncRemote,
}: OwnerConsignmentTabProps) {
  const [filterStatus, setFilterStatus] = useState<'ALL' | ConsignmentStatus>('ALL');
  const [showAddForm, setShowAddForm] = useState(false);
  const [rateDraft, setRateDraft] = useState({
    motoCommissionPct: String(rates.motoCommissionPct),
    motoMinFeeThb: String(rates.motoMinFeeThb),
    surplusCommissionPct: String(rates.surplusCommissionPct),
    surplusMinFeeThb: String(rates.surplusMinFeeThb),
  });
  const [rateSavedMsg, setRateSavedMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // New consignment form state (Owner direct entry with real-time commission calculation)
  const [newType, setNewType] = useState<ConsignmentType>('SURPLUS_ITEM');
  const [newTitle, setNewTitle] = useState('');
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [newSurplusCategory, setNewSurplusCategory] = useState<SurplusCategory>('TOOLS');
  const [newCondition, setNewCondition] = useState<SurplusCondition>('USED_GOOD');
  const [newMotoCategory, setNewMotoCategory] = useState<MotorcycleCategory>('AUTOMATIC');
  const [newYear, setNewYear] = useState(String(new Date().getFullYear()));
  const [newMileageKm, setNewMileageKm] = useState('12000');
  const [newEngineCc, setNewEngineCc] = useState('125');
  const [newAskingPrice, setNewAskingPrice] = useState('3500');
  const [newCommissionPct, setNewCommissionPct] = useState(String(rates.surplusCommissionPct));
  const [newLocationArea, setNewLocationArea] = useState('กรุงเทพฯ / ปริมณฑล');
  const [newDescription, setNewDescription] = useState('');
  const [newImageDriveUrl, setNewImageDriveUrl] = useState('');
  const [newSellerName, setNewSellerName] = useState('');
  const [newSellerPhone, setNewSellerPhone] = useState('');
  const [newSellerLineId, setNewSellerLineId] = useState('');
  const [newOwnerNote, setNewOwnerNote] = useState('');
  const [addFormError, setAddFormError] = useState<string | null>(null);

  // Per-item editable price/rate/note before approval
  const [editMap, setEditMap] = useState<
    Record<string, { price: string; rate: string; note: string }>
  >({});

  const liveAddBreakdown = calculateConsignmentBreakdown(
    Number(newAskingPrice) || 0,
    newType,
    rates,
    newCommissionPct.trim() !== '' && Number.isFinite(Number(newCommissionPct))
      ? Number(newCommissionPct)
      : undefined
  );

  const resetAddForm = (targetType: ConsignmentType = newType) => {
    setNewTitle('');
    setNewCategoryLabel('');
    setNewAskingPrice(targetType === 'MOTORCYCLE' ? '45000' : '3500');
    setNewCommissionPct(
      String(targetType === 'MOTORCYCLE' ? rates.motoCommissionPct : rates.surplusCommissionPct)
    );
    setNewDescription('');
    setNewImageDriveUrl('');
    setNewSellerName('');
    setNewSellerPhone('');
    setNewSellerLineId('');
    setNewOwnerNote('');
    setAddFormError(null);
  };

  const handleSwitchNewType = (nextType: ConsignmentType) => {
    setNewType(nextType);
    setNewCommissionPct(
      String(nextType === 'MOTORCYCLE' ? rates.motoCommissionPct : rates.surplusCommissionPct)
    );
    if (nextType === 'MOTORCYCLE' && Number(newAskingPrice) < 5000) {
      setNewAskingPrice('45000');
    }
    if (nextType === 'SURPLUS_ITEM' && Number(newAskingPrice) >= 45000) {
      setNewAskingPrice('3500');
    }
  };

  const handleSubmitOwnerConsignment = (autoPublish: boolean) => {
    if (!onAddOwnerConsignment) return;
    setAddFormError(null);

    const trimmedDrive = newImageDriveUrl.trim();
    if (trimmedDrive && !isSafeConsignmentDriveUrl(trimmedDrive)) {
      setAddFormError('ลิงก์รูปภาพ Google Drive / HTTPS ไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://)');
      return;
    }

    const draft: ConsignmentDraft = {
      type: newType,
      title: newTitle,
      categoryLabel: newCategoryLabel.trim() || undefined,
      motoCategory: newType === 'MOTORCYCLE' ? newMotoCategory : undefined,
      year: newType === 'MOTORCYCLE' ? Number(newYear) || new Date().getFullYear() : undefined,
      mileageKm: newType === 'MOTORCYCLE' ? Number(newMileageKm) || 0 : undefined,
      engineCc: newType === 'MOTORCYCLE' ? Number(newEngineCc) || 125 : undefined,
      hasGreenBook: newType === 'MOTORCYCLE' ? true : undefined,
      surplusCategory: newType === 'SURPLUS_ITEM' ? newSurplusCategory : undefined,
      condition: newType === 'SURPLUS_ITEM' ? newCondition : undefined,
      askingPriceThb: Number(newAskingPrice) || 0,
      commissionRatePct:
        newCommissionPct.trim() !== '' && Number.isFinite(Number(newCommissionPct))
          ? Number(newCommissionPct)
          : undefined,
      locationArea: newLocationArea,
      description: newDescription,
      imageUrl: trimmedDrive || undefined,
      imageDriveUrl: trimmedDrive || undefined,
      sellerName: newSellerName,
      sellerPhone: newSellerPhone,
      sellerLineId: newSellerLineId.trim() || undefined,
      ownerNote: newOwnerNote.trim() || undefined,
    };

    const res = onAddOwnerConsignment(draft, autoPublish);
    if (!res.ok) {
      setAddFormError(res.error || 'ไม่สามารถบันทึกรายการฝากขายได้');
      return;
    }

    setActionMsg({
      ok: true,
      text: autoPublish
        ? `บันทึกและดันขึ้นหน้าร้านแล้ว: ${res.publishedLabel || newTitle} (ซ่อนค่าคอมฯ ยอดโอนคืน และเบอร์เจ้าของอัตโนมัติ)`
        : `บันทึกรายการฝากขาย ${res.created?.code || ''} เข้าระบบเรียบร้อยแล้ว`,
    });
    resetAddForm(newType);
    setShowAddForm(false);
  };

  const getEditFor = (item: ConsignmentSubmission) =>
    editMap[item.id] || {
      price: String(item.askingPriceThb),
      rate: String(item.commissionRatePct),
      note: item.ownerNote || '',
    };

  const setEditField = (
    item: ConsignmentSubmission,
    field: 'price' | 'rate' | 'note',
    value: string
  ) => {
    const current = getEditFor(item);
    setEditMap((prev) => ({
      ...prev,
      [item.id]: { ...current, [field]: value },
    }));
  };

  const handleSaveRates = (e: FormEvent) => {
    e.preventDefault();
    onUpdateRates({
      motoCommissionPct: Number(rateDraft.motoCommissionPct),
      motoMinFeeThb: Number(rateDraft.motoMinFeeThb),
      surplusCommissionPct: Number(rateDraft.surplusCommissionPct),
      surplusMinFeeThb: Number(rateDraft.surplusMinFeeThb),
    });
    setRateSavedMsg('บันทึกอัตราค่าบริการฝากขายมาตรฐานเรียบร้อยแล้ว');
    window.setTimeout(() => setRateSavedMsg(null), 4000);
  };

  const handleCopyPayoutSummary = async (item: ConsignmentSubmission) => {
    const summary = [
      `สรุปปิดการขายทรัพย์ฝากขาย (${item.code})`,
      `• รายการ: ${item.title}`,
      `• ราคาปิดการขาย: ${formatThb(item.askingPriceThb)}`,
      `• หักค่าบริการฝากขาย (${item.commissionRatePct}%): -${formatThb(item.commissionFeeThb)}`,
      `• ยอดโอนคืนเจ้าของทรัพย์สุทธิ: ${formatThb(item.netPayoutThb)}`,
      `ขอบคุณที่ไว้วางใจฝากขายกับทางร้านครับ`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handlePushSync = async () => {
    if (!onPushSyncRemote) return;
    const res = await onPushSyncRemote();
    setActionMsg({ ok: res.ok, text: res.message });
  };

  const handlePullSync = async () => {
    if (!onPullSyncRemote) return;
    const res = await onPullSyncRemote();
    setActionMsg({ ok: res.ok, text: res.message });
  };

  const pendingCount = consignments.filter((c) => c.status === 'PENDING_REVIEW').length;
  const listedCount = consignments.filter((c) => c.status === 'APPROVED_LISTED').length;
  const soldPendingPayoutCount = consignments.filter(
    (c) => c.status === 'SOLD_PENDING_PAYOUT'
  ).length;
  const totalCommissionEarned = consignments
    .filter((c) => c.status === 'SOLD_PENDING_PAYOUT' || c.status === 'PAID_OUT')
    .reduce((sum, c) => sum + c.commissionFeeThb, 0);

  const visibleList =
    filterStatus === 'ALL'
      ? consignments
      : consignments.filter((c) => c.status === filterStatus);

  return (
    <div data-testid="owner-consignment-tab" className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500">คำขอฝากขายรอตรวจสอบ</p>
          <p className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {pendingCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500">กำลังวางขายหน้าร้าน</p>
          <p className="font-mono text-2xl font-bold text-blue-800 mt-1 tabular-nums">
            {listedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500">ขายแล้ว (รอโอนคืนเจ้าของ)</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {soldPendingPayoutCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold text-slate-500">รายได้ค่าคอมมิชชันสะสม</p>
          <p className="font-mono text-2xl font-bold text-navy-900 mt-1 tabular-nums">
            {formatThb(totalCommissionEarned)}
          </p>
        </div>
      </div>

      {/* Top Action Bar: Add Direct Consignment + Google Sheets Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="font-display text-sm sm:text-base font-bold text-navy-900">
            รับฝากขาย &amp; ค่าคอมฯ (Consignments)
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            คำนวณค่าคอมฯ และยอดโอนคืนเจ้าของอัตโนมัติ · ดันขึ้นหน้าร้านโดยซ่อนข้อมูลส่วนตัวและ % ค่าคอมฯ 100%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onAddOwnerConsignment && (
            <button
              type="button"
              data-testid="owner-consignment-toggle-add-btn"
              onClick={() => {
                setShowAddForm((v) => !v);
                setAddFormError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
            >
              {showAddForm ? (
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{showAddForm ? 'ปิดฟอร์มเพิ่มรายการ' : 'เพิ่มรายการฝากขายใหม่'}</span>
            </button>
          )}

          {hasRemoteBackend && onPushSyncRemote && (
            <button
              type="button"
              data-testid="consignment-push-sheets-btn"
              disabled={isSyncingRemote}
              onClick={handlePushSync}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors"
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isSyncingRemote ? 'กำลังซิงก์...' : 'ซิงก์ขึ้น Google Sheets'}</span>
            </button>
          )}

          {hasRemoteBackend && onPullSyncRemote && (
            <button
              type="button"
              data-testid="consignment-pull-sheets-btn"
              disabled={isSyncingRemote}
              onClick={handlePullSync}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors"
            >
              <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ดึงจาก Sheets</span>
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Owner Direct Add Consignment Form */}
      {showAddForm && onAddOwnerConsignment && (
        <div
          data-testid="owner-consignment-add-form"
          className="bg-white border-2 border-navy-900/15 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-bold text-navy-900">
              บันทึกงานฝากขายใหม่ (Walk-in / LINE / โทรศัพท์)
            </h3>
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleSwitchNewType('SURPLUS_ITEM')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  newType === 'SURPLUS_ITEM'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                <span>อะไหล่ / เครื่องมือช่าง</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchNewType('MOTORCYCLE')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  newType === 'MOTORCYCLE'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <Bike className="w-3.5 h-3.5" aria-hidden="true" />
                <span>รถมอเตอร์ไซค์มือ 2</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ชื่อรายการ / รุ่นรถ *
              </label>
              <input
                type="text"
                data-testid="new-consignment-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={
                  newType === 'MOTORCYCLE'
                    ? 'เช่น Honda Click 160 ปี 2024 สีดำ'
                    : 'เช่น แคลมป์มิเตอร์ Fluke 302+ สภาพสวย'
                }
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ป้ายหมวดหมู่ (categoryLabel)
              </label>
              <input
                type="text"
                value={newCategoryLabel}
                onChange={(e) => setNewCategoryLabel(e.target.value)}
                placeholder={newType === 'MOTORCYCLE' ? 'รถออโตเมติก / เกียร์' : 'เครื่องมือวัด / อะไหล่'}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
            </div>

            {newType === 'MOTORCYCLE' ? (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    ประเภทรถ
                  </label>
                  <select
                    value={newMotoCategory}
                    onChange={(e) => setNewMotoCategory(e.target.value as MotorcycleCategory)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="AUTOMATIC">รถออโตเมติก</option>
                    <option value="CLASSIC_GEAR">รถเกียร์ / คลาสสิก</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    ปี ค.ศ. / เลขไมล์ (กม.)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={newYear}
                      onChange={(e) => setNewYear(e.target.value)}
                      placeholder="ปี ค.ศ."
                      className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                    />
                    <input
                      type="number"
                      value={newMileageKm}
                      onChange={(e) => setNewMileageKm(e.target.value)}
                      placeholder="ไมล์ กม."
                      className="w-full px-2.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    ขนาดเครื่องยนต์ (cc)
                  </label>
                  <input
                    type="number"
                    value={newEngineCc}
                    onChange={(e) => setNewEngineCc(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    หมวดคลังอะไหล่
                  </label>
                  <select
                    value={newSurplusCategory}
                    onChange={(e) => setNewSurplusCategory(e.target.value as SurplusCategory)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="TOOLS">เครื่องมือช่าง</option>
                    <option value="MOTO_PARTS">อะไหล่มอเตอร์ไซค์</option>
                    <option value="ELECTRONICS">อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    สภาพสินค้า
                  </label>
                  <select
                    value={newCondition}
                    onChange={(e) => setNewCondition(e.target.value as SurplusCondition)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    <option value="USED_GOOD">มือสองสภาพดี</option>
                    <option value="BENCH_TESTED">ตรวจเช็กวงจรโดยช่างแล้ว</option>
                    <option value="NEW_OLD_STOCK">ของใหม่ค้างสต็อก</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    พื้นที่/จังหวัด *
                  </label>
                  <input
                    type="text"
                    value={newLocationArea}
                    onChange={(e) => setNewLocationArea(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}

            {/* Pricing & Real-Time Commission Calculator */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ราคาตั้งขาย (askingPriceThb) *
              </label>
              <input
                type="number"
                min={150}
                data-testid="new-consignment-price"
                value={newAskingPrice}
                onChange={(e) => setNewAskingPrice(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                % ค่าคอมมิชชัน (commissionRatePct)
              </label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={50}
                data-testid="new-consignment-rate"
                value={newCommissionPct}
                onChange={(e) => setNewCommissionPct(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
              />
            </div>

            {newType === 'MOTORCYCLE' ? (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  พื้นที่นัดดูรถ *
                </label>
                <input
                  type="text"
                  value={newLocationArea}
                  onChange={(e) => setNewLocationArea(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ลิงก์รูปภาพ Google Drive / HTTPS
                </label>
                <input
                  type="url"
                  data-testid="new-consignment-drive-url"
                  value={newImageDriveUrl}
                  onChange={(e) => setNewImageDriveUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            )}

            {newType === 'MOTORCYCLE' && (
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  ลิงก์รูปภาพ Google Drive / HTTPS (imageDriveUrl)
                </label>
                <input
                  type="url"
                  data-testid="new-consignment-drive-url"
                  value={newImageDriveUrl}
                  onChange={(e) => setNewImageDriveUrl(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                />
              </div>
            )}

            {/* Real-time Commission & Net Payout Preview */}
            <div
              data-testid="new-consignment-live-breakdown"
              className="sm:col-span-2 lg:col-span-3 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
            >
              <div>
                <p className="text-[11px] text-slate-600">ราคาขายหน้าร้าน (สาธารณะ)</p>
                <p className="font-mono text-base font-bold text-navy-900">
                  {formatThb(liveAddBreakdown.askingPriceThb)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-amber-900">
                  ค่าคอมฯ ร้าน ({liveAddBreakdown.appliedRatePct}%) — ซ่อนจากลูกค้า
                </p>
                <p className="font-mono text-base font-bold text-amber-800">
                  +{formatThb(liveAddBreakdown.commissionFeeThb)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-emerald-900">
                  ยอดโอนคืนเจ้าของ (netPayoutThb) — ซ่อนจากลูกค้า
                </p>
                <p className="font-mono text-base font-bold text-emerald-800">
                  {formatThb(liveAddBreakdown.netPayoutThb)}
                </p>
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                รายละเอียดสินค้า / สภาพจริง (แสดงบนหน้าร้านเมื่อ Publish) *
              </label>
              <textarea
                rows={2}
                data-testid="new-consignment-description"
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="ระบุสภาพ การใช้งาน อุปกรณ์ครบ ตำหนิ (อย่างน้อย 8 ตัวอักษร)"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
              />
            </div>

            {/* Seller Private Info */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                ชื่อเจ้าของของ (sellerName) *
              </label>
              <input
                type="text"
                data-testid="new-consignment-seller-name"
                value={newSellerName}
                onChange={(e) => setNewSellerName(e.target.value)}
                placeholder="เช่น คุณสมชาย"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                เบอร์โทรเจ้าของ (sellerPhone) *
              </label>
              <input
                type="tel"
                data-testid="new-consignment-seller-phone"
                value={newSellerPhone}
                onChange={(e) => setNewSellerPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                LINE ID เจ้าของ (sellerLineId)
              </label>
              <input
                type="text"
                value={newSellerLineId}
                onChange={(e) => setNewSellerLineId(e.target.value)}
                placeholder="@line หรือ ID"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                บันทึกหลังบ้านช่าง (ownerNote — เห็นเฉพาะเจ้าของระบบ)
              </label>
              <input
                type="text"
                value={newOwnerNote}
                onChange={(e) => setNewOwnerNote(e.target.value)}
                placeholder="เช่น เลขบัญชีโอนคืนเจ้าของ / จุดตำหนิที่ตกลงกัน / นัดรับของ"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {addFormError && (
            <p className="text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2">
              {addFormError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              data-testid="new-consignment-save-pending-btn"
              onClick={() => handleSubmitOwnerConsignment(false)}
              className="px-4 py-2 text-xs font-semibold text-navy-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200"
            >
              บันทึกรอตรวจสอบ
            </button>
            <button
              type="button"
              data-testid="new-consignment-save-publish-btn"
              onClick={() => handleSubmitOwnerConsignment(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
            >
              <BadgeCheck className="w-4 h-4" aria-hidden="true" />
              <span>บันทึก &amp; ดันขึ้นหน้าร้าน (Publish)</span>
            </button>
          </div>
        </div>
      )}

      {/* Standard Commission Rate Configurator */}
      <form
        onSubmit={handleSaveRates}
        data-testid="consignment-rates-form"
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900">
              <Percent className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>ตั้งค่าอัตราหัก % ฝากขายมาตรฐาน (คำนวณตรงตาม % ไม่มีขั้นต่ำซับซ้อน)</span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              ใช้เป็นค่าเริ่มต้นเมื่อคำนวณค่าคอมฯ และยอดโอนคืนเจ้าของ (สามารถปรับรายชิ้นก่อนดันขึ้นหน้าร้านได้)
            </p>
          </div>
          <button
            type="submit"
            data-testid="consignment-save-rates-btn"
            className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            บันทึกอัตรา % มาตรฐาน
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              ค่าบริการฝากขายรถมอเตอร์ไซค์ (% ของราคาขายจริง)
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              max={50}
              data-testid="rate-moto-pct"
              value={rateDraft.motoCommissionPct}
              onChange={(e) =>
                setRateDraft((prev) => ({
                  ...prev,
                  motoCommissionPct: e.target.value,
                  motoMinFeeThb: '0',
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
              ค่าบริการฝากขายอะไหล่ / เครื่องมือช่าง (% ของราคาขายจริง)
            </label>
            <input
              type="number"
              step="0.5"
              min={0}
              max={50}
              data-testid="rate-surplus-pct"
              value={rateDraft.surplusCommissionPct}
              onChange={(e) =>
                setRateDraft((prev) => ({
                  ...prev,
                  surplusCommissionPct: e.target.value,
                  surplusMinFeeThb: '0',
                }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
            />
          </div>
        </div>

        {rateSavedMsg && (
          <p
            data-testid="consignment-rates-saved"
            className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2"
          >
            {rateSavedMsg}
          </p>
        )}
      </form>

      {/* Filter Bar + Feedback */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {(
              [
                { id: 'ALL', label: `ทั้งหมด (${consignments.length})` },
                { id: 'PENDING_REVIEW', label: `รอตรวจ (${pendingCount})` },
                { id: 'APPROVED_LISTED', label: `วางขายแล้ว (${listedCount})` },
                {
                  id: 'SOLD_PENDING_PAYOUT',
                  label: `รอโอนคืนเจ้าของ (${soldPendingPayoutCount})`,
                },
                { id: 'PAID_OUT', label: 'โอนครบแล้ว' },
                { id: 'REJECTED', label: 'ปฏิเสธ' },
              ] as Array<{ id: 'ALL' | ConsignmentStatus; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilterStatus(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  filterStatus === opt.id
                    ? 'bg-white text-navy-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {actionMsg && (
          <p
            data-testid="consignment-action-banner"
            className={`text-xs font-medium rounded-lg px-4 py-2.5 border ${
              actionMsg.ok
                ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
                : 'text-red-900 bg-red-50 border-red-200'
            }`}
          >
            {actionMsg.text}
          </p>
        )}
      </div>

      {/* Consignment Submissions Queue */}
      {visibleList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          ยังไม่มีรายการฝากขายในสถานะนี้
        </div>
      ) : (
        <div className="space-y-4">
          {visibleList.map((item) => {
            const edit = getEditFor(item);
            const previewPrice = Math.max(0, Math.round(Number(edit.price) || item.askingPriceThb));
            const previewRate = Number(edit.rate);
            const liveBreakdown =
              item.status === 'PENDING_REVIEW'
                ? calculateConsignmentBreakdown(
                    previewPrice,
                    item.type,
                    rates,
                    Number.isFinite(previewRate) ? previewRate : item.commissionRatePct
                  )
                : {
                    askingPriceThb: item.askingPriceThb,
                    appliedRatePct: item.commissionRatePct,
                    commissionFeeThb: item.commissionFeeThb,
                    netPayoutThb: item.netPayoutThb,
                    minFeeApplied: false,
                  };

            return (
              <article
                key={item.id}
                data-testid={`owner-consignment-card-${item.id}`}
                className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row gap-4">
                  {/* Thumbnail */}
                  <div className="w-full md:w-44 aspect-[4/3] bg-slate-100 rounded-lg overflow-hidden border border-slate-200 shrink-0">
                    {!failedImages[item.id] ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center text-slate-500">
                        {item.type === 'MOTORCYCLE' ? (
                          <Bike className="w-7 h-7 text-navy-900 mb-1" aria-hidden="true" />
                        ) : (
                          <Wrench className="w-7 h-7 text-navy-900 mb-1" aria-hidden="true" />
                        )}
                        <span className="text-[11px] font-medium line-clamp-2">{item.title}</span>
                      </div>
                    )}
                  </div>

                  {/* Details */}
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-navy-900">{item.code}</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-blue-800">
                          {item.type === 'MOTORCYCLE' ? (
                            <Bike className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {CONSIGNMENT_TYPE_LABELS[item.type]}
                        </span>
                        {item.categoryLabel && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            <Tag className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            {item.categoryLabel}
                          </span>
                        )}
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{item.createdAt}</span>
                      </div>

                      <span
                        data-testid={`consignment-status-${item.id}`}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                          item.status === 'PENDING_REVIEW'
                            ? 'bg-amber-50 text-amber-900 border-amber-200'
                            : item.status === 'APPROVED_LISTED'
                              ? 'bg-blue-50 text-blue-900 border-blue-200'
                              : item.status === 'SOLD_PENDING_PAYOUT'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                                : item.status === 'PAID_OUT'
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : 'bg-red-50 text-red-800 border-red-200'
                        }`}
                      >
                        {CONSIGNMENT_STATUS_LABELS[item.status]}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-navy-900">
                      {item.title}
                    </h3>

                    <p className="text-xs text-slate-600 leading-relaxed">{item.description}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <span>{item.locationArea}</span>
                      </span>
                      {item.type === 'MOTORCYCLE' && (
                        <span className="font-mono">
                          ปี {item.year || '—'} · ไมล์{' '}
                          {(Number(item.mileageKm) || 0).toLocaleString('th-TH')} กม. ·{' '}
                          {item.engineCc || 125} cc ·{' '}
                          {item.hasGreenBook !== false ? 'เล่มพร้อมโอน' : 'สอบถามเอกสาร'}
                        </span>
                      )}
                      {item.publishedItemId && (
                        <span
                          data-testid={`consignment-published-id-${item.id}`}
                          className="font-mono text-[11px] text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded"
                        >
                          รหัสหน้าร้าน: {item.publishedItemId}
                        </span>
                      )}
                      {item.imageDriveUrl && isSafeConsignmentDriveUrl(item.imageDriveUrl) && (
                        <a
                          href={item.imageDriveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          <span>เปิดรูปต้นฉบับ Drive</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    {/* Owner-only Private Seller Contact */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                      <span className="font-semibold text-navy-900">
                        ผู้ฝากขาย (เห็นเฉพาะหลังบ้าน): {item.sellerName}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-blue-800 font-semibold">
                        <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                        {item.sellerPhone}
                      </span>
                      {item.sellerLineId && (
                        <span className="text-emerald-800 font-medium">
                          LINE: {item.sellerLineId}
                        </span>
                      )}
                    </div>

                    {item.ownerNote && (
                      <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2 flex items-start gap-2 text-xs text-amber-950">
                        <StickyNote className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <strong>บันทึกหลังบ้าน:</strong> {item.ownerNote}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Commission & Action Bar */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  {item.status === 'PENDING_REVIEW' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-emerald-50/50 border border-emerald-200 rounded-lg p-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          ปรับราคาตั้งขายจริง (บาท)
                        </label>
                        <input
                          type="number"
                          min={100}
                          data-testid={`consignment-edit-price-${item.id}`}
                          value={edit.price}
                          onChange={(e) => setEditField(item, 'price', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          ปรับค่าคอมมิชชัน (%)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          max={50}
                          data-testid={`consignment-edit-rate-${item.id}`}
                          value={edit.rate}
                          onChange={(e) => setEditField(item, 'rate', e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          หมายเหตุช่าง (ownerNote · หลังบ้าน)
                        </label>
                        <input
                          type="text"
                          value={edit.note}
                          onChange={(e) => setEditField(item, 'note', e.target.value)}
                          placeholder="เช่น ตรวจสภาพแล้วเครื่องแน่น"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
                      <span>
                        ราคาขาย:{' '}
                        <strong className="font-mono text-navy-900">
                          {formatThb(liveBreakdown.askingPriceThb)}
                        </strong>
                      </span>
                      <span>
                        ค่าคอมร้าน ({liveBreakdown.appliedRatePct}%):{' '}
                        <strong className="font-mono text-amber-800">
                          +{formatThb(liveBreakdown.commissionFeeThb)}
                        </strong>
                      </span>
                      <span>
                        โอนคืนเจ้าของ:{' '}
                        <strong className="font-mono text-emerald-700">
                          {formatThb(liveBreakdown.netPayoutThb)}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {item.status === 'PENDING_REVIEW' && (
                        <>
                          <button
                            type="button"
                            data-testid={`consignment-approve-btn-${item.id}`}
                            onClick={() => {
                              const res = onApproveAndPublish(item.id, {
                                askingPriceThb: previewPrice,
                                commissionRatePct: Number.isFinite(previewRate)
                                  ? previewRate
                                  : item.commissionRatePct,
                                ownerNote: edit.note,
                              });
                              if (res.ok) {
                                setActionMsg({
                                  ok: true,
                                  text: `ดันขึ้นหน้าร้านเรียบร้อยแล้ว: ${res.publishedLabel || item.title} (ซ่อนค่าคอมฯ ยอดโอนคืน และเบอร์ผู้ฝากขายอัตโนมัติ)`,
                                });
                              } else if (res.error) {
                                setActionMsg({ ok: false, text: res.error });
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                          >
                            <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                            <span>ดันขึ้นหน้าร้าน (Publish)</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`consignment-reject-btn-${item.id}`}
                            onClick={() => {
                              onReject(item.id, edit.note);
                              setActionMsg({
                                ok: true,
                                text: `ปฏิเสธคำขอฝากขาย ${item.code} เรียบร้อยแล้ว`,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>ไม่ผ่านเกณฑ์</span>
                          </button>
                        </>
                      )}

                      {item.status === 'APPROVED_LISTED' && (
                        <button
                          type="button"
                          data-testid={`consignment-sold-btn-${item.id}`}
                          onClick={() => {
                            onMarkSold(item.id);
                            setActionMsg({
                              ok: true,
                              text: `ปิดการขาย ${item.code} แล้ว — ยอดโอนคืนผู้ฝากขาย ${formatThb(
                                item.netPayoutThb
                              )} (ค่าคอมร้าน ${formatThb(item.commissionFeeThb)})`,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 transition-colors"
                        >
                          <Handshake className="w-4 h-4" aria-hidden="true" />
                          <span>ปิดการขาย (รอโอนคืนเจ้าของ)</span>
                        </button>
                      )}

                      {item.status === 'SOLD_PENDING_PAYOUT' && (
                        <>
                          <button
                            type="button"
                            data-testid={`consignment-payout-btn-${item.id}`}
                            onClick={() => {
                              onMarkPaidOut(item.id);
                              setActionMsg({
                                ok: true,
                                text: `บันทึกโอนคืนเจ้าของของแล้ว (${item.code} · ${formatThb(
                                  item.netPayoutThb
                                )}) เรียบร้อย`,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors"
                          >
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            <span>โอนคืนเจ้าของของแล้ว</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyPayoutSummary(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                          >
                            {copiedId === item.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {copiedId === item.id ? 'คัดลอกสรุปยอดแล้ว' : 'คัดลอกสรุปโอนส่ง LINE'}
                            </span>
                          </button>
                        </>
                      )}

                      {item.status === 'PAID_OUT' && item.paidOutAt && (
                        <span className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                          โอนคืนแล้วเมื่อ {item.paidOutAt}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        aria-label={`ลบรายการ ${item.code}`}
                        className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
