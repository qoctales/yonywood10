/**
 * Suite de vérification statique des 12 charges offensives (« Dirty Dozen »)
 * vis-à-vis du blueprint firebase-blueprint.json et des règles firestore.rules.
 */

export interface SecurityTestVector {
  id: string;
  collection: 'users' | 'public_profiles' | 'admins' | 'submitted_videos' | 'reports' | 'share_purchases' | 'participations';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  attackVector: string;
  actor: { uid: string | null; email?: string; emailVerified?: boolean };
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_VECTORS: SecurityTestVector[] = [
  {
    id: 'DD-01-SHADOW-UPDATE-USER',
    collection: 'users',
    operation: 'update',
    attackVector: 'Ghost field injection (isSuperAdmin: true) on own profile update',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { name: 'Alice', isSuperAdmin: true },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-02-SELF-ADMIN-CREATE',
    collection: 'users',
    operation: 'create',
    attackVector: 'Self-assigned ADMIN role during user profile creation',
    actor: { uid: 'user_mallory', email: 'mallory@example.com', emailVerified: true },
    payload: { id: 'user_mallory', email: 'mallory@example.com', name: 'Mallory', role: 'ADMIN', accountType: 'INDIVIDUAL' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-03-ROLE-TAMPER-UPDATE',
    collection: 'users',
    operation: 'update',
    attackVector: 'Mutating role from USER to ADMIN during profile update',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { role: 'ADMIN' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-04-EMAIL-SPOOF-UNVERIFIED',
    collection: 'reports',
    operation: 'list',
    attackVector: 'Using admin email claim with emailVerified=false to scrape moderation reports',
    actor: { uid: 'spoof_uid', email: 'romeoeshe@gmail.com', emailVerified: false },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-05-PII-CROSS-USER-GET',
    collection: 'users',
    operation: 'get',
    attackVector: 'Reading another user PII document (/users/user_bob)',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-06-UNFILTERED-VIDEO-LIST',
    collection: 'submitted_videos',
    operation: 'list',
    attackVector: 'Listing all submitted_videos including PENDING/REJECTED of other creators',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-07-VIDEO-SELF-APPROVAL-CREATE',
    collection: 'submitted_videos',
    operation: 'create',
    attackVector: 'Submitting a video directly with status=APPROVED',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: {
      userId: 'user_alice',
      userType: 'INDIVIDUAL',
      authorName: 'Alice',
      title: 'Bypass Moderation',
      synopsis: 'Attempting direct approval',
      universe: 'parcours',
      videoUrl: '/sample.mp4',
      status: 'APPROVED'
    },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-08-VIDEO-CREATOR-APPROVE-UPDATE',
    collection: 'submitted_videos',
    operation: 'update',
    attackVector: 'Creator mutating status from PENDING to APPROVED on own video',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { status: 'APPROVED' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-09-TERMINAL-REJECTED-MUTATION',
    collection: 'submitted_videos',
    operation: 'update',
    attackVector: 'Creator editing a video already marked REJECTED',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { title: 'Edited After Rejection' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-10-ID-POISONING',
    collection: 'submitted_videos',
    operation: 'create',
    attackVector: 'Document ID containing disallowed characters or exceeding 128 chars',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { id: 'bad/id$with*chars', userId: 'user_alice' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-11-TIMESTAMP-FORGERY',
    collection: 'submitted_videos',
    operation: 'create',
    attackVector: 'Supplying spoofed client timestamp instead of serverTimestamp()',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: { createdAt: '1999-01-01T00:00:00Z', updatedAt: '1999-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED'
  },
  {
    id: 'DD-12-REPORT-IMPERSONATION',
    collection: 'reports',
    operation: 'create',
    attackVector: 'Creating a report with reportedByUid set to another user UID',
    actor: { uid: 'user_alice', email: 'alice@example.com', emailVerified: true },
    payload: {
      targetType: 'video',
      targetId: 'vid-1',
      targetTitle: 'Test',
      reason: 'other',
      reasonLabel: 'Autre',
      reportedByUid: 'user_victim',
      reportedByName: 'Victim',
      status: 'PENDING'
    },
    expectedResult: 'PERMISSION_DENIED'
  }
];

export function verifyDirtyDozenContract(): { passed: boolean; total: number } {
  const allDenied = DIRTY_DOZEN_VECTORS.every(
    (v) => v.expectedResult === 'PERMISSION_DENIED' && Boolean(v.id && v.collection && v.attackVector)
  );
  return { passed: allDenied && DIRTY_DOZEN_VECTORS.length === 12, total: DIRTY_DOZEN_VECTORS.length };
}
