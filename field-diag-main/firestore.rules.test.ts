import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * Security Rules Verification Suite (Phase 0 & Phase 5 Red Team Static + Invariant Checks)
 * Verifies that all collections from firebase-blueprint.json are covered and all
 * Dirty Dozen adversarial payload defenses are strictly enforced in firestore.rules.
 */
describe('Firestore Security Rules — Dirty Dozen & Blueprint Coverage', () => {
  const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
    ? path.resolve('firestore.rules')
    : path.resolve('DRAFT_firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf-8');
  const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf-8'));

  it('uses rules_version = 2 and enforces default-deny catch-all', () => {
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const collections = Object.keys(blueprint.firestore);
    for (const colPath of collections) {
      expect(rules).toContain(`match ${colPath}`);
    }
  });

  it('blocks email spoofing by mandating email_verified == true', () => {
    expect(rules).toContain('request.auth.token.email_verified == true');
  });

  it('defines explicit Admin and Technician role helpers', () => {
    expect(rules).toContain("get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['admin', 'Administrator']");
    expect(rules).toContain("get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role in ['technician', 'Technician']");
  });

  it('prevents self-assigned role escalation on user profile creation and update', () => {
    expect(rules).toContain("incoming().role == 'User'");
    expect(rules).toContain("affectedKeys().hasOnly(['displayName', 'department', 'updatedAt'])");
  });

  it('isolates user PII from non-owner reads', () => {
    const userBlock = rules.slice(rules.indexOf('match /users/{userId}'), rules.indexOf('match /admins/{userId}'));
    expect(userBlock).toContain('isOwner(userId) || isAdmin()');
    expect(userBlock).not.toMatch(/allow read:\s*if\s+isSignedIn\(\)/);
  });

  it('enforces terminal state locking on Closed maintenance reports', () => {
    expect(rules).toContain("existing().workStatus != 'Closed'");
  });

  it('enforces append-only immutability on auditLogs', () => {
    const auditBlock = rules.slice(rules.indexOf('match /auditLogs/{logId}'));
    expect(auditBlock).toContain('allow update: if false;');
    expect(auditBlock).toContain('allow delete: if false;');
  });

  it('enforces ID poisoning guard, strict timestamps, and validation blueprints', () => {
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rules).toContain('incoming().createdAt == request.time');
    expect(rules).toContain('incoming().updatedAt == request.time');
    expect(rules).toContain('isValidKnowledgeDoc(incoming(), docId)');
    expect(rules).toContain('isValidVerifiedKnowledge(incoming(), knowledgeId)');
    expect(rules).toContain('isValidUserMemoryProfile(incoming(), userId)');
    expect(rules).toContain('isValidUserJobRecord(incoming(), userId, jobId)');
    expect(rules).toContain('isValidProduct(incoming(), productId)');
    expect(rules).toContain('isValidMaintenanceReport(incoming(), reportId)');
  });

  it('enforces Master Gate and owner-only isolation on user profile memory and private jobs', () => {
    const profileBlock = rules.slice(
      rules.indexOf('match /users/{userId}/profile/{profileDocId}'),
      rules.indexOf('match /users/{userId}/jobs/{jobId}')
    );
    const jobsBlock = rules.slice(
      rules.indexOf('match /users/{userId}/jobs/{jobId}'),
      rules.indexOf('match /admins/{userId}')
    );
    expect(profileBlock).toContain('exists(/databases/$(database)/documents/users/$(userId))');
    expect(profileBlock).toContain('isOwner(userId) || isAdmin()');
    expect(jobsBlock).toContain('exists(/databases/$(database)/documents/users/$(userId))');
    expect(jobsBlock).toContain('resource.data.ownerId == userId');
    expect(jobsBlock).toContain('isTechnician() && existing().assignedTo == request.auth.uid');
    expect(jobsBlock).toContain('incoming().assignedTo == existing().assignedTo');
    expect(jobsBlock).toContain('incoming().price == existing().price');
    expect(jobsBlock).toContain('incoming().createdAt == existing().createdAt');
  });

  it('restricts verified_knowledge and products mutations strictly to verified Admin', () => {
    const vkBlock = rules.slice(
      rules.indexOf('match /verified_knowledge/{knowledgeId}'),
      rules.indexOf('match /knowledgeDocs/{docId}')
    );
    const prodBlock = rules.slice(
      rules.indexOf('match /products/{productId}'),
      rules.indexOf('match /maintenanceReports/{reportId}')
    );
    expect(vkBlock).toContain('allow create: if isAdmin()');
    expect(vkBlock).toContain('allow update: if isAdmin()');
    expect(vkBlock).toContain('allow delete: if isAdmin()');
    expect(prodBlock).toContain('allow create: if isAdmin()');
    expect(prodBlock).toContain('allow update: if isAdmin()');
    expect(prodBlock).toContain('allow delete: if isAdmin()');
  });

  it('restricts site_settings (Ad Banner & Vision Hub Editable Blocks) writes strictly to verified Admin and disables list enumeration', () => {
    const settingsBlock = rules.slice(
      rules.indexOf('match /site_settings/{settingId}'),
      rules.indexOf('match /maintenanceReports/{reportId}')
    );
    expect(settingsBlock).toContain('allow list: if false;');
    expect(settingsBlock).toContain('allow create: if isAdmin()');
    expect(settingsBlock).toContain('allow update: if isAdmin()');
    expect(settingsBlock).toContain('allow delete: if isAdmin()');
    expect(settingsBlock).toContain('isValidAdSettings(incoming(), settingId)');
    expect(settingsBlock).toContain('isValidVisionHubConfig(incoming(), settingId)');
    expect(rules).toContain('function isValidToolUrlOrEmpty(url)');
  });

  it('enforces customer create + strict Admin-only read/update/delete on personal_orders', () => {
    const ordersBlock = rules.slice(
      rules.indexOf('match /personal_orders/{orderId}'),
      rules.indexOf('match /product_clicks/{clickId}')
    );
    expect(ordersBlock).toContain('allow get: if isBootstrappedAdmin()');
    expect(ordersBlock).toContain('allow list: if isBootstrappedAdmin();');
    expect(ordersBlock).toContain('isValidPersonalOrder(incoming(), orderId)');
    expect(ordersBlock).toContain("incoming().status == 'รอติดต่อ'");
    expect(ordersBlock).toContain('incoming().stockDeducted == false');
    expect(ordersBlock).toContain("incoming().adminNote == ''");
    expect(ordersBlock).toContain('exists(/databases/$(database)/documents/products/$(incoming().productId))');
    expect(ordersBlock).toContain('allow update: if isBootstrappedAdmin()');
    expect(ordersBlock).toContain(
      "'status', 'stockDeducted', 'stockDeductedAt', 'adminNote', 'updatedAt'"
    );
    expect(ordersBlock).toContain('allow delete: if isBootstrappedAdmin()');
  });

  it('enforces append-only capture + strict Admin-only read/delete on product_clicks', () => {
    const clicksBlock = rules.slice(
      rules.indexOf('match /product_clicks/{clickId}'),
      rules.indexOf('match /site_settings/{settingId}')
    );
    expect(clicksBlock).toContain('allow get: if isBootstrappedAdmin()');
    expect(clicksBlock).toContain('allow list: if isBootstrappedAdmin();');
    expect(clicksBlock).toContain('isValidProductClick(incoming(), clickId)');
    expect(clicksBlock).toContain('exists(/databases/$(database)/documents/products/$(incoming().productId))');
    expect(clicksBlock).toContain('allow update: if false;');
    expect(clicksBlock).toContain('allow delete: if isBootstrappedAdmin()');
  });
});

