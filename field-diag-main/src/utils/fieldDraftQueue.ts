import { DEFAULT_VISION_HUB_CONFIG, mergeVisionHubConfig } from './visionHubDefaults';
import type {
  EngineeringDiscipline,
  UserJobRecord,
  VisionHubConfig,
} from '../types/engineering';

const VISION_HUB_CACHE_KEY = 'enghelper_vision_hub_cache_v1';
const FIELD_DRAFT_QUEUE_KEY = 'enghelper_field_draft_queue_v1';

export interface QueuedFieldPhotoDraft {
  id: string;
  label: string;
  previewDataUrl: string;
  base64: string;
  thumbnailDataUrl: string;
  mimeType: string;
  resizedWidth: number;
  resizedHeight: number;
  compressedBytes: number;
}

export interface LocalFieldDraft {
  discipline: 'AUTO' | EngineeringDiscipline;
  userQuestion: string;
  selectedQuestions: string[];
  stage: 'triage' | 'deep';
  photos: QueuedFieldPhotoDraft[];
  lastError?: string;
  savedAt: string;
}

/**
 * Caches Admin VisionHubConfig (safety warnings, suggested questions, guides, special tools)
 * in localStorage so technicians working in basements / plant rooms with weak signal
 * always get immediate access to safety rules and prompts offline.
 */
export function saveVisionHubCache(config: VisionHubConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const compact: Omit<VisionHubConfig, 'updatedAt'> = {
      settingId: 'vision_hub',
      hubTitleTh: config.hubTitleTh,
      hubSubtitleTh: config.hubSubtitleTh,
      photoGuideTh: config.photoGuideTh,
      diagramGuideGeneralTh: config.diagramGuideGeneralTh,
      qualityGateNoteTh: config.qualityGateNoteTh,
      branches: config.branches,
      updatedBy: config.updatedBy || '',
    };
    window.localStorage.setItem(VISION_HUB_CACHE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function loadVisionHubCache(): VisionHubConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return DEFAULT_VISION_HUB_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(VISION_HUB_CACHE_KEY);
    if (!raw) return DEFAULT_VISION_HUB_CONFIG;
    const parsed = JSON.parse(raw) as Partial<VisionHubConfig>;
    return mergeVisionHubConfig(parsed);
  } catch {
    return DEFAULT_VISION_HUB_CONFIG;
  }
}

/**
 * Saves an unsent or failed field photo analysis draft locally (Local Draft / Retry Queue)
 * so weak basement/machine-room networks never lose captured photos or typed questions.
 */
export function saveLocalFieldDraft(draft: LocalFieldDraft): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    // Respect localStorage ~5MB safety budget: keep full base64 for up to 2 photos or fallback to thumbnails if too large
    const serialized = JSON.stringify(draft);
    if (serialized.length <= 3_200_000) {
      window.localStorage.setItem(FIELD_DRAFT_QUEUE_KEY, serialized);
      return true;
    }

    // Trim oldest/extra images if payload exceeds localStorage cap
    const trimmedDraft: LocalFieldDraft = {
      ...draft,
      photos: draft.photos.slice(0, 1),
    };
    const trimmedSerialized = JSON.stringify(trimmedDraft);
    if (trimmedSerialized.length <= 3_200_000) {
      window.localStorage.setItem(FIELD_DRAFT_QUEUE_KEY, trimmedSerialized);
      return true;
    }

    // Final fallback: keep text + question + thumbnails without heavy base64
    const textOnlyDraft: LocalFieldDraft = {
      ...draft,
      photos: draft.photos.map((p) => ({
        ...p,
        previewDataUrl: p.thumbnailDataUrl || '',
        base64: '',
      })),
    };
    window.localStorage.setItem(FIELD_DRAFT_QUEUE_KEY, JSON.stringify(textOnlyDraft));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalFieldDraft(): LocalFieldDraft | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(FIELD_DRAFT_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalFieldDraft;
    if (!parsed || typeof parsed !== 'object') return null;
    const hasContent =
      Boolean(parsed.userQuestion?.trim()) ||
      (Array.isArray(parsed.selectedQuestions) && parsed.selectedQuestions.length > 0) ||
      (Array.isArray(parsed.photos) && parsed.photos.length > 0);
    return hasContent ? parsed : null;
  } catch {
    return null;
  }
}

export function clearLocalFieldDraft(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(FIELD_DRAFT_QUEUE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Filters a technician's private job history by OCR codes, part numbers, title,
 * question text, or discipline for fast sidebar lookup.
 */
export function filterUserJobs(
  jobs: UserJobRecord[],
  query: string,
  disciplineFilter: 'ALL' | EngineeringDiscipline = 'ALL'
): UserJobRecord[] {
  const cleanQuery = query.trim().toLowerCase();

  return jobs.filter((job) => {
    if (disciplineFilter !== 'ALL' && job.discipline !== disciplineFilter) {
      return false;
    }
    if (!cleanQuery) return true;

    const payload = (job.resultPayload || {}) as {
      extracted_text_and_labels?: unknown;
      detected_equipment?: unknown;
      image_type?: unknown;
    };

    const ocrStrings = Array.isArray(payload.extracted_text_and_labels)
      ? payload.extracted_text_and_labels.filter((x): x is string => typeof x === 'string')
      : [];
    const equipStrings = Array.isArray(payload.detected_equipment)
      ? payload.detected_equipment.filter((x): x is string => typeof x === 'string')
      : [];

    const haystack = [
      job.title,
      job.discipline,
      job.userQuestion,
      job.operatingPrinciple,
      typeof payload.image_type === 'string' ? payload.image_type : '',
      ...ocrStrings,
      ...equipStrings,
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(cleanQuery);
  });
}
