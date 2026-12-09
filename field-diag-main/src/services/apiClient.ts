import type {
  EngineeringAIResponse,
  ImageAnalysisResponse,
  ImageTriageResponse,
  TechnicalDiagnosisResponse,
  MarketplaceAdapterHealth,
} from '../types/engineering';
import type { CalculationOutput } from '../utils/engineeringCalc';

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || `คำขอ API ล้มเหลว (HTTP ${res.status})`);
  }
  return body as T;
}

export interface SystemHealthResponse {
  status: string;
  service: string;
  apiVersion: string;
  timestamp: string;
  geminiConfigured: boolean;
  marketplaces: {
    shopee: MarketplaceAdapterHealth;
    lazada: MarketplaceAdapterHealth;
  };
}

export interface ApiUserMemoryPayload {
  displayName?: string;
  jobTitle?: string;
  specialty?: string;
  responseStyle?: 'concise' | 'detailed' | 'step_by_step';
  managedAssets?: string;
  notes?: string;
}

export interface ApiVerifiedKnowledgePayload {
  title: string;
  discipline: string;
  knowledgeType: string;
  sourceType?: string;
  referenceTitle?: string;
  referenceUrl?: string;
  linkStatus?: string;
  verifiedBy?: string;
  systemOrBuilding: string;
  content: string;
  keySpecs?: string;
  safetyNotes?: string;
  verifiedDate?: string;
}

