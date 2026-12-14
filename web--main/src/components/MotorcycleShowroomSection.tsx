import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Bike,
  Calculator,
  Handshake,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  computeStartingMonthlyInstallment,
  filterMotorcycles,
  MotorcycleBookingDraft,
  MotorcycleFilter,
  MotorcycleItem,
  MotorcycleStatus,
} from '../utils/motorcycleLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { MotorcycleDetailModal } from './MotorcycleDetailModal';
import { EditableImage } from './EditableImage';
import { MultiImageGallery } from './MultiImageGallery';
import { EditableText } from './EditableText';
import type {
  VehicleAffiliateCategory,
  VehicleAffiliatePartner,
} from '../utils/siteContent';

interface MotorcycleShowroomSectionProps {
  motorcycles: MotorcycleItem[];
  profile: ProfileData;
  paymentProfile: PaymentProfile;
  lang: PortfolioLang;
  isSyncingRemote?: boolean;
  hasRemoteBackend?: boolean;
  motoCommissionPct?: number;
  onRefreshRemote?: () => void;
  onOpenCustomerPortal: () => void;
  onOpenConsignment: () => void;
  onSubmitBooking: (
    draft: MotorcycleBookingDraft
  ) => Promise<{ ok: boolean; bookingNo?: string; error?: string }>;
  vehicleAffiliatePartners?: VehicleAffiliatePartner[];
  vehicleStorefrontUrl?: string;
}

function safeHttpUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const FILTER_OPTIONS: { id: MotorcycleFilter; labelTh: string; labelEn: string }[] = [
  { id: 'ALL', labelTh: 'ทั้งหมด', labelEn: 'All' },
  { id: 'AVAILABLE', labelTh: 'พร้อมขาย', labelEn: 'Available' },
  { id: 'PENDING_BOOKING', labelTh: 'รอตรวจสอบจอง', labelEn: 'Pending Verification' },
  { id: 'RESERVED', labelTh: 'ติดจอง', labelEn: 'Reserved' },
  { id: 'SOLD', labelTh: 'ขายแล้ว', labelEn: 'Sold' },
  { id: 'AUTOMATIC', labelTh: 'รถออโตเมติก', labelEn: 'Automatic' },
  { id: 'CLASSIC_GEAR', labelTh: 'รถคลาสสิก/เกียร์', labelEn: 'Classic / Gear' },
];

const STATUS_META: Record<
  MotorcycleStatus,
  { labelTh: string; labelEn: string; textClass: string }
> = {
  AVAILABLE: {
    labelTh: 'พร้อมขาย',
    labelEn: 'Available',
    textClass: 'text-emerald-700 font-semibold',
  },
  PENDING_BOOKING: {
    labelTh: 'รอตรวจสอบจอง',
    labelEn: 'Pending Verification',
    textClass: 'text-blue-800 font-semibold',
  },
  RESERVED: {
    labelTh: 'ติดจอง',
    labelEn: 'Reserved',
    textClass: 'text-amber-700 font-semibold',
  },
  SOLD: {
    labelTh: 'ขายแล้ว',
    labelEn: 'Sold',
    textClass: 'text-slate-500 font-semibold',
  },
};

