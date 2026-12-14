import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_CASE_STUDIES,
  INITIAL_CERTIFICATIONS,
  INITIAL_PROFILE,
  UNIFIED_OWNER_PIN_HASH,
} from '../data/portfolioData';
import {
  addCertification,
  buildProfileWithResume,
  changeOwnerPassword,
  countCaseStudiesByCategory,
  filterCaseStudies,
  parseStoredState,
  removeCertification,
  sha256Hex,
  updateCaseStudyImage,
  updateCertification,
  validateNewPin,
  validateProfileOverrides,
  verifyOwnerPin,
} from './portfolioLogic';
import { generateStandaloneHtml } from './standaloneExport';

test('filterCaseStudies returns exact items for each category filter', () => {
  assert.equal(filterCaseStudies(INITIAL_CASE_STUDIES, 'all').length, 6);
  assert.equal(filterCaseStudies(INITIAL_CASE_STUDIES, 'hvac').length, 2);
  assert.equal(filterCaseStudies(INITIAL_CASE_STUDIES, 'electrical').length, 1);
  assert.equal(filterCaseStudies(INITIAL_CASE_STUDIES, 'plumbing_other').length, 1);
  assert.equal(filterCaseStudies(INITIAL_CASE_STUDIES, 'it_system').length, 2);

  const counts = countCaseStudiesByCategory(INITIAL_CASE_STUDIES);
  assert.deepEqual(counts, {
    all: 6,
    electrical: 1,
    hvac: 2,
    plumbing_other: 1,
    it_system: 2,
  });
});

