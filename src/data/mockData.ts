import type {
  AttendanceRecord,
  DemoData,
  Employee,
  FieldAssignment,
  LeaveRequest,
} from '../types'

const shiftDate = (days: number) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const departmentRoles: Record<string, string[]> = {
  Engineering: ['Frontend Engineer', 'Backend Engineer', 'QA Engineer', 'DevOps Engineer'],
  Product: ['Product Manager', 'UX Designer', 'Product Analyst'],
  Operations: ['Operations Lead', 'Workplace Coordinator', 'Field Operations Associate'],
  'People & Culture': ['People Partner', 'Talent Specialist', 'HR Coordinator'],
  Finance: ['Finance Analyst', 'Accountant', 'Payroll Specialist'],
  'Customer Success': ['Customer Success Manager', 'Support Specialist', 'Implementation Lead'],
}

const people = [
  'Aarav Rahman', 'Nadia Islam', 'Rafi Hasan', 'Tania Chowdhury', 'Imran Hossain',
  'Maya Karim', 'Samiul Ahmed', 'Zara Mahmud', 'Fahim Uddin', 'Nusrat Jahan',
  'Arif Chowdhury', 'Meher Afroz', 'Tanvir Alam', 'Raisa Haque', 'Shakib Mahmud',
  'Ishrat Sultana', 'Nabil Khan', 'Farah Ahmed', 'Rashed Kabir', 'Sanjida Noor',
  'Adnan Rahman', 'Lamia Akter', 'Sabbir Hossain', 'Anika Tasnim', 'Mahin Islam',
  'Sadia Karim', 'Zubair Ahmed', 'Rumana Haque', 'Tariq Hasan', 'Maliha Sarker',
]

const departments = Object.keys(departmentRoles)

export const employees: Employee[] = people.map((name, index) => {
  const department = departments[index % departments.length]
  const slug = name.toLowerCase().replaceAll(' ', '.')
  const workplace = index % 4 === 0 ? 'Gulshan Hub' : index % 5 === 0 ? 'Chattogram Office' : 'Badda HQ'
  return {
    id: `emp-${String(index + 1).padStart(3, '0')}`,
    employeeId: `NX-${String(1042 + index)}`,
    name,
    email: `${slug}@nexora.example`,
    phone: `+880 17${String(10000000 + index * 13817).slice(0, 8)}`,
    department,
    designation: departmentRoles[department][index % departmentRoles[department].length],
    joined: shiftDate(-120 - index * 37),
    workplace,
    status: [8, 21, 28].includes(index) ? 'On leave' : index === 29 ? 'Inactive' : 'Active',
    faceRegistered: ![4, 12, 19, 26].includes(index),
    latitude: 23.774403 + ((index % 7) - 3) * 0.0032,
    longitude: 90.424728 + ((index % 5) - 2) * 0.0045,
  }
})

const statuses: AttendanceRecord['status'][] = [
  'Present', 'Present', 'Late', 'Present', 'Present',
  'Late', 'Present', 'Present', 'Absent', 'Present',
  'Present', 'Late', 'Present', 'Present', 'Present',
  'Present', 'Late', 'Present', 'Present', 'Absent',
  'Present', 'Present', 'Late', 'Present', 'Absent',
  'Present', 'Present', 'Present', 'Present', 'Absent',
]

export const attendance: AttendanceRecord[] = employees
  .filter((employee) => employee.status !== 'On leave' && employee.status !== 'Inactive')
  .flatMap((employee) => {
    const employeeIndex = Number(employee.id.slice(-3)) - 1
    return Array.from({ length: 31 }, (_, dayOffset) => {
      const status = dayOffset === 0 ? statuses[employeeIndex] : statuses[(employeeIndex + dayOffset) % statuses.length]
      return {
        id: `att-${employee.id}-${dayOffset}`,
        employeeId: employee.id,
        date: shiftDate(-dayOffset),
        checkIn: status === 'Absent' ? '—' : `${String(8 + (employeeIndex % 2)).padStart(2, '0')}:${String((employeeIndex * 7 + dayOffset * 3) % 60).padStart(2, '0')}`,
        checkOut: status === 'Absent' ? '—' : employeeIndex % 4 === 0 && dayOffset === 0 ? '—' : `${String(16 + (employeeIndex % 2)).padStart(2, '0')}:${String((employeeIndex * 11 + dayOffset * 4) % 60).padStart(2, '0')}`,
        hours: status === 'Absent' ? '—' : employeeIndex % 4 === 0 && dayOffset === 0 ? 'In progress' : `${7 + (employeeIndex % 3)}h ${String((employeeIndex * 9 + dayOffset * 5) % 60).padStart(2, '0')}m`,
        status,
        earlyDeparture: status !== 'Absent' && employeeIndex % 9 === 0,
        workplace: employee.workplace,
      }
    })
  })

