import {
  Activity, ArrowRight, BriefcaseBusiness, CalendarCheck2, Clock3, Coffee,
  Download, MapPin, UserRound, Users,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie,
  PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Link } from 'react-router-dom'
import { useMemo } from 'react'
import { useDemoStore } from '../../data/storeContext'
import { monthlyAttendance, weeklyAttendance } from '../../data/mockData'
import { Avatar, KpiCard, PageHeader, PersonCell, StatusBadge } from '../../components/common/Common'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { todayISO } from '../../components/common/utils'

const palette = ['#2878d0', '#7865d8', '#16a36a', '#f2a93b', '#44a6a0', '#e37b63']

export function DashboardPage() {
  const { data } = useDemoStore()
  const todayRecords = data.attendance.filter((record) => record.date === todayISO())
  const present = todayRecords.filter((record) => record.status === 'Present' || record.status === 'Late' || record.status === 'Half-day').length
  const late = todayRecords.filter((record) => record.status === 'Late').length
  const absent = todayRecords.filter((record) => record.status === 'Absent').length
  const onLeave = data.employees.filter((employee) => employee.status === 'On leave').length
  const activeWorkers = data.fieldWork.filter((work) => work.status === 'Active').length
  const activeEmployees = data.employees.filter((employee) => employee.status !== 'Inactive').length
  const departmentStats = useMemo(() => data.departments.map((department) => ({
    name: department,
    value: data.employees.filter((employee) => employee.department === department && employee.status !== 'Inactive').length,
  })), [data.departments, data.employees])
  const pendingLeaves = data.leaves.filter((leave) => leave.status === 'Pending')

  return (
    <>
      <PageHeader
        title="Good morning, Maya"
        description="Here’s what’s happening across your workforce today."
        actions={<><span className="demo-pill">SIMULATED DATA</span><Button variant="outline" onClick={() => window.print()}><Download size={14} /> Export overview</Button></>}
      />
      <div className="grid kpi-grid">
        <KpiCard label="Total employees" value={data.employees.length} trend="+4.8%" icon={<Users />} />
        <KpiCard label="Present today" value={present} trend="+2.1%" icon={<CalendarCheck2 />} color="#16a36a" />
        <KpiCard label="Absent today" value={absent} trend="-1.2%" icon={<UserRound />} color="#d94848" />
        <KpiCard label="Late arrivals" value={late} trend="+0.6%" icon={<Clock3 />} color="#f2a93b" />
        <KpiCard label="On leave" value={onLeave} note="Across all departments" icon={<Coffee />} color="#7865d8" />
        <KpiCard label="Active field workers" value={activeWorkers} note="Currently on assignment" icon={<MapPin />} color="#44a6a0" />
      </div>

      <div className="grid two-col">
        <Card>
          <CardHeader title="Attendance overview" subtitle="Daily check-in distribution for this week" action={<div className="legend"><span className="legend-item"><i className="legend-dot" style={{ background: '#2878d0' }} />Present</span><span className="legend-item"><i className="legend-dot" style={{ background: '#f2a93b' }} />Late</span><span className="legend-item"><i className="legend-dot" style={{ background: '#e8edf3' }} />Absent</span></div>} />
          <CardContent><div className="chart-wrap large">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyAttendance} barGap={5} margin={{ top: 10, right: 3, bottom: 0, left: -20 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#8a94a3', fontSize: 10 }} dy={9} />
                <YAxis axisLine={false} tickLine={false} tick={{ fill: '#9aa3b0', fontSize: 9 }} />
                <Tooltip cursor={{ fill: '#f6f9fc' }} contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                <Bar dataKey="present" name="Present" fill="#2878d0" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="late" name="Late" fill="#f2a93b" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar dataKey="absent" name="Absent" fill="#e4e9ef" radius={[4, 4, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader title="Team distribution" subtitle="Active employees across departments" action={<Link className="link-small" to="/departments">View teams <ArrowRight size={12} /></Link>} />
          <CardContent>
            <div className="chart-wrap" style={{ height: 185 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={departmentStats} dataKey="value" nameKey="name" innerRadius={56} outerRadius={78} paddingAngle={3} stroke="none">
                    {departmentStats.map((entry, index) => <Cell key={entry.name} fill={palette[index % palette.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-label"><strong>{activeEmployees}</strong><span>people</span></div>
            </div>
            <div className="department-legend">
              {departmentStats.map((department, index) => (
                <div className="department-legend-item" key={department.name}>
                  <span><i className="legend-dot" style={{ background: palette[index % palette.length] }} />{department.name}</span>
                  <strong>{department.value}</strong>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid two-col section-spacer">
        <Card>
          <CardHeader title="Monthly attendance comparison" subtitle="Attendance rate · current vs previous period" action={<span className="chart-unit">LAST 6 MONTHS</span>} />
          <CardContent><div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyAttendance} margin={{ top: 12, right: 6, bottom: 0, left: -20 }}>
                <CartesianGrid stroke="#edf0f4" vertical={false} />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8a94a3', fontSize: 9 }} dy={8} />
                <YAxis domain={[75, 100]} axisLine={false} tickLine={false} tick={{ fill: '#9aa3b0', fontSize: 9 }} />
                <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                <Line type="monotone" dataKey="current" name="This year" stroke="#2878d0" strokeWidth={2.5} dot={{ r: 3, fill: '#2878d0', strokeWidth: 0 }} />
                <Line type="monotone" dataKey="previous" name="Last year" stroke="#b7c3d2" strokeWidth={2} strokeDasharray="4 4" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader title="Today at a glance" subtitle="Live snapshot across your teams" />
          <CardContent>
            <div className="snapshot-row"><span><span className="snapshot-icon blue"><Activity size={14} /></span>Attendance rate</span><strong>{activeEmployees - onLeave ? Math.round((todayRecords.filter((record) => record.status !== 'Absent').length / (activeEmployees - onLeave)) * 100) : 0}%</strong></div>
            <div className="progress-track"><div className="progress-fill" style={{ width: `${activeEmployees - onLeave ? Math.round((todayRecords.filter((record) => record.status !== 'Absent').length / (activeEmployees - onLeave)) * 100) : 0}%` }} /></div>
            <div className="snapshot-row"><span><span className="snapshot-icon green"><BriefcaseBusiness size={14} /></span>Field assignments active</span><strong>{activeWorkers} <small>of {data.fieldWork.length}</small></strong></div>
            <div className="snapshot-row"><span><span className="snapshot-icon amber"><Clock3 size={14} /></span>Late check-ins</span><strong>{late} <small>employees</small></strong></div>
            <div className="snapshot-row"><span><span className="snapshot-icon purple"><CalendarCheck2 size={14} /></span>Pending leave requests</span><strong>{pendingLeaves.length} <small>to review</small></strong></div>
          </CardContent>
        </Card>
      </div>

      <div className="grid two-col section-spacer">
        <Card>
          <CardHeader title="Recent attendance activity" subtitle="Latest check-ins from your team" action={<Link className="link-small" to="/attendance">View all <ArrowRight size={12} /></Link>} />
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Employee</th><th>Check-in</th><th>Department</th><th>Status</th></tr></thead>
              <tbody>
                {todayRecords.slice(0, 5).map((record) => {
                  const employee = data.employees.find((item) => item.id === record.employeeId)
                  if (!employee) return null
                  return <tr key={record.id}><td><PersonCell employee={employee} /></td><td>{record.checkIn}</td><td>{employee.department}</td><td><StatusBadge status={record.status} /></td></tr>
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Pending leave requests" subtitle={`${pendingLeaves.length} requests are awaiting review`} action={<Link className="link-small" to="/leave">Manage leave <ArrowRight size={12} /></Link>} />
          <CardContent>
            <div className="panel-list">
              {pendingLeaves.slice(0, 4).map((leave) => {
                const employee = data.employees.find((item) => item.id === leave.employeeId)
                if (!employee) return null
                return <div className="panel-row" key={leave.id}>
                  <PersonCell employee={employee} secondary={`${leave.type} · ${leave.days} ${leave.days === 1 ? 'day' : 'days'}`} />
                  <StatusBadge status={leave.status} />
                </div>
              })}
              {pendingLeaves.length === 0 && <p className="muted small">You're all caught up on leave requests.</p>}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid two-col section-spacer">
        <Card>
          <CardHeader title="Active field workers" subtitle="Team members currently on assignment" action={<Link className="link-small" to="/field-work">See assignments <ArrowRight size={12} /></Link>} />
          <CardContent><div className="panel-list">
            {data.fieldWork.filter((work) => work.status === 'Active').map((work) => {
              const employee = data.employees.find((item) => item.id === work.employeeId)
              if (!employee) return null
              return <div className="panel-row" key={work.id}>
                <div className="inline-meta"><Avatar name={employee.name} small /><div><div className="person-name">{employee.name}</div><div className="person-meta">{work.task}</div></div></div>
                <span className="muted small"><MapPin size={11} /> In field</span>
              </div>
            })}
          </div></CardContent>
        </Card>
        <Card>
          <CardHeader title="Recent notifications" subtitle="Updates that may need your attention" action={<Link className="link-small" to="/notifications">View inbox <ArrowRight size={12} /></Link>} />
          <CardContent><div className="activity-list">
            {data.notifications.slice(0, 4).map((notification) => <div className="activity-item" key={notification.id}>
              <span className={`activity-icon tone-${notification.type.toLowerCase().replace(' ', '-')}`}><Activity size={13} /></span>
              <div className="activity-copy"><div className="activity-title">{notification.title}</div><div className="activity-detail">{notification.description}</div></div>
              <span className="activity-time">{notification.time}</span>
            </div>)}
          </div></CardContent>
        </Card>
      </div>
    </>
  )
}
