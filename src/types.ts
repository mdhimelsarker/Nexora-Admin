export type EmployeeStatus = 'Active' | 'On leave' | 'Inactive'
export type AttendanceStatus = 'Present' | 'Late' | 'Half-day' | 'Absent'
export type LeaveStatus = 'Pending' | 'Approved' | 'Rejected'

export interface Employee {
  id: string
  employeeId: string
  name: string
  email: string
  phone: string
  department: string
  designation: string
  joined: string
  workplace: string
  status: EmployeeStatus
  faceRegistered: boolean
  latitude: number
  longitude: number
}

export interface AttendanceRecord {
  id: string
  employeeId: string
  date: string
  checkIn: string
  checkOut: string
  hours: string
  status: AttendanceStatus
  earlyDeparture: boolean
  workplace: string
}

export interface LeaveRequest {
  id: string
  employeeId: string
  type: string
  startDate: string
  endDate: string
  days: number
  reason: string
  status: LeaveStatus
  applied: string
}

export interface FieldAssignment {
  id: string
  employeeId: string
  task: string
  description: string
  status: 'Active' | 'Completed' | 'Scheduled'
  startTime: string
  endTime: string
  duration: string
  start: [number, number]
  end: [number, number]
}

export interface Workplace {
  id: string
  name: string
  address: string
  latitude: number
  longitude: number
  radius: number
  employees: number
  active: boolean
}

export interface FaceLog {
  id: string
  employeeId: string
  time: string
  mode: 'Registration' | 'Verification'
  result: 'Success' | 'Failed'
  similarity: number
}

export interface DemoNotification {
  id: string
  title: string
  description: string
  type: 'Attendance' | 'Leave' | 'Field work' | 'System'
  time: string
  read: boolean
}

export interface AuditEntry {
  id: string
  actor: string
  action: string
  target: string
  time: string
  status: 'Completed' | 'Reviewed' | 'Pending'
}

export interface DemoSettings {
  companyName: string
  tagline: string
  companyAddress: string
  companyEmail: string
  companyPhone: string
  startTime: string
  endTime: string
  lateThreshold: number
  overtimeAfterHours: number
  annualLeaveDays: number
  sickLeaveDays: number
  casualLeaveDays: number
  workDays: string[]
  leaveTypes: string[]
  theme: 'light' | 'dark'
  accent: string
  adminName: string
  adminEmail: string
}

export interface DemoData {
  employees: Employee[]
  attendance: AttendanceRecord[]
  leaves: LeaveRequest[]
  fieldWork: FieldAssignment[]
  workplaces: Workplace[]
  faceLogs: FaceLog[]
  notifications: DemoNotification[]
  audit: AuditEntry[]
  departments: string[]
  designations: string[]
  settings: DemoSettings
}
