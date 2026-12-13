# Phase 3.3 Firebase Emulator and Backend Security Test Report

## Executive result

**Phase 4 readiness: NO-GO.** No Firebase Auth, Firestore, or Functions emulator was running, and Java is unavailable. Therefore no callable endpoint, proposed Firestore Rules, or audit transaction was exercised in an emulator. No production Firebase project, Ruleset, account, or record was accessed.

The highest-priority proposal issues were hardened locally: employee-created leaves can no longer forge reviewer metadata; department-scoped rules require an active workspace department; and direct raw user-document reads containing face vectors are restricted to the employee and Super Admin. These edits are not deployed or emulator-verified. The local Functions authorization unit tests, TypeScript build, Web build, lint, and JavaScript syntax checks ran successfully; those checks do not prove callable, App Check, Firestore Rules, or Android runtime security.

## Environment and setup

| Prerequisite | Observed result |
|---|---|
| Firebase CLI | 15.39.0 available |
| Node.js | v24.15.0; Functions package targets Node.js 22 |
| Java | `java` executable not found on PATH |
| Functions dependencies | Present: `firebase-admin` 14.6.0, `firebase-functions` 7.4.0, TypeScript 7.0.2, Node 22 typings |
| Auth Emulator | Not running; port 9099 closed |
| Functions Emulator | Not running; port 5001 closed |
| Firestore Emulator | Not running; port 8080 closed |
| Existing `firebase.json` | Has emulator ports and Functions codebase, but no Firestore `rules` setting |
| Proposed-Rules emulator config | Added separate [firebase.rules-emulator.json](../firebase.rules-emulator.json); it loads `firestore.unified-proposed.rules` and is not the normal deployment config |
| Emulator test command | Added `npm run test:rules-emulator`; **not run**, because Java is unavailable and starting it could download emulator artifacts |

No system dependencies or npm packages were installed during this phase. No credentials were accessed or created.

## Local test/hardening changes

- Added the separate test-only Rules config, `test:rules-emulator` script, and client-SDK Rules test harness.
- Expanded the direct-operation Auth/Firestore emulator test cases for Admin listing/provisioning/update, invalid roles and IDs/timestamps, scope denial, duplicate/concurrent leave decisions, and audit before/after assertions. These cases are authored but not executed.
- Updated only the separate unified Rules proposal to require active department registry records for manager scope and to reject client-supplied leave approver/decision metadata. HR and department managers no longer read raw `users` documents because those documents contain biometric vectors; they need a sanitized trusted directory endpoint before employee-directory access is connected.
- Tightened local attendance correction timestamp validation to reject future timestamps and reject malformed stored attendance timestamps. Leave approvals now reject negative or internally inconsistent balance values. The Functions build and pure unit suite pass; emulator behavior for these changes remains unverified.

## Test results

### Actually executed

| Check | Result | Scope |
|---|---|---|
| `npm run test:unit --prefix functions` | **PASS — 3 tests** | Pure membership, supported-role, permission, and department-scope checks; includes Functions TypeScript build |
| `npm run build` | **PASS** | Web Admin TypeScript/Vite build; Vite printed a large-chunk advisory |
| `npm run lint` | **PASS** | Web Admin lint |
| `node --check functions/test/firestore-rules.emulator.test.mjs` | **PASS** | JavaScript syntax only; did not run Rules |
| `node --check functions/test/operations.emulator.test.mjs` | **PASS** | JavaScript syntax only; did not run emulator operations |
| Test JSON parsing | **PASS** | Parsed the test-only Firebase config and root package manifest |

No executed check failed.

### Not executed

`npm run test:emulator --prefix functions` was invoked; its operation test was **skipped** because Auth and Firestore emulator host variables were absent. It calls operation service functions directly, not the deployed callable wrapper.

