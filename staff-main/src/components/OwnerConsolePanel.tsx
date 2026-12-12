import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  KeyRound,
  LayoutDashboard,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AppUser,
  OwnerTenantRecord,
  SubscriptionEntitlement,
  SubscriptionInvoice,
} from '../types';
import {
  SUB_APP_DEFINITIONS,
  createCoreDataAdapter,
  formatSafeCsvCell,
  getControlCenterEnvMode,
  getControlRoleLabel,
  setControlCenterEnvMode,
  type AuditActor,
  type ConnectorPingResult,
  type ControlAuditEvent,
  type ControlCenterRole,
  type ControlCenterUser,
  type CoreEnvMode,
  type PinResetRequestRecord,
  type SubAppKey,
  type SystemHealthSnapshot,
  type TenantAppState,
  type TenantControlPatch,
} from '../services/coreDataAdapter';
import {
  canActorChangeTargetRole,
  canActorManageUserProfile,
  canApprovePinResetRequests,
  resolveGovernanceTier,
  type GovernanceSubject,
} from '../utils/orgRoleHelper';
import {
  StepUpConfirmModal,
  type StepUpConfirmationRequest,
} from './owner-console/StepUpConfirmModal';
import { OverviewTab } from './owner-console/OverviewTab';
import { TenantsAppsTab } from './owner-console/TenantsAppsTab';
import { UsersRolesTab } from './owner-console/UsersRolesTab';
import { DataConnectorsTab } from './owner-console/DataConnectorsTab';
import { AuditAlertsTab } from './owner-console/AuditAlertsTab';
import { formatThaiNumber } from './owner-console/formatters';

interface OwnerConsolePanelProps {
  authToken: string;
  currentUser?: AppUser;
}

type ControlCenterTab = 'overview' | 'tenants' | 'users' | 'connectors' | 'audit';

const NAV_ITEMS: ReadonlyArray<{
  id: ControlCenterTab;
  label: string;
  sublabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', sublabel: 'ภาพรวม & สุขภาพระบบ', icon: LayoutDashboard },
  { id: 'tenants', label: 'Tenants & Apps', sublabel: 'บริษัทลูกค้า & แอปย่อย', icon: Building2 },
  { id: 'users', label: 'Users & Roles', sublabel: 'ผู้ใช้งาน & บทบาท', icon: Users },
  { id: 'connectors', label: 'Data & Connectors', sublabel: 'ตัวเชื่อมต่อ & Export', icon: Database },
  { id: 'audit', label: 'Audit & Alerts', sublabel: 'ประวัติความปลอดภัย', icon: ShieldCheck },
];

