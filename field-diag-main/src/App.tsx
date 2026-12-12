import React, { useEffect, useState, useCallback, lazy, Suspense } from 'react';
import {
  LayoutDashboard,
  Cpu,
  BookOpen,
  ShieldCheck,
  ShieldAlert,
  ScanEye,
  Stethoscope,
  Calculator,
  GitBranch,
  PackageSearch,
  FileSpreadsheet,
  Settings,
  Menu,
  Wrench,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { ADMIN_EMAIL, AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardView } from './components/DashboardView';
import {
  PWAInstallProvider,
  PWAInstallButton,
  PWAInstallBanner,
  OfflineIndicator,
} from './components/PWAInstallPrompt';
import {
  DEFAULT_AD_BANNER_SETTINGS,
  listKnowledgeDocs,
  listVerifiedKnowledge,
  listUserJobs,
  subscribeWorkspaceProducts,
  subscribeAdSettings,
  subscribeVisionHubConfig,
  listMaintenanceReports,
  listDiagrams,
  listAnalysisHistory,
} from './services/firestoreService';
import { loadVisionHubCache, saveVisionHubCache } from './utils/fieldDraftQueue';
import {
  broadcastDiagnosticToStaff,
  publishLiveDiagnosticSnapshot,
  pushToUnifiedSheet,
  resolveDeepLinkContext,
  resolveUnifiedGasConfig,
} from './utils/unifiedBridge';
import { UnifiedSyncFloatingButton } from './components/UnifiedSyncFloatingButton';
import { apiClient, type SystemHealthResponse } from './services/apiClient';
import { buildSparePartStoreUrl } from './utils/sparePartStore';
import { TechnicianSidebar } from './components/TechnicianSidebar';
import type { InternalToolTarget } from './components/SpecialToolSlotCard';
import type { AdminTab } from './components/AdminConsoleView';
import type {
  AdBannerSettings,
  AnalysisRecord,
  DiagramType,
  EngineeringDiagram,
  EngineeringDiscipline,
  IndustryContext,
  IndustryType,
  KnowledgeDoc,
  MaintenanceReport,
  NavSection,
  ProductCatalogItem,
  UserJobRecord,
  VerifiedKnowledgeEntry,
  VisionHubConfig,
} from './types/engineering';
import { parseIndustryContext } from './types/engineering';

// Code-split heavy views (mermaid, xlsx, jspdf, etc.) for instant initial load & fast startup
const EngineeringAIView = lazy(() =>
  import('./components/EngineeringAIView').then((m) => ({ default: m.EngineeringAIView }))
);
const VerifiedKnowledgeView = lazy(() =>
  import('./components/VerifiedKnowledgeView').then((m) => ({ default: m.VerifiedKnowledgeView }))
);
const KnowledgeBaseView = lazy(() =>
  import('./components/KnowledgeBaseView').then((m) => ({ default: m.KnowledgeBaseView }))
);
const ImageAnalysisView = lazy(() =>
  import('./components/ImageAnalysisView').then((m) => ({ default: m.ImageAnalysisView }))
);
const TechnicalDiagnosisView = lazy(() =>
  import('./components/TechnicalDiagnosisView').then((m) => ({ default: m.TechnicalDiagnosisView }))
);
const CalculatorView = lazy(() =>
  import('./components/CalculatorView').then((m) => ({ default: m.CalculatorView }))
);
const DiagramGeneratorView = lazy(() =>
  import('./components/DiagramGeneratorView').then((m) => ({ default: m.DiagramGeneratorView }))
);
const SparePartsView = lazy(() =>
  import('./components/SparePartsView').then((m) => ({ default: m.SparePartsView }))
);
const MaintenanceReportsView = lazy(() =>
  import('./components/MaintenanceReportsView').then((m) => ({ default: m.MaintenanceReportsView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const AdminConsoleView = lazy(() =>
  import('./components/AdminConsoleView').then((m) => ({ default: m.AdminConsoleView }))
);

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  enLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'ภาพรวมระบบ', enLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'image-analysis', label: 'วิเคราะห์ภาพ 5 สาขา', enLabel: 'Field Vision', icon: ScanEye },
  { id: 'verified-knowledge', label: 'คลังความรู้จริง', enLabel: 'Verified KB', icon: ShieldCheck },
  { id: 'engineering-ai', label: 'ผู้ช่วยวิศวกรรม AI', enLabel: 'Engineering AI', icon: Cpu },
  { id: 'technical-diagnosis', label: 'วิเคราะห์อาการเสีย', enLabel: 'Diagnosis RCA', icon: Stethoscope },
  { id: 'knowledge-base', label: 'คู่มือเอกสาร RAG', enLabel: 'Manuals RAG', icon: BookOpen },
  { id: 'calculator', label: 'คำนวณวิศวกรรม', enLabel: 'Calculator', icon: Calculator },
  { id: 'diagram-generator', label: 'สร้างไดอะแกรม', enLabel: 'Diagram Studio', icon: GitBranch },
  { id: 'spare-parts', label: 'ตรวจรุ่นอะไหล่', enLabel: 'Spare Parts', icon: PackageSearch },
  { id: 'maintenance-reports', label: 'รายงานซ่อมบำรุง', enLabel: 'Maintenance', icon: FileSpreadsheet },
  { id: 'settings', label: 'ความจำ AI & ตั้งค่า', enLabel: 'AI Memory & Settings', icon: Settings },
];

const ADMIN_NAV_ITEM: {
  id: NavSection;
  label: string;
  enLabel: string;
  icon: React.ComponentType<{ className?: string }>;
} = {
  id: 'admin',
  label: 'ผู้ดูแลระบบ (/admin)',
  enLabel: 'Admin Console',
  icon: ShieldAlert,
};

function getInitialNavFromLocation(): NavSection {
  if (typeof window === 'undefined') return 'image-analysis';
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/shop' || path === '/marketplace') {
    try {
      window.history.replaceState({}, '', '/');
    } catch {
      // ignore restricted history environments
    }

  }
  if (path === '/admin') return 'admin';
  return 'image-analysis';
}

function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  );
}

