# Phase 3.1 backend authorization readiness

**Decision: NO-GO for production business-data integration or Rules deployment.** This report is based on local source review only. The deployed Firebase Ruleset and production records were not queried. No Rules, database records, Android business logic, or credentials were changed.

**Phase 3.2 follow-up:** a separate, non-deployed Functions authorization foundation has since been implemented. Its operations, Android migration blockers, and test results are documented in [trusted-backend-authorization.md](./trusted-backend-authorization.md). This does not resolve the NO-GO decision: Emulator tests were not run and no production service was deployed.

## Current enforcement boundary

The four-role permission matrix in `src/auth/roles.ts`, Firebase route checks, and sidebar filtering are client-side controls. They improve navigation and prevent accidental UI actions, but they do not authorize Firestore reads or writes. The Web Admin currently has no business-data repositories. No trusted backend or deployed unified Rules currently applies the Web role matrix to business records.

The new [unified Rules draft](../firestore.unified-proposed.rules) is a separate, non-deployable proposal. The existing Android [firestore.rules](../../AttendFlow/firestore.rules) was not changed. Its current worktree already contains an uncommitted change relative to Git HEAD; preserve that change and do not treat either local source version as proof of the deployed policy.

## Before-and-after security report

| Area | Before review | After this phase |
|---|---|---|
| Android Admin authorization | Local Android Rules still grant global legacy Admin access; deployed Rules are unknown. | Existing Android Rules remain untouched. The new proposal requires an active `admin_memberships/{uid}` and active fixed workspace before Admin access, but this is not in force. |
| Web business authorization | Four-role checks protect Firebase-mode routes/sidebar only; business repositories are not connected. | Still no business backend or business repository. The new Rules proposal states the server-side policy but is not deployed or emulator-verified. |
| Membership provisioning | No trusted Admin provisioning endpoint is connected. | A least-privilege, out-of-repository credential workflow is documented; no credential or membership was created. |
| Android compatibility | Flat legacy records lack `workspaceId`; some direct client mutations cannot meet strict policy. | The candidate retains flat paths and names, but explicitly denies sensitive direct writes and requires schema/backend prerequisites. It must not be deployed until Android compatibility changes and tests are approved. |

This is a before/after **local design-source report**, not a production remediation. The Android global Admin grant and absence of backend authorization remain unresolved in the active runtime.

## Source findings

| Severity | Finding | Source evidence |
|---|---|---|
| High | Android Admin authorization is global: `users/{uid}.role == "admin"` plus active-profile validation grants Admin branches across matched root collections without workspace, supported-role, or department checks. | Android `firestore.rules`: `isAdmin()` and collection `allow` clauses. |
| Medium | Some owner updates do not constrain changed fields or preserve all identity/security fields. Attendance, leave, and field-work mutations can change fields beyond the intended operation. | Android `firestore.rules`: user, attendance, leave, and field-work update clauses. |
| Medium | Employee-ID duplicate lookup happens before Auth sign-in; registration proceeds when that lookup fails and accepts a client-supplied employee ID. | Android `AuthRepository.kt`: `checkEmployeeIdExists()` and `register()`. |
| Medium | Any authenticated user can read all settings documents. | Android `firestore.rules`: `/settings/{settingId}`. |
| High readiness blocker | Proposed Web authorization remains UI-only until a matching backend/Rules implementation is deployed. The older `firestore.workspace-proposed.rules` uses nested workspace paths and normalized data fields that do not match Android's flat root collections. | Web `src/auth/roles.ts`, `src/auth/FirebaseAdminApp.tsx`, `firestore.workspace-proposed.rules`, and `docs/unified-rules-proposal.md`. |

Firestore `allow` expressions are additive. Adding the Web proposal beside Android's existing rules would not revoke the existing broad Android Admin grants. A future release must replace the complete Ruleset in an approved cutover, not append a restrictive block.

## Backend authorization requirements

Every callable/HTTP backend handler and every Rules-protected operation must independently:

1. Require a verified Firebase Authentication identity; use `request.auth.uid` or the verified token UID as the actor.
2. Load `admin_memberships/{uid}` using trusted server code and require document ID, stored `uid`, and Auth UID to match.
3. Require an active membership, one of exactly `super_admin`, `hr_admin`, `attendance_admin`, or `department_manager`, and `workspaceId == "nexora_main"`.
4. Verify the actual `workspaces/nexora_main` registry exists and is active; a client-provided workspace string is not authorization.
5. Apply the server-side role/action matrix below. Do not copy route visibility checks as a substitute for this check.
6. Bind the target document and all related documents to `nexora_main`; for employee actions, also validate the employee/Auth UID relationship.
7. Enforce immutable identity, role, status, workspace, and ownership fields. Use allowlisted changed fields and valid state transitions.
8. Re-read authorization at operation time. Do not trust a role, status, department list, or workspace cached in browser state.
9. Run sensitive multi-document mutations transactionally and append an immutable audit record from trusted server code.
10. Deny unmatched paths and unauthorized operations. Never rely on a separate deny match to override an earlier `allow`.

### Role-to-operation requirements

| Role | Backend authorization |
|---|---|
| `super_admin` | Full authorized company access. May read the Admin directory and request membership-status changes through a trusted handler. System security changes and all membership/role provisioning remain trusted-process-only; no client or ordinary handler may grant `super_admin`. |
| `hr_admin` | Employee create/edit, attendance read, leave read/review/approve/reject, leave-balance read, and HR reports. No Admin directory/provisioning or system security settings. Leave/balance updates must be a backend transaction. |
| `attendance_admin` | Attendance monitoring and correction, field-work monitoring, live-location/geofence and attendance reports. A correction requires a reason, validates the employee/workspace, and produces an audit event. No Admin membership or system security changes. |
| `department_manager` | Employee, attendance, leave-review, department, and report access only for department IDs in a trusted, non-empty membership `departmentIds` list. Every target record must resolve to one of those IDs. Never accept scope from a request body or allow a user to write their own membership scope. No company-wide fallback. |

