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
    name: 'ดิจิทัลมัลติมิเตอร์ Fluke 107 (มือสองสภาพ 95%)',
    category: 'เครื่องมือวัดไฟฟ้า',
    priceThb: 2890,
    status: 'AVAILABLE',
  },
  {
    id: 'demo-prd-2',
    sku: 'RCBO-32A',
    name: 'เบรกเกอร์กันดูด Schneider RCBO 32A (ของใหม่เหลือโปรเจกต์)',
    category: 'อะไหล่ตู้ไฟ',
    priceThb: 790,
    status: 'AVAILABLE',
  },
  {
    id: 'demo-prd-3',
    sku: 'CAP-35UF',
    name: 'แคปรันแอร์แท้ 35uF 450V (แพ็กคู่ 2 ตัว)',
    category: 'อะไหล่แอร์',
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
  const [buyerInput, setBuyerInput] = useState('คุณสมชาย ทดสอบระบบ');
  const [activityLog, setActivityLog] = useState<string[]>([
    'พร้อมทดสอบการล็อกสต็อก PromptPay QR และการอนุมัติยอดจากฝั่งเจ้าของร้าน',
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
          ? { ...p, status: 'LOCKED', buyerName: buyerInput.trim() || 'ลูกค้าทดสอบ' }
          : p
      )
    );
    setSelectedId(id);
    setActivityLog((prev) => [
      `ล็อกสต็อก ${target.sku} (${(Number(target.priceThb) || 0).toLocaleString('th-TH')} บาท) และสร้าง PromptPay QR แล้ว`,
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
      `ลูกค้าแนบสลิปสำหรับ ${target.sku} — สถานะเปลี่ยนเป็น "รอตรวจสอบยอด" อัตโนมัติ`,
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
      `เจ้าของร้านอนุมัติยอด ${target.sku} เรียบร้อย · ออกเลขพัสดุ ${track}`,
      ...prev,
    ]);
  };

  const handleResetDemo = () => {
    setProducts(INITIAL_DEMO_STORE_PRODUCTS);
    setSelectedId(null);
    setActivityLog(['รีเซ็ตข้อมูลจำลองหน้าร้านกลับสู่ค่าเริ่มต้นแล้ว']);
  };

  return (
    <div className="space-y-5">
      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
          <p className="text-xs text-slate-500">สินค้าพร้อมขาย</p>
          <p className="font-mono text-xl font-bold text-navy-900 tabular-nums mt-0.5">
            {products.filter((p) => p.status === 'AVAILABLE').length} / {products.length}
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200">
          <p className="text-xs text-amber-800">ติดจอง / รอตรวจสลิป</p>
          <p className="font-mono text-xl font-bold text-amber-900 tabular-nums mt-0.5">
            {lockedCount} รายการ
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200">
          <p className="text-xs text-emerald-800">ยอดขายอนุมัติแล้ว</p>
          <p className="font-mono text-xl font-bold text-emerald-900 tabular-nums mt-0.5">
            ฿{(Number(totalRevenue) || 0).toLocaleString('th-TH')}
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
            <span>ไปหน้าร้านใช้งานจริง</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleResetDemo}
            className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-slate-500 hover:text-navy-900"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>รีเซ็ตเดโม</span>
          </button>
        </div>
      </div>

      {/* Main split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Product List */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-navy-900">
              1. ทดลองกดสั่งสินค้า (ล็อกสต็อกอัตโนมัติป้องกันสั่งซ้อน)
            </h3>
            <input
              type="text"
              value={buyerInput}
              onChange={(e) => setBuyerInput(e.target.value)}
              aria-label="ชื่อผู้ซื้อจำลอง"
              placeholder="ชื่อผู้สั่งซื้อจำลอง"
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
                      <span aria-hidden="true">·</span>
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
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
                          ? 'พร้อมขาย'
                          : item.status === 'LOCKED'
                            ? 'ล็อกสต็อกแล้ว (รอโอน)'
                            : item.status === 'PENDING_REVIEW'
                              ? 'รอตรวจสอบยอด'
                              : `ขายแล้ว · ${item.trackingNo}`}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-navy-900">{item.name}</p>
                    <p className="font-mono text-sm font-bold text-blue-800 tabular-nums">
                      ฿{(Number(item.priceThb) || 0).toLocaleString('th-TH')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {item.status === 'AVAILABLE' ? (
                      <button
                        type="button"
                        onClick={() => handleLockAndGenerateQr(item.id)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                      >
                        จอง &amp; สร้าง QR
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        className="px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                      >
                        เปิดหน้าจัดการ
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
            2. หน้าต่างชำระเงิน QR &amp; อนุมัติยอดหลังบ้าน
          </h3>

          {!selectedProduct ? (
            <div className="py-8 text-center text-xs text-slate-500 space-y-2">
              <ShoppingBag className="w-7 h-7 mx-auto text-slate-400" aria-hidden="true" />
              <p>กดปุ่ม &ldquo;จอง &amp; สร้าง QR&rdquo; จากรายการด้านซ้ายเพื่อทดสอบระบบชำระเงิน</p>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="p-3 bg-white border border-slate-200 rounded-lg text-xs space-y-1">
                <p className="font-semibold text-navy-900">{selectedProduct.name}</p>
                <p className="text-slate-600">ผู้สั่งซื้อ: {selectedProduct.buyerName}</p>
                <p className="font-mono font-bold text-blue-800 tabular-nums">
                  ยอดโอนสุทธิ: ฿{(Number(selectedProduct.priceThb) || 0).toLocaleString('th-TH')}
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
                    PromptPay ID: {promptPayId} · ล็อกยอดตรงอัตโนมัติ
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
                    ขั้นที่ 1 (ฝั่งลูกค้า): จำลองแนบสลิปโอนเงิน
                  </button>
                )}
                {selectedProduct.status === 'PENDING_REVIEW' && (
                  <button
                    type="button"
                    onClick={() => handleOwnerApprove(selectedProduct.id)}
                    className="w-full py-2.5 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                  >
                    ขั้นที่ 2 (ฝั่งเจ้าของร้าน): อนุมัติยอด &amp; ออกเลขพัสดุ
                  </button>
                )}
                {selectedProduct.status === 'PAID' && (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                    <p className="font-bold flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      ปิดการขายและออกเลขพัสดุแล้ว
                    </p>
                    <p className="font-mono">เลขพัสดุ: {selectedProduct.trackingNo}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-500">บันทึกการทำงานล่าสุด</p>
            <ul className="space-y-1 text-xs text-slate-700 max-h-28 overflow-y-auto">
              {activityLog.slice(0, 4).map((line, i) => (
                <li key={i} className="leading-snug">
                  · {line}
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
        work_category: linkedContext?.context.work_category || 'ตรวจวิเคราะห์ OBD2 / ECU',
        asset_type: linkedContext?.context.asset_type || activeBike.model,
        initial_symptom:
          linkedContext?.context.initial_symptom ||
          activeBike.initialFaults.map((f) => `${f.dtc} ${f.titleTh}`).join(', ') ||
          'ตรวจเช็กระบบหัวฉีดและเซนเซอร์ ECU',
        asset_label: `${activeBike.model} (${activeBike.plate})`,
      },
      result: {
        protocol: activeBike.protocol,
        vehicle_label: `${activeBike.model} · ${activeBike.plate}`,
        dtc_codes: activeBike.initialFaults.map((f) => ({
          code: f.dtc,
          mil_blink: f.milBlink,
          description: `${f.titleTh} — ${f.causeTh}`,
          severity: f.severity,
        })),
        key_metrics: [
          {
            label: 'Battery',
            value: activeBike.batteryVoltage.toFixed(1),
            unit: 'V',
            status: activeBike.batteryVoltage < 12.2 ? 'WARNING' : 'NORMAL',
          },
          { label: 'Coolant', value: String(activeBike.coolantTempC), unit: '°C', status: 'NORMAL' },
          { label: 'Idle RPM', value: String(activeBike.idleRpm), unit: 'RPM', status: 'NORMAL' },
          { label: 'O2 Sensor', value: activeBike.o2Voltage.toFixed(2), unit: 'V', status: 'NORMAL' },
        ],
        inspection_notes:
          scanMsg || `ตรวจด้วยโปรโตคอล ${activeBike.protocol} พบ ${activeBike.initialFaults.length} โค้ด`,
        recommended_parts: activeBike.initialFaults.map((f) => ({
          part_code: f.dtc,
          part_name: f.fixTh,
          quantity: 1,
          note: `ประเมิน ฿${(Number(f.estimatedThb) || 0).toLocaleString('th-TH')}`,
        })),
        recommended_checkpoints: [
          'ตรวจสอบแรงดันแบตเตอรี่ขณะสตาร์ทและระบบชาร์จ',
          'ทดสอบวิ่งจริงหลังเคลียร์โค้ด MIL และเช็กว่าโค้ดไม่กลับมาซ้ำ',
        ],
      },
    });
  };

  const handleSendObd2BackToStaff = () => {
    const built = buildCurrentObd2Payload();
    if (!built.ok || !built.value) {
      setBridgeMsg(built.error || 'สร้างข้อมูลซิงก์ไม่สำเร็จ');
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
          ? 'เคส Standalone นี้ถูกบันทึกไว้ในคิวแล้ว (Idempotency Check)'
          : `บันทึกเคส Standalone เรียบร้อย (event: ${built.value.meta.event_id.slice(0, 8)}) สามารถนำไปผูกใบงานใน staff-main ได้ภายหลัง`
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
    setBridgeMsg('คัดลอก Shared JSON Payload (v1.0) เรียบร้อยแล้ว');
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
          ? `สแกนเสร็จสิ้น (${activeBike.protocol}) · พบโค้ดผิดปกติ ${activeBike.initialFaults.length} รายการ`
          : `สแกนเสร็จสิ้น (${activeBike.protocol}) · ไม่พบโค้ดผิดปกติ (ECU ปกติ)`
      );
    }, 450);
  };

  const handleClearEcuFaults = () => {
    setBikes((prev) =>
      prev.map((b) => (b.id === activeBike.id ? { ...b, initialFaults: [] } : b))
    );
    setScanMsg(`เคลียร์โค้ด ECU และรีเซ็ตไฟ MIL สำหรับ ${activeBike.model} เรียบร้อยแล้ว`);
  };

  const handleSendFaultsToGarageJob = () => {
    if (activeBike.initialFaults.length === 0) return;
    const newJobId = `JOB-2569-${109 + jobs.length}`;
    const created: GarageJobItem = {
      id: newJobId,
      plate: activeBike.plate,
      bikeModel: activeBike.model,
      customerName: 'ลูกค้าหน้าร้าน (จากสแกน ECU)',
      customerPhone: '089-000-1234',
      symptom: activeBike.initialFaults.map((f) => `${f.dtc} ${f.titleTh}`).join(' / '),
      items: [
        { label: 'ค่าสแกนโค้ด ECU & ล้างค่า ECM', priceThb: 250 },
        ...activeBike.initialFaults.map((f) => ({
          label: `${f.dtc}: ${f.fixTh}`,
          priceThb: f.estimatedThb,
        })),
      ],
      status: 'CHECKING',
      createdAt: 'เมื่อสักครู่',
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
      bikeModel: newModel.trim() || 'รถจักรยานยนต์ทั่วไป',
      customerName: 'ลูกค้าวอล์กอิน',
      customerPhone: '08X-XXX-XXXX',
      symptom: newSymptom.trim(),
      items: [{ label: newSymptom.trim(), priceThb: price }],
      status: 'CHECKING',
      createdAt: 'เมื่อสักครู่',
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
                กำลังตรวจ OBD2 ให้ใบงาน: {linkedContext.context.job_id} (Linked Mode)
              </p>
              <p className="text-slate-600 truncate">
                อาการเบื้องต้น: {linkedContext.context.initial_symptom || 'ตรวจเช็กตามใบงาน'}
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-navy-900">
                โหมดใช้งานอิสระ (Standalone Mode · รองรับ PWA/APK นอกใบงาน)
              </p>
              <p className="text-slate-600">
                บันทึกผลลงคิว Standalone หรือคัดลอก Shared JSON เพื่อนำไปผูกใบงานใน staff-main ภายหลังได้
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
              ? `ส่งผลกลับเข้าใบงาน ${linkedContext.context.job_id}`
              : 'บันทึกเคส Standalone'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyObd2Json()}
            className="px-3 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap"
          >
            คัดลอก Shared JSON
          </button>
          {linkedContext?.context.job_id && onClearLinkedContext && (
            <button
              type="button"
              onClick={onClearLinkedContext}
              className="text-slate-500 hover:text-navy-900 px-1.5 py-1"
            >
              สลับเป็น Standalone
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
        {(
          [
            { id: 'ecu', label: '1. สแกนโค้ด ECU / MIL' },
            { id: 'jobs', label: `2. ประวัติซ่อมตามทะเบียน (${jobs.length})` },
            { id: 'receipt', label: '3. ใบเสร็จ & QR พร้อมเพย์' },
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
              <label className="text-xs font-semibold text-slate-700">เลือกรถเชื่อมต่อ:</label>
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
                <span>{isScanning ? 'กำลังอ่านค่า ECU...' : 'สแกนโค้ด ECU'}</span>
              </button>
              <button
                type="button"
                disabled={activeBike.initialFaults.length === 0}
                onClick={handleClearEcuFaults}
                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-40 whitespace-nowrap"
              >
                เคลียร์โค้ด (Reset MIL)
              </button>
            </div>
          </div>

          {/* Live Sensor Telemetry Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">แบตเตอรี่</p>
              <p
                className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                  activeBike.batteryVoltage < 12 ? 'text-amber-400' : 'text-emerald-400'
                }`}
              >
                {activeBike.batteryVoltage.toFixed(1)} V
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">อุณหภูมิน้ำ</p>
              <p
                className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                  activeBike.coolantTempC >= 100 ? 'text-red-400' : 'text-white'
                }`}
              >
                {activeBike.coolantTempC} °C
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">เซ็นเซอร์ TPS</p>
              <p className="font-mono text-lg font-bold tabular-nums mt-0.5">
                {activeBike.tpsVoltage.toFixed(2)} V
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-900 text-white">
              <p className="text-[11px] text-slate-400">รอบเดินเบา</p>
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
                ไม่พบโค้ดความผิดปกติ (System Normal · 0 DTCs)
              </p>
              <p className="text-xs text-emerald-800">
                ไฟเตือนหัวฉีด MIL ดับปกติ สามารถส่งมอบรถให้ลูกค้าได้ทันที
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-navy-900">
                  พบโค้ดความผิดปกติ {activeBike.initialFaults.length} รายการ ({activeBike.protocol})
                </p>
                <button
                  type="button"
                  onClick={handleSendFaultsToGarageJob}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ส่งโค้ดทั้งหมดเข้าใบงานซ่อม</span>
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
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-600">{fault.milBlink}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-amber-800">
                        {fault.severity === 'HIGH' ? 'ควรซ่อมด่วน' : 'ตรวจเช็กตามรอบ'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-navy-900 tabular-nums">
                      ประเมิน ฿{(Number(fault.estimatedThb) || 0).toLocaleString('th-TH')}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-navy-900">{fault.titleTh}</p>
                  <p className="text-xs text-slate-600">สาเหตุ: {fault.causeTh}</p>
                  <p className="text-xs text-emerald-800 font-medium">แนวทางแก้ไข: {fault.fixTh}</p>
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
                placeholder="ค้นหาด้วยเลขทะเบียน รุ่นรถ หรือรหัสใบงาน..."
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
              placeholder="ทะเบียนรถ เช่น 2กข 5590 กทม"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              placeholder="รุ่นรถ เช่น Forza 350"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={newSymptom}
              onChange={(e) => setNewSymptom(e.target.value)}
              placeholder="รายการซ่อม เช่น เปลี่ยนสายพาน+เม็ด"
              className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="บาท"
              className="sm:col-span-1 px-2 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-2 px-3 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
            >
              + เปิดใบงาน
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
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-blue-800">{job.plate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.bikeModel}</span>
                    </div>
                    <p className="text-xs text-slate-700">{job.symptom}</p>
                    <p className="font-mono text-xs font-bold text-navy-900 tabular-nums">
                      รวม {job.items.length} รายการ · ฿{(Number(total) || 0).toLocaleString('th-TH')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-slate-700">
                      {job.status === 'CHECKING'
                        ? 'รอตรวจเช็ก'
                        : job.status === 'REPAIRING'
                          ? 'กำลังซ่อม'
                          : job.status === 'READY'
                            ? 'พร้อมรับรถ'
                            : 'ชำระเงินแล้ว'}
                    </span>
                    {job.status !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => handleAdvanceJobStatus(job.id)}
                        className="px-3 py-1.5 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                      >
                        ขยับสถานะ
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
                      ออกใบเสร็จ QR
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
                <p className="text-xs font-mono text-slate-500">ใบเสร็จรับเงิน / สรุปค่าซ่อม</p>
                <h4 className="text-base font-bold text-navy-900">
                  {activeReceiptJob.id} · {activeReceiptJob.plate}
                </h4>
                <p className="text-xs text-slate-600">
                  {activeReceiptJob.bikeModel} ({activeReceiptJob.customerName})
                </p>
              </div>
              <select
                value={activeReceiptJob.id}
                onChange={(e) => setReceiptJobId(e.target.value)}
                aria-label="เลือกใบงานออกใบเสร็จ"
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
                  <th className="py-2 text-left font-semibold">รายการซ่อม / อะไหล่</th>
                  <th className="py-2 text-right font-semibold">จำนวนเงิน (บาท)</th>
                </tr>
              </thead>
              <tbody>
                {activeReceiptJob.items.map((it, idx) => (
                  <tr key={idx} className="border-b border-slate-100">
                    <td className="py-2.5 text-slate-800">{it.label}</td>
                    <td className="py-2.5 text-right font-mono font-semibold text-navy-900 tabular-nums">
                      {(Number(it.priceThb) || 0).toLocaleString('th-TH')}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="pt-3 font-bold text-navy-900">ยอดรวมสุทธิ</td>
                  <td className="pt-3 text-right font-mono text-base font-bold text-blue-800 tabular-nums">
                    ฿{(Number(receiptTotal) || 0).toLocaleString('th-TH')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="md:col-span-5 p-5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col items-center text-center space-y-3">
            <p className="text-xs font-bold text-navy-900">สแกนชำระค่าซ่อมผ่าน PromptPay</p>
            {receiptQr && (
              <div className="p-3 bg-white border border-slate-200 rounded-xl">
                <QrCodeSvg value={receiptQr} size={152} label="MotoDiag PromptPay Receipt QR" />
              </div>
            )}
            <p className="font-mono text-sm font-bold text-navy-900 tabular-nums">
              ฿{(Number(receiptTotal) || 0).toLocaleString('th-TH')}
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
                ? 'รับชำระเงินเรียบร้อยแล้ว'
                : 'ยืนยันรับเงิน & ปิดบิล'}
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
            placeholder="กรอกเบอร์โทร 10 หลัก..."
            className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg w-44"
          />
          <button
            type="submit"
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
          >
            ค้นหาสถานะ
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
            ตัวอย่าง 1: 089-123-4567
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
            ตัวอย่าง 2: 081-987-6543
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
          <span>เปิดหน้าเช็กสถานะจริง</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {activePhone === '0891234567' ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Order & Masked Address */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">ORD-2569-018 · พัสดุอะไหล่</p>
            <h4 className="text-sm font-bold text-navy-900">Fluke 107 Digital Multimeter</h4>
            <p className="text-xs text-slate-600">
              ที่อยู่จัดส่ง (Privacy Mask): <span className="font-mono">88/1* ต.บาง** จ.นนทบุรี</span>
            </p>
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <p className="font-semibold">จัดส่งแล้ว (Flash Express)</p>
              <p className="font-mono mt-0.5">TH0149827361A</p>
            </div>
          </div>

          {/* Motorcycle Installment */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">CNT-2569-005 · สัญญาผ่อนรถ</p>
            <h4 className="text-sm font-bold text-navy-900">Honda PCX 160 ABS ปี 2023</h4>
            <p className="text-xs text-slate-600">
              ค่างวด <span className="font-mono font-bold text-navy-900 tabular-nums">฿2,850/เดือน</span> · ชำระแล้ว{' '}
              <span className="font-mono font-bold text-emerald-700 tabular-nums">
                {installmentPaidCount}/24 งวด
              </span>
            </p>
            <button
              type="button"
              disabled={installmentPaidCount >= 24}
              onClick={() => setInstallmentPaidCount((c) => Math.min(24, c + 1))}
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg disabled:opacity-40"
            >
              จำลองแจ้งชำระงวดที่ {installmentPaidCount + 1}
            </button>
          </div>

          {/* Code Rental Expiry */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <p className="text-xs font-mono text-slate-500">SUB-8841 · เช่าระบบรายเดือน</p>
            <h4 className="text-sm font-bold text-navy-900">Galaxy STAFF Service Pro</h4>
            <p className="text-xs text-slate-600">
              วันใช้งานคงเหลือ:{' '}
              <span className="font-mono font-bold text-blue-800 tabular-nums">
                {subDaysLeft} วัน
              </span>
            </p>
            <button
              type="button"
              onClick={() => setSubDaysLeft((d) => d + 30)}
              className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg"
            >
              จำลองต่ออายุ +30 วันทันที
            </button>
          </div>
        </div>
      ) : (
        <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-mono text-slate-500">REP-2569-024 · งานซ่อมส่งพัสดุ</p>
              <h4 className="text-base font-bold text-navy-900">
                บอร์ดแอร์ Inverter Daikin อาการโค้ด E7 พัดลมคอยล์ร้อนไม่หมุน
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                ช่างแจ้งราคาประเมินแล้ว:{' '}
                <strong className="font-mono text-blue-800 tabular-nums">฿1,450</strong> (รับประกันอะไหล่จุดเดิม 30 วัน)
              </p>
            </div>
            <span className="text-xs font-semibold text-amber-800">
              {repairDecision === 'WAITING'
                ? 'รอลูกค้ายืนยันตกลงซ่อม'
                : repairDecision === 'APPROVED'
                  ? 'ตกลงซ่อมแล้ว · บันทึกเลขพัสดุขาเข้าแล้ว'
                  : 'ยกเลิกการซ่อม'}
            </span>
          </div>

          {repairDecision === 'WAITING' && (
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <p className="text-xs text-slate-700">
                ที่อยู่สำหรับส่งพัสดุมาซ่อม (แสดงอัตโนมัติหลังแจ้งราคา):{' '}
                <strong>นาย โสภณวิชญ์ สุขสวัสดิ์ · ศูนย์ซ่อมอิเล็กทรอนิกส์ นนทบุรี (โทร 02-000-TECH (ฝ่ายปฏิบัติการกลาง))</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={inboundTracking}
                  onChange={(e) => setInboundTracking(e.target.value)}
                  placeholder="กรอกเลขพัสดุขาเข้า..."
                  className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg flex-1 min-w-[180px]"
                />
                <button
                  type="button"
                  onClick={() => setRepairDecision('APPROVED')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                >
                  ตกลงซ่อม &amp; ส่งเลขพัสดุ
                </button>
                <button
                  type="button"
                  onClick={() => setRepairDecision('CANCELLED')}
                  className="px-3 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg whitespace-nowrap"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}

          {repairDecision !== 'WAITING' && (
            <div className="flex items-center justify-between p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <span>
                {repairDecision === 'APPROVED'
                  ? `บันทึกการตกลงซ่อมพร้อมเลขพัสดุขาเข้า ${inboundTracking} เรียบร้อยแล้ว`
                  : 'บันทึกการยกเลิกคำขอซ่อมเรียบร้อยแล้ว'}
              </span>
              <button
                type="button"
                onClick={() => setRepairDecision('WAITING')}
                className="font-semibold underline ml-3 whitespace-nowrap"
              >
                ทดลองใหม่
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
    const clean = newSheetName.trim().replace(/[^a-zA-Z0-9ก-๙_-]/g, '_');
    if (!clean) return;
    if (sheets.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setSheetNotice(`มีชีตชื่อ "${clean}" อยู่แล้ว`);
      return;
    }
    const created: SandboxSheetRecord = {
      name: clean,
      isCore: false,
      headers: ['id', 'title', 'status', 'createdAt'],
      rows: [
        {
          id: `${clean.slice(0, 3).toUpperCase()}-001`,
          title: `รายการตัวอย่างในชีต ${clean}`,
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
      `สร้างชีตใหม่ "${clean}" และรัน ensureAllSheetsAndSort() แล้ว — 7 ชีตหลักอยู่ลำดับ 0–6 และชีตใหม่ต่อท้ายอัตโนมัติที่ลำดับ ${nextSorted.findIndex((s) => s.name === clean)}`
    );
  };

  const handleAddSampleRow = () => {
    const rowNum = activeSheet.rows.length + 1;
    const newRow: Record<string, string | number> = {};
    activeSheet.headers.forEach((h, idx) => {
      newRow[h] = idx === 0 ? `ROW-0${rowNum}` : `ข้อมูลจำลอง #${rowNum}`;
    });
    setSheets((prev) =>
      prev.map((s) =>
        s.name === activeSheet.name ? { ...s, rows: [...s.rows, newRow] } : s
      )
    );
    setSheetNotice(`เพิ่มข้อมูลแถวที่ ${rowNum} ลงชีต "${activeSheet.name}" สำเร็จ`);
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

  const sampleCodeSnippet = `// ตัวอย่างฟังก์ชันจัดเรียง 7 ชีตหลัก + รองรับชีตใหม่อัตโนมัติ (Code.gs)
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
            { id: 'sheets', label: `1. ตาราง ${sheets.length} ชีต & เพิ่มชีตใหม่` },
            { id: 'api', label: '2. ทดสอบ JSON API (doGet)' },
            { id: 'code', label: '3. โครงสร้าง Code.gs' },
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
              placeholder="ลองตั้งชื่อชีตใหม่ เช่น Warranty_Claims หรือ VIP_Members..."
              className="flex-1 min-w-[220px] px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>สร้างชีตใหม่ &amp; จัดเรียงอัตโนมัติ</span>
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
                Sheet: {activeSheet.name} ({activeSheet.rows.length} แถว)
              </p>
              <button
                type="button"
                onClick={handleAddSampleRow}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
                <span>เพิ่มแถวจำลอง</span>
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
              ตัวอย่างฟังก์ชันจัดเรียงชีตอัตโนมัติใน Code.gs (ชุดเต็มใช้งานจริงอยู่ในหน้าหลังบ้าน)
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
              <span>{copiedCode ? 'คัดลอกแล้ว' : 'คัดลอกตัวอย่างโค้ด'}</span>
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
                      : 'คัดลอกลิงก์แล้ว'
                    : isEn
                      ? 'Copy Demo Link'
                      : 'คัดลอกลิงก์ส่งลูกค้า'}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างทดลองเล่น"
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
              {currentConfig.code} · {currentConfig.name}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">{currentConfig.sandboxHint}</p>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Sandbox Mode · ข้อมูลจำลองปลอดภัย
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
                        กำลังวิเคราะห์ปัญหาหน้างานให้ใบงาน: {linkedAddonContext.context.job_id} (Linked Mode)
                      </p>
                      <p className="text-slate-700">
                        หมวดงาน: {linkedAddonContext.context.work_category} · อาการ: {linkedAddonContext.context.initial_symptom}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFieldDiagDrawerOpen(false)}
                      className="text-slate-500 hover:text-navy-900 font-medium"
                    >
                      ปิดแผงวิเคราะห์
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
                          สาเหตุเบื้องต้น: {sample.probableCauseTh}
                        </p>
                        <p className="text-slate-600">
                          จุดเช็กต่อ: {sample.checkpointsTh.join(' · ')}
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
                                      part_name: `ชุดอะไหล่/วัสดุตรวจเช็ก (${sample.systemTh})`,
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
                            ส่งผลวิเคราะห์กลับเข้าใบงาน {linkedAddonContext.context.job_id}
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
            สนใจซื้อซอร์สโค้ดขาดหรือเช่าใช้งานระบบพร้อมติดตั้งบนโดเมนของคุณเอง?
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
              <span>ดูแพ็กเกจขายขาด / เช่าระบบ</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

