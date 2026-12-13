# Cross-project Firebase security and compatibility audit

**Audit date:** 2026-12-13  
**Android project:** `D:\App development\AttendFlow`  
**Web Admin project:** `D:\App development\Nexora-Admin`  
**Firebase project named by request:** `attendflow-himel`

## Executive conclusion: NO-GO for sharing business collections

The Phase 2.2 Web Admin design is **not compatible with the current Android data paths, schemas, or authorization model**. It cannot be safely deployed or merged with the current Android Rules as written. More importantly, the Android Rules grant globally scoped `admin` access to several flat collections. Merely adding the Web Admin's restrictive Rules would not remove that access: Firestore matching `allow` expressions are additive.

The audit found no `workspaceId` field in the inspected Android Firestore models and no workspace or admin-membership authorization in Android Rules. Android admin authorization currently trusts `users/{auth.uid}.role == "admin"` and `isActive == true`. The Web Admin instead requires a separate active `admin_memberships/{uid}` record and an active `workspaces/{workspaceId}` registry document, with a different role set. Neither Android Rules nor Android repositories currently provide those records.

**Architecture decision after this audit:** NEXORA is a single-company system using only `nexora_main`. The supported Web roles are `super_admin`, `hr_admin`, `attendance_admin`, and `department_manager`; the frontend centralizes data permissions in `src/auth/roles.ts`. This decision does not establish that legacy Android records belong to NEXORA, does not alter this audit's source observations, and does not authorize business-data integration or deployment.

**Do not deploy `firestore.workspace-proposed.rules` as a replacement or additive supplement.** Replacing the current Rules with that draft would deny multiple existing Android workflows. Adding it alongside existing broad Android allows would not enforce Web workspace isolation for any path that an earlier allow already grants.

The recommended target preserves Android's existing top-level collection paths and document IDs, adds a trusted `workspaceId` to every workspace-owned document, and updates all readers/writers/queries to scope by workspace. It replaces global Admin authorization with active, workspace-bound membership checks. This still requires a coordinated Android compatibility release, verified ownership mapping, backend operations for privileged multi-document changes, and emulator tests before production approval.

## Scope and evidence

Inspected the actual Android `firestore.rules`, `firestore.indexes.json`, Firebase config, requested Kotlin models, Auth/User/Attendance/Leave/FieldWork/Geofence repositories, relevant Admin screens, and Android test file list. The local `.firebaserc` alias and Android `google-services.json` both identify `attendflow-himel`; this verifies local project configuration only, not the live deployed Rules or database. Inspected Web Admin's proposed Rules, architecture document, `AuthContext.tsx`, auth membership types, document contracts, and all Firestore API references under `src`.

The Web Admin has **no business Firestore repositories**. Its Firestore access is currently limited to `admin_memberships/{uid}` and `workspaces/{workspaceId}` during Firebase authentication. Its employee/attendance/leave/field-work/etc. contracts are forward-looking types and are not connected to Firestore.

No Firebase project records were read, no Rules were deployed, no data was migrated, and no application source or Rules were modified during this audit. **The Android worktree already had an uncommitted `firestore.rules` change**: compared with Git HEAD, its `isAdmin()` now requires `isActiveUser()`, and the Admin branch of `users` updates now preserves `role` and `isActive`. Findings below describe that current working-tree file, not Git HEAD and not verified deployed Rules. Android also has unrelated existing worktree changes. Android contains local unit tests but no Firestore Rules tests. Java is not available on the command path and no Firebase Emulator test configuration exists; emulator tests were not run.

## Verified high-risk findings

