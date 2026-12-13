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
  doc,
  getDoc,
  getFirestore as getClientFirestore,
  setDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore'
import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from 'firebase-admin/app'
import { getAuth as getAdminAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore as getAdminFirestore, Timestamp } from 'firebase-admin/firestore'

const authAddress = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099'
const firestoreAddress = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080'
const [firestoreHost, firestorePort] = firestoreAddress.split(':')
const emulatorAvailable = Boolean(
  process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.FIRESTORE_EMULATOR_HOST,
)

async function expectDenied(operation) {
  await assert.rejects(operation, (error) => error?.code === 'permission-denied')
}

test('Android membership Rules preserve employee operations and deny legacy Admin authority', {
  skip: !emulatorAvailable && 'Auth and Firestore emulator hosts are not configured',
}, async (t) => {
  const suffix = Date.now().toString()
  const projectId = 'demo-nexora-android-rules'
  const adminApp = initializeAdminApp({ projectId }, `android-rules-admin-${suffix}`)
  const adminAuth = getAdminAuth(adminApp)
  const adminDb = getAdminFirestore(adminApp)
  const workspaceId = 'nexora_main'
  const department1 = `dept-a-${suffix}`
  const department2 = `dept-b-${suffix}`
  const employee1 = `employee-a-${suffix}`
  const employee2 = `employee-b-${suffix}`
  const newEmployee = `new-employee-${suffix}`
  const legacyAdmin = `legacy-admin-${suffix}`
  const superAdmin = `super-${suffix}`
  const hrAdmin = `hr-${suffix}`
  const attendanceAdmin = `attendance-${suffix}`
  const manager = `manager-${suffix}`
  const password = 'Test-only-Android-Rules-123!'
  const accountIds = [employee1, employee2, newEmployee, legacyAdmin, superAdmin, hrAdmin, attendanceAdmin, manager]
  const clientApps = []
  const date = Timestamp.now()

  await adminDb.doc('workspaces/nexora_main').set({
    workspaceId,
    name: 'Test workspace',
    status: 'active',
    createdAt: date,
    updatedAt: date,
  })
  await adminDb.doc(`departments/${department1}`).set({ workspaceId, status: 'active' })
  await adminDb.doc(`departments/${department2}`).set({ workspaceId, status: 'active' })

  for (const uid of accountIds) {
    await adminAuth.createUser({
      uid,
      email: `${uid}@example.test`,
      password,
      emailVerified: true,
    })
  }
  const user = (uid, departmentId, role = 'employee') => ({
    uid,
    employeeId: uid,
    name: uid,
    email: `${uid}@example.test`,
    role,
    isActive: true,
    workspaceId,
    departmentId,
    faceFeatureVector: [0.1, 0.2, 0.3],
    faceImageUrl: 'private-face-image',
  })
  await adminDb.doc(`users/${employee1}`).set(user(employee1, department1))
  await adminDb.doc(`users/${employee2}`).set(user(employee2, department2))
  await adminDb.doc(`users/${legacyAdmin}`).set(user(legacyAdmin, department1, 'admin'))
  await adminDb.doc(`users/${superAdmin}`).set(user(superAdmin, department1, 'admin'))

  const membership = (uid, role, departmentIds) => ({
    uid,
    workspaceId,
    role,
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    ...(departmentIds ? { departmentIds } : {}),
  })
  await adminDb.doc(`admin_memberships/${superAdmin}`).set(membership(superAdmin, 'super_admin'))
  await adminDb.doc(`admin_memberships/${hrAdmin}`).set(membership(hrAdmin, 'hr_admin'))
  await adminDb.doc(`admin_memberships/${attendanceAdmin}`).set(membership(attendanceAdmin, 'attendance_admin'))
  await adminDb.doc(`admin_memberships/${manager}`).set(
    membership(manager, 'department_manager', [department1]),
  )
  await adminDb.doc(`attendance/attendance-${employee1}`).set({
    uid: employee1,
    workspaceId,
    departmentId: department1,
    date: '2026-12-13',
    status: 'Present',
  })
  await adminDb.doc(`attendance/attendance-${employee2}`).set({
    uid: employee2,
    workspaceId,
    departmentId: department2,
    date: '2026-12-13',
    status: 'Present',
  })
  await adminDb.doc(`leaves/leave-${employee1}`).set({
    uid: employee1,
    workspaceId,
    departmentId: department1,
    status: 'Pending',
  })
  await adminDb.doc(`leaves/leave-${employee2}`).set({
    uid: employee2,
    workspaceId,
    departmentId: department2,
    status: 'Pending',
  })
  await adminDb.doc('settings/shift_config').set({ workspaceId, startTime: '09:00' })

  async function client(uid) {
    const app = initializeClientApp(
      { apiKey: 'fake-api-key', projectId },
      `android-rules-client-${uid}-${clientApps.length}`,
    )
    clientApps.push(app)
    const auth = getAuth(app)
    connectAuthEmulator(auth, `http://${authAddress}`, { disableWarnings: true })
    const db = getClientFirestore(app)
    connectFirestoreEmulator(db, firestoreHost, Number(firestorePort))
    if (uid) await signInWithEmailAndPassword(auth, `${uid}@example.test`, password)
    return { app, auth, db }
  }

  try {
    await t.test('employee self access, face enrollment, attendance, leave, and settings remain scoped', async () => {
      const { db } = await client(employee1)
      const ownUser = await getDoc(doc(db, 'users', employee1))
      assert.equal(ownUser.exists(), true)
      assert.deepEqual(ownUser.data().faceFeatureVector, [0.1, 0.2, 0.3])
      await expectDenied(() => getDoc(doc(db, 'users', employee2)))

      await updateDoc(doc(db, 'users', employee1), {
        isFaceRegistered: true,
        faceFeatureVector: [0.4, 0.5, 0.6],
        faceRegisteredAt: Date.now(),
      })
      await expectDenied(() => updateDoc(doc(db, 'users', employee1), {
        isFaceApproved: false,
      }))
      await setDoc(doc(db, 'attendance', `new-attendance-${suffix}`), {
        uid: employee1,
        workspaceId,
        departmentId: department1,
        date: '2026-12-13',
        status: 'Present',
        checkInTimestamp: Date.now(),
      })
      await updateDoc(doc(db, 'attendance', `new-attendance-${suffix}`), {
        checkOutTimestamp: Date.now(),
      })
      await expectDenied(() => updateDoc(doc(db, 'attendance', `new-attendance-${suffix}`), {
        uid: employee2,
      }))
      await setDoc(doc(db, 'field_work', `field-work-${suffix}`), {
        uid: employee1,
        workspaceId,
        departmentId: department1,
        status: 'Active',
      })
      await updateDoc(doc(db, 'field_work', `field-work-${suffix}`), {
        status: 'Completed',
        endTimestamp: Date.now(),
      })
      assert.equal((await getDoc(doc(db, 'settings', 'shift_config'))).exists(), true)

      const newLeave = {
        workspaceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        leaveId: `new-leave-${suffix}`,
        uid: employee1,
        employeeName: employee1,
        employeeId: employee1,
        departmentId: department1,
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
      await setDoc(doc(db, 'leaves', `new-leave-${suffix}`), newLeave)
      await expectDenied(() => setDoc(doc(db, 'leaves', `forged-leave-${suffix}`), {
        ...newLeave,
        leaveId: `forged-leave-${suffix}`,
        approverId: 'forged-approver',
        decisionTimestamp: Date.now(),
      }))
    })

    await t.test('membership replaces legacy users.role Admin authorization', async () => {
      const { db: legacyDb } = await client(legacyAdmin)
      await expectDenied(() => getDoc(doc(legacyDb, 'attendance', `attendance-${employee1}`)))
      await expectDenied(() => updateDoc(doc(legacyDb, 'settings', 'shift_config'), { startTime: '10:00' }))

      const { db: superDb } = await client(superAdmin)
      assert.equal((await getDoc(doc(superDb, 'attendance', `attendance-${employee1}`))).exists(), true)
      await expectDenied(() => getDoc(doc(superDb, 'users', employee1)))
      await expectDenied(() => updateDoc(doc(superDb, 'admin_memberships', superAdmin), { role: 'hr_admin' }))

      const { db: hrDb } = await client(hrAdmin)
      assert.equal((await getDoc(doc(hrDb, 'leaves', `leave-${employee1}`))).exists(), true)
      await expectDenied(() => getDoc(doc(hrDb, 'users', employee1)))
      await expectDenied(() => updateDoc(doc(hrDb, 'leaves', `leave-${employee1}`), { status: 'Approved' }))

      const { db: attendanceDb } = await client(attendanceAdmin)
      assert.equal((await getDoc(doc(attendanceDb, 'attendance', `attendance-${employee1}`))).exists(), true)
      await expectDenied(() => updateDoc(doc(attendanceDb, 'attendance', `attendance-${employee1}`), {
        status: 'Late',
      }))
    })

    await t.test('department managers cannot read another department', async () => {
      const { db } = await client(manager)
      assert.equal((await getDoc(doc(db, 'attendance', `attendance-${employee1}`))).exists(), true)
      await expectDenied(() => getDoc(doc(db, 'attendance', `attendance-${employee2}`)))
      assert.equal((await getDoc(doc(db, 'leaves', `leave-${employee1}`))).exists(), true)
      await expectDenied(() => getDoc(doc(db, 'leaves', `leave-${employee2}`)))
      await expectDenied(() => getDoc(doc(db, 'users', employee1)))
    })

    await t.test('unauthenticated and self-escalation requests are denied', async () => {
      const { db } = await client(undefined)
      await expectDenied(() => getDoc(doc(db, 'attendance', `attendance-${employee1}`)))
      const { db: employeeDb } = await client(employee1)
      await expectDenied(() => updateDoc(doc(employeeDb, 'users', employee1), {
        role: 'super_admin',
      }))
      const { db: registrationDb } = await client(newEmployee)
      await setDoc(doc(registrationDb, 'users', newEmployee), {
        ...user(newEmployee, department1),
        isFaceApproved: false,
      })
      await expectDenied(() => updateDoc(doc(registrationDb, 'users', newEmployee), {
        isFaceApproved: true,
      }))
    })
  } finally {
    await Promise.all(clientApps.map(async (app) => {
      const auth = getAuth(app)
      if (auth.currentUser) await signOut(auth)
      await deleteClientApp(app)
    }))
    for (const collectionName of [
      'users',
      'admin_memberships',
      'departments',
      'attendance',
      'leaves',
      'field_work',
      'settings',
    ]) {
      const snapshot = await adminDb.collection(collectionName).get()
      await Promise.all(snapshot.docs
        .filter((document) => document.id.includes(suffix) || document.id === 'nexora_main')
        .map((document) => document.ref.delete()))
    }
    await adminDb.doc('settings/shift_config').delete()
    await adminDb.doc('workspaces/nexora_main').delete()
    await Promise.all(accountIds.map(async (uid) => {
      try {
        await adminAuth.deleteUser(uid)
      } catch (error) {
        if (error?.code !== 'auth/user-not-found') throw error
      }
    }))
    await deleteAdminApp(adminApp)
  }
})
