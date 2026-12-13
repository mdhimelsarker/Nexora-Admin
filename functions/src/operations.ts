import { randomUUID } from 'node:crypto'
import {
  FieldValue,
  FieldPath,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  Timestamp,
  type Transaction,
} from 'firebase-admin/firestore'
import type { Auth } from 'firebase-admin/auth'
import {
  hasDepartmentScope,
  hasPermission,
  isValidDepartmentScope,
  validateMembership,
  type MembershipRecord,
} from './authorization.js'
import { isAdminRole, type AdminPermission, type AdminRole } from './types.js'
import {
  sanitizeAttendance,
  sanitizeEmployee,
  sanitizeFieldWork,
  sanitizeLeave,
  sanitizeLeaveBalance,
  WORKSPACE_ID,
  type EmployeeContext,
  type SanitizedAttendanceRecord,
  type SanitizedEmployee,
  type SanitizedFieldWorkRecord,
  type SanitizedLeaveBalance,
  type SanitizedLeaveRequest,
} from './sanitizers.js'
const SUPPORTED_ATTENDANCE_STATUSES = new Set(['Present', 'Late', 'Half-Day', 'Absent'])
const LEAVE_BALANCE_FIELDS: Record<string, { total: string; used: string }> = {
  sick: { total: 'sickTotal', used: 'sickUsed' },
  casual: { total: 'casualTotal', used: 'casualUsed' },
  annual: { total: 'annualTotal', used: 'annualUsed' },
}

export type AuditAction =
  | 'admin_membership.provisioned'
  | 'admin_membership.status_changed'
  | 'admin_membership.role_changed'
  | 'admin_membership.scope_changed'
  | 'attendance.corrected'
  | 'leave.approved'
  | 'leave.rejected'

export interface AuditEvent {
  actorUid: string
  action: AuditAction
  entityType: 'admin_membership' | 'attendance' | 'leave'
  entityId: string
  previousState: Record<string, unknown> | null
  newState: Record<string, unknown>
  reason: string
  timestamp: FieldValue
}

export interface AttendanceCorrection {
  checkInTime?: string
  checkOutTime?: string
  checkInTimestamp?: number
  checkOutTimestamp?: number
  totalWorkingHours?: string
  overtimeHours?: string
  status?: string
  isLate?: boolean
  isEarlyDeparture?: boolean
}

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string }
  error.code = code
  throw error
}

function requiredString(value: unknown, name: string, minLength = 1): string {
  if (
    typeof value !== 'string'
    || value.trim().length < minLength
    || value.trim().length > 1000
  ) {
    fail('invalid-argument', `${name} must be a string within the allowed length`)
  }
  return value.trim()
}

function requiredDocumentId(value: unknown, name: string): string {
  const id = requiredString(value, name)
  if (id.length > 128 || id.includes('/')) {
    fail('invalid-argument', `${name} is invalid`)
  }
  return id
}

function requiredReason(value: unknown): string {
  return requiredString(value, 'reason', 5)
}

function timestampString(value: unknown): string | undefined {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString()
  return undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalizeCorrection(value: unknown): AttendanceCorrection {
  if (!isRecord(value)) fail('invalid-argument', 'correction must be an object')
  const allowed = new Set([
    'checkInTime',
    'checkOutTime',
    'checkInTimestamp',
    'checkOutTimestamp',
    'totalWorkingHours',
    'overtimeHours',
    'status',
    'isLate',
    'isEarlyDeparture',
  ])
  const keys = Object.keys(value)
  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) {
    fail('invalid-argument', 'correction contains no changes or unsupported fields')
  }
  const correction: AttendanceCorrection = {}
  for (const key of keys) {
    const item = value[key]
    if (key === 'status') {
      if (typeof item !== 'string' || !SUPPORTED_ATTENDANCE_STATUSES.has(item)) {
        fail('invalid-argument', 'status is unsupported')
      }
      correction.status = item
    } else if (key.endsWith('Timestamp')) {
      if (
        typeof item !== 'number'
        || !Number.isSafeInteger(item)
        || item < 0
        || item > Date.now()
      ) {
        fail('invalid-argument', `${key} must be a non-negative timestamp no later than now`)
      }
      correction[key as 'checkInTimestamp' | 'checkOutTimestamp'] = item
    } else if (key === 'isLate' || key === 'isEarlyDeparture') {
      if (typeof item !== 'boolean') fail('invalid-argument', `${key} must be boolean`)
      correction[key] = item
    } else {
      if (typeof item !== 'string' || item.length > 64) {
        fail('invalid-argument', `${key} must be a string of at most 64 characters`)
      }
      if ((key === 'checkInTime' || key === 'checkOutTime')
        && !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(item)) {
        fail('invalid-argument', `${key} must use HH:mm:ss`)
      }
      if ((key === 'totalWorkingHours' || key === 'overtimeHours') && !item.trim()) {
        fail('invalid-argument', `${key} cannot be empty`)
      }
      correction[key as 'checkInTime' | 'checkOutTime' | 'totalWorkingHours' | 'overtimeHours'] = item
    }
  }
  return correction
}

async function authorize(
  transaction: Transaction,
  db: Firestore,
  uid: string | undefined,
  permission?: AdminPermission,
  allowedRoles?: readonly AdminRole[],
): Promise<MembershipRecord> {
  if (!uid) fail('unauthenticated', 'Authentication is required')
  const membershipRef = db.doc(`admin_memberships/${uid}`)
  const workspaceRef = db.doc(`workspaces/${WORKSPACE_ID}`)
  const [membershipSnapshot, workspaceSnapshot] = await Promise.all([
    transaction.get(membershipRef),
    transaction.get(workspaceRef),
  ])
  const membership = membershipSnapshot.data()
  const workspace = workspaceSnapshot.data()
  if (!validateMembership(uid, membershipSnapshot.id, membership, workspace)) {
    fail('permission-denied', 'Active membership and workspace authorization are required')
  }
  if (permission && !hasPermission(membership.role, permission)) {
    fail('permission-denied', 'Role does not permit this operation')
  }
  if (allowedRoles && !allowedRoles.includes(membership.role)) {
    fail('permission-denied', 'Role does not permit this operation')
  }
  return membership
}

