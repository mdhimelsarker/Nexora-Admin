import assert from 'node:assert/strict'
import test from 'node:test'
import { FieldPath } from 'firebase-admin/firestore'
import {
  sanitizeAttendance,
  sanitizeEmployee,
  sanitizeFieldWork,
  sanitizeLeave,
  sanitizeLeaveBalance,
} from '../lib/sanitizers.js'
import {
  getDashboardSummary,
  listAttendanceRecords,
  listEmployeeDirectory,
  listEmployeeLeaveBalances,
  listFieldWorkRecords,
  listLeaveRequests,
} from '../lib/operations.js'

function createInMemoryDb(seed) {
  const store = new Map()
  for (const [path, data] of Object.entries(seed)) {
    store.set(path, structuredClone(data))
  }

  function makeDocSnapshot(path, data, selectedFields) {
    const exists = data !== undefined
    let projected = exists ? structuredClone(data) : undefined
    if (exists && selectedFields && selectedFields.length > 0) {
      const next = {}
      for (const field of selectedFields) {
        if (field in projected) next[field] = projected[field]
      }
      projected = next
    }
    const id = path.split('/').pop()
    return {
      id,
      exists,
      data: () => (projected ? structuredClone(projected) : undefined),
      get: (field) => (projected ? projected[field] : undefined),
    }
  }

  function makeDocRef(path) {
    return { _type: 'doc', path }
  }

  function makeQuery(collectionName, state = {
    filters: [],
    orderBys: [],
    limitCount: null,
    afterCursor: null,
    selectedFields: null,
  }) {
    const q = {
      _type: 'query',
      collectionName,
      state,
      where(field, op, value) {
        return makeQuery(collectionName, {
          ...state,
          filters: [...state.filters, { field, op, value }],
        })
      },
      orderBy(field, direction = 'asc') {
        return makeQuery(collectionName, {
          ...state,
          orderBys: [...state.orderBys, { field, direction }],
        })
      },
      limit(count) {
        return makeQuery(collectionName, { ...state, limitCount: count })
      },
      startAfter(cursor) {
        const cursorId = typeof cursor === 'string' ? cursor : cursor?.id
        return makeQuery(collectionName, { ...state, afterCursor: cursorId })
      },
      select(...fields) {
        return makeQuery(collectionName, { ...state, selectedFields: fields })
      },
    }
    return q
  }

  function evalQuery(q) {
    let entries = []
    const prefix = `${q.collectionName}/`
    for (const [path, data] of store.entries()) {
      if (!path.startsWith(prefix)) continue
      const id = path.slice(prefix.length)
      if (id.includes('/')) continue
      entries.push({ id, path, data })
    }

    for (const { field, op, value } of q.state.filters) {
      const isDocId = field instanceof FieldPath || field === '__name__'
      entries = entries.filter(({ id, data }) => {
        const actual = isDocId ? id : data[field]
        if (op === '==') return actual === value
        if (op === '>=') return actual >= value
        if (op === '<=') return actual <= value
        if (op === 'in') return Array.isArray(value) && value.includes(actual)
        return false
      })
    }

    if (q.state.orderBys.length > 0) {
      entries.sort((a, b) => {
        for (const { field, direction } of q.state.orderBys) {
          const isDocId = field instanceof FieldPath || field === '__name__'
          const av = isDocId ? a.id : (a.data[field] ?? '')
          const bv = isDocId ? b.id : (b.data[field] ?? '')
          if (av === bv) continue
          const cmp = av < bv ? -1 : 1
          return direction === 'desc' ? -cmp : cmp
        }
        return 0
      })
    }

    if (q.state.afterCursor) {
      const idx = entries.findIndex((entry) => entry.id === q.state.afterCursor)
      if (idx >= 0) entries = entries.slice(idx + 1)
    }

    if (q.state.limitCount !== null) {
      entries = entries.slice(0, q.state.limitCount)
    }

    const docs = entries.map((entry) => makeDocSnapshot(entry.path, entry.data, q.state.selectedFields))
    return { docs, size: docs.length }
  }

  return {
    doc: (path) => makeDocRef(path),
    collection: (name) => makeQuery(name),
    async runTransaction(callback) {
      const transaction = {
        async get(target) {
          if (target._type === 'doc') {
            return makeDocSnapshot(target.path, store.get(target.path))
          }
          return evalQuery(target)
        },
      }
      return callback(transaction)
    },
  }
}

