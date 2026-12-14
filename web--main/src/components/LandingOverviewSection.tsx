import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  FileText,
  Layers,
  ShoppingBag,
  Sparkles,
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

const ROADMAP_PHASES = [
  {
    id: 'ready',
    badgeTh: 'พร้อมใช้งานแล้ว',
    badgeEn: 'Available Now',
    accentBorder: 'border-emerald-300',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    iconClass: 'text-emerald-700',
    Icon: CheckCircle2,
    itemsTh: [
      'แคตตาล็อกอะไหล่และเครื่องมือช่างพร้อมส่ง สั่งซื้อผ่าน QR PromptPay',
      'สินค้าพาร์ทเนอร์คัดสรรและลิงก์สั่งซื้อ Shopee / Lazada Affiliate',
      'ลงทะเบียนส่งซ่อมบอร์ดอิเล็กทรอนิกส์และเช็กสถานะด้วยเบอร์โทรศัพท์',
      'เปรียบเทียบแพ็กเกจบริการและขอใบเสนอราคาเบื้องต้น (A4) ออนไลน์',
    ],
    itemsEn: [
      'Ready-to-ship spare parts & workshop tools with PromptPay QR ordering',
      'Curated partner items with direct Shopee / Lazada Affiliate links',
      'Mail-in electronics repair intake with phone-based status tracking',
      'Service package comparison and instant A4 quotation requests',
    ],
  },
  {
    id: 'beta',
    badgeTh: 'กำลังพัฒนา (Beta)',
    badgeEn: 'In Development (Beta)',
    accentBorder: 'border-blue-300',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
    iconClass: 'text-blue-700',
    Icon: Cpu,
    itemsTh: [
      'ระบบบริหารทีมช่างภาคสนาม: ใบงานซ่อม (CM), แผน PM และสรุปเวลาทำงาน',
      'ระบบคลังอะไหล่และการเบิก-ตัดสต็อกเชื่อมกับใบงานซ่อมจริง',
      'พอร์ทัลติดตามงานบำรุงรักษาและประวัติอุปกรณ์สำหรับลูกค้าองค์กร',
    ],
    itemsEn: [
      'Field team operations: repair work orders (CM), PM schedules & shift logs',
      'Spare parts warehouse tracking linked directly to live work orders',
      'Organization client portal for maintenance history & ticket tracking',
    ],
  },
  {
    id: 'soon',
    badgeTh: 'เร็วๆ นี้',
    badgeEn: 'Coming Soon',
    accentBorder: 'border-slate-300',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
    iconClass: 'text-slate-700',
    Icon: Clock,
    itemsTh: [
      'เครื่องมือช่วยวิเคราะห์อาการเสียหน้างานและรายการตรวจเช็กมาตรฐาน',
      'รายงานวิเคราะห์ต้นทุนงานซ่อม อะไหล่ และประสิทธิภาพทีมช่างอัตโนมัติ',
      'ระบบแจ้งเตือนสถานะงานและเชื่อมต่อเวิร์กโฟลว์ภาคสนามครบวงจร',
    ],
    itemsEn: [
      'Field fault diagnostic assistant & standardized inspection checklists',
      'Automated repair cost, parts usage, and technician efficiency reports',
      'End-to-end automated status alerts and multi-site workflow integrations',
    ],
  },
] as const;

