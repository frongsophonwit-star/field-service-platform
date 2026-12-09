import { ConnectorType } from '../types/diagnostic';

export const SHOPEE_JF327_URL =
  'https://shopee.co.th/OBD2-JF327-%E0%B8%AA%E0%B8%B3%E0%B8%AB%E0%B8%A3%E0%B8%B1%E0%B8%9A-Honda-Yamaha-Motorcycle-%E0%B8%A1%E0%B8%AD%E0%B9%80%E0%B8%95%E0%B8%AD%E0%B8%A3%E0%B9%8C%E0%B9%84%E0%B8%8B%E0%B8%84%E0%B9%8C-Socket-Adapter-3Pin-4Pin-6Pin-Suzuki-Cable-ELM327-Car-Scanner-Tool-i.1554192466.42108010361?extraParams=%7B%22display_model_id%22%3A177232124599%2C%22model_selection_logic%22%3A3%7D&image_ids=th-11134207-7ra0m-mc0i0ab0psyvb5';

export interface HardwareGearItem {
  id: string;
  name: string;
  variantLabel: string;
  category: 'scanner' | 'cable';
  connectorMatch?: ConnectorType[];
  compatibilityNote: string;
  highlights: string[];
  shopeeUrl: string;
  badgeText?: string;
}

export const HARDWARE_GEAR_CATALOG: HardwareGearItem[] = [
  {
    id: 'jf327-scanner',
    name: 'หัวอ่าน JFIND JF327 Scanner BLE (ELM327 v1.5 · Bluetooth BLE 4.0/5.0)',
    variantLabel: 'ยี่ห้อ JFIND · รุ่น Model JF327 Scanner BLE',
    category: 'scanner',
    compatibilityNote: 'ชิป PIC18F25K80 เวอร์ชัน V1.5 รองรับ Web Bluetooth BLE บน Android/Chrome โดยตรง (ชื่อสัญญาณ JFIND / JF327 / OBDII)',
    highlights: [
      'รองรับโปรไฟล์ GATT BLE ครบทุกรุ่นย่อยของ JFIND JF327 (FFF0 / FFE0 / ABF0 / AE00 / 18F0)',
      'รองรับ ISO 15765-4 CAN (Euro 5), ISO 14230-4 KWP2000 และ ISO 9141-2',
      'อ่านโค้ด (Mode 03/07) ลบโค้ดดับไฟ MIL (Mode 04) และอ่านค่าสดเซ็นเซอร์ได้จริง'
    ],
    shopeeUrl: SHOPEE_JF327_URL,
    badgeText: 'รุ่นรองรับหลัก · JFIND JF327 BLE'
  },
  {
    id: 'cable-honda-4pin',
    name: 'สายแปลง Honda 4-Pin → OBD2 16-Pin (ปลั๊กแดง)',
    variantLabel: 'ตัวเลือกในลิงก์: สายแปลง Honda 4Pin',
    category: 'cable',
    connectorMatch: ['honda-4pin'],
    compatibilityNote: 'สำหรับ Honda PGM-FI รุ่นก่อน Euro 5 เช่น Wave 110i/125i, Click 125i/150i, PCX 150, Scoopy, CBR150R/250R, Forza 300',
    highlights: [
      'แปลงปลั๊กแดง DLC 4 พินของ Honda เป็นช่อง OBD2 16 พินมาตรฐาน',
      'ใช้คู่กับหัวอ่าน JF327 หรือรุ่นสูงขึ้น (Vgate / vLinker / OBDLink) ได้ทันที'
    ],
    shopeeUrl: SHOPEE_JF327_URL
  },
  {
    id: 'cable-yamaha-3pin-4pin',
    name: 'สายแปลง Yamaha 3-Pin / 4-Pin → OBD2 16-Pin',
    variantLabel: 'ตัวเลือกในลิงก์: สายแปลง Yamaha 3Pin / 4Pin',
    category: 'cable',
    connectorMatch: ['yamaha-3pin', 'yamaha-4pin'],
    compatibilityNote: 'สำหรับ Yamaha Exciter, Finn, Grand Filano, Aerox, NMAX, XMAX, R15, MT-15 (เช็คจำนวนพินที่ปลั๊กใต้เบาะก่อนเลือก 3 พิน หรือ 4 พิน)',
    highlights: [
      'มีทั้งหัว 3-Pin (K-Line) และ 4-Pin (K-Line / CAN-Bus)',
      'ต่อไฟ +12V / GND และสายสัญญาณตรงพินตามมาตรฐาน Yamaha'
    ],
    shopeeUrl: SHOPEE_JF327_URL
  },
  {
    id: 'cable-euro5-6pin',
    name: 'สายแปลง Euro 5 6-Pin (ISO 19689) → OBD2 16-Pin',
    variantLabel: 'ตัวเลือกในลิงก์: สายแปลง 6Pin Euro 5',
    category: 'cable',
    connectorMatch: ['euro5-6pin', 'kawasaki-6pin'],
    compatibilityNote: 'สำหรับรถปี 2020+ มาตรฐาน Euro 5 ปลั๊กแดง 6 พิน เช่น PCX 160, ADV 160, Click 160, Forza 350, XMAX 300 รุ่นใหม่, Kawasaki, Vespa/Lambretta Euro 5',
    highlights: [
      'รองรับทั้ง CAN-High / CAN-Low และ K-Line ในหัวเดียว (ทำงานกับ JF327 เสถียรที่สุด)',
      'แนะนำมากที่สุดสำหรับรถรุ่นใหม่ปี 2020 ขึ้นไป'
    ],
    shopeeUrl: SHOPEE_JF327_URL
  },
  {
    id: 'cable-suzuki-6pin',
    name: 'สายแปลง Suzuki 6-Pin (SDS) → OBD2 16-Pin',
    variantLabel: 'ตัวเลือกในลิงก์: สายแปลง Suzuki 6Pin',
    category: 'cable',
    connectorMatch: ['suzuki-6pin'],
    compatibilityNote: 'สำหรับ Suzuki GSX-R150, GSX-S150, Raider R150, Burgman, V-Strom ปลั๊กขาว 6 พิน',
    highlights: [
      'รองรับช่องสื่อสาร Suzuki SDS K-Line และจ่ายไฟให้หัวอ่าน OBD2 ครบพิน'
    ],
    shopeeUrl: SHOPEE_JF327_URL
  }
];

