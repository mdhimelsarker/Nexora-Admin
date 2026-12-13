# Phase 3.2 trusted backend authorization

## Status and deployment boundary

This is a non-deployed Firebase Functions v2 foundation. It adds server-side authorization and trusted operation handlers, but does not connect the Web business repositories, change Android, deploy Functions or Firestore Rules, access the configured production project, provision a real account, or modify any database records. Firebase Admin SDK credentials are not stored in this repository.

The existing Android Firestore Rules and `firestore.unified-proposed.rules` are unchanged. The proposed Rules remain review-only. Admin SDK operations bypass Firestore Rules, so every callable below performs its own authorization checks.

## Backend architecture

- `functions/` is a separate Node.js 22 TypeScript package using Firebase Admin SDK and Firebase Functions v2.
- Callable endpoints enforce Firebase App Check and derive the actor UID only from verified callable authentication context. They do not accept role, permission, or actor UID from request data.
- Application Default Credentials are used by the deployed Functions runtime; no private key is shipped to the browser or checked into source.
- Each operation reloads `admin_memberships/{auth.uid}` and `workspaces/nexora_main` in a Firestore transaction. It requires the path UID, membership UID, active state, a supported role, fixed workspace ID, and an existing active workspace registry.
- Department managers must have a non-empty, unique trusted `departmentIds` list. Provisioning/scope changes verify every ID exists as an active `departments/{departmentId}` record in `nexora_main`; manager leave decisions additionally match the employee's workspace and department.
- Membership changes, attendance corrections, leave decisions, balance changes, and their audit records are committed atomically. Audit entries use server timestamps and cannot be written through any callable exposed by this package.

The centralized server-side action matrix is in `functions/src/types.ts`. It intentionally limits the implemented privileged actions:

| Action | Server authorization |
|---|---|
| Read Admin directory | `super_admin` |
| Provision an existing Admin identity | `super_admin`; verified existing Auth account; only non-`super_admin` roles |
| Change membership status, role, or department scope | `super_admin`; a target `super_admin` is locked to out-of-band provisioning |
| Correct attendance | `super_admin` or `attendance_admin`; reason and verified employee/workspace ownership required |
| Approve/reject leave | `super_admin` or `hr_admin`; `department_manager` only when the employee's stable department ID is in the manager's trusted scope |
| Change workspace registry / create a first `super_admin` | Not callable; owner-operated trusted provisioning only |

Leave approval updates the leave and its existing workspace-verified balance in one transaction. Sick, casual, and annual balances are supported. Other leave types fail closed until their balance policy is explicitly implemented. Rejecting a leave does not change a balance.

## Functions created

| Callable | Purpose |
|---|---|
| `listAdmins` | Returns a workspace-filtered Admin directory to `super_admin`. |
| `provisionAdmin` | Creates a membership for an existing verified Auth user. Does not create Auth users or grant `super_admin`. |
| `updateAdmin` | Changes status, a supported non-Super-Admin role, or trusted department scope. Requires a reason. |
| `correctAttendanceRecord` | Applies an allowlisted attendance correction with reason and immutable before/after audit data. |
| `decideLeaveRequest` | Approves/rejects a pending request and transactionally updates a verified balance when approval consumes one. |

The Web Admin does not call these endpoints yet; the Admin directory therefore remains unconnected. The first Super Admin and workspace registry must be provisioned by an authorized operator through a separate trusted procedure. Callable provisioning cannot create a bootstrap or elevate anyone to Super Admin.

## Audit record shape

Trusted operations append `audit_logs/{generatedId}` in the same transaction as the protected mutation:

```text
actorUid, action, entityType, entityId,
previousState, newState, reason, timestamp
```

`timestamp` is a Firestore server timestamp. The public callable surface has no audit write method. This is source-level behavior only: no production audit persistence is claimed before deployment and Rules verification.

## Android compatibility findings and blockers

The repository audit found flat legacy collections and Android models without `workspaceId`. This backend therefore requires migrated records and deliberately rejects legacy/incompletely linked targets rather than assigning ownership by assumption.

