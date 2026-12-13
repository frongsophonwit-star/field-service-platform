import { Car, Cpu, PlugZap, SearchCheck, ShieldCheck, ShoppingBag, Wrench } from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { HERO_I18N, PortfolioLang } from '../data/portfolioI18n';
import { EditableImage } from './EditableImage';
import { EditableText } from './EditableText';

interface HeroSectionProps {
  profile: ProfileData;
  lang: PortfolioLang;
  onExploreCatalog: () => void;
  onScrollToRoadmap: () => void;
  onOpenRepairRequest?: () => void;
  onOpenCustomerTracking?: () => void;
}

export function HeroSection({
  profile,
  lang,
  onExploreCatalog,
  onScrollToRoadmap,
  onOpenRepairRequest,
  onOpenCustomerTracking,
}: HeroSectionProps) {
  const isEn = lang === 'en';
  const t = HERO_I18N[lang];

  const handleRepairClick = () => {
    if (onOpenRepairRequest) {
      onOpenRepairRequest();
      return;
    }
    document
      .getElementById('electronics-repair')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section
      id="top"
      data-testid="landing-hero-section"
      className="bg-white border-b border-slate-200"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Typographic Hierarchy */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 mb-4">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
              <EditableText
                id={`hero.badge.${lang}`}
                defaultValue={
                  isEn
                    ? 'Owner-Operated Workshop · Talk Directly to the Technician Who Repairs Your Unit'
                    : 'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง'
                }
              />
            </div>

            <EditableText
              as="h1"
              id={`hero.title.${lang}`}
              multiline
              className="font-display text-2xl sm:text-4xl lg:text-[40px] font-bold text-navy-900 tracking-tight leading-[1.2] text-balance"
              defaultValue={
                isEn
                  ? 'Inverter PCB Mail-In Repair, OBD2 Diagnostics & General Appliance Service'
                  : 'ซ่อมแผงวงจรอินเวอร์เตอร์ สแกนไฟโชว์รถ OBD2 และซ่อมเครื่องใช้ไฟฟ้าทั่วไป'
              }
            />

            <EditableText
              as="p"
              id={`hero.subtitle.${lang}`}
              multiline
              className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl"
              defaultValue={
                isEn
                  ? 'Every board, car diagnostic, and appliance is inspected and repaired personally by the owner-technician — free mail-in PCB inspection nationwide, on-site OBD2 PDF report (Rama 3–Yannawa–Sathorn), and reliable appliance repair.'
                  : 'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง ไม่ผ่านนายหน้า พร้อมส่งคลิปเทสต์งานจริงก่อนโอนและเช็กสถานะด้วยเบอร์โทร 10 หลักได้ตลอด 24 ชม.'
              }
            />

            {/* 3 Core Revenue Services */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleRepairClick}
                className="text-left rounded-xl border border-amber-300 bg-amber-50/70 hover:bg-amber-50 p-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                  <Cpu className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.svc1.title.${lang}`}
                    defaultValue={isEn ? '1. Mail-In PCB Repair' : '1. ซ่อมบอร์ดส่งพัสดุ'}
                  />
                </div>
                <EditableText
                  as="p"
                  id={`hero.svc1.desc.${lang}`}
                  className="mt-1 text-[11px] text-slate-700 leading-snug"
                  defaultValue={
                    isEn
                      ? 'Inverter boards nationwide (free inspection)'
                      : 'แผงวงจร/บอร์ดอินเวอร์เตอร์ ส่งพัสดุทั่วประเทศ (ตรวจเช็กฟรี)'
                  }
                />
              </button>

              <a
                href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-left rounded-xl border border-sky-300 bg-sky-50/70 hover:bg-sky-50 p-3 transition-colors"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950">
                  <Car className="w-4 h-4 text-sky-700 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.svc2.title.${lang}`}
                    defaultValue={isEn ? '2. OBD2 Car Scan' : '2. สแกนไฟโชว์รถ OBD2'}
                  />
                </div>
                <EditableText
                  as="p"
                  id={`hero.svc2.desc.${lang}`}
                  className="mt-1 text-[11px] text-slate-700 leading-snug"
                  defaultValue={
                    isEn
                      ? 'Read/clear codes + PDF report (Rama 3–Yannawa–Sathorn)'
                      : 'อ่าน-ลบโค้ด + ออกใบรายงาน PDF โซนพระราม 3–ยานนาวา–สาทร'
                  }
                />
              </a>

              <button
                type="button"
                onClick={handleRepairClick}
                className="text-left rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 p-3 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                  <PlugZap className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                  <EditableText
                    id={`hero.svc3.title.${lang}`}
                    defaultValue={isEn ? '3. General Appliances' : '3. เครื่องใช้ไฟฟ้าทั่วไป'}
                  />
                </div>
                <EditableText
                  as="p"
                  id={`hero.svc3.desc.${lang}`}
                  className="mt-1 text-[11px] text-slate-700 leading-snug"
                  defaultValue={
                    isEn
                      ? 'AC, fridge, washing machine, microwave & PSU'
                      : 'ซ่อมแอร์ ตู้เย็น เครื่องซักผ้า ไมโครเวฟ และเพาเวอร์ซัพพลาย'
                  }
                />
              </button>
            </div>

            {/* Main Action Buttons */}
            <div className="mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
              <button
                type="button"
                data-testid="hero-open-repair-cta"
                onClick={handleRepairClick}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-slate-950 bg-amber-500 rounded-xl hover:bg-amber-400 transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
              >
                <Wrench className="w-4 h-4 shrink-0" aria-hidden="true" />
                <EditableText
                  id={`hero.cta.repair.${lang}`}
                  defaultValue={
                    isEn ? 'Mail-In PCB Repair (Free Check)' : 'ส่งซ่อมบอร์ด / ขอประเมินราคาฟรี'
                  }
                />
              </button>

              <button
                type="button"
                data-testid="hero-open-store-cta"
                onClick={onExploreCatalog}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-navy-900 rounded-xl hover:bg-navy-800 transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                <EditableText
                  id={`hero.cta.store.${lang}`}
                  defaultValue={
                    isEn ? 'Spare Parts & Tools' : 'ดูอะไหล่ & เครื่องมือพร้อมส่ง'
                  }
                />
              </button>

              <button
                type="button"
                data-testid="hero-roadmap-cta"
                onClick={onOpenCustomerTracking ?? onScrollToRoadmap}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-navy-900 bg-slate-100 border border-slate-300 rounded-xl hover:bg-slate-200 transition-colors duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <SearchCheck className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                <EditableText
                  id={`hero.cta.track.${lang}`}
                  defaultValue={
                    isEn ? 'Track Repair / Order' : 'เช็กสถานะด้วยเบอร์โทร'
                  }
                />
              </button>
            </div>
          </div>

          {/* Right Visual Frame */}
          <div className="lg:col-span-5">
            <figure className="relative w-full h-52 sm:h-64 lg:h-72 rounded-2xl overflow-hidden bg-slate-900 border border-slate-300 shadow-sm">
              <EditableImage
                id="hero.mainImage"
                defaultSrc={profile.heroImageUrl || ''}
                alt={t.photoCaption}
                className="w-full h-full object-cover object-center"
                containerClassName="relative w-full h-full"
                fallback={
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-navy-900 to-navy-800 text-slate-200">
                    <Wrench className="w-8 h-8 text-blue-300 mb-3" aria-hidden="true" />
                    <p className="font-display font-semibold text-base">
                      โสภณวิชญ์ เซอร์วิส · พระราม 3–ยานนาวา–สาทร
                    </p>
                    <p className="text-xs text-slate-300 mt-1">
                      {isEn
                        ? 'PCB Mail-In Repair · OBD2 PDF Diagnostics · Appliances'
                        : 'ซ่อมบอร์ดส่งพัสดุ · สแกน OBD2 + PDF · ซ่อมเครื่องใช้ไฟฟ้า'}
                    </p>
                  </div>
                }
              />

              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-950/90 via-navy-950/55 to-transparent px-5 pt-10 pb-4 text-white">
                <EditableText
                  as="p"
                  id={`hero.caption.${lang}`}
                  className="text-xs font-medium text-slate-100"
                  defaultValue={
                    isEn
                      ? 'Owner-technician workbench: tested under real load with video proof before payment'
                      : 'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง · โทร. 080-384-8064'
                  }
                />
              </figcaption>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
