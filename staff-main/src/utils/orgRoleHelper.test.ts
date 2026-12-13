import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEPARTMENT_PM_SEEDS,
  STANDARD_DEPARTMENT_NAMES,
  canActorChangeTargetRole,
  canActorManageUserProfile,
  canApprovePinResetRequests,
  canClaimRepairJob,
  canManageShiftRoster,
  getActorPinActionMode,
  getAssignableControlRoles,
  getDepartmentQuickActions,
  normalizeOperationalRole,
  resolveDefaultDepartmentForRole,
  resolveGovernanceTier,
} from './orgRoleHelper';

test('normalizeOperationalRole maps Thai Chief Engineer titles to CHIEF_ENG instead of TECH', () => {
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้าช่างอาคาร' }), 'CHIEF_ENG');
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้าช่าง' }), 'CHIEF_ENG');
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้าแผนกช่าง' }), 'CHIEF_ENG');
  assert.equal(normalizeOperationalRole({ userName: 'หัวหน้าช่างอาคาร', accessRole: 'Dept Head' }), 'CHIEF_ENG');
  assert.equal(normalizeOperationalRole({ role: 'ช่างเทคนิค' }), 'TECH');
  assert.equal(normalizeOperationalRole({ role: 'ผู้จัดการอาคาร' }), 'MANAGER');
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้าแม่บ้าน' }), 'HOUSEKEEPING');
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้า รปภ.' }), 'SECURITY');
  assert.equal(normalizeOperationalRole({ role: 'หัวหน้าฝ่ายบัญชีการเงิน' }), 'FINANCE');
});

test('canManageShiftRoster unlocks CHIEF_ENG, MANAGER, and ADMIN/PRESIDENT while keeping TECH read-only', () => {
  assert.equal(canManageShiftRoster('CHIEF_ENG'), true);
  assert.equal(canManageShiftRoster('MANAGER'), true);
  assert.equal(canManageShiftRoster('PRESIDENT'), true);
  assert.equal(canManageShiftRoster('TECH', true), true);
  assert.equal(canManageShiftRoster('TECH', false), false);
});

test('resolveDefaultDepartmentForRole never returns empty string and maps roles to 5 standard departments', () => {
  assert.equal(resolveDefaultDepartmentForRole('CHIEF_ENG', ''), 'แผนกช่างอาคาร (MEP)');
  assert.equal(resolveDefaultDepartmentForRole('TECH', ''), 'แผนกช่างอาคาร (MEP)');
  assert.equal(resolveDefaultDepartmentForRole('HOUSEKEEPING', ''), 'แผนกแม่บ้าน (Housekeeping)');
  assert.equal(resolveDefaultDepartmentForRole('SECURITY', ''), 'แผนก รปภ. (Security)');
  assert.equal(resolveDefaultDepartmentForRole('FINANCE', ''), 'แผนกบัญชีการเงิน (Finance)');
  assert.equal(resolveDefaultDepartmentForRole('MANAGER', ''), 'ผู้จัดการอาคาร (Manager)');
});

test('DEFAULT_DEPARTMENT_PM_SEEDS covers all 5 departments with checklists', () => {
  const seededDepts = new Set(DEFAULT_DEPARTMENT_PM_SEEDS.map((s) => s.department));
  for (const deptName of STANDARD_DEPARTMENT_NAMES) {
    assert.equal(seededDepts.has(deptName), true, `Missing seed for ${deptName}`);
  }
  assert.equal(
    DEFAULT_DEPARTMENT_PM_SEEDS.every((s) => s.checklistItems.length >= 2),
    true
  );
});

test('getDepartmentQuickActions returns tailored Quick Actions for every operational role', () => {
  assert.ok(getDepartmentQuickActions('CHIEF_ENG').actions.length >= 4);
  assert.ok(getDepartmentQuickActions('HOUSEKEEPING').actions.length >= 4);
  assert.ok(getDepartmentQuickActions('SECURITY').actions.length >= 4);
  assert.ok(getDepartmentQuickActions('FINANCE').actions.length >= 4);
  assert.ok(getDepartmentQuickActions('MANAGER').actions.length >= 4);
});

