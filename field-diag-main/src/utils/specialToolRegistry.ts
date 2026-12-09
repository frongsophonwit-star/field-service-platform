import {
  ALL_TRIAGE_DISCIPLINES,
  DEFAULT_DISCIPLINE_BLOCKS,
  DEFAULT_VISION_HUB_CONFIG,
  buildSpecialToolLaunchUrl,
  type SpecialToolLaunchResult,
} from './visionHubDefaults';
import type {
  SpecialToolSlotConfig,
  TriageDisciplineCode,
  VisionHubConfig,
} from '../types/engineering';

export type SafetyRiskLevel = 'HIGH' | 'MODERATE';

export interface DisciplineSpecialToolEntry {
  disciplineCode: TriageDisciplineCode;
  disciplineTitleTh: string;
  disciplineShortTh: string;
  safetyRiskLevel: SafetyRiskLevel;
  requiresSafetyAck: boolean;
  config: SpecialToolSlotConfig;
}

const SHORT_LABELS: Record<TriageDisciplineCode, string> = {
  MEP: 'ไฟฟ้าอาคาร (MEP)',
  MECH_PIPING: 'เครื่องกล & ท่อ',
  CIVIL_NET: 'โยธา & เครือข่าย',
  PCB: 'อิเล็กทรอนิกส์ (PCB)',
  EV_AUTO: 'ยานยนต์ / OBD2',
};

const SAFETY_RISK_MAP: Record<TriageDisciplineCode, SafetyRiskLevel> = {
  MEP: 'HIGH',
  MECH_PIPING: 'HIGH',
  CIVIL_NET: 'HIGH',
  PCB: 'HIGH',
  EV_AUTO: 'HIGH',
};

/**
 * Default central registry of Special Tools across all 5 engineering disciplines.
 * Dynamically merges Admin-configured URLs, labels, and enable toggles at runtime.
 */
export const specialToolsByDiscipline: Record<TriageDisciplineCode, DisciplineSpecialToolEntry> =
  buildSpecialToolsRegistry(DEFAULT_VISION_HUB_CONFIG);

export function buildSpecialToolsRegistry(
  config?: VisionHubConfig | null
): Record<TriageDisciplineCode, DisciplineSpecialToolEntry> {
  const source = config?.branches || DEFAULT_DISCIPLINE_BLOCKS;
  const registry = {} as Record<TriageDisciplineCode, DisciplineSpecialToolEntry>;

  for (const code of ALL_TRIAGE_DISCIPLINES) {
    const branch = source[code] || DEFAULT_DISCIPLINE_BLOCKS[code];
    const riskLevel = SAFETY_RISK_MAP[code];
    registry[code] = {
      disciplineCode: code,
      disciplineTitleTh: branch.titleTh || DEFAULT_DISCIPLINE_BLOCKS[code].titleTh,
      disciplineShortTh: SHORT_LABELS[code],
      safetyRiskLevel: riskLevel,
      requiresSafetyAck: riskLevel === 'HIGH',
      config: branch.specialTool || DEFAULT_DISCIPLINE_BLOCKS[code].specialTool,
    };
  }

  return registry;
}

export function resolveDisciplineSpecialToolLaunch(
  config: VisionHubConfig,
  disciplineCode: TriageDisciplineCode,
  payload: {
    code?: string;
    symptom?: string;
    context?: string;
  }
): SpecialToolLaunchResult {
  const registry = buildSpecialToolsRegistry(config);
  const entry = registry[disciplineCode];
  if (!entry || !entry.config.enabled) {
    return {
      kind: 'unconfigured',
      reason: 'เครื่องมือพิเศษของสาขานี้ถูกปิดการใช้งานโดยแอดมิน',
    };
  }
  return buildSpecialToolLaunchUrl(entry.config, {
    ...payload,
    discipline: disciplineCode,
  });
}
