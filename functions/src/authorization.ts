import type { AdminRole, AdminPermission } from './types.js'
import { ADMIN_PERMISSION_MATRIX, isAdminRole } from './types.js'

export interface MembershipRecord {
  uid: string
  workspaceId: string
  role: AdminRole
  status: string
  displayName?: string
  departmentIds?: string[]
}

export interface WorkspaceRecord {
  workspaceId: string
  status: string
}

export function isValidDepartmentScope(value: unknown): value is string[] {
  return Array.isArray(value)
    && value.length > 0
    && value.every((id) =>
      typeof id === 'string'
      && id.trim().length > 0
      && id.length <= 128
      && !id.includes('/'))
    && new Set(value).size === value.length
}

export function validateMembership(
  authUid: string | undefined,
  membershipDocumentId: string,
  membership: Partial<MembershipRecord> | undefined,
  workspace: Partial<WorkspaceRecord> | undefined,
): membership is MembershipRecord {
  if (
    !authUid
    || !membership
    || !workspace
    || membershipDocumentId !== authUid
    || membership.uid !== authUid
    || membership.workspaceId !== 'nexora_main'
    || membership.status !== 'active'
    || !isAdminRole(membership.role)
    || workspace.workspaceId !== 'nexora_main'
    || workspace.status !== 'active'
  ) {
    return false
  }

  return membership.role !== 'department_manager'
    || isValidDepartmentScope(membership.departmentIds)
}

export function hasPermission(role: AdminRole, permission: AdminPermission): boolean {
  return ADMIN_PERMISSION_MATRIX[role].includes(permission)
}

export function hasDepartmentScope(membership: MembershipRecord, departmentId: unknown): boolean {
  return membership.role === 'department_manager'
    && isValidDepartmentScope(membership.departmentIds)
    && typeof departmentId === 'string'
    && membership.departmentIds.includes(departmentId)
}
