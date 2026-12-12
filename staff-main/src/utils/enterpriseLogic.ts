import type {
  AppPermissionKey,
  AssetRecord,
  DepartmentConfig,
  GranularPermissions,
  MAContract,
  PredictiveAssetRisk,
  RepairPriority,
  RepairTicket,
  RouteOptimizationResult,
  RouteOptimizationStop,
  SlaCountdownInfo,
  StockTransaction,
  UserAccessRole,
  UtilityForecastItem,
  UtilityMeter,
  UtilityMeterReading,
  WarehouseLocation,
} from '../types/index.ts';
import { parseRepairTimestampMs } from './repairLogic.ts';

/**
 * Standard 1-Company Corporate Departments (8 departments)
 * Balanced for engineering / facility service companies with clear role-based presets.
 */
export const STANDARD_COMPANY_DEPARTMENTS: Array<{
  name: string;
  defaultAccessRole: UserAccessRole;
  defaultPermissions: AppPermissionKey[];
  defaultGranular: GranularPermissions;
  defaultShiftId: string;
}> = [
  {
    name: 'ฝ่ายบริหาร / ผู้ดูแลระบบ',
    defaultAccessRole: 'Admin',
    defaultPermissions: [
      'home',
      'form',
      'customer',
      'staff',
      'portal',
      'strack',
      'quotations',
      'summary',
      'employees',
      'settings',
    ],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: true,
      canViewFinancials: true,
      canViewAuditLogs: true,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายวิศวกรรมและซ่อมบำรุง',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'staff', 'form', 'portal', 'strack', 'summary'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายปฏิบัติการและบริการภาคสนาม',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'staff', 'form', 'portal'],
    defaultGranular: {
      assignedJobsOnly: true,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายคลังอะไหล่และจัดซื้อ',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'strack', 'staff', 'portal', 'summary'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: false,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายบัญชีและการเงิน',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'quotations', 'summary', 'portal'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: true,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายขายและบริการลูกค้า',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'form', 'customer', 'portal', 'quotations'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายบุคคลและธุรการ (HR)',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'employees', 'portal', 'summary'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
  {
    name: 'ฝ่ายไอทีและระบบสารสนเทศ',
    defaultAccessRole: 'Staff',
    defaultPermissions: ['home', 'staff', 'form', 'portal', 'settings', 'summary'],
    defaultGranular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
    },
    defaultShiftId: 'SHIFT-DAY',
  },
];

export const DEFAULT_WAREHOUSES: WarehouseLocation[] = [
  {
    id: 'WH-MAIN',
    code: 'MAIN',
    name: 'คลังอะไหล่หลัก (สำนักงานใหญ่)',
    type: 'MAIN',
    address: 'คลังกลาง',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'WH-SITE-A',
    code: 'SITE-A',
    name: 'คลังประจำไซต์งาน (อาคารหลัก)',
    type: 'SITE',
    address: 'ห้องเครื่องชั้น B1',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'WH-VAN-01',
    code: 'VAN-01',
    name: 'รถช่างภาคสนาม คันที่ 1',
    type: 'TECH_VAN',
    address: 'หน่วยบริการเคลื่อนที่',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export const GRANULAR_ROLE_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  accessRole: UserAccessRole;
  permissions: AppPermissionKey[];
  granular: GranularPermissions;
}> = [
  {
    id: 'field_tech',
    label: 'ช่างภาคสนาม (เห็นเฉพาะงานตน)',
    description: 'เห็นเฉพาะงานที่รับผิดชอบ/งานรอรับ ไม่เห็นราคาและต้นทุน',
    accessRole: 'Staff',
    permissions: ['home', 'staff', 'form', 'portal', 'settings'],
    granular: {
      assignedJobsOnly: true,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
      canUseEngHelper: true,
      canUseObd2: false,
    },
  },
  {
    id: 'lead_tech',
    label: 'หัวหน้าช่าง / วิศวกร',
    description: 'เห็นงานทั้งหมด จัดคิวงาน คุมทีม/ตารางกะ เบิกอะไหล่ ใช้ EngHelper/OBD2 และดูรายงานได้',
    accessRole: 'Dept Head',
    permissions: ['home', 'staff', 'form', 'portal', 'strack', 'summary', 'employees', 'settings'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
      canUseEngHelper: true,
      canUseObd2: true,
    },
  },
  {
    id: 'accounting',
    label: 'ฝ่ายบัญชีและการเงิน',
    description: 'เห็นใบเสนอราคา ใบวางบิล กำไร-ขาดทุน แก้ไขราคาและอนุมัติ PR ได้',
    accessRole: 'Staff',
    permissions: ['home', 'quotations', 'summary', 'portal', 'settings'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: true,
      canUseEngHelper: false,
      canUseObd2: false,
    },
  },
  {
    id: 'warehouse',
    label: 'ฝ่ายคลังอะไหล่และจัดซื้อ',
    description: 'จัดการคลังย่อย โอนสต็อก สร้าง/อนุมัติใบขอซื้อ PR/PO',
    accessRole: 'Staff',
    permissions: ['home', 'strack', 'staff', 'portal', 'summary', 'settings'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: false,
      canUseEngHelper: false,
      canUseObd2: false,
    },
  },
  {
    id: 'admin',
    label: 'ผู้ดูแลระบบ (Full Access)',
    description: 'สิทธิ์เต็มทุกเมนู ลบข้อมูล อนุมัติ ตั้งค่าแพ็กเกจ และตรวจสอบ Audit Logs ได้',
    accessRole: 'Admin',
    permissions: [
      'home',
      'form',
      'customer',
      'staff',
      'portal',
      'strack',
      'quotations',
      'summary',
      'employees',
      'settings',
    ],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: true,
      canViewFinancials: true,
      canViewAuditLogs: true,
      canUseEngHelper: true,
      canUseObd2: true,
    },
  },
];