Rules cannot filter query results after retrieval. Manager queries must constrain the query to an authorized department field, and every result must match it. Android currently uses department names rather than stable department IDs; this mapping must be designed and verified before enabling manager business access.

Employees remain self-scoped by authenticated UID and active profile. They must not be able to change role, active state, employee link, workspace, department assignment, or approval/security fields. Face-registration/biometric writes require a separately reviewed transition policy; Rules cannot establish that a submitted face vector is authentic.

## Trusted provisioning procedure

No public Admin registration, client-side membership creation, role elevation, or client-side Super Admin assignment is allowed.

1. An authorized project owner approves the person's identity, verified Firebase Auth UID, role, status, and (for department managers) department IDs. Do not infer a role from Android `users.role == "admin"` and do not map every legacy Admin to `super_admin`.
2. Provision in a non-production Firebase project first. Verify the project ID and target workspace before running any tool.
3. Use a short-lived operator identity with MFA and least-privilege IAM through Application Default Credentials or service-account impersonation. If a service-account key is unavoidable, keep it outside the repository in a controlled secret store, restrict filesystem access, rotate it, and never place it in frontend variables, source files, commits, or build artifacts.
4. A trusted Admin SDK script/service verifies the Auth user exists, verifies or provisions `workspaces/nexora_main`, and writes `admin_memberships/{uid}` with matching UID, the fixed workspace ID, approved role/status, trusted `departmentIds`, and server timestamps. The client never invokes Admin SDK.
5. Provision the first `super_admin` out of band by the project owner. Keep its creation separate from any public or self-service flow. Record the approval and provisioning result in operator-controlled audit records/Cloud Audit Logs.
6. For later status changes, a trusted handler re-loads the acting membership, requires active `super_admin`, validates the target, records reason and before/after state, and atomically writes the status change plus audit event. Prevent disabling the acting/last active Super Admin. Role grants/changes remain out-of-band trusted provisioning.
7. Use a dry-run/report mode and explicit project guard in any script. No provisioning script was run as part of this phase, and no credentials were accessed or created.

## Android compatibility and migration constraints

Android currently uses flat root collections and legacy model fields. The Web nested proposal does not match those paths. Android models lack `workspaceId`; user documents may have a blank stored `uid` even where the Firestore document path is the Auth UID. Android attendance and leave operations use legacy field names and types, and some client writes use broad `.set()` operations that can remove newly added fields.

The Android employee login, attendance check-in/check-out/history, leave submission/history, field-work, and profile flows cannot be certified against a new workspace-required Ruleset until every relevant repository write/query is mapped and tested. A Rules cutover before compatible Android releases could deny these operations. The proposed draft therefore stays non-deployable. Preserve document IDs and employee UID links; do not backfill workspace ownership by guess. Unknown ownership remains unavailable pending owner verification.

The source Rules also include a local uncommitted diff; do not overwrite or reset it. No Android source or Rules files were changed in this phase.

## Test status

### Executed — Web client checks only

| Check | Result | What it proves |
|---|---|---|
| `npm run test:roles` | **PASS: 7 tests** | Client role/route/action matrix, unsupported roles, and department-scope validation. |
| `npm run build` | **PASS** | Web TypeScript and production bundle build. Not backend security verification. |
| `npm run lint` | **PASS** | Web lint. |

### NOT EXECUTED — backend/Rules behavior

| Test | Status |
|---|---|
| Super Admin authorized access and privilege boundary | NOT EXECUTED |
| HR employee/leave authorization | NOT EXECUTED |
| Attendance Admin correction with reason and audit | NOT EXECUTED |
| Department Manager assigned-department access | NOT EXECUTED |
| Cross-department denial and self-assignment prevention | NOT EXECUTED |
| Employee attempting Admin access | NOT EXECUTED |
| Inactive/missing membership and workspace denial | NOT EXECUTED |
| Unauthorized role/workspace modification | NOT EXECUTED |
| Unauthorized attendance correction/leave approval | NOT EXECUTED |
| Android employee and Admin integration suite | NOT EXECUTED |
| Firebase Emulator Rules suite | NOT EXECUTED |

Java is unavailable in the environment and there is no configured Web Emulator Rules harness. The executed TypeScript tests do not verify Firestore Rules, Admin SDK behavior, or Android compatibility. Do not describe the backend as security-verified.

## Production blockers

- The Android Rules still authorize global legacy Admin access; the deployed Ruleset has not been queried.
- No unified flat-path Ruleset has passed Emulator tests against the Android schema and Web role policy.
- No trusted provisioning service/script has been implemented or exercised in non-production.
- No verified membership/role/department-ID mapping exists for legacy Android Admins.
- No production ownership inventory or approved migration map exists; business records have no `workspaceId`.
- Android direct writes, biometric fields, attendance changes, leave approval/cancellation, and field-work transactions need compatible policies or trusted backend handlers.
- No backend authorization, audit persistence, or membership-status endpoint is connected.
- Emulator and Android tests are unavailable/not executed; Storage policy remains a separate review item.

**Phase 4 and business-data integration must remain blocked** until the blockers above are resolved, the complete replacement Ruleset passes emulator and Android compatibility tests, and an owner approves a no-guess migration/cutover plan.
