export type ConfirmActionVariant =
  | 'approve'
  | 'danger'
  | 'warning'
  | 'loto'
  | 'role'
  | 'close-job';

export interface ConfirmActionVariantStyle {
  badgeLabel: string;
  defaultConfirmLabel: string;
  iconBgClass: string;
  confirmButtonClass: string;
  accentBorderClass: string;
}

export function getConfirmActionVariantStyle(
  variant: ConfirmActionVariant = 'approve'
): ConfirmActionVariantStyle {
  switch (variant) {
    case 'danger':
      return {
        badgeLabel: 'ยืนยันการลบ / ปฏิเสธ',
        defaultConfirmLabel: 'ยืนยันดำเนินการ',
        iconBgClass: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
        confirmButtonClass: 'bg-rose-600 text-white hover:bg-rose-700',
        accentBorderClass: 'border-rose-200',
      };
    case 'warning':
      return {
        badgeLabel: 'ตรวจสอบก่อนดำเนินการ',
        defaultConfirmLabel: 'ยืนยันดำเนินการ',
        iconBgClass: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
        confirmButtonClass: 'bg-amber-600 text-white hover:bg-amber-700',
        accentBorderClass: 'border-amber-200',
      };
    case 'loto':
      return {
        badgeLabel: 'ความปลอดภัย LOTO',
        defaultConfirmLabel: 'ยืนยันความปลอดภัย LOTO',
        iconBgClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
        confirmButtonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
        accentBorderClass: 'border-emerald-200',
      };
    case 'role':
      return {
        badgeLabel: 'เปลี่ยนแปลงสิทธิ์ RBAC',
        defaultConfirmLabel: 'ยืนยันเปลี่ยนสิทธิ์',
        iconBgClass: 'bg-blue-50 text-[#0F244A] ring-1 ring-blue-200',
        confirmButtonClass: 'bg-[#0F244A] text-white hover:bg-[#173A7A]',
        accentBorderClass: 'border-blue-200',
      };
    case 'close-job':
      return {
        badgeLabel: 'ปิดงานซ่อมบำรุง',
        defaultConfirmLabel: 'ยืนยันปิดงานซ่อม',
        iconBgClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
        confirmButtonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
        accentBorderClass: 'border-emerald-200',
      };
    case 'approve':
    default:
      return {
        badgeLabel: 'อนุมัติรายการ',
        defaultConfirmLabel: 'ยืนยันอนุมัติ',
        iconBgClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
        confirmButtonClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
        accentBorderClass: 'border-emerald-200',
      };
  }
}

export function validateConfirmActionReason(
  requireReason: boolean,
  reason: string
): { valid: boolean; error?: string } {
  if (!requireReason) return { valid: true };
  const cleaned = String(reason || '').trim();
  if (cleaned.length < 3) {
    return { valid: false, error: 'กรุณาระบุเหตุผลประกอบอย่างน้อย 3 ตัวอักษรเพื่อบันทึก Audit Log' };
  }
  return { valid: true };
}
