# Unified Firestore Rules proposal (review only)

**This is a policy/architecture proposal, not a deployable Rules file.** It does not modify either existing Rules file. The Phase 2.2 `firestore.workspace-proposed.rules` is not compatible with Android's current paths/schema and must not be deployed unchanged.

The Phase 3.1 follow-up created a separate flat-path candidate at [`firestore.unified-proposed.rules`](../firestore.unified-proposed.rules). It is also review-only and untested; read [backend-authorization-readiness.md](./backend-authorization-readiness.md) for its compatibility blockers, provisioning procedure, and actual test status. Do not deploy either proposal.

The approved business architecture is single-company: `workspaceId == "nexora_main"` only. Supported Admin roles are `super_admin`, `hr_admin`, `attendance_admin`, and `department_manager`; there are no platform-owner, auditor, or multi-company roles. The current Web permission matrix is in `src/auth/roles.ts`. Department-manager access is denied unless the membership has a trusted `departmentIds` assignment. Rules and backend enforcement still require emulator and Android compatibility testing.

## Recommended compatibility strategy

Keep the Android collection/document paths during the first workspace cutover (`users/{uid}`, `attendance/{attendanceId}`, `leaves/{leaveId}`, `leave_balances/{uid}`, `field_work/{id}`, `field_work_assignments/{id}`, `settings/{settingId}`, etc.). Add a trusted `workspaceId` to each business document and update Android models/writes/queries before enforcement. This is less disruptive than immediately moving all records to nested subcollections, while still allowing strict per-document workspace checks.

This design is conditional: `workspaceId` on a document must be created/maintained by trusted code or checked against the caller's existing workspace assignment; it must never be accepted from an arbitrary client field. Keep the existing document IDs and UID links. A later path migration may be considered separately after Android compatibility is proven.

## Authorization primitives

At every protected operation:

1. Require `request.auth != null`.
2. For admins, load `admin_memberships/{request.auth.uid}`; validate stored `uid` equals Auth UID, `status == "active"`, supported role, and `workspaceId` equals the record/query workspace.
3. Load `workspaces/{workspaceId}`; validate document ID/field match, non-empty name, active status, and timestamps.
4. Require the business document's `workspaceId` to equal the validated membership workspace.
5. For employees, load `users/{request.auth.uid}` and require path UID + stored UID match, active account, valid trusted workspace assignment, and record `uid == request.auth.uid`. Employee access is self-only unless explicitly granted otherwise.
6. Deny everything unmatched.

Membership, workspace, user provisioning/linking, role/status updates, and workspace reassignment are trusted backend/Admin SDK operations only. Remove `users.role == "admin"` as a Rules authorization source. Existing Android admins must receive verified memberships before cutover, and Android Admin UI must use those memberships; otherwise replacing Rules will remove their access.

Use only the four approved role values and the centralized action matrix. Do not map every legacy Android `admin` automatically to `super_admin`; provision each UID and role only after owner review. Membership provisioning must use the fixed `nexora_main` workspace, a verified Firebase UID, and trusted department assignments for department managers.

## Proposed operation policy

| Collection/operation | Proposed client permission |
|---|---|
| `users` | Employee reads own active profile. Employee updates only non-security profile fields; preserve workspace, UID, role/active, employee link, face approval and biometric fields. Admin reads only workspace-scoped records by approved role. Create/delete and security/biometric changes trusted backend only. |
| `attendance` | Employee reads own workspace records, creates own check-in, and closes own open record using a strict field/status transition. No employee delete or historical correction. Admin reads workspace-filtered records by role. Corrections use trusted backend and append audit. |
| `leaves` | Employee reads own, submits own pending request, and may request cancellation under defined state rules. Admin reads own workspace. Approval/rejection and approved-leave cancellation use trusted backend to atomically update leave, balance, and audit records. |
| `leave_balances` | Employee reads own; authorized Admin roles may read workspace records. Client writes denied; backend alone calculates/writes balances. |
| `field_work` / `field_work_assignments` | Employee reads own/assigned records and performs only allowed state transitions. Admin reads workspace-scoped data by role. Assignment/session/location changes that span documents use backend functions. |
| `user_locations` | Employee may update only their own location while active and authorized for field tracking. Admin access limited to an explicitly approved live-location role and workspace; retention/precision policy required. |
| `workplaces`, `settings` | Workspace-scoped reads. Mutations restricted to approved roles and preferably trusted backend for audit/validation. Preserve Android setting IDs and existing fields. |
| `attendance_corrections`, `geofence_events`, `face_verification_logs` | Workspace and UID validation; append-only requests/events/logs; approvals and sensitive log creation handled by trusted backend where feasible. |
| `departments`, `notifications`, `audit_logs` | Workspace-specific Admin/recipient reads. Notifications are recipient-owned; audit logs are immutable to clients and appended by backend. Android currently has no verified departments/notifications/audit collection use. |
| `admin_memberships`, `workspaces` | Caller may get own membership as needed for client auth; no client list/create/update/delete. Workspace registry read only to validated active members; no client writes. |

