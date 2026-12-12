import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Crop,
  ExternalLink,
  FileSpreadsheet,
  Gauge,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Table2,
  Trash2,
  WifiOff,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import {
  createVerifiedKnowledge,
  saveAnalysisRecord,
  saveUserJob,
} from '../services/firestoreService';
import { resizeFieldImage, type ResizedImageResult } from '../utils/imageResize';
import { validateSafeExternalUrl } from '../utils/marketplaceMatcher';
import {
  TRIAGE_DISCIPLINE_META,
  mapAppDisciplineToTriageCode,
  mapTriageCodeToAppDiscipline,
} from '../utils/imageTriage';
import {
  ALL_TRIAGE_DISCIPLINES,
  DEFAULT_VISION_HUB_CONFIG,
  combineSelectedQuestions,
} from '../utils/visionHubDefaults';
import {
  clearLocalFieldDraft,
  loadLocalFieldDraft,
  saveLocalFieldDraft,
  type LocalFieldDraft,
} from '../utils/fieldDraftQueue';
import { buildSparePartStoreUrl } from '../utils/sparePartStore';
import { MermaidRenderer } from './MermaidRenderer';
import { ImageCropModal } from './ImageCropModal';
import { ImageTriageCard } from './ImageTriageCard';
import { LiveCameraCapture } from './LiveCameraCapture';
import { SafetyGateBanner } from './SafetyGateBanner';
import { FloatingPromptBar } from './FloatingPromptBar';
import {
  SpecialToolSlotCard,
  type InternalToolTarget,
} from './SpecialToolSlotCard';
import type {
  DiagramType,
  EngineeringDiscipline,
  FieldQuickActionId,
  ImageAnalysisResponse,
  ImageTriageResponse,
  KnowledgeDoc,
  TriageDisciplineCode,
  UserJobRecord,
  UserMemoryProfile,
  VerifiedKnowledgeEntry,
  VerifiedKnowledgeType,
  VisionHubConfig,
} from '../types/engineering';

type DisciplineSelection = 'AUTO' | EngineeringDiscipline;
type ResolutionPreset = 1600 | 1280;

interface UploadedFieldPhoto {
  id: string;
  label: string;
  previewDataUrl: string;
  originalPreviewDataUrl: string;
  base64: string;
  thumbnailDataUrl: string;
  mimeType: string;
  resizedWidth: number;
  resizedHeight: number;
  compressedBytes: number;
  isCropped?: boolean;
}

interface FollowUpExchange {
  id: string;
  question: string;
  answer: string;
  safetyWarnings: string[];
  createdAt: string;
}

interface ImageAnalysisViewProps {
  uid: string | null;
  verifierName: string;
  isAdmin?: boolean;
  isGuestSandbox?: boolean;
  initialDiscipline?: EngineeringDiscipline;
  selectedHistoryJob?: UserJobRecord | null;
  resetSignal?: number;
  visionHubConfig?: VisionHubConfig;
  userMemory: UserMemoryProfile | null;
  verifiedKnowledge: VerifiedKnowledgeEntry[];
  knowledgeDocs: KnowledgeDoc[];
  userJobs: UserJobRecord[];
  onDisciplineSync?: (discipline: DisciplineSelection) => void;
  onAnalysisSaved: () => void;
  onVerifiedSaved: () => void;
  onJobsChanged: () => void;
  onOpenDiagramEditor?: (draft: {
    title: string;
    diagramType: DiagramType;
    mermaidCode: string;
    notes: string;
  }) => void;
  onSearchInShop?: (keyword: string, discipline?: EngineeringDiscipline) => void;
  onOpenInternalTool?: (target: InternalToolTarget, query?: string) => void;
  onCreateReport?: (draft: {
    equipmentName: string;
    reportedSymptom: string;
    inspectionFindings: string;
    rootCause: string;
    correctiveAction: string;
    recommendations: string;
  }) => void;
  onOpenAdminBlocks?: () => void;
  onSignInRequested?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const MAX_FIELD_PHOTOS = 4;

function normalizeEngineeringDiscipline(raw?: string | null): EngineeringDiscipline {
  const val = (raw || '').toLowerCase();
  if (val.includes('ev') || val.includes('auto') || val.includes('ยานยนต์')) return 'EV/Auto';
  if (val.includes('pcb') || val.includes('อิเล็กทรอนิกส์') || val.includes('electronic')) return 'PCB';
  if (val.includes('mech') || val.includes('pip') || val.includes('ท่อ') || val.includes('เครื่องกล')) {
    return 'Mechanical/Piping';
  }
  if (val.includes('civil') || val.includes('net') || val.includes('โยธา') || val.includes('เครือข่าย')) {
    return 'Civil/Network';
  }
  return 'MEP';
}

function inferQuickActionFromQuestion(question: string): FieldQuickActionId {
  const q = question.toLowerCase();
  if (q.includes('อะไหล่') || q.includes('เทียบ') || q.includes('สเปก') || q.includes('รหัส')) {
    return 'spare_part_specs';
  }
  if (q.includes('mermaid') || q.includes('แผนผัง') || q.includes('ไดอะแกรม')) {
    return 'mermaid_diagram';
  }
  if (q.includes('มิเตอร์') || q.includes('วัดไฟ') || q.includes('อาการ') || q.includes('สาเหตุ')) {
    return 'meter_probe_points';
  }
  if (q.includes('สีสาย') || q.includes('เบอร์ขา') || q.includes('ตารางสาย')) {
    return 'wire_color_pin_table';
  }
  return 'explain_and_trace';
}

function AnalysisSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
    >
      <div className="flex items-center gap-2.5 text-xs font-medium text-sky-800">
        <span className="w-4 h-4 rounded-full border-2 border-sky-600 border-t-transparent animate-spin shrink-0" />
        <span>{label}</span>
      </div>
      <div className="space-y-2.5">
        <div className="h-4 w-3/4 bg-slate-100 rounded-lg animate-pulse" />
        <div className="h-4 w-1/2 bg-slate-100 rounded-lg animate-pulse" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
        <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
      </div>
    </div>
  );
}

