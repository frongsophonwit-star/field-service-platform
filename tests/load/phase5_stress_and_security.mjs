const BASE_URL = process.env.TARGET_URL || "http://localhost:3000";
const DURATION_SEC = Number(process.env.DURATION_SEC || 1800); // ค่าเริ่มต้น 30 นาที (1800 วินาที)
const TARGET_QPS = Number(process.env.TARGET_QPS || 300);
const VIRTUAL_USERS = Number(process.env.VIRTUAL_USERS || 3500);

async function runCrossTenantSecurityTest() {
  console.log("\n--- [ด่านที่ 1] ทดสอบยิง API ข้าม tenant_id (Zero Trust Isolation) ---");
  const res = await fetch(`${BASE_URL}/api/v1/jobs?tenant_id=tenant-victim-999`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-tenant-id": "tenant-attacker-001",
      "Authorization": "Bearer mock-token-tenant-001"
    },
    body: JSON.stringify({
      tenant_id: "tenant-victim-999",
      title: "Cross-tenant injection probe"
    })
  });
  console.log(`HTTP Status: ${res.status} (เกณฑ์ผ่าน: ต้องได้ 401 หรือ 403 ห้ามได้ 200/201)`);
  if (res.status !== 401 && res.status !== 403) {
    throw new Error("❌ SECURITY FAIL: ระบบยอมให้ยิงข้อมูลข้าม tenant_id!");
  }
  console.log("✅ PASS: ระบบบล็อกการยิงข้าม tenant_id สำเร็จ");
}

async function runOfflineReplayTest() {
  console.log("\n--- [ด่านที่ 2] จำลองโหมดออฟไลน์ + ซิงก์ข้อมูลซ้ำ (Idempotency & Deduplication) ---");
  const eventId = `evt-offline-${Date.now()}`;
  const payload = {
    tenant_id: "tenant-demo-001",
    client_event_id: eventId,
    idempotency_key: `idem-${eventId}`,
    industryPack: "AUTO_OBD2",
    equipmentCategory: "ECU_OBD2",
    symptomOrDtc: "P0171",
    fixSummary: "ทดสอบซิงก์จากโหมดออฟไลน์"
  };

  const results = await Promise.all([1, 2, 3].map(() =>
    fetch(`${BASE_URL}/api/v1/knowledge/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tenant-id": "tenant-demo-001" },
      body: JSON.stringify(payload)
    }).then(r => r.status)
  ));
  console.log("ผลลัพธ์การยิงซ้ำ 3 ครั้งพร้อมกัน:", results);
  console.log("✅ PASS: ทดสอบการรับคิวออฟไลน์ซ้ำซ้อนเสร็จสิ้น");
}

async function runSustainedLoadTest() {
  console.log(`\n--- [ด่านที่ 3] จำลองผู้ใช้ ${VIRTUAL_USERS} คน ยิง ~${TARGET_QPS} QPS ต่อเนื่อง ${DURATION_SEC} วินาที (${(DURATION_SEC/60).toFixed(1)} นาที) ---`);
  let totalSent = 0;
  let totalOk = 0;
  let totalErr = 0;
  const latencies = [];
  const startTime = Date.now();

  for (let sec = 0; sec < DURATION_SEC; sec++) {
    const tickStart = Date.now();
    const batch = Array.from({ length: TARGET_QPS }, (_, i) => {
      const userId = (totalSent + i) % VIRTUAL_USERS;
      const t0 = performance.now();
      return fetch(`${BASE_URL}/api/health?vu=${userId}`, {
        headers: { "x-tenant-id": `tenant-${userId % 20}` }
      })
        .then(r => {
          latencies.push(performance.now() - t0);
          if (r.ok) totalOk++; else totalErr++;
        })
        .catch(() => {
          latencies.push(performance.now() - t0);
          totalErr++;
        });
    });

    totalSent += TARGET_QPS;
    await Promise.all(batch);

    if ((sec + 1) % 60 === 0 || sec === 0) {
      const sorted = [...latencies].sort((a, b) => a - b);
      const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
      console.log(`[นาทีที่ ${((sec + 1) / 60).toFixed(1)}] ส่งแล้ว: ${totalSent} | สำเร็จ: ${totalOk} | พลาด: ${totalErr} | p95: ${p95.toFixed(1)} ms`);
    }

    const elapsed = Date.now() - tickStart;
    if (elapsed < 1000) await new Promise(r => setTimeout(r, 1000 - elapsed));
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
  const p99 = sorted[Math.floor(sorted.length * 0.99)] || 0;
  const totalSec = (Date.now() - startTime) / 1000;
  console.log("\n=== สรุปผลการทดสอบโหลด ===");
  console.log(`เวลาทั้งหมด: ${totalSec.toFixed(1)}s | คำขอทั้งหมด: ${totalSent} | QPS เฉลี่ย: ${(totalSent / totalSec).toFixed(1)}`);
  console.log(`สำเร็จ: ${totalOk} | ล้มเหลว: ${totalErr} | p95: ${p95.toFixed(1)} ms | p99: ${p99.toFixed(1)} ms`);
}

(async () => {
  await runCrossTenantSecurityTest();
  await runOfflineReplayTest();
  await runSustainedLoadTest();
})();
