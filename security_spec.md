# BandMeter Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Ownership & PII Isolation**: Every document in `/users/{userId}` and its subcollections (`settings`, `usageEntries`, `alerts`) belongs exclusively to `userId`. No user can read, list, create, update, or delete another user's profile, plans, usage logs, or alerts. `/users` has no `list` permission.
2. **Master Gate Parent Integrity**: No document in `settings`, `usageEntries`, or `alerts` may be created or updated unless the parent `/users/{userId}` document exists and its `uid` matches `request.auth.uid`.
3. **Verified Email Requirement**: All mutating operations (`create`, `update`, `delete`) require `request.auth.token.email_verified == true`.
4. **Channel Separation Integrity**: In `/users/{userId}/settings/{settingId}`, `settingId` MUST be `'mobile'` or `'wifi'` and MUST equal `data.networkType`. `criticalThresholdPct` MUST be strictly greater than `warningThresholdPct`.
5. **Immutable Identity & Server Timestamps**: `uid`, `ownerId`, `createdAt`, and immutable alert identifiers (`networkType`, `billingMonth`, `level`) can never change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Terminal Alert Locking**: Once a `UsageAlert` transitions from `active` to `acknowledged`, it cannot be updated again (terminal state).
7. **Strict Key & Size Enforcement**: Every string field is bounded by `maxLength`, every numeric value is bounded within realistic domain limits, and shadow/ghost fields are rejected via `hasOnly` and `affectedKeys().hasOnly`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Cross-User Profile Read (PII Leak)**: User B attempts `get` on `/users/userA`.
2. **Blanket User List Scraping**: Authenticated user attempts `list` on `/users`.
3. **Unverified Email Write**: User A with `email_verified: false` attempts to create a `UsageEntry`.
4. **Identity Spoofing on Entry**: User A creates `/users/userA/usageEntries/e1` with `ownerId: "userB"`.
5. **Shadow / Ghost Field Injection**: User A creates or updates `NetworkPlanConfig` with extra field `isAdmin: true`.
6. **Orphaned Subcollection Write (Master Gate Bypass)**: User A writes `/users/userA/usageEntries/e1` before `/users/userA` exists.
7. **ID Poisoning Attack**: User A writes `/users/userA/usageEntries/invalid!@#id_or_200_chars` violating `^[a-zA-Z0-9_\-]+$` or `size() <= 128`.
8. **Inverted Threshold Logic**: User A saves `NetworkPlanConfig` with `warningThresholdPct: 95, criticalThresholdPct: 80`.
9. **Client Timestamp Forgery**: User A creates a `UsageEntry` with a backdated `createdAt` instead of `request.time`.
10. **Immutable Field Tampering**: User A updates `UsageEntry` attempting to alter `ownerId` or `createdAt`.
11. **Value Poisoning on Update**: User A updates `UsageEntry` setting `amountMb: -500` or `note` of 500 characters.
12. **Terminal State Violation on Alert**: User A attempts to revert an `acknowledged` `UsageAlert` back to `active`.
