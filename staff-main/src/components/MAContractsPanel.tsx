import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  FileCheck2,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { AssetRecord, MAContract, RepairTicket } from '../types';

interface MAContractsPanelProps {
  contracts: MAContract[];
  repairs: RepairTicket[];
  assets: AssetRecord[];
  isAdmin: boolean;
  onCreateContract: (payload: {
    contractNo?: string;
    customerName: string;
    customerCompany?: string;
    customerPhone?: string;
    title: string;
    startDate: string;
    endDate: string;
    annualFee: number;
    visitQuota: number;
    slaHours: number;
    notes?: string;
  }) => Promise<void>;
  onUpdateContract: (id: string, patch: Partial<MAContract>) => Promise<void>;
  onDeleteContract?: (id: string) => Promise<void>;
  onSendExpiringAlert?: () => Promise<{ ok: boolean; expiringCount: number }>;
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function daysBetween(fromYmd: string, toYmd: string): number {
  const a = new Date(`${fromYmd}T00:00:00`).getTime();
  const b = new Date(`${toYmd}T00:00:00`).getTime();
  return Math.floor((b - a) / 86400000);
}

export const MAContractsPanel: React.FC<MAContractsPanelProps> = ({
  contracts,
  repairs,
  isAdmin,
  onCreateContract,
  onUpdateContract,
  onDeleteContract,
  onSendExpiringAlert,
}) => {
  const today = useMemo(() => todayYmd(), []);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingAlert, setSendingAlert] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [warrantySearch, setWarrantySearch] = useState('');

