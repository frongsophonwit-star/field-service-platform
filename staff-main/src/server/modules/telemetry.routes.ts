import {
  enqueuePdpaSafeKnowledge,
  getKnowledgeOutboxSnapshot,
  importKnowledgeRecords,
  searchStandardKnowledge,
} from '../services/knowledgeOutbox';

export function handleTelemetryAndKnowledgeRequest(
  method: string,
  pathname: string,
  body: Record<string, unknown>,
  tenantId: string,
  query: Record<string, unknown> = {}
): { status: number; payload: unknown } | null {
  if (method === 'POST' && pathname === '/api/v1/knowledge/feedback') {
    const saved = enqueuePdpaSafeKnowledge({
      industryPack: String(body.industryPack || 'BUILDING_MEP'),
      equipmentCategory: String(body.equipmentCategory || 'GENERAL'),
      symptomOrDtc: String(body.symptomOrDtc || ''),
      measuredValues: (body.measuredValues as Record<string, string | number>) || {},
      partsReplaced: Array.isArray(body.partsReplaced) ? body.partsReplaced.map(String) : [],
      fixSummary: String(body.fixSummary || ''),
      aiFeedbackScore: Number(body.aiFeedbackScore ?? 1),
      tenant_id: tenantId,
    });
    return { status: 201, payload: { success: true, record: saved } };
  }

  if (method === 'GET' && pathname === '/api/v1/knowledge/outbox') {
    const items = getKnowledgeOutboxSnapshot();
    return { status: 200, payload: { success: true, count: items.length, items } };
  }

  if (method === 'GET' && pathname === '/api/v1/knowledge/search') {
    const items = searchStandardKnowledge({
      tenant_id: tenantId,
      branch: typeof query.branch === 'string'
        ? query.branch as 'AUTO_OBD2' | 'MOTO_ECU' | 'BOARD_REPAIR' | 'BUILDING_MEP'
        : undefined,
      query: typeof query.query === 'string' ? query.query : undefined,
      industry_pack: typeof query.industry_pack === 'string' ? query.industry_pack : undefined,
      measured_values_json: typeof query.measured_values_json === 'string'
        ? (() => {
            try {
              return JSON.parse(query.measured_values_json) as Record<string, string | number | boolean>;
            } catch {
              return undefined;
            }
          })()
        : undefined,
      source_type: typeof query.source_type === 'string'
        ? query.source_type as 'MANUAL_REF' | 'SHOP_VERIFIED' | 'FIELD_CASE'
        : undefined,
      limit: Number(query.limit || 20),
    });
    return { status: 200, payload: { success: true, count: items.length, items } };
  }

  if (method === 'POST' && pathname === '/api/v1/knowledge/import-csv') {
    const format = body.format === 'json' ? 'json' : 'csv';
    const content = format === 'json' && Array.isArray(body.records)
      ? body.records
      : body.content;
    if (typeof content !== 'string' && !Array.isArray(content)) {
      return {
        status: 400,
        payload: { success: false, error: 'ต้องส่ง content เป็น CSV/JSON หรือ records เป็นอาร์เรย์' },
      };
    }
    const imported = importKnowledgeRecords(format, content, tenantId);
    return { status: 200, payload: { success: true, ...imported } };
  }

  return null;
}
