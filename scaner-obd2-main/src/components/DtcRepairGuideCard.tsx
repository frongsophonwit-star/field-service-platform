import { useEffect, useState } from 'react';
import { Check, Crown, Lock, Maximize2, Wrench, X } from 'lucide-react';
import { DtcDefinition, SystemCategory } from '../types/diagnostic';
import { suggestRelatedParts } from '../data/dtcDatabase';
import repairThrottleTpsImg from '../assets/images/repair_throttle_tps_1796219603078.jpg';
import repairFuelInjectorImg from '../assets/images/repair_fuel_injector_1796219604183.jpg';
import repairCkpIgnitionImg from '../assets/images/repair_ckp_ignition_1796219605097.jpg';
import repairO2CoolantImg from '../assets/images/repair_o2_coolant_1796219605054.jpg';
import repairEcuBatteryImg from '../assets/images/repair_ecu_battery_1796219606281.jpg';
import repairAbsWheelImg from '../assets/images/repair_abs_wheel_1796219606373.jpg';

interface VisualRepairProfile {
  imageSrc: string;
  imageAlt: string;
  caption: string;
  locationTh: string;
  toolsTh: string;
  specRangeTh: string;
  estimatedTimeTh: string;
  difficultyTh: string;
}

const REPAIR_VISUAL_BY_SYSTEM: Record<SystemCategory, VisualRepairProfile> = {
  'เซ็นเซอร์ลิ้นเร่งและอากาศ': {
    imageSrc: repairThrottleTpsImg,
    imageAlt: 'ภาพการตรวจเช็คเรือนลิ้นเร่งและวัดแรงดันปลั๊กเซ็นเซอร์ TPS และ MAP ด้วยมัลติมิเตอร์',
    caption: 'ตัวอย่างจุดวัดไฟเลี้ยง 5V และสัญญาณเซ็นเซอร์ TPS / MAP ที่เรือนลิ้นเร่งด้วยมัลติมิเตอร์',
    locationTh: 'ชุดเรือนลิ้นเร่งใต้เบาะ / ท่อไอดีหลังหม้อกรองอากาศ',
    toolsTh: 'มัลติมิเตอร์ · สเปรย์ล้างเรือนลิ้นเร่ง · ประแจหกเหลี่ยม/ไขควง',
    specRangeTh: 'ไฟเลี้ยง 5.0V · TPS ปิดสุด 0.45–0.60V · MAP เดินเบา 28–42 kPa',
    estimatedTimeTh: '20–35 นาที',
    difficultyTh: 'ระดับกลาง'
  },
  'เชื้อเพลิงและหัวฉีด': {
    imageSrc: repairFuelInjectorImg,
    imageAlt: 'ภาพการวัดความต้านทานขดลวดหัวฉีดน้ำมันและตรวจแรงดันปั๊มเชื้อเพลิงบนโต๊ะช่าง',
    caption: 'ตัวอย่างการวัดความต้านทานขั้วหัวฉีด (9–14 Ω) และเช็คแรงดันท่อน้ำมันเชื้อเพลิง',
    locationTh: 'หัวฉีดบริเวณคอหรีดไอดี และชุดปั๊มติ๊กใต้ถังน้ำมัน',
    toolsTh: 'มัลติมิเตอร์ · เกจวัดแรงดันน้ำมัน · สเปรย์ล้างหัวฉีด/คอนแทค',
    specRangeTh: 'ขดลวดหัวฉีด 9–14 Ω · ไฟเลี้ยง +12V · แรงดันปั๊ม 280–320 kPa',
    estimatedTimeTh: '25–45 นาที',
    difficultyTh: 'ระดับกลาง'
  },
  'จุดระเบิดและเพลาข้อเหวี่ยง': {
    imageSrc: repairCkpIgnitionImg,
    imageAlt: 'ภาพการตรวจเช็คเซ็นเซอร์เพลาข้อเหวี่ยง CKP ขดลวดมัดไฟ ปลั๊กสายไฟ และคอยล์จุดระเบิด',
    caption: 'ตัวอย่างการตรวจปลั๊กมัดไฟ เซ็นเซอร์ CKP ข้างแคร้งเครื่อง และคอยล์หัวเทียน',
    locationTh: 'ฝาครอบจานไฟข้างแคร้งเครื่อง (CKP) และโครงรถเหนือฝาสูบ (คอยล์)',
    toolsTh: 'มัลติมิเตอร์ · บล็อกถอดหัวเทียน · ไฟฉายส่องปลั๊ก 6 พิน CKP',
    specRangeTh: 'ปลั๊ก CKP ไม่ละลาย · ไฟเลี้ยงคอยล์ +12V · หัวเทียนประกายไฟสีฟ้า',
    estimatedTimeTh: '30–60 นาที',
    difficultyTh: 'แนะนำช่างผู้ชำนาญ'
  },
  'อุณหภูมิและระบายความร้อน': {
    imageSrc: repairO2CoolantImg,
    imageAlt: 'ภาพการตรวจเช็คเซ็นเซอร์อุณหภูมิเครื่องยนต์ ECT/EOT บริเวณฝาสูบและสายไฟใกล้ท่อไอเสีย',
    caption: 'ตัวอย่างจุดตรวจปลั๊กเซ็นเซอร์อุณหภูมิเครื่องยนต์ (ECT/EOT) ที่ฝาสูบ/เสื้อสูบ',
    locationTh: 'ข้างเสื้อสูบ (รุ่นลม) หรือฝาสูบใกล้เทอร์โมสตัท (รุ่นหม้อน้ำ)',
    toolsTh: 'มัลติมิเตอร์ · ประแจปากตาย · น้ำยาล้างหน้าสัมผัส',
    specRangeTh: 'ความต้านทาน 25°C ≈ 2.0–2.8 kΩ · อุณหภูมิทำงานปกติ 75–102 °C',
    estimatedTimeTh: '15–30 นาที',
    difficultyTh: 'ทำเองได้ไม่ยาก'
  },
  'ไอเสียและ O2 เซ็นเซอร์': {
    imageSrc: repairO2CoolantImg,
    imageAlt: 'ภาพการตรวจเช็คเซ็นเซอร์ออกซิเจน O2 ที่คอท่อไอเสียและสายไฟด้วยประแจและไฟส่อง',
    caption: 'ตัวอย่างจุดตรวจเซ็นเซอร์ออกซิเจน (O2 Sensor) ที่คอท่อไอเสียและแนวสายไฟกันความร้อน',
    locationTh: 'คอท่อไอเสียใกล้ฝาสูบ และปลั๊กสาย O2 ใต้แฟริ่งข้างเครื่อง',
    toolsTh: 'ประแจเบอร์ 17/22 (รอท่อเย็นก่อน) · มัลติมิเตอร์',
    specRangeTh: 'สัญญาณ O2 สวิง 0.10–0.90V · ฮีตเตอร์แบบ 4 สาย ≈ 5–15 Ω',
    estimatedTimeTh: '20–35 นาที',
    difficultyTh: 'ทำเองได้ไม่ยาก'
  },
  'ระบบไฟฟ้าและกล่อง ECM': {
    imageSrc: repairEcuBatteryImg,
    imageAlt: 'ภาพกล่อง ECU แบตเตอรี่ 12V กล่องฟิวส์ และปลั๊กสแกนสีแดงที่ต่อหัวอ่าน OBD2 ใต้เบาะรถ',
    caption: 'ตัวอย่างจุดเช็คขั้วแบตเตอรี่ กล่องฟิวส์ ปลั๊กกล่อง ECU และปลั๊กสแกน DLC ใต้เบาะ',
    locationTh: 'ช่องเก็บของใต้เบาะ / ฝาข้างแบตเตอรี่และกล่องฟิวส์หลัก',
    toolsTh: 'มัลติมิเตอร์ · ไขควงแฉก · ฟิวส์สำรอง 10A/15A/25A',
    specRangeTh: 'แบตดับเครื่อง ≥ 12.4V · ขณะติดเครื่องชาร์จ 13.5–14.8V',
    estimatedTimeTh: '15–30 นาที',
    difficultyTh: 'ทำเองได้ไม่ยาก'
  },
  'ความปลอดภัยและ ABS': {
    imageSrc: repairAbsWheelImg,
    imageAlt: 'ภาพการวัดระยะห่างเซ็นเซอร์ความเร็วล้อ ABS กับจานเฟือง Tone Ring ด้วยฟีลเลอร์เกจ',
    caption: 'ตัวอย่างการวัดช่องว่างระหว่างหัวเซ็นเซอร์ ABS กับจานเฟืองล้อ (Tone Ring) ด้วยฟีลเลอร์เกจ',
    locationTh: 'บริเวณแกนล้อหน้า-หลัง ข้างจานดิสก์เบรก และชุดปั๊ม ABS ใต้แฟริ่ง',
    toolsTh: 'ฟีลเลอร์เกจ · แปรงทำความสะอาดฝุ่นผ้าเบรก · ประแจหกเหลี่ยม',
    specRangeTh: 'ช่องว่างหัวเซ็นเซอร์ ABS มาตรฐาน 0.5–1.2 มม. · จานเฟืองไม่คด',
    estimatedTimeTh: '20–40 นาที',
    difficultyTh: 'ระดับกลาง'
  },
  'สมาร์ทคีย์และระบบสื่อสาร CAN': {
    imageSrc: repairEcuBatteryImg,
    imageAlt: 'ภาพการตรวจปลั๊กกล่อง ECU แบตเตอรี่ และสายสัญญาณสื่อสาร CAN ใต้เบาะรถมอเตอร์ไซค์',
    caption: 'ตัวอย่างการตรวจปลั๊กสาย CAN-Bus, กล่อง ECU และแรงดันไฟแบตเตอรี่ที่เสถียรใต้เบาะ',
    locationTh: 'ใต้เบาะ / หลังบังลมหน้า (ชุดกล่อง SCU Smart Key และสาย CAN)',
    toolsTh: 'มัลติมิเตอร์ · ถ่านรีโมท CR2032 ใหม่ · สเปรย์ล้างหน้าสัมผัส',
    specRangeTh: 'ความต้านทานสาย CAN-H / CAN-L ≈ 60 Ω (ดับสวิตช์) · ถ่านรีโมท ≥ 3.0V',
    estimatedTimeTh: '15–30 นาที',
    difficultyTh: 'ระดับกลาง'
  }
};

