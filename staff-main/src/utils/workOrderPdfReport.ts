import type {
  EngineeringMeasurementEntry,
  InventoryMovementRecord,
  RepairTicket,
  SmartLotoRecord,
  StockTransaction,
} from '../types';
import type { WorkOrderWorkflowOverlay } from '../services/coreDataAdapter';
import {
  getNonLotoReasonLabel,
  getSubStatusLabel,
  mapLegacyStatusToStage,
  STAGE_META_MAP,
} from './workOrderWorkflow';

export interface ClosedWorkOrderPdfParams {
  companyName?: string;
  job: RepairTicket;
  workflow?: WorkOrderWorkflowOverlay;
  lotoRecord?: SmartLotoRecord | null;
  measurements?: readonly EngineeringMeasurementEntry[];
  stockTransactions?: readonly StockTransaction[];
  inventoryMovements?: readonly InventoryMovementRecord[];
  exportedBy?: string;
  exportedAt?: string;
}

export type WorkOrderPdfExportMode = 'print' | 'iframe_print' | 'download';

export interface WorkOrderPdfExportResult {
  ok: boolean;
  mode: WorkOrderPdfExportMode;
  html: string;
  filename: string;
  error?: string;
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeStr(raw: unknown, fallback = ''): string {
  if (raw === null || raw === undefined) return fallback;
  const s = String(raw).trim();
  return s || fallback;
}

function isSafeImageHref(url?: unknown): url is string {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('/api/media/')
  );
}

/**
 * Generates a self-contained, XSS-safe, null-safe, A4 print-ready HTML document
 * for Closed Work Order PDF Export.
 */
