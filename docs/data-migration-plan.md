# Cross-project workspace data migration plan

**No data was read or changed.** This is a staged plan; ownership mapping, record counts, and unknown-record totals require an authorized read-only production export and accountable owner review.

## Current ownership evidence

Android records are globally stored in top-level collections. `users/{uid}` has `uid`, `employeeId`, department, role and active status, but no `workspaceId`. Registration and missing-profile login fallback persist a `User` with its default blank `uid` field even though its document path is the Firebase Auth UID; verify and reconcile this mismatch before any UID-equality Rules go live. Attendance, leave, field work and location records link to `uid`; leave balances are keyed by UID. Workplaces include `assignedEmployeeIds` and users include `assignedWorkplaceIds`. These links preserve employee identity but do not by themselves prove NEXORA ownership.

The business decision fixes the target workspace to `nexora_main`, but that decision alone is not evidence that every existing Android user or historical record belongs to NEXORA. The hard-coded `BRAC_UNIVERSITY_MAIN` workplace/default settings are not sufficient proof. Do not assign records from that assumption. The Android project has no workspace registry, and this audit did not inspect production data or an authoritative NEXORA employment/ownership roster.

## Ownership resolution policy

Accept NEXORA ownership only from a reviewed authoritative company assignment, for example a signed-off NEXORA employee roster reconciled with stable user/employee IDs and Firebase Auth UIDs. Verify each linked record against the approved employee mapping. Do not infer ownership from names, email domains, phone numbers, document IDs, employee IDs, current Admin role, office coordinates, or a guessed default workspace.

Create an exception list for:

- users with missing/duplicate/conflicting employee IDs or no verified organization assignment;
- Admin accounts with `role == "admin"` but no owner-approved workspace/role mapping;
- attendance, leaves, field-work sessions, assignments, balances, locations and logs whose `uid` does not resolve uniquely to a verified user;
- records with orphaned references or conflicting user/workplace assignment lists;
- shared/global settings or workplace documents whose ownership/scope is not verified;
- records whose current `uid`, `employeeId`, or document ID fields disagree.

Unknown records stay quarantined/inaccessible, not placed into a catch-all workspace. Resolve with an accountable data owner and record the evidence; otherwise leave them unavailable.

## Staged plan

1. **Read-only inventory and backup.** Export existing Firestore documents, index definitions, Rules, Storage metadata/policies, document counts and Auth UID links into an access-controlled staging area. Hash/record the source snapshot. No production writes.
2. **Approve fixed registry and membership mappings.** In a non-production project, provision only `workspaces/nexora_main` and individually approved `admin_memberships/{uid}` documents through trusted Admin SDK operations. Map each existing Android Admin explicitly to one of the four supported roles; do not promote every `role == "admin"` to `super_admin`. Verify Auth UID, status, role, and any `departmentIds` with the project/security owner.
3. **Resolve employee identity and NEXORA ownership.** Reconcile each `users/{uid}` with the authoritative NEXORA employee roster. Preserve UID and `employeeId`; establish a stable Employee-document-to-Auth-UID mapping for Web Admin. Do not link solely by employee name.
4. **Choose compatibility-first field migration.** Keep existing root collection names and document IDs for the initial cutover. Add a verified `workspaceId` to each workspace-owned document and update Android serialization/models to preserve it on every `.set()`. Keep existing Android field names/types during this phase; map to Web normalized types in an adapter. Do not create a second independently mutable copy of attendance/leave records.
5. **Backfill in staging, not production.** Apply workspace values to copied records using reviewed owner mappings. Preserve Android document IDs, ID fields (`attendanceId`, `leaveId`, `fieldWorkId`, `assignmentId`), UIDs, employee references, and all date/time/route/history/attachment fields. Preserve integer/Long/string/timestamp semantics initially. Validate settings and balances against the source snapshot.
6. **Update all clients and operations before Rules cutover.** Android must send/preserve `workspaceId`, scope Admin queries, and obtain workspace assignment from trusted enrollment. Web adapters must map Android schema and include the approved workspace. Move Admin provisioning, account linking, leave approvals/balance changes, attendance corrections, and multi-document field-work changes to trusted backend functions as selected in the unified design.
7. **Test full unified Rules and app versions in an isolated project.** Run rules tests for old/new Android versions, employee attendance and leave flows, Admin roles, workspace boundaries, revocation, every legacy collection, and query/index behavior. A compatibility bridge must be explicitly time-limited and prove workspace ownership; no broad legacy Admin allow can remain.
8. **Plan coordinated release and cutover.** Because old clients can overwrite a newly added field when they `.set()` a Kotlin object that lacks `workspaceId`, do not mix unmodified clients with workspace-required Rules. Release compatible Android clients/backend first under a controlled window, verify write coverage, take final delta export, then replace the entire Rules file in an approved change window. Monitor permission failures and rollback to a tested policy that does not restore cross-workspace Admin access.
9. **Reconcile and close migration.** Compare per-collection record counts, stable IDs, workspace allocation, UID links, attendance/leave chronology, balances, assignment/session links, workplace assignments, settings and attachment references. Keep unresolved records out of normal app paths and preserve a documented recovery snapshot.

## Specific collection rules for migration

- `users`: preserve Auth UID document IDs and employeeId; keep face vector data private and out of Web Admin projections. Workspace assignment and account creation must be trusted.
- `attendance`, `leaves`, `field_work`, `field_work_assignments`: retain original document IDs and references; don't regenerate records when normalizing UI types.
- `leave_balances`: retain UID-keyed document IDs and existing totals/used counts; never calculate unknown balances from incomplete history.
- `workplaces`, `settings`: preserve existing IDs (`BRAC_UNIVERSITY_MAIN`, `shift_config`, `office_location`) unless an approved mapping explicitly establishes another scope.
- `attendance_corrections`, `user_locations`, `geofence_events`, `face_verification_logs`: include these Android-specific collections in inventory; the Phase 2.2 Web draft does not cover them.
- `notifications`, `audit_logs`, `departments`: no matching Android Firestore collection use was found. Do not bulk-create these from unrelated source data.

## Go/no-go criteria

No production backfill or Rules deployment until there is an accountable workspace owner mapping for every record that must remain available, approved Admin role mappings, verified Android client/backend changes, successful non-production Emulator tests, and a signed-off rollback/cutover plan. This audit meets none of the data verification requirements because production records were intentionally not accessed.
