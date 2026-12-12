import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileCheck2,
  Gauge,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Package,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Wrench,
} from 'lucide-react';
import {
  advanceWorkOrderStatus,
  appendWorkOrderLog,
  applyAddonSyncPayloadToStaffState,
  calculateWorkHoursAndOt,
  checkInStaff,
  checkOutStaff,
  closeWorkOrderWithSignOff,
  computeStaffDemoMetrics,
  createWorkOrder,
  DEFAULT_STAFF_TENANT_ID,
  formatCurrentTimeHHMM,
  loadStaffDemoState,
  recordPartTransaction,
  resetStaffDemoState,
  saveStaffDemoState,
  STAFF_DEMO_PIN,
  StaffLiveDemoState,
  StaffWorkOrder,
  StaffWorkOrderStatus,
  StaffWorkPriority,
  StaffWorkSystem,
  togglePmTaskCheck,
} from '../utils/staffLiveDemoLogic';
import {
  AddonSourceModule,
  AddonSyncPayload,
  DeepLinkLaunchContext,
} from '../types/addonBridge';
import {
  bindStandalonePayloadToJob,
  buildAddonDeepLink,
  decodePayloadFromUrl,
  deserializeAddonPayload,
  loadStandaloneAddonQueue,
  markStandaloneRecordLinked,
  StandaloneQueuedRecord,
} from '../utils/addonBridge';
import { AppLockScreen } from './AppLockScreen';
import { Phase1QaMockRunnerPanel } from './Phase1QaMockRunnerPanel';

type StaffDemoTab = 'dashboard' | 'workorders' | 'attendance' | 'inventory' | 'qa' | 'settings';

export interface GalaxyStaffLiveDemoProps {
  onLaunchAddon?: (
    module: AddonSourceModule,
    launch: DeepLinkLaunchContext,
    deepLinkUrl: string
  ) => void;
  incomingAddonPayload?: AddonSyncPayload | null;
  onConsumeIncomingPayload?: () => void;
}

