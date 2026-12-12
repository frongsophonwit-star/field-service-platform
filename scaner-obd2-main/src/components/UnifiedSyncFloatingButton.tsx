import React, { useState } from "react";
import { pushToUnifiedSheet } from "../utils/unifiedBridge";

export function UnifiedSyncFloatingButton({ sourceApp }: { sourceApp: "OBD2_SCANNER" | "FIELD_DIAG" }) {
  const [status, setStatus] = useState<string>("");
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const jobId = params?.get("job_id") || "STANDALONE";
  const assetId = params?.get("asset_id") || "UNASSIGNED";

  const handleSync = async () => {
    const gasUrl = localStorage.getItem("techflow_gas_url") || import.meta.env.VITE_GAS_WEBAPP_URL || "";
    const apiKey = localStorage.getItem("techflow_api_key") || import.meta.env.VITE_INGEST_API_KEY || "";
    const tenantId = params?.get("tenant_id") || localStorage.getItem("techflow_tenant_id") || "default-tenant";
    if (!gasUrl || !apiKey) {
      const inputUrl = window.prompt("ใส่ URL /exec ของ Google Apps Script (PROD-GAS):", gasUrl);
      const inputKey = window.prompt("ใส่ INGEST_API_KEY:", apiKey);
      if (!inputUrl || !inputKey) return;
      localStorage.setItem("techflow_gas_url", inputUrl.trim());
      localStorage.setItem("techflow_api_key", inputKey.trim());
    }
    setStatus("กำลังส่ง...");
    try {
      await pushToUnifiedSheet(
        localStorage.getItem("techflow_gas_url") || gasUrl,
        localStorage.getItem("techflow_api_key") || apiKey,
        {
          tenantId,
          siteCode: "FIELD-OPS",
          sourceApp,
          eventType: "DIAG_RESULT",
          jobId,
          assetId,
          eventId: `${sourceApp}-${Date.now()}`,
          record: { summary: `Diagnostic sync from ${sourceApp}`, job_id: jobId, asset_id: assetId, url: window.location.href }
        }
      );
      setStatus("ส่งเข้าใบงานแล้ว ✓");
    } catch {
      setStatus("ส่งไม่สำเร็จ (เช็กเน็ต/คีย์)");
    }
  };

  return (
    <div style={{ position: "fixed", bottom: 16, right: 16, zIndex: 9999, display: "flex", alignItems: "center", gap: 8 }}>
      {status && <span style={{ background: "#0f172a", color: "#38bdf8", padding: "6px 10px", borderRadius: 8, fontSize: 12 }}>{status}</span>}
      <button
        onClick={handleSync}
        style={{ background: "#0284c7", color: "#fff", border: "none", borderRadius: 999, padding: "10px 16px", fontWeight: 600, fontSize: 13, boxShadow: "0 4px 12px rgba(0,0,0,0.25)", cursor: "pointer" }}
      >
        ส่งผลตรวจเข้าใบงานกลาง ({jobId})
      </button>
    </div>
  );
}