export interface CareerTrackPreset {
  id: string;
  label: string;
  shortLabel: string;
  accessRole: UserAccessRole;
  defaultShiftId: string;
  permissions: AppPermissionKey[];
  granular: GranularPermissions;
  keywords: RegExp;
}

export const CAREER_TRACK_PRESETS: CareerTrackPreset[] = [
  {
    id: 'exec_admin',
    label: 'ฝ่ายบริหาร / Admin',
    shortLabel: 'บริหาร / Admin',
    accessRole: 'Admin',
    defaultShiftId: 'SHIFT-DAY',
    permissions: [
      'home',
      'form',
      'customer',
      'staff',
      'portal',
      'strack',
      'quotations',
      'summary',
      'employees',
      'settings',
    ],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: true,
      canViewFinancials: true,
      canViewAuditLogs: true,
    },
    keywords: /บริหาร|ผู้ดูแล|admin|owner|ผู้บริหาร|กรรมการ|md|ceo|exec/i,
  },
  {
    id: 'engineering_head',
    label: 'หัวหน้า / วิศวกร / อาคาร / ซ่อมบำรุง',
    shortLabel: 'หัวหน้า / อาคาร / ซ่อมบำรุง',
    accessRole: 'Dept Head',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'staff', 'form', 'portal', 'strack', 'summary', 'employees'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
    },
    keywords: /หัวหน้า|วิศวกร|อาคาร|ซ่อมบำรุง|ช่าง|engineer|maintenance|facility|building|supervisor|head/i,
  },
  {
    id: 'field_ops',
    label: 'ภาคสนาม / ช่างบริการ',
    shortLabel: 'ภาคสนาม',
    accessRole: 'Staff',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'staff', 'form', 'portal'],
    granular: {
      assignedJobsOnly: true,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    keywords: /ภาคสนาม|ปฏิบัติการ|field|service|site|หน้างาน|ติดตั้ง/i,
  },
  {
    id: 'warehouse_pr',
    label: 'คลังอะไหล่ / จัดซื้อ',
    shortLabel: 'คลัง / จัดซื้อ',
    accessRole: 'Staff',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'strack', 'staff', 'portal', 'summary'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: false,
    },
    keywords: /คลัง|สต็อก|อะไหล่|จัดซื้อ|พัสดุ|warehouse|stock|procure|inventory|supply/i,
  },
  {
    id: 'accounting_fin',
    label: 'บัญชี / การเงิน',
    shortLabel: 'บัญชี / การเงิน',
    accessRole: 'Staff',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'quotations', 'summary', 'portal'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: true,
      canViewAuditLogs: true,
    },
    keywords: /บัญชี|การเงิน|finance|account|billing|payroll|audit/i,
  },
  {
    id: 'sales_cs',
    label: 'ขาย / บริการลูกค้า',
    shortLabel: 'ขาย / ลูกค้า',
    accessRole: 'Staff',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'form', 'customer', 'portal', 'quotations'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: false,
    },
    keywords: /ขาย|ลูกค้า|การตลาด|sale|customer|crm|cs|front|ต้อนรับ/i,
  },
  {
    id: 'it_system',
    label: 'ไอที / ระบบสารสนเทศ (IT)',
    shortLabel: 'ไอที / IT',
    accessRole: 'Dept Head',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'staff', 'form', 'portal', 'settings', 'summary'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
    },
    keywords: /ไอที|สารสนเทศ|ระบบ|\bit\b|tech|network|software|cyber/i,
  },
  {
    id: 'hr_admin',
    label: 'บุคคล / ธุรการ (HR)',
    shortLabel: 'HR / บุคคล',
    accessRole: 'Dept Head',
    defaultShiftId: 'SHIFT-DAY',
    permissions: ['home', 'employees', 'portal', 'summary'],
    granular: {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: false,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
    },
    keywords: /บุคคล|ทรัพยากร|ธุรการ|\bhr\b|people|human|office/i,
  },
];