function addHoursToHHMM(hhmm: string, hoursToAdd: number): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return '17:00';
  const totalMin =
    (Number(match[1]) * 60 + Number(match[2]) + Math.round(hoursToAdd * 60)) % (24 * 60);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function GalaxyStaffLiveDemo({
  onLaunchAddon,
  incomingAddonPayload,
  onConsumeIncomingPayload,
}: GalaxyStaffLiveDemoProps = {}) {
  const [demoState, setDemoState] = useState<StaffLiveDemoState>(() => loadStaffDemoState());
  const [isLocked, setIsLocked] = useState(true);
  const [activeStaffId, setActiveStaffId] = useState<string>(
    () => loadStaffDemoState().staffMembers[0]?.id ?? 'emp-01'
  );
  const [activeTab, setActiveTab] = useState<StaffDemoTab>('dashboard');
  const [confirmResetTarget, setConfirmResetTarget] = useState<'topbar' | 'settings' | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  // Add-on Bridge & Standalone Import state
  const [showSyncImportPanel, setShowSyncImportPanel] = useState(false);
  const [syncJsonInput, setSyncJsonInput] = useState('');
  const [syncTargetJobId, setSyncTargetJobId] = useState<string>(
    () => loadStaffDemoState().workOrders[0]?.id ?? ''
  );
  const [syncFeedback, setSyncFeedback] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [standaloneQueue, setStandaloneQueue] = useState<StandaloneQueuedRecord[]>(() =>
    loadStandaloneAddonQueue()
  );

  // Work Orders state
  const [workSubView, setWorkSubView] = useState<'orders' | 'pm'>('orders');
  const [statusFilter, setStatusFilter] = useState<'ALL' | StaffWorkOrderStatus>('ALL');
  const [systemFilter, setSystemFilter] = useState<'ALL' | StaffWorkSystem>('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [showNewOrderForm, setShowNewOrderForm] = useState(false);
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [newOrderTitle, setNewOrderTitle] = useState('');
  const [newOrderLocation, setNewOrderLocation] = useState('');
  const [newOrderSystem, setNewOrderSystem] = useState<StaffWorkSystem>('ระบบแอร์');
  const [newOrderPriority, setNewOrderPriority] = useState<StaffWorkPriority>('ด่วนมาก');
  const [newOrderAssignee, setNewOrderAssignee] = useState<string>('emp-02');
  const [logDrafts, setLogDrafts] = useState<Record<string, string>>({});
  const [closingCustomerDrafts, setClosingCustomerDrafts] = useState<Record<string, string>>({});
  const [closingSummaryDrafts, setClosingSummaryDrafts] = useState<Record<string, string>>({});
  const [closingFeedback, setClosingFeedback] = useState<Record<string, string>>({});

  // Attendance state
  const [selectedAttStaffId, setSelectedAttStaffId] = useState<string>('emp-01');
  const [attTimeInput, setAttTimeInput] = useState<string>('19:00');
  const [attNoteInput, setAttNoteInput] = useState<string>('');
  const [attFeedback, setAttFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Inventory state
  const [invSubView, setInvSubView] = useState<'stock' | 'history'>('stock');
  const [partFilter, setPartFilter] = useState<'ALL' | 'LOW'>('ALL');
  const [partSearch, setPartSearch] = useState('');
  const [showPartForm, setShowPartForm] = useState(false);
  const [trxMode, setTrxMode] = useState<'ISSUE' | 'RECEIVE'>('ISSUE');
  const [trxPartCode, setTrxPartCode] = useState<string>(
    demoState.spareParts[0]?.code ?? 'SP-EL-205'
  );
  const [trxQty, setTrxQty] = useState<string>('1');
  const [trxWorkOrderId, setTrxWorkOrderId] = useState<string>(demoState.workOrders[0]?.id ?? '');
  const [trxNote, setTrxNote] = useState<string>('');
  const [partFeedback, setPartFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  useEffect(() => {
    saveStaffDemoState(demoState);
  }, [demoState]);

  // Auto-consume inbound return payload from URL (?addon_sync=...) once on mount
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const encoded = params.get('addon_sync');
      if (!encoded) return;
      const decoded = decodePayloadFromUrl(encoded);
      if (decoded.ok && decoded.value) {
        setDemoState((prev) => {
          const outcome = applyAddonSyncPayloadToStaffState(
            prev,
            decoded.value,
            'ระบบซิงก์ผ่าน URL'
          );
          if (outcome.status === 'APPLIED') {
            setIsLocked(false);
            setActiveTab('workorders');
            if (outcome.jobId) setExpandedOrderId(outcome.jobId);
            setBannerNotice(`รับผลวิเคราะห์เข้าใบงาน ${outcome.jobId} อัตโนมัติแล้ว`);
          } else if (outcome.status === 'DUPLICATE_IGNORED') {
            setBannerNotice('ข้ามข้อมูลซ้ำอัตโนมัติ (Idempotency Check)');
          }
          return outcome.state;
        });
      }
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('addon_sync');
      window.history.replaceState({}, '', cleanUrl.toString());
    } catch {
      // Ignore URL parsing issues
    }
  }, []);

  const activeStaff = useMemo(
    () =>
      demoState.staffMembers.find((s) => s.id === activeStaffId) ??
      demoState.staffMembers[0],
    [activeStaffId, demoState.staffMembers]
  );

  // Auto-consume in-app linked payload returned from FieldDiag or OBD2 playground
  useEffect(() => {
    if (!incomingAddonPayload) return;
    setDemoState((prev) => {
      const outcome = applyAddonSyncPayloadToStaffState(
        prev,
        incomingAddonPayload,
        activeStaff?.name ?? 'ระบบซิงก์โมดูลเสริม'
      );
      setIsLocked(false);
      setActiveTab('workorders');
      setWorkSubView('orders');
      if (outcome.jobId) setExpandedOrderId(outcome.jobId);
      if (outcome.status === 'APPLIED') {
        setSyncFeedback({
          type: 'ok',
          text: `ซิงก์ผลเข้าใบงาน ${outcome.jobId} สำเร็จ (ลดการพิมพ์ซ้ำแล้ว)`,
        });
        setBannerNotice(`รับผลจากโมดูลเสริมเข้าใบงาน ${outcome.jobId} เรียบร้อย`);
      } else if (outcome.status === 'DUPLICATE_IGNORED') {
        setSyncFeedback({
          type: 'warn',
          text: outcome.summaryText || 'ตรวจพบการส่งซ้ำ ระบบข้ามให้อัตโนมัติ (Idempotency Check)',
        });
        setBannerNotice('ข้ามข้อมูลซ้ำอัตโนมัติ (Idempotency Check)');
      } else {
        setSyncFeedback({
          type: 'err',
          text: outcome.error || 'ไม่สามารถซิงก์ข้อมูลได้',
        });
      }
      return outcome.state;
    });
    onConsumeIncomingPayload?.();
  }, [incomingAddonPayload, onConsumeIncomingPayload, activeStaff?.name]);

  const metrics = useMemo(() => computeStaffDemoMetrics(demoState), [demoState]);

  const showNotice = (msg: string) => {
    setBannerNotice(msg);
    window.setTimeout(() => {
      setBannerNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const handleConfirmReset = () => {
    const fresh = resetStaffDemoState();
    setDemoState(fresh);
    setConfirmResetTarget(null);
    setStatusFilter('ALL');
    setSystemFilter('ALL');
    setOrderSearch('');
    setPartFilter('ALL');
    setPartSearch('');
    setExpandedOrderId(null);
    setShowNewOrderForm(false);
    setShowPartForm(false);
    setTrxPartCode(fresh.spareParts[0]?.code ?? '');
    setTrxWorkOrderId(fresh.workOrders[0]?.id ?? '');
    setAttFeedback(null);
    setPartFeedback(null);
    showNotice('รีเซ็ตข้อมูลเดโมกลับเป็นค่าเริ่มต้นแล้ว');
  };

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return demoState.workOrders.filter((order) => {
      if (statusFilter !== 'ALL' && order.status !== statusFilter) return false;
      if (systemFilter !== 'ALL' && order.system !== systemFilter) return false;
      if (q) {
        const hay = `${order.id} ${order.title} ${order.location} ${order.assigneeName} ${order.system}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [demoState.workOrders, orderSearch, statusFilter, systemFilter]);

  const selectedAttStaff = useMemo(
    () =>
      demoState.staffMembers.find((s) => s.id === selectedAttStaffId) ??
      demoState.staffMembers[0],
    [demoState.staffMembers, selectedAttStaffId]
  );

  const activeAttendanceLogForSelected = useMemo(
    () =>
      demoState.attendanceLogs.find(
        (l) => l.staffId === selectedAttStaff?.id && l.status === 'ON_DUTY'
      ) ?? null,
    [demoState.attendanceLogs, selectedAttStaff]
  );

  const previewHours = useMemo(() => {
    if (!activeAttendanceLogForSelected || !selectedAttStaff) return null;
    return calculateWorkHoursAndOt(
      activeAttendanceLogForSelected.checkInTime,
      attTimeInput,
      selectedAttStaff.standardHours
    );
  }, [activeAttendanceLogForSelected, attTimeInput, selectedAttStaff]);

  const filteredParts = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    return demoState.spareParts.filter((p) => {
      const isLow = p.stock <= p.minStock;
      if (partFilter === 'LOW' && !isLow) return false;
      if (q) {
        const hay = `${p.code} ${p.name} ${p.category} ${p.locationShelf}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [demoState.spareParts, partFilter, partSearch]);

  const handleSelectAttStaff = (staffId: string) => {
    setSelectedAttStaffId(staffId);
    setAttFeedback(null);
    const member = demoState.staffMembers.find((s) => s.id === staffId);
    const onDuty = demoState.attendanceLogs.find(
      (l) => l.staffId === staffId && l.status === 'ON_DUTY'
    );
    if (member) {
      setAttTimeInput(onDuty ? addHoursToHHMM(member.shiftEnd, 2) : member.shiftStart);
    }
  };

  const handleCreateOrder = (e: FormEvent) => {
    e.preventDefault();
    if (!newOrderTitle.trim()) return;
    const next = createWorkOrder(demoState, {
      title: newOrderTitle,
      location: newOrderLocation,
      system: newOrderSystem,
      priority: newOrderPriority,
      assigneeId: newOrderAssignee,
      reportedBy: activeStaff?.name ?? 'หัวหน้าช่างอาคาร',
    });
    setDemoState(next);
    setExpandedOrderId(next.workOrders[0]?.id ?? null);
    setNewOrderTitle('');
    setNewOrderLocation('');
    setShowNewOrderForm(false);
    showNotice(`เปิดใบงาน ${next.workOrders[0]?.id} เรียบร้อย`);
  };

  const handleAdvanceOrder = (orderId: string) => {
    const next = advanceWorkOrderStatus(
      demoState,
      orderId,
      activeStaff?.name ?? 'ช่างสมชาย ใจดี'
    );
    setDemoState(next);
    const updated = next.workOrders.find((w) => w.id === orderId);
    if (updated) {
      showNotice(`อัปเดต ${orderId} เป็น "${updated.status}" แล้ว`);
    }
  };

  const handleAddOrderLog = (e: FormEvent, orderId: string) => {
    e.preventDefault();
    const note = (logDrafts[orderId] ?? '').trim();
    if (!note) return;
    setDemoState((prev) =>
      appendWorkOrderLog(prev, orderId, activeStaff?.name ?? 'ช่างสมชาย ใจดี', note)
    );
    setLogDrafts((prev) => ({ ...prev, [orderId]: '' }));
    showNotice(`เพิ่มบันทึกใน ${orderId} แล้ว`);
  };

  const handleOpenAddonForOrder = async (
    order: StaffWorkOrder,
    module: AddonSourceModule,
    copyLinkOnly = false
  ) => {
    const origin =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://web-staging-del-7ke.pages.dev';
    const pathname =
      typeof window !== 'undefined' && window.location.pathname
        ? window.location.pathname
        : '/';
    const targetBaseUrl =
      module === 'obd2'
        ? `${origin}${pathname}?demo=motodiag-ecu`
        : `${origin}${pathname}?demo=galaxy-staff`;
    const returnUrl = `${origin}${pathname}?demo=galaxy-staff`;

    const context = {
      tenant_id: demoState.tenantId || DEFAULT_STAFF_TENANT_ID,
      job_id: order.id,
      work_category: order.system,
      asset_type: module === 'obd2' ? 'รถจักรยานยนต์ / ยานยนต์' : order.system,
      initial_symptom: order.title,
      asset_label: order.location,
      location: order.location,
    };

    const linkRes = buildAddonDeepLink({
      targetBaseUrl,
      sourceModule: module,
      context,
      returnUrl,
      allowedTargetOrigins: [origin],
      allowedReturnOrigins: [origin],
    });

    if (!linkRes.ok || !linkRes.value) {
      showNotice(linkRes.error || 'ไม่สามารถสร้าง Deep Link ได้');
      return;
    }

    if (copyLinkOnly || !onLaunchAddon) {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(linkRes.value);
        }
      } catch {
        // Ignore clipboard restriction
      }
      showNotice(`คัดลอก Deep Link สำหรับใบงาน ${order.id} แล้ว`);
      return;
    }

    onLaunchAddon(
      module,
      {
        mode: 'linked',
        source_module: module,
        context,
        return_url: returnUrl,
      },
      linkRes.value
    );
  };

  const handleImportSharedJson = (e: FormEvent) => {
    e.preventDefault();
    const parsed = deserializeAddonPayload(syncJsonInput);
    if (!parsed.ok || !parsed.value) {
      setSyncFeedback({ type: 'err', text: parsed.error || 'รูปแบบ JSON ไม่ถูกต้อง' });
      return;
    }

    let payloadToApply = parsed.value;
    if (payloadToApply.meta.mode === 'standalone' || !payloadToApply.context.job_id) {
      if (!syncTargetJobId) {
        setSyncFeedback({
          type: 'err',
          text: 'กรุณาเลือกใบงานปลายทาง (job_id) สำหรับผูกข้อมูล Standalone',
        });
        return;
      }
      const bound = bindStandalonePayloadToJob(payloadToApply, {
        tenant_id: demoState.tenantId || DEFAULT_STAFF_TENANT_ID,
        job_id: syncTargetJobId,
      });
      if (!bound.ok || !bound.value) {
        setSyncFeedback({ type: 'err', text: bound.error || 'ไม่สามารถผูกใบงานได้' });
        return;
      }
      payloadToApply = bound.value;
    }

    const outcome = applyAddonSyncPayloadToStaffState(
      demoState,
      payloadToApply,
      activeStaff?.name ?? 'ช่างสมชาย ใจดี'
    );
    if (outcome.status === 'APPLIED') {
      setDemoState(outcome.state);
      setSyncJsonInput('');
      if (outcome.jobId) setExpandedOrderId(outcome.jobId);
      setSyncFeedback({
        type: 'ok',
        text: `นำเข้าข้อมูลเข้าใบงาน ${outcome.jobId} สำเร็จแล้ว`,
      });
      showNotice(`นำเข้าผลตรวจเข้าใบงาน ${outcome.jobId} แล้ว`);
    } else if (outcome.status === 'DUPLICATE_IGNORED') {
      setSyncFeedback({
        type: 'warn',
        text: outcome.summaryText || 'ข้อมูลซ้ำถูกข้ามโดย Idempotency Check',
      });
    } else {
      setSyncFeedback({ type: 'err', text: outcome.error || 'นำเข้าข้อมูลไม่สำเร็จ' });
    }
  };

  const handleBindStandaloneRecord = (record: StandaloneQueuedRecord) => {
    const targetJob = syncTargetJobId || demoState.workOrders[0]?.id;
    if (!targetJob) return;
    const bound = bindStandalonePayloadToJob(record.payload, {
      tenant_id: demoState.tenantId || DEFAULT_STAFF_TENANT_ID,
      job_id: targetJob,
    });
    if (!bound.ok || !bound.value) {
      setSyncFeedback({ type: 'err', text: bound.error || 'ผูกใบงานไม่สำเร็จ' });
      return;
    }
    const outcome = applyAddonSyncPayloadToStaffState(
      demoState,
      bound.value,
      activeStaff?.name ?? 'ช่างสมชาย ใจดี'
    );
    if (outcome.status === 'APPLIED' || outcome.status === 'DUPLICATE_IGNORED') {
      setDemoState(outcome.state);
      setStandaloneQueue(markStandaloneRecordLinked(record.payload.meta.event_id, targetJob));
      setExpandedOrderId(targetJob);
      setSyncFeedback({
        type: outcome.status === 'APPLIED' ? 'ok' : 'warn',
        text:
          outcome.status === 'APPLIED'
            ? `ผูกเคส Standalone เข้าใบงาน ${targetJob} เรียบร้อย`
            : 'เคสนี้เคยผูกเข้าใบงานแล้ว (Idempotency Check)',
      });
    } else {
      setSyncFeedback({ type: 'err', text: outcome.error || 'ไม่สามารถนำเข้าได้' });
    }
  };

  const handleAttendanceSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedAttStaff) return;

    if (activeAttendanceLogForSelected) {
      const res = checkOutStaff(
        demoState,
        activeAttendanceLogForSelected.id,
        attTimeInput,
        attNoteInput
      );
      if (res.error) {
        setAttFeedback({ type: 'err', text: res.error });
        return;
      }
      setDemoState(res.state);
      const calc = calculateWorkHoursAndOt(
        activeAttendanceLogForSelected.checkInTime,
        attTimeInput,
        selectedAttStaff.standardHours
      );
      setAttNoteInput('');
      setAttFeedback({
        type: 'ok',
        text: `ออกงาน ${selectedAttStaff.name} (${attTimeInput} น.) · ปกติ ${calc.regularHours} ชม. / OT ${calc.otHours} ชม.`,
      });
    } else {
      const res = checkInStaff(demoState, selectedAttStaff.id, attTimeInput, attNoteInput);
      if (res.error) {
        setAttFeedback({ type: 'err', text: res.error });
        return;
      }
      setDemoState(res.state);
      setAttNoteInput('');
      setAttTimeInput(addHoursToHHMM(selectedAttStaff.shiftEnd, 2));
      setAttFeedback({
        type: 'ok',
        text: `เข้างาน ${selectedAttStaff.name} (${attTimeInput} น.) เรียบร้อย`,
      });
    }
  };

  const handlePartSubmit = (e: FormEvent) => {
    e.preventDefault();
    const res = recordPartTransaction(demoState, {
      partCode: trxPartCode,
      type: trxMode,
      quantity: Number(trxQty),
      actorName: activeStaff?.name ?? 'ช่างสมชาย ใจดี',
      workOrderId: trxMode === 'ISSUE' ? trxWorkOrderId : undefined,
      note: trxNote,
    });
    if (res.error) {
      setPartFeedback({ type: 'err', text: res.error });
      return;
    }
    setDemoState(res.state);
    setTrxQty('1');
    setTrxNote('');
    setShowPartForm(false);
    showNotice(
      trxMode === 'ISSUE'
        ? `เบิกอะไหล่ ${trxPartCode} จำนวน ${trxQty} รายการแล้ว`
        : `รับเข้าสต็อก ${trxPartCode} จำนวน ${trxQty} รายการแล้ว`
    );
  };

  const handleQuickPartMove = (partCode: string, type: 'ISSUE' | 'RECEIVE', quantity: number) => {
    const res = recordPartTransaction(demoState, {
      partCode,
      type,
      quantity,
      actorName: activeStaff?.name ?? 'ช่างสมชาย ใจดี',
      note: type === 'ISSUE' ? 'เบิกใช้งานหน้างาน' : 'รับเข้าเติมสต็อก',
    });
    if (res.error) {
      setPartFeedback({ type: 'err', text: res.error });
      return;
    }
    setDemoState(res.state);
    setPartFeedback(null);
    showNotice(
      type === 'ISSUE'
        ? `เบิก ${partCode} (-${quantity}) แล้ว`
        : `รับเข้า ${partCode} (+${quantity}) แล้ว`
    );
  };

  if (isLocked) {
    return (
      <AppLockScreen
        staffMembers={demoState.staffMembers}
        selectedStaffId={activeStaffId}
        onSelectStaffId={setActiveStaffId}
        onUnlock={(staffId) => {
          setActiveStaffId(staffId);
          handleSelectAttStaff(staffId);
          setIsLocked(false);
        }}
      />
    );
  }

  // Donut chart geometry
  const donutRadius = 42;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const totalForChart = Math.max(metrics.totalOrders, 1);
  const doneLen = (metrics.completedOrders / totalForChart) * donutCircumference;
  const inProgLen = (metrics.inProgressOrders / totalForChart) * donutCircumference;
  const pendingLen = (metrics.pendingOrders / totalForChart) * donutCircumference;
  const maxHoursChart = Math.max(
    10,
    ...metrics.hoursByStaff.map((h) => h.regularHours + h.otHours)
  );

  return (
    <div data-testid="galaxy-staff-live-demo" className="space-y-5">
      {/* Clean Single-Row Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5 min-w-0">
          <select
            aria-label="เลือกผู้ใช้งาน"
            value={activeStaff?.id ?? ''}
            onChange={(e) => {
              setActiveStaffId(e.target.value);
              handleSelectAttStaff(e.target.value);
            }}
            className="px-3 py-1.5 text-sm font-semibold text-navy-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-navy-900"
          >
            {demoState.staffMembers.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.role})
              </option>
            ))}
          </select>
          {activeStaff && (
            <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
              {activeStaff.shiftLabel}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="lock-staff-demo-btn"
            onClick={() => setIsLocked(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>ล็อก PIN</span>
          </button>

          {confirmResetTarget === 'topbar' ? (
            <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 bg-red-50 border border-red-200 rounded-lg">
              <span className="text-xs font-medium text-red-800 whitespace-nowrap">
                รีเซ็ตข้อมูลเดโม?
              </span>
              <button
                type="button"
                data-testid="confirm-reset-topbar-btn"
                onClick={handleConfirmReset}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
              >
                ยืนยัน
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetTarget(null)}
                className="px-2 py-1 text-xs text-slate-600 hover:text-navy-900 whitespace-nowrap"
              >
                ยกเลิก
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="topbar-reset-demo-btn"
              title="รีเซ็ตข้อมูลเดโมกลับเป็นค่าเริ่มต้น"
              onClick={() => setConfirmResetTarget('topbar')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>รีเซ็ตเดโม</span>
            </button>
          )}
        </div>
      </div>

      {/* Clean Underline Tab Navigation */}
      <nav
        aria-label="เมนูระบบปฏิบัติงานช่าง"
        className="flex items-center gap-1 sm:gap-2 border-b border-slate-200 overflow-x-auto -mt-2"
      >
        {(
          [
            { id: 'dashboard', label: 'ภาพรวม', icon: BarChart3, count: null },
            { id: 'workorders', label: 'ใบงานซ่อม', icon: Wrench, count: String(metrics.totalOrders) },
            {
              id: 'attendance',
              label: 'ลงเวลา & OT',
              icon: Clock,
              count: `${metrics.onDutyCount}/${metrics.totalStaff}`,
            },
            {
              id: 'inventory',
              label: 'คลังอะไหล่',
              icon: Package,
              count: metrics.lowStockPartsCount > 0 ? `ต่ำ ${metrics.lowStockPartsCount}` : null,
            },
            { id: 'qa', label: 'ทดสอบ E2E & UAT', icon: ClipboardCheck, count: '5 ขั้น' },
            { id: 'settings', label: 'ตั้งค่า', icon: Settings, count: null },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`staff-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 -mb-px ${
                active
                  ? 'border-navy-900 text-navy-900'
                  : 'border-transparent text-slate-500 hover:text-navy-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.count && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    tab.id === 'inventory' && metrics.lowStockPartsCount > 0
                      ? 'text-red-700'
                      : 'text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet Feedback Bar */}
      {bannerNotice && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2"
        >
          <span>{bannerNotice}</span>
          <button
            type="button"
            onClick={() => setBannerNotice(null)}
            className="text-emerald-700 hover:underline font-semibold whitespace-nowrap"
          >
            ปิด
          </button>
        </div>
      )}

      {/* ====================================================================
          TAB 1: OVERVIEW DASHBOARD (CLEAN, AIRY, ACTIONABLE)
      ==================================================================== */}
      {activeTab === 'dashboard' && (
        <div data-testid="staff-dashboard-view" className="space-y-6">
          {/* Flat 4-Metric Summary Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-slate-200 overflow-hidden">
            <button
              type="button"
              onClick={() => setActiveTab('workorders')}
              className="p-4 text-left hover:bg-slate-50 transition-colors"
            >
              <p className="text-xs text-slate-500">ใบงานซ่อมทั้งหมด</p>
              <p className="font-mono text-2xl font-bold text-navy-900 tabular-nums mt-1">
                {metrics.totalOrders}
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                รอ {metrics.pendingOrders} · ทำอยู่ {metrics.inProgressOrders} · เสร็จ {metrics.completedOrders}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className="p-4 text-left hover:bg-slate-50 transition-colors"
            >
              <p className="text-xs text-slate-500">ช่างกำลังเข้ากะ</p>
              <p className="font-mono text-2xl font-bold text-navy-900 tabular-nums mt-1">
                {metrics.onDutyCount}
                <span className="text-sm font-normal text-slate-400">/{metrics.totalStaff}</span>
              </p>
              <p className="text-xs text-amber-700 font-mono font-medium tabular-nums mt-1">
                OT สะสม {metrics.totalOtHours} ชม.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setPartFilter('LOW');
                setActiveTab('inventory');
              }}
              className="p-4 text-left hover:bg-slate-50 transition-colors"
            >
              <p className="text-xs text-slate-500">อะไหล่สต็อกต่ำ</p>
              <p
                className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
                  metrics.lowStockPartsCount > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {metrics.lowStockPartsCount}
                <span className="text-sm font-normal text-slate-400">/{metrics.totalParts}</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {metrics.lowStockPartsCount > 0 ? 'กดเพื่อเติมสต็อก' : 'สต็อกปกติทุกรายการ'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setWorkSubView('pm');
                setActiveTab('workorders');
              }}
              className="p-4 text-left hover:bg-slate-50 transition-colors"
            >
              <p className="text-xs text-slate-500">แผน PM เดือนนี้</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {metrics.pmCompletionPct}%
              </p>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                เสร็จ {metrics.pmDoneCount} จาก {metrics.pmTotalCount} หัวข้อ
              </p>
            </button>
          </div>

          {/* 2-Column Clean Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Work Order Status */}
            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-navy-900">สถานะใบงานซ่อม</h4>
                <button
                  type="button"
                  onClick={() => setActiveTab('workorders')}
                  className="text-xs font-medium text-blue-800 hover:underline whitespace-nowrap"
                >
                  ดูทั้งหมด
                </button>
              </div>

              <div className="flex items-center gap-6">
                <svg
                  viewBox="0 0 110 110"
                  className="w-28 h-28 shrink-0"
                  role="img"
                  aria-label={`ปิดงานแล้ว ${metrics.completionRatePct} เปอร์เซ็นต์`}
                >
                  <circle
                    cx="55"
                    cy="55"
                    r={donutRadius}
                    fill="none"
                    stroke="#F1F5F9"
                    strokeWidth="12"
                  />
                  <circle
                    cx="55"
                    cy="55"
                    r={donutRadius}
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="12"
                    strokeDasharray={`${doneLen} ${donutCircumference}`}
                    strokeDashoffset={0}
                    transform="rotate(-90 55 55)"
                  />
                  <circle
                    cx="55"
                    cy="55"
                    r={donutRadius}
                    fill="none"
                    stroke="#1D4ED8"
                    strokeWidth="12"
                    strokeDasharray={`${inProgLen} ${donutCircumference}`}
                    strokeDashoffset={-doneLen}
                    transform="rotate(-90 55 55)"
                  />
                  <circle
                    cx="55"
                    cy="55"
                    r={donutRadius}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="12"
                    strokeDasharray={`${pendingLen} ${donutCircumference}`}
                    strokeDashoffset={-(doneLen + inProgLen)}
                    transform="rotate(-90 55 55)"
                  />
                  <text
                    x="55"
                    y="53"
                    textAnchor="middle"
                    className="fill-slate-900 font-mono text-[16px] font-bold"
                  >
                    {metrics.completionRatePct}%
                  </text>
                  <text
                    x="55"
                    y="66"
                    textAnchor="middle"
                    className="fill-slate-400 text-[9px]"
                  >
                    เสร็จสิ้น
                  </text>
                </svg>

                <div className="flex-1 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-amber-800 font-medium">รอดำเนินการ</span>
                    <span className="font-mono font-semibold text-navy-900 tabular-nums">
                      {metrics.pendingOrders}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-blue-800 font-medium">กำลังดำเนินการ</span>
                    <span className="font-mono font-semibold text-navy-900 tabular-nums">
                      {metrics.inProgressOrders}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-700 font-medium">ดำเนินการเสร็จสิ้น</span>
                    <span className="font-mono font-semibold text-navy-900 tabular-nums">
                      {metrics.completedOrders}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                {metrics.ordersBySystem.map((sys) => (
                  <div key={sys.system}>
                    <p className="text-[11px] text-slate-500">{sys.system}</p>
                    <p className="font-mono text-sm font-bold text-navy-900 tabular-nums mt-0.5">
                      {sys.total} งาน
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Hours & OT per Technician */}
            <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-navy-900">ชั่วโมงทำงานและ OT ทีมช่าง</h4>
                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  className="text-xs font-medium text-blue-800 hover:underline whitespace-nowrap"
                >
                  ลงเวลา
                </button>
              </div>

              <div className="space-y-3.5">
                {metrics.hoursByStaff.map((row) => {
                  const regPct = Math.min(100, (row.regularHours / maxHoursChart) * 100);
                  const otPct = Math.min(100 - regPct, (row.otHours / maxHoursChart) * 100);
                  return (
                    <div key={row.staffId} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-navy-900 truncate">
                          {row.staffName}
                          {row.isOnDuty && (
                            <span className="ml-1.5 text-emerald-700 font-normal">· เข้ากะ</span>
                          )}
                        </span>
                        <span className="font-mono text-slate-600 tabular-nums shrink-0">
                          {row.regularHours} ชม.
                          {row.otHours > 0 && (
                            <span className="text-amber-700 font-semibold">
                              {' '}
                              + OT {row.otHours}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex">
                        <div className="h-full bg-navy-900" style={{ width: `${regPct}%` }} />
                        <div className="h-full bg-amber-500" style={{ width: `${otPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Low-Stock Action List (only shows items needing attention, or clean summary) */}
          <div className="p-5 rounded-xl border border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-navy-900">อะไหล่ใกล้หมดที่ต้องติดตาม</h4>
              <button
                type="button"
                onClick={() => setActiveTab('inventory')}
                className="text-xs font-medium text-blue-800 hover:underline whitespace-nowrap"
              >
                จัดการคลังอะไหล่
              </button>
            </div>

            {metrics.lowStockPartsCount === 0 ? (
              <p className="text-xs text-emerald-700">
                อะไหล่ทุกรายการมีสต็อกสูงกว่าเกณฑ์ขั้นต่ำเรียบร้อยแล้ว
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {demoState.spareParts
                  .filter((p) => p.stock <= p.minStock)
                  .map((part) => (
                    <div
                      key={part.code}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-navy-900 truncate">{part.name}</p>
                        <p className="text-slate-500 font-mono tabular-nums mt-0.5">
                          {part.code} · เหลือ{' '}
                          <strong className="text-red-700">
                            {part.stock} {part.unit}
                          </strong>{' '}
                          (ขั้นต่ำ {part.minStock})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleQuickPartMove(part.code, 'RECEIVE', 5)}
                        className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                      >
                        รับเข้า +5
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2: WORK ORDERS & PM (CLEAN UNIFIED LIST)
      ==================================================================== */}
      {activeTab === 'workorders' && (
        <div data-testid="staff-workorders-view" className="space-y-4">
          {/* Clean Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setWorkSubView('orders')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  workSubView === 'orders'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                ใบงานซ่อม ({demoState.workOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setWorkSubView('pm')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  workSubView === 'pm'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                แผน PM ({metrics.pmCompletionPct}%)
              </button>
            </div>

            {workSubView === 'orders' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="toggle-sync-import-btn"
                  onClick={() => {
                    setStandaloneQueue(loadStandaloneAddonQueue());
                    setShowSyncImportPanel((v) => !v);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {showSyncImportPanel
                      ? 'ปิดแผงซิงก์โมดูล'
                      : `ซิงก์ผล / ผูก Standalone (${standaloneQueue.filter((q) => q.status === 'UNBOUND').length})`}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="toggle-new-workorder-btn"
                  onClick={() => setShowNewOrderForm((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showNewOrderForm ? 'ปิดฟอร์ม' : 'แจ้งซ่อมใหม่'}</span>
                </button>
              </div>
            )}
          </div>

          {workSubView === 'orders' ? (
            <>
              {showSyncImportPanel && (
                <div
                  data-testid="staff-addon-sync-panel"
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-navy-900">
                        รับผลจากโมดูลเสริม (Shared JSON v1.0 · Idempotency Check)
                      </p>
                      <p className="text-slate-600">
                        ผูกเคสด่วนที่ทำในโหมด Standalone เข้ากับใบงาน หรือวาง JSON ที่ส่งออกจากแอปวิเคราะห์หน้างาน / OBD2
                      </p>
                    </div>
                    <select
                      aria-label="เลือกใบงานปลายทางสำหรับผูก Standalone"
                      value={syncTargetJobId}
                      onChange={(e) => setSyncTargetJobId(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg font-mono text-xs"
                    >
                      {demoState.workOrders.map((w) => (
                        <option key={w.id} value={w.id}>
                          ผูกเข้า: {w.id} · {w.title.slice(0, 26)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {standaloneQueue.filter((q) => q.status === 'UNBOUND').length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <p className="font-semibold text-slate-700">
                        เคส Standalone ที่รอผูกใบงาน (
                        {standaloneQueue.filter((q) => q.status === 'UNBOUND').length})
                      </p>
                      {standaloneQueue
                        .filter((q) => q.status === 'UNBOUND')
                        .map((rec) => (
                          <div
                            key={rec.payload.meta.event_id}
                            className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-white border border-slate-200 rounded-lg"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-navy-900 truncate">
                                {'obd2' in rec.payload
                                  ? `OBD2 · ${rec.payload.obd2.vehicle_label || rec.payload.context.asset_type}`
                                  : `วิเคราะห์หน้างาน · ${rec.payload.field_diag.preliminary_cause}`}
                              </p>
                              <p className="font-mono text-[11px] text-slate-500">
                                event: {rec.payload.meta.event_id.slice(0, 8)} ·{' '}
                                {rec.payload.context.work_category}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleBindStandaloneRecord(rec)}
                              className="px-3 py-1.5 font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
                            >
                              ผูกเข้า {syncTargetJobId}
                            </button>
                          </div>
                        ))}
                    </div>
                  )}

                  <form onSubmit={handleImportSharedJson} className="space-y-2 pt-2 border-t border-slate-200">
                    <textarea
                      rows={3}
                      value={syncJsonInput}
                      onChange={(e) => setSyncJsonInput(e.target.value)}
                      placeholder='วาง Shared JSON Payload ที่คัดลอกจากโมดูลวิเคราะห์หน้างาน หรือ OBD2 ที่นี่...'
                      className="w-full p-2.5 font-mono text-[11px] bg-white border border-slate-300 rounded-lg"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {syncFeedback ? (
                        <p
                          role="status"
                          className={`font-semibold ${
                            syncFeedback.type === 'ok'
                              ? 'text-emerald-700'
                              : syncFeedback.type === 'warn'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {syncFeedback.text}
                        </p>
                      ) : (
                        <span className="text-slate-500">
                          ตรวจเช็ก schema_version, tenant_id และ idempotency_key อัตโนมัติ
                        </span>
                      )}
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                      >
                        ตรวจสอบ &amp; นำเข้า JSON
                      </button>
                    </div>
                  </form>
                </div>
              )}
              {showNewOrderForm && (
                <form
                  onSubmit={handleCreateOrder}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input
                      type="text"
                      required
                      value={newOrderTitle}
                      onChange={(e) => setNewOrderTitle(e.target.value)}
                      placeholder="ระบุอาการเสีย เช่น แอร์ห้องประชุมไม่เย็น..."
                      className="sm:col-span-5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={newOrderLocation}
                      onChange={(e) => setNewOrderLocation(e.target.value)}
                      placeholder="สถานที่ เช่น อาคาร A ชั้น 6"
                      className="sm:col-span-3 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                    <select
                      value={newOrderSystem}
                      onChange={(e) => setNewOrderSystem(e.target.value as StaffWorkSystem)}
                      className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="ระบบแอร์">ระบบแอร์</option>
                      <option value="ระบบไฟฟ้า">ระบบไฟฟ้า</option>
                      <option value="ซ่อมบำรุงอาคาร">ซ่อมบำรุงอาคาร</option>
                    </select>
                    <select
                      value={newOrderPriority}
                      onChange={(e) => setNewOrderPriority(e.target.value as StaffWorkPriority)}
                      className="sm:col-span-2 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="ด่วนมาก">ด่วนมาก</option>
                      <option value="ปกติ">ปกติ</option>
                      <option value="ตามแผน">ตามแผน</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label="มอบหมายช่าง"
                      value={newOrderAssignee}
                      onChange={(e) => setNewOrderAssignee(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {demoState.staffMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          มอบหมาย: {m.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                    >
                      บันทึกใบงาน
                    </button>
                  </div>
                </form>
              )}

              {/* Compact Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: 'ทั้งหมด' },
                      { id: 'รอดำเนินการ', label: 'รอดำเนินการ' },
                      { id: 'กำลังดำเนินการ', label: 'กำลังทำ' },
                      { id: 'ดำเนินการเสร็จสิ้น', label: 'เสร็จสิ้น' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setStatusFilter(btn.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                        statusFilter === btn.id
                          ? 'bg-navy-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                  <select
                    aria-label="กรองระบบ"
                    value={systemFilter}
                    onChange={(e) =>
                      setSystemFilter(e.target.value as 'ALL' | StaffWorkSystem)
                    }
                    className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="ALL">ทุกระบบ</option>
                    <option value="ระบบแอร์">ระบบแอร์</option>
                    <option value="ระบบไฟฟ้า">ระบบไฟฟ้า</option>
                    <option value="ซ่อมบำรุงอาคาร">ซ่อมบำรุงอาคาร</option>
                  </select>

                  <div className="relative flex-1 sm:w-48">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="ค้นหาใบงาน..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              {/* Unified Divided List (No Card-in-Card Clutter) */}
              {filteredOrders.length === 0 ? (
                <div className="p-8 text-center border border-slate-200 rounded-xl space-y-2">
                  <p className="text-sm text-slate-600">ไม่พบใบงานตามเงื่อนไขที่เลือก</p>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('ALL');
                      setSystemFilter('ALL');
                      setOrderSearch('');
                    }}
                    className="text-xs font-semibold text-blue-800 hover:underline"
                  >
                    แสดงทั้งหมด
                  </button>
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl bg-white divide-y divide-slate-200 overflow-hidden">
                  {filteredOrders.map((order) => {
                    const isExpanded = expandedOrderId === order.id;
                    const statusColor =
                      order.status === 'ดำเนินการเสร็จสิ้น'
                        ? 'text-emerald-700'
                        : order.status === 'กำลังดำเนินการ'
                          ? 'text-blue-800'
                          : 'text-amber-700';

                    return (
                      <div key={order.id} data-testid={`workorder-card-${order.id}`}>
                        <div className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors">
                          <div className="space-y-1 min-w-0 flex-1">
                            <p className="text-sm font-semibold text-navy-900">{order.title}</p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                                {order.id}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{order.location}</span>
                              <span aria-hidden="true">·</span>
                              <span>{order.system}</span>
                              <span aria-hidden="true">·</span>
                              <span>{order.assigneeName}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className={`text-xs font-semibold whitespace-nowrap ${statusColor}`}>
                              {order.status}
                            </span>

                            {order.status !== 'ดำเนินการเสร็จสิ้น' && (
                              <button
                                type="button"
                                data-testid={`advance-order-${order.id}`}
                                onClick={() => handleAdvanceOrder(order.id)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
                              >
                                {order.status === 'รอดำเนินการ' ? (
                                  <span>รับงาน</span>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>ปิดงาน</span>
                                  </>
                                )}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId((prev) =>
                                  prev === order.id ? null : order.id
                                )
                              }
                              aria-label="ดูประวัติอัปเดตงาน"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-navy-900 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                            >
                              <span>ประวัติ ({order.logs.length})</span>
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="px-4 pb-4 pt-3 bg-slate-50 border-t border-slate-100 space-y-3">
                            {/* Deep Link Launchers to Field Diagnostic & OBD2 Modules */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 text-xs">
                              <span className="font-semibold text-slate-600">
                                เปิดโมดูลเสริมพร้อมส่งใบงาน {order.id}:
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  data-testid={`launch-field-diag-${order.id}`}
                                  onClick={() => void handleOpenAddonForOrder(order, 'field_diag')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>เปิดวิเคราะห์หน้างาน</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`launch-obd2-${order.id}`}
                                  onClick={() => void handleOpenAddonForOrder(order, 'obd2')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap"
                                >
                                  <Gauge className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                                  <span>เปิดสแกน OBD2</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleOpenAddonForOrder(order, 'field_diag', true)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1.5 font-medium text-slate-600 hover:text-navy-900 whitespace-nowrap"
                                >
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  <span>คัดลอก Deep Link</span>
                                </button>
                              </div>
                            </div>

                            {/* Attached Add-on Sync Results Summary (Reduces retyping on job close) */}
                            {order.addonResults && order.addonResults.length > 0 && (
                              <div
                                data-testid={`order-addon-results-${order.id}`}
                                className="p-3 rounded-lg bg-white border border-blue-200 space-y-2 text-xs"
                              >
                                <p className="font-semibold text-blue-900">
                                  ผลตรวจจากโมดูลเสริมที่เชื่อมเข้าใบงานแล้ว ({order.addonResults.length} รายการ)
                                </p>
                                {order.recommendedPartsChecklist &&
                                  order.recommendedPartsChecklist.length > 0 && (
                                    <p className="text-slate-700">
                                      <strong className="text-navy-900">อะไหล่/รายการแนะนำ:</strong>{' '}
                                      {order.recommendedPartsChecklist.join(' · ')}
                                    </p>
                                  )}
                              </div>
                            )}

                            <ol className="space-y-2">
                              {order.logs.map((entry) => (
                                <li
                                  key={entry.id}
                                  className="text-xs flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 py-1.5 border-b border-slate-200/70 last:border-b-0"
                                >
                                  <div className="space-y-0.5">
                                    <span className="font-semibold text-navy-900">
                                      {entry.action}
                                    </span>
                                    <span className="text-slate-500"> · {entry.actor}</span>
                                    <p className="text-slate-700">{entry.note}</p>
                                  </div>
                                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                    {entry.timestamp}
                                  </span>
                                </li>
                              ))}
                            </ol>

                            {order.closingReport && (
                              <div
                                data-testid={`order-closing-report-${order.id}`}
                                className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-900">
                                    <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>รายงานปิดงาน & ลายเซ็นตรวจรับ ({order.closingReport.reportNo})</span>
                                  </span>
                                  <span className="font-mono text-[11px] font-semibold text-emerald-800 tabular-nums">
                                    {order.closingReport.signatureCode}
                                  </span>
                                </div>
                                <p className="text-slate-700">{order.closingReport.closingSummary}</p>
                                <p className="text-[11px] text-slate-600">
                                  ช่างผู้ปิดงาน: {order.closingReport.signedByTechnician} · ผู้ตรวจรับ:{' '}
                                  {order.closingReport.signedByCustomer} · เวลาปิดงาน:{' '}
                                  {order.closingReport.closedAt}
                                  {order.closingReport.attachedEventIds.length > 0
                                    ? ` · แนบผลโมดูลเสริม ${order.closingReport.attachedEventIds.length} เหตุการณ์`
                                    : ''}
                                </p>
                              </div>
                            )}

                            <form
                              onSubmit={(e) => handleAddOrderLog(e, order.id)}
                              className="flex gap-2"
                            >
                              <input
                                type="text"
                                value={logDrafts[order.id] ?? ''}
                                onChange={(e) =>
                                  setLogDrafts((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value,
                                  }))
                                }
                                placeholder="เพิ่มบันทึกความคืบหน้า..."
                                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                              />
                              <button
                                type="submit"
                                className="px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap"
                              >
                                บันทึก
                              </button>
                            </form>

                            {order.status !== 'ดำเนินการเสร็จสิ้น' && (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  const cust =
                                    closingCustomerDrafts[order.id]?.trim() || order.reportedBy;
                                  const sum =
                                    closingSummaryDrafts[order.id]?.trim() ||
                                    'ดำเนินการแก้ไขและทดสอบระบบเรียบร้อยแล้ว';
                                  const res = closeWorkOrderWithSignOff(demoState, {
                                    orderId: order.id,
                                    signedByTechnician: activeStaff?.name ?? order.assigneeName,
                                    signedByCustomer: cust,
                                    closingSummary: sum,
                                  });
                                  if (!res.ok) {
                                    setClosingFeedback((prev) => ({
                                      ...prev,
                                      [order.id]: res.error ?? 'ไม่สามารถปิดงานได้',
                                    }));
                                    return;
                                  }
                                  setDemoState(res.state);
                                  setClosingFeedback((prev) => {
                                    const next = { ...prev };
                                    delete next[order.id];
                                    return next;
                                  });
                                  showNotice(
                                    `ปิดงาน ${order.id} พร้อมลายเซ็น (${res.report?.reportNo}) เรียบร้อย`
                                  );
                                }}
                                className="pt-2.5 border-t border-slate-200 space-y-2 text-xs"
                              >
                                <p className="font-semibold text-navy-900">
                                  ปิดงานพร้อมลายเซ็นและรายงาน (Sign-Off)
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={closingCustomerDrafts[order.id] ?? order.reportedBy}
                                    onChange={(e) =>
                                      setClosingCustomerDrafts((prev) => ({
                                        ...prev,
                                        [order.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="ชื่อผู้ตรวจรับ / ลูกค้าลงนาม"
                                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                                  />
                                  <input
                                    type="text"
                                    value={closingSummaryDrafts[order.id] ?? ''}
                                    onChange={(e) =>
                                      setClosingSummaryDrafts((prev) => ({
                                        ...prev,
                                        [order.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="สรุปผลการแก้ไขเพื่อออกรายงานปิดงาน..."
                                    className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg"
                                  />
                                </div>
                                {closingFeedback[order.id] && (
                                  <p className="text-red-700">{closingFeedback[order.id]}</p>
                                )}
                                <button
                                  type="submit"
                                  data-testid={`close-signoff-btn-${order.id}`}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>ยืนยันปิดงานพร้อมลายเซ็น & ออกรายงาน</span>
                                </button>
                              </form>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="border border-slate-200 rounded-xl bg-white overflow-hidden">
              <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-navy-900">
                  เช็กลิสต์บำรุงรักษาเชิงป้องกัน (PM ประจำเดือน)
                </span>
                <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                  {metrics.pmDoneCount}/{metrics.pmTotalCount} ({metrics.pmCompletionPct}%)
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {demoState.pmTasks.map((pm) => (
                  <label
                    key={pm.id}
                    className="flex items-start gap-3 p-4 cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <input
                      type="checkbox"
                      checked={pm.checked}
                      onChange={() =>
                        setDemoState((prev) =>
                          togglePmTaskCheck(prev, pm.id, activeStaff?.name ?? 'ช่างสมชาย ใจดี')
                        )
                      }
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-navy-900"
                    />
                    <div className="space-y-0.5">
                      <p
                        className={`text-sm font-medium ${
                          pm.checked ? 'line-through text-slate-400' : 'text-navy-900'
                        }`}
                      >
                        {pm.task}
                      </p>
                      <p className="text-xs text-slate-500">
                        {pm.system} · {pm.area}
                        {pm.checked && pm.checkedBy ? ` · ตรวจโดย ${pm.checkedBy}` : ''}
                      </p>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 3: ATTENDANCE, SHIFTS & OT (1-CLICK CLOCK-IN/OUT)
      ==================================================================== */}
      {activeTab === 'attendance' && (
        <div data-testid="staff-attendance-view" className="space-y-5">
          {/* Quick Staff Selector Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {demoState.staffMembers.map((member) => {
              const activeLog = demoState.attendanceLogs.find(
                (l) => l.staffId === member.id && l.status === 'ON_DUTY'
              );
              const selected = member.id === selectedAttStaff?.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleSelectAttStaff(member.id)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    selected
                      ? 'border-navy-900 bg-slate-50'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold text-navy-900 truncate">{member.name}</p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{member.shiftLabel}</p>
                  <p
                    className={`text-[11px] font-medium font-mono tabular-nums mt-1.5 ${
                      activeLog ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {activeLog ? `กำลังเข้ากะ (${activeLog.checkInTime})` : 'ยังไม่เข้ากะ'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Focused Clock-In / Clock-Out Box */}
          <form
            onSubmit={handleAttendanceSubmit}
            className="p-5 rounded-xl border border-slate-200 bg-white space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-navy-900">
                  {selectedAttStaff?.name}{' '}
                  <span className="font-normal text-slate-500">
                    · {selectedAttStaff?.shiftLabel}
                  </span>
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeAttendanceLogForSelected
                    ? `เข้างานเมื่อ ${activeAttendanceLogForSelected.checkInTime} น. — เลือกเวลาออกงานเพื่อคำนวณ OT อัตโนมัติ`
                    : 'เลือกเวลาเข้างานแล้วกดลงเวลาเข้ากะได้เลย'}
                </p>
              </div>

              {previewHours && (
                <div className="text-xs font-mono tabular-nums text-slate-700">
                  ปกติ <strong className="text-navy-900">{previewHours.regularHours}</strong> ชม.
                  {' · '}
                  OT <strong className="text-amber-700">{previewHours.otHours}</strong> ชม.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="time"
                aria-label="เวลาลงชื่อ"
                value={attTimeInput}
                onChange={(e) => setAttTimeInput(e.target.value)}
                className="px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg"
              />

              {activeAttendanceLogForSelected && selectedAttStaff ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAttTimeInput(selectedAttStaff.shiftEnd)}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    ตรงเวลา ({selectedAttStaff.shiftEnd})
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttTimeInput(addHoursToHHMM(selectedAttStaff.shiftEnd, 2))}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    OT +2 ชม.
                  </button>
                </>
              ) : (
                <>
                  {selectedAttStaff && (
                    <button
                      type="button"
                      onClick={() => setAttTimeInput(selectedAttStaff.shiftStart)}
                      className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      ตรงกะ ({selectedAttStaff.shiftStart})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAttTimeInput(formatCurrentTimeHHMM())}
                    className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                  >
                    เวลาปัจจุบัน
                  </button>
                </>
              )}

              <input
                type="text"
                value={attNoteInput}
                onChange={(e) => setAttNoteInput(e.target.value)}
                placeholder="หมายเหตุ (ไม่บังคับ)"
                className="flex-1 min-w-[160px] px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
              />

              <button
                type="submit"
                data-testid="attendance-submit-btn"
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap ${
                  activeAttendanceLogForSelected
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-navy-900 hover:bg-navy-800'
                }`}
              >
                {activeAttendanceLogForSelected ? (
                  <>
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ลงเวลาออกงาน</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ลงเวลาเข้างาน</span>
                  </>
                )}
              </button>
            </div>

            {attFeedback && (
              <p
                className={`text-xs font-medium ${
                  attFeedback.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                }`}
              >
                {attFeedback.text}
              </p>
            )}
          </form>

          {/* Clean Attendance & OT Ledger */}
          <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">พนักงาน</th>
                  <th className="py-2.5 px-4 font-medium text-right">เข้างาน</th>
                  <th className="py-2.5 px-4 font-medium text-right">ออกงาน</th>
                  <th className="py-2.5 px-4 font-medium text-right">ปกติ</th>
                  <th className="py-2.5 px-4 font-medium text-right">OT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {demoState.attendanceLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-navy-900">
                        {log.staffName}{' '}
                        <span className="font-normal text-slate-400">· {log.dateLabel}</span>
                      </p>
                      {log.note && (
                        <p className="text-[11px] text-slate-500 mt-0.5">{log.note}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {log.checkInTime}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {log.checkOutTime ?? (
                        <span className="text-emerald-700 font-semibold">เข้ากะอยู่</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-navy-900">
                      {log.status === 'COMPLETED' ? `${log.regularHours.toFixed(1)} ชม.` : '–'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                      {log.status === 'COMPLETED' ? (
                        <span className={log.otHours > 0 ? 'text-amber-700' : 'text-slate-400'}>
                          {log.otHours.toFixed(1)} ชม.
                        </span>
                      ) : (
                        <span className="text-slate-400">–</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 4: SPARE PARTS INVENTORY (1-TAP ISSUE / RECEIVE)
      ==================================================================== */}
      {activeTab === 'inventory' && (
        <div data-testid="staff-inventory-view" className="space-y-4">
          {/* Clean Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setInvSubView('stock')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  invSubView === 'stock'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                รายการอะไหล่ ({metrics.totalParts})
              </button>
              <button
                type="button"
                onClick={() => setInvSubView('history')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  invSubView === 'history'
                    ? 'bg-white text-navy-900 shadow-xs'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                ประวัติเบิก-รับ ({demoState.partTransactions.length})
              </button>
            </div>

            {invSubView === 'stock' && (
              <button
                type="button"
                onClick={() => setShowPartForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{showPartForm ? 'ปิดฟอร์ม' : 'เบิก / รับเข้าแบบระบุจำนวน'}</span>
              </button>
            )}
          </div>

          {invSubView === 'stock' ? (
            <>
              {showPartForm && (
                <form
                  onSubmit={handlePartSubmit}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTrxMode('ISSUE')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                        trxMode === 'ISSUE'
                          ? 'bg-navy-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      เบิกใช้งาน
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrxMode('RECEIVE')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                        trxMode === 'RECEIVE'
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white border border-slate-200 text-slate-600'
                      }`}
                    >
                      รับเข้าคลัง
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <select
                      aria-label="เลือกรายการอะไหล่"
                      value={trxPartCode}
                      onChange={(e) => setTrxPartCode(e.target.value)}
                      className="sm:col-span-5 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {demoState.spareParts.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.code} · {p.name} (เหลือ {p.stock})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={trxQty}
                      onChange={(e) => setTrxQty(e.target.value)}
                      aria-label="จำนวน"
                      className="sm:col-span-2 px-3 py-2 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                    />
                    {trxMode === 'ISSUE' ? (
                      <select
                        aria-label="อ้างอิงใบงาน"
                        value={trxWorkOrderId}
                        onChange={(e) => setTrxWorkOrderId(e.target.value)}
                        className="sm:col-span-3 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="">ไม่อ้างอิงใบงาน</option>
                        {demoState.workOrders.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.id}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={trxNote}
                        onChange={(e) => setTrxNote(e.target.value)}
                        placeholder="เลข PO / หมายเหตุ..."
                        className="sm:col-span-3 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    )}
                    <button
                      type="submit"
                      data-testid="submit-part-trx-btn"
                      className={`sm:col-span-2 px-3 py-2 text-xs font-semibold text-white rounded-lg whitespace-nowrap ${
                        trxMode === 'ISSUE'
                          ? 'bg-navy-900 hover:bg-navy-800'
                          : 'bg-emerald-700 hover:bg-emerald-800'
                      }`}
                    >
                      ยืนยัน
                    </button>
                  </div>

                  {partFeedback && (
                    <p
                      className={`text-xs font-medium ${
                        partFeedback.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {partFeedback.text}
                    </p>
                  )}
                </form>
              )}

              {/* Filter & Search */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPartFilter('ALL')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                      partFilter === 'ALL'
                        ? 'bg-navy-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    ทั้งหมด ({metrics.totalParts})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartFilter('LOW')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap ${
                      partFilter === 'LOW'
                        ? 'bg-red-700 text-white'
                        : 'bg-slate-100 text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    สต็อกต่ำ ({metrics.lowStockPartsCount})
                  </button>
                </div>

                <div className="relative w-full sm:w-56">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={partSearch}
                    onChange={(e) => setPartSearch(e.target.value)}
                    placeholder="ค้นหาอะไหล่..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl bg-white overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">รายการอะไหล่</th>
                      <th className="py-2.5 px-4 font-medium text-right">คงเหลือ / ขั้นต่ำ</th>
                      <th className="py-2.5 px-4 font-medium">สถานะ</th>
                      <th className="py-2.5 px-4 font-medium text-right">เบิก / รับเข้า</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredParts.map((part) => {
                      const isLow = part.stock <= part.minStock;
                      return (
                        <tr key={part.code} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-navy-900">{part.name}</p>
                            <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {part.code} · {part.locationShelf}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={`font-bold ${isLow ? 'text-red-700' : 'text-navy-900'}`}
                            >
                              {part.stock}
                            </span>
                            <span className="text-slate-400">
                              {' '}
                              / {part.minStock} {part.unit}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isLow ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>สต็อกต่ำ</span>
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-medium">ปกติ</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                data-testid={`quick-issue-${part.code}`}
                                disabled={part.stock <= 0}
                                onClick={() => handleQuickPartMove(part.code, 'ISSUE', 1)}
                                className="px-2.5 py-1 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md"
                              >
                                เบิก -1
                              </button>
                              <button
                                type="button"
                                data-testid={`quick-receive-${part.code}`}
                                onClick={() => handleQuickPartMove(part.code, 'RECEIVE', 5)}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                              >
                                รับ +5
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="border border-slate-200 rounded-xl bg-white divide-y divide-slate-100">
              {demoState.partTransactions.map((trx) => (
                <div
                  key={trx.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-semibold text-navy-900">
                      <span
                        className={
                          trx.type === 'ISSUE' ? 'text-amber-800 mr-1.5' : 'text-emerald-700 mr-1.5'
                        }
                      >
                        {trx.type === 'ISSUE' ? 'เบิกใช้' : 'รับเข้า'}
                      </span>
                      {trx.partName}
                      {trx.workOrderId && (
                        <span className="font-mono text-blue-800 ml-1.5">({trx.workOrderId})</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {trx.note} · {trx.actorName} · {trx.timestamp}
                    </p>
                  </div>
                  <div className="font-mono tabular-nums shrink-0">
                    <span
                      className={`font-bold ${
                        trx.type === 'ISSUE' ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {trx.type === 'ISSUE' ? `-${trx.quantity}` : `+${trx.quantity}`}
                    </span>
                    <span className="text-slate-400 ml-2">เหลือ {trx.remainingAfter}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          TAB 5: PHASE 1 E2E MOCK RUNNER & PILOT UAT CHECKLIST
      ==================================================================== */}
      {activeTab === 'qa' && (
        <Phase1QaMockRunnerPanel
          currentState={demoState}
          onApplySimulatedStateToWorkspace={(nextState, focusJobId) => {
            setDemoState(nextState);
            setActiveTab('workorders');
            setWorkSubView('orders');
            setStatusFilter('ALL');
            setSystemFilter('ALL');
            setOrderSearch('');
            setExpandedOrderId(focusJobId);
            showNotice(`นำใบงานจำลองครบวงจร ${focusJobId} เข้าสู่หน้าใบงานจริงเรียบร้อย`);
          }}
        />
      )}

      {/* ====================================================================
          TAB 6: CLEAN SETTINGS & RESET (LOCATION #2)
      ==================================================================== */}
      {activeTab === 'settings' && (
        <div
          data-testid="staff-settings-view"
          className="border border-slate-200 rounded-xl bg-white divide-y divide-slate-200"
        >
          {/* Reset Demo Row */}
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-lg">
              <h4 className="text-sm font-bold text-navy-900">
                รีเซ็ตข้อมูลเดโมกลับเป็นค่าเริ่มต้น
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                คืนค่าใบงานซ่อม ({demoState.workOrders.length}), ประวัติลงเวลา ({demoState.attendanceLogs.length}),
                คลังอะไหล่ ({demoState.spareParts.length}) และแผน PM กลับสู่ข้อมูลตัวอย่างตั้งต้น · รีเซ็ตล่าสุด {demoState.lastResetAt}
              </p>
            </div>

            {confirmResetTarget === 'settings' ? (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-red-50 border border-red-200 rounded-lg">
                <span className="text-xs font-semibold text-red-800 whitespace-nowrap">
                  ยืนยันการรีเซ็ต?
                </span>
                <button
                  type="button"
                  data-testid="confirm-reset-settings-btn"
                  onClick={handleConfirmReset}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                >
                  ยืนยัน
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetTarget(null)}
                  className="px-2 py-1 text-xs text-slate-600 hover:text-navy-900 whitespace-nowrap"
                >
                  ยกเลิก
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="settings-reset-demo-btn"
                onClick={() => setConfirmResetTarget('settings')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>รีเซ็ตข้อมูลเดโมกลับเป็นค่าเริ่มต้น</span>
              </button>
            )}
          </div>

          {/* Lock Screen Row */}
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-navy-900">หน้าเข้าสู่ระบบพนักงาน (PIN)</h4>
              <p className="text-xs text-slate-500">
                รหัส PIN สำหรับโหมดทดลองคือ{' '}
                <strong className="font-mono text-navy-900 tabular-nums">{STAFF_DEMO_PIN}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsLocked(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>กลับไปหน้าล็อก PIN</span>
            </button>
          </div>

          {/* Real System Isolation Note */}
          <div className="p-5 space-y-1">
            <h4 className="text-sm font-bold text-navy-900">
              ความปลอดภัยและการเชื่อมต่อระบบหลัก
            </h4>
            <p className="text-xs text-slate-500 leading-relaxed">
              โหมดเดโมเก็บข้อมูลแยกเฉพาะในเบราว์เซอร์ของผู้ใช้งาน จึงไม่กระทบต่อการซิงก์ Google Sheets
              หลัก (`Code.gs`), ใบสั่งซื้อจริง หรือสิทธิ์การเข้าถึงระบบหลังบ้านเดิม
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
