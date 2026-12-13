import { useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDownUp, Eye, Pencil, Plus, Search, UserRound, UserRoundX } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import type { Employee, EmployeeStatus } from '../../types'
import { Avatar, EmptyState, PageHeader, PersonCell, StatusBadge, TablePagination } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { Drawer } from '../../components/ui/Drawer'

const pageSize = 8
type EmployeeDraft = Omit<Employee, 'id' | 'employeeId' | 'latitude' | 'longitude'> & { id?: string; employeeId?: string }
const emptyDraft: EmployeeDraft = {
  name: '', email: '', phone: '', department: '', designation: '', joined: new Date().toISOString().slice(0, 10),
  workplace: '', status: 'Active', faceRegistered: false,
}

export function EmployeesPage() {
  const { data, repositories } = useDemoStore()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [department, setDepartment] = useState('All departments')
  const [status, setStatus] = useState('All statuses')
  const [sortKey, setSortKey] = useState<'name' | 'employeeId' | 'department'>('name')
  const [ascending, setAscending] = useState(true)
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(false)
  const [viewOpen, setViewOpen] = useState(false)
  const [draft, setDraft] = useState<EmployeeDraft>(emptyDraft)
  const [selected, setSelected] = useState<Employee | null>(null)

  const filtered = useMemo(() => data.employees.filter((employee) => {
    const text = `${employee.name} ${employee.email} ${employee.employeeId} ${employee.designation}`.toLowerCase()
    return text.includes(query.toLowerCase())
      && (department === 'All departments' || employee.department === department)
      && (status === 'All statuses' || employee.status === status)
  }).sort((a, b) => {
    const compare = a[sortKey].localeCompare(b[sortKey])
    return ascending ? compare : -compare
  }), [data.employees, query, department, status, sortKey, ascending])

  const rows = filtered.slice((page - 1) * pageSize, page * pageSize)

  function updateSearch(value: string) {
    setQuery(value)
    setPage(1)
    if (value) setParams({ q: value }, { replace: true })
    else setParams({}, { replace: true })
  }

  function startCreate() {
    setDraft({ ...emptyDraft, department: data.departments[0], workplace: data.workplaces[0]?.name ?? '' })
    setOpen(true)
  }

  function startEdit(employee: Employee) {
    setSelected(employee)
    setDraft({ ...employee })
    setOpen(true)
  }

  async function submitEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim() || !draft.email.trim() || !draft.department) return
    const existing = draft.id ? data.employees.find((employee) => employee.id === draft.id) : undefined
    const nextEmployee: Employee = {
      id: draft.id ?? `emp-${crypto.randomUUID().slice(0, 8)}`,
      employeeId: draft.employeeId ?? `NX-${Math.max(...data.employees.map((employee) => Number(employee.employeeId.slice(3))), 1041) + 1}`,
      name: draft.name.trim(),
      email: draft.email.trim(),
      phone: draft.phone.trim(),
      department: draft.department,
      designation: draft.designation.trim(),
      joined: draft.joined,
      workplace: draft.workplace,
      status: draft.status,
      faceRegistered: draft.faceRegistered,
      latitude: existing?.latitude ?? 23.774403 + (Math.random() - .5) * .01,
      longitude: existing?.longitude ?? 90.424728 + (Math.random() - .5) * .01,
    }
    try {
      await requireRepositorySuccess(draft.id
        ? repositories.employees.update(nextEmployee)
        : repositories.employees.create(nextEmployee))
      setOpen(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  async function toggleStatus(employee: Employee) {
    const status: EmployeeStatus = employee.status === 'Inactive' ? 'Active' : 'Inactive'
    try {
      await requireRepositorySuccess(repositories.employees.setStatus(employee.id, status))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  function sortBy(key: typeof sortKey) {
    if (sortKey === key) setAscending((value) => !value)
    else { setSortKey(key); setAscending(true) }
  }

  return (
    <>
      <PageHeader title="Employee directory" description={`${data.employees.length} team members · Manage profiles, assignments and access.`} actions={<Button onClick={startCreate}><Plus size={14} /> Add employee</Button>} />
      <Card>
        <CardHeader title="All employees" subtitle="Browse and manage your workforce." action={<span className="demo-caption"><span className="badge-dot" /> Demo records</span>} />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field"><Search /><input aria-label="Search employees" value={query} onChange={(event) => updateSearch(event.target.value)} placeholder="Search name, ID, email..." /></label>
            <select className="select-field" aria-label="Filter by department" value={department} onChange={(event) => { setDepartment(event.target.value); setPage(1) }}>
              <option>All departments</option>{data.departments.map((item) => <option key={item}>{item}</option>)}
            </select>
            <select className="select-field" aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1) }}>
              <option>All statuses</option><option>Active</option><option>On leave</option><option>Inactive</option>
            </select>
          </div>
          <div className="toolbar-right"><span className="muted small">{filtered.length} results</span></div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr>
              <th><button className="sort-heading" onClick={() => sortBy('name')}>Employee <ArrowDownUp size={11} /></button></th>
              <th><button className="sort-heading" onClick={() => sortBy('employeeId')}>Employee ID <ArrowDownUp size={11} /></button></th>
              <th><button className="sort-heading" onClick={() => sortBy('department')}>Department <ArrowDownUp size={11} /></button></th>
              <th>Workplace</th><th>Face ID</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {rows.map((employee) => <tr key={employee.id}>
                <td><PersonCell employee={employee} secondary={employee.email} /></td>
                <td><span className="text-strong">{employee.employeeId}</span></td>
                <td>{employee.department}<div className="person-meta">{employee.designation}</div></td>
                <td>{employee.workplace || '—'}</td>
                <td><StatusBadge status={employee.faceRegistered ? 'Success' : 'Pending'} /></td>
                <td><StatusBadge status={employee.status} /></td>
                <td><div className="action-group">
                  <Button size="icon" variant="ghost" title="View profile" aria-label={`View ${employee.name}`} onClick={() => { setSelected(employee); setViewOpen(true) }}><Eye size={14} /></Button>
                  <Button size="icon" variant="ghost" title="Edit employee" aria-label={`Edit ${employee.name}`} onClick={() => startEdit(employee)}><Pencil size={14} /></Button>
                  <Button size="icon" variant="ghost" title={employee.status === 'Inactive' ? 'Activate employee' : 'Deactivate employee'} aria-label={`${employee.status === 'Inactive' ? 'Activate' : 'Deactivate'} ${employee.name}`} onClick={() => toggleStatus(employee)}>{employee.status === 'Inactive' ? <UserRound size={14} /> : <UserRoundX size={14} />}</Button>
                </div></td>
              </tr>)}
              {rows.length === 0 && <tr><td colSpan={7}><EmptyState label="No employees match those filters." /></td></tr>}
            </tbody>
          </table>
        </div>
        <TablePagination current={page} total={filtered.length} pageSize={pageSize} onChange={setPage} />
      </Card>

      <Modal open={open} onOpenChange={setOpen} title={draft.id ? 'Edit employee' : 'Add employee'} description="Update the demo employee directory. Changes are saved in this browser.">
        <form className="form-grid" onSubmit={submitEmployee}>
          <div className="form-field"><label className="field-label" htmlFor="employee-name">Full name</label><input id="employee-name" className="input-field" required autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Samira Rahman" /></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-email">Work email</label><input id="employee-email" className="input-field" required type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} placeholder="name@nexora.example" /></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-phone">Phone</label><input id="employee-phone" className="input-field" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="+880 1700 000000" /></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-dept">Department</label><select id="employee-dept" className="input-field" required value={draft.department} onChange={(event) => setDraft({ ...draft, department: event.target.value })}><option value="">Select department</option>{data.departments.map((item) => <option key={item}>{item}</option>)}</select></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-designation">Designation</label><input id="employee-designation" className="input-field" value={draft.designation} onChange={(event) => setDraft({ ...draft, designation: event.target.value })} placeholder="Role or job title" /></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-workplace">Workplace</label><select id="employee-workplace" className="input-field" value={draft.workplace} onChange={(event) => setDraft({ ...draft, workplace: event.target.value })}><option value="">Unassigned</option>{data.workplaces.map((item) => <option key={item.id}>{item.name}</option>)}</select></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-joined">Joining date</label><input id="employee-joined" className="input-field" type="date" value={draft.joined} onChange={(event) => setDraft({ ...draft, joined: event.target.value })} /></div>
          <div className="form-field"><label className="field-label" htmlFor="employee-status">Account status</label><select id="employee-status" className="input-field" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as EmployeeStatus })}><option>Active</option><option>On leave</option><option>Inactive</option></select></div>
          <div className="form-actions full"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">{draft.id ? 'Save changes' : 'Add employee'}</Button></div>
        </form>
      </Modal>

      <Drawer open={viewOpen} onOpenChange={setViewOpen} title="Employee profile" description="Demo profile details and workplace assignment.">
        {selected && <div className="employee-profile">
          <div className="profile-hero"><Avatar name={selected.name} /><div><h3>{selected.name}</h3><span>{selected.designation} · {selected.department}</span></div><StatusBadge status={selected.status} /></div>
          <div className="profile-details">
            <div><label>Employee ID</label><strong>{selected.employeeId}</strong></div>
            <div><label>Email</label><strong>{selected.email}</strong></div>
            <div><label>Phone</label><strong>{selected.phone || '—'}</strong></div>
            <div><label>Workplace</label><strong>{selected.workplace || 'Unassigned'}</strong></div>
            <div><label>Joining date</label><strong>{selected.joined}</strong></div>
            <div><label>Face registration</label><strong>{selected.faceRegistered ? 'Registered' : 'Not registered'}</strong></div>
          </div>
          <div className="profile-footer-note">All profile information shown here is generated demo data.</div>
        </div>}
      </Drawer>
    </>
  )
}