export function normalizeGranularPermissions(
  input: Partial<GranularPermissions> | undefined | null,
  accessRole: UserAccessRole
): GranularPermissions {
  if (accessRole === 'Admin') {
    return {
      assignedJobsOnly: false,
      canEditPrices: true,
      canApprovePR: true,
      canDeleteRecords: true,
      canViewFinancials: true,
      canViewAuditLogs: true,
      canUseEngHelper: true,
      canUseObd2: true,
    };
  }
  if (!input && accessRole === 'Dept Head') {
    return {
      assignedJobsOnly: false,
      canEditPrices: false,
      canApprovePR: true,
      canDeleteRecords: false,
      canViewFinancials: false,
      canViewAuditLogs: true,
      canUseEngHelper: true,
      canUseObd2: true,
    };
  }
  const defaultEngHelper = true;
  const defaultObd2 = accessRole === 'Dept Head';
  return {
    assignedJobsOnly: Boolean(input?.assignedJobsOnly),
    canEditPrices: Boolean(input?.canEditPrices),
    canApprovePR: Boolean(input?.canApprovePR),
    canDeleteRecords: Boolean(input?.canDeleteRecords),
    canViewFinancials: Boolean(input?.canViewFinancials),
    canViewAuditLogs: Boolean(input?.canViewAuditLogs),
    canUseEngHelper:
      input?.canUseEngHelper !== undefined ? Boolean(input.canUseEngHelper) : defaultEngHelper,
    canUseObd2: input?.canUseObd2 !== undefined ? Boolean(input.canUseObd2) : defaultObd2,
  };
}

/**
 * Infers default role, menu permissions, granular RBAC, and shift from a department name
 * and/or explicitly selected role level ('Admin' | 'Dept Head' | 'Staff').
 */
export function inferDepartmentRolePreset(
  deptName: string,
  explicitRole?: UserAccessRole
): {
  presetId: string;
  accessRole: UserAccessRole;
  permissions: AppPermissionKey[];
  granular: GranularPermissions;
  defaultShiftId: string;
} {
  const cleaned = String(deptName || '').trim();
  const matched =
    CAREER_TRACK_PRESETS.find((p) => p.keywords.test(cleaned)) || CAREER_TRACK_PRESETS[2];

  const finalRole: UserAccessRole = explicitRole || matched.accessRole;

  if (finalRole === 'Admin') {
    const adminPreset = CAREER_TRACK_PRESETS[0];
    return {
      presetId: adminPreset.id,
      accessRole: 'Admin',
      permissions: [...adminPreset.permissions],
      granular: { ...adminPreset.granular },
      defaultShiftId: 'SHIFT-DAY',
    };
  }

  if (finalRole === 'Dept Head') {
    const perms = Array.from(new Set<AppPermissionKey>([...matched.permissions, 'employees', 'summary']));
    return {
      presetId: matched.id,
      accessRole: 'Dept Head',
      permissions: perms,
      granular: {
        ...matched.granular,
        assignedJobsOnly: false,
        canApprovePR: true,
        canViewAuditLogs: true,
      },
      defaultShiftId: matched.defaultShiftId || 'SHIFT-DAY',
    };
  }

  // Staff level: inherit track permissions (strip admin-only settings unless IT)
  const staffPerms =
    matched.id === 'exec_admin'
      ? (['home', 'staff', 'form', 'portal'] as AppPermissionKey[])
      : matched.permissions.filter((k) => k !== 'settings' || matched.id === 'it_system');
  return {
    presetId: matched.id,
    accessRole: 'Staff',
    permissions: staffPerms.length > 0 ? staffPerms : ['home', 'staff', 'form', 'portal'],
    granular:
      matched.id === 'exec_admin'
        ? normalizeGranularPermissions(undefined, 'Staff')
        : { ...matched.granular, canDeleteRecords: false },
    defaultShiftId: matched.defaultShiftId || 'SHIFT-DAY',
  };
}

/**
 * Synchronizes menu permissions & Granular RBAC when the user clicks an Access Role level
 * ('Staff' | 'Dept Head' | 'Admin') so Dept Head never retains conflicting Staff flags
 * (such as assignedJobsOnly: true), while allowing subsequent manual toggles to be preserved.
 */