export const leaves: LeaveRequest[] = [
  { id: 'lv-1001', employeeId: employees[8].id, type: 'Annual', startDate: shiftDate(1), endDate: shiftDate(3), days: 3, reason: 'Family travel planned for the long weekend.', status: 'Pending', applied: 'Today, 9:42 AM' },
  { id: 'lv-1002', employeeId: employees[15].id, type: 'Sick', startDate: shiftDate(-1), endDate: shiftDate(0), days: 2, reason: 'Recovering from seasonal flu.', status: 'Pending', applied: 'Today, 8:16 AM' },
  { id: 'lv-1003', employeeId: employees[3].id, type: 'Casual', startDate: shiftDate(4), endDate: shiftDate(4), days: 1, reason: 'Personal appointment.', status: 'Approved', applied: 'Yesterday' },
  { id: 'lv-1004', employeeId: employees[22].id, type: 'Annual', startDate: shiftDate(-8), endDate: shiftDate(-6), days: 3, reason: 'Annual leave.', status: 'Approved', applied: 'Dec 08, 2026' },
  { id: 'lv-1005', employeeId: employees[11].id, type: 'Sick', startDate: shiftDate(2), endDate: shiftDate(2), days: 1, reason: 'Medical check-up.', status: 'Rejected', applied: 'Dec 06, 2026' },
  { id: 'lv-1006', employeeId: employees[25].id, type: 'Casual', startDate: shiftDate(5), endDate: shiftDate(6), days: 2, reason: 'Personal commitments.', status: 'Pending', applied: 'Yesterday' },
  { id: 'lv-1007', employeeId: employees[2].id, type: 'Annual', startDate: shiftDate(-15), endDate: shiftDate(-14), days: 2, reason: 'Family event.', status: 'Approved', applied: 'Nov 28, 2026' },
  { id: 'lv-1008', employeeId: employees[18].id, type: 'Casual', startDate: shiftDate(7), endDate: shiftDate(7), days: 1, reason: 'Personal leave.', status: 'Rejected', applied: 'Dec 02, 2026' },
]

export const fieldWork: FieldAssignment[] = [
  { id: 'fw-01', employeeId: employees[6].id, task: 'Client site readiness review', description: 'Review network setup and capture readiness checklist at the Banani client office.', status: 'Active', startTime: '09:18 AM', endTime: '—', duration: '2h 18m', start: [23.7937, 90.4066], end: [23.7937, 90.4066] },
  { id: 'fw-02', employeeId: employees[13].id, task: 'Regional partner visit', description: 'Meet the regional partner team and review the onboarding schedule.', status: 'Active', startTime: '10:02 AM', endTime: '—', duration: '1h 34m', start: [23.7808, 90.4143], end: [23.7808, 90.4143] },
  { id: 'fw-03', employeeId: employees[20].id, task: 'Workplace equipment audit', description: 'Inventory and verify equipment at the Gulshan Hub.', status: 'Scheduled', startTime: '02:00 PM', endTime: '—', duration: '—', start: [23.7925, 90.4152], end: [23.7925, 90.4152] },
  { id: 'fw-04', employeeId: employees[1].id, task: 'Customer onboarding session', description: 'Conduct onsite onboarding for a new enterprise customer.', status: 'Completed', startTime: '08:30 AM', endTime: '12:40 PM', duration: '4h 10m', start: [23.7644, 90.4142], end: [23.7506, 90.3939] },
  { id: 'fw-05', employeeId: employees[10].id, task: 'Operations site inspection', description: 'Inspect the Chattogram location and update the operations checklist.', status: 'Completed', startTime: '08:45 AM', endTime: '01:22 PM', duration: '4h 37m', start: [22.3569, 91.7832], end: [22.3621, 91.7954] },
]

