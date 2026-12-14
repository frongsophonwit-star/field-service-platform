import { useState } from 'react';
import {
  Camera,
  Car,
  Check,
  Copy,
  Cpu,
  Package,
  PlugZap,
  QrCode,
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

const REPAIR_STEPS = [
  {
    step: '01',
    icon: Camera,
    titleTh: 'ลงทะเบียนอาการเสียรับรหัส REP-XXXX',
    titleEn: 'Register the Fault and Receive REP-XXXX',
    descTh:
      'กรอกชื่อผู้ส่ง เบอร์โทร รุ่น/ชนิดบอร์ด และอาการเสีย แนบรูปจุดเสีย แล้วรับรหัสใบซ่อมทันที',
    descEn:
      'Enter device model, fault details, and attach 1–7 PCB photos directly on the site to receive an instant REP-XXXX ticket.',
  },
  {
    step: '02',
    icon: Package,
    titleTh: 'แพ็กส่งพัสดุมาที่ร้าน',
    titleEn: 'Pack and Ship the Parcel to the Shop',
    descTh:
      'คัดลอกที่อยู่ + รหัสใบซ่อมจากหน้าสำเร็จ แนบไว้ในกล่อง แล้วกรอกเลขพัสดุขาเข้าในพอร์ทัล',
    descEn:
      'Review the quoted estimate and shop address in the tracking portal, confirm repair, and enter your inbound parcel tracking number.',
  },
  {
    step: '03',
    icon: Video,
    titleTh: 'ช่างซ่อมและส่งคลิปเทสต์ให้ดูก่อนโอน',
    titleEn: 'Repair and Send Test Proof Before Dispatch',
    descTh:
      'ตรวจซ่อมระดับวงจรด้วยอะไหล่เกรดอุตสาหกรรม ทดสอบโหลดจริงบนโต๊ะช่าง พร้อมแนบคลิป/รูปทดสอบให้ตรวจสอบก่อนโอน',
    descEn:
      'Component-level repair tested under real load with video/photo verification uploaded to your tracking card before payment.',
  },
  {
    step: '04',
    icon: QrCode,
    titleTh: 'สแกนจ่าย QR PromptPay และรอรับของกลับ',
    titleEn: 'Scan PromptPay QR and Await Return Delivery',
    descTh:
      'สแกนจ่ายผ่าน QR PromptPay และอัปโหลดสลิปในหน้าเช็กสถานะได้ทันที พร้อมรับเลขพัสดุส่งกลับ (Tracking No.) ในระบบ',
    descEn:
      'Pay via PromptPay QR and upload your transfer slip right inside the portal, then copy your return parcel tracking number.',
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
      className="bg-slate-300/70 border-b border-slate-400 py-5 sm:py-10"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 bg-slate-900 border border-slate-700 rounded-xl p-5">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-3 py-1 text-[11px] font-semibold text-emerald-200">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              <EditableText
                id={`repair.badge.${lang}`}
                defaultValue={
                  isEn
                    ? 'Owner-technician inspects & repairs every case personally'
                    : 'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง'
                }
              />
            </div>
            <EditableText
              as="h2"
              id={`repair.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-bold text-white"
              defaultValue={
                isEn
                  ? 'PCB Mail-In Repair, OBD2 Diagnostics & Appliance Service'
                  : 'ซ่อมแผงวงจรส่งพัสดุ · สแกน OBD2 · ซ่อมเครื่องใช้ไฟฟ้าทั่วไป'
              }
            />
            <EditableText
              as="p"
              id={`repair.subtitle.${lang}`}
              multiline
              className="text-xs sm:text-sm text-slate-300 leading-relaxed"
              defaultValue={
                isEn
                  ? 'Free PCB inspection nationwide, on-site OBD2 scanning with PDF report (Rama 3–Yannawa–Sathorn), and direct owner-technician appliance repairs.'
                  : 'ส่งบอร์ดอินเวอร์เตอร์ทางพัสดุทั่วประเทศ (ตรวจเช็กฟรี) · นัดสแกนไฟโชว์รถ OBD2 พร้อมใบรายงาน PDF โซนพระราม 3–ยานนาวา–สาทร · ซ่อมเครื่องใช้ไฟฟ้าทั่วไป'
              }
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="repair-open-request-btn"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 bg-amber-500 rounded-lg hover:bg-amber-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Wrench className="w-4 h-4" aria-hidden="true" />
              <span>
                {isEn ? 'Request Repair & Free Estimate' : 'แจ้งซ่อม & ส่งอาการประเมินราคาฟรี'}
              </span>
            </button>

            <button
              type="button"
              data-testid="repair-open-tracking-btn"
              onClick={() => onOpenCustomerTracking()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-sky-600 border border-sky-700 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <SearchCheck className="w-4 h-4 text-white" aria-hidden="true" />
              <span>{isEn ? 'Track Repair Status' : 'เช็กสถานะงานซ่อมด้วยเบอร์โทร'}</span>
            </button>
          </div>
        </div>

        {/* 3 Core Services Highlight Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-amber-800 font-bold text-xs">
              <Cpu className="w-4 h-4 shrink-0" aria-hidden="true" />
              <EditableText id="repair.card1.tag" defaultValue="บริการหลักที่ 1 · ส่งพัสดุทั่วประเทศ" />
            </div>
            <EditableText
              as="h3"
              id="repair.card1.title"
              className="font-display text-sm font-bold text-navy-900"
              defaultValue="ซ่อมแผงวงจร / บอร์ดอินเวอร์เตอร์ (ตรวจเช็กฟรี)"
            />
            <EditableText
              as="p"
              id="repair.card1.desc"
              multiline
              className="text-xs text-slate-600 leading-relaxed"
              defaultValue="บอร์ดแอร์ เครื่องซักผ้า ตู้เย็น เพาเวอร์ซัพพลาย ช่างเจ้าของไล่วงจรซ่อมเอง ส่งคลิปเทสต์โหลดจริงให้ดูก่อนโอน"
            />
          </div>

          <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-sky-800 font-bold text-xs">
              <Car className="w-4 h-4 shrink-0" aria-hidden="true" />
              <EditableText id="repair.card2.tag" defaultValue="บริการหลักที่ 2 · โซนพระราม 3–ยานนาวา–สาทร" />
            </div>
            <EditableText
              as="h3"
              id="repair.card2.title"
              className="font-display text-sm font-bold text-navy-900"
              defaultValue="สแกนไฟโชว์รถ OBD2 + ออกใบรายงาน PDF"
            />
            <EditableText
              as="p"
              id="repair.card2.desc"
              multiline
              className="text-xs text-slate-600 leading-relaxed"
              defaultValue="ตรวจอ่านโค้ดไฟโชว์หน้าปัด วิเคราะห์ค่าจริงจากเซ็นเซอร์ พร้อมส่งใบรายงาน PDF ละเอียดให้เก็บไว้เปรียบเทียบก่อนเข้าอู่"
            />
            <a
              href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center text-xs font-bold text-sky-700 hover:text-sky-900"
            >
              นัดคิวสแกน OBD2 ทาง LINE →
            </a>
          </div>

          <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-blue-800 font-bold text-xs">
              <PlugZap className="w-4 h-4 shrink-0" aria-hidden="true" />
              <EditableText id="repair.card3.tag" defaultValue="บริการหลักที่ 3 · ซ่อมตรงจุดไม่เลี้ยงไข้" />
            </div>
            <EditableText
              as="h3"
              id="repair.card3.title"
              className="font-display text-sm font-bold text-navy-900"
              defaultValue="ซ่อมเครื่องใช้ไฟฟ้าทั่วไป"
            />
            <EditableText
              as="p"
              id="repair.card3.desc"
              multiline
              className="text-xs text-slate-600 leading-relaxed"
              defaultValue="ซ่อมเครื่องใช้ไฟฟ้าในบ้านและอุปกรณ์ช่าง ตรวจเช็กอาการจริง แจ้งราคาก่อนซ่อมทุกครั้ง คุยตรงกับช่างเจ้าของร้าน"
            />
          </div>
        </div>

        {/* 4 Clear Process Steps */}
        <div
          data-testid="electronics-repair-steps"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {REPAIR_STEPS.map((item, index) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="bg-slate-100 border border-slate-300 rounded-xl p-3 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-blue-800">
                      STEP {item.step}
                    </span>
                    <Icon className="w-4 h-4 text-navy-900" aria-hidden="true" />
                  </div>
                  <EditableText
                    as="h3"
                    id={`repair.step.${item.step}.title.${lang}`}
                    className="font-display text-sm font-bold text-navy-900 leading-snug"
                    defaultValue={isEn ? item.titleEn : content.repairSteps[index]}
                  />
                  <EditableText
                    as="p"
                    id={`repair.step.${item.step}.desc.${lang}`}
                    multiline
                    className="hidden sm:block text-xs text-slate-600 leading-relaxed"
                    defaultValue={isEn ? item.descEn : item.descTh}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-slate-100 border border-slate-300 rounded-xl p-5 space-y-4">
          <div>
            <p className="text-xs font-semibold text-navy-900">
              ตารางราคาประเมินเบื้องต้น
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              ตรวจเช็กฟรีเมื่อตกลงซ่อม · ราคาจริงขึ้นอยู่กับความเสียหายและอะไหล่
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-4">ประเภทงาน</th>
                  <th className="py-2">ราคาเริ่มต้น</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {content.repairPrices.map((row, index) => (
                  <tr key={`${row.label}-${index}`} className="border-b border-slate-100 last:border-0">
                    <td className="py-2.5 pr-4">{row.label}</td>
                    <td className="py-2.5 font-mono font-semibold text-navy-900">{row.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-[11px] text-slate-600">
            {SUPPORTED_REPAIR_TYPES.map((label) => (
              <li key={label}>{label}</li>
            ))}
          </ul>
          <div className="rounded-xl border border-blue-200 bg-blue-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-700 space-y-0.5">
              <EditableText
                as="p"
                id="repair.address.heading"
                className="font-bold text-navy-900"
                defaultValue="ที่อยู่รับพัสดุส่งซ่อมบอร์ด (กรุณาเขียนรหัส REP-XXXX แนบในกล่อง)"
              />
              <EditableText
                as="p"
                id="repair.address.value"
                multiline
                className="whitespace-pre-line leading-relaxed"
                defaultValue={effectiveAddress}
              />
            </div>
            <button
              type="button"
              onClick={() => void handleCopyShopAddress()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 shrink-0 cursor-pointer"
            >
              {copiedShopAddr ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedShopAddr ? 'คัดลอกที่อยู่แล้ว' : 'คัดลอกที่อยู่ส่งพัสดุ'}</span>
            </button>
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
