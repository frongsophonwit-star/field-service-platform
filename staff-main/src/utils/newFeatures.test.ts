import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateDataUrlBytes, formatFileSizeLabel } from './imageCompressor';
import {
  DEFAULT_PUSH_PREFS,
  getNotificationModuleKey,
  isNotificationEnabledForPrefs,
} from '../services/pwaSyncPush';
import {
  mapPublicRepairsToTimeline,
  mapRepairTicketsToTimeline,
} from '../components/AssetMaintenanceTimeline';
import type {
  AssetRecord,
  AttendanceLog,
  MAContract,
  PMSchedule,
  PublicRepairTrackingItem,
  RepairTicket,
  StockTransaction,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import {
  buildPmAnnualMatrix,
  computeExecutiveSummary,
  computeMeterReadingMetrics,
  parsePmChecklistItems,
} from './utilityPmLogic';
import {
  ATTENDANCE_ARCHIVE_THRESHOLD,
  DEFAULT_WORK_SHIFTS,
  buildInitialDepartments,
  computeShiftAttendanceBreakdown,
  computeShiftStandardMinutes,
  ensureDepartmentSynced,
  getMergedDepartmentOptions,
  isWithinOvernightShiftWindow,
  partitionAttendanceForArchive,
} from './shiftOtLogic';
import { buildPromptPayPayload, crc16CcittFalse, sanitizePromptPayTarget } from './promptPay';
import {
  buildStandardCompanyDepartmentConfigs,
  computePredictiveAssetRisks,
  computeRepairSlaStatus,
  computeUtilityForecast,
  normalizeGranularPermissions,
  optimizeJobDispatchRoute,
} from './enterpriseLogic';

test('estimateDataUrlBytes accurately computes raw binary size from base64 data URL', () => {
  // "hello" in base64 is "aGVsbG8=" (5 bytes)
  const helloUrl = 'data:text/plain;base64,aGVsbG8=';
  assert.equal(estimateDataUrlBytes(helloUrl), 5);

  // 3 bytes ("abc") -> "YWJj" (no padding)
  const abcUrl = 'data:image/jpeg;base64,YWJj';
  assert.equal(estimateDataUrlBytes(abcUrl), 3);

  // 1 byte ("a") -> "YQ==" (2 padding chars)
  const oneByteUrl = 'data:image/jpeg;base64,YQ==';
  assert.equal(estimateDataUrlBytes(oneByteUrl), 1);
});

test('formatFileSizeLabel formats KB and MB cleanly', () => {
  assert.equal(formatFileSizeLabel(0), '0 KB');
  assert.equal(formatFileSizeLabel(512), '1 KB');
  assert.equal(formatFileSizeLabel(650 * 1024), '650 KB');
  assert.equal(formatFileSizeLabel(2.5 * 1024 * 1024), '2.50 MB');
});

test('mapRepairTicketsToTimeline sorts newest first and falls back to history resolution note', () => {
  const tickets: RepairTicket[] = [
    {
      id: 'REP-001',
      timestamp: '01/12/2026 09:00',
      description: 'แอร์ไม่เย็น',
      imageUrls: [],
      name: 'สมชาย',
      department: 'อาคาร A ชั้น 2',
      issueGroup: 'แอร์',
      priority: 'ด่วน',
      status: 'ดำเนินการเสร็จสิ้น',
      technician: 'ช่างเอ',
      note: '',
      completedAt: '01/12/2026 11:00',
      updatedAt: '2026-12-01T11:00:00.000Z',
      history: [
        {
          id: 'H1',
          timestamp: '01/12/2026 09:00',
          status: 'รอดำเนินการ',
          technician: '',
          note: 'เปิดใบแจ้งซ่อมใหม่',
          actor: 'สมชาย',
        },
        {
          id: 'H2',
          timestamp: '01/12/2026 11:00',
          status: 'ดำเนินการเสร็จสิ้น',
          technician: 'ช่างเอ',
          note: 'ล้างคอยล์และเติมน้ำยา R32',
          actor: 'ช่างเอ',
        },
      ],
    },
    {
      id: 'REP-002',
      timestamp: '04/12/2026 14:00',
      description: 'มีน้ำหยดจากท่อเดรน',
      imageUrls: [],
      name: 'สมหญิง',
      department: 'อาคาร A ชั้น 2',
      issueGroup: 'แอร์',
      priority: 'ปกติ',
      status: 'กำลังดำเนินการ',
      technician: 'ช่างบี',
      note: 'กำลังเป่าล้างท่อน้ำทิ้ง',
      completedAt: '',
      history: [],
      updatedAt: '2026-12-04T14:30:00.000Z',
      backupMembers: [
        { employeeId: 'EMP-02', name: 'ช่างซี', addedAt: '04/12/2026 14:15', addedBy: 'ช่างบี' },
      ],
    },
  ];

  const timeline = mapRepairTicketsToTimeline(tickets);
  assert.equal(timeline.length, 2);
  assert.equal(timeline[0].id, 'REP-002');
  assert.equal(timeline[0].resolutionNote, 'กำลังเป่าล้างท่อน้ำทิ้ง');
  assert.deepEqual(timeline[0].backupNames, ['ช่างซี']);

  assert.equal(timeline[1].id, 'REP-001');
  assert.equal(timeline[1].resolutionNote, 'ล้างคอยล์และเติมน้ำยา R32');
  assert.equal(timeline[1].technician, 'ช่างเอ');
});

test('mapPublicRepairsToTimeline preserves public resolution note and technician fallback', () => {
  const items: PublicRepairTrackingItem[] = [
    {
      id: 'REP-010',
      timestamp: '05/12/2026 08:30',
      department: 'ห้องควบคุม',
      issueGroup: 'ไฟฟ้า',
      description: 'เบรกเกอร์ทริป',
      priority: 'ด่วนมาก',
      status: 'ดำเนินการเสร็จสิ้น',
      technician: '',
      note: 'เปลี่ยนเบรกเกอร์ 32A ใหม่',
      completedAt: '05/12/2026 09:15',
    },
  ];

  const entries = mapPublicRepairsToTimeline(items);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].technician, 'รอจัดสรรช่าง');
  assert.equal(entries[0].resolutionNote, 'เปลี่ยนเบรกเกอร์ 32A ใหม่');
});

