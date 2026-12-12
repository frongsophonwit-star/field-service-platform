import { mapFaultCodesToSpareParts } from '../services/sparePartsMapper';
import { evaluateTelemetryHealth, TelemetryMetricSample } from '../services/predictiveMaintenance';

export interface ETaxInvoicePayload {
  documentType: 'T03_TAX_INVOICE_RECEIPT';
  invoiceNo: string;
  issueDate: string;
  sellerTaxId: string;
  sellerName: string;
  buyerName: string;
  buyerTaxId: string;
  subtotalThb: number;
  vatRatePct: number;
  vatAmountThb: number;
  grandTotalThb: number;
  currency: 'THB';
}

export function buildETaxInvoicePayload(params: {
  invoiceNo: string;
  buyerName: string;
  buyerTaxId?: string;
  subtotalThb: number;
  includeVat?: boolean;
}): ETaxInvoicePayload {
  const subtotal = Math.max(0, Number(params.subtotalThb) || 0);
  const vatRate = params.includeVat ? 7 : 0;
  const vatAmount = Number(((subtotal * vatRate) / 100).toFixed(2));

  return {
    documentType: 'T03_TAX_INVOICE_RECEIPT',
    invoiceNo: params.invoiceNo,
    issueDate: new Date().toISOString(),
    sellerTaxId: '0000000000000',
    sellerName: 'TechFlow Service & Engineering Hub',
    buyerName: params.buyerName || 'ลูกค้าทั่วไป',
    buyerTaxId: params.buyerTaxId || '0000000000000',
    subtotalThb: subtotal,
    vatRatePct: vatRate,
    vatAmountThb: vatAmount,
    grandTotalThb: Number((subtotal + vatAmount).toFixed(2)),
    currency: 'THB',
  };
}

export function handleEnterpriseApiRequest(
  method: string,
  pathname: string,
  headers: Record<string, string | undefined>,
  body: Record<string, unknown>
): { status: number; payload: unknown } | null {
  if (!pathname.startsWith('/api/v1/enterprise/')) {
    return null;
  }

  const apiKey = headers['x-api-key'] || headers['X-API-Key'];
  if (!apiKey || String(apiKey).trim().length < 8) {
    return { status: 401, payload: { success: false, error: 'Missing or invalid X-API-Key' } };
  }

  if (method === 'POST' && pathname === '/api/v1/enterprise/parts/recommend') {
    const codes = Array.isArray(body.faultCodes) ? body.faultCodes.map(String) : [];
    const parts = mapFaultCodesToSpareParts(codes);
    return { status: 200, payload: { success: true, count: parts.length, parts } };
  }

  if (method === 'POST' && pathname === '/api/v1/enterprise/pdm/analyze') {
    const samples = Array.isArray(body.samples) ? (body.samples as TelemetryMetricSample[]) : [];
    const alerts = evaluateTelemetryHealth(samples);
    return { status: 200, payload: { success: true, alerts } };
  }

  if (method === 'POST' && pathname === '/api/v1/enterprise/etax/preview') {
    const doc = buildETaxInvoicePayload({
      invoiceNo: String(body.invoiceNo || `INV-${Date.now()}`),
      buyerName: String(body.buyerName || ''),
      buyerTaxId: body.buyerTaxId ? String(body.buyerTaxId) : undefined,
      subtotalThb: Number(body.subtotalThb || 0),
      includeVat: Boolean(body.includeVat),
    });
    return { status: 200, payload: { success: true, eTaxDocument: doc } };
  }

  return { status: 404, payload: { success: false, error: 'Unknown enterprise endpoint' } };
}
