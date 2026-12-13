# NEXORA Admin — Phase 4F: Firebase Emulator Verification Report

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Approved Workspace:** `nexora_main`  
**Preservation Status:** **Zero Firestore Rules deployed, zero Cloud Functions deployed, zero production records modified, zero billing/API changes, and zero Android files modified.**

---

## 1. Environment Verification

| Check | Result | Observed Details |
|---|---|---|
| `java -version` | **MISSING** | `The term 'java' is not recognized...` (checked both sandbox and host PATH; no JDK/JRE found under `C:\Program Files\Java`, `Eclipse Adoptium`, `Microsoft`, or `Android Studio\jbr`) |
| `JAVA_HOME` | **UNSET** | Empty (`JAVA_HOME=`) |
| `firebase --version` | **AVAILABLE** | `15.39.0` (authenticated as `mdhimelsarker290473@gmail.com`) |
| Emulator configs | **READY** | [firebase.json](../firebase.json) (`auth: 9099`, `functions: 5001`, `firestore: 8080`), [firebase.rules-emulator.json](../firebase.rules-emulator.json) (`firestore.unified-proposed.rules`), [firebase.android-rules-emulator.json](../firebase.android-rules-emulator.json) (`firestore.android-membership-proposed.rules`) |
| Ports `8080`, `9099`, `5001` | **AVAILABLE** | No active TCP listener on `8080`, `9099`, or `5001` |
| System modification | **NOT DONE** | Java was not installed without user approval |

---

## 2. Test Execution & Actual Outputs

### 2.1 Emulator Suites (BLOCKED — Java Missing)

All three `firebase emulators:exec` commands failed immediately during emulator startup before any test file could run:

```text
> nexora-admin@0.0.0 test:rules-emulator
> firebase emulators:exec --config firebase.rules-emulator.json --project demo-nexora-rules --only auth,firestore "node --test functions/test/firestore-rules.emulator.test.mjs"

i  emulators: Shutting down emulators.
Error: Could not spawn `java -version`. Please make sure Java is installed and on your system PATH.
```

```text
> nexora-admin@0.0.0 test:android-rules-emulator
> firebase emulators:exec --config firebase.android-rules-emulator.json --project demo-nexora-android-rules --only auth,firestore "node --test functions/test/android-rules.emulator.test.mjs"

i  emulators: Shutting down emulators.
Error: Could not spawn `java -version`. Please make sure Java is installed and on your system PATH.
```

```text
> nexora-admin@0.0.0 test:backend-emulator
> firebase emulators:exec --config firebase.rules-emulator.json --project nexora-functions-test --only auth,firestore "npm run test:emulator --prefix functions"

i  emulators: Shutting down emulators.
Error: Could not spawn `java -version`. Please make sure Java is installed and on your system PATH.
```

Direct execution of `npm run test:emulator --prefix functions` without running emulators skipped all 3 emulator integration suites:

```text
﹣ callable handlers enforce directory and leave authorization with emulator data (1.3163ms) # Firestore emulator host is not configured
﹣ employee directory enforces roles, department scope, pagination, and projection (3.1446ms) # Firestore emulator host is not configured
﹣ trusted operations enforce role, workspace, and atomic audit boundaries (1.4325ms) # Auth and Firestore emulator hosts are not configured
ℹ tests 3 | pass 0 | fail 0 | skipped 3
```

### 2.2 Unit, Role, Lint, and Build Suites (EXECUTED & PASSED)

**`npm run test:roles` (7/7 PASS):**
```text
✔ all 13 existing Admin routes remain and Admin Management is added separately (2.4854ms)
✔ only the four approved Admin roles are recognized (0.3946ms)
✔ every role has the expected route access and unauthorized routes are denied (0.5027ms)
✔ every role has the expected action permissions (0.4175ms)
✔ only Super Admin can access membership management and security controls (0.2376ms)
✔ department managers have only assigned-department permissions (0.1807ms)
✔ department-manager membership requires a non-empty trusted scope (0.2626ms)
ℹ tests 7 | pass 7 | fail 0 | skipped 0
```