Avoid authorization based solely on a query-supplied workspace ID. Each returned document must prove its workspace matches the membership; list queries also need an exact `whereEqualTo("workspaceId", authorizedWorkspaceId)` constraint so Firestore can prove all possible results are allowed.

## Why the Phase 2.2 Rules file cannot be used as-is

The proposal targets `/workspaces/{workspaceId}/...` subcollections; Android uses flat root collections. It requires `workspaceId` and uses normalized fields not present in Android models. Specific denials/breaks include:

- `users`: Android registration/login can create a profile, and `UserRepository` updates `name`, `email`, `phone`, `department`, `profileImageUrl`; the draft denies create and only allows a different profile allowlist. Face registration writes `faceFeatureVector`/`isFaceRegistered`, which the draft does not permit.
- `attendance`: Android uses `date`, text times, Long timestamps, `uid`, and `.set()` for check-out. The draft requires a nested path, `employeeId`/`workDate`/timestamp fields, and only permits a limited open-record update.
- `leaves`: Android includes `leaveType`, `durationDays`, supporting-document fields, `appliedTimestamp`, `Cancelled`, and direct decision metadata. Draft's strict allowlist/status/path differs and denies updates.
- `leave_balances`: Android stores at root keyed by UID and creates/updates balances; draft nests it and denies all client writes.
- `field_work`: Android has both session and assignment collections and performs direct multi-document writes; draft denies all writes and has no assignment match.
- `workplaces`, `settings`: Android reads/writes root paths and fixed setting IDs; draft uses nested workspace paths and a workspace-ID settings document.
- Android-only `attendance_corrections`, `user_locations`, `geofence_events`, and `face_verification_logs` have no proposed match.
- Root `/users/{uid}` reads in the draft require a valid workspace on the user profile, which existing Android records do not have.

Thus deploying it would deny profile enrollment/updates and multiple employee/Admin workflows. Leaving current Rules alongside it would retain all old global Admin permissions on the same top-level collection paths.

## Match-overlap and additive permissions

### Actual Android Rules

The current Android worktree file has distinct sibling collection matches for `users`, `attendance`, `leaves`, `leave_balances`, `field_work`, `field_work_assignments`, and `settings`; there is no recursive/project catch-all and no overlapping collection match block among those paths. Access branches inside a single `allow` are ORed: e.g., user-self **or** global Admin, and record-owner **or** global Admin. `isAdmin()` is reused across paths and is not workspace-scoped. It does not need a path overlap to create a global Admin boundary.

The Android `firestore.rules` file is already locally modified relative to Git HEAD (not by this audit): the worktree requires an active profile for `isAdmin()` and constrains Admin user-profile updates to preserve role/active fields. The compared current Rules include those changes; the committed baseline is weaker. The actual deployed ruleset was not queried.

No match exists for `workplaces`, `attendance_corrections`, `user_locations`, `geofence_events`, or `face_verification_logs`; default deny applies.