test('computeMeterReadingMetrics computes usage, cost, threshold spike, and rollover cleanly', () => {
  const normal = computeMeterReadingMetrics({
    previousReading: 1200,
    currentReading: 1350,
    unitRate: 4.5,
    warningThreshold: 500,
  });
  assert.equal(normal.usage, 150);
  assert.equal(normal.estimatedCost, 675);
  assert.equal(normal.anomalyFlag, 'NORMAL');

  const spike = computeMeterReadingMetrics({
    previousReading: 100,
    currentReading: 180,
    unitRate: 18,
    warningThreshold: 50,
  });
  assert.equal(spike.usage, 80);
  assert.equal(spike.estimatedCost, 1440);
  assert.equal(spike.anomalyFlag, 'HIGH_SPIKE');

  const rollover = computeMeterReadingMetrics({
    previousReading: 9980,
    currentReading: 45,
    unitRate: 4.5,
    allowRollover: true,
  });
  assert.equal(rollover.usage, 45);
  assert.equal(rollover.anomalyFlag, 'ROLLOVER');
});

test('parsePmChecklistItems splits lines and bullets cleanly and deduplicates', () => {
  const items = parsePmChecklistItems('- ล้างฟิลเตอร์\n- วัดกระแสไฟ\n3. เช็กท่อน้ำทิ้ง, วัดกระแสไฟ');
  assert.deepEqual(items, ['ล้างฟิลเตอร์', 'วัดกระแสไฟ', 'เช็กท่อน้ำทิ้ง']);
});

