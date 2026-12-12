import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AssetRecord,
  PredictiveAiSummary,
  PredictiveAssetRisk,
  RepairTicket,
  StockTransaction,
  UtilityForecastItem,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import {
  computePredictiveAssetRisks,
  computeUtilityForecast,
} from '../utils/enterpriseLogic';

interface PredictiveInsightsPanelProps {
  assets: AssetRecord[];
  repairs: RepairTicket[];
  transactions: StockTransaction[];
  utilityMeters: UtilityMeter[];
  utilityReadings: UtilityMeterReading[];
  onRequestAiInsights: (runAi: boolean) => Promise<{
    assetRisks: PredictiveAssetRisk[];
    utilityForecasts: UtilityForecastItem[];
    aiSummary?: PredictiveAiSummary | null;
    aiError?: string;
    generatedAt?: string;
  }>;
}

export const PredictiveInsightsPanel: React.FC<PredictiveInsightsPanelProps> = ({
  assets,
  repairs,
  transactions,
  utilityMeters,
  utilityReadings,
  onRequestAiInsights,
}) => {
  const localRisks = useMemo(
    () => computePredictiveAssetRisks({ assets, repairs, transactions }),
    [assets, repairs, transactions]
  );
  const localForecasts = useMemo(
    () => computeUtilityForecast(utilityMeters, utilityReadings),
    [utilityMeters, utilityReadings]
  );

  const [loadingAi, setLoadingAi] = useState(false);
  const [aiSummary, setAiSummary] = useState<PredictiveAiSummary | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const highRiskCount = localRisks.filter((r) => r.riskLevel === 'HIGH').length;
  const utilityAnomalyCount = localForecasts.filter((f) => f.anomalyRisk !== 'NORMAL').length;

  const handleAnalyzeWithAi = async () => {
    setLoadingAi(true);
    setAiError(null);
    try {
      const resp = await onRequestAiInsights(true);
      setAiSummary(resp.aiSummary || null);
      if (resp.aiError) {
        setAiError(resp.aiError);
      }
      setLastUpdated(resp.generatedAt || new Date().toISOString());
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'ไม่สามารถวิเคราะห์ด้วย AI ได้ในขณะนี้');
    } finally {
      setLoadingAi(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1565C0] mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            Predictive Maintenance & AI Insights
          </div>
          <h3 className="text-lg font-bold text-slate-900">
            พยากรณ์การเสื่อมสภาพเครื่องจักร & ตรวจจับความผิดปกติค่าน้ำ-ค่าไฟ
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            คำนวณคะแนนความเสี่ยงจากประวัติซ่อม การเบิกอะไหล่ อายุอุปกรณ์ และแนวโน้มหน่วยมิเตอร์ พร้อมบทสรุปผู้บริหารด้วย AI
          </p>
        </div>
        <button
          type="button"
          onClick={handleAnalyzeWithAi}
          disabled={loadingAi}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-sm font-semibold shadow-xs transition-colors disabled:opacity-60 cursor-pointer shrink-0"
        >
          {loadingAi ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {loadingAi ? 'กำลังวิเคราะห์ด้วย AI...' : 'วิเคราะห์เจาะลึกด้วย AI'}
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="text-xs text-slate-500">เครื่องจักรที่ติดตาม</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{localRisks.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">ประเมินจากประวัติซ่อม + อะไหล่</div>
        </div>
        <div className="bg-white rounded-xl border border-rose-200/80 p-4">
          <div className="text-xs text-rose-700 font-medium">เสี่ยงเสียสูง / วิกฤต</div>
          <div className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">{highRiskCount}</div>
          <div className="text-[11px] text-rose-600/80 mt-1">แนะนำวางแผน PM ล่วงหน้า</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200/80 p-4">
          <div className="text-xs text-amber-800 font-medium">มิเตอร์ผิดปกติ / แนวโน้มพุ่ง</div>
          <div className="text-2xl font-bold text-amber-600 mt-1 tabular-nums">{utilityAnomalyCount}</div>
          <div className="text-[11px] text-amber-700/80 mt-1">ตรวจจับด้วย Z-Score & Trend</div>
        </div>
        <div className="bg-white rounded-xl border border-blue-200/80 p-4">
          <div className="text-xs text-[#0B3D91] font-medium">มิเตอร์ที่พยากรณ์</div>
          <div className="text-2xl font-bold text-[#0B3D91] mt-1 tabular-nums">{localForecasts.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">
            {lastUpdated ? `อัปเดต ${new Date(lastUpdated).toLocaleTimeString('th-TH')}` : 'คำนวณแบบเรียลไทม์'}
          </div>
        </div>
      </div>

      {/* AI Executive Brief Result */}
      {aiError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">การวิเคราะห์ด้วย AI ยังไม่พร้อมใช้งาน (แสดงผลวิเคราะห์เชิงสถิติแทน)</div>
            <div className="mt-0.5 text-amber-800">{aiError}</div>
          </div>
        </div>
      )}

      {aiSummary && (
        <div className="bg-gradient-to-br from-[#F4F7FB] to-white rounded-2xl border border-[#1565C0]/25 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#0B3D91] font-bold text-sm">
              <Sparkles className="w-4 h-4" />
              บทสรุปพยากรณ์และข้อเสนอแนะเชิงรุก (AI Executive Insights)
            </div>
            <button
              type="button"
              onClick={handleAnalyzeWithAi}
              className="text-xs text-[#1565C0] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> วิเคราะห์ใหม่
            </button>
          </div>

          <p className="text-sm text-slate-800 leading-relaxed bg-white rounded-xl border border-slate-200/70 p-3.5">
            {aiSummary.executiveBrief}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="bg-white rounded-xl border border-rose-200/70 p-3.5">
              <div className="text-xs font-bold text-rose-700 mb-2 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5" /> แจ้งเตือนเครื่องจักรเสี่ยงเสีย
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {aiSummary.topFailureAlerts.length > 0 ? (
                  aiSummary.topFailureAlerts.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-rose-500 font-bold">•</span>
                      <span>
                        <strong className="text-slate-900">{item.assetName}</strong> ({item.riskLevel}):{' '}
                        {item.prediction} — <span className="text-[#0B3D91]">{item.action}</span>
                      </span>
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400">ไม่พบสัญญาณเสี่ยงรุนแรงในรอบนี้</li>
                )}
              </ul>
            </div>

            <div className="bg-white rounded-xl border border-amber-200/70 p-3.5">
              <div className="text-xs font-bold text-amber-800 mb-2 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" /> แนวโน้มค่าน้ำ-ค่าไฟผิดปกติ
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {aiSummary.utilityInsights.length > 0 ? (
                  aiSummary.utilityInsights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-amber-600 font-bold">•</span>
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400">อัตราการใช้น้ำ-ไฟอยู่ในเกณฑ์ปกติ</li>
                )}
              </ul>
            </div>

            <div className="bg-white rounded-xl border border-emerald-200/70 p-3.5">
              <div className="text-xs font-bold text-emerald-800 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> แนวทางลดต้นทุน & PM เชิงรุก
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {aiSummary.costSavingRecommendations.length > 0 ? (
                  aiSummary.costSavingRecommendations.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="text-emerald-600 font-bold">•</span>
                      <span>{item}</span>
                    </li>
                  ))
                ) : (
                  <li className="text-slate-400">ดำเนินการตามแผน PM ปกติ</li>
                )}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Two-Column Predictive Detail Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Machine Failure Prediction */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#0B3D91]" />
              อันดับความเสี่ยงเครื่องจักร (Failure Prediction)
            </h4>
            <span className="text-[11px] text-slate-500">Top {Math.min(8, localRisks.length)} รายการ</span>
          </div>

          {localRisks.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              ยังไม่มีทะเบียนเครื่องจักร/ทรัพย์สินในระบบ
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {localRisks.slice(0, 8).map((risk) => {
                const badgeCls =
                  risk.riskLevel === 'HIGH'
                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                    : risk.riskLevel === 'MEDIUM'
                      ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200';
                const barCls =
                  risk.riskLevel === 'HIGH'
                    ? 'bg-rose-500'
                    : risk.riskLevel === 'MEDIUM'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                return (
                  <div
                    key={risk.assetId}
                    className="rounded-xl border border-slate-200/80 p-3 bg-slate-50/40 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {risk.assetCode} · {risk.assetName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {risk.department || '-'} · ซ่อม 90 วัน: {risk.repairCount90d} ครั้ง · อะไหล่: {risk.partsUsedCount}
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold border shrink-0 tabular-nums ${badgeCls}`}>
                        {risk.riskScore}/100
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className={`h-full ${barCls}`} style={{ width: `${risk.riskScore}%` }} />
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {risk.reasons.join(' · ')}
                    </div>
                    <div className="text-[11px] font-medium text-[#0B3D91]">
                      แนะนำ: {risk.recommendedAction}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Utility Water / Electric Forecast & Anomaly */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0B3D91]" />
              พยากรณ์ค่าน้ำ-ค่าไฟรอบถัดไป & ตรวจจับความผิดปกติ
            </h4>
            <span className="text-[11px] text-slate-500">{localForecasts.length} มิเตอร์</span>
          </div>

          {localForecasts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              ยังไม่มีข้อมูลมิเตอร์น้ำ-ไฟในระบบ
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {localForecasts.map((f) => {
                const isAnomaly = f.anomalyRisk !== 'NORMAL';
                return (
                <div
                  key={f.meterId}
                  className={`rounded-xl border p-3 space-y-1.5 ${
                    isAnomaly
                      ? 'border-amber-300 bg-amber-50/50'
                      : 'border-slate-200/80 bg-slate-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {f.meterType === 'WATER' ? (
                        <Droplets className="w-4 h-4 text-sky-600 shrink-0" />
                      ) : (
                        <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <div className="text-xs font-bold text-slate-900 truncate">
                        {f.meterCode} · {f.meterName}
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1 text-[11px] font-semibold shrink-0">
                      {f.trendPct > 3 ? (
                        <span className="text-rose-600 inline-flex items-center gap-0.5">
                          <TrendingUp className="w-3.5 h-3.5" /> +{f.trendPct}%
                        </span>
                      ) : f.trendPct < -3 ? (
                        <span className="text-emerald-600 inline-flex items-center gap-0.5">
                          <TrendingDown className="w-3.5 h-3.5" /> {f.trendPct}%
                        </span>
                      ) : (
                        <span className="text-slate-500">คงที่ ({f.trendPct}%)</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] pt-1">
                    <div className="bg-white rounded-lg border border-slate-200/60 px-2 py-1.5">
                      <div className="text-slate-400">ล่าสุด</div>
                      <div className="font-bold text-slate-800 tabular-nums">
                        {(Number(f.lastUsage) || 0).toLocaleString()} {f.unit}
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200/60 px-2 py-1.5">
                      <div className="text-slate-400">ค่าเฉลี่ย</div>
                      <div className="font-bold text-slate-800 tabular-nums">
                        {(Number(f.avgUsage) || 0).toLocaleString()} {f.unit}
                      </div>
                    </div>
                    <div className="bg-white rounded-lg border border-blue-200/70 px-2 py-1.5">
                      <div className="text-[#0B3D91]">พยากรณ์รอบหน้า</div>
                      <div className="font-bold text-[#0B3D91] tabular-nums">
                        {(Number(f.predictedNextUsage) || 0).toLocaleString()} {f.unit}
                      </div>
                    </div>
                  </div>

                  {isAnomaly && (
                    <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1 pt-0.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      {f.reason}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
