import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Database,
  Globe,
  Lock,
  PackageSearch,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Wrench,
  X,
} from 'lucide-react';
import { GalaxyStaffLiveDemo } from './GalaxyStaffLiveDemo';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  buildShareableDemoUrl,
  computeGarageJobTotal,
  createInitialSandboxSheets,
  DEMO_DOMAIN_CATALOG,
  DemoSystemSlug,
  EcuBikeProfile,
  GarageJobItem,
  getDemoConfigBySlug,
  INITIAL_ECU_BIKES,
  INITIAL_GARAGE_JOBS,
  SandboxSheetRecord,
  sortSandboxSheets,
} from '../utils/demoDomainsLogic';
import { buildPromptPayPayload } from '../utils/promptPay';
import { QrCodeSvg } from './QrCodeSvg';
import { PublicCategoryId } from './CategoryShortcutCards';
import {
  AddonSourceModule,
  AddonSyncPayload,
  DeepLinkLaunchContext,
} from '../types/addonBridge';
import {
  createFieldDiagPayload,
  createObd2Payload,
  enqueueStandaloneAddonPayload,
  serializeAddonPayload,
} from '../utils/addonBridge';
import { DEFAULT_STAFF_TENANT_ID } from '../utils/staffLiveDemoLogic';
import { FIELD_DIAGNOSTIC_SAMPLE_CASES } from '../data/solutionPackagesData';

interface SystemDemoPlaygroundModalProps {
  activeSlug: DemoSystemSlug;
  lang: PortfolioLang;
  promptPayId?: string;
  onChangeSlug: (slug: DemoSystemSlug) => void;
  onClose: () => void;
  onSelectCategory: (category: PublicCategoryId) => void;
  onOpenRealCustomerPortal: () => void;
}

// ============================================================================
// SYS-01: All-in-One Technical & Commerce Hub (web--main) Interactive Sandbox
// ============================================================================
interface DemoStoreProduct {
  id: string;
  sku: string;
  name: string;
  category: string;
  priceThb: number;
  status: 'AVAILABLE' | 'LOCKED' | 'PENDING_REVIEW' | 'PAID';
  buyerName?: string;
  trackingNo?: string;
}

const INITIAL_DEMO_STORE_PRODUCTS: DemoStoreProduct[] = [
  {
    id: 'demo-prd-1',
    sku: 'FLUKE-107',
    name: 'เธ”เธดเธเธดเธ—เธฑเธฅเธกเธฑเธฅเธ•เธดเธกเธดเน€เธ•เธญเธฃเน Fluke 107 (เธกเธทเธญเธชเธญเธเธชเธ เธฒเธ 95%)',
    category: 'เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธงเธฑเธ”เนเธเธเนเธฒ',
    priceThb: 2890,
    status: 'AVAILABLE',
  },
  {
    id: 'demo-prd-2',
    sku: 'RCBO-32A',
    name: 'เน€เธเธฃเธเน€เธเธญเธฃเนเธเธฑเธเธ”เธนเธ” Schneider RCBO 32A (เธเธญเธเนเธซเธกเนเน€เธซเธฅเธทเธญเนเธเธฃเน€เธเธเธ•เน)',
    category: 'เธญเธฐเนเธซเธฅเนเธ•เธนเนเนเธ',
    priceThb: 790,
    status: 'AVAILABLE',
  },
  {
    id: 'demo-prd-3',
    sku: 'CAP-35UF',
    name: 'เนเธเธเธฃเธฑเธเนเธญเธฃเนเนเธ—เน 35uF 450V (เนเธเนเธเธเธนเน 2 เธ•เธฑเธง)',
    category: 'เธญเธฐเนเธซเธฅเนเนเธญเธฃเน',
    priceThb: 380,
    status: 'AVAILABLE',
  },
];