export const apiClient = {
  getHealth: () => apiFetch<SystemHealthResponse>('/api/v1/health'),

  analyzeEngineering: (payload: {
    prompt: string;
    category?: string;
    userMemory?: ApiUserMemoryPayload;
    verifiedKnowledge?: ApiVerifiedKnowledgePayload[];
    knowledgeDocs?: Array<{
      title: string;
      docType: string;
      category: string;
      excerpt: string;
      sections?: string[];
    }>;
  }) => apiFetch<{ ok: true; data: EngineeringAIResponse }>('/api/v1/ai/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  triageImage: (payload: {
    images: Array<{
      imageBase64: string;
      mimeType: string;
      label?: string;
    }>;
    userHint?: string;
    userMemory?: ApiUserMemoryPayload;
  }) => apiFetch<{ ok: true; data: ImageTriageResponse }>('/api/v1/ai/image-triage', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  analyzeImage: (payload: {
    imageBase64?: string;
    mimeType?: string;
    images?: Array<{
      imageBase64: string;
      mimeType: string;
      label?: string;
    }>;
    autoDetectDiscipline?: boolean;
    quickAction?:
      | 'explain_and_trace'
      | 'wire_color_pin_table'
      | 'mermaid_diagram'
      | 'meter_probe_points'
      | 'spare_part_specs';
    equipmentHint?: string;
    userQuestion?: string;
    triageContext?: {
      primary_discipline: string;
      secondary_disciplines?: string[];
      ocr_text?: string[];
      brief_summary_th?: string;
    };
    userMemory?: ApiUserMemoryPayload;
    verifiedKnowledge?: ApiVerifiedKnowledgePayload[];
    knowledgeDocs?: Array<{
      title: string;
      docType: string;
      category: string;
      excerpt: string;
      sections?: string[];
    }>;
  }) => apiFetch<{ ok: true; data: ImageAnalysisResponse }>('/api/v1/ai/image-analysis', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  runDiagnosis: (payload: {
    domain: string;
    equipmentName: string;
    symptom: string;
    measurements?: string;
    history?: string;
    userMemory?: ApiUserMemoryPayload;
    verifiedKnowledge?: ApiVerifiedKnowledgePayload[];
    knowledgeDocs?: Array<{
      title: string;
      docType: string;
      category: string;
      excerpt: string;
      sections?: string[];
    }>;
  }) => apiFetch<{ ok: true; data: TechnicalDiagnosisResponse }>('/api/v1/ai/diagnosis', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  extractDocument: (payload: {
    fileBase64: string;
    mimeType: string;
    fileName: string;
  }) => apiFetch<{
    ok: true;
    data: {
      extractedText: string;
      summary: string;
      pageCount: number;
      sections: string[];
      tags: string[];
    };
  }>('/api/v1/ai/extract-document', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  semanticSearch: (payload: {
    query: string;
    docs: Array<{
      id: string;
      title: string;
      summary: string;
      extractedText: string;
      tags: string[];
    }>;
  }) => apiFetch<{
    ok: true;
    data: {
      method: 'VECTOR_EMBEDDINGS_HYBRID' | 'LEXICAL_FALLBACK';
      ranked: Array<{ id: string; score: number; matchedSnippet: string }>;
    };
  }>('/api/v1/ai/semantic-search', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),

  generateDiagram: (payload: { diagramType: string; description: string }) =>
    apiFetch<{ ok: true; data: { title: string; mermaidCode: string; notes: string } }>(
      '/api/v1/ai/diagram',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  fixDiagram: (payload: { diagramType: string; existingCode: string; syntaxError: string }) =>
    apiFetch<{ ok: true; data: { title: string; mermaidCode: string; notes: string } }>(
      '/api/v1/ai/diagram/fix',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  calculate: (calculator: string, params: Record<string, unknown>) =>
    apiFetch<{ ok: true; calculator: string; result: CalculationOutput; calculatedAt: string }>(
      '/api/v1/calculate',
      { method: 'POST', body: JSON.stringify({ calculator, params }) }
    ),

  getMarketplaceStatus: () =>
    apiFetch<{ ok: true; adapters: MarketplaceAdapterHealth[]; checkedAt: string }>(
      '/api/v1/marketplace/status'
    ),

  searchMarketplace: (payload: {
    keyword: string;
    partNumber?: string;
    brand?: string;
    marketplace: 'all' | 'shopee' | 'lazada';
  }) =>
    apiFetch<{
      ok: true;
      queriedAt: string;
      results: Array<{
        marketplace: 'Shopee Thailand' | 'Lazada Thailand';
        status: string;
        apiType: string;
        message: string;
        fetchedAt: string;
        fromCache: boolean;
        products: unknown[];
        fallbackSearchUrl?: string;
        fallbackLabel?: string;
      }>;
    }>('/api/v1/marketplace/search', { method: 'POST', body: JSON.stringify(payload) }),

  validateMarketplaceUrl: (url: string, marketplace?: string) =>
    apiFetch<{
      ok: true;
      validation: { valid: boolean; reason?: string; matchesMarketplaceDomain?: boolean };
    }>('/api/v1/marketplace/validate-url', {
      method: 'POST',
      body: JSON.stringify({ url, marketplace }),
    }),

  runMarketplaceDemoTest: (simulateShopeeFailure: boolean) =>
    apiFetch<{
      ok: true;
      report: {
        mode: 'DEMO';
        notice: string;
        checkedAt: string;
        isolationTest: {
          shopeeSimulatedStatus: string;
          lazadaUnaffected: boolean;
          lazadaStatus: string;
          fallbackActive: boolean;
          fallbackTarget: string;
        };
        adapters: MarketplaceAdapterHealth[];
      };
    }>('/api/v1/marketplace/demo-test', {
      method: 'POST',
      body: JSON.stringify({ simulateShopeeFailure }),
    }),

  checkReferenceLink: (url: string) =>
    apiFetch<{
      ok: true;
      result: {
        validFormat: boolean;
        linkStatus: 'verified' | 'unverified' | 'broken' | 'no-link';
        httpStatus: number | null;
        finalUrl: string;
        checkedAt: string;
        message: string;
      };
    }>('/api/v1/knowledge/check-link', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),

  fetchProductMetadata: (url: string) =>
    apiFetch<{
      ok: true;
      result: {
        fetched: boolean;
        blocked: boolean;
        title: string;
        description: string;
        imageUrl: string;
        finalUrl: string;
        message: string;
      };
    }>('/api/v1/marketplace/fetch-metadata', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
};