function auditRef(db: Firestore) {
  return db.collection('audit_logs').doc(randomUUID())
}

function writeAudit(
  transaction: Transaction,
  ref: DocumentReference,
  event: Omit<AuditEvent, 'timestamp'>,
): void {
  transaction.create(ref, { ...event, timestamp: FieldValue.serverTimestamp() })
}

function membershipState(data: DocumentData): Record<string, unknown> {
  return {
    uid: data.uid,
    workspaceId: data.workspaceId,
    role: data.role,
    status: data.status,
    ...(Array.isArray(data.departmentIds) ? { departmentIds: data.departmentIds } : {}),
  }
}

async function verifyDepartments(
  transaction: Transaction,
  db: Firestore,
  departmentIds: string[],
): Promise<void> {
  const refs = departmentIds.map((id) => db.doc(`departments/${id}`))
  const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)))
  if (snapshots.some((snapshot) =>
    !snapshot.exists
    || snapshot.get('workspaceId') !== WORKSPACE_ID
    || snapshot.get('status') !== 'active')) {
    fail('failed-precondition', 'Every assigned department must be an active nexora_main department')
  }
}

export async function listAdminMemberships(db: Firestore, actorUid: string | undefined) {
  return db.runTransaction(async (transaction) => {
    await authorize(transaction, db, actorUid, 'admin_memberships.read', ['super_admin'])
    const snapshot = await transaction.get(
      db.collection('admin_memberships').where('workspaceId', '==', WORKSPACE_ID),
    )
    return snapshot.docs.flatMap((document) => {
      const data = document.data()
      const createdAt = timestampString(data.createdAt)
      const updatedAt = timestampString(data.updatedAt)
      if (
        data.uid !== document.id
        || !isAdminRole(data.role)
        || (data.status !== 'active' && data.status !== 'disabled')
        || (data.role === 'department_manager' && !isValidDepartmentScope(data.departmentIds))
        || !createdAt
        || !updatedAt
      ) return []
      return [{
        uid: document.id,
        email: typeof data.email === 'string' ? data.email : '',
        displayName: typeof data.displayName === 'string' ? data.displayName : '',
        role: data.role,
        status: data.status,
        ...(Array.isArray(data.departmentIds) ? { departmentIds: data.departmentIds } : {}),
        createdAt,
        updatedAt,
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      }]
    })
  })
}

export interface EmployeeDirectoryInput {
  departmentId?: string
  pageSize?: number
  pageToken?: string
}

function normalizeEmployeeDirectoryInput(value: unknown): EmployeeDirectoryInput {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  const allowed = new Set(['departmentId', 'pageSize', 'pageToken'])
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    fail('invalid-argument', 'Request contains unsupported fields')
  }
  const input: EmployeeDirectoryInput = {}
  if (value.departmentId !== undefined) {
    input.departmentId = requiredDocumentId(value.departmentId, 'departmentId')
  }
  if (value.pageSize !== undefined) {
    if (!Number.isSafeInteger(value.pageSize) || Number(value.pageSize) < 1 || Number(value.pageSize) > 100) {
      fail('invalid-argument', 'pageSize must be an integer from 1 to 100')
    }
    input.pageSize = Number(value.pageSize)
  }
  if (value.pageToken !== undefined) {
    input.pageToken = requiredDocumentId(value.pageToken, 'pageToken')
  }
  return input
}

