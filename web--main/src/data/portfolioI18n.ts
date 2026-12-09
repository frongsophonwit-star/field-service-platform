import { CaseCategory } from './portfolioData';
import { SOLUTION_HERO_CONFIG } from '../utils/commerceEngine';

export type PortfolioLang = 'th' | 'en';

export const HEADER_I18N: Record<
  PortfolioLang,
  {
    brandName: string;
    navAria: string;
    navLinks: { href: string; label: string }[];
    cta: string;
    openMenu: string;
    closeMenu: string;
  }
> = {
  th: {
    brandName: 'โสภณวิชญ์ สุขสวัสดิ์',
    navAria: 'เมนูหลัก',
    navLinks: [
      { href: '#skills', label: 'ทักษะ 5 ระบบ' },
      { href: '#certifications', label: 'ใบอนุญาต' },
      { href: '#case-studies', label: 'ผลงานหน้างาน' },
      { href: '#experience', label: 'ประสบการณ์' },
    ],
    cta: 'ติดต่อ / จ้างงาน',
    openMenu: 'เปิดเมนูนำทาง',
    closeMenu: 'ปิดเมนูนำทาง',
  },
  en: {
    brandName: 'Sophonwit Suksawat',
    navAria: 'Main Navigation',
    navLinks: [
      { href: '#skills', label: '5 Core Systems' },
      { href: '#certifications', label: 'Licenses' },
      { href: '#case-studies', label: 'Case Studies' },
      { href: '#experience', label: 'Experience' },
    ],
    cta: 'Contact / Hire',
    openMenu: 'Open navigation menu',
    closeMenu: 'Close navigation menu',
  },
};

export const HERO_I18N: Record<
  PortfolioLang,
  {
    kicker: string;
    fullName: string;
    roles: string[];
    pitch: string;
    ctaCases: string;
    ctaContact: string;
    ctaResume: string;
    photoCaption: string;
    statsLabel: string;
    statExpTitle: string;
    statExpUnit: string;
    statExpSub: string;
    statSysTitle: string;
    statSysUnit: string;
    statSysSub: string;
    statCertTitle: string;
    statCertUnit: string;
    statCertSub: string;
    statRepairsTitle: string;
    statRepairsUnit: string;
    statRepairsSub: string;
    statPmTitle: string;
    statPmUnit: string;
    statPmSub: string;
  }