function LoginScreen({
  adminGateNotice = false,
}: {
  adminGateNotice?: boolean;
}) {
  const {
    signInWithGoogle,
    signInWithGoogleRedirect,
    clearAuthError,
    signingIn,
    authError,
  } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Brand / Engineering Capabilities Panel */}
      <div className="lg:w-[46%] bg-slate-900 text-white p-8 sm:p-12 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
              <Wrench className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <span className="text-base font-semibold tracking-tight text-white block leading-tight">
                EngHelper
              </span>
              <span className="text-[11px] text-slate-400">
                ผู้ช่วยวิศวกรและช่างเทคนิคสหสาขา
              </span>
            </div>
          </div>

          <h1 className="mt-10 text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-snug">
            ระบบปฏิบัติงานหน้างานครบวงจร สำหรับช่างและวิศวกรทุกสาขา
          </h1>
          <p className="mt-3 text-sm text-slate-300 leading-relaxed max-w-lg">
            วิเคราะห์ภาพหน้างาน 5 สาขาแบบ Auto-Detect สร้างไดอะแกรม บันทึกคลังความรู้จริง
            ค้นหาอะไหล่เทียบสเปก และออกรายงานซ่อมบำรุงมาตรฐาน A4 พร้อมใช้งานบนมือถือ
          </p>

          <ol className="mt-8 space-y-4">
            <li className="flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-sky-400 pt-0.5 shrink-0">
                01
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  วิเคราะห์ภาพหน้างาน 5 สาขา (Field Vision AI)
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  ไฟฟ้าอาคาร MEP, ยานยนต์/EV, อิเล็กทรอนิกส์ PCB, เครื่องกล/ท่อ และโยธา/เครือข่าย
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-sky-400 pt-0.5 shrink-0">
                02
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  คลังความรู้หน้างานจริง &amp; คู่มือ RAG
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  บันทึกเคสที่ซ่อมสำเร็จจริงเพื่อลดการเดา และอ้างอิงสเปกเดิมซ้ำได้แม่นยำ
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-sky-400 pt-0.5 shrink-0">
                03
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  ไดอะแกรม คำนวณวิศวกรรม &amp; ตรวจรุ่นอะไหล่
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  สร้างผังวงจร Mermaid ซูมดูชัด คำนวณไฟฟ้า/HVAC และตรวจรุ่นอะไหล่
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3.5">
              <span className="text-xs font-mono font-semibold text-sky-400 pt-0.5 shrink-0">
                04
              </span>
              <div>
                <p className="text-sm font-medium text-white">
                  รายงานซ่อมบำรุงมาตรฐาน A4 พร้อมพิมพ์ PDF
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  แปลงผลการวินิจฉัยเป็นใบงานซ่อมพร้อมช่องลงชื่อผู้ตรวจสอบและผู้อนุมัติ
                </p>
              </div>
            </li>
          </ol>
        </div>

        <p className="mt-10 text-[11px] text-slate-500">
          รองรับการใช้งานบนมือถือแบบ Mobile-First และติดตั้งเป็นแอปหน้าจอหลัก (PWA)
        </p>
      </div>

      {/* Right Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 space-y-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-sky-700">
              Engineering Workspace
            </p>
            <h2 className="mt-1.5 text-xl font-semibold text-slate-900">
              เข้าสู่ระบบปฏิบัติงาน
            </h2>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              เข้าสู่ระบบด้วยบัญชี Google เพื่อบันทึกประวัติการวิเคราะห์ คลังความรู้หน้างาน
              และรายงานซ่อมบำรุงของคุณอย่างปลอดภัย
            </p>
          </div>

          {adminGateNotice && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                หน้าผู้ดูแลระบบ (/admin) ต้องยืนยันตัวตนด้วยบัญชีผู้ดูแลระบบก่อนเข้าใช้งาน
              </span>
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2.5"
            >
              {signingIn ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>กำลังเชื่อมต่อ Google (สูงสุด 12 วินาที)...</span>
                </>
              ) : (
                <span>เข้าสู่ระบบด้วย Google</span>
              )}
            </button>

            {authError && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">{authError}</p>
                </div>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => {
                      clearAuthError();
                      void signInWithGoogle();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-medium min-h-[34px]"
                  >
                    ลองเข้าสู่ระบบอีกครั้ง
                  </button>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => {
                      clearAuthError();
                      void signInWithGoogleRedirect();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-red-300 bg-white hover:bg-red-50 text-red-900 text-xs font-medium min-h-[34px]"
                  >
                    สลับใช้โหมดเปลี่ยนหน้า (Redirect) สำหรับมือถือ
                  </button>
                </div>
              </div>
            )}

            <PWAInstallButton variant="login" />
          </div>

          <p className="text-[11px] text-slate-500 text-center leading-relaxed">
            หากใช้งานผ่านมือถือหรือ PWA และหน้าต่าง Popup ถูกบล็อก
            ระบบจะสลับเป็นโหมดเปลี่ยนหน้า (Redirect) ให้โดยอัตโนมัติ
          </p>
        </div>
      </div>
    </div>
  );
}

function EngineeringWorkspace() {
  const {
    user,
    profile,
    memoryProfile,
    authReady,
    localMode,
    isAdmin,
    isStrictAdmin,
    signInWithGoogle,
    logout,
    refreshProfile,
    updateMemoryProfile,
  } = useAuth();

  const [activeNav, setActiveNav] = useState<NavSection>(getInitialNavFromLocation);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [industryContext, setIndustryContext] = useState<IndustryContext>(() =>
    parseIndustryContext(typeof window === 'undefined' ? '' : window.location.search)
  );
  const [standaloneMode] = useState(isStandaloneMode);

  const [verifiedKnowledge, setVerifiedKnowledge] = useState<VerifiedKnowledgeEntry[]>([]);
  const [userJobs, setUserJobs] = useState<UserJobRecord[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);
  const [products, setProducts] = useState<ProductCatalogItem[]>([]);
  const [adSettings, setAdSettings] = useState<AdBannerSettings>(DEFAULT_AD_BANNER_SETTINGS);
  const [visionHubConfig, setVisionHubConfig] = useState<VisionHubConfig>(() => loadVisionHubCache());
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab | undefined>(undefined);
  const [activeFieldDiscipline, setActiveFieldDiscipline] = useState<'AUTO' | EngineeringDiscipline>('AUTO');
  const [selectedHistoryJob, setSelectedHistoryJob] = useState<UserJobRecord | null>(null);
  const [caseResetSignal, setCaseResetSignal] = useState(0);
  const [reports, setReports] = useState<MaintenanceReport[]>([]);
  const [diagrams, setDiagrams] = useState<EngineeringDiagram[]>([]);
  const [analyses, setAnalyses] = useState<AnalysisRecord[]>([]);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [reportDraft, setReportDraft] = useState<{
    equipmentName: string;
    reportedSymptom: string;
    inspectionFindings: string;
    rootCause: string;
    correctiveAction: string;
    recommendations: string;
  } | null>(null);

  const [diagramDraft, setDiagramDraft] = useState<{
    title: string;
    diagramType: DiagramType;
    mermaidCode: string;
    notes: string;
  } | null>(null);

  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [isUnifiedSyncing, setIsUnifiedSyncing] = useState(false);

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  // Sync browser URL with /admin route while preserving deep-link params (job_id, asset_id, tenant_id, return_url)
  const syncUrlForNav = useCallback((next: NavSection) => {
    if (typeof window === 'undefined') return;
    try {
      const targetPath = next === 'admin' ? '/admin' : '/';
      const currentFull = `${window.location.pathname}${window.location.search}`;
      const params = new URLSearchParams(window.location.search);
      if (next !== 'admin') {
        params.set('industry_type', industryContext.industryType);
        if (industryContext.templateId) {
          params.set('template_id', industryContext.templateId);
        }
      }
      const query = params.toString();
      const targetFull = query ? `${targetPath}?${query}` : targetPath;
      if (currentFull !== targetFull) {
        window.history.pushState({ nav: next }, '', targetFull);
      }
    } catch {
      // ignore restricted history environments
    }
  }, [industryContext]);

  // Persist inbound deep-link params on mount and publish latest diagnostic snapshot for UnifiedSyncFloatingButton
  useEffect(() => {
    resolveDeepLinkContext();
  }, []);

  useEffect(() => {
    const latestAnalysis = analyses[0];
    const latestJob = userJobs[0];
    if (latestAnalysis) {
      const payload = (latestAnalysis.resultPayload || {}) as Record<string, unknown>;
      const summary =
        typeof payload.summary === 'string' && payload.summary.trim()
          ? payload.summary.trim()
          : `${latestAnalysis.title} — ${latestAnalysis.inputSummary}`;
      const parts = Array.isArray(payload.suggested_parts)
        ? payload.suggested_parts.map(String)
        : Array.isArray(payload.recommended_parts)
          ? payload.recommended_parts.map(String)
          : undefined;
      publishLiveDiagnosticSnapshot({
        title: latestAnalysis.title,
        summary,
        recommendedParts: parts,
        extra: { analysis_id: latestAnalysis.analysisId, mode: latestAnalysis.mode, category: latestAnalysis.category },
      });
    } else if (latestJob) {
      const payload = (latestJob.resultPayload || {}) as Record<string, unknown>;
      const summary =
        typeof payload.summary === 'string' && payload.summary.trim()
          ? payload.summary.trim()
          : latestJob.title || latestJob.userQuestion || 'ผลวิเคราะห์ภาพหน้างาน';
      publishLiveDiagnosticSnapshot({
        title: latestJob.title,
        summary,
        extra: { job_record_id: latestJob.jobId, discipline: latestJob.discipline },
      });
    }
  }, [analyses, userJobs]);

  useEffect(() => {
    const onPopState = () => {
      const nav = getInitialNavFromLocation();
      setActiveNav(nav);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = useCallback(
    (next: NavSection) => {
      setActiveNav(next);
      setMobileMenuOpen(false);
      syncUrlForNav(next);
    },
    [syncUrlForNav]
  );

  // Load server health for dashboard and settings
  useEffect(() => {
    let active = true;
    apiClient
      .getHealth()
      .then((h) => {
        if (active) setHealth(h);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const uid = user?.uid ?? (localMode ? 'guest' : undefined);

  const refreshAllData = useCallback(async () => {
    if (!uid || localMode) return;
    setLoadingData(true);
    try {
      const [vk, jobs, kb, rpt, dgm, anl, hlth] = await Promise.all([
        listVerifiedKnowledge(uid).catch(() => []),
        listUserJobs(uid).catch(() => []),
        listKnowledgeDocs(uid).catch(() => []),
        listMaintenanceReports(uid, isAdmin).catch(() => []),
        listDiagrams(uid).catch(() => []),
        listAnalysisHistory(uid).catch(() => []),
        apiClient.getHealth().catch(() => null),
      ]);
      setVerifiedKnowledge(vk);
      setUserJobs(jobs);
      setKnowledgeDocs(kb);
      setReports(rpt);
      setDiagrams(dgm);
      setAnalyses(anl);
      if (hlth) setHealth(hlth);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลจาก Firestore ได้', 'error');
    } finally {
      setLoadingData(false);
    }
  }, [uid, localMode, isAdmin, notify]);

  useEffect(() => {
    if (authReady && uid && !localMode) {
      void refreshAllData();
    }
  }, [authReady, uid, localMode, refreshAllData]);

  // Real-time Firestore listener for authenticated workspace products
  useEffect(() => {
    if (!authReady || !uid || localMode) {
      setProducts([]);
      return;
    }
    const unsubscribe = subscribeWorkspaceProducts(
      (liveItems) => {
        setProducts(liveItems);
      },
      (err) => {
        notify(
          err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อข้อมูลสินค้าแบบเรียลไทม์ได้',
          'error'
        );
      }
    );
    return () => {
      unsubscribe();
    };
  }, [authReady, uid, localMode, notify]);

  // Real-time Firestore listener for admin ad settings
  useEffect(() => {
    if (!authReady || localMode) {
      setAdSettings(DEFAULT_AD_BANNER_SETTINGS);
      return;
    }
    const unsubscribe = subscribeAdSettings(
      (settings) => setAdSettings(settings),
      () => setAdSettings(DEFAULT_AD_BANNER_SETTINGS)
    );
    return () => {
      unsubscribe();
    };
  }, [authReady, uid, localMode]);

  // Real-time Firestore listener for Admin Editable Vision Hub blocks & 5-branch Special Tools (site_settings/vision_hub)
  // Also caches locally so technicians in basements/weak-signal zones always retain safety warnings & questions offline.
  useEffect(() => {
    if (!authReady || localMode) {
      setVisionHubConfig(loadVisionHubCache());
      return;
    }
    const unsubscribe = subscribeVisionHubConfig(
      (cfg) => {
        setVisionHubConfig(cfg);
        saveVisionHubCache(cfg);
      },
      () => setVisionHubConfig(loadVisionHubCache())
    );
    return () => {
      unsubscribe();
    };
  }, [authReady, uid, localMode]);

  const handleOpenInternalTool = useCallback(
    (target: InternalToolTarget, query?: string) => {
      if (target === 'shop') {
        void window.open(
          buildSparePartStoreUrl(query || ''),
          '_blank',
          'noopener,noreferrer'
        );
        return;
      }
      handleNavigate(target);
    },
    [handleNavigate]
  );

  const handleOpenAdminVisionBlocks = useCallback(() => {
    setAdminInitialTab('vision_blocks');
    handleNavigate('admin');
  }, [handleNavigate]);

  const handleOpenAdminProducts = useCallback(() => {
    setAdminInitialTab('products');
    handleNavigate('admin');
  }, [handleNavigate]);

  const handleStartNewCase = useCallback(() => {
    setSelectedHistoryJob(null);
    setCaseResetSignal((n) => n + 1);
    handleNavigate('image-analysis');
  }, [handleNavigate]);

  const handleSelectSidebarDiscipline = useCallback(
    (discipline: EngineeringDiscipline) => {
      setActiveFieldDiscipline(discipline);
      handleNavigate('image-analysis');
    },
    [handleNavigate]
  );

  const handleSelectIndustry = useCallback((industryType: IndustryType) => {
    setIndustryContext({ industryType, templateId: null });
  }, []);

  const handleSelectHistoryJob = useCallback(
    (job: UserJobRecord) => {
      setSelectedHistoryJob(job);
      setActiveFieldDiscipline(job.discipline);
      handleNavigate('image-analysis');
    },
    [handleNavigate]
  );

  // Redirect unauthenticated direct visits to /admin back to / URL cleanly
  useEffect(() => {
    if (authReady && !user && activeNav === 'admin') {
      syncUrlForNav('dashboard');
    }
  }, [authReady, user, activeNav, syncUrlForNav]);

  const handleLogout = useCallback(async () => {
    handleNavigate('dashboard');
    await logout();
  }, [handleNavigate, logout]);

  const handleUnifiedSync = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const latestAnalysis = analyses[0];
    const latestJob = userJobs[0];
    const ctx = resolveDeepLinkContext();
    const cfg = resolveUnifiedGasConfig();
    const summaryText = latestAnalysis
      ? `${latestAnalysis.title}: ${latestAnalysis.inputSummary}`
      : latestJob
        ? `${latestJob.title}${latestJob.userQuestion ? ` — ${latestJob.userQuestion}` : ''}`
        : `Diagnostic sync from FIELD_DIAG (${activeNav})`;

    broadcastDiagnosticToStaff({
      sourceApp: 'FIELD_DIAG',
      jobId: ctx.jobId || 'STANDALONE',
      assetId: ctx.assetId || 'UNASSIGNED',
      summary: summaryText,
    });

    if (!cfg.gasUrl || !cfg.apiKey) {
      notify('ยังไม่ได้ตั้งค่า Unified Sheet — กรุณากดปุ่มส่งผลตรวจมุมขวาล่างเพื่อระบุ GAS URL และ API Key', 'error');
      return;
    }

    setIsUnifiedSyncing(true);
    try {
      const result = await pushToUnifiedSheet(cfg.gasUrl, cfg.apiKey, {
        tenantId: cfg.tenantId,
        siteCode: cfg.siteCode,
        sourceApp: 'FIELD_DIAG',
        eventType: 'DIAG_RESULT',
        jobId: ctx.jobId || 'STANDALONE',
        assetId: ctx.assetId || 'UNASSIGNED',
        eventId: `field_diag_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        record: {
          summary: summaryText,
          analysis_id: latestAnalysis?.analysisId || latestJob?.jobId || '',
          mode: latestAnalysis?.mode || 'image',
          category: latestAnalysis?.category || latestJob?.discipline || '',
          title: latestAnalysis?.title || latestJob?.title || 'Field Diagnosis',
          input_summary: latestAnalysis?.inputSummary || latestJob?.userQuestion || '',
          result: latestAnalysis?.resultPayload || latestJob?.resultPayload || {},
          active_nav: activeNav,
          industry_context: industryContext,
        },
      });
      if (!result.ok || result.skipped) {
        notify('ยังไม่ได้ตั้งค่า Unified Sheet (GAS URL / API Key)', 'error');
        return;
      }
      notify('ส่งผลตรวจเข้าใบงานกลางสำเร็จ');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ส่งผลตรวจเข้าใบงานกลางไม่สำเร็จ', 'error');
    } finally {
      setIsUnifiedSyncing(false);
    }
  }, [activeNav, analyses, userJobs, industryContext, notify]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <p className="text-sm text-slate-600">กำลังตรวจสอบสถานะการยืนยันตัวตน...</p>
      </div>
    );
  }

  // Unauthenticated flows: LoginScreen
  if (!profile || !uid || (!user && !localMode)) {
    return (
      <>
        <LoginScreen adminGateNotice={activeNav === 'admin'} />
        <PWAInstallBanner />
      </>
    );
  }

  const visibleNavItems = isStrictAdmin ? [...NAV_ITEMS, ADMIN_NAV_ITEM] : NAV_ITEMS;
  const currentNavObj = visibleNavItems.find((n) => n.id === activeNav) || visibleNavItems[1];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      {/* Gemini-Style Slide-Over Technician Sidebar (History OCR Search + 5 Branches + Special Tools + Admin Blocks) */}
      <TechnicianSidebar
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        activeNav={activeNav}
        activeDiscipline={activeFieldDiscipline}
        visionHubConfig={visionHubConfig}
        userJobs={userJobs}
        loadingData={loadingData}
        isStrictAdmin={isStrictAdmin}
        displayName={memoryProfile?.displayName || profile.displayName}
        jobTitle={memoryProfile?.jobTitle || profile.role}
        industryType={industryContext.industryType}
        templateId={industryContext.templateId}
        isStandalone={standaloneMode}
        onStartNewCase={handleStartNewCase}
        onSelectDiscipline={handleSelectSidebarDiscipline}
        onSelectIndustry={handleSelectIndustry}
        onSelectHistoryJob={handleSelectHistoryJob}
        onOpenInternalTool={handleOpenInternalTool}
        onOpenAdminBlocks={handleOpenAdminVisionBlocks}
        onOpenAdminProducts={handleOpenAdminProducts}
        onNavigate={handleNavigate}
        onLogout={() => void handleLogout()}
      />

      {/* Clean Gemini-Style Top Header Bar */}
      <header className="no-print sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-4">
        {/* Left: Hamburger Menu + Brand Wordmark */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="เปิดเมนูประวัติงานและ 5 สาขา"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => handleNavigate('image-analysis')}
            className="flex items-center gap-2 text-left min-w-0 py-1 rounded-lg hover:opacity-80 transition-opacity"
          >
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              EngHelper
            </span>
            {activeNav !== 'image-analysis' && (
              <span className="hidden sm:inline text-xs text-slate-500 truncate">
                / {currentNavObj.label}
              </span>
            )}
          </button>
        </div>

      </header>

      {/* Global Toast Feedback */}
      {toast && (
        <div className="no-print fixed top-16 right-4 z-50 max-w-sm">
          <div
            className={`flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-md text-xs font-medium ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            )}
            <span>{toast.msg}</span>
          </div>
        </div>
      )}

      <main
        className={`flex-1 w-full mx-auto ${
          activeNav === 'image-analysis'
            ? 'px-3 sm:px-6 pt-3 sm:pt-4 max-w-5xl'
            : 'p-4 sm:p-6 lg:p-8 max-w-[1360px]'
        }`}
      >
        <div className="no-print mb-4 flex justify-end">
          <button
            type="button"
            onClick={() => void handleUnifiedSync()}
            disabled={isUnifiedSyncing}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
          >
            ส่งผลตรวจเข้าใบงานกลาง (Sync to Staff OS)
          </button>
        </div>
        {activeNav === 'dashboard' && (
          <DashboardView
            onNavigate={handleNavigate}
            verifiedKnowledge={verifiedKnowledge}
            userJobs={userJobs}
            memoryProfile={memoryProfile}
            knowledgeDocs={knowledgeDocs}
            products={products}
            reports={reports}
            diagrams={diagrams}
            analyses={analyses}
            health={health}
            loadingData={loadingData}
          />
        )}

        <Suspense
          fallback={
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
              กำลังเปิดโมดูลเครื่องมือ...
            </div>
          }
        >
          {activeNav === 'engineering-ai' && (
            <EngineeringAIView
              uid={uid}
              verifierName={memoryProfile?.displayName || profile.displayName}
              isAdmin={isStrictAdmin}
              userMemory={memoryProfile}
              verifiedKnowledge={verifiedKnowledge}
              knowledgeDocs={knowledgeDocs}
              analyses={analyses}
              industryContext={industryContext}
              onAnalysisSaved={() => void refreshAllData()}
              onVerifiedSaved={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'verified-knowledge' && (
            <VerifiedKnowledgeView
              uid={uid}
              verifierName={memoryProfile?.displayName || profile.displayName}
              isAdmin={isStrictAdmin}
              entries={verifiedKnowledge}
              loading={loadingData}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'knowledge-base' && (
            <KnowledgeBaseView
              uid={uid}
              docs={knowledgeDocs}
              loading={loadingData}
              industryContext={industryContext}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'image-analysis' && (
            <ImageAnalysisView
              uid={uid}
              verifierName={memoryProfile?.displayName || profile.displayName}
              isAdmin={isStrictAdmin}
              initialDiscipline={
                activeFieldDiscipline === 'AUTO' ? undefined : activeFieldDiscipline
              }
              selectedHistoryJob={selectedHistoryJob}
              resetSignal={caseResetSignal}
              visionHubConfig={visionHubConfig}
              userMemory={memoryProfile}
              verifiedKnowledge={verifiedKnowledge}
              knowledgeDocs={knowledgeDocs}
              userJobs={userJobs}
              onDisciplineSync={setActiveFieldDiscipline}
              onAnalysisSaved={() => void refreshAllData()}
              onVerifiedSaved={() => void refreshAllData()}
              onJobsChanged={() => void refreshAllData()}
              onOpenDiagramEditor={(draft) => {
                setDiagramDraft(draft);
                handleNavigate('diagram-generator');
              }}
              onSearchInShop={(keyword) => {
                void window.open(
                  buildSparePartStoreUrl(keyword),
                  '_blank',
                  'noopener,noreferrer'
                );
              }}
              onCreateReport={(draft) => {
                setReportDraft(draft);
                handleNavigate('maintenance-reports');
              }}
              onOpenInternalTool={handleOpenInternalTool}
              onOpenAdminBlocks={handleOpenAdminVisionBlocks}
              onNotify={notify}
            />
          )}

          {activeNav === 'technical-diagnosis' && (
            <TechnicalDiagnosisView
              uid={uid}
              userMemory={memoryProfile}
              verifiedKnowledge={verifiedKnowledge}
              knowledgeDocs={knowledgeDocs}
              industryContext={industryContext}
              onAnalysisSaved={() => void refreshAllData()}
              onCreateReportFromDiagnosis={(draft) => {
                setReportDraft(draft);
                handleNavigate('maintenance-reports');
              }}
              onNotify={notify}
            />
          )}

          {activeNav === 'calculator' && <CalculatorView />}

          {activeNav === 'diagram-generator' && (
            <DiagramGeneratorView
              uid={uid}
              savedDiagrams={diagrams}
              initialDraft={diagramDraft}
              onClearDraft={() => setDiagramDraft(null)}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'spare-parts' && (
            <SparePartsView
              uid={uid}
              isAdmin={isStrictAdmin}
              products={products}
              loading={loadingData}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'maintenance-reports' && (
            <MaintenanceReportsView
              uid={uid}
              technicianDefault={memoryProfile?.displayName || profile.displayName}
              isAdmin={isAdmin}
              reports={reports}
              loading={loadingData}
              initialDraft={reportDraft}
              onClearDraft={() => setReportDraft(null)}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsView
              profile={profile}
              memoryProfile={memoryProfile}
              userJobs={userJobs}
              isAdmin={isStrictAdmin}
              health={health}
              onProfileUpdated={refreshProfile}
              onSaveMemoryProfile={updateMemoryProfile}
              onOpenFieldJobs={() => handleNavigate('image-analysis')}
              onNotify={notify}
            />
          )}

          {activeNav === 'admin' && (
            <AdminConsoleView
              uid={uid}
              adminEmail={ADMIN_EMAIL}
              verifierName={memoryProfile?.displayName || profile.displayName}
              isStrictAdmin={isStrictAdmin}
              products={products}
              verifiedKnowledge={verifiedKnowledge}
              adSettings={adSettings}
              visionHubConfig={visionHubConfig}
              initialTab={adminInitialTab}
              onRefresh={() => void refreshAllData()}
              onRedirectHome={() => handleNavigate('image-analysis')}
              onNotify={notify}
            />
          )}
        </Suspense>
      </main>

      {/* Mobile PWA Install Banner (auto-hidden when standalone or dismissed) */}
      <PWAInstallBanner />
      <UnifiedSyncFloatingButton sourceApp="FIELD_DIAG" />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PWAInstallProvider>
        <AuthProvider>
          <EngineeringWorkspace />
          <OfflineIndicator />
        </AuthProvider>
      </PWAInstallProvider>
    </ErrorBoundary>
  );
}
