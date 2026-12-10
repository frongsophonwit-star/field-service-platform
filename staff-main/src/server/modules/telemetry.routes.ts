import { enqueuePdpaSafeKnowledge, getKnowledgeOutboxSnapshot } from '../services/knowledgeOutbox';

export function handleTelemetryAndKnowledgeRequest(
  method: string,
  pathname: string,
  body: Record<string, unknown>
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
    });
    return { status: 201, payload: { success: true, record: saved } };
  }

  if (method === 'GET' && pathname === '/api/v1/knowledge/outbox') {
    const items = getKnowledgeOutboxSnapshot();
    return { status: 200, payload: { success: true, count: items.length, items } };
  }

  return null;
}
