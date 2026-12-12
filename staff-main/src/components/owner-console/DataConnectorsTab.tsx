import React from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  ConnectorDescriptor,
  ConnectorPingResult,
  CoreEnvMode,
} from '../../services/coreDataAdapter';
import { formatThaiDateTime, formatThaiNumber } from './formatters';

interface DataConnectorsTabProps {
  connector: ConnectorDescriptor;
  envMode: CoreEnvMode;
  lastPing: ConnectorPingResult | null;
  pingHistory: ConnectorPingResult[];
  inFlightKeys: ReadonlySet<string>;
  onPingConnector: () => Promise<void>;
  onClearCache: () => void;
  onExportJson: () => Promise<void>;
  onExportCsv: () => Promise<void>;
}

export const DataConnectorsTab: React.FC<DataConnectorsTabProps> = ({
  connector,
  envMode,
  lastPing,
  pingHistory,
  inFlightKeys,
  onPingConnector,
  onClearCache,
  onExportJson,
  onExportCsv,
}) => {
  const isPinging = inFlightKeys.has('connector:ping');
  const isExportingJson = inFlightKeys.has('connector:export_json');
  const isExportingCsv = inFlightKeys.has('connector:export_csv');
  const cacheSeconds = Math.round((Number(connector.cacheTtlMs) || 45000) / 1000);

  return (
    <div className="space-y-5">
      {/* Active Connector & Postgres Standby Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Google Sheets Active Connector */}
        <div
          className={`rounded-xl border p-5 space-y-3 ${
            connector.kind === 'GOOGLE_SHEETS'
              ? 'border-emerald-300 bg-white ring-1 ring-emerald-200/70'
              : 'border-slate-200 bg-slate-50/70'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Google Sheets / Apps Script</div>
                <div className="text-[11px] font-mono text-slate-500">SheetsCoreAdapter</div>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                connector.kind === 'GOOGLE_SHEETS'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {connector.kind === 'GOOGLE_SHEETS' ? 'ACTIVE' : 'STANDBY'}
            </span>
          </div>

          <div className="space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">สภาพแวดล้อม:</span>
              <span
                className={`font-mono font-bold ${
                  envMode === 'PROD' ? 'text-red-600' : 'text-emerald-700'
                }`}
              >
                {envMode}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Client TTL Cache:</span>
              <span className="font-mono font-semibold text-slate-800">
                {formatThaiNumber(cacheSeconds)} วินาที
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">UTF-8 & Formula Guard:</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Strict Enabled
              </span>
            </div>
            <div className="pt-1">
              <div className="text-[11px] text-slate-400">Endpoint ปัจจุบัน:</div>
              <div className="mt-0.5 truncate rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-700">
                {connector.endpointLabel}
              </div>
            </div>
          </div>
        </div>

        {/* PostgreSQL Future-Ready Connector */}
        <div
          className={`rounded-xl border p-5 space-y-3 ${
            connector.kind === 'POSTGRESQL'
              ? 'border-blue-300 bg-white ring-1 ring-blue-200/70'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
                <Database className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">PostgreSQL (Future Migration)</div>
                <div className="text-[11px] font-mono text-slate-500">PostgresCoreAdapter</div>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                connector.kind === 'POSTGRESQL'
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {connector.kind === 'POSTGRESQL' ? 'ACTIVE' : 'READY TO SWAP'}
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            ชั้น UI ของ Control Center เรียกใช้งานผ่าน Interface กลาง{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              CoreDataAdapter
            </code>{' '}
            ทั้งหมด เมื่อ Backend PostgreSQL พร้อมใช้งาน สามารถสลับได้ทันทีโดยตั้งค่า{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              VITE_CORE_DATA_ADAPTER=POSTGRESQL
            </code>{' '}
            และ{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
              VITE_PG_ADAPTER_LIVE=true
            </code>{' '}
            โดยไม่ต้องแก้ไขไฟล์ UI
          </p>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[11px] font-mono text-slate-600 space-y-0.5">
            <div>Tables: tenants, tenant_apps, users_roles, system_health, audit_logs</div>
            <div>Contract: /api/v2/pg/* (schema: control_center)</div>
          </div>
        </div>
      </div>

      {/* Ping & Latency Test + Export Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#0B3D91]" />
              ทดสอบการเชื่อมต่อ (Ping & Latency Test) และส่งออกข้อมูล
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              วัดความหน่วงของตัวเชื่อมต่อปัจจุบัน ล้างแคชฝั่ง Client หรือ Export Snapshot เพื่อเตรียม Migrate ฐานข้อมูล
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onPingConnector()}
              disabled={isPinging}
              className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isPinging ? 'animate-spin' : ''}`} />
              {isPinging ? 'กำลัง Ping...' : 'Ping & Latency Test'}
            </button>
            <button
              type="button"
              onClick={onClearCache}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <HardDrive className="h-3.5 w-3.5" />
              ล้าง Client Cache
            </button>
            <button
              type="button"
              onClick={() => void onExportJson()}
              disabled={isExportingJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isExportingJson ? 'กำลังส่งออก...' : 'Export JSON'}
            </button>
            <button
              type="button"
              onClick={() => void onExportCsv()}
              disabled={isExportingCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {isExportingCsv ? 'กำลังส่งออก...' : 'Export CSV'}
            </button>
          </div>
        </div>

        {/* Last Ping Result */}
        {lastPing ? (
          <div
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              lastPing.ok
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-red-200 bg-red-50/70'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {lastPing.ok ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="text-xs font-bold text-slate-900">{lastPing.message}</div>
                <div className="text-[11px] font-mono text-slate-600 mt-0.5">
                  {lastPing.endpoint} · ตรวจเมื่อ {formatThaiDateTime(lastPing.checkedAt)}
                </div>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-[10px] font-semibold uppercase text-slate-500">Latency</div>
              <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatThaiNumber(lastPing.latencyMs)} ms
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500">
            กดปุ่ม &ldquo;Ping & Latency Test&rdquo; เพื่อวัดความเร็วตอบกลับของตัวเชื่อมต่อปัจจุบัน
          </div>
        )}

        {/* Recent Ping History */}
        {pingHistory.length > 0 && (
          <div>
            <div className="text-xs font-semibold text-slate-700 mb-2">ผลการทดสอบล่าสุด</div>
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
              {pingHistory.slice(0, 5).map((item, idx) => (
                <div
                  key={`${item.checkedAt}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs bg-white"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        item.ok ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {formatThaiDateTime(item.checkedAt)}
                    </span>
                    <span className="truncate text-slate-700">{item.message}</span>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-slate-800 shrink-0">
                    {formatThaiNumber(item.latencyMs)} ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
