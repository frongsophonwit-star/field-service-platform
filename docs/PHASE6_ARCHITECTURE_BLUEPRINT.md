# Phase 6 Architecture Blueprint — Federated Fleet & B2B2C Marketplace Network

## 1. Federated Anonymized Intelligence

- ทุกศูนย์บริการส่งเฉพาะสถิติการซ่อมที่ผ่าน PDPA sanitization และ consent scope
- `FederatedCaseContribution` ใช้ K-Anonymity: ยอมรับเฉพาะกลุ่มที่มี `k_anonymity_count >= 5`
- ห้ามส่ง `tenant_id`, ชื่อ, เบอร์โทร, เลขทะเบียน, VIN หรือข้อมูลตำแหน่ง
- ศูนย์ควบคุมทำงานแบบ federated aggregator: รวมช่วงค่าตัวเลขและผลซ่อมเท่านั้น
- ตรวจ Data Poisoning ก่อนรับข้อมูล: ค่าอยู่ในช่วงกายภาพ, ความสัมพันธ์ DTC/อาการสมเหตุสมผล และผลซ่อมซ้ำกันหลายศูนย์
- การเผยแพร่กลับไปยังศูนย์ใช้ confidence score และ provenance ที่ตรวจสอบได้

## 2. Automated B2B2C Parts & Affiliate Routing

- เมื่อ RAG พบ DTC/อาการ ให้ส่งรหัสเสียไปยัง Parts Router
- Router จับคู่กับคลังสินค้า `web--main`, SKU/OEM, ความเข้ากันได้ของรุ่น และสต็อกสด
- สร้าง `AutomatedPartOrderQuote` พร้อมราคา, ค่าขนส่ง, ภาษี, สถานะสต็อก และวันหมดอายุใบเสนอราคา
- Route ไปยังร้านค้า/พาร์ทเนอร์ผ่าน affiliate URL และบันทึกแหล่งอ้างอิงโดยไม่ส่งข้อมูลลูกค้า
- ผู้ใช้ยืนยันราคาก่อนสั่งคำสั่งซื้อ; ระบบไม่สั่งซื้ออัตโนมัติเมื่อไม่มี consent

## 3. Fleet & Subscription Billing Engine

- `FleetSubscriptionPlan` กำหนดวงเงิน PMaaS, จำนวนรถ, จำนวน PM visit และ billing cycle
- Fleet API ใช้ API Key แบบ scoped และ rotate ได้; Key ถูกเก็บเป็น hash และแสดง prefix เท่านั้น
- Billing Engine สร้าง invoice และ usage meter จากจำนวนรถ, visit, API calls และ marketplace referral
- Subscription state: `ACTIVE`, `PAUSED`, `CANCELLED` พร้อม idempotency key และ webhook retry
- B2B2C partner มี entitlement แยกจาก tenant และถูกบังคับด้วย RLS/API gateway

## Data Contracts and Trust Boundaries

- Contracts ใน `packages/contracts/src/phase6.ts` เป็น schema กลางสำหรับบริการทั้ง 3 แกน
- `pdpa_sanitized: true` เป็น invariant; รายการที่ไม่มี flag ต้องถูก reject
- `FederatedCaseContribution` อนุญาตเฉพาะช่วงค่าตัวเลข ไม่อนุญาตค่าจริงรายกรณี
- ส่วนตลาดต้องมี `quote_id`, `expires_at` และ `partner_id` เพื่อป้องกันราคาเก่าและการ redirect ผิดพาร์ทเนอร์
- API Key ต้องมี audit trail, scope และ revoked_at; ห้ามส่ง secret กลับใน response

## Rollout Sequence

1. เพิ่ม schema/migration และ contract validation
2. เปิด federated ingestion ใน shadow mode โดยยังไม่ใช้ผลในการวินิจฉัย
3. เปิด Parts Router แบบแนะนำเท่านั้นและตรวจ affiliate redirect
4. เปิด PMaaS billing ใน test tenant ก่อน production
5. บังคับ K-Anonymity, RLS, API Key scope และ audit ก่อนเปิด network-wide
