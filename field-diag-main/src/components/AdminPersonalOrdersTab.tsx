import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Loader2,
  PackageMinus,
  Phone,
  Search,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import {
  confirmOrderAndDeductStockAdmin,
  deletePersonalOrderAdmin,
  formatThaiDateTime,
  updatePersonalOrderStatusAdmin,
} from '../services/firestoreService';
import { ConfirmDialog } from './ConfirmDialog';
import type {
  PersonalOrder,
  PersonalOrderStatus,
  ProductCatalogItem,
} from '../types/engineering';

interface AdminPersonalOrdersTabProps {
  orders: PersonalOrder[];
  products: ProductCatalogItem[];
  loading: boolean;
  onRefresh: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const ORDER_STATUS_OPTIONS: PersonalOrderStatus[] = [
  'รอติดต่อ',
  'กำลังจัดส่ง',
  'ปิดการขาย',
  'ยกเลิก',
];

const STATUS_BADGE_CLASS: Record<PersonalOrderStatus, string> = {
  รอติดต่อ: 'text-amber-900 bg-amber-50 border-amber-200',
  กำลังจัดส่ง: 'text-sky-900 bg-sky-50 border-sky-200',
  ปิดการขาย: 'text-emerald-900 bg-emerald-50 border-emerald-200',
  ยกเลิก: 'text-slate-600 bg-slate-100 border-slate-200',
};

export function AdminPersonalOrdersTab({
  orders,
  products,
  loading,
  onRefresh,
  onNotify,
}: AdminPersonalOrdersTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PersonalOrderStatus>('ALL');
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<PersonalOrder | null>(null);
  const [deductTarget, setDeductTarget] = useState<PersonalOrder | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, ProductCatalogItem>();
    for (const p of products) map.set(p.productId, p);
    return map;
  }, [products]);

  const statusCounts = useMemo(() => {
    const counts: Record<PersonalOrderStatus, number> = {
      รอติดต่อ: 0,
      กำลังจัดส่ง: 0,
      ปิดการขาย: 0,
      ยกเลิก: 0,
    };
    for (const o of orders) {
      if (o.status in counts) counts[o.status] += 1;
    }
    return counts;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (!q) return true;
      return `${o.orderId} ${o.productName} ${o.partNumber} ${o.buyerName} ${o.buyerPhone} ${o.buyerNote} ${o.adminNote}`
        .toLowerCase()
        .includes(q);
    });
  }, [orders, searchQuery, statusFilter]);

  const handleStatusChange = async (order: PersonalOrder, nextStatus: PersonalOrderStatus) => {
    setBusyOrderId(order.orderId);
    try {
      const note =
        noteDrafts[order.orderId] !== undefined ? noteDrafts[order.orderId] : order.adminNote || '';
      await updatePersonalOrderStatusAdmin(order.orderId, nextStatus, note);
      onNotify(`อัปเดตสถานะออเดอร์ ${order.orderId} เป็น "${nextStatus}" แล้ว`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'อัปเดตสถานะออเดอร์ไม่สำเร็จ', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSaveNote = async (order: PersonalOrder) => {
    setBusyOrderId(order.orderId);
    try {
      const note =
        noteDrafts[order.orderId] !== undefined ? noteDrafts[order.orderId] : order.adminNote || '';
      await updatePersonalOrderStatusAdmin(order.orderId, order.status, note);
      onNotify(`บันทึกหมายเหตุผู้ดูแลสำหรับออเดอร์ ${order.orderId} แล้ว`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกหมายเหตุไม่สำเร็จ', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmDeductStock = async () => {
    if (!deductTarget) return;
    const target = deductTarget;
    setDeductTarget(null);
    setBusyOrderId(target.orderId);
    try {
      const res = await confirmOrderAndDeductStockAdmin(target.orderId);
      onNotify(
        `ยืนยันออเดอร์และตัดสต็อก "${res.productName}" เรียบร้อยแล้ว (คงเหลือ ${res.nextStockQty} ชิ้น · สถานะ: ${res.nextStatus})`,
        'success'
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ยืนยันและตัดสต็อกไม่สำเร็จ', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setBusyOrderId(target.orderId);
    try {
      await deletePersonalOrderAdmin(target.orderId);
      onNotify(`ลบออเดอร์ ${target.orderId} ออกจากระบบแล้ว`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบออเดอร์ไม่สำเร็จ', 'error');
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {ORDER_STATUS_OPTIONS.map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter((prev) => (prev === st ? 'ALL' : st))}
              className={`p-3.5 rounded-xl border text-left transition-colors ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-900'
              }`}
            >
              <p className={`text-xs ${active ? 'text-slate-300' : 'text-slate-500'}`}>{st}</p>
              <p className="text-2xl font-mono font-semibold tabular-nums mt-1">
                {statusCounts[st]}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาเลขออเดอร์, ชื่อผู้สั่งซื้อ, เบอร์โทร, ชื่อสินค้า หรือ PN..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-2 text-xs font-medium rounded-lg border min-h-[38px] ${
              statusFilter === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            ทั้งหมด ({orders.length})
          </button>
          {ORDER_STATUS_OPTIONS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border min-h-[38px] ${
                statusFilter === st
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Orders List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500">
            กำลังโหลดรายการออเดอร์ร้านของฉัน...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-900">
              ยังไม่มีคำสั่งซื้อสินค้า "ร้านของฉัน" ที่ตรงกับตัวกรองนี้
            </p>
            <p className="text-xs text-slate-500">
              เมื่อลูกค้ากดสั่งซื้อสินค้าหมวด "ร้านของฉัน (Personal Store)" ในหน้า /shop รายการจะเข้ามาที่นี่อัตโนมัติพร้อมสถานะ "รอติดต่อ"
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredOrders.map((order) => {
              const liveProduct = productMap.get(order.productId);
              const currentStock =
                liveProduct && typeof liveProduct.stockQty === 'number'
                  ? liveProduct.stockQty
                  : null;
              const isBusy = busyOrderId === order.orderId;
              const noteValue =
                noteDrafts[order.orderId] !== undefined
                  ? noteDrafts[order.orderId]
                  : order.adminNote || '';

              return (
                <div key={order.orderId} className="p-4 sm:p-5 space-y-3.5 hover:bg-slate-50/50">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          #{order.orderId}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${STATUS_BADGE_CLASS[order.status]}`}
                        >
                          {order.status}
                        </span>
                        {order.stockDeducted ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border text-emerald-800 bg-emerald-50 border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" />
                            ตัดสต็อกแล้ว
                          </span>
                        ) : (
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded border text-slate-600 bg-slate-50 border-slate-200">
                            ยังไม่ตัดสต็อก
                          </span>
                        )}
                        <span className="text-[11px] text-slate-500">
                          {formatThaiDateTime(order.createdAt)}
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-slate-900">
                        {order.productName}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          (PN: {order.partNumber})
                        </span>
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3.5 h-3.5 text-slate-400" />
                          {order.buyerName}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {order.buyerPhone}
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          จำนวน {order.quantity} ชิ้น · ยอดรวม ฿
                          {(Number(order.totalAmount) || 0).toLocaleString('th-TH')}
                        </span>
                        {currentStock !== null && (
                          <span
                            className={`font-mono text-[11px] ${
                              currentStock < order.quantity && !order.stockDeducted
                                ? 'text-red-700 font-semibold'
                                : 'text-emerald-700'
                            }`}
                          >
                            สต็อกปัจจุบัน: {currentStock} ชิ้น
                          </span>
                        )}
                      </div>

                      {order.buyerNote && (
                        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-start gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                          <span>หมายเหตุลูกค้า / ที่อยู่: {order.buyerNote}</span>
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={order.status}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleStatusChange(order, e.target.value as PersonalOrderStatus)
                        }
                        aria-label={`เปลี่ยนสถานะออเดอร์ ${order.orderId}`}
                        className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white min-h-[40px]"
                      >
                        {ORDER_STATUS_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>

                      {!order.stockDeducted && order.status !== 'ยกเลิก' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeductTarget(order)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-lg min-h-[40px] whitespace-nowrap"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <PackageMinus className="w-3.5 h-3.5" />
                          )}
                          ยืนยันและตัดสต็อก (-{order.quantity})
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(order)}
                        className="p-2 text-red-700 hover:bg-red-50 border border-red-200 rounded-lg min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
                        title="ลบออเดอร์"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Admin internal tracking note (เลขพัสดุ / หมายเหตุ) */}
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({ ...prev, [order.orderId]: e.target.value }))
                      }
                      placeholder="หมายเหตุแอดมิน เช่น เลขพัสดุ Flash/Kerry หรือวันนัดรับ..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSaveNote(order)}
                      className="px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 rounded-lg min-h-[34px] shrink-0"
                    >
                      บันทึกหมายเหตุ
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deductTarget)}
        title="ยืนยันออเดอร์และตัดสต็อกอัตโนมัติ"
        description={
          deductTarget
            ? `ต้องการหักสต็อก "${deductTarget.productName}" จำนวน ${deductTarget.quantity} ชิ้น ออกจากคลังสินค้า (products) และเปลี่ยนสถานะออเดอร์ #${deductTarget.orderId} หรือไม่?`
            : ''
        }
        confirmLabel="ยืนยันและตัดสต็อก"
        onConfirm={() => void handleConfirmDeductStock()}
        onCancel={() => setDeductTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบคำสั่งซื้อ"
        description={
          deleteTarget
            ? `ต้องการลบคำสั่งซื้อ #${deleteTarget.orderId} ของ "${deleteTarget.buyerName}" ออกจากระบบหรือไม่?`
            : ''
        }
        confirmLabel="ลบออเดอร์"
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
