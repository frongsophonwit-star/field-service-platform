import { ChangeEvent, FormEvent, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  ImagePlus,
  Package,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  Send,
  ShieldAlert,
  Trash2,
  Truck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { GearProductItem } from '../types/commerceHub';
import {
  ChannelOrderDraft,
  compressImageFileToDataUrl,
  formatOrderShippingLabel,
  ORDER_STATUS_LABELS,
  REPAIR_PROGRESS_STEPS,
  REPAIR_STATUS_LABELS,
  RepairJob,
  RepairJobDraft,
  SURPLUS_CATEGORY_LABELS,
  SURPLUS_CONDITION_LABELS,
  SURPLUS_STATUS_LABELS,
  SurplusCategory,
  SurplusCondition,
  SurplusOrder,
  SurplusOrderStatus,
  SurplusProduct,
  SurplusProductDraft,
  SurplusProductStatus,
} from '../utils/commerceHubLogic';
import {
  ALL_ORDER_CHANNELS,
  ALL_REPAIR_CHANNELS,
  generateNextOrderNo,
  generateNextRepairNo,
  normalizeOrderChannel,
  normalizeRepairSourceChannel,
  ORDER_CHANNEL_LABELS,
  ORDER_CHANNEL_REF_PLACEHOLDERS,
  OrderChannel,
  REPAIR_CHANNEL_LABELS,
  RepairSourceChannel,
} from '../utils/documentNumberEngine';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { ConfirmActionModal } from './ui/SystemStates';
import { QrCodeSvg } from './QrCodeSvg';
import { SpreadsheetImportModal } from './SpreadsheetImportModal';
import { MultiImageUploader } from './MultiImageUploader';
import { emitAppToast } from '../contexts/ToastContext';

async function copyTextSafe(text: string): Promise<void> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // fallback below
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
  } finally {
    document.body.removeChild(ta);
  }
}

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

const EMPTY_PRODUCT_DRAFT: SurplusProductDraft = {
  title: '',
  category: 'TOOLS',
  condition: 'BENCH_TESTED',
  priceThb: 950,
  shippingFeeThb: 60,
  quantity: 1,
  status: 'AVAILABLE',
  imageUrl: '/src/assets/images/gear_clamp_meter_1796403723658.jpg',
  images: ['/src/assets/images/gear_clamp_meter_1796403723658.jpg'],
  description: '',
  secretSerialMark: '',
};

interface OwnerSurplusTabProps {
  products: SurplusProduct[];
  orders: SurplusOrder[];
  controlledSubTab?: 'orders' | 'products';
  onControlledSubTabChange?: (next: 'orders' | 'products') => void;
  onAddProduct: (draft: SurplusProductDraft) => { ok: boolean; error?: string };
  onUpdateProduct: (id: string, draft: SurplusProductDraft) => { ok: boolean; error?: string };
  onDeleteProduct: (id: string) => void;
  onConfirmOrder: (orderId: string) => void;
  onCancelOrderRestoreStock: (orderId: string) => void;
  onSaveOrderTracking: (orderId: string, trackingNo: string, carrierName?: string) => void;
  onCreateChannelOrder?: (
    draft: ChannelOrderDraft
  ) => { ok: boolean; error?: string; createdOrder?: SurplusOrder };
  onImportGearProducts: (
    items: GearProductItem[]
  ) => { ok: boolean; error?: string };
  onPushSyncRemote: () => Promise<{ ok: boolean; message: string }>;
  onPullSyncRemote: () => Promise<{ ok: boolean; message: string }>;
  onMoveToMotorcycles: () => void;
  onOpenCodeGsModal?: () => void;
}

const EMPTY_CHANNEL_ORDER_DRAFT: ChannelOrderDraft = {
  channel: 'SHOPEE',
  externalOrderRef: '',
  productId: '',
  productTitle: '',
  quantity: 1,
  itemPriceThb: 0,
  shippingFeeThb: 0,
  customerName: '',
  customerPhone: '',
  shippingAddress: '',
  status: 'PACKING',
  carrierName: 'SPX Express',
  trackingNo: '',
  notes: '',
};

