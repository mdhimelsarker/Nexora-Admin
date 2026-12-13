import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_PAGE_PATHS,
  ADMIN_PERMISSIONS,
  ADMIN_PERMISSION_MATRIX,
  ADMIN_ROLES,
  canAccessAdminPath,
  canPerformAdminPermission,
  hasValidDepartmentScope,
  isAdminRole,
} from '../src/auth/roles.ts'

const expectedRoutes = {
  super_admin: [...ADMIN_PAGE_PATHS],
  hr_admin: ['/', '/employees', '/attendance', '/leave', '/reports'],
  attendance_admin: [
    '/',
    '/attendance',
    '/locations',
    '/geofence',
    '/field-work',
    '/face-verification',
    '/reports',
  ],
  department_manager: [
    '/',
    '/employees',
    '/attendance',
    '/leave',
    '/reports',
    '/departments',
  ],
}

const expectedPermissions = {
  super_admin: [...ADMIN_PERMISSIONS],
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

test('all 13 existing Admin routes remain and Admin Management is added separately', () => {
  assert.deepEqual(ADMIN_PAGE_PATHS, [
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
  ])
})

test('only the four approved Admin roles are recognized', () => {
  assert.deepEqual(ADMIN_ROLES, [
    'super_admin',
    'hr_admin',
    'attendance_admin',
    'department_manager',
  ])
  for (const role of ADMIN_ROLES) assert.equal(isAdminRole(role), true)
  for (const unsupported of ['admin', 'platform_owner', 'auditor', 'employee']) {
    assert.equal(isAdminRole(unsupported), false)
  }
})

test('every role has the expected route access and unauthorized routes are denied', () => {
  for (const role of ADMIN_ROLES) {
    const expected = new Set(expectedRoutes[role])
    for (const path of ADMIN_PAGE_PATHS) {
      assert.equal(canAccessAdminPath(role, path), expected.has(path), `${role} ${path}`)
    }
    assert.equal(canAccessAdminPath(role, '/not-a-route'), false)
  }
})

test('every role has the expected action permissions', () => {
  for (const role of ADMIN_ROLES) {
    const expected = new Set(expectedPermissions[role])
    assert.deepEqual([...ADMIN_PERMISSION_MATRIX[role]], [...expectedPermissions[role]])
    for (const permission of ADMIN_PERMISSIONS) {
      assert.equal(
        canPerformAdminPermission(role, permission),
        expected.has(permission),
        `${role} ${permission}`,
      )
    }
  }
})

test('only Super Admin can access membership management and security controls', () => {
  assert.equal(ADMIN_PERMISSIONS.includes('admin_memberships.role.manage'), false)
  for (const role of ADMIN_ROLES) {
    const isSuperAdmin = role === 'super_admin'
    assert.equal(canAccessAdminPath(role, '/admin-management'), isSuperAdmin)
    assert.equal(canAccessAdminPath(role, '/settings'), isSuperAdmin)
    assert.equal(canAccessAdminPath(role, '/audit-logs'), isSuperAdmin)
    assert.equal(
      canPerformAdminPermission(role, 'admin_memberships.status.manage'),
      isSuperAdmin,
    )
    assert.equal(
      canPerformAdminPermission(role, 'settings.security.manage'),
      isSuperAdmin,
    )
  }
})

test('department managers have only assigned-department permissions', () => {
  assert.equal(canPerformAdminPermission('department_manager', 'employees.read'), false)
  assert.equal(canPerformAdminPermission('department_manager', 'attendance.read'), false)
  assert.equal(canPerformAdminPermission('department_manager', 'leaves.read'), false)
  assert.equal(canPerformAdminPermission('department_manager', 'employees.read_assigned_department'), true)
  assert.equal(canPerformAdminPermission('department_manager', 'leaves.review_assigned_department'), true)
})

test('department-manager membership requires a non-empty trusted scope', () => {
  assert.equal(hasValidDepartmentScope('department_manager', undefined), false)
  assert.equal(hasValidDepartmentScope('department_manager', []), false)
  assert.equal(hasValidDepartmentScope('department_manager', ['']), false)
  assert.equal(hasValidDepartmentScope('department_manager', ['   ']), false)
  assert.equal(hasValidDepartmentScope('department_manager', ['dept-hr']), true)
  assert.equal(hasValidDepartmentScope('hr_admin', undefined), true)
  assert.equal(hasValidDepartmentScope('hr_admin', []), false)
})
