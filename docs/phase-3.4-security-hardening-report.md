# Phase 3.4 Security Hardening Report

## Executive result

**No Rules or Functions were deployed; no production data was accessed or changed.**
The three findings have local mitigations and separate cutover candidates. Phase 3.4
is **not deployment-ready**: the Android Rules candidate and Functions/Rules emulator
tests have not run, legacy records lack the required workspace and department fields,
and the existing Android Rules still contain broad Admin grants until a controlled
Rules cutover.

The existing AttendFlow `firestore.rules` file was not edited or overwritten. Two
focused Android source edits stop face registration from setting its own approval flag
and change the unused model default to `false`; face capture, storage, readback and
verification behavior remain unchanged.

## Before-and-after findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | [AttendFlow firestore.rules](../../AttendFlow/firestore.rules) | 22-23, 27-84 | Before: Admin authorization relied on `users.role == "admin"` and granted broad collection access. After: the separate Android candidate uses authenticated UID-matched active membership, an active `nexora_main` registry, and supported role checks; the legacy file remains unchanged and is still unsafe if deployed. | 9/10 |
| 2 | 🟠 HIGH | [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) | 114-128 | Before: privileged clients could read raw user documents containing biometric vectors. After: raw user reads are self-only and collection listing is denied; the new callable returns an allowlisted, paginated projection and never selects face fields. | 9/10 |
| 3 | 🟡 MEDIUM | [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) | 155-190 | Before: employee-created pending leaves could contain forged decision fields. After: both proposals require initial empty decision metadata; client review writes are denied; the trusted decision operation rejects extra reviewer fields and writes the authenticated actor plus audit event transactionally. | 8/10 |

These are local source-level mitigations, not production verification. Actual deployed
Rules remain unknown.

## Implemented changes

### Trusted employee directory

Added the `listEmployees` callable in [functions/src/index.ts](../functions/src/index.ts)
and its server implementation in [functions/src/operations.ts](../functions/src/operations.ts).
The endpoint:

- Gets the actor UID only from callable Auth context; Functions use `enforceAppCheck`.
- Re-validates active membership, supported role, fixed workspace and active workspace
  registry through the existing trusted authorization path.
- Allows `super_admin` and `hr_admin` to search company employees; `department_manager`
  must request one department in their trusted, non-empty membership scope. The
  department must also be active in `nexora_main`. `attendance_admin` is denied.
- Uses server-side filters for `workspaceId` and employee role, caps pages at 100, and
  uses a document-ID cursor.
- Uses Firestore field projection. Super Admin/HR receive UID, employee ID, name,
  email, phone, stable department ID, joining date and active status. Department
  Managers receive only UID, employee ID, name, stable department ID and active
  status. Biometric vectors, face images, templates and other raw fields are not
  selected or serialized.

Added [firestore.directory-indexes.json](../firestore.directory-indexes.json) for the
company/role and company/role/department directory queries. Index deployment/config
wiring remains a prerequisite and was not performed.

### Admin authorization and Android Rules candidate

Created [firestore.android-membership-proposed.rules](../firestore.android-membership-proposed.rules)
as a separate, non-deployed replacement candidate. It never consults
`users.role == "admin"` for authorization. Admin permissions require:

- `admin_memberships/{request.auth.uid}` with matching document UID, active status,
  `nexora_main`, a supported role and timestamps.
- An existing active `workspaces/nexora_main` registry document.
- Active department registry membership for manager-scoped reads.
- Trusted-only Admin membership creation, update and deletion.

The candidate retains employee self-profile, face-enrollment, attendance check-in/out,
leave submission/history, field-work self-access and settings-read paths under
workspace ownership. Department reassignment is not employee-editable; Admin raw user
document reads are denied. Sensitive attendance correction, leave approval/rejection,
balance changes and audit writes are reserved for trusted backend operations.

The existing Android source contains no explicit Admin UI or Admin repository
implementation; the broad Admin capabilities were present in Rules. A legacy Android
Admin will lose those grants at cutover unless an independently verified membership
is provisioned and the client operations are migrated to role-appropriate paths.
No automatic mapping from the legacy `admin` string to `super_admin` is safe.

### Leave decisions and audit integrity

The unified and Android candidate Rules require a new employee leave to be pending
with empty approver/name/comments, zero decision timestamp, matching employee identity
and department, and a valid active workspace department. They deny client-side
approval/rejection. The trusted `decideLeave` operation accepts only `leaveId`,
`decision` and `reason`, verifies actor membership/role/scope and employee ownership,
updates leave/balance state in a Firestore transaction, and creates the audit record
in that transaction. Forged reviewer metadata is rejected before any write.

## Android compatibility and migration

The proposed Android Rules are a **post-migration cutover candidate**, not compatible
with the current legacy documents as-is:

- Android `users` models/registration currently omit `workspaceId`; some legacy
  profiles may also omit the stored UID. A trusted ownership review and migration
  must establish these fields before workspace-protected operations work.
- Android attendance records and queries lack workspace filters. Check-out uses a
  full-document `.set()` that can erase added metadata. Update the client to preserve
  workspace fields and use the exact allowed update path before cutover.
