import type {
  AddonDiagnosticPayload,
  DemoScenarioId,
  RepairTicket,
  StockTransaction,
} from '../types';
import { buildAddonDeepLink, formatAddonDiagnosticNote } from './addonBridge';

export interface DemoWalkthroughStep {
  stepNumber: number;
  title: string;
  actor: string;
  actionSummary: string;
  systemEffect: string;
  statusBadge: 'รอดำเนินการ' | 'กำลังดำเนินการ' | 'ดำเนินการเสร็จสิ้น';
  previewSnippet?: string;
}

export interface DemoScenarioTemplate {
  id: DemoScenarioId;
  badge: string;
  title: string;
  subtitle: string;
  vertical: string;
  packageRequired: 'starter' | 'pro' | 'enterprise';
  durationLabel: string;
  demoTicket: RepairTicket;
  demoTransactions: StockTransaction[];
  demoAddonPayload?: AddonDiagnosticPayload;
  sampleDeepLinkUrl?: string;
  steps: DemoWalkthroughStep[];
}

function isoHoursAgo(hoursAgo: number): string {
  return new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
}

/**
 * Generates 3 isolated Sandbox Demo Scenarios (tagged `is_demo: true`).
 * Guaranteed never to write to production tables, Google Sheets, or financial Audit Logs.
 */