export function ImageAnalysisView({
  uid,
  verifierName,
  isAdmin = false,
  initialDiscipline,
  selectedHistoryJob = null,
  resetSignal = 0,
  visionHubConfig = DEFAULT_VISION_HUB_CONFIG,
  userMemory,
  verifiedKnowledge,
  knowledgeDocs,
  onDisciplineSync,
  onAnalysisSaved,
  onVerifiedSaved,
  onJobsChanged,
  onOpenDiagramEditor,
  onSearchInShop,
  onOpenInternalTool,
  onCreateReport,
  onOpenAdminBlocks,
  onSignInRequested,
  onNotify,
}: ImageAnalysisViewProps) {
  const galleryShortcutRef = useRef<HTMLInputElement | null>(null);
  const specialToolSectionRef = useRef<HTMLDivElement | null>(null);

  const [selectedDiscipline, setSelectedDiscipline] = useState<DisciplineSelection>(
    initialDiscipline || 'AUTO'
  );
  const [resolutionPreset, setResolutionPreset] = useState<ResolutionPreset>(1600);
  const [photos, setPhotos] = useState<UploadedFieldPhoto[]>([]);
  const [showLiveCamera, setShowLiveCamera] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [showSpecialToolPanel, setShowSpecialToolPanel] = useState(false);
  const [detailTab, setDetailTab] = useState<'checks' | 'wire' | 'evidence'>('checks');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [activeQuickAction, setActiveQuickAction] = useState<FieldQuickActionId>('explain_and_trace');
  const [userQuestion, setUserQuestion] = useState('');
  const [selectedQuestions, setSelectedQuestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [triageLoading, setTriageLoading] = useState(false);
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [triageResult, setTriageResult] = useState<ImageTriageResponse | null>(null);
  const [result, setResult] = useState<ImageAnalysisResponse | null>(null);
  const [followUps, setFollowUps] = useState<FollowUpExchange[]>([]);
  const [loadedHistoryTitle, setLoadedHistoryTitle] = useState<string | null>(null);
  const [safetyAcknowledged, setSafetyAcknowledged] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<LocalFieldDraft | null>(() => loadLocalFieldDraft());
  const [savingJob, setSavingJob] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Admin verify-to-KB inline form
  const [showVerifyForm, setShowVerifyForm] = useState(false);
  const [vkTitle, setVkTitle] = useState('');
  const [vkSystem, setVkSystem] = useState('');
  const [vkType, setVkType] = useState<VerifiedKnowledgeType>('Verified Circuit');
  const [vkSaving, setVkSaving] = useState(false);
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);

  // Sync discipline changes from Sidebar
  useEffect(() => {
    if (initialDiscipline) {
      setSelectedDiscipline(initialDiscipline);
      setSafetyAcknowledged(false);
    }
  }, [initialDiscipline]);

  // Reset workspace cleanly when Sidebar clicks "เริ่มเคสใหม่"
  useEffect(() => {
    if (resetSignal > 0) {
      setPhotos([]);
      setTriageResult(null);
      setResult(null);
      setFollowUps([]);
      setLoadedHistoryTitle(null);
      setUserQuestion('');
      setSelectedQuestions([]);
      setError(null);
      setSafetyAcknowledged(false);
      setShowLiveCamera(false);
      setShowVerifyForm(false);
      setShowSpecialToolPanel(false);
      setDetailTab('checks');
    }
  }, [resetSignal]);

  // Load past case from Sidebar History so technician can review & ask follow-up questions
  useEffect(() => {
    if (!selectedHistoryJob) return;
    setSelectedDiscipline(selectedHistoryJob.discipline);
    setLoadedHistoryTitle(selectedHistoryJob.title);
    setUserQuestion('');
    setSelectedQuestions([]);
    setTriageResult(null);
    setFollowUps([]);
    setSafetyAcknowledged(false);
    setError(null);
    setShowLiveCamera(false);
    setPhotos(
      selectedHistoryJob.thumbnailDataUrl
        ? [
            {
              id: `history_${selectedHistoryJob.jobId}`,
              label: 'ภาพจากประวัติงานเดิม',
              previewDataUrl: selectedHistoryJob.thumbnailDataUrl,
              originalPreviewDataUrl: selectedHistoryJob.thumbnailDataUrl,
              base64: '',
              thumbnailDataUrl: selectedHistoryJob.thumbnailDataUrl,
              mimeType: 'image/jpeg',
              resizedWidth: 220,
              resizedHeight: 220,
              compressedBytes: 0,
            },
          ]
        : []
    );
    const rawPayload = (selectedHistoryJob.resultPayload || {}) as Partial<ImageAnalysisResponse>;
    setResult({
      ...rawPayload,
      image_type: rawPayload.image_type || 'field_photo',
      summary: rawPayload.summary || selectedHistoryJob.title || '',
      detected_equipment: Array.isArray(rawPayload.detected_equipment) ? rawPayload.detected_equipment : [],
      extracted_text_and_labels: Array.isArray(rawPayload.extracted_text_and_labels) ? rawPayload.extracted_text_and_labels : [],
      connection_analysis: Array.isArray(rawPayload.connection_analysis) ? rawPayload.connection_analysis : [],
      anomalies: Array.isArray(rawPayload.anomalies) ? rawPayload.anomalies : [],
      verified_from_image: Array.isArray(rawPayload.verified_from_image) ? rawPayload.verified_from_image : [],
      technical_reference: Array.isArray(rawPayload.technical_reference) ? rawPayload.technical_reference : [],
      possible_assumption: Array.isArray(rawPayload.possible_assumption) ? rawPayload.possible_assumption : [],
      recommended_checks: Array.isArray(rawPayload.recommended_checks) ? rawPayload.recommended_checks : [],
      safety_warnings: Array.isArray(rawPayload.safety_warnings) ? rawPayload.safety_warnings : [],
      sources: Array.isArray(rawPayload.sources) ? rawPayload.sources : [],
    });
  }, [selectedHistoryJob]);

  const activeTriageCode: TriageDisciplineCode =
    selectedDiscipline === 'AUTO'
      ? triageResult?.primary_discipline || 'MEP'
      : mapAppDisciplineToTriageCode(selectedDiscipline);

  const activeBranchBlock = visionHubConfig.branches[activeTriageCode];
  const activeDisciplineMeta = TRIAGE_DISCIPLINE_META[activeTriageCode];

  const resolvedResultDiscipline: EngineeringDiscipline = normalizeEngineeringDiscipline(
    result?.discipline || (selectedDiscipline === 'AUTO' ? mapTriageCodeToAppDiscipline(activeTriageCode) : selectedDiscipline)
  );

  // Floating chips combine AI triage questions (if scanned) + Admin branch questions (deduplicated)
  const floatingSuggestedQuestions = useMemo(() => {
    const aiQs = triageResult?.suggested_questions_th || [];
    const adminQs = activeBranchBlock.suggestedQuestions || [];
    return Array.from(new Set([...aiQs, ...adminQs])).slice(0, 8);
  }, [triageResult, activeBranchBlock]);

  const isBusy = loading || triageLoading || followUpLoading;
  const hasValidImagesForAnalysis = photos.some((p) => Boolean(p.base64));
  const isThreadActive = Boolean(
    photos.length > 0 ||
      triageResult ||
      result ||
      followUps.length > 0 ||
      triageLoading ||
      loading ||
      followUpLoading ||
      showLiveCamera
  );

  const handleSetDiscipline = (next: DisciplineSelection) => {
    setSelectedDiscipline(next);
    setSafetyAcknowledged(false);
    onDisciplineSync?.(next);
  };

  const handleToggleQuestion = (q: string) => {
    setSelectedQuestions((prev) =>
      prev.includes(q) ? prev.filter((item) => item !== q) : [...prev, q]
    );
  };

  const persistDraftForRetry = (stage: 'triage' | 'deep', errMsg: string) => {
    const draft: LocalFieldDraft = {
      discipline: selectedDiscipline,
      userQuestion,
      selectedQuestions,
      stage,
      photos: photos.map((p) => ({
        id: p.id,
        label: p.label,
        previewDataUrl: p.previewDataUrl,
        base64: p.base64,
        thumbnailDataUrl: p.thumbnailDataUrl,
        mimeType: p.mimeType,
        resizedWidth: p.resizedWidth,
        resizedHeight: p.resizedHeight,
        compressedBytes: p.compressedBytes,
      })),
      lastError: errMsg,
      savedAt: new Date().toISOString(),
    };
    saveLocalFieldDraft(draft);
    setPendingDraft(draft);
  };

  const handleRestoreDraft = (autoRetry: boolean) => {
    if (!pendingDraft) return;
    handleSetDiscipline(pendingDraft.discipline);
    setUserQuestion(pendingDraft.userQuestion || '');
    setSelectedQuestions(pendingDraft.selectedQuestions || []);
    const restoredPhotos: UploadedFieldPhoto[] = (pendingDraft.photos || []).map((p) => ({
      ...p,
      originalPreviewDataUrl: p.previewDataUrl,
    }));
    setPhotos(restoredPhotos);
    setError(null);
    onNotify('กู้คืนภาพและคำถามจากแบบร่างในเครื่องแล้ว', 'success');

    if (autoRetry && restoredPhotos.some((p) => Boolean(p.base64))) {
      if (pendingDraft.stage === 'deep') {
        const combined = combineSelectedQuestions(
          pendingDraft.selectedQuestions || [],
          pendingDraft.userQuestion || ''
        );
        void runAnalysis({
          photosOverride: restoredPhotos,
          questionText: combined,
          disciplineOverride:
            pendingDraft.discipline === 'AUTO' ? undefined : pendingDraft.discipline,
        });
      } else {
        void runTriage(restoredPhotos, pendingDraft.userQuestion);
      }
    }
  };

  const handleDiscardDraft = () => {
    clearLocalFieldDraft();
    setPendingDraft(null);
  };

  const handleLiveCameraCaptured = (captured: ResizedImageResult, sourceLabel: string) => {
    setPhotos((prev) => {
      if (prev.length >= MAX_FIELD_PHOTOS) {
        onNotify(`อัปโหลดได้สูงสุด ${MAX_FIELD_PHOTOS} รูปต่อครั้ง กรุณาลบรูปเดิมก่อนเพิ่มใหม่`, 'error');
        return prev;
      }
      const nextNum = prev.length + 1;
      const newPhoto: UploadedFieldPhoto = {
        id: `${Date.now()}_cam_${Math.random().toString(36).slice(2, 7)}`,
        label: `รูปที่ ${nextNum}: ${sourceLabel}`,
        previewDataUrl: captured.previewDataUrl,
        originalPreviewDataUrl: captured.previewDataUrl,
        base64: captured.base64,
        thumbnailDataUrl: captured.thumbnailDataUrl,
        mimeType: captured.mimeType,
        resizedWidth: captured.resizedWidth,
        resizedHeight: captured.resizedHeight,
        compressedBytes: captured.compressedBytes,
      };
      return [...prev, newPhoto].slice(0, MAX_FIELD_PHOTOS);
    });
    setShowLiveCamera(false);
    setTriageResult(null);
    setResult(null);
    setFollowUps([]);
    setLoadedHistoryTitle(null);
    setShowVerifyForm(false);
    setError(null);
    onNotify(
      `บันทึกภาพถ่ายสดแล้ว (${captured.resizedWidth}×${captured.resizedHeight}px) — กดส่งเพื่อสแกนตรวจภาพและอ่าน OCR`,
      'success'
    );
  };

  const handleSelectImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const remainingSlots = MAX_FIELD_PHOTOS - photos.length;
    if (remainingSlots <= 0) {
      onNotify(`อัปโหลดได้สูงสุด ${MAX_FIELD_PHOTOS} รูปต่อครั้ง กรุณาลบรูปเดิมก่อนเพิ่มใหม่`, 'error');
      e.target.value = '';
      return;
    }

    const incomingFiles = Array.from(fileList).slice(0, remainingSlots);
    const quality = resolutionPreset === 1600 ? 0.86 : 0.82;
    const processed: UploadedFieldPhoto[] = [];

    for (let i = 0; i < incomingFiles.length; i += 1) {
      const file = incomingFiles[i];
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
        onNotify(`ข้ามไฟล์ ${file.name}: รองรับเฉพาะ JPG, PNG, WEBP หรือ GIF`, 'error');
        continue;
      }
      if (file.size > 25 * 1024 * 1024) {
        onNotify(`ข้ามไฟล์ ${file.name}: ขนาดไฟล์ต้นฉบับต้องไม่เกิน 25 MB`, 'error');
        continue;
      }
      try {
        const resized = await resizeFieldImage(file, resolutionPreset, quality);
        const indexNum = photos.length + processed.length + 1;
        processed.push({
          id: `${Date.now()}_${i}_${Math.random().toString(36).slice(2, 7)}`,
          label: indexNum === 1 ? 'รูปที่ 1: ภาพรวม' : `รูปที่ ${indexNum}: ซูมรายละเอียด`,
          previewDataUrl: resized.previewDataUrl,
          originalPreviewDataUrl: resized.previewDataUrl,
          base64: resized.base64,
          thumbnailDataUrl: resized.thumbnailDataUrl,
          mimeType: resized.mimeType,
          resizedWidth: resized.resizedWidth,
          resizedHeight: resized.resizedHeight,
          compressedBytes: resized.compressedBytes,
        });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : `ไม่สามารถประมวลผลไฟล์ ${file.name} ได้`, 'error');
      }
    }

    if (processed.length > 0) {
      setPhotos((prev) => [...prev, ...processed].slice(0, MAX_FIELD_PHOTOS));
      setTriageResult(null);
      setResult(null);
      setFollowUps([]);
      setLoadedHistoryTitle(null);
      setShowVerifyForm(false);
      setError(null);
    }

    e.target.value = '';
  };

  const handleRemovePhoto = (photoId: string) => {
    setPhotos((prev) => prev.filter((p) => p.id !== photoId));
    setTriageResult(null);
  };

  const handleApplyCropReplace = (photoId: string, cropped: ResizedImageResult) => {
    setPhotos((prev) =>
      prev.map((p) =>
        p.id === photoId
          ? {
              ...p,
              previewDataUrl: cropped.previewDataUrl,
              base64: cropped.base64,
              thumbnailDataUrl: cropped.thumbnailDataUrl,
              mimeType: cropped.mimeType,
              resizedWidth: cropped.resizedWidth,
              resizedHeight: cropped.resizedHeight,
              compressedBytes: cropped.compressedBytes,
              isCropped: true,
            }
          : p
      )
    );
    setTriageResult(null);
    setResult(null);
    onNotify(`ครอปภาพเฉพาะจุดเรียบร้อยแล้ว (${cropped.resizedWidth}×${cropped.resizedHeight}px)`, 'success');
  };

  const handleApplyCropAddExtra = (sourcePhoto: UploadedFieldPhoto, cropped: ResizedImageResult) => {
    setPhotos((prev) => {
      if (prev.length >= MAX_FIELD_PHOTOS) return prev;
      const nextNum = prev.length + 1;
      return [
        ...prev,
        {
          id: `${Date.now()}_crop_${Math.random().toString(36).slice(2, 7)}`,
          label: `รูปที่ ${nextNum}: ครอปเฉพาะจุด`,
          previewDataUrl: cropped.previewDataUrl,
          originalPreviewDataUrl: sourcePhoto.originalPreviewDataUrl || sourcePhoto.previewDataUrl,
          base64: cropped.base64,
          thumbnailDataUrl: cropped.thumbnailDataUrl,
          mimeType: cropped.mimeType,
          resizedWidth: cropped.resizedWidth,
          resizedHeight: cropped.resizedHeight,
          compressedBytes: cropped.compressedBytes,
          isCropped: true,
        },
      ];
    });
    setTriageResult(null);
    setResult(null);
    onNotify(`เพิ่มภาพครอปเฉพาะจุดแล้ว (${cropped.resizedWidth}×${cropped.resizedHeight}px)`, 'success');
  };

  const runTriage = async (photosOverride?: UploadedFieldPhoto[], hintOverride?: string) => {
    const targetPhotos = (photosOverride || photos).filter((p) => Boolean(p.base64));
    if (targetPhotos.length === 0) return;

    setTriageLoading(true);
    setError(null);
    setShowVerifyForm(false);
    try {
      const res = await apiClient.triageImage({
        images: targetPhotos.map((p) => ({
          imageBase64: p.base64,
          mimeType: p.mimeType,
          label: p.label,
        })),
        userHint: (hintOverride ?? userQuestion).trim() || undefined,
        userMemory: userMemory
          ? {
              displayName: userMemory.displayName,
              jobTitle: userMemory.jobTitle,
              specialty: userMemory.specialty,
              responseStyle: userMemory.responseStyle,
              managedAssets: userMemory.managedAssets,
              notes: userMemory.notes,
            }
          : undefined,
      });
      setTriageResult(res.data);
      clearLocalFieldDraft();
      setPendingDraft(null);
      if (selectedDiscipline === 'AUTO') {
        handleSetDiscipline(mapTriageCodeToAppDiscipline(res.data.primary_discipline));
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'สแกนภาพเบื้องต้นไม่สำเร็จ (สัญญาณอาจอ่อน) — ระบบบันทึกภาพและคำถามไว้ในเครื่องแล้ว';
      setError(msg);
      persistDraftForRetry('triage', msg);
    } finally {
      setTriageLoading(false);
    }
  };

  const runAnalysis = async (override?: {
    photosOverride?: UploadedFieldPhoto[];
    quickAction?: FieldQuickActionId;
    questionText?: string;
    disciplineOverride?: EngineeringDiscipline;
    triageOverride?: ImageTriageResponse | null;
  }) => {
    const targetPhotos = (override?.photosOverride || photos).filter((p) => Boolean(p.base64));
    if (targetPhotos.length === 0) return;

    const combinedQuestion =
      override?.questionText !== undefined
        ? override.questionText
        : combineSelectedQuestions(selectedQuestions, userQuestion);

    const effectiveQuickAction =
      override?.quickAction ?? inferQuickActionFromQuestion(combinedQuestion || activeQuickAction);
    const effectiveDiscipline: DisciplineSelection =
      override?.disciplineOverride ?? selectedDiscipline;
    const effectiveTriage =
      override?.triageOverride !== undefined ? override.triageOverride : triageResult;

    setLoading(true);
    setError(null);
    setShowVerifyForm(false);
    try {
      const targetDisc = effectiveDiscipline === 'AUTO' ? null : effectiveDiscipline;
      const prioritizedVerified = [
        ...(targetDisc ? verifiedKnowledge.filter((v) => v.discipline === targetDisc) : []),
        ...(targetDisc ? verifiedKnowledge.filter((v) => v.discipline !== targetDisc) : verifiedKnowledge),
      ]
        .slice(0, 4)
        .map((v) => ({
          title: v.title,
          discipline: v.discipline,
          knowledgeType: v.knowledgeType,
          sourceType: v.sourceType,
          referenceTitle: v.referenceTitle,
          referenceUrl: v.referenceUrl,
          linkStatus: v.linkStatus,
          verifiedBy: v.verifiedBy || v.verifiedByName,
          systemOrBuilding: v.systemOrBuilding,
          content: v.content.slice(0, 3500),
          keySpecs: v.keySpecs,
          safetyNotes: v.safetyNotes,
          verifiedDate: v.verifiedDate,
        }));

      const kbContext = knowledgeDocs.slice(0, 3).map((d) => ({
        title: d.title,
        docType: d.docType,
        category: d.category,
        excerpt: d.extractedText.slice(0, 3000),
        sections: d.sections,
      }));

      const res = await apiClient.analyzeImage({
        images: targetPhotos.map((p) => ({
          imageBase64: p.base64,
          mimeType: p.mimeType,
          label: p.label,
        })),
        autoDetectDiscipline: effectiveDiscipline === 'AUTO',
        quickAction: effectiveQuickAction,
        equipmentHint:
          effectiveDiscipline === 'AUTO'
            ? undefined
            : `${effectiveDiscipline} — ${activeBranchBlock.titleTh}`,
        userQuestion: combinedQuestion || undefined,
        triageContext: effectiveTriage
          ? {
              primary_discipline: effectiveTriage.primary_discipline,
              secondary_disciplines: effectiveTriage.secondary_disciplines,
              ocr_text: effectiveTriage.ocr_text,
              brief_summary_th: effectiveTriage.brief_summary_th,
            }
          : undefined,
        userMemory: userMemory
          ? {
              displayName: userMemory.displayName,
              jobTitle: userMemory.jobTitle,
              specialty: userMemory.specialty,
              responseStyle: userMemory.responseStyle,
              managedAssets: userMemory.managedAssets,
              notes: userMemory.notes,
            }
          : undefined,
        verifiedKnowledge: prioritizedVerified,
        knowledgeDocs: kbContext,
      });

      setResult(res.data);
      clearLocalFieldDraft();
      setPendingDraft(null);
      setSelectedQuestions([]);
      setUserQuestion('');

      if (uid) {
        const savedDiscipline = normalizeEngineeringDiscipline(
          res.data.discipline ||
            (effectiveDiscipline === 'AUTO'
              ? mapTriageCodeToAppDiscipline(activeTriageCode)
              : effectiveDiscipline)
        );
        try {
          await saveUserJob(uid, {
            discipline: savedDiscipline,
            title: `${res.data.image_type || activeDisciplineMeta.shortLabel}`.slice(0, 180),
            userQuestion: combinedQuestion || activeBranchBlock.titleTh,
            thumbnailDataUrl: targetPhotos[0]?.thumbnailDataUrl || '',
            operatingPrinciple: (res.data.operating_principle || res.data.summary || '').slice(0, 3500),
            safetySummary: (res.data.safety_warnings || []).slice(0, 3).join(' | ').slice(0, 1800),
            resultPayload: res.data as unknown as Record<string, unknown>,
          });
          onJobsChanged();
        } catch {
          // Non-blocking history save
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'วิเคราะห์เชิงลึกไม่สำเร็จ (เน็ตอาจหลุด) — ระบบพักรูปและคำถามไว้ในเครื่องแล้ว กดส่งซ้ำได้ทันที';
      setError(msg);
      persistDraftForRetry('deep', msg);
    } finally {
      setLoading(false);
    }
  };

  // Text-only engineering Q&A OR follow-up on an existing analyzed/loaded case
  const runTextConversation = async () => {
    const prompt = combineSelectedQuestions(selectedQuestions, userQuestion);
    if (!prompt) return;

    setFollowUpLoading(true);
    setError(null);
    try {
      const targetCategory = result
        ? result.discipline || resolvedResultDiscipline
        : selectedDiscipline === 'AUTO'
          ? mapTriageCodeToAppDiscipline(activeTriageCode)
          : selectedDiscipline;

      const caseSummary = result
        ? [
            `บริบทเคสเดิม (${targetCategory}): ${result.image_type}`,
            `สรุปหลักการทำงานเดิม: ${result.operating_principle || result.summary}`,
            result.extracted_text_and_labels.length > 0
              ? `รหัส/OCR ที่เคยอ่านได้: ${result.extracted_text_and_labels.join(', ')}`
              : '',
            `คำถามต่อเนื่องจากช่าง: ${prompt}`,
          ]
            .filter(Boolean)
            .join('\n')
        : prompt;

      const res = await apiClient.analyzeEngineering({
        category: targetCategory,
        prompt: caseSummary,
        userMemory: userMemory
          ? {
              displayName: userMemory.displayName,
              jobTitle: userMemory.jobTitle,
              specialty: userMemory.specialty,
              responseStyle: userMemory.responseStyle,
              managedAssets: userMemory.managedAssets,
              notes: userMemory.notes,
            }
          : undefined,
        verifiedKnowledge: verifiedKnowledge.slice(0, 3).map((v) => ({
          title: v.title,
          discipline: v.discipline,
          knowledgeType: v.knowledgeType,
          verifiedBy: v.verifiedBy || v.verifiedByName,
          systemOrBuilding: v.systemOrBuilding,
          content: v.content.slice(0, 2500),
          keySpecs: v.keySpecs,
          safetyNotes: v.safetyNotes,
          verifiedDate: v.verifiedDate,
        })),
      });

      const d = res.data;
      const formattedSections = [
        d.verified_facts?.length ? `ข้อเท็จจริงอ้างอิง:\n- ${d.verified_facts.join('\n- ')}` : '',
        d.possible_causes?.length ? `สาเหตุที่เป็นไปได้:\n- ${d.possible_causes.join('\n- ')}` : '',
        d.recommended_tests?.length ? `จุดตรวจวัดแนะนำ:\n- ${d.recommended_tests.join('\n- ')}` : '',
        d.recommended_actions?.length ? `แนวทางดำเนินการ:\n- ${d.recommended_actions.join('\n- ')}` : '',
        d.insufficient_data_notes ? `หมายเหตุข้อมูลเพิ่มเติม: ${d.insufficient_data_notes}` : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      setFollowUps((prev) => [
        ...prev,
        {
          id: `fu_${Date.now()}`,
          question: prompt,
          answer:
            formattedSections ||
            d.observations?.join('\n') ||
            'ได้รับข้อมูลแล้ว กรุณาถ่ายภาพหน้างานเพิ่มเติมเพื่อตรวจจุดละเอียด',
          safetyWarnings: d.safety_warnings || [],
          createdAt: new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
      setUserQuestion('');
      setSelectedQuestions([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ส่งคำถามไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setFollowUpLoading(false);
    }
  };

  const handlePrimaryPromptSubmit = () => {
    if (hasValidImagesForAnalysis) {
      if (!triageResult) {
        void runTriage();
      } else {
        void runAnalysis({
          disciplineOverride: mapTriageCodeToAppDiscipline(activeTriageCode),
          triageOverride: triageResult,
        });
      }
      return;
    }

    if (userQuestion.trim() || selectedQuestions.length > 0) {
      void runTextConversation();
    }
  };

  const handleCopyFieldSummary = async () => {
    if (!result) return;
    const summaryText = [
      `[EngHelper · ${result.discipline || resolvedResultDiscipline}] ${result.image_type}`,
      `สรุป: ${result.operating_principle || result.summary}`,
      result.safety_warnings?.length ? `ความปลอดภัย: ${result.safety_warnings[0]}` : '',
      result.extracted_text_and_labels?.length
        ? `รหัสที่อ่านได้: ${result.extracted_text_and_labels.join(', ')}`
        : '',
      result.recommended_checks?.length
        ? `จุดเช็กแนะนำ:\n${result.recommended_checks.slice(0, 4).map((c, i) => `${i + 1}. ${c}`).join('\n')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      await navigator.clipboard.writeText(summaryText);
      setCopiedSummary(true);
      onNotify('คัดลอกสรุปเคสพร้อมส่งต่อใน LINE แล้ว', 'success');
      setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      onNotify('ไม่สามารถคัดลอกอัตโนมัติได้บนเบราว์เซอร์นี้', 'error');
    }
  };

  const handleSendToA4Report = () => {
    if (!result || !onCreateReport) return;
    onCreateReport({
      equipmentName: result.image_type || `อุปกรณ์หน้างาน (${resolvedResultDiscipline})`,
      reportedSymptom: userQuestion || 'ตรวจสอบหน้างานจากภาพถ่ายและไดอะแกรม',
      inspectionFindings: [
        ...result.verified_from_image,
        ...result.extracted_text_and_labels.map((ocr) => `รหัส/Nameplate: ${ocr}`),
      ]
        .slice(0, 8)
        .join('\n- '),
      rootCause: (result.possible_assumption || []).slice(0, 4).join('\n- '),
      correctiveAction: (result.recommended_checks || []).slice(0, 5).join('\n- '),
      recommendations: (result.safety_warnings || []).slice(0, 3).join(' · '),
    });
  };

  const handleSaveAnalysisBackup = async () => {
    if (!result || !uid) return;
    setSavingJob(true);
    try {
      await saveAnalysisRecord(uid, {
        mode: 'image_analysis',
        category: result.discipline || resolvedResultDiscipline,
        title: `วิเคราะห์ภาพ: ${result.image_type}`.slice(0, 180),
        inputSummary: userQuestion || activeBranchBlock.titleTh,
        resultPayload: result as unknown as Record<string, unknown>,
      });
      onAnalysisSaved();
      onNotify('สำเนาผลวิเคราะห์ลงประวัติกลางแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSavingJob(false);
    }
  };

  const openVerifyKnowledgeBox = () => {
    if (!result) return;
    setVkTitle(result.image_type || `ข้อมูลวงจร/อุปกรณ์ (${resolvedResultDiscipline})`);
    setVkSystem(userMemory?.managedAssets?.split(',')[0]?.trim() || 'อาคาร / ระบบหน้างาน');
    setVkType(
      result.wire_trace_table && result.wire_trace_table.length > 0
        ? 'Verified Circuit'
        : 'Equipment Spec'
    );
    setShowVerifyForm(true);
  };

  const handleConfirmVerifiedKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !uid || !vkTitle.trim() || !vkSystem.trim()) return;
    setVkSaving(true);
    try {
      const verifiedBullets = result.verified_from_image.map((v) => `- ${v}`).join('\n');
      const contentBody = [
        `หลักการทำงาน: ${result.operating_principle || result.summary}`,
        verifiedBullets ? `\nข้อมูลที่เห็นจริงจากภาพ:\n${verifiedBullets}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const keySpecs = [
        ...result.extracted_text_and_labels,
        ...(result.spare_part_specs || []).map((s) => `${s.part_name}: ${s.key_spec}`),
      ]
        .slice(0, 12)
        .join(' | ');

      await createVerifiedKnowledge(uid, {
        verifiedByName: verifierName || userMemory?.displayName || 'Engineer',
        title: vkTitle.trim(),
        discipline: resolvedResultDiscipline,
        knowledgeType: vkType,
        systemOrBuilding: vkSystem.trim(),
        content: contentBody,
        keySpecs,
        mermaidCode: result.mermaid_diagram || '',
        safetyNotes: (result.safety_warnings || []).join(' · '),
        tags: [resolvedResultDiscipline, result.image_type].filter(Boolean).slice(0, 8),
        verifiedDate: new Date().toISOString().slice(0, 10),
      });
      setShowVerifyForm(false);
      onVerifiedSaved();
      onNotify('ยืนยันและบันทึกลงคลังความรู้จริง (Verified KB) แล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกลงคลังความรู้จริงไม่สำเร็จ', 'error');
    } finally {
      setVkSaving(false);
    }
  };

  const openSpecialTool = () => {
    setShowSpecialToolPanel(true);
    setTimeout(() => {
      specialToolSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  };

  const allExtractedOcr = useMemo(() => {
    const merged = [
      ...(triageResult?.ocr_text || []),
      ...(result?.extracted_text_and_labels || []),
    ];
    return Array.from(new Set(merged));
  }, [triageResult, result]);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex flex-col justify-between">
      {/* Hidden File Picker for 1-Tap Welcome Shortcut */}
      <input
        ref={galleryShortcutRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleSelectImages(e)}
        className="hidden"
      />

      {/* Main Scrollable Thread Canvas */}
      <div className="max-w-3xl w-full mx-auto flex-1 space-y-5 pb-6">
        {/* Local Draft / Offline Retry Queue Banner (Shown only when unsent/failed draft exists) */}
        {pendingDraft && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-amber-950">
              <WifiOff className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  พบงานที่ค้างไว้ในเครื่อง ({pendingDraft.photos.length} รูป)
                </p>
                <p className="text-amber-900/90 leading-relaxed">
                  {pendingDraft.lastError || 'สัญญาณขาดหายระหว่างส่ง กดส่งซ้ำได้ทันที'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleRestoreDraft(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ส่งซ้ำ
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="min-h-[40px] inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-amber-950 hover:bg-amber-100 rounded-xl"
                aria-label="ลบแบบร่างที่ค้างไว้"
              >
                <Trash2 className="w-3.5 h-3.5" />
                ทิ้ง
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Photo & Diagram Guides (Opened on-demand via + menu) */}
        {showGuides && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-sky-700" />
                คู่มือถ่ายภาพและอ่านไดอะแกรมหน้างาน
              </p>
              <button
                type="button"
                onClick={() => setShowGuides(false)}
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="ปิดคู่มือถ่ายภาพ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700 leading-relaxed">
              <div className="p-3 rounded-xl bg-slate-50">
                <p className="font-semibold text-slate-900 mb-1">การถ่ายภาพหน้างาน</p>
                <p>{visionHubConfig.photoGuideTh}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50">
                <p className="font-semibold text-slate-900 mb-1">การอ่านไดอะแกรม</p>
                <p>{visionHubConfig.diagramGuideGeneralTh}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50">
                <p className="font-semibold text-slate-900 mb-1">
                  สาขา {activeDisciplineMeta.shortLabel}
                </p>
                <p>{activeBranchBlock.diagramGuideTh}</p>
              </div>
            </div>
          </div>
        )}

        {/* EMPTY / WELCOME CANVAS — Calm Gemini-style Start (Zero Clutter) */}
        {!isThreadActive && (
          <div className="pt-6 sm:pt-12 pb-2 space-y-7">
            <div className="space-y-2 max-w-xl">
              <p className="text-xs font-medium text-sky-800">
                สวัสดี {userMemory?.displayName || verifierName || 'ช่างหน้างาน'}
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 text-balance leading-snug">
                {visionHubConfig.hubTitleTh}
              </h1>
              <p className="text-sm text-slate-500 leading-relaxed">
                {visionHubConfig.hubSubtitleTh}
              </p>
            </div>

            {/* 4 Clean 1-Tap Field Shortcuts */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setShowLiveCamera(true)}
                className="min-h-[68px] p-4 rounded-2xl bg-white border border-slate-200 hover:border-slate-900 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">ถ่ายภาพหน้างาน</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    สแกนตู้ไฟ ปั๊ม ท่อ บอร์ด หรือรถ
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => galleryShortcutRef.current?.click()}
                className="min-h-[68px] p-4 rounded-2xl bg-white border border-slate-200 hover:border-slate-900 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">เลือกภาพ / ไดอะแกรม</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    อัปโหลดได้สูงสุด {MAX_FIELD_PHOTOS} รูปพร้อมกัน
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveQuickAction('spare_part_specs');
                  if (onSearchInShop) {
                    onSearchInShop('', selectedDiscipline === 'AUTO' ? undefined : selectedDiscipline);
                  } else {
                    setUserQuestion('ช่วยอ่านรหัสเนมเพลตและสรุปสเปกสำหรับเทียบอะไหล่');
                    galleryShortcutRef.current?.click();
                  }
                }}
                className="min-h-[68px] p-4 rounded-2xl bg-white border border-slate-200 hover:border-slate-900 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">เทียบสเปก / หาอะไหล่</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    เปิดรายการอะไหล่ 5 สาขา
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleSetDiscipline('EV/Auto');
                  openSpecialTool();
                }}
                className="min-h-[68px] p-4 rounded-2xl bg-white border border-slate-200 hover:border-slate-900 text-left flex items-center gap-3.5 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
                  <Cpu className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">OBD2 มอเตอร์ไซค์</p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    ส่งโค้ด DTC ไปสแกนเนอร์ OBD2
                  </p>
                </div>
              </button>
            </div>

            {/* Clean Single-Row 5-Discipline Selector */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => handleSetDiscipline('AUTO')}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors ${
                  selectedDiscipline === 'AUTO'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                อัตโนมัติ 5 สาขา
              </button>
              {ALL_TRIAGE_DISCIPLINES.map((code) => {
                const mapped = mapTriageCodeToAppDiscipline(code);
                const active = selectedDiscipline === mapped;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleSetDiscipline(mapped)}
                    className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-full border whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {TRIAGE_DISCIPLINE_META[code].shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Special Tool Panel — Shown ONLY when user explicitly opens it (e.g., OBD2 shortcut or + menu) */}
            {showSpecialToolPanel && (
              <div ref={specialToolSectionRef} className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-500">
                    เครื่องมือพิเศษ · {activeDisciplineMeta.shortLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSpecialToolPanel(false)}
                    className="text-xs text-slate-500 hover:text-slate-900 inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    ซ่อน
                  </button>
                </div>
                <SpecialToolSlotCard
                  disciplineCode={activeTriageCode}
                  branchConfig={activeBranchBlock}
                  ocrTokens={[]}
                  symptomText={userQuestion}
                  aiSummaryText=""
                  isAdmin={isAdmin}
                  onOpenInternalTool={onOpenInternalTool}
                  onOpenAdminBlocks={onOpenAdminBlocks}
                  onNotify={onNotify}
                />
              </div>
            )}
          </div>
        )}

        {/* LIVE CAMERA CAPTURE MODULE */}
        {showLiveCamera && (
          <LiveCameraCapture
            maxDimension={resolutionPreset}
            onCaptured={handleLiveCameraCaptured}
            onClose={() => setShowLiveCamera(false)}
          />
        )}

        {/* ACTIVE THREAD VIEW */}
        {isThreadActive && (
          <div className="space-y-4 sm:space-y-5">
            {/* Loaded History Context Banner */}
            {loadedHistoryTitle && (
              <div className="px-4 py-2.5 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-2 text-xs text-sky-950">
                <span className="truncate">
                  ประวัติเดิม: <strong className="font-semibold">{loadedHistoryTitle}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLoadedHistoryTitle(null);
                    setPhotos([]);
                    setResult(null);
                    setTriageResult(null);
                    setFollowUps([]);
                  }}
                  className="text-sky-800 hover:underline font-medium shrink-0"
                >
                  เริ่มงานใหม่
                </button>
              </div>
            )}

            {/* 1. CONTEXT-AWARE SAFETY GATE BANNER (Collapses to 1-line bar once acknowledged) */}
            <SafetyGateBanner
              disciplineCode={activeTriageCode}
              disciplineTitleTh={activeBranchBlock.titleTh}
              adminSafetyWarningTh={activeBranchBlock.safetyWarningTh}
              aiSafetyPrecheckTh={
                triageResult?.safety_precheck_th || result?.safety_warnings?.[0]
              }
              acknowledged={safetyAcknowledged}
              onToggleAcknowledge={() => setSafetyAcknowledged((v) => !v)}
            />

            {/* Single Clean Photo Strip — Shown in thread ONLY after scan/analysis starts (avoids duplicating composer strip) */}
            {photos.length > 0 && (triageResult || result || triageLoading || loading) && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                {photos.map((photo, idx) => (
                  <div
                    key={photo.id}
                    className="relative shrink-0 w-24 h-24 rounded-xl border border-slate-200 bg-white overflow-hidden"
                  >
                    <img
                      src={photo.previewDataUrl}
                      alt={photo.label}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.id)}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 hover:bg-red-700 text-white flex items-center justify-center"
                      aria-label="ลบรูปนี้"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    {photo.base64 && (
                      <button
                        type="button"
                        onClick={() => setCropTargetId(photo.id)}
                        className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 hover:bg-sky-700 text-white text-[10px] font-medium inline-flex items-center gap-0.5"
                      >
                        <Crop className="w-2.5 h-2.5" />
                        ครอป
                      </button>
                    )}
                    <span className="absolute top-1 left-1 px-1 rounded bg-slate-900/75 text-white text-[9px] font-mono tabular-nums">
                      #{idx + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Pre-scan helper prompt when photos are attached but not yet scanned */}
            {photos.length > 0 && !triageResult && !result && !triageLoading && !loading && !showLiveCamera && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900">
                    พร้อมวิเคราะห์ภาพหน้างาน ({photos.length} รูป)
                  </p>
                  <p className="text-xs text-slate-500">
                    กดสแกนตรวจความชัดและอ่านรหัส OCR ก่อน หรือพิมพ์อาการด้านล่างแล้วส่งได้เลย
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runTriage()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-xl whitespace-nowrap shrink-0"
                >
                  สแกนภาพ + อ่าน OCR
                </button>
              </div>
            )}

            {/* Error State with Direct Retry */}
            {error && (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-red-900">
                <span>{error}</span>
                {hasValidImagesForAnalysis && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void (triageResult ? runAnalysis() : runTriage())}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded-xl disabled:opacity-50 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    ลองส่งซ้ำ
                  </button>
                )}
              </div>
            )}

            {/* Skeleton Loading States */}
            {triageLoading && (
              <AnalysisSkeleton label="กำลังตรวจคุณภาพภาพ ระบุสาขา และอ่านรหัส OCR..." />
            )}

            {/* 2. STAGE-1 TRIAGE CARD */}
            {triageResult && !triageLoading && !result && (
              <ImageTriageCard
                triage={triageResult}
                activeCode={activeTriageCode}
                visionHubConfig={visionHubConfig}
                checkedQuestions={selectedQuestions}
                onToggleQuestion={handleToggleQuestion}
                onClearCheckedQuestions={() => setSelectedQuestions([])}
                onSwitchBranch={(code) => {
                  handleSetDiscipline(mapTriageCodeToAppDiscipline(code));
                  onNotify(
                    `สลับเป็นสาขา ${TRIAGE_DISCIPLINE_META[code].shortLabel} แล้ว`,
                    'success'
                  );
                }}
                onInsertOcrToPrompt={(token) =>
                  setUserQuestion((prev) =>
                    prev
                      ? `${prev} ${token}`.trim()
                      : `ช่วยเช็กข้อมูลและสเปกของ "${token}" จากภาพนี้`
                  )
                }
                onRunDeepStage2={() =>
                  void runAnalysis({
                    disciplineOverride: mapTriageCodeToAppDiscipline(activeTriageCode),
                    triageOverride: triageResult,
                  })
                }
                onRescanTriage={() => void runTriage()}
                onOpenLiveCamera={() => setShowLiveCamera(true)}
                onCropFirstPhoto={
                  photos[0]?.base64 ? () => setCropTargetId(photos[0].id) : undefined
                }
                onSearchOcrInShop={onSearchInShop}
                loadingDeep={loading}
                loadingTriage={triageLoading}
              />
            )}

            {loading && (
              <AnalysisSkeleton label="กำลังวิเคราะห์เชิงลึก สร้างแผนผัง และสรุปจุดตรวจวัด..." />
            )}

            {/* 3. STAGE-2 DEEP THREAD RESULT (Clean hierarchy + Tabbed Details) */}
            {result && !loading && (
              <article className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
                {/* Header & Practical Field Actions */}
                <div className="space-y-3 pb-4 border-b border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">
                      <span className="font-medium text-sky-900">
                        {result.discipline || resolvedResultDiscipline}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>วิเคราะห์จาก {Math.max(1, photos.length)} รูป</span>
                    </p>
                    <h2 className="text-lg font-semibold text-slate-900 mt-0.5 leading-snug">
                      {result.image_type}
                    </h2>
                  </div>

                  {/* Clean horizontal action toolbar */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyFieldSummary()}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl whitespace-nowrap"
                    >
                      {copiedSummary ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-600" />
                      )}
                      {copiedSummary ? 'คัดลอกแล้ว' : 'คัดลอกส่งไลน์'}
                    </button>

                    {onCreateReport && (
                      <button
                        type="button"
                        onClick={handleSendToA4Report}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl whitespace-nowrap"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-slate-600" />
                        ออกใบงาน A4
                      </button>
                    )}

                    {result.mermaid_diagram && onOpenDiagramEditor && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDiagramEditor({
                            title: `แผนผัง: ${result.image_type}`.slice(0, 120),
                            diagramType: 'Wiring Diagram',
                            mermaidCode: result.mermaid_diagram || '',
                            notes: result.operating_principle || result.summary,
                          })
                        }
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl whitespace-nowrap"
                      >
                        <GitBranch className="w-3.5 h-3.5 text-slate-600" />
                        แก้แผนผัง
                      </button>
                    )}

                    {uid ? (
                      <button
                        type="button"
                        disabled={savingJob}
                        onClick={() => void handleSaveAnalysisBackup()}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 rounded-xl disabled:opacity-50 whitespace-nowrap"
                      >
                        <Save className="w-3.5 h-3.5 text-slate-600" />
                        {savingJob ? 'กำลังบันทึก...' : 'บันทึกเคส'}
                      </button>
                    ) : (
                      onSignInRequested && (
                        <button
                          type="button"
                          onClick={onSignInRequested}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-xl whitespace-nowrap"
                        >
                          ล็อกอินเพื่อบันทึก
                        </button>
                      )
                    )}

                    {isAdmin && (
                      <button
                        type="button"
                        onClick={openVerifyKnowledgeBox}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        เข้า Verified KB
                      </button>
                    )}
                  </div>
                </div>

                {/* Admin Promote to Verified KB Inline Form */}
                {isAdmin && showVerifyForm && (
                  <form
                    onSubmit={(e) => void handleConfirmVerifiedKnowledge(e)}
                    className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-emerald-950">
                        บันทึกลงคลังความรู้จริง (Verified KB)
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowVerifyForm(false)}
                        className="p-1 text-emerald-900"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        required
                        value={vkTitle}
                        onChange={(e) => setVkTitle(e.target.value)}
                        placeholder="ชื่อหัวข้อความรู้จริง"
                        className="px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg"
                      />
                      <input
                        type="text"
                        required
                        value={vkSystem}
                        onChange={(e) => setVkSystem(e.target.value)}
                        placeholder="ชื่อระบบ / อาคาร"
                        className="px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg"
                      />
                      <select
                        value={vkType}
                        onChange={(e) => setVkType(e.target.value as VerifiedKnowledgeType)}
                        className="px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg"
                      >
                        <option value="Verified Circuit">Verified Circuit</option>
                        <option value="Equipment Spec">Equipment Spec</option>
                        <option value="SOP">SOP</option>
                        <option value="Troubleshooting Guide">Troubleshooting Guide</option>
                      </select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowVerifyForm(false)}
                        className="px-3 py-1.5 text-xs border border-emerald-300 bg-white text-emerald-900 rounded-lg"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        disabled={vkSaving}
                        className="px-3.5 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg disabled:opacity-50"
                      >
                        {vkSaving ? 'กำลังบันทึก...' : 'ยืนยันและบันทึก'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Operating Principle — Open, readable prose */}
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-sky-700" />
                    สรุปผลวิเคราะห์และหลักการทำงาน
                  </h3>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {result.operating_principle || result.summary}
                  </p>
                </div>

                {/* Mermaid Interactive Diagram */}
                {result.mermaid_diagram && (
                  <div className="space-y-2.5 pt-4 border-t border-slate-100">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                      <Layers className="w-4 h-4 text-sky-700" />
                      แผนผังการทำงาน / ไล่สาย
                    </h3>
                    <MermaidRenderer
                      code={result.mermaid_diagram}
                      title={result.image_type}
                      diagramType="Wiring Diagram"
                      showSourceToggle
                      onCodeFixed={(fixed) =>
                        setResult((prev) => (prev ? { ...prev, mermaid_diagram: fixed } : prev))
                      }
                    />
                  </div>
                )}

                {/* Safety-Gated Hands-On Procedures (Clean Segmented Tabs — Zero Wall of Text) */}
                {!safetyAcknowledged ? (
                  <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-amber-950">
                      <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                      <span>
                        ตารางไล่สาย จุดจิ้มมิเตอร์ และขั้นตอนลงมือทำถูกล็อกไว้ — กดรับทราบจุดเสี่ยงด้านความปลอดภัยก่อนเปิดดู
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSafetyAcknowledged(true)}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-amber-900 hover:bg-amber-950 text-white rounded-xl whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      รับทราบและเปิดดู
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 pt-4 border-t border-slate-100">
                    {/* Clean Segmented Control for Hands-On Tabs */}
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setDetailTab('checks')}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                          detailTab === 'checks'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Gauge className="w-3.5 h-3.5" />
                        เช็กหน้างาน &amp; มิเตอร์
                      </button>

                      {result.wire_trace_table && result.wire_trace_table.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDetailTab('wire')}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                            detailTab === 'wire'
                              ? 'bg-white text-slate-900 shadow-xs font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <Table2 className="w-3.5 h-3.5" />
                          ตารางไล่สาย ({result.wire_trace_table.length})
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDetailTab('evidence')}
                        className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                          detailTab === 'evidence'
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        หลักฐาน &amp; OCR
                      </button>
                    </div>

                    {/* Tab 1: Meter Probe Points & Step-by-Step Field Checks */}
                    {detailTab === 'checks' && (
                      <div className="space-y-5">
                        {result.meter_probe_points && result.meter_probe_points.length > 0 && (
                          <div className="overflow-x-auto border border-slate-200 rounded-xl">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                <tr>
                                  <th className="py-2.5 px-3 font-semibold">จุดที่วัด</th>
                                  <th className="py-2.5 px-3 font-semibold">ย่านมิเตอร์</th>
                                  <th className="py-2.5 px-3 font-semibold">ค่าปกติ</th>
                                  <th className="py-2.5 px-3 font-semibold">ถ้าผิดปกติบ่งชี้ว่า</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 text-slate-800">
                                {result.meter_probe_points.map((pt, idx) => (
                                  <tr key={idx} className="hover:bg-slate-50/70 align-top">
                                    <td className="py-2.5 px-3 font-medium text-slate-900">
                                      {pt.point_name}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-sky-800 whitespace-nowrap">
                                      {pt.measurement_mode}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono tabular-nums text-emerald-900">
                                      {pt.expected_reading}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-600 leading-relaxed">
                                      {pt.fault_indication}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {result.recommended_checks.length > 0 && (
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-slate-800">
                              ลำดับตรวจเช็กหน้างาน
                            </p>
                            <ol className="space-y-1.5 text-xs sm:text-[13px] text-slate-700 list-decimal pl-5 leading-relaxed">
                              {result.recommended_checks.map((c, i) => (
                                <li key={i}>{c}</li>
                              ))}
                            </ol>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Tab 2: Wire / Path Trace Table */}
                    {detailTab === 'wire' &&
                      result.wire_trace_table &&
                      result.wire_trace_table.length > 0 && (
                        <div className="overflow-x-auto border border-slate-200 rounded-xl">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                              <tr>
                                <th className="py-2.5 px-3 font-semibold w-12">ขั้น</th>
                                <th className="py-2.5 px-3 font-semibold">ต้นทาง</th>
                                <th className="py-2.5 px-3 font-semibold">สาย / ขา / ท่อ</th>
                                <th className="py-2.5 px-3 font-semibold">ปลายทาง</th>
                                <th className="py-2.5 px-3 font-semibold">หน้าที่</th>
                                <th className="py-2.5 px-3 font-semibold">สถานะ</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-800">
                              {result.wire_trace_table.map((row, idx) => {
                                const isVerified = row.status_basis === 'VERIFIED_FROM_IMAGE';
                                return (
                                  <tr key={idx} className="hover:bg-slate-50/70 align-top">
                                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                                      {row.line_no || idx + 1}
                                    </td>
                                    <td className="py-2.5 px-3 font-medium text-slate-900">
                                      {row.from_point}
                                    </td>
                                    <td className="py-2.5 px-3 font-mono text-slate-700">
                                      {row.wire_or_path}
                                      {row.signal_or_medium ? ` · ${row.signal_or_medium}` : ''}
                                    </td>
                                    <td className="py-2.5 px-3 font-medium text-slate-900">
                                      {row.to_point}
                                    </td>
                                    <td className="py-2.5 px-3 text-slate-600 leading-relaxed">
                                      {row.notes}
                                    </td>
                                    <td
                                      className={`py-2.5 px-3 font-mono whitespace-nowrap ${
                                        isVerified
                                          ? 'text-emerald-800 font-semibold'
                                          : 'text-amber-800 font-medium'
                                      }`}
                                    >
                                      {isVerified ? 'เห็นจริง' : 'สันนิษฐาน'}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}

                    {/* Tab 3: Verified Facts, Assumptions, OCR & Reference Sources */}
                    {detailTab === 'evidence' && (
                      <div className="space-y-4 text-xs leading-relaxed">
                        {result.verified_from_image.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="font-semibold text-emerald-900">เห็นจริงจากภาพ</p>
                            <ul className="space-y-1 text-slate-700 list-disc pl-5">
                              {result.verified_from_image.map((v, i) => (
                                <li key={i}>{v}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {result.possible_assumption.length > 0 && (
                          <div className="space-y-1.5 pt-3 border-t border-slate-100">
                            <p className="font-semibold text-amber-900">สันนิษฐานตามมาตรฐาน</p>
                            <ul className="space-y-1 text-slate-700 list-disc pl-5">
                              {result.possible_assumption.map((a, i) => (
                                <li key={i}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {(result.detected_equipment.length > 0 ||
                          result.extracted_text_and_labels.length > 0) && (
                          <div className="space-y-1.5 pt-3 border-t border-slate-100">
                            <p className="font-semibold text-slate-900">อุปกรณ์และรหัสที่อ่านได้ (OCR)</p>
                            <p className="text-slate-700 font-mono">
                              {[...result.detected_equipment, ...result.extracted_text_and_labels].join(
                                ' · '
                              )}
                            </p>
                          </div>
                        )}

                        {result.sources && result.sources.length > 0 && (
                          <div className="space-y-1.5 pt-3 border-t border-slate-100">
                            <p className="font-semibold text-slate-600">แหล่งอ้างอิง</p>
                            <div className="space-y-1">
                              {result.sources.map((src, idx) => {
                                const candidateUrl = (src.reference_url || '').trim();
                                const verifiedRealUrl =
                                  candidateUrl &&
                                  validateSafeExternalUrl(candidateUrl).valid &&
                                  verifiedKnowledge.some(
                                    (vk) => (vk.referenceUrl || '').trim() === candidateUrl
                                  )
                                    ? candidateUrl
                                    : '';
                                return (
                                  <div
                                    key={idx}
                                    className="flex flex-wrap items-center justify-between gap-2 text-slate-700"
                                  >
                                    <span>
                                      {src.document_title} · {src.page_or_section}
                                    </span>
                                    {verifiedRealUrl && (
                                      <a
                                        href={verifiedRealUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
                                      >
                                        เปิดเอกสาร
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. MATCHED SPARE PARTS (Appears ONLY when AI matches parts from the photo) */}
                {result.spare_part_specs && result.spare_part_specs.length > 0 && (
                  <div className="space-y-2.5 pt-4 border-t border-slate-100">
                    <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-sky-700" />
                      อะไหล่เทียบสเปกที่เกี่ยวข้อง
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {result.spare_part_specs.map((part, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {part.part_name}
                            </p>
                            <p className="text-[11px] font-mono text-slate-500 mt-0.5 truncate">
                              {part.key_spec}
                            </p>
                          </div>
                          <a
                            href={buildSparePartStoreUrl(part.search_keyword || part.part_name)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] inline-flex items-center px-3 py-1.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0"
                          >
                            ค้นหาและสั่งซื้ออะไหล่ที่ศูนย์รวมหน้าร้าน
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            )}

            {/* Text Q&A / Follow-up Conversation Messages */}
            {followUps.map((fu) => (
              <div key={fu.id} className="space-y-3">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl bg-slate-900 text-white px-4 py-2.5 text-xs sm:text-sm leading-relaxed">
                    {fu.question}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <p className="text-[11px] text-slate-400">
                    EngHelper · {fu.createdAt}
                  </p>
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {fu.answer}
                  </p>
                </div>
              </div>
            ))}

            {followUpLoading && <AnalysisSkeleton label="กำลังวิเคราะห์คำตอบหน้างาน..." />}

            {/* Quiet On-Demand Special Tool Trigger inside Active Thread */}
            <div ref={specialToolSectionRef}>
              {showSpecialToolPanel || activeTriageCode === 'EV_AUTO' ? (
                <div className="space-y-2">
                  {activeTriageCode !== 'EV_AUTO' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowSpecialToolPanel(false)}
                        className="text-xs text-slate-500 hover:text-slate-900"
                      >
                        ซ่อนเครื่องมือพิเศษ
                      </button>
                    </div>
                  )}
                  <SpecialToolSlotCard
                    disciplineCode={activeTriageCode}
                    branchConfig={activeBranchBlock}
                    ocrTokens={allExtractedOcr}
                    symptomText={userQuestion}
                    aiSummaryText={triageResult?.brief_summary_th || result?.summary || ''}
                    isAdmin={isAdmin}
                    onOpenInternalTool={onOpenInternalTool}
                    onOpenAdminBlocks={onOpenAdminBlocks}
                    onNotify={onNotify}
                  />
                </div>
              ) : (
                activeBranchBlock.specialTool.enabled && (
                  <button
                    type="button"
                    onClick={() => setShowSpecialToolPanel(true)}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 truncate">
                      <Wrench className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                      เปิดเครื่องมือพิเศษสาขา: {activeBranchBlock.specialTool.slotTitle}
                    </span>
                    <span className="text-[11px] text-sky-700 shrink-0">เปิดดู</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}
      </div>

      {/* FLOATING BOTTOM PROMPT BAR (Clean Gemini Composer + [+] Hub) */}
      <FloatingPromptBar
        activeDisciplineCode={activeTriageCode}
        activeDisciplineShortLabel={activeDisciplineMeta.shortLabel}
        suggestedQuestions={floatingSuggestedQuestions}
        selectedQuestions={selectedQuestions}
        onToggleQuestion={handleToggleQuestion}
        userQuestion={userQuestion}
        onChangeQuestion={setUserQuestion}
        photos={photos.map((p) => ({
          id: p.id,
          label: p.label,
          previewDataUrl: p.previewDataUrl,
          resizedWidth: p.resizedWidth,
          resizedHeight: p.resizedHeight,
          hasBase64: Boolean(p.base64),
        }))}
        maxPhotos={MAX_FIELD_PHOTOS}
        resolutionPreset={resolutionPreset}
        onChangeResolution={setResolutionPreset}
        onOpenLiveCamera={() => setShowLiveCamera(true)}
        onPickGalleryFiles={(e) => void handleSelectImages(e)}
        onRemovePhoto={handleRemovePhoto}
        onCropPhoto={(id) => setCropTargetId(id)}
        onOpenGuides={() => setShowGuides((v) => !v)}
        onFocusSpecialTool={openSpecialTool}
        onSubmitPrimary={handlePrimaryPromptSubmit}
        onSubmitDirectDeep={() =>
          void runAnalysis({
            disciplineOverride:
              selectedDiscipline === 'AUTO' ? undefined : selectedDiscipline,
          })
        }
        hasTriageResult={Boolean(triageResult)}
        isBusy={isBusy}
        hideSuggestedChips={!isThreadActive || Boolean(triageResult && !result)}
        hidePhotoStrip={Boolean(triageResult || result || triageLoading || loading)}
        canSendWithoutPhoto
      />

      {/* Crop-to-Zoom Modal (Strict max <= 1600px) */}
      {(() => {
        const cropTarget = cropTargetId ? photos.find((p) => p.id === cropTargetId) || null : null;
        return (
          <ImageCropModal
            open={Boolean(cropTarget)}
            sourceDataUrl={cropTarget?.originalPreviewDataUrl || cropTarget?.previewDataUrl || ''}
            photoLabel={cropTarget?.label || 'ภาพหน้างาน'}
            maxDimension={resolutionPreset}
            canAddAsExtraPhoto={photos.length < MAX_FIELD_PHOTOS}
            onApplyReplace={(cropped) => {
              if (cropTarget) handleApplyCropReplace(cropTarget.id, cropped);
            }}
            onApplyAddExtra={(cropped) => {
              if (cropTarget) handleApplyCropAddExtra(cropTarget, cropped);
            }}
            onClose={() => setCropTargetId(null)}
          />
        );
      })()}
    </div>
  );
}
