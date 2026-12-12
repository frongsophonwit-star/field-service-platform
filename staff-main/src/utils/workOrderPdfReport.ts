import type {
  EngineeringMeasurementEntry,
  InventoryMovementRecord,
  RepairTicket,
  SmartLotoRecord,
  StockTransaction,
} from '../types';
import type { WorkOrderWorkflowOverlay } from '../services/coreDataAdapter';
import { getNonLotoReasonLabel, getSubStatusLabel, mapLegacyStatusToStage, STAGE_META_MAP } from './workOrderWorkflow';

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

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeImageHref(url?: string): boolean {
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
 * Generates a self-contained, XSS-safe, A4 print-ready HTML document for Closed Work Order PDF Export.
 */
export function buildClosedWorkOrderPdfHtml(params: ClosedWorkOrderPdfParams): string {
  const {
    companyName = 'Tech Flow',
    job,
    workflow,
    lotoRecord,
    measurements = [],
    stockTransactions = [],
    inventoryMovements = [],
    exportedBy = 'Tech Flow User',
    exportedAt = new Date().toISOString(),
  } = params;

  const stage = mapLegacyStatusToStage(job.status, workflow?.workflowStage || job.workflowStage);
  const stageMeta = STAGE_META_MAP[stage];
  const subStatus = workflow?.subStatus || job.subStatus || '';
  const building = workflow?.building || job.building || '-';
  const floor = workflow?.floor || job.floor || '-';
  const locationDetail = workflow?.locationDetail || job.locationDetail || job.department || '-';
  const rootCause = workflow?.rootCause || job.rootCause || '-';
  const resolution = workflow?.resolutionSummary || job.resolutionSummary || job.note || '-';
  const startedAt = workflow?.startedAt || job.startedAt || job.timestamp || '-';
  const closedAt = workflow?.closedAt || job.closedAt || job.completedAt || '-';
  const activeLoto = lotoRecord || workflow?.lotoRecord || job.lotoRecord || null;

  // Consolidate parts used from StockTransaction (canonical) or InventoryMovementRecord fallback
  const jobStockTx = stockTransactions.filter(
    (t) =>
      (t.status || 'ACTIVE') !== 'VOID' &&
      t.ref.trim().toUpperCase() === job.id.trim().toUpperCase()
  );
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
            sku: t.sku,
            name: t.productName,
            action: t.type === 'OUT' ? 'เบิกใช้ (ISSUE)' : 'คืนคลัง (RETURN)',
            qty,
            unit: t.unit || 'ชิ้น',
            totalCost: t.type === 'OUT' ? unitCost * qty : -(unitCost * qty),
          };
        })
      : inventoryMovements
          .filter((m) => m.job_id.trim().toUpperCase() === job.id.trim().toUpperCase())
          .map((m) => ({
            sku: m.sku,
            name: m.part_name,
            action: m.action === 'ISSUE' ? 'เบิกใช้ (ISSUE)' : 'คืนคลัง (RETURN)',
            qty: Number(m.qty) || 0,
            unit: m.unit || 'ชิ้น',
            totalCost:
              m.action === 'ISSUE'
                ? Number(m.total_cost_thb) || 0
                : -(Number(m.total_cost_thb) || 0),
          }));

  const totalPartsCost = partsRows.reduce((sum, r) => sum + (Number(r.totalCost) || 0), 0);

  const lotoHtml = activeLoto
    ? activeLoto.startCheck.decision === 'REQUIRED'
      ? `
        <div class="box">
          <strong>Smart LOTO:</strong> ดำเนินการ LOTO แล้ว · เลขใบอนุญาต: ${escapeHtml(activeLoto.startCheck.permitNumber || 'แนบรูปหลักฐาน')}
          <br/>PPE: ${activeLoto.startCheck.ppeChecked ? '✓ ผ่าน' : '✗'} · ตัดแยก/คล้องกุญแจ: ${activeLoto.startCheck.isolatedAndLocked ? '✓ ผ่าน' : '✗'} · <strong>Live-Dead-Live Test:</strong> ${activeLoto.startCheck.liveDeadLiveVerified ? '✓ ผ่าน' : '✗'}
          <br/>ผู้ประเมิน: ${escapeHtml(activeLoto.startCheck.assessorName)} (${escapeHtml(activeLoto.startCheck.assessedAt)})
          <br/><strong>ด่านถอด LOTO และจ่ายไฟกลับ:</strong> ${
            activeLoto.deisolationCheck?.reenergizedVerified
              ? `✓ ยืนยันถอด LOTO และจ่ายไฟกลับแล้ว โดย ${escapeHtml(activeLoto.deisolationCheck.confirmedBy)} (${escapeHtml(activeLoto.deisolationCheck.confirmedAt)})`
              : '⚠ ยังไม่ยืนยันถอด LOTO'
          }
        </div>`
      : `
        <div class="box">
          <strong>Smart LOTO:</strong> ไม่ต้องทำ LOTO (Exempt Approved)
          <br/>เหตุผลมาตรฐาน: ${escapeHtml(getNonLotoReasonLabel(activeLoto.startCheck.nonLotoReasonCode))}
          ${activeLoto.startCheck.nonLotoReasonNote ? `<br/>หมายเหตุ: ${escapeHtml(activeLoto.startCheck.nonLotoReasonNote)}` : ''}
          <br/>ผู้ประเมิน: ${escapeHtml(activeLoto.startCheck.assessorName)} (${escapeHtml(activeLoto.startCheck.assessedAt)})
        </div>`
    : `<div class="box muted">ยังไม่มีบันทึก Smart LOTO ในใบงานนี้</div>`;

  const measRowsHtml =
    measurements.length > 0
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
            ${measurements
              .map(
                (m) => `<tr>
                  <td>${m.phase === 'AFTER_REPAIR' ? 'หลังซ่อม' : 'ก่อนซ่อม'}</td>
                  <td>${escapeHtml(m.parameterLabel)}</td>
                  <td><strong>${
                    m.measuredValue === null
                      ? 'N/A'
                      : `${(Number(m.measuredValue) || 0).toLocaleString('th-TH')} ${escapeHtml(m.unit)}`
                  }</strong></td>
                  <td>${(Number(m.threshold.normalMin) || 0).toLocaleString('th-TH')}–${(Number(m.threshold.normalMax) || 0).toLocaleString('th-TH')} ${escapeHtml(m.unit)}</td>
                  <td><span class="badge badge-${escapeHtml(m.status.toLowerCase())}">${escapeHtml(m.status)}</span></td>
                  <td>${escapeHtml(m.instrumentNameCode)}${m.preliminaryRootCause ? `<br/><em>สาเหตุ: ${escapeHtml(m.preliminaryRootCause)}</em>` : ''}</td>
                </tr>`
              )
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

  const beforePhotos = (job.beforePhotoUrls || []).filter(isSafeImageHref).slice(0, 2);
  const afterPhotos = (job.afterPhotoUrls || []).filter(isSafeImageHref).slice(0, 2);
  const signatureImg = isSafeImageHref(job.customerSignatureUrl) ? job.customerSignatureUrl : '';

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <title>รายงานปิดงาน ${escapeHtml(job.id)} — ${escapeHtml(companyName)}</title>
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
    @media print { .no-print { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">${escapeHtml(companyName)}</div>
      <div class="sub">รายงานปิดใบงานซ่อมบำรุง (Digital Work Order Service Report)</div>
    </div>
    <div class="doc-id">
      <div class="code">${escapeHtml(job.id)}</div>
      <div class="sub">สถานะ: <strong>${escapeHtml(stageMeta.labelTh)} (${escapeHtml(stage)})</strong>${subStatus ? ` · ${escapeHtml(getSubStatusLabel(subStatus))}` : ''}</div>
    </div>
  </div>

  <h2>1. ข้อมูลใบงานและสถานที่ (Work Order Info)</h2>
  <div class="grid">
    <div class="box">
      <strong>ผู้แจ้ง / แผนก:</strong> ${escapeHtml(job.name)} (${escapeHtml(job.department)})<br/>
      <strong>อาคาร / ชั้น / ตำแหน่ง:</strong> ${escapeHtml(building)} / ${escapeHtml(floor)} / ${escapeHtml(locationDetail)}<br/>
      <strong>เครื่องจักร (Asset):</strong> ${escapeHtml(job.assetName || '-')} (${escapeHtml(job.assetId || '-')})
    </div>
    <div class="box">
      <strong>หมวดอาการ:</strong> ${escapeHtml(job.issueGroup)}<br/>
      <strong>ช่างผู้รับผิดชอบ:</strong> ${escapeHtml(job.technician || '-')}<br/>
      <strong>เวลาเริ่ม → ปิดงาน:</strong> ${escapeHtml(startedAt)} → ${escapeHtml(closedAt)}
    </div>
  </div>
  <div class="box" style="margin-top:8px;">
    <strong>อาการแจ้งซ่อม:</strong> ${escapeHtml(job.description || '-')}<br/>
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
      <div style="margin-top:28px;">${escapeHtml(job.technician || exportedBy)}</div>
      <div class="sub">วันที่: ${escapeHtml(closedAt)}</div>
    </div>
    <div class="sig-box">
      <div><strong>ผู้ตรวจรับงาน / ลูกค้า</strong></div>
      ${signatureImg ? `<img src="${escapeHtml(signatureImg)}" alt="ลายเซ็นผู้ตรวจรับ" />` : '<div style="height:40px;"></div>'}
      <div>${escapeHtml(job.signedByName || job.name || '-')}</div>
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

export function exportClosedWorkOrderPdf(params: ClosedWorkOrderPdfParams): {
  mode: 'print' | 'download';
  html: string;
} {
  const html = buildClosedWorkOrderPdfHtml(params);
  if (typeof window === 'undefined') {
    return { mode: 'download', html };
  }

  const popup = window.open('', '_blank', 'width=920,height=780');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => {
      try {
        popup.print();
      } catch {
        // Ignore print dialog error
      }
    }, 250);
    return { mode: 'print', html };
  }

  // Fallback when browser blocks popups: download printable HTML file
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `TechFlow_WorkOrder_${params.job.id.replace(/[^A-Za-z0-9_-]/g, '_')}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { mode: 'download', html };
}