function getCodeSpecificTip(dtc: DtcDefinition): string {
  const code = dtc.code.toUpperCase();
  if (code.includes('P0122') || code.includes('P0123') || code === 'BLINK-8' || code === 'YDT-15') {
    return 'หลังถอดปลั๊กหรือเปลี่ยนเซ็นเซอร์ TPS ทุกครั้ง ต้องสั่ง "รีเซ็ตตำแหน่งลิ้นเร่ง (TPS Reset)" ในแท็บทดสอบและรีเซ็ต หรือทำตามขั้นตอนรีเซ็ตแมนนวลเพื่อให้รอบเดินเบานิ่ง';
  }
  if (code.includes('P0335') || code === 'BLINK-52' || code === 'YDT-12') {
    return 'สำหรับรถสายพาน (PCX / Click / NMAX / Aerox) ให้เช็คปลั๊ก 6 พินสายไฟมัดไฟข้างเครื่องก่อนเป็นจุดแรก เพราะมักเกิดอาการขั้วหลวมหรือละลาย';
  }
  if (code.includes('P013') || code === 'BLINK-21' || code === 'YDT-24') {
    return 'รอให้ท่อไอเสียเย็นสนิทก่อนจับหรือถอดเซ็นเซอร์ O2 และห้ามฉีดสเปรย์น้ำมันหล่อลื่นเข้าหัวเซ็นเซอร์โดยตรง';
  }
  if (code.startsWith('C00') || code.includes('ABS')) {
    return 'หลังทำความสะอาดฝุ่นเหล็กที่หัวเซ็นเซอร์ ABS และตั้งช่องว่างแล้ว ให้ลองขับรถความเร็วเกิน 15 กม./ชม. เพื่อให้กล่อง ABS รีเช็คสัญญาณล้อและดับไฟเตือน';
  }
  if (code.includes('P0562') || code.includes('P0563') || code === 'YDT-46') {
    return 'แนะนำใช้ฟังก์ชัน "เทสแบตและแผ่นชาร์จ" ในแท็บทดสอบและรีเซ็ต เพื่อยืนยันว่าแผ่นชาร์จไม่ปล่อยไฟเกิน 15V ก่อนเปลี่ยนแบตเตอรี่ใหม่';
  }
  return 'เมื่อตรวจซ่อมสายไฟหรือเปลี่ยนอะไหล่เสร็จแล้ว ให้บิดสวิตช์กุญแจ ON (ดับเครื่อง) กดปุ่ม "ลบโค้ดและรีเซ็ต" ในแอป จากนั้นปิดกุญแจ 10 วินาทีแล้วสตาร์ททดสอบซ้ำ';
}

