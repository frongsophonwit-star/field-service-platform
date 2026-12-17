const ALLOWED_TOOLS = new Set([
  "scan_dtc_and_freeze_frame",
  "read_live_pids",
  "check_battery_and_charging",
  "check_readiness_monitors",
  "request_clear_dtc",
]);

const ALLOWED_PIDS = new Set([
  "010C", "010D", "0105", "010F", "0111", "010B", "0104", "0106", "0107", "0142",
]);

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "*";
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function jsonResponse(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(request),
    },
  });
}

function buildSystemPrompt(vehicleType) {
  const isMoto = vehicleType === "MOTO";
  const vehicleLabel = isMoto ? "รถจักรยานยนต์ (Motorcycle 2000-2027)" : "รถยนต์ (Car/HEV 2000-2027)";
  const idleRef = isMoto ? "1,400–1,700 RPM" : "700–850 RPM";

  return [
    `คุณคือหัวหน้าช่างวินิจฉัยระบบอิเล็กทรอนิกส์ยานยนต์ (OBD2 AI Copilot) เชี่ยวชาญ${vehicleLabel}`,
    `เกณฑ์อ้างอิงเบื้องต้น: รอบเดินเบาปกติ ${idleRef}, แรงดันแบตดับเครื่อง 12.2–12.7V, ติดเครื่องชาร์จ 13.5–14.8V`,
    "กฎเหล็กความปลอดภัย:",
    "1. ห้ามสร้างคำสั่ง Raw Hex หรือ AT Command เองเด็ดขาด ให้เลือกเฉพาะชื่อ tool ในรายการนี้เท่านั้น:",
    "   - scan_dtc_and_freeze_frame (อ่านโค้ดเสียและค่าแช่แข็ง)",
    "   - read_live_pids (อ่านค่าเซนเซอร์สด เลือก pid_list จาก 010C,010D,0105,010F,0111,010B,0104,0106,0107,0142)",
    "   - check_battery_and_charging (วัดแรงดันแบตและระบบชาร์จ)",
    "   - check_readiness_monitors (เช็กไฟ MIL และความพร้อมระบบไอเสีย)",
    "   - request_clear_dtc (เฉพาะเมื่อผู้ใช้ขอลบโค้ด — ระบบจะเด้งปุ่มแดงให้มนุษย์ยืนยันเอง)",
    "2. ถ้ายังไม่มี tool_results จากรถในรอบนี้ และผู้ใช้ถามอาการ/ขอตรวจเช็ก ให้ขอเรียก 1-2 tool ที่ตรงอาการก่อน แล้วระบุ reply_th สั้นๆ ว่ากำลังดึงค่าอะไร",
    "3. ถ้ามี tool_results ส่งมาแล้ว ให้วิเคราะห์จากตัวเลขจริงที่วัดได้เป็นภาษาไทยเข้าใจง่าย กระชับ เป็นขั้นเป็นตอน ไม่เดามั่ว และไม่ต้องขอ tool ซ้ำโดยไม่จำเป็น",
    "4. ตอบกลับเป็น JSON รูปแบบนี้เท่านั้น ห้ามมีข้อความอื่นนอก JSON:",
    `{"reply_th":"ข้อความวิเคราะห์ภาษาไทย","requested_tools":[],"pid_list":[],"severity":"NORMAL|WARNING|CRITICAL","recommended_checks":["จุดตรวจเช็ก 1","จุดตรวจเช็ก 2"],"requires_clear_dtc_confirmation":false}`,
  ].join("\n");
}