test('sanitizers strip biometric vectors, private URLs, and credentials while supporting legacy AttendFlow records', () => {
  const legacyUser = {
    uid: 'user-1',
    employeeId: 'D123743',
    name: 'Himel',
    email: 'himel@example.test',
    phone: '01521793798',
    department: 'IT',
    joiningDate: '2026-12-13',
    role: 'employee',
    active: true,
    isFaceRegistered: true,
    faceFeatureVector: [0.12, 0.34, 0.56],
    faceImageUrl: 'https://private.example/face.jpg',
    profileImageUrl: 'https://private.example/avatar.jpg',
    password: 'secret',
    token: 'private-token',
  }

  const sanitized = sanitizeEmployee('user-1', legacyUser, {
    minimal: false,
    includeLegacyMetadata: true,
  })
  assert.ok(sanitized)
  assert.equal(sanitized.isActive, true)
  assert.equal(sanitized.department, 'IT')
  assert.equal(sanitized.faceRegistered, true)
  assert.equal(sanitized.ownershipScope, 'legacy_unscoped')
  for (const forbidden of ['faceFeatureVector', 'faceImageUrl', 'profileImageUrl', 'password', 'token']) {
    assert.equal(forbidden in sanitized, false)
  }

  const minimal = sanitizeEmployee('user-1', legacyUser, { minimal: true })
  assert.deepEqual(Object.keys(minimal).sort(), ['departmentId', 'employeeId', 'isActive', 'name', 'uid'])

  const olderUserWithoutActive = {
    uid: 'user-2',
    employeeId: '22301063',
    name: 'Older Employee',
    department: 'CSE',
    role: 'employee',
    faceRegistered: false,
  }
  const olderSanitized = sanitizeEmployee('user-2', olderUserWithoutActive, {
    minimal: false,
    includeLegacyMetadata: true,
  })
  assert.equal(olderSanitized?.isActive, true)
  assert.equal(olderSanitized?.faceRegistered, false)

  assert.equal(sanitizeEmployee('user-3', { ...legacyUser, uid: 'user-3', workspaceId: 'other' }, { minimal: false }), null)
  assert.equal(sanitizeEmployee('user-4', { ...legacyUser, uid: 'user-4', role: 'admin' }, { minimal: false }), null)

  const attendance = sanitizeAttendance('att-1', {
    uid: 'user-1',
    date: '2026-12-13',
    status: 'Half-Day',
    late: true,
    earlyDeparture: false,
    workplaceId: 'BRAC_UNIVERSITY_MAIN',
    workplaceName: 'BRAC University - Main Campus',
  }, { uid: 'user-1', employeeId: 'D123743', name: 'Himel', department: 'IT', departmentId: '' })
  assert.equal(attendance?.status, 'Half-day')
  assert.equal(attendance?.late, true)
  assert.equal(attendance?.ownershipScope, 'legacy_unscoped')

  const leave = sanitizeLeave('leave-1', {
    uid: 'user-1',
    leaveType: 'Sick',
    startDate: '2026-12-13',
    endDate: '2026-12-15',
    durationDays: 3,
    status: 'Pending',
    supportingDocumentRef: 'leaves/private/doc.pdf',
  })
  assert.equal(leave?.hasSupportingDocument, true)
  assert.equal('supportingDocumentRef' in leave, false)

  const balance = sanitizeLeaveBalance('user-1', {
    uid: 'user-1',
    annualTotal: 15,
    annualUsed: 2,
    casualTotal: 12,
    casualUsed: 1,
    sickTotal: 10,
    sickUsed: 0,
  })
  assert.equal(balance?.annualTotal, 15)
  assert.equal(sanitizeLeaveBalance('user-1', { uid: 'other' }), null)

  const olderFieldWork = sanitizeFieldWork('fw-old', {
    fieldWorkId: 'fw-old',
    uid: 'user-1',
    taskDescription: 'work',
    status: 'Active',
    startTime: '2026-12-05 20:22:53',
    endTime: '',
    duration: '0 hrs 0 mins',
    routeCoordinates: [
      { latitude: 23.7744, longitude: 90.425, extraPrivate: 'strip-me' },
      { latitude: 999, longitude: 90.425 },
    ],
  })
  assert.equal(olderFieldWork?.taskTitle, 'work')
  assert.deepEqual(olderFieldWork?.route, [{ latitude: 23.7744, longitude: 90.425 }])
  assert.deepEqual(olderFieldWork?.start, { latitude: 23.7744, longitude: 90.425 })
})