export interface ScannerTierComparison {
  id: string;
  tierLabel: string;
  models: string;
  chipset: string;
  connection: string;
  readClearDtc: string;
  liveDataSpeed: string;
  activeTestUds: string;
  bestFor: string;
  supportedInApp: 'full' | 'compatible';
  isUserLinkModel?: boolean;
}

export const SCANNER_TIER_MATRIX: ScannerTierComparison[] = [
  {
    id: 'jf327',
    tierLabel: 'รุ่นหลักที่รองรับ · ยี่ห้อ JFIND (เริ่มต้น–คุ้มค่า)',
    models: 'JFIND JF327 Scanner BLE (ELM327 v1.5) + สายแปลง 3/4/6 Pin',
    chipset: 'PIC18F25K80 (ELM327 V1.5)',
    connection: 'Bluetooth BLE 4.0/5.0/5.1 (UUID FFF0 / FFE0 / ABF0 / AE00)',
    readClearDtc: 'รองรับเต็มระบบ (Euro 5 CAN และ K-Line OBD2)',
    liveDataSpeed: 'ปานกลาง (~1–2 ค่า/วินาที)',
    activeTestUds: 'จำกัดเฉพาะรุ่นที่เปิด UDS มาตรฐาน',
    bestFor: 'เจ้าของรถและช่างที่ใช้ JFIND JF327 Scanner BLE เน้นอ่าน/ลบโค้ด เช็คค่าสดพื้นฐาน และทดสอบแบตเตอรี่',
    supportedInApp: 'compatible',
    isUserLinkModel: true
  },
  {
    id: 'vgate-vlinker',
    tierLabel: 'รุ่นสูงขึ้น (ระดับกลาง–อู่มืออาชีพ)',
    models: 'Vgate iCar Pro BLE 4.0/5.0 · vLinker MC+ / FD+ BLE',
    chipset: 'STN / ARM High-Speed BLE',
    connection: 'Bluetooth BLE 4.0+ (UUID 18F0 / E781)',
    readClearDtc: 'รองรับเต็มรูปแบบ + อ่านเฟรมยาว ISO-TP ไม่หลุด',
    liveDataSpeed: 'เร็วและนิ่งมาก (กราฟค่าสดลื่น)',
    activeTestUds: 'รองรับคำสั่ง UDS ยาว (2F / 31 01) ได้เสถียรกว่า',
    bestFor: 'อู่ซ่อมที่สแกนรถ Euro 5, BigBike, รถยุโรป (Vespa/BMW/Ducati/Triumph) เป็นประจำ',
    supportedInApp: 'full'
  },
  {
    id: 'obdlink-pro',
    tierLabel: 'รุ่นท็อป (ระดับศูนย์บริการ / โปร)',
    models: 'OBDLink CX (BLE) · OBDLink MX+ / LX · USB STN / FTDI',
    chipset: 'STN11xx / STN2120 / FTDI USB',
    connection: 'Bluetooth BLE (CX) หรือ USB Serial (115200 bps)',
    readClearDtc: 'รองรับสูงสุดทุกโปรโตคอล (CAN / KWP / ISO9141 / J1850)',
    liveDataSpeed: 'เร็วสูงสุด (รองรับบัฟเฟอร์ 4KB)',
    activeTestUds: 'รองรับ UDS เต็มระบบ + ระบบตัดไฟอัตโนมัติไม่กินแบต',
    bestFor: 'ช่างมืออาชีพที่ต้องการความเร็ว ความแม่นยำสูงสุด และใช้งานต่อเนื่องทั้งวัน',
    supportedInApp: 'full'
  }
];