  // Form fields
  const [contractNo, setContractNo] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerCompany, setCustomerCompany] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(() => todayYmd());
  const [endDate, setEndDate] = useState(() => addDaysYmd(todayYmd(), 365));
  const [annualFee, setAnnualFee] = useState('');
  const [visitQuota, setVisitQuota] = useState('12');
  const [slaHours, setSlaHours] = useState('24');
  const [notes, setNotes] = useState('');

  const maStats = useMemo(() => {
    let active = 0;
    let expiringSoon = 0;
    let totalAnnualValue = 0;
    for (const c of contracts) {
      if (c.status === 'CANCELLED') continue;
      const rem = daysBetween(today, c.endDate);
      if (rem >= 0) {
        active += 1;
        totalAnnualValue += Number(c.annualFee) || 0;
        if (rem <= 30) expiringSoon += 1;
      }
    }
    return { active, expiringSoon, totalAnnualValue };
  }, [contracts, today]);

  const warrantyTickets = useMemo(() => {
    const q = warrantySearch.trim().toLowerCase();
    return repairs
      .filter((r) => Boolean(r.warrantyUntil) || (r.warrantyDays && r.warrantyDays > 0))
      .filter((r) => {
        if (!q) return true;
        return (
          r.id.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          (r.company || '').toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          (r.assetName || '').toLowerCase().includes(q) ||
          r.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.warrantyUntil || '').localeCompare(a.warrantyUntil || ''));
  }, [repairs, warrantySearch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!customerName.trim() || !title.trim()) {
      setNotice({ type: 'err', text: 'กรุณาระบุชื่อลูกค้าและชื่อสัญญา MA' });
      return;
    }
    setSaving(true);
    try {
      await onCreateContract({
        contractNo: contractNo.trim() || undefined,
        customerName: customerName.trim(),
        customerCompany: customerCompany.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        title: title.trim(),
        startDate,
        endDate,
        annualFee: Math.max(0, Number(annualFee) || 0),
        visitQuota: Math.max(0, Number(visitQuota) || 12),
        slaHours: Math.max(1, Number(slaHours) || 24),
        notes: notes.trim() || undefined,
      });
      setShowCreate(false);
      setContractNo('');
      setCustomerName('');
      setCustomerCompany('');
      setCustomerPhone('');
      setTitle('');
      setAnnualFee('');
      setNotes('');
      setNotice({ type: 'ok', text: 'บันทึกสัญญา MA เรียบร้อยแล้ว' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'บันทึกสัญญาไม่สำเร็จ' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendAlert = async () => {
    if (!onSendExpiringAlert) return;
    setNotice(null);
    setSendingAlert(true);
    try {
      const res = await onSendExpiringAlert();
      setNotice({
        type: 'ok',
        text: `ส่งแจ้งเตือนสัญญา MA ใกล้หมดอายุเข้า LINE แล้ว (${res.expiringCount} สัญญาภายใน 30 วัน)`,
      });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'ส่งแจ้งเตือน LINE ไม่สำเร็จ' });
    } finally {
      setSendingAlert(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-slate-500">สัญญา MA ที่ยังมีผล</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">{maStats.active}</div>
          <div className="text-[11px] text-slate-400">
            มูลค่ารวม ฿{(Number(maStats.totalAnnualValue) || 0).toLocaleString('th-TH')}/ปี
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-amber-700">ใกล้หมดอายุภายใน 30 วัน</div>
          <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1">{maStats.expiringSoon}</div>
          <div className="text-[11px] text-slate-400">ควรเสนอต่อสัญญาล่วงหน้า</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-emerald-700">งานซ่อมที่อยู่ในระยะรับประกัน</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {warrantyTickets.filter((r) => r.warrantyUntil && r.warrantyUntil >= today).length}
          </div>
          <div className="text-[11px] text-slate-400">จากทั้งหมด {warrantyTickets.length} ใบงานที่มีประกัน</div>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Section A: Annual MA Contracts */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">สัญญาบริการบำรุงรักษารายปี (MA Contracts)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ติดตามวันหมดอายุ โควต้าเข้าตรวจ (PM Visits) และ SLA การเข้าหน้างานของลูกค้าแต่ละราย
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSendAlert()}
                disabled={sendingAlert}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Bell className="w-3.5 h-3.5" />
                {sendingAlert ? 'กำลังส่ง LINE...' : 'เตือนใกล้หมดอายุเข้า LINE'}
              </button>
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-white text-xs font-semibold"
                style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มสัญญา MA
              </button>
            </div>
          )}
        </div>

        {showCreate && isAdmin && (
          <form onSubmit={handleCreate} className="p-5 bg-slate-50/70 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">เพิ่มสัญญาบริการรายปีใหม่</span>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">เลขที่สัญญา (เว้นว่างเพื่อสร้างอัตโนมัติ)</label>
                <input
                  type="text"
                  value={contractNo}
                  onChange={(e) => setContractNo(e.target.value)}
                  placeholder="MA-2026-001"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ชื่อลูกค้า *</label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">บริษัท / โครงการ</label>
                <input
                  type="text"
                  value={customerCompany}
                  onChange={(e) => setCustomerCompany(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">ขอบเขตงานสัญญา *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น บำรุงรักษาระบบแอร์ 24 เครื่อง และระบบไฟฟ้าอาคาร"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">เบอร์ติดต่อ</label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">วันเริ่มสัญญา</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">วันหมดอายุ</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ค่าสัญญารายปี (฿)</label>
                <input
                  type="number"
                  min={0}
                  value={annualFee}
                  onChange={(e) => setAnnualFee(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">โควต้าเข้าตรวจ (ครั้ง/ปี)</label>
                <input
                  type="number"
                  min={0}
                  value={visitQuota}
                  onChange={(e) => setVisitQuota(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">SLA เข้าหน้างาน (ชม.)</label>
                <input
                  type="number"
                  min={1}
                  value={slaHours}
                  onChange={(e) => setSlaHours(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-1.5 rounded-lg text-white text-xs font-semibold disabled:opacity-50"
                style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกสัญญา MA'}
              </button>
            </div>
          </form>
        )}

        {contracts.length === 0 ? (
          <div className="p-8 text-center">
            <FileCheck2 className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700">ยังไม่มีข้อมูลสัญญาบริการรายปี (MA)</div>
            <p className="text-xs text-slate-500 mt-1">
              เพิ่มสัญญาลูกค้าประจำเพื่อติดตามวันหมดอายุ โควต้าเข้าตรวจ PM และแจ้งเตือนต่อสัญญาผ่าน LINE
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {contracts.map((c) => {
              const remDays = daysBetween(today, c.endDate);
              const isExpired = remDays < 0 || c.status === 'EXPIRED';
              const isExpiring = !isExpired && c.status !== 'CANCELLED' && remDays <= 30;
              return (
                <div key={c.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-mono font-bold text-slate-900">{c.contractNo}</span>
                      <span className="font-semibold text-slate-800">{c.customerName}</span>
                      {c.customerCompany && <span className="text-xs text-slate-500">({c.customerCompany})</span>}
                      <span className="text-slate-300">·</span>
                      <span
                        className={`text-xs font-bold ${
                          c.status === 'CANCELLED'
                            ? 'text-slate-400'
                            : isExpired
                              ? 'text-red-600'
                              : isExpiring
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                        }`}
                      >
                        {c.status === 'CANCELLED'
                          ? 'ยกเลิกแล้ว'
                          : isExpired
                            ? 'หมดอายุแล้ว'
                            : isExpiring
                              ? `ใกล้หมดอายุ (เหลือ ${remDays} วัน)`
                              : `มีผลใช้งาน (เหลือ ${remDays} วัน)`}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600">{c.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                      ระยะสัญญา {c.startDate} ถึง {c.endDate} · ค่าบริการ ฿{(Number(c.annualFee) || 0).toLocaleString('th-TH')}/ปี · เข้าตรวจแล้ว {c.visitsUsed}/{c.visitQuota} ครั้ง · SLA {c.slaHours || 24} ชม.
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateContract(c.id, { visitsUsed: Math.min(c.visitQuota || 365, c.visitsUsed + 1) })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        +1 ครั้งเข้าตรวจ
                      </button>
                      {onDeleteContract && (
                        <button
                          type="button"
                          onClick={() => void onDeleteContract(c.id)}
                          title="ลบสัญญา"
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section B: Repair Warranty Lookup */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">ทะเบียนตรวจสอบรับประกันงานซ่อม (Repair Warranty)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ค้นหาตามรหัสใบงาน ชื่อลูกค้า แผนก หรือเครื่องจักร เพื่อตรวจสอบสิทธิ์เคลมซ่อมฟรีในระยะประกัน
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={warrantySearch}
              onChange={(e) => setWarrantySearch(e.target.value)}
              placeholder="ค้นหาเลขงาน / ลูกค้า / เครื่อง..."
              className="w-full rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {warrantyTickets.length === 0 ? (
          <div className="p-8 text-center">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700">ยังไม่มีรายการงานซ่อมที่กำหนดระยะรับประกัน</div>
            <p className="text-xs text-slate-500 mt-1">
              สามารถกำหนดระยะรับประกัน (30 / 90 / 180 / 365 วัน) ได้ในหน้ารายละเอียดใบงานเมื่อปิดงานซ่อม
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {warrantyTickets.map((t) => {
              const rem = t.warrantyUntil ? daysBetween(today, t.warrantyUntil) : null;
              const inWarranty = rem !== null && rem >= 0;
              return (
                <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-mono font-bold text-slate-900">{t.id}</span>
                      <span className="font-semibold text-slate-700">{t.name}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600">{t.department}</span>
                      {t.assetName && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{t.assetName}</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{t.description}</div>
                  </div>
                  <div className="text-left sm:text-right font-mono tabular-nums text-xs shrink-0">
                    {t.warrantyUntil ? (
                      <>
                        <div className={`font-bold ${inWarranty ? 'text-emerald-700' : 'text-red-600'}`}>
                          {inWarranty ? `อยู่ในประกัน (เหลือ ${rem} วัน)` : 'หมดระยะรับประกันแล้ว'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          ประกัน {t.warrantyDays || 0} วัน · ถึง {t.warrantyUntil}
                        </div>
                      </>
                    ) : (
                      <div className="text-slate-500">
                        ตั้งรับประกัน {t.warrantyDays} วัน (เริ่มนับเมื่อปิดงาน)
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
