# Firebase Integration Audit (`attendflow-himel`)

**Audit Date:** 2026-12-13  
**Firebase Project:** `attendflow-himel` (Project Number `553910238831`)  
**Approved Workspace:** `nexora_main`  
**Inspection Method:** Read-only inspection via authenticated Firebase CLI / Firebase MCP (`firestore_list_collections`, `firestore_list_documents`, `firebase_get_security_rules`, `firebase firestore:indexes`, `firebase apps:list`, `firebase functions:list`).  
**Mutation Status:** Zero production documents modified; zero Firestore Rules or Cloud Functions deployed; Android source untouched.

---

## 1. Environment & Security Posture Summary

### 1.1 Registered Firebase Apps
- **Android:** `AttendFlow` (`1:553910238831:android:115e2fb5d755978654179a`)
- **Web:** `NEXORA Admin` (`1:553910238831:web:ad1cecf70dc6820554179a`)

### 1.2 Live Deployed Firestore Security Rules (CRITICAL BLOCKER)
The live rules currently deployed on `attendflow-himel` are:

```text
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    // লগইন করা ইউজারদের রিড এবং রাইট পারমিশন দেওয়া হলো
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

**Implication:** Any authenticated Firebase user (including regular employees) currently has unrestricted read/write access to all collections at the Rules layer. Direct client-side queries from NEXORA Admin cannot rely on live Firestore Rules as a security boundary, and direct client-side `users` reads would also transmit sensitive biometric vectors (`faceFeatureVector`) and face/profile URLs over the network.

### 1.3 Live Cloud Functions Status (DEPLOYMENT BLOCKER)
Running `firebase functions:list --project attendflow-himel` fails with HTTP 403 (`SERVICE_DISABLED`):
- `cloudfunctions.googleapis.com` is disabled / has not been used in `attendflow-himel`.
- Therefore, **zero Cloud Functions are currently deployed** in production `attendflow-himel`.

### 1.4 Live Composite Indexes
`firebase firestore:indexes --project attendflow-himel` reports 4 active composite indexes:
1. `attendance`: `uid ASC`, `date DESC`, `__name__ DESC`
2. `field_work`: `uid ASC`, `startTime DESC`, `__name__ DESC`
3. `leaves`: `uid ASC`, `appliedTimestamp DESC`, `__name__ DESC`
4. `leaves`: `uid ASC`, `status ASC`, `__name__ ASC`

---

## 2. Actual Firestore Collections & Schemas

Top-level collections present in `projects/attendflow-himel/databases/(default)/documents`:
1. `workspaces`
2. `admin_memberships`
3. `audit_logs`
4. `users`
5. `attendance`
6. `leaves`
7. `leave_balances`
8. `field_work`
9. `face_verification_logs`
10. `geofence_events`
11. `user_locations`

Collections referenced in Web Admin design / proposed Rules that **do not exist** in `attendflow-himel`:
- `departments`
- `workplaces`
- `settings`
- `notifications`
- `field_work_assignments`
- `attendance_corrections`

### 2.1 `workspaces` (1 document)
- Document ID: `nexora_main`
- Fields:
  - `workspaceId`: `string` (`"nexora_main"`)
  - `name`: `string` (`"NEXORA TECHNOLOGIES"`)
  - `status`: `string` (`"active"`)
  - `createdAt`: `timestamp`
  - `updatedAt`: `timestamp`

### 2.2 `admin_memberships` (1 document)
- Document ID: `{uid}` (`hOsG1Be1lphUmhjKAarwExUkHDs2`)
- Fields:
  - `uid`: `string` (matches doc ID)
  - `email`: `string`
  - `displayName`: `string` (`""` on current record)
  - `photoURL`: `null` (or `string`)
  - `role`: `string` (`"super_admin"`)
  - `status`: `string` (`"active"`)
  - `workspaceId`: `string` (`"nexora_main"`)
  - `createdAt`: `timestamp`
  - `updatedAt`: `timestamp`

### 2.3 `audit_logs` (1 document)
- Document ID: UUID string (`e131c872-48ec-415e-be7e-a718ba2f76f2`)
- Fields:
  - `action`: `string` (`"admin_membership.provisioned"`)
  - `actorUid`: `string`
  - `entityId`: `string`
  - `entityType`: `string` (`"admin_membership"`)
  - `newState`: `map` (`role`, `status`, `uid`, `workspaceId`)
  - `previousState`: `null`
  - `reason`: `string`
  - `timestamp`: `timestamp`

### 2.4 `users` (6 documents — Legacy Android Schema, NO `workspaceId`)
- Document ID: Firebase Auth UID (all 6 records have `uid == doc.id` and `role == "employee"`).
- **Schema variations observed across the 6 records:**
  - Identity / profile: `uid` (`string`), `employeeId` (`string`), `name` (`string`), `email` (`string`), `phone` (`string`), `role` (`string`, `"employee"`), `joiningDate` (`string`, `"YYYY-MM-DD"`).
  - Department: `department` (`string`, observed values: `"IT"`, `"CSE"`, `"Sell"`). **`departmentId` is NOT present.**
  - Active status: 4 newer records have `active` (`boolean`: `true`); 2 older records have **neither `active` nor `isActive`**. **`isActive` is NOT present in any record.**
  - Workplaces: 3 newer records have `assignedWorkplaceIds` (`array`, currently `[]`).
  - Face / biometric fields (MIXED & SENSITIVE):
    - Older records: `faceRegistered` (`boolean`: `false`), `faceImageUrl` (`string`), `profileImageUrl` (`string`).
    - Newer records: `isFaceRegistered` (`boolean`), `faceApproved` / `isFaceApproved` (`boolean`), `faceRegisteredAt` (`integer` epoch ms), `faceFeatureVector` (`array` of numbers, observed lengths `0` and `8` — **SENSITIVE BIOMETRIC DATA**), `faceImageUrl` (`string`), `profileImageUrl` (`string`).
  - Ownership: **`workspaceId` is ABSENT on all 6 records.**

### 2.5 `attendance` (5 documents — Legacy Android Schema, NO `workspaceId`)
- Document ID: random Firestore ID (`attendanceId == doc.id`).
- Fields:
  - `attendanceId`: `string`
  - `uid`: `string` (links to `users/{uid}`)
  - `date`: `string` (`"YYYY-MM-DD"`)
  - `checkInTime`, `checkOutTime`: `string` (`"HH:mm:ss"`)
  - `checkInTimestamp`, `checkOutTimestamp`: `integer` (epoch milliseconds)
  - `checkInLat`, `checkInLng`, `checkInAccuracy`: `double`
  - `checkOutLat`, `checkOutLng`, `checkOutAccuracy`: `double`
  - `totalWorkingHours`, `overtimeHours`: `string` (e.g. `"0 hrs 0 mins"`)
  - `status`: `string` (observed: `"Half-Day"` — note capital `D` vs Web demo `"Half-day"`)
  - `late`: `boolean` (**note:** existing `functions/src/operations.ts` write path used `isLate`, while live records use `late`)
  - `earlyDeparture`: `boolean` (**note:** existing `operations.ts` write path used `isEarlyDeparture`, while live records use `earlyDeparture`)
  - `faceVerified`: `boolean`
  - `faceVerificationRef`: `string`
  - `workplaceId`: `string` (observed: `"BRAC_UNIVERSITY_MAIN"`)
  - `workplaceName`: `string` (observed: `"BRAC University - Main Campus"`)
- Missing vs Web / proposed Rules: **NO `workspaceId`**, **NO `departmentId`**.

### 2.6 `leaves` (2 documents — Legacy Android Schema, NO `workspaceId`)
- Document ID: random Firestore ID (`leaveId == doc.id`).
- Fields:
  - `leaveId`: `string`
  - `uid`: `string` (links to `users/{uid}`)
  - `employeeName`: `string`
  - `leaveType`: `string` (observed: `"Sick"`, `"Annual"`)
  - `startDate`, `endDate`: `string` (`"YYYY-MM-DD"`)
  - `durationDays`: `integer`
  - `reason`: `string`
  - `status`: `string` (observed: `"Pending"`)
  - `appliedAt`: `string` (`"YYYY-MM-DD HH:mm:ss"`)
  - `appliedTimestamp`: `integer` (epoch ms)
  - `approverId`, `approverName`, `decisionComments`: `string`
  - `decisionTimestamp`: `integer` (`0` when pending)
  - `supportingDocumentRef`, `supportingDocumentUrl`: `string`
  - `cancellationRequested`: `boolean`
- Missing vs Web / proposed Rules: **NO `workspaceId`**, **NO `departmentId`**.

### 2.7 `leave_balances` (3 documents — Legacy Android Schema, NO `workspaceId`)
- Document ID: `{uid}` (`uid == doc.id`).
- Fields:
  - `uid`: `string`
  - `annualTotal`, `annualUsed`: `integer`
  - `casualTotal`, `casualUsed`: `integer`
  - `sickTotal`, `sickUsed`: `integer`
- Missing vs Web / proposed Rules: **NO `workspaceId`**.

### 2.8 `field_work` (5 documents — Legacy Android Schema, NO `workspaceId`)
- Document ID: random Firestore ID (`fieldWorkId == doc.id`).
- Common fields:
  - `fieldWorkId`: `string`
  - `uid`: `string` (links to `users/{uid}`)
  - `taskDescription`: `string`
  - `status`: `string` (observed: `"Active"`, `"Completed"`)
  - `startTime`, `endTime`: `string` (`"YYYY-MM-DD HH:mm:ss"`, or `""` when Active)
  - `duration`: `string`
  - `routeCoordinates`: `array<map>` (length 1–2 in inspected records)
- Fields present on 4 newer records, absent on 1 older `Active` record (`OIUTEE54KqKS7kb3MkrG`):
  - `assignmentId`: `string`
  - `employeeName`: `string`
  - `taskTitle`: `string`
  - `startLat`, `startLng`, `endLat`, `endLng`: `double`
  - `startTimestamp`, `endTimestamp`: `integer` (epoch ms)
- Missing vs Web / proposed Rules: **NO `workspaceId`**, **NO `departmentId`**.

### 2.9 `face_verification_logs` (16 documents — NO `workspaceId`)
- Document ID: random Firestore ID (`logId == doc.id`).
- Fields: `logId` (`string`), `uid` (`string`), `mode` (`"mode_verify" | "mode_register"`), `outcome` (`"SUCCESS" | "FAILED_NOT_REGISTERED"`), `similarityScore` (`double`, 0–1), `details` (`string`), `timestamp` (`integer` epoch ms).

### 2.10 `geofence_events` (100+ documents, paginated — NO `workspaceId`)
- Document ID: random Firestore ID (`eventId == doc.id`).
- Fields: `eventId` (`string`), `uid` (`string`), `eventType` (`"ENTER"`), `geofenceId` (`"BRAC_UNIVERSITY_MAIN_GEOFENCE"`), `workplaceName` (`"Workplace Zone"`), `latitude` (`double`), `longitude` (`double`), `timestamp` (`integer` epoch ms).

### 2.11 `user_locations` (3 documents — NO `workspaceId`)
- Document ID: `{uid}` (`uid == doc.id`).
- Fields: `uid` (`string`), `employeeName` (`string`, `""`), `activeFieldWorkId` (`string`), `latitude`, `longitude`, `accuracy`, `speed` (`double`), `mock` (`boolean`), `provider` (`"fused"`), `trackingStatus` (`"Tracking Inactive"`), `timestamp` (`integer` epoch ms).

---

## 3. Compatibility & Security Mismatches vs Existing Code

1. **`functions/src/operations.ts` (`listEmployeeDirectory`) vs actual `users`:**
   - Existing `listEmployeeDirectory` filtered `.where('workspaceId', '==', 'nexora_main')`, required `typeof data.isActive === 'boolean'`, and projected `departmentId`.
   - On live `attendflow-himel` data, that query returns **0 records** because Android `users` lack `workspaceId`, use `active` (or omit it on 2 older records) instead of `isActive`, and store `department` string instead of `departmentId`.
2. **Legacy Ownership:**
   - None of the Android business collections carry `workspaceId`. Ownership must **not** be automatically written/migrated onto existing Android records.
   - Server-side read-only endpoints can safely expose legacy records (where `workspaceId` is absent, while strictly rejecting any record with `workspaceId !== 'nexora_main'`) for workspace-wide admin roles (`super_admin`, `hr_admin`, `attendance_admin` per `ADMIN_PERMISSION_MATRIX`), while `department_manager` remains strictly blocked from records lacking a verified `departmentId` and active `departments/{departmentId}` document.
3. **Biometric Privacy:**
   - `users` documents hold `faceFeatureVector` and `faceImageUrl`. Direct browser reads of `users` are unsafe even under permissive live rules; employee directory reads must remain server-side via Cloud Functions using field allowlists (`.select(...)`) and explicit sanitization.
4. **Live Deployment Blockers:**
   - Cloud Functions cannot be invoked in production until `cloudfunctions.googleapis.com` is enabled and Functions are deployed.
   - Live Firestore Rules (`allow read, write: if request.auth != null`) must be replaced with a unified ruleset in a controlled cutover window before production use.
   - `functions/src/index.ts` sets `{ enforceAppCheck: true }`; Web clients must configure App Check before calling deployed functions unless App Check is intentionally adjusted.