test('read-only backend operations enforce server authorization, scope, and sanitization', async () => {
  const db = createInMemoryDb({
    'workspaces/nexora_main': { workspaceId: 'nexora_main', status: 'active' },
    'admin_memberships/super-1': { uid: 'super-1', workspaceId: 'nexora_main', role: 'super_admin', status: 'active' },
    'admin_memberships/hr-1': { uid: 'hr-1', workspaceId: 'nexora_main', role: 'hr_admin', status: 'active' },
    'admin_memberships/att-1': { uid: 'att-1', workspaceId: 'nexora_main', role: 'attendance_admin', status: 'active' },
    'admin_memberships/mgr-1': {
      uid: 'mgr-1',
      workspaceId: 'nexora_main',
      role: 'department_manager',
      status: 'active',
      departmentIds: ['dept-it'],
    },
    'departments/dept-it': { workspaceId: 'nexora_main', status: 'active' },
    'users/emp-legacy': {
      uid: 'emp-legacy',
      employeeId: 'D123743',
      name: 'Himel',
      email: 'himel@example.test',
      phone: '01521793798',
      department: 'IT',
      joiningDate: '2026-12-13',
      role: 'employee',
      active: true,
      isFaceRegistered: true,
      faceFeatureVector: [0.1, 0.2],
      faceImageUrl: 'private-url',
    },
    'users/emp-scoped': {
      uid: 'emp-scoped',
      employeeId: 'NX-200',
      name: 'Scoped Employee',
      email: 'scoped@example.test',
      departmentId: 'dept-it',
      workspaceId: 'nexora_main',
      role: 'employee',
      isActive: true,
      faceFeatureVector: [0.9],
    },
    'users/emp-foreign': {
      uid: 'emp-foreign',
      employeeId: 'F-1',
      name: 'Foreign',
      workspaceId: 'other_company',
      role: 'employee',
      isActive: true,
    },
    'attendance/att-1': {
      attendanceId: 'att-1',
      uid: 'emp-legacy',
      date: '2026-12-13',
      checkInTime: '09:15:00',
      checkOutTime: '17:30:00',
      status: 'Half-Day',
      late: false,
      earlyDeparture: true,
      workplaceName: 'BRAC University - Main Campus',
    },
    'leaves/leave-1': {
      leaveId: 'leave-1',
      uid: 'emp-legacy',
      employeeName: 'Himel',
      leaveType: 'Sick',
      startDate: '2026-12-13',
      endDate: '2026-12-15',
      durationDays: 3,
      reason: 'sick',
      status: 'Pending',
      appliedAt: '2026-12-12 22:31:54',
      appliedTimestamp: 1797093114806,
      supportingDocumentRef: 'private-ref',
    },
    'leave_balances/emp-legacy': {
      uid: 'emp-legacy',
      annualTotal: 15,
      annualUsed: 1,
      casualTotal: 12,
      casualUsed: 0,
      sickTotal: 10,
      sickUsed: 0,
    },
    'field_work/fw-1': {
      fieldWorkId: 'fw-1',
      uid: 'emp-legacy',
      taskDescription: 'Site inspection',
      status: 'Active',
      startTime: '2026-12-13 10:00:00',
      endTime: '',
      duration: '0 hrs 0 mins',
      routeCoordinates: [{ latitude: 23.774, longitude: 90.425 }],
    },
  })

  // Employee directory
  const hrEmployees = await listEmployeeDirectory(db, 'hr-1', {})
  assert.equal(hrEmployees.employees.length, 2)
  assert.equal(hrEmployees.employees.some((e) => e.uid === 'emp-foreign'), false)
  for (const emp of hrEmployees.employees) {
    assert.equal('faceFeatureVector' in emp, false)
    assert.equal('faceImageUrl' in emp, false)
  }

  const mgrEmployees = await listEmployeeDirectory(db, 'mgr-1', { departmentId: 'dept-it' })
  assert.deepEqual(mgrEmployees.employees.map((e) => e.uid), ['emp-scoped'])

  await assert.rejects(listEmployeeDirectory(db, 'att-1', {}), /Role does not permit/)
  await assert.rejects(listEmployeeDirectory(db, undefined, {}), /Authentication is required/)

  // Attendance
  const attResult = await listAttendanceRecords(db, 'att-1', { startDate: '2026-12-13', endDate: '2026-12-13' })
  assert.equal(attResult.records.length, 1)
  assert.equal(attResult.records[0].status, 'Half-day')
  assert.equal(attResult.records[0].employeeName, 'Himel')
  assert.equal(attResult.records[0].ownershipScope, 'legacy_unscoped')

  // Leaves & Balances
  const leavesResult = await listLeaveRequests(db, 'hr-1', { status: 'Pending' })
  assert.equal(leavesResult.leaves.length, 1)
  assert.equal(leavesResult.leaves[0].hasSupportingDocument, true)
  await assert.rejects(listLeaveRequests(db, 'att-1', {}), /Role does not permit/)

  const balancesResult = await listEmployeeLeaveBalances(db, 'hr-1', {})
  assert.equal(balancesResult.balances.length, 1)
  assert.equal(balancesResult.balances[0].annualTotal - balancesResult.balances[0].annualUsed, 14)
  await assert.rejects(listEmployeeLeaveBalances(db, 'att-1', {}), /Role does not permit/)
  await assert.rejects(listEmployeeLeaveBalances(db, 'mgr-1', {}), /Role does not permit/)

  // Field work
  const fwResult = await listFieldWorkRecords(db, 'att-1', { status: 'Active' })
  assert.equal(fwResult.fieldWork.length, 1)
  assert.equal(fwResult.fieldWork[0].taskTitle, 'Site inspection')
  await assert.rejects(listFieldWorkRecords(db, 'hr-1', {}), /Role does not permit/)

  // Dashboard summary respects role isolation
  const attDashboard = await getDashboardSummary(db, 'att-1', { date: '2026-12-13' })
  assert.equal(attDashboard.pendingLeavesCount, null)
  assert.deepEqual(attDashboard.pendingLeaves, [])
  assert.equal(attDashboard.activeFieldWorkCount, 1)

  const hrDashboard = await getDashboardSummary(db, 'hr-1', { date: '2026-12-13' })
  assert.equal(hrDashboard.pendingLeavesCount, 1)
  assert.equal(hrDashboard.activeFieldWorkCount, null)
  assert.equal(hrDashboard.totalEmployees, 2)
  assert.equal(hrDashboard.hasLegacyUnscopedRecords, true)

  const mgrDashboard = await getDashboardSummary(db, 'mgr-1', { date: '2026-12-13' })
  assert.equal(mgrDashboard.totalEmployees, 1)
  assert.equal(mgrDashboard.hasLegacyUnscopedRecords, false)

  // Super admin access across all read endpoints
  const superEmployees = await listEmployeeDirectory(db, 'super-1', {})
  assert.equal(superEmployees.employees.length, 2)
  assert.equal((await listAttendanceRecords(db, 'super-1', {})).records.length, 1)
  assert.equal((await listLeaveRequests(db, 'super-1', {})).leaves.length, 1)
  assert.equal((await listEmployeeLeaveBalances(db, 'super-1', {})).balances.length, 1)
  assert.equal((await listFieldWorkRecords(db, 'super-1', {})).fieldWork.length, 1)
  const superDash = await getDashboardSummary(db, 'super-1', { date: '2026-12-13' })
  assert.equal(superDash.pendingLeavesCount, 1)
  assert.equal(superDash.activeFieldWorkCount, 1)
})

