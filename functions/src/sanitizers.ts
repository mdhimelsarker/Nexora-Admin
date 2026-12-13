export const WORKSPACE_ID = 'nexora_main' as const

export type OwnershipScope = 'workspace' | 'legacy_unscoped'

export interface EmployeeContext {
  uid: string
  employeeId: string
  name: string
  department: string
  departmentId: string
}

export interface SanitizedEmployee {
  uid: string
  employeeId: string
  name: string
  departmentId: string
  isActive: boolean
  email?: string
  phone?: string
  joiningDate?: string
  department?: string
  faceRegistered?: boolean
  ownershipScope?: OwnershipScope
}

export interface SanitizedAttendanceRecord {
  attendanceId: string
  uid: string
  employeeId: string
  employeeName: string
  department: string
  departmentId: string
  date: string
  checkInTime: string
  checkOutTime: string
  totalWorkingHours: string
  overtimeHours: string
  status: 'Present' | 'Late' | 'Half-day' | 'Absent'
  late: boolean
  earlyDeparture: boolean
  workplaceId: string
  workplaceName: string
  faceVerified: boolean
  ownershipScope: OwnershipScope
}

export interface SanitizedLeaveRequest {
  leaveId: string
  uid: string
  employeeId: string
  employeeName: string
  department: string
  departmentId: string
  leaveType: string
  startDate: string
  endDate: string
  durationDays: number
  reason: string
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'
  appliedAt: string
  appliedTimestamp: number
  approverName: string
  decisionComments: string
  decisionTimestamp: number
  cancellationRequested: boolean
  hasSupportingDocument: boolean
  ownershipScope: OwnershipScope
}

export interface SanitizedLeaveBalance {
  uid: string
  employeeId: string
  employeeName: string
  department: string
  annualTotal: number
  annualUsed: number
  casualTotal: number
  casualUsed: number
  sickTotal: number
  sickUsed: number
  ownershipScope: OwnershipScope
}

export interface SanitizedRoutePoint {
  latitude: number
  longitude: number
}

export interface SanitizedFieldWorkRecord {
  fieldWorkId: string
  assignmentId: string
  uid: string
  employeeId: string
  employeeName: string
  department: string
  taskTitle: string
  taskDescription: string
  status: 'Active' | 'Completed' | 'Scheduled'
  startTime: string
  endTime: string
  duration: string
  start: SanitizedRoutePoint | null
  end: SanitizedRoutePoint | null
  route: SanitizedRoutePoint[]
  ownershipScope: OwnershipScope
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : fallback
}

export function hasForbiddenWorkspace(data: Record<string, unknown>): boolean {
  return data.workspaceId !== undefined && data.workspaceId !== WORKSPACE_ID
}

export function ownershipScopeOf(data: Record<string, unknown>): OwnershipScope {
  return data.workspaceId === WORKSPACE_ID ? 'workspace' : 'legacy_unscoped'
}

export function sanitizeEmployee(
  documentId: string,
  data: Record<string, unknown>,
  options: { minimal: boolean; includeLegacyMetadata?: boolean },
): SanitizedEmployee | null {
  if (
    hasForbiddenWorkspace(data)
    || data.uid !== documentId
    || data.role !== 'employee'
    || typeof data.employeeId !== 'string'
    || typeof data.name !== 'string'
  ) {
    return null
  }

  // Legacy Android users omit isActive (some use `active`, older ones omit both).
  let isActive: boolean | null = null
  if (typeof data.isActive === 'boolean') isActive = data.isActive
  else if (typeof data.active === 'boolean') isActive = data.active
  else if (data.workspaceId === undefined) isActive = true

  if (isActive === null) return null

  const departmentId = asString(data.departmentId)
  if (options.minimal) {
    return {
      uid: documentId,
      employeeId: data.employeeId,
      name: data.name,
      departmentId,
      isActive,
    }
  }

  const faceRegistered = typeof data.isFaceRegistered === 'boolean'
    ? data.isFaceRegistered
    : (typeof data.faceRegistered === 'boolean' ? data.faceRegistered : false)

  const entry: SanitizedEmployee = {
    uid: documentId,
    employeeId: data.employeeId,
    name: data.name,
    departmentId,
    isActive,
  }
  if (typeof data.email === 'string') entry.email = data.email
  if (typeof data.phone === 'string') entry.phone = data.phone
  if (typeof data.joiningDate === 'string') entry.joiningDate = data.joiningDate
  if (options.includeLegacyMetadata) {
    if (typeof data.department === 'string') entry.department = data.department
    entry.faceRegistered = faceRegistered
    entry.ownershipScope = ownershipScopeOf(data)
  }
  return entry
}

function normalizeAttendanceStatus(value: unknown): SanitizedAttendanceRecord['status'] {
  if (value === 'Present' || value === 'Late' || value === 'Absent') return value
  if (value === 'Half-Day' || value === 'Half-day') return 'Half-day'
  return 'Present'
}

