import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_COMPANY_BRANDING } from '../types';
import {
  applyGranularRolePreset,
  normalizeGranularPermissions,
  syncAccessRoleSelection,
} from './enterpriseLogic';
import { resolveEffectiveAddonAccess } from './addonBridge';
import { evaluateOnboardingChecklist } from './onboardingLogic';
import { QUICK_GUIDE_TOPICS, getQuickGuideTopicForView } from './quickGuides';

test('normalizeGranularPermissions enforces Least Privilege defaults for Staff, Dept Head, and Admin add-on flags', () => {
  const staffDefault = normalizeGranularPermissions(undefined, 'Staff');
  assert.equal(staffDefault.canUseEngHelper, true);
  assert.equal(staffDefault.canUseObd2, false);
  assert.equal(staffDefault.canDeleteRecords, false);

  const staffGrantedObd2 = normalizeGranularPermissions(
    { canUseObd2: true, canUseEngHelper: false },
    'Staff'
  );
  assert.equal(staffGrantedObd2.canUseEngHelper, false);
  assert.equal(staffGrantedObd2.canUseObd2, true);

  const headDefault = normalizeGranularPermissions(undefined, 'Dept Head');
  assert.equal(headDefault.canUseEngHelper, true);
  assert.equal(headDefault.canUseObd2, true);
  assert.equal(headDefault.canApprovePR, true);
  assert.equal(headDefault.canDeleteRecords, false);

  const headRevokedObd2 = normalizeGranularPermissions({ canUseObd2: false }, 'Dept Head');
  assert.equal(headRevokedObd2.canUseEngHelper, true);
  assert.equal(headRevokedObd2.canUseObd2, false);

  const adminDefault = normalizeGranularPermissions({ canUseObd2: false }, 'Admin');
  assert.equal(adminDefault.canUseEngHelper, true);
  assert.equal(adminDefault.canUseObd2, true);
});

test('resolveEffectiveAddonAccess enforces Zero-Trust intersection of Org Package Tier and User RBAC', () => {
  // Starter package blocks both modules even for Admin
  const starterAdmin = resolveEffectiveAddonAccess({
    packageTier: 'starter',
    role: 'Admin',
  });
  assert.equal(starterAdmin.enghelper, false);
  assert.equal(starterAdmin.obd2, false);
  assert.equal(starterAdmin.anyEnabled, false);
  assert.ok(starterAdmin.engHelperBlockedReason?.includes('Starter'));
  assert.ok(starterAdmin.obd2BlockedReason?.includes('Enterprise'));

  // Pro package allows EngHelper for authorized roles, blocks OBD2 for everyone
  const proHead = resolveEffectiveAddonAccess({
    packageTier: 'pro',
    role: 'Dept Head',
  });
  assert.equal(proHead.enghelper, true);
  assert.equal(proHead.obd2, false);
  assert.equal(proHead.anyEnabled, true);

  // Enterprise package allows both for Admin/Dept Head, but Staff still needs explicit OBD2 grant
  const enterpriseStaffDefault = resolveEffectiveAddonAccess({
    packageTier: 'enterprise',
    role: 'Staff',
  });
  assert.equal(enterpriseStaffDefault.enghelper, true);
  assert.equal(enterpriseStaffDefault.obd2, false);
  assert.ok(enterpriseStaffDefault.obd2BlockedReason?.includes('สิทธิ์'));

  const enterpriseStaffGranted = resolveEffectiveAddonAccess({
    packageTier: 'enterprise',
    role: 'Staff',
    granular: { canUseEngHelper: true, canUseObd2: true },
  });
  assert.equal(enterpriseStaffGranted.enghelper, true);
  assert.equal(enterpriseStaffGranted.obd2, true);
  assert.equal(enterpriseStaffGranted.obd2BlockedReason, undefined);

  // Accounting Staff with both add-on flags disabled gets blocked even on Enterprise
  const enterpriseAccounting = resolveEffectiveAddonAccess({
    packageTier: 'enterprise',
    role: 'Staff',
    granular: { canUseEngHelper: false, canUseObd2: false },
  });
  assert.equal(enterpriseAccounting.enghelper, false);
  assert.equal(enterpriseAccounting.obd2, false);
  assert.equal(enterpriseAccounting.anyEnabled, false);
});