export function OwnerSurplusTab({
  products,
  orders,
  controlledSubTab,
  onControlledSubTabChange,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onConfirmOrder,
  onCancelOrderRestoreStock,
  onSaveOrderTracking,
  onCreateChannelOrder,
  onImportGearProducts,
  onPushSyncRemote,
  onPullSyncRemote,
  onMoveToMotorcycles,
  onOpenCodeGsModal,
}: OwnerSurplusTabProps) {
  const [internalSubTab, setInternalSubTab] = useState<'orders' | 'products'>('orders');
  const subTab = controlledSubTab ?? internalSubTab;
  const setSubTab = (next: 'orders' | 'products') => {
    setInternalSubTab(next);
    onControlledSubTabChange?.(next);
  };
  const [channelFilter, setChannelFilter] = useState<'ALL' | OrderChannel>('ALL');
  const [orderFormOpen, setOrderFormOpen] = useState(false);
  const [orderDraft, setOrderDraft] = useState<ChannelOrderDraft>(EMPTY_CHANNEL_ORDER_DRAFT);
  const [orderFormError, setOrderFormError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SurplusProductDraft>(EMPTY_PRODUCT_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [carrierDrafts, setCarrierDrafts] = useState<Record<string, string>>({});
  const [slipPreview, setSlipPreview] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmSurplusAction, setConfirmSurplusAction] = useState<{
    kind: 'confirm_order' | 'cancel_order' | 'delete_product';
    id: string;
    orderNo?: string;
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
  } | null>(null);

  const pendingOrdersCount = orders.filter((o) => o.status === 'PENDING_SLIP').length;
  const nextAutoOrderNo = generateNextOrderNo(
    orders.map((o) => o.orderNo),
    orderDraft.channel
  );
  const filteredOrders =
    channelFilter === 'ALL'
      ? orders
      : orders.filter((o) => normalizeOrderChannel(o.channel) === channelFilter);

  const handleSelectOrderChannel = (channel: OrderChannel) => {
    const defaultCarrier =
      channel === 'SHOPEE'
        ? 'SPX Express'
        : channel === 'LAZADA'
          ? 'LEX Express'
          : channel === 'WEB_AUTO'
            ? 'รับรถหน้าร้าน / รถสไลด์'
            : 'Flash Express';
    const defaultStatus: SurplusOrderStatus =
      channel === 'SHOPEE' || channel === 'LAZADA' ? 'PACKING' : 'PENDING_SLIP';
    setOrderDraft((prev) => ({
      ...prev,
      channel,
      carrierName: defaultCarrier,
      status: defaultStatus,
    }));
    setOrderFormError(null);
  };

  const handleCreateOrderSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!onCreateChannelOrder) return;
    const res = onCreateChannelOrder(orderDraft);
    if (!res.ok) {
      setOrderFormError(res.error || 'กรุณาตรวจสอบข้อมูลใบสั่งซื้อ');
      return;
    }
    setOrderFormOpen(false);
    setOrderFormError(null);
    setOrderDraft(EMPTY_CHANNEL_ORDER_DRAFT);
    setNotice(
      `ออกเลขใบสั่งซื้ออัตโนมัติ ${res.createdOrder?.orderNo || ''} (${ORDER_CHANNEL_LABELS[orderDraft.channel]}) เรียบร้อยแล้ว`
    );
  };

  const openAddForm = () => {
    setEditingId(null);
    setDraft(EMPTY_PRODUCT_DRAFT);
    setFormError(null);
    setFormOpen(true);
    setSubTab('products');
  };

  const openEditForm = (p: SurplusProduct) => {
    setEditingId(p.id);
    const initialImages =
      Array.isArray(p.images) && p.images.length > 0
        ? p.images
        : p.imageUrl
          ? [p.imageUrl]
          : [];
    setDraft({
      title: p.title,
      category: p.category,
      condition: p.condition,
      priceThb: p.priceThb,
      shippingFeeThb: p.shippingFeeThb,
      quantity: p.quantity,
      status: p.status,
      imageUrl: initialImages[0] || p.imageUrl,
      images: initialImages,
      description: p.description,
      secretSerialMark: p.secretSerialMark || '',
    });
    setFormError(null);
    setFormOpen(true);
    setSubTab('products');
  };

  const handleProductImagesChange = (nextImages: string[]) => {
    setDraft((prev) => ({
      ...prev,
      images: nextImages,
      imageUrl: nextImages[0] || '',
    }));
    setFormError(null);
  };

  const handleProductSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = editingId ? onUpdateProduct(editingId, draft) : onAddProduct(draft);
    if (!res.ok) {
      const msg = res.error || 'กรุณาตรวจสอบข้อมูลสินค้า';
      setFormError(msg);
      emitAppToast(msg, 'error');
      return;
    }
    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
    const okMsg = editingId
      ? 'อัปเดตสินค้าในคลังแล้ว'
      : 'เพิ่มสินค้าใหม่ขึ้นหน้าร้านเรียบร้อยแล้ว';
    setNotice(okMsg);
    emitAppToast(okMsg, 'success');
  };

  const handleCopyLabel = async (order: SurplusOrder) => {
    await copyTextSafe(formatOrderShippingLabel(order));
    setCopiedOrderId(order.id);
    window.setTimeout(() => setCopiedOrderId(null), 2200);
  };

  const handlePullLatest = async () => {
    setNotice(null);
    const res = await onPullSyncRemote();
    setNotice(res.ok ? res.message : null);
    setFormError(res.ok ? null : res.message);
  };

  const handleImportConfirm = async (items: GearProductItem[]) => {
    const res = onImportGearProducts(items);
    if (!res.ok) return res;
    const syncRes = await onPushSyncRemote();
    setNotice(
      syncRes.ok
        ? `นำเข้า ${items.length} รายการและซิงก์ขึ้น Google Sheets เรียบร้อยแล้ว`
        : `นำเข้า ${items.length} รายการแล้ว (ยังไม่ได้ซิงก์: ${syncRes.message})`
    );
    setImportOpen(false);
    return { ok: true };
  };

  return (
    <div data-testid="owner-surplus-tab" className="space-y-5">
      {/* Quick Actions Toolbar (Sub-tabs hidden when controlled by single Segmented Pill Bar) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        {controlledSubTab === undefined ? (
          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              data-testid="surplus-subtab-orders"
              onClick={() => setSubTab('orders')}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'orders'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
              }`}
            >
              ออเดอร์เข้าใหม่ &amp; ตรวจสลิป ({orders.length})
              {pendingOrdersCount > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-mono font-bold bg-amber-50 text-amber-700 rounded-full">
                  รอตรวจ {pendingOrdersCount}
                </span>
              )}
            </button>
            <button
              type="button"
              data-testid="surplus-subtab-products"
              onClick={() => setSubTab('products')}
              className={`px-3 py-1.5 rounded-xl font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'products'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
              }`}
            >
              คลังสินค้า ({products.length})
            </button>
          </div>
        ) : (
          <div className="min-w-0">
            <h3 className="font-display text-sm sm:text-base font-bold text-[#0F244A]">
              {subTab === 'orders'
                ? `ออเดอร์เข้าใหม่ & ตรวจสลิป (${orders.length})`
                : `คลังสินค้าพร้อมส่ง (${products.length})`}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {subTab === 'orders'
                ? 'ตรวจสลิปโอนเงิน ยืนยันออเดอร์ และบันทึกเลขพัสดุจัดส่ง'
                : 'เพิ่ม/แก้ไขสินค้า จัดการสต็อก และนำเข้า CSV/Excel'}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>นำเข้า CSV / Excel</span>
          </button>
          <button
            type="button"
            onClick={handlePullLatest}
            className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>ดึงข้อมูลจาก Sheets</span>
          </button>
          {onOpenCodeGsModal && (
            <button
              type="button"
              onClick={onOpenCodeGsModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>Code.gs</span>
            </button>
          )}
          {onCreateChannelOrder && (
            <button
              type="button"
              data-testid="owner-create-channel-order-btn"
              onClick={() => {
                setSubTab('orders');
                setOrderFormOpen((v) => !v);
                setOrderFormError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>สร้างใบสั่งซื้อ</span>
            </button>
          )}
          <button
            type="button"
            data-testid="owner-add-product-btn"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>เพิ่มสินค้าใหม่</span>
          </button>
        </div>

        {importOpen && (
          <SpreadsheetImportModal
            target="gear"
            onClose={() => setImportOpen(false)}
            onConfirm={(items) =>
              handleImportConfirm(items as GearProductItem[])
            }
            onMoveTarget={onMoveToMotorcycles}
          />
        )}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">
            ปิด
          </button>
        </div>
      )}

      {/* SUBTAB A: ORDERS & SLIP VERIFICATION */}
      {subTab === 'orders' && (
        <div className="space-y-4">
          {/* Channel Filter Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setChannelFilter('ALL')}
                className={`px-3 py-1.5 rounded-xl font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  channelFilter === 'ALL'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-[#0F244A]'
                }`}
              >
                ทุกช่องทาง ({orders.length})
              </button>
              {ALL_ORDER_CHANNELS.map((ch) => {
                const count = orders.filter((o) => normalizeOrderChannel(o.channel) === ch).length;
                return (
                  <button
                    key={ch}
                    type="button"
                    data-testid={`order-channel-filter-${ch}`}
                    onClick={() => setChannelFilter(ch)}
                    className={`px-3 py-1.5 rounded-xl font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      channelFilter === ch
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-[#0F244A]'
                    }`}
                  >
                    {ORDER_CHANNEL_LABELS[ch]} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-Channel Auto-Numbered Order Form */}
          {orderFormOpen && onCreateChannelOrder && (
            <form
              data-testid="owner-channel-order-form"
              onSubmit={handleCreateOrderSubmit}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-display text-sm font-bold text-navy-900">
                    เปิดใบสั่งซื้อใหม่ (รองรับเว็บขายรถ · เว็บขายของ · Shopee · Lazada)
                  </h3>
                  <p className="text-slate-500 mt-0.5">
                    ระบบรันเลขใบสั่งซื้อแยกตามช่องทางให้อัตโนมัติไม่ซ้ำกัน
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-slate-500">เลขใบสั่งซื้อถัดไป (อัตโนมัติ)</p>
                  <p
                    data-testid="next-auto-order-no"
                    className="font-mono text-base font-bold text-blue-800 tabular-nums"
                  >
                    {nextAutoOrderNo}
                  </p>
                </div>
              </div>

              {/* Channel Selector */}
              <div className="flex flex-wrap items-center gap-1.5">
                {ALL_ORDER_CHANNELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    data-testid={`select-order-channel-${ch}`}
                    onClick={() => handleSelectOrderChannel(ch)}
                    className={`px-3 py-1.5 rounded-lg font-semibold border transition-colors whitespace-nowrap ${
                      orderDraft.channel === ch
                        ? 'bg-navy-900 text-white border-navy-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {ORDER_CHANNEL_LABELS[ch]}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block font-medium text-slate-600 mb-1">
                    ดึงจากสต็อกสินค้า (ไม่บังคับ)
                  </label>
                  <select
                    value={orderDraft.productId || ''}
                    onChange={(e) => {
                      const prod = products.find((p) => p.id === e.target.value);
                      setOrderDraft((prev) => ({
                        ...prev,
                        productId: e.target.value || '',
                        productTitle: prod ? prod.title : prev.productTitle,
                        itemPriceThb: prod ? prod.priceThb : prev.itemPriceThb,
                        shippingFeeThb: prod ? prod.shippingFeeThb : prev.shippingFeeThb,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">— กรอกชื่อสินค้า / รุ่นรถเอง —</option>
                    {products
                      .filter((p) => p.quantity > 0)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} (฿{(Number(p.priceThb) || 0).toLocaleString('th-TH')} · เหลือ {p.quantity})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="sm:col-span-6">
                  <label className="block font-medium text-slate-600 mb-1">
                    เลขอ้างอิงช่องทาง (Shopee / Lazada / ทะเบียนรถ)
                  </label>
                  <input
                    type="text"
                    value={orderDraft.externalOrderRef || ''}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({ ...prev, externalOrderRef: e.target.value }))
                    }
                    placeholder={ORDER_CHANNEL_REF_PLACEHOLDERS[orderDraft.channel]}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-6">
                  <label className="block font-medium text-slate-600 mb-1">
                    ชื่อสินค้า / รุ่นรถที่สั่งซื้อ *
                  </label>
                  <input
                    type="text"
                    required
                    value={orderDraft.productTitle}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({ ...prev, productTitle: e.target.value }))
                    }
                    placeholder={
                      orderDraft.channel === 'WEB_AUTO'
                        ? 'เช่น Honda PCX 160 ABS ปี 2023'
                        : 'เช่น มัลติมิเตอร์ Fluke 107 / อะไหล่แอร์'
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">จำนวน</label>
                  <input
                    type="number"
                    min={1}
                    value={orderDraft.quantity ?? 1}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({
                        ...prev,
                        quantity: Math.max(1, Number(e.target.value) || 1),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">ราคา/หน่วย (บาท) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={orderDraft.itemPriceThb || ''}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({
                        ...prev,
                        itemPriceThb: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-medium text-slate-600 mb-1">ค่าส่ง (บาท)</label>
                  <input
                    type="number"
                    min={0}
                    value={orderDraft.shippingFeeThb ?? 0}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({
                        ...prev,
                        shippingFeeThb: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-600 mb-1">ชื่อลูกค้า / ยูสเซอร์ *</label>
                  <input
                    type="text"
                    required
                    value={orderDraft.customerName}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({ ...prev, customerName: e.target.value }))
                    }
                    placeholder="ชื่อผู้ซื้อ หรือชื่อบัญชี Shopee/Lazada"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-600 mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="tel"
                    value={orderDraft.customerPhone || ''}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({ ...prev, customerPhone: e.target.value }))
                    }
                    placeholder="08x-xxx-xxxx"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label className="block font-medium text-slate-600 mb-1">เลขพัสดุ (ถ้ามีแล้ว)</label>
                  <input
                    type="text"
                    value={orderDraft.trackingNo || ''}
                    onChange={(e) =>
                      setOrderDraft((prev) => ({ ...prev, trackingNo: e.target.value }))
                    }
                    placeholder="เช่น TH0123456789"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {orderFormError && (
                <p className="text-xs font-medium text-red-700">{orderFormError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setOrderFormOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-navy-900"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="submit-channel-order-btn"
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs whitespace-nowrap cursor-pointer"
                >
                  บันทึกและออกเลข {nextAutoOrderNo}
                </button>
              </div>
            </form>
          )}

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-8 text-center text-sm text-slate-500">
              ยังไม่มีคำสั่งซื้อในช่องทางนี้
            </div>
          ) : (
            filteredOrders.map((order) => {
              const trackVal = trackingDrafts[order.id] ?? order.trackingNo ?? '';
              const carrierVal = carrierDrafts[order.id] ?? order.carrierName ?? 'Flash Express';
              const channelLabel = ORDER_CHANNEL_LABELS[normalizeOrderChannel(order.channel)];

              return (
                <article
                  key={order.id}
                  data-testid={`owner-order-card-${order.id}`}
                  className={`bg-white border rounded-2xl shadow-sm p-4 sm:p-5 space-y-4 ${
                    order.status === 'PENDING_SLIP'
                      ? 'border-amber-300 ring-1 ring-amber-200'
                      : 'border-slate-200/80'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-blue-800">{order.orderNo}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-slate-700">{channelLabel}</span>
                        {order.externalOrderRef && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-600">
                              อ้างอิง {order.externalOrderRef}
                            </span>
                          </>
                        )}
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">{order.createdAt}</span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                            order.status === 'PENDING_SLIP'
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : order.status === 'SHIPPED'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : order.status === 'CANCELLED'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-blue-50 text-blue-800 border-blue-200'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <h3 className="font-display text-sm sm:text-base font-bold text-navy-900">
                        {order.productTitle}
                      </h3>
                      <p className="text-xs text-slate-700">
                        <strong>ผู้รับ:</strong> {order.customerName} ({order.customerPhone})
                      </p>
                      <p className="text-xs text-slate-600">{order.shippingAddress}</p>
                    </div>

                    <div className="sm:text-right shrink-0 space-y-1">
                      <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                        {formatThb(order.totalThb)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        สินค้า {formatThb(order.itemPriceThb)} + ส่ง {formatThb(order.shippingFeeThb)}
                      </p>
                    </div>
                  </div>

                  {/* Slip Preview & Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
                    {order.slipDataUrl && (
                      <button
                        type="button"
                        onClick={() => setSlipPreview(order.slipDataUrl!)}
                        className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
                      >
                        <img
                          src={order.slipDataUrl}
                          alt="สลิปโอนเงิน"
                          className="w-6 h-6 object-cover rounded"
                        />
                        <span>ดูรูปสลิปโอนเงิน</span>
                      </button>
                    )}

                    <button
                      type="button"
                      data-testid={`copy-label-btn-${order.id}`}
                      onClick={() => handleCopyLabel(order)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      {copiedOrderId === order.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {copiedOrderId === order.id
                          ? 'คัดลอกที่อยู่แล้ว'
                          : 'คัดลอกชื่อ-ที่อยู่ผู้รับ'}
                      </span>
                    </button>

                    {order.status === 'PENDING_SLIP' && (
                      <>
                        <button
                          type="button"
                          data-testid={`confirm-order-btn-${order.id}`}
                          onClick={() =>
                            setConfirmSurplusAction({
                              kind: 'confirm_order',
                              id: order.id,
                              orderNo: order.orderNo,
                              title: `ยืนยันยอดเงินออเดอร์ ${order.orderNo}`,
                              description: `ยืนยันว่าได้รับยอด ${formatThb(order.totalThb)} จาก ${order.customerName} และเปลี่ยนสถานะเป็นกำลังแพ็กจัดส่ง`,
                              confirmLabel: 'ยืนยันยอดเงิน & ปิดการขาย',
                              tone: 'primary',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>ยืนยันยอดเงิน &amp; ปิดการขาย</span>
                        </button>
                        <button
                          type="button"
                          data-testid={`cancel-order-btn-${order.id}`}
                          onClick={() =>
                            setConfirmSurplusAction({
                              kind: 'cancel_order',
                              id: order.id,
                              orderNo: order.orderNo,
                              title: `ยกเลิกออเดอร์ ${order.orderNo} และคืนสต็อก`,
                              description: `ยืนยันการยกเลิกออเดอร์ของ ${order.customerName} (${order.productTitle} x${order.quantity}) และคืนสต็อกกลับเป็นพร้อมส่ง`,
                              confirmLabel: 'ยืนยันยกเลิก & คืนสต็อก',
                              tone: 'danger',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>ยกเลิก / คืนสต็อก</span>
                        </button>
                      </>
                    )}
                  </div>

                  {/* Tracking Number Bar */}
                  {order.status !== 'CANCELLED' && (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={carrierVal}
                        onChange={(e) =>
                          setCarrierDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Flash Express">Flash Express</option>
                        <option value="ไปรษณีย์ไทย EMS">ไปรษณีย์ไทย EMS</option>
                        <option value="J&T Express">J&amp;T Express</option>
                        <option value="Kerry Express">Kerry Express</option>
                      </select>
                      <input
                        type="text"
                        data-testid={`tracking-input-order-${order.id}`}
                        value={trackVal}
                        onChange={(e) =>
                          setTrackingDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                        }
                        placeholder="กรอกเลขพัสดุ (Tracking No.)"
                        className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        data-testid={`save-tracking-order-btn-${order.id}`}
                        onClick={() => {
                          onSaveOrderTracking(order.id, trackVal, carrierVal);
                          setNotice(`บันทึกเลขพัสดุออเดอร์ ${order.orderNo} เรียบร้อยแล้ว`);
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                      >
                        <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>บันทึกเลขพัสดุ</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* SUBTAB B: PRODUCTS INVENTORY */}
      {subTab === 'products' && (
        <div className="space-y-5">
          {formOpen && (
            <form
              data-testid="owner-product-form"
              onSubmit={handleProductSubmit}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-navy-900">
                  {editingId ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่เข้าคลังอะไหล่ & เครื่องมือช่าง'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-navy-900"
                >
                  ปิดฟอร์ม
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">ชื่อสินค้า *</label>
                  <input
                    type="text"
                    required
                    data-testid="prod-title-input"
                    value={draft.title}
                    onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                    placeholder="เช่น ดิจิทัลมัลติมิเตอร์ True-RMS / บอร์ดแอร์อินเวอร์เตอร์"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">หมวดหมู่</label>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, category: e.target.value as SurplusCategory }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(SURPLUS_CATEGORY_LABELS) as SurplusCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {SURPLUS_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">สภาพสินค้า</label>
                  <select
                    value={draft.condition}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, condition: e.target.value as SurplusCondition }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(SURPLUS_CONDITION_LABELS) as SurplusCondition[]).map((c) => (
                      <option key={c} value={c}>
                        {SURPLUS_CONDITION_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ราคาสินค้า (บาท) *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    data-testid="prod-price-input"
                    value={draft.priceThb}
                    onChange={(e) => setDraft((p) => ({ ...p, priceThb: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">ค่าจัดส่ง (บาท)</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.shippingFeeThb}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, shippingFeeThb: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">จำนวนคงเหลือ (ชิ้น)</label>
                  <input
                    type="number"
                    min={0}
                    value={draft.quantity}
                    onChange={(e) => setDraft((p) => ({ ...p, quantity: Number(e.target.value) }))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">สถานะ</label>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, status: e.target.value as SurplusProductStatus }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    {(Object.keys(SURPLUS_STATUS_LABELS) as SurplusProductStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {SURPLUS_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-amber-900 mb-1">
                    จุดมาร์ก / เลข Serial ลับ (เฉพาะเจ้าของร้าน — ซ่อนจากหน้าเว็บลูกค้า 100%)
                  </label>
                  <input
                    type="text"
                    data-testid="prod-secret-mark-input"
                    value={draft.secretSerialMark || ''}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, secretSerialMark: e.target.value }))
                    }
                    placeholder="เช่น SN-2026-099 · แต้มสีแดงใต้ขา C4 กันสับเปลี่ยนของ"
                    className="w-full px-3 py-2 text-sm font-mono bg-amber-50/50 border border-amber-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    รายละเอียดและผลการตรวจเช็กโดยช่าง
                  </label>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <MultiImageUploader
                    images={
                      Array.isArray(draft.images) && draft.images.length > 0
                        ? draft.images
                        : draft.imageUrl
                          ? [draft.imageUrl]
                          : []
                    }
                    onChange={handleProductImagesChange}
                    maxImages={10}
                    label="รูปสินค้า (รองรับสูงสุด 10 รูป · ตั้งรูปปกและลบรายรูปได้)"
                    helperText="เลือกหลายรูปพร้อมกันหรือเพิ่มทีละรูป ระบบบีบอัดอัตโนมัติ (960px WebP/JPEG) พร้อมเกราะป้องกันพื้นที่เต็ม"
                    inputTestId="owner-product-multi-image-input"
                  />
                </div>
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="prod-save-btn"
                  className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  บันทึกสินค้า
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {products.map((p) => (
              <div
                key={p.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex gap-3.5 items-start"
              >
                {p.imageUrl ? (
                  <img
                    src={p.imageUrl}
                    alt={p.title}
                    className="w-20 h-16 object-cover rounded-lg border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-20 h-16 rounded-lg border border-slate-200 bg-slate-100 text-slate-400 flex items-center justify-center text-[10px] font-medium shrink-0">
                    ไม่มีรูป
                  </div>
                )}
                <div className="flex-1 min-w-0 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-navy-900 leading-snug">{p.title}</h4>
                    <span className="font-mono font-bold text-blue-800 shrink-0">
                      {formatThb(p.priceThb)}
                    </span>
                  </div>
                  <p className="text-slate-500">
                    {SURPLUS_CATEGORY_LABELS[p.category]} · {SURPLUS_STATUS_LABELS[p.status]} · คงเหลือ{' '}
                    {p.quantity} ชิ้น (ส่ง +{formatThb(p.shippingFeeThb)})
                  </p>
                  {p.secretSerialMark && (
                    <p className="font-mono text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-0.5 inline-flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>มาร์กลับ: {p.secretSerialMark}</span>
                    </p>
                  )}
                  <div className="flex items-center gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => openEditForm(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                    >
                      <Pencil className="w-3 h-3" aria-hidden="true" />
                      <span>แก้ไข</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmSurplusAction({
                          kind: 'delete_product',
                          id: p.id,
                          title: 'ยืนยันการลบสินค้าออกจากคลัง',
                          description: `ต้องการลบ "${p.title}" (${formatThb(p.priceThb)}) ออกจากคลังอะไหล่ใช่หรือไม่?`,
                          confirmLabel: 'ยืนยันลบสินค้า',
                          tone: 'danger',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>ลบ</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Slip Zoom Modal */}
      {slipPreview && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSlipPreview(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-xl p-3 max-w-md w-full space-y-2">
            <div className="flex justify-between items-center text-xs font-bold text-navy-900">
              <span>หลักฐานสลิปโอนเงิน</span>
              <button type="button" onClick={() => setSlipPreview(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <img src={slipPreview} alt="สลิปโอนเงิน" className="w-full max-h-[75vh] object-contain rounded" />
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmSurplusAction)}
        title={confirmSurplusAction?.title || ''}
        description={confirmSurplusAction?.description || ''}
        confirmLabel={confirmSurplusAction?.confirmLabel || 'ยืนยัน'}
        tone={confirmSurplusAction?.tone || 'danger'}
        onConfirm={() => {
          if (!confirmSurplusAction) return;
          if (confirmSurplusAction.kind === 'confirm_order') {
            onConfirmOrder(confirmSurplusAction.id);
            setNotice(
              `ยืนยันยอดเงินออเดอร์ ${confirmSurplusAction.orderNo || ''} และตัดสต็อกเรียบร้อยแล้ว`
            );
          } else if (confirmSurplusAction.kind === 'cancel_order') {
            onCancelOrderRestoreStock(confirmSurplusAction.id);
            setNotice(
              `ยกเลิกออเดอร์ ${confirmSurplusAction.orderNo || ''} และคืนสต็อกกลับเป็นพร้อมส่งแล้ว`
            );
          } else {
            onDeleteProduct(confirmSurplusAction.id);
            setNotice('ลบสินค้าออกจากคลังเรียบร้อยแล้ว');
          }
          setConfirmSurplusAction(null);
        }}
        onCancel={() => setConfirmSurplusAction(null)}
      />
    </div>
  );
}

/* ============================================================================
   OWNER TAB 2: MAIL-IN REPAIR JOBS (งานซ่อมพัสดุ)
   ============================================================================ */

const EMPTY_REPAIR_DRAFT: RepairJobDraft = {
  sourceChannel: 'WEB_REPAIR',
  externalOrderRef: '',
  customerName: '',
  customerPhone: '',
  customerAddress: '',
  deviceName: '',
  faultDescription: '',
  quoteNote: '',
  repairDetail: '',
  repairFeeThb: 750,
  returnShippingFeeThb: 60,
  status: 'RECEIVED_REPAIRING',
  testMediaUrl: '',
};

interface OwnerRepairsTabProps {
  repairJobs: RepairJob[];
  paymentProfile: PaymentProfile;
  ownerName: string;
  onAddRepairJob: (draft: RepairJobDraft) => { ok: boolean; error?: string };
  onUpdateRepairJob: (
    jobId: string,
    patch: Partial<
      Pick<
        RepairJob,
        | 'status'
        | 'quoteNote'
        | 'repairDetail'
        | 'repairFeeThb'
        | 'returnShippingFeeThb'
        | 'testMediaUrl'
        | 'isPaid'
        | 'trackingNo'
        | 'carrierName'
        | 'allowPublicShowcase'
      >
    >
  ) => void;
  onDeleteRepairJob: (jobId: string) => void;
}

type OwnerRepairFilter = 'ALL' | 'WAITING_PARCEL' | 'PENDING_SLIP' | 'ACTIVE' | 'DONE';

export function OwnerRepairsTab({
  repairJobs,
  paymentProfile,
  ownerName,
  onAddRepairJob,
  onUpdateRepairJob,
  onDeleteRepairJob,
}: OwnerRepairsTabProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<RepairJobDraft>(EMPTY_REPAIR_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<OwnerRepairFilter>('ALL');

  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [feeDrafts, setFeeDrafts] = useState<Record<string, number>>({});
  const [shipFeeDrafts, setShipFeeDrafts] = useState<Record<string, number>>({});
  const [quoteNoteDrafts, setQuoteNoteDrafts] = useState<Record<string, string>>({});
  const [repairDetailDrafts, setRepairDetailDrafts] = useState<Record<string, string>>({});
  const [testMediaDrafts, setTestMediaDrafts] = useState<Record<string, string>>({});

  const [qrJob, setQrJob] = useState<RepairJob | null>(null);
  const [mediaPreview, setMediaPreview] = useState<{ src: string; title: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRepairAction, setConfirmRepairAction] = useState<{
    kind: 'delete_job' | 'toggle_paid';
    job: RepairJob;
    title: string;
    description: string;
    confirmLabel: string;
    tone: 'danger' | 'warning' | 'primary';
  } | null>(null);

  const nextAutoRepairNo = generateNextRepairNo(repairJobs.map((j) => j.jobNo));
  const pendingQuoteCount = repairJobs.filter((j) => j.status === 'WAITING_PARCEL').length;
  const pendingSlipCount = repairJobs.filter(
    (j) => Boolean(j.paymentSubmittedAt) && !j.isPaid
  ).length;

  const filteredJobs = repairJobs.filter((job) => {
    if (filter === 'WAITING_PARCEL') return job.status === 'WAITING_PARCEL';
    if (filter === 'PENDING_SLIP') return Boolean(job.paymentSubmittedAt) && !job.isPaid;
    if (filter === 'ACTIVE') {
      return (
        job.status === 'WAITING_PARCEL' ||
        job.status === 'RECEIVED_REPAIRING' ||
        job.status === 'REPAIRED_UNPAID'
      );
    }
    if (filter === 'DONE') return job.status === 'SHIPPED_BACK' || job.status === 'CANCELLED';
    return true;
  });

  const handleCreateJob = (e: FormEvent) => {
    e.preventDefault();
    const res = onAddRepairJob(draft);
    if (!res.ok) {
      setFormError(res.error || 'กรุณาตรวจสอบข้อมูลงานซ่อม');
      return;
    }
    setDraft(EMPTY_REPAIR_DRAFT);
    setFormError(null);
    setFormOpen(false);
    setNotice('บันทึกใบงานซ่อมพัสดุใหม่เรียบร้อยแล้ว ลูกค้าสามารถใช้เบอร์โทรเช็กสถานะได้ทันที');
  };

  const handleUploadTestPhoto = async (job: RepairJob, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await compressImageFileToDataUrl(file, 1080, 0.78);
    if (!res.ok || !res.dataUrl) {
      setNotice(res.error || 'ไม่สามารถอ่านรูปภาพผลทดสอบได้');
      return;
    }
    setTestMediaDrafts((prev) => ({ ...prev, [job.id]: res.dataUrl! }));
    onUpdateRepairJob(job.id, { testMediaUrl: res.dataUrl });
    setNotice(`อัปโหลดรูปทดสอบหลังซ่อมสำหรับ ${job.jobNo} เรียบร้อยแล้ว`);
  };

  const handleCopyInbound = async (jobId: string, trackingNo: string) => {
    await copyTextSafe(trackingNo);
    setCopiedId(jobId);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div data-testid="owner-repairs-tab" className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#0F244A]">
            จัดการงานซ่อมพัสดุ (Mail-in Electronics Repair)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ดูรูปอาการเสีย 1–7 รูป แจ้งราคาประเมิน ตรวจเลขพัสดุขาเข้า แนบคลิป/รูปทดสอบ ตรวจสลิป และใส่เลขพัสดุส่งกลับ
          </p>
        </div>
        <button
          type="button"
          data-testid="owner-add-repair-btn"
          onClick={() => {
            setFormOpen((v) => !v);
            setFormError(null);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>บันทึกงานซ่อมใหม่</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(
          [
            { id: 'ALL', label: `ทั้งหมด (${repairJobs.length})` },
            {
              id: 'WAITING_PARCEL',
              label: `รอประเมินราคา (${pendingQuoteCount})`,
              highlight: pendingQuoteCount > 0,
            },
            {
              id: 'PENDING_SLIP',
              label: `ส่งสลิปแล้วรอตรวจ (${pendingSlipCount})`,
              highlight: pendingSlipCount > 0,
            },
            { id: 'ACTIVE', label: 'กำลังดำเนินการ' },
            { id: 'DONE', label: 'จัดส่งแล้ว / ยกเลิก' },
          ] as Array<{ id: OwnerRepairFilter; label: string; highlight?: boolean }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`owner-repair-filter-${tab.id}`}
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-xl font-semibold border transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : tab.highlight
                  ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-[#0F244A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-semibold">
            ปิด
          </button>
        </div>
      )}

      {formOpen && (
        <form
          data-testid="owner-repair-form"
          onSubmit={handleCreateJob}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="font-display text-sm font-bold text-navy-900">
              เพิ่มใบงานรับซ่อมใหม่ (รันเลขอัตโนมัติ)
            </h3>
            <span className="font-mono text-sm font-bold text-blue-800 tabular-nums">
              เลขถัดไป: {nextAutoRepairNo}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ช่องทางรับแจ้งซ่อม</label>
              <select
                value={draft.sourceChannel || 'WEB_REPAIR'}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    sourceChannel: e.target.value as RepairSourceChannel,
                  }))
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {ALL_REPAIR_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {REPAIR_CHANNEL_LABELS[ch]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                เลขอ้างอิงคำสั่งซื้อ / ทะเบียนรถ (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={draft.externalOrderRef || ''}
                onChange={(e) => setDraft((p) => ({ ...p, externalOrderRef: e.target.value }))}
                placeholder="เช่น เลขออเดอร์ Shopee/Lazada หรือทะเบียนรถ"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ชื่อลูกค้า *</label>
              <input
                type="text"
                required
                data-testid="repair-customer-name"
                value={draft.customerName}
                onChange={(e) => setDraft((p) => ({ ...p, customerName: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                เบอร์โทรศัพท์ลูกค้า (ใช้เช็กสถานะ) *
              </label>
              <input
                type="tel"
                required
                data-testid="repair-customer-phone"
                value={draft.customerPhone}
                onChange={(e) => setDraft((p) => ({ ...p, customerPhone: e.target.value }))}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                รายการอุปกรณ์ / บอร์ดที่ส่งซ่อม *
              </label>
              <input
                type="text"
                required
                data-testid="repair-device-name"
                value={draft.deviceName}
                onChange={(e) => setDraft((p) => ({ ...p, deviceName: e.target.value }))}
                placeholder="เช่น บอร์ดคอยล์ร้อนแอร์ Mitsubishi Inverter 12,000 BTU"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">อาการเสียเบื้องต้น *</label>
              <input
                type="text"
                required
                data-testid="repair-fault-desc"
                value={draft.faultDescription}
                onChange={(e) => setDraft((p) => ({ ...p, faultDescription: e.target.value }))}
                placeholder="เช่น เปิดไม่ติด ฟิวส์ขาด ไฟไม่จ่ายคอมเพรสเซอร์"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ราคาค่าซ่อม (บาท)</label>
              <input
                type="number"
                min={0}
                data-testid="repair-fee-input"
                value={draft.repairFeeThb}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, repairFeeThb: Number(e.target.value) }))
                }
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">ค่าส่งพัสดุกลับ (บาท)</label>
              <input
                type="number"
                min={0}
                value={draft.returnShippingFeeThb}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, returnShippingFeeThb: Number(e.target.value) }))
                }
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                ลิงก์คลิป/รูปทดสอบหลังซ่อม (ไม่บังคับ · https://)
              </label>
              <input
                type="url"
                value={draft.testMediaUrl || ''}
                onChange={(e) => setDraft((p) => ({ ...p, testMediaUrl: e.target.value }))}
                placeholder="https://drive.google.com/..."
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {formError && (
            <p className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              data-testid="repair-save-btn"
              className="px-5 py-2 font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-xs cursor-pointer"
            >
              บันทึกใบงานซ่อม
            </button>
          </div>
        </form>
      )}

      {/* Repair Jobs List */}
      <div className="space-y-4">
        {filteredJobs.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-8 text-center text-xs text-slate-500">
            ไม่มีรายการงานซ่อมในหมวดนี้
          </div>
        ) : (
          filteredJobs.map((job) => {
            const feeVal = feeDrafts[job.id] ?? job.repairFeeThb;
            const shipVal = shipFeeDrafts[job.id] ?? job.returnShippingFeeThb;
            const quoteNoteVal = quoteNoteDrafts[job.id] ?? job.quoteNote ?? '';
            const detailVal = repairDetailDrafts[job.id] ?? job.repairDetail ?? '';
            const testMediaVal = testMediaDrafts[job.id] ?? job.testMediaUrl ?? '';
            const trackVal = trackingDrafts[job.id] ?? job.trackingNo ?? '';
            const total = feeVal + shipVal;
            const faultPhotos = job.faultPhotos || [];

            return (
              <article
                key={job.id}
                data-testid={`owner-repair-card-${job.id}`}
                className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 sm:p-5 space-y-4"
              >
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold text-blue-800">{job.jobNo}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-medium text-slate-600">
                        {REPAIR_CHANNEL_LABELS[normalizeRepairSourceChannel(job.sourceChannel)]}
                      </span>
                      {job.externalOrderRef && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-600">
                            อ้างอิง {job.externalOrderRef}
                          </span>
                        </>
                      )}
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-navy-900">
                        {job.customerName} ({job.customerPhone})
                      </span>
                      <span
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${
                          job.status === 'WAITING_PARCEL'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : job.status === 'CANCELLED'
                              ? 'bg-slate-100 text-slate-600 border-slate-200'
                              : job.status === 'SHIPPED_BACK'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                        }`}
                      >
                        {REPAIR_STATUS_LABELS[job.status]}
                      </span>
                      {job.customerQuoteDecision === 'ACCEPTED' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                          ลูกค้าตกลงส่งซ่อม
                        </span>
                      )}
                      {job.customerQuoteDecision === 'CANCELLED' && (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200 rounded">
                          ลูกค้ายกเลิกใบซ่อม
                        </span>
                      )}
                      {job.isPaid ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                          ชำระแล้ว
                        </span>
                      ) : job.paymentSubmittedAt ? (
                        <span className="px-2 py-0.5 text-[11px] font-semibold bg-amber-50 text-amber-900 border border-amber-300 rounded">
                          ลูกค้าส่งสลิปแล้ว ({job.paymentSubmittedAt})
                        </span>
                      ) : null}
                    </div>
                    <h3 className="font-display text-sm sm:text-base font-bold text-navy-900">
                      {job.deviceName}
                    </h3>
                    <p className="text-xs text-slate-600">อาการแจ้งซ่อม: {job.faultDescription}</p>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                      {formatThb(total)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      ซ่อม {formatThb(feeVal)} + ส่งกลับ {formatThb(shipVal)}
                    </p>
                  </div>
                </div>

                {/* Fault Photos Strip (1–7 photos from customer) */}
                {faultPhotos.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                    <p className="text-[11px] font-semibold text-navy-900 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                      <span>รูปอาการเสียจากลูกค้า ({faultPhotos.length} รูป · กดดูภาพขยาย)</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {faultPhotos.map((src, idx) => (
                        <button
                          key={`${job.id}-owner-photo-${idx}`}
                          type="button"
                          data-testid={`owner-repair-fault-photo-${job.id}-${idx}`}
                          onClick={() =>
                            setMediaPreview({
                              src,
                              title: `รูปอาการเสีย ${job.jobNo} (รูปที่ ${idx + 1}/${faultPhotos.length})`,
                            })
                          }
                          className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 hover:border-blue-600 bg-white shrink-0 transition-colors"
                        >
                          <img
                            src={src}
                            alt={`รูปอาการเสีย ${job.jobNo} #${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Inbound Tracking Box (submitted by customer) */}
                {job.inboundTrackingNo && (
                  <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                      <div>
                        <span className="font-semibold text-blue-900">
                          พัสดุขาเข้าจากลูกค้า ({job.inboundCarrierName || 'ขนส่งพัสดุ'}):
                        </span>{' '}
                        <span
                          data-testid={`owner-inbound-tracking-${job.id}`}
                          className="font-mono font-bold text-navy-900"
                        >
                          {job.inboundTrackingNo}
                        </span>
                        {job.inboundSubmittedAt && (
                          <span className="text-slate-500 ml-2">
                            (แจ้งเมื่อ {job.inboundSubmittedAt})
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyInbound(job.id, job.inboundTrackingNo!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-navy-900 bg-white border border-blue-200 rounded hover:bg-blue-50"
                    >
                      {copiedId === job.id ? (
                        <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{copiedId === job.id ? 'คัดลอกแล้ว' : 'คัดลอกเลขพัสดุ'}</span>
                    </button>
                  </div>
                )}

                {/* Inline Quote & Repair Notes Panel */}
                <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3.5 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        ค่าซ่อม (บาท)
                      </label>
                      <input
                        type="number"
                        min={0}
                        data-testid={`owner-repair-fee-${job.id}`}
                        value={feeVal}
                        onChange={(e) =>
                          setFeeDrafts((prev) => ({ ...prev, [job.id]: Number(e.target.value) }))
                        }
                        className="w-full px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        ค่าส่งกลับ (บาท)
                      </label>
                      <input
                        type="number"
                        min={0}
                        data-testid={`owner-repair-ship-${job.id}`}
                        value={shipVal}
                        onChange={(e) =>
                          setShipFeeDrafts((prev) => ({
                            ...prev,
                            [job.id]: Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        หมายเหตุประเมินราคา (แสดงให้ลูกค้าเห็น)
                      </label>
                      <input
                        type="text"
                        data-testid={`owner-repair-quote-note-${job.id}`}
                        value={quoteNoteVal}
                        onChange={(e) =>
                          setQuoteNoteDrafts((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        placeholder="เช่น คาดว่าไอซีสวิตชิ่ง/ซีภาคจ่ายไฟเสีย ซ่อม 1–2 วัน"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div className="sm:col-span-12">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        รายละเอียดการซ่อมของช่าง (หลังตรวจเช็ก/ซ่อมจริง)
                      </label>
                      <input
                        type="text"
                        value={detailVal}
                        onChange={(e) =>
                          setRepairDetailDrafts((prev) => ({ ...prev, [job.id]: e.target.value }))
                        }
                        placeholder="เช่น เปลี่ยน IC TOP258 + คาปาซิเตอร์ 470uF 35V และเทสต์โหลด 30 นาทีผ่าน"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid={`owner-send-quote-btn-${job.id}`}
                      onClick={() => {
                        onUpdateRepairJob(job.id, {
                          repairFeeThb: feeVal,
                          returnShippingFeeThb: shipVal,
                          quoteNote: quoteNoteVal,
                          repairDetail: detailVal,
                          status: 'WAITING_PARCEL',
                        });
                        setNotice(
                          `ส่งราคาประเมิน ${formatThb(total)} ให้ลูกค้าใบงาน ${job.jobNo} แล้ว (ที่อยู่รับพัสดุจะแสดงให้ลูกค้าเห็นอัตโนมัติ)`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ส่งราคาประเมินให้ลูกค้า</span>
                    </button>

                    <button
                      type="button"
                      data-testid={`owner-save-repair-detail-btn-${job.id}`}
                      onClick={() => {
                        onUpdateRepairJob(job.id, {
                          repairFeeThb: feeVal,
                          returnShippingFeeThb: shipVal,
                          quoteNote: quoteNoteVal,
                          repairDetail: detailVal,
                        });
                        setNotice(`บันทึกราคาและรายละเอียดใบงาน ${job.jobNo} เรียบร้อยแล้ว`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>บันทึกยอด/รายละเอียด</span>
                    </button>
                  </div>
                </div>

                {/* 5-Status Quick Switcher */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {REPAIR_PROGRESS_STEPS.map((st) => (
                    <button
                      key={st}
                      type="button"
                      data-testid={`repair-status-btn-${job.id}-${st}`}
                      onClick={() => onUpdateRepairJob(job.id, { status: st })}
                      className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                        job.status === st
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {REPAIR_STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>

                {/* Test Proof Media Input (URL or Image Upload) */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                  <input
                    type="text"
                    value={testMediaVal.startsWith('data:image/') ? '[อัปโหลดรูปทดสอบแล้ว]' : testMediaVal}
                    onChange={(e) =>
                      setTestMediaDrafts((prev) => ({ ...prev, [job.id]: e.target.value }))
                    }
                    placeholder="ลิงก์คลิป/รูปทดสอบหลังซ่อม (https://drive.google.com/...)"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer whitespace-nowrap">
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>อัปโหลดรูปเทสต์</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleUploadTestPhoto(job, e)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (!testMediaVal.startsWith('data:image/')) {
                        onUpdateRepairJob(job.id, { testMediaUrl: testMediaVal });
                      }
                      setNotice(`อัปเดตหลักฐานทดสอบใบงาน ${job.jobNo} แล้ว`);
                    }}
                    className="px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    บันทึกลิงก์เทสต์
                  </button>
                </div>

                {/* Opt-in PDPA-Safe Public Showcase Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#0F244A]">
                      อนุญาตโชว์เป็นผลงานหน้าเว็บ (Opt-in)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      ระบบจะแสดงเฉพาะรุ่นอุปกรณ์ อาการ/ผลซ่อม และรูปอุปกรณ์ (ซ่อนชื่อและเบอร์โทรลูกค้าอัตโนมัติ)
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(job.allowPublicShowcase)}
                    data-testid={`repair-showcase-toggle-${job.id}`}
                    onClick={() => {
                      const next = !job.allowPublicShowcase;
                      onUpdateRepairJob(job.id, { allowPublicShowcase: next });
                      setNotice(
                        next
                          ? `เปิดแสดงใบงาน ${job.jobNo} ในหน้าผลงานการซ่อมจริงแล้ว`
                          : `ปิดการแสดงใบงาน ${job.jobNo} บนหน้าผลงานแล้ว`
                      );
                    }}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      job.allowPublicShowcase ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        job.allowPublicShowcase ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* Action Row: Payment Slip Preview + QR PromptPay + Mark Paid + Delete */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  {job.slipDataUrl ? (
                    <button
                      type="button"
                      data-testid={`owner-repair-view-slip-btn-${job.id}`}
                      onClick={() =>
                        setMediaPreview({
                          src: job.slipDataUrl!,
                          title: `สลิปค่าซ่อม ${job.jobNo} (${job.customerName})`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ตรวจดูสลิปโอนเงินลูกค้า</span>
                    </button>
                  ) : job.slipDriveUrl ? (
                    <a
                      href={job.slipDriveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid={`owner-repair-view-slip-btn-${job.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ตรวจดูสลิปโอนเงินลูกค้า</span>
                    </a>
                  ) : null}

                  {job.testMediaUrl &&
                    (job.testMediaUrl.startsWith('data:image/') ? (
                      <button
                        type="button"
                        onClick={() =>
                          setMediaPreview({
                            src: job.testMediaUrl!,
                            title: `รูปทดสอบหลังซ่อม ${job.jobNo}`,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ดูรูปทดสอบ</span>
                      </button>
                    ) : (
                      <a
                        href={job.testMediaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ดูสื่อทดสอบ</span>
                      </a>
                    ))}

                  <button
                    type="button"
                    data-testid={`owner-repair-qr-btn-${job.id}`}
                    onClick={() => setQrJob(job)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                  >
                    <QrCode className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                    <span>ออกบิล QR PromptPay ค่าซ่อม</span>
                  </button>

                  <button
                    type="button"
                    data-testid={`owner-repair-paid-btn-${job.id}`}
                    onClick={() =>
                      setConfirmRepairAction({
                        kind: 'toggle_paid',
                        job,
                        title: job.isPaid
                          ? `เปลี่ยนสถานะการชำระเงิน ${job.jobNo} เป็นยังไม่ชำระ`
                          : `ยืนยันรับชำระค่าซ่อม ${job.jobNo}`,
                        description: job.isPaid
                          ? `ยืนยันเปลี่ยนสถานะใบงาน ${job.jobNo} (${job.customerName}) กลับเป็นยังไม่ชำระเงินใช่หรือไม่?`
                          : `ยืนยันว่าได้รับชำระค่าซ่อมยอด ${formatThb(total)} ของใบงาน ${job.jobNo} (${job.customerName}) เรียบร้อยแล้ว`,
                        confirmLabel: job.isPaid ? 'ยืนยันเปลี่ยนเป็นยังไม่ชำระ' : 'ยืนยันรับเงินแล้ว',
                        tone: job.isPaid ? 'warning' : 'primary',
                      })
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      job.isPaid
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{job.isPaid ? 'รับเงินแล้ว (กดเพื่อเปลี่ยน)' : 'ยืนยันรับเงินแล้ว'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmRepairAction({
                        kind: 'delete_job',
                        job,
                        title: `ยืนยันการลบใบงานซ่อม ${job.jobNo}`,
                        description: `ต้องการลบใบงานซ่อม "${job.deviceName}" ของ ${job.customerName} ออกจากระบบใช่หรือไม่? การลบไม่สามารถกู้คืนได้เว้นแต่มีไฟล์สำรอง .json`,
                        confirmLabel: 'ยืนยันลบใบงานซ่อม',
                        tone: 'danger',
                      })
                    }
                    className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ลบ</span>
                  </button>
                </div>

                {/* Return Tracking Number Input */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                  <input
                    type="text"
                    data-testid={`tracking-input-repair-${job.id}`}
                    value={trackVal}
                    onChange={(e) =>
                      setTrackingDrafts((prev) => ({ ...prev, [job.id]: e.target.value }))
                    }
                    placeholder="กรอกเลขพัสดุส่งกลับ (Tracking No.)"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    data-testid={`save-tracking-repair-btn-${job.id}`}
                    onClick={() => {
                      onUpdateRepairJob(job.id, {
                        trackingNo: trackVal,
                        status: trackVal.trim() ? 'SHIPPED_BACK' : job.status,
                      });
                      setNotice(`บันทึกเลขพัสดุส่งกลับ ${job.jobNo} เรียบร้อยแล้ว`);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                  >
                    <Package className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>บันทึกเลขพัสดุส่งกลับ</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Media / Slip / Fault Photo Preview Modal */}
      {mediaPreview && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setMediaPreview(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-3.5 max-w-2xl w-full space-y-2 shadow-2xl"
          >
            <div className="flex justify-between items-center text-xs font-bold text-navy-900 px-1">
              <span>{mediaPreview.title}</span>
              <button
                type="button"
                onClick={() => setMediaPreview(null)}
                aria-label="ปิดภาพขยาย"
                className="p-1 text-slate-500 hover:text-navy-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={mediaPreview.src}
              alt={mediaPreview.title}
              className="w-full max-h-[78vh] object-contain rounded-lg bg-slate-100"
            />
          </div>
        </div>
      )}

      {/* Repair QR Modal */}
      {qrJob && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="owner-repair-qr-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setQrJob(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4 text-center">
            <div className="flex items-center justify-between text-left">
              <div>
                <p className="font-mono text-xs font-bold text-blue-800">{qrJob.jobNo}</p>
                <h3 className="font-display text-sm font-bold text-navy-900">{qrJob.deviceName}</h3>
              </div>
              <button type="button" onClick={() => setQrJob(null)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col items-center">
              {(() => {
                const qrValue = buildPromptPayPayload(
                  paymentProfile.promptPayId,
                  qrJob.repairFeeThb + qrJob.returnShippingFeeThb
                );
                return qrValue ? (
                  <QrCodeSvg
                    value={qrValue}
                    size={180}
                    label={`QR ค่าซ่อม ${qrJob.jobNo}`}
                  />
                ) : (
                  <p className="text-xs text-slate-500 py-8">ไม่พบรหัสพร้อมเพย์</p>
                );
              })()}
              <p className="font-mono text-xl font-bold text-navy-900 mt-2">
                {formatThb(qrJob.repairFeeThb + qrJob.returnShippingFeeThb)}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {formatPromptPayDisplay(paymentProfile.promptPayId)} ·{' '}
                {paymentProfile.accountName || ownerName}
              </p>
            </div>
            <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ลูกค้าสามารถสแกนจ่ายได้จากหน้าเช็กสถานะโดยตรง หรือแคปภาพนี้ส่งให้ได้</span>
            </p>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(confirmRepairAction)}
        title={confirmRepairAction?.title || ''}
        description={confirmRepairAction?.description || ''}
        confirmLabel={confirmRepairAction?.confirmLabel || 'ยืนยัน'}
        tone={confirmRepairAction?.tone || 'danger'}
        onConfirm={() => {
          if (!confirmRepairAction) return;
          if (confirmRepairAction.kind === 'delete_job') {
            onDeleteRepairJob(confirmRepairAction.job.id);
            setNotice(`ลบใบงานซ่อม ${confirmRepairAction.job.jobNo} เรียบร้อยแล้ว`);
          } else {
            onUpdateRepairJob(confirmRepairAction.job.id, {
              isPaid: !confirmRepairAction.job.isPaid,
            });
            setNotice(
              `อัปเดตสถานะการชำระเงิน ${confirmRepairAction.job.jobNo} เรียบร้อยแล้ว`
            );
          }
          setConfirmRepairAction(null);
        }}
        onCancel={() => setConfirmRepairAction(null)}
      />
    </div>
  );
}
