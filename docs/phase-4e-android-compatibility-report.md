# NEXORA Admin — Phase 4E: Android Compatibility Report

**Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel`  
**Approved Workspace:** `nexora_main`  
**Android Source Inspected (Read-Only):** `D:\App development\AttendFlow`  
**Modification Status:** **Zero Android source files, zero production records, and zero Rules/Functions were modified or deployed.**

---

## 1. Root Cause of Android vs. Web/Rules Field Mismatches

Inspecting the Android Kotlin models under `D:\App development\AttendFlow\app\src\main\java\com\attendflow\app\data\model\` explains why the live `attendflow-himel` Firestore documents differ from both `AttendFlow/firestore.rules` and the proposed Web Rules:

- **Kotlin/JVM JavaBean `Boolean isX` Serialization:** Firebase Android Firestore SDK uses JavaBean getter introspection. For Kotlin `val isActive: Boolean`, Kotlin generates `isActive()` rather than `getIsActive()`, so Firestore strips `is` and serializes **`active`**. The same occurs for `isLate` -> **`late`**, `isEarlyDeparture` -> **`earlyDeparture`**, `isFaceApproved` -> **`faceApproved`**, and `isMock` -> **`mock`**. Only `User.isFaceRegistered` carries `@get:PropertyName("isFaceRegistered")`, whereas earlier records or manual maps also wrote `faceRegistered` and `isFaceApproved`.
- **Full-document `.set()` overwrites:** `AttendanceRepository.checkOut()`, `LeaveRepository.approveLeave()` / `cancelLeave()` (balance write), and `FieldWorkRepository.updateLiveLocation()` write full model instances with `.set(...)`, which erases fields not modeled in Kotlin (such as `workspaceId` or backend audit fields).

---

## 2. Collection-by-Collection Comparison (All 8 Android Collections)

| Collection | Android Kotlin Model & Repository | `functions/src/sanitizers.ts` (Read Adapter) | `functions/src/operations.ts` (Read & Write) | `firestore.unified-proposed.rules` | `firestore.android-membership-proposed.rules` |
|---|---|---|---|---|---|
| `users` | `User.kt`: `uid`, `employeeId`, `name`, `email`, `phone`, `department` (string), `role`, `joiningDate`, `profileImageUrl`, `@get:PropertyName("isFaceRegistered") isFaceRegistered`, `faceImageUrl`, `faceFeatureVector`, `isFaceApproved` (-> `faceApproved`), `isActive` (-> `active`), `assignedWorkplaceIds`. Older docs lack `active`/`isActive` and use `faceRegistered`. **No `workspaceId`, no `departmentId`.** | **Compatible (Backward-Normalized):** Accepts `isActive` OR `active` (defaults `true` for legacy docs lacking both), `isFaceRegistered` OR `faceRegistered`, `department` OR `departmentId`; strips `faceFeatureVector`, `faceImageUrl`, `profileImageUrl`, passwords, tokens. Marks `ownershipScope: 'legacy_unscoped' \| 'workspace'`. | **Reads:** Compatible for `super_admin`/`hr_admin`; `department_manager` requires `workspaceId == 'nexora_main'` + `departmentId` + active `departments/{id}`. **Writes (`correctAttendance` / `decideLeave`):** Currently checks `employeeSnapshot.get('isActive') !== true` and `workspaceId === 'nexora_main'`, which rejects legacy Android users (`active: true`, no `workspaceId`). | Requires `isActive == true`, `workspaceId == 'nexora_main'`; `create: if false` breaks Android `AuthRepository.register()`; self-update allows `department` but not `departmentId`. | Requires `isActive == true`, `workspaceId == 'nexora_main'`; `create` requires `isFaceApproved == false` (while `User.kt` serializes `faceApproved`). |
| `attendance` | `Attendance.kt`: `attendanceId`, `uid`, `date` (`yyyy-MM-dd`), `checkInTime`/`OutTime`, `checkInTimestamp`/`OutTimestamp`, `totalWorkingHours`, `overtimeHours`, `status` (`Half-Day`), `isLate` (-> `late`), `isEarlyDeparture` (-> `earlyDeparture`), GPS fields, `workplaceId`/`Name`, `faceVerified`, `faceVerificationRef`. **No `workspaceId`, no `departmentId`.** | **Compatible (Backward-Normalized):** Accepts `late` OR `isLate`, `earlyDeparture` OR `isEarlyDeparture`, normalizes `'Half-Day'` -> `'Half-day'`, preserves `ownershipScope`. | **Reads:** Compatible via `date` single-field index. **Write (`correctAttendance`):** Checks `workspaceId === 'nexora_main'`, accepts `isLate`/`isEarlyDeparture` instead of `late`/`earlyDeparture` (if written as `isLate`, Android `toObject()` ignores it!). | `allow create, update, delete: if false` — **breaks Android `checkIn()` and `checkOut()`**. | `allow update` lists `'isLate'`, `'isEarlyDeparture'` (mismatching live `'late'`, `'earlyDeparture'`) and allows employee to overwrite `'status'`; requires `workspaceId` & `departmentId`. |
| `leaves` | `Leave.kt`: `leaveId`, `uid`, `employeeName`, `leaveType`, `startDate`, `endDate`, `durationDays`, `reason`, `supportingDocumentRef`/`Url`, `status`, `appliedAt`, `appliedTimestamp`, `approverId`, `approverName`, `decisionComments`, `decisionTimestamp`, `cancellationRequested`. **No `workspaceId`, no `departmentId`, no `employeeId`.** | **Compatible (Backward-Normalized):** Converts `supportingDocumentRef/Url` to boolean `hasSupportingDocument`, enriches `employeeId`/`department` from `users`, preserves `ownershipScope`. | **Reads:** Compatible via `appliedTimestamp` single-field index. **Write (`decideLeave`):** Requires `workspaceId === 'nexora_main'` and `leave_balances.workspaceId === 'nexora_main'`. | `create` requires `workspaceId`, `createdAt == request.time`, `updatedAt == request.time`, `employeeId`, `departmentId` + active `departments/{id}`. `update: if false` breaks Android `cancelLeave()`. | Same `create` requirements (`createdAt`, `updatedAt`, `employeeId`, `departmentId`, `workspaceId`); `update` requires `updatedAt` and `Pending -> Cancelled` only (blocks Android approved-leave cancellation). |
| `leave_balances` | `LeaveBalance.kt`: `uid`, `sickTotal/Used`, `casualTotal/Used`, `annualTotal/Used`. Keyed by `uid`. **No `workspaceId`.** | **Compatible:** Verifies `uid === docId`, enriches employee context, preserves `ownershipScope`. | **Reads:** Compatible. **Writes (`decideLeave`):** Requires `balance.workspaceId === 'nexora_main'`. | `allow create, update, delete: if false` — breaks `LeaveRepository.getLeaveBalance()` default creation & client leave approval/cancel balance updates. | `allow create, update, delete: if false` — same break on Android client balance creation/mutation. |
| `field_work` | `FieldWork.kt`: `fieldWorkId`, `uid`, `employeeName`, `assignmentId`, `taskTitle`, `taskDescription`, `startTime`/`EndTime`, `startTimestamp`/`EndTimestamp`, `startLat`/`Lng`, `endLat`/`Lng`, `duration`, `status`, `routeCoordinates`. Older doc `OIUTEE54KqKS7kb3MkrG` lacks `assignmentId`, `employeeName`, `taskTitle`, `startLat`/`Lng`, `startTimestamp`. **No `workspaceId`, no `departmentId`.** | **Compatible (Backward-Normalized):** Falls back `taskTitle` -> `taskDescription`, derives `start`/`end` from `routeCoordinates` when `startLat/Lng` omitted, validates finite coordinates. | **Reads:** Queries `orderBy('startTime', 'desc')` so older docs lacking `startTimestamp` remain visible. | `allow create, update, delete: if false` — **breaks Android `startFieldWork()`, `appendRoutePoint()`, and `endFieldWork()`**. | `allow update` lists `'endLatitude'`, `'endLongitude'`, `'route'`, `'updatedAt'` while `FieldWork.kt` / `FieldWorkRepository.kt` write `'endLat'`, `'endLng'`, `'routeCoordinates'` (no `updatedAt`). |
| `user_locations` | `UserLocation.kt`: `uid`, `employeeName`, `latitude`, `longitude`, `accuracy`, `speed`, `timestamp`, `provider`, `trackingStatus`, `isMock` (-> `mock`), `activeFieldWorkId`. **No `workspaceId`.** | Not exposed in Phase 4B Web reads (live locations remain disconnected). | Not queried by Web Admin. | `allow create, update, delete: if false` — **breaks Android `updateLiveLocation()`, `startFieldWork()`, `endFieldWork()`**. | **No match block (default deny)** — breaks all reads and writes. |
| `geofence_events` | `GeofenceEvent.kt`: `eventId`, `uid`, `geofenceId`, `workplaceName`, `eventType`, `timestamp`, `latitude`, `longitude`. **No `workspaceId`.** | Not exposed in Phase 4B Web reads. | Not queried by Web Admin. | `allow create, update, delete: if false` — **breaks Android `GeofenceRepository.logGeofenceEvent()`**. | **No match block (default deny)** — breaks all reads and writes. |
| `face_verification_logs` | `FaceVerificationLog.kt`: `logId`, `uid`, `timestamp`, `mode`, `outcome`, `similarityScore`, `details`. **No `workspaceId`.** | Not exposed in Phase 4B Web reads. | Not queried by Web Admin. | `allow create, update, delete: if false` — **breaks Android face verification log writes**. | **No match block (default deny)** — breaks all reads and writes. |

---

## 3. Separate Proposal for Future Android Changes (Do Not Apply Without Approval)

Existing Android source code was **not** modified. When ready to transition from legacy compatibility to strict `nexora_main` Rules and backend-driven writes, the following exact Android changes are proposed:

1. **Models (`app/src/main/java/com/attendflow/app/data/model/`):**
   - `User.kt`, `Attendance.kt`, `Leave.kt`, `LeaveBalance.kt`, `FieldWork.kt`, `UserLocation.kt`, `GeofenceEvent.kt`, `FaceVerificationLog.kt`:
     - Add `@get:PropertyName("isActive")` on `User.isActive`, `@get:PropertyName("isFaceApproved")` on `User.isFaceApproved`, `@get:PropertyName("isLate")` on `Attendance.isLate`, `@get:PropertyName("isEarlyDeparture")` on `Attendance.isEarlyDeparture`, and `@get:PropertyName("isMock")` on `UserLocation.isMock` (or keep existing Firestore names `active`, `late`, `earlyDeparture`, `mock` consistently in unified Rules!).
     - Add `val workspaceId: String = "nexora_main"` (populated only via trusted enrollment/server provisioning for new accounts, never self-trusted) and `val departmentId: String = ""` where required.
2. **`AttendanceRepository.kt`:**
   - Replace `attendanceCollection.document(existing.attendanceId).set(updatedAttendance)` in `checkOut()` (line 371) with a field-scoped `.update(mapOf(...))` so `workspaceId`, `departmentId`, and server correction metadata are never overwritten.
   - Replace direct `attendance_corrections` client writes if routed through a trusted backend callable.
3. **`LeaveRepository.kt`:**
   - Stop client-side `balancesCollection.document(uid).set(defaultBalance)` in `getLeaveBalance()` (line 436) and stop client-side `approveLeave()` / `rejectLeave()` / `cancelLeave()` balance mutations; route leave decisions through `decideLeaveRequest` callable (and a dedicated backend callable for balance initialization/cancellation).
   - Include `employeeId`, `departmentId`, `createdAt`, `updatedAt` (`FieldValue.serverTimestamp()`) on `applyLeave()`.
4. **`AuthRepository.kt`:**
   - Remove unauthenticated `checkEmployeeIdExists()` query (`users` collection list is denied under strict Rules) and replace self-registration profile creation with a trusted enrollment / callable flow.
5. **`FieldWorkRepository.kt`:**
   - Ensure `endFieldWork()` and `updateLiveLocation()` use field-scoped `.update()` / `SetOptions.merge()` preserving `workspaceId` and `departmentId`.

---

## 4. Compatibility Decision for Current Phase

- **Reads in Web Admin (`functions/src/sanitizers.ts` + `operations.ts`):** Backward-compatible normalization **already handles** existing Android schemas (`active`/`isActive`, `late`/`isLate`, `earlyDeparture`/`isEarlyDeparture`, `faceRegistered`/`isFaceRegistered`, `Half-Day`, missing `startTimestamp`/`taskTitle` on older `field_work`, absent `workspaceId`) without changing a single Android file or mutating production records.
- **Writes & Unified Rules Cutover:** Still **NO-GO** until Android updates, owner-verified `workspaceId` / `departmentId` mapping, and Emulator verification are completed.
