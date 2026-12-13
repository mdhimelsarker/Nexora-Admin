import type {
  AttendanceStatus,
  EmployeeStatus,
  LeaveStatus,
} from '../../types'

export type DataMode = 'demo' | 'firebase'
export type DateOnly = `${number}-${number}-${number}`
export type TimestampValue = { seconds: number; nanoseconds: number }

export interface StoredDocument {
  documentId: string
  source: DataMode
  createdAt: TimestampValue
  updatedAt: TimestampValue
}

export interface EmployeeDocument extends StoredDocument {
  employeeNumber: string
  name: string
  email: string
  phone: string
  departmentId: string
  designationId: string
  workplaceId: string | null
  joinedAt: DateOnly
  status: EmployeeStatus
  faceRegistered: boolean
}

export interface AttendanceDocument extends StoredDocument {
  employeeId: string
  workDate: DateOnly
  checkInAt: TimestampValue | null
  checkOutAt: TimestampValue | null
  status: AttendanceStatus
  workplaceId: string | null
  earlyDeparture: boolean
}

export interface LeaveRequestDocument extends StoredDocument {
  employeeId: string
  leaveTypeId: string
  startDate: DateOnly
  endDate: DateOnly
  days: number
  reason: string
  status: LeaveStatus
  appliedAt: TimestampValue
  reviewedByUid: string | null
  reviewedAt: TimestampValue | null
}

export interface DepartmentDocument extends StoredDocument {
  name: string
  active: boolean
}

export interface DesignationDocument extends StoredDocument {
  name: string
  departmentId: string | null
  active: boolean
}

export interface WorkplaceDocument extends StoredDocument {
  name: string
  address: string
  latitude: number
  longitude: number
  radiusMeters: number
  active: boolean
}

export interface FieldAssignmentDocument extends StoredDocument {
  employeeId: string
  task: string
  description: string
  status: 'Active' | 'Completed' | 'Scheduled'
  startsAt: TimestampValue
  endsAt: TimestampValue | null
  start: { latitude: number; longitude: number }
  end: { latitude: number; longitude: number }
}

export interface NotificationDocument extends StoredDocument {
  recipientUid: string
  title: string
  description: string
  type: 'Attendance' | 'Leave' | 'Field work' | 'System'
  readAt: TimestampValue | null
}

export interface AuditLogDocument extends StoredDocument {
  actorUid: string
  action: string
  entityType: string
  entityId: string
  previousValue: string | null
  newValue: string | null
  reason: string | null
}

export function toTimestampValue(date: Date): TimestampValue {
  const milliseconds = date.getTime()
  const seconds = Math.floor(milliseconds / 1000)
  return {
    seconds,
    nanoseconds: (milliseconds - seconds * 1000) * 1_000_000,
  }
}

export function fromTimestampValue(value: TimestampValue): Date {
  return new Date(value.seconds * 1000 + value.nanoseconds / 1_000_000)
}