interface DtcRepairGuideCardProps {
  dtc: DtcDefinition;
  compact?: boolean;
  isPro?: boolean;
  onRequestUpgrade?: (featureLabel: string) => void;
}

export function DtcRepairGuideCard({
  dtc,
  compact = false,
  isPro = true,
  onRequestUpgrade
}: DtcRepairGuideCardProps) {
  const profile = REPAIR_VISUAL_BY_SYSTEM[dtc.system] ?? REPAIR_VISUAL_BY_SYSTEM['ระบบไฟฟ้าและกล่อง ECM'];
  const [checkedSteps, setCheckedSteps] = useState<number[]>([]);
  const [imgFailed, setImgFailed] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  // Reset checklist and image state whenever user selects a different fault code
  useEffect(() => {
    setCheckedSteps([]);
    setImgFailed(false);
  }, [dtc.code]);

  const fullSteps = [
    ...dtc.repairSteps,
    'บิดสวิตช์กุญแจ ON (ดับเครื่องยนต์) แล้วกดปุ่ม "ลบโค้ดและรีเซ็ต" เพื่อดับไฟรูปเครื่องยนต์ (MIL) จากนั้นสแกนซ้ำเพื่อยืนยันว่า 0 โค้ด'
  ];

  const toggleStep = (index: number) => {
    setCheckedSteps((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  const progressCount = checkedSteps.length;
  const codeTip = getCodeSpecificTip(dtc);
  const relatedParts = suggestRelatedParts(dtc);

  if (!isPro) {
    return (
      <div className="space-y-4">
        <div
          className={`grid grid-cols-1 ${
            compact ? 'md:grid-cols-12' : 'lg:grid-cols-12'
          } gap-4 items-stretch`}
        >
          {/* Blurred preview of real workshop repair photo with Pro unlock CTA */}
          <div
            className={`${
              compact ? 'md:col-span-5' : 'lg:col-span-5'
            } relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[190px] flex flex-col justify-center`}
          >
            {!imgFailed && (
              <img
                src={profile.imageSrc}
                alt={profile.imageAlt}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover min-h-[190px] max-h-[240px] blur-sm scale-105 opacity-45"
              />
            )}
            <div className="absolute inset-0 bg-slate-950/65 p-4 flex flex-col items-center justify-center text-center gap-2">
              <Lock className="w-5 h-5 text-amber-400" />
              <div className="text-xs font-semibold text-white">
                ภาพจุดตรวจซ่อมจริงสำหรับรหัส {dtc.code}
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed max-w-xs">
                สมัคร MotoDiag Pro เพื่อดูภาพตำแหน่งจริง ค่ามาตรฐานมัลติมิเตอร์ และเช็กลิสต์ซ่อมทีละขั้น
              </p>
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.(`ภาพจุดตรวจซ่อมจริงและคู่มือแก้ไขรหัส ${dtc.code}`)
                }
                className="mt-1 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                สมัครสมาชิก Pro เพื่อปลดล็อก
              </button>
            </div>
          </div>

          {/* Basic Free Location Preview + Locked Specs */}
          <div
            className={`${
              compact ? 'md:col-span-7' : 'lg:col-span-7'
            } rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-4 flex flex-col justify-between gap-3`}
          >
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  ข้อมูลพื้นฐานรหัส {dtc.code}
                </span>
                <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                  {profile.estimatedTimeTh} · {profile.difficultyTh}
                </span>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ตำแหน่งชิ้นส่วนเบื้องต้น (ดูฟรี)
                </div>
                <div className="text-slate-900 dark:text-slate-100 font-medium mt-0.5 leading-snug">
                  {profile.locationTh}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>ค่ามาตรฐานมัลติมิเตอร์ · คำแนะนำช่างเฉพาะรหัส · ขั้นตอนซ่อม {fullSteps.length} ข้อ</span>
                </div>
                <p className="text-[11.5px] leading-relaxed">
                  ขั้นตอนที่ 1 (ตัวอย่าง): {fullSteps[0]}
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.(`คู่มือซ่อมพร้อมรูปภาพและค่ามาตรฐานรหัส ${dtc.code}`)
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                ปลดล็อกวิธีแก้ไขครบทั้ง {fullSteps.length} ขั้นตอน
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Visual Repair Photo + Practical Workshop Specs */}
      <div
        className={`grid grid-cols-1 ${
          compact ? 'md:grid-cols-12' : 'lg:grid-cols-12'
        } gap-4 items-stretch`}
      >
        {/* High-res Workshop Repair Photo with scrim caption & zoom */}
        <div
          className={`${
            compact ? 'md:col-span-5' : 'lg:col-span-5'
          } relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[190px] flex flex-col`}
        >
          {!imgFailed ? (
            <>
              <img
                src={profile.imageSrc}
                alt={profile.imageAlt}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover min-h-[190px] max-h-[260px]"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/50 to-transparent p-3 pt-8 flex items-end justify-between gap-2">
                <p className="text-[11px] text-slate-100 leading-snug">{profile.caption}</p>
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label="ขยายดูภาพประกอบการซ่อมขนาดใหญ่"
                  className="p-1.5 rounded-md bg-black/60 hover:bg-black/80 text-white border border-white/20 shrink-0 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-5 text-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-200">
              <Wrench className="w-7 h-7 text-amber-400 mb-2" />
              <div className="text-xs font-semibold">{dtc.system}</div>
              <div className="text-[11px] text-slate-400 mt-1">{profile.locationTh}</div>
            </div>
          )}
        </div>

        {/* Plain-language Repair Info Matrix */}
        <div
          className={`${
            compact ? 'md:col-span-7' : 'lg:col-span-7'
          } rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-4 flex flex-col justify-between gap-3`}
        >
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                ข้อมูลตำแหน่งและค่ามาตรฐานสำหรับซ่อมรหัส {dtc.code}
              </span>
              <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                {profile.estimatedTimeTh} · {profile.difficultyTh}
              </span>
            </div>

            <div className="space-y-2">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ตำแหน่งชิ้นส่วนบนตัวรถ
                </div>
                <div className="text-slate-900 dark:text-slate-100 font-medium mt-0.5 leading-snug">
                  {profile.locationTh}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  อุปกรณ์และเครื่องมือที่ต้องเตรียม
                </div>
                <div className="text-slate-800 dark:text-slate-200 mt-0.5 leading-snug">
                  {profile.toolsTh}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  ค่ามาตรฐานที่ใช้วัดตรวจสอบ
                </div>
                <div className="font-mono text-[11.5px] text-emerald-700 dark:text-emerald-400 mt-0.5 leading-snug">
                  {profile.specRangeTh}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 text-[11.5px] text-amber-800 dark:text-amber-200 leading-relaxed">
            <strong>คำแนะนำช่าง:</strong> {codeTip}
          </div>
        </div>
      </div>

      {/* Interactive Step-by-Step Repair Checklist */}
      <div className="space-y-2.5">
        {relatedParts.length > 0 && (
          <div className="p-3 rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/30">
            <p className="text-xs font-semibold text-sky-900 dark:text-sky-200">
              อะไหล่ที่เกี่ยวข้องจากฐานความรู้มาตรฐาน
            </p>
            <p className="mt-1 text-xs text-sky-800 dark:text-sky-300">
              {relatedParts.join(' · ')}
            </p>
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            วิธีทำการตรวจเช็คและแก้ไขทีละขั้นตอน (แตะเพื่อติ๊กถูกเมื่อทำเสร็จ)
          </h4>
          <span className="font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            ทำแล้ว {progressCount} / {fullSteps.length} ขั้นตอน
          </span>
        </div>

        <ol className="space-y-2">
          {fullSteps.map((step, idx) => {
            const done = checkedSteps.includes(idx);
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => toggleStep(idx)}
                  className={`w-full text-left flex items-start gap-3 p-3 rounded-md border transition-colors cursor-pointer ${
                    done
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-600 dark:text-slate-400'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D131A] hover:border-amber-500/50 text-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center text-[11px] font-mono font-semibold shrink-0 mt-0.5 border transition-colors ${
                      done
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                  </span>
                  <span className={`text-sm leading-relaxed ${done ? 'line-through opacity-75' : ''}`}>
                    {step}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Full-Size Photo Inspection Modal */}
      {zoomOpen && !imgFailed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`ภาพประกอบการแก้ไขโค้ด ${dtc.code}`}
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-lg overflow-hidden border border-slate-700 bg-[#0E141C]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-100 truncate">
                  ภาพจุดตรวจเช็คสำหรับรหัส {dtc.code} — {dtc.titleTh}
                </div>
                <div className="text-xs text-slate-400 truncate">{profile.locationTh}</div>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="ปิดภาพขยาย"
                className="p-1.5 rounded-md border border-slate-700 text-slate-300 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={profile.imageSrc}
              alt={profile.imageAlt}
              referrerPolicy="no-referrer"
              className="w-full h-auto max-h-[75vh] object-contain bg-black"
            />
            <div className="px-4 py-3 text-xs text-slate-300 bg-[#0B0F14] flex flex-wrap items-center justify-between gap-2">
              <span>{profile.caption}</span>
              <span className="font-mono text-emerald-400">{profile.specRangeTh}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
