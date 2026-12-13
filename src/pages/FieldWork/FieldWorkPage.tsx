import { useMemo, useState, type FormEvent } from 'react'
import { BriefcaseBusiness, Check, Clock3, MapPin, Plus, Route, Search } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import type { FieldAssignment } from '../../types'
import { Avatar, PageHeader, StatusBadge } from '../../components/common/Common'
import { MapView, type MapPoint } from '../../components/maps/MapView'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

export function FieldWorkPage() {
  const { data, repositories } = useDemoStore()
  const [status, setStatus] = useState('All status')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(data.fieldWork[0]?.id ?? '')
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ employeeId: '', task: '', description: '', startTime: '02:00 PM' })
  const selected = data.fieldWork.find((item) => item.id === selectedId) ?? data.fieldWork[0]
  const active = data.fieldWork.filter((item) => item.status === 'Active').length
  const completed = data.fieldWork.filter((item) => item.status === 'Completed').length
  const filtered = useMemo(() => data.fieldWork.filter((item) => {
    const employee = data.employees.find((person) => person.id === item.employeeId)
    return (status === 'All status' || item.status === status)
      && `${employee?.name ?? ''} ${employee?.employeeId ?? ''} ${item.task}`.toLowerCase().includes(query.toLowerCase())
  }), [data.fieldWork, data.employees, status, query])
  const selectedEmployee = selected ? data.employees.find((item) => item.id === selected.employeeId) : undefined
  const route: [number, number][] = selected ? [
    selected.start,
    [(selected.start[0] + selected.end[0]) / 2 + .003, (selected.start[1] + selected.end[1]) / 2 - .002],
    selected.end,
  ] : []
  const points: MapPoint[] = selected && selectedEmployee ? [
    { id: 'start', name: 'Start location', detail: selected.startTime, position: selected.start, kind: 'field' },
    { id: 'end', name: selected.status === 'Active' ? 'Current demo position' : 'End location', detail: selected.endTime === '—' ? 'Simulated position' : selected.endTime, position: selected.end, kind: 'employee' },
  ] : []

  async function changeStatus(item: FieldAssignment, nextStatus: FieldAssignment['status']) {
    try {
      await requireRepositorySuccess(repositories.fieldWork.updateStatus(item.id, nextStatus))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const employee = data.employees.find((item) => item.id === draft.employeeId)
    if (!employee || !draft.task.trim()) return
    const newAssignment: FieldAssignment = {
      id: `fw-${crypto.randomUUID().slice(0, 7)}`,
      employeeId: employee.id,
      task: draft.task.trim(),
      description: draft.description.trim(),
      status: 'Scheduled',
      startTime: draft.startTime,
      endTime: '—',
      duration: '—',
      start: [employee.latitude, employee.longitude],
      end: [employee.latitude + .01, employee.longitude + .008],
    }
    try {
      await requireRepositorySuccess(repositories.fieldWork.create(newAssignment))
      setSelectedId(newAssignment.id)
      setOpen(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Field work" description="Coordinate assignments and review simulated activity routes." actions={<Button onClick={() => { setDraft({ employeeId: data.employees.find((employee) => employee.status === 'Active')?.id ?? '', task: '', description: '', startTime: '02:00 PM' }); setOpen(true) }}><Plus size={14} /> Assign field work</Button>} />
      <div className="grid four-col field-summary">
        <SummaryCard icon={<BriefcaseBusiness />} label="Total assignments" value={data.fieldWork.length} color="blue" />
        <SummaryCard icon={<Route />} label="Active in field" value={active} color="green" />
        <SummaryCard icon={<Check />} label="Completed today" value={completed} color="purple" />
        <SummaryCard icon={<Clock3 />} label="Scheduled" value={data.fieldWork.filter((work) => work.status === 'Scheduled').length} color="amber" />
      </div>
      <div className="grid field-layout section-spacer">
        <Card>
          <CardHeader title="Assignment list" subtitle="Select an assignment to explore its demo route." />
          <div className="toolbar">
            <label className="search-field"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search task or employee..." aria-label="Search field work" /></label>
            <select className="select-field" aria-label="Filter assignment status" value={status} onChange={(event) => setStatus(event.target.value)}><option>All status</option><option>Active</option><option>Scheduled</option><option>Completed</option></select>
          </div>
          <div className="assignment-list">
            {filtered.map((work) => {
              const employee = data.employees.find((item) => item.id === work.employeeId)
              if (!employee) return null
              return <button key={work.id} className={`assignment-item${selectedId === work.id ? ' selected' : ''}`} onClick={() => setSelectedId(work.id)}>
                <div className="assignment-head"><span className="assignment-task">{work.task}</span><StatusBadge status={work.status} /></div>
                <div className="assignment-employee"><Avatar name={employee.name} small /><span>{employee.name} <i>·</i> {employee.employeeId}</span></div>
                <div className="assignment-meta"><span><Clock3 size={11} /> {work.duration === '—' ? `Starts ${work.startTime}` : `${work.duration} elapsed`}</span><span><MapPin size={11} /> Route available</span></div>
              </button>
            })}
            {filtered.length === 0 && <div className="empty-state">No assignments match your filters.</div>}
          </div>
        </Card>
        <Card>
          <CardHeader title={selected?.task ?? 'Assignment route'} subtitle={selectedEmployee ? `${selectedEmployee.name} · ${selectedEmployee.department}` : 'Select an assignment to view details'} action={selected && <StatusBadge status={selected.status} />} />
          <CardContent>
            {selected && <>
              <div className="field-task-detail"><p>{selected.description}</p><div className="field-route-meta"><span><Clock3 size={12} /> {selected.startTime} – {selected.endTime}</span><span><Clock3 size={12} /> {selected.duration}</span><span><MapPin size={12} /> Simulated route</span></div></div>
              <MapView points={points} center={selected.start} zoom={14} height="320px" route={route} />
              {selected.status === 'Scheduled' && <Button className="field-action" onClick={() => changeStatus(selected, 'Active')}><Route size={14} /> Start assignment</Button>}
              {selected.status === 'Active' && <Button className="field-action" variant="outline" onClick={() => changeStatus(selected, 'Completed')}><Check size={14} /> Mark complete</Button>}
              <div className="route-legend"><span>Start: {selected.start[0].toFixed(5)}, {selected.start[1].toFixed(5)}</span><span>End: {selected.end[0].toFixed(5)}, {selected.end[1].toFixed(5)}</span></div>
            </>}
          </CardContent>
        </Card>
      </div>
      <div className="demo-footnote">Employee routes and location history are simulated. No live location is collected or displayed.</div>
      <Modal open={open} onOpenChange={setOpen} title="Assign field work" description="Create a demo task and assign it to a team member.">
        <form className="form-grid" onSubmit={submit}>
          <div className="form-field full"><label className="field-label" htmlFor="field-employee">Employee</label><select className="input-field" id="field-employee" required value={draft.employeeId} onChange={(event) => setDraft({ ...draft, employeeId: event.target.value })}><option value="">Choose employee</option>{data.employees.filter((employee) => employee.status === 'Active').map((employee) => <option value={employee.id} key={employee.id}>{employee.name} · {employee.employeeId}</option>)}</select></div>
          <div className="form-field full"><label className="field-label" htmlFor="field-task">Task title</label><input className="input-field" id="field-task" required value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} placeholder="e.g. Client site visit" /></div>
          <div className="form-field full"><label className="field-label" htmlFor="field-description">Description</label><textarea className="textarea-field" id="field-description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Add task details..." /></div>
          <div className="form-field"><label className="field-label" htmlFor="field-time">Start time</label><input className="input-field" id="field-time" value={draft.startTime} onChange={(event) => setDraft({ ...draft, startTime: event.target.value })} /></div>
          <div className="form-actions full"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">Create assignment</Button></div>
        </form>
      </Modal>
    </>
  )
}

function SummaryCard({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return <section className="card field-kpi"><span className={`summary-icon ${color}`}>{icon}</span><div><span>{label}</span><strong>{value}</strong></div></section>
}
