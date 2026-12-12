import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  PackageCheck,
  Plus,
  ShoppingCart,
  Trash2,
  Truck,
  Warehouse,
} from 'lucide-react';
import type {
  PurchaseRequest,
  PurchaseRequestStatus,
  StockProduct,
  WarehouseLocation,
  WarehouseType,
} from '../types';

interface WarehouseProcurementPanelProps {
  products: StockProduct[];
  warehouses: WarehouseLocation[];
  purchaseRequests: PurchaseRequest[];
  isAdmin: boolean;
  canApprovePR?: boolean;
  onCreateWarehouse: (payload: {
    code: string;
    name: string;
    type: WarehouseType;
    assignedTechnician?: string;
    address?: string;
  }) => Promise<void>;
  onDeleteWarehouse: (id: string) => Promise<void>;
  onTransferStock: (payload: {
    sku: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    qty: number;
    note?: string;
  }) => Promise<void>;
  onAutoCreatePr: (warehouseId: string) => Promise<void>;
  onUpdatePrStatus: (
    id: string,
    payload: { status: PurchaseRequestStatus; supplierName?: string; note?: string }
  ) => Promise<void>;
}

const WH_TYPE_LABELS: Record<WarehouseType, string> = {
  MAIN: 'คลังหลัก',
  SITE: 'คลังประจำไซต์งาน',
  TECH_VAN: 'อะไหล่ติดรถช่าง',
};

const PR_STATUS_META: Record<PurchaseRequestStatus, { label: string; cls: string }> = {
  PENDING_APPROVAL: { label: 'รออนุมัติ', cls: 'bg-amber-100 text-amber-800' },
  APPROVED: { label: 'อนุมัติแล้ว', cls: 'bg-blue-100 text-[#0B3D91]' },
  PO_ISSUED: { label: 'ออก PO แล้ว', cls: 'bg-indigo-100 text-indigo-800' },
  RECEIVED: { label: 'รับเข้าคลังแล้ว', cls: 'bg-emerald-100 text-emerald-700' },
  REJECTED: { label: 'ไม่อนุมัติ', cls: 'bg-rose-100 text-rose-700' },
};

