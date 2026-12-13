# NEXORA Admin — Phase 4D: Firebase Emulator & Security Test Report

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Workspace:** `nexora_main`  
**Scope:** Local emulator environment audit, role/membership/workspace security tests, data sanitization tests, Android schema compatibility analysis, and verification reporting. **Zero production data, Rules, Cloud Functions, billing, APIs, or Android files were modified or deployed.**

---

## 1. Environment Readiness

| Component | Status | Observed Details |
|---|---|---|
| Node.js | **Available** | `v24.15.0` |
| Firebase CLI | **Available** | `15.39.0` (authenticated as `mdhimelsarker290473@gmail.com`) |
| Java (JRE / JDK) | **MISSING** | `java` not on `PATH`; `JAVA_HOME` unset; no `java.exe` found under `C:\Program Files\Java`, `Eclipse Adoptium`, `Microsoft`, or `Android Studio\jbr` |
| Emulator Configs | **Present** | [firebase.json](../firebase.json) (`auth: 9099`, `functions: 5001`, `firestore: 8080`), [firebase.rules-emulator.json](../firebase.rules-emulator.json) (`firestore.unified-proposed.rules`), [firebase.android-rules-emulator.json](../firebase.android-rules-emulator.json) (`firestore.android-membership-proposed.rules`) |
| Emulator Execution | **Blocked** | Firebase Firestore Emulator requires Java 17+ / 21+ to start; system configuration was not altered without approval |

### Exact Java Installation & Emulator Execution Steps (Windows)
After approving system installation on the local Windows machine:
```powershell
# 1. Install Eclipse Temurin JDK 21 LTS (requires user approval)
winget install --id EclipseAdoptium.Temurin.21.JDK -e

# 2. Restart terminal and verify Java is available
java -version

# 3. Execute all Firebase Emulator test suites locally (no production changes)
npm run test:rules-emulator
npm run test:android-rules-emulator
npm run test:backend-emulator
```

---

## 2. Tests Executed, Passed, Failed, and Skipped

| Suite / Check | Executed? | Passed | Failed | Skipped | Notes |
|---|---|---|---|---|---|
| `npm run test:roles` | Yes | 7 | 0 | 0 | Verifies all 13 routes + `/admin-management`, 4 roles, permission matrix, and `department_manager` scope validation |
| `npm run test:unit --prefix functions` ([authorization.test.mjs](../functions/test/authorization.test.mjs), [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs)) | Yes | 7 | 0 | 0 | Verifies membership/workspace/role auth, sanitizers, in-memory Firestore read operations, and all 11 `gcfv2` callable exports |
| `npm run lint` (`oxlint`) | Yes | Pass | 0 | 0 | 0 warnings, 0 errors across 76 files |
| `npm run build` (`tsc -b && vite build`) | Yes | Pass | 0 | 0 | Production client bundle compiled cleanly |
| `node --check` on Rules emulator test files | Yes | Pass | 0 | 0 | Verified syntax of `firestore-rules.emulator.test.mjs` and `android-rules.emulator.test.mjs` |
| `npm run test:emulator --prefix functions` | Invoked | 0 | 0 | **3** | Skipped (`FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` unavailable because Java is missing) |
| `npm run test:rules-emulator` | **Not run** | 0 | 0 | Not run | Requires Java + Firestore/Auth Emulators |
| `npm run test:android-rules-emulator` | **Not run** | 0 | 0 | Not run | Requires Java + Firestore/Auth Emulators |
| `npm run test:backend-emulator` | **Not run** | 0 | 0 | Not run | Requires Java + Firestore/Auth Emulators |

**Honesty Notice:** Because Java is not installed, zero Firestore Rules runtime assertions and zero live Firestore Emulator / HTTP App Check transport assertions have executed. Unit tests in [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs) exercise real `functions/src/operations.ts` and `functions/src/sanitizers.ts` logic against an in-memory Firestore mock, not the Java Firestore Emulator.

---

## 3. Security Testing Coverage (Unit / Mock Firestore Verified)

Verified in [authorization.test.mjs](../functions/test/authorization.test.mjs) and [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs):
- **Four Roles:** `super_admin`, `hr_admin`, `attendance_admin`, `department_manager` tested across `listEmployeeDirectory`, `listAttendanceRecords`, `listLeaveRequests`, `listEmployeeLeaveBalances`, `listFieldWorkRecords`, `getDashboardSummary`, and `listAdminMemberships`:
  - `super_admin`: permitted across all read endpoints.
  - `hr_admin`: permitted on employees, attendance, leaves, leave balances, dashboard; denied on `field_work.read` and `admin_memberships.read`.
  - `attendance_admin`: permitted on attendance, field work, dashboard (with `pendingLeavesCount: null`); denied on `employees.read`, `leaves.read`, and `leave_balances.read`.
  - `department_manager`: restricted to verified `departmentIds` + active `departments/{id}` on employees (5-key minimal projection), attendance, leaves, dashboard; denied on `leave_balances.read` and `field_work.read`.