export async function listEmployeeDirectory(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<{
  employees: SanitizedEmployee[]
  nextPageToken: string | null
}> {
  const input = normalizeEmployeeDirectoryInput(value)
  const pageSize = input.pageSize ?? 50
  return db.runTransaction(async (transaction) => {
    const actor = await authorize(
      transaction,
      db,
      actorUid,
      'employees.read',
      ['super_admin', 'hr_admin', 'department_manager'],
    )
    const isManager = actor.role === 'department_manager'
    if (isManager) {
      if (!input.departmentId || !hasDepartmentScope(actor, input.departmentId)) {
        fail('permission-denied', 'Department scope does not permit this directory request')
      }
    }
    if (input.departmentId) {
      const department = await transaction.get(db.doc(`departments/${input.departmentId}`))
      if (
        !department.exists
        || department.get('workspaceId') !== WORKSPACE_ID
        || department.get('status') !== 'active'
      ) {
        fail('failed-precondition', 'The requested department is not active in nexora_main')
      }
    }

    let query = db.collection('users').where('role', '==', 'employee')
    if (input.departmentId) {
      query = query
        .where('workspaceId', '==', WORKSPACE_ID)
        .where('departmentId', '==', input.departmentId)
    }
    const fetchLimit = input.departmentId ? pageSize + 1 : Math.min(pageSize * 3 + 1, 300)
    query = query.orderBy(FieldPath.documentId()).limit(fetchLimit)
    if (input.pageToken) query = query.startAfter(input.pageToken)

    const fields = isManager
      ? ['uid', 'employeeId', 'name', 'departmentId', 'isActive', 'role', 'workspaceId']
      : [
          'uid',
          'employeeId',
          'name',
          'email',
          'phone',
          'departmentId',
          'department',
          'joiningDate',
          'isActive',
          'active',
          'isFaceRegistered',
          'faceRegistered',
          'role',
          'workspaceId',
        ]
    const snapshot = await transaction.get(query.select(...fields))
    const valid = snapshot.docs.flatMap((document) => {
      const sanitized = sanitizeEmployee(document.id, document.data(), {
        minimal: isManager,
        includeLegacyMetadata: !isManager,
      })
      return sanitized ? [sanitized] : []
    })
    const employees = valid.slice(0, pageSize)
    const hasMore = valid.length > pageSize || snapshot.docs.length === fetchLimit
    return {
      employees,
      nextPageToken: hasMore ? employees[employees.length - 1]?.uid ?? null : null,
    }
  })
}

export async function provisionAdminMembership(
  db: Firestore,
  auth: Auth,
  actorUid: string | undefined,
  input: unknown,
): Promise<void> {
  if (!isRecord(input)) fail('invalid-argument', 'Request must be an object')
  const targetUid = requiredDocumentId(input.targetUid, 'targetUid')
  const reason = requiredReason(input.reason)
  if (!isAdminRole(input.role) || input.role === 'super_admin') {
    fail('invalid-argument', 'Only supported non-super_admin roles can be provisioned')
  }
  const role = input.role
  const departmentIds = input.departmentIds
  if (role === 'department_manager') {
    if (!isValidDepartmentScope(departmentIds)) {
      fail('invalid-argument', 'departmentIds are required for department_manager')
    }
  } else if (departmentIds !== undefined) {
    fail('invalid-argument', 'Department scope is only valid for department_manager')
  }

  await db.runTransaction(async (transaction) => {
    await authorize(transaction, db, actorUid, 'admin_memberships.provision', ['super_admin'])
  })

  let user
  try {
    user = await auth.getUser(targetUid)
  } catch (error) {
    if (isRecord(error) && error.code === 'auth/user-not-found') {
      fail('not-found', 'Target Firebase Auth user was not found')
    }
    throw error
  }
  if (user.disabled || !user.emailVerified) {
    fail('failed-precondition', 'Target must be an existing Firebase Auth user with a verified email')
  }
  const targetName = user.displayName?.trim() || ''
  const membershipRef = db.doc(`admin_memberships/${targetUid}`)
  const audit = auditRef(db)

  await db.runTransaction(async (transaction) => {
    const actor = await authorize(transaction, db, actorUid, 'admin_memberships.provision', ['super_admin'])
    const target = await transaction.get(membershipRef)
    if (target.exists) fail('already-exists', 'Admin membership already exists')
    if (role === 'department_manager') {
      await verifyDepartments(transaction, db, departmentIds as string[])
    }
    const membershipData = {
      uid: targetUid,
      email: user.email ?? '',
      displayName: targetName,
      photoURL: user.photoURL ?? null,
      workspaceId: WORKSPACE_ID,
      role,
      status: 'active',
      ...(role === 'department_manager' ? { departmentIds } : {}),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    }
    transaction.create(membershipRef, membershipData)
    writeAudit(transaction, audit, {
      actorUid: actor.uid,
      action: 'admin_membership.provisioned',
      entityType: 'admin_membership',
      entityId: targetUid,
      previousState: null,
      newState: membershipState(membershipData),
      reason,
    })
  })
}

export async function updateAdminMembership(
  db: Firestore,
  actorUid: string | undefined,
  input: unknown,
): Promise<void> {
  if (!isRecord(input)) fail('invalid-argument', 'Request must be an object')
  const targetUid = requiredDocumentId(input.targetUid, 'targetUid')
  const reason = requiredReason(input.reason)
  const hasStatus = input.status !== undefined
  const hasRole = input.role !== undefined
  const hasDepartmentIds = input.departmentIds !== undefined
  if ((hasStatus && (hasRole || hasDepartmentIds)) || (!hasStatus && !hasRole && !hasDepartmentIds)) {
    fail('invalid-argument', 'Supply exactly one membership change')
  }
  const allowedInputKeys = new Set([
    'targetUid',
    'reason',
    ...(hasStatus ? ['status'] : []),
    ...(hasRole ? ['role'] : []),
    ...(hasDepartmentIds ? ['departmentIds'] : []),
  ])
  if (Object.keys(input).some((key) => !allowedInputKeys.has(key))) {
    fail('invalid-argument', 'Request contains unsupported membership fields')
  }
  let permission: AdminPermission
  if (input.status !== undefined) permission = 'admin_memberships.status.manage'
  else if (input.role !== undefined) permission = 'admin_memberships.role.manage'
  else if (input.departmentIds !== undefined) permission = 'admin_memberships.scope.manage'
  else fail('invalid-argument', 'No supported membership change was supplied')
  const membershipRef = db.doc(`admin_memberships/${targetUid}`)
  const audit = auditRef(db)
  await db.runTransaction(async (transaction) => {
    const actor = await authorize(transaction, db, actorUid, permission, ['super_admin'])
    const targetSnapshot = await transaction.get(membershipRef)
    const target = targetSnapshot.data()
    if (
      !target
      || target.uid !== targetUid
      || target.workspaceId !== WORKSPACE_ID
      || !isAdminRole(target.role)
      || (target.status !== 'active' && target.status !== 'disabled')
      || (target.role === 'department_manager' && !isValidDepartmentScope(target.departmentIds))
    ) {
      fail('not-found', 'Target admin membership was not found in nexora_main')
    }
    if (target.role === 'super_admin') {
      fail('failed-precondition', 'Super Admin membership changes require out-of-band trusted provisioning')
    }
    if (targetUid === actor.uid && input.status === 'disabled') {
      fail('failed-precondition', 'An actor cannot disable their own membership')
    }
    const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() }
    let action: AuditAction = 'admin_membership.status_changed'
    let removesDepartmentScope = false
    if (input.status !== undefined) {
      if (input.status !== 'active' && input.status !== 'disabled') {
        fail('invalid-argument', 'status must be active or disabled')
      }
      updates.status = input.status
      action = 'admin_membership.status_changed'
    } else if (input.role !== undefined) {
      if (!isAdminRole(input.role) || input.role === 'super_admin') {
        fail('invalid-argument', 'Only supported non-super_admin roles can be assigned')
      }
      if (input.role === 'department_manager') {
        if (!isValidDepartmentScope(input.departmentIds)) {
          fail('invalid-argument', 'departmentIds are required for department_manager')
        }
        const ids = input.departmentIds
        await verifyDepartments(transaction, db, ids)
        updates.departmentIds = ids
      } else if (input.departmentIds !== undefined) {
        fail('invalid-argument', 'Department scope is only valid for department_manager')
      } else if (target.role === 'department_manager') {
        updates.departmentIds = FieldValue.delete()
        removesDepartmentScope = true
      }
      updates.role = input.role
      action = 'admin_membership.role_changed'
    } else if (input.departmentIds !== undefined) {
      if (target.role !== 'department_manager' || !isValidDepartmentScope(input.departmentIds)) {
        fail('invalid-argument', 'Only department_manager memberships accept departmentIds')
      }
      await verifyDepartments(transaction, db, input.departmentIds)
      updates.departmentIds = input.departmentIds
      action = 'admin_membership.scope_changed'
    }

    transaction.update(membershipRef, updates)
    const nextState = {
      ...membershipState(target),
      ...(updates.status !== undefined ? { status: updates.status } : {}),
      ...(updates.role !== undefined ? { role: updates.role } : {}),
      ...(Array.isArray(updates.departmentIds) ? { departmentIds: updates.departmentIds } : {}),
    }
    if (removesDepartmentScope) delete nextState.departmentIds
    writeAudit(transaction, audit, {
      actorUid: actor.uid,
      action,
      entityType: 'admin_membership',
      entityId: targetUid,
      previousState: membershipState(target),
      newState: nextState,
      reason,
    })
  })
}