export const OwnerConsolePanel: React.FC<OwnerConsolePanelProps> = ({
  authToken,
  currentUser,
}) => {
  const actorGovernanceTier = useMemo(
    () =>
      resolveGovernanceTier({
        id: currentUser?.id,
        name: currentUser?.name,
        orgRole: currentUser?.orgRole,
        accessRole: currentUser?.accessRole,
        department: currentUser?.department,
      }),
    [currentUser]
  );

  const actorSubject: GovernanceSubject = useMemo(
    () => ({
      id: currentUser?.id,
      name: currentUser?.name,
      orgRole: currentUser?.orgRole,
      accessRole: currentUser?.accessRole,
      department: currentUser?.department,
    }),
    [currentUser]
  );

  const visibleNavItems = useMemo(() => {
    if (actorGovernanceTier === 'DEPT_HEAD') {
      return NAV_ITEMS.filter((item) => item.id === 'users');
    }
    if (actorGovernanceTier === 'BUILDING_MANAGER') {
      return NAV_ITEMS.filter((item) => item.id === 'users' || item.id === 'audit' || item.id === 'overview');
    }
    return NAV_ITEMS;
  }, [actorGovernanceTier]);

  const [activeTab, setActiveTab] = useState<ControlCenterTab>(() =>
    actorGovernanceTier === 'OWNER_ADMIN' ? 'overview' : 'users'
  );
  const [envMode, setEnvMode] = useState<CoreEnvMode>(() => getControlCenterEnvMode());
  const [searchQuery, setSearchQuery] = useState('');

  // Core data states (driven exclusively by CoreDataAdapter)
  const [tenants, setTenants] = useState<OwnerTenantRecord[]>([]);
  const [hasEnvOwnerKey, setHasEnvOwnerKey] = useState(false);
  const [ownerKey, setOwnerKey] = useState('');
  const [tenantApps, setTenantApps] = useState<Record<string, TenantAppState>>({});
  const [users, setUsers] = useState<ControlCenterUser[]>([]);
  const [pinResetRequests, setPinResetRequests] = useState<PinResetRequestRecord[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealthSnapshot | null>(null);
  const [auditLogs, setAuditLogs] = useState<ControlAuditEvent[]>([]);
  const [subscriptionEntitlement, setSubscriptionEntitlement] =
    useState<SubscriptionEntitlement | null>(null);
  const [subscriptionInvoices, setSubscriptionInvoices] = useState<SubscriptionInvoice[]>([]);

  // One-Time Temporary PIN Handoff Receipt Modal (shown once; never stored in tables/logs)
  const [issuedTempPinReceipt, setIssuedTempPinReceipt] = useState<{
    targetUserName: string;
    targetUserId: string;
    temporaryPin: string;
    expiresAt: string;
    ttlMinutes: number;
    syncedToBackend: boolean;
  } | null>(null);
  const [copiedTempPin, setCopiedTempPin] = useState(false);

  // Connector ping history
  const [lastPing, setLastPing] = useState<ConnectorPingResult | null>(null);
  const [pingHistory, setPingHistory] = useState<ConnectorPingResult[]>([]);

  // Loading & feedback states
  const [loadingTenants, setLoadingTenants] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Race-condition protection: synchronous ref + React state for button locks
  const inFlightRef = useRef<Set<string>>(new Set());
  const [inFlightKeys, setInFlightKeys] = useState<Set<string>>(() => new Set());

  // Step-up Confirmation Modal state
  const [stepUpRequest, setStepUpRequest] = useState<StepUpConfirmationRequest | null>(null);
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);

  const actor: AuditActor = useMemo(
    () => ({
      id: currentUser?.id || 'OWNER-CONSOLE',
      name: currentUser?.name || 'System Owner',
      role:
        currentUser?.orgRole ||
        (actorGovernanceTier === 'OWNER_ADMIN'
          ? 'PRESIDENT'
          : actorGovernanceTier === 'BUILDING_MANAGER'
            ? 'MANAGER'
            : actorGovernanceTier === 'DEPT_HEAD'
              ? 'CHIEF_ENG'
              : currentUser?.accessRole || 'STAFF'),
    }),
    [currentUser, actorGovernanceTier]
  );

  // Single database-agnostic adapter instance (swappable to PostgresCoreAdapter via env/factory)
  const adapter = useMemo(
    () =>
      createCoreDataAdapter({
        authToken,
        envMode,
        cacheTtlMs: 45_000,
      }),
    [authToken, envMode]
  );

  const connector = useMemo(() => adapter.getConnectorDescriptor(), [adapter]);

  // Synchronous In-Flight Guard helper to prevent double-submit race conditions
  const runWithGuard = useCallback(
    async <T,>(key: string, task: () => Promise<T>): Promise<{ skipped: boolean; value?: T }> => {
      if (inFlightRef.current.has(key)) {
        return { skipped: true };
      }
      inFlightRef.current.add(key);
      setInFlightKeys(new Set(inFlightRef.current));
      try {
        const value = await task();
        return { skipped: false, value };
      } finally {
        inFlightRef.current.delete(key);
        setInFlightKeys(new Set(inFlightRef.current));
      }
    },
    []
  );

  const refreshAuditLogs = useCallback(
    async (forceRefresh = false) => {
      setLoadingAudit(true);
      try {
        const res = await adapter.listAuditLogs({ forceRefresh, limit: 250 });
        setAuditLogs(res.logs);
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'โหลดประวัติ Audit Log ไม่สำเร็จ',
        });
      } finally {
        setLoadingAudit(false);
      }
    },
    [adapter]
  );

  const refreshUsers = useCallback(
    async (forceRefresh = false) => {
      setLoadingUsers(true);
      try {
        const [res, reqs] = await Promise.all([
          adapter.listUsers({ forceRefresh }),
          adapter.listPinResetRequests({ forceRefresh }),
        ]);
        setUsers(res.users);
        setPinResetRequests(reqs);
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'โหลดรายชื่อผู้ใช้งานไม่สำเร็จ',
        });
      } finally {
        setLoadingUsers(false);
      }
    },
    [adapter]
  );

  const refreshAllCoreData = useCallback(
    async (forceRefresh = false) => {
      await runWithGuard('core:refresh_all', async () => {
        setLoadingTenants(true);
        try {
          const tenantRes = await adapter.listTenants({ forceRefresh });
          setTenants(tenantRes.tenants);
          setHasEnvOwnerKey(tenantRes.hasEnvOwnerKey);

          const [appsMap, healthSnap, subSnap, auditRes] = await Promise.all([
            adapter.listAllTenantApps(tenantRes.tenants, { forceRefresh }),
            adapter.getSystemHealth(tenantRes.tenants, { forceRefresh }),
            adapter.getSubscriptionSnapshot({ forceRefresh }).catch(() => ({
              entitlement: null,
              invoices: [],
            })),
            adapter.listAuditLogs({ forceRefresh, limit: 250 }),
          ]);

          setTenantApps(appsMap);
          setSystemHealth(healthSnap);
          setSubscriptionEntitlement(subSnap.entitlement);
          setSubscriptionInvoices(subSnap.invoices);
          setAuditLogs(auditRes.logs);
        } catch (err) {
          setNotice({
            type: 'err',
            text: err instanceof Error ? err.message : 'โหลดข้อมูล Control Center ไม่สำเร็จ',
          });
        } finally {
          setLoadingTenants(false);
        }
      });
    },
    [adapter, runWithGuard]
  );

  useEffect(() => {
    if (!authToken) return;
    if (actorGovernanceTier === 'OWNER_ADMIN') {
      void refreshAllCoreData(false);
    } else {
      setLoadingTenants(false);
      void refreshAuditLogs(false);
    }
    void refreshUsers(false);
  }, [authToken, envMode, actorGovernanceTier, refreshAllCoreData, refreshAuditLogs, refreshUsers]);

  // Filtered tenants driven by top-bar global company search
  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.gasWebAppUrl.toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q)
    );
  }, [tenants, searchQuery]);

  // Step-Up Modal Executor (with in-flight guard)
  const executeStepUp = useCallback(async () => {
    if (!stepUpRequest || stepUpBusy) return;
    setStepUpBusy(true);
    setStepUpError(null);
    try {
      await stepUpRequest.onConfirm();
      setStepUpRequest(null);
    } catch (err) {
      setStepUpError(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setStepUpBusy(false);
    }
  }, [stepUpRequest, stepUpBusy]);

  // Environment Switcher (Switching to PROD requires Step-Up Confirmation)
  const handleSelectEnvMode = (nextMode: CoreEnvMode) => {
    if (nextMode === envMode) return;
    setNotice(null);

    const applySwitch = async () => {
      const prevMode = envMode;
      setControlCenterEnvMode(nextMode);
      await adapter.appendAuditEvent({
        actor,
        action: 'ENV_MODE_SWITCH',
        targetType: 'ENVIRONMENT',
        targetId: nextMode,
        summary: `สลับสภาพแวดล้อม Control Center จาก ${prevMode} เป็น ${nextMode}`,
        before: prevMode,
        after: nextMode,
        severity: nextMode === 'PROD' ? 'CRITICAL' : 'INFO',
      });
      setEnvMode(nextMode);
      setNotice({
        type: 'ok',
        text: `สลับสภาพแวดล้อมเป็น ${nextMode} เรียบร้อยแล้ว`,
      });
    };

    if (nextMode === 'PROD') {
      setStepUpError(null);
      setStepUpRequest({
        title: 'ยืนยันการสลับเข้าสู่โหมด PRODUCTION (PROD)',
        description:
          'คำสั่งทั้งหมดในโหมด PROD จะมีผลกับบริษัทลูกค้าจริงและฐานข้อมูลหลักทันที กรุณายืนยันความปลอดภัยก่อนสลับโหมด',
        targetLabel: 'Environment: DEV -> PROD',
        impactNotes: [
          'คำสั่งระงับบริษัท ปิดโมดูล หรือแก้ไขสิทธิ์จะมีผลกับลูกค้าจริงทันที',
          'แคชฝั่ง Client จะถูกแยกขาดจากโหมด DEV และโหลดข้อมูลชุด PROD ใหม่',
          'ระบบจะบันทึกเหตุการณ์นี้ลงใน Audit Log แบบถาวร',
        ],
        confirmPhrase: 'CONFIRM PROD',
        confirmButtonLabel: 'สลับเป็น PROD',
        tone: 'danger',
        onConfirm: applySwitch,
      });
      return;
    }

    void runWithGuard('env:switch', applySwitch);
  };

  // Tenant Mutations
  const handleAddTenant = async (input: {
    label: string;
    gasWebAppUrl: string;
    notes?: string;
  }): Promise<boolean> => {
    setNotice(null);
    let success = false;
    await runWithGuard('tenant:add', async () => {
      try {
        const res = await adapter.createTenant(input, actor);
        setTenants(res.tenants);
        const appsMap = await adapter.listAllTenantApps(res.tenants, { forceRefresh: true });
        setTenantApps(appsMap);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `เพิ่มบริษัท "${res.tenant.label}" เข้าสู่ Control Center เรียบร้อยแล้ว`,
        });
        success = true;
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'เพิ่มบริษัทลูกค้าไม่สำเร็จ',
        });
      }
    });
    return success;
  };

  const handleSyncTenant = async (tenantId: string) => {
    setNotice(null);
    await runWithGuard(`tenant:sync:${tenantId}`, async () => {
      try {
        const res = await adapter.syncTenant(tenantId, ownerKey.trim() || undefined);
        const nextTenants =
          res.tenants || tenants.map((t) => (t.id === tenantId ? res.tenant : t));
        setTenants(nextTenants);
        const healthSnap = await adapter.getSystemHealth(nextTenants, { forceRefresh: true });
        setSystemHealth(healthSnap);
        setNotice({ type: 'ok', text: `ซิงก์สถานะ "${res.tenant.label}" สำเร็จแล้ว` });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'ซิงก์สถานะบริษัทไม่สำเร็จ',
        });
      }
    });
  };

  const handleSyncAllTenants = async () => {
    if (tenants.length === 0) return;
    setNotice(null);
    await runWithGuard('tenant:sync_all', async () => {
      let okCount = 0;
      let failCount = 0;
      let latestList = [...tenants];
      for (const t of tenants) {
        try {
          const res = await adapter.syncTenant(t.id, ownerKey.trim() || undefined);
          latestList = latestList.map((item) => (item.id === t.id ? res.tenant : item));
          setTenants(latestList);
          okCount += 1;
        } catch {
          failCount += 1;
        }
      }
      const healthSnap = await adapter.getSystemHealth(latestList, { forceRefresh: true });
      setSystemHealth(healthSnap);
      setNotice({
        type: failCount === 0 ? 'ok' : 'err',
        text: `ซิงก์บริษัทลูกค้าครบแล้ว (สำเร็จ ${formatThaiNumber(okCount)} ราย${
          failCount > 0 ? ` · ไม่สำเร็จ ${formatThaiNumber(failCount)} ราย` : ''
        })`,
      });
    });
  };

  const executeTenantControl = async (
    tenant: OwnerTenantRecord,
    patch: TenantControlPatch
  ): Promise<boolean> => {
    setNotice(null);
    let ok = false;
    await runWithGuard(`tenant:${tenant.id}`, async () => {
      const res = await adapter.updateTenantControl(
        tenant,
        { ...patch, ownerKey: ownerKey.trim() || undefined },
        actor
      );
      const nextTenants = Array.isArray(res.tenants)
        ? res.tenants
        : res.tenant
          ? tenants.map((t) => (t.id === tenant.id ? res.tenant! : t))
          : tenants;
      setTenants(nextTenants);
      const healthSnap = await adapter.getSystemHealth(nextTenants, { forceRefresh: true });
      setSystemHealth(healthSnap);
      await refreshAuditLogs(true);
      setNotice({
        type: 'ok',
        text: `อัปเดตสถานะและข้อมูลบิลของ "${tenant.label}" เรียบร้อยแล้ว`,
      });
      ok = true;
    });
    return ok;
  };

  const handleUpdateBilling = async (
    tenant: OwnerTenantRecord,
    patch: TenantControlPatch
  ): Promise<boolean> => {
    try {
      return await executeTenantControl(tenant, patch);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'อัปเดตข้อมูลบิลไม่สำเร็จ',
      });
      return false;
    }
  };

  const handleRequestToggleTenantStatus = (
    tenant: OwnerTenantRecord,
    nextStatus: 'ACTIVE' | 'SUSPENDED'
  ) => {
    setNotice(null);
    if (nextStatus === 'SUSPENDED') {
      setStepUpError(null);
      setStepUpRequest({
        title: 'ยืนยันการระงับบริษัทลูกค้า (Suspend Tenant)',
        description: `คุณกำลังจะสั่งระงับการใช้งานระบบของ "${tenant.label}" ผู้ใช้งานทุกคนของบริษัทนี้จะไม่สามารถเข้าใช้งานได้จนกว่าจะสั่งเปิดอีกครั้ง`,
        targetLabel: `${tenant.label} (${tenant.id})`,
        impactNotes: [
          'คำสั่ง systemStatus = SUSPENDED จะถูกส่งไปยังชีตของลูกค้าทันที',
          'พนักงานและพอร์ทัลของบริษัทนี้จะถูกบล็อกการเข้าถึงชั่วคราว',
          'บันทึกการระงับจะถูกจัดเก็บใน Audit Log แบบถาวร',
        ],
        confirmPhrase: 'SUSPEND',
        confirmButtonLabel: 'ยืนยันระงับบริษัท',
        tone: 'danger',
        onConfirm: async () => {
          await executeTenantControl(tenant, { systemStatus: 'SUSPENDED' });
        },
      });
      return;
    }

    void executeTenantControl(tenant, { systemStatus: 'ACTIVE' }).catch((err) => {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'เปิดใช้งานบริษัทไม่สำเร็จ',
      });
    });
  };

  const handleRequestDeleteTenant = (tenant: OwnerTenantRecord) => {
    setNotice(null);
    setStepUpError(null);
    setStepUpRequest({
      title: 'ยืนยันการนำบริษัทออกจาก Control Center',
      description: `นำ "${tenant.label}" ออกจากรายการควบคุมในคอนโซล (ไม่ลบข้อมูลใน Google Sheets ของลูกค้า แต่จะหยุดการติดตามจากหน้านี้)`,
      targetLabel: `${tenant.label} (${tenant.id})`,
      impactNotes: [
        'บริษัทนี้จะหายไปจากหน้า Overview และ Tenants & Apps',
        'ประวัติการลบจะถูกบันทึกใน Audit Log ระดับ CRITICAL',
      ],
      confirmPhrase: 'DELETE',
      confirmButtonLabel: 'ยืนยันนำออก',
      tone: 'danger',
      onConfirm: async () => {
        await runWithGuard(`tenant:${tenant.id}`, async () => {
          const res = await adapter.deleteTenant(tenant.id, tenant.label, actor);
          setTenants(res.tenants);
          await refreshAuditLogs(true);
          setNotice({
            type: 'ok',
            text: `นำ "${tenant.label}" ออกจากคอนโซลแล้ว`,
          });
        });
      },
    });
  };

  const executeToggleAppFlag = async (
    tenant: OwnerTenantRecord,
    appKey: SubAppKey,
    enabled: boolean
  ) => {
    setNotice(null);
    await runWithGuard(`app:${tenant.id}:${appKey}`, async () => {
      const nextState = await adapter.setTenantAppFlag(
        {
          tenant,
          appKey,
          enabled,
          ownerKey: ownerKey.trim() || undefined,
        },
        actor
      );
      setTenantApps((prev) => ({ ...prev, [tenant.id]: nextState }));
      const healthSnap = await adapter.getSystemHealth(tenants, { forceRefresh: true });
      setSystemHealth(healthSnap);
      await refreshAuditLogs(true);
      const appDef = SUB_APP_DEFINITIONS.find((a) => a.key === appKey);
      setNotice({
        type: 'ok',
        text: `${enabled ? 'เปิด' : 'ปิด'}โมดูล ${appDef?.label || appKey} ของ "${tenant.label}" เรียบร้อยแล้ว`,
      });
    });
  };

  const handleRequestToggleAppFlag = (
    tenant: OwnerTenantRecord,
    appKey: SubAppKey,
    nextEnabled: boolean
  ) => {
    const appDef = SUB_APP_DEFINITIONS.find((a) => a.key === appKey);
    const isDisablingCore = Boolean(appDef?.isCore) && !nextEnabled;

    if (isDisablingCore) {
      setStepUpError(null);
      setStepUpRequest({
        title: `ยืนยันการปิดโมดูลหลัก (${appDef?.label || appKey.toUpperCase()})`,
        description: `โมดูล ${appDef?.label} เป็นโมดูลหลักของระบบ การปิดโมดูลนี้จะกระทบผู้ใช้งานของบริษัท "${tenant.label}" โดยตรง`,
        targetLabel: `${tenant.label} · โมดูล ${appDef?.label}`,
        impactNotes: [
          `ผู้ใช้งานของบริษัทนี้จะไม่สามารถเข้าถึง ${appDef?.label} ได้`,
          'ระบบจะบันทึกเหตุการณ์ปิดโมดูลหลักลงใน Audit Log ระดับ CRITICAL',
        ],
        confirmPhrase: `DISABLE ${appKey.toUpperCase()}`,
        confirmButtonLabel: `ยืนยันปิด ${appDef?.shortLabel || appKey.toUpperCase()}`,
        tone: 'danger',
        onConfirm: async () => {
          await executeToggleAppFlag(tenant, appKey, false);
        },
      });
      return;
    }

    void executeToggleAppFlag(tenant, appKey, nextEnabled).catch((err) => {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'อัปเดตสถานะโมดูลไม่สำเร็จ',
      });
    });
  };

  // Users & Roles + PIN Governance Mutations (Defense-in-Depth Least Privilege)
  const handleCreateUser = async (input: {
    name: string;
    pin?: string;
    createWithoutPin?: boolean;
    role: ControlCenterRole;
    active: boolean;
    department?: string;
    tenantId?: string;
    tenantLabel?: string;
  }): Promise<boolean> => {
    setNotice(null);
    if (actorGovernanceTier === 'OPERATIONAL_STAFF') {
      setNotice({ type: 'err', text: 'บัญชีระดับปฏิบัติการไม่มีสิทธิ์เพิ่มผู้ใช้งานใหม่' });
      return false;
    }
    if (actorGovernanceTier === 'DEPT_HEAD' && (input.role !== 'STAFF' || !input.createWithoutPin)) {
      setNotice({
        type: 'err',
        text: 'หัวหน้าแผนกไม่สามารถแต่งตั้งบทบาทสูงกว่า Staff หรือตั้งรหัส PIN โดยตรงได้',
      });
      return false;
    }
    if (actorGovernanceTier === 'BUILDING_MANAGER' && input.role === 'SUPER_ADMIN') {
      setNotice({
        type: 'err',
        text: 'ผู้จัดการอาคารไม่สามารถแต่งตั้งบัญชีระดับ Super Admin / PRESIDENT ได้',
      });
      return false;
    }
    let ok = false;
    await runWithGuard('user:create', async () => {
      try {
        const created = await adapter.createUser(input, actor);
        setUsers((prev) => [created, ...prev]);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: input.createWithoutPin
            ? `เพิ่มรายชื่อ "${created.name}" ในแผนกแล้ว — กรุณากด "ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแล" เพื่อออก PIN ชั่วคราว`
            : `สร้างบัญชี "${created.name}" (${getControlRoleLabel(created.role)}) เรียบร้อยแล้ว`,
        });
        ok = true;
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'สร้างบัญชีผู้ใช้ไม่สำเร็จ',
        });
      }
    });
    return ok;
  };

  const executeUpdateUser = async (
    user: ControlCenterUser,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    }
  ) => {
    setNotice(null);
    await runWithGuard(`user:${user.id}`, async () => {
      const updated = await adapter.updateUserRoleAndStatus(user.id, patch, actor);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      await refreshAuditLogs(true);
      setNotice({
        type: 'ok',
        text: `อัปเดตสิทธิ์บัญชี "${updated.name}" เรียบร้อยแล้ว`,
      });
    });
  };

  const handleRequestUpdateUser = (
    user: ControlCenterUser,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    }
  ) => {
    const targetSubject: GovernanceSubject = {
      id: user.id,
      name: user.name,
      orgRole: user.orgRole,
      accessRole: user.legacyAccessRole,
      controlRole: user.role,
      department: user.department,
    };

    if (patch.role !== undefined && !canActorChangeTargetRole(actorSubject, targetSubject, patch.role)) {
      setNotice({
        type: 'err',
        text: 'คุณไม่มีสิทธิ์เปลี่ยนบทบาท (Role) ของบัญชีนี้ตามหลัก Least Privilege',
      });
      return;
    }

    if (
      (patch.active !== undefined || patch.name !== undefined) &&
      !canActorManageUserProfile(actorSubject, targetSubject)
    ) {
      setNotice({
        type: 'err',
        text: 'คุณไม่มีสิทธิ์แก้ไขข้อมูลหรือสถานะของบัญชีนี้นอกขอบเขตแผนก/สิทธิ์ของคุณ',
      });
      return;
    }

    const isCriticalAdminChange =
      user.role === 'SUPER_ADMIN' &&
      ((patch.active === false && user.active) ||
        (patch.role !== undefined && patch.role !== 'SUPER_ADMIN'));

    if (isCriticalAdminChange) {
      setStepUpError(null);
      setStepUpRequest({
        title: 'ยืนยันการลดสิทธิ์หรือระงับบัญชี Super Admin',
        description: `คุณกำลังจะแก้ไขสิทธิ์ระดับสูงสุดของ "${user.name}" กรุณาตรวจสอบว่ายังมี Super Admin ที่ใช้งานได้อยู่อย่างน้อย 1 บัญชี`,
        targetLabel: `${user.name} (${user.id})`,
        impactNotes: [
          patch.active === false
            ? 'บัญชีนี้จะถูกระงับและไม่สามารถเข้าสู่ระบบ Control Center ได้'
            : `บทบาทจะถูกเปลี่ยนจาก Super Admin เป็น ${getControlRoleLabel(patch.role || user.role)}`,
          'บันทึกการเปลี่ยนแปลงจะถูกเก็บใน Audit Log ระดับ CRITICAL',
        ],
        confirmPhrase: 'CONFIRM ADMIN',
        confirmButtonLabel: 'ยืนยันเปลี่ยนสิทธิ์ Admin',
        tone: 'warning',
        onConfirm: async () => {
          await executeUpdateUser(user, patch);
        },
      });
      return;
    }

    void executeUpdateUser(user, patch).catch((err) => {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'อัปเดตข้อมูลผู้ใช้งานไม่สำเร็จ',
      });
    });
  };

  const handleSubmitPinResetRequest = async (
    user: ControlCenterUser,
    reason: string
  ): Promise<boolean> => {
    setNotice(null);
    let ok = false;
    await runWithGuard(`pinreq:${user.id}`, async () => {
      try {
        await adapter.submitPinResetRequest(
          {
            targetUserId: user.id,
            targetUserName: user.name,
            targetDepartment: user.department,
            reason,
          },
          actor
        );
        const reqs = await adapter.listPinResetRequests({ forceRefresh: true });
        setPinResetRequests(reqs);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `ส่งคำขอรีเซ็ต PIN ของ "${user.name}" ให้ผู้ดูแลระบบสูงสุดเรียบร้อยแล้ว`,
        });
        ok = true;
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'ส่งคำขอรีเซ็ต PIN ไม่สำเร็จ',
        });
      }
    });
    return ok;
  };

  const handleRequestIssueTempPin = (user: ControlCenterUser, reason: string) => {
    setNotice(null);
    if (actorGovernanceTier === 'DEPT_HEAD' || actorGovernanceTier === 'OPERATIONAL_STAFF') {
      setNotice({
        type: 'err',
        text: 'สิทธิ์ของคุณไม่สามารถออก PIN ชั่วคราวโดยตรงได้ กรุณาส่งคำขอรีเซ็ต PIN ให้ผู้ดูแลระบบ',
      });
      return;
    }
    if (
      actorGovernanceTier === 'BUILDING_MANAGER' &&
      !canActorManageUserProfile(actorSubject, {
        id: user.id,
        name: user.name,
        orgRole: user.orgRole,
        accessRole: user.legacyAccessRole,
        controlRole: user.role,
        department: user.department,
      })
    ) {
      setNotice({
        type: 'err',
        text: 'ผู้จัดการอาคารไม่สามารถออก PIN ชั่วคราวให้บัญชี PRESIDENT / SUPER_ADMIN ได้',
      });
      return;
    }

    setStepUpError(null);
    setStepUpRequest({
      title: 'ยืนยันการออกรหัส PIN ชั่วคราว 4–6 หลัก (อายุ 15 นาที)',
      description: `ระบบจะสร้างรหัส PIN ชั่วคราวอายุ 15 นาทีให้ "${user.name}" โดยไม่บันทึกค่า PIN จริงลงในตารางหรือ Audit Log`,
      targetLabel: `${user.name} (${user.id}) · เหตุผล: ${reason}`,
      impactNotes: [
        'รหัส PIN ชั่วคราวจะแสดงให้คัดลอกเพียงครั้งเดียวเท่านั้นและหมดอายุภายใน 15 นาที',
        'เมื่อพนักงานล็อกอินด้วย PIN ชั่วคราว ระบบจะบังคับให้ตั้งรหัส PIN ถาวร 4–6 หลักใหม่ทันที',
        'เหตุผลและชื่อผู้ออกคำสั่งจะถูกบันทึกใน Audit Log แบบ Append-Only (ไม่เก็บค่า PIN จริง)',
      ],
      confirmPhrase: 'ISSUE TEMP PIN',
      confirmButtonLabel: 'ยืนยันออก PIN ชั่วคราว',
      tone: 'warning',
      onConfirm: async () => {
        const res = await adapter.issueTemporaryResetPin(
          {
            targetUserId: user.id,
            targetUserName: user.name,
            targetRole: user.role,
            reason,
          },
          actor
        );
        setCopiedTempPin(false);
        setIssuedTempPinReceipt({
          targetUserName: user.name,
          targetUserId: user.id,
          temporaryPin: res.temporaryPin,
          expiresAt: res.expiresAt,
          ttlMinutes: res.ttlMinutes,
          syncedToBackend: res.syncedToBackend,
        });
        await refreshUsers(true);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `ออกรหัส PIN ชั่วคราว (15 นาที) ให้ "${user.name}" เรียบร้อยแล้ว`,
        });
      },
    });
  };

  const handleApprovePinResetRequest = (req: PinResetRequestRecord, reason: string) => {
    setNotice(null);
    if (!canApprovePinResetRequests(actorGovernanceTier)) {
      setNotice({
        type: 'err',
        text: 'เฉพาะเจ้าของระบบ / ผู้ดูแลสูงสุด (PRESIDENT / ADMIN) เท่านั้นที่อนุมัติคำขอรีเซ็ต PIN ได้',
      });
      return;
    }

    setStepUpError(null);
    setStepUpRequest({
      title: 'ยืนยันการอนุมัติคำขอรีเซ็ต PIN และออกรหัสชั่วคราว (15 นาที)',
      description: `อนุมัติคำขอจาก ${req.requestedByName} เพื่อออก PIN ชั่วคราว 4–6 หลักให้ "${req.targetUserName}"`,
      targetLabel: `${req.targetUserName} (${req.targetUserId}) · เหตุผล: ${reason}`,
      impactNotes: [
        'รหัส PIN ชั่วคราวจะหมดอายุอัตโนมัติใน 15 นาทีและบังคับเปลี่ยนเมื่อเข้าสู่ระบบ',
        'ระบบจะอัปเดตสถานะคำขอเป็นอนุมัติแล้ว และบันทึก Audit Log แบบ Append-Only (ไม่เก็บค่า PIN จริง)',
      ],
      confirmPhrase: 'APPROVE PIN RESET',
      confirmButtonLabel: 'อนุมัติและออก PIN ชั่วคราว',
      tone: 'warning',
      onConfirm: async () => {
        const res = await adapter.issueTemporaryResetPin(
          {
            targetUserId: req.targetUserId,
            targetUserName: req.targetUserName,
            reason,
            requestId: req.id,
          },
          actor
        );
        setCopiedTempPin(false);
        setIssuedTempPinReceipt({
          targetUserName: req.targetUserName,
          targetUserId: req.targetUserId,
          temporaryPin: res.temporaryPin,
          expiresAt: res.expiresAt,
          ttlMinutes: res.ttlMinutes,
          syncedToBackend: res.syncedToBackend,
        });
        await refreshUsers(true);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `อนุมัติคำขอและออก PIN ชั่วคราว 15 นาทีให้ "${req.targetUserName}" เรียบร้อยแล้ว`,
        });
      },
    });
  };

  const handleRejectPinResetRequest = async (
    req: PinResetRequestRecord,
    reason: string
  ): Promise<boolean> => {
    setNotice(null);
    if (!canApprovePinResetRequests(actorGovernanceTier)) {
      setNotice({
        type: 'err',
        text: 'เฉพาะเจ้าของระบบ / ผู้ดูแลสูงสุด (PRESIDENT / ADMIN) เท่านั้นที่ปฏิเสธคำขอได้',
      });
      return false;
    }
    let ok = false;
    await runWithGuard(`pinreq:reject:${req.id}`, async () => {
      try {
        await adapter.rejectPinResetRequest({ requestId: req.id, reason }, actor);
        await refreshUsers(true);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `ปฏิเสธคำขอรีเซ็ต PIN ของ "${req.targetUserName}" และบันทึกใน Audit Log แล้ว`,
        });
        ok = true;
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'ปฏิเสธคำขอรีเซ็ต PIN ไม่สำเร็จ',
        });
      }
    });
    return ok;
  };

  // Data & Connectors Actions
  const handlePingConnector = async () => {
    setNotice(null);
    await runWithGuard('connector:ping', async () => {
      const result = await adapter.pingConnector();
      setLastPing(result);
      setPingHistory((prev) => [result, ...prev].slice(0, 10));
      setNotice({
        type: result.ok ? 'ok' : 'err',
        text: `${result.message} (${formatThaiNumber(result.latencyMs)} ms)`,
      });
    });
  };

  const handleClearCache = () => {
    adapter.clearCache();
    setNotice({
      type: 'ok',
      text: 'ล้าง Client Cache เรียบร้อยแล้ว — กำลังดึงข้อมูลล่าสุดจากตัวเชื่อมต่อ',
    });
    void refreshAllCoreData(true);
    void refreshUsers(true);
  };

  const handleExportJson = async () => {
    setNotice(null);
    await runWithGuard('connector:export_json', async () => {
      try {
        const snapshot = await adapter.buildExportSnapshot(tenants);
        const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
          type: 'application/json;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `control_center_snapshot_${envMode.toLowerCase()}_${new Date()
          .toISOString()
          .slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        setNotice({ type: 'ok', text: 'ส่งออกไฟล์ Snapshot JSON เรียบร้อยแล้ว' });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'ส่งออก JSON ไม่สำเร็จ',
        });
      }
    });
  };

  const handleExportCsv = async () => {
    setNotice(null);
    await runWithGuard('connector:export_csv', async () => {
      try {
        const header = [
          'TenantID',
          'CompanyName',
          'SystemStatus',
          'ContractType',
          'MonthlyFee',
          'PaymentStatus',
          'WebApp',
          'StaffApp',
          'DiagApp',
          'OBD2App',
          'GasUrl',
        ];
        const rows = tenants.map((t) => {
          const f = tenantApps[t.id]?.flags;
          return [
            t.id,
            t.label,
            t.lastBilling?.systemStatus || 'ACTIVE',
            t.lastBilling?.contractType || 'MONTHLY_SAAS',
            Number(t.lastBilling?.monthlyFee) || 0,
            t.lastBilling?.paymentStatus || 'PAID',
            f?.web ? 'ON' : 'OFF',
            f?.staff ? 'ON' : 'OFF',
            f?.diag ? 'ON' : 'OFF',
            f?.obd2 ? 'ON' : 'OFF',
            t.gasWebAppUrl,
          ];
        });
        const csvContent = [
          header.map((h) => formatSafeCsvCell(h)).join(','),
          ...rows.map((r) => r.map((c) => formatSafeCsvCell(c)).join(',')),
        ].join('\n');
        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `control_center_tenants_${envMode.toLowerCase()}_${new Date()
          .toISOString()
          .slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setNotice({ type: 'ok', text: 'ส่งออกไฟล์รายชื่อบริษัท CSV (Formula-Safe) เรียบร้อยแล้ว' });
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : 'ส่งออก CSV ไม่สำเร็จ',
        });
      }
    });
  };

  const isGlobalRefreshing = inFlightKeys.has('core:refresh_all');
  const isProd = envMode === 'PROD';

  const navBadgeCount: Partial<Record<ControlCenterTab, number>> = {
    tenants: filteredTenants.length,
    users: users.length,
    audit: auditLogs.length,
  };

  return (
    <div className="space-y-4">
      {/* Control Center Top Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Title & Environment Status Badge */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0B3D91] text-white shrink-0">
                <Activity className="h-4 w-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Control Center
                  </h3>
                  {/* Clear DEV (Green) / PROD (Red) Environment Badge */}
                  <span
                    data-testid="env-mode-badge"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide ${
                      isProd
                        ? 'border-red-300 bg-red-600 text-white shadow-xs'
                        : 'border-emerald-300 bg-emerald-600 text-white shadow-xs'
                    }`}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                    {envMode}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-600">
                    {connector.kind === 'POSTGRESQL' ? 'PostgreSQL' : 'Google Sheets'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  ศูนย์ควบคุมบริษัทลูกค้า แอปย่อย สิทธิ์ผู้ใช้งาน และความปลอดภัย (Adapter-Ready)
                </p>
              </div>
            </div>
          </div>

          {/* Search Bar + Environment Switcher + Refresh */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {/* Global Company Search */}
            <div className="relative flex-1 sm:w-64">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาบริษัทลูกค้า / รหัส..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-7 py-2 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* DEV / PROD Switcher (Owner/Admin only) */}
            {actorGovernanceTier === 'OWNER_ADMIN' && (
              <div
                role="group"
                aria-label="สลับโหมดสภาพแวดล้อม DEV หรือ PROD"
                className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 self-start sm:self-auto"
              >
                <button
                  type="button"
                  onClick={() => handleSelectEnvMode('DEV')}
                  disabled={inFlightKeys.has('env:switch')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    !isProd
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  DEV
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectEnvMode('PROD')}
                  disabled={inFlightKeys.has('env:switch')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    isProd
                      ? 'bg-red-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-red-700'
                  }`}
                >
                  PROD
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                void refreshAllCoreData(true);
                void refreshUsers(true);
              }}
              disabled={isGlobalRefreshing}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isGlobalRefreshing ? 'animate-spin' : ''}`} />
              รีเฟรช
            </button>
          </div>
        </div>

        {/* Mobile / Tablet 5-Menu Horizontal Bar */}
        <nav
          aria-label="เมนู Control Center (มือถือ)"
          className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-1 pt-2 border-t border-slate-100"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const count = navBadgeCount[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-600'
                    }`}
                  >
                    {formatThaiNumber(count)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Global Feedback Banner */}
      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {notice.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <ShieldAlert className="h-4 w-4 shrink-0" />
            )}
            <span className="break-words">{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="ปิดการแจ้งเตือน"
            className="rounded p-1 hover:bg-black/5 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 5-Menu Shell Layout (Desktop Sidebar + Content Area) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Desktop Sidebar */}
        <aside
          aria-label="เมนู Control Center"
          className="hidden lg:block lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-2.5 space-y-1 sticky top-4"
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const count = navBadgeCount[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                  active
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{item.label}</div>
                    <div
                      className={`text-[10px] truncate ${
                        active ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {item.sublabel}
                    </div>
                  </div>
                </div>
                {count !== undefined && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-mono font-bold shrink-0 ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {formatThaiNumber(count)}
                  </span>
                )}
              </button>
            );
          })}

          {/* Security Posture Footnote */}
          <div className="mt-3 pt-3 border-t border-slate-100 px-2.5 pb-1 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-600">Adapter & Security Guard</div>
            <div>• TTL Cache: {formatThaiNumber(Math.round(adapter.cacheTtlMs / 1000))}s</div>
            <div>• UTF-8 Strict + Formula Guard</div>
            <div>• Step-Up Confirm & Append-Only Audit</div>
          </div>
        </aside>

        {/* Active Tab Viewport */}
        <section className="lg:col-span-9 min-w-0">
          {activeTab === 'overview' && (
            <OverviewTab
              tenants={filteredTenants}
              tenantApps={tenantApps}
              systemHealth={systemHealth}
              subscriptionEntitlement={subscriptionEntitlement}
              subscriptionInvoices={subscriptionInvoices}
              loading={loadingTenants}
              refreshingHealth={isGlobalRefreshing}
              searchQuery={searchQuery}
              onRefreshHealth={() => void refreshAllCoreData(true)}
              onNavigateTenants={() => setActiveTab('tenants')}
            />
          )}

          {activeTab === 'tenants' && (
            <TenantsAppsTab
              tenants={filteredTenants}
              tenantApps={tenantApps}
              hasEnvOwnerKey={hasEnvOwnerKey}
              ownerKey={ownerKey}
              onChangeOwnerKey={setOwnerKey}
              loading={loadingTenants}
              inFlightKeys={inFlightKeys}
              onAddTenant={handleAddTenant}
              onSyncTenant={handleSyncTenant}
              onSyncAll={handleSyncAllTenants}
              onUpdateBilling={handleUpdateBilling}
              onRequestToggleTenantStatus={handleRequestToggleTenantStatus}
              onRequestDeleteTenant={handleRequestDeleteTenant}
              onRequestToggleAppFlag={handleRequestToggleAppFlag}
            />
          )}

          {activeTab === 'users' && (
            <UsersRolesTab
              users={users}
              tenants={tenants}
              currentUser={currentUser}
              actorGovernanceTier={actorGovernanceTier}
              actorDepartment={currentUser?.department || ''}
              pinResetRequests={pinResetRequests}
              loading={loadingUsers}
              searchQuery={searchQuery}
              inFlightKeys={inFlightKeys}
              onRefresh={() =>
                runWithGuard('users:refresh', () => refreshUsers(true)).then(() => undefined)
              }
              onCreateUser={handleCreateUser}
              onRequestUpdateUser={handleRequestUpdateUser}
              onSubmitPinResetRequest={handleSubmitPinResetRequest}
              onRequestIssueTempPin={handleRequestIssueTempPin}
              onApprovePinResetRequest={handleApprovePinResetRequest}
              onRejectPinResetRequest={handleRejectPinResetRequest}
            />
          )}

          {activeTab === 'connectors' && (
            <DataConnectorsTab
              connector={connector}
              envMode={envMode}
              lastPing={lastPing}
              pingHistory={pingHistory}
              inFlightKeys={inFlightKeys}
              onPingConnector={handlePingConnector}
              onClearCache={handleClearCache}
              onExportJson={handleExportJson}
              onExportCsv={handleExportCsv}
            />
          )}

          {activeTab === 'audit' && (
            <AuditAlertsTab
              logs={auditLogs}
              loading={loadingAudit}
              searchQuery={searchQuery}
              refreshing={loadingAudit}
              onRefresh={() => refreshAuditLogs(true)}
            />
          )}
        </section>
      </div>

      {/* Step-up Security Confirmation Modal */}
      <StepUpConfirmModal
        request={stepUpRequest}
        busy={stepUpBusy}
        errorText={stepUpError}
        onClose={() => {
          if (stepUpBusy) return;
          setStepUpRequest(null);
          setStepUpError(null);
        }}
        onExecute={executeStepUp}
      />

      {/* One-Time Temporary PIN Handoff Modal (Zero Table/Log Exposure) */}
      {issuedTempPinReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="temp-pin-receipt-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-5 py-4">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="temp-pin-receipt-title" className="text-sm font-bold text-slate-900">
                    ออกรหัส PIN ชั่วคราวสำเร็จ (แสดงครั้งเดียวเท่านั้น)
                  </h3>
                  <p className="text-[11px] text-amber-900 mt-0.5">
                    บัญชีเป้าหมาย: {issuedTempPinReceipt.targetUserName} ({issuedTempPinReceipt.targetUserId})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuedTempPinReceipt(null)}
                aria-label="ปิดหน้าต่างรหัสชั่วคราว"
                className="rounded-lg p-1 text-slate-500 hover:bg-white/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                <div className="text-[11px] font-semibold text-slate-500">
                  รหัส PIN ชั่วคราว (อายุ {formatThaiNumber(issuedTempPinReceipt.ttlMinutes)} นาที)
                </div>
                <div className="mt-2 font-mono text-3xl font-extrabold tracking-[0.35em] text-[#0B3D91]">
                  {issuedTempPinReceipt.temporaryPin}
                </div>
                <div className="mt-2 text-[11px] text-slate-500">
                  หมดอายุเวลา {new Date(issuedTempPinReceipt.expiresAt).toLocaleString('th-TH')}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      void navigator.clipboard.writeText(issuedTempPinReceipt.temporaryPin);
                      setCopiedTempPin(true);
                    }
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {copiedTempPin ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedTempPin ? 'คัดลอกแล้ว' : 'คัดลอกรหัสชั่วคราว'}
                </button>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
                <p className="font-bold">คำเตือนความปลอดภัย (Zero Plaintext Exposure):</p>
                <p>• เมื่อปิดหน้าต่างนี้ ระบบจะไม่แสดงรหัส PIN นี้อีกในตารางผู้ใช้งานหรือ Audit Log</p>
                <p>• เมื่อพนักงานล็อกอินด้วยรหัสนี้ ระบบจะบังคับให้เปลี่ยนเป็นรหัส PIN ถาวร 4–6 หลักใหม่ทันที</p>
                <p>
                  • สถานะการซิงก์:{' '}
                  <strong>
                    {issuedTempPinReceipt.syncedToBackend
                      ? 'Synced to Server/Worker'
                      : 'Local Device Only (ยังไม่ได้เชื่อม Backend Auth)'}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-slate-100 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setIssuedTempPinReceipt(null)}
                className="min-h-[40px] rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0]"
              >
                รับทราบและปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