| Requested test | Result | Reason |
|---|---|---|
| `listAdmins` callable, authenticated/unauthenticated requests | NOT EXECUTED | Functions Emulator unavailable; no callable-client harness run |
| `provisionAdmin` callable; duplicate provisioning; prevent `super_admin` grant | NOT EXECUTED | Functions Emulator unavailable |
| `updateAdmin` callable; role, status, scope, concurrency | NOT EXECUTED | Functions Emulator unavailable |
| Attendance correction callable; authorization and invalid/future timestamps | NOT EXECUTED | Functions Emulator unavailable |
| Leave approval/rejection callables; repeat/concurrent decisions and transaction failure | NOT EXECUTED | Functions Emulator unavailable |
| Missing/inactive membership, unsupported role, invalid workspace at callable boundary | NOT EXECUTED | Emulator service test skipped |
| Valid/invalid App Check requests | NOT EXECUTED | Callable/App Check boundary not exercised |
| Atomic audit persistence and failure rollback | NOT EXECUTED | Operation emulator test skipped |
| Client audit-log create/update/delete denial | NOT EXECUTED | Rules Emulator unavailable |
| Proposed Rules employee/Admin/workspace/settings/membership behavior | NOT EXECUTED | Rules Emulator unavailable |
| Android registration/login/profile/face/attendance/leave/field-work runtime tests | NOT EXECUTED | Android was not changed or run; Java unavailable |
| Production Firebase tests | NOT EXECUTED | Explicitly out of scope; production project was not contacted |

The Functions operation test source contains cases for several role and transaction paths, but because it skipped, none of those cases count as passing security tests. The new [Firestore Rules emulator test](../functions/test/firestore-rules.emulator.test.mjs) covers client-side rule behavior when run; it was syntax-checked only.

## Callable and audit implementation observations

The Functions exports use Firebase Functions v2 callable handlers with `enforceAppCheck: true`. They derive actor UID from callable Auth context and the operation services reload membership and workspace data. This was source-inspected, not verified by emulator requests.

The operation services append audit records using Firestore transactions, with `transaction.create` and a server timestamp. Membership changes, attendance corrections, and leave decisions include audit data in the same transaction. The current operation emulator test source checks some before/after fields and failed-operation outcomes, but its test was skipped. No claim is made that audit persistence or client immutability has been verified at runtime.

### Before-and-after security findings

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) | 114-128 | Raw employee documents include biometric vectors, but the prior proposal granted HR and department managers direct reads. Direct reads are now limited to employee-self and Super Admin; HR/manager access is blocked until a sanitized trusted directory endpoint exists. | 9/10 |
| 2 | 🟡 MEDIUM | [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) | 156-190 | Employee leave creation previously permitted caller-supplied reviewer/decision metadata. The local proposal now requires blank approver/name/comments, zero decision timestamp, a pending status, and employee ID/name/department matching the authenticated employee. Emulator verification is still NOT EXECUTED. | 8/10 |
| 3 | 🟠 HIGH | [AttendFlow firestore.rules](../../AttendFlow/firestore.rules) | 22-23, 27-84 | The existing Android source Rules still derive broad Admin access from `users.role == "admin"` without the fixed workspace or `admin_memberships` validation. This source file had a pre-existing worktree modification and was deliberately left untouched; deployed Rules are unknown. | 9/10 |

**Before/after:** reviewer metadata and raw biometric exposure are mitigated in the separate Web proposal. The legacy Android global Admin authorization remains unresolved because the user explicitly prohibited changing the existing Android Rules. It must be removed in a reviewed complete Rules cutover, not by appending an additive restrictive match.

The candidate uses explicit collection matches plus a recursive deny-only match. Firestore Rules permissions are additive; the final deny does not override an earlier allow. The source has no broad positive catch-all grant, but this is not a substitute for Emulator tests.

## Android source compatibility

Android source was inspected read-only. No Android files were changed. The Android Git worktree reported a pre-existing modification to `firestore.rules`; it was left untouched. Production Rules and production data were not queried.

