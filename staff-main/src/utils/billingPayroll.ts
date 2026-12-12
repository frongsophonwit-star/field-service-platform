export interface BillingLineItem { description: string; qty: number; unitPrice: number; }
export function calcInvoiceTotals(items: BillingLineItem[], whtRate = 0.03) {
  const subtotal = items.reduce((s, x) => s + x.qty * x.unitPrice, 0);
  const vat = +(subtotal * 0.07).toFixed(2);
  const wht = +(subtotal * whtRate).toFixed(2);
  return { subtotal, vat, wht, grandTotal: +(subtotal + vat - wht).toFixed(2) };
}
export function exportPayrollCsv(rows: Array<{ staffId: string; name: string; normalHours: number; otHours: number }>) {
  const header = "staff_id,name,normal_hours,ot_hours";
  return [header, ...rows.map(r => `${r.staffId},"${r.name.replace(/"/g, '""')}",${r.normalHours},${r.otHours}`)].join("\n");
}
