import {
  STANDARD_REPAIR_KNOWLEDGE_SEED,
  type KnowledgeBranchId,
  type KnowledgeSourceType,
  type StandardRepairKnowledgeRecord,
  type VerifiedKnowledgeSearchResult,
} from '@field-service/contracts';

export interface RawRepairKnowledgeInput {
  industryPack: string;
  equipmentCategory: string;
  symptomOrDtc: string;
  measuredValues?: Record<string, string | number>;
  partsReplaced?: string[];
  fixSummary: string;
  aiFeedbackScore?: number;
  tenant_id?: string;
}

export interface PdpaSafeKnowledgeRecord {
  id: string;
  industryPack: string;
  equipmentCategory: string;
  symptomOrDtc: string;
  measuredValues: Record<string, string | number>;
  partsReplaced: string[];
  verifiedFixSummary: string;
  aiFeedbackScore: number;
  pdpa_sanitized: true;
  createdAt: string;
  tenant_id?: string;
}

const inMemoryKnowledgeOutbox: PdpaSafeKnowledgeRecord[] = [];
const knowledgeDatabase = new Map<string, StandardRepairKnowledgeRecord>(
  STANDARD_REPAIR_KNOWLEDGE_SEED.map((record) => [record.id, structuredClone(record)])
);

const PHYSICAL_VALUE_RANGES: Record<string, { min: number; max: number }> = {
  battery_v: { min: 8, max: 16 },
  charging_v: { min: 10, max: 16 },
  coil_ohm: { min: 0, max: 100 },
  map_kpa: { min: 0, max: 300 },
  map_kpa_at_key_on: { min: 0, max: 300 },
  vcc_v: { min: 0, max: 15 },
  input_v: { min: 0, max: 500 },
  standby_v: { min: 0, max: 500 },
  l1_l2_v: { min: 0, max: 500 },
  l2_l3_v: { min: 0, max: 500 },
  l3_l1_v: { min: 0, max: 500 },
  current_a: { min: 0, max: 1000 },
  fuel_trim_percent: { min: -100, max: 100 },
  engine_temp_c: { min: -40, max: 150 },
};

function hasPoisonedPhysicalValue(values: Record<string, string | number>): boolean {
  return Object.entries(values).some(([key, raw]) => {
    const range = PHYSICAL_VALUE_RANGES[key.toLowerCase()];
    if (!range) return false;
    const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
    return !Number.isFinite(parsed) || parsed < range.min || parsed > range.max;
  });
}

/**
 * ลบเบอร์โทรศัพท์ เลขทะเบียน และข้อมูลระบุตัวตนออกจากข้อความช่างก่อนเข้าฐานความรู้ AI (PDPA Safe)
 */
export function stripPersonalIdentifiers(text: string): string {
  return String(text || '')
    .replace(/0[689]\d[-.\s]?\d{3}[-.\s]?\d{4}/g, '[REDACTED_PHONE]')
    .replace(/[1-9]?[ก-ฮ]{2}\s?\d{1,4}/g, '[REDACTED_PLATE]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    .trim();
}

function redactValue(value: unknown): unknown {
  if (typeof value === 'string') return stripPersonalIdentifiers(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, redactValue(nested)])
    );
  }
  return value;
}

function normalizeSourceType(value: unknown): KnowledgeSourceType {
  return value === 'SHOP_VERIFIED' || value === 'FIELD_CASE'
    ? value
    : 'MANUAL_REF';
}

function normalizeBranch(value: unknown): KnowledgeBranchId {
  if (value === 'AUTO_OBD2' || value === 'auto_fleet') return 'AUTO_OBD2';
  if (value === 'MOTO_ECU') return 'MOTO_ECU';
  if (value === 'BOARD_REPAIR') return 'BOARD_REPAIR';
  if (value === 'BUILDING_MEP' || value === 'building_mep') return 'BUILDING_MEP';
  return 'BUILDING_MEP';
}

