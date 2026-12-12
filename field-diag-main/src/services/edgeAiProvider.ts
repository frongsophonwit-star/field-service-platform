import type { TechnicalDiagnosisResponse } from '../types/engineering';

export interface EdgeDiagnosisPayload {
  domain: string;
  industryPack?: string;
  equipmentName: string;
  symptom: string;
  measurements?: string;
  history?: string;
  cloudPayload?: Record<string, unknown>;
}

export interface EdgeDiagnosisResult {
  data: TechnicalDiagnosisResponse;
  source: 'cloud' | 'local';
  nearestCase?: VerifiedKnowledgeSearchResult;
  searchWarning?: string;
}

export interface VerifiedKnowledgeSearchResult {
  confidence_score: number;
  dtc_or_symptom: string;
  measured_values_json: Record<string, string | number | boolean>;
  root_cause: string;
  verified_fix_steps: string[];
  recommended_parts: Array<{
    sku: string;
    part_name: string;
    affiliate_url: string;
    estimated_price_thb?: number;
  }>;
}

export interface KnowledgeFeedbackPayload {
  industryPack: string;
  equipmentCategory: string;
  symptomOrDtc: string;
  measuredValues?: Record<string, string | number>;
  partsReplaced?: string[];
  fixSummary: string;
  aiFeedbackScore?: number;
}

export class EdgeInferenceProvider {
  constructor(
    private readonly cloudDiagnose: (
      payload: EdgeDiagnosisPayload
    ) => Promise<{ ok: true; data: TechnicalDiagnosisResponse }>,
    private readonly feedbackEndpoint = '/api/v1/knowledge/feedback',
    private readonly searchEndpoint = '/api/v1/knowledge/search'
  ) {}

  async diagnose(payload: EdgeDiagnosisPayload): Promise<EdgeDiagnosisResult> {
    let data: TechnicalDiagnosisResponse;
    let source: 'cloud' | 'local';
    if (typeof navigator === 'undefined' || navigator.onLine) {
      try {
        const response = await this.cloudDiagnose(payload);
        data = response.data;
        source = 'cloud';
      } catch {
        // Local rules remain available during API/network failure.
        data = this.runLocalHeuristic(payload);
        source = 'local';
      }
    } else {
      data = this.runLocalHeuristic(payload);
      source = 'local';
    }
    try {
      const nearestCase = await this.searchNearestCase(payload);
      return { data, source, nearestCase };
    } catch (error) {
      return {
        data,
        source,
        searchWarning: error instanceof Error ? error.message : 'ไม่สามารถค้นคลังความรู้ได้',
      };
    }
  }

  async submitFeedback(payload: KnowledgeFeedbackPayload): Promise<void> {
    const tenantId = this.resolveTenantId();
    const response = await fetch(this.feedbackEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Tenant-ID': tenantId,
      },
      body: JSON.stringify({ ...payload, tenant_id: tenantId }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(body?.error || `AI Feedback ส่งไม่สำเร็จ (HTTP ${response.status})`);
    }
  }

  private resolveTenantId(): string {
    if (typeof window !== 'undefined') {
      const queryTenant = new URLSearchParams(window.location.search).get('tenant_id')?.trim();
      if (queryTenant) return queryTenant;
      const saved = (
        window.localStorage.getItem('techflow_tenant_id') ||
        window.localStorage.getItem('staff_tenant_id') ||
        ''
      ).trim();
      if (saved) return saved;
    }
    return 'field-diag';
  }

