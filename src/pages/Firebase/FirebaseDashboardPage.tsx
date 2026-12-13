import { useCallback, useState } from 'react'
import {
  Activity, ArrowRight, BriefcaseBusiness, CalendarCheck2, Clock3, Download,
  MapPin, UserRound, Users,
} from 'lucide-react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Link } from 'react-router-dom'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { canAccessAdminPath } from '../../auth/roles'
import { firebaseReadRepository } from '../../data/repositories/firebase'
import { Avatar, EmptyState, KpiCard, PageHeader, StatusBadge } from '../../components/common/Common'
import { todayISO } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import {
  FirebaseErrorState,
  FirebaseLegacyNotice,
  FirebaseLoadingState,
  FirebaseReadOnlyPill,
  FirebaseRefreshButton,
} from './FirebaseDataStates'
import { useFirebaseQuery } from './useFirebaseQuery'

const palette = ['#2878d0', '#7865d8', '#16a36a', '#f2a93b', '#44a6a0', '#e37b63']

export function FirebaseDashboardPage() {
  const { membership } = useAdminAuth()
  const [date, setDate] = useState(todayISO())
  const fetchStats = useCallback(() => firebaseReadRepository.getDashboardStats({ date }), [date])
  const { data: stats, error, loading, reload } = useFirebaseQuery(fetchStats)

  const displayName = membership?.displayName || membership?.email || 'Admin'
  const attendanceRate = stats && stats.activeEmployees > 0
    ? Math.round((stats.presentToday / stats.activeEmployees) * 100)
    : 0

  return (
    <>
      <PageHeader
        title={`Welcome, ${displayName}`}
        description={`Workspace ${membership?.workspaceId ?? 'nexora_main'} · Live workforce overview for ${date}.`}
        actions={
          <>
            <FirebaseReadOnlyPill />
            <input
              className="input-field compact-date"
              type="date"
              aria-label="Dashboard date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <FirebaseRefreshButton onClick={reload} loading={loading} />
            <Button variant="outline" onClick={() => window.print()}>
              <Download size={14} /> Export overview
            </Button>
          </>
        }
      />

      {error && <FirebaseErrorState message={error} onRetry={reload} loading={loading} />}
      {loading && !stats && <FirebaseLoadingState label="Loading live dashboard metrics…" />}

      {stats && (
        <>
          <div className="grid kpi-grid">
            <KpiCard label="Total employees" value={stats.totalEmployees} note="Sanitized directory" icon={<Users />} />
            <KpiCard label="Active employees" value={stats.activeEmployees} note="Currently active" icon={<UserRound />} color="#2878d0" />
            <KpiCard label="Present on date" value={stats.presentToday} note={stats.date} icon={<CalendarCheck2 />} color="#16a36a" />
            <KpiCard label="Late arrivals" value={stats.lateToday} note={`${stats.halfDayToday} half-day`} icon={<Clock3 />} color="#f2a93b" />
            <KpiCard
              label="Pending leaves"
              value={stats.pendingLeavesCount ?? '—'}
              note={stats.pendingLeavesCount === null ? 'Role restricted' : 'Awaiting review'}
              icon={<CalendarCheck2 />}
              color="#7865d8"
            />
            <KpiCard
              label="Active field work"
              value={stats.activeFieldWorkCount ?? '—'}
              note={stats.totalFieldWorkCount === null ? 'Role restricted' : `of ${stats.totalFieldWorkCount} sessions`}
              icon={<MapPin />}
              color="#44a6a0"
            />
          </div>

          <div className="grid two-col section-spacer">
            <Card>
              <CardHeader
                title="Team distribution"
                subtitle="Active employees by department"
                action={membership && canAccessAdminPath(membership.role, '/employees')
                  ? <Link className="link-small" to="/employees">View directory <ArrowRight size={12} /></Link>
                  : undefined}
              />
              <CardContent>
                {stats.departmentBreakdown.length === 0 ? (
                  <EmptyState label="No department distribution records available for this scope." />
                ) : (
                  <>
                    <div className="chart-wrap" style={{ height: 185 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={stats.departmentBreakdown}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={56}
                            outerRadius={78}
                            paddingAngle={3}
                            stroke="none"
                          >
                            {stats.departmentBreakdown.map((entry, index) => (
                              <Cell key={entry.name} fill={palette[index % palette.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ border: '1px solid #e7ebf1', borderRadius: 7, fontSize: 10 }} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="donut-label"><strong>{stats.activeEmployees}</strong><span>active</span></div>
                    </div>
                    <div className="department-legend">
                      {stats.departmentBreakdown.map((department, index) => (
                        <div className="department-legend-item" key={department.name}>
                          <span><i className="legend-dot" style={{ background: palette[index % palette.length] }} />{department.name}</span>
                          <strong>{department.value}</strong>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader title="Date snapshot" subtitle={`Summary for ${stats.date}`} />
              <CardContent>
                <div className="snapshot-row">
                  <span><span className="snapshot-icon blue"><Activity size={14} /></span>Attendance rate</span>
                  <strong>{attendanceRate}%</strong>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(100, attendanceRate)}%` }} />
                </div>
                <div className="snapshot-row">
                  <span><span className="snapshot-icon green"><BriefcaseBusiness size={14} /></span>Active field sessions</span>
                  <strong>
                    {stats.activeFieldWorkCount ?? 'Restricted'}
                    {stats.totalFieldWorkCount !== null && <small> of {stats.totalFieldWorkCount}</small>}
                  </strong>
                </div>
                <div className="snapshot-row">
                  <span><span className="snapshot-icon amber"><Clock3 size={14} /></span>Late check-ins</span>
                  <strong>{stats.lateToday} <small>records</small></strong>
                </div>
                <div className="snapshot-row">
                  <span><span className="snapshot-icon purple"><CalendarCheck2 size={14} /></span>Pending leave requests</span>
                  <strong>{stats.pendingLeavesCount ?? 'Restricted'}</strong>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid two-col section-spacer">
            <Card>
              <CardHeader
                title="Attendance activity"
                subtitle={`Records matching ${stats.date}`}
                action={membership && canAccessAdminPath(membership.role, '/attendance')
                  ? <Link className="link-small" to="/attendance">View all <ArrowRight size={12} /></Link>
                  : undefined}
              />
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th>Employee</th><th>Check-in</th><th>Department</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {stats.recentAttendance.map((record) => (
                      <tr key={record.attendanceId}>
                        <td>
                          <div className="person-cell">
                            <Avatar name={record.employeeName || record.uid} small />
                            <div>
                              <div className="person-name">{record.employeeName || record.uid}</div>
                              <div className="person-meta">{record.employeeId || '—'}</div>
                            </div>
                          </div>
                        </td>
                        <td>{record.checkInTime || '—'}</td>
                        <td>{record.department || '—'}</td>
                        <td><StatusBadge status={record.status} /></td>
                      </tr>
                    ))}
                    {stats.recentAttendance.length === 0 && (
                      <tr><td colSpan={4}><EmptyState label={`No attendance records found for ${stats.date}.`} /></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Pending leave requests"
                subtitle={stats.pendingLeavesCount === null
                  ? 'Leave visibility is restricted for your role.'
                  : `${stats.pendingLeavesCount} request${stats.pendingLeavesCount === 1 ? '' : 's'} awaiting review`}
                action={membership && canAccessAdminPath(membership.role, '/leave')
                  ? <Link className="link-small" to="/leave">Manage leave <ArrowRight size={12} /></Link>
                  : undefined}
              />
              <CardContent>
                {stats.pendingLeavesCount === null ? (
                  <EmptyState label="Your current role does not include leave visibility." />
                ) : stats.pendingLeaves.length === 0 ? (
                  <EmptyState label="No pending leave requests." />
                ) : (
                  <div className="panel-list">
                    {stats.pendingLeaves.map((leave) => (
                      <div className="panel-row" key={leave.leaveId}>
                        <div className="person-cell">
                          <Avatar name={leave.employeeName || leave.uid} small />
                          <div>
                            <div className="person-name">{leave.employeeName || leave.uid}</div>
                            <div className="person-meta">{leave.leaveType} · {leave.durationDays} {leave.durationDays === 1 ? 'day' : 'days'}</div>
                          </div>
                        </div>
                        <StatusBadge status={leave.status} />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <FirebaseLegacyNotice visible={stats.hasLegacyUnscopedRecords} />
        </>
      )}
    </>
  )
}
