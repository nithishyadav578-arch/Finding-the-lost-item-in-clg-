/**
 * Security Rules Verification Specification for TraceDesk
 * Verifies the "Dirty Dozen" adversarial payloads against firestore.rules.
 * Run against Firebase Rules Unit Testing emulator when executing locally.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actorUid: string;
  emailVerified: boolean;
  actorEmail?: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection on Item Create',
    collection: '/items/item_shadow',
    operation: 'create',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { reporterId: 'user_a', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Identity Spoofing on Item Create',
    collection: '/items/item_spoof',
    operation: 'create',
    actorUid: 'attacker_uid',
    emailVerified: true,
    payload: { reporterId: 'victim_uid', type: 'lost', status: 'open' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof',
    collection: '/users/victim_uid',
    operation: 'get',
    actorUid: 'spoof_uid',
    emailVerified: false,
    actorEmail: 'nithishyadav578@gmail.com',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'PII Blanket Read Attempt',
    collection: '/users/victim_uid',
    operation: 'get',
    actorUid: 'other_user',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Private Clues Subcollection Leak',
    collection: '/items/found_1/private/clues',
    operation: 'get',
    actorUid: 'claimant_uid',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Orphan Match Creation',
    collection: '/matches/orphan_match',
    operation: 'create',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { lostItemId: 'non_existent_1', foundItemId: 'non_existent_2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Terminal State Rollback on Recovered Match',
    collection: '/matches/recovered_match',
    operation: 'update',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { status: 'potential' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Value Poisoning on Item Status Update',
    collection: '/items/item_1',
    operation: 'update',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { status: 'invalid_state_injection' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'ID Poisoning with Invalid Characters',
    collection: '/items/bad$id!attack',
    operation: 'create',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { reporterId: 'user_a' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    collection: '/items/item_time_spoof',
    operation: 'create',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Array Exhaustion Attack on aiTags',
    collection: '/items/item_array_flood',
    operation: 'create',
    actorUid: 'user_a',
    emailVerified: true,
    payload: { aiTags: Array.from({ length: 25 }, (_, i) => `tag_${i}`) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Privilege Escalation via Admins Collection',
    collection: '/admins/attacker_uid',
    operation: 'create',
    actorUid: 'attacker_uid',
    emailVerified: true,
    payload: { grantedAt: '2026-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
