import type { User } from 'firebase/auth'
import type { WORKSPACE_ID } from './workspace'

export type AdminRole =
  | 'super_admin'
  | 'hr_admin'
  | 'attendance_admin'
  | 'department_manager'

export type MembershipStatus = 'active' | 'disabled'

export interface AdminMembership {
  uid: string
  email: string
  displayName: string
  role: AdminRole
  workspaceId: typeof WORKSPACE_ID
  departmentIds?: string[]
  status: MembershipStatus
  createdAt: string
  updatedAt: string
  photoURL: string | null
}

export type AdminMembershipAuditAction =
  | 'admin_membership.status_changed'
  | 'admin_membership.role_changed'

export interface AdminMembershipAuditEvent {
  actorUid: string
  action: AdminMembershipAuditAction
  targetAdminUid: string
  previousRole: AdminRole
  newRole: AdminRole
  reason: string
  timestamp: string
  previousStatus?: MembershipStatus
  newStatus?: MembershipStatus
}

export type AuthStatus = 'loading' | 'signedOut' | 'authenticated' | 'denied' | 'error'

export interface AdminAuthState {
  status: AuthStatus
  user: User | null
  membership: AdminMembership | null
  error: string | null
}
