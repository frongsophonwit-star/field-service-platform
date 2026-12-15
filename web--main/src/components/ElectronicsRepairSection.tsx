import { useState } from 'react';
import {
  ArrowRight,
  Car,
  Check,
  CheckCircle2,
  ClipboardEdit,
  Copy,
  Cpu,
  PlugZap,
  SearchCheck,
  ShieldCheck,
  Video,
  Wrench,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import { CustomerRepairRequestDraft, RepairJob } from '../utils/commerceHubLogic';
import { MailInRepairModal } from './MailInRepairModal';
import { EditableText } from './EditableText';
import { DEFAULT_SITE_CONTENT, SiteContent } from '../utils/siteContent';

interface ElectronicsRepairSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  repairShopAddress: string;
  requestModalOpen?: boolean;
  onRequestModalOpenChange?: (open: boolean) => void;
  onOpenCustomerTracking: (phone?: string) => void;
  onSubmitRepairRequest: (
    draft: CustomerRepairRequestDraft
  ) => Promise<{ ok: boolean; createdJob?: RepairJob; error?: string }>;
  content?: SiteContent;
}

const THREE_STEP_FLOW = [
  {
    step: '1',
    icon: ClipboardEdit,
    titleTh: '1. แจ้งงาน',
    titleEn: '1. Submit Request',
    descTh: 'กรอกรุ่น/อาการเสีย แนบรูปจุดเสีย รับรหัส REP-XXXX ทันที',
    descEn: 'Submit device model & fault photos to receive REP-XXXX instantly.',
  },
  {
    step: '2',
    icon: Wrench,
    titleTh: '2. ตรวจสอบ',
    titleEn: '2. Free Inspection',
    descTh: 'ส่งพัสดุมาที่ร้าน ช่างเจ้าของตรวจเช็กฟรีและแจ้งราคาก่อนซ่อม',
    descEn: 'Ship parcel to our shop for free inspection and upfront quote.',
  },
  {
    step: '3',
    icon: Video,
    titleTh: '3. แจ้งผล & ส่งคลิปเทสต์',
    titleEn: '3. Video Test & Dispatch',
    descTh: 'ซ่อมเสร็จ ส่งคลิปเทสต์โหลดจริงให้ดูก่อนสแกนจ่าย QR PromptPay',
    descEn: 'Watch real load-test video before paying via PromptPay QR.',
  },
];

const SUPPORTED_REPAIR_TYPES = [
  'ซ่อมแผงวงจร/บอร์ดอินเวอร์เตอร์ (แอร์ คอยล์เย็น-คอยล์ร้อน, เครื่องซักผ้า, ตู้เย็น) ส่งพัสดุทั่วประเทศ (ตรวจเช็กฟรี)',
  'สแกนไฟโชว์รถ OBD2 + อ่าน/ลบโค้ด + ออกใบรายงาน PDF (โซนพระราม 3–ยานนาวา–สาทร)',
  'ซ่อมเครื่องใช้ไฟฟ้าทั่วไป ไมโครเวฟ พัดลม หม้อหุงข้าว และเพาเวอร์ซัพพลายสวิตชิ่ง',
  'บอร์ดควบคุมอุปกรณ์ช่าง อินเวอร์เตอร์ เครื่องชาร์จ และงานซ่อมระดับวงจรทุกชนิด',
];