test('buildPmAnnualMatrix projects monthly PM schedule and marks completed and overdue states', () => {
  const pms: PMSchedule[] = [
    {
      id: 'PM-001',
      title: 'ตรวจตู้ MDB',
      department: 'อาคาร A',
      issueGroup: 'ไฟฟ้า',
      frequencyDays: 30,
      nextDueDate: '2026-12-01',
      lastCompletedAt: '2026-11-05',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-11-05T00:00:00.000Z',
    },
  ];
  const matrix = buildPmAnnualMatrix(pms, 2026, '2026-12-05');
  assert.equal(matrix.length, 1);
  assert.equal(matrix[0].months[10], 'completed'); // Nov (index 10)
  assert.equal(matrix[0].months[11], 'overdue'); // Dec 1 < Dec 5 (index 11)
});

test('computeExecutiveSummary aggregates repairs, PM compliance, and MoM utility delta accurately', () => {
  const meters: UtilityMeter[] = [
    {
      id: 'MTR-001',
      code: 'ELC-01',
      name: 'ไฟหลัก',
      type: 'ELECTRIC',
      location: 'MDB',
      unit: 'kWh',
      unitRate: 4.5,
      lastReading: 1200,
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-05T00:00:00.000Z',
    },
  ];
  const readings: UtilityMeterReading[] = [
    {
      id: 'RD-0002',
      meterId: 'MTR-001',
      meterCode: 'ELC-01',
      meterName: 'ไฟหลัก',
      meterType: 'ELECTRIC',
      location: 'MDB',
      readingDate: '2026-12-04',
      previousReading: 1000,
      currentReading: 1200,
      usage: 200,
      unit: 'kWh',
      unitRate: 4.5,
      estimatedCost: 900,
      anomalyFlag: 'NORMAL',
      recordedBy: 'ช่างเอ',
      createdAt: '2026-12-04T08:00:00.000Z',
    },
    {
      id: 'RD-0001',
      meterId: 'MTR-001',
      meterCode: 'ELC-01',
      meterName: 'ไฟหลัก',
      meterType: 'ELECTRIC',
      location: 'MDB',
      readingDate: '2026-11-28',
      previousReading: 900,
      currentReading: 1000,
      usage: 100,
      unit: 'kWh',
      unitRate: 4.5,
      estimatedCost: 450,
      anomalyFlag: 'NORMAL',
      recordedBy: 'ช่างเอ',
      createdAt: '2026-11-28T08:00:00.000Z',
    },
  ];
  const summary = computeExecutiveSummary({
    monthKey: '2026-12',
    repairs: [],
    pmSchedules: [],
    meters,
    readings,
    products: [],
    todayKey: '2026-12-05',
  });
  assert.equal(summary.electricUsage, 200);
  assert.equal(summary.electricCost, 900);
  assert.equal(summary.electricDeltaPct, 100); // 200 vs 100 = +100%
  assert.equal(summary.totalUtilityCost, 900);
});

test('computeShiftAttendanceBreakdown calculates day-shift grace period, regular hours, and OT accurately', () => {
  const dayShift = DEFAULT_WORK_SHIFTS[0]; // 08:30-17:30, break 60m, grace 5m, OT grace 15m, std 480m
  assert.equal(computeShiftStandardMinutes('08:30', '17:30', 60, false), 480);

  // Check-in 08:34 (within 5m grace) & check-out 19:00 -> ON_TIME, 1h30m OT
  const withOt = computeShiftAttendanceBreakdown({
    workDate: '2026-12-05',
    loginAt: '2026-12-05 08:34:00',
    logoutAt: '2026-12-05 19:00:00',
    shift: dayShift,
  });
  assert.equal(withOt.punctuality, 'ON_TIME');
  assert.equal(withOt.lateMinutes, 0);
  assert.equal(withOt.otMinutes, 90);
  assert.equal(withOt.regularMinutes, 476); // net 566m - 90m OT

  // Check-in 08:42 (12m after start > 5m grace) & check-out 17:40 (within 15m OT grace -> 0 OT)
  const lateNoOt = computeShiftAttendanceBreakdown({
    workDate: '2026-12-05',
    loginAt: '2026-12-05 08:42:00',
    logoutAt: '2026-12-05 17:40:00',
    shift: dayShift,
  });
  assert.equal(lateNoOt.punctuality, 'LATE');
  assert.equal(lateNoOt.lateMinutes, 12);
  assert.equal(lateNoOt.otMinutes, 0);
  assert.equal(lateNoOt.regularMinutes, 478);
});

