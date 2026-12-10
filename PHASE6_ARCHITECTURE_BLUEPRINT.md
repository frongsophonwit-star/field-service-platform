
---

## ADDENDUM: PLATFORM ENGINEERING & PRODUCTION READINESS (Phase 5.1 – 6)

### 1. Revised Production SLA & Workload Boundaries
- **Pilot Target (Phase 5.1–5.2):** 5 Tenants (~50 Registered Technicians, ~15 Peak Concurrent Users, 15–50 QPS).
- **Scale Target (Phase 6):** 50–500 Tenants validated via k6 Load Testing before onboarding.
- **Latency Budget:** Static Edge `< 50 ms` (p95) | API Gateway `< 120 ms` (p95) | PostgreSQL RLS `< 45 ms` (p95).
- **RPO / RTO:**
  - *Device Offline Queue (IndexedDB):* `RPO_Device = 0` until Cloud `200 OK` Acknowledgement (`CLOUD_ACKED`).
  - *Cloud Transactional DB (PostgreSQL PITR):* `RPO_Cloud <= 5 min`, `RTO <= 30 min`.
  - *Media & PDF Reports (Object Storage):* `RPO <= 24 hr`, `RTO <= 2 hr`.

### 2. Phased Execution Roadmap
1. **Phase 5.1 (Reliability & Security Gate):** PostgreSQL `FORCE ROW LEVEL SECURITY` (no `BYPASSRLS`), Transactional Outbox + DLQ, Object Storage Signed URLs, Structured Logs & Automated Cross-Tenant CI Tests.
2. **Phase 5.2 (Professional Technician OS):** Smart Work Order, LOTO/PPE Safety Lock, Engineering Diagnostic History (value + unit + instrument + test point), Smart Parts/Tools & Digital Service Report.
3. **Phase 5.3 (Intelligence & Commercial):** Verified Knowledge Base (`VERIFIED_CASE` vs `AI_HYPOTHESIS`), Human-in-the-loop Approval, Subscription Entitlements & Automated Parts Routing.
4. **Phase 6 (Multi-Tenant SaaS Platform):** Self-serve Tenant Provisioning, Federated Cross-Tenant Intelligence & B2B2C Parts Network.
