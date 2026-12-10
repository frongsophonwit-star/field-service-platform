export interface RawRepairKnowledgeInput {
  industryPack: string;
  equipmentCategory: string;
  symptomOrDtc: string;
  measuredValues?: Record<string, string | number>;
  partsReplaced?: string[];
  fixSummary: string;
  aiFeedbackScore?: number;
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
  createdAt: string;
}

const inMemoryKnowledgeOutbox: PdpaSafeKnowledgeRecord[] = [];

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

export function enqueuePdpaSafeKnowledge(input: RawRepairKnowledgeInput): PdpaSafeKnowledgeRecord {
  const record: PdpaSafeKnowledgeRecord = {
    id: `know-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    industryPack: input.industryPack || 'GENERAL',
    equipmentCategory: stripPersonalIdentifiers(input.equipmentCategory),
    symptomOrDtc: stripPersonalIdentifiers(input.symptomOrDtc),
    measuredValues: input.measuredValues || {},
    partsReplaced: (input.partsReplaced || []).map(stripPersonalIdentifiers),
    verifiedFixSummary: stripPersonalIdentifiers(input.fixSummary),
    aiFeedbackScore: input.aiFeedbackScore ?? 1,
    createdAt: new Date().toISOString(),
  };

  inMemoryKnowledgeOutbox.push(record);
  if (inMemoryKnowledgeOutbox.length > 500) {
    inMemoryKnowledgeOutbox.shift();
  }
  return record;
}

export function getKnowledgeOutboxSnapshot(): PdpaSafeKnowledgeRecord[] {
  return [...inMemoryKnowledgeOutbox];
}
