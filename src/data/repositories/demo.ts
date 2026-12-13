import type {
  AttendanceRecord,
  DemoData,
  Employee,
  FieldAssignment,
  LeaveRequest,
  Workplace,
} from '../../types'
import type {
  AuditEvent,
  RepositoryActor,
  RepositoryErrorCode,
  RepositoryResult,
  Repositories,
} from './contracts'
import { toTimestampValue, type DataMode } from './models'

export type DemoCommit = <T>(
  next: DemoData,
  value: T,
) => Promise<RepositoryResult<T>>

const source: DataMode = 'demo'

function success<T>(value: T): RepositoryResult<T> {
  return { ok: true, value, source }
}

function failure<T = never>(
  code: RepositoryErrorCode,
  message: string,
): RepositoryResult<T> {
  return { ok: false, error: { code, message }, source }
}

function asFailure<T>(error: unknown): RepositoryResult<T> {
  if (error instanceof RepositoryIssue) return failure(error.code, error.message)
  return failure('write-failed', error instanceof Error ? error.message : 'The operation failed.')
}

class RepositoryIssue extends Error {
  readonly code: RepositoryErrorCode

  constructor(code: RepositoryErrorCode, message: string) {
    super(message)
    this.name = 'RepositoryIssue'
    this.code = code
  }
}

function issue(code: RepositoryErrorCode, message: string): never {
  throw new RepositoryIssue(code, message)
}

function actorFor(data: DemoData): RepositoryActor {
  return { uid: 'demo-admin', displayName: data.settings.adminName }
}

function makeAuditEvent(
  data: DemoData,
  action: string,
  entityType: AuditEvent['entityType'],
  entityId: string,
  previousValue: string | null = null,
  newValue: string | null = null,
  reason?: string,
  targetLabel?: string,
  actor?: RepositoryActor,
): AuditEvent {
  const eventActor = actor ?? actorFor(data)
  return {
    id: `audit-${crypto.randomUUID()}`,
    actorUid: eventActor.uid,
    actorName: eventActor.displayName,
    action,
    entityType,
    entityId,
    ...(targetLabel ? { targetLabel } : {}),
    previousValue,
    newValue,
    timestamp: toTimestampValue(new Date()),
    ...(reason ? { reason } : {}),
    source,
  }
}

function auditEntry(event: AuditEvent, status: 'Completed' | 'Reviewed' = 'Completed') {
  return {
    id: event.id,
    actor: event.actorName,
    action: event.action,
    target: event.targetLabel ?? `${event.entityId}${event.newValue ? ` · ${event.newValue}` : ''}`,
    time: 'Just now',
    status,
  } as const
}

function withAudit(
  data: DemoData,
  event: AuditEvent,
  status: 'Completed' | 'Reviewed' = 'Completed',
): DemoData {
  return { ...data, audit: [auditEntry(event, status), ...data.audit] }
}

function update<T>(
  read: () => DemoData,
  commit: DemoCommit,
  change: (current: DemoData) => { next: DemoData; value: T },
): Promise<RepositoryResult<T>> {
  try {
    const { next, value } = change(read())
    return commit(next, value)
  } catch (error) {
    return Promise.resolve(asFailure(error))
  }
}

function requireRecord<T>(record: T | undefined, label: string): T {
  if (!record) issue('not-found', `${label} was not found.`)
  return record
}

function assertUnique(values: string[], candidate: string, label: string, current?: string) {
  if (candidate !== current && values.includes(candidate)) {
    issue('conflict', `A ${label} with this name already exists.`)
  }
}

function eventValue(value: object): string {
  return JSON.stringify(value)
}