1. **Global Android Admin scope.** In the current worktree, `isAdmin()` reads the caller's `users/{uid}` profile and accepts `role == "admin"` if `isActive == true`. The local uncommitted change adds the active-profile check; Git HEAD's version did not. Neither version checks a workspace, so the predicate remains global across each matched collection.
2. **Additive Rules hazard.** Android's existing `users`, `attendance`, `leaves`, `leave_balances`, `field_work`, `field_work_assignments`, and `settings` matches are top-level. A Web-only restrictive match cannot revoke those allows. The complete Rules file must be replaced with a unified ruleset after staging compatibility; do not append another match and assume it narrows access.
3. **No workspace data.** Android `User`, `Attendance`, `Leave`, `LeaveBalance`, `FieldWork`, `FieldWorkAssignment`, `OfficeLocation`, `UserLocation`, `GeofenceEvent`, and `AttendanceCorrection` models contain no `workspaceId`. The Web normalized document contracts also omit it.
4. **Admin provisioning models conflict.** Android uses a `users` profile role string (`employee`/`admin`); the Web design uses `admin_memberships/{uid}` with a registry-backed workspace. At audit time its six-role/multi-workspace model did not match Android. The later single-company decision reduced the Web allowlist to four roles and fixed the workspace to `nexora_main`; existing Android Admin accounts still have no verified membership/role mapping.
5. **Android profile UID can be blank.** `AuthRepository.register()` and the missing-profile login fallback write a `User` without setting its `uid` property. The document path is the Auth UID, but the model field defaults to an empty string. Backfill this field from a verified document path before adopting Rules that require stored UID equality.
6. **Current Android Rules have broad/weak operations.** See the detailed Rules comparison in [unified-rules-proposal.md](./unified-rules-proposal.md): settings are readable by any authenticated user, Admins can read/delete across users and business data, some employee updates can alter non-owner fields, and approval/update branches are not sufficiently field constrained. Self-registration supplies an `employeeId`; a client-side duplicate check alone is not authoritative enrollment.
7. **Phase 2.2 proposal breaks existing Android paths and writes.** It expects nested `/workspaces/{workspaceId}/...` paths and new field names/types. Android uses flat root collections; its model serialization does not supply the required workspace fields. The draft also denies profile creation, most profile updates, balance writes, field-work writes, and direct leave decisions that current Android code performs.
8. **Android operations already denied by current Rules.** No match exists for `attendance_corrections`, `geofence_events`, `user_locations`, or `face_verification_logs`; default deny applies. The `workplaces` collection is also unmatched. Some Android repositories catch these failures or perform earlier writes before a later unmatched write fails.
9. **Employee ID enrollment check is bypassable.** `AuthRepository.checkEmployeeIdExists()` runs a `users` query before account creation, which the current Rules deny because the caller is unauthenticated. `register()` only rejects a duplicate when that lookup succeeded and found one, so a denied lookup is ignored and the client proceeds with its caller-supplied employeeId. This is a source-based finding, not emulator-reproduced; replace with trusted enrollment/verification.
10. **No audit/notification Firestore implementation in Android.** Those Web collections are not present in the Android source references inspected. Conversely, Android has extra collections absent from the Web proposal.
11. **Missing index candidate.** Android's `getAssignedWork()` query filters `field_work_assignments.assignedToUid` and orders by `createdAt DESC`; the checked-in indexes do not define that composite.
12. **Adjacent Storage policy needs its own review.** Android `storage.rules` permits any authenticated user to read profile images, while leave attachments are owner-only. Firestore Rules do not protect Storage objects; review attachment URL access and workspace scoping separately before exposing Admin leave records.

## Collection and query findings

The detailed field-by-field comparison is in [collection-schema-comparison.md](./collection-schema-comparison.md). Exact Android query paths and index observations are in [security-test-plan.md](./security-test-plan.md) and [unified-rules-proposal.md](./unified-rules-proposal.md).

Android Admin list methods such as `getAllLeaves()`, `getAllAssignments()`, `getAllFieldWorkHistory()`, and `getAllActiveFieldWorkers()` have no workspace filter. Android also reads the full `workplaces` collection. Existing Rules authorize Admins project-wide for matched paths. Each future Admin query must include an exact workspace scope and each matching document must carry the same trusted `workspaceId`; employee queries must remain both UID-owned and workspace-bound.

## Required next decision

Use the existing Android collection paths as the compatibility baseline, rather than deploying the nested-path Phase 2.2 Rules draft unchanged. Confirm an authoritative organization/workspace mapping, assign every existing user/admin and dependent record to a verified workspace, and leave ambiguous records inaccessible pending manual review. Then update Android models and queries, move privileged actions to trusted backend functions, test a complete unified ruleset in a non-production project, and only then schedule a coordinated release.

Nothing in this audit proves production NEXORA ownership or live Rules behavior beyond the checked-in source files. Approval to connect business collections or deploy Rules remains out of scope.

## Source inventory

- Android Rules/config/indexes: `AttendFlow/firestore.rules`, `AttendFlow/firebase.json`, `AttendFlow/firestore.indexes.json`.
- Android models: `app/src/main/java/com/attendflow/app/data/model/`.
- Android repositories: `app/src/main/java/com/attendflow/app/data/repository/`.
- Android face profile/log writes: `app/src/main/java/com/attendflow/app/ui/auth/FaceVerificationActivity.kt`.
- Web auth: `Nexora-Admin/src/auth/AuthContext.tsx`, `src/auth/types.ts`.
- Web data contracts: `Nexora-Admin/src/data/repositories/models.ts`.
- Web proposal: `Nexora-Admin/firestore.workspace-proposed.rules`.
- Web Phase 2.2 design: `Nexora-Admin/docs/workspace-security-architecture.md`.
- Adjacent Android Storage policy: `AttendFlow/storage.rules`.
