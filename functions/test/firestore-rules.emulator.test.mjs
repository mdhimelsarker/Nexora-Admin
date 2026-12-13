import assert from 'node:assert/strict'
import test from 'node:test'
import { deleteApp as deleteClientApp, initializeApp as initializeClientApp } from 'firebase/app'
import {
  connectAuthEmulator,
  getAuth,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import {
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore as getClientFirestore,
  collection,
  query,
  setDoc,
  serverTimestamp,
  Timestamp as ClientTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore'
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore as getAdminFirestore, Timestamp } from 'firebase-admin/firestore'

const projectId = 'demo-nexora-rules'
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'
const firestoreAddress = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
const [firestoreHost, firestorePort] = firestoreAddress.split(':')

process.env.FIREBASE_AUTH_EMULATOR_HOST = authHost
process.env.FIRESTORE_EMULATOR_HOST = firestoreAddress

function isPermissionDenied(error) {
  return error?.code === 'permission-denied'
}

async function expectDenied(operation) {
  await assert.rejects(operation, isPermissionDenied)
}

test('proposed Rules enforce employee, Admin, workspace, settings, and audit boundaries', async (t) => {
  const suffix = Date.now().toString()
  const adminApp = initializeAdminApp({ projectId }, `rules-admin-${suffix}`)
  const adminAuth = getAdminAuth(adminApp)
  const adminDb = getAdminFirestore(adminApp)
  const accountIds = [
    'employee1',
    'employee2',
    'foreignemployee',
    'hradmin',
    'superadmin',
    'attendanceadmin',
    'manager',
    'disabledadmin',
    'unsupportedadmin',
    'wrongworkspaceadmin',
    'nomembership',
  ].map((id) => `${id}-${suffix}`)
  const employeeIds = new Set([accountIds[0], accountIds[1], accountIds[2], accountIds[10]])
  const password = 'Test-only-Emulator-Password-123!'
  const date = Timestamp.now()

  await adminDb.doc('workspaces/nexora_main').set({
    workspaceId: 'nexora_main',
    name: 'NEXORA test workspace',
    status: 'active',
    createdAt: date,
    updatedAt: date,
  })

  for (const [index, uid] of accountIds.entries()) {
    await adminAuth.createUser({
      uid,
      email: `${uid}@example.test`,
      password,
      emailVerified: true,
    })
    if (employeeIds.has(uid)) {
      const workspaceId = uid.startsWith('foreignemployee-') ? 'another_workspace' : 'nexora_main'
      const departmentId = index === 1 ? 'dept-2' : 'dept-1'
      await adminDb.doc(`users/${uid}`).set({
        uid,
        employeeId: uid,
        name: uid,
        role: 'employee',
        isActive: true,
        workspaceId,
        departmentId,
        faceFeatureVector: [0.1, 0.2, 0.3],
        faceImageUrl: 'private-face-image',
      })
    }
  }

  const [employee1, employee2, foreignEmployee, hrAdmin, superAdmin, attendanceAdmin, manager,
    disabledAdmin, unsupportedAdmin, wrongWorkspaceAdmin] = accountIds
  const membership = (uid, role, status = 'active', workspaceId = 'nexora_main', extra = {}) => ({
    uid,
    workspaceId,
    role,
    status,
    createdAt: date,
    updatedAt: date,
    ...extra,
  })
  await adminDb.doc(`admin_memberships/${hrAdmin}`).set(membership(hrAdmin, 'hr_admin'))
  await adminDb.doc(`admin_memberships/${superAdmin}`).set(membership(superAdmin, 'super_admin'))
  await adminDb.doc(`admin_memberships/${attendanceAdmin}`).set(membership(attendanceAdmin, 'attendance_admin'))
  await adminDb.doc(`admin_memberships/${manager}`).set(
    membership(manager, 'department_manager', 'active', 'nexora_main', { departmentIds: ['dept-1'] }),
  )
  await adminDb.doc(`admin_memberships/${disabledAdmin}`).set(
    membership(disabledAdmin, 'hr_admin', 'disabled'),
  )
  await adminDb.doc(`admin_memberships/${unsupportedAdmin}`).set(
    membership(unsupportedAdmin, 'platform_admin'),
  )
  await adminDb.doc(`admin_memberships/${wrongWorkspaceAdmin}`).set(
    membership(wrongWorkspaceAdmin, 'hr_admin', 'active', 'another_workspace'),
  )
  await adminDb.doc('departments/dept-1').set({ workspaceId: 'nexora_main', name: 'People', status: 'active' })
  await adminDb.doc('departments/dept-2').set({ workspaceId: 'nexora_main', name: 'Operations', status: 'active' })
  await adminDb.doc('attendance/attendance-main').set({
    uid: employee1, workspaceId: 'nexora_main', date: '2026-12-13', status: 'Present',
  })
  await adminDb.doc('attendance/attendance-foreign').set({
    uid: foreignEmployee, workspaceId: 'another_workspace', date: '2026-12-13', status: 'Present',
  })
  await adminDb.doc('leaves/leave-dept-1').set({
    uid: employee1, workspaceId: 'nexora_main', departmentId: 'dept-1', status: 'Pending',
  })
  await adminDb.doc('leaves/leave-dept-2').set({
    uid: employee2, workspaceId: 'nexora_main', departmentId: 'dept-2', status: 'Pending',
  })
  await adminDb.doc('settings/shift_config').set({ workspaceId: 'nexora_main', startTime: '09:00' })
  await adminDb.doc('settings/private_setting').set({ workspaceId: 'nexora_main', secret: true })
  await adminDb.doc('audit_logs/audit-test').set({
    workspaceId: 'nexora_main',
    actorUid: superAdmin,
    action: 'test',
    entityId: 'sample',
    timestamp: FieldValue.serverTimestamp(),
  })

  const clients = []
  async function client(uid) {
    const app = initializeClientApp(
      { apiKey: 'fake-api-key', projectId },
      `rules-client-${uid ?? 'anonymous'}-${clients.length}`,
    )
    clients.push(app)
    const auth = getAuth(app)
    connectAuthEmulator(auth, `http://${authHost}`, { disableWarnings: true })
    const db = getClientFirestore(app)
    connectFirestoreEmulator(db, firestoreHost, Number(firestorePort))
    if (uid) {
      await signInWithEmailAndPassword(auth, `${uid}@example.test`, password)
    }
    return { app, auth, db }
  }

  try {
    await t.test('unauthenticated requests are denied', async () => {
      const { db } = await client(undefined)
      await expectDenied(() => getDoc(doc(db, 'users', employee1)))
      await expectDenied(() => getDoc(doc(db, 'attendance', 'attendance-main')))
    })

    await t.test('employees can read only active self-owned company records', async () => {
      const { db } = await client(employee1)
      const ownUser = await getDoc(doc(db, 'users', employee1))
      assert.equal(ownUser.exists(), true)
      assert.deepEqual(ownUser.data().faceFeatureVector, [0.1, 0.2, 0.3])
      await updateDoc(doc(db, 'users', employee1), {
        isFaceRegistered: true,
        faceFeatureVector: [0.4, 0.5, 0.6],
        faceRegisteredAt: Date.now(),
      })
      await expectDenied(() => updateDoc(doc(db, 'users', employee1), { isFaceApproved: true }))
      assert.equal((await getDoc(doc(db, 'attendance', 'attendance-main'))).exists(), true)
      await expectDenied(() => getDoc(doc(db, 'users', employee2)))
      await expectDenied(() => getDoc(doc(db, 'attendance', 'attendance-foreign')))
      await expectDenied(() => getDocs(query(
        collection(db, 'attendance'),
        where('uid', '==', employee1),
      )))
      assert.equal((await getDocs(query(
        collection(db, 'attendance'),
        where('uid', '==', employee1),
        where('workspaceId', '==', 'nexora_main'),
      ))).size, 1)
    })

    await t.test('HR and Attendance Admin access is role-specific', async () => {
      const { db: hrDb } = await client(hrAdmin)
      assert.equal((await getDoc(doc(hrDb, 'attendance', 'attendance-main'))).exists(), true)
      await expectDenied(() => getDoc(doc(hrDb, 'users', employee1)))
      await expectDenied(() => getDoc(doc(hrDb, 'settings', 'shift_config')))

      const { db: attendanceDb } = await client(attendanceAdmin)
      assert.equal((await getDoc(doc(attendanceDb, 'attendance', 'attendance-main'))).exists(), true)
      assert.equal((await getDoc(doc(attendanceDb, 'settings', 'shift_config'))).exists(), true)
      await expectDenied(() => getDoc(doc(attendanceDb, 'users', employee1)))

      const { db: superAdminDb } = await client(superAdmin)
      await expectDenied(() => getDoc(doc(superAdminDb, 'users', employee1)))
    })

    await t.test('department managers are restricted to assigned department records', async () => {
      const { db } = await client(manager)
      assert.equal((await getDoc(doc(db, 'departments', 'dept-1'))).exists(), true)
      await expectDenied(() => getDoc(doc(db, 'users', employee1)))
      assert.equal((await getDoc(doc(db, 'leaves', 'leave-dept-1'))).exists(), true)
      await expectDenied(() => getDoc(doc(db, 'departments', 'dept-2')))
      await expectDenied(() => getDoc(doc(db, 'users', employee2)))
      await expectDenied(() => getDoc(doc(db, 'leaves', 'leave-dept-2')))
    })

    await t.test('missing, inactive, unsupported-role, and wrong-workspace Admins are denied', async () => {
      for (const uid of [employee1, disabledAdmin, unsupportedAdmin, wrongWorkspaceAdmin]) {
        const { db } = await client(uid)
        await expectDenied(() => getDoc(doc(db, 'users', employee2)))
        await expectDenied(() => getDoc(doc(db, 'workspaces', 'nexora_main')))
      }
    })

    await t.test('missing or inactive workspace registry denies Admin business access', async () => {
      const workspaceRef = adminDb.doc('workspaces/nexora_main')
      const workspace = (await workspaceRef.get()).data()
      try {
        await workspaceRef.update({ status: 'disabled' })
        const { db: inactiveDb } = await client(superAdmin)
        await expectDenied(() => getDoc(doc(inactiveDb, 'users', employee1)))
        await workspaceRef.delete()
        const { db: missingDb } = await client(superAdmin)
        await expectDenied(() => getDoc(doc(missingDb, 'users', employee1)))
      } finally {
        await workspaceRef.set(workspace)
      }
    })

    await t.test('cross-workspace reads and direct business mutations are denied', async () => {
      const { db } = await client(hrAdmin)
      await expectDenied(() => getDoc(doc(db, 'users', foreignEmployee)))
      await expectDenied(() => getDoc(doc(db, 'attendance', 'attendance-foreign')))
      await expectDenied(() => updateDoc(doc(db, 'attendance', 'attendance-main'), { status: 'Late' }))
      await expectDenied(() => updateDoc(doc(db, 'leaves', 'leave-dept-1'), { status: 'Approved' }))
    })

    await t.test('employees may submit clean leave requests but cannot forge reviewer metadata', async () => {
      const { db } = await client(employee1)
      const request = {
        workspaceId: 'nexora_main',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        leaveId: 'leave-client-clean',
        uid: employee1,
        employeeName: employee1,
        employeeId: employee1,
        departmentId: 'dept-1',
        leaveType: 'Sick',
        startDate: '2026-12-20',
        endDate: '2026-12-20',
        durationDays: 1,
        reason: 'Personal leave',
        supportingDocumentRef: '',
        supportingDocumentUrl: '',
        status: 'Pending',
        appliedAt: '2026-12-13 12:00:00',
        appliedTimestamp: Date.now(),
        approverId: '',
        approverName: '',
        decisionComments: '',
        decisionTimestamp: 0,
        cancellationRequested: false,
      }
      await setDoc(doc(db, 'leaves', 'leave-client-clean'), request)
      await expectDenied(() => setDoc(doc(db, 'leaves', 'leave-client-forged'), {
        ...request,
        leaveId: 'leave-client-forged',
        approverId: 'attacker',
        approverName: 'Forged reviewer',
      }))
    })

    await t.test('settings reads and Admin membership protections are enforced', async () => {
      const clientDate = ClientTimestamp.now()
      const { db: employeeDb } = await client(employee1)
      assert.equal((await getDoc(doc(employeeDb, 'settings', 'shift_config'))).exists(), true)
      await expectDenied(() => getDoc(doc(employeeDb, 'settings', 'private_setting')))
      await expectDenied(() => setDoc(doc(employeeDb, 'admin_memberships', employee1), {
        ...membership(employee1, 'super_admin'),
        createdAt: clientDate,
        updatedAt: clientDate,
      }))

      const { db: hrDb } = await client(hrAdmin)
      assert.equal((await getDoc(doc(hrDb, 'admin_memberships', hrAdmin))).exists(), true)
      await expectDenied(() => updateDoc(doc(hrDb, 'admin_memberships', hrAdmin), { role: 'super_admin' }))
      await expectDenied(() => getDocs(collection(hrDb, 'admin_memberships')))
      await expectDenied(() => setDoc(doc(hrDb, 'workspaces', 'another_workspace'), {
        workspaceId: 'another_workspace',
        name: 'Not allowed',
        status: 'active',
        createdAt: clientDate,
        updatedAt: clientDate,
      }))
      await expectDenied(() => updateDoc(doc(hrDb, 'workspaces', 'nexora_main'), { name: 'Tampered' }))
      await expectDenied(() => deleteDoc(doc(hrDb, 'workspaces', 'nexora_main')))
    })

    await t.test('audit records are readable by Super Admin but immutable to clients', async () => {
      const { db } = await client(superAdmin)
      assert.equal((await getDoc(doc(db, 'audit_logs', 'audit-test'))).exists(), true)
      const { db: hrDb } = await client(hrAdmin)
      await expectDenied(() => getDoc(doc(hrDb, 'audit_logs', 'audit-test')))
      await expectDenied(() => setDoc(doc(db, 'audit_logs', 'client-audit'), { workspaceId: 'nexora_main' }))
      await expectDenied(() => updateDoc(doc(db, 'audit_logs', 'audit-test'), { action: 'tampered' }))
      await expectDenied(() => deleteDoc(doc(db, 'audit_logs', 'audit-test')))
    })
  } finally {
    await Promise.all(clients.map(async (app) => {
      try {
        await signOut(getAuth(app))
      } finally {
        await deleteClientApp(app)
      }
    }))
    for (const collectionName of [
      'users',
      'admin_memberships',
      'departments',
      'attendance',
      'leaves',
      'settings',
      'audit_logs',
    ]) {
      const snapshot = await adminDb.collection(collectionName).get()
      await Promise.all(snapshot.docs.map((document) => document.ref.delete()))
    }
    await Promise.all(accountIds.map((uid) => adminAuth.deleteUser(uid)))
    await adminDb.doc('workspaces/nexora_main').delete()
    await deleteAdminApp(adminApp)
  }
})
