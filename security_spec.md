# Helix Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Single-Tenant User Isolation**: Every document lives under `/users/{userId}/projects/{projectId}` or `/users/{userId}/preferences/workspace`. Only the authenticated, email-verified user whose `request.auth.uid == userId` and `ownerId == request.auth.uid` may read, list, create, update, or delete their own records.
2. **Zero PII Stored in Firestore**: User profile identity (email, avatar, displayName) stays exclusively in Firebase Auth; Firestore stores only project archives and non-PII workspace preferences.
3. **Immutable Identity & Temporal Fields**: `ownerId`, `id`, and `createdAt` can never be altered after creation. Both `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
4. **Strict Volumetric & Schema Boundaries**: Every string field enforces exact `maxLength` bounds from `firebase-blueprint.json`; `tasks` is capped at `150` items and `milestones` at `40` items; unknown shadow/ghost keys are rejected via `hasOnly()`.
5. **Path Hardening**: All single-document path IDs must satisfy `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and preferences documents are restricted exclusively to `prefId == 'workspace'`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `auth == null` attempting `get`, `list`, `create` on `/users/alice/projects/proj_1`. -> `PERMISSION_DENIED`
2. **Unverified Email Write**: `auth = { uid: 'alice', token: { email_verified: false } }` attempting `create` on `/users/alice/projects/proj_1`. -> `PERMISSION_DENIED`
3. **Cross-Tenant Read/List**: `auth.uid == 'bob'` attempting `get` or `list` on `/users/alice/projects`. -> `PERMISSION_DENIED`
4. **Identity Spoofing on Create**: `auth.uid == 'alice'` creating `/users/alice/projects/proj_1` with `{ ownerId: 'bob', ... }`. -> `PERMISSION_DENIED`
5. **Owner Hijacking on Update**: `auth.uid == 'alice'` updating `/users/alice/projects/proj_1` to change `ownerId` to `'bob'`. -> `PERMISSION_DENIED`
6. **Shadow / Ghost Field Injection**: `auth.uid == 'alice'` creating or updating `/users/alice/projects/proj_1` with an extra field `{ isAdmin: true }`. -> `PERMISSION_DENIED`
7. **Timestamp Forgery**: `auth.uid == 'alice'` creating `/users/alice/projects/proj_1` with client-forged `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time`. -> `PERMISSION_DENIED`
8. **Immortal Field Mutation**: `auth.uid == 'alice'` updating `/users/alice/projects/proj_1` and modifying `createdAt` or `id`. -> `PERMISSION_DENIED`
9. **Resource / ID Poisoning**: `auth.uid == 'alice'` creating `/users/alice/projects/bad..id$!` or setting `summary` to a 5,000-char string (exceeds `2000`). -> `PERMISSION_DENIED`
10. **Array Exhaustion & Type Poisoning**: `auth.uid == 'alice'` creating `/users/alice/projects/proj_1` with `tasks: ['not-a-map']` or `tasks.length == 151`. -> `PERMISSION_DENIED`
11. **Invalid Enum / Value Poisoning**: `auth.uid == 'alice'` updating `/users/alice/preferences/workspace` with `{ uiStyle: 'hacked_theme' }` or `{ swatchShade: 99 }`. -> `PERMISSION_DENIED`
12. **Unauthorized Collection / Pref ID Escape**: `auth.uid == 'alice'` writing to `/users/alice/preferences/other_doc` or top-level `/projects/proj_1`. -> `PERMISSION_DENIED`
