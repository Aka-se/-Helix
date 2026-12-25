/**
 * Phase 0 Security Rules Specification Test Matrix (Reference Test Suite)
 * Verifies all "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED
 * against firestore.rules when executed under @firebase/rules-unit-testing.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

const VALID_PROJECT_BASE = {
  id: 'proj_01',
  ownerId: 'alice',
  code: '01',
  name: 'Helix Archive',
  currentStage: '执行中',
  nextMilestone: '交付验收',
  nextMilestoneDate: '2026-12-31',
  milestones: [],
  keyBlocker: '',
  owner: 'Alice',
  summary: 'Monochrome archival workspace',
  swatchShade: 1,
  archived: false,
  sortOrder: 0,
  tasks: [],
};

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read',
    operation: 'get',
    path: '/users/alice/projects/proj_01',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email write',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: false },
    payload: VALID_PROJECT_BASE,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant list scraping',
    operation: 'list',
    path: '/users/alice/projects',
    auth: { uid: 'bob', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing on create',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ...VALID_PROJECT_BASE, ownerId: 'bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Owner hijacking on update',
    operation: 'update',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'bob' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow / ghost field injection',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ...VALID_PROJECT_BASE, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged createdAt timestamp',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ...VALID_PROJECT_BASE, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Immortal createdAt mutation on update',
    operation: 'update',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { createdAt: '2026-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Summary volumetric overflow (5000 chars > 2000)',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ...VALID_PROJECT_BASE, summary: 'x'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array element type poisoning in tasks',
    operation: 'create',
    path: '/users/alice/projects/proj_01',
    auth: { uid: 'alice', email_verified: true },
    payload: { ...VALID_PROJECT_BASE, tasks: ['malicious-string'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid enum value poisoning in preferences',
    operation: 'update',
    path: '/users/alice/preferences/workspace',
    auth: { uid: 'alice', email_verified: true },
    payload: { uiStyle: 'hacked_theme' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unauthorized preference document ID escape',
    operation: 'create',
    path: '/users/alice/preferences/arbitrary_doc',
    auth: { uid: 'alice', email_verified: true },
    payload: { ownerId: 'alice', theme: 'light' },
    expected: 'PERMISSION_DENIED',
  },
];