export function LandingOverviewSection({
  lang,
  availableProductsCount,
  activeAffiliateCount,
  onJumpToCatalog,
  onJumpToRepair,
  onJumpToPricing,
  onJumpToRoadmap,
}: LandingOverviewSectionProps) {
  const isEn = lang === 'en';
  const safeAffiliateCount = Number(activeAffiliateCount) || 0;

  return (
    <section
      id="platform-overview"
      data-testid="landing-overview-section"
      aria-label={
        isEn
          ? 'Platform Pillars and 3-Phase Roadmap'
          : '2 เสาหลักของแพลตฟอร์มและแผนพัฒนา 3 ระยะ'
      }
      className="bg-slate-50 border-b border-slate-200 py-10 sm:py-14"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10 sm:space-y-12">
        {/* 2 Core Pillars */}
        <div className="space-y-4">
          <div className="max-w-2xl">
            <EditableText
              as="p"
              id={`overview.eyebrow.${lang}`}
              className="text-xs font-semibold text-blue-800"
              defaultValue={
                isEn
                  ? 'Two Clear Pillars · Built for Customers & Field Teams'
                  : 'โครงสร้างแพลตฟอร์ม · แยกชัดเจน 2 เสาหลัก'
              }
            />
            <EditableText
              as="h2"
              id={`overview.title.${lang}`}
              className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1"
              defaultValue={
                isEn
                  ? 'Ready-to-Order Services Today, Unified Field Platform Tomorrow'
                  : 'พร้อมให้บริการงานขายและงานช่างทันที ควบคู่การพัฒนาระบบภาคสนามอย่างต่อเนื่อง'
              }
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Left Card: Sales & Services */}
            <article
              data-testid="pillar-card-sales"
              className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                    <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isEn ? 'Sales & Services' : 'ฝั่งขาย & บริการ'}</span>
                  </span>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {isEn
                      ? `${(Number(availableProductsCount) || 0).toLocaleString('en-US')} parts ready`
                      : `สินค้าพร้อมดู ${(Number(availableProductsCount) || 0).toLocaleString('th-TH')} รายการ`}
                    {safeAffiliateCount > 0
                      ? isEn
                        ? ` · +${(Number(activeAffiliateCount) || 0).toLocaleString('en-US')} partner picks`
                        : ` · พาร์ทเนอร์ ${(Number(activeAffiliateCount) || 0).toLocaleString('th-TH')} รายการ`
                      : ''}
                  </span>
                </div>

                <EditableText
                  as="h3"
                  id={`overview.sales.title.${lang}`}
                  className="font-display text-lg sm:text-xl font-bold text-navy-900 leading-snug"
                  defaultValue={
                    isEn
                      ? 'Service Packages, Spare Parts, Store & Instant Quotations'
                      : 'แพ็กเกจงานบริการ อะไหล่ สินค้า และขอใบเสนอราคา'
                  }
                />

                <EditableText
                  as="p"
                  id={`overview.sales.desc.${lang}`}
                  multiline
                  className="text-sm text-slate-600 leading-relaxed"
                  defaultValue={
                    isEn
                      ? 'Order bench-tested parts and partner tools directly, send electronics boards for repair, or request a preliminary quotation for building and technical services.'
                      : 'เลือกซื้ออะไหล่และเครื่องมือช่างคัดสภาพ สินค้าแนะนำจากร้านพาร์ทเนอร์ ส่งซ่อมบอร์ดอิเล็กทรอนิกส์ หรือเลือกแพ็กเกจงานบริการเพื่อขอใบเสนอราคาได้ทันที'
                  }
                />

                <ul className="space-y-2 pt-1 text-xs sm:text-sm text-slate-700">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Spare parts & workshop tools with PromptPay QR checkout and 7-day warranty'
                        : 'คลังอะไหล่และเครื่องมือช่างคัดสภาพ พร้อมระบบสั่งซื้อและรับประกันใจ 7 วัน'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Building MEP maintenance packages & mail-in PCB/appliance repair'
                        : 'แพ็กเกจงานบริการช่างอาคาร และบริการรับซ่อมบอร์ดอิเล็กทรอนิกส์ทางพัสดุ'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Online preliminary quotation (A4) & live order/repair tracking'
                        : 'ขอใบเสนอราคาเบื้องต้นและติดตามสถานะพัสดุ/งานซ่อมได้ตลอด 24 ชม.'}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onJumpToCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors cursor-pointer"
                >
                  <span>{isEn ? 'Browse Catalog' : 'ดูแคตตาล็อกสินค้า'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onJumpToRepair}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                  <span>{isEn ? 'Repair Service' : 'บริการแจ้งซ่อม'}</span>
                </button>
                <button
                  type="button"
                  onClick={onJumpToPricing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:text-navy-900 transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEn ? 'Request Quote' : 'ขอใบเสนอราคา'}</span>
                </button>
              </div>
            </article>

            {/* Right Card: Platform Development */}
            <article
              data-testid="pillar-card-platform"
              className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xs"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800">
                    <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {isEn ? 'Platform & Engineering' : 'ฝั่งพัฒนา & แพลตฟอร์ม'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                    <span>Early Access</span>
                  </span>
                </div>

                <EditableText
                  as="h3"
                  id={`overview.platform.title.${lang}`}
                  className="font-display text-lg sm:text-xl font-bold text-navy-900 leading-snug"
                  defaultValue={
                    isEn
                      ? 'Building an End-to-End Field Operations & Repair Platform'
                      : 'พัฒนาระบบทีมช่าง คลังอะไหล่ และเครื่องมือวิเคราะห์งานซ่อม'
                  }
                />

                <EditableText
                  as="p"
                  id={`overview.platform.desc.${lang}`}
                  multiline
                  className="text-sm text-slate-600 leading-relaxed"
                  defaultValue={
                    isEn
                      ? 'We are actively developing an integrated operations platform tailored for field technicians—connecting work orders, spare parts inventory, and guided troubleshooting.'
                      : 'กำลังพัฒนาระบบบริหารงานภาคสนามจากโจทย์หน้างานจริง เพื่อเชื่อมต่อการจัดการทีมช่าง คลังอะไหล่ และเครื่องมือช่วยวิเคราะห์อาการเสียไว้ในแพลตฟอร์มเดียว'
                  }
                />

                <ul className="space-y-2 pt-1 text-xs sm:text-sm text-slate-700">
                  <li className="flex items-start gap-2">
                    <Cpu className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Field Technician Management: CM work orders, PM schedules & shift tracking'
                        : 'ระบบบริหารทีมช่าง: จัดการใบงานซ่อม (CM), แผน PM และติดตามความคืบหน้า'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Cpu className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Spare Parts Inventory: stock alerts and job-linked part issuance'
                        : 'ระบบคลังอะไหล่: เช็กยอดคงเหลือ แจ้งเตือนของใกล้หมด และผูกการเบิกกับใบงาน'}
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Cpu className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {isEn
                        ? 'Repair Diagnostic Tools: structured fault checkpoints for faster fixes'
                        : 'เครื่องมือวิเคราะห์งานซ่อม: แนวทางตรวจเช็กจุดเสียมาตรฐานช่วยให้ปิดงานได้ไวขึ้น'}
                    </span>
                  </li>
                </ul>
              </div>

              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onJumpToRoadmap}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
                >
                  <span>{isEn ? 'View 3-Phase Roadmap' : 'ดูแผนพัฒนา 3 ระยะ'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={onJumpToPricing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:text-navy-900 transition-colors cursor-pointer"
                >
                  <span>{isEn ? 'Compare System Plans' : 'ดูแพ็กเกจวางระบบ'}</span>
                </button>
              </div>
            </article>
          </div>
        </div>

        {/* 3-Phase Roadmap */}
        <div id="platform-roadmap" data-testid="platform-roadmap-section" className="space-y-4 scroll-mt-24">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <EditableText
                as="p"
                id={`overview.roadmap.eyebrow.${lang}`}
                className="text-xs font-semibold text-blue-800"
                defaultValue={isEn ? 'Transparent Release Plan' : 'แผนการพัฒนาและอัปเดตฟีเจอร์'}
              />
              <EditableText
                as="h2"
                id={`overview.roadmap.title.${lang}`}
                className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1"
                defaultValue={
                  isEn
                    ? '3-Phase Platform Roadmap'
                    : 'ความคืบหน้าระบบ 3 ระยะ (Roadmap)'
                }
              />
            </div>
            <EditableText
              as="p"
              id={`overview.roadmap.subtitle.${lang}`}
              className="text-xs text-slate-600"
              defaultValue={
                isEn
                  ? 'Core shopping, repair & quotation flows are live today.'
                  : 'ฟีเจอร์งานขาย แจ้งซ่อม และขอใบเสนอราคาเปิดใช้งานจริงแล้ววันนี้'
              }
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ROADMAP_PHASES.map((phase) => {
              const Icon = phase.Icon;
              const items = isEn ? phase.itemsEn : phase.itemsTh;
              return (
                <article
                  key={phase.id}
                  data-testid={`roadmap-card-${phase.id}`}
                  className={`bg-white border ${phase.accentBorder} rounded-2xl p-5 flex flex-col gap-4 shadow-xs`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-bold ${phase.badgeClass}`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${phase.iconClass}`} aria-hidden="true" />
                      <span>{isEn ? phase.badgeEn : phase.badgeTh}</span>
                    </span>
                  </div>

                  <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {items.map((text) => (
                      <li key={text} className="flex items-start gap-2">
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-navy-900 mt-2 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