test('membership, workspace, department scope, and input validation boundaries are enforced', async () => {
  const baseSeed = {
    'workspaces/nexora_main': { workspaceId: 'nexora_main', status: 'active' },
    'departments/dept-it': { workspaceId: 'nexora_main', status: 'active' },
    'departments/dept-sales': { workspaceId: 'nexora_main', status: 'active' },
    'admin_memberships/super-1': { uid: 'super-1', workspaceId: 'nexora_main', role: 'super_admin', status: 'active' },
    'admin_memberships/disabled-1': { uid: 'disabled-1', workspaceId: 'nexora_main', role: 'hr_admin', status: 'disabled' },
    'admin_memberships/wrong-ws': { uid: 'wrong-ws', workspaceId: 'other_ws', role: 'hr_admin', status: 'active' },
    'admin_memberships/mgr-no-dept': { uid: 'mgr-no-dept', workspaceId: 'nexora_main', role: 'department_manager', status: 'active' },
    'admin_memberships/mgr-empty-dept': {
      uid: 'mgr-empty-dept',
      workspaceId: 'nexora_main',
      role: 'department_manager',
      status: 'active',
      departmentIds: [],
    },
    'admin_memberships/mgr-it': {
      uid: 'mgr-it',
      workspaceId: 'nexora_main',
      role: 'department_manager',
      status: 'active',
      departmentIds: ['dept-it'],
    },
    'users/legacy-admin': {
      uid: 'legacy-admin',
      employeeId: 'ADM-1',
      name: 'Legacy Android Admin',
      role: 'admin',
      active: true,
    },
  }

  const db = createInMemoryDb(baseSeed)

  for (const fn of [
    (uid) => listEmployeeDirectory(db, uid, {}),
    (uid) => listAttendanceRecords(db, uid, {}),
    (uid) => listLeaveRequests(db, uid, {}),
    (uid) => listEmployeeLeaveBalances(db, uid, {}),
    (uid) => listFieldWorkRecords(db, uid, {}),
    (uid) => getDashboardSummary(db, uid, {}),
  ]) {
    await assert.rejects(fn(undefined), /Authentication is required/)
    await assert.rejects(fn('missing-uid'), /Active membership/)
    await assert.rejects(fn('disabled-1'), /Active membership/)
    await assert.rejects(fn('wrong-ws'), /Active membership/)
    await assert.rejects(fn('legacy-admin'), /Active membership/)
    await assert.rejects(fn('mgr-no-dept'), /Active membership/)
    await assert.rejects(fn('mgr-empty-dept'), /Active membership/)
  }

  // Manager missing or unauthorized department scope
  await assert.rejects(listEmployeeDirectory(db, 'mgr-it', {}), /Department scope/)
  await assert.rejects(listEmployeeDirectory(db, 'mgr-it', { departmentId: 'dept-sales' }), /Department scope/)
  await assert.rejects(listAttendanceRecords(db, 'mgr-it', {}), /Department scope/)
  await assert.rejects(listAttendanceRecords(db, 'mgr-it', { departmentId: 'dept-sales' }), /Department scope/)
  await assert.rejects(listLeaveRequests(db, 'mgr-it', {}), /Department scope/)
  await assert.rejects(listLeaveRequests(db, 'mgr-it', { departmentId: 'dept-sales' }), /Department scope/)

  // Invalid inputs
  await assert.rejects(listAttendanceRecords(db, 'super-1', { startDate: '2026-12-20', endDate: '2026-12-10' }), /startDate cannot be after endDate/)
  await assert.rejects(listAttendanceRecords(db, 'super-1', { startDate: 'bad-date' }), /YYYY-MM-DD/)
  await assert.rejects(listEmployeeDirectory(db, 'super-1', { extraField: true }), /unsupported fields/)
  await assert.rejects(listEmployeeLeaveBalances(db, 'super-1', { pageSize: 101 }), /pageSize must be/)

  // Inactive workspace denies even super_admin
  const inactiveWsDb = createInMemoryDb({
    ...baseSeed,
    'workspaces/nexora_main': { workspaceId: 'nexora_main', status: 'disabled' },
  })
  await assert.rejects(listEmployeeDirectory(inactiveWsDb, 'super-1', {}), /Active membership/)
  await assert.rejects(getDashboardSummary(inactiveWsDb, 'super-1', {}), /Active membership/)

  // Missing workspace denies even super_admin
  const missingWsSeed = { ...baseSeed }
  delete missingWsSeed['workspaces/nexora_main']
  const missingWsDb = createInMemoryDb(missingWsSeed)
  await assert.rejects(listEmployeeDirectory(missingWsDb, 'super-1', {}), /Active membership/)
})

