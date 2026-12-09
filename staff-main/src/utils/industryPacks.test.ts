import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canManageIndustryPacks,
  normalizeIndustryProfileConfig,
  resolveIndustryTemplate,
  validateIndustryCustomFields,
} from './industryPacks';

test('loads industry templates and applies organization overrides', () => {
  const profile = normalizeIndustryProfileConfig({
    enabledPacks: ['building_mep', 'auto_fleet', 'building_mep'],
    templateOverrides: {
      building_mep: {
        issueGroups: ['ไฟฟ้าอาคาร', 'HVAC'],
        checklistItems: ['ตรวจเช็กตู้ MDB'],
      },
    },
  });
  assert.deepEqual(profile.enabledPacks, ['building_mep', 'auto_fleet']);
  const template = resolveIndustryTemplate(profile, 'building_mep');
  assert.equal(template.templateId, 'building_mep_standard_v1');
  assert.deepEqual(template.issueGroups, ['ไฟฟ้าอาคาร', 'HVAC']);
  assert.deepEqual(template.checklistItems, ['ตรวจเช็กตู้ MDB']);
});

test('validates required dynamic custom fields and numeric values', () => {
  const template = resolveIndustryTemplate(
    normalizeIndustryProfileConfig({ enabledPacks: ['auto_fleet'] }),
    'auto_fleet'
  );
  const invalid = validateIndustryCustomFields(template, {
    license_plate: '',
    odometer: 'abc',
    vin: '',
  });
  assert.equal(invalid.valid, false);
  assert.match(invalid.errors.join(' '), /ทะเบียนรถ/);
  assert.match(invalid.errors.join(' '), /เลขไมล์/);
  assert.match(invalid.errors.join(' '), /เลขตัวถัง VIN/);

  const valid = validateIndustryCustomFields(template, {
    license_plate: '1กข-1234',
    odometer: '42000',
    vin: 'VIN123',
  });
  assert.equal(valid.valid, true);
});

test('only Admin can manage industry packs', () => {
  assert.equal(canManageIndustryPacks('Admin'), true);
  assert.equal(canManageIndustryPacks('Dept Head'), false);
  assert.equal(canManageIndustryPacks('Staff'), false);
});