test('computeShiftAttendanceBreakdown & isWithinOvernightShiftWindow support Is_Overnight: true across midnight', () => {
  const nightShift = DEFAULT_WORK_SHIFTS[2]; // 22:00-07:00, isOvernight: true, break 60m, grace 10m
  assert.equal(nightShift.isOvernight, true);
  assert.equal(computeShiftStandardMinutes('22:00', '07:00', 60, true), 480);

  // Check-in 22:00, check-out 08:30 next morning -> ON_TIME, 8h regular + 1.5h OT
  const overnightOt = computeShiftAttendanceBreakdown({
    workDate: '2026-12-05',
    loginAt: '2026-12-05 22:00:00',
    logoutAt: '2026-12-06 08:30:00',
    shift: nightShift,
  });
  assert.equal(overnightOt.isOvernight, true);
  assert.equal(overnightOt.punctuality, 'ON_TIME');
  assert.equal(overnightOt.netWorkMinutes, 570); // 10.5h - 1h break = 9.5h
  assert.equal(overnightOt.regularMinutes, 480); // 8h regular
  assert.equal(overnightOt.otMinutes, 90); // 1.5h OT

  // Late check-in after midnight (00:10 next day)
  const lateAfterMidnight = computeShiftAttendanceBreakdown({
    workDate: '2026-12-05',
    loginAt: '2026-12-06 00:10:00',
    logoutAt: '2026-12-06 07:00:00',
    shift: nightShift,
  });
  assert.equal(lateAfterMidnight.punctuality, 'LATE');
  assert.equal(lateAfterMidnight.lateMinutes, 130);

  // Overnight shift remains active across midnight (07:30 next day) without false AUTO_CLOSED
  const activeNightLog = {
    workDate: '2026-12-05',
    loginAt: '2026-12-05 22:00:00',
    isOvernight: true,
  };
  const nextMorningMs = Date.parse('2026-12-06T07:30:00+07:00');
  const expiredNextNightMs = Date.parse('2026-12-06T20:00:00+07:00');
  assert.equal(isWithinOvernightShiftWindow(activeNightLog, nextMorningMs, 18), true);
  assert.equal(isWithinOvernightShiftWindow(activeNightLog, expiredNextNightMs, 18), false);
});

test('partitionAttendanceForArchive preserves WORKING rows and archives overflow beyond 500 rows', () => {
  assert.equal(ATTENDANCE_ARCHIVE_THRESHOLD, 500);
  const logs: AttendanceLog[] = [];
  for (let i = 1; i <= 520; i++) {
    const isWorking = i <= 3;
    const day = String(1 + (i % 28)).padStart(2, '0');
    const hour = String(i % 24).padStart(2, '0');
    const min = String(i % 60).padStart(2, '0');
    logs.push({
      id: `ATT-${String(i).padStart(4, '0')}`,
      employeeId: 'EMP-001',
      employeeName: 'ช่างทดสอบ',
      role: 'Staff',
      workDate: `2026-11-${day}`,
      loginAt: `2026-${isWorking ? '12' : '11'}-${day} ${hour}:${min}:00`,
      logoutAt: isWorking ? '' : `2026-11-${day} 17:30:00`,
      workMinutes: isWorking ? 0 : 480,
      workDuration: isWorking ? '' : '8 ชม.',
      status: isWorking ? 'WORKING' : 'COMPLETED',
      note: '',
    });
  }

  const result = partitionAttendanceForArchive(logs, 500);
  assert.equal(result.activeLogs.length, 500);
  assert.equal(result.archivedLogs.length, 20);
  assert.equal(result.movedCount, 20);
  assert.equal(result.activeLogs.filter((l) => l.status === 'WORKING').length, 3);
  assert.equal(result.archivedLogs.filter((l) => l.status === 'WORKING').length, 0);
});

