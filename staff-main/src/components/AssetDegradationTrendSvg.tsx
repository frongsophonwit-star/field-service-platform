import React, { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';
import type { EngineeringMeasurementEntry } from '@field-service/contracts/technician-os-phase52';
import { getSeverityBadgeMeta } from '../utils/engineeringMeasurement';

interface AssetDegradationTrendSvgProps {
  assetId: string;
  entries: readonly EngineeringMeasurementEntry[];
  selectedParameterKey?: string;
  onSelectParameterKey?: (key: string) => void;
}

function formatShortDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '-';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

export const AssetDegradationTrendSvg: React.FC<AssetDegradationTrendSvgProps> = ({
  assetId,
  entries,
  selectedParameterKey,
  onSelectParameterKey,
}) => {
  const numericEntries = useMemo(
    () =>
      entries
        .filter(
          (e) =>
            e.measuredValue !== null &&
            e.measuredValue !== undefined &&
            Number.isFinite(e.measuredValue)
        )
        .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt)),
    [entries]
  );

  const parameterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of numericEntries) {
      if (!map.has(e.parameterKey)) {
        map.set(e.parameterKey, `${e.parameterLabel} (${e.unit})`);
      }
    }
    return Array.from(map.entries());
  }, [numericEntries]);

  const activeParamKey = useMemo(() => {
    if (selectedParameterKey && parameterOptions.some(([k]) => k === selectedParameterKey)) {
      return selectedParameterKey;
    }
    return parameterOptions[0]?.[0] || '';
  }, [selectedParameterKey, parameterOptions]);

  const series = useMemo(
    () => numericEntries.filter((e) => e.parameterKey === activeParamKey).slice(-14),
    [numericEntries, activeParamKey]
  );

  if (!assetId.trim()) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
        ระบุรหัสเครื่องจักร (Asset ID) เพื่อดูกราฟแนวโน้มความเสื่อมสภาพ
      </div>
    );
  }

  if (series.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center text-xs text-slate-500">
        ยังไม่มีข้อมูลค่าตรวจวัดของเครื่อง <strong>{assetId}</strong> สำหรับแสดงกราฟแนวโน้ม (INSUFFICIENT_DATA)
      </div>
    );
  }

  const width = 560;
  const height = 190;
  const padL = 46;
  const padR = 18;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const latestThreshold = series[series.length - 1].threshold;
  const values = series.map((s) => Number(s.measuredValue) || 0);
  const rawMin = Math.min(...values, latestThreshold.normalMin);
  const rawMax = Math.max(...values, latestThreshold.normalMax);
  const spread = Math.max(rawMax - rawMin, 1);
  const yMin = rawMin - spread * 0.15;
  const yMax = rawMax + spread * 0.15;
  const yRange = Math.max(yMax - yMin, 1);

  const toX = (idx: number) =>
    series.length === 1 ? padL + plotW / 2 : padL + (idx / (series.length - 1)) * plotW;
  const toY = (val: number) => padT + plotH - ((val - yMin) / yRange) * plotH;

  const bandTop = Math.max(padT, Math.min(padT + plotH, toY(latestThreshold.normalMax)));
  const bandBottom = Math.max(padT, Math.min(padT + plotH, toY(latestThreshold.normalMin)));
  const bandHeight = Math.max(2, bandBottom - bandTop);

  const polylinePoints = series
    .map((pt, idx) => `${toX(idx).toFixed(1)},${toY(Number(pt.measuredValue) || 0).toFixed(1)}`)
    .join(' ');

  const unit = series[0].unit;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-[#0B3D91]" />
          <h3 className="text-xs font-extrabold text-slate-900">
            กราฟแนวโน้มความเสื่อมสภาพรายเครื่อง ({assetId})
          </h3>
        </div>
        {parameterOptions.length > 1 && onSelectParameterKey && (
          <select
            value={activeParamKey}
            onChange={(e) => onSelectParameterKey(e.target.value)}
            className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700"
          >
            {parameterOptions.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[320px] select-none"
          role="img"
          aria-label={`กราฟแนวโน้มค่าตรวจวัด ${series[0].parameterLabel} ของ ${assetId}`}
        >
          {/* Normal operating range band */}
          <rect
            x={padL}
            y={bandTop}
            width={plotW}
            height={bandHeight}
            fill="#ECFDF5"
            stroke="#A7F3D0"
            strokeWidth="1"
          />

          {/* Horizontal reference grid */}
          {[yMax, (yMax + yMin) / 2, yMin].map((tickVal, idx) => {
            const y = toY(tickVal);
            return (
              <g key={idx}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9"
                  fill="#64748B"
                  fontFamily="monospace"
                >
                  {(Number(tickVal) || 0).toFixed(1)}
                </text>
              </g>
            );
          })}

          {/* Trend line */}
          {series.length > 1 && (
            <polyline
              fill="none"
              stroke="#0B3D91"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}

          {/* Data points */}
          {series.map((pt, idx) => {
            const cx = toX(idx);
            const cy = toY(Number(pt.measuredValue) || 0);
            const meta = getSeverityBadgeMeta(pt.status);
            const isAfter = pt.phase === 'AFTER_REPAIR';
            return (
              <g key={pt.id}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isAfter ? 5.5 : 4.5}
                  fill={meta.dotColor}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                >
                  <title>
                    {`${pt.parameterLabel}: ${pt.measuredValue} ${unit} (${pt.status}) | ${
                      isAfter ? 'หลังซ่อม' : 'ก่อนซ่อม'
                    } | ${formatShortDate(pt.recordedAt)}`}
                  </title>
                </circle>
                {(idx === 0 || idx === series.length - 1 || series.length <= 5) && (
                  <text
                    x={cx}
                    y={height - 10}
                    textAnchor="middle"
                    fontSize="8.5"
                    fill="#64748B"
                    fontFamily="monospace"
                  >
                    {formatShortDate(pt.recordedAt).split(' ')[0]}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          เกณฑ์ปกติ:{' '}
          <strong className="font-mono text-emerald-700">
            {(Number(latestThreshold.normalMin) || 0).toLocaleString('th-TH')} –{' '}
            {(Number(latestThreshold.normalMax) || 0).toLocaleString('th-TH')} {unit}
          </strong>
        </span>
        <div className="flex flex-wrap items-center gap-2.5 text-[10px] font-semibold">
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-600" /> PASS
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" /> WARN
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-orange-600" /> FAIL
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-rose-600" /> CRITICAL
          </span>
        </div>
      </div>
    </div>
  );
};