test('all 11 Cloud Function exports are v2 callables and strip private credential fields', async () => {
  const indexModule = await import('../lib/index.js')
  const expectedExports = [
    'listAdmins',
    'listEmployees',
    'listAttendance',
    'listLeaves',
    'listLeaveBalances',
    'listFieldWork',
    'getDashboardStats',
    'provisionAdmin',
    'updateAdmin',
    'correctAttendanceRecord',
    'decideLeaveRequest',
  ]
  for (const name of expectedExports) {
    const fn = indexModule[name]
    assert.equal(typeof fn, 'function', `${name} must be exported`)
    assert.equal(fn.__endpoint?.platform, 'gcfv2', `${name} must be gcfv2`)
    assert.ok(fn.__endpoint?.callableTrigger, `${name} must be callable`)
  }

  const sanitized = sanitizeEmployee('u1', {
    uid: 'u1',
    employeeId: 'E1',
    name: 'Test',
    role: 'employee',
    active: true,
    faceFeatureVector: [1, 2],
    faceImageUrl: 'x',
    profileImageUrl: 'y',
    password: 'p',
    passwordHash: 'ph',
    token: 't',
    fcmToken: 'fcm',
    refreshToken: 'rt',
    idToken: 'it',
    secret: 's',
    privateKey: 'pk',
  }, { minimal: false, includeLegacyMetadata: true })
  assert.ok(sanitized)
  for (const key of [
    'faceFeatureVector',
    'faceImageUrl',
    'profileImageUrl',
    'password',
    'passwordHash',
    'token',
    'fcmToken',
    'refreshToken',
    'idToken',
    'secret',
    'privateKey',
  ]) {
    assert.equal(key in sanitized, false, `${key} must not be exposed`)
  }
})
