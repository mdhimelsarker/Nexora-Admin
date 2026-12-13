import { useCallback, useMemo, useState } from 'react'
import { Clock3, Download, Eye, Search, SlidersHorizontal } from 'lucide-react'
import { useAdminAuth } from '../../auth/useAdminAuth'
import type { RepositoryResult } from '../../data/repositories/contracts'
import {
  firebaseReadRepository,
  type FirebaseAttendanceRecord,
  type PaginatedAttendanceResponse,
} from '../../data/repositories/firebase'
import { Avatar, EmptyState, ExportButton, PageHeader, StatusBadge } from '../../components/common/Common'
import { exportCSV, readableDate, todayISO } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import {
  FirebaseCursorPagination,
  FirebaseErrorState,
  FirebaseLegacyNotice,
  FirebaseLoadingState,
  FirebaseReadOnlyPill,
  FirebaseRefreshButton,
} from './FirebaseDataStates'
import { useFirebaseQuery } from './useFirebaseQuery'

const PAGE_SIZE = 20

function shiftDate(iso: string, daysDelta: number): string {
  const date = new Date(`${iso}T00:00:00`)
  date.setDate(date.getDate() + daysDelta)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function monthStart(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

export function FirebaseAttendancePage() {
  const { membership } = useAdminAuth()
  const isManager = membership?.role === 'department_manager'
  const managerDepartments = useMemo(() => membership?.departmentIds ?? [], [membership])
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(
    () => (isManager ? managerDepartments[0] ?? '' : ''),
  )

  const [period, setPeriod] = useState<'Daily' | 'Weekly' | 'Monthly' | 'Custom'>('Monthly')
  const [anchorDate, setAnchorDate] = useState(todayISO())
  const [startDate, setStartDate] = useState(() => shiftDate(todayISO(), -30))
  const [endDate, setEndDate] = useState(() => todayISO())
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [departmentFilter, setDepartmentFilter] = useState('All departments')
  const [query, setQuery] = useState('')
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined])
  const [selected, setSelected] = useState<FirebaseAttendanceRecord | null>(null)

  const currentToken = cursorStack[cursorStack.length - 1]

  const fetchAttendance = useCallback((): Promise<RepositoryResult<PaginatedAttendanceResponse>> => {
    if (isManager && !selectedDepartmentId) {
      return Promise.resolve({
        ok: false,
        error: { code: 'permission-denied', message: 'No assigned department scope found on your membership.' },
        source: 'firebase',
      })
    }
    return firebaseReadRepository.listAttendance({
      pageSize: PAGE_SIZE,
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      ...(statusFilter !== 'All statuses' ? { status: statusFilter } : {}),
      ...(currentToken ? { pageToken: currentToken } : {}),
      ...(isManager && selectedDepartmentId ? { departmentId: selectedDepartmentId } : {}),
    })
  }, [isManager, selectedDepartmentId, startDate, endDate, statusFilter, currentToken])

  const { data: pageData, error, loading, reload } = useFirebaseQuery(fetchAttendance)
  const records = useMemo(() => pageData?.records ?? [], [pageData])
  const nextPageToken = pageData?.nextPageToken ?? null

  function applyPeriod(nextPeriod: 'Daily' | 'Weekly' | 'Monthly', baseDate = anchorDate) {
    setPeriod(nextPeriod)
    setCursorStack([undefined])
    if (nextPeriod === 'Daily') {
      setStartDate(baseDate)
      setEndDate(baseDate)
    } else if (nextPeriod === 'Weekly') {
      setStartDate(shiftDate(baseDate, -6))
      setEndDate(baseDate)
    } else {
      setStartDate(monthStart(baseDate))
      setEndDate(baseDate)
    }
  }

  function refresh() {
    if (cursorStack.length === 1) reload()
    else setCursorStack([undefined])
  }

  const departmentOptions = useMemo(() => {
    const names = new Set<string>()
    for (const rec of records) {
      const label = rec.department || rec.departmentId
      if (label) names.add(label)
    }
    return [...names].sort()
  }, [records])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return records.filter((rec) => {
      const dept = rec.department || rec.departmentId
      const text = `${rec.employeeName} ${rec.employeeId} ${rec.uid} ${rec.workplaceName}`.toLowerCase()
      return (!q || text.includes(q))
        && (departmentFilter === 'All departments' || dept === departmentFilter)
    })
  }, [records, query, departmentFilter])

  const lateCount = filtered.filter((r) => r.status === 'Late' || r.late).length
  const halfDayCount = filtered.filter((r) => r.status === 'Half-day').length
  const earlyCount = filtered.filter((r) => r.earlyDeparture).length
  const hasLegacy = records.some((r) => r.ownershipScope === 'legacy_unscoped')

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Read-only attendance history synchronized via server-authorized Firebase functions."
        actions={
          <>
            <FirebaseReadOnlyPill />
            <FirebaseRefreshButton onClick={refresh} loading={loading} />
            <ExportButton
              onClick={() => exportCSV('nexora-attendance-firebase.csv', [
                ['Date', 'Employee', 'Employee ID', 'Department', 'Check in', 'Check out', 'Hours', 'Workplace', 'Status'],
                ...filtered.map((r) => [
                  r.date,
                  r.employeeName || r.uid,
                  r.employeeId,
                  r.department || r.departmentId,
                  r.checkInTime,
                  r.checkOutTime,
                  r.totalWorkingHours,
                  r.workplaceName,
                  r.status,
                ]),
              ])}
            />
          </>
        }
      />

      <div className="grid four-col attendance-summary">
        <section className="card small-summary"><span className="summary-icon blue"><Clock3 /></span><div><div className="small-summary-label">Loaded records</div><strong>{filtered.length}</strong></div></section>
        <section className="card small-summary"><span className="summary-icon amber"><Clock3 /></span><div><div className="small-summary-label">Late arrivals</div><strong>{lateCount}</strong></div></section>
        <section className="card small-summary"><span className="summary-icon red"><SlidersHorizontal /></span><div><div className="small-summary-label">Half-day</div><strong>{halfDayCount}</strong></div></section>
        <section className="card small-summary"><span className="summary-icon purple"><Download /></span><div><div className="small-summary-label">Early departures</div><strong>{earlyCount}</strong></div></section>
      </div>

      {error && <FirebaseErrorState message={error} onRetry={reload} loading={loading} />}

      <Card className="attendance-table-card">
        <CardHeader
          title="Attendance records"
          subtitle="Filter by date range, status, or employee."
          action={
            <div className="tabs">
              {(['Daily', 'Weekly', 'Monthly'] as const).map((item) => (
                <button
                  key={item}
                  className={`tab${period === item ? ' active' : ''}`}
                  onClick={() => applyPeriod(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          }
        />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field">
              <Search />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter loaded page..."
                aria-label="Search attendance"
              />
            </label>
            <input
              className="input-field compact-date"
              aria-label="Start date"
              type="date"
              value={startDate}
              onChange={(event) => {
                setPeriod('Custom')
                setStartDate(event.target.value)
                setAnchorDate(event.target.value)
                setCursorStack([undefined])
              }}
            />
            <input
              className="input-field compact-date"
              aria-label="End date"
              type="date"
              value={endDate}
              onChange={(event) => {
                setPeriod('Custom')
                setEndDate(event.target.value)
                setAnchorDate(event.target.value)
                setCursorStack([undefined])
              }}
            />
            {isManager ? (
              <select
                className="select-field"
                aria-label="Assigned department scope"
                value={selectedDepartmentId}
                onChange={(event) => {
                  setSelectedDepartmentId(event.target.value)
                  setCursorStack([undefined])
                }}
              >
                {managerDepartments.map((deptId) => <option key={deptId} value={deptId}>{deptId}</option>)}
              </select>
            ) : (
              <select
                className="select-field"
                aria-label="Filter department"
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
              >
                <option>All departments</option>
                {departmentOptions.map((dept) => <option key={dept}>{dept}</option>)}
              </select>
            )}
            <select
              className="select-field"
              aria-label="Filter status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value)
                setCursorStack([undefined])
              }}
            >
              <option>All statuses</option>
              <option>Present</option>
              <option>Late</option>
              <option>Half-day</option>
              <option>Absent</option>
            </select>
          </div>
        </div>

        {loading && records.length === 0 ? (
          <FirebaseLoadingState label="Loading attendance history…" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Date</th>
                    <th>Check-in</th>
                    <th>Check-out</th>
                    <th>Working hours</th>
                    <th>Workplace</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((record) => (
                    <tr key={record.attendanceId}>
                      <td>
                        <div className="person-cell">
                          <Avatar name={record.employeeName || record.uid} small />
                          <div>
                            <div className="person-name">{record.employeeName || record.uid}</div>
                            <div className="person-meta">{record.employeeId || '—'} · {record.department || record.departmentId || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td>{readableDate(record.date)}</td>
                      <td>{record.checkInTime || '—'}</td>
                      <td>{record.checkOutTime || '—'}</td>
                      <td>{record.totalWorkingHours || '—'}</td>
                      <td>{record.workplaceName || '—'}</td>
                      <td><StatusBadge status={record.status} /></td>
                      <td>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="View attendance details"
                          aria-label={`View attendance for ${record.employeeName || record.uid}`}
                          onClick={() => setSelected(record)}
                        >
                          <Eye size={14} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {!loading && filtered.length === 0 && (
                    <tr><td colSpan={8}><EmptyState label="No attendance records match the selected date range and filters." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <FirebaseCursorPagination
              pageNumber={cursorStack.length}
              itemCount={records.length}
              hasNext={Boolean(nextPageToken)}
              loading={loading}
              onPrevious={() => { if (cursorStack.length > 1) setCursorStack((p) => p.slice(0, -1)) }}
              onNext={() => { if (nextPageToken) setCursorStack((p) => [...p, nextPageToken]) }}
            />
          </>
        )}
      </Card>

      <FirebaseLegacyNotice visible={hasLegacy} />

      <Modal
        open={Boolean(selected)}
        onOpenChange={(open) => { if (!open) setSelected(null) }}
        title="Attendance record details"
        description="Read-only record from AttendFlow Firestore."
      >
        {selected && (
          <div className="profile-details">
            <div><label>Employee</label><strong>{selected.employeeName || selected.uid}</strong></div>
            <div><label>Employee ID</label><strong>{selected.employeeId || '—'}</strong></div>
            <div><label>Date</label><strong>{readableDate(selected.date)}</strong></div>
            <div><label>Status</label><strong>{selected.status}</strong></div>
            <div><label>Check-in</label><strong>{selected.checkInTime || '—'}</strong></div>
            <div><label>Check-out</label><strong>{selected.checkOutTime || '—'}</strong></div>
            <div><label>Working hours</label><strong>{selected.totalWorkingHours || '—'}</strong></div>
            <div><label>Overtime</label><strong>{selected.overtimeHours || '—'}</strong></div>
            <div><label>Workplace</label><strong>{selected.workplaceName || '—'}</strong></div>
            <div><label>Face verified</label><strong>{selected.faceVerified ? 'Yes' : 'No'}</strong></div>
            <div><label>Early departure</label><strong>{selected.earlyDeparture ? 'Yes' : 'No'}</strong></div>
            <div><label>Record scope</label><strong>{selected.ownershipScope === 'workspace' ? 'nexora_main' : 'Legacy unscoped'}</strong></div>
          </div>
        )}
      </Modal>
    </>
  )
}
