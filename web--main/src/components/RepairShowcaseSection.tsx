import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  Image as ImageIcon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  addHiddenShowcaseId,
  loadRepairShowcaseWithSwr,
  PublicRepairShowcaseItem,
} from '../utils/repairShowcaseBridge';

export interface SimilarRepairPrefill {
  category: string;
  deviceName: string;
  faultDescription: string;
}

interface RepairShowcaseSectionProps {
  lang?: PortfolioLang;
  isOwnerMode?: boolean;
  gasUrl?: string;
  onRequestSimilarRepair: (prefill: SimilarRepairPrefill) => void;
}

export function RepairShowcaseSection({
  lang = 'th',
  isOwnerMode = false,
  gasUrl,
  onRequestSimilarRepair,
}: RepairShowcaseSectionProps) {
  const isEn = lang === 'en';
  const [items, setItems] = useState<PublicRepairShowcaseItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [zoomItem, setZoomItem] = useState<PublicRepairShowcaseItem | null>(null);
  const [zoomPhotoIdx, setZoomPhotoIdx] = useState<number>(0);

  const loadItems = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await loadRepairShowcaseWithSwr({
          forceRefresh,
          gasUrl,
          onRevalidated: (freshItems) => {
            setItems(freshItems);
          },
        });
        setItems(res.items);
      } catch {
        // Fail gracefully without throwing UI errors
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [gasUrl]
  );

  useEffect(() => {
    void loadItems(false);
  }, [loadItems]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [items]);

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'ALL') return items;
    return items.filter((item) => item.category === selectedCategory);
  }, [items, selectedCategory]);

  const handleHideItem = (id: string) => {
    addHiddenShowcaseId(id);
    setItems((prev) => prev.filter((item) => item.id.toUpperCase() !== id.toUpperCase()));
    if (zoomItem && zoomItem.id.toUpperCase() === id.toUpperCase()) {
      setZoomItem(null);
    }
  };

  const handleTriggerSimilar = (item: PublicRepairShowcaseItem) => {
    setZoomItem(null);
    onRequestSimilarRepair({
      category: item.category,
      deviceName: item.title || item.category,
      faultDescription: `อาการคล้ายเคส ${item.workOrderCode} (${item.category}): `,
    });
  };

  // If not loading and no opt-in items exist, show clean empty state in Owner Mode or hide quietly for visitors
  if (!loading && items.length === 0) {
    if (!isOwnerMode) {
      return null;
    }
    return (
      <section className="py-10 px-4 sm:px-6 max-w-6xl mx-auto">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center space-y-3 shadow-sm">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-200">
            <ShieldCheck className="w-3.5 h-3.5" />
            Opt-in Repair Showcase (PDPA Safe)
          </div>
          <h3 className="text-base font-bold text-slate-900">
            ยังไม่มีผลงานซ่อมที่เปิดเผยแพร่หน้าเว็บ (Publish to Web)
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            เพื่อคุ้มครองความเป็นส่วนตัวลูกค้า เฉพาะใบงานที่ปิดแล้วและช่างกดเปิดสวิตช์
            “อนุญาตโชว์เป็นผลงานหน้าเว็บ” ใน staff-main เท่านั้นที่จะแสดงในส่วนนี้
          </p>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadItems(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'กำลังดึงผลงาน...' : 'รีเฟรชผลงาน'}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      id="repair-showcase"
      className="py-12 px-4 sm:px-6 max-w-6xl mx-auto"
      aria-label="ผลงานซ่อมจริงจากโต๊ะช่าง"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-[11px] font-bold text-[#0B3D91]">
            <Sparkles className="w-3.5 h-3.5" />
            {isEn ? 'Verified Opt-in Repair Showcase' : 'ผลงานซ่อมจริงจากห้องแล็บ (ผ่านการยินยอม PDPA)'}
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            {isEn ? 'Completed Repair Cases' : 'คลังผลงานซ่อมจริง — ซ่อมเสร็จพร้อมส่งมอบ'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            {isEn
              ? 'Real technician-approved repair cases with customer PII strictly redacted.'
              : 'คัดเฉพาะงานที่ซ่อมเสร็จและได้รับอนุญาตให้เผยแพร่ ปิดบังข้อมูลส่วนบุคคลลูกค้า 100%'}
          </p>
        </div>

        {isOwnerMode && (
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void loadItems(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 shadow-xs cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'กำลังรีเฟรช...' : 'รีเฟรชผลงาน'}
          </button>
        )}
      </div>

      {/* Category Filter Chips */}
      {categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
              selectedCategory === 'ALL'
                ? 'bg-[#0B3D91] text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            ทั้งหมด ({(Number(items.length) || 0).toLocaleString('th-TH')})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl border border-slate-200 bg-white overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-100" />
              <div className="p-3.5 space-y-2">
                <div className="h-3.5 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
          {filteredItems.map((item) => {
            const cover = item.publicImages[0] || '';
            return (
              <article
                key={item.id}
                className="group rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
              >
                <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                  {cover ? (
                    <button
                      type="button"
                      onClick={() => {
                        setZoomItem(item);
                        setZoomPhotoIdx(0);
                      }}
                      className="w-full h-full block cursor-pointer relative"
                      aria-label={`ดูรูปผลงาน ${item.title}`}
                    >
                      <img
                        src={cover}
                        alt={item.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-bold text-white">
                        <ZoomIn className="w-3 h-3" />
                        ขยายดูรูป
                      </span>
                    </button>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                      <ImageIcon className="w-7 h-7 opacity-40" />
                      <span className="text-[11px] font-medium">เคสซ่อมสำเร็จ</span>
                    </div>
                  )}

                  <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                    <CheckCircle2 className="w-3 h-3" />
                    {item.statusLabel}
                  </span>
                </div>

                <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#0B3D91] line-clamp-1">
                        {item.category}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {item.workOrderCode}
                      </span>
                    </div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                      {item.title}
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 line-clamp-3 leading-relaxed">
                      {item.publicSummary}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleTriggerSimilar(item)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white px-2.5 py-2 text-[11px] sm:text-xs font-bold transition cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5 shrink-0" />
                      ส่งซ่อมอาการคล้ายกัน
                    </button>

                    {isOwnerMode && (
                      <button
                        type="button"
                        onClick={() => handleHideItem(item.id)}
                        className="w-full inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer"
                      >
                        <EyeOff className="w-3 h-3" />
                        ซ่อนจากหน้าเว็บ
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Zoom Image & Case Detail Modal */}
      {zoomItem && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setZoomItem(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-[#0B3D91]">
                    {zoomItem.workOrderCode}
                  </span>
                  <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                    {zoomItem.statusLabel}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {zoomItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setZoomItem(null)}
                aria-label="ปิดหน้าต่างซูม"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {zoomItem.publicImages.length > 0 && (
              <div className="bg-slate-950 p-3 flex flex-col items-center gap-2">
                <img
                  src={zoomItem.publicImages[zoomPhotoIdx] || zoomItem.publicImages[0]}
                  alt={zoomItem.title}
                  className="max-h-[55vh] w-auto object-contain rounded-lg"
                />
                {zoomItem.publicImages.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1">
                    {zoomItem.publicImages.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setZoomPhotoIdx(idx)}
                        className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                          idx === zoomPhotoIdx ? 'border-blue-400' : 'border-transparent opacity-70'
                        }`}
                      >
                        <img src={img} alt="" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="p-4 space-y-3">
              <div className="text-xs font-bold text-slate-500">{zoomItem.category}</div>
              <p className="text-sm text-slate-700 leading-relaxed">{zoomItem.publicSummary}</p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setZoomItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerSimilar(zoomItem)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-bold cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  ส่งซ่อมอาการคล้ายกัน
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