test('Least Privilege governance matrix strictly separates OWNER_ADMIN, BUILDING_MANAGER, DEPT_HEAD, and STAFF', () => {
  const president = { id: 'PRES-01', name: 'ประธานบริษัท', orgRole: 'PRESIDENT', accessRole: 'Admin' as const, controlRole: 'SUPER_ADMIN' as const };
  const manager = { id: 'MGR-01', name: 'ผู้จัดการอาคาร', orgRole: 'MANAGER', accessRole: 'Admin' as const, department: 'ผู้จัดการอาคาร (Manager)' };
  const chiefEng = { id: 'CHIEF-01', name: 'หัวหน้าช่างอาคาร', orgRole: 'CHIEF_ENG', accessRole: 'Dept Head' as const, department: 'แผนกช่างอาคาร (MEP)' };
  const mepTech = { id: 'TECH-01', name: 'ช่างสมชาย', orgRole: 'TECH', accessRole: 'Staff' as const, controlRole: 'STAFF' as const, department: 'แผนกช่างอาคาร (MEP)' };
  const hkStaff = { id: 'HK-01', name: 'แม่บ้านสมหญิง', orgRole: 'HOUSEKEEPING', accessRole: 'Staff' as const, controlRole: 'STAFF' as const, department: 'แผนกแม่บ้าน (Housekeeping)' };

  assert.equal(resolveGovernanceTier(president), 'OWNER_ADMIN');
  assert.equal(resolveGovernanceTier(manager), 'BUILDING_MANAGER');
  assert.equal(resolveGovernanceTier(chiefEng), 'DEPT_HEAD');
  assert.equal(resolveGovernanceTier(mepTech), 'OPERATIONAL_STAFF');

  // DEPT_HEAD (CHIEF_ENG): own dept profile allowed, cross-dept forbidden, role change forbidden, PIN = REQUEST_PIN_RESET
  assert.equal(canActorManageUserProfile(chiefEng, mepTech), true);
  assert.equal(canActorManageUserProfile(chiefEng, hkStaff), false);
  assert.equal(canActorChangeTargetRole(chiefEng, mepTech, 'TENANT_ADMIN'), false);
  assert.equal(canActorChangeTargetRole(chiefEng, chiefEng, 'SUPER_ADMIN'), false);
  assert.deepEqual(getAssignableControlRoles('DEPT_HEAD'), []);
  assert.equal(getActorPinActionMode(chiefEng, mepTech), 'REQUEST_PIN_RESET');
  assert.equal(getActorPinActionMode(chiefEng, chiefEng), 'SELF_SERVICE');
  assert.equal(canApprovePinResetRequests('DEPT_HEAD'), false);

  // BUILDING_MANAGER: manage STAFF/DEPT_HEAD, never PRESIDENT/SUPER_ADMIN, can issue 15-min temp PIN
  assert.equal(canActorChangeTargetRole(manager, mepTech, 'TENANT_ADMIN'), true);
  assert.equal(canActorChangeTargetRole(manager, mepTech, 'SUPER_ADMIN'), false);
  assert.equal(canActorChangeTargetRole(manager, president, 'STAFF'), false);
  assert.deepEqual(getAssignableControlRoles('BUILDING_MANAGER'), ['TENANT_ADMIN', 'STAFF']);
  assert.equal(getActorPinActionMode(manager, mepTech), 'ISSUE_TEMP_PIN');
  assert.equal(getActorPinActionMode(manager, president), 'NONE');
  assert.equal(canApprovePinResetRequests('BUILDING_MANAGER'), false);

  // OWNER_ADMIN: full role management + approves PIN reset requests + emergency temp PIN
  assert.equal(canActorChangeTargetRole(president, manager, 'SUPER_ADMIN'), true);
  assert.deepEqual(getAssignableControlRoles('OWNER_ADMIN'), ['SUPER_ADMIN', 'TENANT_ADMIN', 'STAFF']);
  assert.equal(getActorPinActionMode(president, mepTech), 'ISSUE_TEMP_PIN');
  assert.equal(canApprovePinResetRequests('OWNER_ADMIN'), true);
});