> = {
  th: {
    kicker: SOLUTION_HERO_CONFIG.subHeadline,
    fullName: 'นาย โสภณวิชญ์ สุขสวัสดิ์',
    roles: [
      'งานช่างระบบอาคาร & ซ่อมอิเล็กทรอนิกส์',
      'พัฒนาเว็บแอป / ระบบหลังบ้าน',
      'โชว์รูมรถมือ 2 & คลังอะไหล่แบ่งปัน',
    ],
    pitch:
      'ให้บริการครบวงจรทั้งงานช่างระบบอาคารและซ่อมอิเล็กทรอนิกส์ พัฒนาเว็บแอปและระบบหลังบ้านสำหรับธุรกิจ รวมถึงโชว์รูมรถมอเตอร์ไซค์มือ 2 และคลังอะไหล่คัดสภาพ พร้อมให้คำปรึกษาและส่งมอบงานจริงอย่างมืออาชีพ',
    ctaCases: SOLUTION_HERO_CONFIG.primaryCta,
    ctaContact: SOLUTION_HERO_CONFIG.secondaryCta,
    ctaResume: SOLUTION_HERO_CONFIG.resumeLabel,
    photoCaption: 'ตรวจเช็คตู้ MDB และระบบอาคารตามมาตรฐาน PM / CM',
    statsLabel: 'ข้อมูลสรุปคุณสมบัติ',
    statExpTitle: 'ประสบการณ์',
    statExpUnit: 'ปี',
    statExpSub: 'ดูแลระบบอาคาร (PM/CM), งานซ่อม และพัฒนาระบบจริง',
    statSysTitle: 'ระบบที่ดูแล',
    statSysUnit: 'ระบบหลัก',
    statSysSub: 'MEP & Civil พร้อมใบอนุญาต/อบรม',
    statCertTitle: 'ใบอนุญาต / อบรม',
    statCertUnit: 'รายการ',
    statCertSub: 'ใบอนุญาตช่างไฟฟ้าฯ · อบรมความปลอดภัย',
    statRepairsTitle: 'งานซ่อมปิดสำเร็จ',
    statRepairsUnit: 'งาน',
    statRepairsSub: 'แก้ไขหน้างานจริง (Corrective Maintenance)',
    statPmTitle: 'งาน PM ประจำรอบ',
    statPmUnit: 'รอบ',
    statPmSub: 'ตรวจเช็กบำรุงรักษาเชิงป้องกันตามแผน',
  },
  en: {
    kicker: 'Building MEP · Electronics Repair · Custom Web Apps & Surplus Gear',
    fullName: 'Sophonwit Suksawat',
    roles: [
      'Building MEP & Electronics Repair',
      'Software & Web App Development',
      'Motorcycle Showroom & Spare Parts',
    ],
    pitch:
      'End-to-end technical services covering building MEP systems and mail-in electronics repair, custom software/web app development, and technician-inspected motorcycles & spare parts — ready for project quotes, site assessments, and direct orders.',
    ctaCases: 'Explore Services & Work',
    ctaContact: 'Contact / Hire',
    ctaResume: 'Download Resume PDF',
    photoCaption: 'On-site MDB electrical load inspection following PM / CM standards',
    statsLabel: 'Key Qualifications Summary',
    statExpTitle: 'Experience',
    statExpUnit: 'Years',
    statExpSub: 'Building MEP (PM/CM), electronics repair & custom software',
    statSysTitle: 'Core Systems',
    statSysUnit: 'Systems',
    statSysSub: 'MEP & Civil with Licenses & Safety',
    statCertTitle: 'Licenses & Training',
    statCertUnit: 'Credentials',
    statCertSub: 'Licensed Building Electrician Lv.1 · Safety Certified',
    statRepairsTitle: 'Completed Repairs',
    statRepairsUnit: 'Jobs',
    statRepairsSub: 'Verified on-site corrective maintenance',
    statPmTitle: 'PM Cycles Completed',
    statPmUnit: 'Cycles',
    statPmSub: 'Scheduled preventive maintenance audits',
  },
};

export const CONTACT_I18N: Record<
  PortfolioLang,
  {
    sectionHeading: string;
    sectionSubtitle: string;
    phoneHint: string;
    lineHint: string;
    emailHint: string;
    qrHeading: string;
    qrDescription: string;
    resumeLabel: string;
  }
> = {
  th: {
    sectionHeading: 'ช่องทางการติดต่อ',
    sectionSubtitle:
      'พร้อมให้คำปรึกษา ประเมินหน้างาน สั่งซื้อสินค้า/โปรแกรม และรับงานโปรเจกต์ (รวมถึงเปิดรับโอกาสงานประจำ/สัญญาจ้าง) ติดต่อได้ทันทีผ่านช่องทางด้านล่างครับ',
    phoneHint: 'แตะที่เบอร์เพื่อโทรปรึกษาหน้างานหรือสอบถามบริการได้ทันที',
    lineHint: 'ส่งรูปอาการเสีย ขอใบเสนอราคาระบบ หรือสอบถามสินค้าและรถมือ 2 ได้ตลอดเวลา',
    emailHint: 'ส่งขอบเขตงานโปรเจกต์ ขอใบเสนอราคา หรือเอกสารประสานงาน',
    qrHeading: 'สแกนเพิ่มเพื่อน Line หรือเปิดหน้ารวมบริการบนมือถือได้ทันที',
    qrDescription:
      'สะดวกสำหรับลูกค้า ผู้ประกอบการ และเจ้าของกิจการที่ต้องการส่งรูปประเมินหน้างาน สอบถามแพ็กเกจระบบ หรือสอบถามรายละเอียดเพิ่มเติม',
    resumeLabel: 'ดาวน์โหลด Resume',
  },
  en: {
    sectionHeading: 'Get in Touch',
    sectionSubtitle:
      'Ready for freelance projects, on-site assessments, software builds, and direct product/service orders via Phone, Line, or Email.',
    phoneHint: 'Tap to call directly for site quotes or technical inquiries',
    lineHint: 'Send fault photos, request web app quotes, or inquire about parts & motorcycles',
    emailHint: 'Send project briefs, quotation requests, or business inquiries',
    qrHeading: 'Scan to Add Line or Open This Service Hub on Mobile',
    qrDescription:
      'Convenient for clients and business owners sharing site photos, requesting system quotes, or ordering parts directly.',
    resumeLabel: 'Download Resume PDF',
  },
};