export const WarehouseProcurementPanel: React.FC<WarehouseProcurementPanelProps> = ({
  products,
  warehouses,
  purchaseRequests,
  isAdmin,
  canApprovePR = false,
  onCreateWarehouse,
  onDeleteWarehouse,
  onTransferStock,
  onAutoCreatePr,
  onUpdatePrStatus,
}) => {
  const [subTab, setSubTab] = useState<'warehouses' | 'procurement'>('warehouses');

  // New warehouse form
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whType, setWhType] = useState<WarehouseType>('SITE');
  const [whTech, setWhTech] = useState('');
  const [whBusy, setWhBusy] = useState(false);

  // Transfer form
  const [trSku, setTrSku] = useState(products[0]?.sku || '');
  const [trFrom, setTrFrom] = useState(warehouses[0]?.id || 'WH-MAIN');
  const [trTo, setTrTo] = useState(warehouses[1]?.id || 'WH-SITE-A');
  const [trQty, setTrQty] = useState('1');
  const [trNote, setTrNote] = useState('');
  const [trBusy, setTrBusy] = useState(false);

  // PR/PO state
  const [prTargetWh, setPrTargetWh] = useState(warehouses[0]?.id || 'WH-MAIN');
  const [prBusy, setPrBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.qty <= p.min),
    [products]
  );

  const effectiveCanApprove = isAdmin || canApprovePR;

  const handleAddWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim()) return;
    setWhBusy(true);
    setFeedback(null);
    try {
      await onCreateWarehouse({
        code: whCode.trim(),
        name: whName.trim(),
        type: whType,
        assignedTechnician: whTech.trim() || undefined,
      });
      setWhCode('');
      setWhName('');
      setWhTech('');
      setFeedback({ text: 'เพิ่มคลังอะไหล่ใหม่เรียบร้อยแล้ว' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'เพิ่มคลังไม่สำเร็จ', isError: true });
    } finally {
      setWhBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const qtyNum = Number(trQty);
    if (!trSku || !trFrom || !trTo || !Number.isFinite(qtyNum) || qtyNum <= 0) return;
    setTrBusy(true);
    setFeedback(null);
    try {
      await onTransferStock({
        sku: trSku,
        fromWarehouseId: trFrom,
        toWarehouseId: trTo,
        qty: qtyNum,
        note: trNote.trim() || undefined,
      });
      setTrQty('1');
      setTrNote('');
      setFeedback({ text: 'โอนย้ายอะไหล่ระหว่างคลังเรียบร้อยแล้ว' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'โอนย้ายไม่สำเร็จ', isError: true });
    } finally {
      setTrBusy(false);
    }
  };

  const handleAutoPr = async () => {
    setPrBusy(true);
    setFeedback(null);
    try {
      await onAutoCreatePr(prTargetWh);
      setFeedback({ text: 'สร้างใบขอซื้ออัตโนมัติ (PR) และส่งแถบแจ้งเตือนบนมือถือเรียบร้อยแล้ว' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'สร้างใบขอซื้อไม่สำเร็จ', isError: true });
    } finally {
      setPrBusy(false);
    }
  };

  const handlePrAction = async (id: string, status: PurchaseRequestStatus) => {
    setActionBusyId(id);
    setFeedback(null);
    try {
      await onUpdatePrStatus(id, { status });
      setFeedback({
        text:
          status === 'RECEIVED'
            ? 'รับของเข้าคลังและอัปเดตยอดสต็อกอัตโนมัติเรียบร้อยแล้ว'
            : `อัปเดตสถานะเป็น ${PR_STATUS_META[status].label} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ', isError: true });
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200/80 p-2">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('warehouses')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              subTab === 'warehouses'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Warehouse className="w-4 h-4" />
            คลังย่อย & โอนย้ายระหว่างคลัง ({warehouses.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('procurement')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
              subTab === 'procurement'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            ขอซื้ออัตโนมัติ PR/PO ({purchaseRequests.length})
            {lowStockProducts.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px]">
                ต่ำกว่าเกณฑ์ {lowStockProducts.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.isError
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {subTab === 'warehouses' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Warehouse Directory + Add Form */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0B3D91]" />
              รายชื่อคลังอะไหล่ทั้งหมด (Multi-Warehouse)
            </h4>

            <div className="space-y-2">
              {warehouses.map((wh) => {
                const totalUnitsInWh = products.reduce(
                  (sum, p) =>
                    sum +
                    Number(
                      p.warehouseBalances?.[wh.id] ?? (wh.id === 'WH-MAIN' ? p.qty : 0)
                    ),
                  0
                );
                return (
                  <div
                    key={wh.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 p-3 bg-slate-50/50"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">{wh.name}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-[#0B3D91]">
                          {WH_TYPE_LABELS[wh.type]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        รหัส: {wh.code}
                        {wh.assignedEmployeeName ? ` · ผู้ดูแล: ${wh.assignedEmployeeName}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-[#0B3D91] tabular-nums">
                        {(Number(totalUnitsInWh) || 0).toLocaleString()} ชิ้น
                      </span>
                      {isAdmin && wh.id !== 'WH-MAIN' && (
                        <button
                          type="button"
                          onClick={() => void onDeleteWarehouse(wh.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="ลบคลัง"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {isAdmin && (
              <form onSubmit={handleAddWarehouse} className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="text-xs font-bold text-slate-700">เพิ่มคลังย่อย / รถช่างใหม่</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={whCode}
                    onChange={(e) => setWhCode(e.target.value)}
                    placeholder="รหัสคลัง เช่น VAN-02"
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <select
                    value={whType}
                    onChange={(e) => setWhType(e.target.value as WarehouseType)}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="SITE">คลังประจำไซต์งาน</option>
                    <option value="TECH_VAN">อะไหล่ติดรถช่าง</option>
                    <option value="MAIN">คลังหลัก</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                    placeholder="ชื่อคลัง เช่น รถช่างทีมไฟฟ้า 02"
                    required
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="text"
                    value={whTech}
                    onChange={(e) => setWhTech(e.target.value)}
                    placeholder="ช่างผู้ดูแล (ถ้ามี)"
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={whBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {whBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  บันทึกคลังใหม่
                </button>
              </form>
            )}
          </div>

          {/* Inter-Warehouse Stock Transfer */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[#0B3D91]" />
              โอนย้ายอะไหล่ระหว่างคลัง (Stock Transfer)
            </h4>
            <form onSubmit={handleTransfer} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">เลือกอะไหล่ (SKU)</label>
                <select
                  value={trSku}
                  onChange={(e) => setTrSku(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {products.map((p) => (
                    <option key={p.sku} value={p.sku}>
                      {p.sku} · {p.name} (รวม {p.qty} {p.unit || 'ชิ้น'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">จากคลังต้นทาง</label>
                  <select
                    value={trFrom}
                    onChange={(e) => setTrFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">ไปคลังปลายทาง</label>
                  <select
                    value={trTo}
                    onChange={(e) => setTrTo(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">จำนวนที่โอน</label>
                  <input
                    type="number"
                    min={1}
                    value={trQty}
                    onChange={(e) => setTrQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">หมายเหตุ</label>
                  <input
                    type="text"
                    value={trNote}
                    onChange={(e) => setTrNote(e.target.value)}
                    placeholder="เช่น เบิกขึ้นรถช่างภาคสนาม"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={trBusy || !trSku}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {trBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Truck className="w-4 h-4" />}
                ยืนยันโอนย้ายอะไหล่
              </button>
            </form>
          </div>
        </div>
      )}

      {subTab === 'procurement' && (
        <div className="space-y-4">
          {/* Auto-PR Trigger Banner */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#0B3D91]" />
                จุดสั่งซื้ออัตโนมัติ (Reorder Point → Auto PR/PO)
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                พบอะไหล่ต่ำกว่าเกณฑ์ขั้นต่ำ{' '}
                <strong className="text-rose-600">{lowStockProducts.length} รายการ</strong> — กดสร้างใบขอซื้อ (PR) และส่งแถบแจ้งเตือนบนมือถือได้ในคลิกเดียว
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={prTargetWh}
                onChange={(e) => setPrTargetWh(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    รับเข้า: {w.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={prBusy || lowStockProducts.length === 0}
                onClick={handleAutoPr}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {prBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShoppingCart className="w-3.5 h-3.5" />}
                สร้างใบขอซื้ออัตโนมัติ (Auto PR)
              </button>
            </div>
          </div>

          {/* PR/PO List */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-sm font-bold text-slate-900">รายการใบขอซื้อ (PR) / ใบสั่งซื้อ (PO)</h4>
            {purchaseRequests.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">ยังไม่มีรายการใบขอซื้อในระบบ</div>
            ) : (
              <div className="space-y-3">
                {purchaseRequests.map((pr) => {
                  const meta = PR_STATUS_META[pr.status] || PR_STATUS_META.PENDING_APPROVAL;
                  const busy = actionBusyId === pr.id;
                  return (
                    <div
                      key={pr.id}
                      className="rounded-xl border border-slate-200/80 p-3.5 bg-slate-50/40 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{pr.id}</span>
                          {pr.poNumber && (
                            <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                              {pr.poNumber}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${meta.cls}`}>
                            {meta.label}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            ขอโดย {pr.requestedBy} · {pr.items.length} รายการ
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[#0B3D91] tabular-nums">
                          ประมาณการ ฿{(Number(pr.totalAmount) || 0).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                        {pr.items.slice(0, 6).map((it) => (
                          <span
                            key={it.sku}
                            className="px-2 py-0.5 rounded bg-white border border-slate-200/80"
                          >
                            {it.name}: สั่ง +{it.orderQty} {it.unit}
                          </span>
                        ))}
                        {pr.items.length > 6 && (
                          <span className="px-2 py-0.5 text-slate-400">+{pr.items.length - 6} รายการ</span>
                        )}
                      </div>

                      {effectiveCanApprove && pr.status !== 'RECEIVED' && pr.status !== 'REJECTED' && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {pr.status === 'PENDING_APPROVAL' && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePrAction(pr.id, 'APPROVED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> อนุมัติ PR
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePrAction(pr.id, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer"
                              >
                                ไม่อนุมัติ
                              </button>
                            </>
                          )}
                          {pr.status === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePrAction(pr.id, 'PO_ISSUED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              ออกใบสั่งซื้อ (PO)
                            </button>
                          )}
                          {(pr.status === 'APPROVED' || pr.status === 'PO_ISSUED') && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePrAction(pr.id, 'RECEIVED')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              <PackageCheck className="w-3.5 h-3.5" /> รับของเข้าคลังอัตโนมัติ
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
