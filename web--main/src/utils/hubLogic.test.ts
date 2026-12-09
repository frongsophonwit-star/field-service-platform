import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addAppLauncherLink,
  addMilestonePayment,
  addPipelineJob,
  addServiceOffer,
  addSetupTemplate,
  addSupportTicket,
  buildShareableViewUrl,
  computeBackupReminderStatus,
  computeMilestoneTotals,
  cycleSupportTicketStatus,
  estimateQuotePrice,
  getInitialOwnerHubData,
  INITIAL_SERVICE_CATALOG,
  movePipelineJobStage,
  parseStoredOwnerHub,
  parseViewModeFromSearch,
  removeServiceOffer,
  resetTemplateSteps,
  sanitizeExternalUrl,
  toggleMilestonePaid,
  toggleTemplateStep,
  updateServiceOffer,
} from './hubLogic';

describe('hubLogic — View Modes, Catalog, Quote Estimator & Owner Hub', () => {
  it('parses shareable role view modes and constructs clean URLs', () => {
    assert.equal(parseViewModeFromSearch(''), 'all');
    assert.equal(parseViewModeFromSearch('?view=resume'), 'resume');
    assert.equal(parseViewModeFromSearch('?view=services'), 'services');
    assert.equal(parseViewModeFromSearch('?view=unknown'), 'all');

    assert.equal(
      buildShareableViewUrl('https://sophonwit.app', '/', 'all'),
      'https://sophonwit.app/'
    );
    assert.equal(
      buildShareableViewUrl('https://sophonwit.app', '/', 'resume'),
      'https://sophonwit.app/?view=resume'
    );
    assert.equal(
      buildShareableViewUrl('https://sophonwit.app', '/', 'services'),
      'https://sophonwit.app/?view=services'
    );
  });

  it('sanitizes external URLs and blocks unsafe schemes', () => {
    assert.equal(
      sanitizeExternalUrl('https://example.com/app'),
      'https://example.com/app'
    );
    assert.equal(sanitizeExternalUrl('javascript:alert(1)'), undefined);
    assert.equal(sanitizeExternalUrl('data:text/html,<h1>x</h1>'), undefined);
    assert.equal(sanitizeExternalUrl('not-a-url'), undefined);
  });

  it('supports public service catalog CRUD with URL validation', () => {
    const bad = addServiceOffer(INITIAL_SERVICE_CATALOG, {
      title: 'ระบบ POS ใหม่',
      category: 'เว็บแอปขายขาด',
      summary: 'ระบบรับเงินหน้าร้านพร้อมออกใบเสร็จอัตโนมัติ',
      deliverablesText: 'ติดตั้งพร้อมใช้งาน',
      oneTimePriceLabel: '฿12,000',
      demoType: 'external_url',
      externalUrl: 'javascript:alert(1)',
    });
    assert.equal(bad.ok, false);

    const added = addServiceOffer(
      INITIAL_SERVICE_CATALOG,
      {
        title: 'ระบบจองคิวช่างแอร์',
        category: 'เว็บแอปขายขาด',
        summary: 'ระบบจองคิวล้างแอร์พร้อมสร้าง QR พร้อมเพย์อัตโนมัติ',
        deliverablesText: 'ติดตั้งบนบัญชีลูกค้า\nคู่มือการใช้งาน',
        oneTimePriceLabel: '฿15,900',
        monthlyPriceLabel: '฿2,400 / เดือน',
        demoType: 'external_url',
        externalUrl: 'https://demo.example.com',
      },
      () => 'svc-test-1'
    );
    assert.equal(added.ok, true);
    assert.equal(added.value?.length, INITIAL_SERVICE_CATALOG.length + 1);
    assert.equal(added.value?.[0].deliverables.length, 2);

    const updated = updateServiceOffer(added.value!, 'svc-test-1', {
      title: 'ระบบจองคิวช่างแอร์ Pro',
      category: 'ดูแลรายเดือน (SaaS)',
      summary: 'ระบบจองคิวและรับชำระเงินผ่านพร้อมเพย์สำหรับทีมช่าง',
      deliverablesText: 'ดูแลความเสถียรรายเดือน',
      oneTimePriceLabel: '฿18,900',
      demoType: 'quote',
    });
    assert.equal(updated.ok, true);
    assert.equal(updated.value?.[0].title, 'ระบบจองคิวช่างแอร์ Pro');

    const afterDelete = removeServiceOffer(updated.value!, 'svc-test-1');
    assert.equal(afterDelete.length, INITIAL_SERVICE_CATALOG.length);
  });

  it('estimates quote ranges accurately for One-Time and Monthly SaaS with add-ons', () => {
    const oneTimeBase = estimateQuotePrice({
      systemType: 'facility',
      dealModel: 'ONE_TIME',
      teamTier: 'small',
      addLineOa: false,
      addPromptPayPdf: false,
      addOnsiteTraining: false,
    });
    assert.equal(oneTimeBase.minThb, 18500);
    assert.ok(oneTimeBase.maxThb > oneTimeBase.minThb);
    assert.equal(oneTimeBase.setupFeeThb, 0);

    const oneTimeWithAddons = estimateQuotePrice({
      systemType: 'facility',
      dealModel: 'ONE_TIME',
      teamTier: 'medium',
      addLineOa: true,
      addPromptPayPdf: true,
      addOnsiteTraining: true,
    });
    assert.equal(oneTimeWithAddons.minThb, 18500 + 2000 + 2500 + 2000 + 3000);
    assert.ok(oneTimeWithAddons.summaryText.includes('แจ้งเตือน LINE OA'));

    const monthly = estimateQuotePrice({
      systemType: 'pos_billing',
      dealModel: 'MONTHLY_SAAS',
      teamTier: 'large',
      addLineOa: true,
      addPromptPayPdf: false,
      addOnsiteTraining: true,
    });
    assert.equal(monthly.minThb, 2500 + 1200 + 400);
    assert.equal(monthly.setupFeeThb, 2000 + 2500);
    assert.equal(monthly.unitLabel, 'บาท / เดือน');
  });

  it('manages Pipeline jobs, Milestone totals/toggles, Support tickets, Launcher & Templates', () => {
    const init = getInitialOwnerHubData();

    // Pipeline
    const pipeRes = addPipelineJob(init.pipelineJobs, {
      clientName: 'ร้านวัสดุก่อสร้างเอสพี',
      jobTitle: 'เว็บแอปคุมสต็อก + QR รับเงิน',
      dealType: 'ขายขาด',
      budgetThb: 16500,
      stage: 'LEAD',
      dueDate: '2026-12-20',
      notes: 'รอสรุปรายการสินค้า',
    });
    assert.equal(pipeRes.ok, true);
    const createdJobId = pipeRes.value![0].id;
    const moved = movePipelineJobStage(pipeRes.value!, createdJobId, 'SETTING_UP');
    assert.equal(moved[0].stage, 'SETTING_UP');

    // Milestones
    const msRes = addMilestonePayment(init.milestones, {
      clientName: 'ร้านวัสดุก่อสร้างเอสพี',
      projectTitle: 'เว็บแอปคุมสต็อก',
      label: 'งวด 1 มัดจำ 50%',
      amountThb: 8250,
      dueDate: '2026-12-10',
    });
    assert.equal(msRes.ok, true);
    const beforeTotals = computeMilestoneTotals(msRes.value!);
    const toggled = toggleMilestonePaid(msRes.value!, msRes.value![0].id, '2026-12-03');
    const afterTotals = computeMilestoneTotals(toggled);
    assert.equal(afterTotals.paidThb, beforeTotals.paidThb + 8250);
    assert.equal(afterTotals.pendingThb, beforeTotals.pendingThb - 8250);

    // Support Tickets
    const tkRes = addSupportTicket(init.supportTickets, {
      clientName: 'Galaxy Place',
      appName: 'Galaxy STAFF Service',
      issueTitle: 'เพิ่มฟิลด์เลขที่ห้องในรายงาน PM',
      billingType: 'PAID_SERVICE',
      feeThb: 1200,
      resolutionNote: '',
    });
    assert.equal(tkRes.ok, true);
    assert.equal(tkRes.value![0].status, 'OPEN');
    const inProg = cycleSupportTicketStatus(tkRes.value!, tkRes.value![0].id);
    assert.equal(inProg[0].status, 'IN_PROGRESS');
    const resolved = cycleSupportTicketStatus(inProg, inProg[0].id);
    assert.equal(resolved[0].status, 'RESOLVED');

    // App Launcher URL guard
    const badLink = addAppLauncherLink(init.appLinks, {
      name: 'Unsafe Link',
      category: 'เว็บแอปของฉัน',
      url: 'javascript:void(0)',
      note: '',
    });
    assert.equal(badLink.ok, false);

    // Setup Templates toggle & reset
    const tplRes = addSetupTemplate(init.setupTemplates, {
      title: 'เซ็ทอัพเครื่องพิมพ์ใบเสร็จ',
      category: 'POS',
      stepsText: 'เชื่อม Bluetooth\nทดสอบพิมพ์ 58mm',
    });
    assert.equal(tplRes.ok, true);
    const tplId = tplRes.value![0].id;
    const stepId = tplRes.value![0].steps[0].id;
    const checked = toggleTemplateStep(tplRes.value!, tplId, stepId);
    assert.equal(checked[0].steps[0].done, true);
    const reset = resetTemplateSteps(checked, tplId);
    assert.equal(reset[0].steps[0].done, false);

    // Safe storage parse drops unsafe URLs
    const parsed = parseStoredOwnerHub(
      JSON.stringify({
        ...init,
        appLinks: [
          { id: 'ok', name: 'Valid', category: 'ระบบลูกค้า', url: 'https://a.com', note: '' },
          { id: 'bad', name: 'Bad', category: 'ระบบลูกค้า', url: 'javascript:alert(1)', note: '' },
        ],
      })
    );
    assert.equal(parsed.appLinks.length, 1);
  });

  it('triggers backup reminder after >= 3 unsaved changes or >= 7 days without backup', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    assert.equal(computeBackupReminderStatus(undefined, 1, now).shouldRemind, false);
    assert.equal(computeBackupReminderStatus(undefined, 3, now).shouldRemind, true);

    const recentBackup = '2026-12-08T10:00:00Z';
    assert.equal(computeBackupReminderStatus(recentBackup, 2, now).shouldRemind, false);
    assert.equal(computeBackupReminderStatus(recentBackup, 5, now).shouldRemind, true);

    const oldBackup = '2026-12-01T10:00:00Z';
    const oldStatus = computeBackupReminderStatus(oldBackup, 0, now);
    assert.equal(oldStatus.shouldRemind, true);
    assert.equal(oldStatus.daysSinceBackup, 9);
  });
});