export const SKILLS_EN_CONTENT: Record<
  string,
  { title: string; levelLabel: string; summary: string; tasks: string[] }
> = {
  electrical: {
    title: 'Electrical Power Systems',
    levelLabel: 'Core Specialty · Licensed',
    summary:
      'MDB/DB panels, 1-phase & 3-phase distribution, emergency lighting, and live diagnostics using Clamp Meter & Megger.',
    tasks: [
      'Preventive inspection & load balancing for MDB / DB panels (1–3 phase)',
      'Emergency lighting and exit sign battery/backup verification',
      'Current, voltage, and insulation resistance testing (Clamp Meter / Megger)',
    ],
  },
  hvac: {
    title: 'HVAC & Cooling Systems',
    levelLabel: 'Proficient · Hands-On',
    summary:
      'Split Type, VRV/VRF, Chiller, Cooling Tower servicing, coil cleaning, and refrigerant pressure diagnostics.',
    tasks: [
      'Maintenance and repair for Split Type, VRV/VRF, and Chiller units',
      'Annual Cooling Tower descaling, anti-rust coating, and water quality control',
      'Evaporator/condenser coil cleaning, refrigerant pressure, and amp checks',
    ],
  },
  plumbing: {
    title: 'Sanitary & Plumbing',
    levelLabel: 'Hands-On Ready',
    summary:
      'Booster Pumps, Transfer Pumps, wastewater treatment operations, and pipe leak repair.',
    tasks: [
      'Servicing & troubleshooting Booster Pump and Transfer Pump sets',
      'Building wastewater treatment and sump pit inspection',
      'Pipe leak repair, valve replacement, and Pressure Switch calibration',
    ],
  },
  fire: {
    title: 'Fire Protection Systems',
    levelLabel: 'Hands-On Ready',
    summary:
      'Fire Alarm Control Panel (FCP), Fire Pump / Jockey Pump, Sprinkler checks, and fire extinguisher audits.',
    tasks: [
      'Routine inspection of Fire Alarm Control Panel (FCP) zones and faults',
      'Operational readiness testing of Fire Pump, Jockey Pump, and Sprinklers',
      'Monthly pressure gauge checks and logging for all building extinguishers',
    ],
  },
  civil: {
    title: 'Civil Works, PM Reporting & Facility IT',
    levelLabel: 'Hands-On Ready',
    summary:
      'Painting, masonry, tiling, ceiling repair, Excel PM planning, basic AutoCAD reading, and internal IT web tools.',
    tasks: [
      'General civil repairs: painting, masonry, tiles, and ceiling restoration',
      'Monthly PM schedules & reports in Excel plus basic AutoCAD blueprint reading',
      'Facility IT web apps, LINE OA repair workflows, and office network support',
    ],
  },
};

export const CASE_STUDIES_EN_CONTENT: Record<
  string,
  {
    categoryLabel: string;
    workType: string;
    title: string;
    problem: string;
    solution: string;
    result: string;
  }
