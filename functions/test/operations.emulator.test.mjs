import assert from 'node:assert/strict'
import test from 'node:test'
import { deleteApp, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import {
  correctAttendance,
  decideLeave,
  listAdminMemberships,
  provisionAdminMembership,
  updateAdminMembership,
} from '../lib/operations.js'
import { Timestamp } from 'firebase-admin/firestore'

const emulatorAvailable = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
)

test('trusted operations enforce role, workspace, and atomic audit boundaries', {
  skip: !emulatorAvailable && 'Auth and Firestore emulator hosts are not configured',
}, async () => {
  const suffix = Date.now().toString()
  const app = initializeApp({ projectId: `nexora-operations-${suffix}` }, `operations-${suffix}`)
  const db = getFirestore(app)
  const auth = getAuth(app)
  const workspaceRef = db.doc('workspaces/nexora_main')
  const timestamp = Timestamp.now()
  const membership = (record) => ({ ...record, createdAt: timestamp, updatedAt: timestamp })
  await workspaceRef.set({ workspaceId: 'nexora_main', status: 'active' })
  await db.doc('admin_memberships/super-1').set(membership({
    uid: 'super-1', workspaceId: 'nexora_main', role: 'super_admin', status: 'active',
  }))
  await db.doc('admin_memberships/hr-1').set(membership({
    uid: 'hr-1', workspaceId: 'nexora_main', role: 'hr_admin', status: 'active',
  }))
  await db.doc('admin_memberships/attendance-1').set(membership({
    uid: 'attendance-1', workspaceId: 'nexora_main', role: 'attendance_admin', status: 'active',
  }))
  await db.doc('admin_memberships/manager-1').set(membership({
    uid: 'manager-1',
    workspaceId: 'nexora_main',
    role: 'department_manager',
    departmentIds: ['dept-1'],
    status: 'active',
  }))
  await db.doc('admin_memberships/inactive-1').set(membership({
    uid: 'inactive-1', workspaceId: 'nexora_main', role: 'hr_admin', status: 'disabled',
  }))
  await db.doc('admin_memberships/unsupported-1').set(membership({
    uid: 'unsupported-1', workspaceId: 'nexora_main', role: 'platform_admin', status: 'active',
  }))
  await db.doc('admin_memberships/wrong-workspace-1').set(membership({
    uid: 'wrong-workspace-1', workspaceId: 'another_workspace', role: 'hr_admin', status: 'active',
  }))
  await db.doc('departments/dept-1').set({ workspaceId: 'nexora_main', status: 'active' })
  await db.doc('departments/dept-2').set({ workspaceId: 'nexora_main', status: 'active' })
  await db.doc('users/employee-1').set({
    uid: 'employee-1', workspaceId: 'nexora_main', isActive: true, departmentId: 'dept-1',
  })
  await db.doc('users/employee-no-balance').set({
    uid: 'employee-no-balance', workspaceId: 'nexora_main', isActive: true, departmentId: 'dept-1',
  })
  await db.doc('attendance/attendance-1').set({
    uid: 'employee-1',
    workspaceId: 'nexora_main',
    status: 'Present',
    checkInTime: '09:00:00',
    checkInTimestamp: 1000,
    checkOutTimestamp: 0,
  })
  await db.doc('leaves/leave-1').set({
    uid: 'employee-1', workspaceId: 'nexora_main', departmentId: 'dept-1',
    leaveType: 'sick', durationDays: 2, status: 'Pending',
  })
  await db.doc('leaves/leave-no-balance').set({
    uid: 'employee-no-balance', workspaceId: 'nexora_main', departmentId: 'dept-1',
    leaveType: 'sick', durationDays: 1, status: 'Pending',
  })
  await db.doc('leave_balances/employee-1').set({
    uid: 'employee-1', workspaceId: 'nexora_main', sickTotal: 10, sickUsed: 1,
  })

  try {
    assert.equal((await listAdminMemberships(db, 'super-1')).length, 5)
    await assert.rejects(listAdminMemberships(db, 'hr-1'), /Role does not permit/)
    const newUser = await auth.createUser({
      email: `new-admin-${Date.now()}@example.test`,
      emailVerified: true,
    })
    await assert.rejects(
      provisionAdminMembership(db, auth, 'hr-1', { targetUid: 'new-user', role: 'attendance_admin', reason: 'Approved' }),
      /Role does not permit/,
    )
    await assert.rejects(
      provisionAdminMembership(db, auth, 'super-1', { targetUid: 'new-user', role: 'super_admin', reason: 'Approved' }),
      /Only supported non-super_admin/,
    )
    await assert.rejects(
      correctAttendance(db, 'missing-1', {
        attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Missing membership',
      }),
      /Active membership/,
    )
    await assert.rejects(
      correctAttendance(db, 'inactive-1', {
        attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Inactive membership',
      }),
      /Active membership/,
    )
    await assert.rejects(
      correctAttendance(db, 'unsupported-1', {
        attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Unsupported role',
      }),
      /Active membership/,
    )
    await assert.rejects(
      correctAttendance(db, 'wrong-workspace-1', {
        attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Wrong workspace',
      }),
      /Active membership/,
    )
    await assert.rejects(
      correctAttendance(db, 'attendance-1', {
        attendanceId: 'invalid/id', correction: { status: 'Late' }, reason: 'Invalid document ID',
      }),
      /attendanceId is invalid/,
    )
    await assert.rejects(
      correctAttendance(db, 'attendance-1', {
        attendanceId: 'attendance-1', correction: { checkInTimestamp: 1.5 }, reason: 'Invalid timestamp',
      }),
      /checkInTimestamp must be/,
    )
    await assert.rejects(
      correctAttendance(db, 'attendance-1', {
        attendanceId: 'attendance-1',
        correction: { checkInTimestamp: Date.now() + 60_000 },
        reason: 'Future timestamp',
      }),
      /no later than now/,
    )
    assert.equal((await db.collection('audit_logs').get()).size, 0)
    await provisionAdminMembership(db, auth, 'super-1', {
      targetUid: newUser.uid,
      role: 'attendance_admin',
      reason: 'Approved onboarding',
    })
    assert.equal((await db.doc(`admin_memberships/${newUser.uid}`).get()).get('role'), 'attendance_admin')
    const provisionAudits = await db.collection('audit_logs').where('entityId', '==', newUser.uid).get()
    assert.equal(provisionAudits.size, 1)
    assert.equal(provisionAudits.docs[0].get('actorUid'), 'super-1')
    assert.equal(provisionAudits.docs[0].get('action'), 'admin_membership.provisioned')
    assert.equal(provisionAudits.docs[0].get('previousState'), null)
    assert.equal(provisionAudits.docs[0].get('newState').role, 'attendance_admin')
    await assert.rejects(
      provisionAdminMembership(db, auth, 'super-1', {
        targetUid: newUser.uid, role: 'attendance_admin', reason: 'Duplicate request',
      }),
      /Admin membership already exists/,
    )
    assert.equal((await db.collection('audit_logs').where('entityId', '==', newUser.uid).get()).size, 1)
    await updateAdminMembership(db, 'super-1', {
      targetUid: newUser.uid,
      role: 'department_manager',
      departmentIds: ['dept-1'],
      reason: 'Department assignment',
    })
    assert.deepEqual((await db.doc(`admin_memberships/${newUser.uid}`).get()).get('departmentIds'), ['dept-1'])
    await assert.rejects(
      updateAdminMembership(db, 'manager-1', { targetUid: 'hr-1', status: 'disabled', reason: 'Approved' }),
      /Role does not permit/,
    )
    await assert.rejects(
      correctAttendance(db, 'hr-1', {
        attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Verified correction',
      }),
      /Role does not permit/,
    )
    await assert.rejects(
      decideLeave(db, 'attendance-1', { leaveId: 'leave-1', decision: 'Approved', reason: 'Approved' }),
      /Role does not permit/,
    )
    await assert.rejects(
      decideLeave(db, 'hr-1', {
        leaveId: 'leave-no-balance',
        decision: 'Approved',
        reason: 'No initialized balance',
      }),
      /verified balance/,
    )
    assert.equal((await db.doc('leaves/leave-no-balance').get()).get('status'), 'Pending')
    assert.equal((await db.collection('audit_logs').where('entityId', '==', 'leave-no-balance').get()).size, 0)
    await decideLeave(db, 'hr-1', { leaveId: 'leave-1', decision: 'Approved', reason: 'Verified' })
    assert.equal((await db.doc('leaves/leave-1').get()).get('status'), 'Approved')
    assert.equal((await db.doc('leave_balances/employee-1').get()).get('sickUsed'), 3)
    const leaveApprovalAudits = await db.collection('audit_logs').where('entityId', '==', 'leave-1').get()
    assert.equal(leaveApprovalAudits.size, 1)
    assert.equal(leaveApprovalAudits.docs[0].get('actorUid'), 'hr-1')
    assert.equal(leaveApprovalAudits.docs[0].get('previousState').leave.status, 'Pending')
    assert.equal(leaveApprovalAudits.docs[0].get('newState').leave.status, 'Approved')
    assert.equal(leaveApprovalAudits.docs[0].get('previousState').balance.sickUsed, 1)
    assert.equal(leaveApprovalAudits.docs[0].get('newState').balance.sickUsed, 3)
    await assert.rejects(
      decideLeave(db, 'hr-1', { leaveId: 'leave-1', decision: 'Approved', reason: 'Duplicate decision' }),
      /pending/,
    )
    assert.equal((await db.collection('audit_logs').where('entityId', '==', 'leave-1').get()).size, 1)

    await db.doc('leaves/leave-2').set({
      uid: 'employee-1', workspaceId: 'nexora_main', departmentId: 'dept-2',
      leaveType: 'sick', durationDays: 1, status: 'Pending',
    })
    await assert.rejects(
      decideLeave(db, 'manager-1', { leaveId: 'leave-2', decision: 'Approved', reason: 'Out of scope approval' }),
      /Role or department scope/,
    )
    await assert.rejects(
      decideLeave(db, 'manager-1', { leaveId: 'leave-2', decision: 'Rejected', reason: 'Out of scope' }),
      /Role or department scope/,
    )
    await db.doc('leaves/leave-3').set({
      uid: 'employee-1', workspaceId: 'nexora_main', departmentId: 'dept-1',
      leaveType: 'sick', durationDays: 1, status: 'Pending',
    })
    await assert.rejects(
      decideLeave(db, 'employee-1', {
        leaveId: 'leave-3', decision: 'Rejected', reason: 'Self decision attempt',
      }),
      /Active membership/,
    )
    await assert.rejects(
      decideLeave(db, 'manager-1', {
        leaveId: 'leave-3',
        decision: 'Rejected',
        reason: 'Reviewed',
        approverId: 'forged-actor',
      }),
      /unsupported leave decision fields/,
    )
    assert.equal((await db.doc('leaves/leave-3').get()).get('status'), 'Pending')
    assert.equal((await db.collection('audit_logs').where('entityId', '==', 'leave-3').get()).size, 0)
    await decideLeave(db, 'manager-1', { leaveId: 'leave-3', decision: 'Rejected', reason: 'Reviewed' })
    assert.equal((await db.doc('leaves/leave-3').get()).get('approverId'), 'manager-1')
    const rejectionAudits = await db.collection('audit_logs').where('entityId', '==', 'leave-3').get()
    assert.equal(rejectionAudits.size, 1)
    assert.equal(rejectionAudits.docs[0].get('newState').leave.status, 'Rejected')
    await db.doc('leaves/leave-4').set({
      uid: 'employee-1', workspaceId: 'nexora_main', departmentId: 'dept-1',
      leaveType: 'sick', durationDays: 1, status: 'Pending',
    })
    const concurrentDecisions = await Promise.allSettled([
      decideLeave(db, 'hr-1', { leaveId: 'leave-4', decision: 'Approved', reason: 'Concurrent approval' }),
      decideLeave(db, 'hr-1', { leaveId: 'leave-4', decision: 'Rejected', reason: 'Concurrent rejection' }),
    ])
    assert.equal(concurrentDecisions.filter((result) => result.status === 'fulfilled').length, 1)
    assert.equal((await db.collection('audit_logs').where('entityId', '==', 'leave-4').get()).size, 1)
    await correctAttendance(db, 'attendance-1', {
      attendanceId: 'attendance-1', correction: { status: 'Late' }, reason: 'Verified correction',
    })
    assert.equal((await db.doc('attendance/attendance-1').get()).get('correctedByUid'), 'attendance-1')
    const attendanceAudits = await db.collection('audit_logs').where('entityId', '==', 'attendance-1').get()
    assert.equal(attendanceAudits.size, 1)
    assert.equal(attendanceAudits.docs[0].get('actorUid'), 'attendance-1')
    assert.equal(attendanceAudits.docs[0].get('previousState').status, 'Present')
    assert.equal(attendanceAudits.docs[0].get('newState').status, 'Late')
    await updateAdminMembership(db, 'super-1', {
      targetUid: newUser.uid,
      status: 'disabled',
      reason: 'Access removed',
    })
    assert.equal((await db.doc(`admin_memberships/${newUser.uid}`).get()).get('status'), 'disabled')
  } finally {
    await deleteApp(app)
  }
})