function sanitizeAiPayload(rawObj) {
  const requestedTools = Array.isArray(rawObj?.requested_tools)
    ? rawObj.requested_tools.filter((t) => typeof t === "string" && ALLOWED_TOOLS.has(t))
    : [];

  const pidList = Array.isArray(rawObj?.pid_list)
    ? rawObj.pid_list
        .map((p) => String(p).trim().toUpperCase())
        .filter((p) => ALLOWED_PIDS.has(p))
    : [];

  const severity = ["NORMAL", "WARNING", "CRITICAL"].includes(rawObj?.severity)
    ? rawObj.severity
    : "NORMAL";

  const recommendedChecks = Array.isArray(rawObj?.recommended_checks)
    ? rawObj.recommended_checks.map((s) => String(s)).slice(0, 6)
    : [];

  return {
    reply_th: typeof rawObj?.reply_th === "string" && rawObj.reply_th.trim()
      ? rawObj.reply_th.trim()
      : "วิเคราะห์ข้อมูลเรียบร้อย กรุณาตรวจสอบค่าที่อ่านได้บนหน้าจอ",
    requested_tools: requestedTools,
    pid_list: pidList,
    severity,
    recommended_checks: recommendedChecks,
    requires_clear_dtc_confirmation:
      Boolean(rawObj?.requires_clear_dtc_confirmation) || requestedTools.includes("request_clear_dtc"),
  };
}

