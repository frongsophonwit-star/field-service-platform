import React, { useEffect, useState } from "react";
import {
  broadcastDiagnosticToStaff,
  buildStaffReturnLink,
  getLiveDiagnosticSnapshot,
  pushToUnifiedSheet,
  resolveDeepLinkContext,
  resolveUnifiedGasConfig,
  subscribeLiveDiagnosticSnapshot,
} from "../utils/unifiedBridge";

export function UnifiedSyncFloatingButton({
  sourceApp,
}: {
  sourceApp: "OBD2_SCANNER" | "FIELD_DIAG";
}) {
  const [status, setStatus] = useState<string>("");
  const [statusTone, setStatusTone] = useState<"info" | "ok" | "err">("info");
  const [isSending, setIsSending] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [gasUrlDraft, setGasUrlDraft] = useState("");
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [, setTick] = useState(0);

  useEffect(() => {
    return subscribeLiveDiagnosticSnapshot(() => setTick((t) => t + 1));
  }, []);

  if (typeof window !== "undefined") {
    const modeParam = new URLSearchParams(window.location.search).get("mode")?.toLowerCase();
    if (modeParam === "demo") return null;
  }

  const ctx = resolveDeepLinkContext();
  const jobId = ctx.jobId || "STANDALONE";
  const assetId = ctx.assetId || "UNASSIGNED";
  const snapshot = getLiveDiagnosticSnapshot();

  const buildSummary = () => {
    if (snapshot?.summary?.trim()) return snapshot.summary.trim();
    const parts = [`Diagnostic sync from ${sourceApp}`];
    if (ctx.assetName) parts.push(`Asset: ${ctx.assetName}`);
    if (ctx.dtc) parts.push(`DTC: ${ctx.dtc}`);
    return parts.join(" · ");
  };

  const executeSync = async (overrideUrl?: string, overrideKey?: string) => {
    const cfg = resolveUnifiedGasConfig();
    const targetUrl = (overrideUrl ?? cfg.gasUrl).trim();
    const targetKey = (overrideKey ?? cfg.apiKey).trim();
    const summary = buildSummary();

    // Always broadcast live to staff-main if open in another tab/opener
    broadcastDiagnosticToStaff({
      sourceApp,
      jobId,
      assetId,
      summary,
      dtcCodes: snapshot?.dtcCodes,
      recommendedParts: snapshot?.recommendedParts,
    });

    if (!targetUrl || !targetKey) {
      setGasUrlDraft(targetUrl);
      setApiKeyDraft(targetKey);
      setConfigOpen(true);
      setStatus("กรุณาตั้งค่า GAS URL และ API Key");
      setStatusTone("info");
      return;
    }

    setIsSending(true);
    setStatus("กำลังส่ง...");
    setStatusTone("info");
    try {
      const result = await pushToUnifiedSheet(targetUrl, targetKey, {
        tenantId: cfg.tenantId,
        siteCode: cfg.siteCode,
        sourceApp,
        eventType: "DIAG_RESULT",
        jobId,
        assetId,
        eventId: `${sourceApp}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        record: {
          summary,
          title: snapshot?.title || "",
          dtc_codes: (snapshot?.dtcCodes || []).join(","),
          recommended_parts: (snapshot?.recommendedParts || []).join(","),
          job_id: jobId,
          asset_id: assetId,
          asset_name: ctx.assetName || "",
          url: window.location.href,
          ...(snapshot?.extra || {}),
        },
      });
      if (!result.ok || result.skipped) {
        setStatus("ส่งไม่สำเร็จ (ยังไม่ได้ตั้งค่า GAS/API Key)");
        setStatusTone("err");
        return;
      }
      setStatus("ส่งเข้าใบงานแล้ว ✓");
      setStatusTone("ok");
    } catch {
      setStatus("ส่งไม่สำเร็จ (เช็กเน็ต/คีย์)");
      setStatusTone("err");
    } finally {
      setIsSending(false);
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = gasUrlDraft.trim();
    const cleanKey = apiKeyDraft.trim();
    if (!cleanUrl || !cleanKey) {
      setStatus("กรุณากรอก URL /exec และ API Key ให้ครบ");
      setStatusTone("err");
      return;
    }
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setStatus("URL ต้องขึ้นต้นด้วย https://");
        setStatusTone("err");
        return;
      }
      window.localStorage.setItem("techflow_gas_url", cleanUrl);
      window.localStorage.setItem("techflow_api_key", cleanKey);
    } catch {
      setStatus("รูปแบบ URL ไม่ถูกต้อง");
      setStatusTone("err");
      return;
    }
    setConfigOpen(false);
    void executeSync(cleanUrl, cleanKey);
  };

  const returnHref = ctx.returnUrl
    ? buildStaffReturnLink(ctx.returnUrl, {
        sourceApp,
        jobId,
        summary: buildSummary(),
        dtcCodes: snapshot?.dtcCodes,
        recommendedParts: snapshot?.recommendedParts,
      })
    : "";

  return (
    <div
      className="no-print fixed right-3 sm:right-4 z-40 flex flex-col items-end gap-2 max-w-[calc(100vw-1.5rem)]"
      style={{ bottom: "calc(5.25rem + env(safe-area-inset-bottom, 0px))" }}
    >
      {configOpen && (
        <form
          onSubmit={handleSaveConfig}
          className="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-white shadow-2xl space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-300">ตั้งค่าซิงก์ใบงานกลาง (GAS)</span>
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:text-white"
              aria-label="ปิดหน้าต่างตั้งค่า"
            >
              ✕
            </button>
          </div>
          <input
            type="url"
            value={gasUrlDraft}
            onChange={(e) => setGasUrlDraft(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <input
            type="password"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="INGEST_API_KEY"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white placeholder:text-slate-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              บันทึกและส่งทันที
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {status && (
          <span
            role="status"
            className={`rounded-lg px-2.5 py-1.5 text-xs font-medium shadow-md ${
              statusTone === "ok"
                ? "bg-emerald-950 text-emerald-300 border border-emerald-700"
                : statusTone === "err"
                  ? "bg-rose-950 text-rose-200 border border-rose-700"
                  : "bg-slate-900 text-sky-300 border border-slate-700"
            }`}
          >
            {status}
          </span>
        )}
        {returnHref && (
          <a
            href={returnHref}
            className="inline-flex min-h-[40px] items-center rounded-full border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-lg hover:bg-slate-800"
          >
            ↩ กลับใบงานหลัก
          </a>
        )}
        <button
          type="button"
          disabled={isSending}
          onClick={() => void executeSync()}
          className="inline-flex min-h-[40px] items-center rounded-full bg-sky-600 hover:bg-sky-500 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white shadow-lg transition-colors cursor-pointer"
        >
          {isSending ? "กำลังส่ง..." : `ส่งผลตรวจเข้าใบงานกลาง (${jobId})`}
        </button>
      </div>
    </div>
  );
}
