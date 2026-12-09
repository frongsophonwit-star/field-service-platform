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
  ShoppingBag,
  Store,
  FileSpreadsheet,
  Settings,
  Menu,
  Wrench,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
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
  subscribePublicActiveProducts,
  subscribeWorkspaceProducts,
  subscribeAdSettings,
  subscribeVisionHubConfig,
  listMaintenanceReports,
  listDiagrams,
  listAnalysisHistory,
} from './services/firestoreService';
import { loadVisionHubCache, saveVisionHubCache } from './utils/fieldDraftQueue';
import { apiClient, type SystemHealthResponse } from './services/apiClient';
import { TechnicianSidebar } from './components/TechnicianSidebar';
import type { InternalToolTarget } from './components/SpecialToolSlotCard';
import type { AdminTab } from './components/AdminConsoleView';
import type {
  AdBannerSettings,
  AnalysisRecord,
  DiagramType,
  EngineeringDiagram,
  EngineeringDiscipline,
  KnowledgeDoc,
  MaintenanceReport,
  NavSection,
  ProductCatalogItem,
  UserJobRecord,
  VerifiedKnowledgeEntry,
  VisionHubConfig,
} from './types/engineering';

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
const ShopPageView = lazy(() =>
  import('./components/ShopPageView').then((m) => ({ default: m.ShopPageView }))
);
const MarketplaceView = lazy(() =>
  import('./components/MarketplaceView').then((m) => ({ default: m.MarketplaceView }))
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
  { id: 'shop', label: 'หน้าร้านอะไหล่ /shop', enLabel: 'Shop', icon: ShoppingBag },
  { id: 'engineering-ai', label: 'ผู้ช่วยวิศวกรรม AI', enLabel: 'Engineering AI', icon: Cpu },
  { id: 'technical-diagnosis', label: 'วิเคราะห์อาการเสีย', enLabel: 'Diagnosis RCA', icon: Stethoscope },
  { id: 'knowledge-base', label: 'คู่มือเอกสาร RAG', enLabel: 'Manuals RAG', icon: BookOpen },
  { id: 'calculator', label: 'คำนวณวิศวกรรม', enLabel: 'Calculator', icon: Calculator },
  { id: 'diagram-generator', label: 'สร้างไดอะแกรม', enLabel: 'Diagram Studio', icon: GitBranch },
  { id: 'spare-parts', label: 'ตรวจรุ่นอะไหล่', enLabel: 'Spare Parts', icon: PackageSearch },
  { id: 'marketplace', label: 'สถานะ Marketplace API', enLabel: 'Marketplace API', icon: Store },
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
  if (path === '/shop') return 'shop';
  if (path === '/admin') return 'admin';
  return 'image-analysis';
}

function getInitialShopQueryFromLocation(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('q') || '').trim();
  } catch {
    return '';
  }
}

