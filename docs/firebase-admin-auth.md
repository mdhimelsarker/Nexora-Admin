# Firebase admin authentication

## Application modes

The app remains in demo mode unless `VITE_APP_MODE=firebase` is explicitly set. Demo mode continues to use the existing `nexora-workforce-demo-v1` localStorage provider. Firebase mode does not mount the demo provider or load its sample records.

Copy `.env.example` to `.env.local`, then fill in the public Firebase Web App values from the Firebase Console. The confirmed project ID is `attendflow-himel`; the Web App API key, app ID, and auth domain are intentionally not guessed. Never place service account credentials in a Vite environment variable or frontend source.

## Membership document

An authorized provisioning process creates a Firebase Authentication account and a matching `admin_memberships/{uid}` document using trusted Firebase Admin SDK access. The browser has no registration or membership-write operation.

For initial setup, an authorized Firebase project owner can create the Authentication account and membership record through a trusted Admin SDK provisioning process. Provision the first `super_admin` out of band; there is no client-side bootstrap, registration, or role-escalation path. Workspace registry and membership writes must not be made by normal clients.

Required membership shape:

```ts
{
  uid: string,
  email: string,
  displayName: string,
  role: 'super_admin' | 'hr_admin' |
        'attendance_admin' | 'department_manager',
  workspaceId: 'nexora_main',
  departmentIds?: string[], // required and trusted for department_manager
  status: 'active' | 'disabled',
  createdAt: Timestamp,
  updatedAt: Timestamp,
  photoURL?: string
}
```

The client rejects a missing document, mismatched UID, a workspace other than `nexora_main`, non-active membership, unsupported role, invalid timestamps, or missing active `workspaces/nexora_main` registry data. A `department_manager` without a trusted, non-empty `departmentIds` assignment is denied. Role, workspace, and department scope must come from trusted provisioning, not browser profile fields or registration input. Rules and privileged backend operations must independently enforce authorization; client validation is not a security boundary.

## Initial route permissions

| Role | Admin routes |
| --- | --- |
| Super Admin | All 13 existing routes plus Admin Management |
| HR Admin | Overview, Employees, Attendance, Leave, HR Reports |
| Attendance Admin | Overview, Attendance, Live Locations, Geofence, Field Work, Face Verification, Attendance Reports |
| Department Manager | Overview, assigned Employees, Attendance, Leave, Department Reports, assigned Department |

These are UI route permissions only. The centralized data-action matrix is in `src/auth/roles.ts` and [workspace-security-architecture.md](./workspace-security-architecture.md). Any data operation must independently enforce the fixed workspace and role/scope authorization in unified Firestore Rules or trusted server code.

The Admin Management page shows only the current authenticated membership. The full directory and status changes remain unavailable until a trusted backend endpoint exists. The client does not query other membership documents or write membership records. Typed Admin membership audit events are defined in `src/auth/types.ts`; no production audit persistence is claimed.

## Firestore Rules integration

Client-side route checks are not data authorization. Android source and its local Rules were inspected in the Phase 2.3 audit; production Rules and records were not queried. Findings, compatibility limits, migration prerequisites, and the proposed test matrix are in [cross-project-compatibility-report.md](./cross-project-compatibility-report.md) and its companion reports. [The separate proposed Rules file](../firestore.workspace-proposed.rules) is review-only, still uses incompatible nested paths, and must not be deployed. Emulator tests remain unexecuted.

This phase does not connect business collections, modify production records, or deploy Firestore Rules.

Configure the Firebase Authentication password-reset email action handler to return to the deployed app's `/reset-password` route so the custom reset form receives Firebase's `mode` and `oobCode` parameters. Until that email-template setting is made, Firebase's hosted action handler remains responsible for processing reset links.

## Current integration boundary

Firebase mode preserves all 13 existing route paths, adds a Super Admin-only Admin Management route, and shows the authenticated admin profile. Until business repositories are connected in a later phase, authorized business routes show a clear integration placeholder; no employee, attendance, leave, field-work, or demo localStorage records are displayed or changed.