export function syncAccessRoleSelection(params: {
  nextRole: UserAccessRole;
  department?: string;
}): {
  accessRole: UserAccessRole;
  permissions: AppPermissionKey[];
  granular: GranularPermissions;
  matchedPresetId: string | null;
} {
  const { nextRole, department = '' } = params;
  if (nextRole === 'Admin') {
    const adminPreset = GRANULAR_ROLE_PRESETS.find((p) => p.id === 'admin')!;
    return {
      accessRole: 'Admin',
      permissions: [...adminPreset.permissions],
      granular: { ...adminPreset.granular },
      matchedPresetId: 'admin',
    };
  }

  if (nextRole === 'Dept Head') {
    const inferred = inferDepartmentRolePreset(department, 'Dept Head');
    const leadPreset = GRANULAR_ROLE_PRESETS.find((p) => p.id === 'lead_tech')!;
    const mergedPerms = Array.from(
      new Set<AppPermissionKey>([...inferred.permissions, 'employees', 'summary', 'settings'])
    );
    return {
      accessRole: 'Dept Head',
      permissions: mergedPerms,
      granular: {
        ...leadPreset.granular,
        ...inferred.granular,
        assignedJobsOnly: false,
        canApprovePR: true,
        canViewAuditLogs: true,
        canUseEngHelper: true,
        canUseObd2: true,
      },
      matchedPresetId: inferred.presetId === 'engineering_head' ? 'lead_tech' : null,
    };
  }

  // Staff level: sync from department track without leaving Admin/Dept-Head elevated flags
  const inferred = inferDepartmentRolePreset(department, 'Staff');
  const perms = Array.from(new Set<AppPermissionKey>([...inferred.permissions, 'settings']));
  const normalizedGranular = normalizeGranularPermissions(
    {
      ...inferred.granular,
      canDeleteRecords: false,
    },
    'Staff'
  );
  return {
    accessRole: 'Staff',
    permissions: perms,
    granular: normalizedGranular,
    matchedPresetId:
      inferred.presetId === 'accounting_fin'
        ? 'accounting'
        : inferred.presetId === 'warehouse_pr'
          ? 'warehouse'
          : inferred.presetId === 'field_ops'
            ? 'field_tech'
            : null,
  };
}

/**
 * Applies a named Granular Role Preset ('field_tech', 'lead_tech', 'accounting', 'warehouse', 'admin')
 * keeping accessRole, menu permissions, and Granular RBAC 100% synchronized.
 */
export function applyGranularRolePreset(presetId: string): {
  presetId: string;
  accessRole: UserAccessRole;
  permissions: AppPermissionKey[];
  granular: GranularPermissions;
} | null {
  const preset = GRANULAR_ROLE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;
  return {
    presetId: preset.id,
    accessRole: preset.accessRole,
    permissions: Array.from(new Set<AppPermissionKey>([...preset.permissions, 'settings'])),
    granular: {
      ...normalizeGranularPermissions(preset.granular, preset.accessRole),
      ...preset.granular,
    },
  };
}

/**
 * Automatically repairs legacy department configs (specifically DEPT-009 ฝ่ายอาคาร
 * and DEPT-010 Admin/System) without deleting or renaming existing entries.
 */
export function repairLegacyDepartments(departments: DepartmentConfig[]): DepartmentConfig[] {
  if (!Array.isArray(departments)) return [];
  return departments.map((dept) => {
    const idUpper = String(dept.id || '').trim().toUpperCase();
    const nameLower = String(dept.name || '').trim().toLowerCase();

    // Fix DEPT-010 -> Admin + SHIFT-DAY + full permissions & granular
    if (
      idUpper === 'DEPT-010' ||
      (dept.defaultAccessRole === 'Admin' && (!dept.defaultGranular || !dept.defaultShiftId))
    ) {
      const adminPreset = CAREER_TRACK_PRESETS[0];
      return {
        ...dept,
        defaultAccessRole: 'Admin',
        defaultShiftId: 'SHIFT-DAY',
        defaultPermissions: [...adminPreset.permissions],
        defaultGranular: { ...adminPreset.granular },
      };
    }

    // Backfill DEPT-009 (ฝ่ายอาคาร) or any department missing defaultGranular
    if (idUpper === 'DEPT-009' || !dept.defaultGranular) {
      const inferred = inferDepartmentRolePreset(
        dept.name || (idUpper === 'DEPT-009' ? 'ฝ่ายอาคาร' : ''),
        dept.defaultAccessRole === 'Dept Head'
          ? 'Dept Head'
          : nameLower.includes('อาคาร') && dept.defaultAccessRole === 'Staff'
            ? 'Staff'
            : dept.defaultAccessRole
      );
      return {
        ...dept,
        defaultShiftId: dept.defaultShiftId || inferred.defaultShiftId || 'SHIFT-DAY',
        defaultPermissions:
          Array.isArray(dept.defaultPermissions) && dept.defaultPermissions.length > 0
            ? dept.defaultPermissions
            : inferred.permissions,
        defaultGranular: dept.defaultGranular
          ? normalizeGranularPermissions(dept.defaultGranular, dept.defaultAccessRole)
          : inferred.granular,
      };
    }

    return {
      ...dept,
      defaultShiftId: dept.defaultShiftId || 'SHIFT-DAY',
      defaultGranular: normalizeGranularPermissions(dept.defaultGranular, dept.defaultAccessRole),
    };
  });
}

/**
 * Formats milliseconds into HH:MM:SS or Xd HH:MM for SLA countdown timers.
 */
export function formatCountdownMs(ms: number): string {
  const abs = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = abs % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) {
    return `${days} วัน ${pad(hours)}:${pad(mins)} ชม.`;
  }
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

