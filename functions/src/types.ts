export const ADMIN_ROLES = [
  'super_admin',
  'hr_admin',
  'attendance_admin',
  'department_manager',
] as const

export type AdminRole = (typeof ADMIN_ROLES)[number]

export const ADMIN_PERMISSIONS = [
  'employees.read',
  'admin_memberships.read',
  'admin_memberships.provision',
  'admin_memberships.status.manage',
  'admin_memberships.role.manage',
  'admin_memberships.scope.manage',
  'attendance.correct',
  'leaves.review',
  'leaves.review_assigned_department',
] as const

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]

export const ADMIN_PERMISSION_MATRIX: Readonly<Record<AdminRole, readonly AdminPermission[]>> = {
  super_admin: ADMIN_PERMISSIONS,
  hr_admin: ['employees.read', 'leaves.review'],
  attendance_admin: ['attendance.correct'],
  department_manager: ['employees.read', 'leaves.review_assigned_department'],
}

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && ADMIN_ROLES.some((role) => role === value)
}
