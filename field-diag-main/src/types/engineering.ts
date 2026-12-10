export type UserRole = 'Administrator' | 'Engineer' | 'Technician' | 'User';

export type IndustryType = 'building_mep' | 'general_service' | 'auto_fleet';

export interface IndustryContext {
  industryType: IndustryType;
  templateId: string | null;
}

export interface IndustryPack {
  labelTh: string;
  defaultCategory: string;
  defaultDomain: string;
  knowledgeCategories: KnowledgeCategory[];
  disciplines: EngineeringDiscipline[];
  promptContext: string;
  safetyGate: string;
  checklist: string[];
}

export const INDUSTRY_PACKS: Record<IndustryType, IndustryPack> = {
  building_mep: {
    labelTh: 'อาคาร / MEP',
    defaultCategory: 'HVAC & Chiller',
    defaultDomain: 'Building Maintenance',
    knowledgeCategories: ['Electrical', 'HVAC', 'Motor', 'Pump', 'Mechanical', 'Plumbing', 'Industrial', 'General'],
    disciplines: ['MEP', 'Mechanical/Piping'],
    promptContext:
      'บริบทอาคาร/MEP: เน้นระบบไฟฟ้าอาคาร, HVAC, ปั๊ม, ท่อ, ควบคุมและระบบสาธารณูปโภคของอาคาร',
    safetyGate:
      'Safety Gate อาคาร/MEP: ตัดวงจรและแยกแหล่งพลังงานทุกจุด, LOTO, วัดแรงดัน 0V และตรวจพลังงานสะสมก่อนแตะ',
    checklist: [
      'ยืนยันแผนผังไฟฟ้า/ระบบและจุดแยกวงจร',
      'วัดแรงดันและกระแสที่จุดตรวจโดยใช้เครื่องมือที่เหมาะสม',
      'ตรวจความร้อน, การสั่นสะเทือน และสภาพฉนวน',
      'ตรวจการทำงานของเซ็นเซอร์, คอนโทรลและลำดับการสตาร์ต',
    ],
  },
  general_service: {
    labelTh: 'ช่างทั่วไป',
    defaultCategory: 'Building Maintenance',
    defaultDomain: 'Building Maintenance',
    knowledgeCategories: ['Electrical', 'Mechanical', 'Plumbing', 'Industrial', 'General'],
    disciplines: ['MEP', 'Mechanical/Piping', 'Civil/Network', 'PCB'],
    promptContext:
      'บริบทช่างทั่วไป: เน้นงานซ่อมบำรุงทั่วไป, เครื่องกล, ไฟฟ้าและประปาแบบใช้หลักฐานหน้างาน',
    safetyGate:
      'Safety Gate ช่างทั่วไป: ระบุแหล่งพลังงาน, ตัด/ล็อก/แท็ก, วัดค่าคงเหลือ 0 และใช้ PPE ที่เหมาะสม',
    checklist: [
      'ยืนยันอาการและเงื่อนไขที่เกิดขึ้นจริง',
      'ตรวจสภาพร่างกาย, การเชื่อมต่อและความปลอดภัยก่อนวัด',
      'วัดค่าที่อ้างอิงได้และเปรียบเทียบกับค่าปกติ',
      'ทดสอบการทำงานหลังซ่อมและตรวจการรั่วไหลหรือความผิดปกติ',
    ],
  },
  auto_fleet: {
    labelTh: 'ยานยนต์ / ฟลีต',
    defaultCategory: 'Automotive & Motorcycle',
    defaultDomain: 'Automotive Troubleshooting',
    knowledgeCategories: ['Automotive', 'Motorcycle', 'Mechanical', 'Electrical', 'General'],
    disciplines: ['EV/Auto', 'Mechanical/Piping'],
    promptContext:
      'บริบทยานยนต์/ฟลีต: เน้น ECU/DTC, ระบบจุดระเบิด, เชื้อเพลิง, ชาร์จ, การขับขี่และการทดสอบหลังซ่อม',
    safetyGate:
      'Safety Gate ยานยนต์/ฟลีต: หยุดเครื่องและดึงคีย์, รองรับรถให้มั่นคง, ป้องกันขั้วแบตเตอรี่ และระวังระบบแรงดันสูง/ไฮบริด',
    checklist: [
      'บันทึก DTC, Freeze Frame และอาการที่เกิดขึ้น',
      'ตรวจแบตเตอรี่, สายกราวด์, คอนเนกเตอร์และสายไฟก่อนแทนที่ชิ้นส่วน',
      'วัดแรงดัน/กระแสและทดสอบสัญญาณตามสเปกผู้ผลิต',
      'ล้าง DTC หลังซ่อมและทดสอบขับขี่/รอบเครื่องเพื่อยืนยัน',
    ],
  },
};