**`npm run test:unit --prefix functions` (8/8 PASS):**
```text
✔ requires a matching active membership and actual active fixed workspace (1.2599ms)
✔ accepts only the four supported roles and gives no frontend role authority (0.9682ms)
✔ requires trusted non-empty and unique department scope (0.9662ms)
✔ dry-run migration analyzer never auto-assigns ownership and detects legacy schemas, duplicates, and orphans (9.312ms)
✔ sanitizers strip biometric vectors, private URLs, and credentials while supporting legacy AttendFlow records (4.1941ms)
✔ read-only backend operations enforce server authorization, scope, and sanitization (30.3082ms)
✔ membership, workspace, department scope, and input validation boundaries are enforced (13.4374ms)
✔ all 11 Cloud Function exports are v2 callables and strip private credential fields (508.5727ms)
ℹ tests 8 | pass 8 | fail 0 | skipped 0
```

**`npm run lint` (`oxlint`) & `npm run build` (`tsc -b && vite build`):**
- `oxlint`: `Found 0 warnings and 0 errors. Finished in 84ms on 79 files with 116 rules using 8 threads.`
- `vite build`: `✓ built in 1.38s` (produced `dist/`).

### 2.3 Consolidated Test Summary

| Category | Passed | Failed (Env Blocker) | Skipped | Claimed Runtime Emulator Security? |
|---|---:|---:|---:|---|
| Role & route matrix (`test:roles`) | 7 | 0 | 0 | N/A (client matrix) |
| Functions unit, sanitizer, auth, & dry-run (`test:unit`) | 8 | 0 | 0 | Uses in-memory Firestore mock |
| Web lint & production build | 2 | 0 | 0 | N/A |
| Emulator scripts (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`) | 0 | 3 (startup blocked: `java` missing) | 0 | **NO** |
| Functions emulator tests (`test:emulator` direct) | 0 | 0 | 3 | **NO** |

---

## 3. Android Legacy Field Compatibility & Proposed Rules Review

Because the Firestore Emulator could not start without Java, Rules behavior below is based on static inspection against the observed live `attendflow-himel` documents and unit-tested backend sanitizers — **not** runtime emulator execution:

| Legacy Field / Collection | Observed Live / Android Behavior | Backend Read Sanitizer (`functions/src/sanitizers.ts`) | `firestore.unified-proposed.rules` | `firestore.android-membership-proposed.rules` |
|---|---|---|---|---|
| `users.active` | 4 docs use `active: true`; 2 older docs omit both `active` & `isActive` | **Unit-verified compatible:** accepts `isActive` OR `active`, defaults `true` for legacy unscoped docs | **Incompatible:** `activeEmployee()` checks `isActive == true` | **Incompatible:** `activeEmployee()` checks `isActive == true` |
| `users.faceRegistered` / `faceApproved` | Mixed `faceRegistered` (old) vs `isFaceRegistered` (new) and `faceApproved` / `isFaceApproved` | **Unit-verified compatible:** normalizes `isFaceRegistered ?? faceRegistered`; strips `faceFeatureVector` & `faceImageUrl` | Raw `/users/{uid}` `list` denied (`false`); self `get`/`update` requires `workspaceId` | `create` checks `isFaceApproved == false`, while `User.kt` serializes `faceApproved` |
| `attendance.late`, `earlyDeparture` | Live docs & `Attendance.kt` write `late`, `earlyDeparture`, `Half-Day` | **Unit-verified compatible:** accepts `late ?? isLate`, `earlyDeparture ?? isEarlyDeparture`, normalizes `Half-Day` -> `Half-day` | **Breaks writes:** `allow create, update, delete: if false` | **Field mismatch & risk:** `allow update` lists `isLate`, `isEarlyDeparture`, and lets employee overwrite `status` |
| `field_work.startLat`, `endLat` | 4 newer docs write `startLat`/`endLat`/`routeCoordinates`; 1 older `Active` doc omits `startLat`/`endLat`/`startTimestamp`/`taskTitle` | **Unit-verified compatible:** falls back `taskTitle` -> `taskDescription` and derives `start`/`end` from `routeCoordinates` | **Breaks writes:** `allow create, update, delete: if false` | **Field mismatch:** `allow update` lists `endLatitude`, `endLongitude`, `route`, `updatedAt` instead of `endLat`, `endLng`, `routeCoordinates` |
| `user_locations.mock` | Live docs & `UserLocation.kt` write `mock: false` | Not exposed to Web Admin (disconnected) | **Breaks writes:** `allow create, update, delete: if false` | **No match (default deny)** |
| `leaves` | Live docs have `uid`, `employeeName`, `appliedTimestamp`, no `workspaceId`, no `departmentId`, no `employeeId` | **Unit-verified compatible:** enriches `employeeId`/`department`, converts attachments to `hasSupportingDocument` | **Breaks create/cancel:** requires `workspaceId`, `departmentId`, `employeeId`, `createdAt`/`updatedAt` | **Breaks create/approved-cancel:** same required fields + `Pending -> Cancelled` only |
| `leave_balances` | Keyed by `uid`, no `workspaceId` | **Unit-verified compatible** | **Breaks Android default creation & transactions:** `create, update, delete: if false` | **Breaks Android default creation & transactions:** `create, update, delete: if false` |
| `geofence_events`, `face_verification_logs` | 227 `geofence_events`, 16 `face_verification_logs`, no `workspaceId` | Not exposed to Web Admin (disconnected) | **Breaks writes:** `create, update, delete: if false` | **No match (default deny)** |

### Rules Security Assessment (Static Review — Emulator Unverified)
- **Biometric Privacy:** `firestore.unified-proposed.rules` and `firestore.android-membership-proposed.rules` both enforce `allow list: if false` on `users` and self-only `get`, keeping `faceFeatureVector` out of Web Admin clients.
- **Department Restrictions:** `department_manager` access requires an active `departments/{departmentId}` document and `workspaceId == 'nexora_main'`; legacy Android records without `departmentId` remain inaccessible to department managers.
- **Candidate Weaknesses Still Open:** `firestore.android-membership-proposed.rules` permits `signedIn()` `get` on `workspaces/nexora_main`, `super_admin` `list` on `admin_memberships`, and employee self-updates of `attendance.status`. Neither Rules candidate can be certified secure until Java 21 is installed and the emulator suites pass.

---

## 4. Live Migration Dry-Run Execution (`attendflow-himel`)

Executed [analyzeMigrationDryRun](../functions/src/migration-dry-run.ts) read-only across all 8 live `attendflow-himel` collections with `verifiedRoster: []` (`writesPerformed: 0`):

| Collection | Total Docs | Missing `workspaceId` | Legacy Schema Records | Invalid Refs | Duplicate IDs | Unknown Ownership (Unresolved) | Verified Ready for Backfill |
|---|---:|---:|---:|---:|---:|---:|---:|
| `users` | 6 | 6 | 6 | 0 | 0 | 6 | 0 |
| `attendance` | 5 | 5 | 5 | 0 | 0 | 5 | 0 |
| `leaves` | 2 | 2 | 2 | 0 | 0 | 2 | 0 |
| `leave_balances` | 3 | 3 | 0 | 0 | 0 | 3 | 0 |
| `field_work` | 5 | 5 | 5 | 0 | 0 | 5 | 0 |
| `user_locations` | 3 | 3 | 3 | 0 | 0 | 3 | 0 |
| `geofence_events` | 227 | 227 | 0 | 0 | 0 | 227 | 0 |
| `face_verification_logs` | 16 | 16 | 0 | 0 | 0 | 16 | 0 |
| **Total** | **267** | **267** | **21** | **0** | **0** | **267** | **0** |

**Key Finding:** All 267 live documents currently lack `workspaceId`, and all 267 remain `unknown_ownership_unresolved` because no owner-verified roster exists yet. Positively, there are **0 orphaned UID references** and **0 duplicate IDs** across the current dataset.

---

## 5. Final Deployment Recommendation

### **NO-GO for production deployment (Rules cutover, Cloud Functions rollout, or data backfill)**

**Required prerequisites before switching to GO:**
1. **Install Java 21 JDK** (with user approval) and execute `npm run test:rules-emulator`, `npm run test:android-rules-emulator`, and `npm run test:backend-emulator` until all emulator assertions pass.
2. **Fix Rules compatibility gaps** (reconcile `active`/`isActive`, `late`/`isLate`, `earlyDeparture`/`isEarlyDeparture`, `endLat`/`endLng`/`routeCoordinates`, `mock`/`isMock`, and remove employee `attendance.status` self-update).
3. **Enable Blaze billing, GCP APIs, and Web App Check (reCAPTCHA v3)** on `attendflow-himel` prior to deploying Cloud Functions.
4. **Provide an owner-verified roster** to `npm run dry-run:migration --prefix functions` and release compatible Android updates before enforcing `workspaceId`-required Rules.
