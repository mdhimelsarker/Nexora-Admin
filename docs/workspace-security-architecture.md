# NEXORA single-company authorization architecture

This document supersedes the earlier Phase 2.2 multi-workspace proposal. NEXORA Admin is a single-company system, not a multi-company SaaS product. The only supported workspace is `nexora_main`; no client or ordinary administrator may create another workspace or change this ID.

The cross-project findings and Android compatibility limits are documented in [cross-project-compatibility-report.md](./cross-project-compatibility-report.md), [collection-schema-comparison.md](./collection-schema-comparison.md), and [unified-rules-proposal.md](./unified-rules-proposal.md).

## Fixed workspace and membership models

Registry document:

```text
workspaces/nexora_main
  workspaceId: "nexora_main"
  name: "NEXORA TECHNOLOGIES"
  status: "active" | "disabled"
  createdAt: Timestamp
  updatedAt: Timestamp
```

Admin membership:

```text
admin_memberships/{uid}
  uid: string                 // must equal document ID and request.auth.uid
  workspaceId: "nexora_main"  // fixed; never client-selectable
  role: AdminRole
  status: "active" | "disabled"
  createdAt: Timestamp
  updatedAt: Timestamp
  departmentIds?: string[]    // trusted assignment, required for department_manager
```

Email/display name/photo are profile fields only, never authorization inputs. The browser verifies the Firebase Auth UID, stored membership UID, active status, supported role, fixed workspace ID, and the actual active `workspaces/nexora_main` record. It listens for membership/workspace changes. Firestore Rules and trusted backend operations must independently enforce the same checks; the browser is not the security boundary.

Only trusted Admin SDK/backend provisioning may create or change the registry, membership, status, role, UID link, or department scope. No client-side bootstrap, workspace creation, membership creation, role elevation, or workspace reassignment is allowed. Existing Android accounts with `users.role == "admin"` require a reviewed UID/role provisioning map; never grant every legacy admin `super_admin` automatically.

## Roles and centralized permission matrix

The only Admin roles are `super_admin`, `hr_admin`, `attendance_admin`, and `department_manager`. These values are centralized in `src/auth/roles.ts`. The matrix below is the intended data-action policy; UI route access is separate and is not sufficient authorization.

| Permission | `super_admin` | `hr_admin` | `attendance_admin` | `department_manager` |
|---|---:|---:|---:|---:|
| Workspace registry read | Yes | Yes | Yes | Yes |
| Employees read | Whole company | Whole company | Minimal attendance context only via approved service | Assigned department only |
| Employee management | Yes | Yes | No | No |
| Attendance read | Whole company | Yes | Yes | Assigned department only |
| Attendance correction | Trusted backend | No | Trusted backend, with reason | No |
| Leave read | Whole company | Yes | No | Assigned department only |
| Leave review | Yes | Yes | No | Assigned department only |
| Leave-balance read | Yes | Yes | No | No |
| Field-work read/manage | Yes | No | Yes | No |
| Locations/geofence/face verification | Yes | No | Yes | No |
| Departments | Yes | No | No | Assigned department only |
| Reports | All reports | HR reports | Attendance reports | Assigned-department reports |
| Admin membership directory/status | Read; status changes require trusted backend | No | No | No |
| Audit logs | Read; backend append only | No | No | No |
| System security settings | Yes | No | No | No |
| Membership/workspace provisioning | Trusted process only | Trusted process only | Trusted process only | Trusted process only |

`department_manager` is not a workspace-wide data reader. Its membership must include a non-empty, trusted `departmentIds` assignment. Direct Rules checks for normalized records compare the record's `departmentId` (or its linked employee's department) with that membership scope. If source records do not yet have stable department IDs, the access is denied until the mapping exists; do not fall back to department names or unrestricted company-wide reads.

Sensitive or multi-document operations (Admin provisioning, employee/account linking, attendance corrections, leave review and balance changes, field-work assignment/session coordination, workplace/settings mutations, and audit append) use trusted backend functions. Backend handlers must authenticate the Firebase caller, load the current membership and workspace, enforce the same role/scope matrix, validate target-document ownership, and write audit events transactionally where the operation spans records. Admin SDK bypasses Firestore Rules, so backend checks are mandatory.

The Admin Management page currently displays only the signed-in, validated membership. It does not list other members or write status changes because no trusted Admin-management backend is connected. `AdminMembershipAuditEvent` defines actor, action, target UID, previous/new role, reason, and timestamp fields; it is a type contract only, not persisted audit history.

## Firestore data compatibility

Keep existing Android root collection names and document IDs during the initial compatibility rollout. Add `workspaceId: "nexora_main"` to new company-owned records and require it in the final Rules. Preserve Android field names/types and UIDs while adding adapters for Web normalized contracts; do not replace Android documents with Web-specific shapes.

The current Android models do not contain workspace IDs. Some user records also have a blank stored `uid` despite being stored under the Auth UID path. Android-owned `uid` relationships and existing IDs must be reconciled in a reviewed migration. Old Android `.set()` operations that omit the new workspace field can erase it, so compatible Android models/writers must be released before workspace-required Rules cutover.

No ownership migration or business collection integration is performed in this phase. The Web Admin continues to default to demo mode and does not connect business Firestore repositories. Production Rules and records remain untouched.

## Rules and overlap requirement

Use one complete unified Rules file in the Firebase project. Admin authorization derives from `admin_memberships/{request.auth.uid}` and the active fixed registry; it does not rely on `users.role`, a client-supplied workspace ID, route guards, or a broad project-wide Admin match. Client writes to `workspaces` and `admin_memberships` remain denied. Every business document must match `nexora_main`; employee reads/writes must also match authenticated UID and allowed field/state transitions.

Firestore `allow` clauses are additive. A deny in a new match does not revoke a broad allow in the existing Android rules. Review and replace the entire deployed Rules file after Android compatibility is tested; never append a restrictive block and assume it narrows old grants.

The separate `firestore.workspace-proposed.rules` is a review draft only. It remains incompatible with the current Android paths/schema and is not deployable. See the report suite for the migration and test gates. Emulator Rules tests have not been executed.