test('certification CRUD enforces validation and preserves immutability', () => {
  const invalidTitle = addCertification(INITIAL_CERTIFICATIONS, {
    title: '  ',
    category: 'ใบอนุญาตวิชาชีพ',
    issuer: 'กรมพัฒนาฝีมือแรงงาน',
    year: '2568',
  });
  assert.equal(invalidTitle.ok, false);

  const invalidYear = addCertification(INITIAL_CERTIFICATIONS, {
    title: 'ใบรับรองทดสอบ',
    category: 'อบรมความปลอดภัย',
    issuer: 'สถาบันความปลอดภัย',
    year: '25',
  });
  assert.equal(invalidYear.ok, false);

  const added = addCertification(
    INITIAL_CERTIFICATIONS,
    {
      title: 'อบรมการทำงานกับไฟฟ้าอย่างปลอดภัย',
      category: 'อบรมความปลอดภัย',
      issuer: 'วิศวกรรมสถานแห่งประเทศไทย',
      year: '2568',
      credentialCode: 'CERT-2568-01',
    },
    () => 'cert-test-1'
  );
  assert.equal(added.ok, true);
  assert.equal(added.value?.length, 4);
  assert.equal(added.value?.[3].id, 'cert-test-1');

  const updated = updateCertification(added.value!, 'cert-test-1', {
    title: 'อบรมการทำงานกับไฟฟ้าอย่างปลอดภัย (ขั้นสูง)',
    category: 'อบรมความปลอดภัย',
    issuer: 'วิศวกรรมสถานแห่งประเทศไทย',
    year: '2569',
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.value?.[3].year, '2569');

  const removed = removeCertification(updated.value!, 'cert-test-1');
  assert.equal(removed.length, 3);
});

test('Owner 6-digit PIN SHA-256 verification, PIN change, and profile overrides work accurately', async () => {
  const samplePinHash = await sha256Hex('123456');
  const nextPinHash = await sha256Hex('654321');
  assert.equal(await verifyOwnerPin('123456', samplePinHash), true);
  assert.equal(await verifyOwnerPin('000000', samplePinHash), false);
  assert.equal(await verifyOwnerPin('1234', samplePinHash), false);
  assert.equal(await verifyOwnerPin('', samplePinHash), false);

  assert.equal(validateNewPin('123').ok, false);
  assert.equal(validateNewPin('1234').ok, false);
  assert.equal(validateNewPin('has space').ok, false);
  assert.equal(validateNewPin('mep2569').ok, false);
  assert.equal(validateNewPin('654321').ok, true);

  // Change PIN validation (returns new SHA-256 hash)
  assert.equal((await changeOwnerPassword('000000', samplePinHash, '654321', '654321')).ok, false);
  assert.equal((await changeOwnerPassword('123456', samplePinHash, '654321', '111111')).ok, false);
  assert.equal((await changeOwnerPassword('123456', samplePinHash, '1234', '1234')).ok, false);
  const changed = await changeOwnerPassword('123456', samplePinHash, '654321', '654321');
  assert.equal(changed.ok, true);
  assert.equal(changed.value, nextPinHash);

  // Public profile overrides
  const badProfile = validateProfileOverrides({
    fullName: 'A',
    headlinePitch: 'short',
    yearsExperience: 10,
    phoneDisplay: '080',
    lineId: 'a',
    email: 'invalid',
  });
  assert.equal(badProfile.ok, false);

  const goodProfile = validateProfileOverrides({
    fullName: 'นาย โสภณวิชญ์ สุขสวัสดิ์',
    headlinePitch: 'ช่างอาคารและระบบไฟฟ้า-แอร์ พร้อมดูแลระบบ PM ครบวงจร',
    yearsExperience: 6,
    phoneDisplay: '081-234-5678',
    lineId: 'sophonwit_mep',
    email: 'sophonwit@example.com',
  });
  assert.equal(goodProfile.ok, true);
  const merged = buildProfileWithResume(INITIAL_PROFILE, {
    ...parseStoredState(null),
    profileOverrides: goodProfile.value,
  });
  assert.equal(merged.phoneDisplay, '081-234-5678');
  assert.equal(merged.phoneHref, 'tel:0812345678');
  assert.equal(merged.yearsExperience, 6);
});

test('parseStoredState handles invalid JSON safely and updates case study photo slots', () => {
  const parsedFallback = parseStoredState('{bad json');
  assert.equal(parsedFallback.certifications.length, 3);
  assert.equal(parsedFallback.ownerPin, UNIFIED_OWNER_PIN_HASH);
  const migratedLegacy = parseStoredState(JSON.stringify({ ownerPin: '2568' }));
  assert.equal(migratedLegacy.ownerPin, UNIFIED_OWNER_PIN_HASH);

  const updatedCases = updateCaseStudyImage(
    INITIAL_CASE_STUDIES,
    'case-cooling-tower',
    'before',
    'data:image/png;base64,AAA'
  );
  assert.equal(updatedCases[0].beforeImageUrl, 'data:image/png;base64,AAA');
});

test('generateStandaloneHtml outputs a sanitized read-only single HTML file with tools, lightbox, print CSS, and zero unsafe data URLs', () => {
  const customCerts = [
    ...INITIAL_CERTIFICATIONS,
    {
      id: 'cert-custom',
      title: 'อบรมการบำรุงรักษาตู้ MDB ขั้นสูง',
      category: 'อบรมความปลอดภัย' as const,
      issuer: 'ศูนย์ฝึกอบรมวิชาชีพ',
      year: '2568',
      imageUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
    },
  ];
  const poisonedCases = [
    {
      ...INITIAL_CASE_STUDIES[0],
      beforeImageUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      afterImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB',
    },
    ...INITIAL_CASE_STUDIES.slice(1),
  ];
  const html = generateStandaloneHtml(
    {
      ...INITIAL_PROFILE,
      phoneHref: 'javascript:alert(1)',
      customResumeDataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
      customResumeFileName: 'Resume-Sophonwit.pdf',
    },
    customCerts,
    poisonedCases
  );
  assert.ok(html.includes('<!DOCTYPE html>'));
  assert.ok(html.includes('นาย โสภณวิชญ์ สุขสวัสดิ์'));
  assert.ok(html.includes('อบรมการบำรุงรักษาตู้ MDB ขั้นสูง'));
  assert.ok(html.includes('คลังเครื่องมือวัดและซอฟต์แวร์ที่ใช้งานจริงหน้างาน'));
  assert.ok(html.includes('Clamp Meter &amp; Multimeter'));
  assert.ok(html.includes('id="photo-lightbox"'));
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('คัดลอกแล้ว'));
  assert.ok(html.includes('data-filter="hvac"'));
  assert.ok(html.includes('data-filter="it_system"'));
  assert.ok(html.includes('<svg xmlns="http://www.w3.org/2000/svg"'));
  assert.ok(html.includes('Read-Only'));
  assert.ok(html.includes('data:application/pdf;base64,JVBERi0xLjQK'));
  assert.ok(html.includes('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB'));
  // Ensure unsafe SVG/HTML data URLs and javascript: hrefs are completely stripped
  assert.ok(!html.includes('data:image/svg+xml'));
  assert.ok(!html.includes('data:text/html'));
  assert.ok(!html.includes('javascript:alert(1)'));
});