function normalizeKnowledgeRecord(
  raw: Partial<StandardRepairKnowledgeRecord> & Record<string, unknown>,
  tenantId?: string
): StandardRepairKnowledgeRecord {
  const rawRecord = raw as Record<string, unknown>;
  const id = String(rawRecord.id || `know-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  let measured: Record<string, string | number | boolean> = {};
  if (rawRecord.measured_values_json && typeof rawRecord.measured_values_json === 'object') {
    measured = rawRecord.measured_values_json as Record<string, string | number | boolean>;
  } else if (typeof rawRecord.measured_values_json === 'string') {
    try {
      measured = JSON.parse(rawRecord.measured_values_json) as Record<string, string | number | boolean>;
    } catch {
      measured = {};
    }
  }
  const verifiedSteps = Array.isArray(rawRecord.verified_fix_steps)
    ? rawRecord.verified_fix_steps.map(String)
    : typeof rawRecord.verified_fix_steps === 'string'
      ? rawRecord.verified_fix_steps.split('|').map((step) => step.trim()).filter(Boolean)
      : [];
  const replacedParts = Array.isArray(rawRecord.replaced_parts_json)
    ? rawRecord.replaced_parts_json.map(String)
    : typeof rawRecord.replaced_parts_json === 'string'
      ? rawRecord.replaced_parts_json.split('|').map((part) => part.trim()).filter(Boolean)
      : [];
  return {
    id,
    tenant_id: tenantId || (typeof rawRecord.tenant_id === 'string' ? rawRecord.tenant_id : undefined),
    branch: normalizeBranch(rawRecord.branch),
    source_type: normalizeSourceType(rawRecord.source_type),
    make_model_year: stripPersonalIdentifiers(String(rawRecord.make_model_year || '')),
    dtc_or_symptom: stripPersonalIdentifiers(String(rawRecord.dtc_or_symptom || '')),
    measured_values_json: redactValue(measured) as Record<string, string | number | boolean>,
    root_cause: stripPersonalIdentifiers(String(raw.root_cause || '')),
    verified_fix_steps: verifiedSteps.map(stripPersonalIdentifiers),
    replaced_parts_json: replacedParts.map(stripPersonalIdentifiers),
    source_reference: rawRecord.source_reference
      ? stripPersonalIdentifiers(String(rawRecord.source_reference))
      : undefined,
    updated_at: new Date().toISOString(),
  };
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      cells.push(cell);
      cell = '';
    } else {
      cell += char;
    }
  }
  cells.push(cell);
  return cells;
}

function parseCsv(content: string): Array<Record<string, unknown>> {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((header) => header.trim());
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']));
  });
}

export function searchStandardKnowledge(params: {
  tenant_id: string;
  branch?: KnowledgeBranchId;
  query?: string;
  industry_pack?: string;
  measured_values_json?: Record<string, string | number | boolean>;
  source_type?: KnowledgeSourceType;
  limit?: number;
}): VerifiedKnowledgeSearchResult[] {
  const query = (params.query || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const requestedBranch = params.branch || normalizeBranch(params.industry_pack);
  const queryTokens = query.split(/[\s,;:/()[\]-]+/).filter((token) => token.length >= 2);
  const measured = params.measured_values_json || {};

  return [...knowledgeDatabase.values()]
    .filter((record) =>
      (!record.tenant_id || record.tenant_id === params.tenant_id) &&
      (!params.branch && !params.industry_pack || record.branch === requestedBranch) &&
      (!params.source_type || record.source_type === params.source_type)
    )
    .map((record) => {
      const haystack = `${record.make_model_year} ${record.dtc_or_symptom} ${record.root_cause} ${record.verified_fix_steps.join(' ')}`
        .toLowerCase();
      const textMatches = queryTokens.reduce(
        (score, token) => score + (haystack.includes(token) ? 1 : 0),
        0
      );
      const textScore = queryTokens.length ? textMatches / queryTokens.length : 1;
      const measuredEntries = Object.entries(measured);
      let measuredMatches = 0;
      measuredEntries.forEach(([key, actual]) => {
        const expected = record.measured_values_json[key];
        if (expected === undefined) return;
        const actualNumber = Number(actual);
        const expectedText = String(expected);
        const range = expectedText.match(/^(-?\d+(?:\.\d+)?)\s*[-–]\s*(-?\d+(?:\.\d+)?)$/);
        if (range) {
          if (Number.isFinite(actualNumber) &&
            actualNumber >= Number(range[1]) &&
            actualNumber <= Number(range[2])) measuredMatches += 1;
        } else if (Number.isFinite(actualNumber) && Number(expected) === actualNumber) {
          measuredMatches += 1;
        } else if (String(expected).toLowerCase() === String(actual).toLowerCase()) {
          measuredMatches += 1;
        }
      });
      const measuredScore = measuredEntries.length
        ? measuredMatches / measuredEntries.length
        : 1;
      const confidence = Math.round(
        Math.max(0, Math.min(100, (textScore * 0.65 + measuredScore * 0.35) * 100))
      );
      const recommendedParts = record.replaced_parts_json.map((part, index) => ({
        sku: `WEB-${record.branch}-${index + 1}`,
        part_name: part,
        affiliate_url: `/?promo=affiliate&sku=${encodeURIComponent(part)}`,
        source: 'WEB_MAIN_CATALOG' as const,
      }));
      return {
        ...record,
        confidence_score: confidence,
        recommended_parts: recommendedParts,
        measured_value_match: {
          matched: measuredMatches,
          total: measuredEntries.length,
          score: Math.round(measuredScore * 100),
        },
      };
    })
    .filter((record) => !query || record.confidence_score > 0)
    .sort((a, b) => b.confidence_score - a.confidence_score)
    .slice(0, limit);
}

export function importKnowledgeRecords(
  format: 'json' | 'csv',
  content: string | StandardRepairKnowledgeRecord[],
  tenantId: string
): { imported: number; ids: string[] } {
  const parsed: Array<Partial<StandardRepairKnowledgeRecord> & Record<string, unknown>> =
    format === 'json'
      ? (typeof content === 'string'
          ? JSON.parse(content) as Array<Partial<StandardRepairKnowledgeRecord>>
          : content)
      : parseCsv(content as string);
  if (!Array.isArray(parsed)) throw new Error('Knowledge import must be an array');
  const ids: string[] = [];
  parsed.forEach((raw) => {
    const record = normalizeKnowledgeRecord(raw, tenantId);
    knowledgeDatabase.set(record.id, record);
    ids.push(record.id);
  });
  return { imported: ids.length, ids };
}

export function enqueuePdpaSafeKnowledge(input: RawRepairKnowledgeInput): PdpaSafeKnowledgeRecord {
  const record: PdpaSafeKnowledgeRecord = {
    id: `know-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    industryPack: input.industryPack || 'GENERAL',
    equipmentCategory: stripPersonalIdentifiers(input.equipmentCategory),
    symptomOrDtc: stripPersonalIdentifiers(input.symptomOrDtc),
    measuredValues: redactValue(input.measuredValues || {}) as Record<string, string | number>,
    partsReplaced: (input.partsReplaced || []).map(stripPersonalIdentifiers),
    verifiedFixSummary: stripPersonalIdentifiers(input.fixSummary),
    aiFeedbackScore: input.aiFeedbackScore ?? 1,
    pdpa_sanitized: true,
    createdAt: new Date().toISOString(),
    tenant_id: input.tenant_id,
  };

  inMemoryKnowledgeOutbox.push(record);
  if (inMemoryKnowledgeOutbox.length > 500) {
    inMemoryKnowledgeOutbox.shift();
  }
  return record;
}