export function ElectronicsRepairSection({
  profile,
  lang,
  repairShopAddress,
  requestModalOpen,
  onRequestModalOpenChange,
  onOpenCustomerTracking,
  onSubmitRepairRequest,
  content = DEFAULT_SITE_CONTENT,
}: ElectronicsRepairSectionProps) {
  const isEn = lang === 'en';
  const [internalRequestModalOpen, setInternalRequestModalOpen] = useState(false);
  const [copiedShopAddr, setCopiedShopAddr] = useState(false);
  const modalOpen = requestModalOpen ?? internalRequestModalOpen;
  const setModalOpen = onRequestModalOpenChange ?? setInternalRequestModalOpen;
  const effectiveAddress = repairShopAddress?.trim() || DEFAULT_SITE_CONTENT.repairShopAddress;

  const handleCopyShopAddress = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(effectiveAddress);
      } else {
        const ta = document.createElement('textarea');
        ta.value = effectiveAddress;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedShopAddr(true);
      window.setTimeout(() => setCopiedShopAddr(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section
      id="electronics-repair"
      data-testid="electronics-repair-section"
      aria-label={isEn ? 'Mail-in Electronics & PCB Repair Service' : 'บริการรับซ่อมแผงวงจร สแกน OBD2 และเครื่องใช้ไฟฟ้า'}
      className="bg-[#F4F7FB] py-6 sm:py-8"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
        {/* Compact Navy Gradient Banner */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] rounded-2xl p-5 sm:p-7 text-white shadow-md">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-[11px] font-semibold text-blue-100">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-300 shrink-0" aria-hidden="true" />
              <EditableText
                id={`repair.badge.${lang}`}
                defaultValue={
                  isEn
                    ? 'Owner-technician inspects & repairs every case'
                    : 'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง'
                }
              />
            </div>
            <EditableText
              as="h2"
              id={`repair.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight"
              defaultValue={
                isEn
                  ? 'Mail-In PCB Repair, OBD2 & Appliances'
                  : 'ส่งซ่อมบอร์ด & แจ้งซ่อมเครื่องใช้ไฟฟ้า'
              }
            />
            <EditableText
              as="p"
              id={`repair.subtitle.${lang}`}
              className="text-xs sm:text-sm text-blue-100/90 leading-relaxed line-clamp-2"
              defaultValue={
                isEn
                  ? 'Free PCB inspection nationwide, OBD2 PDF report (Rama 3–Sathorn), and real load test video before payment.'
                  : 'ตรวจเช็กบอร์ดอินเวอร์เตอร์ฟรีทั่วประเทศ · สแกน OBD2 พร้อมใบ PDF โซนพระราม 3–สาทร · ส่งคลิปเทสต์จริงก่อนโอน'
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="repair-open-request-btn"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-full shadow-lg shadow-blue-950/30 transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>{isEn ? 'Request Repair Now' : 'แจ้งซ่อมเลย'}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="repair-open-tracking-btn"
              onClick={() => onOpenCustomerTracking()}
              className="inline-flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-full transition-colors whitespace-nowrap cursor-pointer"
            >
              <SearchCheck className="w-4 h-4 text-blue-200" aria-hidden="true" />
              <span>{isEn ? 'Track Status' : 'เช็กสถานะ'}</span>
            </button>
          </div>
        </div>

        {/* 3-Step Process Strip with Connected Circular Icons */}
        <div
          data-testid="electronics-repair-steps"
          className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80"
        >
          <p className="text-xs font-bold text-blue-700 uppercase tracking-wider mb-5">
            {isEn ? '3 Simple Steps' : 'ขั้นตอนส่งซ่อม 3 สเต็ป (แจ้งงาน → ตรวจสอบ → แจ้งผล)'}
          </p>
          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Horizontal connecting line on desktop */}
            <div
              className="hidden md:block absolute top-6 left-[16.66%] right-[16.66%] h-0.5 bg-gradient-to-r from-blue-600 via-blue-400 to-blue-200"
              aria-hidden="true"
            />
            {THREE_STEP_FLOW.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="relative flex md:flex-col items-start md:items-center md:text-center gap-3.5 rounded-xl bg-slate-50/80 md:bg-transparent border border-slate-200/70 md:border-0 p-4 md:p-0"
                >
                  <div className="relative z-10 w-12 h-12 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-600/20 ring-4 ring-white">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 md:px-2">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#0F244A]">
                      {isEn ? item.titleEn : item.titleTh}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      {isEn ? item.descEn : item.descTh}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Service Checklist + 3 Core Specialties */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Green Checkmark Service Checklist */}
          <div className="lg:col-span-7 bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 space-y-4">
            <div>
              <h3 className="font-display text-base sm:text-lg font-bold text-[#0F244A]">
                {isEn ? 'Supported Repair Services' : 'รายการที่รับตรวจเช็กและซ่อม'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ซ่อมตรงจุด ใช้อะไหล่เกรดอุตสาหกรรม แจ้งราคาก่อนซ่อมทุกครั้ง
              </p>
            </div>

            <ul className="space-y-3">
              {SUPPORTED_REPAIR_TYPES.map((label) => (
                <li key={label} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </li>
              ))}
            </ul>

            {/* 3 Quick Service Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F244A]">
                  <Cpu className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  <span>บอร์ดอินเวอร์เตอร์</span>
                </div>
                <p className="text-[11px] text-slate-500">ส่งพัสดุทั่วไทย ตรวจเช็กฟรี</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F244A]">
                  <Car className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  <span>สแกน OBD2 + PDF</span>
                </div>
                <a
                  href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block text-[11px] font-bold text-blue-600 hover:text-blue-700"
                >
                  นัดคิวทาง LINE →
                </a>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F244A]">
                  <PlugZap className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  <span>เครื่องใช้ไฟฟ้า</span>
                </div>
                <p className="text-[11px] text-slate-500">ซ่อมตรงจุด ไม่เลี้ยงไข้</p>
              </div>
            </div>
          </div>

          {/* Preliminary Price Estimate Table */}
          <div className="lg:col-span-5 bg-white rounded-2xl p-5 sm:p-6 shadow-sm border border-slate-200/80 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#0F244A]">
                  ตารางราคาประเมินเบื้องต้น
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  ตรวจเช็กฟรีเมื่อตกลงซ่อม · ราคาจริงขึ้นอยู่กับอาการและอะไหล่
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200/80">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 text-left text-slate-500 border-b border-slate-200/80">
                      <th className="py-2.5 px-3 font-semibold">ประเภทงาน</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ราคาเริ่มต้น</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {content.repairPrices.map((row, index) => (
                      <tr key={`${row.label}-${index}`} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 font-medium">{row.label}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-blue-700 whitespace-nowrap">
                          {row.price}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Shop Shipping Address Card */}
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-3.5 space-y-2.5">
              <div className="text-xs text-slate-700 space-y-0.5">
                <EditableText
                  as="p"
                  id="repair.address.heading"
                  className="font-bold text-[#0F244A]"
                  defaultValue="ที่อยู่ส่งพัสดุซ่อมบอร์ด (เขียนรหัส REP-XXXX แนบในกล่อง)"
                />
                <EditableText
                  as="p"
                  id="repair.address.value"
                  multiline
                  className="whitespace-pre-line text-[11px] text-slate-600 leading-relaxed"
                  defaultValue={effectiveAddress}
                />
              </div>
              <button
                type="button"
                onClick={() => void handleCopyShopAddress()}
                className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm transition-colors cursor-pointer"
              >
                {copiedShopAddr ? (
                  <Check className="w-3.5 h-3.5 text-emerald-200" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedShopAddr ? 'คัดลอกที่อยู่แล้ว' : 'คัดลอกที่อยู่ส่งพัสดุ'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {modalOpen && (
        <MailInRepairModal
          lang={lang}
          repairShopAddress={effectiveAddress}
          onClose={() => setModalOpen(false)}
          onSubmitRepairRequest={onSubmitRepairRequest}
          onOpenCustomerTracking={onOpenCustomerTracking}
        />
      )}
    </section>
  );
}