test('ensureDepartmentSynced & getMergedDepartmentOptions auto-sync new departments and permissions', () => {
  const initial = buildInitialDepartments();
  const res1 = ensureDepartmentSynced(initial, {
    name: 'ฝ่ายพลังงานโซลาร์เซลล์',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'staff', 'strack'],
    defaultShiftId: 'SHIFT-NIGHT',
  });
  assert.equal(res1.created, true);
  assert.equal(res1.department.name, 'ฝ่ายพลังงานโซลาร์เซลล์');
  assert.equal(res1.department.defaultShiftId, 'SHIFT-NIGHT');
  assert.deepEqual(res1.department.defaultPermissions, ['home', 'staff', 'strack']);

  const res2 = ensureDepartmentSynced(res1.departments, {
    name: 'ฝ่ายพลังงานโซลาร์เซลล์',
    defaultPermissions: ['home', 'staff', 'strack', 'summary'],
  });
  assert.equal(res2.created, false);
  assert.equal(res2.departments.length, res1.departments.length);
  assert.deepEqual(res2.department.defaultPermissions, ['home', 'staff', 'strack', 'summary']);

  const options = getMergedDepartmentOptions(res2.departments);
  assert.equal(options.includes('ฝ่ายพลังงานโซลาร์เซลล์'), true);
});

test('buildPromptPayPayload generates valid EMVCo BOT PromptPay QR payload with CRC-16', () => {
  const mobile = sanitizePromptPayTarget('081-234-5678');
  assert.equal(mobile.type, 'MOBILE');
  assert.equal(mobile.formattedValue, '0066812345678');

  const dynamicPayload = buildPromptPayPayload('0812345678', 1500.5);
  assert.equal(dynamicPayload.includes('010212'), true); // Dynamic QR
  assert.equal(dynamicPayload.includes('A000000677010111'), true); // BOT AID
  assert.equal(dynamicPayload.includes('54071500.50'), true); // Tag 54 exact amount
  const body = dynamicPayload.slice(0, -4);
  const crc = dynamicPayload.slice(-4);
  assert.equal(crc16CcittFalse(body), crc);

  const taxPayload = buildPromptPayPayload('0105559123456');
  assert.equal(taxPayload.includes('010211'), true); // Static QR without amount
  assert.equal(taxPayload.includes('02130105559123456'), true); // Tax ID sub-tag 02
});