export function promoteVerifiedKnowledge(): {
    promoted: number;
    rejected_poisoned: number;
    ids: string[];
  } {
    const ids: string[] = [];
    let rejectedPoisoned = 0;
    inMemoryKnowledgeOutbox.forEach((record) => {
      if (!record.pdpa_sanitized || record.aiFeedbackScore !== 1) return;
      if (hasPoisonedPhysicalValue(record.measuredValues)) {
        rejectedPoisoned += 1;
        return;
      }
      const branch = normalizeBranch(record.industryPack);
      const promoted: StandardRepairKnowledgeRecord = {
        id: `verified-${record.id}`,
        tenant_id: record.tenant_id,
        branch,
        source_type: 'SHOP_VERIFIED',
        make_model_year: record.equipmentCategory,
        dtc_or_symptom: record.symptomOrDtc,
        measured_values_json: record.measuredValues,
        root_cause: record.verifiedFixSummary,
        verified_fix_steps: record.verifiedFixSummary.split(/[;|]/).map((step) => step.trim()).filter(Boolean),
        replaced_parts_json: record.partsReplaced,
        source_reference: `knowledge_outbox:${record.id}`,
        updated_at: record.createdAt,
      };
      knowledgeDatabase.set(promoted.id, promoted);
      ids.push(promoted.id);
    });
    return { promoted: ids.length, rejected_poisoned: rejectedPoisoned, ids };
  }

export function getKnowledgeOutboxSnapshot(): PdpaSafeKnowledgeRecord[] {
  return [...inMemoryKnowledgeOutbox];
}
