import React, { useEffect, useState } from 'react';
import { Store, Search, ExternalLink, AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { rankMarketplaceProducts } from '../utils/marketplaceMatcher';
import { formatThaiDateTime } from '../services/firestoreService';
import type { MarketplaceAdapterHealth, ProductCatalogItem } from '../types/engineering';

interface MarketplaceViewProps {
  products: ProductCatalogItem[];
  onGoToSpareParts: () => void;
}

export function MarketplaceView({ products, onGoToSpareParts }: MarketplaceViewProps) {
  const [adapters, setAdapters] = useState<MarketplaceAdapterHealth[]>([]);
  const [checkedAt, setCheckedAt] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [targetMarketplace, setTargetMarketplace] = useState<'all' | 'shopee' | 'lazada'>('all');
  const [searching, setSearching] = useState(false);
  const [liveResponses, setLiveResponses] = useState<
    Array<{
      marketplace: string;
      status: string;
      apiType: string;
      message: string;
      fetchedAt: string;
      fromCache: boolean;
      fallbackSearchUrl?: string;
      fallbackLabel?: string;
    }>
  >([]);
  const [demoReport, setDemoReport] = useState<{
    mode: 'DEMO';
    notice: string;
    checkedAt: string;
    isolationTest: {
      shopeeSimulatedStatus: string;
      lazadaUnaffected: boolean;
      lazadaStatus: string;
      fallbackActive: boolean;
      fallbackTarget: string;
    };
  } | null>(null);
  const [runningDemo, setRunningDemo] = useState(false);

  const buildDirectFallbackUrl = (platform: 'shopee' | 'lazada', q: string) => {
    const encoded = encodeURIComponent(q.trim());
    return platform === 'shopee'
      ? `https://shopee.co.th/search?keyword=${encoded}`
      : `https://www.lazada.co.th/catalog/?q=${encoded}`;
  };

  const loadStatus = async () => {
    try {
      const res = await apiClient.getMarketplaceStatus();
      setAdapters(res.adapters);
      setCheckedAt(res.checkedAt);
    } catch {
      // handled gracefully without blocking catalog or direct search fallback
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = keyword.trim();
    if (!trimmed) return;
    setSearching(true);
    try {
      const res = await apiClient.searchMarketplace({
        keyword: trimmed,
        marketplace: targetMarketplace,
      });
      setLiveResponses(res.results);
    } catch {
      const now = new Date().toISOString();
      const targets: Array<'shopee' | 'lazada'> =
        targetMarketplace === 'all' ? ['shopee', 'lazada'] : [targetMarketplace];
      setLiveResponses(
        targets.map((platform) => ({
          marketplace: platform === 'shopee' ? 'Shopee Thailand' : 'Lazada Thailand',
          status: 'FALLBACK_SEARCH',
          apiType: platform === 'shopee' ? 'Shopee Affiliate API' : 'Lazada Open Platform / Affiliate API',
          message: 'ไม่สามารถติดต่อ Adapter ได้ชั่วคราว ระบบสลับไปใช้ลิงก์ค้นหาโดยตรงและรายการจาก Product Catalog ให้ทันที',
          fetchedAt: now,
          fromCache: false,
          fallbackSearchUrl: buildDirectFallbackUrl(platform, trimmed),
          fallbackLabel:
            platform === 'shopee'
              ? `ค้นหา "${trimmed}" บน Shopee Thailand โดยตรง`
              : `ค้นหา "${trimmed}" บน Lazada Thailand โดยตรง`,
        }))
      );
    } finally {
      setSearching(false);
    }
  };

  const handleRunFaultIsolationDemo = async () => {
    setRunningDemo(true);
    try {
      const res = await apiClient.runMarketplaceDemoTest(true);
      setDemoReport(res.report);
    } catch {
      // ignore gracefully
    } finally {
      setRunningDemo(false);
    }
  };

  // Filter catalog fallback by keyword and target marketplace
  const filteredCatalog = products.filter((p) => {
    if (targetMarketplace === 'shopee' && p.marketplace !== 'Shopee Thailand') return false;
    if (targetMarketplace === 'lazada' && p.marketplace !== 'Lazada Thailand') return false;
    if (!keyword.trim()) return true;
    const q = keyword.toLowerCase();
    return (
      p.productName.toLowerCase().includes(q) ||
      p.partNumber.toLowerCase().includes(q) ||
      p.oemNumber.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.specifications.toLowerCase().includes(q)
    );
  });

  const ranked = rankMarketplaceProducts(filteredCatalog);
  const exactMatches = ranked.filter((p) => p.compatibilityStatus === 'EXACT MATCH');
  const alternatives = ranked.filter((p) => p.compatibilityStatus !== 'EXACT MATCH');
  const trimmedKeyword = keyword.trim();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Shopee & Lazada Thailand Marketplace</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            ทำงานต่อได้ทันทีแม้ยังไม่มี Affiliate API โดยสลับแสดงลิงก์ค้นหาสำรองโดยตรงควบคู่รายการใน Product Catalog (ไม่จำลองราคาหรือสต็อก)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg hover:bg-slate-50 self-start whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          ตรวจสอบ Health Check
        </button>
      </div>

      {/* Adapter Health Cards (Shopee vs Lazada isolated) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {adapters.map((ad) => (
          <div key={ad.marketplace} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-semibold text-slate-900">{ad.marketplace}</h2>
              </div>
              <span
                className={`text-xs font-mono font-semibold ${
                  ad.status === 'CONNECTED' ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {ad.status === 'NOT_CONNECTED' ? 'FALLBACK READY · NOT CONNECTED' : ad.status}
              </span>
            </div>
            <p className="text-xs text-slate-500">{ad.apiType}</p>
            <p className="text-xs text-slate-700 leading-relaxed">{ad.message}</p>
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
              <span>Circuit Breaker: {ad.circuitState}</span>
              <span>Server Env: {ad.requiredEnvVars.join(', ')}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Search Bar & Fault Isolation Diagnostic */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="ค้นหา Part Number, รุ่นสินค้า หรือชื่ออะไหล่ เช่น LC1D25M7, รีเลย์ 24V..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>
          <select
            value={targetMarketplace}
            onChange={(e) => setTargetMarketplace(e.target.value as 'all' | 'shopee' | 'lazada')}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="all">ทุกแพลตฟอร์ม (Shopee + Lazada + Catalog)</option>
            <option value="shopee">เฉพาะ Shopee Thailand</option>
            <option value="lazada">เฉพาะ Lazada Thailand</option>
          </select>
          <button
            type="submit"
            disabled={searching || !trimmedKeyword}
            className="px-4 py-2 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {searching ? 'กำลังค้นหา...' : 'ค้นหาผ่าน Adapter'}
          </button>
        </form>

        {/* Instant Direct Search Fallback Bar (always usable even when Affiliate API is unconfigured) */}
        {trimmedKeyword && (
          <div className="p-3.5 rounded-lg bg-sky-50/70 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-800">
              <p className="font-semibold text-slate-900">
                ลิงก์ค้นหาสำรองโดยตรงสำหรับ &ldquo;{trimmedKeyword}&rdquo; (Direct Search Fallback)
              </p>
              <p className="text-slate-600 mt-0.5">
                เปิดเช็กราคาและสต็อกจริงบนหน้าเว็บผู้จำหน่ายได้ทันที โดยไม่ต้องรอตั้งค่าหรืออนุมัติ Affiliate API
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(targetMarketplace === 'all' || targetMarketplace === 'shopee') && (
                <a
                  href={buildDirectFallbackUrl('shopee', trimmedKeyword)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-900 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  ค้นหาบน Shopee Thailand
                  <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
                </a>
              )}
              {(targetMarketplace === 'all' || targetMarketplace === 'lazada') && (
                <a
                  href={buildDirectFallbackUrl('lazada', trimmedKeyword)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-900 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                >
                  ค้นหาบน Lazada Thailand
                  <ExternalLink className="w-3.5 h-3.5 text-slate-600" />
                </a>
              )}
            </div>
          </div>
        )}

        {liveResponses.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {liveResponses.map((r, i) => (
              <div key={i} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {r.marketplace} · <span className="font-mono text-amber-800">{r.status}</span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {formatThaiDateTime(r.fetchedAt)} {r.fromCache ? '(Cache)' : '(Live Check)'}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{r.message}</p>
                {r.fallbackSearchUrl && (
                  <div>
                    <a
                      href={r.fallbackSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-md"
                    >
                      {r.fallbackLabel || `เปิดค้นหาบน ${r.marketplace}`}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Fault Isolation & Fallback Diagnostic (Part 12 & 18 DEMO mode) */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-slate-600">
            ตรวจสอบระบบป้องกันปัญหาการเชื่อมต่อ: หาก Shopee ล่ม ต้องไม่กระทบ Lazada และสลับค้นหาจาก Verified Product Catalog โดยอัตโนมัติ
          </p>
          <button
            type="button"
            disabled={runningDemo}
            onClick={handleRunFaultIsolationDemo}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {runningDemo ? 'กำลังทดสอบ...' : 'ทดสอบ Fault Isolation (DEMO)'}
          </button>
        </div>

        {demoReport && (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-1.5">
            <p className="font-semibold text-amber-900">
              โหมดทดสอบ: {demoReport.mode} · {formatThaiDateTime(demoReport.checkedAt)}
            </p>
            <p className="text-amber-900">{demoReport.notice}</p>
            <p className="font-mono text-slate-800">
              Shopee Simulated: {demoReport.isolationTest.shopeeSimulatedStatus} · Lazada Unaffected:{' '}
              {demoReport.isolationTest.lazadaUnaffected ? 'TRUE' : 'FALSE'} ({demoReport.isolationTest.lazadaStatus}) ·
              Fallback: {demoReport.isolationTest.fallbackTarget}
            </p>
          </div>
        )}
      </section>

      {/* Price & Stock Volatility Notice (Part 11 Mandatory) */}
      <div className="p-3.5 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-2">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <span>
          คำชี้แจง: ราคาและสถานะสต็อกอาจเปลี่ยนแปลงตามผู้จำหน่ายจริง ระบบจัดลำดับความแนะนำตาม (1) ความตรงของอะไหล่ (2) สเปก (3) ความน่าเชื่อถือและสต็อก (4) คะแนนรีวิว (5) ราคา โดยจะไม่นำสินค้าราคาถูกที่สเปกไม่ตรงขึ้นมาเป็นตัวเลือกแนะนำอันดับแรก
        </span>
      </div>

      {/* Section A: EXACT MATCH */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-emerald-900">
              1. อะไหล่ตรงรุ่นที่ยืนยันแล้ว (EXACT MATCH — {exactMatches.length} รายการ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              หมายเลขรุ่นและข้อมูลสเปกตรงกับหลักฐานของอุปกรณ์เดิม
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {checkedAt ? `อัปเดตสถานะ ${formatThaiDateTime(checkedAt)}` : ''}
          </span>
        </div>
        <ComparisonTable items={exactMatches} emptyMessage="ไม่พบรายการ EXACT MATCH ใน Catalog สำหรับคำค้นนี้" onGoToSpareParts={onGoToSpareParts} />
      </section>

      {/* Section B: COMPATIBLE / ALTERNATIVES / NOT VERIFIED */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            2. สินค้าเทียบแทน / รอตรวจสอบเพิ่มเติม (COMPATIBLE, POSSIBLE ALTERNATIVE & NOT VERIFIED — {alternatives.length} รายการ)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            แยกออกจากกลุ่ม EXACT MATCH อย่างชัดเจน กรุณาตรวจสอบ Datasheet และขนาดมิติก่อนสั่งซื้อ
          </p>
        </div>
        <ComparisonTable items={alternatives} emptyMessage="ไม่มีรายการสินค้าเทียบแทนใน Catalog" onGoToSpareParts={onGoToSpareParts} />
      </section>
    </div>
  );
}

function ComparisonTable({
  items,
  emptyMessage,
  onGoToSpareParts,
}: {
  items: ProductCatalogItem[];
  emptyMessage: string;
  onGoToSpareParts: () => void;
}) {
  if (items.length === 0) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-slate-600">{emptyMessage}</p>
        <button
          type="button"
          onClick={onGoToSpareParts}
          className="mt-3 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
        >
          เพิ่มสินค้าเข้า Manual Catalog / นำเข้า CSV
        </button>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs">
        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
          <tr>
            <th className="py-2.5 px-4 font-semibold">สินค้า / ยี่ห้อ / Part No.</th>
            <th className="py-2.5 px-4 font-semibold">สถานะเข้ากันได้</th>
            <th className="py-2.5 px-4 font-semibold">Marketplace & ร้านค้า</th>
            <th className="py-2.5 px-4 font-semibold text-right">คะแนน / รีวิว</th>
            <th className="py-2.5 px-4 font-semibold text-right">ราคา (THB)</th>
            <th className="py-2.5 px-4 font-semibold">สต็อก / แหล่งข้อมูล</th>
            <th className="py-2.5 px-4 font-semibold text-right">ลิงก์ร้านค้า</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((p) => (
            <tr key={p.productId} className="hover:bg-slate-50/70 align-top">
              <td className="py-3 px-4">
                <p className="text-sm font-medium text-slate-900">{p.productName}</p>
                <p className="text-[11px] font-mono text-slate-600 mt-0.5">
                  {p.brand || '-'} · PN: {p.partNumber}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 max-w-[260px] truncate">{p.specifications}</p>
              </td>
              <td className="py-3 px-4 font-mono text-xs text-slate-800">{p.compatibilityStatus}</td>
              <td className="py-3 px-4">
                <p className="font-medium text-slate-900">{p.marketplace}</p>
                <p className="text-[11px] text-slate-500">{p.sellerName || 'ไม่ระบุร้าน'}</p>
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                {p.rating > 0 ? `${p.rating.toFixed(1)} (${p.reviewCount})` : 'ไม่มีข้อมูล'}
              </td>
              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                {p.price > 0 ? `${p.price.toLocaleString('th-TH')} ${p.currency}` : 'ยังไม่ระบุ'}
              </td>
              <td className="py-3 px-4">
                <p className="text-slate-800">
                  {p.stockStatus} · {p.sourceType}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-slate-500">
                  ตรวจเมื่อ {formatThaiDateTime(p.verifiedAt)} · Affiliate: {p.affiliateUrl ? 'ACTIVE' : 'NONE'}
                </p>
              </td>
              <td className="py-3 px-4 text-right whitespace-nowrap">
                {p.productUrl ? (
                  <a
                    href={p.affiliateUrl || p.productUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-md"
                  >
                    เปิดร้าน
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span className="text-slate-400">ไม่มีลิงก์</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