test('computeRepairSlaStatus computes SAFE, WARNING, BREACHED, and COMPLETED states with MA contract SLA', () => {
  const contract: MAContract = {
    id: 'MA-001',
    contractNo: 'MA-2026-001',
    customerName: 'บจก. กาแล็กซี ทาวเวอร์',
    customerCompany: 'บจก. กาแล็กซี ทาวเวอร์',
    customerPhone: '02-111-2222',
    title: 'สัญญาดูแลระบบปรับอากาศรายปี',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    annualFee: 180000,
    visitQuota: 12,
    visitsUsed: 3,
    slaHours: 4,
    assetIds: ['AST-001'],
    status: 'ACTIVE',
    createdBy: 'Admin',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };

  const baseTicket: RepairTicket = {
    id: 'JOB-SLA-1',
    timestamp: '2026-12-05T08:00:00+07:00',
    description: 'แอร์ไม่เย็น',
    imageUrls: [],
    name: 'คุณสมชาย',
    company: 'บจก. กาแล็กซี ทาวเวอร์',
    customerPhone: '0811112222',
    department: 'ชั้น 5',
    issueGroup: 'ระบบปรับอากาศ (แอร์)',
    priority: 'ปกติ',
    status: 'กำลังดำเนินการ',
    technician: 'ช่างเอ',
    note: '',
    completedAt: '',
    history: [],
    updatedAt: '2026-12-05T08:00:00+07:00',
    assetId: 'AST-001',
  };

  // 1 hour elapsed out of 4h MA SLA -> SAFE (3h left)
  const safe = computeRepairSlaStatus(baseTicket, [contract], Date.parse('2026-12-05T09:00:00+07:00'));
  assert.equal(safe.slaHours, 4);
  assert.equal(safe.contractNo, 'MA-2026-001');
  assert.equal(safe.state, 'SAFE');

  // 3h30m elapsed out of 4h -> WARNING (30m left <= 25%)
  const warning = computeRepairSlaStatus(baseTicket, [contract], Date.parse('2026-12-05T11:30:00+07:00'));
  assert.equal(warning.state, 'WARNING');

  // 4h30m elapsed -> BREACHED
  const breached = computeRepairSlaStatus(baseTicket, [contract], Date.parse('2026-12-05T12:30:00+07:00'));
  assert.equal(breached.state, 'BREACHED');

  // Completed within SLA -> COMPLETED
  const completed = computeRepairSlaStatus(
    { ...baseTicket, status: 'ดำเนินการเสร็จสิ้น', completedAt: '2026-12-05T10:30:00+07:00' },
    [contract],
    Date.parse('2026-12-05T13:00:00+07:00')
  );
  assert.equal(completed.state, 'COMPLETED');
  assert.equal(completed.remainingMs > 0, true);
});

test('optimizeJobDispatchRoute orders open GPS jobs efficiently and generates Google Maps URL', () => {
  const jobs: RepairTicket[] = [
    {
      id: 'JOB-FAR',
      timestamp: '2026-12-05T08:00:00+07:00',
      description: 'เบรกเกอร์ทริป',
      imageUrls: [],
      name: 'ลูกค้า A',
      customerPhone: '0810000001',
      department: 'บางนา',
      issueGroup: 'ระบบไฟฟ้า',
      priority: 'ปกติ',
      status: 'รอดำเนินการ',
      technician: '',
      note: '',
      completedAt: '',
      history: [],
      updatedAt: '2026-12-05T08:00:00+07:00',
      gpsCheckIn: { lat: 13.6682, lng: 100.6043, at: '2026-12-05T08:00:00Z', by: 'ช่างเอ' },
    },
    {
      id: 'JOB-NEAR',
      timestamp: '2026-12-05T08:10:00+07:00',
      description: 'แอร์ห้องเซิร์ฟเวอร์ดับ',
      imageUrls: [],
      name: 'ลูกค้า B',
      customerPhone: '0810000002',
      department: 'อนุสาวรีย์',
      issueGroup: 'ระบบปรับอากาศ (แอร์)',
      priority: 'ด่วนมาก',
      status: 'รอดำเนินการ',
      technician: '',
      note: '',
      completedAt: '',
      history: [],
      updatedAt: '2026-12-05T08:10:00+07:00',
      gpsCheckIn: { lat: 13.7649, lng: 100.5383, at: '2026-12-05T08:10:00Z', by: 'ช่างบี' },
    },
    {
      id: 'JOB-DONE',
      timestamp: '2026-12-05T07:00:00+07:00',
      description: 'เสร็จแล้ว',
      imageUrls: [],
      name: 'ลูกค้า C',
      customerPhone: '0810000003',
      department: 'สาทร',
      issueGroup: 'ระบบประปา',
      priority: 'ปกติ',
      status: 'ดำเนินการเสร็จสิ้น',
      technician: 'ช่างเอ',
      note: '',
      completedAt: '2026-12-05T09:00:00+07:00',
      history: [],
      updatedAt: '2026-12-05T09:00:00+07:00',
    },
  ];

  const route = optimizeJobDispatchRoute({
    tickets: jobs,
    originLat: 13.7563,
    originLng: 100.5018,
  });

  assert.equal(route.stops.length, 2); // Excludes completed job
  assert.equal(route.stops[0].ticketId, 'JOB-NEAR');
  assert.equal(route.stops[1].ticketId, 'JOB-FAR');
  assert.equal(route.totalDistanceKm <= route.naiveDistanceKm, true);
  assert.equal(route.googleMapsUrl.startsWith('https://www.google.com/maps/dir/'), true);
});