export function buildClosedWorkOrderPdfHtml(params: ClosedWorkOrderPdfParams): string {
  const safeParams = params || ({} as ClosedWorkOrderPdfParams);
  const job = (safeParams.job || {}) as Partial<RepairTicket>;
  const companyName = safeStr(safeParams.companyName, 'Tech Flow');
  const workflow = safeParams.workflow;
  const lotoRecord = safeParams.lotoRecord;
  const measurements = Array.isArray(safeParams.measurements) ? safeParams.measurements : [];
  const stockTransactions = Array.isArray(safeParams.stockTransactions)
    ? safeParams.stockTransactions
    : [];
  const inventoryMovements = Array.isArray(safeParams.inventoryMovements)
    ? safeParams.inventoryMovements
    : [];
  const exportedBy = safeStr(safeParams.exportedBy, 'Tech Flow User');
  const exportedAt = safeStr(safeParams.exportedAt, new Date().toISOString());

  const jobId = safeStr(job.id, 'WO-UNKNOWN');
  const normalizedJobId = jobId.toUpperCase();
  const stage = mapLegacyStatusToStage(
    (job.status || 'รอดำเนินการ') as RepairTicket['status'],
    workflow?.workflowStage || job.workflowStage
  );
  const stageMeta = STAGE_META_MAP[stage] || { labelTh: 'รอดำเนินการ' };
  const subStatus = workflow?.subStatus || job.subStatus || '';
  const building = safeStr(workflow?.building || job.building, '-');
  const floor = safeStr(workflow?.floor || job.floor, '-');
  const locationDetail = safeStr(
    workflow?.locationDetail || job.locationDetail || job.department,
    '-'
  );
  const rootCause = safeStr(workflow?.rootCause || job.rootCause, '-');
  const resolution = safeStr(workflow?.resolutionSummary || job.resolutionSummary || job.note, '-');
  const startedAt = safeStr(workflow?.startedAt || job.startedAt || job.timestamp, '-');
  const closedAt = safeStr(workflow?.closedAt || job.closedAt || job.completedAt, '-');
  const activeLoto = lotoRecord || workflow?.lotoRecord || job.lotoRecord || null;

  // Consolidate parts used from StockTransaction (canonical) or InventoryMovementRecord fallback
  const jobStockTx = stockTransactions.filter((t) => {
    if (!t || typeof t !== 'object') return false;
    const txStatus = safeStr(t.status, 'ACTIVE').toUpperCase();
    const txRef = safeStr(t.ref).toUpperCase();
    return txStatus !== 'VOID' && txRef !== '' && txRef === normalizedJobId;
  });

  const partsRows: Array<{
    sku: string;
    name: string;
    action: string;
    qty: number;
    unit: string;
    totalCost: number;
  }> =
    jobStockTx.length > 0
      ? jobStockTx.map((t) => {
          const qty = Number(t.qty) || 0;
          const unitCost = Number(t.unitCostSnapshot) || 0;
          return {
            sku: safeStr(t.sku, '-'),
            name: safeStr(t.productName, '-'),
            action: t.type === 'OUT' ? 'เบิกใช้ (ISSUE)' : 'คืนคลัง (RETURN)',
            qty,
            unit: safeStr(t.unit, 'ชิ้น'),
            totalCost: t.type === 'OUT' ? unitCost * qty : -(unitCost * qty),
          };
        })
      : inventoryMovements
          .filter((m) => {
            if (!m || typeof m !== 'object') return false;
            const mJobId = safeStr(m.job_id).toUpperCase();
            return mJobId !== '' && mJobId === normalizedJobId;
          })
          .map((m) => ({
            sku: safeStr(m.sku, '-'),
            name: safeStr(m.part_name, '-'),
            action: m.action === 'ISSUE' ? 'เบิกใช้ (ISSUE)' : 'คืนคลัง (RETURN)',
            qty: Number(m.qty) || 0,
            unit: safeStr(m.unit, 'ชิ้น'),
            totalCost:
              m.action === 'ISSUE'
                ? Number(m.total_cost_thb) || 0
                : -(Number(m.total_cost_thb) || 0),
          }));

  const totalPartsCost = partsRows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);

  const lotoStart = activeLoto?.startCheck;
  const lotoHtml = lotoStart
    ? lotoStart.decision === 'REQUIRED'
      ? `
        <div class="box">
          <strong>Smart LOTO:</strong> ดำเนินการ LOTO แล้ว · เลขใบอนุญาต: ${escapeHtml(lotoStart.permitNumber || 'แนบรูปหลักฐาน')}
          <br/>PPE: ${lotoStart.ppeChecked ? '✓ ผ่าน' : '✗'} · ตัดแยก/คล้องกุญแจ: ${lotoStart.isolatedAndLocked ? '✓ ผ่าน' : '✗'} · <strong>Live-Dead-Live Test:</strong> ${lotoStart.liveDeadLiveVerified ? '✓ ผ่าน' : '✗'}
          <br/>ผู้ประเมิน: ${escapeHtml(safeStr(lotoStart.assessorName, '-'))} (${escapeHtml(safeStr(lotoStart.assessedAt, '-'))})
          <br/><strong>ด่านถอด LOTO และจ่ายไฟกลับ:</strong> ${
            activeLoto?.deisolationCheck?.reenergizedVerified
              ? `✓ ยืนยันถอด LOTO และจ่ายไฟกลับแล้ว โดย ${escapeHtml(safeStr(activeLoto.deisolationCheck.confirmedBy, '-'))} (${escapeHtml(safeStr(activeLoto.deisolationCheck.confirmedAt, '-'))})`
              : '⚠ ยังไม่ยืนยันถอด LOTO'
          }
        </div>`
      : `
        <div class="box">
          <strong>Smart LOTO:</strong> ไม่ต้องทำ LOTO (Exempt Approved)
          <br/>เหตุผลมาตรฐาน: ${escapeHtml(getNonLotoReasonLabel(lotoStart.nonLotoReasonCode))}
          ${lotoStart.nonLotoReasonNote ? `<br/>หมายเหตุ: ${escapeHtml(lotoStart.nonLotoReasonNote)}` : ''}
          <br/>ผู้ประเมิน: ${escapeHtml(safeStr(lotoStart.assessorName, '-'))} (${escapeHtml(safeStr(lotoStart.assessedAt, '-'))})
        </div>`
    : `<div class="box muted">ยังไม่มีบันทึก Smart LOTO ในใบงานนี้</div>`;

  const validMeasurements = measurements.filter((m) => m && typeof m === 'object');
  const measRowsHtml =
    validMeasurements.length > 0
      ? `<table>
          <thead>
            <tr>
              <th>ช่วง</th>
              <th>พารามิเตอร์</th>
              <th>ค่าที่วัด</th>
              <th>เกณฑ์ปกติ</th>
              <th>ผล</th>
              <th>เครื่องมือ / สาเหตุ</th>
            </tr>
          </thead>
          <tbody>
            ${validMeasurements
              .map((m) => {
                const statusLabel = safeStr(m.status, 'INSUFFICIENT_DATA');
                const unitLabel = safeStr(m.unit, '');
                const normalMin = Number(m.threshold?.normalMin) || 0;
                const normalMax = Number(m.threshold?.normalMax) || 0;
                return `<tr>
                  <td>${m.phase === 'AFTER_REPAIR' ? 'หลังซ่อม' : 'ก่อนซ่อม'}</td>
                  <td>${escapeHtml(safeStr(m.parameterLabel, '-'))}</td>
                  <td><strong>${
                    m.measuredValue === null || m.measuredValue === undefined
                      ? 'N/A'
                      : `${(Number(m.measuredValue) || 0).toLocaleString('th-TH')} ${escapeHtml(unitLabel)}`
                  }</strong></td>
                  <td>${(Number(normalMin) || 0).toLocaleString('th-TH')}–${(Number(normalMax) || 0).toLocaleString('th-TH')} ${escapeHtml(unitLabel)}</td>
                  <td><span class="badge badge-${escapeHtml(statusLabel.toLowerCase())}">${escapeHtml(statusLabel)}</span></td>
                  <td>${escapeHtml(safeStr(m.instrumentNameCode, '-'))}${m.preliminaryRootCause ? `<br/><em>สาเหตุ: ${escapeHtml(m.preliminaryRootCause)}</em>` : ''}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
        </table>`
      : `<div class="box muted">ไม่มีบันทึกค่าตรวจวัดทางวิศวกรรมในใบงานนี้</div>`;

  const partsHtml =
    partsRows.length > 0
      ? `<table>
          <thead>
            <tr>
              <th>SKU</th>
              <th>ชื่ออะไหล่</th>
              <th>ประเภท</th>
              <th style="text-align:right">จำนวน</th>
              <th style="text-align:right">มูลค่า (บาท)</th>
            </tr>
          </thead>
          <tbody>
            ${partsRows
              .map(
                (p) => `<tr>
                  <td><code>${escapeHtml(p.sku)}</code></td>
                  <td>${escapeHtml(p.name)}</td>
                  <td>${escapeHtml(p.action)}</td>
                  <td style="text-align:right">${(Number(p.qty) || 0).toLocaleString('th-TH')} ${escapeHtml(p.unit)}</td>
                  <td style="text-align:right">${(Number(p.totalCost) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>`
              )
              .join('')}
            <tr>
              <td colspan="4" style="text-align:right"><strong>รวมต้นทุนอะไหล่สุทธิ</strong></td>
              <td style="text-align:right"><strong>฿${(Number(totalPartsCost) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
            </tr>
          </tbody>
        </table>`
      : `<div class="box muted">ไม่มีรายการเบิก/คืนอะไหล่ในใบงานนี้</div>`;

  const beforePhotos = (Array.isArray(job.beforePhotoUrls) ? job.beforePhotoUrls : [])
    .filter(isSafeImageHref)
    .slice(0, 2);
  const afterPhotos = (Array.isArray(job.afterPhotoUrls) ? job.afterPhotoUrls : [])
    .filter(isSafeImageHref)
    .slice(0, 2);
  const signatureImg = isSafeImageHref(job.customerSignatureUrl) ? job.customerSignatureUrl : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>รายงานปิดงาน ${escapeHtml(jobId)} — ${escapeHtml(companyName)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Prompt', 'Segoe UI', Tahoma, sans-serif; color: #0F172A; margin: 0; padding: 16px; background: #FFFFFF; font-size: 12px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0B3D91; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-size: 20px; font-weight: 800; color: #0B3D91; }
    .sub { font-size: 11px; color: #475569; }
    .doc-id { text-align: right; }
    .doc-id .code { font-size: 16px; font-weight: 800; color: #0B3D91; font-family: monospace; }
    h2 { font-size: 13px; color: #0B3D91; border-left: 4px solid #0B3D91; padding-left: 8px; margin: 14px 0 8px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
    .box { border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; background: #F8FAFC; }
    .muted { color: #64748B; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 11px; }
    th, td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #EFF6FF; color: #0B3D91; font-weight: 700; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-weight: 700; font-size: 10px; }
    .badge-pass { background: #DCFCE7; color: #166534; }
    .badge-warning { background: #FEF3C7; color: #92400E; }
    .badge-fail { background: #FFEDD5; color: #9A3412; }
    .badge-critical { background: #FFE4E6; color: #9F1239; }
    .badge-insufficient_data { background: #E2E8F0; color: #334155; }
    .photos { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 6px; }
    .photos img { width: 140px; height: 100px; object-fit: cover; border-radius: 6px; border: 1px solid #CBD5E1; }
    .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
    .sig-box { border: 1px solid #CBD5E1; border-radius: 8px; padding: 10px; text-align: center; min-height: 110px; }
    .sig-box img { max-height: 64px; margin: 4px auto; display: block; }
    .footer { margin-top: 16px; padding-top: 8px; border-top: 1px solid #E2E8F0; font-size: 10px; color: #64748B; display: flex; justify-content: space-between; }
    .print-bar { margin-bottom: 12px; display: flex; justify-content: flex-end; gap: 8px; }
    .print-btn { background: #0B3D91; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 700; cursor: pointer; }
    @media print { .no-print { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="print-bar no-print">
    <button type="button" class="print-btn" onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button>
  </div>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(companyName)}</div>
      <div class="sub">รายงานปิดใบงานซ่อมบำรุง (Digital Work Order Service Report)</div>
    </div>
    <div class="doc-id">
      <div class="code">${escapeHtml(jobId)}</div>
      <div class="sub">สถานะ: <strong>${escapeHtml(stageMeta.labelTh)} (${escapeHtml(stage)})</strong>${subStatus ? ` · ${escapeHtml(getSubStatusLabel(subStatus))}` : ''}</div>
    </div>
  </div>

  <h2>1. ข้อมูลใบงานและสถานที่ (Work Order Info)</h2>
  <div class="grid">
    <div class="box">
      <strong>ผู้แจ้ง / แผนก:</strong> ${escapeHtml(safeStr(job.name, '-'))} (${escapeHtml(safeStr(job.department, '-'))})<br/>
      <strong>อาคาร / ชั้น / ตำแหน่ง:</strong> ${escapeHtml(building)} / ${escapeHtml(floor)} / ${escapeHtml(locationDetail)}<br/>
      <strong>เครื่องจักร (Asset):</strong> ${escapeHtml(safeStr(job.assetName, '-'))} (${escapeHtml(safeStr(job.assetId, '-'))})
    </div>
    <div class="box">
      <strong>หมวดอาการ:</strong> ${escapeHtml(safeStr(job.issueGroup, '-'))}<br/>
      <strong>ช่างผู้รับผิดชอบ:</strong> ${escapeHtml(safeStr(job.technician, '-'))}<br/>
      <strong>เวลาเริ่ม → ปิดงาน:</strong> ${escapeHtml(startedAt)} → ${escapeHtml(closedAt)}
    </div>
  </div>
  <div class="box" style="margin-top:8px;">
    <strong>อาการแจ้งซ่อม:</strong> ${escapeHtml(safeStr(job.description, '-'))}<br/>
    <strong>สาเหตุ (Root Cause):</strong> ${escapeHtml(rootCause)}<br/>
    <strong>วิธีแก้ไข (Resolution):</strong> ${escapeHtml(resolution)}
  </div>

  <h2>2. ความปลอดภัยพลังงาน (Smart LOTO Record)</h2>
  ${lotoHtml}

  <h2>3. ค่าตรวจวัดทางวิศวกรรม (Before / After Measurements)</h2>
  ${measRowsHtml}

  <h2>4. อะไหล่ที่เบิก/คืน (Inventory — 10_billing_inventory)</h2>
  ${partsHtml}

  ${
    beforePhotos.length > 0 || afterPhotos.length > 0
      ? `<h2>5. รูปถ่ายก่อนและหลังซ่อม</h2>
         <div class="photos">
           ${beforePhotos.map((u) => `<img src="${escapeHtml(u)}" alt="Before" />`).join('')}
           ${afterPhotos.map((u) => `<img src="${escapeHtml(u)}" alt="After" />`).join('')}
         </div>`
      : ''
  }

  <div class="sig-grid">
    <div class="sig-box">
      <div><strong>ช่างผู้ปฏิบัติงาน</strong></div>
      <div style="margin-top:28px;">${escapeHtml(safeStr(job.technician, exportedBy))}</div>
      <div class="sub">วันที่: ${escapeHtml(closedAt)}</div>
    </div>
    <div class="sig-box">
      <div><strong>ผู้ตรวจรับงาน / ลูกค้า</strong></div>
      ${signatureImg ? `<img src="${escapeHtml(signatureImg)}" alt="ลายเซ็นผู้ตรวจรับ" />` : '<div style="height:40px;"></div>'}
      <div>${escapeHtml(safeStr(job.signedByName || job.name, '-'))}</div>
      <div class="sub">${job.signedAt ? `ลงนามเมื่อ: ${escapeHtml(job.signedAt)}` : 'รอลงนามตรวจรับ'}</div>
    </div>
  </div>

  <div class="footer">
    <span>สร้างโดย ${escapeHtml(companyName)} · ผู้ส่งออก: ${escapeHtml(exportedBy)}</span>
    <span>Exported: ${escapeHtml(exportedAt)}</span>
  </div>
</body>
</html>`;
}

export interface PdfExportEnvironment {
  win?: {
    open?: (url?: string, target?: string, features?: string) => {
      document?: {
        open?: () => void;
        write?: (html: string) => void;
        close?: () => void;
      };
      focus?: () => void;
      print?: () => void;
    } | null;
    setTimeout?: typeof setTimeout;
  };
  doc?: {
    body?: {
      appendChild: (node: unknown) => void;
      removeChild: (node: unknown) => void;
    } | null;
    createElement: (tag: string) => unknown;
  };
  urlApi?: {
    createObjectURL: (blob: Blob) => string;
    revokeObjectURL: (url: string) => void;
  };
}

export function buildWorkOrderPdfFilename(jobId?: string): string {
  const safeId = safeStr(jobId, 'WORK_ORDER').replace(/[^A-Za-z0-9_-]/g, '_') || 'WORK_ORDER';
  return `TechFlow_WorkOrder_${safeId}.html`;
}

interface PrintableIframeLike {
  style?: Record<string, string>;
  setAttribute?: (k: string, v: string) => void;
  contentDocument?: { open?: () => void; write?: (s: string) => void; close?: () => void } | null;
  contentWindow?: {
    document?: { open?: () => void; write?: (s: string) => void; close?: () => void };
    focus?: () => void;
    print?: () => void;
  } | null;
}

interface DownloadAnchorLike {
  href: string;
  download: string;
  style?: Record<string, string>;
  click: () => void;
}

interface PdfExportDocumentLike {
  body?: {
    appendChild: (node: unknown) => void;
    removeChild: (node: unknown) => void;
  } | null;
  createElement: (tag: string) => unknown;
}

/**
 * Tier 2 fallback when window.open() is blocked: prints via a hidden <iframe>.
 */
export function printHtmlViaHiddenIframe(
  html: string,
  env?: PdfExportEnvironment
): boolean {
  const doc = (env?.doc ?? (typeof document !== 'undefined' ? document : undefined)) as
    | PdfExportDocumentLike
    | undefined;
  const win = env?.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!doc || !doc.body || typeof doc.createElement !== 'function') {
    return false;
  }

  let iframe: PrintableIframeLike | null = null;

  try {
    iframe = doc.createElement('iframe') as PrintableIframeLike | null;
    if (!iframe) return false;
    if (iframe.style) {
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';
    }
    iframe.setAttribute?.('aria-hidden', 'true');
    iframe.setAttribute?.('title', 'Work Order Print Frame');
    doc.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    const frameDoc = iframe.contentDocument || frameWin?.document;
    if (!frameWin || !frameDoc || typeof frameDoc.write !== 'function' || typeof frameWin.print !== 'function') {
      try {
        doc.body.removeChild(iframe);
      } catch {
        // ignore
      }
      return false;
    }

    frameDoc.open?.();
    frameDoc.write(html);
    frameDoc.close?.();
    frameWin.focus?.();
    frameWin.print();

    const targetFrame = iframe;
    const scheduleCleanup = win?.setTimeout ?? setTimeout;
    scheduleCleanup(() => {
      try {
        if (targetFrame && doc.body) doc.body.removeChild(targetFrame);
      } catch {
        // already removed
      }
    }, 1500);
    return true;
  } catch {
    if (iframe && doc.body) {
      try {
        doc.body.removeChild(iframe);
      } catch {
        // ignore
      }
    }
    return false;
  }
}