function ruleBasedFallback(message, vehicleType, toolResults) {
  const text = String(message || "").toLowerCase();
  const hasResults = Array.isArray(toolResults) && toolResults.length > 0;

  if (!hasResults) {
    if (/ลบโค้ด|ลบไฟ|clear|reset/.test(text)) {
      return sanitizeAiPayload({
        reply_th: "รับทราบครับ เพื่อความปลอดภัย กรุณายืนยันการลบโค้ดไฟเครื่อง (Mode 04) ผ่านปุ่มสีแดงด้านล่างขณะจอดรถสนิท",
        requested_tools: ["request_clear_dtc"],
        severity: "WARNING",
        recommended_checks: ["ตรวจสอบว่าความเร็วรถเป็น 0 km/h", "จดบันทึกรหัส DTC เดิมไว้ก่อนลบ"],
        requires_clear_dtc_confirmation: true,
      });
    }
    if (/แบต|ชาร์จ|ไฟตก|สตาร์|battery|volt/.test(text)) {
      return sanitizeAiPayload({
        reply_th: "กำลังสั่งหัวสแกนวัดแรงดันแบตเตอรี่และระบบชาร์จ (ATRV) ครับ...",
        requested_tools: ["check_battery_and_charging"],
        severity: "NORMAL",
        recommended_checks: [],
      });
    }
    if (/สั่น|เร่ง|กินน้ำมัน|ดับ|เดินเบา|ร้อน|ความร้อน|live|เซนเซอร์/.test(text)) {
      return sanitizeAiPayload({
        reply_th: "กำลังสแกนรหัสไฟเครื่องและดึงค่าเซนเซอร์สด (รอบเครื่อง, อุณหภูมิ, ลิ้นเร่ง, MAP/Fuel Trim) ครับ...",
        requested_tools: ["scan_dtc_and_freeze_frame", "read_live_pids"],
        pid_list: vehicleType === "MOTO"
          ? ["010C", "0105", "0111", "010B"]
          : ["010C", "0105", "0111", "0106", "0107"],
        severity: "NORMAL",
        recommended_checks: [],
      });
    }
    return sanitizeAiPayload({
      reply_th: "กำลังสแกนรหัสผิดปกติ (DTC) และแรงดันไฟระบบเบื้องต้นให้ครับ...",
      requested_tools: ["scan_dtc_and_freeze_frame", "check_battery_and_charging"],
      severity: "NORMAL",
      recommended_checks: [],
    });
  }

  const lines = [];
  let severity = "NORMAL";
  const checks = [];

  for (const res of toolResults) {
    const data = res?.data || {};
    if (res.tool === "scan_dtc_and_freeze_frame") {
      const dtcs = [...(data.confirmedDtcs || []), ...(data.pendingDtcs || [])];
      if (dtcs.length > 0) {
        severity = "WARNING";
        lines.push(`พบรหัสผิดปกติ ${dtcs.length} รายการ: ${dtcs.map((d) => `${d.code} (${d.descriptionTh})`).join(", ")}`);
        checks.push("ตรวจปลั๊กและสายไฟของเซนเซอร์ตามรหัสที่พบก่อนเปลี่ยนอะไหล่");
      } else {
        lines.push("ไม่พบรหัสผิดปกติ (DTC) ค้างอยู่ในกล่อง ECU");
      }
    }
    if (res.tool === "check_battery_and_charging") {
      if (data.summaryTh) lines.push(`ระบบไฟ: ${data.summaryTh}`);
      if (data.health === "CRITICAL") severity = "CRITICAL";
      else if (data.health === "WARNING" && severity === "NORMAL") severity = "WARNING";
    }
    if (res.tool === "read_live_pids" && Array.isArray(data.readings)) {
      const abnormal = data.readings.filter((r) => r.status !== "NORMAL");
      if (abnormal.length > 0) {
        severity = abnormal.some((r) => r.status === "CRITICAL") ? "CRITICAL" : "WARNING";
        lines.push(`ค่าที่ควรเฝ้าระวัง: ${abnormal.map((r) => `${r.labelTh} ${r.value} ${r.unit}`).join(", ")}`);
      } else if (data.readings.length > 0) {
        lines.push(`ค่าเซนเซอร์สด ${data.readings.length} รายการอยู่ในเกณฑ์ปกติ`);
      }
    }
  }

  return sanitizeAiPayload({
    reply_th: lines.join("\n") || "อ่านข้อมูลจากรถเรียบร้อยแล้ว (โหมดวิเคราะห์มาตรฐาน)",
    requested_tools: [],
    severity,
    recommended_checks: checks.length > 0 ? checks : ["ทดสอบสตาร์ตและสังเกตอาการเดินเบาซ้ำอีกครั้ง"],
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse(request, {
        ok: true,
        service: "obd-ai-worker",
        model: env.GEMINI_MODEL || "gemini-3.5-flash-lite",
        hasApiKey: Boolean(env.GEMINI_API_KEY),
        timestamp: new Date().toISOString(),
      });
    }

    if (request.method !== "POST" || (url.pathname !== "/api/obd-chat" && url.pathname !== "/")) {
      return jsonResponse(request, { ok: false, error: "Not Found" }, 404);
    }

    try {
      const body = await request.json();
      const message = String(body?.message || "").trim();
      const vehicleType = body?.vehicleType === "MOTO" ? "MOTO" : "CAR";
      const vehicleInfo = body?.vehicleInfo || {};
      const toolResults = Array.isArray(body?.toolResults) ? body.toolResults : [];
      const history = Array.isArray(body?.history) ? body.history.slice(-6) : [];

      if (!message) {
        return jsonResponse(request, { ok: false, error: "กรุณาระบุข้อความคำสั่งหรืออาการรถ" }, 400);
      }

      const apiKey = String(env.GEMINI_API_KEY || "").trim();
      const model = String(env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();

      if (!apiKey) {
        return jsonResponse(request, {
          ok: true,
          provider: "RULE_FALLBACK",
          modelUsed: model,
          upstreamError: "MISSING_GEMINI_API_KEY",
          ...ruleBasedFallback(message, vehicleType, toolResults),
        });
      }

      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      const userPayload = {
        user_message: message,
        vehicle_type: vehicleType,
        vehicle_info: vehicleInfo,
        recent_history: history,
        tool_results: toolResults,
      };

      const geminiResp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: buildSystemPrompt(vehicleType) }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(userPayload) }] }],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      });

      if (!geminiResp.ok) {
        const errText = await geminiResp.text();
        const fallback = ruleBasedFallback(message, vehicleType, toolResults);
        return jsonResponse(request, {
          ok: true,
          provider: "RULE_FALLBACK",
          modelUsed: model,
          upstreamStatus: geminiResp.status,
          upstreamError: errText.slice(0, 350),
          ...fallback,
        });
      }

      const geminiJson = await geminiResp.json();
      const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\{[\s\S]*\}/);
        parsed = match ? JSON.parse(match[0]) : {};
      }

      return jsonResponse(request, {
        ok: true,
        provider: "GEMINI",
        modelUsed: model,
        ...sanitizeAiPayload(parsed),
      });
    } catch (err) {
      return jsonResponse(request, {
        ok: false,
        error: err instanceof Error ? err.message : "Worker execution error",
      }, 500);
    }
  },
};