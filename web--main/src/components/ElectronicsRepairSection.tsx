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

interface ElectronicsRepairSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  onOpenCustomerTracking: (phone?: string) => void;
  onSubmitRepairRequest: (
    draft: CustomerRepairRequestDraft
  ) => Promise<{ ok: boolean; createdJob?: RepairJob; error?: string }>;
}

const REPAIR_STEPS = [
  {
    step: '01',
    icon: Camera,
    titleTh: 'กรอกอาการเสีย & แนบรูปบอร์ดในเว็บ (ประเมินราคาฟรี)',
    titleEn: 'Submit Symptoms & Board Photos In-App (Free Estimate)',
    descTh:
      'ระบุรุ่นเครื่อง อาการเสีย และแนบรูปบอร์ด 1–7 รูปในหน้าเว็บ รับรหัสใบแจ้งซ่อม (REP-XXXX) ทันทีเพื่อรอช่างแจ้งราคา',
    descEn:
      'Enter device model, fault details, and attach 1–7 PCB photos directly on the site to receive an instant REP-XXXX ticket.',
  },
  {
    step: '02',
    icon: Package,
    titleTh: 'แพ็กส่งพัสดุมาซ่อม & กรอกเลขพัสดุขาเข้าในหน้าเช็กสถานะ',
    titleEn: 'Ship Parcel & Submit Inbound Tracking in Portal',
    descTh:
      'เมื่อเห็นราคาประเมินและที่อยู่จัดส่งในหน้าเช็กสถานะ กดตกลงส่งซ่อมแล้วกรอกเลขพัสดุขาเข้า (รองรับทุกขนส่งทั่วประเทศ)',
    descEn:
      'Review the quoted estimate and shop address in the tracking portal, confirm repair, and enter your inbound parcel tracking number.',
  },
  {
    step: '03',
    icon: Video,
    titleTh: 'ช่างตรวจเช็ก/ซ่อม พร้อมอัปโหลดคลิป/รูปเทสต์และแจ้งยอดซ่อมในระบบ',
    titleEn: 'Bench Repair, Test Proof & Final Billing In-System',
    descTh:
      'ตรวจซ่อมระดับวงจรด้วยอะไหล่เกรดอุตสาหกรรม ทดสอบโหลดจริงบนโต๊ะช่าง พร้อมแนบคลิป/รูปทดสอบให้ตรวจสอบก่อนโอน',
    descEn:
      'Component-level repair tested under real load with video/photo verification uploaded to your tracking card before payment.',
  },
  {
    step: '04',
    icon: QrCode,
    titleTh: 'สแกนจ่าย QR PromptPay + แนบสลิปในเว็บ และรับเลขพัสดุส่งกลับ',
    titleEn: 'Scan PromptPay QR, Upload Slip & Get Return Tracking',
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
  onOpenCustomerTracking,
  onSubmitRepairRequest,
}: ElectronicsRepairSectionProps) {
  const isEn = lang === 'en';
  const [requestModalOpen, setRequestModalOpen] = useState(false);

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
              onClick={() => setRequestModalOpen(true)}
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
          {REPAIR_STEPS.map((item) => {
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
                    {isEn ? item.titleEn : item.titleTh}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isEn ? item.descEn : item.descTh}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Supported Hardware Summary Strip */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-navy-900 mb-2">
              {isEn ? 'Common Supported Boards & Devices' : 'รายการอุปกรณ์และบอร์ดที่รับตรวจซ่อมบ่อย'}
            </p>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-xs text-slate-700">
              {SUPPORTED_REPAIR_TYPES.map((label) => (
                <li key={label} className="flex items-center gap-2">
                  <span className="text-blue-700 font-bold" aria-hidden="true">
                    ·
                  </span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="md:text-right shrink-0">
            <p className="text-[11px] font-medium text-slate-500">
              {isEn ? 'Diagnostic & Repair Fee' : 'ค่าบริการตรวจซ่อมเริ่มต้น'}
            </p>
            <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
              ฿500 – 1,500
            </p>
            <p className="text-[11px] text-slate-500">
              {isEn ? 'Quoted clearly before repair' : 'แจ้งราคาก่อนซ่อมทุกงาน ไม่ซ่อมไม่คิดค่าแรง'}
            </p>
          </div>
        </div>
      </div>

      {requestModalOpen && (
        <MailInRepairModal
          lang={lang}
          onClose={() => setRequestModalOpen(false)}
          onSubmitRepairRequest={onSubmitRepairRequest}
          onOpenCustomerTracking={onOpenCustomerTracking}
        />
      )}
    </section>
  );
}