- **Boundary Denials Verified:**
  - Unauthenticated (`uid === undefined`) -> rejected (`/Authentication is required/`) across all 6 read operations.
  - Missing `admin_memberships/{uid}` -> rejected (`/Active membership/`).
  - Inactive membership (`status: 'disabled'`) -> rejected.
  - Legacy Android `users.role === 'admin'` without `admin_memberships` -> rejected.
  - Wrong workspace (`membership.workspaceId !== 'nexora_main'` or foreign record `workspaceId !== 'nexora_main'`) -> rejected.
  - Inactive or missing `workspaces/nexora_main` -> rejected even for `super_admin`.
  - Missing or empty `departmentIds` on `department_manager`, missing `departmentId` request param, or unauthorized `departmentId` -> rejected.
  - Invalid filters (`startDate > endDate`, malformed `YYYY-MM-DD`, unsupported keys, `pageSize > 100`) -> rejected.

---

## 4. Data Sanitization Verification

Verified in [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs) for both **legacy Android records** and **normalized workspace records**:
- Explicitly verified stripped / never exposed on `sanitizeEmployee` and `listEmployeeDirectory`:
  - `faceFeatureVector`
  - `faceImageUrl`
  - `profileImageUrl`
  - `password`, `passwordHash`
  - `token`, `fcmToken`, `refreshToken`, `idToken`
  - `secret`, `privateKey`
- Explicitly verified `sanitizeLeave` converts `supportingDocumentUrl`/`supportingDocumentRef` into boolean `hasSupportingDocument` without exposing private Storage paths.
- Explicitly verified `sanitizeFieldWork` extracts only finite `{ latitude, longitude }` pairs from `routeCoordinates`, stripping extraneous object properties.

---

## 5. Android Compatibility Findings (Across All 8 Collections)

Based on the live `attendflow-himel` schema audit ([firebase-integration-audit.md](./firebase-integration-audit.md)) and direct inspection of [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) and [firestore.android-membership-proposed.rules](../firestore.android-membership-proposed.rules):

| Collection | Live Android Schema Observed | `firestore.unified-proposed.rules` Compatibility | `firestore.android-membership-proposed.rules` Compatibility | Incompatible Writes / Field Mismatches |
|---|---|---|---|---|
| `users` | `uid`, `employeeId`, `name`, `email`, `phone`, `department` (string), `role: "employee"`, `active` (4 docs) / omitted (2 docs), `faceRegistered` / `isFaceRegistered`, `faceApproved` / `isFaceApproved`, `faceFeatureVector`, `faceImageUrl`, `profileImageUrl`, **no `workspaceId`**, **no `isActive`**, **no `departmentId`** | **Incompatible until migration:** `activeEmployee()` requires `isActive == true` & `workspaceId == 'nexora_main'`; `create: if false` blocks Android self-registration | **Incompatible until migration:** requires `workspaceId == 'nexora_main'` & `isActive == true`; `create` requires `isFaceApproved == false` (note newer live docs write `faceApproved` and/or `isFaceApproved`) | `active` vs `isActive`; `department` vs `departmentId`; missing `workspaceId`; `create` denied in unified |
| `attendance` | `attendanceId`, `uid`, `date`, `checkInTime`/`OutTime`, `checkInTimestamp`/`OutTimestamp`, `status: "Half-Day"`, `late`, `earlyDeparture`, `workplaceId`, `workplaceName`, `faceVerified`, GPS fields, **no `workspaceId`**, **no `departmentId`** | **Breaks Android check-in/out:** `allow create, update, delete: if false` | **Field mismatch & overly permissive update:** rule `allow update` lists `'isLate'`, `'isEarlyDeparture'` while live docs use `'late'`, `'earlyDeparture'`; rule also allows employee to overwrite `'status'` directly | Client check-in/out denied in unified; `late`/`earlyDeparture` mismatch in Android candidate; missing `workspaceId`/`departmentId` |
| `leaves` | `leaveId`, `uid`, `employeeName`, `leaveType`, `startDate`, `endDate`, `durationDays`, `reason`, `status`, `appliedAt`, `appliedTimestamp`, `approverId`, `approverName`, `decisionComments`, `decisionTimestamp`, `supportingDocumentRef/Url`, `cancellationRequested`, **no `workspaceId`**, **no `departmentId`** | **Breaks Android leave creation:** requires `workspaceId`, `createdAt == request.time`, `updatedAt == request.time`, `employeeId`, `departmentId` + active `departments/{id}` | **Same break on create:** requires `workspaceId`, `createdAt`, `updatedAt`, `employeeId`, `departmentId` + active `departments/{id}`; `update` allows Pending->Cancelled only with `updatedAt` | Live docs lack `workspaceId`, `departmentId`, `employeeId`, `createdAt`, `updatedAt` |
| `leave_balances` | Keyed by `uid`: `uid`, `annualTotal/Used`, `casualTotal/Used`, `sickTotal/Used`, **no `workspaceId`** | **Breaks Android balance writes:** `allow create, update, delete: if false`; reads require `workspaceId == 'nexora_main'` | **Breaks Android balance writes:** `allow create, update, delete: if false`; reads require `workspaceId == 'nexora_main'` | Android client transactions that create/mutate `leave_balances` will fail; missing `workspaceId` |
| `field_work` | 4 newer docs: `fieldWorkId`, `assignmentId`, `uid`, `employeeName`, `taskTitle`, `taskDescription`, `status`, `startTime`/`EndTime`, `startTimestamp`/`EndTimestamp`, `startLat/Lng`, `endLat/Lng`, `duration`, `routeCoordinates`. 1 older `Active` doc lacks `assignmentId`, `employeeName`, `taskTitle`, `startLat/Lng`, `startTimestamp`. **No `workspaceId`**, **no `departmentId`** | **Breaks Android field work:** `allow create, update, delete: if false` | **Field mismatch:** rule `allow update` lists `'endLatitude'`, `'endLongitude'`, `'route'`, `'updatedAt'`, while live Android docs write `'endLat'`, `'endLng'`, `'routeCoordinates'` (and no `updatedAt`) | `create`/`update` denied in unified; coordinate/route field name mismatch in Android candidate; missing `workspaceId`/`departmentId` |
| `user_locations` | Keyed by `uid`: `uid`, `employeeName`, `activeFieldWorkId`, `latitude`, `longitude`, `accuracy`, `speed`, `mock`, `provider`, `trackingStatus`, `timestamp`, **no `workspaceId`** | **Breaks Android tracking updates:** `allow create, update, delete: if false`; reads require `workspaceId` | **Breaks all access:** no match block -> default deny | Live location writes denied by both candidates; missing `workspaceId` |
| `geofence_events` | `eventId`, `uid`, `eventType`, `geofenceId`, `workplaceName`, `latitude`, `longitude`, `timestamp`, **no `workspaceId`** | **Breaks Android geofence logging:** `allow create, update, delete: if false`; reads require `workspaceId` | **Breaks all access:** no match block -> default deny | Event writes denied by both candidates; missing `workspaceId` |
| `face_verification_logs` | `logId`, `uid`, `mode`, `outcome`, `similarityScore`, `details`, `timestamp`, **no `workspaceId`** | **Breaks Android verification logging:** `allow create, update, delete: if false`; reads require `workspaceId` | **Breaks all access:** no match block -> default deny | Log writes denied by both candidates; missing `workspaceId` |

