import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  History,
  Lock,
  Plus,
  Printer,
  QrCode,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  AssetMaintenanceTimeline,
  mapRepairTicketsToTimeline,
} from './AssetMaintenanceTimeline';
import { SmartMeasurementPanel } from './SmartMeasurementPanel';
import {
  createCoreDataAdapter,
  type AuditActor,
} from '../services/coreDataAdapter';
import {
  DEFAULT_COMPANY_BRANDING,
  type AssetCriticality,
  type AssetRecord,
  type AssetRegistryProfile,
  type AssetStatus,
  type EngineeringMeasurementEntry,
  type PMSchedule,
  type RepairTicket,
} from '../types';
import {
  computeAssetHealthFromRecords,
  getCriticalityMeta,
  getHealthStatusMeta,
} from '../utils/engineeringMeasurement';
import { REPAIR_DEPARTMENTS, REPAIR_ISSUE_GROUPS } from '../utils/repairLogic';

interface AssetQrRegistryPanelProps {
  assets: AssetRecord[];
  repairs: RepairTicket[];
  pmSchedules?: PMSchedule[];
  isAdmin: boolean;
  authToken?: string;
  currentUserName?: string;
  currentUserRole?: string;
  companyName?: string;
  onCreateAsset: (payload: {
    code?: string;
    name: string;
    category: string;
    department: string;
    locationDetail?: string;
    brandModel?: string;
    serialNumber?: string;
    installedDate?: string;
    warrantyUntil?: string;
    notes?: string;
  }) => Promise<boolean>;
  onUpdateAsset: (
    id: string,
    payload: Partial<{
      code: string;
      name: string;
      category: string;
      department: string;
      locationDetail: string;
      brandModel: string;
      serialNumber: string;
      status: AssetStatus;
      notes: string;
    }>
  ) => Promise<boolean>;
  onDeleteAsset?: (id: string) => Promise<boolean>;
}

function buildAssetScanUrl(assetId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const params = new URLSearchParams({ mode: 'customer', asset: assetId });
  return `${origin}/?${params.toString()}`;
}