| Android flow | Compatibility requirement before enabling backend/strict Rules |
|---|---|
| Authentication / employee profiles | Existing registration and profile code remains unchanged. User records must be verified to have `uid == document ID`, active state, and trusted `workspaceId`; some legacy creation paths omit the stored UID. Registration must not self-assign workspace ownership. |
| Attendance check-in/history | Android uses generated attendance IDs, `uid`, `date`, status, and timestamp fields. Records need verified workspace and employee ownership before a correction can run. |
| Attendance check-out | `AttendanceRepository.checkOut()` serializes the whole legacy model with `.set()`. The model has no `workspaceId` or correction metadata, so a later check-out can erase those fields. Update Android to preserve trusted workspace metadata and use a safe partial update before any workspace backfill/cutover. |
| Attendance correction | The existing Android path submits a correction request directly to `attendance_corrections`; it does not call this new trusted correction endpoint. Migrate the authorized correction workflow to the callable and preserve request/audit linkage. |
| Leave submissions/history | Android reads/writes flat `leaves` using `uid`, legacy string dates and millisecond timestamps. A compatible client must preserve `workspaceId`; the current leave model has no stable `departmentId`, which blocks department-scoped manager decisions. |
| Leave approval/rejection | Android currently updates leaves directly, and approval adjusts `leave_balances/{uid}` in a client transaction. Replace privileged decisions with `decideLeaveRequest`; retain employee submission/history compatibility and verify every leave/balance workspace link first. |
| Leave balances | Android may create a default balance client-side. The backend intentionally requires an existing balance with matching UID and `workspaceId`; trusted initialization and a compatible client migration are prerequisites. |
| Field work / profile face flows | Existing Android field-work operations coordinate multiple direct writes and models lack workspace ownership. No field-work callable is included in this phase; do not enable strict Rules or connect those collections until a separately reviewed migration. Face/profile flows are untouched. |

No Android source, business logic, or Firestore Rules were edited. Android build or runtime compatibility has not been tested. The Functions do not alter existing Android flows while undeployed, but the eventual unified Rules cutover would break legacy operations until the client/backend migration and compatibility tests are complete.

## Tests and verification

### Executed

| Command | Result |
|---|---|
| `npm run test:unit --prefix functions` | PASS: TypeScript build plus 3 authorization tests. |
| `npm run test:emulator --prefix functions` | NOT EXECUTED: the Auth/Firestore Emulator operation test was skipped because `FIRESTORE_EMULATOR_HOST` was not configured. |
| `npm run build` | PASS: Web Admin production build. |
| `npm run lint` | PASS. Build emitted the existing Vite chunk-size advisory for large bundles. |

The authorization unit tests cover matching/missing/inactive membership and workspace, supported/unsupported roles, permission separation, and department-scope validation. They do not prove Firestore Rules or Firebase callable behavior.
The installed Node runtime was 24.15.0; the Functions package targets Node 22. A local Node 22 runtime build was not available for verification.

### NOT EXECUTED

The Auth/Firestore Emulator operation test covers Admin provisioning boundaries, membership status updates, Super Admin escalation prevention, attendance role checks/correction, HR leave approval and balance atomicity, manager scope, and audit append behavior. It exercises the operation service directly with Admin SDK, so it does not verify the callable wrapper, App Check, or Firestore Rules. It was **NOT EXECUTED** because `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` were not configured. Java is unavailable, so Firebase Emulator Suite could not be started in this environment. No emulator, Android, deployed Rules, or production tests were run.

To run the integration test in a Java-enabled development environment:

1. Start Auth and Firestore emulators using the local project configuration.
2. Set `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST`.
3. Run `npm run test:emulator --prefix functions`.

The project has not been deployed. Do not treat compilation or pure unit tests as backend security verification.

## Provisioning and deployment prerequisites

1. Review and approve the complete unified Ruleset; never append a restrictive block to existing additive grants. Run the full Rules Emulator suite against Android-shaped fixtures and Web operations.
2. In a non-production Firebase project, create/verify `workspaces/nexora_main` via an authorized owner process. Confirm it is active and cannot be client-mutated.
3. Resolve ownership for existing employee, attendance, leave, balance, department, field-work, and other records from an authoritative source. Keep unknown-owner documents unassigned; preserve IDs and employee UID links.
4. Add stable department IDs and trusted `departmentIds`; the current Android department field is not a stable ID.
5. Release compatible Android models/repositories and test registration, face/profile, check-in/check-out, attendance history, leave submission/history/cancellation, and field-work under the candidate Rules before any Rules cutover.
6. Configure Firebase App Check for callable clients and verify the attestation path in emulator/staging. Callable enforcement is enabled by default in this implementation.
7. Review callable IAM, runtime region, billing/quota, logging/alerting, backup/rollback, and Functions deployment permissions.
8. Provision the first Super Admin out of band using an authorized operator identity with MFA and least-privilege IAM/Application Default Credentials. Never place service-account keys in the repository or frontend environment.
9. Connect the Web UI only after endpoint integration, Emulator tests, Android compatibility sign-off, and security-owner approval.

## Remaining risks

- Existing Android Rules still contain broad legacy Admin permissions; deployed Rules are unknown and unchanged.
- Proposed workspace Rules have not passed Emulator tests and are not deployed.
- There is no verified legacy workspace/department ownership map or production data inventory.
- Android clients can still write legacy schemas and can erase newly added fields through full-document `.set()`.
- There are no callable endpoints for employee enrollment, field-work orchestration, leave submission/cancellation, biometric data, workplace/settings mutation, or report reads.
- Web UI and Admin Management do not yet invoke these callables.
- App Check configuration and actual Auth/App Check callable execution remain unverified.
- Emulator and Android tests are unavailable/not executed; production database, production Rules, and real Admin identities were not accessed.

**Decision: continue to block business collection integration, Rules deployment, and production provisioning.**