export function normalizeIndustryType(value?: string | null): IndustryType {
  return value === 'building_mep' || value === 'general_service' || value === 'auto_fleet'
    ? value
    : 'general_service';
}

export function getIndustryPack(industryType?: string | null): IndustryPack {
  return INDUSTRY_PACKS[normalizeIndustryType(industryType)];
}

export function sanitizeTemplateId(value?: string | null): string | null {
  if (!value) return null;
  const cleaned = value.replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 80);
  return cleaned || null;
}

export function parseIndustryContext(searchOrParams?: string | URLSearchParams): IndustryContext {
  let params: URLSearchParams;
  if (searchOrParams instanceof URLSearchParams) {
    params = searchOrParams;
  } else {
    try {
      params = new URLSearchParams(searchOrParams || '');
    } catch {
      params = new URLSearchParams();
    }
  }

  return {
    industryType: normalizeIndustryType(params.get('industry_type')),
    templateId: sanitizeTemplateId(params.get('template_id')),
  };
}

export function buildIndustryAwarePayload(
  payload: object,
  context: IndustryContext
): Record<string, unknown> {
  return {
    ...payload,
    industry_type: context.industryType,
    ...(context.templateId ? { template_id: context.templateId } : {}),
  };
}

export type EngineeringDiscipline =
  | 'MEP'
  | 'EV/Auto'
  | 'PCB'
  | 'Mechanical/Piping'
  | 'Civil/Network';

