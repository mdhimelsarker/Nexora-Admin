import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import {
  correctAttendance,
  decideLeave,
  getDashboardSummary,
  listAttendanceRecords,
  listEmployeeDirectory,
  listEmployeeLeaveBalances,
  listAdminMemberships,
  listFieldWorkRecords,
  listLeaveRequests,
  provisionAdminMembership,
  updateAdminMembership,
} from './operations.js'

initializeApp()

const db = getFirestore()
const auth = getAuth()
const callableOptions = { enforceAppCheck: true }

function actorUid(request: { auth?: { uid: string } | null }): string | undefined {
  return request.auth?.uid
}

function asHttpsError(error: unknown): HttpsError {
  if (error instanceof HttpsError) return error
  if (
    error instanceof Error
    && 'code' in error
    && typeof error.code === 'string'
    && [
      'unauthenticated',
      'permission-denied',
      'invalid-argument',
      'already-exists',
      'not-found',
      'failed-precondition',
    ].includes(error.code)
  ) {
    return new HttpsError(error.code as
      | 'unauthenticated'
      | 'permission-denied'
      | 'invalid-argument'
      | 'already-exists'
      | 'not-found'
      | 'failed-precondition', error.message)
  }
  console.error('Trusted operation failed', error)
  return new HttpsError('internal', 'Trusted operation failed')
}

function callable<T>(operation: (uid: string | undefined, data: unknown) => Promise<T>) {
  return onCall(callableOptions, async (request) => {
    try {
      return await operation(actorUid(request), request.data)
    } catch (error) {
      throw asHttpsError(error)
    }
  })
}

export const listAdmins = callable((uid) => listAdminMemberships(db, uid))
export const listEmployees = callable((uid, data) => listEmployeeDirectory(db, uid, data))
export const listAttendance = callable((uid, data) => listAttendanceRecords(db, uid, data))
export const listLeaves = callable((uid, data) => listLeaveRequests(db, uid, data))
export const listLeaveBalances = callable((uid, data) => listEmployeeLeaveBalances(db, uid, data))
export const listFieldWork = callable((uid, data) => listFieldWorkRecords(db, uid, data))
export const getDashboardStats = callable((uid, data) => getDashboardSummary(db, uid, data))
export const provisionAdmin = callable((uid, data) => provisionAdminMembership(db, auth, uid, data))
export const updateAdmin = callable((uid, data) => updateAdminMembership(db, uid, data))
export const correctAttendanceRecord = callable((uid, data) => correctAttendance(db, uid, data))
export const decideLeaveRequest = callable((uid, data) => decideLeave(db, uid, data))