export const seedData: DemoData = {
  employees,
  attendance,
  leaves,
  fieldWork,
  workplaces: [
    { id: 'wp-main', name: 'Badda HQ', address: 'BRAC University, Badda, Dhaka', latitude: 23.774403, longitude: 90.424728, radius: 150, employees: 21, active: true },
    { id: 'wp-gulshan', name: 'Gulshan Hub', address: 'Gulshan Avenue, Dhaka', latitude: 23.7925, longitude: 90.4152, radius: 120, employees: 6, active: true },
    { id: 'wp-ctg', name: 'Chattogram Office', address: 'Agrabad, Chattogram', latitude: 22.3249, longitude: 91.8144, radius: 100, employees: 3, active: true },
  ],
  faceLogs: employees.slice(0, 12).map((employee, index) => ({
    id: `face-${index + 1}`,
    employeeId: employee.id,
    time: `${String(8 + (index % 3)).padStart(2, '0')}:${String((index * 13) % 60).padStart(2, '0')} AM`,
    mode: index % 4 === 0 ? 'Registration' : 'Verification',
    result: index === 7 ? 'Failed' : 'Success',
    similarity: index === 7 ? 61 : 89 + ((index * 3) % 10),
  })),
  notifications: [
    { id: 'nt-1', title: 'Leave request needs review', description: 'Nadia Islam submitted an annual leave request.', type: 'Leave', time: '12 min ago', read: false },
    { id: 'nt-2', title: 'Late arrival detected', description: 'Two team members checked in after the grace period.', type: 'Attendance', time: '34 min ago', read: false },
    { id: 'nt-3', title: 'Field work started', description: 'Samiul Ahmed began a client site readiness review.', type: 'Field work', time: '1 hr ago', read: false },
    { id: 'nt-4', title: 'Weekly report is ready', description: 'Your workforce attendance summary is available.', type: 'System', time: '3 hr ago', read: true },
    { id: 'nt-5', title: 'Face verification failed', description: 'A verification attempt requires a quick review.', type: 'Attendance', time: 'Yesterday', read: true },
  ],
  audit: [
    { id: 'au-1', actor: 'Maya Karim', action: 'Approved leave request', target: 'LV-1003 · Rafi Hasan', time: 'Today, 10:28 AM', status: 'Completed' },
    { id: 'au-2', actor: 'Aarav Rahman', action: 'Updated attendance record', target: 'ATT-0284 · Nov 30', time: 'Today, 9:50 AM', status: 'Reviewed' },
    { id: 'au-3', actor: 'Maya Karim', action: 'Changed workplace radius', target: 'Badda HQ · 150 m', time: 'Yesterday, 4:12 PM', status: 'Completed' },
    { id: 'au-4', actor: 'Nadia Islam', action: 'Added employee record', target: 'NX-1068 · Finance', time: 'Yesterday, 2:05 PM', status: 'Completed' },
    { id: 'au-5', actor: 'Aarav Rahman', action: 'Exported monthly report', target: 'Attendance · November', time: 'Dec 09, 2026', status: 'Completed' },
    { id: 'au-6', actor: 'Maya Karim', action: 'Rejected leave request', target: 'LV-1005 · Tanvir Alam', time: 'Dec 06, 2026', status: 'Reviewed' },
  ],
  departments,
  designations: [...new Set(Object.values(departmentRoles).flat())],
  settings: {
    companyName: 'NEXORA TECHNOLOGIES',
    tagline: 'SMART WORKFORCE. BETTER MANAGEMENT.',
    companyAddress: 'Level 6, Badda, Dhaka, Bangladesh',
    companyEmail: 'hello@nexora.example',
    companyPhone: '+880 2 5550 0180',
    startTime: '09:00',
    endTime: '17:00',
    lateThreshold: 15,
    overtimeAfterHours: 8,
    annualLeaveDays: 15,
    sickLeaveDays: 10,
    casualLeaveDays: 12,
    workDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Sun'],
    leaveTypes: ['Annual', 'Sick', 'Casual', 'Emergency'],
    theme: 'light',
    accent: '#2878D0',
    adminName: 'Maya Karim',
    adminEmail: 'maya.karim@nexora.example',
  },
}

export const weeklyAttendance = [
  { day: 'Mon', present: 24, late: 4, absent: 2 },
  { day: 'Tue', present: 26, late: 3, absent: 1 },
  { day: 'Wed', present: 23, late: 5, absent: 2 },
  { day: 'Thu', present: 25, late: 3, absent: 2 },
  { day: 'Fri', present: 22, late: 4, absent: 4 },
  { day: 'Sat', present: 8, late: 1, absent: 1 },
  { day: 'Sun', present: 27, late: 2, absent: 1 },
]

export const monthlyAttendance = [
  { month: 'Jul', current: 92, previous: 88 },
  { month: 'Aug', current: 89, previous: 91 },
  { month: 'Sep', current: 94, previous: 90 },
  { month: 'Oct', current: 91, previous: 89 },
  { month: 'Nov', current: 96, previous: 92 },
  { month: 'Dec', current: 93, previous: 90 },
]

export const attendanceForDate = (records: AttendanceRecord[], date: string) =>
  records.filter((record) => record.date === date)