export function buildInteractiveDemoScenarios(): DemoScenarioTemplate[] {
  // Case 1: Building / MEP / General Maintenance (2.5 hrs cycle time)
  const mepCreated = isoHoursAgo(3.2);
  const mepClaimed = isoHoursAgo(3.0);
  const mepCompleted = isoHoursAgo(0.7);
  const mepTicket: RepairTicket = {
    id: 'DEMO-MEP-01',
    timestamp: mepCreated,
    name: 'ผู้จัดการอาคาร (Sandbox)',
    department: 'ฝ่ายวิศวกรรมอาคาร (MEP)',
    branch: 'อาคารสำนักงานตัวอย่าง A',
    issueGroup: 'ระบบปรับอากาศ (HVAC)',
    priority: 'ด่วน',
    description:
      '[DEMO] เครื่องส่งลมเย็น AHU-02 ชั้น 4 ลมออกอ่อนและมีเสียงสายพานดังผิดปกติ',
    imageUrls: ['/icon.svg'],
    beforePhotoUrls: ['/icon.svg'],
    afterPhotoUrls: ['/icon.svg'],
    customerSignatureUrl: '/icon.svg',
    signedByName: 'ผู้ตรวจรับงานอาคาร (Demo)',
    signedAt: mepCompleted,
    technician: 'ช่างสาธิต ทีม MEP',
    status: 'ดำเนินการเสร็จสิ้น',
    note: 'ตรวจเช็กตามเช็กลิสต์ PM-AHU ครบ 4 ข้อ: วัดกระแสมอเตอร์ปกติ, เปลี่ยนสายพาน V-Belt B42 และล้างฟิลเตอร์อากาศเรียบร้อย อุณหภูมิลมจ่าย 14.2°C',
    claimedAt: mepClaimed,
    completedAt: mepCompleted,
    assetName: 'AHU-02 ชั้น 4 อาคาร A',
    updatedAt: mepCompleted,
    history: [
      {
        id: 'DEMO-H-MEP-1',
        timestamp: mepCreated,
        status: 'รอดำเนินการ',
        technician: '',
        actor: 'ระบบแจ้งซ่อม (Demo)',
        note: 'สร้างใบแจ้งซ่อมจำลองสายงาน MEP',
      },
      {
        id: 'DEMO-H-MEP-2',
        timestamp: mepClaimed,
        status: 'กำลังดำเนินการ',
        technician: 'ช่างสาธิต ทีม MEP',
        actor: 'ช่างสาธิต ทีม MEP',
        note: 'รับงานและเช็กอินหน้างานตามเช็กลิสต์ PM',
      },
      {
        id: 'DEMO-H-MEP-3',
        timestamp: mepCompleted,
        status: 'ดำเนินการเสร็จสิ้น',
        technician: 'ช่างสาธิต ทีม MEP',
        actor: 'ช่างสาธิต ทีม MEP',
        note: 'เบิกสายพาน V-Belt B42 จำนวน 2 เส้น และปิดงานพร้อมลายเซ็นผู้ตรวจรับ',
      },
    ],
    is_demo: true,
  };

  const mepTransactions: StockTransaction[] = [
    {
      id: 'DEMO-TX-MEP-01',
      timestamp: mepCompleted,
      type: 'OUT',
      sku: 'DEMO-BELT-B42',
      productName: 'สายพาน V-Belt B42 (Sandbox)',
      branch: 'อาคารสำนักงานตัวอย่าง A',
      qty: 2,
      newQty: 18,
      unitCostSnapshot: 280,
      ref: 'DEMO-MEP-01',
      user: 'ช่างสาธิต ทีม MEP',
      note: '[DEMO] เบิกเปลี่ยนในงาน AHU-02',
    },
  ];

  // Case 2: Field Diagnostic Helper (EngHelper Add-on Bridge — 3.0 hrs cycle time)
  const engCreated = isoHoursAgo(4.5);
  const engClaimed = isoHoursAgo(4.2);
  const engCompleted = isoHoursAgo(1.5);
  const engPayload: AddonDiagnosticPayload = {
    jobId: 'DEMO-ENG-02',
    sourceApp: 'enghelper',
    summary:
      'ตรวจพบแรงดันขาออกปั๊ม Booster ตกจาก Pressure Switch ค้าง และ Mechanical Seal รั่วซึม แนะนำเปลี่ยนซีลและปรับตั้งสวิตช์ที่ 3.5 Bar',
    recommendedParts: ['Mechanical Seal 25mm', 'Pressure Switch 1-5 Bar'],
    timestamp: isoHoursAgo(2.2),
    reportUrl: 'https://enghelper.galaxyservice.app/reports/demo-eng-02',
  };
  const engDeepLink = buildAddonDeepLink('enghelper', {
    jobId: 'DEMO-ENG-02',
    assetName: 'Booster Pump #2 ห้องปั๊มชั้นใต้ดิน',
    category: 'ระบบประปาและปั๊มน้ำ',
    returnUrl: 'https://staff-main.demo.local/#staff',
  });
  const engFormattedNote = formatAddonDiagnosticNote(engPayload);

  const engTicket: RepairTicket = {
    id: 'DEMO-ENG-02',
    timestamp: engCreated,
    name: 'หัวหน้ากะอาคาร (Sandbox)',
    department: 'ฝ่ายซ่อมบำรุงเครื่องกล',
    branch: 'โรงงานตัวอย่าง โซน 2',
    issueGroup: 'ระบบประปาและปั๊มน้ำ',
    priority: 'ด่วนมาก',
    description:
      '[DEMO] ปั๊ม Booster #2 ทำงานตัด-ต่อถี่ผิดปกติและเกิด Overload Trip',
    imageUrls: ['/icon.svg'],
    beforePhotoUrls: ['/icon.svg'],
    afterPhotoUrls: ['/icon.svg'],
    customerSignatureUrl: '/icon.svg',
    signedByName: 'หัวหน้าฝ่ายผลิต (Demo)',
    signedAt: engCompleted,
    technician: 'วิศวกรสาธิต หน้างาน',
    status: 'ดำเนินการเสร็จสิ้น',
    note: `${engFormattedNote}\nเปลี่ยน Mechanical Seal 25mm และ Pressure Switch ใหม่ ทดสอบแรงดันคงที่ 3.5 Bar ต่อเนื่อง 30 นาทีผ่านเกณฑ์`,
    addonDiagnostics: [engPayload],
    claimedAt: engClaimed,
    completedAt: engCompleted,
    assetName: 'Booster Pump #2 ห้องปั๊มชั้นใต้ดิน',
    updatedAt: engCompleted,
    history: [
      {
        id: 'DEMO-H-ENG-1',
        timestamp: engCreated,
        status: 'รอดำเนินการ',
        technician: '',
        actor: 'หัวหน้ากะอาคาร (Demo)',
        note: 'เปิดใบแจ้งซ่อมจำลองปั๊มน้ำ',
      },
      {
        id: 'DEMO-H-ENG-2',
        timestamp: engClaimed,
        status: 'กำลังดำเนินการ',
        technician: 'วิศวกรสาธิต หน้างาน',
        actor: 'วิศวกรสาธิต หน้างาน',
        note: 'เปิดแอปวิเคราะห์หน้างานพร้อมส่ง job_id=DEMO-ENG-02',
      },
      {
        id: 'DEMO-H-ENG-3',
        timestamp: engCompleted,
        status: 'ดำเนินการเสร็จสิ้น',
        technician: 'วิศวกรสาธิต หน้างาน',
        actor: 'วิศวกรสาธิต หน้างาน',
        note: 'แนบผลวิเคราะห์หน้างานแบบไม่พิมพ์ซ้ำ เปลี่ยนอะไหล่ และปิดงานเรียบร้อย',
      },
    ],
    is_demo: true,
  };

  const engTransactions: StockTransaction[] = [
    {
      id: 'DEMO-TX-ENG-01',
      timestamp: engCompleted,
      type: 'OUT',
      sku: 'DEMO-SEAL-25',
      productName: 'Mechanical Seal 25mm (Sandbox)',
      branch: 'โรงงานตัวอย่าง โซน 2',
      qty: 1,
      newQty: 9,
      unitCostSnapshot: 1250,
      ref: 'DEMO-ENG-02',
      user: 'วิศวกรสาธิต หน้างาน',
      note: '[DEMO] เบิกตามอะไหล่แนะนำจาก EngHelper',
    },
  ];

  // Case 3: Automotive / Fleet OBD2 (2.0 hrs cycle time)
  const obdCreated = isoHoursAgo(2.8);
  const obdClaimed = isoHoursAgo(2.6);
  const obdCompleted = isoHoursAgo(0.8);
  const obdPayload: AddonDiagnosticPayload = {
    jobId: 'DEMO-OBD-03',
    sourceApp: 'obd2',
    summary:
      'สแกนกล่อง ECU พบอาการจุดระเบิดพลาดหลายสูบและส่วนผสมเชื้อเพลิงบาง ค่า Long Term Fuel Trim +14.8% แนะนำตรวจคอยล์จุดระเบิดสูบ 2 และทำความสะอาด MAF Sensor',
    dtcCodes: ['P0300', 'P0171'],
    recommendedParts: ['คอยล์จุดระเบิด (Ignition Coil)', 'สเปรย์ล้าง MAF Sensor'],
    timestamp: isoHoursAgo(1.6),
    reportUrl: 'https://obd2.galaxyservice.app/reports/demo-obd-03',
  };
  const obdDeepLink = buildAddonDeepLink('obd2', {
    jobId: 'DEMO-OBD-03',
    assetName: 'รถบริการฟลีต คันสาธิต #03',
    category: 'ยานยนต์ / ฟลีตบริการ',
    returnUrl: 'https://staff-main.demo.local/#staff',
  });
  const obdFormattedNote = formatAddonDiagnosticNote(obdPayload);

  const obdTicket: RepairTicket = {
    id: 'DEMO-OBD-03',
    timestamp: obdCreated,
    name: 'ฝ่ายจัดส่งและฟลีต (Sandbox)',
    department: 'ฝ่ายซ่อมบำรุงยานยนต์',
    branch: 'ศูนย์บริการฟลีตตัวอย่าง',
    issueGroup: 'เครื่องยนต์และระบบไฟฟ้ายานยนต์',
    priority: 'ด่วน',
    description:
      '[DEMO] รถบริการฟลีต #03 ไฟ Check Engine ติดค้าง เครื่องเดินเบาไม่นิ่ง เร่งไม่ขึ้น',
    imageUrls: ['/icon.svg'],
    beforePhotoUrls: ['/icon.svg'],
    afterPhotoUrls: ['/icon.svg'],
    customerSignatureUrl: '/icon.svg',
    signedByName: 'หัวหน้าฟลีต (Demo)',
    signedAt: obdCompleted,
    technician: 'ช่างยานยนต์สาธิต OBD2',
    status: 'ดำเนินการเสร็จสิ้น',
    note: `${obdFormattedNote}\nเปลี่ยนคอยล์จุดระเบิดและล้าง MAF Sensor ลบโค้ด DTC และทดสอบวิ่ง 15 นาที ค่า LTFT กลับมาปกติ (+1.6%)`,
    addonDiagnostics: [obdPayload],
    claimedAt: obdClaimed,
    completedAt: obdCompleted,
    assetName: 'รถบริการฟลีต คันสาธิต #03',
    updatedAt: obdCompleted,
    history: [
      {
        id: 'DEMO-H-OBD-1',
        timestamp: obdCreated,
        status: 'รอดำเนินการ',
        technician: '',
        actor: 'ฝ่ายจัดส่งและฟลีต (Demo)',
        note: 'เปิดใบแจ้งซ่อมจำลองรถฟลีต',
      },
      {
        id: 'DEMO-H-OBD-2',
        timestamp: obdClaimed,
        status: 'กำลังดำเนินการ',
        technician: 'ช่างยานยนต์สาธิต OBD2',
        actor: 'ช่างยานยนต์สาธิต OBD2',
        note: 'เชื่อมสแกน OBD2 อ่านรหัส P0300, P0171 และส่งผลกลับใบงาน',
      },
      {
        id: 'DEMO-H-OBD-3',
        timestamp: obdCompleted,
        status: 'ดำเนินการเสร็จสิ้น',
        technician: 'ช่างยานยนต์สาธิต OBD2',
        actor: 'ช่างยานยนต์สาธิต OBD2',
        note: 'เปลี่ยนคอยล์จุดระเบิด ลบโค้ดเรียบร้อย และเซ็นรับรถกลับเข้าฟลีต',
      },
    ],
    is_demo: true,
  };

  const obdTransactions: StockTransaction[] = [
    {
      id: 'DEMO-TX-OBD-01',
      timestamp: obdCompleted,
      type: 'OUT',
      sku: 'DEMO-COIL-IGN',
      productName: 'คอยล์จุดระเบิด (Sandbox)',
      branch: 'ศูนย์บริการฟลีตตัวอย่าง',
      qty: 1,
      newQty: 6,
      unitCostSnapshot: 1650,
      ref: 'DEMO-OBD-03',
      user: 'ช่างยานยนต์สาธิต OBD2',
      note: '[DEMO] เบิกเปลี่ยนตามผลสแกน OBD2',
    },
  ];

  return [
    {
      id: 'mep_building',
      badge: 'เคสที่ 1 · MEP / อาคาร',
      title: 'งานซ่อมบำรุงอาคาร (AHU / PM / เบิกสต็อก)',
      subtitle: 'รับใบงาน → ตรวจเช็กตาม PM เช็กลิสต์ → เบิกอะไหล่จากคลัง → ปิดงานพร้อมลายเซ็น',
      vertical: 'อาคารสำนักงาน / โรงแรม / คอนโด / โรงงาน',
      packageRequired: 'starter',
      durationLabel: 'ปิดงานใน 2.5 ชม. (จากเดิม ~24 ชม.)',
      demoTicket: mepTicket,
      demoTransactions: mepTransactions,
      steps: [
        {
          stepNumber: 1,
          title: 'รับใบงานแจ้งซ่อม AHU-02',
          actor: 'ช่างหน้างาน (Staff)',
          actionSummary: 'กดรับงาน 1 คลิกเพื่อล็อกสิทธิ์เจ้าของงาน ไม่ให้รับซ้อนกับช่างคนอื่น',
          systemEffect: 'สถานะเปลี่ยนเป็น "กำลังดำเนินการ" และบันทึกเวลาเริ่มงานอัตโนมัติ',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: 'รหัสใบงาน: DEMO-MEP-01 · เครื่อง AHU-02 ชั้น 4 · ความเร่งด่วน: ด่วน',
        },
        {
          stepNumber: 2,
          title: 'ตรวจเช็กตามเช็กลิสต์ PM และถ่ายรูปก่อนซ่อม',
          actor: 'ช่างหน้างาน (Staff)',
          actionSummary: 'ตรวจความตึงสายพาน, กระแสมอเตอร์, ฟิลเตอร์อากาศ และอุณหภูมิลมจ่าย',
          systemEffect: 'แนบหลักฐานรูปภาพก่อนซ่อมและเช็กลิสต์ลงใบงานแบบเรียลไทม์',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: 'เช็กลิสต์ PM 4/4 ข้อ · พบสายพาน V-Belt B42 แตกลายและหย่อน',
        },
        {
          stepNumber: 3,
          title: 'เบิกอะไหล่สายพานจากคลังเข้าใบงาน',
          actor: 'ช่างหน้างาน / คลังอะไหล่',
          actionSummary: 'กดเบิกสายพาน V-Belt B42 จำนวน 2 เส้น ผูกเลขใบงาน DEMO-MEP-01',
          systemEffect: 'ระบบตัดสต็อกอัตโนมัติ (คงเหลือ 18 เส้น) พร้อมบันทึกต้นทุนใบงาน',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: 'SKU: DEMO-BELT-B42 · เบิกออก 2 เส้น · อ้างอิงใบงาน DEMO-MEP-01',
        },
        {
          stepNumber: 4,
          title: 'ถ่ายรูปหลังซ่อม เซ็นรับงาน และปิดใบงาน',
          actor: 'ผู้ตรวจรับอาคาร + ช่างหน้างาน',
          actionSummary: 'ให้ผู้ตรวจรับเซ็นชื่อบนมือถือและเปลี่ยนสถานะเป็น "ดำเนินการเสร็จสิ้น"',
          systemEffect: 'บันทึกเวลาปิดงาน (MTTR 2.5 ชม.) ครบทั้งรูป ลายเซ็น และรายการอะไหล่ 100%',
          statusBadge: 'ดำเนินการเสร็จสิ้น',
          previewSnippet: 'ความครบถ้วนหลักฐาน: รูป ✓ · ลายเซ็น ✓ · อะไหล่/บันทึก ✓ (100%)',
        },
      ],
    },
    {
      id: 'field_diagnostic',
      badge: 'เคสที่ 2 · วิเคราะห์หน้างาน',
      title: 'งานวิเคราะห์อาการเครื่องจักร (EngHelper Bridge)',
      subtitle: 'รับใบงาน → ส่ง job_id ไปแอปวิเคราะห์หน้างาน → รับผลสาเหตุ/อะไหล่กลับอัตโนมัติ → ปิดงาน',
      vertical: 'โรงงานอุตสาหกรรม / วิศวกรรมเครื่องกล / ทีม Service',
      packageRequired: 'pro',
      durationLabel: 'ปิดงานใน 3.0 ชม. · ไม่ต้องพิมพ์รายงานซ้ำ',
      demoTicket: engTicket,
      demoTransactions: engTransactions,
      demoAddonPayload: engPayload,
      sampleDeepLinkUrl: engDeepLink,
      steps: [
        {
          stepNumber: 1,
          title: 'รับใบงานปั๊ม Booster #2 ตัด Overload',
          actor: 'วิศวกรหน้างาน',
          actionSummary: 'เปิดใบงาน DEMO-ENG-02 และกดปุ่ม "เปิดวิเคราะห์หน้างาน" จากในใบงาน',
          systemEffect: 'ระบบสร้าง Deep Link แนบ job_id, ชื่อเครื่อง และ return_url ให้อัตโนมัติ',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: engDeepLink,
        },
        {
          stepNumber: 2,
          title: 'วิเคราะห์สาเหตุและจุดเช็กในโมดูล EngHelper',
          actor: 'วิศวกรหน้างาน',
          actionSummary: 'ไล่ตรวจแรงดัน Pressure Switch และตรวจซีลปั๊มตามขั้นตอนนำทาง',
          systemEffect: 'ได้สรุปสาเหตุชัดเจนพร้อมรายการอะไหล่แนะนำ 2 รายการ',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: `อะไหล่แนะนำ: ${engPayload.recommendedParts?.join(', ')}`,
        },
        {
          stepNumber: 3,
          title: 'ส่งผลวิเคราะห์กลับเข้าใบงานโดยไม่ต้องพิมพ์ซ้ำ',
          actor: 'ระบบ Add-on Bridge',
          actionSummary: 'ส่งผลกลับผ่าน Return URL หรือ JSON Paste แล้วกดยืนยันแนบเข้าใบงาน',
          systemEffect: 'บันทึกข้อความ [ผลวิเคราะห์หน้างาน] ลงบันทึกงานทันที ลดการพิมพ์ผิด',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: engFormattedNote,
        },
        {
          stepNumber: 4,
          title: 'เบิกอะไหล่ เปลี่ยนซีล และปิดงานพร้อมลายเซ็น',
          actor: 'วิศวกรหน้างาน + หัวหน้าฝ่ายผลิต',
          actionSummary: 'เบิก Mechanical Seal 25mm ทดสอบแรงดัน 3.5 Bar และเซ็นรับงาน',
          systemEffect: 'ปิดใบงานสำเร็จ (MTTR 3.0 ชม.) พร้อมเก็บประวัติซ่อมครบถ้วน',
          statusBadge: 'ดำเนินการเสร็จสิ้น',
          previewSnippet: 'แนบผล EngHelper ✓ · เบิกอะไหล่ ✓ · ลายเซ็นปิดงาน ✓',
        },
      ],
    },
    {
      id: 'fleet_obd2',
      badge: 'เคสที่ 3 · ยานยนต์ / OBD2',
      title: 'งานศูนย์บริการและฟลีตยานยนต์ (OBD2 Bridge)',
      subtitle: 'รับใบงานหรือทำ Standalone → แนบรหัส DTC/ค่า Live Sensor จาก OBD2 → ผูกใบงานและปิดงาน',
      vertical: 'ศูนย์บริการรถยนต์ / ฟลีตขนส่ง / รถบริการช่าง',
      packageRequired: 'enterprise',
      durationLabel: 'ปิดงานใน 2.0 ชม. · แนบโค้ด DTC แม่นยำ',
      demoTicket: obdTicket,
      demoTransactions: obdTransactions,
      demoAddonPayload: obdPayload,
      sampleDeepLinkUrl: obdDeepLink,
      steps: [
        {
          stepNumber: 1,
          title: 'เปิดใบงานรถบริการฟลีตไฟ Check Engine โชว์',
          actor: 'ช่างยานยนต์ (ได้รับสิทธิ์ OBD2)',
          actionSummary: 'กดรับใบงาน DEMO-OBD-03 แล้วกด "เปิดเช็ก OBD2" (หรือสแกนแบบ Standalone ก่อน)',
          systemEffect: 'ตรวจสอบสิทธิ์ทั้งแพ็กเกจ Enterprise และสิทธิ์ OBD2 รายบุคคลก่อนเปิดลิงก์',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: obdDeepLink,
        },
        {
          stepNumber: 2,
          title: 'สแกนรหัส DTC และอ่านค่า Fuel Trim',
          actor: 'ช่างยานยนต์',
          actionSummary: 'เชื่อมต่อหัวสแกน OBD2 อ่านโค้ด P0300 (Misfire) และ P0171 (System Too Lean)',
          systemEffect: 'สรุปรหัสปัญหา ค่าเซ็นเซอร์ และอะไหล่แนะนำพร้อมส่งกลับเป็น JSON/URL',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: `DTC: ${obdPayload.dtcCodes?.join(', ')} · อะไหล่แนะนำ: ${obdPayload.recommendedParts?.join(', ')}`,
        },
        {
          stepNumber: 3,
          title: 'แนบผลสแกน OBD2 ผูกเข้าใบงานอัตโนมัติ',
          actor: 'ระบบ Add-on Bridge',
          actionSummary: 'กดยืนยันแนบผลสแกน OBD2 เข้าใบงาน DEMO-OBD-03 โดยไม่พิมพ์รหัสผิด',
          systemEffect: 'บันทึก [ผลสแกน OBD2] พร้อมรหัส DTC และลิงก์รายงานฉบับเต็มในใบงาน',
          statusBadge: 'กำลังดำเนินการ',
          previewSnippet: obdFormattedNote,
        },
        {
          stepNumber: 4,
          title: 'เปลี่ยนคอยล์จุดระเบิด ลบโค้ด และปิดงานส่งมอบรถ',
          actor: 'ช่างยานยนต์ + หัวหน้าฟลีต',
          actionSummary: 'เบิกคอยล์จุดระเบิด ทดสอบวิ่ง ค่า LTFT ปกติ และเซ็นรับรถกลับเข้าฟลีต',
          systemEffect: 'ปิดใบงานใน 2.0 ชม. หลักฐานครบ 100% พร้อมนับยอดในรายงาน Impact',
          statusBadge: 'ดำเนินการเสร็จสิ้น',
          previewSnippet: 'แนบผล OBD2 ✓ · รหัส DTC ครบ ✓ · หลักฐานปิดงาน 100%',
        },
      ],
    },
  ];
}
