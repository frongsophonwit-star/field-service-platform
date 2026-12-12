import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Edit3,
  MousePointerClick,
  RefreshCw,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { aggregateProductClicks } from '../utils/marketplaceMatcher';
import { formatThaiDateTime } from '../services/firestoreService';
import type { ProductCatalogItem, ProductClickEvent } from '../types/engineering';

interface AdminClickAnalyticsTabProps {
  clicks: ProductClickEvent[];
  products: ProductCatalogItem[];
  loading: boolean;
  onRefreshClicks: () => void;
  onEditProduct: (item: ProductCatalogItem) => void;
}

type ChannelFilter = 'ALL' | 'Shopee' | 'Lazada' | 'Personal';

export function AdminClickAnalyticsTab({
  clicks,
  products,
  loading,
  onRefreshClicks,
  onEditProduct,
}: AdminClickAnalyticsTabProps) {
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('ALL');

  const summary = useMemo(
    () => aggregateProductClicks(clicks, products),
    [clicks, products]
  );

  const visibleRanked = useMemo(() => {
    return summary.rankedProducts.filter((row) => {
      if (channelFilter === 'Shopee') return row.channel === 'Shopee Thailand';
      if (channelFilter === 'Lazada') return row.channel === 'Lazada Thailand';
      if (channelFilter === 'Personal') {
        return row.channel === 'Personal Store' || row.channel === 'Manual Catalog';
      }
      return true;
    });
  }, [summary.rankedProducts, channelFilter]);

  const maxClicks = visibleRanked.length > 0 ? visibleRanked[0].clicks : 1;

  return (
    <div className="space-y-5">
      {/* KPI Channel Breakdown */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>ยอดคลิกสั่งซื้อรวม</span>
            <MousePointerClick className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            {(Number(summary.totalClicks) || 0).toLocaleString('th-TH')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            จาก {summary.rankedProducts.length} รายการสินค้าที่ถูกกดดู
          </p>
        </div>

        <div className="bg-white border border-orange-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#C2410C] font-medium">
            <span>Shopee Thailand</span>
            <ShoppingBag className="w-4 h-4" />
          </div>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            {(Number(summary.byChannel.shopee) || 0).toLocaleString('th-TH')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.totalClicks > 0
              ? `${Math.round((summary.byChannel.shopee / summary.totalClicks) * 100)}% ของคลิกทั้งหมด`
              : '0%'}
          </p>
        </div>

        <div className="bg-white border border-blue-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-[#0F146D] font-medium">
            <span>Lazada Thailand</span>
            <ShoppingBag className="w-4 h-4" />
          </div>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            {(Number(summary.byChannel.lazada) || 0).toLocaleString('th-TH')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.totalClicks > 0
              ? `${Math.round((summary.byChannel.lazada / summary.totalClicks) * 100)}% ของคลิกทั้งหมด`
              : '0%'}
          </p>
        </div>

        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-emerald-800 font-medium">
            <span>ร้านของฉัน (Personal)</span>
            <Store className="w-4 h-4" />
          </div>
          <p className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1.5">
            {(Number(summary.byChannel.personal) || 0).toLocaleString('th-TH')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.totalClicks > 0
              ? `${Math.round((summary.byChannel.personal / summary.totalClicks) * 100)}% ของคลิกทั้งหมด`
              : '0%'}
          </p>
        </div>
      </div>

      {/* Filter & Refresh Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: 'ทุกช่องทาง' },
              { id: 'Shopee', label: 'Shopee' },
              { id: 'Lazada', label: 'Lazada' },
              { id: 'Personal', label: 'ร้านของฉัน' },
            ] as const
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setChannelFilter(ch.id)}
              className={`px-3 py-2 text-xs font-medium rounded-lg border min-h-[38px] ${
                channelFilter === ch.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={onRefreshClicks}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg min-h-[38px] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          รีเฟรชสถิติล่าสุด
        </button>
      </div>

      {/* Top Clicked Products Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-sky-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              อันดับสินค้าที่ถูกกดสั่งซื้อมากที่สุด (Top Clicked Products)
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {visibleRanked.length} รายการ
          </span>
        </div>

        {loading && clicks.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            กำลังโหลดสถิติการคลิกสินค้า...
          </div>
        ) : visibleRanked.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <MousePointerClick className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-900">
              ยังไม่มีข้อมูลสถิติการคลิกในช่องทางที่เลือก
            </p>
            <p className="text-xs text-slate-500">
              เมื่อผู้ใช้กดปุ่มสั่งซื้อสินค้าบน Shopee, Lazada หรือร้านของฉันในหน้า /shop ระบบจะนับยอดคลิกและจัดอันดับที่นี่อัตโนมัติ
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold w-14">อันดับ</th>
                  <th className="py-3 px-4 font-semibold">สินค้า / Part Number</th>
                  <th className="py-3 px-4 font-semibold">ช่องทางขาย</th>
                  <th className="py-3 px-4 font-semibold">ยอดคลิก &amp; สัดส่วน</th>
                  <th className="py-3 px-4 font-semibold">คลิกล่าสุด</th>
                  <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {visibleRanked.map((row, idx) => {
                  const isShopee = row.channel === 'Shopee Thailand';
                  const isLazada = row.channel === 'Lazada Thailand';
                  const barPct = Math.max(6, Math.round((row.clicks / maxClicks) * 100));
                  return (
                    <tr key={row.productId} className="hover:bg-slate-50/70 align-middle">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        <p className="text-sm font-medium text-slate-900 line-clamp-1">
                          {row.productName}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          PN: {row.partNumber}
                          {row.product
                            ? row.product.isActive
                              ? ' · เปิดขายอยู่'
                              : ' · ปิดชั่วคราว'
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            isShopee
                              ? 'text-[#C2410C] bg-orange-50 border-orange-200'
                              : isLazada
                                ? 'text-[#0F146D] bg-blue-50 border-blue-200'
                                : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                          }`}
                        >
                          {isShopee ? 'Shopee' : isLazada ? 'Lazada' : 'ร้านของฉัน'}
                        </span>
                      </td>
                      <td className="py-3 px-4 min-w-[180px]">
                        <div className="flex items-center justify-between font-mono tabular-nums mb-1">
                          <span className="font-semibold text-slate-900">
                            {(Number(row.clicks) || 0).toLocaleString('th-TH')} คลิก
                          </span>
                          <span className="text-[11px] text-slate-500">{row.sharePercent}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              isShopee
                                ? 'bg-[#EE4D2D]'
                                : isLazada
                                  ? 'bg-[#0F146D]'
                                  : 'bg-emerald-600'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                        {row.lastClickedAt ? formatThaiDateTime(row.lastClickedAt) : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.product ? (
                          <button
                            type="button"
                            onClick={() => onEditProduct(row.product!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            แก้ไขสินค้า
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">ลบแล้ว</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
