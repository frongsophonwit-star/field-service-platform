import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEPARTMENT_PM_SEEDS,
  STANDARD_DEPARTMENT_NAMES,
  canManageShiftRoster,
  getDepartmentQuickActions,
  normalizeOperationalRole,
  resolveDefaultDepartmentForRole,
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
