# NEXORA Admin — Phase 4E: Unified Security Review & GO/NO-GO Decision

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Approved Workspace:** `nexora_main`  
**Production State:** **Unchanged** (no Rules deployed, no Cloud Functions deployed, no billing/APIs enabled, no Android edits, no production writes).

---

## 1. Current Production Security Risk

Live Firestore Rules currently deployed on `attendflow-himel` ([firebase-integration-audit.md](./firebase-integration-audit.md)):
```text
match /{document=**} {
  allow read, write: if request.auth != null;
}
```
This allows **any authenticated user** (including employees) to read all employee `faceFeatureVector` arrays, forge or overwrite `admin_memberships`, alter `workspaces/nexora_main`, tamper with `audit_logs`, and approve their own leaves or balances.

---

## 2. Additive Rules Hazard & Why Partial Patches Fail

Firestore security rules are **strictly additive** across matching `allow` statements (`OR` semantics):
- Appending a restrictive `match /users/{uid}` or `match /workspaces/nexora_main/{document=**}` block alongside `match /{document=**} { allow read, write: if request.auth != null; }` **does not restrict anything** — the broader `allow` continues permitting full access.
- Therefore, the live ruleset must be **replaced completely** in one reviewed rules file, never patched additively.

---

## 3. Unified Replacement Strategy (Android + Web Admin)

### 3.1 Biometric & Admin Boundary (Non-Negotiable)
- **Never expose `faceFeatureVector`, `faceImageUrl`, `profileImageUrl`, or credentials to Web Admin:**
  - `users/{uid}` `allow list` must be `false`.
  - `users/{uid}` `allow get` must be self-only (`request.auth.uid == uid`) for Android profile/face enrollment; Web Admin reads **only** via the `listEmployees` Cloud Function using `.select(...)` + `sanitizeEmployee`.
- **Workspace & Membership Integrity:**
  - `workspaces/{workspaceId}` and `admin_memberships/{uid}` client `create`, `update`, `delete` must be `false`.
  - `admin_memberships/{uid}` `allow get` must be self-only (`uid == request.auth.uid && resource.data.uid == request.auth.uid`); `allow list: if false` (Admin directory reads go through `listAdmins` callable).
  - `audit_logs/{auditId}` client writes must be `false`; reads restricted to `super_admin`.

### 3.2 Two-Stage Safe Cutover Plan
Because `firestore.unified-proposed.rules` and `firestore.android-membership-proposed.rules` currently break active Android writes (due to missing `workspaceId`, `active` vs `isActive`, `late` vs `isLate`, `endLat` vs `endLatitude`, missing `departments`, and denied client writes on `attendance`/`leave_balances`/`field_work`/`user_locations`/`geofence_events`/`face_verification_logs`):

1. **Stage A — Immediate Security Containment (Android-Compatible Bridge Ruleset, post-Emulator verification):**
   - Replace `/{document=**} { allow read, write: if request.auth != null; }` with explicit per-collection rules:
     - Lock `workspaces`, `admin_memberships`, `audit_logs` writes (`false`) and restrict reads strictly.
     - Lock `users` `allow list: if false` and `allow get` to `request.auth.uid == uid`; allow self-update only for non-privilege Android profile/face fields (blocking `role`, `active`/`isActive`, `faceApproved`/`isFaceApproved`, `workspaceId`, `employeeId`, `uid`).
     - Scope `attendance`, `leaves`, `field_work`, `user_locations`, `geofence_events`, `face_verification_logs` reads/writes to `uid == request.auth.uid` for active employees (checking `active == true || isActive == true`) and active `admin_memberships` for Admin reads where permitted, while blocking employee self-approval of leaves (`approverId == ''`, `status == 'Pending'` on create) and blocking client `leave_balances` arbitrary writes once Android leave review moves to Cloud Functions.
   - Route Web Admin reads through deployed Cloud Functions (`enforceAppCheck: true`) rather than direct client Firestore reads.
2. **Stage B — Final Unified Rules Cutover (After Android Release & Verified Backfill):**
   - Release Android compatibility update (`workspaceId`, `departmentId`, partial `.update()`, backend leave/balance/correction callables).
   - Run owner-approved backfill using the dry-run preview first.
   - Execute full Emulator verification (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`) with Java 21 before deploying the final unified Ruleset.

---

## 4. Verification Status (Phase 4E)

| Check | Result | Notes |
|---|---|---|
| `npm run test:roles` | **PASS (7/7)** | Route & role permission matrix |
| `npm run test:unit --prefix functions` | **PASS (8/8)** | Includes `authorization.test.mjs`, `sanitizers-and-reads.test.mjs`, and `migration-dry-run.test.mjs` |
| `npm run lint` (`oxlint`) | **PASS (0 warnings, 0 errors)** | 79 files checked |
| `npm run build` (`tsc -b && vite build`) | **PASS (1.13s)** | Client production bundle built cleanly |
| Firebase Emulator Suites (`test:emulator`, `test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`) | **SKIPPED / NOT RUN** | `java` is unavailable in this environment (`JAVA_HOME` unset). **No emulator verification is claimed.** |

---

## 5. Final GO / NO-GO Recommendation

### **RECOMMENDATION: NO-GO for production deployment / Rules cutover / live backfill**

**Conditional GO ONLY for local review and next-step staging preparation**, once the following hard blockers are resolved in order:
1. **Install Java 21 (with user approval)** and pass all Firebase Emulator suites (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`).
2. **Enable Blaze billing and required GCP APIs** (`cloudfunctions.googleapis.com`, `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`, `eventarc.googleapis.com`, `firebaseappcheck.googleapis.com`) and configure **Web App Check (reCAPTCHA v3)** before deploying Cloud Functions.
3. **Replace the wide-open live Firestore Rules** (`request.auth != null` on `/{document=**}`) via an emulator-tested compatibility bridge or unified ruleset (never additive patches).
4. **Produce an owner-verified employee/department ownership roster** and execute `npm run dry-run:migration --prefix functions` before any staging or production backfill, plus ship the compatible Android client update before enforcing `workspaceId`-required Rules.