function LoginScreen({
  onOpenPublicShop,
  adminGateNotice = false,
}: {
  onOpenPublicShop: () => void;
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
                  ไดอะแกรม คำนวณวิศวกรรม &amp; ตรวจรุ่นอะไหล่ /shop
                </p>
                <p className="text-xs text-slate-400 mt-0.5">
                  สร้างผังวงจร Mermaid ซูมดูชัด คำนวณไฟฟ้า/HVAC และเทียบอะไหล่ Shopee / Lazada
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

            <button
              type="button"
              onClick={onOpenPublicShop}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4 text-slate-600" />
              <span>เข้าดูหน้าร้านอะไหล่ /shop โดยไม่ต้องล็อกอิน</span>
            </button>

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
    isAdmin,
    isStrictAdmin,
    signInWithGoogle,
    logout,
    refreshProfile,
    updateMemoryProfile,
  } = useAuth();

  const [activeNav, setActiveNav] = useState<NavSection>(getInitialNavFromLocation);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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

  const [shopSearchDraft, setShopSearchDraft] = useState<{
    query: string;
    discipline: EngineeringDiscipline | 'ALL';
  }>(() => ({
    query: getInitialShopQueryFromLocation(),
    discipline: 'ALL',
  }));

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

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  // Sync browser URL with /shop and /admin routes (pushState & back/forward popstate)
  const syncUrlForNav = useCallback((next: NavSection, shopQuery?: string) => {
    if (typeof window === 'undefined') return;
    try {
      const targetPath =
        next === 'shop'
          ? shopQuery
            ? `/shop?q=${encodeURIComponent(shopQuery)}`
            : '/shop'
          : next === 'admin'
            ? '/admin'
            : '/';
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull !== targetPath) {
        window.history.pushState({ nav: next }, '', targetPath);
      }
    } catch {
      // ignore restricted history environments
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const nav = getInitialNavFromLocation();
      setActiveNav(nav);
      if (nav === 'shop') {
        const q = getInitialShopQueryFromLocation();
        if (q) setShopSearchDraft({ query: q, discipline: 'ALL' });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleNavigate = useCallback(
    (next: NavSection, options?: { shopQuery?: string; shopDiscipline?: EngineeringDiscipline }) => {
      if (next === 'shop' && (options?.shopQuery || options?.shopDiscipline)) {
        setShopSearchDraft({
          query: options.shopQuery || '',
          discipline: options.shopDiscipline || 'ALL',
        });
      }
      setActiveNav(next);
      setMobileMenuOpen(false);
      syncUrlForNav(next, options?.shopQuery);
    },
    [syncUrlForNav]
  );

  // Load server health even on public /shop view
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

  const uid = user?.uid;

  const refreshAllData = useCallback(async () => {
    if (!uid) return;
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
  }, [uid, isAdmin, notify]);

  useEffect(() => {
    if (authReady && uid) {
      void refreshAllData();
    }
  }, [authReady, uid, refreshAllData]);

  // Real-time Firestore listener for products:
  // - Authenticated: all workspace products (supports /shop and /admin)
  // - Public / Guest: active storefront products only (supports Landing promoted items & public /shop)
  useEffect(() => {
    if (!authReady) return;
    if (uid) {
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
    }

    const unsubscribePublic = subscribePublicActiveProducts(
      (liveItems) => {
        setProducts(liveItems);
      },
      () => {
        // Non-blocking fallback when unauthenticated read is unavailable
        setProducts([]);
      }
    );
    return () => {
      unsubscribePublic();
    };
  }, [authReady, uid, notify]);

  // Real-time Firestore listener for /shop Ad Banner Slot settings (site_settings/ads)
  useEffect(() => {
    if (!authReady) {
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
  }, [authReady, uid]);

  // Real-time Firestore listener for Admin Editable Vision Hub blocks & 5-branch Special Tools (site_settings/vision_hub)
  // Also caches locally so technicians in basements/weak-signal zones always retain safety warnings & questions offline.
  useEffect(() => {
    if (!authReady) {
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
  }, [authReady, uid]);

  const handleOpenInternalTool = useCallback(
    (target: InternalToolTarget, query?: string) => {
      if (target === 'shop') {
        handleNavigate('shop', { shopQuery: query || '' });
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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <p className="text-sm text-slate-600">กำลังตรวจสอบสถานะการยืนยันตัวตน...</p>
      </div>
    );
  }

  // Unauthenticated flows: Public /shop or LoginScreen
  if (!user || !profile) {
    if (activeNav === 'shop') {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
          <header className="sticky top-0 z-20 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => handleNavigate('dashboard')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 min-h-[40px]"
              >
                <ArrowLeft className="w-4 h-4" />
                กลับหน้าเข้าสู่ระบบ
              </button>
              <span className="text-slate-300">|</span>
              <span className="text-sm font-semibold text-slate-900 truncate">EngHelper /shop</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="header" />
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="px-3.5 py-1.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap min-h-[38px]"
              >
                เข้าสู่ระบบด้วย Google
              </button>
            </div>
          </header>
          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
            <Suspense
              fallback={
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
                  กำลังเปิดหน้าร้านอะไหล่ /shop...
                </div>
              }
            >
              <ShopPageView
                uid={null}
                isStrictAdmin={false}
                products={products}
                loading={false}
                health={health}
                adSettings={adSettings}
                initialQuery={shopSearchDraft.query}
                initialDiscipline={shopSearchDraft.discipline}
                onClearInitialFilter={() => setShopSearchDraft({ query: '', discipline: 'ALL' })}
                onSignInRequested={() => void signInWithGoogle()}
              />
            </Suspense>
          </main>
          <PWAInstallBanner />
        </div>
      );
    }

    return (
      <>
        <LoginScreen
          adminGateNotice={activeNav === 'admin'}
          onOpenPublicShop={() => handleNavigate('shop')}
        />
        <PWAInstallBanner />
      </>
    );
  }

  const visibleNavItems = isStrictAdmin ? [...NAV_ITEMS, ADMIN_NAV_ITEM] : NAV_ITEMS;
  const currentNavObj = visibleNavItems.find((n) => n.id === activeNav) || visibleNavItems[1];
  const activeProductCount = products.filter((p) => p.isActive).length;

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
        onStartNewCase={handleStartNewCase}
        onSelectDiscipline={handleSelectSidebarDiscipline}
        onSelectHistoryJob={handleSelectHistoryJob}
        onOpenInternalTool={handleOpenInternalTool}
        onOpenAdminBlocks={handleOpenAdminVisionBlocks}
        onOpenAdminProducts={handleOpenAdminProducts}
        onNavigate={handleNavigate}
        onLogout={() => void handleLogout()}
      />

      {/* Clean Gemini-Style Top Header Bar (Left: ☰ + EngHelper | Right: Compact Pill Tab "สินค้า / อะไหล่") */}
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

        {/* Right: Compact Pill Tab "สินค้า / อะไหล่" (Zero clutter, zero ads in AI workspace) */}
        <div className="flex items-center gap-2 shrink-0">
          {activeNav === 'shop' ? (
            <button
              type="button"
              onClick={() => handleNavigate('image-analysis')}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full bg-slate-900 hover:bg-slate-800 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              กลับหน้าวิเคราะห์ภาพ
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigate('shop')}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-full border border-slate-300 bg-white hover:bg-slate-900 hover:text-white hover:border-slate-900 text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>สินค้า / อะไหล่</span>
              {activeProductCount > 0 && (
                <span className="text-[11px] font-mono tabular-nums opacity-70">
                  ({activeProductCount})
                </span>
              )}
            </button>
          )}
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
              uid={user.uid}
              verifierName={memoryProfile?.displayName || profile.displayName}
              isAdmin={isStrictAdmin}
              userMemory={memoryProfile}
              verifiedKnowledge={verifiedKnowledge}
              knowledgeDocs={knowledgeDocs}
              analyses={analyses}
              onAnalysisSaved={() => void refreshAllData()}
              onVerifiedSaved={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'verified-knowledge' && (
            <VerifiedKnowledgeView
              uid={user.uid}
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
              uid={user.uid}
              docs={knowledgeDocs}
              loading={loadingData}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'image-analysis' && (
            <ImageAnalysisView
              uid={user.uid}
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
              onSearchInShop={(keyword, discipline) => {
                handleNavigate('shop', { shopQuery: keyword, shopDiscipline: discipline });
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
              uid={user.uid}
              userMemory={memoryProfile}
              verifiedKnowledge={verifiedKnowledge}
              knowledgeDocs={knowledgeDocs}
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
              uid={user.uid}
              savedDiagrams={diagrams}
              initialDraft={diagramDraft}
              onClearDraft={() => setDiagramDraft(null)}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'spare-parts' && (
            <SparePartsView
              uid={user.uid}
              isAdmin={isStrictAdmin}
              products={products}
              loading={loadingData}
              onRefresh={() => void refreshAllData()}
              onNotify={notify}
            />
          )}

          {activeNav === 'shop' && (
            <ShopPageView
              uid={user.uid}
              isStrictAdmin={isStrictAdmin}
              products={products}
              loading={loadingData}
              health={health}
              adSettings={adSettings}
              initialQuery={shopSearchDraft.query}
              initialDiscipline={shopSearchDraft.discipline}
              onClearInitialFilter={() => setShopSearchDraft({ query: '', discipline: 'ALL' })}
              onOpenAdminProducts={handleOpenAdminProducts}
              onNotify={notify}
            />
          )}

          {activeNav === 'marketplace' && (
            <MarketplaceView
              products={products}
              onGoToSpareParts={() => handleNavigate('shop')}
            />
          )}

          {activeNav === 'maintenance-reports' && (
            <MaintenanceReportsView
              uid={user.uid}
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
              uid={user.uid}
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