test('canClaimRepairJob strictly allows ONLY Engineering Staff, Chief Engineer, and Deputy Chief Engineer', () => {
  // 1) สตาฟแผนกช่าง (TECH / STAFF in ENG or MEP)
  assert.equal(
    canClaimRepairJob({ role: 'TECH', department: 'แผนกช่างอาคาร (MEP)' }),
    true
  );
  assert.equal(
    canClaimRepairJob({ role: 'STAFF', department: 'ENG' }),
    true
  );
  assert.equal(
    canClaimRepairJob({ orgRole: 'STAFF', department: 'MEP' }),
    true
  );
  assert.equal(
    canClaimRepairJob({ accessRole: 'Staff', department: 'แผนกช่างอาคาร (MEP)' }),
    true
  );

  // 2) หัวหน้าช่าง (CHIEF_ENG)
  assert.equal(
    canClaimRepairJob({ orgRole: 'CHIEF_ENG', department: 'แผนกช่างอาคาร (MEP)' }),
    true
  );
  assert.equal(
    canClaimRepairJob({ role: 'หัวหน้าช่างอาคาร', accessRole: 'Dept Head' }),
    true
  );

  // 3) รองหัวหน้าช่าง (DEPUTY_CHIEF_ENG / ASSISTANT_CHIEF_ENG / SUB_CHIEF_ENG / LEAD_TECH)
  assert.equal(canClaimRepairJob({ role: 'DEPUTY_CHIEF_ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'ASSISTANT_CHIEF_ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'SUB_CHIEF_ENG' }), true);
  assert.equal(canClaimRepairJob({ role: 'LEAD_TECH' }), true);
  assert.equal(
    canClaimRepairJob({ role: 'รองหัวหน้าช่าง', department: 'แผนกช่างอาคาร (MEP)' }),
    true
  );
  assert.equal(
    canClaimRepairJob({ role: 'รองหัวหน้า', department: 'ENG' }),
    true
  );

  // ปฏิเสธแผนกอื่นและตำแหน่งผู้บริหารทั้งหมด (แม่บ้าน / รปภ. / การเงิน / ผู้จัดการ / VP / ประธาน / Admin)
  assert.equal(
    canClaimRepairJob({ orgRole: 'HOUSEKEEPING', department: 'แผนกแม่บ้าน (Housekeeping)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ role: 'STAFF', department: 'แผนกแม่บ้าน (Housekeeping)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ role: 'หัวหน้าแม่บ้าน', accessRole: 'Dept Head', department: 'แผนกแม่บ้าน (Housekeeping)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ orgRole: 'SECURITY', department: 'แผนก รปภ. (Security)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ role: 'STAFF', department: 'แผนก รปภ. (Security)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ orgRole: 'FINANCE', department: 'แผนกบัญชีการเงิน (Finance)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ role: 'STAFF', department: 'แผนกบัญชีการเงิน (Finance)' }),
    false
  );
  assert.equal(
    canClaimRepairJob({ orgRole: 'MANAGER', accessRole: 'Admin', department: 'ผู้จัดการอาคาร (Manager)' }),
    false
  );
  assert.equal(canClaimRepairJob({ orgRole: 'VP' }), false);
  assert.equal(canClaimRepairJob({ orgRole: 'PRESIDENT', accessRole: 'Admin' }), false);
  assert.equal(canClaimRepairJob({ accessRole: 'Admin', controlRole: 'SUPER_ADMIN' }), false);
  assert.equal(canClaimRepairJob(null), false);
});