---

## 6. Cloud Functions & App Check Verification

- **Verified via [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs):** All 11 exported handlers (`listAdmins`, `listEmployees`, `listAttendance`, `listLeaves`, `listLeaveBalances`, `listFieldWork`, `getDashboardStats`, `provisionAdmin`, `updateAdmin`, `correctAttendanceRecord`, `decideLeaveRequest`) compile and export as `platform: 'gcfv2'` callable triggers.
- **Limitation:** Unit tests and `.run()` tests do not exercise Google Cloud Functions v2 HTTP transport or live App Check token verification; HTTP-level App Check enforcement can only be verified after deploying to a Blaze-enabled Firebase project with App Check configured (or via Emulator HTTP calls once Java + Functions Emulator run).

---

## 7. Security Findings Summary

1. **CRITICAL (Production):** Live deployed Firestore Rules on `attendflow-himel` currently permit `allow read, write: if request.auth != null;` on `/{document=**}`.
2. **HIGH (Candidate Rules):** `firestore.android-membership-proposed.rules` permits employees to overwrite `attendance.status`, `isLate`, and `isEarlyDeparture`, permits `super_admin` `admin_memberships` listing, and uses mismatched field names (`isLate`, `endLatitude`, `route`).
3. **MEDIUM (Unverified Runtime):** All 5 Emulator suites (`operations`, `directory`, `callables`, `firestore-rules`, `android-rules`) have not executed against live Firebase Emulator processes because Java is absent.

---

## 8. Exact Remaining Deployment Blockers

1. **Java Missing Locally:** Install JDK 17+/21+ (with user approval) and execute `npm run test:rules-emulator`, `npm run test:android-rules-emulator`, and `npm run test:backend-emulator`.
2. **Blaze Billing & GCP APIs Disabled:** Enable Blaze billing and `cloudfunctions.googleapis.com`, `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`, `eventarc.googleapis.com`, `firebaseappcheck.googleapis.com` on `attendflow-himel`.
3. **App Check Not Configured:** Register reCAPTCHA v3 for Web app `1:553910238831:web:ad1cecf70dc6820554179a`, authorize Vercel/localhost domains, and set `VITE_FIREBASE_APPCHECK_SITE_KEY`.
4. **Cloud Functions Not Deployed:** Deploy compiled functions (`functions/lib/`) after billing, APIs, and App Check are configured.
5. **Android & Rules Cutover Not Ready:** Align Android writers/models (`workspaceId`, `isActive`/`active`, `late`/`earlyDeparture`, `endLat`/`endLng`/`routeCoordinates`, `departmentId`) and complete owner-reviewed `workspaceId` / `departments` backfill before replacing live permissive Firestore Rules.