function WebMainCommerceDemo({
  promptPayId,
  onSelectCategory,
  onClose,
}: {
  promptPayId: string;
  onSelectCategory: (category: PublicCategoryId) => void;
  onClose: () => void;
}) {
  const [products, setProducts] = useState<DemoStoreProduct[]>(INITIAL_DEMO_STORE_PRODUCTS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [buyerInput, setBuyerInput] = useState('เธเธธเธ“เธชเธกเธเธฒเธข เธ—เธ”เธชเธญเธเธฃเธฐเธเธ');
  const [activityLog, setActivityLog] = useState<string[]>([
    'เธเธฃเนเธญเธกเธ—เธ”เธชเธญเธเธเธฒเธฃเธฅเนเธญเธเธชเธ•เนเธญเธ PromptPay QR เนเธฅเธฐเธเธฒเธฃเธญเธเธธเธกเธฑเธ•เธดเธขเธญเธ”เธเธฒเธเธเธฑเนเธเน€เธเนเธฒเธเธญเธเธฃเนเธฒเธ',
  ]);

  const selectedProduct = products.find((p) => p.id === selectedId) ?? null;
  const totalRevenue = products
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + p.priceThb, 0);
  const lockedCount = products.filter(
    (p) => p.status === 'LOCKED' || p.status === 'PENDING_REVIEW'
  ).length;

  const qrPayload = useMemo(() => {
    if (!selectedProduct) return '';
    return buildPromptPayPayload(promptPayId, selectedProduct.priceThb) ?? '';
  }, [promptPayId, selectedProduct]);

  const handleLockAndGenerateQr = (id: string) => {
    const target = products.find((p) => p.id === id);
    if (!target || target.status !== 'AVAILABLE') return;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === id
          ? { ...p, status: 'LOCKED', buyerName: buyerInput.trim() || 'เธฅเธนเธเธเนเธฒเธ—เธ”เธชเธญเธ' }
          : p
      )
    );
    setSelectedId(id);
    setActivityLog((prev) => [
      `เธฅเนเธญเธเธชเธ•เนเธญเธ ${target.sku} (${target.priceThb.toLocaleString('th-TH')} เธเธฒเธ—) เนเธฅเธฐเธชเธฃเนเธฒเธ PromptPay QR เนเธฅเนเธง`,
      ...prev,
    ]);
  };

  const handleAttachSlip = (id: string) => {
    const target = products.find((p) => p.id === id);
    if (!target) return;
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'PENDING_REVIEW' } : p))
    );
    setActivityLog((prev) => [
      `เธฅเธนเธเธเนเธฒเนเธเธเธชเธฅเธดเธเธชเธณเธซเธฃเธฑเธ ${target.sku} โ€” เธชเธ–เธฒเธเธฐเน€เธเธฅเธตเนเธขเธเน€เธเนเธ "เธฃเธญเธ•เธฃเธงเธเธชเธญเธเธขเธญเธ”" เธญเธฑเธ•เนเธเธกเธฑเธ•เธด`,
      ...prev,
    ]);
  };

  const handleOwnerApprove = (id: string) => {
    const target = products.find((p) => p.id === id);
    if (!target) return;
    const track = `TH0149${Math.floor(100000 + Math.random() * 899999)}A`;
    setProducts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'PAID', trackingNo: track } : p))
    );
    setActivityLog((prev) => [
      `เน€เธเนเธฒเธเธญเธเธฃเนเธฒเธเธญเธเธธเธกเธฑเธ•เธดเธขเธญเธ” ${target.sku} เน€เธฃเธตเธขเธเธฃเนเธญเธข ยท เธญเธญเธเน€เธฅเธเธเธฑเธชเธ”เธธ ${track}`,
      ...prev,
    ]);
  };

  const handleResetDemo = () => {
    setProducts(INITIAL_DEMO_STORE_PRODUCTS);
    setSelectedId(null);
    setActivityLog(['เธฃเธตเน€เธเนเธ•เธเนเธญเธกเธนเธฅเธเธณเธฅเธญเธเธซเธเนเธฒเธฃเนเธฒเธเธเธฅเธฑเธเธชเธนเนเธเนเธฒเน€เธฃเธดเนเธกเธ•เนเธเนเธฅเนเธง']);
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
          <p className="text-xs text-slate-500">เธชเธดเธเธเนเธฒเธเธฃเนเธญเธกเธเธฒเธข</p>
          <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {products.filter((p) => p.status === 'AVAILABLE').length} / {products.length}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200">
          <p className="text-xs text-amber-800">เธ•เธดเธ”เธเธญเธ / เธฃเธญเธ•เธฃเธงเธเธชเธฅเธดเธ</p>
          <p className="font-mono text-xl font-bold text-amber-900 tabular-nums mt-0.5">
            {lockedCount} เธฃเธฒเธขเธเธฒเธฃ
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200">
          <p className="text-xs text-emerald-800">เธขเธญเธ”เธเธฒเธขเธญเธเธธเธกเธฑเธ•เธดเนเธฅเนเธง</p>
          <p className="font-mono text-xl font-bold text-emerald-900 tabular-nums mt-0.5">
            เธฟ{totalRevenue.toLocaleString('th-TH')}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-white border border-slate-200 flex flex-col justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectCategory('store');
            }}
            className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap"
          >
            <span>เนเธเธซเธเนเธฒเธฃเนเธฒเธเนเธเนเธเธฒเธเธเธฃเธดเธ</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-slate-500 hover:text-navy-900"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>เธฃเธตเน€เธเนเธ•เน€เธ”เนเธก</span>
          </button>
        </div>
      </div>

      {/* Main split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product List */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-navy-900">
              1. เธ—เธ”เธฅเธญเธเธเธ”เธชเธฑเนเธเธชเธดเธเธเนเธฒ (เธฅเนเธญเธเธชเธ•เนเธญเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธเนเธญเธเธเธฑเธเธชเธฑเนเธเธเนเธญเธ)
            </h3>
            <input
              type="text"
              value={buyerInput}
              onChange={(e) => setBuyerInput(e.target.value)}
              aria-label="เธเธทเนเธญเธเธนเนเธเธทเนเธญเธเธณเธฅเธญเธ"
              placeholder="เธเธทเนเธญเธเธนเนเธชเธฑเนเธเธเธทเนเธญเธเธณเธฅเธญเธ"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-48"
            />
          </div>

          <div className="space-y-2.5">
            {products.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-xl border transition-colors ${
                  selectedId === item.id
                    ? 'border-navy-900 bg-slate-50/70'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{item.sku}</span>
                      <span aria-hidden="true">ยท</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">ยท</span>
                      <span
                        className={
                          item.status === 'AVAILABLE'
                            ? 'text-emerald-700 font-semibold'
                            : item.status === 'PAID'
                              ? 'text-blue-800 font-semibold'
                              : 'text-amber-700 font-semibold'
                        }
                      >
                        {item.status === 'AVAILABLE'
                          ? 'เธเธฃเนเธญเธกเธเธฒเธข'
                          : item.status === 'LOCKED'
                            ? 'เธฅเนเธญเธเธชเธ•เนเธญเธเนเธฅเนเธง (เธฃเธญเนเธญเธ)'
                            : item.status === 'PENDING_REVIEW'
                              ? 'เธฃเธญเธ•เธฃเธงเธเธชเธญเธเธขเธญเธ”'
                              : `เธเธฒเธขเนเธฅเนเธง ยท ${item.trackingNo}`}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-navy-900">{item.name}</p>
                    <p className="font-mono text-sm font-bold text-blue-800 tabular-nums">
                      เธฟ{item.priceThb.toLocaleString('th-TH')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'AVAILABLE' ? (
                      <button
                        type="button"
                        onClick={() => handleLockAndGenerateQr(item.id)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                      >
                        เธเธญเธ &amp; เธชเธฃเนเธฒเธ QR
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className="px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        เน€เธเธดเธ”เธซเธเนเธฒเธเธฑเธ”เธเธฒเธฃ
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: QR PromptPay & Owner Approval Flow */}
        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
          <h3 className="text-sm font-bold text-navy-900">
            2. เธซเธเนเธฒเธ•เนเธฒเธเธเธณเธฃเธฐเน€เธเธดเธ QR &amp; เธญเธเธธเธกเธฑเธ•เธดเธขเธญเธ”เธซเธฅเธฑเธเธเนเธฒเธ
          </h3>

          {!selectedProduct ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <ShoppingBag className="w-7 h-7 mx-auto text-slate-400" aria-hidden="true" />
              <p>เธเธ”เธเธธเนเธก &ldquo;เธเธญเธ &amp; เธชเธฃเนเธฒเธ QR&rdquo; เธเธฒเธเธฃเธฒเธขเธเธฒเธฃเธ”เนเธฒเธเธเนเธฒเธขเน€เธเธทเนเธญเธ—เธ”เธชเธญเธเธฃเธฐเธเธเธเธณเธฃเธฐเน€เธเธดเธ</p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                <p className="font-semibold text-navy-900">{selectedProduct.name}</p>
                <p className="text-slate-600">เธเธนเนเธชเธฑเนเธเธเธทเนเธญ: {selectedProduct.buyerName}</p>
                <p className="font-mono font-bold text-blue-800 tabular-nums">
                  เธขเธญเธ”เนเธญเธเธชเธธเธ—เธเธด: เธฟ{selectedProduct.priceThb.toLocaleString('th-TH')}
                </p>
              </div>

              {selectedProduct.status !== 'PAID' && (
                <div className="flex flex-col items-center p-3 bg-white border border-slate-200 rounded-lg">
                  <QrCodeSvg
                    value={qrPayload}
                    size={136}
                    label={`PromptPay QR ${selectedProduct.priceThb} THB`}
                  />
                  <p className="text-[11px] font-mono text-slate-500 mt-2">
                    PromptPay ID: {promptPayId} ยท เธฅเนเธญเธเธขเธญเธ”เธ•เธฃเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-2">
                {selectedProduct.status === 'LOCKED' && (
                  <button
                    type="button"
                    onClick={() => handleAttachSlip(selectedProduct.id)}
                    className="w-full py-2.5 px-3 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
                  >
                    เธเธฑเนเธเธ—เธตเน 1 (เธเธฑเนเธเธฅเธนเธเธเนเธฒ): เธเธณเธฅเธญเธเนเธเธเธชเธฅเธดเธเนเธญเธเน€เธเธดเธ
                  </button>
                )}
                {selectedProduct.status === 'PENDING_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => handleOwnerApprove(selectedProduct.id)}
                    className="w-full py-2.5 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    เธเธฑเนเธเธ—เธตเน 2 (เธเธฑเนเธเน€เธเนเธฒเธเธญเธเธฃเนเธฒเธ): เธญเธเธธเธกเธฑเธ•เธดเธขเธญเธ” &amp; เธญเธญเธเน€เธฅเธเธเธฑเธชเธ”เธธ
                  </button>
                )}
                {selectedProduct.status === 'PAID' && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      เธเธดเธ”เธเธฒเธฃเธเธฒเธขเนเธฅเธฐเธญเธญเธเน€เธฅเธเธเธฑเธชเธ”เธธเนเธฅเนเธง
                    </p>
                    <p className="font-mono">เน€เธฅเธเธเธฑเธชเธ”เธธ: {selectedProduct.trackingNo}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500">เธเธฑเธเธ—เธถเธเธเธฒเธฃเธ—เธณเธเธฒเธเธฅเนเธฒเธชเธธเธ”</p>
            <ul className="space-y-1 text-xs text-slate-700 max-h-28 overflow-y-auto">
              {activityLog.slice(0, 4).map((line, i) => (
                <li key={i} className="leading-snug">
                  ยท {line}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// SYS-02 (Galaxy STAFF Live Demo) is implemented in ./GalaxyStaffLiveDemo.tsx


// ============================================================================
// SYS-03: MotoDiag ECU & Garage Suite Interactive Sandbox
// ============================================================================
function MotoDiagEcuDemo({
  promptPayId,
  linkedContext,
  onSyncPayloadToStaff,
  onClearLinkedContext,
}: {
  promptPayId: string;
  linkedContext?: DeepLinkLaunchContext | null;
  onSyncPayloadToStaff?: (payload: AddonSyncPayload) => void;
  onClearLinkedContext?: () => void;
}) {
  const [subTab, setSubTab] = useState<'ecu' | 'jobs' | 'receipt'>('ecu');
  const [bikes, setBikes] = useState<EcuBikeProfile[]>(INITIAL_ECU_BIKES);
  const [selectedBikeId, setSelectedBikeId] = useState<string>(INITIAL_ECU_BIKES[0].id);
  const [isScanning, setIsScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [bridgeMsg, setBridgeMsg] = useState<string | null>(null);
  const [scanSessionKey, setScanSessionKey] = useState<string>('scan-init-01');
  const [jobs, setJobs] = useState<GarageJobItem[]>(INITIAL_GARAGE_JOBS);
  const [plateSearch, setPlateSearch] = useState('');
  const [receiptJobId, setReceiptJobId] = useState<string>(INITIAL_GARAGE_JOBS[0].id);

  // Add new job quick form
  const [newPlate, setNewPlate] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newSymptom, setNewSymptom] = useState('');
  const [newPrice, setNewPrice] = useState('450');

  const activeBike = bikes.find((b) => b.id === selectedBikeId) ?? bikes[0];
  const activeReceiptJob = jobs.find((j) => j.id === receiptJobId) ?? jobs[0];

  const buildCurrentObd2Payload = () => {
    const isLinked = Boolean(linkedContext && linkedContext.mode === 'linked' && linkedContext.context.job_id);
    const tenantId = linkedContext?.context.tenant_id || DEFAULT_STAFF_TENANT_ID;
    const jobId = isLinked ? linkedContext!.context.job_id : null;
    const idempotencyKey = `idem:${tenantId}:${jobId || 'STANDALONE'}:obd2:${activeBike.id}-${scanSessionKey}`;

    return createObd2Payload({
      mode: isLinked ? 'linked' : 'standalone',
      idempotencyKey,
      context: {
        tenant_id: tenantId,
        job_id: jobId,
        work_category: linkedContext?.context.work_category || 'เธ•เธฃเธงเธเธงเธดเน€เธเธฃเธฒเธฐเธซเน OBD2 / ECU',
        asset_type: linkedContext?.context.asset_type || activeBike.model,
        initial_symptom:
          linkedContext?.context.initial_symptom ||
          activeBike.initialFaults.map((f) => `${f.dtc} ${f.titleTh}`).join(', ') ||
          'เธ•เธฃเธงเธเน€เธเนเธเธฃเธฐเธเธเธซเธฑเธงเธเธตเธ”เนเธฅเธฐเน€เธเธเน€เธเธญเธฃเน ECU',
        asset_label: `${activeBike.model} (${activeBike.plate})`,
      },
      result: {
        protocol: activeBike.protocol,
        vehicle_label: `${activeBike.model} ยท ${activeBike.plate}`,
        dtc_codes: activeBike.initialFaults.map((f) => ({
          code: f.dtc,
          mil_blink: f.milBlink,
          description: `${f.titleTh} โ€” ${f.causeTh}`,
          severity: f.severity,
        })),
        key_metrics: [
          {
            label: 'Battery',
            value: activeBike.batteryVoltage.toFixed(1),
            unit: 'V',
            status: activeBike.batteryVoltage < 12.2 ? 'WARNING' : 'NORMAL',
          },
          { label: 'Coolant', value: String(activeBike.coolantTempC), unit: 'ยฐC', status: 'NORMAL' },
          { label: 'Idle RPM', value: String(activeBike.idleRpm), unit: 'RPM', status: 'NORMAL' },
          { label: 'O2 Sensor', value: activeBike.o2Voltage.toFixed(2), unit: 'V', status: 'NORMAL' },
        ],
        inspection_notes:
          scanMsg || `เธ•เธฃเธงเธเธ”เนเธงเธขเนเธเธฃเนเธ•เธเธญเธฅ ${activeBike.protocol} เธเธ ${activeBike.initialFaults.length} เนเธเนเธ”`,
        recommended_parts: activeBike.initialFaults.map((f) => ({
          part_code: f.dtc,
          part_name: f.fixTh,
          quantity: 1,
          note: `เธเธฃเธฐเน€เธกเธดเธ เธฟ${f.estimatedThb.toLocaleString('th-TH')}`,
        })),
        recommended_checkpoints: [
          'เธ•เธฃเธงเธเธชเธญเธเนเธฃเธเธ”เธฑเธเนเธเธ•เน€เธ•เธญเธฃเธตเนเธเธ“เธฐเธชเธ•เธฒเธฃเนเธ—เนเธฅเธฐเธฃเธฐเธเธเธเธฒเธฃเนเธ',
          'เธ—เธ”เธชเธญเธเธงเธดเนเธเธเธฃเธดเธเธซเธฅเธฑเธเน€เธเธฅเธตเธขเธฃเนเนเธเนเธ” MIL เนเธฅเธฐเน€เธเนเธเธงเนเธฒเนเธเนเธ”เนเธกเนเธเธฅเธฑเธเธกเธฒเธเนเธณ',
        ],
      },
    });
  };

  const handleSendObd2BackToStaff = () => {
    const built = buildCurrentObd2Payload();
    if (!built.ok || !built.value) {
      setBridgeMsg(built.error || 'เธชเธฃเนเธฒเธเธเนเธญเธกเธนเธฅเธเธดเธเธเนเนเธกเนเธชเธณเน€เธฃเนเธ');
      return;
    }
    if (linkedContext?.context.job_id && onSyncPayloadToStaff) {
      onSyncPayloadToStaff(built.value);
      return;
    }
    const enq = enqueueStandaloneAddonPayload(built.value);
    if (enq.ok && enq.value) {
      setBridgeMsg(
        enq.value.duplicate
          ? 'เน€เธเธช Standalone เธเธตเนเธ–เธนเธเธเธฑเธเธ—เธถเธเนเธงเนเนเธเธเธดเธงเนเธฅเนเธง (Idempotency Check)'
          : `เธเธฑเธเธ—เธถเธเน€เธเธช Standalone เน€เธฃเธตเธขเธเธฃเนเธญเธข (event: ${built.value.meta.event_id.slice(0, 8)}) เธชเธฒเธกเธฒเธฃเธ–เธเธณเนเธเธเธนเธเนเธเธเธฒเธเนเธ staff-main เนเธ”เนเธ เธฒเธขเธซเธฅเธฑเธ`
      );
    }
  };

  const handleCopyObd2Json = async () => {
    const built = buildCurrentObd2Payload();
    if (!built.ok || !built.value) return;
    const serialized = serializeAddonPayload(built.value, true);
    if (!serialized.ok || !serialized.value) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(serialized.value);
      }
    } catch {
      // Ignore clipboard restriction
    }
    setBridgeMsg('เธเธฑเธ”เธฅเธญเธ Shared JSON Payload (v1.0) เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง');
  };

  const receiptTotal = activeReceiptJob ? computeGarageJobTotal(activeReceiptJob.items) : 0;
  const receiptQr = useMemo(
    () => (receiptTotal > 0 ? buildPromptPayPayload(promptPayId, receiptTotal) ?? '' : ''),
    [promptPayId, receiptTotal]
  );

  const handleRescanEcu = () => {
    setIsScanning(true);
    setScanMsg(null);
    setScanSessionKey(`scan-${Date.now().toString(36)}`);
    window.setTimeout(() => {
      setIsScanning(false);
      setScanMsg(
        activeBike.initialFaults.length > 0
          ? `เธชเนเธเธเน€เธชเธฃเนเธเธชเธดเนเธ (${activeBike.protocol}) ยท เธเธเนเธเนเธ”เธเธดเธ”เธเธเธ•เธด ${activeBike.initialFaults.length} เธฃเธฒเธขเธเธฒเธฃ`
          : `เธชเนเธเธเน€เธชเธฃเนเธเธชเธดเนเธ (${activeBike.protocol}) ยท เนเธกเนเธเธเนเธเนเธ”เธเธดเธ”เธเธเธ•เธด (ECU เธเธเธ•เธด)`
      );
    }, 450);
  };

  const handleClearEcuFaults = () => {
    setBikes((prev) =>
      prev.map((b) => (b.id === activeBike.id ? { ...b, initialFaults: [] } : b))
    );
    setScanMsg(`เน€เธเธฅเธตเธขเธฃเนเนเธเนเธ” ECU เนเธฅเธฐเธฃเธตเน€เธเนเธ•เนเธ MIL เธชเธณเธซเธฃเธฑเธ ${activeBike.model} เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`);
  };

  const handleSendFaultsToGarageJob = () => {
    if (activeBike.initialFaults.length === 0) return;
    const newJobId = `JOB-2569-${109 + jobs.length}`;
    const created: GarageJobItem = {
      id: newJobId,
      plate: activeBike.plate,
      bikeModel: activeBike.model,
      customerName: 'เธฅเธนเธเธเนเธฒเธซเธเนเธฒเธฃเนเธฒเธ (เธเธฒเธเธชเนเธเธ ECU)',
      customerPhone: '089-000-1234',
      symptom: activeBike.initialFaults.map((f) => `${f.dtc} ${f.titleTh}`).join(' / '),
      items: [
        { label: 'เธเนเธฒเธชเนเธเธเนเธเนเธ” ECU & เธฅเนเธฒเธเธเนเธฒ ECM', priceThb: 250 },
        ...activeBike.initialFaults.map((f) => ({
          label: `${f.dtc}: ${f.fixTh}`,
          priceThb: f.estimatedThb,
        })),
      ],
      status: 'CHECKING',
      createdAt: 'เน€เธกเธทเนเธญเธชเธฑเธเธเธฃเธนเน',
    };
    setJobs((prev) => [created, ...prev]);
    setReceiptJobId(newJobId);
    setSubTab('jobs');
  };

  const handleAddManualJob = (e: FormEvent) => {
    e.preventDefault();
    if (!newPlate.trim() || !newSymptom.trim()) return;
    const nextId = `JOB-2569-${109 + jobs.length}`;
    const price = Math.max(100, Number(newPrice) || 450);
    const created: GarageJobItem = {
      id: nextId,
      plate: newPlate.trim(),
      bikeModel: newModel.trim() || 'เธฃเธ–เธเธฑเธเธฃเธขเธฒเธเธขเธเธ•เนเธ—เธฑเนเธงเนเธ',
      customerName: 'เธฅเธนเธเธเนเธฒเธงเธญเธฅเนเธเธญเธดเธ',
      customerPhone: '08X-XXX-XXXX',
      symptom: newSymptom.trim(),
      items: [{ label: newSymptom.trim(), priceThb: price }],
      status: 'CHECKING',
      createdAt: 'เน€เธกเธทเนเธญเธชเธฑเธเธเธฃเธนเน',
    };
    setJobs((prev) => [created, ...prev]);
    setReceiptJobId(nextId);
    setNewPlate('');
    setNewModel('');
    setNewSymptom('');
  };

  const handleAdvanceJobStatus = (id: string) => {
    const order: GarageJobItem['status'][] = ['CHECKING', 'REPAIRING', 'READY', 'PAID'];
    setJobs((prev) =>
      prev.map((job) => {
        if (job.id !== id) return job;
        const idx = order.indexOf(job.status);
        const nextStatus = order[Math.min(order.length - 1, idx + 1)];
        return { ...job, status: nextStatus };
      })
    );
  };

  const filteredJobs = jobs.filter((j) => {
    const q = plateSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      j.plate.toLowerCase().includes(q) ||
      j.bikeModel.toLowerCase().includes(q) ||
      j.id.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      {/* Linked Job vs Standalone Mode Status Bar */}
      <div
        data-testid="obd2-bridge-status-bar"
        className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
      >
        <div className="space-y-0.5 min-w-0">
          {linkedContext?.mode === 'linked' && linkedContext.context.job_id ? (
            <>
              <p className="font-bold text-blue-900">
                เธเธณเธฅเธฑเธเธ•เธฃเธงเธ OBD2 เนเธซเนเนเธเธเธฒเธ: {linkedContext.context.job_id} (Linked Mode)
              </p>
              <p className="text-slate-600 truncate">
                เธญเธฒเธเธฒเธฃเน€เธเธทเนเธญเธเธ•เนเธ: {linkedContext.context.initial_symptom || 'เธ•เธฃเธงเธเน€เธเนเธเธ•เธฒเธกเนเธเธเธฒเธ'}
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-navy-900">
                เนเธซเธกเธ”เนเธเนเธเธฒเธเธญเธดเธชเธฃเธฐ (Standalone Mode ยท เธฃเธญเธเธฃเธฑเธ PWA/APK เธเธญเธเนเธเธเธฒเธ)
              </p>
              <p className="text-slate-600">
                เธเธฑเธเธ—เธถเธเธเธฅเธฅเธเธเธดเธง Standalone เธซเธฃเธทเธญเธเธฑเธ”เธฅเธญเธ Shared JSON เน€เธเธทเนเธญเธเธณเนเธเธเธนเธเนเธเธเธฒเธเนเธ staff-main เธ เธฒเธขเธซเธฅเธฑเธเนเธ”เน
              </p>
            </>
          )}
          {bridgeMsg && <p className="font-semibold text-emerald-700 pt-0.5">{bridgeMsg}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="obd2-sync-back-btn"
            onClick={handleSendObd2BackToStaff}
            className="px-3 py-1.5 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
          >
            {linkedContext?.context.job_id
              ? `เธชเนเธเธเธฅเธเธฅเธฑเธเน€เธเนเธฒเนเธเธเธฒเธ ${linkedContext.context.job_id}`
              : 'เธเธฑเธเธ—เธถเธเน€เธเธช Standalone'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyObd2Json()}
            className="px-3 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap"
          >
            เธเธฑเธ”เธฅเธญเธ Shared JSON
          </button>
          {linkedContext?.context.job_id && onClearLinkedContext && (
            <button
              type="button"
              onClick={onClearLinkedContext}
              className="text-slate-500 hover:text-navy-900 px-1.5 py-1"
            >
              เธชเธฅเธฑเธเน€เธเนเธ Standalone
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
        {(
          [
            { id: 'ecu', label: '1. เธชเนเธเธเนเธเนเธ” ECU / MIL' },
            { id: 'jobs', label: `2. เธเธฃเธฐเธงเธฑเธ•เธดเธเนเธญเธกเธ•เธฒเธกเธ—เธฐเน€เธเธตเธขเธ (${jobs.length})` },
            { id: 'receipt', label: '3. เนเธเน€เธชเธฃเนเธ & QR เธเธฃเนเธญเธกเน€เธเธขเน' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === t.id
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'ecu' && (
        <div className="space-y-4">
          {/* Bike selector + Scan controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">เน€เธฅเธทเธญเธเธฃเธ–เน€เธเธทเนเธญเธกเธ•เนเธญ:</label>
              <select
                value={selectedBikeId}
                onChange={(e) => {
                  setSelectedBikeId(e.target.value);
                  setScanMsg(null);
                }}
                className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-navy-900"
              >
                {bikes.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.model} ({b.plate})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isScanning}
                onClick={handleRescanEcu}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isScanning ? 'เธเธณเธฅเธฑเธเธญเนเธฒเธเธเนเธฒ ECU...' : 'เธชเนเธเธเนเธเนเธ” ECU'}</span>
              </button>
              <button
                type="button"
                disabled={activeBike.initialFaults.length === 0}
                onClick={handleClearEcuFaults}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-40 whitespace-nowrap"
              >
                เน€เธเธฅเธตเธขเธฃเนเนเธเนเธ” (Reset MIL)
              </button>
            </div>
          </div>

          {/* Live Sensor Telemetry Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">เนเธเธ•เน€เธ•เธญเธฃเธตเน</p>
              <p
                className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                  activeBike.batteryVoltage < 12 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {activeBike.batteryVoltage.toFixed(1)} V
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">เธญเธธเธ“เธซเธ เธนเธกเธดเธเนเธณ</p>
              <p
                className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                  activeBike.coolantTempC >= 100 ? 'text-red-400' : 'text-white'
                }`}
              >
                {activeBike.coolantTempC} ยฐC
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">เน€เธเนเธเน€เธเธญเธฃเน TPS</p>
              <p className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {activeBike.tpsVoltage.toFixed(2)} V
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">เธฃเธญเธเน€เธ”เธดเธเน€เธเธฒ</p>
              <p className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {activeBike.idleRpm} RPM
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">O2 Sensor</p>
              <p className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {activeBike.o2Voltage.toFixed(2)} V
              </p>
            </div>
          </div>

          {scanMsg && (
            <p className="text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2">
              {scanMsg}
            </p>
          )}

          {/* Fault codes list */}
          {activeBike.initialFaults.length === 0 ? (
            <div className="p-6 text-center bg-emerald-50 border border-emerald-200 rounded-xl space-y-1">
              <CheckCircle2 className="w-7 h-7 text-emerald-700 mx-auto" aria-hidden="true" />
              <p className="text-sm font-bold text-emerald-900">
                เนเธกเนเธเธเนเธเนเธ”เธเธงเธฒเธกเธเธดเธ”เธเธเธ•เธด (System Normal ยท 0 DTCs)
              </p>
              <p className="text-xs text-emerald-800">
                เนเธเน€เธ•เธทเธญเธเธซเธฑเธงเธเธตเธ” MIL เธ”เธฑเธเธเธเธ•เธด เธชเธฒเธกเธฒเธฃเธ–เธชเนเธเธกเธญเธเธฃเธ–เนเธซเนเธฅเธนเธเธเนเธฒเนเธ”เนเธ—เธฑเธเธ—เธต
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-navy-900">
                  เธเธเนเธเนเธ”เธเธงเธฒเธกเธเธดเธ”เธเธเธ•เธด {activeBike.initialFaults.length} เธฃเธฒเธขเธเธฒเธฃ ({activeBike.protocol})
                </p>
                <button
                  type="button"
                  onClick={handleSendFaultsToGarageJob}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>เธชเนเธเนเธเนเธ”เธ—เธฑเนเธเธซเธกเธ”เน€เธเนเธฒเนเธเธเธฒเธเธเนเธญเธก</span>
                </button>
              </div>
              {activeBike.initialFaults.map((fault) => (
                <div
                  key={fault.dtc}
                  className="p-4 bg-white border border-slate-200 rounded-xl space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-red-700">{fault.dtc}</span>
                      <span aria-hidden="true">ยท</span>
                      <span className="font-mono text-slate-600">{fault.milBlink}</span>
                      <span aria-hidden="true">ยท</span>
                      <span className="font-semibold text-amber-800">
                        {fault.severity === 'HIGH' ? 'เธเธงเธฃเธเนเธญเธกเธ”เนเธงเธ' : 'เธ•เธฃเธงเธเน€เธเนเธเธ•เธฒเธกเธฃเธญเธ'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-navy-900 tabular-nums">
                      เธเธฃเธฐเน€เธกเธดเธ เธฟ{fault.estimatedThb.toLocaleString('th-TH')}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-navy-900">{fault.titleTh}</p>
                  <p className="text-xs text-slate-600">เธชเธฒเน€เธซเธ•เธธ: {fault.causeTh}</p>
                  <p className="text-xs text-emerald-800 font-medium">เนเธเธงเธ—เธฒเธเนเธเนเนเธ: {fault.fixTh}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'jobs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="text"
                value={plateSearch}
                onChange={(e) => setPlateSearch(e.target.value)}
                placeholder="เธเนเธเธซเธฒเธ”เนเธงเธขเน€เธฅเธเธ—เธฐเน€เธเธตเธขเธ เธฃเธธเนเธเธฃเธ– เธซเธฃเธทเธญเธฃเธซเธฑเธชเนเธเธเธฒเธ..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddManualJob}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl"
          >
            <input
              type="text"
              value={newPlate}
              onChange={(e) => setNewPlate(e.target.value)}
              placeholder="เธ—เธฐเน€เธเธตเธขเธเธฃเธ– เน€เธเนเธ 2เธเธ 5590 เธเธ—เธก"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              placeholder="เธฃเธธเนเธเธฃเธ– เน€เธเนเธ Forza 350"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newSymptom}
              onChange={(e) => setNewSymptom(e.target.value)}
              placeholder="เธฃเธฒเธขเธเธฒเธฃเธเนเธญเธก เน€เธเนเธ เน€เธเธฅเธตเนเธขเธเธชเธฒเธขเธเธฒเธ+เน€เธกเนเธ”"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="เธเธฒเธ—"
              className="sm:col-span-1 px-2 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
            >
              + เน€เธเธดเธ”เนเธเธเธฒเธ
            </button>
          </form>

          <div className="space-y-2.5">
            {filteredJobs.map((job) => {
              const total = computeGarageJobTotal(job.items);
              return (
                <div
                  key={job.id}
                  className="p-4 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-bold text-navy-900">{job.id}</span>
                      <span aria-hidden="true">ยท</span>
                      <span className="font-semibold text-blue-800">{job.plate}</span>
                      <span aria-hidden="true">ยท</span>
                      <span>{job.bikeModel}</span>
                    </div>
                    <p className="text-xs text-slate-700">{job.symptom}</p>
                    <p className="font-mono text-xs font-bold text-navy-900 tabular-nums">
                      เธฃเธงเธก {job.items.length} เธฃเธฒเธขเธเธฒเธฃ ยท เธฟ{total.toLocaleString('th-TH')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-slate-700">
                      {job.status === 'CHECKING'
                        ? 'เธฃเธญเธ•เธฃเธงเธเน€เธเนเธ'
                        : job.status === 'REPAIRING'
                          ? 'เธเธณเธฅเธฑเธเธเนเธญเธก'
                          : job.status === 'READY'
                            ? 'เธเธฃเนเธญเธกเธฃเธฑเธเธฃเธ–'
                            : 'เธเธณเธฃเธฐเน€เธเธดเธเนเธฅเนเธง'}
                    </span>
                    {job.status !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceJobStatus(job.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                      >
                        เธเธขเธฑเธเธชเธ–เธฒเธเธฐ
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptJobId(job.id);
                        setSubTab('receipt');
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                    >
                      เธญเธญเธเนเธเน€เธชเธฃเนเธ QR
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'receipt' && activeReceiptJob && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          <div className="md:col-span-7 p-5 bg-white border border-slate-200 rounded-xl space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-slate-500">เนเธเน€เธชเธฃเนเธเธฃเธฑเธเน€เธเธดเธ / เธชเธฃเธธเธเธเนเธฒเธเนเธญเธก</p>
                <h4 className="text-base font-bold text-navy-900">
                  {activeReceiptJob.id} ยท {activeReceiptJob.plate}
                </h4>
                <p className="text-xs text-slate-600">
                  {activeReceiptJob.bikeModel} ({activeReceiptJob.customerName})
                </p>
              </div>
              <select
                value={activeReceiptJob.id}
                onChange={(e) => setReceiptJobId(e.target.value)}
                aria-label="เน€เธฅเธทเธญเธเนเธเธเธฒเธเธญเธญเธเนเธเน€เธชเธฃเนเธ"
                className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono"
              >
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.id} ({j.plate})
                  </option>
                ))}
              </select>
            </div>

            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 text-left font-semibold">เธฃเธฒเธขเธเธฒเธฃเธเนเธญเธก / เธญเธฐเนเธซเธฅเน</th>
                  <th className="py-2 text-right font-semibold">เธเธณเธเธงเธเน€เธเธดเธ (เธเธฒเธ—)</th>
                </tr>
              </thead>
              <tbody>
                {activeReceiptJob.items.map((it, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="py-2.5 text-slate-800">{it.label}</td>
                    <td className="py-2.5 text-right font-mono font-semibold text-navy-900 tabular-nums">
                      {it.priceThb.toLocaleString('th-TH')}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="pt-3 font-bold text-navy-900">เธขเธญเธ”เธฃเธงเธกเธชเธธเธ—เธเธด</td>
                  <td className="pt-3 text-right font-mono text-base font-bold text-blue-800 tabular-nums">
                    เธฟ{receiptTotal.toLocaleString('th-TH')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="md:col-span-5 p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center text-center space-y-3">
            <p className="text-xs font-bold text-navy-900">เธชเนเธเธเธเธณเธฃเธฐเธเนเธฒเธเนเธญเธกเธเนเธฒเธ PromptPay</p>
            {receiptQr && (
              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <QrCodeSvg value={receiptQr} size={152} label="MotoDiag PromptPay Receipt QR" />
              </div>
            )}
            <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
              เธฟ{receiptTotal.toLocaleString('th-TH')}
            </p>
            <button
              type="button"
              onClick={() =>
                setJobs((prev) =>
                  prev.map((j) =>
                    j.id === activeReceiptJob.id ? { ...j, status: 'PAID' } : j
                  )
                )
              }
              className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors ${
                activeReceiptJob.status === 'PAID'
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
              }`}
            >
              {activeReceiptJob.status === 'PAID'
                ? 'เธฃเธฑเธเธเธณเธฃเธฐเน€เธเธดเธเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'
                : 'เธขเธทเธเธขเธฑเธเธฃเธฑเธเน€เธเธดเธ & เธเธดเธ”เธเธดเธฅ'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SYS-04: Customer Self-Service Tracking & Expiry Portal Sandbox
// ============================================================================
function CustomerPortalDemo({
  onOpenRealCustomerPortal,
  onClose,
}: {
  onOpenRealCustomerPortal: () => void;
  onClose: () => void;
}) {
  const [phoneInput, setPhoneInput] = useState('089-123-4567');
  const [activePhone, setActivePhone] = useState<'0891234567' | '0819876543'>('0891234567');
  const [repairDecision, setRepairDecision] = useState<'WAITING' | 'APPROVED' | 'CANCELLED'>('WAITING');
  const [inboundTracking, setInboundTracking] = useState('KER99482710TH');
  const [subDaysLeft, setSubDaysLeft] = useState(14);
  const [installmentPaidCount, setInstallmentPaidCount] = useState(4);

  const handleLookup = (e: FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.endsWith('6543')) {
      setActivePhone('0819876543');
    } else {
      setActivePhone('0891234567');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
        <form onSubmit={handleLookup} className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="เธเธฃเธญเธเน€เธเธญเธฃเนเนเธ—เธฃ 10 เธซเธฅเธฑเธ..."
            className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg w-44"
          />
          <button
            type="submit"
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
          >
            เธเนเธเธซเธฒเธชเธ–เธฒเธเธฐ
          </button>
          <button
            type="button"
            onClick={() => {
              setPhoneInput('089-123-4567');
              setActivePhone('0891234567');
            }}
            className={`px-2.5 py-1.5 text-[11px] font-mono rounded-lg border ${
              activePhone === '0891234567'
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            เธ•เธฑเธงเธญเธขเนเธฒเธ 1: 089-123-4567
          </button>
          <button
            type="button"
            onClick={() => {
              setPhoneInput('081-987-6543');
              setActivePhone('0819876543');
            }}
            className={`px-2.5 py-1.5 text-[11px] font-mono rounded-lg border ${
              activePhone === '0819876543'
                ? 'bg-navy-900 text-white border-navy-900'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            เธ•เธฑเธงเธญเธขเนเธฒเธ 2: 081-987-6543
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenRealCustomerPortal();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg whitespace-nowrap"
        >
          <span>เน€เธเธดเธ”เธซเธเนเธฒเน€เธเนเธเธชเธ–เธฒเธเธฐเธเธฃเธดเธ</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {activePhone === '0891234567' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Order & Masked Address */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">ORD-2569-018 ยท เธเธฑเธชเธ”เธธเธญเธฐเนเธซเธฅเน</p>
            <h4 className="text-sm font-bold text-navy-900">Fluke 107 Digital Multimeter</h4>
            <p className="text-xs text-slate-600">
              เธ—เธตเนเธญเธขเธนเนเธเธฑเธ”เธชเนเธ (Privacy Mask): <span className="font-mono">88/1* เธ•.เธเธฒเธ** เธ.เธเธเธ—เธเธธเธฃเธต</span>
            </p>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <p className="font-semibold">เธเธฑเธ”เธชเนเธเนเธฅเนเธง (Flash Express)</p>
              <p className="font-mono mt-0.5">TH0149827361A</p>
            </div>
          </div>

          {/* Motorcycle Installment */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">CNT-2569-005 ยท เธชเธฑเธเธเธฒเธเนเธญเธเธฃเธ–</p>
            <h4 className="text-sm font-bold text-navy-900">Honda PCX 160 ABS เธเธต 2023</h4>
            <p className="text-xs text-slate-600">
              เธเนเธฒเธเธงเธ” <span className="font-mono font-bold text-navy-900 tabular-nums">เธฟ2,850/เน€เธ”เธทเธญเธ</span> ยท เธเธณเธฃเธฐเนเธฅเนเธง{' '}
              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                {installmentPaidCount}/24 เธเธงเธ”
              </span>
            </p>
            <button
              type="button"
              disabled={installmentPaidCount >= 24}
              onClick={() => setInstallmentPaidCount((c) => Math.min(24, c + 1))}
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg disabled:opacity-40"
            >
              เธเธณเธฅเธญเธเนเธเนเธเธเธณเธฃเธฐเธเธงเธ”เธ—เธตเน {installmentPaidCount + 1}
            </button>
          </div>

          {/* Code Rental Expiry */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">SUB-8841 ยท เน€เธเนเธฒเธฃเธฐเธเธเธฃเธฒเธขเน€เธ”เธทเธญเธ</p>
            <h4 className="text-sm font-bold text-navy-900">Galaxy STAFF Service Pro</h4>
            <p className="text-xs text-slate-600">
              เธงเธฑเธเนเธเนเธเธฒเธเธเธเน€เธซเธฅเธทเธญ:{' '}
              <span className="font-mono font-bold text-blue-800 tabular-nums">
                {subDaysLeft} เธงเธฑเธ
              </span>
            </p>
            <button
              type="button"
              onClick={() => setSubDaysLeft((d) => d + 30)}
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
            >
              เธเธณเธฅเธญเธเธ•เนเธญเธญเธฒเธขเธธ +30 เธงเธฑเธเธ—เธฑเธเธ—เธต
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-mono text-slate-500">REP-2569-024 ยท เธเธฒเธเธเนเธญเธกเธชเนเธเธเธฑเธชเธ”เธธ</p>
              <h4 className="text-base font-bold text-navy-900">
                เธเธญเธฃเนเธ”เนเธญเธฃเน Inverter Daikin เธญเธฒเธเธฒเธฃเนเธเนเธ” E7 เธเธฑเธ”เธฅเธกเธเธญเธขเธฅเนเธฃเนเธญเธเนเธกเนเธซเธกเธธเธ
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                เธเนเธฒเธเนเธเนเธเธฃเธฒเธเธฒเธเธฃเธฐเน€เธกเธดเธเนเธฅเนเธง:{' '}
                <strong className="font-mono text-blue-800 tabular-nums">เธฟ1,450</strong> (เธฃเธฑเธเธเธฃเธฐเธเธฑเธเธญเธฐเนเธซเธฅเนเธเธธเธ”เน€เธ”เธดเธก 30 เธงเธฑเธ)
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-800">
              {repairDecision === 'WAITING'
                ? 'เธฃเธญเธฅเธนเธเธเนเธฒเธขเธทเธเธขเธฑเธเธ•เธเธฅเธเธเนเธญเธก'
                : repairDecision === 'APPROVED'
                  ? 'เธ•เธเธฅเธเธเนเธญเธกเนเธฅเนเธง ยท เธเธฑเธเธ—เธถเธเน€เธฅเธเธเธฑเธชเธ”เธธเธเธฒเน€เธเนเธฒเนเธฅเนเธง'
                  : 'เธขเธเน€เธฅเธดเธเธเธฒเธฃเธเนเธญเธก'}
            </span>
          </div>

          {repairDecision === 'WAITING' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <p className="text-xs text-slate-700">
                เธ—เธตเนเธญเธขเธนเนเธชเธณเธซเธฃเธฑเธเธชเนเธเธเธฑเธชเธ”เธธเธกเธฒเธเนเธญเธก (เนเธชเธ”เธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธซเธฅเธฑเธเนเธเนเธเธฃเธฒเธเธฒ):{' '}
                <strong>เธเธฒเธข เนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน ยท เธจเธนเธเธขเนเธเนเธญเธกเธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน เธเธเธ—เธเธธเธฃเธต (เนเธ—เธฃ 02-000-TECH (ฝ่ายปฏิบัติการกลาง))</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={inboundTracking}
                  onChange={(e) => setInboundTracking(e.target.value)}
                  placeholder="เธเธฃเธญเธเน€เธฅเธเธเธฑเธชเธ”เธธเธเธฒเน€เธเนเธฒ..."
                  className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg flex-1 min-w-[180px]"
                />
                <button
                  type="button"
                  onClick={() => setRepairDecision('APPROVED')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                >
                  เธ•เธเธฅเธเธเนเธญเธก &amp; เธชเนเธเน€เธฅเธเธเธฑเธชเธ”เธธ
                </button>
                <button
                  type="button"
                  onClick={() => setRepairDecision('CANCELLED')}
                  className="px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                >
                  เธขเธเน€เธฅเธดเธ
                </button>
              </div>
            </div>
          )}

          {repairDecision !== 'WAITING' && (
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <span>
                {repairDecision === 'APPROVED'
                  ? `เธเธฑเธเธ—เธถเธเธเธฒเธฃเธ•เธเธฅเธเธเนเธญเธกเธเธฃเนเธญเธกเน€เธฅเธเธเธฑเธชเธ”เธธเธเธฒเน€เธเนเธฒ ${inboundTracking} เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`
                  : 'เธเธฑเธเธ—เธถเธเธเธฒเธฃเธขเธเน€เธฅเธดเธเธเธณเธเธญเธเนเธญเธกเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'}
              </span>
              <button
                type="button"
                onClick={() => setRepairDecision('WAITING')}
                className="font-semibold underline ml-3 whitespace-nowrap"
              >
                เธ—เธ”เธฅเธญเธเนเธซเธกเน
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SYS-05: Google Sheets 7-Sheet Auto-Sync Backend (Code.gs) Interactive Sandbox
// ============================================================================
function SheetsEngineDemo() {
  const [subTab, setSubTab] = useState<'sheets' | 'api' | 'code'>('sheets');
  const [sheets, setSheets] = useState<SandboxSheetRecord[]>(() =>
    createInitialSandboxSheets()
  );
  const [activeSheetName, setActiveSheetName] = useState<string>('Products');
  const [newSheetName, setNewSheetName] = useState('');
  const [sheetNotice, setSheetNotice] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<'getAll' | 'getSheets' | 'ping'>('getAll');
  const [apiResponseText, setApiResponseText] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);

  const activeSheet =
    sheets.find((s) => s.name === activeSheetName) ?? sheets[0];

  const handleAddCustomSheet = (e: FormEvent) => {
    e.preventDefault();
    const clean = newSheetName.trim().replace(/[^a-zA-Z0-9เธ-เน_-]/g, '_');
    if (!clean) return;
    if (sheets.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setSheetNotice(`เธกเธตเธเธตเธ•เธเธทเนเธญ "${clean}" เธญเธขเธนเนเนเธฅเนเธง`);
      return;
    }
    const created: SandboxSheetRecord = {
      name: clean,
      isCore: false,
      headers: ['id', 'title', 'status', 'createdAt'],
      rows: [
        {
          id: `${clean.slice(0, 3).toUpperCase()}-001`,
          title: `เธฃเธฒเธขเธเธฒเธฃเธ•เธฑเธงเธญเธขเนเธฒเธเนเธเธเธตเธ• ${clean}`,
          status: 'ACTIVE',
          createdAt: '2026-12-06',
        },
      ],
    };
    const nextSorted = sortSandboxSheets([created, ...sheets]);
    setSheets(nextSorted);
    setActiveSheetName(clean);
    setNewSheetName('');
    setSheetNotice(
      `เธชเธฃเนเธฒเธเธเธตเธ•เนเธซเธกเน "${clean}" เนเธฅเธฐเธฃเธฑเธ ensureAllSheetsAndSort() เนเธฅเนเธง โ€” 7 เธเธตเธ•เธซเธฅเธฑเธเธญเธขเธนเนเธฅเธณเธ”เธฑเธ 0โ€“6 เนเธฅเธฐเธเธตเธ•เนเธซเธกเนเธ•เนเธญเธ—เนเธฒเธขเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธ—เธตเนเธฅเธณเธ”เธฑเธ ${nextSorted.findIndex((s) => s.name === clean)}`
    );
  };

  const handleAddSampleRow = () => {
    const rowNum = activeSheet.rows.length + 1;
    const newRow: Record<string, string | number> = {};
    activeSheet.headers.forEach((h, idx) => {
      newRow[h] = idx === 0 ? `ROW-0${rowNum}` : `เธเนเธญเธกเธนเธฅเธเธณเธฅเธญเธ #${rowNum}`;
    });
    setSheets((prev) =>
      prev.map((s) =>
        s.name === activeSheet.name ? { ...s, rows: [...s.rows, newRow] } : s
      )
    );
    setSheetNotice(`เน€เธเธดเนเธกเธเนเธญเธกเธนเธฅเนเธ–เธงเธ—เธตเน ${rowNum} เธฅเธเธเธตเธ• "${activeSheet.name}" เธชเธณเน€เธฃเนเธ`);
  };

  const runSimulatedApi = (action: 'getAll' | 'getSheets' | 'ping') => {
    setSelectedAction(action);
    if (action === 'ping') {
      setApiResponseText(
        JSON.stringify(
          {
            ok: true,
            service: 'web--main 7-Sheet Auto-Sync Engine',
            totalSheets: sheets.length,
            orderedCoreSheets: sheets.slice(0, 7).map((s) => s.name),
          },
          null,
          2
        )
      );
      return;
    }
    if (action === 'getSheets') {
      setApiResponseText(
        JSON.stringify(
          {
            ok: true,
            action: 'getSheets',
            sheets: sheets.map((s, index) => ({
              index,
              name: s.name,
              isCore: s.isCore,
              rowCount: s.rows.length,
              headers: s.headers,
            })),
          },
          null,
          2
        )
      );
      return;
    }
    setApiResponseText(
      JSON.stringify(
        {
          ok: true,
          action: 'getAll',
          sheets: sheets.map((s, index) => ({
            index,
            name: s.name,
            rowCount: s.rows.length,
            preview: s.rows[0] ?? null,
          })),
        },
        null,
        2
      )
    );
  };

  useEffect(() => {
    runSimulatedApi('getAll');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheets.length]);

  const sampleCodeSnippet = `// เธ•เธฑเธงเธญเธขเนเธฒเธเธเธฑเธเธเนเธเธฑเธเธเธฑเธ”เน€เธฃเธตเธขเธ 7 เธเธตเธ•เธซเธฅเธฑเธ + เธฃเธญเธเธฃเธฑเธเธเธตเธ•เนเธซเธกเนเธญเธฑเธ•เนเธเธกเธฑเธ•เธด (Code.gs)
const CORE_SHEETS = [
  'Products', 'Orders', 'Repair_Jobs',
  'Motorcycles', 'Installment_Contracts',
  'Subscriptions', 'Consignments'
];

function ensureAllSheetsAndSort(ss) {
  CORE_SHEETS.forEach((name, idx) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    ss.setActiveSheet(sh);
    ss.moveActiveSheet(idx + 1);
  });
  return ss.getSheets().map((sh, index) => ({
    index, name: sh.getName(), rows: sh.getLastRow() - 1
  }));
}`;

  return (
    <div className="space-y-4">
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
        {(
          [
            { id: 'sheets', label: `1. เธ•เธฒเธฃเธฒเธ ${sheets.length} เธเธตเธ• & เน€เธเธดเนเธกเธเธตเธ•เนเธซเธกเน` },
            { id: 'api', label: '2. เธ—เธ”เธชเธญเธ JSON API (doGet)' },
            { id: 'code', label: '3. เนเธเธฃเธเธชเธฃเนเธฒเธ Code.gs' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              subTab === t.id
                ? 'bg-white text-navy-900 shadow-xs'
                : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'sheets' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddCustomSheet}
            className="flex flex-wrap items-center gap-2 p-3.5 bg-slate-50 border border-slate-200 rounded-xl"
          >
            <input
              type="text"
              value={newSheetName}
              onChange={(e) => setNewSheetName(e.target.value)}
              placeholder="เธฅเธญเธเธ•เธฑเนเธเธเธทเนเธญเธเธตเธ•เนเธซเธกเน เน€เธเนเธ Warranty_Claims เธซเธฃเธทเธญ VIP_Members..."
              className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>เธชเธฃเนเธฒเธเธเธตเธ•เนเธซเธกเน &amp; เธเธฑเธ”เน€เธฃเธตเธขเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธด</span>
            </button>
          </form>

          {sheetNotice && (
            <p className="text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2">
              {sheetNotice}
            </p>
          )}

          {/* Ordered sheet tabs */}
          <div className="flex flex-wrap gap-1.5">
            {sheets.map((s, idx) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setActiveSheetName(s.name)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors whitespace-nowrap ${
                  activeSheet.name === s.name
                    ? 'bg-navy-900 text-white border-navy-900 font-semibold'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-navy-900'
                }`}
              >
                <span className="opacity-65">#{idx}</span>
                <span>{s.name}</span>
                {!s.isCore && <span className="text-[10px] text-emerald-400">NEW</span>}
              </button>
            ))}
          </div>

          {/* Active Sheet Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <p className="text-xs font-mono font-bold text-navy-900">
                Sheet: {activeSheet.name} ({activeSheet.rows.length} เนเธ–เธง)
              </p>
              <button
                type="button"
                onClick={handleAddSampleRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>เน€เธเธดเนเธกเนเธ–เธงเธเธณเธฅเธญเธ</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-600">
                    {activeSheet.headers.map((h) => (
                      <th key={h} className="px-3.5 py-2 text-left font-mono font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {activeSheet.rows.map((row, idx) => (
                    <tr key={idx} className="border-b border-slate-100 hover:bg-slate-50">
                      {activeSheet.headers.map((h) => (
                        <td key={h} className="px-3.5 py-2.5 text-slate-800 whitespace-nowrap">
                          {String(row[h] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'api' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['getAll', 'getSheets', 'ping'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => runSimulatedApi(act)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-mono font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  selectedAction === act
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>GET ?action={act}</span>
              </button>
            ))}
          </div>
          <pre className="p-4 rounded-xl bg-slate-900 text-emerald-300 text-xs font-mono overflow-x-auto max-h-72 leading-relaxed">
            {apiResponseText}
          </pre>
        </div>
      )}

      {subTab === 'code' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              เธ•เธฑเธงเธญเธขเนเธฒเธเธเธฑเธเธเนเธเธฑเธเธเธฑเธ”เน€เธฃเธตเธขเธเธเธตเธ•เธญเธฑเธ•เนเธเธกเธฑเธ•เธดเนเธ Code.gs (เธเธธเธ”เน€เธ•เนเธกเนเธเนเธเธฒเธเธเธฃเธดเธเธญเธขเธนเนเนเธเธซเธเนเธฒเธซเธฅเธฑเธเธเนเธฒเธ)
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  if (navigator.clipboard && window.isSecureContext) {
                    await navigator.clipboard.writeText(sampleCodeSnippet);
                  }
                } catch {
                  // Ignore clipboard restrictions
                }
                setCopiedCode(true);
                window.setTimeout(() => setCopiedCode(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              {copiedCode ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedCode ? 'เธเธฑเธ”เธฅเธญเธเนเธฅเนเธง' : 'เธเธฑเธ”เธฅเธญเธเธ•เธฑเธงเธญเธขเนเธฒเธเนเธเนเธ”'}</span>
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {sampleCodeSnippet}
          </pre>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Main Unified 5-Domain Interactive Playground Modal
// ============================================================================
export function SystemDemoPlaygroundModal({
  activeSlug,
  lang,
  promptPayId = '0803848064',
  onChangeSlug,
  onClose,
  onSelectCategory,
  onOpenRealCustomerPortal,
}: SystemDemoPlaygroundModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const currentConfig = getDemoConfigBySlug(activeSlug);
  const isEn = lang === 'en';

  const shareableUrl = useMemo(() => {
    if (typeof window === 'undefined') return `?demo=${activeSlug}`;
    return buildShareableDemoUrl(
      window.location.origin,
      window.location.pathname,
      activeSlug
    );
  }, [activeSlug]);

  const [linkedAddonContext, setLinkedAddonContext] = useState<DeepLinkLaunchContext | null>(null);
  const [fieldDiagDrawerOpen, setFieldDiagDrawerOpen] = useState(false);
  const [selectedDiagSampleId, setSelectedDiagSampleId] = useState(
    FIELD_DIAGNOSTIC_SAMPLE_CASES[0].id
  );
  const [diagSessionKey, setDiagSessionKey] = useState('diag-init-01');
  const [pendingStaffPayload, setPendingStaffPayload] = useState<AddonSyncPayload | null>(null);

  const handleLaunchAddonFromStaff = (
    module: AddonSourceModule,
    launch: DeepLinkLaunchContext
  ) => {
    setLinkedAddonContext(launch);
    if (module === 'obd2') {
      setFieldDiagDrawerOpen(false);
      onChangeSlug('motodiag-ecu');
      return;
    }
    setDiagSessionKey(`diag-${Date.now().toString(36)}`);
    setFieldDiagDrawerOpen(true);
  };

  const handleReturnPayloadToStaff = (payload: AddonSyncPayload) => {
    setPendingStaffPayload(payload);
    setFieldDiagDrawerOpen(false);
    setLinkedAddonContext(null);
    onChangeSlug('galaxy-staff');
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyShareUrl = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareableUrl);
      }
    } catch {
      // Ignore clipboard restriction
    }
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-demo-playground-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto no-print"
    >
      <div
        data-testid="system-demo-playground-modal"
        className="w-full max-w-5xl bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col"
      >
        {/* Browser Address Bar Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-navy-900 text-white space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 min-w-0 flex-1 max-w-xl">
                <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs text-slate-100 truncate">
                  https://{currentConfig.domainLabel}
                </span>
                <span className="hidden sm:inline font-mono text-[11px] text-blue-300 shrink-0">
                  ?demo={currentConfig.slug}
                </span>
              </div>

              <button
                type="button"
                data-testid="copy-live-demo-url-btn"
                onClick={handleCopyShareUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {copiedUrl ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedUrl
                    ? isEn
                      ? 'Copied Link'
                      : 'เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเนเธฅเนเธง'
                    : isEn
                      ? 'Copy Demo Link'
                      : 'เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเธชเนเธเธฅเธนเธเธเนเธฒ'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="เธเธดเธ”เธซเธเนเธฒเธ•เนเธฒเธเธ—เธ”เธฅเธญเธเน€เธฅเนเธ"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* 5-Domain Switcher Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {DEMO_DOMAIN_CATALOG.map((item) => {
              const active = item.slug === activeSlug;
              const TabIcon =
                item.slug === 'web-main'
                  ? Globe
                  : item.slug === 'galaxy-staff'
                    ? Wrench
                    : item.slug === 'motodiag-ecu'
                      ? Cpu
                      : item.slug === 'customer-portal'
                        ? PackageSearch
                        : Database;

              return (
                <button
                  key={item.slug}
                  type="button"
                  data-testid={`demo-switcher-${item.slug}`}
                  onClick={() => onChangeSlug(item.slug)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-navy-900'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <TabIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {item.code}: {item.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contextual Banner */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div>
            <h2
              id="system-demo-playground-title"
              className="font-display text-base font-bold text-navy-900"
            >
              {currentConfig.code} ยท {currentConfig.name}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">{currentConfig.sandboxHint}</p>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Sandbox Mode ยท เธเนเธญเธกเธนเธฅเธเธณเธฅเธญเธเธเธฅเธญเธ”เธ เธฑเธข
          </span>
        </div>

        {/* Playable Workspace Content */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 bg-white">
          {activeSlug === 'web-main' && (
            <WebMainCommerceDemo
              promptPayId={promptPayId}
              onSelectCategory={onSelectCategory}
              onClose={onClose}
            />
          )}
          {activeSlug === 'galaxy-staff' && (
            <div className="space-y-4">
              {fieldDiagDrawerOpen && linkedAddonContext && (
                <div
                  data-testid="linked-field-diag-runner"
                  className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-blue-950">
                        เธเธณเธฅเธฑเธเธงเธดเน€เธเธฃเธฒเธฐเธซเนเธเธฑเธเธซเธฒเธซเธเนเธฒเธเธฒเธเนเธซเนเนเธเธเธฒเธ: {linkedAddonContext.context.job_id} (Linked Mode)
                      </p>
                      <p className="text-slate-700">
                        เธซเธกเธงเธ”เธเธฒเธ: {linkedAddonContext.context.work_category} ยท เธญเธฒเธเธฒเธฃ: {linkedAddonContext.context.initial_symptom}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFieldDiagDrawerOpen(false)}
                      className="text-slate-500 hover:text-navy-900 font-medium"
                    >
                      เธเธดเธ”เนเธเธเธงเธดเน€เธเธฃเธฒเธฐเธซเน
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {FIELD_DIAGNOSTIC_SAMPLE_CASES.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => setSelectedDiagSampleId(sample.id)}
                        className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                          selectedDiagSampleId === sample.id
                            ? 'bg-navy-900 text-white'
                            : 'bg-white text-slate-700 border border-slate-200 hover:border-navy-900'
                        }`}
                      >
                        {sample.systemTh}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const sample =
                      FIELD_DIAGNOSTIC_SAMPLE_CASES.find((s) => s.id === selectedDiagSampleId) ??
                      FIELD_DIAGNOSTIC_SAMPLE_CASES[0];
                    return (
                      <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                        <p className="font-semibold text-navy-900">
                          เธชเธฒเน€เธซเธ•เธธเน€เธเธทเนเธญเธเธ•เนเธ: {sample.probableCauseTh}
                        </p>
                        <p className="text-slate-600">
                          เธเธธเธ”เน€เธเนเธเธ•เนเธญ: {sample.checkpointsTh.join(' ยท ')}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            data-testid="field-diag-send-back-btn"
                            onClick={() => {
                              const built = createFieldDiagPayload({
                                mode: 'linked',
                                idempotencyKey: `idem:${linkedAddonContext.context.tenant_id}:${linkedAddonContext.context.job_id}:field_diag:${sample.id}-${diagSessionKey}`,
                                context: linkedAddonContext.context,
                                result: {
                                  preliminary_cause: sample.probableCauseTh,
                                  next_checkpoints: sample.checkpointsTh,
                                  recommended_parts: [
                                    {
                                      part_name: `เธเธธเธ”เธญเธฐเนเธซเธฅเน/เธงเธฑเธชเธ”เธธเธ•เธฃเธงเธเน€เธเนเธ (${sample.systemTh})`,
                                      quantity: 1,
                                    },
                                  ],
                                  recommended_checklist: sample.checkpointsTh,
                                  media_urls: [],
                                  technician_notes: sample.recommendedActionTh,
                                  severity: 'HIGH',
                                },
                              });
                              if (built.ok && built.value) {
                                handleReturnPayloadToStaff(built.value);
                              }
                            }}
                            className="px-3.5 py-2 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                          >
                            เธชเนเธเธเธฅเธงเธดเน€เธเธฃเธฒเธฐเธซเนเธเธฅเธฑเธเน€เธเนเธฒเนเธเธเธฒเธ {linkedAddonContext.context.job_id}
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              <GalaxyStaffLiveDemo
                onLaunchAddon={(module, launch) => handleLaunchAddonFromStaff(module, launch)}
                incomingAddonPayload={pendingStaffPayload}
                onConsumeIncomingPayload={() => setPendingStaffPayload(null)}
              />
            </div>
          )}
          {activeSlug === 'motodiag-ecu' && (
            <MotoDiagEcuDemo
              promptPayId={promptPayId}
              linkedContext={linkedAddonContext}
              onSyncPayloadToStaff={handleReturnPayloadToStaff}
              onClearLinkedContext={() => setLinkedAddonContext(null)}
            />
          )}
          {activeSlug === 'customer-portal' && (
            <CustomerPortalDemo
              onOpenRealCustomerPortal={onOpenRealCustomerPortal}
              onClose={onClose}
            />
          )}
          {activeSlug === 'sheets-engine' && <SheetsEngineDemo />}
        </div>

        {/* Footer Action Bar */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-600">
            เธชเธเนเธเธเธทเนเธญเธเธญเธฃเนเธชเนเธเนเธ”เธเธฒเธ”เธซเธฃเธทเธญเน€เธเนเธฒเนเธเนเธเธฒเธเธฃเธฐเธเธเธเธฃเนเธญเธกเธ•เธดเธ”เธ•เธฑเนเธเธเธเนเธ”เน€เธกเธเธเธญเธเธเธธเธ“เน€เธญเธ?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onSelectCategory('software');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>เธ”เธนเนเธเนเธเน€เธเธเธเธฒเธขเธเธฒเธ” / เน€เธเนเธฒเธฃเธฐเธเธ</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

