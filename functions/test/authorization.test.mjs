import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hasDepartmentScope,
  hasPermission,
  isValidDepartmentScope,
  validateMembership,
} from '../lib/authorization.js'

const activeWorkspace = { workspaceId: 'nexora_main', status: 'active' }

test('requires a matching active membership and actual active fixed workspace', () => {
  const membership = {
    uid: 'admin-1',
    workspaceId: 'nexora_main',
    role: 'hr_admin',
    status: 'active',
  }
  assert.equal(validateMembership('admin-1', 'admin-1', membership, activeWorkspace), true)
  assert.equal(validateMembership('other', 'admin-1', membership, activeWorkspace), false)
  assert.equal(validateMembership('admin-1', 'admin-1', { ...membership, uid: 'other' }, activeWorkspace), false)
  assert.equal(validateMembership('admin-1', 'admin-1', { ...membership, status: 'disabled' }, activeWorkspace), false)
  assert.equal(validateMembership('admin-1', 'admin-1', membership, undefined), false)
  assert.equal(validateMembership('admin-1', 'admin-1', membership, { ...activeWorkspace, status: 'disabled' }), false)
  assert.equal(validateMembership('admin-1', 'admin-1', membership, { ...activeWorkspace, workspaceId: 'other' }), false)
  assert.equal(validateMembership(undefined, 'admin-1', membership, activeWorkspace), false)
})

test('accepts only the four supported roles and gives no frontend role authority', () => {
  const base = { uid: 'a', workspaceId: 'nexora_main', status: 'active' }
  for (const role of ['super_admin', 'hr_admin', 'attendance_admin']) {
    assert.equal(validateMembership('a', 'a', { ...base, role }, activeWorkspace), true)
  }
  assert.equal(validateMembership('a', 'a', { ...base, role: 'employee' }, activeWorkspace), false)
  assert.equal(hasPermission('hr_admin', 'leaves.review'), true)
  assert.equal(hasPermission('hr_admin', 'employees.read'), true)
  assert.equal(hasPermission('hr_admin', 'leave_balances.read'), true)
  assert.equal(hasPermission('hr_admin', 'field_work.read'), false)
  assert.equal(hasPermission('hr_admin', 'admin_memberships.role.manage'), false)
  assert.equal(hasPermission('attendance_admin', 'attendance.correct'), true)
  assert.equal(hasPermission('attendance_admin', 'attendance.read'), true)
  assert.equal(hasPermission('attendance_admin', 'field_work.read'), true)
  assert.equal(hasPermission('attendance_admin', 'employees.read'), false)
  assert.equal(hasPermission('attendance_admin', 'leaves.read'), false)
  assert.equal(hasPermission('attendance_admin', 'leaves.review'), false)
  assert.equal(hasPermission('attendance_admin', 'leave_balances.read'), false)
  assert.equal(hasPermission('department_manager', 'leaves.review_assigned_department'), true)
  assert.equal(hasPermission('department_manager', 'employees.read'), true)
  assert.equal(hasPermission('department_manager', 'attendance.read'), true)
  assert.equal(hasPermission('department_manager', 'leaves.read'), true)
  assert.equal(hasPermission('department_manager', 'leaves.review'), false)
  assert.equal(hasPermission('department_manager', 'attendance.correct'), false)
  assert.equal(hasPermission('department_manager', 'leave_balances.read'), false)
  assert.equal(hasPermission('department_manager', 'field_work.read'), false)
  assert.equal(hasPermission('super_admin', 'admin_memberships.scope.manage'), true)
})

test('requires trusted non-empty and unique department scope', () => {
  assert.equal(isValidDepartmentScope(['dept-1']), true)
  assert.equal(isValidDepartmentScope([]), false)
  assert.equal(isValidDepartmentScope(['dept-1', 'dept-1']), false)
  assert.equal(isValidDepartmentScope(['  ']), false)
  assert.equal(isValidDepartmentScope(['dept/other']), false)
  assert.equal(validateMembership(
    'manager',
    'manager',
    { uid: 'manager', workspaceId: 'nexora_main', role: 'department_manager', status: 'active' },
    activeWorkspace,
  ), false)
  const manager = {
    uid: 'manager',
    workspaceId: 'nexora_main',
    role: 'department_manager',
    status: 'active',
    departmentIds: ['dept-1'],
  }
  assert.equal(validateMembership('manager', 'manager', manager, activeWorkspace), true)
  assert.equal(hasDepartmentScope(manager, 'dept-1'), true)
  assert.equal(hasDepartmentScope(manager, 'dept-2'), false)
})
