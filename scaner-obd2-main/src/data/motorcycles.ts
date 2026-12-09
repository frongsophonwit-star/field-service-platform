import { MotorcycleModel } from '../types/diagnostic';

export const MOTORCYCLE_MODELS: MotorcycleModel[] = [
  // HONDA
  {
    id: 'honda-wave-110i',
    brand: 'Honda',
    name: 'Wave 110i / Wave 125i (LED / Euro 5)',
    years: '2019–2026',
    displacementCc: 110,
    ecuUnit: 'Keihin PGM-FI ECM (32-Bit)',
    protocol: 'Honda K-Line (ISO 14230 / 10400 bps)',
    connector: 'honda-4pin',
    connectorLocation: 'ใต้เบาะหน้ากล่องแบตเตอรี่ (ปลั๊กสีแดง 4 พิน)',
    codeStandards: ['HONDA_BLINK', 'OBD2'],
    defaultSampleCodes: [
      { code: 'BLINK-7', state: 'active' },
      { code: 'BLINK-8', state: 'history' },
      { code: 'P0131', state: 'pending' }
    ],
    manualResetSteps: [
      'บิดสวิตช์กุญแจ OFF แล้วเสียบสายจั๊มเข้าที่ปลั๊ก DLC สีแดง (ขาสายสีน้ำตาลกับสีเขียว)',
      'บิดสวิตช์กุญแจ ON ไฟรูปเครื่องยนต์จะติดค้างหรือเริ่มกระพริบรหัสโค้ด',
      'ดึงสายจั๊มออกจากปลั๊ก DLC แล้วเสียบกลับเข้าไปใหม่ภายใน 5 วินาที',
      'สังเกตไฟรูปเครื่องยนต์จะกระพริบถี่เร็วต่อเนื่อง แสดงว่าลบโค้ดสำเร็จ',
      'บิดกุญแจ OFF และถอดสายจั๊มออก เพื่อจบขั้นตอนรีเซ็ตกล่อง ECM'
    ]
  },
  {
    id: 'honda-pcx-160',
    brand: 'Honda',
    name: 'PCX 160 / ADV 160 (eSP+ 4 วาล์ว)',
    years: '2021–2026',
    displacementCc: 157,
    ecuUnit: 'Shindengen ACG-ECM Smart Key',
    protocol: 'ISO 15765-4 CAN / ISO 19689 Euro 5',
    connector: 'euro5-6pin',
    connectorLocation: 'ช่องเก็บแบตเตอรี่ใต้เบาะ (ปลั๊กแดง 6 พิน Euro 5)',
    codeStandards: ['OBD2', 'HONDA_BLINK'],
    defaultSampleCodes: [
      { code: 'P0335', state: 'history' },
      { code: 'P0122', state: 'active' },
      { code: 'C0035', state: 'pending' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์ Smart Key เป็น ON โดยไม่ต้องกดสตาร์ทเครื่องยนต์',
      'เชื่อมต่อปลั๊กแปลงแดง 6 พิน Euro 5 เข้ากับเครื่องสแกน OBD2',
      'กดสั่ง "ลบโค้ดและรีเซ็ตกล่อง (Mode 04)" จากหน้าจอสแกนเนอร์',
      'บิดสวิตช์กุญแจ OFF รอ 10 วินาที แล้วบิด ON เพื่อยืนยันว่าไฟ MIL ดับสนิท',
      'สตาร์ทเครื่องยนต์เดินเบาห้ามบิดคันเร่งประมาณ 5–10 นาทีเพื่อให้กล่องเรียนรู้รอบเดินเบาใหม่'
    ]
  },
  {
    id: 'honda-click-160',
    brand: 'Honda',
    name: 'Click 125i / Click 160 / Giorno+ / Lead 125',
    years: '2018–2026',
    displacementCc: 157,
    ecuUnit: 'Shindengen PGM-FI ECM',
    protocol: 'Honda K-Line / Euro 5 OBD-II',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้ฝาครอบแบตเตอรี่บริเวณที่วางเท้า (ปลั๊กแดง 4 หรือ 6 พิน)',
    codeStandards: ['OBD2', 'HONDA_BLINK'],
    defaultSampleCodes: [
      { code: 'BLINK-52', state: 'history' },
      { code: 'P0505', state: 'active' }
    ],
    manualResetSteps: [
      'บิดสวิตช์กุญแจ OFF และต่อสายสแกนเข้าปลั๊กแดง 4 พิน หรือ 6 พิน Euro 5',
      'บิดกุญแจ ON โดยดับเครื่องยนต์แล้วกดสั่งลบโค้ดในแอป',
      'หากต้องการรีเซ็ต TPS เพิ่มเติม ให้บิดคันเร่งค้างสุดขณะเปิดกุญแจ ON แล้วปล่อยเมื่อไฟ MIL กระพริบ',
      'บิดกุญแจ OFF แล้วสตาร์ทตรวจสอบรอบเดินเบา (~1,600–1,700 RPM)'
    ]
  },
  {
    id: 'honda-forza-350',
    brand: 'Honda',
    name: 'Forza 350 / ADV 350 / CBR650R',
    years: '2020–2026',
    displacementCc: 330,
    ecuUnit: 'Keihin Dual-Channel ECM + ABS/HSTC',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ข้างช่องแบตเตอรี่ใต้เบาะ (ปลั๊กแดง 6 พิน Euro 5)',
    codeStandards: ['OBD2', 'HONDA_BLINK'],
    defaultSampleCodes: [
      { code: 'P0135', state: 'active' },
      { code: 'P0500', state: 'history' }
    ],
    manualResetSteps: [
      'เสียบสาย Euro 5 6-Pin OBD2 และเปิดสวิตช์กุญแจ ON (เครื่องดับ)',
      'กดสั่งลบโค้ดในกล่อง ECM ผ่านคำสั่ง OBD2 Mode 04',
      'ปิดกุญแจ 10 วินาที แล้วเปิดใหม่เพื่อตรวจสอบไฟเครื่องยนต์และไฟ HSTC/ABS'
    ]
  },

  // YAMAHA
  {
    id: 'yamaha-nmax-155',
    brand: 'Yamaha',
    name: 'NMAX 155 / Aerox 155 (Connected VVA)',
    years: '2020–2026',
    displacementCc: 155,
    ecuUnit: 'Yamaha SGCU (Smart Motor Generator Control Unit)',
    protocol: 'ISO 14230-4 KWP / ISO 15765 CAN Euro 5',
    connector: 'yamaha-4pin',
    connectorLocation: 'ใต้เบาะหน้ากล่องแบตเตอรี่ (ปลั๊ก 3/4 พินสีขาว หรือ 6 พินแดงในรุ่นใหม่)',
    codeStandards: ['YAMAHA_YDT', 'OBD2'],
    defaultSampleCodes: [
      { code: 'YDT-12', state: 'active' },
      { code: 'YDT-37', state: 'history' },
      { code: 'YDT-46', state: 'pending' }
    ],
    manualResetSteps: [
      'เชื่อมต่อปลั๊กแปลง Yamaha 3/4 พิน (หรือ 6 พิน Euro 5) กับตัวสแกน OBD2',
      'บิดสวิตช์กุญแจ ON โดยไม่ต้องติดเครื่องยนต์ และตรวจเช็คแรงดันแบตเตอรี่ (≥ 12.2V)',
      'กดสั่ง "ลบโค้ดและรีเซ็ตกล่อง" เพื่อล้างรหัสค้างใน SGCU',
      'หลังลบโค้ด ให้ปิดสวิตช์กุญแจ OFF รอ 15 วินาทีเพื่อให้ SGCU บันทึกค่าศูนย์ ISC แล้วเปิด ON ใหม่'
    ]
  },
  {
    id: 'yamaha-xmax-300',
    brand: 'Yamaha',
    name: 'XMAX 300 (Tech MAX / Connected)',
    years: '2018–2026',
    displacementCc: 292,
    ecuUnit: 'Mitsubishi Electric Blue Core ECU + TCS',
    protocol: 'ISO 15765-4 CAN 500 kbps (Euro 4/5)',
    connector: 'yamaha-4pin',
    connectorLocation: 'ใต้เบาะหลังฝาครอบกล่องแบตเตอรี่ (ปลั๊ก 4 พิน / 6 พิน Euro 5)',
    codeStandards: ['YAMAHA_YDT', 'OBD2'],
    defaultSampleCodes: [
      { code: 'YDT-24', state: 'active' },
      { code: 'YDT-30', state: 'history' }
    ],
    manualResetSteps: [
      'บิดสวิตช์ Smart Key เป็น ON (ดับเครื่องยนต์)',
      'สั่งสแกนและลบโค้ดผ่านพอร์ต CAN-Bus / OBD2',
      'หลังไฟเครื่องยนต์ดับ ให้บิดสวิตช์ OFF แล้ว ON ใหม่ และทดลองขี่ที่ความเร็วเกิน 20 กม./ชม. เพื่อให้ไฟ TCS/ABS รีเซ็ต'
    ]
  },
  {
    id: 'yamaha-filano-fazzio',
    brand: 'Yamaha',
    name: 'Grand Filano Hybrid / Fazzio 125 / Finn',
    years: '2019–2026',
    displacementCc: 125,
    ecuUnit: 'Yamaha Blue Core Hybrid SGCU',
    protocol: 'Yamaha K-Line / Euro 5 OBD-II',
    connector: 'yamaha-3pin',
    connectorLocation: 'ใต้เบาะข้างถังหรือหน้ากล่องแบตเตอรี่ (ปลั๊ก 3 พินสีขาว / 6 พินแดง)',
    codeStandards: ['YAMAHA_YDT', 'OBD2'],
    defaultSampleCodes: [
      { code: 'YDT-15', state: 'active' },
      { code: 'YDT-46', state: 'history' }
    ],
    manualResetSteps: [
      'เสียบสายแปลง Yamaha 3 พิน (K-Line) หรือ 6 พิน Euro 5',
      'บิดสวิตช์กุญแจ ON แล้วสั่งลบโค้ดจากหน้าจอสแกนเนอร์',
      'บิดสวิตช์ OFF รอ 10 วินาที แล้วติดเครื่องเดินเบาเช็คระบบ Hybrid Assist'
    ]
  },
  {
    id: 'yamaha-r15-mt07',
    brand: 'Yamaha',
    name: 'R15 / R3 / MT-07 / MT-09',
    years: '2018–2026',
    displacementCc: 689,
    ecuUnit: 'Denso / Mitsubishi Multi-Cylinder ECU',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะผู้ซ้อน (ปลั๊ก 4 พิน Yamaha หรือ 6 พินแดง Euro 5)',
    codeStandards: ['OBD2', 'YAMAHA_YDT'],
    defaultSampleCodes: [
      { code: 'P0201', state: 'history' },
      { code: 'P0113', state: 'active' }
    ],
    manualResetSteps: [
      'ตั้งสวิตช์ Run/Stop ที่ประกับขวาให้อยู่ตำแหน่ง RUN และบิดกุญแจ ON',
      'เชื่อมต่อ OBD2 ผ่านปลั๊กใต้เบาะและสั่งลบโค้ด',
      'ปิดสวิตช์กุญแจ 10 วินาทีแล้วสแกนซ้ำเพื่อยืนยัน'
    ]
  },

  // KAWASAKI
  {
    id: 'kawasaki-ninja-400',
    brand: 'Kawasaki',
    name: 'Ninja 400 / Z400 / ZX-25R / ZX-6R',
    years: '2018–2026',
    displacementCc: 399,
    ecuUnit: 'Mitsubishi / Denso KDS Digital ECU',
    protocol: 'ISO 14230 KWP2000 / ISO 15765 CAN',
    connector: 'kawasaki-6pin',
    connectorLocation: 'ใต้เบาะคนซ้อน (ปลั๊กดำ 6 พิน Kawasaki หรือ 6 พินแดง Euro 5)',
    codeStandards: ['KAWASAKI_KDS', 'OBD2'],
    defaultSampleCodes: [
      { code: 'KDS-33', state: 'active' },
      { code: 'KDS-11', state: 'history' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์กุญแจ ON และตั้งสวิตช์ดับเครื่องเป็น RUN',
      'ต่อสายแปลง Kawasaki 6 พิน (หรือ Euro 5 6 พิน) เข้าเครื่องสแกน',
      'กดสั่งลบโค้ด Mode 04 และตรวจสอบไฟ FI หน้าปัดว่าดับลงแล้ว'
    ]
  },
  {
    id: 'kawasaki-z900-klx',
    brand: 'Kawasaki',
    name: 'Z900 / Versys 650 / KLX 230',
    years: '2019–2026',
    displacementCc: 948,
    ecuUnit: 'Denso KDS-CAN ECU',
    protocol: 'ISO 15765-4 CAN 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะคนขับ/คนซ้อน (ปลั๊ก 6 พิน Euro 5)',
    codeStandards: ['OBD2', 'KAWASAKI_KDS'],
    defaultSampleCodes: [
      { code: 'P0351', state: 'history' },
      { code: 'P0108', state: 'active' }
    ],
    manualResetSteps: [
      'บิดสวิตช์ ON และสั่งลบโค้ดผ่าน CAN-Bus',
      'หากโค้ดเป็นประวัติ ให้สตาร์ทและขับขี่รอบเดินเบาปกติ 3 รอบความร้อนหรือใช้เครื่องสแกนเคลียร์ทันที'
    ]
  },

  // SUZUKI
  {
    id: 'suzuki-gsx-raider',
    brand: 'Suzuki',
    name: 'GSX-R150 / Raider R150 Fi / Burgman 400',
    years: '2017–2026',
    displacementCc: 150,
    ecuUnit: 'Denso / Mitsubishi SDS ECM',
    protocol: 'Suzuki KWP2000 / Euro 5 OBD-II',
    connector: 'suzuki-6pin',
    connectorLocation: 'ใต้เบาะใกล้กล่องแบตเตอรี่ (ปลั๊กขาว 6 พิน Suzuki SDS หรือแดง 6 พิน)',
    codeStandards: ['SUZUKI_SDS', 'OBD2'],
    defaultSampleCodes: [
      { code: 'C14', state: 'active' },
      { code: 'C41', state: 'history' }
    ],
    manualResetSteps: [
      'เชื่อมต่อปลั๊กแปลง Suzuki 6 พิน SDS และบิดกุญแจ ON',
      'สั่งลบโค้ดผ่านฟังก์ชันลบโค้ดในแอปพลิเคชัน',
      'ตรวจดูบนเรือนไมล์ว่าขึ้น C00 (ไม่มีข้อผิดพลาด) และขีด TPS อยู่ตรงกลาง'
    ]
  },
  {
    id: 'suzuki-vstrom-hayabusa',
    brand: 'Suzuki',
    name: 'V-Strom 650 / GSX-S1000 / Hayabusa',
    years: '2020–2026',
    displacementCc: 1340,
    ecuUnit: 'Denso 32-bit Ride-by-Wire ECM',
    protocol: 'ISO 15765-4 CAN (Euro 5)',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะผู้ขับขี่ (ปลั๊กแดง 6 พิน ISO 19689)',
    codeStandards: ['OBD2', 'SUZUKI_SDS'],
    defaultSampleCodes: [
      { code: 'P0118', state: 'history' },
      { code: 'P0132', state: 'active' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์กุญแจ ON ดับเครื่องยนต์ และเชื่อมต่อปลั๊กแดง 6 พิน',
      'สั่งลบโค้ดและรีเซ็ตไฟ FI จากหน้าสแกนโค้ด'
    ]
  },

  // VESPA / PIAGGIO
  {
    id: 'vespa-sprint-gts',
    brand: 'Vespa',
    name: 'Sprint 150 i-Get / Primavera / GTS 300 HPE',
    years: '2018–2026',
    displacementCc: 155,
    ecuUnit: 'Magneti Marelli MIU G3 / MIU G4',
    protocol: 'ISO 14230 K-Line / Euro 5 CAN',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้ช่องเก็บของด้านหน้าซ้าย (ปลั๊ก 3 พิน Fiat/Piaggio หรือ 6 พินแดง Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0122', state: 'active' },
      { code: 'P0562', state: 'history' }
    ],
    manualResetSteps: [
      'เชื่อมต่อปลั๊กแดง 6 พิน (หรือ 3 พิน Piaggio) ในเก๊ะหน้าด้านซ้าย',
      'เปิดสวิตช์กุญแจ ON และตั้งสวิตช์แดงที่แฮนด์ขวาเป็น RUN',
      'สั่งลบโค้ดในแอป จากนั้นปิดกุญแจ 15 วินาทีเพื่อให้ MIU บันทึกค่าเรียนรู้ใหม่'
    ]
  },

  // GPX / THAI & ASIAN BRANDS
  {
    id: 'gpx-drone-dz3',
    brand: 'GPX',
    name: 'Drone 150 / Tuscany 150 / Demon GR200R / DZ3',
    years: '2020–2026',
    displacementCc: 150,
    ecuUnit: 'Delphi MT05 / Bosch MSE 6.0 / Continental',
    protocol: 'ISO 14230-4 KWP / ISO 15765 CAN',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะหรือหน้าแบตเตอรี่ (ปลั๊ก 6 พิน Delphi / Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0107', state: 'active' },
      { code: 'P0131', state: 'history' }
    ],
    manualResetSteps: [
      'บิดสวิตช์กุญแจ ON โดยไม่ติดเครื่องยนต์',
      'เชื่อมต่อปลั๊กแปลง Delphi 6 พิน หรือ Euro 5 6 พิน',
      'กดสั่งลบโค้ดและรีเซ็ตกล่อง จากนั้นบิดกุญแจ OFF 10 วินาทีแล้วเปิดเช็คซ้ำ'
    ]
  },

  // BMW MOTORRAD
  {
    id: 'bmw-r1250gs-s1000rr',
    brand: 'BMW Motorrad',
    name: 'R 1250 GS / S 1000 RR / C 400 GT / G 310 R',
    years: '2017–2026',
    displacementCc: 1254,
    ecuUnit: 'Bosch BMS-O / BMS-MP CAN Controller',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps (OBD-II 16-Pin)',
    connector: 'obd2-16pin',
    connectorLocation: 'ใต้เบาะคนขับด้านขวา (ปลั๊กสี่เหลี่ยมคางหมู OBD-II 16 พินมาตรฐาน)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0135', state: 'active' },
      { code: 'C0035', state: 'history' }
    ],
    manualResetSteps: [
      'เสียบหัวอ่าน OBD-II 16 พินโดยตรงที่ช่องใต้เบาะ',
      'กดปุ่มเปิดสวิตช์ Keyless Ride เป็น ON (ไม่ต้องสตาร์ท)',
      'สั่งลบโค้ดผ่าน Mode 04 แล้วปิดสวิตช์รอ 20 วินาทีให้ CAN-Bus หลับ (Sleep) ก่อนเปิดใหม่'
    ]
  },

  // DUCATI
  {
    id: 'ducati-panigale-monster',
    brand: 'Ducati',
    name: 'Panigale V4 / Monster / Scrambler / Multistrada',
    years: '2018–2026',
    displacementCc: 937,
    ecuUnit: 'Continental M3C / Bosch ME17 / Marelli 11MP',
    protocol: 'ISO 15765-4 CAN 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะคนขับใกล้แบตเตอรี่ (ปลั๊ก 4 พิน DDA หรือ 6 พินแดง Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0202', state: 'history' },
      { code: 'P0112', state: 'active' }
    ],
    manualResetSteps: [
      'เชื่อมต่อปลั๊ก DDA 4 พิน หรือ Euro 5 6 พิน แล้วเปิดกุญแจ ON',
      'สั่งสแกนและลบโค้ดผ่านแอปพลิเคชัน',
      'บิดกุญแจ OFF รอ 15 วินาทีเพื่อให้หน้าจอ TFT รีเฟรชสถานะไฟเครื่องยนต์'
    ]
  },

  // KTM
  {
    id: 'ktm-duke-390',
    brand: 'KTM',
    name: '390 Duke / RC 390 / 790 Adventure',
    years: '2018–2026',
    displacementCc: 373,
    ecuUnit: 'Bosch M17.8.7 / ME17.9.21 Ride-by-Wire',
    protocol: 'ISO 15765-4 CAN 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะผู้ซ้อน (ปลั๊ก 6 พิน KTM / Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0117', state: 'active' },
      { code: 'P0562', state: 'history' }
    ],
    manualResetSteps: [
      'ต่อสายแปลง KTM 6 พิน และเปิดสวิตช์กุญแจ ON',
      'สั่งลบโค้ดผ่าน Mode 04',
      'สำหรับรีเซ็ตลิ้นเร่งไฟฟ้า (15-Minute Reset) ให้สตาร์ทเดินเบาห้ามบิดคันเร่ง 15 นาที'
    ]
  },

  // TRIUMPH / ROYAL ENFIELD
  {
    id: 'triumph-royal-enfield',
    brand: 'Triumph / Royal Enfield',
    name: 'Bonneville T120 / Trident 660 / Hunter 350 / Interceptor 650',
    years: '2019–2026',
    displacementCc: 660,
    ecuUnit: 'Keihin / Bosch Euro 5 OBD-II ECU',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps',
    connector: 'obd2-16pin',
    connectorLocation: 'ใต้เบาะ (ปลั๊ก 16 พิน OBD-II ใน Triumph หรือ 6 พินแดงใน Royal Enfield)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0131', state: 'active' },
      { code: 'P1000', state: 'history' }
    ],
    manualResetSteps: [
      'เสียบเครื่องสแกน OBD2 เข้าปลั๊กใต้เบาะและเปิดสวิตช์กุญแจ ON',
      'กดสั่งลบโค้ดและยืนยันว่าไฟรูปเครื่องยนต์ดับลง',
      'ปิดกุญแจ 10 วินาทีแล้วสตาร์ทเครื่องยนต์ตรวจสอบค่าสด'
    ]
  },

  // LAMBRETTA
  {
    id: 'lambretta-x300-v200',
    brand: 'Lambretta',
    name: 'X300 / V200 Special / G350 (Smart Key)',
    years: '2019–2026',
    displacementCc: 275,
    ecuUnit: 'Bosch MSE 6.0 / MSE 8.0 Euro 5 ECM',
    protocol: 'ISO 15765-4 CAN / ISO 19689 Euro 5',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะหน้ากล่องเก็บของ (ปลั๊กแดง 6 พิน Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0131', state: 'active' },
      { code: 'B1001', state: 'history' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์ Smart Key เป็น ON โดยไม่ติดเครื่องยนต์',
      'เสียบปลั๊กแดง 6 พิน Euro 5 และสั่งลบโค้ดผ่าน Mode 04',
      'ปิดสวิตช์รอ 15 วินาทีเพื่อให้ Bosch ECM บันทึกค่าชดเชยรอบเดินเบาใหม่'
    ]
  },

  // ROYAL ALLOY
  {
    id: 'royal-alloy-gp300-tg300',
    brand: 'Royal Alloy',
    name: 'GP 150 / GP 300S / TG 300 (ABS)',
    years: '2020–2026',
    displacementCc: 278,
    ecuUnit: 'Delphi MT05.3 / Bosch Euro 5 ECU',
    protocol: 'ISO 14230 KWP2000 / ISO 15765 CAN',
    connector: 'euro5-6pin',
    connectorLocation: 'ในเก๊ะหน้าหรือใต้เบาะใกล้แบตเตอรี่ (ปลั๊ก 6 พิน Delphi / Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0171', state: 'active' },
      { code: 'C0040', state: 'pending' }
    ],
    manualResetSteps: [
      'เชื่อมต่อปลั๊กแปลง Delphi 6 พิน หรือ Euro 5 6 พิน และเปิดสวิตช์กุญแจ ON',
      'สั่งลบโค้ดและรีเซ็ตค่า TPS/ISC จากหน้าทดสอบและรีเซ็ต',
      'บิดกุญแจ OFF 10 วินาที แล้วติดเครื่องเดินเบา 5 นาทีโดยไม่บิดคันเร่ง'
    ]
  },

  // CFMOTO
  {
    id: 'cfmoto-450sr-450mt',
    brand: 'CFMOTO',
    name: '450SR / 450MT / 250NK / 800MT',
    years: '2020–2026',
    displacementCc: 449,
    ecuUnit: 'Bosch ME17 / MSE 6.0 Dual-Channel + TCS',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps (Euro 5)',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะคนขับใกล้แบตเตอรี่ (ปลั๊กแดง 6 พิน ISO 19689)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0507', state: 'active' },
      { code: 'U0121', state: 'history' }
    ],
    manualResetSteps: [
      'บิดสวิตช์กุญแจ ON และตั้งสวิตช์ประกับขวาเป็น RUN',
      'เชื่อมต่อปลั๊กแดง 6 พิน สั่งลบโค้ดและรีเซ็ตไฟเตือนบนจอ TFT',
      'ปิดกุญแจ 15 วินาทีเพื่อให้ระบบ CAN-Bus และ ABS รีสตาร์ทสมบูรณ์'
    ]
  },

  // BENELLI
  {
    id: 'benelli-trk502-leoncino',
    brand: 'Benelli',
    name: 'TRK 502X / Leoncino 500 / TNT 300',
    years: '2018–2026',
    displacementCc: 500,
    ecuUnit: 'Delphi MT05.2 / Bosch MSE 6.0',
    protocol: 'ISO 14230-4 KWP / ISO 15765 CAN',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะคนขับด้านข้างกล่องฟิวส์ (ปลั๊ก 6 พิน Delphi / Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'P0172', state: 'active' },
      { code: 'P0135', state: 'history' }
    ],
    manualResetSteps: [
      'ต่อสายแปลง Delphi 6 พิน หรือ Euro 5 6 พิน แล้วบิดกุญแจ ON',
      'สั่งลบโค้ดในกล่อง ECU และสั่งรีเซ็ตค่า ISC หากเดินเบาแกว่ง',
      'ปิดกุญแจ 10 วินาทีและสตาร์ทวอร์มเครื่องจนพัดลมหม้อน้ำทำงาน 1 รอบ'
    ]
  },

  // ZONTES
  {
    id: 'zontes-350e-368g',
    brand: 'Zontes',
    name: '350E / 350D / 368G / 310M (Keyless)',
    years: '2021–2026',
    displacementCc: 349,
    ecuUnit: 'Bosch MSE 6.0 + Smart Key PKE Module',
    protocol: 'ISO 15765-4 CAN 500 kbps (Euro 5)',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะข้างแบตเตอรี่ (ปลั๊กแดง 6 พิน Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'B1005', state: 'history' },
      { code: 'C0020', state: 'pending' }
    ],
    manualResetSteps: [
      'กดปุ่มปลดล็อก Keyless เปิดระบบไฟ ON (ไม่ต้องสตาร์ทเครื่อง)',
      'ต่อปลั๊กแดง 6 พิน สั่งลบโค้ดและตรวจระบบ Smart Key / ABS',
      'ปิดระบบไฟ 15 วินาทีแล้วเปิดเช็คซ้ำบนจอ TFT'
    ]
  },

  // HARLEY-DAVIDSON
  {
    id: 'harley-sportster-panamerica',
    brand: 'Harley-Davidson',
    name: 'Sportster S / Street Glide / Pan America / X350',
    years: '2018–2026',
    displacementCc: 1252,
    ecuUnit: 'Delphi HDLAN / Bosch CAN-Bus ECM',
    protocol: 'ISO 15765-4 CAN 500 kbps (6-Pin HD / Euro 5)',
    connector: 'euro5-6pin',
    connectorLocation: 'หลังฝาครอบข้างซ้ายใกล้แบตเตอรี่ (ปลั๊ก 6 พิน CAN / Euro 5)',
    codeStandards: ['OBD2'],
    defaultSampleCodes: [
      { code: 'U0100', state: 'history' },
      { code: 'P0132', state: 'active' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์ Run/Stop ที่แฮนด์ขวาเป็น RUN (ระบบไฟ ON เครื่องดับ)',
      'ต่อปลั๊ก 6 พิน CAN-Bus สั่งสแกนและลบโค้ด Mode 04',
      'ปิดสวิตช์ 15 วินาทีเพื่อให้ BCM และ ECM ซิงค์สถานะใหม่'
    ]
  },

  // HONDA 500 SERIES
  {
    id: 'honda-cb500x-rebel500',
    brand: 'Honda',
    name: 'CB500X / NX500 / CBR500R / Rebel 500',
    years: '2019–2026',
    displacementCc: 471,
    ecuUnit: 'Keihin Dual-Cylinder PGM-FI ECM + ABS',
    protocol: 'ISO 15765-4 CAN 11-bit 500 kbps',
    connector: 'euro5-6pin',
    connectorLocation: 'ใต้เบาะคนขับใกล้กล่องฟิวส์ (ปลั๊กแดง 4 พิน หรือ 6 พิน Euro 5)',
    codeStandards: ['OBD2', 'HONDA_BLINK'],
    defaultSampleCodes: [
      { code: 'P0171', state: 'active' },
      { code: 'BLINK-86', state: 'history' }
    ],
    manualResetSteps: [
      'เปิดสวิตช์กุญแจ ON และตั้งสวิตช์ดับเครื่องประกับขวาเป็น RUN',
      'เชื่อมต่อปลั๊กแดง 6 พิน Euro 5 และสั่งลบโค้ดผ่าน Mode 04',
      'ปิดกุญแจ 10 วินาที แล้วเปิดเช็คไฟ MIL และไฟ ABS'
    ]
  }
];

export const MOTORCYCLE_BRANDS = Array.from(new Set(MOTORCYCLE_MODELS.map((m) => m.brand)));
