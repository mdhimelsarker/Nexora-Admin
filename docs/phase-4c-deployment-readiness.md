# NEXORA Admin — Phase 4C: Cloud Functions Deployment Readiness

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel` (Project Number `553910238831`)  
**Approved Workspace:** `nexora_main`  
**Phase Status:** Readiness verification and documentation complete. **Zero Cloud Functions, zero Firestore Rules, and zero production data changes were deployed or modified.**

---

## 1. Cloud Functions Readiness Verification

### 1.1 Build, Exports, Runtime & Dependencies
- **TypeScript Compilation (`functions/tsconfig.json`):** `target: ES2022`, `module: NodeNext`, `moduleResolution: NodeNext`, `strict: true`. `npm run build --prefix functions` compiles cleanly to `functions/lib/` (`index.js`, `operations.js`, `authorization.js`, `sanitizers.js`, `types.js`, `provision-super-admin.js`).
- **Runtime & Firebase Config (`firebase.json`, `functions/package.json`):**
  - `firebase.json`: `"source": "functions"`, `"codebase": "default"`, `"runtime": "nodejs22"`.
  - `functions/package.json`: `"type": "module"`, `"main": "lib/index.js"`, `"engines": { "node": "22" }`.
  - **Deployment config fix applied locally:** Removed `"lib"` from `firebase.json` `functions[0].ignore` (leaving `node_modules`, `.git`, `firebase-debug.log`, `firebase-debug.*.log`, `.env*`) so compiled `functions/lib/*.js` artifacts are included in the deployment bundle after running `npm run build --prefix functions`.
- **Dependencies (`functions/package.json`):**
  - `firebase-admin`: `^14.6.0`
  - `firebase-functions`: `^7.4.0`
  - `@types/node`: `^22.20.8`, `typescript`: `^7.0.2`
- **Region Configuration:**
  - `functions/src/index.ts` defines `callableOptions = { enforceAppCheck: true }` with no region override, so all v2 `onCall` functions default to **`us-central1`**.
  - `src/auth/firebaseClient.ts` initializes `getFunctions(app)` with no region override, which also defaults to **`us-central1`**. Backend and Web client regions match.

### 1.2 Exported Callables & Security Enforcement (`functions/src/index.ts`)
All 11 exported v2 `onCall` handlers enforce `{ enforceAppCheck: true }`, extract `actorUid` strictly from `request.auth?.uid`, and execute inside a Firestore transaction guarded by `authorize(transaction, db, actorUid, permission, allowedRoles)`:

| Exported Callable | Frontend Consumer (`src/data/repositories/firebase.ts`) | Required Permission | Allowed Roles | Sanitization / Scope |
|---|---|---|---|---|
| `listEmployees` | `firebaseReadRepository.listEmployees` | `employees.read` | `super_admin`, `hr_admin`, `department_manager` | `.select(...)` + `sanitizeEmployee`; excludes `faceFeatureVector`, `faceImageUrl`, `profileImageUrl`, credentials; `department_manager` restricted to active `departmentId` in `departmentIds` (5-key projection) |
| `listAttendance` | `firebaseReadRepository.listAttendance` | `attendance.read` | `super_admin`, `hr_admin`, `attendance_admin`, `department_manager` | `sanitizeAttendance`; normalizes `Half-Day`, `late`/`isLate`; `department_manager` restricted to active `departmentId` in `departmentIds` |
| `listLeaves` | `firebaseReadRepository.listLeaves` | `leaves.read` | `super_admin`, `hr_admin`, `department_manager` | `sanitizeLeave`; omits raw `supportingDocumentRef`; `department_manager` restricted to active `departmentId` in `departmentIds` |
| `listLeaveBalances` | `firebaseReadRepository.listLeaveBalances` | `leave_balances.read` | `super_admin`, `hr_admin` | `sanitizeLeaveBalance`; verifies `uid === docId` |
| `listFieldWork` | `firebaseReadRepository.listFieldWork` | `field_work.read` | `super_admin`, `attendance_admin` | `sanitizeFieldWork`; validates finite `routeCoordinates` |
| `getDashboardStats` | `firebaseReadRepository.getDashboardStats` | `dashboard.read` | All 4 supported roles | Role-scoped summary (`leaves` withheld from `attendance_admin`; `fieldWork` withheld from `hr_admin` and `department_manager`; manager scoped to `departmentIds`) |
| `listAdmins` | Not wired (read-only phase) | `admin_memberships.read` | `super_admin` | Lists `nexora_main` memberships |
| `provisionAdmin` | Not wired (out-of-band / future) | `admin_memberships.provision` | `super_admin` | Non-`super_admin` provisioning + audit |
| `updateAdmin` | Not wired | `admin_memberships.*.manage` | `super_admin` | Status/role/scope updates + audit |
| `correctAttendanceRecord` | Not wired (read-only phase) | `attendance.correct` | `super_admin`, `attendance_admin` | Transactional correction + audit |
| `decideLeaveRequest` | Not wired (read-only phase) | `leaves.review` / scoped | `super_admin`, `hr_admin`, `department_manager` | Transactional decision + balance + audit |

Every operation validates:
1. Authenticated caller (`request.auth?.uid`).
2. `admin_memberships/{uid}` exists, `doc.id === data.uid === authUid`, `workspaceId === 'nexora_main'`, `status === 'active'`, supported role in `ADMIN_ROLES`, and valid non-empty `departmentIds` for `department_manager`.
3. `workspaces/nexora_main` exists, `workspaceId === 'nexora_main'`, and `status === 'active'`.
4. Any foreign business record with `workspaceId !== undefined && workspaceId !== 'nexora_main'` is rejected.

---

## 2. Billing & Google Cloud API Enablement Requirements

> **Approval Required:** Billing and Google Cloud APIs were **not** modified in this phase.

### 2.1 Firebase Billing Plan
- **Blaze (Pay-as-you-go) plan is required** to deploy Cloud Functions v2 (`nodejs22`) on `attendflow-himel`. Spark plan projects cannot deploy Cloud Functions v2 because Cloud Build, Artifact Registry, and Cloud Run require an active Cloud Billing account.

### 2.2 Required Google Cloud APIs
Before deploying functions to `attendflow-himel`, the project owner must enable:
1. `cloudfunctions.googleapis.com` — Cloud Functions API (currently confirmed disabled: `HTTP 403 SERVICE_DISABLED`)
2. `run.googleapis.com` — Cloud Run Admin API (execution platform for Functions v2)
3. `cloudbuild.googleapis.com` — Cloud Build API (builds function artifacts)
4. `artifactregistry.googleapis.com` — Artifact Registry API (stores container images)
5. `eventarc.googleapis.com` — Eventarc API (required by Firebase Functions v2 CLI)
6. `firebaseappcheck.googleapis.com` — Firebase App Check API (required for App Check token verification)

---

## 3. Firebase App Check Setup (Web)

### 3.1 Current Client Implementation
In [src/auth/firebaseClient.ts](../src/auth/firebaseClient.ts):
- Initializes `ReCaptchaV3Provider` when `VITE_FIREBASE_APPCHECK_SITE_KEY` is set, with `isTokenAutoRefreshEnabled: true`.
- In development builds (`import.meta.env.DEV`) only, if `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` is set (`"true"` or a registered debug UUID), sets `self.FIREBASE_APPCHECK_DEBUG_TOKEN` prior to `initializeAppCheck(...)`. Production bundles compile `import.meta.env.DEV` to `false`.
- `enforceAppCheck: true` remains enabled on all 11 backend callables and must **never** be disabled.

### 3.2 Console & Domain Setup Checklist
1. **Google reCAPTCHA Admin Console:**
   - Create a **reCAPTCHA v3** key pair.
   - Add authorized domains:
     - Production Vercel domain (e.g. `<your-project>.vercel.app` and any custom domain)
     - `attendflow-himel.firebaseapp.com` (if applicable)
     - `localhost` / `127.0.0.1` (only if testing reCAPTCHA locally)
   - Copy the **public Site Key** (`VITE_FIREBASE_APPCHECK_SITE_KEY`) and keep the **Secret Key** private for Firebase Console only.
2. **Firebase Console -> Authentication -> Settings -> Authorized domains:**
   - Verify the production Vercel domain (and custom domain if any) is listed alongside `localhost` and `attendflow-himel.firebaseapp.com`.
3. **Firebase Console -> App Check:**
   - Enable App Check API (`firebaseappcheck.googleapis.com`).
   - Register Web app **NEXORA Admin** (`1:553910238831:web:ad1cecf70dc6820554179a`) with **reCAPTCHA v3** using the reCAPTCHA Secret Key.
   - For local development without reCAPTCHA challenge rejections, generate or register a debug token under **App Check -> Apps -> Manage debug tokens** (or run `firebase appcheck:debugtokens:create` once App Check API is active).

### 3.3 Environment Variables
Configure in **Vercel Project Settings -> Environment Variables** (Production & Preview):
- `VITE_APP_MODE=firebase`
- `VITE_FIREBASE_API_KEY=<public web api key>`
- `VITE_FIREBASE_AUTH_DOMAIN=attendflow-himel.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID=attendflow-himel`
- `VITE_FIREBASE_STORAGE_BUCKET=attendflow-himel.firebasestorage.app`
- `VITE_FIREBASE_MESSAGING_SENDER_ID=553910238831`
- `VITE_FIREBASE_APP_ID=1:553910238831:web:ad1cecf70dc6820554179a`
- `VITE_FIREBASE_APPCHECK_SITE_KEY=<public reCAPTCHA v3 site key>`

Configure in local `.env.local` for local development (never commit `.env.local`):
- All variables above, plus optionally:
  - `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=true` (local dev only; register printed token in Firebase Console)
  - `VITE_FIREBASE_AUTH_EMULATOR_HOST`, `VITE_FIREBASE_FIRESTORE_EMULATOR_HOST`, `VITE_FIREBASE_FUNCTIONS_EMULATOR_HOST` when running local Emulators.
- **Never** place reCAPTCHA Secret Keys, service account credentials, or production debug tokens in `VITE_*` variables.

---

## 4. Function Deployment Commands (Execute Only After Approval & Prerequisites)

Do **not** run deployment until Blaze billing, Google Cloud APIs, and App Check Console registration are complete:

```powershell
# 1. Verify project and login
firebase use attendflow-himel
firebase projects:list

# 2. Run pre-deploy verification checks
npm run test:roles
npm run test:unit --prefix functions
npm run lint
npm run build

# 3. Compile Functions TypeScript output into functions/lib/
npm run build --prefix functions

# 4. Deploy ONLY Cloud Functions (do not deploy Firestore Rules without compatibility cutover)
firebase deploy --only functions --project attendflow-himel

# 5. Verify deployed functions
firebase functions:list --project attendflow-himel
```

---

## 5. Firestore Security Review & Compatibility-First Replacement Strategy

> **No Rules were deployed or modified.** None of the proposed Rules files have been executed in Firebase Emulator in this environment (Java is absent) and **none can be claimed secure without emulator verification**.

### 5.1 Live Deployed Rules Risk (`attendflow-himel`)
Live rules currently deployed in `attendflow-himel`:
```text
match /{document=**} {
  allow read, write: if request.auth != null;
}
```
- **Critical Risk:** Any signed-in Firebase user (including employees) can read, overwrite, or delete any document in `admin_memberships`, `workspaces`, `audit_logs`, `users` (including `faceFeatureVector`), `attendance`, `leaves`, `leave_balances`, `field_work`, `user_locations`, `geofence_events`, and `face_verification_logs`.

### 5.2 Broad Grants & Compatibility Gaps in Existing Proposed Rules Files
1. **[firestore.workspace-proposed.rules](../firestore.workspace-proposed.rules) (Phase 2.2 draft — Do NOT deploy):**
   - **Broad read risk (lines 271–273):** Grants `super_admin` and `hr_admin` direct `get, list` on `/users/{uid}`, exposing raw `faceFeatureVector` and private fields.
   - **Breaking incompatibilities:** Uses nested `/workspaces/{workspaceId}/...` paths and `users.status == 'active'`, which breaks all flat Android collections.
2. **[firestore.unified-proposed.rules](../firestore.unified-proposed.rules) (Phase 3.1/3.4 draft — Do NOT deploy as-is):**
   - **Security improvement:** Locks `/users/{uid}` `list: if false` and restricts `get` to self-only (`uid == request.auth.uid`), keeping directory reads server-side.
   - **Breaking Android incompatibilities:** Requires `workspaceId == 'nexora_main'` and `isActive == true` on `users` (live Android docs lack `workspaceId`, use `active` or omit it, and lack `departmentId`/`departments`); denies all client writes to `attendance`, `leave_balances`, `field_work`, `user_locations`, `geofence_events`, and `face_verification_logs`, which blocks current Android employee check-in/out, field tracking, geofencing, and face logging.
3. **[firestore.android-membership-proposed.rules](../firestore.android-membership-proposed.rules) (Phase 3.4 candidate — Do NOT deploy as-is):**
   - **Overly broad / risky clauses observed:**
     - `workspaces/{workspaceId}` line 131: `allow get: if signedIn() && workspaceId == 'nexora_main';` (allows any signed-in user, not only `activeAdmin()`, to read workspace metadata).
     - `admin_memberships/{uid}` line 139: `allow list: if hasRole(['super_admin']) && resource.data.workspaceId == 'nexora_main';` (broader than `unified-proposed`, which keeps `list: if false` and uses `listAdmins`).
     - `attendance` lines 194–202: `allow create` only checks `date is string`; `allow update` permits employees to modify `'status'`, `'isLate'`, `'isEarlyDeparture'`, `'totalWorkingHours'`, `'overtimeHours'` directly, and field names (`isLate`, `isEarlyDeparture`) mismatch live Android fields (`late`, `earlyDeparture`).
     - `field_work` lines 243–253: `allow create` lacks field allowlisting; `allow update` uses `endLatitude`/`endLongitude`/`route` while live Android docs use `endLat`/`endLng`/`routeCoordinates`.
     - `field_work_assignments`, `departments`, `workplaces`, `settings` (lines 265–299): allow direct client `create, update, delete` without field/audit validation.
     - Missing collection matches for `user_locations`, `geofence_events`, `face_verification_logs`, and `attendance_corrections` (default-deny would break Android writes).

### 5.3 Compatibility-First Replacement Strategy
1. **Immediate Hardening Bridge (before public launch, preserving Android):**
   - Lock `workspaces/{workspaceId}` and `admin_memberships/{uid}` client writes (`allow create, update, delete: if false`) and restrict `admin_memberships/{uid}` reads to `uid == request.auth.uid` so employees cannot forge memberships or read other admins.
   - Lock `audit_logs/{auditId}` to backend-only writes (`allow create, update, delete: if false`) and `super_admin` reads.
   - Restrict `users/{uid}` `allow list: if false` and restrict `users/{uid}` `allow get` to `uid == request.auth.uid` (keeping Admin directory reads on `listEmployees` so `faceFeatureVector` is never exposed to browsers). Keep Android self-update field allowlist protecting `role`, `uid`, `employeeId`, `isFaceApproved`/`faceApproved`, `active`/`isActive`, `workspaceId`.
   - Maintain Android employee self-access (`uid == request.auth.uid`) on `attendance`, `leaves`, `field_work`, `user_locations`, `geofence_events`, `face_verification_logs` during the transition window without breaking Android writes, while disallowing employee edits to `approverId`, `status: 'Approved'`, or `leave_balances` (once Android leave decisions/balances are server-backed).
2. **Android Compatibility Release:** Update Android models/writers to preserve `workspaceId`, normalize `late`/`earlyDeparture` and `active`/`isActive`, replace full `.set()` attendance check-out with field-scoped `.update()`, and route leave decisions/balances through trusted backend callables.
3. **Owner-Reviewed Backfill:** Apply `workspaceId: 'nexora_main'`, verified `departmentId`, and `departments`/`workplaces` documents in staging first from an authoritative roster; never auto-assign unknown records.
4. **Full Emulator Verification Before Cutover:** Install Java 17+ / JRE and pass `npm run test:rules-emulator`, `npm run test:android-rules-emulator`, and `npm run test:backend-emulator` before replacing live Firestore Rules.

---

## 6. Test Execution Summary (Phase 4C)

| Command | Result | Scope / Notes |
|---|---|---|
| `npm run test:roles` | **PASS (7/7)** | Verified all 13 routes + `/admin-management`, 4 roles, and permission matrix |
| `npm run test:unit --prefix functions` | **PASS (5/5)** | Compiled `functions/` (`tsc -p tsconfig.json`) and ran [authorization.test.mjs](../functions/test/authorization.test.mjs) + [sanitizers-and-reads.test.mjs](../functions/test/sanitizers-and-reads.test.mjs) (uses in-memory Firestore mock for read-operation tests) |
| `npm run lint` | **PASS (0 warnings, 0 errors)** | `oxlint` across 76 files |
| `npm run build` | **PASS** | `tsc -b && vite build` produced `dist/` cleanly in 1.50s |
| `npm run test:emulator --prefix functions` | **SKIPPED (3/3)** | Skipped because `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` are not configured; `java` is not installed on PATH |

---

## 7. Exact Remaining Blockers

1. **Billing & Google Cloud APIs Disabled:** `attendflow-himel` requires Blaze billing and enablement of `cloudfunctions.googleapis.com` (currently HTTP 403 `SERVICE_DISABLED`), `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`, `eventarc.googleapis.com`, and `firebaseappcheck.googleapis.com`.
2. **Cloud Functions Not Deployed:** None of the 11 callables in `functions/src/index.ts` are deployed in production yet.
3. **App Check Web Provider & Vercel Env Not Configured:** reCAPTCHA v3 must be registered in Firebase Console for Web app `1:553910238831:web:ad1cecf70dc6820554179a`, Vercel domain authorized, and `VITE_FIREBASE_APPCHECK_SITE_KEY` set in Vercel / `.env.local`.
4. **Live Permissive Firestore Rules:** Production `attendflow-himel` still runs `allow read, write: if request.auth != null;` on `/{document=**}`.
5. **Emulator Verification Blocked Locally:** Java is not installed, so Rules and Functions Emulator test suites (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`) remain unexecuted.
6. **Legacy Android Schema & Ownership Gaps:** Existing Android records lack `workspaceId` and `departmentId`, and `departments`/`workplaces` collections do not exist yet, blocking `department_manager`-scoped reads on legacy data until migration.
