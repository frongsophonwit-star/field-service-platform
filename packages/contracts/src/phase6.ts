export interface FederatedCaseContribution {
  contribution_id: string;
  federation_id: string;
  industry_pack: 'AUTO_OBD2' | 'MOTO_ECU' | 'BOARD_REPAIR' | 'BUILDING_MEP';
  anonymized_dtc_or_symptom: string;
  k_anonymity_count: number;
  repair_outcome: 'resolved' | 'partial' | 'unresolved';
  measured_value_ranges: Record<string, { min: number; max: number; unit?: string }>;
  consent_scope: 'tenant' | 'fleet' | 'network';
  pdpa_sanitized: true;
  contributed_at: string;
}

export interface AutomatedPartOrderQuote {
  quote_id: string;
  request_id: string;
  tenant_id: string;
  fault_code_or_symptom: string;
  matched_skus: string[];
  partner_id: string;
  partner_name: string;
  affiliate_url: string;
  currency: 'THB';
  unit_price: number;
  shipping_fee: number;
  tax_amount: number;
  total_amount: number;
  stock_status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | 'UNKNOWN';
  expires_at: string;
}

export interface FleetSubscriptionPlan {
  plan_id: string;
  organization_id: string;
  name: string;
  billing_cycle: 'MONTHLY' | 'ANNUAL';
  pmaas_tier: 'STARTER' | 'PRO' | 'ENTERPRISE';
  included_vehicles: number;
  included_pm_visits: number;
  api_key_id?: string;
  api_key_prefix?: string;
  status: 'ACTIVE' | 'PAUSED' | 'CANCELLED';
  next_billing_at: string;
  created_at: string;
}