export async function correctAttendance(
  db: Firestore,
  actorUid: string | undefined,
  input: unknown,
): Promise<void> {
  if (!isRecord(input)) fail('invalid-argument', 'Request must be an object')
  const attendanceId = requiredDocumentId(input.attendanceId, 'attendanceId')
  const reason = requiredReason(input.reason)
  const correction = normalizeCorrection(input.correction)
  const attendanceRef = db.doc(`attendance/${attendanceId}`)
  const audit = auditRef(db)
  await db.runTransaction(async (transaction) => {
    const actor = await authorize(transaction, db, actorUid, 'attendance.correct', ['super_admin', 'attendance_admin'])
    const attendanceSnapshot = await transaction.get(attendanceRef)
    const attendance = attendanceSnapshot.data()
    if (
      !attendance
      || attendance.workspaceId !== WORKSPACE_ID
      || typeof attendance.uid !== 'string'
      || !attendance.uid
    ) {
      fail('failed-precondition', 'Attendance must have verified workspace and employee ownership fields')
    }
    const checkInTimestamp = correction.checkInTimestamp ?? attendance.checkInTimestamp
    const checkOutTimestamp = correction.checkOutTimestamp ?? attendance.checkOutTimestamp
    if (
      !Number.isSafeInteger(checkInTimestamp)
      || checkInTimestamp < 0
      || checkInTimestamp > Date.now()
      || !Number.isSafeInteger(checkOutTimestamp)
      || checkOutTimestamp < 0
      || checkOutTimestamp > Date.now()
    ) {
      fail('failed-precondition', 'Attendance timestamps must be valid non-future integers')
    }
    if (
      typeof checkInTimestamp === 'number'
      && typeof checkOutTimestamp === 'number'
      && checkInTimestamp > 0
      && checkOutTimestamp > 0
      && checkOutTimestamp < checkInTimestamp
    ) {
      fail('invalid-argument', 'Check-out timestamp cannot precede check-in timestamp')
    }
    const employeeSnapshot = await transaction.get(db.doc(`users/${attendance.uid}`))
    if (
      !employeeSnapshot.exists
      || employeeSnapshot.get('uid') !== attendance.uid
      || employeeSnapshot.get('workspaceId') !== WORKSPACE_ID
      || employeeSnapshot.get('isActive') !== true
    ) {
      fail('failed-precondition', 'Employee ownership must be verified before correction')
    }
    const nextState = { ...correction, correctedByUid: actor.uid, correctionReason: reason }
    transaction.update(attendanceRef, {
      ...correction,
      correctedByUid: actor.uid,
      correctionReason: reason,
      correctedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    })
    writeAudit(transaction, audit, {
      actorUid: actor.uid,
      action: 'attendance.corrected',
      entityType: 'attendance',
      entityId: attendanceId,
      previousState: attendanceState(attendance, Object.keys(correction)),
      newState: nextState,
      reason,
    })
  })
}

function attendanceState(data: DocumentData, changedKeys: string[]): Record<string, unknown> {
  const keys = ['uid', 'workspaceId', ...changedKeys]
  return Object.fromEntries(keys.flatMap((key) => data[key] === undefined ? [] : [[key, data[key]]]))
}

function leaveState(data: DocumentData): Record<string, unknown> {
  return {
    uid: data.uid,
    workspaceId: data.workspaceId,
    leaveType: data.leaveType,
    durationDays: data.durationDays,
    status: data.status,
    approverId: data.approverId ?? '',
    decisionComments: data.decisionComments ?? '',
  }
}