- Android leave documents lack the required stable department ID/workspace shape.
  Leave submission must be versioned to the proposal schema; approval/rejection must
  call the trusted endpoint. Existing balance writes also need to stop using direct
  client transactions.
- Android profile update currently includes the legacy `department` label. The
  replacement allows that display field but not a self-assigned stable `departmentId`.
- Face registration writes `faceFeatureVector` to the employee's own document; the
  proposed Rules retain self-only enrollment/readback. The app no longer writes
  `isFaceApproved=true` during registration and the model default is now `false`.
  Other users, Admin clients and the directory endpoint cannot read the vector.
- No record should receive `workspaceId` or a department ID based on a guessed name
  or role. Unverifiable records stay quarantined/out of workspace-scoped Admin
  queries until manually resolved.

### Controlled migration plan

1. Export and review the current deployed Rules version and inventory existing
   employee/Admin Auth UIDs. Use a verified business owner to classify Admin roles;
   do not trust `users.role` as the provisioning source.
2. Verify and create the fixed active workspace registry through a trusted process.
   Resolve employee ownership and stable department IDs from authoritative records.
   Preserve document IDs, employee UID links, face enrollment and attendance/leave
   history. Quarantine unknown ownership.
3. Bootstrap the first `super_admin` out-of-band with Firebase Admin SDK credentials
   kept outside the repository. Provision other memberships only after approval;
   the callable still cannot grant `super_admin`.
4. Update and release Android writes/queries to include workspace and stable
   department IDs, preserve unknown fields, and use trusted leave/attendance
   operations. Route Admin employee directory access to `listEmployees`.
5. In a staging Firebase project, run both Rules suites and Android regression
   flows; verify indexes, App Check and callable operations. Canary the new Rules
   only after migration coverage and rollback controls are approved.
6. Deploy only through an authorized change window after explicit review. This
   phase did not deploy or alter the production Rules file.

### Rollback plan

Before cutover, archive the exact deployed Ruleset/version, candidate Rules, indexes,
membership inventory and migration results. If the canary fails, stop new Admin
mutations, preserve the failed test evidence, and restore the archived Rules version
only with a time-bounded security approval. Reverting to the legacy Rules reactivates
the broad `users.role == "admin"` grants; it is not a safe default rollback. Keep
privileged operations frozen until a corrected membership-aware Ruleset passes the
emulator suite. No automatic data rollback should delete or rewrite attendance,
leave or biometric history.

## Test coverage and results

### Executed

| Check | Result |
|---|---|
| Functions TypeScript build and authorization unit tests | PASS — 3 tests |
| Web Admin production build | PASS; Vite reports a large-chunk advisory |
| Web Admin lint | PASS |
| Web Admin role/route tests | PASS — 7 tests |
| JavaScript syntax checks for emulator test sources | PASS |
| JSON parsing for emulator configurations, package manifests and directory indexes | PASS |
| Functions emulator test runner | Invoked; all three emulator suites skipped because Firestore/Auth emulator hosts were absent |

### Authored, not executed

| Test suite / scenario | Result |
|---|---|
| Directory Firestore-emulator integration: Super Admin/HR allow, Attendance Admin/employee deny, manager scope/cross-department denial, pagination and biometric field exclusion | NOT EXECUTED |
| Callable handler integration: authenticated UID, missing membership, directory projection, manager scope, forged decision fields and trusted leave audit | NOT EXECUTED |
| Android Rules emulator: employee self access, face enrollment, check-in/out, leave submission, legacy-role Admin denial, membership role access, cross-department denial, client privilege escalation | NOT EXECUTED |
| Existing Web Rules emulator suite: employee/Admin/workspace/biometric/leave metadata boundaries | NOT EXECUTED |
| Trusted operation emulator suite: leave forgery rejection, role/scope checks, decision audit and atomicity | NOT EXECUTED |
| Callable HTTP transport and App Check enforcement | NOT EXECUTED; callable `.run()` tests do not exercise platform transport enforcement |
| Android Gradle/runtime compatibility | NOT EXECUTED |
| Production Firebase/Rules/data tests | NOT EXECUTED; explicitly prohibited |

Java is unavailable in the environment, and Auth/Firestore/Functions emulator ports
are closed. Emulator startup was not attempted; no runtime security verification is
claimed. The Functions emulator tests exercise trusted operation services and callable
handlers against emulated Firestore when run, but do not by themselves validate
callable HTTP/App Check platform enforcement. Android Gradle/runtime testing was also
not run.

## Remaining blockers

- The existing Android Rules still grant broad Admin access until a complete,
  reviewed cutover; adding the candidate as an extra match would not revoke those
  additive grants.
- Legacy Android records and writes lack workspace/stable department fields. Direct
  attendance, balance and leave-decision writes cannot safely continue unchanged
  under the replacement.
- No verified Admin UID-to-role mapping, workspace ownership inventory or department
  migration exists.
- Employee directory queries need the proposed indexes; no index was deployed.
- The callable transport and App Check enforcement, candidate Rules syntax/runtime,
  audit transactions and Android flows remain emulator-unverified.
- Department Managers see no email/phone in the directory. HR/Admin UI code has not
  yet been wired to the callable endpoint.

**Readiness: NO-GO for production Rules cutover or business data integration.**
