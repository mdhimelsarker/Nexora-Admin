import type {
  AttendanceRecord,
  DemoSettings,
  DemoNotification,
  Employee,
  EmployeeStatus,
  FieldAssignment,
  LeaveRequest,
  LeaveStatus,
  Workplace,
  AuditEntry,
} from '../../types'
import type { DataMode, TimestampValue } from './models'

export type RepositoryErrorCode =
  | 'permission-denied'
  | 'not-found'
  | 'conflict'
  | 'invalid-data'
  | 'write-failed'
  | 'unavailable'

export interface RepositoryError {
  code: RepositoryErrorCode
  message: string
}

export type RepositoryResult<T> =
  | { ok: true; value: T; source: DataMode }
  | { ok: false; error: RepositoryError; source: DataMode }

export interface RepositoryActor {
  uid: string
  displayName: string
}

export type AuditEntityType =
  | 'employee'
  | 'attendance'
  | 'leave'
  | 'field-work'
  | 'workplace'
  | 'department'
  | 'designation'
  | 'notification'
  | 'settings'

export interface AuditEvent {
  id: string
  actorUid: string
  actorName: string
  action: string
  entityType: AuditEntityType
  entityId: string
  targetLabel?: string
  previousValue: string | null
  newValue: string | null
  timestamp: TimestampValue
  reason?: string
  source: DataMode
}

export interface AttendanceCorrection {
  actor: RepositoryActor
  reason?: string
}

export interface EmployeeRepository {
  list(): Promise<RepositoryResult<Employee[]>>
  getById(id: string): Promise<RepositoryResult<Employee | null>>
  create(employee: Employee): Promise<RepositoryResult<Employee>>
  update(employee: Employee): Promise<RepositoryResult<Employee>>
  setStatus(id: string, status: EmployeeStatus): Promise<RepositoryResult<Employee>>
  setFaceRegistration(id: string, registered: boolean): Promise<RepositoryResult<Employee>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface AttendanceRepository {
  list(): Promise<RepositoryResult<AttendanceRecord[]>>
  getById(id: string): Promise<RepositoryResult<AttendanceRecord | null>>
  correct(record: AttendanceRecord, details: AttendanceCorrection): Promise<RepositoryResult<AttendanceRecord>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface LeaveRepository {
  list(): Promise<RepositoryResult<LeaveRequest[]>>
  getById(id: string): Promise<RepositoryResult<LeaveRequest | null>>
  create(request: LeaveRequest): Promise<RepositoryResult<LeaveRequest>>
  updateStatus(id: string, status: LeaveStatus, actor: RepositoryActor, reason?: string): Promise<RepositoryResult<LeaveRequest>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface FieldWorkRepository {
  list(): Promise<RepositoryResult<FieldAssignment[]>>
  getById(id: string): Promise<RepositoryResult<FieldAssignment | null>>
  create(assignment: FieldAssignment): Promise<RepositoryResult<FieldAssignment>>
  updateStatus(id: string, status: FieldAssignment['status']): Promise<RepositoryResult<FieldAssignment>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface WorkplaceRepository {
  list(): Promise<RepositoryResult<Workplace[]>>
  getById(id: string): Promise<RepositoryResult<Workplace | null>>
  create(workplace: Workplace): Promise<RepositoryResult<Workplace>>
  update(workplace: Workplace): Promise<RepositoryResult<Workplace>>
  setActive(id: string, active: boolean): Promise<RepositoryResult<Workplace>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface DepartmentRepository {
  listDepartments(): Promise<RepositoryResult<string[]>>
  listDesignations(): Promise<RepositoryResult<string[]>>
  createDepartment(name: string): Promise<RepositoryResult<string>>
  updateDepartment(oldName: string, newName: string): Promise<RepositoryResult<string>>
  deleteDepartment(name: string): Promise<RepositoryResult<void>>
  createDesignation(name: string): Promise<RepositoryResult<string>>
  updateDesignation(oldName: string, newName: string): Promise<RepositoryResult<string>>
  deleteDesignation(name: string): Promise<RepositoryResult<void>>
}

export interface NotificationRepository {
  list(): Promise<RepositoryResult<DemoNotification[]>>
  markRead(id: string): Promise<RepositoryResult<void>>
  markAllRead(): Promise<RepositoryResult<void>>
  delete(id: string): Promise<RepositoryResult<void>>
}

export interface AuditRepository {
  list(): Promise<RepositoryResult<AuditEntry[]>>
  append(event: Omit<AuditEvent, 'source'>): Promise<RepositoryResult<AuditEvent>>
}

export interface SettingsRepository {
  get(): Promise<RepositoryResult<DemoSettings>>
  update<K extends keyof DemoSettings>(key: K, value: DemoSettings[K]): Promise<RepositoryResult<DemoSettings>>
  recordSaved(tab: string, actor: RepositoryActor): Promise<RepositoryResult<void>>
}

export interface FaceVerificationRepository {
  setRegistration(employeeId: string, registered: boolean): Promise<RepositoryResult<void>>
}

export interface Repositories {
  employees: EmployeeRepository
  attendance: AttendanceRepository
  leaves: LeaveRepository
  fieldWork: FieldWorkRepository
  workplaces: WorkplaceRepository
  departments: DepartmentRepository
  notifications: NotificationRepository
  audit: AuditRepository
  settings: SettingsRepository
  faceVerification: FaceVerificationRepository
}

export type RepositoryOperation<T> = Promise<RepositoryResult<T>>

export async function requireRepositorySuccess<T>(
  operation: RepositoryOperation<T>,
): Promise<T> {
  const result = await operation
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`)
  }
  return result.value
}

export function showRepositoryError(error: unknown): void {
  const message = error instanceof Error ? error.message : 'The requested operation failed.'
  window.alert(message)
}
