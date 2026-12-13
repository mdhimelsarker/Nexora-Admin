import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Download, Printer } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { ExportButton, PageHeader } from '../../components/common/Common'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { exportCSV, todayISO } from '../../components/common/utils'

const colors = ['#2878d0', '#f2a93b', '#d94848', '#16a36a', '#7865d8', '#44a6a0']

export function ReportsPage() {
  const { data } = useDemoStore()
  const [report, setReport] = useState('Attendance')
  const [period, setPeriod] = useState<'Daily' | 'Weekly' | 'Monthly'>('Weekly')
  const [date, setDate] = useState(todayISO())
  const [department, setDepartment] = useState('All departments')
  const [employeeId, setEmployeeId] = useState('All employees')

  const records = useMemo(() => data.attendance.filter((record) => {
    const employee = data.employees.find((person) => person.id === record.employeeId)
    if (!employee
      || (department !== 'All departments' && employee.department !== department)
      || (employeeId !== 'All employees' && employee.id !== employeeId)
      || report === 'Leave') return false
    const inRange = period === 'Daily'
      ? record.date === date
      : period === 'Monthly'
        ? record.date.slice(0, 7) === date.slice(0, 7)
        : record.date >= dateStart(date, 6) && record.date <= date
    if (!inRange) return false
    const hours = Number(record.hours.match(/(\d+)h/)?.[1] ?? 0)
    if (report === 'Late arrivals') return record.status === 'Late'
    if (report === 'Absence') return record.status === 'Absent'
    if (report === 'Working hours') return record.hours !== '—'
    if (report === 'Overtime') return hours > data.settings.overtimeAfterHours
    return true
  }), [data.attendance, data.employees, data.settings.overtimeAfterHours, date, department, employeeId, period, report])
  const rangeStart = period === 'Daily' ? date : period === 'Monthly' ? `${date.slice(0, 7)}-01` : dateStart(date, 6)
  const leaveRows = data.leaves.filter((leave) => {
    const employee = data.employees.find((person) => person.id === leave.employeeId)
    return employee
      && (department === 'All departments' || employee.department === department)
      && (employeeId === 'All employees' || employee.id === employeeId)
      && leave.startDate <= date && leave.endDate >= rangeStart
  })

  const totals = {
    present: records.filter((record) => record.status === 'Present').length,
    late: records.filter((record) => record.status === 'Late').length,
    absent: records.filter((record) => record.status === 'Absent').length,
    half: records.filter((record) => record.status === 'Half-day').length,
  }
  const departmentData = useMemo(() => data.departments.map((name) => {
    const departmentRecords = records.filter((record) => data.employees.find((employee) => employee.id === record.employeeId)?.department === name)
    return { name, present: departmentRecords.filter((record) => record.status === 'Present').length, late: departmentRecords.filter((record) => record.status === 'Late').length, absent: departmentRecords.filter((record) => record.status === 'Absent').length }
  }), [records, data.departments, data.employees])
  const statusData = [{ name: 'Present', value: totals.present }, { name: 'Late', value: totals.late }, { name: 'Absent', value: totals.absent }, { name: 'Half-day', value: totals.half }]
  const workingHours = records.filter((record) => record.hours !== '—').map((record) => {
    const employee = data.employees.find((item) => item.id === record.employeeId)
    const match = record.hours.match(/(\d+)h/)
    return { name: employee?.name.split(' ')[0] ?? '—', hours: Number(match?.[1] ?? 0), overtime: Math.max(0, Number(match?.[1] ?? 0) - data.settings.overtimeAfterHours) }
  }).slice(0, 10)

  function exportReport() {
    if (report === 'Leave') {
      exportCSV('nexora-leave-report.csv', [
        ['Employee', 'Employee ID', 'Department', 'Leave type', 'Start date', 'End date', 'Days', 'Status'],
        ...leaveRows.map((leave) => {
          const employee = data.employees.find((item) => item.id === leave.employeeId)
          return [employee?.name ?? '', employee?.employeeId ?? '', employee?.department ?? '', leave.type, leave.startDate, leave.endDate, leave.days, leave.status]
        }),
      ])
      return
    }
    exportCSV(`nexora-${report.toLowerCase().replaceAll(' ', '-')}-report.csv`, [
      ['Date', 'Employee', 'Employee ID', 'Department', 'Check-in', 'Check-out', 'Working hours', 'Status'],
      ...records.map((record) => {
        const employee = data.employees.find((item) => item.id === record.employeeId)
        return [record.date, employee?.name ?? '', employee?.employeeId ?? '', employee?.department ?? '', record.checkIn, record.checkOut, record.hours, record.status]
      }),
    ])
  }

  return (
    <>
      <PageHeader title="Reports & analytics" description="Explore workforce trends and export demo reports." actions={<><Button variant="outline" onClick={() => window.print()}><Printer size={14} /> Print</Button><ExportButton onClick={exportReport} /></>} />
      <div className="card report-filters">
        <div className="report-filter-intro"><strong>Report parameters</strong><span>Adjust period, date and team to update the report.</span></div>
        <div className="report-filter-controls">
          <select className="select-field" aria-label="Report type" value={report} onChange={(event) => setReport(event.target.value)}><option>Attendance</option><option>Late arrivals</option><option>Absence</option><option>Working hours</option><option>Overtime</option><option>Leave</option></select>
          <div className="tabs">{(['Daily', 'Weekly', 'Monthly'] as const).map((item) => <button key={item} className={`tab${period === item ? ' active' : ''}`} onClick={() => setPeriod(item)}>{item}</button>)}</div>
          <input className="input-field compact-date" type="date" aria-label="Report end date" value={date} onChange={(event) => setDate(event.target.value)} />
          <select className="select-field" aria-label="Department filter" value={department} onChange={(event) => setDepartment(event.target.value)}><option>All departments</option>{data.departments.map((item) => <option key={item}>{item}</option>)}</select>
          <select className="select-field" aria-label="Employee filter" value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}><option>All employees</option>{data.employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}</select>
        </div>
      </div>
      <div className="report-stat-strip">
        <ReportStat label={report === 'Leave' ? 'Leave requests' : 'Records in period'} value={report === 'Leave' ? leaveRows.length : records.length} color="navy" />
        <ReportStat label={report === 'Leave' ? 'Approved' : 'Present'} value={report === 'Leave' ? leaveRows.filter((leave) => leave.status === 'Approved').length : totals.present} color="green" />
        <ReportStat label={report === 'Leave' ? 'Pending' : 'Late arrivals'} value={report === 'Leave' ? leaveRows.filter((leave) => leave.status === 'Pending').length : totals.late} color="amber" />
        <ReportStat label={report === 'Leave' ? 'Rejected' : 'Absence'} value={report === 'Leave' ? leaveRows.filter((leave) => leave.status === 'Rejected').length : totals.absent} color="red" />
        <ReportStat label="On leave" value={data.employees.filter((employee) => employee.status === 'On leave').length} color="purple" />
      </div>
      <div className="grid two-col">
        <Card>
          <CardHeader title={`${report} by department`} subtitle={`${period} attendance distribution · ${records.length} matched records`} />
          <CardContent><div className="chart-wrap large">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={departmentData} margin={{ top: 10, right: 4, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#8a94a3' }} interval={0} dy={8} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#9aa3b0' }} />
                <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                <Legend wrapperStyle={{ fontSize: 9, color: '#808a9a' }} />
                <Bar dataKey="present" name="Present" fill="#2878d0" radius={[3, 3, 0, 0]} />
                <Bar dataKey="late" name="Late" fill="#f2a93b" radius={[3, 3, 0, 0]} />
                <Bar dataKey="absent" name="Absent" fill="#e1e6ed" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader title="Attendance mix" subtitle={`${period} record status distribution`} />
          <CardContent><div className="chart-wrap large">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" innerRadius={68} outerRadius={100} paddingAngle={4} stroke="none">
                  {statusData.map((item, index) => <Cell key={item.name} fill={colors[index]} />)}
                </Pie>
                <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                <Legend verticalAlign="bottom" height={28} wrapperStyle={{ fontSize: 9 }} />
              </PieChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
      </div>
      <div className="grid two-col section-spacer">
        <Card>
          <CardHeader title="Working hours & overtime" subtitle="Hours are derived from sample attendance records." action={<span className="chart-unit">TOP 10</span>} />
          <CardContent><div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={workingHours} margin={{ top: 12, right: 4, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#8a94a3' }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 9, fill: '#9aa3b0' }} />
                <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                <Bar dataKey="hours" name="Hours worked" fill="#2878d0" radius={[3, 3, 0, 0]} />
                <Line dataKey="overtime" name="Overtime hours" stroke="#f2a93b" strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader title="Leave report" subtitle="Current request status breakdown" />
          <CardContent><div className="leave-report-list">
            {['Pending', 'Approved', 'Rejected'].map((status, index) => {
              const count = data.leaves.filter((leave) => leave.status === status).length
              const percent = data.leaves.length ? (count / data.leaves.length) * 100 : 0
              return <div key={status} className="leave-report-row"><div className="leave-report-head"><span>{status}</span><strong>{count} requests</strong></div><div className="progress-track"><div className={`progress-fill ${['amber', 'green', ''][index]}`} style={{ width: `${percent}%` }} /></div></div>
            })}
            <div className="report-note">Overtime and attendance values in this report are illustrative sample data and are not payroll calculations.</div>
          </div></CardContent>
        </Card>
      </div>
      <Card className="section-spacer">
        <CardHeader title="Report detail" subtitle={`${report} records matching your selected filters`} action={<Button variant="outline" size="small" onClick={exportReport}><Download size={12} /> Download CSV</Button>} />
        <div className="table-wrap"><table className="data-table">
          {report === 'Leave'
            ? <><thead><tr><th>Employee</th><th>Department</th><th>Leave type</th><th>Dates</th><th>Days</th><th>Status</th></tr></thead><tbody>{leaveRows.slice(0, 12).map((leave) => {
              const employee = data.employees.find((item) => item.id === leave.employeeId)
              return <tr key={leave.id}><td>{employee?.name ?? '—'}</td><td>{employee?.department ?? '—'}</td><td>{leave.type}</td><td>{leave.startDate} – {leave.endDate}</td><td>{leave.days}</td><td>{leave.status}</td></tr>
            })}{leaveRows.length === 0 && <tr><td colSpan={6}><div className="empty-state">No leave requests overlap this report period.</div></td></tr>}</tbody></>
            : <><thead><tr><th>Date</th><th>Employee</th><th>Department</th><th>Check-in</th><th>Check-out</th><th>Hours</th><th>Status</th></tr></thead><tbody>{records.slice(0, 12).map((record) => {
              const employee = data.employees.find((item) => item.id === record.employeeId)
              return <tr key={record.id}><td>{record.date}</td><td>{employee?.name ?? '—'}</td><td>{employee?.department ?? '—'}</td><td>{record.checkIn}</td><td>{record.checkOut}</td><td>{record.hours}</td><td>{record.status}</td></tr>
            })}{records.length === 0 && <tr><td colSpan={7}><div className="empty-state">No report data matches this range.</div></td></tr>}</tbody></>}
        </table></div>
      </Card>
      <div className="demo-footnote">All reports reflect generated sample data. Exported files contain only demo records.</div>
    </>
  )
}

function ReportStat({ label, value, color }: { label: string; value: number; color: string }) {
  return <div className={`report-stat ${color}`}><span>{label}</span><strong>{value}</strong></div>
}

function dateStart(dateValue: string, days: number) {
  const date = new Date(`${dateValue}T00:00:00`)
  date.setDate(date.getDate() - days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