  private async searchNearestCase(
    payload: EdgeDiagnosisPayload
  ): Promise<VerifiedKnowledgeSearchResult | undefined> {
    const tenantId = this.resolveTenantId();
    const measuredValues = Object.fromEntries(
      (payload.measurements || '')
        .split(/[;\n]/)
        .map((entry) => entry.split(':'))
        .filter((parts) => parts.length >= 2)
        .map(([key, value]) => {
          const parsed = Number(String(value).trim().replace(/[^\d.-]/g, ''));
          return [key.trim(), Number.isFinite(parsed) ? parsed : value.trim()];
        })
    );
    const params = new URLSearchParams({
      tenant_id: tenantId,
      query: payload.symptom,
      limit: '1',
    });
    if (payload.industryPack) params.set('industry_pack', payload.industryPack);
    if (Object.keys(measuredValues).length) {
      params.set('measured_values_json', JSON.stringify(measuredValues));
    }
    const response = await fetch(`${this.searchEndpoint}?${params.toString()}`, {
      headers: { 'X-Tenant-ID': tenantId },
    });
    if (!response.ok) throw new Error(`ค้นคลังความรู้ไม่สำเร็จ (HTTP ${response.status})`);
    const body = await response.json() as {
      items?: VerifiedKnowledgeSearchResult[];
    };
    return body.items?.[0];
  }

  private runLocalHeuristic(payload: EdgeDiagnosisPayload): TechnicalDiagnosisResponse {
    const text = `${payload.equipmentName} ${payload.symptom} ${payload.measurements || ''}`.toLowerCase();
    const hasElectrical = /volt|แรงดัน|ไฟ|v\b|โอห์ม|ohm|กระแส|amp/.test(text);
    const hasDtc = /\bp\d{4}\b|dtc|โค้ด|รหัส/.test(text);
    const hasThermal = /ร้อน|อุณหภูมิ|temp|overheat|พัดลม/.test(text);
    const rootCause = hasDtc
      ? 'รหัส DTC ระบุวงจรหรือเซ็นเซอร์ที่ต้องยืนยันด้วยค่าจริง'
      : hasElectrical
        ? 'ค่ากระแสหรือแรงดันไม่อยู่ในช่วงมาตรฐาน อาจเกิดจากสายไฟ/ขั้วต่อ/แหล่งจ่าย'
        : hasThermal
          ? 'อุณหภูมิผิดปกติอาจเกิดจากเซ็นเซอร์ พัดลม หรือการไหลของสารหล่อเย็น'
          : 'อาการยังต้องยืนยันจุดเสียด้วยการวัดและเปรียบเทียบค่ามาตรฐาน';
    return {
      domain: payload.domain,
      symptom_summary: `Local heuristic: ${payload.equipmentName} — ${payload.symptom.slice(0, 120)}`,
      possible_causes: [rootCause],
      inspection_priority_steps: [
        {
          priority: 1,
          check_point: 'ตรวจความปลอดภัยและแหล่งจ่ายก่อนวัด',
          tool_required: 'มัลติมิเตอร์ / อุปกรณ์สแกน',
          expected_value: 'ค่าแรงดันและกราวด์อยู่ในช่วงมาตรฐาน',
          interpretation: 'ถ้าไม่มีไฟเลี้ยงหรือกราวด์ ต้องซ่อมแหล่งจ่ายก่อน',
          corrective_action: 'ซ่อมสายไฟ ขั้วต่อ หรือแหล่งจ่ายที่ยืนยันเสีย',
        },
        {
          priority: 2,
          check_point: 'วัดค่าจริงเทียบกับคู่มือและค่าที่ควรเกิด',
          tool_required: 'มัลติมิเตอร์ / เครื่องสแกน',
          expected_value: 'อยู่ในช่วงกำหนดของรุ่นอุปกรณ์',
          interpretation: 'ค่าผิดจากช่วงมาตรฐานให้แยกตรวจเซ็นเซอร์และสายสัญญาณ',
          corrective_action: 'แก้ไขจุดเสียที่ยืนยันจากการวัด ไม่แนะนำเปลี่ยนอะไหล่แบบสุ่ม',
        },
      ],
      post_repair_verification: [
        'ทดสอบภายใต้โหลดหรือสภาวะใช้งานจริง',
        'สแกนซ้ำและยืนยันว่าโค้ดหรืออาการไม่กลับมา',
      ],
      safety_warnings: ['ตัดไฟและล็อกแหล่งจ่ายก่อนตรวจวงจรแรงดันสูง'],
      evidence_gaps: ['ยังไม่มีค่าจริงที่ยืนยันจากหน้างาน'],
      sources: [],
    };
  }
}
