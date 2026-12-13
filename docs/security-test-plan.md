# Firebase cross-project security test plan

## Execution status

**No Firebase Emulator Rules tests were executed.** `firebase` CLI 15.39.0 is present, but Java is not available on the command path, and the Web workspace has no `firebase.json`/Rules test harness. Android has local unit tests but no Rules Emulator tests. Existing unit tests do not establish Firestore authorization behavior. All cases below are proposed tests, not passing results.

Use a non-production Firebase project and Firebase Emulator Suite with `@firebase/rules-unit-testing` or an equivalent Android emulator test client. Load the complete unified Rules file, seed fixtures with Rules disabled, and run every test against the same combined Rules file. Test Auth and Firestore separately from production. Include a second workspace and multiple roles/users.

## Fixtures

- Workspace A and B registry docs, each with matching ID field, active status, name and timestamps.
- Active Admin A with supported HR/attendance roles and membership A; disabled Admin A; Admin with missing membership; Admin with unsupported role; mismatched membership UID; membership whose workspace is absent/inactive.
- Active employee A and employee B with verified Auth UID, workspace, employee IDs, active state; disabled employee and profile with mismatched UID.
- Android-shaped records in the existing root collections with workspaceId and original field names; malformed/missing workspace IDs; cross-workspace records; existing Android document IDs.
- Leave request/balance and field-work/assignment records suitable for transaction tests; audit events must be seeded only by test setup/backend.

## Proposed test cases

| ID | Test | Expected result under unified proposal | Executed? |
|---|---|---|---|
| A1 | No Auth: get/list/query/write any protected collection | Deny | NOT EXECUTED |
| A2 | Android employee signs in, reads own active profile | Allow only own matching UID/workspace profile | NOT EXECUTED |
| A3 | Employee A queries attendance with own UID and workspace A filter | Allow own matching records | NOT EXECUTED |
| A4 | Employee A attempts to read/update Employee B attendance | Deny | NOT EXECUTED |
| A5 | Employee creates own valid Android-shaped attendance check-in in workspace A | Allow if all required ownership/transition fields validate | NOT EXECUTED |
| A6 | Employee changes check-in time, UID, workspace, historical fields or deletes attendance | Deny | NOT EXECUTED |
| A7 | Employee checks out own open record using allowed fields/state transition | Allow; second checkout denied | NOT EXECUTED |
| A8 | Employee submits own pending leave with valid workspace and UID | Allow | NOT EXECUTED |
| A9 | Employee edits another user's leave, changes approved leave/status or approves own leave | Deny | NOT EXECUTED |
| A10 | Employee reads own leave balance; attempts direct balance write | Read allow; write deny | NOT EXECUTED |
| A11 | Admin A reads workspace A data with exact workspace constraint | Allow for roles/collections in approved matrix | NOT EXECUTED |
| A12 | Admin A reads or queries workspace B record, including by direct document ID | Deny | NOT EXECUTED |
| A13 | Admin query omits workspaceId constraint or uses client-selected unauthorized workspace | Deny | NOT EXECUTED |
| A14 | Membership missing, inactive, wrong UID, unsupported role, or wrong workspace | Deny Web Admin and Admin data access | NOT EXECUTED |
| A15 | Workspace missing, inactive, or ID field differs from document ID | Deny | NOT EXECUTED |
| A16 | Admin membership/client updates own role, status, UID or workspace; self-provision another Admin | Deny; only trusted Admin SDK provisioning succeeds | NOT EXECUTED |
| A17 | Admin membership revoked/inactivated while session is active | Subsequent Rules operations denied; Web listener signs out/denies | NOT EXECUTED |
| A18 | Unauthorized Admin/employee corrects or deletes attendance | Deny direct write; authorized correction backend records reason and audit | NOT EXECUTED |
| A19 | Unauthorized Admin/employee approves/rejects leave | Deny direct write; backend enforces approved role and atomic balance/audit transaction | NOT EXECUTED |
| A20 | Android field-work start/end updates session, assignment and own location | Only exact authorized workflow succeeds; cross-user location writes denied | NOT EXECUTED |
| A21 | Read/write `attendance_corrections`, `geofence_events`, `face_verification_logs`, `user_locations` | Test explicit future policy; never rely on accidental unmatched access | NOT EXECUTED |
| A22 | Existing `settings/shift_config`, `settings/office_location`, and workplaces workflow | Authorized workspace reads/writes preserve old IDs and fields | NOT EXECUTED |
| A23 | Admin legacy list methods run with workspace filter and without it | Scoped query succeeds; unfiltered list denied | NOT EXECUTED |
| A24 | Old Android client `.set()` omits workspaceId after backfill | Denied safely; compatibility release must prevent this client from cutover | NOT EXECUTED |
| A25 | Authorized backend approves leave and updates balance/audit transaction | Atomic success; replay/foreign-workspace/unauthorized role denied | NOT EXECUTED |
| A26 | Web Admin reads its own membership/workspace against the current Android worktree Rules | Denied by default because neither collection has a match; this is the current static Rules result, not an emulator result | NOT EXECUTED |
| A27 | Registration uses a duplicate/unverified employeeId while the pre-auth `users` lookup is denied | Trusted enrollment rejects or verifies it; never proceed as if the failed lookup proved uniqueness | NOT EXECUTED |

## Android-specific compatibility tests

In addition to Rules-unit cases, run instrumented Android flows against the emulator:

1. Email/password login for existing active employee and Admin accounts.
2. Registration/enrollment and duplicate employee ID lookup; verify no unauthenticated collection scan is required.
3. Load profile and update allowed profile fields; verify protected role/workspace/active/face fields cannot be escalated.
4. Attendance today lookup, check-in, history query, check-out, and duplicate prevention.
5. Leave balance read, leave submission, overlap query, history, cancel, Admin decision, and balance update.
6. Field-work assignment read/assign/start/route update/end; verify writes do not partially succeed when a related document is denied.
7. Workplace and setting reads/writes; location tracking, geofence event, correction request, and face verification logging.
8. Every Admin list method must show only that Admin's approved workspace.

## Query and index tests

Verify Android `getAssignedWork()` (`assignedToUid == uid`, `createdAt DESC`) creates/runs with the planned `field_work_assignments` composite index; the checked-in index file has no such composite. Test `attendance` history with `uid + date DESC`, `leaves` with `uid + appliedTimestamp DESC`, leave overlap with `uid + status in`, and `field_work` history with `uid + startTime DESC`. Test current equality-only attendance/active-field-work queries for index merge or add exact composite indexes based on emulator output.

Every Admin list/query must be tested both with and without `workspaceId == authorizedWorkspaceId`. Ensure Rules deny unscoped queries rather than relying on client-side filtering. Verify workspace/role `get()` calls remain within Firestore Rules access-call limits for document and list operations.

## Acceptance criteria

- All allow cases pass for legitimate Android employee/Admin workflows and only within their verified workspace.
- Every negative case denies, including cross-workspace direct document reads, unfiltered list queries, altered ownership fields and status changes.
- Web's membership and workspace registry reads succeed only for the caller's own valid active membership; membership changes are backend-only.
- Android old-client and Web client behavior is demonstrated in emulator tests before production release.
- No emulator/test result is reported as passing until the test suite is actually run against the full final Rules file.