> = {
  'case-cooling-tower': {
    categoryLabel: 'HVAC',
    workType: 'Annual PM',
    title: 'Annual Cooling Tower Preventive Maintenance & Anti-Rust Overhaul',
    problem:
      'Heavy scale buildup, rust corrosion, and contaminated circulating water reduced heat rejection efficiency.',
    solution:
      'High-pressure descaling across fills and basin, full water flush, and anti-rust primer plus topcoat painting.',
    result:
      'Restored clean water circulation, full cooling capacity, and long-term structural corrosion protection.',
  },
  'case-hvac-coil': {
    categoryLabel: 'HVAC',
    workType: 'CM / PM',
    title: 'Air Conditioning Cooling Loss Troubleshooting & Coil Cleaning',
    problem:
      'Weak airflow and insufficient cooling caused by heavy dust accumulation on evaporator filters and condenser coils.',
    solution:
      'Dismantled filters, performed deep chemical/pressure coil wash on both indoor and outdoor units, and verified amps.',
    result:
      'Restored consistent airflow and stable room temperature while reducing compressor electrical load.',
  },
  'case-booster-pump': {
    categoryLabel: 'Plumbing / MEP',
    workType: 'Emergency CM',
    title: 'Booster Pump Electrical Fault & Pressure Switch Replacement',
    problem:
      'Building Booster Pump failed to start, causing a sudden drop in domestic water pressure.',
    solution:
      'Traced control wiring to identify an internal broken conductor and faulty Pressure Switch; rewired and replaced switch.',
    result:
      'Restored automatic cut-in/cut-out pressure regulation and stable water supply across all building floors.',
  },
  'case-led-renovation': {
    categoryLabel: 'Electrical',
    workType: 'Renovation',
    title: 'Common-Area Lighting Upgrade to Energy-Saving LED System',
    problem:
      'Legacy fluorescent fixtures consumed high electricity and required frequent ballast/starter replacements.',
    solution:
      'Rewired common corridor and lobby fixtures and retrofitted them with commercial-grade LED tubes.',
    result:
      'Measurable reduction in building lighting electricity usage, uniform brightness, and lower maintenance cost.',
  },
  'case-it-staff-app': {
    categoryLabel: 'Facility IT',
    workType: 'Web App & Automation',
    title: 'Building Repair Ticket & Spare Parts System (Web App + LINE OA)',
    problem:
      'Chat-based repair requests were frequently missed and on-site spare parts usage did not match inventory records.',
    solution:
      'Designed and deployed an online maintenance ticket, inventory deduction, quotation, and automated LINE OA alert web app.',
    result:
      'Cut coordination time and provided real-time repair history and stock visibility for both technicians and management.',
  },
  'case-it-meter-pm': {
    categoryLabel: 'Facility IT',
    workType: 'PM & Meter Digitalization',
    title: 'Digital Utility Meter Logging & Monthly PM Tracking Workflow',
    problem:
      'Paper-based room water/electric meter logs and PM sheets were slow and prone to manual transcription errors.',
    solution:
      'Structured a tablet-friendly meter log linked to automated Excel formulas for unit calculation and monthly PM reminders.',
    result:
      'Eliminated billing calculation mistakes and ensured timely monthly building engineering reports for management.',
  },
};

export const FILTER_LABELS_EN: Record<CaseCategory, string> = {
  all: 'All',
  electrical: 'Electrical',
  hvac: 'HVAC',
  plumbing_other: 'Plumbing & MEP',
  it_system: 'Facility IT',
};

export const EXPERIENCE_EN_ITEMS = [
  {
    id: 'exp-solutions-2568',
    period: '2025 — Present',
    role: 'Software Solutions Provider & Building Maintenance Technician',
    organization: 'Galaxy Place & Independent Project Solutions',
    buildingTypes: 'Condominium · Office Building · Custom Business Web Apps · Showroom & Parts',
    responsibilities: [
      'Design and deliver custom web apps & backend workflows (Google Sheets/Drive + PromptPay QR) for maintenance tickets, inventory, and installment management.',
      'Manage and execute Preventive Maintenance (PM) plans across 5 core building MEP systems with digital reporting.',
      'Provide nationwide mail-in electronics PCB repair and full electrical/engine inspections for used motorcycles.',
    ],
  },
  {
    id: 'exp-mep-2564',
    period: '2021 — 2024',
    role: 'Building Maintenance Technician (MEP & Civil — 5 Years Total Experience)',
    organization: 'Condominium, Office Building & On-Site Engineering Projects',
    buildingTypes: 'Electrical (MDB/DB) · HVAC (Split/VRV/Cooling Tower) · Plumbing/Pumps · Fire Protection',
    responsibilities: [
      'Performed hands-on troubleshooting and corrective maintenance (CM) for 1–3 phase electrical systems, HVAC units, booster pumps, and fire alarm panels.',
      'Executed scheduled preventive maintenance (PM) including annual Cooling Tower overhauls, MDB load testing, and utility meter logs.',
      'Supervised and inspected external vendor works to ensure safety compliance and on-time completion.',
    ],
  },
];
