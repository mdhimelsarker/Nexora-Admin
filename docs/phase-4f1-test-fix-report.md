# NEXORA Admin — Phase 4F.1: Firebase Emulator Test Fix Report

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Workspace:** `nexora_main`  
**Java Runtime:** Eclipse Temurin OpenJDK `21.0.13.1+2-LTS` (`C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot\`)  
**Preservation Status:** **Zero Android source files modified, zero Firestore Rules deployed or weakened, zero Cloud Functions deployed, zero production data/billing/API changes.**

---

## 1. Root Causes & Fixes for All 3 Emulator Failures

### Failure 1 — `functions/test/firestore-rules.emulator.test.mjs`
- **Failing Test:** `settings reads and Admin membership protections are enforced` (line 289)
- **Observed Error:**
  ```text
  [Error [FirebaseError]: Function setDoc() called with invalid data. Unsupported field value: a custom Timestamp object (found in field createdAt in document admin_memberships/employee1-...)] { code: 'invalid-argument' }
  ```
- **Root Cause:** The test imported `Timestamp` from `firebase-admin/firestore` (`const date = Timestamp.now()`) and passed that Admin SDK `Timestamp` instance inside `membership(...)` and the `workspaces/another_workspace` payload into client SDK (`firebase/firestore`) `setDoc()` calls. The client SDK rejected the foreign `Timestamp` object with `invalid-argument` before sending the write to the Emulator, causing `expectDenied` (`error.code === 'permission-denied'`) to fail.
- **Fix ([firestore-rules.emulator.test.mjs](../functions/test/firestore-rules.emulator.test.mjs)):** Imported `Timestamp as ClientTimestamp` from `'firebase/firestore'` and used `ClientTimestamp.now()` for the two client-SDK `setDoc()` payloads (`admin_memberships/{employee1}` and `workspaces/another_workspace`). No Rules were changed.

### Failure 2 — `functions/test/directory.emulator.test.mjs`
- **Failing Test:** `employee directory enforces roles, department scope, pagination, and projection` (line 73: `AssertionError: Expected 1, Actual 0`)
- **Root Cause:** The test fixture helper `employee(name, departmentId, extra)` set `uid: uid(name)` (producing `'Employee A-<suffix>'`) while storing the document at `users/${uid('employee-a')}` (`'employee-a-<suffix>'`). Because `listEmployeeDirectory` / `sanitizeEmployee` strictly requires `data.uid === document.id` to reject tampered/mismatched records, all three seeded employees were filtered out and `superPage.employees.length` returned `0`.
- **Fix ([directory.emulator.test.mjs](../functions/test/directory.emulator.test.mjs)):** Updated the fixture helper signature to `employee(id, name, departmentId, extra)` so `uid: uid(id)` matches the document path `users/${uid(id)}` while `name` preserves display names (`'Employee A'`, `'Employee B'`, `'Employee C'`, `'Foreign'`, `'Legacy Admin'`). Production `data.uid === document.id` enforcement remains untouched.

### Failure 3 — `functions/test/operations.emulator.test.mjs`
- **Failing Test:** `trusted operations enforce role, workspace, and atomic audit boundaries` (line 83: `AssertionError: Expected 5, Actual 7`)
- **Root Cause:**
  1. **Cross-test parallel interference:** `node --test` executes `operations.emulator.test.mjs` and `callables.emulator.test.mjs` concurrently against the same Firestore Emulator instance (`nexora-functions-test`). `callables.emulator.test.mjs` seeds 2 additional active `nexora_main` memberships (`callable-hr-{suffix}` and `callable-manager-{suffix}`) into the same project, so `listAdminMemberships(db, 'super-1')` observed `5 + 2 = 7` documents. (There were **no** unintended duplicate writes.)
  2. **Secondary assertion mismatch revealed after isolating `projectId`:** In `operations.emulator.test.mjs` line 179, `decideLeave(db, 'attendance-1', ...)` expected `/Role does not permit/` while `operations.ts` threw `'Role or department scope does not permit this leave decision'`; and line 183 expected `manager-1` (`departmentIds: ['dept-1']`) to be rejected with `/Role does not permit/` on `leave-1` (`dept-1`), contradicting line 241 (`manager-1` permitted to decide `leave-3` in `dept-1`) and `ADMIN_PERMISSION_MATRIX` (`leaves.review_assigned_department`).
- **Fixes:**
  - [operations.emulator.test.mjs](../functions/test/operations.emulator.test.mjs): Isolated the test to its own emulator `projectId` (`nexora-operations-${suffix}`), matching `directory.emulator.test.mjs` so `assert.equal((await listAdminMemberships(db, 'super-1')).length, 5)` stays strictly `5`. Removed the contradictory `leave-1` manager rejection and added an explicit out-of-scope approval rejection check on `leave-2` (`dept-2`) alongside the rejection check.
  - [functions/src/operations.ts](../functions/src/operations.ts): Separated the role check (`!mayReviewAll && !canReviewDepartment` -> `'Role does not permit this operation'`) from the department-scope check (`'Role or department scope does not permit this leave decision'`) in `decideLeave`, preserving all security boundaries.

---

## 2. Actual Post-Fix Test Outputs

### 2.1 `npm run test:rules-emulator` — **PASS (11/11)**
```text
✔ unauthenticated requests are denied (322.8997ms)
✔ employees can read only active self-owned company records (738.509ms)
✔ HR and Attendance Admin access is role-specific (251.3963ms)
✔ department managers are restricted to assigned department records (186.2263ms)
✔ missing, inactive, unsupported-role, and wrong-workspace Admins are denied (236.7754ms)
✔ missing or inactive workspace registry denies Admin business access (116.8647ms)
✔ cross-workspace reads and direct business mutations are denied (95.7253ms)
✔ employees may submit clean leave requests but cannot forge reviewer metadata (75.9811ms)
✔ settings reads and Admin membership protections are enforced (211.683ms)
✔ audit records are readable by Super Admin but immutable to clients (151.6286ms)
✔ proposed Rules enforce employee, Admin, workspace, settings, and audit boundaries (4292.5291ms)
ℹ tests 11 | pass 11 | fail 0 | skipped 0
```

### 2.2 `npm run test:android-rules-emulator` — **PASS (5/5)**
```text
✔ employee self access, face enrollment, attendance, leave, and settings remain scoped
✔ membership replaces legacy users.role Admin authorization
✔ department managers cannot read another department
✔ unauthenticated and self-escalation requests are denied
✔ Android membership Rules preserve employee operations and deny legacy Admin authority (5084.3191ms)
ℹ tests 5 | pass 5 | fail 0 | skipped 0
```

### 2.3 `npm run test:backend-emulator` — **PASS (3/3)**
```text
✔ callable handlers enforce directory and leave authorization with emulator data (2773.7379ms)
✔ employee directory enforces roles, department scope, pagination, and projection (2885.2194ms)
✔ trusted operations enforce role, workspace, and atomic audit boundaries (7070.5734ms)
ℹ tests 3 | pass 3 | fail 0 | skipped 0
```

### 2.4 `npm run test:roles` — **PASS (7/7)**
```text
✔ all 13 existing Admin routes remain and Admin Management is added separately (2.998ms)
✔ only the four approved Admin roles are recognized (0.4383ms)
✔ every role has the expected route access and unauthorized routes are denied (0.4851ms)
✔ every role has the expected action permissions (0.3322ms)
✔ only Super Admin can access membership management and security controls (0.2372ms)
✔ department managers have only assigned-department permissions (0.1562ms)
✔ department-manager membership requires a non-empty trusted scope (0.2557ms)
ℹ tests 7 | pass 7 | fail 0 | skipped 0
```

### 2.5 `npm run test:unit --prefix functions` — **PASS (8/8)**
```text
✔ requires a matching active membership and actual active fixed workspace (1.2513ms)
✔ accepts only the four supported roles and gives no frontend role authority (0.6258ms)
✔ requires trusted non-empty and unique department scope (1.3474ms)
✔ dry-run migration analyzer never auto-assigns ownership and detects legacy schemas, duplicates, and orphans (5.6153ms)
✔ sanitizers strip biometric vectors, private URLs, and credentials while supporting legacy AttendFlow records (3.6998ms)
✔ read-only backend operations enforce server authorization, scope, and sanitization (12.0773ms)
✔ membership, workspace, department scope, and input validation boundaries are enforced (5.773ms)
✔ all 11 Cloud Function exports are v2 callables and strip private credential fields (246.9231ms)
ℹ tests 8 | pass 8 | fail 0 | skipped 0
```

### 2.6 `npm run lint` & `npm run build` — **PASS**
- `npm run lint` (`oxlint`): `Found 0 warnings and 0 errors. Finished in 95ms on 79 files with 116 rules using 8 threads.`
- `npm run build` (`tsc -b && vite build`): `✓ built in 1.82s`

---

## 3. Summary
All three Firebase Emulator suites (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`) plus `test:roles`, `functions` unit tests, `oxlint`, and production `vite build` pass cleanly with **0 failures and 0 skipped tests**, without weakening any Rules, authorization checks, or sanitization guarantees.
