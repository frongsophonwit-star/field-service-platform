import React, { useMemo, useState } from 'react';
import {
  Compass,
  ExternalLink,
  Fuel,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Sparkles,
} from 'lucide-react';
import type { RepairTicket, RouteOptimizationResult } from '../types';
import { optimizeJobDispatchRoute } from '../utils/enterpriseLogic';

interface SmartRoutePanelProps {
  repairs: RepairTicket[];
  onOptimizeServer?: (params: {
    originLat?: number;
    originLng?: number;
    department?: string;
  }) => Promise<RouteOptimizationResult>;
  onSelectTicket?: (ticket: RepairTicket) => void;
}

export const SmartRoutePanel: React.FC<SmartRoutePanelProps> = ({
  repairs,
  onOptimizeServer,
  onSelectTicket,
}) => {
  const [originLat, setOriginLat] = useState<string>('');
  const [originLng, setOriginLng] = useState<string>('');
  const [locating, setLocating] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [serverResult, setServerResult] = useState<RouteOptimizationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openRepairs = useMemo(
    () => repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น'),
    [repairs]
  );

  const localResult = useMemo(() => {
    const lat = Number(originLat);
    const lng = Number(originLng);
    const hasOrigin = Number.isFinite(lat) && Number.isFinite(lng) && originLat !== '' && originLng !== '';
    return optimizeJobDispatchRoute({
      tickets: openRepairs,
      originLat: hasOrigin ? lat : undefined,
      originLng: hasOrigin ? lng : undefined,
    });
  }, [openRepairs, originLat, originLng]);

  const activeResult = serverResult || localResult;
  const ticketMap = useMemo(() => new Map(repairs.map((r) => [r.id, r])), [repairs]);

  const handleUseMyGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS');
      return;
    }
    setLocating(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setOriginLat(pos.coords.latitude.toFixed(6));
        setOriginLng(pos.coords.longitude.toFixed(6));
        setServerResult(null);
        setLocating(false);
      },
      () => {
        setErrorMsg('ไม่สามารถเข้าถึงตำแหน่ง GPS ได้ กรุณาอนุญาตการเข้าถึงตำแหน่งในเบราว์เซอร์');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleOptimize = async () => {
    setErrorMsg(null);
    if (!onOptimizeServer) return;
    setOptimizing(true);
    try {
      const lat = Number(originLat);
      const lng = Number(originLng);
      const res = await onOptimizeServer({
        originLat: originLat !== '' && Number.isFinite(lat) ? lat : undefined,
        originLng: originLng !== '' && Number.isFinite(lng) ? lng : undefined,
      });
      setServerResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'จัดเส้นทางไม่สำเร็จ');
    } finally {
      setOptimizing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1565C0]">
              <Route className="w-3.5 h-3.5" />
              Smart Route & Job Dispatch Optimization
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-0.5">
              จัดลำดับเส้นทางออกหน้างานอัตโนมัติ (GPS Nearest-Neighbor + 2-Opt)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              เรียงลำดับงานซ่อมที่มีพิกัด GPS พร้อมให้น้ำหนักงานด่วนมาก เพื่อลดระยะทางและประหยัดค่าน้ำมัน
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUseMyGps}
              disabled={locating}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5 text-[#1565C0]" />}
              ใช้พิกัดฉันตอนนี้
            </button>
            <button
              type="button"
              onClick={handleOptimize}
              disabled={optimizing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-semibold cursor-pointer"
            >
              {optimizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              คำนวณเส้นทางที่ดีที่สุด
            </button>
          </div>
        </div>

        {/* Optional Manual Origin Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">จุดเริ่มต้น Latitude (ไม่บังคับ)</label>
            <input
              type="text"
              value={originLat}
              onChange={(e) => {
                setOriginLat(e.target.value);
                setServerResult(null);
              }}
              placeholder="เช่น 13.756300"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1565C0]/30"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">จุดเริ่มต้น Longitude (ไม่บังคับ)</label>
            <input
              type="text"
              value={originLng}
              onChange={(e) => {
                setOriginLng(e.target.value);
                setServerResult(null);
              }}
              placeholder="เช่น 100.501800"
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#1565C0]/30"
            />
          </div>
          <div className="flex items-end">
            {activeResult.googleMapsUrl ? (
              <a
                href={activeResult.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
              >
                <Navigation className="w-3.5 h-3.5" />
                เปิดนำทาง Google Maps ({activeResult.stops.length} จุด)
                <ExternalLink className="w-3 h-3" />
              </a>
            ) : (
              <div className="w-full text-center px-3 py-2 rounded-lg bg-slate-100 text-slate-500 text-xs">
                ต้องมีใบงานพร้อมพิกัด GPS อย่างน้อย 1 จุด
              </div>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* Metrics Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-[#F4F7FB] border border-blue-100 p-3">
            <div className="text-[11px] text-slate-500">จุดหมายที่มี GPS</div>
            <div className="text-lg font-bold text-[#0B3D91] tabular-nums">{activeResult.stops.length} งาน</div>
          </div>
          <div className="rounded-xl bg-[#F4F7FB] border border-blue-100 p-3">
            <div className="text-[11px] text-slate-500">ระยะทางรวมประมาณ</div>
            <div className="text-lg font-bold text-slate-900 tabular-nums">{activeResult.totalDistanceKm} กม.</div>
          </div>
          <div className="rounded-xl bg-emerald-50/80 border border-emerald-200/70 p-3">
            <div className="text-[11px] text-emerald-700 flex items-center gap-1">
              <Fuel className="w-3 h-3" /> ประหยัดระยะทาง
            </div>
            <div className="text-lg font-bold text-emerald-700 tabular-nums">
              {activeResult.savedDistanceKm} กม.
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
            <div className="text-[11px] text-slate-500">งานใช้พิกัดโซนประมาณการ</div>
            <div className="text-lg font-bold text-slate-700 tabular-nums">
              {activeResult.stops.filter((s) => !s.hasExactGps).length} งาน
            </div>
          </div>
        </div>
      </div>

      {/* Ordered Route List */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2.5">
        <h4 className="text-sm font-bold text-slate-900">ลำดับการเข้าหน้างานที่แนะนำ</h4>
        {activeResult.stops.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            ยังไม่มีงานเปิดที่แนบพิกัด GPS (ช่างหรือลูกค้าสามารถกดแนบตำแหน่ง GPS ตอนแจ้งซ่อม/เช็คอินหน้างานได้)
          </div>
        ) : (
          <div className="space-y-2">
            {activeResult.stops.map((stop) => {
              const ticket = ticketMap.get(stop.ticketId);
              return (
                <div
                  key={stop.ticketId}
                  onClick={() => ticket && onSelectTicket?.(ticket)}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 hover:border-[#1565C0]/50 hover:bg-[#F4F7FB]/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-[#0B3D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {stop.order}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900">{stop.ticketId}</span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                          {stop.priority}
                        </span>
                        <span className="text-xs text-slate-700 truncate">
                          {stop.description || stop.issueGroup}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#1565C0]" />
                          {stop.department}
                        </span>
                        <span className="tabular-nums">
                          ({stop.lat.toFixed(4)}, {stop.lng.toFixed(4)})
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-[#0B3D91] tabular-nums">
                      +{stop.distanceFromPrevKm} กม.
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      ~{stop.etaMinutes} นาที
                    </div>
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
