import type { AdminRole } from './types'

export const ADMIN_ROLES = [
  'super_admin',
  'hr_admin',
  'attendance_admin',
  'department_manager',
] as const satisfies readonly AdminRole[]

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  hr_admin: 'HR Admin',
  attendance_admin: 'Attendance Admin',
  department_manager: 'Department Manager',
}

export const ADMIN_ROLE_SUMMARIES: Record<AdminRole, string> = {
  super_admin: 'Full workspace administration, with privileged membership and security changes kept backend-only.',
  hr_admin: 'Employee management, attendance visibility, leave decisions, balances, and HR reports.',
  attendance_admin: 'Attendance review and corrections, field monitoring, and attendance reports.',
  department_manager: 'Read and review access limited to trusted department assignments.',
}

export const ADMIN_PERMISSIONS = [
  'workspace.read',
  'dashboard.read',
  'employees.read',
  'employees.read_attendance_context',
  'employees.read_assigned_department',
  'employees.manage',
  'attendance.read',
  'attendance.read_assigned_department',
  'attendance.correct',
  'leaves.read',
  'leaves.read_assigned_department',
  'leaves.review',
  'leaves.review_assigned_department',
  'leave_balances.read',
  'field_work.read',
  'field_work.read_assigned_department',
  'field_work.manage',
  'locations.read',
  'geofence.manage',
  'face_verification.read',
  'reports.hr.read',
  'reports.attendance.read',
  'reports.department.read',
  'departments.read',
  'departments.read_assigned',
  'departments.manage',
  'notifications.read',
  'notifications.manage',
  'audit_logs.read',
  'settings.security.manage',
  'admin_memberships.read',
  'admin_memberships.status.manage',
] as const

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number]

export const ADMIN_PAGE_PATHS = [
  '/',
  '/employees',
  '/attendance',
  '/locations',
  '/geofence',
  '/field-work',
  '/leave',
  '/face-verification',
  '/reports',
  '/departments',
  '/notifications',
  '/audit-logs',
  '/settings',
  '/admin-management',
] as const

export type AdminPagePath = (typeof ADMIN_PAGE_PATHS)[number]

export const ADMIN_PERMISSION_MATRIX: Readonly<Record<AdminRole, readonly AdminPermission[]>> = {
  super_admin: ADMIN_PERMISSIONS,
  hr_admin: [
    'workspace.read',
    'dashboard.read',
    'employees.read',
    'employees.manage',
    'attendance.read',
    'leaves.read',
    'leaves.review',
    'leave_balances.read',
    'reports.hr.read',
  ],
  attendance_admin: [
    'workspace.read',
    'dashboard.read',
    'employees.read_attendance_context',
    'attendance.read',
    'attendance.correct',
    'field_work.read',
    'field_work.manage',
    'locations.read',
    'geofence.manage',
    'face_verification.read',
    'reports.attendance.read',
  ],
  department_manager: [
    'workspace.read',
    'dashboard.read',
    'employees.read_assigned_department',
    'attendance.read_assigned_department',
    'leaves.read_assigned_department',
    'leaves.review_assigned_department',
    'reports.department.read',
    'departments.read_assigned',
  ],
}

export const ADMIN_ROUTE_PERMISSIONS: Readonly<Record<AdminPagePath, readonly AdminPermission[]>> = {
  '/': ['dashboard.read'],
  '/employees': ['employees.read', 'employees.read_assigned_department'],
  '/attendance': ['attendance.read', 'attendance.read_assigned_department'],
  '/locations': ['locations.read'],
  '/geofence': ['geofence.manage'],
  '/field-work': ['field_work.read', 'field_work.read_assigned_department'],
  '/leave': ['leaves.read', 'leaves.read_assigned_department'],
  '/face-verification': ['face_verification.read'],
  '/reports': ['reports.hr.read', 'reports.attendance.read', 'reports.department.read'],
  '/departments': ['departments.read', 'departments.read_assigned'],
  '/notifications': ['notifications.read'],
  '/audit-logs': ['audit_logs.read'],
  '/settings': ['settings.security.manage'],
  '/admin-management': ['admin_memberships.read'],
}

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && ADMIN_ROLES.some((role) => role === value)
}

export function hasValidDepartmentScope(
  role: AdminRole,
  departmentIds: unknown,
): departmentIds is string[] | undefined {
  if (departmentIds === undefined) return role !== 'department_manager'
  return Array.isArray(departmentIds)
    && departmentIds.length > 0
    && departmentIds.every((departmentId) => typeof departmentId === 'string' && departmentId.trim().length > 0)
}

export function canAccessAdminPath(role: AdminRole, path: string): boolean {
  const adminPath = ADMIN_PAGE_PATHS.find((candidate) => candidate === path)
  if (!adminPath) return false
  const requiredPermissions = ADMIN_ROUTE_PERMISSIONS[adminPath]
  return requiredPermissions.some((permission) => canPerformAdminPermission(role, permission))
}

export function canPerformAdminPermission(role: AdminRole, permission: AdminPermission): boolean {
  return ADMIN_PERMISSION_MATRIX[role].includes(permission)
}
