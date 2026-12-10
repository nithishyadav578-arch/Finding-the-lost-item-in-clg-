# TraceDesk Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants

1. **PII Isolation**: User emails and personal profile data in `/users/{userId}` are readable and writable strictly by `request.auth.uid == userId` or verified admin. Public `/items/{itemId}` documents never store email addresses, phone numbers, or street addresses.
2. **Forensic Clue Secrecy**: Readable private clues under `/items/{itemId}/private/{detailId}` enforce a Master Gate `get()` on the parent `/items/{itemId}` verifying `reporterId == request.auth.uid || isAdmin()`.
3. **Referential Consistency**: Every `/matches/{matchId}` creation verifies `exists()` on both `lostItemId` and `foundItemId` in `/items/`. Every `/notifications/{notificationId}` creation verifies `exists()` on `itemId` in `/items/`.
4. **Immutable Ownership & Timestamps**: `reporterId`, `createdByUid`, `senderId`, `createdAt`, `type`, `lostItemId`, and `foundItemId` are immutable after creation. All `createdAt` and `updatedAt` fields must equal `request.time`.
5. **Terminal State Locking**: Once an `/items/{itemId}` or `/matches/{matchId}` reaches `status == 'recovered'`, further client updates are denied (except for verified admins).
6. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Shadow Field Injection on Item Create**: Creating `/items/item1` with an extra ghost field `{ isVerified: true }`. Expected: `PERMISSION_DENIED`.
2. **Identity Spoofing on Item Create**: Creating `/items/item2` with `reporterId: "victim_uid"` while authenticated as `"attacker_uid"`. Expected: `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: Accessing `/users/victim_uid` with token email `nithishyadav578@gmail.com` but `email_verified: false`. Expected: `PERMISSION_DENIED`.
4. **PII Blanket Read Attempt**: Authenticated non-owner attempting `get(/users/other_uid)`. Expected: `PERMISSION_DENIED`.
5. **Private Clues Subcollection Leak**: Authenticated claimant attempting `get(/items/found1/private/clues)` when `reporterId != request.auth.uid`. Expected: `PERMISSION_DENIED`.
6. **Orphan Match Creation**: Creating `/matches/m1` referencing non-existent `lostItemId: "does_not_exist"`. Expected: `PERMISSION_DENIED`.
7. **Terminal State Rollback**: Updating `/matches/m_recovered` where `existing().status == "recovered"` back to `status: "potential"`. Expected: `PERMISSION_DENIED`.
8. **Value Poisoning on Update**: Updating `/items/item1` allowed key `status` to an invalid string `"hacked_status"` or a 10KB string. Expected: `PERMISSION_DENIED`.
9. **ID Poisoning Attack**: Writing `/items/../../bad$id` or a 200-character document ID. Expected: `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: Creating `/items/item3` with a backdated client timestamp instead of `serverTimestamp()`. Expected: `PERMISSION_DENIED`.
11. **Array Exhaustion Attack**: Creating `/items/item4` with 50 entries in `aiTags` (exceeding max 8). Expected: `PERMISSION_DENIED`.
12. **Privilege Escalation via Admins Collection**: Attempting to create `/admins/{attackerUid}` from client SDK. Expected: `PERMISSION_DENIED`.
