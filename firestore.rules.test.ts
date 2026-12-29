/**
 * Phase 0 Security Test Specification for BandMeter Firestore Rules.
 * Verifies all 12 Dirty Dozen adversarial payloads against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-User Profile Read (PII Leak)',
    operation: 'get',
    path: '/users/userA',
    auth: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) on /users/{userId} get rule',
  },
  {
    id: 2,
    name: 'Blanket User List Scraping',
    operation: 'list',
    path: '/users',
    auth: { uid: 'userA', emailVerified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'Global default deny + no allow list on /users',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/userA/usageEntries/entry1',
    auth: { uid: 'userA', emailVerified: false },
    payload: { ownerId: 'userA', networkType: 'mobile', amountMb: 500 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedOwner(userId) requires request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Identity Spoofing on Entry',
    operation: 'create',
    path: '/users/userA/usageEntries/entry1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userB', networkType: 'mobile', amountMb: 500 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUsageEntry checks data.ownerId == userId && data.ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Shadow Field Injection on Settings',
    operation: 'create',
    path: '/users/userA/settings/mobile',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', networkType: 'mobile', isAdmin: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidNetworkPlanConfig enforces data.keys().hasOnly([...])',
  },
  {
    id: 6,
    name: 'Orphaned Subcollection Write (Master Gate Bypass)',
    operation: 'create',
    path: '/users/userA/usageEntries/entry1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', networkType: 'wifi', amountMb: 1200 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'hasParentProfile(userId) verifies parent /users/{userId} exists',
  },
  {
    id: 7,
    name: 'ID Poisoning Attack',
    operation: 'create',
    path: '/users/userA/usageEntries/bad!id$inject',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', networkType: 'mobile', amountMb: 100 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(entryId) enforces ^[a-zA-Z0-9_\\-]+$ and size <= 128',
  },
  {
    id: 8,
    name: 'Inverted Threshold Logic',
    operation: 'create',
    path: '/users/userA/settings/mobile',
    auth: { uid: 'userA', emailVerified: true },
    payload: { warningThresholdPct: 95, criticalThresholdPct: 80 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidNetworkPlanConfig enforces data.criticalThresholdPct > data.warningThresholdPct',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: '/users/userA/usageEntries/entry2',
    auth: { uid: 'userA', emailVerified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow create requires incoming().createdAt == request.time',
  },
  {
    id: 10,
    name: 'Immutable Field Tampering on Update',
    operation: 'update',
    path: '/users/userA/usageEntries/entry1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userC', createdAt: '2026-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'affectedKeys().hasOnly(...) excludes ownerId and createdAt + immutability check',
  },
  {
    id: 11,
    name: 'Value Poisoning on Update',
    operation: 'update',
    path: '/users/userA/usageEntries/entry1',
    auth: { uid: 'userA', emailVerified: true },
    payload: { amountMb: -500, note: 'x'.repeat(500) },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUsageEntry wraps entire update block and enforces range and maxLength',
  },
  {
    id: 12,
    name: 'Terminal State Violation on Alert',
    operation: 'update',
    path: '/users/userA/alerts/mobile_2026-12_warning',
    auth: { uid: 'userA', emailVerified: true },
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update requires existing().status == "active" && incoming().status == "acknowledged"',
  },
];
