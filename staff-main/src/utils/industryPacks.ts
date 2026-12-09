import type {
  IndustryProfileConfig,
  IndustryTemplate,
  IndustryTemplateOverride,
  IndustryType,
  UserAccessRole,
} from '../types';

export const INDUSTRY_TYPES: IndustryType[] = [
  'building_mep',
  'general_service',
  'auto_fleet',
];

export const DEFAULT_INDUSTRY_PROFILE_CONFIG: IndustryProfileConfig = {
  enabledPacks: ['general_service'],
  templateOverrides: {},
};

export const INDUSTRY_PACK_TEMPLATES: Record<IndustryType, IndustryTemplate> = {
  building_mep: {
    templateId: 'building_mep_standard_v1',
    label: 'อาคาร / MEP',
    issueGroups: ['ไฟฟ้า', 'ประปา', 'HVAC', 'ลิฟต์', 'ระบบป้องกันอัคคีภัย'],
    defaultParts: ['เบรกเกอร์', 'คอนแทคเตอร์', 'วาล์ว', 'ฟิลเตอร์ HVAC', 'เซนเซอร์ดับเพลิง'],
    checklistItems: [
      'ตรวจเช็กสภาพอุปกรณ์และจุดเชื่อมต่อ',
      'วัดค่ามิเตอร์และบันทึกค่าก่อน/หลัง',
      'ทดสอบการทำงานและระบบความปลอดภัย',
      'ทำความสะอาดพื้นที่และส่งมอบงาน',
    ],
    customFields: [
      { key: 'asset_code', label: 'รหัสทรัพย์สิน', type: 'text', required: true },
      { key: 'building_zone', label: 'ชั้น/โซนอาคาร', type: 'text', required: true },
      { key: 'meter_value', label: 'ค่ามิเตอร์', type: 'number', required: false },
    ],
  },
  general_service: {
    templateId: 'general_service_standard_v1',
    label: 'ทีมช่างบริการทั่วไป',
    issueGroups: [
      '🏢 งานโครงสร้าง ฝ้า ผนัง และประตูหน้าต่าง',
      '❄️ ระบบปรับอากาศและระบายอากาศ (HVAC)',
      '⚙️ งานซ่อมบำรุงทั่วไป / เครื่องมือกล',
      '⚡ ระบบไฟฟ้ากำลังและแสงสว่าง',
      '🔒 ระบบรักษาความปลอดภัย กล้องวงจรปิด',
      '💻 ระบบคอมพิวเตอร์ เน็ตเวิร์ก และไอที',
      '⚙️ งานติดตั้ง',
      'อื่นๆ',
    ],
    defaultParts: ['ฟิวส์', 'รีเลย์', 'สายไฟ', 'แบริ่ง', 'ซีล'],
    checklistItems: [
      'ตรวจเช็กอาการและสภาพอุปกรณ์',
      'ยืนยันสาเหตุและพื้นที่เสี่ยง',
      'ทดสอบการทำงานหลังซ่อม',
      'ส่งมอบงานและแจ้งผู้ติดต่อ',
    ],
    customFields: [
      { key: 'equipment_model', label: 'รุ่นอุปกรณ์', type: 'text', required: true },
      { key: 'serial_number', label: 'Serial Number', type: 'text', required: false },
      { key: 'on_site_symptom', label: 'อาการหน้างาน', type: 'text', required: true },
    ],
  },
  auto_fleet: {
    templateId: 'auto_fleet_standard_v1',
    label: 'อู่ / ศูนย์ซ่อมยานยนต์และฟลีต',
    issueGroups: ['เครื่องยนต์', 'ระบบไฟฟ้ายานยนต์', 'เบรก', 'ช่วงล่าง', 'OBD2 / DTC'],
    defaultParts: ['หัวเทียน', 'คอยล์จุดระเบิด', 'เซนเซอร์ O2', 'ผ้าเบรก', 'แบตเตอรี่'],
    checklistItems: [
      'ตรวจเช็กทะเบียนรถและเลขตัวถัง',
      'อ่านรหัส DTC และบันทึกค่าก่อนซ่อม',
      'ทดสอบการขับและล้าง DTC หลังซ่อม',
      'ยืนยันเลขไมล์และส่งมอบรถ',
    ],
    customFields: [
      { key: 'license_plate', label: 'ทะเบียนรถ', type: 'text', required: true },
      { key: 'odometer', label: 'เลขไมล์', type: 'number', required: true },
      { key: 'vin', label: 'เลขตัวถัง VIN', type: 'text', required: true },
    ],
  },
};

function cleanStringList(input: unknown, limit = 40): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    const value = typeof item === 'string' ? item.trim().slice(0, 160) : '';
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
    if (result.length >= limit) break;
  }
  return result;
}

export function normalizeIndustryProfileConfig(input?: Partial<IndustryProfileConfig> | null): IndustryProfileConfig {
  const enabled = Array.isArray(input?.enabledPacks)
    ? input.enabledPacks.filter((v): v is IndustryType => INDUSTRY_TYPES.includes(v))
    : [];
  const enabledPacks = Array.from(new Set(enabled));
  const templateOverrides: Partial<Record<IndustryType, IndustryTemplateOverride>> = {};
  for (const type of INDUSTRY_TYPES) {
    const raw = input?.templateOverrides?.[type];
    if (!raw) continue;
    const override: IndustryTemplateOverride = {};
    const issueGroups = cleanStringList(raw.issueGroups);
    const defaultParts = cleanStringList(raw.defaultParts);
    const checklistItems = cleanStringList(raw.checklistItems);
    if (issueGroups.length) override.issueGroups = issueGroups;
    if (defaultParts.length) override.defaultParts = defaultParts;
    if (checklistItems.length) override.checklistItems = checklistItems;
    if (Object.keys(override).length) templateOverrides[type] = override;
  }
  return {
    enabledPacks: enabledPacks.length ? enabledPacks : ['general_service'],
    templateOverrides,
    updatedAt: typeof input?.updatedAt === 'string' ? input.updatedAt : undefined,
    updatedBy: typeof input?.updatedBy === 'string' ? input.updatedBy : undefined,
  };
}

export function resolveIndustryTemplate(
  profile: IndustryProfileConfig,
  industryType: IndustryType
): IndustryTemplate {
  const base = INDUSTRY_PACK_TEMPLATES[industryType];
  const override = profile.templateOverrides[industryType];
  return {
    ...base,
    issueGroups: override?.issueGroups?.length ? override.issueGroups : base.issueGroups,
    defaultParts: override?.defaultParts?.length ? override.defaultParts : base.defaultParts,
    checklistItems: override?.checklistItems?.length ? override.checklistItems : base.checklistItems,
  };
}

export function validateIndustryCustomFields(
  template: IndustryTemplate,
  values: Record<string, string> | undefined
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  for (const field of template.customFields) {
    const raw = values?.[field.key] ?? '';
    const value = String(raw).trim();
    if (field.required && !value) errors.push(`กรุณากรอก ${field.label}`);
    if (field.type === 'number' && value && !Number.isFinite(Number(value))) {
      errors.push(`${field.label} ต้องเป็นตัวเลข`);
    }
    if (field.type === 'select' && value && field.options && !field.options.includes(value)) {
      errors.push(`${field.label} ไม่อยู่ในตัวเลือกที่กำหนด`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function canManageIndustryPacks(role?: UserAccessRole | null): boolean {
  return role === 'Admin';
}
