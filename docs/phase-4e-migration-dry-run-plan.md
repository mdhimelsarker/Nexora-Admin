# NEXORA Admin — Phase 4E: Migration Dry-Run Plan & Ownership Strategy

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Target Workspace (Single-Company):** `nexora_main`  
**Dry-Run Tool Implementation:** [functions/src/migration-dry-run.ts](../functions/src/migration-dry-run.ts) (pure analyzer) & [functions/src/run-migration-dry-run.ts](../functions/src/run-migration-dry-run.ts) (CLI wrapper)  
**Production Mutation Status:** **Zero production writes performed. Dry-run-only (`writesPerformed: 0`).**

---

## 1. Single-Company Ownership Verification Strategy

NEXORA Admin is a single-company system anchored exclusively to `workspaces/nexora_main`. However, **the fixed target workspace ID does not prove that every existing document in `attendflow-himel` belongs to NEXORA.**

### Mandatory Rules
1. **No Automatic Ownership Assignment:** Legacy documents lacking `workspaceId` must **never** be automatically stamped with `workspaceId: "nexora_main"` by guessing from email domains, names, employee ID formats, or default workplace IDs (`BRAC_UNIVERSITY_MAIN`).
2. **Authoritative Roster Required:** Backfill eligibility requires an explicit, owner-signed `VerifiedRosterEntry[]` mapping (`uid`, `employeeId`, `workspaceId: "nexora_main"`, optional `departmentId`) reconciled against Firebase Auth UIDs and HR employment records.
3. **Quarantine Unknown Ownership:** Any record whose owner `uid` is absent from the verified roster, whose `employeeId` conflicts with the roster, or whose references are orphaned/duplicated must be classified `unknown_ownership_unresolved` or `quarantined_invalid_reference` and excluded from production workspace backfill until manually resolved.
4. **Legacy Admins:** Any `users` record with `role == "admin"` must be flagged (`legacy_admin_role`) for explicit owner classification into `admin_memberships/{uid}` (`super_admin` | `hr_admin` | `attendance_admin` | `department_manager`) — never auto-promoted.

---

## 2. Dry-Run-Only Migration Tool Design

Implemented in [functions/src/migration-dry-run.ts](../functions/src/migration-dry-run.ts) (`analyzeMigrationDryRun`) and [functions/src/run-migration-dry-run.ts](../functions/src/run-migration-dry-run.ts):

- **Strict Read-Only Guarantee:** The module imports zero Firestore write APIs (no `.set()`, `.update()`, `.delete()`, `WriteBatch`, or write transactions) and explicitly refuses execution unless `--dry-run` is passed.
- **Collections Inspected:** `users`, `attendance`, `leaves`, `leave_balances`, `field_work`, `user_locations`, `geofence_events`, `face_verification_logs`.
- **Checks Performed per Document:**
  1. **Missing `workspaceId`:** Flags documents without `workspaceId` or with blank `workspaceId`.
  2. **Foreign `workspaceId`:** Quarantines any document where `workspaceId !== "nexora_main"`.
  3. **Legacy Schema Warnings:** Flags `active` vs `isActive`, `department` vs `departmentId`, `faceRegistered` vs `isFaceRegistered`, `faceApproved` vs `isFaceApproved`, `late` vs `isLate`, `earlyDeparture` vs `isEarlyDeparture`, `Half-Day` casing, missing `startTimestamp`/`taskTitle`, `mock` vs `isMock`, and presence of `faceFeatureVector`.
  4. **Invalid / Orphaned References:** Checks missing `uid`, `uid !== doc.id` on UID-keyed collections (`users`, `leave_balances`, `user_locations`), logical ID mismatches (`attendanceId`, `leaveId`, `fieldWorkId`, `eventId`, `logId` vs `doc.id`), and non-`users` records referencing a `uid` that does not exist in `users`.
  5. **Duplicate IDs:** Detects duplicate `employeeId` across `users` and duplicate logical IDs across business collections.
  6. **Sanitized Preview Output:** Produces per-collection counts, anomalies list, and per-document preview (`NO_OP`, `BACKFILL_WORKSPACE_PREVIEW`, or `QUARANTINE_FOR_REVIEW`) **without emitting biometric vectors, face/profile URLs, or credentials**.

---

## 3. Baseline Findings From Live `attendflow-himel` Audit

Based on the Phase 4B read-only audit ([firebase-integration-audit.md](./firebase-integration-audit.md)):

| Collection | Live Docs | Missing `workspaceId` | Notable Compatibility / Ownership Observations |
|---|---:|---:|---|
| `users` | 6 | 6 (100%) | All `role == "employee"`, `uid == doc.id`; 4 have `active: true`, 2 omit `active`/`isActive`; all use `department` string (`"IT"`, `"CSE"`, `"Sell"`); mixed `faceRegistered` / `isFaceRegistered`; biometric `faceFeatureVector` present on 4 docs; no verified roster supplied yet -> all 6 unresolved |
| `attendance` | 5 | 5 (100%) | All use `late`, `earlyDeparture`, `Half-Day`, `workplaceId: "BRAC_UNIVERSITY_MAIN"`, no `departmentId` |
| `leaves` | 2 | 2 (100%) | Both `Pending`, `appliedTimestamp` integer, no `departmentId`, no `employeeId` |
| `leave_balances` | 3 | 3 (100%) | Keyed by `uid`, integer counters |
| `field_work` | 5 | 5 (100%) | 1 older `Active` doc (`OIUTEE54KqKS7kb3MkrG`) omits `startTimestamp`, `taskTitle`, `startLat`/`Lng`, `endLat`/`Lng` |
| `user_locations` | 3 | 3 (100%) | Uses `mock` boolean, empty `employeeName` |
| `geofence_events` | 100+ (paginated) | 100% of sampled docs | `BRAC_UNIVERSITY_MAIN_GEOFENCE`, integer `timestamp` |
| `face_verification_logs` | 16 | 100% of sampled docs | `mode_verify` / `mode_register`, `similarityScore` double |

---

## 4. Staged Execution Runbook (Future Approved Window Only)

1. **Pre-Migration Dry-Run (Read-Only):**
   ```powershell
   # Against local Emulator or authorized read-only ADC (never writes)
   npm run dry-run:migration --prefix functions
   # With an owner-approved roster JSON file:
   node functions/lib/run-migration-dry-run.js --dry-run --roster path/to/verified-roster.json
   ```
2. **Export & Snapshot Backup:** Export live Firestore collections to a secured Cloud Storage backup bucket before any future backfill window.
3. **Create Department Registry:** Provision verified `departments/{departmentId}` records in `nexora_main` and map employees cleanly (do not infer IDs from free-text names without owner confirmation).
4. **Staging Replay:** Execute backfill in a staging project first, run Android regression tests and all Firebase Emulator test suites (`test:rules-emulator`, `test:android-rules-emulator`, `test:backend-emulator`).
5. **Production Window:** Only after Android compatibility release + staging pass + owner sign-off, run an audited, transactional backfill for verified roster records only, leaving unresolved records quarantined.