export type ResponseStylePreference = 'concise' | 'detailed' | 'step_by_step';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  department: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserMemoryProfile {
  uid: string;
  displayName: string;
  jobTitle: string;
  specialty: EngineeringDiscipline | 'All-Discipline';
  responseStyle: ResponseStylePreference;
  managedAssets: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VerifiedKnowledgeType =
  | 'Equipment Spec'
  | 'Verified Circuit'
  | 'SOP'
  | 'Troubleshooting Guide';

export type VerifiedKnowledgeSourceType =
  | 'มาตรฐานสากล/วสท. (IEC/IEEE/ISO/EIT)'
  | 'Datasheet / คู่มือผู้ผลิต'
  | 'ตรวจวัดหน้างานจริง (Field Verified)';

export type ReferenceLinkStatus = 'verified' | 'unverified' | 'broken' | 'no-link';

export interface VerifiedKnowledgeEntry {
  id: string;
  ownerId: string;
  verifiedByName: string;
  verifiedBy?: string;
  title: string;
  discipline: EngineeringDiscipline;
  knowledgeType: VerifiedKnowledgeType;
  sourceType?: VerifiedKnowledgeSourceType;
  referenceTitle?: string;
  referenceUrl?: string;
  linkStatus?: ReferenceLinkStatus;
  lastCheckedAt?: string;
  systemOrBuilding: string;
  content: string;
  keySpecs: string;
  mermaidCode: string;
  safetyNotes: string;
  tags: string[];
  verifiedDate: string;
  visibility: 'workspace';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserJobRecord {
  jobId: string;
  ownerId: string;
  assignedTo: string;
  price?: number;
  discipline: EngineeringDiscipline;
  title: string;
  userQuestion: string;
  thumbnailDataUrl: string;
  operatingPrinciple: string;
  safetySummary: string;
  resultPayload: Record<string, unknown>;
  createdAt?: unknown;
}

export interface SparePartSpecSuggestion {
  part_name: string;
  key_spec: string;
  search_keyword: string;
  discipline: string;
}

export type KnowledgeDocType =
  | 'Service Manual'
  | 'Wiring Diagram'
  | 'Datasheet'
  | 'Technical Manual'
  | 'Equipment Specification'
  | 'Maintenance Procedure'
  | 'Engineering Reference'
  | 'Standard';

export type KnowledgeCategory =
  | 'Electrical'
  | 'Electronics'
  | 'HVAC'
  | 'Motor'
  | 'Pump'
  | 'Mechanical'
  | 'Automotive'
  | 'Motorcycle'
  | 'Plumbing'
  | 'Industrial'
  | 'General';

export interface KnowledgeDoc {
  id: string;
  ownerId: string;
  title: string;
  docType: KnowledgeDocType;
  category: KnowledgeCategory;
  fileName: string;
  mimeType: string;
  pageCount: number;
  extractedText: string;
  summary: string;
  sections: string[];
  tags: string[];
  visibility: 'private' | 'workspace';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SourceCitation {
  document_title: string;
  page_or_section: string;
  excerpt: string;
  source_type: 'VERIFIED_KNOWLEDGE_BASE' | 'KNOWLEDGE_BASE' | 'GENERAL_ENGINEERING_KNOWLEDGE';
  reference_url?: string;
}

export interface EngineeringAIResponse {
  category: string;
  observations: string[];
  verified_facts: string[];
  possible_causes: string[];
  recommended_tests: string[];
  safety_warnings: string[];
  recommended_actions: string[];
  sources: SourceCitation[];
  insufficient_data_notes?: string;
}

export interface WireTraceRow {
  line_no: number;
  wire_or_path: string;
  from_point: string;
  to_point: string;
  signal_or_medium: string;
  status_basis: 'VERIFIED_FROM_IMAGE' | 'POSSIBLE_ASSUMPTION';
  notes: string;
}

export interface FieldSafetyItem {
  action: string;
  reason: string;
  mandatory_before_touch: boolean;
}

export interface FieldMeterProbePoint {
  point_name: string;
  measurement_mode: string;
  expected_reading: string;
  fault_indication: string;
}

export type FieldQuickActionId =
  | 'explain_and_trace'
  | 'wire_color_pin_table'
  | 'mermaid_diagram'
  | 'meter_probe_points'
  | 'spare_part_specs';

export type TriageDisciplineCode = 'MEP' | 'MECH_PIPING' | 'CIVIL_NET' | 'PCB' | 'EV_AUTO';

export type ImageQualityStatus = 'ok' | 'blurry' | 'dark' | 'too_far';

export interface ImageTriageResponse {
  image_quality: {
    status: ImageQualityStatus;
    advice_th: string;
  };
  primary_discipline: TriageDisciplineCode;
  secondary_disciplines: TriageDisciplineCode[];
  brief_summary_th: string;
  detected_items: string[];
  ocr_text: string[];
  safety_precheck_th: string;
  suggested_questions_th: string[];
}

export interface SpecialToolSlotConfig {
  enabled: boolean;
  slotTitle: string;
  slotDescription: string;
  buttonLabel: string;
  toolUrl: string;
  queryParamCode: string;
  queryParamSymptom: string;
  queryParamContext: string;
  statusNote: string;
}

export interface DisciplineBlockConfig {
  code: TriageDisciplineCode;
  titleTh: string;
  subtitleTh: string;
  safetyWarningTh: string;
  diagramGuideTh: string;
  suggestedQuestions: string[];
  specialTool: SpecialToolSlotConfig;
}

export interface VisionHubConfig {
  settingId: 'vision_hub';
  hubTitleTh: string;
  hubSubtitleTh: string;
  photoGuideTh: string;
  diagramGuideGeneralTh: string;
  qualityGateNoteTh: string;
  branches: Record<TriageDisciplineCode, DisciplineBlockConfig>;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface ImageAnalysisResponse {
  image_type: string;
  discipline?: string;
  operating_principle?: string;
  wire_trace_table?: WireTraceRow[];
  mermaid_diagram?: string;
  field_safety_checklist?: FieldSafetyItem[];
  meter_probe_points?: FieldMeterProbePoint[];
  closeup_photo_targets?: string[];
  spare_part_specs?: SparePartSpecSuggestion[];
  detected_equipment: string[];
  extracted_text_and_labels: string[];
  connection_analysis: string[];
  anomalies: string[];
  verified_from_image: string[];
  technical_reference: string[];
  possible_assumption: string[];
  recommended_checks: string[];
  safety_warnings: string[];
  summary: string;
  sources: SourceCitation[];
}

export interface DiagnosisStep {
  priority: number;
  check_point: string;
  tool_required: string;
  expected_value: string;
  interpretation: string;
  corrective_action: string;
}

export interface TechnicalDiagnosisResponse {
  domain: string;
  symptom_summary: string;
  possible_causes: string[];
  inspection_priority_steps: DiagnosisStep[];
  post_repair_verification: string[];
  safety_warnings: string[];
  evidence_gaps: string[];
  sources: SourceCitation[];
}

export type SparePartCategory =
  | 'Electrical'
  | 'Electronics'
  | 'Automotive'
  | 'Motorcycle'
  | 'HVAC'
  | 'Mechanical'
  | 'Plumbing'
  | 'Industrial Equipment';

export type CompatibilityStatus =
  | 'EXACT MATCH'
  | 'COMPATIBLE'
  | 'POSSIBLE ALTERNATIVE'
  | 'NOT VERIFIED';

export type MarketplaceName =
  | 'Shopee Thailand'
  | 'Lazada Thailand'
  | 'Personal Store'
  | 'Manual Catalog';
export type StockStatus = 'Active' | 'Inactive' | 'Unknown';
export type ProductSourceType = 'MANUAL' | 'CSV_IMPORT' | 'SHOPEE_API' | 'LAZADA_API';

export interface ProductCatalogItem {
  productId: string;
  ownerId: string;
  productName: string;
  brand: string;
  partNumber: string;
  oemNumber: string;
  modelNumber: string;
  category: SparePartCategory;
  specifications: string;
  compatibleModels: string[];
  compatibilityStatus: CompatibilityStatus;
  productImage: string;
  marketplace: MarketplaceName;
  marketplaceProductId: string;
  sellerName: string;
  price: number;
  currency: string;
  stockStatus: StockStatus;
  stockQty?: number;
  shippingTerms?: string;
  sellerContact?: string;
  rating: number;
  reviewCount: number;
  productUrl: string;
  affiliateUrl: string;
  sourceType: ProductSourceType;
  sourceReference: string;
  verifiedAt: string;
  isActive: boolean;
  visibility: 'private' | 'workspace';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdBannerSettings {
  settingId: string;
  enabled: boolean;
  sponsorLabel: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export type PersonalOrderStatus = 'รอติดต่อ' | 'กำลังจัดส่ง' | 'ปิดการขาย' | 'ยกเลิก';

export interface PersonalOrder {
  orderId: string;
  productId: string;
  productName: string;
  partNumber: string;
  unitPrice: number;
  quantity: number;
  totalAmount: number;
  buyerName: string;
  buyerPhone: string;
  buyerNote: string;
  buyerUid: string;
  status: PersonalOrderStatus;
  stockDeducted: boolean;
  stockDeductedAt: string;
  adminNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductClickEvent {
  clickId: string;
  productId: string;
  productName: string;
  partNumber: string;
  channel: MarketplaceName;
  actorUid: string;
  createdAt?: unknown;
}

export type ReportType =
  | 'Maintenance Report'
  | 'PM Report'
  | 'CM Report'
  | 'Inspection Report'
  | 'Troubleshooting Report'
  | 'Repair History';

export type WorkStatus = 'Open' | 'In Progress' | 'Pending Parts' | 'Verified Completed' | 'Closed';

export interface MaintenanceReport {
  reportId: string;
  ownerId: string;
  reportType: ReportType;
  reportDate: string;
  location: string;
  technicianName: string;
  equipmentName: string;
  equipmentModel: string;
  reportedSymptom: string;
  inspectionFindings: string;
  rootCause: string;
  correctiveAction: string;
  testResults: string;
  workStatus: WorkStatus;
  recommendations: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DiagramType =
  | 'Electrical Diagram'
  | 'Power Circuit'
  | 'Control Circuit'
  | 'Wiring Diagram'
  | 'Process Flow'
  | 'P&ID Concept'
  | 'Troubleshooting Flowchart'
  | 'Network Diagram';

export interface EngineeringDiagram {
  diagramId: string;
  ownerId: string;
  title: string;
  diagramType: DiagramType;
  mermaidCode: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnalysisRecord {
  analysisId: string;
  ownerId: string;
  mode: 'engineering_ai' | 'image_analysis' | 'technical_diagnosis';
  category: string;
  title: string;
  inputSummary: string;
  resultPayload: Record<string, unknown>;
  createdAt?: unknown;
}

export interface AuditLog {
  logId: string;
  actorId: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  createdAt?: unknown;
}

export interface MarketplaceAdapterHealth {
  marketplace: 'Shopee Thailand' | 'Lazada Thailand';
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'DEGRADED' | 'CIRCUIT_OPEN';
  apiType: string;
  message: string;
  circuitState: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  checkedAt: string;
  requiredEnvVars: string[];
}

export type NavSection =
  | 'dashboard'
  | 'engineering-ai'
  | 'verified-knowledge'
  | 'knowledge-base'
  | 'image-analysis'
  | 'technical-diagnosis'
  | 'calculator'
  | 'diagram-generator'
  | 'spare-parts'
  | 'maintenance-reports'
  | 'admin'
  | 'settings';