/**
 * Computes real-time SLA Countdown & Breach Warning for a RepairTicket.
 * Matches linked MA Contract (`maContractId`, `assetId`, or company/customer name),
 * or falls back to standard priority SLA (ด่วนมาก=4h, ด่วน=12h, ปกติ=24h).
 */
export function computeRepairSlaStatus(
  ticket: RepairTicket,
  contracts: MAContract[] = [],
  nowMs = Date.now()
): SlaCountdownInfo {
  const activeContracts = contracts.filter((c) => c.status === 'ACTIVE');
  let matchedContract: MAContract | undefined;

  if (ticket.maContractId) {
    matchedContract = activeContracts.find((c) => c.id === ticket.maContractId);
  }
  if (!matchedContract && ticket.assetId) {
    matchedContract = activeContracts.find((c) => (c.assetIds || []).includes(ticket.assetId!));
  }
  if (!matchedContract) {
    const custKey = (ticket.company || ticket.name || '').trim().toLowerCase();
    if (custKey && custKey.length >= 2) {
      matchedContract = activeContracts.find(
        (c) =>
          (c.customerCompany && c.customerCompany.trim().toLowerCase() === custKey) ||
          c.customerName.trim().toLowerCase() === custKey
      );
    }
  }

  const defaultHoursByPriority: Record<RepairPriority, number> = {
    'ด่วนมาก': 4,
    'ด่วน': 12,
    'ปกติ': 24,
  };
  const slaHours =
    matchedContract?.slaHours && matchedContract.slaHours > 0
      ? matchedContract.slaHours
      : defaultHoursByPriority[ticket.priority || 'ปกติ'] || 24;

  const startedAtMs =
    parseRepairTimestampMs(ticket.timestamp) ||
    Date.parse(ticket.updatedAt || '') ||
    nowMs;
  const totalWindowMs = slaHours * 3600 * 1000;
  const deadlineMs = startedAtMs + totalWindowMs;

  if (ticket.status === 'ดำเนินการเสร็จสิ้น') {
    const completedMs = parseRepairTimestampMs(ticket.completedAt) || Date.parse(ticket.updatedAt || '') || nowMs;
    const diff = deadlineMs - completedMs;
    return {
      contractId: matchedContract?.id,
      contractNo: matchedContract?.contractNo,
      slaHours,
      startedAtMs,
      deadlineMs,
      remainingMs: diff,
      elapsedPct: Math.min(100, Math.round(((completedMs - startedAtMs) / totalWindowMs) * 100)),
      state: 'COMPLETED',
      label: diff >= 0 ? `ปิดงานทัน SLA (${slaHours} ชม.)` : `ปิดงานช้ากว่า SLA ${formatCountdownMs(diff)}`,
    };
  }

  const remainingMs = deadlineMs - nowMs;
  const elapsedPct = Math.max(0, Math.round(((nowMs - startedAtMs) / totalWindowMs) * 100));

  if (remainingMs <= 0) {
    return {
      contractId: matchedContract?.id,
      contractNo: matchedContract?.contractNo,
      slaHours,
      startedAtMs,
      deadlineMs,
      remainingMs,
      elapsedPct: Math.min(999, elapsedPct),
      state: 'BREACHED',
      label: `เกิน SLA ${formatCountdownMs(remainingMs)}`,
    };
  }

  // Warning when <= 25% of SLA window remains or <= 60 minutes left
  const isWarning = remainingMs <= totalWindowMs * 0.25 || remainingMs <= 60 * 60 * 1000;
  return {
    contractId: matchedContract?.id,
    contractNo: matchedContract?.contractNo,
    slaHours,
    startedAtMs,
    deadlineMs,
    remainingMs,
    elapsedPct: Math.min(99, elapsedPct),
    state: isWarning ? 'WARNING' : 'SAFE',
    label: `เหลือ ${formatCountdownMs(remainingMs)}`,
  };
}

/**
 * Haversine great-circle distance in kilometers between two GPS points.
 */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Deterministic fallback coordinate near Bangkok center for jobs without exact GPS check-in,
 * clustered stably by department name so same-building stops stay grouped together.
 */
function deriveSiteClusterCoords(
  department: string,
  originLat: number,
  originLng: number
): { lat: number; lng: number } {
  let hash = 0;
  const str = String(department || 'site').trim().toLowerCase();
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  const latOffset = (((hash & 0xff) / 255) - 0.5) * 0.08; // ~±4.4 km
  const lngOffset = ((((hash >> 8) & 0xff) / 255) - 0.5) * 0.08;
  return {
    lat: Number((originLat + latOffset).toFixed(5)),
    lng: Number((originLng + lngOffset).toFixed(5)),
  };
}

/**
 * Smart Route / Job Dispatch Optimizer (Nearest-Neighbor + 2-Opt refinement + Priority weighting).
 * Produces an ordered technician dispatch route, distance/fuel savings, and a Google Maps multi-stop URL.
 */