export const AssetQrRegistryPanel: React.FC<AssetQrRegistryPanelProps> = ({
  assets,
  repairs,
  pmSchedules = [],
  isAdmin,
  authToken = '',
  currentUserName = '',
  currentUserRole = '',
  companyName = DEFAULT_COMPANY_BRANDING.companyName,
  onCreateAsset,
  onUpdateAsset,
  onDeleteAsset,
}) => {
  const coreAdapter = useMemo(
    () => createCoreDataAdapter({ authToken }),
    [authToken]
  );
  const actor: AuditActor = useMemo(
    () => ({
      id: currentUserName || 'ASSET-OPS',
      name: currentUserName || 'เจ้าหน้าที่ช่าง',
      role: isAdmin ? 'MANAGER' : currentUserRole || 'TECH',
    }),
    [currentUserName, currentUserRole, isAdmin]
  );

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [stickerAsset, setStickerAsset] = useState<AssetRecord | null>(null);
  const [stickerQrUrl, setStickerQrUrl] = useState<string>('');
  const [timelineAsset, setTimelineAsset] = useState<AssetRecord | null>(null);
  const [healthAsset, setHealthAsset] = useState<AssetRecord | null>(null);
  const [registryProfiles, setRegistryProfiles] = useState<Record<string, AssetRegistryProfile>>({});
  const [allMeasurements, setAllMeasurements] = useState<EngineeringMeasurementEntry[]>([]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      coreAdapter.listAssetRegistry(),
      coreAdapter.listEngineeringMeasurements({ limit: 400 }),
    ])
      .then(([regRes, measRes]) => {
        if (!active) return;
        setRegistryProfiles(regRes.profiles);
        setAllMeasurements(measRes.entries);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coreAdapter]);

  const computeHealthForAsset = (ast: AssetRecord) =>
    computeAssetHealthFromRecords({
      assetId: ast.id,
      assetCode: ast.code,
      measurements: allMeasurements,
      repairs,
      pmSchedules,
    });

  const handleSaveAssetRegistryPolicy = async (
    ast: AssetRecord,
    patch: { criticality?: AssetCriticality; mandatoryLoto?: boolean }
  ) => {
    const existing = registryProfiles[ast.id];
    const healthSnapshot = computeHealthForAsset(ast);
    const saved = await coreAdapter.upsertAssetRegistryProfile(
      {
        assetId: ast.id,
        code: ast.code || ast.id,
        name: ast.name,
        category: ast.category,
        department: ast.department,
        locationDetail: ast.locationDetail,
        criticality: patch.criticality ?? existing?.criticality ?? ast.criticality ?? 'MEDIUM',
        mandatoryLoto:
          patch.mandatoryLoto ?? existing?.mandatoryLoto ?? Boolean(ast.mandatoryLoto),
        healthSnapshot,
        qrUrl: buildAssetScanUrl(ast.id),
      },
      actor
    );
    setRegistryProfiles((prev) => ({ ...prev, [ast.id]: saved }));
  };

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(REPAIR_ISSUE_GROUPS[1] || REPAIR_ISSUE_GROUPS[0]);
  const [department, setDepartment] = useState(REPAIR_DEPARTMENTS[0] || 'ฝ่ายอาคาร');
  const [locationDetail, setLocationDetail] = useState('');
  const [brandModel, setBrandModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [installedDate, setInstalledDate] = useState('');
  const [warrantyUntil, setWarrantyUntil] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    let active = true;
    if (!stickerAsset) {
      setStickerQrUrl('');
      return;
    }
    const targetUrl = buildAssetScanUrl(stickerAsset.id);
    QRCode.toDataURL(targetUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0B3D91', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setStickerQrUrl(dataUrl);
      })
      .catch(() => {
        if (active) setStickerQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [stickerAsset]);

  const repairsByAsset = useMemo(() => {
    const map = new Map<string, RepairTicket[]>();
    const codeToAssetId = new Map<string, string>();
    for (const a of assets) {
      codeToAssetId.set(a.id.toLowerCase(), a.id);
      if (a.code) codeToAssetId.set(a.code.trim().toLowerCase(), a.id);
    }
    for (const r of repairs) {
      const rawKey = (r.assetId || '').trim().toLowerCase();
      if (!rawKey) continue;
      const canonicalId = codeToAssetId.get(rawKey) || r.assetId!;
      const list = map.get(canonicalId) || [];
      list.push(r);
      map.set(canonicalId, list);
    }
    return map;
  }, [assets, repairs]);

  const repairCountByAsset = useMemo(() => {
    const map = new Map<string, { total: number; open: number }>();
    for (const [assetId, list] of repairsByAsset.entries()) {
      const open = list.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น').length;
      map.set(assetId, { total: list.length, open });
    }
    return map;
  }, [repairsByAsset]);

  const activeTimelineEntries = useMemo(() => {
    if (!timelineAsset) return [];
    const list = repairsByAsset.get(timelineAsset.id) || [];
    return mapRepairTicketsToTimeline(list);
  }, [timelineAsset, repairsByAsset]);

  const filteredAssets = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return assets;
    return assets.filter((a) =>
      [a.id, a.code, a.name, a.category, a.department, a.locationDetail, a.brandModel, a.serialNumber]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(kw)
    );
  }, [assets, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !department.trim()) return;
    setSubmitting(true);
    try {
      const ok = await onCreateAsset({
        code: code.trim() || undefined,
        name: name.trim(),
        category,
        department: department.trim(),
        locationDetail: locationDetail.trim() || undefined,
        brandModel: brandModel.trim() || undefined,
        serialNumber: serialNumber.trim() || undefined,
        installedDate: installedDate || undefined,
        warrantyUntil: warrantyUntil || undefined,
        notes: notes.trim() || undefined,
      });
      if (ok) {
        setCode('');
        setName('');
        setLocationDetail('');
        setBrandModel('');
        setSerialNumber('');
        setInstalledDate('');
        setWarrantyUntil('');
        setNotes('');
        setShowCreate(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyLink = async (assetId: string) => {
    const url = buildAssetScanUrl(assetId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(assetId);
      setTimeout(() => setCopiedId((cur) => (cur === assetId ? null : cur)), 2000);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  const handlePrintSticker = () => {
    if (!stickerAsset || !stickerQrUrl) return;
    window.print();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#0B3D91]" />
              ทะเบียนเครื่องจักร &amp; QR Code ประจำจุดติดตั้ง
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              สร้างสติกเกอร์ QR แปะหน้าเครื่องจักร/แอร์/ปั๊มน้ำ เมื่อสแกนจะกรอกชื่อเครื่องและสถานที่แจ้งซ่อมให้อัตโนมัติพร้อมดูประวัติซ่อมย้อนหลัง
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0B3D91] text-white hover:bg-[#1565C0] transition-colors cursor-pointer self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            {showCreate ? 'ปิดฟอร์ม' : 'ลงทะเบียนเครื่องจักรใหม่'}
          </button>
        </div>

        <div className="mt-3 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาด้วยรหัสเครื่อง, ชื่อเครื่องจักร, สถานที่, รุ่น หรือ Serial..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
          />
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="bg-white border border-blue-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3"
        >
          <div className="text-sm font-bold text-[#0B3D91]">ลงทะเบียนเครื่องจักร / อุปกรณ์ใหม่</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อเครื่องจักร / อุปกรณ์ *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น แอร์ Daikin ห้องประชุม 1, ปั๊มน้ำอาคาร A"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">รหัสครุภัณฑ์ (เว้นว่างเพื่อรันอัตโนมัติ)</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="เช่น AC-FL3-01"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">หมวดระบบ *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              >
                {REPAIR_ISSUE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">สถานที่ / แผนก *</label>
              <input
                type="text"
                required
                list="asset-dept-list"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
              <datalist id="asset-dept-list">
                {REPAIR_DEPARTMENTS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">จุดติดตั้งย่อย (ชั้น/ห้อง)</label>
              <input
                type="text"
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder="เช่น ชั้น 3 โซนตะวันออก"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">ยี่ห้อ / รุ่น</label>
              <input
                type="text"
                value={brandModel}
                onChange={(e) => setBrandModel(e.target.value)}
                placeholder="เช่น Daikin Inverter 36,000 BTU"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Serial Number</label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">วันที่ติดตั้ง</label>
              <input
                type="date"
                value={installedDate}
                onChange={(e) => setInstalledDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">วันหมดประกัน</label>
              <input
                type="date"
                value={warrantyUntil}
                onChange={(e) => setWarrantyUntil(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">หมายเหตุเพิ่มเติม</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="เช่น ใช้เบรกเกอร์ย่อยตัวที่ 4 ตู้ DB-3"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:outline-none focus:border-[#1565C0] focus:bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'กำลังบันทึก...' : 'บันทึกเครื่องจักร & สร้าง QR'}
            </button>
          </div>
        </form>
      )}

      {filteredAssets.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          ยังไม่มีข้อมูลเครื่องจักรในระบบ — กด &ldquo;ลงทะเบียนเครื่องจักรใหม่&rdquo; เพื่อสร้างสติกเกอร์ QR Code
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredAssets.map((ast) => {
            const counts = repairCountByAsset.get(ast.id) || { total: 0, open: 0 };
            const regProfile = registryProfiles[ast.id];
            const criticality: AssetCriticality =
              regProfile?.criticality || ast.criticality || 'MEDIUM';
            const mandatoryLoto = Boolean(regProfile?.mandatoryLoto ?? ast.mandatoryLoto);
            const health = computeHealthForAsset(ast);
            const healthMeta = getHealthStatusMeta(health.status);
            const critMeta = getCriticalityMeta(criticality);
            const statusClass =
              ast.status === 'ACTIVE'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : ast.status === 'MAINTENANCE'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200';
            const statusLabel =
              ast.status === 'ACTIVE' ? 'ใช้งานปกติ' : ast.status === 'MAINTENANCE' ? 'กำลังซ่อมบำรุง' : 'ปลดระวาง';

            return (
              <div
                key={ast.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#0B3D91] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md tabular-nums">
                      {ast.code}
                    </span>
                    <select
                      value={ast.status}
                      onChange={(e) => onUpdateAsset(ast.id, { status: e.target.value as AssetStatus })}
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border cursor-pointer ${statusClass}`}
                    >
                      <option value="ACTIVE">ใช้งานปกติ</option>
                      <option value="MAINTENANCE">กำลังซ่อมบำรุง</option>
                      <option value="RETIRED">ปลดระวาง</option>
                    </select>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{ast.name}</span>
                  </h3>
                  <div className="text-xs text-slate-600 space-y-0.5">
                    <div>
                      <span className="text-slate-400">สถานที่:</span> {ast.department}
                      {ast.locationDetail ? ` · ${ast.locationDetail}` : ''}
                    </div>
                    <div className="truncate">
                      <span className="text-slate-400">หมวด:</span> {ast.category}
                    </div>
                    {ast.brandModel && (
                      <div className="truncate">
                        <span className="text-slate-400">รุ่น:</span> {ast.brandModel}
                      </div>
                    )}
                    <div className="flex items-center gap-2 pt-1 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setTimelineAsset(ast)}
                        className="inline-flex items-center gap-1 text-[#0B3D91] bg-blue-50/70 border border-blue-200 px-2 py-0.5 rounded-md font-semibold hover:bg-blue-100/70 tabular-nums cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        ประวัติซ่อม {(Number(counts.total) || 0).toLocaleString('th-TH')} ครั้ง
                        {counts.open > 0
                          ? ` (ค้าง ${(Number(counts.open) || 0).toLocaleString('th-TH')})`
                          : ''}
                      </button>
                      <span className="text-slate-400 tabular-nums">{statusLabel}</span>
                    </div>

                    {/* Phase 2: Honest Asset Health + Criticality + Per-Asset Mandatory LOTO */}
                    <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-500">
                          Asset Health (ข้อมูล {health.dataCompletenessPct}%)
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${healthMeta.badgeClass}`}
                        >
                          {health.score === null
                            ? 'INSUFFICIENT_DATA'
                            : `${(Number(health.score) || 0).toLocaleString('th-TH')}/100 · ${health.status}`}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label={`ระดับความสำคัญ ${ast.name}`}
                          value={criticality}
                          onChange={(e) =>
                            void handleSaveAssetRegistryPolicy(ast, {
                              criticality: e.target.value as AssetCriticality,
                            })
                          }
                          className={`rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${critMeta.badgeClass}`}
                        >
                          <option value="LOW">ความสำคัญ: ต่ำ (LOW)</option>
                          <option value="MEDIUM">ความสำคัญ: กลาง (MEDIUM)</option>
                          <option value="HIGH">ความสำคัญ: สูง (HIGH)</option>
                          <option value="CRITICAL">ความสำคัญ: วิกฤต (CRITICAL)</option>
                        </select>

                        <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-700">
                          <input
                            type="checkbox"
                            checked={mandatoryLoto}
                            onChange={(e) =>
                              void handleSaveAssetRegistryPolicy(ast, {
                                mandatoryLoto: e.target.checked,
                              })
                            }
                            className="h-3.5 w-3.5 rounded accent-[#0B3D91]"
                          />
                          <Lock className="h-3 w-3 text-rose-600" />
                          <span>บังคับ LOTO</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHealthAsset(ast)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      ตรวจวัด / แนวโน้ม
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimelineAsset(ast)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-blue-200 bg-blue-50/60 text-[#0B3D91] hover:bg-blue-100/70 transition-colors cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      ประวัติซ่อม
                    </button>
                    <button
                      type="button"
                      onClick={() => setStickerAsset(ast)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0B3D91] text-white hover:bg-[#1565C0] transition-colors cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      QR
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopyLink(ast.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                      title="คัดลอกลิงก์แจ้งซ่อมสำหรับเครื่องนี้"
                    >
                      {copiedId === ast.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          คัดลอกแล้ว
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          ลิงก์
                        </>
                      )}
                    </button>
                    {isAdmin && onDeleteAsset && (
                      <button
                        type="button"
                        onClick={() => onDeleteAsset(ast.id)}
                        className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="ลบเครื่องจักร"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable QR Sticker Modal */}
      {stickerAsset && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between print:hidden">
              <h3 className="text-base font-bold text-slate-900">สติกเกอร์ QR ประจำเครื่องจักร</h3>
              <button
                type="button"
                onClick={() => setStickerAsset(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-2 border-dashed border-[#0B3D91]/40 rounded-2xl p-5 text-center space-y-3 bg-white">
              <div className="text-[11px] font-bold tracking-wider uppercase text-[#0B3D91]">
                {companyName} · สแกนแจ้งซ่อมด่วน
              </div>
              <div className="text-base font-extrabold text-slate-900">{stickerAsset.name}</div>
              <div className="text-xs text-slate-600">
                รหัส: <strong className="text-slate-900 tabular-nums">{stickerAsset.code}</strong> · {stickerAsset.department}
                {stickerAsset.locationDetail ? ` (${stickerAsset.locationDetail})` : ''}
              </div>
              {stickerQrUrl ? (
                <img
                  src={stickerQrUrl}
                  alt={`QR Code ${stickerAsset.code}`}
                  className="w-52 h-52 mx-auto rounded-xl border border-slate-200 p-2 bg-white"
                />
              ) : (
                <div className="w-52 h-52 mx-auto rounded-xl bg-slate-100 flex items-center justify-center text-xs text-slate-400">
                  กำลังสร้าง QR Code...
                </div>
              )}
              <div className="text-[11px] text-slate-500">
                สแกนเพื่อแจ้งซ่อมเครื่องนี้ทันที หรือดูประวัติการซ่อมบำรุงย้อนหลัง
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => handleCopyLink(stickerAsset.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedId === stickerAsset.id ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์สแกน'}
              </button>
              <button
                type="button"
                onClick={handlePrintSticker}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#0B3D91] text-white hover:bg-[#1565C0] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                พิมพ์สติกเกอร์
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Asset Detail & Maintenance Timeline Modal */}
      {timelineAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`ประวัติการซ่อมบำรุง ${timelineAsset.name}`}
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTimelineAsset(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[11px] font-bold text-[#0B3D91] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                    {timelineAsset.code || timelineAsset.id}
                  </span>
                  <span className="text-[11px] text-slate-500">{timelineAsset.category}</span>
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-900 truncate">
                  {timelineAsset.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {timelineAsset.department}
                  {timelineAsset.locationDetail ? ` · ${timelineAsset.locationDetail}` : ''}
                  {timelineAsset.brandModel ? ` · ${timelineAsset.brandModel}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = timelineAsset;
                    setTimelineAsset(null);
                    setStickerAsset(target);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <QrCode className="w-3.5 h-3.5 text-[#0B3D91]" />
                  สติกเกอร์ QR
                </button>
                <button
                  type="button"
                  onClick={() => setTimelineAsset(null)}
                  aria-label="ปิดหน้าต่างประวัติเครื่องจักร"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {(timelineAsset.serialNumber ||
                timelineAsset.installedDate ||
                timelineAsset.warrantyUntil ||
                timelineAsset.notes) && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                  {timelineAsset.serialNumber && (
                    <div>
                      <span className="block text-[10px] font-semibold text-slate-400">Serial Number</span>
                      <span className="font-mono font-semibold text-slate-800">{timelineAsset.serialNumber}</span>
                    </div>
                  )}
                  {timelineAsset.installedDate && (
                    <div>
                      <span className="block text-[10px] font-semibold text-slate-400">วันที่ติดตั้ง</span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {timelineAsset.installedDate}
                      </span>
                    </div>
                  )}
                  {timelineAsset.warrantyUntil && (
                    <div>
                      <span className="block text-[10px] font-semibold text-slate-400">วันหมดประกัน</span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {timelineAsset.warrantyUntil}
                      </span>
                    </div>
                  )}
                  {timelineAsset.notes && (
                    <div className="col-span-2 sm:col-span-3">
                      <span className="block text-[10px] font-semibold text-slate-400">หมายเหตุอุปกรณ์</span>
                      <span className="text-slate-700">{timelineAsset.notes}</span>
                    </div>
                  )}
                </div>
              )}

              <AssetMaintenanceTimeline
                entries={activeTimelineEntries}
                assetName={timelineAsset.name}
              />
            </div>
          </div>
        </div>
      )}

      {/* Phase 2: Asset Measurement, SVG Degradation Trend & Honest Health Modal */}
      {healthAsset && (() => {
        const snapshot = computeHealthForAsset(healthAsset);
        const hMeta = getHealthStatusMeta(snapshot.status);
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`ตรวจวัดและสุขภาพเครื่องจักร ${healthAsset.name}`}
            className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setHealthAsset(null)}
          >
            <div
              className="bg-slate-50 border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-[#0B3D91] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                      {healthAsset.code || healthAsset.id}
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${hMeta.badgeClass}`}
                    >
                      {snapshot.score === null
                        ? 'INSUFFICIENT_DATA'
                        : `${(Number(snapshot.score) || 0).toLocaleString('th-TH')}/100 · ${hMeta.labelTh}`}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-extrabold text-slate-900 truncate">
                    {healthAsset.name}
                  </h3>
                  <p className="text-xs text-slate-500">{snapshot.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setHealthAsset(null)}
                  aria-label="ปิดหน้าต่างตรวจวัด"
                  className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Honest 4-factor Breakdown */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold text-slate-500">Measurement Score</p>
                    <p className="mt-1 text-lg font-black text-[#0B3D91]">
                      {snapshot.measurementScore === null
                        ? 'N/A'
                        : `${(Number(snapshot.measurementScore) || 0).toLocaleString('th-TH')}`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold text-slate-500">Failure History</p>
                    <p className="mt-1 text-lg font-black text-slate-900">
                      {snapshot.failureHistoryScore === null
                        ? 'N/A'
                        : `${(Number(snapshot.failureHistoryScore) || 0).toLocaleString('th-TH')}`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold text-slate-500">PM Compliance</p>
                    <p className="mt-1 text-lg font-black text-emerald-700">
                      {snapshot.pmComplianceScore === null
                        ? 'N/A'
                        : `${(Number(snapshot.pmComplianceScore) || 0).toLocaleString('th-TH')}%`}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[10px] font-bold text-slate-500">Data Completeness</p>
                    <p className="mt-1 text-lg font-black text-slate-900">
                      {(Number(snapshot.dataCompletenessPct) || 0).toLocaleString('th-TH')}%
                    </p>
                  </div>
                </div>

                <SmartMeasurementPanel
                  authToken={authToken}
                  jobId={`ASSET-${healthAsset.code || healthAsset.id}`}
                  assetId={healthAsset.code || healthAsset.id}
                  assetName={healthAsset.name}
                  actor={actor}
                  onMeasurementSaved={(entry) => {
                    const updatedMeasurements = [entry, ...allMeasurements];
                    setAllMeasurements(updatedMeasurements);
                    const nextHealth = computeAssetHealthFromRecords({
                      assetId: healthAsset.id,
                      assetCode: healthAsset.code,
                      measurements: updatedMeasurements,
                      repairs,
                      pmSchedules,
                    });
                    const existing = registryProfiles[healthAsset.id];
                    void coreAdapter
                      .upsertAssetRegistryProfile(
                        {
                          assetId: healthAsset.id,
                          code: healthAsset.code || healthAsset.id,
                          name: healthAsset.name,
                          category: healthAsset.category,
                          department: healthAsset.department,
                          locationDetail: healthAsset.locationDetail,
                          criticality: existing?.criticality || healthAsset.criticality || 'MEDIUM',
                          mandatoryLoto: Boolean(existing?.mandatoryLoto ?? healthAsset.mandatoryLoto),
                          healthSnapshot: nextHealth,
                          qrUrl: buildAssetScanUrl(healthAsset.id),
                        },
                        actor
                      )
                      .then((saved) =>
                        setRegistryProfiles((prev) => ({ ...prev, [healthAsset.id]: saved }))
                      )
                      .catch(() => {});
                  }}
                />
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
