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

const WORKSPACE_ID = 'nexora_main'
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
  employees: Array<Record<string, string | boolean>>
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
    if (actor.role === 'department_manager') {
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

    let query = db.collection('users')
      .where('workspaceId', '==', WORKSPACE_ID)
      .where('role', '==', 'employee')
    if (input.departmentId) query = query.where('departmentId', '==', input.departmentId)
    query = query.orderBy(FieldPath.documentId())
      .limit(pageSize + 1)
    if (input.pageToken) query = query.startAfter(input.pageToken)

    const fields = actor.role === 'department_manager'
      ? ['uid', 'employeeId', 'name', 'departmentId', 'isActive']
      : ['uid', 'employeeId', 'name', 'email', 'phone', 'departmentId', 'joiningDate', 'isActive']
    const snapshot = await transaction.get(query.select(...fields))
    const page = snapshot.docs.slice(0, pageSize)
    const employees = page.flatMap((document) => {
      const data = document.data()
      if (
        data.uid !== document.id
        || typeof data.employeeId !== 'string'
        || typeof data.name !== 'string'
        || typeof data.isActive !== 'boolean'
      ) return []
      const entry: Record<string, string | boolean> = {
        uid: document.id,
        employeeId: data.employeeId,
        name: data.name,
        departmentId: typeof data.departmentId === 'string' ? data.departmentId : '',
        isActive: data.isActive,
      }
      if (actor.role !== 'department_manager') {
        if (typeof data.email === 'string') entry.email = data.email
        if (typeof data.phone === 'string') entry.phone = data.phone
        if (typeof data.joiningDate === 'string') entry.joiningDate = data.joiningDate
      }
      return [entry]
    })
    return {
      employees,
      nextPageToken: snapshot.docs.length > pageSize
        ? page[page.length - 1]?.id ?? null
        : null,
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
    const mayReviewDepartment = hasPermission(actor.role, 'leaves.review_assigned_department')
      && hasDepartmentScope(actor, leave.departmentId)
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
