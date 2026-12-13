import { httpsCallable } from 'firebase/functions'
import { getFirebaseServices } from '../../auth/firebaseClient'
import type { RepositoryErrorCode, RepositoryResult } from './contracts'

export type OwnershipScope = 'workspace' | 'legacy_unscoped'

export interface FirebaseEmployee {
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

export interface FirebaseAttendanceRecord {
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

export interface FirebaseLeaveRequest {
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

export interface FirebaseLeaveBalance {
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

export interface FirebaseRoutePoint {
  latitude: number
  longitude: number
}

export interface FirebaseFieldWorkRecord {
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
  start: FirebaseRoutePoint | null
  end: FirebaseRoutePoint | null
  route: FirebaseRoutePoint[]
  ownershipScope: OwnershipScope
}

export interface FirebaseDashboardSummary {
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
  recentAttendance: FirebaseAttendanceRecord[]
  pendingLeaves: FirebaseLeaveRequest[]
}

export interface PaginatedEmployeesResponse {
  employees: FirebaseEmployee[]
  nextPageToken: string | null
}

export interface PaginatedAttendanceResponse {
  records: FirebaseAttendanceRecord[]
  nextPageToken: string | null
}

export interface PaginatedLeavesResponse {
  leaves: FirebaseLeaveRequest[]
  nextPageToken: string | null
}

export interface PaginatedLeaveBalancesResponse {
  balances: FirebaseLeaveBalance[]
  nextPageToken: string | null
}

export interface PaginatedFieldWorkResponse {
  fieldWork: FirebaseFieldWorkRecord[]
  nextPageToken: string | null
}

function mapFirebaseError(error: unknown, functionName: string): { code: RepositoryErrorCode; message: string } {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  const rawMessage = error instanceof Error ? error.message : ''

  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return {
      code: 'permission-denied',
      message: rawMessage || 'Your admin membership or role does not permit this operation.',
    }
  }
  if (code.includes('invalid-argument')) {
    return {
      code: 'invalid-data',
      message: rawMessage || 'The filter or pagination parameters are invalid.',
    }
  }
  if (code.includes('not-found')) {
    return {
      code: 'not-found',
      message: `Trusted backend function "${functionName}" is not deployed on attendflow-himel yet.`,
    }
  }
  if (code.includes('failed-precondition')) {
    return {
      code: 'unavailable',
      message: rawMessage || 'Required workspace, department, or Firestore index prerequisites are not ready.',
    }
  }
  if (code.includes('unavailable') || code.includes('internal') || rawMessage.toLowerCase().includes('fetch')) {
    return {
      code: 'unavailable',
      message: `Unable to reach trusted backend function "${functionName}". Ensure Cloud Functions and App Check are enabled and deployed on attendflow-himel.`,
    }
  }
  return {
    code: 'unavailable',
    message: rawMessage || `Unable to load data from "${functionName}".`,
  }
}

async function callTrustedRead<TInput extends Record<string, unknown>, TOutput>(
  functionName: string,
  payload: TInput,
): Promise<RepositoryResult<TOutput>> {
  try {
    const { functions } = getFirebaseServices()
    const callable = httpsCallable<TInput, TOutput>(functions, functionName)
    const response = await callable(payload)
    return { ok: true, value: response.data, source: 'firebase' }
  } catch (error) {
    return { ok: false, error: mapFirebaseError(error, functionName), source: 'firebase' }
  }
}

export const firebaseReadRepository = {
  listEmployees(params: { departmentId?: string; pageSize?: number; pageToken?: string } = {}) {
    return callTrustedRead<typeof params, PaginatedEmployeesResponse>('listEmployees', params)
  },
  listAttendance(params: {
    startDate?: string
    endDate?: string
    status?: string
    departmentId?: string
    pageSize?: number
    pageToken?: string
  } = {}) {
    return callTrustedRead<typeof params, PaginatedAttendanceResponse>('listAttendance', params)
  },
  listLeaves(params: {
    status?: string
    startDate?: string
    endDate?: string
    departmentId?: string
    pageSize?: number
    pageToken?: string
  } = {}) {
    return callTrustedRead<typeof params, PaginatedLeavesResponse>('listLeaves', params)
  },
  listLeaveBalances(params: { pageSize?: number; pageToken?: string } = {}) {
    return callTrustedRead<typeof params, PaginatedLeaveBalancesResponse>('listLeaveBalances', params)
  },
  listFieldWork(params: {
    status?: string
    startDate?: string
    endDate?: string
    pageSize?: number
    pageToken?: string
  } = {}) {
    return callTrustedRead<typeof params, PaginatedFieldWorkResponse>('listFieldWork', params)
  },
  getDashboardStats(params: { date?: string } = {}) {
    return callTrustedRead<typeof params, FirebaseDashboardSummary>('getDashboardStats', params)
  },
}
