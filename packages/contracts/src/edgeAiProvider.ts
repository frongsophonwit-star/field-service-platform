// โครงสร้างสลับแหล่งประมวลผล AI (ระยะที่ 4 ใช้ Cloud Gemini -> ระยะที่ 5 สลับรัน On-Device Edge NPU ได้ทันที)
export type InferenceBackend = 'CLOUD_GEMINI' | 'ON_DEVICE_WEBGPU' | 'ON_DEVICE_NPU';

export interface EdgeDiagnosticRequest {
  industryPack: 'BUILDING_MEP' | 'AUTO_OBD2' | 'ELECTRONICS_REPAIR';
  symptomText: string;
  dtcCodes?: string[];
  measuredValues?: Record<string, number>;
  preferOfflineEdge?: boolean;
}

export interface EdgeDiagnosticResult {
  backendUsed: InferenceBackend;
  probableCauses: string[];
  recommendedChecks: string[];
  suggestedPartSkus: string[];
  confidenceScore: number;
  latencyMs: number;
}

export interface EdgeInferenceProvider {
  readonly backend: InferenceBackend;
  isAvailable(): Promise<boolean>;
  analyze(request: EdgeDiagnosticRequest): Promise<EdgeDiagnosticResult>;
}