| Existing match | Current permission expression and consequence |
|---|---|
| `/users/{userId}` | Read: any Auth user may read own path, or a global Admin may read any user. Create: own path with body role `employee` and active true, but stored body UID is not checked. Update: owner or Admin may change any fields so long as role and active status stay unchanged. Delete: global Admin. This exposes all user profile fields (including face vectors) to Admins and makes self-profile fields such as employeeId/department broadly mutable. |
| `/attendance/{attendanceId}` | Read: authenticated owner UID or global Admin (owner branch does not require active profile). Create: active caller with new record UID equal to Auth UID. Update: active caller owning the old record, but changed fields/new UID are not constrained. Delete: global Admin. |
| `/leaves/{leaveId}` | Read: authenticated owner or global Admin. Create: active caller with body UID equal to Auth UID. Update: owner may set status to `Cancelled` from Pending/Approved with other fields unrestricted, or global Admin may update any fields. Delete: global Admin. The employee's approved-leave cancellation transaction also writes a balance, which employee Rules deny, so the complete transaction fails for a non-Admin. |
| `/leave_balances/{userId}` | Read: authenticated owner of the document path or global Admin. Global Admin `write` includes create/update/delete and has no field-level or workspace validation. |
| `/field_work/{fieldWorkId}` | Read: authenticated owner UID or global Admin. Create: active caller with body UID equal to Auth UID. Update: owner of prior active record may submit status Active/Completed but can change other fields; global Admin may update any document. Delete: global Admin. |
| `/field_work_assignments/{assignmentId}` | Read: authenticated caller matching `assignedToUid`, or global Admin. Global Admin may create/update/delete any assignment. |
| `/settings/{settingId}` | Every authenticated user may read any settings document, including inactive profiles; global Admin may write. |

Within each stated `allow`, conditions joined with `||` are alternatives. Rules do not implicitly union the conditions from create/read/update operations to restrict one another. The `getUserData()` helper reads only the caller's root user profile; it introduces no workspace authorization or target-record scope.

### Phase 2.2 proposed Rules

The nested `/workspaces/{workspaceId}/{document=**}` false match overlaps every explicit workspace subcollection; root `/{document=**}` overlaps all explicit matches. Both are `allow ...: if false`, which adds no permission and cannot cancel any other allow. `/users/{uid}` has two `allow get` expressions (employee-self and Admin) which are additive OR; each must remain secure by itself. A future unified file must not add a blanket Admin allow or rely on a later deny to narrow an earlier grant.

### Required cutover property

Use exactly one reviewed unified Rules file in the project. Its authorization predicates must replace—not supplement—the legacy global Admin grant for every overlapping path. Validate the entire file with emulator tests and Android integration tests; deploy only after client and ownership migration is complete.

The current Android worktree file has no `admin_memberships` or `workspaces` match. Under default-deny semantics, Web Admin's membership and registry reads are currently denied; the Web client cannot authenticate successfully against only the local Android Rules file.

## Query rules and indexes

Add a workspace filter to every Admin list/query of business data. Keep employee `uid` filters and also enforce membership/profile workspace on each record. Queries currently without a workspace filter include Admin `getAllLeaves`, `getAllAssignments`, `getAllFieldWorkHistory`, `getAllActiveFieldWorkers`, and full `workplaces` scan. The registration `users.employeeId` search must be changed to a trusted enrollment/lookup flow; it currently runs before Firebase account creation and is denied by the inspected Rules' authentication requirement.

Current declared composite indexes:

- `attendance`: `uid ASC, date DESC` — supports attendance history's UID + date ordering.
- `field_work`: `uid ASC, startTime DESC` — supports field-work history.
- `leaves`: `uid ASC, appliedTimestamp DESC` — supports leave history.
- `leaves`: `uid ASC, status ASC` — relevant to UID + status-in overlap query.
- **Missing candidate:** `field_work_assignments`: `assignedToUid ASC, createdAt DESC`, required by `getAssignedWork()`.

`getTodayAttendance(uid,date)` and active field-work `uid,status` equality queries may use equality index merging; verify the exact deployed index behavior in Emulator Suite and add explicit composites if the emulator/production query requires them. The Web Admin has no business queries yet, so future index requirements cannot be measured. Workspace field filters and revised field names will likely change composite index definitions.

Android Storage Rules are separate from Firestore Rules: profile images are readable by any authenticated user, whereas leave attachments are owner-only. Review Storage workspace/recipient policy and download-token behavior before exposing leave attachments in Web Admin.

## Out of scope

This proposal does not connect repositories, change Android/Web code, write production data, or deploy Rules. It does not establish a workspace owner mapping or assert a ruleset passes compilation/tests.