export function createDemoRepositories(
  read: () => DemoData,
  commit: DemoCommit,
): Repositories {
  const employees = {
    list: async () => success(read().employees),
    getById: async (id: string) => success(read().employees.find((item) => item.id === id) ?? null),
    create: (employee: Employee) => update(read, commit, (current) => {
      if (current.employees.some((item) => item.id === employee.id || item.employeeId === employee.employeeId)) {
        issue('conflict', 'An employee with this ID or employee number already exists.')
      }
      const event = makeAuditEvent(current, 'Added employee record', 'employee', employee.id, null, employee.name, undefined, `${employee.employeeId} · ${employee.name}`)
      const next = withAudit({ ...current, employees: [employee, ...current.employees] }, event)
      return { next, value: employee }
    }),
    update: (employee: Employee) => update(read, commit, (current) => {
      const previous = requireRecord(current.employees.find((item) => item.id === employee.id), 'Employee')
      if (current.employees.some((item) => item.id !== employee.id && item.employeeId === employee.employeeId)) {
        issue('conflict', 'Another employee already uses this employee number.')
      }
      const event = makeAuditEvent(current, 'Updated employee record', 'employee', employee.id, eventValue(previous), eventValue(employee), undefined, `${employee.employeeId} · ${employee.name}`)
      const next = withAudit({
        ...current,
        employees: current.employees.map((item) => item.id === employee.id ? employee : item),
      }, event)
      return { next, value: employee }
    }),
    setStatus: (id: string, status: Employee['status']) => update(read, commit, (current) => {
      const previous = requireRecord(current.employees.find((item) => item.id === id), 'Employee')
      const employee = { ...previous, status }
      const event = makeAuditEvent(current, `${status === 'Active' ? 'Activated' : 'Deactivated'} employee`, 'employee', id, previous.status, status, undefined, `${previous.employeeId} · ${previous.name}`)
      const next = withAudit({
        ...current,
        employees: current.employees.map((item) => item.id === id ? employee : item),
      }, event)
      return { next, value: employee }
    }),
    setFaceRegistration: async (id: string, registered: boolean) => {
      const employee = read().employees.find((item) => item.id === id)
      if (!employee) return failure('not-found', 'Employee was not found.')
      const changed = await update(read, commit, (current) => ({
        next: {
          ...current,
          employees: current.employees.map((item) => item.id === id ? { ...item, faceRegistered: registered } : item),
          faceLogs: [{
            id: `face-${crypto.randomUUID()}`,
            employeeId: id,
            time: 'Just now',
            mode: 'Registration',
            result: 'Success',
            similarity: 96,
          }, ...current.faceLogs],
        },
        value: { ...employee, faceRegistered: registered },
      }))
      return changed
    },
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.employees.find((item) => item.id === id), 'Employee')
      return {
        next: {
          ...current,
          employees: current.employees.filter((item) => item.id !== id),
          attendance: current.attendance.filter((item) => item.employeeId !== id),
          leaves: current.leaves.filter((item) => item.employeeId !== id),
          fieldWork: current.fieldWork.filter((item) => item.employeeId !== id),
          faceLogs: current.faceLogs.filter((item) => item.employeeId !== id),
        },
        value: undefined,
      }
    }),
  }

  const attendance = {
    list: async () => success(read().attendance),
    getById: async (id: string) => success(read().attendance.find((item) => item.id === id) ?? null),
    correct: (record: AttendanceRecord, details: { actor: RepositoryActor; reason?: string }) => update(read, commit, (current) => {
      const previous = requireRecord(current.attendance.find((item) => item.id === record.id), 'Attendance record')
      const event = makeAuditEvent(
        { ...current, settings: { ...current.settings, adminName: details.actor.displayName } },
        'Updated attendance record',
        'attendance',
        record.id,
        eventValue(previous),
        eventValue(record),
        details.reason,
        record.id,
        details.actor,
      )
      const next = withAudit({
        ...current,
        attendance: current.attendance.map((item) => item.id === record.id ? record : item),
      }, event, 'Reviewed')
      return { next, value: record }
    }),
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.attendance.find((item) => item.id === id), 'Attendance record')
      return {
        next: { ...current, attendance: current.attendance.filter((item) => item.id !== id) },
        value: undefined,
      }
    }),
  }

  const leaves = {
    list: async () => success(read().leaves),
    getById: async (id: string) => success(read().leaves.find((item) => item.id === id) ?? null),
    create: (request: LeaveRequest) => update(read, commit, (current) => {
      if (current.leaves.some((item) => item.id === request.id)) issue('conflict', 'A leave request with this ID already exists.')
      return {
        next: { ...current, leaves: [request, ...current.leaves] },
        value: request,
      }
    }),
    updateStatus: (id: string, status: LeaveRequest['status'], actor: RepositoryActor, reason?: string) => update(read, commit, (current) => {
      const previous = requireRecord(current.leaves.find((item) => item.id === id), 'Leave request')
      const request = { ...previous, status }
      const event = makeAuditEvent(
        { ...current, settings: { ...current.settings, adminName: actor.displayName } },
        `${status} leave request`,
        'leave',
        id,
        previous.status,
        status,
        reason,
        `${id} · ${current.employees.find((item) => item.id === previous.employeeId)?.name ?? 'Employee'}`,
        actor,
      )
      const next = withAudit({
        ...current,
        leaves: current.leaves.map((item) => item.id === id ? request : item),
      }, event)
      return { next, value: request }
    }),
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.leaves.find((item) => item.id === id), 'Leave request')
      return {
        next: { ...current, leaves: current.leaves.filter((item) => item.id !== id) },
        value: undefined,
      }
    }),
  }

  const fieldWork = {
    list: async () => success(read().fieldWork),
    getById: async (id: string) => success(read().fieldWork.find((item) => item.id === id) ?? null),
    create: (assignment: FieldAssignment) => update(read, commit, (current) => {
      if (current.fieldWork.some((item) => item.id === assignment.id)) issue('conflict', 'A field assignment with this ID already exists.')
      const event = makeAuditEvent(current, 'Assigned field work', 'field-work', assignment.id, null, assignment.task, undefined, `${assignment.id} · ${assignment.task}`)
      return {
        next: withAudit({ ...current, fieldWork: [assignment, ...current.fieldWork] }, event),
        value: assignment,
      }
    }),
    updateStatus: (id: string, status: FieldAssignment['status']) => update(read, commit, (current) => {
      const previous = requireRecord(current.fieldWork.find((item) => item.id === id), 'Field assignment')
      const assignment = {
        ...previous,
        status,
        endTime: status === 'Completed' ? '03:42 PM' : previous.endTime,
        duration: status === 'Completed' ? '4h 24m' : previous.duration,
      }
      const action = status === 'Active' ? 'Started' : 'Completed'
      const event = makeAuditEvent(current, `${action} field assignment`, 'field-work', id, previous.status, status, undefined, `${id} · ${previous.task}`)
      return {
        next: withAudit({
          ...current,
          fieldWork: current.fieldWork.map((item) => item.id === id ? assignment : item),
        }, event),
        value: assignment,
      }
    }),
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.fieldWork.find((item) => item.id === id), 'Field assignment')
      return {
        next: { ...current, fieldWork: current.fieldWork.filter((item) => item.id !== id) },
        value: undefined,
      }
    }),
  }

  const workplaces = {
    list: async () => success(read().workplaces),
    getById: async (id: string) => success(read().workplaces.find((item) => item.id === id) ?? null),
    create: (workplace: Workplace) => update(read, commit, (current) => {
      if (current.workplaces.some((item) => item.id === workplace.id)) issue('conflict', 'A workplace with this ID already exists.')
      assertUnique(current.workplaces.map((item) => item.name), workplace.name, 'workplace')
      const event = makeAuditEvent(current, 'Added workplace', 'workplace', workplace.id, null, workplace.name, undefined, workplace.name)
      return {
        next: withAudit({ ...current, workplaces: [workplace, ...current.workplaces] }, event),
        value: workplace,
      }
    }),
    update: (workplace: Workplace) => update(read, commit, (current) => {
      const previous = requireRecord(current.workplaces.find((item) => item.id === workplace.id), 'Workplace')
      assertUnique(current.workplaces.map((item) => item.name), workplace.name, 'workplace', previous.name)
      const event = makeAuditEvent(current, 'Updated workplace geofence', 'workplace', workplace.id, eventValue(previous), eventValue(workplace), undefined, workplace.name)
      return {
        next: withAudit({
          ...current,
          workplaces: current.workplaces.map((item) => item.id === workplace.id ? workplace : item),
        }, event),
        value: workplace,
      }
    }),
    setActive: (id: string, active: boolean) => update(read, commit, (current) => {
      const previous = requireRecord(current.workplaces.find((item) => item.id === id), 'Workplace')
      const workplace = { ...previous, active }
      return {
        next: {
          ...current,
          workplaces: current.workplaces.map((item) => item.id === id ? workplace : item),
        },
        value: workplace,
      }
    }),
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.workplaces.find((item) => item.id === id), 'Workplace')
      return {
        next: { ...current, workplaces: current.workplaces.filter((item) => item.id !== id) },
        value: undefined,
      }
    }),
  }

  const departments = {
    listDepartments: async () => success(read().departments),
    listDesignations: async () => success(read().designations),
    createDepartment: (name: string) => update(read, commit, (current) => {
      assertUnique(current.departments, name, 'department')
      const event = makeAuditEvent(current, 'Added department', 'department', name, null, name, undefined, name)
      return {
        next: withAudit({ ...current, departments: [...current.departments, name] }, event),
        value: name,
      }
    }),
    updateDepartment: (oldName: string, newName: string) => update(read, commit, (current) => {
      requireRecord(current.departments.find((item) => item === oldName), 'Department')
      assertUnique(current.departments, newName, 'department', oldName)
      const event = makeAuditEvent(current, 'Updated department', 'department', newName, oldName, newName, undefined, newName)
      return {
        next: withAudit({
          ...current,
          departments: current.departments.map((item) => item === oldName ? newName : item),
          employees: current.employees.map((employee) => employee.department === oldName ? { ...employee, department: newName } : employee),
        }, event),
        value: newName,
      }
    }),
    deleteDepartment: (name: string) => update(read, commit, (current) => {
      if (current.employees.some((employee) => employee.department === name)) {
        issue('conflict', 'Reassign employees before deleting this department.')
      }
      return { next: { ...current, departments: current.departments.filter((item) => item !== name) }, value: undefined }
    }),
    createDesignation: (name: string) => update(read, commit, (current) => {
      assertUnique(current.designations, name, 'designation')
      const event = makeAuditEvent(current, 'Added designation', 'designation', name, null, name, undefined, name)
      return {
        next: withAudit({ ...current, designations: [...current.designations, name] }, event),
        value: name,
      }
    }),
    updateDesignation: (oldName: string, newName: string) => update(read, commit, (current) => {
      requireRecord(current.designations.find((item) => item === oldName), 'Designation')
      assertUnique(current.designations, newName, 'designation', oldName)
      const event = makeAuditEvent(current, 'Updated designation', 'designation', newName, oldName, newName, undefined, newName)
      return {
        next: withAudit({
          ...current,
          designations: current.designations.map((item) => item === oldName ? newName : item),
          employees: current.employees.map((employee) => employee.designation === oldName ? { ...employee, designation: newName } : employee),
        }, event),
        value: newName,
      }
    }),
    deleteDesignation: (name: string) => update(read, commit, (current) => {
      if (current.employees.some((employee) => employee.designation === name)) {
        issue('conflict', 'Reassign employees before deleting this designation.')
      }
      return { next: { ...current, designations: current.designations.filter((item) => item !== name) }, value: undefined }
    }),
  }

  const notifications = {
    list: async () => success(read().notifications),
    markRead: (id: string) => update(read, commit, (current) => {
      requireRecord(current.notifications.find((item) => item.id === id), 'Notification')
      return {
        next: { ...current, notifications: current.notifications.map((item) => item.id === id ? { ...item, read: true } : item) },
        value: undefined,
      }
    }),
    markAllRead: () => update(read, commit, (current) => ({
      next: { ...current, notifications: current.notifications.map((item) => ({ ...item, read: true })) },
      value: undefined,
    })),
    delete: (id: string) => update(read, commit, (current) => {
      requireRecord(current.notifications.find((item) => item.id === id), 'Notification')
      return {
        next: { ...current, notifications: current.notifications.filter((item) => item.id !== id) },
        value: undefined,
      }
    }),
  }

  const audit = {
    list: async () => success(read().audit),
    append: (event: Omit<AuditEvent, 'source'>) => update(read, commit, (current) => {
      if (current.audit.some((item) => item.id === event.id)) issue('conflict', 'An audit event with this ID already exists.')
      const stored: AuditEvent = { ...event, source }
      return {
        next: { ...current, audit: [auditEntry(stored), ...current.audit] },
        value: stored,
      }
    }),
  }

  const settings = {
    get: async () => success(read().settings),
    update: <K extends keyof DemoData['settings']>(key: K, value: DemoData['settings'][K]) => update(read, commit, (current) => {
      const nextSettings = { ...current.settings, [key]: value }
      return {
        next: { ...current, settings: nextSettings },
        value: nextSettings,
      }
    }),
    recordSaved: (tab: string, actor: RepositoryActor) => update(read, commit, (current) => {
      const event = makeAuditEvent(
        { ...current, settings: { ...current.settings, adminName: actor.displayName } },
        'Saved workspace settings',
        'settings',
        tab,
        null,
        tab,
        undefined,
        tab,
        actor,
      )
      return { next: withAudit(current, event), value: undefined }
    }),
  }

  const faceVerification = {
    setRegistration: async (employeeId: string, registered: boolean) => {
      const result = await employees.setFaceRegistration(employeeId, registered)
      return result.ok ? success(undefined) : result
    },
  }

  return {
    employees,
    attendance,
    leaves,
    fieldWork,
    workplaces,
    departments,
    notifications,
    audit,
    settings,
    faceVerification,
  }
}