export async function decideLeave(
  db: Firestore,
  actorUid: string | undefined,
  input: unknown,
): Promise<void> {
  if (!isRecord(input)) fail('invalid-argument', 'Request must be an object')
  if (Object.keys(input).some((key) => !['leaveId', 'decision', 'reason'].includes(key))) {
    fail('invalid-argument', 'Request contains unsupported leave decision fields')
  }
  const leaveId = requiredDocumentId(input.leaveId, 'leaveId')
  const decision = input.decision
  if (decision !== 'Approved' && decision !== 'Rejected') {
    fail('invalid-argument', 'decision must be Approved or Rejected')
  }
  const comments = requiredReason(input.reason)
  const leaveRef = db.doc(`leaves/${leaveId}`)
  const audit = auditRef(db)
  await db.runTransaction(async (transaction) => {
    const actor = await authorize(transaction, db, actorUid)
    const leaveSnapshot = await transaction.get(leaveRef)
    const leave = leaveSnapshot.data()
    if (
      !leave
      || leave.workspaceId !== WORKSPACE_ID
      || typeof leave.uid !== 'string'
      || !leave.uid
      || leave.status !== 'Pending'
      || !Number.isSafeInteger(leave.durationDays)
      || leave.durationDays <= 0
    ) {
      fail('failed-precondition', 'Leave must be a pending, workspace-owned request with a valid employee and duration')
    }
    const mayReviewAll = hasPermission(actor.role, 'leaves.review')
    const canReviewDepartment = hasPermission(actor.role, 'leaves.review_assigned_department')
    if (!mayReviewAll && !canReviewDepartment) {
      fail('permission-denied', 'Role does not permit this operation')
    }
    const mayReviewDepartment = canReviewDepartment && hasDepartmentScope(actor, leave.departmentId)
    if (!mayReviewAll && !mayReviewDepartment) {
      fail('permission-denied', 'Role or department scope does not permit this leave decision')
    }
    const employeeSnapshot = await transaction.get(db.doc(`users/${leave.uid}`))
    if (
      !employeeSnapshot.exists
      || employeeSnapshot.get('uid') !== leave.uid
      || employeeSnapshot.get('workspaceId') !== WORKSPACE_ID
      || employeeSnapshot.get('isActive') !== true
    ) {
      fail('failed-precondition', 'Employee ownership must be verified before leave review')
    }
    if (mayReviewDepartment) {
      const departmentSnapshot = await transaction.get(db.doc(`departments/${leave.departmentId}`))
      if (
        !departmentSnapshot.exists
        || departmentSnapshot.get('workspaceId') !== WORKSPACE_ID
        || departmentSnapshot.get('status') !== 'active'
        || employeeSnapshot.get('departmentId') !== leave.departmentId
      ) {
        fail('failed-precondition', 'Employee department assignment must match the manager scope')
      }
    }

    const before = leaveState(leave)
    const updates: Record<string, unknown> = {
      status: decision,
      approverId: actor.uid,
      approverName: actor.displayName || actor.uid,
      decisionComments: comments,
      decisionTimestamp: Date.now(),
    }
    let nextBalance: Record<string, unknown> | undefined
    let previousBalance: Record<string, unknown> | undefined
    if (decision === 'Approved') {
      const balanceShape = LEAVE_BALANCE_FIELDS[String(leave.leaveType).toLowerCase()]
      if (!balanceShape) fail('failed-precondition', 'This leave type has no approved balance policy')
      const balanceRef = db.doc(`leave_balances/${leave.uid}`)
      const balanceSnapshot = await transaction.get(balanceRef)
      const balance = balanceSnapshot.data()
      const total = balance?.[balanceShape.total]
      const used = balance?.[balanceShape.used]
      if (
        !balance
        || balance.uid !== leave.uid
        || balance.workspaceId !== WORKSPACE_ID
        || !Number.isSafeInteger(total)
        || total < 0
        || !Number.isSafeInteger(used)
        || used < 0
        || used > total
        || total < used + leave.durationDays
      ) {
        fail('failed-precondition', 'A verified balance with sufficient remaining days is required')
      }
      previousBalance = {
        uid: balance.uid,
        workspaceId: balance.workspaceId,
        [balanceShape.total]: total,
        [balanceShape.used]: used,
      }
      nextBalance = {
        [balanceShape.used]: used + leave.durationDays,
      }
      transaction.update(balanceRef, {
        ...nextBalance,
        updatedAt: FieldValue.serverTimestamp(),
      })
    }
    transaction.update(leaveRef, updates)
    writeAudit(transaction, audit, {
      actorUid: actor.uid,
      action: decision === 'Approved' ? 'leave.approved' : 'leave.rejected',
      entityType: 'leave',
      entityId: leaveId,
      previousState: { leave: before, ...(previousBalance ? { balance: previousBalance } : {}) },
      newState: {
        leave: leaveState({ ...leave, ...updates }),
        ...(nextBalance ? { balance: nextBalance } : {}),
      },
      reason: comments,
    })
  })
}

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function optionalDateOnly(value: unknown, name: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !DATE_ONLY_PATTERN.test(value)) {
    fail('invalid-argument', `${name} must use YYYY-MM-DD`)
  }
  const parsed = Date.parse(`${value}T00:00:00Z`)
  if (Number.isNaN(parsed)) {
    fail('invalid-argument', `${name} must be a valid calendar date`)
  }
  return value
}

function optionalPageSize(value: unknown, defaultValue = 50): number {
  if (value === undefined) return defaultValue
  if (!Number.isSafeInteger(value) || Number(value) < 1 || Number(value) > 100) {
    fail('invalid-argument', 'pageSize must be an integer from 1 to 100')
  }
  return Number(value)
}

function assertAllowedKeys(input: Record<string, unknown>, allowed: string[]): void {
  const allowedSet = new Set(allowed)
  if (Object.keys(input).some((key) => !allowedSet.has(key))) {
    fail('invalid-argument', 'Request contains unsupported fields')
  }
}

async function loadEmployeeContextMap(
  transaction: Transaction,
  db: Firestore,
  uids: Iterable<string>,
): Promise<Map<string, EmployeeContext>> {
  const uniqueUids = [...new Set([...uids].filter((uid) => typeof uid === 'string' && uid.length > 0))]
  const contextMap = new Map<string, EmployeeContext>()
  for (let offset = 0; offset < uniqueUids.length; offset += 30) {
    const chunk = uniqueUids.slice(offset, offset + 30)
    const snapshot = await transaction.get(
      db.collection('users')
        .where(FieldPath.documentId(), 'in', chunk)
        .select('uid', 'employeeId', 'name', 'department', 'departmentId', 'workspaceId'),
    )
    for (const docSnapshot of snapshot.docs) {
      const data = docSnapshot.data()
      if (data.workspaceId !== undefined && data.workspaceId !== WORKSPACE_ID) continue
      if (data.uid !== docSnapshot.id) continue
      contextMap.set(docSnapshot.id, {
        uid: docSnapshot.id,
        employeeId: typeof data.employeeId === 'string' ? data.employeeId : '',
        name: typeof data.name === 'string' ? data.name : '',
        department: typeof data.department === 'string' ? data.department : '',
        departmentId: typeof data.departmentId === 'string' ? data.departmentId : '',
      })
    }
  }
  return contextMap
}

async function verifyDepartmentScopeForRead(
  transaction: Transaction,
  db: Firestore,
  actor: MembershipRecord,
  departmentId: string | undefined,
): Promise<void> {
  if (actor.role === 'department_manager') {
    if (!departmentId || !hasDepartmentScope(actor, departmentId)) {
      fail('permission-denied', 'Department scope does not permit this request')
    }
  }
  if (departmentId) {
    const department = await transaction.get(db.doc(`departments/${departmentId}`))
    if (
      !department.exists
      || department.get('workspaceId') !== WORKSPACE_ID
      || department.get('status') !== 'active'
    ) {
      fail('failed-precondition', 'The requested department is not active in nexora_main')
    }
  }
}

