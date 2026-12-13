# NEXORA Admin — Phase 4G: Production Deployment Plan

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel` (Project Number `553910238831`)  
**Approved Workspace:** `nexora_main`  
**Web Hosting:** Vercel  
**Repository:** `mdhimelsarker/Nexora-Admin`  
**Execution Boundary:** **Preparation only. Zero Cloud Functions deployed, zero Firestore Rules deployed, zero production writes, zero billing/API changes, zero Android edits.**

---

## 1. Verified Readiness Summary

### 1.1 Automated Verification Baseline (Phase 4F.1)
All local unit, role, lint, build, and Firebase Emulator test suites pass on the current codebase:
- `npm run test:rules-emulator` ([firestore.unified-proposed.rules](../firestore.unified-proposed.rules)): **PASS (11/11)**
- `npm run test:android-rules-emulator` ([firestore.android-membership-proposed.rules](../firestore.android-membership-proposed.rules)): **PASS (5/5)**
- `npm run test:backend-emulator` (`operations`, `directory`, `callables`): **PASS (3/3)**
- `npm run test:roles`: **PASS (7/7)**
- `npm run test:unit --prefix functions`: **PASS (8/8)**
- `npm run lint` (`oxlint`): **PASS (0 warnings, 0 errors across 79 files)**
- `npm run build` (`tsc -b && vite build`): **PASS**

### 1.2 Cloud Functions Inspection ([functions/src/](../functions/src/index.ts), [firebase.json](../firebase.json))
- **Runtime & Packaging:** `firebase.json` configures `"source": "functions"`, `"codebase": "default"`, `"runtime": "nodejs22"`, and excludes `node_modules`, `.git`, `firebase-debug.log`, `firebase-debug.*.log`, `.env*` (keeping `lib/` included for deploy). `functions/package.json` uses `"type": "module"`, `"main": "lib/index.js"`, `firebase-admin ^14.6.0`, and `firebase-functions ^7.4.0`.
- **Region Alignment:** Both `functions/src/index.ts` (`onCall(callableOptions, ...)`) and `src/auth/firebaseClient.ts` (`getFunctions(app)`) use the default **`us-central1`** region.
- **Exports vs. Frontend Callables:**
  - All 6 frontend read callables in [src/data/repositories/firebase.ts](../src/data/repositories/firebase.ts) (`listEmployees`, `listAttendance`, `listLeaves`, `listLeaveBalances`, `listFieldWork`, `getDashboardStats`) match the backend exports in [functions/src/index.ts](../functions/src/index.ts) 1:1.
  - 5 privileged/write/admin callables (`listAdmins`, `provisionAdmin`, `updateAdmin`, `correctAttendanceRecord`, `decideLeaveRequest`) are also exported and tested, remaining intentionally unwired in the read-only Web UI.
- **Security Controls:**
  - Every callable enforces `callableOptions = { enforceAppCheck: true }`.
  - Every handler extracts `actorUid` strictly from `request.auth?.uid`.
  - Every operation runs `authorize(transaction, db, actorUid, permission, allowedRoles)` checking `admin_memberships/{uid}` (`doc.id === data.uid === authUid`, `workspaceId === 'nexora_main'`, `status === 'active'`, supported role, non-empty `departmentIds` for `department_manager`) and `workspaces/nexora_main` (`workspaceId === 'nexora_main'`, `status === 'active'`).
  - Read endpoints use `.select(...)` + [sanitizers.ts](../functions/src/sanitizers.ts) so `faceFeatureVector`, `faceImageUrl`, `profileImageUrl`, and credentials are never returned to browsers.
- **Preservation:** Demo Mode (`VITE_APP_MODE=demo`, `localStorage` key `nexora-workforce-demo-v1`), Firebase Authentication, existing repositories, and all 14 routes (13 workforce routes + `/admin-management`) remain intact.

---

## 2. Firebase App Check Setup (Vercel Web App + reCAPTCHA v3)

`enforceAppCheck: true` is active on all 11 Cloud Functions and **must not be disabled**.

### 2.1 Google reCAPTCHA v3 & Firebase Console Steps
1. **Create reCAPTCHA v3 Keys (Google reCAPTCHA Admin Console):**
   - Choose **reCAPTCHA v3**.
   - Add authorized domains:
     - Production Vercel domain (e.g. `<your-app>.vercel.app` and any custom domain)
     - Vercel preview domain pattern if testing preview deployments
     - `localhost` / `127.0.0.1` (only if testing reCAPTCHA locally instead of debug tokens)
   - Save the **Site Key** (public) and **Secret Key** (private).
2. **Register Web App in Firebase Console -> App Check:**
   - Enable `firebaseappcheck.googleapis.com`.
   - Select Web App **NEXORA Admin** (`1:553910238831:web:ad1cecf70dc6820554179a`).
   - Register **reCAPTCHA v3** using the Secret Key (kept solely inside Firebase Console — never in `.env`, Vercel `VITE_*` variables, or source code).
3. **Firebase Authentication -> Settings -> Authorized Domains:**
   - Ensure the production Vercel domain (and custom domain) is added alongside `attendflow-himel.firebaseapp.com` and `localhost`.

### 2.2 Vercel Environment Variables
Set in **Vercel Project Settings -> Environment Variables** (never commit secrets):
- `VITE_APP_MODE=firebase`
- `VITE_FIREBASE_API_KEY=<public web api key>`
- `VITE_FIREBASE_AUTH_DOMAIN=attendflow-himel.firebaseapp.com`
- `VITE_FIREBASE_PROJECT_ID=attendflow-himel`
- `VITE_FIREBASE_STORAGE_BUCKET=attendflow-himel.firebasestorage.app`
- `VITE_FIREBASE_MESSAGING_SENDER_ID=553910238831`
- `VITE_FIREBASE_APP_ID=1:553910238831:web:ad1cecf70dc6820554179a`
- `VITE_FIREBASE_APPCHECK_SITE_KEY=<public reCAPTCHA v3 site key>`

### 2.3 Local Development Debug-Token Procedure
- [src/auth/firebaseClient.ts](../src/auth/firebaseClient.ts) initializes `ReCaptchaV3Provider` when `VITE_FIREBASE_APPCHECK_SITE_KEY` is set, and only when `import.meta.env.DEV` is true checks `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` (`"true"` or a registered UUID) before `initializeAppCheck(...)`.
- In `.env.local` (git-ignored), set `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN=true`, run `npm run dev`, copy the debug token printed to the browser console, and register it under **Firebase Console -> App Check -> Apps -> Manage debug tokens**. Never set `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` in Vercel.

---

## 3. Billing & Google Cloud API Checklist (Approval Required)

> **No billing changes or API enablements were executed.** Explicit project-owner approval is required before changing billing or enabling APIs.

### 3.1 Billing Requirement
- **Firebase Blaze (Pay-as-you-go) plan is required** on `attendflow-himel` (`553910238831`) because Cloud Functions v2 runs on Cloud Run and requires Cloud Build + Artifact Registry.

### 3.2 Expected Cost Considerations (Before Approval)
- Firebase Blaze operates on usage-based billing with monthly free-tier allowances for Cloud Functions v2 / Cloud Run invocations, Cloud Build minutes, Firestore operations, and App Check verifications.
- **Primary hidden cost risk:** **Artifact Registry container images** generated on every Cloud Functions v2 deploy remain stored unless cleaned up, which can accrue minor monthly storage charges beyond the free storage allowance.
- **Recommended safeguards when enabling Blaze:**
  1. Set a low monthly **Google Cloud Billing budget & alert** (e.g., \$5 / \$10 alerts at 50%, 90%, 100%).
  2. Configure an **Artifact Registry cleanup policy** (or periodically prune old `gcf-artifacts` images) after deployments.
  3. Keep `maxInstances` bounded if traffic scales later.

### 3.3 Required Google Cloud APIs Checklist
- [ ] `cloudfunctions.googleapis.com` — Cloud Functions API (currently `HTTP 403 SERVICE_DISABLED`)
- [ ] `run.googleapis.com` — Cloud Run Admin API (Functions v2 runtime)
- [ ] `cloudbuild.googleapis.com` — Cloud Build API (container builds during deploy)
- [ ] `artifactregistry.googleapis.com` — Artifact Registry API (container storage)
- [ ] `eventarc.googleapis.com` — Eventarc API (required by Firebase CLI v2 deploy)
- [ ] `firebaseappcheck.googleapis.com` — Firebase App Check API (token verification)

---

## 4. Firestore Rules Review & Android Compatibility Guarantees

### 4.1 Complete Replacement Requirement (No Additive Patches)
Live `attendflow-himel` currently enforces:
```text
match /{document=**} {
  allow read, write: if request.auth != null;
}
```
Because Firestore Rules `allow` statements are additive (`OR`), appending restrictive blocks while keeping `/{document=**}` provides **zero protection**. The live ruleset must be **replaced completely** in one reviewed rules file.

### 4.2 Why Proposed Rules Passed Emulator Tests Yet Still Block Live Android Deployment
- [firestore.unified-proposed.rules](../firestore.unified-proposed.rules) passed **11/11** emulator tests (`test:rules-emulator`), and [firestore.android-membership-proposed.rules](../firestore.android-membership-proposed.rules) passed **5/5** emulator tests (`test:android-rules-emulator`).
- **However, both test suites seeded normalized post-migration fixtures (`workspaceId: 'nexora_main'`, `isActive: true`, `departmentId`, `departments/{id}`).**
- Against **live `attendflow-himel` records** (audited in [firebase-integration-audit.md](./firebase-integration-audit.md) and [phase-4e-android-compatibility-report.md](./phase-4e-android-compatibility-report.md)), deploying either proposed Rules file right now would break Android workflows because:
  1. All 267 live Android documents lack `workspaceId`.
  2. Kotlin `Boolean isX` properties serialize without `is` (`active`, `late`, `earlyDeparture`, `faceApproved`, `mock`), whereas both Rules candidates check `isActive == true` (and `android-membership` checks `isLate`/`isEarlyDeparture` and `endLatitude`/`endLongitude`/`route` instead of `endLat`/`endLng`/`routeCoordinates`).
  3. `firestore.unified-proposed.rules` sets `allow create, update, delete: if false` on `attendance`, `leave_balances`, `field_work`, `user_locations`, `geofence_events`, `face_verification_logs` (blocking direct Android writes).
  4. `firestore.android-membership-proposed.rules` omits `user_locations`, `geofence_events`, `face_verification_logs`, and `attendance_corrections`, and permits `attendance.status` self-edits + `workspaces/nexora_main` `signedIn()` reads.
  5. `departments`, `workplaces`, and `settings` collections do not exist in `attendflow-himel`.
- Additionally, `firebase.json` intentionally does **not** currently configure `"firestore": { "rules": ... }`, preventing accidental `firebase deploy` Rules overwrites.

### 4.3 Android Compatibility Guarantees Needed Before Rules Cutover
1. **Biometric Privacy:** Keep `users` `allow list: if false` and self-only `get`; route all Admin employee reads exclusively through `listEmployees`.
2. **Bridge vs. Final Rules:** Before deploying strict `workspaceId`-required Rules, either:
   - Deploy an emulator-tested **compatibility bridge ruleset** that locks `workspaces`, `admin_memberships`, `audit_logs`, and `users` listing while preserving Android self-owned (`uid == request.auth.uid`) writes using actual Firestore field names (`active`, `late`, `earlyDeparture`, `mock`, `endLat`, `endLng`, `routeCoordinates`), **OR**
   - Ship the Android compatibility update + owner-verified `workspaceId` / `departmentId` backfill first, then deploy the unified Ruleset.

---

## 5. Exact Deployment Sequence & Commands (DO NOT EXECUTE IN PHASE 4G)

Deploy **Cloud Functions** and **Firestore Rules** in separate, independently gated steps.

### Step 1 — Pre-Deploy Verification (Local)
```powershell
npm run test:roles
npm run test:unit --prefix functions
npm run lint
npm run build
npm run build --prefix functions
```

### Step 2 — Cloud Functions Deployment (After Blaze Billing, GCP APIs & App Check Setup)
- **Risk:** Low to existing Android workflows (Android does not call these Web Admin callables yet). If App Check is misconfigured in Console or Vercel, Web Admin callable requests will be rejected with `permission-denied` / `unauthenticated` (fail-closed, safe).
```powershell
firebase use attendflow-himel
firebase deploy --only functions --project attendflow-himel
firebase functions:list --project attendflow-himel
```

### Step 3 — Vercel Web App Redeploy (After Functions Deploy & Env Vars Set)
- Ensure all `VITE_FIREBASE_*` and `VITE_FIREBASE_APPCHECK_SITE_KEY` variables are set in Vercel, then trigger a production Vercel deployment.
- **Risk:** If Functions are not yet deployed or App Check domain is missing, authenticated Firebase Mode pages display an explicit error state with Retry (Demo Mode and localStorage remain isolated).

### Step 4 — Firestore Rules Deployment (GATED — Only After Bridge/Unified Ruleset + Android Compatibility Verification)
- **Risk:** **HIGH** if deployed prematurely — deploying `firestore.unified-proposed.rules` or `firestore.android-membership-proposed.rules` against unmigrated `attendflow-himel` data will immediately block Android login (`active` vs `isActive`), check-in/out, leave creation, field work, and location tracking.
- Before running any Rules deploy:
  1. Archive the exact current live Rules via `firebase_get_security_rules` / Firebase Console Rules history.
  2. Add the verified rules target to a dedicated deploy config (never overwrite blindly) and pass full emulator tests matching real Android document shapes (`active`, `late`, `earlyDeparture`, `endLat`, `endLng`, `routeCoordinates`, `mock`).
```powershell
# Example gated Rules deploy command (DO NOT RUN until compatibility blockers are resolved):
firebase deploy --only firestore:rules --config firebase.rules-deploy.json --project attendflow-himel
```

---

## 6. Rollback Strategy

### 6.1 Cloud Functions Rollback
- If a newly deployed callable misbehaves, revert to the previous commit in `Nexora-Admin` (`git checkout <previous-sha> -- functions`), run `npm run build --prefix functions`, and re-run `firebase deploy --only functions --project attendflow-himel`, or delete an individual broken callable via `firebase functions:delete <name> --project attendflow-himel`.
- Because all Phase 4B Web Admin callables are strictly **read-only**, rolling back Functions carries zero database corruption risk.

### 6.2 Vercel Rollback
- Instantly promote the previous healthy deployment in Vercel Dashboard -> Deployments -> Promote to Production, or set `VITE_APP_MODE=demo` temporarily if Firebase Mode backend is offline.

### 6.3 Firestore Rules Rollback
- **Warning:** Reverting to the current wide-open rule (`allow read, write: if request.auth != null;`) restores unrestricted authenticated read/write access and should **never** be a routine fallback.
- Instead, keep a pre-tested, emulator-verified **compatibility bridge ruleset** archived before cutover (which keeps `admin_memberships`, `workspaces`, `audit_logs`, and `users` listing locked while allowing Android employee self-writes) and restore to that bridge ruleset via Firebase Console -> Firestore Rules -> Version History or `firebase deploy --only firestore:rules`.
- Never execute automatic data deletions on rollback.

---

## 7. Exact Remaining Blockers

1. **Billing & Google Cloud APIs (Owner Approval Needed):** Blaze plan and 6 GCP APIs (`cloudfunctions`, `run`, `cloudbuild`, `artifactregistry`, `eventarc`, `firebaseappcheck`) are not yet enabled on `attendflow-himel`.
2. **App Check Console & Vercel Setup:** reCAPTCHA v3 site/secret keys, authorized Vercel domain, Firebase App Check Web app registration, and `VITE_FIREBASE_APPCHECK_SITE_KEY` env var are not yet configured.
3. **Android Compatibility & Firestore Rules Cutover Gap:** Live `attendflow-himel` still runs `allow read, write: if request.auth != null;`, while the proposed Rules files expect normalized fields (`isActive`, `isLate`, `workspaceId`, `departmentId`) that live Android records and Android clients do not yet write.
4. **Authoritative Ownership Roster:** All 267 live Android documents lack `workspaceId` and remain `unknown_ownership_unresolved` until an owner-signed roster is provided for staged backfill.
