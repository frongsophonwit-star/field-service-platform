export interface PromptPayValidationResult {
  ok: boolean;
  normalized?: string;
  targetType?: 'PHONE' | 'TAX_ID';
  error?: string;
}

/**
 * Validates a Thai PromptPay target:
 * - 10-digit Thai mobile number starting with 0 (e.g. 0803848064)
 * - 13-digit Thai National ID / Tax ID
 */
export function validatePromptPayId(raw: string): PromptPayValidationResult {
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return { ok: true, normalized: '' };
  }
  if (digits.length === 10 && digits.startsWith('0')) {
    return { ok: true, normalized: digits, targetType: 'PHONE' };
  }
  if (digits.length === 13) {
    return { ok: true, normalized: digits, targetType: 'TAX_ID' };
  }
  return {
    ok: false,
    error: 'กรุณากรอกเบอร์พร้อมเพย์ 10 หลัก (ขึ้นต้นด้วย 0) หรือเลขบัตร/ผู้เสียภาษี 13 หลัก',
  };
}

function formatTlv(tag: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
}

/**
 * Standard CRC-16/CCITT-FALSE (polynomial 0x1021, initial value 0xFFFF)
 * required by EMVCo Merchant-Presented QR Code Specification (Tag 63).
 */
export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * Builds a valid Thai PromptPay EMVCo QR string for mobile banking apps.
 * Returns null if rawTarget is empty or invalid.
 */
export function buildPromptPayPayload(
  rawTarget: string,
  amountThb?: number
): string | null {
  const checked = validatePromptPayId(rawTarget);
  if (!checked.ok || !checked.normalized || !checked.targetType) {
    return null;
  }

  const hasAmount =
    typeof amountThb === 'number' && Number.isFinite(amountThb) && amountThb > 0;

  // Tag 29: Merchant Account Information (PromptPay AID A000000677010111)
  const aidField = formatTlv('00', 'A000000677010111');
  const targetField =
    checked.targetType === 'PHONE'
      ? formatTlv('01', `0066${checked.normalized.slice(1)}`)
      : formatTlv('02', checked.normalized);

  const segments: string[] = [
    formatTlv('00', '01'), // Payload Format Indicator
    formatTlv('01', hasAmount ? '12' : '11'), // 12 = Dynamic (with exact amount), 11 = Static
    formatTlv('29', `${aidField}${targetField}`),
    formatTlv('58', 'TH'), // Country Code
    formatTlv('53', '764'), // Currency: THB (ISO 4217)
  ];

  if (hasAmount) {
    segments.push(formatTlv('54', amountThb.toFixed(2)));
  }

  const withoutCrc = `${segments.join('')}6304`;
  const crc = computeCrc16Ccitt(withoutCrc);
  return `${withoutCrc}${crc}`;
}

export function formatPromptPayDisplay(rawTarget: string): string {
  const digits = rawTarget.replace(/\D/g, '');
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`;
  }
  return rawTarget;
}
