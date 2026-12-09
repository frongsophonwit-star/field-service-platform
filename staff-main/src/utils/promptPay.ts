/**
 * Standard Bank of Thailand (BOT) / EMVCo Thai PromptPay QR Payload Generator
 * Supports 10-digit Thai mobile numbers, 13-digit National/Tax IDs, and 15-digit e-Wallet IDs
 * with optional dynamic amount (Tag 54) and standard CRC-16/CCITT-FALSE checksum (Tag 63).
 */

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function crc16CcittFalse(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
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

export function sanitizePromptPayTarget(rawTarget: string): {
  type: 'MOBILE' | 'TAX_ID' | 'EWALLET' | 'INVALID';
  formattedValue: string;
  subTag: '01' | '02' | '03';
  displayLabel: string;
} {
  const digits = String(rawTarget || '').replace(/\D/g, '');
  // Thai mobile: 08x/09x/06x (10 digits) or 66xxxxxxxxx (11 digits)
  if (digits.length === 10 && digits.startsWith('0')) {
    return {
      type: 'MOBILE',
      subTag: '01',
      formattedValue: `0066${digits.slice(1)}`,
      displayLabel: `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`,
    };
  }
  if (digits.length === 11 && digits.startsWith('66')) {
    return {
      type: 'MOBILE',
      subTag: '01',
      formattedValue: `00${digits}`,
      displayLabel: `0${digits.slice(2, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`,
    };
  }
  if (digits.length === 13) {
    return {
      type: 'TAX_ID',
      subTag: '02',
      formattedValue: digits,
      displayLabel: `${digits.slice(0, 1)}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits.slice(12)}`,
    };
  }
  if (digits.length === 15) {
    return {
      type: 'EWALLET',
      subTag: '03',
      formattedValue: digits,
      displayLabel: digits,
    };
  }
  return {
    type: 'INVALID',
    subTag: '01',
    formattedValue: '',
    displayLabel: '',
  };
}

export function buildPromptPayPayload(rawTarget: string, amount?: number): string {
  const target = sanitizePromptPayTarget(rawTarget);
  if (target.type === 'INVALID') {
    throw new Error('กรุณาระบุหมายเลขพร้อมเพย์ (เบอร์มือถือ 10 หลัก หรือ เลขประจำตัวผู้เสียภาษี 13 หลัก)');
  }

  const hasAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
  // Tag 00: Payload Format Indicator = "01"
  // Tag 01: Point of Initiation Method ("11" = static, "12" = dynamic with amount)
  const merchantAccount = [
    tlv('00', 'A000000677010111'), // BOT PromptPay AID
    tlv(target.subTag, target.formattedValue),
  ].join('');

  const parts = [
    tlv('00', '01'),
    tlv('01', hasAmount ? '12' : '11'),
    tlv('29', merchantAccount),
    tlv('58', 'TH'),
    tlv('53', '764'), // THB ISO 4217
  ];

  if (hasAmount) {
    parts.push(tlv('54', amount!.toFixed(2)));
  }

  const payloadWithoutCrc = `${parts.join('')}6304`;
  const checksum = crc16CcittFalse(payloadWithoutCrc);
  return `${payloadWithoutCrc}${checksum}`;
}