| Flow / write | Current behavior and compatibility issue |
|---|---|
| Registration and login | `AuthRepository` creates/merges `users/{uid}` without `workspaceId`. Login may create a missing profile with a merge write; registration’s duplicate employee-ID lookup failure does not stop registration. The proposed Rules deny user creation, so the existing flows need an approved enrollment/workspace migration first. |
| Profile updates | `UserRepository` uses partial `update`, so it does not overwrite unknown migration fields. It updates `department`, which the proposed self-update allowlist does not permit. HR and department managers also cannot directly read raw user docs under the hardened proposal; a sanitized backend projection is a prerequisite. |
| Face registration | `FaceVerificationActivity` uses `set(..., merge)`, which preserves existing unknown fields, but writes face-registration fields not allowed by the proposed profile update rule. Face-verification logs are new full-document writes without workspace fields; the proposal denies their creation. |
| Attendance | Check-in creates a new full document without `workspaceId`. Check-out uses `.set()` on the existing record from the legacy model, which can erase a backfilled `workspaceId` and correction metadata. Attendance history and today queries filter by `uid`/`date` but do not constrain `workspaceId`. Proposed Rules deny attendance client writes. |
| Leave | Submission creates a legacy-shaped new document without `workspaceId` or stable `departmentId`; history and overlap queries omit workspace filters. Client approval/rejection is direct; approval and cancellation use `transaction.set()` on balances, which can erase added migration fields. Proposed Rules deny client approval and balance writes. |
| Leave balances | Missing-balance initialization writes a new legacy record without workspace. Approval and cancellation overwrite an existing balance with the legacy model. The backend requires a verified workspace-scoped balance and will reject unmigrated records. |
| Field work | Session and assignment creation use full `.set()` writes without workspace fields. `user_locations/{uid}` is repeatedly full-set by start/location updates and can erase migration metadata. End-session and route updates are partial but span multiple non-transactional writes, so failures can leave assignment/session/location state inconsistent. Proposed Rules deny these client writes. |
| Workplaces / geofence | `saveWorkplace()` full-sets an existing workplace and could erase workspace or other migration fields. Geofence events are newly full-set without workspace. Workplace and field-work queries are not workspace-filtered. Proposed Rules deny writes. |
| Settings | Android reads `shift_config` and `office_location`; the proposal permits employee reads only when documents have `workspaceId == nexora_main`. Existing Android settings records/models do not establish that field. |

Authentication profile merge writes and face-registration merge writes are not destructive to existing unknown fields; they still fail to add trusted workspace ownership. New-record `.set()` writes are not overwrites, but create documents without the required workspace metadata.

## Remaining risks and Phase 4 decision

- The local Android Rules source still contains legacy project-wide Admin authorization based on `users.role == "admin"` and authenticated users can read settings. Its deployed status is unknown. A restrictive Rules addition would not neutralize additive existing grants.
- Android owners have broad update permissions on attendance/field-work and leave-cancellation paths in the source Rules; all field-level and state-transition behavior must be verified before any replacement policy is approved.
- The proposed Rules deny or fail to support existing Android registration, face updates, check-in/check-out, leave approval/balances, field-work, and unscoped queries until client/backend migration is complete.
- HR and department managers lack a sanitized employee directory/read endpoint after raw user-document access was restricted to protect face vectors.
- The fixed workspace registry, department mapping, and new leave document shape are not yet present in legacy Android models; their create/read flows remain blocked by design until migration.
- App Check, callable authentication context, all callable endpoints, transaction retries, Rules enforcement, and Android compatibility remain unverified in a running emulator.
- Node 24 was used locally while Functions target Node 22; a Node 22 runtime test was not performed.
- No ownership inventory, stable Android department-ID mapping, or approved migration exists.

**Phase 4 is not ready.** Keep business collection integration and deployment blocked until a Java-enabled environment runs the Functions and Rules emulator suites, callable/App Check tests are added and pass, a sanitized employee directory endpoint is available, Android-shaped fixtures and client flows pass compatibility tests, the legacy Rules cutover and data migration are approved, and all proposed Rules pass validation. No Functions, Rules, or Android changes were deployed; no Android source, production Rules, or production records were modified.
