# Security Specification — MotoDiag ECU Firestore Rules

## 1. Data Invariants
1. Every document in `/serviceLogs/{logId}` must belong exclusively to `request.auth.uid` (`ownerId == request.auth.uid`).
2. Every document in `/memberProfiles/{userId}` must have `userId == request.auth.uid` and `ownerId == request.auth.uid`. Collection-level `list` queries on `/memberProfiles` are strictly denied.
3. All writes (`create`, `update`, `delete`) require verified email (`request.auth.token.email_verified == true`).
4. All document IDs (`logId`, `userId`) must pass `isValidId` (`^[a-zA-Z0-9_\-]+$`, length 1–128).
5. `ownerId` and `createdAt` are immutable after document creation.
6. All server timestamps (`createdAt` on create, `updatedAt` on create/update) must strictly equal `request.time`.
7. No shadow/ghost fields allowed (`keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update).

## 2. "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated read on `/serviceLogs/log_1`**: `auth = null`.
2. **Cross-user read on `/memberProfiles/victim_uid`**: `auth.uid = 'attacker'` reading `/memberProfiles/victim_uid`.
3. **List scrape on `/memberProfiles`**: `list /memberProfiles` by any authenticated user.
4. **Unverified email write**: `auth.token.email_verified = false` creating `/memberProfiles/attacker`.
5. **Identity spoofing on create**: `auth.uid = 'attacker'`, payload `ownerId = 'victim'`.
6. **Shadow field injection**: Creating `/memberProfiles/attacker` with extra field `isAdmin: true`.
7. **Invalid plan enum**: Updating `/memberProfiles/attacker` with `plan: 'enterprise_hacked'`.
8. **Client-forged timestamp**: Creating `/memberProfiles/attacker` with `createdAt` not equal to `request.time`.
9. **Immutable field tampering**: Updating `ownerId` or `createdAt` on `/memberProfiles/{userId}` or `/serviceLogs/{logId}`.
10. **Oversized string poisoning**: Setting `shopName` to a 200-character string (> 100 maxLength) or `technicianNote` > 500 chars.
11. **Path ID poisoning**: Document ID containing slashes or > 128 characters.
12. **Array overflow on `/serviceLogs`**: `codesFound` with 26 elements (> 25 limit) or non-string first element.
