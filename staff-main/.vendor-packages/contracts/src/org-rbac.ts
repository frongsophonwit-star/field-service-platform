export type OrgRoleCode =
  | 'TECH'
  | 'CHIEF_ENG'
  | 'HOUSEKEEPING'
  | 'SECURITY'
  | 'FINANCE'
  | 'MANAGER'
  | 'VP'
  | 'PRESIDENT';

export interface RolePolicySpec {
  role: OrgRoleCode;
  labelTh: string;
  departmentCode: string;
  allowedTabs: string[];
  approvalLimitThb: number;
  canOverrideAttendance: boolean;
  canEditShifts: boolean;
  canApproveWorkOrder: boolean;
  canVerifyMeterRetroactive: boolean;
  canViewFinance: boolean;
  canManageRemotePolicy: boolean;
  readOnlyExecutive: boolean;
}

export const ORG_ROLE_POLICIES: Record<OrgRoleCode, RolePolicySpec> = {
  TECH: {
    role: 'TECH',
    labelTh: 'ช่างปฏิบัติการ',
    departmentCode: 'ENG',
    allowedTabs: ['work-orders', 'pm', 'meters', 'attendance', 'dispatch-calendar'],
    approvalLimitThb: 0,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: false,
    canVerifyMeterRetroactive: false,
    canViewFinance: false,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  CHIEF_ENG: {
    role: 'CHIEF_ENG',
    labelTh: 'หัวหน้าช่าง',
    departmentCode: 'ENG',
    allowedTabs: ['work-orders', 'pm', 'shifts', 'meters', 'assets', 'attendance', 'dispatch-calendar'],
    approvalLimitThb: 10000,
    canOverrideAttendance: false,
    canEditShifts: true,
    canApproveWorkOrder: true,
    canVerifyMeterRetroactive: true,
    canViewFinance: false,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  HOUSEKEEPING: {
    role: 'HOUSEKEEPING',
    labelTh: 'แม่บ้าน',
    departmentCode: 'HK',
    allowedTabs: ['cleaning-tasks', 'supplies', 'work-orders', 'attendance'],
    approvalLimitThb: 0,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: false,
    canVerifyMeterRetroactive: false,
    canViewFinance: false,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  SECURITY: {
    role: 'SECURITY',
    labelTh: 'หน่วยรักษาความปลอดภัย',
    departmentCode: 'SEC',
    allowedTabs: ['patrol', 'visitor-access', 'incidents', 'attendance'],
    approvalLimitThb: 0,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: false,
    canVerifyMeterRetroactive: false,
    canViewFinance: false,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  FINANCE: {
    role: 'FINANCE',
    labelTh: 'ฝ่ายบัญชีการเงิน',
    departmentCode: 'FIN',
    allowedTabs: ['billing', 'meter-summary', 'ot-export', 'contracts-summary'],
    approvalLimitThb: 0,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: false,
    canVerifyMeterRetroactive: false,
    canViewFinance: true,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  MANAGER: {
    role: 'MANAGER',
    labelTh: 'ผู้จัดการอาคาร',
    departmentCode: 'MGT',
    allowedTabs: [
      'dashboard', 'work-orders', 'pm', 'shifts', 'meters', 'assets',
      'cleaning-tasks', 'patrol', 'attendance', 'approvals', 'dispatch-calendar'
    ],
    approvalLimitThb: 50000,
    canOverrideAttendance: true,
    canEditShifts: true,
    canApproveWorkOrder: true,
    canVerifyMeterRetroactive: true,
    canViewFinance: true,
    canManageRemotePolicy: false,
    readOnlyExecutive: false,
  },
  VP: {
    role: 'VP',
    labelTh: 'รองประธาน',
    departmentCode: 'EXEC',
    allowedTabs: ['executive-kpi', 'approvals-high', 'reports', 'billing'],
    approvalLimitThb: 250000,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: true,
    canVerifyMeterRetroactive: false,
    canViewFinance: true,
    canManageRemotePolicy: false,
    readOnlyExecutive: true,
  },
  PRESIDENT: {
    role: 'PRESIDENT',
    labelTh: 'ประธานบริษัท',
    departmentCode: 'EXEC',
    allowedTabs: ['executive-kpi', 'audit-log', 'tenant-control', 'reports', 'billing'],
    approvalLimitThb: Number.MAX_SAFE_INTEGER,
    canOverrideAttendance: false,
    canEditShifts: false,
    canApproveWorkOrder: true,
    canVerifyMeterRetroactive: false,
    canViewFinance: true,
    canManageRemotePolicy: true,
    readOnlyExecutive: true,
  },
};

export function resolveRolePolicy(roleInput?: string): RolePolicySpec {
  const key = (roleInput || '').trim().toUpperCase() as OrgRoleCode;
  return ORG_ROLE_POLICIES[key] || ORG_ROLE_POLICIES.TECH;
}

export function canApproveItem(makerId: string, checkerId: string, role: OrgRoleCode, amountThb = 0): boolean {
  if (!makerId || !checkerId || makerId === checkerId) return false; // Maker-Checker rule
  const spec = resolveRolePolicy(role);
  return spec.canApproveWorkOrder && amountThb <= spec.approvalLimitThb;
}