test('evaluateOnboardingChecklist calculates accurate step-by-step live completion', () => {
  const empty = evaluateOnboardingChecklist({
    branding: { ...DEFAULT_COMPANY_BRANDING },
    departmentsCount: 0,
    employeesCount: 1,
    productsCount: 0,
    assetsCount: 0,
    repairsCount: 0,
  });
  assert.equal(empty.completedCount, 0);
  assert.equal(empty.totalCount, 4);
  assert.equal(empty.percent, 0);
  assert.equal(empty.isAllDone, false);
  assert.equal(empty.nextStep?.id, 'profile');

  const partial = evaluateOnboardingChecklist({
    branding: { ...DEFAULT_COMPANY_BRANDING, companyName: 'บริษัท ช่างดี จำกัด' },
    departmentsCount: 2,
    employeesCount: 3,
    productsCount: 0,
    assetsCount: 0,
    repairsCount: 0,
  });
  assert.equal(partial.completedCount, 2);
  assert.equal(partial.percent, 50);
  assert.equal(partial.nextStep?.id, 'first_item');

  const complete = evaluateOnboardingChecklist({
    branding: { ...DEFAULT_COMPANY_BRANDING, companyName: 'บริษัท ช่างดี จำกัด' },
    departmentsCount: 2,
    employeesCount: 3,
    productsCount: 5,
    assetsCount: 1,
    repairsCount: 1,
  });
  assert.equal(complete.completedCount, 4);
  assert.equal(complete.percent, 100);
  assert.equal(complete.isAllDone, true);
  assert.equal(complete.nextStep, null);
});

test('quickGuides maps active views to contextual help topics with complete Thai steps', () => {
  assert.equal(QUICK_GUIDE_TOPICS.length, 4);
  for (const topic of QUICK_GUIDE_TOPICS) {
    assert.ok(topic.title.length > 0);
    assert.ok(topic.steps.length >= 3);
    assert.ok(topic.tip.length > 0);
  }
  assert.equal(getQuickGuideTopicForView('staff'), 'jobs');
  assert.equal(getQuickGuideTopicForView('form'), 'jobs');
  assert.equal(getQuickGuideTopicForView('strack'), 'shifts_stock');
  assert.equal(getQuickGuideTopicForView('employees'), 'setup_rbac');
  assert.equal(getQuickGuideTopicForView('settings'), 'setup_rbac');
});

test('syncAccessRoleSelection & applyGranularRolePreset keep Dept Head and Presets synced without stale assignedJobsOnly', () => {
  // Selecting Dept Head even under field-ops department must clear assignedJobsOnly and grant head menus
  const deptHeadSynced = syncAccessRoleSelection({
    nextRole: 'Dept Head',
    department: 'ฝ่ายปฏิบัติการและบริการภาคสนาม',
  });
  assert.equal(deptHeadSynced.accessRole, 'Dept Head');
  assert.equal(deptHeadSynced.granular.assignedJobsOnly, false);
  assert.equal(deptHeadSynced.granular.canApprovePR, true);
  assert.equal(deptHeadSynced.granular.canViewAuditLogs, true);
  assert.equal(deptHeadSynced.permissions.includes('employees'), true);
  assert.equal(deptHeadSynced.permissions.includes('summary'), true);
  assert.equal(deptHeadSynced.permissions.includes('settings'), true);

  // Manual override on Dept Head after sync is respected by normalizeGranularPermissions
  const manualOverride = normalizeGranularPermissions(
    { ...deptHeadSynced.granular, assignedJobsOnly: true },
    'Dept Head'
  );
  assert.equal(manualOverride.assignedJobsOnly, true);

  // Lead Tech preset
  const lead = applyGranularRolePreset('lead_tech');
  assert.ok(lead);
  assert.equal(lead.accessRole, 'Dept Head');
  assert.equal(lead.granular.assignedJobsOnly, false);
  assert.equal(lead.granular.canApprovePR, true);
  assert.equal(lead.permissions.includes('employees'), true);
  assert.equal(lead.permissions.includes('strack'), true);

  // Accounting preset
  const acc = applyGranularRolePreset('accounting');
  assert.ok(acc);
  assert.equal(acc.accessRole, 'Staff');
  assert.equal(acc.granular.assignedJobsOnly, false);
  assert.equal(acc.granular.canViewFinancials, true);
  assert.equal(acc.granular.canEditPrices, true);
  assert.equal(acc.permissions.includes('quotations'), true);
  assert.equal(acc.permissions.includes('summary'), true);

  // Warehouse preset
  const wh = applyGranularRolePreset('warehouse');
  assert.ok(wh);
  assert.equal(wh.accessRole, 'Staff');
  assert.equal(wh.granular.assignedJobsOnly, false);
  assert.equal(wh.granular.canApprovePR, true);
  assert.equal(wh.permissions.includes('strack'), true);
});