/**
 * Tier 3 fallback: downloads a self-contained Print-Ready .html file.
 */
export function downloadWorkOrderPrintHtml(
  html: string,
  filename: string,
  env?: PdfExportEnvironment
): boolean {
  const doc = (env?.doc ?? (typeof document !== 'undefined' ? document : undefined)) as
    | PdfExportDocumentLike
    | undefined;
  const urlApi = env?.urlApi ?? (typeof URL !== 'undefined' ? URL : undefined);
  if (!doc || !doc.body || !urlApi || typeof urlApi.createObjectURL !== 'function') {
    return false;
  }

  let objectUrl = '';
  try {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    objectUrl = urlApi.createObjectURL(blob);
    const link = doc.createElement('a') as DownloadAnchorLike;
    link.href = objectUrl;
    link.download = filename;
    if (link.style) link.style.display = 'none';
    doc.body.appendChild(link);
    link.click();
    doc.body.removeChild(link);
    return true;
  } catch {
    return false;
  } finally {
    if (objectUrl) {
      try {
        urlApi.revokeObjectURL(objectUrl);
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Exports a Closed Work Order PDF with resilient 3-tier fallback:
 * 1) window.open() popup print
 * 2) hidden <iframe> print() (when browser blocks popups)
 * 3) automatic Print-Ready .html file download (when iframe print is unavailable)
 */
export function exportClosedWorkOrderPdf(
  params: ClosedWorkOrderPdfParams,
  env?: PdfExportEnvironment
): WorkOrderPdfExportResult {
  const html = buildClosedWorkOrderPdfHtml(params);
  const filename = buildWorkOrderPdfFilename(params?.job?.id);

  const win = env?.win ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win && !env?.doc) {
    return { ok: true, mode: 'download', html, filename };
  }

  // Tier 1: Popup print window
  if (typeof win?.open === 'function') {
    try {
      const popup = win.open('', '_blank', 'width=920,height=780');
      if (popup && popup.document && typeof popup.document.write === 'function') {
        popup.document.open?.();
        popup.document.write(html);
        popup.document.close?.();
        popup.focus?.();
        const schedule = win.setTimeout ?? setTimeout;
        schedule(() => {
          try {
            popup.print?.();
          } catch {
            // Print dialog dismissed or restricted
          }
        }, 250);
        return { ok: true, mode: 'print', html, filename };
      }
    } catch {
      // Fall through to Tier 2 hidden iframe print
    }
  }

  // Tier 2: Hidden <iframe> print fallback (bypasses popup blockers)
  if (printHtmlViaHiddenIframe(html, env)) {
    return { ok: true, mode: 'iframe_print', html, filename };
  }

  // Tier 3: Download Print-Ready .html file
  if (downloadWorkOrderPrintHtml(html, filename, env)) {
    return { ok: true, mode: 'download', html, filename };
  }

  throw new Error(
    'ไม่สามารถเปิดหน้าต่างพิมพ์หรือดาวน์โหลดไฟล์รายงานได้ กรุณาตรวจสอบสิทธิ์ป๊อปอัป/ดาวน์โหลดของเบราว์เซอร์แล้วลองใหม่'
  );
}