export interface ListAttendanceInput {
  startDate?: string
  endDate?: string
  status?: string
  departmentId?: string
  pageSize?: number
  pageToken?: string
}

export async function listAttendanceRecords(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<{
  records: SanitizedAttendanceRecord[]
  nextPageToken: string | null
}> {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  assertAllowedKeys(value, ['startDate', 'endDate', 'status', 'departmentId', 'pageSize', 'pageToken'])
  const startDate = optionalDateOnly(value.startDate, 'startDate')
  const endDate = optionalDateOnly(value.endDate, 'endDate')
  if (startDate && endDate && startDate > endDate) {
    fail('invalid-argument', 'startDate cannot be after endDate')
  }
  const statusFilter = value.status !== undefined
    ? requiredString(value.status, 'status')
    : undefined
  if (statusFilter && !['Present', 'Late', 'Half-day', 'Half-Day', 'Absent'].includes(statusFilter)) {
    fail('invalid-argument', 'status is unsupported')
  }
  const departmentId = value.departmentId !== undefined
    ? requiredDocumentId(value.departmentId, 'departmentId')
    : undefined
  const pageSize = optionalPageSize(value.pageSize, 50)
  const pageToken = value.pageToken !== undefined
    ? requiredDocumentId(value.pageToken, 'pageToken')
    : undefined

  return db.runTransaction(async (transaction) => {
    const actor = await authorize(
      transaction,
      db,
      actorUid,
      'attendance.read',
      ['super_admin', 'hr_admin', 'attendance_admin', 'department_manager'],
    )
    await verifyDepartmentScopeForRead(transaction, db, actor, departmentId)

    let query: FirebaseFirestore.Query = db.collection('attendance')
    if (departmentId) {
      query = query
        .where('workspaceId', '==', WORKSPACE_ID)
        .where('departmentId', '==', departmentId)
        .orderBy(FieldPath.documentId())
    } else {
      if (startDate) query = query.where('date', '>=', startDate)
      if (endDate) query = query.where('date', '<=', endDate)
      query = query.orderBy('date', 'desc')
    }
    if (pageToken) {
      const cursor = await transaction.get(db.doc(`attendance/${pageToken}`))
      if (cursor.exists) query = query.startAfter(cursor)
    }

    const fetchLimit = Math.min(pageSize * 3 + 1, 300)
    const snapshot = await transaction.get(query.limit(fetchLimit))
    const contextMap = await loadEmployeeContextMap(
      transaction,
      db,
      snapshot.docs.map((document) => document.get('uid')).filter((id): id is string => typeof id === 'string'),
    )
    const normalizedFilter = statusFilter === 'Half-Day' ? 'Half-day' : statusFilter
    const valid = snapshot.docs.flatMap((document) => {
      const data = document.data()
      const uid = typeof data.uid === 'string' ? data.uid : ''
      const sanitized = sanitizeAttendance(document.id, data, contextMap.get(uid))
      if (!sanitized) return []
      if (departmentId && sanitized.date && startDate && sanitized.date < startDate) return []
      if (departmentId && sanitized.date && endDate && sanitized.date > endDate) return []
      if (normalizedFilter && sanitized.status !== normalizedFilter) return []
      return [sanitized]
    })
    const records = valid.slice(0, pageSize)
    const hasMore = valid.length > pageSize || snapshot.docs.length === fetchLimit
    return {
      records,
      nextPageToken: hasMore ? records[records.length - 1]?.attendanceId ?? null : null,
    }
  })
}

export async function listLeaveRequests(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<{
  leaves: SanitizedLeaveRequest[]
  nextPageToken: string | null
}> {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  assertAllowedKeys(value, ['status', 'startDate', 'endDate', 'departmentId', 'pageSize', 'pageToken'])
  const statusFilter = value.status !== undefined
    ? requiredString(value.status, 'status')
    : undefined
  if (statusFilter && !['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(statusFilter)) {
    fail('invalid-argument', 'status is unsupported')
  }
  const startDate = optionalDateOnly(value.startDate, 'startDate')
  const endDate = optionalDateOnly(value.endDate, 'endDate')
  if (startDate && endDate && startDate > endDate) {
    fail('invalid-argument', 'startDate cannot be after endDate')
  }
  const departmentId = value.departmentId !== undefined
    ? requiredDocumentId(value.departmentId, 'departmentId')
    : undefined
  const pageSize = optionalPageSize(value.pageSize, 50)
  const pageToken = value.pageToken !== undefined
    ? requiredDocumentId(value.pageToken, 'pageToken')
    : undefined

  return db.runTransaction(async (transaction) => {
    const actor = await authorize(
      transaction,
      db,
      actorUid,
      'leaves.read',
      ['super_admin', 'hr_admin', 'department_manager'],
    )
    await verifyDepartmentScopeForRead(transaction, db, actor, departmentId)

    let query: FirebaseFirestore.Query = db.collection('leaves')
    if (departmentId) {
      query = query
        .where('workspaceId', '==', WORKSPACE_ID)
        .where('departmentId', '==', departmentId)
        .orderBy(FieldPath.documentId())
    } else {
      query = query.orderBy('appliedTimestamp', 'desc')
    }
    if (pageToken) {
      const cursor = await transaction.get(db.doc(`leaves/${pageToken}`))
      if (cursor.exists) query = query.startAfter(cursor)
    }

    const fetchLimit = Math.min(pageSize * 3 + 1, 300)
    const snapshot = await transaction.get(query.limit(fetchLimit))
    const contextMap = await loadEmployeeContextMap(
      transaction,
      db,
      snapshot.docs.map((document) => document.get('uid')).filter((id): id is string => typeof id === 'string'),
    )
    const valid = snapshot.docs.flatMap((document) => {
      const data = document.data()
      const uid = typeof data.uid === 'string' ? data.uid : ''
      const sanitized = sanitizeLeave(document.id, data, contextMap.get(uid))
      if (!sanitized) return []
      if (statusFilter && sanitized.status !== statusFilter) return []
      if (startDate && sanitized.endDate && sanitized.endDate < startDate) return []
      if (endDate && sanitized.startDate && sanitized.startDate > endDate) return []
      return [sanitized]
    })
    const leaves = valid.slice(0, pageSize)
    const hasMore = valid.length > pageSize || snapshot.docs.length === fetchLimit
    return {
      leaves,
      nextPageToken: hasMore ? leaves[leaves.length - 1]?.leaveId ?? null : null,
    }
  })
}

export async function listEmployeeLeaveBalances(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<{
  balances: SanitizedLeaveBalance[]
  nextPageToken: string | null
}> {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  assertAllowedKeys(value, ['pageSize', 'pageToken'])
  const pageSize = optionalPageSize(value.pageSize, 50)
  const pageToken = value.pageToken !== undefined
    ? requiredDocumentId(value.pageToken, 'pageToken')
    : undefined

  return db.runTransaction(async (transaction) => {
    await authorize(
      transaction,
      db,
      actorUid,
      'leave_balances.read',
      ['super_admin', 'hr_admin'],
    )
    const fetchLimit = Math.min(pageSize * 2 + 1, 200)
    let query: FirebaseFirestore.Query = db.collection('leave_balances')
      .orderBy(FieldPath.documentId())
      .limit(fetchLimit)
    if (pageToken) query = query.startAfter(pageToken)

    const snapshot = await transaction.get(query)
    const contextMap = await loadEmployeeContextMap(
      transaction,
      db,
      snapshot.docs.map((document) => document.id),
    )
    const valid = snapshot.docs.flatMap((document) => {
      const sanitized = sanitizeLeaveBalance(document.id, document.data(), contextMap.get(document.id))
      return sanitized ? [sanitized] : []
    })
    const balances = valid.slice(0, pageSize)
    const hasMore = valid.length > pageSize || snapshot.docs.length === fetchLimit
    return {
      balances,
      nextPageToken: hasMore ? balances[balances.length - 1]?.uid ?? null : null,
    }
  })
}

export async function listFieldWorkRecords(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<{
  fieldWork: SanitizedFieldWorkRecord[]
  nextPageToken: string | null
}> {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  assertAllowedKeys(value, ['status', 'startDate', 'endDate', 'pageSize', 'pageToken'])
  const statusFilter = value.status !== undefined
    ? requiredString(value.status, 'status')
    : undefined
  if (statusFilter && !['Active', 'Completed', 'Scheduled'].includes(statusFilter)) {
    fail('invalid-argument', 'status is unsupported')
  }
  const startDate = optionalDateOnly(value.startDate, 'startDate')
  const endDate = optionalDateOnly(value.endDate, 'endDate')
  if (startDate && endDate && startDate > endDate) {
    fail('invalid-argument', 'startDate cannot be after endDate')
  }
  const pageSize = optionalPageSize(value.pageSize, 50)
  const pageToken = value.pageToken !== undefined
    ? requiredDocumentId(value.pageToken, 'pageToken')
    : undefined

  return db.runTransaction(async (transaction) => {
    await authorize(
      transaction,
      db,
      actorUid,
      'field_work.read',
      ['super_admin', 'attendance_admin'],
    )
    const fetchLimit = Math.min(pageSize * 3 + 1, 300)
    let query: FirebaseFirestore.Query = db.collection('field_work').orderBy('startTime', 'desc')
    if (pageToken) {
      const cursor = await transaction.get(db.doc(`field_work/${pageToken}`))
      if (cursor.exists) query = query.startAfter(cursor)
    }
    const snapshot = await transaction.get(query.limit(fetchLimit))
    const contextMap = await loadEmployeeContextMap(
      transaction,
      db,
      snapshot.docs.map((document) => document.get('uid')).filter((id): id is string => typeof id === 'string'),
    )
    const valid = snapshot.docs.flatMap((document) => {
      const data = document.data()
      const uid = typeof data.uid === 'string' ? data.uid : ''
      const sanitized = sanitizeFieldWork(document.id, data, contextMap.get(uid))
      if (!sanitized) return []
      if (statusFilter && sanitized.status !== statusFilter) return []
      const recordDate = sanitized.startTime.slice(0, 10)
      if (startDate && recordDate && recordDate < startDate) return []
      if (endDate && recordDate && recordDate > endDate) return []
      return [sanitized]
    })
    const fieldWork = valid.slice(0, pageSize)
    const hasMore = valid.length > pageSize || snapshot.docs.length === fetchLimit
    return {
      fieldWork,
      nextPageToken: hasMore ? fieldWork[fieldWork.length - 1]?.fieldWorkId ?? null : null,
    }
  })
}

export interface DashboardSummaryResult {
  date: string
  totalEmployees: number
  activeEmployees: number
  presentToday: number
  lateToday: number
  halfDayToday: number
  absentToday: number
  pendingLeavesCount: number | null
  activeFieldWorkCount: number | null
  totalFieldWorkCount: number | null
  hasLegacyUnscopedRecords: boolean
  departmentBreakdown: Array<{ name: string; value: number }>
  recentAttendance: SanitizedAttendanceRecord[]
  pendingLeaves: SanitizedLeaveRequest[]
}

export async function getDashboardSummary(
  db: Firestore,
  actorUid: string | undefined,
  value: unknown,
): Promise<DashboardSummaryResult> {
  if (!isRecord(value)) fail('invalid-argument', 'Request must be an object')
  assertAllowedKeys(value, ['date'])
  const date = optionalDateOnly(value.date, 'date') ?? new Date().toISOString().slice(0, 10)

  return db.runTransaction(async (transaction) => {
    const actor = await authorize(
      transaction,
      db,
      actorUid,
      'dashboard.read',
      ['super_admin', 'hr_admin', 'attendance_admin', 'department_manager'],
    )
    const isManager = actor.role === 'department_manager'
    const allowedDepartments = new Set<string>()
    if (isManager && actor.departmentIds) {
      const departmentSnapshots = await Promise.all(
        actor.departmentIds.map((id) => transaction.get(db.doc(`departments/${id}`))),
      )
      for (const departmentSnapshot of departmentSnapshots) {
        if (
          departmentSnapshot.exists
          && departmentSnapshot.get('workspaceId') === WORKSPACE_ID
          && departmentSnapshot.get('status') === 'active'
        ) {
          allowedDepartments.add(departmentSnapshot.id)
        }
      }
    }

    const canReadLeaves = hasPermission(actor.role, 'leaves.read')
    const canReadFieldWork = hasPermission(actor.role, 'field_work.read')

    let usersQuery: FirebaseFirestore.Query = db.collection('users')
      .where('role', '==', 'employee')
      .select('uid', 'employeeId', 'name', 'department', 'departmentId', 'isActive', 'active', 'role', 'workspaceId')
    let attendanceQuery: FirebaseFirestore.Query = db.collection('attendance')
      .where('date', '==', date)
      .orderBy(FieldPath.documentId())
    if (isManager) {
      usersQuery = db.collection('users')
        .where('workspaceId', '==', WORKSPACE_ID)
        .where('role', '==', 'employee')
        .select('uid', 'employeeId', 'name', 'departmentId', 'isActive', 'role', 'workspaceId')
      attendanceQuery = db.collection('attendance')
        .where('workspaceId', '==', WORKSPACE_ID)
        .where('date', '==', date)
    }

    const [usersSnapshot, attendanceSnapshot, leavesSnapshot, fieldWorkSnapshot] = await Promise.all([
      transaction.get(usersQuery.limit(500)),
      transaction.get(attendanceQuery.limit(500)),
      canReadLeaves
        ? transaction.get(
          (isManager
            ? db.collection('leaves').where('workspaceId', '==', WORKSPACE_ID).where('status', '==', 'Pending')
            : db.collection('leaves').where('status', '==', 'Pending')
          ).limit(200),
        )
        : Promise.resolve(null),
      canReadFieldWork
        ? transaction.get(db.collection('field_work').limit(500))
        : Promise.resolve(null),
    ])

    let hasLegacyUnscopedRecords = false
    const contextMap = new Map<string, EmployeeContext>()
    const departmentCounts = new Map<string, number>()
    let totalEmployees = 0
    let activeEmployees = 0

    for (const document of usersSnapshot.docs) {
      const raw = document.data()
      const employee = sanitizeEmployee(document.id, raw, {
        minimal: false,
        includeLegacyMetadata: true,
      })
      if (!employee) continue
      if (isManager && !allowedDepartments.has(employee.departmentId)) continue
      if (employee.ownershipScope === 'legacy_unscoped') hasLegacyUnscopedRecords = true
      totalEmployees += 1
      if (employee.isActive) {
        activeEmployees += 1
        const deptLabel = employee.department || employee.departmentId || 'Unassigned'
        departmentCounts.set(deptLabel, (departmentCounts.get(deptLabel) ?? 0) + 1)
      }
      contextMap.set(employee.uid, {
        uid: employee.uid,
        employeeId: employee.employeeId,
        name: employee.name,
        department: employee.department ?? '',
        departmentId: employee.departmentId,
      })
    }

    const todayAttendance: SanitizedAttendanceRecord[] = []
    for (const document of attendanceSnapshot.docs) {
      const raw = document.data()
      const uid = typeof raw.uid === 'string' ? raw.uid : ''
      const sanitized = sanitizeAttendance(document.id, raw, contextMap.get(uid))
      if (!sanitized) continue
      if (isManager && !allowedDepartments.has(sanitized.departmentId)) continue
      if (sanitized.ownershipScope === 'legacy_unscoped') hasLegacyUnscopedRecords = true
      todayAttendance.push(sanitized)
    }

    const presentToday = todayAttendance.filter((r) => r.status === 'Present' || r.status === 'Late' || r.status === 'Half-day').length
    const lateToday = todayAttendance.filter((r) => r.status === 'Late' || r.late).length
    const halfDayToday = todayAttendance.filter((r) => r.status === 'Half-day').length
    const absentToday = todayAttendance.filter((r) => r.status === 'Absent').length

    const pendingLeaves: SanitizedLeaveRequest[] = []
    if (leavesSnapshot) {
      for (const document of leavesSnapshot.docs) {
        const raw = document.data()
        const uid = typeof raw.uid === 'string' ? raw.uid : ''
        const sanitized = sanitizeLeave(document.id, raw, contextMap.get(uid))
        if (!sanitized || sanitized.status !== 'Pending') continue
        if (isManager && !allowedDepartments.has(sanitized.departmentId)) continue
        if (sanitized.ownershipScope === 'legacy_unscoped') hasLegacyUnscopedRecords = true
        pendingLeaves.push(sanitized)
      }
      pendingLeaves.sort((a, b) => b.appliedTimestamp - a.appliedTimestamp)
    }

    let activeFieldWorkCount: number | null = null
    let totalFieldWorkCount: number | null = null
    if (fieldWorkSnapshot) {
      let activeCount = 0
      let totalCount = 0
      for (const document of fieldWorkSnapshot.docs) {
        const raw = document.data()
        const uid = typeof raw.uid === 'string' ? raw.uid : ''
        const sanitized = sanitizeFieldWork(document.id, raw, contextMap.get(uid))
        if (!sanitized) continue
        if (sanitized.ownershipScope === 'legacy_unscoped') hasLegacyUnscopedRecords = true
        totalCount += 1
        if (sanitized.status === 'Active') activeCount += 1
      }
      activeFieldWorkCount = activeCount
      totalFieldWorkCount = totalCount
    }

    return {
      date,
      totalEmployees,
      activeEmployees,
      presentToday,
      lateToday,
      halfDayToday,
      absentToday,
      pendingLeavesCount: canReadLeaves ? pendingLeaves.length : null,
      activeFieldWorkCount,
      totalFieldWorkCount,
      hasLegacyUnscopedRecords,
      departmentBreakdown: [...departmentCounts.entries()]
        .map(([name, count]) => ({ name, value: count }))
        .sort((a, b) => b.value - a.value),
      recentAttendance: todayAttendance.slice(0, 6),
      pendingLeaves: pendingLeaves.slice(0, 5),
    }
  })
}