test('computePredictiveAssetRisks & computeUtilityForecast flag high-risk asset and utility spike', () => {
  const assets: AssetRecord[] = [
    {
      id: 'AST-CHILLER-1',
      code: 'CH-01',
      name: 'Chiller Main 1',
      category: 'ระบบปรับอากาศ (แอร์)',
      department: 'ห้องเครื่อง B1',
      installedDate: '2019-01-10',
      warrantyUntil: '2022-01-10',
      status: 'MAINTENANCE',
      createdAt: '2019-01-10T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
  const repairs: RepairTicket[] = [1, 2, 3].map((i) => ({
    id: `JOB-CH-${i}`,
    timestamp: `2026-11-0${i}T09:00:00+07:00`,
    description: 'คอมเพรสเซอร์ตัดบ่อย',
    imageUrls: [],
    name: 'อาคารหลัก',
    customerPhone: '0800000000',
    department: 'ห้องเครื่อง B1',
    issueGroup: 'ระบบปรับอากาศ (แอร์)',
    priority: 'ด่วน',
    status: 'ดำเนินการเสร็จสิ้น',
    technician: 'ช่างเอ',
    note: '',
    completedAt: `2026-11-0${i}T12:00:00+07:00`,
    history: [],
    updatedAt: `2026-11-0${i}T12:00:00+07:00`,
    assetId: 'AST-CHILLER-1',
  }));
  const transactions: StockTransaction[] = [
    {
      id: 'TX-1',
      timestamp: '2026-11-01 10:00:00',
      sku: 'CAP-01',
      productName: 'แคปสตาร์ท',
      unit: 'ตัว',
      branch: 'คลังหลัก',
      type: 'OUT',
      qty: 6,
      signedQty: -6,
      qtyBefore: 10,
      newQty: 4,
      ref: 'JOB-CH-1',
      user: 'ช่างเอ',
      status: 'ACTIVE',
    },
  ];

  const risks = computePredictiveAssetRisks({
    assets,
    repairs,
    transactions,
    nowMs: Date.parse('2026-12-05T10:00:00+07:00'),
  });
  assert.equal(risks.length, 1);
  assert.equal(risks[0].riskLevel, 'HIGH');
  assert.equal(risks[0].riskScore >= 65, true);

  const meters: UtilityMeter[] = [
    {
      id: 'M-W1',
      code: 'W-01',
      name: 'มิเตอร์น้ำอาคาร A',
      type: 'WATER',
      location: 'ชั้น 1',
      unit: 'ลบ.ม.',
      unitRate: 18,
      lastReading: 455,
      warningThreshold: 140,
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-11-30T08:00:00.000Z',
    },
  ];
  const readings: UtilityMeterReading[] = [
    {
      id: 'R-1', meterId: 'M-W1', meterCode: 'W-01', meterName: 'มิเตอร์น้ำอาคาร A', meterType: 'WATER',
      location: 'ชั้น 1', readingDate: '2026-09-30', previousReading: 100, currentReading: 180,
      usage: 80, unit: 'ลบ.ม.', unitRate: 18, estimatedCost: 1440, anomalyFlag: 'NORMAL', recordedBy: 'ช่างเอ', createdAt: '2026-09-30T08:00:00Z',
    },
    {
      id: 'R-2', meterId: 'M-W1', meterCode: 'W-01', meterName: 'มิเตอร์น้ำอาคาร A', meterType: 'WATER',
      location: 'ชั้น 1', readingDate: '2026-10-30', previousReading: 180, currentReading: 265,
      usage: 85, unit: 'ลบ.ม.', unitRate: 18, estimatedCost: 1530, anomalyFlag: 'NORMAL', recordedBy: 'ช่างเอ', createdAt: '2026-10-30T08:00:00Z',
    },
    {
      id: 'R-3', meterId: 'M-W1', meterCode: 'W-01', meterName: 'มิเตอร์น้ำอาคาร A', meterType: 'WATER',
      location: 'ชั้น 1', readingDate: '2026-11-30', previousReading: 265, currentReading: 455,
      usage: 190, unit: 'ลบ.ม.', unitRate: 18, estimatedCost: 3420, anomalyFlag: 'HIGH_SPIKE', recordedBy: 'ช่างเอ', createdAt: '2026-11-30T08:00:00Z',
    },
  ];
  const forecasts = computeUtilityForecast(meters, readings);
  assert.equal(forecasts.length, 1);
  assert.equal(forecasts[0].anomalyRisk, 'HIGH');
  assert.equal(forecasts[0].predictedNextUsage > 140, true);
});

test('buildStandardCompanyDepartmentConfigs provides 8 corporate departments & normalizeGranularPermissions enforces Admin defaults', () => {
  const depts = buildStandardCompanyDepartmentConfigs();
  assert.equal(depts.length, 8);
  assert.equal(depts.some((d) => d.name === 'ฝ่ายบัญชีและการเงิน'), true);
  assert.equal(depts.some((d) => d.name === 'ฝ่ายคลังอะไหล่และจัดซื้อ'), true);

  const adminPerms = normalizeGranularPermissions({ assignedJobsOnly: true, canDeleteRecords: false }, 'Admin');
  assert.equal(adminPerms.assignedJobsOnly, false);
  assert.equal(adminPerms.canDeleteRecords, true);
  assert.equal(adminPerms.canViewAuditLogs, true);

  const fieldTechPerms = normalizeGranularPermissions({ assignedJobsOnly: true }, 'Staff');
  assert.equal(fieldTechPerms.assignedJobsOnly, true);
  assert.equal(fieldTechPerms.canApprovePR, false);
});

test('mobile phone notifications cover all 6 system modules and respect per-module toggles', () => {
  assert.equal(getNotificationModuleKey('gps_checkin'), 'repairs');
  assert.equal(getNotificationModuleKey('backup'), 'repairs');
  assert.equal(getNotificationModuleKey('stock_transfer'), 'stock');
  assert.equal(getNotificationModuleKey('procurement'), 'stock');
  assert.equal(getNotificationModuleKey('attendance'), 'attendance');
  assert.equal(getNotificationModuleKey('billing'), 'finance');
  assert.equal(getNotificationModuleKey('contract'), 'finance');
  assert.equal(getNotificationModuleKey('expense'), 'finance');
  assert.equal(getNotificationModuleKey('utility_meter'), 'pmUtilities');
  assert.equal(getNotificationModuleKey('asset'), 'pmUtilities');
  assert.equal(getNotificationModuleKey('department'), 'system');
  assert.equal(getNotificationModuleKey('system'), 'system');

  assert.equal(isNotificationEnabledForPrefs('attendance', DEFAULT_PUSH_PREFS), true);
  assert.equal(isNotificationEnabledForPrefs('billing', DEFAULT_PUSH_PREFS), true);
  assert.equal(
    isNotificationEnabledForPrefs('attendance', {
      ...DEFAULT_PUSH_PREFS,
      categories: { ...DEFAULT_PUSH_PREFS.categories, attendance: false },
    }),
    false
  );
  assert.equal(
    isNotificationEnabledForPrefs('billing', {
      ...DEFAULT_PUSH_PREFS,
      categories: { ...DEFAULT_PUSH_PREFS.categories, finance: false },
    }),
    false
  );
  assert.equal(
    isNotificationEnabledForPrefs('test', { ...DEFAULT_PUSH_PREFS, enabled: false }),
    false
  );
});



