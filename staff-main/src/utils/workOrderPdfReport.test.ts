import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepairTicket } from '../types';
import {
  buildClosedWorkOrderPdfHtml,
  exportClosedWorkOrderPdf,
  type PdfExportEnvironment,
} from './workOrderPdfReport.ts';

function createMinimalJob(overrides: Partial<RepairTicket> = {}): RepairTicket {
  return {
    id: 'WO-2026-001',
    timestamp: '2026-05-01 09:00',
    description: 'ตรวจซ่อม AHU ชั้น 2',
    imageUrls: [],
    name: 'สมชาย',
    department: 'ฝ่ายอาคาร',
    issueGroup: 'ระบบปรับอากาศ (HVAC)',
    status: 'ดำเนินการเสร็จสิ้น',
    technician: 'วิชัย',
    note: 'ล้างคอยล์และเปลี่ยนสายพาน',
    completedAt: '2026-05-01 11:30',
    history: [],
    updatedAt: '2026-05-01T11:30:00.000Z',
    ...overrides,
  };
}

test('buildClosedWorkOrderPdfHtml handles null/undefined fields safely and escapes XSS', () => {
  const dirtyJob = {
    id: undefined,
    name: '<script>alert("xss")</script>',
    department: null,
    description: '<img src=x onerror=alert(1)>',
    beforePhotoUrls: ['javascript:alert(1)', 'https://example.com/ok.jpg'],
    customerSignatureUrl: 'javascript:evil()',
  } as unknown as RepairTicket;

  const html = buildClosedWorkOrderPdfHtml({
    companyName: '<b>TechFlow</b>',
    job: dirtyJob,
    measurements: [
      {
        id: 'M-1',
        jobId: 'WO-1',
        assetId: 'A-1',
        group: 'ELECTRICAL',
        phase: 'BEFORE_REPAIR',
        parameterKey: 'voltage',
        parameterLabel: 'Voltage <script>',
        testPoint: 'TP-1',
        measuredValue: null,
        unit: 'V',
        threshold: undefined as unknown as { normalMin: number; normalMax: number },
        status: undefined as unknown as 'PASS',
        instrumentNameCode: 'Fluke',
        recordedAt: '2026-05-01',
        recordedBy: 'Tech',
      },
    ],
    stockTransactions: [
      {
        id: 'TX-1',
        timestamp: '2026-05-01',
        type: 'OUT',
        sku: '00123',
        productName: 'Belt',
        branch: 'สาขาหลัก',
        qty: 2,
        newQty: 8,
        user: 'Tech',
        ref: undefined as unknown as string,
      },
    ],
  });

  assert.ok(html.includes('WO-UNKNOWN'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.equal(html.includes('<script>alert'), false);
  assert.equal(html.includes('javascript:alert(1)'), false);
  assert.equal(html.includes('javascript:evil()'), false);
  assert.ok(html.includes('https://example.com/ok.jpg'));
});

test('exportClosedWorkOrderPdf uses popup print -> hidden iframe fallback -> .html download fallback', () => {
  const job = createMinimalJob();

  // Tier 1: window.open() succeeds
  let popupWritten = false;
  const tier1Env: PdfExportEnvironment = {
    win: {
      open: () => ({
        document: {
          open: () => {},
          write: () => {
            popupWritten = true;
          },
          close: () => {},
        },
        focus: () => {},
        print: () => {},
      }),
      setTimeout: ((fn: () => void) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout,
    },
  };
  const r1 = exportClosedWorkOrderPdf({ job }, tier1Env);
  assert.equal(r1.ok, true);
  assert.equal(r1.mode, 'print');
  assert.equal(popupWritten, true);

  // Tier 2: window.open() blocked (returns null) -> hidden <iframe> print()
  let iframePrinted = false;
  let iframeRemoved = false;
  const tier2Env: PdfExportEnvironment = {
    win: {
      open: () => null,
      setTimeout: ((fn: () => void) => {
        fn();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout,
    },
    doc: {
      body: {
        appendChild: () => {},
        removeChild: () => {
          iframeRemoved = true;
        },
      },
      createElement: (tag: string) => {
        if (tag === 'iframe') {
          return {
            style: {},
            setAttribute: () => {},
            contentDocument: { open: () => {}, write: () => {}, close: () => {} },
            contentWindow: {
              focus: () => {},
              print: () => {
                iframePrinted = true;
              },
            },
          };
        }
        return {};
      },
    },
  };
  const r2 = exportClosedWorkOrderPdf({ job }, tier2Env);
  assert.equal(r2.ok, true);
  assert.equal(r2.mode, 'iframe_print');
  assert.equal(iframePrinted, true);
  assert.equal(iframeRemoved, true);

  // Tier 3: window.open() blocked AND iframe print fails -> automatic .html download
  let downloadedFilename = '';
  let clicked = false;
  let revoked = false;
  const tier3Env: PdfExportEnvironment = {
    win: { open: () => null },
    doc: {
      body: {
        appendChild: () => {},
        removeChild: () => {},
      },
      createElement: (tag: string) => {
        if (tag === 'iframe') {
          return {
            style: {},
            contentWindow: null,
            contentDocument: null,
          };
        }
        const anchor = {
          href: '',
          download: '',
          style: {},
          click: () => {
            clicked = true;
            downloadedFilename = anchor.download;
          },
        };
        return anchor;
      },
    },
    urlApi: {
      createObjectURL: () => 'blob:mock-report-url',
      revokeObjectURL: () => {
        revoked = true;
      },
    },
  };
  const r3 = exportClosedWorkOrderPdf({ job }, tier3Env);
  assert.equal(r3.ok, true);
  assert.equal(r3.mode, 'download');
  assert.equal(clicked, true);
  assert.equal(revoked, true);
  assert.equal(downloadedFilename, 'TechFlow_WorkOrder_WO-2026-001.html');
});
