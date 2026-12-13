import assert from 'node:assert/strict'
import test from 'node:test'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'

const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST)

test('callable handlers enforce directory and leave authorization with emulator data', {
  skip: !emulatorAvailable && 'Firestore emulator host is not configured',
}, async () => {
  const { decideLeaveRequest, listEmployees } = await import('../lib/index.js')
  const db = getFirestore()
  const suffix = Date.now().toString()
  const workspaceId = 'nexora_main'
  const department1 = `callable-dept-1-${suffix}`
  const department2 = `callable-dept-2-${suffix}`
  const hrUid = `callable-hr-${suffix}`
  const managerUid = `callable-manager-${suffix}`
  const employeeUid = `callable-employee-${suffix}`
  const leaveId = `callable-leave-${suffix}`
  const workspaceRef = db.doc(`workspaces/${workspaceId}`)
  const originalWorkspace = await workspaceRef.get()
  const originalWorkspaceData = originalWorkspace.data()
  const date = Timestamp.now()
  const refs = [
    db.doc(`departments/${department1}`),
    db.doc(`departments/${department2}`),
    db.doc(`admin_memberships/${hrUid}`),
    db.doc(`admin_memberships/${managerUid}`),
    db.doc(`users/${employeeUid}`),
    db.doc(`leaves/${leaveId}`),
  ]

  await workspaceRef.set({
    workspaceId,
    name: 'Callable test workspace',
    status: 'active',
    createdAt: date,
    updatedAt: date,
  })
  await refs[0].set({ workspaceId, status: 'active' })
  await refs[1].set({ workspaceId, status: 'active' })
  await refs[2].set({
    uid: hrUid, workspaceId, role: 'hr_admin', status: 'active',
    createdAt: date, updatedAt: date,
  })
  await refs[3].set({
    uid: managerUid, workspaceId, role: 'department_manager', status: 'active',
    departmentIds: [department1], createdAt: date, updatedAt: date,
  })
  await refs[4].set({
    uid: employeeUid,
    employeeId: employeeUid,
    name: 'Emulator employee',
    email: 'employee@example.test',
    phone: '5550100',
    departmentId: department1,
    joiningDate: '2024-01-01',
    workspaceId,
    role: 'employee',
    isActive: true,
    faceFeatureVector: [0.1, 0.2, 0.3],
    faceImageUrl: 'private-face-image',
  })
  await refs[5].set({
    uid: employeeUid,
    workspaceId,
    departmentId: department1,
    leaveType: 'sick',
    durationDays: 1,
    status: 'Pending',
    approverId: '',
    decisionComments: '',
    decisionTimestamp: 0,
  })

  try {
    await assert.rejects(
      listEmployees.run({ auth: null, data: {} }),
      /Authentication is required/,
    )
    await assert.rejects(
      listEmployees.run({ auth: { uid: employeeUid }, data: {} }),
      /Active membership/,
    )
    const hrResult = await listEmployees.run({
      auth: { uid: hrUid },
      data: { departmentId: department1 },
    })
    assert.equal(hrResult.employees.length, 1)
    assert.equal('faceFeatureVector' in hrResult.employees[0], false)
    assert.equal('faceImageUrl' in hrResult.employees[0], false)

    await assert.rejects(
      listEmployees.run({
        auth: { uid: managerUid },
        data: { departmentId: department2 },
      }),
      /Department scope/,
    )
    await assert.rejects(
      decideLeaveRequest.run({
        auth: { uid: employeeUid },
        data: { leaveId, decision: 'Rejected', reason: 'Self decision attempt' },
      }),
      /Active membership/,
    )
    await assert.rejects(
      decideLeaveRequest.run({
        auth: { uid: hrUid },
        data: { leaveId, decision: 'Rejected', reason: 'Forged', approverId: 'other-user' },
      }),
      /unsupported leave decision fields/,
    )
    assert.equal((await refs[5].get()).get('status'), 'Pending')
    assert.equal((await db.collection('audit_logs').where('entityId', '==', leaveId).get()).size, 0)

    await decideLeaveRequest.run({
      auth: { uid: hrUid },
      data: { leaveId, decision: 'Rejected', reason: 'Verified review' },
    })
    assert.equal((await refs[5].get()).get('approverId'), hrUid)
    assert.equal((await refs[5].get()).get('status'), 'Rejected')
    const audits = await db.collection('audit_logs').where('entityId', '==', leaveId).get()
    assert.equal(audits.size, 1)
    assert.equal(audits.docs[0].get('actorUid'), hrUid)
  } finally {
    const audits = await db.collection('audit_logs').where('entityId', '==', leaveId).get()
    await Promise.all(audits.docs.map((document) => document.ref.delete()))
    await Promise.all(refs.map((ref) => ref.delete()))
    if (originalWorkspace.exists) await workspaceRef.set(originalWorkspaceData)
    else await workspaceRef.delete()
  }
})
