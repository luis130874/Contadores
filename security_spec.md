# Security Specification — Control de Caudalímetros (Democracia & Oquendo)

## 1. Data Invariants
1. Every document in `users`, `readings`, and `stateBills` belongs exclusively to a single verified authenticated owner (`ownerId == request.auth.uid`).
2. No unauthenticated user or non-owner can read, list, create, update, or delete any reading, state utility bill, or building setting.
3. `createdAt` and `ownerId` are immutable once created and must match server `request.time` and `request.auth.uid` on creation.
4. `updatedAt` must always equal `request.time` on create and update.
5. `meterId` is strictly constrained to `'democracia'` or `'oquendo'`.
6. `scope` on `stateBills` is strictly constrained to `'total'`, `'democracia'`, or `'oquendo'`.
7. All strings are bounded with strict `maxLength` limits matching `firebase-blueprint.json` to prevent resource poisoning.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/list on `/readings`** (`auth = null`) -> DENIED.
2. **Cross-user list without owner filter or wrong ownerId** -> DENIED by `resource.data.ownerId == request.auth.uid`.
3. **Identity Spoofing on create**: `ownerId: "victim-uid"` when authenticated as `"attacker-uid"` -> DENIED.
4. **Shadow Field Injection on create**: adding `"isAdmin": true` or `"extraField": "x"` -> DENIED by `keys().hasOnly(...)`.
5. **Shadow Update Injection on update**: updating `valueM3` + `"ownerId": "other"` -> DENIED by `affectedKeys().hasOnly(...)` + immutability check.
6. **Client Timestamp Forgery**: setting `createdAt` to a past client timestamp instead of `request.time` -> DENIED.
7. **Unverified Email Write**: `request.auth.token.email_verified == false` -> DENIED.
8. **Invalid Meter ID**: `meterId: "calle_falsa"` -> DENIED.
9. **Negative Meter Reading**: `valueM3: -15` -> DENIED.
10. **Oversized Notes Payload**: `notes` string of 5000 chars -> DENIED (`size() <= 300`).
11. **ID Poisoning**: `readingId` > 128 chars or containing invalid characters (`../`) -> DENIED by `isValidId()`.
12. **Cross-user Delete**: deleting a `stateBills/{billId}` owned by another user -> DENIED.
