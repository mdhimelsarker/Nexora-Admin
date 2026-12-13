import { useMemo, useState, type FormEvent } from 'react'
import { Download, Search, SlidersHorizontal, Pencil, Clock3 } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import type { AttendanceRecord, AttendanceStatus } from '../../types'
import { EmptyState, ExportButton, PageHeader, PersonCell, StatusBadge, TablePagination } from '../../components/common/Common'
import { exportCSV, readableDate, todayISO } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

const pageSize = 9

export function AttendancePage() {
  const { data, repositories } = useDemoStore()
  const [period, setPeriod] = useState<'Daily' | 'Weekly' | 'Monthly'>('Daily')
  const [date, setDate] = useState(todayISO())
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState('All departments')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<AttendanceRecord | null>(null)
  const [open, setOpen] = useState(false)

  const filtered = useMemo(() => data.attendance.filter((record) => {
    const employee = data.employees.find((item) => item.id === record.employeeId)
    if (!employee) return false
    const dateMatch = period === 'Daily' ? record.date === date
      : period === 'Weekly' ? record.date >= dateFrom(date, 6) && record.date <= date
        : record.date.slice(0, 7) === date.slice(0, 7)
    return dateMatch
      && `${employee.name} ${employee.employeeId}`.toLowerCase().includes(query.toLowerCase())
      && (department === 'All departments' || employee.department === department)
      && (statusFilter === 'All statuses' || record.status === statusFilter)
  }).sort((a, b) => `${b.date}${b.checkIn}`.localeCompare(`${a.date}${a.checkIn}`)), [data.attendance, data.employees, period, date, query, department, statusFilter])

  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)
  const lateCount = filtered.filter((record) => record.status === 'Late').length
  const absentCount = filtered.filter((record) => record.status === 'Absent').length
  const earlyCount = filtered.filter((record) => record.earlyDeparture).length

  function choosePeriod(value: 'Daily' | 'Weekly' | 'Monthly') {
    setPeriod(value)
    setPage(1)
  }

  function editRecord(record: AttendanceRecord) {
    setSelected(record)
    setOpen(true)
  }

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    try {
      await requireRepositorySuccess(repositories.attendance.correct(selected, {
        actor: { uid: 'demo-admin', displayName: data.settings.adminName },
      }))
      setOpen(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Attendance" description="Review daily records, monitor punctuality and manage demo corrections." actions={<ExportButton onClick={() => exportCSV('nexora-attendance.csv', [['Date', 'Employee', 'Employee ID', 'Department', 'Check in', 'Check out', 'Hours', 'Status'], ...filtered.map((record) => {
        const employee = data.employees.find((item) => item.id === record.employeeId)
        return [record.date, employee?.name ?? '', employee?.employeeId ?? '', employee?.department ?? '', record.checkIn, record.checkOut, record.hours, record.status]
      })])} />} />
      <div className="grid four-col attendance-summary">
        <Summary title="Records" value={filtered.length} icon={<Clock3 />} tone="blue" />
        <Summary title="Late arrivals" value={lateCount} icon={<Clock3 />} tone="amber" />
        <Summary title="Absent" value={absentCount} icon={<SlidersHorizontal />} tone="red" />
        <Summary title="Early departures" value={earlyCount} icon={<Download />} tone="purple" />
      </div>
      <Card className="attendance-table-card">
        <CardHeader title="Attendance records" subtitle="Filter by date, employee, team or attendance status." action={<div className="tabs">{(['Daily', 'Weekly', 'Monthly'] as const).map((item) => <button key={item} className={`tab${period === item ? ' active' : ''}`} onClick={() => choosePeriod(item)}>{item}</button>)}</div>} />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field"><Search /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Find an employee..." aria-label="Search attendance" /></label>
            <input className="input-field compact-date" aria-label="Choose attendance date" type="date" value={date} onChange={(event) => { setDate(event.target.value); setPage(1) }} />
            <select className="select-field" aria-label="Filter department" value={department} onChange={(event) => { setDepartment(event.target.value); setPage(1) }}><option>All departments</option>{data.departments.map((item) => <option key={item}>{item}</option>)}</select>
            <select className="select-field" aria-label="Filter status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}><option>All statuses</option><option>Present</option><option>Late</option><option>Half-day</option><option>Absent</option></select>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Employee</th><th>Date</th><th>Check-in</th><th>Check-out</th><th>Working hours</th><th>Workplace</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>{pageRows.map((record) => {
              const employee = data.employees.find((item) => item.id === record.employeeId)
              if (!employee) return null
              return <tr key={record.id}>
                <td><PersonCell employee={employee} secondary={employee.department} /></td>
                <td>{readableDate(record.date)}</td><td>{record.checkIn}</td><td>{record.checkOut}</td><td>{record.hours}</td><td>{record.workplace}</td>
                <td><StatusBadge status={record.status} /></td>
                <td><Button size="icon" variant="ghost" title="Edit demo record" aria-label={`Edit attendance for ${employee.name}`} onClick={() => editRecord(record)}><Pencil size={14} /></Button></td>
              </tr>
            })}{pageRows.length === 0 && <tr><td colSpan={8}><EmptyState label="No attendance records match the selected date and filters." /></td></tr>}</tbody>
          </table>
        </div>
        <TablePagination current={page} total={filtered.length} pageSize={pageSize} onChange={setPage} />
      </Card>
      <div className="demo-footnote">All attendance times and records shown are simulated for this interactive demo.</div>

      <Modal open={open} onOpenChange={setOpen} title="Edit attendance record" description="Demo changes are saved locally and added to the simulated audit log.">
        {selected && <form className="form-grid" onSubmit={saveCorrection}>
          <div className="form-field"><label className="field-label">Date</label><input className="input-field" type="date" value={selected.date} onChange={(event) => setSelected({ ...selected, date: event.target.value })} required /></div>
          <div className="form-field"><label className="field-label">Status</label><select className="input-field" value={selected.status} onChange={(event) => setSelected({ ...selected, status: event.target.value as AttendanceStatus })}><option>Present</option><option>Late</option><option>Half-day</option><option>Absent</option></select></div>
          <div className="form-field"><label className="field-label">Check-in time</label><input className="input-field" value={selected.checkIn} onChange={(event) => setSelected({ ...selected, checkIn: event.target.value })} /></div>
          <div className="form-field"><label className="field-label">Check-out time</label><input className="input-field" value={selected.checkOut} onChange={(event) => setSelected({ ...selected, checkOut: event.target.value })} /></div>
          <div className="form-field"><label className="field-label">Working hours</label><input className="input-field" value={selected.hours} onChange={(event) => setSelected({ ...selected, hours: event.target.value })} /></div>
          <div className="form-field"><label className="field-label">Workplace</label><input className="input-field" value={selected.workplace} onChange={(event) => setSelected({ ...selected, workplace: event.target.value })} /></div>
          <label className="check-line full"><input type="checkbox" checked={selected.earlyDeparture} onChange={(event) => setSelected({ ...selected, earlyDeparture: event.target.checked })} /> Mark as early departure</label>
          <div className="form-actions full"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">Save correction</Button></div>
        </form>}
      </Modal>
    </>
  )
}

function Summary({ title, value, icon, tone }: { title: string; value: number; icon: React.ReactNode; tone: string }) {
  return <section className="card small-summary"><span className={`summary-icon ${tone}`}>{icon}</span><div><div className="small-summary-label">{title}</div><strong>{value}</strong></div></section>
}

function dateFrom(value: string, days: number) {
  const date = new Date(`${value}T00:00:00`)
  date.setDate(date.getDate() - days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