export function sanitizeAttendance(
  documentId: string,
  data: Record<string, unknown>,
  employee?: EmployeeContext,
): SanitizedAttendanceRecord | null {
  if (hasForbiddenWorkspace(data) || typeof data.uid !== 'string' || !data.uid) {
    return null
  }
  const departmentId = asString(data.departmentId, employee?.departmentId ?? '')
  return {
    attendanceId: asString(data.attendanceId) || documentId,
    uid: data.uid,
    employeeId: employee?.employeeId ?? '',
    employeeName: employee?.name ?? '',
    department: employee?.department || departmentId,
    departmentId,
    date: asString(data.date),
    checkInTime: asString(data.checkInTime),
    checkOutTime: asString(data.checkOutTime),
    totalWorkingHours: asString(data.totalWorkingHours),
    overtimeHours: asString(data.overtimeHours),
    status: normalizeAttendanceStatus(data.status),
    late: typeof data.late === 'boolean' ? data.late : asBoolean(data.isLate, false),
    earlyDeparture: typeof data.earlyDeparture === 'boolean'
      ? data.earlyDeparture
      : asBoolean(data.isEarlyDeparture, false),
    workplaceId: asString(data.workplaceId),
    workplaceName: asString(data.workplaceName) || asString(data.workplaceId),
    faceVerified: asBoolean(data.faceVerified, false),
    ownershipScope: ownershipScopeOf(data),
  }
}

function normalizeLeaveStatus(value: unknown): SanitizedLeaveRequest['status'] {
  if (value === 'Approved' || value === 'Rejected' || value === 'Cancelled') return value
  return 'Pending'
}

export function sanitizeLeave(
  documentId: string,
  data: Record<string, unknown>,
  employee?: EmployeeContext,
): SanitizedLeaveRequest | null {
  if (hasForbiddenWorkspace(data) || typeof data.uid !== 'string' || !data.uid) {
    return null
  }
  const departmentId = asString(data.departmentId, employee?.departmentId ?? '')
  const hasDoc = Boolean(asString(data.supportingDocumentUrl) || asString(data.supportingDocumentRef))
  return {
    leaveId: asString(data.leaveId) || documentId,
    uid: data.uid,
    employeeId: asString(data.employeeId, employee?.employeeId ?? ''),
    employeeName: asString(data.employeeName, employee?.name ?? ''),
    department: employee?.department || departmentId,
    departmentId,
    leaveType: asString(data.leaveType, 'Leave'),
    startDate: asString(data.startDate),
    endDate: asString(data.endDate),
    durationDays: asNonNegativeInt(data.durationDays, 0),
    reason: asString(data.reason),
    status: normalizeLeaveStatus(data.status),
    appliedAt: asString(data.appliedAt),
    appliedTimestamp: asNumber(data.appliedTimestamp, 0),
    approverName: asString(data.approverName),
    decisionComments: asString(data.decisionComments),
    decisionTimestamp: asNumber(data.decisionTimestamp, 0),
    cancellationRequested: asBoolean(data.cancellationRequested, false),
    hasSupportingDocument: hasDoc,
    ownershipScope: ownershipScopeOf(data),
  }
}

export function sanitizeLeaveBalance(
  documentId: string,
  data: Record<string, unknown>,
  employee?: EmployeeContext,
): SanitizedLeaveBalance | null {
  if (hasForbiddenWorkspace(data) || data.uid !== documentId) {
    return null
  }
  return {
    uid: documentId,
    employeeId: employee?.employeeId ?? '',
    employeeName: employee?.name ?? '',
    department: employee?.department || employee?.departmentId || '',
    annualTotal: asNonNegativeInt(data.annualTotal, 0),
    annualUsed: asNonNegativeInt(data.annualUsed, 0),
    casualTotal: asNonNegativeInt(data.casualTotal, 0),
    casualUsed: asNonNegativeInt(data.casualUsed, 0),
    sickTotal: asNonNegativeInt(data.sickTotal, 0),
    sickUsed: asNonNegativeInt(data.sickUsed, 0),
    ownershipScope: ownershipScopeOf(data),
  }
}

function sanitizeRoutePoint(value: unknown): SanitizedRoutePoint | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const latitude = typeof record.latitude === 'number' ? record.latitude : record.lat
  const longitude = typeof record.longitude === 'number' ? record.longitude : record.lng
  if (
    typeof latitude !== 'number'
    || typeof longitude !== 'number'
    || !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) {
    return null
  }
  return { latitude, longitude }
}

function normalizeFieldWorkStatus(value: unknown): SanitizedFieldWorkRecord['status'] {
  if (value === 'Active' || value === 'Completed' || value === 'Scheduled') return value
  return 'Completed'
}

export function sanitizeFieldWork(
  documentId: string,
  data: Record<string, unknown>,
  employee?: EmployeeContext,
): SanitizedFieldWorkRecord | null {
  if (hasForbiddenWorkspace(data) || typeof data.uid !== 'string' || !data.uid) {
    return null
  }
  const route = Array.isArray(data.routeCoordinates)
    ? data.routeCoordinates.flatMap((point) => {
      const sanitized = sanitizeRoutePoint(point)
      return sanitized ? [sanitized] : []
    })
    : []
  const explicitStart = sanitizeRoutePoint({ lat: data.startLat, lng: data.startLng })
  const explicitEnd = sanitizeRoutePoint({ lat: data.endLat, lng: data.endLng })
  const start = explicitStart ?? route[0] ?? null
  const end = explicitEnd ?? (route.length > 0 ? route[route.length - 1] : null) ?? start
  const taskDescription = asString(data.taskDescription)
  const taskTitle = asString(data.taskTitle) || taskDescription || 'Field Duty Visit'

  return {
    fieldWorkId: asString(data.fieldWorkId) || documentId,
    assignmentId: asString(data.assignmentId),
    uid: data.uid,
    employeeId: employee?.employeeId ?? '',
    employeeName: asString(data.employeeName, employee?.name ?? ''),
    department: employee?.department || employee?.departmentId || '',
    taskTitle,
    taskDescription,
    status: normalizeFieldWorkStatus(data.status),
    startTime: asString(data.startTime),
    endTime: asString(data.endTime),
    duration: asString(data.duration),
    start,
    end,
    route,
    ownershipScope: ownershipScopeOf(data),
  }
}
