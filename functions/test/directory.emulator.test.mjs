import assert from 'node:assert/strict'
import test from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { listEmployeeDirectory } from '../lib/operations.js'

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST)

test('employee directory enforces roles, department scope, pagination, and projection', {
  skip: !emulatorAvailable && 'Firestore emulator host is not configured',
}, async () => {
  const suffix = Date.now().toString()
  const projectId = `nexora-directory-${suffix}`
  const app = initializeApp({ projectId }, `directory-${suffix}`)
  const db = getFirestore(app)
  const workspaceId = 'nexora_main'
  const department1 = `dept-1-${suffix}`
  const department2 = `dept-2-${suffix}`
  const uid = (name) => `${name}-${suffix}`
  const createdPaths = []
  const setDoc = async (path, data) => {
    createdPaths.push(path)
    await db.doc(path).set(data)
  }
  const membership = (name, role, departmentIds) => ({
    uid: uid(name),
    workspaceId,
    role,
    status: 'active',
    ...(departmentIds ? { departmentIds } : {}),
  })

  await setDoc(`workspaces/${workspaceId}`, {
    workspaceId,
    status: 'active',
  })
  await setDoc(`admin_memberships/${uid('super')}`, membership('super', 'super_admin'))
  await setDoc(`admin_memberships/${uid('hr')}`, membership('hr', 'hr_admin'))
  await setDoc(
    `admin_memberships/${uid('manager')}`,
    membership('manager', 'department_manager', [department1]),
  )
  await setDoc(
    `admin_memberships/${uid('attendance')}`,
    membership('attendance', 'attendance_admin'),
  )
  await setDoc(`departments/${department1}`, { workspaceId, status: 'active' })
  await setDoc(`departments/${department2}`, { workspaceId, status: 'active' })

  const employee = (id, name, departmentId, extra = {}) => ({
    uid: uid(id),
    employeeId: `ID-${id}`,
    name,
    email: `${id}@example.test`,
    phone: '5550100',
    departmentId,
    joiningDate: '2024-01-01',
    role: 'employee',
    isActive: true,
    workspaceId,
    faceFeatureVector: [0.1, 0.2, 0.3],
    faceImageUrl: 'private-face-image',
    ...extra,
  })
  await setDoc(`users/${uid('employee-a')}`, employee('employee-a', 'Employee A', department1))
  await setDoc(`users/${uid('employee-b')}`, employee('employee-b', 'Employee B', department1))
  await setDoc(`users/${uid('employee-c')}`, employee('employee-c', 'Employee C', department2))
  await setDoc(`users/${uid('foreign')}`, employee('foreign', 'Foreign', department1, { workspaceId: 'other' }))
  await setDoc(`users/${uid('legacy-admin')}`, employee('legacy-admin', 'Legacy Admin', department1, { role: 'admin' }))

  try {
    const superPage = await listEmployeeDirectory(db, uid('super'), { pageSize: 1 })
    assert.equal(superPage.employees.length, 1)
    assert.ok(superPage.nextPageToken)
    assert.equal('faceFeatureVector' in superPage.employees[0], false)
    assert.equal('faceImageUrl' in superPage.employees[0], false)
    assert.equal('email' in superPage.employees[0], true)
    const nextPage = await listEmployeeDirectory(db, uid('super'), {
      pageSize: 1,
      pageToken: superPage.nextPageToken,
    })
    assert.equal(nextPage.employees.length, 1)
    assert.notEqual(nextPage.employees[0].uid, superPage.employees[0].uid)

    const hrPage = await listEmployeeDirectory(db, uid('hr'), { departmentId: department2 })
    assert.deepEqual(hrPage.employees.map((entry) => entry.uid), [uid('employee-c')])
    assert.equal('email' in hrPage.employees[0], true)

    const managerPage = await listEmployeeDirectory(db, uid('manager'), { departmentId: department1 })
    assert.deepEqual(
      managerPage.employees.map((entry) => entry.uid).sort(),
      [uid('employee-a'), uid('employee-b')].sort(),
    )
    assert.deepEqual(Object.keys(managerPage.employees[0]).sort(), [
      'departmentId',
      'employeeId',
      'isActive',
      'name',
      'uid',
    ])
    await assert.rejects(
      listEmployeeDirectory(db, uid('manager'), { departmentId: department2 }),
      /Department scope/,
    )
    await assert.rejects(
      listEmployeeDirectory(db, uid('manager'), {}),
      /Department scope/,
    )
    await assert.rejects(
      listEmployeeDirectory(db, uid('attendance'), {}),
      /Role does not permit/,
    )
    await assert.rejects(
      listEmployeeDirectory(db, uid('missing'), {}),
      /Active membership/,
    )
    await assert.rejects(
      listEmployeeDirectory(db, uid('hr'), { pageSize: 101 }),
      /pageSize must be an integer/,
    )
  } finally {
    await Promise.all(createdPaths.map((path) => db.doc(path).delete()))
    await deleteApp(app)
  }
})