export function optimizeJobDispatchRoute(params: {
  tickets: RepairTicket[];
  originLat?: number;
  originLng?: number;
  avgSpeedKmh?: number;
}): RouteOptimizationResult {
  const originLat = Number.isFinite(params.originLat) ? Number(params.originLat) : 13.7563;
  const originLng = Number.isFinite(params.originLng) ? Number(params.originLng) : 100.5018;
  const avgSpeedKmh = params.avgSpeedKmh && params.avgSpeedKmh > 5 ? params.avgSpeedKmh : 28; // Bangkok traffic average

  const openJobs = params.tickets.filter((t) => t.status !== 'ดำเนินการเสร็จสิ้น');
  if (openJobs.length === 0) {
    return {
      originLat,
      originLng,
      stops: [],
      totalDistanceKm: 0,
      naiveDistanceKm: 0,
      savedDistanceKm: 0,
      estimatedDriveMinutes: 0,
      googleMapsUrl: '',
    };
  }

  const nodes = openJobs.map((t) => {
    const hasExactGps = Boolean(t.gpsCheckIn && Number.isFinite(t.gpsCheckIn.lat) && Number.isFinite(t.gpsCheckIn.lng));
    const coords = hasExactGps
      ? { lat: t.gpsCheckIn!.lat, lng: t.gpsCheckIn!.lng }
      : deriveSiteClusterCoords(t.department, originLat, originLng);
    const priorityWeight = t.priority === 'ด่วนมาก' ? 0.55 : t.priority === 'ด่วน' ? 0.8 : 1.0;
    return { ticket: t, lat: coords.lat, lng: coords.lng, hasExactGps, priorityWeight };
  });

  // Naive distance (original list order)
  let naiveDistanceKm = 0;
  let prevLat = originLat;
  let prevLng = originLng;
  for (const n of nodes) {
    naiveDistanceKm += haversineKm(prevLat, prevLng, n.lat, n.lng);
    prevLat = n.lat;
    prevLng = n.lng;
  }

  // Greedy Priority-Weighted Nearest Neighbor
  const remaining = [...nodes];
  const ordered: typeof nodes = [];
  let curLat = originLat;
  let curLng = originLng;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(curLat, curLng, remaining[i].lat, remaining[i].lng);
      const score = d * remaining[i].priorityWeight;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    const [picked] = remaining.splice(bestIdx, 1);
    ordered.push(picked);
    curLat = picked.lat;
    curLng = picked.lng;
  }

  // 2-opt local improvement pass to eliminate crossings (preserving urgent first stop if present)
  const routeDistance = (seq: typeof nodes) => {
    let total = 0;
    let la = originLat;
    let ln = originLng;
    for (const s of seq) {
      total += haversineKm(la, ln, s.lat, s.lng);
      la = s.lat;
      ln = s.lng;
    }
    return total;
  };

  let improved = true;
  let iterations = 0;
  const startIdx = ordered[0]?.ticket.priority === 'ด่วนมาก' ? 1 : 0;
  while (improved && iterations < 20) {
    improved = false;
    iterations++;
    const baseDist = routeDistance(ordered);
    for (let i = startIdx; i < ordered.length - 1; i++) {
      for (let j = i + 1; j < ordered.length; j++) {
        const candidate = [
          ...ordered.slice(0, i),
          ...ordered.slice(i, j + 1).reverse(),
          ...ordered.slice(j + 1),
        ];
        if (routeDistance(candidate) + 0.05 < baseDist) {
          ordered.splice(0, ordered.length, ...candidate);
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  const stops: RouteOptimizationStop[] = [];
  let cumulativeKm = 0;
  let pLat = originLat;
  let pLng = originLng;
  for (let i = 0; i < ordered.length; i++) {
    const node = ordered[i];
    const dist = haversineKm(pLat, pLng, node.lat, node.lng);
    cumulativeKm += dist;
    stops.push({
      order: i + 1,
      ticketId: node.ticket.id,
      department: node.ticket.department,
      issueGroup: node.ticket.issueGroup,
      description: node.ticket.description,
      priority: node.ticket.priority || 'ปกติ',
      status: node.ticket.status,
      lat: node.lat,
      lng: node.lng,
      hasExactGps: node.hasExactGps,
      distanceFromPrevKm: Number(dist.toFixed(2)),
      cumulativeKm: Number(cumulativeKm.toFixed(2)),
      etaMinutes: Math.max(5, Math.round((cumulativeKm / avgSpeedKmh) * 60) + i * 10),
    });
    pLat = node.lat;
    pLng = node.lng;
  }

  const totalDistanceKm = Number(cumulativeKm.toFixed(2));
  const roundedNaive = Number(naiveDistanceKm.toFixed(2));
  const savedDistanceKm = Number(Math.max(0, roundedNaive - totalDistanceKm).toFixed(2));
  const estimatedDriveMinutes = Math.max(5, Math.round((totalDistanceKm / avgSpeedKmh) * 60));

  // Build Google Maps multi-stop directions URL
  const dest = stops[stops.length - 1];
  const waypoints = stops
    .slice(0, Math.min(8, stops.length - 1))
    .map((s) => `${s.lat},${s.lng}`)
    .join('|');
  const googleMapsUrl =
    `https://www.google.com/maps/dir/?api=1&origin=${originLat},${originLng}` +
    `&destination=${dest.lat},${dest.lng}` +
    (waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '') +
    `&travelmode=driving`;

  return {
    originLat,
    originLng,
    stops,
    totalDistanceKm,
    naiveDistanceKm: roundedNaive,
    savedDistanceKm,
    estimatedDriveMinutes,
    googleMapsUrl,
  };
}

/**
 * Statistical Predictive Maintenance Risk Engine:
 * Scores each Asset (0..100) based on 90-day repair frequency, spare part withdrawals,
 * asset age, warranty expiration, and current status.
 */
export function computePredictiveAssetRisks(params: {
  assets: AssetRecord[];
  repairs: RepairTicket[];
  transactions: StockTransaction[];
  nowMs?: number;
}): PredictiveAssetRisk[] {
  const nowMs = params.nowMs || Date.now();
  const ninetyDaysMs = 90 * 86400 * 1000;

  return params.assets
    .filter((a) => a.status !== 'RETIRED')
    .map((asset) => {
      const keyId = asset.id.toLowerCase();
      const keyCode = asset.code.toLowerCase();
      const relatedRepairs = params.repairs.filter((r) => {
        const rid = (r.assetId || '').trim().toLowerCase();
        return rid === keyId || (keyCode && rid === keyCode);
      });
      const repairs90d = relatedRepairs.filter((r) => {
        const ts = parseRepairTimestampMs(r.timestamp) || Date.parse(r.updatedAt || '') || 0;
        return ts > 0 && nowMs - ts <= ninetyDaysMs;
      });

      const relatedJobIds = new Set(relatedRepairs.map((r) => r.id.toLowerCase()));
      const partsUsedCount = params.transactions
        .filter(
          (tx) =>
            tx.type === 'OUT' &&
            tx.status !== 'VOID' &&
            relatedJobIds.has(String(tx.ref || '').trim().toLowerCase())
        )
        .reduce((sum, tx) => sum + (Number(tx.qty) || 0), 0);

      let ageYears = 0;
      if (asset.installedDate) {
        const instMs = Date.parse(`${asset.installedDate}T00:00:00+07:00`);
        if (Number.isFinite(instMs) && instMs < nowMs) {
          ageYears = Number(((nowMs - instMs) / (365.25 * 86400 * 1000)).toFixed(1));
        }
      }

      const reasons: string[] = [];
      let score = 10;

      if (repairs90d.length >= 3) {
        score += 42;
        reasons.push(`แจ้งซ่อมซ้ำ ${repairs90d.length} ครั้งใน 90 วันล่าสุด`);
      } else if (repairs90d.length === 2) {
        score += 26;
        reasons.push(`แจ้งซ่อม 2 ครั้งใน 90 วันล่าสุด`);
      } else if (repairs90d.length === 1) {
        score += 12;
      }

      if (partsUsedCount >= 5) {
        score += 22;
        reasons.push(`มีการเบิกอะไหล่ซ่อมบำรุงสูง (${partsUsedCount} ชิ้น)`);
      } else if (partsUsedCount >= 2) {
        score += 10;
      }

      if (ageYears >= 5) {
        score += 18;
        reasons.push(`อายุการใช้งาน ${ageYears} ปี (เกิน 5 ปี ควรตรวจสภาพเชิงลึก)`);
      } else if (ageYears >= 3) {
        score += 10;
      }

      if (asset.status === 'MAINTENANCE') {
        score += 15;
        reasons.push('สถานะปัจจุบันอยู่ระหว่างซ่อมบำรุง');
      }

      if (asset.warrantyUntil) {
        const wMs = Date.parse(`${asset.warrantyUntil}T00:00:00+07:00`);
        if (Number.isFinite(wMs) && wMs < nowMs) {
          score += 8;
          reasons.push('หมดระยะรับประกันแล้ว');
        }
      }

      const finalScore = Math.min(100, Math.round(score));
      const riskLevel: 'HIGH' | 'MEDIUM' | 'LOW' =
        finalScore >= 65 ? 'HIGH' : finalScore >= 38 ? 'MEDIUM' : 'LOW';

      const recommendedAction =
        riskLevel === 'HIGH'
          ? 'ควรเปิดใบงาน PM ตรวจเช็กใหญ่และสำรองอะไหล่หลักทันทีภายใน 7 วัน'
          : riskLevel === 'MEDIUM'
            ? 'เพิ่มความถี่ตรวจเช็ก PM และติดตามอาการผิดปกติในรอบถัดไป'
            : 'ใช้งานปกติ รักษาแผน PM ตามรอบมาตรฐาน';

      return {
        assetId: asset.id,
        assetCode: asset.code,
        assetName: asset.name,
        department: asset.department,
        category: asset.category,
        repairCount90d: repairs90d.length,
        totalRepairCount: relatedRepairs.length,
        partsUsedCount,
        ageYears,
        riskScore: finalScore,
        riskLevel,
        reasons: reasons.length > 0 ? reasons : ['ยังไม่มีสัญญาณเสื่อมสภาพผิดปกติ'],
        recommendedAction,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);
}

/**
 * Trend-Weighted Utility Forecast & Z-Score Anomaly Detection for Water & Electricity meters.
 */
export function computeUtilityForecast(
  meters: UtilityMeter[],
  readings: UtilityMeterReading[]
): UtilityForecastItem[] {
  return meters
    .filter((m) => m.status === 'ACTIVE')
    .map((meter) => {
      const history = readings
        .filter((r) => r.meterId === meter.id && r.usage >= 0)
        .sort((a, b) => a.readingDate.localeCompare(b.readingDate));

      if (history.length === 0) {
        return {
          meterId: meter.id,
          meterCode: meter.code,
          meterName: meter.name,
          meterType: meter.type,
          unit: meter.unit,
          lastUsage: 0,
          avgUsage: 0,
          predictedNextUsage: 0,
          predictedNextCost: 0,
          trendPct: 0,
          anomalyRisk: 'NORMAL' as const,
          reason: 'ยังไม่มีประวัติการจดมิเตอร์',
        };
      }

      const usages = history.map((h) => h.usage);
      const lastUsage = usages[usages.length - 1];
      const avgUsage = usages.reduce((a, b) => a + b, 0) / usages.length;

      // Exponential smoothing + linear slope for next-period forecast
      let ema = usages[0];
      const alpha = 0.5;
      for (let i = 1; i < usages.length; i++) {
        ema = alpha * usages[i] + (1 - alpha) * ema;
      }
      const slope =
        usages.length >= 2
          ? (usages[usages.length - 1] - usages[Math.max(0, usages.length - 3)]) /
            Math.min(2, usages.length - 1)
          : 0;
      const predictedNextUsage = Math.max(0, Number((ema + slope * 0.35).toFixed(1)));
      const predictedNextCost = Number((predictedNextUsage * meter.unitRate).toFixed(2));
      const trendPct = avgUsage > 0 ? Math.round(((predictedNextUsage - avgUsage) / avgUsage) * 100) : 0;

      // Standard deviation / Z-score check
      const variance =
        usages.reduce((acc, u) => acc + (u - avgUsage) ** 2, 0) / Math.max(1, usages.length);
      const stdDev = Math.sqrt(variance);
      const zScore = stdDev > 0 ? (lastUsage - avgUsage) / stdDev : 0;

      let anomalyRisk: 'HIGH' | 'WATCH' | 'NORMAL' = 'NORMAL';
      let reason = 'แนวโน้มการใช้พลังงานอยู่ในเกณฑ์ปกติ';
      if (
        (meter.warningThreshold && predictedNextUsage >= meter.warningThreshold) ||
        zScore >= 1.8 ||
        trendPct >= 30
      ) {
        anomalyRisk = 'HIGH';
        reason =
          meter.type === 'WATER'
            ? `แนวโน้มใช้น้ำพุ่งสูง +${trendPct}% — แนะนำตรวจเช็กจุดท่อรั่วหรือวาล์วลูกลอย`
            : `แนวโน้มใช้ไฟพุ่งสูง +${trendPct}% — แนะนำตรวจเช็กคอมเพรสเซอร์แอร์และโหลดตู้ MDB`;
      } else if (trendPct >= 15 || zScore >= 1.1) {
        anomalyRisk = 'WATCH';
        reason = `การใช้เพิ่มสูงกว่าค่าเฉลี่ย +${trendPct}% ควรเฝ้าระวังรอบถัดไป`;
      }

      return {
        meterId: meter.id,
        meterCode: meter.code,
        meterName: meter.name,
        meterType: meter.type,
        unit: meter.unit,
        lastUsage: Number(lastUsage.toFixed(1)),
        avgUsage: Number(avgUsage.toFixed(1)),
        predictedNextUsage,
        predictedNextCost,
        trendPct,
        anomalyRisk,
        reason,
      };
    })
    .sort((a, b) => {
      const rank = { HIGH: 0, WATCH: 1, NORMAL: 2 };
      return rank[a.anomalyRisk] - rank[b.anomalyRisk] || b.trendPct - a.trendPct;
    });
}

export function buildStandardCompanyDepartmentConfigs(): DepartmentConfig[] {
  const now = new Date().toISOString();
  return STANDARD_COMPANY_DEPARTMENTS.map((dept, idx) => ({
    id: `DEPT-${String(idx + 1).padStart(3, '0')}`,
    name: dept.name,
    defaultAccessRole: dept.defaultAccessRole,
    defaultPermissions: [...dept.defaultPermissions],
    defaultGranular: { ...dept.defaultGranular },
    defaultShiftId: dept.defaultShiftId,
    active: true,
    createdAt: now,
    updatedAt: now,
  }));
}
