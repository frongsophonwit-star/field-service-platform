import { useState } from 'react';
import {
  Camera,
  Cpu,
  Package,
  QrCode,
  SearchCheck,
  Video,
  Wrench,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { PortfolioLang } from '../data/portfolioI18n';
import { CustomerRepairRequestDraft, RepairJob } from '../utils/commerceHubLogic';
import { MailInRepairModal } from './MailInRepairModal';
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
  'บอร์ดแอร์ Inverter (คอยล์เย็น / คอยล์ร้อน)',
  'บอร์ดควบคุมเครื่องซักผ้า / ตู้เย็น / ไมโครเวฟ',
  'เพาเวอร์ซัพพลายสวิตชิ่ง / อินเวอร์เตอร์ / เครื่องชาร์จ',
  'ชุดไฟควบคุมอุปกรณ์ช่างและบอร์ดอิเล็กทรอนิกส์ทั่วไป',
];

export function ElectronicsRepairSection({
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
  const modalOpen = requestModalOpen ?? internalRequestModalOpen;
  const setModalOpen = onRequestModalOpenChange ?? setInternalRequestModalOpen;

  return (
    <section
      id="electronics-repair"
      data-testid="electronics-repair-section"
      aria-label={isEn ? 'Mail-in Electronics & PCB Repair Service' : 'บริการรับซ่อมเครื่องใช้ไฟฟ้าและบอร์ดอิเล็กทรอนิกส์'}
      className="bg-white border-b border-slate-200 py-14 sm:py-16"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800">
              <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isEn
                  ? 'Mail-In Electronics & PCB Repair · Nationwide'
                  : 'บริการส่งซ่อมพัสดุทั่วประเทศ · แจ้งซ่อมและติดตามจบในเว็บ'}
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-navy-900 mt-1.5">
              {isEn
                ? 'Appliance & Electronics Board Repair'
                : 'บริการรับซ่อมเครื่องใช้ไฟฟ้า & บอร์ดอิเล็กทรอนิกส์'}
            </h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed">
              {isEn
                ? 'Send faulty inverter air-con PCBs, washer boards, switching power supplies, or technician gear by parcel from anywhere in Thailand.'
                : 'รับตรวจซ่อมระดับวงจร (Component-Level) ส่งซ่อมทางพัสดุได้ทั่วประเทศ แจ้งอาการ แนบรูป เช็กราคา และชำระเงินครบจบในระบบ'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-testid="repair-open-request-btn"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <Wrench className="w-4 h-4" aria-hidden="true" />
              <span>
                {isEn ? 'Request Repair & Free Estimate' : 'แจ้งซ่อม & ส่งอาการประเมินราคา'}
              </span>
            </button>

            <button
              type="button"
              data-testid="repair-open-tracking-btn"
              onClick={() => onOpenCustomerTracking()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-navy-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <SearchCheck className="w-4 h-4 text-blue-800" aria-hidden="true" />
              <span>{isEn ? 'Track Repair Status' : 'เช็กสถานะงานซ่อมพัสดุ'}</span>
            </button>
          </div>
        </div>

        {/* 4 Clear Process Steps */}
        <div
          data-testid="electronics-repair-steps"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {REPAIR_STEPS.map((item, index) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="bg-slate-50/70 border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-blue-800">
                      STEP {item.step}
                    </span>
                    <Icon className="w-4 h-4 text-navy-900" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-sm font-bold text-navy-900 leading-snug">
                    {isEn ? item.titleEn : content.repairSteps[index]}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isEn ? item.descEn : item.descTh}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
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
        </div>
      </div>

      {modalOpen && (
        <MailInRepairModal
          lang={lang}
          repairShopAddress={repairShopAddress}
          onClose={() => setModalOpen(false)}
          onSubmitRepairRequest={onSubmitRepairRequest}
          onOpenCustomerTracking={onOpenCustomerTracking}
        />
      )}
    </section>
  );
}
