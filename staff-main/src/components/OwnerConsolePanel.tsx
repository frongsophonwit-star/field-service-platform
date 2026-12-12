import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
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
  type SubAppKey,
  type SystemHealthSnapshot,
  type TenantAppState,
  type TenantControlPatch,
} from '../services/coreDataAdapter';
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
  const [activeTab, setActiveTab] = useState<ControlCenterTab>('overview');
  const [envMode, setEnvMode] = useState<CoreEnvMode>(() => getControlCenterEnvMode());
  const [searchQuery, setSearchQuery] = useState('');

  // Core data states (driven exclusively by CoreDataAdapter)
  const [tenants, setTenants] = useState<OwnerTenantRecord[]>([]);
  const [hasEnvOwnerKey, setHasEnvOwnerKey] = useState(false);
  const [ownerKey, setOwnerKey] = useState('');
  const [tenantApps, setTenantApps] = useState<Record<string, TenantAppState>>({});
  const [users, setUsers] = useState<ControlCenterUser[]>([]);
  const [systemHealth, setSystemHealth] = useState<SystemHealthSnapshot | null>(null);
  const [auditLogs, setAuditLogs] = useState<ControlAuditEvent[]>([]);
  const [subscriptionEntitlement, setSubscriptionEntitlement] =
    useState<SubscriptionEntitlement | null>(null);
  const [subscriptionInvoices, setSubscriptionInvoices] = useState<SubscriptionInvoice[]>([]);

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
      role: currentUser?.accessRole === 'Admin' ? 'SUPER_ADMIN' : currentUser?.accessRole || 'SUPER_ADMIN',
    }),
    [currentUser]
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
        const res = await adapter.listUsers({ forceRefresh });
        setUsers(res.users);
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
    void refreshAllCoreData(false);
    void refreshUsers(false);
  }, [authToken, envMode, refreshAllCoreData, refreshUsers]);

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

  // Users & Roles Mutations
  const handleCreateUser = async (input: {
    name: string;
    pin: string;
    role: ControlCenterRole;
    active: boolean;
    tenantId?: string;
    tenantLabel?: string;
  }): Promise<boolean> => {
    setNotice(null);
    let ok = false;
    await runWithGuard('user:create', async () => {
      try {
        const created = await adapter.createUser(input, actor);
        setUsers((prev) => [created, ...prev]);
        await refreshAuditLogs(true);
        setNotice({
          type: 'ok',
          text: `สร้างบัญชี "${created.name}" (${getControlRoleLabel(created.role)}) เรียบร้อยแล้ว`,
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
    patch: { role?: ControlCenterRole; active?: boolean; tenantId?: string; tenantLabel?: string }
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
    patch: { role?: ControlCenterRole; active?: boolean; tenantId?: string; tenantLabel?: string }
  ) => {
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

            {/* DEV / PROD Switcher */}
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
          {NAV_ITEMS.map((item) => {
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
          {NAV_ITEMS.map((item) => {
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
              loading={loadingUsers}
              searchQuery={searchQuery}
              inFlightKeys={inFlightKeys}
              onRefresh={() =>
                runWithGuard('users:refresh', () => refreshUsers(true)).then(() => undefined)
              }
              onCreateUser={handleCreateUser}
              onRequestUpdateUser={handleRequestUpdateUser}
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
    </div>
  );
};