export function MotorcycleShowroomSection({
  motorcycles,
  profile,
  paymentProfile,
  lang,
  isSyncingRemote = false,
  hasRemoteBackend = false,
  motoCommissionPct = 5,
  onRefreshRemote,
  onOpenCustomerPortal,
  onOpenConsignment,
  onSubmitBooking,
  vehicleAffiliatePartners = [],
  vehicleStorefrontUrl = '',
}: MotorcycleShowroomSectionProps) {
  const isEn = lang === 'en';
  const [activeFilter, setActiveFilter] = useState<MotorcycleFilter>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'MILEAGE_ASC'>(
    'DEFAULT'
  );
  const [selectedBikeId, setSelectedBikeId] = useState<string | null>(null);
  const [vehicleCategory, setVehicleCategory] = useState<
    'ALL' | VehicleAffiliateCategory
  >('ALL');
  const selectedBike = selectedBikeId
    ? motorcycles.find((b) => b.id === selectedBikeId) || null
    : null;

  const visibleBikes = useMemo(() => {
    const filtered = filterMotorcycles(motorcycles, activeFilter);
    const q = searchInput.trim().toLowerCase();
    const searched = q
      ? filtered.filter((bike) =>
          [
            bike.model,
            bike.brand,
            String(bike.year),
            bike.color,
            `${bike.engineCc}cc`,
            bike.inspectionSummary,
            bike.notes || '',
          ]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : filtered;
    if (sortBy === 'PRICE_ASC') {
      return [...searched].sort((a, b) => a.cashPriceThb - b.cashPriceThb);
    }
    if (sortBy === 'PRICE_DESC') {
      return [...searched].sort((a, b) => b.cashPriceThb - a.cashPriceThb);
    }
    if (sortBy === 'MILEAGE_ASC') {
      return [...searched].sort((a, b) => a.mileageKm - b.mileageKm);
    }
    return searched;
  }, [motorcycles, activeFilter, searchInput, sortBy]);

  const countForFilter = (filterId: MotorcycleFilter) =>
    filterMotorcycles(motorcycles, filterId).length;

  const visibleVehiclePartners = vehicleAffiliatePartners.filter(
    (item) =>
      item.isActive &&
      (vehicleCategory === 'ALL' || item.category === vehicleCategory)
  );
  const safeStorefrontUrl = safeHttpUrl(vehicleStorefrontUrl);

  return (
    <section
      id="motorcycle-showroom"
      data-testid="motorcycle-showroom-section"
      className="bg-white py-14 sm:py-20"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        {/* Editorial Showroom Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-200">
          <div className="max-w-3xl">
            <EditableText
              as="p"
              id={`showroom.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800 mb-2"
              defaultValue={
                isEn
                  ? 'Used Motorcycle Showroom · Cash & Installment'
                  : 'โชว์รูมรถมอเตอร์ไซค์มือ 2 · สด & ผ่อน'
              }
            />
            <EditableText
              as="h1"
              id={`showroom.title.${lang}`}
              className="font-display text-2xl sm:text-4xl font-bold text-navy-900 tracking-tight leading-tight"
              defaultValue={
                isEn
                  ? 'Technician-Inspected Used Motorcycles Ready to Ride'
                  : 'รถมอเตอร์ไซค์มือ 2 คัดสภาพ ตรวจเช็กระบบไฟ และเครื่องยนต์ทุกคัน'
              }
            />
            <EditableText
              as="p"
              id={`showroom.subtitle.${lang}`}
              multiline
              className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Buy with cash or flexible monthly installments (6–36 months). Every unit passes our full electrical, engine, brake, and legal document inspection before delivery.'
                  : 'เลือกซื้อได้ทั้งเงินสดและผ่อนชำระ 6–36 งวด ทุกคันผ่านการตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์อย่างละเอียด คลิกที่รถแต่ละคันเพื่อดูภาพรอบคัน ฟังเสียงเครื่อง และคำนวณค่างวดได้ทันที'
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-end shrink-0">
            <button
              type="button"
              data-testid="showroom-consignment-btn"
              onClick={onOpenConsignment}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap"
            >
              <Handshake className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>
                {isEn ? 'Consign Your Bike' : 'ฝากขายรถมือ 2 กับเรา'}
              </span>
            </button>

            <button
              type="button"
              data-testid="showroom-customer-portal-btn"
              onClick={onOpenCustomerPortal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Customer Portal (Check Installments)'
                  : 'สำหรับลูกค้า (เช็กยอดผ่อน / ประวัติรถ)'}
              </span>
            </button>

            {hasRemoteBackend && onRefreshRemote && (
              <button
                type="button"
                onClick={onRefreshRemote}
                disabled={isSyncingRemote}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncingRemote ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncingRemote ? 'กำลังอัปเดตสต็อก...' : 'รีเฟรชสต็อกล่าสุด'}</span>
              </button>
            )}

          </div>
        </div>

        {/* Customer Search Bar + Price/Mileage Sort */}
        <form
          onSubmit={(e) => e.preventDefault()}
          className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="showroom-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                isEn
                  ? 'Search model, brand, year, color, cc (e.g. PCX, NMAX, CT125)...'
                  : 'ค้นหารุ่นรถ ยี่ห้อ ปี สี หรือ cc เช่น PCX, NMAX, CT125, Vespa...'
              }
              aria-label={isEn ? 'Search motorcycles' : 'ค้นหารถมอเตอร์ไซค์'}
              className="w-full pl-10 pr-9 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
            />
            {searchInput && (
              <button
                type="button"
                data-testid="showroom-search-clear"
                onClick={() => setSearchInput('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-navy-900 rounded"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              data-testid="showroom-search-btn"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isEn ? 'Search Bikes' : 'ค้นหารถ'}</span>
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-700">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <select
                data-testid="showroom-sort-select"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(
                    e.target.value as 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'MILEAGE_ASC'
                  )
                }
                aria-label="เรียงลำดับรถมอเตอร์ไซค์"
                className="bg-transparent text-xs font-medium text-navy-900 focus:outline-none"
              >
                <option value="DEFAULT">{isEn ? 'Latest' : 'แนะนำ / ล่าสุด'}</option>
                <option value="PRICE_ASC">{isEn ? 'Price: Low to High' : 'ราคา: ต่ำ → สูง'}</option>
                <option value="PRICE_DESC">{isEn ? 'Price: High to Low' : 'ราคา: สูง → ต่ำ'}</option>
                <option value="MILEAGE_ASC">{isEn ? 'Lowest Mileage' : 'เลขไมล์: น้อย → มาก'}</option>
              </select>
            </label>
          </div>
        </form>

        {/* Interactive Filter Bar */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div
            role="group"
            aria-label={isEn ? 'Filter motorcycles' : 'ตัวกรองรถมอเตอร์ไซค์'}
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = activeFilter === opt.id;
              const count = countForFilter(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`moto-filter-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => setActiveFilter(opt.id)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-navy-900 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-navy-900'
                  }`}
                >
                  {isEn ? opt.labelEn : opt.labelTh} ({count})
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500">
            {isEn
              ? `Showing ${visibleBikes.length} of ${motorcycles.length} motorcycles`
              : `แสดง ${visibleBikes.length} จากทั้งหมด ${motorcycles.length} คัน`}
          </p>
        </div>

        {/* Showroom Grid */}
        {visibleBikes.length === 0 ? (
          <div className="mt-10 bg-slate-50 border border-slate-200 rounded-xl p-12 text-center space-y-2">
            <p className="text-sm font-semibold text-navy-900">
              {searchInput.trim()
                ? `ไม่พบรถมอเตอร์ไซค์ที่ตรงกับคำค้นหา "${searchInput.trim()}"`
                : isEn
                  ? 'No motorcycles match this filter'
                  : 'ยังไม่มีรถมอเตอร์ไซค์ในหมวดที่เลือก'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setActiveFilter('ALL');
              }}
              className="text-xs font-semibold text-blue-800 hover:text-navy-900 underline underline-offset-4"
            >
              {isEn ? 'Clear search and show all' : 'ล้างคำค้นหาและแสดงรถทั้งหมด'}
            </button>
          </div>
        ) : (
          <div
            data-testid="motorcycle-grid"
            className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {visibleBikes.map((bike) => {
              const startingMonthly = computeStartingMonthlyInstallment(bike);
              const statusMeta = STATUS_META[bike.status];
              const categoryLabel =
                bike.category === 'AUTOMATIC'
                  ? isEn
                    ? 'Automatic'
                    : 'รถออโตเมติก'
                  : isEn
                    ? 'Classic / Gear'
                    : 'รถคลาสสิก/เกียร์';

              return (
                <article
                  key={bike.id}
                  data-testid={`moto-card-${bike.id}`}
                  onClick={() => setSelectedBikeId(bike.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedBikeId(bike.id);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`ดูรายละเอียดและคำนวณค่างวด ${bike.model}`}
                  className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-150 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  <div>
                    {/* Uniform 4:3 Studio Image Slot */}
                    {bike.galleryUrls && bike.galleryUrls.length > 1 ? (
                      <div className="border-b border-slate-100">
                        <MultiImageGallery
                          images={bike.galleryUrls}
                          alt={`${bike.model} ปี ${bike.year} สี${bike.color}`}
                          aspectClass="aspect-[4/3]"
                          showThumbnails={false}
                          fallback={
                            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600">
                              <Bike className="w-8 h-8 text-navy-900 mb-2" aria-hidden="true" />
                              <p className="font-display text-sm font-semibold text-navy-900">
                                {bike.model}
                              </p>
                            </div>
                          }
                        />
                      </div>
                    ) : (
                      <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden border-b border-slate-100">
                        <EditableImage
                          id={`showroom.bike.img.${bike.id}`}
                          defaultSrc={bike.mainImageUrl}
                          alt={`${bike.model} ปี ${bike.year} สี${bike.color}`}
                          className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                          containerClassName="relative w-full h-full"
                          fallback={
                            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600">
                              <Bike className="w-8 h-8 text-navy-900 mb-2" aria-hidden="true" />
                              <p className="font-display text-sm font-semibold text-navy-900">
                                {bike.model}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                ปี {bike.year} · {bike.color}
                              </p>
                            </div>
                          }
                        />
                      </div>
                    )}

                    {/* Clean Unboxed Metadata + Model Title */}
                    <div className="p-5 pb-4 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>{categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {isEn ? `Year ${bike.year}` : `ปี ${bike.year}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={statusMeta.textClass}>
                          {isEn ? statusMeta.labelEn : statusMeta.labelTh}
                        </span>
                        {bike.isConsignment && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              data-testid={`moto-consignment-tag-${bike.id}`}
                              className="text-emerald-700 font-semibold"
                            >
                              {isEn ? 'Consignment' : 'ฝากขายผ่านช่าง'}
                            </span>
                          </>
                        )}
                      </div>

                      <EditableText
                        as="h2"
                        id={`showroom.bike.model.${bike.id}`}
                        className="font-display text-lg font-bold text-navy-900 leading-snug group-hover:text-blue-800 transition-colors"
                        defaultValue={bike.model}
                      />

                      <p className="text-xs text-slate-600 font-mono tabular-nums">
                        {isEn
                          ? `Mileage ${(Number(bike.mileageKm) || 0).toLocaleString('en-US')} km · ${bike.engineCc} cc`
                          : `เลขไมล์ ${(Number(bike.mileageKm) || 0).toLocaleString('th-TH')} กม. · ${bike.engineCc} cc · ${bike.color}`}
                      </p>

                      {/* Clean Technician Inspection Note (No Pill Clutter) */}
                      <div className="pt-1 flex items-center gap-1.5 text-xs font-medium text-blue-800">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{bike.inspectionSummary}</span>
                      </div>
                    </div>
                  </div>

                  {/* Contiguous Pricing Baseline */}
                  <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/60 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-medium text-slate-500">
                        {isEn ? 'Cash Price' : 'ราคาเงินสด'}
                      </p>
                      <p className="font-mono text-lg font-bold text-navy-900 tabular-nums mt-0.5">
                        ฿{(Number(bike.cashPriceThb) || 0).toLocaleString('th-TH')}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] font-medium text-slate-500">
                        {isEn ? 'Installment from' : 'ผ่อนเริ่มต้น'}
                      </p>
                      <p className="font-mono text-sm font-bold text-blue-800 tabular-nums mt-0.5 flex items-center justify-end gap-1">
                        <Calculator className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          ฿{(Number(startingMonthly) || 0).toLocaleString('th-TH')}
                          <span className="text-xs font-sans font-normal text-slate-500">
                            {isEn ? '/mo' : '/เดือน'}
                          </span>
                        </span>
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {vehicleAffiliatePartners.length > 0 && (
          <section
            data-testid="vehicle-affiliate-showcase"
            className="mt-12 border-t border-slate-200 pt-9"
          >
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-blue-800">
                  รถแนะนำพาร์ทเนอร์
                </p>
                <h2 className="mt-1 text-xl font-bold text-navy-900">
                  รถแนะนำพาร์ทเนอร์ (กดดูรายละเอียด / ติดต่อผ่านลิงก์พาร์ทเนอร์)
                </h2>
                <p className="mt-2 text-xs text-slate-500">
                  ลิงก์รับค่าคอมมิชชัน แยกจากรถมือ 2 ของร้าน
                </p>
              </div>
              {safeStorefrontUrl && (
                <a
                  href={safeStorefrontUrl}
                  target="_blank"
                  rel="sponsored noopener noreferrer"
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
                >
                  เปิดหน้ารวมรถพาร์ทเนอร์
                </a>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                ['ALL', 'มอเตอร์ไซค์', 'รถยนต์', 'รถกระบะ/ตู้'] as const
              ).map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setVehicleCategory(category)}
                  className={`px-3 py-2 text-xs font-semibold rounded-lg border ${
                    vehicleCategory === category
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {category === 'ALL' ? 'ทั้งหมด' : category}
                </button>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {visibleVehiclePartners.map((item) => {
                const safeAffiliateUrl = safeHttpUrl(item.affiliateUrl);
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-300 bg-slate-100 overflow-hidden"
                  >
                    <div className="aspect-[4/3] bg-slate-200 flex items-center justify-center">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Bike className="w-9 h-9 text-slate-500" />
                      )}
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-1 text-[10px] font-bold rounded bg-slate-900/80 text-white">
                          {item.platform}
                        </span>
                        <span className="text-[10px] text-slate-600">{item.category}</span>
                      </div>
                      <h3 className="mt-2 text-sm font-bold text-navy-900">{item.title}</h3>
                      <p className="mt-1 text-xs text-slate-600">
                        {item.yearCondition} · {item.priceRange}
                      </p>
                      {safeAffiliateUrl && (
                        <a
                          href={safeAffiliateUrl}
                          target="_blank"
                          rel="sponsored noopener noreferrer"
                          className="mt-3 inline-flex w-full justify-center px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white"
                        >
                          ดูรายละเอียด / ติดต่อพาร์ทเนอร์
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* Motorcycle Detail & Real-Time Installment Calculator Modal */}
      {selectedBike && (
        <MotorcycleDetailModal
          bike={selectedBike}
          profile={profile}
          paymentProfile={paymentProfile}
          lang={lang}
          onSubmitBooking={onSubmitBooking}
          onClose={() => setSelectedBikeId(null)}
        />
      )}
    </section>
  );
}
