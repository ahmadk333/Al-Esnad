# Al Esnad Transportation — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document lives under `/workspaces/{workspaceId}` where the parent workspace document specifies `ownerId == request.auth.uid` (or the caller is the verified bootstrapped admin `ahmadkhan.official333@gmail.com`).
2. Every write requires `request.auth != null && request.auth.token.email_verified == true`.
3. Every single-document operation (`get`, `create`, `update`, `delete`) validates document IDs via `isValidId()` (`^[a-zA-Z0-9_\\-]+$`, max 128 chars).
4. Every string field enforces strict `.size()` bounds and every numeric financial field enforces finite numeric type checks and non-negative ranges (`>= 0 && <= 10000000`).
5. `ownerId` and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
6. Strict `hasAll`/`hasOnly` key checks on create and `affectedKeys().hasOnly(...)` action-based checks on update prevent shadow/ghost fields.
7. Every `allow list` verifies ownership via `resource.data.ownerId == request.auth.uid || isAdmin()` rather than delegating filtering to the client.
8. Quotation items strictly verify parent quotation existence (`exists(...)`) inside the same workspace.
9. Trips and Driver Penalties strictly enforce `driverId` format and require `exists(...)` on the referenced driver doc inside the workspace (when created outside batch or verified atomically with `existsAfter`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read of `/workspaces/al-esnad-main/drivers`**: No auth token.
2. **Unverified admin email spoof**: `email: "ahmadkhan.official333@gmail.com"`, `email_verified: false`.
3. **Cross-tenant list query**: Authenticated user B attempts `list` on user A's `drivers` where `ownerId == userA`.
4. **Shadow/Ghost field injection on create**: Creating a driver with `{ ..., isAdmin: true }`.
5. **OwnerId spoofing on create**: Creating a trip with `ownerId: "victim-uid"` different from `request.auth.uid`.
6. **ID Poisoning**: Creating a voucher with document ID containing invalid chars or 200-char string.
7. **Temporal spoofing**: Creating a penalty with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Immutable field tampering**: Updating a driver's `ownerId` or `createdAt`.
9. **Value poisoning on update**: Updating a voucher's `amount` to `-500` or `"1000"` (string).
10. **String exhaustion attack**: Creating a fleet issue with a 10,000-character `issue` description.
11. **Terminal state bypass**: Modifying a `Completed` trip's `status` back to `In Transit` as a non-admin.
12. **Orphaned quotation item**: Creating `/quotations/missing/items/item-1` where parent quotation does not exist.
