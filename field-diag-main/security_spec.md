# Security Specification — Engineering AI Assistant Firestore Rules

## 1. Data Invariants
1. **Default-Deny Safety Net**: Every path not explicitly matched is denied for all reads and writes.
2. **PII Isolation**: `/users/{userId}` contains `email` and role metadata and is readable/writable strictly by `isOwner(userId)` or `isAdmin()`. No blanket `isSignedIn()` read exists.
3. **No Self-Assigned Privilege Escalation**: Users creating their own `/users/{userId}` document may only set `role == 'User'` (except the verified bootstrapped admin email `frongsophonwit@gmail.com`). Regular users cannot modify `role` on update.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` are strictly immutable after document creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
5. **Terminal State Locking**: Once a `MaintenanceReport` has `workStatus == 'Closed'`, only an Administrator may modify it.
6. **Append-Only Audit Trail**: `/auditLogs/{logId}` strictly prohibits all updates and deletes (`allow update, delete: if false;`), and `actorId` must match `request.auth.uid`.
7. **Secure List Queries**: Every `allow list` rule enforces `resource.data.ownerId == request.auth.uid` (or explicit `resource.data.visibility == 'workspace'` / `isAdmin()`) directly in the rule without delegating security to client queries.
8. **Strict Key & Size Enforcement**: Every string has an explicit `.size()` bound, every ID matches `^[a-zA-Z0-9_\-]+$`, every list is size-bounded and type-checked, and every create/update checks exact allowed keys (`hasAll`/`hasOnly` and `affectedKeys().hasOnly(...)`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection** on `/knowledgeDocs/{docId}`: Including extra ghost field `isApproved: true`. Must be rejected by `hasOnly`.
2. **Role Self-Escalation** on `/users/{uid}` create: Non-admin setting `role: 'Administrator'`. Must be rejected.
3. **Role Privilege Escalation on Update** on `/users/{uid}`: Owner updating `role` from `'User'` to `'Administrator'`. Must be rejected by `affectedKeys().hasOnly(['displayName', 'department', 'updatedAt'])`.
4. **Email Spoofing Admin Bypass**: Token has `email: 'frongsophonwit@gmail.com'` with `email_verified: false`. Must be rejected.
5. **Cross-User PII Read**: User B attempting `get` on `/users/userA`. Must be rejected.
6. **Owner Spoofing**: User A creating `/maintenanceReports/rep1` with `ownerId: 'userB'`. Must be rejected.
7. **Terminal State Tampering**: Owner editing `/maintenanceReports/rep1` after `workStatus == 'Closed'`. Must be rejected.
8. **Audit Log Deletion/Tampering**: Any user or admin attempting `update` or `delete` on `/auditLogs/log1`. Must be rejected.
9. **ID Poisoning**: Creating `/products/` with a 200-char ID or invalid characters `../admin`. Must be rejected by `isValidId`.
10. **Denial-of-Wallet Oversized String**: Creating `/diagrams/d1` with 200KB `mermaidCode`. Must be rejected by `.size() <= 25000`.
11. **Backdated Timestamp Forgery**: Creating `/products/p1` with client-supplied `createdAt` not equal to `request.time`. Must be rejected.
12. **Unbounded Array Poisoning**: Creating `/knowledgeDocs/k1` with 100 `tags` or non-string first element. Must be rejected by `.size() <= 15` and type check.
13. **Personal Order PII Read / Tampering**: Non-admin user attempting `get`, `list`, `update`, or `delete` on `/personal_orders/{orderId}`, or submitting an order with pre-forged `status: 'ปิดการขาย'` or `stockDeducted: true` or non-existent `productId`. Must be rejected; only verified `frongsophonwit@gmail.com` may read, update, or delete orders.
14. **Click Analytics Forgery / Tampering**: Non-admin user attempting `read`, `update`, or `delete` on `/product_clicks/{clickId}`, or recording a click against a non-existent `productId`. Must be rejected.
15. **Vision Hub Admin Blocks Tampering / Unsafe Tool URL Injection**: Non-admin user attempting to write `/site_settings/vision_hub`, or Admin attempting to inject a `javascript:` URL into any branch's `specialTool.toolUrl` or extra shadow keys in `branches`. Must be rejected by `isAdmin()` and `isValidVisionHubConfig`.

