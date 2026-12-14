import {
  Activity,
  ArrowRight,
  Clock,
  Cpu,
  ShieldCheck,
  ShoppingBag,
  Wrench,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import { EditableText } from './EditableText';

interface LandingOverviewSectionProps {
  lang: PortfolioLang;
  availableProductsCount: number;
  activeAffiliateCount: number;
  onJumpToCatalog: () => void;
  onJumpToRepair: () => void;
  onJumpToPricing: () => void;
  onJumpToRoadmap: () => void;
}

const TRUST_HIGHLIGHTS = [
  {
    id: 'load-test',
    icon: Activity,
    titleTh: 'เทสต์โหลดจริงก่อนส่ง',
    titleEn: 'Real Load Tested',
    descTh: 'ส่งคลิปทดสอบการทำงานจริงให้ดูก่อนโอนทุกเคส',
    descEn: 'Video verification under real load before payment',
  },
  {
    id: 'warranty',
    icon: ShieldCheck,
    titleTh: 'ประกันงานซ่อมชัดเจน',
    titleEn: 'Clear Repair Warranty',
    descTh: 'ใช้อะไหล่เกรดอุตสาหกรรม พร้อมรับประกันงานซ่อม',
    descEn: 'Industrial-grade parts with clear warranty terms',
  },
  {
    id: 'tracking',
    icon: Clock,
    titleTh: 'ติดตามสถานะ 24 ชม.',
    titleEn: '24/7 Live Tracking',
    descTh: 'เช็กความคืบหน้าใบงานและเลขพัสดุด้วยเบอร์โทร',
    descEn: 'Track job status & parcel numbers anytime by phone',
  },
] as const;

export function LandingOverviewSection({
  lang,
  availableProductsCount,
  activeAffiliateCount,
  onJumpToCatalog,
  onJumpToRepair,
  onJumpToPricing,
}: LandingOverviewSectionProps) {
  const isEn = lang === 'en';
  const safePartsCount = Number(availableProductsCount) || 0;
  const safeAffiliateCount = Number(activeAffiliateCount) || 0;

  return (
    <section
      id="platform-overview"
      data-testid="landing-overview-section"
      aria-label={isEn ? 'Core Services and Trust Highlights' : 'บริการหลักและมาตรฐานความมั่นใจ'}
      className="py-8 sm:py-10"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6 sm:space-y-8">
        {/* Compact 3 Core Service Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <article
            data-testid="pillar-card-sales"
            className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold">
                  <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                  {isEn ? 'Mail-In PCB' : 'ส่งซ่อมบอร์ดทั่วไทย'}
                </span>
                <span className="text-[11px] font-semibold text-emerald-700">ตรวจเช็กฟรี</span>
              </div>
              <EditableText
                as="h3"
                id={`overview.sales.title.${lang}`}
                className="font-display text-base font-bold text-[#0F244A]"
                defaultValue={isEn ? 'Inverter PCB & Appliance Repair' : 'ซ่อมบอร์ดอินเวอร์เตอร์ & เครื่องใช้ไฟฟ้า'}
              />
              <EditableText
                as="p"
                id={`overview.sales.desc.${lang}`}
                className="text-xs text-slate-600 leading-relaxed line-clamp-2"
                defaultValue={
                  isEn
                    ? 'Component-level repair for AC, washer, fridge boards & home appliances.'
                    : 'ซ่อมบอร์ดแอร์ เครื่องซักผ้า ตู้เย็น และเครื่องใช้ไฟฟ้า คุยตรงกับช่างเจ้าของร้าน'
                }
              />
            </div>
            <button
              type="button"
              onClick={onJumpToRepair}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>{isEn ? 'View repair details' : 'ดูขั้นตอน & ราคาประเมิน'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </article>

          <article className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                  <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                  {isEn ? 'Ready Stock' : 'พร้อมส่งทุกวัน'}
                </span>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {safePartsCount.toLocaleString('th-TH')}
                  {safeAffiliateCount > 0
                    ? ` + ${safeAffiliateCount.toLocaleString('th-TH')}`
                    : ''}{' '}
                  รายการ
                </span>
              </div>
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                {isEn ? 'Tested Spare Parts & Tools' : 'คลังอะไหล่แท้ & เครื่องมือช่างคัดสภาพ'}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                {isEn
                  ? 'Bench-tested parts with PromptPay QR checkout and 7-day warranty.'
                  : 'อะไหล่เทสต์จริงพร้อมประกันใจ 7 วัน สั่งซื้อง่ายผ่าน QR พร้อมเพย์'}
              </p>
            </div>
            <button
              type="button"
              onClick={onJumpToCatalog}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>{isEn ? 'Browse store' : 'เลือกซื้อสินค้าในคลัง'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </article>

          <article
            data-testid="pillar-card-platform"
            className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200/80 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-[#0F244A] text-[11px] font-bold">
                  <Wrench className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                  {isEn ? 'OBD2 & Systems' : 'OBD2 & ระบบงานช่าง'}
                </span>
              </div>
              <EditableText
                as="h3"
                id={`overview.platform.title.${lang}`}
                className="font-display text-base font-bold text-[#0F244A]"
                defaultValue={isEn ? 'OBD2 Car Scan & Field Apps' : 'สแกนไฟโชว์รถ OBD2 & แอปบริหารช่าง'}
              />
              <EditableText
                as="p"
                id={`overview.platform.desc.${lang}`}
                className="text-xs text-slate-600 leading-relaxed line-clamp-2"
                defaultValue={
                  isEn
                    ? 'OBD2 PDF reports (Rama 3–Sathorn) and field service apps for teams.'
                    : 'สแกนโค้ดรถพร้อมใบรายงาน PDF และระบบจัดการใบงานช่างสำหรับองค์กร'
                }
              />
            </div>
            <button
              type="button"
              onClick={onJumpToPricing}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>{isEn ? 'Explore systems' : 'ดูระบบ & ช่องทางติดต่อ'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </article>
        </div>

        {/* Navy Gradient Trust Banner (3 Columns) */}
        <div
          id="platform-roadmap"
          data-testid="trust-banner-section"
          className="rounded-2xl bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 sm:p-6 text-white shadow-md"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 divide-y md:divide-y-0 md:divide-x divide-white/15">
            {TRUST_HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.id}
                  className={`flex items-start gap-3.5 ${
                    idx > 0 ? 'pt-4 md:pt-0 md:pl-6' : ''
                  }`}
                >
                  <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/30 flex items-center justify-center shrink-0 text-blue-200">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm sm:text-base font-bold text-white leading-snug">
                      {isEn ? item.titleEn : item.titleTh}
                    </h3>
                    <p className="mt-0.5 text-xs text-blue-100/80 leading-relaxed">
                      {isEn ? item.descEn : item.descTh}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
